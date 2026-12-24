#!/usr/bin/env node
// 휴대폰 「분배금」 검증 — 사용자 요청 2026-12-04(대시보드 투자수익 옆 · 시안 A: 예상 · 입금 · 과표).
//   src/mobileDividend.ts 를 직접 import한다(미러 금지). 런타임이 .ts를 못 읽으면 단위 검사만 건너뛴다.
//   ⚠️ 관리자·분배금 허용 사용자(feature3)만 · 숫자 = PC 분배금 현황·과표 계산기와 같은 함수 · 저장 = PC와 같은 App 핸들러.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name}`); } };
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

let M = null;
try { M = await import(pathToFileURL(join(ROOT, 'src/mobileDividend.ts')).href); }
catch (e) {
  const unsupported = e && (e.code === 'ERR_UNKNOWN_FILE_EXTENSION' || /Unknown file extension/.test(String(e.message)));
  if (unsupported) console.log('  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 단위 검사를 건너뜁니다.');
  else { fail++; console.log(`  ✗ src/mobileDividend.ts 를 불러오지 못했습니다 — ${e && (e.code || e.message)}`); }
}

console.log('\n── 파트① 분배금 줄 고르기·묶기 ──');
if (M) {
  const exp = [
    { portfolioId: 'a', code: '1', name: 'A', portfolioTitle: '계좌', isOverseas: false, monthData: Array.from({ length: 12 }, (_, i) => ({ amount: i === 2 ? 1000 : 0, isActual: i === 2, qty: 10, perShare: 100, payMD: '03/05' })) },
    { portfolioId: 'a', code: '2', name: 'B', portfolioTitle: '계좌', isOverseas: false, monthData: Array.from({ length: 12 }, (_, i) => ({ amount: i === 2 ? 500 : i === 4 ? 700 : 0, isActual: false, qty: 5, perShare: 100, payMD: '03/02' })) },
  ];
  const act = [
    { portfolioId: 'a', code: '1', name: 'A', isOverseas: false, monthData: Array.from({ length: 12 }, (_, i) => ({ hasManual: i === 2, amount: i === 2 ? 846 : 0, predicted: i === 2 ? 1000 : i === 5 ? 900 : 0, taxAmount: i === 2 ? 154 : undefined, yearMonth: `2026-${String(i + 1).padStart(2, '0')}` })) },
  ];
  ok('#D1 달 상태 = 입금 > 확정 > 예상 · 없으면 빈칸', M.divMonthTone(exp, act, 2) === 'paid' && M.divMonthTone(exp, [], 2) === 'sure' && M.divMonthTone(exp, [], 4) === 'plan' && M.divMonthTone(exp, act, 7) === '');
  const ms = M.divMonthStocks(exp, act, 2);
  ok('#D2 그 달 종목 = 지급일 순 · 입금한 종목은 세후(입금 칸 값 그대로)', ms.length === 2 && ms[0].code === '2' && ms[1].tone === 'paid' && ms[1].net === 846 && ms[0].net === null);
  const g = M.divActualMonths(act, [], M.divShowMonths(2026, 2026, 5));
  ok('#D3 입금 묶음 = 최근 달 먼저 · 넣은 칸/전체 · 안 넣은 칸은 예상 세전', g.length === 2 && g[0].mi === 5 && g[0].entered === 0 && g[0].rows[0].predicted === 900 && g[1].rows[0].net === 846 && g[1].rows[0].tax === 154);
  ok('#D4 처음 펼칠 달 = 안 넣은 칸이 있는 가장 최근 달', M.divFirstOpen(g) === 5);
  ok('#D5 보이는 달 = 올해는 이번 달까지 · 지난 해는 12달', M.divShowMonths(2026, 2026, 2).join() === '2,1,0' && M.divShowMonths(2025, 2026, 2).length === 12);
  ok('#D6 금액 칸 = 빈칸은 미입력(null) · 0은 0(비과세) · 쉼표 허용', M.parseAmountInput('') === null && M.parseAmountInput('  ') === null && M.parseAmountInput('0') === 0 && M.parseAmountInput('1,234') === 1234);
  ok('#D7 막대 = 0은 0 · 작아도 최소 높이', M.barHeights([0, 1, 100], 50).join() === '0,3,50');
  ok('#D8 계좌 칩 = 전체 + 분배금 계좌', M.divAccountChips([{ id: 'x', title: '일반' }]).map(c => c.id).join() === 'all,x');
  ok('#D9 과표 칩 = 과표 계산기가 있는 계좌(TAX_CALC_TYPES) · 계산기 종목이 있을 때만',
    M.taxAccountChips([{ id: 'a', accountType: 'isa' }, { id: 'b', accountType: 'overseas' }, { id: 'c', accountType: 'pension' }], ['isa', 'pension'], p => (p.id === 'c' ? [] : [1])).map(c => c.id).join() === 'a');

  // 「전체」 계좌 목록(사용자 요청 2026-12-10 — 위 계좌 칩을 세로 줄로 · 계좌마다 그 달 예상·입금 · 누르면 그 계좌 화면)
  const accs = [{ id: 'p', title: '연금' }, { id: 'i', title: 'ISA' }, { id: 'g', title: '일반' }, { id: 'z', title: '빈 계좌' }];
  const stocks = [
    { key: 'p|1', pid: 'p', tone: 'paid' }, { key: 'i|1', pid: 'i', tone: 'plan' },
    { key: 'g|1', pid: 'g', tone: 'paid' }, { key: 'g|2', pid: 'g', tone: 'sure' },
  ];
  const m12 = (v) => Array.from({ length: 12 }, (_, i) => (i === 11 ? v : 0));
  const tot = (exp, expTax, net, gross) => ({ monthlyTotals: m12(exp), monthlyTaxTotals: m12(expTax), actualMonthlyAfterKrw: m12(net), actualMonthlyGrossKrw: m12(gross) });
  const totals = { p: tot(866856, 0, 866856, 866856), i: tot(80585, 0, 0, 0), g: tot(568112, 87000, 567112, 567212), z: tot(0, 0, 0, 0) };
  const actRows = [{ pid: 'g', entered: true }, { pid: 'p', entered: true }, { pid: 'g', entered: false }, { pid: 'i', entered: false }];
  const al = M.divAccountList(accs, totals, 11, stocks, actRows, id => id === 'p');
  ok('#D10 전체 계좌 목록 = 칩 차례 그대로(그 달이 빈 계좌도 줄은 남김)', al.map(a => a.pid).join() === 'p,i,g,z' && al[3].exp === 0 && al[3].net === 0 && al[3].count === 0);
  ok('#D11 예상·입금 = 그 계좌 divTabTotals 그 달 칸(새로 계산 안 함) · 과세 = 입금 세전 − 세후',
    al[0].exp === 866856 && al[0].net === 866856 && al[2].exp === 568112 && al[2].expTax === 87000 && al[2].net === 567112 && al[2].tax === 100 && al[1].net === 0 && al[1].tax === 0);
  ok('#D12 종목 수 · 입력 k/n = 그 계좌 줄만 · 분리과세 표시',
    al[2].count === 2 && al[2].entered === 1 && al[2].total === 2 && al[0].entered === 1 && al[0].total === 1 && al[1].total === 1 && al[0].sep && !al[2].sep);
  ok('#D12b 그 달 입금 줄이 없으면(앞으로 올 달) 입력 0/0', M.divAccountList(accs, totals, 11, stocks).every(a => a.total === 0));

  // 「예상」 줄 = PC 월 예상 분배금 칸(사용자 신고 2026-12-15 — 휴대폰 세후 60,060(입금 실제) vs PC 50,191(예상 세후))
  const seen = [];
  const ms2 = M.divMonthStocks(exp, act, 2, (row, d) => { seen.push(`${row.code}:${d.amount}`); return { tax: d.amount * 0.1, after: d.amount * 0.9, afterUsd: 0 }; });
  ok('#D2b 예상 줄의 과세·세후 = 화면이 넘긴 PC 칸 함수 값 그대로(입금한 종목도 예상 세후 · 입금 세후는 net 따로)',
    seen.sort().join() === '1:1000,2:500' && ms2[1].tax === 100 && ms2[1].after === 900 && ms2[1].net === 846 && ms2[0].tax === 50 && ms2[0].after === 450);
  ok('#D2c 함수가 없으면 과세·세후 = null(지어내지 않음) · 예측 배당락(~)·합친 건수가 따라온다',
    ms[0].tax === null && ms[0].after === null
    && M.divMonthStocks([{ ...exp[0], monthData: exp[0].monthData.map((d, i) => (i === 2 ? { ...d, exPredicted: true, srcCount: 2 } : d)) }], [], 2)[0].exPredicted === true
    && M.divMonthStocks([{ ...exp[0], monthData: exp[0].monthData.map((d, i) => (i === 2 ? { ...d, srcCount: 2 } : d)) }], [], 2)[0].srcCount === 2);
  ok('#D3b 입금 줄 세전 = 세후 + 과세(PC 월 입금 칸 beforeTax) · 과세가 없으면 세전 없음',
    g[1].rows[0].gross === 1000 && M.divActualMonths([{ ...act[0], monthData: act[0].monthData.map((d, i) => (i === 2 ? { ...d, taxAmount: 0 } : d)) }], [], [2])[0].rows[0].gross === null);
  // 사용자 신고 2026-12-25(연금저축 600 · 4월): 첫 보유 기록(5/15) 전이라 그때 가지고 있었는지 모르는 종목이 「예상 398,000원 · 입력」으로 떠 「입력 2/3」이 됐다
  const cell = (o) => Array.from({ length: 12 }, (_, i) => (i === 3 ? { hasManual: false, amount: 0, predicted: 0, yearMonth: '2026-03', ...o } : { hasManual: false, amount: 0, predicted: 0, yearMonth: '' }));
  const row4 = (pid, code, o) => ({ portfolioId: pid, code, name: code, isOverseas: false, monthData: cell(o) });
  const apr = [row4('a', 'KODEX', { hasManual: true, amount: 58410, taxAmount: 0 }), row4('a', 'RISE', { predicted: 398000, predGuess: true }), row4('a', 'SOL', { hasManual: true, amount: 33762 })];
  const ga = M.divActualMonths(apr, [], [3])[0];
  ok('#D3c 보유를 모르는 달의 예상 칸은 「입력 n/m」에 세지 않고 다른 종목으로 — 4월 = 입력 2/2',
    ga.entered === 2 && ga.total === 2 && ga.rows.map(r => r.code).join() === 'KODEX,SOL' && ga.others.length === 1 && ga.others[0].code === 'RISE' && ga.others[0].guess === true && !!ga.others[0].cur && ga.others[0].exYm === '2026-03');
  ok('#D3d 넣지 않은 칸이 없으니 그 달을 처음부터 펼치지 않는다', M.divFirstOpen(M.divActualMonths(apr, [], [6, 3])) === 3 && M.divFirstOpen([{ mi: 5, entered: 3, total: 3 }, ga]) === 5);
  const onlyG = M.divActualMonths([row4('a', 'RISE', { predicted: 398000, predGuess: true }), row4('b', 'KODEX', { hasManual: true, amount: 10 })], [], [3])[0];
  ok('#D3e 아는 줄이 하나도 없는 계좌는 종전대로(예상 금액과 입력) — 계좌마다 따로 판단', onlyG.rows.length === 2 && onlyG.others.length === 0 && onlyG.rows[0].guess === false && onlyG.rows[0].predicted === 398000 && onlyG.entered === 1);
  const sureRow = M.divActualMonths([row4('a', 'KODEX', { hasManual: true, amount: 1 }), row4('a', 'RISE', { predicted: 398000 })], [], [3])[0];
  ok('#D3f 보유 기록이 있는 달은 그대로 — 빠진 입력으로 센다', sureRow.entered === 1 && sureRow.total === 2 && sureRow.rows[1].predicted === 398000 && sureRow.others.length === 0);
  // 「예상」 배당률(사용자 확정 2026-12-23 시안 A — 종목 대비 · 계좌 원금 대비, 월·연)
  const ym = (from, n, step) => Object.fromEntries(Array.from({ length: n }, (_, i) => { const k = from + i * step; return [`${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}`, 100]; }));
  const J25 = 2025 * 12;
  ok('#D13 한 해 횟수 = 월배당 12 · 분기 4 · 반기 2 · 한 해 1 · 새로 상장한 월배당 12 · 기록 한 번·없음 12 · 월을 건너 11번이어도 12',
    M.divPerYear(ym(J25, 24, 1)) === 12 && M.divPerYear(ym(J25, 8, 3)) === 4 && M.divPerYear(ym(J25, 4, 6)) === 2 && M.divPerYear(ym(J25, 2, 12)) === 1
    && M.divPerYear(ym(J25, 3, 1)) === 12 && M.divPerYear(ym(J25, 3, 3)) === 4 && M.divPerYear(ym(J25, 1, 1)) === 12 && M.divPerYear(undefined) === 12
    && M.divPerYear((({ '2025-11': _, ...r }) => r)(ym(J25, 14, 1))) === 12);
  const rateOf = (s, base, n) => M.divStockRates(s, base, n);
  const kr = rateOf({ overseas: false, amount: 354000, investKrw: 30600000, annual: 4248000, srcCount: 1 }, 100000000, 12);
  ok('#D14 국내 = 세전 ÷ 그 종목에 넣은 돈(연 = 월 × 횟수) · 계좌 = 세전 ÷ 원금(연 = 그 종목의 그 해 합계)',
    kr.stock.base === 30600000 && kr.stock.mo === 354000 && kr.stock.yr === 4248000 && kr.acct.base === 100000000 && kr.acct.mo === 354000 && kr.acct.yr === 4248000);
  const us = rateOf({ overseas: true, amount: 426300, afterUsd: 249.9, investUsd: 35840, investKrw: 0, annual: 5115600, srcCount: 1 }, 58000000, 12);
  ok('#D15 해외 종목 = 세후 $ ÷ 달러 투자금(PC 종목 분배율과 같은 기준) · 계좌는 원화 세전', us.stock.base === 35840 && us.stock.mo === 249.9 && us.stock.yr === 249.9 * 12 && us.acct.mo === 426300);
  ok('#D16 한 달에 두 번 몫이 들어온 달은 한 번 몫으로 연을 잡는다', rateOf({ amount: 280000, investKrw: 29625000, annual: 1, srcCount: 2 }, 1, 12).stock.yr === 1680000);
  const none = rateOf({ amount: 100, investKrw: 0, annual: 100, srcCount: 1 }, 0, 12), paidOnly = rateOf({ amount: 0, investKrw: 100, annual: 100 }, 100, 12);
  ok('#D17 분모(넣은 돈·원금)가 없으면 그 칸 없음 · 예상 없이 입금만 한 줄은 없음(지어내지 않음)', none.stock === null && none.acct === null && paidOnly.stock === null && paidOnly.acct === null);
  const rs = M.divMonthStocks([{ ...exp[0], annual: 1000, investKrw: 5000, investUsd: 0 }], [], 2)[0];
  ok('#D18 종목 줄이 그 해 합계·넣은 돈을 PC 예상 행에서 그대로 가져온다', rs.annual === 1000 && rs.investKrw === 5000 && rs.investUsd === 0);

  // 「입금」 분배율의 분모(사용자 요청 2026-12-24 — 실제 받은 분배금 ÷ 원금 · 그 달 평가 · 현재 평가)
  ok('#D19 기준일 = 지난 달은 말일(2월·윤년 포함) · 이번 달과 아직 안 온 달은 오늘 · 지난 해 12월은 그 해 말일',
    M.divRateDay(2026, 0, '2026-12-24') === '2026-01-31' && M.divRateDay(2026, 1, '2026-12-24') === '2026-02-28' && M.divRateDay(2028, 1, '2028-12-24') === '2028-02-29'
    && M.divRateDay(2026, 11, '2026-12-24') === '2026-12-24' && M.divRateDay(2026, 11, '2026-10-05') === '2026-10-05' && M.divRateDay(2026, 11, '2027-01-05') === '2026-12-31');
  const seenDays = [];
  const detail = (d) => { seenDays.push(d); return d === '2026-01-31' ? { rows: [{ id: 'b', evalAmount: 9, principal: 9 }] }
    : { rows: [{ id: 'b', evalAmount: 1, principal: 1 }, { id: 'a', evalAmount: d === '2026-12-24' ? 600 : 500, principal: d === '2026-12-24' ? 400 : 300 }] }; };
  const pb = M.divPaidBases(2026, [0, 10, 11], '2026-12-24', 'a', detail);
  ok('#D20 달 = 그 달 말일의 그 계좌 원금·평가(다른 계좌 값이 섞이지 않음) · 해 = 지금 원금 · 현재 평가 = 오늘',
    pb.nowEval === 600 && pb.yearPrincipal === 400 && pb.byMonth[10].evalAmt === 500 && pb.byMonth[10].principal === 300 && pb.byMonth[11].evalAmt === 600 && pb.byMonth[11].principal === 400);
  ok('#D21 그날 기록이 없는 달은 0(화면 -) · 같은 날짜를 두 번 묻지 않음', pb.byMonth[0].evalAmt === 0 && pb.byMonth[0].principal === 0
    && seenDays.sort().join() === '2026-01-31,2026-11-30,2026-12-24');
  const pastB = M.divPaidBases(2026, [11], '2027-01-05', 'a', (d) => ({ rows: [{ id: 'a', evalAmount: d === '2027-01-05' ? 900 : 700, principal: d === '2027-01-05' ? 800 : 650 }] }));
  ok('#D22 지난 해 = 그 해 말일 원금(새해에 더 넣은 돈이 지난 해 분배율을 바꾸지 않음) · 현재 평가는 지금 값', pastB.yearPrincipal === 650 && pastB.byMonth[11].evalAmt === 700 && pastB.nowEval === 900);
  const noFn = M.divPaidBases(2026, [0], '2026-12-24', 'a', undefined);
  ok('#D23 값을 못 받으면 0(지어내지 않음)', noFn.nowEval === 0 && noFn.yearPrincipal === 0 && noFn.byMonth[0].evalAmt === 0);
}

console.log('\n── 파트①b PC 예상 칸 과세·세후(DividendSummaryTable divExpectedCellTax — 원본 함수 그대로 실행) ──');
{
  const dst = read('src/components/DividendSummaryTable.tsx');
  const m = dst.match(/^export function divExpectedCellTax\([\s\S]*?\n\}\n/m);
  let f = null;
  try { f = m ? new Function(`${m[0].replace(/^export /, '')}\nreturn divExpectedCellTax;`)() : null; } catch { f = null; }
  ok('#C0 divExpectedCellTax 를 원본 그대로 읽었다', typeof f === 'function');
  if (f) {
    // 사용자 화면(2026-12-15 · AI일반 증권 12월) — PC 칸: 과세 9,137 · 세후 50,191 / 87,335 · 479,777 / 196,075 · 1,077,141
    const kr = (code, amount, qty) => f({ code, isOverseas: false }, { amount, qty, yearMonth: '2026-11' }, 15.4, {}, 1400);
    const a = kr('0043B0', 59328, 24), b = kr('0190G0', 567112, 10127), c = kr('0177R0', 1273216, 10976);
    ok('#C1 국내 = 세전 × 세율(반올림) · 세후 = 세전 − 과세(사용자 화면 숫자 그대로)',
      a.tax === 9137 && a.after === 50191 && b.tax === 87335 && b.after === 479777 && c.tax === 196075 && c.after === 1077141);
    const hist = { '0190G0': { records: { '2026-11': { perShareTaxableBase: 10 } } } };
    const t = f({ code: '0190G0', isOverseas: false }, { amount: 567112, qty: 10127, yearMonth: '2026-11' }, 15.4, hist, 1400);
    ok('#C2 주당 과세표준이 있으면 과표 × 수량 × 세율', t.tax === Math.round(10 * 10127 * 15.4 / 100) && t.after === 567112 - t.tax);
    ok('#C3 세율 0·금액 0이면 과세 없음(PC 칸에 과세 줄 없음)',
      f({ code: 'x' }, { amount: 1000, qty: 1 }, 0, {}, 1).tax === null && f({ code: 'x' }, { amount: 0, qty: 1 }, 15.4, {}, 1).tax === null);
    const o = f({ code: 'SCHD', isOverseas: true }, { amount: 140000, amountUsd: 100, qty: 10 }, 15, {}, 1400);
    ok('#C4 해외 = 세후 $ = 세전 $ × (1 − 세율) · 세후 원 = 세후 $ × 환율 · 과세 원은 없음(PC 칸에 없다)', o.afterUsd === 85 && o.after === 119000 && o.tax === null);
  }

  // 분배율 분모·글 — PC 분배율 줄과 휴대폰 배당률이 같은 함수(사용자 확정 2026-12-23)
  const pm = dst.match(/^export function divPrincipalOf\([\s\S]*?\n\}\n/m), tm = dst.match(/^export function divRateText\([\s\S]*?\n\}\n/m);
  let P = null;
  try { P = pm && tm ? new Function('cleanNum', `${pm[0].replace(/^export /, '')}\n${tm[0].replace(/^export /, '')}\nreturn { divPrincipalOf, divRateText };`)((v) => Number(String(v ?? '').replace(/,/g, '')) || 0) : null; } catch { P = null; }
  ok('#C8 원금 = 국내 원 + 해외 $ × 환율 · 환율이 없으면 0(부풀린 값을 내지 않음)', !!P
    && P.divPrincipalOf([{ accountType: 'pension', principal: '1,000' }, { accountType: 'overseas', principal: 10 }], 1400).totalPrincipal === 15000
    && P.divPrincipalOf([{ accountType: 'pension', principal: 1000 }, { accountType: 'overseas', principal: 10 }], 0).totalPrincipal === 0
    && P.divPrincipalOf([{ accountType: 'pension', principal: 1000 }], 0).totalPrincipal === 1000);
  ok('#C9 분배율 글 = 소수 둘째 자리 % · 분모가 없으면 -', !!P && P.divRateText(693, 10000) === '6.93%' && P.divRateText(1, 0) === '-');

  // 분배금 공시 새로고침(PC ↻ · 휴대폰 ↻·열 때) — 원본 함수에 가짜 조회만 넣어 실행
  const rm = dst.match(/^export async function refreshDivHistory\([\s\S]*?\n\}\n/m);
  let mk = null;
  try { mk = rm ? new Function('fetchDividendHistory', 'fetchYahooDividendHistory', 'parseDividendApiResult', 'getCodeType', `${rm[0].replace(/^export /, '')}\nreturn refreshDivHistory;`) : null; } catch { mk = null; }
  ok('#C5 refreshDivHistory 를 원본 그대로 읽었다', typeof mk === 'function');
  if (mk) {
    const calls = [];
    const fakeKr = async (code) => { calls.push(code); return code === 'FAIL' ? null : { result: [{ code }] }; };
    const fakeUs = async (t) => { calls.push(t); return { amounts: { '2026-12': 0.5 }, exDates: { '2026-12': '2026-12-10' } }; };
    const parse = (res) => ({ amounts: { '2026-11': 118, '2026-12': 116 }, exDates: { '2026-11': '2026-11-12', '2026-12': '2026-12-14' }, _c: res[0].code });
    const codeType = (code) => (/^[A-Z]{1,5}$/.test(String(code)) && code !== 'FAIL' ? 'us' : 'kr');
    const refresh = mk(fakeKr, fakeUs, parse, codeType);
    const pfs = [
      { id: 'ai', portfolio: [{ code: '0177R0' }, { code: '0190G0' }], dividendHistory: { '0177R0': { '2026-11': 118 } } },
      { id: 'isa', portfolio: [{ code: '0177R0' }, { code: 'FAIL' }] },
      { id: 'old', deletedAt: '2026-01-01', portfolio: [{ code: '0177R0' }] },
      { id: 'same', portfolio: [{ code: '0190G0' }], dividendHistory: { '0190G0': { '2026-11': 118, '2026-12': 116 } }, dividendExDate: { '0190G0': { '2026-11': '2026-11-12', '2026-12': '2026-12-14' } } },
      { id: 'us', portfolio: [{ code: 'SCHD' }] },
    ];
    const ups = [];
    await refresh(pfs, (pid, mm, ex) => ups.push({ pid, mm, ex }));
    const up = (pid) => ups.find(u => u.pid === pid);
    ok('#C6 새 공시(12월 116원·12/14 배당락)가 계좌마다 들어간다 · 같은 종목은 한 번만 받는다',
      up('ai') && up('ai').mm['0177R0']['2026-12'] === 116 && up('ai').ex['0177R0']['2026-12'] === '2026-12-14' && up('isa') && up('isa').mm['0177R0']
      && calls.filter(c => c === '0177R0').length === 1 && calls.filter(c => c === '0190G0').length === 1 && up('us') && up('us').mm.SCHD['2026-12'] === 0.5);
    ok('#C7 삭제 계좌·이미 같은 공시·못 받은 종목은 넣지 않는다(빈 저장 없음)',
      !up('old') && !up('same') && !('FAIL' in (up('isa') || { mm: {} }).mm) && ups.length === 3);
  }
}

console.log('\n── 파트② 과표 계산기 행 ──');
if (M) {
  const row = {
    stock: { code: '458730', name: 'T' }, currentQty: 100,
    sortedEventsWithAvg: [
      { evt: { id: 'b', date: '2026-01-05', change: 100, purchasePrice: 10000, taxBasePrice: 10100 }, runningAvg: 10100, runningQty: 100, realized: { profit: null } },
      { evt: { id: 's', date: '2026-03-10', change: -20, sellPrice: 11000, taxBasePrice: 10300 }, runningAvg: 10100, runningQty: 80, realized: { profit: 20000 } },
      { evt: { id: 'n', date: '', change: 5, purchasePrice: 1 }, runningAvg: 9000, runningQty: 85, realized: { profit: null } },
    ],
    monthData: M.taxMonthYms(2026).map((ym, i) => ({ ym, exNum: i === 1 ? 10250 : 0, avgNum: 10100, monthQty: 100, taxBasePerShare: 150, expected: i === 1 ? 15000 : 0, anchorDate: i === 1 ? '2026-02-26' : '' })),
    annualExpected: 15000,
  };
  const gs = M.taxCalcGroups(row);
  ok('#X1 달별 묶음 = 일자 없음 먼저 · 그다음 최근 달', gs.map(g => g.ym).join() === ',2026-03,2026-02,2026-01');
  ok('#X2 매도 행 = 손익(계산기 realized 그대로) · 배당 줄 = 그 달 배당 과표·예상 과세', gs[1].rows[0].kind === 'sell' && gs[1].rows[0].profit === 20000 && gs[2].rows[0].kind === 'div' && gs[2].rows[0].expected === 15000 && gs[2].expected === 15000);
  ok('#X3 지금 평균 과표 = 오늘까지 매매 행의 마지막 러닝 평균', M.taxNowAvg(row, '2026-02-01') === 10100 && M.taxNowAvg(row, '2025-12-31') === 0);
  const cards = M.taxCards([row], 1);
  ok('#X4 과표 카드 = 그 달 칸(배당 과표·평균 과표·예상 과세) + 12달', cards[0].ex === 10250 && cards[0].avg === 10100 && cards[0].expected === 15000 && cards[0].bars.length === 12 && cards[0].annual === 15000);
  const f = M.taxFormOf(row.sortedEventsWithAvg[1].evt, '2026-12-04');
  ok('#X5 행 고치기 칸 = 매도·단가·과표기준가 그대로', f.side === 'sell' && f.qty === '20' && f.price === '11000' && f.taxBase === '10300');
  const e = M.taxEventOf({ ...f, qty: '30' }, { id: 's', prevQty: 100, evt: row.sortedEventsWithAvg[1].evt });
  ok('#X6 행 모양 = PC 계산기와 같다(매도 change 음수 · sellPrice · 매수 단가 칸 없음)', e.change === -30 && e.sellPrice === 11000 && !('purchasePrice' in e) && e.prevQty === 100 && e.taxBasePrice === 10300);
  const b = M.taxEventOf({ side: 'buy', date: '2026-04-02', qty: '5', price: '', taxBase: '' }, { id: 'new', prevQty: 80 });
  ok('#X7 새 매수 행 = purchasePrice · 빈 과표기준가는 0', b.change === 5 && b.purchasePrice === 0 && b.taxBasePrice === 0 && !('sellPrice' in b));
  ok('#X8 바꾸기 = 같은 id면 그 자리 · 아니면 끝에 · 지우기', M.taxEventsWith([{ id: 'a' }, { id: 'b' }], { id: 'a', x: 1 })[0].x === 1 && M.taxEventsWith([{ id: 'a' }], { id: 'c' }).length === 2 && M.taxEventsWithout([{ id: 'a' }, { id: 'b' }], 'a').length === 1);
  ok('#X9 행 넣기는 날짜·수량이 있어야', !M.taxFormOk({ side: 'buy', date: '', qty: '1' }) && !M.taxFormOk({ side: 'buy', date: '2026-01-01', qty: '0' }) && M.taxFormOk({ side: 'buy', date: '2026-01-01', qty: '1' }));
  ok('#X10 배당 과표 칸 = 0 이하·빈칸은 지움(null)', M.parseExInput('') === null && M.parseExInput('0') === null && M.parseExInput('10,250') === 10250);
  // 사용자 요청 2026-12-15 「매수매도 수량도 핸드폰과 PC가 일치」 — 묶음의 evRows를 PC 머리 줄과 같은 taxMonthSummary로
  let TM = null;
  try { TM = await import(pathToFileURL(join(ROOT, 'src/taxCalcMonths.ts')).href); } catch { TM = null; }
  const row2 = {
    stock: { code: '0177R0', name: 'T' }, currentQty: 10976,
    sortedEventsWithAvg: [
      { evt: { id: 'a', date: '2026-11-02', change: 10, taxBasePrice: 0 }, runningAvg: 10259.78, runningQty: 4312 },
      { evt: { id: 'b', date: '2026-11-05', change: 403, taxBasePrice: 0 }, runningAvg: 10259.78, runningQty: 4715 },
      { evt: { id: 'c', date: '2026-11-24', change: -50, sellPrice: 10500 }, runningAvg: 10259.78, runningQty: 4665, realized: { profit: 1200 } },
    ],
    monthData: M.taxMonthYms(2026).map(ym => ({ ym, exNum: ym === '2026-11' ? 10266.37 : 0, avgNum: 10259.78, monthQty: 4715, taxBasePerShare: 6.59, expected: ym === '2026-11' ? 31072 : 0, anchorDate: ym === '2026-11' ? '2026-11-12' : '', tbBlank: ym === '2026-11' ? 2 : 0, avgUnknown: false })),
  };
  const g2 = M.taxCalcGroups(row2).find(g => g.ym === '2026-11');
  ok('#X11 묶음 evRows = 그 달 매매 행(계산기 정렬 그대로 · 배당 줄 빼고)', g2 && g2.evRows.map(r => r.evt.id).join() === 'a,b,c');
  if (TM) {
    const sm = TM.taxMonthSummary(g2.evRows);
    ok('#X12 휴대폰 머리 줄 = PC taxMonthSummary 수량(매수 413주 · 매도 50주 · 보유 4,665주)', sm.buyQty === 413 && sm.sellQty === 50 && sm.endQty === 4665 && sm.count === 3
      && M.taxGroupSummary(g2, sm) === '매수 413주 · 매도 50주 · 배당' && M.taxGroupHold(g2, sm) === '3건 · 보유 4,665주');
    ok('#X13 수량 글은 화면이 넘긴 글(금액 가리기)', M.taxGroupSummary(g2, sm, () => '••••주') === '매수 ••••주 · 매도 ••••주 · 배당' && M.taxGroupHold({ ym: '' }, sm) === '');
  } else ok('#X12 taxCalcMonths.ts 를 불러오지 못함', false);
  const dv = g2.rows.find(r => r.kind === 'div');
  ok('#X14 배당 줄에 과표 빈칸 건수·평균 모름 표시가 따라온다(PC 달 셀 monthData 그대로)', dv.tbBlank === 2 && dv.avgUnknown === false);
  // 사용자 요청 2026-12-15 「핸드폰에서도 PC와 같이 수정 · 과표·매매 수량·일자·수량을 바꾸면 PC에도」 — PC 칸을 휴대폰에서도
  const nf = M.taxFormOf(null, '2026-12-15', 4665);
  const xf = M.taxFormOf({ date: '2026-11-05', change: 403, purchasePrice: 10230, taxBasePrice: 0, prevQty: 4312 }, '2026-12-15');
  const vf = M.taxFormOf({ date: '2026-11-05', change: 403 }, '2026-12-15');
  ok('#X15 전일 수량 칸 = 새 행은 조회값 · 기존 행은 저장값 · 없으면 빈칸', nf.prev === '4665' && xf.prev === '4312' && vf.prev === '' && xf.taxBase === '');
  const ke = M.taxEventOf({ ...xf, prev: '' }, { id: 'b', prevQty: 4300, evt: { id: 'b', date: '2026-11-05', change: 403, prevQty: 4312 } });
  const me = M.taxEventOf({ ...xf, prev: '4400', date: '2026-11-06', qty: '410', taxBase: '10251.5' }, { id: 'b', prevQty: 4300, evt: { id: 'b' } });
  ok('#X16 저장 = 고친 날짜·수량·과표·전일 수량 그대로 · 전일 수량 비우면 조회값',
    ke.prevQty === 4300 && me.prevQty === 4400 && me.date === '2026-11-06' && me.change === 410 && me.taxBasePrice === 10251.5 && me.purchasePrice === 10230);
  if (TM) {
    const sm = TM.taxMonthSummary(g2.evRows);
    ok('#X17 달 머리 줄 평균 과표 = PC taxMonthSummary endAvg(화면이 넘긴 2자리 글)', M.taxGroupAvg(g2, sm, (n) => n.toFixed(2)) === '평균 과표 10259.78' && M.taxGroupAvg({ ym: '' }, sm, String) === '' && M.taxGroupAvg(g2, { endAvg: 0 }, String) === '');
  }
  const ef = M.taxExFormOf({ exNum: 10266.37, manualAvgVal: 10180 }, '2026-11');
  const af = M.taxExFormOf({ exNum: 0, manualAvgVal: null, computedAvgVal: 10259.78 }, '2026-10');
  ok('#X18 달 칸 = 배당 과표 + 평균 과표(손으로 넣은 값만 · 자동은 빈칸)', ef.ym === '2026-11' && ef.ex === '10266.37' && ef.avg === '10180' && af.ex === '' && af.avg === '');
}

console.log('\n── 파트③ 연결(권한·같은 함수·같은 저장) ──');
{
  const app = read('src/App.tsx');
  const mv = read('src/components/MobileView.tsx');
  const md = read('src/components/MobileDividend.tsx');
  const lib = read('src/mobileDividend.ts');
  const dst = read('src/components/DividendSummaryTable.tsx');
  const ktm = read('src/components/KrEtfTaxMatrix.tsx');
  ok('#W1 App = 관리자·feature3일 때만 div를 넘긴다(PC 분배금 현황과 같은 조건) · 아니면 null',
    /div=\{\(authUser\.email\.toLowerCase\(\) === ADMIN_EMAIL\.toLowerCase\(\) \|\| userFeatures\.feature3\) \? \{[\s\S]{0,1100}?\} : null\}/.test(app));
  ok('#W2 App = PC와 같은 핸들러·같은 분배금 계좌·환율·휴장일·세율 이력',
    /portfolios: allPortfoliosForDividend, usdkrw: marketIndicators\.usdkrw \|\| 1300, holidays: marketHolidays, dividendTaxHistory,/.test(app)
    && /onActual: updatePortfolioActualDividend, onTaxAmount: updatePortfolioDividendTaxAmount,/.test(app)
    && /onAfterUsd: updatePortfolioActualAfterTaxUsd, onAfterKrw: updatePortfolioActualAfterTaxKrw,/.test(app)
    && /onTaxEvents: updateTaxBaseEvents, onTaxEx: updateTaxBaseExPrice,/.test(app));
  ok('#W2b 휴대폰 고치기 = PC와 같은 칸·같은 핸들러(평균 과표 손입력 · 실제 과세 조정 적용·해제 · 전일 수량) · 과표 숫자 = PC fmtTaxBase',
    /onTaxEvents: updateTaxBaseEvents, onTaxEx: updateTaxBaseExPrice,\s*onTaxAvg: updateTaxBaseAvgPrice, onTaxAdj: updateTaxBaseAvgAdj,/.test(app)
    && /div\.onTaxAvg\(/.test(md) && /div\.onTaxAdj\(/.test(md) && /avgAdjPayloadOf\(md, getTodayKST\(\)\)/.test(md)
    && /^import \{ avgAdjPayloadOf \} from '\.\.\/krEtfTaxHelpers';$/m.test(md)
    && /avgAdjPayloadOf\(d, getTodayKST\(\)\)/.test(ktm)
    && /^export const fmtTaxBase = /m.test(ktm) && /fmtTaxBase/.test(md) && /const TB = \(n\) => \(n > 0 \? fmtTaxBase\(n\) : '-'\);/.test(md)
    && /label="전일 수량"/.test(md) && /taxPrevQty\(taxPf, date, calcCode\)/.test(md)
    && /taxFormOf\(evt, todayKST, evt \? undefined : prevOf\(todayKST\)\)/.test(md));
  ok('#W3 대시보드 「분배금」 단추는 div가 있을 때만 · 화면도 div·대시보드에서만',
    /\{div && \(\s*<button type="button" aria-haspopup="dialog" onClick=\{openDividend\}/.test(mv) && />분배금<\/span>/.test(mv)
    && /\{div && divOpen && showDashboard && \(/.test(mv) && /<ErrorBoundary label="분배금">/.test(mv));
  ok('#W4 휴대폰 뒤로 가기 = 창 → 계산기 → 계좌 화면 → 분배금(전체) → 대시보드',
    /if \(divBackRef\.current\?\.\(\)\) \{\s*try \{ window\.history\.pushState/.test(mv) && /divPushedRef\.current = false; setDivOpen\(false\); return;/.test(mv)
    && /if \(backRef\) backRef\.current = \(\) => \{ if \(sheet\) \{ setSheet\(null\); return true; \} if \(calcCode\) \{ setCalcCode\(''\); return true; \} if \(!only && acct !== 'all'\) \{ setAcct\('all'\); return true; \} return false; \};/.test(md));
  ok('#W5b 계산기 달 머리 줄 = PC와 같은 taxMonthSummary(휴대폰 evRows · PC g.rows)',
    /^import \{ taxMonthSummary \} from '\.\.\/taxCalcMonths';$/m.test(md) && /const sm = taxMonthSummary\(g\.evRows\);/.test(md)
    && /taxGroupSummary\(g, sm, qn\)/.test(md) && /const sm = taxMonthSummary\(g\.rows\);/.test(ktm));
  ok('#W5 import = MobileDividend·ErrorBoundary 선언이 MobileView에 있다',
    /^import MobileDividend from '\.\/MobileDividend';$/m.test(mv) && /^import ErrorBoundary from '\.\/ErrorBoundary';$/m.test(mv));
  ok('#W6 숫자 = PC 함수 그대로(분배금 현황 7 · 과표 계산기 4)',
    /from '\.\/DividendSummaryTable';/.test(md) && /from '\.\/KrEtfTaxMatrix';/.test(md)
    && ['divPortfolios', 'buildExpectedDivRows', 'buildActualDivRows', 'buildExtraActualDivRows', 'buildCompactExpectedDivRows', 'buildCompactActualDivRows', 'divTabTotals', 'compactDivSums']
      .every(n => new RegExp(`export function ${n}\\(`).test(dst) && new RegExp(`\\b${n}\\(`).test(md))
    && ['taxCalcStocks', 'buildTaxStockRows', 'taxPrevQty', 'taxExpectedTotals'].every(n => new RegExp(`export function ${n}\\(`).test(ktm) && new RegExp(`\\b${n}\\(`).test(md)));
  ok('#W7 PC 표·계산기도 같은 함수를 쓴다(따로 굴리지 않음)',
    /useMemo\(\(\) => buildExpectedDivRows\(nonGoldPortfolios,/.test(dst) && /divTabTotals\(\{/.test(dst) && /compactDivSums\(/.test(dst)
    && /const stockRows = buildTaxStockRows\(portfolio, krStocks, monthYms\);/.test(ktm) && /taxExpectedTotals\(stockRows, monthYms\)/.test(ktm) && /taxPrevQty\(portfolio, date, stockCode\)/.test(ktm));
  ok('#W8 휴대폰은 세율·분배금을 새로 계산하지 않는다(15.4 기본 세율은 PC getTaxRate와 같은 자리만)',
    !/\* ?0\.154|\/ ?100\)|perShare \*/.test(md) && (md.match(/15\.4/g) || []).length === 1 && !/\* ?0\.154/.test(lib));
  ok('#W9 저장 = div 핸들러뿐(fetch·Drive·브라우저 저장소 0)',
    !/fetch\(|localStorage|sessionStorage|saveDriveFile|setPortfolios/.test(md) && /div\.onActual\(/.test(md) && /div\.onTaxEvents\(/.test(md) && /div\.onTaxEx\(/.test(md));
  ok('#W19 「예상」 배당률 = PC 분배율과 같은 분모·글(divPrincipalOf · divRateText) · 휴대폰에서 원금·%를 따로 셈하지 않음 · 국내 분모 = bookCostOf',
    /import \{[^}]*\bdivPrincipalOf, divRateText\b[^}]*\} from '\.\/DividendSummaryTable'/.test(md) && /import \{[^}]*\bdivStockRates, divPerYear\b[^}]*\} from '\.\.\/mobileDividend'/.test(md)
    && /const principal = useMemo\(\(\) => divPrincipalOf\(pfs, usdkrw\)\.totalPrincipal/.test(md) && /divStockRates\(s, principal, perYearOf\(s\)\)/.test(md)
    && !/toFixed\(2\)/.test(md) && !/toFixed\(2\)/.test(lib)
    && /const \{ principalUsd, totalPrincipal \} = divPrincipalOf\(nonGoldPortfolios, usdkrw\);\n\s*const fmtRate = divRateText;/.test(dst)
    && /import \{[^}]*\bbookCostOf\b[^}]*\} from '\.\.\/utils'/.test(dst) && /investKrw: isOverseas \? 0 : bookCostOf\(\[item\]\),/.test(dst));
  ok('#W21 「입금」 — 추정뿐인 종목은 「＋ 다른 종목」 뒤에(펼치면 입력만 · 예상 금액은 안 보임)',
    /\{canEdit && g\.others\.length > 0 && \(/.test(md) && /다른 종목 \{g\.others\.length\}/.test(md) && /openOthers\[g\.mi\] && g\.others\.map\(r => actRow\(r, g\.mi\)\)/.test(md)
    && /\{!r\.guess && <span[^>]*>예상 \{W\(r\.predicted\)\}원<\/span>\}/.test(md) && /r\.predicted > 0 && !r\.guess/.test(md));
  ok('#W20 「입금」 분배율 = 받은 세후 ÷ App histDetail(통합 대시보드 「계좌별 현황」과 같은 buildHistDetail)의 원금·평가 · 연 2칸 · 달 3칸 · 글은 divRateText',
    /histDetail: buildHistDetail, histToday: intMonthlyHistory\.length > 0 \? intMonthlyHistory\[0\]\.date : '',/.test(app)
    && /import \{[^}]*\bdivPaidBases\b[^}]*\} from '\.\.\/mobileDividend'/.test(md)
    && /divPaidBases\(viewYear, actGroups\.map\(g => g\.mi\), div\.histToday \|\| todayKST, paidPid, div\.histDetail\)/.test(md)
    && /divRateText\(sums\.actAnnual, base\)/.test(md) && /paidCard\('원금 대비 분배율', paidBases\.yearPrincipal, '원금'\)/.test(md) && /paidCard\('현재 평가 대비 분배율', paidBases\.nowEval, '평가'\)/.test(md)
    && /const net = sums\.actMonthly\[g\.mi\] \|\| 0;/.test(md) && /월 원금`, net, base\.principal\)/.test(md) && /월 평가`, net, base\.evalAmt\)/.test(md) && /paidRate\('현재 평가', net, paidBases\.nowEval\)/.test(md));
  ok('#W10 지난 해는 보기만(넣기 단추 없음)', /const canEdit = !isPastYear;/.test(md) && /if \(!canEdit \|\| row\.extra \|\| !row\.cur\) return;/.test(md) && /\{canEdit && \(\s*<div style=\{\{ position: 'absolute', left: 0, right: 0, bottom: 0/.test(md));
  ok('#W11 사진 단추 = 카메라 기호 · 사진 맞추기 창(startPhoto)', /<Camera size=/.test(md) && !/ImagePlus/.test(md) && /onPhoto=\{\(pid\) => startPhoto\(pid\)\}/.test(mv));
  ok('#W12 금액 숨김 = 금액·수량 가림', /const W = \(n\) => \(hideAmounts \? MASK : fmtWon\(n\)\);/.test(md) && /const Q = \(n\) => \(hideAmounts \? '••••' : fmtQty\(n\)\);/.test(md));
  ok('#W13 mobileDividend.ts import 0', !/^import /m.test(lib));
  ok('#W14 「전체」(계좌 여럿) = 계좌 목록(칩 줄 없음) · 계좌마다 PC 계좌 머리와 같은 divTabTotals(그 계좌 행만) · 누르면 그 계좌 화면(예상·입금·과표)',
    /const overview = acctId === 'all' && many;/.test(md) && /const inAcct = acctId !== 'all' && \(many \|\| !!only\);/.test(md)
    && /out\[p\.id\] = divTabTotals\(\{ expectedRows: mine\(expectedRows\), actualRows: mine\(actualRows\), extraActualRows: mine\(extraRows\), getTaxRate: rateOf, dividendTaxHistory \}\);/.test(md)
    && /divAccountList\(pfsAll, acctTotals, mi, monthStocks, g \? g\.rows : \[\], isSep\)/.test(md)
    && /onClick=\{\(\) => goAcct\(a\.pid\)\}/.test(md) && /const goAcct = \(pid\) => \{ setAcct\(pid\);/.test(md)
    && /\{overview && renderOverview\(\)\}/.test(md) && !/divAccountChips\(pfsAll\)/.test(md));
  ok('#W15 계좌 화면 과표 = 그 계좌(과표 계산기가 있을 때만 탭) · 제목 = 계좌 이름 · 뒤로 = 계좌 목록',
    /const taxId = inAcct \? \(taxChips\.some\(c => c\.id === acctId\) \? acctId : ''\)/.test(md)
    && /const tabs = DIV_TABS\.filter\(\(\[k\]\) => k !== 'tax' \|\| !!taxId\);/.test(md)
    && /\{inAcct \? acctName\(acctId\) \|\| '분배금' : '분배금'\}/.test(md) && /onClick=\{inAcct && !only \? \(\) => setAcct\('all'\) : onClose\}/.test(md)
    && /if \(!only && acct !== 'all'\) \{ setAcct\('all'\); return true; \}/.test(md));
  // 사용자 요청 2026-12-15 — 휴대폰 계좌 화면에서도 그 계좌의 분배금(대시보드 「분배금」과 같은 화면을 그 계좌만으로)
  ok('#W18 계좌 화면 「분배금」 = MobileDividend only(그 계좌만 · 계좌 목록 없음 · 뒤로 = 계좌 화면) · PC 분배금 현황과 같은 조건(div · 금현물 제외) · 뒤로 가기 기록 한 칸',
    /export default function MobileDividend\(\{ C, hideAmounts, div, onClose, onPhoto, backRef, only = '' \}\)/.test(md)
    && /const \[acct, setAcct\] = useState\(only \|\| 'all'\);/.test(md)
    && /const acctId = only \? only : acct !== 'all' && pfsAll\.some\(p => p\.id === acct\) \? acct : 'all';/.test(md)
    && /const canAcctDiv = !showDashboard && !!div && activeAccountType !== 'gold';/.test(mv)
    && /\{div && acctView === 'div' && canAcctDiv && \(/.test(mv)
    && /<MobileDividend C=\{C\} hideAmounts=\{hideAmounts\} div=\{div\} only=\{activePortfolioId\} onClose=\{closeAcctView\} onPhoto=\{\(pid\) => startPhoto\(pid\)\} backRef=\{acctBackRef\} \/>/.test(mv)
    && /data-acct-btn="div" onClick=\{\(\) => openAcctView\('div'\)\}/.test(mv)
    && /if \(acctBackRef\.current\?\.\(\)\) \{\s*try \{ window\.history\.pushState/.test(mv) && /acctPushedRef\.current = false; setAcctView\(''\); return;/.test(mv));
  // 사용자 신고 2026-12-15 — 휴대폰 12월에 TIGER 반도체TOP10커버드콜액티브(12/11 공시)가 없고 PC에는 있었다:
  //   새 공시는 PC 표 ↻(refreshDivHistory)로만 들어오는데 휴대폰엔 그 길이 없었다. 예상 줄 세후도 PC 칸(예상 세후)과 달랐다.
  ok('#W16 예상 줄 과세·세후 = PC 칸·연간 칸과 같은 divExpectedCellTax · 예상 줄에 입금 세후(net)를 세후 자리로 쓰지 않음',
    /^export function divExpectedCellTax\(/m.test(dst)
    // 선언 1 + PC 해외 칸·국내 칸·국내 연간 칸 3
    && (dst.match(/divExpectedCellTax\(row, d, taxRate, dividendTaxHistory, usdkrw\)/g) || []).length === 4
    && !/perShareTaxableBase \* d\.qty/.test(dst.slice(dst.indexOf('export default function DividendSummaryTable(')))
    // PC 칸이 보이는 숫자 = 그 함수 값 그대로(국내 과세·세후 · 해외 세후 $·원 · 국내 연간 과세)
    && /const \{ tax: taxAmt, after \} = divExpectedCellTax\(row, d, taxRate, dividendTaxHistory, usdkrw\);\s*return \(<>\s*<span className="text-orange-300\/55 text-\[9px\]">\{formatCurrency\(taxAmt\)\}<\/span>\s*<span className="text-green-400\/60 text-\[9px\]">\{formatCurrency\(after\)\}<\/span>/.test(dst)
    && /const \{ afterUsd: afterTaxUsd, after: afterTaxKrw \} = divExpectedCellTax\(row, d, taxRate, dividendTaxHistory, usdkrw\);/.test(dst)
    && /<span>\{afterTaxUsd > 0 \? formatUsd\(afterTaxUsd\) : '-'\}<\/span>\s*\{afterTaxKrw > 0 && <span className="text-gray-500 text-\[9px\]">\{formatCurrency\(afterTaxKrw\)\}<\/span>\}/.test(dst)
    && /const tax = row\.monthData\.reduce\(\(s, d\) => s \+ \(divExpectedCellTax\(row, d, taxRate, dividendTaxHistory, usdkrw\)\.tax \|\| 0\), 0\);\s*return \(<>\s*<span className="text-orange-300\/55 text-\[9px\] font-normal">\{formatCurrency\(tax\)\}<\/span>\s*<span className="text-green-400\/70 text-\[9px\] font-normal">\{formatCurrency\(row\.annual - tax\)\}<\/span>/.test(dst)
    && /divMonthStocks\(expectedRows, actualRows, mi, \(row, d\) => divExpectedCellTax\(row, d, rateOf\(row\.portfolioId\), dividendTaxHistory, usdkrw\)\)/.test(md)
    && /^import \{[^}]*\bdivExpectedCellTax\b[^}]*\} from '\.\/DividendSummaryTable';$/m.test(md)
    && /\{s\.amount > 0 && !s\.overseas && s\.tax != null && \(/.test(md) && /\{!\(s\.amount > 0\) && s\.net != null && /.test(md));
  ok('#W17 분배금 공시 새로고침 = PC ↻ 와 휴대폰(↻ · 열 때 30분에 한 번)이 같은 refreshDivHistory · 같은 저장(updatePortfolioDividendHistory) · 관리자 접속 중엔 스스로 안 함',
    /^export async function refreshDivHistory\(/m.test(dst)
    && /try \{ await refreshDivHistory\(nonGoldPortfolios, updatePortfolioDividendHistory\); \} finally \{ setLoading\(false\); \}/.test(dst)
    && (dst.match(/fetchDividendHistory\(/g) || []).length === 1 && (dst.match(/fetchYahooDividendHistory\(/g) || []).length === 1
    && /try \{ await refreshDivHistory\(divPortfolios\(portfolios, currentYear, false\), div\.onRefresh\); \}/.test(md)
    && /^import \{[^}]*\brefreshDivHistory\b[^}]*\} from '\.\/DividendSummaryTable';$/m.test(md)
    && /if \(!div\?\.autoRefresh \|\| !div\?\.onRefresh\) return;\s*if \(Date\.now\(\) - lastAutoRefreshAt < AUTO_REFRESH_MS\) return;\s*lastAutoRefreshAt = Date\.now\(\);\s*refreshDiv\(\);/.test(md)
    && /onClick=\{refreshDiv\}/.test(md) && /<RotateCw size=/.test(md) && /^import \{[^}]*\bRotateCw\b[^}]*\} from 'lucide-react';$/m.test(md)
    && /onRefresh: updatePortfolioDividendHistory, autoRefresh: !ADMIN_VIEW_EMAIL && !adminViewingAs,/.test(app));
}

console.log(`\n${fail ? '❌' : '✅'} verify:mobile-dividend — ${pass} 통과 / ${fail} 실패`);
process.exit(fail ? 1 : 0);
