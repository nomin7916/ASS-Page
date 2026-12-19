// @ts-nocheck
// 휴대폰 화면(화면 폭과 상관없이 기본 — 2026-11-28 · 넓은 화면은 가운데 한 줄) — 미래에셋 MY자산 구조를 참고한 시안(사용자 확정 2026-11-27).
// ⚠️ PC 화면(App 본문)은 그대로 마운트된 채 이 덮개(z=MOBILE_Z) 아래에 있다 — 저장·시세·기록 효과가 PC와 똑같이 돈다.
//    여기서는 같은 App 상태(통합 대시보드 ↔ 활성 계좌)와 같은 핸들러만 부른다. 숫자 계산 금지(src/mobileView.ts 머리말).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronDown, ChevronUp, Camera, MoreHorizontal, Eye, EyeOff, Info, Check, RefreshCw, Monitor, LogOut, CandlestickChart } from 'lucide-react';
import { PASTE_PHOTO_ACCEPT } from '../taxCalcPaste';
import { platformOf } from '../brokerApps';
import {
  MOBILE_THEMES, MOBILE_THEME_OPTIONS, MOBILE_HTML_CLASS, MOBILE_Z, MOBILE_COL_MAX, MASK,
  badgeOf, fmtWon, fmtSigned, fmtPct, fmtUsd, fmtQty, toneOf,
  mobileAccountList, mobileHoldingRows, holdingAccountNames, holdingQuotes, mobileMergedHoldings, todayOf, shortDate,
  mobileRebalRows, rebalModeLabel, swipeDeletable, swipeSettle, SWIPE_DEL_W,
} from '../mobileView';
import { rebalCashSummary } from '../rebalPreview';
import { cleanNum } from '../utils';
import { detectMarket } from '../watchlistQuote';
import { holdingsFor, holdingAvg, tradeMarksFor } from '../watchlistChart';
import MobileStockChart from './MobileStockChart';
import MobileReturnChart from './MobileReturnChart';
import MobileDividend from './MobileDividend';
import MobileAcctTrades from './MobileAcctTrades';
import MobileCalendar from './MobileCalendar';
import { ACCT_TRADE_SKIP } from '../mobileTrades';
import ErrorBoundary from './ErrorBoundary';

const FONT = "-apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Noto Sans KR', 'Malgun Gothic', sans-serif";
// 종목명 칸은 미래에셋처럼 약 38% — 나머지 세 칸은 숫자 길이에 맞춰(평가금액 9자리까지 한 줄)
const GRID = 'clamp(116px, 37vw, 156px) minmax(0, 1.05fr) minmax(0, 1.1fr) minmax(0, 0.85fr)';
const NUM_FS = 'clamp(12px, 3.4vw, 14px)';
// 리밸런싱 표 — 종목명·코드 | 현재·예상 수량 | 매수·매도 수량 | 예상 투자금
const REBAL_GRID = 'clamp(108px, 32vw, 132px) minmax(0, 0.95fr) minmax(0, 0.8fr) minmax(0, 1.25fr)';
const RESET = { border: 0, padding: 0, margin: 0, background: 'transparent', font: 'inherit', color: 'inherit', cursor: 'pointer', WebkitTapHighlightColor: 'transparent', textAlign: 'inherit' };
const ICON_BTN = { ...RESET, flex: 'none', width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' };
const ELLIPSIS = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };
// 계좌 화면 둥근 단추(수익률 · 분배금 · 매매내역 · 관심종목) — 넷이어도 좁은 휴대폰에서 한 줄(칸이 줄어든다)
const ACCT_BTN = (C) => ({ ...RESET, flex: '0 1 88px', minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 9, color: C.text, textAlign: 'center' });
// 관심종목에서 연 종목 차트(시안 A) — 관심종목 칸(App, z 1050) 위에 body로 띄운다
const WATCH_CHART_Z = 1060;
// 대시보드 둥근 단추(투자수익 · 분배금 · 관심종목 · 투자달력) — 넷이어도 좁은 휴대폰에서 한 줄(칸이 줄어든다)
const DASH_BTN = (C) => ({ ...RESET, flex: '0 1 88px', minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 9, color: C.text, textAlign: 'center' });
const ACCT_ICON = (C) => ({ width: 60, height: 60, borderRadius: 18, background: C.pill, border: `1px solid ${C.line2}`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' });

// 계좌 「수익률」(사용자 요청 2026-12-15) — 행은 App이 PC 계좌 차트와 같은 함수(buildAcctChart)로 만든다(get). 화면을 열 때 한 번만 부른다(무겁다).
function AcctReturnChart({ get, title, ...rest }) {
  const data = useMemo(() => get(), [get]);
  const acct = useMemo(() => ({ ...data, title }), [data, title]);
  return <MobileReturnChart {...rest} acct={acct} />;
}

function ContrastIcon({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none" />
    </svg>
  );
}

function Badge({ type, size = 46, fontSize = 12.5 }) {
  const b = badgeOf(type);
  return (
    <span style={{ width: size, height: size, flex: 'none', borderRadius: Math.round(size / 4.2), background: b.bg, color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', fontSize, fontWeight: 700, lineHeight: 1.15, whiteSpace: 'pre-line', letterSpacing: '-0.4px' }}>{b.badge}</span>
  );
}

export default function MobileView({
  theme, themePref, onThemePref,
  portfolios, portfolioSummaries, intTotals, intMonthlyHistory, intHoldingsDonutData,
  showDashboard, activePortfolioId, activeTitle, activeTotals, activeAccountType,
  hideAmounts, onToggleHide, onGoHome, onOpenAccount, onPhotoSync, onPhotoFiles, sharedFiles, onSharedTaken,
  onRefresh, isLoading, onPcView, onLogout,
  rebalanceData, rebalExtraQty, rebalSettings, trades, onPatchAcct, onDeleteItem = null,
  intSortedHistory, intTwrCumByDate, compStocks, onAddComp = null, onRemoveComp = null, stockHistoryMap, marketIndices,
  div, acctRet, watchOpen = false, onOpenWatchlist, onCloseWatchlist,
  watchChart = null, onCloseWatchChart, watchHoldings = null, watchTrades = null, cal = null,
}) {
  const C = MOBILE_THEMES[theme] || MOBILE_THEMES.black;
  const [sheet, setSheet] = useState('');
  const [tab, setTab] = useState('accounts');
  const [more, setMore] = useState(false);
  const [openRow, setOpenRow] = useState('');
  // 수량 0인 종목 줄 밀어서 지우기(사용자 요청 2026-12-17 — src/mobileView.ts swipeDeletable): 열린 줄 id · 끄는 중의 거리
  const [swOpen, setSwOpen] = useState('');
  const [swDrag, setSwDrag] = useState(null);   // { id, dx }
  const swRef = useRef(null);   // { id, x0, y0, dir: ''|'h'|'v', dx, pid }
  const swClickBlock = useRef(0);
  const swDown = (e, r) => {
    if (!onDeleteItem || !swipeDeletable(r) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    swRef.current = { id: r.id, x0: e.clientX, y0: e.clientY, dir: '', dx: 0, pid: e.pointerId };
  };
  const swMove = (e) => {
    const g = swRef.current;
    if (!g || g.pid !== e.pointerId) return;
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    if (!g.dir) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      g.dir = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
      if (g.dir === 'h') { try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {} }
    }
    if (g.dir !== 'h') return;
    g.dx = dx;
    setSwDrag({ id: g.id, dx });
  };
  const swUp = (e) => {
    const g = swRef.current;
    if (!g || g.pid !== e.pointerId) return;
    swRef.current = null;
    if (g.dir !== 'h') return;
    swClickBlock.current = Date.now();
    setSwDrag(null);
    setSwOpen(swipeSettle(g.dx, swOpen === g.id) ? g.id : '');
  };
  const swDelete = async (r) => {
    setSwOpen('');
    if (activePortfolioId) await onDeleteItem?.(activePortfolioId, r.id);
  };
  const [chartId, setChartId] = useState('');   // 종목 차트 화면(잔고 줄 id) — MobileStockChart
  const [retOpen, setRetOpen] = useState(false);   // 대시보드 「투자수익」 화면 — MobileReturnChart
  const [divOpen, setDivOpen] = useState(false);   // 대시보드 「분배금」 화면 — MobileDividend(관리자·feature3만 — App이 div를 넘길 때만)
  const [rebal, setRebal] = useState(false);
  const [acctView, setAcctView] = useState('');   // 계좌 화면 「분배금」('div' — MobileDividend only) · 「매매내역」('trade' — MobileAcctTrades) · 「수익률」('ret' — MobileReturnChart acct) — 사용자 요청 2026-12-15
  const scrollRef = useRef(null);
  const metaOrigRef = useRef(null);

  // 문서 바탕·스크롤 잠금 — 덮개 아래 PC 화면이 따라 스크롤되지 않게(규칙 index.css html.mobile-view).
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add(MOBILE_HTML_CLASS);
    return () => {
      root.classList.remove(MOBILE_HTML_CLASS);
      root.style.removeProperty('--mv-bg');
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta && metaOrigRef.current != null) meta.setAttribute('content', metaOrigRef.current);
    };
  }, []);
  useEffect(() => {
    document.documentElement.style.setProperty('--mv-bg', C.bg);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      if (metaOrigRef.current == null) metaOrigRef.current = meta.getAttribute('content') || '';
      meta.setAttribute('content', C.bg);
    }
  }, [C.bg]);

  // 휴대폰 뒤로 가기 = 계좌 화면 → 대시보드(사이트를 떠나지 않게). 계좌 화면에 들어갈 때 기록 한 칸을 쌓는다.
  const goHomeRef = useRef(onGoHome);
  goHomeRef.current = onGoHome;
  const detailRef = useRef(!showDashboard);
  detailRef.current = !showDashboard;
  const pushedRef = useRef(false);
  const ignorePopRef = useRef(false);
  const calPushedRef = useRef(false);     // 「투자달력」 화면이 쌓은 기록 한 칸 — 뒤로 가기 = 기록 창 → 달력 → 대시보드
  const calBackRef = useRef(null);
  const calSetRef = useRef(null);
  calSetRef.current = cal ? cal.setOpen : null;
  const chartPushedRef = useRef(false);   // 종목 차트 화면이 쌓은 기록 한 칸 — 뒤로 가기 = 차트 → 잔고
  const chartBackRef = useRef(null);      // 종목 차트 안의 「매매 내역」 창 — 뒤로 가기 = 창 먼저 닫기
  const retPushedRef = useRef(false);     // 「투자수익」 화면이 쌓은 기록 한 칸 — 뒤로 가기 = 투자수익 → 대시보드
  const divPushedRef = useRef(false);     // 「분배금」 화면이 쌓은 기록 한 칸 — 뒤로 가기 = 창 → 계산기 → 분배금 → 대시보드
  const divBackRef = useRef(null);
  const acctPushedRef = useRef(false);    // 계좌 화면 「분배금」·「매매내역」이 쌓은 기록 한 칸 — 뒤로 가기 = 창 → 그 화면 → 계좌 화면
  const acctBackRef = useRef(null);
  const watchPushedRef = useRef(false);   // 관심종목(App WatchlistPopup — 휴대폰은 화면 가득)이 쌓은 기록 한 칸 — 뒤로 가기 = 관심종목 닫기
  const closeWatchRef = useRef(null);
  closeWatchRef.current = onCloseWatchlist;
  const wchPushedRef = useRef(false);     // 관심종목에서 연 종목 차트(시안 A)가 쌓은 기록 한 칸 — 뒤로 가기 = 창 → 차트 → 관심종목
  const wchBackRef = useRef(null);
  const closeWchRef = useRef(null);
  closeWchRef.current = onCloseWatchChart;
  useEffect(() => {
    const onPop = () => {
      if (ignorePopRef.current) { ignorePopRef.current = false; return; }
      if (wchPushedRef.current) {
        if (wchBackRef.current?.()) {
          try { window.history.pushState(window.history.state, ''); } catch { wchPushedRef.current = false; }
          return;
        }
        wchPushedRef.current = false; closeWchRef.current?.(); return;
      }
      if (watchPushedRef.current) { watchPushedRef.current = false; closeWatchRef.current?.(); return; }
      if (chartPushedRef.current) {
        if (chartBackRef.current?.()) {
          try { window.history.pushState(window.history.state, ''); } catch { chartPushedRef.current = false; }
          return;
        }
        chartPushedRef.current = false; setChartId(''); return;
      }
      if (acctPushedRef.current) {
        if (acctBackRef.current?.()) {
          try { window.history.pushState(window.history.state, ''); } catch { acctPushedRef.current = false; }
          return;
        }
        acctPushedRef.current = false; setAcctView(''); return;
      }
      if (retPushedRef.current) { retPushedRef.current = false; setRetOpen(false); return; }
      if (divPushedRef.current) {
        if (divBackRef.current?.()) {
          try { window.history.pushState(window.history.state, ''); } catch { divPushedRef.current = false; }
          return;
        }
        divPushedRef.current = false; setDivOpen(false); return;
      }
      if (calPushedRef.current) {
        if (calBackRef.current?.()) {
          try { window.history.pushState(window.history.state, ''); } catch { calPushedRef.current = false; }
          return;
        }
        calPushedRef.current = false; calSetRef.current?.(false); return;
      }
      if (!pushedRef.current) return;
      pushedRef.current = false;
      setSheet('');
      if (detailRef.current) goHomeRef.current?.(true);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => {
    if (!showDashboard && !pushedRef.current) {
      try { window.history.pushState(window.history.state, ''); pushedRef.current = true; } catch { /* 기록을 못 쌓는 창 — 뒤로 가기만 안 됨 */ }
    } else if (showDashboard && pushedRef.current) {
      pushedRef.current = false;
      ignorePopRef.current = true;
      try { window.history.back(); } catch { ignorePopRef.current = false; }
    }
  }, [showDashboard]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    setOpenRow('');
  }, [showDashboard, activePortfolioId, rebal]);

  const toneColor = (n) => { const t = toneOf(n); return t === 'up' ? C.up : t === 'down' ? C.down : C.text; };
  // 잔고 줄을 펼친 칸의 「차트」 → 종목 차트 화면(사용자 영상 2026-12-03 — M-STOCK 잔고 → 종목 → 차트). 주식 행만 · 금현물·코인 계좌 제외 · 해외 = us · 국내 코드만 kr.
  const openChart = (id) => {
    setChartId(id);
    if (!chartPushedRef.current) {
      try { window.history.pushState(window.history.state, ''); chartPushedRef.current = true; } catch { /* 기록을 못 쌓는 창 — 뒤로 가기만 안 됨 */ }
    }
  };
  const closeChart = () => {
    setChartId('');
    if (chartPushedRef.current) {
      chartPushedRef.current = false;
      ignorePopRef.current = true;
      try { window.history.back(); } catch { ignorePopRef.current = false; }
    }
  };
  // 대시보드 「투자수익」 → PC 통합 수익률 차트 + 평가액 추이 표(사용자 요청 2026-12-03 — 미래에셋 MY자산 「투자수익」)
  const openReturns = () => {
    setRetOpen(true);
    if (!retPushedRef.current) {
      try { window.history.pushState(window.history.state, ''); retPushedRef.current = true; } catch { /* 기록을 못 쌓는 창 — 뒤로 가기만 안 됨 */ }
    }
  };
  const closeReturns = () => {
    setRetOpen(false);
    if (retPushedRef.current) {
      retPushedRef.current = false;
      ignorePopRef.current = true;
      try { window.history.back(); } catch { ignorePopRef.current = false; }
    }
  };
  // 대시보드 「투자달력」(사용자 확정 2026-12-17 시안) → PC 메모 달력과 같은 기록(MobileCalendar) · 열림 상태는 App(mobileCalOpen — 수량변경 종가 맵을 그때만 만든다)
  const openCal = () => {
    cal?.setOpen(true);
    if (!calPushedRef.current) {
      try { window.history.pushState(window.history.state, ''); calPushedRef.current = true; } catch { /* 기록을 못 쌓는 창 — 뒤로 가기만 안 됨 */ }
    }
  };
  const closeCal = () => {
    cal?.setOpen(false);
    if (calPushedRef.current) {
      calPushedRef.current = false;
      ignorePopRef.current = true;
      try { window.history.back(); } catch { ignorePopRef.current = false; }
    }
  };
  useEffect(() => { if (!showDashboard && cal?.open) { cal.setOpen(false); calPushedRef.current = false; } }, [showDashboard]);
  // 대시보드 「분배금」 → 예상 · 입금 · 과표(사용자 요청 2026-12-04 · 시안 A) — PC 분배금 현황과 같은 함수·같은 저장
  const openDividend = () => {
    setDivOpen(true);
    if (!divPushedRef.current) {
      try { window.history.pushState(window.history.state, ''); divPushedRef.current = true; } catch { /* 기록을 못 쌓는 창 — 뒤로 가기만 안 됨 */ }
    }
  };
  const closeDividend = () => {
    setDivOpen(false);
    if (divPushedRef.current) {
      divPushedRef.current = false;
      ignorePopRef.current = true;
      try { window.history.back(); } catch { ignorePopRef.current = false; }
    }
  };
  // 계좌 화면 「분배금」(그 계좌만 — MobileDividend only) · 「매매내역」(그 계좌 모든 종목 — MobileAcctTrades) — 사용자 요청 2026-12-15
  const openAcctView = (k) => {
    acctBackRef.current = null;   // 앞 화면(분배금 등)이 남긴 뒤로 가기 함수가 다음 화면에 남지 않게 — 화면이 열리며 다시 단다
    setAcctView(k);
    if (!acctPushedRef.current) {
      try { window.history.pushState(window.history.state, ''); acctPushedRef.current = true; } catch { /* 기록을 못 쌓는 창 — 뒤로 가기만 안 됨 */ }
    }
  };
  const closeAcctView = () => {
    setAcctView('');
    if (acctPushedRef.current) {
      acctPushedRef.current = false;
      ignorePopRef.current = true;
      try { window.history.back(); } catch { ignorePopRef.current = false; }
    }
  };
  useEffect(() => { if (showDashboard && acctView) { setAcctView(''); acctPushedRef.current = false; } }, [showDashboard]);
  // 관심종목(사용자 요청 2026-12-15 — 계좌 화면 단추) — 창은 App의 WatchlistPopup 하나(PC와 같은 그룹·저장) · 휴대폰에서는 화면 가득(App이 variant page).
  //    뒤로 가기 = 관심종목 닫기(기록 한 칸) · 창의 ✕로 닫아도 그 칸을 거둔다.
  const openWatch = () => {
    onOpenWatchlist?.();
    if (!watchPushedRef.current) {
      try { window.history.pushState(window.history.state, ''); watchPushedRef.current = true; } catch { /* 기록을 못 쌓는 창 — 뒤로 가기만 안 됨 */ }
    }
  };
  // 관심종목 → 종목 차트(시안 A — 사용자 확정 2026-12-16): 차트를 열면 기록 한 칸 · 닫으면(‹·창 닫힘) 그 칸을 거둔다.
  //    관심종목과 차트가 한꺼번에 닫히면 두 칸을 한 번에(go(-2) = popstate 한 번 — 따로 두 번 돌리면 두 번째가 계좌 화면까지 되돌린다).
  const wchOn = !!(watchOpen && watchChart);
  useEffect(() => {
    let n = 0;
    if (!wchOn && wchPushedRef.current) { wchPushedRef.current = false; n++; }
    if (!watchOpen && watchPushedRef.current) { watchPushedRef.current = false; n++; }
    if (n) {
      ignorePopRef.current = true;
      try { window.history.go(-n); } catch { ignorePopRef.current = false; }
    } else if (wchOn && !wchPushedRef.current) {
      try { window.history.pushState(window.history.state, ''); wchPushedRef.current = true; } catch { /* 기록을 못 쌓는 창 — 뒤로 가기만 안 됨 */ }
    }
  }, [watchOpen, wchOn]);
  // 관심종목 차트의 「내 보유」·평균단가·매매 = PC 관심종목과 같은 watchHoldings·watchTrades(모든 계좌 — buildHoldings·buildTradeMarks) ·
  //   매매 내역(과표 계산기 행)은 계좌가 하나일 때만(여럿이면 섞이지 않게 noTrade)
  const wch = wchOn ? watchChart : null;
  const wchHold = useMemo(() => (wch ? holdingsFor(watchHoldings, wch.code, wch.market) : []), [wch, watchHoldings]);
  const wchAccts = useMemo(() => {
    if (!wch) return [];
    const set = new Set(wchHold.map((h) => h.acct));
    for (const m of tradeMarksFor(watchTrades, wch.code, wch.market)) set.add(m.acct);
    return [...set];
  }, [wch, wchHold, watchTrades]);
  const wchAcct = useMemo(() => {
    if (wchAccts.length !== 1) return null;
    return (portfolios || []).find((p) => p && !p.deletedAt && (typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 40) : '계좌') === wchAccts[0]) || null;
  }, [wchAccts, portfolios]);
  const chartMarketOf = (r) => {
    if (!r || r.kind !== 'stock' || !r.code || activeAccountType === 'gold' || activeAccountType === 'crypto') return '';
    if (r.usd) return 'us';
    return detectMarket(r.code) === 'kr' ? 'kr' : '';
  };
  // 대시보드 보유종목 줄의 시장 — 주식 행(holdingQuotes)만 · 해외 계좌 = us · 국내 코드만 kr
  const holdMarketOf = (h) => {
    if (!h || !h.stock || !h.code) return '';
    if (h.usd) return 'us';
    return detectMarket(h.code) === 'kr' ? 'kr' : '';
  };
  const W = (n) => (hideAmounts ? MASK : fmtWon(n));
  const S = (n) => (hideAmounts ? MASK : fmtSigned(n));
  const Q = (n) => (hideAmounts ? '••••' : fmtQty(n));

  const totalEval = intTotals?.totalEval || 0;
  const accounts = useMemo(() => mobileAccountList(portfolios, portfolioSummaries, totalEval), [portfolios, portfolioSummaries, totalEval]);
  const openable = accounts.filter(a => a.canOpen);
  const photoAccounts = openable.filter(a => a.type !== 'gold');

  // 안드로이드 「공유」로 받은 캡처(src/shareTarget.ts) — 넘겨받아(App은 비움) 계좌가 하나면 바로, 여럿이면 계좌를 묻지 않고 사진 맞추기 창('*')이
  // 사진 속 계좌번호로 정한다(사용자 확정 2026-12-08 — 판별하기 어려우면 창이 알리고 고르게). 사진은 메모리에만.
  useEffect(() => {
    if (!sharedFiles || !sharedFiles.length) return;
    const files = sharedFiles;
    if (onSharedTaken) onSharedTaken();
    if (!photoAccounts.length || !onPhotoFiles) return;
    if (photoAccounts.length === 1) { const id = photoAccounts[0].id; onOpenAccount(id); onPhotoFiles(id, files); return; }
    setSheet('');
    onPhotoFiles('*', files);
  }, [sharedFiles]);
  const today = todayOf(intMonthlyHistory && intMonthlyHistory[0]);
  const merged = useMemo(() => (tab === 'holdings' && showDashboard
    ? mobileMergedHoldings(intHoldingsDonutData, holdingAccountNames(portfolios, activePortfolioId, activeTitle), holdingQuotes(portfolios, activePortfolioId, activeTotals?.calcPortfolio))
    : []), [tab, showDashboard, intHoldingsDonutData, portfolios, activePortfolioId, activeTitle, activeTotals]);
  const detail = useMemo(() => (showDashboard ? null : mobileHoldingRows(activeTotals?.calcPortfolio, activeAccountType)), [showDashboard, activeTotals, activeAccountType]);
  // 예수금 글 — 해외 계좌(달러 기준 투자)는 달러 예수금을 달러 그대로 · 원화 예수금은 있을 때만 따로(사용자 확정 2026-12-04:
  //   「둘 다 원화 환산으로 하지 않고 구분해서 — 계좌에서 표시되는 대로」 · 원화로 바꿔 더한 합계는 나중에 고를 일). 그 밖의 계좌는 원화 한 줄.
  const depLines = !detail ? [] : activeAccountType === 'overseas'
    ? [['달러 예수금', '달러', hideAmounts ? MASK : fmtUsd(detail.depositUsd)], ...(detail.depositKrw ? [['원화 예수금', '원화', `${W(detail.depositKrw)}원`]] : [])]
    : [['예수금', '원화', W(detail.depositEval)]];
  // 차트 화면의 종목 = 지금 잔고 줄(시세가 바뀌면 현재가·등락률도 따라감) · 줄이 없어지면 닫힘.
  const chartRow = chartId && !showDashboard ? ((detail?.rows || []).find(r => r.id === chartId && chartMarketOf(r)) || null) : null;
  // 대시보드 「보유종목」 줄의 「차트」(사용자 요청 2026-12-19) — chartId 'h:<이름>' · 내 보유·평균단가·매매 = 관심종목 차트와 같은 모든 계좌 값(watchHoldings·watchTrades)
  const dashChart = chartId && showDashboard ? (merged.find(h => `h:${h.name}` === chartId && holdMarketOf(h)) || null) : null;
  const dashMarket = dashChart ? holdMarketOf(dashChart) : '';
  const dashHold = useMemo(() => (dashChart ? holdingsFor(watchHoldings, dashChart.code, dashMarket) : []), [dashChart, dashMarket, watchHoldings]);
  const dashAccts = useMemo(() => {
    if (!dashChart) return [];
    const set = new Set(dashHold.map((h) => h.acct));
    for (const m of tradeMarksFor(watchTrades, dashChart.code, dashMarket)) set.add(m.acct);
    return [...set];
  }, [dashChart, dashMarket, dashHold, watchTrades]);
  const dashAcct = useMemo(() => {
    if (dashAccts.length !== 1) return null;
    return (portfolios || []).find((p) => p && !p.deletedAt && (typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 40) : '계좌') === dashAccts[0]) || null;
  }, [dashAccts, portfolios]);
  useEffect(() => { if (chartId && !chartRow && !dashChart) closeChart(); }, [chartId, chartRow, dashChart]);
  const chartAcct = chartRow ? ((portfolios || []).find((p) => p && p.id === activePortfolioId) || null) : null;   // 매매 내역 = 이 계좌 과표 계산기
  const activeSummary = (portfolioSummaries || []).find(s => s.id === activePortfolioId) || null;
  const activeEval = activeSummary ? activeSummary.currentEval : (activeTotals?.totalEval || 0);
  const activePrincipal = activeSummary ? activeSummary.principal : 0;
  const activeProfit = activeEval - activePrincipal;
  const activeRate = activeSummary ? activeSummary.returnRate : 0;
  const activeBadge = badgeOf(activeAccountType);
  const showCamera = showDashboard ? photoAccounts.length > 0 : activeAccountType !== 'gold';

  // 리밸런싱 표 — PC 리밸런싱 표와 같은 값(rebalanceData·추가 수량·rebalCashSummary). 금현물은 PC처럼 없음.
  const canRebal = !showDashboard && activeAccountType !== 'gold';
  // 계좌 화면 단추 — 분배금 = PC 분배금 현황과 같은 조건(관리자·feature3 = App이 div를 넘김 · 금현물 제외) · 매매내역 = 깃발 기록을 만드는 계좌(ACCT_TRADE_SKIP 밖)
  const canAcctDiv = !showDashboard && !!div && activeAccountType !== 'gold';
  const canAcctTrade = !showDashboard && !ACCT_TRADE_SKIP.includes(activeAccountType);
  const canAcctRet = !showDashboard && typeof acctRet === 'function';           // 계좌 「수익률」 = PC 계좌 차트(모든 계좌 — PC도 계좌마다 차트를 그린다)
  const canAcctWatch = !showDashboard && typeof onOpenWatchlist === 'function';  // 「관심종목」 = PC 관심종목 창
  const acctPf = !showDashboard && acctView ? ((portfolios || []).find((p) => p && p.id === activePortfolioId) || null) : null;
  const rebalOn = rebal && canRebal;
  const rebalUsd = activeAccountType === 'overseas';
  const rebalRows = useMemo(() => (rebalOn ? mobileRebalRows(rebalanceData, rebalExtraQty, activeAccountType) : []), [rebalOn, rebalanceData, rebalExtraQty, activeAccountType]);
  const rebalSum = useMemo(() => {
    if (!rebalOn) return null;
    const dep = (activeTotals?.calcPortfolio || []).find(p => p && p.type === 'deposit');
    return rebalCashSummary({ rows: rebalanceData || [], extraQty: rebalExtraQty || {}, depositAmount: cleanNum(dep?.depositAmount || 0), settings: rebalSettings || {} });
  }, [rebalOn, rebalanceData, rebalExtraQty, rebalSettings, activeTotals]);
  const rebalTotal = rebalRows.reduce((s, r) => s + r.expEval, 0);
  const AMT = (n) => (hideAmounts ? MASK : rebalUsd ? fmtUsd(n) : `${fmtWon(n)}원`);
  const AMTN = (n) => (hideAmounts ? MASK : rebalUsd ? fmtUsd(n) : fmtWon(n));
  const moveColor = (n) => (n > 0 ? C.up : n < 0 ? C.down : C.sub);

  const goHome = () => { setSheet(''); onGoHome(true); };
  const openAccount = (id) => { setSheet(''); onOpenAccount(id); };
  // 카메라 — 휴대폰·태블릿 = 사진 맞추기 창(이 계좌 증권사 앱 큰 단추 · 다른 앱 · + 앱 더하기 · 카메라 칸, src/brokerApps.ts · 2026-11-28 사용자 요청 「지정된 앱도 원하는 앱도」)
  //   PC = 누른 그 순간 사진 고르기를 열고 뒤에서 창도 연다(고르면 창이 곧바로 프로그램 읽기 · 취소하면 창의 큰 카메라 칸).
  // ⚠️ 사진 고르기는 누름(클릭) 안에서만 열린다 — 창이 뜬 뒤에 여는 식으로 바꾸면 휴대폰이 막는다.
  const fileRef = useRef(null);
  const photoPidRef = useRef('');
  const startPhoto = (pid) => {
    photoPidRef.current = pid;
    const plat = typeof navigator !== 'undefined' ? platformOf(navigator.userAgent, navigator.maxTouchPoints) : '';
    if (plat) { onPhotoSync(pid); return; }
    if (onPhotoFiles && fileRef.current) { try { fileRef.current.click(); } catch { /* 고르기를 못 여는 창 — 창의 큰 칸으로 */ } }
    onPhotoSync(pid);
  };
  const onFilesPicked = (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length && photoPidRef.current && onPhotoFiles) onPhotoFiles(photoPidRef.current, files);
  };
  // 첫 화면(총자산) 카메라 = 계좌를 먼저 묻지 않는다('*') — 사진 맞추기 창이 사진 속 계좌번호로 계좌를 정한다(사용자 확정 2026-12-08).
  const openPhoto = () => {
    setSheet('');
    startPhoto(showDashboard ? '*' : activePortfolioId);
  };

  const segStyle = (on) => ({ ...RESET, height: 46, borderRadius: 12, background: on ? C.segOn : 'transparent', color: on ? C.text : C.sub, fontSize: 16, fontWeight: on ? 700 : 500, textAlign: 'center' });
  const sheetRowBtn = { ...RESET, width: '100%', display: 'flex', alignItems: 'center', gap: 14, padding: '0 24px', minHeight: 56, fontSize: 16, textAlign: 'left' };
  const sheetTitles = { theme: '화면 배경', menu: '메뉴', acct: '계좌 고르기' };

  const accountRowInner = (a) => (
    <>
      <Badge type={a.type} />
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
        <span style={{ fontSize: 17, fontWeight: 600, ...ELLIPSIS }}>{a.name}</span>
        <span style={{ fontSize: 13.5, color: C.sub, ...ELLIPSIS }}>
          {a.isTest ? '합계 제외(TEST)' : a.weight != null ? `비중 ${a.weight.toFixed(1)}%` : a.label}
        </span>
      </span>
      <span style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 5 }}>
        <span style={{ fontSize: 17, fontWeight: 600 }}>{W(a.evalAmount)}원</span>
        {a.type === 'matong'
          ? <span style={{ fontSize: 13.5, color: C.sub }}>잔액</span>
          : <span style={{ fontSize: 13.5, color: toneColor(a.profit) }}>{S(a.profit)}원 ({fmtPct(a.rate)}%)</span>}
      </span>
    </>
  );
  const accountRowStyle = { display: 'flex', alignItems: 'center', gap: 14, padding: '14px 20px', minHeight: 78, boxSizing: 'border-box', width: '100%', textAlign: 'left' };

  const qtyLine = (r) => {
    const w = `${r.weight.toFixed(1)}%`;
    if (r.kind === 'savings') return `예적금 · ${w}`;
    if (r.kind === 'cash') return `현금 · ${w}`;
    if (r.kind === 'fund' && !(r.qty > 0)) return `펀드 · ${w}`;
    return `${Q(r.qty)}${r.unit} · ${w}`;
  };
  const priceText = (r, v) => (r.kind !== 'stock' || !(v > 0) ? '-' : r.usd ? fmtUsd(v) : fmtWon(v));

  return (
    <div
      className="mobile-view-root"
      style={{ position: 'fixed', inset: 0, zIndex: MOBILE_Z, paddingTop: 'env(safe-area-inset-top, 0px)', paddingLeft: 'env(safe-area-inset-left, 0px)', paddingRight: 'env(safe-area-inset-right, 0px)', display: 'flex', justifyContent: 'center', background: C.bg, color: C.text, fontFamily: FONT, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.2px', WebkitFontSmoothing: 'antialiased', colorScheme: C.scheme, fontSize: 14 }}
    >
      <input ref={fileRef} type="file" accept={PASTE_PHOTO_ACCEPT} multiple onChange={onFilesPicked} tabIndex={-1} aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, opacity: 0, pointerEvents: 'none' }} />
      <div style={{ position: 'relative', width: '100%', maxWidth: MOBILE_COL_MAX, minWidth: 0, display: 'flex', flexDirection: 'column', boxShadow: `0 0 0 1px ${C.line}` }}>
      <div style={{ height: 56, flex: 'none', display: 'flex', alignItems: 'center', padding: '0 4px', borderBottom: `1px solid ${showDashboard ? 'transparent' : C.line}`, background: C.bg }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center' }}>
          {showDashboard ? (
            <h1 style={{ margin: '0 0 0 16px', fontSize: 24, fontWeight: 700, letterSpacing: '-0.6px' }}>내 자산</h1>
          ) : (
            <>
              <button type="button" aria-label="대시보드로 돌아가기" onClick={goHome} style={{ ...ICON_BTN, color: C.text }}><ChevronLeft size={26} /></button>
              <button type="button" aria-haspopup="dialog" onClick={() => setSheet('acct')} style={{ ...RESET, minWidth: 0, height: 44, display: 'flex', alignItems: 'center', gap: 4, padding: '0 4px 0 2px', color: C.text }}>
                <span style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-0.4px', ...ELLIPSIS }}>{activeTitle || '계좌'}</span>
                <ChevronDown size={20} style={{ flex: 'none' }} aria-hidden="true" />
              </button>
              {canRebal && (
                <button type="button" aria-pressed={rebalOn} onClick={() => { setSheet(''); setRebal(v => !v); }} style={{ ...RESET, flex: 'none', height: 44, display: 'flex', alignItems: 'center', padding: '0 2px' }}>
                  <span style={{ height: 30, display: 'flex', alignItems: 'center', padding: '0 11px', borderRadius: 999, border: `1px solid ${rebalOn ? C.text : C.line2}`, background: rebalOn ? C.text : 'transparent', color: rebalOn ? C.bg : C.text, fontSize: 13.5, fontWeight: 600, whiteSpace: 'nowrap' }}>리밸런싱</span>
                </button>
              )}
            </>
          )}
        </div>
        {showCamera && (
          <button type="button" aria-label="사진으로 맞추기" title="사진으로 맞추기" onClick={openPhoto} style={{ ...ICON_BTN, color: C.text }}><Camera size={23} /></button>
        )}
        <button type="button" aria-label="화면 배경 고르기" title="화면 배경 고르기" aria-haspopup="dialog" onClick={() => setSheet('theme')} style={{ ...ICON_BTN, color: C.text }}><ContrastIcon /></button>
        <button type="button" aria-label="메뉴" title="메뉴" aria-haspopup="dialog" onClick={() => setSheet('menu')} style={{ ...ICON_BTN, color: C.text }}><MoreHorizontal size={24} /></button>
      </div>

      <div ref={scrollRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' }}>
        {showDashboard ? (
          <div>
            <div style={{ padding: '30px 20px 6px', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 14, color: C.sub }}>총자산 · 계좌 {accounts.filter(a => !a.isTest).length}개</span>
                <button type="button" aria-pressed={hideAmounts} onClick={onToggleHide} style={{ ...RESET, height: 32, display: 'flex', alignItems: 'center', gap: 6, padding: '0 12px', borderRadius: 999, background: C.pill, color: C.sub, fontSize: 13.5 }}>
                  {hideAmounts ? <Eye size={17} aria-hidden="true" /> : <EyeOff size={17} aria-hidden="true" />}
                  <span>{hideAmounts ? '보기' : '숨김'}</span>
                </button>
              </div>
              <div style={{ marginTop: 20, display: 'flex', alignItems: 'baseline', gap: 2 }}>
                <span style={{ fontSize: 'clamp(30px, 9.6vw, 38px)', fontWeight: 700, letterSpacing: '-1.2px' }}>{W(totalEval)}</span>
                <span style={{ fontSize: 'clamp(21px, 6.6vw, 26px)', fontWeight: 700 }}>원</span>
              </div>
              <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 6, fontSize: 15.5 }}>
                <Info size={18} aria-hidden="true" style={{ color: C.sub }} />
                <span style={{ color: C.sub }}>오늘의 수익{today.date ? ` (${shortDate(today.date)})` : ''}</span>
                {today.held
                  ? <span style={{ color: C.sub }}>-</span>
                  : <span style={{ color: toneColor(today.amount), fontWeight: 500 }}>{S(today.amount)}원 ({fmtPct(today.rate)}%)</span>}
              </div>
              <button type="button" aria-expanded={more} aria-label={more ? '자세히 접기' : '자세히 보기'} onClick={() => setMore(v => !v)} style={{ ...RESET, marginTop: 6, width: 56, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub }}>
                {more ? <ChevronUp size={26} /> : <ChevronDown size={26} />}
              </button>
            </div>

            {more && (
              <div style={{ margin: '0 20px 8px', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1, background: C.line, borderRadius: 14, overflow: 'hidden' }}>
                {[
                  ['총 투자원금', `${W(intTotals?.totalPrincipal || 0)}원`, C.text],
                  ['평가손익', `${S(totalEval - (intTotals?.totalPrincipal || 0))}원`, toneColor(totalEval - (intTotals?.totalPrincipal || 0))],
                  ['전체 수익률', `${fmtPct(intTotals?.returnRate || 0)}%`, toneColor(intTotals?.returnRate || 0)],
                  ['예수금 합계', `${W(intTotals?.totalDeposit || 0)}원`, C.text],
                ].map(([label, value, color]) => (
                  <div key={label} style={{ background: C.card, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 13, color: C.sub }}>{label}</span>
                    <span style={{ fontSize: 16, fontWeight: 600, color }}>{value}</span>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'center', padding: '6px 12px 4px' }}>
              <button type="button" aria-haspopup="dialog" onClick={openReturns} style={DASH_BTN(C)}>
                <span style={{ width: 60, height: 60, borderRadius: 18, background: C.pill, border: `1px solid ${C.line2}`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}>
                  <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true" style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }}><rect x="3.5" y="3.5" width="17" height="17" rx="2.5" /><path d="M8 16.5v-3M12 16.5V8.5M16 16.5v-5.5" /></svg>
                </span>
                <span style={{ fontSize: 15, fontWeight: 500 }}>투자수익</span>
              </button>
              {div && (
                <button type="button" aria-haspopup="dialog" onClick={openDividend} style={DASH_BTN(C)}>
                  <span style={{ width: 60, height: 60, borderRadius: 18, background: C.pill, border: `1px solid ${C.line2}`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}>
                    <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true" style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }}><circle cx="9" cy="9" r="5.5" /><path d="M15.6 9.6a5.5 5.5 0 1 1-6 6" /><path d="M9 6.8v4.4M7.4 9h3.2" /></svg>
                  </span>
                  <span style={{ fontSize: 15, fontWeight: 500 }}>분배금</span>
                </button>
              )}
              {typeof onOpenWatchlist === 'function' && (
                <button type="button" aria-haspopup="dialog" data-dash-btn="watch" onClick={openWatch} style={DASH_BTN(C)}>
                  <span style={{ width: 60, height: 60, borderRadius: 18, background: C.pill, border: `1px solid ${C.line2}`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}>
                    <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true" style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }}><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" /></svg>
                  </span>
                  <span style={{ fontSize: 15, fontWeight: 500 }}>관심종목</span>
                </button>
              )}
              {cal && (
                <button type="button" aria-haspopup="dialog" data-dash-btn="cal" onClick={openCal} style={DASH_BTN(C)}>
                  <span style={{ width: 60, height: 60, borderRadius: 18, background: C.pill, border: `1px solid ${C.line2}`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}>
                    <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true" style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }}><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /><circle cx="8.5" cy="14.5" r="1" fill="currentColor" stroke="none" /><circle cx="12" cy="14.5" r="1" fill="currentColor" stroke="none" /><circle cx="15.5" cy="14.5" r="1" fill="currentColor" stroke="none" /></svg>
                  </span>
                  <span style={{ fontSize: 15, fontWeight: 500 }}>투자달력</span>
                </button>
              )}
            </div>

            <div style={{ margin: '16px 20px 10px', padding: 4, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 4, background: C.chip, borderRadius: 16 }}>
              <button type="button" aria-pressed={tab === 'holdings'} onClick={() => setTab('holdings')} style={segStyle(tab === 'holdings')}>보유종목</button>
              <button type="button" aria-pressed={tab !== 'holdings'} onClick={() => setTab('accounts')} style={segStyle(tab !== 'holdings')}>계좌</button>
            </div>

            {tab !== 'holdings' ? (
              <div style={{ display: 'flex', flexDirection: 'column', paddingTop: 4 }}>
                {accounts.length === 0 && <div style={{ padding: '28px 20px', textAlign: 'center', color: C.sub }}>계좌가 없습니다</div>}
                {accounts.map(a => (a.canOpen ? (
                  <button key={a.id} type="button" onClick={() => openAccount(a.id)} style={{ ...RESET, ...accountRowStyle, color: C.text }}>{accountRowInner(a)}</button>
                ) : (
                  <div key={a.id} style={{ ...accountRowStyle }}>{accountRowInner(a)}</div>
                )))}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', paddingTop: 4 }}>
                {merged.length === 0 && <div style={{ padding: '28px 20px', textAlign: 'center', color: C.sub }}>보유 종목이 없습니다</div>}
                {merged.map(h => {
                  const hk = `h:${h.name}`;
                  const open = openRow === hk;
                  return (
                    <div key={h.name} data-merged-row={h.name}>
                      <button type="button" aria-expanded={open} onClick={() => setOpenRow(open ? '' : hk)}
                        style={{ ...RESET, width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '13px 20px', minHeight: 66, boxSizing: 'border-box', background: open ? C.head : 'transparent', color: C.text, textAlign: 'left' }}>
                        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
                          <span style={{ fontSize: 16, fontWeight: 600, ...ELLIPSIS }}>{h.name}</span>
                          {h.accounts && <span style={{ fontSize: 13, color: C.sub, ...ELLIPSIS }}>{h.accounts}</span>}
                        </span>
                        <span style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 5 }}>
                          <span style={{ fontSize: 16, fontWeight: 600 }}>{W(h.evalAmount)}원</span>
                          <span style={{ fontSize: 13, color: toneColor(h.profit) }}>{S(h.profit)}원 ({fmtPct(h.rate)}%)</span>
                        </span>
                      </button>
                      {open && (
                        <div data-merged-open={h.name} style={{ padding: '4px 20px 14px', background: C.head, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13.5 }}>
                          <span style={{ fontSize: 15, fontWeight: 600 }}>{h.name}</span>
                          {h.code && <span style={{ color: C.sub }}>종목코드 {h.code}</span>}
                          <span style={{ color: C.sub }}>평가금액 {W(h.evalAmount)}원 · 매입금액 {W(h.cost)}원</span>
                          <span style={{ color: C.sub }}>평가손익 <span style={{ color: toneColor(h.profit) }}>{S(h.profit)}원</span> · 수익률 <span style={{ color: toneColor(h.rate) }}>{fmtPct(h.rate)}%</span></span>
                          {h.changeRate != null && (
                            <span style={{ color: C.sub }}>전일대비 <span style={{ color: toneColor(h.changeRate) }}>{fmtPct(h.changeRate)}%</span> · 오늘 손익 <span style={{ color: toneColor(h.today) }}>{S(h.today)}원</span></span>
                          )}
                          {holdMarketOf(h) && (
                            <button type="button" onClick={() => openChart(hk)} style={{ ...RESET, marginTop: 4, height: 42, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 10, border: `1px solid ${C.line2}`, background: C.bg, color: C.text, fontSize: 14.5, fontWeight: 600 }}>
                              <CandlestickChart size={18} aria-hidden="true" />차트
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '13px 20px', borderTop: `1px solid ${C.line}` }}>
                  <span style={{ flex: 1, fontSize: 15, color: C.sub }}>예수금 합계</span>
                  <span style={{ fontSize: 16, fontWeight: 600 }}>{W(intTotals?.totalDeposit || 0)}원</span>
                </div>
              </div>
            )}

            <div style={{ padding: '26px 20px 34px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
              {isLoading && <span style={{ fontSize: 12.5, color: C.sub }}>시세를 받는 중…</span>}
              <button type="button" onClick={onPcView} style={{ ...RESET, height: 44, padding: '0 12px', color: C.sub, fontSize: 13.5, textDecoration: 'underline', textUnderlineOffset: 3 }}>PC 화면으로 보기</button>
            </div>
          </div>
        ) : rebalOn ? (
          <div>
            <div style={{ padding: '18px 20px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <span style={{ flex: 'none', padding: '3px 8px', borderRadius: 6, background: activeBadge.bg, color: '#ffffff', fontSize: 12, fontWeight: 700 }}>{activeBadge.label}</span>
                <span style={{ fontSize: 13.5, color: C.sub, ...ELLIPSIS }}>리밸런싱 · {rebalModeLabel(rebalSettings?.mode)}</span>
              </div>
              <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', background: C.card, borderRadius: 12, padding: '12px 0' }}>
                {[
                  ['매수 금액', rebalSum?.totalBuy || 0, C.up],
                  ['매도 금액', rebalSum?.totalSell || 0, C.down],
                  ['잔액', rebalSum?.balance || 0, (rebalSum?.balance || 0) < 0 ? C.up : C.text],
                ].map(([label, v, color], i) => (
                  <div key={label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, minWidth: 0, borderLeft: i ? `1px solid ${C.line}` : 'none', padding: '0 4px' }}>
                    <span style={{ fontSize: 12.5, color: C.sub }}>{label}</span>
                    <span style={{ fontSize: NUM_FS, fontWeight: 600, color, ...ELLIPSIS, maxWidth: '100%' }}>{AMT(v)}</span>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 8, fontSize: 12.5, color: C.sub }}>
                {rebalUsd ? '해외 계좌는 달러 · ' : ''}잔액 = 예수금 + 적립금 + 매도 − 매수 (PC 표와 같은 값)
              </div>
            </div>

            <div>
              <div style={{ position: 'sticky', top: 0, zIndex: 2, display: 'grid', gridTemplateColumns: REBAL_GRID, background: C.head, borderTop: `1px solid ${C.line}`, borderBottom: `1px solid ${C.line}`, color: C.sub, fontSize: 13, textAlign: 'center' }}>
                {[['종목명', '종목코드'], ['현재 수량', '예상 수량'], ['매수·매도', '수량'], ['예상 투자금', '']].map(([a, b], i) => (
                  <div key={a} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 3, padding: '8px 4px', borderRight: i === 0 ? `1px solid ${C.line}` : 'none' }}><span>{a}</span>{b && <span>{b}</span>}</div>
                ))}
              </div>

              {rebalRows.map(r => (
                <div key={r.id} style={{ display: 'grid', gridTemplateColumns: REBAL_GRID, borderBottom: `1px solid ${C.line}` }}>
                  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4, padding: '12px 8px 12px 16px', borderRight: `1px solid ${C.line}`, minWidth: 0 }}>
                    <span style={{ fontSize: 15, fontWeight: 600, ...ELLIPSIS }}>{r.name}</span>
                    <span style={{ fontSize: 13, color: C.sub, ...ELLIPSIS }}>{r.code || '-'}</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-end', gap: 4, padding: '12px 8px 12px 0', fontSize: NUM_FS, minWidth: 0 }}>
                    <span style={{ color: C.sub, ...ELLIPSIS }}>{r.fixed ? '-' : `${Q(r.qty)}${r.unit}`}</span>
                    <span style={{ fontWeight: 700, ...ELLIPSIS }}>{r.fixed ? '-' : `${Q(r.expQty)}${r.unit}`}</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-end', gap: 4, padding: '12px 8px 12px 0', fontSize: NUM_FS, color: moveColor(r.move), minWidth: 0 }}>
                    <span style={{ fontWeight: 700 }}>{r.fixed ? '-' : r.move > 0 ? '매수' : r.move < 0 ? '매도' : '유지'}</span>
                    <span style={ELLIPSIS}>{r.move ? `${r.move > 0 ? '+' : '-'}${Q(Math.abs(r.move))}${r.unit}` : '-'}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', padding: '12px 12px 12px 0', fontSize: NUM_FS, minWidth: 0 }}>
                    <span style={ELLIPSIS}>{AMTN(r.expEval)}</span>
                  </div>
                </div>
              ))}

              {rebalRows.length === 0 && (
                <div style={{ padding: '28px 20px', textAlign: 'center', fontSize: 14, color: C.sub }}>리밸런싱할 종목이 없습니다</div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: REBAL_GRID, borderBottom: `1px solid ${C.line}` }}>
                <div style={{ display: 'flex', alignItems: 'center', padding: '12px 8px 12px 16px', borderRight: `1px solid ${C.line}`, fontSize: 15, fontWeight: 600 }}>합계</div>
                <div />
                <div />
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', padding: '12px 12px 12px 0', fontSize: NUM_FS, fontWeight: 700 }}>
                  <span style={ELLIPSIS}>{AMTN(rebalTotal)}</span>
                </div>
              </div>
            </div>

            <div style={{ padding: '22px 20px 34px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, textAlign: 'center' }}>
              <button type="button" onClick={onPcView} style={{ ...RESET, height: 44, padding: '0 12px', color: C.sub, fontSize: 13.5, textDecoration: 'underline', textUnderlineOffset: 3 }}>PC 화면으로 보기</button>
            </div>
          </div>
        ) : (
          <div>
            <div style={{ padding: '18px 20px 20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <span style={{ flex: 'none', padding: '3px 8px', borderRadius: 6, background: activeBadge.bg, color: '#ffffff', fontSize: 12, fontWeight: 700 }}>{activeBadge.label}</span>
                <span style={{ fontSize: 13.5, color: C.sub, ...ELLIPSIS }}>투자원금 {W(activePrincipal)}원</span>
              </div>
              <div style={{ marginTop: 12, fontSize: 'clamp(25px, 7.7vw, 30px)', fontWeight: 700, letterSpacing: '-0.8px' }}>{W(activeEval)}원</div>
              <div style={{ marginTop: 6, fontSize: 15.5, fontWeight: 500, color: toneColor(activeProfit) }}>{S(activeProfit)}원 ({fmtPct(activeRate)}%)</div>
              {detail?.hasChange && (
                <div style={{ marginTop: 4, fontSize: 13.5, color: C.sub }}>오늘 <span style={{ color: toneColor(detail.today) }}>{S(detail.today)}원</span></div>
              )}
              <div style={{ marginTop: 16, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', background: C.card, borderRadius: 12, padding: '12px 0' }}>
                {[['매입금액', [W(detail?.holdInvest || 0)]], ['종목 평가금액', [W(detail?.holdEval || 0)]], ['예수금', depLines.length ? depLines.map(x => x[2]) : [W(0)]]].map(([label, vals], i) => (
                  <div key={label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, minWidth: 0, borderLeft: i ? `1px solid ${C.line}` : 'none', padding: '0 4px' }}>
                    <span style={{ fontSize: 12.5, color: C.sub }}>{label}</span>
                    {vals.map((t, j) => <span key={j} data-card-val={label} style={{ fontSize: NUM_FS, fontWeight: 600, ...ELLIPSIS, maxWidth: '100%' }}>{t}</span>)}
                  </div>
                ))}
              </div>
              {(canAcctDiv || canAcctTrade || canAcctRet || canAcctWatch) && (
                <div style={{ display: 'flex', justifyContent: 'center', padding: '16px 0 0' }}>
                  {canAcctRet && (
                    <button type="button" aria-haspopup="dialog" data-acct-btn="ret" onClick={() => openAcctView('ret')} style={ACCT_BTN(C)}>
                      <span style={ACCT_ICON(C)}>
                        <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true" style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }}><path d="M3.5 17.5l5-5.5 4 3.5 7.5-8.5" /><path d="M15.5 7H20v4.5" /><path d="M3.5 20.5h17" /></svg>
                      </span>
                      <span style={{ fontSize: 15, fontWeight: 500 }}>수익률</span>
                    </button>
                  )}
                  {canAcctDiv && (
                    <button type="button" aria-haspopup="dialog" data-acct-btn="div" onClick={() => openAcctView('div')} style={ACCT_BTN(C)}>
                      <span style={ACCT_ICON(C)}>
                        <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true" style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }}><circle cx="9" cy="9" r="5.5" /><path d="M15.6 9.6a5.5 5.5 0 1 1-6 6" /><path d="M9 6.8v4.4M7.4 9h3.2" /></svg>
                      </span>
                      <span style={{ fontSize: 15, fontWeight: 500 }}>분배금</span>
                    </button>
                  )}
                  {canAcctTrade && (
                    <button type="button" aria-haspopup="dialog" data-acct-btn="trade" onClick={() => openAcctView('trade')} style={ACCT_BTN(C)}>
                      <span style={ACCT_ICON(C)}>
                        <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true" style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }}><path d="M8 20V4M4.5 7.5L8 4l3.5 3.5M16 4v16M12.5 16.5L16 20l3.5-3.5" /></svg>
                      </span>
                      <span style={{ fontSize: 15, fontWeight: 500 }}>매매내역</span>
                    </button>
                  )}
                  {canAcctWatch && (
                    <button type="button" aria-haspopup="dialog" data-acct-btn="watch" onClick={openWatch} style={ACCT_BTN(C)}>
                      <span style={ACCT_ICON(C)}>
                        <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true" style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }}><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" /></svg>
                      </span>
                      <span style={{ fontSize: 15, fontWeight: 500 }}>관심종목</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div>
              <div style={{ position: 'sticky', top: 0, zIndex: 2, display: 'grid', gridTemplateColumns: GRID, background: C.head, borderTop: `1px solid ${C.line}`, borderBottom: `1px solid ${C.line}`, color: C.sub, fontSize: 13, textAlign: 'center' }}>
                {[['종목명', '수량 · 비중'], ['평가손익', '수익률(%)'], ['평가금액', '매입금액'], ['현재가', '평균단가']].map(([a, b], i) => (
                  <div key={a} style={{ display: 'flex', flexDirection: 'column', gap: 3, padding: '8px 4px', borderRight: i === 0 ? `1px solid ${C.line}` : 'none' }}><span>{a}</span><span>{b}</span></div>
                ))}
              </div>

              {(detail?.rows || []).map(r => {
                const open = openRow === r.id;
                const canSw = !!onDeleteItem && swipeDeletable(r);
                const swX = !canSw ? 0 : swDrag && swDrag.id === r.id
                  ? Math.max(-SWIPE_DEL_W * 1.4, Math.min(0, (swOpen === r.id ? -SWIPE_DEL_W : 0) + swDrag.dx))
                  : (swOpen === r.id ? -SWIPE_DEL_W : 0);
                return (
                  <div key={r.id} data-hold-row={r.id} style={{ borderBottom: `1px solid ${C.line}` }}>
                    <div style={{ position: 'relative', overflow: 'hidden' }}>
                    {canSw && (
                      <button type="button" data-swipe-del={r.id} aria-label={`${r.name} 삭제`} tabIndex={swOpen === r.id ? 0 : -1} onClick={() => swDelete(r)}
                        style={{ ...RESET, position: 'absolute', top: 0, right: 0, bottom: 0, width: SWIPE_DEL_W, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#e5484d', color: '#fff', fontSize: 15, fontWeight: 700 }}>삭제</button>
                    )}
                    <button type="button" aria-expanded={open}
                      onPointerDown={canSw ? (e) => swDown(e, r) : undefined} onPointerMove={canSw ? swMove : undefined} onPointerUp={canSw ? swUp : undefined} onPointerCancel={canSw ? swUp : undefined}
                      onClick={() => {
                        if (Date.now() - swClickBlock.current < 400) return;
                        if (swOpen) { setSwOpen(''); return; }
                        setOpenRow(open ? '' : r.id);
                      }}
                      style={{ ...RESET, position: 'relative', width: '100%', display: 'grid', gridTemplateColumns: GRID, alignItems: 'stretch', background: open ? C.head : C.bg, color: C.text, textAlign: 'right', touchAction: canSw ? 'pan-y' : undefined, transform: swX ? `translateX(${swX}px)` : undefined, transition: swDrag && swDrag.id === r.id ? 'none' : 'transform .2s ease' }}>
                      <span style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4, padding: '12px 8px 12px 16px', textAlign: 'left', borderRight: `1px solid ${C.line}`, minWidth: 0 }}>
                        <span style={{ fontSize: 15, fontWeight: 600, ...ELLIPSIS }}>{r.name}</span>
                        <span style={{ fontSize: 13, color: C.sub, ...ELLIPSIS }}>{qtyLine(r)}</span>
                      </span>
                      <span style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4, padding: '12px 8px 12px 0', minWidth: 0, fontSize: NUM_FS, color: toneColor(r.profit) }}>
                        <span style={ELLIPSIS}>{S(r.profit)}</span>
                        <span style={ELLIPSIS}>{fmtPct(r.rate)}</span>
                      </span>
                      <span style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4, padding: '12px 8px 12px 0', minWidth: 0, fontSize: NUM_FS }}>
                        <span style={ELLIPSIS}>{W(r.evalAmount)}</span>
                        <span style={ELLIPSIS}>{W(r.invest)}</span>
                      </span>
                      <span style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4, padding: '12px 12px 12px 0', minWidth: 0, fontSize: NUM_FS }}>
                        <span style={{ ...ELLIPSIS, color: r.changeRate != null ? toneColor(r.changeRate) : C.text }}>{priceText(r, r.price)}</span>
                        <span style={ELLIPSIS}>{priceText(r, r.avg)}</span>
                      </span>
                    </button>
                    </div>
                    {open && (
                      <div style={{ padding: '4px 16px 14px', background: C.head, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13.5 }}>
                        <span style={{ fontSize: 15, fontWeight: 600 }}>{r.name}</span>
                        {r.code && <span style={{ color: C.sub }}>종목코드 {r.code}</span>}
                        {r.changeRate != null && (
                          <span style={{ color: C.sub }}>전일대비 <span style={{ color: toneColor(r.changeRate) }}>{fmtPct(r.changeRate)}%</span> · 오늘 손익 <span style={{ color: toneColor(r.today) }}>{S(r.today)}원</span></span>
                        )}
                        {chartMarketOf(r) && (
                          <button type="button" onClick={() => openChart(r.id)} style={{ ...RESET, marginTop: 4, height: 42, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 10, border: `1px solid ${C.line2}`, background: C.bg, color: C.text, fontSize: 14.5, fontWeight: 600 }}>
                            <CandlestickChart size={18} aria-hidden="true" />차트
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {detail && detail.rows.length === 0 && (
                <div style={{ padding: '28px 20px', textAlign: 'center', fontSize: 14, color: C.sub }}>보유 종목이 없습니다</div>
              )}

              {/* 예수금 — 해외 계좌는 달러 예수금(달러) · 원화 예수금(있을 때만, 원화) 따로 · 그 밖은 한 줄(depLines) */}
              {depLines.map(([name, sub, text]) => (
                <div key={name} data-deposit-row={name} style={{ display: 'grid', gridTemplateColumns: GRID, borderBottom: `1px solid ${C.line}` }}>
                  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4, padding: '12px 8px 12px 16px', borderRight: `1px solid ${C.line}`, minWidth: 0 }}>
                    <span style={{ fontSize: 15, fontWeight: 600, ...ELLIPSIS }}>{name}</span>
                    <span style={{ fontSize: 13, color: C.sub }}>{sub}</span>
                  </div>
                  <div />
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', padding: '12px 8px 12px 0', fontSize: NUM_FS, minWidth: 0 }}>
                    <span style={{ ...ELLIPSIS, maxWidth: '100%' }}>{text}</span>
                  </div>
                  <div />
                </div>
              ))}
            </div>

            <div style={{ padding: '22px 20px 34px', textAlign: 'center', fontSize: 12.5, color: C.sub }}>
              {isLoading ? '시세를 받는 중…' : ''}
            </div>
          </div>
        )}
      </div>
      {wch && typeof document !== 'undefined' && createPortal(
        <div data-watch-chart style={{ position: 'fixed', inset: 0, zIndex: WATCH_CHART_Z, paddingTop: 'env(safe-area-inset-top, 0px)', paddingLeft: 'env(safe-area-inset-left, 0px)', paddingRight: 'env(safe-area-inset-right, 0px)', display: 'flex', justifyContent: 'center', background: C.bg, color: C.text, fontFamily: FONT, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.2px', WebkitFontSmoothing: 'antialiased', colorScheme: C.scheme, fontSize: 14 }}>
          <div style={{ position: 'relative', width: '100%', maxWidth: MOBILE_COL_MAX, minWidth: 0 }}>
            <ErrorBoundary label="종목 차트">
              <MobileStockChart key={`${wch.market}:${wch.code}`} code={wch.code} name={wch.name} market={wch.market} avg={holdingAvg(wchHold)?.avg || 0} price={wch.price} chg={wch.chg}
                trades={watchTrades} C={C} onClose={() => onCloseWatchChart?.()} acct={wchAcct} hideAmounts={hideAmounts} backRef={wchBackRef} marketIndices={marketIndices}
                sub={wch.sub} hold={wchHold} multiAcct={wchAccts.length > 1} noTrade={wchAccts.length > 1}
                menu={[{ label: '비교 차트', onClick: () => wch.compare?.() }, { label: '종목 상세', onClick: () => wch.detail?.() }]} />
            </ErrorBoundary>
          </div>
        </div>,
        document.body,
      )}
      {chartRow && (
        <MobileStockChart code={chartRow.code} name={chartRow.name} market={chartMarketOf(chartRow)} avg={chartRow.avg} price={chartRow.price} chg={chartRow.changeRate}
          trades={trades} C={C} onClose={closeChart} acct={chartAcct} hideAmounts={hideAmounts} backRef={chartBackRef} marketIndices={marketIndices} />
      )}
      {dashChart && (
        <ErrorBoundary label="종목 차트">
          <MobileStockChart key={`${dashMarket}:${dashChart.code}`} code={dashChart.code} name={dashChart.name} market={dashMarket} avg={holdingAvg(dashHold)?.avg || 0}
            price={dashChart.price} chg={dashChart.changeRate} trades={watchTrades} C={C} onClose={closeChart} acct={dashAcct} hideAmounts={hideAmounts} backRef={chartBackRef} marketIndices={marketIndices}
            sub={`${dashChart.code} · ${dashMarket === 'us' ? '해외' : '국내'}`} hold={dashHold} multiAcct={dashAccts.length > 1} noTrade={dashAccts.length > 1} />
        </ErrorBoundary>
      )}
      {div && acctView === 'div' && canAcctDiv && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 30, background: C.bg, color: C.text, overflowY: 'auto' }}>
          <ErrorBoundary label="분배금">
            <MobileDividend C={C} hideAmounts={hideAmounts} div={div} only={activePortfolioId} onClose={closeAcctView} onPhoto={(pid) => startPhoto(pid)} backRef={acctBackRef} />
          </ErrorBoundary>
        </div>
      )}
      {acctView === 'trade' && canAcctTrade && acctPf && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 30, background: C.bg, color: C.text }}>
          <ErrorBoundary label="매매내역">
            <MobileAcctTrades C={C} hideAmounts={hideAmounts} acct={acctPf} name={activeTitle} trades={trades} onClose={closeAcctView} backRef={acctBackRef}
              onPatch={onPatchAcct ? (fn) => onPatchAcct(acctPf.id, fn) : null} />
          </ErrorBoundary>
        </div>
      )}
      {acctView === 'ret' && canAcctRet && (
        <ErrorBoundary label="수익률">
          <AcctReturnChart get={acctRet} title={activeTitle} C={C} hideAmounts={hideAmounts} compStocks={compStocks} stockHistoryMap={stockHistoryMap} marketIndices={marketIndices} onClose={closeAcctView}
            trades={trades} onAddComp={onAddComp} onRemoveComp={onRemoveComp} />
        </ErrorBoundary>
      )}
      {retOpen && showDashboard && (
        <MobileReturnChart C={C} hideAmounts={hideAmounts} sortedHistory={intSortedHistory} twrCum={intTwrCumByDate} monthly={intMonthlyHistory}
          totalPrincipal={intTotals?.totalPrincipal || 0} compStocks={compStocks} stockHistoryMap={stockHistoryMap} marketIndices={marketIndices} onClose={closeReturns}
          trades={watchTrades} onAddComp={onAddComp} onRemoveComp={onRemoveComp} />
      )}
      {cal && cal.open && showDashboard && (
        <ErrorBoundary label="투자 달력">
          <MobileCalendar C={C} hideAmounts={hideAmounts} cal={cal} onClose={closeCal} backRef={calBackRef} />
        </ErrorBoundary>
      )}
      {div && divOpen && showDashboard && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 30, background: C.bg, color: C.text, overflowY: 'auto' }}>
          <ErrorBoundary label="분배금">
            <MobileDividend C={C} hideAmounts={hideAmounts} div={div} onClose={closeDividend} onPhoto={(pid) => startPhoto(pid)} backRef={divBackRef} />
          </ErrorBoundary>
        </div>
      )}
      </div>

      {sheet && sheetTitles[sheet] && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 20 }}>
          <button type="button" aria-label="닫기" onClick={() => setSheet('')} style={{ ...RESET, position: 'absolute', inset: 0, width: '100%', height: '100%', background: C.overlay }} />
          <div role="dialog" aria-modal="true" aria-label={sheetTitles[sheet]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, margin: '0 auto', maxWidth: MOBILE_COL_MAX, maxHeight: '86%', overflowY: 'auto', background: C.sheet, color: C.text, borderRadius: '22px 22px 0 0', padding: '8px 0 calc(26px + env(safe-area-inset-bottom, 0px))', boxShadow: '0 -8px 30px rgba(0,0,0,0.25)' }}>
            <div aria-hidden="true" style={{ width: 40, height: 4, borderRadius: 2, background: C.line2, margin: '2px auto 14px' }} />

            {sheet === 'theme' && (
              <div>
                <h2 style={{ margin: 0, padding: '0 24px 10px', fontSize: 19, fontWeight: 700 }}>화면 배경</h2>
                {MOBILE_THEME_OPTIONS.map(o => {
                  const sel = themePref === o.key;
                  return (
                    <button key={o.key} type="button" aria-pressed={sel} onClick={() => { onThemePref(o.key); setSheet(''); }} style={{ ...RESET, width: '100%', display: 'flex', alignItems: 'center', gap: 14, padding: '9px 24px', minHeight: 58, background: sel ? C.selRow : 'transparent', textAlign: 'left' }}>
                      <span aria-hidden="true" style={{ width: 38, height: 38, flex: 'none', borderRadius: '50%', background: o.swatch, boxShadow: `inset 0 0 0 1px ${C.line2}` }} />
                      <span style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: sel ? 700 : 500 }}>{o.label}</span>
                      {sel && <Check size={22} strokeWidth={2.4} style={{ flex: 'none' }} aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            )}

            {sheet === 'menu' && (
              <div>
                <h2 style={{ margin: 0, padding: '0 24px 10px', fontSize: 19, fontWeight: 700 }}>메뉴</h2>
                <button type="button" onClick={() => { setSheet(''); onRefresh(); }} style={sheetRowBtn}><RefreshCw size={22} aria-hidden="true" /><span>시세 새로고침</span></button>
                <button type="button" onClick={() => { setSheet(''); onPcView(); }} style={sheetRowBtn}><Monitor size={22} aria-hidden="true" /><span>PC 화면으로 보기</span></button>
                <button type="button" onClick={() => { setSheet(''); onLogout(); }} style={sheetRowBtn}><LogOut size={22} aria-hidden="true" /><span>로그아웃</span></button>
              </div>
            )}

            {sheet === 'acct' && (
              <div>
                <h2 style={{ margin: 0, padding: '0 24px 4px', fontSize: 19, fontWeight: 700 }}>계좌 고르기</h2>
                {openable.map(a => {
                  const sel = a.id === activePortfolioId;
                  return (
                    <button key={a.id} type="button" aria-pressed={sel} onClick={() => openAccount(a.id)} style={{ ...RESET, width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '8px 24px', minHeight: 56, background: sel ? C.selRow : 'transparent', textAlign: 'left' }}>
                      <Badge type={a.type} size={34} fontSize={10} />
                      <span style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: sel ? 700 : 500, ...ELLIPSIS }}>{a.name}</span>
                      <span style={{ flex: 'none', fontSize: 14.5, color: C.sub }}>{W(a.evalAmount)}원</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
