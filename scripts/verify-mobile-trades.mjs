#!/usr/bin/env node
// 휴대폰 종목 차트 「매매 내역」 검증 — 사용자 요청 2026-12-14(깃발 창의 수량을 누르면 과표 계산기의 매수·매도 수량과 매도 실현손익을 휴대폰에 맞게).
//   src/mobileTrades.ts 를 직접 import한다(미러 금지). 런타임이 .ts를 못 읽으면 단위 검사만 건너뛴다.
//   ⚠️ 숫자 = PC 과표 계산기(KrEtfTaxMatrix.buildTaxStockRows) 행을 고르기만 — 실현손익을 새로 계산하지 않는다.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name}`); } };
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-6;

let M = null, W = null;
const load = async (rel) => {
  try { return await import(pathToFileURL(join(ROOT, rel)).href); }
  catch (e) {
    const unsupported = e && (e.code === 'ERR_UNKNOWN_FILE_EXTENSION' || /Unknown file extension/.test(String(e.message)));
    if (unsupported) console.log(`  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 ${rel} 단위 검사를 건너뜁니다.`);
    else { fail++; console.log(`  ✗ ${rel} 를 불러오지 못했습니다 — ${e && (e.code || e.message)}`); }
    return null;
  }
};
M = await load('src/mobileTrades.ts');
W = await load('src/watchlistChart.ts');

// PC buildTaxStockRows 한 줄 모양(필요한 칸만) — 매수 60주@7,128(11/18) · 40주@7,000(11/20) · 매도 30주@7,300(12/02 — 최저가 우선 7,000 로트)
//   · 매도 10주(12/05 — 매도단가 미입력) · 매수 0주(과표만 넣은 행) · 일자 없는 매수 5주(매입단가 없음)
const ev = (id, date, change, extra = {}) => ({ id, date, change, ...extra });
const ROW = {
  curPrice: 7150,
  currentQty: 65,
  avgBuy: { value: 7076.8, source: 'events' },
  sortedEventsWithAvg: [
    { evt: ev('e1', '2026-11-18', 60, { purchasePrice: 7128 }), realized: { isSell: false }, basis: { value: 0, source: '', lots: [], shortfallQty: 0 } },
    { evt: ev('e2', '2026-11-20', 40, { purchasePrice: 7000 }), realized: { isSell: false }, basis: { value: 0, source: '', lots: [], shortfallQty: 0 } },
    { evt: ev('e0', '2026-11-25', 0, { taxBasePrice: 7100 }), realized: { isSell: false }, basis: { value: 0, source: '', lots: [], shortfallQty: 0 } },
    { evt: ev('e3', '2026-12-02', -30, { sellPrice: 7300 }),
      realized: { isSell: true, soldQty: 30, basis: 7000, amount: 219000, cost: 210000, perShare: 300, profit: 9000, rate: 30 / 7 * 100 / 10 },
      basis: { value: 7000, source: 'lofo', lots: [{ date: '2026-11-20', qty: 30, price: 7000 }, { date: '2026-11-18', qty: 0, price: 7128 }], shortfallQty: 0 } },
    { evt: ev('e4', '2026-12-05', -10, { sellPrice: '' }),
      realized: { isSell: true, soldQty: 10, basis: null, amount: null, cost: null, perShare: null, profit: null, rate: null },
      basis: { value: 7000, source: 'lofo', lots: [{ date: '2026-11-20', qty: 10, price: 7000 }], shortfallQty: 0 } },
    { evt: ev('e5', '', 5, { purchasePrice: '' }), realized: { isSell: false }, basis: { value: 0, source: '', lots: [], shortfallQty: 0 } },
  ],
  buySummary: { count: 2, qtyTotal: 100, amountTotal: 707680, avgPrice: 7076.8, noPriceCount: 0, hasCurPrice: true, evalTotal: 715000, profitTotal: 7320, profitRate: 7320 / 707680 * 100 },
  sellSummary: { count: 1, excluded: 1, qtyTotal: 30, amountTotal: 219000, costTotal: 210000, profitTotal: 9000, avgPrice: 7300, avgBasis: 7000, profitRate: 9000 / 210000 * 100 },
};

console.log('\n── 파트① 과표 계산기 행 → 매매 줄 ──');
if (M) {
  const t = M.taxTradeRows(ROW);
  ok('#MT1 매매수량 0(과표만 넣은 행)은 뺀다 · 계산기 차례 그대로 · 일자 없는 행 d = ""',
    t.length === 5 && t.map(r => r.key.split('|')[1]).join() === 'e1,e2,e3,e4,e5' && t[4].d === '' && t.every(r => r.src === 'tax'));
  const b = t[0];
  ok('#MT2 매수 줄 = PC 매수 행 식(매입금액 = 수량 × 매입단가 · 평가 = 수량 × 현재가 · 손익 = 평가 − 매입금액 · 수익률 = 손익 ÷ 매입금액)',
    b.side === 'b' && b.qty === 60 && b.px === 7128 && b.amount === 427680 && b.evalAmt === 429000 && b.pnl === 1320 && near(b.rate, 1320 / 427680 * 100) && b.kind === 'eval');
  if (W) {
    const p = W.tradeMarkPnl('b', 7128, 60, 7150);
    ok('#MT3 매수 평가손익 = 깃발 창(tradeMarkPnl)의 손익과 같은 값', p && Math.abs(p.amt - b.pnl) < 1e-6 && Math.abs(p.pct - Math.round(b.rate * 100) / 100) < 1e-9);
  }
  const s = t[2];
  ok('#MT4 매도 줄 = PC 실현손익(row.realized) 그대로 · 기준단가 출처 · 배정 로트(0주 로트 뺌)',
    s.side === 's' && s.qty === 30 && s.px === 7300 && s.amount === 219000 && s.cost === 210000 && s.basis === 7000 && s.perShare === 300 && s.pnl === 9000
    && s.rate === ROW.sortedEventsWithAvg[3].realized.rate && s.kind === 'real' && s.basisSrc === 'lofo' && s.lots.length === 1 && s.lots[0].qty === 30 && s.shortfall === 0);
  ok('#MT5 손익을 못 내면 PC와 같은 까닭 — 매도단가 미입력 · 매입단가 미입력',
    t[3].pnl === null && t[3].kind === '' && t[3].reason === '매도단가 미입력' && t[4].pnl === null && t[4].reason === '매입단가 미입력');
  const unrel = M.taxTradeRows({ curPrice: 100, avgBuy: { source: 'unreliable' }, sortedEventsWithAvg: [{ evt: ev('x', '2026-01-02', -1, { sellPrice: 100 }), realized: { profit: null }, basis: { value: 0 } }] });
  const none = M.taxTradeRows({ curPrice: 100, avgBuy: { source: 'events' }, sortedEventsWithAvg: [{ evt: ev('x', '2026-01-02', -1, { sellPrice: 100 }), realized: { profit: null }, basis: { value: 0 } }] });
  ok('#MT6 기준단가가 없으면 「기준단가 불확실」(평균 출처 unreliable) / 「기준단가 없음」', unrel[0].reason === '기준단가 불확실' && none[0].reason === '기준단가 없음');
  const noNow = M.taxTradeRows({ ...ROW, curPrice: 0 });
  ok('#MT7 현재가가 없으면 매수 평가손익 없음(0원 단정 금지)', noNow[0].pnl === null && noNow[0].evalAmt === null && noNow[0].amount === 427680 && noNow[0].reason === '');
}

console.log('\n── 파트② 한 화면(요약 · 달 묶음 · 차례) ──');
if (M) {
  const marks = [
    { d: '2026-11-18', side: 'b', qty: 60, px: 7128 },                 // 계산기에 같은 날·같은 방향
    { d: '2026-10-02', side: 'b', qty: 3, px: 6900 },                  // 계산기에 없는 지난 매매 기록
    { d: '2026-12-02', side: 's', qty: 5, px: 0, est: true },          // 기록 사이 수량 변화(짐작)
    { d: '2026-11-27', side: 's', qty: 393, px: 0, est: true },        // 사용자 사례 — 표를 늦게 고친 날의 짐작 매도
  ];
  const v = M.mobileTradeView(ROW, marks, 7155);
  ok('#MT8 과표 계산기 행이 있으면 tax = 계산기 줄만 — 깃발 기록(지난 날짜 기록·수량 변화 짐작)은 덧붙이지 않는다(PC 계산기와 같게 — 사용자 확정 2026-12-14)',
    v.mode === 'tax' && v.rows.length === 5 && v.rows.every(r => r.src === 'tax' && !r.est) && !v.rows.some(r => r.d === '2026-11-27' || r.d === '2026-10-02')
    && JSON.stringify(v.rows.map(r => r.key).sort()) === JSON.stringify(M.taxTradeRows(ROW).map(r => r.key).sort()));
  ok('#MT9 최근이 위 · 같은 날은 매도가 위 · 일자 없는 줄은 맨 아래',
    v.rows.map(r => `${r.d}${r.side}`).join() === '2026-12-05s,2026-12-02s,2026-11-20b,2026-11-18b,b');
  const ms = v.months;
  ok('#MT10 달 묶음 = 최근 달 먼저 · 그 달 매수·매도 수량 · 실현손익 = 그 달 매도 줄(실현) 합 · 일자 없음은 마지막',
    ms.map(m => m.ym).join() === '2026-12,2026-11,' && ms[0].realized === 9000 && ms[0].sellQty === 40 && ms[1].realized === null && ms[1].buyQty === 100
    && M.tradeMonthLabel(ms[0].ym) === '2026년 12월' && M.tradeMonthLabel(ms[2].ym) === '일자 없음');
  const S = v.sum;
  ok('#MT11 요약 = PC 매수·매도 요약 그대로(실현손익 = sellSummary.profitTotal · 평가손익 = buySummary.profitTotal · 손익 제외 건수 · 보유 = 계좌 수량 · 현재가 = 계산기 현재가) · 깃발 매도는 더하지 않음(계산기 줄만 — 사용자 확정 2026-12-14)',
    S.buyCount === 2 && S.buyQty === 100 && S.buyAvg === 7076.8 && S.buyPnl === 7320 && S.buyEval === 715000 && near(S.buyRate, ROW.buySummary.profitRate)
    && S.sellCount === 1 && S.sellQty === 30 && S.sellAvg === 7300 && S.sellEst === 0 && S.sellExcluded === 1 && S.realized === 9000 && near(S.realizedRate, 9000 / 210000 * 100) && S.sellAvgBasis === 7000 && S.holdQty === 65 && S.now === 7150);
  ok('#MT12 PC 요약 불변식 — 날짜·매입단가 있는 매수 줄 평가손익의 합 = buySummary.profitTotal',
    Math.abs(v.rows.filter(r => r.src === 'tax' && r.side === 'b' && r.d && r.pnl !== null).reduce((a, r) => a + r.pnl, 0) - ROW.buySummary.profitTotal) < 1e-6);
  const v0 = M.mobileTradeView({ ...ROW, sellSummary: { ...ROW.sellSummary, count: 0, profitTotal: 0, profitRate: null } }, [], 7150);
  ok('#MT13 실현한 매도가 없으면 실현손익 null(0원 단정 금지)', v0.sum.realized === null && v0.sum.realizedRate === null);
  const vm = M.mobileTradeView(null, [{ d: '2026-11-03', side: 'b', qty: 10, px: 100 }, { d: '2026-11-10', side: 'b', qty: 10, px: 0 }, { d: '2026-11-20', side: 's', qty: 5, px: 130 }], 120);
  ok('#MT14 과표 계산기가 없으면(해외 등) 깃발만 — 매수 평가손익 · 매도 실현손익 없음 · 요약 = 단순 합',
    vm.mode === 'mark' && vm.rows.length === 3 && vm.rows[0].side === 's' && vm.rows[0].pnl === null && vm.rows[0].amount === 650
    && vm.rows[2].pnl === 200 && vm.sum.buyQty === 20 && vm.sum.buyAvg === 100 && vm.sum.buyNoPrice === 1 && vm.sum.sellAvg === 130 && vm.sum.realized === null && vm.sum.now === 120);
  const vn = M.mobileTradeView(null, null, null);
  ok('#MT15 아무 기록도 없으면 none · 손상 입력에도 던지지 않음',
    vn.mode === 'none' && vn.rows.length === 0 && vn.months.length === 0 && M.taxTradeRows(undefined).length === 0 && M.markTradeRows('x', 1).length === 0
    && M.markTradeRows([null, { d: 'bad', side: 'b', qty: 1 }, { d: '2026-01-02', side: 'x', qty: 1 }, { d: '2026-01-02', side: 'b', qty: 0 }], 1).length === 0);
  const fk = M.tradeFocusKeys(v.rows, { d: '2026-11-17', date: '2026-11-21', side: 'b' });
  ok('#MT16 누른 깃발의 줄 = 같은 방향 · 기록일 ~ 봉 날짜(주봉 깃발은 그 주 매수 모두)',
    fk.length === 2 && fk.every(k => v.rows.find(r => r.key === k).side === 'b') && M.tradeFocusKeys(v.rows, { d: '2026-12-02', side: 's' }).length === 1
    && M.tradeFocusKeys(v.rows, null).length === 0 && M.tradeFocusKeys(v.rows, { d: '', side: 'b' }).length === 0);
  ok('#MT17 날짜 글 = 「11.18 (수)」 · 일자 없음 = ""', M.tradeDayLabel('2026-11-18') === '11.18 (수)' && M.tradeDayLabel('') === '' && M.tradeDayLabel('x') === '');
}

console.log('\n── 파트②-2 가격 없는 매도 = 그 사이 거래일 종가 평균(사용자 요청 2026-12-15) ──');
if (M) {
  const D = [{ d: '2026-11-27', c: 10130 }, { d: '2026-11-30', c: 10150 }, { d: '2026-12-01', c: 10230 }, { d: '2026-12-02', c: 10350 }, { d: '2026-12-11', c: 9590 }, { d: '2026-12-14', c: 9920 }];
  const a = M.closeAvgPx(D, '2026-11-30', '2026-12-01'), b = M.closeAvgPx(D, '2026-11-27', '2026-12-02'), c = M.closeAvgPx(D, '', '2026-12-13'), z = M.closeAvgPx(D, '', '2026-11-01');
  ok('#MT24 closeAvgPx — 앞 기록일 다음 날 ~ 기록일 거래일 종가의 평균 · 앞 기록일 없음 = 그날 · 휴장일 = 앞 거래일 · 일봉 없으면 null',
    a.px === 10230 && a.days === 1 && near(b.px, (10150 + 10230 + 10350) / 3) && b.days === 3 && c.px === 9590 && c.days === 1 && z === null
    && M.closeAvgPx(null, '', '2026-12-01') === null && M.closeAvgPx(D, '', 'x') === null);
  const marks = [{ d: '2026-12-01', side: 's', qty: 80, px: 0, est: 1, p: '2026-11-30' }, { d: '2026-12-14', side: 's', qty: 85, px: 0, est: 1, p: '2026-12-11' }];
  const rs = M.markTradeRows(marks, 9920, D);
  ok('#MT25 수량 변화 매도 = 종가 평균 단가 · 매도금액 = 수량 × 단가 · pxSrc close', rs[0].px === 10230 && rs[0].amount === 818400 && rs[0].pxSrc === 'close' && rs[0].pxDays === 1
    && rs[1].px === 9920 && rs[1].amount === 843200 && M.markTradeRows(marks, 9920).every(r => r.px === 0 && r.amount === null && r.pxSrc === ''));
  const v = M.mobileTradeView(ROW, marks, 9920, D);
  ok('#MT26 계산기가 있는 종목 = 계산기 줄·PC 요약 그대로 — 수량 변화 매도(종가 평균)는 덧붙이지 않는다(사용자 확정 2026-12-14 · 「11.27 매도 393주」)',
    v.mode === 'tax' && v.rows.every(r => r.src === 'tax') && v.sum.sellCount === 1 && v.sum.sellQty === 30 && v.sum.sellAvg === 7300 && v.sum.sellEst === 0 && v.sum.realized === 9000);
  const vm = M.mobileTradeView(null, marks, 9920, D);
  ok('#MT27 계산기 없는 종목도 같은 평균', vm.mode === 'mark' && vm.sum.sellCount === 2 && near(vm.sum.sellAvg, (818400 + 843200) / 165) && vm.sum.sellEst === 2);
  const rec = M.markTradeRows([{ d: '2026-12-02', side: 's', qty: 10, px: 10400 }], 9920, D);
  ok('#MT28 가격 있는 기록은 그대로(종가로 덮지 않음)', rec[0].px === 10400 && rec[0].pxSrc === '');
}
if (W) {
  const PF = [{ name: '연금', accountType: 'pension', portfolio: [], holdingSnapshots: [
    { date: '2026-11-01', kind: 'baseline', items: [{ type: 'stock', code: '490590', quantity: 100, investAmount: 1200000 }] },
    { date: '2026-11-30', kind: 'auto', items: [{ type: 'stock', code: '490590', quantity: 100, investAmount: 1200000 }] },
    { date: '2026-12-01', kind: 'auto', items: [{ type: 'stock', code: '490590', quantity: 20, investAmount: 240000 }] }] }];
  const mk = W.buildTradeMarks(PF)['490590'];
  ok('#MT29 수량 변화 깃발에 앞 기록일(p) · 창 사이 왕복에도 그대로',
    mk.length === 1 && mk[0].side === 's' && mk[0].p === '2026-11-30' && mk[0].est === 1
    && W.normalizeTradeMarks({ '490590': mk })['490590'][0].p === '2026-11-30'
    && W.normalizeTradeMarks({ X: [{ d: '2026-12-01', side: 's', qty: 1, cur: 'KRW', est: 1, p: '2026-12-05' }] }).X[0].p === undefined);
  const SH2 = read('src/components/MobileTradeSheet.tsx');
  ok('#MT30 창 — 종가 평균 단가 이름표 · 요약 「종가 평균 N건」', /r\.pxSrc === 'close'/.test(SH2) && /종가 평균 \$\{sum\.sellEst\}건/.test(SH2));
}

console.log('\n── 파트③ PC 계산기와 같은 글·식 ──');
const PC = read('src/components/KrEtfTaxMatrix.tsx');
if (M) {
  const m = PC.match(/const BASIS_SRC_SHORT = (\{[^}]*\});/);
  let pcMap = null;
  try { pcMap = m ? Function(`return (${m[1]});`)() : null; } catch { pcMap = null; }
  ok('#MT18 기준단가 출처 이름 = PC 계산기 BASIS_SRC_SHORT 와 같은 글', !!pcMap && JSON.stringify(pcMap) === JSON.stringify(M.TRADE_BASIS_SHORT));
}
ok('#MT19 PC 매수 행 식(매입금액·평가·손익·수익률)이 그대로 — 바뀌면 mobileTrades.buyPnl 도 같이',
  /const buyAmount = isBuy && buyPrice > 0 \? changeNum \* buyPrice : 0;/.test(PC) && /const buyEval = isBuy && curPrice > 0 \? changeNum \* curPrice : 0;/.test(PC)
  && /const rowProfit = buyAmount > 0 && curPrice > 0 \? buyEval - buyAmount : null;/.test(PC) && /const rowProfitRate = rowProfit !== null \? \(rowProfit \/ buyAmount\) \* 100 : null;/.test(PC));
ok('#MT20 PC 매도 행의 까닭 글이 그대로',
  /basis\.value > 0 \? '매도단가 미입력' : avgBuy\.source === 'unreliable' \? '기준단가 불확실' : '기준단가 없음'/.test(PC));

console.log('\n── 파트⑤ 과표 계산기 없는 종목(해외 등) — 이동평균 · 날짜별 평균단가 ──');
if (M) {
  // 키움 해외 GPIQ 거래내역 사진(사용자 2026-12-15) — 11/09 매수 4건 · 11/10 매수 1건 · (가상) 11/11 매도 50주 @53
  const GM = [
    { d: '2026-11-09', side: 'b', qty: 1, px: 50.5, cur: 'USD' },
    { d: '2026-11-09', side: 'b', qty: 30, px: 51.01, cur: 'USD' },
    { d: '2026-11-09', side: 'b', qty: 30, px: 51.13, cur: 'USD' },
    { d: '2026-11-09', side: 'b', qty: 89, px: 52.4, cur: 'USD' },
    { d: '2026-11-10', side: 'b', qty: 100, px: 51.05, cur: 'USD' },
    { d: '2026-11-11', side: 's', qty: 50, px: 53, cur: 'USD' },
  ];
  const OV = { accountType: 'overseas', holdingSnapshots: [
    { date: '2026-11-01', items: [{ type: 'stock', code: 'GPIQ', quantity: 2000, purchasePrice: 50 }] },
    { date: '2026-11-06', items: [{ type: 'deposit', code: '', quantity: 0 }, { type: 'stock', code: 'gpiq', quantity: 2500, purchasePrice: 51 }] },
    { date: '2026-11-09', items: [{ type: 'stock', code: 'GPIQ', quantity: 2650, purchasePrice: 51.048 }] },
  ] };
  const st = M.markLedgerStart(OV, 'GPIQ', GM);
  ok('#MT31 첫 보유 = 첫 매매 전 마지막 기록(같은 날 기록은 매매 뒤라 뺌 · 대소문자 무시) · 해외 원가 = 매입단가 × 수량',
    st && st.qty === 2500 && near(st.cost, 127500) && st.d === '2026-11-06');
  const usd = M.markLedgerStart({ accountType: 'overseas', holdingSnapshots: [{ date: '2026-11-06', items: [{ type: 'stock', code: 'GPIQ', quantity: 10, purchasePrice: 50, investAmountUsd: 480 }] }] }, 'GPIQ', GM);
  const kr = M.markLedgerStart({ accountType: 'portfolio', holdingSnapshots: [{ date: '2026-11-06', items: [{ type: 'stock', code: '069500', quantity: 10, purchasePrice: 30000, investAmount: 0 }] }] }, '069500', GM);
  ok('#MT32 원가 = 달러 원가(investAmountUsd)가 있으면 그것 · 국내 투자금액 0 이면 매입단가 × 수량',
    usd.qty === 10 && near(usd.cost, 480) && kr.qty === 10 && near(kr.cost, 300000));
  const noRec = M.markLedgerStart({ accountType: 'overseas', holdingSnapshots: [] }, 'GPIQ', GM);
  const noItem = M.markLedgerStart(OV, 'QQQI', GM);
  ok('#MT33 기록이 없거나 그 종목이 없으면 0주에서 시작 · 매매가 없으면 null',
    noRec.qty === 0 && noRec.cost === 0 && noItem.qty === 0 && noItem.d === '2026-11-06' && M.markLedgerStart(OV, 'GPIQ', []) === null);

  const v = M.mobileTradeView(null, GM, 54, null, st);
  const byKey = (d, qty) => v.rows.find((r) => r.d === d && r.qty === qty);
  const r9 = byKey('2026-11-09', 89), r10 = byKey('2026-11-10', 100), rs = byKey('2026-11-11', 50);
  ok('#MT34 날짜별 평균단가 — 11/09 매수 뒤 2,650주·평균 = (127,500 + 7,778.3) ÷ 2,650 · 11/10 뒤 2,750주·51.0485',
    v.mode === 'mark' && r9.qtyAfter === 2650 && near(r9.avgAfter, 135278.3 / 2650) && r10.qtyAfter === 2750 && near(r10.avgAfter, 140383.3 / 2750));
  ok('#MT35 매도 = 그때 평균(러닝 평균)이 기준단가 · 실현손익 = (매도단가 − 평균) × 수량 · 매도 뒤 평균은 그대로',
    rs.basisSrc === 'running' && near(rs.basis, 140383.3 / 2750) && near(rs.pnl, (53 - 140383.3 / 2750) * 50) && rs.kind === 'real'
    && near(rs.cost, 140383.3 / 2750 * 50) && rs.qtyAfter === 2700 && near(rs.avgAfter, 140383.3 / 2750));
  ok('#MT36 요약 — 실현손익·수익률 · 보유 2,700주 · 지금 평균단가 · 매수 평가손익(현재가 54)',
    near(v.sum.realized, rs.pnl) && near(v.sum.realizedRate, rs.pnl / rs.cost * 100) && v.sum.holdQty === 2700 && near(v.sum.avgNow, 140383.3 / 2750)
    && v.sum.sellExcluded === 0 && near(v.sum.buyPnl, 250 * 54 - (7778.3 + 5105)) && v.sum.buyQty === 250);
  const short = M.mobileTradeView(null, [{ d: '2026-11-11', side: 's', qty: 10, px: 53 }], 54, null, { qty: 0, cost: 0, d: '' });
  ok('#MT37 보유보다 많이 팔면 「매수 이력 부족」 · 실현손익 없음(지어내지 않음)',
    short.rows[0].reason === '매수 이력 부족' && short.rows[0].shortfall === 10 && short.rows[0].pnl === null && short.sum.realized === null && short.sum.sellExcluded === 1);
  const noCost = M.mobileTradeView(null, [{ d: '2026-11-09', side: 'b', qty: 10, px: 50 }, { d: '2026-11-11', side: 's', qty: 5, px: 53 }], 54, null, { qty: 100, cost: 0, d: '2026-11-06' });
  ok('#MT38 첫 보유의 원가를 모르면 평균·실현손익을 내지 않음(기준단가 없음)',
    noCost.rows.every((r) => r.avgAfter === null) && noCost.rows.find((r) => r.side === 's').reason === '기준단가 없음' && noCost.sum.avgNow === null);
  const noPx = M.mobileTradeView(null, [{ d: '2026-11-09', side: 'b', qty: 10, est: 1 }], 54, null, { qty: 100, cost: 5000, d: '2026-11-06' });
  ok('#MT39 단가 없는 매수(수량 변화 짐작)는 평균 그대로로 본다', noPx.rows[0].qtyAfter === 110 && near(noPx.rows[0].avgAfter, 50));
  const plain = M.mobileTradeView(null, GM, 54, null, null);
  ok('#MT40 첫 보유를 모르면(계좌 없음) 전처럼 깃발만 — 평균·실현손익 없음', plain.rows.every((r) => r.avgAfter === null && (r.side === 'b' || r.pnl === null)) && plain.sum.realized === null && plain.sum.holdQty === null);
  const t = M.taxTradeRows({ ...ROW, sortedEventsWithAvg: ROW.sortedEventsWithAvg.map((x, i) => ({ ...x, runningQty: [60, 100, 100, 70, 60, 65][i], runningBuyAvg: i < 5 ? 7076.8 : 0, buyAvgTrusted: i < 5 })) });
  ok('#MT41 과표 계산기 줄 = PC 계산기의 러닝 평균·누적 수량 그대로(믿을 수 없는 행은 null)',
    t[0].qtyAfter === 60 && t[0].avgAfter === 7076.8 && t[2].qtyAfter === 70 && t[4].avgAfter === null && t[4].qtyAfter === 65);
  const t0 = M.taxTradeRows({ ...ROW, sortedEventsWithAvg: ROW.sortedEventsWithAvg.map((x) => ({ ...x, runningQty: 0, runningBuyAvg: 7000, buyAvgTrusted: true })) });
  ok('#MT42 다 팔아 0주면 평균단가 없음', t0.every((r) => r.avgAfter === null && r.qtyAfter === 0));

  if (W) {
    // PC 해외 「매매 계산」 = buildTradeMarks(이 계좌 — 주문내역 사진의 지난 날짜 매매 trades) → markLedgerStocks
    const PF = { name: '해외', accountType: 'overseas', portfolio: [
      { id: 'd', type: 'deposit' },
      { id: 'a', type: 'stock', code: 'GPIQ', name: 'GP 나스닥100 커버드콜', quantity: 2750, currentPrice: 54, investAmountUsd: 140383.3 },
      { id: 'b', type: 'stock', code: 'SCHD', name: 'SCHD', quantity: 10, currentPrice: 28 },
    ], holdingSnapshots: [
      { date: '2026-11-06', items: [{ type: 'stock', code: 'GPIQ', name: 'GP 나스닥100 커버드콜', quantity: 2500, purchasePrice: 51 },
        { type: 'stock', code: 'QQQI', name: 'NEOS 나스닥100 인컴', quantity: 5, purchasePrice: 50 }] },
      { date: '2026-11-09', items: [{ type: 'stock', code: 'GPIQ', quantity: 2650, purchasePrice: 135278.3 / 2650 }, { type: 'stock', code: 'QQQI', quantity: 5, purchasePrice: 50 }],
        trades: [{ k: 'stock|c:GPIQ', side: 'buy', qty: 150, price: 7778.3 / 150 }] },
      { date: '2026-11-10', items: [{ type: 'stock', code: 'GPIQ', quantity: 2750, purchasePrice: 140383.3 / 2750 }, { type: 'stock', code: 'QQQI', quantity: 5, purchasePrice: 50 }],
        trades: [{ k: 'stock|c:GPIQ', side: 'buy', qty: 100, price: 51.05 }] },
      { date: '2026-11-12', items: [{ type: 'stock', code: 'GPIQ', quantity: 2750, purchasePrice: 140383.3 / 2750 }],
        trades: [{ k: 'stock|c:QQQI', side: 'sell', qty: 5, price: 52 }] },
    ] };
    const map = W.buildTradeMarks([PF]);
    const list = M.markLedgerStocks(PF, map, 'USD');
    const g = list.find((s) => s.key === 'GPIQ'), q = list.find((s) => s.key === 'QQQI');
    ok('#MT43 PC 해외 매매 계산 — 매매 있는 종목만(표 차례 → 판 종목) · 판 종목 이름은 기록에서',
      list.map((s) => s.key).join() === 'GPIQ,QQQI' && g.held && !q.held && q.name === 'NEOS 나스닥100 인컴' && g.name === 'GP 나스닥100 커버드콜');
    const g10 = g.view.rows.find((r) => r.d === '2026-11-10');
    ok('#MT44 같은 계산(markLedger) — 11/10 뒤 2,750주 · 평균 = 140,383.3 ÷ 2,750 · 지금 평균 · 현재가 = 표 현재가',
      g.view.mode === 'mark' && g10.qtyAfter === 2750 && near(g10.avgAfter, 140383.3 / 2750) && near(g.view.sum.avgNow, 140383.3 / 2750) && g.view.sum.now === 54);
    const qs = q.view.rows[0];
    ok('#MT45 판 종목 실현손익 = (52 − 50) × 5 · 보유 0주', qs.kind === 'real' && near(qs.pnl, 10) && qs.qtyAfter === 0 && q.view.sum.holdQty === 0);
    ok('#MT46 다른 통화 표시는 고르지 않음 · 계좌 없으면 빈 목록', M.markLedgerStocks(PF, map, 'KRW').length === 0 && M.markLedgerStocks(null, map, 'USD').length === 0);
  }
}

console.log('\n── 파트⑥ 계좌 화면 「매매내역」(사용자 요청 2026-12-15 — 계좌에서도 그 계좌의 매도·매수 내역) ──');
if (M) {
  // 국내 계좌: KODEX 200 = 과표 계산기 행(ROW) · 삼성전자 = 계산기 없는 종목(깃발 KRW) · 달러 깃발은 고르지 않음
  const PFK = { name: '종합', accountType: 'portfolio', portfolio: [
    { id: 'd', type: 'deposit' },
    { id: 'a', type: 'stock', code: '005930', name: '삼성전자', quantity: 5, currentPrice: 71000 },
    { id: 'b', type: 'stock', code: '069500', name: 'KODEX 200 표', quantity: 65, currentPrice: 7150 },
  ], holdingSnapshots: [] };
  const taxRow = { ...ROW, stock: { code: '069500', name: 'KODEX 200' } };
  const marks = {
    '069500': [{ d: '2026-11-18', side: 'b', qty: 999, px: 1, cur: 'KRW' }],   // 계산기 행이 있으면 깃발은 쓰지 않음
    '005930': [{ d: '2026-11-01', side: 'b', qty: 10, px: 70000, cur: 'KRW' }, { d: '2026-11-15', side: 's', qty: 5, px: 72000, cur: 'KRW' },
      { d: '2026-11-16', side: 'b', qty: 3, px: 50, cur: 'USD' }],
  };
  const v = M.acctTradeView(PFK, [taxRow], marks, 'KRW');
  const one = M.mobileTradeView(taxRow, marks['069500'], 7150, null, null);
  ok('#MT52 종목 = 계산기 행 ∪ 깃발 · 표 차례 · 계산기 종목 이름은 계산기 행 · 종목마다 종목 차트와 같은 mobileTradeView',
    v.stocks.map((x) => x.key).join() === '005930,069500' && v.stocks[1].name === 'KODEX 200' && v.stocks[0].name === '삼성전자'
    && v.stocks[1].view.mode === 'tax' && v.stocks[0].view.mode === 'mark' && JSON.stringify(v.stocks[1].view.sum) === JSON.stringify(one.sum));
  ok('#MT53 줄 = 계좌 전체 최근이 위(일자 없는 줄은 맨 아래) · 같은 날 매도 위 · uid = 종목|줄 · 달러 깃발 없음',
    v.rows.map((r) => r.d).join() === '2026-12-05,2026-12-02,2026-11-20,2026-11-18,2026-11-15,2026-11-01,'
    && v.rows.every((r) => r.uid === `${r.stock}|${r.key}`) && !v.rows.some((r) => r.qty === 3 || r.qty === 999)
    && v.rows.length === v.stocks.reduce((a, x) => a + x.view.rows.length, 0));
  const ms = v.rows.find((r) => r.stock === '005930' && r.side === 's');
  ok('#MT54 달 묶음 = 그 달 실현손익 합(매도 줄 pnl) · 일자 없음 = 빈 달',
    v.months.map((m) => m.ym).join() === '2026-12,2026-11,' && near(v.months[0].realized, 9000) && near(v.months[1].realized, ms.pnl) && v.months[2].realized === null);
  ok('#MT55 요약 = 종목 요약 합(건수 · 실현손익 = 계산기 매도 요약 그대로 + 깃발 종목) · 수익률 분모 = 같은 매도 줄 매입원가',
    v.sum.buyCount === v.stocks[0].view.sum.buyCount + one.sum.buyCount && v.sum.sellCount === v.stocks[0].view.sum.sellCount + one.sum.sellCount
    && near(ms.pnl, 10000) && near(v.sum.realized, 9000 + 10000) && near(v.sum.realizedRate, 19000 / (210000 + 350000) * 100)
    && near(v.sum.buyAmt, 427680 + 280000 + 700000) && near(v.sum.sellAmt, 219000 + 360000));
  const ov = M.acctTradeView({ accountType: 'overseas', portfolio: [] }, [], marks, 'USD');
  ok('#MT56 해외 = 달러 깃발만 · 매매 없으면 빈 화면 · 계좌 없으면 빈 화면',
    ov.stocks.length === 1 && ov.rows.length === 1 && ov.rows[0].qty === 3 && M.acctTradeView(PFK, [], {}, 'KRW').rows.length === 0
    && M.acctTradeView(null, [taxRow], marks, 'KRW').rows.length === 0 && M.acctTradeView(PFK, [], {}, 'KRW').sum.realized === null);
  // 계산기 행은 있는데 매매가 0건(국내 일반 주식 — 계산기 종목 목록에 들지만 과표 매매가 없다) → 깃발 + markLedger(첫 보유를 넘긴다)
  const PFS = { ...PFK, holdingSnapshots: [{ date: '2026-10-30', items: [{ type: 'stock', code: '005930', quantity: 0 }] }] };
  const emptyRow = { stock: { code: '005930', name: '삼성전자' }, sortedEventsWithAvg: [], curPrice: 71000 };
  const ve = M.acctTradeView(PFS, [taxRow, emptyRow], marks, 'KRW');
  const se = ve.rows.find((r) => r.stock === '005930' && r.side === 's');
  const ce = M.mobileTradeView(emptyRow, marks['005930'].filter((m) => m.cur === 'KRW'), 71000, null, M.markLedgerStart(PFS, '005930', marks['005930']));
  ok('#MT56b 계산기 행에 매매가 0건이면 깃발 줄도 실현손익(이동평균) — (72,000 − 70,000) × 5 · 종목 차트 「매매 내역」과 같은 값',
    ve.stocks[0].view.mode === 'mark' && se && se.kind === 'real' && near(se.pnl, 10000) && se.qtyAfter === 5 && near(se.avgAfter, 70000)
    && near(ve.sum.realized, 19000) && JSON.stringify(ce.sum) === JSON.stringify(ve.stocks[0].view.sum));
}

console.log('\n── 파트④ 화면 배선 ──');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const MSC = strip(read('src/components/MobileStockChart.tsx')), SH = strip(read('src/components/MobileTradeSheet.tsx')), TM = strip(read('src/components/TradeMarks.tsx'));
ok('#MT21 종목 차트 = 이 계좌 과표 계산기(taxCalcStocks · buildTaxStockRows — PC와 같은 함수) → mobileTradeView · 국내만',
  /import \{ taxCalcStocks, buildTaxStockRows \} from '\.\/KrEtfTaxMatrix';/.test(MSC) && /import \{ mobileTradeView, tradeFocusKeys, markLedgerStart \} from '\.\.\/mobileTrades';/.test(MSC)
  && /const st = acct && market === 'kr' \? taxCalcStocks\(acct\)\.find\(\(s\) => String\(s\.code\) === String\(code\)\) : null;/.test(MSC)
  && /row = st \? buildTaxStockRows\(acct, \[st\], \[\]\)\[0\] \|\| null : null;/.test(MSC)
  && /const mk = tradeMarksFor\(trades, code, market\);/.test(MSC) && /return mobileTradeView\(row, mk, price, daily, markLedgerStart\(acct, code, mk\)\);/.test(MSC) && /\}, \[trade, acct, code, market, trades, price, daily\]\);/.test(MSC));
ok('#MT22 깃발 창의 수량 → 매매 내역 창(onQty) · 뒤로 가기 = 창 먼저(backRef)',
  /onQty=\{noTrade \? null : \(m\) => \{ setTrade\(\{ m \}\); setPop\(null\); \}\}/.test(MSC) && /<MobileTradeSheet C=\{C\} name=\{name\}/.test(MSC)
  && /backRef\.current = \(\) => \{ if \(trade\) \{ setTrade\(null\); return true; \} if \(menuOpen\) \{ setMenuOpen\(false\); return true; \} return false; \};/.test(MSC)
  && /export function TradeMarkPop\(\{ pop, onClose, acct = true, onQty = null \}\)/.test(TM) && /onClick=\{\(\) => onQty\(m\)\}/.test(TM));
ok('#MT23 매매 내역 창 = 보여 주기만(서버·저장 없음) · 금액 가리기는 MASK',
  !/fetch\(|localStorage|sessionStorage|saveDriveFile/.test(SH) && /hideAmounts/.test(SH) && /MASK/.test(SH) && /import \{ MASK \} from '\.\.\/mobileView';/.test(SH)
  && !/(['"`])(?:[^'"`\n]*\s)?(?:bg|text|border)-\$\{/.test(SH));

const DST = strip(read('src/components/DividendSummaryTable.tsx')), OTL = strip(read('src/components/OverseasTradeLedger.tsx'));
ok('#MT47 휴대폰 매매 내역 창 — 줄마다 평균단가(avgAfter) · 펼침 「매매 뒤 보유·평균단가」 · 보유 칸 평균(avgNow) · 계산기 없는 종목도 실현·평가손익 머리',
  /r\.avgAfter != null && \(/.test(SH) && /평균단가 \{price\(r\.avgAfter\)\}/.test(SH) && /detail\('매매 뒤 평균단가', price\(r\.avgAfter\)\)/.test(SH)
  && /detail\('매매 뒤 보유', qty\(r\.qtyAfter\)\)/.test(SH) && /sum\.avgNow != null && \{ t: `평균 \$\{price\(sum\.avgNow\)\}` \}/.test(SH)
  && /const top = sum\.realized != null/.test(SH));
ok('#MT48 휴대폰 종목 차트 — 매매가 있으면 「매매 내역」 단추(깃발 없이 바로 창)',
  /const marksAll = useMemo\(\(\) => tradeMarksFor\(trades, code, market\), \[trades, code, market\]\);/.test(MSC)
  && /marksAll\.length > 0 && !noTrade && \(/.test(MSC) && /aria-label="매매 내역"[^>]*onClick=\{\(\) => \{ setTrade\(\{ m: null \}\); setPop\(null\); \}\}/.test(MSC));
ok('#MT49 PC 해외 계좌 분배금 현황 「매매 계산」 탭 = OverseasTradeLedger(markLedgerStocks · buildTradeMarks — 휴대폰과 같은 함수)',
  /import OverseasTradeLedger from '\.\/OverseasTradeLedger';/.test(DST)
  && /const tradeTabOn = !compact && nonGoldPortfolios\.length === 1 && nonGoldPortfolios\[0\]\?\.accountType === 'overseas';/.test(DST)
  && /\{activeTab === 'trade' && tradeTabOn && \(/.test(DST) && /<OverseasTradeLedger portfolio=\{nonGoldPortfolios\[0\]\} \/>/.test(DST)
  && /markLedgerStocks\(portfolio, buildTradeMarks\(\[\{ \.\.\.portfolio, isTest: false \}\]\), 'USD'\)/.test(OTL)
  && /import \{ markLedgerStocks, TRADE_BASIS_SHORT \} from '\.\.\/mobileTrades';/.test(OTL)
  && !/fetch\(|localStorage|sessionStorage|saveDriveFile/.test(OTL) && !/(['"`])(?:[^'"`\n]*\s)?(?:bg|text|border)-\$\{/.test(OTL));
ok('#MT50 PC 계좌 차트 — 해외 계좌도 비교 종목 매입가 점선·매수▲매도▼ = 달러(us)',
  /compAvgLines\(finalChartData, compStocks, compHoldings, isOverseas \? 'us' : 'kr', leftLevelKeys\)/.test(strip(read('src/components/PortfolioChart.tsx')))
  && /compTradeDots\(finalChartData, compStocks, compTrades, isOverseas \? 'us' : 'kr'\)/.test(strip(read('src/components/PortfolioChart.tsx'))));
const MAT = strip(read('src/components/MobileAcctTrades.tsx')), MV = strip(read('src/components/MobileView.tsx'));
const skipOf = (src, name) => { const m = src.match(new RegExp(`const ${name} = \\[([^\\]]*)\\];`)); return m ? m[1].replace(/\s/g, '') : null; };
ok('#MT57 계좌 「매매내역」 단추를 두지 않는 계좌 = 깃발 기록을 만들지 않는 계좌(watchlistChart HOLD_SKIP_ACCOUNTS와 같은 목록)',
  !!skipOf(read('src/mobileTrades.ts'), 'ACCT_TRADE_SKIP') && skipOf(read('src/mobileTrades.ts'), 'ACCT_TRADE_SKIP') === skipOf(read('src/watchlistChart.ts'), 'HOLD_SKIP_ACCOUNTS'));
ok('#MT58 계좌 매매내역 화면 = 이 계좌 과표 계산기(PC와 같은 함수 · 해외는 []) → acctTradeView · 줄을 누르면 그 종목 「매매 내역」 창(같은 MobileTradeSheet) · 보여 주기만',
  /import \{ taxCalcStocks, buildTaxStockRows \} from '\.\/KrEtfTaxMatrix';/.test(MAT)
  && /const taxRows = us \? \[\] : buildTaxStockRows\(acct, taxCalcStocks\(acct\), \[\]\);/.test(MAT)
  && /return acctTradeView\(acct, taxRows, trades \|\| \{\}, us \? 'USD' : 'KRW'\);/.test(MAT)
  && /onClick=\{\(\) => setSel\(\{ key: r\.stock, focus: \[r\.key\] \}\)\}/.test(MAT) && /<MobileTradeSheet C=\{C\} name=\{selStock\.name\}/.test(MAT)
  && /backRef\.current = \(\) => \{ if \(sel\) \{ setSel\(null\); return true; \} return false; \};/.test(MAT)
  && !/fetch\(|localStorage|sessionStorage|saveDriveFile/.test(MAT) && /import \{ MASK \} from '\.\.\/mobileView';/.test(MAT) && /hideAmounts \? MASK/.test(MAT)
  && !/(['"`])(?:[^'"`\n]*\s)?(?:bg|text|border)-\$\{/.test(MAT) && !/new Intl\.NumberFormat/.test(MAT.split('export default function')[1] || ''));
ok('#MT59 휴대폰 계좌 화면 「매매내역」 단추(깃발 계좌만) → MobileAcctTrades(이 계좌 · App activeTrades) · 뒤로 가기 기록 한 칸',
  /^import MobileAcctTrades from '\.\/MobileAcctTrades';$/m.test(read('src/components/MobileView.tsx')) && /^import \{ ACCT_TRADE_SKIP \} from '\.\.\/mobileTrades';$/m.test(read('src/components/MobileView.tsx'))
  && /const canAcctTrade = !showDashboard && !ACCT_TRADE_SKIP\.includes\(activeAccountType\);/.test(MV)
  && /data-acct-btn="trade" onClick=\{\(\) => openAcctView\('trade'\)\}/.test(MV)
  && /<MobileAcctTrades C=\{C\} hideAmounts=\{hideAmounts\} acct=\{acctPf\} name=\{activeTitle\} trades=\{trades\} onClose=\{closeAcctView\} backRef=\{acctBackRef\}\s+onPatch=\{onPatchAcct \? \(fn\) => onPatchAcct\(acctPf\.id, fn\) : null\}\s+onFixPhoto=\{[^}]*\} \/>/.test(MV)
  && /const acctPf = !showDashboard && acctView \? \(\(portfolios \|\| \[\]\)\.find\(\(p\) => p && p\.id === activePortfolioId\) \|\| null\) : null;/.test(MV));
if (W) {
  const PF2 = { name: '해외', accountType: 'overseas', portfolio: [{ type: 'stock', code: 'GPIQ', quantity: 10, investAmountUsd: 500 }],
    holdingSnapshots: [{ date: '2026-11-09', items: [{ type: 'stock', code: 'GPIQ', quantity: 10, purchasePrice: 50 }], trades: [{ k: 'stock|c:GPIQ', side: 'buy', qty: 10, price: 50 }] }] };
  const h = W.holdingsFor(W.buildHoldings([PF2]), 'GPIQ', 'us'), mk = W.tradeMarksFor(W.buildTradeMarks([PF2]), 'GPIQ', 'us');
  ok('#MT51 해외 계좌 매입가·매매 표시 = USD(달러 차트에만)', h.length === 1 && near(h[0].avg, 50) && h[0].cur === 'USD' && mk.length === 1 && mk[0].cur === 'USD'
    && W.tradeMarksFor(W.buildTradeMarks([PF2]), 'GPIQ', 'kr').length === 0);
  // 매매 기록(tradeLog — 주문내역 사진의 매매, 계좌 수량을 바꾸지 않는다 · 사용자 신고 2026-12-15)도 깃발·매매 내역에 나온다
  const PF3 = { name: '해외', accountType: 'overseas', portfolio: [{ type: 'stock', code: 'GPIQ', quantity: 10, investAmountUsd: 500 }],
    holdingSnapshots: [{ date: '2026-11-09', items: [{ type: 'stock', code: 'GPIQ', quantity: 10, purchasePrice: 50 }] }],
    tradeLog: [{ id: 'a', d: '2026-11-20', k: 'stock|c:GPIQ', side: 'buy', qty: 3, price: 52, src: 'photo' }, { id: 'b', d: '2026-11-25', k: 'stock|c:GPIQ', side: 'sell', qty: 2, price: 55, src: 'photo' }] };
  const mk3 = W.tradeMarksFor(W.buildTradeMarks([PF3]), 'GPIQ', 'us');
  ok('#MT60 매매 기록(tradeLog)도 깃발 — 11/20 매수 3 @52 · 11/25 매도 2 @55 · 계좌 수량 10 그대로(추정 깃발 없음)',
    mk3.length === 2 && mk3[0].d === '2026-11-20' && mk3[0].side === 'b' && near(mk3[0].qty, 3) && near(mk3[0].px, 52) && !mk3[0].est
    && mk3[1].side === 's' && near(mk3[1].qty, 2) && near(mk3[1].px, 55) && PF3.portfolio[0].quantity === 10);
  const PF4 = { ...PF3, tradeLog: [...PF3.tradeLog, { id: 'c', d: '2026-11-21', k: 'stock|c:GPIQ', side: 'buy', qty: 1, price: 50, del: 1 }] };
  ok('#MT61 지운 매매 기록(del)은 깃발에 없음', W.tradeMarksFor(W.buildTradeMarks([PF4]), 'GPIQ', 'us').length === 2);
  // 사용자 신고 2026-12-18 — 매매 뒤 보유 5,471주 ≠ 실제 2,813주(보유 기록 매매 2,643주 + 수량 변화 짐작 15주가 사진 매매와 겹침)
  const PF5 = { name: '해외', accountType: 'overseas', portfolio: [{ type: 'stock', code: 'GPIQ', quantity: 2813, investAmountUsd: 140000 }],
    holdingSnapshots: [
      { date: '2026-11-06', items: [{ type: 'stock', code: 'GPIQ', quantity: 2648, investAmountUsd: 132400 }] },
      { date: '2026-11-10', items: [{ type: 'stock', code: 'GPIQ', quantity: 2798, investAmountUsd: 140000 }], trades: [{ k: 'stock|c:GPIQ', side: 'buy', qty: 2643, price: 51.38 }] },
      { date: '2026-11-18', kind: 'auto', items: [{ type: 'stock', code: 'GPIQ', quantity: 2813, investAmountUsd: 140771 }] }],
    tradeLog: [{ id: 'a', d: '2026-11-09', k: 'stock|c:GPIQ', side: 'buy', qty: 150, price: 51.86, src: 'photo' }, { id: 'b', d: '2026-11-19', k: 'stock|c:GPIQ', side: 'buy', qty: 15, price: 51.42, src: 'photo' }] };
  const mk5 = W.tradeMarksFor(W.buildTradeMarks([PF5]), 'GPIQ', 'us');
  ok('#MT63 사진 매매 기간(11/09~11/19)은 사진 기록만 — 보유 기록 매매 2,643주·수량 변화 짐작 없음', mk5.length === 2 && mk5.every((m) => !m.est) && near(mk5[0].qty, 150) && near(mk5[1].qty, 15));
  const st5 = M.markLedgerStart(PF5, 'GPIQ', mk5);
  const v5 = M.mobileTradeView(null, mk5, 51.81, null, st5);
  const last5 = [...v5.rows].sort((a, b) => b.d.localeCompare(a.d))[0];
  ok('#MT64 매매 뒤 보유는 실제 계좌 수량에 맞춤 — 첫 보유 = 2,813 − 165 = 2,648 · 마지막 2,813주 · 계좌 수량 그대로', near(st5.qty, 2648) && near(last5.qtyAfter, 2813) && PF5.portfolio[0].quantity === 2813);
  const over = M.markLedgerStart({ ...PF5, portfolio: [{ type: 'stock', code: 'GPIQ', quantity: 100, investAmountUsd: 5000 }] }, 'GPIQ', mk5);
  ok('#MT65 순매수가 실제 수량보다 많으면 0에서 시작 · 남는 수량 gap', over.qty === 0 && near(over.gap, 65));
}
ok('#MT62 「매매내역」 맨 위 = 지난 보유 기록 바로잡기 카드(PhotoTradeFixCard — 누를 때만 onPatch) · App onPatchAcct = 그 계좌만',
  /^import PhotoTradeFixCard from '\.\/PhotoTradeFixCard';$/m.test(read('src/components/MobileAcctTrades.tsx'))
  && /<PhotoTradeFixCard C=\{C\} acct=\{acct\} us=\{us\} hideAmounts=\{hideAmounts\} onPatch=\{onPatch\} \/>/.test(read('src/components/MobileAcctTrades.tsx'))
  && /onPatchAcct=\{\(pid, fn\) => setPortfolios\(prev => prev\.map\(p => \(p\.id !== pid \? p : fn\(p\)\)\)\)\}/.test(read('src/App.tsx'))
  && /onClick=\{apply\}/.test(read('src/components/PhotoTradeFixCard.tsx')));

console.log(`\n${fail ? '❌' : '✅'} verify:mobile-trades — ${pass} 통과 / ${fail} 실패`);
process.exit(fail ? 1 : 0);
