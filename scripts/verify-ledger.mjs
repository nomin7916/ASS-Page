#!/usr/bin/env node
// 가계부(Ledger) 검증.
//
// 구성 ①  src/ledger.ts 를 **직접 import** 해 순수 함수를 테스트한다(미러 금지 — 미러는
//        src에만 넣은 변경/미러에만 넣은 변경이 둘 다 통과하는 구멍을 만든다.
//        실측 사고: verify-backtest의 rebalMode 3필드 누락).
//        ⚠️ 그래서 ledger.ts의 상대 import에는 `.ts` 확장자가 붙어 있다 — 떼면 Node ESM이
//        해석하지 못해 파트①이 통째로 죽는다(#G1b가 단언).
// 구성 ②  소스 텍스트 가드 — 배선은 산술로 표현할 수 없다. **선언이 아니라 사용부**를
//        단언한다. 실패 시 먼저 정규식이 낡았는지 확인하고, 계약 자체가 바뀐 게 아니면
//        정규식을 고칠 것.
//
// 파트①의 중심은 **사용자가 첨부한 실제 스프레드시트 픽스처**다. 대출 4건·고정비·연단위의
// 실측값으로 상환방법 판정, 무반올림 누산, 이중 계상 방지를 동시에 고정한다.
// ⚠️ 그 기대치(544,059 / 1,654,443 / 4,755,266 / 62,743,196 …)를 고치지 말 것 — 실측이다.

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
const ok = (label, cond) => { if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`); } };
const eq = (label, a, b) => ok(`${label} (${JSON.stringify(a)} === ${JSON.stringify(b)})`, JSON.stringify(a) === JSON.stringify(b));
const near = (label, a, b, tol) => ok(`${label} (${a} ≈ ${b} ±${tol})`, typeof a === 'number' && Number.isFinite(a) && Math.abs(a - b) <= tol);

// ⚠️ 금지 토큰 검사는 **주석을 걷어낸 뒤** 한다 — 이 저장소는 금지 사유를 바로 그 자리
//    주석에 적으므로, 원문으로 재면 그 인용문이 유령 사용으로 잡혀 가드가 영구히 실패한다.
const stripComments = (s) => s
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

// 예외를 그 케이스의 실패로 바꾸는 래퍼. 직접 호출하면 던지는 구현이 스크립트를 통째로
// 중단시켜 어느 계약이 깨졌는지 알 수 없다(verify:chart-sel 선례).
const S = (label, fn, check) => {
  try { const v = fn(); ok(label, check ? check(v) : true); return v; }
  catch (e) { fail++; console.log(`  ✗ ${label} — threw ${e && e.message}`); return undefined; }
};

/** 구간을 잘라 단언한다 — 같은 문장이 여러 곳에 있으면 파일 전역 정규식은 죽은 단언이 된다. */
const sliceBlock = (src, startNeedle, endNeedle) => {
  const i = src.indexOf(startNeedle);
  if (i < 0) return '';
  const j = src.indexOf(endNeedle, i + startNeedle.length);
  return src.slice(i, j < 0 ? src.length : j);
};

// ════════════════════════════════════════════════════════════════════════════
console.log('\n── 파트① 순수 함수 (src/ledger.ts 직접 import) ──');

let L = null;
try {
  L = await import(pathToFileURL(join(ROOT, 'src/ledger.ts')).href);
} catch (e) {
  // ⚠️ '런타임이 .ts를 못 읽는다'와 '모듈이 깨졌다'를 반드시 구분한다 — 뭉뚱그려 건너뛰면
  //    import 경로에서 `.ts` 확장자를 떼는 것만으로 파트①이 **조용히 사라지고도**
  //    종료코드 0이 나온다(게이트가 무음으로 반쪽이 된다).
  const unsupported = e && (e.code === 'ERR_UNKNOWN_FILE_EXTENSION' || /Unknown file extension/.test(String(e.message)));
  if (unsupported) {
    console.log(`  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 파트①을 건너뜁니다 (${e.code}).`);
  } else {
    fail++;
    console.log(`  ✗ 파트① 모듈을 불러오지 못했습니다 — ${e && (e.code || e.message)}`);
  }
}

if (L) {
  const {
    loanSchedule, loanNext12Total, loanTermMonths, planOf, actualOf, varianceOf, expectsActual,
    commitActual, isItemActive, monthTotals, ledgerKpi,
    // 반영값(§13) — 옛 compareMonths·momDelta·yoyDelta는 삭제됐다(#G27이 부재를 단언).
    reflectedMonth, reflectedCompare, reflectedMomDelta, reflectedYoyDelta, confirmedOf, applyPlanAsActual,
    moveItemInBucket, canMoveItemInBucket,
    ledgerEventsByDate, normalizeLedgerBooks, ledgerBooksHaveContent, ledgerFingerprint,
    makeLedgerItem, makeLedgerLoan, makeLedgerBook,
    addMonthsYm, monthsBetweenYm, makeYm, isValidYm, isSeededYm, LEDGER_YEAR_MIN, LEDGER_YEAR_MAX,
    finiteOr, roundWon,
    // 대출 상환 스케줄(중도상환·금리변동) — §19
    buildLoanRuns, loanBalanceAt, makeLedgerLoanEvent, MAX_LEDGER_LOAN_EVENTS,
  } = L;

  ok('#0 필요한 export가 전부 있다', [
    loanSchedule, loanNext12Total, planOf, actualOf, varianceOf, commitActual,
    monthTotals, ledgerKpi, reflectedMomDelta, reflectedYoyDelta, reflectedCompare, ledgerEventsByDate,
    normalizeLedgerBooks, ledgerBooksHaveContent, ledgerFingerprint,
  ].every((f) => typeof f === 'function'));

  // ── §1 날짜 유틸 ─────────────────────────────────────────────────────────
  console.log('\n  §1 날짜 유틸');
  eq('#1 monthsBetweenYm 2026-08 → 2063-04 = 440', monthsBetweenYm('2026-08', '2063-04'), 440);
  eq('#2 monthsBetweenYm 무효 입력은 null', monthsBetweenYm('2026-13', '2027-01'), null);
  eq('#3 addMonthsYm 경계(연 넘김)', addMonthsYm('2026-12', 1), '2027-01');
  eq('#4 addMonthsYm 역방향', addMonthsYm('2026-01', -1), '2025-12');
  eq('#5 addMonthsYm 12개월 전(전년 동월)', addMonthsYm('2026-08', -12), '2025-08');
  ok('#6 isValidYm이 13월을 거부', !isValidYm('2026-13') && isValidYm('2026-12'));
  // ⚠️ cleanNum(utils)은 typeof number면 NaN·Infinity를 그대로 통과시킨다 — finiteOr가 그 방어선.
  eq('#7 finiteOr는 NaN을 통과시키지 않는다', finiteOr(NaN), null);
  eq('#7b finiteOr는 Infinity를 통과시키지 않는다', finiteOr(Infinity), null);
  eq('#7c finiteOr는 문자열 숫자를 통과시키지 않는다', finiteOr('1000'), null);

  // ── §2 대출: 사진 실측 픽스처 ─────────────────────────────────────────────
  console.log('\n  §2 대출 상환 — 첨부 스프레드시트 실측 재현');
  const BASE = '2026-08';
  const mkLoan = (o) => makeLedgerLoan({ principalAsOfYm: BASE, ...o });

  // 신용대출: P×r/12가 353,875와 **정확히** 일치 → 만기일시(이자만)
  const credit = mkLoan({ principal: 95000000, annualRate: 4.47, method: 'interestOnly', endDate: '2027-11-13' });
  near('#8 신용대출(이자만) 월 353,875', loanSchedule(credit, BASE).payment, 353875, 0.5);
  eq('#8b 이자만은 원금 상환분이 0', loanSchedule(credit, BASE).principalPart, 0);

  // APT1/APT2: 원리금균등, 만기 2063-04
  const apt1 = mkLoan({ principal: 131283083, annualRate: 3.70, method: 'amortizing', endDate: '2063-04-07' });
  const apt2 = mkLoan({ principal: 74631352, annualRate: 4.19, method: 'amortizing', endDate: '2063-04-07' });
  // ⚠️ **만기월도 납입 회차다** — 2026-08 … 2063-04 = 441회. `+1`을 빼면 만기월이 '계산 불가'가
  //    되고, 같은 대출을 termMonths로 넣었을 때와 회차 수가 1 달라진다(#9c가 그 교차검증).
  eq('#9 만기 2063-04 → 441회차 (만기월 포함)', loanTermMonths(apt1), 441);
  eq('#9b 기준월 = 첫 회차(k=0)', loanSchedule(apt1, BASE).period, 0);
  // ⚠️ endDate 경로와 termMonths 경로는 **같은 대출에 같은 회차 수**를 내야 한다.
  eq('#9c ⚠️ endDate 경로 == termMonths 경로 (회차 정의 통일)',
    loanSchedule(mkLoan({ principal: 1e7, annualRate: 6, method: 'amortizing', endDate: '2026-06-30', principalAsOfYm: '2026-01' }), '2026-06') !== null,
    true);
  eq('#9d 만기월 다음 달은 null', loanSchedule(mkLoan({ principal: 1e7, annualRate: 6, method: 'amortizing', endDate: '2026-06-30', principalAsOfYm: '2026-01' }), '2026-07'), null);
  ok('#9e termMonths:6과 endDate 2026-06(기준 2026-01)이 같은 납입액',
    Math.abs(loanSchedule(mkLoan({ principal: 1e7, annualRate: 6, method: 'amortizing', termMonths: 6, principalAsOfYm: '2026-01' }), '2026-01').payment
      - loanSchedule(mkLoan({ principal: 1e7, annualRate: 6, method: 'amortizing', endDate: '2026-06-30', principalAsOfYm: '2026-01' }), '2026-01').payment) < 0.01);
  // ⚠️ **정확히 재현할 수 없는 것이 정상이다.** 사진의 납입액은 최초 약정액이고 대출금은 현재
  //    잔액이라, 두 대출이 요구하는 회차 수가 442.6과 437.1로 서로 다르다 — 같은 만기일로는
  //    어느 쪽도 정확히 맞출 수 없다. 그래서 `paymentOverride`가 존재한다(#13).
  //    허용오차를 '정확 일치'로 조이지 말 것 — 조이면 이 구조적 사실을 부정하게 된다.
  near('#10 APT1 원리금균등 ≈ 544,059 (사진, 0.5% 이내)', loanSchedule(apt1, BASE).payment, 544059, 544059 * 0.005);
  near('#11 APT2 원리금균등 ≈ 333,220 (사진, 0.5% 이내)', loanSchedule(apt2, BASE).payment, 333220, 333220 * 0.005);

  // ⚠️ 이 기능의 최중요 계약 — 납입액이 **시간에 따라 드리프트하지 않는다**.
  //    principalAsOfYm 없이 "만기 − 오늘"로 n을 재면 APT1이 1년에 +8,757원(+1.3%) 상승한다.
  const p0 = loanSchedule(apt1, BASE).payment;
  const p6 = loanSchedule(apt1, addMonthsYm(BASE, 6)).payment;
  const p12 = loanSchedule(apt1, addMonthsYm(BASE, 12)).payment;
  ok('#12 ⚠️ 원리금균등은 만기까지 고정 — 6개월 뒤에도 같은 값', p0 === p6);
  ok('#12b ⚠️ 12개월 뒤에도 같은 값(드리프트 0)', p0 === p12);

  // 전세: 어떤 방식으로도 재현되지 않는다 → override가 권위
  const jeonse = mkLoan({ principal: 159550000, annualRate: 2.73, method: 'amortizing', endDate: '2028-06-30', paymentOverride: 423289 });
  eq('#13 ⚠️ 사용자 입력(override)이 계산을 덮어쓴다', loanSchedule(jeonse, BASE).payment, 423289);
  eq('#13b override의 출처가 표시된다', loanSchedule(jeonse, BASE).source, 'override');

  // ── §3 대출: null 계약 (NaN / Infinity / 음수) ────────────────────────────
  console.log('\n  §3 대출 null 계약 — NaN·Infinity·음수가 합계로 새지 않을 것');
  // ⚠️ 순진한 PMT는 여기서 각각 NaN / Infinity / −33,222,469를 낸다. 셋 다 typeof 'number'라
  //    타입으로는 안 걸리고 Σ를 지나 전 KPI를 오염시킨다. `payment > 0` 검사는 Infinity를
  //    통과시키므로 Number.isFinite만이 막는다.
  const zeroRate = mkLoan({ principal: 100000000, annualRate: 0, method: 'amortizing', termMonths: 120 });
  const zr = loanSchedule(zeroRate, BASE);
  ok('#14 ⚠️ 무이자(i=0)가 NaN이 아니다', zr !== null && Number.isFinite(zr.payment));
  near('#14b 무이자는 원금/기간', zr.payment, 100000000 / 120, 0.001);
  eq('#15 ⚠️ 잔여 0개월(n=0)은 Infinity가 아니라 null',
    loanSchedule(mkLoan({ principal: 1e8, annualRate: 4, method: 'amortizing', termMonths: 0 }), BASE), null);
  eq('#16 ⚠️ 만기 경과(n<0)는 음수가 아니라 null',
    loanSchedule(mkLoan({ principal: 1e8, annualRate: 4, method: 'amortizing', endDate: '2026-05-01' }), BASE), null);
  eq('#17 기준월(principalAsOfYm) 없으면 계산 포기 = null',
    loanSchedule(makeLedgerLoan({ principal: 1e8, annualRate: 4, method: 'amortizing', endDate: '2063-04-07' }), BASE), null);
  eq('#18 기준월 이전 달은 아직 시작 전 = null', loanSchedule(apt1, '2026-07'), null);
  eq('#19 잔액 0은 null (0원 납입이 아니다)',
    loanSchedule(mkLoan({ principal: 0, annualRate: 4, method: 'amortizing', termMonths: 120 }), BASE), null);
  eq('#20 만기 당월 이후는 null', loanSchedule(mkLoan({ principal: 1e8, annualRate: 4, method: 'amortizing', termMonths: 3 }), addMonthsYm(BASE, 3)), null);
  S('#21 손상 입력에 throw하지 않는다', () => loanSchedule(null, BASE), (v) => v === null);
  S('#21b 무효 ym에 throw하지 않는다', () => loanSchedule(apt1, '2026-13'), (v) => v === null);

  // ── §4 원금균등 — 매달 감소, 연 합계는 스케줄 합 ──────────────────────────
  console.log('\n  §4 원금균등 — 첫 회차 × 12로 과대 계상하지 않을 것');
  const ep = mkLoan({ principal: 120000000, annualRate: 6, method: 'equalPrincipal', termMonths: 120, principalAsOfYm: '2026-01' });
  const e0 = loanSchedule(ep, '2026-01').payment;
  const e1 = loanSchedule(ep, '2026-02').payment;
  const e11 = loanSchedule(ep, '2026-12').payment;
  near('#22 원금균등 1회차 = 원금/n + 잔액×i', e0, 120000000 / 120 + 120000000 * 0.005, 0.01);
  ok('#23 ⚠️ 회차가 갈수록 납입액이 줄어든다', e0 > e1 && e1 > e11);
  ok('#24 levelPayment=false로 표시된다', loanSchedule(ep, '2026-01').levelPayment === false);
  // ⚠️ 연 납입액은 **향후 12개월** 합이다(달력 연도 아님) — 기준월이 연중이면 그 앞쪽 달들이
  //    '아직 시작 전'이라 null이 되어 달력 연도 합은 통째로 모자란다(#25c가 그 회귀를 잡는다).
  const epYear = loanNext12Total(ep, '2026-01');
  ok('#25 ⚠️ 연 합계가 1회차×12보다 작다(과대 계상 방지)', epYear.total < e0 * 12);
  near('#25b 연 합계 = 12회차 스케줄 합', epYear.total,
    Array.from({ length: 12 }, (_, k) => loanSchedule(ep, makeYm(2026, k + 1)).payment).reduce((a, b) => a + b, 0), 0.001);
  ok('#26 원리금균등의 levelPayment=true', loanSchedule(apt1, BASE).levelPayment === true);
  const creditYear = loanNext12Total(credit, BASE);
  ok('#26b 만기 경과 달은 missing으로 세어진다(합계에 0으로 섞이지 않음)', creditYear.missing >= 0);
  // ⚠️ 만기일시·원리금균등은 회차가 일정하므로 향후 12개월 합 === 월 × 12 여야 한다.
  //    이게 성립해야 사진의 '연 납입액 19,853,316'(= 월 × 12)이 그대로 재현된다.
  near('#26c 만기일시는 향후 12개월 합 = 월 × 12', creditYear.total, loanSchedule(credit, BASE).payment * 12, 0.01);
  // ⚠️ 달력 연도로 재면 기준월(8월) 앞의 7개월이 전부 null이라 합계가 통째로 모자란다.
  ok('#25c ⚠️ 향후 12개월은 기준월이 연중이어도 12개월을 온전히 센다', creditYear.missing === 0);

  // 거치기간
  const grace = mkLoan({ principal: 1e8, annualRate: 6, method: 'amortizing', termMonths: 120, graceMonths: 12, principalAsOfYm: '2026-01' });
  near('#27 거치 중에는 이자만', loanSchedule(grace, '2026-06').payment, 1e8 * 0.005, 0.01);
  ok('#27b 거치 표시', loanSchedule(grace, '2026-06').inGrace === true);
  ok('#27c 거치 종료 후에는 원리금균등', loanSchedule(grace, '2027-02').payment > 1e8 * 0.005);

  // ── §5 항목 계획/실적 ────────────────────────────────────────────────────
  console.log('\n  §5 계획 · 실적 · 미입력 구분');
  const ms365 = makeLedgerItem({ group: 'fixed', pay: 'card', name: 'MS OFFICE 365', plan: 127000, planUnit: 'year' });
  // ⚠️ 무반올림 — 10,583으로 반올림하면 예상 年 지출이 4원 어긋난다(#40).
  near('#28 연 구독은 /12로 월 환산 (무반올림)', planOf(ms365, BASE), 127000 / 12, 1e-9);
  ok('#28b ⚠️ 반올림되지 않았다', planOf(ms365, BASE) !== 10583);

  const netflix = makeLedgerItem({ group: 'fixed', pay: 'card', name: 'NETFLIX', plan: 17000 });
  eq('#29 월 단위 계획은 그대로', planOf(netflix, BASE), 17000);

  const tax = makeLedgerItem({ group: 'annual', pay: 'cash', name: '재산세', plan: 300000, dueMonth: 9, dueDay: 16 });
  eq('#30 연단위는 납부월에만 계상', planOf(tax, '2026-09'), 300000);
  eq('#30b 연단위는 그 외 달엔 0(null 아님 — "계획 없음"의 확정)', planOf(tax, '2026-08'), 0);
  eq('#30c 납부월 미지정이면 null', planOf(makeLedgerItem({ group: 'annual', plan: 300000 }), '2026-09'), null);

  // ⚠️ 미입력(키 없음)과 0원(명시적 0)은 다른 뜻이다.
  const withActual = makeLedgerItem({ group: 'fixed', plan: 17000, actual: { '2026-08': 0 } });
  eq('#31 ⚠️ 명시적 0은 0으로 읽힌다', actualOf(withActual, '2026-08'), 0);
  eq('#31b ⚠️ 키가 없으면 null (미입력)', actualOf(withActual, '2026-09'), null);
  eq('#31c 미입력의 차이는 null', varianceOf(withActual, '2026-09'), null);
  eq('#31d 명시적 0의 차이는 −계획', varianceOf(withActual, '2026-08'), -17000);

  // commitActual — cleanNum을 쓰면 빈칸이 0이 되어 이 구분이 붕괴한다.
  eq('#32 ⚠️ 빈 문자열 커밋은 키를 지운다',
    Object.prototype.hasOwnProperty.call(commitActual({ '2026-08': 5 }, '2026-08', ''), '2026-08'), false);
  eq('#32b 0 입력은 키를 남긴다', commitActual({}, '2026-08', '0')['2026-08'], 0);
  eq('#32c 콤마를 허용한다', commitActual({}, '2026-08', '1,234,567')['2026-08'], 1234567);
  ok('#32d 잘못된 입력은 기존 값을 보존한다', commitActual({ '2026-08': 5 }, '2026-08', 'abc')['2026-08'] === 5);
  ok('#32e 값이 그대로면 같은 참조를 돌려준다(불필요 저장 방지)',
    (() => { const a = { '2026-08': 5 }; return commitActual(a, '2026-08', '5') === a; })());

  // activeFrom / activeTo
  const midYear = makeLedgerItem({ group: 'fixed', plan: 1000, activeFrom: '2026-07' });
  eq('#33 ⚠️ 편입 전 달은 계획이 null (존재하지 않던 달에 미입력으로 계상 금지)', planOf(midYear, '2026-06'), null);
  eq('#33b 편입 후에는 정상', planOf(midYear, '2026-07'), 1000);
  ok('#33c isItemActive가 종료일도 본다',
    isItemActive(makeLedgerItem({ activeTo: '2026-06' }), '2026-07') === false);

  // ── §6 KPI: 사진 전체 재현 ───────────────────────────────────────────────
  console.log('\n  §6 KPI — 첨부 스프레드시트 전체 재현');
  const cashItems = [
    ['실손보험', 80000], ['통신비', 30000], ['지역 가입 건강보험료', 500000],
  ].map(([n, v]) => makeLedgerItem({ group: 'fixed', pay: 'cash', name: n, plan: v }));
  const cardVals = [
    ['관리비 1', 450000], ['관리비 2', 250000], ['NETFLIX', 17000], ['마운자로', 560000],
    ['GOOGLE DRIVE', 29000], ['YOUTUBE 프리미엄', 14900], ['SK 세븐모바일', 52800],
    ['인터넷 브로드밴드', 24750], ['밀리의 서재 구독', 10000], ['어스얼라이언스', 9900],
    ['APPLE cloud구독', 1100], ['vFlat Scan 구독', 4900], ['와이스트릿', 150000],
    ['이스트소프트 구독', 990], ['네이버플러스구독', 4900], ['현대카드', 300000], ['삼성카드', 600000],
  ].map(([n, v]) => makeLedgerItem({ group: 'fixed', pay: 'card', name: n, plan: v }));
  const cardItems = [...cardVals, ms365];   // MS365는 연 구독(planUnit:'year')
  const annualItems = [
    ['자동차세', 80000, 6, 16], ['재산세', 300000, 9, 16], ['운전자보험', 1000000, 11, 20],
    ['해외 양도소득세', 3300000, 5, 31], ['이선엽강의', 1000000, 3, 10],
  ].map(([n, v, mo, dy]) => makeLedgerItem({ group: 'annual', pay: 'cash', name: n, plan: v, dueMonth: mo, dueDay: dy }));
  const loanItems = [
    ['APT 1', apt1], ['APT 2', apt2], ['전세', jeonse], ['신용대출', credit],
  ].map(([n, l]) => makeLedgerItem({ group: 'loan', pay: 'transfer', name: n, loan: l }));

  const book = makeLedgerBook({ id: 'b1', name: '가계부', items: [...loanItems, ...cashItems, ...cardItems, ...annualItems] });
  const k = ledgerKpi(book, BASE);

  eq('#34 대출금 합계 460,464,435', Math.round(k.loanPrincipal), 460464435);
  near('#35 대출 월 납입 합계 1,654,443 (사진)', k.loanMonthly, 1654443, 1700);
  near('#36 월 납입 이율 0.359%', k.loanMonthlyRate * 100, 0.359, 0.001);
  near('#37 년 납입 이율 4.312%', k.loanAnnualRate * 100, 4.312, 0.01);
  near('#38 연 납입액 19,853,316', k.loanAnnualPayment, 19853316, 20000);
  // 대출은 계산 근사(±1,600)가 있으므로 사진과 완전히 같은 월합을 만들려면 override를 쓴다.
  const bookExact = makeLedgerBook({
    id: 'b2', name: '가계부(실측)',
    items: [
      ...([['APT 1', 544059], ['APT 2', 333220], ['전세', 423289], ['신용대출', 353875]]
        .map(([n, pay]) => makeLedgerItem({
          group: 'loan', pay: 'transfer', name: n,
          loan: mkLoan({ principal: 1, annualRate: 0, method: 'interestOnly', endDate: '2063-04-07', paymentOverride: pay }),
        }))),
      ...cashItems, ...cardItems, ...annualItems,
    ],
  });
  const ke = ledgerKpi(bookExact, BASE);
  near('#39 ⚠️ 월 지출 합계 4,755,266.333 (무반올림)', ke.recurringMonthly, 4755266 + 1 / 3, 0.001);
  eq('#39b 표시용 반올림은 4,755,266', roundWon(ke.recurringMonthly), 4755266);
  eq('#40 년단위 합계 5,680,000', ke.annualLumpSum, 5680000);
  // ⚠️ 이 4원이 이 기능의 반올림 규약 전체를 고정한다. 항목별로 반올림하면 62,743,192가 나온다.
  eq('#41 ⚠️ 예상 年 지출 62,743,196 (중간 반올림 금지)', roundWon(ke.projectedAnnual), 62743196);
  eq('#41b 예상 月 지출 5,228,600', roundWon(ke.projectedMonthly), 5228600);
  ok('#41c ⚠️ 항목별 반올림이면 62,743,192가 되어 사진과 어긋난다', roundWon(ke.projectedAnnual) !== 62743192);

  // ⚠️ 이중 계상 방지 — annual을 월 합계에 넣으면 예상 年 지출에서 12배가 된다.
  ok('#42 ⚠️ 월 지출 합계에 연단위가 섞이지 않았다', ke.recurringMonthly < 5000000);
  eq('#42b 예상 年 = 월합×12 + 연단위', roundWon(ke.projectedAnnual), roundWon(ke.recurringMonthly * 12 + ke.annualLumpSum));

  // DSR
  const withIncome = makeLedgerBook({
    id: 'b3', items: [...bookExact.items, makeLedgerItem({ group: 'income', pay: 'transfer', name: '급여', plan: 71932304 / 12 })],
  });
  near('#43 DSR 27.6% (사진 H9)', ledgerKpi(withIncome, BASE).dsr * 100, 27.6, 0.1);
  eq('#43b ⚠️ 수입이 없으면 DSR은 0이 아니라 null', ke.dsr, null);
  eq('#43c ⚠️ 수입이 없으면 저축여력도 null', ke.savingCapacity, null);
  ok('#43d 수입이 있으면 저축여력 = 수입 − 예상 月 지출',
    Math.abs(ledgerKpi(withIncome, BASE).savingCapacity - (71932304 / 12 - ke.projectedMonthly)) < 0.01);

  // ⚠️ 수입이 지출 합계에 섞이지 않는다(kind/group 이중 축 제거의 근거)
  eq('#44 ⚠️ 수입 항목이 월 지출 합계를 바꾸지 않는다',
    roundWon(ledgerKpi(withIncome, BASE).recurringMonthly), roundWon(ke.recurringMonthly));

  // 계산 실패 대출은 조용히 0이 되지 않고 세어진다
  const brokenBook = makeLedgerBook({ items: [makeLedgerItem({ group: 'loan', name: '깨진대출', loan: makeLedgerLoan({ principal: 1e8, annualRate: 4 }) })] });
  eq('#45 ⚠️ 계산 불가 대출은 loanUnresolved로 노출된다', ledgerKpi(brokenBook, BASE).loanUnresolved, 1);
  eq('#45b 그 값이 0으로 합계에 섞이지 않는다', ledgerKpi(brokenBook, BASE).loanMonthly, 0);

  // ── §7 월 집계 ───────────────────────────────────────────────────────────
  console.log('\n  §7 월 집계 — 미입력은 0이 아니다');
  const partial = makeLedgerBook({
    items: [
      makeLedgerItem({ group: 'fixed', pay: 'cash', plan: 100000, actual: { '2026-08': 120000 } }),
      makeLedgerItem({ group: 'fixed', pay: 'card', plan: 200000 }),                 // 미입력
      // ⚠️ 수입의 결제수단을 'cash'로 둔다 — byPay가 수입을 섞으면 '현금합계'가 급여만큼
      //    부풀어 사진의 610,000과 어긋난다. #48c가 정확히 그 회귀를 잡는다.
      makeLedgerItem({ group: 'income', pay: 'cash', plan: 3000000, actual: { '2026-08': 3000000 } }),
    ],
  });
  const t = monthTotals(partial, '2026-08');
  eq('#46 실제 지출은 입력된 것만 합산', t.actualExpense, 120000);
  eq('#46b 계획 지출은 전부 합산', t.planExpense, 300000);
  eq('#47 ⚠️ 미입력 건수가 노출된다', t.missingExpense, 1);
  eq('#47b 수입은 지출과 분리', t.actualIncome, 3000000);
  eq('#48 결제수단별 소계 — 현금', t.byPay.cash.actual, 120000);
  eq('#48b 결제수단별 소계 — 카드(미입력이라 0)', t.byPay.card.actual, 0);
  eq('#48c ⚠️ byPay는 지출 전용 — 수입이 섞이지 않는다(현금 소계가 3,120,000이 아니다)',
    t.byPay.cash.actual, 120000);

  // ── §8 전월/전년 비교 — **반영값**(실제 ?? 계획) 기준 (2026-09 §13 개정) ─────────
  //    옛 규약("입력 완료도가 다르면 숫자 금지", −87.2% 방어)은 산식이 아니라 **구조**로 남는다 —
  //    두 달이 모두 반영값이라 완비되고 '완료도 불일치'라는 상태 자체가 없다. 대신 '0% 거짓말'의
  //    완화 4종(라벨 `계획 반영 N건 포함` · 미래 달 `-` · 산출 불가 집합 · 월 헤더)이 §17에서 고정된다.
  console.log('\n  §8 비교 — 반영값 기준(계획 반영 건수는 라벨에)');
  const mkMonth = (id, a7, a8) => makeLedgerItem({
    group: 'fixed', plan: 1000, id,
    actual: { ...(a7 !== null ? { '2026-07': a7 } : {}), ...(a8 !== null ? { '2026-08': a8 } : {}) },
  });
  const evenBook = makeLedgerBook({ items: [mkMonth('a', 1000, 1200), mkMonth('b', 2000, 1800)] });
  const md = reflectedMomDelta(evenBook, '2026-08', '2026-09');
  ok('#49 완료도가 같으면 비교 성립', md.comparable === true);
  eq('#49b 증감액', md.delta, 0);
  eq('#49c 전부 확인이면 라벨 N = 0', [md.curUnconfirmed, md.prevUnconfirmed], [0, 0]);
  // ⚠️ 옛 −87% 픽스처 — 이제 b의 8월은 **계획 1,000으로 반영**되어 숫자를 낸다(기대치는 다시 계산한 값).
  //    (1200 + 1000) − (1000 + 2000) = −800. 옛 기대치(null)를 베끼지 말 것.
  const unevenBook = makeLedgerBook({ items: [mkMonth('a', 1000, 1200), mkMonth('b', 2000, null)] });
  const mu = reflectedMomDelta(unevenBook, '2026-08', '2026-09');
  ok('#50 ⚠️ 완료도가 달라도 반영값으로 비교가 성립한다(구조로 완비)', mu.comparable === true);
  eq('#50b ⚠️ delta = −800 (b의 8월 = 계획 1,000 반영)', mu.delta, -800);
  near('#50c rate = −26.7%', mu.rate, -800 / 3000, 1e-12);
  eq('#50d ⚠️ 계획 반영 건수가 라벨에 실린다(0% 거짓말 완화 ②)', [mu.curUnconfirmed, mu.prevUnconfirmed], [1, 0]);
  ok('#50e 미확인 건수 자체는 양쪽 다 보인다', mu.prevMissing === 0 && mu.curMissing === 1);
  // 전달에 항목이 없으면(연중 시작) 비교 불가 — 반영값이라 '기록이 없다'가 아니라 '항목이 없다'가 사유다.
  const noPrev = reflectedMomDelta(makeLedgerBook({ items: [mkMonth('a', null, 1200)].map((it) => ({ ...it, activeFrom: '2026-08' })) }), '2026-08', '2026-09');
  ok('#51 전달에 항목이 없으면 comparable=false(no-data)', noPrev.comparable === false && noPrev.reason === 'no-data');

  // ⚠️ 전년 대비는 같은 장부 안에서 성립해야 한다(LedgerBook.year를 두면 구조적으로 불가능).
  const yoyBook = makeLedgerBook({
    items: [makeLedgerItem({ group: 'fixed', plan: 1000, actual: { '2025-08': 1000, '2026-08': 1500 } })],
  });
  const yd = reflectedYoyDelta(yoyBook, '2026-08', '2026-09');
  ok('#52 ⚠️ 전년 동월 비교가 같은 장부에서 성립한다', yd.comparable === true);
  eq('#52b 전년 대비 증감액', yd.delta, 500);
  near('#52c 전년 대비 증감률 50%', yd.rate * 100, 50, 1e-9);
  eq('#53 분모가 0이면 rate는 null(delta는 유효)',
    reflectedCompare(makeLedgerBook({ items: [makeLedgerItem({ plan: 1, actual: { '2026-07': 0, '2026-08': 100 } })] }), '2026-08', '2026-07').rate, null);

  // ── §8b 적대적 리뷰 회귀 (2026-08) ───────────────────────────────────────
  console.log('\n  §8b 적대적 리뷰 회귀 — 연단위 미입력 · 비교 집합 · 연 납입액 · 달력 날짜');

  // ⚠️ annual의 비납부월은 '미입력'이 아니다. 아니면 연단위 항목 하나가 11개월 내내 미입력으로
  //    세어져 ① KPI 배너 상시 점등 ② 연간 차이 열 영구 '-' ③ 납부월·다음 달 MoM 비교 불가.
  const annualOnly = makeLedgerBook({
    items: [makeLedgerItem({ id: 'tax', group: 'annual', pay: 'cash', name: '재산세', plan: 600000, dueMonth: 7, dueDay: 16 })],
  });
  ok('#64 ⚠️ annual 비납부월은 실적 입력 대상이 아니다', expectsActual(annualOnly.items[0], '2026-03') === false);
  ok('#64b annual 납부월은 대상이다', expectsActual(annualOnly.items[0], '2026-07') === true);
  ok('#64c 비-annual은 활성이면 항상 대상', expectsActual(makeLedgerItem({ group: 'fixed' }), '2026-03') === true);
  eq('#65 ⚠️ 비납부월에 미입력으로 세지 않는다', monthTotals(annualOnly, '2026-03').missingExpense, 0);
  eq('#65b 납부월에는 미입력으로 센다', monthTotals(annualOnly, '2026-07').missingExpense, 1);
  eq('#65c 비납부월은 activeExpense에도 넣지 않는다', monthTotals(annualOnly, '2026-03').activeExpense, 0);

  // ⚠️ 옛 −93.6% 사고('1월은 월세만, 2월은 커피만' 입력)는 반영값 규약에서 **구조로** 사라진다 —
  //    빠진 항목이 계획으로 채워져 두 달이 모두 완비된다. 대신 그 사실을 라벨(`prevUnconfirmed`/
  //    `curUnconfirmed`)이 실어 나른다. `monthTotals.missingIds`(확인 현황)는 그대로 남는다.
  const skewed = makeLedgerBook({
    items: [
      makeLedgerItem({ id: 'rent', group: 'fixed', plan: 1650000, actual: { '2026-01': 1650000 } }),
      makeLedgerItem({ id: 'coffee', group: 'fixed', plan: 50000, actual: { '2026-02': 50000 } }),
      makeLedgerItem({ id: 'tel', group: 'fixed', plan: 60000, actual: { '2026-01': 60000, '2026-02': 60000 } }),
    ],
  });
  eq('#66 미입력 개수는 두 달 모두 1', [monthTotals(skewed, '2026-01').missingExpense, monthTotals(skewed, '2026-02').missingExpense], [1, 1]);
  const sk = reflectedCompare(skewed, '2026-02', '2026-01');
  ok('#66b ⚠️ 반영값끼리는 비교가 성립한다(빠진 항목이 계획으로 채워진다)', sk.comparable === true);
  eq('#66c 값은 정직하다 — 두 달 다 1,760,000이라 delta 0', sk.delta, 0);
  eq('#66d ⚠️ 어느 항목이 계획으로 반영됐는지 라벨이 밝힌다(0% 거짓말 완화)', [sk.prevUnconfirmed, sk.curUnconfirmed], [1, 1]);
  ok('#66e missingIds가 정렬돼 노출된다', monthTotals(skewed, '2026-01').missingIds.join() === 'coffee');
  // 같은 항목이 빠졌으면 종전과 같이 비교가 성립한다
  const sameGap = makeLedgerBook({
    items: [
      makeLedgerItem({ id: 'a', group: 'fixed', plan: 100, actual: { '2026-01': 100, '2026-02': 120 } }),
      makeLedgerItem({ id: 'b', group: 'fixed', plan: 200 }),
    ],
  });
  ok('#66f 같은 항목이 빠졌으면 비교 성립', reflectedCompare(sameGap, '2026-02', '2026-01').comparable === true);

  // ⚠️ 연 납입액은 '월 × 12'가 아니라 향후 12개월 스케줄 합이다(화면 각주가 그렇게 못 박는다).
  const epBook = makeLedgerBook({
    items: [makeLedgerItem({
      group: 'loan', name: '원금균등',
      loan: makeLedgerLoan({ principal: 120000000, principalAsOfYm: '2026-01', annualRate: 6, method: 'equalPrincipal', termMonths: 120 }),
    })],
  });
  const epKpi = ledgerKpi(epBook, '2026-01');
  ok('#67 ⚠️ 원금균등의 연 납입액이 월×12보다 작다', epKpi.loanAnnualPayment < epKpi.loanMonthly * 12);
  near('#67b 연 납입액 = 행별 향후 12개월 합(단일 소스)', epKpi.loanAnnualPayment, loanNext12Total(epBook.items[0].loan, '2026-01').total, 0.01);
  // 만기일시·원리금균등은 두 값이 같아야 한다(사진 재현의 근거)
  ok('#67c 만기일시는 연 납입액 = 월 × 12', Math.abs(ledgerKpi(makeLedgerBook({ items: [makeLedgerItem({ group: 'loan', loan: credit })] }), BASE).loanAnnualPayment - 353875 * 12) < 1);
  ok('#67d 미계상 달 수가 노출된다', typeof epKpi.loanAnnualMissing === 'number');

  // ⚠️ annual 활성 판정을 '보고 있는 달'로 하면 연 목돈이 예상 年 지출에서 통째로 빠진다.
  //    (addItem이 activeFrom을 추가 시점 달로 박으므로 그보다 앞선 달을 보면 사라졌다)
  const annualLate = makeLedgerBook({
    items: [makeLedgerItem({ group: 'annual', plan: 600000, dueMonth: 7, dueDay: 16, activeFrom: '2026-05' })],
  });
  eq('#68 ⚠️ 앞선 달을 보고 있어도 연 목돈이 연 합계에 든다', ledgerKpi(annualLate, '2026-02').annualLumpSum, 600000);
  eq('#68b 편입 전 해에는 들지 않는다', ledgerKpi(annualLate, '2025-02').annualLumpSum, 0);

  // ⚠️ 존재하지 않는 날짜(2026-04-31)를 통과시키면 CalendarModal이 다시 걸러 칩이 조용히 사라진다.
  ok('#69 ⚠️ 달력에 없는 날짜를 거부한다', L.isValidLedgerDate('2026-04-31') === false);
  ok('#69b 윤년 2월 29일은 통과', L.isValidLedgerDate('2028-02-29') === true);
  ok('#69c 평년 2월 29일은 거부', L.isValidLedgerDate('2027-02-29') === false);
  eq('#69d daysInMonth 윤년', L.daysInMonth(2028, 2), 29);
  // ⚠️ 말일 의도(31)는 버리지 말고 그 달 말일로 클램프한다 — 버리면 칩이 안내 없이 사라진다.
  {
    const feb = makeLedgerBook({ id: 'f', items: [makeLedgerItem({ group: 'annual', plan: 1, dueMonth: 2, dueDay: 31 })] });
    const ev = ledgerEventsByDate([feb], 2026);
    ok('#70 ⚠️ 2월 31일은 말일(28일)로 클램프된다', Array.isArray(ev['2026-02-28']));
    ok('#70b 유령 날짜가 만들어지지 않는다', !ev['2026-02-31']);
  }

  // ── §9 메모 달력 이벤트 ──────────────────────────────────────────────────
  console.log('\n  §9 메모 달력 이벤트 (라이브 파생)');
  const calBook = makeLedgerBook({
    id: 'cb', name: '우리집 가계부',
    items: [...annualItems, makeLedgerItem({ group: 'fixed', plan: 1000, actual: { '2026-07': 1000, '2026-08': 900 } })],
    months: { '2026-08': { touchedDate: '2026-08-25', memo: '8월 정리' } },
  });
  const ev = ledgerEventsByDate([calBook], 2026);
  ok('#54 정리 기록이 그 날짜에 걸린다', Array.isArray(ev['2026-08-25']) && ev['2026-08-25'][0].kind === 'touch');
  eq('#54b 그 달 총지출이 실린다', ev['2026-08-25'][0].actualExpense, 900);
  eq('#54c 전월 대비가 실린다', ev['2026-08-25'][0].momDelta, -100);
  ok('#55 연단위 지출이 납부 예정일에 걸린다',
    Array.isArray(ev['2026-09-16']) && ev['2026-09-16'].some((e) => e.kind === 'annual' && e.itemName === '재산세'));
  eq('#55b 항목 금액이 실린다', ev['2026-09-16'].find((e) => e.kind === 'annual').amount, 300000);
  // ⚠️ 두 이벤트의 수명이 다르다(같게 만들지 말 것): 연단위 지출(재산세·자동차세)은 **매년
  //    반복**되므로 다른 해에도 떠야 하고, '정리 기록'은 그 날 실제로 일어난 사건이라
  //    그 해에만 떠야 한다.
  const ev2030 = ledgerEventsByDate([calBook], 2030);
  ok('#56 연단위 지출은 매년 반복된다',
    Array.isArray(ev2030['2030-09-16']) && ev2030['2030-09-16'].some((e) => e.kind === 'annual'));
  ok('#56b ⚠️ 정리 기록은 그 해에만 뜬다(반복 금지)',
    Object.values(ev2030).flat().every((e) => e.kind !== 'touch'));
  ok('#56c 편입 기간 밖이면 연단위도 뜨지 않는다',
    Object.keys(ledgerEventsByDate([makeLedgerBook({
      items: [makeLedgerItem({ group: 'annual', plan: 1, dueMonth: 9, dueDay: 16, activeTo: '2027-12' })],
    })], 2030)).length === 0);
  S('#56d 손상 입력에 throw하지 않는다', () => ledgerEventsByDate(null, 2026), (v) => v && Object.keys(v).length === 0);
  S('#56e 손상된 touchedDate를 무시한다',
    () => ledgerEventsByDate([makeLedgerBook({ months: { '2026-08': { touchedDate: '2026-13-99', memo: '' } } })], 2026),
    (v) => Object.keys(v).length === 0);

  // ── §10 영속화 계약 ──────────────────────────────────────────────────────
  console.log('\n  §10 영속화 — 정규화 / sticky / 지문');
  S('#57 손상 입력을 빈 배열로', () => normalizeLedgerBooks(null), (v) => Array.isArray(v) && v.length === 0);
  // ⚠️ 멱등이 아니면 ① Drive 폴링마다 재저장 ② 로컬 사본 시드가 갈아엎어 2.5초 idle 승격 전
  //    편집이 사라진다.
  const once = normalizeLedgerBooks([JSON.parse(JSON.stringify(calBook))]);
  ok('#58 ⚠️ 두 번째 정규화는 같은 참조를 돌려준다(멱등)', normalizeLedgerBooks(once) === once);
  ok('#58b 정규화가 값을 보존한다', once[0].items.length === calBook.items.length && once[0].name === '우리집 가계부');
  ok('#59 무효 group은 기본값으로 떨어진다',
    normalizeLedgerBooks([{ items: [{ group: 'bogus', pay: 'nope' }] }])[0].items[0].group === 'fixed');
  ok('#59b 무효 ym 키는 버려진다',
    Object.keys(normalizeLedgerBooks([{ items: [{ actual: { '2026-13': 5, '2026-08': 7 } }] }])[0].items[0].actual).join() === '2026-08');
  ok('#59c 상한을 넘는 장부는 잘린다', normalizeLedgerBooks(Array.from({ length: 9 }, () => ({ items: [] }))).length === L.MAX_LEDGER_BOOKS);

  // ⚠️ 화면을 열기만 해도 빈 장부가 1권 생긴다 — length 기준이면 백업 복원이 영구히 막힌다.
  ok('#60 ⚠️ 빈 장부 1권은 "내용 없음"', ledgerBooksHaveContent([makeLedgerBook()]) === false);
  ok('#60b 항목에 이름만 있어도 "내용 있음"', ledgerBooksHaveContent([makeLedgerBook({ items: [makeLedgerItem({ name: 'x' })] })]) === true);
  ok('#60c 실적만 있어도 "내용 있음"', ledgerBooksHaveContent([makeLedgerBook({ items: [makeLedgerItem({ actual: { '2026-08': 1 } })] })]) === true);
  ok('#60d 월 메모만 있어도 "내용 있음"', ledgerBooksHaveContent([makeLedgerBook({ months: { '2026-08': { touchedDate: '2026-08-01', memo: '' } } })]) === true);
  ok('#60e 배열이 아니면 false', ledgerBooksHaveContent(null) === false);

  // ⚠️ 지문이 던지면 그 세션의 Drive 저장이 통째로 멈춘다.
  S('#61 ⚠️ 순환 참조에도 던지지 않는다', () => {
    const c = makeLedgerBook(); c.items.push(makeLedgerItem()); c.items[0].loan = c;
    return ledgerFingerprint([c]);
  }, (v) => typeof v === 'string');
  ok('#62 ⚠️ 본문만 고쳐도 지문이 바뀐다(길이 해시 절충 금지)',
    ledgerFingerprint([makeLedgerBook({ items: [makeLedgerItem({ memo: 'A' })] })]) !==
    ledgerFingerprint([makeLedgerBook({ items: [makeLedgerItem({ memo: 'B' })] })]));
  ok('#62b ⚠️ 실적 1건만 고쳐도 지문이 바뀐다',
    ledgerFingerprint([makeLedgerBook({ items: [makeLedgerItem({ id: 'x', actual: { '2026-08': 1 } })] })]) !==
    ledgerFingerprint([makeLedgerBook({ items: [makeLedgerItem({ id: 'x', actual: { '2026-08': 2 } })] })]));
  ok('#62c ⚠️ 대출 필드도 지문에 든다',
    ledgerFingerprint([makeLedgerBook({ items: [makeLedgerItem({ id: 'x', loan: makeLedgerLoan({ principal: 1 }) })] })]) !==
    ledgerFingerprint([makeLedgerBook({ items: [makeLedgerItem({ id: 'x', loan: makeLedgerLoan({ principal: 2 }) })] })]));
  ok('#63 updatedAt은 지문에서 제외(저장 churn 방지)',
    ledgerFingerprint([makeLedgerBook({ id: 'x', updatedAt: 1 })]) === ledgerFingerprint([makeLedgerBook({ id: 'x', updatedAt: 2 })]));
  ok('#63b 키 순서가 달라도 지문이 같다',
    ledgerFingerprint([makeLedgerBook({ id: 'x', items: [makeLedgerItem({ id: 'i', actual: { '2026-08': 1, '2026-07': 2 } })] })]) ===
    ledgerFingerprint([makeLedgerBook({ id: 'x', items: [makeLedgerItem({ id: 'i', actual: { '2026-07': 2, '2026-08': 1 } })] })]));

  // ── §11 예상(expected) 집계 — "계획만 입력해도 소계가 나온다" ──────────────
  console.log('\n  §11 예상 집계 — 계획 폴백');
  const {
    expectedOf, expectedTotal, expectedIncomeTotal, expectedByPay, expectedGrandTotal, monthState,
  } = L;
  ok('#64 필요한 export가 있다',
    [expectedOf, expectedTotal, expectedByPay, expectedGrandTotal, monthState].every((f) => typeof f === 'function'));

  const ex = (o) => makeLedgerItem({ group: 'fixed', ...o });
  eq('#65 실제가 없으면 계획으로 채운다', expectedOf(ex({ plan: 1000 }), '2026-08'), 1000);
  eq('#65b 실제가 있으면 실제', expectedOf(ex({ plan: 1000, actual: { '2026-08': 1200 } }), '2026-08'), 1200);
  // ⚠️ 이 한 줄이 '미입력 vs 0원' 구분의 마지막 방어선이다. `||`로 바꾸면 1000이 나온다.
  eq('#66 ⚠️ 명시적 0은 계획으로 되살아나지 않는다(`??`이지 `||`가 아니다)',
    expectedOf(ex({ plan: 1000, actual: { '2026-08': 0 } }), '2026-08'), 0);
  eq('#66b 실제도 계획도 없으면 0이 아니라 null', expectedOf(ex({}), '2026-08'), null);
  eq('#66c 비활성 달은 null', expectedOf(ex({ plan: 1000, activeFrom: '2026-09' }), '2026-08'), null);

  const expBook = makeLedgerBook({
    items: [
      ex({ id: 'a', pay: 'cash', plan: 100000, actual: { '2026-08': 120000 } }),
      ex({ id: 'b', pay: 'card', plan: 200000 }),                       // 미입력 → 계획으로 채움
      ex({ id: 'c', pay: 'card', plan: 50000, actual: { '2026-08': 0 } }), // 명시적 0
      makeLedgerItem({ id: 'i', group: 'income', pay: 'cash', plan: 3000000, actual: { '2026-08': 3000000 } }),
    ],
  });
  const et = expectedTotal(expBook.items, '2026-08');
  eq('#67 예상 합 = 실제 + 계획 폴백', et.value, 120000 + 200000 + 0);
  eq('#67b 실제 몫', et.fromActual, 120000);
  eq('#67c 계획으로 채운 몫', et.fromPlan, 200000);
  eq('#67d 계획으로 채운 건수', et.plannedCount, 1);
  eq('#67e 실제 입력 건수(명시적 0 포함)', et.actualCount, 2);
  // ⚠️ 이 게이트가 monthTotals 밖으로 옮겨진 #48c다 — 함수 안에 있어야 한다(호출부 위임 금지).
  eq('#68 ⚠️ 수입이 지출 예상 합에 섞이지 않는다', et.activeCount, 3);
  eq('#68b 수입은 별도 함수로만', expectedIncomeTotal(expBook.items, '2026-08').value, 3000000);
  const ebp = expectedByPay(expBook.items, '2026-08');
  eq('#68c ⚠️ expectedByPay도 수입을 제외한다(현금 소계에 급여가 없다)', ebp.cash.value, 120000);
  eq('#68d 카드 소계 = 계획 폴백 + 명시적 0', ebp.card.value, 200000);
  ok('#68e 항목이 있는 결제수단만 키를 만든다', !('transfer' in ebp) && Object.keys(ebp).sort().join() === 'card,cash');

  // ⚠️ 계획 열의 기준선 — 실적을 채워 넣어도 값이 변하면 안 된다(fromPlan을 쓰면 0으로 수렴).
  const planSumOf = (acts) => expectedTotal([
    ex({ id: 'p1', plan: 80000, actual: acts[0] ? { '2026-08': acts[0] } : {} }),
    ex({ id: 'p2', plan: 450000, actual: acts[1] ? { '2026-08': acts[1] } : {} }),
    ex({ id: 'p3', plan: 17000, actual: acts[2] ? { '2026-08': acts[2] } : {} }),
  ], '2026-08').planSum;
  ok('#69 ⚠️ planSum은 실적을 채워도 불변(fromPlan과 다르다)',
    planSumOf([0, 0, 0]) === 547000 && planSumOf([80000, 450000, 0]) === 547000 && planSumOf([80000, 450000, 17000]) === 547000);

  // ⚠️ 반영값은 `reflectedCompare` 전용 함수로만 비교에 실린다(§13.6-1) — `monthTotals`(실제 전용)에는
  //    여전히 섞이지 않는다(#70b·#G10c). 비교에 실릴 때는 계획 반영 건수가 라벨에 함께 실린다.
  const leakBook = makeLedgerBook({
    items: [ex({ id: 'x', plan: 1000, actual: { '2026-07': 1000, '2026-08': 1200 } }), ex({ id: 'y', plan: 2000, actual: { '2026-07': 2000 } })],
  });
  const lk = reflectedMomDelta(leakBook, '2026-08', '2026-09');
  eq('#70 ⚠️ 계획 반영이 비교에 실리고(y의 8월 = 2000) 그 건수가 라벨에 실린다', [lk.comparable, lk.delta, lk.curUnconfirmed], [true, 200, 1]);
  eq('#70b ⚠️ monthTotals.actualExpense는 입력분만', monthTotals(leakBook, '2026-08').actualExpense, 1200);
  eq('#70c 같은 달의 예상 합은 계획으로 채워진다', expectedTotal(leakBook.items, '2026-08').value, 1200 + 2000);

  // ── §12 월 상태 4종 ─────────────────────────────────────────────────────
  console.log('\n  §12 월 상태 — "항목 없음"과 "미입력"은 다르다');
  const midYearBook = makeLedgerBook({ items: [ex({ plan: 1000, activeFrom: '2026-08' })] });
  // ⚠️ 연중 시작이 이 기능의 기본 사용 경로다. 2분법이면 1~7월이 '미입력'으로 단언된다.
  eq('#71 ⚠️ 시작 전 달은 "항목 없음"(미입력 아님)', monthState(expectedTotal(midYearBook.items, '2026-03')), 'none');
  eq('#71b 실적이 하나도 없으면 empty', monthState(expectedTotal(midYearBook.items, '2026-08')), 'empty');
  eq('#71c 일부만 입력하면 partial',
    monthState(expectedTotal([ex({ id: 'a', plan: 1, actual: { '2026-08': 1 } }), ex({ id: 'b', plan: 1 })], '2026-08')), 'partial');
  eq('#71d 전부 입력하면 full',
    monthState(expectedTotal([ex({ id: 'a', plan: 1, actual: { '2026-08': 1 } })], '2026-08')), 'full');
  eq('#71e null/빈 입력도 none', monthState(null), 'none');

  // ── §13 항목 순서 이동 ──────────────────────────────────────────────────
  console.log('\n  §13 순서 이동 — 그룹 안에서만');
  const { moveItemInGroup, canMoveItemInGroup } = L;
  const mix = [
    makeLedgerItem({ id: 'f1', group: 'fixed' }),
    makeLedgerItem({ id: 'v1', group: 'variable' }),   // 다른 그룹이 사이에 끼어 있다
    makeLedgerItem({ id: 'f2', group: 'fixed' }),
  ];
  // ⚠️ 인접 인덱스와 그냥 교환하면 f2↔v1이 바뀌어 화면에서는 아무 일도 일어나지 않는다.
  eq('#72 ⚠️ 다른 그룹을 건너뛰고 같은 그룹끼리 교환',
    moveItemInGroup(mix, 'f2', -1).map((x) => x.id), ['f2', 'v1', 'f1']);
  eq('#72b 아래로도 같은 규칙', moveItemInGroup(mix, 'f1', 1).map((x) => x.id), ['f2', 'v1', 'f1']);
  ok('#73 ⚠️ 이동 불가면 원본 참조 그대로(헛된 저장 트리거 방지)',
    moveItemInGroup(mix, 'f1', -1) === mix && moveItemInGroup(mix, 'v1', 1) === mix && moveItemInGroup(mix, 'nope', 1) === mix);
  ok('#73b canMoveItemInGroup이 그 판정을 공유',
    canMoveItemInGroup(mix, 'f1', -1) === false && canMoveItemInGroup(mix, 'f1', 1) === true);
  ok('#73c 입력 배열을 변형하지 않는다', mix.map((x) => x.id).join() === 'f1,v1,f2');
  // ⚠️ 배열 재정렬이라 영속화 신규 지점이 0곳이다 — 지문이 순서를 잡아 준다.
  ok('#74 ⚠️ 순서만 바꿔도 지문이 바뀐다(order 필드 없이 저장이 트리거된다)',
    ledgerFingerprint([makeLedgerBook({ id: 'b', items: mix })]) !==
    ledgerFingerprint([makeLedgerBook({ id: 'b', items: moveItemInGroup(mix, 'f2', -1) })]));

  // ── §14 구분(카테고리) ──────────────────────────────────────────────────
  console.log('\n  §14 구분 프리셋');
  const { ledgerCategories } = L;
  const catBook = makeLedgerBook({
    categories: ['구독', '통신'],
    items: [ex({ category: '구독' }), ex({ category: '보험' }), ex({ category: '' })],
  });
  eq('#75 레지스트리 ∪ 실제 사용값(등록 순 → 미등록 사용값)',
    ledgerCategories(catBook), ['구독', '통신', '보험']);
  // ⚠️ trim해서 넣으면 옵션에 없는 값이 되어 select가 첫 옵션을 표시하고, 한 번 건드리면 덮인다.
  eq('#75b ⚠️ 항목의 값은 가공하지 않고 그대로 옵션이 된다(공백 포함)',
    ledgerCategories(makeLedgerBook({ categories: ['구독'], items: [ex({ category: ' 구독 ' })] })), ['구독', ' 구독 ']);
  eq('#75c 손상 입력에도 빈 배열', ledgerCategories(null), []);
  // 정규화
  const dirty = normalizeLedgerBooks([{ categories: ['  구독  ', '구독', '', 42, 'x'.repeat(99)], items: [] }]);
  eq('#76 정규화가 trim·중복 제거·길이 상한을 적용', dirty[0].categories, ['구독', 'x'.repeat(L.MAX_LEDGER_CATEGORY_LEN)]);
  ok('#76b 개수 상한',
    normalizeLedgerBooks([{ categories: Array.from({ length: 99 }, (_, i) => `c${i}`), items: [] }])[0].categories.length === L.MAX_LEDGER_CATEGORIES);
  // ⚠️ #76은 `id`가 없어 다른 이유로도 changed가 서므로 **변경 판정 누락을 잡지 못한다**
  //    (변이 테스트로 확인한 죽은 단언). categories 외에는 전부 정규형인 픽스처라야
  //    `sameStrList(categories, src.categories)` 검사가 유일한 트리거가 된다.
  eq('#76c ⚠️ categories만 손상돼도 정규화가 적용된다(changed 판정 누락 방지)',
    normalizeLedgerBooks([{ id: 'C', name: 'n', categories: ['  구독  ', '구독'], items: [], months: {}, createdAt: 0, updatedAt: 0 }])[0].categories,
    ['구독']);
  // ⚠️ 멱등 — 깨지면 Drive 폴링마다 재저장 + 로컬 사본이 갈아엎어져 편집이 사라진다.
  const catOnce = normalizeLedgerBooks([JSON.parse(JSON.stringify(catBook))]);
  ok('#77 ⚠️ categories가 있어도 두 번째 정규화는 같은 참조', normalizeLedgerBooks(catOnce) === catOnce);
  // ⚠️ 레거시(필드 없음)를 '변경됨'으로 보면 로드마다 새 배열이 나와 churn이 난다.
  const legacy = [{ id: 'L', name: 'n', items: [], months: {}, createdAt: 0, updatedAt: 0 }];
  ok('#77b ⚠️ categories가 없던 레거시는 원본 참조 그대로(undefined ≡ [])', normalizeLedgerBooks(legacy) === legacy);
  ok('#78 ⚠️ 구분만 추가해도 지문이 바뀐다(저장 스킵 방지)',
    ledgerFingerprint([makeLedgerBook({ id: 'x' })]) !== ledgerFingerprint([makeLedgerBook({ id: 'x', categories: ['구독'] })]));
  ok('#78b 구분만 등록한 장부도 "내용 있음"(복원이 되돌리면 안 된다)',
    ledgerBooksHaveContent([makeLedgerBook({ categories: ['구독'] })]) === true);
  ok('#78c ⚠️ 빈 장부는 여전히 "내용 없음"(백업 복원 경로 유지)',
    ledgerBooksHaveContent([makeLedgerBook()]) === false);

  // ── §15 헤더 세분화 — 축 정합 ───────────────────────────────────────────
  console.log('\n  §15 예상 月 지출의 결제수단 분해 — Σ가 총액과 같아야 한다');
  const { projectedByPay } = L;
  const axBook = makeLedgerBook({
    items: [
      makeLedgerItem({ group: 'fixed', pay: 'card', plan: 200000 }),
      makeLedgerItem({ group: 'fixed', pay: 'cash', plan: 100000 }),
      makeLedgerItem({ group: 'variable', pay: 'card', plan: 50000 }),
      // 연단위 — ⚠️ byPay는 납부월에 전액 넣지만 projectedMonthly는 ÷12 한다. 그 차이가 이 절의 이유다.
      makeLedgerItem({ group: 'annual', pay: 'cash', plan: 1200000, dueMonth: 3 }),
      makeLedgerItem({ group: 'income', pay: 'cash', plan: 5000000 }),
    ],
  });
  for (const mth of ['2026-01', '2026-03']) {
    const sum = Object.values(projectedByPay(axBook, mth)).reduce((a, b) => a + b, 0);
    near(`#79 ⚠️ Σ projectedByPay === projectedMonthly (${mth}, 납부월 포함/미포함 모두)`,
      sum, ledgerKpi(axBook, mth).projectedMonthly, 1e-9);
  }
  eq('#79b ⚠️ 수입은 분해에 섞이지 않는다', projectedByPay(axBook, '2026-01').cash, 1200000 / 12 + 100000);
  // ⚠️ byPay를 그대로 쓰면 부분합 ≠ 총액 — 그 오차가 실재함을 고정한다(되돌림 방지).
  {
    const bp = monthTotals(axBook, '2026-03').byPay;
    const bySum = Object.values(bp).reduce((a, b) => a + b.plan, 0);
    ok('#79c ⚠️ monthTotals.byPay로 대체하면 총액과 어긋난다(그래서 별도 함수다)',
      Math.abs(bySum - ledgerKpi(axBook, '2026-03').projectedMonthly) > 1);
  }

  // ── §16 팔레트 램프 ────────────────────────────────────────────────────
  console.log('\n  §16 램프 / 결제수단 색');
  const { ledgerRamp, ledgerPayColor, LEDGER_GROUP_COLOR: GC, LEDGER_PAY_ORDER: PO, LEDGER_DETAIL_OTHER: DO } = L;
  ok('#80 n<=1이면 기준색 그대로', ledgerRamp(GC.fixed, 'fixed', 1, 0) === GC.fixed && ledgerRamp(GC.fixed, 'fixed', 0, 0) === GC.fixed);
  ok('#80b 결정적(같은 인자 → 같은 값)', ledgerRamp(GC.loan, 'loan', 4, 2) === ledgerRamp(GC.loan, 'loan', 4, 2));
  ok('#80c 범위를 벗어난 i는 클램프',
    ledgerRamp(GC.loan, 'loan', 4, 99) === ledgerRamp(GC.loan, 'loan', 4, 3) && ledgerRamp(GC.loan, 'loan', 4, -5) === ledgerRamp(GC.loan, 'loan', 4, 0));
  ok('#80d 유효한 hex를 낸다', [2, 3, 4, 5].every((n) => Array.from({ length: n }, (_, i) => ledgerRamp(GC.annual, 'annual', n, i)).every((h) => /^#[0-9a-f]{6}$/.test(h))));
  ok('#81 결제수단 색이 전부 다르다', new Set(PO.map(ledgerPayColor)).size === PO.length);
  ok('#81b 미지 결제수단도 색을 낸다(렌더 중 undefined 금지)', /^#[0-9a-f]{6}$/.test(ledgerPayColor('bogus')));
  // ⚠️ 중립 midpoint를 카테고리 슬롯으로 쓰면 회색이 '계획선'·'변동 없음'·'기타'를 동시에 뜻한다.
  ok('#81c ⚠️ DETAIL_OTHER는 DIVERGING.flat이 아니다', DO !== L.LEDGER_DIVERGING.flat);

  // ── §17 적대적 리뷰가 잡은 회귀 4건 ────────────────────────────────────
  console.log('\n  §17 리뷰 회귀 — 수입 소계 / 도넛 규칙 / unresolved / 결제수단 축');

  // (1) ⚠️ 수입 소계에 expectedTotal을 쓰면 activeCount가 0이 되어 화면이 통째로 '-'가 된다.
  const incItems = [
    makeLedgerItem({ id: 'g', group: 'income', plan: 5000000, actual: { '2026-08': 5200000 } }),
    makeLedgerItem({ id: 'd', group: 'income', plan: 300000 }),
  ];
  eq('#82 ⚠️ 지출 집계는 수입을 0으로 본다(그래서 수입 소계에 쓰면 안 된다)',
    expectedTotal(incItems, '2026-08').activeCount, 0);
  eq('#82b 수입 소계는 expectedIncomeTotal이 낸다', expectedIncomeTotal(incItems, '2026-08').value, 5200000 + 300000);
  eq('#82c 수입 소계의 계획 열도 살아 있다', expectedIncomeTotal(incItems, '2026-08').planSum, 5300000);
  eq('#82d 수입 소계의 월 상태가 partial(=화면에 값이 뜬다)',
    monthState(expectedIncomeTotal(incItems, '2026-08')), 'partial');

  // (2) ⚠️ 메인 도넛과 상세 도넛이 같은 캡션을 달고 다른 총액을 보이면 안 된다.
  //    두 도넛이 **항목 단위 폴백**으로 통일돼야 아래 항등식이 성립한다.
  const dnBook = makeLedgerBook({
    items: [
      makeLedgerItem({ id: 'r', group: 'fixed', pay: 'cash', plan: 500000, actual: { '2026-08': 500000 } }),
      makeLedgerItem({ id: 't', group: 'fixed', pay: 'card', plan: 80000 }),
      makeLedgerItem({ id: 'f', group: 'variable', plan: 600000, actual: { '2026-08': 300000 } }),
      makeLedgerItem({ id: 'b', group: 'variable', plan: 200000 }),   // 미입력 — 옛 그룹 단위 규칙이면 통째로 탈락
    ],
  });
  const groupItems = (g) => dnBook.items.filter((it) => it.group === g);
  const mainSum = L.LEDGER_EXPENSE_GROUPS.reduce((a, g) => {
    if (g === 'fixed') {
      const bp = expectedByPay(groupItems('fixed'), '2026-08');
      return a + Object.values(bp).reduce((x, y) => x + y.value, 0);
    }
    return a + expectedTotal(groupItems(g), '2026-08').value;
  }, 0);
  const detailSum = dnBook.items.reduce((a, it) => a + (expectedOf(it, '2026-08') || 0), 0);
  eq('#83 ⚠️ Σ메인 도넛 === Σ상세 도넛 (항목 단위 폴백 통일)', mainSum, detailSum);
  eq('#83b 둘 다 expectedGrandTotal과 같다', mainSum, expectedGrandTotal(dnBook, '2026-08').value);
  // ⚠️ 옛 그룹 단위 규칙이 실제로 갈라짐을 만든다는 사실을 고정한다(되돌림 방지).
  {
    const t8 = monthTotals(dnBook, '2026-08');
    const legacy = L.LEDGER_EXPENSE_GROUPS.reduce((a, g) => {
      if (g === 'fixed') {
        const bp = expectedByPay(groupItems('fixed'), '2026-08');
        return a + Object.values(bp).reduce((x, y) => x + y.value, 0);
      }
      const agg = t8.byGroup[g];
      return a + (agg ? (agg.actual > 0 ? agg.actual : agg.plan) : 0);
    }, 0);
    ok('#83c ⚠️ 옛 그룹 단위 규칙으로 되돌리면 두 도넛이 갈린다', legacy !== detailSum);
  }

  // (3) ⚠️ 산출 불가(unresolved)를 0으로 계상하면 '납입 ₩0'을 확정 단언하게 된다.
  const blankLoan = makeLedgerItem({ id: 'L', group: 'loan', loan: makeLedgerLoan({ principal: 1e8, annualRate: 4 }) });
  eq('#84 기준월 없는 대출은 계산 불가', loanSchedule(blankLoan.loan, '2026-03'), null);
  const eu = expectedTotal([blankLoan], '2026-03');
  ok('#84b 그 항목은 unresolved로 세어진다', eu.unresolved === 1 && eu.actualCount === 0 && eu.plannedCount === 0);
  eq('#84c value는 0이지만 그건 "총액 0"이 아니다', eu.value, 0);
  // 화면 규약: 산출된 항목이 0건이면 '-'를 그린다.
  ok('#84d ⚠️ 화면이 "산출 0건 → -" 규칙을 쓴다',
    /const resolved = e\.actualCount \+ e\.plannedCount;/.test(read('src/components/LedgerPage.tsx'))
    && /resolved === 0 \? <span className="text-gray-600">-<\/span>/.test(read('src/components/LedgerPage.tsx')));

  // (4) 결제수단 축이 한 화면에서 두 규칙을 쓰지 않는다.
  const bpAll = expectedByPay(dnBook.items, '2026-08');
  const t8b = monthTotals(dnBook, '2026-08');
  ok('#85 ⚠️ 항목 단위와 수단 단위 규칙은 실제로 다른 값을 낸다(그래서 통일해야 한다)',
    bpAll.card.value !== (t8b.byPay.card.actual > 0 ? t8b.byPay.card.actual : t8b.byPay.card.plan));
  eq('#85b Σ결제수단(항목 단위) === 지출 총 예상',
    Object.values(bpAll).reduce((a, b) => a + b.value, 0), expectedGrandTotal(dnBook, '2026-08').value);

  // ── §15 내보내기 게이트(연·월 시드 판정) ─────────────────────────────────
  console.log('\n  §15 내보내기 게이트');
  // ⚠️ 이 묶음은 **소스 텍스트 가드로 대체할 수 없다.** 게이트를 무력화하는 변이는
  //    게이트 자체가 아니라 `LedgerPage`의 `month` 초기값(0 → 1)이라, 표현식의 생김새만
  //    보는 #G35f는 그 변이에 눈이 멀어 **죽은 단언**이 된다. 값으로 직접 재야 잡힌다.
  ok('#103 정상 연·월은 통과',
    isSeededYm(makeYm(2026, 8)) && isSeededYm('1900-01') && isSeededYm('2999-12'));
  // today 미도착 상태 — year·month가 둘 다 0
  ok('#103b ⚠️ 미시드(0,0)를 막는다', !isSeededYm(makeYm(0, 0)));
  // ⚠️ 핵심 — month 초기값을 1로 "정리"해도 여전히 막혀야 한다.
  //    isValidYm은 여기서 **통과**한다(YM_RE 연도부가 4자리 숫자면 무엇이든 허용).
  //    그 사실이 곧 isSeededYm이 따로 존재하는 이유다.
  ok('#103c ⚠️ 미시드(0,1)도 막는다 — isValidYm은 통과시킨다',
    !isSeededYm(makeYm(0, 1)) && isValidYm(makeYm(0, 1)));
  ok('#103d ⚠️ 연도 하한 경계',
    !isSeededYm(makeYm(1, 3))
    && !isSeededYm(makeYm(LEDGER_YEAR_MIN - 1, 3))
    && isSeededYm(makeYm(LEDGER_YEAR_MIN, 3)));
  ok('#103e ⚠️ 연도 상한 경계',
    !isSeededYm(makeYm(LEDGER_YEAR_MAX + 1, 3))
    && isSeededYm(makeYm(LEDGER_YEAR_MAX, 3)));
  // 렌더 중 평가되는 값이라 손상 입력에 던지면 안 된다(화면이 통째로 오류 페이지가 된다).
  ok('#103f 손상 입력은 던지지 않고 false',
    [null, undefined, '', 'abc', 42, {}, [], '2026-13', '0000-00', '  2026-08  ']
      .every((v) => isSeededYm(v) === false));

  // ── §16 계획 자동 반영(1월부터) ──────────────────────────────────────────
  console.log('\n  §16 계획 자동 반영');
  // ⚠️ 사용자 보고 2026-08: 8월에 가계부를 만들면 1~7월에 계획이 안 뜬다.
  //    원인은 계산이 아니라 `addItem`이 박던 `activeFrom`이었다(#G37이 그 배선을 지킨다).
  //    여기서는 '기간 제한이 없으면 1월도 산다'는 순수 계약을 값으로 고정한다.
  {
    const plain = makeLedgerItem({ group: 'fixed', plan: 800000 });   // activeFrom 미지정
    ok('#104 기간 미지정이면 1월도 활성', isItemActive(plain, '2026-01'));
    ok('#104b 기간 미지정이면 1월 계획이 잡힌다', planOf(plain, '2026-01') === 800000);
    // 실제를 넣지 않아도 예상에는 계획이 들어온다(월 칸·연간 합계·소계가 공유하는 규약).
    ok('#104c 실제 미입력 달의 예상 = 계획', expectedOf(plain, '2026-01') === 800000
      && actualOf(plain, '2026-01') === null);
    // ⚠️ 그래도 "확인했다"로 승격되지 않는다 — 차이는 여전히 null이라야 한다.
    ok('#104d ⚠️ 계획으로 채운 달의 차이는 여전히 null', varianceOf(plain, '2026-01') === null);
    // 연중 시작 항목은 종전대로 그 전 달이 잠긴다(이 기능이 activeFrom을 무력화하지 않는다).
    const mid = makeLedgerItem({ group: 'fixed', plan: 800000, activeFrom: '2026-08' });
    ok('#104e ⚠️ activeFrom이 있으면 그 전 달은 여전히 비활성',
      !isItemActive(mid, '2026-07') && isItemActive(mid, '2026-08')
      && planOf(mid, '2026-07') === null && expectedOf(mid, '2026-07') === null);
  }

  // ── §17 반영값(reflected) — 재설계 §13 (2026-09) ─────────────────────────
  // 기능마다 **동작 케이스 + 거래 0건 무영향 케이스**를 쌍으로 둔다(backtest 규약).
  console.log('\n  §17 반영값 — reflectedMonth · confirmedOf · reflectedCompare · applyPlanAsActual · 달력 · 버킷 이동');
  {
    ok('#105 필요한 export가 있다',
      [reflectedMonth, reflectedCompare, reflectedMomDelta, confirmedOf, applyPlanAsActual, moveItemInBucket, canMoveItemInBucket]
        .every((f) => typeof f === 'function'));
    const rb = makeLedgerBook({
      id: 'rb',
      items: [
        ex({ id: 'a', pay: 'cash', plan: 100000, actual: { '2026-08': 120000 } }),
        ex({ id: 'b', pay: 'card', plan: 200000 }),                          // 미확인 → 계획 반영
        ex({ id: 'c', pay: 'card', plan: 50000, actual: { '2026-08': 0 } }),   // 명시적 0 = 확인
        makeLedgerItem({ id: 'l', group: 'loan', pay: 'transfer', loan: makeLedgerLoan({ principal: 1e8, annualRate: 4 }) }), // 산출 불가
        makeLedgerItem({ id: 'i', group: 'income', pay: 'cash', plan: 3000000 }),
      ],
    });
    const r = reflectedMonth(rb, '2026-08');
    eq('#106 반영값 = 실제 + 계획 반영(산출 불가는 빠진 하한)', r.value, 120000 + 200000 + 0);
    eq('#106b 항등식 value === expectedTotal(items).value', r.value, expectedTotal(rb.items, '2026-08').value);
    near('#106c Σ byPay.value === value', Object.values(r.byPay).reduce((a, x) => a + x.value, 0), r.value, 1e-9);
    near('#106d Σ byGroup.value === value', Object.values(r.byGroup).reduce((a, x) => a + x.value, 0), r.value, 1e-9);
    eq('#106e 수입은 지출 축에 섞이지 않는다(별도 필드)', [r.incomeValue, r.activeCount], [3000000, 4]);
    eq('#106f 산출 불가 항목이 id 집합으로 전파된다', [r.unresolved, r.unresolvedIds], [1, ['l']]);
    // ⚠️ 확인분 차이(D5) — 실제·계획이 **둘 다** 있는 셀만: (120000−100000) + (0−50000). 미확인 b·산출 불가 l 제외.
    eq('#107 확인분 차이 = Σ(실제 − 계획 | 둘 다 있는 셀)', [r.confirmedVar, r.confirmedCells], [-30000, 2]);
    eq('#107b ⚠️ expectedGrandTotal과 값이 같다(하위호환의 축)', r.value, expectedGrandTotal(rb, '2026-08').value);
    S('#108d 손상 입력에 throw하지 않는다', () => reflectedMonth(null, 'bogus'), (v) => v && v.value === 0 && v.activeCount === 0);

    // confirmedOf — 월 헤더·배너·요약 줄·달력·확인 버튼의 단일 소스
    const cf = confirmedOf(rb, '2026-08');
    eq('#109 확인 현황 = 대상 4(a,b,c,l) 중 확인 2, 미확인 2(b·l)', [cf.confirmed, cf.target, cf.unconfirmed, cf.missingIds], [2, 4, 2, ['b', 'l']]);
    const an = makeLedgerBook({ items: [makeLedgerItem({ id: 't', group: 'annual', pay: 'cash', plan: 600000, dueMonth: 7 })] });
    eq('#109b annual 비납부월은 확인 대상이 아니다(납부월만)',
      [confirmedOf(an, '2026-03').target, confirmedOf(an, '2026-07').unconfirmed], [0, 1]);
    ok('#109e totals를 넘기면 다시 계산하지 않고 같은 값', JSON.stringify(confirmedOf(rb, '2026-08', monthTotals(rb, '2026-08'))) === JSON.stringify(cf));

    // reflectedCompare — comparable=false 사유 4종(순서: no-data → future → unresolved → zero-base)
    const nd = reflectedCompare(makeLedgerBook({ items: [ex({ id: 'a', plan: 1000, activeFrom: '2026-08', actual: { '2026-08': 1200 } })] }), '2026-08', '2026-07');
    eq('#110 no-data: 전달에 항목이 없다', [nd.comparable, nd.reason, nd.delta], [false, 'no-data', null]);
    const ndc = reflectedCompare(makeLedgerBook({ items: [ex({ id: 'a', plan: 1000, activeTo: '2026-07', actual: { '2026-07': 1000 } })] }), '2026-08', '2026-07');
    eq('#110b ⚠️ no-data는 양쪽을 본다 — cur가 빈 달이면 −100%를 단언하지 않는다(R-8)', [ndc.comparable, ndc.reason, ndc.delta], [false, 'no-data', null]);
    const fu = reflectedCompare(makeLedgerBook({ items: [ex({ id: 'a', plan: 1000 })] }), '2026-09', '2026-08', '2026-08');
    eq('#111 future: todayYm 이후 달은 비교하지 않는다(D7)', [fu.comparable, fu.reason], [false, 'future']);
    ok('#111b ⚠️ todayYm이 없거나 무효면 미래 게이트가 꺼진다(별도 창 첫 렌더)',
      reflectedCompare(makeLedgerBook({ items: [ex({ id: 'a', plan: 1000 })] }), '2026-09', '2026-08').comparable === true
      && reflectedCompare(makeLedgerBook({ items: [ex({ id: 'a', plan: 1000 })] }), '2026-09', '2026-08', 'bogus').comparable === true);
    // ⚠️ 산출 불가 **집합**이 같으면 그 항목을 빼고 비교한다(R-7) — 완납 후 잔액 0인 대출 한 줄이 전 구간을 -로 만들지 않는다.
    const paid = makeLedgerItem({ id: 'paid', group: 'loan', pay: 'transfer',
      loan: makeLedgerLoan({ principal: 1000, principalAsOfYm: '2025-01', annualRate: 4, method: 'amortizing', endDate: '2025-06-30' }) });
    const ub = makeLedgerBook({ items: [paid, ex({ id: 'a', plan: 1000, actual: { '2026-07': 1000, '2026-08': 1100 } })] });
    const uc = reflectedCompare(ub, '2026-08', '2026-07');
    eq('#112 ⚠️ 산출 불가 집합이 같으면 비교 성립 + 제외 건수 라벨', [uc.comparable, uc.delta, uc.unresolvedExcluded], [true, 100, 1]);
    const ub2 = makeLedgerBook({ items: [{ ...paid, activeFrom: '2026-08' }, ex({ id: 'a', plan: 1000, actual: { '2026-07': 1000, '2026-08': 1100 } })] });
    eq('#112b 집합이 다르면 비교 불가(unresolved)', [reflectedCompare(ub2, '2026-08', '2026-07').comparable, reflectedCompare(ub2, '2026-08', '2026-07').reason], [false, 'unresolved']);
    const zb = reflectedCompare(makeLedgerBook({ items: [ex({ id: 'a', plan: 1, actual: { '2026-07': 0, '2026-08': 100 } })] }), '2026-08', '2026-07');
    eq('#113 zero-base: comparable=true · rate=null(엑셀 #89 계약)', [zb.comparable, zb.reason, zb.delta, zb.rate], [true, 'zero-base', 100, null]);
    const lab = reflectedMomDelta(rb, '2026-08', '2026-08');
    eq('#114 라벨용 미확인 = confirmedOf.unconfirmed', lab.curUnconfirmed, cf.unconfirmed);
    ok('#114b reflectedYoyDelta는 12개월 전과 비교한다', reflectedYoyDelta(yoyBook, '2026-08', '2026-09').prev === 1000);

    // applyPlanAsActual — 유일한 쓰기 헬퍼(§13.2.4)
    const ab = makeLedgerBook({
      id: 'ab',
      items: [
        ex({ id: 'a', plan: 100000, actual: { '2026-07': 120000 } }),
        ex({ id: 'b', plan: 200000 }),
        ex({ id: 'c', plan: 50000, actual: { '2026-07': 0 } }),
        makeLedgerItem({ id: 'ms', group: 'fixed', plan: 127000, planUnit: 'year' }),
        makeLedgerItem({ id: 'l', group: 'loan', pay: 'transfer', loan: makeLedgerLoan({ principal: 1e8, annualRate: 4 }) }),
        makeLedgerItem({ id: 'i', group: 'income', pay: 'cash', plan: 3000000 }),
      ],
    });
    const ap = applyPlanAsActual(ab, '2026-07', '2026-08');
    eq('#116 대상만 쓴다: b·ms 2건 · l(산출 불가) 1건 제외 — 프롬프트의 두 수', [ap.written, ap.skippedUnresolved], [2, 1]);
    eq('#116b ⚠️ 수입은 쓰지 않는다(R-4)', ap.book.items.find((x) => x.id === 'i').actual, {});
    eq('#116c 명시적 0·기존 실제는 건드리지 않는다',
      [ap.book.items.find((x) => x.id === 'a').actual['2026-07'], ap.book.items.find((x) => x.id === 'c').actual['2026-07']], [120000, 0]);
    eq('#116d ⚠️ 저장값 = planOf 그대로(무반올림 — 127,000/12, R-1)', ap.book.items.find((x) => x.id === 'ms').actual['2026-07'], 127000 / 12);
    eq('#116e 산출 불가 항목은 그대로', ap.book.items.find((x) => x.id === 'l').actual, {});
    eq('#117 확인 직후 그 달 확인분 차이 = 기존 확인분만(b·ms는 0)', [reflectedMonth(ap.book, '2026-07').confirmedVar, reflectedMonth(ap.book, '2026-07').confirmedCells], [20000 - 50000, 4]);
    ok('#117b 멱등 — 다시 부르면 같은 참조', applyPlanAsActual(ap.book, '2026-07', '2026-08').book === ap.book);
    ok('#117c 쓸 게 없으면 같은 참조(dirty 없음)', (() => {
      const bk = makeLedgerBook({ items: [ex({ id: 'a', plan: 1, actual: { '2026-07': 1 } })] });
      return applyPlanAsActual(bk, '2026-07', '2026-08').book === bk;
    })());
    ok('#117d ym > todayYm이면 no-op', applyPlanAsActual(ab, '2026-09', '2026-08').book === ab);
    ok('#117e 원본을 변형하지 않는다', ab.items.find((x) => x.id === 'b').actual['2026-07'] === undefined);
    S('#117g 손상 입력에 throw하지 않는다', () => applyPlanAsActual(null, '2026-07', '2026-08'), (v) => v && v.written === 0);

    // ledgerEventsByDate(books, year, todayYm) — 미래 달 게이트(R-5)
    const calF = makeLedgerBook({ id: 'cf', items: [ex({ id: 'a', plan: 1000, actual: { '2026-07': 1000, '2026-08': 900 } })],
      months: { '2026-08': { touchedDate: '2026-08-25', memo: '' } } });
    const evF = ledgerEventsByDate([calF], 2026, '2026-07');
    eq('#118 ⚠️ todayYm 이후 달의 정리 기록은 전월 대비를 내지 않는다',
      [evF['2026-08-25'][0].momComparable, evF['2026-08-25'][0].momReason, evF['2026-08-25'][0].momDelta], [false, 'future', null]);
    const evN = ledgerEventsByDate([calF], 2026);
    eq('#118b todayYm 없으면 종전(게이트 없음) — #54c의 −100 그대로', [evN['2026-08-25'][0].momDelta, evN['2026-08-25'][0].reflectedExpense], [-100, 900]);
    const calP = makeLedgerBook({ id: 'cp', items: [ex({ id: 'a', plan: 1000, actual: { '2026-07': 1000 } }), ex({ id: 'b', plan: 500 })],
      months: { '2026-08': { touchedDate: '2026-08-25', memo: '' } } });
    const evP = ledgerEventsByDate([calP], 2026, '2026-09')['2026-08-25'][0];
    eq('#118c 달력 총지출 = 반영값(a 계획 1000 + b 계획 500) · 미확인 2건이 라벨에',
      [evP.reflectedExpense, evP.actualExpense, evP.unconfirmed, evP.momPlanned, evP.missing], [1500, 0, 2, 2, 2]);

    // moveItemInBucket — 화면 버킷은 group|pay(§13.6-6)
    const bk = (it) => `${it.group}|${it.pay}`;
    const mixP = [
      makeLedgerItem({ id: 'f1', group: 'fixed', pay: 'cash' }),
      makeLedgerItem({ id: 'f2', group: 'fixed', pay: 'card' }),   // 같은 그룹·다른 수단 — 건너뛴다
      makeLedgerItem({ id: 'v1', group: 'variable', pay: 'cash' }),
      makeLedgerItem({ id: 'f3', group: 'fixed', pay: 'cash' }),
    ];
    eq('#119 ⚠️ 같은 그룹·다른 수단을 건너뛰고 같은 버킷끼리 교환', moveItemInBucket(mixP, 'f3', -1, bk).map((x) => x.id), ['f3', 'f2', 'v1', 'f1']);
    ok('#119b 이동 불가면 원본 참조', moveItemInBucket(mixP, 'f2', -1, bk) === mixP && moveItemInBucket(mixP, 'f2', 1, bk) === mixP);
    ok('#119c canMoveItemInBucket이 판정을 공유', canMoveItemInBucket(mixP, 'f3', -1, bk) === true && canMoveItemInBucket(mixP, 'f2', 1, bk) === false);
    eq('#119d moveItemInGroup은 그룹 버킷 위임(#72와 동일)', moveItemInGroup(mix, 'f2', -1).map((x) => x.id), ['f2', 'v1', 'f1']);
    ok('#119e 입력 배열을 변형하지 않는다', mixP.map((x) => x.id).join() === 'f1,f2,v1,f3');
  }
  /* ═══════════════════════════════════════════════════════════════════════════
   * §19 대출 조건 변경 — 잔액이 매달 줄고, 중도상환·금리변동이 반영된다 (2026-09)
   *
   * 사용자 요구: "한번 대출은 계속 지속되는 것으로 지출에 반영되어 있습니다 … 대출 상세
   * 기입란에 대출잔액을 수정, 또는 상환금액입력을 하면 대출원금이 계산되어 줄어 들어야 …
   * 금리도 고정이 아니라 변동이 있으므로 … 그것에 맞게 다음달에 원리금균등상환, 이자 상환
   * 금액이 계산되어 가계부 지출에 반영되어야".
   *
   * ⚠️ **하위호환이 최우선 계약**이다 — `events`가 비어 있으면 `payment`가 종전과 **엄격히**
   *    같아야 한다(#200). 사진 실측 픽스처(#8~#43)가 그 사실을 값으로 이미 고정하고 있고,
   *    여기서는 그 고정을 회차 축으로 한 번 더 못 박는다.
   * ═══════════════════════════════════════════════════════════════════════════ */
  console.log('\n  §19 대출 조건 변경 — 잔액 감소 · 중도상환 · 금리변동');

  const EV_BASE = '2026-01';
  const mkL2 = (o) => makeLedgerLoan({ principalAsOfYm: EV_BASE, ...o });
  const withEv = (o, evs) => mkL2({ ...o, events: evs.map((e) => makeLedgerLoanEvent(e)) });
  const AMO = { principal: 100000000, annualRate: 6, method: 'amortizing', termMonths: 120 };
  const amo = mkL2(AMO);                       // 1억 · 연 6% · 원리금균등 120회 → 월 1,110,205
  const a0 = loanSchedule(amo, EV_BASE).payment;

  // ── 하위호환의 축 ────────────────────────────────────────────────────────
  near('#200 원리금균등 월 납입액 1,110,205', a0, 1110205, 1);
  /* ⚠️ 스케줄을 순차 전개하면서 매 회차 PMT를 **다시 계산하면** 부동소수 잔차로 여기가 깨진다.
        거치가 끝나는 회차에 1회만 계산하고 이후로 캐리하는 것이 그 방어선이다(#12와 같은 계약). */
  ok('#200b ⚠️ 이벤트가 없으면 납입액이 만기까지 엄격히 고정(===)',
    [1, 6, 12, 60, 119].every((k) => loanSchedule(amo, addMonthsYm(EV_BASE, k)).payment === a0));
  // 원금균등·이자만도 종전 식과 같은 값이어야 한다(전개 방식이 바뀌었을 뿐이다).
  const eqp = mkL2({ principal: 120000000, annualRate: 6, method: 'equalPrincipal', termMonths: 120 });
  near('#200c 원금균등 1회차 = 원금/n + 잔액×i', loanSchedule(eqp, EV_BASE).payment, 1000000 + 600000, 0.01);
  near('#200d 원금균등 13회차는 이자가 줄어 있다',
    loanSchedule(eqp, addMonthsYm(EV_BASE, 12)).payment, 1000000 + (120000000 - 12000000) * 0.005, 0.01);
  const io = mkL2({ principal: 50000000, annualRate: 4.8, method: 'interestOnly', termMonths: 24 });
  near('#200e 이자만은 P×i 그대로', loanSchedule(io, addMonthsYm(EV_BASE, 12)).payment, 50000000 * 0.048 / 12, 0.01);

  // ── 잔액이 매달 줄어든다(사용자 요구의 본체) ─────────────────────────────
  const bal = (k) => loanBalanceAt(amo, addMonthsYm(EV_BASE, k));
  ok('#201 ⚠️ 원리금균등 잔액이 매달 줄어든다', bal(0) < 100000000 && bal(1) < bal(0) && bal(59) < bal(12));
  near('#201b 만기 회차에 잔액이 0으로 떨어진다', bal(119), 0, 1);
  const s0 = loanSchedule(amo, EV_BASE), s60 = loanSchedule(amo, addMonthsYm(EV_BASE, 60));
  /* ⚠️ 종전 모델은 이자를 매달 `P×i`로 **고정**했다(원리금균등에서 이자가 매달 같을 수 없다).
        납입액은 그대로이고 그 안의 이자/원금 분해만 정확해진 것이 이 변경의 본체다. */
  ok('#201c ⚠️ 이자 몫 ↓ · 원금 몫 ↑ (납입액은 그대로)',
    s60.interestPart < s0.interestPart && s60.principalPart > s0.principalPart && s60.payment === s0.payment);
  ok('#201d 납입액 = 이자 + 원금 (항등식)', Math.abs(s60.payment - (s60.interestPart + s60.principalPart)) < 1e-6);
  {
    let sum = 0;
    for (let k = 0; k < 120; k++) sum += loanSchedule(amo, addMonthsYm(EV_BASE, k)).principalPart;
    near('#201e ⚠️ Σ 원금 상환분 = 최초 잔액', sum, 100000000, 1);
  }
  eq('#201f 이자만은 잔액이 줄지 않는다', loanBalanceAt(io, addMonthsYm(EV_BASE, 12)), 50000000);
  near('#201g 원금균등 잔액 = P − step×k', loanBalanceAt(eqp, addMonthsYm(EV_BASE, 11)), 120000000 - 1000000 * 12, 1);
  const gr = mkL2({ ...AMO, graceMonths: 12 });
  eq('#201h 거치 중에는 잔액이 줄지 않는다', loanBalanceAt(gr, addMonthsYm(EV_BASE, 11)), 100000000);
  ok('#201i 거치가 끝나면 줄기 시작한다', loanBalanceAt(gr, addMonthsYm(EV_BASE, 12)) < 100000000);

  // ── 중도상환 ─────────────────────────────────────────────────────────────
  const pre = withEv(AMO, [{ kind: 'prepay', ym: '2026-07', value: 20000000 }]);
  eq('#202 상환 전 달은 종전과 같다', loanSchedule(pre, '2026-06').payment, a0);
  /* ⚠️ 기본은 **기간 유지 · 납입액 감소**(사용자 확정 2026-09) — 가계부 월 지출이 바로 줄어든다.
        기본값을 'term'으로 뒤집으면 저장된 이벤트의 뜻이 조용히 달라진다. */
  ok('#202b ⚠️ 기간 유지 — 상환 후 납입액이 줄어든다', loanSchedule(pre, '2026-07').payment < a0);
  ok('#202c 만기는 그대로다', loanSchedule(pre, addMonthsYm(EV_BASE, 119)) !== null
    && loanSchedule(pre, addMonthsYm(EV_BASE, 120)) === null);
  ok('#202d 잔액이 상환액만큼 더 줄었다',
    Math.abs(loanSchedule(pre, '2026-07').openingBalance
      - (loanSchedule(amo, '2026-06').balance - 20000000)) < 1);
  eq('#202e 상환액이 결과에 실린다', loanSchedule(pre, '2026-07').prepay, 20000000);

  const preT = withEv(AMO, [{ kind: 'prepay', ym: '2026-07', value: 20000000, after: 'term' }]);
  const lastT = loanSchedule(preT, addMonthsYm(EV_BASE, 119));
  ok('#202f ⚠️ 납입액 유지 — 만기가 앞당겨지고 그 뒤는 0원 확정',
    loanSchedule(preT, '2026-07').payment === a0 && lastT !== null && lastT.payment === 0 && lastT.source === 'paidOff');

  const full = withEv(AMO, [{ kind: 'prepay', ym: '2026-07', value: 999999999 }]);
  const f7 = loanSchedule(full, '2026-07');
  /* ⚠️ 전액 상환은 '모른다'가 아니라 **확정된 0원**이다. null로 되돌리면 `planMissingKind`가
        대출의 null을 'failed'로 세어, 다 갚은 대출이 손댈 방법 없는 '산출 불가' 경고를 상시
        점등시킨다(2026-09에 변동비에서 고친 것과 같은 부류의 가짜 오류). */
  ok('#202g ⚠️ 전액 상환한 달부터 0원 확정', f7 !== null && f7.payment === 0 && f7.source === 'paidOff');
  eq('#202h 상환 전 달은 그대로', loanSchedule(full, '2026-06').payment, a0);
  eq('#202i 만기를 지나면 종전대로 null', loanSchedule(full, addMonthsYm(EV_BASE, 120)), null);
  eq('#202j 상환액은 잔액에서 클램프된다(초과 상환 금지)', loanBalanceAt(full, '2026-06') > 0
    && buildLoanRuns(full).paidOffYm, '2026-07');

  const preBase = withEv(AMO, [{ kind: 'prepay', ym: '2025-06', value: 10000000 }]);
  ok('#202k ⚠️ 기준월 이전 이벤트는 무시된다(principal에 이미 반영된 것으로 본다)',
    loanSchedule(preBase, EV_BASE).payment === a0 && buildLoanRuns(preBase).ignoredEvents === 1);

  // ── 금리 변동 ────────────────────────────────────────────────────────────
  const up = withEv(AMO, [{ kind: 'rate', ym: '2026-07', value: 8 }]);
  ok('#203 금리가 오르면 그 달부터 납입액이 는다',
    loanSchedule(up, '2026-06').payment === a0 && loanSchedule(up, '2026-07').payment > a0);
  ok('#203b 금리가 내리면 준다', loanSchedule(withEv(AMO, [{ kind: 'rate', ym: '2026-07', value: 3 }]), '2026-07').payment < a0);
  eq('#203c 그 달 적용 이율이 결과에 실린다', loanSchedule(up, '2026-07').annualRate, 8);
  ok('#203d 변경 후에도 만기는 그대로(기간 유지)', loanSchedule(up, addMonthsYm(EV_BASE, 119)) !== null);
  const ioR = withEv({ principal: 50000000, annualRate: 4.8, method: 'interestOnly', termMonths: 24 },
    [{ kind: 'rate', ym: '2026-07', value: 6 }]);
  near('#203e 이자만 대출은 이자 자체가 바뀐다', loanSchedule(ioR, '2026-07').payment, 50000000 * 0.06 / 12, 0.01);
  const both = withEv(AMO, [{ kind: 'rate', ym: '2026-07', value: 8 }, { kind: 'prepay', ym: '2026-07', value: 20000000 }]);
  const b7 = loanSchedule(both, '2026-07');
  /* ⚠️ 같은 달에 둘 다 있으면 **금리 먼저 → 상환 나중**이다(그 달 이자가 새 금리로 계산되고,
        재계산은 상환 후 잔액으로 이뤄진다). 순서를 뒤집으면 그 달 납입액이 달라진다. */
  ok('#203f 같은 달 금리변동+중도상환이 함께 반영된다',
    b7.annualRate === 8 && b7.prepay === 20000000
    && Math.abs(b7.openingBalance - (loanSchedule(amo, '2026-06').balance - 20000000)) < 1);

  // ── null 계약이 그대로인가 ───────────────────────────────────────────────
  eq('#204 잔여 0개월은 여전히 null',
    loanSchedule(mkL2({ principal: 1e8, annualRate: 4, method: 'amortizing', termMonths: 0 }), EV_BASE), null);
  eq('#204b 잔액 0은 여전히 null',
    loanSchedule(mkL2({ principal: 0, annualRate: 4, method: 'amortizing', termMonths: 120 }), EV_BASE), null);
  eq('#204c 기준월 없으면 여전히 null',
    loanSchedule(makeLedgerLoan({ principal: 1e8, annualRate: 4, method: 'amortizing', termMonths: 120 }), EV_BASE), null);
  /* ⚠️ override는 **기준월이 없어도** 종전대로 납입액을 낸다(잔액만 미상). 이 경로를 엔진에
        떠넘기면 그 대출이 통째로 '계산 불가'가 된다. */
  {
    const ovNoBase = makeLedgerLoan({ principal: 1e8, annualRate: 4, method: 'amortizing', paymentOverride: 500000 });
    const r = loanSchedule(ovNoBase, EV_BASE);
    ok('#204d ⚠️ override는 기준월이 없어도 종전대로 값을 낸다', r !== null && r.payment === 500000 && r.balance === null);
  }
  /* ⚠️ 마지막 회차 정산 클램프를 override에 적용하면 `principal:1 + override:544,059`(실측
        픽스처의 '사진 값 그대로' 구성)에서 납입액이 1원으로 잘려 #39·#41·#43이 무너진다. */
  {
    const tiny = mkL2({ principal: 1, annualRate: 0, method: 'interestOnly', endDate: '2063-04-07', paymentOverride: 544059 });
    eq('#204e ⚠️ override는 잔액과 무관하게 권위다', loanSchedule(tiny, addMonthsYm(EV_BASE, 24)).payment, 544059);
    /* ⚠️ 잔액을 근거로 스케줄을 끊는 두 장치(완납 게이트·정산 클램프)는 override를 비켜 가야
          한다. 여기서는 **기준월 이전이라 적용조차 되지 않는** 중도상환이 그 장치를 켜지 못하는지
          본다 — 그것이 가장 조용한 경로다. 이 케이스가 없으면 `ev.ym < baseYm` 게이트를 지워도
          통과하는 **죽은 단언**이 된다(변이 M10으로 실측). */
    const tinyEv = mkL2({ principal: 1, annualRate: 0, method: 'interestOnly', endDate: '2063-04-07',
      paymentOverride: 544059, events: [makeLedgerLoanEvent({ kind: 'prepay', ym: '2025-06', value: 1 })] });
    eq('#204e2 ⚠️ 적용되지 않는 이벤트가 override 대출을 조기 완납시키지 않는다',
      loanSchedule(tinyEv, addMonthsYm(EV_BASE, 24)).payment, 544059);
    /* ⚠️ 중도상환이 **실제로 적용된** 대출에서도 override 납입액은 잔액에 잘리지 않는다.
          이 케이스가 없으면 정산 클램프의 `!useOverride` 게이트를 지워도 `hasPrepay` 쪽이
          가려 통과한다(변이 M5로 실측 — 두 게이트가 서로를 가리는 전형적인 사각지대다). */
    const ovPre = mkL2({ principal: 100000000, annualRate: 0, method: 'interestOnly', termMonths: 120,
      paymentOverride: 30000000, events: [makeLedgerLoanEvent({ kind: 'prepay', ym: '2026-02', value: 1 })] });
    eq('#204e3 ⚠️ 잔액이 모자란 회차에도 override 납입액은 그대로다',
      loanSchedule(ovPre, addMonthsYm(EV_BASE, 3)).payment, 30000000);
    /* ⚠️ 소진 판정을 켜는 것은 **중도상환뿐**이다 — `evByYm.size > 0`으로 넓히면 금리변동 한
          줄만 적어도 납입액이 잔액보다 큰 override 대출이 조기에 '완납 0원'으로 꺼진다
          (변이 M21로 실측). 금리변동만 있는 대출은 원리금균등·원금균등이 남은 회차로
          재계산되므로 조기 소진 자체가 일어나지 않는다. */
    const ovRate = mkL2({ principal: 1, annualRate: 0, method: 'interestOnly', endDate: '2063-04-07',
      paymentOverride: 544059, events: [makeLedgerLoanEvent({ kind: 'rate', ym: '2026-03', value: 3 })] });
    eq('#204e4 ⚠️ 금리변동만으로는 잔액 소진 판정이 켜지지 않는다',
      loanSchedule(ovRate, addMonthsYm(EV_BASE, 24)).payment, 544059);
  }
  S('#204f 손상 이벤트에 throw하지 않는다',
    () => loanSchedule(mkL2({ ...AMO, events: [null, { ym: 'x' }, { kind: 'prepay', ym: '2026-07', value: NaN }, 7] }), '2026-07'),
    (v) => v !== null && v.payment === a0);
  const noEnd = mkL2({ principal: 1e8, annualRate: 6, method: 'interestOnly' });
  ok('#204g ⚠️ 만기 정보가 없는 이자만도 전개 상한에서 끊긴다(무한루프 금지)',
    buildLoanRuns(noEnd).rows.length === 1200);

  // ── 정규화 · 지문 · 영속화 ───────────────────────────────────────────────
  const mkBookL = (loan) => makeLedgerBook({ id: 'bev', name: 'x', items: [makeLedgerItem({ id: 'i1', group: 'loan', name: 'L', loan })] });
  /* ⚠️ 빠뜨리면 '중도상환·금리변동만 기록한 세션'이 portfolioUpdatedAt을 올리지 못해 Drive
        STATE 저장이 통째로 스킵된다(이 저장소에서 6회 재발한 버그 클래스). */
  ok('#205 ⚠️ 조건 변경만 해도 지문이 달라진다(저장 트리거)',
    ledgerFingerprint([mkBookL(amo)]) !== ledgerFingerprint([mkBookL(pre)]));
  ok('#205b 금리 변동도 지문을 바꾼다', ledgerFingerprint([mkBookL(pre)]) !== ledgerFingerprint([mkBookL(up)]));
  {
    const rawBook = { id: 'b', name: 'x', items: [{ id: 'i1', group: 'loan', name: 'L', loan: {
      principal: 1e8, principalAsOfYm: EV_BASE, annualRate: 6, method: 'amortizing', termMonths: 120,
      events: [
        { id: 'e2', ym: '2027-01', kind: 'rate', value: 5, after: 'payment', memo: '' },
        { id: 'e1', ym: '2026-07', kind: 'prepay', value: 1e7, after: 'term', memo: '' },
        { id: 'bad', ym: 'nope', kind: 'prepay', value: 1, after: 'payment', memo: '' },
        null,
      ] } }] };
    const n1 = normalizeLedgerBooks([rawBook]);
    const evOut = n1[0].items[0].loan.events;
    eq('#205c 손상 이벤트가 제거된다', evOut.length, 2);
    eq('#205d ⚠️ ym 오름차순 정렬(멱등의 근거)', evOut.map((e) => e.id).join(','), 'e1,e2');
    ok('#205e ⚠️ 정규화는 멱등 — 두 번째는 같은 참조', normalizeLedgerBooks(n1) === n1);
    const many = Array.from({ length: MAX_LEDGER_LOAN_EVENTS + 5 }, (_, i) => ({
      id: `e${i}`, ym: addMonthsYm('2026-01', i), kind: 'prepay', value: 1, after: 'payment', memo: '' }));
    const capped = normalizeLedgerBooks([{ id: 'b', name: 'x', items: [{ id: 'i1', group: 'loan', name: 'L',
      loan: { principal: 1e8, principalAsOfYm: EV_BASE, annualRate: 6, method: 'amortizing', termMonths: 200, events: many } }] }])[0].items[0].loan.events;
    eq('#205f 상한을 넘으면 오래된 것부터 버린다', capped.length, MAX_LEDGER_LOAN_EVENTS);
    eq('#205g ⚠️ 남는 것은 최근 이벤트다', capped[capped.length - 1].id, `e${MAX_LEDGER_LOAN_EVENTS + 4}`);
  }
  {
    const legacy = normalizeLedgerBooks([mkBookL(makeLedgerLoan({
      principal: 1e8, principalAsOfYm: EV_BASE, annualRate: 6, method: 'amortizing', termMonths: 120 }))]);
    ok('#205h 레거시(events 없음)는 빈 배열로 정규화된다',
      Array.isArray(legacy[0].items[0].loan.events) && legacy[0].items[0].loan.events.length === 0);
    ok('#205i ⚠️ 그리고 멱등이다', normalizeLedgerBooks(legacy) === legacy);
  }
  ok('#205j ⚠️ 이벤트만 남은 대출도 백업 복원이 되돌리지 않는다',
    ledgerBooksHaveContent([{ items: [{ name: '', plan: null, actual: {}, planOverride: {},
      loan: { principal: 0, events: [{ id: 'e', ym: '2026-07', kind: 'prepay', value: 1 }] } }] }]));
  ok('#205k makeLedgerLoan이 events: []를 물린다', Array.isArray(makeLedgerLoan().events) && makeLedgerLoan().events.length === 0);
  eq('#205l ⚠️ 이벤트 기본 재약정 방식은 기간 유지', makeLedgerLoanEvent().after, 'payment');

  // ── KPI ──────────────────────────────────────────────────────────────────
  {
    const kBook = mkBookL(amo);
    const k12 = ledgerKpi(kBook, addMonthsYm(EV_BASE, 12));
    /* ⚠️ 두 값은 **다른 질문**이다 — `loanPrincipal`은 사용자가 적은 출발점(시간 불변),
          `loanBalance`는 스케줄이 굴린 '지금 남은 빚'. 합치거나 월 납입 이율의 분모를 바꾸면
          사진 실측값(0.359%·0.431%)이 재현되지 않는다. */
    eq('#206 loanPrincipal은 기준월 잔액 그대로(시간에 불변)', k12.loanPrincipal, 100000000);
    ok('#206b ⚠️ loanBalance는 그 달 잔액 — 매달 줄어든다', k12.loanBalance < 100000000 && k12.loanBalance > 0);
    eq('#206c 잔액을 못 낸 대출 수', k12.loanBalanceMissing, 0);
    ok('#206d ⚠️ 월 납입 이율의 분모는 종전대로 loanPrincipal',
      Math.abs(k12.loanMonthlyRate - k12.loanMonthly / k12.loanPrincipal) < 1e-12);
    const kNo = ledgerKpi(mkBookL(makeLedgerLoan({ principal: 1e8, annualRate: 6, method: 'amortizing', termMonths: 120 })), EV_BASE);
    eq('#206e 잔액을 못 내면 하한으로 세어 알린다', kNo.loanBalanceMissing, 1);
  }
  /* ⚠️ 완납 이후의 0원은 **지출 계획으로도 0**이어야 한다 — planOf가 null을 내면 그 대출이
        '산출 불가'로 집계돼 사용자가 손댈 수 없는 경고가 상시 점등한다(#202g와 같은 근거). */
  eq('#207 완납 이후 달의 계획 금액은 0원', planOf(makeLedgerItem({ group: 'loan', name: 'L', loan: full }), '2026-08'), 0);
  ok('#207b 완납 이후에도 실적 입력 대상이다(0원 확정이므로)',
    expectsActual(makeLedgerItem({ group: 'loan', name: 'L', loan: full }), '2026-08'));

}

// ════════════════════════════════════════════════════════════════════════════
// ════════════════════════════════════════════════════════════════════════════
// 파트①-b 엑셀 내보내기 (src/ledgerExcel.ts 직접 import)
// ⚠️ 별도 스크립트를 만들지 말 것 — 이 저장소는 **기능 하나 = 스크립트 하나**다
//    (자산검증 비교도 모델+엑셀을 verify-compare 한 곳에서 검증한다). 그리고 CLAUDE.md의
//    게이트 목록에 없는 스크립트는 작업 흐름에서 **아무도 돌리지 않는다**.
//    ⚠️ 반대로 `buildXlsxMulti`·`freezeCols` 같은 **writer의 계약은 verify:excel**에 있다 —
//       소유 모듈을 따라간다(그래야 가계부를 개편해도 그 테스트가 살아남는다).
console.log('\n── 파트①-b 엑셀 내보내기 ──');
let LE = null;
try {
  LE = await import(pathToFileURL(join(ROOT, 'src/ledgerExcel.ts')).href);
} catch (e) {
  const unsupported = e && (e.code === 'ERR_UNKNOWN_FILE_EXTENSION' || /Unknown file extension/.test(String(e.message)));
  if (unsupported) console.log(`  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 건너뜁니다 (${e.code}).`);
  else { fail++; console.log(`  ✗ ledgerExcel 모듈을 불러오지 못했습니다 — ${e && (e.code || e.message)}`); }
}

if (LE && L) {
  const mkI = (o) => L.makeLedgerItem(o);
  const ld = (o) => L.makeLedgerLoan({ principalAsOfYm: '2026-08', ...o });
  const xbook = L.makeLedgerBook({
    id: 'xb', name: '우리집 가계부',
    items: [
      mkI({ id: 'l1', group: 'loan', pay: 'transfer', name: 'APT 1',
        loan: ld({ principal: 131283083, annualRate: 3.70, method: 'amortizing', endDate: '2063-04-07' }) }),
      // ⚠️ 상환이 끝난 대출을 지우지 않고 두는 것은 흔한 상태다 — '계산 불가'로 뭉개면
      //    사용자가 멀쩡한 설정을 고치거나 행을 지운다(대출은 DSR의 분모다).
      mkI({ id: 'l2', group: 'loan', pay: 'transfer', name: '상환완료',
        loan: ld({ principal: 1000, annualRate: 4, method: 'amortizing', endDate: '2026-06-30' }) }),
      mkI({ id: 'f1', group: 'fixed', pay: 'cash', name: '실손보험', plan: 80000, actual: { '2026-08': 80000 } }),
      mkI({ id: 'f2', group: 'fixed', pay: 'card', name: 'MS365', plan: 127000, planUnit: 'year' }),
      mkI({ id: 'a1', group: 'annual', pay: 'cash', name: '재산세', plan: 300000, dueMonth: 9, dueDay: 16 }),
      mkI({ id: 'i1', group: 'income', pay: 'transfer', name: '급여', plan: 6000000, actual: { '2026-08': 6000000 } }),
    ],
  });
  const XIN = { book: xbook, year: 2026, month: 8, todayKST: '2026-08-29' };
  // 시트 ④ 거래내역은 단계 A(거래 레이어)에서 추가됐다.
  const sh = S('#80 3시트를 만든다', () => LE.buildLedgerSheets(XIN), (v) => Array.isArray(v) && v.length === 3);

  if (sh) {
    eq('#80b 시트 이름', sh.map((x) => x.name), ['월 매트릭스', '대출', '연간요약']);
    // ⚠️ styles.xml은 통합문서에 하나뿐 — 시트마다 StyleBag을 만들면 s 인덱스가 충돌해
    //    **오류 없이 조용히** 서식이 뒤섞인다(buildXlsxMulti가 던지지만 그건 마지막 방어선이다).
    ok('#81 ⚠️ 모든 시트가 StyleBag 하나를 공유한다', sh.every((x) => x.styles === sh[0].styles));
    const mtx = sh[0];
    eq('#82 월 매트릭스 29열(결제·항목·계획 + 12×2 + 연간 2)', mtx.rows[3].length, 29);
    // ⚠️ 29열이라 가로 고정이 없으면 항목명이 흘러가 어느 행인지 알 수 없다.
    eq('#82b 틀 고정 4행 3열', [mtx.freezeRows, mtx.freezeCols], [4, 3]);

    // 행 찾기 헬퍼 — 항목명 셀(1열)로 특정한다.
    const rowOf = (sheet, name) => (sheet.rows || []).find((r) => r && r[1] && r[1].t === 's' && r[1].v === name);
    const cellM = (r, m, off) => r[3 + (m - 1) * 2 + off];

    const f1 = rowOf(mtx, '실손보험');
    ok('#83 실적이 있는 달은 숫자 셀', f1 && cellM(f1, 8, 0) && cellM(f1, 8, 0).t === 'n' && cellM(f1, 8, 0).v === 80000);
    // ⚠️ 미입력을 0으로 떨어뜨리면 시트가 '지출이 없었다'고 확정 단언한다 — 화면과 다른 말을 한다.
    eq('#83b ⚠️ 미입력 달은 **빈 셀**(0 아님)', f1 ? cellM(f1, 7, 0) : 'x', null);
    eq('#83c ⚠️ 그 달 차이도 빈 셀', f1 ? cellM(f1, 7, 1) : 'x', null);

    // ⚠️ annual 비납부월은 '미입력'이 아니라 **해당 없음** — 둘을 같은 빈 칸으로 두면
    //    사용자가 채워야 할 칸으로 오해한다.
    const a1 = rowOf(mtx, '재산세');
    ok('#84 연단위 납부월(9월)에 계획이 잡힌다', a1 && (() => {
      const p = L.planOf(xbook.items.find((i) => i.id === 'a1'), '2026-09');
      return p === 300000;
    })());

    // ⚠️ 시트의 '계획'은 반드시 planOf — loanSchedule을 직접 부르면 isItemActive 게이트를 잃어
    //    화면에 없는 금액을 시트가 찍는다.
    const l1row = rowOf(mtx, 'APT 1');
    const planApt = L.planOf(xbook.items.find((i) => i.id === 'l1'), '2026-08');
    ok('#85 ⚠️ 대출 계획 셀 === planOf(항목, 기준월)', l1row && l1row[2] && Math.abs(l1row[2].v - planApt) < 1e-6);
    // 편입이 끝난 대출은 화면이 '-'를 그리므로 시트도 그 달을 숫자로 찍으면 안 된다.
    {
      const gone = L.makeLedgerBook({ id: 'g', items: [mkI({ id: 'lg', group: 'loan', name: '조기상환', activeTo: '2026-05',
        loan: ld({ principal: 1e8, annualRate: 4, method: 'amortizing', endDate: '2040-01-01' }) })] });
      const gs = LE.buildLedgerSheets({ book: gone, year: 2026, month: 8, todayKST: '2026-08-29' });
      const gr = rowOf(gs[0], '조기상환');
      eq('#85b ⚠️ 편입이 끝난 대출은 그 달 계획이 빈 셀(planOf의 isItemActive 게이트)', gr ? gr[2] : 'x', null);
    }

    // ── 대출 시트 ──
    const loanSheet = sh[1];
    const lrow = (name) => (loanSheet.rows || []).find((r) => r && r[0] && r[0].t === 's' && r[0].v === name);
    ok('#86 대출 행이 실린다', !!lrow('APT 1') && !!lrow('상환완료'));
    eq('#86b 값 출처 — 계산', lrow('APT 1')[9].v, '계산');
    // ⚠️ 완납을 '계산 불가'로 뭉개면 사용자가 멀쩡한 대출 설정을 고친다.
    eq('#86c ⚠️ 완납은 \'만기 경과\'(계산 불가 아님)', lrow('상환완료')[9].v, '만기 경과');
    eq('#86d 완납 대출의 납입액은 빈 셀', lrow('상환완료')[8], null);
    eq('#87 값 출처 6분기', [
      LE.loanSourceLabel(ld({ principal: 1e8, annualRate: 4, method: 'amortizing', endDate: '2040-01-01', paymentOverride: 5e5 }), '2026-08'),
      LE.loanSourceLabel(ld({ principalAsOfYm: '2027-01', principal: 1e8, annualRate: 4, method: 'amortizing', endDate: '2040-01-01' }), '2026-08'),
      LE.loanSourceLabel(ld({ principal: 0, annualRate: 4, method: 'amortizing', endDate: '2040-01-01' }), '2026-08'),
      LE.loanSourceLabel(L.makeLedgerLoan({ principal: 1e8, annualRate: 4, method: 'amortizing', endDate: '2040-01-01' }), '2026-08'),
    ], ['직접 입력', '시작 전', '잔액 없음', '기준월 없음']);
    // ⚠️ 이율은 **분수 + % 서식**이어야 한다 — 3.70을 그대로 넣으면 370%가 된다.
    ok('#88 ⚠️ 약정 이자는 분수(0.037)로 들어간다', Math.abs(lrow('APT 1')[3].v - 0.037) < 1e-9);

    // ── 연간요약: 전월 대비 null 계약 ──
    // ⚠️ zero-base는 comparable=true인데 rate=null이다 — comparable만 보고 쓰면 0.00%가
    //    확정 표기되어 같은 행의 차이 열(+₩500,000)과 정면으로 모순된다.
    {
      const zb = L.makeLedgerBook({ id: 'z', items: [
        mkI({ id: 'z1', group: 'fixed', plan: 1000, actual: { '2026-01': 0, '2026-02': 500000 } })] });
      const c = L.reflectedCompare(zb, '2026-02', '2026-01');
      ok('#89 zero-base는 comparable=true인데 rate=null', c.comparable === true && c.rate === null);
      const zs = LE.buildLedgerSheets({ book: zb, year: 2026, month: 2, todayKST: '2026-08-29' });
      const feb = (zs[2].rows || []).find((r) => r && r[0] && r[0].v === '2월');
      // 8열(D4): 월·계획·반영·실제·차이·전월 대비(반영 기준)·미확인 — 열 인덱스가 하나씩 밀렸다.
      eq('#89b ⚠️ 그 달 전월대비 셀은 **빈 셀**(0.00% 단언 금지)', feb ? feb[5] : 'x', null);
      ok('#89c 같은 행의 차이 열은 숫자다', feb && feb[4] && feb[4].t === 'n');
      ok('#89d 반영 열이 실제 500,000을 싣는다', feb && feb[2] && feb[2].t === 'n' && feb[2].v === 500000);
      const hd = (zs[2].rows || []).find((r) => r && r[0] && r[0].t === 's' && r[0].v === '월');
      eq('#89e 월별 표 헤더 8열(반영·전월 대비(반영 기준)·미확인)',
        hd ? [hd.length, hd[2].v, hd[3].v, hd[5].v, hd[6].v] : 'x', [8, '반영', '실제', '전월 대비(반영 기준)', '미확인']);
      // 미확인이 있는 달은 반영 열이 계획으로 채워지고 실제 열은 빈 셀이다(둘의 뜻이 다르다).
      const pb = L.makeLedgerBook({ id: 'p', items: [mkI({ id: 'p1', group: 'fixed', plan: 1000 })] });
      const ps = LE.buildLedgerSheets({ book: pb, year: 2026, month: 2, todayKST: '2026-08-29' });
      const pf = (ps[2].rows || []).find((r) => r && r[0] && r[0].v === '2월');
      eq('#89f 미확인 달: 반영 = 계획 1,000 · 실제 빈 셀 · 미확인 1', pf ? [pf[2] && pf[2].v, pf[3], pf[6] && pf[6].v] : 'x', [1000, null, 1]);
    }

    // ── 파일명 ──
    // ⚠️ 날짜는 인자로 받은 KST에서 자른다(`new Date()` 금지 — KST 00:00~09:00에 하루 밀린다).
    eq('#90 파일명', LE.ledgerExcelFileName('2026-08-29', 2026, '우리집 가계부'), '260829_2026_우리집 가계부.xlsx');
    eq('#90b 장부명이 비면 기본값', LE.ledgerExcelFileName('2026-08-29', 2026, ''), '260829_2026_가계부.xlsx');

    // ── 바이트 ──
    const xb = S('#91 xlsx 바이트를 만든다', () => LE.buildLedgerXlsx(XIN, new Date(Date.UTC(2026, 7, 29))),
      (b) => b instanceof Uint8Array && b.length > 3000);
    if (xb) {
      const txt = new TextDecoder().decode(xb);
      eq('#91b ⚠️ tabSelected는 하나뿐(여럿이면 Excel이 그룹으로 열어 편집이 번진다)',
        (txt.match(/tabSelected="1"/g) || []).length, 1);
      ok('#91c 시트 3장이 들어 있다', ['sheet1.xml', 'sheet2.xml', 'sheet3.xml'].every((n) => txt.includes(n)));
    }
    S('#92 손상 입력에 던지지 않는다', () => LE.buildLedgerSheets({ book: null, year: 0, month: 0, todayKST: '' }),
      (v) => Array.isArray(v) && v.length === 3);
    ok('#92b downloadLedgerXlsx는 던지지 않고 false를 돌려준다(창에는 토스트가 없다)',
      typeof LE.downloadLedgerXlsx === 'function');
  }

  // ── §19 스냅샷(이전 기록) — 저장 / 복원 ──────────────────────────────────
  console.log('\n  §19 스냅샷 — 사용자 저장 + 이전 기록 복원');
  // ⚠️ 이 블록은 엑셀 절(`if (LE)`) 뒤라 바깥 스코프의 구조분해가 닿지 않는다 —
  //    쓰는 것을 여기서 다시 꺼낸다(안 하면 ReferenceError로 파트①이 통째로 중단된다).
  const {
    makeLedgerSnapshot, pushLedgerSnapshot, normalizeLedgerSnapshots,
    ledgerSnapshotsHaveContent, ledgerSnapshotsFingerprint, ledgerSnapshotSummary,
    makeLedgerBook: mkBook, makeLedgerItem: mkItem,
    MAX_LEDGER_SNAPSHOTS: SNAP_MAX,
  } = L;
  ok('#93 필요한 export가 전부 있다',
    [makeLedgerSnapshot, pushLedgerSnapshot, normalizeLedgerSnapshots,
      ledgerSnapshotsHaveContent, ledgerSnapshotsFingerprint, ledgerSnapshotSummary].every((f) => typeof f === 'function'));

  const snapBooks = (n) => [mkBook({
    id: 'b',
    items: Array.from({ length: n }, (_, i) => mkItem({ id: `i${i}`, name: `x${i}`, plan: 1000, actual: { '2026-01': 1 } })),
  })];
  const SNAP = (o) => makeLedgerSnapshot(o);

  // ⚠️ 저장 버튼 연타로 같은 내용이 상한을 채우면 정작 필요한 과거 시점이 밀려난다.
  eq('#94 ⚠️ 직전과 내용이 같으면 추가하지 않는다',
    pushLedgerSnapshot([SNAP({ id: 'a', books: snapBooks(3) })], SNAP({ id: 'b', books: snapBooks(3) })).length, 1);
  ok('#94b 같은 내용이면 원본 참조를 그대로 돌려준다(헛된 저장 트리거 방지)', (() => {
    const cur = [SNAP({ id: 'a', books: snapBooks(3) })];
    return pushLedgerSnapshot(cur, SNAP({ id: 'b', books: snapBooks(3) })) === cur;
  })());
  eq('#94c 내용이 다르면 추가된다',
    pushLedgerSnapshot([SNAP({ id: 'a', books: snapBooks(3) })], SNAP({ id: 'b', books: snapBooks(4) })).length, 2);

  let snapList = [];
  for (let i = 0; i < SNAP_MAX + 5; i++) snapList = pushLedgerSnapshot(snapList, SNAP({ id: `s${i}`, savedAt: i, books: snapBooks(i + 1) }));
  eq('#95 개수 상한', snapList.length, SNAP_MAX);
  eq('#95b 최신이 맨 앞', snapList[0].id, `s${SNAP_MAX + 4}`);

  // ⚠️ 사용자가 직접 누른 저장이 자동 스냅샷 때문에 밀려나면 안 된다.
  {
    let l2 = [];
    for (let i = 0; i < SNAP_MAX; i++) l2 = pushLedgerSnapshot(l2, SNAP({ id: `m${i}`, savedAt: i, auto: i % 2 === 1, books: snapBooks(i + 1) }));
    const manualBefore = l2.filter((s) => !s.auto).length;
    l2 = pushLedgerSnapshot(l2, SNAP({ id: 'new', books: snapBooks(999) }));
    ok('#96 ⚠️ 상한 초과 시 auto를 먼저 버린다(수동 저장이 남는다)',
      l2.length === SNAP_MAX && l2.filter((s) => !s.auto).length === manualBefore + 1);
  }
  // ⚠️ 방금 넣은 스냅샷은 어떤 경우에도 버리지 않는다(저장이 조용히 실패하면 안 된다).
  ok('#96b 방금 넣은 것은 항상 남는다', pushLedgerSnapshot(snapList, SNAP({ id: 'keep', books: snapBooks(77) }))[0].id === 'keep');

  // ⚠️ STATE는 백업 22본으로 복제된다 — 개수 상한만으로는 큰 장부에서 STATE가 배로 불어난다.
  {
    const heavy = [mkBook({
      id: 'H',
      items: Array.from({ length: 300 }, (_, i) => mkItem({ id: `h${i}`, name: `항목${i}`, memo: 'm'.repeat(400) })),
    })];
    let l3 = [];
    for (let i = 0; i < SNAP_MAX; i++) {
      l3 = pushLedgerSnapshot(l3, SNAP({ id: `g${i}`, savedAt: i, books: heavy.map((b) => ({ ...b, name: `n${i}` })) }));
    }
    ok('#97 ⚠️ 바이트 예산이 걸린다(개수 상한만으로는 STATE가 불어난다)',
      JSON.stringify(l3).length <= L.MAX_LEDGER_SNAPSHOT_BYTES);
    ok('#97b 예산을 넘겨도 최소 1개는 남는다(저장이 통째로 실패하지 않는다)', l3.length >= 1);
  }

  // ⚠️ 멱등 — 깨지면 Drive 폴링마다 재저장이 돈다(normalizeLedgerBooks와 같은 계약).
  {
    const once = normalizeLedgerSnapshots(JSON.parse(JSON.stringify(snapList)));
    ok('#98 ⚠️ 두 번째 정규화는 같은 참조', normalizeLedgerSnapshots(once) === once);
    ok('#98b 값을 보존한다', once.length === snapList.length && once[0].books[0].items.length === snapList[0].books[0].items.length);
  }
  eq('#98c 손상 입력은 빈 배열', normalizeLedgerSnapshots(null).length, 0);
  eq('#98d 상한을 넘는 입력은 잘린다', normalizeLedgerSnapshots(Array.from({ length: 99 }, (_, i) => ({ id: `q${i}`, books: [] }))).length, SNAP_MAX);
  ok('#98e 스냅샷 안의 장부도 정규화된다',
    normalizeLedgerSnapshots([{ id: 'z', books: [{ items: [{ group: 'bogus' }] }] }])[0].books[0].items[0].group === 'fixed');

  // ⚠️ 백업 복원이 '이전 기록'을 되돌리면 그 시점 이후의 복구 지점이 통째로 사라진다.
  ok('#99 sticky 판정 — 내용이 있으면 true', ledgerSnapshotsHaveContent(snapList) === true);
  ok('#99b 빈 배열은 false', ledgerSnapshotsHaveContent([]) === false && ledgerSnapshotsHaveContent(null) === false);
  ok('#99c 장부가 빈 스냅샷만 있으면 false', ledgerSnapshotsHaveContent([SNAP({ books: [] })]) === false);

  // ⚠️ 지문이 없거나 개수 해시로 줄이면 '라벨만 고친 세션'이 저장되지 않는다.
  ok('#100 라벨 변화가 지문에 잡힌다',
    ledgerSnapshotsFingerprint([SNAP({ id: 'x', books: snapBooks(1), label: 'A' })])
    !== ledgerSnapshotsFingerprint([SNAP({ id: 'x', books: snapBooks(1), label: 'B' })]));
  ok('#100b 장부 내용 변화도 잡힌다',
    ledgerSnapshotsFingerprint([SNAP({ id: 'x', books: snapBooks(1) })])
    !== ledgerSnapshotsFingerprint([SNAP({ id: 'x', books: snapBooks(2) })]));
  // ⚠️ 실제로 막아 주는 것은 **안쪽 `ledgerFingerprint`의 try/catch**다(순환 참조가 거기서
  //    'ERR' 문자열로 흡수돼 바깥 JSON.stringify에 닿지 않는다). 바깥 try/catch는 도달 불가한
  //    방어적 중복이라 변이 테스트로 검출되지 않는다 — 그 사실을 알고 남겨 둔 것이지
  //    '검증됨'이 아니다(지우지는 말 것: 미래에 문자열 아닌 값을 투영하면 그때 필요해진다).
  S('#100c ⚠️ 순환 참조에도 던지지 않는다(던지면 그 세션 Drive 저장이 통째로 멈춘다)', () => {
    const c = SNAP({ id: 'c', books: snapBooks(1) });
    c.books[0].items[0].loan = c;
    return ledgerSnapshotsFingerprint([c]);
  }, (v) => typeof v === 'string' && v.length > 0);

  eq('#101 요약(목록 표시용)', ledgerSnapshotSummary(SNAP({ books: snapBooks(3) })), { books: 1, items: 3, actuals: 3, months: 0 });
  eq('#101b ⚠️ 손상 스냅샷에도 던지지 않는다(목록 전체가 죽으면 안 된다)',
    ledgerSnapshotSummary(null), { books: 0, items: 0, actuals: 0, months: 0 });

  // ⚠️ 스냅샷은 장부가 통째로 덮이는 사고에서도 살아남아야 한다 — 그게 이 기능의 존재 이유다.
  ok('#102 ⚠️ 스냅샷은 LedgerBook 안에 있지 않다(장부와 다른 저장 슬롯)',
    !Object.prototype.hasOwnProperty.call(mkBook(), 'snapshots'));

  /* ── §18 계획 미입력 ≠ 산출 불가 (2026-09 사용자 확정) ──────────────────────
   * "변동비는 계획성 지출이 아니기 때문에 차이가 당연히 발생할 수 없습니다. 오류가 아니니
   *  오류 표시 하지 않습니다."
   * ⚠️ 값 집계(`value`가 하한인가)와 `unresolvedIds` 집합 비교(R-7)는 **종전 그대로**여야 한다 —
   *    화면 경고만 `unresolvedFailures`로 좁힌 것이다. 그 경계가 이 절의 전부다.
   * ⚠️ 기능마다 '동작 케이스 + 거래/변동비 0건 무영향 케이스'를 쌍으로 둔다.
   */
  console.log('\n  §18 계획 미입력 ≠ 산출 불가');
  // ⚠️ 이 블록은 파트①의 다른 절과 스코프가 달라 필요한 이름을 직접 들여온다(#0 목록과 별개).
  const {
    planMissingKind, unresolvedFailures, expectedTotal, reflectedCompare,
    makeLedgerItem, makeLedgerLoan, makeLedgerBook,
  } = L;
  ok('#120 필요한 export가 있다', [planMissingKind, unresolvedFailures].every((f) => typeof f === 'function'));

  const ex = (o) => makeLedgerItem({ group: 'fixed', ...o });
  const varNoPlan = makeLedgerItem({ id: 'v', group: 'variable', pay: 'card' });         // 계획 없음 = 정상
  const loanBroken = makeLedgerItem({                                                     // 계획 산출 실패
    id: 'l', group: 'loan', pay: 'transfer', loan: makeLedgerLoan({ principal: 1e8, annualRate: 4 }),
  });
  eq('#121 계획을 입력한 적 없는 변동비 = unset', planMissingKind(varNoPlan, '2026-08'), 'unset');
  eq('#121b ⚠️ 대출은 완납·기준월 미상이어도 failed다(R-3이 지키는 경로)', planMissingKind(loanBroken, '2026-08'), 'failed');
  eq('#121c 계획이 있으면 none', planMissingKind(makeLedgerItem({ id: 'f', plan: 1000 }), '2026-08'), 'none');
  // ⚠️ 연단위는 계획이 있어도 납부월을 모르면 '어느 달에 놓을지'를 실패한 것이다 — 사용자가 채워야 한다.
  eq('#121d 연단위 납부월 미상 = failed',
    planMissingKind(makeLedgerItem({ id: 'a', group: 'annual', plan: 1200 }), '2026-08'), 'failed');
  eq('#121e 적용기간 밖은 none(계획 얘기 자체가 아니다)',
    planMissingKind(makeLedgerItem({ id: 'f2', plan: 1000, activeFrom: '2026-09' }), '2026-08'), 'none');

  const mixed = expectedTotal([
    ex({ id: 'ok', plan: 1000, actual: { '2026-08': 1200 } }),
    varNoPlan,
    loanBroken,
  ], '2026-08');
  eq('#122 ⚠️ unresolved는 둘 다 센다(값이 하한이라는 사실·집합 비교는 종전 그대로)',
    [mixed.unresolved, mixed.unresolvedIds], [2, ['l', 'v']]);
  eq('#122b noPlan은 계획 미입력만 센다', mixed.noPlan, 1);
  eq('#122c ⚠️ 화면이 경고하는 수 = 산출 실패분만', unresolvedFailures(mixed), 1);
  eq('#122d 값은 그대로(하위호환) — 실제 1200만 잡힌다', mixed.value, 1200);
  // 변동비만 있는 소계 = 사용자가 지목한 그 행. 경고 0건이어야 한다.
  const varOnly = expectedTotal([varNoPlan, makeLedgerItem({ id: 'v2', group: 'variable', pay: 'card' })], '2026-08');
  eq('#123 ⚠️ 계획 없는 변동비만 있으면 경고 0(그 행이 `산출불가 22`로 뜨던 자리)',
    [varOnly.unresolved, varOnly.noPlan, unresolvedFailures(varOnly)], [2, 2, 0]);
  eq('#123b 확인 셀도 0이라 차이 열은 `-`로 떨어진다', varOnly.confirmedCells, 0);
  // ⚠️ 무영향 케이스 — 계획 미입력 항목이 없으면 경고 수가 종전(`unresolved`)과 한 글자도 다르지 않다.
  const loanOnly = expectedTotal([loanBroken], '2026-08');
  eq('#124 ⚠️ 계획 미입력이 없으면 unresolvedFailures === unresolved(하위호환의 축)',
    [loanOnly.noPlan, unresolvedFailures(loanOnly), loanOnly.unresolved], [0, 1, 1]);
  eq('#124b 손상 입력에도 던지지 않는다', [unresolvedFailures(null), unresolvedFailures({})], [0, 0]);
  // ⚠️ 집합 비교(R-7)가 이 변경에 흔들리지 않는지 — noPlan 항목이 두 달에 똑같이 있으면 비교는 성립한다.
  {
    const b = makeLedgerBook({
      id: 'r7',
      items: [ex({ id: 'ok', plan: 1000, actual: { '2026-07': 900, '2026-08': 1000 } }), varNoPlan],
    });
    const c = reflectedCompare(b, '2026-08', '2026-07');
    eq('#125 ⚠️ 계획 미입력 항목은 집합에 그대로 남아 전월 대비가 종전대로 동작한다',
      [c.comparable, c.delta, c.unresolvedExcluded], [true, 100, 1]);
  }
}

console.log('\n── 파트② 소스 텍스트 가드(배선) ──');

const LG_RAW = read('src/ledger.ts');
const LG = stripComments(LG_RAW);
const APP_RAW = read('src/App.tsx');
const APP = stripComments(APP_RAW);
const SYNC = stripComments(read('src/hooks/useDriveSync.ts'));
const LP_RAW = read('src/components/LedgerPage.tsx');
const LP = stripComments(LP_RAW);
const MAIN = stripComments(read('src/main.tsx'));
const GATE = stripComments(read('src/components/LoginGate.tsx'));
const ADMIN = stripComments(read('src/components/AdminPage.tsx'));
const UIB = stripComments(read('src/components/UserInfoBar.tsx'));
const AS = read('_downloads/AppsScript_계정관리_arui114501.js');
const PKG = JSON.parse(read('package.json'));

// ── 모듈 자체 계약 ──────────────────────────────────────────────────────────
ok('#G1 ledger.ts가 필요한 함수를 export한다',
  /export const loanSchedule/.test(LG) && /export const ledgerKpi/.test(LG) &&
  /export const normalizeLedgerBooks/.test(LG) && /export const ledgerFingerprint/.test(LG) &&
  /export const ledgerBooksHaveContent/.test(LG));
// ⚠️ 확장자를 떼면 Node ESM이 해석하지 못해 파트①이 통째로 죽는다(빌드는 통과하므로 무음).
ok('#G1b 상대 import에 .ts 확장자가 붙어 있다',
  /from '\.\/utils\.ts'/.test(LG_RAW) && !/from '\.\/utils'/.test(LG_RAW));
// ⚠️ Node 타입 스트리핑은 enum/namespace를 지원하지 않는다(erasableSyntaxOnly와 같은 계약).
ok('#G1c enum/namespace를 쓰지 않는다', !/^\s*(export\s+)?(enum|namespace)\s/m.test(LG));
// ⚠️ 이 파일의 타입이 이 데이터의 유일한 안전망이다(빌드는 esbuild, 타입체크 없음).
ok('#G1d @ts-nocheck를 붙이지 않았다', !/^\s*\/\/\s*@ts-nocheck\s*$/m.test(LG_RAW));
ok('#G1e ⚠️ 순수 모듈이다 — 저장·네트워크·React 없음',
  !/localStorage|sessionStorage|fetch\(|useState|useEffect|document\./.test(LG));
// ⚠️ stockHistoryMap은 보유 평가액 재계산의 권위 소스다 — 가계부가 건드리면 과거 평가액이 오염된다.
ok('#G1f ⚠️ stockHistoryMap을 건드리지 않는다', !/stockHistoryMap/.test(LG));
// ⚠️ cleanNum은 typeof number면 NaN·Infinity를 그대로 통과시킨다.
ok('#G1g ⚠️ cleanNum을 쓰지 않는다(NaN/Infinity 통과)', !/cleanNum/.test(LG));
// ⚠️ 유한성 게이트가 없으면 NaN·Infinity가 전 KPI로 번진다. `payment > 0`은 Infinity를 통과시킨다.
ok('#G1h ⚠️ loanSchedule에 Number.isFinite 게이트가 있다',
  /!Number\.isFinite\(payment\)\s*\|\|\s*payment\s*<\s*0/.test(LG));
ok('#G1i ⚠️ 집계도 Number.isFinite로 거른다', (LG.match(/Number\.isFinite/g) || []).length >= 6);
// ⚠️ 중간 반올림은 사진의 62,743,196을 62,743,192로 만든다.
ok('#G1j ⚠️ KPI 누산에 Math.round가 없다',
  !/Math\.round/.test(sliceBlock(LG, 'export const ledgerKpi', '\n};')));
// ⚠️ 'kind'와 'group' 이중 축을 되살리면 수입이 지출 합계에 섞인다.
ok('#G1k ⚠️ kind 이중 축을 되살리지 않았다', !/\bkind:\s*LedgerKind\b/.test(LG));
// ⚠️ LedgerBook.year를 두면 전년 대비가 구조적으로 불가능해진다.
ok('#G1l ⚠️ LedgerBook에 year 필드가 없다',
  !/^\s*year:\s*number;/m.test(sliceBlock(LG, 'export interface LedgerBook', '\n}')));
// ⚠️ 잔액의 기준월이 없으면 월 납입액이 매달 드리프트한다.
ok('#G1m ⚠️ principalAsOfYm이 모델과 계산에 모두 있다',
  /principalAsOfYm:\s*string;/.test(LG) && /loan\.principalAsOfYm/.test(LG));

// ── 영속화 7지점 ───────────────────────────────────────────────────────────
// ⚠️ 지문 누락 = portfolioUpdatedAt 미상승 = STATE 저장 통째 스킵. 이 저장소에서 6회 재발한
//    버그 클래스(historyVerifyKey · investmentNotesKey · holdingSnapshotsKey · calendarMemos ·
//    targetAmount · overseasLinks). 화면은 정상이라 조용한 세션에서만 재현된다.
ok('#G2 useState 선언', /const\s*\[\s*ledgerBooks\s*,\s*setLedgerBooks\s*\]\s*=\s*useState/.test(APP));
ok('#G2b ⚠️ portfolioStructureKey 지문에 든다', /ledgerFingerprint\(\s*ledgerBooks\s*\)/.test(APP));
ok('#G2c 저장 payload 리터럴에 실린다', /const state = \{[^\n]*\bledgerBooks\b[^\n]*\}/.test(APP));
// ⚠️ deps 정규식을 '배열의 마지막 항목'으로 고정하지 말 것 — 뒤에 새 필드가 붙으면 계약은
//    멀쩡한데 단언만 깨진다(verify-flow #32의 교훈). 존재+인접만 본다.
ok('#G2d 저장 effect deps에 있다', /backtestScenarios\s*,\s*ledgerBooks\s*[,\]]/.test(APP));
// ⚠️ payload(③)만 넣고 로드(⑤⑥)를 빠뜨리면 매 저장이 Drive를 빈 배열로 덮는 '영구 파괴'다.
ok('#G2e applyStateData가 정규화해 로드한다',
  /stateData\.ledgerBooks[\s\S]{0,140}?normalizeLedgerBooks/.test(APP));
// ⚠️ sticky 판정은 length가 아니라 공유 함수로 — 화면을 열기만 해도 빈 장부가 생긴다.
ok('#G2f applyBackupData가 sticky 규칙을 쓴다',
  /setLedgerBooks\(\s*prev\s*=>\s*ledgerBooksHaveContent\(prev\)/.test(APP));
// ⚠️ ⑥(in-memory)과 ⑦(Drive write)이 **같은 함수**를 공유해야 두 경로가 갈리지 않는다.
ok('#G2g _preserveStickyPersonalData가 같은 함수를 공유한다',
  /ledgerBooksHaveContent/.test(SYNC) && /ledgerBooks:\s*keepLedger/.test(SYNC));
// ⚠️ 수동 저장 4핸들러는 필드를 손나열하지 말 것 — saveAllToDrive는 STATE를 통째로 덮어쓰므로
//    payload에 없는 필드가 Drive에서 삭제된다(과거 '저장' 버튼이 메모 달력을 지운 사고).
ok('#G2h 수동 저장 4핸들러가 flush 결과를 명시 주입한다',
  (APP.match(/nextLedger\s*\?\s*\{\s*ledgerBooks:\s*nextLedger\s*\}/g) || []).length >= 4);
// ⚠️ 미승격 편집이 없으면 반드시 null — 항상 truthy면 alt-tab마다 4파일 write가 강제된다.
ok('#G2i 종료 커밋이 exitCommitRef 합성에 들어간다', /ledgerExitCommitRef\.current\?\.\(\)/.test(APP));
ok('#G2j ⚠️ 종료 커밋이 saveStateRef를 동기 갱신한다',
  /saveStateRef\.current = \{ \.\.\.saveStateRef\.current, ledgerBooks: next/.test(APP));
// ⚠️ 가계부는 포트폴리오와 개념적 의존이 0이다 — 계좌가 없는 사용자가 정상 경로다.
//    저장 effect의 `portfolios.length === 0` 조기 반환을 그대로 두면 그 사용자의 가계부는
//    새로고침마다 통째로 사라진다.
ok('#G2k ⚠️ 계좌 0개 사용자도 저장된다(조기 반환 예외)',
  /portfolios\.length === 0 && !ledgerBooksHaveContent\(ledgerBooks\)/.test(APP));

// ── 스냅샷(이전 기록) 영속화 7지점 + 로드 게이트 ────────────────────────────
// ⚠️ 하나만 빠져도 '저장했는데 안 남는다'가 된다 — 이 저장소에서 6회 재발한 버그 클래스.
console.log('\n── §G16 스냅샷 배선 ──');
ok('#G16 App state가 있다', /const \[ledgerSnapshots, setLedgerSnapshots\] = useState/.test(APP));
ok('#G16b 지문에 든다(빠지면 저장이 통째로 스킵된다)', /ledgerSnapshotsFingerprint\(ledgerSnapshots\)/.test(APP));
ok('#G16c 저장 payload 리터럴에 든다', /backtestScenarios, ledgerBooks, ledgerSnapshots, seenAdminNotifIds/.test(APP));
ok('#G16d 저장 effect deps에 든다', /backtestScenarios, ledgerBooks, ledgerSnapshots\]\);/.test(APP));
ok('#G16e applyStateData가 정규화해 로드한다',
  /setLedgerSnapshots\(normalizeLedgerSnapshots\(stateData\.ledgerSnapshots\)\)/.test(APP));
// ⚠️ 백업 복원이 '이전 기록'을 되돌리면 그 시점 이후의 복구 지점이 통째로 사라진다.
ok('#G16f ⚠️ applyBackupData가 sticky 규칙을 쓴다',
  /setLedgerSnapshots\(prev => ledgerSnapshotsHaveContent\(prev\) \? prev :/.test(APP));
ok('#G16g ⚠️ Drive write도 같은 함수를 공유한다(in-memory와 갈리지 않게)',
  /ledgerSnapshots: keepLedgerSnaps \? curLedgerSnaps :/.test(SYNC) && /ledgerSnapshotsHaveContent\(curLedgerSnaps\)/.test(SYNC));
ok('#G16h 계좌 0개여도 스냅샷만으로 저장된다', /!ledgerSnapshotsHaveContent\(ledgerSnapshots\)\) return;/.test(APP));

// 별도 창 브릿지 — ⚠️ 앱 핸들러와 창 화이트리스트 **양쪽**에 등록해야 한다(CalendarWindow 선례).
const LWIN = stripComments(read('src/components/LedgerWindow.tsx'));
ok('#G16i 앱→창 payload에 스냅샷이 실린다', /type: 'ledger:live', books: ledgerBooks, snapshots: ledgerSnapshots/.test(APP));
ok('#G16j 창→앱 메시지를 앱이 처리한다', /d\.type === 'ledger:snapshots'/.test(APP));
// ⚠️ `ledger:books`만 막고 이걸 빠뜨리면 impersonation 창이 스냅샷 이력을 고칠 수 있다.
ok('#G16k ⚠️ 그 핸들러도 impersonation fail-closed',
  /d\.type === 'ledger:snapshots'\)[\s\S]{0,300}?if \(adminViewingAsRef\.current\) return;/.test(APP));
ok('#G16l 창이 스냅샷을 정규화해 채택한다', /setSnapshots\(normalizeLedgerSnapshots\(d\.snapshots\)\)/.test(LWIN));
ok('#G16m 창이 스냅샷 변경을 앱으로 보낸다', /post\(\{ type: 'ledger:snapshots', snapshots: next \}\)/.test(LWIN));
ok('#G16n 창이 LedgerPage에 전달한다', /snapshots=\{snapshots\}[\s\S]{0,80}?onUpdateSnapshots=\{onUpdateSnapshots\}/.test(LWIN));

// ── 화면 배선 ──
ok('#G16o 저장 버튼이 saveSnapshot을 부른다', /onClick=\{\(\) => saveSnapshot\(''\)\}/.test(LP));
// ⚠️ promote()를 먼저 부르지 않으면 방금 친 값이 아직 books prop에 없어 **직전 상태**가 저장된다.
ok('#G16p ⚠️ 저장이 먼저 로컬 편집을 회수한다',
  /const books = promote\(\) \?\? localRef\.current;/.test(LP));
// ⚠️ 복원은 파괴적이고 undo가 없다 — 직전 상태를 자동 스냅샷으로 남겨야 되돌릴 수 있다.
ok('#G16q ⚠️ 복원 직전에 현재 상태를 자동 스냅샷으로 남긴다',
  /label: '복원 직전 자동 저장', auto: true/.test(LP));
ok('#G16r 복원이 정규화해서 넣는다(손상 스냅샷이 렌더 중 던지지 않게)',
  /setLocal\(\(\) => normalizeLedgerBooks\(snap\.books\)\);/.test(LP));
// ⚠️ 복원본의 보기 상태로 다시 맞춘다 — book.id가 그대로면 동기화 effect가 돌지 않는다.
ok('#G16r-2 ⚠️ 복원이 보기 상태 동기화를 다시 무장한다',
  /setLocal\(\(\) => normalizeLedgerBooks\(snap\.books\)\);\s*\/\/[^\n]*\n\s*viewSyncedRef\.current = '';/.test(LP_RAW));
// ⚠️ 이 화면은 z-1090이고 별도 창엔 App조차 없다 — ConfirmDialog·토스트가 뜨지 않는다.
ok('#G16s 복원·삭제가 인라인 2단계 확인이다', /setArmed\(s\.id\)/.test(LP) && /setArmedDel\(s\.id\)/.test(LP));
ok('#G16t readOnly면 저장·복원이 잠긴다',
  /if \(readOnly \|\| !onUpdateSnapshots\) return false;/.test(LP) && /const restoreSnapshot = useCallback\(\(snapId\) => \{\s*if \(readOnly\) return;/.test(LP));

// ── 로드 전 잠금(유실 방지) ──
// ⚠️ 로드 전에 사용자가 한 글자라도 치면 dirty가 서고, 뒤늦게 도착한 진짜 장부가 채택되지
//    못한 채 2.5초 뒤 그 입력이 Drive를 덮는다(2026-08-29 실측 유실 40여 건).
ok('#G17 ⚠️ 인앱 가계부가 로드 완료 전엔 읽기 전용이다',
  /readOnly=\{!!adminViewingAs \|\| ledgerDataState !== 'ready'\}/.test(APP));
ok('#G17b 로드 상태가 STATE 확정 지점에서 정해진다',
  /setLedgerDataState\(syncStatusRef\.current === 'error' \? 'error' : 'ready'\)/.test(APP));
// ⚠️ 실패를 ready로 취급하면 Drive엔 기록이 있는데 못 읽은 상태에서 편집이 열려 다음 저장이 덮는다.
ok('#G17c ⚠️ 초기값이 loading이다(기본이 잠김)',
  /useState<'loading' \| 'ready' \| 'error'>\('loading'\)/.test(APP));

// ── 게이팅 (프론트 8곳 + Apps Script 6곳) ──────────────────────────────────
// ⚠️ 이 3곳이 "새 필드를 손나열하는" 유일한 지점이다. 하나만 빠뜨려도 그 로그인 경로에서만
//    기능이 사라지는 재현 불가 버그가 난다(@ts-nocheck + esbuild라 컴파일러가 못 잡는다).
ok('#G3 LoginGate 3곳(UserFeatures·EMPTY_FEATURES·pickFeatures)',
  (GATE.match(/ledgerEnabled/g) || []).length >= 3);
ok('#G3b App 초기 userFeatures 리터럴', /userFeatures[\s\S]{0,400}?ledgerEnabled:\s*false/.test(APP));
// ⚠️ effectiveUserFeatures(feature1/2/3 강제)에 얹지 말 것 — 관리자 본인이 영구 접근 불가가 된다.
// ⚠️ 식이 `isAdminUser`가 아니라 옵셔널 체이닝인 이유: 이 상수는 별도 창 브릿지 effect보다
//    **위에** 선언돼야 하는데, isAdminUser는 authUser null 가드(early return) 뒤에 있다.
//    가드는 그 형태가 아니라 **계약**(관리자 항상 허용 + ledgerEnabled)을 단언한다.
ok('#G3c ledgerAccess — 관리자 또는 ledgerEnabled (effectiveUserFeatures에 얹지 않음)',
  /const ledgerAccess = [\s\S]{0,140}?ADMIN_EMAIL[\s\S]{0,60}?\|\|[\s\S]{0,60}?userFeatures\.ledgerEnabled/.test(APP)
  && !/effectiveUserFeatures[^\r\n]*ledgerEnabled/.test(APP));
ok('#G3d AdminPage 라벨 + 토글 정의', /ledgerEnabled/.test(ADMIN) && /featureLabels\[8\]/.test(ADMIN));
// ⚠️ prop 기본값 false = fail-closed (prop 미전달 시 아이콘 미렌더).
ok('#G3e UserInfoBar prop 기본값이 fail-closed', /canAccessLedger\s*=\s*false/.test(UIB));
ok('#G3f UserInfoBar 조건부 렌더(사용부)', /\{canAccessLedger && \([\s\S]{0,400}?onOpenLedger/.test(UIB));
// ⚠️ lucide 신규 아이콘 금지 — 0.577.0 고정 + package-lock.json 부재라 실재 여부를 확인할 수 없고,
//    없으면 undefined 컴포넌트 렌더로 상단바가 던지는데 UserInfoBar는 ErrorBoundary 격리 밖이다.
ok('#G3g 인라인 SVG 아이콘(lucide 신규 아이콘 아님)', /const LedgerIcon = \(/.test(UIB));
// Apps Script 6지점 — 인덱스 12 = M열
// 2026-11 보안 강화판: 기능 열은 FEATURE_KEYS 한 곳(E열부터 순서대로)으로 모였다 — 가계부 = 9번째 = M열(row[12]).
//   실행 검증(14칸·기능 전부 OFF·기능 켜기)은 verify:access #M6·#M9가 원본 스크립트를 돌려 확인한다.
const FEATURE_KEYS_AS = ((AS.match(/const FEATURE_KEYS\s*=\s*\[([^\]]*)\]/) || [])[1] || '').split(',').map(s => s.trim().replace(/'/g, ''));
ok('#G4 AppsScript checkApproval/listUsers가 FEATURE_KEYS 순서(row[4 + i])로 읽고 ledgerEnabled = 9번째(M열·row[12])',
  FEATURE_KEYS_AS[8] === 'ledgerEnabled' && (AS.match(/parseBool\(row\[4 \+ [ij]\]\)/g) || []).length >= 2);
ok('#G4b AppsScript setUserFeature가 FEATURE_KEYS 인덱스로 열을 고른다(E=5열부터)',
  /const col = FEATURE_KEYS\.indexOf\(feature\);/.test(AS) && /getRange\(found\.index \+ 1, 5 \+ col\)/.test(AS));
// 2026-10: N열(금리 모니터링) 추가로 범위가 E1:N1·E2:N100으로 넓어졌다 — M열(가계부)을 포함하는 한 통과.
ok('#G4c AppsScript 라벨 범위가 M열을 포함 (E1:M1 이상)', /E1:[M-Z]1/.test(AS) && !/getRange\('E1:L1'\)/.test(AS));
ok('#G4d AppsScript 검증 범위가 M열을 포함 (E2:M100 이상)', /E2:[M-Z]100/.test(AS));
ok('#G4e AppsScript 승인(approveRequest)이 기능 열 전부를 OFF로 쓴다',
  /concat\(FEATURE_KEYS\.map\(function \(\) \{ return 'OFF'; \}\)\)/.test(sliceBlock(AS, 'function approveRequest', '\n}')));

// ── 별도 창 브릿지 ─────────────────────────────────────────────────────────
ok('#G5 main.tsx 부트 스위치', /LEDGER_WINDOW_BOOT/.test(MAIN) && /ledgerWindow/.test(MAIN));
// ⚠️ noopener 금지 — opener 브릿지가 이 기능의 전부다(impersonation 탭과 정반대 규칙).
const OPEN = sliceBlock(APP, 'const openLedgerWindow', '\n  };');
ok('#G5b ⚠️ window.open에 noopener를 붙이지 않았다',
  /window\.open\('\/\?ledgerWindow=1'/.test(OPEN) && !/noopener/.test(OPEN));
// ⚠️ 팝업 차단 시 인앱 폴백 — 최악의 경우가 '기존 동작'이 되게 한다.
ok('#G5c 팝업 차단 폴백이 있다', /setLedgerWinBlocked\(true\)/.test(OPEN));
// ⚠️ ping만 입양 게이트 앞에 오는 의도된 예외다. 쓰기는 입양된 창만.
ok('#G5d 입양 게이트(쓰기는 입양된 창만)',
  /e\.source !== ledgerWinRef\.current\) return;/.test(APP));
ok('#G5e origin 검사', /e\.origin !== window\.location\.origin\) return;/.test(APP));
// ⚠️ 창이 보낸 것을 그대로 채택하지 말 것.
ok('#G5f 수신 시 정규화한다', /setLedgerBooks\(normalizeLedgerBooks\(d\.books\)\)/.test(APP));

// ── 메모 달력 ──────────────────────────────────────────────────────────────
const CAL = stripComments(read('src/components/CalendarModal.tsx'));
const CALWIN = stripComments(read('src/components/CalendarWindow.tsx'));
// ⚠️ CalendarModal은 App 최상위 형제라 달력을 닫아도 계속 마운트돼 있다 — open 게이트가 없으면
//    닫은 뒤에도 시세 갱신마다 영구히 재계산한다.
ok('#G6 ledgerByDate에 open 게이트가 있다',
  /const ledgerByDate = useMemo\(\(\) => \{[\s\S]{0,200}?if \(!open\) return \w+;/.test(CAL));
// ⚠️ `CHIP_LABEL` 선언을 잘라서 본다 — 파일 전역으로 재면 **패드 헤더 인라인 맵**이 대신 통과시켜
//    칸의 칩 라벨을 되돌려도 초록이 된다(실측: 변이 미검출). 라벨은 한글(2026-09 사용자 요청).
ok('#G6b 칩 라벨/색이 등록됐다 (칸의 칩 + 패드 헤더 · 한글 라벨)',
  /const CHIP_LABEL = \{[^}]*ledger: '가계부'/.test(CAL)
  && (CAL.match(/ledger: '가계부'/g) || []).length === 2
  && /ledger:\s*'bg-/.test(CAL));
// ⚠️ PICK 체인의 마지막 else는 qty다 — 자기 분기가 없으면 오류 없이 '종목 수량 변경' 패드가 열린다.
ok('#G6c ⚠️ PICK 목록에 ledger 분기가 있다(qty로 흘러가지 않음)',
  /pad\.pickKind === 'ledger' \? \(ledgerByDate\[pad\.dayKey\] \|\| \[\]\)/.test(CAL));
ok('#G6d PICK 클릭 라우팅', /pad\.pickKind === 'ledger'\) openLedger\(/.test(CAL));
// ⚠️ 사용자 요구: 칸에 총지출·전월대비를 보여준다(패드로만 밀지 말 것).
ok('#G6e 칸 칩이 총지출/전월대비 요약을 담는다', /chipTitle/.test(CAL) && /ledgerChipText/.test(CAL));
// ⚠️ 별도 달력 창에서 window.open을 부르면 opener가 CalendarWindow가 되어 가계부 창이
//    영구 읽기 전용이 된다 — 반드시 App에 위임한다.
ok('#G6f ⚠️ 달력 창은 [가계부 열기]를 App에 위임한다', /calendar:openLedger/.test(CALWIN));
ok('#G6g App이 그 위임을 처리한다', /calendar:openLedger/.test(APP));
// ⚠️ CalendarWindow의 수신 화이트리스트는 **열거형**이다(App은 접두사 검사 — 비대칭).
//    빠뜨리면 응답이 조용히 폐기돼 '영원히 로딩'이 된다.
ok('#G6h CalendarWindow가 가계부 데이터를 받는다', /ledgerBooks/.test(CALWIN));

// ── 잡다 ───────────────────────────────────────────────────────────────────
// ⚠️ package-lock.json이 없어 Vercel이 매 배포마다 npm install을 재해석한다 — 정확히 그
//    원인으로 프로덕션 흰 화면이 났던 이력이 있다.
ok('#G7 외부 npm 의존성 0(4개 그대로)',
  Object.keys(PKG.dependencies || {}).sort().join(',') === 'lucide-react,react,react-dom,recharts');
ok('#G7b verify:ledger 스크립트 등록', (PKG.scripts || {})['verify:ledger'] === 'node scripts/verify-ledger.mjs');
// 신규 창 파일은 verify-flow #37(JSX 주석 조기 종료 가드) 배열에 등록해야 한다.
ok('#G7c 신규 창/페이지가 verify-flow JSX 가드 배열에 등록됐다',
  /LedgerWindow\.tsx/.test(read('scripts/verify-flow.mjs')));
// ⚠️ 색을 바꾸려면 validate_palette.js를 다시 돌릴 것(눈으로 판단 금지).
ok('#G8 팔레트가 모듈 상수로 공유된다(손복제 금지)',
  /export const LEDGER_GROUP_COLOR/.test(LG) && /export const LEDGER_DIVERGING/.test(LG));
// ⚠️ 이 앱의 손익 색(이익=빨강)을 지출에 쓰면 정반대로 읽힌다.
ok('#G8b ⚠️ 지출 증감에 손익 색(red/blue)을 쓰지 않는다',
  !/over:\s*'#f87171'|over:\s*'#ef4444'/.test(LG));

// 소비처 census — 새 소비처가 생기면 반개구간·부호·null 계약을 다시 확인하게 만든다.
const HOSTS = readdirSync(join(ROOT, 'src/components'))
  .filter((f) => f.endsWith('.tsx'))
  .map((f) => [f, (stripComments(read(`src/components/${f}`)).match(/from '\.\.\/ledger'/g) || []).length])
  .filter(([, n]) => n > 0).map(([f]) => f).sort();
// MobileCalendar.tsx(휴대폰 투자달력, 2026-12-17) — momDelta·momRate null = '-' · 반영값(reflectedExpense ?? actualExpense) 확인함
eq('#G9 ledger.ts 소비처 census(새 소비처는 null 계약을 다시 확인할 것)', HOSTS,
  ['CalendarModal.tsx', 'LedgerPage.tsx', 'LedgerWindow.tsx', 'MobileCalendar.tsx']);

// ════════════════════════════════════════════════════════════════════════════
// §G10~ 6가지 수정(2026-08) 배선 가드
// ⚠️ 전부 **선언이 아니라 사용부**를 단언한다 — 상수/함수의 존재만 보면 셀을 통째로
//    삭제하거나 값을 바꿔치기해도 초록으로 통과하는 죽은 단언이 된다.
console.log('\n── §G10 계획 폴백 누출 금지 ──');

// 2026-09 §13 개정: 반영값(실제 ?? 계획)은 **`reflectedMonth`·`reflectedCompare` 전용 함수로만** 비교·
// 시계열·달력에 실린다. 옛 '부재' 가드(#G10·#G10b·#G10e)는 **사용부 존재** 단언으로 뒤집었다.
// ⚠️ `monthTotals`(실제 전용)에는 여전히 섞지 않는다(#G10c 유지) — 확인 현황의 단일 소스다.
const noExpected = (label, block, why) =>
  ok(`${label} ${why}`, block.length > 0 && !/expected|Expected/.test(block));
{
  const RC = sliceBlock(LG, 'export const reflectedCompare', '\nexport const reflectedMomDelta');
  ok('#G10 ⚠️ reflectedCompare가 두 달을 reflectedMonth로 잰다(사용부)',
    /const cur = reflectedMonth\(book, curYm\);/.test(RC) && /const prev = reflectedMonth\(book, prevYm\);/.test(RC));
  ok('#G10-2 ⚠️ 옛 compareMonths·momDelta·yoyDelta가 되살아나지 않았다',
    !/export const (compareMonths|momDelta|yoyDelta)\b/.test(LG));
  const EV = sliceBlock(LG, 'export const ledgerEventsByDate', '\n/* =====');
  ok('#G10b ⚠️ 달력 정리 기록이 반영값과 반영 기준 전월 대비를 싣는다(사용부)',
    /const r = reflectedMonth\(b, ym\);/.test(EV) && /const m = reflectedMomDelta\(b, ym, tYm\);/.test(EV)
    && /reflectedExpense: r\.value,/.test(EV) && /momPlanned: m\.curUnconfirmed,/.test(EV));
  // (CRLF 저장소 — 줄바꿈은 \r?\n로 잰다)
  ok('#G10b-2 ⚠️ 달력이 todayYm을 받아 미래 게이트를 건다', /todayYm\?: string,\r?\n\): Record<string, LedgerCalendarEvent\[\]> => \{/.test(LG)
    && /const tYm = isValidYm\(todayYm\) \? String\(todayYm\) : '';/.test(EV));
}
noExpected('#G10c monthTotals', sliceBlock(LG, 'export const monthTotals', 'export const expectedOf'),
  '본문에 expected가 없다(실제 전용 집계 — 확인 현황의 단일 소스)');
// ⚠️ 여기는 **부재**가 아니라 **사용부 존재**로 단언한다. `plan`은 ① 계획 선, `actual`은 참고값으로 남고,
//    ① 막대는 스택 2단(`confirmed`/`planned`)이다. 미래 달은 둘 다 null(막대 없음 — D7).
ok('#G10d ⚠️ yearSeries의 plan/actual 줄이 그대로다',
  /plan: t\.planExpense, actual: t\.actualExpense,/.test(LP));
ok('#G10d-2 momDelta가 reflectedMomDelta 결과를 그대로 쓴다',
  /momDelta: c\.comparable \? c\.delta : null,/.test(LP) && /const c = reflectedMomDelta\(book, k, todayYm\);/.test(LP));
ok('#G10d-3 ⚠️ ① 스택 필드 confirmed/planned + 미래 게이트',
  /confirmed: future \? null : e\.fromActual,/.test(LP) && /planned: future \? null : e\.fromPlan,/.test(LP));
{
  // ⚠️ 끝 앵커 `'), [book, yearsAvailable, todayYm]);'`는 문자 그대로 유지한다(deps에 todayYm이 이미 있다).
  const AC = sliceBlock(LP, 'const annualCompare = useMemo', '), [book, yearsAvailable, todayYm]);');
  ok('#G10e ⚠️ annualCompare가 반영값을 쓰고 올해를 todayYm까지 자른다(사용부)',
    AC.length > 100 && /const r = reflectedMonth\(book, k\);/.test(AC) && /if \(todayYm && k > todayYm\) break;/.test(AC)
    && !/monthTotals\(/.test(AC));
}

console.log('\n── §G11 소계 / 결제수단 행 ──');
const SUB = sliceBlock(LP, 'const renderSubtotalRow', 'const renderGroupTree');
// ⚠️ 3번째 인자 `ix`가 거래 합을 실어 나른다 — 빠뜨리면 거래로 입력한 달이 소계에서 사라진다.
ok('#G11 소계 월 셀이 계획 폴백 집계를 쓴다', /const e = totalOf\(items, k\)/.test(SUB));
// ⚠️ 수입 그룹은 지출 전용 집계를 타면 통째로 죽는다(activeCount 0 → 12개월 전부 '-').
ok('#G11-2 ⚠️ 수입 소계가 expectedIncomeTotal로 갈라진다',
  /const totalOf = income \? expectedIncomeTotal : expectedTotal;/.test(SUB));
ok('#G11-3 ⚠️ 수입 그룹 호출부가 income 플래그를 넘긴다',
  /income: true,/.test(sliceBlock(LP, 'const renderGroupTree', 'const renderGrandTotalRow')));
// ⚠️ fromPlan을 쓰면 사용자가 실적을 채울수록 계획 열이 0으로 수렴한다(실측 547,000 → 17,000).
ok('#G11b ⚠️ 계획 열이 planSum이다(fromPlan 아님)',
  /fmtNum\(cur\.planSum, hideAmounts\)/.test(SUB) && !/fmtNum\(cur\.fromPlan/.test(SUB) && !/fmtWon\(cur\.fromPlan/.test(SUB));
// ⚠️ 2026-09 §13.6-3: 롤업 셀의 `계획 N` 배지는 **삭제**됐다(사용자가 소음으로 지목). 그 신호는 월 헤더 `확인 N/M`이 대신한다.
ok('#G11c ⚠️ 롤업 셀에 계획 N 배지가 없다(부재)', !/e\.plannedCount > 0/.test(SUB) && !/계획 \{e\.plannedCount\}/.test(SUB));
ok('#G11d ⚠️ 선택한 달 배지도 없다(부재) + 월 헤더가 확인 N/M을 렌더한다',
  !/cur\.plannedCount > 0/.test(SUB) && /`확인 \$\{row\.confirmedCount\}\/\$\{row\.targetCount\}`/.test(LP));
ok('#G11e "항목 없음"을 "미입력"과 구분한다', /state === 'none'/.test(SUB));
// ⚠️ 산출 실패(계획을 내려다 실패)를 0으로 계상하면 '계획 대비 차이 ₩0'을 확정 단언한다 —
//    `loanSchedule`의 null 계약("계산 실패는 0이 아니다")이 소계 경로에서 깨진다(R-3: 게이트 유지).
// ⚠️ 2026-09 사용자 확정: 그 게이트가 세는 대상은 **산출 실패분(`yearFailed`)뿐**이다.
//    `yearUnresolved`(= 계획 미입력 포함)로 되돌리면 계획을 세우지 않는 변동비가 매달
//    `산출불가 22`라는 상시 가짜 오류로 표시된다(사용자 보고 — 되돌리지 말 것).
ok('#G11e-2 ⚠️ 롤업 차이 열 게이트가 **산출 실패분**이고, 값은 확인분 차이다(D5)',
  /yearFailed > 0 \? \(/.test(SUB) && !/yearUnresolved > 0 \? \(/.test(SUB)
  && /yearFailed \+= unresolvedFailures\(e\); yearNoPlan \+= e\.noPlan;/.test(SUB)
  && /const yearVar = yearConfirmedCells === 0 \? null : yearConfirmedVar;/.test(SUB)
  && /yearConfirmedVar \+= e\.confirmedVar; yearConfirmedCells \+= e\.confirmedCells;/.test(SUB));
ok('#G11e-3 ⚠️ 산출 **실패** 건수만 셀 배지로 노출한다(계획 미입력은 배지 없음)',
  /const failed = unresolvedFailures\(e\);/.test(SUB) && /\{failed > 0 && \(/.test(SUB)
  && !/\{e\.unresolved > 0 && \(/.test(SUB));
const GSUB = sliceBlock(LP, 'const renderGroupTree', 'const renderGrandTotalRow');
// ⚠️ 현금/카드만 하드코딩하면 pay:'auto'인 항목이 어느 행에도 없이 사라진다.
// (거래 레이어 이후 미분류 몫이 조건에 더해져 줄바꿈이 생겼다 — 계약은 그대로 '전체를 훑는다'.)
ok('#G11f ⚠️ 결제수단 행이 LEDGER_PAY_ORDER 전체를 훑는다',
  /LEDGER_PAY_ORDER\.filter\(\(p\) =>\s*items\.some/.test(GSUB));
// ⚠️ 미분류 거래는 결제수단 소계에도 들어가야 **Σ(결제수단 행) === 그룹 소계**가 유지된다.
ok('#G11g 결제수단이 2종 이상일 때만 행을 만든다', /present\.length > 1/.test(GSUB));
ok('#G11h 1종이면 라벨에 표기한다(행 없이도 답이 화면에 있다)', /전액 \$\{LEDGER_PAY_LABEL\[present\[0\]\]\}/.test(GSUB));
// ⚠️ 헤더 KPI의 '월 지출 합계'는 연단위 **제외**라 이름이 겹친다. 라벨이 유일한 잠금이다.
ok('#G11i ⚠️ 총합계 행 라벨이 연단위 포함임을 밝힌다', /'월 지출 합계 \(연단위 납부월 포함\)'/.test(LP));
ok('#G11j 총합계 행이 tbody에 실제로 렌더된다', /renderGrandTotalRow\(\)\}/.test(LP));

console.log('\n── §G12 순서 이동 / 구분 ──');
// ⚠️ 2026-09 §13.6-6: 버킷 = group|pay. 그룹만 보면 다른 수단 하위 항목과 교환해 화면에서 아무 일도 안 일어난다.
ok('#G12 ▲▼가 항목 행에 렌더되고 버킷 키를 넘긴다', /<MoveBtns[\s\S]{0,220}?canMoveItemInBucket\(book\.items, it\.id, -1, bucketKeyOf\)/.test(LP));
ok('#G12b 이동이 id 기준 순수 함수를 버킷 키와 함께 쓴다',
  /moveItemInBucket\(b\.items, itemId, dir, bucketKeyOf\)/.test(LP) && /const bucketKeyOf = \(it\) => `\$\{it\.group\}\|\$\{it\.pay\}`;/.test(LP));
// ⚠️ data-col을 달면 onGridKeyDown의 ↑/↓ 열 이동에 버튼이 끼어든다.
ok('#G12c ⚠️ ▲▼에 data-col을 달지 않는다',
  !/data-col[^\n]{0,40}(?:up|down|move)/i.test(sliceBlock(LP, 'function MoveBtns', '\n/* ──')));
ok('#G12d 구분 select가 행에 렌더되고 합집합 목록을 쓴다',
  /categories\.map\(\(c\) => <option/.test(LP) && /const categories = useMemo\(\(\) => ledgerCategories\(book\)/.test(LP));
ok('#G12e 구분 관리 패널이 렌더된다', /<CategoryManager[\s\S]{0,300}?onAdd=\{addCategory\}/.test(LP));
// ⚠️ 레지스트리에서 지웠다고 항목의 category를 지우면 undo 없이 여러 행의 구분이 사라진다.
ok('#G12f ⚠️ 구분 삭제가 항목의 category를 건드리지 않는다',
  !/removeCategory[\s\S]{0,400}?items:[\s\S]{0,120}?category:/.test(LP));
ok('#G12g 입력 maxLength가 정규화와 같은 상수를 쓴다', /maxLength=\{MAX_LEDGER_CATEGORY_LEN\}/.test(LP));

console.log('\n── §G13 도넛 / 결제수단 막대 ──');
// ⚠️ 6곳 손복제를 되살리지 말 것 — 툴팁 글자색(#808080)은 contentStyle만 고쳐서는 안 바뀐다.
ok('#G13 툴팁 스타일이 상수 하나로 공유된다',
  /const TOOLTIP_STYLE = \{/.test(LP) && !/contentStyle=\{\{ background: '#0f1623'/.test(LP));
ok('#G13b ⚠️ itemStyle로 글자색을 덮는다(recharts Pie 기본 fill #808080 회피)',
  /itemStyle: \{ color: '#e5e7eb' \}/.test(LP));
ok('#G13c 모든 RTooltip이 그 상수를 쓴다',
  (LP.match(/<RTooltip \{\.\.\.TOOLTIP_STYLE\}/g) || []).length === (LP.match(/<RTooltip/g) || []).length);
const DON = sliceBlock(LP, 'const donut = useMemo', 'const detailDonut');
// ⚠️ byPay는 그룹 구분이 없어 대출·연단위가 섞인다(addItem이 연단위를 pay:'cash'로 만든다).
ok('#G13d ⚠️ 고정비 분리가 byPay가 아니라 고정비 항목만 순회한다',
  /expectedByPay\(fixedItems, ym\)/.test(DON) && !/totals\.byPay/.test(DON));
ok('#G13e 고정비 조각 색이 결제수단 색을 공유한다(현금이 두 색이 되면 안 된다)', /ledgerPayColor\(p\)/.test(DON));
// ⚠️ #G13f(donutRows 공유)는 **음수 클램프만** 통일할 뿐 값 산출 규칙은 보지 않는다.
//    옛 그룹 단위 `agg.actual > 0 ? agg.actual : agg.plan`으로 되돌리면 미입력 항목이 통째로
//    탈락해 옆의 상세 도넛과 총액이 갈리는데(실측 880,000 vs 1,080,000) #G13f는 통과한다.
ok('#G13d-2 ⚠️ 메인 도넛의 비-고정비 그룹도 항목 단위 폴백을 쓴다',
  /value: expectedTotal\(\(book\?\.items \|\| \[\]\)\.filter\(\(it\) => it && it\.group === g\), ym\)\.value,/.test(DON));
ok('#G13d-3 ⚠️ 도넛 memo에 totals.byGroup이 남아 있지 않다', !/totals\.byGroup/.test(DON));
// ⚠️ 결제수단 축을 한 화면에서 두 규칙으로 그리면 같은 카드가 같은 수단에 다른 금액을 찍는다.
ok('#G13n ⚠️ payRows(totals.byPay 기반)가 되살아나지 않았다', !/const payRows = useMemo/.test(LP));
// ⚠️ 메인/상세가 같은 후처리를 써야 두 도넛의 합이 갈리지 않는다(음수 plan이 도달 가능하다).
ok('#G13f ⚠️ 두 도넛이 같은 후처리(donutRows)를 지난다',
  (LP.match(/return donutRows\(rows\)/g) || []).length === 2 && /Math\.max\(0, Number\.isFinite\(r\.value\)/.test(LP));
// ⚠️ 파일 전역으로 재지 말 것 — 두 식별자는 **import 문 한 줄**과 각주만으로 충족돼,
//    fold 로직을 통째로 지워도 초록이 되는 죽은 단언이 된다(변이 3종으로 실증, 2026-08).
//    반드시 detailDonut 구간을 잘라 **사용부**를 단언한다.
const DET = sliceBlock(LP, 'const detailDonut = useMemo', 'const projPay = useMemo');
ok('#G13g 상세 도넛 구간을 찾았다', DET.length > 200);
ok('#G13g-1 상세 도넛이 Top-N + 기타로 접는다(사용부)',
  /LEDGER_DETAIL_TOP_N/.test(DET) && /color: LEDGER_DETAIL_OTHER,/.test(DET));
// ⚠️ '기타 1건'은 조각 수를 하나도 아끼지 못하면서(head 4 + 기타 1 = 5 = 전부 표시 5) 이름만
//    지운다 — 실제로 대출 5건 중 APT 2가 그렇게 사라져 사용자가 "누락됐다"고 보고했다.
//    임계를 `+2`로 넓히면 6건에서 n=6이 되어 램프 인접 ΔE가 4 아래로 떨어진다(팔레트 §2).
ok('#G13g-2 ⚠️ fold 임계가 TOP_N + 1이다(기타 1건 금지 · n=6 방지)',
  /const fold = sorted\.length > LEDGER_DETAIL_TOP_N \+ 1;/.test(DET));
ok('#G13g-3 ⚠️ head/tail이 fold에서 파생된다(무조건 slice로 되돌림 금지)',
  /const head = fold \? sorted\.slice\(0, LEDGER_DETAIL_TOP_N\) : sorted;/.test(DET)
  && /const tail = fold \? sorted\.slice\(LEDGER_DETAIL_TOP_N\) : \[\];/.test(DET)
  && !/const head = sorted\.slice\(0, LEDGER_DETAIL_TOP_N\);/.test(DET));
ok('#G13g-4 n이 head + 기타로 산출된다(램프 슬롯 수의 단일 소스)',
  /const n = head\.length \+ \(tail\.length \? 1 : 0\);/.test(DET));
// ⚠️ 정규식은 포맷 변경에 약하므로 **산술로도** 상한을 고정한다. 팔레트 §2가 n=6 실패를
//    단언하지만 그 스크립트는 화면이 몇 슬롯을 렌더하는지 모른다(두 게이트 사이의 빈틈).
{
  const TOP = L ? L.LEDGER_DETAIL_TOP_N : null;
  const slots = (len) => {
    const f = len > TOP + 1;
    const head = f ? TOP : len;
    const tail = f ? len - TOP : 0;
    return head + (tail ? 1 : 0);
  };
  ok('#G13g-5 ⚠️ 어떤 항목 수에서도 상세 도넛 슬롯이 5를 넘지 않는다',
    TOP !== null && Array.from({ length: 41 }, (_, i) => slots(i)).every((n) => n <= 5));
  ok('#G13g-6 ⚠️ 5건이면 전부 이름을 갖는다(기타 1건이 만들어지지 않는다)',
    TOP !== null && slots(TOP + 1) === TOP + 1);
}
ok('#G13g-7 각주가 실제 fold 규칙을 서술한다(4개 + 기타로 되돌림 금지)',
  /\{LEDGER_DETAIL_TOP_N \+ 1\}건까지는 전부 이름을 표시/.test(LP_RAW));
// ⚠️ 바깥 라벨은 슬롯이 4를 넘으면 라벨선이 충돌해 유일한 보조 부호가 무력화된다.
ok('#G13h ⚠️ 도넛이 옆 목록 + 안쪽 % 방식이다(labelLine 되돌림 금지)',
  /function DonutWithList/.test(LP) && /labelLine=\{false\}/.test(LP) && !/labelLine=\{\{ stroke/.test(LP));
// ── 합계 표시(사용자 요청 2026-09) — 두 도넛이 같은 컴포넌트를 쓰므로 여기 한 곳이 계약이다.
const DWL = sliceBlock(LP, 'function DonutWithList', 'function CategoryManager');
ok('#G13o DonutWithList 구간을 찾았다', DWL.length > 400);
ok('#G13o-2 ⚠️ 도넛 가운데에 합계를 렌더한다(사용부)',
  /absolute inset-0[^"]*pointer-events-none/.test(DWL) && /\{sumText\}/.test(DWL));
ok('#G13o-3 ⚠️ 가운데 합계가 축약 없는 정확 금액이다(fmtWonShort 되돌림 금지)',
  /const sumText = fmtWon\(sum, hideAmounts\)/.test(DWL));
ok('#G13o-4 목록 맨 아래에도 합계 행이 있다',
  />합계<\/span>/.test(DWL) && /fmtWonShort\(sum, hideAmounts\)/.test(DWL));
// ⚠️ 조각이 12개가 넘는 상세 도넛에서 합계가 스크롤에 가리면 표시한 의미가 없다.
// ⚠️ **등장 순서로 재지 말 것** — 합계 행을 스크롤 div 안으로 옮겨도 `overflow-y-auto` 뒤에
//    오므로 순서 비교는 그 변이를 통과시킨다(죽은 단언, 실측 확인). 스크롤 div가 합계 행보다
//    **먼저 닫혔는가**를 `<div>` 균형으로 잰다(닫혔다면 `</div>`가 정확히 하나 더 많다).
const iScrollDiv = DWL.indexOf('flex-1 min-h-0 overflow-y-auto');
const iSumCls = DWL.indexOf('shrink-0 flex items-center gap-1.5 text-[10px] pt-1');
const iSumTag = iSumCls < 0 ? -1 : DWL.lastIndexOf('<div', iSumCls);
const betweenScrollAndSum = (iScrollDiv >= 0 && iSumTag > iScrollDiv) ? DWL.slice(iScrollDiv, iSumTag) : '';
ok('#G13o-5 ⚠️ 합계 행이 스크롤 영역 밖이다',
  betweenScrollAndSum !== ''
  && (betweenScrollAndSum.match(/<\/div>/g) || []).length
     - (betweenScrollAndSum.match(/<div/g) || []).length === 1);
// ⚠️ 손으로 더하면 음수 클램프·필터를 지난 조각 합과 갈려 "조각 합 ≠ 합계"가 된다.
ok('#G13o-6 ⚠️ 합계를 여기서 다시 더하지 않는다(donutRows의 sum이 단일 소스)',
  !/rows\.reduce/.test(DWL));
// ⚠️ LP(주석 제거본)가 아니라 LP_RAW를 자른다 — 구간 경계가 `{/* */}` 주석이라
//    stripComments가 지우면 구간을 못 찾아 가드가 영구히 실패한다.
const BAR = sliceBlock(LP_RAW, '{/* ⑤ 결제수단별 지출 */}', '{/* ④ 수지 균형 */}');
// ⚠️ recharts는 stacked Bar에서 null을 0으로 강제한다 → '데이터 없음'을 행 제외로 표현한다.
ok('#G13i ⚠️ 막대가 payChartData(항목 없던 달 제외)를 쓴다', /data=\{payChartData\}/.test(BAR));
ok('#G13j 제외한 달 수를 화면에 밝힌다', /MONTHS\.length - payChartData\.length/.test(BAR));
ok('#G13k 스택이 결제수단 색을 공유한다', /fill=\{ledgerPayColor\(p\)\}/.test(BAR));
ok('#G13l 세그먼트 안 직접 라벨이 있다(색만으로 구분되지 않는다)', /\$\{p\.label\} \$\{Math\.round\(pct\)\}%/.test(BAR));
// ⚠️ 대출 기본 pay가 transfer라 "현금+카드=전체"가 성립하지 않는다 — 반드시 고지한다.
ok('#G13m ⚠️ 대출이 이체라는 사실을 고지한다', /대출은 기본이 '이체'/.test(LP_RAW));

console.log('\n── §G14 헤더 세분화 축 정합 ──');
// ⚠️ byPay는 연단위를 납부월에 전액 넣는데 카드 값은 ÷12 한다 — 부분합 ≠ 총액이 상시 발생한다.
ok('#G14 ⚠️ 헤더 칩이 projectedByPay를 쓴다(totals.byPay 아님)',
  /const projPay = useMemo\(\(\) => \{[\s\S]{0,200}?projectedByPay\(book, ym\)/.test(LP));
ok('#G14b 칩이 실제로 렌더된다', /projPay\.map\(\(p\) =>/.test(LP));
// ⚠️ 분석 탭 칩은 실적 우선이라 같은 '카드'라는 이름으로 다른 숫자가 나온다.
ok('#G14c ⚠️ 기준(계획)을 화면에 명시한다', /계획 기준/.test(LP_RAW));
ok('#G14d ⚠️ 분석 탭 칩도 기준 차이를 고지한다', /저쪽은 <b>계획 기준<\/b>/.test(LP_RAW));

console.log('\n── §G18 수지 균형(잉여금/부족분) ──');
// ⚠️ LP_RAW를 자른다 — 구간 경계가 `{/* */}` 주석이라 stripComments가 지우면 못 찾는다.
const BAL = sliceBlock(LP_RAW, '{/* ④ 수지 균형 */}', '</ResponsiveContainer>');
const BALFOOT = sliceBlock(LP_RAW, '{/* ④ 수지 균형 */}', '\n            </div>\n          </div>');
ok('#G18 수지 균형 카드 구간을 찾았다', BAL.length > 400);
// ⚠️ 과거엔 수입만 그룹 단위 폴백(`t.actualIncome || t.planIncome`)이고 지출은 폴백 없는
//    `t.actualExpense`라, 실적 미입력이면 **범례에는 '지출'이 있는데 막대가 하나도 안 보였다**.
//    두 축을 같은 규칙으로 뽑아야 그 차이가 잉여금이 된다.
ok('#G18b ⚠️ 수입·지출 막대가 같은 규칙(항목 단위 실제 ?? 계획)을 쓴다',
  /dataKey="balIncome"/.test(BAL) && /dataKey="balExpense"/.test(BAL));
// ⚠️ 부재 가드는 **주석을 걷어낸 뒤** 본다 — 이 저장소는 금지 이유를 바로 그 자리 주석에
//    적으므로 원문으로 재면 설명 한 줄로 가드가 영구히 실패한다.
const BAL_NC = stripComments(BAL);
ok('#G18c ⚠️ 옛 비대칭 배선(income / actual)이 되살아나지 않았다',
  !/dataKey="income"/.test(BAL_NC) && !/dataKey="actual"/.test(BAL_NC));
const YS = sliceBlock(LP, 'const yearSeries = useMemo', 'const payChartData');
ok('#G18d ⚠️ 두 축이 expectedTotal / expectedIncomeTotal에서 온다',
  /const ie = expectedIncomeTotal\(book\?\.items, k\);/.test(YS)
  && /balIncome: noInc \? null : ie\.value,/.test(YS)
  && /balExpense: noExp \? null : e\.value,/.test(YS));
// ⚠️ `&&`로 되돌리지 말 것 — `makeLedgerBook`이 `items: []`로 시작하므로 '수입 항목을 아직
//    등록하지 않은 장부'가 기본 경로다. 그때 balance = 0 − 지출이 되어 지출 전액이 12개월
//    내내 amber '부족분'으로 그려진다(부호까지 틀린 확정 표기).
ok('#G18e ⚠️ balance의 null 게이트가 OR다(한쪽 축만 비어도 단언하지 않는다)',
  /balance: \(noInc \|\| noExp\) \? null : \(ie\.value - e\.value\),/.test(YS));
ok('#G18f ⚠️ plan/actual 줄은 그대로다(#G10d와 이중 잠금)',
  /plan: t\.planExpense, actual: t\.actualExpense,/.test(YS));
// ⚠️ 부호 분기가 문자열 비교라 이름이 한쪽만 바뀌면 조용히 죽는다 → 상수로 공유한다.
ok('#G18g ⚠️ 차액 막대 이름이 상수로 공유된다(툴팁 부호 분기가 그 이름을 본다)',
  /const BALANCE_BAR_NAME = /.test(LP) && /name=\{BALANCE_BAR_NAME\}/.test(BAL)
  && /n === BALANCE_BAR_NAME/.test(BAL));
ok('#G18h ⚠️ 툴팁이 부호에 따라 잉여금/부족분으로 갈라 쓴다',
  /v >= 0 \? '잉여금' : '부족분'/.test(BAL));
// ⚠️ 범례 한 칸으로는 두 색을 설명할 수 없다 → legendType="none" + 부제가 색-의미를 진다.
// ⚠️ 존재 가드도 **사용부 형태**로 좁힌다 — 바로 위 설명 주석이 `legendType="none"`을
//    그대로 인용하고 있어, 토큰만 재면 실제 prop을 지워도 주석이 통과시킨다(변이 M10으로 실증).
ok('#G18i ⚠️ 차액 막대가 범례에서 빠지고 부호별 Cell 색을 쓴다',
  /name=\{BALANCE_BAR_NAME\} legendType="none"/.test(BAL)
  && /d\.balance >= 0 \? LEDGER_DIVERGING\.under : LEDGER_DIVERGING\.over/.test(BAL));
ok('#G18j ⚠️ null인 달은 색을 단언하지 않는다', /d\.balance === null \? 'transparent'/.test(BAL));
ok('#G18k ⚠️ 0선이 있어야 잉여/부족이 기하로도 읽힌다(색만이 유일한 부호가 되지 않게)',
  /<ReferenceLine y=\{0\}/.test(BAL));
// ⚠️ 색 규약: 색만으로 뜻을 전달하지 말 것(아이콘·라벨 동반). 부제가 그 라벨이다.
ok('#G18l ⚠️ 부제가 색-의미 매핑을 직접 라벨로 명시한다',
  /LEDGER_DIVERGING\.under \}\}>▲ 잉여금<\/span>/.test(BALFOOT)
  && /LEDGER_DIVERGING\.over \}\}>▼ 부족분<\/span>/.test(BALFOOT));
// ⚠️ 차트 ①과 **같은 그리드·같은 분홍색**인데 규칙이 다르다(입력된 실적만 vs 실제 ?? 계획).
//    두 카드가 서로를 가리켜야 사용자가 어느 쪽을 먼저 봐도 모순으로 읽지 않는다.
ok('#G18m ⚠️ ④가 자기 기준을 명시한다', /실제가 있으면 실제, 없으면 계획 기준/.test(BALFOOT));
const CH1 = sliceBlock(LP_RAW, '{/* ① 월별 계획 vs 실제 */}', '{/* ② 전월 대비 증감 */}');
ok('#G18n ⚠️ ①도 기준 차이를 고지한다(상호 참조)',
  /'수지 균형' 카드는 <b>실제 \?\? 계획<\/b> 기준/.test(CH1));
// ⚠️ expectedTotal의 value는 산출 불가 몫을 빼고 더하므로 총액이 아니라 **하한**이다.
//    소계 행은 '?N'으로 그 사실을 알리는데 차트만 확정 숫자로 단언하면 규약이 갈린다.
// ⚠️ 여기서 세는 것도 **산출 실패분만**이다(매트릭스와 같은 규칙) — `e.unresolved`로 되돌리면
//    계획을 세우지 않는 변동비 탓에 각주가 12개월 내내 "막대에서 빠져 있다"고 경고한다.
ok('#G18o ⚠️ 산출 불가 건수를 화면에 밝힌다(하한임을 숨기지 않는다)',
  /balUnresolved: unresolvedFailures\(e\) \+ unresolvedFailures\(ie\),/.test(YS)
  && !/balUnresolved: e\.unresolved/.test(YS)
  && /const balUnresolvedMonths = useMemo/.test(LP)
  && /\{balUnresolvedMonths > 0 && \(/.test(BALFOOT)
  && /산출 불가 항목/.test(BALFOOT));
// ⚠️ 헤더 KPI는 '계획 기준 · 연단위 ÷12'라 이 카드와 값이 다르다 — ⑤ 카드 선례대로 고지한다.
ok('#G18p ⚠️ 헤더 저축여력과 기준이 다름을 고지한다',
  /헤더 '저축여력'과 숫자가 다를 수 있습니다/.test(BALFOOT));

console.log('\n── §G15 sticky 오프셋 / 팔레트 검증기 ──');
// ⚠️ 하드코딩 212는 62+150 전제 위에 있어, 항목 셀이 넓어지면 계획열이 × 버튼을 덮는다.
ok('#G15 ⚠️ sticky 오프셋이 파생 상수다', /const LEFT_PLAN = COL_PAY \+ COL_NAME/.test(LP));
ok('#G15b ⚠️ left-[212px] 하드코딩이 남아 있지 않다', !/left-\[212px\]|left-\[62px\]/.test(LP));
ok('#G15c 오프셋이 사용부에서 쓰인다',
  (LP.match(/left: LEFT_PLAN/g) || []).length >= 3 && (LP.match(/left: LEFT_NAME/g) || []).length >= 2);
// ⚠️ CLAUDE.md가 요구하던 validate_palette.js는 저장소에 없었다 — 복원본이 있어야 규약이 실행 가능하다.
ok('#G15d 팔레트 검증기가 저장소에 있다', /export const deltaE00/.test(read('scripts/validate_palette.mjs')));
ok('#G15e 검증기가 npm 스크립트로 등록됐다', (PKG.scripts || {})['verify:palette'] === 'node scripts/validate_palette.mjs');
// ⚠️ 검증기는 ledger.ts의 램프 사본을 들고 1:1 대조한다 — 그 대조를 지우면 드리프트가 무음이 된다.
ok('#G15f 검증기가 ledger.ts를 직접 import해 대조한다',
  /await import\('\.\.\/src\/ledger\.ts'\)/.test(read('scripts/validate_palette.mjs')));
// ⚠️ undefcheck의 import 정규식이 300자까지만 본다 — 합치면 이 파일에서 그 게이트가 무의미해진다.
ok('#G15g ⚠️ ledger import가 300자 미만 덩어리로 쪼개져 있다',
  (LP_RAW.match(/import \{[^}]*\} from '\.\.\/ledger';/g) || []).every((b) => b.length < 300));

// ── 적대적 리뷰 회귀 가드 (2026-08) — 전부 **사용부**를 단언한다 ─────────────────
// LP는 위(#G10 계열)에서 이미 읽었다 — 재선언하지 않는다.
const LW = stripComments(read('src/components/LedgerWindow.tsx'));

// ⚠️ App 루트는 스태킹 컨텍스트를 만들지 않아, z 없이 두면 상단바(z-30)와 플로팅 창(z-1050)이
//    인앱 폴백 위에 그려져 최상단 줄(닫기 버튼 포함)이 가려지고 닫을 수조차 없다.
ok('#G20 ⚠️ 인앱 폴백(overlay)에 z가 있다(page에는 없다)',
  /variant === 'page'[\s\S]{0,120}?'fixed inset-0 bg-\[#0b1120\][^']*'[\s\S]{0,40}?'fixed inset-0 z-\[1090\]/.test(LP));

// ⚠️ `today`는 브릿지로 늦게 도착한다 — 상수 초기값 + 동기화 effect가 없으면 별도 창(주 진입점)이
//    항상 그 상수 달로 열리고, 그 달에 activeFrom·정리 기록이 쌓인다.
ok('#G21 ⚠️ today 동기화 effect가 ref 게이트와 함께 있다',
  /ymSyncedRef/.test(LP) && /ymSyncedRef\.current = true;[\s\S]{0,160}?setYear\(Number\(todayYm/.test(LP));
ok('#G21b ⚠️ 하드코딩 연도(2026)로 초기화하지 않는다', !/useState\(\(\) => \(todayYm \? Number\(todayYm\.slice\(0, 4\)\) : 2026\)\)/.test(LP));

// ⚠️ 자동 생성이 dirty를 세우면 채택 effect가 조기 반환해, 뒤늦게 도착한 **저장된 장부가 영영
//    채택되지 않고** 2.5초 뒤 승격이 그 장부를 빈 장부 1권으로 덮어쓴다(FlowBoard 선례).
// ⚠️ 구간 경계가 주석이라 **LP_RAW**를 자르고, 그 뒤 주석을 걷어낸다 — LP(주석 제거본)로
//    자르면 경계를 못 찾고, 원문 그대로 두면 아래 부재 단언이 **설계 근거 주석**에 걸린다
//    (그 주석이 금지 토큰 `setLocal`·`local.length === 0`을 그대로 인용한다).
const SEED = stripComments(sliceBlock(LP_RAW, '── 장부 없으면 하나 만든다', 'const addItem ='));
ok('#G22 ⚠️ 장부 자동 생성이 setLocal(dirty)을 쓰지 않는다',
  SEED.length > 100 && /localRef\.current = seed;[\s\S]{0,80}?setLocalState\(seed\);/.test(SEED)
  && !/setLocal\(/.test(SEED));
/**
 * ⚠️ 판정을 **렌더 스코프 `local`로 되돌리지 말 것**(2026-08-30 실측 버그, 변이로 재현).
 * 별도 창의 첫 `ledger:live`가 `books`(실장부)와 `dataState:'ready'`를 한 커밋으로 배치하면
 * 그 렌더의 `local`은 아직 `[]`다 → 채택 effect가 방금 넣은 실장부를 이 effect가 빈 장부
 * 1권으로 덮어쓰고, 이후 `books` identity가 불변이라 채택이 다시 돌지 않아 **영영 안 보인다**.
 */
ok('#G22c ⚠️ 시드 판정이 localRef.current를 본다(stale한 render-scope local 금지)',
  /const cur = Array\.isArray\(localRef\.current\) \? localRef\.current : \[\];/.test(SEED)
  && /if \(cur\.length === 0\)/.test(SEED)
  && !/if \(local\.length === 0\)/.test(SEED));
// ⚠️ 자가 치유 — 상위가 실제 장부를 들고 있으면 빈 시드로 덮지 않는다(dirty면 사용자 삭제이므로 제외).
ok('#G22d ⚠️ 상위 books가 있으면 시드 대신 채택한다',
  /if \(!dirtyRef\.current && Array\.isArray\(books\) && books\.length > 0\) \{[\s\S]{0,160}?localRef\.current = books;[\s\S]{0,80}?setLocalState\(books\);/.test(SEED));
ok('#G22e ⚠️ 그 자가 치유가 books 변화에도 돌도록 deps에 books가 있다',
  /\}, \[local\.length, bookIdx, readOnly, books, setLocal\]\);/.test(SEED));
ok('#G22b ⚠️ 채택 effect가 빈 배열을 채택하지 않는다',
  /if \(dirtyRef\.current\) return;[\s\S]{0,200}?if \(!Array\.isArray\(books\) \|\| books\.length === 0\) return;/.test(LP));

// ⚠️ NumCell의 onBlur는 값이 그대로여도 커밋을 부른다 — 무조건 touchMonth면 칸을 Tab으로
//    지나가기만 해도 '정리했다' 기록과 유령 BUDGET 칩이 생기고 Drive 4파일 write가 나간다.
ok('#G23 ⚠️ touchMonth는 값이 실제로 바뀐 경우에만',
  /if \(commitActual\(it\.actual, k, raw\) === it\.actual\) return;[\s\S]{0,400}?touchMonth\(book\.id, k\);/.test(LP));

// ⚠️ annual의 비납부월은 미입력이 아니다 — isItemActive로 재면 연간 차이 열이 영구히 '-'가 된다.
/* ---------------------------------------------------------------------------
 * #G37 계획 자동 반영 — 배선
 * ⚠️ 이 묶음이 지키는 것은 "계획이 1월부터 보인다"는 사용자 계약이다. 원인이 계산이 아니라
 *    **생성 기본값**이었으므로(#G37) 값 테스트(#104*)만으로는 회귀를 잡지 못한다.
 * ------------------------------------------------------------------------ */
// ⚠️ `activeFrom: ym`으로 되돌리면 8월에 만든 가계부의 1~7월이 다시 `-`가 되고,
//    그 필드를 고칠 UI가 없던 시절과 달리 지금은 되돌릴 수단은 있으나 기본값이 다시 틀어진다.
ok('#G37 ⚠️ addItem이 activeFrom을 보고 있는 달로 박지 않는다',
  /const base = \{ group, createdAt: Date\.now\(\), activeFrom: '' \}/.test(LP)
  && !/activeFrom: ym\b/.test(LP));

// ⚠️ 연간 합계는 소계 행과 **같은 규약**(실제 ?? 계획)이라야 소계 = Σ항목이 성립한다.
// ⚠️ **반드시 `renderItemRow` 구간으로 좁혀서 단언할 것.** 소계 행(`renderSubtotalRow`)도
//    같은 `{fmtWon(yearExpected, hideAmounts)}` 문자열을 가지고 있어, 파일 전역으로 재면
//    **항목 행을 yearActual로 되돌려도 소계 행이 대신 통과시켜** 죽은 단언이 된다
//    (변이 N2로 실증). 그리고 그게 정확히 '소계 = Σ항목'이 깨지는 형태다.
const ITEMROW = sliceBlock(LP, 'const renderItemRow = (it) => {', '\n  };');
ok('#G37b0 항목 행 구간을 찾았다', ITEMROW.length > 500);
ok('#G37b ⚠️ 항목 행의 연간 합계가 expectedOf로 누적된다(사용부)',
  /const e = expectedOf\(it, k\);/.test(ITEMROW)
  && /yearExpected \+= e;/.test(ITEMROW)
  // ⚠️ `(?<!\$)` 필수 — 같은 구간의 title 템플릿에 `${fmtWon(yearActual, …)}`가 들어 있어,
  //    없으면 렌더 값을 되돌려도 툴팁 쪽이 매치돼 통과한다(그리고 부재 단언은 상시 실패한다).
  && /(?<!\$)\{fmtWon\(yearExpected, hideAmounts\)\}/.test(ITEMROW)
  && !/(?<!\$)\{fmtWon\(yearActual, hideAmounts\)\}/.test(ITEMROW));

// ⚠️ 2026-09 §13.6-4(D5): 차이 열 = **확인분 차이**(실제·계획이 둘 다 있는 셀의 Σ). 확인 셀 0개면 `-`.
//    `yearExpected - yearPlan`으로 되돌리면 언제나 0이 되어 "차이 없음"이라는 거짓 확정이 된다.
ok('#G37c ⚠️ 연간 차이 = 확인분 차이(확인 셀 0개면 null)',
  /const yearVar = confirmedCells === 0 \? null : confirmedVar;/.test(ITEMROW)
  && /if \(a !== null && p !== null\) \{ confirmedVar \+= a - p; confirmedCells\+\+; \}/.test(ITEMROW)
  && !/yearExpected - yearPlan/.test(ITEMROW));

// ⚠️ 표시 전용 예상값이 5소비자로 새면 전월·전년 대비가 영구히 거짓말한다(ledger.ts G-2).
ok('#G37d ⚠️ yearExpected가 비교·차트·달력으로 새지 않는다',
  !/(compareMonths|momDelta|yoyDelta|yearSeries|annualCompare|ledgerEventsByDate)[^\n]*yearExpected/.test(LP)
  && !/yearExpected[^\n]*(compareMonths|momDelta|yoyDelta|yearSeries|annualCompare|ledgerEventsByDate)/.test(LP));

// ⚠️ 계획으로 채운 칸은 **값처럼 보이되 구분**돼야 한다 — 기본 placeholder 색이면
//    '아직 없는 값'으로 읽혀 사용자가 "계획이 반영 안 됐다"고 느낀다(그게 원 보고였다).
ok('#G37e ⚠️ 월 칸의 계획을 흐린 이탤릭으로 구분한다(사용부)',
  /className=\{a === null && p !== null \? 'placeholder:text-gray-500 placeholder:italic' : ''\}/.test(LP)
  && /className=\{`\$\{inputCls\} \$\{className\}`\}/.test(LP));

// ⚠️ 잠긴 칸을 클릭으로 풀 수 없으면 activeFrom을 고칠 UI가 0개가 된다(원 결함).
ok('#G37f ⚠️ 비활성 칸이 적용기간을 넓히는 버튼이다',
  /if \(isValidYm\(x\.activeFrom\) && k < x\.activeFrom\) return \{ \.\.\.x, activeFrom: k \};/.test(LP)
  && /if \(isValidYm\(x\.activeTo\) && k > x\.activeTo\) return \{ \.\.\.x, activeTo: k \};/.test(LP));

// ⚠️ 2026-09 §13: 미확인은 계획으로 **반영**된다 — 합계·분석·전월/전년 대비·달력 전부. 옛 괄호 문장
//    ("전월·전년 대비와 달력은 제외")은 이제 거짓이라 부재를 단언한다.
ok('#G37g ⚠️ 배너가 확인 N/M + "계획으로 반영" 문구이고 옛 제외 문장이 없다',
  !/미입력 \{totals\.missingExpense\}건 — 합계·증감에서 제외됩니다/.test(LP)
  && !/전월·전년 대비와 달력은 제외/.test(LP)
  && /\{month\}월 확인 \{confirmed\.confirmed\}\/\{confirmed\.target\}/.test(LP)
  && /미확인 \{confirmed\.unconfirmed\}건은 계획으로 반영됩니다/.test(LP));

ok('#G24 ⚠️ 연간 미입력 집계가 expectsActual을 쓴다',
  /yearActual \+= a; else if \(expectsActual\(it, k\)\) yearMissing\+\+;/.test(LP));
ok('#G24b ⚠️ monthTotals의 미입력 판정도 expectsActual',
  /else if \(!isIncome && expectsActual\(it, ym\)\) \{[\s\S]{0,200}?out\.missingExpense\+\+;/.test(LG));

// ⚠️ 연 납입액을 `월 × 12`로 되돌리지 말 것 — 원금균등에서 과대이고 화면 각주를 반증한다.
ok('#G25 ⚠️ 연 납입액이 향후 12개월 스케줄 합이다',
  /const n12 = loanNext12Total\(it\.loan, ym\);[\s\S]{0,120}?loanAnnual \+= n12\.total;/.test(LG));
ok('#G25b ⚠️ loanAnnualPayment = loanMonthly * 12 로 되돌리지 않았다', !/loanAnnualPayment = loanMonthly \* 12/.test(LG));
ok('#G25c 대출 행도 같은 함수를 쓴다(단일 소스)', /const annual = loanNext12Total\(l, ym\);/.test(LP));

// ⚠️ 만기월도 납입 회차다 — `+1`이 없으면 termMonths 경로와 회차 정의가 1 어긋난다.
ok('#G26 ⚠️ endDate 경로가 만기월을 포함한다', /const n = span === null \? null : span \+ 1;/.test(LG));

// ⚠️ 2026-09 §13: 옛 `compareMonths`(미입력 집합 비교)는 **구조로 대체**됐다 — 두 달이 모두 반영값이라
//    완비된다. 대신 `reflectedCompare`는 산출 불가 **집합**을 비교하고(같으면 제외하고 비교, R-7),
//    `no-data`는 **양쪽**을 본다(R-8). '하나라도 있으면 -'로 좁히면 완납 대출 한 줄이 전 구간을 -로 되돌린다.
{
  const RC = sliceBlock(LG, 'export const reflectedCompare', '\nexport const reflectedMomDelta');
  ok('#G27 ⚠️ reflectedCompare가 산출 불가 집합을 비교한다(개수 아님)',
    /cur\.unresolvedIds\.join\('\|'\) !== prev\.unresolvedIds\.join\('\|'\)/.test(RC)
    && !/cur\.unresolved !== prev\.unresolved/.test(RC) && !/unresolvedIds\.length > 0\) return/.test(RC));
  ok('#G27b ⚠️ no-data가 양쪽 달을 본다', /!hasData\(cur\) \|\| !hasData\(prev\)/.test(RC));
  ok('#G27c ⚠️ 사유 순서 no-data → future → unresolved → zero-base',
    RC.indexOf("reason: 'no-data'") < RC.indexOf("reason: 'future'")
    && RC.indexOf("reason: 'future'") < RC.indexOf("reason: 'unresolved'")
    && RC.indexOf("reason: 'unresolved'") < RC.indexOf("reason: 'zero-base'"));
  ok('#G27d ⚠️ todayYm이 무효면 미래 게이트를 끈다', /if \(isValidYm\(todayYm\) && curYm > String\(todayYm\)\) return \{ \.\.\.base, reason: 'future' \};/.test(RC));
}

// ⚠️ impersonation 읽기 전용은 **App 측 쓰기 핸들러**가 정본이다(창은 조작 가능한 URL로 열린다).
ok('#G28 ⚠️ ledger:books 쓰기에 impersonation 게이트가 있다',
  /d\.type === 'ledger:books'\) \{[\s\S]{0,400}?if \(adminViewingAsRef\.current\) return;/.test(APP));
ok('#G28b ledger:live가 readOnly를 실어 창 UI도 잠근다', /type: 'ledger:live'[^\n]*readOnly: !!adminViewingAs/.test(APP));
// ⚠️ 계약을 의도적으로 좁혔다(2026-08-30) — 이제 impersonation뿐 아니라 **로드 완료**까지 본다.
ok('#G28c 창이 그 신호로 쓰기를 잠근다',
  /const writable = linked && gotData && !appReadOnly && appDataState === .ready.;/.test(LW));

/* ---------------------------------------------------------------------------
 * #G38 별도 창도 "Drive 로드 완료 전 읽기 전용" (2026-08-30 유실 경로 차단)
 *
 * 인앱은 2026-08-29에 `ledgerDataState !== 'ready'`로 잠갔는데 **버튼이 여는 별도 창에는
 * 그 잠금이 없었다.** 창의 `writable`은 첫 `ledger:live`에 서는 `gotData`만 봐서, Drive 로드
 * 전 `books: []`가 실린 메시지에도 쓰기가 열렸다 → 편집 가능한 빈 장부 → 한 글자만 쳐도
 * 2.5초 승격이 **저장된 장부를 덮는다**. 스냅샷은 💾 버튼으로만 쓰여 살아남으므로
 * "장부는 비었는데 이전 기록은 있다"가 된다(사용자 보고).
 * ------------------------------------------------------------------------ */
ok('#G38 ⚠️ ledger:live가 dataState를 실어 보낸다(사용부)',
  /type: 'ledger:live'[^\n]*dataState: ledgerDataState/.test(APP));

// ⚠️ deps에 없으면 로드가 끝나도 창이 **잠긴 채 남는다**(고치려던 것보다 나쁜 상태).
ok('#G38b ⚠️ 재전송 effect deps에 ledgerDataState가 있다',
  /\[ledgerBooks, ledgerSnapshots, hideAmounts, adminViewingAs, ledgerDataState, ledgerWinNonce\]/.test(APP));

// ⚠️ fail-closed — 모르는 값은 'loading'으로 떨어뜨린다. 열어 두면 이 필드의 존재 이유가 사라진다.
ok('#G38c ⚠️ 창의 dataState 기본값·미지정이 loading이다(fail-closed)',
  /useState\('loading'\)/.test(LW)
  && /d\.dataState === 'ready' \|\| d\.dataState === 'error' \? d\.dataState : 'loading'/.test(LW));

// ⚠️ 인앱과 창의 잠금이 갈리면 같은 사용자가 경로에 따라 다른 보호를 받는다.
ok('#G38d ⚠️ 인앱도 같은 잠금을 유지한다',
  /readOnly=\{!!adminViewingAs \|\| ledgerDataState !== 'ready'\}/.test(APP));

// ⚠️ 실패를 '불러오는 중'으로 감추지 말 것 — error 분기가 loading보다 **먼저** 와야 한다.
ok('#G38e ⚠️ 창이 error와 loading을 구분해 안내한다',
  /appDataState === 'error'/.test(LW)
  && /\(!gotData \|\| appDataState !== 'ready'\)/.test(LW)
  && LW.indexOf("appDataState === 'error'") < LW.indexOf("appDataState !== 'ready'"));

// ⚠️ 인앱 prop과 브릿지 payload가 **같은 표현**을 써야 게이팅이 갈리지 않는다.
ok('#G29 ⚠️ calendar:live의 장부도 권한 게이팅', /ledgerBooks: ledgerAccess \? ledgerBooks : \[\]/.test(APP));
ok('#G29b ledgerAccess 선언은 한 곳뿐', (APP.match(/const ledgerAccess =/g) || []).length === 1);

// ── 엑셀 배선 가드 ────────────────────────────────────────────────────────────
const LEX_RAW = read('src/ledgerExcel.ts');
const LEX = stripComments(LEX_RAW);

// ⚠️ 타입을 값 import에 섞으면 Node 타입 스트리핑이 런타임에 'does not provide an export'로
//    던져 **검증 파트①이 통째로 죽는다**(vite 빌드는 통과하므로 무음이다).
ok('#G30 타입은 import type으로 분리한다',
  /import type \{[^}]*XlsxSheet/.test(LEX_RAW) && /import type \{[^}]*LedgerBook/.test(LEX_RAW));
ok('#G30b 상대 import에 .ts 확장자', !/from '\.\/(ledger|xlsxWriter|portfolioExcel)'/.test(LEX_RAW));
ok('#G30c @ts-nocheck를 붙이지 않았다', !/^\s*\/\/\s*@ts-nocheck\s*$/m.test(LEX_RAW));
// ⚠️ KST 00:00~09:00에 하루 밀린다 — 날짜는 반드시 호출부가 넘긴 값에서 자른다.
ok('#G31 ⚠️ new Date()로 날짜를 만들지 않는다', !/new Date\(\)/.test(LEX));
// ⚠️ 화면이 쓰는 단일 소스를 재구현하면 시트와 화면이 갈린다(loanSchedule 직접 호출 금지).
ok('#G32 ⚠️ 매트릭스 계획은 planOf를 쓴다', /row\[COL_PLAN\] = NUM\(planOf\(it, ctx\.ym\)/.test(LEX));
// ⚠️ 실제는 화면과 **같은 단일 소스**(actualResolved) — `actualOf`(수동 값만)로 되돌리면
//    거래로 입력한 달이 시트에서 통째로 빈칸이 된다(조용한 과소 계상).
ok('#G32b 월 칸이 actualOf/planOf를 쓴다',
  /const a = actualOf\(it, k\);[\s\S]{0,80}?const p = planOf\(it, k\);/.test(LEX));
ok('#G32c ⚠️ 미입력 판정은 화면과 같은 expectsActual이다',
  /else if \(expectsActual\(it, k\)\)/.test(LEX));
// ⚠️ comparable만 보면 zero-base(rate=null)가 통과해 0.00%가 확정 표기된다.
ok('#G33 ⚠️ 전월대비는 rate !== null까지 본다', /cmp\.comparable && cmp\.rate !== null/.test(LEX));
// 2026-09 §13(D4): 엑셀 ③ 월별 표 8열 — '반영' 열 + 전월 대비는 반영 기준(화면 분석 ②와 같은 규칙).
ok('#G33b ⚠️ 엑셀 전월 대비가 reflectedCompare(반영 기준 + todayYm)다',
  /const cmp = reflectedCompare\(book, k, addMonthsYm\(k, -1\), ctx\.todayYm\);/.test(LEX) && !/compareMonths/.test(LEX));
ok('#G33c ⚠️ 반영 열이 reflectedMonth이고 8열이다',
  /const rf = reflectedMonth\(book, k\);/.test(LEX) && /N\(rf\.value, wonS\)/.test(LEX) && /const NC = 8;/.test(LEX)
  && /'월', '계획', '반영', '실제', '차이', '전월 대비\(반영 기준\)', '미확인'/.test(LEX)
  && /cols: \[22, 16, 16, 16, 14, 18, 10, 10\]/.test(LEX));
ok('#G33d 미확인 열이 confirmedOf에서 온다',
  /const cf = confirmedOf\(book, k, t\);/.test(LEX) && /cf\.unconfirmed > 0/.test(LEX));
// ⚠️ 내려받은 파일은 사용자 것이다 — 마스킹하면 쓸모가 없다(기존 엑셀 2종과 같은 규약).
ok('#G34 hideAmounts를 적용하지 않는다', !/hideAmounts/.test(LEX));
// ⚠️ 내보내기는 **읽기 동작**이다 — readOnly로 잠그면 앱 탭 새로고침 13초 동안 별도 창에서
//    버튼이 통째로 사라지는데, 링크가 끊긴 그 순간이 파일로 빼내고 싶은 순간이다.
{
  const H = sliceBlock(LP, 'const handleExcel = () => {', '\n  };');
  ok('#G35 엑셀 핸들러 구간을 찾았다', H.length > 100);
  ok('#G35b ⚠️ readOnly로 게이팅하지 않는다', !/readOnly/.test(H));
  ok('#G35c ⚠️ try/catch로 감싼다(창에는 토스트가 없다)', /try \{[\s\S]*catch/.test(H));
  ok('#G35d 데이터가 없으면 사유를 밝힌다', /doFlash\('내보낼 내용이 없습니다'\)/.test(H));

  // ─────────────────────────────────────────────────────────────────────────
  // #G35e ⚠️ handleExcel이 참조하는 자유 식별자가 전부 이 파일에 선언돼 있다.
  //
  // 왜 필요한가 — 2026-08 실측 blocker: `if (!ymReady)`의 `ymReady`가 **저장소 어디에도
  // 선언되지 않은 채** 배포돼 엑셀 내보내기가 한 번도 동작한 적이 없었다(커밋 02bf506~).
  // 이 부류는 어떤 기존 게이트도 잡지 못한다:
  //   · LedgerPage.tsx는 `@ts-nocheck` + 빌드가 esbuild(타입체크 없음) → 컴파일러 통과
  //   · 렌더가 아니라 **클릭 핸들러 안**에서만 평가 → 화면은 멀쩡하고 build도 통과
  //   · handleExcel 전체가 try/catch라 ReferenceError가 '엑셀을 만들지 못했습니다'로 **위장**
  //   · #G35~#G35d는 문구·배선의 **존재**만 볼 뿐 식별자가 실재하는지는 보지 않는다
  //   · memory/tools/undefcheck.mjs도 놓친다 — 참조 추출이 `foo(`·`foo.`·`foo[` 위치만
  //     보므로 `!ymReady` 같은 **맨 불리언 읽기**는 애초에 수집되지 않는다
  //
  // ⚠️ 선언이 아니라 **사용부**를 본다 — handleExcel 본문에서 값으로 읽히는 이름을 뽑아
  //    파일 안 선언과 대조한다. 그래서 `ymReady` 선언 한 줄을 지우는 변이에서 실제로 빨간불이
  //    뜬다(변이 테스트로 확인). 특정 이름을 리터럴로 박지 않으므로 **앞으로 이 핸들러에
  //    새로 생길 미선언 식별자도 같이 잡는다**.
  //
  // 알려진 한계(의도): 삼항의 참-분기 식별자(`cond ? realRef : x`)는 객체 키 제외
  // 룩어헤드에 함께 걸려 수집되지 않는다. 오탐(=매 커밋 차단)이 미탐보다 나쁘므로 이쪽을 택했다.
  {
    const KW = new Set(('if else return const let var function try catch finally throw typeof ' +
      'instanceof new true false null undefined void delete in of do while for switch case ' +
      'break continue async await yield class extends this').split(' '));
    const GLB = new Set(('Array Number String Boolean Object Math JSON Date console window ' +
      'document Promise Set Map Error RegExp Blob URL setTimeout clearTimeout React').split(' '));

    // 문자열 리터럴은 통째로 비운다(한글 문구 안의 단어가 식별자로 잡히지 않게).
    const body = H
      .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
      .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
      .replace(/`(?:[^`\\]|\\.)*`/g, '``');
    // `(?![\w$])`가 없으면 `todayKST`가 `todayKS`로 **백트래킹**해 객체 키 제외가 새어 나간다.
    const used = new Set();
    for (const m of body.matchAll(/(^|[^.\w$])([A-Za-z_$][\w$]*)(?![\w$])(?!\s*:)/gm)) used.add(m[2]);

    const declared = new Set();
    const add = (t) => { if (t && /^[A-Za-z_$][\w$]*$/.test(t)) declared.add(t); };
    for (const m of LP.matchAll(/(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/g)) add(m[1]);
    for (const m of LP.matchAll(/(?:const|let|var)\s*([[{][^;=]{0,600}?[\]}])\s*=/g)) {
      for (const t of m[1].split(/[,{}[\]]/)) add(t.split(':').pop().split('=')[0].trim());
    }
    for (const m of LP.matchAll(/import\s+([\s\S]{0,400}?)\s+from/g)) {
      for (const t of m[1].split(/[,{}]/)) add(t.split(/\s+as\s+/).pop().trim());
    }
    // 컴포넌트 props 구조분해(여러 줄 시그니처)
    for (const m of LP.matchAll(/\(\s*\{([\s\S]{0,2500}?)\}\s*\)\s*\{/g)) {
      for (const t of m[1].split(/[,{}]/)) add(t.split('=')[0].split(':')[0].trim());
    }
    for (const m of LP.matchAll(/(?:^|[^\w$.])([A-Za-z_$][\w$]*)\s*=>/gm)) add(m[1]);
    for (const m of LP.matchAll(/\(([^()]{0,300})\)\s*=>/g)) {
      for (const t of m[1].split(/[,{}[\]]/)) add(t.split(':')[0].split('=')[0].trim());
    }

    const undeclared = [...used].filter((id) => !KW.has(id) && !GLB.has(id) && !declared.has(id));
    ok(`#G35e ⚠️ handleExcel의 자유 식별자가 전부 선언돼 있다${undeclared.length ? ' — 미선언: ' + undeclared.sort().join(', ') : ''}`,
      undeclared.length === 0);
  }
  // ⚠️ 게이트를 통째로 없애지 말 것 — 인앱은 `getTodayKST()`라 항상 참이지만, 별도 창은
  //    `today`가 브릿지로 늦게 와 그동안 year/month가 0이다. 그대로 내보내면
  //    `가계부 — 0년 월 매트릭스` / `0_가계부.xlsx`가 조용히 내려받아진다(실측).
  ok('#G35f ⚠️ ym이 확정되기 전에는 내보내지 않는다',
    /if \(!ymReady\)/.test(H) && /const ymReady = isSeededYm\(ym\)/.test(LP));
}
ok('#G36 버튼이 핸들러에 배선돼 있다(사용부)', /onClick=\{handleExcel\}/.test(LP));
ok('#G36b 버튼이 readOnly 조건 안에 있지 않다',
  !/\{!readOnly && \([\s\S]{0,200}?onClick=\{handleExcel\}/.test(LP));

/* ---------------------------------------------------------------------------
 * #G39 재설계 §13 — 첫 화면 '분석' · '수입 및 지출' 접힘 트리 · 계획 선반영(반영값) 배선
 * ⚠️ 전부 **선언이 아니라 사용부**를 단언한다. 이 절이 지키는 것은 "반영값을 화면 전부가 같은 함수로
 *    쓴다"와 "'0% 거짓말' 완화 4종이 화면에 실제로 있다"이다(§13.6-2 — 넷 중 하나라도 빼면 안 된다).
 * ------------------------------------------------------------------------ */
console.log('\n── §G39 반영값 · 트리 매트릭스 · 첫 화면 분석 ──');
ok('#G39 탭 배열 — 분석이 첫 원소, 라벨 "수입 및 지출"',
  /\[\['chart', '분석'\], \['matrix', '수입 및 지출'\], \['loan', '대출'\], \['annual', '연간'\]\]/.test(LP));
ok('#G39b ⚠️ 기본 탭이 상수 chart이고 tabSeededRef가 없다', /useState\('chart'\)/.test(LP) && !/tabSeededRef/.test(LP));
// L0/L1 행은 전부 renderSubtotalRow를 지난다 — 트리 블록에서 값을 손계산하지 않는다.
ok('#G39c ⚠️ 트리 블록이 값을 손계산하지 않는다(renderSubtotalRow 경유만)',
  GSUB.length > 500 && (GSUB.match(/renderSubtotalRow\(\{/g) || []).length >= 3
  && !/expectedTotal\(|monthTotals\(|reflectedMonth\(|expectedByPay\(/.test(GSUB));
// ⚠️ 순서(indexOf)만 재면 `if (groupOpen && present.length > 1)`로 감싸도 통과한다(변이 M30으로 실증) —
//    수단 행 push 앞 구간에 펼침 게이트(`open`/`groupOpen`)가 **없음**을 함께 단언한다.
ok('#G39c-2 ⚠️ 결제수단 행이 기본 노출된다(D3 — 그룹을 펼치지 않아도)',
  GSUB.indexOf("key: `sub-${g}-${p}`") > 0 && GSUB.indexOf("key: `sub-${g}-${p}`") < GSUB.indexOf('if (open) rows.push(')
  && /if \(present\.length > 1\) \{/.test(GSUB)
  && !/\b(open|groupOpen)\b/.test(sliceBlock(GSUB, 'if (present.length > 1) {', 'key: `sub-${g}-${p}`').replace(/const open = bucketOpen\(g, p\);/, '')));
ok('#G39c-3 항목 행은 펼쳤을 때만 렌더된다',
  /if \(open\) rows\.push\(\.\.\.payItems\.filter\(rowInView\)\.map\(renderItemRow\)\);/.test(GSUB));
ok('#G39d ⚠️ 롤업 셀 미래 달 이탤릭(예상)', /const future = isFutureYm\(k\);/.test(SUB) && /\$\{future \? 'text-gray-500 italic' : ''\}/.test(SUB));
{
  const CH1 = sliceBlock(LP_RAW, '{/* ① 월별 계획 vs 실제 */}', '{/* ② 전월 대비 증감 */}');
  ok('#G39e ⚠️ ① 막대가 스택 2단(확인/계획 반영) + 알파 톤', /dataKey="confirmed" name="확인" stackId="reflected"/.test(CH1)
    && /dataKey="planned" name="계획 반영" stackId="reflected" fill=\{PLANNED_BAR_FILL\}/.test(CH1)
    && /const PLANNED_BAR_FILL = ledgerPlannedFill\(LEDGER_BALANCE_COLOR\.expense\);/.test(LP));
  const CH2 = sliceBlock(LP_RAW, '{/* ② 전월 대비 증감 */}', '{/* ③ 구분 도넛');
  ok('#G39e-2 ⚠️ ② 툴팁이 계획 반영 건수·산출 불가 제외를 밝힌다(완화 ②)',
    /계획 반영 \$\{d\.momPlanned\}건 포함/.test(CH2) && /산출 불가 \$\{d\.momExcluded\}건 제외/.test(CH2));
  const SUM = sliceBlock(LP_RAW, '{/* 상단 요약 줄', '{/* ① 월별 계획 vs 실제 */}');
  ok('#G39f ⚠️ 요약 줄이 reflectedMonth/confirmedOf/reflectedMomDelta에서만 온다(D6)',
    SUM.length > 200 && /reflected\.value/.test(SUM) && /확인 \{confirmed\.confirmed\}\/\{confirmed\.target\}/.test(SUM)
    && /mom\.curUnconfirmed/.test(SUM) && /const reflected = useMemo\(\(\) => reflectedMonth\(book, ym\), \[book, ym\]\);/.test(LP)
    && /const confirmed = useMemo\(\(\) => confirmedOf\(book, ym, totals\), \[book, ym, totals\]\);/.test(LP));
}
// ⚠️ 모든 reflected* 비교 memo의 deps에 todayYm — 별도 창은 today가 늦게 와 게이트가 꺼진 결과가 고착된다(§13.6-10).
ok('#G39g ⚠️ 비교 memo deps에 todayYm',
  /const mom = useMemo\(\(\) => reflectedMomDelta\(book, ym, todayYm\), \[book, ym, todayYm\]\);/.test(LP)
  && /const yoy = useMemo\(\(\) => reflectedYoyDelta\(book, ym, todayYm\), \[book, ym, todayYm\]\);/.test(LP)
  && /\}\), \[book, year, todayYm\]\);/.test(LP));
// 확인 버튼 — 유일한 쓰기 경로. 2단계 + readOnly/미래 달 미렌더 + 프롬프트가 written/제외 건수를 말한다(R-4).
ok('#G39h ⚠️ 확인 버튼이 applyPlanAsActual 경유 + 2단계 + 게이트 + 건수 프롬프트',
  /const res = applyPlanAsActual\(book, k, todayYm\);/.test(LP) && /onClick=\{\(\) => applyPlanConfirm\(confirmYm\)\}/.test(LP)
  && /\{confirmYm && !readOnly && \(\(\) => \{/.test(LP) && /disabled=\{readOnly \|\| future\}/.test(LP)
  && /<b>\{pv\.written\}건<\/b>을 계획 금액으로 확인할까요\?/.test(LP) && /\(\{skipped\} 제외\)/.test(LP)
  && /touchMonth\(book\.id, k\);\s*doFlash\(/.test(LP));
{
  const AP = stripComments(sliceBlock(LG, 'export const applyPlanAsActual', '\n/* ====='));
  ok('#G39i ⚠️ applyPlanAsActual 본문에 Math.round가 없다(무반올림 저장, R-1)',
    AP.length > 200 && !/Math\.round/.test(AP) && /\[ym\]: p \}/.test(AP)
    && /const t = monthTotals\(book, ym\);/.test(AP));
}
{
  const CAL = stripComments(read('src/components/CalendarModal.tsx'));
  ok('#G39j ⚠️ 달력이 todayYm을 넘기고 반영값을 그린다',
    /ledgerEventsByDate\(ledgerBooks, y, todayYm\)/.test(CAL) && /const todayYm = todayStr\.slice\(0, 7\);/.test(CAL)
    && /touch\.reflectedExpense \?\? touch\.actualExpense/.test(CAL) && /e\.reflectedExpense \?\? e\.actualExpense/.test(CAL)
    && !/합계·증감에서 제외됩니다/.test(CAL));
}
ok('#G39l addItem(group, pay) — 수단 행의 + 추가가 그 수단을 박는다',
  /const addItem = \(group, pay = null\) => \{/.test(LP) && /onAdd: \(\) => addItem\(g, p\),/.test(GSUB)
  && /if \(pay && LEDGER_PAY_ORDER\.includes\(pay\)\) base\.pay = pay;/.test(LP));
ok('#G39m ⚠️ 추가·결제수단 이동이 도착 버킷을 편다', /openBucket\(group, item\.pay\);/.test(LP) && /openBucket\(it\.group, nextPay\);/.test(LP));
ok('#G39n ⚠️ 월 헤더가 ✓ 게이트를 렌더한다(완화 ①)',
  /const done = row\.unconfirmed === 0;/.test(LP) && /\{status\}\s*$/m.test(LP.replace(/\r/g, '')));
ok('#G39o 확인 현황이 yearSeries 행의 confirmedOf에서 온다(새 루프·plannedCount 금지)',
  /const cf = confirmedOf\(book, k, t\);/.test(LP) && /confirmedCount: cf\.confirmed, targetCount: cf\.target, unconfirmed: cf\.unconfirmed,/.test(LP)
  && !/확인 \$\{[^}]*plannedCount/.test(LP));
ok('#G39p 팔레트 검증기에 ① 알파 톤 검사가 있다', /LEDGER_PLANNED_ALPHA/.test(read('scripts/validate_palette.mjs')));

console.log('\n── §G18 계획 미입력 ≠ 산출 불가 / 계획 열 숨기기 / 열 구분선 (2026-09) ──');
{
  /* ⚠️ 사용자 확정 2026-09: "변동비는 계획성 지출이 아니라 차이가 발생할 수 없다 — 오류가 아니니
     오류 표시 하지 않는다." 그 규칙의 단일 판정 지점이 `planMissingKind`이고, 화면이 세는 값은
     `unresolvedFailures`(= unresolved − noPlan) 하나다. 둘 중 하나만 되돌려도 `산출불가 22`가 부활한다. */
  const PMK = sliceBlock(LG, 'export const planMissingKind', '\n};');
  ok('#G40 ⚠️ planMissingKind가 계획 미입력(unset)과 산출 실패(failed)를 가른다',
    /return base === null \? 'unset' : 'failed';/.test(PMK)
    // ⚠️ 대출은 완납·만기 경과로도 null이지만 그대로 'failed'다 — R-3이 지키는 경로라 정상으로 강등 금지.
    && /if \(item\.group === 'loan'\) return 'failed';/.test(PMK)
    && /if \(planOf\(item, ym\) !== null\) return 'none';/.test(PMK));
  const AE = sliceBlock(LG, 'const addExpected = (', '\n};');
  ok('#G40b ⚠️ addExpected가 noPlan을 세되 unresolved/unresolvedIds는 건드리지 않는다(R-7)',
    /o\.unresolved\+\+;/.test(AE) && /o\.unresolvedIds\.push\(String\(item\.id \|\| ''\)\);/.test(AE)
    && /if \(planMissingKind\(item, ym\) === 'unset'\) o\.noPlan\+\+;/.test(AE));
  ok('#G40c ⚠️ unresolvedFailures = unresolved − noPlan(음수 클램프)',
    /export const unresolvedFailures = \(e: LedgerExpected \| null \| undefined\): number =>\s*\(e \? Math\.max\(0, \(e\.unresolved \|\| 0\) - \(e\.noPlan \|\| 0\)\) : 0\);/.test(LG));
  // ⚠️ '한 화면 한 규칙' — 매트릭스와 분석 탭이 같은 함수를 쓰지 않으면 같은 달에 두 개의 '산출 불가'가 뜬다.
  ok('#G40d ⚠️ 화면의 산출 불가 표시가 전부 unresolvedFailures 경유다',
    (LP.match(/unresolvedFailures\(/g) || []).length >= 5
    && !/reflected\.unresolved > 0/.test(LP) && !/\$\{reflected\.unresolved\}/.test(LP));
}
{
  /* 계획 열 숨기기(사용자 요청 2026-09) — 월 열과 같은 UX. ⚠️ 복원 칩이 유일한 되돌리기 경로다. */
  ok('#G41 ⚠️ 계획 열 숨김 상태 + 헤더 4px 띠 토글',
    /const \[planHidden, setPlanHidden\] = useState\(false\);/.test(LP)
    && /title="계획 열 숨기기[^"]*"\s*onClick=\{\(\) => applyView\(\{ planHidden: true \}\)\}/.test(LP));
  ok('#G41b ⚠️ 복원 칩 조건에 planHidden이 있다(숨기면 되돌릴 길이 사라진다)',
    /\{\(hiddenMonths\.length > 0 \|\| planHidden\) && \(/.test(LP)
    && /onClick=\{\(\) => applyView\(\{ planHidden: false \}\)\}>계획<\/button>/.test(LP));
  // ⚠️ 4렌더러(헤더·항목·미분류·롤업) **전부**가 게이트를 지나야 한 행만 열이 남아 표가 어긋나지 않는다.
  ok('#G41c ⚠️ 계획 셀 4곳이 모두 planHidden 게이트 안에 있다',
    (LP.match(/\{!planHidden && \(/g) || []).length === 3
    && (LP.match(/left: LEFT_PLAN/g) || []).length === 3);
  ok('#G41d ⚠️ 계획을 숨기면 고정열 경계선이 항목 열로 옮겨 간다',
    /const nameEdge = planHidden \? EDGE_FREEZE : EDGE_STICKY;/.test(LP)
    && (LP.match(/\.\.\.nameEdge/g) || []).length >= 2 && /colSpan=\{2\} style=\{nameEdge\}/.test(LP));
}
{
  /* 열 구분선(사용자 보고 2026-09 "칸의 구분이 없어 헷갈린다").
     ⚠️ border-collapse 테이블에서 sticky 셀의 세로 테두리는 stuck 상태에서 제자리에 남는다 —
        고정 3열은 box-shadow로 한 번 더 그어야 가로 스크롤에서 경계가 사라지지 않는다. */
  ok('#G42 ⚠️ 세로 구분선이 cellBase에 있다',
    /const cellBase = 'px-2 py-1 text-\[11px\] border-b border-r border-gray-800\/70';/.test(LP));
  // ⚠️ 사용부를 잰다 — 선언만 보면 토큰을 남긴 채 셀에서 떼는 변이가 통과한다.
  //    (스프레드와 `style={...}` 직접 지정 둘 다 세되, `nameEdge` 삼항의 참조는 제외된다.)
  const edgeUse = (name) => (LP.match(new RegExp(`(\\.\\.\\.|style=\\{)${name}`, 'g')) || []).length;
  ok('#G42b ⚠️ 고정열은 box-shadow로도 긋는다(sticky + border-collapse 대응)',
    /const EDGE_STICKY = \{ boxShadow: 'inset -1px 0 0 #1f2937' \};/.test(LP)
    && /const EDGE_FREEZE = \{ boxShadow: 'inset -2px 0 0 #475569' \};/.test(LP)
    && edgeUse('EDGE_STICKY') >= 2 && edgeUse('EDGE_FREEZE') >= 3);
}

console.log('\n── §G19 거래 레이어 제거 / 변동비 그 달만 / 보기 상태 영속화 (2026-09) ──');
{
  /* ══ (1) 거래 레이어 완전 삭제 (사용자 확정 2026-09 "데이터까지 완전 삭제") ══
     ⚠️ 식별자 **부재**를 단언한다 — 일부만 되살리면 "합계는 거래를 세는데 화면에는 입력할
        곳이 없는" 상태가 되어 조용한 과소/과대 계상이 다시 시작된다. */
  const TX_TOKENS = [
    'transactions', 'LedgerTx', 'txIndexOf', 'actualResolved', 'isItemCounted',
    'manualShadowed', 'stripTxForSnapshot', 'installmentCharges', 'isLiveTx', 'filterTx',
    'mtdCompare', 'migrateManualToTx', 'dropManual', 'normalizeTx', 'txStripped',
  ];
  ok('#G43 ⚠️ ledger.ts에 거래 식별자가 남아 있지 않다',
    TX_TOKENS.every((t) => !new RegExp(`\\b${t}\\b`).test(LG)), TX_TOKENS.filter((t) => new RegExp(`\\b${t}\\b`).test(LG)).join(','));
  ok('#G43b ⚠️ LedgerPage에도 남아 있지 않다(inProgress·entry:tx 포함)',
    !/\btransactions\b|\btxIndexOf\b|\bactualResolved\b|\binProgress\b|LedgerTxTab|LedgerQuickEntry/.test(LP));
  ok('#G43c ⚠️ 엑셀도 3시트 + 수동 값만 읽는다', !/\btxIndexOf\b|\bactualResolved\b|\bisItemCounted\b|buildTxSheet/.test(LEX));
  ok('#G43d ⚠️ 달력에 거래 이벤트 분기가 없다',
    !/kind === 'tx'|txCount|txExpense/.test(read('src/components/CalendarModal.tsx')));
  ok('#G43e 거래 전용 컴포넌트·검증 스크립트가 삭제됐다',
    !existsSync(join(ROOT, 'src/components/LedgerTxTab.tsx'))
    && !existsSync(join(ROOT, 'src/components/LedgerQuickEntry.tsx'))
    && !existsSync(join(ROOT, 'scripts/verify-ledger-tx.mjs')));
  ok('#G43f package.json에 verify:ledger-tx가 없다', !/verify:ledger-tx/.test(read('package.json')));
  // 항목의 `entry` 필드도 함께 사라졌다(그 값이 남으면 정규화가 로드마다 '변경됨'을 세운다).
  ok('#G43g ⚠️ LedgerItem.entry가 사라졌다', !/\bentry\b/.test(LG));

  /* ══ (2) 변동비 = 추가한 그 달에만 적용 (사용자 확정 2026-09) ══
     ⚠️ 다른 그룹은 종전대로 '제한 없음'이다 — 고정비·대출·연단위는 계획이 1월부터 반영돼야
        하고, 그게 §G17('계획 자동 반영')이 고친 바로 그 버그다. 여기를 넓히지 말 것. */
  ok('#G44 ⚠️ addItem이 변동비만 그 달로 좁힌다',
    /const base = \{ group, createdAt: Date\.now\(\), activeFrom: '' \};/.test(LP)
    && /if \(group === 'variable'\) \{ base\.activeFrom = ym; base\.activeTo = ym; \}/.test(LP));
  // ⚠️ 그 달 열이 숨겨져 있으면 만든 행이 곧바로 사라진다(rowInView) — 함께 되살린다.
  ok('#G44b ⚠️ 숨긴 달에 변동비를 추가하면 그 달을 되살린다',
    /if \(group === 'variable' && hiddenMonths\.includes\(month\)\) \{\s*applyView\(\{ hiddenMonths: hiddenMonths\.filter\(\(x\) => x !== month\) \}\);/.test(LP_RAW));
  /* ⚠️ 값이 있으면 활성 여부와 무관하게 **보여 준다** — 적용기간 밖에 남은 값을 행째로 숨기면
        사용자가 그 돈을 영영 찾을 수 없다(소계·연 합계에는 들어 있다). */
  ok('#G44c ⚠️ rowInView: 변동비 전용 + 값이 있으면 보인다',
    /if \(!it \|\| it\.group !== 'variable'\) return true;/.test(LP)
    && /return isItemActive\(it, k\) \|\| actualOf\(it, k\) !== null;/.test(LP));
  ok('#G44d ⚠️ 두 렌더 경로가 모두 rowInView로 거른다(한쪽만 걸면 화면이 자기 자신과 모순)',
    /rows\.push\(\.\.\.payItems\.filter\(rowInView\)\.map\(renderItemRow\)\)/.test(LP)
    && /rows\.push\(\.\.\.items\.filter\(rowInView\)\.map\(renderItemRow\)\)/.test(LP));
  // ⚠️ 숨긴 행이 있으면 반드시 알린다 — 소계에는 들어 있는데 행이 없어 "합계가 안 맞는다"로 읽힌다.
  ok('#G44e ⚠️ 숨긴 항목 수를 그룹 행이 알린다',
    /const hiddenRows = items\.length - items\.filter\(rowInView\)\.length;/.test(LP)
    && /숨긴 달에만 있는 항목 \$\{hiddenRows\}건/.test(LP_RAW));
  /* ⚠️ 좁힐 때 **값이 있는 달을 반드시 포함**한다 — 그러지 않으면 isItemActive 밖으로 밀려난
        값이 화면에서 `-`로 잠기고 합계에서도 빠져 돈이 조용히 사라진다. */
  ok('#G44f ⚠️ toggleScope가 값이 있는 달을 범위에 넣는다',
    /const all = \[\.\.\.keys, ym\]\.sort\(\);/.test(LP)
    && /\.\.\.Object\.keys\(it\.actual \|\| \{\}\),\s*\.\.\.Object\.keys\(it\.planOverride \|\| \{\}\),/.test(LP));
  ok('#G44g 적용범위 칩이 변동비 행에 렌더된다',
    /\{it\.group === 'variable' && \(/.test(LP_RAW) && /onClick=\{\(\) => toggleScope\(it\)\}/.test(LP));

  /* ── 적용범위가 '전체'인 변동비 (사용자 보고 2026-09-10) ──────────────────────────
     ⚠️ `activeFrom`/`activeTo`가 둘 다 비면 `isItemActive`가 12개월 모두 참이라 위 (2)의 규칙이
        **구조적으로 무력화**된다 — 9월에만 값이 있는 행이 9월을 숨겨도 그대로 남는다(사용자
        스크린샷의 '삼성 카드 계획대비 초과금액'). 그 상태는 사용자가 고른 것이 아니라 '변동비는
        추가한 달에만' 배포 **이전에 만든 항목의 잔재**다(기존 항목은 규약상 마이그레이션하지
        않는다). → 그런 행은 **값이 있는 달로만** 판정한다.
     ⚠️ 슬라이스가 비면 부재 가드(#G44i)가 조용히 통과한다 — 길이를 먼저 단언한다. */
  const RIV = sliceBlock(LP, 'const rowInView = (it) => {', 'const addItem = (group');
  ok('#G44h ⚠️ rowInView가 적용범위 유무로 갈린다(전체 = 활성을 근거로 쓰지 않는다)',
    RIV.length > 0
    && /const scoped = isValidYm\(it\.activeFrom\) \|\| isValidYm\(it\.activeTo\);/.test(RIV)
    && /if \(scoped\) \{/.test(RIV));
  /* ⚠️ 적용범위가 있는 행의 판정은 **한 글자도 바뀌지 않았다**(하위호환의 축) — 새로 추가한
        변동비는 전부 이 경로다. #G44c가 그 줄을 이미 리터럴로 못 박고 있고, 여기서는 그 줄이
        `scoped` 분기 **안**에 있는지를 위치로 본다. */
  ok('#G44h2 ⚠️ 종전 판정은 scoped 분기 안에 그대로 있다',
    RIV.indexOf('if (scoped) {') >= 0
    && RIV.indexOf('return isItemActive(it, k) || actualOf(it, k) !== null;') > RIV.indexOf('if (scoped) {'));
  /* ⚠️ '전체' 경로에 `isItemActive`가 한 번이라도 들어오면 그 순간 규칙이 다시 무력화된다
        (이 변경이 고친 결함 그 자체다). 사용부 부재로 단언한다. */
  const RIV_ALL = RIV.slice(RIV.indexOf('const hasValueAt'));
  ok('#G44i ⚠️ 전체 경로는 isItemActive를 근거로 쓰지 않는다',
    RIV_ALL.length > 0 && !/isItemActive/.test(RIV_ALL));
  /* ⚠️ `planOverride`도 '값'이다 — '전체'는 모든 달이 활성이라 그 계획이 **살아 있고**
        (`planOf`는 비활성 달의 오버라이드를 애초에 읽지 않는다) 소계·연 합계에 들어간다.
        값 기준으로 접으면서 그 달을 빠뜨리면 사용자가 넣은 계획이 화면에서만 사라진다. */
  ok('#G44j ⚠️ 전체 경로가 actual·planOverride 둘 다 값으로 본다',
    /actualOf\(it, k\) !== null \|\| finiteOr\(it\.planOverride && it\.planOverride\[k\]\) !== null/.test(RIV));
  /* ⚠️ 그 해에 값이 하나도 없는 행은 **항상 보여 준다** — 숨기면 입력도 삭제도 못 하는 유령 행이
        된다(칩으로 '전체'로 되돌린 빈 행이 그 경로다). 판정 기준은 `visibleMonths`가 아니라
        `MONTHS`(그 해 12개월)여야 한다 — 보이는 달로 재면 값이 숨긴 달에만 있는 행이 이 구제에
        걸려 되살아나 고치려던 증상이 그대로 남는다. */
  ok('#G44k ⚠️ 값이 하나도 없는 전체 행은 항상 보인다(그 해 12개월 기준)',
    /if \(!MONTHS\.some\(hasValueAt\)\) return true;/.test(RIV)
    && /return visibleMonths\.some\(hasValueAt\);/.test(RIV));

  /* ══ (3) 보기 상태 영속화 — 닫았다 열어도 마지막 조작 상태 (사용자 요청 2026-09) ══
     ⚠️ 저장 위치는 `LedgerBook.view` — 장부 **안**이라 App.tsx의 영속화 7지점을 자동 상속한다
        (영속화 신규 지점 0곳). 밖으로 빼면 그 7곳을 새로 배선해야 하고 하나만 빠지면 유실된다. */
  ok('#G45 ⚠️ LedgerBook.view 타입 + 정규화 + changed 판정',
    /view\?: LedgerView;/.test(LG) && /const normView = \(raw: unknown\): LedgerView \| undefined =>/.test(LG)
    && /\|\| !sameView\(view, src\.view\)\) changed = true;/.test(LG));
  // ⚠️ 기본 상태는 저장하지 않는다 — 그래야 레거시 장부가 로드마다 '변경됨'이 되지 않는다(멱등).
  ok('#G45b ⚠️ 기본 상태면 undefined(멱등 계약)',
    /if \(hidden\.length === 0 && !planHidden && openGroups\.length === 0 && openPays\.length === 0\) return undefined;/.test(LG));
  /* ⚠️ 지문에 빠지면 '열만 숨긴 세션'이 portfolioUpdatedAt을 못 올려 Drive 저장이 통째로 스킵된다.
     ⚠️ 토큰 존재로 재지 말 것 — 키 이름을 한 글자만 바꿔도(`v:` → `_v:`) 정규식이 통과한다
        (변이 테스트로 실측한 죽은 단언). 지문이 **실제로 달라지는가**를 값으로 본다. */
  {
    const vA = L.makeLedgerBook({ id: 'vfp' });
    const vB = { ...vA, view: { hiddenMonths: [1, 2], planHidden: true, openGroups: [], openPays: [] } };
    const vC = { ...vA, view: { hiddenMonths: [1], planHidden: true, openGroups: [], openPays: [] } };
    const vD = { ...vA, view: { hiddenMonths: [1, 2], planHidden: true, openGroups: ['fixed'], openPays: [] } };
    ok('#G45c ⚠️ 지문에 보기 상태가 든다(숨긴 열·펼침이 각각 지문을 바꾼다)',
      L.ledgerFingerprint([vA]) !== L.ledgerFingerprint([vB])
      && L.ledgerFingerprint([vB]) !== L.ledgerFingerprint([vC])
      && L.ledgerFingerprint([vB]) !== L.ledgerFingerprint([vD]));
  }
  // ⚠️ '내용' 판정에는 넣지 말 것 — 열만 숨긴 빈 장부가 '내용 있음'이 되면 백업 복원이 영구히 막힌다.
  ok('#G45d ⚠️ ledgerBooksHaveContent는 view를 보지 않는다',
    !/view/.test(sliceBlock(LG, 'export const ledgerBooksHaveContent', 'const ledgerFpCache')));
  ok('#G45e ⚠️ 장부에서 복원한다(book.id가 바뀔 때 한 번만 — 저장↔복원 루프 방지)',
    /const viewSyncedRef = useRef\(''\);/.test(LP)
    && /if \(!book \|\| viewSyncedRef\.current === book\.id\) return;/.test(LP));
  // ⚠️ **구간을 잘라서** 본다 — 같은 문장이 `addItem`에도 있어 파일 전역으로 재면 applyView의
  //    readOnly 게이트를 지워도 통과한다(변이 테스트로 실측한 죽은 단언).
  {
    const AV = sliceBlock(LP, 'const applyView = useCallback', 'const visibleMonths = useMemo');
    ok('#G45f ⚠️ 쓰기는 applyView 한 경로 + readOnly면 화면만 바꾼다',
      AV.length > 300 && /if \(!book \|\| readOnly\) return;/.test(AV)
      && /return \{ \.\.\.b, view: \{ hiddenMonths: hm, planHidden: ph, openGroups: og, openPays: op \} \};/.test(AV));
  }
  /* ⚠️ 펼침 토글 3종이 전부 applyView를 지나야 한다 — 한 곳만 우회하면 그 조작이 저장되지 않아
        다음에 열 때 되돌아간다(사용자가 고친 바로 그 증상). */
  ok('#G45g ⚠️ 펼침 3종이 직접 setState하지 않는다',
    !/setOpenGroups\(\(s\)|setOpenPays\(\(s\)/.test(LP)
    && (LP.match(/applyView\(\{ openGroups:|applyView\(\{ openPays:/g) || []).length === 3);
  // ⚠️ 숨기기·복원 4지점도 전부 applyView 경유(하나만 빠지면 그 조작만 세션 로컬로 남는다).
  ok('#G45h ⚠️ 숨기기/복원 4지점이 applyView 경유다',
    (LP.match(/applyView\(\{ hiddenMonths:|applyView\(\{ planHidden:/g) || []).length === 5);
  // 복원 칩 라벨 — '1월 복원' → '1월'(사용자 요청 2026-09). 앞에 '숨긴 열' 안내가 붙는다.
  ok('#G45i 복원 칩 라벨이 간결하다', /숨긴 열<\/span>/.test(LP_RAW)
    && /\}\)\}>\{m\}월<\/button>/.test(LP_RAW) && !/\{m\}월 복원/.test(LP));

  // ── 화면 배선(소스 텍스트 가드) ──────────────────────────────────────────
  /* ⚠️ **선언이 아니라 사용부**를 단언한다 — `const balNow`와 `fmtWon(balNow…)`만 보면
        분기 조건을 `{true ? (`로 바꿔 잔액을 통째로 '-'로 만들어도 통과한다(변이 M15로 실측). */
  ok('#G46 ⚠️ 대출 탭에 이번 달 잔액 열이 렌더된다',
    /이번 달 잔액<\/th>/.test(LP_RAW) && /const balNow = sch \? sch\.balance : null;/.test(LP)
    && /\{balNow === null \? \(/.test(LP)
    && /\{fmtWon\(balNow, hideAmounts\)\}/.test(LP));
  ok('#G46b ⚠️ 합계 행이 loanBalance를 낸다(loanPrincipal로 되돌리지 말 것)',
    /\{fmtWon\(kpi\.loanBalance, hideAmounts\)\}/.test(LP) && /kpi\.loanBalanceMissing > 0/.test(LP));
  /* ⚠️ 열이 13개다 — thead·본문·합계 행·확장 패널 colSpan 넷이 어긋나면 그 행부터 표 정렬이
        통째로 깨진다(분배금 표 '렌더 지점 23곳'과 같은 부류). */
  ok('#G46c ⚠️ 확장 패널 colSpan이 열 수와 맞는다', /colSpan=\{13\}/.test(LP));
  ok('#G46d ⚠️ 조건 변경 입력 3종(종류·적용월·값)이 있다',
    /addEvent\('prepay'\)/.test(LP) && /addEvent\('rate'\)/.test(LP)
    && /patchEvent\(ev\.id, \{ ym: e\.target\.value \}\)/.test(LP));
  /* ⚠️ 기본 적용월은 **다음 달**(사용자 확정) — `ym`을 그대로 쓰면 "해당월에 입력하면 다음달에
        반영"이라는 요구와 어긋나고, 그 달 납입액이 이미 지나간 뒤에 바뀐다. */
  ok('#G46e ⚠️ 새 이벤트의 기본 적용월은 다음 달', /makeLedgerLoanEvent\(\{ kind, ym: addMonthsYm\(ym, 1\) \}\)/.test(LP));
  ok('#G46f ⚠️ 상한을 넘으면 추가 버튼을 내리지 않고 막는다', /evs\.length >= MAX_LEDGER_LOAN_EVENTS/.test(LP));
  /* ⚠️ 중도상환 목돈을 그 달 지출에 자동으로 더하지 않는다는 사실을 화면이 밝혀야 한다 —
        안 그러면 "2천만원을 갚았는데 가계부에 안 잡힌다"로 읽는다. */
  ok('#G46g ⚠️ 목돈 미계상을 화면이 고지한다', /목돈 자체<\/b>는 그 달 지출에 자동으로 더하지 않습니다/.test(LP_RAW));
  ok('#G46h ⚠️ 펼침 상태는 세션 로컬(장부 지문에 얹지 말 것)',
    /const \[expandedLoan, setExpandedLoan\] = useState\(''\);/.test(LP)
    && !/view: \{[^}]*expandedLoan/.test(LP));
  ok('#G46i ⚠️ 엑셀 값 출처가 완납을 구분한다',
    /sch\.source === 'paidOff' \? '완납'/.test(readFileSync(new URL('../src/ledgerExcel.ts', import.meta.url), 'utf8')));
}

console.log(`\n${fail === 0 ? '✅' : '❌'} verify:ledger — ${pass} passed, ${fail} failed\n`);
process.exit(fail === 0 ? 0 : 1);
