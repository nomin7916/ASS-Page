// @ts-nocheck
import React, { useState, useEffect, useRef } from 'react';
import { LayoutDashboard } from 'lucide-react';
import { APPROVED_SHEET_ID, ADMIN_EMAIL } from '../config';
import { RULED_BG_STYLE, NOTIFY_HEX } from '../design';
import { notebookNoticeMessage } from '../utils';
import { SEMINAR_KIND_LABEL, visibleNotebookLinks, removeNotebookLink, moveVisibleLink, type SeminarReport } from '../seminarReports';
import { callScript } from '../appsScript';
import IntroSettingsCard from './IntroSettingsCard';
import OcrIssuesCard from './OcrIssuesCard';

const COLAB_URL = 'https://colab.research.google.com/drive/1hjCwtVjyKzooWly4AU_ufrMSV87FApzi#scrollTo=fe7b764e';
const COLAB_PASSWORD = '0000';

interface ApprovedUser {
  email: string;
  resetFlag: string; // Apps Script returns raw A열 value: '', 'RESET', 'RESET:1234'
  name?: string;
  registeredAt?: string; // 가입일 (ISO 날짜: "2026-01-15") — 시트 D열
  feature1?: boolean;
  feature2?: boolean;
  feature3?: boolean;
  youtubeEnabled?: boolean; // H열
  notebookEnabled?: boolean; // I열
  reportEnabled?: boolean; // J열
  flowEnabled?: boolean; // K열 — 자금 흐름도
  backtestEnabled?: boolean; // L열 — 백테스트
  ledgerEnabled?: boolean; // M열 — 가계부
  rateEnabled?: boolean; // N열 — 금리 모니터링
  aiSearchEnabled?: boolean; // O열 — AI 검색(상단 말풍선 단추, 2026-11-28 · 관리자는 늘 표시)
}

interface SentNotification {
  id: string;
  targetEmail: string;
  message: string;
  type: string;
  createdAt: number;
}

interface NotebookLink {
  title: string;
  url?: string;        // 외부 링크형 (새 탭)
  fileId?: string;     // HTML 학습자료형 (sandbox iframe 뷰어) — 관리자 Drive 공개 파일 id
  createdAt: number;
  kind?: string;       // 'seminar' = 세미나 보고서 폴더의 보고서(src/seminarReports.ts)
  gone?: boolean;      // 지운 세미나 보고서 — 목록에서 숨김(다시 더해지지 않게 표시만 남김)
}

// 설정 저장 결과. ⚠️ AdminPage는 early-return 전체화면이라 ConfirmDialog·알림 벨이 언마운트 상태이고
// notify prop도 받지 않는다 → App의 저장 실패를 화면에 띄울 유일한 수단이 이 반환값이다.
// (과거엔 void라 '저장 실패'와 '아무 일도 안 일어남'이 화면상 완전히 같았다 — 이번 버그의 근본 원인.)
interface SettingsSaveResult {
  ok: boolean;
  message?: string;   // 실패 사유 (ok=false)
  warning?: string;   // Drive는 저장됐지만 사용자 배포(설정 시트)에 실패
}

type SaveMsg = { type: 'error' | 'warn' | 'ok'; text: string } | null;

// 링크 카드 하단 인라인 결과 표시 (nbUploadError·featureToggleError와 같은 패턴)
function SaveMsgLine({ msg }: { msg: SaveMsg }) {
  if (!msg) return null;
  const cls = msg.type === 'error' ? 'text-red-400' : msg.type === 'warn' ? 'text-amber-400' : 'text-green-400';
  const mark = msg.type === 'error' ? '✗ ' : msg.type === 'warn' ? '⚠ ' : '✓ ';
  return <p className={`${cls} text-[11px] leading-relaxed`}>{mark}{msg.text}</p>;
}

interface Props {
  adminEmail: string;
  onClose: () => void;
  onViewUser?: (email: string) => void;
  onOpenPortal?: () => void;
  userAccessStatus?: Record<string, boolean>;
  switching?: boolean;
  userLastSeen?: Record<string, number>;
  userDriveStatus?: Record<string, 'found' | 'not_found' | 'error' | 'checking'>;
  onRefreshUserSessions?: (emails: string[]) => Promise<void>;
  youtubeUrl?: string;
  onSetYoutubeUrl?: (url: string) => Promise<SettingsSaveResult | void>;
  notebookLinks?: NotebookLink[];
  // 세미나 보고서(드라이브 「[000]_세미나 보고서」) — 목록 읽기·더하기(src/seminarReports.ts)
  onSeminarList?: () => Promise<Array<SeminarReport & { linked: boolean; gone: boolean }>>;
  onSeminarAdd?: (report: SeminarReport) => Promise<{ ok: boolean; message?: string }>;
  onSetNotebookLinks?: (links: NotebookLink[]) => Promise<SettingsSaveResult | void>;
  reportUrl?: string;   // 시장동향 리포트 — YouTube 채널처럼 URL 하나(자료 목록 아님)
  onSetReportUrl?: (url: string) => Promise<SettingsSaveResult | void>;
  noticeFlags?: { notebook: boolean }; // 학습자료 등록 시 사용자 공지 발송 여부
  onSetNoticeFlags?: (flags: { notebook: boolean }) => Promise<SettingsSaveResult | void>;
  onUploadStudyMaterial?: (file: File) => Promise<string>; // HTML 업로드 → fileId (학습자료 전용)
  onDeleteStudyMaterialFile?: (fileId: string) => Promise<void>; // Drive 원본 정리
  // 계정 이전 — 둘 다 App이 전체 drive 스코프 토큰으로 수행한다(이 컴포넌트는 UI만). 반환 모양은 accountMigration.ts.
  onMigrationPreview?: (src: ApprovedUser, dst: ApprovedUser) => Promise<any>;
  onMigrationApply?: (src: ApprovedUser, dst: ApprovedUser) => Promise<any>;
}

// 계정 이전 미리보기의 STATE 요약 한 칸 (원본·대상 공용)
function MigSummary({ title, s, tone }: { title: string; s: any; tone: 'src' | 'dst' }) {
  if (!s) return null;
  const fmtTs = (ts: number) => (ts > 0 ? new Date(ts).toLocaleString('ko-KR', { hour12: false }) : '없음');
  const hist = s.historyRecords > 0 ? `${s.historyRecords}건 (${s.historyFrom} ~ ${s.historyTo})` : '없음';
  return (
    <div className={`rounded-lg border p-2.5 ${tone === 'src' ? 'border-sky-800/60 bg-sky-950/30' : 'border-amber-800/60 bg-amber-950/20'}`}>
      <div className={`text-[11px] font-semibold mb-1 ${tone === 'src' ? 'text-sky-300' : 'text-amber-300'}`}>{title}</div>
      <dl className="text-[10px] text-gray-300 space-y-0.5">
        <div><dt className="inline text-gray-500">계좌 </dt><dd className="inline">{s.accounts}개 (라이브 {s.liveAccounts})</dd></div>
        <div><dt className="inline text-gray-500">종목·펀드·예적금 </dt><dd className="inline">{s.items}건</dd></div>
        <div><dt className="inline text-gray-500">평가 기록 </dt><dd className="inline">{hist}</dd></div>
        <div><dt className="inline text-gray-500">입출금 원장 </dt><dd className="inline">{s.deposits}행</dd></div>
        <div><dt className="inline text-gray-500">메모달력 </dt><dd className="inline">{s.calendarMemoDays}일 · 관심종목 {s.watchlistGroups} · 흐름도 {s.flowMaps} · 백테스트 {s.backtestScenarios} · 가계부 {s.ledgerBooks}</dd></div>
        <div><dt className="inline text-gray-500">마지막 저장 </dt><dd className="inline">{fmtTs(s.portfolioUpdatedAt)}</dd></div>
      </dl>
    </div>
  );
}

// Apps Script를 통해 사용자 목록 조회 (시트 비공개 유지 — 관리자 토큰만 통과)
async function fetchApprovedUsers(): Promise<ApprovedUser[]> {
  try {
    const data = await callScript('listUsers');
    return (data?.users || []).filter((u: ApprovedUser) => u.email).map((u: ApprovedUser) => ({ ...u, email: u.email.trim() }));
  } catch {
    return [];
  }
}

interface AccessRequest {
  email: string;
  name: string;
  requestedAt: string;
  status: 'PENDING' | 'REJECTED';
  decidedAt: string;
}

// 보안 기록(audit_log)의 동작 이름 → 화면 글씨
const AUDIT_ACTION_LABEL: Record<string, string> = {
  requestAccess: '승인 요청', approveRequest: '승인', rejectRequest: '거절', deleteRequest: '거절 기록 삭제',
  removeUser: '승인 취소', setUserFeature: '기능 변경', setSettings: '설정 변경', sendNotification: '공지 발송',
  deleteAllNotifications: '공지 일괄 삭제', setupSecurity: '보안 설치', mail: '메일',
};

function formatLastSeen(ts: number): { label: string; isOnline: boolean } {
  const diff = Date.now() - ts;
  const isOnline = diff < 5 * 60 * 1000;
  if (isOnline) return { label: '접속 중', isOnline: true };
  if (diff < 60 * 60 * 1000) return { label: `${Math.floor(diff / 60000)}분 전`, isOnline: false };
  if (diff < 24 * 60 * 60 * 1000) return { label: `${Math.floor(diff / 3600000)}시간 전`, isOnline: false };
  return { label: `${Math.floor(diff / 86400000)}일 전`, isOnline: false };
}

export default function AdminPage({ adminEmail, onClose, onViewUser, onOpenPortal, userAccessStatus = {}, switching = false, userLastSeen = {}, userDriveStatus = {}, onRefreshUserSessions, youtubeUrl = '', onSetYoutubeUrl, notebookLinks = [], onSetNotebookLinks, reportUrl = '', onSetReportUrl, noticeFlags = { notebook: true }, onSetNoticeFlags, onSeminarList, onSeminarAdd, onUploadStudyMaterial, onDeleteStudyMaterialFile, onMigrationPreview, onMigrationApply }: Props) {
  const [users, setUsers] = useState<ApprovedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [sessionRefreshing, setSessionRefreshing] = useState(false);

  // 계정 이전 상태 — 전부 세션 로컬(Drive 저장 지점 0곳). 미리보기·결과는 App 핸들러의 반환값 그대로.
  const [migSrc, setMigSrc] = useState('');
  const [migDst, setMigDst] = useState('');
  const [migPreview, setMigPreview] = useState<any>(null);
  const [migBusy, setMigBusy] = useState<'' | 'preview' | 'apply'>('');
  const [migConfirm, setMigConfirm] = useState(false);
  const [migTyped, setMigTyped] = useState('');
  const [migResult, setMigResult] = useState<any>(null);

  // 공지 보내기 상태
  const [notifTarget, setNotifTarget] = useState('__all__');
  const [notifMessage, setNotifMessage] = useState('');
  const [notifType, setNotifType] = useState('info');
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<'success' | 'error' | null>(null);

  // 발송 이력 상태
  const [sentNotifs, setSentNotifs] = useState<SentNotification[]>([]);
  const [notifsLoading, setNotifsLoading] = useState(false);
  const [notifFilter, setNotifFilter] = useState('__all__');
  const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set());
  const [deletingAll, setDeletingAll] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);

  // YouTube 채널 링크 상태
  const [youtubeInput, setYoutubeInput] = useState(youtubeUrl);
  const [youtubeSaving, setYoutubeSaving] = useState(false);
  const [youtubeHistory, setYoutubeHistory] = useState<{url: string, savedAt: number}[]>([]);
  const [youtubeMsg, setYoutubeMsg] = useState<SaveMsg>(null);

  // 노트북LM 링크 상태
  const [nbTitle, setNbTitle] = useState('');
  const [nbUrl, setNbUrl] = useState('');
  const [nbSaving, setNbSaving] = useState(false);
  const [deletingNbIds, setDeletingNbIds] = useState<Set<number>>(new Set());
  const [movingNbId, setMovingNbId] = useState<number | null>(null);
  const [semList, setSemList] = useState<Array<SeminarReport & { linked: boolean; gone: boolean }> | null>(null);
  const [semLoading, setSemLoading] = useState(false);
  const [semError, setSemError] = useState('');
  const [semBusy, setSemBusy] = useState<Record<string, string>>({});
  // HTML 학습자료 업로드 상태
  const [nbFileTitle, setNbFileTitle] = useState('');
  const [nbFile, setNbFile] = useState<File | null>(null);
  const [nbUploading, setNbUploading] = useState(false);
  const [nbUploadError, setNbUploadError] = useState('');
  const nbFileInputRef = useRef<HTMLInputElement | null>(null);

  // 시장동향 리포트 URL 상태 (YouTube 채널 링크와 동일 — 입력 1칸 + 저장)
  const [reportInput, setReportInput] = useState(reportUrl);
  const [reportSaving, setReportSaving] = useState(false);
  const [reportMsg, setReportMsg] = useState<SaveMsg>(null);
  // 관리자 페이지 직접 진입(driveLoadReady=false) 경로에서는 settings가 마운트 뒤에 도착한다 →
  // 입력칸이 빈 채로 남고, 그 상태로 '저장'을 누르면 저장돼 있던 링크가 지워진다.
  // 입력이 비어 있을 때만 채워 넣어(사용자가 친 값은 절대 덮지 않음) 그 경로를 막는다.
  useEffect(() => {
    if (reportUrl) setReportInput(prev => (prev ? prev : reportUrl));
  }, [reportUrl]);

  // ── 공지 ON/OFF — 학습자료를 등록할 때 사용자에게 공지를 보낼지 결정. 관리자 Drive에 영속.
  // OFF여도 자료는 정상 등록·배포되고, 사용자 드롭다운에도 즉시 보인다(알림만 나가지 않음).
  // ⚠️ 리포트 채널은 폐지됐다(단일 URL 바로가기 = 유튜브처럼 조용히 바뀜) — 학습자료 하나만 남는다.
  const [noticeSavingKey, setNoticeSavingKey] = useState<'notebook' | null>(null);
  const noticeOn = (channel: 'notebook') => noticeFlags?.[channel] !== false;
  const toggleNotice = async (channel: 'notebook') => {
    if (!onSetNoticeFlags || noticeSavingKey) return;
    setNoticeSavingKey(channel);
    try {
      const next = { notebook: noticeOn('notebook') };
      next[channel] = !next[channel];
      await onSetNoticeFlags(next);
    } catch {}
    setNoticeSavingKey(null);
  };
  // Tailwind JIT는 문자열 조합 클래스를 수집하지 못하므로 채널별 ON 스타일을 리터럴로 둔다.
  const NOTICE_ON_CLASS = {
    notebook: 'border-sky-500/60 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20',
  };
  const NOTICE_ON_DOT = { notebook: 'bg-sky-400' };
  const renderNoticeToggle = (channel: 'notebook') => {
    if (!onSetNoticeFlags) return null;
    const on = noticeOn(channel);
    const busy = noticeSavingKey === channel;
    return (
      <button
        onClick={() => toggleNotice(channel)}
        disabled={!!noticeSavingKey}
        title={on
          ? '자료를 등록하면 사용자에게 공지가 발송됩니다 — 클릭하면 공지를 끕니다'
          : '공지 없이 조용히 등록합니다 — 클릭하면 공지를 켭니다'}
        className={`shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold normal-case tracking-normal transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
          on ? NOTICE_ON_CLASS[channel] : 'border-gray-700 bg-gray-800/60 text-gray-500 hover:text-gray-300 hover:border-gray-600'
        }`}
      >
        {busy ? (
          <span className="w-1.5 h-1.5 rounded-full bg-gray-400 animate-pulse" />
        ) : (
          <span className={`w-1.5 h-1.5 rounded-full ${on ? NOTICE_ON_DOT[channel] : 'bg-gray-600'}`} />
        )}
        공지 {on ? 'ON' : 'OFF'}
      </button>
    );
  };

  // 기능 설정 상태
  const [featureLabels, setFeatureLabels] = useState(['기능1', '기능2', '기능3', '유튜브', '학습자료', '시장리포트', '자금흐름도', '백테스트', '가계부', '금리', 'AI검색']);
  // 기능 토글 실패 사유(사용자 행별). ⚠️ notify를 쓰지 않는다 — AdminPage는 early-return 페이지라
  // ConfirmDialog·알림 벨이 언마운트 상태이고 notify prop도 받지 않는다(nbUploadError 패턴과 동일).
  const [featureToggleError, setFeatureToggleError] = useState('');
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  // 승인 대기·승인 취소·보안 기록 — 스크립트가 관리자 토큰일 때만 답한다
  const [requests, setRequests] = useState<AccessRequest[]>([]);
  const [requestBusy, setRequestBusy] = useState('');
  const [requestError, setRequestError] = useState('');
  const [revokeConfirm, setRevokeConfirm] = useState('');
  const [auditEntries, setAuditEntries] = useState<any[] | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);

  // API 진단 상태
  const [apiTestCode, setApiTestCode] = useState('');
  const [apiTestLoading, setApiTestLoading] = useState(false);
  const [apiTestResult, setApiTestResult] = useState<any>(null);

  const runApiTest = async () => {
    const code = apiTestCode.trim().toUpperCase();
    if (!code) return;
    setApiTestLoading(true);
    setApiTestResult(null);
    const result: any = { code, steps: [] };

    const addStep = (label: string, status: 'ok' | 'fail' | 'info', data?: any) => {
      result.steps.push({ label, status, data });
    };

    const isKr = /^\d{6}$/.test(code);
    const isUs = /^[A-Z]{1,6}$/.test(code);

    if (isUs) {
      // US ETF: Yahoo Finance topHoldings
      addStep('코드 유형', 'info', '미국 ETF/주식 티커');
      try {
        const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${code}?modules=topHoldings`;
        const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
        addStep(`Yahoo topHoldings (직접)`, res.ok ? 'ok' : 'fail',
          res.ok ? JSON.parse(JSON.stringify(
            (await res.json())?.quoteSummary?.result?.[0]?.topHoldings?.holdings?.slice(0, 3)
            ?? 'holdings 없음'
          )) : `HTTP ${res.status}`
        );
      } catch (e) { addStep('Yahoo topHoldings (직접)', 'fail', String(e)); }

      try {
        const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${code}?modules=summaryDetail`;
        const res = await fetch(`/api/proxy?url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(8000) });
        if (res.ok) {
          const d = await res.json();
          const det = d?.quoteSummary?.result?.[0]?.summaryDetail;
          addStep('Yahoo summaryDetail (PER)', 'ok', { trailingPE: det?.trailingPE?.raw, forwardPE: det?.forwardPE?.raw });
        } else { addStep('Yahoo summaryDetail (PER)', 'fail', `HTTP ${res.status}`); }
      } catch (e) { addStep('Yahoo summaryDetail (PER)', 'fail', String(e)); }

    } else if (isKr) {
      addStep('코드 유형', 'info', '국내 6자리 코드');

      // Step 1: Naver etfAnalysis
      let naverData: any = null;
      try {
        const res = await fetch(`https://m.stock.naver.com/api/stock/${code}/etfAnalysis`, { signal: AbortSignal.timeout(8000) });
        addStep(`Naver etfAnalysis`, res.ok ? 'ok' : 'fail', res.ok ? 'HTTP 200' : `HTTP ${res.status}`);
        if (res.ok) {
          naverData = await res.json();
          const rawList = naverData?.etfTop10MajorConstituentAssets ?? [];
          const isOverseas = Array.isArray(rawList) && rawList.length > 0 && rawList[0]?.etfWeight === '-';
          addStep('etfBaseIndex', 'info', naverData?.etfBaseIndex ?? '없음');
          addStep('해외 ETF 여부', isOverseas ? 'info' : 'ok', isOverseas ? '해외 ETF (etfWeight="-")' : '국내 ETF');
          addStep('구성종목 샘플 (Naver)', 'info',
            rawList.slice(0, 3).map((x: any) => ({ name: x.itemName, code: x.itemCode, etfWeight: x.etfWeight }))
          );

          if (isOverseas) {
            // 인덱스 매핑
            const u = (naverData?.etfBaseIndex ?? '').toUpperCase();
            let mapped = null;
            if (u.includes('NASDAQ 100') || u.includes('NASDAQ-100')) mapped = 'QQQ';
            else if (u.includes('S&P 500') || u.includes('S&P500')) mapped = 'SPY';
            else if (u.includes('PHLX SEMICONDUCTOR') || u.includes('PHILADELPHIA SEMICONDUCTOR')) mapped = 'SOXX';
            else if (u.includes('NIFTY 50') || u.includes('NIFTY50')) mapped = 'INDY';
            else if (u.includes('CSI 300') || u.includes('CSI300')) mapped = 'ASHR';
            else if (u.includes('MSCI CHINA')) mapped = 'MCHI';
            else if (u.includes('MSCI EM') || u.includes('MSCI EMERGING')) mapped = 'EEM';
            else if (u.includes('DOW JONES')) mapped = 'DIA';
            else if (u.includes('RUSSELL 2000')) mapped = 'IWM';
            else if (u.includes('NIKKEI')) mapped = 'EWJ';
            else if (u.includes('HANG SENG')) mapped = 'EWH';

            addStep('인덱스 → US ETF 매핑', mapped ? 'ok' : 'fail', mapped ? `→ ${mapped}` : '매핑 없음 (신규 추가 필요)');

            if (mapped) {
              // Yahoo Finance topHoldings
              try {
                const yUrl = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${mapped}?modules=topHoldings`;
                const yRes = await fetch(yUrl, { signal: AbortSignal.timeout(8000) });
                if (yRes.ok) {
                  const yData = await yRes.json();
                  const holdings = yData?.quoteSummary?.result?.[0]?.topHoldings?.holdings?.slice(0, 3);
                  addStep(`Yahoo topHoldings (${mapped})`, holdings?.length > 0 ? 'ok' : 'fail',
                    holdings?.map((h: any) => ({ name: h.holdingName, code: h.symbol, ratio: h.holdingPercent?.raw != null ? (h.holdingPercent.raw * 100).toFixed(2) + '%' : '?' })) ?? 'holdings 없음'
                  );
                } else { addStep(`Yahoo topHoldings (${mapped})`, 'fail', `HTTP ${yRes.status}`); }
              } catch (e) { addStep(`Yahoo topHoldings (${mapped})`, 'fail', String(e)); }
            }
          }
        }
      } catch (e) { addStep('Naver etfAnalysis', 'fail', String(e)); }

      // Step 2: Naver domestic stock PER
      try {
        const res = await fetch(`https://m.stock.naver.com/api/stock/${code}/basic`, { signal: AbortSignal.timeout(6000) });
        if (res.ok) {
          const d = await res.json();
          addStep('Naver basic (종목정보)', 'ok', { stockEndType: d.stockEndType, closePrice: d.closePrice, per: d.per });
        } else { addStep('Naver basic', 'fail', `HTTP ${res.status}`); }
      } catch (e) { addStep('Naver basic', 'fail', String(e)); }

      // Step 3: 서버 etf-holdings 엔드포인트
      try {
        const res = await fetch(`/api/etf-holdings?code=${code}&debug=1`, { signal: AbortSignal.timeout(10000) });
        addStep('/api/etf-holdings (서버)', res.ok ? 'ok' : 'fail',
          res.ok ? await res.json() : `HTTP ${res.status}`
        );
      } catch (e) { addStep('/api/etf-holdings (서버)', 'fail', String(e)); }

    } else {
      addStep('코드 유형', 'fail', '인식 불가: 6자리 숫자 또는 영문 1~6자 입력');
    }

    setApiTestResult(result);
    setApiTestLoading(false);
  };

  const loadYoutubeHistory = async () => {
    try {
      const data = await callScript('getSettings');
      if (data?.youtubeUrlHistory) {
        setYoutubeHistory(Array.isArray(data.youtubeUrlHistory) ? data.youtubeUrlHistory : JSON.parse(data.youtubeUrlHistory));
      }
    } catch {}
  };

  const saveYoutubeHistoryEntry = async (url: string, currentHistory: {url: string, savedAt: number}[]) => {
    const newEntry = { url, savedAt: Date.now() };
    const newHistory = [newEntry, ...currentHistory.filter(h => h.url !== url)].slice(0, 20);
    setYoutubeHistory(newHistory);
    try {
      await callScript('setSettings', { key: 'youtubeUrlHistory', value: JSON.stringify(newHistory) });
    } catch {}
  };

  const loadFeatureSettings = async () => {
    try {
      const data = await callScript('getFeatureLabels');
      if (data) {
        // ⚠️ `>= 6` + 인덱스 머지 — 절대 `=== 7`로 바꾸지 말 것.
        //    Apps Script를 아직 배포하지 않은 구간에서는 구버전이 E1:J1만 읽어 6개를 반환하는데,
        //    `=== 7`이면 응답이 통째로 거부돼 시트에 설정해 둔 커스텀 라벨 6개가 전부 제네릭
        //    기본값('기능1'…)으로 회귀한다. 이 기능에서 기존 사용자에게 실제 피해가 가는 유일한 경로.
        //    머지 방식이면 6개 응답 → 앞 6개 커스텀 유지 + 7번째는 기본값으로 우아하게 degrade.
        if (Array.isArray(data.labels) && data.labels.length >= 6) {
          setFeatureLabels(prev => prev.map((d, i) => data.labels[i] ?? d));
        }
      }
    } catch {}
  };

  const handleToggleFeature = async (email: string, feature: string, currentValue: boolean) => {
    const key = `${email}:${feature}`;
    setTogglingKey(key);
    try {
      const data = await callScript('setUserFeature', { email, feature, value: !currentValue });
      if (data?.success) {
        setUsers(prev => prev.map(u =>
          u.email === email ? { ...u, [feature]: !currentValue } : u
        ));
        setFeatureToggleError('');
      } else {
        // ⚠️ 과거엔 실패가 완전 무음이라(로컬 state도 안 바뀌고 표시도 없음) 관리자가 '버튼이
        //    고장났다'고 오판했다. 구버전 Apps Script에 새 feature 키를 보내면 'invalid feature'로
        //    거부되는데 그 사실이 어디에도 드러나지 않았다.
        setFeatureToggleError(`${email} · ${feature} 저장 실패 — ${data?.authError || data?.forbidden ? '관리자 로그인 확인 실패(새로고침 후 다시 로그인)' : 'Apps Script 새 버전 배포를 확인하세요'}`);
      }
    } catch {
      setFeatureToggleError(`${email} · ${feature} 저장 실패 — 네트워크 오류`);
    }
    setTogglingKey(null);
  };

  const handleAddNotebookLink = async () => {
    if (!nbTitle.trim() || !nbUrl.trim() || !onSetNotebookLinks) return;
    setNbSaving(true);
    const newLink: NotebookLink = { title: nbTitle.trim(), url: nbUrl.trim(), createdAt: Date.now() };
    await onSetNotebookLinks([newLink, ...notebookLinks]);
    // 새 슬라이드 등록 시 학습자료(notebookEnabled) ON 사용자에게만 자동 알림 (비차단)
    // '__notebook__' 센티넬 → App.tsx notifTargetsUser가 학습자료 ON 사용자만 통과시킴
    // 헤더의 '공지 OFF'면 발송 자체를 건너뛴다(자료 등록·배포는 그대로 진행)
    if (noticeOn('notebook')) {
      callScript('sendNotification', { targetEmail: '__notebook__', message: notebookNoticeMessage(newLink.title), type: 'info' }).catch(() => {});
    }
    setNbTitle('');
    setNbUrl('');
    setNbSaving(false);
  };

  const handleUploadStudyMaterialFile = async () => {
    if (!nbFile || !onUploadStudyMaterial || !onSetNotebookLinks) return;
    const title = (nbFileTitle.trim() || nbFile.name.replace(/\.html?$/i, '')).trim();
    if (!title) { setNbUploadError('제목을 입력하세요.'); return; }
    setNbUploadError('');
    setNbUploading(true);
    try {
      const fileId = await onUploadStudyMaterial(nbFile);
      const newLink: NotebookLink = { title, fileId, createdAt: Date.now() };
      await onSetNotebookLinks([newLink, ...notebookLinks]);
      // 학습자료(notebookEnabled) ON 사용자에게만 자동 알림 (비차단) — 헤더 '공지 OFF'면 생략
      if (noticeOn('notebook')) {
        callScript('sendNotification', { targetEmail: '__notebook__', message: notebookNoticeMessage(title), type: 'info' }).catch(() => {});
      }
      setNbFile(null);
      setNbFileTitle('');
      if (nbFileInputRef.current) nbFileInputRef.current.value = '';
    } catch (e: any) {
      setNbUploadError(e?.message?.includes('no-token') ? 'Drive 인증이 필요합니다.' : '업로드 실패. 다시 시도하세요.');
    }
    setNbUploading(false);
  };

  const loadSeminarList = async () => {
    if (!onSeminarList) return;
    setSemLoading(true);
    setSemError('');
    try { setSemList(await onSeminarList()); }
    catch (e: any) { setSemError(String(e?.message || '').includes('no-token') ? 'Drive 인증이 필요합니다.' : '목록을 읽지 못했습니다.'); }
    setSemLoading(false);
  };
  const handleAddSeminar = async (r: SeminarReport) => {
    if (!onSeminarAdd) return;
    setSemBusy(b => ({ ...b, [r.fileId]: '…' }));
    const res = await onSeminarAdd(r);
    setSemBusy(b => { const n = { ...b }; if (res.ok) delete n[r.fileId]; else n[r.fileId] = res.message || '실패'; return n; });
    if (res.ok) setSemList(list => list ? list.map(x => x.fileId === r.fileId ? { ...x, linked: true, gone: false } : x) : list);
  };

  // 지운 세미나 보고서(gone)는 목록에서 숨기고 자리만 지킨다 — 보이는 줄끼리 자리를 바꾼다.
  const handleMoveNotebookLink = async (createdAt: number, direction: 'up' | 'down') => {
    if (!onSetNotebookLinks) return;
    const arr = moveVisibleLink(notebookLinks, createdAt, direction);
    if (!arr) return;
    setMovingNbId(createdAt);
    await onSetNotebookLinks(arr);
    setMovingNbId(null);
  };

  const handleDeleteNotebookLink = async (createdAt: number) => {
    if (!onSetNotebookLinks) return;
    setDeletingNbIds(prev => new Set([...prev, createdAt]));
    const target = notebookLinks.find(l => l.createdAt === createdAt);
    // 세미나 보고서는 숨김 표시만 — 드라이브 원본은 보고서 폴더의 것이라 지우지 않고, 다시 더해지지 않게 표시를 남긴다
    await onSetNotebookLinks(removeNotebookLink(notebookLinks, createdAt));
    // HTML 학습자료면 Drive 원본 파일도 정리 (비차단)
    if (target?.fileId && target.kind !== 'seminar' && onDeleteStudyMaterialFile) {
      onDeleteStudyMaterialFile(target.fileId).catch(() => {});
    }
    setDeletingNbIds(prev => { const next = new Set(prev); next.delete(createdAt); return next; });
  };

  // ── 설정 저장 공통 실행기 ──
  // ⚠️ 결과를 인라인 메시지로 바꾸고 **성공 여부를 반환**한다. 호출부는 이 값이 true일 때만 입력칸을
  //    비우는 등 낙관적 UI를 적용해야 한다(실패했는데 입력만 비면 '삭제도 안 되고 입력도 잃는' 상태가 된다).
  const runSettingsSave = async (
    fn: () => Promise<SettingsSaveResult | void>,
    setBusy: (v: boolean) => void,
    setMsg: (m: SaveMsg) => void,
    okText: string,
  ): Promise<boolean> => {
    setBusy(true);
    setMsg(null);
    let res: SettingsSaveResult | void;
    try {
      res = await fn();
    } catch (e: any) {
      setBusy(false);
      setMsg({ type: 'error', text: e?.message || '알 수 없는 오류로 저장하지 못했습니다.' });
      return false;
    }
    setBusy(false);
    if (res && res.ok === false) { setMsg({ type: 'error', text: res.message || '저장하지 못했습니다.' }); return false; }
    if (res && res.warning) { setMsg({ type: 'warn', text: res.warning }); return true; }
    setMsg({ type: 'ok', text: okText });
    return true;
  };

  // ── 시장동향 리포트 URL 저장 (YouTube 채널 링크와 동일한 단일 값. 공지·이력·HTML 업로드 없음) ──
  const handleSaveReportUrl = async (url: string): Promise<boolean> => {
    if (!onSetReportUrl) return false;
    return runSettingsSave(
      () => onSetReportUrl(url),
      setReportSaving,
      setReportMsg,
      url ? '저장했습니다. 사용자 상단 바 📈 버튼이 이 주소로 연결됩니다.' : '삭제했습니다.',
    );
  };

  const handleSaveYoutubeUrl = async (url: string): Promise<boolean> => {
    if (!onSetYoutubeUrl) return false;
    return runSettingsSave(
      () => onSetYoutubeUrl(url),
      setYoutubeSaving,
      setYoutubeMsg,
      url ? '저장했습니다.' : '삭제했습니다.',
    );
  };

  const handleDeleteYoutubeHistory = async (savedAt: number) => {
    const newHistory = youtubeHistory.filter(h => h.savedAt !== savedAt);
    setYoutubeHistory(newHistory);
    try {
      await callScript('setSettings', { key: 'youtubeUrlHistory', value: JSON.stringify(newHistory) });
    } catch {}
  };

  const fetchSentNotifications = async () => {
    setNotifsLoading(true);
    try {
      const data = await callScript('getNotifications');
      const all: SentNotification[] = data?.notifications || [];
      setSentNotifs(all.sort((a, b) => b.createdAt - a.createdAt));
    } catch {}
    setNotifsLoading(false);
  };

  const handleDeleteNotification = async (id: string) => {
    setDeletingIds(prev => new Set([...prev, id]));
    try {
      const data = await callScript('deleteNotification', { notifId: id });
      if (data?.success) {
        setSentNotifs(prev => prev.filter(n => n.id !== id));
      }
    } catch {}
    setDeletingIds(prev => { const next = new Set(prev); next.delete(id); return next; });
  };

  // 현재 필터에 보이는 발송 이력 일괄 삭제 ('전체' 필터면 전부, 특정 대상이면 그 대상만)
  const handleDeleteAllNotifications = async () => {
    if (deletingAll) return;
    const targets = sentNotifs.filter(n => notifFilter === '__all__' || n.targetEmail === notifFilter);
    if (targets.length === 0) { setConfirmDeleteAll(false); return; }
    setDeletingAll(true);
    const ids = new Set(targets.map(t => t.id));
    try {
      // 1차: 백엔드 일괄 삭제 (Apps Script 미배포 시 success:false → 폴백)
      const data = await callScript('deleteAllNotifications', { targetEmail: notifFilter });
      if (!data?.success) {
        // 폴백: 개별 순차 삭제 (동시 deleteRow 시 행 인덱스 경쟁 방지 → await로 직렬화)
        for (const t of targets) {
          await callScript('deleteNotification', { notifId: t.id }).catch(() => {});
        }
      }
      setSentNotifs(prev => prev.filter(n => !ids.has(n.id)));
    } catch {}
    setDeletingAll(false);
    setConfirmDeleteAll(false);
  };

  // 필터 전환 시 '전체 삭제' 확인 상태 리셋 (이전 필터 대상 오삭제 방지)
  useEffect(() => { setConfirmDeleteAll(false); }, [notifFilter]);

  const triggerSessionRefresh = async (userList: ApprovedUser[]) => {
    if (!onRefreshUserSessions || sessionRefreshing) return;
    setSessionRefreshing(true);
    const emails = userList
      .filter(u => u.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase())
      .map(u => u.email);
    await onRefreshUserSessions(emails);
    setSessionRefreshing(false);
  };

  useEffect(() => {
    fetchApprovedUsers().then(u => {
      setUsers(u);
      setLoading(false);
      triggerSessionRefresh(u);
    });
    fetchSentNotifications();
    loadYoutubeHistory();
    loadFeatureSettings();
    loadRequests();
  }, []);

  const handleRefresh = async () => {
    setLoading(true);
    loadRequests();
    const u = await fetchApprovedUsers();
    setUsers(u);
    setLoading(false);
    triggerSessionRefresh(u);
  };

  // ── 승인 대기 · 승인 취소 · 보안 기록 ──
  // 승인 요청은 스크립트가 '대기'로만 적는다 — 승인 명단에 넣는 길은 여기 '승인' 버튼(관리자 토큰)뿐이다.
  const loadRequests = async () => {
    try {
      const data = await callScript('listRequests');
      if (data?.error) { setRequestError('승인 대기 목록을 불러오지 못했습니다 — Apps Script 새 버전 배포를 확인하세요.'); return; }
      setRequests(data?.requests || []);
      setRequestError('');
    } catch {
      setRequestError('승인 대기 목록을 불러오지 못했습니다 — 네트워크 오류');
    }
  };

  const handleRequestDecision = async (email: string, action: 'approveRequest' | 'rejectRequest' | 'deleteRequest') => {
    if (requestBusy) return;
    setRequestBusy(email);
    try {
      const data = await callScript(action, { email });
      if (!data?.success) setRequestError(`${email} 처리 실패 — ${data?.error || '알 수 없는 오류'}`);
      else setRequestError('');
    } catch {
      setRequestError(`${email} 처리 실패 — 네트워크 오류`);
    }
    setRequestBusy('');
    if (action === 'approveRequest') await handleRefresh();
    else await loadRequests();
  };

  // 승인 취소 — 명단에서 지우고 '거절'로 남긴다(같은 계정이 곧바로 다시 요청하지 못하게). 두 번 눌러야 실행된다.
  const handleRevokeUser = async (email: string) => {
    if (revokeConfirm !== email) { setRevokeConfirm(email); return; }
    setRevokeConfirm('');
    setRequestBusy(email);
    try {
      const data = await callScript('removeUser', { email });
      if (!data?.success) setFeatureToggleError(`${email} · 승인 취소 실패 — ${data?.error || '알 수 없는 오류'}`);
    } catch {
      setFeatureToggleError(`${email} · 승인 취소 실패 — 네트워크 오류`);
    }
    setRequestBusy('');
    await handleRefresh();
  };

  const loadAudit = async () => {
    setAuditLoading(true);
    try {
      const data = await callScript('listAudit', { limit: 50 });
      setAuditEntries(data?.error ? [] : (data?.entries || []));
    } catch {
      setAuditEntries([]);
    }
    setAuditLoading(false);
  };

  // ── 계정 이전 (CLAUDE.md '관리자 계정 이전' 절) ──
  // 관리자 본인은 원본·대상 어느 쪽도 될 수 없다(관리자 데이터는 파일 가져오기로 다룬다).
  const nonAdminUsers = users.filter(u => u.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase());
  const migSrcUser = nonAdminUsers.find(u => u.email === migSrc) || null;
  const migDstUser = nonAdminUsers.find(u => u.email === migDst) || null;
  const resetMigration = () => { setMigPreview(null); setMigConfirm(false); setMigTyped(''); setMigResult(null); };
  const handleMigrationPreview = async () => {
    if (!onMigrationPreview || !migSrcUser || !migDstUser) return;
    setMigBusy('preview'); setMigResult(null); setMigConfirm(false); setMigTyped('');
    try { setMigPreview(await onMigrationPreview(migSrcUser, migDstUser)); }
    catch (e: any) { setMigPreview({ ok: false, blockers: [`조회 실패: ${String(e?.message || e)}`], warnings: [], files: [], features: [], source: null, target: null }); }
    setMigBusy('');
  };
  // ⚠️ 적용 게이트 3종 — 미리보기 ok + 확인 체크 + (대상에 데이터가 있으면) 대상 이메일 직접 입력.
  //    어느 하나도 빼지 말 것: 이 기능은 undo가 없고 대상 STATE를 통째로 교체한다.
  const migApplyAllowed = !!migPreview?.ok && migConfirm && !migBusy
    && (!migPreview?.target?.hasData || migTyped.trim().toLowerCase() === String(migPreview?.target?.email || '').toLowerCase());
  const handleMigrationApply = async () => {
    if (!onMigrationApply || !migApplyAllowed || !migSrcUser || !migDstUser) return;
    setMigBusy('apply');
    try { setMigResult(await onMigrationApply(migSrcUser, migDstUser)); }
    catch (e: any) { setMigResult({ ok: false, steps: [], error: String(e?.message || e) }); }
    setMigBusy('');
    setMigPreview(null); setMigConfirm(false); setMigTyped('');
    handleRefresh(); // 시트 기능 플래그가 바뀌었을 수 있다
  };

  const handleSendNotification = async () => {
    if (!notifMessage.trim()) return;
    setSending(true);
    setSendResult(null);
    try {
      const data = await callScript('sendNotification', { targetEmail: notifTarget, message: notifMessage.trim(), type: notifType });
      if (data?.success) {
        setSendResult('success');
        setNotifMessage('');
        fetchSentNotifications();
      } else {
        setSendResult('error');
      }
    } catch {
      setSendResult('error');
    } finally {
      setSending(false);
    }
  };

  const handleOpenSheet = () => {
    window.open(`https://docs.google.com/spreadsheets/d/${APPROVED_SHEET_ID}/edit`, '_blank');
  };

  // 공지 발송 대상 라벨 — 센티넬을 사람이 읽을 수 있는 문구로 변환
  const formatNotifTarget = (target: string) => {
    if (target === '__all__') return '전체';
    if (target === '__notebook__') return '학습자료 ON';
    // 리포트 공지 채널은 폐지됐지만(단일 URL 바로가기), 시트에 남은 옛 공지 행이 센티넬 원문으로
    // 보이지 않도록 라벨은 남겨 둔다. 새로 발송되는 경로는 더 이상 없다.
    if (target === '__report__') return '시장리포트 ON (폐지된 채널)';
    const u = users.find(x => x.email === target);
    return u?.name || (typeof target === 'string' ? target.split('@')[0] : String(target ?? ''));
  };

  return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        {/* 헤더 */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-xl font-bold text-white">관리자 페이지</h1>
            <p className="text-gray-500 text-sm mt-0.5">{adminEmail}</p>
          </div>
          <div className="flex items-center gap-2">
            {onOpenPortal && (
              <button
                onClick={onOpenPortal}
                className="flex items-center gap-1.5 bg-violet-800 hover:bg-violet-700 text-violet-100 text-sm font-semibold px-3 py-2 rounded-lg transition-colors"
                title="관리자 포털"
              >
                <LayoutDashboard size={14} />
                포털
              </button>
            )}
            <button
              onClick={onClose}
              className="bg-gray-700 hover:bg-gray-600 text-gray-200 text-sm font-semibold px-4 py-2 rounded-lg transition-colors"
            >
              나가기
            </button>
          </div>
        </div>

        {/* 승인 대기 — 요청은 '대기'로만 쌓이고 여기서 승인해야 승인 명단에 들어간다(스크립트가 강제) */}
        {(() => {
          const pending = requests.filter(r => r.status !== 'REJECTED');
          const rejected = requests.filter(r => r.status === 'REJECTED');
          return (
            <div className={`bg-gray-900 border rounded-2xl p-6 shadow-2xl mb-4 ${pending.length > 0 ? 'border-amber-600/60' : 'border-gray-800'}`}>
              <h2 className="text-white font-semibold mb-3">
                승인 대기
                <span className={`ml-2 text-sm font-normal ${pending.length > 0 ? 'text-amber-300' : 'text-gray-500'}`}>({pending.length}명)</span>
              </h2>
              {requestError && <p className="text-red-400 text-xs mb-2">{requestError}</p>}
              {pending.length === 0 ? (
                <p className="text-gray-600 text-sm text-center py-2">대기 중인 승인 요청이 없습니다.</p>
              ) : (
                <ul className="space-y-2">
                  {pending.map(r => (
                    <li key={r.email} className="bg-gray-800 rounded-lg px-3 py-2 flex items-center gap-2">
                      <div className="flex-1 min-w-0">
                        <span className="text-gray-200 text-xs truncate block">{r.email}</span>
                        <div className="text-gray-500 text-[10px] mt-0.5">요청: {r.requestedAt || '-'}</div>
                      </div>
                      <button
                        onClick={() => handleRequestDecision(r.email, 'approveRequest')}
                        disabled={!!requestBusy}
                        className="text-xs font-semibold px-3 py-1 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white disabled:opacity-50"
                      >
                        {requestBusy === r.email ? '처리 중…' : '승인'}
                      </button>
                      <button
                        onClick={() => handleRequestDecision(r.email, 'rejectRequest')}
                        disabled={!!requestBusy}
                        className="text-xs font-semibold px-3 py-1 rounded-md bg-red-900/70 hover:bg-red-800 text-red-200 disabled:opacity-50"
                      >
                        거절
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {rejected.length > 0 && (
                <details className="mt-3">
                  <summary className="text-gray-500 text-xs cursor-pointer select-none">
                    거절·승인 취소된 계정 {rejected.length}명 — 기록을 지우면 다시 요청할 수 있습니다
                  </summary>
                  <ul className="mt-2 space-y-1">
                    {rejected.map(r => (
                      <li key={r.email} className="flex items-center gap-2 text-[11px] text-gray-400 bg-gray-800/60 rounded px-2 py-1">
                        <span className="flex-1 min-w-0 truncate">{r.email}</span>
                        <span className="text-gray-600">{r.decidedAt}</span>
                        <button
                          onClick={() => handleRequestDecision(r.email, 'deleteRequest')}
                          disabled={!!requestBusy}
                          className="text-gray-400 hover:text-white border border-gray-700 rounded px-1.5 disabled:opacity-50"
                        >
                          기록 지우기
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          );
        })()}

        {/* 승인 사용자 목록 */}
        <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6 shadow-2xl">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-white font-semibold">
              승인된 사용자
              <span className="ml-2 text-gray-500 text-sm font-normal">
                {!loading && `(${users.length}명)`}
              </span>
            </h2>
            <div className="flex items-center gap-3">
              {sessionRefreshing && (
                <span className="flex items-center gap-1.5 text-xs text-sky-400">
                  <span className="w-3 h-3 border border-sky-500 border-t-transparent rounded-full animate-spin" />
                  접속현황 조회 중
                </span>
              )}
              <button
                onClick={handleRefresh}
                disabled={loading || sessionRefreshing}
                className="text-gray-400 hover:text-white text-sm transition-colors disabled:opacity-50"
              >
                새로고침
              </button>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-8 gap-2 text-gray-500">
              <div className="w-4 h-4 border-2 border-gray-600 border-t-gray-300 rounded-full animate-spin" />
              <span className="text-sm">불러오는 중...</span>
            </div>
          ) : users.length === 0 ? (
            <p className="text-gray-600 text-sm text-center py-6">승인된 사용자가 없습니다.</p>
          ) : (
            <ul className="space-y-2 max-h-72 overflow-y-auto">
              {users.map((u, i) => {
                const isAdminUser = u.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
                const featureDefs = [
                  { feat: 'feature1',       label: featureLabels[0], val: !!u.feature1,       onCls: 'text-orange-300 border-orange-700/60 bg-orange-900/40', offCls: 'text-gray-600 border-gray-700/30 bg-gray-800/40' },
                  { feat: 'feature2',       label: featureLabels[1], val: !!u.feature2,       onCls: 'text-green-300 border-green-700/60 bg-green-900/40',  offCls: 'text-gray-600 border-gray-700/30 bg-gray-800/40' },
                  { feat: 'feature3',       label: featureLabels[2], val: !!u.feature3,       onCls: 'text-sky-300 border-sky-700/60 bg-sky-900/40',        offCls: 'text-gray-600 border-gray-700/30 bg-gray-800/40' },
                  { feat: 'youtubeEnabled', label: featureLabels[3], val: !!u.youtubeEnabled, onCls: 'text-red-300 border-red-700/60 bg-red-900/40',        offCls: 'text-gray-600 border-gray-700/30 bg-gray-800/40' },
                  { feat: 'notebookEnabled',label: featureLabels[4], val: !!u.notebookEnabled,onCls: 'text-violet-300 border-violet-700/60 bg-violet-900/40',offCls: 'text-gray-600 border-gray-700/30 bg-gray-800/40' },
                  { feat: 'reportEnabled',  label: featureLabels[5], val: !!u.reportEnabled,  onCls: 'text-teal-300 border-teal-700/60 bg-teal-900/40',      offCls: 'text-gray-600 border-gray-700/30 bg-gray-800/40' },
                  { feat: 'flowEnabled',    label: featureLabels[6], val: !!u.flowEnabled,    onCls: 'text-indigo-300 border-indigo-700/60 bg-indigo-900/40',offCls: 'text-gray-600 border-gray-700/30 bg-gray-800/40' },
                  { feat: 'backtestEnabled',label: featureLabels[7], val: !!u.backtestEnabled,onCls: 'text-emerald-300 border-emerald-700/60 bg-emerald-900/40',offCls: 'text-gray-600 border-gray-700/30 bg-gray-800/40' },
                  { feat: 'ledgerEnabled',  label: featureLabels[8], val: !!u.ledgerEnabled,  onCls: 'text-amber-300 border-amber-700/60 bg-amber-900/40',    offCls: 'text-gray-600 border-gray-700/30 bg-gray-800/40' },
                  { feat: 'rateEnabled',    label: featureLabels[9], val: !!u.rateEnabled,    onCls: 'text-sky-300 border-sky-700/60 bg-sky-900/40',          offCls: 'text-gray-600 border-gray-700/30 bg-gray-800/40' },
                  { feat: 'aiSearchEnabled',label: featureLabels[10], val: !!u.aiSearchEnabled, onCls: 'text-fuchsia-300 border-fuchsia-700/60 bg-fuchsia-900/40', offCls: 'text-gray-600 border-gray-700/30 bg-gray-800/40' },
                ];
                return (
                  <li key={i} className="bg-gray-800 rounded-lg px-3 py-2">
                    <div className="flex items-center gap-2">
                      <div className={`w-2 h-2 rounded-full flex-shrink-0 ${u.resetFlag ? 'bg-yellow-400' : 'bg-green-400'}`} />
                      <div className="flex-1 min-w-0">
                        {u.name && <div className="text-gray-100 text-xs font-semibold truncate">{u.name}</div>}
                        <span className="text-gray-400 text-xs truncate block">{u.email}</span>
                        {u.registeredAt && (
                          <div className="text-gray-600 text-[10px] mt-0.5">가입일: {u.registeredAt}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-1 ml-auto flex-shrink-0 flex-wrap justify-end">
                        {u.resetFlag && (
                          <span className="text-[10px] bg-yellow-900/60 text-yellow-300 border border-yellow-700/50 px-1.5 py-0.5 rounded-full">
                            PIN초기화
                          </span>
                        )}
                        {isAdminUser ? (
                          <>
                            {u.feature2 && <span className="text-[10px] bg-green-900/60 text-green-300 border border-green-700/50 px-1.5 py-0.5 rounded-full">기능2</span>}
                            <span className="text-[10px] bg-blue-900 text-blue-300 px-1.5 py-0.5 rounded-full">관리자</span>
                          </>
                        ) : (
                          <>
                            {userAccessStatus[u.email] === true && (
                              <span className="text-[10px] bg-emerald-900/60 text-emerald-300 border border-emerald-700/50 px-1.5 py-0.5 rounded-full">허용</span>
                            )}
                            {userAccessStatus[u.email] === false && (
                              <span className="text-[10px] bg-red-900/60 text-red-300 border border-red-700/50 px-1.5 py-0.5 rounded-full">차단</span>
                            )}
                            {(() => {
                              const ds = userDriveStatus[u.email];
                              if (ds === 'checking') return (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-full border bg-gray-800/60 text-gray-400 border-gray-700/40 flex items-center gap-1">
                                  <span className="w-2 h-2 border border-gray-500 border-t-transparent rounded-full animate-spin inline-block" />
                                  Drive확인중
                                </span>
                              );
                              if (ds === 'found') return (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-full border bg-sky-900/50 text-sky-300 border-sky-700/50">Drive✓</span>
                              );
                              if (ds === 'not_found') return (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-full border bg-red-900/50 text-red-300 border-red-700/50" title="Drive 폴더 없음 — 앱에 최초 로그인하면 자동 생성됩니다">Drive✗</span>
                              );
                              if (ds === 'error') return (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-full border bg-amber-900/50 text-amber-300 border-amber-700/50" title="Drive API 오류 — 관리자 토큰 만료 또는 권한 없음 (새로고침 시도)">Drive?</span>
                              );
                              return null;
                            })()}
                            {userLastSeen[u.email] && (() => {
                              const { label, isOnline } = formatLastSeen(userLastSeen[u.email]);
                              return (
                                <span className={`text-[10px] px-1.5 py-0.5 rounded-full border flex items-center gap-1 ${
                                  isOnline
                                    ? 'bg-green-950/70 text-green-300 border-green-700/50'
                                    : 'bg-gray-800/60 text-gray-400 border-gray-700/40'
                                }`}>
                                  <span className={`inline-block w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-green-400' : 'bg-gray-500'}`} />
                                  {label}
                                </span>
                              );
                            })()}
                            {onViewUser && (
                              <button
                                onClick={() => !switching && onViewUser(u.email)}
                                disabled={switching}
                                className={`text-[10px] border px-1.5 py-0.5 rounded-full transition-colors ${
                                  switching
                                    ? 'bg-gray-800/40 text-gray-600 border-gray-700/30 cursor-not-allowed'
                                    : 'bg-green-900/60 hover:bg-green-800/80 text-green-300 border-green-700/50'
                                }`}
                              >
                                {switching ? '전환 중...' : '접속'}
                              </button>
                            )}
                            <button
                              onClick={() => handleRevokeUser(u.email)}
                              onBlur={() => revokeConfirm === u.email && setRevokeConfirm('')}
                              disabled={!!requestBusy}
                              title="승인 명단에서 지우고 '거절'로 남깁니다(다시 요청 불가 — 승인 대기 칸에서 기록을 지우면 풀림)"
                              className={`text-[10px] border px-1.5 py-0.5 rounded-full transition-colors disabled:opacity-50 ${
                                revokeConfirm === u.email
                                  ? 'bg-red-700 text-white border-red-500'
                                  : 'bg-gray-800/60 hover:bg-red-900/60 text-gray-400 hover:text-red-200 border-gray-700/50'
                              }`}
                            >
                              {requestBusy === u.email ? '취소 중…' : revokeConfirm === u.email ? '정말 취소?' : '승인 취소'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    {/* 기능 ON/OFF 토글 — 비관리자 전용.
                        ⚠️ flex-wrap 필수 — 라벨 길이가 시트 헤더에서 오므로 예측 불가하고,
                        7개가 되면 좁은 폭에서 잘려 클릭 불가가 된다(분배금 툴바와 동일 처방).
                        ⚠️ 이 주석을 아래 여는 괄호 안쪽으로 옮기지 말 것 — 거기는 표현식 위치라
                        JSX 주석이 아니라 빈 객체 리터럴로 파싱돼 빌드가 깨진다. */}
                    {!isAdminUser && (
                      <div className="flex flex-wrap items-center gap-1 mt-1.5 ml-4">
                        {featureDefs.map(({ feat, label, val, onCls, offCls }) => {
                          const togKey = `${u.email}:${feat}`;
                          const isToggling = togglingKey === togKey;
                          return (
                            <button
                              key={feat}
                              onClick={() => !togglingKey && handleToggleFeature(u.email, feat, val)}
                              disabled={!!togglingKey}
                              title={`${label}: ${val ? 'ON — 클릭하여 끄기' : 'OFF — 클릭하여 켜기'}`}
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded border transition-all disabled:opacity-50 ${val ? onCls : offCls}`}
                            >
                              {isToggling
                                ? <span className="inline-block w-2 h-2 border border-current border-t-transparent rounded-full animate-spin align-middle" />
                                : `${label} ${val ? 'ON' : 'OFF'}`}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {!isAdminUser && featureToggleError.startsWith(`${u.email} ·`) && (
                      <div className="text-[10px] text-red-400 mt-1 ml-4">{featureToggleError.replace(`${u.email} · `, '')}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {/* 사용자 추가/시트 버튼 */}
          <div className="mt-5 pt-5 border-t border-gray-800">
            <p className="text-gray-500 text-sm mb-3">
              승인은 위 '승인 대기', 취소는 각 사용자의 '승인 취소' 버튼으로 합니다. 시트에서 직접 고쳐도 됩니다.
            </p>
            <button
              onClick={handleOpenSheet}
              className="w-full flex items-center justify-center gap-2 bg-green-700 hover:bg-green-600 text-white font-semibold py-2.5 px-4 rounded-xl transition-colors"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 3c1.93 0 3.5 1.57 3.5 3.5S13.93 13 12 13s-3.5-1.57-3.5-3.5S10.07 6 12 6zm7 13H5v-.23c0-.62.28-1.2.76-1.58C7.47 15.82 9.64 15 12 15s4.53.82 6.24 2.19c.48.38.76.97.76 1.58V19z"/>
              </svg>
              구글 시트에서 사용자 관리
            </button>
            <p className="text-gray-600 text-xs mt-2 text-center">
              A열: RESET / B열: 이메일 / C열: 이름 / D열: 가입일(YYYY-MM-DD) / E~J열: 기능1~6 (ON/OFF)
            </p>

            <a
              href="https://console.cloud.google.com/auth/audience?project=useful-maxim-493212-r8"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 w-full flex items-center justify-center gap-2 bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white text-sm font-medium py-2.5 px-4 rounded-xl transition-colors border border-gray-700"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z"/>
              </svg>
              Google Cloud Console (테스트 사용자 관리)
            </a>

            <button
              onClick={() => {
                const pw = window.prompt('비밀번호를 입력하세요');
                if (pw === COLAB_PASSWORD) window.open(COLAB_URL, '_blank');
              }}
              className="mt-3 w-full flex items-center justify-center gap-2 bg-orange-600 hover:bg-orange-500 text-white text-sm font-semibold py-2.5 px-4 rounded-xl transition-colors"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm0 2c5.523 0 10 4.477 10 10S17.523 22 12 22 2 17.523 2 12 6.477 2 12 2zm-1 5v10l7-5-7-5z"/>
              </svg>
              Google Colab 열기
            </button>
          </div>
        </div>

        {/* 계정 이전 — 옛 계정 Drive 데이터를 새 계정 폴더로 (CLAUDE.md '관리자 계정 이전' 절) */}
        {onMigrationPreview && onMigrationApply && (
          <div className="bg-gray-900 border border-gray-800 rounded-2xl p-6 shadow-2xl mt-6">
            <h2 className="text-white font-semibold mb-1">계정 이전</h2>
            <p className="text-gray-500 text-xs leading-relaxed mb-4">
              옛 계정의 Drive 데이터(계좌·종목·기록·입출금·메모달력·관심종목·흐름도·백테스트·가계부·차트 설정)를
              새 계정 폴더로 복사하고 시트의 기능 ON/OFF를 맞춥니다. 원본은 읽기만 하고, 대상에는 이미 있는 파일만 덮어씁니다.
              되돌리기는 없으니 미리보기를 확인한 뒤 적용하세요. 전제: 대상 계정이 시트에 승인돼 있고, 그 계정으로
              로그인해 계좌를 하나 만들어 둔 상태(그래야 덮어쓸 STATE 파일이 사용자 소유로 생깁니다).
            </p>
            <div className="grid grid-cols-2 gap-2 mb-3">
              <label className="text-[11px] text-gray-400">
                원본(옛 계정)
                <select
                  value={migSrc}
                  onChange={e => { setMigSrc(e.target.value); resetMigration(); }}
                  disabled={!!migBusy}
                  className="mt-1 w-full bg-gray-800 border border-gray-700 text-gray-200 text-xs rounded-lg px-2 py-1.5 focus:outline-none focus:border-sky-500 disabled:opacity-50"
                >
                  <option value="">선택</option>
                  {nonAdminUsers.map(u => <option key={u.email} value={u.email}>{u.name ? `${u.name} · ` : ''}{u.email}</option>)}
                </select>
              </label>
              <label className="text-[11px] text-gray-400">
                대상(새 계정)
                <select
                  value={migDst}
                  onChange={e => { setMigDst(e.target.value); resetMigration(); }}
                  disabled={!!migBusy}
                  className="mt-1 w-full bg-gray-800 border border-gray-700 text-gray-200 text-xs rounded-lg px-2 py-1.5 focus:outline-none focus:border-amber-500 disabled:opacity-50"
                >
                  <option value="">선택</option>
                  {nonAdminUsers.filter(u => u.email !== migSrc).map(u => <option key={u.email} value={u.email}>{u.name ? `${u.name} · ` : ''}{u.email}</option>)}
                </select>
              </label>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={handleMigrationPreview}
                disabled={!migSrcUser || !migDstUser || !!migBusy}
                className="bg-sky-800 hover:bg-sky-700 disabled:opacity-50 disabled:cursor-not-allowed text-sky-100 text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors"
              >
                {migBusy === 'preview' ? '조회 중...' : '미리보기'}
              </button>
              {(migPreview || migResult) && !migBusy && (
                <button onClick={resetMigration} className="text-gray-500 hover:text-gray-300 text-xs transition-colors">초기화</button>
              )}
            </div>
            {migPreview && (
              <div className="mt-4 space-y-3">
                {migPreview.blockers?.length > 0 && (
                  <ul className="space-y-1">
                    {migPreview.blockers.map((b, i) => <li key={i} className="text-red-400 text-[11px] leading-relaxed">✗ {b}</li>)}
                  </ul>
                )}
                {migPreview.warnings?.length > 0 && (
                  <ul className="space-y-1">
                    {migPreview.warnings.map((w, i) => <li key={i} className="text-amber-400 text-[11px] leading-relaxed">⚠ {w}</li>)}
                  </ul>
                )}
                {(migPreview.source?.summary || migPreview.target?.summary) && (
                  <div className="grid grid-cols-2 gap-2">
                    <MigSummary title={`원본 · ${migPreview.source?.email || migSrc}`} s={migPreview.source?.summary} tone="src" />
                    <MigSummary title={`대상 · ${migPreview.target?.email || migDst}`} s={migPreview.target?.summary} tone="dst" />
                  </div>
                )}
                {migPreview.files?.length > 0 && (
                  <ul className="text-[10px] space-y-0.5">
                    {migPreview.files.map(f => {
                      const cls = f.action === 'update' ? 'text-green-300' : f.action === 'blocked' ? 'text-red-400' : 'text-gray-500';
                      const txt = f.action === 'update' ? '덮어씀'
                        : f.action === 'blocked' ? '대상에 없음 — 이전 불가'
                        : f.action === 'skip-target-missing' ? '대상에 없음 — 건너뜀'
                        : '원본에 없음 — 건너뜀';
                      return <li key={f.key} className={cls}>· {f.label} <span className="text-gray-600">{f.name}</span> — {txt}</li>;
                    })}
                  </ul>
                )}
                <div className="text-[10px] text-gray-400">
                  기능 플래그: {migPreview.features?.length
                    ? migPreview.features.map(d => `${d.feature} → ${d.value ? 'ON' : 'OFF'}`).join(' · ')
                    : '변경 없음(원본과 동일)'}
                </div>
                {migPreview.ok && (
                  <div className="border-t border-gray-800 pt-3 space-y-2">
                    <label className="flex items-start gap-2 text-[11px] text-gray-300 cursor-pointer">
                      <input type="checkbox" checked={migConfirm} onChange={e => setMigConfirm(e.target.checked)} className="mt-0.5" />
                      <span>대상 계정 <span className="text-amber-300">{migPreview.target?.email}</span>의 현재 데이터가 원본 내용으로 전부 교체되는 것을 확인했습니다.</span>
                    </label>
                    {migPreview.target?.hasData && (
                      <label className="block text-[11px] text-gray-400">
                        대상에 이미 데이터가 있습니다. 확인을 위해 대상 이메일을 그대로 입력하세요.
                        <input
                          value={migTyped}
                          onChange={e => setMigTyped(e.target.value)}
                          placeholder={migPreview.target?.email}
                          className="mt-1 w-full bg-gray-800 border border-gray-700 text-gray-200 text-xs rounded-lg px-2 py-1.5 focus:outline-none focus:border-amber-500"
                        />
                      </label>
                    )}
                    <button
                      onClick={handleMigrationApply}
                      disabled={!migApplyAllowed}
                      className="w-full bg-amber-700 hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold py-2 rounded-xl transition-colors"
                    >
                      {migBusy === 'apply' ? '이전 중... 창을 닫지 마세요' : '이전 실행'}
                    </button>
                  </div>
                )}
              </div>
            )}
            {migResult && (
              <div className="mt-4 space-y-1">
                <p className={`text-[11px] font-semibold ${migResult.ok ? 'text-green-400' : 'text-red-400'}`}>
                  {migResult.ok ? '✓ 이전 완료 — 대상 계정으로 로그인해 화면을 확인하세요.' : `✗ 이전 실패${migResult.error ? ` — ${migResult.error}` : ''}`}
                </p>
                {(migResult.steps || []).map((st, i) => (
                  <div key={i} className={`text-[10px] ${st.status === 'ok' ? 'text-green-300' : st.status === 'fail' ? 'text-red-400' : 'text-gray-500'}`}>
                    {st.status === 'ok' ? '✓' : st.status === 'fail' ? '✗' : '–'} {st.label}{st.detail ? ` — ${st.detail}` : ''}
                  </div>
                ))}
                {migResult.backupName && (
                  <p className="text-[10px] text-gray-500">덮어쓰기 직전 대상 STATE 백업: Index_Data_Admin/{migResult.backupName}</p>
                )}
              </div>
            )}
          </div>
        )}

        {/* 공지 보내기 */}
        <div className="mt-4 bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-3">
          <p className="text-blue-400 text-xs font-semibold uppercase tracking-wider">📢 공지 보내기</p>
          <div className="space-y-2">
            <div className="flex gap-2">
              <select
                value={notifTarget}
                onChange={e => setNotifTarget(e.target.value)}
                className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-gray-200 text-xs focus:outline-none focus:border-blue-500"
              >
                <option value="__all__">전체 사용자</option>
                {users.filter(u => u.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()).map(u => (
                  <option key={u.email} value={u.email}>{u.name ? `${u.name} (${u.email})` : u.email}</option>
                ))}
              </select>
              <select
                value={notifType}
                onChange={e => setNotifType(e.target.value)}
                className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-gray-200 text-xs focus:outline-none focus:border-blue-500"
              >
                <option value="info">정보</option>
                <option value="success">성공</option>
                <option value="warning">경고</option>
                <option value="error">오류</option>
              </select>
            </div>
            <textarea
              value={notifMessage}
              onChange={e => setNotifMessage(e.target.value)}
              placeholder="전달할 공지 내용을 입력하세요..."
              rows={3}
              className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-gray-200 text-xs placeholder-gray-600 focus:outline-none focus:border-blue-500 resize-none"
            />
            <div className="flex items-center gap-2">
              <button
                onClick={handleSendNotification}
                disabled={sending || !notifMessage.trim()}
                className="flex-1 flex items-center justify-center gap-2 bg-blue-700 hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold py-2 px-4 rounded-lg transition-colors"
              >
                {sending ? (
                  <><div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />전송 중...</>
                ) : '전송'}
              </button>
              {sendResult === 'success' && <span className="text-green-400 text-xs">✓ 전송 완료</span>}
              {sendResult === 'error' && <span className="text-red-400 text-xs">✗ 전송 실패</span>}
            </div>
          </div>

          {/* 발송 이력 */}
          <div className="pt-3 border-t border-gray-800">
            <div className="flex items-center justify-between mb-2">
              <span className="text-gray-400 text-xs font-semibold">📋 발송 이력</span>
              <button
                onClick={fetchSentNotifications}
                disabled={notifsLoading}
                className="text-gray-600 hover:text-gray-400 text-xs transition-colors disabled:opacity-50"
              >
                {notifsLoading ? '불러오는 중...' : '새로고침'}
              </button>
            </div>

            {/* 필터 탭 + 전체 삭제 */}
            {sentNotifs.length > 0 && (() => {
              const uniqueTargets = [...new Set(sentNotifs.map(n => n.targetEmail))].filter(e => typeof e === 'string' && e !== '__all__');
              const filteredCount = sentNotifs.filter(n => notifFilter === '__all__' || n.targetEmail === notifFilter).length;
              return (
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex gap-1 flex-wrap">
                    <button
                      onClick={() => setNotifFilter('__all__')}
                      className={`text-xs px-2 py-0.5 rounded-full border transition-colors ${
                        notifFilter === '__all__'
                          ? 'bg-blue-900/60 border-blue-700/60 text-blue-300'
                          : 'bg-gray-800 border-gray-700 text-gray-500 hover:text-gray-300'
                      }`}
                    >
                      전체
                    </button>
                    {uniqueTargets.map(email => (
                        <button
                          key={email}
                          onClick={() => setNotifFilter(email)}
                          className={`text-xs px-2 py-0.5 rounded-full border transition-colors ${
                            notifFilter === email
                              ? 'bg-blue-900/60 border-blue-700/60 text-blue-300'
                              : 'bg-gray-800 border-gray-700 text-gray-500 hover:text-gray-300'
                          }`}
                        >
                          {formatNotifTarget(email)}
                        </button>
                    ))}
                  </div>
                  {filteredCount > 0 && (
                    confirmDeleteAll ? (
                      <span className="flex items-center gap-1 flex-shrink-0">
                        <button
                          onClick={handleDeleteAllNotifications}
                          disabled={deletingAll}
                          className="text-xs px-2 py-0.5 rounded-full border border-red-700/60 bg-red-900/40 text-red-300 hover:bg-red-900/70 transition-colors disabled:opacity-50 whitespace-nowrap"
                        >
                          {deletingAll ? '삭제 중...' : `${filteredCount}건 삭제`}
                        </button>
                        <button
                          onClick={() => setConfirmDeleteAll(false)}
                          disabled={deletingAll}
                          className="text-xs px-2 py-0.5 rounded-full border border-gray-700 text-gray-400 hover:text-gray-200 transition-colors disabled:opacity-50"
                        >
                          취소
                        </button>
                      </span>
                    ) : (
                      <button
                        onClick={() => setConfirmDeleteAll(true)}
                        className="text-xs px-2 py-0.5 rounded-full border border-gray-700 text-gray-500 hover:text-red-400 hover:border-red-700/50 transition-colors flex-shrink-0 whitespace-nowrap"
                      >
                        전체 삭제
                      </button>
                    )
                  )}
                </div>
              );
            })()}

            {/* 이력 목록 — 알림장 스타일 */}
            {(() => {
              const filtered = sentNotifs.filter(n =>
                notifFilter === '__all__' || n.targetEmail === notifFilter
              );
              if (notifsLoading && sentNotifs.length === 0) {
                return (
                  <div className="flex items-center justify-center py-4 text-gray-600 text-xs gap-1.5">
                    <div className="w-3 h-3 border border-gray-600 border-t-gray-400 rounded-full animate-spin" />
                    불러오는 중...
                  </div>
                );
              }
              if (filtered.length === 0) {
                return <p className="text-gray-700 text-xs text-center py-3">발송 이력이 없습니다.</p>;
              }
              return (
                <div
                  className="rounded-lg overflow-y-auto border border-gray-700/40 max-h-60"
                  style={RULED_BG_STYLE}
                >
                  {filtered.map((n, i) => {
                    const dot = NOTIFY_HEX[n.type] || NOTIFY_HEX.info;
                    const d = new Date(n.createdAt);
                    const dateStr = `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
                    const targetLabel = formatNotifTarget(n.targetEmail);
                    return (
                      <div
                        key={n.id}
                        className={`flex items-start gap-2 px-3 py-2 ${i < filtered.length - 1 ? 'border-b border-gray-700/30' : ''}`}
                      >
                        <span className="w-1.5 h-1.5 rounded-full flex-shrink-0 mt-1.5" style={{ backgroundColor: dot }} />
                        <div className="flex-1 min-w-0">
                          <p className="text-gray-200 text-xs leading-relaxed break-words">{typeof n.message === 'string' ? n.message : String(n.message ?? '')}</p>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-gray-600 text-xs">{dateStr}</span>
                            <span className="text-gray-700 text-xs">·</span>
                            <span className="text-gray-500 text-xs">{targetLabel}</span>
                          </div>
                        </div>
                        <button
                          onClick={() => handleDeleteNotification(n.id)}
                          disabled={deletingIds.has(n.id)}
                          className="text-gray-700 hover:text-red-400 text-sm leading-none transition-colors disabled:opacity-40 flex-shrink-0 mt-0.5"
                          title="삭제"
                        >
                          {deletingIds.has(n.id) ? (
                            <span className="w-3 h-3 border border-gray-600 border-t-gray-400 rounded-full animate-spin inline-block" />
                          ) : '×'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </div>

        {/* 인트로 영상 — 켜기·처음 영상·게시(모든 사용자 공통, /api/intro-settings) */}
        <IntroSettingsCard />
        <OcrIssuesCard />

        {/* YouTube 채널 링크 설정 */}
        {onSetYoutubeUrl && (
          <div className="mt-4 bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-3">
            <p className="text-red-400 text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5">
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-3.5 h-3.5">
                <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
              </svg>
              YouTube 채널 링크
            </p>
            <p className="text-gray-500 text-xs">
              링크를 설정하면 모든 사용자의 상단 바에 YouTube 버튼이 표시됩니다.
            </p>
            <div className="flex gap-2">
              <input
                type="url"
                value={youtubeInput}
                onChange={e => { setYoutubeInput(e.target.value); if (youtubeMsg) setYoutubeMsg(null); }}
                placeholder="https://www.youtube.com/@channel"
                className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-gray-200 text-xs placeholder-gray-600 focus:outline-none focus:border-red-500"
              />
              <button
                onClick={async () => {
                  const newUrl = youtubeInput.trim();
                  const ok = await handleSaveYoutubeUrl(newUrl);
                  if (ok && newUrl) await saveYoutubeHistoryEntry(newUrl, youtubeHistory);
                }}
                disabled={youtubeSaving || (youtubeInput.trim() === youtubeUrl && youtubeMsg?.type !== 'error' && youtubeMsg?.type !== 'warn')}
                className="flex items-center gap-1.5 bg-red-700 hover:bg-red-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold py-2 px-4 rounded-lg transition-colors whitespace-nowrap"
              >
                {youtubeSaving ? (
                  <><div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />저장 중</>
                ) : '저장'}
              </button>
            </div>
            {youtubeUrl && (
              <div className="flex items-center gap-2">
                <span className="text-gray-500 text-xs">현재:</span>
                <a href={youtubeUrl} target="_blank" rel="noopener noreferrer" className="text-red-400 hover:text-red-300 text-xs underline decoration-dotted truncate flex-1">
                  {youtubeUrl}
                </a>
                <button
                  /* 리포트 카드와 동일 — 저장이 성공했을 때만 입력칸을 비운다. */
                  onClick={async () => { if (await handleSaveYoutubeUrl('')) setYoutubeInput(''); }}
                  disabled={youtubeSaving}
                  className="text-gray-600 hover:text-red-400 text-xs transition-colors shrink-0"
                >
                  삭제
                </button>
              </div>
            )}
            <SaveMsgLine msg={youtubeMsg} />

            {/* YouTube 링크 이력 */}
            {youtubeHistory.length > 0 && (
              <div className="pt-3 border-t border-gray-800">
                <span className="text-gray-500 text-xs font-semibold">링크 이력</span>
                <div
                  className="mt-2 rounded-lg overflow-y-auto border border-gray-700/40 max-h-44"
                  style={RULED_BG_STYLE}
                >
                  {youtubeHistory.map((h, i) => {
                    const d = new Date(h.savedAt);
                    const dateStr = `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
                    const isCurrent = h.url === youtubeUrl;
                    return (
                      <div
                        key={h.savedAt}
                        className={`flex items-start gap-2 px-3 py-2 ${i < youtubeHistory.length - 1 ? 'border-b border-gray-700/30' : ''}`}
                      >
                        <div className="flex-1 min-w-0">
                          <a
                            href={h.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`text-xs underline decoration-dotted truncate block ${isCurrent ? 'text-red-400' : 'text-gray-400 hover:text-gray-200'}`}
                          >
                            {h.url}
                          </a>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-gray-600 text-xs">{dateStr}</span>
                            {isCurrent && <span className="text-red-500/70 text-xs">현재 적용 중</span>}
                          </div>
                        </div>
                        {!isCurrent && (
                          <button
                            onClick={async () => {
                              const ok = await handleSaveYoutubeUrl(h.url);
                              if (!ok) return;
                              setYoutubeInput(h.url);
                              await saveYoutubeHistoryEntry(h.url, youtubeHistory);
                            }}
                            disabled={youtubeSaving}
                            className="text-gray-600 hover:text-red-400 text-xs transition-colors flex-shrink-0 disabled:opacity-40"
                            title="이 링크로 적용"
                          >
                            적용
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteYoutubeHistory(h.savedAt)}
                          className="text-gray-700 hover:text-red-400 text-sm leading-none transition-colors flex-shrink-0"
                          title="이력에서 삭제"
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 노트북LM 링크 관리 */}
        {onSetNotebookLinks && (
          <div className="mt-4 bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sky-400 text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                  <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                  <path d="M9 8.5a3 3 0 0 1 6 0" />
                  <rect x="8.5" y="10.5" width="2" height="2.5" rx="1" />
                  <rect x="13.5" y="10.5" width="2" height="2.5" rx="1" />
                </svg>
                노트북 LM 슬라이드
              </p>
              {renderNoticeToggle('notebook')}
            </div>
            <p className="text-gray-500 text-xs">
              링크를 추가하면 모든 사용자의 상단 바 노트북 아이콘 드롭다운에 표시됩니다.
              {!noticeOn('notebook') && <span className="text-gray-600"> 공지 OFF 상태라 등록해도 알림은 가지 않습니다.</span>}
            </p>

            {/* 추가 폼 */}
            <div className="space-y-2">
              <input
                type="text"
                value={nbTitle}
                onChange={e => setNbTitle(e.target.value)}
                placeholder="제목 (예: 2024년 투자 전략 팟캐스트)"
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-gray-200 text-xs placeholder-gray-600 focus:outline-none focus:border-sky-500"
              />
              <div className="flex gap-2">
                <input
                  type="url"
                  value={nbUrl}
                  onChange={e => setNbUrl(e.target.value)}
                  placeholder="https://notebooklm.google.com/..."
                  className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-gray-200 text-xs placeholder-gray-600 focus:outline-none focus:border-sky-500"
                />
                <button
                  onClick={handleAddNotebookLink}
                  disabled={nbSaving || !nbTitle.trim() || !nbUrl.trim()}
                  className="flex items-center gap-1.5 bg-sky-700 hover:bg-sky-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold py-2 px-4 rounded-lg transition-colors whitespace-nowrap"
                >
                  {nbSaving ? (
                    <><div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />추가 중</>
                  ) : '추가'}
                </button>
              </div>
            </div>

            {/* HTML 파일 업로드 (자체완결형 HTML → 관리자 Drive 저장 → 사용자 sandbox 뷰어로 열람) */}
            {onUploadStudyMaterial && (
              <div className="space-y-2 pt-2 border-t border-gray-800">
                <p className="text-gray-400 text-xs font-semibold">또는 HTML 파일 업로드</p>
                <p className="text-gray-600 text-[11px] leading-relaxed">
                  자체완결형 HTML 파일을 올리면 관리자 Drive에 저장되고, 사용자는 새 탭이 아닌 격리된 뷰어(iframe)에서 열람합니다.
                </p>
                <input
                  type="text"
                  value={nbFileTitle}
                  onChange={e => setNbFileTitle(e.target.value)}
                  placeholder="제목 (비우면 파일명 사용)"
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-gray-200 text-xs placeholder-gray-600 focus:outline-none focus:border-sky-500"
                />
                <div className="flex gap-2">
                  <input
                    ref={nbFileInputRef}
                    type="file"
                    accept=".html,.htm,text/html"
                    onChange={e => { setNbFile(e.target.files?.[0] ?? null); setNbUploadError(''); }}
                    className="flex-1 text-xs text-gray-400 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-gray-700 file:text-gray-200 hover:file:bg-gray-600 file:cursor-pointer"
                  />
                  <button
                    onClick={handleUploadStudyMaterialFile}
                    disabled={nbUploading || !nbFile}
                    className="flex items-center gap-1.5 bg-violet-700 hover:bg-violet-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold py-2 px-4 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {nbUploading ? (
                      <><div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />업로드 중</>
                    ) : '업로드'}
                  </button>
                </div>
                {nbUploadError && <p className="text-red-400 text-[11px]">{nbUploadError}</p>}
              </div>
            )}

            {/* 세미나 보고서 — 드라이브 「[000]_세미나 보고서」(src/seminarReports.ts) */}
            {onSeminarList && (
              <div className="space-y-2 pt-2 border-t border-gray-800">
                <div className="flex items-center gap-2">
                  <p className="text-gray-400 text-xs font-semibold flex-1">세미나 보고서</p>
                  <button
                    onClick={loadSeminarList}
                    disabled={semLoading}
                    className="flex items-center gap-1.5 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-gray-200 text-[11px] font-semibold py-1 px-3 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {semLoading ? <><div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />읽는 중</> : (semList ? '새로고침' : '목록 보기')}
                  </button>
                </div>
                {semError && <p className="text-red-400 text-[11px]">{semError}</p>}
                {semList && (semList.length === 0 ? (
                  <p className="text-gray-700 text-xs text-center py-1">보고서 없음</p>
                ) : (
                  <div className="rounded-lg border border-gray-700/40 overflow-y-auto max-h-48">
                    {semList.map(r => (
                      <div key={r.fileId} className="flex items-center gap-2 px-2 py-1.5 border-b border-gray-700/30 last:border-b-0 text-xs">
                        <span className="text-gray-500 whitespace-nowrap">{r.date ? `${r.date.slice(0, 4)}.${r.date.slice(4, 6)}.${r.date.slice(6, 8)}` : ''}</span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-900/40 border border-amber-700/50 text-amber-300 text-[10px] font-semibold whitespace-nowrap">{SEMINAR_KIND_LABEL[r.kind]}</span>
                        <span className="text-gray-200 flex-1 min-w-0 truncate" title={r.name}>{r.title}</span>
                        {semBusy[r.fileId] && semBusy[r.fileId] !== '…' && <span className="text-red-400 text-[10px] max-w-[140px] truncate" title={semBusy[r.fileId]}>{semBusy[r.fileId]}</span>}
                        {r.linked ? (
                          <span className="text-emerald-400 text-[11px] font-semibold whitespace-nowrap">연결됨</span>
                        ) : (
                          <button
                            onClick={() => handleAddSeminar(r)}
                            disabled={semBusy[r.fileId] === '…'}
                            className="bg-sky-700 hover:bg-sky-600 disabled:opacity-50 text-white text-[11px] font-semibold py-0.5 px-2.5 rounded transition-colors whitespace-nowrap"
                          >{semBusy[r.fileId] === '…' ? '…' : (r.gone ? '다시 추가' : '추가')}</button>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}

            {/* 링크 목록 */}
            {visibleNotebookLinks(notebookLinks).length === 0 ? (
              <p className="text-gray-700 text-xs text-center py-2">등록된 링크가 없습니다.</p>
            ) : (
              <div className="rounded-lg overflow-hidden border border-gray-700/40" style={RULED_BG_STYLE}>
                <div className="overflow-y-auto max-h-64">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-gray-700/50 bg-gray-800/60">
                        <th className="px-2 py-1.5 text-center text-gray-500 font-semibold w-8">#</th>
                        <th className="px-2 py-1.5 text-left text-gray-500 font-semibold whitespace-nowrap">등록일시</th>
                        <th className="px-2 py-1.5 text-left text-gray-500 font-semibold">제목</th>
                        <th className="px-2 py-1.5 text-left text-gray-500 font-semibold">링크</th>
                        <th className="px-1 py-1.5 w-8"></th>
                        <th className="px-2 py-1.5 w-6"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleNotebookLinks(notebookLinks).map((link, i, shown) => {
                        const d = new Date(link.createdAt);
                        const dateStr = `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
                        const isBusy = movingNbId !== null || deletingNbIds.has(link.createdAt);
                        return (
                          <tr key={link.createdAt} className={i < shown.length - 1 ? 'border-b border-gray-700/30' : ''}>
                            <td className="px-2 py-1.5 text-center text-gray-600">{i + 1}</td>
                            <td className="px-2 py-1.5 text-gray-500 whitespace-nowrap">{dateStr}</td>
                            <td className="px-2 py-1.5 text-gray-200 font-medium max-w-[120px] truncate">{link.title}</td>
                            <td className="px-2 py-1.5 max-w-[160px]">
                              {link.fileId && link.kind === 'seminar' ? (
                                <span className="inline-flex items-center gap-1 text-amber-300 text-[11px] font-semibold">
                                  <span className="px-1.5 py-0.5 rounded bg-amber-900/40 border border-amber-700/50">세미나</span>
                                  <span className="text-gray-500">보고서</span>
                                </span>
                              ) : link.fileId ? (
                                <span className="inline-flex items-center gap-1 text-violet-400 text-[11px] font-semibold">
                                  <span className="px-1.5 py-0.5 rounded bg-violet-900/40 border border-violet-700/50">HTML</span>
                                  <span className="text-gray-500">학습자료 파일</span>
                                </span>
                              ) : (
                                <a
                                  href={link.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-sky-500 hover:text-sky-300 underline decoration-dotted truncate block transition-colors"
                                  title={link.url}
                                >
                                  {link.url}
                                </a>
                              )}
                            </td>
                            <td className="px-1 py-1.5 text-center">
                              <div className="flex flex-col items-center gap-0">
                                <button
                                  onClick={() => handleMoveNotebookLink(link.createdAt, 'up')}
                                  disabled={i === 0 || isBusy}
                                  className="text-gray-600 hover:text-gray-300 leading-none disabled:opacity-20 transition-colors px-0.5"
                                  style={{ fontSize: '9px' }}
                                  title="위로"
                                >▲</button>
                                <button
                                  onClick={() => handleMoveNotebookLink(link.createdAt, 'down')}
                                  disabled={i === shown.length - 1 || isBusy}
                                  className="text-gray-600 hover:text-gray-300 leading-none disabled:opacity-20 transition-colors px-0.5"
                                  style={{ fontSize: '9px' }}
                                  title="아래로"
                                >▼</button>
                              </div>
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              <button
                                onClick={() => handleDeleteNotebookLink(link.createdAt)}
                                disabled={isBusy}
                                className="text-gray-700 hover:text-red-400 text-sm leading-none transition-colors disabled:opacity-40"
                                title="삭제"
                              >
                                {deletingNbIds.has(link.createdAt) ? (
                                  <span className="w-3 h-3 border border-gray-600 border-t-gray-400 rounded-full animate-spin inline-block" />
                                ) : '×'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 시장동향 리포트 링크 설정 — YouTube 채널 링크와 동일한 단일 URL 바로가기 */}
        {onSetReportUrl && (
          <div className="mt-4 bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-3">
            <p className="text-teal-400 text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
                <polyline points="16 7 22 7 22 13" />
              </svg>
              시장동향 리포트 링크
            </p>
            <p className="text-gray-500 text-xs">
              링크를 설정하면 시장리포트 ON 사용자의 상단 바 📈 버튼이 이 주소로 바로 연결됩니다(새 탭).
            </p>
            <div className="flex gap-2">
              <input
                type="url"
                value={reportInput}
                onChange={e => { setReportInput(e.target.value); if (reportMsg) setReportMsg(null); }}
                placeholder="https://..."
                className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-gray-200 text-xs placeholder-gray-600 focus:outline-none focus:border-teal-500"
              />
              <button
                onClick={() => handleSaveReportUrl(reportInput.trim())}
                /* ⚠️ 실패·경고 뒤에는 같은 URL로도 재시도할 수 있어야 한다. 값 비교만으로 잠그면
                   Drive는 됐는데 시트 배포만 실패한 경우 재시도 수단이 아예 없어진다. */
                disabled={reportSaving || (reportInput.trim() === reportUrl && reportMsg?.type !== 'error' && reportMsg?.type !== 'warn')}
                className="flex items-center gap-1.5 bg-teal-700 hover:bg-teal-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold py-2 px-4 rounded-lg transition-colors whitespace-nowrap"
              >
                {reportSaving ? (
                  <><div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />저장 중</>
                ) : '저장'}
              </button>
            </div>
            {reportUrl && (
              <div className="flex items-center gap-2">
                <span className="text-gray-500 text-xs">현재:</span>
                <a href={reportUrl} target="_blank" rel="noopener noreferrer" className="text-teal-400 hover:text-teal-300 text-xs underline decoration-dotted truncate flex-1">
                  {reportUrl}
                </a>
                <button
                  /* ⚠️ 성공했을 때만 입력칸을 비운다 — 결과를 기다리지 않고 먼저 비우면, 저장이 실패한 경우
                     '현재:' 줄은 그대로 남고 사용자가 친 URL만 사라져 삭제도 안 되고 입력도 잃는다. */
                  onClick={async () => { if (await handleSaveReportUrl('')) setReportInput(''); }}
                  disabled={reportSaving}
                  className="text-gray-600 hover:text-red-400 text-xs transition-colors shrink-0"
                >
                  삭제
                </button>
              </div>
            )}
            <SaveMsgLine msg={reportMsg} />
          </div>
        )}

        {/* PIN 관리 안내 */}
        <div className="mt-4 bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-3">
          <p className="text-yellow-400 text-xs font-semibold uppercase tracking-wider">비밀번호(PIN) 관리</p>
          <div className="text-gray-400 text-xs leading-relaxed space-y-2">
            <p>
              <span className="text-gray-200 font-medium">초기 비밀번호:</span>{' '}
              모든 사용자의 기본 비밀번호는 <span className="text-yellow-300 font-bold font-mono">0000</span>입니다.
              로그인 후 상단 <span className="text-blue-300">비번 변경</span> 버튼으로 언제든지 변경할 수 있습니다.
            </p>
            <p>
              <span className="text-gray-200 font-medium">PIN 저장 위치:</span>{' '}
              각 사용자의 PIN은 <span className="text-green-400">본인의 구글 드라이브</span>{' '}
              (Index_Data/portfolio_pin.json)에 저장됩니다.
              어느 기기/브라우저에서 로그인해도 동일한 PIN이 적용됩니다.
            </p>
            <p>
              <span className="text-gray-200 font-medium">비밀번호 초기화 (요청 시):</span>{' '}
              구글 시트 <span className="text-green-400">B열</span>에{' '}
              <span className="text-yellow-300 font-mono">RESET</span>{' '}입력 →
              해당 사용자 다음 로그인 시 <span className="text-yellow-300 font-bold">0000</span>으로 초기화됩니다.
              특정 비밀번호로 초기화하려면 <span className="text-yellow-300 font-mono">RESET:1234</span> 형식으로 입력하세요.
            </p>
          </div>
          <div className="bg-gray-800 rounded-lg p-3 font-mono text-xs text-gray-400">
            <div className="text-gray-500 mb-1">시트 B열 사용 예시</div>
            <div><span className="text-blue-400">A열(이메일)</span>{'            '}<span className="text-green-400">B열(초기화)</span></div>
            <div>arui114501@gmail.com</div>
            <div>nomin1fi@gmail.com{'    '}<span className="text-yellow-300">RESET</span><span className="text-gray-600">{'       '}← 0000으로 초기화</span></div>
            <div>user@gmail.com{'        '}<span className="text-yellow-300">RESET:5678</span><span className="text-gray-600">{'  '}← 5678로 초기화</span></div>
          </div>
        </div>

        {/* 승인 요청 안내 + 보안 기록 */}
        <div className="mt-4 bg-gray-900 border border-gray-800 rounded-xl p-4">
          <p className="text-gray-500 text-xs leading-relaxed">
            <span className="text-yellow-400 font-semibold">승인 요청 수신:</span>{' '}
            새 사용자가 승인을 요청하면 위 <span className="text-gray-300">승인 대기</span> 칸에 올라오고{' '}
            <span className="text-gray-300">{ADMIN_EMAIL}</span>로 메일이 갑니다(하루 최대 20통).
            관리자가 <span className="text-emerald-400">승인</span>을 눌러야만 들어올 수 있고, 새 사용자는 기능이 모두 꺼진 채 시작합니다.
          </p>
          <details className="mt-3" onToggle={e => { if ((e.target as HTMLDetailsElement).open && auditEntries === null) loadAudit(); }}>
            <summary className="text-gray-400 text-xs cursor-pointer select-none">
              보안 기록 (최근 50건) — 승인 요청·승인·거절·승인 취소·관리자 변경·권한 없는 시도
            </summary>
            <div className="mt-2">
              <button onClick={loadAudit} disabled={auditLoading} className="text-[11px] text-gray-400 hover:text-white mb-2 disabled:opacity-50">
                {auditLoading ? '불러오는 중…' : '새로고침'}
              </button>
              {auditEntries && auditEntries.length === 0 && !auditLoading && (
                <p className="text-gray-600 text-xs">기록이 없거나 불러오지 못했습니다.</p>
              )}
              {auditEntries && auditEntries.length > 0 && (
                <ul className="space-y-0.5 max-h-64 overflow-y-auto font-mono text-[10px]">
                  {auditEntries.map((a, i) => {
                    const denied = String(a.detail || '').startsWith('권한 없음');
                    return (
                      <li key={i} className={`flex flex-wrap gap-x-2 ${denied ? 'text-red-300' : 'text-gray-400'}`}>
                        <span className="text-gray-600">{a.at}</span>
                        <span>{a.who}</span>
                        <span className={denied ? '' : 'text-gray-200'}>{AUDIT_ACTION_LABEL[a.action] || a.action}</span>
                        {a.target && <span>{a.target}</span>}
                        {a.detail && <span className="text-gray-500">{a.detail}</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </details>
        </div>

        {/* API 진단 도구 */}
        <div className="mt-6 bg-gray-900 border border-gray-700 rounded-xl p-4">
          <h3 className="text-sm font-bold text-sky-400 mb-3">API 진단 도구</h3>
          <p className="text-xs text-gray-500 mb-3">ETF/종목 코드를 입력하고 각 API 단계별 응답을 확인합니다. 코드 수정 전 데이터 구조 파악에 사용하세요.</p>
          <div className="flex gap-2 mb-4">
            <input
              className="flex-1 bg-gray-800 border border-gray-600 rounded-lg px-3 py-2 text-white text-sm font-mono placeholder-gray-600 focus:outline-none focus:border-sky-500"
              placeholder="예: 360750  /  QQQ  /  005930"
              value={apiTestCode}
              onChange={e => setApiTestCode(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && runApiTest()}
            />
            <button
              onClick={runApiTest}
              disabled={apiTestLoading || !apiTestCode.trim()}
              className="px-4 py-2 bg-sky-600 hover:bg-sky-500 disabled:bg-gray-700 disabled:text-gray-500 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              {apiTestLoading ? '조회 중…' : '테스트'}
            </button>
          </div>

          {apiTestResult && (
            <div className="space-y-1.5">
              {apiTestResult.steps.map((step: any, i: number) => (
                <div key={i} className="bg-gray-800 rounded-lg p-2.5 flex gap-2.5 items-start">
                  <span className={`text-xs font-bold mt-0.5 shrink-0 w-3 ${step.status === 'ok' ? 'text-green-400' : step.status === 'fail' ? 'text-red-400' : 'text-gray-400'}`}>
                    {step.status === 'ok' ? '✓' : step.status === 'fail' ? '✗' : '·'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="text-xs text-gray-300 font-medium">{step.label}</span>
                    {step.data !== undefined && (
                      <pre className="mt-1 text-[10px] text-gray-400 whitespace-pre-wrap break-all leading-relaxed font-mono bg-gray-900 rounded p-1.5 max-h-40 overflow-y-auto">
                        {typeof step.data === 'string' ? step.data : JSON.stringify(step.data, null, 2)}
                      </pre>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
