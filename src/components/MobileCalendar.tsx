// @ts-nocheck
// 휴대폰 「투자달력」 화면(사용자 확정 2026-12-17 시안 — 대시보드 단추 줄 「투자달력」): 달 보기(그날 수익률·기록 점) + 그날 기록 +
// 기록 창(목표비중·투자기록·수량변경·종목이관·가계부·메모) + 그날 계좌별 현황.
// ⚠️ 기록 원본·쓰기 규칙은 PC 메모 달력(CalendarModal)과 같다 — src/mobileCalendar.ts 머리말. 저장은 App의 같은 핸들러(cal 묶음)만.
// ⚠️ 계좌별 현황 = App buildHistDetail(PC 달력·통합 대시보드 추이 팝업과 같은 utils.buildHistDetailRows) · 수량변경 종가 = App calQtyCloses.
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { buildQtyChangesByDate, collectTransferRows, generateId, formatFundPrice } from '../utils';
import { ledgerEventsByDate } from '../ledger';
import { getTodayKST } from '../hooks/useMarketCalendar';
import { MASK, fmtWon, fmtSigned, fmtPct, fmtUsd, fmtQty } from '../mobileView';
import {
  CAL_KINDS, CAL_KIND_META, monthCells, groupNotes, groupTransfers, groupLedger, dayItems, dayKindsOf,
  monthSummary, onOrBefore, upsertMemo, deleteMemo, applyNoteDrafts, prependNote, writableAccounts,
} from '../mobileCalendar';

const RESET = { border: 0, padding: 0, margin: 0, background: 'transparent', font: 'inherit', color: 'inherit', cursor: 'pointer', WebkitTapHighlightColor: 'transparent', textAlign: 'inherit' };
const ICON_BTN = { ...RESET, flex: 'none', width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' };
const ELLIPSIS = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };
const WD = ['일', '월', '화', '수', '목', '금', '토'];

const abbrWon = (n) => {
  const a = Math.abs(n), s = n < 0 ? '-' : n > 0 ? '+' : '';
  if (a >= 1e8) return `${s}${(a / 1e8).toFixed(2)}억`;
  if (a >= 1e4) return `${s}${fmtWon(a / 1e4)}만`;
  return `${s}${fmtWon(a)}`;
};

export default function MobileCalendar({ C, hideAmounts, cal, onClose, backRef }) {
  const todayStr = getTodayKST();
  const ty = parseInt(todayStr.slice(0, 4), 10);
  const tm = parseInt(todayStr.slice(5, 7), 10) - 1;
  const [ym, setYm] = useState({ y: ty, m: tm });
  const [sel, setSel] = useState(todayStr);
  const [shown, setShown] = useState(CAL_KINDS);   // 「▽ 전체」 창에서 고른 종류(시안 B — 사용자 확정 2026-12-19) · 처음 = 모두
  const [kindOpen, setKindOpen] = useState(false);
  const [sheet, setSheet] = useState(null);   // { type: 'item', item } | { type: 'new' } | { type: 'detail' }
  const [text, setText] = useState('');
  const [drafts, setDrafts] = useState({});
  const [newKind, setNewKind] = useState('memo');
  const [newPid, setNewPid] = useState('');
  const dark = C.scheme === 'dark';
  const up = C.up, down = C.down;
  const tone = (v) => (v > 0 ? up : v < 0 ? down : C.sub);
  const money = (n, cur) => (hideAmounts ? MASK : cur === 'USD' ? fmtUsd(n) : `${fmtWon(n)}원`);
  const signedMoney = (n, cur) => (hideAmounts ? MASK : cur === 'USD' ? `${n > 0 ? '+' : ''}${fmtUsd(n)}` : `${fmtSigned(n)}원`);
  const kindTag = (k) => {
    const meta = CAL_KIND_META[k];
    return <span style={{ flex: 'none', minWidth: 58, height: 24, padding: '0 8px', boxSizing: 'border-box', borderRadius: 7, background: meta.bg, color: dark ? meta.fgDark : meta.fg, fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{meta.label}</span>;
  };

  useEffect(() => {
    if (!backRef) return undefined;
    backRef.current = () => { if (kindOpen) { setKindOpen(false); return true; } if (sheet) { setSheet(null); return true; } return false; };
    return () => { backRef.current = null; };
  }, [backRef, sheet, kindOpen]);

  const portfolios = cal.portfolios || [];
  const memos = cal.memos || {};
  const notes = useMemo(() => groupNotes(portfolios), [portfolios]);
  const qty = useMemo(() => buildQtyChangesByDate(portfolios), [portfolios]);
  const transfers = useMemo(() => groupTransfers(portfolios, collectTransferRows), [portfolios]);
  const todayYm = todayStr.slice(0, 7);
  const ledger = useMemo(() => groupLedger([ym.y - 1, ym.y, ym.y + 1], (yy) => ledgerEventsByDate(cal.ledgerBooks || [], yy, todayYm)), [cal.ledgerBooks, ym.y, todayYm]);
  const src = { memos, notes, qty, transfers, ledger };

  const metricsByDate = useMemo(() => {
    const out = {};
    (cal.metricsHistory || []).forEach((h) => { if (h && h.date) out[h.date] = h; });
    return out;
  }, [cal.metricsHistory]);
  const latestDate = useMemo(() => {
    let l = null;
    (cal.metricsHistory || []).forEach((h) => { if (h && h.date && (!l || h.date > l)) l = h.date; });
    return l;
  }, [cal.metricsHistory]);
  const fxKeys = useMemo(() => (cal.fxHistory ? Object.keys(cal.fxHistory).sort() : []), [cal.fxHistory]);
  const y10Keys = useMemo(() => (cal.us10yHistory ? Object.keys(cal.us10yHistory).sort() : []), [cal.us10yHistory]);
  const krHol = cal.holidays?.kr || [];

  const cells = useMemo(() => monthCells(ym.y, ym.m), [ym]);
  const summary = useMemo(() => monthSummary(cal.metricsHistory, ym.y, ym.m, cal.todayReturnRate, latestDate), [cal.metricsHistory, ym, cal.todayReturnRate, latestDate]);
  const kindCount = useMemo(() => {
    const n = Object.fromEntries(CAL_KINDS.map((k) => [k, 0]));
    cells.forEach((c) => { if (c.key) dayItems(c.key, src, hideAmounts).forEach((it) => { if (n[it.kind] != null) n[it.kind] += 1; }); });
    return n;
  }, [cells, src, hideAmounts]);
  const monthCount = CAL_KINDS.reduce((a, k) => a + kindCount[k], 0);
  const allShown = shown.length === CAL_KINDS.length;
  const isShown = (k) => shown.includes(k);
  const toggleKind = (k) => setShown((cur) => (cur.includes(k) ? cur.filter((x) => x !== k) : CAL_KINDS.filter((x) => x === k || cur.includes(x))));
  const kindLabel = allShown ? '전체' : shown.length === 1 ? CAL_KIND_META[shown[0]].label : `${shown.length}개`;

  const snapOf = (key) => {
    const raw = metricsByDate[key];
    if (!raw) return null;
    const isT = key === latestDate;
    return {
      raw,
      cum: isT && cal.todayReturnRate != null ? cal.todayReturnRate : raw.monthlyChange,
      fx: isT && cal.liveFx != null ? cal.liveFx : onOrBefore(cal.fxHistory, fxKeys, key),
      y10: isT && cal.liveUs10y != null ? cal.liveUs10y : onOrBefore(cal.us10yHistory, y10Keys, key),
    };
  };

  const items = dayItems(sel, src, hideAmounts).filter((it) => isShown(it.kind));
  const snap = snapOf(sel);
  const selDow = new Date(Number(sel.slice(0, 4)), Number(sel.slice(5, 7)) - 1, Number(sel.slice(8, 10))).getDay();
  const selTitle = `${Number(sel.slice(5, 7))}월 ${Number(sel.slice(8, 10))}일 (${WD[selDow]})`;

  const moveMonth = (d) => setYm(({ y, m }) => { const t = m + d; return { y: y + Math.floor(t / 12), m: ((t % 12) + 12) % 12 }; });
  const goToday = () => { setYm({ y: ty, m: tm }); setSel(todayStr); };

  const openItem = (it) => {
    setDrafts({});
    if (it.kind === 'memo') {
      const m = (Array.isArray(memos[sel]) ? memos[sel] : []).find((x) => x && x.id === it.ref);
      setText(m?.content || '');
    }
    setSheet({ type: 'item', item: it, day: sel });
  };
  const openNew = () => {
    const w = writableAccounts(portfolios);
    setText('');
    setNewKind('memo');
    setNewPid((w.find((p) => p.id === cal.activePortfolioId) || w[0])?.id || '');
    setSheet({ type: 'new', day: sel });
  };
  const notesOf = (pid) => {
    const p = portfolios.find((x) => x && x.id === pid);
    return Array.isArray(p?.investmentNotes) ? p.investmentNotes : [];
  };
  const saveMemo = (memoId) => {
    const next = upsertMemo(memos, sheet.day, memoId, text, generateId(), Date.now());
    if (next && cal.onUpdateMemos) cal.onUpdateMemos(next);
    setSheet(null);
  };
  const removeMemo = (memoId) => {
    if (cal.onUpdateMemos) cal.onUpdateMemos(deleteMemo(memos, sheet.day, memoId));
    setSheet(null);
  };
  const saveNotes = (pid) => {
    if (Object.keys(drafts).length && cal.onUpdateInvestmentNotes) cal.onUpdateInvestmentNotes(pid, applyNoteDrafts(notesOf(pid), drafts));
    setSheet(null);
  };
  const removeNote = (pid, id) => {
    if (cal.onUpdateInvestmentNotes) cal.onUpdateInvestmentNotes(pid, notesOf(pid).filter((n) => !n || n.id !== id));
  };
  const saveNew = () => {
    if (!text.trim()) { setSheet(null); return; }
    if (newKind === 'note') {
      if (newPid && cal.onUpdateInvestmentNotes) cal.onUpdateInvestmentNotes(newPid, prependNote(notesOf(newPid), generateId(), sheet.day, text));
      setSheet(null);
      return;
    }
    saveMemo(null);
  };

  const cardStyle = { background: C.card, borderRadius: 14 };
  const btnLine = { ...RESET, height: 46, borderRadius: 12, border: `1px solid ${C.line2}`, color: C.text, fontSize: 15, fontWeight: 600, textAlign: 'center' };
  const btnFill = { ...RESET, height: 46, borderRadius: 12, background: C.text, color: C.bg, fontSize: 15, fontWeight: 700, textAlign: 'center' };
  const areaStyle = { width: '100%', boxSizing: 'border-box', minHeight: 110, resize: 'vertical', borderRadius: 12, border: `1px solid ${C.line2}`, background: C.bg, color: C.text, font: 'inherit', fontSize: 15, lineHeight: 1.5, padding: '10px 12px' };
  const th = { fontWeight: 500, color: C.sub, fontSize: 12, padding: '8px 4px', borderBottom: `1px solid ${C.line2}` };
  const td = { padding: '10px 4px', borderBottom: `1px solid ${C.line}`, verticalAlign: 'middle' };

  const snapBand = (s) => (s ? (
    <div style={{ padding: '10px 12px', borderRadius: 12, background: C.bg, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', rowGap: 8, columnGap: 6, fontSize: 12 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ color: C.sub }}>총자산</span><span style={{ fontWeight: 600 }}>{hideAmounts ? MASK : `${abbrWon(s.raw.evalAmount).replace('+', '')}`}</span></div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ color: C.sub }}>그날 수익</span><span style={{ fontWeight: 600, color: tone(s.raw.dodAbsChange) }}>{s.raw.dodAbsChange == null ? '-' : `${hideAmounts ? MASK : abbrWon(s.raw.dodAbsChange)} (${fmtPct(s.raw.dodChange)}%)`}{s.raw.spanFrom ? '*' : ''}</span></div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ color: C.sub }}>수익률</span><span style={{ fontWeight: 600, color: tone(s.cum) }}>{s.cum == null ? '-' : `${fmtPct(s.cum)}%`}</span></div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ color: C.sub }}>환율</span><span style={{ fontWeight: 600 }}>{s.fx != null ? fmtWon(s.fx) : '-'}</span></div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ color: C.sub }}>US10Y</span><span style={{ fontWeight: 600 }}>{s.y10 != null ? `${Number(s.y10).toFixed(2)}%` : '-'}</span></div>
    </div>
  ) : null);

  // ── 기록 창 내용(PC 패드와 같은 원본 · 라이브 재조회) ──
  const sheetBody = () => {
    if (!sheet) return null;
    const day = sheet.day;
    if (sheet.type === 'detail') {
      let r = null;
      try { r = cal.buildHistDetail ? cal.buildHistDetail(day) : null; } catch { r = null; }
      const rows = (r && r.rows) || [];
      if (!rows.length) return <div style={{ padding: '28px 0', textAlign: 'center', color: C.sub }}>해당 날짜 데이터 없음</div>;
      return (
        <>
          <div style={{ padding: '4px 0 14px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <span style={{ fontSize: 13, color: C.sub }}>총 평가금액</span>
            <span style={{ marginTop: 4, fontSize: 26, fontWeight: 700, letterSpacing: '-0.8px' }}>{money(r.totalEval)}</span>
            <span style={{ marginTop: 4, fontSize: 14, fontWeight: 500, color: tone(r.totalProfit) }}>{signedMoney(r.totalProfit)}{r.totalReturnRate == null ? '' : ` (${fmtPct(r.totalReturnRate)}%)`}</span>
          </div>
          <div style={{ display: 'flex', padding: '8px 0', fontSize: 12, color: C.sub, borderTop: `1px solid ${C.line}` }}><span style={{ flex: 1 }}>계좌 · 비중 · 예수금</span><span>평가금액 · 수익률</span></div>
          {rows.map((x) => (
            <div key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 0', borderTop: `1px solid ${C.line}` }}>
              <span style={{ width: 8, height: 8, borderRadius: 4, flex: 'none', background: x.rowColor || C.line2 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 600, ...ELLIPSIS }}>{x.name}</div>
                <div style={{ fontSize: 12.5, color: C.sub, marginTop: 2, ...ELLIPSIS }}>{x.weight == null ? '-' : `${x.weight.toFixed(1)}%`} · 예수금 {money(x.depositAmount)}</div>
              </div>
              <div style={{ textAlign: 'right', flex: 'none' }}>
                <div style={{ fontSize: 15, fontWeight: 600 }}>{money(x.evalAmount)}</div>
                <div style={{ fontSize: 12.5, marginTop: 2, color: tone(x.returnRate) }}>{x.returnRate == null || !Number.isFinite(x.returnRate) ? '-' : `${fmtPct(x.returnRate)}%`}</div>
              </div>
            </div>
          ))}
          <div style={{ display: 'flex', alignItems: 'center', padding: '14px 0 4px', borderTop: `1px solid ${C.line2}`, fontWeight: 700, fontSize: 15 }}>
            <span style={{ flex: 1 }}>소계 · 원금 {money(r.totalPrincipal)}</span>
            <span>{money(r.totalEval)}</span>
          </div>
        </>
      );
    }
    if (sheet.type === 'new') {
      const w = writableAccounts(portfolios);
      return (
        <>
          <div style={{ padding: 4, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 4, background: C.chip, borderRadius: 14 }}>
            {[['memo', '메모'], ['note', '투자기록']].map(([k, l]) => (
              <button key={k} type="button" aria-pressed={newKind === k} onClick={() => setNewKind(k)} style={{ ...RESET, height: 38, borderRadius: 11, textAlign: 'center', fontSize: 15, fontWeight: newKind === k ? 600 : 500, background: newKind === k ? C.segOn : 'transparent', color: newKind === k ? C.text : C.sub }}>{l}</button>
            ))}
          </div>
          {newKind === 'note' && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12, fontSize: 14, color: C.sub }}>
              계좌
              <select value={newPid} onChange={(e) => setNewPid(e.target.value)} style={{ flex: 1, height: 42, borderRadius: 10, border: `1px solid ${C.line2}`, background: C.bg, color: C.text, font: 'inherit', fontSize: 15, padding: '0 10px' }}>
                {w.map((p) => <option key={p.id} value={p.id}>{p.name || '계좌'}</option>)}
              </select>
            </label>
          )}
          <textarea aria-label="내용" autoFocus value={text} onChange={(e) => setText(e.target.value)} style={{ ...areaStyle, marginTop: 12, minHeight: 150 }} />
          <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            <button type="button" onClick={() => setSheet(null)} style={btnLine}>취소</button>
            <button type="button" onClick={saveNew} disabled={newKind === 'note' && !newPid} style={btnFill}>저장</button>
          </div>
        </>
      );
    }
    const it = sheet.item;
    if (it.kind === 'memo') {
      const exists = (Array.isArray(memos[day]) ? memos[day] : []).some((x) => x && x.id === it.ref);
      if (!exists) return <div style={{ padding: '28px 0', textAlign: 'center', color: C.sub }}>기록 없음</div>;
      return (
        <>
          <textarea aria-label="메모" value={text} onChange={(e) => setText(e.target.value)} style={{ ...areaStyle, minHeight: 160 }} />
          <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            <button type="button" onClick={() => removeMemo(it.ref)} style={btnLine}>삭제</button>
            <button type="button" onClick={() => saveMemo(it.ref)} style={btnFill}>저장</button>
          </div>
        </>
      );
    }
    if (it.kind === 'note') {
      const g = (notes[day] || []).find((x) => x.portfolioId === it.ref);
      if (!g) return <div style={{ padding: '28px 0', textAlign: 'center', color: C.sub }}>기록 없음</div>;
      return (
        <>
          <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>{g.accountName}{g.deleted ? ' (삭제됨)' : ''}</div>
          {g.notes.map((n) => (
            <div key={n.id} style={{ marginBottom: 10 }}>
              <textarea aria-label="투자기록" value={drafts[n.id] != null ? drafts[n.id] : (n.content || '')} onChange={(e) => { const v = e.target.value; setDrafts((d) => ({ ...d, [n.id]: v })); }} style={areaStyle} />
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => removeNote(g.portfolioId, n.id)} style={{ ...RESET, height: 36, padding: '0 10px', fontSize: 13.5, color: C.sub }}>이 기록 삭제</button>
              </div>
            </div>
          ))}
          <div style={{ marginTop: 4, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            <button type="button" onClick={() => setSheet(null)} style={btnLine}>닫기</button>
            <button type="button" onClick={() => saveNotes(g.portfolioId)} style={btnFill}>저장</button>
          </div>
        </>
      );
    }
    if (it.kind === 'qty') {
      const g = (qty[day] || []).find((x) => x.portfolioId === it.ref);
      if (!g) return <div style={{ padding: '28px 0', textAlign: 'center', color: C.sub }}>기록 없음</div>;
      const closes = cal.qtyCloses ? cal.qtyCloses[`${g.portfolioId}|${day}`] || null : null;
      const q = (r, v) => (r.unit === 'krw' ? money(v, 'KRW') : fmtQty(v));
      return (
        <>
          <div style={{ fontSize: 16, fontWeight: 700 }}>{g.accountName}{g.deleted ? ' (삭제됨)' : ''}</div>
          <div style={{ fontSize: 12.5, color: C.sub, marginTop: 2 }}>{(g.rows || []).length}종목{g.origin === 'manual' ? ' · 자산검증 보정' : ''}</div>
          <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, marginTop: 8, fontSize: 13 }}>
            <thead><tr>
              <th scope="col" style={{ ...th, width: '42%', textAlign: 'left' }}>종목</th>
              <th scope="col" style={{ ...th, width: '26%', textAlign: 'right' }}>수량</th>
              <th scope="col" style={{ ...th, width: '14%', textAlign: 'right' }}>변화</th>
              <th scope="col" style={{ ...th, width: '18%', textAlign: 'right' }}>종가</th>
            </tr></thead>
            <tbody>
              {(g.rows || []).map((r, i) => {
                const c = closes ? closes[r.key] : null;
                const ctxt = !c ? '-' : g.currency === 'USD' ? fmtUsd(c.price) : r.type === 'fund' ? formatFundPrice(c.price) : fmtWon(c.price);
                return (
                  <tr key={i}>
                    <th scope="row" style={{ ...td, textAlign: 'left', fontWeight: 600 }}><div style={{ fontSize: 13 }}>{r.name}</div>{r.code ? <div style={{ fontSize: 11.5, color: C.sub, fontWeight: 400 }}>{r.code}</div> : null}</th>
                    <td style={{ ...td, textAlign: 'right', color: C.sub }}>{q(r, r.before)} → {q(r, r.after)}</td>
                    <td style={{ ...td, textAlign: 'right', fontWeight: 600, color: tone(r.delta) }}>{r.delta > 0 ? '+' : ''}{q(r, r.delta)}</td>
                    <td style={{ ...td, textAlign: 'right', color: c && !c.exact ? C.sub : C.text }}>{ctxt}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {Math.round(g.cashDelta || 0) !== 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 4px 0', fontSize: 13 }}>
              <span style={{ color: C.sub }}>예수금</span>
              <span>{money(g.cashBefore, g.currency)} → {money(g.cashAfter, g.currency)} <b style={{ color: tone(g.cashDelta) }}>{signedMoney(g.cashDelta, g.currency)}</b></span>
            </div>
          )}
        </>
      );
    }
    if (it.kind === 'transfer') {
      const g = (transfers[day] || []).find((x) => x.portfolioId === it.ref);
      if (!g) return <div style={{ padding: '28px 0', textAlign: 'center', color: C.sub }}>기록 없음</div>;
      return (
        <>
          <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>{g.accountName}{g.deleted ? ' (삭제됨)' : ''}</div>
          {g.rows.map((r, i) => (
            <div key={r.rowId || i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 0', borderTop: `1px solid ${C.line}` }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14.5, fontWeight: 600, ...ELLIPSIS }}>{r.name || r.code || '종목'}</div>
                <div style={{ fontSize: 12.5, marginTop: 2, color: r.role === 'out' ? down : up, ...ELLIPSIS }}>{r.role === 'out' ? `→ ${r.toName || '계좌'}` : `← ${r.fromName || '계좌'}`}{r.quantity > 0 ? ` · ${fmtQty(r.quantity)}주` : ''}</div>
              </div>
              <div style={{ textAlign: 'right', flex: 'none' }}>
                <div style={{ fontSize: 14.5, fontWeight: 600 }}>{money(r.market, r.currency || g.currency)}</div>
                {Math.round((r.market || 0) - (r.cost || 0)) !== 0 && <div style={{ fontSize: 12, color: C.sub, marginTop: 2 }}>매입원가 {money(r.cost, r.currency || g.currency)}</div>}
              </div>
            </div>
          ))}
        </>
      );
    }
    if (it.kind === 'rebalTarget') {
      const rec = (Array.isArray(memos[day]) ? memos[day] : []).find((x) => x && x.id === it.ref);
      if (!rec) return <div style={{ padding: '28px 0', textAlign: 'center', color: C.sub }}>기록 없음</div>;
      const g = (notes[day] || []).find((x) => x.portfolioId === rec.portfolioId);
      return (
        <>
          <div style={{ fontSize: 16, fontWeight: 700 }}>{rec.accountName || '계좌'}</div>
          <div style={{ fontSize: 12.5, color: C.sub, marginTop: 2 }}>{rec.targetMode === 'variable' ? '수시변경' : '고정'} · {rec.investMode === 'rebalance' ? '리밸런싱' : rec.investMode === 'targetAmount' ? '목표금액' : '적립식'}</div>
          <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, marginTop: 8, fontSize: 13 }}>
            <thead><tr>
              <th scope="col" style={{ ...th, width: '40%', textAlign: 'left' }}>종목</th>
              <th scope="col" style={{ ...th, width: '16%', textAlign: 'right' }}>목표</th>
              <th scope="col" style={{ ...th, width: '20%', textAlign: 'right' }}>이후수량</th>
              <th scope="col" style={{ ...th, width: '24%', textAlign: 'right' }}>평가금액</th>
            </tr></thead>
            <tbody>
              {(Array.isArray(rec.rows) ? rec.rows : []).map((r, i) => (
                <tr key={i}>
                  <th scope="row" style={{ ...td, textAlign: 'left', fontWeight: 600 }}><div style={{ fontSize: 13 }}>{r.name}</div>{r.code ? <div style={{ fontSize: 11.5, color: C.sub, fontWeight: 400 }}>{r.code}</div> : null}</th>
                  <td style={{ ...td, textAlign: 'right' }}>{Number(r.targetRatio || 0).toFixed(2)}%</td>
                  <td style={{ ...td, textAlign: 'right', color: C.sub }}>{r.expQty == null ? '-' : fmtQty(r.expQty)}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{money(r.expEval, rec.currency)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr>
              <th scope="row" style={{ ...td, textAlign: 'left', borderBottom: 0 }}>합계</th>
              <td style={{ ...td, textAlign: 'right', fontWeight: 700, borderBottom: 0 }}>{Number(rec.totalTargetRatio || 0).toFixed(2)}%</td>
              <td style={{ ...td, borderBottom: 0 }}><br /></td>
              <td style={{ ...td, textAlign: 'right', fontWeight: 700, borderBottom: 0 }}>{money(rec.totalExpEval, rec.currency)}</td>
            </tr></tfoot>
          </table>
          {g && g.notes.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>{kindTag('note')}<span style={{ fontSize: 13, color: C.sub }}>같은 날</span></div>
              {g.notes.map((n) => <div key={n.id} style={{ fontSize: 14, lineHeight: 1.55, whiteSpace: 'pre-wrap', marginBottom: 8 }}>{n.content || '내용 없음'}</div>)}
            </div>
          )}
        </>
      );
    }
    if (it.kind === 'ledger') {
      const g = (ledger[day] || []).find((x) => x.bookId === it.ref);
      if (!g) return <div style={{ padding: '28px 0', textAlign: 'center', color: C.sub }}>기록 없음</div>;
      return (
        <>
          <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>{g.bookName}</div>
          {g.events.map((e, i) => (
            <div key={i} style={{ padding: '12px 0', borderTop: `1px solid ${C.line}` }}>
              {e.kind === 'touch' ? (
                <>
                  <div style={{ fontSize: 12.5, color: C.sub }}>{e.ym} 가계부 정리</div>
                  <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>총지출 {money(e.reflectedExpense ?? e.actualExpense)}</div>
                  <div style={{ fontSize: 13, marginTop: 2, color: C.sub }}>전월 대비 {(e.momComparable && e.momDelta != null)
                    ? <span style={{ color: tone(e.momDelta) }}>{e.momDelta > 0 ? '▲' : e.momDelta < 0 ? '▼' : '·'} {money(Math.abs(e.momDelta))}{e.momRate != null ? ` (${(e.momRate * 100).toFixed(1)}%)` : ''}</span>
                    : '-'}</div>
                </>
              ) : (
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: 14 }}>{e.itemName} <span style={{ color: C.sub, fontSize: 12.5 }}>연단위</span></span>
                  <b style={{ fontSize: 14 }}>{money(e.amount)}</b>
                </div>
              )}
            </div>
          ))}
        </>
      );
    }
    return null;
  };

  const sheetHead = !sheet ? null
    : sheet.type === 'detail' ? <span style={{ height: 26, padding: '0 10px', borderRadius: 7, background: C.pill, fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center' }}>자산현황</span>
      : sheet.type === 'new' ? <span style={{ height: 26, padding: '0 10px', borderRadius: 7, background: C.pill, fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center' }}>새 기록</span>
        : kindTag(sheet.item.kind);

  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 30, background: C.bg, color: C.text, display: 'flex', flexDirection: 'column' }}>
      <div style={{ height: 56, flex: 'none', display: 'flex', alignItems: 'center', padding: '0 4px', borderBottom: `1px solid ${C.line}` }}>
        <button type="button" aria-label="대시보드로 돌아가기" onClick={onClose} style={{ ...ICON_BTN, color: C.text }}><ChevronLeft size={26} /></button>
        <h2 style={{ margin: 0, flex: 1, fontSize: 19, fontWeight: 700, letterSpacing: '-0.4px' }}>투자 달력</h2>
        <button type="button" onClick={goToday} style={{ ...RESET, height: 30, padding: '0 12px', marginRight: 2, borderRadius: 999, border: `1px solid ${C.line2}`, fontSize: 13.5, fontWeight: 600 }}>오늘</button>
        <button type="button" aria-label="기록 추가" onClick={openNew} style={{ ...ICON_BTN, color: C.text }}><Plus size={24} /></button>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain' }}>
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 18, height: 48 }}>
          <button type="button" aria-label="이전 달" onClick={() => moveMonth(-1)} style={{ ...ICON_BTN, width: 40, height: 40, color: C.sub }}><ChevronLeft size={22} /></button>
          <span style={{ fontSize: 18, fontWeight: 700 }}>{ym.y}년 {ym.m + 1}월</span>
          <button type="button" aria-label="다음 달" onClick={() => moveMonth(1)} style={{ ...ICON_BTN, width: 40, height: 40, color: C.sub }}><ChevronRight size={22} /></button>
          <button type="button" data-cal-kind-btn aria-haspopup="dialog" aria-label={`달력에 보일 기록: ${kindLabel}`} onClick={() => setKindOpen(true)}
            style={{ ...RESET, position: 'absolute', right: 12, top: 6, height: 36, maxWidth: 108, padding: '0 10px', borderRadius: 10, display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 600, background: allShown ? C.card : CAL_KIND_META.memo.bg, color: allShown ? C.text : (dark ? CAL_KIND_META.memo.fgDark : CAL_KIND_META.memo.fg) }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}><path d="M4 5h16l-6 8v5l-4 2v-7z" /></svg>
            <span style={ELLIPSIS}>{kindLabel}</span>
          </button>
        </div>

        <div style={{ margin: '0 16px', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1, background: C.line, borderRadius: 14, overflow: 'hidden' }}>
          <div style={{ background: C.card, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 3 }}><span style={{ fontSize: 12, color: C.sub }}>이달 수익</span><span style={{ fontSize: 14.5, fontWeight: 600, color: tone(summary.profit) }}>{summary.profit == null ? '-' : hideAmounts ? MASK : abbrWon(summary.profit)}</span></div>
          <div style={{ background: C.card, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 3 }}><span style={{ fontSize: 12, color: C.sub }}>누적 수익률</span><span style={{ fontSize: 14.5, fontWeight: 600, color: tone(summary.cum) }}>{summary.cum == null ? '-' : `${fmtPct(summary.cum)}%`}</span></div>
          <div style={{ background: C.card, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 3 }}><span style={{ fontSize: 12, color: C.sub }}>기록</span><span style={{ fontSize: 14.5, fontWeight: 600 }}>{monthCount}건</span></div>
        </div>

        <div style={{ height: 10 }} />

        <div style={{ padding: '0 12px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', height: 26, alignItems: 'center', textAlign: 'center', fontSize: 12, fontWeight: 600 }}>
            {WD.map((w, i) => <span key={w} style={{ color: i === 0 ? up : i === 6 ? down : C.sub }}>{w}</span>)}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', rowGap: 2 }}>
            {cells.map((c, i) => {
              if (!c.key) return <span key={i} style={{ height: 58 }} />;
              const isSel = c.key === sel, isToday = c.key === todayStr;
              const raw = metricsByDate[c.key];
              const p = raw && raw.dodAbsChange != null ? raw.dodChange : null;
              const kinds = dayKindsOf(dayItems(c.key, src, hideAmounts)).filter(isShown);
              const numColor = isToday ? '#FFFFFF' : (c.dow === 0 || krHol.includes(c.key)) ? up : c.dow === 6 ? down : c.key > todayStr ? C.sub : C.text;
              return (
                <button key={c.key} type="button" aria-label={`${ym.m + 1}월 ${c.day}일`} aria-pressed={isSel} onClick={() => setSel(c.key)}
                  style={{ ...RESET, height: 58, margin: '0 1px', paddingTop: 5, borderRadius: 12, background: isSel ? C.hl : 'transparent', boxShadow: isSel ? 'inset 0 0 0 1.5px #38BDF8' : 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                  <span style={{ minWidth: 22, height: 22, borderRadius: 11, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13.5, fontWeight: 600, background: isToday ? '#2563EB' : 'transparent', color: numColor }}>{c.day}</span>
                  <span style={{ height: 12, fontSize: 9.5, fontWeight: 600, color: tone(p) }}>{p == null ? '' : `${p > 0 ? '+' : ''}${Number(p).toFixed(2)}`}</span>
                  <span style={{ display: 'flex', gap: 3, height: 6 }}>{kinds.slice(0, 4).map((k) => <span key={k} style={{ width: 5, height: 5, borderRadius: '50%', background: CAL_KIND_META[k].dot }} />)}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ marginTop: 12, borderTop: `8px solid ${C.head}`, padding: '14px 16px calc(24px + env(safe-area-inset-bottom, 0px))' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 17, fontWeight: 700 }}>{selTitle}</span>
            <button type="button" onClick={openNew} style={{ ...RESET, height: 30, padding: '0 12px', borderRadius: 999, background: CAL_KIND_META.memo.bg, color: dark ? CAL_KIND_META.memo.fgDark : CAL_KIND_META.memo.fg, fontSize: 13, fontWeight: 600 }}>+ 기록</button>
          </div>

          {snap && (
            <button type="button" onClick={() => setSheet({ type: 'detail', day: sel })} disabled={!cal.buildHistDetail} style={{ ...RESET, ...cardStyle, marginTop: 10, display: 'block', width: '100%', boxSizing: 'border-box', padding: '12px 14px' }}>
              <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12.5, color: C.sub }}>
                <span>총자산</span>
                {cal.buildHistDetail && <span style={{ display: 'flex', alignItems: 'center', gap: 2 }}>계좌별 현황<ChevronRight size={14} /></span>}
              </span>
              <span style={{ display: 'block', marginTop: 2, fontSize: 19, fontWeight: 700 }}>{money(snap.raw.evalAmount)}</span>
              <span style={{ marginTop: 8, display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6, fontSize: 11.5 }}>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ color: C.sub }}>그날 수익</span><span style={{ fontWeight: 600, color: tone(snap.raw.dodAbsChange) }}>{snap.raw.dodAbsChange == null ? '-' : `${fmtPct(snap.raw.dodChange)}%`}{snap.raw.spanFrom ? '*' : ''}</span></span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ color: C.sub }}>누적</span><span style={{ fontWeight: 600, color: tone(snap.cum) }}>{snap.cum == null ? '-' : `${fmtPct(snap.cum)}%`}</span></span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ color: C.sub }}>환율</span><span style={{ fontWeight: 600 }}>{snap.fx != null ? fmtWon(snap.fx) : '-'}</span></span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ color: C.sub }}>US10Y</span><span style={{ fontWeight: 600 }}>{snap.y10 != null ? `${Number(snap.y10).toFixed(2)}%` : '-'}</span></span>
              </span>
            </button>
          )}

          <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {items.map((it) => (
              <button key={it.id} type="button" onClick={() => openItem(it)} style={{ ...RESET, ...cardStyle, display: 'flex', alignItems: 'center', gap: 10, padding: '11px 12px', opacity: it.deleted ? 0.6 : 1 }}>
                {kindTag(it.kind)}
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ fontSize: 14.5, fontWeight: 600, ...ELLIPSIS }}>{it.title}{it.deleted ? ' (삭제됨)' : ''}</span>
                  {it.text && <span style={{ fontSize: 12.5, color: C.sub, ...ELLIPSIS }}>{it.text}</span>}
                </span>
                <ChevronRight size={18} style={{ color: C.sub, flex: 'none' }} />
              </button>
            ))}
            {items.length === 0 && <div style={{ padding: '22px 0', textAlign: 'center', fontSize: 13.5, color: C.sub }}>기록 없음</div>}
          </div>
        </div>
      </div>

      {kindOpen && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 6 }}>
          <button type="button" aria-label="닫기" onClick={() => setKindOpen(false)} style={{ ...RESET, position: 'absolute', inset: 0, width: '100%', height: '100%', background: C.overlay }} />
          <div role="dialog" aria-modal="true" aria-label="달력에 보일 기록" data-cal-kind-sheet style={{ position: 'absolute', left: 0, right: 0, bottom: 0, background: C.sheet, color: C.text, borderRadius: '22px 22px 0 0', boxShadow: '0 -8px 30px rgba(0,0,0,0.25)', padding: '0 20px calc(22px + env(safe-area-inset-bottom, 0px))' }}>
            <div aria-hidden="true" style={{ width: 40, height: 5, borderRadius: 3, background: C.line2, margin: '8px auto 6px' }} />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 44 }}>
              <span style={{ fontSize: 17, fontWeight: 700 }}>달력에 보일 기록</span>
              <button type="button" onClick={() => setShown(CAL_KINDS)} disabled={allShown} style={{ ...RESET, height: 40, padding: '0 6px', fontSize: 13.5, fontWeight: 600, color: allShown ? C.sub : (dark ? CAL_KIND_META.memo.fgDark : CAL_KIND_META.memo.fg) }}>모두 켜기</button>
            </div>
            {CAL_KINDS.map((k) => {
              const on = isShown(k);
              return (
                <button key={k} type="button" role="checkbox" aria-checked={on} onClick={() => toggleKind(k)} style={{ ...RESET, width: '100%', height: 52, display: 'flex', alignItems: 'center', gap: 12, borderBottom: `1px solid ${C.line}` }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', flex: 'none', background: CAL_KIND_META[k].dot }} />
                  <span style={{ flex: 1, fontSize: 15, fontWeight: 600, color: on ? C.text : C.sub }}>{CAL_KIND_META[k].label}</span>
                  <span style={{ fontSize: 12.5, color: C.sub }}>이달 {kindCount[k]}건</span>
                  <span aria-hidden="true" style={{ width: 24, height: 24, borderRadius: 7, flex: 'none', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1.5px solid ${on ? C.text : C.line2}`, background: on ? C.text : 'transparent', color: C.bg }}>
                    {on && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>}
                  </span>
                </button>
              );
            })}
            <button type="button" onClick={() => setKindOpen(false)} style={{ ...btnFill, width: '100%', marginTop: 16 }}>닫기</button>
          </div>
        </div>
      )}

      {sheet && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 5 }}>
          <button type="button" aria-label="닫기" onClick={() => setSheet(null)} style={{ ...RESET, position: 'absolute', inset: 0, width: '100%', height: '100%', background: C.overlay }} />
          <div role="dialog" aria-modal="true" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '88%', display: 'flex', flexDirection: 'column', background: C.sheet, color: C.text, borderRadius: '22px 22px 0 0', boxShadow: '0 -8px 30px rgba(0,0,0,0.25)' }}>
            <div aria-hidden="true" style={{ width: 40, height: 5, borderRadius: 3, background: C.line2, margin: '8px auto 0' }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 8px 8px 20px' }}>
              {sheetHead}
              <span style={{ flex: 1, fontSize: 15, color: C.sub }}>{sheet.day}</span>
              <button type="button" aria-label="닫기" onClick={() => setSheet(null)} style={{ ...ICON_BTN, color: C.text }}><X size={22} /></button>
            </div>
            {sheet.type === 'item' && <div style={{ padding: '0 20px' }}>{snapBand(snapOf(sheet.day))}</div>}
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '14px 20px calc(24px + env(safe-area-inset-bottom, 0px))' }}>
              {sheetBody()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
