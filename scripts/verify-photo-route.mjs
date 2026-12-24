#!/usr/bin/env node
// 사진 맞추기 창 — 어떤 사진이든 알아보고 그 카드에 넣기 검증.   실행: npm run verify:photo-route
//
// 발단(사용자 2026-12-03): "핸드폰 모드에서 카메라 버튼을 누르고 사진을 넣으면 포트폴리오 테이블 종목에 수량 투자금액은 물론이고
//   분배금 이력, 예수금 사진등 계좌에 해당하는 어떤 사진을 넣어도 각 카드에 맞게 적용 — 사진을 구분하지 않고 넣어도 분석해서 해당 카드에".
// 구성 ①  src/photoRoute.ts·tradeOcr·tradePhoto·holdingsPhoto 직접 import — 사진 글자 인식 결과는 verify-trade-ocr.mjs의 FX 고정본
//        (학습 사이트 PP-OCRv5가 사용자 사진과 같은 배치의 화면을 실제로 읽은 결과)을 그대로 읽어 쓴다(같은 사진 · 미러 아님).
// 구성 ②  배선 — 사진 맞추기 창·App·분배금 현황·주문내역 창이 같은 함수를 쓰는지.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const ok = (label, cond) => { if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`); } };
const eq = (label, a, b) => ok(`${label} (${JSON.stringify(a)} === ${JSON.stringify(b)})`, JSON.stringify(a) === JSON.stringify(b));
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

// 사진 글자 인식 고정본 — verify-trade-ocr.mjs의 `const FX… = {…};` 줄들
const FX = {};
for (const m of read('scripts/verify-trade-ocr.mjs').matchAll(/^const (FX\d*) = (\{.*\});\s*$/gm)) Object.assign(FX, JSON.parse(m[2]));
const L = (k) => FX[k].map(([text, conf, x0, y0, x1, y1]) => ({ text, conf, x0, y0, x1, y1 }));
const TODAY = '2026-11-26';
const CANDS = [{ code: '0043B0', name: 'TIGER 머니마켓액티브' }, { code: '0177R0', name: 'TIGER 반도체TOP10커버드콜액티브' }, { code: '0190G0', name: 'KODEX 반도체타겟위클리커버드콜' }];

console.log('\n── 파트① 갈 곳·넣기 (직접 import) ──');
let R = null, O = null, P = null, HP = null, U = null, B0 = null;
try {
  R = await import(pathToFileURL(join(ROOT, 'src/photoRoute.ts')).href);
  O = await import(pathToFileURL(join(ROOT, 'src/tradeOcr.ts')).href);
  P = await import(pathToFileURL(join(ROOT, 'src/tradePhoto.ts')).href);
  HP = await import(pathToFileURL(join(ROOT, 'src/holdingsPhoto.ts')).href);
  U = await import(pathToFileURL(join(ROOT, 'src/utils.ts')).href);
  B0 = await import(pathToFileURL(join(ROOT, 'src/etfBrand.ts')).href);
} catch (e) {
  if (e && e.code === 'ERR_UNKNOWN_FILE_EXTENSION') console.log('  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 파트①을 건너뜁니다.');
  else { fail++; console.log(`  ✗ 모듈 로드 실패 — ${e && (e.code || e.message)}`); }
}
if (R && O && P && HP && U && B0) {
  ok('#R0 고정본 사진 27장을 읽었다', Object.keys(FX).length >= 27);
  // ── 사진 한 장의 갈 곳(실제 사진 글자 인식 결과) ──
  const kindOf = (k) => {
    const r = R.photoRouteOf(L(k), CANDS, TODAY);
    if (r.kind !== 'other') return r.kind;
    const o = r.other;
    return o.usDivs.length ? 'usDivs' : o.trades ? 'trades' : o.divs.length ? 'divs' : o.divNoName ? 'divNoName' : o.tax ? 'tax' : 'other?';
  };
  const WANT = {
    hold: 'holdings', mirae_card1: 'holdings', mirae_card2: 'holdings', mirae_fund: 'holdings', mirae_dc_cards: 'holdings', kw_hold_usd: 'holdings', kw_hold_krw: 'holdings', kw_hold_krw_real: 'holdings',
    kw_cash: 'cash', kw_cash2: 'cash', kw_fx: 'cash', mirae_cash_detail: 'cash', mirae_cash_dc: 'cash', mirae_cash_order: 'cash',
    mirae_div_p1: 'divs', mirae_div_p3: 'divNoName',
    mock: 'trades', mock2: 'trades', kw_trades: 'trades', mirae_orders_rise: 'trades', mirae_orders_kodex: 'trades',
    tax: 'tax', tax2: 'tax', kw_div_us: 'usDivs', kw_divt1: 'usDivs', kw_divt2: 'usDivs', kw_divt3: 'usDivs',
  };
  eq('#R1 화면 종류 — 잔고 8 · 예수금 6(키움 환전하기 포함) · 분배금 입금 · 종목명 칸 없는 분배금 · 주문·체결내역 5 · 과표 2 · 키움 미국 배당 상세 · 키움 해외배당 표 3장', Object.keys(WANT).map(k => [k, kindOf(k)]), Object.entries(WANT));
  eq('#R2 예수금 상세 창(popup) 뒤의 잔고 표는 보유 종목이 아니다 · 주문 화면의 「매수가능금액」은 매매가 아니라 예수금', [R.photoRouteOf(L('mirae_cash_dc'), CANDS, TODAY).cash?.krw, R.photoRouteOf(L('mirae_cash_order'), CANDS, TODAY).cash?.krw, R.photoRouteOf(L('mirae_cash_order'), CANDS, TODAY).other], [10596, 10596, null]);
  eq('#R2b 키움 해외 예수금(사용자 사진 2026-12-04) — 예수금 화면으로 가고 달러 = 외화 주문가능금액 1,533.66(외화예수금 1,823.32 아님) · 원화 10원 · 분배금·매매로 읽지 않음',
    [R.photoRouteOf(L('kw_cash2'), CANDS, TODAY).cash?.usd, R.photoRouteOf(L('kw_cash2'), CANDS, TODAY).cash?.krw, R.otherPhotoOf(L('kw_cash2'), CANDS, TODAY)], [1533.66, 10, null]);
  eq('#R3 잔고 화면은 잔고(분배금·매매로 읽지 않음) · 잔고 밖 화면은 otherPhotoOf가 null이 아님', [R.otherPhotoOf(L('hold'), CANDS, TODAY) === null || R.photoRouteOf(L('hold'), CANDS, TODAY).kind === 'holdings', R.otherPhotoOf(L('kw_cash'), CANDS, TODAY), R.otherPhotoOf(L('mirae_div_p1'), CANDS, TODAY).divs.length], [true, null, 2]);

  // ── 주문·체결내역 → 지난 날짜 매매(주문내역 사진 창과 같은 함수) ──
  const mk = (tq, kq) => [{ id: 'd', type: 'deposit', depositAmount: 2534 },
    { id: 'm', type: 'stock', code: '0043B0', name: 'TIGER 머니마켓액티브', quantity: 25, investAmount: 2603675 },
    { id: 't', type: 'stock', code: '0177R0', name: 'TIGER 반도체TOP10커버드콜액티브', quantity: tq, investAmount: 113049394 },
    { id: 'k', type: 'stock', code: '0190G0', name: 'KODEX 반도체타겟위클리커버드콜', quantity: kq, investAmount: 82781906 }];
  const acct = (tq, kq) => { const live = mk(tq, kq); return { id: 'p', accountType: 'portfolio', baselineDate: '2026-10-28', holdingSnapshots: [{ date: '2026-11-06', kind: 'auto', items: U.snapshotItemsFromPortfolio(live) }], portfolio: live }; };
  const perT = ['mock', 'mock2'].map(k => R.photoRouteOf(L(k), CANDS, TODAY).other.trades);
  const holds = O.parseOcrHoldings(L('hold'), CANDS).holds;
  const p0 = acct(10885, 10527);
  const noClose = () => 0;
  const tp = R.ocrTradePlan(p0, perT, holds, noClose, { today: TODAY });
  const logOf = (p) => (p.tradeLog || []).map(e => [e.d, e.code, e.side, e.qty, Math.round(e.price * 100) / 100]).sort();
  eq('#R4 주문내역 2장 + 잔고 1장 — 읽은 매매 7묶음을 모두 매매 내역에 기록(⚠️ 2026-12-15 — 매매 기록은 매매 내역에만 · 잔고 기준으로 고르지 않음)',
    [tp.apply.length, tp.out.applied, tp.out.results.map(r => r.status), tp.anchors], [7, 7, ['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok'], []]);
  // 종전 사슬(검수 → 기록)과 같은 매매 내역
  const { okText } = O.splitOcrTrades(O.checkOcrTrades(O.guessOcrCodes(O.mergeOcrPhotos(perT), HP.syncCandidates(p0.portfolio), noClose), noClose));
  const groups = P.groupTrades(P.parseTradeText(okText, TODAY).rows);
  const out0 = P.runTradePhoto(p0, groups, { accountType: 'portfolio', cashOn: false, today: TODAY });
  eq('#R5 ocrTradePlan = 검수 → 기록 사슬과 같은 매매 내역', [logOf(tp.out.next), tp.out.applied], [logOf(out0.next), out0.applied]);
  const next = P.runTradePhoto(p0, tp.apply, { ...tp.opts, accountType: p0.accountType }).next;
  const q = (c) => next.portfolio.find(i => i.code === c).quantity;
  eq('#R6 ⚠️ 기록한 뒤에도 계좌 표 수량·예수금 그대로(10,885 · 10,527 · 2,534) · 보유 기록도 그대로', [q('0177R0'), q('0190G0'), next.portfolio.find(i => i.type === 'deposit').depositAmount, next.holdingSnapshots === p0.holdingSnapshots], [10885, 10527, 2534, true]);
  const hplan = HP.planHoldingsSync(HP.parseHoldingsText(holds.map(O.ocrHoldLine).join('\n')), next.portfolio, { keepUnseen: true });
  eq('#R7 계좌 수량은 같은 묶음의 잔고 사진이 맞춘다(10,885 → 10,835 · 10,527 → 10,127 — 매매 기록과 겹쳐 두 번 빼지 않음)',
    hplan.rows.filter(r => r.code === '0177R0' || r.code === '0190G0').map(r => [r.code, r.before.qty, r.after.qty]), [['0177R0', 10885, 10835], ['0190G0', 10527, 10127]]);
  const tpNo = R.ocrTradePlan(acct(10820, 10134), perT, [], noClose, { today: TODAY });
  eq('#R8 잔고 사진이 없으면 읽은 매매 모두(같은 날·같은 구분 합침 = 7묶음) — 이미 넣은 매매는 runTradePhoto가 가린다', [tpNo.apply.length, tpNo.anchors.length], [7, 0]);
  const far = R.ocrTradePlan(p0, perT, holds, (c, d) => (d === '2026-11-24' ? 5000 : 0), { today: TODAY });
  eq('#R9 그날 종가와 먼 체결가 = 확인 필요(넣지 않고 결과 표에 「check」)', [far.checks.length, far.out.results.filter(r => r.status === 'check').length, far.apply.some(g => g.date === '2026-11-24')], [2, 2, false]);
  const cm = R.closeOfMap({ A: { '2026-11-24': { close: 7490 } }, B: { '2026-11-24': 6160 } });
  eq('#R10 종가 표 — {close} · 숫자 · 없음 0', [cm('A', '2026-11-24'), cm('B', '2026-11-24'), cm('C', '2026-11-24'), R.closeOfMap(null)('A', 'x')], [7490, 6160, 0, 0]);

  // ── 분배금 입금 → 분배금 현황 ──
  const da = {
    id: 'a', accountType: 'portfolio',
    portfolio: [{ id: 'd', type: 'deposit', depositAmount: 1 }, { id: 'x', type: 'stock', code: '091160', name: 'KODEX 반도체' }, { id: 'y', type: 'stock', code: '0190g0', name: 'KODEX 반도체타겟위클리커버드콜' },
      { id: 'z', type: 'stock', code: '0043B0', name: 'TIGER 머니마켓액티브' }, { id: 'z2', type: 'stock', code: '0043B0', name: 'TIGER 머니마켓액티브' }, { id: 'u', type: 'stock', code: 'AAPL', name: '애플' },
      { id: 'f', type: 'fund', code: '', name: '펀드' }, { id: 'c', type: 'stock', code: '005930', name: '현금', isManualCash: true }],
    actualDividend: { '0043B0': { '2026-11': 60060 } }, dividendTaxAmounts: { '0043B0': { '2026-11': 1740 } },
  };
  eq('#R11 분배금 후보 = 이 계좌 국내 주식 행(6자리 · 대문자 · 같은 코드 한 번 · 해외·펀드·예수금·현금 행 빼기)', R.divCandsOf(da).map(c => [c.pid, c.code]), [['a', '091160'], ['a', '0190G0'], ['a', '0043B0']]);
  const seenYear = [];
  const exYmOf = (pf, code, date, year) => { seenYear.push([pf && pf.id, year]); return `${year}-${date.slice(5, 7) === '01' ? '12' : String(Number(date.slice(5, 7)) - 1).padStart(2, '0')}`; };
  let live = da;
  const opts = R.divPhotoOpts(() => live, exYmOf, 2026);
  const dRows = R.photoRouteOf(L('mirae_div_p1'), CANDS, TODAY).other.divs;
  const plan = R.planDivRows([...dRows, { date: '2025-12-02', name: '미래에셋 TIGER 머니마켓액티브', gross: 100, tax: 0, net: 100, conf: 1, kind: '' }], da, opts);
  eq('#R12 거래내역 분배금 사진 → 계좌 종목(잘린 이름 = 그 이름으로 시작하는 종목) · 저장 키 = 지급일의 배당락월 · 이미 같은 값 · 지난 해는 year',
    plan.map(r => [r.status, r.code || null, r.exYm || null]), [['set', '0190G0', '2026-11'], ['same', '0043B0', '2026-11'], ['year', '0043B0', null]]);
  eq('#R13 저장 키는 그 계좌·그 지급일의 해로 묻는다', seenYear.every(([id, y]) => id === 'a' && y === 2026), true);
  eq('#R14 넣을 차례 = set 이고 아직 안 넣은 줄 · 넣은 줄', [R.divTodo(plan).map(x => x.i), R.divDone([{ ...plan[0], done: true }, plan[1]]).length], [[0], 1]);
  live = { ...da, actualDividend: { '0190G0': { '2026-11': 5 } } };
  eq('#R15 넣기 전 값(before)은 그 순간 계좌에서(getAcct)', R.planDivRows([dRows[0]], da, opts)[0].before, { amt: 5, tax: null });
  live = da;
  const yi = 2;
  const py = R.divPlaceYear(plan, yi, opts);
  eq('#R16 지난 해 줄 「넣기」 → 그 해 칸(2025-11)에 set · 종목 정한 방법(how)은 그대로 · 다른 줄은 그대로', [py[yi].status, py[yi].code, py[yi].exYm, py[yi].how, py[0].status, py[1].status], ['set', '0043B0', '2025-11', plan[yi].how, 'set', 'same']);
  eq('#R17 지난 해 줄이 아니면 그대로(같은 계획)', [R.divPlaceYear(plan, 0, opts) === plan, R.divPlaceYear(plan, 9, opts) === plan], [true, true]);
  B0.resetPhotoNames && B0.resetPhotoNames();

  // ── 과세(과표) 화면 → 과표 계산기(사용자 요청 2026-12-03 「과표 화면, 과표 계산기에 넣어 주세요」) ──
  const tLive = [{ id: 'k0', type: 'stock', code: '091160', name: 'KODEX 반도체', quantity: 1 },
    { id: 't', type: 'stock', code: '0177R0', name: 'TIGER 반도체TOP10커버드콜액티브', quantity: 10885 },
    { id: 'k', type: 'stock', code: '0190G0', name: 'KODEX 반도체타겟위클리커버드콜', quantity: 10527 }];
  const tAcct = (extra = {}) => ({ id: 'p', accountType: 'portfolio', baselineDate: '2026-10-28', holdingSnapshots: [{ date: '2026-11-06', kind: 'auto', items: U.snapshotItemsFromPortfolio(tLive) }], portfolio: tLive,
    dividendExDate: { '0177R0': { '2026-11': '2026-11-12' } },
    taxBaseHistory: { '0177R0': { events: [{ id: 'e1', date: '2026-11-12', prevQty: 10000, change: 10, purchasePrice: 7000, taxBasePrice: 0 }], exTaxBase: {} } }, ...extra });
  const tc = R.divCandsOf(tAcct());
  eq('#R18 과세 화면의 종목 = 화면 제목 — TIGER · 「KODEX 반도체」도 있는 계좌에서 「KODEX반도체타겟위클리커버드콜」은 긴 이름 · 이 계좌에 없으면 null',
    [R.taxStockOf(L('tax'), tc, TODAY)?.code, R.taxStockOf(L('tax2'), tc, TODAY)?.code, R.taxStockOf(L('tax'), tc.filter(c => c.code !== '0177R0'), TODAY)], ['0177R0', '0190G0', null]);
  const tx = R.planTaxPhotos(tAcct(), [L('tax'), L('tax2')], [], TODAY);
  eq('#R19 과세 화면 둘 → 종목마다 계획 — TIGER: 11/12 계산기 행의 빈 과표 채움 · 배당 과표 11월(빈 달) · 행 없는 날 10일 / KODEX: 과표 칸 없음 · 배당 과표 10월',
    tx.stocks.map(s => [s.code, s.kind, s.counts, s.noRow, s.exFill.map(x => [x.ym, x.value, x.status])]),
    [['0177R0', 'apply', { add: 0, fill: 1 }, 10, [['2026-11', 10266.18, 'fill']]], ['0190G0', 'none', { add: 0, fill: 0 }, 0, [['2026-10', 10946.58, 'fill']]]]);
  let nid = 0;
  const nx = R.taxNextEvents(tx.stocks[0], tAcct(), () => `n${++nid}`);
  eq('#R20 넣을 이벤트 — 11/12 행 과표기준가만 채움(단가·수량 그대로) · 넣을 것 없는 종목은 null', [nx, R.taxNextEvents(tx.stocks[1], tAcct(), () => 'x')],
    [[{ id: 'e1', date: '2026-11-12', prevQty: 10000, change: 10, purchasePrice: 7000, taxBasePrice: 10266.18 }], null]);
  const tw2 = R.planTaxPhotos(tAcct(), [L('tax')], [L('mock'), L('mock2')], TODAY);
  eq('#R21 같은 묶음의 주문내역 — 과세 화면 종목(TIGER)은 그 종목 체결만 · 11/17 매수 3건 합침(과표 = 그날 과세 화면 값) · KODEX 체결은 KODEX 계산기로(과표 빈 칸)',
    tw2.stocks.map(s => [s.code, s.plan.filter(r => r.status === 'add').map(r => [r.date, r.side, r.qty, r.price, r.taxBase])]),
    [['0177R0', [['2026-11-17', 'buy', 60, 7128.33, 10266.18], ['2026-11-23', 'buy', 5, 6960, 0], ['2026-11-24', 'sell', 50, 7490, 0]]],
      ['0190G0', [['2026-11-17', 'buy', 20, 6045, 0], ['2026-11-20', 'buy', 100, 5930, 0], ['2026-11-23', 'buy', 273, 5875, 0], ['2026-11-24', 'sell', 400, 6160, 0]]]]);
  const tradeDay = tAcct({ taxBaseHistory: { '0177R0': { events: [{ id: 'e2', date: '2026-11-17', prevQty: 10825, change: 30, purchasePrice: 7090, taxBasePrice: 0 }] } } });
  const kept = R.planTaxPhotos(tradeDay, [L('tax')], [L('mock')], TODAY).stocks[0];
  eq('#R22 이미 매매가 있는 날(11/17)은 새 행 없이 그날 행의 빈 과표만 · 수량이 다른 매수는 묻는다(ask — 2026-12-14)', [kept.plan.filter(r => r.date === '2026-11-17').map(r => [r.status, r.note || r.patch?.taxBasePrice || null]), kept.kept, kept.asks === undefined], [[['ask', null], ['fill', 10266.18]], 1, true]);
  const exSame = R.planTaxPhotos(tAcct({ taxBaseHistory: { '0177R0': { events: [], exTaxBase: { '2026-11': 9999 } } } }), [L('tax')], [], TODAY).stocks[0];
  eq('#R23 배당 과표가 이미 있으면 덮지 않음(다르면 differ)', exSame.exFill.map(x => [x.ym, x.status, x.cur]), [['2026-11', 'differ', 9999]]);
  const after = P.runTradePhoto(acct(10885, 10527), [{ date: '2026-11-17', code: '0177R0', name: 'TIGER 반도체TOP10커버드콜액티브', side: 'buy', qty: 60, price: 7128.33, fills: 3 }], { accountType: 'portfolio', today: TODAY }).next;
  eq('#R24 새 행의 전일 수량 = 그 날짜 전날 보유 기록 — ⚠️ 매매 내역에 적은 사진 매매는 보유에 더하지 않는다(11/18 행 = 10,885주)', [R.taxPrevQty(acct(10885, 10527), '2026-11-18', '0177R0'), R.taxPrevQty(after, '2026-11-18', '0177R0'), R.taxPrevQty(after, '2026-11-17', '0177R0'), R.taxPrevQty(after, 'x', '0177R0'), (after.tradeLog || []).length], [10885, 10885, 10885, 0, 1]);
  eq('#R25 이 계좌 종목을 못 찾은 과세 화면은 넣지 않고 셈만', [R.planTaxPhotos({ id: 'q', portfolio: [{ id: 'a', type: 'stock', code: '005930', name: '삼성전자' }] }, [L('tax')], [], TODAY)].map(r => [r.stocks.length, r.unknown]), [[0, 1]]);
  const TP = await import(pathToFileURL(join(ROOT, 'src/taxCalcPaste.ts')).href);
  eq('#R26 배당 과표 달 = 배당락일 표에서 그 날짜인 달(없으면 그 날짜의 달) · 같은 달 두 번 안 셈 · 날짜 없는 줄 뺌',
    TP.taxExFills({ dividendExDate: { A: { '2026-10': '2026-11-02' } }, taxBaseHistory: { A: { exTaxBase: { '2026-12': 5 } } } }, 'A', [{ date: '2026-11-02', value: 1 }, { date: '2026-11-03', value: 2 }, { date: '2026-12-01', value: 5 }, { date: '', value: 9 }]).map(x => [x.ym, x.status]),
    [['2026-10', 'fill'], ['2026-11', 'fill'], ['2026-12', 'same']]);

  // ── 주문·체결내역만 → 그 종목 과표 계산기 매매(사용자 요청 2026-12-03 「과표 계산기에 매수 수량과 평균 단가를 기입하기 위한 사진도」) ──
  const oo = R.planTaxPhotos(tAcct(), [], [L('mock2')], TODAY);
  eq('#R27 과세 화면 없이 주문내역만 → 그 종목(화면 제목 KODEX 반도체타겟위클리커버드콜 — 「KODEX 반도체」 아님) 계산기 매매 4행 · 11/23 두 체결 합침 · 과표 칸은 빈 칸',
    [oo.unknown, oo.stocks.map(s => [s.code, s.kind, s.counts, s.checks, s.plan.filter(r => r.status === 'add').map(r => [r.date, r.side, r.qty, r.price, r.taxBase])])],
    [0, [['0190G0', 'apply', { add: 4, fill: 0 }, 0, [['2026-11-17', 'buy', 20, 6045, 0], ['2026-11-20', 'buy', 100, 5930, 0], ['2026-11-23', 'buy', 273, 5875, 0], ['2026-11-24', 'sell', 400, 6160, 0]]]]]);
  let oid = 0;
  eq('#R28 넣을 이벤트 — 매수 = 수량·매입단가 · 매도 = 음수 수량·매도단가 · 전일 수량 = 계좌 보유',
    (R.taxNextEvents(oo.stocks[0], tAcct(), () => `o${++oid}`) || []).map(e => [e.id, e.date, e.change, e.purchasePrice ?? e.sellPrice, e.prevQty]),
    [['o1', '2026-11-17', 20, 6045, 10527], ['o2', '2026-11-20', 100, 5930, 10527], ['o3', '2026-11-23', 273, 5875, 10527], ['o4', '2026-11-24', -400, 6160, 10527]]);
  const om = R.planTaxPhotos(tAcct(), [], [L('mock'), L('mock2'), L('kw_trades')], TODAY);
  eq('#R29 주문내역 여러 장 → 종목마다 그 종목 사진만(TIGER 3행 · KODEX 4행) · 해외 체결·이 계좌에 없는 종목은 넣지 않음',
    [om.stocks.map(s => [s.code, s.counts.add, s.checks]), R.planTaxPhotos({ id: 'q', accountType: 'portfolio', portfolio: [{ id: 'a', type: 'stock', code: '005930', name: '삼성전자' }] }, [], [L('mock')], TODAY).stocks.length],
    [[['0177R0', 3, 0], ['0190G0', 4, 0]], 0]);
  const k2 = R.planTaxPhotos(tAcct({ taxBaseHistory: { '0190G0': { events: [{ id: 'k1', date: '2026-11-20', prevQty: 10427, change: 100, purchasePrice: 5930, taxBasePrice: 0 }, { id: 'k2', date: '2026-11-24', prevQty: 10527, change: -300, sellPrice: 6100, taxBasePrice: 0 }] } } }), [], [L('mock2')], TODAY).stocks[0] || { counts: null, kept: null, plan: [] };
  eq('#R30 계산기에 그날 매매가 이미 있으면 새 행 없음(같은 수량 = 같음 · 다른 수량 = 묻기) — 두 번 넣지 않는다',
    [k2.counts, k2.kept, k2.plan.map(r => [r.date, r.status])], [{ add: 2, fill: 0 }, 1, [['2026-11-17', 'add'], ['2026-11-20', 'same'], ['2026-11-23', 'add'], ['2026-11-24', 'ask']]]);
  // 사용자 사진 그대로(FX7 — 연금저축 RISE 주문내역 창 · 이름은 창 뒤 흐린 제목, 엔진이 「RISE 미국A벨류…Q」로 읽음)
  const rLive = [{ id: 'a', type: 'stock', code: '441640', name: 'KODEX 미국배당커버드콜액티브', quantity: 1338 },
    { id: 'b', type: 'stock', code: '490590', name: 'RISE 미국AI밸류체인데일리고정커버드콜', quantity: 3802 },
    { id: 'c', type: 'stock', code: '0144L0', name: 'KODEX 미국성장커버드콜액티브', quantity: 0 }];
  const rAcct = { id: 'r', accountType: 'pension', baselineDate: '2026-10-01', holdingSnapshots: [{ date: '2026-11-06', kind: 'auto', items: U.snapshotItemsFromPortfolio(rLive) }], portfolio: rLive,
    taxBaseHistory: { '490590': { events: [{ id: 'r1', date: '2026-11-05', prevQty: 1400, change: 44, purchasePrice: 10500, taxBasePrice: 0 }] } } };
  const rRoute = R.photoRouteOf(L('mirae_orders_rise'), rLive.map(i => ({ code: i.code, name: i.name })), '2026-12-03');
  const rTax = R.planTaxPhotos(rAcct, [], [L('mirae_orders_rise')], '2026-12-03');
  eq('#R32 실제 사진(흐린 제목을 「A벨류」로 읽음) → 주문·체결내역 5줄 모두 RISE(490590) · 그 종목 계산기 매매 4행(11/23 두 체결 합침 113주 · 가중평균 단가)',
    [rRoute.kind, (rRoute.other?.trades || []).map(t => [t.date, t.code, t.side, t.qty, t.price, t.flags.length]),
      rTax.stocks.map(s => [s.code, s.kind, s.counts, s.checks, s.plan.map(r => [r.date, r.status, r.side, r.qty, r.price])])],
    ['other', [['2026-11-24', '490590', 'sell', 80, 10615, 0], ['2026-11-23', '490590', 'buy', 100, 9890, 0], ['2026-11-23', '490590', 'buy', 13, 9860, 0], ['2026-11-17', '490590', 'buy', 8, 10700, 0], ['2026-11-16', '490590', 'buy', 6, 10890, 0]],
      [['490590', 'apply', { add: 4, fill: 0 }, 0, [['2026-11-16', 'add', 'buy', 6, 10890], ['2026-11-17', 'add', 'buy', 8, 10700], ['2026-11-23', 'add', 'buy', 113, 9886.55], ['2026-11-24', 'add', 'sell', 80, 10615]]]]]);
  // 미래에셋 새 화면(사용자 사진 2026-12-14) — 제목 줄 = 이름 · 돋보기(「Q」) · 「KRX전용」이 한 줄로 읽혀 「이 계좌에 없는 종목」이 됐다
  const krxLines = L('mirae_orders_rise').filter(l => !/^RISE/.test(l.text)).concat([
    { text: 'RISE 미국A벨류체인데일리고정커버드콜', conf: 0.97, x0: 0.045, y0: 0.069, x1: 0.62, y1: 0.091 },
    { text: 'Q', conf: 0.8, x0: 0.64, y0: 0.069, x1: 0.68, y1: 0.091 },
    { text: 'KRX전용', conf: 0.99, x0: 0.82, y0: 0.069, x1: 0.955, y1: 0.091 }]);
  const kxRoute = R.photoRouteOf(krxLines, rLive.map(i => ({ code: i.code, name: i.name })), '2026-12-14');
  const kxPlan = R.ocrTradePlan(rAcct, [kxRoute.other.trades], [], () => 0, { today: '2026-12-14' });
  eq('#R32b 제목 줄의 「KRX전용」·「Q」는 이름이 아니다 — 체결 5줄 모두 RISE(490590) · 계좌에 넣음(「이 계좌에 없는 종목」 아님)',
    [(kxRoute.other?.trades || []).map(t => t.code), kxPlan.out.results.map(r => r.status).filter(s => s === 'noitem').length, O.stripTitleChrome('RISE 미국A벨류체인데일리고정커버드콜 Q KRX전용'), O.stripTitleChrome('KODEX 반도체타겟위클리커버드콜Q'), O.stripTitleChrome('QQQ')],
    [['490590', '490590', '490590', '490590', '490590'], 0, 'RISE 미국A벨류체인데일리고정커버드콜', 'KODEX 반도체타겟위클리커버드콜', 'QQQ']);
  // 사용자 사진 그대로(FX7 — 종합 KODEX 반도체타겟위클리커버드콜 주문내역 창 · 아주 흐린 제목) + 사용자 계산기 화면(2026-12-03)의 11월 행 그대로
  const kEv = [['2026-11-02', 580, 7429], ['2026-11-03', 1, 7170], ['2026-11-04', 663, 7032], ['2026-11-05', 662, 6474], ['2026-11-06', 390, 6089], ['2026-11-11', -800, 6795], ['2026-11-17', 30, 6057], ['2026-11-20', 100, 5930], ['2026-11-23', 273, 5875], ['2026-11-24', -400, 6160]]
    .map(([d, c, p], i) => (c > 0 ? { id: `k${i}`, date: d, prevQty: 0, change: c, purchasePrice: p, taxBasePrice: 0 } : { id: `k${i}`, date: d, prevQty: 0, change: c, sellPrice: p, taxBasePrice: 0 }));
  const kRoute = R.photoRouteOf(L('mirae_orders_kodex'), tc.map(c => ({ code: c.code, name: c.name })), '2026-12-03');
  const kHas = R.planTaxPhotos(tAcct({ taxBaseHistory: { '0190G0': { events: kEv } } }), [], [L('mirae_orders_kodex')], '2026-12-03').stocks;
  const kNew = R.planTaxPhotos(tAcct({ taxBaseHistory: {} }), [], [L('mirae_orders_kodex')], '2026-12-03').stocks;
  eq('#R33 실제 사진(흐린 제목) → 체결 5줄 모두 KODEX 반도체타겟위클리커버드콜(「KODEX 반도체」 아님) · 계산기에 이미 있는 화면 그대로면 넣을 것 없음(같음 3행 · 11/17은 계산기 30주라 넣지 않음) · 빈 계산기면 4행',
    [kRoute.kind, (kRoute.other?.trades || []).map(t => [t.date, t.code, t.side, t.qty, t.price]),
      kHas.map(s => [s.code, s.kind, s.counts, s.same, s.kept]), kNew.map(s => [s.code, s.counts.add])],
    ['other', [['2026-11-24', '0190G0', 'sell', 400, 6160], ['2026-11-23', '0190G0', 'buy', 5, 5875], ['2026-11-23', '0190G0', 'buy', 268, 5875], ['2026-11-20', '0190G0', 'buy', 100, 5930], ['2026-11-17', '0190G0', 'buy', 20, 6045]],
      [['0190G0', 'same', { add: 0, fill: 0 }, 3, 1]], [['0190G0', 4]]]);
  eq('#R31 계산기가 있는 계좌만(분배금 현황 과표 탭과 같은 표 TAX_CALC_TYPES) — 국내·배당·ISA·연금저축·퇴직연금',
    ['portfolio', 'dividend', 'isa', 'pension', 'dc-irp', 'cma', 'overseas', undefined].map(t => TP.taxCalcOn({ accountType: t })).concat(TP.taxCalcOn(null)), [true, true, true, true, true, false, false, false, false]);

  // ── 사진 속 계좌번호 → 계좌(사용자 확정 2026-12-08 「계좌 이름 끝 자리 기준 · 판별하기 어려우면 알리고 고르게」) ──
  const T = (arr) => arr.map((text, i) => ({ text, conf: 1, x0: 0.05, y0: 0.1 + i * 0.04, x1: 0.6, y1: 0.13 + i * 0.04 }));
  eq('#R40 계좌번호 꼴 — 사진의 「위탁종합 6225-1234√」 · 가린 번호 · 미래에셋 검증 자리 · 금액 「–6,356,825-3.34%」·날짜·조회 기간은 계좌번호 아님',
    [R.photoAcctNos(L('kw_div_us')).map(n => n.raw), R.photoAcctNos(T(['–6,356,825-3.34%', '2026-12-08', '2026-12', '2026.01.01~2026.12.08v', '6225-0000[위탁종합]홍길동', '010-**00-1234-5', '+12-3', '1,234-5']))
      .map(n => [n.raw, n.digits])],
    [['6225-1234'], [['6225-0000', '62250000'], ['010-**00-1234-5', '010**0012345']]]);
  const ACC = [{ id: 'a', name: '해외계좌1234' }, { id: 'b', name: 'ISA 5678' }, { id: 'c', name: '일반' }, { id: 'e', name: '연금 2345' }];
  const ofA = (lines, accs = ACC) => { const r = R.acctOfPhoto(lines, accs); return [r.status, r.id, r.ids, r.tail]; };
  eq('#R41 계좌 이름 끝 숫자 = 사진 계좌번호 맨 끝 → 그 계좌 · 이름에 없는 번호 = nomatch(끝 네 자리 알림) · 번호 없음 = none · 두 계좌 = many · 끝 한 자리를 떼고는 보지 않음(사용자 확정 2026-12-11)',
    [ofA(L('kw_div_us')), ofA(L('kw_cash2')), ofA(T(['예수금', '원화예수금 10원'])), ofA(L('kw_div_us'), [...ACC, { id: 'd', name: '키움 1234' }]), ofA(T(['010-1112-345-6']))],
    [['match', 'a', ['a'], '1234'], ['nomatch', '', [], '0000'], ['none', '', [], ''], ['many', '', ['a', 'd'], '1234'], ['nomatch', '', [], '3456']]);
  // 미래에셋 계좌가 모두 「010-8797-1417-…」(사용자 사진 2026-12-11 — 이름 「CMA 1417」이 AI 계좌(…-1417-6)의 사진을 가져갔다) → 가운데 묶음으로 맞추지 않음 ·
  //   번호 뒤 글자(「[종합_주식]AI」의 AI · coverd · CMA_핀…의 CMA)로 맞춤 · 영문은 낱말 경계(AI ≠ MAIN) · 번호와 글자가 다른 계좌를 가리키면 고르게
  const MA = [{ id: 'cma', name: 'CMA 1234' }, { id: 'ai', name: 'AI일반 증권' }, { id: 'cv', name: 'COVERD 4' }, { id: 'ps', name: '연금저축 600' }, { id: 'mn', name: 'MAIN 계좌' }];
  eq('#R41b 번호 끝 · 번호 뒤 글자 — AI 사진 → AI 계좌(CMA 1234 아님) · CMA 사진 → CMA · coverd → COVERD · 연금저축 끝 600 · 어느 것도 안 맞으면 nomatch · 번호(끝 600)와 글자(AI)가 다르면 many',
    [ofA(T(['010-0000-1234-6 [종합_주식]AI']), MA), ofA(T(['010-0000-1234-1 [종합_CMA] CMA_핀11450']), MA), ofA(T(['010-0000-1234-4 [종합_주식] coverd']), MA),
      ofA(T(['720-0000-4560-0 [연금저축계좌(신)] 홍길동']), MA), ofA(T(['010-0000-1234-0 [해외주식] 해외주식']), MA), ofA(T(['720-0000-4560-0 AI']), MA), ofA(T(['010-0000-1234-7 [종합_주식] MA']), MA)],
    [['match', 'ai', ['ai'], '2346 AI'], ['match', 'cma', ['cma'], '2341 CMA'], ['match', 'cv', ['cv'], '2344 coverd'], ['match', 'ps', ['ps'], '5600'], ['nomatch', '', [], '2340'],
      ['many', '', ['ps', 'ai'], '5600'], ['nomatch', '', [], '2347']]);
  const M = (id) => ({ status: 'match', id, ids: [id], tail: id }), NONE = { status: 'none', id: '', ids: [], tail: '' };
  const NOM = { status: 'nomatch', id: '', ids: [], tail: '0000' }, MANY = { status: 'many', id: '', ids: ['a', 'd'], tail: '1234' };
  const pl = (per, cur) => { const r = R.planPhotoAccounts(per, cur); return [r.id, r.idx, r.rest, r.ask && [r.ask.why, r.ask.tail, r.ask.ids, r.ask.idx]]; };
  eq('#R42 사진 묶음 → 계좌 — 첫 화면 카메라(계좌 없음): 번호가 맞은 계좌(번호 없는 사진은 같이 · 다른 계좌 사진은 다음 차례 · 이름이 안 맞는 사진은 고르게) · 번호가 없으면 고르게 · ⚠️ 계좌에서 연 창: 사진 속 번호와 상관없이 모두 그 계좌(사용자 확정 2026-12-11)',
    [pl([M('a'), NONE, M('b'), NOM], ''), pl([M('a'), NONE, M('b')], 'b'), pl([NONE, NONE], 'x'), pl([NONE], ''), pl([MANY, NONE], 'x'), pl([NOM], 'x'), pl([M('cma'), NONE], 'ai'), pl([MANY, NONE], '')],
    [['a', [0, 1], [{ id: 'b', idx: [2] }], ['nomatch', '0000', [], [3]]], ['b', [0, 1, 2], [], null], ['x', [0, 1], [], null],
      ['', [], [], ['none', '', [], [0]]], ['x', [0, 1], [], null], ['x', [0], [], null], ['ai', [0, 1], [], null], ['', [], [], ['many', '1234', ['a', 'd'], [0, 1]]]]);
  // 예수금 사진이 둘(사용자 사진 2026-12-11 — 퇴직연금 창(번호 보임) + 다른 계좌의 「계좌 예수금 상세」(계좌 줄이 창에 가려 번호 없음))
  const plc = (per, cur, ck) => { const r = R.planPhotoAccounts(per, cur, ck); return [r.id, r.idx, r.rest, r.ask && [r.ask.why, r.ask.tail, r.ask.ids, r.ask.idx]]; };
  eq('#R42b 번호가 보이는 예수금 사진이 있는 계좌에 번호 없는 예수금 사진(금액이 다름)은 붙이지 않고 고르게 · 같은 금액(같은 화면 두 장)·잔고 사진은 같이 · 번호 있는 계좌에 예수금 사진이 없으면 종전대로 같이 · 다른 고를 사진과는 한 번에 고르기',
    [plc([NONE, M('a')], '', ['1037987|', '37527|']), plc([NONE, M('a'), NONE], '', ['1037987|', '37527|', null]), plc([NONE, M('a')], '', ['37527|', '37527|']),
      plc([NONE, M('a')], '', ['1037987|', null]), plc([NONE, M('a'), NOM], '', ['5|', '6|', null])],
    [['a', [1], [], ['none', '', [], [0]]], ['a', [1, 2], [], ['none', '', [], [0]]], ['a', [0, 1], [], null], ['a', [0, 1], [], null], ['a', [1], [], ['nomatch', '0000', [], [0, 2]]]]);
  const C2 = ['mirae_cash_detail2', 'mirae_cash_dc2'];
  const AC2 = [{ id: 'dc', name: '퇴직연금 6789' }, { id: 'ps', name: '연금저축 1111' }];
  const per2 = C2.map(k => R.acctOfPhoto(L(k), AC2)), ck2 = C2.map(k => R.photoCashKey(L(k), CANDS, TODAY));
  const p2 = R.planPhotoAccounts(per2, '', ck2);
  eq('#R42c 실제 사진 두 장(FX13) — 둘 다 예수금 화면 · 상세 창 = D+2 1,037,987(띄어 읽힌 이름표) · 퇴직연금 창 = 매수가능금액 37,527 · 번호 끝 6789(가린 번호 …-5678-9의 맨 끝) → 퇴직연금 계좌엔 그 사진만 · 상세 창은 고르기',
    [C2.map(k => R.photoRouteOf(L(k), CANDS, TODAY).kind), ck2, per2.map(r => r.status), p2.id, p2.idx, p2.ask && [p2.ask.why, p2.ask.idx]],
    [['cash', 'cash'], ['1037987|', '37527|'], ['none', 'match'], 'dc', [1], ['none', [0]]]);
  // 실제 사진 두 장(FX14 — 미래에셋 AI 계좌 잔고(계좌 줄 「…-6 [종합_주식]AI」) + 「계좌 예수금 상세」(번호 없음 · D+2 5,018)) — 사용자 사진 2026-12-11
  const C3 = ['mirae_ai_hold', 'mirae_ai_cash'];
  const AC3 = [{ id: 'cma', name: 'CMA 1234' }, { id: 'ai', name: 'AI일반 증권' }, { id: 'dc', name: '퇴직연금 820' }];
  const per3 = C3.map(k => R.acctOfPhoto(L(k), AC3));
  const p3 = (cur) => { const r = R.planPhotoAccounts(per3, cur, C3.map(k => R.photoCashKey(L(k), CANDS, TODAY))); return [r.id, r.idx, r.rest, r.ask]; };
  eq('#R42d 실제 사진(FX14) — 잔고·예수금 · 계좌 줄 → AI 계좌(이름 「CMA 1234」 아님) · 예수금 D+2 5,018 · 첫 화면 카메라 = AI 계좌에 두 장 · CMA 계좌에서 연 창 = CMA 계좌에만(번호로 다른 계좌로 보내지 않음)',
    [C3.map(k => R.photoRouteOf(L(k), CANDS, TODAY).kind), R.photoRouteOf(L('mirae_ai_cash'), CANDS, TODAY).cash.krw, per3.map(r => [r.status, r.id, r.tail]), p3(''), p3('cma')],
    [['holdings', 'cash'], 5018, [['match', 'ai', '2346 AI'], ['none', '', '']], ['ai', [0, 1], [], null], ['cma', [0, 1], [], null]]);
  eq('#R43 사진을 찍은 날(한국 시각) — 12/8 15:30 UTC = 12/9 · 없음·앞날·400일 넘게 전 = 오늘',
    [R.shotDateOf(Date.parse('2026-12-08T15:30:00Z'), '2026-12-09'), R.shotDateOf(0, '2026-12-09'), R.shotDateOf(Date.parse('2026-12-20T00:00:00Z'), '2026-12-09'), R.shotDateOf(Date.parse('2025-01-01T00:00:00Z'), '2026-12-09')],
    ['2026-12-09', '2026-12-09', '2026-12-09', '2026-12-09']);
  // ── 키움 「환전하기」(사용자 사진 2026-12-08 — 「이 화면이 들어가면 예수금으로 반영」) → 사진 속 계좌번호의 해외 계좌 예수금 행 ──
  const fxr = R.photoRouteOf(L('kw_fx'), CANDS, TODAY);
  const fxItems = [{ id: 'd', type: 'deposit', depositAmount: 1533.66, depositAmountKrw: 0 }, { id: 'g', type: 'stock', code: 'GPIQ', quantity: 1 }];
  const fxp = HP.planCashSync(fxr.cash, fxItems), fxAfter = HP.applyCashPlan(fxItems, fxp);
  eq('#R47 환전하기 화면 — 예수금 화면(분배금·매매 아님) · 계좌번호 끝으로 해외 계좌 · 달러 칸 497.26 · 원화 칸 10 · 이름표 「달러 잔고」 · 되돌리기',
    [fxr.kind, fxr.other, ofA(L('kw_fx')), fxp.same, fxp.usdLabel, fxAfter[0].depositAmount, fxAfter[0].depositAmountKrw, fxAfter[1] === fxItems[1], HP.undoCashPlan(fxAfter, fxp)[0].depositAmount],
    ['cash', null, ['match', 'a', ['a'], '1234'], false, '달러 잔고', 497.26, 10, true, 1533.66]);
  // ── 키움 미국 배당 상세 → 이 해외 계좌 분배금 현황(세후 $ · 세후 원 · 세금 원) ──
  const usAcct = { id: 'a', accountType: 'overseas', portfolio: [{ id: 'g', type: 'stock', code: 'GPIQ', name: '나스닥 100 코어 프리미엄 인컴' }, { id: 'o', type: 'stock', code: 'GOOGL', name: '알파벳A' }, { id: 'k', type: 'stock', code: '0043B0', name: 'TIGER 머니마켓액티브' }, { id: 'd', type: 'deposit' }] };
  const usRow = { ...R.photoRouteOf(L('kw_div_us'), [], '2026-12-09').other.usDivs[0], shot: '2026-12-09' };
  const blank = () => ({ usd: null, krw: null, tax: null });
  const uo = (cur = blank) => ({ year: 2026, today: '2026-12-09', exYmOf: (code, date) => date.slice(0, 7), cur });
  const up = (rows, cur, acct = usAcct) => R.planUsDivPhoto(rows, acct, uo(cur)).map(r => [r.status, r.code || '', r.exYm || '', r.date, r.dateFrom, r.netUsd, r.netKrw, r.taxKrw]);
  eq('#R44 해외 종목만(국내 코드·예수금 행 빼고)', R.usDivCandsOf(usAcct).map(c => c.code), ['GPIQ', 'GOOGL']);
  eq('#R45 창에 날짜가 없으면 사진을 찍은 날 → 12월 칸 · 세후 $18.11 · 세후 26,248원 · 세금 4,638원 · 이미 같은 값이면 same · 같은 사진 두 장은 한 번 · 값이 다른 두 장은 dup',
    [up([usRow]), up([usRow], () => ({ usd: 18.11, krw: 26248, tax: 4638 })), up([usRow, { ...usRow }]), up([usRow, { ...usRow, netUsd: 18.2, ok: true, grossUsd: 21.4 }]).map(r => r[0])],
    [[['set', 'GPIQ', '2026-12', '2026-12-09', 'shot', 18.11, 26248, 4638]], [['same', 'GPIQ', '2026-12', '2026-12-09', 'shot', 18.11, 26248, 4638]],
      [['set', 'GPIQ', '2026-12', '2026-12-09', 'shot', 18.11, 26248, 4638]], ['set', 'dup']]);
  eq('#R46 이 계좌에 없는 종목 = nomatch · 지난 해 = year(바로 넣지 않음) · 검산이 어긋난 줄 = bad · 창에 지급일이 있으면 그 날짜(photo) · 넣을 줄만 usDivTodo',
    [up([usRow], blank, { ...usAcct, portfolio: usAcct.portfolio.filter(i => i.code !== 'GPIQ') }).map(r => r[0]), up([{ ...usRow, shot: '2025-12-30' }]).map(r => r[0]),
      up([{ ...usRow, ok: false }]).map(r => r[0]), up([{ ...usRow, date: '2026-11-28' }]).map(r => [r[2], r[3], r[4]]),
      R.usDivTodo([{ status: 'set' }, { status: 'same' }, { status: 'set', done: true }, { status: 'nomatch' }]).map(x => x.i)],
    [['nomatch'], ['year'], ['bad'], [['2026-11', '2026-11-28', 'photo']], [0]]);
  // ── 키움 「배당내역 · 해외배당」 표(사용자 사진 2026-12-08 — 「계좌에서 넣든 총자산 메인 화면에서 넣든 그 계좌 분배금 월 입금내역에」) ──
  const T3 = ['kw_divt1', 'kw_divt2', 'kw_divt3'];
  const tRows = (ks) => ks.flatMap(k => R.photoRouteOf(L(k), CANDS, TODAY).other.usDivs.map(d => ({ ...d, shot: '2026-12-09' })));
  eq('#R48 해외배당 표 세 장 — 사진마다 분배금(잔고·예수금 아님) · 계좌번호 끝으로 해외 계좌(총자산 화면 카메라도 그 계좌) · 합쳐 한 줄: 입금일 12/7 → 12월 칸 · 세후 $1,069.67 · 세후 1,409,076원 · 세금 248,653원 · 이미 같으면 same',
    [T3.map(k => [R.photoRouteOf(L(k), CANDS, TODAY).kind, R.photoRouteOf(L(k), CANDS, TODAY).cash]), T3.map(k => ofA(L(k))[1]), R.planPhotoAccounts(T3.map(k => R.acctOfPhoto(L(k), ACC)), '').id,
      up(tRows(T3)), up(tRows(T3), () => ({ usd: 1069.67, krw: 1409076, tax: 248653 })).map(r => r[0])],
    [T3.map(() => ['other', null]), ['a', 'a', 'a'], 'a', [['set', 'GPIQ', '2026-12', '2026-12-07', 'photo', 1069.67, 1409076, 248653]], ['same']]);
  eq('#R49 한 장만 넣어도 — ① 원화 없음(원화 칸 그대로 둠 — netKrw null) ② 원화 세후·세금 ③ 달러만 · 상세 창(날짜 없음 → 찍은 날 12월)과 같은 달·다른 금액이면 표 줄은 dup(먼저 온 상세 창이 넣음) · 「전체」로 본 표의 이름 없는 조각 = 같은 입금일·같은 차례의 이름 있는 조각',
    [up(tRows(['kw_divt1'])), up(tRows(['kw_divt2'])), up(tRows(['kw_divt3'])), up([...tRows(T3), usRow]).map(r => [r[0], r[3]]),
      R.planUsDivPhoto([{ part: true, date: '2026-12-07', name: 'GPIQ', k: 0, grossUsd: 10, netUsd: 8.5, taxUsd: 1.5, feeUsd: 0, grossKrw: null, netKrw: null, conf: 1 }, { part: true, date: '2026-12-07', name: 'GOOGL', k: 1, grossUsd: 2, netUsd: 1.7, taxUsd: 0.3, feeUsd: 0, grossKrw: null, netKrw: null, conf: 1 },
        { part: true, date: '2026-12-07', name: '', k: 1, grossUsd: null, netUsd: null, taxUsd: null, feeUsd: null, grossKrw: 2600, netKrw: 2210, conf: 1 }], usAcct, uo()).map(r => [r.code, r.netUsd, r.netKrw, r.taxKrw])],
    [[['set', 'GPIQ', '2026-12', '2026-12-07', 'photo', 1069.67, null, null]], [['set', 'GPIQ', '2026-12', '2026-12-07', 'photo', 1069.67, 1409076, 248653]], [['set', 'GPIQ', '2026-12', '2026-12-07', 'photo', 1069.67, null, null]],
      [['set', '2026-12-09'], ['dup', '2026-12-07']], [['GPIQ', 8.5, null, null], ['GOOGL', 1.7, 2210, 390]]]);
}

// ── 겹쳐 찍은 주문내역 두 장(사용자 사진 2026-12-14 — 미래에셋 연금저축 KODEX 미국배당커버드콜액티브) → 넣기 전 확인 · 넣은 날짜별 수량 ──
// ⚠️ 엔진 출력 아님 — FX7(같은 화면의 실제 엔진 출력)의 칸 자리에 이번 사진 숫자를 옮긴 것(verify-trade-ocr.mjs #M과 같은 꼴).
if (R && O && P && HP && U) {
  const T14 = '2026-12-14';
  const SLOT = [[0.519, 0.547], [0.565, 0.593], [0.611, 0.639], [0.655, 0.685], [0.699, 0.731]];
  const shot = (rows) => [
    ...L('mirae_orders_rise').filter(l => !(l.y0 > 0.51 && l.y1 < 0.74)).map(l => (/^RISE/.test(l.text) ? { ...l, text: 'KODEX 미국배당커버드콜액티브' } : l)),
    ...rows.flatMap(([d, side, price, qty], i) => { const [y0, y1] = SLOT[i]; return [{ text: d, conf: 1, x0: 0.078, y0, x1: 0.195, y1 }, { text: side, conf: 1, x0: 0.276, y0, x1: 0.372, y1 },
      { text: price, conf: 1, x0: 0.408, y0, x1: 0.541, y1 }, { text: String(qty), conf: 1, x0: 0.714 - 0.03 * String(qty).length, y0, x1: 0.714, y1 }, { text: price, conf: 1, x0: 0.788, y0, x1: 0.922, y1 }]; }),
  ];
  const UPPER = [['12.14', '매수', '10,960', 63], ['12.14', '매수', '10,965', 15], ['12.11', '매도', '11,115', 90], ['12.02', '매수', '11,440', 16], ['12.02', '매수', '11,440', 10]];
  const LOWER = [['12.02', '매수', '11,440', 16], ['12.02', '매수', '11,440', 10], ['12.02', '매수', '11,440', 10], ['12.02', '매수', '11,455', 5], ['12.02', '매수', '11,450', 35]];
  const live = [{ id: 'd', type: 'deposit', depositAmount: 500000 }, { id: 'k', type: 'stock', code: '441640', name: 'KODEX 미국배당커버드콜액티브', quantity: 14, investAmount: 160300 }];
  const pa = { id: 'pa', accountType: 'pension', baselineDate: '2026-11-01', holdingSnapshots: [{ date: '2026-11-28', kind: 'auto', items: U.snapshotItemsFromPortfolio(live) }], portfolio: live };
  const kc = HP.syncCandidates(pa.portfolio);
  const per = [LOWER, UPPER].map(r => R.photoRouteOf(shot(r), kc, T14).other.trades);
  const noClose = () => 0;
  const ask = R.tradeMergeAsk(pa, per, noClose);
  eq('#R50 겹친 두 장 → 넣기 전에 묻는다 — 날짜별(최근 먼저) 12.14 매수 78(63·15) · 12.11 매도 90 · 12.02 매수 76(16·10·10·5·35) · 겹친 줄 16·10 · 따로 세면 102',
    [ask && ask.photos, ask && ask.days.map(d => [d.date, d.name, d.side, d.qty, d.parts]), ask && ask.seams.map(t => t.qty), ask && ask.alt.find(d => d.date === '2026-12-02').qty],
    [2, [['2026-12-14', 'KODEX 미국배당커버드콜액티브', 'buy', 78, [63, 15]], ['2026-12-11', 'KODEX 미국배당커버드콜액티브', 'sell', 90, [90]], ['2026-12-02', 'KODEX 미국배당커버드콜액티브', 'buy', 76, [16, 10, 10, 5, 35]]], [16, 10], 102]);
  eq('#R51 한 장뿐 · 겹치지 않는 두 장(같은 줄 없음)은 묻지 않음', [R.tradeMergeAsk(pa, [per[1]], noClose), R.tradeMergeAsk(pa, [per[1].slice(0, 3), per[0].slice(2)], noClose)], [null, null]);
  const tp = R.ocrTradePlan(pa, per, [], noClose, { today: T14, merge: 'once' });
  const res = tp.out.results.map(r => [r.date, r.side, r.qty, r.status, r.before, r.after, (r.parts || []).map(x => x[0])]);
  eq('#R52 「맞습니다」 — 세 건 기록 · 줄마다 수량 · ⚠️ 그날 보유·계좌 표는 그대로 14주(12.11 매도 90 = 보유 14 + 12.02 매수 76 — 많이 판 기록 아님)',
    [res, tp.out.next.portfolio.find(i => i.code === '441640').quantity, Math.round(tp.apply.find(g => g.date === '2026-12-02').price * 100) / 100, tp.merge.seams.map(t => t.qty)],
    [[['2026-12-02', 'buy', 76, 'ok', 14, 14, [16, 10, 10, 5, 35]], ['2026-12-11', 'sell', 90, 'ok', 14, 14, [90]], ['2026-12-14', 'buy', 78, 'ok', 14, 14, [63, 15]]], 14, 11445.59, [16, 10]]);
  const ta = R.ocrTradePlan(pa, per, [], noClose, { today: T14, merge: 'all' });
  eq('#R53 「겹친 줄도 따로 세기」 — 12.02 매수 102 기록 · 계좌 표 14주 그대로', [ta.out.results.find(r => r.date === '2026-12-02').qty, ta.out.results.find(r => r.date === '2026-12-02').after, ta.out.next.portfolio.find(i => i.code === '441640').quantity, ta.merge.mode], [102, 14, 14, 'all']);
  const after1 = P.runTradePhoto(pa, tp.apply, { ...tp.opts }).next;
  const again = R.ocrTradePlan(after1, [per[1]], [], noClose, { today: T14 });
  eq('#R54 넣은 뒤 위 사진만 다시 올리면 — 모두 「이미 넣은 매매」(12.02 16·10도 이미 넣은 줄) · 표 그대로', [again.out.applied, again.out.results.map(r => r.status)], [0, ['dup', 'dup', 'dup']]);
  const live64 = live.map(i => (i.id === 'k' ? { ...i, quantity: 64, investAmount: 733000 } : i));
  const pa64 = { ...pa, holdingSnapshots: [{ date: '2026-11-28', kind: 'auto', items: U.snapshotItemsFromPortfolio(live64) }], portfolio: live64 };
  const s1 = R.ocrTradePlan(pa64, [per[1]], [], noClose, { today: T14 });
  const mid = P.runTradePhoto(pa64, s1.apply, { ...s1.opts }).next;
  const s2 = R.ocrTradePlan(mid, [per[0]], [], noClose, { today: T14 });
  const r2 = s2.out.results.find(r => r.date === '2026-12-02');
  eq('#R55 두 장을 따로 올려도(위 사진 먼저 → 아래 사진 나중) 겹친 줄(16·10)은 한 번 — 12.02 매수 = 26 + 50 = 76 · 계좌 표·그날 보유 64 그대로',
    [s1.out.results.find(r => r.date === '2026-12-02').qty, r2.qty, r2.already, r2.parts.map(x => x[0]), s2.out.next.portfolio.find(i => i.code === '441640').quantity,
      U.resolveHoldings(s2.out.next, '2026-12-02').items.find(i => i.code === '441640').quantity],
    [26, 50, 2, [10, 5, 35], 64, 64]);
  // 줄마다 기록(parts)이 없는 사진 매매(2026-12-14 전) — 수량 합·가중평균 단가로 그 줄 묶음을 찾아 뺀다
  const oldRec = (p) => ({ ...p, tradeLog: (p.tradeLog || []).map(({ parts, ...t }) => t) });
  const midOld = oldRec(mid);
  const o2 = R.ocrTradePlan(midOld, [per[0]], [], noClose, { today: T14 });
  const o2r = o2.out.results.find(r => r.date === '2026-12-02');
  eq('#R56 예전 기록(위 사진 26주 · 줄 기록 없음) 뒤 아래 사진 — 26주(16·10 @11,440)를 찾아 빼고 50주(10·5·35)만 · 계좌 표 64 그대로',
    [o2r.status, o2r.qty, o2r.already, o2r.parts.map(x => x[0]), o2.out.next.portfolio.find(i => i.code === '441640').quantity], ['ok', 50, 2, [10, 5, 35], 64]);
  const allOld = oldRec(P.runTradePhoto(pa64, R.ocrTradePlan(pa64, per, [], noClose, { today: T14 }).apply, { today: T14, accountType: 'pension' }).next);
  const o3 = R.ocrTradePlan(allOld, [per[1]], [], noClose, { today: T14 });
  const o4 = R.ocrTradePlan(allOld, per, [], noClose, { today: T14, merge: 'once' });
  eq('#R57 예전 기록(두 장 다 76주) 뒤 — 위 사진만(12.02 26주) = 이미 넣은 매매 · 두 장 다시 = 모두 이미 넣은 매매 · 표 그대로',
    [o3.out.results.map(r => r.status), o3.out.applied, o4.out.results.map(r => r.status), o4.out.applied], [['dup', 'dup', 'dup'], 0, ['dup', 'dup', 'dup'], 0]);
  const odd = [[...per[0].slice(2, 4), { ...per[0][4], qty: 40 }]];
  const o5 = R.ocrTradePlan(midOld, odd, [], noClose, { today: T14 });
  eq('#R58 예전 기록과 줄이 안 맞는데 더 많으면(26주 기록 · 이번 10·5·40 = 55주) 넣지 않음(oldmix)', [o5.out.results[0].status, o5.out.applied, P.TRADE_STATUS_TEXT.oldmix], ['oldmix', 0, '이미 기록한 매매와 안 맞음']);
  // 사용자 요청(2026-12-14) — 예전보다 사진이 많아 안 맞으면 「빠진 N주 넣기」를 고르게(oldmix + gap) · 고르면 그 수량만
  const g5 = o5.out.results[0].gap;
  const gg = P.tradeGapGroup(o5.out.results[0]);
  const gOut = P.runTradePhoto(midOld, [gg], { today: T14, accountType: 'pension' });
  const q1202 = (acc) => U.resolveHoldings(acc, '2026-12-02').items.find(i => i.code === '441640').quantity;
  eq('#R59 oldmix에 빠진 수량 — 기록한 26주 · 사진 55주 → 빠진 29주(평균 = (사진 금액 − 기록 금액) ÷ 29) · 고르면 29주만 기록(⚠️ 그날 보유 64 그대로)',
    [g5, gg.force, gOut.applied, gOut.results[0].status, q1202(midOld), q1202(gOut.next), gOut.next.tradeLog.filter(e => e.d === '2026-12-02').map(e => e.qty)],
    [{ qty: 29, price: Math.round(((10 * 11440 + 5 * 11455 + 40 * 11450) - 26 * 11440) / 29 * 100) / 100, cur: 26 }, true, 1, 'ok', 64, 64, [26, 29]]);
  eq('#R59 넣은 뒤 같은 사진 다시 = 이미 넣은 매매(두 번 넣지 않음) · oldmix 아닌 줄은 넣을 묶음 없음',
    [R.ocrTradePlan(gOut.next, odd, [], noClose, { today: T14 }).out.results.map(r => r.status), P.tradeGapGroup(o3.out.results[0])], [['dup'], null]);
  eq('#R59d 화면에 보일 계좌번호 끝 = 사진에 적힌 꼴(「720-6792-4560-0」 → 「4560-0」 · 숫자만 이은 「5600」 아님)',
    [R.acctNoShown('720-6792-4560-0'), R.acctNoShown('010-8797-1417-6'), R.acctNoShown('6225-1234'), R.acctNoShown('***-**-1234')], ['4560-0', '1417-6', '1234', '1234']);
  // 손으로 넣은 그날 매매(자산검증 · src hand) — 사진 수량을 그 위에 더하지 않는다(사용자 확정 2026-12-14 · 전엔 26 + 76 = 102)
  // 자산검증의 「매매 반영」은 그날 보유 기록(holdingSnapshots[].trades)에 src hand 로 남긴다 — 매매 내역의 사진 매매를 그 꼴로 옮겨 흉내
  const handOf = (p) => {
    const byDay = new Map();
    for (const e of p.tradeLog || []) byDay.set(e.d, [...(byDay.get(e.d) || []), { k: e.k, side: e.side, qty: e.qty, price: e.price, src: 'hand' }]);
    const items = p.holdingSnapshots[p.holdingSnapshots.length - 1].items;
    const { tradeLog, ...rest } = p;
    return { ...rest, holdingSnapshots: [...p.holdingSnapshots, ...[...byDay].map(([date, trades]) => ({ date, kind: 'auto', items, trades }))] };
  };
  const hMid = handOf(mid);
  const h1 = R.ocrTradePlan(hMid, [per[0]], [], noClose, { today: T14 }).out.results.find(r => r.date === '2026-12-02');
  const h2 = R.ocrTradePlan(hMid, [[per[0][0], per[0][1]]], [], noClose, { today: T14 }).out.results.find(r => r.date === '2026-12-02');
  const h3 = R.ocrTradePlan(hMid, [[per[0][0]]], [], noClose, { today: T14 }).out.results.find(r => r.date === '2026-12-02');
  eq('#R59b 손으로 넣은 12.02 매수 26주 — 사진 76주 = 넣지 않고 「빠진 50주 넣기」(평균 11,448.5) · 같은 26주 = 이미 넣은 매매 · 16주(적음) = 이미 넣은 매매',
    [h1.status, h1.gap, h2.status, h3.status], ['oldmix', { qty: 50, price: 11448.5, cur: 26 }, 'dup', 'dup']);
  eq('#R59c 이름이 대부분 같으면 그 계좌 종목(글자 인식 「미국A벨류」 = 「미국AI밸류」 · 다른 운용사·다른 종목은 아님)',
    (() => { const its = [{ type: 'stock', code: '441640', name: 'KODEX 미국배당커버드콜액티브' }, { type: 'stock', code: '490590', name: 'RISE 미국AI밸류체인데일리고정커버드콜' }];
      return [P.matchTradeIndex({ code: '', name: 'RISE 미국A벨류체인데일리고정커버드콜' }, its), P.matchTradeIndex({ code: '', name: 'TIGER 미국AI밸류체인데일리고정커버드콜' }, its), P.matchTradeIndex({ code: '', name: 'RISE 미국배당커버드콜' }, its)]; })(), [1, -1, -1]);
  // 과표 계산기 — 사용자 화면(12.02 계산기 26주 · 사진 76주): 바로 넣지 않고 묻는다 → 고른 것만 지금 행 위에
  const tx = { ...pa, taxBaseHistory: { '441640': { events: [{ id: 'c1', date: '2026-12-02', prevQty: 75, change: 26, purchasePrice: 11440, taxBasePrice: 0 }, { id: 'c2', date: '2026-12-11', prevQty: 101, change: -90, sellPrice: 11115, taxBasePrice: 0 }] } } };
  const lowLines = shot(LOWER);
  const tk = R.planTaxPhotos(tx, [], [lowLines], T14).stocks[0];
  const tAsk = tk.plan.find(r => r.status === 'ask');
  eq('#R60 과표 계산기 12.02 — 계산기 26주 · 사진 76주(16·10·10·5·35) = 묻기(넣지 않음) · 빠진 50주 = 10·5·35',
    [tk.kind, tk.kept, tk.more, R.taxNextEvents(tk, tx, () => 'x'), tAsk.cur, tAsk.gap && tAsk.gap.qty, tAsk.gap && tAsk.gap.lines.map(x => x[0])],
    ['same', 1, { grow: 0, ask: 1 }, null, { qty: 26, price: 11440, n: 1, id: 'c1' }, 50, [10, 5, 35]]);
  const gEv = R.taxAskEvents(tx, '441640', tAsk, 'gap', () => 'g1');
  const pEv = R.taxAskEvents(tx, '441640', tAsk, 'photo', () => 'p1');
  eq('#R60 고르면 그 것만 — 「빠진 50주」 = 새 행(전일 수량 = 자산검증 12.01 보유 14) · 「사진대로」 = 그 행 76주 · 「그대로」 = 바꾸지 않음',
    [gEv.length, gEv[2].change, gEv[2].prevQty, gEv[2].purchasePrice, pEv.length, pEv[0].change, pEv[0].purchasePrice, R.taxAskEvents(tx, '441640', tAsk, 'keep', () => 'k')],
    [3, 50, 14, 11448.5, 2, 76, 11445.59, null]);
  const tx2 = { ...tx, taxBaseHistory: { '441640': { events: gEv } } };
  eq('#R60 고른 뒤 같은 사진 다시 = 이미 같음(두 번 넣지 않음)', R.planTaxPhotos(tx2, [], [lowLines], T14).stocks[0].plan.map(r => r.status), ['same']);
  const tx3 = { ...tx, taxBaseHistory: { '441640': { events: [{ id: 'd1', date: '2026-12-02', prevQty: 14, change: 76, purchasePrice: 11400, taxBasePrice: 0 }] } } };
  const sp = R.planTaxPhotos(tx3, [], [lowLines], T14).stocks[0];
  const spAsk = sp.plan[0];
  eq('#R60b 수량은 같은데(76주) 단가가 다르면(11,400 · 사진 11,445.59) 묻는다 — 고를 것 = 사진 단가로·그대로 · 고르면 그 행 단가만',
    [spAsk.status, spAsk.cur, (await import(pathToFileURL(join(ROOT, 'src/taxCalcPaste.ts')).href)).pasteAskChoices(spAsk), R.taxAskEvents(tx3, '441640', spAsk, 'photo', () => 'z').map(e => [e.change, e.purchasePrice])],
    ['ask', { qty: 76, price: 11400, n: 1, id: 'd1' }, ['photo', 'keep'], [[76, 11445.59]]]);
}

// ── 미래에셋 「주식체결/미체결 · 주문내역」(사용자 사진 2026-12-16 — ISA 매도 3줄 · 「사진으로 맞추기」가 「바꿀 것이 없습니다」로 끝났던 것) ──
// FXMS = verify-trade-ocr 의 FX15 와 같은 실제 엔진 출력(계좌번호·이름은 가림) · right = 옆으로 밀어 찍은 화면을 다시 그려 읽은 것.
const FXMS = {"ms_orders":[["58",0.99,0.825,0.036,0.917,0.067],["12:53",1,0.096,0.033,0.271,0.07],["거래내역",1,0.793,0.124,0.928,0.158],["주식체결/미체결",1,0.122,0.122,0.449,0.163],["<",0.84,0.058,0.132,0.086,0.157],["870-0000-0000-0[ISA(중개형)] 홍길동",1,0.048,0.215,0.672,0.245],["V",0.66,0.91,0.224,0.942,0.239],["전체",1,0.046,0.296,0.138,0.335],["체결",1,0.152,0.296,0.243,0.335],["미체결",1,0.268,0.296,0.389,0.335],["주문내역",1,0.416,0.297,0.567,0.335],["이번달",1,0.603,0.393,0.715,0.431],["1개월",1,0.367,0.394,0.469,0.431],["1주일",1,0.125,0.393,0.228,0.432],["V",0.27,0.89,0.407,0.912,0.42],["최근",0.9,0.334,0.474,0.421,0.515],["매도√",1,0.043,0.474,0.178,0.515],["Q",0.95,0.843,0.477,0.9,0.517],["거래소",1,0.669,0.552,0.776,0.588],["주문일자",0.99,0.099,0.554,0.235,0.587],["주문번호",0.98,0.406,0.555,0.539,0.586],["주문수량",0.98,0.877,0.556,1.004,0.586],["V",0.31,0.969,0.591,0.983,0.6],["매매구분",1,0.406,0.604,0.54,0.638],["가격구분",1,0.656,0.604,0.789,0.638],["주문단가",1,0.877,0.606,1.005,0.637],["종목명",1,0.113,0.605,0.22,0.638],["KRX",1,0.728,0.665,0.818,0.701],["65825",1,0.351,0.669,0.462,0.701],["2026.12.16",1,0.02,0.671,0.194,0.699],["ETF매도",1,0.352,0.7,0.48,0.733],["보통",1,0.728,0.699,0.819,0.737],["TIGER글로벌AI",0.98,0.021,0.703,0.31,0.734],["22,22",0.97,0.906,0.701,1.006,0.736],["KRX",1,0.729,0.776,0.818,0.811],["65274",1,0.352,0.78,0.462,0.81],["2026.12.16",1,0.021,0.782,0.194,0.81],["ETF매도",1,0.351,0.811,0.481,0.844],["TIGER글로벌AI",0.97,0.02,0.814,0.31,0.845],["22,19",0.95,0.907,0.812,1.006,0.846],["보통",1,0.729,0.811,0.817,0.847],["KRX",1,0.729,0.886,0.818,0.922],["2",0.9,0.982,0.894,1,0.915],["62640",1,0.352,0.889,0.461,0.921],["2026.12.16",1,0.02,0.891,0.193,0.92],["ETF매도",1,0.352,0.922,0.48,0.954],["TIGER글로벌AI",0.97,0.021,0.924,0.311,0.955],["보통",1,0.729,0.921,0.815,0.958],["22,15",0.96,0.906,0.923,1.007,0.957]],"ms_orders_right":[["주식체결/미체결",1,0.129,0.126,0.459,0.161],["870-0000-0000-0 [ISA(중개형)] 홍길동",1,0.049,0.221,0.632,0.247],["주문내역",1,0.37,0.302,0.526,0.335],["전체 체결 미체결",1,0.05,0.303,0.334,0.334],["매도v최근",0.94,0.048,0.482,0.24,0.512],["주문일자",1,0.09,0.556,0.224,0.585],["미체결수량",1,0.828,0.557,0.991,0.585],["체결수량",1,0.609,0.557,0.744,0.585],["주문수량",1,0.382,0.556,0.515,0.586],["체결단가",1,0.608,0.604,0.744,0.634],["주문단가",1,0.381,0.604,0.515,0.633],["종목명",1,0.104,0.604,0.207,0.634],["주문상태",1,0.857,0.605,0.99,0.634],["1",0.99,0.478,0.67,0.518,0.697],["2026.12.16",1,0.011,0.671,0.185,0.696],["1",0.99,0.708,0.671,0.746,0.697],["O",0.79,0.958,0.672,0.989,0.696],["22,225",1,0.628,0.695,0.745,0.725],["22,225",1,0.4,0.695,0.517,0.725],["TIGER글로벌AI",0.95,0.01,0.698,0.25,0.723],["체결",1,0.913,0.696,0.993,0.727],["2026.12.16",1,0.01,0.779,0.185,0.805],["1",0.96,0.479,0.779,0.517,0.805],["1",0.99,0.708,0.779,0.745,0.805],["O",0.81,0.959,0.78,0.989,0.805],["22,195",1,0.628,0.804,0.745,0.833],["22,195",1,0.4,0.804,0.517,0.833],["TIGER글로벌AI",0.93,0.01,0.806,0.25,0.832],["체결",1,0.914,0.804,0.993,0.835],["2026.12.16",1,0.01,0.887,0.185,0.913],["2",1,0.708,0.887,0.746,0.914],["2",1,0.48,0.887,0.518,0.914],["O",0.76,0.96,0.888,0.989,0.914],["TIGER글로벌AI",0.94,0.01,0.914,0.25,0.94],["22,150",1,0.628,0.912,0.745,0.942],["22,150",0.91,0.401,0.912,0.516,0.943],["체결",1,0.914,0.912,0.993,0.943]],"ms_orders_left_mock":[["주식체결/미체결",1,0.129,0.126,0.459,0.161],["870-0000-0000-0 [ISA(중개형)] 홍길동",1,0.049,0.221,0.632,0.247],["주문내역",1,0.369,0.302,0.526,0.335],["전체 체결 미체결",1,0.05,0.303,0.335,0.334],["매도v최근",0.94,0.048,0.482,0.24,0.512],["주문번호",0.98,0.369,0.556,0.501,0.585],["주문일자",1,0.085,0.556,0.22,0.586],["거래소",1,0.626,0.555,0.731,0.586],["주문수량",0.99,0.858,0.556,0.992,0.586],["매매구분",1,0.366,0.604,0.502,0.634],["종목명",1,0.098,0.604,0.204,0.634],["주문단가",1,0.857,0.605,0.992,0.634],["가격구분",1,0.611,0.604,0.745,0.635],["65825",1,0.313,0.656,0.419,0.684],["KRX",1,0.571,0.655,0.647,0.685],["2026.12.16",1,0.01,0.671,0.186,0.697],["1",0.99,0.955,0.67,0.994,0.698],["22,225",0.92,0.875,0.694,0.994,0.726],["TIGER글로벌AI",0.97,0.01,0.698,0.25,0.723],["ETF매도",1,0.314,0.71,0.433,0.739],["보통",1,0.571,0.709,0.652,0.74],["KRX",1,0.571,0.763,0.646,0.793],["65274",1,0.313,0.765,0.419,0.793],["2026.12.16",1,0.01,0.779,0.186,0.805],["1",1,0.956,0.778,0.995,0.806],["22,195",1,0.876,0.803,0.993,0.834],["TIGER글로벌AI",0.93,0.01,0.806,0.251,0.832],["ETF매도",1,0.313,0.818,0.433,0.848],["보통",1,0.572,0.817,0.651,0.85],["KRX",1,0.571,0.871,0.645,0.902],["62640",1,0.313,0.872,0.419,0.901],["2026.12.16",1,0.01,0.887,0.186,0.913],["2",1,0.956,0.886,0.995,0.915],["TIGER글로벌AI",0.95,0.01,0.913,0.251,0.94],["22,150",1,0.876,0.912,0.993,0.943],["ETF매도",1,0.314,0.927,0.433,0.956],["보통",1,0.574,0.927,0.651,0.958]]};
if (R && O && P && HP && U) {
  const LM = (k) => FXMS[k].map(([text, conf, x0, y0, x1, y1]) => ({ text, conf, x0, y0, x1, y1 }));
  const T16 = '2026-12-16';
  const isa = () => ({ id: 'isa', accountType: 'portfolio', baselineDate: '2026-10-28', holdingSnapshots: [], portfolio: [
    { id: 'd', type: 'deposit', depositAmount: 1000 }, { id: 'g', type: 'stock', code: '456600', name: 'TIGER 글로벌AI액티브', quantity: 10, investAmount: 200000 }] });
  const GC = HP.syncCandidates(isa().portfolio);
  const r1 = R.photoRouteOf(LM('ms_orders'), GC, T16), r2 = R.photoRouteOf(LM('ms_orders_right'), GC, T16);
  eq('#R61 사진 그대로 → 주문내역(other) 매매 3줄(전에는 알 수 없는 화면 → AI 잔고 읽기 → 「바꿀 것이 없습니다」)',
    [r1.kind, (r1.other?.trades || []).length, r2.kind], ['other', 3, 'other']);
  const one = R.ocrTradePlan(isa(), [r1.other.trades], [], () => 0, { today: T16 });
  eq('#R62 한 장만 = 수량·단가 칸이 잘려 기록하지 않음 · 결과 3줄 「확인 필요」 + 까닭(오른쪽 칸이 보이게 한 장 더 찍어 함께)',
    [one.out.applied, one.out.results.map(r => r.status), one.out.results.every(r => /오른쪽/.test(r.why || '') && /함께 올려/.test(r.why || ''))], [0, ['check', 'check', 'check'], true]);
  const two = R.ocrTradePlan(isa(), [r1.other.trades, r2.other.trades], [], () => 0, { today: T16 });
  const log = (two.out.next.tradeLog || []).map(e => [e.d, e.code, e.side, e.qty, Math.round(e.price * 100) / 100]);
  eq('#R63 왼쪽 + 오른쪽 두 장 → 매도 4주(1·1·2)를 매매 내역에 · 같은 날 합친 단가 22,180 · 계좌 수량 10 그대로 · 합친 줄 3',
    [two.out.applied, log, two.out.next.portfolio.find(i => i.code === '456600').quantity, two.merge.joined, two.merge.orphans, two.checks.length],
    [1, [['2026-12-16', '456600', 'sell', 4, 22180]], 10, 3, 0, 0]);
  eq('#R64 오른쪽 사진만 = 매매구분이 없어 넣지 않음(짝 없는 줄 3)', [R.ocrTradePlan(isa(), [r2.other.trades], [], () => 0, { today: T16 }).out.applied,
    R.ocrTradePlan(isa(), [r2.other.trades], [], () => 0, { today: T16 }).merge.orphans], [0, 3]);
  eq('#R65 두 장을 따로 올려도 겹친 사진 확인 창은 뜨지 않음(합친 뒤 한 장)', R.tradeMergeAsk(isa(), [r1.other.trades, r2.other.trades], () => 0), null);
}

// ── 연금저축 거래내역(분배금 입금 3줄 + 예탁금이용료) · 이 앱의 「분배금 › 입금」 화면을 찍은 사진(사용자 신고 2026-12-25 「오류 수정」) ──
// FXAP = 그 사진 두 장의 실제 엔진 출력(계좌번호·이름·예수금 잔액은 바꿔 적음).
const FXAP = {"pension_div_list":[["75",0.93,0.703,0.022,0.922,0.05],["07:40",1,0.094,0.023,0.273,0.05],["체결/미체결",0.99,0.754,0.088,0.93,0.111],["<거래내역",1,0.043,0.088,0.307,0.116],["<",0.9,0.947,0.107,0.995,0.145],["계좌별",1,0.043,0.147,0.166,0.175],["퇴직연금별",1,0.19,0.149,0.376,0.174],["720-0000-0000-0 [연금저축계좌(신)]홍길동",0.98,0.045,0.231,0.755,0.254],["V",0.83,0.9,0.236,0.945,0.252],["CMA거래포함",1,0.692,0.287,0.918,0.311],["입금√",0.88,0.041,0.286,0.179,0.317],["3개월",1,0.622,0.337,0.729,0.364],["1개월",1,0.457,0.337,0.561,0.364],["1주일",1,0.278,0.337,0.384,0.364],["오늘",1,0.114,0.338,0.201,0.364],["2026.04.29",0.96,0.543,0.404,0.747,0.429],["2026.04.01",0.99,0.067,0.404,0.267,0.429],["~",0.99,0.48,0.413,0.517,0.426],["거래금액",1,0.763,0.466,0.903,0.492],["거래일자",1,0.095,0.466,0.237,0.493],["종목명",1,0.444,0.467,0.555,0.493],["예수금잔액",0.99,0.75,0.503,0.916,0.527],["거래종류",1,0.094,0.502,0.238,0.528],["세금+수수료",1,0.408,0.504,0.59,0.527],["삼성 KODEX 미국",1,0.356,0.531,0.631,0.553],["배당커버드콜S",0.98,0.354,0.55,0.626,0.573],["58,410",1,0.848,0.549,0.987,0.576],["2026/04/17",1,0.016,0.549,0.234,0.577],["10,215",1,0.848,0.574,0.985,0.601],["ETF/상장클래스 분배금입",1,0.018,0.578,0.291,0.599],["2026/04/10",1,0.017,0.628,0.232,0.653],["2,249",1,0.868,0.627,0.984,0.655],["1,805",1,0.867,0.651,0.985,0.68],["예탁금이용료입금",1,0.018,0.656,0.233,0.677],["삼성 KODEX 미국",1,0.355,0.686,0.632,0.708],["성장커버드콜액",0.99,0.355,0.706,0.638,0.728],["93",1,0.916,0.704,0.986,0.732],["2026/04/02",1,0.018,0.706,0.232,0.732],["12,345,443",0.99,0.783,0.731,0.984,0.755],["ETF/상장클래스 분배금입",1,0.019,0.734,0.292,0.753],["신한 SOL 국제금",1,0.354,0.764,0.621,0.787],["커버드콜액티브",1,0.353,0.783,0.638,0.806],["33,762",1,0.849,0.781,0.985,0.81],["2026/04/01",1,0.017,0.783,0.229,0.809],["12,345,350",1,0.781,0.808,0.983,0.833],["ETF/상장클래스 분배금입",1,0.019,0.812,0.292,0.832],["|국내주식",1,0.559,0.902,0.711,0.92],["|국내주스",1,0.693,0.902,0.836,0.92],["국낸준식",0.88,0.444,0.901,0.573,0.921],["=",0.77,0.054,0.901,0.116,0.925],["광식",0.69,0.328,0.899,0.412,0.939],["홈",0.87,0.209,0.907,0.256,0.93],["‘잔고\">",0.79,0.741,0.914,0.857,0.935],["현재가",1,0.457,0.916,0.561,0.936],["'주문",0.87,0.605,0.916,0.682,0.936],["메뉴",1,0.049,0.924,0.122,0.949]],"app_div_paid":[["07:41",1,0.099,0.023,0.27,0.05],["75",0.94,0.701,0.022,0.922,0.051],["0",0.54,0.66,0.086,0.74,0.114],["G",0.91,0.563,0.086,0.63,0.114],["2026v",0.95,0.78,0.088,0.94,0.113],["<연금저축600",1,0.04,0.088,0.387,0.115],["<",0.47,0.945,0.108,0.994,0.147],["<",0.7,0.907,0.167,0.945,0.179],["입력3/3",1,0.17,0.159,0.307,0.187],["826,475원",1,0.685,0.159,0.888,0.188],["7월",1,0.036,0.159,0.123,0.189],["7월 평가 1.27%",1,0.345,0.195,0.573,0.216],["현재 평가 1.41%",1,0.647,0.195,0.884,0.216],["7월 원금 1.53%",1,0.04,0.194,0.271,0.217],["<",0.46,0.902,0.247,0.943,0.262],["715,770원",1,0.687,0.241,0.89,0.268],["입력 3/3",0.99,0.171,0.241,0.307,0.269],["6월",1,0.036,0.241,0.121,0.271],["현재 평가 1.22%",1,0.646,0.276,0.885,0.299],["6월 원금 1.35%",1,0.04,0.277,0.271,0.299],["6월 평가 0.95%",1,0.345,0.277,0.574,0.298],["입력4/4",0.97,0.171,0.324,0.307,0.351],["860,552원",1,0.686,0.324,0.889,0.351],["V",0.52,0.9,0.329,0.946,0.346],["5월",0.99,0.038,0.323,0.121,0.352],["현재 평가 1.47%",1,0.647,0.357,0.886,0.381],["5월 원금 1.63%",0.99,0.04,0.358,0.273,0.381],["5월평가1.14%",1,0.343,0.358,0.575,0.381],["입력2/3",0.99,0.171,0.405,0.309,0.433],["4월",1,0.038,0.405,0.122,0.433],["92,172원",1,0.707,0.405,0.888,0.434],[">",0.52,0.904,0.412,0.944,0.427],["현재 평가 0.16%",0.95,0.646,0.44,0.885,0.463],["4월 평가 0.14%",1,0.341,0.441,0.575,0.463],["4월 원금 0.17%",1,0.04,0.44,0.273,0.464],["58,410원",0.97,0.777,0.488,0.962,0.516],["KODEX미국배당커버드콜액티브",1,0.042,0.503,0.538,0.525],["과세 0",0.81,0.857,0.516,0.965,0.544],["예상 398,000원",0.94,0.698,0.566,0.958,0.591],["RISE 미국AI벨류체인데일리고정커버드콜",0.98,0.043,0.586,0.659,0.607],["입력",1,0.847,0.597,0.931,0.627],["33,762원",1,0.776,0.652,0.961,0.681],["SOL국제금커버드콜액티브",1,0.044,0.667,0.454,0.689],["과세-",0.99,0.861,0.68,0.967,0.709],["451,134원",1,0.687,0.728,0.89,0.755],["V",0.56,0.9,0.733,0.946,0.751],["입력4/4",1,0.169,0.729,0.307,0.756],["3월",1,0.036,0.728,0.123,0.757],["현재 평가 0.77%",1,0.646,0.762,0.886,0.786],["3월 원금 0.85%",1,0.04,0.763,0.271,0.786],["3월 평가0.74%",0.96,0.342,0.763,0.575,0.785],["456,963원",1,0.688,0.81,0.889,0.837],["V",0.6,0.902,0.816,0.944,0.831],["입력4/4",0.93,0.171,0.81,0.307,0.838],["2월",0.97,0.037,0.81,0.123,0.839],["2월 평가0.74%",1,0.343,0.846,0.574,0.867],["현재 평가 0.78%",0.99,0.648,0.845,0.885,0.868],["2월 원금 0.86%",1,0.039,0.845,0.271,0.868],["입력6/6",0.99,0.171,0.891,0.307,0.919],["594,052원",1,0.686,0.892,0.891,0.92],["V",0.73,0.906,0.899,0.942,0.913],["1월",1,0.036,0.892,0.123,0.921],["현재 평가 1.01%",1,0.646,0.927,0.885,0.949],["1월 평가 0.94%",1,0.344,0.928,0.575,0.949],["1월 원금 1.12%",0.97,0.041,0.927,0.271,0.95]]};
if (R && O && P && HP && U) {
  const LA = (k) => FXAP[k].map(([text, conf, x0, y0, x1, y1]) => ({ text, conf, x0, y0, x1, y1 }));
  const T25 = '2026-12-25';
  const st = (id, code, name) => ({ id, type: 'stock', code, name, quantity: 1, investAmount: 1 });
  const pen = { id: 'pen', accountType: 'pension', holdingSnapshots: [], actualDividend: {}, dividendTaxAmounts: {},
    portfolio: [{ id: 'd', type: 'deposit', depositAmount: 1 }, st('k', '441640', 'KODEX 미국배당커버드콜액티브'), st('r', '490590', 'RISE 미국AI밸류체인데일리고정커버드콜'), st('s', '0072R0', 'SOL 국제금커버드콜액티브')] };
  const pc = HP.syncCandidates(pen.portfolio);
  const rt = R.photoRouteOf(LA('pension_div_list'), pc, T25);
  eq('#R66 연금저축 거래내역 → 분배금 입금 3줄(예탁금이용료는 아님)', [rt.kind, (rt.other?.divs || []).map(d => [d.date, d.net])],
    ['other', [['2026-04-17', 58410], ['2026-04-02', 93], ['2026-04-01', 33762]]]);
  const op = (pf) => R.divPhotoOpts(() => pf, (x, code, date, year) => `${year}-${date.slice(5, 7)}`, 2026);
  const show = (pf) => R.planDivRows(rt.other.divs, pf, op(pf)).map(x => [x.net, x.status, x.code || null]);
  eq('#R67 이 계좌에 없는 「미국성장커버드콜」 93원 → 「미국배당커버드콜」에 저절로 넣지 않는다(고르기) · 나머지는 제 종목', show(pen),
    [[58410, 'set', '441640'], [93, 'pick', null], [33762, 'set', '0072R0']]);
  const old = { ...pen, holdingSnapshots: [{ date: '2026-03-20', items: [st('q', '0144L0', 'KODEX 미국성장커버드콜액티브'), st('k', '441640', 'KODEX 미국배당커버드콜액티브')] }] };
  eq('#R68 전에 가지고 있던(지금은 지운) 종목의 입금 = 그 종목 코드로 · 과표 계산기 후보(divCandsOf)는 지금 종목만', [show(old)[1], R.divPhotoCandsOf(old).map(c => c.code), R.divCandsOf(old).map(c => c.code)],
    [[93, 'set', '0144L0'], ['441640', '490590', '0072R0', '0144L0'], ['441640', '490590', '0072R0']]);
  const own = LA('app_div_paid');
  eq('#R69 이 앱의 「분배금 › 입금」 화면 = app(AI 잔고 읽기로 넘기지 않음) · 증권사 거래내역·잔고·주문 화면은 아님',
    [R.photoRouteOf(own, pc, T25).kind, R.isOwnDivShot(LA('pension_div_list')), Object.keys(FX).filter(k => R.isOwnDivShot(L(k))), R.isOwnDivShot(null)], ['app', false, [], false]);
}

console.log('\n── 파트② 배선 ──');
const hp = stripComments(read('src/components/HoldingsPhotoSync.tsx'));
const pr = stripComments(read('src/photoRoute.ts'));
const app = stripComments(read('src/App.tsx'));
const dst = stripComments(read('src/components/DividendSummaryTable.tsx'));
const ex = stripComments(read('src/components/PhotoExtraResult.tsx'));
const tw = stripComments(read('src/components/TradePhotoSync.tsx'));
ok('#W1 photoRoute는 tradeOcr·tradePhoto·holdingsPhoto·taxCalcPaste·utils(.ts)만 import(React·화면 없음)',
  [...pr.matchAll(/^import [^\n]* from '([^']+)';/gm)].map(m => m[1]).join(',') === './tradeOcr.ts,./tradePhoto.ts,./holdingsPhoto.ts,./taxCalcPaste.ts,./utils.ts');
const ocrFn = (hp.match(/const ocrFiles = async \(list\) => \{[\s\S]*?\n  \};/) || [''])[0];
const procFn = (hp.match(/const processPhotos = \(photos, unknown0, files, merge\) => \{[\s\S]*?\n  \};/) || [''])[0];
ok('#W2 사진 맞추기 창 — 사진마다 photoRouteOf로 갈 곳 · 잔고 밖 사진(others)은 잔고보다 먼저 넣는다 · AI(2순위)는 아무것도 못 알아봤을 때만',
  /import \{ photoRouteOf, photoCashKey, ocrTradePlan, tradeMergeAsk, closeOfMap, divPhotoOpts, planDivRows, divPlaceYear, divTodo, divDone, divPhotoCandsOf, planTaxPhotos, taxNextEvents, taxAskEvents, photoAcctsOf, acctOfPhoto, planPhotoAccounts, shotDateOf, planUsDivPhoto, usDivTodo \} from '\.\.\/photoRoute';/.test(hp)
  && /const r = photoRouteOf\(lines, cands, today\);/.test(procFn) && /else if \(r\.kind === 'other'\) others\.push\(\{ \.\.\.r\.other, divs: \(r\.other\.divs \|\| \[\]\)\.map\(d => \(d\.date \? d : \{ \.\.\.d, date: p\.shot \|\| today \}\)\), usDivs: \(r\.other\.usDivs \|\| \[\]\)\.map\(d => \(\{ \.\.\.d, shot: p\.shot \}\)\) \}\);/.test(procFn)
  && procFn.indexOf("const extra = anyOther ? applyOthers(others, holds, today, merge || 'once') : null;") > 0
  && procFn.indexOf('const extra = anyOther') < procFn.indexOf('applyHoldText(')
  && procFn.indexOf('if (holds.length === 0 && (cashPlan || extra)) {') > 0
  && procFn.indexOf('if (holds.length === 0 && (cashPlan || extra)) {') < procFn.indexOf('if (holds.length === 0 && !needKey && files && files.length) { readAndApply(files, true); return; }'));
ok('#W2c 이 앱의 화면을 찍은 사진 — AI로 넘기기 전에 알리고 끝 · 인식 실패 기록 안 남김 · 「이미 같습니다」는 같은 종목이 있을 때만',
  /else if \(r\.kind === 'app'\) own\+\+;/.test(procFn) && procFn.indexOf('if (holds.length === 0 && own > 0 && unknown === 0) {') > 0
  && procFn.indexOf('own > 0 && unknown === 0') < procFn.indexOf('readAndApply(files, true)') && /viewingAs \|\| run\.own\) return;/.test(hp)
  && /run\.plan\.rows\.some\(r => r\.kind === 'same'\) \? '바꿀 것이 없습니다 — 사진과 이 계좌가 이미 같습니다\.' : '넣은 것이 없습니다/.test(hp)
  && /ex\.div = \{ plan[^\n]*cands: divPhotoCandsOf\(acct\)/.test(hp));
// 사진 속 계좌번호 → 계좌(사용자 확정 2026-12-08) — 글자 인식은 한 번만 · 다른 계좌면 App이 그 계좌로 바꾼 뒤 읽어 둔 글자로 이어서
const goFn = (hp.match(/const goAccount = \(pid, idx, q, tail\) => \{[\s\S]*?\n  \};/) || [''])[0];
ok('#W2b 계좌 정하기 — 사진마다 acctOfPhoto(photoAcctsOf) → planPhotoAccounts · 정하지 못하면 고르기(phase pick) · 다른 계좌면 onPickAccount 뒤 accountId가 바뀌면 processRef로 이어서(다시 읽지 않음)',
  /const accts = photoAcctsOf\(portfoliosRef\.current\);/.test(ocrFn) && /const per = photos\.map\(p => acctOfPhoto\(p\.lines, accts\)\);/.test(ocrFn)
  && /const cands0 = syncCandidates\(itemsRef\.current\);\s*const plan = planPhotoAccounts\(per, accountId, photos\.map\(p => photoCashKey\(p\.lines, cands0, today\)\)\);/.test(ocrFn) && /if \(!plan\.id\) \{ setRun\(\{ phase: 'pick', n \}\); return; \}/.test(ocrFn)
  && /shot: shotDateOf\(add\[i\] && add\[i\]\.lastModified, today\)/.test(ocrFn) && !/photoRouteOf\(/.test(ocrFn)
  && /if \(pid === accountId\) \{ processPhotos\(photos, q\.unknown, files\); return; \}/.test(goFn)
  && goFn.indexOf('pendingRef.current = { pid, photos, files, unknown: q.unknown, run: runId.current };') > 0 && goFn.indexOf('pendingRef.current =') < goFn.indexOf('onPickAccount(pid);')
  && /if \(!p \|\| p\.pid !== accountId \|\| p\.run !== runId\.current\) return;\s*pendingRef\.current = null;\s*if \(processRef\.current\) processRef\.current\(p\.photos, p\.unknown, p\.files\);\s*\}, \[accountId\]\);/.test(hp)
  && /processRef\.current = processPhotos;/.test(hp));
const othFn = (hp.match(/const applyOthers = \(others, holds, today, merge\) => \{[\s\S]*?\n  \};/) || [''])[0];
ok('#W3 주문·체결내역 → 주문내역 창과 같은 ocrTradePlan(같은 묶음의 잔고 = 기준) · 넣기는 patchAccount(그 계좌만) · 되돌리기 스냅샷',
  /const tp = ocrTradePlan\(acct, per, holds, closeOfMap\(shmRef\.current\), \{ today, merge \}\);/.test(othFn) && /undo = tradePhotoUndo\(acct\);/.test(othFn)
  && /patchAccount\(p => runTradePhoto\(p, tp\.apply, \{ \.\.\.tp\.opts, accountType: p\.accountType \}\)\.next\);/.test(othFn)
  && /const tp = ocrTradePlan\(acct, perTrades, holds, closeOfMap\(shmRef\.current\), \{ today, cashOn: cash, merge \}\);/.test(tw));
ok('#W4 분배금 입금 → 이 계좌 국내 종목 · 해외 계좌·분배금 현황을 안 쓰는 계정은 넣지 않음 · 올해만 바로(지난 해는 「넣기」) · 고르면 사진 이름 배움',
  /if \(!usd && acct && divExYm && onDividend\) \{/.test(othFn) && /putDivRows\(planDivRows\(rows, acct, divOptsNow\(\)\)\)/.test(othFn)
  && /const divOptsNow = \(\) => divPhotoOpts\(acctNow, divExYm, Number\(getTodayKST\(\)\.slice\(0, 4\)\)\);/.test(hp)
  && /todo\.forEach\(\(\{ r \}\) => onDividend\(r\.pid, r\.code, r\.exYm, r\.net, r\.tax\)\);/.test(hp)
  && /learnPhotoName\(d\.plan\[i\]\.name, c\.code\);/.test(hp) && /const next = divPlaceYear\(d\.plan, i, divOptsNow\(\)\);/.test(hp));
const undoFn = (hp.match(/const undoApply = \(\) => \{[\s\S]*?\n  \};/) || [''])[0];
ok('#W5 되돌리기 하나 = 잔고 · 예수금 · 매매(스냅샷) · 분배금(넣기 전 값, 뒤에서부터)',
  /if \(u\) applyItems\(prev => undoHoldingsPlan\(prev, u\)\);/.test(undoFn) && /if \(cp\) applyItems\(prev => undoCashPlan\(prev, cp\)\);/.test(undoFn)
  && /if \(tu && patchAccount\) patchAccount\(p => undoTradePhoto\(p, tu\)\);/.test(undoFn)
  && /\[\.\.\.dv\]\.reverse\(\)\.forEach\(r => onDividend\(r\.pid, r\.code, r\.exYm, r\.before\?\.amt \?\? null, r\.before\?\.tax \?\? null\)\)/.test(undoFn));
ok('#W6 결과 화면(PhotoExtraResult) — 보여 주기·고르기뿐(fetch·저장 없음) · 되돌리기 단추는 한 곳',
  /import PhotoExtraResult from '\.\/PhotoExtraResult';/.test(hp) && /<PhotoExtraResult ex=\{run\.ocr\} phase=\{run\.phase\} usd=\{usd\} onPickDiv=\{pickDivRow\} onYearDiv=\{yearDivRow\}/.test(hp)
  && /onUndo=\{run\.phase === 'done' && !holdUndoShown &&/.test(hp) && !/fetch\(|setPortfolios|localStorage|sessionStorage/.test(ex) && /onClick=\{\(\) => onYearDiv\(i\)\}/.test(ex));
ok('#W7 App — 사진 맞추기 창에 그 계좌 patchAccount·종가 표 · 분배금은 분배금 현황을 쓰는 계정만(관리자·feature3) · 쓰기 = 분배금 현황과 같은 함수 · 해외 계좌는 미국 휴장일',
  /import DividendSummaryTable, \{ divPayExYm \} from '\.\/components\/DividendSummaryTable';/.test(app)
  && /const hpPid = holdPhotoPid && holdPhotoPid !== '\*' \? holdPhotoPid : null;/.test(app)
  && /<HoldingsPhotoSync[\s\S]*?accountId=\{hpPid \|\| ''\}/.test(app)
  && /<HoldingsPhotoSync[\s\S]*?patchAccount=\{\(fn\) => \{ const pid = hpPid; if \(pid\) setPortfolios\(prev => prev\.map\(p => \(p\.id !== pid \? p : fn\(p\)\)\)\); \}\}\s*stockHistoryMap=\{stockHistoryMap\}/.test(app)
  && /divExYm=\{\(\(authUser\?\.email \|\| ''\)\.toLowerCase\(\) === ADMIN_EMAIL\.toLowerCase\(\) \|\| userFeatures\.feature3\) \? \(pf, code, date, year\) => divPayExYm\(pf, code, date, \(pf\?\.accountType === 'overseas' \? marketHolidays\?\.us : marketHolidays\?\.kr\) \|\| \[\], year\) : null\}/.test(app)
  && /onDividend=\{\(\(authUser\?\.email \|\| ''\)\.toLowerCase\(\) === ADMIN_EMAIL\.toLowerCase\(\) \|\| userFeatures\.feature3\) \? \(pid, code, ym, amt, tax\) => \{ updatePortfolioActualDividend\(pid, code, ym, amt\); updatePortfolioDividendTaxAmount\(pid, code, ym, tax\); \} : null\}/.test(app)
  && /onDividendUsd=\{\(\(authUser\?\.email \|\| ''\)\.toLowerCase\(\) === ADMIN_EMAIL\.toLowerCase\(\) \|\| userFeatures\.feature3\) \? \(pid, code, ym, usd, krw, tax\) => \{ updatePortfolioActualAfterTaxUsd\(pid, code, ym, usd\); updatePortfolioActualAfterTaxKrw\(pid, code, ym, krw\); updatePortfolioDividendTaxAmount\(pid, code, ym, tax\); \} : null\}/.test(app)
  && /onPickAccount=\{\(pid\) => \{ setHoldPhotoPid\(pid\); if \(pid !== activePortfolioId \|\| showIntegratedDashboard\) switchToPortfolioWithSnapshot\(pid\); \}\}/.test(app));
ok('#W7b 해외 배당 상세·해외배당 표 → 해외 계좌만 · 분배금 현황을 쓰는 계정만 · 세후 $·세후 원·세금 원(휴대폰 해외 입력 칸과 같은 세 값 — 원화를 찍지 않은 사진은 원화 칸 그대로) · 되돌리기 = 넣기 전 값(뒤에서부터) · 결과 줄 = 지급월',
  /if \(usd && acct && divExYm && onDividendUsd\) ex\.usDiv = \{ plan: putUsDivRows\(planUsDivPhoto\(usRows, acct, usDivOpts\(today\)\)\) \};/.test(othFn)
  && /else ex\.usDivSkip = usRows\.length;/.test(othFn)
  && /todo\.forEach\(\(\{ r \}\) => onDividendUsd\(accountId, r\.code, r\.exYm, r\.netUsd, r\.netKrw != null \? r\.netKrw : \(r\.before \? r\.before\.krw : null\), r\.taxKrw != null \? r\.taxKrw : \(r\.before \? r\.before\.tax : null\)\)\);/.test(hp)
  && /\[\.\.\.uv\]\.reverse\(\)\.forEach\(r => onDividendUsd\(accountId, r\.code, r\.exYm, r\.before \? r\.before\.usd : null, r\.before \? r\.before\.krw : null, r\.before \? r\.before\.tax : null\)\)/.test(undoFn)
  && /ex\.usDiv/.test(ex) && /Number\(String\(r\.date\)\.slice\(5, 7\)\)\}월/.test(ex));
ok('#W8 저장 키(배당락월)는 분배금 현황과 같은 함수 하나(divPayExYm — buildPaySlots·buildFallbackExYms)',
  /export function divPayExYm\(pf, code, date, hol, viewYear\) \{[\s\S]{0,300}buildPaySlots\(pf\.dividendHistory\?\.\[code\], exH, hol \|\| \[\], viewYear\);\s*const fb = buildFallbackExYms\(slots, viewYear\);/.test(dst)
  && /const divExYmOf = \(pid, code, date\) => divPayExYm\(nonGoldPortfolios\.find\(p => p\.id === pid\), code, date, holidays\?\.kr \|\| \[\], viewYear\);/.test(dst));
ok('#W10 과세 화면·주문내역 → 과표 계산기 — 같은 묶음 주문내역 줄과 함께 planTaxPhotos(주문내역만이어도 · 계산기가 있는 계좌만 taxCalcOn) · 넣기 = applyTaxCalcPaste(taxNextEvents · 전일 수량은 매매를 넣은 뒤 계좌 after) · 배당 과표는 빈 달만 · 되돌리기 = 넣기 전 이벤트·채운 달 비움',
  /const ordLines = others\.filter\(o => o\.trades\)\.map\(o => o\.lines\);/.test(othFn) && /const tx = planTaxPhotos\(acct, taxLines, ordLines, today, merge\);/.test(othFn)
  && /const taxOn = !usd && !!acct && !!onTaxEvents && !!onTaxEx && taxCalcOn\(acct\);\s*if \(taxLines\.length \|\| \(ordLines\.length && taxOn\)\) \{\s*if \(taxOn\) \{/.test(othFn)
  && /import \{[^}]*\btaxCalcOn\b[^}]*\} from '\.\.\/taxCalcPaste';/.test(hp)
  && /const next = taxNextEvents\(t, after, generateId\);/.test(othFn) && /after = tp\.out\.next;/.test(othFn)
  && othFn.indexOf('after = tp.out.next;') < othFn.indexOf('const tx = planTaxPhotos(')
  && /if \(next\) onTaxEvents\(acct\.id, t\.code, next\);/.test(othFn) && /const exNew = t\.exFill\.filter\(x => x\.status === 'fill'\);/.test(othFn) && /exNew\.forEach\(x => onTaxEx\(acct\.id, t\.code, x\.ym, x\.value\)\);/.test(othFn)
  && /import \{[^}]*\bplanTaxPhotos\b[^}]*\btaxNextEvents\b[^}]*\} from '\.\.\/photoRoute';/.test(hp)
  && /if \(t\.undo\.prev\) onTaxEvents\(accountId, t\.code, t\.undo\.prev\); t\.undo\.ex\.forEach\(ym => onTaxEx\(accountId, t\.code, ym, null\)\);/.test(undoFn)
  && /return applyTaxCalcPaste\(t\.before, t\.plan, \{ newId, prevQtyOf: \(d: string\) => taxPrevQty\(acctAfter, d, t\.code\) \}\);/.test(pr));
ok('#W11 App — 과표 계산기 쓰기 = 계산기와 같은 두 함수(updateTaxBaseEvents·updateTaxBaseExPrice) · 분배금 현황을 쓰는 계정만(관리자·feature3)',
  /onTaxEvents=\{\(\(authUser\?\.email \|\| ''\)\.toLowerCase\(\) === ADMIN_EMAIL\.toLowerCase\(\) \|\| userFeatures\.feature3\) \? updateTaxBaseEvents : null\}/.test(app)
  && /onTaxEx=\{\(\(authUser\?\.email \|\| ''\)\.toLowerCase\(\) === ADMIN_EMAIL\.toLowerCase\(\) \|\| userFeatures\.feature3\) \? updateTaxBaseExPrice : null\}/.test(app));
{
  const mx = stripComments(read('src/components/KrEtfTaxMatrix.tsx'));
  ok('#W12 배당 과표 빈 달 찾기는 함수 하나(taxCalcPaste.taxExFills) — 계산기 머리 카메라도 같은 함수',
    /const exFillsOf = \(stock, exs\) => taxExFills\(portfolioRef\.current, stock\.code, exs\);/.test(mx) && /import \{[^}]*\btaxExFills\b[^}]*\} from '\.\.\/taxCalcPaste';/.test(mx)
    && /import \{[^}]*\btaxExFills\b[^}]*\} from '\.\/taxCalcPaste\.ts';/.test(pr));
}
{
  const tcp = stripComments(read('src/taxCalcPaste.ts'));
  ok('#W13 과표 계산기가 있는 계좌 종류는 표 하나(TAX_CALC_TYPES) — 분배금 현황 과표 탭 두 곳 · 사진 맞추기 창(taxCalcOn)이 같이 쓴다',
    /export const TAX_CALC_TYPES = \['portfolio', 'dividend', 'isa', 'pension', 'dc-irp'\];/.test(tcp) && /export const taxCalcOn = \(acct: any\): boolean => TAX_CALC_TYPES\.includes\(/.test(tcp)
    && (dst.match(/TAX_CALC_TYPES\.includes\(nonGoldPortfolios\[0\]\?\.accountType\)/g) || []).length === 2 && !/'dc-irp'\]\.includes\(/.test(dst)
    && /import \{[^}]*\bTAX_CALC_TYPES\b[^}]*\} from '\.\.\/taxCalcPaste';/.test(dst));
}
ok('#W14 과표 계산기 결과 줄 — 이미 같은 행 수(same)를 창이 넘기고 결과 줄이 「이미 같음 N행」으로 보인다(넣을 것 없을 때 까닭)',
  /same: t\.same, checks: t\.checks, undo,\s*asks: t\.plan\.filter\(r => r\.status === 'ask'\) \};/.test(othFn) && /same: plan\.filter\(r => r\.status === 'same' && \(!r\.note \|\| r\.note === '이미 넣은 줄'\)\)\.length/.test(pr)
  && /t\.same > 0 \? `이미 같음 \$\{t\.same\}행` : ''/.test(stripComments(read('src/components/PhotoExtraResult.tsx'))));
const ask = stripComments(read('src/components/TradeMergeAsk.tsx'));
ok('#W15 겹쳐 찍은 주문내역 — 사진 맞추기 창은 아무것도 넣기 전에 묻는다(tradeMergeAsk → phase tradeask · 답 = 같은 사진으로 processPhotos(merge))',
  procFn.indexOf("const ask = tradeMergeAsk(acctNow(), others.filter(o => o.trades).map(o => o.trades), closeOfMap(shmRef.current));") > 0
  && procFn.indexOf('const ask = tradeMergeAsk(') < procFn.indexOf('const extra = anyOther ? applyOthers(')
  && procFn.indexOf('const ask = tradeMergeAsk(') < procFn.indexOf('applyItems(prev => applyCashPlan(prev, cashPlan))')
  && /if \(ask\) \{ setRun\(\{ phase: 'tradeask', n, ask, again: \{ photos, unknown: unknown0, files \} \}\); return; \}/.test(procFn)
  && /if \(a\) processPhotos\(a\.photos, a\.unknown, a\.files, mode\);/.test(hp)
  && /<TradeMergeAsk ask=\{run\.ask\} onOnce=\{\(\) => answerMerge\('once'\)\} onAll=\{\(\) => answerMerge\('all'\)\} onCancel=\{\(\) => setRun\(\{ phase: 'idle' \}\)\} \/>/.test(hp)
  && /import TradeMergeAsk from '\.\/TradeMergeAsk';/.test(hp));
ok('#W16 주문내역 사진 창도 같은 확인(tradeMergeAsk → 답 = finishOcr(merge)) · 확인 창은 보여 주기·단추뿐(fetch·저장 없음)',
  /const ask = tradeMergeAsk\(acct, perTrades, closeOfMap\(shmRef\.current\)\);\s*if \(ask\) \{ setRun\(\{ phase: 'tradeask', n, ask, again: \{ perTrades, holds, unknown, cash \} \}\); return; \}\s*finishOcr\(perTrades, holds, unknown, n, cash, 'once'\);/.test(tw)
  && /if \(a\) finishOcr\(a\.perTrades, a\.holds, a\.unknown, run\.n, a\.cash, mode\);/.test(tw)
  && /<TradeMergeAsk ask=\{run\.ask\} onOnce=\{\(\) => answerMerge\('once'\)\} onAll=\{\(\) => answerMerge\('all'\)\}/.test(tw)
  && !/fetch\(|saveDriveFile|localStorage/.test(ask) && /맞습니다 · 넣기/.test(ask) && /겹친 줄도 따로 세기/.test(ask) && /따로 세면 \{q\(a\.qty\)\}주/.test(ask));
ok('#W17 결과 줄 — 날짜마다 줄별 수량(16·10·10·5·35) · 이미 기록한 줄 · 겹친 줄 한 번만 표시(사진 맞추기 창·주문내역 창) · ⚠️ 그날 보유 전 → 후는 보이지 않는다(보유를 바꾸지 않음)',
  /r\.parts\.map\(x => qty\(x\[0\]\)\)\.join\('·'\)/.test(ex) && !/보유 \{qty\(r\.before\)\} → \{qty\(r\.after\)\}주/.test(ex) && /이미 기록한 줄 \{r\.already\}개 뺌/.test(ex) && /mergeNote\(trade\.merge\)/.test(ex)
  && /ex\.trade = \{ results: tp\.out\.results, applied: patchAccount \? tp\.out\.applied : 0, undo, merge: tp\.merge, opts: tp\.opts \};/.test(othFn)
  && /r\.parts\.map\(x => fmtQty\(x\[0\]\)\)\.join\('·'\)/.test(tw) && /run\.ocr\.merge\.mode === 'all' \? '겹친 줄도 따로 셌습니다'/.test(tw));
const bdt = stripComments(read('src/backdatedTrade.ts'));
ok('#W18 매매 내역(tradeLog)의 사진 매매에 줄마다 [수량, 체결가](parts) — 나눠 올린 사진의 겹친 줄을 다시 넣지 않는다 · 손으로 넣은 매매(hand · 자산검증)는 parts 없음',
  /parts: args\.src === 'photo' && Array\.isArray\(args\.parts\) && args\.parts\.length \?/.test(bdt) && /if \(Array\.isArray\(plan\.parts\) && plan\.parts\.length\) rec\.parts = plan\.parts;/.test(bdt)
  && /src: 'photo',\s*\.\.\.\(Array\.isArray\(r\.parts\) && r\.parts\.length \? \{ parts: r\.parts\.map/.test(stripComments(read('src/tradePhoto.ts'))));
// 수량이 다른 날 고르기(사용자 요청 2026-12-14) — 계산기(ask)·계좌(oldmix) 둘 다 고른 것만 지금 값 위에 넣고 되돌리기에 함께
const tkm = stripComments(read('src/components/KrEtfTaxMatrix.tsx'));
const pickTaxFn = (hp.match(/const pickTaxAsk = \(si, ai, pick\) => \{[\s\S]*?\n  \};/) || [''])[0];
const pickGapFn = (hp.match(/const pickTradeGap = \(i, pick\) => \{[\s\S]*?\n  \};/) || [''])[0];
ok('#W19 사진 맞추기 창 — 계산기 묻는 줄은 taxAskEvents(지금 계좌) → onTaxEvents · 되돌리기 = 고르기 전 이벤트(처음 넣은 것이 없을 때) · 계좌 oldmix는 tradeGapGroup → runTradePhoto(지금 계좌) · 되돌리기 함께',
  /const next = taxAskEvents\(acct, t\.code, row, pick, generateId\);\s*if \(next\) onTaxEvents\(accountId, t\.code, next\);/.test(pickTaxFn) && /undo: next && !s\.undo \? \{ prev, ex: \[\] \} : s\.undo,/.test(pickTaxFn)
  && /const g = tradeGapGroup\(r\);/.test(pickGapFn) && /if \(!undo\) undo = tradePhotoUndo\(acct\);/.test(pickGapFn) && /patchAccount\(p => runTradePhoto\(p, \[g\], \{ \.\.\.opts, accountType: p\.accountType \}\)\.next\);/.test(pickGapFn)
  && /onPickTax=\{pickTaxAsk\} onPickTrade=\{pickTradeGap\}/.test(hp)
  && /<TaxAskRow key=\{j\} a=\{a\} canPick=\{canPick && !!onPickTax\} onPick=\{\(k\) => onPickTax\(i, j, k\)\} \/>/.test(ex) && /<TradeGapPick r=\{r\} canPick=\{canPick && !!onPickTrade\}/.test(ex)
  && /`빠진 \$\{qty\(a\.gap\.qty\)\}주 더하기`/.test(ex) && /`사진대로 \$\{qty\(a\.qty\)\}주로`/.test(ex) && /빠진 \{qty\(r\.gap\.qty\)\}주 기록/.test(ex)
  && /const pickPhotoAsk = \(stock, row, pick\) => \{/.test(tkm) && /planTable\(pr\.plan, \(a, k\) => pickPhotoAsk\(stock, a, k\)\)/.test(tkm) && (tkm.match(/planTable\(pr\.plan, \(a, k\) => pickPhotoAsk/g) || []).length === 2
  && /ask: \{ label: '수량 다름'/.test(tkm) && /grow: \{ label: '빠진 줄 더함'/.test(tkm)
  && /<TradeGapPick r=\{r\} canPick=\{!!patchAccount\} onPick=\{\(k\) => pickTradeGap\(i, k\)\}/.test(tw));
{
  const prs = stripComments(read('src/photoRoute.ts')), tps = stripComments(read('src/components/TradePhotoSync.tsx'));
  ok('#W20 확인 필요 줄의 까닭 — ocrTradePlan 이 why(OCR_FLAG_TEXT)와 합친 줄 수를 넘기고 · 결과 창 두 곳이 보여 줌 · 0주는 「0주」로 쓰지 않음',
    /import \{[^}]*OCR_FLAG_TEXT[^}]*\} from '\.\/tradeOcr\.ts'/.test(prs) && /why: \[\.\.\.new Set\(\(t\.flags \|\| \[\]\)\.map\(\(f: string\) => OCR_FLAG_TEXT\[f\]\)/.test(prs)
    && /joined: merge\.joined \|\| 0, orphans: merge\.orphans \|\| 0/.test(prs)
    && /\{r\.status === 'check' && r\.why && <span/.test(ex) && /r\.qty > 0 \? ` \$\{qty\(r\.qty\)\}주` : ''/.test(ex) && /m\.joined > 0 \?/.test(ex)
    && /run\.ocr\.merge\.joined > 0 \|\| run\.ocr\.merge\.orphans > 0/.test(tps) && /t\.qty > 0 \? ` \$\{fmtQty\(t\.qty\)\}주` : ''/.test(tps));
}
{
  const tps = stripComments(read('src/components/TradePhotoSync.tsx')), hps = stripComments(read('src/components/HoldingsPhotoSync.tsx'));
  const imp = /import \{[^}]*continueOrderPhotos[^}]*\} from '\.\.\/tradeOcr'/;
  ok('#W21 아래쪽만 찍힌 주문내역 — 두 창이 갈 곳을 가리기 전에 continueOrderPhotos(같은 함수)로 이어 준다',
    imp.test(tps) && imp.test(hps) && /for \(const lines of continueOrderPhotos\(read, cands, today\)\) \{\s*const kind = classifyOcr\(lines\);/.test(tps)
    && /const contLines = continueOrderPhotos\(photos\.map\(p => p\.lines\), cands, today\);/.test(hps) && /const lines = contLines\[pi\];/.test(hps));
}
ok('#W9 package.json에 verify:photo-route 등록', JSON.parse(read('package.json')).scripts['verify:photo-route'] === 'node scripts/verify-photo-route.mjs');

console.log(`\n  총 ${pass + fail}건 — 통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
