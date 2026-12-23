// @ts-nocheck
// 휴대폰 대시보드 「투자수익」 화면(사용자 요청 2026-12-03 — 미래에셋 MY자산 「투자수익」처럼 · 시안 승인 뒤 확정):
//   위 = PC 통합 「총자산현황 수익율」 차트(나의 기간 수익률 · 비교 지수 · 비교 종목 · 평가자산 · 투자원금 — 칸마다 켜고 끄기) ·
//   차트를 위로 밀면(또는 아래 손잡이) = PC 「평가액 추이」 표(일·주·월·년 수익).
// ⚠️ 숫자 계산 금지 — 행은 PC와 같은 함수(utils.buildIntChartRows · buildIntPeriodRows · buildIndexRates)로만 만든다.
//    여기서 하는 일은 고른 기간으로 자르기·그리기뿐이다(src/mobileView.ts 머리말 규약).
// 보기 설정(보일 선 · 기간 · 표 단위 · 표 펼침) = 이 기기 저장소 한 칸(hooks/useMobileView useMobileReturnPrefs) — 앱을 다시 열어도 마지막 상태.
// 사용자 요청 2026-12-19(모든 계좌 · 통합): ① (시안 C로 바뀜 — 아래) ② 비교 종목 = 「＋ 비교 종목」 찾기 창에서
//   넣고 빼기(PC 차트와 같은 compStocks — App handleAddCompStockCode·handleRemoveCompStockCode) ③ 보유 종목 매수·매도 깃발(PC 계좌 차트와 같은
//   compTradeDots · TradeMarkShape/TradeMarkPop — 계좌 = 그 계좌 매매 · 통합 = 모든 계좌) ④ 「직접」 종료일은 비워도 됨(= 최근까지)
//   ⑤ 구간 비교 = 마우스 끌기 · 두 손가락 · 「구간」 단추 뒤 한 손가락 끌기 → 그 구간의 수익률(mobileView.retRangeStats — PC 구간 선택과 같은 셈) · 「이 구간으로 보기」.
// 사용자 확정 2026-12-19 시안 C(위 칩 줄이 차트 자리를 먹는다): 위 칩 줄·왼쪽 위 이름 줄 없음 → 선 끝 색 이름표(mobileView.retShortName — 나의 수익률은 이름표 없이 끝값만 · KOSPI·티커·국내는 6글자) ·
//   고르기 = 머리 오른쪽 「⚙ N」 단추 하나(내 자산 · 시장 지수 · 비교 종목 찾기·빼기 · 매매 표시) · 매매·구간·기간 −/+ = 차트 아래 줄.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronUp, Plus, Minus, X, Check, Search, SlidersHorizontal } from 'lucide-react';
import { calcPeriodStart, buildIntChartRows, buildAcctChartRows, buildIndexRates, buildIntPeriodRows, periodRangeLabel } from '../utils';
import { niceTicks, compTradeDots, tradeMarksFor, rowExtremes } from '../watchlistChart';
import { detectMarket, fmtWatchPrice } from '../watchlistQuote';
import { TradeMarkShape, TradeMarkPop } from './TradeMarks';
import { ExtremeMarks } from './ExtremeMarks';
import { useStockHits, useHeldStocks } from './StockSuggest';
import {
  MASK, fmtWon, fmtSigned, fmtPct, fmtEokMan, fmtUsd, fmtUsdShort,
  MOBILE_RET_WINDOWS, MOBILE_RET_CUSTOM, MOBILE_RET_PERIODS, MOBILE_RET_INDEXES, retCompOn, retColor, retRangeStats, retShortName,
} from '../mobileView';
import { useMobileReturnPrefs } from '../hooks/useMobileView';

const RESET = { border: 0, margin: 0, padding: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' };
const ELLIPSIS = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
const AX = 60;            // 오른쪽 눈금 칸
const LEGEND_H = 12;      // 위 여백(선 이름은 선 끝 이름표 — 시안 C)
const X_ROW = 18;         // 아래 날짜 줄
const AMT_HEAD = 24;      // 「평가자산 · 투자원금」 줄
const CROSS_LINE = '#fb923c';
const CROSS_TAG = '#facc15';
const SHEET_CHART_H = 200;
const ROW_STEP = 120;     // 표는 120줄씩(더 보기)
const DOW = '일월화수목금토';

const ymd = (d) => (d ? `${d.slice(2, 4)}.${d.slice(5, 7)}.${d.slice(8, 10)}` : '');
const md = (d) => (d ? `${d.slice(5, 7)}.${d.slice(8, 10)}` : '');
const ym = (d) => (d ? `${d.slice(2, 4)}.${d.slice(5, 7)}` : '');
const dowOf = (d) => { const t = new Date(`${d}T12:00:00`); return Number.isNaN(t.getTime()) ? '' : DOW[t.getDay()]; };
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
// 색 위의 글자색 — 밝은 색이면 어두운 글자
const inkOn = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return '#ffffff';
  const v = parseInt(m[1], 16), r = (v >> 16) & 255, gg = (v >> 8) & 255, b = v & 255;
  return (0.299 * r + 0.587 * gg + 0.114 * b) / 255 > 0.6 ? '#0B1120' : '#ffffff';
};
// 선 끝 이름표 너비(글자 수로 어림 — 한글·한자 11px · 그 밖 6.6px)
const nameW = (t) => Array.from(String(t || '')).reduce((w, ch) => w + (ch.charCodeAt(0) > 0x2e80 ? 11 : 6.6), 10);

function AxisTag({ x, y, text, bg, fg = '#ffffff' }) {
  const h = 18, top = y - h / 2;
  return (
    <g pointerEvents="none">
      <path d={`M${x} ${y} L${x + 5} ${top} H${x + AX - 2} V${top + h} H${x + 5} Z`} fill={bg} />
      <text x={x + 8} y={top + 13} fill={fg} fontSize={Math.min(11.5, (AX - 12) / (String(text).length * 0.58))} fontWeight={700}>{text}</text>
    </g>
  );
}

// 오른쪽 가격표가 겹치지 않게 위아래로 민다(가까운 것끼리 최소 간격).
function spreadTags(tags, lo, hi, gap = 19) {
  const out = tags.filter((t) => fin(t.y)).map((t) => ({ ...t, y: Math.max(lo, Math.min(hi, t.y)) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < out.length; i++) if (out[i].y - out[i - 1].y < gap) out[i].y = out[i - 1].y + gap;
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i].y > hi) out[i].y = hi;
    if (i < out.length - 1 && out[i + 1].y - out[i].y < gap) out[i].y = out[i + 1].y - gap;
  }
  return out;
}

const pathOf = (vals, xOf, yOf) => {
  let d = '', pen = false;
  for (let i = 0; i < vals.length; i++) {
    const v = vals[i];
    if (!fin(v)) { pen = false; continue; }
    d += `${pen ? 'L' : 'M'}${xOf(i).toFixed(1)} ${yOf(v).toFixed(1)}`;
    pen = true;
  }
  return d;
};

// acct = 계좌 화면 「수익률」(사용자 요청 2026-12-15) { title, rows: App buildAcctChart 행(PC 계좌 차트와 같은 행), twr: 계좌 누적 TWR Map, usd: 해외 계좌 } —
//   있으면 그 계좌의 PC 계좌 차트(utils.buildAcctChartRows로 기간만 자름)만 그린다. 「평가액 추이」 표는 없다(PC 계좌 추이표는 다른 계산이라 같은 숫자를 보일 수 없다).
const FIND_MK = ['kr', 'us'];
const SEL_DIM = 0.6;

// trades = buildTradeMarks 결과(계좌 화면 = 그 계좌 · 통합 = 모든 계좌) · onAddComp(code, name) · onRemoveComp(code) = PC 차트와 같은 비교 종목 목록을 고친다.
export default function MobileReturnChart({ C, hideAmounts, sortedHistory, twrCum, monthly, totalPrincipal, compStocks, stockHistoryMap, marketIndices, onClose, acct = null, trades = null, onAddComp = null, onRemoveComp = null }) {
  const [prefs, patch] = useMobileReturnPrefs();
  const [cross, setCross] = useState(null);     // 차트 행 번호 | null
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [shown, setShown] = useState(ROW_STEP);
  const [range, setRange] = useState(null);     // 「직접」 기간 창 { from, to, err } | null
  const [sel, setSel] = useState(null);         // 구간 비교 { a, b(행 번호), live(끄는 중) } | null
  const [selMode, setSelMode] = useState(false); // 「구간」 단추 — 한 손가락 끌기 = 구간
  const [find, setFind] = useState(false);      // 비교 종목 찾기 창
  const [q, setQ] = useState('');
  const [markPop, setMarkPop] = useState(null); // 매수·매도 깃발 창
  const boxRef = useRef(null);
  const tableRef = useRef(null);
  const scheme = C.scheme;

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
  useEffect(() => {
    const key = (e) => {
      if (e.key !== 'Escape') return;
      if (markPop) return;   // 깃발 창이 스스로 닫는다
      if (find) setFind(false); else if (range) setRange(null); else if (sel) setSel(null); else if (cross != null) setCross(null); else onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [cross, range, sel, find, markPop, onClose]);

  // ── 행(PC와 같은 함수) ──
  const histAll = acct ? (Array.isArray(acct.rows) ? acct.rows : []) : (Array.isArray(sortedHistory) ? sortedHistory : []);
  const latest = histAll.length ? histAll[histAll.length - 1].date : '';
  const earliest = histAll.length ? histAll[0].date : '';
  // 「직접」 기간 = 고른 시작일~종료일(PC 차트의 날짜 직접 입력과 같은 뜻 — 종료일 뒤는 자르고 시작일에서 다시 0%) · 종료일이 비면 가장 최근까지
  const custom = prefs.win === MOBILE_RET_CUSTOM;
  const winEnd = custom ? prefs.to : '';
  const hist = useMemo(() => (winEnd ? histAll.filter((h) => h.date <= winEnd) : histAll), [histAll, winEnd]);
  const winStart = !hist.length ? '' : custom ? (prefs.from > earliest ? prefs.from : earliest) : prefs.win === 'all' ? earliest : (calcPeriodStart(prefs.win, latest, earliest) || earliest);
  const comps = useMemo(() => (compStocks || []).filter((c) => c && c.code).map((c) => ({ ...c, active: retCompOn(prefs, c) })), [compStocks, prefs]);
  const compsKey = comps.map((c) => `${c.code}:${c.active ? 1 : 0}`).join(',');
  const rows = useMemo(() => {
    if (acct) return buildAcctChartRows(hist, winStart, acct.twr, comps, stockHistoryMap);
    const all = hist.filter((h) => h.date >= winStart);
    return buildIntChartRows(all, twrCum, comps, stockHistoryMap);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hist, winStart, twrCum, compsKey, stockHistoryMap, acct]);
  const idxRates = useMemo(() => buildIndexRates(rows, marketIndices), [rows, marketIndices]);
  const periodRows = useMemo(() => (acct ? [] : buildIntPeriodRows(monthly || [], twrCum, prefs.period, totalPrincipal)), [acct, monthly, twrCum, prefs.period, totalPrincipal]);
  const dayByDate = useMemo(() => new Map((acct ? [] : monthly || []).map((h) => [h.date, h])), [acct, monthly]);
  useEffect(() => { setCross(null); setSel(null); setMarkPop(null); }, [prefs.win, prefs.from, prefs.to]);
  useEffect(() => { setShown(ROW_STEP); if (tableRef.current) tableRef.current.scrollTop = 0; }, [prefs.period]);

  const n = rows.length;
  const myVals = useMemo(() => rows.map((r) => r.returnRate), [rows]);
  const myLast = (() => { for (let i = n - 1; i >= 0; i--) if (fin(myVals[i])) return myVals[i]; return 0; })();
  const myColor = myLast >= 0 ? C.up : C.down;

  // 켜 둔 수익률 선(나의 수익률 · 비교 지수 · 비교 종목)
  const rateSeries = [];
  if (prefs.my) rateSeries.push({ key: 'my', name: '기간 수익률', short: retShortName('my'), color: myColor, vals: myVals, w: 2.2 });
  MOBILE_RET_INDEXES.forEach(([k, name]) => { if (prefs.idx[k]) rateSeries.push({ key: k, name, short: retShortName(k), color: retColor(k, scheme), vals: idxRates[k] || [], w: 1.5 }); });
  comps.forEach((c, ci) => { if (c.active) rateSeries.push({ key: `c:${c.code}`, name: c.name || c.code, short: retShortName('c', c.code, c.name), color: c.color || '#10b981', vals: rows.map((r) => r[`comp${ci + 1}Rate`]), w: 1.5 }); });
  const amtOn = { ev: prefs.ev, pr: prefs.pr };
  // 비교 종목 매수·매도 깃발 — PC 계좌 차트와 같은 compTradeDots(통화가 시장과 맞는 매매만). 통합 화면은 종목마다 시장(국내·펀드 = 원화 · 미국 = 달러).
  const mkOf = (code) => (acct ? (acct.usd ? 'us' : detectMarket(code || '') === 'fund' ? 'fund' : 'kr') : detectMarket(code || ''));
  const dots = useMemo(() => {
    if (!prefs.tm || !trades || !rows.length) return [];
    if (acct) return compTradeDots(rows, comps, trades, acct.usd ? 'us' : 'kr');
    const isUs = (c) => detectMarket(c.code || '') === 'us';
    return [
      ...compTradeDots(rows, comps.map((c) => (isUs(c) ? { ...c, active: false } : c)), trades, 'kr'),
      ...compTradeDots(rows, comps.map((c) => (isUs(c) ? c : { ...c, active: false })), trades, 'us'),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.tm, trades, rows, compsKey, acct]);
  const rowAt = useMemo(() => new Map(rows.map((r, i) => [r.date, i])), [rows]);
  const lastPoint = (ci) => { const k = `comp${ci + 1}Point`; for (let i = rows.length - 1; i >= 0; i--) { const v = rows[i][k]; if (typeof v === 'number' && v > 0) return v; } return 0; };
  // 「매매」 칩은 매매 기록이 있는 비교 종목이 하나라도 있을 때만
  const hasTrades = !!trades && comps.some((c) => tradeMarksFor(trades, c.code, mkOf(c.code) === 'us' ? 'us' : 'kr').length > 0);
  const stats = sel ? retRangeStats(rows, sel.a, sel.b, rateSeries.map((s) => ({ key: s.key, vals: s.vals }))) : null;
  const hasRate = rateSeries.length > 0;
  const hasAmt = prefs.ev || prefs.pr;

  // ── 그림 좌표 ──
  const sheetOpen = !acct && prefs.sheet;   // 계좌 화면에는 표가 없다
  const W = size.w, H = size.h, plotW = Math.max(0, W - AX);
  const bodyBottom = H - X_ROW;
  let rateTop = LEGEND_H, rateBottom = bodyBottom - 6, amtTop = 0, amtBottom = 0;
  if (hasRate && hasAmt) {
    const span = bodyBottom - LEGEND_H - AMT_HEAD - 8;
    rateBottom = LEGEND_H + Math.round(span * (sheetOpen ? 0.62 : 0.6));
    amtTop = rateBottom + AMT_HEAD + 8;
    amtBottom = bodyBottom - 4;
  } else if (hasAmt) {
    amtTop = LEGEND_H + AMT_HEAD - 4;
    amtBottom = bodyBottom - 4;
  }
  // 선 끝 이름표 칸 — 선이 이름표 앞에서 끝나게 오른쪽을 비운다
  const tagW = hasRate ? Math.min(80, Math.max(0, ...rateSeries.filter((s) => s.short).map((s) => nameW(s.short)))) : 0;
  const padR = hasRate ? tagW + 6 : 6;
  const xOf = (i) => (n <= 1 ? (plotW - padR + 6) / 2 : 6 + (i * (plotW - 6 - padR)) / (n - 1));

  const geom = useMemo(() => {
    if (!(n > 0) || !(W > 0) || !(H > 0)) return null;
    let rate = null, amt = null;
    if (hasRate) {
      let lo = 0, hi = 0;
      rateSeries.forEach((s) => s.vals.forEach((v) => { if (fin(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } }));
      if (!(hi > lo)) { hi = lo + 1; }
      // 위·아래 여백 — 고점·저점 글 한 줄이 들어갈 만큼(낮은 차트에서는 20%까지)
      const pad = (hi - lo) * Math.max(0.08, Math.min(0.2, 18 / Math.max(1, rateBottom - rateTop - 44)));
      const top = hi + pad, bot = lo - pad;
      const per = (top - bot) / Math.max(1, rateBottom - rateTop - 8);
      const yOf = (v) => rateTop + 4 + (top - v) / per;
      const ticks = niceTicks(bot, top, 4).map((v) => ({ v, y: yOf(v) })).filter((t) => t.y > rateTop + 2 && t.y < rateBottom - 2);
      rate = { yOf, ticks, zeroY: yOf(0) };
    }
    if (hasAmt) {
      let lo = Infinity, hi = -Infinity;
      rows.forEach((r) => {
        if (amtOn.ev && fin(r.evalAmount)) { lo = Math.min(lo, r.evalAmount); hi = Math.max(hi, r.evalAmount); }
        if (amtOn.pr && fin(r.costAmount) && r.costAmount > 0) { lo = Math.min(lo, r.costAmount); hi = Math.max(hi, r.costAmount); }
      });
      if (!(hi >= lo)) { lo = 0; hi = 1; }
      if (!(hi > lo)) { const m = hi > 0 ? hi : 1; hi = m * 1.01; lo = m * 0.99; }
      const pad = (hi - lo) * 0.08;
      const top = hi + pad, bot = lo - pad;
      const per = (top - bot) / Math.max(1, amtBottom - amtTop - 8);
      const yOf = (v) => amtTop + 4 + (top - v) / per;
      const ticks = niceTicks(bot, top, 3).map((v) => ({ v, y: yOf(v) })).filter((t) => t.y > amtTop + 2 && t.y < amtBottom - 2);
      amt = { yOf, ticks };
    }
    return { rate, amt };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, n, W, H, hasRate, hasAmt, prefs, compsKey, idxRates, rateTop, rateBottom, amtTop, amtBottom, scheme]);

  // ── 누름 · 끌기(십자선) · 위아래로 밀기(표 펼치기/접기) · 구간 비교(마우스 끌기 · 두 손가락 · 「구간」 뒤 한 손가락) ──
  const geo = useRef({});
  geo.current = { n, plotW, padR };
  const noSheet = useRef(!!acct);
  noSheet.current = !!acct;
  const selModeRef = useRef(false);
  selModeRef.current = selMode;
  const selRef = useRef(null);
  selRef.current = sel;
  const gest = useRef(null);
  const handlers = useMemo(() => {
    const idxAt = (clientX) => {
      const box = boxRef.current?.getBoundingClientRect();
      const g = geo.current;
      if (!box || !(g.n > 0)) return null;
      const x = Math.min(clientX - box.left, g.plotW);
      const i = g.n <= 1 ? 0 : Math.round(((x - 6) / Math.max(1, g.plotW - 6 - g.padR)) * (g.n - 1));
      return Math.max(0, Math.min(g.n - 1, i));
    };
    const crossTo = (clientX) => {
      const box = boxRef.current?.getBoundingClientRect();
      if (!box || clientX - box.left > geo.current.plotW + 4) return;
      const i = idxAt(clientX);
      if (i != null) setCross(i);
    };
    const selTo = (a, b) => {
      if (a == null || b == null) return;
      setCross(null);
      setSel({ a, b, live: true });
    };
    const settle = () => setSel((p) => (p && p.a !== p.b ? { ...p, live: false } : null));
    const end = () => {
      gest.current = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    function move(e) {
      const s = gest.current;
      if (!s) return;
      if (s.mode === 'two') {
        if (e.pointerId === s.id) s.x = e.clientX; else if (e.pointerId === s.id2) s.x2 = e.clientX; else return;
        selTo(idxAt(s.x), idxAt(s.x2));
        return;
      }
      if (s.id !== e.pointerId) return;
      s.lastX = e.clientX;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (s.mode === 'wait') {
        if (Math.abs(dy) > 28 && Math.abs(dy) > Math.abs(dx) * 1.4) {
          s.mode = 'swipe';
          if (!noSheet.current) patch({ sheet: dy < 0 });
          return;
        }
        if (Math.abs(dx) > 6) {
          s.mode = e.pointerType === 'mouse' || selModeRef.current ? 'sel' : 'cross';
          if (s.mode === 'sel') s.a = idxAt(s.x);
        }
      }
      if (s.mode === 'cross') crossTo(e.clientX);
      else if (s.mode === 'sel') selTo(s.a, idxAt(e.clientX));
    }
    function up(e) {
      const s = gest.current;
      if (!s) return;
      if (s.mode === 'two') {
        if (e.pointerId !== s.id && e.pointerId !== s.id2) return;
        end();
        settle();
        return;
      }
      if (s.id !== e.pointerId) return;
      end();
      if (s.mode === 'sel') { settle(); return; }
      if (e.type === 'pointerup' && s.mode === 'wait') {   // 누름 = 그날 십자선(구간을 보고 있으면 구간 닫기)
        if (selRef.current) { setSel(null); return; }
        crossTo(e.clientX);
      }
    }
    const down = (e) => {
      const t = e.target;
      if (t && t.closest && t.closest('[role="button"]')) return;   // 매수·매도 깃발
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const s = gest.current;
      if (s) {
        // 둘째 손가락 = 두 손가락 사이가 구간
        if (e.pointerType !== 'mouse' && s.mode !== 'two' && s.mode !== 'swipe' && e.pointerId !== s.id) {
          s.mode = 'two'; s.id2 = e.pointerId; s.x = s.lastX; s.x2 = e.clientX;
          selTo(idxAt(s.x), idxAt(s.x2));
        }
        return;
      }
      gest.current = { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, mode: 'wait' };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    };
    return { down, move, up };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => () => {
    window.removeEventListener('pointermove', handlers.move);
    window.removeEventListener('pointerup', handlers.up);
    window.removeEventListener('pointercancel', handlers.up);
  }, [handlers]);
  // 손잡이 — 누르면 펼치기/접기 · 위아래로 밀어도
  const grab = useRef(null);
  const grabDown = (e) => { grab.current = { y: e.clientY, done: false }; };
  const grabMove = (e) => {
    const g = grab.current;
    if (!g || g.done) return;
    const dy = e.clientY - g.y;
    if (Math.abs(dy) > 24) { g.done = true; patch({ sheet: dy < 0 }); }
  };
  const grabUp = () => { const g = grab.current; grab.current = null; if (g && !g.done) patch({ sheet: !sheetOpen }); };

  const winIdx = Math.max(0, MOBILE_RET_WINDOWS.findIndex(([k]) => k === prefs.win));
  const winLabel = custom ? `${ymd(prefs.from)}~${prefs.to ? ymd(prefs.to) : '최근'}` : MOBILE_RET_WINDOWS[winIdx][1];
  // 「직접」 창 — 처음 값은 지금 보이는 기간(종료일은 비움 = 최근까지) · 기록이 있는 날 안에서만
  const openRange = () => setRange({ from: custom ? prefs.from : (winStart || earliest), to: custom ? prefs.to : '', err: '' });
  const applyRange = () => {
    if (!range) return;
    const { from, to } = range;
    if (!from) { setRange({ ...range, err: '시작일을 골라 주세요' }); return; }
    if (to && from > to) { setRange({ ...range, err: '시작일이 종료일보다 늦습니다' }); return; }
    if ((earliest && to && to < earliest) || (latest && from > latest)) { setRange({ ...range, err: '이 기간에는 기록이 없습니다' }); return; }
    patch({ win: MOBILE_RET_CUSTOM, from, to });
    setRange(null);
  };
  const stepWin = (d) => patch({ win: MOBILE_RET_WINDOWS[Math.max(0, Math.min(MOBILE_RET_WINDOWS.length - 1, winIdx + d))][0] });
  const pd = MOBILE_RET_PERIODS.find(([k]) => k === prefs.period) || MOBILE_RET_PERIODS[0];
  const toneOfV = (v) => (v > 0 ? C.up : v < 0 ? C.down : C.text);
  const usd = !!(acct && acct.usd);   // 해외 계좌 = PC 계좌 차트처럼 달러 그대로
  const Wn = (v) => (hideAmounts ? MASK : usd ? fmtUsd(v) : fmtWon(v));
  const Sn = (v) => (hideAmounts ? MASK : fmtSigned(v));
  const Eok = (v) => (hideAmounts ? '••••' : usd ? fmtUsdShort(v) : fmtEokMan(v));
  const unit = usd ? '' : '원';

  const g = geom;
  const ci = cross != null && cross < n ? cross : null;
  const at = ci != null ? ci : n - 1;
  const row = n ? rows[at] : null;
  const day = row ? dayByDate.get(row.date) : null;
  const longWin = prefs.win === '1y' || prefs.win === 'all' || (custom && n > 1 && (Date.parse(rows[n - 1].date) - Date.parse(rows[0].date)) > 200 * 86400000);
  const xLabel = longWin ? ym : md;
  const xIdx = useMemo(() => {
    if (!(n > 1)) return [];
    const k = Math.max(2, Math.min(5, Math.floor(plotW / 78)));
    const out = [];
    for (let j = 1; j < k; j++) out.push(Math.round((j * (n - 1)) / k));
    return out;
  }, [n, plotW]);

  const chip = (on) => ({ ...RESET, height: 34, minWidth: 54, padding: '0 11px', borderRadius: 17, fontSize: 14.5, fontWeight: on ? 700 : 500, background: on ? C.segOn : 'transparent', color: on ? C.text : C.sub });
  const roundBtn = { ...RESET, width: 34, height: 34, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 8, color: C.text };

  // 항목 고르기(한 번 누르면 켜고/끄기 — 바로 이 기기에 저장)
  const pickItems = [
    { key: 'my', label: '나의 수익률', on: prefs.my, color: myColor, dash: false, flip: () => patch((p) => ({ ...p, my: !p.my })) },
    { key: 'ev', label: '평가자산', on: prefs.ev, color: retColor('ev', scheme), dash: false, flip: () => patch((p) => ({ ...p, ev: !p.ev })) },
    { key: 'pr', label: '투자원금', on: prefs.pr, color: retColor('pr', scheme), dash: true, flip: () => patch((p) => ({ ...p, pr: !p.pr })) },
    ...MOBILE_RET_INDEXES.map(([k, label]) => ({ key: k, label, on: !!prefs.idx[k], color: retColor(k, scheme), dash: false, flip: () => patch((p) => ({ ...p, idx: { ...p.idx, [k]: !p.idx[k] } })) })),
  ];
  const shownCount = rateSeries.length + (prefs.ev ? 1 : 0) + (prefs.pr ? 1 : 0);
  const compItems = comps.map((c) => ({ key: `c:${c.code}`, code: c.code, short: retShortName('c', c.code, c.name), label: c.name || c.code, on: c.active, color: c.color || '#10b981', dash: false, flip: () => patch((p) => ({ ...p, cmp: { ...p.cmp, [c.code]: !retCompOn(p, c) } })) }));

  // 비교 종목 찾기 — 찾는 말이 비면 보유 종목(모든 계좌) · 펀드는 비교 선을 그릴 수 없어 뺀다
  const { hits, loading: findLoading } = useStockHits(q, { enabled: find, markets: FIND_MK, limit: 20 });
  const heldAll = useHeldStocks();
  const findList = (q.trim() ? hits : heldAll).filter((h) => h && h.code && h.mk !== 'fund').slice(0, 40);
  const codeKey = (c) => String(c || '').trim().toUpperCase();
  const compCodes = new Set(comps.map((c) => codeKey(c.code)));
  const addComp = (h) => {
    const code = codeKey(h.code);
    if (!code || !onAddComp) return;
    onAddComp(code, h.name || code);
    patch((p) => ({ ...p, cmp: { ...p.cmp, [code]: true } }));
  };
  const removeComp = (code) => {
    if (!onRemoveComp) return;
    onRemoveComp(code);
    setMarkPop(null);
    patch((p) => { const cmp = { ...p.cmp }; delete cmp[code]; delete cmp[codeKey(code)]; return { ...p, cmp }; });
  };
  const openFind = () => { setQ(''); setFind(true); };
  const applySel = () => {
    if (!stats) return;
    patch({ win: MOBILE_RET_CUSTOM, from: stats.from, to: stats.j >= n - 1 ? '' : stats.to });
    setSel(null);
    setSelMode(false);
  };
  const usdSigned = (v) => (v > 0 ? '+' : v < 0 ? '-' : '') + fmtUsd(Math.abs(v));
  const Sx = (v) => (hideAmounts ? MASK : usd ? usdSigned(v) : fmtSigned(v));

  // 십자선 창의 줄
  const popRows = [];
  if (row) {
    rateSeries.forEach((s) => { const v = s.vals[at]; popRows.push({ label: s.name, val: fin(v) ? `${fmtPct(v)}%` : '-', color: fin(v) ? toneOfV(v) : C.sub, dot: s.color, strong: s.key === 'my' }); });
    popRows.push({ line: true, label: '평가자산', val: Wn(row.evalAmount), color: C.text, strong: true });
    popRows.push({ label: '투자원금', val: Wn(row.costAmount), color: C.text });
    if (!acct) {
      const held = !day || day.dodAbsChange == null;
      popRows.push({ label: '일간 수익', val: held ? '-' : `${fmtPct(day.dodChange)}%`, color: held ? C.sub : toneOfV(day.dodChange), strong: true });
      popRows.push({ label: '수익금', val: held ? '-' : Sn(day.dodAbsChange), color: held ? C.sub : toneOfV(day.dodAbsChange) });
    }
  }

  // 오른쪽 가격표 — 수익률 선의 끝값(또는 십자선 자리 값) · 평가자산
  const rateTags = g && g.rate ? spreadTags(rateSeries.map((s) => {
    const v = s.vals[at];
    return fin(v) ? { y: g.rate.yOf(v), text: `${fmtPct(v)}%`, name: s.short, bg: s.color, fg: inkOn(s.color) } : null;
  }).filter(Boolean), rateTop + 10, rateBottom - 10) : [];
  const amtTags = g && g.amt && row ? spreadTags([
    amtOn.ev && fin(row.evalAmount) ? { y: g.amt.yOf(row.evalAmount), text: Eok(row.evalAmount), bg: scheme === 'light' ? '#1F1B16' : '#52525B', fg: '#ffffff' } : null,
    amtOn.pr && fin(row.costAmount) && row.costAmount > 0 ? { y: g.amt.yOf(row.costAmount), text: Eok(row.costAmount), bg: retColor('pr', scheme), fg: scheme === 'light' ? '#ffffff' : '#0B1120' } : null,
  ].filter(Boolean), amtTop + 10, amtBottom - 10) : [];

  // 고점·저점(보이는 기간 — 사용자 요청 2026-12-23, M-STOCK 형식): 나의 수익률 = 그날 수익률 · 비교 종목 = 그날 종가, 뒤 % = 그 고점·저점에서 지금까지.
  //   글 자리는 나의 수익률이 먼저(없으면 뺀다) · 선이 하나면 빨강·파랑, 여럿이면 그 선의 색 · 십자선·구간을 고르는 동안은 숨긴다.
  const extMarks = !(g && g.rate) || n < 3 || ci != null || stats ? [] : rowExtremes(rows, [
    prefs.my && { key: 'my', rate: 'returnRate', color: myColor, fmt: (v) => `${fmtPct(v)}%` },
    ...comps.map((c, k) => c.active && { key: c.code, rate: `comp${k + 1}Rate`, price: `comp${k + 1}Point`, color: c.color || '#10b981', fmt: (v) => fmtWatchPrice(mkOf(c.code), v) }),
  ], C.up, C.down).map((m) => ({ ...m, x: xOf(rowAt.get(m.d)), y: g.rate.yOf(m.v), must: m.key.startsWith('my-') }));

  const crossDate = row ? `${row.date.replace(/-/g, '.')} (${dowOf(row.date)})` : '';
  const tableRows = periodRows.slice(0, shown);
  const r0 = periodRows[0];
  const ep0 = r0 ? (r0.effectivePrincipal > 0 ? r0.effectivePrincipal : totalPrincipal) : 0;
  const held0 = !r0 || r0.dodAbsChange == null;
  const oldest = periodRows.length ? periodRows[periodRows.length - 1] : null;
  const rowLabel = (h, i) => {
    if (prefs.period === 'day') return { label: ymd(h.date), sub: dowOf(h.date) };
    const lab = periodRangeLabel(h, prefs.period);
    return { label: prefs.period === 'month' ? lab.replace('-', '.') : lab, sub: i === 0 ? `진행 중 · ${md(h.date)}` : `대표 ${md(h.date)}` };
  };
  const pickRow = (h) => {
    const i = rows.findIndex((r) => r.date === h.date);
    setCross(i >= 0 ? i : null);
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={acct ? '계좌 수익률' : '투자수익'} style={{ position: 'absolute', inset: 0, zIndex: 30, display: 'flex', flexDirection: 'column', background: C.bg, color: C.text }}>
      <div style={{ height: 56, flex: 'none', display: 'flex', alignItems: 'center', gap: 2, padding: '0 4px', borderBottom: `1px solid ${C.line}` }}>
        <button type="button" aria-label="뒤로" title="뒤로" onClick={onClose} style={{ ...RESET, width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ChevronLeft size={26} /></button>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 16, fontWeight: 700, ...ELLIPSIS }}>{acct ? `수익률 · ${acct.title || '계좌'}` : '투자수익 · 전체 계좌'}</span>
          {n > 0 && (
            <span style={{ fontSize: 13.5, fontWeight: 600, ...ELLIPSIS }}>
              <span>{Wn(rows[n - 1].evalAmount)}{unit}</span>{' '}
              <span style={{ color: toneOfV(myLast) }}>{winLabel} {fmtPct(myLast)}%</span>
            </span>
          )}
        </div>
        <button type="button" aria-label="차트 항목" title="차트 항목" aria-haspopup="dialog" onClick={openFind}
          style={{ ...RESET, flex: 'none', height: 34, display: 'flex', alignItems: 'center', gap: 5, padding: '0 11px', marginRight: 6, borderRadius: 17, border: `1px solid ${C.line2}`, color: C.text, fontSize: 13.5, fontWeight: 700 }}>
          <SlidersHorizontal size={16} />{shownCount}
        </button>
      </div>

      <div ref={boxRef} className="select-none" style={{ position: 'relative', flex: sheetOpen ? 'none' : 1, height: sheetOpen ? SHEET_CHART_H : undefined, minHeight: 0, overflow: 'hidden' }}>
        {n === 0 && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub, fontSize: 14 }}>기록이 없습니다</div>}
        {n > 0 && !hasRate && !hasAmt && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><button type="button" onClick={openFind} style={{ ...RESET, height: 40, display: 'flex', alignItems: 'center', gap: 6, padding: '0 16px', borderRadius: 20, border: `1px solid ${C.line2}`, color: C.text, fontSize: 14, fontWeight: 600 }}><SlidersHorizontal size={16} />항목 고르기</button></div>}
        {n > 0 && g && (hasRate || hasAmt) && (
          <svg width={W} height={H} role="img" aria-label="기간 수익률 차트" onPointerDown={handlers.down}
            style={{ position: 'absolute', left: 0, top: 0, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}>
            <rect x={0} y={0} width={W} height={H} fill={C.bg} />
            {xIdx.map((i) => (
              <g key={`x${i}`}>
                <line x1={xOf(i)} x2={xOf(i)} y1={LEGEND_H} y2={bodyBottom} stroke={C.line} strokeWidth={1} />
                <text x={xOf(i)} y={bodyBottom + 13} textAnchor="middle" fill={C.sub} fontSize={11}>{xLabel(rows[i].date)}</text>
              </g>
            ))}
            <line x1={plotW} x2={plotW} y1={0} y2={bodyBottom} stroke={C.line2} strokeWidth={1} />
            <line x1={0} x2={W} y1={bodyBottom} y2={bodyBottom} stroke={C.line2} strokeWidth={1} />

            {g.rate && (
              <g>
                {g.rate.ticks.map((t) => (
                  <g key={`r${t.v}`}>
                    <line x1={0} x2={plotW} y1={t.y} y2={t.y} stroke={C.line} strokeWidth={1} />
                    <text x={plotW + 8} y={t.y + 4} fill={C.sub} fontSize={10.5}>{`${t.v > 0 ? '+' : ''}${Math.abs(t.v) >= 100 ? t.v.toFixed(0) : t.v.toFixed(1)}%`}</text>
                  </g>
                ))}
                {g.rate.zeroY > rateTop && g.rate.zeroY < rateBottom && <line x1={0} x2={plotW} y1={g.rate.zeroY} y2={g.rate.zeroY} stroke={C.line2} strokeWidth={1} strokeDasharray="3 3" />}
                {[...rateSeries].reverse().map((s) => <path key={s.key} d={pathOf(s.vals, xOf, g.rate.yOf)} fill="none" stroke={s.color} strokeWidth={s.w} strokeLinejoin="round" />)}
                {rateTags.map((t, i) => (
                  <g key={`rt${i}`} pointerEvents="none" data-line-tag={t.name}>
                    {t.name && <rect x={plotW - 2 - nameW(t.name)} y={t.y - 9} width={nameW(t.name)} height={18} rx={4} fill={t.bg} />}
                    {t.name && <text x={plotW - 2 - nameW(t.name) / 2} y={t.y + 4} textAnchor="middle" fill={t.fg} fontSize={11} fontWeight={700}>{t.name}</text>}
                    <AxisTag x={plotW} y={t.y} text={t.text} bg={t.bg} fg={t.fg} />
                  </g>
                ))}
                <ExtremeMarks marks={extMarks} bg={C.bg} box={{ x0: 3, x1: plotW - 2, y0: rateTop, y1: rateBottom }}
                  blocks={rateTags.filter((t) => t.name).map((t) => ({ x0: plotW - 4 - nameW(t.name), x1: plotW, y0: t.y - 10, y1: t.y + 10 }))} />
              </g>
            )}

            {g.amt && (
              <g>
                {hasRate && <line x1={0} x2={W} y1={amtTop - AMT_HEAD - 4} y2={amtTop - AMT_HEAD - 4} stroke={C.line2} strokeWidth={1} />}
                <text x={10} y={amtTop - 9} fill={C.sub} fontSize={12}>
                  {amtOn.ev && <>평가자산 <tspan fill={C.text} fontWeight={700}>{Eok(row.evalAmount)}</tspan></>}
                  {amtOn.ev && amtOn.pr && '  ·  '}
                  {amtOn.pr && <>투자원금 <tspan fill={retColor('pr', scheme)} fontWeight={700}>{Eok(row.costAmount)}</tspan></>}
                </text>
                {g.amt.ticks.map((t) => (
                  <g key={`a${t.v}`}>
                    <line x1={0} x2={plotW} y1={t.y} y2={t.y} stroke={C.line} strokeWidth={1} />
                    {!hideAmounts && <text x={plotW + 8} y={t.y + 4} fill={C.sub} fontSize={10.5}>{usd ? fmtUsdShort(t.v) : fmtEokMan(t.v)}</text>}
                  </g>
                ))}
                {amtOn.pr && <path d={pathOf(rows.map((r) => (r.costAmount > 0 ? r.costAmount : null)), xOf, g.amt.yOf)} fill="none" stroke={retColor('pr', scheme)} strokeWidth={1.3} strokeDasharray="5 3" />}
                {amtOn.ev && <path d={pathOf(rows.map((r) => r.evalAmount), xOf, g.amt.yOf)} fill="none" stroke={retColor('ev', scheme)} strokeWidth={1.6} strokeLinejoin="round" />}
                {amtTags.map((t, i) => <AxisTag key={`at${i}`} x={plotW} y={t.y} text={t.text} bg={t.bg} fg={t.fg} />)}
              </g>
            )}

            {stats && (() => {
              const x1 = xOf(stats.i), x2 = xOf(stats.j);
              const tag = (x, t, anchor) => {
                const w = t.length * 6.6 + 12;
                const xx = Math.max(0, Math.min(plotW - w, anchor === 'end' ? x - w : x));
                return (
                  <g>
                    <rect x={xx} y={bodyBottom + 1} width={w} height={16} rx={3} fill={CROSS_TAG} />
                    <text x={xx + w / 2} y={bodyBottom + 13} textAnchor="middle" fill="#111827" fontSize={11} fontWeight={700}>{t}</text>
                  </g>
                );
              };
              return (
                <g pointerEvents="none" data-sel-range={`${stats.from}~${stats.to}`}>
                  <rect x={0} y={LEGEND_H} width={Math.max(0, x1)} height={bodyBottom - LEGEND_H} fill={C.bg} opacity={SEL_DIM} />
                  <rect x={x2} y={LEGEND_H} width={Math.max(0, plotW - x2)} height={bodyBottom - LEGEND_H} fill={C.bg} opacity={SEL_DIM} />
                  <line x1={x1} x2={x1} y1={LEGEND_H} y2={bodyBottom} stroke={CROSS_LINE} strokeWidth={1.2} />
                  <line x1={x2} x2={x2} y1={LEGEND_H} y2={bodyBottom} stroke={CROSS_LINE} strokeWidth={1.2} />
                  {tag(x1, ymd(stats.from), 'end')}
                  {tag(x2, ymd(stats.to), 'start')}
                </g>
              );
            })()}

            {g.rate && dots.map((t) => {
              const i = rowAt.get(t.date);
              const c = comps[t.idx];
              if (i == null || !c || !c.active || !fin(t.y)) return null;
              const cx = xOf(i), cy = g.rate.yOf(t.y);
              return (
                <TradeMarkShape key={t.key} cx={cx} cy={cy} side={t.m.side}
                  onPick={() => {
                    setCross(null);
                    setMarkPop({ t: { ...t, s: { market: mkOf(c.code) } }, x: cx, y: t.m.side === 'b' ? cy + 22 : cy - 22, now: lastPoint(t.idx) });
                  }} />
              );
            })}

            {ci != null && !stats && (
              <g pointerEvents="none">
                <line x1={xOf(ci)} x2={xOf(ci)} y1={LEGEND_H} y2={bodyBottom} stroke={CROSS_LINE} strokeWidth={1} />
                {g.rate && rateSeries.map((s) => (fin(s.vals[ci]) ? <circle key={`d${s.key}`} cx={xOf(ci)} cy={g.rate.yOf(s.vals[ci])} r={s.key === 'my' ? 4 : 3} fill={s.color} stroke={C.bg} strokeWidth={1.5} /> : null))}
                {g.amt && amtOn.ev && fin(row.evalAmount) && <circle cx={xOf(ci)} cy={g.amt.yOf(row.evalAmount)} r={3} fill={retColor('ev', scheme)} stroke={C.bg} strokeWidth={1.5} />}
                {(() => {
                  const t = ymd(row.date), w = t.length * 6.6 + 12;
                  const x = Math.max(0, Math.min(plotW - w, xOf(ci) - w / 2));
                  return (
                    <g>
                      <rect x={x} y={bodyBottom + 1} width={w} height={16} rx={3} fill={CROSS_TAG} />
                      <text x={x + w / 2} y={bodyBottom + 13} textAnchor="middle" fill="#111827" fontSize={11} fontWeight={700}>{t}</text>
                    </g>
                  );
                })()}
              </g>
            )}
          </svg>
        )}
        {markPop && <TradeMarkPop pop={markPop} onClose={() => setMarkPop(null)} acct={!acct} />}
        {ci != null && row && !sheetOpen && !stats && (
          <div role="status" aria-live="polite"
            style={{ position: 'absolute', top: LEGEND_H + 22, left: xOf(ci) > plotW / 2 ? 8 : undefined, right: xOf(ci) > plotW / 2 ? undefined : AX + 8, width: 178, padding: '7px 10px 8px', borderRadius: 10,
              background: C.sheet, border: `1px solid ${C.line2}`, boxShadow: '0 4px 14px rgba(0,0,0,0.28)', fontSize: 12.5, pointerEvents: 'none', zIndex: 2 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 4 }}>
              <span style={{ fontWeight: 700, ...ELLIPSIS }}>{crossDate}</span>
              <button type="button" aria-label="십자선 닫기" onClick={() => setCross(null)}
                style={{ ...RESET, pointerEvents: 'auto', width: 30, height: 26, marginRight: -6, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub }}><X size={16} /></button>
            </div>
            {popRows.map((p, i) => (
              <React.Fragment key={i}>
                {p.line && <div style={{ height: 1, background: C.line, margin: '5px 0' }} />}
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 6, lineHeight: '19px' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: C.sub, minWidth: 0 }}>
                    {p.dot && <span style={{ flex: 'none', width: 8, height: 8, borderRadius: 4, background: p.dot }} />}<span style={ELLIPSIS}>{p.label}</span>
                  </span>
                  <span style={{ flex: 'none', fontWeight: p.strong ? 700 : 500, color: p.color }}>{p.val}</span>
                </div>
              </React.Fragment>
            ))}
          </div>
        )}
      </div>

      {n > 0 && g && !sheetOpen && (
        <div role="toolbar" aria-label="차트 도구" style={{ flex: 'none', height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, borderTop: `1px solid ${C.line}` }}>
          {hasTrades && (
            <button type="button" role="switch" aria-checked={prefs.tm} aria-label="매수·매도 표시" title="매수·매도 표시" onClick={() => { patch((p) => ({ ...p, tm: !p.tm })); setMarkPop(null); }}
              style={{ ...roundBtn, width: 'auto', gap: 5, padding: '0 11px', fontSize: 13, fontWeight: 700, border: `1px solid ${prefs.tm ? C.line2 : C.line}`, background: prefs.tm ? C.pill : 'transparent', color: prefs.tm ? C.text : C.sub }}>
              <svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true" style={{ opacity: prefs.tm ? 1 : 0.45 }}><path d="M4 1 L7.5 6 H0.5 Z" fill="#ef4444" /><path d="M12 11 L15.5 6 H8.5 Z" fill="#3b82f6" /></svg>
              매매
            </button>
          )}
          <button type="button" aria-label="구간 비교" title="구간 비교" aria-pressed={selMode} onClick={() => { setSelMode((v) => !v); setCross(null); if (selMode) setSel(null); }}
            style={{ ...roundBtn, width: 'auto', padding: '0 12px', fontSize: 13, fontWeight: 700, background: selMode ? C.text : 'transparent', color: selMode ? C.bg : C.text, border: `1px solid ${C.line2}` }}>구간</button>
          {!custom && <>
          <button type="button" aria-label="기간 늘리기" title="기간 늘리기" disabled={winIdx === MOBILE_RET_WINDOWS.length - 1} onClick={() => stepWin(1)} style={{ ...roundBtn, border: `1px solid ${C.line}`, opacity: winIdx === MOBILE_RET_WINDOWS.length - 1 ? 0.35 : 1 }}><Minus size={18} /></button>
          <button type="button" aria-label="기간 줄이기" title="기간 줄이기" disabled={winIdx === 0} onClick={() => stepWin(-1)} style={{ ...roundBtn, border: `1px solid ${C.line}`, opacity: winIdx === 0 ? 0.35 : 1 }}><Plus size={18} /></button>
          </>}
        </div>
      )}

      {stats && (
        <div role="status" aria-label="구간 수익률" data-sel-stats="1" style={{ flex: 'none', borderTop: `1px solid ${C.line}`, background: C.sheet, padding: '8px 12px 9px', display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 13.5, fontWeight: 700, ...ELLIPSIS }}>{ymd(stats.from)} ~ {ymd(stats.to)}</span>
            <span style={{ flex: 1 }} />
            {sel && !sel.live && <button type="button" onClick={applySel} style={{ ...RESET, flex: 'none', height: 30, padding: '0 11px', borderRadius: 15, border: `1px solid ${C.line2}`, color: C.text, fontSize: 12.5, fontWeight: 600 }}>이 구간으로 보기</button>}
            <button type="button" aria-label="구간 닫기" onClick={() => setSel(null)} style={{ ...RESET, flex: 'none', width: 30, height: 30, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub }}><X size={16} /></button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3px 12px', fontSize: 12.5 }}>
            {rateSeries.map((sr) => {
              const v = stats.rates[sr.key];
              return (
                <span key={sr.key} style={{ display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap', color: C.sub }}>
                  <span style={{ width: 8, height: 8, borderRadius: 4, background: sr.color }} />{sr.name} <b style={{ color: fin(v) ? toneOfV(v) : C.sub }}>{fin(v) ? `${fmtPct(v)}%` : '-'}</b>
                </span>
              );
            })}
            {fin(stats.ev0) && fin(stats.ev1) && (
              <span style={{ whiteSpace: 'nowrap', color: C.sub }}>평가자산 <b style={{ color: C.text }}>{Wn(stats.ev0)} → {Wn(stats.ev1)}</b></span>
            )}
            {fin(stats.profit) && <span style={{ whiteSpace: 'nowrap', color: C.sub }}>수익금 <b style={{ color: toneOfV(stats.profit) }}>{Sx(stats.profit)}</b></span>}
          </div>
        </div>
      )}

      {sheetOpen ? (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: C.sheet, borderRadius: '16px 16px 0 0', boxShadow: '0 -6px 20px rgba(0,0,0,0.22)', borderTop: `1px solid ${C.line}` }}>
          <button type="button" aria-label="일·주·월·년 수익 접기" aria-expanded="true" onPointerDown={grabDown} onPointerMove={grabMove} onPointerUp={grabUp}
            style={{ ...RESET, height: 24, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'none' }}>
            <span style={{ width: 36, height: 4, borderRadius: 2, background: C.line2 }} />
          </button>
          <div style={{ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '0 14px 0 18px' }}>
            <span style={{ fontSize: 17, fontWeight: 700, whiteSpace: 'nowrap' }}>자산 평가액 추이</span>
            <div style={{ display: 'flex', gap: 2, padding: 3, borderRadius: 20, background: C.chip }}>
              {MOBILE_RET_PERIODS.map(([k, l]) => (
                <button key={k} type="button" aria-pressed={prefs.period === k} onClick={() => patch({ period: k })} style={{ ...chip(prefs.period === k), height: 32, minWidth: 42, padding: '0 10px', borderRadius: 16 }}>{l}</button>
              ))}
            </div>
          </div>
          {oldest && r0 && <div style={{ flex: 'none', padding: '4px 18px 0', fontSize: 12.5, color: C.sub }}>{oldest.date.replace(/-/g, '.')} ~ {r0.date.replace(/-/g, '.')}</div>}

          {r0 && (
            <div style={{ flex: 'none', margin: '10px 14px', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', background: C.card, borderRadius: 12, padding: '11px 0', border: `1px solid ${C.line}` }}>
              {[
                { label: '평가자산', v1: `${Wn(r0.evalAmount)}`, v2: `원금 ${Wn(ep0)}`, c1: C.text, c2: C.sub },
                { label: '누적 수익', v1: Sn(r0.evalAmount - ep0), v2: `${fmtPct(r0.monthlyChange)}%`, c1: toneOfV(r0.evalAmount - ep0), c2: toneOfV(r0.monthlyChange) },
                { label: `${pd[3]} 수익`, v1: held0 ? '-' : Sn(r0.dodAbsChange), v2: held0 ? '-' : `${fmtPct(r0.dodChange)}%`, c1: held0 ? C.sub : toneOfV(r0.dodAbsChange), c2: held0 ? C.sub : toneOfV(r0.dodChange) },
              ].map((s, i) => (
                <div key={s.label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, minWidth: 0, padding: '0 4px', borderLeft: i ? `1px solid ${C.line}` : 'none' }}>
                  <span style={{ fontSize: 12.5, color: C.sub }}>{s.label}</span>
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: s.c1, ...ELLIPSIS, maxWidth: '100%' }}>{s.v1}</span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: s.c2, ...ELLIPSIS, maxWidth: '100%' }}>{s.v2}</span>
                </div>
              ))}
            </div>
          )}

          <div ref={tableRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
            <div style={{ position: 'sticky', top: 0, zIndex: 2, display: 'grid', gridTemplateColumns: 'minmax(0, 0.95fr) minmax(0, 1.2fr) minmax(0, 1fr)', background: C.head, borderTop: `1px solid ${C.line}`, borderBottom: `1px solid ${C.line}`, color: C.sub, fontSize: 13, textAlign: 'center' }}>
              <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '8px 4px', borderRight: `1px solid ${C.line}` }}>일자</div>
              <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 3, padding: '8px 4px' }}><span>평가자산</span><span>누적 수익률</span></div>
              <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 3, padding: '8px 4px' }}><span>{pd[2]} 수익</span><span>수익금</span></div>
            </div>
            {periodRows.length === 0 && <div style={{ padding: '28px 20px', textAlign: 'center', color: C.sub }}>기록이 없습니다</div>}
            {tableRows.map((h, i) => {
              const { label, sub } = rowLabel(h, i);
              const held = h.dodAbsChange == null;
              const sel = ci != null && rows[ci] && rows[ci].date === h.date;
              return (
                <button key={h.date} type="button" aria-pressed={sel} onClick={() => (sel ? setCross(null) : pickRow(h))}
                  style={{ ...RESET, width: '100%', display: 'grid', gridTemplateColumns: 'minmax(0, 0.95fr) minmax(0, 1.2fr) minmax(0, 1fr)', borderBottom: `1px solid ${C.line}`, background: sel ? C.selRow : 'transparent', textAlign: 'left', color: C.text }}>
                  <span style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4, padding: '11px 6px 11px 16px', borderRight: `1px solid ${C.line}`, minWidth: 0 }}>
                    <span style={{ fontSize: 14.5, fontWeight: 600, ...ELLIPSIS }}>{label}</span>
                    {sub && <span style={{ fontSize: 12, color: C.sub, ...ELLIPSIS }}>{sub}</span>}
                  </span>
                  <span style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-end', gap: 4, padding: '11px 8px 11px 0', minWidth: 0, fontSize: 13.5 }}>
                    <span style={{ fontWeight: 600, ...ELLIPSIS, maxWidth: '100%' }}>{Wn(h.evalAmount)}</span>
                    <span style={{ color: toneOfV(h.monthlyChange) }}>{fmtPct(h.monthlyChange)}%</span>
                  </span>
                  <span style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-end', gap: 4, padding: '11px 12px 11px 0', minWidth: 0, fontSize: 13.5 }}>
                    <span style={{ fontWeight: 700, color: held ? C.sub : toneOfV(h.dodChange) }}>{held ? '-' : `${fmtPct(h.dodChange)}%`}</span>
                    <span style={{ color: held ? C.sub : toneOfV(h.dodAbsChange), ...ELLIPSIS, maxWidth: '100%' }}>{held ? '-' : Sn(h.dodAbsChange)}</span>
                  </span>
                </button>
              );
            })}
            {periodRows.length > shown && (
              <button type="button" onClick={() => setShown((v) => v + ROW_STEP)} style={{ ...RESET, width: '100%', height: 52, color: C.sub, fontSize: 14 }}>
                더 보기 ({periodRows.length - shown}줄)
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {!acct && (
          <button type="button" aria-label="일·주·월·년 수익 펼치기" aria-expanded="false" onPointerDown={grabDown} onPointerMove={grabMove} onPointerUp={grabUp}
            style={{ ...RESET, height: 42, flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, borderTop: `1px solid ${C.line}`, color: C.sub, fontSize: 13, touchAction: 'none' }}>
            <span style={{ width: 36, height: 4, borderRadius: 2, background: C.line2 }} />
            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><ChevronUp size={15} />일·주·월·년 수익</span>
          </button>
          )}
          <div style={{ flex: 'none', display: 'flex', alignItems: 'center', padding: '10px 14px calc(10px + env(safe-area-inset-bottom, 0px))', borderTop: `1px solid ${C.line}` }}>
            <div style={{ display: 'flex', gap: 2, padding: 3, borderRadius: 20, background: C.chip, maxWidth: '100%', overflowX: 'auto' }}>
              {MOBILE_RET_WINDOWS.map(([k, l]) => (
                <button key={k} type="button" aria-pressed={prefs.win === k} onClick={() => patch({ win: k })} style={chip(prefs.win === k)}>{l}</button>
              ))}
              <button type="button" aria-pressed={custom} aria-label="기간 직접 선택" onClick={openRange} style={chip(custom)}>직접</button>
            </div>
          </div>
        </>
      )}

      {range && (
        <div role="dialog" aria-modal="true" aria-label="기간 직접 선택" onClick={(e) => { if (e.target === e.currentTarget) setRange(null); }}
          style={{ position: 'absolute', inset: 0, zIndex: 40, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', background: 'rgba(0,0,0,0.45)' }}>
          <div style={{ background: C.sheet, borderRadius: '16px 16px 0 0', borderTop: `1px solid ${C.line}`, padding: '16px 18px calc(16px + env(safe-area-inset-bottom, 0px))', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 17, fontWeight: 700 }}>기간 직접 선택</span>
              <button type="button" aria-label="닫기" onClick={() => setRange(null)} style={{ ...RESET, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub }}><X size={20} /></button>
            </div>
            {[['from', '시작일'], ['to', '종료일']].map(([k, l]) => (
              <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ flex: 'none', width: 52, fontSize: 15, color: C.sub }}>{l}</span>
                <input type="date" value={range[k]} min={earliest || undefined} max={latest || undefined}
                  onChange={(e) => setRange({ ...range, [k]: e.target.value, err: '' })}
                  style={{ flex: 1, minWidth: 0, height: 44, padding: '0 12px', borderRadius: 10, border: `1px solid ${C.line2}`, background: C.card, color: C.text, fontSize: 16, colorScheme: scheme === 'light' ? 'light' : 'dark' }} />
                {k === 'to' && (
                  <button type="button" aria-pressed={!range.to} onClick={(e) => { e.preventDefault(); setRange({ ...range, to: '', err: '' }); }}
                    style={{ ...RESET, flex: 'none', height: 44, padding: '0 12px', borderRadius: 10, border: `1px solid ${!range.to ? C.text : C.line2}`, background: !range.to ? C.pill : 'transparent', color: C.text, fontSize: 14, fontWeight: !range.to ? 700 : 500 }}>최근까지</button>
                )}
              </label>
            ))}
            {earliest && <div style={{ fontSize: 12.5, color: C.sub }}>기록 {earliest.replace(/-/g, '.')} ~ {latest.replace(/-/g, '.')}</div>}
            {range.err && <div role="alert" style={{ fontSize: 13.5, color: C.up }}>{range.err}</div>}
            <div style={{ display: 'flex', gap: 10, marginTop: 2 }}>
              <button type="button" onClick={() => setRange(null)} style={{ ...RESET, flex: 1, height: 46, borderRadius: 12, border: `1px solid ${C.line2}`, color: C.text, fontSize: 15.5, fontWeight: 600 }}>취소</button>
              <button type="button" onClick={applyRange} style={{ ...RESET, flex: 1, height: 46, borderRadius: 12, background: C.text, color: C.bg, fontSize: 15.5, fontWeight: 700 }}>적용</button>
            </div>
          </div>
        </div>
      )}

      {find && (
        <div role="dialog" aria-modal="true" aria-label="차트 항목 고르기" onClick={(e) => { if (e.target === e.currentTarget) setFind(false); }}
          style={{ position: 'absolute', inset: 0, zIndex: 40, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', background: 'rgba(0,0,0,0.45)' }}>
          <div style={{ width: '100%', maxWidth: 520, background: C.sheet, borderRadius: '16px 16px 0 0', borderTop: `1px solid ${C.line}`, display: 'flex', flexDirection: 'column', height: '82%' }}>
            <div style={{ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 12px 6px 16px' }}>
              <span style={{ fontSize: 17, fontWeight: 700 }}>차트 항목</span>
              <button type="button" aria-label="닫기" onClick={() => setFind(false)} style={{ ...RESET, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub }}><X size={20} /></button>
            </div>
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', padding: '0 16px calc(14px + env(safe-area-inset-bottom, 0px))', display: 'flex', flexDirection: 'column', gap: 14 }}>
              {[['내 자산', pickItems.slice(0, 3)], ['시장 지수', pickItems.slice(3)]].map(([title, items]) => (
                <div key={title} role="group" aria-label={title} style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: C.sub }}>{title}</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {items.map((it) => (
                      <button key={it.key} type="button" role="switch" aria-checked={it.on} onClick={() => { it.flip(); setCross(null); }}
                        style={{ ...RESET, height: 34, display: 'flex', alignItems: 'center', gap: 7, padding: '0 12px', borderRadius: 17, border: `1px solid ${it.on ? it.color : C.line}`, background: it.on ? C.pill : 'transparent', color: it.on ? C.text : C.sub, fontSize: 13.5, fontWeight: it.on ? 700 : 500 }}>
                        <span aria-hidden="true" style={{ flex: 'none', width: 14, height: 0, borderTop: `${it.dash ? 2 : 3}px ${it.dash ? 'dashed' : 'solid'} ${it.color}`, opacity: it.on ? 1 : 0.4 }} />
                        {it.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div role="group" aria-label="비교 종목" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: C.sub }}>비교 종목</span>
                {compItems.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', borderRadius: 10, border: `1px solid ${C.line}`, overflow: 'hidden' }}>
                    {compItems.map((it, i) => (
                      <div key={it.key} data-comp-row={it.code} style={{ minHeight: 46, display: 'flex', alignItems: 'center', gap: 8, padding: '0 4px 0 12px', borderTop: i ? `1px solid ${C.line}` : 'none' }}>
                        <span style={{ flex: 'none', height: 20, lineHeight: '20px', padding: '0 6px', borderRadius: 5, background: it.on ? it.color : 'transparent', border: it.on ? 'none' : `1px solid ${it.color}`, color: it.on ? inkOn(it.color) : C.sub, fontSize: 11, fontWeight: 700 }}>{it.short}</span>
                        <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, color: it.on ? C.text : C.sub, ...ELLIPSIS }}>{it.label}</span>
                        <button type="button" role="switch" aria-checked={it.on} aria-label={`${it.label} 보이기`} onClick={() => { it.flip(); setCross(null); setMarkPop(null); }}
                          style={{ ...RESET, flex: 'none', width: 44, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <span aria-hidden="true" style={{ width: 34, height: 20, borderRadius: 10, background: it.on ? it.color : C.line2, position: 'relative', transition: 'background .15s' }}>
                            <span style={{ position: 'absolute', top: 2, left: it.on ? 16 : 2, width: 16, height: 16, borderRadius: 8, background: '#ffffff', transition: 'left .15s' }} />
                          </span>
                        </button>
                        {onRemoveComp && (
                          <button type="button" aria-label={`${it.label} 빼기`} title="빼기" onClick={() => removeComp(it.code)}
                            style={{ ...RESET, flex: 'none', width: 36, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub }}><X size={16} /></button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {onAddComp && (
                  <>
                    <label style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 8, height: 42, padding: '0 12px', borderRadius: 10, border: `1px solid ${C.line2}`, background: C.card }}>
                      <Search size={17} color={C.sub} />
                      <input type="text" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="종목명 · 코드" aria-label="종목 찾기"
                        style={{ flex: 1, minWidth: 0, height: 38, border: 'none', outline: 'none', background: 'transparent', color: C.text, fontSize: 16 }} />
                      {q && <button type="button" aria-label="지우기" onClick={() => setQ('')} style={{ ...RESET, width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub }}><X size={15} /></button>}
                    </label>
                    <div style={{ display: 'flex', flexDirection: 'column', margin: '0 -16px' }}>
                      {!q.trim() && findList.length > 0 && <div style={{ padding: '2px 16px 6px', fontSize: 12.5, color: C.sub }}>보유 종목</div>}
                      {findList.map((h) => {
                        const code = codeKey(h.code);
                        const on = compCodes.has(code);
                        return (
                          <button key={`${h.mk || ''}:${code}`} type="button" aria-pressed={on} onClick={() => (on ? removeComp(code) : addComp(h))}
                            style={{ ...RESET, width: '100%', minHeight: 48, display: 'flex', alignItems: 'center', gap: 10, padding: '6px 16px', borderTop: `1px solid ${C.line}`, textAlign: 'left', color: C.text }}>
                            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                              <span style={{ fontSize: 14, fontWeight: 600, ...ELLIPSIS }}>{h.name || code}</span>
                              <span style={{ fontSize: 12, color: C.sub, ...ELLIPSIS }}>{code}</span>
                            </span>
                            <span aria-hidden="true" style={{ flex: 'none', width: 28, height: 28, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${on ? C.text : C.line2}`, background: on ? C.text : 'transparent', color: on ? C.bg : C.sub }}>
                              {on ? <Check size={16} /> : <Plus size={16} />}
                            </span>
                          </button>
                        );
                      })}
                      {q.trim() && findLoading && findList.length === 0 && <div style={{ padding: '18px 16px', textAlign: 'center', color: C.sub, fontSize: 14 }}>찾는 중…</div>}
                      {q.trim() && !findLoading && findList.length === 0 && <div style={{ padding: '18px 16px', textAlign: 'center', color: C.sub, fontSize: 14 }}>찾는 종목이 없습니다</div>}
                    </div>
                  </>
                )}
              </div>
              {hasTrades && (
                <button type="button" role="switch" aria-checked={prefs.tm} onClick={() => { patch((p) => ({ ...p, tm: !p.tm })); setMarkPop(null); }}
                  style={{ ...RESET, height: 44, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 12px', borderRadius: 10, border: `1px solid ${C.line}`, fontSize: 14, fontWeight: 600 }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true"><path d="M4 1 L7.5 6 H0.5 Z" fill="#ef4444" /><path d="M12 11 L15.5 6 H8.5 Z" fill="#3b82f6" /></svg>매매 표시
                  </span>
                  <span aria-hidden="true" style={{ width: 34, height: 20, borderRadius: 10, background: prefs.tm ? C.text : C.line2, position: 'relative' }}>
                    <span style={{ position: 'absolute', top: 2, left: prefs.tm ? 16 : 2, width: 16, height: 16, borderRadius: 8, background: prefs.tm ? C.bg : '#ffffff' }} />
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

