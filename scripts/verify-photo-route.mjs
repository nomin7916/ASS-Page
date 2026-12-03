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
  ok('#R0 고정본 사진 19장을 읽었다', Object.keys(FX).length >= 19);
  // ── 사진 한 장의 갈 곳(실제 사진 글자 인식 결과) ──
  const kindOf = (k) => {
    const r = R.photoRouteOf(L(k), CANDS, TODAY);
    if (r.kind !== 'other') return r.kind;
    const o = r.other;
    return o.trades ? 'trades' : o.divs.length ? 'divs' : o.divNoName ? 'divNoName' : o.tax ? 'tax' : 'other?';
  };
  const WANT = {
    hold: 'holdings', mirae_card1: 'holdings', mirae_card2: 'holdings', mirae_fund: 'holdings', mirae_dc_cards: 'holdings', kw_hold_usd: 'holdings', kw_hold_krw: 'holdings', kw_hold_krw_real: 'holdings',
    kw_cash: 'cash', mirae_cash_detail: 'cash', mirae_cash_dc: 'cash', mirae_cash_order: 'cash',
    mirae_div_p1: 'divs', mirae_div_p3: 'divNoName',
    mock: 'trades', mock2: 'trades', kw_trades: 'trades',
    tax: 'tax', tax2: 'tax',
  };
  eq('#R1 화면 종류 — 잔고 8 · 예수금 4 · 분배금 입금 · 종목명 칸 없는 분배금 · 주문·체결내역 3 · 과표 2', Object.keys(WANT).map(k => [k, kindOf(k)]), Object.entries(WANT));
  eq('#R2 예수금 상세 창(popup) 뒤의 잔고 표는 보유 종목이 아니다 · 주문 화면의 「매수가능금액」은 매매가 아니라 예수금', [R.photoRouteOf(L('mirae_cash_dc'), CANDS, TODAY).cash?.krw, R.photoRouteOf(L('mirae_cash_order'), CANDS, TODAY).cash?.krw, R.photoRouteOf(L('mirae_cash_order'), CANDS, TODAY).other], [10596, 10596, null]);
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
  eq('#R4 주문내역 2장 + 잔고 1장 — 잔고 수량에 맞게 빠진 매매(11/24 매도 둘)만 · 앞의 매수 5건은 이미 표에 있음',
    [tp.apply.map(g => [g.date, g.code, g.side, g.qty]), tp.out.applied, tp.out.results.map(r => r.status).sort()],
    [[['2026-11-24', '0177R0', 'sell', 50], ['2026-11-24', '0190G0', 'sell', 400]], 2, ['intable', 'intable', 'intable', 'intable', 'intable', 'ok', 'ok']]);
  // 종전 사슬(주문내역 사진 창이 쓰던 그대로)과 같은 결과
  const { okText } = O.splitOcrTrades(O.checkOcrTrades(O.guessOcrCodes(O.mergeOcrPhotos(perT), HP.syncCandidates(p0.portfolio), noClose), noClose));
  const groups = P.groupTrades(P.parseTradeText(okText, TODAY).rows);
  const an = P.anchorToHoldings(p0, groups, holds.filter(h => !O.ocrHoldBad(h)));
  const out0 = P.runTradePhoto(p0, an.apply, { accountType: 'portfolio', cashOn: false, today: TODAY });
  ok('#R5 ocrTradePlan = 종전 사슬(검수 → 잔고 기준 → 넣기)과 같은 계좌', JSON.stringify(tp.out.next) === JSON.stringify(out0.next) && tp.out.applied === out0.applied);
  const next = P.runTradePhoto(p0, tp.apply, { ...tp.opts, accountType: p0.accountType }).next;
  const q = (c) => next.portfolio.find(i => i.code === c).quantity;
  eq('#R6 넣은 뒤 계좌 표 수량 = 잔고 사진 · 예수금은 그대로(cashOn 아님)', [q('0177R0'), q('0190G0'), next.portfolio.find(i => i.type === 'deposit').depositAmount], [10835, 10127, 2534]);
  const hplan = HP.planHoldingsSync(HP.parseHoldingsText(holds.map(O.ocrHoldLine).join('\n')), next.portfolio, { keepUnseen: true });
  eq('#R7 같은 묶음의 잔고 맞추기는 매매 뒤 표 위에서 — 수량은 이미 같다(두 번 빼지 않음)',
    hplan.rows.filter(r => r.code === '0177R0' || r.code === '0190G0').map(r => [r.code, r.before.qty, r.after.qty]), [['0177R0', 10835, 10835], ['0190G0', 10127, 10127]]);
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
}

console.log('\n── 파트② 배선 ──');
const hp = stripComments(read('src/components/HoldingsPhotoSync.tsx'));
const pr = stripComments(read('src/photoRoute.ts'));
const app = stripComments(read('src/App.tsx'));
const dst = stripComments(read('src/components/DividendSummaryTable.tsx'));
const ex = stripComments(read('src/components/PhotoExtraResult.tsx'));
const tw = stripComments(read('src/components/TradePhotoSync.tsx'));
ok('#W1 photoRoute는 tradeOcr·tradePhoto·holdingsPhoto(.ts)만 import(React·화면 없음)',
  [...pr.matchAll(/^import [^\n]* from '([^']+)';/gm)].map(m => m[1]).join(',') === './tradeOcr.ts,./tradePhoto.ts,./holdingsPhoto.ts');
const ocrFn = (hp.match(/const ocrFiles = async \(list\) => \{[\s\S]*?\n  \};/) || [''])[0];
ok('#W2 사진 맞추기 창 — 사진마다 photoRouteOf로 갈 곳 · 잔고 밖 사진(others)은 잔고보다 먼저 넣는다 · AI(2순위)는 아무것도 못 알아봤을 때만',
  /import \{ photoRouteOf, ocrTradePlan, closeOfMap, divPhotoOpts, planDivRows, divPlaceYear, divTodo, divDone, divCandsOf \} from '\.\.\/photoRoute';/.test(hp)
  && /const r = photoRouteOf\(lines, cands, today\);/.test(ocrFn) && /else if \(r\.kind === 'other'\) others\.push\(r\.other\);/.test(ocrFn)
  && ocrFn.indexOf('const extra = anyOther ? applyOthers(others, holds, today) : null;') > 0
  && ocrFn.indexOf('const extra = anyOther') < ocrFn.indexOf('applyHoldText(')
  && ocrFn.indexOf('if (holds.length === 0 && (cashPlan || extra)) {') > 0
  && ocrFn.indexOf('if (holds.length === 0 && (cashPlan || extra)) {') < ocrFn.indexOf('if (holds.length === 0 && !needKey) { readAndApply(add, true); return; }'));
const othFn = (hp.match(/const applyOthers = \(others, holds, today\) => \{[\s\S]*?\n  \};/) || [''])[0];
ok('#W3 주문·체결내역 → 주문내역 창과 같은 ocrTradePlan(같은 묶음의 잔고 = 기준) · 넣기는 patchAccount(그 계좌만) · 되돌리기 스냅샷',
  /const tp = ocrTradePlan\(acct, per, holds, closeOfMap\(shmRef\.current\), \{ today \}\);/.test(othFn) && /undo = tradePhotoUndo\(acct\);/.test(othFn)
  && /patchAccount\(p => runTradePhoto\(p, tp\.apply, \{ \.\.\.tp\.opts, accountType: p\.accountType \}\)\.next\);/.test(othFn)
  && /const tp = ocrTradePlan\(acct, perTrades, holds, closeOfMap\(shmRef\.current\), \{ today, cashOn: cash \}\);/.test(tw));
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
ok('#W7 App — 사진 맞추기 창에 그 계좌 patchAccount·종가 표 · 분배금은 분배금 현황을 쓰는 계정만(관리자·feature3) · 쓰기 = 분배금 현황과 같은 두 함수',
  /import DividendSummaryTable, \{ divPayExYm \} from '\.\/components\/DividendSummaryTable';/.test(app)
  && /<HoldingsPhotoSync[\s\S]*?patchAccount=\{\(fn\) => \{ const pid = holdPhotoPid; if \(pid\) setPortfolios\(prev => prev\.map\(p => \(p\.id !== pid \? p : fn\(p\)\)\)\); \}\}\s*stockHistoryMap=\{stockHistoryMap\}/.test(app)
  && /divExYm=\{\(\(authUser\?\.email \|\| ''\)\.toLowerCase\(\) === ADMIN_EMAIL\.toLowerCase\(\) \|\| userFeatures\.feature3\) \? \(pf, code, date, year\) => divPayExYm\(pf, code, date, marketHolidays\?\.kr \|\| \[\], year\) : null\}/.test(app)
  && /onDividend=\{\(\(authUser\?\.email \|\| ''\)\.toLowerCase\(\) === ADMIN_EMAIL\.toLowerCase\(\) \|\| userFeatures\.feature3\) \? \(pid, code, ym, amt, tax\) => \{ updatePortfolioActualDividend\(pid, code, ym, amt\); updatePortfolioDividendTaxAmount\(pid, code, ym, tax\); \} : null\}/.test(app));
ok('#W8 저장 키(배당락월)는 분배금 현황과 같은 함수 하나(divPayExYm — buildPaySlots·buildFallbackExYms)',
  /export function divPayExYm\(pf, code, date, hol, viewYear\) \{[\s\S]{0,300}buildPaySlots\(pf\.dividendHistory\?\.\[code\], exH, hol \|\| \[\], viewYear\);\s*const fb = buildFallbackExYms\(slots, viewYear\);/.test(dst)
  && /const divExYmOf = \(pid, code, date\) => divPayExYm\(nonGoldPortfolios\.find\(p => p\.id === pid\), code, date, holidays\?\.kr \|\| \[\], viewYear\);/.test(dst));
ok('#W9 package.json에 verify:photo-route 등록', JSON.parse(read('package.json')).scripts['verify:photo-route'] === 'node scripts/verify-photo-route.mjs');

console.log(`\n  총 ${pass + fail}건 — 통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
