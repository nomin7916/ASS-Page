// @ts-nocheck
// 매수·매도 표시(사용자 요청 2026-12-02 — 증권사 차트처럼 매수 ▲(빨강)·매도 ▼(파랑), 누르면 일자·수량·가격·계좌).
// 종목 차트 창(StockChartWindow)과 계좌 수익률 차트(PortfolioChart — 비교 종목)가 함께 쓴다(2026-12-03) — 모양·창을 한 곳에.
// pop = { t: { m(placeTradeMarks 한 점), px, byClose, s: { market } }, x, y(차트 상자 안 좌표) }.
import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { fmtWatchPrice } from '../watchlistQuote';

// ── 매수·매도 표시 모양(증권사 차트처럼 오각형 깃발) — 매수 = 빨강 ▲(선 아래, 끝이 점을 가리킴) · 매도 = 파랑 ▼(선 위) ──
// ⚠️ 마우스 누름은 여기서 멈춘다(stopPropagation) — 차트의 구간 선택(드래그)이 같이 시작되지 않게.
export const MARK_COLOR = { b: '#ef4444', s: '#3b82f6' };
export function TradeMarkShape({ cx, cy, side, onPick }) {
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
  const up = side === 'b';
  const d = up ? 1 : -1;
  const y = (v) => cy + d * v;
  const pts = [[cx, y(4)], [cx + 7, y(10)], [cx + 7, y(22)], [cx - 7, y(22)], [cx - 7, y(10)]].map((q) => q.join(',')).join(' ');
  const tri = `${cx},${y(11)} ${cx + 3.6},${y(17)} ${cx - 3.6},${y(17)}`;   // 끝이 점 쪽 — 매수 ▲ · 매도 ▼
  const stop = (e) => { e.stopPropagation(); };
  return (
    <g style={{ cursor: 'pointer' }} onMouseDown={stop} onMouseUp={stop} onDoubleClick={stop}
      onClick={(e) => { e.stopPropagation(); onPick(e.currentTarget); }}
      role="button" aria-label={up ? '매수' : '매도'}>
      <polygon points={pts} fill={MARK_COLOR[side]} stroke="#0b1120" strokeWidth={1} />
      <polygon points={tri} fill="#ffffff" />
    </g>
  );
}
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const fmtMarkDate = (d) => {
  const t = Date.parse(`${d}T00:00:00Z`);
  return `${String(d).replace(/-/g, '.')}${Number.isFinite(t) ? ` (${WEEK[new Date(t).getUTCDay()]})` : ''}`;
};
const fmtMarkQty = (q) => `${Number(q).toLocaleString('ko-KR', { maximumFractionDigits: 4 })}주`;
export function TradeMarkPop({ pop, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const down = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    const id = setTimeout(() => window.addEventListener('mousedown', down), 0);
    window.addEventListener('keydown', key);
    return () => { clearTimeout(id); window.removeEventListener('mousedown', down); window.removeEventListener('keydown', key); };
  }, [onClose]);
  const { t, x, y } = pop;
  const m = t.m;
  const buy = m.side === 'b';
  const row = (label, value, extra) => (
    <div className="flex items-baseline justify-between gap-4"><span className="text-gray-400">{label}</span><span className="font-semibold text-gray-100 tabular-nums">{value}{extra ? <span className="ml-1 text-[10px] font-normal text-gray-500">{extra}</span> : null}</span></div>
  );
  return (
    <div ref={ref} className="absolute z-20 min-w-[170px] rounded-lg border border-gray-600 bg-[#0f172a]/95 px-3 py-2 text-[12px] shadow-xl"
      style={{ left: Math.max(4, x - 85), top: buy ? y + 6 : Math.max(4, y - 118) }}
      onMouseDown={(e) => e.stopPropagation()}>
      <div className="mb-1 flex items-center justify-between">
        <span className={`font-bold ${buy ? 'text-red-400' : 'text-blue-400'}`}>{buy ? '매수' : '매도'}</span>
        <button onClick={onClose} aria-label="닫기" title="닫기" className="text-gray-500 hover:text-gray-200"><X size={12} /></button>
      </div>
      {row(m.est ? '기록일' : '일자', fmtMarkDate(m.d))}
      {row('수량', fmtMarkQty(m.qty))}
      {t.px > 0 && row('가격', fmtWatchPrice(t.s.market, t.px), t.byClose ? '종가' : '')}
      {row('계좌', m.accts.join(', '))}
    </div>
  );
}
