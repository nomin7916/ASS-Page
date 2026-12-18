// @ts-nocheck
// 휴대폰 계좌 화면 「매매내역」(사용자 요청 2026-12-15 — 계좌에서도 그 계좌의 매도·매수 내역).
// 그 계좌의 모든 종목 매매를 날짜순(달 묶음)으로 · 종목별로도 · 줄을 누르면 그 종목의 「매매 내역」 창(MobileTradeSheet — 종목 차트와 같은 창).
// 숫자 = src/mobileTrades.ts acctTradeView(종목마다 종목 차트와 같은 mobileTradeView — 과표 계산기 행 = PC 계산기 · 계산기 없는 종목(해외 등)은 깃발 + markLedger).
// 보여 주기·고르기만 — 저장·fetch 0(맨 위 PhotoTradeFixCard의 「바로잡기」만 onPatch로 지난 보유 기록을 고친다 — 사용자가 누를 때만) · 금액 숨김이면 금액·수량 가림(가격·% 는 그대로) · 뒤로 가기 = 창 먼저(backRef).
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Camera } from 'lucide-react';
import { taxCalcStocks, buildTaxStockRows } from './KrEtfTaxMatrix';
import { acctTradeView, tradeDayLabel, tradeMonthLabel } from '../mobileTrades';
import { MASK } from '../mobileView';
import { MARK_COLOR } from './TradeMarks';
import MobileTradeSheet from './MobileTradeSheet';
import PhotoTradeFixCard from './PhotoTradeFixCard';

const RESET = { border: 0, margin: 0, padding: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer', WebkitTapHighlightColor: 'transparent', textAlign: 'inherit' };
const ICON_BTN = { ...RESET, flex: 'none', width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' };
const ELLIPSIS = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };
const FMT_INT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });
const FMT_USD = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const FMT_QTY = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 });
const FMT_PCT = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TABS = [['all', '전체'], ['b', '매수'], ['s', '매도'], ['stock', '종목']];

export default function MobileAcctTrades({ C, hideAmounts, acct, name, trades, onClose, backRef, onPatch, onFixPhoto = null }) {
  const [tab, setTab] = useState('all');
  const [sel, setSel] = useState(null);   // { key, focus } — 종목 「매매 내역」 창
  const us = acct?.accountType === 'overseas';
  const view = useMemo(() => {
    if (!acct) return acctTradeView(null, [], {}, 'KRW');
    const taxRows = us ? [] : buildTaxStockRows(acct, taxCalcStocks(acct), []);
    return acctTradeView(acct, taxRows, trades || {}, us ? 'USD' : 'KRW');
  }, [acct, trades, us]);

  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape' && !sel) onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [sel, onClose]);
  useEffect(() => {
    if (!backRef) return undefined;
    backRef.current = () => { if (sel) { setSel(null); return true; } return false; };
    return () => { if (backRef.current) backRef.current = null; };
  }, [backRef, sel]);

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

  const { sum, months, stocks, rows } = view;
  const count = (side) => rows.filter((r) => r.side === side).length;
  const selStock = sel ? stocks.find((s) => s.key === sel.key) : null;

  const stat = (label, main, sub) => (
    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
      <span style={{ fontSize: 12.5, color: C.sub }}>{label}</span>
      <span style={{ fontSize: 15.5, fontWeight: 700, fontVariantNumeric: 'tabular-nums', ...ELLIPSIS }}>{main}</span>
      {sub && <span style={{ fontSize: 12.5, color: C.sub, fontVariantNumeric: 'tabular-nums', ...ELLIPSIS }}>{sub}</span>}
    </div>
  );

  const tradeRow = (r) => {
    const buy = r.side === 'b';
    return (
      <button key={r.uid} type="button" onClick={() => setSel({ key: r.stock, focus: [r.key] })}
        style={{ ...RESET, width: '100%', minHeight: 64, display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderBottom: `1px solid ${C.line}` }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
            <span style={{ flex: 'none', fontSize: 12, fontWeight: 700, color: '#ffffff', background: MARK_COLOR[r.side], borderRadius: 5, padding: '1px 6px', lineHeight: '17px' }}>{buy ? '매수' : '매도'}</span>
            <span style={{ flex: 'none', fontSize: 13.5, color: C.sub, fontVariantNumeric: 'tabular-nums' }}>{r.d ? tradeDayLabel(r.d) : '일자 없음'}</span>
            <span style={{ fontSize: 15, fontWeight: 600, minWidth: 0, ...ELLIPSIS }}>{r.stockName}</span>
          </div>
          <span style={{ fontSize: 13, color: C.sub, fontVariantNumeric: 'tabular-nums', ...ELLIPSIS }}>
            {qty(r.qty)}{r.px > 0 ? ` · ${price(r.px)}` : ''}
          </span>
        </div>
        <div style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3, maxWidth: '46%' }}>
          {r.pnl != null ? (
            <>
              <span style={{ fontSize: 15.5, fontWeight: 700, color: hideAmounts ? C.text : tone(r.pnl), fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{signed(r.pnl)}</span>
              <span style={{ fontSize: 12.5, color: C.sub, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                {r.kind === 'real' ? '실현' : '평가'} <span style={{ color: tone(r.pnl), fontWeight: 600 }}>{pct(r.rate)}</span>
              </span>
            </>
          ) : (
            <span style={{ fontSize: 13, color: C.sub, ...ELLIPSIS }}>{r.reason || (r.amount != null ? amt(r.amount) : '-')}</span>
          )}
        </div>
        <ChevronRight size={16} style={{ flex: 'none', color: C.sub }} />
      </button>
    );
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="매매 내역" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', background: C.bg, color: C.text }}>
      <div style={{ height: 56, flex: 'none', display: 'flex', alignItems: 'center', padding: '0 4px', borderBottom: `1px solid ${C.line}` }}>
        <button type="button" aria-label="뒤로" title="뒤로" onClick={onClose} style={{ ...ICON_BTN, color: C.text }}><ChevronLeft size={26} /></button>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <span style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-0.4px', ...ELLIPSIS }}>매매 내역</span>
          {name && <span style={{ fontSize: 12.5, color: C.sub, ...ELLIPSIS }}>{name}</span>}
        </div>
        {onFixPhoto && <button type="button" aria-label="주문내역 사진으로 매매 내역 정정" title="주문내역 사진으로 매매 내역 정정" onClick={onFixPhoto} style={{ ...ICON_BTN, color: C.text }}><Camera size={22} /></button>}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch', padding: '12px 16px calc(28px + env(safe-area-inset-bottom, 0px))' }}>
        <PhotoTradeFixCard C={C} acct={acct} us={us} hideAmounts={hideAmounts} onPatch={onPatch} />
        {!rows.length ? (
          <div style={{ padding: '56px 0', textAlign: 'center', color: C.sub, fontSize: 14 }}>매매 기록이 없습니다</div>
        ) : (
          <>
            <div style={{ background: C.card, border: `1px solid ${C.line}`, borderRadius: 14, padding: '14px 16px', marginBottom: 12 }}>
              {sum.realized != null && (
                <div style={{ paddingBottom: 12, marginBottom: 12, borderBottom: `1px solid ${C.line}` }}>
                  <div style={{ fontSize: 13, color: C.sub }}>실현손익</div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 2 }}>
                    <span style={{ fontSize: 26, fontWeight: 800, color: hideAmounts ? C.text : tone(sum.realized), fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.5px' }}>{signed(sum.realized)}</span>
                    {sum.realizedRate != null && <span style={{ fontSize: 15, fontWeight: 700, color: tone(sum.realized), fontVariantNumeric: 'tabular-nums' }}>{pct(sum.realizedRate)}</span>}
                  </div>
                </div>
              )}
              <div style={{ display: 'flex', gap: 10 }}>
                {stat('매수', `${sum.buyCount}건`, sum.buyAmt > 0 ? amt(sum.buyAmt) : '')}
                {stat('매도', `${sum.sellCount}건`, sum.sellAmt > 0 ? amt(sum.sellAmt) : '')}
                {stat('종목', `${stocks.length}개`, '')}
              </div>
            </div>

            <div role="tablist" aria-label="매매 고르기" style={{ display: 'flex', gap: 4, padding: 3, borderRadius: 10, background: C.chip, marginBottom: 6 }}>
              {TABS.map(([k, label]) => {
                const on = tab === k;
                const n = k === 'all' ? rows.length : k === 'stock' ? stocks.length : count(k);
                return (
                  <button key={k} type="button" role="tab" aria-selected={on} onClick={() => setTab(k)}
                    style={{ ...RESET, flex: 1, height: 34, borderRadius: 8, textAlign: 'center', fontSize: 14, fontWeight: on ? 700 : 500, background: on ? C.segOn : 'transparent', color: on ? C.text : C.sub }}>
                    {label} <span style={{ fontSize: 12.5, opacity: 0.8 }}>{n}</span>
                  </button>
                );
              })}
            </div>

            {tab === 'stock' ? stocks.map((s) => (
              <button key={s.key} type="button" onClick={() => setSel({ key: s.key, focus: [] })}
                style={{ ...RESET, width: '100%', minHeight: 60, display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderBottom: `1px solid ${C.line}` }}>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 15.5, fontWeight: 600, ...ELLIPSIS }}>{s.name}</span>
                  <span style={{ fontSize: 13, color: C.sub, fontVariantNumeric: 'tabular-nums', ...ELLIPSIS }}>
                    매수 {s.view.sum.buyCount}건 · 매도 {s.view.sum.sellCount}건{s.held ? '' : ' · 보유 없음'}
                  </span>
                </div>
                {s.view.sum.realized != null && (
                  <div style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3, maxWidth: '46%' }}>
                    <span style={{ fontSize: 15.5, fontWeight: 700, color: hideAmounts ? C.text : tone(s.view.sum.realized), fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{signed(s.view.sum.realized)}</span>
                    <span style={{ fontSize: 12.5, color: C.sub, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      실현 <span style={{ color: tone(s.view.sum.realized), fontWeight: 600 }}>{pct(s.view.sum.realizedRate)}</span>
                    </span>
                  </div>
                )}
                <ChevronRight size={16} style={{ flex: 'none', color: C.sub }} />
              </button>
            )) : months.map((m) => {
              const list = tab === 'all' ? m.rows : m.rows.filter((r) => r.side === tab);
              if (!list.length) return null;
              return (
                <section key={m.ym || 'none'} aria-label={tradeMonthLabel(m.ym)}>
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, padding: '14px 2px 6px', borderBottom: `1px solid ${C.line}` }}>
                    <span style={{ fontSize: 13.5, fontWeight: 700, color: C.sub }}>{tradeMonthLabel(m.ym)}</span>
                    {m.realized != null && tab !== 'b' && (
                      <span style={{ fontSize: 12.5, color: C.sub }}>실현 <b style={{ color: hideAmounts ? C.text : tone(m.realized), fontVariantNumeric: 'tabular-nums' }}>{signed(m.realized)}</b></span>
                    )}
                  </div>
                  {list.map(tradeRow)}
                </section>
              );
            })}
          </>
        )}
      </div>

      {selStock && (
        <MobileTradeSheet C={C} name={selStock.name} acctName={name} market={us ? 'us' : 'kr'} view={selStock.view} focus={sel.focus}
          hideAmounts={hideAmounts} onClose={() => setSel(null)} />
      )}
    </div>
  );
}
