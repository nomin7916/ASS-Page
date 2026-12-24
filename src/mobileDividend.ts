// 휴대폰 화면 「분배금」(대시보드 투자수익 옆 — 사용자 요청 2026-12-04 · 시안 A 승인: 예상 · 입금 · 과표) 순수 로직.
// ⚠️ import 0 — verify:mobile-dividend 가 직접 import한다.
// ⚠️ 숫자는 PC 분배금 현황·과표 계산기가 만든 행을 받아 고르고 묶기만 한다:
//    DividendSummaryTable — divPortfolios · build{Expected,Actual,ExtraActual,CompactExpected,CompactActual}DivRows · divTabTotals · compactDivSums
//    KrEtfTaxMatrix — taxCalcStocks · buildTaxStockRows · taxPrevQty
//    여기서 분배금·과세·평균 과표를 새로 계산하지 말 것(같은 날 PC와 휴대폰 숫자가 갈린다).
// ⚠️ 저장은 PC와 같은 App 핸들러뿐(updatePortfolioActualDividend·…DividendTaxAmount·…AfterTaxUsd/Krw·updateTaxBaseEvents·…ExPrice).

export type DivTone = 'paid' | 'sure' | 'plan' | '';
export const DIV_TONE_LABEL: Record<string, string> = { paid: '입금', sure: '확정', plan: '예상' };
export const DIV_TABS = [['expected', '예상'], ['actual', '입금'], ['tax', '과표']];

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const num = (v: unknown): number => {
  if (v === '' || v == null) return 0;
  const n = parseFloat(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};

// 색 — 어두운 배경(블랙·남색)과 밝은 배경(베이지). tag = [바탕, 글자]
export function divColors(scheme: string) {
  if (scheme === 'light') {
    return {
      plan: '#A16207', paid: '#047857', sure: '#1D4ED8', tax: '#C2410C', ex: '#6B7280',
      tag: {
        paid: ['#D1FAE5', '#065F46'], sure: ['#DBEAFE', '#1E40AF'], plan: ['#FEF3C7', '#92400E'],
        buy: ['#FEE2E2', '#B91C1C'], sell: ['#DBEAFE', '#1D4ED8'], div: ['#FFEDD5', '#9A3412'], none: ['#E7E5E4', '#57534E'],
      },
    };
  }
  return {
    plan: '#FACC15', paid: '#34D399', sure: '#93C5FD', tax: '#FDBA74', ex: '#A1A1AA',
    tag: {
      paid: ['#0F2E24', '#34D399'], sure: ['#13294B', '#93C5FD'], plan: ['#3A2F0B', '#FACC15'],
      buy: ['#3B1416', '#FF8A8E'], sell: ['#132443', '#8DB4F5'], div: ['#3B2A14', '#FDBA74'], none: ['#26262A', '#A1A1AA'],
    },
  };
}

// 계좌 칩 — 전체 + 분배금 현황 계좌(금현물·삭제 계좌는 divPortfolios가 이미 뺐다)
export function divAccountChips(pfs: any[]) {
  return [{ id: 'all', name: '전체' }, ...(pfs || []).map(p => ({ id: p.id, name: p.title || p.name || '계좌' }))];
}

// 과표 칩 — 과표 계산기가 있는 계좌(PC 과표 탭과 같은 표 TAX_CALC_TYPES)이면서 계산기 종목이 하나라도 있는 계좌
export function taxAccountChips(pfs: any[], taxTypes: string[], stocksOf: (pf: any) => any[]) {
  return (pfs || [])
    .filter(p => (taxTypes || []).includes(String(p.accountType || '')) && (stocksOf(p) || []).length > 0)
    .map(p => ({ id: p.id, name: p.title || p.name || '계좌' }));
}

// 보이는 달 — 올해는 이번 달까지(지급 전인 달은 넣을 것이 없다), 지난 해는 12달. 최근 달이 먼저.
export function divShowMonths(viewYear: number, currentYear: number, currentMonthIdx: number): number[] {
  const last = viewYear < currentYear ? 11 : Math.max(0, Math.min(11, currentMonthIdx));
  const out: number[] = [];
  for (let i = last; i >= 0; i--) out.push(i);
  return out;
}

// 막대 높이(px) — 0은 0, 0보다 크면 최소 minPx
export function barHeights(values: number[], maxPx: number, minPx = 3): number[] {
  const vs = (values || []).map(v => Math.max(0, num(v)));
  const max = Math.max(0, ...vs);
  return vs.map(v => (v > 0 && max > 0 ? Math.max(minPx, Math.round((v / max) * maxPx)) : 0));
}

export function pctOf(part: number, whole: number): number {
  const p = num(part), w = num(whole);
  if (!(w > 0) || !(p > 0)) return 0;
  return Math.max(0, Math.min(100, (p / w) * 100));
}

// 그 달(지급월 칸) 상태 — 입금(세후를 넣은 종목이 있음) > 확정(공시된 주당 분배금) > 예상
export function divMonthTone(expectedRows: any[], actualRows: any[], mi: number, extraRows: any[] = []): DivTone {
  if ((actualRows || []).some(r => r.monthData?.[mi]?.hasManual)) return 'paid';
  if ((extraRows || []).some(r => num(r.monthData?.[mi]?.afterTaxKrw) > 0 || num(r.monthData?.[mi]?.afterTaxUsd) > 0)) return 'paid';
  const ex = (expectedRows || []).filter(r => num(r.monthData?.[mi]?.amount) > 0);
  if (!ex.length) return '';
  return ex.some(r => r.monthData[mi].isActual) ? 'sure' : 'plan';
}

const keyOf = (r: any) => `${r.portfolioId}|${r.code}`;

// 「예상」 그 달 종목 줄 — 월 예상 분배금 칸 그대로(세전 · 과세 · 세후 = PC 칸과 같은 값). 지급일 순.
// cellTax(row, d) = PC 칸의 과세·세후(DividendSummaryTable divExpectedCellTax — 화면이 넘긴다 · 여기서 세율을 곱하지 않는다).
// net = 입금했으면 월 입금 내역 칸의 세후(입금 탭·상태 표시용 — ⚠️ 「예상」 줄의 세후 자리에 쓰지 말 것: PC 예상 칸은 예상 세후다 · 사용자 신고 2026-12-15).
export function divMonthStocks(expectedRows: any[], actualRows: any[], mi: number, cellTax?: (row: any, d: any) => any) {
  const act = new Map((actualRows || []).map(r => [keyOf(r), r]));
  const out: any[] = [];
  const seen = new Set<string>();
  for (const r of expectedRows || []) {
    const d = r.monthData?.[mi];
    if (!d || !(num(d.amount) > 0)) continue;
    const a = act.get(keyOf(r));
    const ad = a?.monthData?.[mi];
    const paid = !!ad?.hasManual;
    const ct = typeof cellTax === 'function' ? (cellTax(r, d) || {}) : {};
    seen.add(keyOf(r));
    out.push({
      key: keyOf(r), pid: r.portfolioId, code: r.code, name: r.name || r.code, acct: r.portfolioTitle || '',
      overseas: !!r.isOverseas, amount: d.amount, amountUsd: d.amountUsd || 0, qty: d.qty, perShare: d.perShare,
      exMD: d.exMD || '', payMD: d.payMD || '', exPredicted: !!d.exPredicted, srcCount: d.srcCount || 0,
      tone: paid ? 'paid' : d.isActual ? 'sure' : 'plan',
      tax: ct.tax == null ? null : num(ct.tax), after: ct.after == null ? null : num(ct.after), afterUsd: num(ct.afterUsd),
      net: paid ? (r.isOverseas ? ad.afterTaxKrw : ad.amount) : null,
      annual: num(r.annual), investKrw: num(r.investKrw), investUsd: num(r.investUsd),
    });
  }
  // 예상은 없는데 세후를 넣은 줄(삭제된 종목 · 예상 밖 입금)도 그 달에 보인다
  for (const a of actualRows || []) {
    const ad = a.monthData?.[mi];
    if (!ad?.hasManual || seen.has(keyOf(a))) continue;
    out.push({
      key: keyOf(a), pid: a.portfolioId, code: a.code, name: a.name || a.code, acct: a.portfolioTitle || '',
      overseas: !!a.isOverseas, amount: 0, amountUsd: 0, qty: 0, perShare: ad.perShare || 0,
      exMD: '', payMD: '', exPredicted: false, srcCount: 0, tone: 'paid', tax: null, after: null, afterUsd: 0,
      net: a.isOverseas ? ad.afterTaxKrw : ad.amount,
    });
  }
  return out.sort((x, y) => (x.payMD || '99').localeCompare(y.payMD || '99') || num(y.amount) - num(x.amount));
}

// 한 해에 몇 번 주는 종목인가 — 배당락월 기록('YYYY-MM': 주당 금액)으로. 월배당 12 · 분기 4 · 반기 2.
// 기록이 1년 넘으면 마지막 12달의 횟수(배당락이 월을 건너 11번이 되는 월배당은 12로), 짧으면 준 달 사이의 간격, 한 번뿐이면 월배당으로 본다.
export function divPerYear(hist: any) {
  const ms = Object.keys(hist || {}).filter(k => /^\d{4}-\d{2}$/.test(k) && num(hist[k]) > 0)
    .map(k => Number(k.slice(0, 4)) * 12 + Number(k.slice(5, 7))).sort((a, b) => a - b);
  if (ms.length < 2) return 12;
  const last = ms[ms.length - 1];
  const span = last - ms[0];
  const n = span >= 11 ? ms.filter(m => m > last - 12).length : Math.round((12 * (ms.length - 1)) / span);
  return n >= 10 ? 12 : Math.max(1, n);
}

// 「예상」 종목 줄 배당률(사용자 확정 2026-12-23 시안 A · 기준 = 넣은 돈) — 나눌 금액과 분모만 고른다(% 글은 PC와 같은 divRateText).
// 종목 = 그 달 분배금 ÷ 그 종목에 넣은 돈 · 연 = 그 달 × 한 해 횟수(월배당 ×12 — PC 종목 분배율의 연환산과 같음). 국내 세전 · 해외 세후 $(PC 종목 분배율과 같음).
// 계좌 = 그 달 세전 ÷ 계좌 원금 · 연 = 그 종목의 그 해 합계 ÷ 계좌 원금(종목들을 더하면 위 「계좌 배당률 연」). 분모가 없으면 null.
export function divStockRates(s: any, principal: number, perYear = 12) {
  if (!(num(s?.amount) > 0)) return { stock: null, acct: null };
  const mo = s.overseas ? num(s.afterUsd) : num(s.amount);
  const base = s.overseas ? num(s.investUsd) : num(s.investKrw);
  return {
    stock: base > 0 && mo > 0 ? { base, mo, yr: (mo / Math.max(1, num(s.srcCount))) * perYear } : null,
    acct: num(principal) > 0 ? { base: num(principal), mo: num(s.amount), yr: num(s.annual) } : null,
  };
}

// 「입금」 분배율의 분모(사용자 요청 2026-12-24 — 실제 받은 분배금 ÷ 원금 · 평가금액). 값은 만들지 않고 고르기만 한다:
//   detailOf(날짜) = App buildHistDetail(통합 대시보드 「계좌별 현황」과 같은 그날의 평가금액·원금 — 해외도 원화).
//   달 = 그 달 말일(이번 달·아직 안 온 달은 오늘) · 해 = 올해면 지금 원금, 지난 해면 그 해 말일 원금 · now = 현재 평가금액.
//   그날 기록이 없는 계좌는 0 → 화면은 '-'(divRateText).
export function divRateDay(year: number, mi: number, today: string): string {
  const last = new Date(Date.UTC(year, mi + 1, 0)).getUTCDate();
  const end = `${year}-${String(mi + 1).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
  return today && end > today ? today : end;
}

export function divPaidBases(year: number, months: number[], today: string, pid: string, detailOf: any) {
  const at = (day: string) => {
    const d = typeof detailOf === 'function' && day ? detailOf(day) : null;
    const r = ((d && d.rows) || []).find((x: any) => x.id === pid);
    return { evalAmt: r ? num(r.evalAmount) : 0, principal: r ? num(r.principal) : 0 };
  };
  const now = at(today);
  const byMonth: Record<number, { evalAmt: number; principal: number }> = {};
  for (const mi of Array.isArray(months) ? months : []) {
    const day = divRateDay(year, mi, today);
    byMonth[mi] = day === today ? now : at(day);
  }
  const yearDay = divRateDay(year, 11, today);
  return { nowEval: now.evalAmt, yearPrincipal: (yearDay === today ? now : at(yearDay)).principal, byMonth };
}

// 「전체」 계좌 목록(사용자 요청 2026-12-10 — 위 계좌 칩을 세로 줄로 · 계좌마다 그 달 예상과 입금 · 누르면 그 계좌 화면).
// accounts = 계좌 칩 차례(divPortfolios) · totals[pid] = 그 계좌의 divTabTotals(계좌 화면 머리와 같은 값) ·
// stocks = divMonthStocks 결과 · actRows = 그 달 입금 줄(divActualMonths 묶음의 rows, 없으면 []).
// ⚠️ 여기서 금액을 새로 계산하지 않는다 — 그 달 칸을 고르고 계좌별로 나누기만 한다. 그 달이 빈 계좌도 줄은 남긴다(칩과 같은 목록).
export function divAccountList(accounts: any[], totals: Record<string, any>, mi: number, stocks: any[] = [], actRows: any[] = [], sepOf: (id: string) => boolean = () => false) {
  return (accounts || []).map(a => {
    const t = (totals || {})[a.id] || {};
    const ss = (stocks || []).filter(s => s.pid === a.id);
    const rs = (actRows || []).filter(r => r.pid === a.id);
    const exp = num(t.monthlyTotals?.[mi]);
    const expTax = num(t.monthlyTaxTotals?.[mi]);
    const net = num(t.actualMonthlyAfterKrw?.[mi]);
    const gross = num(t.actualMonthlyGrossKrw?.[mi]);
    return {
      pid: a.id, name: a.title || a.name || '계좌', count: ss.length,
      exp, expTax, net, tax: net > 0 ? Math.max(0, gross - net) : 0,
      entered: rs.filter(r => r.entered).length, total: rs.length, sep: !!sepOf(a.id),
    };
  });
}

// 「입금」 달별 묶음 — 월 입금 내역 칸(세후·과세) · 넣지 않은 칸은 예상 세전과 「입력」. 수동 추가 행은 보기만.
// 예상 수량이 추정뿐인 칸(predGuess — 첫 보유 기록 전이라 그때 가지고 있었는지 모름)은 others로 따로 둔다: 「입력 n/m」에 세지 않고
// 화면에서 펼쳐 넣을 수만 있게(사용자 신고 2026-12-25). 그 달에 아는 줄이 하나도 없는 계좌는 종전대로 rows에.
export function divActualMonths(actualRows: any[], extraRows: any[], months: number[]) {
  const groups: any[] = [];
  for (const mi of months || []) {
    const all: any[] = [];
    for (const r of actualRows || []) {
      const d = r.monthData?.[mi];
      if (!d) continue;
      const guess = !d.hasManual && !!d.predGuess;
      if (r.isOverseas) {
        if (!d.hasManual && !(num(d.grossKrw) > 0)) continue;
        all.push({
          key: keyOf(r), guess, pid: r.portfolioId, code: r.code, name: r.name || r.code, acct: r.portfolioTitle || '',
          overseas: true, orphan: !!r.isOrphan, exYm: d.yearMonth, entered: !!d.hasManual,
          net: d.hasManual ? d.afterTaxKrw : null, netUsd: d.hasManual ? d.afterTaxUsd : null,
          tax: d.hasManual ? d.effectiveTaxKrw : null, gross: null, grossUsd: d.hasManual ? d.grossUsd : null,
          predicted: d.hasManual ? null : d.grossKrw, predictedUsd: d.hasManual ? null : d.grossUsd,
          cur: {
            usd: d.hasManualAfterTax ? Number(num(d.afterTaxUsd).toFixed(4)) : null,
            krw: d.hasManualAfterTax ? d.afterTaxKrw : null,
            tax: num(d.taxKrwManual) > 0 ? d.taxKrwManual : null,
          },
        });
      } else {
        if (!d.hasManual && !(num(d.predicted) > 0)) continue;
        all.push({
          key: keyOf(r), guess, pid: r.portfolioId, code: r.code, name: r.name || r.code, acct: r.portfolioTitle || '',
          overseas: false, orphan: !!r.isOrphan, exYm: d.yearMonth, entered: !!d.hasManual,
          net: d.hasManual ? d.amount : null, netUsd: null,
          tax: d.hasManual ? (d.taxAmount ?? null) : null,
          // 세전 = 세후 + 과세(PC 월 입금 칸 beforeTax · divTabTotals 입금 세전과 같은 식) — 과세가 있을 때만 PC 칸에 보인다
          gross: d.hasManual && num(d.taxAmount) > 0 ? num(d.amount) + num(d.taxAmount) : null, grossUsd: null,
          predicted: d.hasManual ? null : d.predicted, predictedUsd: null,
          cur: { amt: d.hasManual ? d.amount : null, tax: d.taxAmount ?? null },
        });
      }
    }
    for (const x of extraRows || []) {
      const e = x.monthData?.[mi];
      if (!e || !(num(e.afterTaxKrw) > 0 || num(e.afterTaxUsd) > 0)) continue;
      all.push({
        key: `x|${x.portfolioId}|${x.rowId}`, pid: x.portfolioId, code: x.code, name: x.name || x.code || '추가 행', acct: '',
        overseas: !!x.isOverseas, extra: true, exYm: e.yearMonth, entered: true,
        net: e.afterTaxKrw, netUsd: x.isOverseas ? e.afterTaxUsd : null, tax: num(e.taxKrw) > 0 ? e.taxKrw : null,
        predicted: null, predictedUsd: null, cur: null,
      });
    }
    const known = new Set(all.filter(r => !r.guess).map(r => r.pid));
    const others = all.filter(r => r.guess && known.has(r.pid));
    const rows = all.filter(r => !others.includes(r)).map(r => (r.guess ? { ...r, guess: false } : r));
    if (rows.length) groups.push({ mi, rows, others, entered: rows.filter(r => r.entered).length, total: rows.length });
  }
  return groups;
}

// 처음 펼칠 달 — 넣지 않은 칸이 있는 가장 최근 달, 없으면 가장 최근 달
export function divFirstOpen(groups: any[]): number {
  const g = (groups || []).find(x => x.entered < x.total) || (groups || [])[0];
  return g ? g.mi : -1;
}

// 금액 칸 — 빈칸 = 미입력(null) · 그 밖은 숫자(쉼표 허용, 못 읽으면 0). PC 월 입금 칸 commitEdit와 같은 규칙.
export function parseAmountInput(s: unknown): number | null {
  const raw = String(s ?? '').trim();
  if (raw === '') return null;
  return parseFloat(raw.replace(/,/g, '')) || 0;
}

export function amountText(v: unknown): string {
  return v == null || v === '' ? '' : String(v);
}

// ── 과표 ──

// 과표 카드 — 계산기 종목 행(buildTaxStockRows)의 그 달 칸: 배당 과표 · 평균 과표 · 과세 과표(주당) · 예상 과세 + 12달 예상 과세
export function taxCards(stockRows: any[], mi: number) {
  return (stockRows || []).map(r => {
    const d = r.monthData?.[mi] || {};
    return {
      code: String(r.stock?.code || ''), name: r.stock?.name || String(r.stock?.code || ''), orphan: !!r.stock?.__orphan,
      qty: r.currentQty || 0, monthQty: d.monthQty || 0,
      ex: num(d.exNum), avg: num(d.avgNum), perShare: num(d.taxBasePerShare), expected: num(d.expected),
      bars: (r.monthData || []).map((x: any) => num(x.expected)),
      annual: num(r.annualExpected),
    };
  });
}

// 지금 평균 과표 — 오늘까지 매매 행의 마지막 러닝 평균(실제 과세 앵커 포함 · PC 계산기 행 값). 행이 없으면 0.
export function taxNowAvg(stockRow: any, today: string): number {
  let v = 0;
  for (const row of stockRow?.sortedEventsWithAvg || []) {
    const d = String(row?.evt?.date || '');
    if (ISO.test(d) && d <= today) v = num(row.runningAvg);
  }
  return v;
}

export function taxKindOf(evt: any): 'buy' | 'sell' | 'none' {
  const c = num(evt?.change);
  return c > 0 ? 'buy' : c < 0 ? 'sell' : 'none';
}
export const TAX_KIND_LABEL: Record<string, string> = { buy: '매수', sell: '매도', div: '배당', none: '빈 행' };

// 계산기 줄 — 매매 행(러닝 평균 과표 · 매도 손익) + 그 해 배당 과표가 있는 달의 「배당」 줄. 달별로 묶어 최근 달이 먼저.
// 일자 없는 행은 맨 위 묶음(ym '').
// 묶음마다 evRows = 그 달 매매 행(계산기 정렬 그대로) — PC 달 머리 줄과 같은 taxMonthSummary(evRows)로 수량을 낸다
// (사용자 요청 2026-12-15 「매수매도 수량도 핸드폰과 PC가 일치」).
export function taxCalcGroups(stockRow: any) {
  const items: any[] = [];
  const evByYm = new Map<string, any[]>();
  for (const row of stockRow?.sortedEventsWithAvg || []) {
    const ymE = ISO.test(String(row?.evt?.date || '')) ? String(row.evt.date).slice(0, 7) : '';
    if (!evByYm.has(ymE)) evByYm.set(ymE, []);
    evByYm.get(ymE)!.push(row);
  }
  for (const row of stockRow?.sortedEventsWithAvg || []) {
    const e = row.evt || {};
    const kind = taxKindOf(e);
    const date = ISO.test(String(e.date || '')) ? String(e.date) : '';
    items.push({
      id: String(e.id ?? ''), kind, date, ym: date ? date.slice(0, 7) : '',
      qty: Math.abs(num(e.change)), price: kind === 'sell' ? num(e.sellPrice) : num(e.purchasePrice),
      taxBase: num(e.taxBasePrice), avgAfter: num(row.runningAvg), qtyAfter: num(row.runningQty),
      profit: row.realized && row.realized.profit != null ? row.realized.profit : null,
      evt: e,
    });
  }
  for (const d of stockRow?.monthData || []) {
    if (!(num(d.exNum) > 0)) continue;
    const date = ISO.test(String(d.anchorDate || '')) ? String(d.anchorDate) : '';
    items.push({
      id: `ex:${d.ym}`, kind: 'div', date, ym: d.ym, qty: num(d.monthQty), price: 0,
      ex: num(d.exNum), avg: num(d.avgNum), perShare: num(d.taxBasePerShare), expected: num(d.expected),
      avgUnknown: !!d.avgUnknown, tbBlank: num(d.tbBlank),
    });
  }
  const map = new Map<string, any[]>();
  for (const it of items) {
    if (!map.has(it.ym)) map.set(it.ym, []);
    map.get(it.ym)!.push(it);
  }
  const yms = [...map.keys()].sort((a, b) => (a === '' ? -1 : b === '' ? 1 : b.localeCompare(a)));
  return yms.map(ym => {
    const rows = map.get(ym)!.slice().sort((a, b) => {
      if (a.kind === 'div' && !a.date) return -1;
      if (b.kind === 'div' && !b.date) return 1;
      return (b.date || '').localeCompare(a.date || '') || (a.kind === 'div' ? -1 : b.kind === 'div' ? 1 : 0);
    });
    const buy = rows.filter(r => r.kind === 'buy').length;
    const sell = rows.filter(r => r.kind === 'sell').length;
    const div = rows.find(r => r.kind === 'div');
    return { ym, rows, evRows: evByYm.get(ym) || [], buy, sell, hasDiv: !!div, expected: div ? div.expected : 0 };
  });
}

export function taxGroupLabel(ym: string): string {
  if (!ym) return '일자 없음';
  return `${Number(ym.slice(0, 4))}.${ym.slice(5, 7)}`;
}

// sm = taxMonthSummary(g.evRows) — 주면 PC 머리 줄과 같은 수량(매수 ○주 · 매도 ○주), 없으면 행 수. q = 수량 글(금액 가리기면 화면이 가린 글을 준다).
const qtyText = (n: number) => `${Number(n || 0).toLocaleString('ko-KR', { maximumFractionDigits: 4 })}주`;
export function taxGroupSummary(g: any, sm?: any, q: (n: number) => string = qtyText): string {
  const parts: string[] = [];
  if (sm) {
    if (num(sm.buyQty) > 0) parts.push(`매수 ${q(num(sm.buyQty))}`);
    if (num(sm.sellQty) > 0) parts.push(`매도 ${q(num(sm.sellQty))}`);
  } else {
    if (g.buy) parts.push(`매수 ${g.buy}`);
    if (g.sell) parts.push(`매도 ${g.sell}`);
  }
  if (g.hasDiv) parts.push('배당');
  return parts.join(' · ');
}

// 둘째 줄 — PC 머리 줄의 「N건 · 보유 ○주」(그 달 마지막 행까지의 누적 보유). 매매 행이 없거나 일자 없는 묶음은 ''.
export function taxGroupHold(g: any, sm: any, q: (n: number) => string = qtyText): string {
  if (!g?.ym || !sm || !(num(sm.count) > 0)) return '';
  return `${num(sm.count)}건 · 보유 ${q(num(sm.endQty))}`;
}

// 셋째 줄 — PC 머리 줄의 「평균 과표 ○」(그 달 마지막 행의 평균 과표 · tb = PC와 같은 과표 숫자 모양 fmtTaxBase)
export function taxGroupAvg(g: any, sm: any, tb: (n: number) => string): string {
  if (!g?.ym || !sm || !(num(sm.endAvg) > 0)) return '';
  return `평균 과표 ${tb(num(sm.endAvg))}`;
}

// 행 넣기·고치기 칸 — 매매 행과 같은 모양(PC 「행 추가」·applyTaxCalcPaste: change 부호 · 매수 purchasePrice · 매도 sellPrice · taxBasePrice)
// prev = PC 「전일 수량」 칸(prevQty — 비우면 저장할 때 자산검증에서 조회한 값). 사용자 요청 2026-12-15 「핸드폰에서도 PC와 같이 수정」.
export type TaxForm = { side: 'buy' | 'sell'; date: string; qty: string; price: string; taxBase: string; prev?: string };

export function taxFormOf(evt: any, today: string, prev?: number): TaxForm {
  if (!evt) return { side: 'buy', date: today, qty: '', price: '', taxBase: '', prev: prev != null ? String(num(prev)) : '' };
  const side = num(evt.change) < 0 ? 'sell' : 'buy';
  const p = side === 'sell' ? num(evt.sellPrice) : num(evt.purchasePrice);
  const pv = evt.prevQty;
  return {
    side, date: ISO.test(String(evt.date || '')) ? String(evt.date) : today,
    qty: num(evt.change) ? String(Math.abs(num(evt.change))) : '',
    price: p > 0 ? String(p) : '', taxBase: num(evt.taxBasePrice) > 0 ? String(num(evt.taxBasePrice)) : '',
    prev: pv === undefined || pv === null || pv === '' ? '' : String(num(pv)),
  };
}

export function taxFormOk(f: TaxForm): boolean {
  return !!f && ISO.test(String(f.date || '')) && num(f.qty) > 0;
}

export function taxEventOf(f: TaxForm, base: { id: string; prevQty: number; evt?: any }) {
  const qty = Math.abs(num(f.qty));
  const price = num(f.price);
  const { purchasePrice, sellPrice, ...rest } = base.evt || ({} as any);
  void purchasePrice; void sellPrice;
  return {
    ...rest,
    id: base.id,
    date: String(f.date),
    prevQty: f.prev != null && String(f.prev).trim() !== '' ? num(f.prev) : num(base.prevQty),
    change: f.side === 'sell' ? -qty : qty,
    [f.side === 'sell' ? 'sellPrice' : 'purchasePrice']: price,
    taxBasePrice: num(f.taxBase) > 0 ? num(f.taxBase) : 0,
  };
}

// 이벤트 목록 바꾸기 — id가 있으면 그 행을 바꾸고, 없으면 끝에 더한다(PC 「행 추가」와 같은 자리)
export function taxEventsWith(events: any[], next: any): any[] {
  const list = Array.isArray(events) ? events : [];
  return list.some(e => e.id === next.id) ? list.map(e => (e.id === next.id ? next : e)) : [...list, next];
}

export function taxEventsWithout(events: any[], id: string): any[] {
  return (Array.isArray(events) ? events : []).filter(e => e.id !== id);
}

// 그 해 달 칸 키 — 'YYYY-01' … 'YYYY-12' (PC 계산기 monthYms와 같은 모양)
export function taxMonthYms(year: number | string): string[] {
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
}

// 배당 창 — 그 달 칸(buildTaxStockRows monthData)의 배당 과표 · 평균 과표(직접 넣은 값만 — 비우면 PC처럼 「자동」)
export function taxExFormOf(md: any, ym: string) {
  const ex = num(md?.exNum);
  const m = md?.manualAvgVal;
  return { ym, ex: ex > 0 ? String(ex) : '', avg: m === undefined || m === null || m === '' ? '' : String(num(m)) };
}

// 배당 과표 칸 — 빈칸·0 = 지움(null), 그 밖은 숫자 (PC 계산기 배당 과표 칸과 같은 규칙: 0 이하는 지운다)
// 평균 과표 칸도 같은 규칙(PC: 빈칸 = updateTaxBaseAvgPrice(null) = 자동 계산으로 되돌리기)
export function parseExInput(s: unknown): number | null {
  const v = num(s);
  return v > 0 ? v : null;
}

export function mdOf(date: string): string {
  return ISO.test(String(date || '')) ? `${date.slice(5, 7)}.${date.slice(8, 10)}` : '';
}
