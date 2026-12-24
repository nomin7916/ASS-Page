// @ts-nocheck
// 계좌 표 「📷 사진으로 보유 맞추기」(사용자 요청 2026-11-26) — 증권사 잔고 화면 사진을 올리면 이 계좌 주식 행의
// 보유수량·투자금액을 맞춘다. 사진 고르기 → 기기에서 줄이기 → /api/holdings-photo(구글 Gemini) → src/holdingsPhoto.ts
// 해석·계획 → 바로 넣기 + [되돌리기]. 사진에 없는 종목 = 0 + 메모(종목명 칸 📝, 마우스 올리면 보임).
// 키: 관리자는 사이트 키(내 키가 있으면 먼저) · 다른 사용자는 내 Gemini 키(내 Drive ai_settings.json — App의 keyApi가 읽고 쓴다).
// ⚠️ 사진은 저장하지 않는다(메모리에서 줄여 보내기만). ⚠️ 쓰기는 applyItems(앱 탭이 최신 prev 위에서 적용)로만.
import React, { useEffect, useRef, useState } from 'react';
import { X, Camera, RotateCcw, Lock, ExternalLink, BookOpen, ScanText, Info, ArrowUpRight, Plus, Pencil } from 'lucide-react';
import { generateId, formatNumber } from '../utils';
import { getTodayKST } from '../hooks/useMarketCalendar';
import { mergePastePhotos, PASTE_PHOTO_MAX, PASTE_PHOTO_ACCEPT, photoBudget, photoReadInit, photoReadStep, taxCalcOn } from '../taxCalcPaste';
import { syncCandidates, parseHoldingsText, planHoldingsSync, applyHoldingsPlan, undoHoldingsPlan, holdCounts, holdErrorText, looksLikeGeminiKey, maskKey, planCashSync, applyCashPlan, undoCashPlan,
  namesToResolve, photoKey, knownCodeFor, findCodeByName, planUsedIds, pickTargets, applyHoldingPick, mergeHoldUndo, unseenRows, unseenZeroPlan, markUnseenZero, autoZeroRows, keepAutoPlan, rankCodeSuggestions, mergeCodeSuggestions, acctCodeCands, KR_CODE_RE } from '../holdingsPhoto';
import { searchKrStockCodes, fetchStockInfo } from '../api';
import CodeSuggestList from './CodeSuggestList';
import { shrinkPhotoToB64 } from '../photoShrink';
import AiApiGuide, { AI_KEY_PAGE } from './AiApiGuide';
import { parseOcrHoldings, ocrHoldLine, ocrHoldBad, OCR_FLAG_TEXT, pickDivPlan, splitUsdHolds, continueOrderPhotos } from '../tradeOcr';
import { loadOcrEngine, ocrFile } from '../screenOcr';
import { photoRouteOf, photoCashKey, ocrTradePlan, tradeMergeAsk, closeOfMap, divPhotoOpts, planDivRows, divPlaceYear, divTodo, divDone, divPhotoCandsOf, planTaxPhotos, taxNextEvents, taxAskEvents, photoAcctsOf, acctOfPhoto, planPhotoAccounts, shotDateOf, planUsDivPhoto, usDivTodo } from '../photoRoute';
import { runTradePhoto, tradePhotoUndo, undoTradePhoto, tradeGapGroup, TRADE_STATUS_TEXT } from '../tradePhoto';
import { buildOcrIssue, sendOcrIssue } from '../ocrLog';
import { learnPhotoName } from '../etfBrand';
import PhotoExtraResult from './PhotoExtraResult';
import TradeMergeAsk from './TradeMergeAsk';
import { platformOf, brokerAppOf, writeBrokerApp, openBrokerApp, localStore, allBrokerApps, appsForPlatform, addCustomApp, removeCustomApp, BROKER_NAME_MAX } from '../brokerApps';

const KIND_LABEL = {
  update: { t: '바꿈', c: 'text-sky-300' },
  same: { t: '같음', c: 'text-gray-500' },
  zero: { t: '0으로', c: 'text-amber-300' },
  keep: { t: '그대로', c: 'text-gray-400' },
  add: { t: '새로 추가', c: 'text-emerald-300' },
  cut: { t: '그대로(못 읽음)', c: 'text-gray-400' },
  bad: { t: '넣지 않음', c: 'text-red-300' },
  pick: { t: '골라 주세요', c: 'text-amber-200' },
};
const KIND_ORDER = { update: 0, zero: 1, add: 2, pick: 3, bad: 4, keep: 5, cut: 6, same: 7 };
// fund = 펀드 행(보유수량 없음 — 매입금액·평가금액)
const qtyAmt = (v, usd, fund = false) => (fund
  ? `매입 ${formatNumber(Math.round(v.invest || 0))}원 · 평가 ${formatNumber(Math.round(v.eval || 0))}원`
  : usd
    ? `${formatNumber(v.qty)}주 · $${Number(v.invest || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `${formatNumber(v.qty)}주 · ${formatNumber(Math.round(v.invest))}원`);
const hasUndo = (u) => !!u && (Object.keys(u.restore || {}).length > 0 || (u.added || []).length > 0);

// 「골라 주세요」 한 종목 — 이 계좌의 다른 이름 종목에 넣기 · 추천 코드 · 코드 직접 입력 · 코드 없이 추가 · 넣지 않음(사용자 요청 2026-11-27)
function PickCard({ p, targets, extra, onChoose, disabled }) {
  const r = p.row;
  const [sel, setSel] = useState(() => (targets[0] && targets[0].score >= 0.5 ? targets[0].id : ''));
  const [typed, setTyped] = useState('');
  const title = r.photo || r.name;
  const amt = qtyAmt(r.after, false, !!r.fund);
  if (p.status !== 'wait') {
    return (
      <div className="flex items-center justify-between gap-2 flex-wrap rounded-md border border-gray-700/60 bg-gray-900/30 px-2.5 py-1.5 text-[12px]">
        <span className="text-gray-300 truncate max-w-[60%]">{title}</span>
        <span className={p.status === 'skip' ? 'text-gray-500' : 'text-emerald-300 font-semibold'}>{p.status === 'skip' ? '넣지 않음' : `✓ ${p.label}`}</span>
      </div>
    );
  }
  const code = typed.trim().toUpperCase();
  const codeOk = KR_CODE_RE.test(code);
  return (
    <div className="rounded-md border border-gray-700 bg-gray-900/50 px-2.5 py-2 space-y-1.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-gray-100 font-semibold">{title}</span>
        <span className="text-gray-300 tabular-nums text-[12px]">{amt}</span>
      </div>
      {targets.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11.5px] text-gray-400 shrink-0">이 계좌 {r.fund ? '펀드' : '종목'}에 넣기</span>
          <select value={sel} onChange={e => setSel(e.target.value)} className="flex-1 min-w-[150px] bg-[#0b1120] border border-gray-600 focus:border-sky-500 rounded px-1.5 py-1 text-[12px] text-gray-100 outline-none">
            <option value="">— 고르기 —</option>
            {targets.map(t => <option key={t.id} value={t.id}>{t.name}{t.code ? ` (${t.code})` : ''}{r.fund ? '' : ` · ${formatNumber(t.qty)}주`}</option>)}
          </select>
          <button type="button" disabled={disabled || !sel} onClick={() => { const t = targets.find(x => x.id === sel); if (t) onChoose({ to: 'item', itemId: t.id }, `이 계좌의 「${t.name}」에 넣었습니다`); }}
            className="px-2.5 py-1 rounded bg-sky-700 hover:bg-sky-600 disabled:bg-gray-700 disabled:text-gray-500 text-white text-[12px] font-bold">넣기</button>
        </div>
      )}
      {!r.fund && (
        <>
          <p className="text-[11.5px] text-gray-400">추천 종목코드 — 이름이 비슷한 순, 누르면 그 코드로 새로 넣고 현재가를 불러옵니다</p>
          <CodeSuggestList name={title} extra={extra} disabled={disabled} onPick={s => onChoose({ to: 'code', code: s.code, name: s.name, how: 'pick' }, `${s.name}(${s.code})로 넣었습니다`)} />
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11.5px] text-gray-400 shrink-0">종목코드 직접 입력</span>
            <input value={typed} onChange={e => setTyped(e.target.value)} placeholder="예: 069500" maxLength={6} spellCheck={false} autoComplete="off"
              className="w-[92px] bg-[#0b1120] border border-gray-600 focus:border-sky-500 rounded px-1.5 py-1 text-[12px] font-mono text-gray-100 outline-none" />
            <button type="button" disabled={disabled || !codeOk} onClick={() => onChoose({ to: 'code', code, how: 'typed' }, `종목코드 ${code}로 넣었습니다`)}
              className="px-2.5 py-1 rounded bg-sky-700 hover:bg-sky-600 disabled:bg-gray-700 disabled:text-gray-500 text-white text-[12px] font-bold">넣기</button>
            {typed && !codeOk && <span className="text-[11px] text-amber-300/90">6자리 코드(예: 069500 · 0091P0)</span>}
          </div>
        </>
      )}
      <div className="flex items-center gap-2 flex-wrap pt-0.5">
        <button type="button" disabled={disabled} onClick={() => onChoose({ to: 'new' }, r.fund ? '새 펀드 행으로 넣었습니다' : '코드 없이 넣었습니다 — 표의 노란 코드 칸에서 넣어 주세요')}
          className="px-2 py-0.5 rounded border border-gray-600 text-gray-300 hover:bg-gray-800 text-[11.5px]">{r.fund ? '새 펀드 행으로 추가' : '코드 없이 추가'}</button>
        <button type="button" disabled={disabled} onClick={() => onChoose(null, '')} className="px-2 py-0.5 rounded border border-gray-600 text-gray-400 hover:text-gray-200 hover:bg-gray-800 text-[11.5px]">넣지 않음</button>
      </div>
    </div>
  );
}

// usd = 해외 계좌(2026-11-26 — 키움 해외잔고 「외화」 화면 사진 → 보유수량·투자금액(USD, investAmountUsd + 매입단가 미러)). 원화 화면은 넣지 않는다(달러 원가를 알 수 없다).
// portfolios = 모든 계좌(다른 계좌의 같은·비슷한 이름에서 종목코드 찾기) · onCodeSet(id, code) = 코드로 넣은 새 행의 현재가 부르기(앱 탭)
// 화면(사용자 요청 2026-11-28 「글을 읽지 않고 감각적으로」): 큰 카메라 칸 하나(누르면 사진 고르기 · PC는 끌어 놓기·붙여넣기도) →
// 프로그램 읽기(OCR). 설명·주의·AI로 읽기(내 키)는 머리줄 ⓘ를 눌렀을 때만(more). initialFiles = 휴대폰 화면 카메라로 이미 고른 사진(열리자마자 읽기).
// 어떤 사진이든(사용자 요청 2026-12-03 — src/photoRoute.ts): 잔고·예수금 밖의 사진도 알아보고 그 카드에 넣는다 —
//   분배금 입금(divExYm·onDividend — 분배금 현황을 쓰는 계정만 App이 넘긴다) · 주문·체결내역(patchAccount·stockHistoryMap — 매매 내역 기록 tradeLog · 계좌 수량·예수금은 그대로) ·
//   과세(과표) 화면(onTaxEvents·onTaxEx — 과표 계산기, 분배금 현황과 같은 계정만).
// 사진 속 계좌번호(사용자 확정 2026-12-08 — src/photoRoute.ts planPhotoAccounts): ⚠️ 계좌에서 연 창(accountId 있음)은 모든 사진을 그 계좌에만
//   (사용자 확정 2026-12-11). accountId '' = 휴대폰 첫 화면 카메라·공유로 받은 캡처 — 계좌번호 끝자리·번호 뒤 글자(「AI」)와 맞는 계좌에 넣는다
//   (onPickAccount(pid)로 App이 그 계좌로 바꾸면 읽어 둔 글자로 이어서 넣는다 · 글자 인식을 다시 하지 않음). 판별하기 어려우면 알리고 고르게(phase 'pick').
//   해외 배당 상세(키움 「배당내역 상세」) → onDividendUsd(pid, code, exYm, 세후$, 세후원, 세금원) — 날짜가 없으면 사진을 찍은 달 칸.
//   해외배당 표(키움 「배당내역 · 해외배당」 — 옆으로 넘겨 찍은 여러 장은 한 줄로 합침) → 같은 onDividendUsd · 입금일의 지급월 칸 · 원화를 찍지 않은 칸은 그대로.
export default function HoldingsPhotoSync({ open, onClose, accountName = '', items = [], applyItems, isAdmin = false, viewingAs = false, keyApi = null, onOpenCalendarGuide = null, usd = false, portfolios = [], onCodeSet = null, initialFiles = null, onInitialFilesTaken = null, accountId = '', patchAccount = null, stockHistoryMap = null, divExYm = null, onDividend = null, onTaxEvents = null, onTaxEx = null, onPickAccount = null, onDividendUsd = null }) {
  const [run, setRun] = useState({ phase: 'idle' });
  const [more, setMore] = useState(false);
  const [drag, setDrag] = useState(false);
  const ocrFilesRef = useRef(null);
  // 증권사 앱(src/brokerApps.ts) — 휴대폰·태블릿에서만. 이 계좌 앱 = 큰 단추 · 다른 앱·더한 앱 = 작은 단추 · + = 앱 더하기(링크).
  // 누른 앱이 이 계좌의 앱이 된다. 앱에 다녀오면(화면이 가려졌다 다시 보이면) 카메라 칸이 빛난다.
  const [platform] = useState(() => (typeof navigator !== 'undefined' ? platformOf(navigator.userAgent, navigator.maxTouchPoints) : ''));
  const [app, setApp] = useState(null);
  const [apps, setApps] = useState([]);
  const [editApps, setEditApps] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addName, setAddName] = useState('');
  const [addLink, setAddLink] = useState('');
  const [addErr, setAddErr] = useState('');
  const [glow, setGlow] = useState(false);
  const [keyState, setKeyState] = useState({ loaded: false, key: '', canSave: false, error: '' });
  const [keyInput, setKeyInput] = useState('');
  const [keyEdit, setKeyEdit] = useState(false);
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyMsg, setKeyMsg] = useState('');
  const [showGuide, setShowGuide] = useState(false);
  const [pickNote, setPickNote] = useState('');
  const runId = useRef(0);
  const abortRef = useRef(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const portfoliosRef = useRef(portfolios);
  portfoliosRef.current = portfolios;
  const shmRef = useRef(stockHistoryMap);
  shmRef.current = stockHistoryMap;
  // 사진 속 계좌번호로 정한 계좌 — acctQ = 이번 묶음의 사진(글자 인식 결과)과 남은 차례(rest = 다른 계좌의 사진 · ask = 고를 사진) ·
  // acctNote = 「사진 속 계좌번호 끝 1234 → 해외계좌1234」 · pendingRef = 계좌를 바꾸는 동안 기다리는 사진(바뀌면 processRef로 이어서)
  const [acctQ, setAcctQ] = useState(null);
  const [acctNote, setAcctNote] = useState('');
  const pendingRef = useRef(null);
  // 인식 실패 기록(src/ocrLog.ts · 관리자 본인만) — 이번 시도의 길(ocr · ocr→ai · ai)·글자 인식 결과·맞추기 전 표
  const logCtxRef = useRef(null);
  const [logNote, setLogNote] = useState('');
  const processRef = useRef(null);
  useEffect(() => {
    const p = pendingRef.current;
    if (!p || p.pid !== accountId || p.run !== runId.current) return;
    pendingRef.current = null;
    if (processRef.current) processRef.current(p.photos, p.unknown, p.files);
  }, [accountId]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    if (!keyApi) { setKeyState({ loaded: true, key: '', canSave: false, error: '' }); return; }
    keyApi.load().then((r) => { if (alive) setKeyState({ loaded: true, key: r?.key || '', canSave: !!r?.canSave, error: r?.error || '' }); })
      .catch((e) => { if (alive) setKeyState({ loaded: true, key: '', canSave: false, error: String(e?.message || e) }); });
    return () => { alive = false; };
  }, [open, keyApi]);

  useEffect(() => () => { runId.current += 1; if (abortRef.current) { try { abortRef.current.abort(); } catch { /* 끝남 */ } } }, []);

  useEffect(() => {
    if (!open) return;
    const st = localStore();
    setApp(brokerAppOf(st, accountId));
    setApps(appsForPlatform(allBrokerApps(st), platform));
    setEditApps(false);
    setAdding(false);
  }, [open, accountId]);

  useEffect(() => {
    if (!open) return;
    let away = false;
    const onVis = () => {
      if (document.visibilityState === 'hidden') away = true;
      else if (away) { away = false; setGlow(true); }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [open]);

  // 창이 열린 동안 붙여넣은(Ctrl+V·⌘V) 캡처도 바로 읽는다 — 그림이 없는 붙여넣기(키 칸의 글자)는 건드리지 않는다.
  useEffect(() => {
    if (!open) return;
    const onPaste = (e) => {
      const files = Array.from((e.clipboardData && e.clipboardData.files) || []).filter(f => /^image\//.test((f && f.type) || ''));
      if (!files.length || !ocrFilesRef.current) return;
      e.preventDefault();
      ocrFilesRef.current(files);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [open]);

  // 휴대폰 화면 카메라로 고른 사진 — 키 확인이 끝난 뒤(프로그램이 못 읽을 때 AI로 넘길지 정하려고) 한 번만 읽는다.
  useEffect(() => {
    if (!open || !keyState.loaded || !initialFiles || !initialFiles.length) return;
    const list = initialFiles;
    if (onInitialFilesTaken) onInitialFilesTaken();
    if (ocrFilesRef.current) ocrFilesRef.current(list);
  }, [open, keyState.loaded, initialFiles]);

  // 「0으로」 두 번 누르기 — 4초 안에 다시 누르지 않으면 처음으로
  const [zeroAsk, setZeroAsk] = useState(false);
  useEffect(() => { if (!zeroAsk) return; const t = setTimeout(() => setZeroAsk(false), 4000); return () => clearTimeout(t); }, [zeroAsk]);

  // 인식 실패 기록(사용자 요청 2026-12-16 — src/ocrLog.ts · api/ocr-log.ts) — 관리자 본인만(관리자 접속 중 아님) · 시도마다 한 번 ·
  // 실패 문구가 있을 때만(오류 · AI로 넘어감 · 확인 필요 · 읽지 못한 줄 · 사진에 보이는데 못 읽은 종목 …) · 사진은 보내지 않는다.
  useEffect(() => {
    const ctx = logCtxRef.current;
    if (!open || !ctx || ctx.logged || !isAdmin || viewingAs || run.own) return; // own = 이 앱의 화면을 찍은 사진 — 인식 실패가 아니다
    if (run.phase !== 'done' && run.phase !== 'error') return;
    ctx.logged = true;
    const acct = (portfoliosRef.current || []).find(p => p && p.id === accountId) || null;
    const trade = run.ocr && run.ocr.trade;
    const issue = buildOcrIssue({
      path: ctx.path, phase: run.phase, model: run.model || '', host: typeof location !== 'undefined' ? location.host : '',
      acct: { name: accountName || (acct && acct.name) || '', type: (acct && acct.accountType) || '', usd },
      err: run.phase === 'error' ? { code: run.code || '', msg: run.msg || '', text: run.code === 'ocr' ? run.msg : holdErrorText(run.code) } : null,
      plan: run.plan || null,
      skipped: run.parsed ? run.parsed.skipped : [],
      bad: ((run.ocr && run.ocr.bad) || []).map(h => [h.name, (h.flags || []).filter(f => f !== 'noname').map(f => OCR_FLAG_TEXT[f]).join(' · ')]),
      unknown: (run.ocr && run.ocr.unknown) || 0,
      trades: ((trade && trade.results) || []).filter(r => !['ok', 'dup', 'intable', 'dayedit'].includes(r.status))
        .map(r => [`${r.date || r.rawDate || ''} ${r.name || r.code || ''} ${r.side === 'sell' ? '매도' : '매수'} ${r.qty || 0}주 @${r.price || 0}`, `${TRADE_STATUS_TEXT[r.status] || r.status}${r.reason ? ` (${r.reason})` : ''}`]),
      text: run.text || '',
      items: ctx.items || [],
      photos: ctx.photos || [],
    });
    if (!issue) return;
    setLogNote('saving');
    sendOcrIssue(issue).then(r => setLogNote(r));
  }, [open, run.phase]);

  if (!open) return null;

  const close = () => {
    runId.current += 1;
    if (abortRef.current) { try { abortRef.current.abort(); } catch { /* 끝남 */ } abortRef.current = null; }
    setRun({ phase: 'idle' });
    setPickNote('');
    setAcctQ(null);
    setAcctNote('');
    pendingRef.current = null;
    setShowGuide(false);
    setMore(false);
    setDrag(false);
    setGlow(false);
    onClose && onClose();
  };

  // 관리자 접속(impersonation) 탭은 관리자 토큰으로 부른다 → 서버가 사이트 키로 읽는다(사용자 키는 읽지 않음).
  const needKey = !isAdmin && !viewingAs && !keyState.key;
  const busy = run.phase === 'shrink' || run.phase === 'read' || run.phase === 'resolve';

  const saveKey = async (value) => {
    if (!keyApi) return;
    const k = String(value || '').trim();
    if (k && !looksLikeGeminiKey(k)) { setKeyMsg('키 모양이 아닙니다 — AI 스튜디오에서 [복사]한 글자를 그대로 붙여넣어 주세요'); return; }
    setKeyBusy(true); setKeyMsg('');
    try {
      const r = await keyApi.save(k);
      if (r?.ok) { setKeyState(s => ({ ...s, key: k })); setKeyInput(''); setKeyEdit(false); setKeyMsg(k ? '저장했습니다' : '키를 지웠습니다'); }
      else setKeyMsg(r?.error || '저장하지 못했습니다');
    } catch (e) { setKeyMsg(`저장하지 못했습니다 (${e?.message || e})`); }
    setKeyBusy(false);
  };

  const pickPhotos = (e) => {
    const list = Array.from(e.target.files || []);
    e.target.value = '';
    const { add, notImage, over } = mergePastePhotos([], list);
    setPickNote([
      notImage > 0 ? `사진이 아닌 파일 ${notImage}개는 뺐습니다` : '',
      over > 0 ? `한 번에 ${PASTE_PHOTO_MAX}장까지라 ${over}장은 뺐습니다` : '',
    ].filter(Boolean).join(' · '));
    if (add.length === 0) return;
    readAndApply(add);
  };

  // ⚠️ 답을 끝까지 받은({d:1}) 때만 넣는다 — 중간에 끊긴 글로 맞추면 뒤쪽 종목이 '사진에 없음'으로 0이 된다.
  const readAndApply = async (files, fromOcr = false) => {
    const id = ++runId.current;
    const live = () => runId.current === id;
    if (abortRef.current) { try { abortRef.current.abort(); } catch { /* 끝남 */ } }
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abortRef.current = ac;
    const n = files.length;
    if (fromOcr && logCtxRef.current) logCtxRef.current.path = 'ocr→ai';
    else if (!fromOcr) logCtxRef.current = { path: 'ai', photos: [], items: itemsRef.current, logged: false };
    if (!fromOcr) setLogNote('');
    setRun({ phase: 'shrink', n, fromOcr });
    let images = [];
    try {
      const budget = photoBudget(n);
      for (const f of files) {
        images.push({ mime: 'image/jpeg', data: await shrinkPhotoToB64(f, budget) });
        if (!live()) return;
      }
    } catch (err) {
      if (live()) setRun({ phase: 'error', n, code: err && err.message === 'big' ? 'big' : 'decode' });
      return;
    }
    if (!live()) return;
    setRun({ phase: 'read', n, got: 0, fromOcr });
    let st = photoReadInit();
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (keyState.key) headers['X-Gemini-Key'] = keyState.key;
      const res = await fetch('/api/holdings-photo', {
        method: 'POST',
        headers,
        body: JSON.stringify({ account: accountName || '', cands: syncCandidates(itemsRef.current), images, cur: usd ? 'usd' : '' }),
        signal: ac ? ac.signal : undefined,
      });
      images = [];
      if (!res.ok) {
        let msg = '';
        try { msg = String((await res.json()).error || ''); } catch { /* 글 아님 */ }
        const code = res.status === 401 || res.status === 403 ? 'auth' : 'gemini';
        if (live()) setRun({ phase: 'error', n, code, msg: msg || `HTTP ${res.status}` });
        return;
      }
      if (res.body && res.body.getReader) {
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          st = photoReadStep(st, dec.decode(value, { stream: true }));
          if (!live()) { try { reader.cancel(); } catch { /* 무시 */ } return; }
          const got = st.text.length;
          setRun(r => (r.phase === 'read' ? { ...r, got } : r));
        }
        st = photoReadStep(st, dec.decode(), true);
      } else {
        st = photoReadStep(st, await res.text(), true);
      }
    } catch (err) {
      if (!live() || (err && err.name === 'AbortError')) return;
      setRun({ phase: 'error', n, code: 'net' });
      return;
    }
    if (!live()) return;
    if (st.error || !st.done) {
      setRun({ phase: 'error', n, code: st.error || 'cut', msg: st.msg, text: st.text });
      return;
    }
    applyHoldText(st.text.trim(), n, st.model, null);
  };

  // 읽은 글(AI 답 · 프로그램 글자 인식) → 해석 → (국내) 이 계좌에서 바로 못 찾은 이름의 종목코드 확인 → 계획 → 바로 넣기 + 「골라 주세요」.
  // ocr = 프로그램 읽기 정보(안 보인 종목을 0으로 하지 않음).
  // 종목코드 확인(사용자 요청 2026-11-27 「기존 종목명을 찾아서」): 다른 계좌의 같은 이름 → 이름 검색 + 공식 이름 확인(findCodeByName).
  //   확인한 코드가 이 계좌에 있으면 그 행에(표의 이름이 사진과 달라도) · 없으면 그 코드로 새 행 · 확인 못 하면 「골라 주세요」(사용자가 고름).
  //   잘린·짧은 이름으로 이은 행도 확인한다 — 코드가 다르면(「KODEX 200TR」 ↔ 「KODEX 200」) 잇지 않는다.
  const applyHoldText = async (text, n, model, ocr) => {
    const myRun = runId.current;
    const live = () => runId.current === myRun;
    const parsed = parseHoldingsText(text);
    const resolved = {};
    if (!usd) {
      const names = namesToResolve(planHoldingsSync(parsed, itemsRef.current, { pick: true }));
      if (names.length) setRun({ phase: 'resolve', n, i: 0, m: names.length });
      for (let i = 0; i < names.length; i++) {
        const known = knownCodeFor(names[i], portfoliosRef.current);
        let f = known ? { ...known, price: 0, changeRate: 0, from: 'acct' } : null;
        if (!f) { try { f = (await findCodeByName(names[i], { search: searchKrStockCodes, info: fetchStockInfo })).found; } catch { f = null; } }
        if (!live()) return;
        if (f) resolved[photoKey(names[i])] = f;
        setRun(r => (r.phase === 'resolve' ? { ...r, i: i + 1 } : r));
      }
    }
    const listEnd = !!(ocr && ocr.listEnd);
    const plan = planHoldingsSync(parsed, itemsRef.current, usd ? { usd, listEnd } : { resolved, pick: true, listEnd });
    let undo = null;
    if (plan.outcome === 'apply' && applyItems) {
      const today = getTodayKST();
      const ids = plan.rows.filter(r => r.kind === 'add').map(() => generateId());
      const idGen = () => { let i = 0; return () => ids[i++]; };
      undo = applyHoldingsPlan(itemsRef.current, plan, { newId: idGen(), today, usd }).undo;
      applyItems(prev => applyHoldingsPlan(prev, plan, { newId: idGen(), today, usd }).next);
      if (!usd && onCodeSet) plan.rows.filter(r => r.kind === 'add').forEach((r, i) => { if (r.code) onCodeSet(ids[i], r.code); });
    }
    const cashPlan = ocr && ocr.cashPlan;
    if (cashPlan && !cashPlan.same && applyItems) applyItems(prev => applyCashPlan(prev, cashPlan));
    const picks = plan.rows.filter(r => r.kind === 'pick').map((row, key) => ({ key, row, status: 'wait', label: '', doneId: '' }));
    setRun({ phase: 'done', n, text, plan, parsed, counts: holdCounts(plan), model, undo, ocr, cashPlan, picks });
  };

  // 「골라 주세요」에서 고른 것 넣기 — choice null = 넣지 않음. 되돌리기는 맞추기와 하나로 합친다.
  const choosePick = (key, choice, label) => {
    const p = (run.picks || []).find(x => x.key === key);
    if (!p || p.status !== 'wait') return;
    if (!choice) { setRun(r => ({ ...r, picks: (r.picks || []).map(x => (x.key === key ? { ...x, status: 'skip' } : x)) })); return; }
    if (!applyItems) return;
    const today = getTodayKST();
    const nid = generateId();
    const res = applyHoldingPick(itemsRef.current, p.row, choice, { newId: () => nid, today });
    if (!res.id) return;
    applyItems(prev => applyHoldingPick(prev, p.row, choice, { newId: () => nid, today }).next);
    if (res.code && onCodeSet) onCodeSet(res.id, res.code);
    setRun(r => ({ ...r, undo: mergeHoldUndo(r.undo, res.undo), picks: (r.picks || []).map(x => (x.key === key ? { ...x, status: 'done', label, doneId: res.id } : x)) }));
  };

  // 「0으로」 — 사진에 안 보인 종목을 판 종목으로 0으로(두 번 눌러야). 저절로는 0으로 하지 않는다(사용자 신고 2026-12-16 — 한 종목만 찍은 사진).
  const zeroUnseen = (skip) => {
    if (!zeroAsk) { setZeroAsk(true); return; }
    setZeroAsk(false);
    if (!applyItems || !run.plan) return;
    const zp = unseenZeroPlan(run.plan, skip);
    if (zp.outcome !== 'apply') return;
    const today = getTodayKST();
    const res = applyHoldingsPlan(itemsRef.current, zp, { newId: () => '', today, usd });
    applyItems(prev => applyHoldingsPlan(prev, zp, { newId: () => '', today, usd }).next);
    setRun(r => { const plan = markUnseenZero(r.plan, zp); return { ...r, plan, counts: holdCounts(plan), undo: mergeHoldUndo(r.undo, res.undo) }; });
  };

  // 「그대로 두기」 — 표 끝까지 보인 사진이라 저절로 0으로 한 종목(판 종목)을 원래대로(사용자 요청 2026-12-21의 안전 장치)
  const keepAuto = () => {
    if (!applyItems || !run.plan) return;
    const k = keepAutoPlan(run.plan, run.undo || null);
    if (!Object.keys(k.restore.restore).length) return;
    applyItems(prev => undoHoldingsPlan(prev, k.restore));
    setRun(r => ({ ...r, plan: k.plan, counts: holdCounts(k.plan), undo: k.rest }));
  };

  // 프로그램 읽기(AI 없이 · 무료 · 사진은 이 기기에서만) — src/screenOcr.ts(학습 사이트의 PP-OCRv5) → src/tradeOcr.ts 잔고 해석.
  // 자체 검사(보유수량×평균단가 ≈ 매입금액)·글자 확신이 어긋난 종목과 잘린 종목은 '그대로', 안 보인 종목은 표 끝까지 보인 사진(listEnd)일 때만 0으로(「그대로 두기」로 되돌림).
  const readByOcr = (e) => {
    const list = Array.from(e.target.files || []);
    e.target.value = '';
    ocrFiles(list);
  };
  const ocrFiles = async (list) => {
    if (busy || run.phase === 'ocr') return;
    setGlow(false);
    const { add, notImage, over } = mergePastePhotos([], list);
    setPickNote([
      notImage > 0 ? `사진이 아닌 파일 ${notImage}개는 뺐습니다` : '',
      over > 0 ? `한 번에 ${PASTE_PHOTO_MAX}장까지라 ${over}장은 뺐습니다` : '',
    ].filter(Boolean).join(' · '));
    if (add.length === 0) return;
    const id = ++runId.current;
    const live = () => runId.current === id;
    const n = add.length;
    pendingRef.current = null;
    setAcctQ(null);
    setAcctNote('');
    setRun({ phase: 'ocr', stage: 'load', n, f: 0 });
    logCtxRef.current = { path: 'ocr', photos: [], items: itemsRef.current, logged: false };
    setLogNote('');
    try { await loadOcrEngine(f => { if (live()) setRun(r => (r.phase === 'ocr' && r.stage === 'load' ? { ...r, f } : r)); }); }
    catch (err) {
      if (live()) setRun({ phase: 'error', n, code: 'ocr', msg: err && err.message === 'old' ? '이 브라우저는 너무 오래되어 글자 인식을 할 수 없습니다 — 크롬·사파리 최신판에서 열어 주세요.' : '글자 인식 엔진을 받지 못했습니다 — 인터넷 연결을 확인하고 다시 눌러 주세요.' });
      return;
    }
    const today = getTodayKST();
    const photos = [];
    let unknown = 0;
    for (let i = 0; i < n; i++) {
      if (!live()) return;
      setRun({ phase: 'ocr', stage: 'read', n, i: i + 1, f: 0 });
      try { photos.push({ lines: await ocrFile(add[i], f => { if (live()) setRun(r => (r.phase === 'ocr' && r.stage === 'read' ? { ...r, f } : r)); }), file: add[i], shot: shotDateOf(add[i] && add[i].lastModified, today) }); }
      catch { unknown++; }
    }
    if (!live()) return;
    if (logCtxRef.current) logCtxRef.current.photos = photos.map(p => ({ lines: p.lines, shot: p.shot }));
    // 넣을 계좌(src/photoRoute.ts) — 계좌에서 연 창은 그 계좌에만 · 첫 화면 카메라는 사진 속 계좌번호로(다르면 그 계좌로 바꿔 이어서) · 판별하기 어려우면 고르게
    const accts = photoAcctsOf(portfoliosRef.current);
    const per = photos.map(p => acctOfPhoto(p.lines, accts));
    const cands0 = syncCandidates(itemsRef.current);
    const plan = planPhotoAccounts(per, accountId, photos.map(p => photoCashKey(p.lines, cands0, today)));
    const q = { photos, rest: plan.rest, ask: plan.ask, unknown, files: add };
    setAcctQ(q);
    if (!photos.length) {
      if (accountId) processPhotos([], unknown, add);
      else setRun({ phase: 'error', n, code: 'ocr', msg: '사진의 글자를 읽지 못했습니다 — 다시 찍어 올려 주세요.' });
      return;
    }
    if (!plan.id) { setRun({ phase: 'pick', n }); return; }
    const hit = per.find(r => r.status === 'match' && r.id === plan.id);
    goAccount(plan.id, plan.idx, q, hit ? (hit.shown || hit.tail) : '');
  };
  ocrFilesRef.current = ocrFiles;

  // 고른(또는 번호로 찾은) 계좌에 그 사진들을 넣는다 — 지금 계좌가 아니면 App이 계좌를 바꾼 뒤(accountId가 바뀌면 위 효과가) 이어서.
  const acctName = (pid) => ((portfoliosRef.current || []).find(p => p && p.id === pid) || {}).name || '';
  const acctAskText = (ask) => (ask.why === 'none' ? '사진에서 계좌번호를 찾지 못했습니다 — 넣을 계좌를 골라 주세요'
    : ask.why === 'many' ? `계좌번호 끝 ${ask.shown || ask.tail}이 여러 계좌 이름에 있습니다 — 넣을 계좌를 골라 주세요`
      : `사진 속 계좌번호 끝 ${ask.shown || ask.tail}과 이름이 맞는 계좌가 없습니다 — 넣을 계좌를 골라 주세요`);
  // 고를 계좌 차례 — 번호가 맞은 계좌(여럿일 때) → 지금 계좌 → 나머지
  const acctOrder = (ids) => {
    const all = photoAcctsOf(portfoliosRef.current);
    const rank = (a) => (ids && ids.includes(a.id) ? 0 : a.id === accountId ? 1 : 2);
    return [...all].sort((a, b) => rank(a) - rank(b));
  };
  const goAccount = (pid, idx, q, tail) => {
    const photos = idx.map(i => q.photos[i]).filter(Boolean);
    const files = photos.map(p => p.file).filter(Boolean);
    setAcctNote(tail ? `사진 속 계좌번호 끝 ${tail} → ${acctName(pid)}` : pid !== accountId ? `→ ${acctName(pid)}` : '');
    if (pid === accountId) { processPhotos(photos, q.unknown, files); return; }
    if (!onPickAccount) { setRun({ phase: 'error', n: photos.length, code: 'ocr', msg: `${acctName(pid)} 계좌의 사진입니다 — 그 계좌에서 카메라를 눌러 올려 주세요.` }); return; }
    pendingRef.current = { pid, photos, files, unknown: q.unknown, run: runId.current };
    setRun({ phase: 'ocr', stage: 'switch', n: photos.length, f: 1 });
    onPickAccount(pid);
  };
  // 고르기 — from 'ask'(판별하기 어려운 사진) · 'rest'(번호로 찾은 다른 계좌의 사진 — 다음 차례)
  const chooseAccount = (pid, from) => {
    const q = acctQ;
    if (!q || busy || run.phase === 'ocr') return;
    if (from === 'ask') {
      if (!q.ask) return;
      setAcctQ({ ...q, ask: null });
      goAccount(pid, q.ask.idx, { ...q, unknown: 0 }, '');
      return;
    }
    const g = (q.rest || []).find(x => x.id === pid);
    if (!g) return;
    setAcctQ({ ...q, rest: q.rest.filter(x => x !== g) });
    goAccount(pid, g.idx, { ...q, unknown: 0 }, (r => r.shown || r.tail)(acctOfPhoto(q.photos[g.idx[0]].lines, photoAcctsOf(portfoliosRef.current))));
  };

  // 이 계좌의 사진(글자 인식 결과) → 잔고·예수금·분배금·매매·과표 — files = 프로그램이 잔고 표를 못 찾을 때 AI로 넘길 사진 ·
  // merge = 겹쳐 찍은 주문내역의 겹친 줄(확인 창에서 고른 것 — 'once' | 'all' · 없으면 겹친 줄이 있을 때 먼저 묻는다)
  const processPhotos = (photos, unknown0, files, merge) => {
    const n = Math.max(1, photos.length);
    if (logCtxRef.current) Object.assign(logCtxRef.current, { photos: photos.map(p => ({ lines: p.lines, shot: p.shot })), items: itemsRef.current, logged: false });
    const cands = syncCandidates(itemsRef.current);
    const today = getTodayKST();
    const holds = [];
    const others = [];
    let unknown = unknown0 || 0;
    let own = 0; // 이 앱의 「분배금 › 입금」 화면
    let cash = null;
    let cashInHold = null;
    let listEnd = false;
    const contLines = continueOrderPhotos(photos.map(p => p.lines), cands, today);
    for (const [pi, p] of photos.entries()) {
      const lines = contLines[pi];
      // 예수금 화면 — 해외(키움 「예수금」: 예수금 행 달러·원화 칸) · 국내(미래에셋 「계좌 예수금 상세」·퇴직연금 매수가능금액·주문 화면:
      // 예수금 행 원화 칸, 사용자 요청 2026-12-02). 「예수금 상세」 창 뒤에 흐리게 깔린 잔고 표는 보유 종목으로 읽지 않는다(popup).
      // 그 밖(사용자 요청 2026-12-03 — 어떤 사진이든): 분배금 입금·주문·체결내역·과표 화면 — 주문 화면의 매수가능금액은 예수금이다(매매 아님).
      // 갈 곳은 src/photoRoute.ts photoRouteOf 하나(실제 사진 글자 인식 결과로 verify:photo-route).
      const r = photoRouteOf(lines, cands, today);
      if (r.kind === 'holdings') {
        const ph = parseOcrHoldings(lines, cands);
        holds.push(...ph.holds);
        if (ph.end) listEnd = true;
        if (r.cash && !cashInHold) cashInHold = r.cash;
      } else if (r.kind === 'other') others.push({ ...r.other, divs: (r.other.divs || []).map(d => (d.date ? d : { ...d, date: p.shot || today })), usDivs: (r.other.usDivs || []).map(d => ({ ...d, shot: p.shot })) });
      else if (r.kind === 'cash') { if (!cash) cash = r.cash; }
      else if (r.kind === 'app') own++;
      else unknown++;
    }
    if (!cash) cash = cashInHold;
    const anyOther = others.length > 0;
    // 해외 계좌 = 외화(USD) 화면만 — 원화 화면의 매입금액은 원화라 달러 원가로 쓸 수 없다(키움: 잔고 화면 「원화」 버튼을 눌러 「외화」로 바꿔 찍기)
    let krwShots = 0;
    if (usd) {
      // 원화 = 금액을 정수로 읽은 줄만 — 금액을 못 읽은 줄은 원화로 세지 않는다(사용자 사진 2026-12-03: 두 종목 이름이 붙어 금액을 못 읽은 외화 화면을 「원화 화면」이라 알렸다)
      const { keep, krwNames } = splitUsdHolds(holds);
      krwShots = holds.length - keep.length;
      holds.length = 0;
      holds.push(...keep);
      // 숫자가 다 보이는 줄이 모두 원화 = 원화 화면(잘린 줄은 원화·외화를 가릴 수 없다) — 「다른 계좌 사진」이 아니라 원화 화면이라고 알린다(사용자 사진 2026-11-26)
      if (!keep.some(h => !h.cut) && krwShots > 0 && !cash && !anyOther) { setRun({ phase: 'error', n, code: 'ocr', msg: `원화 화면입니다 — 사진 속 종목(${krwNames.join('·')})은 찾았지만 넣지 않았습니다. 원화 매입금액은 환율에 따라 바뀌어 달러 원가로 쓸 수 없습니다 — 키움 해외잔고에서 「원화」 버튼을 눌러 「외화」로 바꾼 화면을 찍어 올려 주세요.` }); return; }
    }
    // 겹쳐 찍은 주문내역 사진(두 장 이상에서 한 번만 센 줄)이면 아무것도 넣기 전에 날짜별 매매가 맞는지 묻는다(사용자 요청 2026-12-14).
    if (!merge && acctNow()) {
      const ask = tradeMergeAsk(acctNow(), others.filter(o => o.trades).map(o => o.trades), closeOfMap(shmRef.current));
      if (ask) { setRun({ phase: 'tradeask', n, ask, again: { photos, unknown: unknown0, files } }); return; }
    }
    // 분배금·매매는 잔고보다 먼저 넣는다(매매는 매매 내역에만 기록 — 계좌 표 수량은 그 뒤 잔고 사진이 사진대로 맞춘다 · 사용자 확정 2026-12-15).
    const extra = anyOther ? applyOthers(others, holds, today, merge || 'once') : null;
    // 프로그램이 잔고 표를 못 찾았으면 AI(2순위)로 — 쓸 수 있을 때만(관리자 · 내 Gemini 키). 사용자 확정 2026-11-26: 사진은 OCR 1순위 · AI 2순위.
    const cashPlan = planCashSync(cash, itemsRef.current, usd ? {} : { kr: true, newId: generateId() });
    if (holds.length === 0 && (cashPlan || extra)) {
      if (cashPlan && !cashPlan.same && applyItems) applyItems(prev => applyCashPlan(prev, cashPlan));
      setRun({ phase: 'done', n, plan: null, cashPlan, model: '프로그램 글자 인식(AI 없이)', ocr: { bad: [], unknown, krwShots, ...(extra || {}) } });
      return;
    }
    if (holds.length === 0 && own > 0 && unknown === 0) { setRun({ phase: 'error', n, code: 'ocr', own: true, msg: '이 앱의 「분배금」 화면입니다 — 넣을 것이 없습니다. 증권사 거래내역 화면을 넣어 주세요.' }); return; }
    if (holds.length === 0 && !needKey && files && files.length) { readAndApply(files, true); return; }
    if (holds.length === 0) { setRun({ phase: 'error', n, code: 'ocr', msg: '사진에서 잔고·예수금·분배금·주문내역 화면을 찾지 못했습니다 — 표 머리줄(종목명·보유수량·매입금액 등)이 보이게 찍어 주세요(또는 아래 AI로 읽기).' }); return; }
    // 겹쳐 찍은 사진의 같은 종목은 한 번만(먼저 읽은 것)
    const seen = new Set();
    const uniq = holds.filter(h => { const k = h.code || h.name; if (seen.has(k)) return false; seen.add(k); return true; });
    applyHoldText(uniq.map(ocrHoldLine).join('\n'), n, '프로그램 글자 인식(AI 없이)', { bad: uniq.filter(ocrHoldBad), unknown, krwShots, cashPlan, listEnd, ...(extra || {}) });
  };
  processRef.current = processPhotos;
  const answerMerge = (mode) => {
    const a = run.phase === 'tradeask' ? run.again : null;
    if (a) processPhotos(a.photos, a.unknown, a.files, mode);
  };

  // ── 잔고·예수금 밖의 사진(src/photoRoute.ts) — 바로 넣고 결과(run.ocr.div · run.ocr.trade)를 돌려준다 ──
  // 주문·체결내역 → 매매 내역 기록(주문내역 사진 창과 같은 ocrTradePlan · 계좌 수량·평균단가·예수금은 바꾸지 않음).
  // 분배금 입금 → 분배금 현황 세후·세금(이 계좌 국내 종목 · 저장 키 = 지급일의 배당락월 divExYm · 올해 지급분만 바로 — 지난 해는 「넣기」를 누를 때만).
  const acctNow = () => (portfoliosRef.current || []).find(p => p && p.id === accountId) || null;
  const divOptsNow = () => divPhotoOpts(acctNow, divExYm, Number(getTodayKST().slice(0, 4)));
  const putDivRows = (plan) => {
    const todo = divTodo(plan);
    if (!todo.length || !onDividend) return plan;
    todo.forEach(({ r }) => onDividend(r.pid, r.code, r.exYm, r.net, r.tax));
    const ids = new Set(todo.map(x => x.i));
    return plan.map((r, i) => (ids.has(i) ? { ...r, done: true } : r));
  };
  // 해외 배당 상세(키움) → 분배금 현황 세후 $·세후 원·세금 원(휴대폰 해외 입력 칸과 같은 세 값) · 저장 키 = 지급일의 배당락월(미국 휴장일)
  const usDivOpts = (today) => ({
    year: Number(today.slice(0, 4)),
    today,
    exYmOf: (code, date) => divExYm(acctNow(), code, date, Number(String(date).slice(0, 4))),
    cur: (code, exYm) => {
      const a = acctNow() || {};
      const u = (a.actualAfterTaxUsd || {})[code] || {}, k = (a.actualAfterTaxKrw || {})[code] || {}, t = (a.dividendTaxAmounts || {})[code] || {};
      return { usd: exYm in u ? u[exYm] : null, krw: exYm in k ? k[exYm] : null, tax: exYm in t ? t[exYm] : null };
    },
  });
  const putUsDivRows = (plan) => {
    const todo = usDivTodo(plan);
    if (!todo.length || !onDividendUsd) return plan;
    todo.forEach(({ r }) => onDividendUsd(accountId, r.code, r.exYm, r.netUsd, r.netKrw != null ? r.netKrw : (r.before ? r.before.krw : null), r.taxKrw != null ? r.taxKrw : (r.before ? r.before.tax : null)));
    const ids = new Set(todo.map(x => x.i));
    return plan.map((r, i) => (ids.has(i) ? { ...r, done: true } : r));
  };
  const applyOthers = (others, holds, today, merge) => {
    const acct = acctNow();
    const ex = { div: null, trade: null, taxPlan: null, taxSkip: 0, divNoName: others.filter(o => o.divNoName).length, divSkip: 0, usDiv: null, usDivSkip: 0 };
    const usRows = others.flatMap(o => o.usDivs || []);
    if (usRows.length) {
      if (usd && acct && divExYm && onDividendUsd) ex.usDiv = { plan: putUsDivRows(planUsDivPhoto(usRows, acct, usDivOpts(today))) };
      else ex.usDivSkip = usRows.length;
    }
    const per = others.filter(o => o.trades).map(o => o.trades);
    let after = acct;
    if (per.length && acct) {
      const tp = ocrTradePlan(acct, per, holds, closeOfMap(shmRef.current), { today, merge });
      let undo = null;
      if (tp.out.applied > 0 && patchAccount) {
        undo = tradePhotoUndo(acct);
        patchAccount(p => runTradePhoto(p, tp.apply, { ...tp.opts, accountType: p.accountType }).next);
        after = tp.out.next;
      }
      ex.trade = { results: tp.out.results, applied: patchAccount ? tp.out.applied : 0, undo, merge: tp.merge, opts: tp.opts };
    }
    const rows = others.flatMap(o => o.divs);
    if (rows.length) {
      if (!usd && acct && divExYm && onDividend) {
        const plan = putDivRows(planDivRows(rows, acct, divOptsNow()));
        ex.div = { plan, cands: divPhotoCandsOf(acct) };
      } else ex.divSkip = rows.length;
    }
    // 과세(과표) 화면 → 과표 계산기(그 종목) — 같은 묶음의 주문·체결내역은 그 종목 체결만 함께(계산기 머리 카메라와 같은 읽기) ·
    // 주문·체결내역만 있어도 그 종목 계산기 매매로(사용자 요청 2026-12-03) · 계산기가 있는 계좌만(taxCalcOn) ·
    // 새 행의 전일 수량은 지금 계좌(매매 기록은 계좌 수량을 바꾸지 않는다 — after = 매매 기록만 늘어난 계좌) · 배당 과표는 빈 달만.
    const taxLines = others.filter(o => o.tax).map(o => o.lines);
    const ordLines = others.filter(o => o.trades).map(o => o.lines);
    const taxOn = !usd && !!acct && !!onTaxEvents && !!onTaxEx && taxCalcOn(acct);
    if (taxLines.length || (ordLines.length && taxOn)) {
      if (taxOn) {
        const tx = planTaxPhotos(acct, taxLines, ordLines, today, merge);
        const stocks = tx.stocks.map(t => {
          const next = taxNextEvents(t, after, generateId);
          const exNew = t.exFill.filter(x => x.status === 'fill');
          if (next) onTaxEvents(acct.id, t.code, next);
          exNew.forEach(x => onTaxEx(acct.id, t.code, x.ym, x.value));
          const undo = next || exNew.length ? { prev: next ? t.before : null, ex: exNew.map(x => x.ym) } : null;
          return { code: t.code, name: t.name, counts: t.counts, more: t.more, exNew: exNew.length, exDiffer: t.exFill.filter(x => x.status === 'differ').length, noRow: t.noRow, kept: t.kept, same: t.same, checks: t.checks, undo,
            asks: t.plan.filter(r => r.status === 'ask') };
        });
        ex.taxPlan = { stocks, unknown: tx.unknown };
      } else ex.taxSkip = taxLines.length;
    }
    return ex;
  };
  // 계좌 매매 — 예전 기록과 줄이 안 맞는 날(oldmix)에서 「빠진 N주 기록」을 고르면 그 수량만 매매 기록(tradeLog)에 더한다(2026-12-14 · 계좌 수량은 그대로)
  const pickTradeGap = (i, pick) => {
    const tr = run.ocr && run.ocr.trade;
    const r = tr && tr.results[i];
    if (!r || r.status !== 'oldmix' || r.pick || run.phase !== 'done') return;
    let res = null, undo = tr.undo, add = 0;
    if (pick === 'gap') {
      const g = tradeGapGroup(r);
      const acct = acctNow();
      if (!g || !acct || !patchAccount) return;
      const opts = { ...(tr.opts || {}), today: getTodayKST() };
      const out = runTradePhoto(acct, [g], { ...opts, accountType: acct.accountType });
      res = out.results[0] || null;
      if (out.applied > 0) {
        if (!undo) undo = tradePhotoUndo(acct);
        patchAccount(p => runTradePhoto(p, [g], { ...opts, accountType: p.accountType }).next);
        add = out.applied;
      }
    }
    setRun(x => {
      const t = x.ocr && x.ocr.trade;
      if (!t) return x;
      const results = t.results.map((y, k) => (k === i ? { ...y, pick, gapRes: res } : y));
      return { ...x, ocr: { ...x.ocr, trade: { ...t, results, undo, applied: t.applied + add } } };
    });
  };
  // 과표 계산기 — 그날 수량이 사진과 다른 줄(ask)에서 고른 것만 지금 계산기 위에 넣는다 · 되돌리기는 처음 넣기 전 이벤트로(사용자 요청 2026-12-14)
  const pickTaxAsk = (si, ai, pick) => {
    const tp = run.ocr && run.ocr.taxPlan;
    const t = tp && tp.stocks[si];
    const row = t && t.asks && t.asks[ai];
    if (!row || row.pick || run.phase !== 'done' || !onTaxEvents) return;
    const acct = acctNow();
    const prev = ((((acct && acct.taxBaseHistory) || {})[t.code] || {}).events) || [];
    const next = taxAskEvents(acct, t.code, row, pick, generateId);
    if (next) onTaxEvents(accountId, t.code, next);
    setRun(r => {
      const x = r.ocr && r.ocr.taxPlan;
      if (!x) return r;
      const stocks = x.stocks.map((s, k) => (k !== si ? s : {
        ...s,
        asks: s.asks.map((a, j) => (j === ai ? { ...a, pick } : a)),
        undo: next && !s.undo ? { prev, ex: [] } : s.undo,
      }));
      return { ...r, ocr: { ...r.ocr, taxPlan: { ...x, stocks } } };
    });
  };
  const setDivPlan = (fn) => setRun(r => (r.ocr && r.ocr.div ? { ...r, ocr: { ...r.ocr, div: { ...r.ocr.div, plan: fn(r.ocr.div.plan) } } } : r));
  // 「넣을 종목」 고르기 — 그 종목 칸에 넣고, 같은 사진 이름은 다음부터 바로 맞춘다(분배금 현황과 같은 learnPhotoName)
  const pickDivRow = (i, c) => {
    const d = run.ocr && run.ocr.div;
    if (!d || run.phase !== 'done') return;
    const next = pickDivPlan(d.plan, i, c, divOptsNow());
    if (next === d.plan) return;
    learnPhotoName(d.plan[i].name, c.code);
    const put = putDivRows(next);
    setDivPlan(() => put);
  };
  const yearDivRow = (i) => {
    const d = run.ocr && run.ocr.div;
    if (!d || run.phase !== 'done') return;
    const next = divPlaceYear(d.plan, i, divOptsNow());
    if (next === d.plan) return;
    const put = putDivRows(next);
    setDivPlan(() => put);
  };

  const undoApply = () => {
    const u = run.undo, cp = run.cashPlan && !run.cashPlan.same ? run.cashPlan : null;
    const tu = run.ocr && run.ocr.trade ? run.ocr.trade.undo : null;
    const dv = run.ocr && run.ocr.div ? divDone(run.ocr.div.plan) : [];
    const txu = run.ocr && run.ocr.taxPlan ? run.ocr.taxPlan.stocks.filter(t => t.undo) : [];
    const uv = run.ocr && run.ocr.usDiv ? run.ocr.usDiv.plan.filter(r => r.done) : [];
    if ((!u && !cp && !tu && !dv.length && !txu.length && !uv.length) || !applyItems) return;
    if (u) applyItems(prev => undoHoldingsPlan(prev, u));
    if (cp) applyItems(prev => undoCashPlan(prev, cp));
    if (tu && patchAccount) patchAccount(p => undoTradePhoto(p, tu));
    if (dv.length && onDividend) [...dv].reverse().forEach(r => onDividend(r.pid, r.code, r.exYm, r.before?.amt ?? null, r.before?.tax ?? null));
    if (txu.length && onTaxEvents && onTaxEx) txu.forEach(t => { if (t.undo.prev) onTaxEvents(accountId, t.code, t.undo.prev); t.undo.ex.forEach(ym => onTaxEx(accountId, t.code, ym, null)); });
    if (uv.length && onDividendUsd) [...uv].reverse().forEach(r => onDividendUsd(accountId, r.code, r.exYm, r.before ? r.before.usd : null, r.before ? r.before.krw : null, r.before ? r.before.tax : null));
    setRun(r => ({ ...r, phase: 'undone', undo: null }));
  };

  const rows = run.plan ? [...run.plan.rows].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]) : [];
  const c = run.counts || {};
  const picks = run.picks || [];
  const picksWait = picks.filter(p => p.status === 'wait').length;
  // 되돌리기 단추는 한 곳만(누르면 잔고·예수금·분배금·매매를 모두 되돌린다) — 잔고·예수금 칸에 단추가 없을 때만 분배금·매매 칸에
  const holdUndoShown = run.phase === 'done' && (run.plan
    ? (run.plan.outcome === 'apply' ? !!run.undo : hasUndo(run.undo))
    : !!(run.cashPlan && !run.cashPlan.same));
  const usedNow = new Set([...planUsedIds(run.plan || null), ...picks.map(p => p.doneId).filter(Boolean)]);
  const unseenNow = run.phase === 'done' && picksWait === 0 ? unseenRows(run.plan || null, usedNow) : [];
  const autoNow = run.phase === 'done' ? autoZeroRows(run.plan || null) : [];
  const acctCands = picks.length ? acctCodeCands(portfoliosRef.current) : [];
  const extraOf = (row) => mergeCodeSuggestions([rankCodeSuggestions(row.photo || row.name, acctCands, 'acct'), row.found ? [{ code: row.found.code, name: row.found.name, score: 1, exact: true, from: row.found.from === 'acct' ? 'acct' : 'search' }] : []]);
  const summary = run.plan ? [
    c.update ? `바꿈 ${c.update}` : '', c.zero ? `0으로 ${c.zero}` : '', c.add ? `새로 추가 ${c.add}` : '', c.pick ? `골라 주세요 ${c.pick}` : '',
    c.same ? `같음 ${c.same}` : '', c.keep ? `안 보여 그대로 ${c.keep}` : '', c.cut ? `못 읽어 그대로 ${c.cut}` : '', c.bad ? `넣지 않음 ${c.bad}` : '',
  ].filter(Boolean).join(' · ') : '';
  // 큰 카메라 칸 안의 짧은 진행 글(설명 없이)
  const reading = busy || run.phase === 'ocr';
  const pct = (f) => `${Math.round((f || 0) * 100)}%`;
  const boxText = run.phase === 'ocr' ? (run.stage === 'load' ? `준비 중… ${pct(run.f)}` : run.stage === 'switch' ? '계좌 여는 중…' : `읽는 중… ${run.n > 1 ? `${run.i}/${run.n} · ` : ''}${pct(run.f)}`)
    : run.phase === 'resolve' ? `종목 확인 중… ${run.i}/${run.m}`
      : run.phase === 'shrink' || run.phase === 'read' ? 'AI가 읽는 중…' : '';
  const goApp = (a) => {
    if (a.id !== (app && app.id)) { writeBrokerApp(localStore(), accountId, a.id); setApp(a); }
    openBrokerApp(a, platform);
  };
  const saveAddApp = () => {
    const st = localStore();
    const r = addCustomApp(st, addName, addLink, `c_${generateId()}`);
    if (!r.app) { setAddErr(r.error === 'full' ? '더 넣을 수 없습니다' : r.error === 'name' ? '이름을 넣어 주세요' : '링크를 읽지 못했습니다'); return; }
    setApps(appsForPlatform(allBrokerApps(st), platform));
    setAdding(false); setAddName(''); setAddLink(''); setAddErr('');
  };
  const dropApp = (a) => {
    const st = localStore();
    removeCustomApp(st, a.id);
    const left = appsForPlatform(allBrokerApps(st), platform);
    setApps(left);
    if (app && app.id === a.id) setApp(null);
    if (!left.some(x => x.custom)) setEditApps(false);
  };
  const dropFiles = (e) => { e.preventDefault(); setDrag(false); if (!reading) ocrFiles(Array.from((e.dataTransfer && e.dataTransfer.files) || [])); };

  return (
    <div className="fixed inset-0 z-[1000] flex items-end sm:items-center justify-center bg-black/70 px-0 sm:px-3" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) close(); }}
      onDragOver={(e) => e.preventDefault()} onDrop={dropFiles}>
      {/* 휴대폰(640px 미만)은 아래에서 올라오는 판(휴대폰 화면의 카메라 단추가 연다) — PC는 종전 그대로 가운데 창 */}
      <div className="relative w-full max-w-[640px] max-h-[92vh] flex flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-sky-700/50 bg-[#0f1623] shadow-2xl">
        {showGuide ? (
          <AiApiGuide inline onClose={() => setShowGuide(false)} />
        ) : (<>
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-800 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Camera size={16} className="text-sky-300 shrink-0" />
            <span className="text-gray-100 font-semibold text-sm truncate">사진으로 맞추기{accountName ? ` — ${accountName}` : ''}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button onClick={() => setMore(v => !v)} aria-expanded={more} title={more ? '설명 접기' : '설명 · 다른 방법(AI로 읽기)'} aria-label={more ? '설명 접기' : '설명 보기'}
              className={`p-1.5 rounded-full transition ${more ? 'bg-sky-900/60 text-sky-200' : 'text-gray-400 hover:text-white hover:bg-gray-800'}`}><Info size={18} /></button>
            <button onClick={close} title="닫기" aria-label="닫기" className="p-1.5 rounded-full hover:bg-gray-800 text-gray-400 hover:text-white transition"><X size={18} /></button>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3 text-[12.5px] text-gray-300 leading-relaxed">
          {platform && accountId && (
            <div className="space-y-2">
              {app && !editApps && (
                <button onClick={() => goApp(app)} title={`${app.name} 열기`} aria-label={`${app.name} 열기`}
                  className="w-full h-12 flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 active:bg-sky-700 text-white text-[15px] font-bold transition">{app.name}<ArrowUpRight size={19} /></button>
              )}
              {adding ? (
                <div className="rounded-xl border border-gray-700 bg-gray-900/40 p-2 space-y-2">
                  <input value={addName} onChange={e => { setAddName(e.target.value); setAddErr(''); }} placeholder="이름" maxLength={BROKER_NAME_MAX} autoComplete="off"
                    className="w-full h-10 bg-[#0b1120] border border-gray-600 focus:border-sky-500 rounded-lg px-3 text-[14px] text-gray-100 outline-none" />
                  <input value={addLink} onChange={e => { setAddLink(e.target.value); setAddErr(''); }} placeholder={platform === 'android' ? 'Play 스토어 링크' : 'App Store 링크'} inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off"
                    className={`w-full h-10 bg-[#0b1120] border rounded-lg px-3 text-[14px] text-gray-100 outline-none ${addErr ? 'border-red-400' : 'border-gray-600 focus:border-sky-500'}`} />
                  {addErr && <p className="text-[12px] text-red-300">{addErr}</p>}
                  <div className="flex gap-2">
                    <button onClick={saveAddApp} disabled={!addLink.trim()} className="flex-1 h-10 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:bg-gray-700 disabled:text-gray-500 text-white text-[14px] font-bold">저장</button>
                    <button onClick={() => { setAdding(false); setAddErr(''); }} className="flex-1 h-10 rounded-lg border border-gray-600 text-gray-300 text-[14px]">취소</button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {apps.filter(a => editApps ? a.custom : !(app && a.id === app.id)).map(a => (
                    <button key={a.id} onClick={() => (editApps ? dropApp(a) : goApp(a))} title={editApps ? `${a.name} 지우기` : `${a.name} 열기`} aria-label={editApps ? `${a.name} 지우기` : `${a.name} 열기`}
                      className={`h-10 px-3 flex items-center gap-1 rounded-xl border text-[14px] font-semibold transition ${editApps ? 'border-red-400/60 bg-red-950/30 text-red-200' : 'border-gray-700 bg-gray-900/40 text-gray-200 hover:bg-gray-800'}`}>
                      {a.name}{editApps ? <X size={15} /> : <ArrowUpRight size={15} className="text-gray-400" />}
                    </button>
                  ))}
                  {!editApps && (
                    <button onClick={() => { setAdding(true); setAddName(''); setAddLink(''); setAddErr(''); }} title="앱 더하기" aria-label="앱 더하기"
                      className="h-10 w-10 flex items-center justify-center rounded-xl border border-dashed border-gray-600 text-gray-300 hover:bg-gray-800"><Plus size={18} /></button>
                  )}
                  {apps.some(a => a.custom) && (
                    <button onClick={() => setEditApps(v => !v)} aria-pressed={editApps} title={editApps ? '지우기 끝' : '더한 앱 지우기'} aria-label={editApps ? '지우기 끝' : '더한 앱 지우기'}
                      className={`h-10 w-10 flex items-center justify-center rounded-xl border ${editApps ? 'border-sky-400 bg-sky-900/40 text-sky-200' : 'border-gray-700 text-gray-400 hover:bg-gray-800'}`}><Pencil size={16} /></button>
                  )}
                </div>
              )}
            </div>
          )}
          <label
            className={`flex flex-col items-center justify-center gap-2 w-full min-h-[190px] sm:min-h-[210px] rounded-2xl border-2 border-dashed transition select-none ${reading ? 'border-sky-500/60 bg-sky-950/40 cursor-wait' : drag ? 'border-sky-300 bg-sky-900/50 cursor-copy' : glow ? 'border-sky-300 bg-sky-900/40 ring-4 ring-sky-400/50 animate-pulse cursor-pointer' : 'border-sky-600/60 bg-sky-950/20 hover:border-sky-400 hover:bg-sky-950/40 active:bg-sky-900/40 cursor-pointer'}`}
            title="잔고·예수금·거래내역·주문내역·과세 화면 캡처를 고르거나 끌어 놓기 · 붙여넣기(Ctrl+V) — 이 기기에서 글자를 읽어 바로 맞춥니다(AI 없이)" aria-label="사진 고르기(프로그램)"
            onDragOver={(e) => { e.preventDefault(); if (!drag && !reading) setDrag(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false); }}>
            <Camera size={46} strokeWidth={1.6} className={`text-sky-300 ${reading ? 'animate-pulse' : ''}`} />
            {reading && <span className="text-[12.5px] text-sky-200 tabular-nums">{boxText}</span>}
            <input type="file" accept={PASTE_PHOTO_ACCEPT} multiple disabled={reading} onChange={readByOcr} className="sr-only" />
          </label>
          {pickNote && <p className="text-[11.5px] text-amber-300/90">{pickNote}</p>}
          {acctNote && run.phase !== 'pick' && <p className="text-[12px] text-sky-200">{acctNote}</p>}
          {acctQ && acctQ.ask && !reading && (run.phase === 'pick' || run.phase === 'done' || run.phase === 'undone' || run.phase === 'error') && (
            <div className="rounded-lg border border-amber-500/50 bg-amber-950/20 px-3 py-2 space-y-2">
              <p className="text-amber-200 font-semibold">{acctAskText(acctQ.ask)}{acctQ.ask.idx.length > 1 ? ` (사진 ${acctQ.ask.idx.length}장)` : ''}</p>
              {acctQ.ask.why === 'nomatch' && <p className="text-[11.5px] text-gray-400">계좌 이름 끝에 {acctQ.ask.tail}을 넣어 두면 다음부터 바로 그 계좌에 넣습니다.</p>}
              <div className="flex flex-wrap gap-2">
                {acctOrder(acctQ.ask.ids).map(a => (
                  <button key={a.id} onClick={() => chooseAccount(a.id, 'ask')} disabled={!onPickAccount && a.id !== accountId}
                    className={`h-10 px-3 rounded-xl border text-[14px] font-semibold transition disabled:opacity-40 ${a.id === accountId ? 'border-sky-400 bg-sky-900/40 text-sky-100' : 'border-gray-700 bg-gray-900/40 text-gray-200 hover:bg-gray-800'}`}>{a.name}</button>
                ))}
              </div>
            </div>
          )}
          {acctQ && !acctQ.ask && acctQ.rest && acctQ.rest.length > 0 && !reading && (run.phase === 'done' || run.phase === 'undone' || run.phase === 'error') && (
            <div className="flex flex-wrap gap-2">
              {acctQ.rest.map(g => (
                <button key={g.id} onClick={() => chooseAccount(g.id, 'rest')} disabled={!onPickAccount}
                  className="h-10 px-3 flex items-center gap-1 rounded-xl border border-sky-600/60 bg-sky-950/30 text-sky-100 text-[13.5px] font-semibold hover:bg-sky-900/40 disabled:opacity-40">{acctName(g.id)}에 사진 {g.idx.length}장 넣기<ArrowUpRight size={15} /></button>
              ))}
            </div>
          )}

          {run.phase === 'tradeask' && !reading && (
            <TradeMergeAsk ask={run.ask} onOnce={() => answerMerge('once')} onAll={() => answerMerge('all')} onCancel={() => setRun({ phase: 'idle' })} />
          )}

          {more && (<>
          <div className="space-y-1">
            <p>증권사 앱의 <b className="text-gray-100">잔고(보유종목) 화면</b>을 캡처해 위 칸을 눌러 고르면(PC는 끌어 놓기·붙여넣기도), 이 계좌 종목의 <b className="text-blue-200">보유수량·투자금액(매입금액)</b>을 사진대로 맞춥니다. 고르는 창에는 방금 찍은 캡처가 맨 앞에 있습니다.</p>
            <p>잔고 말고도 <b className="text-gray-100">예수금 · 거래내역(분배금 입금) · 주문·체결내역 · 과세(과표) 화면</b> 사진을 섞어 골라도 됩니다 — 사진마다 화면을 알아보고 맞는 곳(예수금 행 · 분배금 현황 · 매매 내역 · 과표 계산기)에 넣습니다. 매매는 매매 내역에만 기록합니다(계좌 수량·평균단가·예수금은 그대로 — 보유 수량은 잔고 사진으로 맞춥니다). 주문내역은 그 종목의 과표 계산기 매매(수량·단가)로도 넣고, 과세 화면은 화면 위 종목 이름으로 그 종목의 과표 계산기에 넣습니다(이미 매매가 있는 날은 새 행 없이 빈 과표만 채움 · 배당 과표는 빈 달만).</p>
            {usd && <p className="text-amber-200/90">해외 계좌 — 키움 해외잔고에서 「원화」 버튼을 눌러 <b>「외화」</b>로 바꾼 화면(매입금액이 달러)을 찍어 주세요. 원화 화면은 넣지 않습니다(원화 매입금액은 환율에 따라 바뀌어서). 종목은 한글 이름 아래 티커(예: GPIQ)로 맞춥니다.</p>}
            <p className="text-gray-400">목록이 길면 내려 가며 찍은 사진을 <b className="text-gray-200">한 번에 모두</b> 고르세요.</p>
          </div>

          <div className="rounded-lg border border-sky-600/60 bg-sky-950/30 px-3 py-2.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-gray-100 font-semibold"><ScanText size={15} className="text-sky-300" />프로그램으로 읽기 <span className="font-normal text-gray-400">— AI 없이 · 무료 · 키 필요 없음</span></div>
            <p className="text-[11.5px] text-gray-400">위 칸이 이 방법입니다. 사진은 이 기기 밖으로 나가지 않습니다(처음 한 번 글자 인식 엔진 약 17MB를 받습니다). 자체 검사(보유수량×평균단가 ≈ 매입금액)가 어긋난 종목은 바꾸지 않고, 사진에 안 보인 종목도 0으로 하지 않습니다.</p>
          </div>
          <p className="text-[11.5px] text-gray-500">AI로 읽기 — 프로그램이 못 읽을 때(사진에 없는 종목은 판 것으로 보고 0으로 하고, 종목명 칸에 📝 메모를 남깁니다):</p>

          <div className="rounded-lg border border-gray-700/70 bg-gray-900/40 px-3 py-2 space-y-1.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="flex items-center gap-1.5 text-gray-200 font-semibold"><Lock size={13} className="text-amber-300" />내 Gemini API 키</span>
              <button onClick={() => setShowGuide(true)} className="flex items-center gap-1 text-[11.5px] text-amber-200 hover:text-amber-100 underline-offset-2 hover:underline"><BookOpen size={12} />키 받는 법(그림)</button>
            </div>
            {isAdmin && <p className="text-[11.5px] text-emerald-300/90">관리자 — 키 없이 사이트 키로 읽습니다{keyState.key ? ' (내 키를 먼저 씁니다)' : ''}.</p>}
            {!keyState.loaded ? (
              <p className="text-gray-500">키를 확인하는 중…</p>
            ) : viewingAs ? (
              <p className="text-gray-500">관리자 접속 중에는 사용자의 키를 읽거나 저장하지 않습니다(사이트 키로 읽습니다).</p>
            ) : keyState.key && !keyEdit ? (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-emerald-300">✓ 저장됨 <span className="font-mono text-gray-300">{maskKey(keyState.key)}</span></span>
                {keyState.canSave && <button onClick={() => { setKeyEdit(true); setKeyMsg(''); }} className="px-2 py-0.5 rounded border border-gray-600 text-gray-300 hover:bg-gray-800 text-[11.5px]">바꾸기</button>}
                {keyState.canSave && <button disabled={keyBusy} onClick={() => saveKey('')} className="px-2 py-0.5 rounded border border-gray-600 text-gray-400 hover:text-red-300 hover:bg-gray-800 text-[11.5px]">키 지우기</button>}
              </div>
            ) : (
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <input type="password" autoComplete="off" spellCheck={false} value={keyInput} onChange={e => setKeyInput(e.target.value)} placeholder="AIza… 로 시작하는 키 붙여넣기"
                    className="flex-1 min-w-0 bg-[#0b1120] border border-gray-600 focus:border-sky-500 rounded-md px-2.5 py-1.5 text-[12.5px] text-gray-100 font-mono outline-none" />
                  <button disabled={keyBusy || !keyState.canSave || !keyInput.trim()} onClick={() => saveKey(keyInput)} className="px-3 py-1.5 rounded-md bg-sky-700 hover:bg-sky-600 disabled:bg-gray-700 disabled:text-gray-500 text-white font-bold text-[12px] shrink-0">저장</button>
                  {keyEdit && <button onClick={() => { setKeyEdit(false); setKeyInput(''); }} className="px-2 py-1.5 rounded-md border border-gray-600 text-gray-400 text-[12px] shrink-0">취소</button>}
                </div>
                <p className="text-[11px] text-gray-500">
                  <a href={AI_KEY_PAGE} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-sky-300 hover:underline">aistudio.google.com/apikey <ExternalLink size={10} /></a>
                  {' '}에서 무료로 만든 키를 넣으면 내 무료 한도로 씁니다. 키는 내 구글 Drive(Index_Data 폴더)에만 저장됩니다.
                </p>
                {!keyState.canSave && keyState.loaded && <p className="text-[11px] text-amber-300/90">{keyState.error || 'Drive에 연결된 뒤 저장할 수 있습니다'}</p>}
              </div>
            )}
            {keyMsg && <p className="text-[11.5px] text-sky-200">{keyMsg}</p>}
            {onOpenCalendarGuide && <p className="text-[11px] text-gray-500">이 사용법은 메모 달력 머리줄 <b className="text-gray-400">AI 연동</b> 버튼에서도 볼 수 있습니다.</p>}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <label className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-bold text-[13px] transition ${busy || needKey || !accountId ? 'bg-gray-700 text-gray-500 cursor-not-allowed' : 'bg-sky-700 hover:bg-sky-600 text-white cursor-pointer'}`}
              title={needKey ? '먼저 내 Gemini API 키를 넣어 주세요' : '잔고 사진 고르기 — 고르면 AI가 읽어 바로 맞춥니다'} aria-label="잔고 사진 고르기(AI)">
              <Camera size={18} />{busy ? '읽는 중…' : ''}
              <input type="file" accept={PASTE_PHOTO_ACCEPT} multiple disabled={busy || needKey || !accountId} onChange={pickPhotos} className="sr-only" />
            </label>
            <span className="text-[11px] text-gray-500">한 번에 {PASTE_PHOTO_MAX}장까지 · 사진은 저장하지 않습니다</span>
          </div>
          </>)}

          {run.phase === 'error' && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 space-y-1">
              <p className="text-red-200">{run.code === 'ocr' ? run.msg : holdErrorText(run.code)}</p>
              {run.msg && run.code !== 'ocr' && <p className="text-[11px] text-red-300/70 break-all">{run.msg}</p>}
              {(run.code === 'needkey' || run.code === 'badkey' || run.code === 'credit' || run.code === 'quota0') && <button onClick={() => setShowGuide(true)} className="text-[11.5px] text-amber-200 underline">키 받는 법 보기</button>}
              {run.code === 'ocr' && !run.own && !more && <button onClick={() => setMore(true)} className="text-[11.5px] text-sky-300 underline">다른 방법(AI로 읽기)</button>}
            </div>
          )}

          {isAdmin && !viewingAs && logNote && logNote !== 'saving' && (run.phase === 'done' || run.phase === 'error') && (
            <p className={`text-[10.5px] ${logNote === 'ok' ? 'text-gray-500' : 'text-amber-300/80'}`} title="관리자 페이지 「사진 인식 실패」에서 분석·승인">
              {logNote === 'ok' ? '인식 실패 기록 남김' : logNote === 'day' ? '인식 실패 기록 — 오늘 한도 다 참' : '인식 실패 기록을 남기지 못함'}
            </p>
          )}

          {(run.phase === 'done' || run.phase === 'undone') && run.cashPlan && (
            <div className="rounded-lg border border-gray-700/70 bg-gray-900/40 px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-[12px]">
              <p className={run.cashPlan.same ? 'text-gray-300' : run.phase === 'undone' ? 'text-gray-400' : 'text-emerald-300 font-semibold'}>
                {run.cashPlan.same ? '예수금은 이미 사진과 같습니다' : run.phase === 'undone' ? '예수금도 되돌렸습니다' : '예수금을 맞췄습니다'} — {run.cashPlan.kr ? <>{formatNumber(Math.round(run.cashPlan.after.krw))}원{run.cashPlan.label ? ` (${run.cashPlan.label})` : ''}</> : <>달러 {'$'}{run.cashPlan.after.usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{run.cashPlan.usdLabel ? ` (${run.cashPlan.usdLabel})` : ''} · 원화 {formatNumber(Math.round(run.cashPlan.after.krw))}원</>}
                {!run.cashPlan.same && <span className="text-gray-500 font-normal"> (이전 {run.cashPlan.kr ? `${formatNumber(Math.round(run.cashPlan.before.krw))}원` : <>{'$'}{run.cashPlan.before.usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} · {formatNumber(Math.round(run.cashPlan.before.krw))}원</>})</span>}
              </p>
              {!run.plan && run.phase === 'done' && !run.cashPlan.same && (
                <button onClick={undoApply} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-gray-700 hover:bg-gray-600 text-gray-100 text-[12px] font-bold"><RotateCcw size={12} />되돌리기</button>
              )}
            </div>
          )}
          {(run.phase === 'done' || run.phase === 'undone') && run.plan && (
            <div className="rounded-lg border border-gray-700/70 bg-gray-900/40 px-3 py-2 space-y-2">
              {run.plan.outcome === 'none' && <p className="text-amber-200">사진에서 보유 종목 줄을 찾지 못했습니다 — 잔고(보유종목) 화면이 보이게 다시 찍어 주세요.</p>}
              {run.plan.outcome === 'mismatch' && <p className="text-amber-200">사진 속 종목이 이 계좌({accountName || '이 계좌'}) 종목과 하나도 맞지 않아 아무것도 바꾸지 않았습니다 — 다른 계좌의 사진인지 확인해 주세요.{picks.length > 0 ? ' 이 계좌가 맞다면 아래 「골라 주세요」에서 종목마다 넣을 곳을 고를 수 있습니다.' : ''}</p>}
              {run.plan.outcome === 'same' && <p className="text-gray-300">{picks.length > 0 ? '이미 같은 종목은 그대로입니다 — 아래 「골라 주세요」 종목만 남았습니다.' : run.plan.rows.some(r => r.kind === 'same') ? '바꿀 것이 없습니다 — 사진과 이 계좌가 이미 같습니다.' : '넣은 것이 없습니다 — 사진에서 보유수량·매입금액을 읽지 못했습니다.'}</p>}
              {run.plan.outcome !== 'apply' && hasUndo(run.undo) && (
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className={run.phase === 'undone' ? 'text-gray-400' : 'text-emerald-300 font-semibold'}>{run.phase === 'undone' ? '되돌렸습니다 — 고르기 전으로 돌아갔습니다.' : '고른 종목을 넣었습니다'}</p>
                  {run.phase === 'done' && <button onClick={undoApply} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-gray-700 hover:bg-gray-600 text-gray-100 text-[12px] font-bold"><RotateCcw size={12} />되돌리기</button>}
                </div>
              )}
              {run.plan.outcome === 'apply' && (
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className={run.phase === 'undone' ? 'text-gray-400' : 'text-emerald-300 font-semibold'}>{run.phase === 'undone' ? '되돌렸습니다 — 맞추기 전으로 돌아갔습니다.' : `맞췄습니다 — ${summary}`}</p>
                  {run.phase === 'done' && run.undo && (
                    <button onClick={undoApply} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-gray-700 hover:bg-gray-600 text-gray-100 text-[12px] font-bold"><RotateCcw size={12} />되돌리기</button>
                  )}
                </div>
              )}
              {run.plan.outcome !== 'apply' && summary && <p className="text-[11.5px] text-gray-500">{summary}</p>}
              {rows.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-[12px]">
                    <thead><tr className="text-gray-500 border-b border-gray-700/60"><th className="text-left py-1 pr-2 font-normal">종목</th><th className="text-right py-1 px-2 font-normal">이전</th><th className="text-right py-1 px-2 font-normal">이후</th><th className="text-right py-1 pl-2 font-normal">처리</th></tr></thead>
                    <tbody>
                      {rows.map((r, i) => (
                        <tr key={`${r.itemId || r.name}-${i}`} className="border-b border-gray-800/60 align-top" title={r.note || undefined}>
                          <td className="py-1 pr-2 text-gray-200 max-w-[180px] truncate">{r.name || r.code}</td>
                          <td className="py-1 px-2 text-right text-gray-400 whitespace-nowrap tabular-nums">{r.kind === 'add' || r.kind === 'bad' || r.kind === 'pick' ? '-' : qtyAmt(r.before, usd, r.fund)}</td>
                          <td className="py-1 px-2 text-right text-gray-200 whitespace-nowrap tabular-nums">{r.kind === 'bad' ? '-' : qtyAmt(r.after, usd, r.fund)}</td>
                          <td className={`py-1 pl-2 text-right whitespace-nowrap font-semibold ${KIND_LABEL[r.kind].c}`}>{KIND_LABEL[r.kind].t}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {autoNow.length > 0 && applyItems && (
                <div className="flex items-center justify-between gap-2 flex-wrap rounded-md border border-sky-600/40 bg-sky-950/20 px-2.5 py-1.5">
                  <p className="text-[12px] text-sky-200">사진에 없어 0으로 {autoNow.length}종목 — {autoNow.map(r => r.name).join(' · ')}</p>
                  <button onClick={keepAuto} title="판 종목이 아니면 — 원래 수량·투자금액으로" aria-label={`0으로 한 ${autoNow.length}종목 그대로 두기`}
                    className="px-2.5 py-1 rounded-md text-[12px] font-bold bg-gray-700 hover:bg-gray-600 text-sky-200">그대로 두기</button>
                </div>
              )}
              {unseenNow.length > 0 && applyItems && (
                <div className="flex items-center justify-between gap-2 flex-wrap rounded-md border border-amber-600/40 bg-amber-950/20 px-2.5 py-1.5">
                  <p className="text-[12px] text-amber-200">사진에 안 보인 {unseenNow.length}종목 — 그대로</p>
                  <button onClick={() => zeroUnseen(usedNow)} title="판 종목이면 — 보유수량·투자금액을 0으로(되돌리기로 돌릴 수 있음)" aria-label={`사진에 안 보인 ${unseenNow.length}종목 0으로`}
                    className={`px-2.5 py-1 rounded-md text-[12px] font-bold ${zeroAsk ? 'bg-amber-600 hover:bg-amber-500 text-white' : 'bg-gray-700 hover:bg-gray-600 text-amber-200'}`}>{zeroAsk ? '한 번 더 누르면 0으로' : '0으로'}</button>
                </div>
              )}
              {more && rows.some(r => r.note && (r.kind === 'add' || r.kind === 'bad' || r.kind === 'keep' || r.kind === 'cut')) && (
                <ul className="text-[11.5px] text-gray-400 list-disc pl-4 space-y-0.5">
                  {c.add > 0 && <li>새로 추가한 종목은 <b className="text-gray-200">다른 계좌의 같은 이름 종목 → 이름 검색(공식 이름 확인) 순으로 찾은 종목코드로 넣고 현재가를 불러옵니다</b>(몇 초) — 코드 칸이 노란색인 종목은 6자리 코드를 넣어 주세요.</li>}
                  {c.keep > 0 && <li><b className="text-gray-200">사진에 안 보인 종목은 0으로 하지 않습니다</b>(한 종목만 찍은 사진·놓친 줄일 수 있어서) — 판 종목이면 「0으로」를 두 번 누르세요.</li>}
                  {c.bad > 0 && <li>숫자가 잘렸거나 읽지 못한 새 종목은 넣지 않았습니다 — 그 종목이 다 보이게 한 장 더 찍어 함께 올려 주세요.</li>}
                </ul>
              )}
              {run.parsed && run.parsed.skipped.length > 0 && (
                <details className="text-[11.5px] text-gray-500">
                  <summary className="cursor-pointer">읽지 못한 줄 {run.parsed.skipped.length}개 (그 종목은 바꾸지도 0으로 하지도 않음)</summary>
                  <ul className="mt-1 space-y-0.5">{run.parsed.skipped.map((s, i) => <li key={i} className="break-all">· {s.line} — <span className="text-amber-300/80">{s.reason}</span></li>)}</ul>
                </details>
              )}
              {run.ocr && run.ocr.bad.length > 0 && (
                <div className="text-[11.5px] text-amber-200">
                  <p className="font-semibold">확인 필요 {run.ocr.bad.length}종목 — 바꾸지 않고 그대로 두었습니다:</p>
                  <ul className="list-disc pl-4">{run.ocr.bad.map((h, i) => <li key={i}>{h.name} — {h.flags.filter(f => f !== 'noname').map(f => OCR_FLAG_TEXT[f]).join(' · ')}</li>)}</ul>
                </div>
              )}
              {run.ocr && run.ocr.krwShots > 0 && <p className="text-[11.5px] text-amber-300/90">원화 화면 {run.ocr.krwShots}종목은 넣지 않았습니다 — 해외 계좌는 「외화」로 바꿔 찍은 화면의 달러 매입금액으로 맞춥니다.</p>}
              {run.ocr && run.ocr.unknown > 0 && <p className="text-[11.5px] text-amber-300/90">어떤 화면인지 알아보지 못한 사진 {run.ocr.unknown}장은 건너뛰었습니다.</p>}
              {more && run.model && <p className="text-[10.5px] text-gray-600">읽은 AI: {run.model}</p>}
            </div>
          )}
          {run.phase === 'done' && picks.length > 0 && (
            <div className="rounded-lg border border-amber-500/50 bg-amber-950/20 px-3 py-2 space-y-2">
              <p className="text-amber-200 font-semibold">{picksWait > 0 ? `이 계좌에서 찾지 못한 종목 ${picksWait}개 — 넣을 곳을 골라 주세요` : '고르기를 마쳤습니다'}</p>
              {more && picksWait > 0 && <p className="text-[11.5px] text-gray-400">표에 다른 이름으로 있는 종목이면 「이 계좌 {picks.some(p => p.row.fund) && !picks.some(p => !p.row.fund) ? '펀드' : '종목'}에 넣기」에서 고르고, 새로 산 종목이면 추천 종목코드를 누르거나 코드를 직접 넣으세요. 고르기 전에는 넣지 않습니다.</p>}
              {picks.map(p => (
                <PickCard key={p.key} p={p} disabled={!applyItems} targets={pickTargets(p.row, items, usedNow)} extra={p.row.fund ? [] : extraOf(p.row)}
                  onChoose={(choice, label) => choosePick(p.key, choice, label)} />
              ))}
            </div>
          )}
          {(run.phase === 'done' || run.phase === 'undone') && run.ocr && (
            <PhotoExtraResult ex={run.ocr} phase={run.phase} usd={usd} onPickDiv={pickDivRow} onYearDiv={yearDivRow} onPickTax={pickTaxAsk} onPickTrade={pickTradeGap}
              onUndo={run.phase === 'done' && !holdUndoShown && (!!(run.ocr.trade && run.ocr.trade.undo) || (run.ocr.div && divDone(run.ocr.div.plan).length > 0) || (run.ocr.taxPlan && run.ocr.taxPlan.stocks.some(t => t.undo)) || (run.ocr.usDiv && run.ocr.usDiv.plan.some(r => r.done))) ? undoApply : null} />
          )}
          {(run.phase === 'done' || run.phase === 'undone') && !run.plan && run.ocr && run.ocr.unknown > 0 && (
            <p className="text-[11.5px] text-amber-300/90">어떤 화면인지 알아보지 못한 사진 {run.ocr.unknown}장은 건너뛰었습니다.</p>
          )}
        </div>
        </>)}
      </div>
    </div>
  );
}
