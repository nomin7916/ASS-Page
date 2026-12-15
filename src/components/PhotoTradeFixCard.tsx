// @ts-nocheck
// 휴대폰 계좌 「매매내역」 맨 위 — 주문내역 사진(2026-12-15 전 방식)으로 늘어난 지난 보유 기록 바로잡기(사용자 신고 2026-12-15).
// 계산 = src/photoTradeFix.ts(planPhotoTradeFix · applyPhotoTradeFix · 되돌리기) — 이 파일은 보여 주기·고르기·누르기뿐.
// ⚠️ 사용자가 미리 보기를 보고 「바로잡기」를 누를 때만 바꾼다(지난 보유 기록·매매 기록만 — 계좌 표·예수금은 그대로).
import React, { useMemo, useState } from 'react';
import { planPhotoTradeFix, applyPhotoTradeFix, photoTradeFixUndo, undoPhotoTradeFix } from '../photoTradeFix';
import { generateId } from '../utils';
import { MASK } from '../mobileView';

const RESET = { border: 0, margin: 0, padding: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer', WebkitTapHighlightColor: 'transparent', textAlign: 'inherit' };
const FMT_QTY = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 });
const FMT_USD = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const FMT_INT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });
const day = (d) => (d && d.length >= 10 ? `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : d || '');

export default function PhotoTradeFixCard({ C, acct, us, hideAmounts, onPatch }) {
  const can = !!onPatch;
  const plan = useMemo(() => (acct && can ? planPhotoTradeFix(acct) : null), [acct, can]);
  const [open, setOpen] = useState(false);
  const [drop, setDrop] = useState({});      // 매매 기록으로 옮기지 않을 사진 매매 id
  const [done, setDone] = useState(null);    // { undo, n } — 바로잡은 뒤 되돌리기
  const qty = (v) => (hideAmounts ? MASK : `${FMT_QTY.format(v)}주`);
  const px = (v) => (v > 0 ? (us ? `$${FMT_USD.format(v)}` : `${FMT_INT.format(Math.round(v))}원`) : '-');
  const card = { background: C.card, border: `1px solid ${C.line}`, borderRadius: 14, padding: '12px 14px', marginBottom: 12 };
  const btn = (bg, fg) => ({ ...RESET, height: 38, padding: '0 14px', borderRadius: 9, fontSize: 14, fontWeight: 700, background: bg, color: fg, textAlign: 'center' });

  if (done) {
    return (
      <div style={{ ...card, display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ flex: 1, fontSize: 14 }}>지난 보유 기록 {done.n}개를 바로잡았습니다</span>
        <button type="button" onClick={() => { onPatch((p) => undoPhotoTradeFix(p, done.undo)); setDone(null); }} style={btn(C.chip, C.text)}>되돌리기</button>
      </div>
    );
  }
  if (!plan) return null;

  const apply = () => {
    const keep = plan.trades.filter((t) => !drop[t.id]).map((t) => t.id);
    const undo = photoTradeFixUndo(acct);
    onPatch((p) => {
      const fresh = planPhotoTradeFix(p);
      return fresh ? applyPhotoTradeFix(p, fresh, keep, generateId) : p;
    });
    setDone({ undo, n: plan.rows.length });
    setOpen(false);
  };

  return (
    <div style={card} aria-label="사진 매매로 늘어난 지난 보유 기록">
      <div style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 6 }}>사진 매매로 늘어난 지난 보유 기록</div>
      {plan.stocks.map((s) => {
        const rs = plan.rows.filter((r) => r.k === s.k);
        const last = rs[rs.length - 1];
        const big = rs.reduce((a, r) => (r.before > a.before ? r : a), rs[0]);
        return (
          <div key={s.k} style={{ fontSize: 13.5, color: C.sub, lineHeight: 1.5 }}>
            <span style={{ color: C.text, fontWeight: 600 }}>{s.name}</span> · {day(s.from)}~{day(last.date)} 기록 {rs.length}개 · {qty(big.before)} → {qty(big.after)}
          </div>
        );
      })}
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button type="button" onClick={() => setOpen((v) => !v)} style={btn(C.chip, C.text)}>{open ? '접기' : '미리 보기'}</button>
        <button type="button" onClick={apply} style={btn(C.up, '#ffffff')}>바로잡기</button>
      </div>
      {open && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: C.sub, margin: '4px 0' }}>보유 기록</div>
          {plan.rows.map((r) => (
            <div key={`${r.date}|${r.k}`} style={{ display: 'flex', gap: 8, fontSize: 13, padding: '5px 0', borderBottom: `1px solid ${C.line}`, fontVariantNumeric: 'tabular-nums' }}>
              <span style={{ flex: 'none', width: 44, color: C.sub }}>{day(r.date)}</span>
              <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{plan.stocks.length > 1 ? `${r.name} ` : ''}{qty(r.before)} → <b>{qty(r.after)}</b></span>
              {!hideAmounts && r.after > 0 && r.before > 0 && <span style={{ flex: 'none', color: C.sub }}>평균 {px(r.costAfter / r.after)}</span>}
            </div>
          ))}
          <div style={{ fontSize: 13, fontWeight: 700, color: C.sub, margin: '12px 0 4px' }}>매매 내역에 남길 사진 매매</div>
          {plan.trades.map((t) => (
            <label key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, padding: '6px 0', borderBottom: `1px solid ${C.line}`, fontVariantNumeric: 'tabular-nums', cursor: 'pointer' }}>
              <input type="checkbox" checked={!drop[t.id]} onChange={(e) => setDrop((d) => ({ ...d, [t.id]: !e.target.checked }))} style={{ width: 18, height: 18 }} />
              <span style={{ flex: 'none', width: 44, color: C.sub }}>{day(t.d)}</span>
              <span style={{ flex: 'none', fontWeight: 700, color: t.side === 'buy' ? C.up : C.down }}>{t.side === 'buy' ? '매수' : '매도'}</span>
              <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{qty(t.qty)} · {px(t.price)}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
