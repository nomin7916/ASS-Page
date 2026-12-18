// 휴대폰 종목 차트 「매매 내역」(사용자 요청 2026-12-14 — 핸드폰에서도 과표 계산기의 매수·매도 수량과 매도 실현손익을 깔끔하게).
// 깃발 창의 수량을 누르면 연다 → 그 계좌·그 종목의 과표 계산기 행(KrEtfTaxMatrix.buildTaxStockRows — PC 계산기와 같은 단일 소스)을 고르기만 한다.
//   매수 줄 = 매입금액(수량 × 매입단가) · 현재 평가(수량 × 현재가) · 손익 = 평가 − 매입금액 · 수익률 = 손익 ÷ 매입금액 (PC 매수 행과 같은 식)
//   매도 줄 = PC 실현손익 그대로(row.realized — 최저가 우선 기준단가 · 매입원가 · 주당 차이 · 수익률) · 못 내면 PC와 같은 까닭 글
//   요약 = PC 매수·매도 요약(buySummary · sellSummary) 그대로 · 달 합계 = 그 달 매도 줄 실현손익의 단순 합
// 과표 계산기 행이 있으면 계산기 줄만 — PC 계산기와 같은 줄(사용자 확정 2026-12-14: 계산기에 없는 줄은 PC에서 지울 곳이 없다 ·
//   깃발도 같은 규칙 watchlistChart.buildTradeMarks). 과표 계산기 기록이 없는 종목(해외 등)만 깃발 기록(②③)으로 'mark' 줄
//   (매수 = 같은 식의 평가손익 · 매도 = 실현손익 없음).
//   가격 없는 매도(수량 변화 · 단가 없는 기록 — 계산기 없는 종목의 'mark' 줄) = 그 사이 거래일(앞 기록일 다음 날 ~ 기록일)마다
//   나눠 팔았다고 보고 그날들 종가의 평균(closeAvgPx · pxSrc 'close' — 차트 일봉 daily · 사용자 요청 2026-12-15 「나눠 팔았다고 가정하면 평균」)
//   'mark' 모드 요약의 평균 매도단가 = 매도금액 합 ÷ 수량 합(나눠 판 매도의 가중평균).
// ⚠️ 'tax' 줄의 실현손익을 여기서 새로 계산하지 말 것 — 기준단가(최저가 우선 · 러닝 평균 · 폴백)는 PC 행 한 곳에서만 정한다.
// 과표 계산기가 없는 종목(해외 등)만 markLedger(이동평균 — 계좌 표·backdatedTrade와 같은 규칙)로 날짜별 평균 매입단가·매도 실현손익을 낸다
//   (사용자 요청 2026-12-15 — PC 해외 계좌 「매매 계산」 표 OverseasTradeLedger도 이 함수 하나 · 첫 보유 = markLedgerStart).
// ⚠️ import 0 — verify:mobile-trades 가 직접 import.

export type MobileTradeRow = {
  key: string;
  d: string;                 // 'YYYY-MM-DD' · 일자 없는 과표 계산기 행은 ''
  side: 'b' | 's';
  qty: number;
  px: number;                // 매수 = 매입단가 · 매도 = 매도단가 · 0 = 미입력
  amount: number | null;     // 매입금액 · 매도금액
  evalAmt: number | null;    // 매수 = 현재 평가
  cost: number | null;       // 매도 = 매입원가
  basis: number | null;      // 매도 = 기준단가
  basisSrc: string;          // 'lofo' | 'running' | 'portfolio' | 'item' | 'events' | ''
  lots: { date: string; qty: number; price: number }[];
  shortfall: number;         // 최저가 매칭에 모자란 매수 수량
  perShare: number | null;
  pnl: number | null;
  rate: number | null;
  kind: 'eval' | 'real' | '';   // 평가손익(매수) · 실현손익(매도)
  reason: string;            // 손익을 못 낸 까닭(PC 행과 같은 글)
  src: 'tax' | 'mark';
  est: boolean;              // 기록 사이 수량 변화로 잡은 깃발
  pxSrc: 'close' | '';       // 'close' = 가격 없는 매도 — 그 사이 거래일 종가 평균(closeAvgPx)
  pxDays: number;            // 그 평균에 든 거래일 수
  avgAfter: number | null;   // 그 매매 뒤 평균 매입단가(이동평균 — 'tax' = 계산기 러닝 평균 · 'mark' = markLedger) · 모르면 null
  qtyAfter: number | null;   // 그 매매 뒤 보유 수량
};

export type MobileTradeMonth = { ym: string; rows: MobileTradeRow[]; realized: number | null; buyQty: number; sellQty: number };

export type MobileTradeView = {
  mode: 'tax' | 'mark' | 'none';
  rows: MobileTradeRow[];    // 최근이 위
  months: MobileTradeMonth[];
  sum: {
    buyCount: number; buyQty: number; buyAvg: number; buyNoPrice: number;
    buyEval: number | null; buyPnl: number | null; buyRate: number | null;
    sellCount: number; sellQty: number; sellAvg: number; sellExcluded: number; sellEst: number;
    realized: number | null; realizedRate: number | null; sellAvgBasis: number;
    holdQty: number | null; now: number;
    avgNow: number | null;   // 마지막 매매 뒤 평균 매입단가(이동평균) · 모르면 null
  };
};

// 기준단가 출처 짧은 이름 — PC 계산기 BASIS_SRC_SHORT 와 같은 글(verify:mobile-trades 가 대조)
export const TRADE_BASIS_SHORT: Record<string, string> = {
  lofo: '최저가 우선',
  running: '러닝 평균',
  portfolio: '포트폴리오 구매단가',
  item: '임포트 매입단가',
  events: '계산기 매수 평균',
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const num = (v: unknown): number => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const fin = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * 가격 없는 매도의 단가 — 일봉(daily: [{ d, c }] 날짜 오름차순)에서 from 다음 날 ~ to 거래일들의 종가 평균(그날들에 나눠 팔았다고 본다).
 * from 없음 = to 하루 · 그 사이 거래일이 없으면(휴장일 기록) to 이전 마지막 거래일 · 일봉이 없으면 null.
 */
export function closeAvgPx(daily: any, from: any, to: any): { px: number; days: number } | null {
  const end = String(to || '');
  if (!ISO.test(end) || !Array.isArray(daily)) return null;
  const start = ISO.test(String(from || '')) && String(from) < end ? String(from) : '';
  const rows = daily.filter((r: any) => r && ISO.test(String(r.d || '')) && num(r.c) > 0);
  let pick = rows.filter((r: any) => String(r.d) <= end && (start ? String(r.d) > start : String(r.d) === end));
  if (!pick.length) {
    const before = rows.filter((r: any) => String(r.d) <= end);
    if (!before.length) return null;
    pick = [before[before.length - 1]];
  }
  return { px: pick.reduce((a: number, r: any) => a + num(r.c), 0) / pick.length, days: pick.length };
}

// 매수 줄의 평가손익 — PC 매수 행과 같은 식(매입단가·현재가가 있어야)
function buyPnl(qty: number, px: number, now: number) {
  const amount = px > 0 ? qty * px : 0;
  const evalAmt = now > 0 ? qty * now : 0;
  const pnl = amount > 0 && now > 0 ? evalAmt - amount : null;
  return { amount: amount > 0 ? amount : null, evalAmt: now > 0 ? evalAmt : null, pnl, rate: pnl !== null ? (pnl / amount) * 100 : null };
}

// 계산기 행의 러닝 평균 매입단가(PC 계산기 runningBuyAvg — 그 시점까지 매입단가 빈 매수가 없을 때만 믿는다 · 다 팔아 0주면 없음)
const runAvgOf = (row: any): number | null => (row && row.buyAvgTrusted && num(row.runningBuyAvg) > 0 && num(row.runningQty) > 0 ? num(row.runningBuyAvg) : null);

/** 과표 계산기 종목 행(buildTaxStockRows 한 줄) → 매매 줄(매매수량 0 인 과표만 행은 뺀다 · 계산기 차례 그대로). */
export function taxTradeRows(stockRow: any): MobileTradeRow[] {
  const list = stockRow && Array.isArray(stockRow.sortedEventsWithAvg) ? stockRow.sortedEventsWithAvg : [];
  const now = num(stockRow && stockRow.curPrice);
  const avgSrc = String(stockRow && stockRow.avgBuy && stockRow.avgBuy.source || '');
  const out: MobileTradeRow[] = [];
  list.forEach((row: any, i: number) => {
    const evt = row && row.evt;
    if (!evt) return;
    const change = num(evt.change);
    if (!change) return;
    const d = ISO.test(String(evt.date || '')) ? String(evt.date) : '';
    const key = `t${i}|${evt.id || ''}`;
    if (change > 0) {
      const px = num(evt.purchasePrice);
      const b = buyPnl(change, px, now);
      out.push({ key, d, side: 'b', qty: change, px: px > 0 ? px : 0, amount: b.amount, evalAmt: b.evalAmt, cost: null, basis: null, basisSrc: '', lots: [], shortfall: 0,
        perShare: null, pnl: b.pnl, rate: b.rate, kind: b.pnl !== null ? 'eval' : '', reason: b.pnl !== null ? '' : px > 0 ? '' : '매입단가 미입력', src: 'tax', est: false, pxSrc: '', pxDays: 0,
        avgAfter: runAvgOf(row), qtyAfter: fin(row.runningQty) });
      return;
    }
    const rz = row.realized || {};
    const basis = row.basis || {};
    const sellPx = num(evt.sellPrice);
    const profit = fin(rz.profit);
    const bv = num(basis.value);
    out.push({
      key, d, side: 's', qty: -change, px: sellPx > 0 ? sellPx : 0,
      amount: fin(rz.amount), evalAmt: null, cost: fin(rz.cost), basis: fin(rz.basis), basisSrc: String(basis.source || ''),
      lots: Array.isArray(basis.lots) ? basis.lots.filter((l: any) => l && num(l.qty) > 0).map((l: any) => ({ date: String(l.date || ''), qty: num(l.qty), price: num(l.price) })) : [],
      shortfall: num(basis.shortfallQty), perShare: fin(rz.perShare), pnl: profit, rate: fin(rz.rate), kind: profit !== null ? 'real' : '',
      reason: profit !== null ? '' : bv > 0 ? '매도단가 미입력' : avgSrc === 'unreliable' ? '기준단가 불확실' : '기준단가 없음',
      src: 'tax', est: false, pxSrc: '', pxDays: 0,
      avgAfter: runAvgOf(row), qtyAfter: fin(row.runningQty),
    });
  });
  return out;
}

/** 차트 깃발 기록(TradeMark[] — buildTradeMarks · tradeMarksFor) → 매매 줄. 매도는 실현손익 없음 · 가격 없는 매도는 daily 종가 평균(closeAvgPx). */
export function markTradeRows(marks: any, now: any, daily?: any): MobileTradeRow[] {
  const c = num(now);
  const out: MobileTradeRow[] = [];
  (Array.isArray(marks) ? marks : []).forEach((m: any, i: number) => {
    if (!m || !ISO.test(String(m.d || '')) || (m.side !== 'b' && m.side !== 's')) return;
    const qty = num(m.qty);
    if (!(qty > 0)) return;
    const px = num(m.px) > 0 ? num(m.px) : 0;
    const key = `m${i}|${m.d}|${m.side}`;
    if (m.side === 'b') {
      const b = buyPnl(qty, px, c);
      out.push({ key, d: m.d, side: 'b', qty, px, amount: b.amount, evalAmt: b.evalAmt, cost: null, basis: null, basisSrc: '', lots: [], shortfall: 0,
        perShare: null, pnl: b.pnl, rate: b.rate, kind: b.pnl !== null ? 'eval' : '', reason: '', src: 'mark', est: !!m.est, pxSrc: '', pxDays: 0, avgAfter: null, qtyAfter: null });
    } else {
      const ca = px > 0 ? null : closeAvgPx(daily, m.est ? m.p : '', m.d);
      const sp = px > 0 ? px : ca ? ca.px : 0;
      out.push({ key, d: m.d, side: 's', qty, px: sp, amount: sp > 0 ? qty * sp : null, evalAmt: null, cost: null, basis: null, basisSrc: '', lots: [], shortfall: 0,
        perShare: null, pnl: null, rate: null, kind: '', reason: '', src: 'mark', est: !!m.est, pxSrc: ca ? 'close' : '', pxDays: ca ? ca.days : 0, avgAfter: null, qtyAfter: null });
    }
  });
  return out;
}

// ── 과표 계산기가 없는 종목(해외 등 — 사용자 요청 2026-12-15 「해외 계좌도 일반 계좌처럼 날짜별 평균 매수가·매도 계산」) ──
// 이동평균(계좌 표·지난 날짜 매매 backdatedTrade와 같은 규칙): 매수 = 원가 += 수량 × 단가 · 매도 = 평균 그대로 수량만 줄임 ·
// 매도 실현손익 = (매도단가 − 그때 평균) × 수량(기준단가 'running' = PC 계산기 러닝 평균과 같은 이름).
export type MarkLedgerStart = { qty: number; cost: number; d: string; gap?: number };

/** 첫 매매 전 보유 — 첫 깃발 날짜보다 앞선 마지막 보유 기록의 그 종목(수량·원가). 기록이 없으면 0(기록 = 매매가 전부). */
export function markLedgerStart(acct: any, code: any, marks: any): MarkLedgerStart | null {
  const ds = (Array.isArray(marks) ? marks : []).map((m: any) => String((m && m.d) || '')).filter((d: string) => ISO.test(d)).sort();
  if (!acct || !ds.length) return null;
  const first = ds[0];
  const want = String(code || '').toUpperCase();
  const snaps = (Array.isArray(acct.holdingSnapshots) ? acct.holdingSnapshots : [])
    .filter((x: any) => x && ISO.test(String(x.date || '')) && String(x.date) < first && Array.isArray(x.items))
    .sort((a: any, b: any) => String(b.date).localeCompare(String(a.date)));
  const snap = snaps[0];
  const qc = (it: any): { q: number; c: number } => {
    if (!it) return { q: 0, c: 0 };
    const q = Math.max(0, num(it.quantity));
    const usdCost = it.investAmountUsd !== undefined && it.investAmountUsd !== null && it.investAmountUsd !== '' ? num(it.investAmountUsd) : null;
    const c = acct.accountType === 'overseas' || acct.accountType === 'gold'
      ? (usdCost !== null ? usdCost : num(it.purchasePrice) * q)
      : (num(it.investAmount) > 0 ? num(it.investAmount) : num(it.purchasePrice) * q);
    return { q, c: q > 0 ? Math.max(0, c) : 0 };
  };
  const pick = (items: any) => (Array.isArray(items) ? items : []).find((x: any) => x && x.type !== 'deposit' && String(x.code || '').toUpperCase() === want);
  const s0 = qc(snap ? pick(snap.items) : null);
  // 지금 실제 수량에 맞춘다(사용자 요청 2026-12-18 「매매 내역의 보유가 실제 수량과 다름」) — 첫 보유 = 지금 계좌 수량 − 깃발의 순매수.
  //   그러면 마지막 「매매 뒤 보유」는 늘 지금 계좌 수량이다(기록이 겹쳐도 보유가 부풀지 않는다). 평균은 그때 기록의 평균(없으면 지금 표의 평균).
  //   ⚠️ 계좌 수량을 바꾸지 않는다 — 읽기만. 순매수가 지금 수량보다 많으면(빠진 매도·겹친 매수) 0에서 시작하고 `gap`에 남긴 수량.
  const cur = Array.isArray(acct.portfolio) ? qc(pick(acct.portfolio)) : null;
  if (cur) {
    const net = (Array.isArray(marks) ? marks : []).reduce((a: number, m: any) => a + (m && m.side === 's' ? -1 : 1) * Math.max(0, num(m && m.qty)), 0);
    const q = Math.round((cur.q - net) * 1e6) / 1e6;
    const avg = s0.q > 0 && s0.c > 0 ? s0.c / s0.q : cur.q > 0 && cur.c > 0 ? cur.c / cur.q : 0;
    const out: MarkLedgerStart = { qty: Math.max(0, q), cost: q > 0 ? q * avg : 0, d: snap ? String(snap.date) : '' };
    if (q < -1e-6) out.gap = -q;
    return out;
  }
  if (!snap) return { qty: 0, cost: 0, d: '' };
  return { qty: s0.q, cost: s0.c, d: String(snap.date) };
}

/** 'mark' 줄에 이동평균을 매긴다(rows를 고친다 — 날짜 오름차순 · 같은 날은 매수 먼저). 반환 = 마지막 보유 수량·원가·평균을 아는가. */
export function markLedger(rows: MobileTradeRow[], start: MarkLedgerStart): { qty: number; cost: number; ok: boolean } {
  let q = Math.max(0, num(start && start.qty)), c = Math.max(0, num(start && start.cost));
  let ok = !(q > 0 && !(c > 0));                         // 첫 보유가 있는데 원가를 모르면 평균을 모른다
  const order = [...rows].sort((a, b) => (a.d !== b.d ? a.d.localeCompare(b.d) : a.side === b.side ? 0 : a.side === 'b' ? -1 : 1));
  for (const r of order) {
    if (r.side === 'b') {
      if (r.px > 0) c += r.qty * r.px;
      else if (q > 0 && ok) c += r.qty * (c / q);      // 단가 없는 매수(수량 변화) — 평균 그대로로 본다
      else ok = false;
      q += r.qty;
    } else {
      const avg = ok && q > 0 ? c / q : 0;
      if (q + 1e-9 < r.qty) {
        r.shortfall = r.qty - q;
        r.reason = '매수 이력 부족';
      } else if (avg > 0) {
        r.basis = avg; r.basisSrc = 'running'; r.cost = avg * r.qty;
        if (r.px > 0) {
          r.perShare = r.px - avg; r.pnl = r.perShare * r.qty; r.rate = (r.pnl / r.cost) * 100; r.kind = 'real';
        } else r.reason = '매도단가 미입력';
      } else r.reason = '기준단가 없음';
      c = Math.max(0, c - avg * Math.min(r.qty, q));
      q = Math.max(0, q - r.qty);
      if (q < 1e-9) { q = 0; c = 0; ok = true; }        // 다 팔면 새로 시작
    }
    r.qtyAfter = q;
    r.avgAfter = ok && q > 0 && c > 0 ? c / q : null;
  }
  return { qty: q, cost: c, ok };
}

const byRecent = (a: MobileTradeRow, b: MobileTradeRow) => {
  if (a.d !== b.d) return !a.d ? 1 : !b.d ? -1 : b.d.localeCompare(a.d);
  return a.side === b.side ? 0 : a.side === 's' ? -1 : 1;   // 같은 날은 매도가 위(계산기 차례 = 매수 먼저 → 최근이 위)
};

/**
 * 매매 내역 한 화면 — stockRow = buildTaxStockRows(계좌, [그 종목], [])[0](없으면 null) · marks = 차트 깃발 기록 · now = 차트 현재가 · daily = 차트 일봉.
 * 과표 계산기 행이 있으면 'tax' = 계산기 줄만(요약 = PC 요약 그대로 · 깃발 기록은 덧붙이지 않는다) · 없으면 깃발만 'mark' · 둘 다 없으면 'none'.
 */
export function mobileTradeView(stockRow: any, marks: any, now: any, daily?: any, start?: MarkLedgerStart | null): MobileTradeView {
  const tax = taxTradeRows(stockRow);
  const c = num(now);
  let rows: MobileTradeRow[];
  let mode: MobileTradeView['mode'];
  let led: { qty: number; cost: number; ok: boolean } | null = null;
  if (tax.length) {
    rows = tax;
    mode = 'tax';
  } else {
    rows = markTradeRows(marks, c, daily);
    mode = rows.length ? 'mark' : 'none';
    if (rows.length && start) led = markLedger(rows, start);
  }
  rows.sort(byRecent);

  const months: MobileTradeMonth[] = [];
  for (const r of rows) {
    const ym = r.d ? r.d.slice(0, 7) : '';
    let m = months[months.length - 1];
    if (!m || m.ym !== ym) { m = { ym, rows: [], realized: null, buyQty: 0, sellQty: 0 }; months.push(m); }
    m.rows.push(r);
    if (r.side === 'b') m.buyQty += r.qty; else m.sellQty += r.qty;
    if (r.kind === 'real' && r.pnl !== null) m.realized = (m.realized || 0) + r.pnl;
  }

  const bs = stockRow && stockRow.buySummary, ss = stockRow && stockRow.sellSummary;
  const sellEst = rows.filter((r) => r.side === 's' && r.pxSrc === 'close').length;
  let sum: MobileTradeView['sum'];
  if (mode === 'tax' && bs && ss) {
    const cur = num(stockRow.curPrice);
    // 계산기 줄만이라 요약도 PC 요약 그대로(깃발 매도를 더하지 않는다 — 사용자 확정 2026-12-14)
    sum = {
      buyCount: num(bs.count), buyQty: num(bs.qtyTotal), buyAvg: num(bs.avgPrice), buyNoPrice: num(bs.noPriceCount),
      buyEval: bs.hasCurPrice ? num(bs.evalTotal) : null, buyPnl: bs.hasCurPrice && num(bs.amountTotal) > 0 ? num(bs.profitTotal) : null,
      buyRate: bs.hasCurPrice && num(bs.amountTotal) > 0 ? num(bs.profitRate) : null,
      sellCount: num(ss.count), sellQty: num(ss.qtyTotal),
      sellAvg: num(ss.avgPrice), sellExcluded: num(ss.excluded), sellEst,
      realized: num(ss.count) > 0 ? num(ss.profitTotal) : null, realizedRate: fin(ss.profitRate), sellAvgBasis: num(ss.avgBasis),
      holdQty: num(stockRow.currentQty), now: cur > 0 ? cur : c,
      avgNow: num(stockRow.avgBuy && stockRow.avgBuy.value) > 0 ? num(stockRow.avgBuy.value) : null,
    };
  } else {
    const buys = rows.filter((r) => r.side === 'b'), sells = rows.filter((r) => r.side === 's');
    const priced = buys.filter((r) => r.px > 0), pricedS = sells.filter((r) => r.px > 0);
    const bq = priced.reduce((a, r) => a + r.qty, 0), sq = pricedS.reduce((a, r) => a + r.qty, 0);
    const real = sells.filter((r) => r.kind === 'real' && r.pnl !== null && r.cost !== null);
    const rCost = real.reduce((a, r) => a + (r.cost || 0), 0), rQty = real.reduce((a, r) => a + r.qty, 0);
    const realized = real.length ? real.reduce((a, r) => a + (r.pnl || 0), 0) : null;
    const bAmt = priced.reduce((a, r) => a + r.qty * r.px, 0);
    const bEval = c > 0 && priced.length ? priced.reduce((a, r) => a + r.qty * c, 0) : null;
    sum = {
      buyCount: buys.length, buyQty: buys.reduce((a, r) => a + r.qty, 0), buyAvg: bq > 0 ? bAmt / bq : 0, buyNoPrice: buys.length - priced.length,
      buyEval: led ? bEval : null, buyPnl: led && bEval !== null && bAmt > 0 ? bEval - bAmt : null, buyRate: led && bEval !== null && bAmt > 0 ? ((bEval - bAmt) / bAmt) * 100 : null,
      sellCount: sells.length, sellQty: sells.reduce((a, r) => a + r.qty, 0), sellAvg: sq > 0 ? pricedS.reduce((a, r) => a + r.qty * r.px, 0) / sq : 0,
      sellExcluded: led ? sells.length - real.length : 0, sellEst,
      realized, realizedRate: realized !== null && rCost > 0 ? (realized / rCost) * 100 : null, sellAvgBasis: rQty > 0 ? rCost / rQty : 0,
      holdQty: led ? led.qty : null, now: c,
      avgNow: led && led.ok && led.qty > 0 && led.cost > 0 ? led.cost / led.qty : null,
    };
  }
  return { mode, rows, months, sum };
}

const keyOf = (code: any): string => (typeof code === 'string' ? code.trim().toUpperCase().replace(/^MA:/, '') : '');   // = watchlistChart.holdingKey

export type MarkLedgerStock = { key: string; name: string; held: boolean; view: MobileTradeView };

// 계좌 표의 종목 정보(이름·현재가·수량·표 차례) + 표에 없는 종목은 가장 최근 보유 기록의 이름
function acctStockInfo(acct: any) {
  const info = new Map<string, { name: string; px: number; qty: number; ord: number }>();
  (Array.isArray(acct.portfolio) ? acct.portfolio : []).forEach((it: any, i: number) => {
    const k = it && it.type !== 'deposit' ? keyOf(it.code) : '';
    if (k && !info.has(k)) info.set(k, { name: String(it.name || ''), px: num(it.currentPrice), qty: num(it.quantity), ord: i });
  });
  const snapName = (k: string): string => {
    const snaps = (Array.isArray(acct.holdingSnapshots) ? acct.holdingSnapshots : []).filter((s: any) => s && Array.isArray(s.items))
      .sort((a: any, b: any) => String(b.date || '').localeCompare(String(a.date || '')));
    for (const s of snaps) {
      const it = s.items.find((x: any) => x && keyOf(x.code) === k && x.name);
      if (it) return String(it.name);
    }
    return '';
  };
  return { info, snapName };
}

/**
 * 계좌 한 곳의 계산기 없는 종목 매매 계산(PC 해외 「매매 계산」 탭 — 휴대폰 「매매 내역」과 같은 mobileTradeView·markLedger).
 * marksMap = buildTradeMarks([계좌]) · cur = 그 계좌 통화만(해외 = USD) · 종목 = 매매 기록이 있는 것(지금 표 차례 → 표에 없는 종목은 이름순).
 */
export function markLedgerStocks(acct: any, marksMap: any, cur: 'KRW' | 'USD'): MarkLedgerStock[] {
  if (!acct || !marksMap || typeof marksMap !== 'object') return [];
  const { info, snapName } = acctStockInfo(acct);
  const out: (MarkLedgerStock & { ord: number })[] = [];
  for (const key of Object.keys(marksMap)) {
    const mk = (Array.isArray(marksMap[key]) ? marksMap[key] : []).filter((m: any) => m && m.cur === cur);
    if (!mk.length) continue;
    const it = info.get(key);
    const view = mobileTradeView(null, mk, it ? it.px : 0, null, markLedgerStart(acct, key, mk));
    out.push({ key, name: (it && it.name) || snapName(key) || key, held: !!it && it.qty > 0, view, ord: it ? it.ord : Number.MAX_SAFE_INTEGER });
  }
  out.sort((a, b) => a.ord - b.ord || a.name.localeCompare(b.name));
  return out.map(({ ord, ...s }) => s);
}

// ── 계좌 화면 「매매내역」(사용자 요청 2026-12-15 — 계좌에서도 그 계좌의 매수·매도 내역) ──
// 깃발 기록을 만들지 않는 계좌(= watchlistChart HOLD_SKIP_ACCOUNTS — verify:mobile-trades 가 대조) — 단추를 두지 않는다
export const ACCT_TRADE_SKIP = ['simple', 'matong', 'gold', 'crypto'];

export type AcctTradeRow = MobileTradeRow & { stock: string; stockName: string; uid: string };
export type AcctTradeStock = { key: string; name: string; held: boolean; view: MobileTradeView };
export type AcctTradeMonth = { ym: string; rows: AcctTradeRow[]; realized: number | null };
export type AcctTradeView = {
  stocks: AcctTradeStock[];
  rows: AcctTradeRow[];      // 계좌 전체 — 최근이 위
  months: AcctTradeMonth[];
  sum: { buyCount: number; sellCount: number; buyAmt: number; sellAmt: number; realized: number | null; realizedRate: number | null };
};

/**
 * 계좌 한 곳의 매매 — 종목마다 mobileTradeView(종목 차트 「매매 내역」과 같은 호출: 과표 계산기 행이 있으면 그 행 · 없으면 깃발 + markLedger)를
 * 모아 날짜순으로 잇는다. taxRows = buildTaxStockRows(계좌, taxCalcStocks(계좌), [])(해외 = []) · marksMap = buildTradeMarks([계좌]) · cur = 계좌 통화.
 * 실현손익 = 종목마다 요약(sum.realized — 'tax' = PC 매도 요약 그대로)의 합 · 수익률 분모 = 같은 매도 줄의 매입원가 합.
 * ⚠️ 줄 숫자를 새로 계산하지 않는다(고르고 더하기만).
 */
export function acctTradeView(acct: any, taxRows: any, marksMap: any, cur: 'KRW' | 'USD'): AcctTradeView {
  const out: AcctTradeView = { stocks: [], rows: [], months: [], sum: { buyCount: 0, sellCount: 0, buyAmt: 0, sellAmt: 0, realized: null, realizedRate: null } };
  if (!acct) return out;
  const { info, snapName } = acctStockInfo(acct);
  const taxBy = new Map<string, any>();
  (Array.isArray(taxRows) ? taxRows : []).forEach((r: any) => {
    const k = keyOf(String((r && r.stock && r.stock.code) ?? ''));
    if (k && !taxBy.has(k)) taxBy.set(k, r);
  });
  const map = marksMap && typeof marksMap === 'object' ? marksMap : {};
  const stocks: (AcctTradeStock & { ord: number })[] = [];
  for (const key of [...new Set([...taxBy.keys(), ...Object.keys(map)])]) {
    const row = taxBy.get(key) || null;
    const mk = (Array.isArray(map[key]) ? map[key] : []).filter((m: any) => m && m.cur === cur);
    const it = info.get(key);
    const view = mobileTradeView(row, mk, it ? it.px : 0, null, markLedgerStart(acct, key, mk));   // 계산기 행에 매매가 0이면 깃발 + markLedger(첫 보유를 늘 넘긴다)
    if (view.mode === 'none') continue;
    stocks.push({ key, name: (row && row.stock && row.stock.name) || (it && it.name) || snapName(key) || key, held: !!it && it.qty > 0, view, ord: it ? it.ord : Number.MAX_SAFE_INTEGER });
  }
  stocks.sort((a, b) => a.ord - b.ord || a.name.localeCompare(b.name));
  out.stocks = stocks.map(({ ord, ...s }) => s);

  out.rows = out.stocks.flatMap((s) => s.view.rows.map((r) => ({ ...r, stock: s.key, stockName: s.name, uid: `${s.key}|${r.key}` })));
  out.rows.sort(byRecent);
  for (const r of out.rows) {
    const ym = r.d ? r.d.slice(0, 7) : '';
    let m = out.months[out.months.length - 1];
    if (!m || m.ym !== ym) { m = { ym, rows: [], realized: null }; out.months.push(m); }
    m.rows.push(r);
    if (r.kind === 'real' && r.pnl !== null) m.realized = (m.realized || 0) + r.pnl;
  }

  let realized: number | null = null, cost = 0;
  for (const s of out.stocks) {
    out.sum.buyCount += s.view.sum.buyCount;
    out.sum.sellCount += s.view.sum.sellCount;
    if (s.view.sum.realized !== null) realized = (realized || 0) + s.view.sum.realized;
  }
  for (const r of out.rows) {
    if (r.side === 'b' && r.amount !== null) out.sum.buyAmt += r.amount;
    if (r.side === 's' && r.amount !== null) out.sum.sellAmt += r.amount;
    // PC 매도 요약과 같은 줄(손익 있는 매도 · 계산기 줄은 일자 있는 것)의 매입원가
    if (r.side === 's' && r.kind === 'real' && r.pnl !== null && r.cost !== null && (r.src === 'mark' || r.d)) cost += r.cost;
  }
  out.sum.realized = realized;
  out.sum.realizedRate = realized !== null && cost > 0 ? (realized / cost) * 100 : null;
  return out;
}

/**
 * 누른 깃발(placeTradeMarks 한 점 — d = 그 깃발에 모인 가장 이른 기록일 · date = 봉 날짜)에 해당하는 줄 — 같은 방향 · 날짜가 d ~ date 사이.
 * 주봉·월봉 깃발은 그 봉 안의 같은 방향 매매가 모두 잡힌다.
 */
export function tradeFocusKeys(rows: any, m: any): string[] {
  if (!m || (m.side !== 'b' && m.side !== 's')) return [];
  const from = ISO.test(String(m.d || '')) ? String(m.d) : '';
  const to = ISO.test(String(m.date || '')) ? String(m.date) : from;
  if (!from) return [];
  return (Array.isArray(rows) ? rows : []).filter((r: any) => r && r.side === m.side && r.d >= from && r.d <= to).map((r: any) => r.key);
}

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
/** 줄 날짜 글 '11.18 (수)' · 일자 없음 = '' */
export function tradeDayLabel(d: any): string {
  const s = String(d || '');
  if (!ISO.test(s)) return '';
  const t = Date.parse(`${s}T00:00:00Z`);
  return `${s.slice(5, 7)}.${s.slice(8, 10)}${Number.isFinite(t) ? ` (${WEEK[new Date(t).getUTCDay()]})` : ''}`;
}
/** 달 머리 글 '2026년 11월' · '' = '일자 없음' */
export function tradeMonthLabel(ym: any): string {
  const s = String(ym || '');
  return /^\d{4}-\d{2}$/.test(s) ? `${s.slice(0, 4)}년 ${Number(s.slice(5, 7))}월` : '일자 없음';
}
