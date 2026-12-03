// @ts-nocheck
// 휴대폰 화면 계좌 잔고 — 종목 줄을 누르면 펼쳐지는 종가 차트(사용자 요청 2026-12-03 — M-STOCK 차트처럼 평균단가 점선 · 매수 ▲ · 매도 ▼).
// 시세 이력은 이 조각이 직접 받아 **메모리에만** 둔다(관심종목 차트 창과 같은 fetchWatchDaily · 브라우저 저장소·Drive·stockHistoryMap 금지).
// 매매 = 앱 탭이 이 계좌만 buildTradeMarks 한 것(activeTrades — 계좌 차트와 같은 값) · 평균단가 = 잔고 표의 평균단가(PC 구매단가) 그대로.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ComposedChart, ResponsiveContainer, XAxis, YAxis, CartesianGrid, Line, ReferenceLine, ReferenceDot } from 'recharts';
import { fetchWatchDaily, fmtWatchPrice } from '../watchlistQuote';
import { periodCutoff, watchPeriodWindow, tradeMarksFor, seriesTradeDots, holdingLayout } from '../watchlistChart';
import { TradeMarkShape, TradeMarkPop } from './TradeMarks';

export const MOBILE_CHART_PERIODS = ['1개월', '3개월', '6개월', '1년'];
const AVG_COLOR = '#60a5fa';
const CACHE_MS = 10 * 60 * 1000;
const dailyCache = new Map();   // `${market}:${code}` → { at, data } — 메모리 전용(10분)
const todayKST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' });
const fmtTick = (market) => (v) => (market === 'us' ? `$${Number(v).toFixed(2)}` : Math.round(v).toLocaleString('ko-KR'));
const fmtAxisDate = (d) => (typeof d === 'string' && d.length >= 10 ? `${d.slice(5, 7)}.${d.slice(8, 10)}` : '');
const AXIS_W = 52;
// 눈금 = 1·2·2.5·5 × 10ⁿ 간격(M-STOCK처럼 500·1,000 단위로 깔끔하게) — 4칸 안팎.
const niceTicks = (lo, hi) => {
  const span = hi - lo;
  if (!(span > 0)) return undefined;
  const raw = span / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
};
// 오른쪽 눈금 칸의 가격표(M-STOCK처럼 — 평균단가 = 파란 두 줄 · 현재가 = 빨강/파랑) — 그림 안 깃발과 겹치지 않게 눈금 칸에 둔다.
function AxisTag({ viewBox, lines, bg }) {
  if (!viewBox || !Number.isFinite(viewBox.y) || !Number.isFinite(viewBox.x) || !Number.isFinite(viewBox.width)) return null;
  const x = viewBox.x + viewBox.width + 2;
  const h = lines.length > 1 ? 27 : 16;
  return (
    <g pointerEvents="none">
      <rect x={x} y={viewBox.y - h / 2} width={AXIS_W - 3} height={h} rx={3} fill={bg} />
      {lines.map((t, i) => (
        <text key={i} x={x + 4} y={viewBox.y - h / 2 + 11.5 + i * 11.5} fill="#ffffff" fontSize={i === 0 && lines.length > 1 ? 9.5 : 10.5} fontWeight={700}>{t}</text>
      ))}
    </g>
  );
}

export default function MobileStockChart({ code, market, avg, price, chg, trades, C }) {
  const key = `${market}:${code}`;
  const [period, setPeriod] = useState('3개월');
  const [daily, setDaily] = useState(() => dailyCache.get(key)?.data);   // undefined = 받는 중 · null = 못 받음
  const [pop, setPop] = useState(null);
  const boxRef = useRef(null);

  useEffect(() => {
    const hit = dailyCache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) { setDaily(hit.data); return undefined; }
    let alive = true;
    setDaily(undefined);
    fetchWatchDaily(market, code).then((d) => {
      const data = Array.isArray(d) && d.length ? d : null;
      if (data) dailyCache.set(key, { at: Date.now(), data });
      if (alive) setDaily(data);
    }).catch(() => { if (alive) setDaily(null); });
    return () => { alive = false; };
  }, [key, market, code]);

  const today = todayKST();
  const win = useMemo(() => watchPeriodWindow(daily || [], { period, cutoff: periodCutoff(period, today) }).win, [daily, period, today]);
  const rows = useMemo(() => win.map(([d, c]) => ({ d, c })), [win]);
  const dots = useMemo(() => seriesTradeDots(win, tradeMarksFor(trades, code, market)), [win, trades, code, market]);
  useEffect(() => { setPop(null); }, [period, key]);

  // 눈금: 종가 범위 + 평균단가(시세가 40% 미만으로 눌릴 만큼 멀면 넓히지 않고 가장자리 표시 — 다른 차트와 같은 holdingLayout 규칙)
  //   + 위아래 14% 여유(깃발 높이만큼 — 맨 위·맨 아래 점의 깃발이 잘리지 않게).
  const layout = useMemo(() => {
    if (!rows.length) return null;
    let lo = Infinity, hi = -Infinity;
    for (const r of rows) { if (r.c < lo) lo = r.c; if (r.c > hi) hi = r.c; }
    const av = avg > 0 ? avg : NaN;
    const lay = holdingLayout(lo, hi, [av], 0.4);
    const a = Number.isFinite(lay.lo) ? lay.lo : lo, b = Number.isFinite(lay.hi) ? lay.hi : hi;
    const pad = (b - a || Math.abs(b) || 1) * 0.14;
    const domain = [a - pad, b + pad];
    return { domain, ticks: niceTicks(domain[0], domain[1]), pin: av > 0 ? lay.pins[0] : 'none' };
  }, [rows, avg]);

  const px = (v) => fmtWatchPrice(market, market === 'kr' ? Math.round(v) : v);
  const avgText = avg > 0 ? `평균단가 ${px(avg)}` : '';
  const showPrice = layout && price > 0 && price >= layout.domain[0] && price <= layout.domain[1];
  const priceBg = chg > 0 ? C.up : chg < 0 ? C.down : '#52525b';
  const chip = (on) => ({
    border: 0, margin: 0, font: 'inherit', cursor: 'pointer', WebkitTapHighlightColor: 'transparent',
    height: 30, padding: '0 12px', borderRadius: 15, fontSize: 13, fontWeight: on ? 700 : 500,
    background: on ? C.text : C.chip, color: on ? C.bg : C.sub,
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
      <div style={{ display: 'flex', gap: 6 }}>
        {MOBILE_CHART_PERIODS.map((p) => (
          <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)} style={chip(period === p)}>{p}</button>
        ))}
      </div>
      <div ref={boxRef} className="relative select-none" style={{ height: 240, background: C.bg, borderRadius: 12 }}>
        {daily === undefined && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub, fontSize: 13 }}>불러오는 중…</div>}
        {daily === null && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub, fontSize: 13 }}>시세 이력을 받지 못했습니다</div>}
        {daily && rows.length < 2 && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub, fontSize: 13 }}>이 기간 시세가 없습니다</div>}
        {daily && rows.length >= 2 && layout && (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rows} margin={{ top: 10, right: 4, bottom: 0, left: 6 }}>
              <CartesianGrid stroke={C.line} vertical={false} />
              <XAxis dataKey="d" tickFormatter={fmtAxisDate} stroke={C.sub} tick={{ fontSize: 10, fill: C.sub }} tickLine={false} axisLine={{ stroke: C.line }} minTickGap={28} />
              <YAxis orientation="right" domain={layout.domain} ticks={layout.ticks} allowDataOverflow tickFormatter={fmtTick(market)} stroke={C.sub} tick={{ fontSize: 10, fill: C.sub }} tickLine={false} axisLine={false} width={AXIS_W} />
              <Line type="monotone" dataKey="c" stroke={C.text} strokeWidth={1.6} dot={false} isAnimationActive={false} />
              {layout.pin === '' && (
                <ReferenceLine y={avg} stroke={AVG_COLOR} strokeWidth={1.2} strokeDasharray="5 4" ifOverflow="visible"
                  label={({ viewBox }) => <AxisTag viewBox={viewBox} lines={['평균단가', px(avg)]} bg="#1d4ed8" />} />
              )}
              {showPrice && (
                <ReferenceLine y={price} stroke="none" ifOverflow="visible"
                  label={({ viewBox }) => <AxisTag viewBox={viewBox} lines={[px(price)]} bg={priceBg} />} />
              )}
              {dots.map((t) => (
                <ReferenceDot key={t.key} x={t.date} y={t.y} r={9} ifOverflow="visible"
                  shape={(p) => <TradeMarkShape cx={p.cx} cy={p.cy} side={t.m.side}
                    onPick={(el) => {
                      const box = boxRef.current?.getBoundingClientRect();
                      const r = el.getBoundingClientRect();
                      setPop({ t: { ...t, s: { market } }, x: box ? r.left + r.width / 2 - box.left : 0, y: box ? (t.m.side === 'b' ? r.bottom : r.top) - box.top : 0 });
                    }} />} />
              ))}
            </ComposedChart>
          </ResponsiveContainer>
        )}
        {daily && rows.length >= 2 && layout && (layout.pin === 'top' || layout.pin === 'bottom') && (
          <span style={{ position: 'absolute', right: 56, [layout.pin === 'top' ? 'top' : 'bottom']: layout.pin === 'top' ? 8 : 28, padding: '1px 6px', borderRadius: 4, border: `1px solid ${AVG_COLOR}`, color: AVG_COLOR, background: C.bg, fontSize: 11, fontWeight: 700, pointerEvents: 'none' }}>
            {layout.pin === 'top' ? '▲' : '▼'} {avgText}
          </span>
        )}
        {pop && <TradeMarkPop pop={pop} onClose={() => setPop(null)} acct={false} />}
      </div>
    </div>
  );
}
