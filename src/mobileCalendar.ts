// @ts-nocheck
// 휴대폰 「투자달력」(사용자 확정 2026-12-17 시안 — 대시보드 단추 줄 · 달 보기 + 그날 기록 · 기록 창 · 계좌별 현황) 순수 로직.
// ⚠️ 기록은 PC 메모 달력(CalendarModal)과 같은 원본에서만 — calendarMemos(메모·목표비중) · investmentNotes(투자기록) ·
//    holdingSnapshots diff(수량변경, utils.buildQtyChangesByDate) · 입출금 원장 이관 태그(종목이관, utils.collectTransferRows) ·
//    가계부(ledger.ledgerEventsByDate). 여기서는 묶기·모양만 — 값을 새로 계산하지 않는다(사본 저장 금지).
// ⚠️ 쓰기도 PC와 같은 규칙(빈 글 = 삭제 · 새 투자기록은 앞에 넣음) — upsertMemo·applyNoteDrafts.
// (⚠️ import 0 — verify:mobile-calendar)

export const CAL_KINDS = ['rebalTarget', 'note', 'qty', 'transfer', 'ledger', 'memo'];
// 색 = PC 메모 달력 칩(CHIP_TONE — emerald·amber·violet·cyan·rose · 사용자 메모 sky)과 같은 계열
export const CAL_KIND_META = {
  rebalTarget: { label: '목표비중', dot: '#34D399', bg: 'rgba(16,185,129,0.16)', fg: '#047857', fgDark: '#A7F3D0' },
  note: { label: '투자기록', dot: '#FBBF24', bg: 'rgba(245,158,11,0.18)', fg: '#92400E', fgDark: '#FDE68A' },
  qty: { label: '수량변경', dot: '#A78BFA', bg: 'rgba(139,92,246,0.18)', fg: '#5B21B6', fgDark: '#DDD6FE' },
  transfer: { label: '종목이관', dot: '#22D3EE', bg: 'rgba(6,182,212,0.16)', fg: '#155E75', fgDark: '#A5F3FC' },
  ledger: { label: '가계부', dot: '#FB7185', bg: 'rgba(244,63,94,0.16)', fg: '#9F1239', fgDark: '#FECDD3' },
  memo: { label: '메모', dot: '#38BDF8', bg: 'rgba(56,189,248,0.16)', fg: '#075985', fgDark: '#BAE6FD' },
};

const pad2 = (n) => String(n).padStart(2, '0');
export const dayKeyOf = (y, m, d) => `${y}-${pad2(m + 1)}-${pad2(d)}`;
export const isIsoDay = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};
export const firstLine = (s) => {
  const t = String(s || '').trim();
  const i = t.indexOf('\n');
  return i === -1 ? t : t.slice(0, i);
};

// 달 칸 — 앞 빈 칸(요일) + 날짜 · 7의 배수
export function monthCells(y, m) {
  const days = new Date(y, m + 1, 0).getDate();
  const first = new Date(y, m, 1).getDay();
  const total = Math.ceil((first + days) / 7) * 7;
  const out = [];
  for (let i = 0; i < total; i++) {
    const n = i - first + 1;
    out.push(n >= 1 && n <= days ? { day: n, key: dayKeyOf(y, m, n), dow: i % 7 } : { day: 0, key: '', dow: i % 7 });
  }
  return out;
}

// 투자기록 — PC notesByDate와 같은 묶음(계좌·날짜 · 삭제 계좌 포함 · 손상 날짜 제외)
export function groupNotes(portfolios) {
  const out = {};
  (portfolios || []).forEach((p) => {
    const list = Array.isArray(p?.investmentNotes) ? p.investmentNotes : [];
    if (!p || list.length === 0) return;
    const accountName = String(p.name || '계좌').trim();
    const byDate = {};
    list.forEach((n) => { if (n && isIsoDay(n.date)) (byDate[n.date] = byDate[n.date] || []).push(n); });
    Object.keys(byDate).forEach((d) => {
      (out[d] = out[d] || []).push({ portfolioId: p.id, accountName, notes: byDate[d], deleted: !!p.deletedAt });
    });
  });
  return out;
}

// 종목이관 — PC transfersByDate와 같은 묶음(rowsOf = utils.collectTransferRows)
export function groupTransfers(portfolios, rowsOf) {
  const out = {};
  (portfolios || []).forEach((p) => {
    if (!p) return;
    let rows = [];
    try { rows = rowsOf(p) || []; } catch { rows = []; }
    if (rows.length === 0) return;
    const accountName = String(p.name || '계좌').trim();
    const byDate = {};
    rows.forEach((r) => { if (isIsoDay(r.date)) (byDate[r.date] = byDate[r.date] || []).push(r); });
    Object.keys(byDate).forEach((d) => {
      (out[d] = out[d] || []).push({ portfolioId: p.id, accountName, rows: byDate[d], currency: p.accountType === 'overseas' ? 'USD' : 'KRW', deleted: !!p.deletedAt });
    });
  });
  return out;
}

// 가계부 — PC ledgerByDate와 같은 묶음(보고 있는 해 ±1 · 장부 단위). eventsOf(y) = ledgerEventsByDate(books, y, todayYm)
export function groupLedger(years, eventsOf) {
  const flat = {};
  for (const y of years) {
    let ev = {};
    try { ev = eventsOf(y) || {}; } catch { ev = {}; }
    for (const [d, list] of Object.entries(ev)) {
      if (!isIsoDay(d) || !Array.isArray(list) || list.length === 0) continue;
      (flat[d] = flat[d] || []).push(...list);
    }
  }
  const out = {};
  for (const [d, list] of Object.entries(flat)) {
    const byBook = {};
    for (const e of list) (byBook[e.bookId] = byBook[e.bookId] || []).push(e);
    out[d] = Object.entries(byBook).map(([bookId, events]) => ({ bookId, bookName: (events[0] && events[0].bookName) || '가계부', events }));
  }
  return out;
}

const abbr = (n) => {
  if (n === null || n === undefined || !Number.isFinite(n)) return '-';
  const a = Math.abs(n), s = n < 0 ? '-' : '';
  if (a >= 1e8) return `${s}${(a / 1e8).toFixed(1)}억`;
  if (a >= 1e4) return `${s}${Math.round(a / 1e4).toLocaleString()}만`;
  return `${s}${Math.round(a).toLocaleString()}`;
};
// 가계부 한 줄 — PC 칩 글(ledgerChipText)과 같은 값(반영 총지출 · 전월 대비는 비교 가능할 때만)
export function ledgerLine(events, hide) {
  if (!Array.isArray(events) || events.length === 0) return '';
  const touch = events.find((e) => e && e.kind === 'touch');
  if (touch) {
    const amt = hide ? '***' : abbr(touch.reflectedExpense ?? touch.actualExpense);
    if (!touch.momComparable || touch.momDelta == null) return `총지출 ${amt}`;
    const mark = touch.momDelta > 0 ? '▲' : touch.momDelta < 0 ? '▼' : '·';
    const pct = touch.momRate == null ? '' : ` ${Math.abs(touch.momRate * 100).toFixed(1)}%`;
    return `총지출 ${amt} ${mark}${pct}`;
  }
  const an = events.find((e) => e && e.kind === 'annual');
  if (an) return `${an.itemName || '연단위'} ${hide ? '***' : abbr(an.amount)} (연단위)`;
  return '';
}

// 그날의 기록 줄 — PC 칸의 칩 순서(목표비중 → 투자기록 → 수량변경 → 종목이관 → 가계부) 다음 사용자 메모
export function dayItems(key, src, hide) {
  const { memos = {}, notes = {}, qty = {}, transfers = {}, ledger = {} } = src || {};
  const all = Array.isArray(memos[key]) ? memos[key] : [];
  const out = [];
  all.filter((m) => m && m.kind === 'rebalTarget').forEach((m) => out.push({ kind: 'rebalTarget', id: `r:${m.id}`, ref: m.id, title: m.accountName || '계좌', text: `목표비중 ${(Array.isArray(m.rows) ? m.rows.length : 0)}종목` }));
  (notes[key] || []).forEach((g) => out.push({ kind: 'note', id: `n:${g.portfolioId}`, ref: g.portfolioId, title: g.accountName, deleted: g.deleted, text: g.notes.map((n) => firstLine(n.content)).filter(Boolean).join(' · ') || '내용 없음' }));
  (qty[key] || []).forEach((g) => out.push({ kind: 'qty', id: `q:${g.portfolioId}`, ref: g.portfolioId, title: g.accountName, deleted: g.deleted, text: `수량 변경 ${(g.rows || []).length}종목` }));
  (transfers[key] || []).forEach((g) => out.push({ kind: 'transfer', id: `t:${g.portfolioId}`, ref: g.portfolioId, title: g.accountName, deleted: g.deleted, text: (g.rows || []).map((r) => `${r.role === 'out' ? `→ ${r.toName || '계좌'}` : `← ${r.fromName || '계좌'}`} ${r.name || r.code || '종목'}`).join(' · ') }));
  (ledger[key] || []).forEach((g) => out.push({ kind: 'ledger', id: `l:${g.bookId}`, ref: g.bookId, title: g.bookName, text: ledgerLine(g.events, hide) }));
  // 사용자 메모 = kind 없는 항목만(PC 필터와 같다 — 분할 계산기 ladderLog 등 새 kind가 메모 줄로 새지 않게)
  all.filter((m) => m && !m.kind).forEach((m) => out.push({ kind: 'memo', id: `m:${m.id}`, ref: m.id, title: firstLine(m.content) || '내용 없음', text: '' }));
  return out;
}
export const dayKindsOf = (items) => CAL_KINDS.filter((k) => items.some((it) => it.kind === k));

// 이달 요약 — PC 칸이 보이는 값(그날 수익 dodAbsChange · 누적 수익률)만 모은다. 보류(null)는 더하지 않는다.
export function monthSummary(metricsHistory, y, m, todayCum, latestDate) {
  const ym = `${y}-${pad2(m + 1)}`;
  let profit = 0, hasProfit = false, last = null;
  (metricsHistory || []).forEach((h) => {
    if (!h || typeof h.date !== 'string' || h.date.slice(0, 7) !== ym) return;
    if (h.dodAbsChange != null && Number.isFinite(h.dodAbsChange)) { profit += h.dodAbsChange; hasProfit = true; }
    if (!last || h.date > last.date) last = h;
  });
  const cum = !last ? null : (last.date === latestDate && todayCum != null ? todayCum : last.monthlyChange);
  return { profit: hasProfit ? profit : null, cum: cum == null || !Number.isFinite(cum) ? null : cum, lastDate: last ? last.date : '' };
}

// 비거래일은 앞 거래일 값(PC resolveOnOrBefore와 같다)
export function onOrBefore(map, keys, dateKey) {
  if (!map) return null;
  if (map[dateKey] != null) return map[dateKey];
  let res = null;
  for (let j = 0; j < keys.length; j++) { if (keys[j] <= dateKey) res = map[keys[j]]; else break; }
  return res;
}

// 사용자 메모 쓰기 — PC savePad와 같은 규칙(새 메모 빈 글 = 만들지 않음 · 고친 뒤 빈 글 = 삭제 · 그날이 비면 키 삭제)
export function upsertMemo(memos, dayKey, memoId, val, newId, now) {
  const next = { ...(memos || {}) };
  const arr = Array.isArray(next[dayKey]) ? [...next[dayKey]] : [];
  const v = String(val || '');
  if (!memoId) {
    if (!v.trim()) return null;
    arr.push({ id: newId, content: v, createdAt: now });
  } else {
    const idx = arr.findIndex((x) => x && x.id === memoId);
    if (idx === -1) return null;
    if (!v.trim()) arr.splice(idx, 1);
    else arr[idx] = { ...arr[idx], content: v };
  }
  if (arr.length) next[dayKey] = arr; else delete next[dayKey];
  return next;
}
export function deleteMemo(memos, dayKey, memoId) {
  const next = { ...(memos || {}) };
  const arr = (Array.isArray(next[dayKey]) ? next[dayKey] : []).filter((x) => x && x.id !== memoId);
  if (arr.length) next[dayKey] = arr; else delete next[dayKey];
  return next;
}
// 투자기록 쓰기 — PC saveNotePad와 같은 규칙(고친 뒤 빈 글 = 삭제)
export function applyNoteDrafts(notes, drafts) {
  let next = Array.isArray(notes) ? notes : [];
  Object.keys(drafts || {}).forEach((id) => {
    const v = drafts[id] || '';
    next = v.trim() ? next.map((n) => (n && n.id === id ? { ...n, content: v } : n)) : next.filter((n) => !n || n.id !== id);
  });
  return next;
}
// 새 투자기록 — PC saveNewNote와 같이 앞에 넣는다(리밸런싱 패널 스트립이 최신을 먼저)
export const prependNote = (notes, id, dayKey, val) => [{ id, date: dayKey, content: val }, ...(Array.isArray(notes) ? notes : [])];
// 투자기록을 쓸 수 있는 계좌 — PC writablePortfolios와 같다(삭제·간편·마통 제외)
export const writableAccounts = (portfolios) => (portfolios || []).filter((p) => p && !p.deletedAt && p.accountType !== 'simple' && p.accountType !== 'matong');
