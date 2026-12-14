// 휴대폰 종목 차트 「매매 내역」(사용자 요청 2026-12-14 — 핸드폰에서도 과표 계산기의 매수·매도 수량과 매도 실현손익을 깔끔하게).
// 깃발 창의 수량을 누르면 연다 → 그 계좌·그 종목의 과표 계산기 행(KrEtfTaxMatrix.buildTaxStockRows — PC 계산기와 같은 단일 소스)을 고르기만 한다.
//   매수 줄 = 매입금액(수량 × 매입단가) · 현재 평가(수량 × 현재가) · 손익 = 평가 − 매입금액 · 수익률 = 손익 ÷ 매입금액 (PC 매수 행과 같은 식)
//   매도 줄 = PC 실현손익 그대로(row.realized — 최저가 우선 기준단가 · 매입원가 · 주당 차이 · 수익률) · 못 내면 PC와 같은 까닭 글
//   요약 = PC 매수·매도 요약(buySummary · sellSummary) 그대로 · 달 합계 = 그 달 매도 줄 실현손익의 단순 합
//   단, 매도 건수·수량·평균 매도단가에는 계산기에 없는 깃발 매도('mark')도 더한다(사용자 요청 2026-12-15 — 「매도 0건」인데 줄은 2개였다)
//   평균 매도단가 = 매도금액 합 ÷ 수량 합(나눠 판 매도의 가중평균) · 실현손익은 PC 그대로(깃발 매도는 기준단가가 없다)
// 과표 계산기에 없는 차트 깃발(지난 날짜 매매 기록 · 기록 사이 수량 변화 — watchlistChart.buildTradeMarks ②③)은 'mark' 줄
//   (매수 = 같은 식의 평가손익 · 매도 = 실현손익 없음) · 과표 계산기 기록이 없는 종목(해외 등)은 깃발 기록만으로.
//   가격 없는 매도(수량 변화 · 단가 없는 기록) = 그 사이 거래일(앞 기록일 다음 날 ~ 기록일)마다 나눠 팔았다고 보고 그날들 종가의 평균
//   (closeAvgPx · pxSrc 'close' — 차트 일봉 daily · 사용자 요청 2026-12-15 「나눠 팔았다고 가정하면 평균」)
// ⚠️ 실현손익을 여기서 새로 계산하지 말 것 — 기준단가(최저가 우선 · 러닝 평균 · 폴백)는 PC 행 한 곳에서만 정한다.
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
        perShare: null, pnl: b.pnl, rate: b.rate, kind: b.pnl !== null ? 'eval' : '', reason: b.pnl !== null ? '' : px > 0 ? '' : '매입단가 미입력', src: 'tax', est: false, pxSrc: '', pxDays: 0 });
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
        perShare: null, pnl: b.pnl, rate: b.rate, kind: b.pnl !== null ? 'eval' : '', reason: '', src: 'mark', est: !!m.est, pxSrc: '', pxDays: 0 });
    } else {
      const ca = px > 0 ? null : closeAvgPx(daily, m.est ? m.p : '', m.d);
      const sp = px > 0 ? px : ca ? ca.px : 0;
      out.push({ key, d: m.d, side: 's', qty, px: sp, amount: sp > 0 ? qty * sp : null, evalAmt: null, cost: null, basis: null, basisSrc: '', lots: [], shortfall: 0,
        perShare: null, pnl: null, rate: null, kind: '', reason: '', src: 'mark', est: !!m.est, pxSrc: ca ? 'close' : '', pxDays: ca ? ca.days : 0 });
    }
  });
  return out;
}

const byRecent = (a: MobileTradeRow, b: MobileTradeRow) => {
  if (a.d !== b.d) return !a.d ? 1 : !b.d ? -1 : b.d.localeCompare(a.d);
  return a.side === b.side ? 0 : a.side === 's' ? -1 : 1;   // 같은 날은 매도가 위(계산기 차례 = 매수 먼저 → 최근이 위)
};

/**
 * 매매 내역 한 화면 — stockRow = buildTaxStockRows(계좌, [그 종목], [])[0](없으면 null) · marks = 차트 깃발 기록 · now = 차트 현재가 · daily = 차트 일봉.
 * 과표 계산기 행이 있으면 'tax'(요약 = PC 요약 그대로 + 깃발 매도의 건수·수량·평균 · 계산기에 없는 깃발은 'mark' 줄로 덧붙임) · 없으면 깃발만 'mark' · 둘 다 없으면 'none'.
 */
export function mobileTradeView(stockRow: any, marks: any, now: any, daily?: any): MobileTradeView {
  const tax = taxTradeRows(stockRow);
  const c = num(now);
  let rows: MobileTradeRow[];
  let mode: MobileTradeView['mode'];
  if (tax.length) {
    const seen = new Set(tax.map((r) => `${r.d}|${r.side}`));
    // 계산기에 같은 날·같은 방향 매매가 있으면 그 깃발은 계산기 줄이 맡는다(기록 사이 수량 변화 = 남은 몫이라 따로)
    const extra = markTradeRows(marks, num(stockRow.curPrice) > 0 ? stockRow.curPrice : c, daily).filter((r) => r.est || !seen.has(`${r.d}|${r.side}`));
    rows = [...tax, ...extra];
    mode = 'tax';
  } else {
    rows = markTradeRows(marks, c, daily);
    mode = rows.length ? 'mark' : 'none';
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
    // 깃발 매도(계산기에 없는 매도)도 매도 건수·수량·평균에 — 평균 = (PC 매도금액 합 + 깃발 매도금액 합) ÷ (PC 수량 + 깃발 가격 있는 수량)
    const ms = rows.filter((r) => r.src === 'mark' && r.side === 's');
    const msP = ms.filter((r) => r.px > 0);
    const aq = num(ss.qtyTotal) + msP.reduce((a, r) => a + r.qty, 0);
    const aa = num(ss.amountTotal) + msP.reduce((a, r) => a + r.qty * r.px, 0);
    sum = {
      buyCount: num(bs.count), buyQty: num(bs.qtyTotal), buyAvg: num(bs.avgPrice), buyNoPrice: num(bs.noPriceCount),
      buyEval: bs.hasCurPrice ? num(bs.evalTotal) : null, buyPnl: bs.hasCurPrice && num(bs.amountTotal) > 0 ? num(bs.profitTotal) : null,
      buyRate: bs.hasCurPrice && num(bs.amountTotal) > 0 ? num(bs.profitRate) : null,
      sellCount: num(ss.count) + ms.length, sellQty: num(ss.qtyTotal) + ms.reduce((a, r) => a + r.qty, 0),
      sellAvg: ms.length ? (aq > 0 ? aa / aq : 0) : num(ss.avgPrice), sellExcluded: num(ss.excluded), sellEst,
      realized: num(ss.count) > 0 ? num(ss.profitTotal) : null, realizedRate: fin(ss.profitRate), sellAvgBasis: num(ss.avgBasis),
      holdQty: num(stockRow.currentQty), now: cur > 0 ? cur : c,
    };
  } else {
    const buys = rows.filter((r) => r.side === 'b'), sells = rows.filter((r) => r.side === 's');
    const priced = buys.filter((r) => r.px > 0), pricedS = sells.filter((r) => r.px > 0);
    const bq = priced.reduce((a, r) => a + r.qty, 0), sq = pricedS.reduce((a, r) => a + r.qty, 0);
    sum = {
      buyCount: buys.length, buyQty: buys.reduce((a, r) => a + r.qty, 0), buyAvg: bq > 0 ? priced.reduce((a, r) => a + r.qty * r.px, 0) / bq : 0, buyNoPrice: buys.length - priced.length,
      buyEval: null, buyPnl: null, buyRate: null,
      sellCount: sells.length, sellQty: sells.reduce((a, r) => a + r.qty, 0), sellAvg: sq > 0 ? pricedS.reduce((a, r) => a + r.qty * r.px, 0) / sq : 0, sellExcluded: 0, sellEst,
      realized: null, realizedRate: null, sellAvgBasis: 0, holdQty: null, now: c,
    };
  }
  return { mode, rows, months, sum };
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
