// @ts-nocheck
// 휴대폰 화면 종목 차트 화면(사용자 영상 2026-12-03 — M-STOCK 잔고 → 종목 → 「차트」처럼). 잔고 줄을 펼친 칸의 「차트」 단추로 연다.
// 봉·거래량·이동평균(5·20·60·100·200)·평균단가·현재가·보이는 구간 최고/최저(현재가 대비 %)·매수·매도 깃발(매매 가격 자리) ·
// 일·주·월 · 끌어서 옮기기 · 두 손가락 벌리기/모으기 · + − · 깃발 켜기/끄기 · 깃발을 누르면 일자·수량·가격.
// 시세 = fetchWatchCandles(이 조각의 메모리 10분 — 브라우저 저장소·Drive·stockHistoryMap 금지) ·
// 매매 = 앱 탭 activeTrades(PC 계좌 차트와 같은 값) · 평균단가·현재가·등락률 = 잔고 표 값 그대로.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, Plus, Minus, Flag } from 'lucide-react';
import { fetchWatchCandles, fmtWatchPrice } from '../watchlistQuote';
import { tradeMarksFor, groupCandles, candleMA, candleTradeDots, candleExtremes, niceTicks, holdingLayout } from '../watchlistChart';
import { TradeMarkShape, TradeMarkPop } from './TradeMarks';

export const MOBILE_CHART_UNITS = [['day', '일'], ['week', '주'], ['month', '월']];
const MA_PERIODS = [5, 20, 60, 100, 200];
const MA_DARK = ['#c4b5fd', '#93c5fd', '#fdba74', '#bef264', '#f472b6'];
const MA_LIGHT = ['#7c3aed', '#2563eb', '#ea580c', '#65a30d', '#db2777'];
const AVG_BG = '#1e40af';
const AX = 68;          // 오른쪽 눈금 칸
const X_ROW = 20;       // 날짜 줄
const VOL_HEAD = 20;    // 「거래량」 줄
const VIEW0 = 40;       // 처음 보이는 봉 수
const MIN_VIEW = 10;
const MAX_VIEW = 400;
const CACHE_MS = 10 * 60 * 1000;
const candleCache = new Map();   // `${market}:${code}` → { at, data } — 메모리 전용
const FMT_INT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });
const FMT_USD = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const FMT_PCT = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const RESET = { border: 0, margin: 0, padding: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' };
const ELLIPSIS = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

const clampCount = (c, n) => Math.max(Math.min(MIN_VIEW, n), Math.min(n, MAX_VIEW, Math.round(c)));
const clampEnd = (e, c, n) => Math.max(c, Math.min(n, Math.round(e)));
const dayLabel = (d) => `${d.slice(5, 7)}.${d.slice(8, 10)}`;
const monLabel = (d) => `${d.slice(2, 4)}.${d.slice(5, 7)}`;
const ymd = (d) => `${d.slice(2, 4)}.${d.slice(5, 7)}.${d.slice(8, 10)}`;

// 긴 숫자(주봉 거래량 10,808,983 등)는 눈금 칸 폭에 맞춰 글자를 줄인다(숫자 한 자 ≈ 0.58em).
const fitFs = (t, base) => Math.min(base, (AX - 12) / (String(t).length * 0.58));
// 오른쪽 눈금 칸의 가격표(왼쪽 뾰족) — M-STOCK처럼 평균단가 = 파란 두 줄 · 현재가 = 빨강/파랑 두 줄.
function AxisTag({ x, y, lines, bg }) {
  const h = lines.length > 1 ? 30 : 18;
  const top = y - h / 2;
  return (
    <g pointerEvents="none">
      <path d={`M${x} ${y} L${x + 5} ${top} H${x + AX - 2} V${top + h} H${x + 5} Z`} fill={bg} />
      {lines.map((t, i) => (
        <text key={i} x={x + 8} y={top + 12.5 + i * 13} fill="#ffffff" fontSize={i === 0 && lines.length > 1 && /[가-힣]/.test(t) ? 10 : fitFs(t, 11.5)} fontWeight={700}>{t}</text>
      ))}
    </g>
  );
}

export default function MobileStockChart({ code, name, market, avg, price, chg, trades, C, onClose }) {
  const key = `${market}:${code}`;
  const [unit, setUnit] = useState('day');
  const [daily, setDaily] = useState(() => { const hit = candleCache.get(key); return hit && Date.now() - hit.at < CACHE_MS ? hit.data : undefined; });
  const [view, setView] = useState({ count: VIEW0, end: null });   // end = 맨 오른쪽 봉 다음 자리(null = 최신)
  const [showAvg, setShowAvg] = useState(true);
  const [showMarks, setShowMarks] = useState(true);
  const [pop, setPop] = useState(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const boxRef = useRef(null);

  useEffect(() => {
    const hit = candleCache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) { setDaily(hit.data); return undefined; }
    let alive = true;
    setDaily(undefined);
    fetchWatchCandles(market, code).then((d) => {
      const data = Array.isArray(d) && d.length >= 2 ? d : null;
      if (data) candleCache.set(key, { at: Date.now(), data });
      if (alive) setDaily(data);
    }).catch(() => { if (alive) setDaily(null); });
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
  useEffect(() => { setView({ count: VIEW0, end: null }); setPop(null); }, [unit]);

  const candles = useMemo(() => groupCandles(daily || [], unit), [daily, unit]);
  const mas = useMemo(() => MA_PERIODS.map((p) => candleMA(candles, p)), [candles]);
  const dots = useMemo(() => candleTradeDots(candles, tradeMarksFor(trades, code, market)), [candles, trades, code, market]);
  const n = candles.length;
  const count = clampCount(view.count, n);
  const end = view.end == null ? n : clampEnd(view.end, count, n);
  const start = end - count;
  const maColors = C.scheme === 'light' ? MA_LIGHT : MA_DARK;
  const px = (v) => fmtWatchPrice(market, market === 'kr' ? Math.round(v) : v);
  const tickText = (v) => (market === 'us' ? FMT_USD.format(v) : FMT_INT.format(Math.round(v)));
  const cur = price > 0 ? price : n ? candles[n - 1].c : 0;
  const tone = (v) => (v > 0 ? C.up : v < 0 ? C.down : C.text);

  // ── 그림 좌표 ──
  const W = size.w, H = size.h, plotW = Math.max(0, W - AX);
  const hasVol = candles.some((k) => k.v > 0);
  const ohlc = candles.some((k) => k.h > k.l || k.o !== k.c);
  const priceTop = 6;
  const priceBottom = hasVol ? Math.round(H * 0.72) : H - X_ROW;
  const volTop = priceBottom + X_ROW + VOL_HEAD, volBottom = H - 4;
  const sw = count > 0 ? plotW / count : 1;
  const bw = Math.max(1, Math.min(sw * 0.7, sw - 1));
  const xOf = (i) => (i - start) * sw + sw / 2;

  const geom = useMemo(() => {
    if (!(n > 0) || !(W > 0) || !(H > 0)) return null;
    let lo = Infinity, hi = -Infinity, vmax = 0;
    for (let i = start; i < end; i++) { const k = candles[i]; if (k.l < lo) lo = k.l; if (k.h > hi) hi = k.h; if (k.v > vmax) vmax = k.v; }
    let pin = 'none';
    if (showAvg && avg > 0) {
      const lay = holdingLayout(lo, hi, [avg], 0.4);
      pin = lay.pins[0];
      if (pin === '' && Number.isFinite(lay.lo) && Number.isFinite(lay.hi)) { lo = lay.lo; hi = lay.hi; }
    }
    if (!(hi > lo)) { const m = hi > 0 ? hi : 1; hi = m * 1.01; lo = m * 0.99; }
    const pT = priceTop + 44, pB = priceBottom - 30;   // 위 = 이동평균 이름 줄 + 최고가 글 · 아래 = 매수 깃발·최저가 글
    const per = (hi - lo) / Math.max(1, pB - pT);
    const vTop = hi + (pT - priceTop) * per, vBot = lo - (priceBottom - pB) * per;
    const yOf = (v) => pT + (hi - v) / per;
    const ticks = niceTicks(vBot, vTop, 4).map((v) => ({ v, y: yOf(v) })).filter((t) => t.y > priceTop + 8 && t.y < priceBottom - 6);
    const vy = (v) => volBottom - (vmax > 0 ? v / vmax : 0) * (volBottom - volTop - 8);
    const lastV = end > 0 ? candles[end - 1].v : 0;
    const vtagY = lastV > 0 ? vy(lastV) : null;
    const vticks = hasVol && vmax > 0 ? niceTicks(0, vmax, 2).filter((v) => v > 0).map((v) => ({ v, y: vy(v) })).filter((t) => t.y > volTop + 6 && (vtagY == null || Math.abs(t.y - vtagY) > 18)) : [];
    return { yOf, vy, vTop, vBot, ticks, vticks, pin, ext: candleExtremes(candles, start, end - 1) };
  }, [candles, n, start, end, W, H, showAvg, avg, priceTop, priceBottom, volTop, volBottom, hasVol]);

  // ── 끌어서 옮기기 · 두 손가락 확대(창 전체에서 듣는다 — 손가락이 그림 밖으로 나가도) ──
  const geo = useRef({});
  geo.current = { count, end, n, sw };
  const ptrs = useRef(new Map());
  const gest = useRef(null);
  const dragged = useRef(false);
  const handlers = useMemo(() => {
    const begin = () => {
      const pts = [...ptrs.current.values()];
      const g = geo.current;
      gest.current = { count: g.count, end: g.end, x: pts[0].x, dist: pts.length > 1 ? Math.abs(pts[0].x - pts[1].x) : 0 };
    };
    const move = (e) => {
      const P = ptrs.current;
      if (!P.has(e.pointerId)) return;
      P.set(e.pointerId, { x: e.clientX });
      const g = geo.current, s = gest.current;
      if (!s || !(g.n > 0)) return;
      const pts = [...P.values()];
      if (pts.length >= 2 && s.dist > 16) {
        const dist = Math.abs(pts[0].x - pts[1].x);
        if (dist < 16) return;
        dragged.current = true;
        const c = clampCount(s.count * s.dist / dist, g.n);
        const e2 = clampEnd(s.end, c, g.n);
        setView({ count: c, end: e2 >= g.n ? null : e2 });
        return;
      }
      const dx = pts[0].x - s.x;
      if (Math.abs(dx) > 5) dragged.current = true;
      if (!dragged.current) return;
      const e2 = clampEnd(s.end - dx / g.sw, s.count, g.n);
      setView({ count: s.count, end: e2 >= g.n ? null : e2 });
    };
    const up = (e) => {
      ptrs.current.delete(e.pointerId);
      if (ptrs.current.size) { begin(); return; }
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    const down = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!ptrs.current.size) {
        dragged.current = false;
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
      }
      ptrs.current.set(e.pointerId, { x: e.clientX });
      begin();
    };
    return { down, move, up };
  }, []);
  useEffect(() => () => {
    window.removeEventListener('pointermove', handlers.move);
    window.removeEventListener('pointerup', handlers.up);
    window.removeEventListener('pointercancel', handlers.up);
  }, [handlers]);

  const zoom = (f) => setView((v) => {
    const c = clampCount((v.count || VIEW0) * f, n);
    const e = v.end == null ? n : clampEnd(v.end, c, n);
    return { count: c, end: e >= n ? null : e };
  });
  const pick = (t, el) => {
    if (dragged.current) return;
    const box = boxRef.current?.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    setPop({ t: { ...t, s: { market } }, x: box ? r.left + r.width / 2 - box.left : 0, y: box ? (t.m.side === 'b' ? r.bottom : r.top) - box.top : 0 });
  };

  const labelOf = unit === 'day' ? dayLabel : monLabel;
  const labelStep = Math.max(1, Math.ceil(66 / Math.max(sw, 0.1)));
  const g = geom;
  const pct = (v) => (v > 0 && cur > 0 ? `${FMT_PCT.format((cur / v - 1) * 100)}%` : '');
  let avgY = null, priceY = null;
  if (g && showAvg && avg > 0 && g.pin === '') avgY = g.yOf(avg);
  if (g && cur > 0 && cur <= g.vTop && cur >= g.vBot) priceY = g.yOf(cur);
  if (avgY != null && priceY != null && Math.abs(avgY - priceY) < 32) priceY = priceY >= avgY ? avgY + 32 : avgY - 32;

  const chip = (on) => ({ ...RESET, height: 34, minWidth: 54, padding: '0 14px', borderRadius: 17, fontSize: 14.5, fontWeight: on ? 700 : 500, background: on ? C.segOn : 'transparent', color: on ? C.text : C.sub });
  const roundBtn = { ...RESET, width: 34, height: 34, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 8, color: C.text };

  return (
    <div role="dialog" aria-modal="true" aria-label={`${name} 차트`} style={{ position: 'absolute', inset: 0, zIndex: 30, display: 'flex', flexDirection: 'column', background: C.bg, color: C.text }}>
      <div style={{ height: 56, flex: 'none', display: 'flex', alignItems: 'center', gap: 2, padding: '0 4px', borderBottom: `1px solid ${C.line}` }}>
        <button type="button" aria-label="뒤로" title="뒤로" onClick={onClose} style={{ ...RESET, width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ChevronLeft size={26} /></button>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 16, fontWeight: 700, ...ELLIPSIS }}>{name}</span>
          {price > 0 && (
            <span style={{ fontSize: 13.5, fontWeight: 600, color: tone(chg) }}>
              {px(price)}{market === 'kr' ? '원' : ''}{chg != null && Number.isFinite(chg) ? ` ${chg > 0 ? '+' : ''}${FMT_PCT.format(chg)}%` : ''}
            </span>
          )}
        </div>
      </div>

      <div style={{ height: 44, flex: 'none', display: 'flex', alignItems: 'center', padding: '0 14px', borderBottom: `1px solid ${C.line}` }}>
        {avg > 0 && (
          <button type="button" role="switch" aria-checked={showAvg} onClick={() => setShowAvg((v) => !v)} style={{ ...RESET, display: 'flex', alignItems: 'center', gap: 8, height: 40, fontSize: 14.5, fontWeight: 600 }}>
            <span>평단가</span>
            <span style={{ position: 'relative', width: 42, height: 24, borderRadius: 12, background: showAvg ? '#f97316' : C.line2, transition: 'background 0.15s' }}>
              <span style={{ position: 'absolute', top: 3, left: showAvg ? 21 : 3, width: 18, height: 18, borderRadius: 9, background: '#ffffff', transition: 'left 0.15s' }} />
            </span>
          </button>
        )}
      </div>

      <div ref={boxRef} className="select-none" style={{ position: 'relative', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {daily === undefined && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub, fontSize: 14 }}>불러오는 중…</div>}
        {daily === null && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub, fontSize: 14 }}>시세 이력을 받지 못했습니다</div>}
        {daily && g && (
          <svg width={W} height={H} role="img" aria-label={`${name} 봉 차트`} onPointerDown={handlers.down}
            style={{ position: 'absolute', left: 0, top: 0, touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}>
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
            {g.ticks.filter((t) => (avgY == null || Math.abs(t.y - avgY) > 20) && (priceY == null || Math.abs(t.y - priceY) > 20)).map((t) => <text key={`t${t.v}`} x={plotW + 8} y={t.y + 4} fill={C.sub} fontSize={fitFs(tickText(t.v), 11)}>{tickText(t.v)}</text>)}

            <g clipPath="url(#msc-price)">
              {/* 이동평균 */}
              {mas.map((ma, mi) => {
                let d = '';
                for (let i = Math.max(0, start - 1); i < Math.min(n, end + 1); i++) {
                  const v = ma[i];
                  if (v == null) continue;
                  d += `${d ? 'L' : 'M'}${xOf(i).toFixed(1)} ${g.yOf(v).toFixed(1)}`;
                }
                return d ? <path key={MA_PERIODS[mi]} d={d} fill="none" stroke={maColors[mi]} strokeWidth={1.2} /> : null;
              })}
              {/* 봉(시가·고가·저가가 없으면 종가 선) */}
              {ohlc ? Array.from({ length: count }, (_, j) => start + j).map((i) => {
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
              }) : (
                <path d={Array.from({ length: count }, (_, j) => start + j).map((i, j) => `${j ? 'L' : 'M'}${xOf(i).toFixed(1)} ${g.yOf(candles[i].c).toFixed(1)}`).join('')} fill="none" stroke={C.text} strokeWidth={1.6} />
              )}
              {/* 평균단가 선 */}
              {avgY != null && <line x1={0} x2={plotW} y1={avgY} y2={avgY} stroke="#93c5fd" strokeOpacity={0.7} strokeWidth={1} />}
            </g>

            {/* 매수 ▲ · 매도 ▼ 깃발 — 매매 가격 자리 */}
            {showMarks && dots.filter((t) => t.i >= start && t.i < end).map((t) => (
              <TradeMarkShape key={t.key} cx={xOf(t.i)} cy={g.yOf(t.y)} side={t.m.side} onPick={(el) => pick(t, el)} />
            ))}

            {/* 보이는 구간 최고·최저 — 값(날짜), 현재가 대비 % */}
            {g.ext && [['hi', g.ext.hi, C.up], ['lo', g.ext.lo, C.down]].map(([kd, e, col]) => {
              const x = xOf(e.i);
              const y = kd === 'hi' ? g.yOf(e.v) - 8 : g.yOf(e.v) + 16;
              const right = x < plotW * 0.55;
              const body = (
                <>
                  <tspan fontWeight={700}>{px(e.v)}</tspan>
                  <tspan>{`(${ymd(candles[e.i].d)}), ${pct(e.v)}`}</tspan>
                </>
              );
              return (
                <text key={kd} x={right ? x + 2 : x - 2} y={y} textAnchor={right ? 'start' : 'end'} fill={col} fontSize={11} pointerEvents="none">
                  {right ? <><tspan>← </tspan>{body}</> : <>{body}<tspan> →</tspan></>}
                </text>
              );
            })}

            {/* 오른쪽 가격표 */}
            {avgY != null && <AxisTag x={plotW} y={avgY} lines={['평균단가', px(avg)]} bg={AVG_BG} />}
            {showAvg && avg > 0 && (g.pin === 'top' || g.pin === 'bottom') && (
              <AxisTag x={plotW} y={g.pin === 'top' ? priceTop + 17 : priceBottom - 17} lines={[`평균단가 ${g.pin === 'top' ? '▲' : '▼'}`, px(avg)]} bg={AVG_BG} />
            )}
            {priceY != null && (
              <AxisTag x={plotW} y={Math.max(priceTop + 15, Math.min(priceBottom - 15, priceY))} lines={chg != null && Number.isFinite(chg) ? [tickText(cur), `${FMT_PCT.format(chg)}%`] : [tickText(cur)]} bg={chg > 0 ? C.up : chg < 0 ? C.down : '#52525b'} />
            )}

            {/* 거래량 */}
            {hasVol && (
              <g>
                <line x1={0} x2={W} y1={volTop - VOL_HEAD} y2={volTop - VOL_HEAD} stroke={C.line2} strokeWidth={1} />
                <text x={10} y={volTop - VOL_HEAD + 15} fill={C.sub} fontSize={12}>거래량</text>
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
          </svg>
        )}
        {daily && g && (
          <>
            <div style={{ position: 'absolute', left: 10, top: priceTop + 2, display: 'flex', gap: 8, fontSize: 11, pointerEvents: 'none' }}>
              {MA_PERIODS.map((p, i) => (
                <span key={p} style={{ display: 'flex', alignItems: 'center', gap: 3, color: maColors[i] }}>
                  <span style={{ width: 9, height: 2, background: maColors[i], borderRadius: 1 }} />{p}
                </span>
              ))}
            </div>
            <div style={{ position: 'absolute', left: 6, top: priceBottom - 40, display: 'flex', gap: 4 }}>
              <button type="button" aria-label="확대" title="확대" onClick={() => zoom(1 / 1.5)} style={roundBtn}><Plus size={20} /></button>
              <button type="button" aria-label="축소" title="축소" onClick={() => zoom(1.5)} style={roundBtn}><Minus size={20} /></button>
              <button type="button" aria-label={showMarks ? '매수·매도 숨기기' : '매수·매도 보기'} title={showMarks ? '매수·매도 숨기기' : '매수·매도 보기'} aria-pressed={showMarks} onClick={() => { setShowMarks((v) => !v); setPop(null); }}
                style={{ ...roundBtn, color: showMarks ? C.text : C.sub, opacity: showMarks ? 1 : 0.55 }}><Flag size={19} /></button>
            </div>
          </>
        )}
        {pop && <TradeMarkPop pop={pop} onClose={() => setPop(null)} acct={false} />}
      </div>

      <div style={{ flex: 'none', display: 'flex', alignItems: 'center', padding: '10px 14px calc(10px + env(safe-area-inset-bottom, 0px))', borderTop: `1px solid ${C.line}` }}>
        <div style={{ display: 'flex', gap: 2, padding: 3, borderRadius: 20, background: C.chip }}>
          {MOBILE_CHART_UNITS.map(([k, l]) => (
            <button key={k} type="button" aria-pressed={unit === k} onClick={() => setUnit(k)} style={chip(unit === k)}>{l}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
