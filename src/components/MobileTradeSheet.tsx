// @ts-nocheck
// 휴대폰 종목 차트 「매매 내역」 창(사용자 요청 2026-12-14 — PC 과표 계산기의 매수·매도 수량·매도 실현손익을 휴대폰에 맞게).
// 깃발 창의 수량을 누르면 아래에서 올라온다 · 누른 깃발의 매매 줄이 빛나고 그 자리로 · 매수 = 평가손익 · 매도 = 실현손익(최저가 우선 기준단가).
// 보여 주기·고르기만 — 숫자는 src/mobileTrades.ts(= PC 과표 계산기 행 · 계산기 없는 종목(해외 등)은 markLedger 이동평균) · 저장·fetch 0 · 금액 숨김이면 금액·수량 가림(가격·% 는 그대로).
// 줄마다 매매 뒤 평균단가(avgAfter) — 사용자 요청 2026-12-15 「날짜별 평균 매수가격」.
import React, { useEffect, useRef, useState } from 'react';
import { X, ChevronDown } from 'lucide-react';
import { TRADE_BASIS_SHORT, tradeDayLabel, tradeMonthLabel } from '../mobileTrades';
import { MASK } from '../mobileView';
import { MARK_COLOR } from './TradeMarks';

const RESET = { border: 0, margin: 0, padding: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer', WebkitTapHighlightColor: 'transparent', textAlign: 'inherit' };
const FMT_INT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });
const FMT_USD = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const FMT_QTY = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 });
const FMT_PCT = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const FILTERS = [['all', '전체'], ['b', '매수'], ['s', '매도']];

export default function MobileTradeSheet({ C, name, acctName, market, view, focus, hideAmounts, onClose }) {
  const [filter, setFilter] = useState('all');
  const [open, setOpen] = useState(() => new Set(focus && focus.length === 1 ? focus : []));
  const listRef = useRef(null);
  const focusSet = new Set(focus || []);
  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  // 누른 깃발의 줄로 — 한 번만(창이 열릴 때)
  useEffect(() => {
    const box = listRef.current;
    const el = box && focus && focus.length ? box.querySelector(`[data-trade-key="${CSS.escape(focus[0])}"]`) : null;
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
  }, []);

  const us = market === 'us';
  const tone = (v) => (v > 0 ? C.up : v < 0 ? C.down : C.text);
  const price = (v) => (v > 0 ? (us ? `$${FMT_USD.format(v)}` : `${FMT_INT.format(Math.round(v))}원`) : '-');
  const amt = (v) => (hideAmounts ? MASK : v == null ? '-' : us ? `${v < 0 ? '-' : ''}$${FMT_USD.format(Math.abs(v))}` : `${FMT_INT.format(Math.round(v))}원`);
  const signed = (v) => {
    if (hideAmounts) return MASK;
    if (v == null) return '-';
    const s = v > 0 ? '+' : v < 0 ? '-' : '';
    return us ? `${s}$${FMT_USD.format(Math.abs(v))}` : `${s}${FMT_INT.format(Math.abs(Math.round(v)))}원`;
  };
  const qty = (v) => (hideAmounts ? '••••' : `${FMT_QTY.format(v)}주`);
  const pct = (v) => (v == null || !Number.isFinite(v) ? '' : `${v > 0 ? '+' : v < 0 ? '-' : ''}${FMT_PCT.format(Math.abs(v))}%`);
  const toggle = (k) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const { sum, months, mode } = view;
  const rowsOf = (m) => (filter === 'all' ? m.rows : m.rows.filter((r) => r.side === filter));
  const count = (side) => view.rows.filter((r) => r.side === side).length;
  // 'mark'(해외 등)도 이동평균(markLedger)으로 낸 실현·평가손익이 있으면 같은 자리에
  const top = sum.realized != null
    ? { label: '실현손익', v: sum.realized, r: sum.realizedRate }
    : sum.buyPnl != null ? { label: '평가손익', v: sum.buyPnl, r: sum.buyRate } : null;

  const stat = (label, main, subs) => (
    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
      <span style={{ fontSize: 12.5, color: C.sub }}>{label}</span>
      <span style={{ fontSize: 15.5, fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{main}</span>
      {subs.filter(Boolean).map((s, i) => <span key={i} style={{ fontSize: 12, color: s.c || C.sub, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.t}</span>)}
    </div>
  );
  const detail = (label, value, c) => (
    <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, lineHeight: '22px' }}>
      <span style={{ color: C.sub }}>{label}</span>
      <span style={{ fontVariantNumeric: 'tabular-nums', color: c || C.text, textAlign: 'right' }}>{value}</span>
    </div>
  );

  return (
    <div role="dialog" aria-modal="true" aria-label={`${name} 매매 내역`} onClick={onClose}
      style={{ position: 'absolute', inset: 0, zIndex: 40, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', background: C.overlay }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: C.sheet, color: C.text, borderRadius: '16px 16px 0 0', height: '86%', display: 'flex', flexDirection: 'column', boxShadow: '0 -6px 24px rgba(0,0,0,0.25)' }}>
        <div style={{ flex: 'none', paddingTop: 8 }}>
          <div style={{ width: 38, height: 4, borderRadius: 2, background: C.line2, margin: '0 auto' }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 8px 10px 18px' }}>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 17, fontWeight: 700 }}>매매 내역</span>
              <span style={{ fontSize: 13, color: C.sub, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{acctName ? `${name} · ${acctName}` : name}</span>
            </div>
            <button type="button" aria-label="닫기" onClick={onClose} style={{ ...RESET, width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 22 }}><X size={22} /></button>
          </div>
        </div>

        <div ref={listRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch', padding: '0 16px calc(20px + env(safe-area-inset-bottom, 0px))' }}>
          {mode === 'none' ? (
            <div style={{ padding: '48px 0', textAlign: 'center', color: C.sub, fontSize: 14 }}>매매 기록이 없습니다</div>
          ) : (
            <>
              {/* 요약 — PC 과표 계산기 매수·매도 요약 그대로 */}
              <div style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 14, padding: '14px 16px', marginBottom: 12 }}>
                {top && (
                  <div style={{ paddingBottom: 12, marginBottom: 12, borderBottom: `1px solid ${C.line}` }}>
                    <div style={{ fontSize: 13, color: C.sub }}>{top.label}</div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 2 }}>
                      <span style={{ fontSize: 26, fontWeight: 800, color: hideAmounts ? C.text : tone(top.v), fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.5px' }}>{signed(top.v)}</span>
                      {top.r != null && <span style={{ fontSize: 15, fontWeight: 700, color: tone(top.v), fontVariantNumeric: 'tabular-nums' }}>{pct(top.r)}</span>}
                    </div>
                  </div>
                )}
                <div style={{ display: 'flex', gap: 10 }}>
                  {stat('매수', `${sum.buyCount}건 · ${qty(sum.buyQty)}`, [
                    sum.buyAvg > 0 && { t: `평균 ${price(sum.buyAvg)}` },
                    sum.buyPnl != null && top && top.label !== '평가손익' && { t: `평가 ${signed(sum.buyPnl)}`, c: hideAmounts ? C.sub : tone(sum.buyPnl) },
                    sum.buyPnl != null && top && top.label !== '평가손익' && sum.buyRate != null && { t: pct(sum.buyRate), c: tone(sum.buyPnl) },
                    sum.buyNoPrice > 0 && { t: `매입단가 미입력 ${sum.buyNoPrice}건` },
                  ])}
                  {stat('매도', `${sum.sellCount}건 · ${qty(sum.sellQty)}`, [
                    sum.sellAvg > 0 && { t: `평균 ${price(sum.sellAvg)}` },
                    sum.sellEst > 0 && { t: `종가 평균 ${sum.sellEst}건` },
                    sum.sellExcluded > 0 && { t: `손익 제외 ${sum.sellExcluded}건` },
                  ])}
                  {sum.holdQty != null && stat('보유', qty(sum.holdQty), [sum.avgNow != null && { t: `평균 ${price(sum.avgNow)}` }, sum.now > 0 && { t: `현재가 ${price(sum.now)}` }])}
                </div>
              </div>

              {/* 전체 · 매수 · 매도 */}
              <div role="tablist" aria-label="매매 고르기" style={{ display: 'flex', gap: 4, padding: 3, borderRadius: 10, background: C.chip, marginBottom: 6 }}>
                {FILTERS.map(([k, label]) => {
                  const on = filter === k;
                  const n = k === 'all' ? view.rows.length : count(k);
                  return (
                    <button key={k} type="button" role="tab" aria-selected={on} onClick={() => setFilter(k)}
                      style={{ ...RESET, flex: 1, height: 34, borderRadius: 8, textAlign: 'center', fontSize: 14, fontWeight: on ? 700 : 500, background: on ? C.segOn : 'transparent', color: on ? C.text : C.sub }}>
                      {label} <span style={{ fontSize: 12.5, opacity: 0.8 }}>{n}</span>
                    </button>
                  );
                })}
              </div>

              {months.map((m) => {
                const list = rowsOf(m);
                if (!list.length) return null;
                return (
                  <section key={m.ym || 'none'} aria-label={tradeMonthLabel(m.ym)}>
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, padding: '14px 2px 6px', borderBottom: `1px solid ${C.line}` }}>
                      <span style={{ fontSize: 13.5, fontWeight: 700, color: C.sub }}>{tradeMonthLabel(m.ym)}</span>
                      {m.realized != null && filter !== 'b' && (
                        <span style={{ fontSize: 12.5, color: C.sub }}>실현 <b style={{ color: hideAmounts ? C.text : tone(m.realized), fontVariantNumeric: 'tabular-nums' }}>{signed(m.realized)}</b></span>
                      )}
                    </div>
                    {list.map((r) => {
                      const buy = r.side === 'b';
                      const isOpen = open.has(r.key);
                      const hot = focusSet.has(r.key);
                      const pnlColor = hideAmounts ? C.text : tone(r.pnl);
                      return (
                        <div key={r.key} data-trade-key={r.key} style={{ borderBottom: `1px solid ${C.line}`, background: hot ? C.hl : 'transparent', margin: '0 -16px', padding: '0 16px', boxShadow: hot ? `inset 3px 0 0 ${MARK_COLOR[r.side]}` : 'none' }}>
                          <button type="button" aria-expanded={isOpen} onClick={() => toggle(r.key)}
                            style={{ ...RESET, width: '100%', minHeight: 64, display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0' }}>
                            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                                <span style={{ flex: 'none', fontSize: 12, fontWeight: 700, color: '#ffffff', background: MARK_COLOR[r.side], borderRadius: 5, padding: '1px 6px', lineHeight: '17px' }}>{buy ? '매수' : '매도'}</span>
                                <span style={{ fontSize: 15, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{r.d ? tradeDayLabel(r.d) : '일자 없음'}</span>
                                {r.src === 'mark' && <span style={{ flex: 'none', fontSize: 11, color: C.sub, border: `1px solid ${C.line2}`, borderRadius: 4, padding: '0 4px', lineHeight: '15px' }}>{r.est ? '수량 변화' : '기록'}</span>}
                              </div>
                              <span style={{ fontSize: 13, color: C.sub, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {qty(r.qty)}{r.px > 0 ? ` · ${price(r.px)}` : ''}
                              </span>
                              {r.avgAfter != null && (
                                <span style={{ fontSize: 12, color: C.sub, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>평균단가 {price(r.avgAfter)}</span>
                              )}
                            </div>
                            <div style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3, maxWidth: '50%' }}>
                              {r.pnl != null ? (
                                <>
                                  <span style={{ fontSize: 15.5, fontWeight: 700, color: pnlColor, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{signed(r.pnl)}</span>
                                  <span style={{ fontSize: 12.5, color: C.sub, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                                    {r.kind === 'real' ? '실현' : '평가'} <span style={{ color: tone(r.pnl), fontWeight: 600 }}>{pct(r.rate)}</span>
                                  </span>
                                </>
                              ) : (
                                <span style={{ fontSize: 13, color: C.sub, whiteSpace: 'nowrap' }}>{r.reason || (r.amount != null ? amt(r.amount) : '-')}</span>
                              )}
                            </div>
                            <ChevronDown size={16} style={{ flex: 'none', color: C.sub, transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
                          </button>
                          {isOpen && (
                            <div style={{ padding: '0 0 12px', marginTop: -2 }}>
                              <div style={{ background: C.card, borderRadius: 10, padding: '8px 12px' }}>
                                {buy ? [
                                  detail('수량', qty(r.qty)),
                                  detail('매입단가', price(r.px)),
                                  detail('매입금액', amt(r.amount)),
                                  r.evalAmt != null && detail(`현재 평가 · ${price(sum.now)}`, amt(r.evalAmt)),
                                  r.pnl != null && detail('평가손익', `${signed(r.pnl)} ${pct(r.rate)}`, pnlColor),
                                ] : [
                                  detail('수량', qty(r.qty)),
                                  detail(r.pxSrc === 'close' ? (r.pxDays > 1 ? `매도단가 · 종가 평균 ${r.pxDays}일` : '매도단가 · 종가') : '매도단가', price(r.px)),
                                  detail('매도금액', amt(r.amount)),
                                  r.cost != null && detail('매입원가', amt(r.cost)),
                                  r.basis != null && detail(`기준단가${TRADE_BASIS_SHORT[r.basisSrc] ? ` · ${TRADE_BASIS_SHORT[r.basisSrc]}` : ''}`, price(r.basis)),
                                  r.perShare != null && detail('주당', `${r.perShare > 0 ? '+' : r.perShare < 0 ? '-' : ''}${us ? `$${FMT_USD.format(Math.abs(r.perShare))}` : `${FMT_INT.format(Math.abs(Math.round(r.perShare)))}원`}`, tone(r.perShare)),
                                  r.pnl != null && detail('실현손익', `${signed(r.pnl)} ${pct(r.rate)}`, pnlColor),
                                  r.shortfall > 0 && detail('매수 이력 부족', qty(r.shortfall)),
                                ]}
                                {r.qtyAfter != null && detail('매매 뒤 보유', qty(r.qtyAfter))}
                                {r.avgAfter != null && detail('매매 뒤 평균단가', price(r.avgAfter))}
                                {!buy && r.lots.length > 0 && (
                                  <div style={{ marginTop: 6, paddingTop: 6, borderTop: `1px dashed ${C.line2}` }}>
                                    <div style={{ fontSize: 12, color: C.sub, lineHeight: '20px' }}>배정된 매수분</div>
                                    {r.lots.map((l, i) => (
                                      <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12.5, lineHeight: '20px', fontVariantNumeric: 'tabular-nums' }}>
                                        <span style={{ color: C.sub }}>{tradeDayLabel(l.date) || '일자 없음'}</span>
                                        <span>{qty(l.qty)} · {price(l.price)}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </section>
                );
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
