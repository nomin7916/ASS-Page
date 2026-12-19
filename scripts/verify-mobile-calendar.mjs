// verify:mobile-calendar — 휴대폰 「투자달력」(사용자 확정 2026-12-17 시안)
//   src/mobileCalendar.ts 를 직접 import한다(미러 금지). 런타임이 .ts를 못 읽으면 단위 검사만 건너뛴다.
//   + 배선 가드: 대시보드 단추 · App이 PC 메모 달력과 같은 원본·핸들러를 넘김 · 뒤로 가기 · 종가 맵 · import 0.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name}`); } };
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

let M = null;
try { M = await import(pathToFileURL(join(ROOT, 'src/mobileCalendar.ts')).href); }
catch (e) {
  const unsupported = e && (e.code === 'ERR_UNKNOWN_FILE_EXTENSION' || /Unknown file extension/.test(String(e.message)));
  if (unsupported) console.log('  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 단위 검사를 건너뜁니다.');
  else { fail++; console.log(`  ✗ src/mobileCalendar.ts 를 불러오지 못했습니다 — ${e && (e.code || e.message)}`); }
}

console.log('\n── 파트① 달 칸·묶음(PC 메모 달력과 같은 규칙) ──');
if (M) {
  const cells = M.monthCells(2026, 11);   // 2026-12: 1일 = 화요일
  ok('#C1 2026년 12월 = 앞 빈 칸 2 · 35칸 · 1일 화요일 · 31일 키', cells.length === 35 && cells[0].day === 0 && cells[1].day === 0
    && cells[2].key === '2026-12-01' && cells[2].dow === 2 && cells[32].key === '2026-12-31');
  ok('#C2 2026년 2월 = 28칸(1일 일요일)', M.monthCells(2026, 1).length === 28);

  const pf = [
    { id: 'a', name: 'ISA 4560', investmentNotes: [{ id: 'n1', date: '2026-12-17', content: '첫 줄\n둘째 줄' }, { id: 'n2', date: '2026-02-31', content: '손상' }] },
    { id: 'b', name: '삭제 계좌', deletedAt: '2026-12-01', investmentNotes: [{ id: 'n3', date: '2026-12-17', content: '옛 기록' }] },
    { id: 'c', name: '간편', accountType: 'simple' },
  ];
  const notes = M.groupNotes(pf);
  ok('#C3 투자기록 = 계좌·날짜 묶음 · 손상 날짜 제외 · 삭제 계좌도 포함(회색)', notes['2026-12-17'].length === 2 && !notes['2026-02-31']
    && notes['2026-12-17'][1].deleted === true);
  const tr = M.groupTransfers([{ id: 'x', name: '해외', accountType: 'overseas' }], () => [{ date: '2026-12-12', role: 'out', toName: '연금', name: 'GPIQ', quantity: 3 }]);
  ok('#C4 종목이관 = 원장 이관 줄(collectTransferRows) · 해외 = USD', tr['2026-12-12'][0].currency === 'USD');
  const led = M.groupLedger([2026], () => ({ '2026-12-10': [{ bookId: 'k', bookName: '생활비', kind: 'touch', reflectedExpense: 1820000, momComparable: true, momDelta: -78000, momRate: -0.041 }] }));
  ok('#C5 가계부 = 장부 단위 묶음 · 반영 총지출 · 전월 대비', led['2026-12-10'][0].bookName === '생활비' && M.ledgerLine(led['2026-12-10'][0].events, false) === '총지출 182만 ▼ 4.1%'
    && M.ledgerLine(led['2026-12-10'][0].events, true).includes('***'));

  const memos = { '2026-12-17': [{ id: 'm1', content: '메모' }, { id: 'r1', kind: 'rebalTarget', accountName: 'ISA', rows: [{}, {}] }, { id: 'l1', kind: 'ladderLog', content: '계산기' }] };
  const items = M.dayItems('2026-12-17', { memos, notes, qty: { '2026-12-17': [{ portfolioId: 'a', accountName: 'ISA', rows: [{}, {}, {}] }] } }, false);
  ok('#C6 그날 줄 = PC 칩 순서(목표비중 → 투자기록 → 수량변경) 다음 메모 · kind 있는 다른 기록(ladderLog)은 메모로 새지 않음',
    items.map((x) => x.kind).join(',') === 'rebalTarget,note,note,qty,memo' && !items.some((x) => x.title === '계산기'));
  ok('#C7 투자기록 줄 글 = 첫 줄', items[1].text === '첫 줄');
  ok('#C8 점 = 종류마다 하나', M.dayKindsOf(items).join(',') === 'rebalTarget,note,qty,memo');

  console.log('\n── 파트② 쓰기(PC savePad·saveNotePad·saveNewNote와 같은 규칙) ──');
  ok('#C9 새 메모 빈 글 = 만들지 않음', M.upsertMemo(memos, '2026-12-18', null, '  ', 'z', 1) === null);
  const a1 = M.upsertMemo(memos, '2026-12-18', null, '새 메모', 'z', 1);
  ok('#C10 새 메모 = 그날 뒤에 추가 · 원본은 그대로', a1['2026-12-18'][0].id === 'z' && !memos['2026-12-18']);
  const a2 = M.upsertMemo(a1, '2026-12-18', 'z', '', 'q', 2);
  ok('#C11 고친 뒤 빈 글 = 삭제 · 그날이 비면 키 삭제', !('2026-12-18' in a2));
  ok('#C12 메모 삭제는 그 메모만 · 목표비중 기록은 남음', M.deleteMemo(memos, '2026-12-17', 'm1')['2026-12-17'].map((x) => x.id).join(',') === 'r1,l1');
  const ns = [{ id: 'n1', content: 'a' }, { id: 'n2', content: 'b' }];
  const nd = M.applyNoteDrafts(ns, { n1: '고침', n2: ' ' });
  ok('#C13 투자기록 고치기 · 빈 글 = 삭제', nd.length === 1 && nd[0].content === '고침');
  ok('#C14 새 투자기록 = 맨 앞', M.prependNote(ns, 'n9', '2026-12-17', '새')[0].id === 'n9');
  ok('#C15 쓸 수 있는 계좌 = 삭제·간편·마통 제외', M.writableAccounts(pf).map((p) => p.id).join(',') === 'a');

  console.log('\n── 파트③ 이달 요약·지난 값 ──');
  const hist = [
    { date: '2026-12-16', evalAmount: 100, dodAbsChange: 300, dodChange: 0.3, monthlyChange: 10 },
    { date: '2026-12-17', evalAmount: 110, dodAbsChange: null, dodChange: 0, monthlyChange: 11 },
    { date: '2026-11-30', evalAmount: 90, dodAbsChange: 999, dodChange: 1, monthlyChange: 9 },
  ];
  const s = M.monthSummary(hist, 2026, 11, 12.5, '2026-12-17');
  ok('#C16 이달 수익 = 그날 수익 합(보류 null 제외 · 다른 달 제외) · 누적 = 마지막 기록(오늘이면 헤더 값)', s.profit === 300 && s.cum === 12.5);
  ok('#C17 기록 없는 달 = -', M.monthSummary(hist, 2026, 9, null, '').profit === null);
  ok('#C18 비거래일 = 앞 거래일 값', M.onOrBefore({ '2026-12-11': 1450, '2026-12-14': 1460 }, ['2026-12-11', '2026-12-14'], '2026-12-13') === 1450);
}

console.log('\n── 파트④ 배선 ──');
const mod = read('src/mobileCalendar.ts');
ok('#W1 mobileCalendar.ts import 0', !/^import /m.test(mod));
const mv = read('src/components/MobileView.tsx');
ok('#W2 대시보드 「투자달력」 단추 → openCal · 단추 넷이 한 줄(DASH_BTN — 칸이 줄어든다)',
  /data-dash-btn="cal" onClick=\{openCal\} style=\{DASH_BTN\(C\)\}/.test(mv) && />투자달력<\/span>/.test(mv)
  && /const DASH_BTN = \(C\) => \(\{ \.\.\.RESET, flex: '0 1 88px', minWidth: 0,/.test(mv));
ok('#W3 휴대폰 뒤로 가기 = 기록 창 → 달력 → 대시보드(기록 한 칸)',
  /if \(calPushedRef\.current\) \{\n\s+if \(calBackRef\.current\?\.\(\)\) \{/.test(mv) && /calPushedRef\.current = false; calSetRef\.current\?\.\(false\); return;/.test(mv)
  && /<MobileCalendar C=\{C\} hideAmounts=\{hideAmounts\} cal=\{cal\} onClose=\{closeCal\} backRef=\{calBackRef\} \/>/.test(mv));
ok('#W4 달력 화면은 대시보드에서만 · ErrorBoundary로 감쌈', /\{cal && cal\.open && showDashboard && \(\n\s+<ErrorBoundary label="투자 달력">/.test(mv));
const app = read('src/App.tsx');
const appCal = app.slice(app.indexOf('cal={{'), app.indexOf('}}', app.indexOf('cal={{')));
ok('#W5 App = PC <CalendarModal>과 같은 원본·저장 핸들러(메모 ref 함께 · 투자기록 · 계좌별 현황 · 종가 맵 · 가계부 권한)',
  /memos: calendarMemos, onUpdateMemos: \(next\) => \{ calendarMemosRef\.current = next; setCalendarMemos\(next\); \}/.test(appCal)
  && /onUpdateInvestmentNotes: updateInvestmentNotesFor/.test(appCal) && /buildHistDetail, qtyCloses: calQtyCloses/.test(appCal)
  && /metricsHistory: intMonthlyHistory, todayReturnRate: intTotals\.returnRate/.test(appCal)
  && /ledgerBooks: ledgerAccess \? ledgerBooks : \[\]/.test(appCal));
ok('#W6 수량변경 종가 맵은 휴대폰 달력이 열렸을 때도 만든다', /\(showCalendarModal \|\| mobileCalOpen \|\| calWinNonce > 0\) \? buildQtyCloseMap/.test(app)
  && /\[showCalendarModal, mobileCalOpen, calWinNonce,/.test(app));
const mc = read('src/components/MobileCalendar.tsx');
ok('#W7 화면은 계산을 다시 하지 않는다 — 수량변경 = utils.buildQtyChangesByDate · 이관 = collectTransferRows · 가계부 = ledgerEventsByDate',
  /buildQtyChangesByDate\(portfolios\)/.test(mc) && /groupTransfers\(portfolios, collectTransferRows\)/.test(mc) && /ledgerEventsByDate\(cal\.ledgerBooks \|\| \[\], yy, todayYm\)/.test(mc)
  && !/localStorage|sessionStorage|fetch\(/.test(mc));
ok('#W8 저장은 cal 핸들러로만(메모·투자기록)', (mc.match(/cal\.onUpdateMemos\(/g) || []).length === 2 && (mc.match(/cal\.onUpdateInvestmentNotes\(/g) || []).length === 3);

ok('#W9 종류 고르기 = 시안 B(사용자 확정 2026-12-19) — 칩 줄 없음 · 달 줄 오른쪽 단추 하나 · 아래 창 여러 개 고르기 · 모두 켜기 · 뒤로 가기는 창 먼저',
  !/\['all', \.\.\.CAL_KINDS\]/.test(mc) && /data-cal-kind-btn/.test(mc) && /data-cal-kind-sheet/.test(mc)
  && /useState\(CAL_KINDS\)/.test(mc) && /role="checkbox" aria-checked=\{on\}/.test(mc) && /setShown\(CAL_KINDS\)/.test(mc)
  && /if \(kindOpen\) \{ setKindOpen\(false\); return true; \}/.test(mc) && /\[backRef, sheet, kindOpen\]/.test(mc)
  && /\.filter\(\(it\) => isShown\(it\.kind\)\)/.test(mc) && /dayKindsOf\(dayItems\(c\.key, src, hideAmounts\)\)\.filter\(isShown\)/.test(mc));

console.log(`\n${fail ? '❌' : '✅'} verify:mobile-calendar — ${pass} 통과 / ${fail} 실패`);
process.exit(fail ? 1 : 0);
