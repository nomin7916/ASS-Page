// @ts-nocheck
// 휴대폰 화면 종목 차트 화면(사용자 영상 2026-12-03 — M-STOCK 잔고 → 종목 → 「차트」처럼). 잔고 줄을 펼친 칸의 「차트」 단추로 연다.
// 봉·거래량·이동평균·평균단가·현재가·보이는 구간 최고/최저(키움처럼 기준가 대비 % · 최저엔 고점 대비 % — 기준가 = 오른쪽 끝이 마지막 봉이면 현재가,
//   옛날 쪽으로 옮기면 보이는 마지막 봉 종가 = 오른쪽 가격표 · 사용자 요청 2026-12-14)·매수·매도 깃발(매매 가격 자리) ·
// 일·주·월 · 끌어서 옮기기 · 두 손가락 벌리기/모으기 · + − · 깃발 켜기/끄기 · 깃발을 누르면 일자·수량·가격·현재가 대비 수익률·손익(pop.now = 현재가).
// 십자선(사용자 영상 2026-12-03 둘째 — M-STOCK 차트를 누르면 그날 값): 누르면 그날 · 꾹 누르거나 십자선이 있을 때 끌면 날을 따라 옮기고
//   날이 바뀔 때마다 손끝 진동 · 창 = 날짜 · 시가·고가·저가·종가(앞 봉 종가 대비 색 · 종가 아래 %)·거래량(사용자 요청 2026-12-03 셋째) ·
//   종가만 있는 봉은 시가·고가·저가 「-」(자료 전체가 종가뿐이면 그 줄 없음) · 켜 둔 이동평균 값 · ✕로 닫으면 끌기 = 차트 옮기기.
// 이동평균선 설정 = 「이동평균」 단추·선 이름 줄 → 창(켜기 · 기간 − n + · 굵기 · 색 · 초기화) — 이 기기 저장소 한 칸(hooks/useMobileView useMobileChartMa).
// 시세 = fetchWatchCandles — 그날의 실제 가격(국내 = 수정주가 봉을 실제 종가로 되돌림 · 못 받으면 「수정주가」 표시) ·
//   이 조각의 메모리 10분(브라우저 저장소·Drive·stockHistoryMap 금지) ·
// 매매 = 앱 탭 activeTrades(PC 계좌 차트와 같은 값) · 평균단가·현재가·등락률 = 잔고 표 값 그대로.
// 깃발 창의 수량을 누르면 「매매 내역」 창(사용자 요청 2026-12-14 — MobileTradeSheet · 이 계좌 과표 계산기 행 = PC와 같은 값 · 뒤로 가기 = 창 먼저).
// 관심종목에서 열 때(사용자 확정 2026-12-16 시안 A — sub가 있으면): 머리 둘째 줄 = 코드·시장 · 아래 큰 현재가 줄 · 「내 보유」 칸(hold — 계좌마다 [{acct, avg, qty}],
//   합산 평균 = holdingAvg · 누르면 계좌별) · ⋯ 메뉴(menu — 비교 차트·종목 상세) · 매매 = 모든 계좌(깃발 창에 계좌 줄 multiAcct) · noTrade면 「매매 내역」 없음(계좌가 여럿이면 섞이지 않게).
// 「비교」(사용자 요청 2026-12-19 — 「수익률 %가 아니라 일종가를 봉이 아닌 선으로」): 「비교」 단추 → 창(시장 지수 KOSPI·S&P500·NASDAQ · 비교 종목 찾기 —
//   비면 보유 종목) · 하나라도 켜면 봉 대신 날마다의 종가를 잇는 선(기준 종목 = 굵은 선 · 지수 = 점선) · 실제 가격 그대로 —
//   기준 종목과 같은 통화는 오른쪽 눈금 하나 · 처음 나온 다른 단위는 왼쪽 눈금 · 그 밖은 그 선만의 높이(watchlistChart.cmpAxes — PC 종목 비교 창 「종가」와 같은 규칙) ·
//   단위가 같아도 보이는 가격대가 너무 다르면 그 선만의 높이(2026-12-20 — 2만 원대 종목이 30만 원 눈금에 눌려 평평하게 보였다) ·
//   위 줄 = 선마다 그날(십자선) 또는 보이는 마지막 날의 종가 · 비교 목록 = 이 기기 저장소 한 칸(mobileView MOBILE_CMP_KEY · 모든 종목 차트 공용) · 시세는 메모리만.
// 「직접」 기간(사용자 요청 2026-12-20): 일·주·월 옆 단추 → 창(시작일 · 종료일 — 비우면 「최근까지」 = 가장 최근 날짜까지) → 그 기간이 화면 가득(watchlistChart.candleRangeView) ·
//   일·주·월을 바꿔도 같은 기간 · 끌기·확대·+ −는 풀림 · 받은 자료 안에서만(국내 약 600일 · 해외 2년 · 이 화면 메모리만).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronDown, ChevronUp, Plus, Minus, Flag, List, SlidersHorizontal, X, RotateCcw, Check, MoreHorizontal, ArrowLeftRight, Search } from 'lucide-react';
import { fetchWatchCandles, fmtWatchPrice } from '../watchlistQuote';
import { tradeMarksFor, holdingAvg, groupCandles, candleMA, candleTradeDots, candleExtremes, niceTicks, holdingLayout, crossIndexAt, candleDateLabel, candleChange, candleCloseOnly, chartRefPrice, extremeRates, alignCloses, cmpAxes, candleRangeView, valueExtremes, lastValueIn, firstValueIn, pctFrom } from '../watchlistChart';
import { MOBILE_MA_DEFAULT, MOBILE_MA_COLORS, MOBILE_MA_MIN, MOBILE_MA_MAX, clampMaPeriod, maStrokeWidth, maColorOf, MOBILE_CMP_INDEX, MOBILE_CMP_COLORS, MOBILE_CMP_MAX, retShortName } from '../mobileView';
import { useMobileChartMa, useMobileChartCmp } from '../hooks/useMobileView';
import { useStockHits, useHeldStocks } from './StockSuggest';
import { TradeMarkShape, TradeMarkPop } from './TradeMarks';
import MobileTradeSheet from './MobileTradeSheet';
import { taxCalcStocks, buildTaxStockRows } from './KrEtfTaxMatrix';
import { mobileTradeView, tradeFocusKeys, markLedgerStart } from '../mobileTrades';

export const MOBILE_CHART_UNITS = [['day', '일'], ['week', '주'], ['month', '월']];
const AVG_BG = '#1e40af';
const CROSS_LINE = '#fb923c';   // 십자선 — 어느 배경에서나 보이는 주황
const CROSS_TAG = '#facc15';    // 십자선 가격·날짜 표(M-STOCK처럼 노랑 바탕 · 검은 글)
const LONG_PRESS_MS = 350;      // 꾹 누르면 십자선(그대로 끌면 날을 따라)
const HAPTIC_GAP_MS = 28;
const AX = 68;          // 오른쪽 눈금 칸
const X_ROW = 20;       // 날짜 줄
const VOL_HEAD = 20;    // 「거래량」 줄
const VIEW0 = 40;       // 처음 보이는 봉 수
const MIN_VIEW = 10;
const MAX_VIEW = 800;    // 받은 자료 전체(국내 약 600일 · 해외 2년)까지 — 「직접」 기간
const CACHE_MS = 10 * 60 * 1000;
const candleCache = new Map();   // `${market}:${code}` → { at, data } — 메모리 전용
const FMT_INT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });
const FMT_USD = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const FMT_PCT = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const FMT_QTY = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 });
const RESET = { border: 0, margin: 0, padding: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' };
const ELLIPSIS = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

const clampCount = (c, n) => Math.max(Math.min(MIN_VIEW, n), Math.min(n, MAX_VIEW, Math.round(c)));
const clampEnd = (e, c, n) => Math.max(c, Math.min(n, Math.round(e)));
const dayLabel = (d) => `${d.slice(5, 7)}.${d.slice(8, 10)}`;
const monLabel = (d) => `${d.slice(2, 4)}.${d.slice(5, 7)}`;
const ymd = (d) => `${d.slice(2, 4)}.${d.slice(5, 7)}.${d.slice(8, 10)}`;

// 손끝 진동 — 안드로이드 = navigator.vibrate · 아이폰(iOS 18 이상) = 숨긴 스위치 칸(<input switch>)을 눌러 나는 가벼운 진동
// (아이폰 웹 화면이 진동을 낼 수 있는 길은 이것뿐 · 안 되는 기기는 조용히 넘어간다). 숨긴 칸의 누름은 창까지 올라가지 않게 막는다
// (창의 클릭을 듣는 로그인 유지·토큰 미리 받기가 사용자의 클릭으로 오해하지 않게).
let hapticAt = 0;
function haptic() {
  const now = Date.now();
  if (now - hapticAt < HAPTIC_GAP_MS) return;
  hapticAt = now;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') { navigator.vibrate(10); return; }
    if (typeof document === 'undefined') return;
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.display = 'none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    label.appendChild(input);
    label.addEventListener('click', (e) => e.stopPropagation());
    document.head.appendChild(label);
    label.click();
    label.remove();
  } catch { /* 진동이 없는 기기 */ }
}

// 긴 숫자(주봉 거래량 10,808,983 등)는 눈금 칸 폭에 맞춰 글자를 줄인다(숫자 한 자 ≈ 0.58em).
const fitFs = (t, base) => Math.min(base, (AX - 12) / (String(t).length * 0.58));
// 글 폭 어림(px) — 한글·화살표 1em · 숫자·영문 0.6em · 점·쉼표·빈칸 0.3em · 괄호 0.35em · % 0.85em(최고·최저 글이 그림 밖으로 나가지 않게)
const textW = (t, fs) => {
  let w = 0;
  for (const ch of String(t)) w += /[가-힣←→]/.test(ch) ? 1 : /[.,:\s·]/.test(ch) ? 0.3 : /[()]/.test(ch) ? 0.35 : ch === '%' ? 0.85 : 0.6;
  return w * fs * 1.05;
};
const BTN_RIGHT = 122;   // 왼쪽 아래 + − 깃발 단추 칸의 오른쪽 끝(최저 글이 단추 밑으로 들어가지 않게)
// 오른쪽 눈금 칸의 가격표(왼쪽 뾰족) — M-STOCK처럼 평균단가 = 파란 두 줄 · 현재가 = 빨강/파랑 두 줄.
function AxisTag({ x, y, lines, bg, fg = '#ffffff' }) {
  const h = lines.length > 1 ? 30 : 18;
  const top = y - h / 2;
  return (
    <g pointerEvents="none">
      <path d={`M${x} ${y} L${x + 5} ${top} H${x + AX - 2} V${top + h} H${x + 5} Z`} fill={bg} />
      {lines.map((t, i) => (
        <text key={i} x={x + 8} y={top + 12.5 + i * 13} fill={fg} fontSize={i === 0 && lines.length > 1 && /[가-힣]/.test(t) ? 10 : fitFs(t, 11.5)} fontWeight={700}>{t}</text>
      ))}
    </g>
  );
}

export default function MobileStockChart({ code, name, market, avg, price, chg, trades, C, onClose, acct, hideAmounts, backRef, sub = '', hold = null, menu = null, multiAcct = false, noTrade = false, marketIndices = null }) {
  const key = `${market}:${code}`;
  const [unit, setUnit] = useState('day');
  const [feed, setFeed] = useState(() => { const hit = candleCache.get(key); return hit && Date.now() - hit.at < CACHE_MS ? hit.data : undefined; });
  const [view, setView] = useState({ count: VIEW0, end: null });   // end = 맨 오른쪽 봉 다음 자리(null = 최신)
  const [showAvg, setShowAvg] = useState(true);
  const [showMarks, setShowMarks] = useState(true);
  const [pop, setPop] = useState(null);
  const [cross, setCross] = useState(null);   // 십자선 봉 번호(candles 기준) | null
  const [maOpen, setMaOpen] = useState(false);
  const [trade, setTrade] = useState(null);   // 매매 내역 창 — { m(누른 깃발) } · MobileTradeSheet
  const [ma, setMa] = useMobileChartMa();
  const [holdOpen, setHoldOpen] = useState(false);   // 「내 보유」 계좌별 펼침(관심종목에서 열 때)
  const [menuOpen, setMenuOpen] = useState(false);   // ⋯ 메뉴(관심종목에서 열 때)
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [cmp, setCmp] = useMobileChartCmp();
  const [cmpOpen, setCmpOpen] = useState(false);
  const [extSel, setExtSel] = useState(-1);   // 비교(lineMode)에서 최고·최저 %를 그릴 선 — -1 = 이 종목 · 0~ = 비교 선 차례(위 줄 이름을 눌러 고름)
  const [cmpFeed, setCmpFeed] = useState({});   // 비교 선 key → [[날짜, 종가]] | null(못 받음) — 메모리만
  const [rng, setRng] = useState(null);         // 「직접」 기간 { from, to(빈 칸 = 최근까지) } | null — 끌기·확대하면 풀림
  const [rangeDraft, setRangeDraft] = useState(null);   // 「직접」 창 { from, to, err } | null
  const boxRef = useRef(null);
  const daily = feed ? feed.rows : feed;   // undefined = 받는 중 · null = 못 받음
  const adjusted = !!feed && feed.basis === 'adjusted';

  useEffect(() => {
    const hit = candleCache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) { setFeed(hit.data); return undefined; }
    let alive = true;
    setFeed(undefined);
    fetchWatchCandles(market, code).then((d) => {
      const data = d && Array.isArray(d.rows) && d.rows.length >= 2 ? d : null;
      if (data) candleCache.set(key, { at: Date.now(), data });
      if (alive) setFeed(data);
    }).catch(() => { if (alive) setFeed(null); });
    return () => { alive = false; };
  }, [key, market, code]);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const fit = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    fit();
    if (typeof ResizeObserver === 'undefined') { window.addEventListener('resize', fit); return () => window.removeEventListener('resize', fit); }
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // 비교 선 — 지수(야후 ^KS11·^GSPC·^IXIC — 못 받으면 앱이 가진 지수 이력) · 종목(기준 종목과 같은 fetchWatchCandles · 같은 메모리 10분)
  const selfCode = String(code || '').trim().toUpperCase();
  const cmpItems = useMemo(() => [
    ...MOBILE_CMP_INDEX.filter((r) => cmp.idx.includes(r[0])).map(([id, label, sym, color]) => ({ key: `i:${id}`, idx: id, code: sym, mk: 'us', name: label, short: label, color, dash: true })),
    ...cmp.st.map((s, i) => ({ ...s, i })).filter((s) => s.on && s.code !== selfCode)
      .map((s) => ({ key: `s:${s.code}`, code: s.code, mk: s.mk, name: s.name, short: retShortName('c', s.code, s.name), color: MOBILE_CMP_COLORS[s.i % MOBILE_CMP_COLORS.length], dash: false })),
  ], [cmp, selfCode]);
  const cmpAsked = useRef(new Set());
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  useEffect(() => {
    cmpItems.forEach((it) => {
      if (cmpAsked.current.has(it.key)) return;
      cmpAsked.current.add(it.key);
      const ck = `${it.mk}:${it.code}`;
      const put = (data) => {
        let pairs = data && Array.isArray(data.rows) ? data.rows.map((k) => [k.d, k.c]) : null;
        if ((!pairs || pairs.length < 2) && it.idx && marketIndices && marketIndices[it.idx] && typeof marketIndices[it.idx] === 'object') {
          pairs = Object.entries(marketIndices[it.idx]).map(([d, v]) => [d, Number(v)]).filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p[0]) && p[1] > 0);
        }
        if (live.current) setCmpFeed((p) => ({ ...p, [it.key]: pairs && pairs.length >= 2 ? pairs : null }));
      };
      const hit = candleCache.get(ck);
      if (hit && Date.now() - hit.at < CACHE_MS) { put(hit.data); return; }
      fetchWatchCandles(it.mk, it.code).then((d) => {
        const data = d && Array.isArray(d.rows) && d.rows.length >= 2 ? d : null;
        if (data) candleCache.set(ck, { at: Date.now(), data });
        put(data);
      }).catch(() => put(null));
    });
  }, [cmpItems, marketIndices]);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const key = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [menuOpen]);

  const candles = useMemo(() => groupCandles(daily || [], unit), [daily, unit]);
  const closeOnly = useMemo(() => !!daily && daily.length > 0 && daily.every(candleCloseOnly), [daily]);
  const mas = useMemo(() => ma.map((l) => (l.on ? candleMA(candles, l.n) : null)), [candles, ma]);
  const dots = useMemo(() => candleTradeDots(candles, tradeMarksFor(trades, code, market)), [candles, trades, code, market]);
  const marksAll = useMemo(() => tradeMarksFor(trades, code, market), [trades, code, market]);   // 「매매 내역」 단추(매매가 있을 때만)
  // 매매 내역 = 이 계좌 과표 계산기 행만(buildTaxStockRows — PC 계산기와 같은 단일 소스) · 계산기가 없는 종목(해외 등)만 깃발 기록 +
  // 이동평균 계산(markLedger — 첫 매매 전 보유 = markLedgerStart · PC 해외 「매매 계산」 표와 같은 함수 · 2026-12-15)(src/mobileTrades.ts)
  const tradeView = useMemo(() => {
    if (!trade) return null;
    let row = null;
    try {
      const st = acct && market === 'kr' ? taxCalcStocks(acct).find((s) => String(s.code) === String(code)) : null;
      row = st ? buildTaxStockRows(acct, [st], [])[0] || null : null;
    } catch { row = null; }
    const mk = tradeMarksFor(trades, code, market);
    return mobileTradeView(row, mk, price, daily, markLedgerStart(acct, code, mk));   // 계산기 행에 매매가 없으면 깃발 + markLedger — 첫 보유는 늘 넘긴다(행만 있고 매매 0이면 손익이 빠졌다, 2026-12-15)
  }, [trade, acct, code, market, trades, price, daily]);
  const tradeFocus = useMemo(() => (tradeView ? tradeFocusKeys(tradeView.rows, trade.m) : []), [tradeView, trade]);
  // 휴대폰 뒤로 가기 = 매매 내역 창부터 닫기(MobileView가 기록 한 칸을 다시 쌓는다)
  useEffect(() => {
    if (!backRef) return undefined;
    backRef.current = () => { if (rangeDraft) { setRangeDraft(null); return true; } if (trade) { setTrade(null); return true; } if (cmpOpen) { setCmpOpen(false); return true; } if (menuOpen) { setMenuOpen(false); return true; } return false; };
    return () => { backRef.current = null; };
  }, [backRef, trade, menuOpen, cmpOpen, rangeDraft]);
  const n = candles.length;
  const count = clampCount(view.count, n);
  const end = view.end == null ? n : clampEnd(view.end, count, n);
  const start = end - count;
  // 「직접」 기간 — 일·주·월을 바꿔도 같은 기간 · 자료가 있는 날 안에서만(국내 약 600일 · 해외 2년)
  useEffect(() => { setView((rng && candleRangeView(candles, rng.from, rng.to)) || { count: VIEW0, end: null }); setPop(null); setCross(null); }, [unit]);
  const earliest = daily && daily.length ? daily[0].d : '';
  const latest = daily && daily.length ? daily[daily.length - 1].d : '';
  const openRange = () => { if (n) setRangeDraft({ from: rng ? rng.from : candles[start].d, to: rng ? rng.to : (end >= n ? '' : candles[end - 1].end || candles[end - 1].d), err: '' }); };
  const applyRange = () => {
    if (!rangeDraft) return;
    const { from, to } = rangeDraft;
    if (!from) { setRangeDraft({ ...rangeDraft, err: '시작일을 골라 주세요' }); return; }
    if (to && from > to) { setRangeDraft({ ...rangeDraft, err: '시작일이 종료일보다 늦습니다' }); return; }
    const v = candleRangeView(candles, from, to);
    if (!v) { setRangeDraft({ ...rangeDraft, err: '이 기간에는 자료가 없습니다' }); return; }
    setRng({ from, to });
    setView(v);
    setPop(null); setCross(null);
    setRangeDraft(null);
  };
  const ymd = (d) => `${d.slice(2, 4)}.${d.slice(5, 7)}.${d.slice(8, 10)}`;
  const maColor = (l) => maColorOf(l, C.scheme);
  const px = (v) => fmtWatchPrice(market, market === 'kr' ? Math.round(v) : v);
  const tickText = (v) => (market === 'us' ? FMT_USD.format(v) : FMT_INT.format(Math.round(v)));
  const cur = price > 0 ? price : n ? candles[n - 1].c : 0;
  // 최고·최저 % 기준가(키움 차트처럼 — 오른쪽 끝이 마지막 봉이면 현재가 · 옛날 쪽으로 옮기면 보이는 마지막 봉 종가, 오른쪽 가격표도 그 값)
  const atEnd = end >= n;
  const ref = chartRefPrice(candles, end, cur);
  const tone = (v) => (v > 0 ? C.up : v < 0 ? C.down : C.text);
  // 「내 보유」(관심종목에서 열 때) — 계좌마다 PC 표의 구매단가(buildHoldings) · 합산 = holdingAvg(관심종목 미니차트와 같은 함수) · 손익 = (현재가 − 평균) × 수량
  const holdList = useMemo(() => (Array.isArray(hold) ? hold.filter((h) => h && h.avg > 0 && h.qty > 0) : []), [hold]);
  const holdSum = useMemo(() => holdingAvg(holdList), [holdList]);

  // ── 그림 좌표 ──
  const W = size.w, H = size.h, plotW = Math.max(0, W - AX);
  const hasVol = candles.some((k) => k.v > 0);
  const priceTop = 6;
  const priceBottom = hasVol ? Math.round(H * 0.72) : H - X_ROW;
  const volTop = priceBottom + X_ROW + VOL_HEAD, volBottom = H - 4;
  const sw = count > 0 ? plotW / count : 1;
  const bw = Math.max(1, Math.min(sw * 0.7, sw - 1));
  const xOf = (i) => (i - start) * sw + sw / 2;
  const ohlc = candles.some((k) => k.h > k.l || k.o !== k.c);
  // 비교를 켜면 봉 대신 종가 선(lineMode) — 비교 선은 봉마다 그날(주·월 = 그 봉의 마지막 날) 또는 그 앞 마지막 종가
  const cmpLive = useMemo(() => cmpItems.filter((it) => Array.isArray(cmpFeed[it.key])), [cmpItems, cmpFeed]);
  const cmpVals = useMemo(() => cmpLive.map((it) => alignCloses(candles, cmpFeed[it.key])), [cmpLive, candles, cmpFeed]);
  const lineMode = cmpLive.length > 0;
  // 수익률 보기(사용자 요청 2026-12-20 — 기본): 모든 선 = 보이는 구간 첫날 대비 % · 한 눈금 · 「종가」를 고르면 실제 가격 선(cmp.price)
  const pctMode = lineMode && !cmp.price;

  const geom = useMemo(() => {
    if (!(n > 0) || !(W > 0) || !(H > 0)) return null;
    let lo = Infinity, hi = -Infinity, vmax = 0;
    for (let i = start; i < end; i++) {
      const k = candles[i];
      const kl = lineMode ? k.c : k.l, kh = lineMode ? k.c : k.h;
      if (kl < lo) lo = kl; if (kh > hi) hi = kh; if (k.v > vmax) vmax = k.v;
    }
    // 비교 선의 눈금 범위 — 'main' = 기준 종목 눈금에 같이 · 'alt'(왼쪽 눈금) · 'own'(그 선만) — 보이는 구간 값만
    //   묶음 = 단위와 보이는 가격대(cmpAxes — 가격대가 너무 다르면 그 선만의 높이로 · 흐름이 평평하게 눌리지 않게)
    const rng = cmpVals.map(() => [Infinity, -Infinity]);
    cmpVals.forEach((vals, si) => {
      for (let i = start; i < end; i++) {
        const v = vals[i];
        if (v == null) continue;
        if (v < rng[si][0]) rng[si][0] = v; if (v > rng[si][1]) rng[si][1] = v;
      }
    });
    if (pctMode) {
      const b0 = firstValueIn(candles.map((k) => k.c), start, end - 1);
      const bs = cmpVals.map((vals) => firstValueIn(vals, start, end - 1));
      const ps = [];
      for (let i = start; i < end; i++) ps.push(pctFrom(candles[i].c, b0));
      cmpVals.forEach((vals, si) => { for (let i = start; i < end; i++) ps.push(pctFrom(vals[i], bs[si])); });
      let pLo = Infinity, pHi = -Infinity;
      ps.forEach((v) => { if (v == null) return; if (v < pLo) pLo = v; if (v > pHi) pHi = v; });
      if (!Number.isFinite(pLo)) { pLo = 0; pHi = 0; }
      let pin = 'none';
      const avgP = showAvg && avg > 0 ? pctFrom(avg, b0) : null;
      if (avgP != null) {
        const lay = holdingLayout(pLo, pHi, [avgP], 0.4);
        pin = lay.pins[0];
        if (pin === '' && Number.isFinite(lay.lo) && Number.isFinite(lay.hi)) { pLo = lay.lo; pHi = lay.hi; }
      }
      if (!(pHi > pLo)) { pHi += 1; pLo -= 1; }
      const pT = priceTop + 58, pB = priceBottom - 30;
      const per = (pHi - pLo) / Math.max(1, pB - pT);
      const yP = (p) => pT + (pHi - p) / per;
      const yBy = (b) => (v) => yP(b > 0 && v > 0 ? (v / b - 1) * 100 : 0);
      const pTop = pHi + (pT - priceTop) * per, pBot = pLo - (priceBottom - pB) * per;
      const ticks = niceTicks(pBot, pTop, 4).map((v) => ({ v, y: yP(v) })).filter((t) => t.y > priceTop + 8 && t.y < priceBottom - 6);
      const vy = (v) => volBottom - (vmax > 0 ? v / vmax : 0) * (volBottom - volTop - 8);
      const lastV = end > 0 ? candles[end - 1].v : 0;
      const vtagY = lastV > 0 ? vy(lastV) : null;
      const vticks = hasVol && vmax > 0 ? niceTicks(0, vmax, 2).filter((v) => v > 0).map((v) => ({ v, y: vy(v) })).filter((t) => t.y > volTop + 6 && (vtagY == null || Math.abs(t.y - vtagY) > 18)) : [];
      return { yOf: yBy(b0), vy, vTop: b0 * (1 + pTop / 100), vBot: b0 * (1 + pBot / 100), ticks, vticks, pin, ext: null, ys: bs.map((b) => (b > 0 ? yBy(b) : yBy(b0))),
        altTicks: [], ax: cmpLive.map(() => 'main'), pct: true, b0, bs };
    }
    const ax = cmpAxes(market === 'us' ? 'usd' : 'krw', cmpLive, rng, [lo, hi]);
    let aLo = Infinity, aHi = -Infinity;
    ax.forEach((a, si) => {
      const [l, h] = rng[si];
      if (!Number.isFinite(l)) return;
      if (a === 'main') { if (l < lo) lo = l; if (h > hi) hi = h; }
      else if (a === 'alt') { if (l < aLo) aLo = l; if (h > aHi) aHi = h; }
    });
    let pin = 'none';
    if (showAvg && avg > 0) {
      const lay = holdingLayout(lo, hi, [avg], 0.4);
      pin = lay.pins[0];
      if (pin === '' && Number.isFinite(lay.lo) && Number.isFinite(lay.hi)) { lo = lay.lo; hi = lay.hi; }
    }
    if (!(hi > lo)) { const m = hi > 0 ? hi : 1; hi = m * 1.01; lo = m * 0.99; }
    const pT = priceTop + (lineMode ? 58 : 44), pB = priceBottom - 30;   // 위 = 이동평균 이름 줄(비교면 두 줄일 수 있는 선 이름 줄) + 최고가 글 · 아래 = 매수 깃발·최저가 글
    const per = (hi - lo) / Math.max(1, pB - pT);
    const vTop = hi + (pT - priceTop) * per, vBot = lo - (priceBottom - pB) * per;
    const yOf = (v) => pT + (hi - v) / per;
    const ticks = niceTicks(vBot, vTop, 4).map((v) => ({ v, y: yOf(v) })).filter((t) => t.y > priceTop + 8 && t.y < priceBottom - 6);
    const vy = (v) => volBottom - (vmax > 0 ? v / vmax : 0) * (volBottom - volTop - 8);
    const lastV = end > 0 ? candles[end - 1].v : 0;
    const vtagY = lastV > 0 ? vy(lastV) : null;
    const vticks = hasVol && vmax > 0 ? niceTicks(0, vmax, 2).filter((v) => v > 0).map((v) => ({ v, y: vy(v) })).filter((t) => t.y > volTop + 6 && (vtagY == null || Math.abs(t.y - vtagY) > 18)) : [];
    // 다른 눈금의 선 — 같은 높이 칸(pT~pB)에 그 선의 보이는 범위를 맞춘다
    const band = (l, h) => {
      if (!(h > l)) { const m = h > 0 ? h : 1; h = m * 1.01; l = m * 0.99; }
      const pr = (h - l) / Math.max(1, pB - pT);
      return { f: (v) => pT + (h - v) / pr, top: h + (pT - priceTop) * pr, bot: l - (priceBottom - pB) * pr };
    };
    const altB = Number.isFinite(aLo) ? band(aLo, aHi) : null;
    const ys = cmpVals.map((_, si) => (ax[si] === 'main' ? yOf : ax[si] === 'alt' ? (altB ? altB.f : yOf) : (Number.isFinite(rng[si][0]) ? band(rng[si][0], rng[si][1]).f : yOf)));
    const altTicks = altB ? niceTicks(altB.bot, altB.top, 4).map((v) => ({ v, y: altB.f(v) })).filter((t) => t.y > priceTop + 30 && t.y < priceBottom - 46) : [];
    return { yOf, vy, vTop, vBot, ticks, vticks, pin, ext: lineMode ? null : candleExtremes(candles, start, end - 1), ys, altTicks, ax };
  }, [candles, n, start, end, W, H, showAvg, avg, priceTop, priceBottom, volTop, volBottom, hasVol, lineMode, pctMode, cmpVals, cmpLive, market]);

  // ── 끌기 · 두 손가락 · 십자선(창 전체에서 듣는다 — 손가락이 그림 밖으로 나가도) ──
  // 십자선이 없을 때: 끌기 = 차트 옮기기 · 누름(움직이지 않고 뗌) = 그날 십자선 · 꾹 누름 = 십자선 + 그대로 끌면 날을 따라.
  // 십자선이 있을 때: 끌기·누름 = 십자선을 옮김(날이 바뀔 때마다 진동) · 창의 ✕로 닫으면 다시 차트 옮기기. 두 손가락 = 늘 확대·축소.
  const geo = useRef({});
  geo.current = { count, end, n, sw, start };
  const crossRef = useRef(null);
  crossRef.current = cross;
  const ptrs = useRef(new Map());
  const gest = useRef(null);
  const dragged = useRef(false);
  const multi = useRef(false);
  const onFlag = useRef(false);
  const mode = useRef('pan');   // 'pan' | 'cross'
  const pressT = useRef(0);
  const handlers = useMemo(() => {
    const clearPress = () => { if (pressT.current) { clearTimeout(pressT.current); pressT.current = 0; } };
    const crossTo = (clientX) => {
      const box = boxRef.current?.getBoundingClientRect();
      const g = geo.current;
      if (!box || !(g.n > 0)) return;
      const i = crossIndexAt(clientX - box.left, g.start, g.end, g.sw);
      if (i < 0 || i === crossRef.current) return;
      crossRef.current = i;
      setCross(i);
      haptic();
    };
    const begin = () => {
      const pts = [...ptrs.current.values()];
      const g = geo.current;
      gest.current = { count: g.count, end: g.end, x: pts[0].x, y: pts[0].y, dist: pts.length > 1 ? Math.abs(pts[0].x - pts[1].x) : 0 };
    };
    const move = (e) => {
      const P = ptrs.current;
      if (!P.has(e.pointerId)) return;
      P.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const g = geo.current, s = gest.current;
      if (!s || !(g.n > 0)) return;
      const pts = [...P.values()];
      if (pts.length >= 2 && s.dist > 16) {
        const dist = Math.abs(pts[0].x - pts[1].x);
        if (dist < 16) return;
        dragged.current = true;
        const c = clampCount(s.count * s.dist / dist, g.n);
        const e2 = clampEnd(s.end, c, g.n);
        setRng(null);
        setView({ count: c, end: e2 >= g.n ? null : e2 });
        return;
      }
      const dx = pts[0].x - s.x, dy = pts[0].y - s.y;
      if (!dragged.current && Math.hypot(dx, dy) > 6) { dragged.current = true; clearPress(); }
      if (!dragged.current) return;
      if (mode.current === 'cross' && !multi.current) { crossTo(pts[0].x); return; }
      const e2 = clampEnd(s.end - dx / g.sw, s.count, g.n);
      setRng(null);
      setView({ count: s.count, end: e2 >= g.n ? null : e2 });
    };
    const up = (e) => {
      const P = ptrs.current;
      const last = P.get(e.pointerId);
      P.delete(e.pointerId);
      if (P.size) { begin(); return; }
      clearPress();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (e.type === 'pointerup' && last && !dragged.current && !multi.current && !onFlag.current) crossTo(last.x);   // 누름 = 그날 십자선
    };
    const down = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!ptrs.current.size) {
        dragged.current = false;
        multi.current = false;
        onFlag.current = !!(e.target && e.target.closest && e.target.closest('[role="button"]'));
        mode.current = crossRef.current != null ? 'cross' : 'pan';
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
        if (mode.current === 'pan' && !onFlag.current) {
          clearPress();
          pressT.current = setTimeout(() => {
            pressT.current = 0;
            const pts = [...ptrs.current.values()];
            if (pts.length !== 1 || dragged.current || multi.current) return;
            mode.current = 'cross';
            crossTo(pts[0].x);
          }, LONG_PRESS_MS);
        }
      } else { multi.current = true; clearPress(); }
      ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      begin();
    };
    return { down, move, up, clearPress };
  }, []);
  useEffect(() => () => {
    handlers.clearPress();
    window.removeEventListener('pointermove', handlers.move);
    window.removeEventListener('pointerup', handlers.up);
    window.removeEventListener('pointercancel', handlers.up);
  }, [handlers]);

  const zoom = (f) => { setRng(null); setView((v) => {
    const c = clampCount((v.count || VIEW0) * f, n);
    const e = v.end == null ? n : clampEnd(v.end, c, n);
    return { count: c, end: e >= n ? null : e };
  }); };
  const pick = (t, el) => {
    if (dragged.current) return;
    const box = boxRef.current?.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    setPop({ t: { ...t, s: { market } }, x: box ? r.left + r.width / 2 - box.left : 0, y: box ? (t.m.side === 'b' ? r.bottom : r.top) - box.top : 0, now: cur });
  };

  const labelOf = unit === 'day' ? dayLabel : monLabel;
  const labelStep = Math.max(1, Math.ceil(66 / Math.max(sw, 0.1)));
  const g = geom;
  // 비교(lineMode)의 최고·최저(사용자 요청 2026-12-20 — 봉 차트처럼 저점 대비·고점 대비 %): 고른 선의 보이는 구간 종가 · 기준가 = 이 종목은 ref, 비교 선은 보이는 마지막 값
  const extAt = lineMode && extSel >= 0 && extSel < cmpLive.length ? extSel : -1;
  // 고른 선을 다시 누르면 강조 없음(-2 — 사용자 요청 2026-12-20): 모든 선이 같은 굵기·밝기 · 최고·최저 글 없음
  const plain = lineMode && extSel === -2;
  const selKey = plain ? -2 : extAt;
  const lineExt = (() => {
    if (!lineMode || !g || plain) return null;
    if (extAt < 0) {
      const e = valueExtremes(candles.map((k) => k.c), start, end - 1);
      return e && { e, yf: g.yOf, r: ref, fmt: px, tag: '', dot: C.text };
    }
    const it = cmpLive[extAt], vals = cmpVals[extAt];
    const e = valueExtremes(vals, start, end - 1);
    return e && { e, yf: g.ys[extAt], r: lastValueIn(vals, start, end - 1), fmt: (v) => cmpFmt(it, v), tag: `${it.short} `, dot: it.color };
  })();
  const xm = g && g.ext ? { e: g.ext, yf: g.yOf, r: ref, fmt: px, tag: '', dot: null } : lineExt;
  const sPct = (v) => (v == null ? '' : `${v > 0 ? '+' : ''}${FMT_PCT.format(v)}%`);
  // 수익률 보기 — 눈금 = %, 이 종목 값 = 보이는 구간 첫날 대비 %
  const isPct = !!(g && g.pct);
  const axText = (v) => (isPct ? `${v > 0 ? '+' : ''}${FMT_PCT.format(v)}%` : tickText(v));
  const mePct = (v) => (isPct ? pctFrom(v, g.b0) : null);
  const won = market === 'kr' ? '원' : '';
  const unitWord = market === 'fund' ? '좌' : '주';
  const qtyText = (q) => (hideAmounts ? '••••' : FMT_QTY.format(q));
  const plText = (v) => (hideAmounts ? '••••••' : `${v > 0 ? '+' : v < 0 ? '-' : ''}${market === 'us' ? `$${FMT_USD.format(Math.abs(v))}` : `${FMT_INT.format(Math.round(Math.abs(v)))}원`}`);
  const rateOf = (a) => (cur > 0 && a > 0 ? (cur / a - 1) * 100 : null);
  const holdPct = holdSum ? rateOf(holdSum.avg) : null;
  const holdPl = holdSum && cur > 0 && market !== 'fund' ? (cur - holdSum.avg) * holdSum.qty : null;   // 펀드는 좌·기준가 단위가 달라 금액 손익을 내지 않는다
  const chgOk = chg != null && Number.isFinite(chg);
  const multiHold = holdList.length > 1;
  const tagV = atEnd ? cur : ref;
  const tagChg = atEnd ? chg : candleChange(candles, end - 1);
  let avgY = null, priceY = null;
  if (g && showAvg && avg > 0 && g.pin === '') avgY = g.yOf(avg);
  if (g && tagV > 0 && tagV <= g.vTop && tagV >= g.vBot) priceY = g.yOf(tagV);
  if (avgY != null && priceY != null && Math.abs(avgY - priceY) < 32) priceY = priceY >= avgY ? avgY + 32 : avgY - 32;

  // 십자선 — 보이는 구간 안의 봉만
  const ck = g && cross != null && cross >= start && cross < end && cross < n ? candles[cross] : null;
  const cx = ck ? xOf(cross) : 0;
  const cy = ck ? g.yOf(ck.c) : 0;
  const cChg = ck ? candleChange(candles, cross) : null;
  const cPrev = ck && cross > 0 ? candles[cross - 1].c : 0;
  const cFlat = !!ck && candleCloseOnly(ck);
  const ohlcRow = (label, v, strong) => (
    <div key={label} style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 6, lineHeight: '19px' }}>
      <span style={{ color: C.sub }}>{label}</span>
      <span style={{ fontWeight: strong ? 700 : 500, fontSize: strong ? 14 : undefined, color: v > 0 && cPrev > 0 ? tone(v - cPrev) : C.text }}>{v > 0 ? px(v) : '-'}</span>
    </div>
  );
  const cDate = ck ? (unit === 'month' ? ck.d.slice(0, 7) : ck.d).replace(/-/g, '.') : '';
  const cDateW = cDate.length * 6.6 + 12;
  const onLines = ma.map((l, i) => ({ l, i })).filter((x) => x.l.on);
  // 비교(lineMode) — 위 줄·십자선 창의 값 = 그날(십자선) 또는 보이는 마지막 날 · 지수는 소수 둘째 자리 · 종목은 그 시장의 가격 모양
  const cmpAt = ck ? cross : end - 1;
  const cmpFmt = (it, v) => (v == null ? '-' : it.idx ? FMT_USD.format(v) : fmtWatchPrice(it.mk, it.mk === 'kr' ? Math.round(v) : v));
  const altAt = geom && geom.ax ? geom.ax.indexOf('alt') : -1;
  const altIt = altAt >= 0 ? cmpLive[altAt] : null;
  // 시안 B(사용자 확정 2026-12-20): 고른 비교 선이 이 종목과 다른 눈금이면 오른쪽 눈금도 그 선의 값·색으로
  const selAx = extAt >= 0 && g && g.ax ? g.ax[extAt] : 'main';
  const selTicks = (() => {
    if (!g || extAt < 0 || selAx === 'main' || !lineExt) return null;
    const it = cmpLive[extAt], { hi, lo } = lineExt.e, f = g.ys[extAt];
    // 그 선의 눈금 = 그림 칸 위·아래 끝의 값(선형이라 두 점으로 되돌림)
    const vAt = hi.v > lo.v && f(hi.v) !== f(lo.v) ? (yy) => lo.v + (yy - f(lo.v)) * (hi.v - lo.v) / (f(hi.v) - f(lo.v)) : null;
    if (!vAt) return null;
    return niceTicks(vAt(priceBottom), vAt(priceTop), 4).map((v) => ({ v, y: g.ys[extAt](v) })).filter((t) => t.y > priceTop + 8 && t.y < priceBottom - 6)
      .map((t) => ({ ...t, label: cmpFmt(it, t.v), color: it.color }));
  })();
  const altText = (v) => (altIt && !altIt.idx && altIt.mk === 'us' ? FMT_USD.format(v) : FMT_INT.format(Math.round(v)));
  const valsPath = (vals, yf) => {
    let d = '', pen = false;
    for (let i = Math.max(0, start - 1); i < Math.min(n, end + 1); i++) {
      const v = vals[i];
      if (v == null) { pen = false; continue; }
      d += `${pen ? 'L' : 'M'}${xOf(i).toFixed(1)} ${yf(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  };
  // 비교 선 끝 이름표 — 보이는 마지막 값 자리 · 겹치면 아래로 비킨다
  const cmpTags = (() => {
    if (!lineMode || !g) return [];
    const out = cmpLive.map((it, si) => {
      let v = null;
      for (let i = end - 1; i >= start && v == null; i--) v = cmpVals[si][i];
      return v == null ? null : { it, y: g.ys[si](v) };
    }).filter(Boolean).sort((a, b) => a.y - b.y);
    for (let i = 1; i < out.length; i++) if (out[i].y - out[i - 1].y < 17) out[i].y = out[i - 1].y + 17;
    return out;
  })();

  const chip = (on) => ({ ...RESET, height: 34, minWidth: 54, padding: '0 14px', borderRadius: 17, fontSize: 14.5, fontWeight: on ? 700 : 500, background: on ? C.segOn : 'transparent', color: on ? C.text : C.sub });
  const roundBtn = { ...RESET, width: 34, height: 34, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 8, color: C.text };

  return (
    <div role="dialog" aria-modal="true" aria-label={`${name} 차트`} style={{ position: 'absolute', inset: 0, zIndex: 30, display: 'flex', flexDirection: 'column', background: C.bg, color: C.text }}>
      <div style={{ height: 56, flex: 'none', display: 'flex', alignItems: 'center', gap: 2, padding: '0 4px', borderBottom: `1px solid ${C.line}` }}>
        <button type="button" aria-label="뒤로" title="뒤로" onClick={onClose} style={{ ...RESET, width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ChevronLeft size={26} /></button>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 16, fontWeight: 700, ...ELLIPSIS }}>{name}</span>
          {sub ? <span style={{ fontSize: 12.5, color: C.sub, ...ELLIPSIS }}>{sub}</span> : price > 0 && (
            <span style={{ fontSize: 13.5, fontWeight: 600, color: tone(chg) }}>
              {px(price)}{won}{chgOk ? ` ${chg > 0 ? '+' : ''}${FMT_PCT.format(chg)}%` : ''}
            </span>
          )}
        </div>
        {Array.isArray(menu) && menu.length > 0 && (
          <button type="button" aria-label="더보기" title="더보기" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => { setMenuOpen((v) => !v); setPop(null); }}
            style={{ ...RESET, width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><MoreHorizontal size={22} /></button>
        )}
      </div>

      {/* 관심종목에서 열 때(시안 A) — 큰 현재가 · 「내 보유」 칸 */}
      {sub && price > 0 && (
        <div data-watch-price style={{ flex: 'none', display: 'flex', alignItems: 'baseline', gap: 8, padding: '10px 16px 6px', minWidth: 0 }}>
          <span style={{ fontSize: 28, fontWeight: 700, letterSpacing: '-0.5px', ...ELLIPSIS }}>{px(price)}{won}</span>
          {chgOk && <span style={{ flex: 'none', fontSize: 15, fontWeight: 700, color: tone(chg) }}>{chg > 0 ? '▲ ' : chg < 0 ? '▼ ' : ''}{FMT_PCT.format(Math.abs(chg))}%</span>}
          {chgOk && <span style={{ flex: 'none', fontSize: 12.5, color: C.sub }}>전일 대비</span>}
        </div>
      )}
      {sub && holdSum && (() => {
        const Tag = multiHold ? 'button' : 'div';
        return (
          <Tag data-watch-hold {...(multiHold ? { type: 'button', 'aria-expanded': holdOpen, onClick: () => setHoldOpen((v) => !v) } : {})}
            style={{ ...RESET, cursor: multiHold ? 'pointer' : 'default', flex: 'none', display: 'block', margin: '2px 12px 8px', padding: '10px 14px', borderRadius: 14, background: C.card, border: `1px solid ${C.line}`, textAlign: 'left' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: C.sub }}>
              <span style={{ flex: 1, minWidth: 0, ...ELLIPSIS }}>{`내 보유${multiHold ? ` · ${holdList.length}계좌` : ''} ${qtyText(holdSum.qty)}${unitWord}`}</span>
              {multiHold && <span style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 2 }}>계좌별{holdOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}</span>}
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 4, minWidth: 0 }}>
              <span style={{ fontSize: 15, fontWeight: 700, ...ELLIPSIS }}>평균 {px(holdSum.avg)}{won}</span>
              {holdPct != null && <span style={{ flex: 'none', fontSize: 14, fontWeight: 600, color: tone(holdPct) }}>{sPct(holdPct)}</span>}
              {holdPl != null && <span style={{ flex: 'none', marginLeft: 'auto', fontSize: 15, fontWeight: 700, color: hideAmounts ? C.text : tone(holdPl) }}>{plText(holdPl)}</span>}
            </div>
            {multiHold && holdOpen && (
              <div style={{ marginTop: 8, paddingTop: 4, borderTop: `1px solid ${C.line}` }}>
                {holdList.map((h, i) => {
                  const r = rateOf(h.avg);
                  return (
                    <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr) auto', gap: 8, alignItems: 'baseline', padding: '5px 0', fontSize: 13 }}>
                      <span style={{ ...ELLIPSIS }}>{h.acct} <span style={{ color: C.sub }}>{qtyText(h.qty)}{unitWord}</span></span>
                      <span style={{ textAlign: 'right', color: C.sub, ...ELLIPSIS }}>{px(h.avg)}{won}</span>
                      <span style={{ textAlign: 'right', fontWeight: 600, color: r == null ? C.sub : tone(r) }}>{r == null ? '-' : sPct(r)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </Tag>
        );
      })()}

      <div style={{ height: 44, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '0 8px 0 14px', borderBottom: `1px solid ${C.line}` }}>
        {avg > 0 ? (
          <button type="button" role="switch" aria-checked={showAvg} onClick={() => setShowAvg((v) => !v)} style={{ ...RESET, display: 'flex', alignItems: 'center', gap: 8, height: 40, fontSize: 14.5, fontWeight: 600 }}>
            <span>평단가</span>
            <span style={{ position: 'relative', width: 42, height: 24, borderRadius: 12, background: showAvg ? '#f97316' : C.line2, transition: 'background 0.15s' }}>
              <span style={{ position: 'absolute', top: 3, left: showAvg ? 21 : 3, width: 18, height: 18, borderRadius: 9, background: '#ffffff', transition: 'left 0.15s' }} />
            </span>
          </button>
        ) : <span />}
        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          {lineMode && (
            <div role="group" aria-label="비교 보기" data-cmp-mode style={{ display: 'flex', padding: 2, borderRadius: 8, background: C.card, marginRight: 2 }}>
              {[['수익률', false], ['종가', true]].map(([l, pr]) => {
                const on = !!cmp.price === pr;
                return (
                  <button key={l} type="button" aria-pressed={on} onClick={() => { setCmp((c) => ({ ...c, price: pr })); setPop(null); }}
                    style={{ ...RESET, height: 30, padding: '0 9px', borderRadius: 6, fontSize: 13, fontWeight: on ? 700 : 500, background: on ? C.segOn : 'transparent', color: on ? C.text : C.sub }}>{l}</button>
                );
              })}
            </div>
          )}
          <button type="button" aria-haspopup="dialog" aria-expanded={cmpOpen} data-cmp-open onClick={() => { setCmpOpen(true); setPop(null); }}
            style={{ ...RESET, display: 'flex', alignItems: 'center', gap: 6, height: 36, padding: '0 10px', borderRadius: 8, fontSize: 14.5, fontWeight: 600 }}>
            <ArrowLeftRight size={17} />비교{cmpItems.length ? ` ${cmpItems.length}` : ''}
          </button>
          {!lineMode && (
          <button type="button" aria-haspopup="dialog" aria-expanded={maOpen} onClick={() => { setMaOpen(true); setPop(null); }}
            style={{ ...RESET, display: 'flex', alignItems: 'center', gap: 6, height: 36, padding: '0 10px', borderRadius: 8, fontSize: 14.5, fontWeight: 600 }}>
            <SlidersHorizontal size={17} />이동평균
          </button>
          )}
        </div>
      </div>

      <div ref={boxRef} className="select-none" style={{ position: 'relative', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {daily === undefined && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub, fontSize: 14 }}>불러오는 중…</div>}
        {daily === null && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub, fontSize: 14 }}>시세 이력을 받지 못했습니다</div>}
        {daily && g && (
          <svg width={W} height={H} role="img" aria-label={`${name} 봉 차트`} onPointerDown={handlers.down}
            style={{ position: 'absolute', left: 0, top: 0, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}>
            <defs>
              <clipPath id="msc-price"><rect x={0} y={priceTop} width={plotW} height={priceBottom - priceTop} /></clipPath>
            </defs>
            <rect x={0} y={0} width={W} height={H} fill={C.bg} />
            {/* 가로 눈금 · 세로 날짜 줄 */}
            {g.ticks.map((t) => <line key={`h${t.v}`} x1={0} x2={plotW} y1={t.y} y2={t.y} stroke={C.line} strokeWidth={1} />)}
            {Array.from({ length: count }, (_, j) => start + j).filter((i) => i % labelStep === 0).map((i) => {
              const x = xOf(i);
              return (
                <g key={`x${i}`}>
                  <line x1={x} x2={x} y1={priceTop} y2={priceBottom} stroke={C.line} strokeWidth={1} />
                  {hasVol && <line x1={x} x2={x} y1={volTop} y2={volBottom} stroke={C.line} strokeWidth={1} />}
                  {x > 16 && x < plotW - 16 && <text x={x} y={priceBottom + 14} textAnchor="middle" fill={C.sub} fontSize={10.5}>{labelOf(candles[i].d)}</text>}
                </g>
              );
            })}
            <line x1={plotW} x2={plotW} y1={0} y2={H} stroke={C.line2} strokeWidth={1} />
            <line x1={0} x2={W} y1={priceBottom} y2={priceBottom} stroke={C.line2} strokeWidth={1} />
            {selTicks ? selTicks.map((t) => <text key={`s${t.v}`} x={plotW + 8} y={t.y + 4} fill={t.color} fontSize={fitFs(t.label, 11)}>{t.label}</text>)
              : g.ticks.filter((t) => (avgY == null || Math.abs(t.y - avgY) > 20) && (priceY == null || Math.abs(t.y - priceY) > 20)).map((t) => <text key={`t${t.v}`} x={plotW + 8} y={t.y + 4} fill={C.sub} fontSize={fitFs(axText(t.v), 11)}>{axText(t.v)}</text>)}

            {/* 다른 통화·지수의 왼쪽 눈금(처음 나온 다른 단위) — 그 선의 색 */}
            {lineMode && altIt && selAx !== 'alt' && g.altTicks.map((t) => <text key={`a${t.v}`} x={4} y={t.y - 3} fill={altIt.color} fontSize={10}>{altText(t.v)}</text>)}

            <g clipPath="url(#msc-price)">
              {/* 이동평균 — 켜 둔 줄만(기간·굵기·색 = 이동평균선 설정) */}
              {!lineMode && mas.map((m, mi) => {
                if (!m) return null;
                let d = '';
                for (let i = Math.max(0, start - 1); i < Math.min(n, end + 1); i++) {
                  const v = m[i];
                  if (v == null) continue;
                  d += `${d ? 'L' : 'M'}${xOf(i).toFixed(1)} ${g.yOf(v).toFixed(1)}`;
                }
                return d ? <path key={`ma${mi}`} d={d} fill="none" stroke={maColor(ma[mi])} strokeWidth={maStrokeWidth(ma[mi].w)} /> : null;
              })}
              {/* 봉(시가·고가·저가가 없으면 종가 선) */}
              {ohlc && !lineMode ? Array.from({ length: count }, (_, j) => start + j).map((i) => {
                const k = candles[i];
                const prev = i > 0 ? candles[i - 1].c : k.o;
                const col = k.c > k.o ? C.up : k.c < k.o ? C.down : k.c >= prev ? C.up : C.down;
                const x = xOf(i), yo = g.yOf(k.o), yc = g.yOf(k.c);
                return (
                  <g key={`c${i}`}>
                    <line x1={x} x2={x} y1={g.yOf(k.h)} y2={g.yOf(k.l)} stroke={col} strokeWidth={1} />
                    <rect x={x - bw / 2} y={Math.min(yo, yc)} width={bw} height={Math.max(1, Math.abs(yo - yc))} fill={col} />
                  </g>
                );
              }) : (() => {
                // 비교(lineMode)에서 고른 선 = 굵게 + 빛 · 나머지 = 가늘고 흐리게(시안 B)
                const d = Array.from({ length: count }, (_, j) => start + j).map((i, j) => `${j ? 'L' : 'M'}${xOf(i).toFixed(1)} ${g.yOf(candles[i].c).toFixed(1)}`).join('');
                const on = lineMode && selKey === -1;
                return (
                  <>
                    {on && <path d={d} fill="none" stroke={C.text} strokeWidth={7} strokeOpacity={0.3} strokeLinejoin="round" />}
                    <path d={d} fill="none" stroke={C.text} strokeWidth={!lineMode || plain ? 1.6 : on ? 2.8 : 1.2} strokeOpacity={lineMode && !on && !plain ? 0.28 : 1} strokeLinejoin="round" />
                  </>
                );
              })()}
              {/* 비교 선 — 종가를 잇는 선(지수 = 점선) */}
              {lineMode && cmpLive.map((it, si) => {
                const d = valsPath(cmpVals[si], g.ys[si]);
                const on = si === extAt;
                return d ? (
                  <g key={it.key}>
                    {on && <path d={d} fill="none" stroke={it.color} strokeWidth={7} strokeOpacity={0.35} strokeLinejoin="round" />}
                    <path d={d} fill="none" stroke={it.color} strokeWidth={plain ? 1.6 : on ? 2.8 : 1.2} strokeOpacity={on || plain ? 1 : 0.28} strokeLinejoin="round" strokeDasharray={it.dash ? '5 4' : undefined} />
                  </g>
                ) : null;
              })}
              {/* 평균단가 선 */}
              {avgY != null && <line x1={0} x2={plotW} y1={avgY} y2={avgY} stroke="#93c5fd" strokeOpacity={0.7} strokeWidth={1} />}
            </g>

            {/* 매수 ▲ · 매도 ▼ 깃발 — 매매 가격 자리 */}
            {showMarks && dots.filter((t) => t.i >= start && t.i < end).map((t) => (
              <TradeMarkShape key={t.key} cx={xOf(t.i)} cy={g.yOf(t.y)} side={t.m.side} onPick={(el) => pick(t, el)} />
            ))}

            {cmpTags.map(({ it, y }) => {
              const w = textW(it.short, 10.5) + 10;
              const yy = Math.max(priceTop + 10, Math.min(priceBottom - 10, y));
              return (
                <g key={`tag-${it.key}`} pointerEvents="none">
                  <rect x={plotW - w - 3} y={yy - 8} width={w} height={16} rx={4} fill={it.color} />
                  <text x={plotW - 3 - w / 2} y={yy + 3.5} textAnchor="middle" fill="#111827" fontSize={10.5} fontWeight={700}>{it.short}</text>
                </g>
              );
            })}

            {/* 보이는 구간 최고·최저(키움 차트처럼 — 사용자 요청 2026-12-14): 최고 값(날짜), 기준가 대비 % · 최저 값(날짜), 기준가 대비 % · 고점 대비 %(최고점에서 최저점까지)
                기준가 = ref(오른쪽 끝이 마지막 봉이면 현재가 · 옮겼으면 보이는 마지막 봉 종가) · 글이 그림 밖·단추 밑으로 가지 않게 자리·크기를 고른다 */}
            {xm && (() => {
              // 시안 B(사용자 확정 2026-12-20): 최고·최저 점에 동그라미 + 짧은 선으로 이은 두 줄 글(검은 테두리) — 단추·그림 끝에 걸리면 점 위·아래로 옮기고 점에서 떼지 않는다
              const rt = extremeRates(xm.e.hi.v, xm.e.lo.v, xm.r);
              const refWord = end >= n ? '현재가' : '끝 종가';
              const btnR = marksAll.length > 0 && !noTrade ? 158 : BTN_RIGHT;
              const topMin = priceTop + (lineMode ? 46 : 20), LH = 14, LEAD = 16;
              const tagBoxes = cmpTags.map(({ it, y }) => {
                const w = textW(it.short, 10.5) + 10, yy = Math.max(priceTop + 10, Math.min(priceBottom - 10, y));
                return { x0: plotW - w - 3, x1: plotW - 3, y0: yy - 8, y1: yy + 8 };
              });
              return [['hi', xm.e.hi, C.up], ['lo', xm.e.lo, C.down]].map(([kd, e, base]) => {
                const col = xm.dot || base;
                const x = xOf(e.i), y = xm.yf(e.v);
                const date = ymd(candles[e.i].d);
                const pct = sPct(kd === 'hi' ? rt.hi : rt.lo);
                const drop = kd === 'lo' && rt.drop != null && e.i !== xm.e.hi.i ? `고점 대비 ${sPct(rt.drop)}` : '';
                const l1 = `${xm.tag}${kd === 'hi' ? '최고 ' : '최저 '}${xm.fmt(e.v)}`;
                const l2 = `${date} · ${kd === 'hi' ? `${refWord} 대비` : '저점 대비'} ${pct}`;
                let lines = drop ? [l1, `${l2} · ${drop}`] : [l1, l2];
                const maxW = plotW - 24;
                let fs = 11;
                const wOf = (ls, f) => Math.max(...ls.map((t) => textW(t, f)));
                if (drop && wOf(lines, fs) > maxW * 0.7) lines = [l1, l2, drop];
                if (wOf(lines, fs) > maxW) fs = Math.max(9, fs * maxW / wOf(lines, fs));
                const w = wOf(lines, fs), nl = lines.length, h = (nl - 1) * LH;
                let side = x < plotW * 0.5 ? 1 : -1;
                if (side === 1 && x + LEAD + w > plotW - 4) side = -1;
                if (side === -1 && x - LEAD - w < 4) side = 1;
                let lx = x + side * LEAD;
                const sh = side === 1 ? Math.max(0, lx + w - (plotW - 4)) : -Math.max(0, 4 - (lx - w));
                lx -= sh;
                const x0 = side === 1 ? lx : lx - w, x1 = x0 + w;
                // 첫 줄 바탕선 자리 — 점 옆 가운데 · 옆으로 밀렸으면 점 위(최저)·아래(최고)
                const above = y - 18 - h, below = y + 26;
                let ly = sh !== 0 ? (kd === 'lo' ? above : below) : y + 4 - h / 2;
                const hitBtn = (yy) => x0 < btnR && yy + h + 4 > priceBottom - 42;
                // 선 끝 이름표(cmpTags)와 겹치지 않게
                const hitTag = (yy) => tagBoxes.some((b) => x1 > b.x0 && x0 < b.x1 && yy + h + 4 > b.y0 && yy - 12 < b.y1);
                const fits = (yy) => yy - 11 >= topMin && yy + h + 4 <= priceBottom && !hitBtn(yy) && !hitTag(yy);
                if (kd === 'lo' && y > priceBottom - 46 && sh === 0) ly = above;   // 단추 줄 높이의 최저 = 점 위로
                const steps = [0, 1, 2, 3, 4].map((k) => k * 16);
                const ups = steps.map((d) => above - d), downs = steps.map((d) => below + d);
                if (!fits(ly)) ly = (kd === 'lo' ? [...ups, y + 4 - h / 2, ...downs] : [y + 4 - h / 2, ...downs, ...ups]).find(fits) ?? (kd === 'lo' ? Math.max(topMin + 11, Math.min(above, priceBottom - 46 - h)) : Math.max(topMin + 11, Math.min(below, priceBottom - h - 4)));
                // 이음 선 = 점 → 글 상자의 가장 가까운 곳(조금 띄움)
                const bx0 = x0 - 3, bx1 = x1 + 3, by0 = ly - 13, by1 = ly + h + 4;
                const ex = Math.max(bx0, Math.min(bx1, x)), ey = Math.max(by0, Math.min(by1, y));
                const tx = side === 1 ? x0 : x1;
                return (
                  <g key={kd} pointerEvents="none" data-ext={kd}>
                    {Math.hypot(ex - x, ey - y) > 6 && <line x1={x} y1={y} x2={ex} y2={ey} stroke={col} strokeWidth={1.2} />}
                    <circle cx={x} cy={y} r={9} fill={col} fillOpacity={0.22} />
                    <circle cx={x} cy={y} r={4.5} fill={col} stroke={C.bg} strokeWidth={1.5} />
                    {lines.map((t, li) => (
                      <text key={li} x={tx} y={ly + li * LH} textAnchor={side === 1 ? 'start' : 'end'} fill={col} fontSize={fs} fontWeight={li ? 400 : 700}
                        stroke={C.bg} strokeWidth={3.5} paintOrder="stroke" strokeLinejoin="round">{t}</text>
                    ))}
                  </g>
                );
              });
            })()}

            {/* 오른쪽 가격표 */}
            {avgY != null && <AxisTag x={plotW} y={avgY} lines={['평균단가', px(avg)]} bg={AVG_BG} />}
            {showAvg && avg > 0 && (g.pin === 'top' || g.pin === 'bottom') && (
              <AxisTag x={plotW} y={g.pin === 'top' ? priceTop + 17 : priceBottom - 17} lines={[`평균단가 ${g.pin === 'top' ? '▲' : '▼'}`, px(avg)]} bg={AVG_BG} />
            )}
            {priceY != null && !selTicks && (
              <AxisTag x={plotW} y={Math.max(priceTop + 15, Math.min(priceBottom - 15, priceY))} lines={isPct ? [sPct(mePct(tagV)), tickText(tagV)] : tagChg != null && Number.isFinite(tagChg) ? [tickText(tagV), `${FMT_PCT.format(tagChg)}%`] : [tickText(tagV)]} bg={(isPct ? mePct(tagV) : tagChg) > 0 ? C.up : (isPct ? mePct(tagV) : tagChg) < 0 ? C.down : '#52525b'} />
            )}

            {/* 거래량 */}
            {hasVol && (
              <g>
                <line x1={0} x2={W} y1={volTop - VOL_HEAD} y2={volTop - VOL_HEAD} stroke={C.line2} strokeWidth={1} />
                <text x={10} y={volTop - VOL_HEAD + 15} fill={C.sub} fontSize={12}>{ck && ck.v > 0 ? <>거래량 <tspan fill={C.text} fontWeight={700}>{FMT_INT.format(ck.v)}</tspan></> : '거래량'}</text>
                {g.vticks.map((t) => (
                  <g key={`v${t.v}`}>
                    <line x1={0} x2={plotW} y1={t.y} y2={t.y} stroke={C.line} strokeWidth={1} />
                    <text x={plotW + 6} y={t.y + 4} fill={C.sub} fontSize={fitFs(FMT_INT.format(t.v), 10.5)}>{FMT_INT.format(t.v)}</text>
                  </g>
                ))}
                {Array.from({ length: count }, (_, j) => start + j).map((i) => {
                  const k = candles[i];
                  if (!(k.v > 0)) return null;
                  const prev = i > 0 ? candles[i - 1].c : k.o;
                  const col = k.c > k.o ? C.up : k.c < k.o ? C.down : k.c >= prev ? C.up : C.down;
                  const y = g.vy(k.v);
                  return <rect key={`v${i}`} x={xOf(i) - bw / 2} y={y} width={bw} height={Math.max(1, volBottom - y)} fill={col} />;
                })}
                {candles[end - 1]?.v > 0 && (
                  <AxisTag x={plotW} y={Math.max(volTop + 9, Math.min(volBottom - 9, g.vy(candles[end - 1].v)))} lines={[FMT_INT.format(candles[end - 1].v)]} bg="#52525b" />
                )}
              </g>
            )}

            {/* 십자선 — 그날 종가 자리(가로) · 날짜(세로) · 오른쪽 종가 표 · 아래 날짜 표 */}
            {ck && (
              <g pointerEvents="none">
                <line x1={cx} x2={cx} y1={priceTop} y2={priceBottom} stroke={CROSS_LINE} strokeWidth={1} />
                {hasVol && <line x1={cx} x2={cx} y1={volTop - VOL_HEAD} y2={volBottom} stroke={CROSS_LINE} strokeWidth={1} />}
                {cy >= priceTop && cy <= priceBottom && <line x1={0} x2={plotW} y1={cy} y2={cy} stroke={CROSS_LINE} strokeWidth={1} />}
                <AxisTag x={plotW} y={Math.max(priceTop + 9, Math.min(priceBottom - 9, cy))} lines={[isPct ? sPct(mePct(ck.c)) : tickText(ck.c)]} bg={CROSS_TAG} fg="#111827" />
                <rect x={Math.max(0, Math.min(plotW - cDateW, cx - cDateW / 2))} y={priceBottom + 2} width={cDateW} height={16} rx={3} fill={CROSS_TAG} />
                <text x={Math.max(cDateW / 2, Math.min(plotW - cDateW / 2, cx))} y={priceBottom + 14} textAnchor="middle" fill="#111827" fontSize={11} fontWeight={700}>{cDate}</text>
              </g>
            )}
          </svg>
        )}
        {daily && g && (
          <>
            {lineMode ? (
              <div role="group" aria-label="최고·최저를 볼 선" data-cmp-legend
                style={{ position: 'absolute', left: 6, top: priceTop - 2, display: 'flex', alignItems: 'center', columnGap: 4, rowGap: 1, fontSize: 11, maxWidth: plotW - 12, flexWrap: 'wrap', textAlign: 'left' }}>
                {[{ key: '', si: -1, color: C.text, dash: false, label: retShortName('c', code, name), val: candles[cmpAt] ? (isPct ? sPct(mePct(candles[cmpAt].c)) || '-' : px(candles[cmpAt].c)) : '-' },
                  ...cmpLive.map((it, si) => ({ key: it.key, si, color: it.color, dash: it.dash, label: it.short, val: isPct ? sPct(pctFrom(cmpVals[si][cmpAt], g.bs[si])) || '-' : cmpFmt(it, cmpVals[si][cmpAt]) }))].map((o) => {
                  const on = o.si === selKey;
                  return (
                    <button key={o.key || 'me'} type="button" aria-pressed={on} onClick={() => { setExtSel(on ? -2 : o.si); setPop(null); }}
                      style={{ ...RESET, display: 'flex', alignItems: 'center', gap: 4, padding: '2px 5px', borderRadius: 5, color: o.color, background: on ? C.card : 'transparent', boxShadow: on ? `inset 0 0 0 1px ${o.color}` : 'none' }}>
                      <span style={{ width: 10, height: 0, borderTop: `2px ${o.dash ? 'dashed' : 'solid'} ${o.color}` }} />{o.label} <b>{o.val}</b>
                    </button>
                  );
                })}
              </div>
            ) : (
            <button type="button" aria-label="이동평균선 설정" onClick={() => { setMaOpen(true); setPop(null); }}
              style={{ ...RESET, position: 'absolute', left: 6, top: priceTop - 2, display: 'flex', alignItems: 'center', gap: 8, padding: '2px 4px', fontSize: 11, maxWidth: plotW - 12, flexWrap: 'wrap' }}>
              {onLines.map(({ l, i }) => (
                <span key={i} style={{ display: 'flex', alignItems: 'center', gap: 3, color: maColor(l) }}>
                  <span style={{ width: 9, height: Math.max(2, Math.round(maStrokeWidth(l.w))), background: maColor(l), borderRadius: 1 }} />{l.n}
                </span>
              ))}
              {adjusted && <span style={{ padding: '0 5px', borderRadius: 4, border: `1px solid ${C.line2}`, color: C.sub }}>수정주가</span>}
            </button>
            )}
            <div style={{ position: 'absolute', left: 6, top: priceBottom - 40, display: 'flex', gap: 4 }}>
              <button type="button" aria-label="확대" title="확대" onClick={() => zoom(1 / 1.5)} style={roundBtn}><Plus size={20} /></button>
              <button type="button" aria-label="축소" title="축소" onClick={() => zoom(1.5)} style={roundBtn}><Minus size={20} /></button>
              <button type="button" aria-label={showMarks ? '매수·매도 숨기기' : '매수·매도 보기'} title={showMarks ? '매수·매도 숨기기' : '매수·매도 보기'} aria-pressed={showMarks} onClick={() => { setShowMarks((v) => !v); setPop(null); }}
                style={{ ...roundBtn, color: showMarks ? C.text : C.sub, opacity: showMarks ? 1 : 0.55 }}><Flag size={19} /></button>
              {marksAll.length > 0 && !noTrade && (
                <button type="button" aria-label="매매 내역" title="매매 내역" onClick={() => { setTrade({ m: null }); setPop(null); }} style={roundBtn}><List size={19} /></button>
              )}
            </div>
          </>
        )}
        {ck && (
          <div role="status" aria-live="polite"
            style={{ position: 'absolute', top: priceTop + 24, left: cx > plotW / 2 ? 8 : undefined, right: cx > plotW / 2 ? undefined : AX + 8, width: 164, padding: '7px 10px 8px', borderRadius: 10,
              background: C.sheet, border: `1px solid ${C.line2}`, boxShadow: '0 4px 14px rgba(0,0,0,0.28)', fontSize: 12.5, pointerEvents: 'none', zIndex: 2 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 4 }}>
              <span style={{ fontWeight: 700, ...ELLIPSIS }}>{candleDateLabel(ck, unit)}</span>
              <button type="button" aria-label="십자선 닫기" onClick={() => setCross(null)}
                style={{ ...RESET, pointerEvents: 'auto', width: 30, height: 26, marginRight: -6, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub }}><X size={16} /></button>
            </div>
            {!lineMode && !closeOnly && [['시가', ck.o], ['고가', ck.h], ['저가', ck.l]].map(([l, v]) => ohlcRow(l, cFlat ? 0 : v, false))}
            {ohlcRow(adjusted ? '종가(수정주가)' : '종가', ck.c, true)}
            {cChg != null && (
              <div style={{ textAlign: 'right', fontWeight: 600, color: tone(cChg) }}>{`${cChg > 0 ? '+' : ''}${FMT_PCT.format(cChg)}%`}</div>
            )}
            {isPct && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, lineHeight: '19px', marginTop: 3 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: C.sub, minWidth: 0, ...ELLIPSIS }}>
                  <span style={{ flex: 'none', width: 8, height: 8, borderRadius: 4, background: C.text }} />{retShortName('c', code, name)}
                </span>
                <span style={{ flex: 'none', fontWeight: 600, color: tone(mePct(ck.c)) }}>{sPct(mePct(ck.c)) || '-'}</span>
              </div>
            )}
            {lineMode && cmpLive.map((it, si) => (
              <div key={it.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, lineHeight: '19px' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: C.sub, minWidth: 0, ...ELLIPSIS }}>
                  <span style={{ flex: 'none', width: 8, height: 8, borderRadius: 4, background: it.color }} />{it.short}
                </span>
                <span style={{ flex: 'none', fontWeight: 600, color: isPct ? tone(pctFrom(cmpVals[si][cross], g.bs[si])) : undefined }}>{isPct ? sPct(pctFrom(cmpVals[si][cross], g.bs[si])) || '-' : cmpFmt(it, cmpVals[si][cross])}</span>
              </div>
            ))}
            {hasVol && (
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 6, lineHeight: '19px' }}>
                <span style={{ color: C.sub }}>거래량</span>
                <span>{ck.v > 0 ? FMT_INT.format(ck.v) : '-'}</span>
              </div>
            )}
            {!lineMode && onLines.length > 0 && <div style={{ height: 1, background: C.line, margin: '5px 0' }} />}
            {!lineMode && onLines.map(({ l, i }) => {
              const v = mas[i] ? mas[i][cross] : null;
              return (
                <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, lineHeight: '18px' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: C.sub }}>
                    <span style={{ width: 8, height: 8, borderRadius: 4, background: maColor(l) }} />{`이평 ${l.n}`}
                  </span>
                  <span>{v != null ? px(v) : '-'}</span>
                </div>
              );
            })}
          </div>
        )}
        {pop && <TradeMarkPop pop={pop} onClose={() => setPop(null)} acct={!!multiAcct} onQty={noTrade ? null : (m) => { setTrade({ m }); setPop(null); }} />}
      </div>

      <div style={{ flex: 'none', display: 'flex', alignItems: 'center', padding: '10px 14px calc(10px + env(safe-area-inset-bottom, 0px))', borderTop: `1px solid ${C.line}` }}>
        <div style={{ display: 'flex', gap: 2, padding: 3, borderRadius: 20, background: C.chip }}>
          {MOBILE_CHART_UNITS.map(([k, l]) => (
            <button key={k} type="button" aria-pressed={unit === k} onClick={() => setUnit(k)} style={chip(unit === k)}>{l}</button>
          ))}
        </div>
        <button type="button" data-range-open aria-pressed={!!rng} aria-label="기간 직접 선택" disabled={!n} onClick={openRange}
          style={{ ...chip(!!rng), marginLeft: 8, border: `1px solid ${rng ? C.text : C.line2}`, opacity: n ? 1 : 0.4, whiteSpace: 'nowrap' }}>
          {rng ? `${ymd(rng.from)}~${rng.to ? ymd(rng.to) : '최근'}` : '직접'}
        </button>
      </div>
      {rangeDraft && (
        <div role="dialog" aria-modal="true" aria-label="기간 직접 선택" onClick={(e) => { if (e.target === e.currentTarget) setRangeDraft(null); }}
          style={{ position: 'absolute', inset: 0, zIndex: 40, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', background: 'rgba(0,0,0,0.45)' }}>
          <div style={{ background: C.sheet, borderRadius: '16px 16px 0 0', borderTop: `1px solid ${C.line}`, padding: '16px 18px calc(16px + env(safe-area-inset-bottom, 0px))', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 17, fontWeight: 700 }}>기간 직접 선택</span>
              <button type="button" aria-label="닫기" onClick={() => setRangeDraft(null)} style={{ ...RESET, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub }}><X size={20} /></button>
            </div>
            {[['from', '시작일'], ['to', '종료일']].map(([k, l]) => (
              <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ flex: 'none', width: 52, fontSize: 15, color: C.sub }}>{l}</span>
                <input type="date" value={rangeDraft[k]} min={earliest || undefined} max={latest || undefined} aria-label={l}
                  onChange={(e) => setRangeDraft({ ...rangeDraft, [k]: e.target.value, err: '' })}
                  style={{ flex: 1, minWidth: 0, height: 44, padding: '0 12px', borderRadius: 10, border: `1px solid ${C.line2}`, background: C.card, color: C.text, fontSize: 16, colorScheme: C.scheme === 'light' ? 'light' : 'dark' }} />
                {k === 'to' && (
                  <button type="button" aria-pressed={!rangeDraft.to} onClick={(e) => { e.preventDefault(); setRangeDraft({ ...rangeDraft, to: '', err: '' }); }}
                    style={{ ...RESET, flex: 'none', height: 44, padding: '0 12px', borderRadius: 10, border: `1px solid ${!rangeDraft.to ? C.text : C.line2}`, background: !rangeDraft.to ? C.pill : 'transparent', color: C.text, fontSize: 14, fontWeight: !rangeDraft.to ? 700 : 500 }}>최근까지</button>
                )}
              </label>
            ))}
            {earliest && <div style={{ fontSize: 12.5, color: C.sub }}>자료 {earliest.replace(/-/g, '.')} ~ {latest.replace(/-/g, '.')}</div>}
            {rangeDraft.err && <div role="alert" style={{ fontSize: 13.5, color: C.up }}>{rangeDraft.err}</div>}
            <div style={{ display: 'flex', gap: 10, marginTop: 2 }}>
              <button type="button" onClick={() => { setRangeDraft(null); if (rng) { setRng(null); setView({ count: VIEW0, end: null }); setPop(null); setCross(null); } }}
                style={{ ...RESET, flex: 1, height: 46, borderRadius: 12, border: `1px solid ${C.line2}`, color: C.text, fontSize: 15.5, fontWeight: 600 }}>{rng ? '해제' : '취소'}</button>
              <button type="button" onClick={applyRange} style={{ ...RESET, flex: 1, height: 46, borderRadius: 12, background: C.text, color: C.bg, fontSize: 15.5, fontWeight: 700 }}>적용</button>
            </div>
          </div>
        </div>
      )}
      {maOpen && <MaSheet lines={ma} setLines={setMa} C={C} onClose={() => setMaOpen(false)} />}
      {cmpOpen && <CmpSheet cmp={cmp} setCmp={setCmp} selfCode={selfCode} feed={cmpFeed} C={C} onClose={() => { setCmpOpen(false); setCross(null); }} />}
      {menuOpen && Array.isArray(menu) && (
        <div onClick={() => setMenuOpen(false)} style={{ position: 'absolute', inset: 0, zIndex: 35 }}>
          <div role="menu" aria-label="더보기" onClick={(e) => e.stopPropagation()}
            style={{ position: 'absolute', top: 50, right: 8, minWidth: 160, padding: '6px 0', borderRadius: 12, background: C.sheet, border: `1px solid ${C.line2}`, boxShadow: '0 8px 24px rgba(0,0,0,0.3)' }}>
            {menu.map((m) => (
              <button key={m.label} type="button" role="menuitem" onClick={() => { setMenuOpen(false); m.onClick?.(); }}
                style={{ ...RESET, display: 'block', width: '100%', textAlign: 'left', padding: '12px 18px', fontSize: 15 }}>{m.label}</button>
            ))}
          </div>
        </div>
      )}
      {trade && tradeView && (
        <MobileTradeSheet C={C} name={name} acctName={acct && acct.name ? String(acct.name) : ''} market={market} view={tradeView} focus={tradeFocus}
          hideAmounts={hideAmounts} onClose={() => setTrade(null)} />
      )}
    </div>
  );
}

// 기간 칸 — − n + · 숫자를 눌러 바로 적기(글자 16px — 아이폰이 칸을 누를 때 화면을 키우지 않게) · 칸을 떠나거나 Enter면 적용.
function PeriodStepper({ value, onChange, C, label, dim }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => { setDraft(String(value)); }, [value]);
  const commit = () => {
    const v = clampMaPeriod(draft, value);
    setDraft(String(v));
    if (v !== value) onChange(v);
  };
  const btn = { ...RESET, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.text };
  return (
    <div style={{ display: 'flex', alignItems: 'center', border: `1px solid ${C.line2}`, borderRadius: 8, overflow: 'hidden', opacity: dim ? 0.55 : 1 }}>
      <button type="button" aria-label={`${label} 줄이기`} disabled={value <= MOBILE_MA_MIN} onClick={() => onChange(Math.max(MOBILE_MA_MIN, value - 1))} style={btn}><Minus size={16} /></button>
      <input value={draft} inputMode="numeric" pattern="[0-9]*" aria-label={`${label} 기간`}
        onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
        onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        style={{ width: 48, height: 36, textAlign: 'center', fontSize: 16, fontWeight: 600, border: 0, borderLeft: `1px solid ${C.line2}`, borderRight: `1px solid ${C.line2}`, background: 'transparent', color: C.text, outline: 'none', padding: 0, fontFamily: 'inherit' }} />
      <button type="button" aria-label={`${label} 늘리기`} disabled={value >= MOBILE_MA_MAX} onClick={() => onChange(Math.min(MOBILE_MA_MAX, value + 1))} style={btn}><Plus size={16} /></button>
    </div>
  );
}

// 이동평균선 설정 창(M-STOCK 「주가이동평균」처럼) — 줄마다 켜기 · 기간 · 굵기(1·2·3) · 색 · 초기화. 바꾸면 바로 차트에(이 기기에 저장).
function MaSheet({ lines, setLines, C, onClose }) {
  const [colorAt, setColorAt] = useState(-1);
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  const patch = (i, p) => setLines((prev) => prev.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const head = { ...RESET, height: 34, display: 'flex', alignItems: 'center', gap: 5, padding: '0 10px', borderRadius: 8, fontSize: 14, color: C.text };
  return (
    <div role="dialog" aria-modal="true" aria-label="이동평균선" onClick={onClose}
      style={{ position: 'absolute', inset: 0, zIndex: 40, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', background: C.overlay }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: C.sheet, color: C.text, borderRadius: '16px 16px 0 0', maxHeight: '88%', display: 'flex', flexDirection: 'column', boxShadow: '0 -6px 24px rgba(0,0,0,0.25)' }}>
        <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 4, padding: '12px 8px 10px 18px', borderBottom: `1px solid ${C.line}` }}>
          <span style={{ flex: 1, fontSize: 17, fontWeight: 700 }}>이동평균선</span>
          <button type="button" onClick={() => { setLines(MOBILE_MA_DEFAULT); setColorAt(-1); }} style={head}><RotateCcw size={15} />초기화</button>
          <button type="button" aria-label="닫기" onClick={onClose} style={{ ...head, width: 40, padding: 0, justifyContent: 'center' }}><X size={20} /></button>
        </div>
        <div style={{ overflowY: 'auto', padding: '2px 14px calc(16px + env(safe-area-inset-bottom, 0px))' }}>
          {lines.map((l, i) => {
            const col = maColorOf(l, C.scheme);
            const label = `${i + 1}번째 선`;
            return (
              <div key={i} style={{ borderBottom: i < lines.length - 1 ? `1px solid ${C.line}` : 'none', padding: '10px 0' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button type="button" role="checkbox" aria-checked={l.on} aria-label={`${label}(${l.n}) 보이기`} onClick={() => patch(i, { on: !l.on })}
                    style={{ ...RESET, flex: 'none', width: 28, height: 28, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center',
                      background: l.on ? C.text : 'transparent', color: C.bg, border: `1.5px solid ${l.on ? C.text : C.line2}` }}>
                    {l.on && <Check size={17} strokeWidth={3} />}
                  </button>
                  <PeriodStepper value={l.n} onChange={(v) => patch(i, { n: v })} C={C} label={label} dim={!l.on} />
                  <button type="button" aria-label={`${label} 굵기 ${l.w}`} onClick={() => patch(i, { w: (l.w % 3) + 1 })}
                    style={{ ...RESET, flex: 'none', height: 38, minWidth: 64, padding: '0 8px', display: 'flex', alignItems: 'center', gap: 6, borderRadius: 8, border: `1px solid ${C.line2}`, fontSize: 13.5, opacity: l.on ? 1 : 0.55 }}>
                    {`${l.w}px`}<span style={{ width: 20, height: Math.max(1, Math.round(maStrokeWidth(l.w))), background: C.text, borderRadius: 1 }} />
                  </button>
                  <button type="button" aria-label={`${label} 색`} aria-expanded={colorAt === i} onClick={() => setColorAt(colorAt === i ? -1 : i)}
                    style={{ ...RESET, flex: 'none', marginLeft: 'auto', width: 32, height: 32, borderRadius: 16, background: col, opacity: l.on ? 1 : 0.55, boxShadow: colorAt === i ? `0 0 0 2px ${C.sheet}, 0 0 0 4px ${C.text}` : 'none' }} />
                </div>
                {colorAt === i && (
                  <div role="radiogroup" aria-label={`${label} 색 고르기`} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, padding: '12px 0 2px 36px' }}>
                    {MOBILE_MA_COLORS.map((c, ci) => (
                      <button key={ci} type="button" role="radio" aria-checked={l.color === ci} aria-label={`색 ${ci + 1}`} onClick={() => { patch(i, { color: ci }); setColorAt(-1); }}
                        style={{ ...RESET, width: 30, height: 30, borderRadius: 15, background: C.scheme === 'light' ? c[1] : c[0], boxShadow: l.color === ci ? `0 0 0 2px ${C.sheet}, 0 0 0 4px ${C.text}` : 'none' }} />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// 「비교」 창 — 시장 지수(KOSPI·S&P500·NASDAQ 켜기) · 비교 종목(켜기·✕ 빼기 · 4개까지) · 찾기(이름·코드 — 비면 보유 종목 · 펀드 제외).
// 고른 것은 이 기기 저장소 한 칸(useMobileChartCmp — 모든 종목 차트 공용). 시세를 못 받은 줄은 「시세 없음」.
const CMP_FIND_MK = ['kr', 'us'];
function CmpSheet({ cmp, setCmp, selfCode, feed, C, onClose }) {
  const [q, setQ] = useState('');
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  const { hits, loading } = useStockHits(q, { enabled: true, markets: CMP_FIND_MK, limit: 20 });
  const heldAll = useHeldStocks();
  const codeKey = (c) => String(c || '').trim().toUpperCase();
  const findList = (q.trim() ? hits : heldAll).filter((h) => h && h.code && h.mk !== 'fund' && codeKey(h.code) !== selfCode).slice(0, 40);
  const have = new Set(cmp.st.map((s) => s.code));
  const full = cmp.st.length >= MOBILE_CMP_MAX;
  const flipIdx = (id) => setCmp((p) => ({ ...p, idx: p.idx.includes(id) ? p.idx.filter((x) => x !== id) : [...p.idx, id] }));
  const add = (h) => setCmp((p) => (p.st.length >= MOBILE_CMP_MAX ? p : { ...p, st: [...p.st, { code: codeKey(h.code), name: h.name || codeKey(h.code), mk: h.mk === 'us' ? 'us' : 'kr', on: true }] }));
  const remove = (c) => setCmp((p) => ({ ...p, st: p.st.filter((s) => s.code !== c) }));
  const flipSt = (c) => setCmp((p) => ({ ...p, st: p.st.map((s) => (s.code === c ? { ...s, on: !s.on } : s)) }));
  const sw = (on, color) => (
    <span aria-hidden="true" style={{ width: 34, height: 20, borderRadius: 10, background: on ? color : C.line2, position: 'relative', transition: 'background .15s' }}>
      <span style={{ position: 'absolute', top: 2, left: on ? 16 : 2, width: 16, height: 16, borderRadius: 8, background: '#ffffff', transition: 'left .15s' }} />
    </span>
  );
  return (
    <div role="dialog" aria-modal="true" aria-label="비교 종목 고르기" onClick={onClose}
      style={{ position: 'absolute', inset: 0, zIndex: 40, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', background: C.overlay }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: C.sheet, color: C.text, borderRadius: '16px 16px 0 0', height: '82%', display: 'flex', flexDirection: 'column', boxShadow: '0 -6px 24px rgba(0,0,0,0.25)' }}>
        <div style={{ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 12px 6px 16px' }}>
          <span style={{ fontSize: 17, fontWeight: 700 }}>비교</span>
          <button type="button" aria-label="닫기" onClick={onClose} style={{ ...RESET, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub }}><X size={20} /></button>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', padding: '0 16px calc(14px + env(safe-area-inset-bottom, 0px))', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div role="group" aria-label="시장 지수" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600, color: C.sub }}>시장 지수</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {MOBILE_CMP_INDEX.map(([id, label, , color]) => {
                const on = cmp.idx.includes(id);
                const bad = on && feed[`i:${id}`] === null;
                return (
                  <button key={id} type="button" role="switch" aria-checked={on} onClick={() => flipIdx(id)}
                    style={{ ...RESET, height: 34, display: 'flex', alignItems: 'center', gap: 7, padding: '0 12px', borderRadius: 17, border: `1px solid ${on ? color : C.line}`, background: on ? C.pill : 'transparent', color: on ? C.text : C.sub, fontSize: 13.5, fontWeight: on ? 700 : 500 }}>
                    <span aria-hidden="true" style={{ flex: 'none', width: 14, height: 0, borderTop: `2px dashed ${color}`, opacity: on ? 1 : 0.4 }} />
                    {label}{bad ? ' · 시세 없음' : ''}
                  </button>
                );
              })}
            </div>
          </div>
          <div role="group" aria-label="비교 종목" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600, color: C.sub }}>{`비교 종목 ${cmp.st.length}/${MOBILE_CMP_MAX}`}</span>
            {cmp.st.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', borderRadius: 10, border: `1px solid ${C.line}`, overflow: 'hidden' }}>
                {cmp.st.map((s, i) => {
                  const color = MOBILE_CMP_COLORS[i % MOBILE_CMP_COLORS.length];
                  const bad = s.on && feed[`s:${s.code}`] === null;
                  return (
                    <div key={s.code} data-cmp-row={s.code} style={{ minHeight: 46, display: 'flex', alignItems: 'center', gap: 8, padding: '0 4px 0 12px', borderTop: i ? `1px solid ${C.line}` : 'none' }}>
                      <span aria-hidden="true" style={{ flex: 'none', width: 10, height: 10, borderRadius: 5, background: color, opacity: s.on ? 1 : 0.4 }} />
                      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 600, color: s.on ? C.text : C.sub, ...ELLIPSIS }}>{s.name}</span>
                        <span style={{ fontSize: 11.5, color: C.sub, ...ELLIPSIS }}>{bad ? `${s.code} · 시세 없음` : s.code === selfCode ? `${s.code} · 이 종목` : s.code}</span>
                      </span>
                      <button type="button" role="switch" aria-checked={s.on} aria-label={`${s.name} 보이기`} onClick={() => flipSt(s.code)}
                        style={{ ...RESET, flex: 'none', width: 44, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{sw(s.on, color)}</button>
                      <button type="button" aria-label={`${s.name} 빼기`} title="빼기" onClick={() => remove(s.code)}
                        style={{ ...RESET, flex: 'none', width: 36, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub }}><X size={16} /></button>
                    </div>
                  );
                })}
              </div>
            )}
            <label style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 8, height: 42, padding: '0 12px', borderRadius: 10, border: `1px solid ${C.line2}`, background: C.card }}>
              <Search size={17} color={C.sub} />
              <input type="text" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="종목명 · 코드" aria-label="종목 찾기"
                style={{ flex: 1, minWidth: 0, height: 38, border: 'none', outline: 'none', background: 'transparent', color: C.text, fontSize: 16 }} />
              {q && <button type="button" aria-label="지우기" onClick={() => setQ('')} style={{ ...RESET, width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub }}><X size={15} /></button>}
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', margin: '0 -16px' }}>
              {!q.trim() && findList.length > 0 && <div style={{ padding: '2px 16px 6px', fontSize: 12.5, color: C.sub }}>보유 종목</div>}
              {findList.map((h) => {
                const c = codeKey(h.code);
                const on = have.has(c);
                const off = !on && full;
                return (
                  <button key={`${h.mk || ''}:${c}`} type="button" aria-pressed={on} disabled={off} onClick={() => (on ? remove(c) : add(h))}
                    style={{ ...RESET, width: '100%', minHeight: 48, display: 'flex', alignItems: 'center', gap: 10, padding: '6px 16px', borderTop: `1px solid ${C.line}`, textAlign: 'left', color: C.text, opacity: off ? 0.45 : 1, cursor: off ? 'default' : 'pointer' }}>
                    <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span style={{ fontSize: 14, fontWeight: 600, ...ELLIPSIS }}>{h.name || c}</span>
                      <span style={{ fontSize: 12, color: C.sub, ...ELLIPSIS }}>{c}</span>
                    </span>
                    <span aria-hidden="true" style={{ flex: 'none', width: 28, height: 28, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${on ? C.text : C.line2}`, background: on ? C.text : 'transparent', color: on ? C.bg : C.sub }}>
                      {on ? <Check size={16} /> : <Plus size={16} />}
                    </span>
                  </button>
                );
              })}
              {q.trim() && loading && findList.length === 0 && <div style={{ padding: '18px 16px', textAlign: 'center', color: C.sub, fontSize: 14 }}>찾는 중…</div>}
              {q.trim() && !loading && findList.length === 0 && <div style={{ padding: '18px 16px', textAlign: 'center', color: C.sub, fontSize: 14 }}>찾는 종목이 없습니다</div>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
