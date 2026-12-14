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

console.log('\n── 파트④ 화면 배선 ──');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const MSC = strip(read('src/components/MobileStockChart.tsx')), SH = strip(read('src/components/MobileTradeSheet.tsx')), TM = strip(read('src/components/TradeMarks.tsx'));
ok('#MT21 종목 차트 = 이 계좌 과표 계산기(taxCalcStocks · buildTaxStockRows — PC와 같은 함수) → mobileTradeView · 국내만',
  /import \{ taxCalcStocks, buildTaxStockRows \} from '\.\/KrEtfTaxMatrix';/.test(MSC) && /import \{ mobileTradeView, tradeFocusKeys \} from '\.\.\/mobileTrades';/.test(MSC)
  && /const st = acct && market === 'kr' \? taxCalcStocks\(acct\)\.find\(\(s\) => String\(s\.code\) === String\(code\)\) : null;/.test(MSC)
  && /row = st \? buildTaxStockRows\(acct, \[st\], \[\]\)\[0\] \|\| null : null;/.test(MSC)
  && /return mobileTradeView\(row, tradeMarksFor\(trades, code, market\), price, daily\);/.test(MSC) && /\}, \[trade, acct, code, market, trades, price, daily\]\);/.test(MSC));
ok('#MT22 깃발 창의 수량 → 매매 내역 창(onQty) · 뒤로 가기 = 창 먼저(backRef)',
  /onQty=\{\(m\) => \{ setTrade\(\{ m \}\); setPop\(null\); \}\}/.test(MSC) && /<MobileTradeSheet C=\{C\} name=\{name\}/.test(MSC)
  && /backRef\.current = \(\) => \{ if \(trade\) \{ setTrade\(null\); return true; \} return false; \};/.test(MSC)
  && /export function TradeMarkPop\(\{ pop, onClose, acct = true, onQty = null \}\)/.test(TM) && /onClick=\{\(\) => onQty\(m\)\}/.test(TM));
ok('#MT23 매매 내역 창 = 보여 주기만(서버·저장 없음) · 금액 가리기는 MASK',
  !/fetch\(|localStorage|sessionStorage|saveDriveFile/.test(SH) && /hideAmounts/.test(SH) && /MASK/.test(SH) && /import \{ MASK \} from '\.\.\/mobileView';/.test(SH)
  && !/(['"`])(?:[^'"`\n]*\s)?(?:bg|text|border)-\$\{/.test(SH));

console.log(`\n${fail ? '❌' : '✅'} verify:mobile-trades — ${pass} 통과 / ${fail} 실패`);
process.exit(fail ? 1 : 0);
