// 분배금 지급월 슬롯 재배치(buildPaySlots) 단위 테스트.
// 실행: npm run verify:dividend
// 차이 발생 시 종료코드 1.
//
// DividendSummaryTable.tsx는 TSX이므로 esbuild/tsc 없이 직접 import 불가 →
// buildPaySlots와 의존 헬퍼를 그대로 재정의(=참조 구현)하고 케이스 검증.
// 본 파일과 src/components/DividendSummaryTable.tsx의 함수 본문은 항상 동기화 필요.
//
// 핵심 회귀 케이스: 배당 일정 과도기(월중→월초)에 직전연도 기준 '예측' 배당락이
// 실제 '확정' 배당락의 지급월로 잘못 끌려와 같은 달에 이중 계상되던 버그.
// (예: 실제 5월말 배당락→6월 지급 + 직전연도 6월중 배당락 예측→6월 지급 합산되어
//  셀 합계 ≠ 수량×주당분배금으로 표시됨)

import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

// ─── 참조 구현 (src 미러; CY = 보고 있는 연도 파라미터) ───

// utils.ts addBusinessDays / dividendPayDate 미러
function addBusinessDays(dateStr, n, holidays = []) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return '';
  const set = new Set(holidays || []);
  const d = new Date(dateStr + 'T12:00:00');
  let added = 0;
  while (added < n) {
    d.setDate(d.getDate() + 1);
    const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (d.getDay() === 0 || d.getDay() === 6 || set.has(ds)) continue;
    added++;
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const dividendPayDate = (exDate, holidays = []) => addBusinessDays(exDate, 2, holidays);

function buildMonthPrediction(codeHistory, maxYear = null) {
  const pred = {};
  for (let m = 1; m <= 12; m++) {
    const mo = String(m).padStart(2, '0');
    const entries = Object.entries(codeHistory || {})
      .filter(([key]) => key.endsWith(`-${mo}`) && (maxYear == null || Number(key.slice(0, 4)) <= maxYear))
      .sort(([a], [b]) => b.localeCompare(a));
    if (entries.length > 0) pred[m] = entries[0][1];
  }
  return pred;
}

function buildMonthExPrediction(codeExHistory, maxYear = null) {
  const pred = {};
  for (let m = 1; m <= 12; m++) {
    const mo = String(m).padStart(2, '0');
    const entries = Object.entries(codeExHistory || {})
      .filter(([key]) => key.endsWith(`-${mo}`) && (maxYear == null || Number(key.slice(0, 4)) <= maxYear))
      .sort(([a], [b]) => b.localeCompare(a));
    if (entries.length > 0) pred[m] = entries[0][1];
  }
  return pred;
}

// src의 buildPaySlots 미러. src도 이제 CY(보고 있는 연도)를 파라미터로 받는다(연도 보기 2026-10-31).
function buildPaySlots(codeHistory, codeExHistory, hol, CY) {
  const predByYear = {};
  const predFor = (exYear) => predByYear[exYear] || (predByYear[exYear] = {
    amt: buildMonthPrediction(codeHistory, exYear),
    ex: buildMonthExPrediction(codeExHistory, exYear),
  });
  const holAug = [...(hol || []), `${CY - 1}-12-31`];
  const slots = Array.from({ length: 12 }, () => []);
  const consider = (exYear, mIdx, prevDecToJan = false) => {
    const m = mIdx + 1;
    const mo = String(m).padStart(2, '0');
    const { amt: monthPred, ex: exPred } = predFor(exYear);
    const perShare = monthPred[m] || 0;
    if (!(perShare > 0)) return;
    const exYm = `${exYear}-${mo}`;
    const actualEx = codeExHistory?.[exYm];
    if (prevDecToJan && !actualEx) {
      const exDateRaw = `${exYear}-12-31`;
      slots[0].push({ exYm, exMonthIdx: mIdx, perShare, exDateRaw, payDateRaw: dividendPayDate(exDateRaw, holAug), exPredicted: true });
      return;
    }
    let exDateRaw, exPredicted;
    if (actualEx) { exDateRaw = actualEx; exPredicted = false; }
    else if (exPred[m]) { exDateRaw = `${exYear}-${mo}-${exPred[m].slice(8, 10)}`; exPredicted = true; }
    else return;
    const payDateRaw = dividendPayDate(exDateRaw, holAug);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(payDateRaw))) return;
    if (Number(payDateRaw.slice(0, 4)) !== CY) return;
    slots[Number(payDateRaw.slice(5, 7)) - 1].push({ exYm, exMonthIdx: mIdx, perShare, exDateRaw, payDateRaw, exPredicted });
  };
  for (let i = 0; i < 12; i++) consider(CY, i);
  consider(CY - 1, 11, true);
  // 확정 우선: 같은 지급월에 확정 소스가 있으면 예측 소스 제거 (이중 계상 방지)
  return slots.map(srcs => {
    if (srcs.length <= 1 || !srcs.some(s => !s.exPredicted)) return srcs;
    return srcs.filter(s => !s.exPredicted);
  });
}

// ─── 테스트 러너 ─────────────────────────────────────────────────────────────
let pass = 0, fail = 0;
const FAILS = [];
function it(name, fn) {
  try { fn(); pass++; console.log(`  ✓ ${name}`); }
  catch (e) { fail++; FAILS.push({ name, msg: e.message }); console.log(`  ✗ ${name} — ${e.message}`); }
}
function expectEq(actual, expected, label) {
  if (actual !== expected) throw new Error(`${label}: ${actual} ≠ ${expected}`);
}

// 결정적 테스트를 위해 고정 연도 2026 사용 (영업일/요일은 고정된 달력 사실).
// 2026-05-28(목) +2영업일 = 2026-06-01(월) → 6월 지급
// 2026-06-15(월) +2영업일 = 2026-06-17(수) → 6월 지급
const CY = 2026;
const PY = CY - 1;

console.log('\n── 분배금 지급월 슬롯(buildPaySlots) 검증 ──\n');

console.log('[1] 회귀: 일정 과도기(월중→월초) 6월 이중 계상 방지');
it('6월 슬롯 = 확정 소스 1건만 (직전연도 예측 6월 배당락 제거)', () => {
  // RISE 미국AI 490590 재현: 2026년 월초형(말일 배당락→익월초 지급),
  // 직전연도엔 6월중 배당락(₩183)이 존재해 예측이 6월로 끌려옴.
  const codeHistory = {
    [`${CY}-04`]: 374, [`${CY}-05`]: 323, // 올해 주당분배금
    [`${PY}-06`]: 183,                    // 직전연도 6월(과도기 잔재)
  };
  const codeExHistory = {
    [`${CY}-05`]: `${CY}-05-28`, // 확정: 5월말 배당락 → 6월1일 지급
    [`${PY}-06`]: `${PY}-06-15`, // 직전연도 6월중 배당락 → 예측 6월 지급 유발
  };
  const slots = buildPaySlots(codeHistory, codeExHistory, [], CY);
  const june = slots[5]; // 6월(payIdx=5)
  expectEq(june.length, 1, '6월 소스 개수');
  expectEq(june[0].exYm, `${CY}-05`, '6월 지배 소스 exYm');
  expectEq(june[0].exPredicted, false, '6월 소스는 확정');
  // 셀 합계 = 수량×주당분배금 일치 확인 (수량 2004 가정)
  const qty = 2004;
  const cellAmount = june.reduce((s, src) => s + src.perShare * qty, 0);
  expectEq(cellAmount, 323 * qty, '6월 셀 합계 = 수량×주당분배금');
  expectEq(cellAmount, 647292, '6월 셀 합계 절댓값');
});

it('수정 전이었다면 6월에 2건이 잡혔어야 함(가드 없을 때 동작 대조)', () => {
  // 가드 미적용 버전으로 같은 입력 → 2건(이중 계상) 확인 → 가드의 효과 입증
  const codeHistory = { [`${CY}-05`]: 323, [`${PY}-06`]: 183 };
  const codeExHistory = { [`${CY}-05`]: `${CY}-05-28`, [`${PY}-06`]: `${PY}-06-15` };
  const noGuard = (() => {
    const monthPred = buildMonthPrediction(codeHistory);
    const exPred = buildMonthExPrediction(codeExHistory);
    const slots = Array.from({ length: 12 }, () => []);
    const consider = (exYear, mIdx) => {
      const m = mIdx + 1, mo = String(m).padStart(2, '0');
      const perShare = monthPred[m] || 0;
      if (!(perShare > 0)) return;
      const exYm = `${exYear}-${mo}`;
      const actualEx = codeExHistory[exYm];
      let exDateRaw, exPredicted;
      if (actualEx) { exDateRaw = actualEx; exPredicted = false; }
      else if (exPred[m]) { exDateRaw = `${exYear}-${mo}-${exPred[m].slice(8, 10)}`; exPredicted = true; }
      else return;
      const pay = dividendPayDate(exDateRaw, []);
      if (Number(pay.slice(0, 4)) !== CY) return;
      slots[Number(pay.slice(5, 7)) - 1].push({ exYm, exPredicted });
    };
    for (let i = 0; i < 12; i++) consider(CY, i);
    return slots;
  })();
  expectEq(noGuard[5].length, 2, '가드 미적용 시 6월 2건(버그 재현)');
});

console.log('\n[2] 정상 월배당(월중형) — 각 지급월 단일 소스 유지');
it('과도기 잔재 없으면 가드가 아무것도 제거하지 않음', () => {
  const codeHistory = {}, codeExHistory = {};
  for (let m = 1; m <= 12; m++) {
    const mo = String(m).padStart(2, '0');
    // 매월 10일 배당락 → +2영업일도 같은 달(드리프트 없음, 슬롯 충돌 방지).
    codeHistory[`${CY}-${mo}`] = 100 + m;
    codeHistory[`${PY}-${mo}`] = 90 + m;
    codeExHistory[`${PY}-${mo}`] = `${PY}-${mo}-10`;
  }
  // 올해 1~5월은 확정 배당락 존재(이미 지급됨 가정)
  for (let m = 1; m <= 5; m++) codeExHistory[`${CY}-${String(m).padStart(2, '0')}`] = `${CY}-${String(m).padStart(2, '0')}-10`;
  const slots = buildPaySlots(codeHistory, codeExHistory, [], CY);
  const multi = slots.filter(s => s.length > 1);
  expectEq(multi.length, 0, '단일 소스가 아닌 지급월 개수');
  const filled = slots.filter(s => s.length === 1).length;
  expectEq(filled, 12, '12개 지급월 모두 단일 소스로 채워짐');
});

console.log('\n[3] 전부 예측인 슬롯은 예측을 유지(미래월)');
it('확정 소스 없는 슬롯은 예측 소스 보존', () => {
  // 9월 지급분만 예측으로 존재 → 9월 슬롯에 예측 1건 유지
  const codeHistory = { [`${PY}-08`]: 145 };
  const codeExHistory = { [`${PY}-08`]: `${PY}-08-28` }; // 8월말 → 9월초 지급(예측)
  const slots = buildPaySlots(codeHistory, codeExHistory, [], CY);
  const sep = slots[8]; // 9월
  expectEq(sep.length, 1, '9월 소스 개수');
  expectEq(sep[0].exPredicted, true, '9월 소스는 예측');
});

console.log('\n[4] 같은 지급월 확정 2건은 합산 유지(특별+정기 등 정상 중복)');
it('확정 소스끼리는 제거하지 않고 둘 다 유지', () => {
  // 같은 달에 확정 배당락이 2건(서로 다른 exYm) — 둘 다 6월 지급으로 확정
  const codeHistory = { [`${CY}-05`]: 300, [`${CY}-06`]: 50 };
  const codeExHistory = {
    [`${CY}-05`]: `${CY}-05-28`, // → 6월1일
    [`${CY}-06`]: `${CY}-06-15`, // → 6월17일 (둘 다 확정)
  };
  const slots = buildPaySlots(codeHistory, codeExHistory, [], CY);
  expectEq(slots[5].length, 2, '6월 확정 2건 유지');
  expectEq(slots[5].every(s => s.exPredicted === false), true, '둘 다 확정');
});

console.log('\n[5] 직전연도 12월 배당락 → 올해 1월 지급 편입 유지');
it('prevDec→Jan 폴백이 가드에 의해 사라지지 않음', () => {
  const codeHistory = { [`${PY}-12`]: 27 };
  const codeExHistory = {}; // 12월 확정 배당락 미확정 → 월말 추정
  const slots = buildPaySlots(codeHistory, codeExHistory, [], CY);
  expectEq(slots[0].length, 1, '1월 소스 개수');
  expectEq(slots[0][0].exYm, `${PY}-12`, '1월 소스 exYm(직전연도 12월)');
});

console.log('\n[6] 월 입금 내역 탭 — 실지급액 입력 시 이중 계상 방지');
// actualRows(비해외) 셀 계산 미러: 슬롯 소스들에 대해 실지급액/예측 합산 + 수량 역산.
function actualCell(srcs, codeActual, qty) {
  let amount = 0, calcQty = 0;
  srcs.forEach(s => {
    const ek = s.exYm;
    const cm = ek in codeActual;
    const amtS = cm ? codeActual[ek] : s.perShare * qty;
    const gS = amtS; // 세금 0 가정
    const cqS = (s.perShare > 0 && gS > 0) ? Math.round(gS / s.perShare) : 0;
    amount += amtS; calcQty += cqS;
  });
  return { amount, calcQty };
}
it('647,292 입력 → 647,292 표시 (1,014,024 아님), 수량 2,004 (4,008 아님)', () => {
  // 사용자 보고 케이스 재현: 월 입금 내역 6월 셀에 647292 입력
  const codeHistory = { [`${CY}-04`]: 374, [`${CY}-05`]: 323, [`${PY}-06`]: 183 };
  const codeExHistory = { [`${CY}-05`]: `${CY}-05-28`, [`${PY}-06`]: `${PY}-06-15` };
  const qty = 2004;
  const codeActual = { [`${CY}-05`]: 647292 }; // 지배 소스 exYm(2026-05)에 저장됨
  const slots = buildPaySlots(codeHistory, codeExHistory, [], CY);
  const cell = actualCell(slots[5], codeActual, qty);
  expectEq(cell.amount, 647292, '6월 입금 금액');
  expectEq(cell.calcQty, 2004, '6월 역산 수량');
});

console.log('\n[7] 지난 연도 보기 — 그 뒤 해의 공시액을 끌어오지 않는다(look-ahead 금지)');
it('2027년에 2026년 표를 보면 8월 슬롯 주당분배금 = 2026-08 값', () => {
  const codeHistory = { '2026-08': 151, '2027-08': 170 };
  const codeExHistory = { '2026-08': '2026-08-13', '2027-08': '2027-08-12' };
  const slots = buildPaySlots(codeHistory, codeExHistory, [], 2026);
  expectEq(slots[7].length, 1, '2026년 8월 소스 개수');
  expectEq(slots[7][0].exYm, '2026-08', '8월 소스 exYm');
  expectEq(slots[7][0].perShare, 151, '8월 주당분배금(2027년 값 아님)');
  expectEq(slots[7][0].exPredicted, false, '8월 소스는 확정');
});
it('같은 데이터로 2027년 표를 보면 8월 슬롯 = 2027-08 값', () => {
  const codeHistory = { '2026-08': 151, '2027-08': 170 };
  const codeExHistory = { '2026-08': '2026-08-13', '2027-08': '2027-08-12' };
  const slots = buildPaySlots(codeHistory, codeExHistory, [], 2027);
  expectEq(slots[7][0].exYm, '2027-08', '8월 소스 exYm');
  expectEq(slots[7][0].perShare, 170, '8월 주당분배금');
});
it('직전연도 12월 → 1월 지급분 주당분배금 = 직전연도 12월 값(올해 12월 값 아님)', () => {
  // 2026년 12월에 2026-12 공시가 들어와도 2026년 1월 칸(2025-12 배당락분)은 2025-12 값을 써야 한다.
  const codeHistory = { '2025-12': 60, '2026-12': 66 };
  const codeExHistory = { '2025-12': '2025-12-29', '2026-12': '2026-12-29' };
  const slots = buildPaySlots(codeHistory, codeExHistory, ['2025-12-31'], 2026);
  expectEq(slots[0].length, 1, '1월 소스 개수');
  expectEq(slots[0][0].exYm, '2025-12', '1월 소스 exYm');
  expectEq(slots[0][0].perShare, 60, '1월 주당분배금');
});
it('지난 연도에 없는 달은 그 이전 해 값으로만 예측(뒤 해 값 금지)', () => {
  const codeHistory = { '2025-03': 40, '2027-03': 90 };
  const codeExHistory = { '2025-03': '2025-03-14', '2027-03': '2027-03-15' };
  const slots = buildPaySlots(codeHistory, codeExHistory, [], 2026);
  expectEq(slots[2].length, 1, '2026년 3월 소스 개수');
  expectEq(slots[2][0].perShare, 40, '예측 주당분배금(2025년 값)');
  expectEq(slots[2][0].exPredicted, true, '예측 표시');
});

// ─── 연도 버튼(src/dividendYear.ts 직접 import) ───────────────────────────────
console.log('\n[8] 연도 버튼 — 2026년부터 작년까지, 최근 5년은 버튼 · 그 이전은 드롭다운');
let Y = null;
try {
  Y = await import(pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'dividendYear.ts')).href);
} catch (e) {
  const unsupported = e && (e.code === 'ERR_UNKNOWN_FILE_EXTENSION' || /Unknown file extension/.test(String(e.message)));
  if (unsupported) console.log(`  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 [8]을 건너뜁니다 (${e.code}).`);
  else { fail++; FAILS.push({ name: 'dividendYear.ts import', msg: String(e && (e.code || e.message)) }); console.log(`  ✗ dividendYear.ts를 불러오지 못했습니다 — ${e && (e.code || e.message)}`); }
}
if (Y) {
  const { dividendYearChoices, resolveDividendViewYear, DIVIDEND_YEAR_START } = Y;
  const show = (o) => `${o.chips.join(',')}|${o.older.join(',')}`;
  it('시작 해 = 2026', () => expectEq(DIVIDEND_YEAR_START, 2026, '시작 해'));
  it('2026년: 지난 연도 버튼 없음', () => expectEq(show(dividendYearChoices(2026)), '|', '2026'));
  it('2027년: 2026년 버튼 하나', () => expectEq(show(dividendYearChoices(2027)), '2026|', '2027'));
  it('2028년: 2026·2027년 버튼', () => expectEq(show(dividendYearChoices(2028)), '2026,2027|', '2028'));
  it('2031년: 버튼 5개(2026~2030), 드롭다운 없음', () => expectEq(show(dividendYearChoices(2031)), '2026,2027,2028,2029,2030|', '2031'));
  it('2032년: 최근 5년 버튼 + 2026년은 드롭다운', () => expectEq(show(dividendYearChoices(2032)), '2027,2028,2029,2030,2031|2026', '2032'));
  it('2034년: 드롭다운은 최신순', () => expectEq(show(dividendYearChoices(2034)), '2029,2030,2031,2032,2033|2028,2027,2026', '2034'));
  it('선택 없음 → 올해', () => expectEq(resolveDividendViewYear(null, 2027), 2027, 'null'));
  it('지난 연도 선택 유지', () => expectEq(resolveDividendViewYear(2026, 2027), 2026, '2026'));
  it('올해·미래 선택 → 올해', () => expectEq(resolveDividendViewYear(2027, 2027) + resolveDividendViewYear(2030, 2027), 4054, '올해/미래'));
  it('시작 해 이전 선택 → 올해', () => expectEq(resolveDividendViewYear(2025, 2027), 2027, '2025'));
}

// ─── 소스 텍스트 가드: 연도 보기 배선 ─────────────────────────────────────────
console.log('\n[9] 소스 가드 — 연도 보기·잠금 배선');
{
  const SRC = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'components', 'DividendSummaryTable.tsx'), 'utf8');
  it('dividendYear import 존재', () => expectEq(/import \{[^}]*\bdividendYearChoices\b[^}]*\bresolveDividendViewYear\b[^}]*\} from '\.\.\/dividendYear'/.test(SRC), true, 'import'));
  it('resolveHoldings import 존재(지난 연도 보유)', () => expectEq(/import \{[^}]*\bresolveHoldings\b[^}]*\} from '\.\.\/utils'/.test(SRC), true, 'import'));
  it('CURRENT_YEAR 고정 잔재 없음', () => expectEq(/CURRENT_YEAR/.test(SRC), false, 'CURRENT_YEAR'));
  it('buildPaySlots 호출은 모두 연도 인자를 넘긴다', () => {
    const calls = SRC.match(/buildPaySlots\([^)]*\)/g) || [];
    const bad = calls.filter(c => !/,\s*viewYear\)$/.test(c) && !/^buildPaySlots\(codeHistory, codeExHistory, hol, CY\)$/.test(c));
    expectEq(bad.length, 0, `연도 없는 호출: ${bad.join(' / ')}`);
  });
  it('셀 편집 진입 5곳 모두 잠금 가드', () => {
    const n = (SRC.match(/const handle(AfterTaxCellClick|KrwCellClick|QtyDblClick|ExtraOverseasCellClick|ExtraKrwCellClick) = whenEditable\(/g) || []).length;
    expectEq(n, 5, '가드된 편집 진입');
  });
  it('지난 연도 보유 = 그 해 말일 스냅샷, 그 뒤 시작한 계좌는 보유 없음', () => {
    expectEq(/resolveHoldings\(pf, yearEnd\)/.test(SRC), true, '말일 스냅샷');
    expectEq(/if \(pf\.baselineDate && yearEnd < String\(pf\.baselineDate\)\) return \[\];/.test(SRC), true, 'baseline 이전 연도 = 빈 보유');
  });
  it('지난 연도 보기: 그 해 말일 뒤 삭제 계좌 포함 · 새로고침은 삭제 계좌 제외', () => {
    expectEq(/!p\.deletedAt \|\| \(isPastYear && String\(p\.deletedAt\) > `\$\{viewYear\}-12-31`\)/.test(SRC), true, '삭제 계좌 연도 판정');
    // 새로고침 = refreshDivHistory(PC ↻ · 휴대폰 분배금 공용 — 실행 검사는 verify:mobile-dividend #C7)
    expectEq(/\(nonGoldPortfolios \|\| \[\]\)\.filter\(pf => !pf\.deletedAt\)\.map\(async pf =>/.test(SRC), true, '새로고침 삭제 계좌 제외');
    expectEq(/await refreshDivHistory\(nonGoldPortfolios, updatePortfolioDividendHistory\)/.test(SRC), true, 'PC ↻ = refreshDivHistory');
  });
  it('과표 계산 탭에 연도·가드된 쓰기 전달', () => {
    expectEq(/year=\{viewYear\}/.test(SRC), true, 'year prop');
    expectEq((SRC.match(/=\{whenEditable\(updateTaxBase[A-Za-z]+\)\}/g) || []).length, 6, '과표 쓰기 가드');
  });
}

// ─── 결과 출력 ────────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(60)}`);
console.log(`결과: ${pass} pass, ${fail} fail`);
if (fail > 0) {
  console.log('\n실패:');
  FAILS.forEach(f => console.log(`  • ${f.name}: ${f.msg}`));
  process.exit(1);
}
console.log('✓ 모든 케이스 통과\n');
