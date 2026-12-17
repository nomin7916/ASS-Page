#!/usr/bin/env node
// 여러 기기 동시 사용 ① — STATE 세 갈래 합치기 검증.   실행: npm run verify:state-merge
//
// 발단(사용자 요청 2026-12-17): PC에 리밸런싱 창을 띄운 채 휴대폰에서 캡처로 수량을 바꾼다 — 두 기기를 같이 쓴다.
//   지금은 늦게 저장한 기기가 파일을 통째로 덮어 한쪽 입력이 사라진다 → 기준·내 것·Drive 것을 칸마다 합친다.
//   명세 = 저장소 루트 「다기기_동시사용_설계_2026-12.md」 §3.
//
// 구성 ①  src/stateMerge.ts 를 **직접 import**(import 0 모듈) — 지시서의 여섯 장면 + 필드 표의 줄마다.
// 구성 ②  무작위 — 두 기기가 서로 다른 칸을 고치면 전부 남는다 · 자체 검사는 늘 통과 · 다시 합쳐도 더 쓸 것이 없다(되풀이 0).
//          기본 400판(게이트가 느려지지 않게) · 깊게: STATE_MERGE_ROUNDS=10 npm run verify:state-merge (4,000판)
// 구성 ③  자체 검사가 잘못된 결과를 잡는가(결과를 일부러 망가뜨림).
// 구성 ④  소스 대조 — 저장 묶음·구조 지문의 칸이 필드 표에 다 있는가(칸을 더하고 표를 안 고치면 실패).

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
const ok = (label, cond) => { if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`); } };
const T = (label, fn) => { let r = false; try { r = fn(); } catch (e) { console.log(`    (오류) ${String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')}`); } ok(label, r === true); };

let M;
try {
  M = await import(pathToFileURL(join(ROOT, 'src/stateMerge.ts')).href);
} catch (e) {
  if (e && e.code === 'ERR_UNKNOWN_FILE_EXTENSION') {
    console.log('  (건너뜀) 이 Node는 .ts 를 직접 읽지 못합니다 — Node 22.18 이상에서 실행하세요');
    process.exit(0);
  }
  throw e;
}
const { mergeState, selfCheck, sameData, sameJson, canonText, conflictSummary, syncOf, nextSync, inLineage, SYNC_ANC_MAX, TABLE_FIELDS, NON_STATE_KEYS, ITEM_AUTO_FIELDS, ITEM_TRADE_FIELDS, VIEW_PREF_FIELDS } = M;

const clone = (v) => JSON.parse(JSON.stringify(v));
const D = (n) => `2026-12-${String(n).padStart(2, '0')}`;
const A = (s, id) => (s.portfolios || []).find((p) => p.id === id);
const I = (s, aid, iid) => ((A(s, aid) || {}).portfolio || []).find((x) => x.id === iid);
const loud = (r) => r.conflicts.filter((c) => !c.quiet);
const run = (b, m, t, opts) => { const r = mergeState(b, m, t, opts); return { ...r, sc: selfCheck(b, m, t, r.merged) }; };
const ids = (rows, f = 'id') => (rows || []).map((x) => x[f]);
const isArr = Array.isArray;
const firstDiff = (x, y, path = '') => {
  if (x === y) return '';
  if (isArr(x) && isArr(y)) { if (x.length !== y.length) return `${path}[len ${x.length}/${y.length}]`; for (let i = 0; i < x.length; i++) { const d = firstDiff(x[i], y[i], `${path}[${i}]`); if (d) return d; } return ''; }
  if (x && y && typeof x === 'object' && typeof y === 'object' && !isArr(x) && !isArr(y)) { for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) { const d = firstDiff(x[k], y[k], `${path}.${k}`); if (d) return d; } return ''; }
  return path || '(root)';
};

// ── 실제 저장 모양을 본뜬 가짜 STATE (값은 전부 지어낸 것) ──
function makeState() {
  const stock = (id, name, code, extra = {}) => ({ id, type: 'stock', category: '주식', assetClass: 'S', userCategory: '', code, name, quantity: 10, purchasePrice: 1000, investAmount: 10000, targetRatio: 10, targetAmount: 0, currentPrice: 1100, changeRate: 1.2, isManual: true, syncNote: '', ...extra });
  const snapItems = (q) => [
    { code: '069500', name: 'KODEX 200', type: 'stock', category: '주식', quantity: q, investAmount: q * 1000, purchasePrice: 1000, currentPrice: 1090, evalAmount: q * 1090 },
    { name: '예수금', type: 'deposit', category: '예수금', depositAmount: 500000, evalAmount: 500000 },
  ];
  const a1 = {
    id: 'A1', name: '연금계좌', accountType: 'pension', startDate: '2024-01-02', portfolioStartDate: '2024-01-02',
    portfolio: [
      stock('s1', 'KODEX 200', '069500'),
      stock('s2', 'TIGER 미국S&P500', '360750'),
      stock('s3', 'ACE KRX금현물', '411060'),
      { id: 'c1', type: 'deposit', category: '예수금', name: '예수금', depositAmount: 500000, isManual: true },
      { id: 'f1', type: 'fund', category: '펀드', code: 'MA:123', name: '어느 펀드', investAmount: 300000, evalAmount: 310000, currentPrice: 1234.5, changeRate: 0.1, changeAmount: 1.2, navDate: D(15), prevNavDate: D(14), prevNavPrice: 1233.3 },
      { id: 'v1', type: 'savings', category: '예적금', assetClass: 'D', name: '적금', annualRate: 3.5, startDate: '2026-01-01', endDate: '2027-01-01', deposits: [{ id: 'd1', date: '2026-01-01', amount: 100000 }, { id: 'd2', date: '2026-02-01', amount: 100000 }] },
    ],
    principal: 1000000, avgExchangeRate: 0, principalManual: false,
    history: [
      { date: D(10), evalAmount: 1000000, principal: 1000000, isFixed: true },
      { date: D(11), evalAmount: 1010000, principal: 1000000, isFixed: true, adjustedAmount: 1010000 },
      { date: D(16), evalAmount: 1020000, principal: 1000000, isFixed: false },
    ],
    depositHistory: [{ id: 'dh2', date: D(5), amount: 200000, memo: '' }, { id: 'dh1', date: D(1), amount: 800000, memo: '첫 입금' }],
    depositHistory2: [{ id: 'w1', date: D(7), amount: 50000, memo: '', principalDeducted: 50000 }],
    settings: { mode: 'rebalance', amount: 0, targetMode: 'ratio', targetDate: '', useDepositAmount: true },
    baselineDate: D(10), preBaselineVerified: true,
    holdingSnapshots: [
      { date: D(10), kind: 'baseline', items: snapItems(8) },
      { date: D(16), kind: 'auto', items: snapItems(10), trades: [{ k: 'stock|c:069500', side: 'buy', qty: 2, price: 1000, src: 'hand' }] },
    ],
    manualPriceOverrides: { '069500': { [D(10)]: 1090 } },
    tradeLog: [{ id: 'tl1', d: D(12), k: 'stock|c:069500', code: '069500', name: 'KODEX 200', side: 'buy', qty: 2, price: 1000, src: 'photo', at: '2026-12-12T01:00:00.000Z' }],
    taxBaseHistory: { '069500': { events: [{ id: 'e1', date: D(2), prevQty: 0, change: 10, taxBasePrice: 9000, purchasePrice: 1000 }], purchases: [], sales: [], exTaxBase: { '2026-11': 9100 }, avgTaxBase: { '2026-11': 9000 }, avgTaxBaseAdj: {} } },
    actualDividend: { '069500': { '2026-11': 1200 } }, actualDividendUsd: {}, actualAfterTaxUsd: {}, actualAfterTaxKrw: {},
    actualDividendQty: { '069500': { '2026-11': 10 } }, dividendTaxAmounts: { '069500': { '2026-11': 180 } },
    dividendTaxRate: 15.4, dividendSeparateTax: false,
    dividendHistory: { '069500': { '2026-11': 120 } }, dividendExDate: { '069500': { '2026-11': '2026-11-27' } }, dividendHistoryUpdatedAt: 1000,
    extraDividendRows: [{ id: 'x1', code: 'ZZZ', name: '옛 종목', monthData: { '2026-10': { afterTaxUsd: 1, afterTaxKrw: 1300 } } }],
    investmentNotes: [{ id: 'n1', date: D(3), content: '메모 하나' }],
    hiddenTaxMonths: [0, 1], hiddenDivMonthsExpected: [], hiddenDivMonthsActual: [2], hiddenColumnsPortfolio: ['category'], hiddenColumnsRebalancing: [],
    markedPortfolioRows: { s1: 'yellow' }, markedRebalRows: {},
    categoryViewTable: '', categoryViewSummary: 'user', categoryViewRebal: '',
    lookupRows: [], memo: '', rowColor: '', isTest: false,
  };
  const a2 = {
    id: 'A2', name: '해외계좌', accountType: 'overseas', startDate: '2025-03-03', portfolioStartDate: '2025-03-03',
    portfolio: [
      stock('u1', 'SCHD', 'SCHD', { investAmountUsd: 2500, investAmount: 0, purchasePrice: 25, quantity: 100, currentPrice: 27 }),
      stock('u2', 'GPIQ', 'GPIQ', { investAmountUsd: 900, investAmount: 0, purchasePrice: 45, quantity: 20, currentPrice: 46 }),
      { id: 'uc', type: 'deposit', category: '예수금', name: '예수금', depositAmount: 120.5, depositAmountKrw: 30000, isManual: true },
    ],
    principal: 3500, avgExchangeRate: 1350,
    history: [{ date: D(11), evalAmount: 3600, principal: 3500, isFixed: true }, { date: D(16), evalAmount: 3650, principal: 3500, isFixed: false }],
    depositHistory: [{ id: 'ud1', date: D(2), amount: 3500, fxRate: 1350, memo: '' }, { id: 'ud2', date: D(4), amount: 30000, currency: 'KRW', memo: '' }],
    depositHistory2: [],
    settings: { mode: 'accumulate', amount: 100, targetMode: 'ratio' },
    baselineDate: '', preBaselineVerified: false, holdingSnapshots: [{ date: D(16), kind: 'auto', items: [{ code: 'SCHD', name: 'SCHD', type: 'stock', quantity: 100, investAmountUsd: 2500, purchasePrice: 25, currentPrice: 27, evalAmount: 2700 }] }],
    manualPriceOverrides: {}, tradeLog: [],
    actualAfterTaxUsd: { SCHD: { '2026-11': 20.4 } }, actualAfterTaxKrw: { SCHD: { '2026-11': 27540 } }, dividendTaxAmounts: { SCHD: { '2026-11': 4860 } },
    dividendHistory: {}, dividendExDate: {}, dividendHistoryUpdatedAt: 500,
    memo: '달러 계좌', rowColor: 'blue',
  };
  const a3 = { id: 'A3', name: '직접입력', accountType: 'simple', startDate: '2025-01-01', portfolioStartDate: '2025-01-01', portfolio: [], principal: 500000, evalAmount: 520000, principalManual: true, history: [{ date: D(16), evalAmount: 520000, principal: 500000, isFixed: false }], depositHistory: [], depositHistory2: [], settings: {} };
  const a4 = { id: 'A4', name: '마통', accountType: 'matong', startDate: '2025-01-01', portfolioStartDate: '2025-01-01', portfolio: [], principal: 0, evalAmount: 0, withdrawableTotal: 30000000, currentWithdrawal: 1000000, withdrawalLimit: 30000000, agreedRate: '5.1', history: [], depositHistory: [], depositHistory2: [], settings: {} };
  return {
    portfolios: [a1, a2, a3, a4], activePortfolioId: 'A1',
    customLinks: [{ name: '금융', url: 'https://example.com/a' }], overseasLinks: [{ name: '해외', url: 'https://example.com/b' }],
    dividendLinks: Array.from({ length: 7 }, (_, i) => ({ initial: 'ABCDEFG'[i], url: i < 2 ? `https://example.com/d${i}` : '' })),
    dividendLinksSeen: null,
    compStocks: [{ id: 1, code: '069500', name: 'KODEX 200', active: true, loading: false, color: '#f00' }],
    adminAccessAllowed: true,
    chartPrefs: {
      showKospi: true, showSp500: false, showNasdaq: false, showTotalEval: true, showReturnRate: true,
      accountChartStates: { A1: { chartPeriod: '1y', compStocks: [], showKospi: true } },
      showMarketPanel: true, hideAmounts: false, showIndicatorsInChart: { us10y: true }, goldIndicators: { goldIntl: true }, goldIndicatorColors: { goldIntl: '#ffd700' }, indicatorScales: { us10y: 2 },
      sectionCollapsedMap: { A1: { summary: false } }, intSec: { dividend: true, history: true, donut: true }, intChartPeriod: '1y', intDateRange: { start: '', end: '' }, intAppliedRange: { start: '', end: '' },
      matongClosedIds: {}, rebalanceSortConfigMap: {},
      rebalExtraQtyMap: { A1: { s1: 2, s3: 7 } }, rebalMaxAddLinkMap: { A1: { s3: true } },
      intHiddenDivMonths: { expected: [], actual: [1] }, intHistPeriod: 'day', acctHistPeriod: 'day', fxCurrencies: ['USD', 'JPY', 'EUR'], fxSlotCount: 3,
      watchlistView: { period: '1y', sortDir: 'desc' }, watchlistSize: null,
      intDashCompStocks: [{ id: 1, code: '360750', name: 'TIGER 미국S&P500', active: true, color: '#0f0' }],
    },
    intHistory: [],
    calendarMemos: {
      [D(3)]: [{ id: 'm1', content: '달력 메모', createdAt: 1 }],
      [D(9)]: [{ kind: 'rebalTarget', portfolioId: 'A1', accountName: '연금계좌', rows: [{ code: '069500', ratio: 50 }], content: '목표', id: 'm2', createdAt: 2, updatedAt: 2 }],
    },
    watchlistGroups: [
      { id: '__recent__', auto: true, name: '최근 조회', stocks: [{ id: 'r1', code: '005930', market: 'kr', name: '삼성전자', addedAt: 1 }] },
      { id: 'g1', name: '관심', createdAt: 1, stocks: [{ id: 'w1', code: '069500', market: 'kr', name: 'KODEX 200', addedAt: 1 }] },
    ],
    flowMaps: [{ id: 'fm1', name: '흐름', nodes: [{ id: 'nd1' }], edges: [], createdAt: 1, updatedAt: 1 }],
    backtestScenarios: [{ id: 'bt1', name: '시나리오', assets: [{ code: '069500', w: 60 }], createdAt: 1, updatedAt: 1 }],
    ledgerBooks: [{ id: 'lb1', name: '가계부', items: [{ id: 'li1', name: '식비' }], categories: [], months: {}, createdAt: 1, updatedAt: 1 }],
    ledgerSnapshots: [{ id: 'ls1', savedAt: 1, label: '', auto: true, books: [] }],
    seenAdminNotifIds: ['n-1'],
    updatedAt: 100, portfolioUpdatedAt: 100, chartPrefsUpdatedAt: 100,
  };
}

// ═══════════ ① 지시서의 여섯 장면 ═══════════
console.log('\n[1] 지시서의 여섯 장면');

// 장면 1 — 휴대폰이 수량을 바꾸고 PC가 리밸런싱 추가 수량을 바꾼다 → 둘 다 남는다
{
  const b = makeState(), pc = clone(b), phone = clone(b);
  Object.assign(I(phone, 'A1', 's1'), { quantity: 25, investAmount: 27000, purchasePrice: 1080 });
  I(phone, 'A1', 'c1').depositAmount = 123000;
  A(phone, 'A1').tradeLog.push({ id: 'tl2', d: D(16), k: 'stock|c:069500', code: '069500', name: 'KODEX 200', side: 'buy', qty: 15, price: 1133, src: 'photo' });
  phone.portfolioUpdatedAt = 300;
  pc.chartPrefs.rebalExtraQtyMap.A1.s2 = 4;
  I(pc, 'A1', 's1').currentPrice = 1111;
  pc.portfolioUpdatedAt = 200;
  for (const [who, mine, theirs] of [['PC가 합침', pc, phone], ['휴대폰이 합침', phone, pc]]) {
    const r = run(b, mine, theirs), g = r.merged;
    T(`#S1 ${who} — 휴대폰 수량 25 · 투자금액 · 예수금이 남는다`, () => I(g, 'A1', 's1').quantity === 25 && I(g, 'A1', 's1').investAmount === 27000 && I(g, 'A1', 's1').purchasePrice === 1080 && I(g, 'A1', 'c1').depositAmount === 123000);
    T(`#S1 ${who} — PC 리밸런싱 추가 수량 4가 남는다(다른 행 2·7도 그대로)`, () => sameJson(g.chartPrefs.rebalExtraQtyMap.A1, { s1: 2, s2: 4, s3: 7 }));
    T(`#S1 ${who} — 매매 내역 줄이 남는다 · 충돌 0 · 자체 검사 통과`, () => ids(A(g, 'A1').tradeLog).join() === 'tl1,tl2' && r.conflicts.length === 0 && r.sc.ok);
    T(`#S1 ${who} — 시세 칸은 이 기기 값`, () => I(g, 'A1', 's1').currentPrice === I(mine, 'A1', 's1').currentPrice);
    T(`#S1 ${who} — 쓸 것 있음 · 화면에 넣을 것 있음`, () => r.needWrite === true && r.needApply === true);
  }
}

// 장면 2 — PC가 화면만 바꿨다 → 데이터는 그대로, 쓰지 않는다
{
  const b = makeState(), pc = clone(b), drive = clone(b);
  pc.activePortfolioId = 'A2';
  Object.assign(pc.chartPrefs, { sectionCollapsedMap: { A1: { summary: true } }, intSec: { dividend: false, history: true, donut: false }, hideAmounts: true, intChartPeriod: '3m', showKospi: false, accountChartStates: { A2: { chartPeriod: '3m' } }, watchlistView: { period: '1m' }, watchlistSize: { w: 400, h: 600 } });
  pc.compStocks = [{ id: 1, code: '005930', active: false, loading: true }];
  pc.watchlistGroups[0].stocks = [{ id: 'r9', code: '000660', market: 'kr', name: 'SK하이닉스', addedAt: 9 }];
  I(pc, 'A1', 's2').currentPrice = 2222; A(pc, 'A1').history[2].evalAmount = 1031000;
  pc.chartPrefsUpdatedAt = 999; pc.updatedAt = 999;
  const r = run(b, pc, drive);
  T('#S2 화면 전환만 — 쓸 것 없음 · 화면에 넣을 것 없음 · 충돌 0', () => r.needWrite === false && r.needApply === false && r.conflicts.length === 0 && r.sc.ok);
  T('#S2 데이터는 Drive 것과 같다 · 보기는 이 기기 것', () => sameData(r.merged, drive) && r.merged.activePortfolioId === 'A2' && r.merged.chartPrefs.hideAmounts === true && r.merged.chartPrefs.intChartPeriod === '3m');
  T('#S2 보기 칸까지 치면 Drive 것과 다르다고 알린다(viewDiffers)', () => r.viewDiffers === true);
  const drive2 = clone(b); I(drive2, 'A1', 's1').quantity = 12; I(drive2, 'A1', 's1').investAmount = 12500; drive2.chartPrefs.intChartPeriod = 'all'; drive2.activePortfolioId = 'A3'; drive2.portfolioUpdatedAt = 500;
  const r2 = run(b, pc, drive2);
  T('#S2b 그 사이 휴대폰이 수량을 바꿨다 — 수량은 받고, 보고 있던 화면은 그대로', () => I(r2.merged, 'A1', 's1').quantity === 12 && r2.merged.activePortfolioId === 'A2' && r2.merged.chartPrefs.intChartPeriod === '3m' && r2.needWrite === false && r2.needApply === true && r2.sc.ok);
}

// 장면 3 — 같은 칸을 두 기기가 다르게 고쳤다
{
  const b = makeState(), pc = clone(b), phone = clone(b);
  Object.assign(I(pc, 'A1', 's1'), { quantity: 30, investAmount: 33000 });
  Object.assign(I(phone, 'A1', 's1'), { quantity: 25, investAmount: 27000 });
  I(phone, 'A1', 's2').targetRatio = 35;
  A(pc, 'A1').memo = 'PC 메모'; A(phone, 'A1').memo = '휴대폰 메모';
  pc.portfolioUpdatedAt = 500; phone.portfolioUpdatedAt = 400;
  const r = run(b, pc, phone), g = r.merged;
  T('#S3 나중에 고친 기기(PC 500 > 400)가 이긴다 — 수량 30 · 메모 「PC 메모」', () => r.winner === 'mine' && I(g, 'A1', 's1').quantity === 30 && I(g, 'A1', 's1').investAmount === 33000 && A(g, 'A1').memo === 'PC 메모');
  T('#S3 충돌하지 않은 휴대폰 변경(다른 행 목표 비중)은 남는다 · 자체 검사 통과', () => I(g, 'A1', 's2').targetRatio === 35 && r.sc.ok);
  T('#S3 충돌 2건 — 밀린 값도 기록에 남는다', () => {
    const c = loud(r).find((x) => x.kind === 'bundle');
    return loud(r).length === 2 && c && c.picked === 'mine' && c.mine.quantity === 30 && c.theirs.quantity === 25 && c.base.quantity === 10 && sameJson(c.names, ['연금계좌', 'KODEX 200']);
  });
  T('#S3 알림 한 줄 — 계좌·종목·칸 이름 + 외 1칸', () => { const s = conflictSummary(r.conflicts); return s.startsWith('다른 기기와 같은 칸을 고쳐 나중 값으로 맞췄습니다 — ') && s.includes('연금계좌 KODEX 200 수량·투자금액') && s.endsWith('외 1칸'); });
  pc.portfolioUpdatedAt = 300;
  const r2 = run(b, pc, phone);
  T('#S3b 시각을 뒤집으면 휴대폰 값 25', () => r2.winner === 'theirs' && I(r2.merged, 'A1', 's1').quantity === 25 && A(r2.merged, 'A1').memo === '휴대폰 메모' && r2.sc.ok);
  pc.portfolioUpdatedAt = 400;
  T('#S3c 시각이 같으면 Drive 것', () => { const x = run(b, pc, phone); return x.winner === 'theirs' && I(x.merged, 'A1', 's1').quantity === 25; });
  const pc2 = clone(b), ph2 = clone(b);
  I(pc2, 'A1', 's1').purchasePrice = 999; I(ph2, 'A1', 's1').quantity = 11;
  pc2.portfolioUpdatedAt = 900;
  const r3 = run(b, pc2, ph2), x = I(r3.merged, 'A1', 's1');
  T('#S3d 매입단가(PC)와 수량(휴대폰) — 한 덩어리라 섞지 않는다(이긴 쪽 것 그대로)', () => x.purchasePrice === 999 && x.quantity === 10 && loud(r3).length === 1 && r3.sc.ok);
  const pc3 = clone(b), ph3 = clone(b);
  I(pc3, 'A1', 's1').targetRatio = 44; I(ph3, 'A1', 's1').quantity = 11; I(ph3, 'A1', 's1').investAmount = 11000;
  const r4 = run(b, pc3, ph3);
  T('#S3e 같은 행의 다른 칸(목표 비중 · 수량) — 둘 다, 충돌 0', () => I(r4.merged, 'A1', 's1').targetRatio === 44 && I(r4.merged, 'A1', 's1').quantity === 11 && r4.conflicts.length === 0 && r4.sc.ok);
  T('#S3f 충돌이 없으면 알림 글 없음', () => conflictSummary(r4.conflicts) === '' && conflictSummary([]) === '' && conflictSummary(undefined) === '');
}

// 장면 4 — 한쪽은 지우고 한쪽은 고쳤다
{
  const b = makeState(), pc = clone(b), phone = clone(b);
  A(pc, 'A1').portfolio = A(pc, 'A1').portfolio.filter((x) => x.id !== 's2');
  I(phone, 'A1', 's2').targetRatio = 77;
  const r = run(b, pc, phone);
  T('#S4 지운 행을 다른 기기가 고쳤다 — 고친 쪽이 남는다 + 알림', () => I(r.merged, 'A1', 's2').targetRatio === 77 && loud(r).length === 1 && loud(r)[0].kind === 'delete-edit' && conflictSummary(r.conflicts).includes('지운 줄을 남김') && r.sc.ok);
  const phone2 = clone(b); I(phone2, 'A1', 's2').currentPrice = 9999; I(phone2, 'A1', 's2').changeRate = -3;
  const r2 = run(b, pc, phone2);
  T('#S4b 다른 기기가 바꾼 것이 시세뿐이면 지운 쪽이 이긴다 — 충돌 0', () => !I(r2.merged, 'A1', 's2') && r2.conflicts.length === 0 && r2.sc.ok && r2.needWrite === true);
  const r3 = run(b, phone2, pc);
  T('#S4c 반대쪽에서 합쳐도 같다(지운 행은 사라진다)', () => !I(r3.merged, 'A1', 's2') && r3.needApply === true && r3.needWrite === false && r3.sc.ok);
  const pc4 = clone(b), ph4 = clone(b);
  A(pc4, 'A1').deletedAt = D(16); I(ph4, 'A1', 's1').quantity = 3; I(ph4, 'A1', 's1').investAmount = 3000;
  const r4 = run(b, pc4, ph4);
  T('#S4d 휴지통 표시(deletedAt)는 칸 하나 — 표시도 남고 다른 기기의 수량도 남는다', () => A(r4.merged, 'A1').deletedAt === D(16) && I(r4.merged, 'A1', 's1').quantity === 3 && r4.conflicts.length === 0 && r4.sc.ok);
  const pc5 = clone(b), ph5 = clone(b);
  pc5.portfolios = pc5.portfolios.filter((p) => p.id !== 'A4'); A(ph5, 'A4').currentWithdrawal = 2000000;
  const r5 = run(b, pc5, ph5);
  T('#S4e 완전히 지운 계좌를 다른 기기가 고쳤다 — 계좌가 남는다 + 알림', () => A(r5.merged, 'A4').currentWithdrawal === 2000000 && loud(r5).length === 1 && r5.sc.ok);
  const pc6 = clone(b), ph6 = clone(b);
  A(pc6, 'A1').depositHistory = A(pc6, 'A1').depositHistory.filter((x) => x.id !== 'dh2');
  A(ph6, 'A1').depositHistory.find((x) => x.id === 'dh1').memo = '고친 메모';
  const r6 = run(b, pc6, ph6);
  T('#S4f 입출금 — 한 줄 지우기와 다른 줄 고치기는 둘 다', () => ids(A(r6.merged, 'A1').depositHistory).join() === 'dh1' && A(r6.merged, 'A1').depositHistory[0].memo === '고친 메모' && r6.conflicts.length === 0 && r6.sc.ok);
}

// 장면 5 — 오프라인으로 오래 쓰다 돌아왔다
{
  const b = makeState(), pc = clone(b), phone = clone(b);
  const pa = A(pc, 'A1'), ha = A(phone, 'A1');
  pa.memo = '오프라인 메모'; I(pc, 'A1', 's2').targetRatio = 33;
  pa.depositHistory = [{ id: 'dh9', date: D(14), amount: 111, memo: '' }, ...pa.depositHistory];
  pa.investmentNotes.push({ id: 'n9', date: D(14), content: 'PC 노트' });
  pa.hiddenTaxMonths = [1, 5];
  pc.calendarMemos[D(20)] = [{ id: 'm9', content: 'PC 달력', createdAt: 9 }];
  pa.portfolio = pa.portfolio.filter((x) => x.id !== 's3');
  pc.portfolios.push({ id: 'A9', name: 'PC 새 계좌', accountType: 'pension', portfolio: [], history: [], depositHistory: [], depositHistory2: [], settings: {} });
  pa.settings.amount = 500000;
  A(pc, 'A2').depositHistory.push({ id: 'ud9', date: D(15), amount: 100, fxRate: 1400, memo: '' });
  pc.portfolioUpdatedAt = 150;
  Object.assign(I(phone, 'A1', 's1'), { quantity: 40, investAmount: 44000 });
  I(phone, 'A1', 'c1').depositAmount = 1000;
  ha.tradeLog.push({ id: 'tl8', d: D(15), k: 'stock|c:069500', side: 'buy', qty: 30, price: 1100, src: 'photo' });
  ha.actualDividend['069500']['2026-12'] = 1300; ha.dividendTaxAmounts['069500']['2026-12'] = 200;
  ha.depositHistory = [{ id: 'dh8', date: D(13), amount: 222, memo: '' }, ...ha.depositHistory];
  ha.hiddenTaxMonths = [0, 1, 7];
  ha.history = ha.history.map((h) => (h.date === D(16) ? { ...h, isFixed: true, evalAmount: 1055000 } : h)).concat([{ date: D(17), evalAmount: 1060000, principal: 1000000, isFixed: false }]);
  ha.holdingSnapshots.push({ date: D(17), kind: 'auto', items: [{ code: '069500', name: 'KODEX 200', type: 'stock', quantity: 40, investAmount: 44000, currentPrice: 1100, evalAmount: 44000 }] });
  phone.calendarMemos[D(20)] = [{ id: 'm8', content: '휴대폰 달력', createdAt: 8 }];
  phone.flowMaps[0] = { ...phone.flowMaps[0], name: '고친 흐름', updatedAt: 5 };
  phone.portfolios.push({ id: 'A8', name: '휴대폰 새 계좌', accountType: 'pension', portfolio: [], history: [], depositHistory: [], depositHistory2: [], settings: {} });
  ha.taxBaseHistory['069500'].events.push({ id: 'e8', date: D(15), prevQty: 10, change: 30, taxBasePrice: 0, purchasePrice: 1100 });
  A(phone, 'A2').actualAfterTaxUsd.SCHD['2026-12'] = 21;
  phone.portfolioUpdatedAt = 900;
  const r = run(b, pc, phone), g = r.merged, ga = A(g, 'A1');
  T('#S5 PC가 오프라인에서 고친 것이 전부 남는다', () => ga.memo === '오프라인 메모' && I(g, 'A1', 's2').targetRatio === 33 && ids(ga.depositHistory).includes('dh9') && ids(ga.investmentNotes).includes('n9') && !I(g, 'A1', 's3') && !!A(g, 'A9') && ga.settings.amount === 500000 && ids(A(g, 'A2').depositHistory).includes('ud9'));
  T('#S5 그 사이 휴대폰이 고친 것도 전부 남는다', () => I(g, 'A1', 's1').quantity === 40 && I(g, 'A1', 'c1').depositAmount === 1000 && ids(ga.tradeLog).includes('tl8') && ga.actualDividend['069500']['2026-12'] === 1300 && ga.dividendTaxAmounts['069500']['2026-12'] === 200 && ids(ga.depositHistory).includes('dh8') && ga.history.find((h) => h.date === D(16)).isFixed === true && ga.history.some((h) => h.date === D(17)) && ga.holdingSnapshots.some((s) => s.date === D(17)) && g.flowMaps[0].name === '고친 흐름' && !!A(g, 'A8') && ids(ga.taxBaseHistory['069500'].events).includes('e8') && A(g, 'A2').actualAfterTaxUsd.SCHD['2026-12'] === 21);
  T('#S5 모음 — PC가 0을 빼고 5를 더함 · 휴대폰이 7을 더함 → 1·5·7', () => sameJson([...ga.hiddenTaxMonths].sort(), [1, 5, 7]));
  T('#S5 같은 날짜의 달력 메모 — 두 기기 것이 둘 다', () => sameJson(ids(g.calendarMemos[D(20)]).sort(), ['m8', 'm9']));
  T('#S5 충돌 0 · 자체 검사 통과 · 원래 있던 줄은 그대로', () => r.conflicts.length === 0 && r.sc.ok && ids(ga.depositHistory).filter((x) => x === 'dh1' || x === 'dh2').join() === 'dh2,dh1' && ga.history.length === 4);
  // 계보 — 겹쳐서 덮인 저장을 알아본다(§3.5)
  let sync = null;
  sync = nextSync(sync, 'r1', 'pc', 1);
  const afterPc = nextSync(sync, 'r2', 'pc', 2);
  const afterPhone = nextSync(sync, 'r3', 'phone', 3);
  T('#S5b 계보 — 내 저장 번호가 Drive 계보에 없으면 덮인 것', () => inLineage(afterPhone, 'r2') === false && inLineage(afterPc, 'r2') === true && inLineage(afterPhone, 'r1') === true && inLineage(null, 'r2') === null);
}

// 장면 6 — 계좌 추가·삭제·순서
{
  const b = makeState(), pc = clone(b), phone = clone(b);
  const blank = (id, name) => ({ id, name, accountType: 'pension', portfolio: [], history: [], depositHistory: [], depositHistory2: [], settings: {} });
  pc.portfolios.push(blank('A9', 'PC 계좌')); phone.portfolios.push(blank('A8', '휴대폰 계좌'));
  const r = run(b, pc, phone);
  T('#S6 두 기기가 계좌를 하나씩 더했다 — 둘 다 남고 원래 순서 그대로', () => sameJson(ids(r.merged.portfolios).slice(0, 4), ['A1', 'A2', 'A3', 'A4']) && sameJson(ids(r.merged.portfolios).slice(4).sort(), ['A8', 'A9']) && r.conflicts.length === 0 && r.sc.ok);
  const pc2 = clone(b), ph2 = clone(b);
  ph2.portfolios = ph2.portfolios.filter((p) => p.id !== 'A3'); I(pc2, 'A1', 's1').currentPrice = 5;
  const r2 = run(b, pc2, ph2);
  T('#S6b 휴대폰이 완전히 지운 계좌(PC는 안 고침) — 사라진다 · 충돌 0', () => !A(r2.merged, 'A3') && r2.conflicts.length === 0 && r2.needApply === true && r2.needWrite === false && r2.sc.ok);
  const pc3 = clone(b), ph3 = clone(b);
  pc3.portfolios = [pc3.portfolios[1], pc3.portfolios[0], pc3.portfolios[3], pc3.portfolios[2]];
  ph3.portfolios.push(blank('A8', '휴대폰 계좌')); A(ph3, 'A2').memo = 'x';
  const r3 = run(b, pc3, ph3);
  T('#S6c PC만 순서를 바꿨다 — PC 순서 + 휴대폰의 새 계좌 · 메모', () => sameJson(ids(r3.merged.portfolios).filter((x) => x !== 'A8'), ['A2', 'A1', 'A4', 'A3']) && !!A(r3.merged, 'A8') && A(r3.merged, 'A2').memo === 'x' && r3.sc.ok);
  const pc4 = clone(b), ph4 = clone(b);
  pc4.portfolios = [pc4.portfolios[1], pc4.portfolios[0], pc4.portfolios[2], pc4.portfolios[3]];
  ph4.portfolios = [ph4.portfolios[3], ph4.portfolios[0], ph4.portfolios[1], ph4.portfolios[2]];
  pc4.portfolioUpdatedAt = 9;
  const r4 = run(b, pc4, ph4);
  T('#S6d 둘 다 순서를 바꿨다 — 나중 것(Drive) 순서 · 조용히', () => sameJson(ids(r4.merged.portfolios), ['A4', 'A1', 'A2', 'A3']) && loud(r4).length === 0 && r4.conflicts.length === 1 && r4.conflicts[0].kind === 'order' && r4.sc.ok);
  const pc5 = clone(b), ph5 = clone(b);
  A(pc5, 'A1').portfolio.splice(1, 0, { id: 'p1', type: 'stock', code: '111', name: 'PC 종목', quantity: 1, investAmount: 1 });
  A(ph5, 'A1').portfolio.push({ id: 'h1', type: 'stock', code: '222', name: '휴대폰 종목', quantity: 2, investAmount: 2, currentPrice: 77 });
  const r5 = run(b, pc5, ph5), order = ids(A(r5.merged, 'A1').portfolio);
  T('#S6e 보유 행 — 새 줄은 원래 이웃 뒤에(PC 종목은 s1 뒤) · 휴대폰 새 줄의 시세는 휴대폰 것', () => order.indexOf('p1') === order.indexOf('s1') + 1 && order.includes('h1') && I(r5.merged, 'A1', 'h1').currentPrice === 77 && order.length === 8 && r5.sc.ok);
}

// ═══════════ ② 필드 표의 줄마다 ═══════════
console.log('\n[2] 필드 표의 줄마다');

// 같음·한쪽만
{
  const b = makeState(), m = clone(b);
  const r0 = mergeState(b, m, m);
  T('#F1 두 쪽이 같으면 내 것 그대로(같은 묶음) · 쓸 것·넣을 것 없음', () => r0.merged === m && !r0.needWrite && !r0.needApply && !r0.viewDiffers && r0.conflicts.length === 0);
  const t = clone(b); I(t, 'A2', 'u1').quantity = 101; I(t, 'A2', 'u1').investAmountUsd = 2530;
  const r1 = run(b, m, t);
  T('#F2 Drive 쪽만 고쳤다 — 그 값 · 쓸 것 없음 · 넣을 것 있음', () => I(r1.merged, 'A2', 'u1').investAmountUsd === 2530 && !r1.needWrite && r1.needApply && r1.sc.ok);
  const r2 = run(b, t, m);
  T('#F3 이 기기만 고쳤다 — 내 것 그대로(같은 묶음) · 쓸 것 있음 · 넣을 것 없음', () => r2.merged === t && r2.needWrite && !r2.needApply && r2.sc.ok);
  const before = [canonText(b), canonText(m), canonText(t)];
  const mm = clone(m); A(mm, 'A1').memo = 'z'; run(b, mm, t);
  T('#F4 넘긴 세 묶음을 고치지 않는다', () => canonText(b) === before[0] && canonText(m) === before[1] && canonText(t) === before[2]);
}

// 보유 행
{
  const b = makeState(), m = clone(b), t = clone(b);
  for (const f of ITEM_AUTO_FIELDS) { I(m, 'A1', 'f1')[f] = `m-${f}`; I(t, 'A1', 'f1')[f] = `t-${f}`; }
  const r = run(b, m, t);
  T('#F5 시세가 쓰는 칸 6개 — 이 기기 것 · 충돌 0 · 데이터는 같다', () => ITEM_AUTO_FIELDS.every((f) => I(r.merged, 'A1', 'f1')[f] === `m-${f}`) && r.conflicts.length === 0 && !r.needWrite && !r.needApply && sameData(m, t) && r.sc.ok);
  const m2 = clone(b), t2 = clone(b);
  I(m2, 'A1', 'v1').deposits.push({ id: 'd3', date: '2026-03-01', amount: 100000 });
  I(t2, 'A1', 'v1').deposits = I(t2, 'A1', 'v1').deposits.filter((d) => d.id !== 'd1'); I(t2, 'A1', 'v1').annualRate = 3.7;
  const r2 = run(b, m2, t2);
  T('#F6 예적금 납입 줄 — 한쪽 추가 · 한쪽 삭제 · 이율', () => ids(I(r2.merged, 'A1', 'v1').deposits).join() === 'd2,d3' && I(r2.merged, 'A1', 'v1').annualRate === 3.7 && r2.conflicts.length === 0 && r2.sc.ok);
  const b5 = makeState(); I(b5, 'A1', 'v1').deposits = [{ date: '2026-01-01', amount: 100000 }, { date: '2026-01-01', amount: 100000 }];
  const m5 = clone(b5), t5 = clone(b5);
  I(m5, 'A1', 'v1').deposits.push({ date: '2026-02-01', amount: 100000 }); I(t5, 'A1', 'v1').deposits.push({ date: '2026-03-01', amount: 50000 });
  const r5 = run(b5, m5, t5);
  T('#F6b id 없는 납입 줄(똑같은 줄 두 개 포함) — 통째로 덮지 않고 두 기기의 새 줄을 둘 다', () => I(r5.merged, 'A1', 'v1').deposits.length === 4 && r5.fallbacks.length === 0 && r5.conflicts.length === 0 && r5.sc.ok);
  const m3 = clone(b), t3 = clone(b);
  I(m3, 'A2', 'uc').depositAmount = 500; I(t3, 'A2', 'uc').depositAmountKrw = 99000; I(m3, 'A1', 's1').userCategory = '성장'; I(t3, 'A1', 's1').syncNote = '사진 메모'; I(t3, 'A1', 's1').name = 'KODEX 200(새 이름)';
  const r3 = run(b, m3, t3);
  T('#F7 달러 예수금 · 원화 예수금 · 사용자 구분 · 사진 메모 · 이름 — 서로 다른 칸은 전부', () => I(r3.merged, 'A2', 'uc').depositAmount === 500 && I(r3.merged, 'A2', 'uc').depositAmountKrw === 99000 && I(r3.merged, 'A1', 's1').userCategory === '성장' && I(r3.merged, 'A1', 's1').syncNote === '사진 메모' && I(r3.merged, 'A1', 's1').name.endsWith('(새 이름)') && r3.conflicts.length === 0 && r3.sc.ok);
  const b4 = makeState(); delete I(b4, 'A1', 's2').id; delete I(b4, 'A1', 's3').id;
  const m4 = clone(b4), t4 = clone(b4);
  A(m4, 'A1').portfolio[1].currentPrice = 1; A(m4, 'A1').portfolio[1].targetRatio = 21; A(t4, 'A1').portfolio[2].quantity = 99; A(t4, 'A1').portfolio[2].investAmount = 99000;
  const r4 = run(b4, m4, t4);
  T('#F8 id 없는 옛 보유 행 — 종류·코드·이름으로 줄을 맞춘다(통째로 덮지 않음)', () => A(r4.merged, 'A1').portfolio[1].targetRatio === 21 && A(r4.merged, 'A1').portfolio[2].quantity === 99 && r4.fallbacks.length === 0 && r4.conflicts.length === 0 && r4.sc.ok);
}

// 추이
{
  const b = makeState();
  const hist = (s) => A(s, 'A1').history;
  const row = (s, d) => hist(s).find((h) => h.date === d);
  let m = clone(b), t = clone(b);
  row(m, D(16)).evalAmount = 1021000; row(t, D(16)).evalAmount = 1030000;
  let r = run(b, m, t);
  T('#H1 확정 안 된 오늘 줄 — 값이 달라도 충돌 0 · 이 기기 값 · 쓸 것·넣을 것 없음', () => row(r.merged, D(16)).evalAmount === 1021000 && r.conflicts.length === 0 && !r.needWrite && !r.needApply && r.sc.ok);
  t = clone(b); Object.assign(row(t, D(16)), { isFixed: true, evalAmount: 1025000 });
  r = run(b, m, t);
  T('#H2 한쪽이 확정했다 — 확정된 줄을 받는다', () => row(r.merged, D(16)).isFixed === true && row(r.merged, D(16)).evalAmount === 1025000 && r.needApply && !r.needWrite && r.conflicts.length === 0 && r.sc.ok);
  m = clone(b); t = clone(b); row(m, D(11)).evalAmount = 1; row(t, D(11)).evalAmount = 2; m.portfolioUpdatedAt = 900;
  r = run(b, m, t);
  T('#H3 확정 줄을 둘 다 고쳤다 — 나중 것 · 조용히', () => row(r.merged, D(11)).evalAmount === 1 && loud(r).length === 0 && r.conflicts.length === 1 && conflictSummary(r.conflicts) === '' && r.sc.ok);
  m = clone(b); t = clone(b); row(m, D(11)).isFixed = false;
  r = run(b, m, t);
  T('#H4 확정을 푼 것도 변경이다 — 푼 쪽 값', () => row(r.merged, D(11)).isFixed === false && r.needWrite && r.sc.ok);
  m = clone(b); t = clone(b); Object.assign(row(m, D(16)), { isFixed: true, evalAmount: 1040000 }); row(t, D(16)).autoConfirmDeclined = true; t.portfolioUpdatedAt = 900;
  r = run(b, m, t);
  T('#H5 한쪽은 확정 · 한쪽은 자동확정 거부 — 확정된 줄이 이긴다(시각이 늦지 않아도)', () => row(r.merged, D(16)).isFixed === true && loud(r).length === 0 && r.sc.ok);
  m = clone(b); t = clone(b); hist(m).push({ date: D(17), evalAmount: 5, principal: 1, isFixed: false }); hist(t).push({ date: D(17), evalAmount: 6, principal: 1, isFixed: false }); hist(t).push({ date: D(18), evalAmount: 7, principal: 1, isFixed: true });
  r = run(b, m, t);
  T('#H6 새 날짜 줄 — 같은 날은 한 줄(이 기기 값) · 다른 날은 더한다', () => hist(r.merged).filter((h) => h.date === D(17)).length === 1 && row(r.merged, D(17)).evalAmount === 5 && !!row(r.merged, D(18)) && r.conflicts.length === 0 && r.sc.ok);
  m = clone(b); t = clone(b); A(t, 'A1').history = [...hist(t)].reverse();
  r = run(b, m, t);
  T('#H7 줄 순서만 다르다 — 데이터는 같다(쓸 것·넣을 것 없음)', () => sameData(m, t) && !r.needWrite && !r.needApply && r.sc.ok);
  m = clone(b); t = clone(b); A(m, 'A1').history = hist(m).filter((h) => h.date !== D(16)); row(t, D(16)).evalAmount = 123;
  r = run(b, m, t);
  T('#H8 지운 줄을 다른 기기가 시세로만 바꿨다 — 지운 쪽', () => !row(r.merged, D(16)) && r.conflicts.length === 0 && r.sc.ok);
  const bd = makeState(); A(bd, 'A1').history.push({ date: D(10), evalAmount: 7, principal: 1, isFixed: true });
  m = clone(bd); t = clone(bd); A(m, 'A1').history = hist(m).slice(0, 3); row(t, D(11)).evalAmount = 88;
  r = run(bd, m, t);
  T('#H9 같은 날짜가 두 줄인 옛 기록 — 통째로 덮지 않는다(둘째 줄 지우기 + 다른 줄 고치기)', () => hist(r.merged).filter((h) => h.date === D(10)).length === 1 && row(r.merged, D(11)).evalAmount === 88 && r.fallbacks.length === 0 && r.sc.ok);
}

// 입출금 · 매매 내역 · 메모
{
  const b = makeState();
  let m = clone(b), t = clone(b);
  A(m, 'A1').depositHistory.unshift({ id: 'dM', date: D(15), amount: 1, memo: '' }); A(t, 'A1').depositHistory.unshift({ id: 'dT', date: D(15), amount: 2, memo: '' });
  A(m, 'A1').principal = 1000001; A(t, 'A1').principal = 1000002; t.portfolioUpdatedAt = 900;
  let r = run(b, m, t);
  T('#D1 두 기기가 입금을 한 줄씩 — 둘 다 맨 위 · 원래 줄 순서 그대로', () => { const x = ids(A(r.merged, 'A1').depositHistory); return x.length === 4 && x.slice(2).join() === 'dh2,dh1' && x.slice(0, 2).sort().join() === 'dM,dT' && r.sc.ok; });
  T('#D1b 그때 원금은 한쪽 값(나중 것) — 알림에 「원금」이 뜬다', () => A(r.merged, 'A1').principal === 1000002 && conflictSummary(r.conflicts).includes('연금계좌 원금'));
  const bl = makeState(); A(bl, 'A1').depositHistory = [{ date: D(1), amount: 5 }, { date: D(1), amount: 5 }, { date: D(2), amount: 6 }];
  m = clone(bl); t = clone(bl); A(m, 'A1').depositHistory.unshift({ id: 'dN', date: D(3), amount: 7 }); A(t, 'A1').depositHistory.splice(1, 1);
  r = run(bl, m, t);
  T('#D2 id 없는 옛 줄(똑같은 줄 두 개 포함) — 한쪽이 하나 지우고 한쪽이 새 줄', () => { const x = A(r.merged, 'A1').depositHistory; return x.length === 3 && x.filter((d) => d.amount === 5).length === 1 && x.some((d) => d.id === 'dN') && r.fallbacks.length === 0 && r.sc.ok; });
  m = clone(b); t = clone(b); A(m, 'A1').depositHistory.find((d) => d.id === 'dh1').amount = 9; A(t, 'A1').depositHistory = A(t, 'A1').depositHistory.filter((d) => d.id !== 'dh1');
  r = run(b, m, t);
  T('#D3 고친 줄을 다른 기기가 지웠다 — 고친 줄이 남는다 + 알림', () => A(r.merged, 'A1').depositHistory.find((d) => d.id === 'dh1').amount === 9 && loud(r).length === 1 && conflictSummary(r.conflicts).includes('입출금') && r.sc.ok);
  m = clone(b); t = clone(b);
  A(m, 'A1').tradeLog.push({ id: 'tA', d: D(16), side: 'sell', qty: 1, price: 1 }); A(t, 'A1').tradeLog.push({ id: 'tB', d: D(16), side: 'buy', qty: 2, price: 2 }); A(t, 'A2').tradeLog = [{ id: 'tC', d: D(16), side: 'buy', qty: 3, price: 3 }];
  A(m, 'A1').investmentNotes[0].content = '고친 메모'; A(t, 'A1').investmentNotes.push({ id: 'n2', date: D(4), content: '새 메모' });
  r = run(b, m, t);
  T('#D4 매매 내역 — 두 기기의 새 줄 전부 · 투자 메모 고치기 + 더하기', () => sameJson(ids(A(r.merged, 'A1').tradeLog).sort(), ['tA', 'tB', 'tl1']) && ids(A(r.merged, 'A2').tradeLog).join() === 'tC' && A(r.merged, 'A1').investmentNotes[0].content === '고친 메모' && ids(A(r.merged, 'A1').investmentNotes).join() === 'n1,n2' && r.conflicts.length === 0 && r.sc.ok);
}

// 보유 기록
{
  const b = makeState();
  const snap = (s, d) => A(s, 'A1').holdingSnapshots.find((x) => x.date === d);
  const mk = (px) => ({ date: D(17), kind: 'auto', items: [{ code: '069500', name: 'KODEX 200', type: 'stock', quantity: 12, investAmount: 12000, purchasePrice: 1000, currentPrice: px, evalAmount: 12 * px }] });
  let m = clone(b), t = clone(b);
  A(m, 'A1').holdingSnapshots.push(mk(1100)); A(t, 'A1').holdingSnapshots.push(mk(1105));
  let r = run(b, m, t);
  T('#N1 두 기기가 같은 날 같은 구성의 기록을 만들었다(시세만 다름) — 데이터는 같다 · 쓸 것·넣을 것 없음', () => sameData(m, t) && !r.needWrite && !r.needApply && loud(r).length === 0 && A(r.merged, 'A1').holdingSnapshots.filter((x) => x.date === D(17)).length === 1 && r.sc.ok);
  m = clone(b); t = clone(b);
  Object.assign(snap(m, D(10)), { kind: 'manual' }); snap(m, D(10)).items[0].quantity = 9; snap(m, D(10)).items[0].investAmount = 9000;
  snap(t, D(16)).trades.push({ k: 'stock|c:069500', side: 'sell', qty: 1, price: 1200, src: 'hand' }); snap(t, D(10)).items[1].depositAmount = 400000;
  r = run(b, m, t);
  T('#N2 지난 날짜 기록 — 한쪽은 종목 수량 · 한쪽은 예수금과 다른 날 매매', () => snap(r.merged, D(10)).items[0].quantity === 9 && snap(r.merged, D(10)).kind === 'manual' && snap(r.merged, D(10)).items[1].depositAmount === 400000 && snap(r.merged, D(16)).trades.length === 2 && r.conflicts.length === 0 && r.sc.ok);
  m = clone(b); t = clone(b);
  const same = { k: 'stock|c:360750', side: 'buy', qty: 5, price: 20000, src: 'photo' };
  snap(m, D(16)).trades.push(clone(same)); snap(t, D(16)).trades.push(clone(same)); snap(t, D(16)).trades.push({ k: 'stock|c:411060', side: 'buy', qty: 1, price: 1, src: 'hand' });
  r = run(b, m, t);
  T('#N3 같은 매매를 두 기기가 넣었다 — 한 번만 · 다른 매매는 더한다', () => snap(r.merged, D(16)).trades.length === 3 && r.sc.ok);
  m = clone(b); t = clone(b);
  snap(m, D(16)).trades.push({ k: 'stock|c:360750', side: 'buy', qty: 5, price: 20000, src: 'hand' }); snap(t, D(16)).trades.push({ k: 'stock|c:411060', side: 'sell', qty: 1, price: 9, src: 'hand' });
  r = run(b, m, t);
  T('#N4 같은 날 기록에 두 기기가 서로 다른 매매를 — 둘 다', () => snap(r.merged, D(16)).trades.length === 3 && r.conflicts.length === 0 && r.sc.ok);
}

// 과표 · 분배금
{
  const b = makeState();
  const rec = (s) => A(s, 'A1').taxBaseHistory['069500'];
  let m = clone(b), t = clone(b);
  rec(m).events.push({ id: 'e2', date: D(5), change: 1 }); rec(m).exTaxBase['2026-12'] = 9200;
  rec(t).events.push({ id: 'e3', date: D(6), change: -1 }); rec(t).avgTaxBase['2026-12'] = 9050; rec(t).avgTaxBaseAdj['2026-11'] = { value: 9001, kind: 'tax', at: 5 };
  A(t, 'A1').taxBaseHistory['360750'] = { events: [{ id: 'e9', date: D(7), change: 3 }], exTaxBase: {}, avgTaxBase: {}, avgTaxBaseAdj: {} };
  let r = run(b, m, t);
  T('#X1 과표 — 두 기기의 매매 줄 · 달 칸 · 새 종목이 전부', () => sameJson(ids(rec(r.merged).events), ['e1', 'e3', 'e2']) || sameJson(ids(rec(r.merged).events).sort(), ['e1', 'e2', 'e3']));
  T('#X1b 과표 — 달 칸과 새 종목 · 충돌 0', () => rec(r.merged).exTaxBase['2026-12'] === 9200 && rec(r.merged).avgTaxBase['2026-12'] === 9050 && rec(r.merged).avgTaxBaseAdj['2026-11'].value === 9001 && !!A(r.merged, 'A1').taxBaseHistory['360750'] && r.conflicts.length === 0 && r.sc.ok);
  m = clone(b); t = clone(b); rec(m).exTaxBase['2026-12'] = 9200; rec(t).exTaxBase['2026-10'] = 8800; rec(m).avgTaxBase['2026-10'] = 1; rec(t).avgTaxBase['2026-12'] = 2;
  r = run(b, m, t);
  T('#X1c 과표 — 같은 표의 다른 달 칸을 한 기기씩', () => rec(r.merged).exTaxBase['2026-12'] === 9200 && rec(r.merged).exTaxBase['2026-10'] === 8800 && rec(r.merged).avgTaxBase['2026-10'] === 1 && rec(r.merged).avgTaxBase['2026-12'] === 2 && r.conflicts.length === 0 && r.sc.ok);
  m = clone(b); t = clone(b); rec(m).exTaxBase['2026-11'] = 1; rec(t).exTaxBase['2026-11'] = 2;
  r = run(b, m, t);
  T('#X2 같은 달 칸을 다르게 — 나중 것 + 알림(과표)', () => rec(r.merged).exTaxBase['2026-11'] === 2 && loud(r).length === 1 && conflictSummary(r.conflicts).includes('과표') && r.sc.ok);
  m = clone(b); t = clone(b);
  Object.assign(A(m, 'A1'), { dividendHistory: { '069500': { '2026-11': 120, '2026-12': 130 } }, dividendExDate: { '069500': { '2026-11': '2026-11-27', '2026-12': '2026-12-29' } }, dividendHistoryUpdatedAt: 2000 });
  Object.assign(A(t, 'A1'), { dividendHistory: { '069500': { '2026-11': 120, '2026-12': 131 } }, dividendExDate: { '069500': { '2026-11': '2026-11-27', '2026-12': '2026-12-30' } }, dividendHistoryUpdatedAt: 3000 });
  m.portfolioUpdatedAt = 99999;
  r = run(b, m, t);
  T('#X3 받아 온 공시 — 받은 시각이 늦은 쪽을 묶음째(값과 배당락일이 섞이지 않는다) · 조용히', () => A(r.merged, 'A1').dividendHistory['069500']['2026-12'] === 131 && A(r.merged, 'A1').dividendExDate['069500']['2026-12'] === '2026-12-30' && A(r.merged, 'A1').dividendHistoryUpdatedAt === 3000 && loud(r).length === 0 && r.sc.ok);
  m = clone(b); t = clone(b);
  A(m, 'A1').actualDividend['069500']['2026-12'] = 1; delete A(m, 'A1').dividendTaxAmounts['069500']['2026-11'];
  A(t, 'A1').actualDividend['360750'] = { '2026-12': 2 }; A(t, 'A1').actualDividendQty['069500']['2026-12'] = 11; A(t, 'A1').dividendTaxRate = 22;
  A(m, 'A1').extraDividendRows[0].monthData['2026-11'] = { afterTaxUsd: 2 }; A(t, 'A1').extraDividendRows[0].monthData['2026-12'] = { afterTaxUsd: 3 };
  r = run(b, m, t);
  T('#X4 분배금 입금·수량·세금 — 달 칸마다 · 지운 칸은 지워진다 · 추가 줄의 달도 둘 다', () => { const a = A(r.merged, 'A1'); return a.actualDividend['069500']['2026-12'] === 1 && a.actualDividend['360750']['2026-12'] === 2 && a.actualDividendQty['069500']['2026-12'] === 11 && !('2026-11' in a.dividendTaxAmounts['069500']) && a.dividendTaxRate === 22 && Object.keys(a.extraDividendRows[0].monthData).length === 3 && r.conflicts.length === 0 && r.sc.ok; });
}

// 계좌의 나머지 칸
{
  const b = makeState();
  let m = clone(b), t = clone(b);
  A(m, 'A1').hiddenColumnsPortfolio = ['category', 'code']; A(t, 'A1').hiddenColumnsPortfolio = [];
  A(m, 'A1').markedPortfolioRows.s2 = 'red'; A(t, 'A1').markedPortfolioRows = {}; A(t, 'A1').markedRebalRows = { s1: 'blue' };
  A(m, 'A1').manualPriceOverrides['069500'][D(11)] = 1095; A(t, 'A1').manualPriceOverrides['360750'] = { [D(10)]: 20000 };
  A(m, 'A1').settings.amount = 7; A(t, 'A1').settings.targetMode = 'amount'; A(m, 'A1').categoryViewTable = 'user'; A(t, 'A1').rowColor = 'red';
  A(m, 'A3').evalAmount = 530000; A(t, 'A3').principal = 510000; A(t, 'A4').agreedRate = '4.9';
  let r = run(b, m, t), a = A(r.merged, 'A1');
  T('#A1 숨긴 열(모음) — 한쪽이 더하고 한쪽이 뺌', () => sameJson(a.hiddenColumnsPortfolio, ['code']));
  T('#A2 색 표시 · 수동 종가 · 리밸런싱 설정 · 보기 전환 · 색 — 칸마다', () => sameJson(a.markedPortfolioRows, { s2: 'red' }) && a.markedRebalRows.s1 === 'blue' && a.manualPriceOverrides['069500'][D(11)] === 1095 && a.manualPriceOverrides['360750'][D(10)] === 20000 && a.settings.amount === 7 && a.settings.targetMode === 'amount' && a.categoryViewTable === 'user' && a.rowColor === 'red');
  T('#A3 직접입력 평가액 · 원금 · 마통 약정 이율 — 충돌 0 · 자체 검사 통과', () => A(r.merged, 'A3').evalAmount === 530000 && A(r.merged, 'A3').principal === 510000 && A(r.merged, 'A4').agreedRate === '4.9' && r.conflicts.length === 0 && r.sc.ok);
}

// 리밸런싱 추가 수량 + 연동
{
  const b = makeState();
  const Q = (s) => s.chartPrefs.rebalExtraQtyMap, L = (s) => s.chartPrefs.rebalMaxAddLinkMap;
  let m = clone(b), t = clone(b);
  Q(m).A1.s3 = 8; Q(t).A1.s3 = 9;
  let r = run(b, m, t);
  T('#R1 연동 행의 수량은 기기마다 스스로 바뀐다 — 충돌 0 · 이 기기 값 · 쓸 것·넣을 것 없음', () => Q(r.merged).A1.s3 === 8 && r.conflicts.length === 0 && sameData(m, t) && !r.needWrite && !r.needApply && r.sc.ok);
  m = clone(b); t = clone(b); Q(m).A1.s1 = 5; Q(t).A1.s2 = 6; Q(t).A2 = { u1: 3 };
  r = run(b, m, t);
  T('#R2 서로 다른 행의 추가 수량 — 둘 다(다른 계좌 것도)', () => sameJson(Q(r.merged), { A1: { s1: 5, s2: 6, s3: 7 }, A2: { u1: 3 } }) && r.conflicts.length === 0 && r.needWrite && r.needApply && r.sc.ok);
  m = clone(b); t = clone(b); Q(m).A1.s1 = 5; Q(t).A1.s1 = 9; m.portfolioUpdatedAt = 900;
  r = run(b, m, t);
  T('#R3 같은 행을 다르게 — 나중 것 + 알림(계좌·종목 이름)', () => Q(r.merged).A1.s1 === 5 && loud(r).length === 1 && conflictSummary(r.conflicts).includes('연금계좌 KODEX 200 리밸런싱 추가 수량') && r.sc.ok);
  m = clone(b); t = clone(b); m.chartPrefs.rebalExtraQtyMap = {}; m.chartPrefs.rebalMaxAddLinkMap = {}; Q(t).A1.s3 = 31;
  r = run(b, m, t);
  T('#R4 PC가 다 지웠고 휴대폰은 연동 수량만 스스로 바뀌었다 — 지운 채로(되살아나지 않는다)', () => sameData(r.merged, m) && !(Q(r.merged).A1 || {}).s1 && (L(r.merged).A1 || {}).s3 !== true && r.conflicts.length === 0 && r.sc.ok);
  m = clone(b); t = clone(b); L(t).A1.s1 = true; Q(t).A1.s1 = 11;
  r = run(b, m, t);
  T('#R5 휴대폰이 행을 연동으로 바꿨다 — 연동 표시와 그 수량', () => L(r.merged).A1.s1 === true && Q(r.merged).A1.s1 === 11 && r.conflicts.length === 0 && r.sc.ok);
  m = clone(b); t = clone(b); delete L(m).A1.s3; Q(m).A1.s3 = 4; Q(t).A1.s3 = 40;
  r = run(b, m, t);
  T('#R6 PC가 연동을 풀고 직접 4를 넣었다(휴대폰은 연동 수량만 변함) — 4 · 연동 아님', () => Q(r.merged).A1.s3 === 4 && L(r.merged).A1.s3 !== true && r.conflicts.length === 0 && r.sc.ok);
  m = clone(b); t = clone(b); Q(m).A1.s1 = 0;
  T('#R7 수량 0은 없는 것과 같다', () => { const x = clone(b); delete Q(x).A1.s1; return sameData(m, x) && !sameData(m, b); });
  m = clone(b); t = clone(b); delete Q(t).A1.s1;
  r = run(b, m, t);
  T('#R8 휴대폰이 추가 수량을 지웠다 — 지워진다', () => !('s1' in Q(r.merged).A1) && r.needApply && r.sc.ok);
}

// chartPrefs 의 나머지 · 맨 위
{
  const b = makeState();
  let m = clone(b), t = clone(b);
  m.chartPrefs.indicatorScales.us10y = 5; t.chartPrefs.indicatorScales.us2y = 3; t.chartPrefs.matongClosedIds.A4 = true; m.chartPrefs.fxSlotCount = 4;
  m.chartPrefs.intHiddenDivMonths.expected = [3]; t.chartPrefs.intHiddenDivMonths.actual = [];
  m.chartPrefs.intDashCompStocks.push({ id: 2, code: '069500', active: true }); t.chartPrefs.intDashCompStocks.push({ id: 2, code: '411060', active: false });
  let r = run(b, m, t), cp = r.merged.chartPrefs;
  T('#C1 배율·마통 닫기·환율 칸 수·월 숨김·비교 종목 — 칸마다', () => cp.indicatorScales.us10y === 5 && cp.indicatorScales.us2y === 3 && cp.matongClosedIds.A4 === true && cp.fxSlotCount === 4 && sameJson(cp.intHiddenDivMonths, { expected: [3], actual: [] }) && sameJson(cp.intDashCompStocks.map((x) => x.code).sort(), ['069500', '360750', '411060']) && r.conflicts.length === 0 && r.sc.ok);
  m = clone(b); t = clone(b); m.chartPrefs.fxCurrencies = ['USD', 'JPY', 'CNY']; t.chartPrefs.fxCurrencies = ['USD', 'GBP', 'EUR'];
  r = run(b, m, t);
  T('#C2 환율 통화(통째) 둘 다 고침 — 나중 것 · 조용히', () => sameJson(r.merged.chartPrefs.fxCurrencies, ['USD', 'GBP', 'EUR']) && loud(r).length === 0 && r.conflicts.length === 1 && r.sc.ok);
  m = clone(b); t = clone(b);
  for (const f of VIEW_PREF_FIELDS) { m.chartPrefs[f] = `m-${f}`; t.chartPrefs[f] = `t-${f}`; }
  r = run(b, m, t);
  T(`#C3 보기 칸 ${VIEW_PREF_FIELDS.length}개 — 전부 이 기기 것 · 충돌 0 · 데이터는 같다`, () => VIEW_PREF_FIELDS.every((f) => r.merged.chartPrefs[f] === `m-${f}`) && r.conflicts.length === 0 && !r.needWrite && !r.needApply && r.viewDiffers && r.sc.ok);
  T('#C3b 보기 칸 목록 고정(21개) — 늘리거나 줄일 때는 이 줄·기기 저장소(viewStore)·「받은 내용 넣기」를 같이', () => sameJson([...VIEW_PREF_FIELDS].sort(), ['accountChartStates', 'acctHistPeriod', 'goldIndicatorColors', 'goldIndicators', 'hideAmounts', 'intAppliedRange', 'intChartPeriod', 'intDateRange', 'intHistPeriod', 'intSec', 'rebalanceSortConfigMap', 'sectionCollapsedMap', 'showIndicatorsInChart', 'showKospi', 'showMarketPanel', 'showNasdaq', 'showReturnRate', 'showSp500', 'showTotalEval', 'watchlistSize', 'watchlistView']));
  m = clone(b); t = clone(b);
  t.chartPrefs.showIndicatorsInChart = { us10y: false, vix: true }; t.chartPrefs.goldIndicators = { goldIntl: false, goldKr: true }; t.chartPrefs.goldIndicatorColors = { goldIntl: '#000000' };
  r = run(b, m, t);
  T('#C3c 차트 지표 세 칸(지금 보는 계좌 것의 사본) — 다른 기기가 계좌를 바꿔 달라져도 이 기기 것 그대로 · 넣을 것·쓸 것 없음', () => sameJson(r.merged.chartPrefs.showIndicatorsInChart, b.chartPrefs.showIndicatorsInChart) && sameJson(r.merged.chartPrefs.goldIndicators, b.chartPrefs.goldIndicators) && sameJson(r.merged.chartPrefs.goldIndicatorColors, b.chartPrefs.goldIndicatorColors) && r.conflicts.length === 0 && !r.needWrite && !r.needApply && r.viewDiffers && r.sc.ok);
  m = clone(b); t = clone(b);
  m.dividendLinks[2] = { initial: 'M', url: 'https://example.com/m' }; t.dividendLinks[5] = { initial: 'T', url: 'https://example.com/t' }; t.dividendLinksSeen = clone(b.dividendLinks);
  r = run(b, m, t);
  T('#T1 분배금 링크 7칸 — 자리마다', () => r.merged.dividendLinks[2].initial === 'M' && r.merged.dividendLinks[5].initial === 'T' && r.merged.dividendLinks.length === 7 && isArr(r.merged.dividendLinksSeen) && r.conflicts.length === 0 && r.sc.ok);
  m = clone(b); t = clone(b); m.customLinks.push({ name: 'a', url: 'https://example.com/1' }); t.customLinks[0].name = '바꿈'; t.overseasLinks = [];
  r = run(b, m, t);
  T('#T2 링크 목록(통째) 둘 다 고침 — 나중 것 + 알림 · 한쪽만 고친 해외 링크는 그 값', () => r.merged.customLinks[0].name === '바꿈' && r.merged.customLinks.length === 1 && r.merged.overseasLinks.length === 0 && loud(r).length === 1 && conflictSummary(r.conflicts).includes('링크') && r.sc.ok);
  m = clone(b); t = clone(b); m.compStocks = [{ id: 1, code: 'X', active: false, loading: true }]; t.compStocks = [];
  r = run(b, m, t);
  T('#T3 맨 위 비교 종목(저장만 되고 읽지 않는 칸) — 이 기기 것 · 쓸 것 없음', () => r.merged.compStocks[0].code === 'X' && !r.needWrite && !r.needApply && r.sc.ok);
  m = clone(b); t = clone(b); m.seenAdminNotifIds = ['n-1', 'n-2']; t.seenAdminNotifIds = ['n-3'];
  m.updatedAt = 5; t.updatedAt = 900; m.portfolioUpdatedAt = 800; t.portfolioUpdatedAt = 700; m.chartPrefsUpdatedAt = 1; t.chartPrefsUpdatedAt = 2; t.accessLog = { count: 3, lastAt: 9 }; m.accessLog = { count: 1, lastAt: 1 }; m.adminAccessAllowed = false;
  r = run(b, m, t);
  T('#T4 본 공지(합집합 — 지우지 않음) · 시각은 큰 값 · 접속 기록은 Drive 것 · 관리자 접속 허용', () => sameJson([...r.merged.seenAdminNotifIds].sort(), ['n-1', 'n-2', 'n-3']) && r.merged.updatedAt === 900 && r.merged.portfolioUpdatedAt === 800 && r.merged.chartPrefsUpdatedAt === 2 && r.merged.accessLog.count === 3 && r.merged.adminAccessAllowed === false && r.sc.ok);
  T('#T4b 접속 기록·시각만 다르면 데이터는 같다', () => { const x = clone(b); x.accessLog = { count: 1 }; x.updatedAt = 1; x.chartPrefsUpdatedAt = 7; x.portfolioUpdatedAt = 3; return sameData(x, b); });
}

// 메모 달력 · 관심종목 · 흐름도 등
{
  const b = makeState();
  let m = clone(b), t = clone(b);
  delete m.calendarMemos[D(3)]; t.calendarMemos[D(3)].push({ id: 'mT', content: '휴대폰 메모', createdAt: 5 });
  let r = run(b, m, t);
  T('#M1 PC가 그날의 마지막 메모를 지웠고 휴대폰이 같은 날 새 메모를 썼다 — 지운 것은 지워지고 새 메모만', () => ids(r.merged.calendarMemos[D(3)]).join() === 'mT' && r.conflicts.length === 0 && r.sc.ok);
  m = clone(b); t = clone(b); delete m.calendarMemos[D(3)];
  r = run(b, m, t);
  T('#M2 마지막 메모를 지우면 날짜째 사라진다 · 빈 날짜는 없는 것과 같다', () => !(D(3) in r.merged.calendarMemos) && r.needWrite && r.sc.ok && (() => { const x = clone(m); x.calendarMemos[D(3)] = []; return sameData(x, m); })());
  m = clone(b); t = clone(b);
  m.calendarMemos[D(9)][0] = { ...m.calendarMemos[D(9)][0], id: 'mNew', content: 'PC가 다시 적음', updatedAt: 9 };
  t.calendarMemos[D(9)].push({ kind: 'ladderLog', portfolioId: 'A1', trades: [{ key: 'k1' }], content: '사다리', id: 'mL', createdAt: 3, updatedAt: 3 });
  r = run(b, m, t);
  T('#M3 자동 기록(종류·계좌가 열쇠) — id가 바뀌어도 같은 줄 · 다른 종류는 더한다', () => r.merged.calendarMemos[D(9)].length === 2 && r.merged.calendarMemos[D(9)].some((x) => x.id === 'mNew') && r.merged.calendarMemos[D(9)].some((x) => x.kind === 'ladderLog') && r.conflicts.length === 0 && r.sc.ok);
  m = clone(b); t = clone(b);
  m.calendarMemos[D(9)][0] = { ...m.calendarMemos[D(9)][0], id: 'mA', content: 'PC 목표', updatedAt: 9 };
  t.calendarMemos[D(9)][0] = { ...t.calendarMemos[D(9)][0], id: 'mB', content: '휴대폰 목표', updatedAt: 8 };
  r = run(b, m, t);
  T('#M3b 두 기기가 같은 자동 기록을 다시 적었다 — 한 줄만 남는다(두 줄이 되지 않는다)', () => r.merged.calendarMemos[D(9)].length === 1 && r.merged.calendarMemos[D(9)][0].id === 'mB' && loud(r).length === 1 && r.sc.ok);
  m = clone(b); t = clone(b);
  m.watchlistGroups[0].stocks = [{ id: 'rM', code: '111111' }]; t.watchlistGroups[0].stocks = [{ id: 'rT', code: '222222' }];
  m.watchlistGroups[1].stocks.push({ id: 'wM', code: 'aapl', market: 'us', name: 'Apple', addedAt: 2 }); t.watchlistGroups[1].stocks.push({ id: 'wT', code: 'AAPL', market: 'us', name: 'Apple', addedAt: 3 }, { id: 'wT2', code: 'MSFT', market: 'us', name: 'Microsoft', addedAt: 3 });
  t.watchlistGroups.push({ id: 'g2', name: '새 그룹', createdAt: 5, stocks: [] }); m.watchlistGroups[1].name = '고친 이름';
  r = run(b, m, t);
  T('#W1 관심종목 — 최근 조회는 이 기기 것 · 같은 종목(대소문자 무시)은 한 줄 · 새 그룹 · 이름', () => { const g = r.merged.watchlistGroups; return g[0].stocks[0].code === '111111' && g[1].stocks.length === 3 && g[1].name === '고친 이름' && g.length === 3 && loud(r).length === 0 && r.sc.ok; });
  T('#W1b 최근 조회만 다르면 데이터는 같다', () => { const x = clone(b); x.watchlistGroups[0].stocks = []; return sameData(x, b); });
  m = clone(b); t = clone(b);
  m.flowMaps[0] = { ...m.flowMaps[0], name: 'PC 흐름', updatedAt: 50 }; t.flowMaps[0] = { ...t.flowMaps[0], name: '휴대폰 흐름', updatedAt: 40 }; t.portfolioUpdatedAt = 99999;
  m.backtestScenarios.push({ id: 'bt2', name: '새 시나리오', createdAt: 2, updatedAt: 2 }); t.ledgerBooks[0] = { ...t.ledgerBooks[0], name: '고친 가계부', updatedAt: 9 }; t.ledgerSnapshots.push({ id: 'ls2', savedAt: 2, books: [] });
  r = run(b, m, t);
  T('#W2 흐름도 한 장을 둘 다 고침 — 그 장을 나중에 고친 쪽(전체 시각과 무관) + 알림 · 다른 것은 전부', () => r.merged.flowMaps[0].name === 'PC 흐름' && loud(r).length === 1 && conflictSummary(r.conflicts).includes('자금 흐름도') && ids(r.merged.backtestScenarios).join() === 'bt1,bt2' && r.merged.ledgerBooks[0].name === '고친 가계부' && ids(r.merged.ledgerSnapshots).join() === 'ls1,ls2' && r.sc.ok);
}

// 표에 없는 칸 · 저장하지 않는 칸
{
  const b = makeState();
  const touch = (s, tag) => {
    for (const p of s.portfolios) {
      p.memo = `${tag}-${p.id}`;
      for (const x of p.portfolio || []) x.syncNote = `${tag}-${x.id}`;
      for (const sn of p.holdingSnapshots || []) { sn.kind = 'manual'; for (const it of sn.items || []) it.category = tag; }
      for (const code of Object.keys(p.taxBaseHistory || {})) p.taxBaseHistory[code].exTaxBase[`2027-${tag}`] = 1;
      for (const x of p.extraDividendRows || []) x.name = tag;
      if (p.settings) p.settings.targetDate = tag;
    }
    s.chartPrefs.fxSlotCount = tag === 'm' ? 5 : 6; s.chartPrefs.intHiddenDivMonths.expected = [tag === 'm' ? 4 : 5];
    for (const g of s.watchlistGroups) g.name = `${g.name}-${tag}`;
    for (const d of Object.keys(s.calendarMemos)) s.calendarMemos[d].push({ id: `z-${tag}-${d}`, content: tag });
    return s;
  };
  const m = touch(clone(b), 'm'), t = touch(clone(b), 't');
  const r = run(b, m, t);
  T('#U1 가짜 STATE의 모든 묶음을 훑어도 「표에 없는 목록」 0 · 통째로 넘긴 곳 0 · 자체 검사 통과', () => r.unknownLists.length === 0 && r.fallbacks.length === 0 && r.sc.ok);
  if (r.unknownLists.length) console.log('    표에 없는 목록:', r.unknownLists.join(', '));
  const b2 = makeState(); b2.newTopList = [{ id: 'q1', v: 1 }]; b2.newTopNumber = 1; A(b2, 'A1').futureRows = [{ id: 'f1', v: 1 }]; I(b2, 'A1', 's1').lots = [{ n: 1 }]; b2.chartPrefs.newPref = { a: 1 };
  const m2 = clone(b2), t2 = clone(b2);
  m2.newTopList.push({ id: 'q2', v: 2 }); t2.newTopList.push({ id: 'q3', v: 3 }); t2.newTopList[0].v = 9; m2.newTopNumber = 2;
  A(m2, 'A1').futureRows.push({ id: 'f2' }); A(t2, 'A1').futureRows.push({ id: 'f3' }); A(t2, 'A1').memo = 'x';
  I(m2, 'A1', 's1').lots = [{ n: 2 }]; I(t2, 'A1', 's1').targetRatio = 1; m2.chartPrefs.newPref.b = 2; t2.chartPrefs.newPref.c = 3;
  const r2 = run(b2, m2, t2);
  T('#U2 새로 생긴 목록(표에 없음) — 모든 줄에 id가 있으면 줄마다 합친다', () => sameJson(ids(r2.merged.newTopList).sort(), ['q1', 'q2', 'q3']) && r2.merged.newTopList.find((x) => x.id === 'q1').v === 9 && r2.merged.newTopNumber === 2 && sameJson(ids(A(r2.merged, 'A1').futureRows).sort(), ['f1', 'f2', 'f3']) && sameJson(I(r2.merged, 'A1', 's1').lots, [{ n: 2 }]) && sameJson(r2.merged.chartPrefs.newPref, { a: 1, b: 2, c: 3 }) && r2.sc.ok);
  T('#U3 그리고 「표에 없는 목록」으로 알린다 — 표를 고치라는 신호', () => sameJson(r2.unknownLists, ['chartPrefs.newPref', 'newTopList', 'newTopList.*', 'portfolios.*.futureRows', 'portfolios.*.futureRows.*', 'portfolios.*.portfolio.*.lots']));
  const b3 = makeState(), m3 = clone(b3), t3 = clone(b3);
  Object.assign(m3, { stockHistoryMap: { a: 1 }, marketIndices: [1], marketIndicators: {}, indicatorHistoryMap: {}, _sync: { v: 1, rev: 'x', anc: [] } }); t3._sync = { v: 1, rev: 'y', anc: [] }; A(t3, 'A1').memo = 'y';
  const r3 = run(b3, m3, t3);
  T('#U4 STATE에 두지 않는 칸(시세 이력 등)과 계보 칸은 결과에 넣지 않는다', () => NON_STATE_KEYS.every((k) => !(k in r3.merged)) && A(r3.merged, 'A1').memo === 'y' && r3.sc.ok && NON_STATE_KEYS.length === 5);
  const m4 = clone(b3), t4 = clone(b3); A(m4, 'A1').portfolio = { broken: true }; I(t4, 'A1', 's1').quantity = 2; I(t4, 'A1', 's1').investAmount = 2;
  const r4 = run(b3, m4, t4);
  T('#U5 모양이 망가진 칸 — 통째로 다루고 기록에 남긴다(오류로 멈추지 않는다)', () => r4.fallbacks.length === 1 && r4.fallbacks[0].why === 'shape' && r4.sc.ok);
  T('#U6 내 것·Drive 것이 묶음이 아니면 던진다(합치지 않는다)', () => { try { mergeState({}, null, {}); return false; } catch { return true; } });
  const b6 = makeState(); delete b6.portfolios[2].id;
  const m6 = clone(b6), t6 = clone(b6);
  I(m6, 'A1', 's1').currentPrice = 7777; m6.activePortfolioId = 'A2'; m6.portfolioUpdatedAt = 900;
  Object.assign(I(t6, 'A1', 's1'), { quantity: 55, investAmount: 55000 });
  const r6 = run(b6, m6, t6);
  T('#U8 줄을 구분 못 해 통째로 다룰 때 — 이 기기의 시세 차이는 고침이 아니다(휴대폰 수량이 밀리지 않는다)', () => r6.fallbacks.length === 1 && r6.fallbacks[0].why === 'key' && I(r6.merged, 'A1', 's1').quantity === 55 && r6.conflicts.length === 0 && r6.needApply === true && r6.needWrite === false && r6.sc.ok);
  const r5 = run(undefined, clone(b3), t3);
  T('#U7 기준 없이도 돌지만 지운 줄은 되살아난다 — 그래서 부르는 쪽이 기준을 꼭 넘긴다', () => r5.sc.ok && A(r5.merged, 'A1').memo === 'y');
}

// 계보 도우미
{
  let s = null;
  for (let i = 0; i < 260; i++) s = nextSync(s, `r${i}`, 'd', i);
  T(`#L1 계보는 최근 ${SYNC_ANC_MAX}개 · 가장 새 것이 앞`, () => s.rev === 'r259' && s.anc.length === SYNC_ANC_MAX && s.anc[0] === 'r258' && inLineage(s, 'r60') === true && inLineage(s, 'r10') === false);
  T('#L2 통째 교체 표시(reset) · 읽기', () => nextSync(s, 'x', 'd', 1, true).reset === true && !('reset' in nextSync(s, 'x', 'd', 1)) && syncOf({ _sync: clone(nextSync(s, 'x', 'dev', 5, true)) }).reset === true && syncOf({ _sync: { v: 1, rev: 'a', dev: 'p', at: 3, anc: ['b', 4, null] } }).anc.join() === 'b');
  T('#L3 계보가 없거나 모양이 다르면 null(옛 코드가 쓴 파일)', () => syncOf({}) === null && syncOf(null) === null && syncOf({ _sync: { rev: 5 } }) === null && syncOf({ _sync: 'x' }) === null && inLineage(null, 'a') === null);
}

// ═══════════ ③ 무작위 ═══════════
console.log('\n[3] 무작위 — 서로 다른 칸은 전부 남는다 · 자체 검사 · 되풀이 0');

function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function catalog(b) {
  const out = [];
  const put = (slot, apply, expect) => out.push((tag) => ({ slot: typeof slot === 'function' ? slot(tag) : slot, apply: (s) => apply(s, tag), expect: (g) => expect(g, tag) }));
  for (const a of b.portfolios) {
    const aid = a.id;
    put(`P/${aid}`, (s) => { s.portfolios = s.portfolios.filter((p) => p.id !== aid); }, (g) => !A(g, aid));
    for (const f of ['memo', 'rowColor', 'name']) put(`P/${aid}/${f}`, (s, tag) => { A(s, aid)[f] = `v${tag}`; }, (g, tag) => A(g, aid)[f] === `v${tag}`);
    put(`P/${aid}/principal`, (s, tag) => { A(s, aid).principal = tag; }, (g, tag) => A(g, aid).principal === tag);
    for (const f of ['amount', 'mode']) put(`P/${aid}/settings/${f}`, (s, tag) => { A(s, aid).settings = { ...(A(s, aid).settings || {}), [f]: tag }; }, (g, tag) => A(g, aid).settings[f] === tag);
    for (const it of a.portfolio || []) {
      const iid = it.id;
      put(`P/${aid}/I/${iid}`, (s) => { A(s, aid).portfolio = A(s, aid).portfolio.filter((x) => x.id !== iid); }, (g) => !!A(g, aid) && !I(g, aid, iid));
      for (const f of ['targetRatio', 'category', 'syncNote', 'userCategory', 'depositAmount']) put(`P/${aid}/I/${iid}/${f}`, (s, tag) => { I(s, aid, iid)[f] = `v${tag}`; }, (g, tag) => I(g, aid, iid)[f] === `v${tag}`);
      put(`P/${aid}/I/${iid}/trade`, (s, tag) => { Object.assign(I(s, aid, iid), { quantity: tag, investAmount: tag * 1000 }); }, (g, tag) => I(g, aid, iid).quantity === tag && I(g, aid, iid).investAmount === tag * 1000);
      put(`R/${aid}/${iid}`, (s, tag) => { const cp = s.chartPrefs; cp.rebalExtraQtyMap[aid] = { ...(cp.rebalExtraQtyMap[aid] || {}), [iid]: tag }; if (cp.rebalMaxAddLinkMap[aid]) delete cp.rebalMaxAddLinkMap[aid][iid]; }, (g, tag) => g.chartPrefs.rebalExtraQtyMap[aid][iid] === tag && (g.chartPrefs.rebalMaxAddLinkMap[aid] || {})[iid] !== true);
      put(`R/${aid}/${iid}`, (s, tag) => { const cp = s.chartPrefs; cp.rebalMaxAddLinkMap[aid] = { ...(cp.rebalMaxAddLinkMap[aid] || {}), [iid]: true }; cp.rebalExtraQtyMap[aid] = { ...(cp.rebalExtraQtyMap[aid] || {}), [iid]: tag }; }, (g) => g.chartPrefs.rebalMaxAddLinkMap[aid][iid] === true);
    }
    put((tag) => `P/${aid}/I/n${tag}`, (s, tag) => { A(s, aid).portfolio.push({ id: `n${tag}`, type: 'stock', code: `C${tag}`, name: `새 종목 ${tag}`, quantity: 1, investAmount: 100, currentPrice: 3 }); }, (g, tag) => !!I(g, aid, `n${tag}`));
    put((tag) => `P/${aid}/dh/n${tag}`, (s, tag) => { A(s, aid).depositHistory = [{ id: `dn${tag}`, date: D(18), amount: tag, memo: '' }, ...(A(s, aid).depositHistory || [])]; }, (g, tag) => ids(A(g, aid).depositHistory).includes(`dn${tag}`));
    for (const h of a.depositHistory || []) {
      put(`P/${aid}/dh/${h.id}`, (s, tag) => { A(s, aid).depositHistory = A(s, aid).depositHistory.map((x) => (x.id === h.id ? { ...x, amount: tag } : x)); }, (g, tag) => A(g, aid).depositHistory.find((x) => x.id === h.id).amount === tag);
      put(`P/${aid}/dh/${h.id}`, (s) => { A(s, aid).depositHistory = A(s, aid).depositHistory.filter((x) => x.id !== h.id); }, (g) => !ids(A(g, aid).depositHistory).includes(h.id));
    }
    put((tag) => `P/${aid}/tl/n${tag}`, (s, tag) => { A(s, aid).tradeLog = [...(A(s, aid).tradeLog || []), { id: `t${tag}`, d: D(18), side: 'buy', qty: 1, price: tag, src: 'photo' }]; }, (g, tag) => ids(A(g, aid).tradeLog).includes(`t${tag}`));
    put((tag) => `P/${aid}/note/n${tag}`, (s, tag) => { A(s, aid).investmentNotes = [...(A(s, aid).investmentNotes || []), { id: `nt${tag}`, date: D(18), content: `c${tag}` }]; }, (g, tag) => ids(A(g, aid).investmentNotes).includes(`nt${tag}`));
    for (const v of [3, 4, 5, 6]) put(`P/${aid}/hiddenTaxMonths/${v}`, (s) => { A(s, aid).hiddenTaxMonths = [...(A(s, aid).hiddenTaxMonths || []), v]; }, (g) => A(g, aid).hiddenTaxMonths.includes(v));
    for (const v of a.hiddenTaxMonths || []) put(`P/${aid}/hiddenTaxMonths/${v}`, (s) => { A(s, aid).hiddenTaxMonths = A(s, aid).hiddenTaxMonths.filter((x) => x !== v); }, (g) => !A(g, aid).hiddenTaxMonths.includes(v));
    for (const mp of ['actualDividend', 'dividendTaxAmounts']) for (const code of ['069500', 'NEW1']) for (const ym of ['2026-12', '2027-01']) {
      put(`P/${aid}/${mp}/${code}/${ym}`, (s, tag) => { const p = A(s, aid); p[mp] = { ...(p[mp] || {}), [code]: { ...((p[mp] || {})[code] || {}), [ym]: tag } }; }, (g, tag) => A(g, aid)[mp][code][ym] === tag);
    }
    for (const h of a.history || []) put(`P/${aid}/H/${h.date}`, (s, tag) => { A(s, aid).history = A(s, aid).history.map((x) => (x.date === h.date ? { ...x, isFixed: true, evalAmount: tag } : x)); }, (g, tag) => A(g, aid).history.some((x) => x.date === h.date && x.isFixed === true && x.evalAmount === tag));
    put(`P/${aid}/H/${D(20)}`, (s, tag) => { A(s, aid).history = [...(A(s, aid).history || []), { date: D(20), evalAmount: tag, principal: 1, isFixed: true }]; }, (g, tag) => A(g, aid).history.some((x) => x.date === D(20) && x.evalAmount === tag));
    put(`P/${aid}/S/${D(21)}`, (s, tag) => { A(s, aid).holdingSnapshots = [...(A(s, aid).holdingSnapshots || []), { date: D(21), kind: 'manual', items: [{ code: 'Z', name: 'Z', type: 'stock', quantity: tag, investAmount: tag, currentPrice: 1, evalAmount: tag }] }]; }, (g, tag) => A(g, aid).holdingSnapshots.some((x) => x.date === D(21) && x.items[0].quantity === tag));
    for (const sn of a.holdingSnapshots || []) put(`P/${aid}/S/${sn.date}/item0`, (s, tag) => { const x = A(s, aid).holdingSnapshots.find((y) => y.date === sn.date).items[0]; x.quantity = tag; x.investAmount = tag * 10; }, (g, tag) => A(g, aid).holdingSnapshots.find((y) => y.date === sn.date).items[0].quantity === tag);
    for (const code of Object.keys(a.taxBaseHistory || {})) {
      put((tag) => `P/${aid}/tax/${code}/ev/n${tag}`, (s, tag) => { A(s, aid).taxBaseHistory[code].events.push({ id: `ev${tag}`, date: D(18), change: 1 }); }, (g, tag) => ids(A(g, aid).taxBaseHistory[code].events).includes(`ev${tag}`));
      for (const ym of ['2026-11', '2026-12']) put(`P/${aid}/tax/${code}/ex/${ym}`, (s, tag) => { A(s, aid).taxBaseHistory[code].exTaxBase[ym] = tag; }, (g, tag) => A(g, aid).taxBaseHistory[code].exTaxBase[ym] === tag);
    }
  }
  put((tag) => `P/n${tag}`, (s, tag) => { s.portfolios.push({ id: `acc${tag}`, name: `새 계좌 ${tag}`, accountType: 'pension', portfolio: [], history: [], depositHistory: [], depositHistory2: [], settings: {} }); }, (g, tag) => !!A(g, `acc${tag}`));
  for (let i = 0; i < 7; i++) put(`T/dl/${i}`, (s, tag) => { s.dividendLinks = s.dividendLinks.map((x, j) => (j === i ? { initial: 'Z', url: `https://example.com/${tag}` } : x)); }, (g, tag) => g.dividendLinks[i].url === `https://example.com/${tag}`);
  put((tag) => `T/seen/n${tag}`, (s, tag) => { s.seenAdminNotifIds = [...s.seenAdminNotifIds, `s${tag}`]; }, (g, tag) => g.seenAdminNotifIds.includes(`s${tag}`));
  for (const d of [D(3), D(22)]) put((tag) => `T/memo/${d}/n${tag}`, (s, tag) => { s.calendarMemos = { ...s.calendarMemos, [d]: [...(s.calendarMemos[d] || []), { id: `mm${tag}`, content: `c${tag}` }] }; }, (g, tag) => ids(g.calendarMemos[d]).includes(`mm${tag}`));
  put(`T/memo/${D(3)}/m1`, (s) => { const rest = (s.calendarMemos[D(3)] || []).filter((x) => x.id !== 'm1'); if (rest.length) s.calendarMemos[D(3)] = rest; else delete s.calendarMemos[D(3)]; }, (g) => !ids(g.calendarMemos[D(3)] || []).includes('m1'));
  put('T/flow/fm1', (s, tag) => { s.flowMaps = s.flowMaps.map((x) => (x.id === 'fm1' ? { ...x, name: `v${tag}`, updatedAt: tag } : x)); }, (g, tag) => g.flowMaps.find((x) => x.id === 'fm1').name === `v${tag}`);
  put((tag) => `T/flow/n${tag}`, (s, tag) => { s.flowMaps = [...s.flowMaps, { id: `fm${tag}`, name: 'n', nodes: [], edges: [], updatedAt: tag }]; }, (g, tag) => ids(g.flowMaps).includes(`fm${tag}`));
  put('T/customLinks', (s, tag) => { s.customLinks = [...s.customLinks, { name: `l${tag}`, url: 'https://example.com/x' }]; }, (g, tag) => g.customLinks.some((x) => x.name === `l${tag}`));
  for (const k of ['us10y', 'us2y']) put(`C/scale/${k}`, (s, tag) => { s.chartPrefs.indicatorScales = { ...s.chartPrefs.indicatorScales, [k]: tag }; }, (g, tag) => g.chartPrefs.indicatorScales[k] === tag);
  put('C/fxSlotCount', (s, tag) => { s.chartPrefs.fxSlotCount = tag; }, (g, tag) => g.chartPrefs.fxSlotCount === tag);
  put((tag) => `T/watch/g1/n${tag}`, (s, tag) => { s.watchlistGroups[1].stocks.push({ id: `ws${tag}`, code: `W${tag}`, market: 'kr', name: 'n', addedAt: tag }); }, (g, tag) => g.watchlistGroups.find((x) => x.id === 'g1').stocks.some((x) => x.code === `W${tag}`));
  return out;
}

// 기기마다 스스로 달라지는 값 — 시세·오늘 줄·기록의 시세·연동 수량·보기
function noise(s, rnd) {
  for (const p of s.portfolios) {
    for (const x of p.portfolio || []) { x.currentPrice = Math.round(rnd() * 1e5); x.changeRate = Math.round(rnd() * 100) / 10; }
    for (const h of p.history || []) if (!h.isFixed) h.evalAmount = Math.round(rnd() * 1e7);
    for (const sn of p.holdingSnapshots || []) for (const x of sn.items || []) { x.currentPrice = Math.round(rnd() * 1e5); x.evalAmount = Math.round(rnd() * 1e7); }
  }
  const cp = s.chartPrefs;
  for (const pid of Object.keys(cp.rebalMaxAddLinkMap || {})) for (const id of Object.keys(cp.rebalMaxAddLinkMap[pid] || {})) {
    if (cp.rebalMaxAddLinkMap[pid][id] === true) cp.rebalExtraQtyMap[pid] = { ...(cp.rebalExtraQtyMap[pid] || {}), [id]: 1 + Math.round(rnd() * 50) };
  }
  Object.assign(cp, { showKospi: rnd() < 0.5, hideAmounts: rnd() < 0.5, intChartPeriod: ['1m', '1y', 'all'][Math.floor(rnd() * 3)], sectionCollapsedMap: { A1: { summary: rnd() < 0.5 } }, intSec: { dividend: rnd() < 0.5, history: true, donut: false }, accountChartStates: { A1: { chartPeriod: String(rnd()) } } });
  s.activePortfolioId = (s.portfolios[Math.floor(rnd() * s.portfolios.length)] || {}).id || '';
  s.compStocks = [{ id: 1, code: String(Math.floor(rnd() * 1e6)), active: rnd() < 0.5, loading: rnd() < 0.5 }];
  const rec = s.watchlistGroups.find((g) => g.id === '__recent__');
  if (rec) rec.stocks = [{ id: `r${rnd()}`, code: String(Math.floor(rnd() * 1e6)) }];
  s.updatedAt = Math.floor(rnd() * 1e6); s.chartPrefsUpdatedAt = Math.floor(rnd() * 1e6);
  return s;
}

const clash = (a, b) => a === b || a.startsWith(b + '/') || b.startsWith(a + '/');
function pickEdits(gens, rnd, n, taken, tagFrom, avoid) {
  const out = [];
  for (let tries = 0; out.length < n && tries < n * 30; tries++) {
    const e = gens[Math.floor(rnd() * gens.length)](tagFrom + out.length);
    if (out.some((x) => clash(x.slot, e.slot)) || (avoid && taken.some((x) => clash(x.slot, e.slot)))) continue;
    out.push(e);
  }
  return out;
}
const dropLinkedQty = (g) => {
  const x = clone(g), cp = x.chartPrefs;
  for (const pid of Object.keys(cp.rebalMaxAddLinkMap || {})) for (const id of Object.keys(cp.rebalMaxAddLinkMap[pid] || {})) if (cp.rebalMaxAddLinkMap[pid][id] === true && cp.rebalExtraQtyMap[pid]) delete cp.rebalExtraQtyMap[pid][id];
  return x;
};
const deepSort = (v) => {
  if (isArr(v)) return v.map(deepSort).map((x) => [JSON.stringify(x), x]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map((x) => x[1]);
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v).sort()) o[k] = deepSort(v[k]); return o; }
  return v;
};

{
  const base = makeState(), gens = catalog(base);
  const K = Math.max(1, Math.floor(Number(process.env.STATE_MERGE_ROUNDS) || 1));
  const N1 = 200 * K, N2 = 120 * K, N3 = 80 * K;
  let lost = 0, checkFail = 0, loudN = 0, fb = 0, unk = 0, pingPong = 0, mutated = 0, localBad = 0, firstBad = '';
  const note = (s) => { if (!firstBad) firstBad = s; };
  for (let i = 0; i < N1; i++) {
    const rnd = mulberry32(1000 + i);
    const b = clone(base), m = clone(base), t = clone(base);
    const em = pickEdits(gens, rnd, 1 + Math.floor(rnd() * 6), [], 10000 + i * 20, false);
    const et = pickEdits(gens, rnd, 1 + Math.floor(rnd() * 6), em, 10010 + i * 20, true);
    em.forEach((e) => e.apply(m)); et.forEach((e) => e.apply(t));
    noise(m, rnd); noise(t, rnd);
    m.portfolioUpdatedAt = Math.floor(rnd() * 1000); t.portfolioUpdatedAt = Math.floor(rnd() * 1000);
    const snap = i % 10 === 0 ? [canonText(b), canonText(m), canonText(t)] : null;
    const r = run(b, m, t);
    if (!r.sc.ok) { checkFail++; note(`#${i} 자체 검사: ${r.sc.errors[0]}`); }
    for (const e of [...em, ...et]) { let good = false; try { good = e.expect(r.merged) === true; } catch { good = false; } if (!good) { lost++; note(`#${i} 빠진 칸: ${e.slot}`); } }
    if (loud(r).length) { loudN++; note(`#${i} 충돌: ${loud(r)[0].path.join('/')}`); }
    fb += r.fallbacks.length; unk += r.unknownLists.length;
    if (snap && (snap[0] !== canonText(b) || snap[1] !== canonText(m) || snap[2] !== canonText(t))) mutated++;
    for (const p of r.merged.portfolios) for (const x of p.portfolio || []) { const mx = I(m, p.id, x.id); if (mx && mx.currentPrice !== x.currentPrice) localBad++; }
    // 되풀이 0 — 다른 기기가 받아 가도 더 쓸 것이 없고, 쓴 기기도 다시 쓰지 않는다
    const written = clone(r.merged);
    const r2 = mergeState(t, noise(clone(t), rnd), written);
    const r3 = mergeState(written, noise(clone(written), rnd), clone(written));
    if (r2.needWrite || !sameData(r2.merged, written) || loud(r2).length || r3.needWrite || r3.needApply || r.needWrite !== !sameData(written, t) || r.needApply !== !sameData(written, m)) { pingPong++; note(`#${i} 되풀이: r2.needWrite=${r2.needWrite} r3=${r3.needWrite}/${r3.needApply}`); }
  }
  ok(`#P1 ${N1}판 — 두 기기가 서로 다른 칸을 1~6개씩 고침: 빠진 칸 0 (실제 ${lost})`, lost === 0);
  ok(`#P2 ${N1}판 — 자체 검사 통과 (실패 ${checkFail}) · 알릴 충돌 0 (${loudN}) · 통째로 넘긴 곳 0 (${fb}) · 표에 없는 목록 0 (${unk})`, checkFail === 0 && loudN === 0 && fb === 0 && unk === 0);
  ok(`#P3 ${N1}판 — 되풀이 0: 받아 간 기기는 더 쓰지 않고, 쓴 기기도 시세·보기만 바뀌면 다시 쓰지 않는다 (${pingPong})`, pingPong === 0);
  ok(`#P4 넘긴 묶음을 고치지 않는다 (${mutated}) · 시세 칸은 늘 이 기기 것 (${localBad})`, mutated === 0 && localBad === 0);

  let checkFail2 = 0, pingPong2 = 0, thrown = 0;
  for (let i = 0; i < N2; i++) {
    const rnd = mulberry32(50000 + i);
    const b = clone(base), m = clone(base), t = clone(base);
    try {
      pickEdits(gens, rnd, 2 + Math.floor(rnd() * 10), [], 20000 + i * 40, false).forEach((e) => e.apply(m));
      pickEdits(gens, rnd, 2 + Math.floor(rnd() * 10), [], 20020 + i * 40, false).forEach((e) => e.apply(t));
      noise(m, rnd); noise(t, rnd);
      m.portfolioUpdatedAt = Math.floor(rnd() * 3); t.portfolioUpdatedAt = Math.floor(rnd() * 3);
      const useBase = rnd() < 0.9 ? b : undefined;
      const r = run(useBase, m, t);
      if (!r.sc.ok) { checkFail2++; note(`겹침 #${i} 자체 검사: ${r.sc.errors[0]}`); }
      const written = clone(r.merged);
      const r3 = mergeState(written, noise(clone(written), rnd), clone(written));
      if (r3.needWrite || r3.needApply) { pingPong2++; note(`겹침 #${i} 되풀이`); }
    } catch (e) { thrown++; note(`겹침 #${i} 오류: ${String((e && e.message) || e)}`); }
  }
  ok(`#P5 ${N2}판 — 같은 칸도 겹쳐 고침(기준 없는 판 포함): 자체 검사 통과 (실패 ${checkFail2}) · 오류 0 (${thrown}) · 되풀이 0 (${pingPong2})`, checkFail2 === 0 && thrown === 0 && pingPong2 === 0);

  let asym = 0;
  for (let i = 0; i < N3; i++) {
    const rnd = mulberry32(90000 + i);
    const b = clone(base), m = clone(base), t = clone(base);
    const em = pickEdits(gens, rnd, 1 + Math.floor(rnd() * 6), [], 30000 + i * 20, false);
    pickEdits(gens, rnd, 1 + Math.floor(rnd() * 6), em, 30010 + i * 20, true).forEach((e) => e.apply(t));
    em.forEach((e) => e.apply(m));
    const r1 = mergeState(b, m, t, { winner: 'mine' }), r2 = mergeState(b, t, m, { winner: 'theirs' });
    const d1 = deepSort(dropLinkedQty(r1.merged)), d2 = deepSort(dropLinkedQty(r2.merged));
    if (JSON.stringify(d1) !== JSON.stringify(d2)) { asym++; note(`대칭 #${i}: ${firstDiff(d1, d2)}`); }
  }
  ok(`#P6 ${N3}판 — 어느 기기가 합쳐도 같은 결과(줄 순서 · 연동 행의 자동 수량만 다를 수 있음) (어긋남 ${asym})`, asym === 0);
  if (firstBad) console.log(`    첫 어긋남: ${firstBad}`);
}

// ═══════════ ④ 자체 검사가 잘못된 결과를 잡는가 ═══════════
console.log('\n[4] 자체 검사 — 결과를 일부러 망가뜨리면 막는다');
{
  const b = makeState(), m = clone(b), t = clone(b);
  Object.assign(I(t, 'A1', 's1'), { quantity: 25, investAmount: 27000 });
  A(t, 'A1').depositHistory.unshift({ id: 'dT', date: D(15), amount: 2, memo: '' });
  A(t, 'A1').hiddenTaxMonths = [1];
  t.accessLog = { count: 2 };
  m.chartPrefs.rebalExtraQtyMap.A1.s2 = 4;
  A(m, 'A1').portfolio = A(m, 'A1').portfolio.filter((x) => x.id !== 's3');
  I(m, 'A1', 's2').currentPrice = 4321;
  A(m, 'A1').memo = 'PC';
  const good = mergeState(b, m, t).merged;
  T('#K0 바른 결과는 통과', () => selfCheck(b, m, t, good).ok === true);
  const bad = (label, fn) => T(`#K ${label} → 막는다`, () => { const g = clone(good); fn(g); const sc = selfCheck(b, m, t, g); return sc.ok === false && sc.errors.length > 0 && sc.errors.every((e) => typeof e === 'string'); });
  bad('두 쪽에 다 있는 보유 행이 사라짐', (g) => { A(g, 'A1').portfolio = A(g, 'A1').portfolio.filter((x) => x.id !== 's1'); });
  bad('수량이 어느 쪽 것도 아님', (g) => { I(g, 'A1', 's1').quantity = 26; });
  bad('수량은 휴대폰 것 · 투자금액은 PC 것(섞임)', (g) => { I(g, 'A1', 's1').investAmount = 10000; });
  bad('휴대폰이 바꾼 수량을 옛 값으로 되돌림', (g) => { Object.assign(I(g, 'A1', 's1'), { quantity: 10, investAmount: 10000 }); });
  bad('두 쪽에 없던 계좌가 생김', (g) => { g.portfolios.push({ id: 'ZZ', name: '유령', portfolio: [] }); });
  bad('계좌 하나가 사라짐', (g) => { g.portfolios = g.portfolios.filter((p) => p.id !== 'A3'); });
  bad('PC가 지운 행이 되살아남', (g) => { A(g, 'A1').portfolio.push(clone(I(b, 'A1', 's3'))); });
  bad('휴대폰의 새 입금 줄이 빠짐', (g) => { A(g, 'A1').depositHistory = A(g, 'A1').depositHistory.filter((x) => x.id !== 'dT'); });
  bad('입출금 줄의 금액이 바뀜', (g) => { A(g, 'A1').depositHistory.find((x) => x.id === 'dh1').amount = 1; });
  bad('시세 칸이 이 기기 값이 아님', (g) => { I(g, 'A1', 's2').currentPrice = 1; });
  bad('PC의 메모가 빠짐', (g) => { A(g, 'A1').memo = ''; });
  bad('PC의 리밸런싱 추가 수량이 빠짐', (g) => { delete g.chartPrefs.rebalExtraQtyMap.A1.s2; });
  bad('리밸런싱 추가 수량이 어느 쪽 것도 아님', (g) => { g.chartPrefs.rebalExtraQtyMap.A1.s1 = 99; });
  bad('연동 표시가 저절로 생김', (g) => { g.chartPrefs.rebalMaxAddLinkMap.A1.s1 = true; });
  bad('휴대폰이 뺀 모음 값이 남음', (g) => { A(g, 'A1').hiddenTaxMonths = [0, 1]; });
  bad('확정된 추이 줄이 사라짐', (g) => { A(g, 'A1').history = A(g, 'A1').history.filter((h) => h.date !== D(11)); });
  bad('확정된 추이 줄의 값이 바뀜', (g) => { A(g, 'A1').history.find((h) => h.date === D(10)).evalAmount = 1; });
  bad('접속 기록이 Drive 것이 아님', (g) => { g.accessLog = { count: 99 }; });
  bad('보기 칸이 이 기기 것이 아님', (g) => { g.activePortfolioId = 'A4'; });
  bad('STATE에 두지 않는 칸이 들어감', (g) => { g.stockHistoryMap = {}; });
  bad('계보 칸이 들어감', (g) => { g._sync = { rev: 'x' }; });
  bad('메모 달력에 없던 메모가 생김', (g) => { g.calendarMemos[D(3)].push({ id: 'ghost', content: 'x' }); });
  bad('과표 매매 줄이 사라짐', (g) => { A(g, 'A1').taxBaseHistory['069500'].events = []; });
  bad('분배금 입금 칸이 바뀜', (g) => { A(g, 'A1').actualDividend['069500']['2026-11'] = 1; });
  bad('본 공지 표시가 지워짐', (g) => { g.seenAdminNotifIds = []; });
  T('#K 두 쪽이 같은데 결과가 다름 → 막는다', () => selfCheck(b, m, clone(m), good).ok === false);
  T('#K 결과가 묶음이 아님 → 막는다(오류로 죽지 않는다)', () => selfCheck(b, m, t, null).ok === false && selfCheck(b, m, t, []).ok === false);
  T('#K 글자로 적을 수 없는 결과(자기 자신을 품음) → 막는다', () => { const g = { ...good }; g.loop = g; return selfCheck(b, m, t, g).ok === false; });
  T('#K 오류 글에는 값이 아니라 자리만 적는다(금액이 기록에 새지 않게)', () => { const g = clone(good); I(g, 'A1', 's1').quantity = 987654321; const e = selfCheck(b, m, t, g).errors.join(' '); return !e.includes('987654321') && e.includes('portfolios/[A1]/portfolio/[i:s1]/trade'); });
}

// ═══════════ ⑤ 크기 ═══════════
console.log('\n[5] 실제 크기');
{
  const big = makeState();
  const a1 = big.portfolios[0];
  big.portfolios = Array.from({ length: 5 }, (_, k) => {
    const p = clone(a1); p.id = `B${k}`; p.name = `계좌 ${k}`;
    p.portfolio = Array.from({ length: 30 }, (_, j) => ({ ...clone(a1.portfolio[0]), id: `B${k}-s${j}`, code: String(100000 + j), name: `종목 ${j}` }));
    p.history = Array.from({ length: 900 }, (_, j) => ({ date: `2024-${String(1 + (j % 12)).padStart(2, '0')}-${String(1 + (j % 28)).padStart(2, '0')}#${Math.floor(j / 336)}`, evalAmount: 1000000 + j, principal: 1000000, isFixed: j < 899 }));
    p.holdingSnapshots = Array.from({ length: 120 }, (_, j) => ({ date: `2025-01-01+${j}`, kind: 'auto', items: p.portfolio.slice(0, 20).map((x) => ({ code: x.code, name: x.name, type: 'stock', quantity: 10, investAmount: 10000, currentPrice: 1000, evalAmount: 10000 })) }));
    p.tradeLog = Array.from({ length: 300 }, (_, j) => ({ id: `B${k}-t${j}`, d: D(1), side: 'buy', qty: 1, price: j }));
    return p;
  });
  const m = clone(big), t = clone(big);
  for (const p of m.portfolios) for (const x of p.portfolio) x.currentPrice += 3;
  m.chartPrefs.rebalExtraQtyMap = { B0: { 'B0-s1': 3 } };
  Object.assign(t.portfolios[3].portfolio[5], { quantity: 77, investAmount: 77000 });
  t.portfolios[3].tradeLog.push({ id: 'new', d: D(16), side: 'buy', qty: 67, price: 1000 });
  const size = JSON.stringify(big).length;
  const t0 = Date.now();
  const r = mergeState(big, m, t);
  const t1 = Date.now();
  const sc = selfCheck(big, m, t, r.merged);
  const t2 = Date.now();
  console.log(`    크기 ${(size / 1e6).toFixed(2)}MB — 합치기 ${t1 - t0}ms · 자체 검사 ${t2 - t1}ms`);
  ok('#Z1 실제 크기(약 1.6MB 이상)에서도 바르다 — 수량 77 · 추가 수량 3 · 자체 검사 통과', size > 1.6e6 && r.merged.portfolios[3].portfolio[5].quantity === 77 && r.merged.chartPrefs.rebalExtraQtyMap.B0['B0-s1'] === 3 && r.conflicts.length === 0 && sc.ok);
  ok(`#Z2 합치기 + 자체 검사 3초 안 (${t2 - t0}ms)`, t2 - t0 < 3000);
}

// ═══════════ ⑥ 소스 대조 ═══════════
console.log('\n[6] 소스 대조 — 저장 묶음·구조 지문의 칸이 표에 다 있는가');
{
  const app = read('src/App.tsx');
  const src = read('src/stateMerge.ts');
  const pkg = JSON.parse(read('package.json'));
  const stripLineComments = (s) => s.split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');
  const splitTop = (objText) => {
    const inner = objText.trim().slice(1, -1), parts = [];
    let depth = 0, cur = '';
    for (const ch of inner) {
      if ('{[('.includes(ch)) depth++;
      if ('}])'.includes(ch)) depth--;
      if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
    }
    if (cur.trim()) parts.push(cur);
    return parts.map((p) => p.trim()).filter(Boolean);
  };
  const keyOf = (p) => { const x = /^([A-Za-z_$][\w$]*)\s*(:|$)/.exec(p); return x ? x[1] : `?${p.slice(0, 24)}`; };
  const line = app.split('\n').find((l) => l.trimStart().startsWith('const state = { portfolios: currentPortfolios'));
  ok('#G1 App 저장 묶음(`const state = { portfolios: currentPortfolios, …`)을 찾았다', !!line);
  const parts = line ? splitTop(line.slice(line.indexOf('{'), line.lastIndexOf('}') + 1)) : [];
  const topKeys = parts.map(keyOf);
  const cpPart = parts.find((p) => p.startsWith('chartPrefs:')) || '';
  const cpKeys = cpPart ? splitTop(cpPart.slice(cpPart.indexOf('{'))).map(keyOf) : [];
  const missTop = topKeys.filter((k) => !TABLE_FIELDS.top.includes(k) && !NON_STATE_KEYS.includes(k));
  const missCp = cpKeys.filter((k) => !TABLE_FIELDS.chartPrefs.includes(k));
  ok(`#G2 저장 묶음의 맨 위 칸 ${topKeys.length}개가 전부 표에 있다${missTop.length ? ` — 없는 칸: ${missTop.join(', ')}` : ''}`, topKeys.length >= 24 && missTop.length === 0 && !topKeys.some((k) => k[0] === '?'));
  ok(`#G3 저장 묶음의 chartPrefs 칸 ${cpKeys.length}개가 전부 표에 있다${missCp.length ? ` — 없는 칸: ${missCp.join(', ')}` : ''}`, cpKeys.length >= 29 && missCp.length === 0 && !cpKeys.some((k) => k[0] === '?'));
  ok('#G4 보기 칸은 전부 저장 묶음의 chartPrefs 칸이다(없는 이름을 표에 두지 않는다)', VIEW_PREF_FIELDS.every((f) => cpKeys.includes(f)));

  const fpStart = app.indexOf('const portfolioStructureKey = JSON.stringify([');
  const fpEnd = app.indexOf('rebalExtraKey,\n    ]);', fpStart);
  const fp = fpStart >= 0 && fpEnd > fpStart ? stripLineComments(app.slice(fpStart, fpEnd)) : '';
  ok('#G5 구조 지문(portfolioStructureKey) 블록을 찾았다', fp.length > 2000);
  const accEnd = fp.indexOf('activePortfolioId, customLinks');
  const accBlock = accEnd > 0 ? fp.slice(0, accEnd) : '';
  const uniq = (re, text) => [...new Set([...text.matchAll(re)].map((x) => x[1]))];
  const pFields = uniq(/\bp\.([A-Za-z_]\w*)/g, accBlock), iFields = uniq(/\bitem\.([A-Za-z_]\w*)/g, accBlock), recFields = uniq(/\brec\.([A-Za-z_]\w*)/g, accBlock);
  const missP = pFields.filter((f) => !TABLE_FIELDS.account.includes(f)), missI = iFields.filter((f) => !TABLE_FIELDS.item.includes(f)), missR = recFields.filter((f) => !TABLE_FIELDS.taxRecord.includes(f));
  ok(`#G6 지문의 계좌 칸 ${pFields.length}개가 전부 표에 있다${missP.length ? ` — 없는 칸: ${missP.join(', ')}` : ''}`, pFields.length >= 40 && missP.length === 0);
  ok(`#G7 지문의 보유 행 칸 ${iFields.length}개가 전부 표에 있다${missI.length ? ` — 없는 칸: ${missI.join(', ')}` : ''}`, iFields.length >= 24 && missI.length === 0);
  ok(`#G8 지문의 과표 칸 ${recFields.length}개가 전부 표에 있다${missR.length ? ` — 없는 칸: ${missR.join(', ')}` : ''}`, recFields.length >= 5 && missR.length === 0);
  ok('#G9 시세가 쓰는 칸은 지문에 없다(지문에 있으면 「이 기기 것」으로 두면 안 된다)', ITEM_AUTO_FIELDS.every((f) => !iFields.includes(f)) && ITEM_TRADE_FIELDS.every((f) => iFields.includes(f)));
  const tail = fp.slice(accEnd);
  ok('#G10 지문의 맨 위 칸 이름이 표에 있다', ['activePortfolioId', 'customLinks', 'overseasLinks', 'dividendLinks', 'dividendLinksSeen', 'calendarMemos', 'watchlistGroups', 'flowMaps', 'backtestScenarios', 'ledgerBooks', 'ledgerSnapshots', 'compStocks'].every((k) => tail.includes(k) && TABLE_FIELDS.top.includes(k)) && ['intSec', 'sectionCollapsedMap'].every((k) => tail.includes(k) && TABLE_FIELDS.chartPrefs.includes(k)));

  const sync = read('src/hooks/useDriveSync.ts');
  const strip = /function _stripStateForSave\(stateData: any\) \{\n\s*const \{([^}]*)\} = stateData;/.exec(sync);
  const stripped = strip ? [...strip[1].matchAll(/([A-Za-z_]\w*)\s*:/g)].map((x) => x[1]) : [];
  ok(`#G11 저장 직전에 빼는 칸(_stripStateForSave ${stripped.length}개) = 합치기가 빼는 칸`, stripped.length === 4 && sameJson([...stripped].sort(), NON_STATE_KEYS.filter((k) => k !== '_sync').sort()));
  ok('#G12 리밸런싱 의도 지문(utils.rebalExtraIntentKey)의 기준 — 연동 아닌 행의 수량 + 연동 표시', /links\[id\] !== true && qty\[id\]/.test(read('src/utils.ts')) && /links\[id\] === true/.test(read('src/utils.ts')) && /l === true \? 'L' : q \? 'M:'/.test(src));
  ok('#G13 보유 기록 항목 열쇠 — backdatedTrade.tradeKeyOf 와 같은 모양', read('src/backdatedTrade.ts').includes("`${(it && it.type) || 'stock'}|${it && it.code ? `c:${it.code}` : `n:${(it && it.name) || ''}`}`") && src.includes("`${r.type || 'stock'}|${r.code ? `c:${r.code}` : `n:${r.name || ''}`}`"));
  ok('#G14 추이 지문(historyVerifyKey)의 기준 — 확정 줄과 자동확정 거부만', /h\?\.isFixed \? `\$\{h\.date\}:\$\{Math\.round\(cleanNum\(h\.evalAmount\)\)\}`\s*\n?\s*: h\?\.autoConfirmDeclined/.test(app) && /!r\.isFixed \? \{ date: r\.date, autoConfirmDeclined: !!r\.autoConfirmDeclined \}/.test(src));
  ok('#G15 stateMerge.ts — import 0 · 읽기·쓰기·지우기·브라우저 저장소 없음', !/^\s*import\s/m.test(src) && !/\bfetch\(|localStorage|sessionStorage|saveDriveFile|deleteDriveFile|files\.delete|XMLHttpRequest/.test(src) && !/@ts-nocheck/.test(src));
  ok('#G16 package.json에 verify:state-merge 등록', pkg.scripts['verify:state-merge'] === 'node scripts/verify-state-merge.mjs');
}

console.log(`\n  총 ${pass + fail}건 — 통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
