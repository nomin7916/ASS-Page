// @ts-nocheck
// 매수·매도 표시(사용자 요청 2026-12-02 — 증권사 차트처럼 매수 ▲(빨강)·매도 ▼(파랑), 누르면 일자·수량·가격·계좌).
// 종목 차트 창(StockChartWindow)·계좌 수익률 차트(PortfolioChart — 비교 종목)·휴대폰 화면 종목 차트(MobileStockChart)가 함께 쓴다 — 모양·창을 한 곳에.
// 모양·창은 M-STOCK 차트와 같게(사용자 사진 2026-12-03): 둥근 깃발 + 흰 화살표(↑ 매수 · ↓ 매도) · 검은 창에 「매도 / 일자 : … / 수량 : 800.00주 / 가격 : 6,795」.
// pop = { t: { m(placeTradeMarks 한 점), px, byClose, s: { market } }, x, y(차트 상자 안 좌표), now(현재가 — 있으면 수익률·손익 줄) } · acct = 계좌 줄(여러 계좌를 모아 보는 차트만) ·
// onQty(m) = 수량을 누르면 매매 내역(휴대폰 종목 차트만 — MobileTradeSheet · 사용자 요청 2026-12-14).
import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { fmtWatchPrice } from '../watchlistQuote';
import { tradeMarkPnl } from '../watchlistChart';

// ⚠️ 마우스 누름·놓음·두 번 누름은 여기서 멈춘다(stopPropagation) — 차트의 구간 선택(드래그·시작점 고정)이 같이 시작되지 않게.
export const MARK_COLOR = { b: '#ef4444', s: '#3b82f6' };
export function TradeMarkShape({ cx, cy, side, onPick }) {
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
  const up = side === 'b';
  const d = up ? 1 : -1;
  const y = (v) => cy + d * v;
  // 깃발 = 끝이 점을 가리키는 오각형(매수 = 점 아래 · 매도 = 점 위) — 같은 색 굵은 테두리(둥근 이음)로 모서리를 둥글게
  const pts = [[cx, y(3.5)], [cx + 7.5, y(10)], [cx + 7.5, y(22)], [cx - 7.5, y(22)], [cx - 7.5, y(10)]].map((q) => q.join(',')).join(' ');
  const head = `${cx - 3.4},${y(15)} ${cx},${y(11.2)} ${cx + 3.4},${y(15)}`;   // 화살촉 — 점 쪽(매수 ↑ · 매도 ↓)
  const stop = (e) => { e.stopPropagation(); };
  return (
    <g style={{ cursor: 'pointer' }} onMouseDown={stop} onMouseUp={stop} onDoubleClick={stop}
      onClick={(e) => { e.stopPropagation(); onPick(e.currentTarget); }}
      role="button" aria-label={up ? '매수' : '매도'}>
      <polygon points={pts} fill={MARK_COLOR[side]} stroke={MARK_COLOR[side]} strokeWidth={2.5} strokeLinejoin="round" />
      <line x1={cx} y1={y(11.6)} x2={cx} y2={y(19)} stroke="#ffffff" strokeWidth={1.9} strokeLinecap="round" />
      <polyline points={head} fill="none" stroke="#ffffff" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const fmtMarkDate = (d) => {
  const t = Date.parse(`${d}T00:00:00Z`);
  return `${String(d).replace(/-/g, '.')}${Number.isFinite(t) ? ` (${WEEK[new Date(t).getUTCDay()]})` : ''}`;
};
const FMT_MARK_QTY = new Intl.NumberFormat('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const FMT_MARK_PCT = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const FMT_MARK_WON = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });
const FMT_MARK_USD = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signOf = (v) => (v > 0 ? '+' : v < 0 ? '-' : '');
// 손익 금액 — 국내 = 원(정수) · 해외 = 달러 · 펀드는 기준가가 1,000좌당이라 금액을 쓰지 않는다(수익률만).
const fmtMarkAmt = (market, v) => (market === 'us' ? `${signOf(v)}$${FMT_MARK_USD.format(Math.abs(v))}` : `${signOf(Math.round(v))}${FMT_MARK_WON.format(Math.abs(Math.round(v)))}원`);
export function TradeMarkPop({ pop, onClose, acct = true, onQty = null }) {
  const ref = useRef(null);
  useEffect(() => {
    const down = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    const id = setTimeout(() => { window.addEventListener('mousedown', down); window.addEventListener('touchstart', down, { passive: true }); }, 0);
    window.addEventListener('keydown', key);
    return () => { clearTimeout(id); window.removeEventListener('mousedown', down); window.removeEventListener('touchstart', down); window.removeEventListener('keydown', key); };
  }, [onClose]);
  const { t, x, y } = pop;
  const m = t.m;
  const buy = m.side === 'b';
  // 차트 상자 안에 들어오게 — 끝 깃발이면 창을 안쪽으로 민다(렌더 뒤 실제 크기로 · 매수 = 깃발 아래 · 매도 = 깃발 위).
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el && el.offsetParent;
    if (!el || !box) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = `${Math.max(4, Math.min(x - w / 2, box.clientWidth - w - 4))}px`;
    el.style.top = `${Math.max(4, Math.min(buy ? y + 6 : y - 6 - h, box.clientHeight - h - 4))}px`;
    el.style.transform = 'none';
  }, [x, y, pop, buy]);
  const unit = t.s && t.s.market === 'fund' ? '좌' : '주';
  // 지금 손익(사용자 요청 2026-12-14) — pop.now = 현재가(연 차트가 넣는다) · 매도 = 판 값 − 현재가(watchlistChart.tradeMarkPnl).
  const mk = t.s ? t.s.market : '';
  const pnl = tradeMarkPnl(m.side, t.px, m.qty, pop.now);
  const pnlCls = pnl && pnl.pct > 0 ? 'text-red-400' : pnl && pnl.pct < 0 ? 'text-blue-400' : 'text-white';
  const row = (label, value, extra, cls) => (
    <div className="whitespace-nowrap"><span className="text-gray-200">{label} : </span><span className={cls ? `tabular-nums font-semibold ${cls}` : 'tabular-nums'}>{value}</span>{extra ? <span className="ml-1 text-[10px] text-gray-400">{extra}</span> : null}</div>
  );
  return (
    <div ref={ref} className="absolute z-20 min-w-[150px] rounded-lg bg-black/85 pl-3.5 pr-2.5 py-2.5 text-[12.5px] leading-[1.6] text-white shadow-xl"
      style={{ left: Math.max(4, x - 80), top: buy ? y + 6 : y - 6, transform: buy ? undefined : 'translateY(-100%)' }}
      onMouseDown={(e) => e.stopPropagation()}>
      <div className="mb-0.5 flex items-center justify-between gap-4">
        <span className="text-[13.5px] font-bold">{buy ? '매수' : '매도'}</span>
        <button onClick={onClose} aria-label="닫기" title="닫기" className="p-0.5 text-gray-300 hover:text-white"><X size={14} /></button>
      </div>
      {row(m.est ? '기록일' : '일자', fmtMarkDate(m.d))}
      {onQty ? (
        <button type="button" onClick={() => onQty(m)} className="block w-full whitespace-nowrap text-left">
          <span className="text-gray-200">수량 : </span><span className="tabular-nums underline decoration-dotted underline-offset-2">{`${FMT_MARK_QTY.format(m.qty)}${unit}`}</span><span className="ml-1.5 text-[10.5px] text-sky-300">내역 ›</span>
        </button>
      ) : row('수량', `${FMT_MARK_QTY.format(m.qty)}${unit}`)}
      {t.px > 0 && row('가격', fmtWatchPrice(t.s.market, t.s.market === 'kr' ? Math.round(t.px) : t.px), t.byClose ? '종가' : '')}
      {pnl && row('수익률', `${signOf(pnl.pct)}${FMT_MARK_PCT.format(Math.abs(pnl.pct))}%`, `현재가 ${fmtWatchPrice(mk, mk === 'kr' ? Math.round(pop.now) : pop.now)}`, pnlCls)}
      {pnl && mk !== 'fund' && row('손익', fmtMarkAmt(mk, pnl.amt), '', pnlCls)}
      {acct && row('계좌', m.accts.join(', '))}
    </div>
  );
}
