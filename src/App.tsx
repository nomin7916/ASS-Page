// @ts-nocheck
import React, { useState, useEffect, useMemo, useRef, useCallback, Suspense } from 'react';
import {
  ClipboardPaste, Plus,
  X, Trash2, Download, Calendar,
  Minus, ArrowDownToLine, Triangle, Activity, Search,
  BarChart2, Percent, PanelLeft, PanelLeftClose
} from 'lucide-react';
import {
  PieChart, Pie, Cell, ComposedChart, Line, Area, XAxis,
  YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, ReferenceArea, Label
} from 'recharts';
import { UI_CONFIG, GOOGLE_CLIENT_ID, ADMIN_EMAIL } from './config';
import { callScript, registerScriptAuth } from './appsScript';
import { applySettingsFile, buildSettingsFile } from './rateSettings';
import { HIST_FILE_NAMES } from './rateHistStore';
import { RATE_RULES } from './rateSignals';
import { MANUAL_INPUTS } from './rateAssets';
import { normalizeAiKeys } from './aiProviders';
import { searchHoldings } from './aiSearch';
import { DRIVE_FILES, saveDriveFile, loadDriveFile, MAX_BACKUPS, findUserIndexFolder, saveVersionedBackup, uploadHtmlStudyMaterial, deleteDriveFileById, driveFileExists, updateDriveFileIfExists, getOrCreateAdminFolder, listDriveFolderHtml } from './driveStorage';
import { ensureFundJobKeyFile } from './fundFeed';
import { ensureOcrJobKeyFile } from './ocrLog';
import { MIGRATION_FILES, buildMigrationPreview, migrationErrorPreview, prepareMigratedState, migrationSyncMark, migrationBackupName } from './accountMigration';
import PortfolioTable from './components/PortfolioTable';
import KrxGoldTable from './components/KrxGoldTable';
import MarketIndicators from './components/MarketIndicators';
import LoginGate, { verifyPin, savePin, hashPin, savePinToDrive, PIN_KEY, SESSION_KEY, UserFeatures, fetchUserEmail } from './components/LoginGate';
import AdminNotificationModal, { AdminNotification } from './components/AdminNotificationModal';
import AdminChoiceModal from './components/AdminChoiceModal';
import AdminViewBootstrap from './components/AdminViewBootstrap';
import IntegratedDashboard from './components/IntegratedDashboard';
import HistoryPanel from './components/HistoryPanel';
import DepositPanel from './components/DepositPanel';
import PortfolioChart from './components/PortfolioChart';
import RebalancingPanel from './components/RebalancingPanel';
import PinChangeModal from './components/PinChangeModal';
import ScaleSettingModal from './components/ScaleSettingModal';
import DriveBackupModal from './components/DriveBackupModal';
import StockTransferModal from './components/StockTransferModal';
import CashTransferModal from './components/CashTransferModal';
import UnlockPinModal from './components/UnlockPinModal';
import PasteModal from './components/PasteModal';
import HoldingsPhotoSync from './components/HoldingsPhotoSync';
import TradePhotoSync from './components/TradePhotoSync';
import MobileView from './components/MobileView';
import { useMobileView } from './hooks/useMobileView';
import { resolveMobileTheme } from './mobileView';
import { takeSharedPhotos, withoutShareParam } from './shareTarget';
import { usePhotoCodeFill } from './hooks/usePhotoCodeFill';
import { useSyncShadow } from './hooks/useSyncShadow';
import PortfolioSummaryPanel from './components/PortfolioSummaryPanel';
import PortfolioStatsPanel from './components/PortfolioStatsPanel';
import AccountTabBar from './components/AccountTabBar';
import UserInfoBar from './components/UserInfoBar';
import DividendSummaryTable, { divPayExYm } from './components/DividendSummaryTable';
import ConfirmDialog from './components/ConfirmDialog';
import LoadingOverlay from './components/LoadingOverlay';
import IntroVideoOverlay from './components/IntroVideoOverlay';
import StudyMaterialViewer from './components/StudyMaterialViewer';
import InactivityModal from './components/InactivityModal';
import WatchlistPopup from './components/WatchlistPopup';
import ErrorBoundary from './components/ErrorBoundary';
import { FX_DEFAULT, FX_MIN_SLOTS, normalizeFxCurrencies, normalizeFxSlotCount } from './fxRates';
import { normalizeFlowMaps, flowFingerprint, flowMapsHaveContent } from './flowMap';
import { lazyScreen, ScreenLoading, WindowLoading, KeepAfterOpen } from './lazyScreen';
// 앱 안 큰 화면 5개는 열 때 받는다(성능 개선 1-4) — 로딩이 끝나 한가해지면 아래 '미리 받기' 효과가 하나씩 받아 둔다.
// ⚠️ 쓰는 자리마다 <Suspense fallback={<ScreenLoading />}>로 감쌀 것 — 빠지면 받는 동안 앱 화면 전체가 사라진다(main.tsx 경계까지 올라감).
const BacktestPage = lazyScreen(() => import('./components/BacktestPage'), { inApp: true });
const LedgerPage = lazyScreen(() => import('./components/LedgerPage'), { inApp: true });
const AdminPage = lazyScreen(() => import('./components/AdminPage'), { inApp: true });
const AdminPortal = lazyScreen(() => import('./components/AdminPortal'), { inApp: true });
const DividendTaxPage = lazyScreen(() => import('./components/DividendTaxPage'), { inApp: true });
// 늘 떠 있는 창 3개도 처음 열 때 받는다(성능 개선 1-5) — 닫혀 있는 동안 하는 일이 없음을 창마다 확인했다.
// ⚠️ 쓰는 자리는 <KeepAfterOpen open={…}><Suspense fallback={<WindowLoading />}>로 감쌀 것 — KeepAfterOpen이 빠지면
//    시작하자마자 마운트돼 받게 되고(효과 0), "열려 있는가"로 바꾸면 닫을 때마다 입력·창 위치·흐름도 미승격 편집이 사라진다.
// ⚠️ 관심종목(WatchlistPopup)은 나누지 않는다 — 닫혀 있어도 종목 차트 창의 매입가 물음(stockchart:ping)에 답하고
//    이평선 선택(stockchart:ma)을 저장한다. 처음 열 때 마운트하면 새로고침 뒤 열어 둔 차트 창이 답을 못 받는다.
const FloatingCalculator = lazyScreen(() => import('./components/FloatingCalculator'), { inApp: true });
const CalendarModal = lazyScreen(() => import('./components/CalendarModal'), { inApp: true });
const FlowBoard = lazyScreen(() => import('./components/FlowBoard'), { inApp: true });
// AI 검색 채팅창(2026-11-26) — 늘 떠 있는 창과 같다: <KeepAfterOpen open={showAiSearch}>로 감싸 닫아도 대화·받는 중인 답이 남는다.
const AiSearchChat = lazyScreen(() => import('./components/AiSearchChat'), { inApp: true });
import { normalizeLedgerBooks, ledgerFingerprint, ledgerBooksHaveContent } from './ledger';
import { normalizeLedgerSnapshots, ledgerSnapshotsFingerprint, ledgerSnapshotsHaveContent } from './ledger';
import CardWinFeed from './components/CardWinFeed';
import { isCardKey, isCardWindowSupported, cardWindowUrl, cardWindowName, baseKeyOf, ladderWinId } from './cardWindow';
import {
  normalizeBacktestScenarios, backtestFingerprint, backtestScenariosHaveContent,
  buildBtCatalog, collectDividendHistory, collectNameByCode,
} from './backtest';
import { fetchBacktestSeries, fetchBacktestName, fetchBacktestDividends } from './backtestFetch';
import { useDriveSync } from './hooks/useDriveSync';
import { useMarketData, defaultCompStocks } from './hooks/useMarketData';
import { usePortfolioState } from './hooks/usePortfolioState';
import { useHistoryChart } from './hooks/useHistoryChart';
import { useChartInteraction } from './hooks/useChartInteraction';
import { useStockData } from './hooks/useStockData';
import { usePinManager } from './hooks/usePinManager';
import { useToast } from './hooks/useToast';
import { useHistoryBackfill } from './hooks/useHistoryBackfill';
import { useAutoConfirmHistory } from './hooks/useAutoConfirmHistory';
import { useIndexImport } from './hooks/useIndexImport';
import { usePortfolioData } from './hooks/usePortfolioData';
import { useIntegratedData } from './hooks/useIntegratedData';
import { isSignedIndicator } from './indicatorCoverage';
import { useMarketCalendar, getTodayKST, getEffectiveDate, getEffectiveDateKR, getEffectiveDateForAccount, getBackfillBoundaryKR, getBackfillBoundaryForAccount, isKrCutoffAccount, getMsUntilNextBoundary } from './hooks/useMarketCalendar';
import {
  generateId, cleanNum, formatCurrency, formatPercent, formatNumber,
  formatChangeRate, formatShortDate, formatVeryShortDate, getSeededRandom,
  getClosestValue, getIndexLatest, handleTableKeyDown, handleReadonlyCellNav, buildIndexStatus,
  hexToRgba, blendWithDarkBg, downloadCSV, buildHistoryCSV, buildLookupCSV, buildDepositCSV,
  fillWeekendGaps, fillNonTradingGaps, calcPeriodStart,
  ensurePortfolioVerificationFields, snapshotItemsFromPortfolio, snapshotCompositionKey,
  computeEffectivePrincipal, resolveRecordPrincipal, overseasPrincipalAt, dedupeHistoryByDate, savingsEval, buildCloseEvalSeries, evalSeriesDates,
  externalFlowInRange, accumulateDailySeries, rebaseTwr, overseasUsdEvalAt, resolveHoldings, depositRowEval, krwFlowRateOf,
  buildBookCostSeries, bookDeltaBetween, computeDailyMetricsSeries,
  noticeChannelOf, resolveNoticeMaterial, normalizeDividendLinks, parseSharedDividendLinks, mergeSharedDividendLinks, isValidIsoDate,
  sharedDividendLinksFromReportRow, patchReportRow,
  listRebalTargetSnapshots,
  bookCostOf, calcPortfolioEvalDetail, collectTransferRows, analyzeTransferMerge,
  depositRowOf, transferableCashOf, cashTransferBlockReason, depositKrwOf,
  buildHistDetailRows, EMPTY_HIST_DETAIL, buildQtyCloseMap,
  buildRebalTargetEntryFrom, sameRebalTargetEntry, upsertRebalTargetMemo,
  buildLadderTrade, upsertLadderTradeMemo, listLadderLogs, deleteLadderTrade,
  normalizeHistPeriod, notebookNoticeMessage,
  normalizeRebalExtraQtyMap, normalizeRebalLinkMap, rebalExtraIntentKey, updateRebalAcctMap,
  isManualCashRow, manualCashEval,
} from './utils';

import { INT_CATEGORIES, ACCOUNT_TYPE_CONFIG, CATEGORY_DISPLAY_ORDER } from './constants';
import { DEFAULT_WATCH_VIEW, normalizeWatchView, sameWatchView, normalizeWatchSize, sameWatchSize } from './watchlistGroups';
import { buildHoldings, buildTradeMarks } from './watchlistChart';
import { holdingCatalog } from './watchlistChart';
import { setStockSearchHeld } from './components/StockSuggest';
import { groupCategoryOf, sharedCategoryOf } from './userCategory';
import { registerApiAuth } from './apiAuth';
import { SEMINAR_FOLDER_ID, seminarReportsOf, seminarAutoAdds, seminarNewLinks, htmlTitleOf, addSeminarLink, linkedFileIds, visibleNotebookLinks, type SeminarReport } from './seminarReports';
import { ACTIVITY_EVENTS, LOGIN_SCOPE, TOKEN_WANTED_MSG, isActivityMessage, freshTokenOf } from './sessionKeepAlive';
import { isUiThemeEligible, resolveUiTheme, initialUiThemePref, writeUiThemePref, applyUiThemeToDocument } from './uiTheme';

// 공지 수신 대상 판정 — '__notebook__'(학습자료 등록 알림)은 학습자료 ON 사용자만 수신.
// '__all__'은 전체, 그 외는 해당 이메일만. (관리자는 호출 전에 이미 제외됨)
// ⚠️ 옛 '__report__' 센티넬은 의도적으로 없다 — 시장동향 리포트가 '단일 URL 바로가기'로 바뀌며
// 공지 채널이 폐지됐다. 시트에 남은 옛 리포트 공지는 여기서 false로 떨어져 더는 발송되지 않는다.
function notifTargetsUser(targetEmail: string, email: string, notebookEnabled: boolean): boolean {
  if (targetEmail === '__notebook__') return notebookEnabled === true;
  if (targetEmail === '__report__') return false;
  return targetEmail === '__all__' || targetEmail?.toLowerCase() === email.toLowerCase();
}

// 자료 등록 시 사용자 공지 발송 여부('공지 ON/OFF' 토글) — app_settings.json 로드값 정규화.
// 미지정/손상값은 ON으로 해석(기존 동작 유지) — OFF는 명시적으로 false일 때만.
// 리포트 채널 폐지로 학습자료 하나만 남았다(옛 파일의 report 키는 로드 시 조용히 버려진다).
const NOTICE_FLAGS_DEFAULT = { notebook: true };

// 부팅 첫 시세 갱신을 쏘는 effect(bootRefreshSeq)가 이 시간 안에 안 돌면 로드 effect가 직접 쏜다(언마운트 등 예외 경로).
// 그 시점엔 렌더가 이미 끝난 지 오래라 ref가 신선하다. 정상 경로는 effect가 담당한다(선언부 주석 참조).
const BOOT_REFRESH_START_TIMEOUT_MS = 5000;
const normalizeNoticeFlags = (raw: any) => ({
  notebook: raw?.notebook !== false,
});

// ── 시장동향 리포트 = 유튜브식 단일 URL 바로가기 ──
// ⚠️ 저장은 기존 settings 키 'reportLinks'를 그대로 재사용한다(Apps Script의 setSettings/getSettings는
//    키 화이트리스트가 있어 새 키를 거부 → 새 키를 쓰면 재배포 전까지 일반 사용자에게 전달되지 않는다).
//    그래서 프론트 상태는 문자열 하나(reportUrl)지만 wire 포맷은 계속 배열이다.
// ⚠️ reportLinksFromUrl은 순수 함수여야 한다(타임스탬프 금지) — 유튜브/학습자료 저장 경로가 공동 기록
//    (co-write)으로 이 값을 매번 다시 만들기 때문에, 매 호출 다른 값이 나오면 무의미한 저장 churn이 난다.
const REPORT_LINK_TITLE = '시장동향 리포트';
const reportUrlFromLinks = (links: any): string => {
  if (!Array.isArray(links)) return '';
  // 레거시 다중 링크/HTML 파일 항목은 첫 URL만 승계(파일 전용 항목은 url이 없어 자연 탈락).
  const hit = links.find(l => l && typeof l.url === 'string' && l.url.trim());
  return hit ? hit.url.trim() : '';
};
const reportLinksFromUrl = (url: string) => {
  const u = (url || '').trim();
  return u ? [{ title: REPORT_LINK_TITLE, url: u }] : [];
};

// ── app_settings.json 정본 마커 ──
// ⚠️ 이 마커가 없으면 "링크가 전부 비어 있음"과 "파일이 없음"을 구분할 수 없어, 관리자가 마지막 링크를
//    삭제한 순간 로드가 Apps Script 시트로 폴백해 **방금 지운 옛 링크를 되살리고 Drive에 되쓴다**
//    (유튜브·학습자료가 함께 비어 있는 관리자에게서 재현 — 삭제가 영구히 먹지 않는다).
//    마커가 찍힌 파일은 값이 전부 비어 있어도 Drive가 정본이다. 마커 없는 레거시 파일은 종전대로
//    1회 마이그레이션(시트 → Drive)을 거치며 그때 마커가 찍힌다.
const SETTINGS_SCHEMA = 2;
const isAuthoritativeSettings = (s: any) => !!s && typeof s === 'object' && (s.settingsSchema ?? 0) >= SETTINGS_SCHEMA;
// Apps Script 설정 시트 기록 실패 안내 — 관리자 Drive에는 저장됐지만 일반 사용자에게는 전달되지 않은 상태.
const SHEET_DEPLOY_WARN = '관리자 화면에는 반영됐지만 사용자 배포(설정 시트) 기록에 실패했습니다. 잠시 후 [저장]을 다시 눌러 주세요.';

// 새 탭 관리자 접속(impersonation): "접속" 버튼이 window.open('/?adminView=<email>')로 새 탭을 연다.
// 이 상수는 새 탭 콜드부팅 시 1회 산출 — 관리자 포털 탭(파라미터 없음)에서는 null이라 영향 없음.
// noopener 새 탭은 보통 opener의 sessionStorage를 상속하지 않지만, 일부 브라우저가 복제할 경우
// 복제된 관리자 SESSION_KEY가 LoginGate 자동 재인증을 발동시켜 impersonation과 충돌하지 않도록
// 렌더 전에 SESSION_KEY를 제거한다(관리자 토큰은 AdminViewBootstrap이 GIS로 독립 재발급).
const ADMIN_VIEW_EMAIL: string | null = (() => {
  try { return new URLSearchParams(window.location.search).get('adminView'); } catch { return null; }
})();
if (ADMIN_VIEW_EMAIL) {
  try { sessionStorage.removeItem(SESSION_KEY); } catch {}
}

// 새 탭 관리자 포털: 관리자 페이지의 "포털" 버튼이 window.open('/?adminPortal=1')로 새 탭을 연다.
// adminView(impersonation)와 달리 SESSION_KEY를 제거하지 않는다 — opener의 sessionStorage가
// 복제되면 LoginGate가 그 관리자 세션으로 무음 재인증(PIN 불필요) 후 곧바로 포털로 진입한다
// (복제가 안 되는 브라우저에선 로그인 화면 → 수동 로그인 후 포털로 진입, 동일 결과). 관리자
// 페이지 탭은 그대로 유지된다(상태 변경 없음). 토큰은 LoginGate/AdminPortal이 GIS로 재발급하므로
// noopener 불필요(오히려 noopener는 sessionStorage 복제를 막아 무음 재인증을 깨뜨림).
const ADMIN_PORTAL_BOOT: boolean = (() => {
  try { return new URLSearchParams(window.location.search).get('adminPortal') === '1'; } catch { return false; }
})();

// 분배금 표 월 숨김 값 정규화 — 통합(chartPrefs.intHiddenDivMonths) 로드와 개별 계좌 prop 양쪽에서 사용.
// Drive에 저장된 값이 옛 형태·손상값이어도 항상 {expected:number[], actual:number[]}로 맞춰
// 렌더의 .includes 호출이 깨지지 않게 한다(중복 인덱스는 복원 칩 key 충돌 방지로 제거).
const normalizeHiddenDivMonths = (raw) => {
  const pick = (v) => Array.isArray(v)
    ? [...new Set(v.filter(n => Number.isInteger(n) && n >= 0 && n <= 11))]
    : [];
  return { expected: pick(raw?.expected), actual: pick(raw?.actual) };
};

// 메모 달력 로드 정규화 — Drive STATE/백업의 calendarMemos는 지금까지 무검증으로 대입돼 왔다.
// ⚠️ 손상값(날짜 키가 배열이 아닌 truthy)이 들어오면 `[...arr]` 계열 연산이 TypeError를 던져
// 저장·종료·탭전환 같은 임계 경로가 통째로 죽는다(App.tsx portfolioStructureKey의 Array.isArray
// 가드 주석과 같은 등급의 위험). 또 실제 달력에 없는 날짜 키(2026-13-45)는 CalendarModal이
// 렌더할 수 없어 화면에 안 보이고 삭제도 못 하는 유령 기록이 되므로 여기서 버린다.
// 변경이 없으면 원본 참조를 그대로 반환 → 불필요한 저장 트리거 방지(dedupeHistoryByDate 패턴).
// 행 색상 마킹({itemId: 'yellow'|'slate'|'rose'|'brown'}) 지문.
// ⚠️ 키 정렬 필수 — 4색 순환의 마지막이 `delete next[itemId]`라 재마킹 시 키가 객체 끝으로
//    재삽입된다. 정렬 없이 직렬화하면 의미가 같은 상태가 다른 문자열을 내어 가짜 지문 변경이
//    되고, 불필요한 STATE+VERSION write가 나간다(hiddenColumnsPortfolio의 .sort()와 같은 클래스).
// ⚠️ 인자를 지역 변수로 받아 그것만 인덱싱할 것 — Object.keys(null)은 TypeError이고, 이 지문
//    계산이 던지면 그 아래 Drive 저장 예약이 통째로 죽어 그 세션 저장이 멈춘다.
// ⚠️ 삭제된 종목의 stale 키는 정리하지 말 것 — 값이 변하지 않아 무해하고, 정리는 별개 동작 변경이다.
const markedRowsKey = (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return '';
  const m = raw;
  return Object.keys(m).sort().map(k => `${k}:${m[k]}`).join(',');
};
// 리밸런싱 '추가' 맵의 빈 슬라이스 — **참조가 고정**이어야 한다. 렌더마다 `{}`를 새로 만들면
// usePortfolioData의 rebalanceData memo와 RebalancingPanel의 연동 유지 effect가 매 렌더 재실행된다.
const EMPTY_REBAL_ROW: Record<string, any> = Object.freeze({});

const normalizeCalendarMemos = (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  let changed = false;
  const out = {};
  for (const [key, arr] of Object.entries(raw)) {
    if (!isValidIsoDate(key) || !Array.isArray(arr)) { changed = true; continue; }
    const clean = arr.filter(m => m && typeof m === 'object');
    if (clean.length !== arr.length) changed = true;
    if (clean.length) out[key] = clean.length === arr.length ? arr : clean;
    else changed = true; // 빈 날짜 키는 버린다(out과 raw의 의미를 일치시켜 반환 판정이 어긋나지 않게)
  }
  return changed ? out : raw;
};

// ── 카드 창 도입 1회 마이그레이션 ───────────────────────────────────────────────
// ⚠️ 확장(⧉) 버튼은 카드가 화면에 있어야 닿는다 — 사이드 탭으로 접어 둔 카드는 버튼 자체가
//    렌더되지 않아 '별도 창으로 열기'에 도달할 수단이 없다. 그래서 **한 번만** 전 계좌의 접힘을
//    펴 버튼을 노출한다(그 뒤 사용자가 다시 접으면 그대로 유지된다 — 숨기기 기능은 그대로다).
// ⚠️ '한 번'은 맵 **안의 예약 키**로 표현한다 — chartPrefs 영속 5지점을 새로 만들지 않기 위해서다
//    (sectionCollapsedMap은 이미 저장·복원 경로에 있다). 계좌 id와 충돌하지 않는 이름을 쓴다.
// ⚠️ 로드 시 무조건 비우는 방식으로 되돌리지 말 것 — 매 로드마다 숨김이 풀려 '숨기기 유지'가
//    사실상 제거된다.
// 이관 모달의 계좌 타입 짧은 라벨 — 종목 이관·현금 이관이 **같은 표를 보게** 공유한다.
// (손복제하면 같은 계좌가 두 모달에서 다른 이름으로 뜬다.)
const ACCOUNT_TYPE_SHORT_LABEL = {
  portfolio: '일반', isa: 'ISA', 'dc-irp': '퇴직연금', pension: '연금저축',
  dividend: '배당형', crypto: 'CRYPTO', overseas: '해외', gold: '금현물',
  simple: '직접입력', matong: '마통',
};

const CARD_WIN_UNHIDE_KEY = '__cardWindowUnhide_v1__';
const unhideCardsOnce = (map) => {
  const m = (map && typeof map === 'object') ? map : {};
  if (m[CARD_WIN_UNHIDE_KEY]) return m;   // 이미 마이그레이션됨 — **같은 참조**를 돌려준다
  // _SEC_DEFAULT가 전부 false(=보임)라, 계좌별 항목을 비우면 그것이 곧 '전부 보이기'다.
  return { [CARD_WIN_UNHIDE_KEY]: true };
};

export default function App() {
  const historyInputRef = useRef(null);

  // ── 초기 로딩 오버레이 ──
  const [isInitialLoading, setIsInitialLoading] = useState(false);
  // ── 인트로 영상(IntroVideoOverlay) — 로그인 뒤 부팅마다 페이지당 한 번, 관리자 접속(impersonation)에서는 틀지 않는다.
  //    재생 중에는 가운데 로딩 팝업을 숨기고(진행은 영상 위 막대), 영상이 닫힐 때 로딩이 남았으면 팝업이 이어받는다.
  //    ⚠️ isInitialLoading을 켜는 곳과 같은 배치에서 켠다 — effect에서만 켜면 팝업이 한 프레임 번쩍인다.
  const [introPlaying, setIntroPlaying] = useState(false);
  const introShownRef = useRef(false);
  const introToDashRef = useRef(false);
  const startIntroOnce = () => {
    if (introShownRef.current || adminViewingAsRef.current) return;
    introShownRef.current = true;
    setIntroPlaying(true);
  };

  // ── 인증 상태 ──
  const [authUser, setAuthUser] = useState<{ email: string; token: string } | null>(null);
  const [userFeatures, setUserFeatures] = useState<UserFeatures>({ name: '', feature1: false, feature2: false, feature3: false, youtubeEnabled: false, notebookEnabled: false, reportEnabled: false, flowEnabled: false, backtestEnabled: false, ledgerEnabled: false, rateEnabled: false, aiSearchEnabled: false });
  const [showAdminPage, setShowAdminPage] = useState(false);
  const [showAdminPortal, setShowAdminPortal] = useState(false);
  const [showAdminChoiceModal, setShowAdminChoiceModal] = useState(false);
  const [adminPendingChoice, setAdminPendingChoice] = useState(false);
  const [driveLoadReady, setDriveLoadReady] = useState(false);
  /**
   * 가계부 데이터가 Drive에서 확정됐는가. `'loading' | 'ready' | 'error'`.
   *
   * ⚠️ `086b582`가 '빈 장부 시드가 dirty를 세우던' 경로를 막았지만 **구멍이 하나 남는다**:
   *    로드 전에 화면을 열고 **사용자가 직접 한 글자라도 치면** dirty가 정당하게 서고,
   *    그러면 뒤늦게 도착한 진짜 장부가 `if (dirtyRef.current) return;`에 막혀 채택되지 않은 채
   *    2.5초 뒤 그 한 줄짜리 장부가 Drive의 실제 기록을 덮는다(2026-08-29 실측 유실 40여 건).
   *    별도 창은 `readOnly={!writable}`로 이미 막혀 있고 **인앱 경로에만 이 가드가 없었다.**
   * ⚠️ 로드 **실패**를 'ready'로 취급하지 말 것 — Drive엔 기록이 있는데 못 읽은 상태라,
   *    거기서 편집을 허용하면 다음 저장이 그 기록을 덮는다. 실패는 읽기 전용으로 잠근다.
   */
  const [ledgerDataState, setLedgerDataState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [adminViewUserCtx, setAdminViewUserCtx] = useState<{
    userEmail: string; userFolderId: string; adminToken: string; adminPinHash: string;
  } | null>(null);
  const [showDividendTaxPage, setShowDividendTaxPage] = useState(false);
  const [showCalculator, setShowCalculator] = useState(false);
  const [showAiSearch, setShowAiSearch] = useState(false);
  // 환율 계산기 통화 선택 — 코드는 항상 3개 보존(3번째를 지웠다 다시 추가해도 직전 선택 복원),
  // 화면에 보이는 개수만 fxSlotCount(2|3)로 분리 저장한다.
  const [fxCurrencies, setFxCurrencies] = useState<string[]>(() => normalizeFxCurrencies(FX_DEFAULT));
  const [fxSlotCount, setFxSlotCount] = useState(FX_MIN_SLOTS);
  const [dividendTaxHistory, setDividendTaxHistory] = useState<Record<string, any>>({});
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [notebookLinks, setNotebookLinks] = useState<{title: string, url?: string, fileId?: string, createdAt: number, kind?: string, gone?: boolean}[]>([]);
  // 관리자 설정(app_settings.json)을 드라이브에서 제대로 읽은 뒤에만 세미나 보고서를 스스로 더한다 — 읽기 전 빈 목록으로 쓰면 링크가 모두 지워진다.
  const [seminarSyncReady, setSeminarSyncReady] = useState(false);
  const seminarSyncedRef = useRef(false);
  // 시장동향 리포트 — 유튜브 채널처럼 URL 하나. 저장 wire 포맷만 'reportLinks' 배열(위 헬퍼 주석 참조).
  const [reportUrl, setReportUrl] = useState('');
  // 자료 등록 시 사용자 공지 발송 여부 — 관리자 페이지 학습자료 섹션 헤더의 '공지 ON/OFF' 토글.
  // 관리자 Drive app_settings.json에 영속. 기본 ON = 기존 동작.
  const [noticeFlags, setNoticeFlags] = useState<{ notebook: boolean }>(NOTICE_FLAGS_DEFAULT);
  // ⚠️ 이 세션에서 관리자가 app_settings를 이미 저장했는가. settings 로드 effect 2곳은 비동기라,
  //    로드가 끝나기 전에 저장하면 **늦게 도착한 로드가 방금 저장한 값을 저장 이전 값으로 되돌린다**
  //    (관리자 페이지 진입 직후 URL을 붙여넣고 바로 저장하면 재현). 저장 이후에는 로드 반영을 건너뛴다.
  const settingsWrittenRef = useRef(false);
  const [adminViewingAs, setAdminViewingAs] = useState<string | null>(null);
  // ── 분배금 링크 공유(관리자 → 분배금 사용자) ── 아래 '분배금 링크 공유' effect 두 개 참조.
  // STATE를 정상으로 불러온 계정 이메일(소문자) — 로드 전·실패·계정 전환 직후의 기본값(빈 7칸)을 배포하거나 병합하지 않는 게이트.
  const [divLinksBootFor, setDivLinksBootFor] = useState<string | null>(null);
  const [sharedDividendLinks, setSharedDividendLinks] = useState<any[] | null>(null);   // 설정 시트의 관리자 링크(세션 메모리)
  const [dividendLinksShareStatus, setDividendLinksShareStatus] = useState<'idle' | 'saving' | 'ok' | 'fail'>('idle');
  const [targetEditAuthorized, setTargetEditAuthorized] = useState(false);
  const adminTargetNotifTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 목표 비중 공지는 관리자 접속(impersonation) 세션당 1회만 — 발송 완료한 대상 이메일을 래치.
  const adminTargetNotifSentRef = useRef<string | null>(null);
  const [pendingAdminNotifs, setPendingAdminNotifs] = useState<AdminNotification[]>([]);
  const [seenAdminNotifIds, setSeenAdminNotifIds] = useState<string[]>([]);
  const seenAdminNotifIdsRef = useRef<string[]>([]);
  // 관리자 공지/벨 이력 클릭 → 학습자료/리포트 fileId 자료를 여는 sandbox 뷰어(App 단일 인스턴스). url 자료는 새 탭.
  const [materialViewerLink, setMaterialViewerLink] = useState<any>(null);
  const adminOwnDriveTokenRef = useRef<string>('');
  const adminViewingAsRef = useRef<string | null>(null);
  const adminTransitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const adminSessionWarningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const adminSessionExpireTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const adminSessionStartAtRef = useRef(0);
  const [adminSessionElapsed, setAdminSessionElapsed] = useState(0);
  const [adminSwitching, setAdminSwitching] = useState(false);
  const [userLastSeen, setUserLastSeen] = useState<Record<string, number>>({});
  const [userDriveStatus, setUserDriveStatus] = useState<Record<string, 'found' | 'not_found' | 'error' | 'checking'>>({});
  const {
    showPinChange, setShowPinChange,
    pinChangeSaving, setPinChangeSaving,
    pinCurrent, setPinCurrent,
    pinNew, setPinNew,
    pinConfirm, setPinConfirm,
    pinChangeError, setPinChangeError,
    openPinChange,
  } = usePinManager();

  const handleLoginApproved = (email: string, token: string, features: UserFeatures) => {
    setAdminViewingAs(null);
    adminViewingAsRef.current = null;
    setDivLinksBootFor(null);
    setSharedDividendLinks(null);
    adminTransitioningRef.current = false;
    // 새 접속 세션 시작 — 목표 비중 공지 1회 래치 해제(같은 사용자로 재접속하면 다시 1건 발송 가능)
    if (adminTargetNotifTimerRef.current) {
      clearTimeout(adminTargetNotifTimerRef.current);
      adminTargetNotifTimerRef.current = null;
    }
    adminTargetNotifSentRef.current = null;
    if (adminSessionWarningTimerRef.current) clearTimeout(adminSessionWarningTimerRef.current);
    if (adminSessionExpireTimerRef.current) clearTimeout(adminSessionExpireTimerRef.current);
    adminSessionStartAtRef.current = 0;
    setAdminSessionElapsed(0);
    setAuthUser({ email, token });
    setUserFeatures(features);
    driveTokenRef.current = token;
    // 관리자가 사용자로 접속: 사전 확보된 폴더 ID 주입 → Drive 로드 바로 시작
    if (adminViewUserCtx && email.toLowerCase() === adminViewUserCtx.userEmail.toLowerCase()) {
      driveFolderIdRef.current = adminViewUserCtx.userFolderId;
      setAdminViewUserCtx(null);
      setIsInitialLoading(true);
      setDriveLoadReady(true);
      // 관리자가 사용자 계정 보기 모드 진입 — 목표 비중 PIN 우회 및 변경 감시용 플래그
      setAdminViewingAs(email);
      adminViewingAsRef.current = email;
      return;
    }
    if (email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
      // ?adminPortal=1 새 탭은 선택 모달/관리자 페이지를 건너뛰고 바로 포털로 진입
      if (ADMIN_PORTAL_BOOT) {
        setShowAdminPortal(true);
      } else {
        setAdminPendingChoice(true);
      }
    } else {
      setIsInitialLoading(true);
      startIntroOnce();
      setDriveLoadReady(true);
    }
  };

  // 관리자 "접속": 새 탭에서 대상 사용자 대시보드를 연다 — 관리자 포털 탭은 이미 조회된 상태로 유지(재조회 방지).
  // 새 탭은 콜드부팅 시 ?adminView 파라미터를 감지해(AdminViewBootstrap) 관리자 무음 재인증 → 해당 사용자 Drive 로드.
  // 클릭 제스처 직후 동기 window.open 이라야 팝업 차단 안 됨. noopener: 새 탭이 window.opener(포털 탭)에
  // 접근 못 하도록 격리(보안) — 새 탭은 토큰을 GIS로 독립 재발급하므로 opener가 불필요.
  const handleAdminViewUser = (targetEmail: string) => {
    const url = `${window.location.origin}/?adminView=${encodeURIComponent(targetEmail)}`;
    window.open(url, '_blank', 'noopener');
  };

  // 새 탭(impersonation) 종료 — 탭을 닫고, close가 막히면 파라미터 없는 깨끗한 루트로 이동.
  const closeAdminViewTab = () => {
    window.close();
    setTimeout(() => { try { window.location.replace(window.location.origin + '/'); } catch {} }, 150);
  };


  // 사용자 전환 / 로그아웃 시 목표 비중 편집 권한 초기화 (세션 1회 PIN 정책 유지)
  useEffect(() => {
    setTargetEditAuthorized(false);
    if (adminTargetNotifTimerRef.current) {
      clearTimeout(adminTargetNotifTimerRef.current);
      adminTargetNotifTimerRef.current = null;
    }
    // 대상 사용자가 바뀌면 목표 비중 공지 1회 래치도 해제 — 새 사용자에게는 다시 1건 발송돼야 함
    adminTargetNotifSentRef.current = null;
  }, [authUser?.email]);

  const handleRefreshUserSessions = async (emails: string[]) => {
    const token = driveTokenRef.current;
    if (!token) return;
    setUserDriveStatus(prev => {
      const next = { ...prev };
      for (const e of emails) next[e] = 'checking';
      return next;
    });
    for (const email of emails) {
      try {
        const folderId = await findUserIndexFolder(token, email);
        if (!folderId) {
          setUserDriveStatus(prev => ({ ...prev, [email]: 'not_found' }));
          continue;
        }
        setUserDriveStatus(prev => ({ ...prev, [email]: 'found' }));
        const sessionData = await loadDriveFile(token, folderId, DRIVE_FILES.SESSION) as any;
        if (sessionData?.lastSeen) {
          setUserLastSeen(prev => ({ ...prev, [email]: sessionData.lastSeen }));
        }
        // 관리자 접속 허용/차단 배지(AdminPage) 복원 — 새 탭 접속 흐름에선 호스트 탭이 STATE를 읽지
        // 않으므로(window.open만 수행) 세션 새로고침 시 STATE의 adminAccessAllowed로 배지를 채운다.
        try {
          const stateData = await loadDriveFile(token, folderId, DRIVE_FILES.STATE) as any;
          setUserAccessStatus(prev => ({ ...prev, [email]: !stateData || stateData.adminAccessAllowed !== false }));
        } catch {}
      } catch (e: any) {
        const msg = String(e?.message || '');
        const isApiError = msg.includes('TOKEN_EXPIRED') || msg.includes('PERMISSION_DENIED') || msg.includes('DRIVE_ERROR');
        setUserDriveStatus(prev => ({ ...prev, [email]: isApiError ? 'error' : 'not_found' }));
      }
    }
  };

  // ── 관리자 '계정 이전' (CLAUDE.md '관리자 계정 이전' 절) ──
  // ⚠️ 로그인 토큰(driveTokenRef — drive.file 스코프)이 아니라 **전체 drive 스코프**의 별도 토큰을 쓴다.
  //    findUserIndexFolder의 '소유자 기준 검색'과 타 사용자 파일 읽기·갱신이 그 스코프를 요구한다
  //    (AdminPortal·AdminViewBootstrap과 같은 경로). 토큰은 메모리 ref에만 둔다(URL·storage 금지).
  const migTokenClientRef = useRef(null);
  const migTokenRef = useRef('');
  const migPendingResolveRef = useRef(null);
  const requestMigrationToken = (prompt: string): Promise<string | null> => new Promise((resolve) => {
    const oauth = (window as any).google?.accounts?.oauth2;
    if (!oauth) { resolve(null); return; }
    if (!migTokenClientRef.current) {
      migTokenClientRef.current = oauth.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: 'https://www.googleapis.com/auth/drive',
        hint: ADMIN_EMAIL,
        callback: (resp: any) => {
          const r = migPendingResolveRef.current; migPendingResolveRef.current = null;
          if (r) r(resp?.error ? null : (resp?.access_token || null));
        },
        error_callback: () => {
          const r = migPendingResolveRef.current; migPendingResolveRef.current = null;
          if (r) r(null);
        },
      });
    }
    migPendingResolveRef.current = resolve;
    migTokenClientRef.current.requestAccessToken({ prompt });
  });
  // ⚠️ 토큰 소유자가 관리자인지 OAuth 신원으로 검증한다 — hint는 힌트일 뿐 다른 계정을 고를 수 있다
  //    (AdminViewBootstrap과 동일). 실패는 던진다(호출부가 화면에 사유를 띄운다).
  const ensureMigrationToken = async (): Promise<string> => {
    if (migTokenRef.current) return migTokenRef.current;
    let t = await requestMigrationToken('');
    if (!t) t = await requestMigrationToken('select_account');
    if (!t) throw new Error('관리자 Drive 인증에 실패했습니다. 팝업 차단을 확인하고 다시 시도하세요.');
    const who = await fetchUserEmail(t);
    if ((who || '').toLowerCase() !== ADMIN_EMAIL.toLowerCase()) throw new Error('관리자 계정이 아닌 Google 계정으로 인증됐습니다. 관리자 계정을 선택하세요.');
    migTokenRef.current = t;
    return t;
  };
  // 401이면 토큰을 버리고 한 번만 다시 받는다(폴더 검색은 'TOKEN_EXPIRED', 파일 I/O는 '401'을 던진다).
  const withMigrationToken = async (fn) => {
    try {
      return await fn(await ensureMigrationToken());
    } catch (e: any) {
      const msg = String(e?.message || e);
      if (!migTokenRef.current || !(msg.includes('TOKEN_EXPIRED') || msg.includes('401'))) throw e;
      migTokenRef.current = '';
      return await fn(await ensureMigrationToken());
    }
  };
  const migrationFileFlags = async (token, folderId) => {
    const flags = {};
    for (const f of MIGRATION_FILES) flags[f.key] = folderId ? await driveFileExists(token, folderId, f.name) : false;
    return flags;
  };
  // 미리보기 — 읽기만 한다. 실패도 던지지 않고 '막힘 사유'로 돌려준다(AdminPage는 토스트가 없다).
  const handleMigrationPreview = async (srcUser, dstUser) => {
    const srcEmail = String(srcUser?.email || '').trim();
    const dstEmail = String(dstUser?.email || '').trim();
    try {
      return await withMigrationToken(async (token) => {
        const srcFolder = srcEmail ? await findUserIndexFolder(token, srcEmail) : null;
        const dstFolder = dstEmail ? await findUserIndexFolder(token, dstEmail) : null;
        const srcState = srcFolder ? await loadDriveFile(token, srcFolder, DRIVE_FILES.STATE) : null;
        const dstState = dstFolder ? await loadDriveFile(token, dstFolder, DRIVE_FILES.STATE) : null;
        const [srcHas, dstHas] = await Promise.all([migrationFileFlags(token, srcFolder), migrationFileFlags(token, dstFolder)]);
        let dstLastSeen = 0;
        if (dstFolder) {
          try { const s = await loadDriveFile(token, dstFolder, DRIVE_FILES.SESSION) as any; dstLastSeen = Number(s?.lastSeen) || 0; } catch {}
        }
        return buildMigrationPreview({
          srcEmail, dstEmail, adminEmail: ADMIN_EMAIL,
          srcFolderFound: !!srcFolder, dstFolderFound: !!dstFolder,
          srcState, dstHasState: !!dstHas.STATE, dstState, srcHas, dstHas,
          srcUser, dstUser, dstLastSeen, now: Date.now(),
        });
      });
    } catch (e: any) {
      return migrationErrorPreview(srcEmail, dstEmail, `조회 실패: ${String(e?.message || e)}`);
    }
  };
  // 적용 — 화면의 미리보기는 낡았을 수 있으므로 **그 자리에서 다시 계산한 미리보기**가 ok일 때만 돈다.
  // ⚠️ 대상 폴더에는 updateDriveFileIfExists만 쓴다(새 파일 생성 금지 — driveStorage 주석).
  //    saveDriveFile은 **관리자 폴더의 백업**에만 쓴다. STATE가 첫 항목이고 실패하면 나머지를 중단한다.
  // ⚠️ 원본 폴더에는 아무것도 쓰지 않는다.
  const handleMigrationApply = async (srcUser, dstUser) => {
    const steps = [];
    const push = (label, status, detail?) => { steps.push(detail ? { label, status, detail } : { label, status }); };
    try {
      await ensureMigrationToken();
      const preview = await handleMigrationPreview(srcUser, dstUser);
      if (!preview.ok) return { ok: false, steps, error: preview.blockers.join(' / ') };
      const token = migTokenRef.current;
      if (!token) return { ok: false, steps, error: '관리자 Drive 인증이 풀렸습니다. 다시 시도하세요.' };
      const srcEmail = preview.source.email;
      const dstEmail = preview.target.email;
      const srcFolder = await findUserIndexFolder(token, srcEmail);
      const dstFolder = await findUserIndexFolder(token, dstEmail);
      if (!srcFolder || !dstFolder) return { ok: false, steps, error: 'Drive 폴더를 다시 찾지 못했습니다.' };
      const now = Date.now();
      const srcState = await loadDriveFile(token, srcFolder, DRIVE_FILES.STATE) as any;
      if (!srcState?.portfolios?.length) return { ok: false, steps, error: '원본 STATE를 읽지 못했습니다.' };
      // 1) 덮어쓰기 직전 대상 STATE 백업 → 관리자 폴더(관리자 소유라 소유권 문제가 없다). undo가 없는 이 기능의 유일한 복구 지점.
      const dstState = await loadDriveFile(token, dstFolder, DRIVE_FILES.STATE);
      const adminFolder = await getOrCreateAdminFolder(token);
      const backupName = migrationBackupName(dstEmail, now);
      await saveDriveFile(token, adminFolder, backupName, { kind: 'migration_backup', from: srcEmail, to: dstEmail, at: now, state: dstState });
      push(`대상 STATE 백업 (Index_Data_Admin/${backupName})`, 'ok');
      // 2) 파일 갱신 — MIGRATION_FILES 순서(STATE 첫 항목)
      for (const f of preview.files) {
        const label = `${f.label} (${f.name})`;
        if (f.action !== 'update') { push(label, 'skip', f.action === 'skip-target-missing' ? '대상에 파일 없음' : '원본에 파일 없음'); continue; }
        try {
          const data = f.key === 'STATE' ? prepareMigratedState(srcState, now, migrationSyncMark(now.toString(36) + Math.random().toString(36).slice(2, 8), now, dstState)) : await loadDriveFile(token, srcFolder, f.name);
          if (data == null) { push(label, 'skip', '원본 파일이 비어 있음'); continue; }
          const updated = await updateDriveFileIfExists(token, dstFolder, f.name, data);
          if (!updated) {
            push(label, f.key === 'STATE' ? 'fail' : 'skip', '대상 파일이 사라짐');
            if (f.key === 'STATE') return { ok: false, steps, backupName, error: '대상 STATE 파일이 사라져 중단했습니다.' };
            continue;
          }
          push(label, 'ok');
        } catch (e: any) {
          push(label, 'fail', String(e?.message || e));
          if (f.key === 'STATE') return { ok: false, steps, backupName, error: 'STATE 갱신에 실패해 나머지를 중단했습니다.' };
        }
      }
      // 3) version 파일 — 있을 때만 갱신(대상 앱의 폴링이 이 값으로 재적용한다). 없으면 다음 접속에서 STATE를 직접 읽는다.
      try {
        const v = await updateDriveFileIfExists(token, dstFolder, DRIVE_FILES.VERSION, { portfolioUpdatedAt: now });
        push('version 파일 갱신', v ? 'ok' : 'skip', v ? undefined : '대상에 version 파일 없음');
      } catch (e: any) { push('version 파일 갱신', 'fail', String(e?.message || e)); }
      // 4) 시트 기능 플래그 복사(차이 나는 것만) — AdminPage handleToggleFeature와 같은 Apps Script 경로
      for (const d of preview.features) {
        const label = `기능 ${d.feature} → ${d.value ? 'ON' : 'OFF'}`;
        try {
          const data = await callScript('setUserFeature', { email: dstEmail, feature: d.feature, value: d.value });
          push(label, data?.success ? 'ok' : 'fail', data?.success ? undefined : (data?.error || '시트 기록 실패'));
        } catch { push(label, 'fail', '네트워크 오류'); }
      }
      return { ok: !steps.some(s => s.status === 'fail'), steps, backupName };
    } catch (e: any) {
      return { ok: false, steps, error: String(e?.message || e) };
    }
  };

  const [historyLimit, setHistoryLimit] = useState(UI_CONFIG.DEFAULTS.HISTORY_LIMIT);
  const [comparisonMode, setComparisonMode] = useState('latestOverPast');
  const [isLinkSettingsOpen, setIsLinkSettingsOpen] = useState(false);
  const [isPasteModalOpen, setIsPasteModalOpen] = useState(false);
  // 📷 사진으로 보유 맞추기 — 연 순간의 계좌 id(열린 동안 다른 계좌로 바꿔도 그 계좌에만 쓴다). null = 닫힘
  const [holdPhotoPid, setHoldPhotoPid] = useState(null);
  // 휴대폰 화면 위 카메라로 고른 사진 — 창이 열리자마자 프로그램 읽기를 시작하고 비운다(사진은 메모리에만)
  const [holdPhotoFiles, setHoldPhotoFiles] = useState(null);
  // '*' = 휴대폰 첫 화면 카메라·공유 캡처 — 계좌를 먼저 정하지 않고 창이 사진 속 계좌번호로 정한다(onPickAccount)
  const hpPid = holdPhotoPid && holdPhotoPid !== '*' ? holdPhotoPid : null;
  // 안드로이드 「공유」로 받은 캡처(src/shareTarget.ts) — 휴대폰 화면이 계좌를 묻고 넘겨받으면 비운다
  const [sharedPhotos, setSharedPhotos] = useState(null);
  const sharedTakenRef = useRef(false);
  const [tradePhotoPid, setTradePhotoPid] = useState(null);
  // 휴대폰 화면(화면 폭과 상관없이 기본 · 'PC 화면으로 보기'를 고른 탭만 PC) — PC 본문은 그대로 두고 그 위에 덮는다(규칙 src/mobileView.ts·components/MobileView.tsx).
  const mobile = useMobileView();
  const [showCalendarModal, setShowCalendarModal] = useState(false);
  const [mobileCalOpen, setMobileCalOpen] = useState(false);   // 휴대폰 「투자달력」 화면(MobileCalendar) — 열려 있을 때만 수량변경 종가 맵을 만든다
  // 종목 계좌 간 이관 — 대상 항목 id(모달 열림 여부 겸용)
  const [transferItemId, setTransferItemId] = useState(null);
  const [showCashTransfer, setShowCashTransfer] = useState(false);
  const [calendarMemos, setCalendarMemos] = useState<Record<string, any[]>>({});
  const [showWatchlist, setShowWatchlist] = useState(false);
  // 휴대폰 관심종목에서 누른 종목(시안 A — 사용자 확정 2026-12-16) → MobileView가 보유종목 차트와 같은 MobileStockChart로 띄운다 · 관심종목을 닫으면 같이 닫힘
  const [watchChart, setWatchChart] = useState(null);
  useEffect(() => { if (!(showWatchlist && mobile.active)) setWatchChart(null); }, [showWatchlist, mobile.active]);
  const [watchlistGroups, setWatchlistGroups] = useState<any[]>([]);
  // 관심종목 보기 상태(조회 기간 · 직접 선택 시작/종료일 · 등락율 정렬) — 사용자가 마지막으로 고른 상태.
  // chartPrefs.watchlistView로 Drive 저장(영속화 5지점 — state 리터럴·chartPrefsUpdatedAt deps·
  // STATE 저장 deps·applyStateData·applyBackupData). 별도 창도 이 값을 받고 바꾼다(watchlist:view).
  // ⚠️ 같은 값이면 같은 참조를 유지한다 — 새 객체면 chartPrefsUpdatedAt이 올라 헛된 Drive 저장이 나간다.
  const [watchlistView, setWatchlistViewRaw] = useState(() => normalizeWatchView(DEFAULT_WATCH_VIEW));
  const setWatchlistView = useCallback((v) => {
    const next = normalizeWatchView(v);
    setWatchlistViewRaw(prev => (sameWatchView(prev, next) ? prev : next));
  }, []);
  // 관심종목 팝업 크기 `{ w, h }`(null = 기본 크기) — 모서리를 끌어 바꾼 마지막 크기.
  // chartPrefs.watchlistSize로 Drive 저장(watchlistView와 같은 5지점). 인앱 팝업 전용(별도 창은 브라우저가 정한다).
  // ⚠️ 같은 값이면 같은 참조 — 새 객체면 헛된 Drive 저장이 나간다.
  const [watchlistSize, setWatchlistSizeRaw] = useState(null);
  const setWatchlistSize = useCallback((v) => {
    const next = normalizeWatchSize(v);
    setWatchlistSizeRaw(prev => (sameWatchSize(prev, next) ? prev : next));
  }, []);
  const [showFlowBoard, setShowFlowBoard] = useState(false);
  const [flowMaps, setFlowMaps] = useState<any[]>([]);
  // ── 백테스트 ──
  // 시나리오는 flowMaps·calendarMemos와 동급의 **앱 레벨 개인 데이터**다(계좌 객체 안에 넣지 말 것 —
  // patchActive가 portfolios 참조를 바꿔 11개 파생 파이프라인이 매 제스처 재실행된다).
  const [showBacktestPage, setShowBacktestPage] = useState(false);
  const [backtestScenarios, setBacktestScenarios] = useState<any[]>([]);
  // ── 가계부 ──
  // 장부도 flowMaps·backtestScenarios와 동급의 **앱 레벨 개인 데이터**다(계좌 객체 안에 넣지 말 것).
  // ⚠️ 포트폴리오와 개념적 의존이 0이므로 '계좌가 하나도 없는 사용자'가 정상 경로다 —
  //    저장 effect의 조기 반환에 그 예외가 있다(없으면 그 사용자의 가계부가 새로고침마다 사라진다).
  const [showLedgerPage, setShowLedgerPage] = useState(false);
  const [ledgerBooks, setLedgerBooks] = useState<any[]>([]);
  // ⚠️ 스냅샷은 `ledgerBooks` **안이 아니라 그 옆**에 산다 — 장부가 통째로 덮이는
  //    사고에서 안전망까지 같이 죽으면 안 된다(2026-08-29 실측 유실이 그 경우다).
  const [ledgerSnapshots, setLedgerSnapshots] = useState<any[]>([]);
  // 가계부 접근 권한 — flowAccess/backtestAccess와 완전히 같은 근거.
  // ⚠️ **여기(위쪽)에 선언한다.** 아래쪽 isAdminUser는 authUser null 가드(early return) 뒤라
  //    별도 창 브릿지 effect에서 참조할 수 없다 — 그래서 관리자 판정을 옵셔널 체이닝으로 직접 한다.
  //    선언은 **한 곳뿐**이어야 인앱 prop과 브릿지 payload의 게이팅이 갈리지 않는다.
  // ⚠️ effectiveUserFeatures(feature1/2/3만 강제하는 별개 경로)에 얹지 말 것 —
  //    그러면 관리자 본인이 영구 접근 불가가 된다.
  const ledgerAccess = ((authUser?.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase()) || !!userFeatures.ledgerEnabled;
  // 금리 모니터링 접근 권한(N열 rateEnabled, 2026-10) — ledgerAccess와 같은 근거·같은 자리(브릿지 effect에서 참조).
  const rateAccess = ((authUser?.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase()) || !!userFeatures.rateEnabled;
  // AI 검색 접근 권한(O열 aiSearchEnabled, 사용자 요청 2026-11-28 "관리자만 · 다른 사용자는 관리자 페이지에서 허용/미허용 · 미허용이면 단추 숨김").
  // rateAccess와 같은 근거·같은 자리. ⚠️ 기본 false = fail-closed — 단추·인앱 창·별도 창 다리(ais:) 셋 다 이 값 하나로 막는다.
  const aiSearchAccess = ((authUser?.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase()) || !!userFeatures.aiSearchEnabled;
  const aiSearchAccessRef = useRef(false);
  aiSearchAccessRef.current = aiSearchAccess;
  const rateIsAdmin = (authUser?.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase();
  // 새 디자인(인디고 나이트) 시범 — 관리자 계정만. 규칙·저장·되돌리기(?ui=classic)는 src/uiTheme.ts 한 곳.
  const [uiThemePref, setUiThemePref] = useState(() => {
    try { return initialUiThemePref(window.localStorage, window.location.search); } catch { return false; }
  });
  const newUiOn = resolveUiTheme(isUiThemeEligible(authUser?.email, ADMIN_EMAIL), uiThemePref, '');
  useEffect(() => { applyUiThemeToDocument(document, newUiOn); }, [newUiOn]);
  const toggleNewUi = useCallback(() => {
    setUiThemePref(prev => {
      const next = !prev;
      try { writeUiThemePref(window.localStorage, next); } catch {}
      return next;
    });
  }, []);
  // ⚠️ 백테스트용으로 조회한 종가는 **여기에만** 담는다. stockHistoryMap에 병합하면
  //    buildCloseEvalSeries(보유 평가액 재계산)·useAutoConfirmHistory 데이터완비 가드의 권위
  //    소스가 오염돼 보유+백테스트 중복 코드의 과거 평가액이 영구히 틀어진다(WatchlistPopup 불변식).
  const [btFetched, setBtFetched] = useState<Record<string, Record<string, number>>>({});
  // 백테스트용으로 조회한 종목명·분배 이력. 종가(btFetched)와 같은 이유로 **계좌 데이터에 병합
  // 금지** — 보유하지도 않은 종목이 계좌의 dividendHistory에 섞이면 분배금 현황 표에 유령 행으로
  // 새어 나온다. 파생값이라 Drive에 저장하지도 않는다(다음 세션에 다시 조회).
  const [btFetchedNames, setBtFetchedNames] = useState<Record<string, string>>({});
  const [btFetchedDivs, setBtFetchedDivs] = useState<Record<string, Record<string, number>>>({});
  // 별도 창 전송 게이팅용 단조 증가 카운터 — 이름/분배금은 '코드 수'가 그대로여도 내용만 바뀔 수
  // 있어(강제 재조회) 개수 기반 지문으로는 갱신을 놓친다.
  const [btMetaSeq, setBtMetaSeq] = useState(0);
  const [btFetching, setBtFetching] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 1 });
  const [rebalanceSortConfigMap, setRebalanceSortConfigMap] = useState<Record<string, { key: string | null, direction: number }>>({});
  // 리밸런싱 '추가' 수량 · '추가 가능' 연동 — **계좌별 맵**, chartPrefs로 Drive 영속.
  // ⚠️ 과거엔 수량이 App state(계좌 전환용 ref 보존뿐), 연동이 RebalancingPanel 로컬 state라
  //    앱을 닫았다 열면 둘 다 사라졌다 — 관리자가 사용자 계좌에 조정해 둔 '추가'가 유실(2026-09).
  //    rebalanceSortConfigMap과 같은 구조라 계좌 전환에 별도 저장·복원 코드가 필요 없다.
  const [rebalExtraQtyMap, setRebalExtraQtyMap] = useState<Record<string, Record<string, number>>>({});
  const [rebalMaxAddLinkMap, setRebalMaxAddLinkMap] = useState<Record<string, Record<string, true>>>({});

  const { notify, notificationLog, setNotificationLog, clearNotificationLog, unreadCount, markAsRead, confirmState, confirm, resolveConfirm } = useToast();
  const { isMarketOpen, holidays: marketHolidays, loaded: calendarLoaded } = useMarketCalendar();

  // 글로벌(overseas/crypto/현금성): 07:30 이전 전날 날짜로 기록 / 이후 오늘 날짜로 기록
  // KR(국내시장 계좌): 09:00(개장)~21:00 오늘 날짜로 기록 / 그 외 null(21:00 당일 확정·동결)
  const [effectiveDateKey, setEffectiveDateKey] = useState(() => getEffectiveDate());
  const [krEffectiveDateKey, setKrEffectiveDateKey] = useState(() => getEffectiveDateKR());
  useEffect(() => {
    let timer;
    const arm = () => {
      timer = setTimeout(() => {
        setEffectiveDateKey(getEffectiveDate());
        setKrEffectiveDateKey(getEffectiveDateKR());
        arm(); // 07:30 → 09:00 → 21:00 매 경계 재무장 — 자정 통과·장시간 켜둔 앱 커버
      }, getMsUntilNextBoundary());
    };
    arm();
    return () => clearTimeout(timer);
  }, []);

  const [userAccessStatus, setUserAccessStatus] = useState<Record<string, boolean>>({});

  const portfolioRef = useRef([]);
  const portfoliosRef = useRef([]);
  const marketIndicatorsRef = useRef({});
  const activePortfolioAccountTypeRef = useRef('portfolio'); // 클로저 문제 해결용
  const activePortfolioIdRef = useRef<string | null>(null);
  const stockHistoryMapRef = useRef<Record<string, Record<string, number>>>({}); // 클로저 문제 해결용
  const didSwitchPortfolioRef = useRef(false); // 탭 전환 시 최초 마운트 skip용
  const autoFundHistoryRef = useRef<string | null>(null); // 자동 기록한 마지막 navDate (포트폴리오별 추적)
  const saveStateRef = useRef<Record<string, any>>({}); // 항상 최신 state 스냅샷 유지
  // applyStateData/applyStockData/applyBackupData 콜백 ref (useDriveSync → useMarketData 순환 의존 해소)
  const applyStateDataRef = useRef<Function | null>(null);
  const applyStockDataRef = useRef<Function | null>(null);
  const applyBackupDataRef = useRef<Function | null>(null);
  const refreshPricesRef = useRef<Function | null>(null);
  // 계좌별 차트 상태 독립 관리
  const currentChartStateRef = useRef<any>({ showKospi: true, showSp500: false, showNasdaq: false, showIndicatorsInChart: { us10y: false, kr10y: false, goldIntl: false, goldKr: false, usdkrw: false, dxy: false, fedRate: false, vix: false, btc: false, eth: false }, goldIndicators: { goldIntl: true, goldKr: true, usdkrw: false, dxy: false }, goldIndicatorColors: { goldIntl: '#ffd60a', goldKr: '#ff9f0a', usdkrw: '#0a84ff', dxy: '#5ac8fa' }, compStocks: [], chartPeriod: '3m', dateRange: { start: '', end: '' }, appliedRange: { start: '', end: '' }, showTotalEval: true, showReturnRate: true, histPeriod: 'day' });
  const accountChartStatesRef = useRef<Record<string, any>>({});
  const intDashCompStocksRef = useRef<any[]>(defaultCompStocks);
  // ── 리밸런싱 목표비중 → 메모 달력 자동 기록 ──
  // calendarMemos state의 최신 미러(같은 tick 연속 커밋 합성 + 저장 핸들러의 동기 조회용)
  const calendarMemosRef = useRef<Record<string, any[]>>({});
  // 목표 관련 변경이 있었던 계좌(portfolioId → true). 리밸런싱 패널은 섹션 접기로 언마운트될 수
  // 있으므로 패널 state가 아니라 App 레벨 ref에 둔다.
  const rebalTargetDirtyRef = useRef<Record<string, true>>({});
  // 매 렌더 최신 build 클로저 유지 — blur→click 사이 리렌더 여부와 무관하게 최신 데이터를 읽는다
  const rebalCommitRef = useRef<any>(null);
  // 종료 경로(pagehide/visibilitychange-hidden/비활동 로그아웃)에서 useDriveSync가 동기 호출
  const rebalExitCommitRef = useRef<(() => any) | null>(null);
  // ── 자금 흐름도(flowMaps) ──
  // ⚠️ 여기에 `flowMapsRef` 같은 App 레벨 미러를 두지 말 것. 종료 커밋의 값 소스는 **FlowBoard의
  //    localRef**(flowFlushRef 경유)이지 App state가 아니다. App 미러를 두면 로드 경로
  //    (applyStateData/applyBackupData)와 동기화할 의무만 생기고, 실제로 읽히지 않아 "stale-write를
  //    막는다"는 잘못된 안전감만 준다(calendarMemosRef는 커밋이 App에서 일어나므로 사정이 다르다).
  // FlowBoard가 마운트 시 등록하고 **언마운트 시 null로 되돌린다**(ErrorBoundary fallback·게이팅 OFF 포함).
  const flowExitCommitRef = useRef<(() => any) | null>(null);
  // 종료 커밋 합성 슬롯 — useDriveSync의 beforeExitSnapshotRef는 단 하나뿐이라 리밸/흐름도를 여기서 합친다.
  const exitCommitRef = useRef<(() => any) | null>(null);
  // 여러 기기 동시 사용 — useDriveSync가 부른다: prepare(합치기 전 미승격 편집 올리기) · apply(받은 내용을 화면에)
  const syncHostRef = useRef<any>(null);
  // 받은 내용을 넣을 때마다 올린다 — 저장 효과가 한 번 더 돌아 저장 묶음에 넣은 내용이 실린다(의존 목록에 없는 칸 포함)
  const [syncTick, setSyncTick] = useState(0);
  // 목표 날짜 변경 디바운스 타이머 — 소유 계좌(pid)를 함께 실어 늦은 발화를 폐기
  const rebalDateTimerRef = useRef<{ t: any; pid: string; date: string } | null>(null);
  const prevActivePortfolioIdRef = useRef<string | null>(null);
  // 직전 렌더의 통합 대시보드 표시 여부 — 계좌 전환 시 "대시보드에서 떠나는지" 판별용
  // (앱은 항상 대시보드로 부팅하므로 초기값 true). 배치 업데이트로 showIntegratedDashboard가
  // 이미 false가 된 시점에 [activePortfolioId] 이펙트가 실행되므로, 현재값 대신 이 ref로 직전 상태를 본다.
  const prevShowIntegratedDashboardRef = useRef<boolean>(true);
  const chartPrefsUpdatedAtRef = useRef<number>(0);

  // ── 통합 대시보드 ──
  const [showIntegratedDashboard, setShowIntegratedDashboard] = useState(true);
  const [intExpandedCat, setIntExpandedCat] = useState(null);
  const [simpleEditField, setSimpleEditField] = useState<{id: string, field: string, rawVal?: string} | null>(null);
  const [showNewAccountMenu, setShowNewAccountMenu] = useState(false);
  const [showUnlockPinModal, setShowUnlockPinModal] = useState(false);
  const [unlockPinDigits, setUnlockPinDigits] = useState(['', '', '', '']);
  const [unlockPinError, setUnlockPinError] = useState('');
  const [sectionCollapsedMap, setSectionCollapsedMap] = useState({});
  const [matongClosedIds, setMatongClosedIds] = useState({});
  const [intSec, setIntSec] = useState({ dividend: false, history: false, donut: false });
  // 통합 대시보드 분배금 표의 월 컬럼 숨김(탭별). 개별 계좌는 계좌별 hiddenDivMonths*에 저장하지만
  // compact 표는 여러 계좌 합산 뷰라 저장할 단일 계좌가 없어 앱 레벨 chartPrefs에 보관한다.
  const [intHiddenDivMonths, setIntHiddenDivMonths] = useState({ expected: [], actual: [] });

  // 평가액 추이 표의 기간 단위 — 'day' | 'week' | 'month' | 'year'.
  // 통합(intHistPeriod)과 개별 계좌(acctHistPeriod)를 분리한다: 두 표는 소스도 열 구성도 다르고,
  // 사용자가 통합은 월간으로, 특정 계좌는 일간으로 보는 조합이 자연스럽다.
  // ⚠️ 개별 계좌 값은 **계좌 공통**(사용자 확정)이다. 계좌별로 두려면 rebalanceSortConfigMap처럼
  //    chartPrefs 단일 맵으로 만들면 되지만(선례 있음), 현재는 스칼라 1개로 충분하다.
  const [intHistPeriod, setIntHistPeriod] = useState('day');
  const [acctHistPeriod, setAcctHistPeriod] = useState('day');

  // ── useHistoryChart 훅 ──
  const {
    chartPeriod, setChartPeriod,
    dateRange, setDateRange,
    appliedRange, setAppliedRange,
    isDragging, setIsDragging,
    refAreaLeft, setRefAreaLeft,
    refAreaRight, setRefAreaRight,
    selectionResult, setSelectionResult,
    anchorDate, setAnchorDate,
    showTotalEval, setShowTotalEval,
    showReturnRate, setShowReturnRate,
    isAvgPriceMode, setIsAvgPriceMode,
    showCalcVerify, setShowCalcVerify,
    hoverStore, setHoveredPoint,
    hoveredPortCatSlice, setHoveredPortCatSlice,
    hoveredPortStkSlice, setHoveredPortStkSlice,
    hoveredIntCatSlice, setHoveredIntCatSlice,
    hoveredIntHoldSlice, setHoveredIntHoldSlice,
    hoveredRebalCatSlice, setHoveredRebalCatSlice,
    hoveredCurCatSlice, setHoveredCurCatSlice,
    showKospi, setShowKospi,
    showSp500, setShowSp500,
    showNasdaq, setShowNasdaq,
    showIndicatorsInChart, setShowIndicatorsInChart,
    goldIndicators, setGoldIndicators,
    goldIndicatorColors, setGoldIndicatorColors,
    indicatorScales, setIndicatorScales,
    isScaleSettingOpen, setIsScaleSettingOpen,
    showMarketPanel, setShowMarketPanel,
    hideAmounts, setHideAmounts,
    intChartPeriod, setIntChartPeriod,
    intDateRange, setIntDateRange,
    intAppliedRange, setIntAppliedRange,
    intRefAreaLeft, setIntRefAreaLeft,
    intRefAreaRight, setIntRefAreaRight,
    intSelectionResult, setIntSelectionResult,
    intIsDragging, setIntIsDragging,
    intHoverStore, setIntHoveredPoint,
    intAnchorDate, setIntAnchorDate,
  } = useHistoryChart();
  const prevChartPeriodRef = useRef<string>(chartPeriod);
  const prevIntChartPeriodRef = useRef<string>(intChartPeriod);
  // 조회기간 자동 재계산 가드: chartPeriod 실제 변경 vs unifiedDates만 변경(계좌 전환·백그라운드 로드) 구분용
  const prevChartPeriodForRangeRef = useRef<string | null>(null);
  const prevIntChartPeriodForRangeRef = useRef<string | null>(null);

  // ── useDriveSync 훅 ──
  const {
    driveStatus, setDriveStatus,
    driveToken, setDriveToken,
    showBackupModal, setShowBackupModal,
    backupList, setBackupList,
    backupListLoading, setBackupListLoading,
    applyingBackupId, setApplyingBackupId,
    showInactivityWarning,
    resetActivity,
    handleInactivityContinue,
    handleInactivityLogout,
    driveTokenRef, driveFolderIdRef, tokenClientRef, pendingTokenResolveRef,
    isInitialLoad, driveSaveTimerRef, portfolioUpdatedAtRef, prevPortfolioStructureRef,
    lastDriveSavedPortfolioUpdatedAtRef, driveCheckInProgressRef, lastDriveCheckAtRef,
    goldKrAutoCrawledRef, stooqAutoCrawledRef, adminTransitioningRef, ownFolderIdRef, syncStatusRef, stockMetaRef, stockLoadFailedRef,
    ensureDriveFolder, loadFromDrive, loadStockFromDrive, saveAllToDrive, requestDriveToken,
    initTokenClient, adoptFreshToken, tokenIsStale, checkAndSyncFromDrive,
    handleDriveLoadOnly, handleOpenBackupModal, handleApplyBackup, handleImportStateFile,
    initSession, seedLastAutoBackupAt, lastAutoBackupAtRef, stateAppliedRef,
    syncApplyingRef, syncCloseSave, syncKeepView,
  } = useDriveSync({
    authUser,
    applyStateData: (...args) => applyStateDataRef.current?.(...args),
    applyStockData: (...args) => applyStockDataRef.current?.(...args),
    applyBackupData: (...args) => applyBackupDataRef.current?.(...args),
    accountChartStatesRef, saveStateRef, adminViewingAsRef, adminOwnDriveTokenRef, notify, confirm,
    // 종료 계열 저장(pagehide·visibilitychange hidden·비활동 로그아웃) 직전에 동기 호출 —
    // 브라우저 X·새로고침·로그아웃이 '앱 닫기'의 지배적 경로이고, 그 경로는 saveStateRef만 저장하므로
    // 여기서 커밋하지 않으면 목표비중 기록이 영영 생성되지 않는다(dirty ref는 메모리라 함께 소멸).
    beforeExitSnapshotRef: exitCommitRef,
    syncHostRef,
    onForceLogout: () => {
      // ⚠️ 카드 별도 창 정리를 **ADMIN_VIEW_EMAIL 가드보다 먼저** 한다 — impersonation 탭에서 연
      //    창에는 피조사 사용자의 데이터가 떠 있고, 그 탭이 닫히면 창은 opener 소멸로 읽기 전용이
      //    될 뿐 내용은 그대로 남는다(다중 계정 오염 방지 정책 위반).
      try { teardownCardWinsRef.current?.(); } catch {}
      // 새 탭 관리자 접속 중에는 reload가 ?adminView를 유지해 재부팅 루프가 되므로 탭을 닫는다.
      if (ADMIN_VIEW_EMAIL) { closeAdminViewTab(); return; }
      sessionStorage.removeItem(SESSION_KEY);
      window.location.reload();
    },
  });

  // 승인 스크립트 호출에 실을 토큰(appsScript.ts) — 로그인 토큰(이메일 확인 권한 포함)이고, 관리자 접속 탭에선 관리자 토큰이다.
  // 만료 시 재발급은 Drive와 같은 무음 클라이언트를 쓰되, 이미 진행 중인 재발급의 대기자를 덮지 않고 함께 기다린다
  // (pendingTokenResolveRef는 한 칸이라 덮으면 Drive 저장이 영영 끝나지 않는다).
  useEffect(() => {
    registerScriptAuth(() => driveTokenRef.current, () => new Promise<string | null>((resolve) => {
      const client = tokenClientRef.current;
      if (!client) { resolve(null); return; }
      const prev = pendingTokenResolveRef.current;
      pendingTokenResolveRef.current = (t) => { if (prev) prev(t); resolve(t); };
      if (!prev) client.requestAccessToken({ prompt: '' });
    }));
  }, []);

  // ── 사용자 활동 감지 → 비활동 타임아웃 리셋 ──
  useEffect(() => {
    if (!authUser) return;
    const handler = () => resetActivity();
    // ⚠️ **캡처 단계** 등록 — 버블로 두면 하위 컴포넌트의 stopPropagation(예: 흐름도 캔버스가
    //    계산기 전역 키 핸들러로 키가 새는 것을 막는 onKeyDownCapture)이 이 리스너까지 차단해
    //    "도형 배치·장문 메모 입력만 하는 세션"이 활동으로 집계되지 않는다(비활동 시간이 지나면 작업 중
    //    비활동 로그아웃 모달이 튀어나옴). 캡처면 React 트리보다 먼저 발화해 항상 집계된다.
    // ⚠️ pointerdown 추가 — 드래그 핸들러가 preventDefault를 하면 호환 mousedown이 억제된다.
    // 스크롤·휠·마우스 이동도 센다(ACTIVITY_EVENTS) — 화면을 읽기만 하는 사용이 '비활동'으로 잡혀 로그아웃되던 것.
    const opts = true;
    ACTIVITY_EVENTS.forEach(ev => document.addEventListener(ev, handler, opts));
    return () => ACTIVITY_EVENTS.forEach(ev => document.removeEventListener(ev, handler, opts));
  }, [authUser]);

  // 별도 창(금리·흐름도·관심종목·가계부 등)의 조작 신호 — main.tsx installActivityRelay가 보낸다. 같은 출처만.
  // ⚠️ 경고가 이미 떴으면 resetActivity로는 못 막는다(카드 창 card:activity와 같은 이유).
  // 앱 탭 토큰이 낡았으면 그 창에 '다음 클릭에서 받아 달라'고 답한다(클릭 권한은 창마다 따로 — sessionKeepAlive.ts).
  // 창이 넘긴 토큰은 **계정이 로그인 계정과 같을 때만** 쓴다 — 다른 계정 토큰이 들어오면 저장이 엉뚱한 Drive로 간다.
  useEffect(() => {
    if (!authUser) return;
    const me = authUser.email.toLowerCase();
    const onMsg = (e) => {
      if (e.origin !== window.location.origin) return;
      if (isActivityMessage(e.data)) {
        if (showInactivityWarning) handleInactivityContinue(); else resetActivity();
        if (tokenIsStale() && e.source) {
          try { e.source.postMessage({ type: TOKEN_WANTED_MSG, hint: authUser.email, clientId: GOOGLE_CLIENT_ID, scope: LOGIN_SCOPE }, window.location.origin); } catch {}
        }
        return;
      }
      const fresh = freshTokenOf(e.data);
      if (!fresh || adminViewingAsRef.current) return;
      fetchUserEmail(fresh).then((email) => {
        if (email && email.toLowerCase() === me && !adminViewingAsRef.current) adoptFreshToken(fresh);
      });
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [authUser, showInactivityWarning]);

  useEffect(() => {
    document.title = authUser ? `종합 자산 관리 - ${authUser.email}` : '종합 자산 관리';
  }, [authUser]);

  // 서버 경로(/api/…)에 실을 로그인 토큰(apiAuth.ts) — 별도 창도 이 탭에서 받아 간다. 관리자 접속 탭에선 관리자 토큰이다.
  // 만료 재발급은 Drive와 같은 무음 클라이언트를 쓰되, 진행 중인 재발급의 대기자를 덮지 않고 함께 기다린다
  // (pendingTokenResolveRef는 한 칸이라 덮으면 Drive 저장이 영영 끝나지 않는다).
  useEffect(() => {
    registerApiAuth(() => driveTokenRef.current, () => new Promise<string | null>((resolve) => {
      const client = tokenClientRef.current;
      if (!client) { resolve(null); return; }
      const prev = pendingTokenResolveRef.current;
      pendingTokenResolveRef.current = (t) => { if (prev) prev(t); resolve(t); };
      if (!prev) client.requestAccessToken({ prompt: '' });
    }));
  }, []);

  // ── useMarketData 훅 ──
  const {
    indicatorHistoryLoading, setIndicatorHistoryLoading,
    marketIndices, setMarketIndices,
    indicatorHistoryMap, setIndicatorHistoryMap,
    stockHistoryMap, setStockHistoryMap,
    compStocks, setCompStocks,
    stockListingDates, setStockListingDates,
    marketIndicators, setMarketIndicators,
    indicatorLoading, setIndicatorLoading,
    indicatorFetchStatus, setIndicatorFetchStatus,
    showIndicatorVerify, setShowIndicatorVerify,
    indexFetchStatus, setIndexFetchStatus,
    showIndexVerify, setShowIndexVerify,
    stockFetchStatus, setStockFetchStatus,
    autoFetchedCodes,
    fetchersMap,
    retryFailedIndicators,
    fetchIndicatorsViaProxy,
    STOOQ_SYMBOLS,
    INDICATOR_LABELS,
    fetchIndicatorHistory,
    fetchAllIndicatorHistory,
    handleIndicatorUpload,
    fetchMarketIndicators,
    fetchSingleIndexHistory,
  } = useMarketData({ driveStatus, driveTokenRef, ensureDriveFolder, appliedRange, notify, goldKrAutoCrawledRef, stooqAutoCrawledRef });

  // ── usePortfolioState 훅 ──
  const {
    title, setTitle,
    activePortfolio, patchActivePortfolio,
    portfolio, setPortfolio,
    principal, setPrincipal,
    avgExchangeRate, setAvgExchangeRate,
    depositHistory, setDepositHistory,
    depositHistory2, setDepositHistory2,
    history, setHistory,
    settings, setSettings,
    portfolios, setPortfolios,
    activePortfolioId, setActivePortfolioId,
    intHistory, setIntHistory,
    portfolioStartDate, setPortfolioStartDate,
    depositSortConfig, setDepositSortConfig,
    depositSortConfig2, setDepositSortConfig2,
    customLinks, setCustomLinks,
    overseasLinks, setOverseasLinks,
    dividendLinks, setDividendLinks,
    dividendLinksSeen, setDividendLinksSeen,
    lookupRows, setLookupRows,
    hiddenColumnsPortfolio, hiddenColumnsRebalancing,
    toggleHiddenColumnPortfolio, toggleHiddenColumnRebalancing,
    markedRebalRows, toggleMarkedRebalRow, resetAllMarkedRebalRows,
    markedPortfolioRows, toggleMarkedPortfolioRow, resetAllMarkedPortfolioRows,
    categoryViewTable, categoryViewSummary, setCategoryViewTable, setCategoryViewSummary,
    categoryViewRebal, setCategoryViewRebal,
    adminAccessAllowed, setAdminAccessAllowed,
    activePortfolioAccountType,
    buildPortfoliosState,
    addPortfolio,
    deletePortfolio,
    restorePortfolio,
    purgePortfolio,
    switchToPortfolio,
    addSimpleAccount,
    updateSimpleAccountField,
    addMatongAccount,
    updateMatongAccountField,
    updatePortfolioStartDate,
    updatePortfolioName,
    updatePortfolioColor,
    togglePortfolioTest,
    resetAllPortfolioColors,
    updateSettingsForType,
    updatePortfolioMemo,
    reorderPortfolios,
    handleUpdate,
    handleDeleteStock,
    transferStockToPortfolio,
    transferCashToPortfolio,
    handleAddStock,
    handleAddFund,
    handleAddSavings,
    updateSavingsField,
    addSavingsDeposit,
    removeSavingsDeposit,
    updateDividendHistory,
    updatePortfolioDividendHistory,
    updatePortfolioActualDividend,
    updatePortfolioActualDividendUsd,
    updatePortfolioActualDividendQty,
    updatePortfolioDividendTaxRate,
    updatePortfolioDividendSeparateTax,
    updatePortfolioDividendTaxAmount,
    updatePortfolioActualAfterTaxUsd,
    updatePortfolioActualAfterTaxKrw,
    addPortfolioExtraRow,
    updatePortfolioExtraRowCode,
    deletePortfolioExtraRow,
    updatePortfolioExtraRowMonth,
    deletePortfolioDividendData,
    deletePortfolioTaxData,
    updateTaxBaseEvents,
    updateTaxBasePurchases,
    updateTaxBaseSales,
    updateTaxBaseExPrice,
    updateTaxBaseAvgPrice,
    updateTaxBaseAvgAdj,
    toggleHiddenTaxMonth,
    toggleHiddenDividendMonth,
    updateInvestmentNotes,
    updateInvestmentNotesFor,
    // by-id 라이터(카드 별도 창) — patchActive 계열은 활성 계좌 전용이라 창이 쓸 수 없다.
    handleUpdateFor, applyItemPatchesFor, applyCardWriteFor, patchSettingsForTypeOf,
    toggleHiddenColumnPortfolioFor, toggleHiddenColumnRebalancingFor,
    toggleMarkedRebalRowFor, toggleMarkedPortfolioRowFor,
    resetAllMarkedRebalRowsFor, resetAllMarkedPortfolioRowsFor, setCategoryViewFor, inheritSharedCategoryFor,
  } = usePortfolioState({ marketIndicators, notify, confirm, setShowIntegratedDashboard });


  // ── 리밸런싱 정렬 (계좌별 독립) ──
  const rebalanceSortConfig = rebalanceSortConfigMap[activePortfolioId] ?? { key: null, direction: 1 };

  // ── 리밸런싱 '추가' 수량 · '추가 가능' 연동 (계좌별 독립, Drive 영속) ──
  // 소비자(usePortfolioData·RebalancingPanel·달력 스냅샷)는 종전과 같은 '활성 계좌 한 장' 모양을 받는다.
  const rebalExtraQty = rebalExtraQtyMap[activePortfolioId] || EMPTY_REBAL_ROW;
  const rebalMaxAddLink = rebalMaxAddLinkMap[activePortfolioId] || EMPTY_REBAL_ROW;
  // ⚠️ 함수형 updater를 그대로 지원해야 한다 — 패널의 연동 유지 effect가 `prev => …`로 부르고,
  //    바뀐 게 없으면 **같은 참조(prev)**를 돌려준다. 그때 맵도 그대로 반환해야 리렌더 루프가 없다.
  const setRebalExtraQty = useCallback((upd) => {
    if (!activePortfolioId) return;
    setRebalExtraQtyMap(m => updateRebalAcctMap(m, activePortfolioId, upd, EMPTY_REBAL_ROW));
  }, [activePortfolioId]);
  const setRebalMaxAddLink = useCallback((upd) => {
    if (!activePortfolioId) return;
    setRebalMaxAddLinkMap(m => updateRebalAcctMap(m, activePortfolioId, upd, EMPTY_REBAL_ROW));
  }, [activePortfolioId]);
  // 저장 트리거 지문 — 사용자 의도(수동 수량 + 연동 여부)만. 연동 행의 자동 갱신 수량은 빠진다.
  const rebalExtraKey = useMemo(
    () => rebalExtraIntentKey(rebalExtraQtyMap, rebalMaxAddLinkMap),
    [rebalExtraQtyMap, rebalMaxAddLinkMap],
  );

  // ── 섹션 접기/펼치기 (계좌별 독립) ──
  const _SEC_DEFAULT = { summary: false, stats: false, dividend: false, chart: false, rebalancing: false, donut: false };
  const sectionCollapsed = { ..._SEC_DEFAULT, ...(sectionCollapsedMap[activePortfolioId] || {}) };
  const toggleSection = (key) => setSectionCollapsedMap(prev => {
    const cur = prev[activePortfolioId] || {};
    return { ...prev, [activePortfolioId]: { ..._SEC_DEFAULT, ...cur, [key]: !(cur[key] ?? false) } };
  });

  // ── 통합 대시보드 분배금 표 월 숨김 토글 (탭별 독립) ──
  const toggleIntHiddenDivMonth = (tab, monthIndex) => setIntHiddenDivMonths(prev => {
    const key = tab === 'actual' ? 'actual' : 'expected';
    const cur = prev?.[key] ?? [];
    const next = cur.includes(monthIndex) ? cur.filter(m => m !== monthIndex) : [...cur, monthIndex];
    return { ...prev, [key]: next };
  });

  // ── Drive 데이터 적용 콜백 (loadFromDrive / handleApplyBackup 에서 호출) ──
  // STOCK 파일은 loadFromDrive가 STATE와 함께 로드해 applyStockData로 **먼저** 적용한다(STOCK-first) → 여기서는 처리하지 않음
  // opts.preserveView(폴링 재적용 — useDriveSync.checkAndSyncFromDrive): 현재 뷰·활성 계좌를 유지한다.
  //   다른 기기에서 계좌를 전환한 뒤 이 탭으로 돌아오면 과거엔 원격의 활성 계좌·통합 대시보드로 화면이 점프했다.
  //   ⚠️ 단 현재 활성 계좌가 새 배열에 없거나 삭제됐으면 종전 firstLive 폴백은 그대로 수행한다(동결 계좌 오염 불변식).
  //   부팅·수동 불러오기·백업 복원은 종전대로(opts 없음 = 저장된 활성 계좌로 복원).
  // Drive에서 읽은 계좌 목록을 화면 상태 모양으로 — 부팅 적용(applyStateData)과 다른 기기에서 받은 내용 넣기(applySyncState)가 같이 쓴다
  const normalizeLoadedPortfolios = (list) => list.map(p => ensurePortfolioVerificationFields({
    ...p,
    startDate: p.portfolioStartDate || p.startDate || '',
    portfolioStartDate: p.portfolioStartDate || p.startDate || '',
    history: dedupeHistoryByDate(p.history || []),
    depositHistory: (p.depositHistory || []).map(h => ({ ...h, memo: h.memo ?? '' })),
    depositHistory2: (p.depositHistory2 || []).map(h => ({ ...h, memo: h.memo ?? '' })),
  }));

  const applyStateData = (stateData, _stockData, marketData, opts?) => {
    const preserveView = !!opts?.preserveView;

    if (stateData.portfolios?.length > 0) {
      const normalizedPortfolios = normalizeLoadedPortfolios(stateData.portfolios);
      setPortfolios(normalizedPortfolios);
      const restoredId = stateData.activePortfolioId || stateData.portfolios[0].id;
      const restoredP = normalizedPortfolios.find(p => p.id === restoredId);
      const curActiveId = activePortfolioIdRef.current;
      const curActiveP = curActiveId ? normalizedPortfolios.find(p => p.id === curActiveId) : null;
      if (preserveView) {
        // 뷰 유지 — 활성 계좌·통합 대시보드 전환 3줄을 건너뛴다. 현재 활성 계좌가 사라졌거나 삭제됐을 때만 폴백.
        if (curActiveId && (!curActiveP || curActiveP.deletedAt)) {
          const firstLive = normalizedPortfolios.find(p => !p.deletedAt && p.accountType !== 'simple' && p.accountType !== 'matong');
          if (firstLive) setActivePortfolioId(firstLive.id);
          else { setActivePortfolioId(null); setShowIntegratedDashboard(true); }
        }
      } else if (restoredP?.deletedAt) {
        // ⚠️ 삭제된 계좌를 활성으로 복원하면 활성 기록 효과가 동결 계좌에 이력을 쓴다 → 라이브 계좌로 대체
        const firstLive = normalizedPortfolios.find(p => !p.deletedAt && p.accountType !== 'simple' && p.accountType !== 'matong');
        if (firstLive) setActivePortfolioId(firstLive.id);
        else { setActivePortfolioId(null); setShowIntegratedDashboard(true); }
      } else if (restoredP?.accountType === 'simple' || restoredP?.accountType === 'matong') {
        setShowIntegratedDashboard(true);
      } else {
        setActivePortfolioId(restoredId);
      }
    } else if (stateData.portfolio) {
      const newId = generateId();
      const migrated = {
        id: newId, name: stateData.title || 'DC',
        startDate: stateData.portfolioStartDate || stateData.history?.[0]?.date || '',
        portfolioStartDate: stateData.portfolioStartDate || '',
        portfolio: stateData.portfolio || [], principal: cleanNum(stateData.principal),
        history: dedupeHistoryByDate(stateData.history || []), depositHistory: stateData.depositHistory || [],
        depositHistory2: stateData.depositHistory2 || [],
        settings: stateData.settings || { mode: 'rebalance', amount: 1000000 },
      };
      setPortfolios([migrated]);
      setActivePortfolioId(newId);
    }
    setCustomLinks(stateData.customLinks || UI_CONFIG.DEFAULT_LINKS);
    if (stateData.overseasLinks) setOverseasLinks(stateData.overseasLinks);
    setDividendLinks(normalizeDividendLinks(stateData.dividendLinks));
    setDividendLinksSeen(Array.isArray(stateData.dividendLinksSeen) ? normalizeDividendLinks(stateData.dividendLinksSeen) : null);
    if (stateData.adminAccessAllowed !== undefined) setAdminAccessAllowed(stateData.adminAccessAllowed);
    if (stateData.chartPrefs) {
      if (stateData.chartPrefs.showKospi !== undefined) setShowKospi(stateData.chartPrefs.showKospi);
      if (stateData.chartPrefs.showSp500 !== undefined) setShowSp500(stateData.chartPrefs.showSp500);
      if (stateData.chartPrefs.showNasdaq !== undefined) setShowNasdaq(stateData.chartPrefs.showNasdaq);
      if (stateData.chartPrefs.showTotalEval !== undefined) setShowTotalEval(stateData.chartPrefs.showTotalEval);
      if (stateData.chartPrefs.showReturnRate !== undefined) setShowReturnRate(stateData.chartPrefs.showReturnRate);
      if (stateData.chartPrefs.accountChartStates) {
        accountChartStatesRef.current = stateData.chartPrefs.accountChartStates;
        // 앱 시작 시 활성 계좌의 차트 기간 복원
        // (계좌 전환 이펙트는 prevId===null 조건으로 최초 로드 시 실행 안 됨)
        // 뷰 유지 시에는 **현재** 활성 계좌의 저장값을 복원한다 — 원격 활성 계좌의 조회기간을 이 계좌에 씌우면 안 된다.
        const restoredActiveId = preserveView
          ? (activePortfolioIdRef.current || null)
          : (stateData.activePortfolioId || stateData.portfolios?.[0]?.id);
        const activeSaved = restoredActiveId ? stateData.chartPrefs.accountChartStates[restoredActiveId] : null;
        if (activeSaved?.chartPeriod) setChartPeriod(activeSaved.chartPeriod);
        if (activeSaved?.dateRange) setDateRange(activeSaved.dateRange);
        if (activeSaved?.appliedRange) setAppliedRange(activeSaved.appliedRange);
        // 평가자산·수익률도 계좌별 값이 앱 레벨 값을 이긴다(위 chartPrefs.showTotalEval/
        // showReturnRate 복원보다 **뒤에** 와야 한다 — 순서가 바뀌면 앱 레벨 값이 이긴다).
        // ⚠️ 여기서는 `?? true` 폴백을 쓰지 말 것 — 부팅 시점엔 계좌가 하나뿐이라 누수가 없고,
        //    필드가 없는 옛 저장본은 앱 레벨 값(직전에 쓰던 값)이 가장 자연스러운 복원이다.
        if (activeSaved?.showTotalEval !== undefined) setShowTotalEval(activeSaved.showTotalEval);
        if (activeSaved?.showReturnRate !== undefined) setShowReturnRate(activeSaved.showReturnRate);
      }
      if (stateData.chartPrefs.showMarketPanel !== undefined) setShowMarketPanel(stateData.chartPrefs.showMarketPanel);
      if (stateData.chartPrefs.hideAmounts !== undefined) setHideAmounts(stateData.chartPrefs.hideAmounts);
      if (stateData.chartPrefs.showIndicatorsInChart) setShowIndicatorsInChart(stateData.chartPrefs.showIndicatorsInChart);
      if (stateData.chartPrefs.goldIndicators) setGoldIndicators(stateData.chartPrefs.goldIndicators);
      if (stateData.chartPrefs.goldIndicatorColors) setGoldIndicatorColors(stateData.chartPrefs.goldIndicatorColors);
      if (stateData.chartPrefs.indicatorScales) setIndicatorScales(stateData.chartPrefs.indicatorScales);
      if (stateData.chartPrefs.sectionCollapsedMap) {
        const _secMap = unhideCardsOnce(stateData.chartPrefs.sectionCollapsedMap);
        setSectionCollapsedMap(_secMap);
        // 마이그레이션이 실제로 값을 바꿨으면 그 세션에 반드시 저장돼야 한다 — 로드 시점엔
        // 구조 지문 effect(첫 실행 스킵)도 chartPrefs effect(isInitialLoad 가드)도 저장을
        // 예약하지 않아, 플래그가 Drive에 안 남으면 다음 로드에서 접힘이 또 풀린다.
        if (_secMap !== stateData.chartPrefs.sectionCollapsedMap) chartPrefsUpdatedAtRef.current = Date.now();
      }
      if (stateData.chartPrefs.intSec) setIntSec(stateData.chartPrefs.intSec);
      if (stateData.chartPrefs.intChartPeriod) setIntChartPeriod(stateData.chartPrefs.intChartPeriod);
      if (stateData.chartPrefs.intDateRange) setIntDateRange(stateData.chartPrefs.intDateRange);
      if (stateData.chartPrefs.intAppliedRange) setIntAppliedRange(stateData.chartPrefs.intAppliedRange);
      if (stateData.chartPrefs.intHiddenDivMonths) setIntHiddenDivMonths(normalizeHiddenDivMonths(stateData.chartPrefs.intHiddenDivMonths));
      // ⚠️ 손상값 방어 필수 — 소비자(compressPeriodRows)가 화이트리스트라 안전하지만, state에
      //    'weke' 같은 값이 들어가면 세그먼트 버튼 어느 것도 눌린 것으로 보이지 않는다.
      if (stateData.chartPrefs.intHistPeriod !== undefined) setIntHistPeriod(normalizeHistPeriod(stateData.chartPrefs.intHistPeriod));
      // ⚠️ 개별 계좌 기간 단위는 **계좌별 값이 앱 레벨 값을 이긴다**. 계좌 전환 이펙트는
      //    prevId===null이라 최초 로드에서 돌지 않으므로 여기서 직접 복원해야 한다.
      //    (accountChartStates 블록이 이 줄보다 **위**에 있어서 거기 넣으면 아래 앱 레벨 값이
      //     덮어써 버린다 — showTotalEval/showReturnRate와 순서가 반대인 것이 이 분기의 이유다.)
      //    계좌별 필드가 없는 옛 저장본만 앱 레벨 값으로 폴백한다.
      {
        const _bootId = preserveView ? (activePortfolioIdRef.current || null) : (stateData.activePortfolioId || stateData.portfolios?.[0]?.id);
        const _bootAcct = _bootId ? stateData.chartPrefs.accountChartStates?.[_bootId] : null;
        if (_bootAcct?.histPeriod !== undefined) setAcctHistPeriod(normalizeHistPeriod(_bootAcct.histPeriod));
        else if (stateData.chartPrefs.acctHistPeriod !== undefined) setAcctHistPeriod(normalizeHistPeriod(stateData.chartPrefs.acctHistPeriod));
      }
      if (stateData.chartPrefs.fxCurrencies) setFxCurrencies(normalizeFxCurrencies(stateData.chartPrefs.fxCurrencies));
      if (stateData.chartPrefs.fxSlotCount !== undefined) setFxSlotCount(normalizeFxSlotCount(stateData.chartPrefs.fxSlotCount));
      if (stateData.chartPrefs.watchlistView !== undefined) setWatchlistView(stateData.chartPrefs.watchlistView);
      if (stateData.chartPrefs.watchlistSize !== undefined) setWatchlistSize(stateData.chartPrefs.watchlistSize);
      if (stateData.chartPrefs.matongClosedIds) setMatongClosedIds(stateData.chartPrefs.matongClosedIds);
      if (stateData.chartPrefs.rebalanceSortConfigMap) setRebalanceSortConfigMap(stateData.chartPrefs.rebalanceSortConfigMap);
      // 통합 대시보드 비교종목 복원 — 앱은 항상 통합 대시보드에서 시작하므로 compStocks도 함께 설정
      if (stateData.chartPrefs.intDashCompStocks) {
        const restoredComps = stateData.chartPrefs.intDashCompStocks.map((s: any) => ({ ...s, loading: false }));
        intDashCompStocksRef.current = restoredComps;
        // 뷰 유지 중 개별 계좌를 보고 있으면 compStocks는 그 계좌의 비교종목이다 — 대시보드 비교종목으로 덮지 않는다.
        if (!preserveView || showIntegratedDashboard) setCompStocks(restoredComps);
      }
    }
    // 리밸런싱 '추가' 수량·'추가 가능' 연동 복원(계좌별 맵). ⚠️ 정규화 필수 — 문자열 '3'이 들어오면
    //    `(수량 + action + extra) × 가격`이 문자열 결합이 되어 리밸런싱 표 전체가 오염된다.
    // ⚠️ 부팅(뷰 비보존)에서는 필드가 없어도 **비운다** — 같은 탭에서 다른 계정 STATE를 적용하면
    //    이전 사용자의 맵이 메모리에 남아 이 사용자의 STATE로 저장된다(다중 계정 오염 방지).
    //    폴링 재적용(preserveView)은 필드가 있을 때만 — 옛 클라이언트가 쓴 STATE가 방금 친 값을 지우지 않게.
    {
      const _rq = stateData.chartPrefs?.rebalExtraQtyMap;
      const _rl = stateData.chartPrefs?.rebalMaxAddLinkMap;
      if (!preserveView || _rq !== undefined) setRebalExtraQtyMap(normalizeRebalExtraQtyMap(_rq));
      if (!preserveView || _rl !== undefined) setRebalMaxAddLinkMap(normalizeRebalLinkMap(_rl));
    }
    const resolvedMarketIndices = marketData?.marketIndices || stateData.marketIndices;
    const resolvedIndicatorHistoryMap = marketData?.indicatorHistoryMap || stateData.indicatorHistoryMap || {};
    const resolvedMarketIndicators = marketData?.marketIndicators || stateData.marketIndicators;
    if (resolvedMarketIndices) {
      setMarketIndices(resolvedMarketIndices);
      setIndexFetchStatus({
        kospi:  resolvedMarketIndices.kospi  ? buildIndexStatus(resolvedMarketIndices.kospi,  'Drive') : null,
        sp500:  resolvedMarketIndices.sp500  ? buildIndexStatus(resolvedMarketIndices.sp500,  'Drive') : null,
        nasdaq: resolvedMarketIndices.nasdaq ? buildIndexStatus(resolvedMarketIndices.nasdaq, 'Drive') : null,
      });
    }
    if (resolvedMarketIndicators) setMarketIndicators(resolvedMarketIndicators);
    if (resolvedIndicatorHistoryMap) setIndicatorHistoryMap(resolvedIndicatorHistoryMap);
    if (stateData.intHistory) setIntHistory(stateData.intHistory);
    if (stateData.calendarMemos) setCalendarMemos(normalizeCalendarMemos(stateData.calendarMemos));
    if (stateData.watchlistGroups) setWatchlistGroups(stateData.watchlistGroups);
    if (stateData.flowMaps) setFlowMaps(normalizeFlowMaps(stateData.flowMaps));
    if (stateData.backtestScenarios) setBacktestScenarios(normalizeBacktestScenarios(stateData.backtestScenarios));
    if (stateData.ledgerBooks) setLedgerBooks(normalizeLedgerBooks(stateData.ledgerBooks));
    if (stateData.ledgerSnapshots) setLedgerSnapshots(normalizeLedgerSnapshots(stateData.ledgerSnapshots));
    seenAdminNotifIdsRef.current = stateData.seenAdminNotifIds || [];
    setSeenAdminNotifIds(seenAdminNotifIdsRef.current);
  };
  applyStateDataRef.current = applyStateData;

  // ── 다른 기기에서 받아 합친 내용을 화면에 넣기(여러 기기 동시 사용 — useDriveSync가 flushSync 안에서 부른다) ──
  // next = 합친 묶음 · live = 합칠 때 본 저장 묶음 · 달라진 칸만 넣고, 넣은 칸 수를 돌려준다
  // mix(자리, 그때 값, 합친 값) = 화면 값이 그때 그대로면 합친 값, 그 사이 달라졌으면 둘을 다시 합친 값
  // ⚠️ 보기 칸(차트 기간·접힘·활성 계좌 등)과 시장 자료는 넣지 않는다 — 기기마다 따로다.
  // ⚠️ 저장 묶음의 데이터 칸을 여기서 빠뜨리면 이 기기의 다음 저장이 그 칸을 옛 값으로 되돌린다(칸을 더하면 여기에도 — verify:sync-link #W).
  const applySyncState = (next, live, { kind, mix, eq }) => {
    let n = 0;
    const miss = kind === 'reset' ? 'val' : undefined;
    const at = (o, path) => path.reduce((v, k) => (v == null ? undefined : v[k]), o);
    const put = (path, set, norm?, onMiss?) => {
      const was = at(live, path);
      const raw = at(next, path);
      if (raw === undefined || eq(was, raw)) return;
      set(mix(path, was, norm ? norm(raw) : raw, miss || onMiss));
      n++;
    };
    if (Array.isArray(next?.portfolios) && next.portfolios.length > 0 && !eq(live?.portfolios, next.portfolios)) {
      const val = normalizeLoadedPortfolios(next.portfolios);
      setPortfolios(mix(['portfolios'], live?.portfolios, val, miss));
      // 보고 있던 계좌가 사라졌거나 삭제됐으면 살아 있는 첫 계좌로(동결 계좌에 기록이 쓰이지 않게 — applyStateData와 같은 규칙)
      const curId = activePortfolioIdRef.current;
      const curP = curId ? val.find(p => p.id === curId) : null;
      if (curId && (!curP || curP.deletedAt)) {
        const firstLive = val.find(p => !p.deletedAt && p.accountType !== 'simple' && p.accountType !== 'matong');
        if (firstLive) setActivePortfolioId(firstLive.id);
        else { setActivePortfolioId(null); setShowIntegratedDashboard(true); }
      }
      n++;
    }
    put(['customLinks'], setCustomLinks);
    put(['overseasLinks'], setOverseasLinks);
    put(['dividendLinks'], setDividendLinks, normalizeDividendLinks);
    put(['dividendLinksSeen'], setDividendLinksSeen, (v) => (Array.isArray(v) ? normalizeDividendLinks(v) : null));
    put(['adminAccessAllowed'], setAdminAccessAllowed);
    put(['chartPrefs', 'indicatorScales'], setIndicatorScales);
    put(['chartPrefs', 'intHiddenDivMonths'], setIntHiddenDivMonths, normalizeHiddenDivMonths);
    put(['chartPrefs', 'fxCurrencies'], setFxCurrencies, normalizeFxCurrencies);
    put(['chartPrefs', 'fxSlotCount'], setFxSlotCount, normalizeFxSlotCount);
    put(['chartPrefs', 'matongClosedIds'], setMatongClosedIds);
    // 리밸런싱 '추가' 수량·연동은 두 칸이 한 쌍이라 한 칸만 다시 합칠 수 없다 — 그 사이 화면 값이 달라졌으면 화면 값을 둔다
    put(['chartPrefs', 'rebalExtraQtyMap'], setRebalExtraQtyMap, normalizeRebalExtraQtyMap, 'prev');
    put(['chartPrefs', 'rebalMaxAddLinkMap'], setRebalMaxAddLinkMap, normalizeRebalLinkMap, 'prev');
    {
      const raw = next?.chartPrefs?.intDashCompStocks;
      if (Array.isArray(raw) && !eq(live?.chartPrefs?.intDashCompStocks, raw)) {
        const restored = raw.map((c: any) => ({ ...c, loading: false }));
        intDashCompStocksRef.current = restored;
        if (showIntegratedDashboard) setCompStocks(restored);
        n++;
      }
    }
    put(['intHistory'], setIntHistory);
    put(['calendarMemos'], setCalendarMemos, normalizeCalendarMemos);
    put(['watchlistGroups'], setWatchlistGroups);
    put(['flowMaps'], setFlowMaps, normalizeFlowMaps);
    put(['backtestScenarios'], setBacktestScenarios, normalizeBacktestScenarios);
    put(['ledgerBooks'], setLedgerBooks, normalizeLedgerBooks);
    put(['ledgerSnapshots'], setLedgerSnapshots, normalizeLedgerSnapshots);
    {
      const raw = next?.seenAdminNotifIds;
      if (Array.isArray(raw) && !eq(live?.seenAdminNotifIds, raw)) {
        const f = mix(['seenAdminNotifIds'], live?.seenAdminNotifIds, raw, miss);
        setSeenAdminNotifIds(prev => { const v = f(prev); seenAdminNotifIdsRef.current = v; return v; });
        n++;
      }
    }
    if (n > 0) setSyncTick(t => t + 1);
    return n;
  };

  // Drive STOCK 파일 로드 시 호출(부팅 STOCK-first 하이드레이션·지연 도착·폴링) — 기존 메모리 데이터와 병합 (덮어쓰기 금지)
  // ⚠️ 여기서 refreshPrices를 예약하지 말 것 — 옛 `setTimeout(refreshPricesRef, 1200)`이 부팅 중 3번째
  //    시세 갱신을 만들었다(재진입 가드 없이 in-flight 위에 큐잉 → KIS 동시 요청 배가). 갱신은 로드 effect·
  //    폴링·07:30 타이머·수동 버튼이 담당한다.
  // 2번째 인자 meta(realClose 마커)는 useDriveSync가 stockMetaRef에 보관한다 — 여기서는 받기만 하고 쓰지 않는다.
  const applyStockData = (driveStockMap, _meta?) => {
    setStockHistoryMap(prev => {
      // 부팅(메모리 비어 있음): Drive 맵을 **같은 참조**로 채택 — saveAllToDrive의 참조 비교 dirty 판정이
      // "방금 내려받은 맵을 그대로 다시 올리는" 헛업로드(수 MB)를 건너뛴다(lastSavedStockMapRef 시드와 짝).
      if (Object.keys(prev).length === 0) return driveStockMap;
      const merged = { ...driveStockMap };
      Object.entries(prev).forEach(([code, hist]) => {
        merged[code] = { ...(merged[code] || {}), ...hist };
      });
      return merged;
    });
  };
  applyStockDataRef.current = applyStockData;

  const applyBackupData = (stateData, acRef) => {
    if (stateData.portfolios?.length > 0) {
      const normalizedPortfolios = stateData.portfolios.map(p => ensurePortfolioVerificationFields({
        ...p,
        startDate: p.portfolioStartDate || p.startDate || '',
        portfolioStartDate: p.portfolioStartDate || p.startDate || '',
        history: dedupeHistoryByDate(p.history || []),
        depositHistory: (p.depositHistory || []).map(h => ({ ...h, memo: h.memo ?? '' })),
        depositHistory2: (p.depositHistory2 || []).map(h => ({ ...h, memo: h.memo ?? '' })),
      }));
      setPortfolios(normalizedPortfolios);
      const restoredId = stateData.activePortfolioId || stateData.portfolios[0].id;
      const restoredP = normalizedPortfolios.find(p => p.id === restoredId);
      if (restoredP?.deletedAt) {
        const firstLive = normalizedPortfolios.find(p => !p.deletedAt && p.accountType !== 'simple' && p.accountType !== 'matong');
        if (firstLive) setActivePortfolioId(firstLive.id);
        else { setActivePortfolioId(null); setShowIntegratedDashboard(true); }
      } else if (restoredP?.accountType === 'simple' || restoredP?.accountType === 'matong') {
        setShowIntegratedDashboard(true);
      } else {
        setActivePortfolioId(restoredId);
      }
    }
    if (stateData.customLinks) setCustomLinks(stateData.customLinks);
    if (stateData.overseasLinks) setOverseasLinks(stateData.overseasLinks);
    if (stateData.dividendLinks) setDividendLinks(normalizeDividendLinks(stateData.dividendLinks));
    if (stateData.intHistory) setIntHistory(stateData.intHistory);
    // calendarMemos·watchlistGroups = 앱 레벨 개인 데이터 — 백업 복원/파일 가져오기가 현재 기록을
    // 덮어쓰지 않는다. 현재 값이 있으면 유지(과거 이력으로 복원해도 메모 달력·관심종목 보존), 비어
    // 있을 때만 백업/파일 값을 채택(신규 기기 이전 시 유실 방지). ⚠️ 회귀 주의: 이 sticky 규칙은
    // applyBackupData(복원)에만 적용 — applyStateData(정식 Drive 로드)는 그대로 최신값을 불러온다.
    setCalendarMemos(prev => (prev && Object.keys(prev).length > 0) ? prev : (stateData.calendarMemos ? normalizeCalendarMemos(stateData.calendarMemos) : prev));
    setWatchlistGroups(prev => (Array.isArray(prev) && prev.length > 0) ? prev : (stateData.watchlistGroups || prev));
    // ⚠️ 흐름도 sticky 판정은 '컨테이너가 있는가'(length>0)가 아니라 flowMapsHaveContent('내용이
    //    있는가')를 쓴다 — 보드를 열기만 해도 빈 맵 1장이 생기므로 length 기준이면 백업으로
    //    흐름도를 되살릴 길이 영구히 막힌다. useDriveSync의 Drive write 판정과 **같은 함수**를
    //    공유해야 in-memory와 Drive가 갈리지 않는다.
    setFlowMaps(prev => flowMapsHaveContent(prev) ? prev : (stateData.flowMaps ? normalizeFlowMaps(stateData.flowMaps) : prev));
    // ⚠️ 백테스트 시나리오도 같은 sticky 규칙 — 판정은 length가 아니라 backtestScenariosHaveContent
    //    ('내용이 있는가'). 페이지를 열기만 해도 빈 시나리오가 생길 수 있어 length 기준이면 백업으로
    //    되살릴 길이 영구히 막힌다. useDriveSync의 Drive write와 **같은 함수**를 공유해야 갈리지 않는다.
    setBacktestScenarios(prev => backtestScenariosHaveContent(prev) ? prev : (stateData.backtestScenarios ? normalizeBacktestScenarios(stateData.backtestScenarios) : prev));
    // ⚠️ 가계부도 같은 sticky 규칙 — 판정은 length가 아니라 ledgerBooksHaveContent('내용이 있는가').
    //    화면을 열기만 해도 빈 장부가 1권 생기므로 length 기준이면 백업으로 되살릴 길이 영구히 막힌다.
    setLedgerBooks(prev => ledgerBooksHaveContent(prev) ? prev : (stateData.ledgerBooks ? normalizeLedgerBooks(stateData.ledgerBooks) : prev));
    // ⚠️ 스냅샷도 sticky — 백업 복원이 사용자의 '이전 기록' 이력을 되돌리면 그 백업 시점 이후의
    //    복구 지점이 통째로 사라진다(복구 수단이 복구로 지워지는 역설).
    setLedgerSnapshots(prev => ledgerSnapshotsHaveContent(prev) ? prev : (stateData.ledgerSnapshots ? normalizeLedgerSnapshots(stateData.ledgerSnapshots) : prev));
    if (stateData.chartPrefs) {
      if (stateData.chartPrefs.showKospi !== undefined) setShowKospi(stateData.chartPrefs.showKospi);
      if (stateData.chartPrefs.showSp500 !== undefined) setShowSp500(stateData.chartPrefs.showSp500);
      if (stateData.chartPrefs.showNasdaq !== undefined) setShowNasdaq(stateData.chartPrefs.showNasdaq);
      if (stateData.chartPrefs.showTotalEval !== undefined) setShowTotalEval(stateData.chartPrefs.showTotalEval);
      if (stateData.chartPrefs.showReturnRate !== undefined) setShowReturnRate(stateData.chartPrefs.showReturnRate);
      if (stateData.chartPrefs.accountChartStates) acRef.current = stateData.chartPrefs.accountChartStates;
      if (stateData.chartPrefs.showMarketPanel !== undefined) setShowMarketPanel(stateData.chartPrefs.showMarketPanel);
      if (stateData.chartPrefs.hideAmounts !== undefined) setHideAmounts(stateData.chartPrefs.hideAmounts);
      if (stateData.chartPrefs.showIndicatorsInChart) setShowIndicatorsInChart(stateData.chartPrefs.showIndicatorsInChart);
      if (stateData.chartPrefs.goldIndicators) setGoldIndicators(stateData.chartPrefs.goldIndicators);
      if (stateData.chartPrefs.goldIndicatorColors) setGoldIndicatorColors(stateData.chartPrefs.goldIndicatorColors);
      if (stateData.chartPrefs.indicatorScales) setIndicatorScales(stateData.chartPrefs.indicatorScales);
      if (stateData.chartPrefs.sectionCollapsedMap) {
        const _secMap = unhideCardsOnce(stateData.chartPrefs.sectionCollapsedMap);
        setSectionCollapsedMap(_secMap);
        // 마이그레이션이 실제로 값을 바꿨으면 그 세션에 반드시 저장돼야 한다 — 로드 시점엔
        // 구조 지문 effect(첫 실행 스킵)도 chartPrefs effect(isInitialLoad 가드)도 저장을
        // 예약하지 않아, 플래그가 Drive에 안 남으면 다음 로드에서 접힘이 또 풀린다.
        if (_secMap !== stateData.chartPrefs.sectionCollapsedMap) chartPrefsUpdatedAtRef.current = Date.now();
      }
      if (stateData.chartPrefs.intSec) setIntSec(stateData.chartPrefs.intSec);
      if (stateData.chartPrefs.intHiddenDivMonths) setIntHiddenDivMonths(normalizeHiddenDivMonths(stateData.chartPrefs.intHiddenDivMonths));
      // ⚠️ 손상값 방어 필수 — 소비자(compressPeriodRows)가 화이트리스트라 안전하지만, state에
      //    'weke' 같은 값이 들어가면 세그먼트 버튼 어느 것도 눌린 것으로 보이지 않는다.
      if (stateData.chartPrefs.intHistPeriod !== undefined) setIntHistPeriod(normalizeHistPeriod(stateData.chartPrefs.intHistPeriod));
      if (stateData.chartPrefs.acctHistPeriod !== undefined) setAcctHistPeriod(normalizeHistPeriod(stateData.chartPrefs.acctHistPeriod));
      if (stateData.chartPrefs.fxCurrencies) setFxCurrencies(normalizeFxCurrencies(stateData.chartPrefs.fxCurrencies));
      if (stateData.chartPrefs.fxSlotCount !== undefined) setFxSlotCount(normalizeFxSlotCount(stateData.chartPrefs.fxSlotCount));
      if (stateData.chartPrefs.watchlistView !== undefined) setWatchlistView(stateData.chartPrefs.watchlistView);
      if (stateData.chartPrefs.watchlistSize !== undefined) setWatchlistSize(stateData.chartPrefs.watchlistSize);
      if (stateData.chartPrefs.matongClosedIds) setMatongClosedIds(stateData.chartPrefs.matongClosedIds);
      if (stateData.chartPrefs.rebalanceSortConfigMap) setRebalanceSortConfigMap(stateData.chartPrefs.rebalanceSortConfigMap);
      // 리밸런싱 '추가' 수량·연동 — 백업 시점 값으로 되돌린다(목표비중과 같은 등급 — sticky 아님).
      // 필드가 없는 옛 백업이면 현재 값을 유지한다(다른 chartPrefs 필드와 같은 규약).
      if (stateData.chartPrefs.rebalExtraQtyMap !== undefined) setRebalExtraQtyMap(normalizeRebalExtraQtyMap(stateData.chartPrefs.rebalExtraQtyMap));
      if (stateData.chartPrefs.rebalMaxAddLinkMap !== undefined) setRebalMaxAddLinkMap(normalizeRebalLinkMap(stateData.chartPrefs.rebalMaxAddLinkMap));
    }
  };
  applyBackupDataRef.current = applyBackupData;

  // *Ref를 항상 최신 상태로 동기화 (stale closure 방지)
  useEffect(() => { portfolioRef.current = portfolio; }, [portfolio]);
  useEffect(() => { portfoliosRef.current = portfolios; }, [portfolios]);
  useEffect(() => { marketIndicatorsRef.current = marketIndicators; }, [marketIndicators]);
  useEffect(() => { activePortfolioAccountTypeRef.current = activePortfolioAccountType; }, [activePortfolioAccountType]);
  useEffect(() => { activePortfolioIdRef.current = activePortfolioId; }, [activePortfolioId]);
  useEffect(() => { stockHistoryMapRef.current = stockHistoryMap; }, [stockHistoryMap]);

  // gold 계좌 전용 차트 지표 — 다른 계좌의 showIndicatorsInChart와 완전 분리
  const effectiveShowIndicators = useMemo(() => {
    if (activePortfolioAccountType === 'gold') {
      return { goldIntl: goldIndicators.goldIntl, goldKr: goldIndicators.goldKr, usdkrw: goldIndicators.usdkrw, dxy: goldIndicators.dxy, us10y: false, kr10y: false, fedRate: false, vix: false, btc: false, eth: false };
    }
    return showIndicatorsInChart;
  }, [activePortfolioAccountType, goldIndicators, showIndicatorsInChart]);

  // gold 계좌에서 KOSPI/SP500/NASDAQ 추세선을 완전히 차단 — effectiveShowIndicators와 동일한 패턴
  const effectiveShowKospi = activePortfolioAccountType === 'gold' ? false : showKospi;
  const effectiveShowSp500 = activePortfolioAccountType === 'gold' ? false : showSp500;
  const effectiveShowNasdaq = activePortfolioAccountType === 'gold' ? false : showNasdaq;

  // gold 계좌 진입 시 4개 지표 히스토리 자동 로드
  useEffect(() => {
    if (activePortfolioAccountType !== 'gold') return;
    (['goldIntl', 'goldKr', 'usdkrw', 'dxy'] as const).forEach(key => {
      if (!indicatorHistoryMap[key]) fetchIndicatorHistory(key, null, null);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePortfolioAccountType]);

  // 최신 차트 상태를 ref에 동기화 (계좌 전환 시 저장용)
  useEffect(() => {
    currentChartStateRef.current = {
      showKospi, showSp500, showNasdaq,
      showIndicatorsInChart,
      goldIndicators,
      goldIndicatorColors,
      compStocks: compStocks.map(({ loading, ...rest }) => rest),
      chartPeriod,
      dateRange,
      appliedRange,
      // ⚠️ 평가자산·수익률 토글은 **반드시 여기 있어야** 계좌별로 분리된다. 과거엔 app 레벨
      //    chartPrefs에만 있어서, A계좌에서 켠 버튼이 B계좌로 그대로 새어 나갔다(계좌 전환
      //    이펙트가 저장도 복원도 하지 않았다). 비교종목·시장지표·조회기간과 같은 등급이다.
      showTotalEval,
      showReturnRate,
      // ⚠️ 평가액 추이 표의 기간 단위(일/주/월/년)도 **계좌별**이다(사용자 요청 2026-08).
      //    앱 레벨 단일 값이면 한 계좌에서 '월'을 고르는 순간 전 계좌가 월간으로 바뀐다.
      //    바로 옆 조회기간(chartPeriod)이 이미 계좌별이라, 같은 화면의 두 '기간'이 다르게
      //    동작하던 문제도 함께 사라진다. 통합 대시보드(intHistPeriod)는 종전대로 별도 값이다.
      histPeriod: acctHistPeriod,
    };
  }, [showKospi, showSp500, showNasdaq, showIndicatorsInChart, goldIndicators, goldIndicatorColors, compStocks, chartPeriod, dateRange, appliedRange, showTotalEval, showReturnRate, acctHistPeriod]);

  // 차트 설정 변경 시 chartPrefsUpdatedAt 갱신 — Drive STATE 저장 트리거용
  useEffect(() => {
    if (isInitialLoad.current) return;
    chartPrefsUpdatedAtRef.current = Date.now();
  }, [chartPeriod, dateRange, appliedRange, intChartPeriod, intDateRange, intAppliedRange, intSec, showKospi, showSp500, showNasdaq, showIndicatorsInChart, goldIndicators, goldIndicatorColors, indicatorScales, showMarketPanel, hideAmounts, showTotalEval, showReturnRate, sectionCollapsedMap, matongClosedIds, rebalanceSortConfigMap, intHiddenDivMonths, intHistPeriod, acctHistPeriod, fxCurrencies, fxSlotCount, watchlistView, watchlistSize, compStocks]);

  // 계좌 전환 시 차트 상태 저장 → 복원 (계좌별 완전 독립 — 조회기간 포함)
  useEffect(() => {
    const prevId = prevActivePortfolioIdRef.current;
    if (prevId !== null && prevId !== activePortfolioId) {
      // (리밸런싱 '추가' 수량·연동은 계좌별 맵(rebalExtraQtyMap)이라 여기서 옮길 것이 없다.)
      // 이전 계좌 상태 저장 — 직전 뷰가 통합 대시보드였다면 currentChartStateRef.compStocks 는
      // 대시보드 비교종목이므로, 떠나는 개별 계좌(prevId)의 저장된 비교종목을 대시보드 값으로
      // 덮어쓰지 않도록 보존(메인 저장 가드와 동일 취지). 대시보드가 아니었으면 그대로 저장.
      const prevStateToSave = { ...currentChartStateRef.current };
      if (prevShowIntegratedDashboardRef.current) {
        prevStateToSave.compStocks = accountChartStatesRef.current[prevId]?.compStocks ?? defaultCompStocks;
      }
      accountChartStatesRef.current[prevId] = prevStateToSave;
      // 새 계좌 상태 복원
      const saved = accountChartStatesRef.current[activePortfolioId];
      if (saved) {
        setShowKospi(saved.showKospi);
        setShowSp500(saved.showSp500);
        setShowNasdaq(saved.showNasdaq);
        setShowIndicatorsInChart(saved.showIndicatorsInChart);
        setGoldIndicators(saved.goldIndicators || { goldIntl: true, goldKr: true, usdkrw: false, dxy: false });
        setGoldIndicatorColors(saved.goldIndicatorColors || { goldIntl: '#ffd60a', goldKr: '#ff9f0a', usdkrw: '#0a84ff', dxy: '#5ac8fa' });
        setCompStocks((saved.compStocks || defaultCompStocks).map((s: any) => ({ ...s, loading: false })));
        // 조회기간 복원
        if (saved.chartPeriod) setChartPeriod(saved.chartPeriod);
        setDateRange(saved.dateRange || { start: '', end: '' });
        setAppliedRange(saved.appliedRange || { start: '', end: '' });
        // 평가자산·수익률 복원 — 필드가 없는 옛 저장본은 컴포넌트 기본값(둘 다 true)으로 폴백해야
        // 한다. `saved.showTotalEval`(undefined)을 그대로 넣으면 버튼이 꺼진 채로 뜨고,
        // '그대로 두기'로 폴백하면 마이그레이션 첫 한 바퀴 동안 원래의 누수가 그대로 보인다.
        setShowTotalEval(saved.showTotalEval ?? true);
        setShowReturnRate(saved.showReturnRate ?? true);
        // 평가액 추이 기간 단위 복원. 필드가 없는 옛 저장본은 normalizeHistPeriod가 'day'로
        // 떨어뜨린다 — 첫 방문 기본값과 같아서 직전 계좌 값을 물려받지 않는다(누수 방지).
        setAcctHistPeriod(normalizeHistPeriod(saved.histPeriod));
      } else {
        // 처음 방문하는 계좌 — 계좌 타입별 기본값
        const accountType = portfolios.find(p => p.id === activePortfolioId)?.accountType;
        setShowIndicatorsInChart({ us10y: false, kr10y: false, goldIntl: false, goldKr: false, usdkrw: false, dxy: false, fedRate: false, vix: false, btc: false, eth: false });
        // 조회기간 기본값: ISA는 1주일, 나머지는 3개월
        const defaultPeriod = accountType === 'isa' ? '1w' : '3m';
        setChartPeriod(defaultPeriod);
        setDateRange({ start: '', end: '' });
        setAppliedRange({ start: '', end: '' });
        // 처음 방문하는 계좌는 직전 계좌의 토글을 물려받지 않는다(useHistoryChart 기본값과 동일).
        setShowTotalEval(true);
        setShowReturnRate(true);
        // 처음 방문하는 계좌의 평가액 추이는 '일'로 시작한다(사용자 확정 2026-08) —
        // 다른 차트 토글과 같은 규약이라 직전 계좌 선택이 새어 나가지 않는다.
        setAcctHistPeriod('day');
        if (accountType === 'gold') {
          setGoldIndicators({ goldIntl: true, goldKr: true, usdkrw: false, dxy: false });
          setGoldIndicatorColors({ goldIntl: '#ffd60a', goldKr: '#ff9f0a', usdkrw: '#0a84ff', dxy: '#5ac8fa' });
          setCompStocks(defaultCompStocks);
        } else {
          setShowKospi(true); setShowSp500(false); setShowNasdaq(false);
          setCompStocks(defaultCompStocks);
        }
      }
    }
    prevActivePortfolioIdRef.current = activePortfolioId;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePortfolioId]);

  // 통합 대시보드 ↔ 개별 계좌 전환 시 비교종목 상태 분리
  useEffect(() => {
    if (showIntegratedDashboard) {
      setCompStocks(intDashCompStocksRef.current.map((s) => ({ ...s, loading: false })));
    } else {
      intDashCompStocksRef.current = currentChartStateRef.current.compStocks || defaultCompStocks;
      if (activePortfolioId) {
        const saved = accountChartStatesRef.current[activePortfolioId];
        if (saved?.compStocks) {
          setCompStocks(saved.compStocks.map((s) => ({ ...s, loading: false })));
        }
      }
    }
    // 다음 계좌 전환 이펙트가 "직전 뷰가 대시보드였는지" 판별할 수 있도록 기록
    prevShowIntegratedDashboardRef.current = showIntegratedDashboard;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showIntegratedDashboard]);

  const {
    totals,
    cagr,
    sortedHistoryDesc,
    rebalanceData,
    allPortfoliosForDividend,
    rebalCatDonutData,
    curCatDonutData,
    displayHistSliced,
    depositWithSum,
    depositWithSum2,
    depositWithSumSorted,
    depositWithSum2Sorted,
  } = usePortfolioData({
    portfolio, activePortfolioAccountType, marketIndicators, principal,
    avgExchangeRate, portfolioStartDate, settings, depositHistory, depositHistory2,
    portfolios, activePortfolioId, history, historyLimit,
    rebalanceSortConfig, depositSortConfig, depositSortConfig2,
    rebalExtraQty,
  });

  const unifiedDates = useMemo(() => {
    const dates = new Set();
    history.forEach(h => dates.add(h.date));
    if (marketIndices.kospi) Object.keys(marketIndices.kospi).forEach(d => dates.add(d));
    if (marketIndices.sp500) Object.keys(marketIndices.sp500).forEach(d => dates.add(d));
    if (marketIndices.nasdaq) Object.keys(marketIndices.nasdaq).forEach(d => dates.add(d));
    Object.values(stockHistoryMap).forEach(stock => Object.keys(stock).forEach(d => dates.add(d)));
    Object.values(indicatorHistoryMap).forEach(h => Object.keys(h).forEach(d => dates.add(d)));
    if (portfolioStartDate) dates.add(portfolioStartDate);
    return Array.from(dates).sort((a, b) => new Date(a) - new Date(b));
  }, [history, marketIndices, stockHistoryMap, indicatorHistoryMap, portfolioStartDate]);

  const filteredDates = useMemo(() => {
    if (!appliedRange.start && !appliedRange.end) return unifiedDates;
    return unifiedDates.filter(d =>
      (!appliedRange.start || d >= appliedRange.start) &&
      (!appliedRange.end   || d <= appliedRange.end)
    );
  }, [unifiedDates, appliedRange]);

  const INDICATOR_CHART_KEYS = ['us10y', 'kr10y', 'goldIntl', 'goldKr', 'usdkrw', 'dxy', 'fedRate', 'vix', 'btc', 'eth', 'us2y', 'us30y', 'us3m', 't10y2y', 't10y3m', 'hyYield', 'hySpread', 'mort30', 'mbsSpread', 'move', 'kr3y', 'krBase', 'krUs10y', 'brSelic', 'brIpca', 'brExp12', 'br10y', 'brlusd', 'brlkrw', 'brReal'];
  // 장단기 금리차(t10y2y·t10y3m)는 0·음수가 정상값이라 비율(현재÷기준−1)이 무의미하다 → 기준 대비 **차이(%p)**로 그린다.
  //    판정은 indicatorCoverage.isSignedIndicator 하나(수집·병합과 같은 소스).
  const indRateOf = (k, cur, base) => (isSignedIndicator(k)
    ? (Number.isFinite(base) && cur != null ? cur - base : null)
    : (base > 0 && cur != null ? ((cur / base) - 1) * 100 : null));

  const indexDataMap = useMemo(() => {
    const map = {};
    if (unifiedDates.length === 0) return map;
    let baseK = null, baseS = null, baseN = null;
    let baseComps = new Array(compStocks.length).fill(null);
    const baseIndicators = {};
    unifiedDates.forEach((dateStr, i) => {
      const currK = getClosestValue(marketIndices.kospi, dateStr);
      const currS = getClosestValue(marketIndices.sp500, dateStr);
      const currN = getClosestValue(marketIndices.nasdaq, dateStr);
      let kPoint = currK || (baseK ? baseK * (1 + (getSeededRandom(dateStr + 'k') - 0.49) * 0.015) : 2600);
      let sPoint = currS || (baseS ? baseS * (1 + (getSeededRandom(dateStr + 's') - 0.48) * 0.015) : 5000);
      let nPoint = currN || (baseN ? baseN * (1 + (getSeededRandom(dateStr + 'n') - 0.47) * 0.02) : 17000);
      const compValues = compStocks.map(comp =>
        comp.active && comp.code ? getClosestValue(stockHistoryMap[comp.code], dateStr) : null
      );

      // 시장 지표 히스토리
      const indPoints = {};
      INDICATOR_CHART_KEYS.forEach(k => {
        const h = indicatorHistoryMap[k];
        if (!h) return;
        const v = getClosestValue(h, dateStr);
        if (v !== null) {
          indPoints[`${k}Point`] = v;
          if (i === 0 || baseIndicators[k] == null) baseIndicators[k] = v;
          indPoints[`${k}Rate`] = indRateOf(k, v, baseIndicators[k]) ?? 0;
        }
      });

      // base는 각 지수의 첫 '실데이터'(currK/S/N) 시점으로 잡는다(지표·비교종목과 동일 패턴).
      // i===0 무조건 기준으로 잡으면, KOSPI(네이버)가 S&P/Nasdaq(야후)보다 늦게 시작해 unifiedDates[0]에
      // 실데이터가 없을 때 baseK가 합성 폴백(2600)이 되어 KOSPI 라인이 조회시작에서 −64%대로 찍힌다.
      if (baseK == null && currK != null) baseK = currK;
      if (baseS == null && currS != null) baseS = currS;
      if (baseN == null && currN != null) baseN = currN;
      compStocks.forEach((_, ci) => {
        if (baseComps[ci] === null && compValues[ci] != null) baseComps[ci] = compValues[ci];
      });
      const compData: Record<string, number | null> = {};
      compStocks.forEach((_, ci) => {
        compData[`comp${ci + 1}Point`] = compValues[ci];
        compData[`comp${ci + 1}Rate`] = (baseComps[ci] && compValues[ci]) ? ((compValues[ci] / baseComps[ci]) - 1) * 100 : null;
      });
      map[dateStr] = {
        kospiPoint: kPoint, sp500Point: sPoint, nasdaqPoint: nPoint,
        kospiRate: baseK ? ((kPoint / baseK) - 1) * 100 : 0,
        sp500Rate: baseS ? ((sPoint / baseS) - 1) * 100 : 0,
        nasdaqRate: baseN ? ((nPoint / baseN) - 1) * 100 : 0,
        ...compData,
        ...indPoints,
      };
    });
    return map;
  }, [unifiedDates, marketIndices, compStocks, stockHistoryMap, indicatorHistoryMap]);

  // 개별 계좌 차트도 추이 표와 동일하게 '수량 × 종가'(확정 종가 기반)를 권위값으로 사용.
  // (해외·현금성은 각자 기존 경로 → 빈 Map이면 아래 exactHist 분기가 저장값으로 폴백)
  const activeCloseEvalByDate = useMemo(() => {
    if (['overseas', 'simple', 'matong'].includes(activePortfolioAccountType)) return new Map();
    const edk = isKrCutoffAccount(activePortfolioAccountType) ? krEffectiveDateKey : effectiveDateKey;
    // 날짜 집합은 통합 대시보드(useIntegratedData marketSeries)와 **같은 함수**를 쓴다 —
    // 구성 변경일(계좌를 비운 날)이 빠지면 이관한 종목이 이 계좌에 계속 계상된다(evalSeriesDates 주석).
    return buildCloseEvalSeries(activePortfolio, evalSeriesDates(activePortfolio, history.map(h => h?.date), edk), activePortfolioAccountType, stockHistoryMap, indicatorHistoryMap, edk);
  }, [activePortfolio, history, activePortfolioAccountType, stockHistoryMap, indicatorHistoryMap, krEffectiveDateKey, effectiveDateKey]);

  // 활성 계좌의 날짜별 장부액(Σ 예수금+매입원가) — 일간 지표 보류 판정이 '원장 흐름이 그날 평가액에
  // 반영됐는가'를 ΔV로 추측하지 않고 관측하게 하는 값.
  // ⚠️ **활성 계좌의 `computeDailyMetricsSeries` 소비자 3곳이 이 하나의 Map을 공유해야 한다** —
  //    `accountTwrByDate`(차트 조회시작 0% 라인)·`HistoryPanel`(추이표)·`handleDownloadCSV`.
  //    한 곳만 빠지면 같은 날짜에 차트와 표가 다른 일간 수익률을 내고(표 −2.00% vs 차트 +0.01%),
  //    TWR은 곱셈 체인이라 그 오차가 이후 전 구간에 영구 고정된다.
  //    해외는 장부 USD ↔ 흐름 ₩ 단위 불일치로 미공급(null → 기존 ΔV 폴백).
  const activeBookByDate = useMemo(() => {
    if (['overseas', 'simple', 'matong'].includes(activePortfolioAccountType) || !activePortfolio) return null;
    return buildBookCostSeries(activePortfolio, history.map(h => h?.date));
  }, [activePortfolio, history, activePortfolioAccountType]);

  // ── 종목 계좌 간 이관 ─────────────────────────────────────────────────────────
  // 이관은 '출금 + 입금' 원장 쌍으로 기록해야 일간 지표가 정확히 상쇄된다(근거·3행 구성은
  // utils.buildTransferLedgerRows 주석 참조). 여기서는 미리보기 값 산출만 담당한다.
  const transferItem = useMemo(
    () => (transferItemId ? (activePortfolio?.portfolio || []).find(it => it && it.id === transferItemId) || null : null),
    [transferItemId, activePortfolio]
  );

  // 대상 계좌 후보 — 통화·시장·항목 타입이 맞는 계좌만. 부적격은 사유를 달아 그대로 노출한다
  // (목록에서 지워 버리면 "왜 안 보이지"가 되고, 사용자가 잘못된 계좌를 고를 위험도 없다).
  const transferTargets = useMemo(() => {
    if (!transferItem || !activePortfolio) return [];
    const srcType = activePortfolioAccountType;
    const code = String(transferItem.code || '').trim();
    const TYPE_LABEL = ACCOUNT_TYPE_SHORT_LABEL;
    return (portfolios || [])
      .filter(p => p && p.id !== activePortfolioId && !p.deletedAt)
      .map(p => {
        const t = p.accountType || 'portfolio';
        let reason = '';
        if (t === 'simple' || t === 'matong') reason = '현금성';
        else if (t === 'gold') reason = '금현물';
        // 통화·시장이 다르면 원가·원장 단위가 어긋난다(해외는 USD 기준, crypto는 24시간 시장)
        else if ((t === 'overseas') !== (srcType === 'overseas')) reason = '통화 불일치';
        else if ((t === 'crypto') !== (srcType === 'crypto')) reason = '시장 불일치';
        else if (transferItem.type === 'savings' && t !== 'dc-irp') reason = '예적금 불가';
        else if (transferItem.type === 'fund' && t !== 'dc-irp' && t !== 'pension') reason = '펀드 불가';
        // 동일 코드는 **병합 이관**으로 지원한다(과거엔 '이미 보유'로 통째 차단 — 두 계좌에 나뉜 같은
        // 종목을 합칠 방법이 없었다). 합칠 수 없는 조합(예적금·타입 불일치·과표 이력 충돌)만 차단하며,
        // 그 판정의 정본은 `utils.analyzeTransferMerge` 하나다(라이터도 같은 함수로 재확인한다).
        const mg = reason ? null : analyzeTransferMerge(transferItem, activePortfolio, p);
        if (mg && mg.blocked) reason = mg.blocked;
        return {
          id: p.id, name: p.name, isTest: !!p.isTest, typeLabel: TYPE_LABEL[t] || t,
          blocked: !!reason, reason,
          merge: !!(mg && mg.merge),
          targetQty: mg ? mg.targetQty : 0, mergedQty: mg ? mg.mergedQty : 0,
          sumMonths: mg ? mg.sumMonths : 0, keepConflicts: mg ? mg.keepConflicts : 0,
        };
      })
      // 병합 후보는 정상 후보 **뒤**로 — 초기 선택이 병합으로 잡히면 사용자가 의식하지 못한 채
      // 두 보유가 합쳐질 수 있다(undo 없음). 병합은 반드시 명시적으로 고르게 한다.
      .sort((a, b) => {
        const rank = (x) => (x.blocked ? 2 : x.merge ? 1 : 0);
        return rank(a) - rank(b);
      });
  }, [transferItem, portfolios, activePortfolioId, activePortfolio, activePortfolioAccountType]);

  // 함께 이동하는 코드별 기록 건수(미리보기 표시용)
  const transferMoves = useMemo(() => {
    if (!transferItem || !activePortfolio) return null;
    const code = String(transferItem.code || '').trim();
    if (!code) return { dividend: 0, tax: 0, price: 0 };
    const cnt = (m) => (m && typeof m === 'object' && m[code] && typeof m[code] === 'object' ? Object.keys(m[code]).length : 0);
    const dividend = ['actualDividend', 'actualDividendUsd', 'actualDividendQty', 'dividendTaxAmounts', 'actualAfterTaxUsd', 'actualAfterTaxKrw', 'dividendHistory']
      .reduce((s, k) => s + cnt(activePortfolio[k]), 0);
    const tb = (activePortfolio.taxBaseHistory || {})[code];
    const tax = tb ? ((tb.events || []).length + (tb.purchases || []).length + (tb.sales || []).length
      + Object.keys(tb.exTaxBase || {}).length + Object.keys(tb.avgTaxBase || {}).length) : 0;
    return { dividend, tax, price: cnt(activePortfolio.manualPriceOverrides) };
  }, [transferItem, activePortfolio]);

  // ⚠️ 기록일은 실행 시점에 getBackfillBoundaryForAccount를 **직접** 호출한다(effectiveDateKey state
  //    금지 — 타이머 드리프트 자가보정). 이 날짜라야 원장·보유 스냅샷·평가액이 같은 날 함께 움직인다.
  // ⚠️ 이관 금액 M = 수량 × '직전 기록일 종가'. 실시간 평가금액이 아니다 — 장중 이관이면 그 종목은
  //    당일 V에서 통째로 빠지므로 마지막 기여분이 직전 기록일 종가이고, 실시간가를 쓰면 그날 장중
  //    등락분이 양쪽 계좌에 반대 부호의 가짜 손익으로 남는다(TWR 곱셈 체인이 영구 고정).
  // ⚠️ 원가 C는 반드시 bookCostOf — buildBookCostSeries가 관측하는 장부액과 같은 정의라야
  //    shouldHoldDailyMetrics의 흡수 판정(bookDelta vs 흐름)이 정확히 맞물린다.
  const buildTransferPlan = (targetId) => {
    const tgt = (portfolios || []).find(p => p && p.id === targetId);
    if (!transferItem || !activePortfolio || !tgt) return null;
    const srcType = activePortfolioAccountType;
    const dateSrc = getBackfillBoundaryForAccount(srcType);
    const dateTgt = getBackfillBoundaryForAccount(tgt.accountType || 'portfolio');
    let prevDate = '';
    (history || []).forEach(h => {
      const d = h && h.date;
      if (d && d < dateSrc && d > prevDate) prevDate = d;
    });
    // ⚠️ 해외계좌는 calcPortfolioEvalDetail이 **내부에서 그 날짜 환율로 원화 환산**한다(utils.ts).
    //    원장 amount·principal·bookCostOf는 전부 USD이므로 반드시 되나눠 USD로 돌려야 한다 —
    //    안 그러면 이관 금액만 약 1,390배가 되어 원금·흐름이 통째로 오염된다.
    const isOv = srcType === 'overseas';
    let market = 0, exact = false;
    if (prevDate) {
      const r = calcPortfolioEvalDetail([transferItem], srcType, prevDate, stockHistoryMap, indicatorHistoryMap || {}, 1, activePortfolio.manualPriceOverrides);
      if (r.hasAnyPrice && r.total > 0) { market = isOv ? r.total / (r.fxRate || 1) : r.total; exact = !!r.allExact; }
    }
    if (!(market > 0)) {
      // 폴백: 라이브 평가액(직전 기록일 종가 미확보) — 그날 장중 등락분만큼 오차가 남을 수 있다
      prevDate = '';
      const qty = cleanNum(transferItem.quantity);
      const px = cleanNum(transferItem.currentPrice);
      market = transferItem.type === 'savings' ? savingsEval(transferItem)
        : (transferItem.type === 'fund' && !(qty > 0 && px > 0)) ? cleanNum(transferItem.evalAmount)
        : qty * px;
    }
    // ⚠️ costBasisOnly는 해외·금 계좌에 필수 — 그쪽 항목의 investAmount는 UI가 유지하지 않는
    //    잔존 필드라, 레거시 원화 값이 남아 있으면 장부 단위가 통째로 어긋난다(CLAUDE.md 검증 #30b).
    //    해외의 사용자 입력 총액은 별도 필드 `investAmountUsd`이고 purchasePrice가 그 파생 미러라,
    //    여기서 나오는 cost는 사용자가 입력한 투자금액과 같은 값이다(utils.overseasInvestAmount 참조).
    const cost = bookCostOf([transferItem], { costBasisOnly: isOv || srcType === 'gold' });
    return { market, cost, dateSrc, dateTgt, prevDate, exact };
  };

  const handleTransferStock = (targetId, plan) => {
    if (!transferItem || !plan || !activePortfolioId) return;
    const ok = transferStockToPortfolio({
      sourceId: activePortfolioId, targetId, itemId: transferItem.id,
      market: plan.market, cost: plan.cost, dateSrc: plan.dateSrc, dateTgt: plan.dateTgt,
    });
    if (ok) setTransferItemId(null);
  };

  // ── 현금(예수금) 계좌 간 이관 ─────────────────────────────────────────────────
  // 대상 후보 — 현금은 시장 구분이 없어 **통화만** 맞으면 된다(종목 이관의 crypto·gold 제약 없음).
  // ⚠️ 자격 판정의 정본은 utils.cashTransferBlockReason 하나다 — 라이터도 같은 함수로 재확인하므로
  //    "목록에는 보이는데 눌러도 아무 일이 없다"가 구조적으로 생기지 않는다(fail-closed).
  // ⚠️ 모달을 열었을 때만 계산한다 — portfolios는 시세 갱신마다 새 배열이라 상시 계산하면 그 비용을
  //    안 쓰는 사용자가 매번 치른다(btActive·transfersByDate와 동일 게이팅).
  // 옮기는 돈의 통화 — 해외계좌의 원화 예수금 행(KRW CASH) 버튼으로 열면 'KRW', 달러 예수금 행이면 'USD', 국내는 항상 'KRW'.
  // ⚠️ showCashTransfer는 false | true(달러/국내 예수금 행) | 'KRW'(해외계좌 원화 예수금 행) 셋 중 하나다.
  const cashTransferCurrency = activePortfolioAccountType === 'overseas' && showCashTransfer !== 'KRW' ? 'USD' : 'KRW';
  const cashTransferTargets = useMemo(() => {
    if (!showCashTransfer || !activePortfolio) return [];
    const srcType = activePortfolioAccountType;
    return (portfolios || [])
      .filter(p => p && p.id !== activePortfolioId && !p.deletedAt)
      .map(p => {
        const t = p.accountType || 'portfolio';
        const reason = cashTransferBlockReason(srcType, p, cashTransferCurrency);
        return {
          id: p.id, name: p.name, isTest: !!p.isTest,
          typeLabel: ACCOUNT_TYPE_SHORT_LABEL[t] || t,
          isCash: t === 'simple',
          // 원화를 해외계좌로 보내면 그 계좌의 **원화 예수금**(환전 전 원화)으로 들어간다 — 모달이 그 사실과 원금 고정을 안내한다.
          toKrwCash: t === 'overseas' && cashTransferCurrency === 'KRW',
          cash: transferableCashOf(p, cashTransferCurrency),
          blocked: !!reason, reason,
        };
      })
      .sort((a, b) => (a.blocked ? 1 : 0) - (b.blocked ? 1 : 0));
  }, [showCashTransfer, portfolios, activePortfolioId, activePortfolio, activePortfolioAccountType, cashTransferCurrency]);

  // 이관 가능한 현금 = 활성 계좌의 첫 예수금 행 잔액. 라이터(transferCashToPortfolio)가 옮기는
  // 바로 그 행이라, 화면에 보이는 '전액'과 실제로 줄어드는 금액이 갈리지 않는다.
  // ⚠️ deps의 showCashTransfer는 '모달을 열 때 기록일을 다시 읽는다'는 뜻이다(본문에서 쓰지 않는다) —
  //    getBackfillBoundaryForAccount는 시각 의존이라 오래 열어 둔 탭에서 낡을 수 있다. 지우지 말 것.
  const cashTransferSource = useMemo(() => {
    if (!activePortfolio) return { cash: 0, principal: 0, date: '' };
    const row = depositRowOf(activePortfolio);
    const krw = activePortfolioAccountType === 'overseas' && cashTransferCurrency === 'KRW';
    return {
      cash: krw ? depositKrwOf(row, true) : cleanNum(row?.depositAmount),
      // 원화 예수금은 그 자체가 원화 원금(통합)이라 달러 원금 미리보기가 무의미하다 → null(모달이 그 줄을 숨긴다)
      principal: krw ? null : cleanNum(activePortfolio.principal),
      date: getBackfillBoundaryForAccount(activePortfolioAccountType),
    };
  }, [activePortfolio, activePortfolioAccountType, showCashTransfer, cashTransferCurrency]);

  const handleTransferCash = (targetId, opts) => {
    if (!activePortfolioId || !opts) return;
    const ok = transferCashToPortfolio({
      sourceId: activePortfolioId, targetId,
      amount: opts.amount, movePrincipal: !!opts.movePrincipal, currency: cashTransferCurrency,
    });
    if (ok) setShowCashTransfer(false);
  };

  // 개별 계좌 누적 TWR — '조회시작 0%' 모드 라인의 소스. 입출금이 있어도 곡선이 왜곡되지 않는다.
  // ⚠️ 전체 이력에서 한 번 누적한다(조회구간으로 자르지 않는다). 구간 재베이스는 finalChartData가
  //    rebaseTwr로 처리 — 그래야 조회구간을 바꿔도 곡선 모양이 불변이고 흐름 이월 상태가 안 끊긴다.
  // ⚠️ 평가액 소스는 차트 라인과 **동일**해야 한다: 시장계좌=activeCloseEvalByDate(수량×종가),
  //    해외=overseasUsdEvalAt(USD). 다른 소스를 쓰면 라인과 %가 갈린다.
  // 해외는 평가도 원장도 USD 그대로 쓴다(환산 없음 — 아래 해외 원금 계산·PortfolioChart 실손익과 동일 규약).
  // 누적 TWR(차트 라인) + 누적 실손익(Σ dodAbsChange — 차트 선택기간 ₩의 단일 소스, 통합 intTwrCumByDate와
  // 같은 규약). ⚠️ 선택기간 ₩을 다시 `endEval − startEval − 원장순흐름`(raw)으로 되돌리지 말 것 — %는 TWR
  //    (보류·이월·장부 관측을 거친 값)인데 ₩만 원장 raw면 같은 줄에서 모순된다(실측 +0.14% vs +5,078,791).
  const accountDailySeries = useMemo(() => {
    const asc = history.filter(h => h?.date).slice().sort((a, b) => a.date < b.date ? -1 : 1);
    if (asc.length === 0) return { twr: new Map(), cumProfit: new Map() };
    const isOv = activePortfolioAccountType === 'overseas';
    // ⚠️ 해외계좌 USD 프레임은 **원화 예수금을 통째로 뺀다**(2026-09 사용자 확정 — utils '통화 분리
    //    원칙'). 평가액(overseasUsdEvalAt)이 원화를 더하지 않으므로 흐름도 원화 원장 행을 빼야 짝이
    //    맞는다 — externalFlowInRange를 rateOf 없이 부르면 원화 행이 빠지고 달러 행은 무환산(배율 1).
    //    원화를 1/환율로 환산해 넣던 옛 방식은 환전하지 않은 현금이 환율 변동만으로 달러 수익률을
    //    흔들어서 폐기했다.
    const rows = asc.map((h, i) => {
      const prev = asc[i - 1];
      const flow = prev
        ? externalFlowInRange(depositHistory, depositHistory2, prev.date, h.date)
        : { in: 0, out: 0 };
      // ⚠️ 보유는 **그날 스냅샷**(resolveHoldings)으로 — 현재 보유(portfolio)를 과거에 덧씌우면 입금 전
      //    날짜에도 오늘 예수금이 들어 있어 입금일 ΔV가 흐름을 못 담고, '미반영' 보류가 최대 15행 이어져
      //    TWR 라인이 입금 뒤 몇 주씩 평평했다가 한꺼번에 뛴다(실측 2026-09~10, 입금 3건 직후 전부).
      //    추이표(HistoryPanel)·통합(useIntegratedData)과 같은 보유 소스다.
      const ovEval = isOv ? overseasUsdEvalAt(resolveHoldings(activePortfolio, h.date).items, h.date, stockHistoryMap) : null;
      const cb = isOv ? null : activeCloseEvalByDate.get(h.date);
      const ev = ovEval != null ? ovEval : (cb != null ? cb : cleanNum(h.evalAmount));
      // ⚠️ bookDelta를 빼지 말 것 — 추이표(HistoryPanel)와 같은 관측을 써야 같은 날짜에 두 화면이
      //    같은 일간 수익률을 낸다. 곱셈 체인이라 하루의 불일치가 이후 전 구간에 영구 고정된다.
      return {
        date: h.date, evalAmount: ev, flowIn: flow.in, flowOut: flow.out, memoNet: flow.memoNet || 0,
        bookDelta: prev ? bookDeltaBetween(activeBookByDate, prev.date, h.date) : null,
      };
    });
    // ⚠️ 누적을 손복제하지 말 것 — `accumulateDailySeries`가 손익·배율에 **같은 게이트**(r=−100% 흡수)를
    //    적용하는 유일한 지점이다. 따로 더하면 그 행의 −V가 ₩에만 남아 같은 줄의 %와 정면으로 모순된다.
    //    이 함수의 twr은 `computeCumulativeTwrSeries`와 문자 그대로 같다(verify-period #10이 단언).
    const { profit, twr } = accumulateDailySeries(rows.map(r => r.date), computeDailyMetricsSeries(rows));
    return { twr, cumProfit: profit };
  }, [history, activePortfolioAccountType, activePortfolio, stockHistoryMap, activeCloseEvalByDate, activeBookByDate, depositHistory, depositHistory2, indicatorHistoryMap, marketIndicators.usdkrw]);
  const accountTwrByDate = accountDailySeries.twr;
  const accountCumProfitByDate = accountDailySeries.cumProfit;

  // PC 계좌 차트 행 만들기 — 날짜 목록을 받는다. finalChartData(PC 차트 = 조회기간) · 휴대폰 계좌 「수익률」(계좌 시작부터 전부)이
  //    **같은 함수**를 부른다(⚠️ 휴대폰에서 따로 계산하지 말 것 — 두 화면이 같은 날 같은 값이어야 한다).
  const buildAcctChart = useCallback((dates) => {
    const localSortedHist = [...history].sort((a, b) => new Date(a.date) - new Date(b.date));
    const sortedDeposits = [...depositHistory].sort((a, b) => a.date < b.date ? -1 : 1);
    const sortedWithdrawals = [...depositHistory2].sort((a, b) => a.date < b.date ? -1 : 1);
    const isOverseasChart = activePortfolioAccountType === 'overseas';
    const histByDate = new Map(localSortedHist.map(h => [h.date, h]));
    const reversedHist = [...localSortedHist].reverse();
    const findNearestPrincipal = (beforeDate) =>
      reversedHist.find(h => h.date < beforeDate && cleanNum(h.principal) > 0)?.principal;
    // portfolioStartDate 기준 누적 입출금 — 암묵적 앵커 계산용 (루프 밖에서 1회만 산출)
    let startCumDep = 0;
    for (const d of sortedDeposits) {
      if (d.date > portfolioStartDate) break;
      if (!d.noPrincipal) startCumDep += cleanNum(d.amount);
    }
    for (const w of sortedWithdrawals) {
      if (w.date > portfolioStartDate) break;
      if (!w.noPrincipal) startCumDep -= w.principalDeducted != null ? cleanNum(w.principalDeducted) : cleanNum(w.amount);
    }
    // 이중 계상 감지용: portfolioStartDate 당일 입금 합계(에폭 시작 기준점)와
    // portfolioStartDate 이후 전체 입출금 합계(principal 필드가 post-start 입금을 포함하는지 역산)
    let historyEpochStart = 0;
    let finalPostStartDep = 0;
    if (portfolioStartDate) {
      for (const d of sortedDeposits) {
        if (d.date < portfolioStartDate) continue;
        if (d.date > portfolioStartDate) break;
        if (!d.noPrincipal) historyEpochStart += cleanNum(d.amount);
      }
      for (const w of sortedWithdrawals) {
        if (w.date < portfolioStartDate) continue;
        if (w.date > portfolioStartDate) break;
        if (!w.noPrincipal) historyEpochStart -= w.principalDeducted != null ? cleanNum(w.principalDeducted) : cleanNum(w.amount);
      }
      for (const d of sortedDeposits) {
        if (d.date <= portfolioStartDate) continue;
        if (!d.noPrincipal) finalPostStartDep += cleanNum(d.amount);
      }
      for (const w of sortedWithdrawals) {
        if (w.date <= portfolioStartDate) continue;
        if (!w.noPrincipal) finalPostStartDep -= w.principalDeducted != null ? cleanNum(w.principalDeducted) : cleanNum(w.amount);
      }
    }
    const rawData = dates.map(date => {
      let trueEvalAtDate = 0, retRate = 0;
      // hasReliableEval: trueEvalAtDate가 실제 주가 데이터(또는 사용자 기록)에서 나왔는지 여부.
      // false = hIdx.evalAmount 폴백만 사용 → 해당 날짜는 principalReturnRate를 null로 반환해 차트에서 제외.
      let hasReliableEval = false;
      // 수동 anchor + delta: 사용자가 수동 설정한 원금이 다음 anchor 전까지 입출금 변동분만 반영해 전파.
      const effective = computeEffectivePrincipal(date, localSortedHist, sortedDeposits, sortedWithdrawals, isOverseasChart);
      if (date >= portfolioStartDate) {
        const exactHist = histByDate.get(date);
        if (isOverseasChart) {
          // 해외계좌: USD 주가 이력으로만 계산 — KRW evalAmount/fxRate 완전 미사용
          // ⚠️ accountTwrByDate와 **같은 함수**를 쓴다(overseasUsdEvalAt) — 라인과 % 소스 일치.
          const usdRaw = overseasUsdEvalAt(resolveHoldings(activePortfolio, date).items, date, stockHistoryMap);
          const hasData = usdRaw != null;
          const usdEval = hasData ? usdRaw : 0;
          trueEvalAtDate = usdEval;
          hasReliableEval = hasData;
          const usdPrin = cleanNum(principal);
          if (hasData && usdPrin > 0) retRate = (usdEval - usdPrin) / usdPrin * 100;
        } else if (exactHist) {
          // 종가 확정 기반 재계산값(수량×종가)을 우선 사용, 없으면 저장된 라이브 값 폴백 (추이 표와 동일 소스)
          const cb = activeCloseEvalByDate.get(date);
          const evalForDate = cb != null ? cb : exactHist.evalAmount;
          trueEvalAtDate = evalForDate;
          hasReliableEval = true;
          const histPrin = resolveRecordPrincipal(effective.value, exactHist, date, localSortedHist, principal);
          retRate = histPrin > 0 ? ((evalForDate - histPrin) / histPrin * 100) : 0;
        } else {
          let hasTrueData = false;
          const hIdx = reversedHist.find(h => h.date <= date) || localSortedHist[0];
          const baseEval = hIdx ? hIdx.evalAmount : totals.totalEval;
          const fallbackPrin = cleanNum(hIdx?.principal) > 0 ? cleanNum(hIdx.principal) : (cleanNum(findNearestPrincipal(date)) || cleanNum(principal));
          const basePrin = effective.value != null ? effective.value : fallbackPrin;
          portfolio.forEach(item => {
            if (item.type === 'deposit') { trueEvalAtDate += cleanNum(item.depositAmount); }
            else if (item.type === 'savings') { trueEvalAtDate += savingsEval(item, date); }
            else if (item.code && stockHistoryMap[item.code]) {
              const priceAtDate = getClosestValue(stockHistoryMap[item.code], date);
              if (priceAtDate) { trueEvalAtDate += priceAtDate * item.quantity; hasTrueData = true; }
              else { trueEvalAtDate += cleanNum(item.evalAmount) * (baseEval / (totals.totalEval || 1)); }
            } else { trueEvalAtDate += cleanNum(item.evalAmount) * (baseEval / (totals.totalEval || 1)); }
          });
          if (!hasTrueData && hIdx) trueEvalAtDate = hIdx.evalAmount;
          // hIdx.date <= date: 이 날짜 이전에 기록된 이력(역방향 보간) → 신뢰 가능.
          // hasTrueData 없어도 확정 이력이 있는 계좌(펀드·simple 등)에서 빈 차트 방지.
          hasReliableEval = hasTrueData || (!!hIdx && hIdx.date <= date);
          retRate = basePrin > 0 ? ((trueEvalAtDate - basePrin) / basePrin * 100) : 0;
        }
      }
      let principalAmount = 0;
      if (isOverseasChart) {
        // 해외계좌: USD 기준 — fxRate 미적용. ⚠️ 식을 여기 인라인으로 되돌리지 말 것 —
        // HistoryPanel(추이 표 누적)이 같은 함수를 호출해야 두 화면의 원금·수익금이 일치한다.
        principalAmount = overseasPrincipalAt(date, sortedDeposits, sortedWithdrawals, principal, portfolioStartDate);
      } else if (effective.value != null && effective.value > 0) {
        // 수동 anchor + delta: principalManual 항목 기준
        principalAmount = effective.value;
      } else {
        const initPrin = cleanNum(principal);
        if (initPrin > 0 && date >= portfolioStartDate) {
          // 암묵적 앵커 + 이중 계상 방지:
          // principal 필드가 post-start 입금까지 포함한 누적 총액일 때,
          // (cumDep - startCumDep)을 그대로 더하면 해당 입금이 두 번 계산됨.
          // epochBase = max(historyEpochStart, initPrin - finalPostStartDep) 으로
          // "시작일 시점의 순수 원금"을 역산해 post-start delta와 합산.
          let cumDep = 0;
          for (const d of sortedDeposits) { if (d.date > date) break; if (!d.noPrincipal) cumDep += cleanNum(d.amount); }
          for (const w of sortedWithdrawals) { if (w.date > date) break; if (!w.noPrincipal) cumDep -= w.principalDeducted != null ? cleanNum(w.principalDeducted) : cleanNum(w.amount); }
          const cappedInitPrin = Math.max(0, initPrin - finalPostStartDep);
          const epochBase = Math.max(historyEpochStart, cappedInitPrin);
          principalAmount = epochBase + (cumDep - startCumDep);
          if (principalAmount <= 0) principalAmount = initPrin;
        } else {
          // principal 미설정: 입출금 합산, 없으면 totals.totalInvest 폴백
          for (const d of sortedDeposits) { if (d.date > date) break; if (!d.noPrincipal) principalAmount += cleanNum(d.amount); }
          for (const w of sortedWithdrawals) { if (w.date > date) break; if (!w.noPrincipal) principalAmount -= (w.principalDeducted != null ? cleanNum(w.principalDeducted) : cleanNum(w.amount)); }
          if (principalAmount === 0 && date >= portfolioStartDate) {
            const fallback = totals.totalInvest > 0 ? totals.totalInvest : cleanNum(principal);
            if (fallback > 0) principalAmount = fallback;
          }
        }
      }
      // 나의 수익률: 실제 주가/이력 데이터가 있는 날(hasReliableEval)만 산출.
      // 주가 데이터 없이 hIdx.evalAmount 폴백만 쓰는 날은 null → 차트에서 해당 구간 제외(0% 평탄선 방지).
      const principalReturnRate = (hasReliableEval && principalAmount > 0) ? (trueEvalAtDate - principalAmount) / principalAmount * 100 : null;
      return { date, ...(indexDataMap[date] || {}), evalAmount: trueEvalAtDate, returnRate: retRate, principalAmount, principalReturnRate };
    });
    const zeroBasedData = (rawData.length === 0) ? rawData : (() => {
      const baseItem = rawData.find(item => item.evalAmount > 0) || rawData[0];
      // 지수·비교종목·시장지표 base는 각 시리즈의 조회기간 내 첫 non-null 시점(=조회시작)을 사용한다.
      // 포트폴리오 시리즈만 baseItem(포트폴리오 최초 평가일)을 0% 기준으로 쓰고, 시세 시리즈에
      // baseItem을 쓰면 안 된다 — 포트폴리오 최초 평가일이 조회시작보다 늦을 때 그 늦은 날의 지수값이
      // 0% 기준이 되어 조회시작 지점이 큰 음수(예: KOSPI −70%)로 찍히던 버그(정보패널 라벨·구간
      // 수익률은 조회시작 시점을 base로 쓰므로 라인과 불일치). 또 baseItem 시점에 특정 시리즈 값이
      // 0/null이면(상장 이전·캐시 미수집) 전 구간 rate가 null이 되어 라인이 통째로 사라진다.
      const firstBase = (pk) => rawData.find(d => d[pk] != null && d[pk] > 0)?.[pk] || 0;
      // '나의 수익률' 라인은 **누적 TWR을 조회시작 기준으로 재베이스**한 값이다(평가액 비율 아님).
      // ⚠️ (V(t) ÷ V(시작) − 1)로 되돌리지 말 것 — 입금액이 분자에 통째로 들어가 +747%처럼 부풀고,
      //    실제 손익이 마이너스인 구간이 플러스로 뒤집힌다(이 모드를 고친 이유).
      // 기록일이 아닌 차트 날짜(주말·지수만 있는 날)는 직전 기록일 TWR을 이월(carry-forward).
      // rawData는 dates 순서(날짜 오름차순)라 포인터 1회 순회로 충분하다.
      const twrEntries = [...accountTwrByDate.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1);
      const twrByChartDate = new Map();
      let tIdx = 0, curTwr = null;
      for (const item of rawData) {
        while (tIdx < twrEntries.length && twrEntries[tIdx][0] <= item.date) { curTwr = twrEntries[tIdx][1]; tIdx++; }
        twrByChartDate.set(item.date, curTwr);
      }
      // 누적 실손익도 같은 규칙으로 이월(기록일이 아닌 차트 날짜는 직전 기록일 값) — 선택기간 ₩의 원자재.
      const cpEntries = [...accountCumProfitByDate.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1);
      const cumProfitByChartDate = new Map();
      let cIdx = 0, curCp = null;
      for (const item of rawData) {
        while (cIdx < cpEntries.length && cpEntries[cIdx][0] <= item.date) { curCp = cpEntries[cIdx][1]; cIdx++; }
        cumProfitByChartDate.set(item.date, curCp);
      }
      const baseTwr = twrByChartDate.get(baseItem.date);
      const kospiBase = firstBase('kospiPoint');
      const sp500Base = firstBase('sp500Point');
      const nasdaqBase = firstBase('nasdaqPoint');
      const indBases = {};
      // 금리차는 0·음수도 유효한 기준점이다(firstBase는 양수만 찾는다)
      INDICATOR_CHART_KEYS.forEach(k => { indBases[k] = isSignedIndicator(k) ? (rawData.find(d => d[`${k}Point`] != null)?.[`${k}Point`] ?? null) : firstBase(`${k}Point`); });
      const compBases = compStocks.map((_, ci) => firstBase(`comp${ci + 1}Point`));
      return rawData.map(item => {
        const indRates = {};
        INDICATOR_CHART_KEYS.forEach(k => {
          const basePoint = indBases[k];
          const curPoint = item[`${k}Point`];
          const r = indRateOf(k, curPoint, basePoint);
          if (r != null) indRates[`${k}Rate`] = r;
        });
        return {
          ...item,
          returnRate: (baseItem.evalAmount > 0 && item.evalAmount > 0) ? ((item.evalAmount / baseItem.evalAmount) - 1) * 100 : item.returnRate,
          // 첫 기록 이전 날짜(TWR 미설정)는 null → 라인 미표시(0% 평탄선 방지, 기존 계약 유지).
          principalReturnRate: item.principalReturnRate != null ? rebaseTwr(twrByChartDate.get(item.date), baseTwr) : null,
          // 누적 실손익(Σ dodAbsChange) — 라인과 같은 게이트로 null 처리해 선택기간 ₩이 %와 함께만 나온다.
          cumProfit: item.principalReturnRate != null ? (cumProfitByChartDate.get(item.date) ?? null) : null,
          kospiRate: kospiBase > 0 ? ((item.kospiPoint / kospiBase) - 1) * 100 : 0,
          sp500Rate: sp500Base > 0 ? ((item.sp500Point / sp500Base) - 1) * 100 : 0,
          nasdaqRate: nasdaqBase > 0 ? ((item.nasdaqPoint / nasdaqBase) - 1) * 100 : 0,
          ...Object.fromEntries(compStocks.map((_, ci) => {
            const pk = `comp${ci + 1}Point`;
            const rk = `comp${ci + 1}Rate`;
            const cBase = compBases[ci];
            return [rk, (cBase > 0 && item[pk] != null) ? ((item[pk] / cBase) - 1) * 100 : null];
          })),
          ...indRates,
        };
      });
    })();
    return zeroBasedData.map(item => {
      const scaled = {};
      INDICATOR_CHART_KEYS.forEach(k => {
        const r = item[`${k}Rate`];
        if (r != null) scaled[`${k}RateScaled`] = r * (indicatorScales[k] || 1);
      });
      return { ...item, ...scaled };
    });
  }, [indexDataMap, stockHistoryMap, portfolio, activePortfolio, history, totals.totalEval, totals.totalInvest, principal, portfolioStartDate, indicatorScales, compStocks, depositHistory, depositHistory2, activePortfolioAccountType, avgExchangeRate, marketIndicators, indicatorHistoryMap, activeCloseEvalByDate, accountTwrByDate, accountCumProfitByDate]);
  const finalChartData = useMemo(() => buildAcctChart(filteredDates), [buildAcctChart, filteredDates]);
  // 휴대폰 계좌 「수익률」 — PC 계좌 차트와 같은 행(buildAcctChart)을 계좌 시작일부터 끝까지. 화면을 열 때만 부른다(무겁다).
  //    기간 자르기·재베이스는 utils.buildAcctChartRows(PC finalChartData와 같은 규칙).
  const mobileAcctRet = useCallback(() => {
    const first = history.reduce((m, h) => (h?.date && (!m || h.date < m) ? h.date : m), '');
    const start = portfolioStartDate || first;
    const dates = start ? unifiedDates.filter(d => d >= start) : unifiedDates;
    return { rows: buildAcctChart(dates), twr: accountTwrByDate, usd: activePortfolioAccountType === 'overseas' };
  }, [buildAcctChart, unifiedDates, history, portfolioStartDate, accountTwrByDate, activePortfolioAccountType]);

  // ── 통합 대시보드 계산 ──
  const {
    portfolioSummaries,
    intTotals,
    computedIntHistory,
    intAccountSeriesById,
    intSortedHistory,
    intUnifiedDates,
    intFilteredDates,
    intChartData,
    intMonthlyHistory,
    intTwrCumByDate,
    intCatDonutData,
    intHoldingsDonutData,
    intDepositEvents,
  } = useIntegratedData({
    portfolios, activePortfolioId, portfolio, principal,
    avgExchangeRate, portfolioStartDate, title, marketIndicators,
    history, depositHistory, depositHistory2, intAppliedRange,
    effectiveDateKey, krEffectiveDateKey,
    compStocks, stockHistoryMap, indicatorHistoryMap,
  });


  const { handleImportHistoryJSON } = useIndexImport({
    marketIndices, setMarketIndices, setIndexFetchStatus,
    setStockHistoryMap, setMarketIndicators, setIndicatorHistoryMap, notify,
  });


  const {
    handleChartMouseDown, handleChartMouseMove, handleChartMouseUp, handleChartMouseLeave, handleChartDoubleClick,
    handleIntChartMouseDown, handleIntChartMouseMove, handleIntChartMouseUp, handleIntChartMouseLeave, handleIntChartDoubleClick,
    resetChartSelectionRefs,
  } = useChartInteraction({
    finalChartData, intChartData, compStocks, INDICATOR_CHART_KEYS,
    // ⚠️ 읽기용 state(refAreaLeft/refAreaRight/isDragging)는 넘기지 않는다 — 훅 안 ref가 정본이고,
    //    지연 커밋되는 state를 읽으면 '긴 조회기간에서 드래그가 사라지던' 버그가 되살아난다.
    setIsDragging, setRefAreaLeft, setRefAreaRight,
    setSelectionResult, setHoveredPoint, setAnchorDate,
    setIntIsDragging, setIntRefAreaLeft, setIntRefAreaRight,
    setIntSelectionResult, setIntHoveredPoint, setIntAnchorDate,
  });

  // ── useStockData 훅 ──
  const {
    handleStockBlur,
    handleSingleStockRefresh,
    handleSingleStockRefreshFor,   // 카드 별도 창(비활성 계좌) 전용
    handleAddCompStock,
    handleRemoveCompStock,
    handleAddCompStockCode,
    handleRemoveCompStockCode,
    handleCompStockBlur,
    handleToggleComp,
    handleFetchCompHistory,
    handleForceRefetchComp,
    autoRefreshStockPrices,
    refreshPrices,
    refetchStockHistory,
    histPhase, histPartial, histProgress,
  } = useStockData({
    portfolio, setPortfolio,
    portfolios, setPortfolios,
    activePortfolioAccountType,
    stockHistoryMap, setStockHistoryMap,
    stockFetchStatus, setStockFetchStatus,
    compStocks, setCompStocks,
    stockListingDates, setStockListingDates,
    autoFetchedCodes,
    portfolioRef,
    portfoliosRef,
    marketIndicatorsRef,
    activePortfolioAccountTypeRef,
    activePortfolioIdRef,
    stockHistoryMapRef,
    stockMetaRef,
    stockLoadFailedRef,
    saveStateRef, driveTokenRef, saveAllToDrive,
    chartPeriod, appliedRange,
    setIsLoading, notify,
    setMarketIndices, setIndexFetchStatus,
    marketHolidays,
  });
  refreshPricesRef.current = refreshPrices;

  // 사진으로 새로 넣은 종목(코드 빈칸)의 종목코드를 이름으로 찾아 채우고 시세·이력 스탬프는 단일 갱신에 맡긴다.
  usePhotoCodeFill({
    portfolios, setPortfolios,
    ready: histPhase === 'settled',
    canWrite: () => !ADMIN_VIEW_EMAIL && !adminViewingAsRef.current,
    onFilled: (pid, id, code) => { inheritSharedCategoryFor(pid, id); handleSingleStockRefreshFor(pid, id, code); },
    notify,
  });

  // 안드로이드 「공유」로 받은 캡처 — 부팅 정착 뒤(계좌 데이터가 다 온 뒤) 한 번 꺼낸다(꺼내면서 지움). 관리자 접속 중엔 건드리지 않는다.
  useEffect(() => {
    if (histPhase !== 'settled' || sharedTakenRef.current || ADMIN_VIEW_EMAIL || adminViewingAsRef.current) return;
    sharedTakenRef.current = true;
    const clean = withoutShareParam(window.location.href);
    if (clean != null) { try { window.history.replaceState(window.history.state, '', clean); } catch { /* 주소만 그대로 */ } }
    takeSharedPhotos().then((files) => {
      if (!files.length) return;
      if (mobile.pcView) mobile.setPcView(false);
      setSharedPhotos(files);
    });
  }, [histPhase]);

  // 백필(효과#2)·자동확정은 useStockData **뒤**에 둔다 — 부팅 상태 머신 histPhase(정착 신호)를 게이트로 받기 위해서다.
  // STOCK-first는 Drive 캐시(전 세션 장중 stamp 포함)를 KIS 실제종가 도착 **전에** 보이게 하므로, 백필은 settled에서만,
  // 비가역 확정(자동확정)은 settled && !partial에서만 한다. ⚠️ useHistoryBackfill → useAutoConfirmHistory 순서는 그대로
  // (자동확정은 백필 결과 위에 합성된다 — useAutoConfirmHistory 상단 주석).
  useHistoryBackfill({
    stockHistoryMap, indicatorHistoryMap, marketIndicators,
    portfolioSummaries, portfolios, setPortfolios,
    activePortfolioId, setHistory, effectiveDateKey, krEffectiveDateKey,
    marketHolidays,
    histPhase,
  });

  // 앱 실행 시 자산검증 불일치 라이브 레코드를 '수량×종가로 자동확정' (useHistoryBackfill 뒤에서 합성)
  useAutoConfirmHistory({
    stockHistoryMap, indicatorHistoryMap, marketIndicators,
    portfolios, setPortfolios, effectiveDateKey, krEffectiveDateKey,
    histPhase, histPartial,
  });

  // ── 부팅 시세 갱신 트리거 ──
  // ⚠️ refreshPrices는 portfoliosRef·activePortfolioIdRef·stockHistoryMapRef처럼 **effect로 동기화되는 ref**를
  //    동기적으로 읽는다. loadFromDrive 안의 setState는 DefaultLane이라 렌더와 passive effect가 **다음
  //    매크로태스크들**에서 돌고, 로드 effect의 `await loadFromDrive()` 직후 컨티뉴에이션은 그보다 앞선
  //    마이크로태스크다 → 거기서 직접 부르면 빈 계좌를 읽어 시세를 한 건도 조회하지 않는다.
  //    (setTimeout(0)도 passive effect 태스크보다 먼저 발화할 수 있어 신뢰 불가.) 그래서 첫 갱신은
  //    ref 동기화 effect보다 **뒤에 선언된** 이 effect가 쏘고, 로드 effect는 그 Promise를 받아 기다린다.
  //    resolve에는 Promise를 직접 넘기지 않는다(넘기면 채택돼 '시작' 신호가 '완료'까지 미뤄진다) — 객체로 감싼다.
  // ── 로딩 오버레이 해제 = 이력 패스 정착(histPhase 'settled') ──
  // ⚠️ 'settled'만 보고 닫으면 안 된다 — 그 값은 부팅 뒤에도 갱신마다 refreshing↔settled를 오가고,
  //    관리자 impersonation 진입처럼 **리로드 없이** 오버레이를 다시 켜는 경로에서는 이전 세션의 'settled'가
  //    그대로 남아 있어 로드가 시작되기도 전에 팝업이 닫힌다. 그래서 이번 부팅이 정착을 기다리는 중인지
  //    (로드 effect가 세우는) awaitingSettleRef로 게이팅하고, 닫을 때 내린다.
  const awaitingSettleRef = useRef(false);
  useEffect(() => {
    if (!awaitingSettleRef.current) return;
    if (histPhase !== 'settled') return;
    awaitingSettleRef.current = false;
    setIsInitialLoading(false);
  }, [histPhase]);
  const dismissInitialLoading = () => { awaitingSettleRef.current = false; setIsInitialLoading(false); };
  // 인트로 막대 클릭 = 영상 정지 + 대시보드('계속 사용하기'와 같다). 단 Drive 계좌 로드 전('loading')이면
  // 빈 대시보드를 보이지 않고 로딩 팝업을 거쳐, 로드가 끝나는 즉시(histPhase가 'loading'을 벗어나면) 닫는다.
  const handleIntroToDashboard = () => {
    setIntroPlaying(false);
    if (histPhase === 'loading') introToDashRef.current = true;
    else dismissInitialLoading();
  };
  useEffect(() => {
    if (!introToDashRef.current || histPhase === 'loading') return;
    introToDashRef.current = false;
    dismissInitialLoading();
  }, [histPhase]);

  const [bootRefreshSeq, setBootRefreshSeq] = useState(0);
  const bootRefreshResolveRef = useRef<((v: { run: Promise<void> }) => void) | null>(null);
  useEffect(() => {
    if (bootRefreshSeq === 0) return;
    const run = refreshPrices();
    const resolve = bootRefreshResolveRef.current;
    bootRefreshResolveRef.current = null;
    resolve?.({ run });
  }, [bootRefreshSeq]);

  // 계좌 탭 전환 시 현재가 자동 갱신, 자동 기록 ref 초기화
  useEffect(() => {
    autoFundHistoryRef.current = null;
    if (!didSwitchPortfolioRef.current) { didSwitchPortfolioRef.current = true; return; }
    // 부팅 중(applyStateData의 null→복원 id 전환)에는 쏘지 않는다 — 첫 갱신은 위 bootRefreshSeq 트리거
    // 한 곳이 맡는다(과거엔 여기서 1회 더 나가 KIS 동시 요청이 배가됐다). 사용자 전환은 종전대로.
    if (isInitialLoad.current) return;
    refreshPrices();
  }, [activePortfolioId]);



  const handleSort = (key) => {
    if (key === null) {
      setSortConfig({ key: null, direction: 1 });
      setPortfolio(prev => {
        const stocks = [...prev.filter(p => p.type === 'stock')];
        const rest = prev.filter(p => p.type !== 'stock');
        stocks.sort((a, b) => {
          const ia = CATEGORY_DISPLAY_ORDER.indexOf(a.category);
          const ib = CATEGORY_DISPLAY_ORDER.indexOf(b.category);
          const ra = ia === -1 ? CATEGORY_DISPLAY_ORDER.length : ia;
          const rb = ib === -1 ? CATEGORY_DISPLAY_ORDER.length : ib;
          return ra - rb;
        });
        return [...stocks, ...rest];
      });
      return;
    }
    let dir = sortConfig.key === key ? -sortConfig.direction : 1;
    setSortConfig({ key, direction: dir });
    setPortfolio(prev => {
      const stocks = [...prev.filter(p => p.type === 'stock')];
      const funds = prev.filter(p => p.type === 'fund');
      const savings = prev.filter(p => p.type === 'savings');
      const deposits = prev.filter(p => p.type === 'deposit');
      let tInv = 0, tEvl = 0;
      prev.forEach(item => {
        if (item.type === 'deposit') { tInv += cleanNum(item.depositAmount); tEvl += cleanNum(item.depositAmount); }
        else { tInv += cleanNum(item.purchasePrice) * cleanNum(item.quantity); tEvl += (isManualCashRow(item, activePortfolioAccountType) ? manualCashEval(item) : cleanNum(item.currentPrice) * cleanNum(item.quantity)); }
      });
      stocks.sort((a, b) => {
        const getVal = (item, k) => {
          // 수동 현금 행은 수량 1 · 단가 = 투자금액이라 현재가 자리에 투자금액을 둔다(평가금액 정렬이 화면과 같게).
          const cP = isManualCashRow(item, activePortfolioAccountType) ? manualCashEval(item) : cleanNum(item.currentPrice), pP = cleanNum(item.purchasePrice), qty = cleanNum(item.quantity);
          if (k === 'investAmount') return pP * qty;
          if (k === 'evalAmount') return cP * qty;
          if (k === 'profit') return (cP - pP) * qty;
          if (k === 'returnRate') return (pP * qty) > 0 ? ((cP - pP) * qty) / (pP * qty) : 0;
          if (k === 'investRatio') return tInv > 0 ? (pP * qty) / tInv : 0;
          if (k === 'evalRatio') return tEvl > 0 ? (cP * qty) / tEvl : 0;
          if (k === 'userCategory') return groupCategoryOf(item, 'user', totals.sharedUserCats);
          return item[k] || 0;
        };
        let vA = getVal(a, key), vB = getVal(b, key);
        if (typeof vA === 'string') return vA.localeCompare(vB) * dir;
        return (vA - vB) * dir;
      });
      return [...stocks, ...funds, ...savings, ...deposits];
    });
  };

  const handleRebalanceSort = (key, forcedDir) => setRebalanceSortConfigMap(prev => {
    const cur = prev[activePortfolioId] ?? { key: null, direction: 1 };
    const direction = forcedDir != null ? forcedDir : (cur.key === key ? -cur.direction : 1);
    return { ...prev, [activePortfolioId]: { key, direction } };
  });
  const handleDepositSort = (key) => setDepositSortConfig(prev => ({ key, direction: prev.key === key ? -prev.direction : 1 }));
  const handleDepositSort2 = (key) => setDepositSortConfig2(prev => ({ key, direction: prev.key === key ? -prev.direction : 1 }));

  // ── 리밸런싱 목표비중 → 메모 달력 자동 기록 ──
  // 리밸런싱 표 '목표(%)' 열 헤더의 날짜(settings.targetDate) 칸에 그 시점 목표 비중 스냅샷을 남긴다.
  // (날짜, portfolioId)당 1건 upsert. 상세 규약·회귀 주의는 CLAUDE.md 전용 섹션 참조.
  useEffect(() => { calendarMemosRef.current = calendarMemos; }, [calendarMemos]);

  // ⚠️ 실제 계산은 utils의 순수 함수(buildRebalTargetEntryFrom)가 한다 — 카드 별도 창이 **자기
  //    화면 값**으로 같은 엔트리를 만들어 보내야 '기록 = 화면 표 1:1'이 지켜지기 때문이다.
  //    여기(앱 탭)는 활성 계좌 스코프를 그 함수에 그대로 넘기는 얇은 래퍼다.
  const buildRebalTargetEntry = (overrideDate) => buildRebalTargetEntryFrom({
    portfolioId: activePortfolio?.id,
    accountName: title || activePortfolio?.name,
    accountType: activePortfolioAccountType,
    deletedAt: activePortfolio?.deletedAt,
    settings,
    rebalanceData,
    rebalanceSortConfig,
    rebalExtraQty,
    overrideDate,
  });

  // ⚠️ effect가 아니라 **렌더 중 대입**이다 — blur(setState)와 click 사이에 passive effect가
  //    flush된다는 보장에 기대지 않기 위해서다(이 ref는 이벤트 핸들러·타이머에서만 읽힌다).
  // ⚠️ 이 한 줄이 인앱 메모 달력 목표비중 자동 기록의 **유일한 배선**이다. 없으면
  //    commitRebalTargetSnapshot의 `built`가 항상 undefined가 되어 트리거 4계열(뷰 이탈·저장 3핸들러·
  //    종료 커밋·날짜 디바운스)이 전부 조용히 no-op이 되고, '즉시 기록' 칩은 언제나 '기록 불가'를
  //    표시하며 dirty 플래그가 영구히 남는다. RebalancingPanel은 이 ref를 모르므로(FlowBoard/
  //    BacktestPage의 flushRef prop과 달리) 등록자가 여기밖에 없다.
  //    ⚠️ 실제로 utils 추출 리팩터링에서 이 줄이 소실된 적이 있다 — undefcheck·scopecheck·esbuild
  //    어느 것도 못 잡는다(선언은 살아 있고 참조만 0이 된다). verify:card-window #G24가 단언한다.
  rebalCommitRef.current = buildRebalTargetEntry;

  const sameRebalEntry = sameRebalTargetEntry;   // utils 공유 — 창 경로와 판정이 갈리지 않게

  const commitRebalTargetSnapshot = (overrideDate?: string) => {
    // ⚠️ 예외 격리 필수 — 이 함수는 저장·앱닫기·탭전환 임계 경로의 첫 줄에서 동기 호출된다.
    // 여기서 던지면 window.close()·switchToPortfolio에 도달하지 못해 앱이 멈춘 것처럼 보인다.
    try {
      const pid = activePortfolioIdRef.current;
      if (!pid || !rebalTargetDirtyRef.current[pid]) return null;
      const built = rebalCommitRef.current?.(overrideDate);
      if (!built || built.entry.portfolioId !== pid) return null; // 날짜 미지정 등 → dirty 유지
      const { dayKey, entry } = built;
      // ⚠️ upsert는 utils 공유 함수 — 창 경로(saveTargetSnapshot)와 키·승계 규약이 갈리면
      //    같은 날짜에 기록이 둘 생기거나 칩 key가 흔들린다.
      const next = upsertRebalTargetMemo(calendarMemosRef.current, dayKey, entry, generateId(), Date.now());
      if (!next) {
        delete rebalTargetDirtyRef.current[pid]; // 기록할 내용이 없으니 dirty도 해제(무한 재시도 방지)
        return null;
      }
      calendarMemosRef.current = next;
      setCalendarMemos(next);
      delete rebalTargetDirtyRef.current[pid];
      return next;
    } catch (e) {
      console.warn('[rebalTarget] 목표비중 기록 실패 — 저장/종료/전환은 계속 진행', e);
      return null;
    }
  };

  // 대기 중인 날짜 디바운스 타이머를 회수해 커밋에 태운다(중복 발화 방지). 계좌가 바뀌었으면 폐기.
  const flushRebalTargetSnapshot = () => {
    const pending = rebalDateTimerRef.current;
    let date;
    if (pending) {
      clearTimeout(pending.t);
      rebalDateTimerRef.current = null;
      if (pending.pid === activePortfolioIdRef.current) date = pending.date;
    }
    return commitRebalTargetSnapshot(date);
  };

  // 리밸런싱 패널의 목표 관련 변경 통지(값이 실제 바뀐 편집만 도달). date가 오면 날짜 변경.
  const handleTargetEdited = (opts?: { date?: string }) => {
    const pid = activePortfolioIdRef.current;
    if (!pid) return;
    rebalTargetDirtyRef.current[pid] = true;
    const date = opts?.date;
    if (!date) return;
    // 날짜 변경은 즉시 기록이 기대되지만, 피커에서 여러 날짜를 연속 클릭하면 클릭한 날짜마다
    // 기록이 잔재한다(이전 날짜 기록은 자동 삭제하지 않는 규약) → 디바운스로 마지막 선택만 남긴다.
    if (rebalDateTimerRef.current) clearTimeout(rebalDateTimerRef.current.t);
    rebalDateTimerRef.current = { pid, date, t: setTimeout(() => {
      rebalDateTimerRef.current = null;
      if (pid !== activePortfolioIdRef.current) return; // 800ms 사이 계좌가 바뀌었으면 폐기
      commitRebalTargetSnapshot(date);
    }, 800) };
  };

  // 목표 날짜 칸 **왼쪽 여백 클릭 = 즉시 기록**(사용자 명시 액션).
  // ⚠️ 과거엔 기록을 남기는 통로가 '날짜를 다시 커밋해 dirty를 세우는' 우회로뿐이었고(칩 더블클릭 →
  //    직접 입력 → blur), 그 **첫 클릭이 네이티브 피커를 함께 열어** 두 번째 클릭이 피커의 날짜 칸에
  //    떨어져 엉뚱한 날짜로 바뀌었다. 저장 경로를 칩 왼쪽 구역으로 분리한 것이 이 핸들러다.
  // ⚠️ dirty 여부와 무관하게 기록한다 — dirty는 '값이 실제 바뀐 편집'에서만 서므로, 목표는 그대로고
  //    시세·수량만 움직인 지금 상태를 남기고 싶을 때 기존 경로로는 아무 일도 일어나지 않는다.
  // ⚠️ 반환값은 패널의 **인라인 피드백 전용**이다(알림 최소화 정책 — 성공 notify 금지, 화면 변화가 피드백).
  const handleTargetSaveNow = () => {
    const pid = activePortfolioIdRef.current;
    if (!pid) return 'fail';
    // 대기 중인 날짜 디바운스가 있으면 그 날짜가 기록 대상이다(flush가 아래에서 회수해 커밋에 태운다).
    const pending = rebalDateTimerRef.current;
    const dayKey = (pending && pending.pid === pid ? pending.date : '') || settings?.targetDate;
    // '헤더에 보이는 날짜 = 기록 날짜' 불변식 — 오늘로 폴백하지 않는다(빌드와 같은 유효성 검사).
    if (!isValidIsoDate(dayKey)) return 'nodate';
    const yr = parseInt(dayKey.slice(0, 4), 10);
    if (yr < 1900 || yr > 2999) return 'nodate';
    const wasDirty = !!rebalTargetDirtyRef.current[pid];
    rebalTargetDirtyRef.current[pid] = true;
    const next = flushRebalTargetSnapshot();
    if (next) return 'saved';
    // 커밋이 null인 경우는 둘 — ① 내용이 같아 기록할 게 없음(dirty 해제됨) ② 빌드 실패(dirty 잔존).
    if (rebalTargetDirtyRef.current[pid]) {
      if (!wasDirty) delete rebalTargetDirtyRef.current[pid]; // 명시 저장이 실패했으면 dirty도 원상 복구
      return 'fail';
    }
    return 'nochange';
  };

  // ── 분할 계산기 사용 이력 (쓰기) ──
  // ⚠️ 기록은 사용자가 계산기의 기록 버튼을 눌렀을 때만 일어난다(사용자 확정 2026-09).
  //    자동 기록이면 '얼마에 사면 될까'를 훑어보려 연 종목까지 쌓여 실제 주문 기록을 못 찾는다.
  // ⚠️ 날짜는 **getTodayKST()** — new Date().toISOString()(UTC)은 한국 00:00~09:00에 어제 칸에
  //    꽂힌다(투자 기록의 새 메모 추가가 실제로 그 버그를 냈다 — InvestmentNotesPanel.addNote).
  // ⚠️ 저장 위치는 calendarMemos 재사용이라 **영속화 신규 지점이 0곳**이다 — portfolioStructureKey의
  //    JSON.stringify(calendarMemos)가 지문을 올려 Drive STATE 저장이 자동으로 트리거된다.
  // 반환은 계산기 타이틀바의 인라인 플래시 전용('saved' | 'nochange' | 'fail').
  const writeLadderTrade = (pid, meta, input) => {
    try {
      if (!pid) return 'fail';
      const trade = buildLadderTrade(input);
      if (!trade) return 'fail';
      const dayKey = getTodayKST();
      if (!isValidIsoDate(dayKey)) return 'fail';
      const next = upsertLadderTradeMemo(
        calendarMemosRef.current, dayKey,
        { portfolioId: pid, accountName: meta?.accountName, currency: meta?.currency },
        trade, generateId(), Date.now(),
      );
      if (!next) return 'nochange';
      // ⚠️ 미러 ref도 **동기** 갱신 — setCalendarMemos는 비동기라, 같은 tick에 이어지는 커밋
      //    (다른 종목 기록·목표비중 스냅샷)이 옛 값을 통째로 교체하면 방금 쓴 기록이 사라진다.
      calendarMemosRef.current = next;
      setCalendarMemos(next);
      return 'saved';
    } catch (e) {
      console.warn('[ladderLog] 계산기 이력 기록 실패', e);
      return 'fail';
    }
  };

  // 인앱 계산기의 기록 버튼 — 활성 계좌 스코프를 붙인 얇은 래퍼.
  const handleLadderLog = (payload) => writeLadderTrade(
    activePortfolioIdRef.current,
    { accountName: title || activePortfolio?.name, currency: activePortfolioAccountType === 'overseas' ? 'USD' : 'KRW' },
    payload,
  );

  // 기록 1건 삭제 — 달력 칩을 띄우지 않으므로(사용자 확정) 복원 모달이 유일한 삭제 경로다.
  const handleDeleteLadderTrade = (dayKey, tradeKey) => {
    try {
      const pid = activePortfolioIdRef.current;
      if (!pid) return false;
      const next = deleteLadderTrade(calendarMemosRef.current, dayKey, pid, tradeKey);
      if (!next) return false;
      calendarMemosRef.current = next;
      setCalendarMemos(next);
      return true;
    } catch (e) {
      console.warn('[ladderLog] 계산기 이력 삭제 실패', e);
      return false;
    }
  };

  // ── 과거 목표비중 복원 (읽기 방향) ──
  // 활성 계좌의 rebalTarget 스냅샷 목록(최신 우선). 리밸런싱 표 목표 열의 📅 아이콘이 소비한다.
  const rebalTargetSnapshots = useMemo(
    () => listRebalTargetSnapshots(calendarMemos, activePortfolioId),
    [calendarMemos, activePortfolioId],
  );
  // 같은 창이 함께 보여 주는 계산기 이력(날짜 내림차순) — 두 기록은 날짜가 달라(목표비중은
  // settings.targetDate, 계산기는 기록한 날) 모달이 합집합으로 리스트를 만든다.
  const ladderLogs = useMemo(
    () => listLadderLogs(calendarMemos, activePortfolioId),
    [calendarMemos, activePortfolioId],
  );

  // 복원 적용 후 통지. **복원 자체는 calendarMemos에 아무것도 쓰지 않는다**(순수 읽기).
  // ⚠️ dirty를 세우는 조건이 이 기능의 안전장치 전부다. 커밋은 **소스 날짜가 아니라 헤더 날짜**
  //    (`settings.targetDate`)에 쓰이고, upsert는 `(kind, portfolioId)`만 보고 그 날짜 기록을
  //    **통째로 교체**한다(`commitRebalTargetSnapshot`). 그러므로 **헤더 날짜에 이 계좌 기록이 이미
  //    있으면 절대 dirty를 세우면 안 된다** — 그 원본이 복원값 + 오늘 수량·평가금으로 덮여
  //    "그날 이 비중을 목표로 삼았다"는 **거짓 이력**이 되고, calendarMemos는 백업 복원 sticky라
  //    되살릴 수 없다. 기록은 언제나 헤더 날짜에 만들어지므로 '헤더에 기록 있음'이 오히려 기본 상태다.
  //    → 기록은 **헤더 날짜가 빈 날일 때만** 남긴다(그때는 파괴할 원본이 없다).
  //    사용자가 복원을 이력으로 남기고 싶으면 헤더 날짜를 기록 없는 날로 바꾸면 된다
  //    ('헤더에 보이는 날짜 = 기록 날짜' 불변식 그대로. 모달이 이 상태를 앰버로 사전 고지한다).
  // ⚠️ 기존 dirty를 **지우지 말 것** — 복원과 무관한 대기 중 편집까지 소각돼 그 날짜 기록이 영영 안 생긴다.
  const handleTargetRestored = (opts) => {
    const pid = activePortfolioIdRef.current;
    if (!pid || !opts || opts.portfolioId !== pid) return;
    const headerDate = settings?.targetDate;
    if (!headerDate || !opts.dayKey || headerDate === opts.dayKey) return;
    const headerArr = calendarMemosRef.current?.[headerDate];
    if (Array.isArray(headerArr) && headerArr.some(m => m?.kind === 'rebalTarget' && m.portfolioId === pid)) return;
    rebalTargetDirtyRef.current[pid] = true;
  };

  // 계좌 뷰를 떠나기 직전 커밋 — 탭/드롭다운/통합 대시보드 진입이 모두 이 래퍼를 경유한다.
  // ⚠️ usePortfolioState에 넘기는 원본 setShowIntegratedDashboard는 래핑하지 않는다(계좌 삭제 등 내부 흐름).
  const switchToPortfolioWithSnapshot = (id) => { flushRebalTargetSnapshot(); switchToPortfolio(id); };
  const goIntegratedDashboard = (v) => { if (v) flushRebalTargetSnapshot(); setShowIntegratedDashboard(v); };

  // 종료 계열 저장(pagehide·visibilitychange hidden·비활동 로그아웃) 직전에 useDriveSync가 동기 호출.
  // ⚠️ 언로드 중에는 리렌더가 보장되지 않아 setCalendarMemos만으로는 저장 payload에 안 실린다 →
  //    반환값을 그대로 스냅샷에 병합시키고, portfolioUpdatedAt을 올려 STATE 저장 가드를 통과시킨다.
  rebalExitCommitRef.current = () => {
    const next = flushRebalTargetSnapshot();
    if (!next) return null;
    const ts = Date.now();
    portfolioUpdatedAtRef.current = ts;
    // ⚠️ saveStateRef도 **동기 갱신** — 반환값 병합만으로는 부족하다. pagehide 시점에 이미 저장이
    // 진행 중이면 saveAllToDrive가 조기 반환하며 pendingSaveRef에 saveStateRef.current를 담는데,
    // 언로드라 리렌더가 없어 그 값이 기록 없는 옛 스냅샷이면 그대로 유실된다. 또 visibilitychange가
    // dirty를 먼저 소진한 뒤 pagehide가 발화하는 순서에서도 이 갱신이 기록을 살려 둔다.
    saveStateRef.current = { ...saveStateRef.current, calendarMemos: next, portfolioUpdatedAt: ts };
    return { calendarMemos: next, portfolioUpdatedAt: ts };
  };

  // ── 자금 흐름도 커밋 회수 ──
  // FlowBoard는 편집을 **로컬 사본**에 모으고 idle(2.5초)·보드 닫기·종료 시점에만 App state로
  // 승격한다. 드래그/타이핑마다 setFlowMaps를 하면 ① portfolioStructureKey가 전 계좌를 매 프레임
  // 재직렬화하고 ② 제스처마다 Drive 저장(STATE+VERSION+STOCK+MARKET = HTTP 8회 + 종목 2년치
  // 일봉 전량 재업로드)이 나간다. 여기서 그 미승격 편집을 동기 회수한다.
  // ⚠️ flowFlushRef는 FlowBoard가 마운트 시 등록하고 **언마운트 시 null로 되돌린다**
  //    (ErrorBoundary fallback·게이팅 OFF 포함) → 죽은 클로저가 낡은 값을 Drive에 쓰는 것을 막는다.
  const flowFlushRef = useRef<(() => any[] | null) | null>(null);
  const flushFlowSnapshot = () => {
    let next: any[] | null = null;
    try { next = flowFlushRef.current?.() ?? null; } catch { next = null; }
    if (!next) return null;
    setFlowMaps(next);
    return next;
  };

  // ⚠️ 미저장 편집이 없으면 반드시 null — 항상 truthy를 반환하면 alt-tab마다 4파일 write가 강제된다.
  flowExitCommitRef.current = () => {
    const next = flushFlowSnapshot();
    if (!next) return null;
    const ts = Date.now();
    portfolioUpdatedAtRef.current = ts;
    // saveStateRef 동기 갱신 — 언로드 중에는 리렌더가 없어 setFlowMaps만으로는 payload에 안 실린다.
    saveStateRef.current = { ...saveStateRef.current, flowMaps: next, portfolioUpdatedAt: ts };
    return { flowMaps: next, portfolioUpdatedAt: ts };
  };

  // ── 백테스트 커밋 회수 (흐름도와 동일 규약) ──
  // BacktestPage도 편집을 로컬 사본에 모으고 idle(2.5초)·닫기·언마운트에만 승격한다. 목표금액·
  // 기간을 타이핑할 때마다 setBacktestScenarios를 하면 글자마다 Drive 4파일 write가 나간다.
  const backtestFlushRef = useRef<(() => any[] | null) | null>(null);
  const flushBacktestSnapshot = () => {
    let next: any[] | null = null;
    try { next = backtestFlushRef.current?.() ?? null; } catch { next = null; }
    if (!next) return null;
    setBacktestScenarios(next);
    return next;
  };

  // ⚠️ 미저장 편집이 없으면 반드시 null — 항상 truthy를 반환하면 alt-tab마다 4파일 write가 강제된다.
  const backtestExitCommitRef = useRef<(() => any) | null>(null);
  backtestExitCommitRef.current = () => {
    const next = flushBacktestSnapshot();
    if (!next) return null;
    const ts = Date.now();
    portfolioUpdatedAtRef.current = ts;
    // saveStateRef 동기 갱신 — 언로드 중에는 리렌더가 없어 setBacktestScenarios만으로는 payload에 안 실린다.
    saveStateRef.current = { ...saveStateRef.current, backtestScenarios: next, portfolioUpdatedAt: ts };
    return { backtestScenarios: next, portfolioUpdatedAt: ts };
  };

  // ── 가계부 커밋 회수 (흐름도·백테스트와 동일 규약) ──
  // LedgerPage도 편집을 로컬 사본에 모으고 idle(2.5초)·언마운트·pagehide에만 승격한다.
  // ⚠️ ledgerFlushRef는 LedgerPage가 마운트 시 등록하고 **언마운트 시 null로 되돌린다**.
  const ledgerFlushRef = useRef<(() => any[] | null) | null>(null);
  const flushLedgerSnapshot = () => {
    let next: any[] | null = null;
    try { next = ledgerFlushRef.current?.() ?? null; } catch { next = null; }
    if (!next) return null;
    setLedgerBooks(next);
    return next;
  };

  // ⚠️ 미저장 편집이 없으면 반드시 null — 항상 truthy를 반환하면 alt-tab마다 4파일 write가 강제된다.
  const ledgerExitCommitRef = useRef<(() => any) | null>(null);
  ledgerExitCommitRef.current = () => {
    const next = flushLedgerSnapshot();
    if (!next) return null;
    const ts = Date.now();
    portfolioUpdatedAtRef.current = ts;
    // saveStateRef 동기 갱신 — 언로드 중에는 리렌더가 없어 setLedgerBooks만으로는 payload에 안 실린다.
    saveStateRef.current = { ...saveStateRef.current, ledgerBooks: next, portfolioUpdatedAt: ts };
    return { ledgerBooks: next, portfolioUpdatedAt: ts };
  };

  // 종료 커밋 합성 — 슬롯이 하나뿐이라 리밸런싱·흐름도·백테스트·가계부 커밋을 여기서 합친다.
  // ⚠️ 반환 키(calendarMemos / flowMaps / backtestScenarios)가 겹치지 않아 병합 순서는 무관하고, 셋 모두
  //    portfolioUpdatedAtRef와 saveStateRef를 동기 갱신하므로 뒤 커밋이 앞 커밋을 지우지 않는다.
  // ⚠️ 전부 없으면 반드시 **null**을 반환할 것 — 항상 truthy를 반환하면 alt-tab·탭 닫기마다
  //    STATE+VERSION+STOCK+MARKET 4파일 write가 무조건 강제된다(커밋할 게 없다는 신호가 소실).
  exitCommitRef.current = () => {
    let r: any = null, f: any = null, b: any = null, lg: any = null;
    try { r = rebalExitCommitRef.current?.() ?? null; } catch { r = null; }
    try { f = flowExitCommitRef.current?.() ?? null; } catch { f = null; }
    try { b = backtestExitCommitRef.current?.() ?? null; } catch { b = null; }
    try { lg = ledgerExitCommitRef.current?.() ?? null; } catch { lg = null; }
    if (!r && !f && !b && !lg) return null;
    return { ...(r || {}), ...(f || {}), ...(b || {}), ...(lg || {}) };
  };

  // 여러 기기 동시 사용 — 합치기 전에 보드 3종의 미승격 편집을 올린다(오래 든 사본이 받은 내용을 덮지 않게) · 받은 내용 넣기
  syncHostRef.current = {
    prepare: () => {
      try { flowExitCommitRef.current?.(); } catch {}
      try { backtestExitCommitRef.current?.(); } catch {}
      try { ledgerExitCommitRef.current?.(); } catch {}
    },
    apply: applySyncState,
  };

  // 메모 달력 날짜 칸의 자산 스냅샷(총자산/일간/누적) 클릭 → 그날의 '계좌별 현황'.
  // ⚠️ 통합 대시보드 추이표 팝업(IntegratedDashboard가 utils를 직접 import)과 **같은 함수**를 쓴다 —
  //    달력 쪽에서 따로 계산하도록 되돌리면 같은 날짜에 두 화면의 소계가 갈린다.
  // ⚠️ 값 복사가 아니라 **호출마다 재계산**한다(달력 패드의 '앵커 + 라이브 재조회' 계약과 동일) —
  //    스냅샷을 들고 있으면 시세·계좌 변경 뒤에도 팝업만 옛 값을 보여준다.
  const buildHistDetail = useCallback((date) => buildHistDetailRows({
    date,
    portfolios: allPortfoliosForDividend,
    portfolioSummaries,
    accountSeriesById: intAccountSeriesById,
    realtimeDate: intMonthlyHistory.length > 0 ? intMonthlyHistory[0].date : '',
    liveTotalEval: intTotals?.totalEval,
    activePortfolioId,
    activeHistory: history,
  }), [allPortfoliosForDividend, portfolioSummaries, intAccountSeriesById, intMonthlyHistory, intTotals?.totalEval, activePortfolioId, history]);

  // ── 메모 달력 '별도 브라우저 창' 브릿지 (`/?calendarWindow=1`) ──────────────────────────────
  // 새 창은 로그인·Drive 없이 postMessage로만 동작하는 뷰어/에디터다. 저장은 전부 이 탭을 경유해
  // 기존 STATE 저장 경로로 흐른다 → **writer는 끝까지 이 탭 하나**.
  // ⚠️ 새 창에서 앱을 통째로 부팅하는 방식으로 바꾸지 말 것(상세 근거: CalendarWindow.tsx 상단).
  const calWinRef = useRef(null);
  // 새 창에서 열려 있는 '계좌별 현황' 패드의 날짜(없으면 null = 구독 해제). 그 창은 App을
  // 마운트하지 않고 잘린 원장만 받으므로 스스로 계산할 수 없다 → 이 탭이 계산해 밀어 준다.
  const calWinDetailDateRef = useRef(null);
  // ⚠️ **렌더 중 대입**(핸들러·effect에서만 읽는다) — message 핸들러 effect의 deps는
  //    [updateInvestmentNotesFor] 하나라, buildHistDetail을 그대로 클로저로 잡으면 그 함수가
  //    언젠가 useCallback으로 감싸이는 순간 핸들러가 마운트 시점 값에 얼어붙어 **영구히 낡은
  //    행**을 응답한다(rebalCommitRef·flowFlushRef와 동일 패턴).
  const histDetailFnRef = useRef(null);
  histDetailFnRef.current = buildHistDetail;
  const [calWinNonce, setCalWinNonce] = useState(0);   // ready/재입양 시 전체 재전송 트리거
  const [calWinBlocked, setCalWinBlocked] = useState(false);
  const postToCalWin = (msg) => {
    const w = calWinRef.current;
    if (!w || w.closed) return;
    try { w.postMessage(msg, window.location.origin); } catch {}
  };
  // 메모 달력 🔄 수량 변경 패드의 '종가' 열 — 수량이 바뀐 종목·날짜만 담은 작은 맵(인앱 prop + calendar:live).
  // ⚠️ 달력이 닫혀 있고 새 창도 붙은 적 없으면 계산하지 않는다(시세 갱신마다 전 스냅샷 diff를 돌 이유가 없다).
  const calQtyCloses = useMemo(
    () => ((showCalendarModal || mobileCalOpen || calWinNonce > 0) ? buildQtyCloseMap(portfolios, stockHistoryMap, indicatorHistoryMap) : {}),
    [showCalendarModal, mobileCalOpen, calWinNonce, portfolios, stockHistoryMap, indicatorHistoryMap]);
  // 새 창이 실제로 읽는 계좌 필드만 투영. 시세 갱신마다 portfolios 배열이 새로 생기므로
  // ⚠️ 전송은 **지문**으로 게이팅한다 — 지문 없이 보내면 보유 스냅샷 전량이 수십 초마다 복제된다.
  const calWinAccounts = useMemo(() => (portfolios || []).map(p => ({
    id: p.id, name: p.name, accountType: p.accountType, deletedAt: p.deletedAt,
    baselineDate: p.baselineDate,
    investmentNotes: p.investmentNotes || [],
    holdingSnapshots: p.holdingSnapshots || [],
    // 메모 달력 '종목 이관(MOVE)' 칩 소스 — transfer 태그가 붙은 원장 행만 투영한다.
    // ⚠️ 잘린 원장이다. CalendarModal은 이 두 배열을 오직 collectTransferRows로만 읽으므로
    //    동작이 동일하지만, 새 창 쪽에서 입출금 원장 전체가 필요한 소비자를 추가하면 안 된다
    //    (전량 복제하면 시세 갱신마다 원장이 통째로 postMessage로 나간다).
    depositHistory: (p.depositHistory || []).filter(r => r && r.transfer),
    depositHistory2: (p.depositHistory2 || []).filter(r => r && r.transfer),
  })), [portfolios]);
  // ⚠️ 투자기록은 본문까지, 스냅샷은 snapshotCompositionKey까지 담는다 — 건수만 보면 '본문만 수정',
  //    '같은 날짜 스냅샷의 수량만 수정'이 새 창에 반영되지 않는다(portfolioStructureKey와 동일 이유).
  // ⚠️ 새 창이 한 번이라도 붙기 전(nonce 0)에는 계산 자체를 건너뛴다 — snapshotCompositionKey를
  //    전 스냅샷에 도는 비용을 시세 갱신마다 치를 이유가 없다(대다수 세션은 새 창을 안 쓴다).
  const calWinAccountsKey = useMemo(() => (calWinNonce === 0 ? '' : JSON.stringify((portfolios || []).map(p => [
    p.id, p.name || '', p.accountType || '', p.deletedAt || '', p.baselineDate || '',
    (p.investmentNotes || []).map(n => `${n?.id}:${n?.date}:${n?.content || ''}`).join('|'),
    (p.holdingSnapshots || []).map(s => `${s.date}:${s.kind}:${snapshotCompositionKey(s.items || [])}`).join('|'),
    // 이관 기록 — 없으면 새 창의 MOVE 칩이 갱신되지 않는다(위 두 지문과 동일 이유)
    collectTransferRows(p).map(r => `${r.date}:${r.rowId}:${r.role}`).join('|'),
  ]))), [portfolios, calWinNonce]);

  useEffect(() => {
    postToCalWin({ type: 'calendar:accounts', accounts: calWinAccounts, activePortfolioId, holidays: marketHolidays });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calWinAccountsKey, activePortfolioId, marketHolidays, calWinNonce]);

  useEffect(() => {
    postToCalWin({
      type: 'calendar:live',
      memos: calendarMemos,
      metricsHistory: intMonthlyHistory,
      todayReturnRate: intTotals.returnRate,
      fxHistory: indicatorHistoryMap?.usdkrw,
      us10yHistory: indicatorHistoryMap?.us10y,
      liveFx: marketIndicators?.usdkrw,
      liveUs10y: marketIndicators?.us10y,
      // ⚠️ payload와 deps **양쪽**에 넣을 것 — 한쪽만 하면 새 창이 토글 변경을 놓친다.
      hideAmounts,
      // 가계부 BUDGET 칩 — ⚠️ 지문 게이팅된 calendar:accounts가 아니라 여기에 싣는다.
      //    accounts는 `portfolios` 지문으로만 게이팅돼서, 장부만 바뀐 편집은 새 창에 영영
      //    반영되지 않는다(계좌를 건드릴 때까지). live는 원본 deps라 그 함정이 없다.
      // ⚠️ 인앱 prop과 **같은 표현**을 써야 두 렌더러의 게이팅이 구조적으로 일치한다 —
      //    raw로 보내면 권한이 꺼진 사용자의 별도 달력 창에만 BUDGET 칩이 남는다.
      ledgerBooks: ledgerAccess ? ledgerBooks : [],
      // 🔄 수량 변경 패드 종가 열 — 종가가 바뀌는 시점은 시세 틱이라 지문 게이팅된 accounts가 아니라 여기.
      qtyCloses: calQtyCloses,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calendarMemos, intMonthlyHistory, intTotals.returnRate, indicatorHistoryMap, marketIndicators, hideAmounts, ledgerBooks, ledgerAccess, calQtyCloses, calWinNonce]);

  // 새 창의 '계좌별 현황' 패드가 열려 있는 동안 소스 데이터가 바뀌면 **다시 밀어 준다**(구독).
  // ⚠️ 1회성 스냅샷으로 되돌리지 말 것 — 같은 패드 상단의 지표 밴드(metricsByDate)는 calendar:live로
  //    시세 틱마다 갱신되므로, 표만 얼면 40px 거리에서 같은 날짜의 총자산이 두 값으로 보인다
  //    (패드의 '앵커 + 라이브 재조회' 계약 위반 + 인앱 경로와 갈림).
  // ⚠️ deps는 buildHistDetail 하나면 충분하다 — 그 useCallback의 deps가 곧 이 표의 입력 전부라
  //    identity가 바뀌는 시점 = 표가 달라질 수 있는 시점이다. 반대로 calendar:live payload에
  //    얹지는 말 것(그쪽은 패드가 닫혀 있어도 시세 틱마다 전 계좌 행을 무조건 복제한다).
  useEffect(() => {
    const d = calWinDetailDateRef.current;
    // ⚠️ 생존 확인을 **계산 앞**에 둔다 — postToCalWin 안의 closed 검사만 믿으면, 사용자가 새 창을
    //    브라우저 X로 닫아도(구독 해제 메시지가 못 온다) 전 계좌 시계열 스캔이 세션 내내 계속 돈다.
    const w = calWinRef.current;
    if (!d || !w || w.closed) return;
    let detail = null;
    try { detail = buildHistDetail(d); } catch { detail = null; }
    postToCalWin({ type: 'calendar:detail', date: d, ...(detail || EMPTY_HIST_DETAIL) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildHistDetail, calWinNonce]);

  useEffect(() => {
    const onMsg = (e) => {
      if (e.origin !== window.location.origin) return;   // ⚠️ 필수 — 교차 출처 메시지는 전부 무시
      const d = e.data;
      if (!d || typeof d !== 'object' || typeof d.type !== 'string' || !d.type.startsWith('calendar:')) return;
      if (d.type === 'calendar:ping') {
        // ⚠️ `d.need`(= 새 창이 아직 데이터 없음)가 **초기 전송의 유일한 트리거**다. window.open 직후
        //    보내면 아직 로드 전(about:blank)이라 메시지가 버려지므로, 새 창의 준비 신호를 기다린다.
        // 이 탭이 새로고침되면 calWinRef가 비므로, 살아 있는 새 창의 핑을 받아 **재입양**하고
        // 전체 데이터를 다시 보낸다(없으면 새 창은 영영 낡은 데이터를 들고 있게 된다).
        if (d.need || calWinRef.current !== e.source) { calWinRef.current = e.source; setCalWinNonce(n => n + 1); }
        try { e.source?.postMessage({ type: 'calendar:pong' }, window.location.origin); } catch {}
        return;
      }
      if (!calWinRef.current || e.source !== calWinRef.current) return;   // 쓰기는 입양된 창만
      if (d.type === 'calendar:memos') {
        if (!d.memos || typeof d.memos !== 'object') return;
        // 인앱 창과 동일 계약 — 미러 ref도 같이 갱신(목표비중 커밋이 옛 값으로 통째 교체하는 것 방지)
        calendarMemosRef.current = d.memos;
        setCalendarMemos(d.memos);
      } else if (d.type === 'calendar:notes') {
        if (!d.portfolioId || !Array.isArray(d.notes)) return;
        updateInvestmentNotesFor(d.portfolioId, d.notes);
      } else if (d.type === 'calendar:openLedger') {
        // 별도 달력 창의 '가계부 열기' 위임. ⚠️ 그 창이 직접 window.open을 부르면 새 창의
        //    opener가 **달력 창**이 되어 가계부 창이 앱 탭과 영원히 연결되지 못하고 읽기
        //    전용으로 굳는다 → 앱 탭이 연다.
        // ⚠️ 권한 재확인 필수 — 창은 URL로 열리므로 조작 가능하다는 전제(fail-closed).
        // 알려진 한계: 이 탭에는 사용자 제스처가 없어 브라우저가 팝업을 막을 수 있다.
        //    그때는 openLedgerWindow가 인앱 폴백으로 떨어져 앱 탭에 가계부가 열린다.
        if (isAdminUser || userFeatures.ledgerEnabled) openLedgerWindow();
      } else if (d.type === 'calendar:wantDetail') {
        // 새 창의 자산 스냅샷 클릭 → 그 날짜의 '계좌별 현황' **구독 등록**. date가 null이면 패드가
        // 닫힌 것이라 구독을 해제하고 응답하지 않는다(열려 있는 동안은 위 effect가 재전송한다).
        // ⚠️ 이 분기는 반드시 위의 입양 게이트(e.source !== calWinRef.current) **뒤**에 있어야 한다 —
        //    입양되지 않은 창·iframe이 임의 날짜의 계좌별 자산을 뽑아가는 통로가 되면 안 된다
        //    (ping만 그 앞에 있는 것이 의도된 유일한 예외).
        // ⚠️ 응답은 여기서 **즉시** 보낸다. 지문 게이팅 effect로 만들면 같은 날짜를 두 번째로
        //    클릭할 때 지문이 같아 재발화하지 않아 응답이 영영 오지 않는다.
        if (d.date != null && (typeof d.date !== 'string' || !isValidIsoDate(d.date))) return;
        calWinDetailDateRef.current = d.date || null;
        if (!d.date) return;
        let detail = null;
        // ⚠️ 절대 던지지 않게 — 이 핸들러가 죽으면 그 창의 메모·투자기록 쓰기까지 함께 멈춘다.
        try { detail = histDetailFnRef.current ? histDetailFnRef.current(d.date) : null; } catch { detail = null; }
        postToCalWin({ type: 'calendar:detail', date: d.date, ...(detail || EMPTY_HIST_DETAIL) });
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [updateInvestmentNotesFor]);

  // ⚠️ 클릭 제스처 직후 **동기** window.open이라야 팝업 차단을 피한다(관리자 '접속' 새 탭과 동일).
  // ⚠️ noopener 금지 — opener 브릿지가 이 기능의 전부다(impersonation 탭과 정반대 규칙).
  const openCalendarWindow = () => {
    const existing = calWinRef.current;
    if (existing && !existing.closed) { try { existing.focus(); } catch {} setShowCalendarModal(false); return; }
    // 칸 높이는 뷰포트에서 역산되므로 처음부터 화면을 꽉 채워 연다(칸을 키우는 것이 이 기능의 목적).
    const sw = (window.screen && window.screen.availWidth) || 1440;
    const sh = (window.screen && window.screen.availHeight) || 900;
    const w = window.open('/?calendarWindow=1', 'ass-calendar', `width=${sw},height=${sh},left=0,top=0`);
    if (!w) { setCalWinBlocked(true); return; }   // 차단 → 인앱 창을 그대로 두고 안내만 띄운다
    calWinRef.current = w;
    setCalWinBlocked(false);
    setShowCalendarModal(false);
  };

  // ── 자금 흐름도 '별도 브라우저 창' 브릿지 (`/?flowWindow=1`) ─────────────────────────────
  // 메모 달력 창과 **완전히 같은 규약**: 새 창은 App을 부팅하지 않고 postMessage로만 대화하며,
  // 저장은 전부 이 탭을 경유해 기존 STATE 저장 경로로 흐른다 → writer는 끝까지 이 탭 하나.
  const flowWinRef = useRef(null);
  const [flowWinNonce, setFlowWinNonce] = useState(0);
  const [flowWinBlocked, setFlowWinBlocked] = useState(false);
  const postToFlowWin = (msg) => {
    const w = flowWinRef.current;
    if (!w || w.closed) return;
    try { w.postMessage(msg, window.location.origin); } catch {}
  };
  // 새 창이 실제로 읽는 계좌 필드만 투영(dc-irp 예적금은 만기 '제안'에만 쓰이므로 그 항목만).
  // ⚠️ 전송은 **지문**으로 게이팅한다 — portfolios는 시세 갱신마다 새 배열이라 지문 없이 보내면
  //    수십 초마다 전량이 복제된다. 새 창이 붙기 전(nonce 0)에는 계산 자체를 건너뛴다.
  const flowWinAccounts = useMemo(() => (portfolios || []).map(p => ({
    id: p.id, name: p.name, accountType: p.accountType,
    deletedAt: p.deletedAt, isTest: p.isTest,
    portfolio: (p.portfolio || [])
      .filter(it => it && it.type === 'savings' && it.endDate)
      .map(it => ({ id: it.id, type: 'savings', name: it.name, endDate: it.endDate })),
  })), [portfolios]);
  const flowWinAccountsKey = useMemo(() => (flowWinNonce === 0 ? '' : JSON.stringify(flowWinAccounts)), [flowWinAccounts, flowWinNonce]);
  const flowWinSummaries = useMemo(() => (portfolioSummaries || []).map(s => ({
    id: s.id, currentEval: s.currentEval, deletedAt: s.deletedAt,
  })), [portfolioSummaries]);

  useEffect(() => {
    postToFlowWin({ type: 'flow:accounts', accounts: flowWinAccounts });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flowWinAccountsKey, flowWinNonce]);

  useEffect(() => {
    postToFlowWin({ type: 'flow:live', maps: flowMaps, summaries: flowWinSummaries, hideAmounts });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flowMaps, flowWinSummaries, hideAmounts, flowWinNonce]);

  useEffect(() => {
    const onMsg = (e) => {
      if (e.origin !== window.location.origin) return;   // ⚠️ 필수 — 교차 출처 메시지는 전부 무시
      const d = e.data;
      if (!d || typeof d !== 'object' || typeof d.type !== 'string' || !d.type.startsWith('flow:')) return;
      if (d.type === 'flow:ping') {
        // `d.need`가 초기 전송의 유일한 트리거(window.open 직후 보내면 about:blank라 버려진다).
        // 이 탭이 새로고침되면 flowWinRef가 비므로 살아 있는 창의 핑에서 **재입양**한다.
        if (d.need || flowWinRef.current !== e.source) { flowWinRef.current = e.source; setFlowWinNonce(n => n + 1); }
        try { e.source?.postMessage({ type: 'flow:pong' }, window.location.origin); } catch {}
        return;
      }
      if (!flowWinRef.current || e.source !== flowWinRef.current) return;   // 쓰기는 입양된 창만
      if (d.type === 'flow:maps') {
        if (!Array.isArray(d.maps)) return;
        setFlowMaps(normalizeFlowMaps(d.maps));
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  // ⚠️ 클릭 제스처 직후 **동기** window.open이라야 팝업 차단을 피한다.
  // ⚠️ noopener 금지 — opener 브릿지가 이 기능의 전부다(impersonation 탭과 정반대 규칙).
  const openFlowWindow = () => {
    const existing = flowWinRef.current;
    if (existing && !existing.closed) { try { existing.focus(); } catch {} setShowFlowBoard(false); return; }
    const sw = (window.screen && window.screen.availWidth) || 1440;
    const sh = (window.screen && window.screen.availHeight) || 900;
    const w = window.open('/?flowWindow=1', 'ass-flow', `width=${sw},height=${sh},left=0,top=0`);
    if (!w) {
      // 팝업 차단 → 인앱 보드로 폴백(최악의 경우가 기존 동작이 되게 한다)
      setFlowWinBlocked(true);
      setShowFlowBoard(true);
      return;
    }
    flowWinRef.current = w;
    setFlowWinBlocked(false);
    setShowFlowBoard(false);
  };

  // ── 계좌 카드 '별도 브라우저 창' 브릿지 (`/?cardWindow=1&card=…&pid=…`) ─────────────────
  // 메모 달력·흐름도·백테스트 창과 **같은 규약**(App 미마운트 · noopener 금지 · ping.need가 초기
  // 전송의 유일한 트리거 · 재입양 · 끊기면 읽기 전용)이되, **결정적으로 다른 점 하나**가 있다:
  // 카드 창은 (계좌 × 카드) 조합마다 하나씩 열리므로 **단일 ref가 아니라 레지스트리(Map)**다.
  // 기존 3창처럼 단일 ref로 두면 뒤에 핑을 보낸 창만 데이터를 받고 앞 창은 영구히 낡은 값을 든다.
  const cardWinsRef = useRef(new Map());          // winId → { id, card, pid, win }
  const [cardWinKeys, setCardWinKeys] = useState([]);   // 피더 렌더용(레지스트리의 키 목록)
  const [cardWinNonce, setCardWinNonce] = useState(0);  // 재입양 시 전량 재전송 트리거
  const [cardWinBlocked, setCardWinBlocked] = useState(false);

  // ⚠️ 로그인 세션 식별자. 앱 탭이 로그아웃→다른 사용자로 재로그인해도 창은 살아남아 5초 핑으로
  //    재입양되므로, epoch가 다르면 창이 **화면 내용을 지운다**(단순 읽기 전용으로는 이전 사용자의
  //    금융 데이터가 그대로 남는다 — 이 앱이 명시적으로 방어하는 '한 기기 다중 계정 오염' 정책).
  const cardAuthEpoch = (authUser && authUser.email) ? String(authUser.email).toLowerCase() : null;

  // 확장 버튼 표기 전환용 — 열려 있는 창의 (카드:계좌) 집합. 레지스트리는 ref라 렌더에 직접 쓰면
  // 안 되고, sweep/입양이 갱신하는 cardWinKeys에서 파생시켜야 화면이 실제 상태를 따라간다.
  const cardWinOpenSet = useMemo(() => new Set(cardWinKeys), [cardWinKeys]);

  const syncCardWinKeys = useCallback(() => {
    setCardWinKeys(prev => {
      const next = Array.from(cardWinsRef.current.keys());
      if (prev.length === next.length && prev.every((k, i) => k === next[i])) return prev;
      return next;
    });
  }, []);

  // 닫힌 창 정리 — 남겨 두면 피더가 계속 마운트된 채 postMessage를 시도한다.
  const sweepCardWins = useCallback(() => {
    let changed = false;
    cardWinsRef.current.forEach((v, k) => {
      if (!v.win || v.win.closed) { cardWinsRef.current.delete(k); changed = true; }
    });
    if (changed) syncCardWinKeys();
  }, [syncCardWinKeys]);

  useEffect(() => {
    const id = setInterval(sweepCardWins, 5000);
    return () => clearInterval(id);
  }, [sweepCardWins]);

  // ⚠️ 로그아웃·세션 충돌 시 모든 카드 창을 정리한다. `onForceLogout`은 reload만 하므로 창은
  //    살아남는다 — teardown을 보내 화면을 비우고 닫는다(창이 못 닫히면 창 쪽이 안내만 남긴다).
  const teardownCardWins = useCallback(() => {
    cardWinsRef.current.forEach(v => {
      try { v.win?.postMessage({ type: 'card:teardown', winId: v.id }, window.location.origin); } catch {}
      try { v.win?.close(); } catch {}
    });
    cardWinsRef.current.clear();
    syncCardWinKeys();
  }, [syncCardWinKeys]);
  const teardownCardWinsRef = useRef(teardownCardWins);
  teardownCardWinsRef.current = teardownCardWins;

  // ── 창→앱 커맨드 실행 ─────────────────────────────────────────────────────
  // ⚠️ allow-list(default deny). 모르는 op는 조용히 무시하지 말고 사유를 ack에 실어, 창이
  //    인라인으로 알릴 수 있게 한다(무음 실패 = '버튼이 고장난 것처럼 보임').
  // ⚠️ **모든 by-id 쓰기는 `pid === entry.pid`를 재확인한다** — 창이 자기 계좌 외에는 절대 쓰지
  //    못하게 하는 fail-closed 방어선이다(창은 URL 파라미터로 열리므로 조작 가능하다).
  const runCardCmdRef = useRef(null);
  runCardCmdRef.current = (entry, op, args) => {
    const a = args || {};
    const pidOk = (pid) => pid === entry.pid;
    if (op === 'dividendCall') {
      const fn = a.fn;
      const list = a.args || [];
      const byId = {
        updatePortfolioDividendHistory, updatePortfolioActualDividend, updatePortfolioActualDividendUsd,
        updatePortfolioActualDividendQty, updatePortfolioDividendTaxRate, updatePortfolioDividendSeparateTax,
        updatePortfolioDividendTaxAmount, updatePortfolioActualAfterTaxUsd, updatePortfolioActualAfterTaxKrw,
        addPortfolioExtraRow, updatePortfolioExtraRowCode, deletePortfolioExtraRow, updatePortfolioExtraRowMonth,
        updateTaxBaseEvents, updateTaxBasePurchases, updateTaxBaseSales, updateTaxBaseExPrice, updateTaxBaseAvgPrice, updateTaxBaseAvgAdj,
        toggleHiddenTaxMonth, toggleHiddenDividendMonth, deletePortfolioDividendData, deletePortfolioTaxData,
      };
      if (fn === 'setDividendLinks') {   // 앱 레벨 값(계좌 아님) — pid 검사 대상이 아니다
        if (!Array.isArray(list[0])) return { ok: false, reason: '링크 형식이 올바르지 않습니다.' };
        setDividendLinks(list[0]);
        return { ok: true };
      }
      const f = byId[fn];
      if (typeof f !== 'function') return { ok: false, reason: `지원하지 않는 동작입니다 (${fn}).` };
      if (!pidOk(list[0])) return { ok: false, reason: '이 창은 다른 계좌를 수정할 수 없습니다.' };
      f(...list);
      return { ok: true };
    }
    // ── 계좌 필드 / 항목 / settings ──────────────────────────────────────────
    if (!pidOk(a.pid)) return { ok: false, reason: '이 창은 다른 계좌를 수정할 수 없습니다.' };
    switch (op) {
      case 'updateItem':
        handleUpdateFor(a.pid, a.id, a.field, a.value);
        return { ok: true };
      case 'patchItems':
        applyItemPatchesFor(a.pid, a.patches);
        return { ok: true };
      case 'cardWrite': {
        // ⚠️ 항목 patch + settings + 계좌 필드를 **한 번의 setPortfolios**로 적용한다
        //    (미러 반쪽 적용 · 원장만 지워지고 원금은 그대로인 중간 상태 방지).
        // ⚠️ expect가 오면 낙관적 동시성 검사 — 창이 자기 스냅샷으로 계산한 절대값(원금 프로라타
        //    보정 등)이 그 사이 앱 탭이 만든 이관·입금을 덮는 것을 막는다. 다르면 **배치 전체 거부**.
        const exp = a.ops && a.ops.expect;
        if (exp && Object.prototype.hasOwnProperty.call(exp, 'principal')) {
          const cur = (portfoliosRef.current || []).find(x => x && x.id === a.pid);
          if (cur && cleanNum(cur.principal) !== cleanNum(exp.principal)) {
            return { ok: false, reason: '앱 창에서 원금이 바뀌어 반영하지 않았습니다. 화면이 갱신된 뒤 다시 시도하세요.' };
          }
        }
        applyCardWriteFor(a.pid, a.ops);
        return { ok: true };
      }
      case 'patchSettings':
        // ⚠️ 통째 교체가 아니라 **필드 병합**이다 — 창의 settings 스냅샷이 낡은 만큼 형제 계좌·앱
        //    탭의 최신 설정을 되감는 것을 막는다(settings는 같은 accountType 전 계좌 공유).
        patchSettingsForTypeOf(a.pid, a.fields);
        return { ok: true };
      case 'toggleColumn':
        if (a.table === 'rebalancing') toggleHiddenColumnRebalancingFor(a.pid, a.key);
        else toggleHiddenColumnPortfolioFor(a.pid, a.key);
        return { ok: true };
      case 'toggleMarkedRow':
        if (a.table === 'rebalancing') toggleMarkedRebalRowFor(a.pid, a.itemId);
        else toggleMarkedPortfolioRowFor(a.pid, a.itemId);
        return { ok: true };
      case 'resetMarkedRows':
        if (a.table === 'rebalancing') resetAllMarkedRebalRowsFor(a.pid);
        else resetAllMarkedPortfolioRowsFor(a.pid);
        return { ok: true };
      case 'setCategoryView':
        if (a.target !== 'table' && a.target !== 'summary' && a.target !== 'rebal') return { ok: false, reason: '알 수 없는 구분 보기입니다.' };
        setCategoryViewFor(a.pid, a.target, a.mode);
        return { ok: true };
      case 'updateInvestmentNotes': {
        if (!Array.isArray(a.notes)) return { ok: false, reason: '투자 기록 형식이 올바르지 않습니다.' };
        // ⚠️ 통째 교체 + 앱 탭 메모 달력이 같은 배열을 동시에 편집 → base 지문 검사(INV-4).
        //    불일치면 거부하고 창은 사유를 인라인으로 알린다(조용한 덮어쓰기 금지).
        if (a.base !== undefined) {
          const cur = (portfoliosRef.current || []).find(x => x && x.id === a.pid);
          if (baseKeyOf(cur?.investmentNotes || []) !== a.base) {
            return { ok: false, reason: '앱 창(또는 메모 달력)에서 투자 기록이 먼저 바뀌었습니다. 화면이 갱신된 뒤 다시 시도하세요.' };
          }
        }
        updateInvestmentNotesFor(a.pid, a.notes);
        return { ok: true };
      }
      case 'refreshPrice':
        // by-pid — 시장 라우팅·stockHistoryMap 스탬프 날짜를 그 계좌 타입으로 해석한다.
        handleSingleStockRefreshFor(a.pid, a.id, a.code);
        return { ok: true };
      case 'adminTargetChange':
        // 관리자 접속 중에만 실제 발송(앱 탭의 세션당 1회 래치를 그대로 탄다).
        if (adminViewingAs) notifyUserOfAdminTargetChange();
        return { ok: true };
      case 'verifyPin':
        // ⚠️ 창의 sessionStorage는 **열린 시점 사본**이라 앱 탭에서 PIN을 바꾸면 낡는다 →
        //    검증은 언제나 앱 탭에서 한다. 성공하면 이 탭의 세션 인증도 함께 열어 준다.
        if (!authUser?.email) return { ok: false, reason: '로그인 정보가 없습니다.' };
        if (verifyPin(String(a.pin || ''), authUser.email)) { setTargetEditAuthorized(true); return { ok: true, result: true }; }
        return { ok: true, result: false };
      case 'saveTargetSnapshot': {
        // ⚠️ 창이 **자기 화면 값으로 만든 엔트리**를 그대로 받는다 — 앱 탭이 활성 계좌 스코프로
        //    다시 빌드하면 그 순간 '기록 = 화면 표 1:1'이 깨지고, 앱 탭이 다른 계좌를 보고 있으면
        //    그 계좌의 기존 기록을 거짓 내용으로 교체한다(calendarMemos는 sticky라 복구 불가).
        const built = a.built;
        if (!built || !built.dayKey || !built.entry) return { ok: false, reason: '기록할 내용이 없습니다.' };
        if (built.entry.portfolioId !== a.pid) return { ok: false, reason: '계좌가 일치하지 않습니다.' };
        if (built.entry.kind !== 'rebalTarget') return { ok: false, reason: '기록 형식이 올바르지 않습니다.' };
        if (!isValidIsoDate(built.dayKey)) return { ok: false, reason: '날짜가 올바르지 않습니다.' };
        const next = upsertRebalTargetMemo(calendarMemosRef.current, built.dayKey, built.entry, generateId(), Date.now());
        if (!next) return { ok: true, result: 'nochange' };
        calendarMemosRef.current = next;
        setCalendarMemos(next);
        return { ok: true, result: 'saved' };
      }
      case 'saveLadderLog': {
        // 창의 계산기가 자기 화면 값으로 만든 사다리를 그대로 받는다(saveTargetSnapshot과 같은 규약).
        // ⚠️ 날짜는 앱 탭이 정한다(getTodayKST) — 창이 보낸 날짜를 믿으면 조작된 URL로 연 창이
        //    임의 날짜에 기록을 심을 수 있고, 두 문서의 자정 경계 해석이 갈릴 수도 있다.
        const acct = portfoliosRef.current.find(p => p && p.id === a.pid);
        if (!acct) return { ok: false, reason: '계좌를 찾을 수 없습니다.' };
        const r = writeLadderTrade(a.pid, {
          accountName: acct.name,
          currency: (acct.accountType || 'portfolio') === 'overseas' ? 'USD' : 'KRW',
        }, a.input);
        if (r === 'fail') return { ok: false, reason: '기록할 사다리가 없습니다.' };
        return { ok: true, result: r };
      }
      case 'openNotesWindow':
        // ⚠️ openLadderWindow와 같은 근거 — 창에서 window.open을 직접 부르면 새 창의 opener가
        //    그 창이 되어 앱 탭과 영영 연결되지 않는다(읽기 전용으로 굳는다).
        openNotesWindow(a.pid);
        return { ok: true };
      case 'openLadderWindow':
        // ⚠️ 창에서 window.open을 직접 부르면 새 창의 opener가 **그 창**이 되어 앱 탭과 영영
        //    연결되지 않는다(읽기 전용으로 굳는다) → 앱 탭이 대신 연다.
        // ⚠️ openLadderWindow는 이 대입보다 **아래**에 선언되지만, 이 화살표 함수의 본문은 렌더가
        //    끝난 뒤(메시지 수신 시)에만 평가되므로 TDZ에 걸리지 않는다(deps 배열과 다르다).
        openLadderWindow(a.pid, a.itemId, a.side);
        return { ok: true };
      default:
        return { ok: false, reason: `지원하지 않는 동작입니다 (${op}).` };
    }
  };

  useEffect(() => {
    const onMsg = (e) => {
      if (e.origin !== window.location.origin) return;   // ⚠️ 필수 — 교차 출처 메시지는 전부 무시
      const d = e.data;
      if (!d || typeof d !== 'object' || typeof d.type !== 'string' || !d.type.startsWith('card:')) return;
      if (d.type === 'card:ping') {
        if (!d.winId || !isCardKey(d.card) || !d.pid) return;
        const cur = cardWinsRef.current.get(d.winId);
        // `d.need`(창이 아직 데이터 없음)가 초기 전송의 유일한 트리거다. 앱 탭이 새로고침되면
        // 레지스트리가 비므로 살아 있는 창의 핑에서 **재입양**한다.
        if (d.need || !cur || cur.win !== e.source) {
          cardWinsRef.current.set(d.winId, { id: d.winId, card: d.card, pid: d.pid, win: e.source });
          syncCardWinKeys();
          setCardWinNonce(n => n + 1);
        }
        try { e.source?.postMessage({ type: 'card:pong', winId: d.winId }, window.location.origin); } catch {}
        return;
      }
      // ── 여기부터는 입양된 창만 ──
      const entry = d.winId ? cardWinsRef.current.get(d.winId) : null;
      if (!entry || entry.win !== e.source) return;
      if (d.type === 'card:activity') {
        // ⚠️ resetActivity만으로는 부족하다 — 비활동 **경고가 이미 뜬 뒤에는** 체크 루프가
        //    lastActivityAt을 아예 보지 않아(useDriveSync) 60초 뒤 무조건 로그아웃한다.
        //    그 모달은 카드 창 뒤 앱 탭에 있어 보이지도 않는다.
        if (showInactivityWarning) handleInactivityContinue(); else resetActivity();
        return;
      }
      if (d.type === 'card:cmd') {
        let res;
        try { res = runCardCmdRef.current(entry, d.op, d.args); }
        catch (err) { res = { ok: false, reason: '앱 창에서 처리 중 오류가 발생했습니다.' }; }
        try {
          e.source?.postMessage({ type: 'card:ack', winId: d.winId, reqId: d.reqId, ...(res || { ok: false, reason: '알 수 없는 오류' }) }, window.location.origin);
        } catch {}
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [syncCardWinKeys, showInactivityWarning, handleInactivityContinue, resetActivity]);

  // ⚠️ 클릭 제스처 직후 **동기** window.open이라야 팝업 차단을 피한다.
  // ⚠️ noopener 금지 — opener 브릿지가 이 기능의 전부다(impersonation 탭과 정반대 규칙).
  // ⚠️ 같은 (계좌, 카드)를 다시 누르면 새 창을 열지 않고 기존 창을 포커스한다(window name 재사용).
  const openCardWindow = useCallback((card, pid) => {
    if (!isCardWindowSupported(card) || !pid) return;
    const winId = `${card}:${pid}`;
    const existing = cardWinsRef.current.get(winId);
    if (existing?.win && !existing.win.closed) { try { existing.win.focus(); } catch {} return; }
    const sw = (window.screen && window.screen.availWidth) || 1440;
    const sh = (window.screen && window.screen.availHeight) || 900;
    const w = window.open(cardWindowUrl(pid, card), cardWindowName(pid, card), `width=${sw},height=${sh},left=0,top=0`);
    if (!w) { setCardWinBlocked(true); return; }
    setCardWinBlocked(false);
    cardWinsRef.current.set(winId, { id: winId, card, pid, win: w });
    syncCardWinKeys();
    setCardWinNonce(n => n + 1);
  }, [syncCardWinKeys]);

  // 분할 계산기 별도 창 — (계좌, 종목, 방향)마다 창 하나. 카드 확장 버튼 목록
  // (CARD_WINDOW_SUPPORTED)에는 들어 있지 않아 openCardWindow로는 열 수 없다(진입점은 계산기
  // 타이틀바의 ⧉ 하나뿐).
  // ⚠️ 클릭 제스처 직후 **동기** window.open이라야 팝업 차단을 피한다. noopener 금지(브릿지가 전부).
  // ⚠️ 반환값 true = '창이 실제로 떴다'. 호출부(계산기 ⧉)가 이 값으로 인앱 팝업을 닫을지 정한다 —
  //    팝업이 차단됐는데 닫으면 사용자가 계산기를 통째로 잃는다(흐름도의 인앱 폴백과 같은 근거).
  const openLadderWindow = useCallback((pid, itemId, side) => {
    if (!pid || !itemId) return false;
    const sideKey = side === 'sell' ? 'sell' : 'buy';
    const winId = ladderWinId(pid, itemId, sideKey);
    const existing = cardWinsRef.current.get(winId);
    if (existing?.win && !existing.win.closed) { try { existing.win.focus(); } catch {} return true; }
    const sw = Math.min(880, (window.screen && window.screen.availWidth) || 880);
    const sh = (window.screen && window.screen.availHeight) || 900;
    const w = window.open(
      cardWindowUrl(pid, 'ladder', { item: itemId, side: sideKey }),
      cardWindowName(pid, 'ladder', `${itemId}-${sideKey}`),
      `width=${sw},height=${sh},left=0,top=0`,
    );
    if (!w) { setCardWinBlocked(true); return false; }
    setCardWinBlocked(false);
    cardWinsRef.current.set(winId, { id: winId, card: 'ladder', pid, win: w });
    syncCardWinKeys();
    setCardWinNonce(n => n + 1);
    return true;
  }, [syncCardWinKeys]);

  // 투자 기록 별도 창 — 계좌당 하나(winId는 카드 기본형 `notes:<pid>`라 CardWindow의 WIN_ID와 같다).
  // 카드 확장 버튼 목록(CARD_WINDOW_SUPPORTED)에는 없어 openCardWindow로는 열 수 없다 —
  // 진입점은 투자 기록 목록·메모장 헤더의 ⧉ 하나뿐이다.
  // ⚠️ 클릭 제스처 직후 **동기** window.open이라야 팝업 차단을 피한다. noopener 금지(브릿지가 전부).
  // ⚠️ 반환값 true = '창이 실제로 떴다'. 호출부가 이 값으로 인앱 팝업을 닫을지 정한다 —
  //    팝업이 차단됐는데 닫으면 작성 중이던 메모 화면을 통째로 잃는다.
  const openNotesWindow = useCallback((pid) => {
    if (!pid) return false;
    const winId = `notes:${pid}`;
    const existing = cardWinsRef.current.get(winId);
    if (existing?.win && !existing.win.closed) { try { existing.win.focus(); } catch {} return true; }
    const sw = Math.min(760, (window.screen && window.screen.availWidth) || 760);
    const sh = (window.screen && window.screen.availHeight) || 900;
    const w = window.open(cardWindowUrl(pid, 'notes'), cardWindowName(pid, 'notes'), `width=${sw},height=${sh},left=0,top=0`);
    if (!w) { setCardWinBlocked(true); return false; }
    setCardWinBlocked(false);
    cardWinsRef.current.set(winId, { id: winId, card: 'notes', pid, win: w });
    syncCardWinKeys();
    setCardWinNonce(n => n + 1);
    return true;
  }, [syncCardWinKeys]);

  // ── 백테스트 데이터 · 조회 · '별도 브라우저 창' 브릿지 (`/?backtestWindow=1`) ─────────────
  // 흐름도/메모 달력 창과 **완전히 같은 규약**: 새 창은 App을 부팅하지 않고 postMessage로만
  // 대화하며, 저장은 전부 이 탭을 경유해 기존 STATE 저장 경로로 흐른다 → writer는 이 탭 하나.
  const btWinRef = useRef(null);
  const [btWinNonce, setBtWinNonce] = useState(0);   // ready/재입양 시 전체 재전송 트리거
  const [btWinBlocked, setBtWinBlocked] = useState(false);
  // ── 가계부 별도 창 ──
  // ⚠️ 가계부는 포트폴리오 데이터가 전혀 필요 없는 자체 완결 기능이라 **채널이 하나뿐**이다
  //    (`ledger:live`). 무거운 원자재 채널(`ledger:data`)을 따로 두면 두 채널이 각각
  //    `markGotData`를 세우게 되고, 장부가 도착하기 전에 쓰기가 열려 저장된 장부 전체가
  //    빈 배열로 덮이는 경로가 생긴다(CalendarWindow가 실제로 그 함정을 겪었다).
  const ledgerWinRef = useRef(null);
  const [ledgerWinNonce, setLedgerWinNonce] = useState(0);   // ready/재입양 시 전체 재전송 트리거
  const [ledgerWinBlocked, setLedgerWinBlocked] = useState(false);
  // ── 관심종목 별도 창 ──
  // ⚠️ 가계부와 같이 **채널이 하나뿐**이다(`watchlist:live`). 관심종목은 시세를 창이 스스로
  //    조회하므로(watchlistQuote → 공개 프록시, 인증 토큰 불필요) 무거운 원자재 채널이 필요 없다.
  //    채널을 둘로 쪼개면 각각 gotData를 세워, 그룹이 도착하기 전에 쓰기가 열리고 저장된
  //    관심종목이 빈 배열로 덮이는 경로가 생긴다(CalendarWindow 선례).
  const watchlistWinRef = useRef(null);
  const [watchlistWinNonce, setWatchlistWinNonce] = useState(0);   // ready/재입양 시 전체 재전송 트리거
  const [watchlistWinBlocked, setWatchlistWinBlocked] = useState(false);
  // ⚠️ 아래 세 memo는 **백테스트를 실제로 연 뒤에만** 계산한다. deps에 portfolios·stockHistoryMap이
  //    있어 시세 갱신(수십 초 간격)마다 전 계좌 스냅샷과 전 종목 일봉을 훑는데, 백테스트를 쓰지
  //    않는 사용자가 그 비용을 치를 이유가 없다(FlowBoard를 flowAccess 안에 둔 것과 같은 근거).
  const btActive = showBacktestPage || btWinNonce > 0;
  // ⚠️ `marketHolidays?.kr || []` 를 prop으로 **직접** 넘기지 말 것 — 매 렌더 새 배열이라
  //    BacktestPage의 결과 useMemo 의존성이 매번 깨져, 시세가 갱신될 때마다(수십 초) 백테스트
  //    전 구간이 재계산된다.
  const btHolidays = useMemo(() => marketHolidays?.kr || [], [marketHolidays]);
  // ⚠️ 조회분과 계좌분을 **합친다** — 계좌에 없는 종목(백테스트에서 처음 넣은 코드)은
  //    collectDividendHistory가 아무것도 주지 않아 과거엔 분배금이 통째로 0이었다.
  //    ym 단위 병합에서 조회분이 우선(btPrices와 같은 규약 — 사용자가 ⟳로 새로 받은 값이
  //    낡은 계좌 저장값에 가려지면 고친 줄 모른다).
  const btDividends = useMemo(() => {
    if (!btActive) return {};
    const base = collectDividendHistory(portfolios);
    const out: Record<string, Record<string, number>> = { ...base };
    for (const [c, m] of Object.entries(btFetchedDivs)) {
      if (m && Object.keys(m).length) out[c] = { ...(base[c] || {}), ...m };
    }
    return out;
  }, [btActive, portfolios, btFetchedDivs]);
  // ⚠️ 이름은 반대로 **계좌분이 우선** — 사용자가 포트폴리오 테이블에서 손으로 고친 종목명을
  //    API 이름이 덮으면 안 된다. 조회분은 계좌에 없는 코드의 빈칸만 채운다.
  const btNameByCode = useMemo(
    () => (btActive ? { ...btFetchedNames, ...collectNameByCode(portfolios) } : {}),
    [btActive, portfolios, btFetchedNames],
  );
  // ⚠️ 카탈로그의 코드 집합은 `종가 맵 ∪ 분배금 맵`이다(buildBtCatalog). 저장분(stockHistoryMap)만
  //    넘기면 **백테스트에서 처음 입력한 코드가 카탈로그에 아예 없어** 조회해 둔 종목명이 화면에
  //    닿지 못한다 → 조회분(btFetched)도 합치고, 종가 조회가 실패해 이름만 확보된 코드는 빈 맵으로
  //    자리를 만들어 둔다.
  const btCatalogPrices = useMemo(() => {
    if (!btActive) return {};
    const out: Record<string, Record<string, number>> = { ...stockHistoryMap };
    for (const [c, m] of Object.entries(btFetched)) out[c] = { ...(out[c] || {}), ...m };
    for (const c of Object.keys(btFetchedNames)) if (!out[c]) out[c] = {};
    return out;
  }, [btActive, stockHistoryMap, btFetched, btFetchedNames]);
  const btCatalog = useMemo(
    () => (btActive ? buildBtCatalog(btCatalogPrices, btNameByCode, btDividends) : []),
    [btActive, btCatalogPrices, btNameByCode, btDividends],
  );
  // 시나리오가 실제로 참조하는 코드만 추린다 — stockHistoryMap 전량을 새 창에 보내면
  // 수십 초마다 수 MB가 복제된다(flowWinAccountsKey와 동일한 지문 게이팅 이유).
  // ⚠️ btRequested를 합집합에 반드시 포함할 것 — BacktestPage는 편집을 로컬 사본에 모으고
  //    2.5초 idle에만 승격하므로, 방금 추가한 종목의 코드는 그때까지 backtestScenarios에 없다.
  //    이 합집합이 없으면 "종목을 추가했는데 이미 저장된 종가조차 몇 초간 안 뜬다".
  const [btRequested, setBtRequested] = useState<string[]>([]);
  const btCodes = useMemo(() => {
    const s = new Set<string>(btRequested);
    for (const sc of backtestScenarios || []) {
      for (const a of (sc?.assets || [])) if (a?.code) s.add(a.code);
    }
    return Array.from(s).sort();
  }, [backtestScenarios, btRequested]);
  // ⚠️ 조회분(btFetched)이 저장분(stockHistoryMap)보다 **우선**한다 — 사용자가 "종가 다시 조회"나
  //    붙여넣기로 명시적으로 넣은 값이 낡은 저장값에 가려지면 고친 줄 모른다.
  const btPrices = useMemo(() => {
    const out: Record<string, Record<string, number>> = {};
    for (const c of btCodes) {
      const merged = { ...(stockHistoryMap[c] || {}), ...(btFetched[c] || {}) };
      if (Object.keys(merged).length) out[c] = merged;
    }
    return out;
  }, [btCodes, stockHistoryMap, btFetched]);

  const btFetchingRef = useRef<string[]>([]);
  btFetchingRef.current = btFetching;
  const btStateRef = useRef<any>({});
  btStateRef.current = { stockHistoryMap, btFetched, btNameByCode, btDividends };
  // 이번 세션에 이미 시도한 코드. 무배당 종목은 조회가 성공해도 결과가 비어 있어 '아직 없음'과
  // 구분되지 않으므로, 시도 자체를 기억해 매 호출마다 같은 API를 다시 치는 것을 막는다.
  // (⟳ 강제 조회는 이 집합을 무시한다.)
  const btMetaTriedRef = useRef<{ names: Set<string>; divs: Set<string> }>({ names: new Set(), divs: new Set() });
  /**
   * 종목 **종가 + 종목명 + 분배 이력** 조회(또는 종가 붙여넣기 주입).
   *
   * ⚠️ 결과는 절대 stockHistoryMap / 계좌 dividendHistory에 병합하지 않는다(평가액 재계산 권위
   *    소스 오염 금지 · 보유하지 않은 종목이 계좌 분배금 데이터에 섞이는 것 금지).
   * ⚠️ 세 갈래를 **각각** 필요 여부로 판정한다 — 옛 코드는 '종가가 이미 있으면' 통째로 조기
   *    반환해, 저장된 종가만 있고 이름·분배금이 없는 코드는 영영 채워지지 않았다.
   * @param force true면 이미 데이터가 있어도 다시 조회(표의 ⟳ 버튼). 종목 추가 시에는 false —
   *        저장된 데이터가 이미 있는데 매번 네트워크를 치면 코드 하나 넣을 때마다 수 초씩 걸린다.
   */
  const handleBacktestFetch = useCallback(async (code: string, pasted?: Record<string, number>, force?: boolean) => {
    const c = String(code || '').trim().toUpperCase();
    if (!c) return;
    // 요청된 코드는 즉시 등록 — 승격(2.5초) 전에도 btPrices에 실려 화면에 뜬다.
    setBtRequested(prev => (prev.includes(c) ? prev : [...prev, c]));
    if (pasted && typeof pasted === 'object') {
      setBtFetched(prev => ({ ...prev, [c]: { ...(prev[c] || {}), ...pasted } }));
      return;
    }
    if (btFetchingRef.current.includes(c)) return;
    const { stockHistoryMap: shm, btFetched: bf, btNameByCode: nm, btDividends: dv } = btStateRef.current;
    const havePrices = Object.keys(shm?.[c] || {}).length + Object.keys(bf?.[c] || {}).length;
    // 이름은 '코드와 다른 값'일 때만 해결된 것으로 본다(buildBtCatalog가 미해결이면 코드를 넣는다).
    const resolvedName = nm?.[c];
    const tried = btMetaTriedRef.current;
    const needPrices = !!force || havePrices < 2;
    const needName = !!force || (!tried.names.has(c) && (!resolvedName || String(resolvedName).toUpperCase() === c));
    const needDivs = !!force || (!tried.divs.has(c) && (!dv?.[c] || Object.keys(dv[c]).length === 0));
    if (!needPrices && !needName && !needDivs) return;
    if (needName) tried.names.add(c);
    if (needDivs) tried.divs.add(c);
    setBtFetching(prev => (prev.includes(c) ? prev : [...prev, c]));
    try {
      // 실패는 화면 배지('종가 데이터 없음')·이름 미해결로만 알린다 — 시세 계층은 벨에 남기지 않는다.
      await Promise.all([
        needPrices
          ? fetchBacktestSeries(c).then(d => { if (d) setBtFetched(prev => ({ ...prev, [c]: { ...(prev[c] || {}), ...d } })); }).catch(() => {})
          : Promise.resolve(),
        needName
          ? fetchBacktestName(c).then(n => { if (n) { setBtFetchedNames(prev => ({ ...prev, [c]: n })); setBtMetaSeq(s => s + 1); } }).catch(() => {})
          : Promise.resolve(),
        needDivs
          ? fetchBacktestDividends(c).then(m => { if (m) { setBtFetchedDivs(prev => ({ ...prev, [c]: { ...(prev[c] || {}), ...m } })); setBtMetaSeq(s => s + 1); } }).catch(() => {})
          : Promise.resolve(),
      ]);
    } finally {
      setBtFetching(prev => prev.filter(x => x !== c));
    }
  }, []);

  const postToBtWin = (msg) => {
    const w = btWinRef.current;
    if (!w || w.closed) return;
    try { w.postMessage(msg, window.location.origin); } catch {}
  };
  // 무거운 페이로드(카탈로그·분배금·휴장일)는 지문으로 게이팅. 새 창이 붙기 전(nonce 0)엔 계산 자체를 건너뛴다.
  // ⚠️ btMetaSeq를 반드시 포함할 것 — 이름/분배금은 **코드 수가 그대로여도 내용만** 바뀔 수 있어
  //    (강제 재조회, 미해결 이름의 뒤늦은 해석) 개수 기반 지문만으로는 새 창이 갱신을 놓친다.
  const btWinDataKey = useMemo(
    () => (btWinNonce === 0 ? '' : `${btCatalog.length}|${Object.keys(btDividends).length}|${btHolidays.length}|${btMetaSeq}`),
    [btWinNonce, btCatalog, btDividends, btHolidays, btMetaSeq],
  );
  useEffect(() => {
    if (btWinNonce === 0) return;
    postToBtWin({ type: 'backtest:data', catalog: btCatalog, dividends: btDividends, holidays: btHolidays });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [btWinDataKey, btWinNonce]);
  useEffect(() => {
    if (btWinNonce === 0) return;
    postToBtWin({ type: 'backtest:live', scenarios: backtestScenarios, prices: btPrices, fetchingCodes: btFetching });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backtestScenarios, btPrices, btFetching, btWinNonce]);

  useEffect(() => {
    const onMsg = (e) => {
      if (e.origin !== window.location.origin) return;   // ⚠️ 필수 — 교차 출처 메시지는 전부 무시
      const d = e.data;
      if (!d || typeof d !== 'object' || typeof d.type !== 'string' || !d.type.startsWith('backtest:')) return;
      if (d.type === 'backtest:ping') {
        // `d.need`가 초기 전송의 유일한 트리거(window.open 직후 보내면 about:blank라 버려진다).
        // 이 탭이 새로고침되면 btWinRef가 비므로 살아 있는 창의 핑에서 **재입양**한다.
        if (d.need || btWinRef.current !== e.source) { btWinRef.current = e.source; setBtWinNonce(n => n + 1); }
        try { e.source?.postMessage({ type: 'backtest:pong' }, window.location.origin); } catch {}
        return;
      }
      if (!btWinRef.current || e.source !== btWinRef.current) return;   // 쓰기는 입양된 창만
      if (d.type === 'backtest:scenarios') {
        if (!Array.isArray(d.scenarios)) return;
        setBacktestScenarios(normalizeBacktestScenarios(d.scenarios));
      } else if (d.type === 'backtest:want') {
        if (typeof d.code !== 'string') return;
        handleBacktestFetch(d.code, d.data || undefined, !!d.force);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [handleBacktestFetch]);

  // ── 가계부 브릿지 ──
  const postToLedgerWin = (msg) => {
    const w = ledgerWinRef.current;
    if (!w || w.closed) return;
    try { w.postMessage(msg, window.location.origin); } catch {}
  };
  // ⚠️ 단일 채널. 장부는 사용자 입력만 담긴 가벼운 데이터라 지문 게이팅이 필요 없다
  //    (portfolios처럼 시세 갱신마다 새 배열이 되지 않는다).
  // ⚠️ `today`는 앱이 만들어 보낸다 — 창 안에서 new Date()로 만들면 KST 규약이 갈린다.
  useEffect(() => {
    if (ledgerWinNonce === 0) return;
    /**
     * ⚠️ **`dataState`를 반드시 함께 보낼 것**(2026-08-30 유실 경로 차단).
     * 인앱은 `ledgerDataState !== 'ready'`면 읽기 전용인데(아래 `<LedgerPage readOnly=…>`),
     * **정작 버튼이 여는 별도 창에는 그 잠금이 없었다.** 창의 `writable`은 첫 `ledger:live`가
     * 오면 서는 `gotData`만 봐서, Drive 로드 전 `books: []`가 실려 온 메시지에도 쓰기가 열렸다.
     * 그러면 창은 '아직 안 불러왔다'와 '저장된 게 없다'를 구분하지 못한 채 **편집 가능한 빈
     * 장부**를 띄우고, 거기서 한 글자만 쳐도 2.5초 뒤 승격이 그 빈 장부를 App으로 보내
     * **저장돼 있던 장부를 덮는다**. 스냅샷은 💾 버튼으로만 쓰이므로 그대로 살아남아,
     * "장부는 비었는데 이전 기록은 있다"는 증상이 된다(사용자 보고).
     * ⚠️ deps에 `ledgerDataState` 필수 — 없으면 로드가 끝나도 창이 잠긴 채 남는다.
     */
    postToLedgerWin({ type: 'ledger:live', books: ledgerBooks, snapshots: ledgerSnapshots, hideAmounts, today: getTodayKST(), readOnly: !!adminViewingAs, dataState: ledgerDataState });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ledgerBooks, ledgerSnapshots, hideAmounts, adminViewingAs, ledgerDataState, ledgerWinNonce]);

  useEffect(() => {
    const onMsg = (e) => {
      if (e.origin !== window.location.origin) return;   // ⚠️ 필수 — 교차 출처 메시지는 전부 무시
      const d = e.data;
      if (!d || typeof d !== 'object' || typeof d.type !== 'string' || !d.type.startsWith('ledger:')) return;
      if (d.type === 'ledger:ping') {
        // `d.need`가 초기 전송의 유일한 트리거(window.open 직후 보내면 about:blank라 버려진다).
        // 이 탭이 새로고침되면 ledgerWinRef가 비므로 살아 있는 창의 핑에서 **재입양**한다.
        if (d.need || ledgerWinRef.current !== e.source) { ledgerWinRef.current = e.source; setLedgerWinNonce(n => n + 1); }
        try { e.source?.postMessage({ type: 'ledger:pong' }, window.location.origin); } catch {}
        return;
      }
      if (!ledgerWinRef.current || e.source !== ledgerWinRef.current) return;   // 쓰기는 입양된 창만
      if (d.type === 'ledger:books') {
        // ⚠️ impersonation 읽기 전용은 **여기서도** 막아야 한다 — 인앱 폴백의 readOnly prop만으로는
        //    기본 경로인 별도 창의 쓰기를 못 막는다. 창은 조작 가능한 URL로 열리므로 App 측
        //    재확인이 정본이다(fail-closed).
        if (adminViewingAsRef.current) return;
        if (!Array.isArray(d.books)) return;
        // ⚠️ 창이 보낸 것을 그대로 채택하지 말 것 — 반드시 정규화한다.
        setLedgerBooks(normalizeLedgerBooks(d.books));
      }
      if (d.type === 'ledger:snapshots') {
        // ⚠️ 쓰기 게이트는 `ledger:books`와 **똑같이 fail-closed** — 한쪽만 막으면
        //    impersonation 창이 스냅샷 이력을 고칠 수 있다.
        if (adminViewingAsRef.current) return;
        if (!Array.isArray(d.snapshots)) return;
        setLedgerSnapshots(normalizeLedgerSnapshots(d.snapshots));
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  // ⚠️ 클릭 제스처 직후 **동기** window.open이라야 팝업 차단을 피한다.
  // ⚠️ noopener 금지 — opener 브릿지가 이 기능의 전부다(impersonation 탭과 정반대 규칙).
  // ⚠️ **features(3번째 인자)를 넣지 말 것** — width/height를 주면 크롬이 이 창을 '팝업'으로 열어
  //    주소창·즐겨찾기 막대·확장프로그램 아이콘이 통째로 사라진다(브라우저 확장을 이 화면에서
  //    쓸 수 없게 된다). features를 생략하면 **일반 탭**으로 열리고 opener 브릿지는 그대로다.
  //    ⚠️ 이름('ass-backtest')은 유지 — 같은 탭 재사용이 중복 열기를 막는 유일한 장치다.
  const openBacktestWindow = () => {
    const existing = btWinRef.current;
    if (existing && !existing.closed) { try { existing.focus(); } catch {} setShowBacktestPage(false); return; }
    const w = window.open('/?backtestWindow=1', 'ass-backtest');
    if (!w) {
      // 팝업 차단 → 인앱 페이지로 폴백(최악의 경우가 기존 동작이 되게 한다)
      setBtWinBlocked(true);
      setShowBacktestPage(true);
      return;
    }
    btWinRef.current = w;
    // 이름이 같은 탭이 이미 있으면 window.open이 그 탭을 **재사용**하는데, 브라우저가 항상
    // 앞으로 가져오지는 않는다(이 탭의 btWinRef가 새로고침으로 비어 위 early-return을 못 탄 경우).
    // → 버튼을 눌렀는데 아무 일도 안 일어난 것처럼 보이지 않게 여기서도 focus를 보강한다.
    try { w.focus(); } catch {}
    setBtWinBlocked(false);
    setShowBacktestPage(false);
  };

  // ── 가계부 별도 창 ──
  // ⚠️ `noopener` 금지 — opener 브릿지가 이 기능의 전부다(impersonation 탭과 **정반대** 규칙).
  // ⚠️ 클릭 제스처 직후 **동기** window.open이라야 팝업 차단을 피한다.
  // ⚠️ features(width/height) 인자를 주면 크롬이 '팝업'으로 열어 주소창·확장 아이콘이 통째로
  //    사라진다 → 백테스트와 같이 생략해 일반 탭으로 연다.
  const openLedgerWindow = () => {
    const existing = ledgerWinRef.current;
    if (existing && !existing.closed) { try { existing.focus(); } catch {} setShowLedgerPage(false); return; }
    const w = window.open('/?ledgerWindow=1', 'ass-ledger');
    if (!w) {
      // 팝업 차단 → 인앱 페이지로 폴백(최악의 경우가 기존 동작이 되게 한다)
      setLedgerWinBlocked(true);
      setShowLedgerPage(true);
      return;
    }
    ledgerWinRef.current = w;
    // 이름이 같은 탭이 이미 있으면 window.open이 그 탭을 재사용하는데 브라우저가 항상 앞으로
    // 가져오지는 않는다 → 버튼을 눌렀는데 아무 일도 안 일어난 것처럼 보이지 않게 focus를 보강한다.
    try { w.focus(); } catch {}
    setLedgerWinBlocked(false);
    setShowLedgerPage(false);
  };

  // ── 금리 모니터링 별도 창 (2026-10, 3단계 뼈대) ──
  // 가계부 창과 같은 규약: App을 마운트하지 않는 창(main.tsx rateWindow 분기) + opener 브릿지.
  // 지금은 쓰기가 없고, 창이 권한·기준일만 묻는다(rate:ping → rate:pong {allowed, today}).
  // ⚠️ `noopener` 금지(브릿지가 끊긴다) · 클릭 직후 **동기** window.open · features 인자 금지(팝업 창이 된다).
  // ⚠️ 권한 판정의 정본은 이 탭(rateAccess)이다 — 창은 조작 가능한 URL로 열리므로 창 쪽 판정을 믿지 않는다.
  const rateWinRef = useRef(null);
  const rateAccessRef = useRef(rateAccess);
  rateAccessRef.current = rateAccess;
  const rateIsAdminRef = useRef(rateIsAdmin);
  rateIsAdminRef.current = rateIsAdmin;
  // 메시지 핸들러(deps [])가 첫 렌더의 ensureDriveFolder(로그인 전 authUser)를 붙잡지 않게 최신 함수를 ref로 둔다
  const ensureDriveFolderRef = useRef(ensureDriveFolder);
  ensureDriveFolderRef.current = ensureDriveFolder;
  // 내 Gemini API 키(📷 사진으로 보유 맞추기, 2026-11-26) — 사용자 Index_Data 폴더의 ai_settings.json { geminiKey, updatedAt }.
  // ⚠️ STATE·버전 백업에 넣지 않는다(백업 22본에 키가 복제된다) · saveDriveFile만(루트 저장 가드 경유).
  // ⚠️ 관리자 접속(impersonation) 중에는 사용자의 키를 읽지도 쓰지도 않는다(그 탭은 관리자 토큰 → 서버가 사이트 키로 읽는다).
  // 한 번 읽으면 이 탭 메모리에 계정별로 둔다(브라우저 저장소 금지 — 같은 기기에서 여러 계정이 번갈아 로그인한다).
  // 같은 파일에 다른 AI 키(aiKeys { <회사 id>: 키 } — src/aiProviders.ts)도 둔다 → 한쪽을 저장할 때 다른 쪽을 지우지 않게 둘 다 기억한다.
  const aiKeyCacheRef = useRef({ email: '', key: '', aiKeys: {}, loaded: false });
  const authEmailRef = useRef('');
  authEmailRef.current = (authUser?.email || '').toLowerCase();
  const geminiKeyApi = useMemo(() => ({
    load: async () => {
      if (adminViewingAsRef.current || ADMIN_VIEW_EMAIL) return { key: '', canSave: false, error: '관리자 접속 중' };
      const email = authEmailRef.current;
      const c = aiKeyCacheRef.current;
      if (c.loaded && c.email === email) return { key: c.key, canSave: !!driveTokenRef.current };
      const token = driveTokenRef.current;
      if (!token) return { key: '', canSave: false, error: 'Drive에 아직 연결되지 않았습니다 — 잠시 뒤 다시 열어 주세요' };
      try {
        const folderId = driveFolderIdRef.current || await ensureDriveFolderRef.current(token);
        const data = await loadDriveFile(token, folderId, DRIVE_FILES.AI_SETTINGS);
        const key = typeof data?.geminiKey === 'string' ? data.geminiKey.trim() : '';
        aiKeyCacheRef.current = { email, key, aiKeys: normalizeAiKeys(data?.aiKeys), loaded: true };
        return { key, canSave: true };
      } catch (err) {
        return { key: '', canSave: false, error: `키를 불러오지 못했습니다 (${err?.message || err})` };
      }
    },
    save: async (key) => {
      if (adminViewingAsRef.current || ADMIN_VIEW_EMAIL) return { ok: false, error: '관리자 접속 중에는 저장하지 않습니다' };
      const token = driveTokenRef.current;
      if (!token) return { ok: false, error: 'Drive에 아직 연결되지 않았습니다' };
      try {
        const folderId = driveFolderIdRef.current || await ensureDriveFolderRef.current(token);
        const k = String(key || '').trim();
        const email = authEmailRef.current;
        let c = aiKeyCacheRef.current;
        // 다른 AI 키(aiKeys)를 지우지 않게 — 아직 읽지 않았으면 먼저 읽는다(읽기가 실패하면 저장하지 않는다).
        if (!c.loaded || c.email !== email) {
          const cur = await loadDriveFile(token, folderId, DRIVE_FILES.AI_SETTINGS);
          c = { email, key: '', aiKeys: normalizeAiKeys(cur?.aiKeys), loaded: true };
        }
        await saveDriveFile(token, folderId, DRIVE_FILES.AI_SETTINGS, { geminiKey: k, aiKeys: c.aiKeys, updatedAt: new Date().toISOString() });
        aiKeyCacheRef.current = { email, key: k, aiKeys: c.aiKeys, loaded: true };
        return { ok: true };
      } catch (err) {
        return { ok: false, error: `저장하지 못했습니다 (${err?.message || err})` };
      }
    },
  }), []);
  // 다른 AI 키(AI 검색 「다른 AI 연결」, 2026-11-26) — 같은 ai_settings.json 의 aiKeys. 규칙은 Gemini 키와 같다:
  // ⚠️ saveDriveFile만 · STATE·버전 백업·브라우저 저장소 금지 · 관리자 접속(impersonation) 중 읽기·쓰기 안 함 · 서버로는 요청 헤더 X-AI-Key 로만.
  const aiKeysApi = useMemo(() => ({
    load: async () => {
      if (adminViewingAsRef.current || ADMIN_VIEW_EMAIL) return { keys: {}, canSave: false, error: '관리자 접속 중' };
      const email = authEmailRef.current;
      const c = aiKeyCacheRef.current;
      if (c.loaded && c.email === email) return { keys: { ...c.aiKeys }, canSave: !!driveTokenRef.current };
      const token = driveTokenRef.current;
      if (!token) return { keys: {}, canSave: false, error: 'Drive에 아직 연결되지 않았습니다 — 잠시 뒤 다시 열어 주세요' };
      try {
        const folderId = driveFolderIdRef.current || await ensureDriveFolderRef.current(token);
        const data = await loadDriveFile(token, folderId, DRIVE_FILES.AI_SETTINGS);
        const aiKeys = normalizeAiKeys(data?.aiKeys);
        aiKeyCacheRef.current = { email, key: typeof data?.geminiKey === 'string' ? data.geminiKey.trim() : '', aiKeys, loaded: true };
        return { keys: { ...aiKeys }, canSave: true };
      } catch (err) {
        return { keys: {}, canSave: false, error: `키를 불러오지 못했습니다 (${err?.message || err})` };
      }
    },
    save: async (keys) => {
      if (adminViewingAsRef.current || ADMIN_VIEW_EMAIL) return { ok: false, error: '관리자 접속 중에는 저장하지 않습니다' };
      const token = driveTokenRef.current;
      if (!token) return { ok: false, error: 'Drive에 아직 연결되지 않았습니다' };
      try {
        const folderId = driveFolderIdRef.current || await ensureDriveFolderRef.current(token);
        const email = authEmailRef.current;
        let c = aiKeyCacheRef.current;
        // Gemini 키를 지우지 않게 — 아직 읽지 않았으면 먼저 읽는다(읽기가 실패하면 저장하지 않는다).
        if (!c.loaded || c.email !== email) {
          const cur = await loadDriveFile(token, folderId, DRIVE_FILES.AI_SETTINGS);
          c = { email, key: typeof cur?.geminiKey === 'string' ? cur.geminiKey.trim() : '', aiKeys: {}, loaded: true };
        }
        const aiKeys = normalizeAiKeys(keys);
        await saveDriveFile(token, folderId, DRIVE_FILES.AI_SETTINGS, { geminiKey: c.key, aiKeys, updatedAt: new Date().toISOString() });
        aiKeyCacheRef.current = { email, key: c.key, aiKeys, loaded: true };
        return { ok: true, keys: { ...aiKeys } };
      } catch (err) {
        return { ok: false, error: `저장하지 못했습니다 (${err?.message || err})` };
      }
    },
  }), []);
  // AI 검색 대화(자료)·듣기 설정(2026-11-26) — 사용자 Index_Data 폴더의 ai_search_chats.json(형식·한도는 src/aiSearch.ts normalizeSearchStore).
  // ⚠️ STATE·버전 백업·브라우저 저장소에 넣지 않는다 · saveDriveFile만 · 관리자 접속(impersonation) 중엔 읽기·쓰기 안 함.
  // ⚠️ 읽기가 실패하면 canSave=false — 창이 빈 목록으로 덮어써 지난 대화를 지우지 않게(파일이 없을 때만 null + 저장 가능).
  const aiSearchStoreApi = useMemo(() => ({
    load: async () => {
      if (adminViewingAsRef.current || ADMIN_VIEW_EMAIL) return { data: null, canSave: false, error: '관리자 접속 중' };
      const token = driveTokenRef.current;
      if (!token) return { data: null, canSave: false, error: 'Drive에 아직 연결되지 않았습니다' };
      try {
        const folderId = driveFolderIdRef.current || await ensureDriveFolderRef.current(token);
        const data = await loadDriveFile(token, folderId, DRIVE_FILES.AI_SEARCH);
        return { data, canSave: true };
      } catch (err) {
        return { data: null, canSave: false, error: `지난 대화를 불러오지 못했습니다 (${err?.message || err})` };
      }
    },
    save: async (data) => {
      if (adminViewingAsRef.current || ADMIN_VIEW_EMAIL) return { ok: false, error: '관리자 접속 중에는 저장하지 않습니다' };
      const token = driveTokenRef.current;
      if (!token) return { ok: false, error: 'Drive에 아직 연결되지 않아 저장하지 못했습니다' };
      try {
        const folderId = driveFolderIdRef.current || await ensureDriveFolderRef.current(token);
        await saveDriveFile(token, folderId, DRIVE_FILES.AI_SEARCH, data);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: `Drive에 저장하지 못했습니다 (${err?.message || err})` };
      }
    },
  }), []);
  const getSearchPortfolios = useCallback(() => portfoliosRef.current, []);
  // ── AI 검색 별도 창(`/?aiSearchWindow=1`, 사용자 요청 2026-11-26 "팝업 말고 별도 브라우저로 — 앱을 가려 불편") ──
  // 창은 App을 마운트하지 않는다(관심종목 창과 같은 규약 — writer는 앱 탭 하나). 대화·키 읽기/쓰기는 창이 `ais:call`로 부탁하면
  // 이 탭이 위의 aiSearchStoreApi·geminiKeyApi·aiKeysApi 그대로 한다(관리자 접속 중 거절도 그 안에서 · Drive 저장은 saveDriveFile만).
  // ⚠️ 창이 떠 있는 동안 인앱 채팅을 내린다(aiWinLive) — 둘이 같은 ai_search_chats.json을 따로 저장하면 서로의 대화를 덮는다.
  const aiWinRef = useRef(null);
  const [aiWinLive, setAiWinLive] = useState(false);
  useEffect(() => {
    const OPS = {
      storeLoad: () => aiSearchStoreApi.load(), storeSave: (a) => aiSearchStoreApi.save(a),
      keyLoad: () => geminiKeyApi.load(), keySave: (a) => geminiKeyApi.save(a),
      aiLoad: () => aiKeysApi.load(), aiSave: (a) => aiKeysApi.save(a),
    };
    const onMsg = (e) => {
      if (e.origin !== window.location.origin) return;   // ⚠️ 필수 — 교차 출처 메시지는 전부 무시
      const d = e.data;
      if (!d || typeof d !== 'object' || typeof d.type !== 'string' || !d.type.startsWith('ais:')) return;
      const reply = (msg) => { try { e.source?.postMessage(msg, window.location.origin); } catch {} };
      if (d.type === 'ais:ping') {
        // 이 탭이 새로고침된 뒤에도 살아 있는 창의 핑에서 다시 입양한다.
        const email = authEmailRef.current;
        // 권한이 없으면 입양하지 않고 거절만 알린다(창은 '사용 권한 없음'을 띄운다 · 대화·키 부탁도 아래에서 막힌다).
        // ⚠️ 로그인 계정을 알기 전(이 탭 새로고침 직후 부팅 중)엔 거절하지 않는다 — 떠 있는 창의 대화가 부팅마다 내려간다.
        if (email && !aiSearchAccessRef.current) { reply({ type: 'ais:pong', email, denied: true }); return; }
        if (aiWinRef.current !== e.source) aiWinRef.current = e.source;
        setAiWinLive(true);
        reply({
          type: 'ais:pong', email,
          isAdmin: !!email && email === ADMIN_EMAIL.toLowerCase(),
          viewingAs: !!ADMIN_VIEW_EMAIL || !!adminViewingAsRef.current,
          holdings: searchHoldings(portfoliosRef.current),
        });
        return;
      }
      if (d.type !== 'ais:call' || !aiWinRef.current || e.source !== aiWinRef.current) return;   // 부탁은 입양된 창만
      if (authEmailRef.current && !aiSearchAccessRef.current) { reply({ type: 'ais:result', reqId: d.reqId, value: { ok: false, canSave: false, error: 'AI 검색 사용 권한이 없습니다' } }); return; }
      const fn = Object.prototype.hasOwnProperty.call(OPS, d.op) ? OPS[d.op] : null;
      if (!fn) { reply({ type: 'ais:result', reqId: d.reqId, value: { ok: false, canSave: false, error: '알 수 없는 요청' } }); return; }
      Promise.resolve().then(() => fn(d.arg)).then(
        (value) => reply({ type: 'ais:result', reqId: d.reqId, value }),
        (err) => reply({ type: 'ais:result', reqId: d.reqId, value: { ok: false, canSave: false, error: String(err?.message || err) } }),
      );
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [aiSearchStoreApi, geminiKeyApi, aiKeysApi]);
  // 창이 닫히면 인앱 채팅을 다시 쓸 수 있게(5초마다 확인 — 창이 떠 있을 때만).
  useEffect(() => {
    if (!aiWinLive) return undefined;
    const id = setInterval(() => { const w = aiWinRef.current; if (!w || w.closed) { aiWinRef.current = null; setAiWinLive(false); } }, 5000);
    return () => clearInterval(id);
  }, [aiWinLive]);
  // ⚠️ noopener 금지 — opener 브릿지가 이 기능의 전부다. ⚠️ 클릭 직후 **동기** window.open(팝업 차단 피하기).
  // 화면 오른쪽에 세로로 긴 창 — 앱을 가리지 않고 나란히 쓴다. 휴대폰(좁은 화면)·팝업 차단이면 예전처럼 앱 안 창.
  const openAiSearchWindow = () => {
    if (!aiSearchAccess) return;
    const existing = aiWinRef.current;
    if (existing && !existing.closed) { try { existing.focus(); } catch {} setShowAiSearch(false); return; }
    if ((window.innerWidth || 0) < 640) { setShowAiSearch(v => !v); return; }
    const sc = window.screen || {};
    const W = 560;
    const H = Math.max(600, (Number(sc.availHeight) || 900) - 20);
    const L = Math.max(0, (Number(sc.availLeft) || 0) + (Number(sc.availWidth) || 1400) - W);
    const T = Math.max(0, Number(sc.availTop) || 0);
    const w = window.open('/?aiSearchWindow=1', 'ass-ai-search', `popup=yes,width=${W},height=${H},left=${L},top=${T}`);
    if (!w) { setShowAiSearch(true); return; }
    aiWinRef.current = w;
    try { w.focus(); } catch {}
    setShowAiSearch(false);
    setAiWinLive(true);
  };
  const openRateWindow = () => {
    if (!rateAccess) return;
    const existing = rateWinRef.current;
    if (existing && !existing.closed) { try { existing.focus(); } catch {} return; }
    const w = window.open('/?rateWindow=1', 'ass-rate');
    if (!w) { notify('팝업이 차단되어 금리 모니터링 창을 열지 못했습니다. 브라우저에서 팝업을 허용해 주세요.', 'warning'); return; }
    rateWinRef.current = w;
    try { w.focus(); } catch {}
  };
  useEffect(() => {
    const onMsg = (e) => {
      if (e.origin !== window.location.origin) return;
      const d = e.data;
      if (!d || typeof d !== 'object' || typeof d.type !== 'string' || !d.type.startsWith('rate:')) return;
      const reply = (msg) => { try { e.source?.postMessage(msg, window.location.origin); } catch {} };
      // 저장 가능 = 권한 + Drive 토큰 + 관리자 접속(impersonation) 아님 — 관리자 접속 중에는 사용자 폴더에 쓰지 않는다
      const canWrite = !!rateAccessRef.current && !!driveTokenRef.current && !adminViewingAsRef.current;
      if (d.type === 'rate:ping') {
        if (rateWinRef.current !== e.source) rateWinRef.current = e.source;   // 이 탭이 새로고침된 뒤의 재입양
        reply({ type: 'rate:pong', allowed: !!rateAccessRef.current, today: getTodayKST(), canWrite, isAdmin: !!rateIsAdminRef.current });
        return;
      }
      // ⑥ 설정(9-A) — 앱 탭이 사용자 Index_Data 폴더의 rate_monitor_settings.json을 읽고 쓴다.
      // ⚠️ saveDriveFile만 쓴다(루트 저장 가드 경유) · 버전 백업(saveVersionedBackup) 금지 — 백업 상한 정리가 기존 백업을 지운다.
      // ⚠️ 창이 보낸 내용은 믿지 않고 이 탭에서 기본값 위에 다시 병합·검증해 저장한다(손상값·범위 밖 값 차단).
      if (rateWinRef.current !== e.source) return;   // 입양된 창만
      if (d.type === 'rate:settingsLoad') {
        (async () => {
          if (!rateAccessRef.current) return reply({ type: 'rate:settings', reqId: d.reqId, ok: false, error: '권한이 없습니다' });
          const token = driveTokenRef.current;
          if (!token) return reply({ type: 'rate:settings', reqId: d.reqId, ok: false, error: 'Drive에 아직 연결되지 않았습니다' });
          try {
            const folderId = driveFolderIdRef.current || await ensureDriveFolderRef.current(token);
            const data = await loadDriveFile(token, folderId, DRIVE_FILES.RATE_SETTINGS);
            reply({ type: 'rate:settings', reqId: d.reqId, ok: true, data: data || null, canWrite });
          } catch (err) {
            reply({ type: 'rate:settings', reqId: d.reqId, ok: false, error: `설정을 불러오지 못했습니다 (${err?.message || err})` });
          }
        })();
        return;
      }
      // 지표 과거 기록(10-A) — 묶음 파일(rateHistStore.HIST_FILE_NAMES)만 읽고 쓴다. saveDriveFile만(버전 백업 없음)
      if (d.type === 'rate:histLoad') {
        (async () => {
          const token = driveTokenRef.current;
          if (!rateAccessRef.current || !token) return reply({ type: 'rate:hist', reqId: d.reqId, ok: false, error: '권한 또는 Drive 연결이 없습니다' });
          try {
            const folderId = driveFolderIdRef.current || await ensureDriveFolderRef.current(token);
            const bodies = await Promise.all(HIST_FILE_NAMES.map(n => loadDriveFile(token, folderId, n)));
            reply({ type: 'rate:hist', reqId: d.reqId, ok: true, files: Object.fromEntries(HIST_FILE_NAMES.map((n, i) => [n, bodies[i] || null])) });
          } catch (err) {
            reply({ type: 'rate:hist', reqId: d.reqId, ok: false, error: `과거 기록을 불러오지 못했습니다 (${err?.message || err})` });
          }
        })();
        return;
      }
      if (d.type === 'rate:histSave') {
        (async () => {
          if (!canWrite) return reply({ type: 'rate:histSaved', reqId: d.reqId, ok: false, error: '저장할 수 없습니다(권한·Drive 연결·관리자 접속 확인)' });
          if (!HIST_FILE_NAMES.includes(d.name) || !d.body || typeof d.body !== 'object') return reply({ type: 'rate:histSaved', reqId: d.reqId, ok: false, error: '허용되지 않은 파일입니다' });
          try {
            const token = driveTokenRef.current;
            const folderId = driveFolderIdRef.current || await ensureDriveFolderRef.current(token);
            await saveDriveFile(token, folderId, d.name, d.body);
            reply({ type: 'rate:histSaved', reqId: d.reqId, ok: true });
          } catch (err) {
            reply({ type: 'rate:histSaved', reqId: d.reqId, ok: false, error: `기록을 저장하지 못했습니다 (${err?.message || err})` });
          }
        })();
        return;
      }
      if (d.type === 'rate:settingsSave') {
        (async () => {
          if (!canWrite) return reply({ type: 'rate:settingsSaved', reqId: d.reqId, ok: false, error: adminViewingAsRef.current ? '관리자 접속 중에는 저장하지 않습니다' : '저장할 수 없습니다(권한 또는 Drive 연결 확인)' });
          try {
            const token = driveTokenRef.current;
            const folderId = driveFolderIdRef.current || await ensureDriveFolderRef.current(token);
            const merged = applySettingsFile(d.data, RATE_RULES, MANUAL_INPUTS);
            const file = buildSettingsFile(RATE_RULES, merged.rules, merged.manual, merged.notes, new Date().toISOString(), merged.history);
            await saveDriveFile(token, folderId, DRIVE_FILES.RATE_SETTINGS, file);
            reply({ type: 'rate:settingsSaved', reqId: d.reqId, ok: true, data: file });
          } catch (err) {
            reply({ type: 'rate:settingsSaved', reqId: d.reqId, ok: false, error: `저장하지 못했습니다 (${err?.message || err})` });
          }
        })();
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  // 보유 종목 매입가 — 관심종목 미니차트·종목 비교 차트 창의 가로선(사용자 요청 2026-10-30).
  // 정본은 portfolios(단일 소스)이고 계산은 watchlistChart.buildHoldings 한 곳이다(표의 '구매단가'와 같은 식).
  // ⚠️ STATE 로드 전에는 null('모른다') — 빈 객체를 보내면 받는 창이 '보유 없음'으로 알고 선을 지운다.
  // ⚠️ portfolios는 시세가 갱신될 때마다 바뀐다 → 결과 문자열로 한 번 걸러야 관심종목 창 전송이 폭주하지 않는다.
  const watchHoldingsJson = useMemo(
    () => (ledgerDataState === 'ready' ? JSON.stringify(buildHoldings(portfolios)) : ''),
    [portfolios, ledgerDataState],
  );
  const watchHoldings = useMemo(() => (watchHoldingsJson ? JSON.parse(watchHoldingsJson) : null), [watchHoldingsJson]);
  // 종목 이름 찾기 목록(StockSuggest)의 「보유」 후보 — 모든 계좌의 보유 종목(메모리만 · 사용자 요청 2026-12-15)
  useEffect(() => { setStockSearchHeld(watchHoldings ? holdingCatalog(watchHoldings) : []); }, [watchHoldings]);
  // 보유 종목 매수·매도 표시(사용자 요청 2026-12-02 — 종목 차트 창의 ▲ 매수 · ▼ 매도). 매입가와 같은 길·같은 규칙(로드 전 null · 문자열로 거름).
  const watchTradesJson = useMemo(
    () => (ledgerDataState === 'ready' ? JSON.stringify(buildTradeMarks(portfolios)) : ''),
    [portfolios, ledgerDataState],
  );
  const watchTrades = useMemo(() => (watchTradesJson ? JSON.parse(watchTradesJson) : null), [watchTradesJson]);
  // 계좌 수익률 차트 — 비교 종목 중 **이 계좌가** 보유한 종목의 매입가 점선(사용자 요청 2026-11-13).
  // 같은 buildHoldings 한 곳(표의 '구매단가'와 같은 식) · 이 계좌 자신의 차트라 TEST 계좌도 긋는다.
  const activeHoldings = useMemo(
    () => (activePortfolio ? buildHoldings([{ ...activePortfolio, isTest: false }]) : {}),
    [activePortfolio],
  );
  // 계좌 수익률 차트 — 비교 종목 중 이 계좌에서 사고판 종목의 매수 ▲·매도 ▼ 표시(사용자 요청 2026-12-03). 같은 buildTradeMarks 한 곳.
  const activeTrades = useMemo(
    () => (activePortfolio ? buildTradeMarks([{ ...activePortfolio, isTest: false }]) : {}),
    [activePortfolio],
  );

  // ── 관심종목 브릿지 ──
  const postToWatchlistWin = (msg) => {
    const w = watchlistWinRef.current;
    if (!w || w.closed) return;
    try { w.postMessage(msg, window.location.origin); } catch {}
  };
  useEffect(() => {
    if (watchlistWinNonce === 0) return;
    /**
     * ⚠️ **`dataState`를 반드시 함께 보낼 것.** 창의 writable이 첫 메시지만 보고 열리면 Drive 로드
     * 전 `groups: []`가 실려 온 메시지에도 쓰기가 열려, 창이 '아직 안 불러왔다'와 '저장된 게 없다'를
     * 구분하지 못한 채 편집 가능한 빈 목록을 띄우고 거기서 그룹 하나만 만들어도 **저장된
     * 관심종목을 덮는다**. `watchlistGroups`는 백업 복원 sticky(`_preserveStickyPersonalData`)라
     * 그 유실은 **백업으로도 되돌릴 수 없다**(가계부가 2026-08-30에 정확히 이 사고를 냈다).
     * ⚠️ `ledgerDataState`는 이름만 가계부일 뿐 **STATE 확정 직후 한 곳에서** 서는 앱 전역 신호다
     * — 별도 신호를 새로 만들면 두 값이 갈라진다.
     * ⚠️ deps에 `ledgerDataState` 필수 — 없으면 로드가 끝나도 창이 잠긴 채 남는다.
     */
    // 보기 상태(view)도 함께 싣는다 — 창은 dataState가 'ready'가 된 첫 메시지에서 한 번만 채택한다.
    // 보유 종목 매입가(holdings)도 싣는다 — 창의 미니차트·그 창에서 연 종목 차트 창이 읽기만 한다.
    postToWatchlistWin({ type: 'watchlist:live', groups: watchlistGroups, view: watchlistView, readOnly: !!adminViewingAs, dataState: ledgerDataState, holdings: watchHoldings, trades: watchTrades });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchlistGroups, watchlistView, adminViewingAs, ledgerDataState, watchlistWinNonce, watchHoldings, watchTrades]);

  useEffect(() => {
    const onMsg = (e) => {
      if (e.origin !== window.location.origin) return;   // ⚠️ 필수 — 교차 출처 메시지는 전부 무시
      const d = e.data;
      if (!d || typeof d !== 'object' || typeof d.type !== 'string' || !d.type.startsWith('watchlist:')) return;
      if (d.type === 'watchlist:ping') {
        // `d.need`가 초기 전송의 유일한 트리거(window.open 직후 보내면 about:blank라 버려진다).
        // 이 탭이 새로고침되면 ref가 비므로 살아 있는 창의 핑에서 **재입양**한다.
        if (d.need || watchlistWinRef.current !== e.source) { watchlistWinRef.current = e.source; setWatchlistWinNonce(n => n + 1); }
        try { e.source?.postMessage({ type: 'watchlist:pong' }, window.location.origin); } catch {}
        return;
      }
      if (!watchlistWinRef.current || e.source !== watchlistWinRef.current) return;   // 쓰기는 입양된 창만
      if (d.type === 'watchlist:groups') {
        // ⚠️ impersonation 읽기 전용은 **여기서도** 막아야 한다 — 창은 조작 가능한 URL로 열리므로
        //    창의 readOnly prop만으로는 부족하고 App 측 재확인이 정본이다(fail-closed).
        if (adminViewingAsRef.current) return;
        if (!Array.isArray(d.groups)) return;
        // 창이 보낸 것을 그대로 채택하지 말 것 — 최소한 객체가 아닌 항목은 거른다(렌더 예외 방지).
        setWatchlistGroups(d.groups.filter((g) => g && typeof g === 'object'));
      } else if (d.type === 'watchlist:view') {
        // 보기 상태(기간·정렬)도 관리자 열람 중에는 사용자 저장값을 바꾸지 않는다(인앱 팝업과 같은 규약).
        if (adminViewingAsRef.current) return;
        setWatchlistView(d.view);   // 정규화·같은 값 무시는 setter 안에서
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  // ⚠️ noopener 금지 — opener 브릿지가 이 기능의 전부다(impersonation 탭과 **정반대** 규칙).
  // ⚠️ 클릭 제스처 직후 **동기** window.open이라야 팝업 차단을 피한다.
  // ⚠️ features(width/height) 인자를 주면 크롬이 '팝업'으로 열어 주소창·확장 아이콘이 사라진다.
  const openWatchlistWindow = () => {
    const existing = watchlistWinRef.current;
    if (existing && !existing.closed) { try { existing.focus(); } catch {} setShowWatchlist(false); return; }
    const w = window.open('/?watchlistWindow=1', 'ass-watchlist');
    if (!w) {
      // 팝업 차단 → 인앱 팝업 유지(최악의 경우가 기존 동작이 되게 한다)
      setWatchlistWinBlocked(true);
      setShowWatchlist(true);
      return;
    }
    watchlistWinRef.current = w;
    // 이름이 같은 탭이 이미 있으면 window.open이 그 탭을 재사용하는데 브라우저가 항상 앞으로
    // 가져오지는 않는다 → 버튼을 눌렀는데 아무 일도 안 일어난 것처럼 보이지 않게 focus를 보강한다.
    try { w.focus(); } catch {}
    setWatchlistWinBlocked(false);
    setShowWatchlist(false);
  };

  const handleSave = () => {
    const currentPortfolios = buildPortfoliosState();
    // 정식 전체 state 스냅샷(saveStateRef.current) 기반 — 부분 state를 손으로 재구성하면
    // calendarMemos·watchlistGroups·seenAdminNotifIds 등 신규 필드가 PC 백업·Drive STATE에서 유실됨
    // (handleDownloadStateFile·handleAppClose와 동일 패턴).
    // 리밸런싱 목표비중 기록을 먼저 커밋해 이 저장본에 포함(setCalendarMemos는 비동기라 saveStateRef가
    // 아직 옛 값 → 명시 주입 필요). ⚠️ 기록이 실제 생겼을 때만 portfolioUpdatedAt을 올려야
    // useDriveSync의 STATE 저장 가드(portfolioUpdatedAt > lastSaved)를 통과한다(historyVerifyKey 버그와 동류).
    const nextMemos = flushRebalTargetSnapshot();
    const nextFlow = flushFlowSnapshot(); // 흐름도 미승격 편집 커밋 → payload에 명시 주입
    const nextBt = flushBacktestSnapshot(); // 백테스트 미승격 편집 커밋 → payload에 명시 주입
    const nextLedger = flushLedgerSnapshot(); // 가계부 미승격 편집 커밋 → payload에 명시 주입
    const memoTs = Date.now();
    if (nextMemos || nextFlow || nextBt || nextLedger) {
      portfolioUpdatedAtRef.current = memoTs;
      lastDriveSavedPortfolioUpdatedAtRef.current = 0;
    }
    const state = { ...saveStateRef.current, ...(nextMemos ? { calendarMemos: nextMemos } : {}), ...(nextFlow ? { flowMaps: nextFlow } : {}), ...(nextBt ? { backtestScenarios: nextBt } : {}), ...(nextLedger ? { ledgerBooks: nextLedger } : {}), ...((nextMemos || nextFlow || nextBt || nextLedger) ? { portfolioUpdatedAt: memoTs } : {}), portfolios: currentPortfolios, chartPrefsUpdatedAt: chartPrefsUpdatedAtRef.current };
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const now = new Date();
    const yy = String(now.getFullYear()).slice(2);
    const mo = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mi = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `백업_ ${yy}-${mo}-${dd}_${hh},${mi},${ss}.json`; a.click();
    // PC 다운로드와 동시에 Google Drive에도 백업
    if (driveTokenRef.current) {
      saveAllToDrive(state);
    }
  };

  const handleClearNotificationLog = async () => {
    clearNotificationLog();
    if (driveTokenRef.current) {
      try {
        const folderId = driveFolderIdRef.current || await ensureDriveFolder(driveTokenRef.current);
        await saveDriveFile(driveTokenRef.current, folderId, DRIVE_FILES.NOTIFICATION_LOG, { entries: [] });
      } catch {}
    }
  };

  const handleDeleteNotificationEntry = async (entry) => {
    const newLog = notificationLog.filter(e => e.id !== entry.id);
    setNotificationLog(newLog);
    if (driveTokenRef.current) {
      try {
        const folderId = driveFolderIdRef.current || await ensureDriveFolder(driveTokenRef.current);
        await saveDriveFile(driveTokenRef.current, folderId, DRIVE_FILES.NOTIFICATION_LOG, { entries: newLog });
      } catch {}
    }
  };

  // ── 관리자 앱 설정(app_settings.json) 공동 기록 — 4개 설정 저장 경로의 단일 진입점 ──
  // ⚠️ co-write 규약: 이 파일은 통째로 덮어써지므로 4값(youtubeUrl·notebookLinks·reportLinks·noticeFlags)을
  //    항상 함께 실어야 한다. 지점마다 손나열하면 하나가 빠져 그 필드가 빈 값으로 지워지므로 여기 한 곳에 모은다.
  // ⚠️ 401(토큰 만료) 무음 갱신 후 1회 재시도 — 과거엔 재시도가 없어 토큰이 만료된 관리자 세션에서
  //    저장·삭제가 전부 실패했다. 게다가 실패는 notify(벨 이력)로만 알렸는데 관리자 페이지는 App이
  //    <AdminPage/>만 early-return하는 전체화면이라 **벨·토스트가 아예 렌더되지 않는다** → 화면상
  //    '저장 실패'와 '아무 일도 안 일어남'이 완전히 동일했다(이번 버그의 근본 원인).
  //    그래서 실패 사유를 문자열로 반환해 호출부(AdminPage)가 카드 안에 인라인으로 띄운다.
  // 반환: 성공이면 null, 실패면 화면에 보여줄 오류 메시지
  const writeAppSettings = async (patch: Record<string, any>, isRetry = false): Promise<string | null> => {
    const token = driveTokenRef.current;
    if (!token) return 'Drive 인증이 필요합니다. 페이지를 새로고침해 다시 로그인하세요.';
    try {
      const folderId = driveFolderIdRef.current || await ensureDriveFolder(token);
      await saveDriveFile(token, folderId, DRIVE_FILES.SETTINGS, {
        youtubeUrl,
        notebookLinks,
        reportLinks: reportLinksFromUrl(reportUrl),
        noticeFlags,
        settingsSchema: SETTINGS_SCHEMA,
        ...patch,
      });
      settingsWrittenRef.current = true;   // 늦게 도착한 로드가 방금 저장한 값을 되돌리지 못하게
      return null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[설정] Drive 저장 실패:', msg);
      if (msg.includes('401') && !isRetry && tokenClientRef.current) {
        const newToken = await new Promise<string | null>(resolve => {
          pendingTokenResolveRef.current = resolve;
          tokenClientRef.current.requestAccessToken({ prompt: '' });
        });
        if (newToken) {
          driveTokenRef.current = newToken;
          setDriveToken(newToken);
          return writeAppSettings(patch, true);
        }
      }
      if (msg.includes('401')) return '로그인이 만료되었습니다. 페이지를 새로고침해 다시 로그인한 뒤 저장하세요.';
      if (msg.includes('403')) return 'Drive 권한 오류(403)로 저장하지 못했습니다. 다시 로그인해도 계속되면 관리자 계정 권한을 확인하세요.';
      return `Drive 저장 실패 — ${msg}`;
    }
  };

  // Apps Script 설정 시트 배포 — 일반 사용자에게 전달되는 유일한 경로.
  // ⚠️ Apps Script는 거부도 HTTP 200 + {success:false}로 답하므로 res.ok만 봐서는 실패를 놓친다.
  //    과거엔 fire-and-forget이라, 시트 기록이 실패하면 관리자 화면만 새 링크로 바뀌고 **모든 사용자는
  //    옛 링크에 무기한 묶였다**(어느 쪽에도 표시 없음). 이제 결과를 돌려 호출부가 경고를 띄운다.
  const deploySettingToSheet = async (key: string, value: string): Promise<boolean> => {
    try {
      const data = await callScript('setSettings', { key, value });
      return data?.success === true;
    } catch { return false; }
  };

  // 설정 시트 'reportLinks' 행 = 리포트 항목 + 분배금 링크 항목(utils.patchReportRow). 한쪽만 바꾸고 다른 쪽은
  // **시트의 현재 값**을 그대로 둔다(읽고-고쳐-쓰기). 관리자 메모리 값으로 다른 쪽을 채우면 로드 전 빈 값이
  // 모든 사용자의 리포트 링크를 지운다. getSettings가 error를 실어 오면 빈 배열이 와도 믿지 않고 실패로 끝낸다.
  // 시트 값과 같으면 쓰지 않는다 — 부팅 1회 배포가 다른 탭의 리포트 저장을 옛 값으로 되돌리는 창을 없앤다.
  // ⚠️ 호출은 sheetReportRowChainRef 한 줄로 직렬화한다(같은 탭의 리포트 저장과 분배금 배포가 서로를 덮지 않게).
  const sheetReportRowChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const patchSheetReportRow = async (patch: { report?: any[]; dividendLinks?: any[] }): Promise<boolean> => {
    let row: any;
    try {
      const d = await callScript('getSettings');
      if (!d || d.error) return false;
      row = typeof d.reportLinks === 'string' ? JSON.parse(d.reportLinks) : d.reportLinks;
    } catch { return false; }
    const next = patchReportRow(row, patch);
    if (JSON.stringify(next) === JSON.stringify(Array.isArray(row) ? row : [])) return true;
    return deploySettingToSheet('reportLinks', JSON.stringify(next));
  };

  // ── 분배금 링크 공유 ① 관리자 → 설정 시트(reportLinks 행의 분배금 항목) ──
  // 관리자 본인 STATE의 7칸이 정본이다. 정상 로드 뒤 세션 첫 1회 + 바뀔 때마다(1.5초 디바운스) 시트에 쓴다.
  // ⚠️ 키는 'reportLinks'다 — 배포된 Apps Script가 새 키 'dividendLinks'를 거부해 공유가 늘 실패했다(2026-11).
  // ⚠️ divLinksBootFor 게이트를 빼지 말 것 — 로드 전·실패·접속(impersonation) 복귀 직후의 기본값(빈 7칸)이나
  //    남의 링크가 배포되면 모든 분배금 사용자의 공유 칸이 그 값으로 덮인다.
  const divLinksLatestRef = useRef('');
  const divLinksDeployedRef = useRef('');
  const isRealAdmin = !!authUser && !adminViewingAs && authUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
  useEffect(() => {
    if (!isRealAdmin || divLinksBootFor !== authUser.email.toLowerCase()) return;
    const json = JSON.stringify(normalizeDividendLinks(dividendLinks));
    divLinksLatestRef.current = json;
    if (json === divLinksDeployedRef.current) return;
    const t = setTimeout(() => {
      sheetReportRowChainRef.current = sheetReportRowChainRef.current.then(async () => {
        const v = divLinksLatestRef.current;
        if (v === divLinksDeployedRef.current) return;
        setDividendLinksShareStatus('saving');
        const ok = await patchSheetReportRow({ dividendLinks: JSON.parse(v) });
        if (ok) divLinksDeployedRef.current = v;
        setDividendLinksShareStatus(ok ? 'ok' : 'fail');
      }).catch(() => setDividendLinksShareStatus('fail'));
    }, 1500);
    return () => clearTimeout(t);
  }, [isRealAdmin, divLinksBootFor, dividendLinks]);

  // ── 펀드 기준가 우편함 열쇠(2026-11-26, src/fundFeed.ts) — 관리자 본인 Drive Index_Data 폴더의 fund_nav_job.json ──
  // 맥미니 크롬 예약 작업("[ASS-PAGE-펀드 기준가 · 맥미니 크롬]")이 Drive 커넥터로 이 파일의 열쇠를 읽어 /api/fund-job에 기준가를 넣는다.
  // 세션마다 한 번 — 없거나 20일 지났으면 새 열쇠(앞 열쇠는 3일 더 통한다). ⚠️ STATE·버전 백업에 넣지 않는다 · saveDriveFile만.
  // ⚠️ divLinksBootFor 게이트(이 계정 STATE를 정상 로드 = Drive 연결됨) · 관리자 접속(impersonation) 중에는 하지 않는다(isRealAdmin).
  const fundJobKeyDoneRef = useRef('');
  useEffect(() => {
    if (!isRealAdmin || ADMIN_VIEW_EMAIL || divLinksBootFor !== authUser.email.toLowerCase()) return;
    const email = authUser.email.toLowerCase();
    if (fundJobKeyDoneRef.current === email) return;
    const token = driveTokenRef.current;
    if (!token) return;
    fundJobKeyDoneRef.current = email;
    (async () => {
      try {
        const folderId = driveFolderIdRef.current || await ensureDriveFolderRef.current(token);
        const r = await ensureFundJobKeyFile({
          load: () => loadDriveFile(token, folderId, DRIVE_FILES.FUND_NAV_JOB),
          save: (data) => saveDriveFile(token, folderId, DRIVE_FILES.FUND_NAV_JOB, data).then(() => {}),
        });
        if (r === 'fail') fundJobKeyDoneRef.current = ''; // 실패면 다음 새로고침(또는 로그인 상태가 바뀔 때) 다시 — 벨 알림 없음(시세 계층과 같은 정책)
      } catch { fundJobKeyDoneRef.current = ''; }
    })();
  }, [isRealAdmin, divLinksBootFor, authUser]);

  // ── 사진 인식 실패 분석 열쇠(2026-12-16, src/ocrLog.ts) — 관리자 본인 Drive Index_Data 폴더의 ocr_fix_job.json ──
  // Claude 예약 작업("[ASS-PAGE-사진 인식 실패 분석·수정]")이 Drive 커넥터로 이 파일의 열쇠를 읽어 /api/ocr-job에서 실패 기록을 받고 분석을 적는다.
  // 펀드 기준가 열쇠와 같은 규칙 — 세션마다 한 번 · 20일마다 새로 · ⚠️ STATE·버전 백업에 넣지 않는다 · 관리자 접속 중에는 하지 않는다.
  const ocrJobKeyDoneRef = useRef('');
  useEffect(() => {
    if (!isRealAdmin || ADMIN_VIEW_EMAIL || divLinksBootFor !== authUser.email.toLowerCase()) return;
    const email = authUser.email.toLowerCase();
    if (ocrJobKeyDoneRef.current === email) return;
    const token = driveTokenRef.current;
    if (!token) return;
    ocrJobKeyDoneRef.current = email;
    (async () => {
      try {
        const folderId = driveFolderIdRef.current || await ensureDriveFolderRef.current(token);
        const r = await ensureOcrJobKeyFile({
          load: () => loadDriveFile(token, folderId, DRIVE_FILES.OCR_FIX_JOB),
          save: (data) => saveDriveFile(token, folderId, DRIVE_FILES.OCR_FIX_JOB, data).then(() => {}),
        });
        if (r === 'fail') ocrJobKeyDoneRef.current = '';
      } catch { ocrJobKeyDoneRef.current = ''; }
    })();
  }, [isRealAdmin, divLinksBootFor, authUser]);

  // ── 여러 기기 동시 사용 ②-b 그림자 실행(hooks/useSyncShadow) — 관리자 본인·이 계정 STATE를 정상으로 읽은 뒤에만 · 저장·받기는 옛 방식 그대로 ──
  // ⚠️ 위 두 효과와 같은 관문(isRealAdmin · ADMIN_VIEW_EMAIL 아님 · divLinksBootFor) — 빼면 읽기 전 빈 화면 상태를 Drive 것과 견준다.
  useSyncShadow({
    ready: isRealAdmin && !ADMIN_VIEW_EMAIL && !!authUser && divLinksBootFor === authUser.email.toLowerCase(),
    email: authUser ? authUser.email.toLowerCase() : '',
    settled: histPhase === 'settled',
    driveTokenRef, driveFolderIdRef, saveStateRef, syncStatusRef, adminViewingAsRef,
  });

  // ── 분배금 링크 공유 ② 설정 시트 → 분배금 사용자(feature3) — 칸별 병합(utils.mergeSharedDividendLinks) ──
  // 결과 seen(dividendLinksSeen)은 STATE에 저장된다 — 다음 접속에서 '관리자가 바꾼 칸'만 골라 덮는 기준이다.
  // 관리자 접속(impersonation) 중에는 사용자 데이터를 바꾸지 않는다.
  useEffect(() => {
    if (!authUser || adminViewingAs || !sharedDividendLinks || !userFeatures.feature3) return;
    if (authUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) return;
    if (divLinksBootFor !== authUser.email.toLowerCase()) return;
    const r = mergeSharedDividendLinks(dividendLinks, sharedDividendLinks, dividendLinksSeen);
    if (!r) return;
    if (r.changed) setDividendLinks(r.links);
    if (r.seenChanged) setDividendLinksSeen(r.seen);
  }, [authUser, adminViewingAs, sharedDividendLinks, userFeatures.feature3, divLinksBootFor, dividendLinks, dividendLinksSeen]);

  const dividendLinksNote = isRealAdmin
    ? (dividendLinksShareStatus === 'fail'
      ? { tone: 'error', text: '분배금 사용자 공유 실패 — 새로고침하면 다시 시도합니다' }
      : dividendLinksShareStatus === 'saving'
        ? { tone: 'info', text: '분배금 사용자에게 공유하는 중…' }
        : dividendLinksShareStatus === 'ok'
          ? { tone: 'ok', text: '분배금 사용자에게 공유됨' }
          : { tone: 'info', text: '이 링크는 분배금 사용자에게 공유됩니다' })
    : (dividendLinksSeen ? { tone: 'info', text: '관리자가 공유한 링크입니다. 관리자가 같은 칸을 바꾸면 그 칸은 관리자 값으로 바뀝니다.' } : null);

  const handleSetYoutubeUrl = async (url: string) => {
    // 관리자 Drive가 정본 — Apps Script 상태와 무관하게 즉시 반영
    const err = await writeAppSettings({ youtubeUrl: url });
    if (err) { notify(`YouTube 링크 저장 실패 — ${err}`, 'error'); return { ok: false, message: err }; }
    setYoutubeUrl(url);
    const deployed = await deploySettingToSheet('youtubeUrl', url);
    return { ok: true, warning: deployed ? undefined : SHEET_DEPLOY_WARN };
  };

  // 학습자료 HTML 파일을 관리자 Drive에 업로드(공개 권한 부여) → fileId 반환. AdminPage가 notebookLinks에 등록.
  const handleUploadStudyMaterial = async (file: File): Promise<string> => {
    const token = driveTokenRef.current;
    if (!token) { notify('Drive 인증 필요', 'error'); throw new Error('no-token'); }
    const folderId = driveFolderIdRef.current || await ensureDriveFolder(token);
    const htmlContent = await file.text();
    const safeName = `study_${Date.now()}_${file.name.replace(/[^\w.\-]/g, '_')}`;
    return await uploadHtmlStudyMaterial(token, folderId, safeName, htmlContent);
  };

  // 학습자료 링크 삭제 시 Drive 원본 HTML 파일도 정리 (fileId 보유 항목만)
  const handleDeleteStudyMaterialFile = async (fileId: string): Promise<void> => {
    const token = driveTokenRef.current;
    if (!token || !fileId) return;
    await deleteDriveFileById(token, fileId);
  };

  const handleSetNotebookLinks = async (links: {title: string, url?: string, fileId?: string, createdAt: number, kind?: string, gone?: boolean}[]) => {
    // 관리자 Drive가 정본 — Apps Script 상태와 무관하게 즉시 반영
    const err = await writeAppSettings({ notebookLinks: links });
    if (err) { notify(`학습자료 링크 저장 실패 — ${err}`, 'error'); return { ok: false, message: err }; }
    setNotebookLinks(links);
    const deployed = await deploySettingToSheet('notebookLinks', JSON.stringify(links));
    return { ok: true, warning: deployed ? undefined : SHEET_DEPLOY_WARN };
  };

  // 세미나 보고서(src/seminarReports.ts) — 기다리는 사이 바뀐 목록·설정을 쓰도록 마지막 값을 ref 로 든다.
  const nbLatestRef = useRef({ links: notebookLinks, set: handleSetNotebookLinks, notice: noticeFlags.notebook !== false });
  nbLatestRef.current = { links: notebookLinks, set: handleSetNotebookLinks, notice: noticeFlags.notebook !== false };
  const seminarCanWrite = () => !ADMIN_VIEW_EMAIL && !adminViewingAsRef.current && !!driveTokenRef.current
    && authUser?.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
  const listSeminarReports = async (): Promise<SeminarReport[]> => {
    const token = driveTokenRef.current;
    if (!token) throw new Error('no-token');
    return seminarReportsOf(await listDriveFolderHtml(token, SEMINAR_FOLDER_ID));
  };
  // 사용자 뷰어(/api/study-material)로 읽어 본다 — 읽히면 공개 공유가 된 것이고, <title> 을 링크 이름으로 쓴다.
  const seminarPeek = async (fileId: string): Promise<{ ok: boolean; title: string | null }> => {
    try {
      const res = await fetch(`/api/study-material?id=${encodeURIComponent(fileId)}`);
      if (!res.ok) return { ok: false, title: null };
      return { ok: true, title: htmlTitleOf(await res.text()) };
    } catch { return { ok: false, title: null }; }
  };
  const seminarNotify = (titles: string[]) => {
    if (!nbLatestRef.current.notice) return;
    for (const t of titles) callScript('sendNotification', { targetEmail: '__notebook__', message: notebookNoticeMessage(t), type: 'info' }).catch(() => {});
  };
  const handleSeminarList = async () => {
    const reports = await listSeminarReports();
    const links = nbLatestRef.current.links;
    const have = linkedFileIds(links);
    const gone = new Set(links.filter(l => l.gone && l.fileId).map(l => l.fileId as string));
    return reports.map(r => ({ ...r, linked: have.has(r.fileId) && !gone.has(r.fileId), gone: gone.has(r.fileId) }));
  };
  const handleSeminarAdd = async (report: SeminarReport): Promise<{ ok: boolean; message?: string }> => {
    if (!seminarCanWrite()) return { ok: false, message: '관리자 접속 중에는 저장하지 않습니다' };
    const peek = await seminarPeek(report.fileId);
    if (!peek.ok) return { ok: false, message: '읽지 못함 — 드라이브에서 「링크가 있는 사람 보기」로 공유' };
    const links = nbLatestRef.current.links;
    const next = addSeminarLink(links, report, peek.title, Date.now());
    if (next === links) return { ok: true };
    const r = await nbLatestRef.current.set(next);
    if (!r?.ok) return { ok: false, message: (r as any)?.message };
    if (!links.some(l => l.fileId === report.fileId)) seminarNotify([next[0].title]);
    return { ok: true };
  };

  // 관리자 로그인 때 한 번 — SEMINAR_SINCE 이후의 강연 보고서를 목록 맨 위에 더한다(지운 것은 다시 더하지 않음).
  useEffect(() => {
    if (!seminarSyncReady || seminarSyncedRef.current) return;
    seminarSyncedRef.current = true;
    (async () => {
      try {
        if (!seminarCanWrite()) return;
        const adds = seminarAutoAdds(nbLatestRef.current.links, await listSeminarReports());
        if (adds.length === 0) return;
        const ok: Array<{ report: SeminarReport; title: string | null }> = [];
        for (const report of adds.slice(0, 10)) {
          const peek = await seminarPeek(report.fileId);
          if (peek.ok) ok.push({ report, title: peek.title });
        }
        if (ok.length === 0 || !seminarCanWrite()) return;
        const links = nbLatestRef.current.links;
        const fresh = ok.filter(x => !linkedFileIds(links).has(x.report.fileId));
        if (fresh.length === 0) return;
        const added = seminarNewLinks(fresh, links, Date.now());
        const r = await nbLatestRef.current.set([...added, ...links]);
        if (r?.ok) seminarNotify(added.map(l => l.title));
      } catch (e) {
        console.warn('[세미나 보고서] 자동 연결 실패:', e);
      }
    })();
  }, [seminarSyncReady]);

  // 시장동향 리포트 URL — 유튜브 채널 링크와 동일한 '단일 URL 바로가기'.
  // ⚠️ 저장 키는 기존 'reportLinks'를 재사용한다(Apps Script 화이트리스트 — 재배포 불필요). 상세는
  //    reportLinksFromUrl 주석 참조. 빈 문자열이면 빈 배열이 저장돼 사용자 아이콘이 비활성으로 떨어진다.
  // ⚠️ 시트 행에는 분배금 링크 항목이 함께 있다 — 통째로 쓰지 말고 patchSheetReportRow로 리포트 항목만 바꾼다.
  const handleSetReportUrl = async (url: string) => {
    const links = reportLinksFromUrl(url);
    const next = reportUrlFromLinks(links);
    // 관리자 Drive가 정본 — Apps Script 상태와 무관하게 즉시 반영
    const err = await writeAppSettings({ reportLinks: links });
    if (err) { notify(`시장동향 리포트 링크 저장 실패 — ${err}`, 'error'); return { ok: false, message: err }; }
    setReportUrl(next);
    const run = sheetReportRowChainRef.current.then(() => patchSheetReportRow({ report: links }));
    sheetReportRowChainRef.current = run;
    const deployed = await run;
    return { ok: true, warning: deployed ? undefined : SHEET_DEPLOY_WARN };
  };

  // 학습자료 등록 시 사용자 공지 발송 여부('공지 ON/OFF') — 관리자 Drive app_settings.json에만 저장.
  // 일반 사용자는 읽지 않는 관리자 전용 설정이라 Apps Script 배포는 하지 않는다
  // (setSettings는 키 화이트리스트가 있어 새 키를 받지도 않는다 — 시트/재배포 불필요).
  const handleSetNoticeFlags = async (flags: { notebook: boolean }) => {
    const err = await writeAppSettings({ noticeFlags: flags });
    if (err) { notify(`공지 설정 저장 실패 — ${err}`, 'error'); return { ok: false, message: err }; }
    setNoticeFlags(flags);
    return { ok: true };
  };

  // 관리자가 사용자의 목표 비중을 변경했을 때 호출 — 관리자 접속(impersonation) 세션당 알림 1건만 발송.
  // ⚠️ 회귀 주의: 과거엔 5초 디바운스만 있어, 여러 종목을 하나씩 고치면(편집 간격 > 5초) 그때마다
  // 1건씩 계속 발송됐다. adminTargetNotifSentRef가 발송 완료한 대상 이메일을 래치해 같은 세션에서는
  // 몇 종목·몇 번을 고쳐도 1건으로 끝난다. 래치 해제는 세션 시작 지점 2곳(handleLoginApproved,
  // authUser 변경 effect)에서만 — 여기서 풀면 '세션당 1회'가 깨진다.
  // 디바운스 5초는 유지: 연속 편집을 한 요청으로 모으고, 실수로 되돌린 변경까지는 알리지 않는다.
  const notifyUserOfAdminTargetChange = () => {
    const targetEmail = adminViewingAsRef.current;
    if (!targetEmail) return;
    if (adminTargetNotifSentRef.current === targetEmail) return; // 이번 세션에서 이미 발송함
    if (adminTargetNotifTimerRef.current) clearTimeout(adminTargetNotifTimerRef.current);
    adminTargetNotifTimerRef.current = setTimeout(() => {
      adminTargetNotifTimerRef.current = null;
      const finalEmail = adminViewingAsRef.current;
      if (!finalEmail) return;
      if (adminTargetNotifSentRef.current === finalEmail) return;
      adminTargetNotifSentRef.current = finalEmail; // 발송 직전에 래치 (중복 발송 방지)
      // ⚠️ 발송이 실패하면 래치를 되돌린다 — 세션당 1회는 '성공 1건'을 뜻한다. 낙관적으로 래치만 남기면
      // 일시 장애(네트워크 단절·5xx) 1회로 그 세션 공지가 영영 사라진다(변경 전엔 다음 편집이 재발송해
      // 자연 복구됐다). Apps Script는 거부도 200 + {success:false}로 답하므로 본문까지 본다.
      callScript('sendNotification', { targetEmail: finalEmail, message: '목표 비중이 수정되었습니다.', type: 'warning' })
        .then(data => data?.success === true)
        .catch(() => false)
        .then(ok => {
          // 늦게 온 응답이 다른 세션의 래치를 지우지 않도록 대상 일치 확인
          if (!ok && adminTargetNotifSentRef.current === finalEmail) adminTargetNotifSentRef.current = null;
        });
    }, 5000);
  };

  const handleDriveSave = () => {
    const currentPortfolios = buildPortfoliosState();
    const nextMemos = flushRebalTargetSnapshot(); // 목표비중 기록 커밋 → 아래 payload에 명시 주입
    const nextFlow = flushFlowSnapshot();         // 흐름도 미승격 편집 커밋 → 아래 payload에 명시 주입
    const nextBt = flushBacktestSnapshot();       // 백테스트 미승격 편집 커밋 → 아래 payload에 명시 주입
    const nextLedger = flushLedgerSnapshot();     // 가계부 미승격 편집 커밋 → 아래 payload에 명시 주입
    // portfolioUpdatedAt이 없으면 saveAllToDrive의 guard(0 > 0)가 항상 false → STATE 저장 안됨
    // 수동 저장은 항상 강제 저장되어야 하므로 새 타임스탬프 생성 후 guard 초기화
    const newUpdatedAt = Date.now();
    portfolioUpdatedAtRef.current = newUpdatedAt;
    lastDriveSavedPortfolioUpdatedAtRef.current = 0;
    // 정식 전체 state 스냅샷(saveStateRef.current) 기반 — 부분 state를 손으로 재구성하면
    // calendarMemos·watchlistGroups·seenAdminNotifIds 등 신규 필드가 Drive STATE·수동 백업에서
    // 유실된다(과거 '저장' 버튼이 메모 달력을 지우던 원인 — handleAppClose와 동일 패턴으로 보장).
    const state = { ...saveStateRef.current, ...(nextMemos ? { calendarMemos: nextMemos } : {}), ...(nextFlow ? { flowMaps: nextFlow } : {}), ...(nextBt ? { backtestScenarios: nextBt } : {}), ...(nextLedger ? { ledgerBooks: nextLedger } : {}), portfolios: currentPortfolios, portfolioUpdatedAt: newUpdatedAt, chartPrefsUpdatedAt: chartPrefsUpdatedAtRef.current };
    if (driveTokenRef.current) {
      saveAllToDrive(state, 'manual'); // 수동 저장 → 타임스탬프 백업 포함
    } else {
      notify('☁️ Drive 미연결 — 먼저 Drive를 연결해 주세요', 'warning');
    }
  };

  const handleDownloadStateFile = () => {
    const currentPortfolios = buildPortfoliosState();
    const nextMemos = flushRebalTargetSnapshot(); // 목표비중 기록 커밋 → 아래 payload에 명시 주입
    const nextFlow = flushFlowSnapshot();         // 흐름도 미승격 편집 커밋 → 아래 payload에 명시 주입
    const nextBt = flushBacktestSnapshot();       // 백테스트 미승격 편집 커밋 → 아래 payload에 명시 주입
    const nextLedger = flushLedgerSnapshot();     // 가계부 미승격 편집 커밋 → 아래 payload에 명시 주입
    const newUpdatedAt = Date.now();
    // 정식 전체 state 스냅샷(saveStateRef.current) 기반 — 부분 state를 손으로 재구성하면
    // calendarMemos·seenAdminNotifIds·intDashCompStocks 등 신규/추가 필드가 누락되어
    // PC 백업 파일에서 유실된다(handleAppClose와 동일 패턴으로 메인 저장 필드 보장).
    const state = { ...saveStateRef.current, ...(nextMemos ? { calendarMemos: nextMemos } : {}), ...(nextFlow ? { flowMaps: nextFlow } : {}), ...(nextBt ? { backtestScenarios: nextBt } : {}), ...(nextLedger ? { ledgerBooks: nextLedger } : {}), portfolios: currentPortfolios, portfolioUpdatedAt: newUpdatedAt };
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
    a.href = url;
    a.download = `portfolio_state_${dateStr}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAppClose = async () => {
    const currentPortfolios = buildPortfoliosState();
    const nextMemos = flushRebalTargetSnapshot(); // 목표비중 기록 커밋 → 아래 payload에 명시 주입
    const nextFlow = flushFlowSnapshot();         // 흐름도 미승격 편집 커밋 → 아래 payload에 명시 주입
    const nextBt = flushBacktestSnapshot();       // 백테스트 미승격 편집 커밋 → 아래 payload에 명시 주입
    const nextLedger = flushLedgerSnapshot();     // 가계부 미승격 편집 커밋 → 아래 payload에 명시 주입
    const newUpdatedAt = Date.now();
    // 정식 전체 state 스냅샷(saveStateRef.current) 기반 저장 — 부분 state를 손으로 재구성하면
    // chartPrefs.intDashCompStocks(통합 대시보드 비교종목)·seenAdminNotifIds 등이 누락되어
    // "앱 닫기"로 종료할 때마다 비교종목이 초기화되던 버그 방지 (메인 저장과 동일 필드 보장)
    const state = { ...saveStateRef.current, ...(nextMemos ? { calendarMemos: nextMemos } : {}), ...(nextFlow ? { flowMaps: nextFlow } : {}), ...(nextBt ? { backtestScenarios: nextBt } : {}), ...(nextLedger ? { ledgerBooks: nextLedger } : {}), portfolios: currentPortfolios, portfolioUpdatedAt: newUpdatedAt };
    const minWait = new Promise<void>(r => setTimeout(r, 2000));
    // ⚠️ STATE를 Drive에서 불러오지 못한 세션이면 쓰지 않는다 — 이 경로는 saveAllToDrive를 거치지 않고
    //    STATE를 직접 덮어쓰므로 그 게이트가 닿지 않는다(빈 계좌 목록이 실제 데이터를 지운다).
    if (driveTokenRef.current && stateAppliedRef.current) {
      const token = driveTokenRef.current;
      const { stockHistoryMap: _shm, marketIndices: _mi, marketIndicators: _mInd, indicatorHistoryMap: _ihm, ...stateCore } = state;
      const savePromise = (async () => {
        try {
          const folderId = await ensureDriveFolder(token);
          // 새 저장·받기 길이면 그 길로(받을 것이 있으면 합쳐서) — null이면 이 탭은 옛 방식
          const viaSync = await syncCloseSave(state);
          if (viaSync === null) await saveDriveFile(token, folderId, DRIVE_FILES.STATE, stateCore);
          else if (!viaSync.ok) return;
          const { stockHistoryMap: _s2, marketIndices: _m2, marketIndicators: _mi2, indicatorHistoryMap: _ih2, ...syncedCore } = saveStateRef.current || state;
          await saveVersionedBackup(token, folderId, viaSync === null ? stateCore : syncedCore, 'auto');
          lastAutoBackupAtRef.current = Date.now();   // 같은 날 탭 숨김이 auto 백업을 한 번 더 내지 않게
        } catch {}
      })();
      await Promise.all([minWait, savePromise]);
    } else {
      await minWait;
    }
    window.close();
  };

  const today = new Date().toISOString().split('T')[0];
  // 화면(HistoryPanel)과 같은 공용 함수·같은 평가액 소스·같은 날짜별 환율을 태운다
  // (흐름 보정만 이식하고 평가액 소스를 raw로 두면 보류 판정 자체가 갈린다).
  // ⚠️ 알려진 한계: activeCloseEvalByDate는 해외·현금성 계좌에서 빈 Map이라(:975) 그 계좌들은
  //    CSV가 저장 evalAmount로 폴백한다. 해외는 화면이 날짜별 환율로 재계산하므로 CSV와
  //    평가자산·일간 손익이 어긋난다(기존 동작 유지 — 해소하려면 해외 재계산을 App으로 승격해야 함).
  const handleDownloadCSV = () => downloadCSV(`ISA_자산추이_${today}.csv`, buildHistoryCSV(
    history, depositHistory, depositHistory2,
    activePortfolioAccountType === 'overseas'
      ? krwFlowRateOf(indicatorHistoryMap, marketIndicators.usdkrw)
      : undefined,
    activeCloseEvalByDate,
    activeBookByDate,
  ));
  const handleLookupDownloadCSV = () => downloadCSV(`ISA_지정일비교_${today}.csv`, buildLookupCSV(lookupRows, history, comparisonMode, totals.totalEval));
  const handleDepositDownloadCSV = () => downloadCSV(`입금내역_${today}.csv`, buildDepositCSV(depositWithSum));
  const handleWithdrawDownloadCSV = () => downloadCSV(`출금내역_${today}.csv`, buildDepositCSV(depositWithSum2));

  const handleSearchClick = () => {
    if (!dateRange.start && !dateRange.end) return;
    setAppliedRange({ start: dateRange.start, end: dateRange.end });
    setChartPeriod('custom');
  };


  // 로그인 완료 후 Drive 초기화 + 시장 데이터 수집
  useEffect(() => {
    if (!authUser || !driveLoadReady) return;

    // 로그인 완료 즉시 오버레이 표시 — Drive 로딩 전 구간부터 차단
    setIsInitialLoading(true);
    startIntroOnce();

    const token = authUser.token;

    // Drive 토큰 설정 (항상 Drive 우선 로드)
    driveTokenRef.current = token;
    setDriveToken(token);
    setDriveStatus('');

    const bgTimer = setTimeout(async () => {
      initTokenClient();

      // 항상 Drive에서 최신 데이터 로드 — localStorage 캐시 사용 안 함
      const drivePortfolio = await loadFromDrive(token, true);
      if (drivePortfolio === null && syncStatusRef.current !== 'error') {
        // 완전 신규 사용자 (파일 없음, 오류 아님): 초기 포트폴리오 생성
        const newId = generateId();
        const today = new Date().toISOString().split('T')[0];
        const initP = { id: newId, name: '내 포트폴리오', startDate: today, portfolioStartDate: today, portfolio: [{ id: generateId(), type: 'deposit', depositAmount: 0 }], principal: 0, history: [], depositHistory: [], depositHistory2: [], settings: { mode: 'rebalance', amount: 1000000 } };
        setPortfolios([initP]);
        setActivePortfolioId(newId);
      }

      // ⚠️ STATE가 확정된 **바로 이 지점**에서 가계부 잠금을 푼다(뒤의 부수 로드들을 기다리지 않는다).
      //    '파일 없음'(신규 사용자)은 정당한 빈 장부라 ready, 로드 **실패**는 error로 잠근다 —
      //    Drive엔 기록이 있는데 못 읽은 상태에서 편집을 허용하면 다음 저장이 그 기록을 덮는다.
      setLedgerDataState(syncStatusRef.current === 'error' ? 'error' : 'ready');
      if (syncStatusRef.current !== 'error') setDivLinksBootFor(authUser.email.toLowerCase());

      // ⚠️ 여기서 오버레이를 닫지 않는다(사용자 확정 2026-09) — 로딩 팝업이 '과거 종가 동기화'까지 담당하고,
      //    닫히는 순간 앱이 완전한 상태여야 한다. 해제는 아래 '정착(settled) 시 해제' effect 한 곳이 맡는다.
      //    (안전장치는 LoadingOverlay 자체의 5초 수동 버튼 + 20초 자동 해제 — 첫 세션처럼 이력이 긴 경우
      //     그 시점부터는 배경에서 계속 받고 사용자는 앱을 쓴다.)
      awaitingSettleRef.current = true;

      // 시장지표 수집 (백그라운드)
      fetchMarketIndicators();

      // 전체 계좌 현재가 일괄 갱신 — 아래 부수 로드 5건과 **병행**. ref 동기화 뒤에 쏘도록 effect에 위임한다
      // (bootRefreshSeq 선언부 주석 참조). 여기서 refreshPrices()를 직접 부르면 빈 계좌를 읽는다.
      const bootStarted = new Promise<{ run: Promise<void> } | null>(resolve => { bootRefreshResolveRef.current = resolve; });
      setBootRefreshSeq(s => s + 1);

      // dividendTaxHistory는 별도 파일이므로 항상 Drive에서 로드
      try {
        const taxFolderId = driveFolderIdRef.current || await ensureDriveFolder(token);
        const taxData = await loadDriveFile(token, taxFolderId, DRIVE_FILES.DIVIDEND_TAX) as Record<string, any>;
        if (taxData && typeof taxData === 'object') setDividendTaxHistory(taxData);
      } catch {}

      // 알림 이력 Drive에서 복원
      try {
        const logFolderId = driveFolderIdRef.current || await ensureDriveFolder(token);
        const logData = await loadDriveFile(token, logFolderId, DRIVE_FILES.NOTIFICATION_LOG) as any;
        if (logData?.entries?.length > 0) setNotificationLog(logData.entries);
      } catch {}

      // 앱 설정 로드
      // 관리자: Drive가 정본. Drive 파일 없으면 Apps Script로 마이그레이션 (1회) 후 Drive에 저장
      // 일반 사용자: Drive 캐시 우선 → Apps Script로 갱신
      const isAdmin = authUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
      let driveSettingsFound = false;
      // 공지 ON/OFF는 Apps Script에 없는 Drive 전용 값 → 아래 마이그레이션 저장이 덮어쓰지 않도록
      // 로드값을 지역 변수로 들고 간다(setState는 이 클로저에 반영되지 않음).
      let loadedNoticeFlags = NOTICE_FLAGS_DEFAULT;
      // ⚠️ 읽기 성공 여부를 따로 추적한다. loadDriveFile은 '파일 없음'만 null이고 401/5xx/네트워크 오류는
      // throw → catch가 삼키면 loadedNoticeFlags가 기본 ON으로 남는데, 그 상태로 아래 마이그레이션 저장이
      // 돌면 관리자가 저장해 둔 '공지 OFF'가 사용자 행동 없이 ON으로 되살아난다(noticeFlags는 Apps Script
      // 사본이 없어 복구 불가). 파일이 없는 최초 마이그레이션은 readOk=true라 종전대로 저장된다.
      let settingsReadOk = false;
      try {
        const settingsFolderId = driveFolderIdRef.current || await ensureDriveFolder(token);
        const driveSettings = await loadDriveFile(token, settingsFolderId, DRIVE_FILES.SETTINGS) as any;
        settingsReadOk = true;
        if (driveSettings) {
          // ⚠️ 이 세션에서 관리자가 이미 설정을 저장했다면 반영을 건너뛴다 — 늦게 도착한 로드가
          //    방금 저장한 값을 저장 이전 값으로 되돌린다(로드 중 저장 시 재현).
          if (!settingsWrittenRef.current) {
            if (driveSettings.youtubeUrl) setYoutubeUrl(driveSettings.youtubeUrl);
            if (Array.isArray(driveSettings.notebookLinks)) setNotebookLinks(driveSettings.notebookLinks);
            if (Array.isArray(driveSettings.reportLinks)) setReportUrl(reportUrlFromLinks(driveSettings.reportLinks));
          }
          loadedNoticeFlags = normalizeNoticeFlags(driveSettings.noticeFlags);
          if (!settingsWrittenRef.current) setNoticeFlags(loadedNoticeFlags);
          // 정본 마커가 있으면 값이 전부 비어 있어도 Drive가 정본(= 관리자가 링크를 지운 상태).
          // 마커 없는 레거시 파일만 종전대로 "값이 비면 Apps Script 폴백 허용".
          driveSettingsFound = isAuthoritativeSettings(driveSettings)
            || !!(driveSettings.youtubeUrl || driveSettings.notebookLinks?.length > 0 || driveSettings.reportLinks?.length > 0);
        }
      } catch {}
      if (!settingsWrittenRef.current && (!isAdmin || !driveSettingsFound)) {
        // 일반 사용자는 항상, 관리자는 Drive 파일 없을 때만 (최초 마이그레이션)
        try {
          // ⚠️ error 응답(권한·토큰 만료)은 빈 값으로 덮지 않는다 — 덮으면 아래 Drive 캐시 저장이 링크를 지운다.
          const settingsData = await callScript('getSettings');
          if (settingsData && !settingsData.error) {
            const yu = settingsData.youtubeUrl || '';
            const rawNl = settingsData.notebookLinks;
            const nl: any[] | null = rawNl ? (Array.isArray(rawNl) ? rawNl : (() => { try { return JSON.parse(rawNl); } catch { return null; } })()) : null;
            const rawRl = settingsData.reportLinks;
            const rl: any[] | null = rawRl ? (Array.isArray(rawRl) ? rawRl : (() => { try { return JSON.parse(rawRl); } catch { return null; } })()) : null;
            const ru = reportUrlFromLinks(rl);
            setYoutubeUrl(yu);
            if (Array.isArray(nl)) setNotebookLinks(nl);
            if (Array.isArray(rl)) setReportUrl(ru);
            if (!isAdmin) setSharedDividendLinks(sharedDividendLinksFromReportRow(rl) ?? parseSharedDividendLinks(settingsData.dividendLinks));
            // 관리자: Drive에 저장 (이후 Drive가 정본으로 동작)
            // 일반 사용자: Drive에 캐시 저장
            // ⚠️ 읽기가 실패한 세션에서는 저장을 건너뛴다 — 파일 내용을 모르는 채로 전체 교체하면
            // 저장돼 있던 noticeFlags(공지 OFF)를 기본 ON으로 지운다. 링크·유튜브는 Apps Script
            // 시트가 정본이라 이번 회차를 걸러도 다음 로그인에서 그대로 복원된다.
            try {
              if (settingsReadOk) {
                const folderId = driveFolderIdRef.current || await ensureDriveFolder(token);
                // 리포트는 단일 URL로 정규화해 저장한다 — 레거시 다중 링크는 첫 URL만 승계(의도).
                // ⚠️ settingsSchema 마커 필수 — 이 마이그레이션이 곧 "이후 Drive가 정본" 선언이다.
                //    빠뜨리면 링크를 전부 지운 순간 다시 시트 폴백이 돌아 옛 링크가 되살아난다.
                await saveDriveFile(token, folderId, DRIVE_FILES.SETTINGS, { youtubeUrl: yu, notebookLinks: Array.isArray(nl) ? nl : [], reportLinks: reportLinksFromUrl(ru), noticeFlags: loadedNoticeFlags, settingsSchema: SETTINGS_SCHEMA });
              }
            } catch {}
          }
        } catch {}
      }

      if (isAdmin && settingsReadOk && driveSettingsFound && !ADMIN_VIEW_EMAIL) setSeminarSyncReady(true);

      // 관리자 공지 확인 (관리자 본인 제외)
      if (authUser.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
        try {
          // 스크립트가 전체·묶음 공지와 본인 공지만 돌려준다(다른 사용자 이메일 비노출) — 묶음 판정은 여기서.
          const notifsData = await callScript('getNotifications');
          if (notifsData) {
            const all: AdminNotification[] = notifsData.notifications || [];
            const myAll = all.filter(n =>
              notifTargetsUser(n.targetEmail, authUser.email, userFeatures.notebookEnabled)
            );
            const myNotifs = myAll.filter(n => !seenAdminNotifIdsRef.current.includes(n.id));
            if (myNotifs.length > 0) {
              setPendingAdminNotifs(myNotifs);
            }
          }
        } catch {}
      }

      // ⚠️ 옛 '총자산현황으로 이동'(강제 복귀)은 삭제 — showIntegratedDashboard 초기값이 true라 정상 부팅에선
      //    no-op이고, 오버레이를 닫고 이동한 사용자만 통합 대시보드로 되돌려 보내던 부작용뿐이었다.
      // 첫 시세 갱신 완료 대기 — effect가 제때 못 쐈으면(언마운트 등) 직접 쏜다(그때는 렌더가 이미 끝난 지 오래다).
      const started = await Promise.race([bootStarted, new Promise<null>(r => setTimeout(() => r(null), BOOT_REFRESH_START_TIMEOUT_MS))]);
      await (started ? started.run : refreshPrices());

      // 세션 초기화 (관리자 페이지 「접속 중」 표시 · 접속 기록)
      initSession();

      isInitialLoad.current = false;
      // 하루 1회 종료 백업의 기준 시각 시드(비차단) — Drive 목록의 최신 auto 백업 createdTime.
      seedLastAutoBackupAt();
      // ⚠️ 옛 STOCK 백그라운드 로드는 삭제 — STOCK은 loadFromDrive가 STATE와 함께 로드한다(STOCK-first).
    }, 400);

    return () => clearTimeout(bgTimer);
  }, [authUser, driveLoadReady]);

  // Admin Page 모드 전용 settings 로드
  // driveLoadReady=false 상태(포트폴리오 로드 없이 관리자 페이지 직접 진입)에서만 실행
  useEffect(() => {
    if (!showAdminPage || !authUser || driveLoadReady) return;
    const token = driveTokenRef.current;
    if (!token) return;
    // ⚠️ 이 경로는 메인 로드 effect(driveLoadReady 게이트)를 타지 않아 initTokenClient()가 한 번도
    //    호출되지 않았다 → tokenClientRef가 null이라 401 무음 갱신이 통째로 no-op이 되고, 액세스
    //    토큰(1시간) 만료 후 관리자 페이지의 **모든 설정 저장이 새로고침 전까지 영구 실패**했다.
    initTokenClient();
    (async () => {
      // 이 세션에서 이미 저장했으면 늦게 도착한 로드가 되돌리지 않게 통째로 건너뛴다(메인 로드와 동일 규칙).
      if (settingsWrittenRef.current) return;
      let found = false;
      try {
        const folderId = driveFolderIdRef.current || await ensureDriveFolder(token);
        const settings = await loadDriveFile(token, folderId, DRIVE_FILES.SETTINGS) as any;
        if (settingsWrittenRef.current) return;   // 로드 중 저장이 끼어들었으면 반영하지 않는다
        if (settings?.youtubeUrl) { setYoutubeUrl(settings.youtubeUrl); found = true; }
        if (Array.isArray(settings?.notebookLinks) && settings.notebookLinks.length > 0) {
          setNotebookLinks(settings.notebookLinks); found = true;
        }
        if (Array.isArray(settings?.reportLinks) && settings.reportLinks.length > 0) {
          setReportUrl(reportUrlFromLinks(settings.reportLinks)); found = true;
        }
        // 정본 마커가 있으면 값이 비어 있어도 폴백하지 않는다 — 폴백하면 방금 지운 링크가 시트에서 되살아난다.
        if (isAuthoritativeSettings(settings)) found = true;
        // 공지 ON/OFF는 Drive 전용 값 — 파일이 있으면 항상 반영(없으면 기본 ON).
        // found 판정에는 넣지 않는다: 마커 없는 레거시 파일에서 링크가 비면 Apps Script 폴백이 그대로 진행돼야 한다.
        if (settings) setNoticeFlags(normalizeNoticeFlags(settings.noticeFlags));
      } catch {}
      if (!found && !settingsWrittenRef.current) {
        try {
          const d = await callScript('getSettings');
          if (d && !d.error) {
            if (settingsWrittenRef.current) return;   // 폴백 응답이 늦게 와도 방금 저장한 값을 덮지 않는다
            if (d.youtubeUrl) setYoutubeUrl(d.youtubeUrl);
            if (d.notebookLinks) {
              if (Array.isArray(d.notebookLinks)) setNotebookLinks(d.notebookLinks);
              else { try { setNotebookLinks(JSON.parse(d.notebookLinks)); } catch {} }
            }
            if (d.reportLinks) {
              if (Array.isArray(d.reportLinks)) setReportUrl(reportUrlFromLinks(d.reportLinks));
              else { try { setReportUrl(reportUrlFromLinks(JSON.parse(d.reportLinks))); } catch {} }
            }
          }
        } catch {}
      }
    })();
  }, [showAdminPage, authUser, driveLoadReady]);

  // 관리자 공지 주기적 폴링 (5분마다) — 앱 사용 중 새 공지 즉시 감지
  useEffect(() => {
    if (!authUser || authUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) return;
    const poll = async () => {
      // 백그라운드 탭에서는 폴링 스킵 — 불필요한 외부 API 호출 방지
      if (document.visibilityState === 'hidden') return;
      try {
        const data = await callScript('getNotifications');
        const all: AdminNotification[] = data?.notifications || [];
        const myAll = all.filter(n =>
          notifTargetsUser(n.targetEmail, authUser.email, userFeatures.notebookEnabled)
        );
        const newNotifs = myAll.filter(n => !seenAdminNotifIdsRef.current.includes(n.id));
        if (newNotifs.length > 0) {
          setPendingAdminNotifs(prev => {
            const prevIds = prev.map(p => p.id);
            return [...prev, ...newNotifs.filter(n => !prevIds.includes(n.id))];
          });
        }
      } catch {}
    };
    const interval = setInterval(poll, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [authUser, userFeatures.notebookEnabled]);

  // 알림 로그 변경 시 Drive에 자동 저장 (5초 디바운스)
  useEffect(() => {
    if (!authUser || !driveTokenRef.current || isInitialLoad.current) return;
    const timer = setTimeout(async () => {
      try {
        const folderId = driveFolderIdRef.current || await ensureDriveFolder(driveTokenRef.current);
        await saveDriveFile(driveTokenRef.current, folderId, DRIVE_FILES.NOTIFICATION_LOG, { entries: notificationLog });
      } catch {}
    }, 5000);
    return () => clearTimeout(timer);
  }, [notificationLog]);

  useEffect(() => {
    // ⚠️ 가계부는 포트폴리오와 개념적 의존이 **0**이다 — 계좌를 아직 만들지 않은 사용자가
    //    정상 경로이고, 그 조기 반환을 그대로 두면 그 사용자의 장부는 어떤 경로로도 저장되지
    //    않아 새로고침마다 통째로 사라진다. 계좌가 없어도 장부에 내용이 있으면 저장을 돌린다.
    if (portfolios.length === 0 && !ledgerBooksHaveContent(ledgerBooks) && !ledgerSnapshotsHaveContent(ledgerSnapshots)) return;
    if (!authUser?.email) return;
    const currentPortfolios = portfolios;
    // 계좌/종목 구조 + history 건수 비교
    // historyLen: 항목 추가·삭제 시 Drive 저장 트리거 (비활성 계좌 자동 기록, 백필, 수동 입력 모두 포함)
    // 평가액 값 자체는 제외 — 시장가격 갱신이 portfolioUpdatedAt을 덮어쓰지 않도록 방지
    // compStocks(비교종목 추가/활성화)도 구조 변경으로 간주 → Drive STATE 즉시 반영
    const portfolioStructureKey = JSON.stringify([
      currentPortfolios.map(p => ({
        id: p.id, name: p.name,
        startDate: p.startDate || p.portfolioStartDate,
        portfolioStartDate: p.portfolioStartDate || p.startDate,
        // ⚠️ 이 화이트리스트는 항목 필드를 **손나열**한다 — 사용자가 편집할 수 있는 필드를
        //    빠뜨리면 그 필드만 고친 세션은 portfolioUpdatedAt이 오르지 않아 STATE 저장이
        //    통째로 스킵된다(화면은 정상이라 조용한 세션에서만 재현되는 유실).
        //    category('구분' 셀)·assetClass(dc-irp D/S 배지)가 정확히 그렇게 빠져 있었다.
        //    ⚠️ 시세 갱신으로 변하는 값은 절대 넣지 말 것(시세마다 Drive 저장 폭주) —
        //    category/assetClass는 useStockData·useMarketData에 참조 0건임을 확인했다.
        //    ⚠️ savings 스프레드의 assetClass는 그대로 둘 것(값이 같아 무해하고, 옮기다 오타가
        //    나면 예적금 지문이 조용히 깨진다 — @ts-nocheck+esbuild라 컴파일러가 못 잡는다).
        //    ⚠️ investAmountUsd(해외 투자금액 사용자 입력)도 필수 — 수량 0인 행에서는 미러
        //    purchasePrice를 쓰지 않으므로 이 필드만 바뀌고, 빠지면 그 편집이 조용히 유실된다.
        //    ⚠️ syncNote(📷 사진 맞추기 메모)도 필수 — '메모 지우기'는 이 필드만 바꾼다.
        portfolio: (p.portfolio || []).map(item => ({ id: item.id, type: item.type, code: item.code, name: item.name, quantity: item.quantity, investAmount: item.investAmount, investAmountUsd: item.investAmountUsd, purchasePrice: item.purchasePrice, depositAmount: item.depositAmount, depositAmountKrw: item.depositAmountKrw, targetRatio: item.targetRatio, targetRatioVar: item.targetRatioVar, targetRatioOverride: item.targetRatioOverride, targetRatioVarOverride: item.targetRatioVarOverride, targetAmount: item.targetAmount, targetAmountOverride: item.targetAmountOverride, targetRatioAcc: item.targetRatioAcc, targetRatioAccVar: item.targetRatioAccVar, targetRatioAccOverride: item.targetRatioAccOverride, targetRatioAccVarOverride: item.targetRatioAccVarOverride, category: item.category, userCategory: item.userCategory || '', assetClass: item.assetClass, syncNote: item.syncNote || '', ...(item.type === 'savings' ? { annualRate: item.annualRate, startDate: item.startDate, endDate: item.endDate, assetClass: item.assetClass, deposits: (item.deposits || []).map(d => `${d.date}:${d.amount}`).join(',') } : {}) })),
        principal: p.principal, avgExchangeRate: p.avgExchangeRate,
        // ⚠️ 직접입력(simple) 계좌의 평가액·원금수동 플래그 — 이 둘만 바뀌는 경로가 실재한다
        //    (principalManual이 서 있는 계좌의 평가액 편집, 현금 이관의 simple 대상). 빠지면
        //    portfolioUpdatedAt이 오르지 않아 STATE 저장이 통째로 스킵된다(historyVerifyKey·
        //    targetAmount와 동일 버그 클래스). 두 필드는 updateSimpleAccountField·
        //    transferCashToPortfolio만 쓰므로 시세 갱신으로는 변하지 않는다(저장 폭주 없음).
        evalAmount: p.evalAmount, principalManual: !!p.principalManual,
        depositHistory: p.depositHistory, depositHistory2: p.depositHistory2,
        settings: p.settings,
        actualDividend: p.actualDividend,
        dividendHistoryUpdatedAt: p.dividendHistoryUpdatedAt || 0,
        extraDividendRows: p.extraDividendRows,
        actualDividendUsd: p.actualDividendUsd,
        actualAfterTaxUsd: p.actualAfterTaxUsd,
        actualAfterTaxKrw: p.actualAfterTaxKrw,
        // ⚠️ actualDividendQty·dividendTaxAmounts 필수 — 두 라이터
        //    (updatePortfolioActualDividendQty·updatePortfolioDividendTaxAmount)는
        //    `dividendHistoryUpdatedAt`을 올리지 않으므로, 이 지문이 유일한 저장 트리거다.
        //    빠뜨리면 '월 입금 내역'의 보유수량이나 세금 금액만 고친 세션이 portfolioUpdatedAt
        //    미상승 → useDriveSync의 STATE 저장 가드에 막혀 조용히 유실된다
        //    (historyVerifyKey·investmentNotesKey·targetAmount와 동일 버그 클래스).
        //    둘 다 사용자 입력 전용 맵이라 시세 갱신으로는 변하지 않는다(저장 폭주 없음).
        actualDividendQty: p.actualDividendQty,
        dividendTaxAmounts: p.dividendTaxAmounts,
        dividendTaxRate: p.dividendTaxRate,
        dividendSeparateTax: p.dividendSeparateTax,
        lookupRows: p.lookupRows,
        memo: p.memo || '',
        // ⚠️ 본문(content)까지 지문에 포함해야 한다 — 과거엔 `id:date`만 담아 **본문만 고치면**
        // portfolioUpdatedAt이 안 올라 Drive STATE 저장이 스킵됐다(historyVerifyKey·calendarMemos와
        // 동일 클래스). 다른 구조 변경에 편승 저장되는 경우가 많아 눈에 안 띄었을 뿐, chartPrefs를
        // 건드리지 않은 조용한 세션에서 본문만 고치고 새로고침하면 유실된다. 길이 해시 절충안은
        // 동일 길이 편집(오타 수정)을 놓치므로 금지 — JSON 전문이 미탐 0.
        investmentNotesKey: JSON.stringify((p.investmentNotes || []).map(n => ({
          id: n?.id, date: n?.date, content: n?.content || '',
        }))),
        rowColor: p.rowColor || '',
        isTest: !!p.isTest,
        deletedAt: p.deletedAt || '', // 소프트 삭제 태그 — 삭제/복원이 Drive STATE 저장을 트리거하도록 지문에 포함
        // ⚠️ Array.isArray 가드 필수 — 손상된 Drive 값이 비순회 truthy면 `[...x]`가 TypeError를 던져
        // 이 지문 계산이 중단되고, 그 뒤 저장 스케줄까지 통째로 죽어 Drive 저장이 멈춘다.
        hiddenTaxMonths: (Array.isArray(p.hiddenTaxMonths) ? [...p.hiddenTaxMonths] : []).sort((a, b) => a - b),
        // 분배금 표 월 숨김(탭별) — 단독 토글도 Drive STATE 저장을 트리거하도록 지문에 포함
        hiddenDivMonthsExpected: (Array.isArray(p.hiddenDivMonthsExpected) ? [...p.hiddenDivMonthsExpected] : []).sort((a, b) => a - b),
        hiddenDivMonthsActual: (Array.isArray(p.hiddenDivMonthsActual) ? [...p.hiddenDivMonthsActual] : []).sort((a, b) => a - b),
        // 표 열 숨김(포트폴리오·리밸런싱) — 단독 토글도 Drive STATE 저장을 트리거하도록 지문에 포함.
        // 없으면 다른 구조 변경에 편승할 때만 저장돼, 열만 숨기고 새로고침한 세션에서 조용히 되돌아간다.
        hiddenColumnsPortfolio: (Array.isArray(p.hiddenColumnsPortfolio) ? [...p.hiddenColumnsPortfolio] : []).slice().sort(),
        hiddenColumnsRebalancing: (Array.isArray(p.hiddenColumnsRebalancing) ? [...p.hiddenColumnsRebalancing] : []).slice().sort(),
        // 구분 보기(포트폴리오 표·자산 비중 카드) — 단독 전환도 Drive STATE 저장을 트리거하도록 지문에 포함.
        categoryViewTable: p.categoryViewTable || '',
        categoryViewSummary: p.categoryViewSummary || '',
        categoryViewRebal: p.categoryViewRebal || '',
        // 행 색상 마킹(포트폴리오 표·리밸런싱 표) — 단독 토글도 저장 트리거되도록 지문에 포함.
        // 두 필드는 별개다(한쪽만 넣으면 다른 표의 마킹이 계속 유실) — markedRowsKey 주석 참조.
        markedPortfolioRowsKey: markedRowsKey(p.markedPortfolioRows),
        markedRebalRowsKey: markedRowsKey(p.markedRebalRows),
        historyLen: (p.history || []).length,
        // 자산검증 확정상태 지문: 확정(isFixed)·자동확정거부(autoConfirmDeclined)·확정값 변경을
        // 구조 변경으로 간주 → portfolioUpdatedAt 상승 → Drive STATE 저장(수동/자동 확정·확정취소
        // 영속화). 라이브(isFixed:false) 레코드의 evalAmount는 제외 — 시장가 갱신이 저장을 유발하지
        // 않도록(historyLen 주석의 의도 유지). 확정 레코드 evalAmount는 시장가로 안 바뀌어 안전.
        historyVerifyKey: (p.history || []).map(h =>
          h?.isFixed ? `${h.date}:${Math.round(cleanNum(h.evalAmount))}`
          : h?.autoConfirmDeclined ? `${h.date}:D` : '').filter(Boolean).join('|'),
        // 자산검증: 스냅샷·수동종가·기준일 변경도 구조 변경으로 간주 → Drive STATE 즉시 반영
        baselineDate: p.baselineDate || '',
        preBaselineVerified: !!p.preBaselineVerified,
        manualPriceOverrides: p.manualPriceOverrides || {},
        // ⚠️ items 구성까지 지문화 — date·kind·개수만 보면 **같은 날짜 스냅샷의 수량만 다시 고칠 때**
        // (자산검증 모달 commitQty 등) 지문이 그대로라 Drive STATE 저장이 스킵된다. 메모 달력이 이
        // 배열을 '수량 변경' 표시 소스로 쓰므로 "달력엔 떴는데 재접속하면 없다"로 노출된다.
        // snapshotCompositionKey는 수량·예수금·매입금액만 보고 시세는 제외 → 시세 갱신이 저장을 유발하지 않음.
        holdingSnapshotsKey: (p.holdingSnapshots || []).map(s => `${s.date}:${s.kind}:${snapshotCompositionKey(s.items || [])}`).join('|'),
        taxBaseKey: JSON.stringify(Object.keys(p.taxBaseHistory || {}).sort().map(code => {
          const rec = (p.taxBaseHistory || {})[code] || {};
          // ⚠️ avgTaxBaseAdj(실제 과세금 역산 앵커) 필수 — 이 지문은 필드를 손나열하므로 빠뜨리면
          //    '조정만 적용한 세션'이 portfolioUpdatedAt을 올리지 못해 Drive STATE 저장이 통째로
          //    스킵된다(historyVerifyKey·targetAmount와 동일 버그 클래스).
          return { code, events: rec.events || [], exTaxBase: rec.exTaxBase || {}, avgTaxBase: rec.avgTaxBase || {}, avgTaxBaseAdj: rec.avgTaxBaseAdj || {}, lastFetched: rec.lastFetched || '' };
        })),
        // ⚠️ 매매 기록(tradeLog — 주문내역 사진의 매매, 계좌 수량을 바꾸지 않는다) — 빠지면 사진만 넣은
        //    세션이 portfolioUpdatedAt을 못 올려 Drive STATE 저장이 스킵된다(taxBaseKey와 동일 버그 클래스).
        tradeLogKey: (Array.isArray(p.tradeLog) ? p.tradeLog : []).map(t => `${t?.id}:${t?.d}:${t?.k}:${t?.side}:${t?.qty}:${t?.price}`).join('|'),
      })),
      // ⚠️ overseasLinks(해외계좌 전용 퀵링크)는 payload(:state 리터럴)·저장 effect deps에는
      //    있었는데 이 지문에만 빠져 있었다 → 해외계좌에서 링크만 수정한 세션은
      //    portfolioUpdatedAt이 오르지 않아 STATE 저장 가드에 막혀 조용히 유실됐다
      //    (historyVerifyKey·investmentNotesKey·calendarMemos·targetAmount와 동일 버그 클래스).
      //    customLinks처럼 raw로 둘 것 — 바깥 JSON.stringify가 배열을 그대로 직렬화한다.
      activePortfolioId, customLinks, overseasLinks, JSON.stringify(dividendLinks), JSON.stringify(dividendLinksSeen),
      JSON.stringify(calendarMemos),
      JSON.stringify(watchlistGroups),
      // ⚠️ 흐름도 지문 — 없으면 portfolioUpdatedAt이 안 올라 STATE 저장이 통째로 스킵된다
      //    (historyVerifyKey·investmentNotesKey·holdingSnapshotsKey·calendarMemos와 동일 버그 클래스).
      //    flowFingerprint는 저장 필드만 화이트리스트로 투영하고 절대 던지지 않는다 — raw
      //    JSON.stringify로 되돌리지 말 것(순환 참조 하나로 이 지문 계산 아래의 저장 예약이 통째로 죽는다).
      flowFingerprint(flowMaps),
      // ⚠️ 백테스트 시나리오 지문 — 없으면 portfolioUpdatedAt이 안 올라 STATE 저장이 통째로 스킵된다
      //    (flowFingerprint와 동일 버그 클래스). backtestFingerprint도 절대 던지지 않는다.
      backtestFingerprint(backtestScenarios),
      ledgerFingerprint(ledgerBooks),
      ledgerSnapshotsFingerprint(ledgerSnapshots),
      compStocks.map(c => `${c.code}:${c.active ? 1 : 0}`).join(','),
      // 바인더 인덱스/섹션 펼침 상태 — 사용자 토글 시에만 변경(시세 갱신 무관)
      // → 변경 시 portfolioUpdatedAt 상승시켜 Drive STATE 저장 트리거 (앱 재시작 시 상태 유지)
      intSec, sectionCollapsedMap,
      // ⚠️ 리밸런싱 '추가' 수량·연동 — **의도 지문**(rebalExtraIntentKey)만 넣는다. 원시 맵을 넣으면
      //    연동 행이 시세마다 다시 채워져 Drive 저장이 폭주한다. 빠지면 '추가'만 고친 세션이
      //    portfolioUpdatedAt을 못 올려 STATE 저장이 스킵된다(historyVerifyKey·targetAmount와 동일 클래스).
      //    여기(구조 지문)에 두는 이유: 관리자 impersonation 편집이 VERSION을 올려야 사용자의 열린
      //    앱이 폴링으로 받아 간다(chartPrefs만 올리면 saveVersionFile이 호출되지 않는다).
      rebalExtraKey,
    ]);
    if (portfolioStructureKey !== prevPortfolioStructureRef.current) {
      const wasInitial = prevPortfolioStructureRef.current === '';
      prevPortfolioStructureRef.current = portfolioStructureKey;
      // 다른 기기에서 받은 내용을 넣는 중이면 올리지 않는다(받은 것을 곧바로 다시 쓰지 않게 — useDriveSync syncApply)
      if (!wasInitial && !syncApplyingRef.current) {
        portfolioUpdatedAtRef.current = Date.now();
      }
    }
    // 활성 포트폴리오의 차트 상태(비교종목 포함)를 항상 최신으로 유지
    // 통합 대시보드 모드에서는 defaultCompStocks 가 계좌 저장값을 덮어쓰지 않도록 보호
    if (activePortfolioId) {
      const stateToSave = { ...currentChartStateRef.current };
      if (showIntegratedDashboard) {
        const prevCompStocks = accountChartStatesRef.current[activePortfolioId]?.compStocks;
        if (prevCompStocks) stateToSave.compStocks = prevCompStocks;
      }
      accountChartStatesRef.current[activePortfolioId] = stateToSave;
    }
    const intDashCompStocksToSave = (showIntegratedDashboard ? compStocks : intDashCompStocksRef.current).map(({ loading, ...rest }) => rest);
    const state = { portfolios: currentPortfolios, activePortfolioId, customLinks, overseasLinks, dividendLinks, dividendLinksSeen, stockHistoryMap, marketIndices, marketIndicators, indicatorHistoryMap, compStocks, adminAccessAllowed, chartPrefs: { showKospi, showSp500, showNasdaq, showTotalEval, showReturnRate, accountChartStates: accountChartStatesRef.current, showMarketPanel, hideAmounts, showIndicatorsInChart, goldIndicators, goldIndicatorColors, indicatorScales, sectionCollapsedMap, intSec, intChartPeriod, intDateRange, intAppliedRange, matongClosedIds, rebalanceSortConfigMap, rebalExtraQtyMap, rebalMaxAddLinkMap, intHiddenDivMonths, intHistPeriod, acctHistPeriod, fxCurrencies, fxSlotCount, watchlistView, watchlistSize, intDashCompStocks: intDashCompStocksToSave }, intHistory, calendarMemos, watchlistGroups, flowMaps, backtestScenarios, ledgerBooks, ledgerSnapshots, seenAdminNotifIds, updatedAt: Date.now(), portfolioUpdatedAt: portfolioUpdatedAtRef.current, chartPrefsUpdatedAt: chartPrefsUpdatedAtRef.current };
    saveStateRef.current = state;
    syncKeepView();
    if (!isInitialLoad.current && driveTokenRef.current) {
      const chartPeriodChanged =
        prevChartPeriodRef.current !== chartPeriod ||
        prevIntChartPeriodRef.current !== intChartPeriod;
      if (chartPeriodChanged) {
        prevChartPeriodRef.current = chartPeriod;
        prevIntChartPeriodRef.current = intChartPeriod;
      }
      if (driveSaveTimerRef.current) clearTimeout(driveSaveTimerRef.current);
      driveSaveTimerRef.current = setTimeout(() => {
        saveAllToDrive(state);
      }, chartPeriodChanged ? 50 : 800);
    }
  }, [portfolios, syncTick, activePortfolioId, customLinks, overseasLinks, dividendLinks, dividendLinksSeen, stockHistoryMap, marketIndices, marketIndicators, indicatorHistoryMap, compStocks, showKospi, showSp500, showNasdaq, showTotalEval, showReturnRate, intHistory, showMarketPanel, hideAmounts, showIndicatorsInChart, goldIndicators, goldIndicatorColors, indicatorScales, sectionCollapsedMap, intSec, intChartPeriod, intDateRange, intAppliedRange, chartPeriod, dateRange, appliedRange, seenAdminNotifIds, matongClosedIds, rebalanceSortConfigMap, rebalExtraKey, intHiddenDivMonths, intHistPeriod, acctHistPeriod, fxCurrencies, fxSlotCount, watchlistView, watchlistSize, calendarMemos, watchlistGroups, flowMaps, backtestScenarios, ledgerBooks, ledgerSnapshots]);

  // ── 자산검증 P1: 구성 변경 트리거 보유 스냅샷 기록 ──
  // 스냅샷 없으면 baseline(기준일) 부트스트랩, 이후 구성 변경 시에만 auto 스냅샷 추가.
  // 가격 변동은 무시(snapshotCompositionKey가 수량·예수금·구성만 비교) → 일별 적재 아님.
  useEffect(() => {
    if (portfolios.length === 0) return;
    const maybeUpdate = (p) => {
      if (!p || p.accountType === 'simple' || p.accountType === 'matong') return null;
      if (p.deletedAt) return null; // 삭제 계좌는 신규 스냅샷 기록 중단(기존 이력 동결 보존)
      // KR 계좌는 다음 실시간 기록 대상일(21:00 전 오늘 / 후 내일)로 기록 —
      // 새벽 구성 변경이 21:00에 확정된 전일 날짜 스냅샷으로 남는 것 방지
      // (accountType 미설정 레거시 계좌는 'portfolio' 취급 — 앱 전역 컨벤션)
      const today = isKrCutoffAccount(p.accountType || 'portfolio') ? getBackfillBoundaryKR() : effectiveDateKey;
      const items = snapshotItemsFromPortfolio(p.portfolio || []);
      const compKey = snapshotCompositionKey(p.portfolio || []);
      const snaps = Array.isArray(p.holdingSnapshots) ? p.holdingSnapshots : [];
      // 빈 구성은 baseline 부트스트랩만 막는다(기록할 과거가 없음). 이미 스냅샷이 있는 계좌가
      // ⚠️ **비워진 것은 반드시 기록**해야 한다(회귀 주의 — 종목 이관 이중 계상): 안 그러면
      //    resolveHoldings가 영원히 직전(종목 보유) 스냅샷을 돌려줘 이미 다른 계좌로 옮긴 종목이
      //    원계좌의 과거·현재 평가액에 계속 계상된다.
      if (items.length === 0 && snaps.length === 0) return null;
      const baselineDate = p.baselineDate || today;
      if (snaps.length === 0) {
        return [{ date: baselineDate, kind: 'baseline', items }];
      }
      const sorted = [...snaps].sort((a, b) => a.date.localeCompare(b.date));
      const latest = sorted[sorted.length - 1];
      if (snapshotCompositionKey(latest.items || []) === compKey) return null;
      const recordDate = today >= baselineDate ? today : baselineDate;
      const idx = snaps.findIndex(s => s.date === recordDate);
      if (idx >= 0) {
        const copy = snaps.slice();
        copy[idx] = { ...copy[idx], items };
        return copy;
      }
      return [...snaps, { date: recordDate, kind: 'auto', items }];
    };
    let changed = false;
    const next = portfolios.map(p => {
      const upd = maybeUpdate(p);
      if (!upd) return p;
      changed = true;
      return { ...p, holdingSnapshots: upd };
    });
    if (changed) setPortfolios(next);
  }, [portfolios, effectiveDateKey, krEffectiveDateKey]);

  useEffect(() => {
    if (totals.totalEval === 0) return;
    if (activePortfolio?.deletedAt) return; // 삭제된 계좌가 활성이면(복원 후 재활성 등) 이력 기록 동결
    if (!calendarLoaded) return;
    const today = getEffectiveDateForAccount(activePortfolioAccountType);
    if (!today) return; // KR 계좌 기록 창(09:00~21:00) 밖 — 21:00 당일 확정·동결, 개장 전 placeholder 미생성
    const dayOfWeek = new Date(today + 'T12:00:00').getDay();
    const isTradingDay = (dayOfWeek !== 0 && dayOfWeek !== 6) && isMarketOpen(activePortfolioAccountType);
    setHistory(prev => {
      const krH = marketHolidays.kr;
      const usH = marketHolidays.us;
      const accType = activePortfolioAccountType;
      const existingToday = prev.find(h => h.date === today);
      // 자동확정/백필로 이미 잠긴 당일(isFixed+adjustedAmount)은 라이브 값으로 재구성하지 않음 —
      // 잠금 유지(21:00 이후 종가 확정 보존). useAutoConfirmHistory의 당일 자동확정이 되돌려지는 것 방지.
      if (existingToday?.isFixed && existingToday.adjustedAmount !== undefined) return prev;
      // 주말 항목만 제거 — 공휴일은 유효한 기록으로 유지, 오늘 항목은 아래서 재구성
      const cleaned = prev.filter(h => {
        if (h.date === today) return false;
        if (h.isFixed) return true;
        const day = new Date(h.date + 'T12:00:00').getDay();
        return day !== 0 && day !== 6;
      });
      const prevEntries = [...cleaned].sort((a, b) => b.date.localeCompare(a.date));
      const lastEntry = prevEntries[0];
      const prevValue = lastEntry?.evalAmount ?? 0;
      // 직전 기록이 현재 합산가의 10% 미만이면 예수금만 기록된 비정상 데이터 → 현재값으로 보정
      const needsCorrection = !!(lastEntry && !lastEntry.isFixed && prevValue > 0 && prevValue < totals.totalEval * 0.1);
      const correctedCleaned = needsCorrection
        ? cleaned.map(h => h.date === lastEntry.date ? { ...h, evalAmount: totals.totalEval } : h)
        : cleaned;
      const effectivePrevValue = needsCorrection ? totals.totalEval : prevValue;
      const isHoliday = !isTradingDay;
      // 휴일에 합산가가 전일 대비 10% 미만으로 감소한 경우만 이상치로 판단 (가격 미로드 방지)
      const isAnomaly = isHoliday && effectivePrevValue > 0 && totals.totalEval < effectivePrevValue * 0.1;
      let todayEntry;
      if (isAnomaly) {
        todayEntry = { date: today, evalAmount: effectivePrevValue, adjustedAmount: effectivePrevValue, actualEvalAmount: totals.totalEval, principal, isFixed: false, isAdjusted: true };
      } else {
        todayEntry = { date: today, evalAmount: totals.totalEval, adjustedAmount: totals.totalEval, actualEvalAmount: totals.totalEval, principal, isFixed: false, isAdjusted: false };
      }
      if (!needsCorrection && existingToday && !isAnomaly &&
          existingToday.evalAmount === totals.totalEval && cleaned.length === prev.length - 1) {
        return prev;
      }
      const newHist = [...correctedCleaned, todayEntry];
      const fills = fillNonTradingGaps(newHist, krH, usH, accType);
      return fills.length > 0 ? [...newHist, ...fills] : newHist;
    });
  }, [totals.totalEval, principal, calendarLoaded, activePortfolioAccountType, effectiveDateKey, krEffectiveDateKey]);

  // 07:30 이후 활성 포트폴리오의 전날 종가를 히스토리에 자동 기록 (MA: 펀드 보유 계좌)
  useEffect(() => {
    if (activePortfolio?.deletedAt) return; // 삭제된 계좌가 활성이면 이력 기록 동결
    const now = new Date();
    if (now.getHours() < 7 || (now.getHours() === 7 && now.getMinutes() < 30)) return;

    const today = now.toISOString().split('T')[0];
    const maFunds = portfolio.filter(item => item.type === 'fund' && item.code?.startsWith('MA:'));
    if (maFunds.length === 0) return;
    if (maFunds.some(item => !item.navDate)) return; // 아직 가격 미로드

    let targetDate = null;
    let useCurrentPrices = true;

    const sample = maFunds[0];
    if (sample.navDate < today) {
      targetDate = sample.navDate; // rows[0] = 전날 종가
    } else if (sample.navDate === today && sample.prevNavDate && sample.prevNavDate < today) {
      targetDate = sample.prevNavDate; // 오늘 기준가 이미 발표, rows[1] = 전날
      useCurrentPrices = false;
    }

    if (!targetDate) return;
    if (autoFundHistoryRef.current === targetDate) return; // 이미 처리

    let targetEval = 0;
    portfolio.forEach(item => {
      if (item.type === 'deposit') {
        targetEval += cleanNum(item.depositAmount);
      } else if (item.type === 'fund') {
        const qty = cleanNum(item.quantity);
        const price = (!useCurrentPrices && item.code?.startsWith('MA:') && item.prevNavPrice != null)
          ? item.prevNavPrice
          : cleanNum(item.currentPrice);
        targetEval += qty > 0 && price > 0 ? qty * price : cleanNum(item.evalAmount);
      } else if (item.type === 'savings') {
        targetEval += savingsEval(item);
      } else if (isManualCashRow(item, activePortfolioAccountType)) {
        targetEval += manualCashEval(item); // 수동 현금 행 — 투자금액이 곧 평가액
      } else {
        targetEval += cleanNum(item.currentPrice) * cleanNum(item.quantity);
      }
    });

    if (targetEval <= 0) return;

    setHistory(prev => {
      const idx = prev.findIndex(h => h.date === targetDate);
      if (idx >= 0 && Math.abs(prev[idx].evalAmount - targetEval) < 1) return prev;
      if (idx >= 0) return prev.map((h, i) => {
        if (i !== idx) return h;
        const next = { ...h, date: targetDate, evalAmount: targetEval, isFixed: false };
        if (!h.principalManual) next.principal = cleanNum(principal);
        return next;
      });
      return [...prev, { date: targetDate, evalAmount: targetEval, principal: cleanNum(principal), isFixed: false }];
    });

    autoFundHistoryRef.current = targetDate;
  }, [portfolio, totals.totalEval]);

  useEffect(() => {
    if (unifiedDates.length === 0) return;
    const prev = prevChartPeriodForRangeRef.current;
    prevChartPeriodForRangeRef.current = chartPeriod;
    if (chartPeriod === 'custom') return;
    const periodChanged = prev !== chartPeriod;
    // unifiedDates만 변경된 경우(계좌 전환·STOCK 백그라운드 로드 등) 사용자 range 보호.
    // chartPeriod이 실제로 바뀌었거나 appliedRange가 비어 있을 때만 재계산.
    if (!periodChanged && (appliedRange.start || appliedRange.end)) return;
    const latest = unifiedDates[unifiedDates.length - 1];
    const newStart = calcPeriodStart(chartPeriod, latest, unifiedDates[0]);
    if (newStart !== null) { setDateRange({ start: newStart, end: latest }); setAppliedRange({ start: newStart, end: latest }); }
  }, [chartPeriod, unifiedDates, appliedRange]);


  const handleIntSearchClick = () => {
    if (!intDateRange.start && !intDateRange.end) return;
    setIntAppliedRange({ start: intDateRange.start, end: intDateRange.end });
    setIntChartPeriod('custom');
  };

  // 통합 대시보드 - 기간 변경 시 차트 범위 업데이트
  useEffect(() => {
    if (intUnifiedDates.length === 0) return;
    const prev = prevIntChartPeriodForRangeRef.current;
    prevIntChartPeriodForRangeRef.current = intChartPeriod;
    if (intChartPeriod === 'custom') return;
    const periodChanged = prev !== intChartPeriod;
    if (!periodChanged && (intAppliedRange.start || intAppliedRange.end)) return;
    const latest = intUnifiedDates[intUnifiedDates.length - 1];
    const newStart = calcPeriodStart(intChartPeriod, latest, intUnifiedDates[0]);
    if (newStart !== null) { setIntDateRange({ start: newStart, end: latest }); setIntAppliedRange({ start: newStart, end: latest }); }
  }, [intChartPeriod, intUnifiedDates, intAppliedRange]);

  // ── 기본 선택기간 자동 계산 ──
  const [defaultSelectionResult, setDefaultSelectionResult] = React.useState(null);
  const [intDefaultSelectionResult, setIntDefaultSelectionResult] = React.useState(null);

  // 개별 계좌: 조회기간 변경 시 드래그 선택 초기화 + 전체 기간 기본값 계산
  useEffect(() => {
    // ⚠️ 진행 상태의 정본은 useChartInteraction의 ref다 — state만 지우면 다음 mousedown이
    //    유령 앵커/유령 시작점을 되살린다.
    resetChartSelectionRefs();
    setSelectionResult(null);
    setRefAreaLeft('');
    setRefAreaRight('');
    setAnchorDate('');
  }, [appliedRange]);

  useEffect(() => {
    if (finalChartData.length < 2) { setDefaultSelectionResult(null); return; }
    const s = finalChartData[0];
    const e = finalChartData[finalChartData.length - 1];
    // 구간 실손익 = 누적 Σ dodAbsChange 차분(통합 calculateIntSelection과 같은 규약). raw ΔV(입출금 포함)는
    // 두 값이 없을 때만 폴백 — 정보패널 ₩이 %(TWR)와 같은 소스라야 같은 줄에서 모순되지 않는다.
    // ⚠️ null 처리를 %(myReturnPeriodRate: 시작점 null → `?? 0`)와 **대칭으로** 둘 것 — 비대칭이면
    //    조회기간이 첫 기록보다 길 때 ₩만 raw ΔV로 떨어져 평가액 전액이 기간 손익으로 찍힌다.
    const profit = e.cumProfit != null ? e.cumProfit - (s.cumProfit ?? 0) : null;
    const indRates = {};
    INDICATOR_CHART_KEYS.forEach(k => {
      const sp = s[`${k}Point`]; const ep = e[`${k}Point`];
      indRates[`${k}PeriodRate`] = sp == null ? null : indRateOf(k, ep, sp);
    });
    const compRates = Object.fromEntries(compStocks.map((_, ci) => {
      const pk = `comp${ci + 1}Point`;
      return [`comp${ci + 1}PeriodRate`, (s[pk] > 0 && e[pk] != null) ? ((e[pk] / s[pk]) - 1) * 100 : null];
    }));
    setDefaultSelectionResult({
      startDate: s.date, endDate: e.date, profit,
      rate: s.evalAmount > 0 ? (profit / s.evalAmount) * 100 : 0,
      startEval: s.evalAmount, endEval: e.evalAmount,
      kospiPeriodRate: s.kospiPoint > 0 ? ((e.kospiPoint / s.kospiPoint) - 1) * 100 : null,
      sp500PeriodRate: s.sp500Point > 0 ? ((e.sp500Point / s.sp500Point) - 1) * 100 : null,
      nasdaqPeriodRate: s.nasdaqPoint > 0 ? ((e.nasdaqPoint / s.nasdaqPoint) - 1) * 100 : null,
      principalReturnRateAtEnd: e.principalReturnRate ?? null,
      principalAtEnd: e.principalAmount ?? null,
      // 조회시작 0%(TWR) 모드 전용 구간 수익률 — 라인이 재베이스된 누적 TWR이므로
      // 구간값은 두 끝점의 비(base가 약분된다). 원금대비 모드에서는 의미가 없어 쓰지 않는다.
      // 시작점이 null(첫 기록 이전)이면 재베이스 기준점=0%로 본다(라인이 조회시작에서 0%로 출발).
      myReturnPeriodRate: e.principalReturnRate != null
        ? ((100 + e.principalReturnRate) / (100 + (s.principalReturnRate ?? 0)) - 1) * 100 : null,
      ...indRates, ...compRates,
    });
  }, [finalChartData, compStocks]);

  // 통합 대시보드: 조회기간 변경 시 드래그 선택 초기화 + 전체 기간 기본값 계산
  useEffect(() => {
    resetChartSelectionRefs();
    setIntSelectionResult(null);
    setIntRefAreaLeft('');
    setIntRefAreaRight('');
    setIntAnchorDate('');
  }, [intAppliedRange]);

  useEffect(() => {
    if (intChartData.length < 2) { setIntDefaultSelectionResult(null); return; }
    const s = intChartData[0];
    const e = intChartData[intChartData.length - 1];
    // calculateIntSelection과 동일 규약(구간 TWR 비 + 누적 실손익 차분) — 두 곳이 항상 같아야 한다.
    const rate = (s.returnRate != null && e.returnRate != null)
      ? ((100 + e.returnRate) / (100 + s.returnRate) - 1) * 100 : 0;
    const profit = (s.cumProfit != null && e.cumProfit != null)
      ? e.cumProfit - s.cumProfit
      : (e.evalAmount - s.evalAmount);
    const result: any = { startDate: s.date, endDate: e.date, profit, rate, startEval: s.evalAmount, endEval: e.evalAmount };
    compStocks.forEach((_: any, ci: number) => {
      const key = `comp${ci + 1}Rate`;
      const sr = s[key];
      const er = e[key];
      result[`comp${ci + 1}PeriodRate`] = (sr != null && er != null) ? ((100 + er) / (100 + sr) - 1) * 100 : null;
    });
    setIntDefaultSelectionResult(result);
  }, [intChartData, compStocks]);

  // 조회기간 변경 시 활성 비교종목 데이터가 범위를 커버하지 못하면 자동 전체 이력 재조회
  useEffect(() => {
    if (!appliedRange.start) return;
    compStocks.forEach((comp, idx) => {
      if (!comp.active || !comp.code || comp.loading) return;
      if (autoFetchedCodes.current.has(comp.code)) return; // 이미 이번 세션에서 전체 조회 완료
      const hist = stockHistoryMap[comp.code];
      if (!hist || Object.keys(hist).length <= 1) return; // 단일포인트(폴백) 데이터는 별도 처리
      const earliestFetched = Object.keys(hist).sort()[0];
      if (earliestFetched > appliedRange.start) {
        // 조회기간이 보유 데이터 범위보다 앞으로 확장됨 → 자동 전체 이력 재조회
        autoFetchedCodes.current.add(comp.code); // 중복 트리거 방지 (비동기 중 재진입 막기)
        handleFetchCompHistory(idx);
      }
    });
  }, [appliedRange.start]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // 차트 밖 클릭 = 구간 선택 해제(선택 밖을 덮는 딤도 함께 걷힌다 → 전체 차트 원래 밝기로 복원).
    // ⚠️ 통합 대시보드 차트(int*)도 **반드시 함께** 초기화할 것 — 두 차트가 같은
    // '.chart-container-for-drag' 클래스를 쓰는데 과거엔 개별 계좌 state만 지웠다.
    // 선택 하이라이트가 흰색 8%였을 땐 잔존해도 티가 안 났지만, 이제 비선택 구간이 어둡게
    // 덮이므로 그대로 두면 **대시보드 대부분이 어두운 채로 고착**된다.
    // (두 차트는 showIntegratedDashboard로 갈려 동시에 마운트되지 않아 교차 초기화 부작용이 없다.)
    // ⚠️ 판정은 '카드 안인가'가 아니라 **recharts 표면 위인가**다. 카드 안이라도 컨테이너
    // 패딩(p-2~p-4 / px-2)에 떨어진 클릭은 recharts 이벤트가 아예 발생하지 않아, 컨테이너만
    // 보면 해제 경로가 통째로 비는 링이 생긴다. (플롯 rect 밖이지만 표면 위인 축 눈금 영역은
    // recharts가 activeLabel 없이 onMouseDown을 부르므로 useChartInteraction이 처리한다.)
    // ⚠️ touchstart도 함께 듣는다 — 터치 기기에서는 recharts가 onTouchStart를 onMouseDown으로
    // 위임해 손가락 드래그로도 선택이 만들어지는데, 스크롤로 판정된 터치에는 호환 mousedown이
    // 발생하지 않아 mousedown만 듣던 종전 코드로는 딤이 영영 안 걷혔다.
    const handler = (e) => {
      const t = e.target;
      const onSurface = t && t.closest && t.closest('.chart-container-for-drag') && t.closest('.recharts-wrapper');
      if (onSurface) return;
      resetChartSelectionRefs();
      setRefAreaLeft(''); setRefAreaRight(''); setSelectionResult(null); setAnchorDate('');
      setIntRefAreaLeft(''); setIntRefAreaRight(''); setIntSelectionResult(null); setIntAnchorDate('');
    };
    window.addEventListener('mousedown', handler);
    window.addEventListener('touchstart', handler, { passive: true });
    return () => {
      window.removeEventListener('mousedown', handler);
      window.removeEventListener('touchstart', handler);
    };
  }, []);

  // 한가할 때 미리 받기(성능 개선 1-4 · 1-5) — 로딩 화면·인트로가 끝난 뒤, 이 사용자가 열 수 있는 화면만 한 번에 하나씩.
  // 늘 떠 있는 창(계산기·메모 달력·흐름도)을 먼저 받는다 — 자주 열고, 받아 두면 lazyScreen이 대기 없이 바로 그린다.
  // 배포 전에 받아 두므로 열 때 바로 뜨고, 배포 뒤 옛 탭이 사라진 조각을 찾는 일도 막는다(설계서 §3-2 · 1-2 메모의 404 캐시).
  const prefetchedRef = useRef(false);
  useEffect(() => {
    if (prefetchedRef.current || !authUser || isInitialLoading || introPlaying) return;
    prefetchedRef.current = true;
    const admin = (authUser.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase();
    const list = [
      FloatingCalculator,
      CalendarModal,
      (admin || userFeatures.flowEnabled) && FlowBoard,
      (admin || userFeatures.backtestEnabled) && BacktestPage,
      (admin || userFeatures.ledgerEnabled) && LedgerPage,
      (admin || userFeatures.feature2) && DividendTaxPage,
      admin && AdminPage,
      admin && AdminPortal,
      AiSearchChat,
    ].filter(Boolean);
    const idle = (fn) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 5000 }) : setTimeout(fn, 1500));
    const next = () => { const C = list.shift(); if (C) C.preload().then(() => idle(next)); };
    idle(next);
  }, [authUser, isInitialLoading, introPlaying, userFeatures]);

  // 화면 조각에 넘기는 값 고정(성능 개선 2-1) — 렌더 안에서 만들면 App이 다시 그려질 때마다(시세 갱신·차트 위 마우스 이동 등)
  // 새 배열·객체가 넘어간다. 분배금 표는 portfolios로 행 계산 5개(useMemo)를 하므로 그때마다 전부 다시 돈다.
  // ⚠️ 의존 목록은 안에서 읽는 값 전부 — 빠지면 오류 없이 옛 값이 보인다(verify:fmt-cache #P).
  //    세 원본은 바꿀 때마다 새 배열·객체로 교체된다(제자리 수정 없음 — 2026-11-15 확인).
  const activeDividendPortfolios = useMemo(
    () => allPortfoliosForDividend.filter(p => p.id === activePortfolioId),
    [allPortfoliosForDividend, activePortfolioId]);
  const activeHiddenDivMonths = useMemo(() => normalizeHiddenDivMonths({
    expected: activePortfolio?.hiddenDivMonthsExpected,
    actual: activePortfolio?.hiddenDivMonthsActual,
  }), [activePortfolio?.hiddenDivMonthsExpected, activePortfolio?.hiddenDivMonthsActual]);
  const mergedIndicatorFetchStatus = useMemo(
    () => ({ ...indicatorFetchStatus, ...indexFetchStatus }),
    [indicatorFetchStatus, indexFetchStatus]);

  // 새 탭 관리자 접속 콜드부팅 — ?adminView 파라미터가 있고 아직 ctx 미구성이면 관리자 무음 인증 진행.
  // 인증 완료 시 setAdminViewUserCtx → 아래 LoginGate가 ctx를 받아 PIN 화면(impersonation)으로 진입.
  if (!authUser && ADMIN_VIEW_EMAIL && !adminViewUserCtx) {
    return <AdminViewBootstrap targetEmail={ADMIN_VIEW_EMAIL} onReady={setAdminViewUserCtx} />;
  }

  // 로그인 전: LoginGate 표시
  if (!authUser) {
    return (
      <LoginGate
        onApproved={handleLoginApproved}
        adminViewUserCtx={adminViewUserCtx}
        onCancelAdminView={ADMIN_VIEW_EMAIL ? closeAdminViewTab : () => setAdminViewUserCtx(null)}
      />
    );
  }

  // ⚠️ 카드 별도 창 피더는 **early return보다 위에서** 만들고 모든 화면 분기에 함께 렌더한다 —
  //    메인 대시보드 return 안에만 두면 앱 탭이 관리자 페이지·배당세 페이지로 이동하는 순간
  //    피더가 언마운트돼 창은 갱신이 멈추는데도 ping/pong은 계속 오가 '연결됨·편집 가능'으로 남는다
  //    (창은 낡은 화면을 보며 편집하게 된다). 렌더 출력이 없으므로 어느 분기에 있어도 무해하다.
  const cardWinFeeds = (
    <>
      {/* 카드 별도 창 피더 — 렌더 출력 없음. 창 하나당 하나씩 마운트돼 그 계좌의 원자재를
          identity 게이팅으로 push한다(창이 닫히면 sweep이 레지스트리에서 지워 언마운트된다). */}
      {cardWinKeys.map(k => {
        const entry = cardWinsRef.current.get(k);
        return entry ? (
          <CardWinFeed
            key={k}
            entry={entry}
            portfolios={portfolios}
            marketIndicators={marketIndicators}
            marketHolidays={marketHolidays}
            dividendTaxHistory={dividendTaxHistory}
            dividendLinks={dividendLinks}
            stockHistoryMap={stockHistoryMap}
            indicatorHistoryMap={indicatorHistoryMap}
            stockFetchStatus={stockFetchStatus}
            hideAmounts={hideAmounts}
            histPeriod={acctHistPeriod}
            isAdmin={!!adminViewingAs || (authUser && authUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase())}
            authEpoch={cardAuthEpoch}
            nonce={cardWinNonce}
            effectiveDateKey={isKrCutoffAccount(
              (portfolios.find(p => p && p.id === entry.pid) || {}).accountType || 'portfolio',
            ) ? krEffectiveDateKey : effectiveDateKey}
          />
        ) : null;
      })}
    </>
  );

  // 관리자 로그인 직후 — Drive 로딩 전 페이지 선택
  if (adminPendingChoice) {
    return (
      <>
      {cardWinFeeds}
      <AdminChoiceModal
        adminEmail={authUser.email}
        onSelectPortfolio={() => { setAdminPendingChoice(false); setDriveLoadReady(true); }}
        onSelectAdmin={() => { setAdminPendingChoice(false); setShowAdminPage(true); }}
      />
      </>
    );
  }

  // 관리자 포털
  if (showAdminPortal && authUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
    return (
      <>
      {cardWinFeeds}
      <Suspense fallback={<ScreenLoading />}>
      <AdminPortal
        adminEmail={authUser.email}
        onClose={() => {
          // ?adminPortal=1 새 탭의 뒤로가기는 탭을 닫는다(관리자 페이지는 원래 탭에 그대로 있음).
          if (ADMIN_PORTAL_BOOT) { closeAdminViewTab(); return; }
          setShowAdminPortal(false); setShowAdminPage(true);
        }}
        onViewUser={handleAdminViewUser}
        notify={notify}
      />
      </Suspense>
      </>
    );
  }

  // 관리자 페이지
  if (showAdminPage && authUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
    return <>{cardWinFeeds}<Suspense fallback={<ScreenLoading />}><AdminPage adminEmail={authUser.email} onClose={() => {
      sessionStorage.removeItem(SESSION_KEY);
      window.location.reload();
    }} onViewUser={handleAdminViewUser} onOpenPortal={() => { window.open(`${window.location.origin}/?adminPortal=1`, '_blank'); }} userAccessStatus={userAccessStatus} switching={adminSwitching} userLastSeen={userLastSeen} userDriveStatus={userDriveStatus} onRefreshUserSessions={handleRefreshUserSessions} onMigrationPreview={handleMigrationPreview} onMigrationApply={handleMigrationApply} youtubeUrl={youtubeUrl} onSetYoutubeUrl={handleSetYoutubeUrl} notebookLinks={notebookLinks} onSetNotebookLinks={handleSetNotebookLinks} reportUrl={reportUrl} onSetReportUrl={handleSetReportUrl} noticeFlags={noticeFlags} onSetNoticeFlags={handleSetNoticeFlags} onUploadStudyMaterial={handleUploadStudyMaterial} onDeleteStudyMaterialFile={handleDeleteStudyMaterialFile} onSeminarList={handleSeminarList} onSeminarAdd={handleSeminarAdd} /></Suspense></>;
  }

  // 관리자는 모든 feature 자동 허용 — 컴포넌트에 admin 여부를 별도로 전달하지 않아도 됨
  const isAdminUser = authUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
  const effectiveUserFeatures = isAdminUser
    ? { ...userFeatures, feature1: true, feature2: true, feature3: true }
    : userFeatures;

  // 배당 과세 이력 관리 페이지 (관리자 또는 feature2 허용 사용자)
  const canAccessDividendTax = isAdminUser || userFeatures.feature2;
  if (showDividendTaxPage && canAccessDividendTax) {
    return (
      <>
      {cardWinFeeds}
      <Suspense fallback={<ScreenLoading />}>
      <DividendTaxPage
        onLoad={async () => {
          const folderId = driveFolderIdRef.current || await ensureDriveFolder(driveTokenRef.current);
          return loadDriveFile(driveTokenRef.current, folderId, DRIVE_FILES.DIVIDEND_TAX);
        }}
        onSave={async (data) => {
          const folderId = driveFolderIdRef.current || await ensureDriveFolder(driveTokenRef.current);
          return saveDriveFile(driveTokenRef.current, folderId, DRIVE_FILES.DIVIDEND_TAX, data);
        }}
        onClose={() => setShowDividendTaxPage(false)}
        notify={notify}
        confirm={confirm}
        isAdmin={authUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()}
        onUpdate={setDividendTaxHistory}
      />
      </Suspense>
      </>
    );
  }

  // 계좌 유형 파생 플래그 — 의미가 다르므로 절대 합치지 말 것 (혼동/회귀 방지)
  //  · isRetirementAccount: 펀드 기능(펀드 행·"펀드 추가" 버튼) — 퇴직연금(DC/IRP) + 개인연금(pension)
  //  · isDcIrpAccount     : 위험/안전(D/S) 자산 구분 + D70/S30 통계 — 퇴직연금(DC/IRP) 전용
  const isRetirementAccount = activePortfolioAccountType === 'dc-irp' || activePortfolioAccountType === 'pension';
  const isDcIrpAccount = activePortfolioAccountType === 'dc-irp';
  const investmentNotes = activePortfolio?.investmentNotes ?? [];

  // ── 관리자 공지/벨 이력 클릭 → 학습자료 열기 ──
  // 시장동향 리포트는 단일 URL 바로가기라 복원할 자료 목록이 없다 → 학습자료 채널만 남는다.
  // ⚠️ resolveMaterial은 반드시 '기능 게이팅된' 배열만 사용한다(권한 OFF 사용자는 복원 0 → 접근 차단).
  //    UserInfoBar에 넘기는 게이팅 배열(아래 props)과 동일 소스를 써서 모달/벨/드롭다운이 한 기준으로 동작.
  //    isAdminUser는 위(관리자 자동 허용)에서 이미 선언됨 — 재선언 금지(중복 const = SyntaxError).
  // 헤더 자료 아이콘(유튜브·학습자료·시장동향) 접근 권한 — 관리자 또는 사용자별 기능 ON.
  // OFF면 아이콘 자체를 렌더하지 않는다(예초에 없었던 것처럼). 배당과세 아이콘(canAccessDividendTax)과 동일 패턴.
  const youtubeAccess = isAdminUser || userFeatures.youtubeEnabled;
  const notebookAccess = isAdminUser || userFeatures.notebookEnabled;
  const reportAccess = isAdminUser || userFeatures.reportEnabled;
  // 자금 흐름도 접근 권한. ⚠️ effectiveUserFeatures(feature1/2/3만 true로 강제하는 별개 경로)에
  //    얹지 말 것 — 흐름도는 App.tsx에서 직접 조건 렌더하므로 `*Access` 상수 패턴이 맞다.
  //    이 상수가 없으면 관리자 본인이 기능에 **영구히 접근 불가**하다(AdminPage 토글은 `!isAdminUser`
  //    조건이라 관리자 행에는 렌더조차 되지 않아 시트를 손으로 고치지 않는 한 켤 방법이 없다).
  const flowAccess = isAdminUser || userFeatures.flowEnabled;
  // 백테스트 접근 권한 — flowAccess와 완전히 같은 근거(관리자 본인이 영구 접근 불가가 되지 않게).
  const backtestAccess = isAdminUser || userFeatures.backtestEnabled;
  const gatedNotebookLinks = notebookAccess ? visibleNotebookLinks(notebookLinks) : [];
  const gatedReportUrl = reportAccess ? reportUrl : '';
  // 옛 벨 이력에 남은 materialChannel:'report' 태그는 빈 배열 + null 채널로 떨어져 평문 표시된다(클릭 불가).
  const resolveMaterial = (channel, message, refCreatedAt) => resolveNoticeMaterial(
    channel === 'notebook' ? gatedNotebookLinks : [],
    message, channel === 'notebook' ? 'notebook' : null, refCreatedAt,
  );
  const openMaterial = (link) => {
    if (!link) return;
    if (link.fileId) { setMaterialViewerLink(link); return; }
    if (link.url) {
      const u = String(link.url).trim();
      if (/^https?:\/\//i.test(u)) window.open(u, '_blank', 'noopener,noreferrer');
      else notify('잘못된 링크 형식입니다.', 'error');
    }
  };
  // 공지 확인 처리: 읽음 표시 + 벨 이력 적재(materialChannel 태그 포함) + Drive 저장.
  // 전체(확인 버튼) / 단건(자료 클릭 시 그 공지만) 공용. record 내용만 바뀌어 historyLen 불변이므로
  // portfolioUpdatedAt을 직접 올려 STATE 저장 가드를 통과시킨다(seenAdminNotifIds 유실 방지).
  const acknowledgeAdminNotices = (notices) => {
    if (!notices || notices.length === 0) return;
    const ids = notices.map(n => n.id);
    const fresh = ids.filter(id => !seenAdminNotifIdsRef.current.includes(id));
    if (fresh.length === 0) return;
    const newSeen = [...seenAdminNotifIdsRef.current, ...fresh];
    seenAdminNotifIdsRef.current = newSeen;
    setSeenAdminNotifIds(newSeen);
    notices.forEach(n => {
      const ch = noticeChannelOf(n.targetEmail);
      notify(`[관리자 공지] ${n.message}`, n.type || 'info', {
        adminNotifId: n.id, materialChannel: ch || undefined, materialCreatedAt: n.createdAt, skipDedup: true,
      });
    });
    setPendingAdminNotifs(prev => prev.filter(p => !ids.includes(p.id)));
    const nowTs = Date.now();
    portfolioUpdatedAtRef.current = nowTs;
    lastDriveSavedPortfolioUpdatedAtRef.current = 0;
    saveAllToDrive({ ...saveStateRef.current, seenAdminNotifIds: newSeen, portfolioUpdatedAt: nowTs });
  };

  const handleLogout = () => {
    // ⚠️ 카드 별도 창을 먼저 정리한다(ADMIN_VIEW_EMAIL 가드보다 앞) — 그러지 않으면
    //    로그아웃 후에도 창에 이전 사용자의 계좌 데이터가 그대로 남는다.
    try { teardownCardWinsRef.current?.(); } catch {}
    // 새 탭 관리자 접속 중에는 로그아웃=탭 닫기(reload 시 ?adminView로 재진입 루프 방지)
    if (ADMIN_VIEW_EMAIL) { closeAdminViewTab(); return; }
    sessionStorage.removeItem(SESSION_KEY);
    window.location.reload();
  };
  // 휴대폰 화면의 단추들 — PC 계좌 탭 막대(AccountTabBar)의 금액 숨김·새로고침과 같은 동작.
  const toggleHideAmountsMobile = () => {
    if (hideAmounts) {
      setUnlockPinDigits(['', '', '', '']);
      setUnlockPinError('');
      setShowUnlockPinModal(true);
    } else {
      setHideAmounts(true);
    }
  };
  const refreshMobile = () => {
    if (!showIntegratedDashboard && activePortfolioAccountType === 'gold') fetchMarketIndicators({ fresh: true });
    else refreshPrices();
  };

  return (
    <div className="bg-gray-900 min-h-screen text-gray-200 font-sans text-sm relative">
      <style dangerouslySetInnerHTML={{ __html: `html, body, #root { width: 100% !important; margin: 0 !important; padding: 0 !important; } input[type="date"] { color-scheme: dark; }` }} />
      {cardWinFeeds}
      <ConfirmDialog state={confirmState} onResolve={resolveConfirm} />
      <LoadingOverlay
        visible={isInitialLoading && !introPlaying}
        notificationLog={notificationLog}
        onDismiss={dismissInitialLoading}
        histPhase={histPhase}
        histProgress={histProgress}
        histPartial={histPartial}
      />
      {introPlaying && (
        <IntroVideoOverlay
          histPhase={histPhase}
          histProgress={histProgress}
          histPartial={histPartial}
          onClose={() => setIntroPlaying(false)}
          onSkipToDashboard={handleIntroToDashboard}
        />
      )}
      {showInactivityWarning && <InactivityModal onContinue={handleInactivityContinue} onLogout={handleInactivityLogout} />}
      {showAdminChoiceModal && (
        <AdminChoiceModal
          adminEmail={authUser.email}
          onSelectPortfolio={() => { setShowAdminChoiceModal(false); if (!driveLoadReady) setDriveLoadReady(true); }}
          onSelectAdmin={() => { setShowAdminChoiceModal(false); setShowAdminPage(true); }}
        />
      )}
      {pendingAdminNotifs.length > 0 && (
        <AdminNotificationModal
          notifications={pendingAdminNotifs}
          getMaterial={(n) => resolveMaterial(noticeChannelOf(n.targetEmail), n.message, n.createdAt)}
          onOpenMaterial={(n) => {
            const mat = resolveMaterial(noticeChannelOf(n.targetEmail), n.message, n.createdAt);
            if (!mat) return;
            openMaterial(mat);
            // 자료를 연 공지는 그 자리에서 읽음 처리(확인 누락 시 다음 세션 재알림 방지). 나머지는 확인 버튼으로.
            acknowledgeAdminNotices([n]);
          }}
          onClose={() => acknowledgeAdminNotices(pendingAdminNotifs)}
        />
      )}
      <StudyMaterialViewer link={materialViewerLink} onClose={() => setMaterialViewerLink(null)} />
      
      
      {/* 지표 배율 설정 모달 */}
      <ScaleSettingModal
        isScaleSettingOpen={isScaleSettingOpen}
        setIsScaleSettingOpen={setIsScaleSettingOpen}
        showIndicatorsInChart={showIndicatorsInChart}
        indicatorScales={indicatorScales}
        setIndicatorScales={setIndicatorScales}
      />

      <div className="flex min-h-screen">
        {/* 메인 컨텐츠 */}
        <div className="flex-1 min-w-0 py-4 px-3 md:px-5 md:py-5">
        <div className="w-full max-w-[1200px] mx-auto flex flex-col gap-6">
        {/* 상단 sticky 헤더: UserInfoBar + AccountTabBar */}
        <div className="sticky top-0 z-30 bg-[#0b1120] -mx-3 md:-mx-5 px-3 md:px-5 pt-2 pb-1 border-b-2 border-emerald-500/60 shadow-[0_2px_10px_rgba(16,185,129,0.18)]">
        <UserInfoBar
          email={authUser.email}
          adminAccessAllowed={adminAccessAllowed}
          onOpenAdmin={undefined}
          onOpenAdminPortal={undefined}
          newUiOn={newUiOn}
          onToggleNewUi={toggleNewUi}
          onOpenPinChange={openPinChange}
          onToggleAdminAccess={() => {
            const newVal = !adminAccessAllowed;
            setAdminAccessAllowed(newVal);
            if (driveTokenRef.current) {
              // 정식 전체 state 스냅샷 기반 — 부분 state 저장 시 chartPrefs 대부분(비교종목 포함)·
              // seenAdminNotifIds 등이 누락되어 관리자 접근 토글 시 비교종목이 초기화되던 버그 방지
              const state = { ...saveStateRef.current, portfolios: buildPortfoliosState(), adminAccessAllowed: newVal, portfolioUpdatedAt: Date.now() };
              saveAllToDrive(state);
            }
          }}
          onLogout={handleLogout}
          canAccessDividendTax={canAccessDividendTax}
          onOpenDividendTax={() => setShowDividendTaxPage(true)}
          onAppClose={handleAppClose}
          canAccessFlow={flowAccess}
          onOpenFlow={openFlowWindow}
          canAccessBacktest={backtestAccess}
          onOpenBacktest={openBacktestWindow}
          canAccessLedger={ledgerAccess}
          onOpenLedger={openLedgerWindow}
          canAccessRate={rateAccess}
          onOpenRate={openRateWindow}
          showCalculator={showCalculator}
          onToggleCalculator={() => setShowCalculator(v => !v)}
          showAiSearch={showAiSearch || aiWinLive}
          onToggleAiSearch={aiSearchAccess ? openAiSearchWindow : undefined}
          youtubeUrl={youtubeAccess ? youtubeUrl : ''}
          youtubeEnabled={youtubeAccess}
          notebookLinks={gatedNotebookLinks}
          notebookEnabled={notebookAccess}
          reportUrl={gatedReportUrl}
          reportEnabled={reportAccess}
          title={title}
          setTitle={setTitle}
          showIntegratedDashboard={showIntegratedDashboard}
          activeLinks={activePortfolioAccountType === 'overseas' ? (overseasLinks || []) : (customLinks || [])}
          setActiveLinks={activePortfolioAccountType === 'overseas' ? setOverseasLinks : setCustomLinks}
          isOverseasLinks={activePortfolioAccountType === 'overseas'}
          notificationLog={notificationLog}
          unreadCount={unreadCount}
          onReadNotifications={markAsRead}
          onClearNotifications={handleClearNotificationLog}
          onDeleteNotificationEntry={handleDeleteNotificationEntry}
          marketIndicators={marketIndicators}
          fetchMarketIndicators={fetchMarketIndicators}
          indicatorLoading={indicatorLoading}
          onOpenMaterial={openMaterial}
          resolveMaterial={resolveMaterial}
        />

        <AccountTabBar
          portfolios={portfolios}
          showIntegratedDashboard={showIntegratedDashboard}
          setShowIntegratedDashboard={goIntegratedDashboard}
          activePortfolioId={activePortfolioId}
          title={title}
          switchToPortfolio={switchToPortfolioWithSnapshot}
          hideAmounts={hideAmounts}
          setHideAmounts={setHideAmounts}
          setUnlockPinDigits={setUnlockPinDigits}
          setUnlockPinError={setUnlockPinError}
          setShowUnlockPinModal={setShowUnlockPinModal}
          refreshPrices={refreshPrices}
          isLoading={isLoading}
          handleDriveLoadOnly={handleDriveLoadOnly}
          driveStatus={driveStatus}
          handleDriveSave={handleDriveSave}
          handleOpenBackupModal={handleOpenBackupModal}
          historyInputRef={historyInputRef}
          handleImportHistoryJSON={handleImportHistoryJSON}
          handleImportStateFile={handleImportStateFile}
          handleDownloadStateFile={handleDownloadStateFile}
          isAdmin={authUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()}
          onPaste={() => setIsPasteModalOpen(true)}
          activePortfolioAccountType={activePortfolioAccountType}
          fetchMarketIndicators={fetchMarketIndicators}
          indicatorLoading={indicatorLoading}
          activeLinks={activePortfolioAccountType === 'overseas' ? (overseasLinks || []) : (customLinks || [])}
          setActiveLinks={activePortfolioAccountType === 'overseas' ? setOverseasLinks : setCustomLinks}
          marketIndicators={marketIndicators}
          onOpenCalendar={() => { setCalWinBlocked(false); setShowCalendarModal(true); }}
          onOpenWatchlist={() => setShowWatchlist(true)}
        />
        </div>

        {/* Drive 백업 이력 모달 */}
        <DriveBackupModal
          showBackupModal={showBackupModal}
          setShowBackupModal={setShowBackupModal}
          backupListLoading={backupListLoading}
          backupList={backupList}
          applyingBackupId={applyingBackupId}
          handleApplyBackup={handleApplyBackup}
        />


        {/* 비밀번호 변경 모달 */}
        <PinChangeModal
          showPinChange={showPinChange}
          setShowPinChange={setShowPinChange}
          pinCurrent={pinCurrent}
          setPinCurrent={setPinCurrent}
          pinNew={pinNew}
          setPinNew={setPinNew}
          pinConfirm={pinConfirm}
          setPinConfirm={setPinConfirm}
          pinChangeError={pinChangeError}
          setPinChangeError={setPinChangeError}
          pinChangeSaving={pinChangeSaving}
          setPinChangeSaving={setPinChangeSaving}
          authUser={authUser}
          notify={notify}
        />
        {/* 금액 보기 잠금 해제 모달 */}
        <UnlockPinModal
          showUnlockPinModal={showUnlockPinModal}
          setShowUnlockPinModal={setShowUnlockPinModal}
          unlockPinDigits={unlockPinDigits}
          setUnlockPinDigits={setUnlockPinDigits}
          unlockPinError={unlockPinError}
          setUnlockPinError={setUnlockPinError}
          authUser={authUser}
          setHideAmounts={setHideAmounts}
        />

        {!showIntegratedDashboard && (<>
        <div className="flex items-start gap-0 w-full">
          <div className="flex-1 flex flex-col gap-6 min-w-0" style={{ paddingBottom: '40vh' }}>
        {activePortfolioAccountType === 'gold' ? (
          <KrxGoldTable
            portfolio={portfolio}
            goldKr={marketIndicators.goldKr}
            goldIntl={marketIndicators.goldIntl}
            usdkrw={marketIndicators.usdkrw}
            onUpdate={handleUpdate}
            onRefresh={() => fetchMarketIndicators({ fresh: true })}
            isRefreshing={indicatorLoading}
            goldFetchStatus={indicatorFetchStatus?.goldKr?.status}
            goldIntlFetchStatus={indicatorFetchStatus?.goldIntl?.status}
            usdkrwFetchStatus={indicatorFetchStatus?.usdkrw?.status}
          />
        ) : (
          <PortfolioTable
            portfolio={totals.calcPortfolio}
            totals={totals}
            sortConfig={sortConfig}
            onSort={handleSort}
            onUpdate={handleUpdate}
            onBlur={handleStockBlur}
            onDelete={handleDeleteStock}
            onTransfer={(id) => setTransferItemId(id)}
            onTransferCash={(cur) => setShowCashTransfer(cur === 'KRW' ? 'KRW' : true)}
            onAddStock={handleAddStock}
            onAddFund={handleAddFund}
            onAddSavings={handleAddSavings}
            onUpdateSavingsField={updateSavingsField}
            onAddSavingsDeposit={addSavingsDeposit}
            onRemoveSavingsDeposit={removeSavingsDeposit}
            showSavings={isDcIrpAccount}
            stockFetchStatus={stockFetchStatus}
            onSingleRefresh={handleSingleStockRefresh}
            isOverseas={activePortfolioAccountType === 'overseas'}
            usdkrw={marketIndicators.usdkrw || 1}
            isRetirement={isRetirementAccount}
            showAssetClass={isDcIrpAccount}
            showRetirementStats={isDcIrpAccount}
            hiddenColumns={hiddenColumnsPortfolio}
            onToggleColumn={toggleHiddenColumnPortfolio}
            markedPortfolioRows={markedPortfolioRows}
            onToggleMarkedPortfolioRow={toggleMarkedPortfolioRow}
            onResetAllMarkedPortfolioRows={resetAllMarkedPortfolioRows}
            accountName={title}
            categoryView={categoryViewTable}
            onCategoryViewChange={setCategoryViewTable}
            onCodeChanged={(id) => inheritSharedCategoryFor(activePortfolioId, id)}
            onPhotoSync={() => setHoldPhotoPid(activePortfolioId)}
            suggestMarkets={activePortfolioAccountType === 'overseas' ? ['us'] : (activePortfolioAccountType === 'crypto' || activePortfolioAccountType === 'simple') ? null : ['kr']}
          />
        )}

        {activePortfolioAccountType !== 'gold' && !sectionCollapsed.summary && (
          <PortfolioSummaryPanel
            totals={totals}
            hoveredPortCatSlice={hoveredPortCatSlice}
            setHoveredPortCatSlice={setHoveredPortCatSlice}
            hoveredPortStkSlice={hoveredPortStkSlice}
            setHoveredPortStkSlice={setHoveredPortStkSlice}
            hideAmounts={hideAmounts}
            categoryView={categoryViewSummary}
            onCategoryViewChange={setCategoryViewSummary}
            onExpand={() => openCardWindow('summary', activePortfolioId)}
            cardWindowOpen={cardWinOpenSet.has(`summary:${activePortfolioId}`)}
          />
        )}

        {!sectionCollapsed.stats && (
        <div className="flex flex-col xl:flex-row gap-4 w-full items-stretch">
          <PortfolioStatsPanel
            totals={totals}
            marketIndicators={marketIndicators}
            activePortfolioAccountType={activePortfolioAccountType}
            portfolioStartDate={portfolioStartDate}
            setPortfolioStartDate={setPortfolioStartDate}
            principal={principal}
            setPrincipal={setPrincipal}
            avgExchangeRate={avgExchangeRate}
            setAvgExchangeRate={setAvgExchangeRate}
            depositHistory={depositHistory}
            setDepositHistory={setDepositHistory}
            depositHistory2={depositHistory2}
            cagr={cagr}
          />


          <HistoryPanel
            history={history}
            setHistory={setHistory}
            totals={totals}
            principal={principal}
            activePortfolioAccountType={activePortfolioAccountType}
            marketIndicators={marketIndicators}
            sortedHistoryDesc={sortedHistoryDesc}
            handleDownloadCSV={handleDownloadCSV}
            stockHistoryMap={stockHistoryMap}
            indicatorHistoryMap={indicatorHistoryMap}
            activePortfolio={activePortfolio}
            patchActivePortfolio={patchActivePortfolio}
            notify={notify}
            effectiveDateKey={isKrCutoffAccount(activePortfolioAccountType) ? krEffectiveDateKey : effectiveDateKey}
            refreshPrices={refreshPrices}
            isLoading={isLoading}
            depositHistory={depositHistory}
            depositHistory2={depositHistory2}
            portfolioStartDate={portfolioStartDate}
            activeBookByDate={activeBookByDate}
            histPeriod={acctHistPeriod}
            setHistPeriod={setAcctHistPeriod}
            refetchStockHistory={refetchStockHistory}
            onExpand={() => openCardWindow('stats', activePortfolioId)}
            cardWindowOpen={cardWinOpenSet.has(`stats:${activePortfolioId}`)}
            onOpenTradePhoto={['simple', 'matong'].includes(activePortfolioAccountType) ? undefined : () => setTradePhotoPid(activePortfolioId)}
          />

          <DepositPanel
            depositHistory={depositHistory}
            setDepositHistory={setDepositHistory}
            depositHistory2={depositHistory2}
            setDepositHistory2={setDepositHistory2}
            depositWithSumSorted={depositWithSumSorted}
            depositWithSum2Sorted={depositWithSum2Sorted}
            depositSortConfig={depositSortConfig}
            depositSortConfig2={depositSortConfig2}
            handleDepositSort={handleDepositSort}
            handleDepositSort2={handleDepositSort2}
            handleDepositDownloadCSV={handleDepositDownloadCSV}
            handleWithdrawDownloadCSV={handleWithdrawDownloadCSV}
            activePortfolioAccountType={activePortfolioAccountType}
            marketIndicators={marketIndicators}
            setPrincipal={setPrincipal}
            principal={principal}
            evalAmount={totals.totalEval}
          />
        </div>
        )}

        {(authUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase() || userFeatures.feature3) && activePortfolioAccountType !== 'gold' && !sectionCollapsed.dividend && (
          <DividendSummaryTable
            portfolios={activeDividendPortfolios}
            updatePortfolioDividendHistory={updatePortfolioDividendHistory}
            updatePortfolioActualDividend={updatePortfolioActualDividend}
            updatePortfolioActualDividendUsd={updatePortfolioActualDividendUsd}
            updatePortfolioActualDividendQty={updatePortfolioActualDividendQty}
            updatePortfolioDividendTaxRate={updatePortfolioDividendTaxRate}
            updatePortfolioDividendSeparateTax={updatePortfolioDividendSeparateTax}
            updatePortfolioDividendTaxAmount={updatePortfolioDividendTaxAmount}
            updatePortfolioActualAfterTaxUsd={updatePortfolioActualAfterTaxUsd}
            updatePortfolioActualAfterTaxKrw={updatePortfolioActualAfterTaxKrw}
            addPortfolioExtraRow={addPortfolioExtraRow}
            updatePortfolioExtraRowCode={updatePortfolioExtraRowCode}
            deletePortfolioExtraRow={deletePortfolioExtraRow}
            updatePortfolioExtraRowMonth={updatePortfolioExtraRowMonth}
            updateTaxBaseEvents={updateTaxBaseEvents}
            updateTaxBasePurchases={updateTaxBasePurchases}
            updateTaxBaseSales={updateTaxBaseSales}
            updateTaxBaseExPrice={updateTaxBaseExPrice}
            updateTaxBaseAvgPrice={updateTaxBaseAvgPrice}
            updateTaxBaseAvgAdj={updateTaxBaseAvgAdj}
            onToggleTaxMonth={toggleHiddenTaxMonth}
            hiddenMonths={activeHiddenDivMonths}
            onToggleHiddenMonth={(tab, monthIndex) => toggleHiddenDividendMonth(activePortfolioId, tab, monthIndex)}
            deletePortfolioDividendData={deletePortfolioDividendData}
            deletePortfolioTaxData={deletePortfolioTaxData}
            confirmDialog={confirm}
            notify={notify}
            usdkrw={marketIndicators.usdkrw || 1300}
            holidays={marketHolidays}
            dividendTaxHistory={dividendTaxHistory}
            onDividendTaxHistoryUpdate={setDividendTaxHistory}
            dividendLinks={dividendLinks}
            setDividendLinks={setDividendLinks}
            dividendLinksNote={dividendLinksNote}
            onExpand={() => openCardWindow('dividend', activePortfolioId)}
            cardWindowOpen={cardWinOpenSet.has(`dividend:${activePortfolioId}`)}
            aiPhoto={isAdminUser && !ADMIN_VIEW_EMAIL}
          />
        )}

        {/* 차트 영역 + 시장 지표 */}
        {!sectionCollapsed.chart && (
        <div className="flex flex-col xl:flex-row gap-4 w-full mb-10 items-stretch">
          {/* 시장 지표 카드 — gold 계좌 또는 패널 숨김 시 비표시 */}
          {(authUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase() || userFeatures.feature1) && activePortfolioAccountType !== 'gold' && showMarketPanel && (
            <MarketIndicators
              marketIndicators={marketIndicators}
              marketIndices={marketIndices}
              indicatorHistoryMap={indicatorHistoryMap}
              indicatorLoading={indicatorLoading}
              indicatorFetchStatus={mergedIndicatorFetchStatus}
              showIndicatorVerify={showIndicatorVerify}
              setShowIndicatorVerify={setShowIndicatorVerify}
              fetchMarketIndicators={fetchMarketIndicators}
              showKospi={showKospi}
              setShowKospi={setShowKospi}
              showSp500={showSp500}
              setShowSp500={setShowSp500}
              showNasdaq={showNasdaq}
              setShowNasdaq={setShowNasdaq}
              showIndicatorsInChart={showIndicatorsInChart}
              setShowIndicatorsInChart={setShowIndicatorsInChart}
              indicatorHistoryLoading={indicatorHistoryLoading}
              fetchIndicatorHistory={fetchIndicatorHistory}
              fetchSingleIndexHistory={fetchSingleIndexHistory}
              appliedRange={appliedRange}
              onUploadIndicator={handleIndicatorUpload}
              onFetchAll={fetchAllIndicatorHistory}
            />
          )}

          {/* 차트 본체 */}
          <PortfolioChart
            activePortfolioAccountType={activePortfolioAccountType}
            customLinks={customLinks}
            setCustomLinks={setCustomLinks}
            overseasLinks={overseasLinks}
            setOverseasLinks={setOverseasLinks}
            isLinkSettingsOpen={isLinkSettingsOpen}
            setIsLinkSettingsOpen={setIsLinkSettingsOpen}
            dateRange={dateRange}
            setDateRange={setDateRange}
            chartPeriod={chartPeriod}
            setChartPeriod={setChartPeriod}
            showTotalEval={showTotalEval}
            setShowTotalEval={setShowTotalEval}
            showReturnRate={showReturnRate}
            setShowReturnRate={setShowReturnRate}
            isAvgPriceMode={isAvgPriceMode}
            setIsAvgPriceMode={setIsAvgPriceMode}
            showCalcVerify={showCalcVerify}
            setShowCalcVerify={setShowCalcVerify}
            showMarketPanel={showMarketPanel}
            setShowMarketPanel={setShowMarketPanel}
            setIsScaleSettingOpen={setIsScaleSettingOpen}
            showIndexVerify={showIndexVerify}
            setShowIndexVerify={setShowIndexVerify}
            showKospi={effectiveShowKospi}
            showSp500={effectiveShowSp500}
            showNasdaq={effectiveShowNasdaq}
            goldIndicators={goldIndicators}
            setGoldIndicators={setGoldIndicators}
            goldIndicatorColors={goldIndicatorColors}
            setGoldIndicatorColors={setGoldIndicatorColors}
            compStocks={compStocks}
            setCompStocks={setCompStocks}
            compHoldings={activeHoldings}
            compTrades={activeTrades}
            userFeatures={effectiveUserFeatures}
            finalChartData={finalChartData}
            effectiveShowIndicators={effectiveShowIndicators}
            selectionResult={selectionResult}
            defaultSelectionResult={defaultSelectionResult}
            refAreaLeft={refAreaLeft}
            refAreaRight={refAreaRight}
            hoverStore={hoverStore}
            appliedRange={appliedRange}
            stockListingDates={stockListingDates}
            setStockListingDates={setStockListingDates}
            autoFetchedCodes={autoFetchedCodes}
            indicatorHistoryMap={indicatorHistoryMap}
            stockHistoryMap={stockHistoryMap}
            indicatorHistoryLoading={indicatorHistoryLoading}
            stockFetchStatus={stockFetchStatus}
            fetchIndicatorHistory={fetchIndicatorHistory}
            handleSearchClick={handleSearchClick}
            handleAddCompStock={handleAddCompStock}
            handleChartMouseDown={handleChartMouseDown}
            handleChartMouseMove={handleChartMouseMove}
            handleChartMouseUp={handleChartMouseUp}
            handleChartMouseLeave={handleChartMouseLeave}
            handleChartDoubleClick={handleChartDoubleClick}
            anchorDate={anchorDate}
            handleCompStockBlur={handleCompStockBlur}
            handleToggleComp={handleToggleComp}
            handleFetchCompHistory={handleFetchCompHistory}
            handleForceRefetchComp={handleForceRefetchComp}
            handleRemoveCompStock={handleRemoveCompStock}
            effectiveDateKey={effectiveDateKey}
            depositHistory={depositHistory}
            depositHistory2={depositHistory2}
          />
        </div>
        )}

        {/* 리밸런싱 시뮬레이터 */}
        {activePortfolioAccountType !== 'gold' && (!sectionCollapsed.rebalancing || !sectionCollapsed.donut) && (
          <RebalancingPanel
            activePortfolioAccountType={activePortfolioAccountType}
            portfolio={portfolio}
            settings={settings}
            updateSettingsForType={updateSettingsForType}
            rebalanceData={rebalanceData}
            rebalanceSortConfig={rebalanceSortConfig}
            handleRebalanceSort={handleRebalanceSort}
            rebalExtraQty={rebalExtraQty}
            setRebalExtraQty={setRebalExtraQty}
            categoryView={categoryViewRebal}
            onCategoryViewChange={setCategoryViewRebal}
            maxAddLink={rebalMaxAddLink}
            setMaxAddLink={setRebalMaxAddLink}
            rebalCatDonutData={rebalCatDonutData}
            curCatDonutData={curCatDonutData}
            marketIndicators={marketIndicators}
            hideAmounts={hideAmounts}
            hoveredRebalCatSlice={hoveredRebalCatSlice}
            setHoveredRebalCatSlice={setHoveredRebalCatSlice}
            hoveredCurCatSlice={hoveredCurCatSlice}
            setHoveredCurCatSlice={setHoveredCurCatSlice}
            totals={totals}
            handleUpdate={handleUpdate}
            setPortfolio={setPortfolio}
            showTable={!sectionCollapsed.rebalancing}
            showDonut={!sectionCollapsed.donut}
            showRetirementStats={isDcIrpAccount}
            hiddenColumns={hiddenColumnsRebalancing}
            onToggleColumn={toggleHiddenColumnRebalancing}
            markedRebalRows={markedRebalRows}
            onToggleMarkedRebalRow={toggleMarkedRebalRow}
            onResetAllMarkedRebalRows={resetAllMarkedRebalRows}
            authUser={authUser}
            isAdmin={!!adminViewingAs || (authUser && authUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase())}
            targetEditAuthorized={targetEditAuthorized}
            setTargetEditAuthorized={setTargetEditAuthorized}
            onAdminTargetChange={adminViewingAs ? notifyUserOfAdminTargetChange : null}
            onTargetEdited={handleTargetEdited}
            onTargetSaveNow={handleTargetSaveNow}
            rebalTargetSnapshots={rebalTargetSnapshots}
            activePortfolioId={activePortfolioId}
            onTargetRestored={handleTargetRestored}
            onManualSave={handleDriveSave}
            driveStatus={driveStatus}
            showCalculator={showCalculator}
            onToggleCalculator={() => setShowCalculator(v => !v)}
            investmentNotes={investmentNotes}
            onUpdateInvestmentNotes={updateInvestmentNotes}
            onRefreshPrice={handleSingleStockRefresh}
            stockFetchStatus={stockFetchStatus}
            // ⚠️ 관리자 접속(impersonation) 중에는 기록 버튼을 노출하지 않는다 — 목표비중 기록은
            //    관리자가 목표를 조정하는 정식 기능의 부산물이지만(공지까지 나간다), 계산기 기록은
            //    관리자가 사용자 달력에 남길 이유가 없다. calendarMemos는 백업 복원 sticky라
            //    되돌릴 수 없다(흐름도·백테스트를 읽기 전용으로 둔 것과 같은 근거).
            onLadderLog={adminViewingAs ? null : handleLadderLog}
            onDeleteLadderTrade={adminViewingAs ? null : handleDeleteLadderTrade}
            ladderLogs={ladderLogs}
            onExpandNotes={() => openNotesWindow(activePortfolioId)}
            notesWindowOpen={cardWinOpenSet.has(`notes:${activePortfolioId}`)}
            onExpandLadder={(itemId, side) => openLadderWindow(activePortfolioId, itemId, side)}
            ladderWindowOpenSet={cardWinOpenSet}
            onExpandTable={() => openCardWindow('rebalancing', activePortfolioId)}
            onExpandDonut={() => openCardWindow('donut', activePortfolioId)}
            tableWindowOpen={cardWinOpenSet.has(`rebalancing:${activePortfolioId}`)}
            donutWindowOpen={cardWinOpenSet.has(`donut:${activePortfolioId}`)}
          />
        )}
          </div>
          {/* 우측 바인더 탭 */}
          <div className="sticky top-14 self-start flex flex-col gap-px flex-shrink-0 z-10 pt-3">
            {activePortfolioAccountType !== 'gold' && (
              <button onClick={() => toggleSection('summary')} style={{ writingMode: 'vertical-lr' }} className={`w-7 px-1.5 py-3 cursor-pointer select-none text-[10px] font-medium tracking-wide transition-all duration-150 rounded-r-md border-r border-t border-b ${!sectionCollapsed.summary ? 'bg-gray-800/90 border-gray-600/60 text-gray-300' : 'bg-transparent border-transparent text-gray-700 hover:text-gray-400 hover:bg-gray-800/30 hover:border-gray-700/40'}`}>포트폴리오 요약</button>
            )}
            <button onClick={() => toggleSection('stats')} style={{ writingMode: 'vertical-lr' }} className={`w-7 px-1.5 py-3 cursor-pointer select-none text-[10px] font-medium tracking-wide transition-all duration-150 rounded-r-md border-r border-t border-b ${!sectionCollapsed.stats ? 'bg-gray-800/90 border-gray-600/60 text-gray-300' : 'bg-transparent border-transparent text-gray-700 hover:text-gray-400 hover:bg-gray-800/30 hover:border-gray-700/40'}`}>통계·히스토리</button>
            {(authUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase() || userFeatures.feature3) && activePortfolioAccountType !== 'gold' && (
              <button onClick={() => toggleSection('dividend')} style={{ writingMode: 'vertical-lr' }} className={`w-7 px-1.5 py-3 cursor-pointer select-none text-[10px] font-medium tracking-wide transition-all duration-150 rounded-r-md border-r border-t border-b ${!sectionCollapsed.dividend ? 'bg-gray-800/90 border-gray-600/60 text-gray-300' : 'bg-transparent border-transparent text-gray-700 hover:text-gray-400 hover:bg-gray-800/30 hover:border-gray-700/40'}`}>분배금 현황</button>
            )}
            <button onClick={() => toggleSection('chart')} style={{ writingMode: 'vertical-lr' }} className={`w-7 px-1.5 py-3 cursor-pointer select-none text-[10px] font-medium tracking-wide transition-all duration-150 rounded-r-md border-r border-t border-b ${!sectionCollapsed.chart ? 'bg-gray-800/90 border-gray-600/60 text-gray-300' : 'bg-transparent border-transparent text-gray-700 hover:text-gray-400 hover:bg-gray-800/30 hover:border-gray-700/40'}`}>수익률 차트</button>
            {activePortfolioAccountType !== 'gold' && (
              <button onClick={() => toggleSection('rebalancing')} style={{ writingMode: 'vertical-lr' }} className={`w-7 px-1.5 py-3 cursor-pointer select-none text-[10px] font-medium tracking-wide transition-all duration-150 rounded-r-md border-r border-t border-b ${!sectionCollapsed.rebalancing ? 'bg-gray-800/90 border-gray-600/60 text-gray-300' : 'bg-transparent border-transparent text-gray-700 hover:text-gray-400 hover:bg-gray-800/30 hover:border-gray-700/40'}`}>리밸런싱</button>
            )}
            {activePortfolioAccountType !== 'gold' && (
              <button onClick={() => toggleSection('donut')} style={{ writingMode: 'vertical-lr' }} className={`w-7 px-1.5 py-3 cursor-pointer select-none text-[10px] font-medium tracking-wide transition-all duration-150 rounded-r-md border-r border-t border-b ${!sectionCollapsed.donut ? 'bg-gray-800/90 border-gray-600/60 text-gray-300' : 'bg-transparent border-transparent text-gray-700 hover:text-gray-400 hover:bg-gray-800/30 hover:border-gray-700/40'}`}>자산비중비교</button>
            )}
          </div>
        </div>
        </>)}

        {showIntegratedDashboard && (
          <IntegratedDashboard
            dataState={ledgerDataState}
            intHistory={computedIntHistory}
            intTotals={intTotals}
            intMonthlyHistory={intMonthlyHistory}
            intTwrCumByDate={intTwrCumByDate}
            intHistPeriod={intHistPeriod}
            setIntHistPeriod={setIntHistPeriod}
            intChartData={intChartData}
            intChartPeriod={intChartPeriod}
            intSelectionResult={intSelectionResult}
            intDefaultSelectionResult={intDefaultSelectionResult}
            intRefAreaLeft={intRefAreaLeft}
            intRefAreaRight={intRefAreaRight}
            intCatDonutData={intCatDonutData}
            intHoldingsDonutData={intHoldingsDonutData}
            intDepositEvents={intDepositEvents}
            hoveredIntCatSlice={hoveredIntCatSlice}
            hoveredIntHoldSlice={hoveredIntHoldSlice}
            portfolioSummaries={portfolioSummaries}
            intExpandedCat={intExpandedCat}
            simpleEditField={simpleEditField}
            showNewAccountMenu={showNewAccountMenu}
            hideAmounts={hideAmounts}
            sec={intSec}
            setSec={setIntSec}
            setIntChartPeriod={setIntChartPeriod}
            intDateRange={intDateRange}
            setIntDateRange={setIntDateRange}
            setIntAppliedRange={setIntAppliedRange}
            handleIntSearchClick={handleIntSearchClick}
            setHoveredIntCatSlice={setHoveredIntCatSlice}
            setHoveredIntHoldSlice={setHoveredIntHoldSlice}
            setShowNewAccountMenu={setShowNewAccountMenu}
            setSimpleEditField={setSimpleEditField}
            addPortfolio={addPortfolio}
            addSimpleAccount={addSimpleAccount}
            addMatongAccount={addMatongAccount}
            updateMatongAccountField={updateMatongAccountField}
            deletePortfolio={deletePortfolio}
            restorePortfolio={restorePortfolio}
            purgePortfolio={purgePortfolio}
            switchToPortfolio={switchToPortfolioWithSnapshot}
            reorderPortfolios={reorderPortfolios}
            updatePortfolioColor={updatePortfolioColor}
            togglePortfolioTest={togglePortfolioTest}
            updatePortfolioStartDate={updatePortfolioStartDate}
            updatePortfolioName={updatePortfolioName}
            updatePortfolioMemo={updatePortfolioMemo}
            updateSimpleAccountField={updateSimpleAccountField}
            resetAllPortfolioColors={resetAllPortfolioColors}
            handleIntChartMouseDown={handleIntChartMouseDown}
            handleIntChartMouseMove={handleIntChartMouseMove}
            handleIntChartMouseUp={handleIntChartMouseUp}
            handleIntChartMouseLeave={handleIntChartMouseLeave}
            handleIntChartDoubleClick={handleIntChartDoubleClick}
            intAnchorDate={intAnchorDate}
            intHoverStore={intHoverStore}
            handleSave={handleSave}
            allPortfoliosForDividend={allPortfoliosForDividend}
            intAccountSeriesById={intAccountSeriesById}
            activePortfolioId={activePortfolioId}
            activeHistory={history}
            userFeatures={effectiveUserFeatures}
            updatePortfolioDividendHistory={updatePortfolioDividendHistory}
            updatePortfolioActualDividend={updatePortfolioActualDividend}
            updatePortfolioActualDividendUsd={updatePortfolioActualDividendUsd}
            updatePortfolioActualDividendQty={updatePortfolioActualDividendQty}
            updatePortfolioDividendTaxRate={updatePortfolioDividendTaxRate}
            updatePortfolioDividendSeparateTax={updatePortfolioDividendSeparateTax}
            updatePortfolioDividendTaxAmount={updatePortfolioDividendTaxAmount}
            updatePortfolioActualAfterTaxUsd={updatePortfolioActualAfterTaxUsd}
            updatePortfolioActualAfterTaxKrw={updatePortfolioActualAfterTaxKrw}
            usdkrw={marketIndicators.usdkrw || 1300}
            holidays={marketHolidays}
            dividendTaxHistory={dividendTaxHistory}
            intHiddenDivMonths={intHiddenDivMonths}
            onToggleIntHiddenDivMonth={toggleIntHiddenDivMonth}
            confirmDialog={confirm}
            matongClosedIds={matongClosedIds}
            setMatongClosedIds={setMatongClosedIds}
            compStocks={compStocks}
            setCompStocks={setCompStocks}
            stockHistoryMap={stockHistoryMap}
            stockListingDates={stockListingDates}
            setStockListingDates={setStockListingDates}
            appliedRange={intAppliedRange}
            autoFetchedCodes={autoFetchedCodes}
            stockFetchStatus={stockFetchStatus}
            handleAddCompStock={handleAddCompStock}
            handleToggleComp={handleToggleComp}
            handleCompStockBlur={handleCompStockBlur}
            handleFetchCompHistory={handleFetchCompHistory}
            handleForceRefetchComp={handleForceRefetchComp}
            handleRemoveCompStock={handleRemoveCompStock}
            customLinks={customLinks}
            setCustomLinks={setCustomLinks}
            isLinkSettingsOpen={isLinkSettingsOpen}
            setIsLinkSettingsOpen={setIsLinkSettingsOpen}
          />
        )}

        </div>
        </div>
      </div>


      {/* 휴대폰 화면 — PC 본문 위에 덮는다(z=MOBILE_Z). 같은 App 상태·핸들러만 쓴다(통합 대시보드 ↔ 활성 계좌).
          ErrorBoundary label = 섹션 격리: 휴대폰 화면 오류가 앱 전체 오류 화면이 되지 않게(그때는 아래 PC 화면이 보인다). */}
      {mobile.active && (
        <ErrorBoundary label="휴대폰 화면">
          <MobileView
            theme={resolveMobileTheme(mobile.themePref, mobile.sysDark)}
            themePref={mobile.themePref}
            onThemePref={mobile.setThemePref}
            portfolios={portfolios}
            portfolioSummaries={portfolioSummaries}
            intTotals={intTotals}
            intMonthlyHistory={intMonthlyHistory}
            intHoldingsDonutData={intHoldingsDonutData}
            showDashboard={showIntegratedDashboard}
            activePortfolioId={activePortfolioId}
            activeTitle={title}
            activeTotals={totals}
            activeAccountType={activePortfolioAccountType}
            hideAmounts={hideAmounts}
            onToggleHide={toggleHideAmountsMobile}
            onGoHome={goIntegratedDashboard}
            onOpenAccount={switchToPortfolioWithSnapshot}
            onPhotoSync={(pid) => setHoldPhotoPid(pid)}
            onPhotoFiles={(pid, files) => { setHoldPhotoPid(pid); setHoldPhotoFiles(files); }}
            sharedFiles={sharedPhotos}
            onSharedTaken={() => setSharedPhotos(null)}
            onRefresh={refreshMobile}
            isLoading={isLoading}
            onPcView={() => mobile.setPcView(true)}
            onLogout={handleLogout}
            rebalanceData={rebalanceData}
            rebalExtraQty={rebalExtraQty}
            rebalSettings={settings}
            trades={activeTrades}
            onPatchAcct={(pid, fn) => setPortfolios(prev => prev.map(p => (p.id !== pid ? p : fn(p))))}
            onDeleteItem={(pid, id) => (pid === activePortfolioId ? handleDeleteStock(id) : null)}
            intSortedHistory={intSortedHistory}
            intTwrCumByDate={intTwrCumByDate}
            compStocks={compStocks}
            stockHistoryMap={stockHistoryMap}
            marketIndices={marketIndices}
            onAddComp={handleAddCompStockCode}
            onRemoveComp={handleRemoveCompStockCode}
            div={(authUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase() || userFeatures.feature3) ? {
              portfolios: allPortfoliosForDividend, usdkrw: marketIndicators.usdkrw || 1300, holidays: marketHolidays, dividendTaxHistory,
              onActual: updatePortfolioActualDividend, onTaxAmount: updatePortfolioDividendTaxAmount,
              onAfterUsd: updatePortfolioActualAfterTaxUsd, onAfterKrw: updatePortfolioActualAfterTaxKrw,
              onTaxEvents: updateTaxBaseEvents, onTaxEx: updateTaxBaseExPrice,
              onTaxAvg: updateTaxBaseAvgPrice, onTaxAdj: updateTaxBaseAvgAdj,
              onRefresh: updatePortfolioDividendHistory, autoRefresh: !ADMIN_VIEW_EMAIL && !adminViewingAs,
              // 「입금」 분배율의 분모 — 그날의 계좌 평가금액·원금(통합 대시보드 「계좌별 현황」과 같은 함수) · 오늘 = 실시간 값의 날짜
              histDetail: buildHistDetail, histToday: intMonthlyHistory.length > 0 ? intMonthlyHistory[0].date : '',
            } : null}
            acctRet={mobileAcctRet}
            watchOpen={showWatchlist}
            onOpenWatchlist={() => setShowWatchlist(true)}
            onCloseWatchlist={() => setShowWatchlist(false)}
            watchChart={showWatchlist ? watchChart : null}
            onCloseWatchChart={() => setWatchChart(null)}
            watchHoldings={watchHoldings}
            watchTrades={watchTrades}
            // 「투자달력」 — PC 메모 달력(CalendarModal)과 같은 원본·같은 저장 핸들러·같은 계좌별 현황·같은 종가 맵
            cal={{
              open: mobileCalOpen, setOpen: setMobileCalOpen,
              memos: calendarMemos, onUpdateMemos: (next) => { calendarMemosRef.current = next; setCalendarMemos(next); },
              portfolios, activePortfolioId, onUpdateInvestmentNotes: updateInvestmentNotesFor,
              metricsHistory: intMonthlyHistory, todayReturnRate: intTotals.returnRate,
              fxHistory: indicatorHistoryMap?.usdkrw, us10yHistory: indicatorHistoryMap?.us10y,
              liveFx: marketIndicators?.usdkrw, liveUs10y: marketIndicators?.us10y,
              holidays: marketHolidays, buildHistDetail, qtyCloses: calQtyCloses,
              ledgerBooks: ledgerAccess ? ledgerBooks : [],
            }}
          />
        </ErrorBoundary>
      )}
      {mobile.pcView && (
        <button
          type="button"
          onClick={() => mobile.setPcView(false)}
          className="fixed bottom-4 right-4 z-[240] px-4 py-2.5 rounded-full bg-sky-600 hover:bg-sky-500 text-white text-sm font-bold shadow-2xl"
        >휴대폰 화면</button>
      )}
      <HoldingsPhotoSync
        open={!!holdPhotoPid}
        onClose={() => { setHoldPhotoPid(null); setHoldPhotoFiles(null); }}
        initialFiles={holdPhotoFiles}
        onInitialFilesTaken={() => setHoldPhotoFiles(null)}
        accountId={hpPid || ''}
        accountName={(portfolios.find(p => p.id === hpPid)?.name) || ''}
        items={(portfolios.find(p => p.id === hpPid)?.portfolio) || []}
        applyItems={(fn) => { const pid = hpPid; if (pid) setPortfolios(prev => prev.map(p => (p.id !== pid ? p : { ...p, portfolio: fn(p.portfolio ?? []) }))); }}
        isAdmin={(authUser?.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase()}
        viewingAs={!!ADMIN_VIEW_EMAIL}
        keyApi={geminiKeyApi}
        onOpenCalendarGuide
        usd={(portfolios.find(p => p.id === hpPid)?.accountType) === 'overseas'}
        portfolios={portfolios}
        onCodeSet={(id, code) => { const pid = hpPid; if (pid) { inheritSharedCategoryFor(pid, id); handleSingleStockRefreshFor(pid, id, code); } }}
        patchAccount={(fn) => { const pid = hpPid; if (pid) setPortfolios(prev => prev.map(p => (p.id !== pid ? p : fn(p)))); }}
        stockHistoryMap={stockHistoryMap}
        divExYm={((authUser?.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase() || userFeatures.feature3) ? (pf, code, date, year) => divPayExYm(pf, code, date, (pf?.accountType === 'overseas' ? marketHolidays?.us : marketHolidays?.kr) || [], year) : null}
        onDividend={((authUser?.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase() || userFeatures.feature3) ? (pid, code, ym, amt, tax) => { updatePortfolioActualDividend(pid, code, ym, amt); updatePortfolioDividendTaxAmount(pid, code, ym, tax); } : null}
        onTaxEvents={((authUser?.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase() || userFeatures.feature3) ? updateTaxBaseEvents : null}
        onTaxEx={((authUser?.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase() || userFeatures.feature3) ? updateTaxBaseExPrice : null}
        onDividendUsd={((authUser?.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase() || userFeatures.feature3) ? (pid, code, ym, usd, krw, tax) => { updatePortfolioActualAfterTaxUsd(pid, code, ym, usd); updatePortfolioActualAfterTaxKrw(pid, code, ym, krw); updatePortfolioDividendTaxAmount(pid, code, ym, tax); } : null}
        onPickAccount={(pid) => { setHoldPhotoPid(pid); if (pid !== activePortfolioId || showIntegratedDashboard) switchToPortfolioWithSnapshot(pid); }}
      />
      <TradePhotoSync
        open={!!tradePhotoPid}
        onClose={() => setTradePhotoPid(null)}
        account={portfolios.find(p => p.id === tradePhotoPid) || null}
        patchAccount={(fn) => { const pid = tradePhotoPid; if (pid) setPortfolios(prev => prev.map(p => (p.id !== pid ? p : fn(p)))); }}
        isAdmin={(authUser?.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase()}
        viewingAs={!!ADMIN_VIEW_EMAIL || !!adminViewingAs}
        keyApi={geminiKeyApi}
        stockHistoryMap={stockHistoryMap}
      />
      <PasteModal
        isPasteModalOpen={isPasteModalOpen}
        setIsPasteModalOpen={setIsPasteModalOpen}
        portfolio={portfolio}
        setPortfolio={setPortfolio}
        categoryForCode={(code) => sharedCategoryOf(portfolios, { type: 'stock', code })}
      />
      {/* 계산기는 App 최상위 형제라 렌더 예외가 루트 ErrorBoundary까지 올라가면 앱 화면 전체가
          오류 페이지로 대체된다 → label 지정으로 섹션 모드 격리(2차 방어). */}
      <ErrorBoundary label="계산기">
        <KeepAfterOpen open={showCalculator}>
        <Suspense fallback={<WindowLoading />}>
        <FloatingCalculator
          isOpen={showCalculator}
          onClose={() => setShowCalculator(false)}
          fxCurrencies={fxCurrencies}
          fxSlotCount={fxSlotCount}
          onChangeFx={(codes, slots) => {
            setFxCurrencies(normalizeFxCurrencies(codes));
            setFxSlotCount(normalizeFxSlotCount(slots));
          }}
        />
        </Suspense>
        </KeepAfterOpen>
      </ErrorBoundary>
      {/* AI 검색 채팅창 — 계산기와 같은 섹션 격리(렌더 예외가 앱 전체 오류 화면이 되지 않게). key = 로그인 계정(계정이 바뀌면 대화를 새로 불러온다). */}
      <ErrorBoundary label="AI 검색">
        {aiSearchAccess && !aiWinLive && <KeepAfterOpen open={showAiSearch}>
        <Suspense fallback={<WindowLoading />}>
        <AiSearchChat
          key={(authUser?.email || '').toLowerCase()}
          open={showAiSearch}
          onClose={() => setShowAiSearch(false)}
          keyApi={geminiKeyApi}
          storeApi={aiSearchStoreApi}
          isAdmin={(authUser?.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase()}
          viewingAs={!!ADMIN_VIEW_EMAIL || !!adminViewingAs}
          getPortfolios={getSearchPortfolios}
          aiApi={aiKeysApi}
        />
        </Suspense>
        </KeepAfterOpen>}
      </ErrorBoundary>
      {/* 휴대폰 화면에서는 화면 가득(variant page — 끌기·별도 창 단추 없음) + 휴대폰 덮개(MOBILE_Z) 위에. 둘러싼 칸은 늘 같은 div라 바꿔도 창이 새로 마운트되지 않는다. */}
      <div style={mobile.active && showWatchlist ? { position: 'fixed', inset: 0, zIndex: 1050 } : undefined}>
      <WatchlistPopup
        variant={mobile.active ? 'page' : 'popup'}
        compact={mobile.active}
        open={showWatchlist}
        onClose={() => setShowWatchlist(false)}
        groups={watchlistGroups}
        onUpdateGroups={setWatchlistGroups}
        view={watchlistView}
        // 관리자 열람 중에는 사용자 저장값을 바꾸지 않는다 → 미전달이면 팝업 로컬 상태로 동작한다.
        onViewChange={adminViewingAs ? null : setWatchlistView}
        size={watchlistSize}
        // 크기도 같은 규칙 — 관리자 열람 중에는 사용자 저장값을 바꾸지 않는다(팝업 로컬로만 조절).
        onSizeChange={adminViewingAs ? null : setWatchlistSize}
        onOpenWindow={openWatchlistWindow}
        holdings={watchHoldings}
        trades={watchTrades}
        onOpenChart={mobile.active ? setWatchChart : null}
        readOnly={!!adminViewingAs}
        notice={
          adminViewingAs ? '관리자 접속 중이라 읽기 전용입니다.'
            : watchlistWinBlocked ? '팝업이 차단돼 별도 탭을 열지 못했습니다. 주소창의 팝업 허용 후 다시 시도하세요(지금은 앱 안에서 표시 중).' : ''
        }
      />
      </div>
      {/* 종목 계좌 간 이관 — '미리보기 후 적용'(undo 없음). 항목이 사라지면 transferItem이 null이 되어 자동 닫힘 */}
      {transferItem && (
        <StockTransferModal
          item={transferItem}
          sourceName={title}
          currency={activePortfolioAccountType === 'overseas' ? 'USD' : 'KRW'}
          targets={transferTargets}
          getPlan={buildTransferPlan}
          moves={transferMoves}
          onConfirm={handleTransferStock}
          onClose={() => setTransferItemId(null)}
        />
      )}
      {/* 현금(예수금) 계좌 간 이관 — 종목 이관과 같은 '미리보기 후 적용'(undo 없음).
          예수금·원금·원장이 한 번에 움직이므로 이관일 손익이 0이 된다. */}
      {showCashTransfer && (
        <CashTransferModal
          sourceName={title}
          sourceCash={cashTransferSource.cash}
          sourcePrincipal={cashTransferSource.principal}
          recordDate={cashTransferSource.date}
          currency={cashTransferCurrency}
          sourceKrwCash={activePortfolioAccountType === 'overseas' && cashTransferCurrency === 'KRW'}
          targets={cashTransferTargets}
          onConfirm={handleTransferCash}
          onClose={() => setShowCashTransfer(false)}
        />
      )}
      {/* 메모 달력 (비차단·이동 가능 플로팅 창) — App 최상위 형제로 마운트해 탭/뷰 전환에도 언마운트 안 됨.
          ⚠️ ErrorBoundary label 지정 = 섹션 모드 격리. 없으면 렌더 예외 하나가 루트 경계까지 올라가
             앱 화면 전체가 오류 페이지로 대체된다(계산기·자금 흐름도와 동일한 2차 방어). */}
      <ErrorBoundary label="메모 달력">
      <KeepAfterOpen open={showCalendarModal}>
      <Suspense fallback={<WindowLoading />}>
      <CalendarModal
        open={showCalendarModal}
        onClose={() => setShowCalendarModal(false)}
        memos={calendarMemos}
        // ⚠️ 미러 ref도 함께 갱신 — calendarMemosRef는 effect로 따라가므로 한 tick 뒤처질 수 있고,
        // 그 사이 목표비중 커밋이 옛 값 기준으로 통째 교체하면 방금 저장한 메모가 지워질 수 있다.
        onUpdateMemos={(next) => { calendarMemosRef.current = next; setCalendarMemos(next); }}
        holidays={marketHolidays}
        notify={notify}
        confirm={confirm}
        // 투자기록(investmentNotes)·종목 수량 변경(holdingSnapshots diff) 라이브 파생 소스.
        // ⚠️ calendarMemos에 복사하지 않는다 — 복사하면 리밸런싱 패널 메모장·자산검증과 갈라진다.
        portfolios={portfolios}
        activePortfolioId={activePortfolioId}
        onUpdateInvestmentNotes={updateInvestmentNotesFor}
        metricsHistory={intMonthlyHistory}
        todayReturnRate={intTotals.returnRate}
        fxHistory={indicatorHistoryMap?.usdkrw}
        us10yHistory={indicatorHistoryMap?.us10y}
        liveFx={marketIndicators?.usdkrw}
        liveUs10y={marketIndicators?.us10y}
        onOpenWindow={openCalendarWindow}
        headerNotice={calWinBlocked ? '팝업이 차단돼 별도 창을 열지 못했습니다. 주소창의 팝업 허용 후 다시 시도하세요.' : null}
        // 날짜 칸 자산 스냅샷 클릭 → 계좌별 현황. 인앱은 **동기 재조회**라 브릿지 prop이 필요 없다.
        buildHistDetail={buildHistDetail}
        hideAmounts={hideAmounts}
        // 💰 가계부 BUDGET 칩 — 라이브 파생(calendarMemos에 복사하지 않는다).
        // ⚠️ 권한이 없으면 빈 배열을 넘겨 칩 자체가 렌더되지 않게 한다.
        ledgerBooks={ledgerAccess ? ledgerBooks : []}
        onOpenLedger={ledgerAccess ? openLedgerWindow : null}
        qtyCloses={calQtyCloses}
      />
      </Suspense>
      </KeepAfterOpen>
      </ErrorBoundary>
      {/* 자금 흐름도 — App 최상위 형제(계좌 탭/뷰 전환에도 언마운트 안 됨).
          ⚠️ ErrorBoundary label 지정 = 섹션 모드 격리. 없으면 좌표 NaN 하나가 루트 경계까지
             올라가 앱 화면 전체가 오류 페이지로 대체된다(FloatingCalculator와 동일 2차 방어).
          ⚠️ flowAccess가 false면 **마운트 자체를 하지 않는다** — prop만 넘기고 내부에서 숨기면
             OFF 사용자가 파생 memo 구독 비용을 그대로 치른다. */}
      {flowAccess && (
        <ErrorBoundary label="자금 흐름도">
          <KeepAfterOpen open={showFlowBoard}>
          <Suspense fallback={<WindowLoading />}>
          <FlowBoard
            open={showFlowBoard}
            onClose={() => setShowFlowBoard(false)}
            maps={flowMaps}
            // ⚠️ functional updater 계약(WatchlistPopup 선례) — 통째 교체로 되돌리면 같은 tick에
            //    발생한 두 커밋(드래그 pointerup + 인스펙터 blur) 중 하나가 조용히 사라진다.
            onUpdateMaps={setFlowMaps}
            flushRef={flowFlushRef}
            portfolios={portfolios}
            portfolioSummaries={portfolioSummaries}
            hideAmounts={hideAmounts}
            confirm={confirm}
            // 관리자 impersonation 중에는 읽기 전용 — 목표비중과 달리 흐름도는 undo도 없고
            // 백업 복원으로도 되돌릴 수 없는 sticky 데이터라, 무통지 편집을 허용하지 않는다.
            readOnly={!!adminViewingAs}
            headerNotice={flowWinBlocked ? '팝업이 차단돼 별도 창을 열지 못했습니다. 주소창의 팝업 허용 후 다시 시도하세요(지금은 앱 안에서 표시 중).' : null}
          />
          </Suspense>
          </KeepAfterOpen>
        </ErrorBoundary>
      )}
      {/* 백테스트 — 기본은 별도 브라우저 창이고, 이 인앱 렌더는 **팝업 차단 시 폴백**이다.
          ⚠️ 게이팅 밖에 두지 말 것: 접근 권한이 없는 사용자가 파생 memo 구독 비용을 그대로 치른다.
          ⚠️ ErrorBoundary label 지정 필수 — App 최상위 형제라 렌더 예외가 루트까지 올라가면
             앱 화면 전체가 오류 페이지로 대체된다(FloatingCalculator·FlowBoard와 동일 2차 방어). */}
      {backtestAccess && showBacktestPage && (
        <ErrorBoundary label="백테스트">
          <Suspense fallback={<ScreenLoading />}>
          <BacktestPage
            open
            variant="overlay"
            onClose={() => setShowBacktestPage(false)}
            scenarios={backtestScenarios}
            onUpdateScenarios={setBacktestScenarios}
            flushRef={backtestFlushRef}
            catalog={btCatalog}
            prices={btPrices}
            dividends={btDividends}
            holidays={btHolidays}
            fetchingCodes={btFetching}
            onFetchCode={handleBacktestFetch}
            onOpenWindow={openBacktestWindow}
            // 관리자 impersonation 중에는 읽기 전용 — 흐름도와 같은 근거(undo 없음 + sticky 데이터).
            readOnly={!!adminViewingAs}
            notice={btWinBlocked ? '팝업이 차단돼 별도 탭을 열지 못했습니다. 주소창의 팝업 허용 후 다시 시도하세요(지금은 앱 안에서 표시 중).' : ''}
          />
          </Suspense>
        </ErrorBoundary>
      )}
      {/* 가계부 — 기본은 별도 브라우저 창이고, 이 인앱 렌더는 **팝업 차단 시 폴백**이다.
          ⚠️ 게이팅 밖에 두지 말 것: 접근 권한이 없는 사용자가 파생 memo 구독 비용을 그대로 치른다.
          ⚠️ ErrorBoundary label 지정 필수 — App 최상위 형제라 렌더 예외가 루트까지 올라가면
             앱 화면 전체가 오류 페이지로 대체된다(FlowBoard·BacktestPage와 동일 2차 방어). */}
      {ledgerAccess && showLedgerPage && (
        <ErrorBoundary label="가계부">
          <Suspense fallback={<ScreenLoading />}>
          <LedgerPage
            open
            variant="overlay"
            onClose={() => setShowLedgerPage(false)}
            books={ledgerBooks}
            onUpdateBooks={setLedgerBooks}
            snapshots={ledgerSnapshots}
            onUpdateSnapshots={setLedgerSnapshots}
            flushRef={ledgerFlushRef}
            onOpenWindow={openLedgerWindow}
            hideAmounts={hideAmounts}
            today={getTodayKST()}
            // ⚠️ 관리자 impersonation(undo 없음 + sticky라 무통지 편집 금지)에 더해,
            //    **Drive 로드가 끝나기 전/실패했을 때도 반드시 읽기 전용**이어야 한다.
            //    로드 전에 사용자가 한 글자라도 치면 dirty가 서고, 그러면 뒤늦게 도착한 진짜
            //    장부가 채택되지 못한 채 2.5초 뒤 그 입력이 Drive를 덮는다(2026-08-29 실측 유실).
            //    `setLocal`·시드 효과 둘 다 `if (readOnly) return`이라 이 한 줄이 그 경로를 닫는다.
            readOnly={!!adminViewingAs || ledgerDataState !== 'ready'}
            notice={
              ledgerDataState === 'loading' ? '가계부를 불러오는 중입니다… 로드가 끝날 때까지 편집이 잠깁니다(빈 장부가 기존 기록을 덮는 것을 막습니다).'
                : ledgerDataState === 'error' ? '가계부를 불러오지 못했습니다. 기존 기록을 덮어쓰지 않도록 편집을 잠갔습니다 — 새로고침 후 다시 시도하세요.'
                  : ledgerWinBlocked ? '팝업이 차단돼 별도 탭을 열지 못했습니다. 주소창의 팝업 허용 후 다시 시도하세요(지금은 앱 안에서 표시 중).' : ''
            }
          />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  );
}
