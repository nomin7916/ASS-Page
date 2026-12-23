#!/usr/bin/env node
// 관심종목(watchlistGroups) 검증 — 그룹 사이드바 · 순서 드래그 · 별도 브라우저 창.
//
// 이 파일이 고정하는 것은 "조용히 원복되거나, 조용히 데이터가 사라지는" 결함들이다.
//   파트① `src/watchlistGroups.ts` **직접 import** (#1~#20)
//     ⚠️ 미러 금지 — 미러를 두면 src/미러 한쪽만 고친 변경이 둘 다 통과한다.
//     #1~#5   isAutoWatchGroup / manualWatchGroupIds — 자동 그룹 게이트와 좌표계
//     #6~#16  reorderManualWatchGroups — 자동 그룹 자리 고정 · 변화 없으면 같은 참조 ·
//             recordRecent(최근조회를 항상 맨 앞으로) 이후에도 사용자 순서가 살아남는가
//     #17~#20 손상 입력 방어(throw 금지 — 렌더 중 예외는 루트 ErrorBoundary까지 올라간다)
//     #21~#32 normalizeWatchView / sameWatchView — 보기 상태(기간·직접 선택 날짜·정렬) 저장값 정규화
//     #33~#50 normalizeWatchSize / sameWatchSize / resizeWatchRect / watchSizeAfterResize — 팝업 크기 조절
//     #51~#69 종목 하이라이트 — 팔레트 · 다음 색(칠할 때마다 다른 색) · 켜고 끄기 · 모두 해제
//   파트①-b `src/watchlistChart.ts` **직접 import** (#80~#98b)
//     #80~#83 기간 구간·등락율 — 옛 팝업 본문(legacy*)과 무작위 대조(팝업 숫자가 한 글자도 안 바뀌었는가)
//     #84~#92 종목 비교 차트 창 — 행·직전 종가·구간 수익률·날짜 라벨·주소·창 이름
//     #93~#95 최근 분배금 — 네이버 ETF 이력 · 일반 주식 연간 요약 · 야후(직전 종가 대비 분배율)
//     #96~#96m 차트 구간 선택 상태 전이 — 드래그 · 더블클릭 시작점 고정 → 끝점 클릭(수익률 차트와 같은 제스처)
//     #97a~#97o 보유 종목 매입가 — 표의 구매단가와 같은 식 · 계좌별 · 통화 맞춤 · 눈금 넓히기/가장자리 판정
//     #98a~#98b 앞자리 0이 빠진 국내 코드 복원 후보(241D0 → 0241D0)
//     #99a~#99i 자동 '보유종목' 그룹 — 전체 계좌 종목 · 같은 종목은 한 줄(보유 계좌 목록) · 통화가 다르면 따로
//     #99j~#99n 차트 창 비교 종목 찾기 — 보유 카탈로그(매입가 없음) · 계좌 → 종목 · 이름 일부·초성·조합 중 글자 · 순위
//     #M1~#M13 이동평균선 — 참조 구현 대조 · 조회 전 종가로 첫날부터 · 수익률 기준 · 색 칸 유지 · 색 구분 · 주소
//   파트② 소스 텍스트 가드 (#G1~#G109f)
//     미러로는 표현할 수 없는 **배선**을 단언한다(브릿지·읽기 전용·좌표계·부팅 분기).
//     ⚠️ 실패 시 **먼저 정규식이 낡았는지 확인**하고, 계약 자체가 바뀐 게 아니면 정규식을 고칠 것.
//     ⚠️ 가드는 '선언'이 아니라 **사용부**를 단언한다.

import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0, fail = 0;
const ok = (name, cond) => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}`); }
};
const eq = (name, got, want) => {
  if (Object.is(got, want)) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}\n      got  ${got}\n      want ${want}`); }
};
// ⚠️ 예외를 '그 케이스의 실패'로 바꾸는 래퍼 — 직접 호출하면 던지는 구현이 스크립트를 통째로
//    중단시켜 어느 계약이 깨졌는지 알 수 없고, 변이 테스트에서 '검출됨'과 '죽은 단언'을 구분할 수 없다.
const S = (label, fn, check) => {
  try { const v = fn(); ok(label, check ? check(v) : true); return v; }
  catch (e) { fail++; console.log(`  ✗ ${label} — threw ${e && e.message}`); return undefined; }
};
const src = (rel) => { try { return readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n'); } catch { return ''; } };
// 이 저장소는 금지 이유를 바로 그 자리 주석에 적으므로, '부재' 단언은 반드시 주석을 걷어낸 뒤 잰다.
const stripComments = (s) => s
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

// ════════════════════════════════════════════════════════════════════════════
console.log('\n── 파트① 그룹 순수 로직 (src/watchlistGroups.ts 직접 import) ──');

let W = null;
try {
  W = await import(pathToFileURL(join(ROOT, 'src/watchlistGroups.ts')).href);
} catch (e) {
  // ⚠️ '런타임이 .ts를 못 읽는다'와 '모듈이 깨졌다'를 반드시 구분한다 — 뭉뚱그려 건너뛰면
  //    import 경로에서 `.ts`를 떼는 것만으로 파트①이 조용히 사라지고도 종료코드 0이 나온다.
  const unsupported = e && (e.code === 'ERR_UNKNOWN_FILE_EXTENSION' || /Unknown file extension/.test(String(e.message)));
  if (unsupported) console.log(`  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 파트①을 건너뜁니다 (${e.code}).`);
  else { fail++; console.log(`  ✗ 파트① 모듈을 불러오지 못했습니다 — ${e && (e.code || e.message)}`); }
}

if (W) {
  const { WATCH_RECENT_ID, isAutoWatchGroup, manualWatchGroupIds, reorderManualWatchGroups } = W;

  const R = { id: WATCH_RECENT_ID, name: '최근조회', auto: true };
  const base = [R, { id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
  const names = (arr) => (Array.isArray(arr) ? arr.map((g) => g && g.name).join(',') : String(arr));

  // `recordRecent`(WatchlistPopup) 미러 — 최근조회를 **항상 배열 맨 앞**에 다시 붙인다.
  // 이 절이 존재하는 이유 자체이므로 여기에만 미러를 둔다(순수 모듈 밖의 동작이라 import 불가).
  const recordRecent = (arr) => {
    const recent = arr.find((g) => g.id === WATCH_RECENT_ID);
    const others = arr.filter((g) => g.id !== WATCH_RECENT_ID);
    return [{ id: WATCH_RECENT_ID, name: '최근조회', auto: true, createdAt: recent?.createdAt }, ...others];
  };

  // ── 자동 그룹 게이트 ──
  ok('#1 예약 id로 자동 그룹 판정', isAutoWatchGroup(R) === true);
  ok('#2 auto 플래그로도 자동 그룹 판정(id가 달라도)', isAutoWatchGroup({ id: 'x', auto: true }) === true);
  ok('#3 일반 그룹은 자동 아님', isAutoWatchGroup({ id: 'a' }) === false);
  ok('#4 null/undefined 방어', isAutoWatchGroup(null) === false && isAutoWatchGroup(undefined) === false);
  eq('#5 manualWatchGroupIds는 자동 그룹을 뺀 순서 그대로', manualWatchGroupIds(base).join(','), 'a,b,c');

  // ── 재정렬 ──
  eq('#6 C를 맨 앞(수동 슬롯 0)으로', names(reorderManualWatchGroups(base, 'c', 0)), '최근조회,C,A,B');
  eq('#7 A를 맨 뒤(수동 슬롯 3)로', names(reorderManualWatchGroups(base, 'a', 3)), '최근조회,B,C,A');
  eq('#8 A를 B 뒤(수동 슬롯 2)로', names(reorderManualWatchGroups(base, 'a', 2)), '최근조회,B,A,C');
  ok('#9 자동 그룹은 항상 원래 인덱스에 남는다',
    reorderManualWatchGroups(base, 'c', 0)[0].id === WATCH_RECENT_ID);

  // ⚠️ 이 절의 존재 이유 — recordRecent가 최근조회를 맨 앞으로 되돌려도 사용자가 정한
  //    수동 그룹 순서는 살아남아야 한다. 살아남지 못하면 '드래그가 안 먹는' 것으로 보인다.
  eq('#10 recordRecent 이후에도 사용자 순서 보존',
    names(recordRecent(reorderManualWatchGroups(base, 'c', 0))), '최근조회,C,A,B');

  // ⚠️ 변화가 없으면 **같은 참조** — 새 배열을 만들면 지문(JSON.stringify)이 그대로여도
  //    setState가 돌아 제스처마다 헛된 렌더·Drive 저장이 나간다.
  ok('#11 제자리 드롭 → 같은 참조', reorderManualWatchGroups(base, 'b', 1) === base);
  ok('#12 뒤에서 제자리 드롭 → 같은 참조', reorderManualWatchGroups(base, 'b', 2) === base);
  ok('#13 없는 id → 같은 참조', reorderManualWatchGroups(base, 'zz', 0) === base);
  ok('#14 자동 그룹 id로는 이동 불가(같은 참조)', reorderManualWatchGroups(base, WATCH_RECENT_ID, 2) === base);

  // 자동 그룹이 중간/없는 손상·변형 배열에서도 자리 고정이 산술이 아니라 구조로 성립하는가
  const odd = [{ id: 'a', name: 'A' }, R, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
  eq('#15 자동 그룹이 중간에 있어도 그 인덱스 고정', names(reorderManualWatchGroups(odd, 'c', 0)), 'C,최근조회,A,B');
  eq('#16 그 결과에서 자동 그룹 인덱스', reorderManualWatchGroups(odd, 'c', 0).findIndex((g) => g.id === WATCH_RECENT_ID), 1);

  const one = [R, { id: 'a', name: 'A' }];
  ok('#17 수동 1개면 어디로 끌어도 같은 참조',
    reorderManualWatchGroups(one, 'a', 0) === one && reorderManualWatchGroups(one, 'a', 1) === one);

  // ── 손상 입력 방어 (throw 금지) ──
  S('#18 배열이 아니면 그대로 반환', () => reorderManualWatchGroups(null, 'a', 0), (v) => v === null);
  S('#19 to가 정수가 아니면 같은 참조', () => reorderManualWatchGroups(base, 'a', 'x'), (v) => v === base);
  S('#20 항목에 id가 없어도 던지지 않는다', () => reorderManualWatchGroups([R, {}, { id: 'a' }], 'a', 0),
    (v) => Array.isArray(v));

  // ── 보기 상태(조회 기간 · 직접 선택 시작/종료일 · 등락율 정렬) ──
  const { normalizeWatchView: N, sameWatchView: SAME, DEFAULT_WATCH_VIEW: DEF, WATCH_PERIODS } = W;
  const nv = (v) => S('(normalize)', () => N(v)) || {};
  // ⚠️ 기본값 = 종전 화면 기본값('1개월', 정렬 없음) — 저장값이 없는 사용자는 종전과 똑같이 보여야 한다.
  ok('#21 기본값은 1개월·정렬 없음(하위호환)', DEF.period === '1개월' && DEF.sortDir === null && DEF.customStart === '' && DEF.customEnd === '');
  eq('#22 기간 목록 = 화면 버튼 6종(직접 포함)', (WATCH_PERIODS || []).join(','), '1일,1주,1개월,3개월,1년,직접');
  eq('#23 정상 값은 그대로', JSON.stringify(nv({ period: '1년', customStart: '', customEnd: '', sortDir: 'asc' })),
    JSON.stringify({ period: '1년', customStart: '', customEnd: '', sortDir: 'asc', showDiv: false, ma: null, maOff: false }));
  eq('#24 화이트리스트 밖 기간은 기본값', nv({ period: 'weke' }).period, '1개월');
  eq('#25 직접 선택 + 시작일 보존', JSON.stringify(nv({ period: '직접', customStart: '2025-01-02', customEnd: '2025-06-30' })),
    JSON.stringify({ period: '직접', customStart: '2025-01-02', customEnd: '2025-06-30', sortDir: null, showDiv: false, ma: null, maOff: false }));
  // ── 분배금 열 펼침(showDiv) — 기본 숨김(사용자 요청), 옛 저장값·손상값도 숨김 ──
  ok('#25b showDiv 기본값은 false(기본 숨김)', DEF.showDiv === false && nv({}).showDiv === false);
  eq('#25c showDiv는 === true 일 때만 펼침(문자열·1·"true"는 숨김)',
    [nv({ showDiv: true }).showDiv, nv({ showDiv: 'true' }).showDiv, nv({ showDiv: 1 }).showDiv, nv({ showDiv: null }).showDiv].join(','),
    'true,false,false,false');
  // ⚠️ 비교에서 빠지면 '분배금 열만 펼친 클릭'이 같은 값으로 오판돼 저장되지 않는다.
  ok('#25d sameWatchView 가 showDiv 차이를 잡는다', !SAME({ showDiv: true }, { showDiv: false }) && SAME({ showDiv: false }, {}));
  eq('#26 직접 선택인데 시작일이 없으면 기본 기간(결과를 낼 수 없다)', nv({ period: '직접', customStart: '' }).period, '1개월');
  eq('#27 달력에 없는 날짜는 버린다(2026-02-31)', nv({ period: '직접', customStart: '2026-02-31' }).customStart, '');
  eq('#28 종료일이 시작일보다 앞이면 비운다(현재까지)', nv({ period: '직접', customStart: '2025-05-01', customEnd: '2025-04-01' }).customEnd, '');
  eq('#29 정렬은 desc/asc만, 그 외는 null', [nv({ sortDir: 'desc' }).sortDir, nv({ sortDir: 'up' }).sortDir, nv({ sortDir: 1 }).sortDir].join(','), 'desc,,');
  S('#30 null·문자열·배열 입력도 던지지 않고 기본값', () => [N(null), N('x'), N([1])],
    (arr) => arr.every((v) => v.period === '1개월' && v.sortDir === null));
  ok('#31 sameWatchView — 같은 내용이면 true(손상 키는 정규화 후 비교)',
    SAME({ period: '1주', sortDir: 'desc' }, { period: '1주', customStart: '', customEnd: '', sortDir: 'desc', extra: 1 }));
  ok('#32 sameWatchView — 정렬만 달라도 false', !SAME({ period: '1주', sortDir: 'desc' }, { period: '1주', sortDir: 'asc' }));
  // ── 종목 차트 창 이평선 저장(사용자 요청 2026-11-06) — null = 고른 적 없음(창 기본값) · [] = 모두 끔 ──
  ok('#32b 이평선 기본값 = 고른 적 없음(null) · 보이기(maOff false) — 옛 저장값도 같다',
    DEF.ma === null && DEF.maOff === false && nv({ period: '1주' }).ma === null && nv({}).maOff === false);
  eq('#32c 이평선 정리 — 색 칸 순서 · 잘못되거나 겹친 값은 빈 칸(0) · 최대 5자리 · 끝 빈 칸 제외 · 빈 배열 유지 · 배열이 아니면 null',
    JSON.stringify([nv({ ma: [200, '5', 5, 150, 1, 60] }).ma, nv({ ma: [5, 0, 60, 0] }).ma, nv({ ma: [2, 3, 4, 5, 6, 7] }).ma, nv({ ma: [] }).ma, nv({ ma: '5,20' }).ma, nv({ ma: { 0: 5 } }).ma]),
    JSON.stringify([[200, 5, 0, 150], [5, 0, 60], [2, 3, 4, 5, 6], [], null, null]));
  eq('#32d maOff 는 === true 일 때만 숨김', [nv({ maOff: true }).maOff, nv({ maOff: 'true' }).maOff, nv({ maOff: 1 }).maOff].join(','), 'true,false,false');
  // ⚠️ 비교에서 빠지면 '이평선만 바꾼 저장'이 같은 값으로 오판돼 Drive에 실리지 않는다. 순서는 선 색 순서라 다르면 다른 값.
  ok('#32e sameWatchView 가 이평선 차이(기간·순서·없음↔모두 끔·숨김)를 잡는다',
    !SAME({ ma: [5, 20] }, { ma: [5, 60] }) && !SAME({ ma: [5, 20] }, { ma: [20, 5] }) && !SAME({ ma: null }, { ma: [] })
    && !SAME({ maOff: true }, {}) && SAME({ ma: [5, 20], maOff: false }, { ma: ['5', 20, 20] }));

  // ── 팝업 크기(모서리·가장자리 끌기) ──
  const { normalizeWatchSize: NS, sameWatchSize: SS, resizeWatchRect: RR, watchSizeAfterResize: AFTER,
    WATCH_SIZE_FLOOR: FLOOR, WATCH_SIZE_CEIL: CEIL } = W;
  const ns = (v) => S('(normalizeSize)', () => NS(v));
  const js = (v) => JSON.stringify(v);
  // ⚠️ 기본 크기는 한 가지 모양(null)만 — 객체 {w:null,h:null}이 섞이면 같은 상태가 두 저장값을 갖는다.
  ok('#33 손상·빈 입력은 null(= 기본 크기)', [null, undefined, 'x', 3, [], {}].every((v) => ns(v) === null));
  eq('#34 정상 값은 반올림해 보존(높이 자동은 null)', js(ns({ w: 900.4, h: null })), js({ w: 900, h: null }));
  eq('#35 두 축이 모두 자동이면 null', ns({ w: null, h: null }), null);
  eq('#36 하한·상한으로 묶는다', js(ns({ w: 10, h: 99999 })), js({ w: FLOOR, h: CEIL }));
  eq('#37 NaN·Infinity·문자는 그 축만 자동', js(ns({ w: NaN, h: '500' })), js(null));
  eq('#37b 한 축만 손상이면 다른 축은 산다', js(ns({ w: Infinity, h: 480 })), js({ w: null, h: 480 }));
  ok('#38 sameWatchSize — 기본끼리 true · 같은 값 true · 1px 달라도 false',
    SS(null, {}) && SS({ w: 900 }, { w: 900, h: null }) && !SS({ w: 900 }, { w: 901 }) && !SS(null, { w: 900 }));

  const st = (dir, extra) => ({ dir, x: 100, y: 80, w: 800, h: 500, minW: 500, minH: 260, ...extra });
  const rr = (dir, dx, dy, extra, vw = 1600, vh = 1000) => S(`(resize ${dir})`, () => RR(st(dir, extra), dx, dy, vw, vh)) || {};
  // ⚠️ 반대편 가장자리는 제자리여야 한다(창 크기 조절의 감각) — 왼쪽을 끌었는데 오른쪽 끝이 움직이면 패널이 미끄러진다.
  eq('#39 오른쪽(e) +100 → 폭만 늘고 위치·높이는 그대로', js(rr('e', 100, 50)), js({ x: 100, y: 80, w: 900, h: 500 }));
  eq('#40 왼쪽(w) −100 → 왼쪽으로 넓어지고 오른쪽 끝 고정', js(rr('w', -100, 0)), js({ x: 0, y: 80, w: 900, h: 500 }));
  { const r = rr('w', 600, 0); eq('#41 왼쪽을 최소 폭 너머로 끌어도 오른쪽 끝 고정 + 최소 폭', `${r.w},${r.x + r.w}`, '500,900'); }
  { const r = rr('e', 5000, 0); ok('#42 오른쪽은 화면 밖으로 넓어지지 않는다(화면 끝·여백 20px)', r.x + r.w <= 1600 && r.w <= 1600 - 20); }
  eq('#43 아래(s)는 최소 높이 아래로 줄지 않는다', rr('s', 0, -900).h, 260);
  { const r = rr('n', 0, -40); eq('#44 위(n)를 끌면 아래 끝 고정', `${r.y},${r.h},${r.y + r.h}`, '40,540,580'); }
  { const r = rr('n', 0, -500); ok('#44b 위(n)는 화면 위로 넘어가지 않는다', r.y === 0 && r.y + r.h === 580); }
  eq('#45 모서리(se)는 두 축을 함께', js(rr('se', 40, 30)), js({ x: 100, y: 80, w: 840, h: 530 }));
  eq('#45b 모서리(nw)는 위·왼쪽을 옮기고 오른쪽 아래 고정', js(rr('nw', -50, -30)), js({ x: 50, y: 50, w: 850, h: 530 }));
  S('#46 손상 입력에도 던지지 않고 유한한 숫자', () => RR(null, NaN, undefined, 'x', null),
    (v) => v && [v.x, v.y, v.w, v.h].every(Number.isFinite));
  { const r = rr('s', 0, 5000, {}, 1600, 700); ok('#46b 아래는 화면 높이(여백 10px)를 넘지 않는다', r.y + r.h <= 700 && r.h <= 700 - 10); }

  // ⚠️ 끈 축만 저장한다 — 오른쪽만 끌었는데 그 순간의 실측 높이까지 박으면 내용에 맞춰 자라던 높이가 고정된다.
  eq('#47 오른쪽만 끌면 폭만 저장(높이는 자동 유지)', js(AFTER('e', { w: 950, h: 612 }, null)), js({ w: 950, h: null }));
  eq('#48 아래만 끌면 높이만 저장(폭은 이전 값)', js(AFTER('s', { w: 777, h: 640 }, { w: 900, h: null })), js({ w: 900, h: 640 }));
  eq('#49 모서리는 두 축 모두', js(AFTER('sw', { w: 700, h: 600 }, null)), js({ w: 700, h: 600 }));
  eq('#50 가로만 끌어도 이미 고정한 높이는 보존', js(AFTER('w', { w: 820, h: 300 }, { w: 900, h: 480 })), js({ w: 820, h: 480 }));

  // ── 종목 하이라이트(행 왼쪽 끝 클릭 — 칠할 때마다 다른 색) ──
  const { WATCH_HIGHLIGHT_COLORS: PAL, watchHighlightOf: HOF, nextWatchHighlight: NEXT,
    toggleWatchHighlight: TOG, clearWatchHighlights: CLR } = W;
  const keys = (PAL || []).map((c) => c.key);
  ok('#51 팔레트 8색 · key/hex 중복 없음', keys.length === 8 && new Set(keys).size === 8
    && new Set((PAL || []).map((c) => c.hex)).size === 8);
  // ⚠️ 옆 칸 등락율이 상승=빨강 / 하락=파랑이라 그 계열을 쓰면 하이라이트가 등락으로 읽힌다.
  const hueOf = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    if (d < 0.15) return null;   // 무채색에 가까움(흰색 칸) — 색상각이 의미 없다
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  };
  ok('#52 빨강·파랑 계열 없음(등락율 색과 혼동 금지)', (PAL || []).every((c) => {
    const h = hueOf(c.hex);
    return h == null || !(h < 15 || h >= 345 || (h >= 200 && h <= 245));
  }));
  ok('#53 watchHighlightOf — 팔레트 key만 인정(손상·옛 값은 null)',
    HOF('amber')?.hex === PAL[0].hex && [null, undefined, 'red', 3, {}, ''].every((v) => HOF(v) === null));
  eq('#54 아무도 안 칠했으면 첫 색', NEXT([]), keys[0]);
  eq('#55 이미 쓴 색은 건너뛴다', NEXT([{ highlight: keys[0] }, { highlight: keys[2] }]), keys[1]);
  eq('#56 손상값은 쓴 색으로 세지 않는다', NEXT([{ highlight: 'red' }, { highlight: null }]), keys[0]);
  eq('#57 다 쓰면 가장 적게 쓴 색(팔레트 순서)', NEXT([...keys.map((k) => ({ highlight: k })), { highlight: keys[0] }]), keys[1]);
  S('#57b 배열이 아니어도 던지지 않고 첫 색', () => NEXT(null), (v) => v === keys[0]);

  const mk = () => [
    { id: 'g1', name: 'G1', stocks: [{ id: 's1', code: 'A' }, { id: 's2', code: 'B' }, { id: 's3', code: 'C' }, { id: 's4', code: 'D' }] },
    { id: 'g2', name: 'G2', stocks: [{ id: 't1', code: 'A', highlight: keys[0] }] },
  ];
  const hlOf = (gs, gid, sid) => gs.find((g) => g.id === gid).stocks.find((s) => s.id === sid).highlight;
  {
    const g0 = mk();
    const a = S('(toggle)', () => TOG(g0, 'g1', 's1'));
    eq('#58 켜면 그 그룹의 다음 색', a && hlOf(a, 'g1', 's1'), keys[0]);
    ok('#59 다른 그룹·다른 종목은 같은 참조(불변 갱신)', a && a[1] === g0[1] && a[0].stocks[1] === g0[0].stocks[1] && a !== g0);
    // ⚠️ 그룹마다 따로 센다 — 다른 그룹(g2)이 amber를 써도 g1의 첫 색은 amber다.
    const b = TOG(TOG(a, 'g1', 's2'), 'g1', 's3');
    eq('#60 칠할 때마다 다른 색', ['s1', 's2', 's3'].map((id) => hlOf(b, 'g1', id)).join(','), keys.slice(0, 3).join(','));
    const c = TOG(b, 'g1', 's2');
    ok('#61 다시 누르면 해제 — 필드 자체를 지운다(null을 남기지 않는다)',
      !Object.prototype.hasOwnProperty.call(c[0].stocks[1], 'highlight') && !JSON.stringify(c[0].stocks[1]).includes('highlight'));
    // 가운데 색을 지운 뒤 새로 칠하면 비어 있는 그 색 — '마지막 색의 다음'이면 이미 쓰는 색과 겹친다.
    const d = TOG(c, 'g1', 's4');
    eq('#62 지운 자리의 색을 다시 쓴다(현재 칠한 색과 겹치지 않음)', hlOf(d, 'g1', 's4'), keys[1]);
    ok('#63 칠한 색이 서로 다르다', new Set(['s1', 's3', 's4'].map((id) => hlOf(d, 'g1', id))).size === 3);
  }
  {
    const g0 = mk();
    ok('#64 없는 그룹·없는 종목·배열 아님 → 같은 참조',
      TOG(g0, 'zz', 's1') === g0 && TOG(g0, 'g1', 'zz') === g0 && TOG(null, 'g1', 's1') === null);
    const bad = [{ id: 'g1', stocks: [{ id: 's1', highlight: 'red' }] }];
    eq('#65 손상값이 있던 종목을 누르면 정상 색으로 칠한다', TOG(bad, 'g1', 's1')[0].stocks[0].highlight, keys[0]);
    const frozen = JSON.parse(JSON.stringify(g0));
    const deepFreeze = (o) => { Object.values(o).forEach((v) => v && typeof v === 'object' && deepFreeze(v)); return Object.freeze(o); };
    S('#66 입력을 제자리에서 바꾸지 않는다(얼린 입력에도 던지지 않음)', () => TOG(deepFreeze(frozen), 'g2', 't1'),
      (v) => Array.isArray(v) && frozen[1].stocks[0].highlight === keys[0]);
    S('#66b stocks가 없는 그룹도 던지지 않는다', () => TOG([{ id: 'g1' }], 'g1', 's1'), (v) => Array.isArray(v));
  }
  {
    const g0 = mk();
    const lit = TOG(TOG(g0, 'g1', 's1'), 'g1', 's2');
    const cl = S('(clear)', () => CLR(lit, 'g1'));
    ok('#67 모두 해제 — 그 그룹의 highlight 필드를 전부 지운다',
      cl && cl[0].stocks.every((s) => !Object.prototype.hasOwnProperty.call(s, 'highlight')));
    ok('#68 다른 그룹은 건드리지 않는다(같은 참조)', cl && cl[1] === lit[1]);
    ok('#69 지울 것이 없으면 같은 참조(헛된 저장 방지)', CLR(g0, 'g1') === g0 && CLR(g0, 'zz') === g0 && CLR(null, 'g1') === null);
    const withNull = [{ id: 'g1', stocks: [{ id: 's1', highlight: null }] }];
    ok('#69b 손상값(null)도 지울 대상', CLR(withNull, 'g1') !== withNull);
  }
}

// ════════════════════════════════════════════════════════════════════════════
console.log('\n── 파트①-b 기간 구간 · 종목 비교 차트 · 최근 분배금 (src/watchlistChart.ts 직접 import) ──');

let C = null;
try {
  C = await import(pathToFileURL(join(ROOT, 'src/watchlistChart.ts')).href);
} catch (e) {
  const unsupported = e && (e.code === 'ERR_UNKNOWN_FILE_EXTENSION' || /Unknown file extension/.test(String(e.message)));
  if (unsupported) console.log(`  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 파트①-b를 건너뜁니다 (${e.code}).`);
  else { fail++; console.log(`  ✗ 파트①-b 모듈을 불러오지 못했습니다 — ${e && (e.code || e.message)}`); }
}

if (C) {
  const { periodCutoff, watchPeriodWindow, windowRate, buildChartRows, closeOnOrBefore, rangeRate, chartDateLabel,
    normalizeChartComps, normalizeChartView, chartPeriodFromWatch, stockChartUrl, stockChartWindowName, stockDetailUrl,
    pickNaverDividend, pickNaverAnnualDividend, pickYahooDividend, CHART_PERIODS, MAX_CHART_COMPS } = C;

  // ── 하위호환의 축: 팝업이 공용 함수로 옮겨 가기 **이전** 본문(커밋 bb637fe 시점) ──
  // ⚠️ 이 두 함수는 src를 고칠 때 **따라 고치지 말 것** — 따라 고치면 '팝업 등락율이 한 글자도 안 바뀌었다'는
  //    단언이 통째로 죽는다(verify:flow #103과 같은 규약).
  const legacyCutoff = (period, today) => {
    const [y, m, dd] = today.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1, dd));
    if (period === '1주') d.setUTCDate(d.getUTCDate() - 7);
    else if (period === '1개월') d.setUTCMonth(d.getUTCMonth() - 1);
    else if (period === '3개월') d.setUTCMonth(d.getUTCMonth() - 3);
    else if (period === '1년') d.setUTCFullYear(d.getUTCFullYear() - 1);
    else return '';
    return d.toISOString().split('T')[0];
  };
  const legacyView = (dailyIn, period, customStart, customEnd, q, today, cut) => {
    const daily = dailyIn || [];
    let win;
    let liveTail = false;
    if (period === '직접') {
      win = customStart ? daily.filter(([dt]) => dt >= customStart && (!customEnd || dt <= customEnd)) : [];
      const livePx = q ? Number(q.price) : 0;
      if (!customEnd && win.length && livePx > 0) {
        const lastD = win[win.length - 1][0];
        win = lastD >= today ? [...win.slice(0, -1), [lastD, livePx]] : [...win, [today, livePx]];
        liveTail = true;
      }
    } else {
      win = cut ? daily.filter(([dt]) => dt >= cut) : daily;
    }
    const first = win[0];
    const last = win[win.length - 1];
    const ok = win.length >= 2 && first[1] > 0;
    return { points: win.map(([, c]) => c), rate: ok ? (last[1] / first[1] - 1) * 100 : null, liveTail, base: ok ? first : null };
  };
  const newView = (daily, period, customStart, customEnd, q, today, cut) => {
    const { win, liveTail } = watchPeriodWindow(daily, { period, cutoff: cut, customStart, customEnd, livePrice: q ? Number(q.price) : 0, today });
    const { rate, first } = windowRate(win);
    return { points: win.map(([, c]) => c), rate, liveTail, base: rate != null ? first : null };
  };

  // ── periodCutoff ──
  {
    const days = ['2026-01-31', '2026-03-31', '2026-02-28', '2024-02-29', '2026-10-16', '2025-12-31'];
    let diff = 0;
    for (const t of days) for (const p of ['1일', '1주', '1개월', '3개월', '1년', '직접', 'x']) {
      if (periodCutoff(p, t) !== legacyCutoff(p, t)) diff++;
    }
    eq('#80 periodCutoff = 옛 팝업 cutoffFor(공유 기간 4종·월 넘침 규칙 포함) 차이 0건', diff, 0);
  }
  eq('#80b 월 넘침 규칙 보존(3/31 − 1개월 = 3/3)', periodCutoff('1개월', '2026-03-31'), '2026-03-03');
  eq('#80c 차트 창 전용 기간(6개월·3년·5년)', [periodCutoff('6개월', '2026-10-16'), periodCutoff('3년', '2026-10-16'), periodCutoff('5년', '2026-10-16')].join(','),
    '2026-04-16,2023-10-16,2021-10-16');
  eq('#80d 잘못된 today·모르는 기간은 빈 문자열(던지지 않는다)', [periodCutoff('1주', 'bad'), periodCutoff('1주', null), periodCutoff('1일', '2026-10-16')].join('|'), '||');

  // ── watchPeriodWindow / windowRate — 옛 팝업 본문과 결과가 같아야 한다(무작위 대조) ──
  {
    let seed = 7;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const day = (n) => new Date(Date.UTC(2025, 0, 1) + n * 86400000).toISOString().slice(0, 10);
    let diff = 0, cases = 0, tails = 0, nulls = 0;
    for (let k = 0; k < 400; k++) {
      const n = Math.floor(rnd() * 12);
      const start0 = Math.floor(rnd() * 30);
      const daily = [];
      for (let i = 0; i < n; i++) daily.push([day(start0 + i * (1 + Math.floor(rnd() * 3))), Math.round((50 + rnd() * 100) * 100) / 100]);
      const period = ['1주', '1개월', '직접', '직접', '1년'][Math.floor(rnd() * 5)];
      const today = day(start0 + Math.floor(rnd() * 40));
      const cut = period === '직접' ? '' : (rnd() < 0.2 ? '' : day(Math.floor(rnd() * 40)));
      const cs = rnd() < 0.15 ? '' : day(Math.floor(rnd() * 35));
      const ce = rnd() < 0.5 ? '' : day(Math.floor(rnd() * 45));
      const csx = ce && cs && ce < cs ? '' : ce;   // 팝업은 normalizeWatchView를 거친 값만 받는다
      const q = rnd() < 0.3 ? null : { price: rnd() < 0.15 ? 0 : Math.round((50 + rnd() * 100) * 100) / 100 };
      const dIn = rnd() < 0.05 ? undefined : daily;
      const a = legacyView(dIn, period, cs, csx, q, today, cut);
      const b = newView(dIn, period, cs, csx, q, today, cut);
      cases++;
      if (a.liveTail) tails++;
      if (a.rate == null) nulls++;
      if (JSON.stringify(a) !== JSON.stringify(b)) diff++;
    }
    eq(`#81 팝업 등락율·미니차트·기준가가 옛 본문과 같다(${cases}건 · 현재가 꼬리 ${tails} · null ${nulls})`, diff, 0);
    ok('#81b 무작위 표본이 현재가 꼬리·null 분기를 실제로 밟았다(죽은 대조 방지)', tails > 10 && nulls > 10);
  }
  {
    const d = [['2026-10-12', 100], ['2026-10-13', 102], ['2026-10-14', 101]];
    const custom = (o) => watchPeriodWindow(d, { period: '직접', ...o });
    eq('#82 직접 선택 + 시작일 없음 → 빈 구간(null 계약)', custom({ customStart: '', livePrice: 105, today: '2026-10-16' }).win.length, 0);
    eq('#82b 종료일 비움 + 오늘 일봉 없음 → 현재가를 덧붙인다',
      JSON.stringify(custom({ customStart: '2026-10-13', livePrice: 105, today: '2026-10-16' })),
      JSON.stringify({ win: [['2026-10-13', 102], ['2026-10-14', 101], ['2026-10-16', 105]], liveTail: true }));
    eq('#82c 오늘 일봉이 있으면 그 값을 현재가로 대체',
      JSON.stringify(custom({ customStart: '2026-10-12', livePrice: 99, today: '2026-10-14' }).win[2]), JSON.stringify(['2026-10-14', 99]));
    ok('#82d 종료일이 있거나 현재가가 없으면 꼬리 없음',
      custom({ customStart: '2026-10-12', customEnd: '2026-10-13', livePrice: 105, today: '2026-10-16' }).liveTail === false
      && custom({ customStart: '2026-10-12', livePrice: 0, today: '2026-10-16' }).liveTail === false);
    eq('#83 windowRate — 2점 미만은 null(0.00% 단언 금지)', windowRate([['2026-10-12', 100]]).rate, null);
    eq('#83b windowRate — 마지막 ÷ 첫 종가 − 1', Math.round(windowRate(d).rate * 1e6) / 1e6, 1);
    S('#83c 손상 입력에도 던지지 않는다', () => [watchPeriodWindow(null, null), windowRate('x'), watchPeriodWindow([[1, 2], ['a']], { period: '1주', cutoff: '' })],
      (v) => v[0].win.length === 0 && v[1].rate === null && v[2].win.length === 0);
  }

  // ── 비교 차트 행 ──
  {
    const a = [['2026-10-01', 100], ['2026-10-02', 110], ['2026-10-05', 120]];
    const b = [['2026-10-02', 50], ['2026-10-03', 40], ['2026-10-05', 55]];
    const rows = S('(rows)', () => buildChartRows([{ key: 's0', win: a }, { key: 's1', win: b }])) || [];
    eq('#84 날짜 합집합 · 오름차순', rows.map((r) => r.date).join(','), '2026-10-01,2026-10-02,2026-10-03,2026-10-05');
    ok('#84b 각 종목은 **자기 구간 첫 종가**로 0% (늦게 시작한 종목도 0%에서 출발)', rows[0].s0 === 0 && rows[1].s1 === 0);
    ok('#84c 그 날 종가가 없으면 null(0으로 단언 금지) · 종가 키도 함께', rows[0].s1 === null && rows[2].s0 === null && rows[2]['px:s1'] === 40);
    // ⚠️ 차트 끝점 = 화면의 '기간 수익률'(windowRate) — 갈리면 선 끝과 칩 숫자가 다르게 보인다.
    ok('#84d 마지막 행 값 = windowRate(win).rate', Math.abs(rows[3].s0 - windowRate(a).rate) < 1e-9 && Math.abs(rows[3].s1 - windowRate(b).rate) < 1e-9);
    S('#84e 손상 입력에도 던지지 않는다', () => buildChartRows([null, { key: 's0', win: null }, { key: 1 }]), (v) => Array.isArray(v) && v.length === 0);
    eq('#85 closeOnOrBefore — 휴장일이면 직전 거래일 종가', JSON.stringify(closeOnOrBefore(b, '2026-10-04')), JSON.stringify(['2026-10-03', 40]));
    eq('#85b closeOnOrBefore — 첫 종가보다 앞이면 null', closeOnOrBefore(b, '2026-10-01'), null);
    ok('#85c rangeRate — 순서를 바꿔 골라도 같은 값', rangeRate(a, '2026-10-05', '2026-10-02').rate === rangeRate(a, '2026-10-02', '2026-10-05').rate
      && Math.abs(rangeRate(a, '2026-10-02', '2026-10-05').rate - (120 / 110 - 1) * 100) < 1e-9);
    eq('#86 날짜 라벨 = YY/MM/DD (요일) — 요일은 UTC로(사진2: 26/10/16 (금))', chartDateLabel('2026-10-16'), '26/10/16 (금)');
  }

  // ── 차트 창 주소·이름·기간 ──
  eq('#87 팝업 기간 → 차트 기간(1일은 장중이라 1개월)', ['1일', '1주', '1개월', '3개월', '1년', '직접', 'x'].map(chartPeriodFromWatch).join(','),
    '1개월,1주,1개월,3개월,1년,직접,1년');
  ok('#87b 차트 기간 목록에 팝업 기간(1일 제외)이 전부 있다', ['1주', '1개월', '3개월', '1년', '직접'].every((p) => CHART_PERIODS.includes(p)));
  eq('#88 비교 종목 정리 — 중복(대소문자 무시)·기준 종목·잘못된 값 제외',
    normalizeChartComps(['aapl', 'AAPL', ' 441640 ', '005930', 'bad code', '', null], '005930').join(','), 'aapl,441640');
  eq('#88b 비교 종목 상한', normalizeChartComps(Array.from({ length: 12 }, (_, i) => `C${i}`), 'X').length, MAX_CHART_COMPS);
  eq('#88c 문자열 입력(A,B)', normalizeChartComps('A,B,a', '').join(','), 'A,B');
  eq('#89 차트 보기 상태 — 직접인데 시작일 없으면 기본 기간 · 종료일 < 시작일이면 비움',
    JSON.stringify([normalizeChartView({ period: '직접' }), normalizeChartView({ period: '직접', customStart: '2026-05-01', customEnd: '2026-04-01' })]),
    JSON.stringify([{ period: '1년', customStart: '', customEnd: '' }, { period: '직접', customStart: '2026-05-01', customEnd: '' }]));
  {
    const u = new URL('http://x' + stockChartUrl({ code: '441640', market: 'kr', name: ' KODEX 미국배당 ', period: '3개월', customStart: '2026-01-01', comps: ['AAPL', '441640'] }));
    ok('#90 주소 — 창 부팅 플래그·코드·시장·기간·이름·비교 종목(기준 종목 제외)',
      u.searchParams.get('stockChartWindow') === '1' && u.searchParams.get('code') === '441640' && u.searchParams.get('market') === 'kr'
      && u.searchParams.get('period') === '3개월' && u.searchParams.get('name') === 'KODEX 미국배당' && u.searchParams.get('comp') === 'AAPL');
    ok('#90b 프리셋 기간이면 from/to를 싣지 않는다', !u.searchParams.has('from') && !u.searchParams.has('to'));
    const c = new URL('http://x' + stockChartUrl({ code: 'MA:ABC12', market: 'zz', period: '직접', customStart: '2026-01-02' }));
    ok('#90c 직접 선택이면 from(필수)·to(있을 때만) · 모르는 시장은 생략',
      c.searchParams.get('from') === '2026-01-02' && !c.searchParams.has('to') && !c.searchParams.has('market'));
  }
  ok('#91 창 이름 — 종목마다 하나(대소문자 무시)·창 이름에 못 쓰는 문자 치환',
    stockChartWindowName('aapl') === stockChartWindowName('AAPL') && stockChartWindowName('441640') !== stockChartWindowName('AAPL')
    && /^ass-stockchart-[A-Z0-9_]+$/.test(stockChartWindowName('https://www.funetf.co.kr/x')));
  eq('#92 상세페이지 URL(옛 팝업 detailUrl과 같은 규칙)',
    [stockDetailUrl('kr', '0043y0'), stockDetailUrl('us', 'jepi'), stockDetailUrl('fund', 'MA:ABC12'), stockDetailUrl('fund', 'K55105BU1234')].join(' '),
    'https://m.stock.naver.com/domestic/stock/0043Y0/total https://finance.yahoo.com/quote/JEPI '
    + 'https://investments.miraeasset.com/magi/fund/view.do?fundGb=2&fundCd=ABC12 https://www.funetf.co.kr/product/fund/view/K55105BU1234');

  // ── 최근 분배금 — 실측 응답 형태(네이버 2026-10-16 / 야후) ──
  {
    // 네이버 ETF 분배 이력(441640 실측 — 정렬이 뒤섞여도 가장 최근 배당락을 고른다)
    const nav = { totalCount: 49, result: [
      { dividendAmount: 96, exDividendAt: '2026.09.14', dividendYield: 0.79 },
      { dividendAmount: 94, exDividendAt: '2026.10.14', dividendYield: 0.77 },
      { dividendAmount: 102, exDividendAt: '2026.08.13', dividendYield: 0.83 },
      { dividendAmount: 103, exDividendAt: '2026.07.14', dividendYield: 0.79 },
    ] };
    const r = S('(naver)', () => pickNaverDividend(nav)) || {};
    ok('#93 네이버 — 가장 최근 1회(94 · 0.77% · 2026-10-14), 최근 3회 내림차순',
      r.status === 'ok' && r.kind === 'last' && r.amount === 94 && r.rate === 0.77 && r.exDate === '2026-10-14'
      && (r.recent || []).map((x) => x.exDate).join(',') === '2026-10-14,2026-09-14,2026-08-13');
    // ⚠️ '기록 없음'과 '조회 실패'를 구분한다 — 사용자가 할 일이 다르다(실패는 다시 조회).
    eq('#93b 빈 결과 = 기록 없음(none)', pickNaverDividend({ totalCount: 0, result: [] })?.status, 'none');
    ok('#93c 모양이 틀리면 null(조회 실패로 보고 다음 경로)', pickNaverDividend('<html>') === null && pickNaverDividend({ result: 'x' }) === null && pickNaverDividend(null) === null);
    eq('#93d 항목이 있는데 전부 손상이면 null(기록 없음으로 단언하지 않는다)', pickNaverDividend({ result: [{ dividendAmount: 0, exDividendAt: 'x' }] }), null);
    // 일반 주식(005930 실측 요약) — 회차 이력이 없어 연간 값을 쓴다
    const integ = { totalInfos: [{ code: 'per', value: '9.71배' }, { code: 'dividendYieldRatio', value: '0.77%' }, { code: 'dividend', value: '1,668원' }] };
    const a = pickNaverAnnualDividend(integ) || {};
    ok('#94 네이버 요약 — 연간 주당배당금 1,668 · 배당수익률 0.77% (kind annual)', a.status === 'ok' && a.kind === 'annual' && a.amount === 1668 && a.rate === 0.77);
    eq('#94b 배당 칸이 비거나 "-"면 none', [pickNaverAnnualDividend({ totalInfos: [] })?.status, pickNaverAnnualDividend({ totalInfos: [{ code: 'dividend', value: '-' }] })?.status].join(','), 'none,none');
    eq('#94c 모양이 틀리면 null', pickNaverAnnualDividend({ foo: 1 }), null);
    // 야후 — 분배율 = 분배금 ÷ 배당락 직전 거래일 종가(같은 응답의 일봉)
    const T = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), 13, 30) / 1000;
    const y = { chart: { result: [{
      meta: { currency: 'USD' },
      timestamp: [T('2026-09-29'), T('2026-09-30'), T('2026-10-01'), T('2026-10-02')],
      indicators: { quote: [{ close: [57.1, 56.8, 57.0, null] }] },
      events: { dividends: { a: { amount: 0.371, date: T('2026-09-01') }, b: { amount: 0.341, date: T('2026-10-01') } } },
    }] } };
    const u = pickYahooDividend(y) || {};
    ok('#95 야후 — 가장 최근 분배(0.341 · 2026-10-01) · 분배율 = 0.341 ÷ 직전 거래일 종가 56.8',
      u.status === 'ok' && u.amount === 0.341 && u.exDate === '2026-10-01' && u.rateBasis === 'close'
      && Math.abs(u.rate - (0.341 / 56.8) * 100) < 1e-9);
    ok('#95b 직전 종가가 응답 구간 밖이면 분배율 null(지어내지 않는다)', u.recent?.[1]?.exDate === '2026-09-01' && u.recent[1].rate === null);
    eq('#95c 분배 이벤트가 없으면 none', pickYahooDividend({ chart: { result: [{ timestamp: [], indicators: { quote: [{ close: [] }] } }] } })?.status, 'none');
    eq('#95d 모양이 틀리면 null', pickYahooDividend({ chart: { result: [] } }), null);
  }

  // ── 구간 선택 상태 전이(드래그 · 더블클릭 시작점 고정 → 끝점 클릭) ──
  {
    const { chartSelStep: ST, EMPTY_CHART_SEL: E0 } = C;
    const run = (evs, s0 = E0) => evs.reduce((s, e) => ST(s, e), s0);
    const js = (s) => JSON.stringify(s && { l: s.left, r: s.right, a: s.anchor, d: s.dragging });
    const A = '2026-09-29', B = '2026-10-06', D = '2026-10-14';
    eq('#96 드래그 = 시작~끝 확정', js(run([{ type: 'down', label: A }, { type: 'move', label: B, buttons: 1 }, { type: 'up' }])),
      js({ left: A, right: B, anchor: '', dragging: false }));
    eq('#96b 움직이지 않은 단순 클릭 = 해제', js(run([{ type: 'down', label: A }, { type: 'up' }])), js(E0));
    // 더블클릭의 실제 이벤트 순서: down(1) → up(1) → down(2) → up(2) → dblclick
    const anchored = run([{ type: 'down', label: A }, { type: 'up' }, { type: 'down', label: A, second: true }, { type: 'up', second: true }, { type: 'dbl', label: A }]);
    eq('#96c 더블클릭 = 시작점 고정(끝점 대기)', js(anchored), js({ left: A, right: '', anchor: A, dragging: false }));
    // ⚠️ 시작점 대기 중의 미리보기는 버튼 없이 따라온다 — 자가치유(buttons === 0)가 드래그 아닐 때 발동하면 이 기능이 죽는다.
    eq('#96d 시작점 고정 후 버튼 없이 움직이면 끝점이 따라온다(미리보기 — 확정 아님)',
      js(ST(anchored, { type: 'move', label: B, buttons: 0 })), js({ left: A, right: B, anchor: A, dragging: false }));
    eq('#96e 끝점 클릭 = 확정(시작점 해제)', js(run([{ type: 'move', label: B, buttons: 0 }, { type: 'down', label: D }, { type: 'up' }], anchored)),
      js({ left: A, right: D, anchor: '', dragging: false }));
    eq('#96f 시작점 위를 누르면 시작점을 유지하고 계속 대기', js(run([{ type: 'down', label: A }, { type: 'up' }], anchored)),
      js({ left: A, right: '', anchor: A, dragging: false }));
    eq('#96g 시작점은 끝점 클릭으로 덮어쓰지 않는다(드래그로 끝점을 골라도 시작점 그대로)',
      js(run([{ type: 'down', label: B }, { type: 'move', label: D, buttons: 1 }, { type: 'up' }], anchored)), js({ left: A, right: D, anchor: '', dragging: false }));
    eq('#96h 드래그 중 버튼을 놓친 채 돌아오면(buttons 0) 그 자리에서 확정',
      js(run([{ type: 'down', label: A }, { type: 'move', label: B, buttons: 1 }, { type: 'move', label: D, buttons: 0 }])),
      js({ left: A, right: B, anchor: '', dragging: false }));
    eq('#96i 플롯 밖 클릭 = 선택·시작점 해제', js(ST(anchored, { type: 'down', label: '' })), js(E0));
    ok('#96j 더블클릭의 두 번째 클릭은 down·up 모두 무시(같은 참조)',
      ST(anchored, { type: 'down', label: D, second: true }) === anchored && ST(anchored, { type: 'up', second: true }) === anchored);
    const done = run([{ type: 'down', label: A }, { type: 'move', label: B, buttons: 1 }, { type: 'up' }]);
    ok('#96k 바뀐 게 없으면 같은 참조(이동마다 렌더 방지)',
      ST(done, { type: 'move', label: D, buttons: 0 }) === done && ST(done, { type: 'up' }) === done
      && ST(E0, { type: 'clear' }) === E0 && ST(anchored, { type: 'dbl', label: '' }) === anchored
      && ((m) => ST(m, { type: 'move', label: B }) === m)(ST(anchored, { type: 'move', label: B })));
    eq('#96l Esc(clear) = 해제', js(ST(anchored, { type: 'clear' })), js(E0));
    S('#96m 손상 입력에도 던지지 않는다', () => [ST(null, null), ST(undefined, { type: 'down', label: 3 }), ST('x', { type: 'move' })],
      (v) => v.every((s) => s && typeof s.left === 'string'));
  }

  // ── 보유 종목 매입가 가로선(사용자 요청 2026-10-30) ──
  // ⚠️ 매입가는 포트폴리오 테이블 '구매단가' 칸과 같은 식이어야 한다 — 표와 선이 갈리면 사용자가 어느 쪽도 믿지 못한다.
  {
    const { buildHoldings, holdingsFor, pickHoldings, normalizeHoldings, holdingAvg, holdingPct, holdingLayout, holdingKey } = C;
    const PF = [
      { id: 'a', name: '일반', accountType: 'portfolio', portfolio: [
        { type: 'stock', code: '005930', quantity: 3, investAmount: 200000 },
        { type: 'stock', code: '005930', quantity: '2', investAmount: '150,000' },        // 같은 계좌 같은 종목 = 합산
        { type: 'stock', code: '069500', quantity: 10, investAmount: 0, purchasePrice: 35000 }, // 투자금액 없는 옛 행
        { type: 'stock', code: '000660', quantity: 0, investAmount: 100000 },            // 수량 0 = 보유 아님
        { type: 'stock', code: '035720', quantity: 5, investAmount: 0 },                  // 원가 0 = 매입가 없음
        { type: 'deposit', code: '', depositAmount: 1000 },
        null, 'x',
      ] },
      { id: 'b', name: 'ISA', accountType: 'isa', portfolio: [{ type: 'stock', code: '005930', quantity: 1, investAmount: 60000 }] },
      { id: 'c', name: '해외', accountType: 'overseas', portfolio: [
        { type: 'stock', code: 'goog', quantity: 4, investAmountUsd: 1310.6664, purchasePrice: 999 },  // 입력값 우선
        { type: 'stock', code: 'SCHD', quantity: 10, investAmountUsd: '', purchasePrice: 27.5 },     // 입력 없는 옛 행
      ] },
      { id: 'd', name: '퇴직', accountType: 'dc-irp', portfolio: [{ type: 'fund', code: 'MA:ab123', quantity: 1000, investAmount: 1234560 }] },
      { id: 'e', name: '삭제됨', accountType: 'portfolio', deletedAt: '2026-10-01', portfolio: [{ type: 'stock', code: '005930', quantity: 1, investAmount: 1 }] },
      { id: 'f', name: '테스트', accountType: 'portfolio', isTest: true, portfolio: [{ type: 'stock', code: '005930', quantity: 1, investAmount: 1 }] },
      { id: 'g', name: '금', accountType: 'gold', portfolio: [{ type: 'stock', code: 'M04020000', quantity: 1, purchasePrice: 150000 }] },
      { id: 'h', name: '코인', accountType: 'crypto', portfolio: [{ type: 'stock', code: 'BTC', quantity: 1, purchasePrice: 1 }] },
      { id: 'i', name: '직접', accountType: 'simple', evalAmount: 100 },
    ];
    const H = buildHoldings(PF);
    const sam = H['005930'] || [];
    eq('#97a 국내: 같은 계좌의 같은 종목 행은 합산(총 투자금액 ÷ 총 수량)', sam[0] && sam[0].avg, 70000);
    eq('#97a2 계좌가 다르면 계좌마다 한 줄(탭 순서) — 삭제·TEST 계좌는 빠진다', JSON.stringify(sam.map((h) => [h.acct, h.avg, h.qty, h.cur])),
      JSON.stringify([['일반', 70000, 5, 'KRW'], ['ISA', 60000, 1, 'KRW']]));
    eq('#97b 투자금액이 빈 옛 국내 행은 저장된 purchasePrice', H['069500'] && H['069500'][0].avg, 35000);
    ok('#97c 수량 0 · 원가 0 · 예수금 · 손상 행은 매입가 없음', !H['000660'] && !H['035720'] && !H[''] && Object.keys(H).every((k) => k));
    eq('#97d 해외: 투자금액(USD) 입력 ÷ 수량(purchasePrice 미러보다 우선) · 키는 대문자', H.GOOG && H.GOOG[0].avg, 1310.6664 / 4);
    eq('#97d2 해외 입력 없는 옛 행 = purchasePrice · 통화 USD', JSON.stringify(H.SCHD && H.SCHD.map((h) => [h.avg, h.cur])), JSON.stringify([[27.5, 'USD']]));
    eq('#97e 펀드 = 투자금액 ÷ 좌수 · MA: 접두어를 뗀 키', H.AB123 && H.AB123[0].avg, 1234.56);
    ok('#97f 금현물·CRYPTO·직접입력 계좌는 긋지 않는다(시세 단위가 다르다)', !H.M04020000 && !H.BTC);
    // ⚠️ 표의 국내 구매단가 칸 = Math.round(투자금액 ÷ 수량) — 선 높이는 반올림 전, 표기는 같은 반올림.
    eq('#97g 표의 구매단가 식과 같은 값(국내 1,000,000원 ÷ 3주)', Math.round(buildHoldings([{ name: 'x', portfolio: [{ type: 'stock', code: 'A', quantity: 3, investAmount: 1000000 }] }]).A[0].avg),
      Math.round(1000000 / 3));
    eq('#97h holdingKey — 공백·대소문자·MA: 무시, 비문자열은 빈 키', [holdingKey(' ma:Ab1 '), holdingKey('brk.b'), holdingKey(5), holdingKey(null)].join('|'), 'AB1|BRK.B||');
    eq('#97i holdingsFor — 통화가 시장과 맞는 것만(원화 매입가를 달러 차트에 긋지 않는다)',
      [holdingsFor(H, '005930', 'kr').length, holdingsFor(H, '005930', 'us').length, holdingsFor(H, 'goog', 'us').length, holdingsFor(H, 'GOOG', 'kr').length,
        holdingsFor(H, 'ab123', 'fund').length, holdingsFor(H, 'MA:AB123', 'fund').length, holdingsFor(null, 'x', 'kr').length].join(','), '2,0,1,0,1,1,0');
    eq('#97j pickHoldings — 물어본 종목 몫만(계좌 전체를 보내지 않는다)', JSON.stringify(Object.keys(pickHoldings(H, ['goog', '005930', 'ZZZ', 7]))), JSON.stringify(['GOOG', '005930']));
    ok('#97j2 pickHoldings 손상 입력 → 빈 객체', JSON.stringify(pickHoldings(null, ['A'])) === '{}' && JSON.stringify(pickHoldings(H, 'A')) === '{}');
    // ⚠️ null('모른다')과 {}('보유 없음')을 구분해야 받는 창이 로드 전 메시지로 선을 지우지 않는다.
    ok('#97k normalizeHoldings — null·배열·원시값은 null(모름), {}는 {}(보유 없음)',
      normalizeHoldings(null) === null && normalizeHoldings([]) === null && normalizeHoldings('x') === null && JSON.stringify(normalizeHoldings({})) === '{}');
    eq('#97k2 normalizeHoldings — 모양이 틀린 항목은 버리고 계좌 이름은 자른다',
      JSON.stringify(normalizeHoldings({ a: [{ acct: 'x'.repeat(60), avg: 10, qty: 2, cur: 'KRW' }, { avg: -1, qty: 1, cur: 'KRW' }, { avg: 1, qty: 1, cur: 'EUR' }, { avg: NaN, qty: 1, cur: 'USD' }, 3], b: 'no', c: [] })),
      JSON.stringify({ A: [{ acct: 'x'.repeat(40), avg: 10, qty: 2, cur: 'KRW' }] }));
    ok('#97k3 normalizeHoldings(buildHoldings) 왕복은 그대로', JSON.stringify(normalizeHoldings(JSON.parse(JSON.stringify(H)))) === JSON.stringify(H));
    eq('#97l holdingAvg — 여러 계좌 합산(70,000×5 + 60,000×1) ÷ 6', JSON.stringify(holdingAvg(sam)), JSON.stringify({ avg: 410000 / 6, qty: 6, n: 2 }));
    ok('#97l2 holdingAvg 손상·빈 입력 → null', holdingAvg([]) === null && holdingAvg(null) === null && holdingAvg([{ avg: 0, qty: 1 }]) === null);
    eq('#97m holdingPct — 구간 첫 종가 0% 눈금(매입 90 / 기준 100 = -10%)', holdingPct(90, 100), (90 / 100 - 1) * 100);
    ok('#97m2 holdingPct — 기준가 없음·0·문자열 → null', holdingPct(90, 0) === null && holdingPct(0, 100) === null && holdingPct('90', 100) === null);
    // holdingLayout: 시세 100~110(span 10). minShare 0.25 → 눈금을 40까지만 넓힐 수 있다.
    const L1 = holdingLayout(100, 110, [105, 95, 140, 60], 0.25);
    eq('#97n 범위 안 · 가까운 바깥은 눈금 안(넓힘), 먼 바깥은 위·아래 가장자리', JSON.stringify(L1.pins), JSON.stringify(['', '', 'top', 'bottom']));
    eq('#97n2 넓힌 눈금 = 받아들인 매입가까지', `${L1.lo}~${L1.hi}`, '95~110');
    // 가까운 것부터 받아들인다 — 먼 것(입력 순서 앞)이 가까운 것까지 밀어내지 않게.
    eq('#97n3 가까운 매입가부터 받아들인다(입력 순서 무관)', JSON.stringify(holdingLayout(100, 110, [145, 128], 0.25).pins), JSON.stringify(['top', '']));
    eq('#97n4 시세가 한 값뿐이면 넓힌다(눌릴 모양이 없다)', JSON.stringify(holdingLayout(100, 100, [300], 0.25)), JSON.stringify({ pins: [''], lo: 100, hi: 300 }));
    eq('#97n5 미니차트 기준(40%) — 같은 거리라도 더 일찍 가장자리', JSON.stringify([holdingLayout(100, 110, [127], 0.4).pins[0], holdingLayout(100, 110, [127], 0.25).pins[0]]), JSON.stringify(['top', '']));
    // ── 계좌 수익률 차트의 비교 종목 매입가(사용자 요청 2026-11-13 — 관심종목 차트 창처럼) ──
    // ⚠️ 높이의 기준은 App finalChartData의 compBases(조회기간 첫 양수 종가)와 같아야 한다 — 갈리면 점선이 선과 어긋난다.
    {
      const { compAvgLines } = C;
      const HA = buildHoldings([{ name: 'AI', accountType: 'portfolio', portfolio: [
        { type: 'stock', code: '0177X0', quantity: 399, investAmount: 8418 * 399 },
        { type: 'stock', code: '005930', quantity: 1, investAmount: 50 },
        { type: 'fund', code: 'MA:ab123', quantity: 1000, investAmount: 1234560 },
      ] }]);
      const comps = [
        { id: 1, code: '0177x0', active: true },
        { id: 2, code: '005930', active: false },   // 꺼진 칩 — 번호(comp2)는 먹지만 선 없음
        { id: 3, code: 'ZZZ', active: true },       // 보유 아님
        { id: 4, code: '005930', active: true },    // comp4 — 기준 100 · 매입 50 = -50%(시세 범위에서 멀다)
      ];
      const rows = [
        { comp1Point: null, comp4Point: 100, principalReturnRate: 0, comp4Rate: 0, big: -60 },
        { comp1Point: 0, comp4Point: 90, principalReturnRate: -5, comp4Rate: -10, big: -60 },
        { comp1Point: 8500, comp4Point: 95, principalReturnRate: -3, comp1Rate: 0, comp4Rate: -5, big: -60 },
        { comp1Point: 7580, comp4Point: null, principalReturnRate: -2, comp1Rate: (7580 / 8500 - 1) * 100, comp4Rate: null, big: -60 },
      ];
      const keys = ['principalReturnRate', 'comp1Rate', 'comp4Rate'];
      const L = compAvgLines(rows, comps, HA, 'kr', keys);
      eq('#97p 켜진·보유한 비교 종목만 · 번호는 배열 순서(꺼진 칩도 번호를 먹는다) · 코드 대소문자 무시',
        JSON.stringify(L.map((l) => l.idx)), JSON.stringify([0, 3]));
      eq('#97p2 높이 = 조회기간 첫 양수 종가(빈 날·0 건너뜀) 0% 눈금 · 표의 구매단가(투자금액 ÷ 수량)',
        JSON.stringify(L[0] && [L[0].avg, L[0].qty, L[0].mk, +L[0].v.toFixed(6)]), JSON.stringify([8418, 399, 'kr', +((8418 / 8500 - 1) * 100).toFixed(6)]));
      eq('#97p3 꼬리표 % = 차트 마지막 양수 종가 대비(7,580 ÷ 8,418 − 1)', L[0] && +L[0].ret.toFixed(6), +((7580 / 8418 - 1) * 100).toFixed(6));
      eq('#97p4 시세 범위 안은 눈금 안 · 선들이 40% 미만으로 눌릴 만큼 먼 매입가는 가장자리', JSON.stringify(L.map((l) => l.pin)), JSON.stringify(['', 'bottom']));
      // ⚠️ 눈금 판정은 '지금 보이는 선'만 — 숨긴 선(big)이 범위를 넓혀 준다고 착각하면 먼 매입가가 선들을 납작하게 만든다.
      eq('#97p5 보이는 선(levelKeys)만 눈금 판정에 — 넣으면 넓혀진 범위 안이라 눈금 안',
        JSON.stringify(compAvgLines(rows, comps, HA, 'kr', [...keys, 'big']).map((l) => l.pin)), JSON.stringify(['', '']));
      eq('#97p6 원화 보유분은 달러 차트(해외 계좌)에 긋지 않는다', compAvgLines(rows, comps, HA, 'us', keys).length, 0);
      const HU = buildHoldings([{ name: '해외', accountType: 'overseas', portfolio: [{ type: 'stock', code: 'goog', quantity: 2, investAmountUsd: 300 }] }]);
      const LU = compAvgLines([{ comp1Point: 100 }, { comp1Point: 120 }], [{ code: 'GOOG', active: true }], HU, 'us', []);
      eq('#97p7 해외 계좌 = 달러 매입가(투자금액 USD ÷ 수량) · 시장 us', JSON.stringify(LU.map((l) => [l.avg, l.mk, l.v, +l.ret.toFixed(6)])), JSON.stringify([[150, 'us', 50, -20]]));
      eq('#97p8 펀드(MA: 접두어) = 시장 fund', JSON.stringify(compAvgLines([{ comp1Point: 1200 }], [{ code: 'ma:AB123', active: true }], HA, 'kr', []).map((l) => [l.avg, l.mk])),
        JSON.stringify([[1234.56, 'fund']]));
      eq('#97p9 조회기간에 종가가 하나도 없으면(기준 없음) 긋지 않는다', compAvgLines([{ comp1Point: null }, {}], [comps[0]], HA, 'kr', keys).length, 0);
      const HM = buildHoldings([
        { name: 'A', accountType: 'portfolio', portfolio: [{ type: 'stock', code: '005930', quantity: 5, investAmount: 350000 }] },
        { name: 'B', accountType: 'isa', portfolio: [{ type: 'stock', code: '005930', quantity: 1, investAmount: 60000 }] },
      ]);
      eq('#97p10 여러 계좌 보유분을 넘기면 전 계좌 평균 매입가 한 줄(총 투자금액 ÷ 총 수량)',
        JSON.stringify(compAvgLines([{ comp1Point: 70000 }], [{ code: '005930', active: true }], HM, 'kr', []).map((l) => [l.avg, l.qty])), JSON.stringify([[410000 / 6, 6]]));
      S('#97p11 손상 입력에도 던지지 않고 빈 배열', () => [compAvgLines(null, null, null, 'kr', null), compAvgLines(rows, [null, 'x', { active: true }, { code: 5, active: true }], HA, 'kr', 'x'), compAvgLines('x', comps, HA, 'kr', keys)],
        (v) => v.every((a) => Array.isArray(a) && a.length === 0));
    }
    // ── 휴대폰 비교 차트 분석 숫자(시안 C — 사용자 확정 2026-12-20) ──
    {
      const { chartAnalysis, CHART_FIB_EXT } = C;
      const w = [['2026-01-01', 100], ['2026-01-02', 120], ['2026-01-03', 90], ['2026-01-04', 60], ['2026-01-05', 110], ['2026-01-06', 84]];
      const a = chartAnalysis(w, 3);
      ok('#AN1 최대 하락 = 그때까지 최고(120) → 그 뒤 최저(60) = −50% · 고점·저점 날짜', Math.abs(a.mdd + 50) < 1e-9 && a.peak[0] === '2026-01-02' && a.trough[0] === '2026-01-04');
      ok('#AN2 최근 저점 = 마지막 3거래일의 최저(60) · 저점 대비 = 84 ÷ 60 − 1', a.low[1] === 60 && Math.abs(a.fromLow - 40) < 1e-9);
      ok('#AN3 전고점까지 = 120 ÷ 84 − 1 · 신고가 아님', Math.abs(a.toHigh - (120 / 84 - 1) * 100) < 1e-9 && a.newHigh === false);
      ok('#AN4 목표 = 저점 + (최고 − 저점) × 1.272', Math.abs(a.target - (60 + 60 * CHART_FIB_EXT)) < 1e-9 && Math.abs(a.toTarget - (a.target / 84 - 1) * 100) < 1e-9);
      const up = chartAnalysis([['2026-01-01', 10], ['2026-01-02', 11], ['2026-01-03', 12]]);
      ok('#AN5 오르기만 한 구간 = 최대 하락 0 · 고점·저점 없음 · 신고가', up.mdd === 0 && up.peak === null && up.trough === null && up.newHigh === true);
      ok('#AN6 2점 미만·손상 입력은 null(던지지 않음)', chartAnalysis([['2026-01-01', 10]]) === null && chartAnalysis(null) === null && chartAnalysis('x') === null);
    }
    // ── 앞자리 0이 빠진 국내 코드 복원 후보(사용자 신고 2026-10-30: 0241D0 → 241D0 조회 실패) ──
    const { krCodeWithZeros } = C;
    eq('#98a krCodeWithZeros — 숫자가 든 1~5자 영숫자만 6자로(대문자)',
      ['241D0', '5930', '660', ' 241d0 ', '1'].map(krCodeWithZeros).join(','), '0241D0,005930,000660,0241D0,000001');
    eq('#98b 후보 없음 — 이미 6자 · 순수 알파벳(해외) · 7자 이상 · MA:/점 · 비문자열',
      ['0241D0', '005930', 'AAPL', 'QQQM', '1234567', 'MA:12345', 'BRK.B', '', null, 241].map(krCodeWithZeros).join('|'), '|||||||||');
    // ── 자동 '보유종목' 그룹(사용자 요청 2026-10-30 — 전체 계좌 종목 · 같은 종목은 계좌마다 따로) ──
    const { holdingWatchStocks } = C;
    eq('#99a buildHoldings — 관심종목 행으로 조회할 시장·원래 코드(대문자)를 함께 싣는다',
      JSON.stringify([H['005930'][0].mk, H['005930'][0].code, H.GOOG[0].mk, H.GOOG[0].code, H.AB123[0].mk, H.AB123[0].code]),
      JSON.stringify(['kr', '005930', 'us', 'GOOG', 'fund', 'MA:AB123']));
    eq('#99b ord = 계좌 탭 순서 → 행 순서(보유 아닌 행은 번호를 먹지 않는다)',
      [H['005930'].map((h) => h.ord).join(','), H['069500'][0].ord, H.GOOG[0].ord, H.SCHD[0].ord, H.AB123[0].ord].join('|'), '0,2|1|3|4|5');
    const PF2 = [
      { id: 'a', name: 'A', accountType: 'overseas', portfolio: [{ type: 'stock', code: 'qqqm', name: 'Invesco QQQM', quantity: 1, investAmountUsd: 100 }] },
      { id: 'b', name: 'B', accountType: 'portfolio', portfolio: [
        { type: 'stock', code: '498410', name: ' KODEX 금융고배당 ', quantity: 10, investAmount: 100000 },
        { type: 'stock', code: '005930', name: '삼성전자', quantity: 1, investAmount: 70000 },
      ] },
      { id: 'c', name: 'C', accountType: 'isa', portfolio: [
        { type: 'stock', code: '005930', quantity: 2, investAmount: 120000 },
        { type: 'stock', code: '498410', quantity: 5, investAmount: 60000 },
      ] },
    ];
    const H2 = buildHoldings(PF2);
    const R2 = holdingWatchStocks(H2);
    // ⚠️ 객체 키 순서는 정수 모양 코드('498410')가 맨 앞으로 섞인다 — 줄 순서는 ord로만 정한다.
    // 사용자 확정 2026-11-01: 관심종목은 시장과 내 자산을 한눈에 보는 곳 — 여러 계좌의 같은 종목도 **한 줄**(보유 계좌만 표시).
    eq('#99c 같은 종목은 한 줄 · 보유 계좌는 계좌 탭 순서 · 줄 순서 = 종목이 처음 나온 순서(계좌 탭 → 행)',
      R2.map((r) => `${r.code}[${r.accts.join(',')}]`).join(' '), 'QQQM[A] 498410[B,C] 005930[B,C]');
    ok('#99c2 (전제) 객체 키 순서는 실제로 섞인다 — ord 없이 키 순서를 쓰면 위 순서가 깨진다', Object.keys(H2)[0] === '498410');
    eq('#99d 줄의 시장·종목명 = 포트폴리오 행(이름은 처음 비어 있지 않은 것 · 공백 정리)',
      JSON.stringify(R2.map((r) => [r.market, r.name])), JSON.stringify([['us', 'Invesco QQQM'], ['kr', 'KODEX 금융고배당'], ['kr', '삼성전자']]));
    ok('#99d2 줄 id는 겹치지 않고, 모두 가상 줄(virtual)', new Set(R2.map((r) => r.id)).size === R2.length && R2.every((r) => r.virtual === true));
    ok('#99d3 줄의 보유 계좌 수 = 그 종목 차트에 긋는 매입가 점선 수(holdingsFor — 계좌마다 한 선)',
      R2.every((r) => holdingsFor(H2, r.code, r.market).map((h) => h.acct).join(',') === r.accts.join(',')));
    eq('#99e 창 사이 왕복(JSON → normalizeHoldings) 뒤에도 같은 줄·같은 순서',
      JSON.stringify(holdingWatchStocks(normalizeHoldings(JSON.parse(JSON.stringify(H2))))), JSON.stringify(R2));
    eq('#99f 옛 모양(ord·mk·code 없음) — 통화·키로 시장 추정(USD=해외 · 6자 숫자 포함=국내 · 그 외=펀드), 코드 = 키',
      holdingWatchStocks({ AAPL: [{ acct: 'x', avg: 1, qty: 1, cur: 'USD' }], AB123: [{ acct: 'x', avg: 1, qty: 1, cur: 'KRW' }], '0241D0': [{ acct: 'x', avg: 1, qty: 1, cur: 'KRW' }] })
        .map((r) => `${r.code}:${r.market}`).join(','), 'AAPL:us,AB123:fund,0241D0:kr');
    eq('#99g normalizeHoldings — 맞는 덧붙임(ord·mk·code·name)만 남기고 틀린 것은 버린다(줄 자체는 살린다)',
      JSON.stringify(normalizeHoldings({ a: [
        { acct: 'x', avg: 1, qty: 1, cur: 'KRW', ord: 3, mk: 'kr', code: ' a ', name: ' 삼성 ' },
        { acct: 'y', avg: 1, qty: 1, cur: 'KRW', ord: -1, mk: 'jp', code: 'B', name: 5 },
        { acct: 'z', avg: 1, qty: 1, cur: 'KRW', ord: 1.5, code: 'ma:a' },
      ] })),
      JSON.stringify({ A: [
        { acct: 'x', avg: 1, qty: 1, cur: 'KRW', ord: 3, mk: 'kr', code: 'a', name: '삼성' },
        { acct: 'y', avg: 1, qty: 1, cur: 'KRW' },
        { acct: 'z', avg: 1, qty: 1, cur: 'KRW', code: 'ma:a' },
      ] }));
    // 같은 코드라도 원화·달러 계좌면 시세 단위가 달라 줄을 나눈다(holdingsFor의 통화 맞춤과 같은 기준).
    eq('#99h 같은 키 · 통화가 다르면 줄을 나눈다(원화 계좌 둘은 한 줄)',
      holdingWatchStocks({ X: [
        { acct: 'a', avg: 1, qty: 1, cur: 'KRW', ord: 0, mk: 'kr' }, { acct: 'b', avg: 1, qty: 1, cur: 'USD', ord: 1, mk: 'us' },
        { acct: 'c', avg: 2, qty: 1, cur: 'KRW', ord: 2, mk: 'kr' },
      ] }).map((r) => `${r.market}[${r.accts.join(',')}]`).join(' '), 'kr[a,c] us[b]');
    eq('#99h2 이름이 같은 두 계좌는 칩에 한 번', JSON.stringify(holdingWatchStocks({ A: [{ acct: 'x', avg: 1, qty: 1, cur: 'KRW', ord: 0 }, { acct: 'x', avg: 2, qty: 3, cur: 'KRW', ord: 1 }] })[0].accts), '["x"]');
    S('#99i 손상 입력에도 던지지 않는다(빈 목록)',
      () => [holdingWatchStocks(null), holdingWatchStocks([]), holdingWatchStocks('x'), holdingWatchStocks({ a: 'no' }), holdingWatchStocks({ a: [null, { avg: -1, qty: 1, cur: 'KRW' }, { avg: 1, qty: 1, cur: 'EUR' }] })],
      (v) => v.every((x) => Array.isArray(x) && x.length === 0));
    // ── 종목 차트 창 비교 종목 찾기(사용자 요청 2026-11-01) — 보유 종목을 이름 일부·초성·코드 · 계좌 → 종목으로 ──
    const { holdingCatalog, normalizeHoldingCatalog, catalogAccounts, hangulMatch, searchHoldingCatalog } = C;
    const CAT = holdingCatalog(H2);
    eq('#99j holdingCatalog — 계좌 탭 → 행 순서 · 계좌마다 한 줄(같은 종목도 계좌가 다르면 따로)',
      CAT.map((r) => `${r.acct}:${r.code}:${r.mk}`).join(','), 'A:QQQM:us,B:498410:kr,B:005930:kr,C:005930:kr,C:498410:kr');
    // ⚠️ 카탈로그는 계좌 전체를 차트 창에 보낸다 — 매입가·수량이 섞이면 '물어본 종목 몫만'(pickHoldings) 원칙이 깨진다.
    ok('#99j2 카탈로그 줄에는 계좌·코드·종목명·시장만(매입가·수량 없음)', CAT.every((r) => JSON.stringify(Object.keys(r)) === JSON.stringify(['acct', 'code', 'name', 'mk'])));
    eq('#99j3 창 사이 왕복(JSON → normalizeHoldingCatalog) 뒤에도 같다', JSON.stringify(normalizeHoldingCatalog(JSON.parse(JSON.stringify(CAT)))), JSON.stringify(CAT));
    ok('#99j4 normalizeHoldingCatalog — 배열이 아니면 null(모름) · 틀린 줄은 버린다',
      normalizeHoldingCatalog(null) === null && normalizeHoldingCatalog({}) === null
      && JSON.stringify(normalizeHoldingCatalog([null, 'x', { code: 'a b', mk: 'kr' }, { code: 'A', mk: 'jp' }, { code: ' 005930 ', mk: 'kr', acct: 5, name: 3 }]))
        === JSON.stringify([{ acct: '계좌', code: '005930', name: '', mk: 'kr' }]));
    eq('#99k catalogAccounts — 계좌(탭 순서) → 그 계좌 종목(행 순서)',
      catalogAccounts(CAT).map((a) => `${a.acct}[${a.items.map((i) => i.code).join('/')}]`).join(','), 'A[QQQM],B[498410/005930],C[005930/498410]');
    eq('#99k2 catalogAccounts — 같은 이름 계좌의 같은 종목은 한 번',
      catalogAccounts([{ acct: 'X', code: 'A', mk: 'us' }, { acct: 'X', code: 'a', mk: 'us' }, { acct: 'X', code: 'B', mk: 'us' }]).map((a) => a.items.length).join(), '2');
    const NM = 'TIGER 글로벌AI사이버보안';
    const hm = (q) => { const r = hangulMatch(NM, q); return r ? NM.slice(r[0], r[1]) : null; };
    eq('#99l hangulMatch — 이름 일부 · 초성만 · 섞어서 · 대소문자·공백 무시',
      ['글로벌', 'ㄱㄹㅂ', '글ㄹ', 'ai', 'tiger글로', 'ㅅㅇㅂ', 'AI 사이'].map(hm).join('|'), '글로벌|글로벌|글로|AI|TIGER 글로|사이버|AI사이');
    eq('#99l2 hangulMatch — 조합 중인 마지막 글자(삼서→삼성 · 고→과 · 달→닭 · 탕→타이 · 닭→달기)',
      [['삼성전자', '삼서'], ['과자', '고'], ['닭강정', '달'], ['타이거', '탕'], ['달기', '닭']].map(([t, q]) => JSON.stringify(hangulMatch(t, q))).join(''),
      '[0,2][0,1][0,1][0,2][0,2]');
    ok('#99l3 hangulMatch — 안 맞으면 null(받침이 다른 글자 · 빈 입력 · 비문자열)',
      hangulMatch(NM, '보앙') === null && hangulMatch('삼성', '삼선') === null && hangulMatch(NM, '  ') === null
      && hangulMatch(null, 'a') === null && hangulMatch('a', 5) === null);
    const PF3 = [
      { name: '퇴직연금', accountType: 'dc-irp', portfolio: [
        { type: 'stock', code: '418670', name: NM, quantity: 166, investAmount: 166 * 19504 },
        { type: 'stock', code: '005930', name: '삼성전자', quantity: 1, investAmount: 70000 }] },
      { name: 'ISA', accountType: 'isa', portfolio: [
        { type: 'stock', code: '418670', name: NM, quantity: 559, investAmount: 559 * 20064 },
        { type: 'stock', code: '498410', name: 'KODEX 금융고배당', quantity: 1, investAmount: 10000 }] },
      { name: '해외', accountType: 'overseas', portfolio: [{ type: 'stock', code: 'qqqm', name: 'Invesco QQQM', quantity: 1, investAmountUsd: 100 }] },
    ];
    const CAT3 = holdingCatalog(buildHoldings(PF3));
    const sr = (q) => searchHoldingCatalog(CAT3, q).map((r) => r.code).join(',');
    eq('#99m searchHoldingCatalog — 같은 종목은 한 줄 + 보유 계좌 목록', JSON.stringify(searchHoldingCatalog(CAT3, '사이버').map((r) => [r.code, r.mk, r.accts])),
      JSON.stringify([['418670', 'kr', ['퇴직연금', 'ISA']]]));
    eq('#99m2 더 칠수록 줄어든다(ㄱ → ㄱㄹ → 글로벌)', [sr('ㄱ'), sr('ㄱㄹ'), sr('글로벌')].join('|'), '418670,498410|418670|418670');
    eq('#99m3 순위 — 코드 일치 → 코드 앞부분 → 이름 첫머리 → 이름 중간', [sr('418670'), sr('4'), sr('qqq'), sr('삼'), sr('tiger')].join('|'), '418670|418670,498410|QQQM|005930|418670');
    // ⚠️ 위 #99m3은 카탈로그 순서와 순위가 우연히 같아 정렬을 빼도 통과한다(변이 실측) — 순서를 뒤집은 카탈로그로 정렬 자체를 고정한다.
    {
      const R = [
        { acct: 'A', code: '900001', name: 'ABCDEF 글로벌', mk: 'kr' },   // 이름 중간(뒤쪽)
        { acct: 'A', code: '900002', name: 'AB 글로벌', mk: 'kr' },       // 이름 중간(앞쪽)
        { acct: 'A', code: '900003', name: '글로벌리츠', mk: 'kr' },       // 이름 첫머리
        { acct: 'B', code: 'QQQM', name: 'Invesco QQQM', mk: 'us' },      // 코드 앞부분
        { acct: 'B', code: 'QQQ', name: 'Invesco QQQ', mk: 'us' },        // 코드 일치
      ];
      eq('#99m5 순위 정렬 — 이름 첫머리 > 앞쪽 중간 > 뒤쪽 중간 · 코드 일치 > 코드 앞부분(카탈로그 순서와 무관)',
        [searchHoldingCatalog(R, '글로벌'), searchHoldingCatalog(R, 'qqq')].map((l) => l.map((r) => r.code).join(',')).join('|'),
        '900003,900002,900001|QQQ,QQQM');
    }
    ok('#99m4 코드로 맞으면 codeHit · 이름으로 맞으면 hit 구간', searchHoldingCatalog(CAT3, '4186')[0].codeHit === true && JSON.stringify(searchHoldingCatalog(CAT3, 'ㅅㅅ')[0].hit) === '[0,2]');
    S('#99n 손상 입력에도 던지지 않는다(빈 목록)',
      () => [holdingCatalog(null), holdingCatalog([]), holdingCatalog({ a: 'x' }), catalogAccounts(null), catalogAccounts([null, { acct: 'a' }]),
        searchHoldingCatalog(null, 'a'), searchHoldingCatalog(CAT3, ''), searchHoldingCatalog(CAT3, null), searchHoldingCatalog([{ code: 5 }, null], 'a')],
      (v) => v.every((x) => Array.isArray(x) && x.length === 0));
    S('#97o 손상 입력에도 던지지 않는다(시세 범위가 없으면 lo·hi = NaN, 잘못된 매입가 = none)',
      () => [holdingLayout(NaN, 1, [1]), holdingLayout(5, 1, [1]), holdingLayout(1, 2, [NaN, 'x', 1.5]), holdingLayout(1, 2, null), buildHoldings(null), buildHoldings([{ portfolio: 'x' }])],
      (v) => Number.isNaN(v[0].lo) && Number.isNaN(v[1].hi) && v[2].pins.join(',') === 'none,none,' && v[3].pins.length === 0
        && JSON.stringify(v[4]) === '{}' && JSON.stringify(v[5]) === '{}');
  }
}

// ── 이동평균선(사용자 요청 2026-11-05 — 종목 차트 창에서 5·10·150·200일 등 원하는 기간) ──
if (C) {
  const { movingAverage, withMaRows, maFetchFrom, normalizeMaPeriods, maSelFromPeriods, toggleMaSel, maColor,
    MA_PRESETS, MA_COLORS, MA_DEFAULT, MAX_MA_LINES, MA_MIN, MA_MAX, CHART_SERIES_COLORS, buildChartRows, stockChartUrl } = C;
  const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));
  // 참조 구현 — 날짜마다 직전 n개를 새로 더한다(누적합 구현과 독립).
  const naiveMa = (seq, n, start) => seq.flatMap((p, i) => (i >= n - 1 && p[0] >= start
    ? [[p[0], seq.slice(i - n + 1, i + 1).reduce((s, q) => s + q[1], 0) / n]] : []));
  const dayAt = (i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
  const daily = Array.from({ length: 30 }, (_, i) => [dayAt(i), 100 + i * 2 + (i % 3 === 0 ? 5 : 0)]);
  const win = daily.slice(20);
  const ma5 = S('(ma5)', () => movingAverage(daily, win, 5)) || [];
  const ref5 = naiveMa(daily, 5, win[0][0]);
  ok('#M1 5일 이평선 = 직전 5개 종가 평균 · 조회 첫날부터 값이 있다(조회 전 종가로 이어 계산)',
    ma5.length === 10 && ma5[0][0] === win[0][0] && ma5.every((p, i) => p[0] === ref5[i][0] && near(p[1], ref5[i][1])));
  ok('#M2 1일 이평선 = 종가 그대로', movingAverage(daily, win, 1).every((p, i) => p[0] === win[i][0] && near(p[1], win[i][1])));
  {
    const ma25 = movingAverage(daily, win, 25);
    ok('#M3 종가가 n개 미만인 날은 빠진다(짧은 평균으로 채우지 않는다)', ma25.length === 6 && ma25[0][0] === dayAt(24));
  }
  {
    const live = [...win.slice(0, -1), [win[win.length - 1][0], 999]];
    const m = movingAverage(daily, live, 5);
    ok('#M4 구간 안은 win 값을 쓴다(직접 선택 현재까지의 실시간 끝점이 평균에 들어간다)',
      near(m[m.length - 1][1], (win.slice(-5, -1).reduce((s, p) => s + p[1], 0) + 999) / 5));
  }
  {
    let rnd = 7;
    const r = () => { rnd = (rnd * 1103515245 + 12345) % 2147483648; return rnd / 2147483648; };
    let bad = 0;
    for (let t = 0; t < 60; t++) {
      const len = 20 + Math.floor(r() * 300);
      const d = Array.from({ length: len }, (_, i) => [dayAt(i), Math.round((50 + r() * 1000) * 100) / 100]);
      const st = Math.floor(r() * (len - 2));
      const w = d.slice(st);
      const n = 2 + Math.floor(r() * 60);
      const got = movingAverage(d, w, n);
      const want = naiveMa(d, n, w[0][0]);
      if (got.length !== want.length || got.some((p, i) => p[0] !== want[i][0] || !near(p[1], want[i][1]))) bad++;
    }
    eq('#M5 무작위 60건 — 참조 구현과 날짜·값 일치', bad, 0);
  }
  S('#M6 손상 입력에도 던지지 않는다(빈 배열)',
    () => [movingAverage(null, null, 5), movingAverage(daily, win, 0), movingAverage(daily, win, 2.5), movingAverage(daily, win, 'x'), movingAverage(daily, [], 5), movingAverage('x', win, 3)],
    (v) => v.slice(0, 5).every((x) => Array.isArray(x) && x.length === 0) && v[5].length === win.length - 2);
  {
    const rows = buildChartRows([{ key: 's0', win }]);
    const out = withMaRows(rows, [{ key: 'ma5', pts: ma5, win }, { key: 'ma25', pts: movingAverage(daily, win, 25), win }]);
    const base = win[0][1];
    ok('#M7 차트 행 — 종가 보기 = 이평선 값 · 수익률 보기 = 시세 선과 같은 0% 기준(구간 첫 종가)',
      out.length === rows.length && out.every((row, i) => near(row['px:ma5'], ma5[i][1]) && near(row.ma5, (ma5[i][1] / base - 1) * 100) && row.s0 === rows[i].s0));
    ok('#M7b 그날 이평선이 없으면 null · 받은 행은 고치지 않는다',
      out[0].ma25 === null && out[0]['px:ma25'] === null && out[5].ma25 !== null && !('ma5' in rows[0]));
    ok('#M7c 이평선이 없으면 받은 행 그대로(같은 참조)', withMaRows(rows, []) === rows && withMaRows(rows, null) === rows);
    S('#M7d 손상 입력에도 던지지 않는다', () => [withMaRows(null, [{ key: 'm', pts: ma5, win }]), withMaRows([null, { date: 5 }], [{ key: 'm', pts: null, win: null }])],
      (v) => v[0].length === 0 && v[1].length === 2 && v[1][1].m === null);
  }
  {
    const back = (from, to) => Math.round((Date.parse(from) - Date.parse(to)) / 86400000);
    ok('#M8 조회 시작일을 가장 긴 이평선만큼 앞당긴다(달력일 n × 1.5 + 14)',
      back('2026-03-01', maFetchFrom('2026-03-01', 200)) === 314 && back('2026-03-01', maFetchFrom('2026-03-01', 5)) === 22);
    ok('#M8b 이평선이 없거나 시작일이 없으면 그대로', maFetchFrom('2026-03-01', 0) === '2026-03-01' && maFetchFrom('', 200) === '' && maFetchFrom(null, 200) === '');
    // 평일만 세도(설·추석 연휴 = 연 15일 안팎을 빼도) n개 이상의 종가가 앞에 있어야 첫날부터 선이 이어진다.
    const enough = [5, 10, 20, 60, 120, 150, 200, MA_MAX].every((n) => {
      const from = '2026-10-05';
      let wd = 0;
      for (let t = Date.parse(maFetchFrom(from, n)); t < Date.parse(from); t += 86400000) { const g = new Date(t).getUTCDay(); if (g && g < 6) wd++; }
      return wd - Math.ceil(wd * 15 / 250) >= n;
    });
    ok('#M8c 앞당긴 기간에 평일(연휴 제외 어림)이 n개 이상', enough);
  }
  eq('#M9 저장 모양 — 색 칸 순서 · 잘못되거나 겹친 값은 빈 칸(0) · 최대 5자리 · 끝 빈 칸 제외',
    [normalizeMaPeriods(' 5, 0,abc,20,5'), normalizeMaPeriods('5,20,abc,1,401,200'), normalizeMaPeriods('0,10'), normalizeMaPeriods('')].map((a) => a.join(',')).join('|'),
    '5,0,0,20|5,20|0,10|');
  eq('#M9b 배열 입력 · 상한', [normalizeMaPeriods([10, '60', true, null]).join(','), normalizeMaPeriods([2, 3, 4, 5, 6, 7, 8]).length].join('|'), `10,60|${MAX_MA_LINES}`);
  {
    const { maSlots } = C;
    // 저장했다가 다시 열어도 선마다 색이 같아야 한다 — 끄고 켠 뒤(빈 칸이 생긴 상태)에도.
    let sel = maSelFromPeriods([5, 20, 60, 120]);
    sel = toggleMaSel(sel, 20); sel = toggleMaSel(sel, 120); sel = toggleMaSel(sel, 10);   // 10 → 20이 쓰던 칸(1)
    const back = maSelFromPeriods(maSlots(sel));
    const colorOf = (list) => Object.fromEntries(list.map((x) => [x.n, maColor(x.c)]));
    ok('#M9c 저장 → 다시 열기 왕복 — 선마다 같은 색(빈 칸 포함)',
      JSON.stringify(maSlots(sel)) === '[5,10,60]' && JSON.stringify(colorOf(back)) === JSON.stringify(colorOf(sel)));
    const gap = toggleMaSel(maSelFromPeriods([5, 20, 60]), 20);
    ok('#M9d 가운데 칸이 비면 0으로 남긴다(뒤 선의 색이 당겨지지 않게)',
      JSON.stringify(maSlots(gap)) === '[5,0,60]' && maColor(maSelFromPeriods(maSlots(gap)).find((x) => x.n === 60).c) === MA_COLORS[2]);
    S('#M9e 손상 입력에도 던지지 않는다', () => [maSlots(null), maSlots([null, { n: 5, c: 9 }, { n: 1, c: 0 }, { n: 7, c: 1 }, { n: 7, c: 2 }, { n: 8, c: 1 }])],
      (v) => v[0].length === 0 && JSON.stringify(v[1]) === '[0,7]');
  }
  {
    const s0 = maSelFromPeriods([5, 20, 60]);
    const s1 = toggleMaSel(s0, 20);
    const s2 = toggleMaSel(s1, 150);
    ok('#M10 끄고 켜도 이미 그어진 선의 색은 그대로 · 새 선은 비어 있는 가장 앞 색',
      JSON.stringify(s0) === '[{"n":5,"c":0},{"n":20,"c":1},{"n":60,"c":2}]'
      && JSON.stringify(s1) === '[{"n":5,"c":0},{"n":60,"c":2}]' && JSON.stringify(s2) === '[{"n":5,"c":0},{"n":60,"c":2},{"n":150,"c":1}]');
    const full = maSelFromPeriods([5, 10, 20, 60, 120, 150, 200]);
    ok('#M10b 가득 차면 같은 참조(안내만) · 잘못된 기간도 같은 참조 · 가득 차도 끄기는 된다',
      full.length === MAX_MA_LINES && toggleMaSel(full, 200) === full && toggleMaSel(s0, 1) === s0 && toggleMaSel(s0, 'x') === s0
      && toggleMaSel(full, 5).length === MAX_MA_LINES - 1);
    S('#M10c 손상 입력에도 던지지 않는다', () => [toggleMaSel(null, 5), toggleMaSel([null, { n: 5, c: 99 }], 10), maColor(99), maColor('x')],
      (v) => JSON.stringify(v[0]) === '[{"n":5,"c":0}]' && JSON.stringify(v[1]) === '[{"n":10,"c":0}]' && v[2] === MA_COLORS[0] && v[3] === MA_COLORS[0]);
  }
  {
    // 색 구분 — 채도 높은 색끼리는 색상(hue) 15° 이상, 한쪽만 무채색이면 채도 차 0.4 이상, 둘 다 무채색이면 명도 차 0.15 이상.
    const hsl = (hex) => {
      const v = parseInt(hex.slice(1), 16);
      const r = ((v >> 16) & 255) / 255, g = ((v >> 8) & 255) / 255, b = (v & 255) / 255;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
      const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
      let h = 0;
      if (d) h = mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
      return { h: (h + 360) % 360, s, l };
    };
    const distinct = (a, b) => {
      const A = hsl(a), B = hsl(b);
      const ca = A.s >= 0.5, cb = B.s >= 0.5;
      if (ca && cb) { const x = Math.abs(A.h - B.h) % 360; return Math.min(x, 360 - x) >= 15; }
      if (ca !== cb) return Math.abs(A.s - B.s) >= 0.4;
      return Math.abs(A.l - B.l) >= 0.15;
    };
    const clash = [];
    for (const m of MA_COLORS) for (const s of CHART_SERIES_COLORS) if (!distinct(m, s)) clash.push(`${m}~${s}`);
    for (let i = 0; i < MA_COLORS.length; i++) for (let j = i + 1; j < MA_COLORS.length; j++) if (!distinct(MA_COLORS[i], MA_COLORS[j])) clash.push(`${MA_COLORS[i]}~${MA_COLORS[j]}`);
    eq('#M11 이평선 색은 종목 선 색 전부와 · 서로 구분된다', clash.join(' '), '');
    ok('#M11b 색 수 ≥ 한 번에 긋는 선 수', MA_COLORS.length >= MAX_MA_LINES);
  }
  ok('#M12 기본 이평선은 정리된 값 · 기간 버튼에 있다 · 사용자가 든 예(5·10·150·200)가 버튼에 있다',
    normalizeMaPeriods(MA_DEFAULT).join(',') === MA_DEFAULT.join(',') && MA_DEFAULT.every((n) => MA_PRESETS.includes(n))
    && [5, 10, 150, 200].every((n) => MA_PRESETS.includes(n)) && MA_PRESETS.every((n) => n >= MA_MIN && n <= MA_MAX));
  {
    const u = (o) => new URL('http://x' + stockChartUrl({ code: '005930', market: 'kr', period: '1년', ...o })).searchParams;
    ok('#M13 주소 — 넘겨받은 이평선만 싣는다(관심종목에서 연 창 = 기본값) · 빈 목록은 ma= · 숨김 · 대상(기준 종목이면 생략)',
      !u({}).has('ma') && u({ ma: [5, 200, 999] }).get('ma') === '5,200' && u({ ma: [] }).get('ma') === ''
      && u({ ma: [5], maOff: true }).get('maoff') === '1' && !u({ ma: [5] }).has('maoff')
      && u({ maTarget: 'AAPL' }).get('mat') === 'AAPL' && !u({ maTarget: '005930' }).has('mat') && !u({ maTarget: 'bad code' }).has('mat'));
  }
}

// ════════════════════════════════════════════════════════════════════════════
console.log('\n── 파트② 배선 가드 (소스 텍스트) ──');

const POPUP = src('src/components/WatchlistPopup.tsx');
const WIN = src('src/components/WatchlistWindow.tsx');
const APP = src('src/App.tsx');
const MAIN = src('src/main.tsx');
const MOD = src('src/watchlistGroups.ts');

ok('#G0 소스 4종을 읽었다', !!POPUP && !!WIN && !!APP && !!MAIN && !!MOD);

// ── 순수 모듈 ──
// ⚠️ import가 하나라도 생기면 Node 직접 import(파트①)가 깨진다.
ok('#G1 watchlistGroups.ts 는 import 0건(타입 스트리핑으로 직접 실행 가능)',
  !/^\s*import\s/m.test(stripComments(MOD)));
ok('#G2 enum/namespace 금지(Node 타입 스트리핑 미지원)',
  !/\b(enum|namespace)\s+\w/.test(stripComments(MOD)));

// ── 그룹 사이드바(가로 스크롤 칩 행으로 되돌리지 말 것) ──
ok('#G3 그룹 목록은 세로 사이드바(aside + 자체 세로 스크롤)',
  /<aside[^>]*style=\{\{\s*width:\s*SIDEBAR_W\s*\}\}/.test(POPUP)
  && /ref=\{sidebarListRef\}[^>]*overflow-y-auto/.test(POPUP));
ok('#G4 옛 가로 스크롤 칩 행이 없다(overflow-x-auto + whitespace-nowrap)',
  !/overflow-x-auto[^"]*whitespace-nowrap/.test(stripComments(POPUP)));
ok('#G5 패널 폭은 리스트 640 + 분배 접힘 칸 + 사이드바 폭의 합(셋은 한 세트)',
  /const\s+PANEL_W\s*=\s*640\s*\+\s*DIV_TOGGLE_W\s*\+\s*SIDEBAR_W\s*;/.test(POPUP));
ok('#G6 사이드바 접기/펼치기 두 방향이 모두 있다(펼치기가 유일한 복귀 경로)',
  /setSidebarOpen\(false\)/.test(POPUP) && /setSidebarOpen\(true\)/.test(POPUP)
  && /<PanelLeftClose\s/.test(POPUP) && /<PanelLeft\s/.test(POPUP));

// ── 그룹 순서 드래그 ──
// ⚠️ 좌표계 일치: 드롭 인덱스는 `[data-watch-group]` 행 수로 재고, 그 속성은 **수동 그룹에만**
//    붙는다. 자동 그룹에 붙이면 두 좌표계가 1만큼 어긋나 드롭이 한 칸씩 빗나간다.
ok('#G7 드롭 인덱스를 data-watch-group 행으로 계산',
  /querySelectorAll\('\[data-watch-group\]'\)/.test(POPUP));
ok('#G8 data-watch-group 은 수동 그룹에만 붙는다(자동 그룹은 undefined)',
  /data-watch-group=\{isAuto \? undefined : ''\}/.test(POPUP));
ok('#G9 재정렬 산술은 공유 모듈이 정본(컴포넌트에서 손계산 금지)',
  /updateGroups\(\(prev\) => reorderManualWatchGroups\(/.test(POPUP)
  && !/const\s+manual\s*=\s*\[\]\s*;/.test(stripComments(POPUP)));
ok('#G10 manualIds 도 공유 모듈에서 얻는다(좌표계 손복제 금지)',
  /const\s+manualIds\s*=\s*manualWatchGroupIds\(list\)\s*;/.test(POPUP));
ok('#G11 자동 그룹 판정도 공유 모듈(손복제 시 그 경로만 조용히 원복)',
  /const\s+isAutoGroupOf\s*=\s*isAutoWatchGroup\s*;/.test(POPUP));

// ── 읽기 전용(별도 창 로드 대기·연결 끊김·impersonation) ──
// ⚠️ 쓰기 호출부가 10곳이라 **단일 통로**가 아니면 하나만 빠뜨려도 그 경로만 저장을 흘려보낸다.
ok('#G12 그룹 쓰기는 updateGroups 단일 통로 + readOnly 게이트',
  /const\s+updateGroups\s*=\s*useCallback\(\(updater\)\s*=>\s*\{\s*\n\s*if \(readOnly\) return;\s*\n\s*onUpdateGroups\?\.\(updater\);/.test(POPUP));
{
  // 통로 밖에서 prop을 직접 부르는 곳이 없어야 한다(선언·통로 본문 1회만 허용).
  const direct = (stripComments(POPUP).match(/onUpdateGroups\?\.\(/g) || []).length;
  eq('#G13 onUpdateGroups 직접 호출은 단일 통로 안 1회뿐', direct, 1);
}
ok('#G14 드래그 2종이 readOnly에서 꺼진다',
  /const\s+canReorder\s*=\s*!readOnly\s*&&/.test(POPUP)
  && /const\s+canReorderGroups\s*=\s*!readOnly\s*&&/.test(POPUP));
ok('#G15 읽기 전용이면 그룹 추가·이름변경/삭제 UI를 감춘다',
  /\{!readOnly && \(creating \?/.test(POPUP) && /\{!isAuto && !readOnly && \(/.test(POPUP));
ok('#G16 읽기 전용 빈 목록에서 "만들어 보세요"라고 하지 않는다',
  /readOnly \? '표시할 관심 그룹이 없습니다'/.test(POPUP));

// ── 별도 창 부팅 ──
ok('#G17 main.tsx 가 URL 파라미터로 App 대신 창을 렌더한다',
  /const\s+WATCHLIST_WINDOW_BOOT\s*=\s*_params\.get\('watchlistWindow'\)\s*===\s*'1'/.test(MAIN)
  && /WATCHLIST_WINDOW_BOOT \? <WatchlistWindow \/>/.test(MAIN));

// ── 브릿지: 데이터 유실 방지 ──
// ⚠️ watchlistGroups 는 백업 복원 sticky(_preserveStickyPersonalData)라, 로드 전 빈 배열이
//    한 번 덮으면 백업으로도 되돌릴 수 없다(가계부 2026-08-30 사고와 같은 부류).
ok('#G18 앱이 dataState를 함께 보내고 deps에도 넣는다',
  /type: 'watchlist:live'[^}]*dataState: ledgerDataState/.test(APP)
  && /\}, \[watchlistGroups, watchlistView, adminViewingAs, ledgerDataState, watchlistWinNonce, watchHoldings, watchTrades\]\);/.test(APP));
ok('#G19 창은 dataState==="ready" 일 때만 쓰기를 연다(gotData·linked·readOnly 포함)',
  /const\s+writable\s*=\s*linked\s*&&\s*gotData\s*&&\s*!appReadOnly\s*&&\s*appDataState === 'ready'\s*;/.test(WIN));
ok('#G20 창의 dataState 채택은 화이트리스트(fail-closed — 모르는 값은 loading)',
  /setAppDataState\(d\.dataState === 'ready' \|\| d\.dataState === 'error' \? d\.dataState : 'loading'\)/.test(WIN)
  && /useState\('loading'\)/.test(WIN));
ok('#G21 창의 수신 화이트리스트에 live·pong 두 타입이 모두 있다',
  /d\.type !== 'watchlist:live' && d\.type !== 'watchlist:pong'/.test(WIN));
ok('#G22 앱의 쓰기 핸들러가 impersonation을 재확인한다(fail-closed 정본)',
  /d\.type === 'watchlist:groups'[\s\S]{0,400}?if \(adminViewingAsRef\.current\) return;/.test(APP));

// ── 브릿지: 연결 ──
ok('#G23 ping.need 가 초기 전송의 유일한 트리거 + 재입양',
  /type: 'watchlist:ping', need: !gotDataRef\.current/.test(WIN)
  && /if \(d\.need \|\| watchlistWinRef\.current !== e\.source\)/.test(APP));
ok('#G24 origin 검사 양쪽 모두',
  /e\.origin !== window\.location\.origin/.test(WIN) && /e\.origin !== window\.location\.origin/.test(APP));
{
  // ⚠️ noopener 금지(opener 브릿지가 기능의 전부) · features 인자 금지(크롬이 '팝업'으로 열어
  //    주소창·확장 아이콘이 사라진다) · 이름은 유지(같은 탭 재사용이 중복 열기를 막는 유일한 장치).
  const m = APP.match(/window\.open\('\/\?watchlistWindow=1'[^)]*\)/);
  ok('#G25 window.open 은 URL+이름 2인자(noopener·features 없음)',
    !!m && m[0] === "window.open('/?watchlistWindow=1', 'ass-watchlist')");
}
ok('#G26 팝업 차단 시 인앱 폴백(최악의 경우가 기존 동작)',
  /setWatchlistWinBlocked\(true\);\s*\n\s*setShowWatchlist\(true\);/.test(APP));
ok('#G27 인앱 팝업에 확장 버튼과 readOnly가 배선돼 있다',
  /onOpenWindow=\{openWatchlistWindow\}/.test(APP) && /readOnly=\{!!adminViewingAs\}/.test(APP));
ok('#G28 확장 버튼은 창 자신에는 렌더하지 않는다(onOpenWindow && !isPage)',
  /\{onOpenWindow && !isPage && \(/.test(POPUP));
// ⚠️ 타이틀 바가 드래그 핸들이라 stopPropagation 이 없으면 버튼을 누르는 순간 패널 드래그가 시작된다.
ok('#G29 확장 버튼이 타이틀바 드래그를 막는다',
  /onMouseDown=\{\(e\) => e\.stopPropagation\(\)\}\s*\n\s*onClick=\{onOpenWindow\}/.test(POPUP));
ok('#G30 창은 자체 ErrorBoundary label 을 갖는다(루트 경계는 label이 없어 전체가 오류 페이지가 된다)',
  /<ErrorBoundary label="관심종목">/.test(WIN));

// ⚠️ 시세를 공유 stockHistoryMap 에 병합하면 보유종목 과거 평가액이 영구히 오염된다.
// ⚠️ 반드시 **주석을 걷어낸 뒤** 잰다 — 이 저장소는 금지 이유를 바로 그 자리 주석에 적으므로
//    원문으로 재면 그 설명 주석에 걸려 가드가 영구히 실패한다(실측: WatchlistPopup:223).
ok('#G31 관심종목 경로는 stockHistoryMap 을 건드리지 않는다',
  !/stockHistoryMap/.test(stripComments(POPUP)) && !/stockHistoryMap/.test(stripComments(WIN)));

// ── 보기 상태 저장(조회 기간 · 직접 선택 날짜 · 등락율 정렬 — chartPrefs.watchlistView) ──
// ⚠️ chartPrefs 영속화는 5지점이 한 세트다. 하나만 빠져도 조용히 유실된다
//    (deps 누락 → 저장 미예약 / chartPrefsUpdatedAt 누락 → STATE write 스킵 / 로드 누락 → 다음 실행에 초기화).
{
  const literal = APP.match(/chartPrefs: \{[^}]*\}, intHistory,/);
  ok('#G32 STATE 저장 payload 의 chartPrefs 리터럴에 watchlistView', !!literal && /\bwatchlistView\b/.test(literal[0]));
  ok('#G33 chartPrefsUpdatedAt effect deps 에 watchlistView',
    /fxCurrencies, fxSlotCount, watchlistView, watchlistSize, compStocks\]\);/.test(APP));
  ok('#G34 STATE 저장 effect deps 에 watchlistView',
    /fxCurrencies, fxSlotCount, watchlistView, watchlistSize, calendarMemos, watchlistGroups,/.test(APP));
  eq('#G35 로드 2경로(applyStateData·applyBackupData)가 watchlistView 를 복원',
    (APP.match(/if \(stateData\.chartPrefs\.watchlistView !== undefined\) setWatchlistView\(stateData\.chartPrefs\.watchlistView\);/g) || []).length, 2);
  ok('#G36 App setter 는 정규화 + 같은 값이면 같은 참조(헛된 Drive 저장 방지)',
    /const next = normalizeWatchView\(v\);\s*\n\s*setWatchlistViewRaw\(prev => \(sameWatchView\(prev, next\) \? prev : next\)\);/.test(APP));
  ok('#G37 인앱 팝업에 view·onViewChange 배선(관리자 열람 중엔 미전달 = 로컬)',
    /view=\{watchlistView\}/.test(APP) && /onViewChange=\{adminViewingAs \? null : setWatchlistView\}/.test(APP));
  // ⚠️ 네 값을 따로 setState하면 한 클릭에서 두 값을 바꿀 때(📅 기간) 뒤 호출이 낡은 값 위에 덮어 시작일이 사라진다.
  ok('#G38 팝업은 보기 상태를 한 객체(patchView)로만 바꾼다 — 개별 setter 부재',
    !/\bset(Period|SortDir|CustomStart|CustomEnd)\(/.test(stripComments(POPUP))
    && /const\s+patchView\s*=\s*useCallback\(/.test(POPUP));
  ok('#G39 patchView 는 같은 값이면 아무것도 쓰지 않고, 제어 모드면 onViewChange 로 보낸다',
    /if \(sameWatchView\(next, base\)\) return;/.test(POPUP)
    && /if \(viewControlled\) onViewChange\(next\);\s*\n\s*else setLocalView\(next\);/.test(POPUP));
  ok('#G40 📅 기간 버튼은 시작일 채우기 + 기간 전환을 한 번에(patchView 1회)',
    /patchView\(\(v\) => \(\{ period: CUSTOM, customStart: v\.customStart \|\| cutoffFor\('1개월'\) \}\)\)/.test(POPUP));
  ok('#G41 등락율 정렬도 patchView 경유(저장 대상)',
    /const cycleSort = \(\) => patchView\(/.test(POPUP));
  // ⚠️ 창은 앱 값을 'ready' 첫 메시지에서 한 번만 채택한다 — 매번 채택하면 메아리가 방금 누른 값을 되돌리고,
  //    로드 전 메시지(기본값)를 채택하면 저장값을 영영 못 받는다.
  ok('#G42 창은 dataState==="ready" 첫 메시지에서 한 번만 view 채택',
    /if \(d\.dataState === 'ready' && !viewSeededRef\.current\) \{\s*\n\s*viewSeededRef\.current = true;\s*\n\s*setView\(normalizeWatchView\(d\.view\)\);/.test(WIN));
  ok('#G43 창은 쓰기가 열려 있을 때만 view 를 앱으로 보낸다',
    /if \(writableRef\.current\) post\(\{ type: 'watchlist:view', view: v \}\);/.test(WIN)
    && /view=\{view\}\s*\n\s*onViewChange=\{onViewChange\}/.test(WIN));
  ok('#G44 앱이 live 에 view 를 싣는다',
    /type: 'watchlist:live', groups: watchlistGroups, view: watchlistView,/.test(APP));
  ok('#G45 앱의 watchlist:view 핸들러가 impersonation 을 재확인하고 정규화 setter 를 쓴다',
    /d\.type === 'watchlist:view'[\s\S]{0,300}?if \(adminViewingAsRef\.current\) return;\s*\n\s*setWatchlistView\(d\.view\);/.test(APP));
}

// ── 팝업 크기(모서리·가장자리 끌기 — chartPrefs.watchlistSize) ──
// ⚠️ 영속화 5지점은 watchlistView와 같은 세트다. 하나만 빠져도 조용히 유실된다.
{
  const literal = APP.match(/chartPrefs: \{[^}]*\}, intHistory,/);
  ok('#G46 STATE 저장 payload 의 chartPrefs 리터럴에 watchlistSize', !!literal && /\bwatchlistSize\b/.test(literal[0]));
  ok('#G47 chartPrefsUpdatedAt effect deps 에 watchlistSize', /watchlistSize, compStocks\]\);/.test(APP));
  ok('#G48 STATE 저장 effect deps 에 watchlistSize', /watchlistSize, calendarMemos, watchlistGroups,/.test(APP));
  eq('#G49 로드 2경로가 watchlistSize 를 복원',
    (APP.match(/if \(stateData\.chartPrefs\.watchlistSize !== undefined\) setWatchlistSize\(stateData\.chartPrefs\.watchlistSize\);/g) || []).length, 2);
  ok('#G50 App setter 는 정규화 + 같은 값이면 같은 참조',
    /const next = normalizeWatchSize\(v\);\s*\n\s*setWatchlistSizeRaw\(prev => \(sameWatchSize\(prev, next\) \? prev : next\)\);/.test(APP));
  ok('#G51 인앱 팝업에 size·onSizeChange 배선(관리자 열람 중엔 미전달 = 로컬)',
    /size=\{watchlistSize\}/.test(APP) && /onSizeChange=\{adminViewingAs \? null : setWatchlistSize\}/.test(APP));
  // 별도 창은 브라우저가 창 크기를 정한다 — 크기 저장값을 주고받지 않는다.
  ok('#G52 별도 창 경로에는 크기 배선이 없다', !/onSizeChange|watchlistSize/.test(stripComments(WIN)));

  const P = stripComments(POPUP);
  const body = (start, end) => { const i = P.indexOf(start); const j = i < 0 ? -1 : P.indexOf(end, i + start.length); return i < 0 || j < 0 ? '' : P.slice(i, j); };
  const moveBody = body('const onResizeMove = (e) => {', 'const endResize = () => {');
  const endBody = body('const endResize = () => {', 'const resetSize = () => {');
  // ⚠️ 포인터가 움직일 때마다 저장하면 프레임마다 chartPrefs가 바뀌어 Drive 저장이 폭주한다 → 놓을 때 한 번만.
  ok('#G53 끄는 중(onResizeMove)에는 저장하지 않는다', moveBody.length > 0 && !/commitSize|onSizeChange/.test(moveBody));
  ok('#G54 화면 갱신은 프레임당 한 번(requestAnimationFrame)', /requestAnimationFrame\(/.test(moveBody));
  ok('#G55 놓을 때 끈 축만 저장한다(watchSizeAfterResize)',
    /commitSize\(watchSizeAfterResize\(st\.dir, r, sizeRef\.current\)\)/.test(endBody));
  // ⚠️ 누르기만 하고 놓은 클릭이 '자동 높이'를 그 순간의 실측값으로 박지 않게 한다.
  ok('#G56 움직이지 않은 클릭은 저장하지 않는다', /if \(!st\.moved \|\| !r\) return;[\s\S]*commitSize\(/.test(endBody));
  ok('#G57 commitSize 는 같은 값이면 아무것도 쓰지 않고, 제어 모드면 onSizeChange 로 보낸다',
    /if \(sameWatchSize\(next, sizeRef\.current\)\) return;/.test(P)
    && /if \(sizeControlled\) onSizeChange\(next\);\s*\n\s*else setLocalSize\(next\);/.test(P));
  // ⚠️ 패널은 overflow-hidden이라 테두리에 걸친 손잡이는 패널 **밖**(래퍼)에 있어야 잘리지 않는다.
  //    별도 창(page)은 손잡이 없이 패널만 — 브라우저가 창 크기를 정한다.
  const iPage = P.indexOf('if (isPage) return panel;');
  const iPanel = P.indexOf('{panel}', iPage);
  const iMap = P.indexOf('RESIZE_HANDLES.map(', iPage);
  ok('#G58 손잡이는 패널 밖 래퍼에서 렌더(별도 창 제외)', iPage > 0 && iPanel > iPage && iMap > iPanel);
  const dirs = (POPUP.match(/\{ dir: '(n|s|e|w|ne|nw|se|sw)', cursor:/g) || []).map((m) => m.match(/'(\w+)'/)[1]).sort().join(',');
  eq('#G59 손잡이 8개(모서리 4 + 가장자리 4)', dirs, 'e,n,ne,nw,s,se,sw,w');
  const mapBody = body('RESIZE_HANDLES.map(', '))}');
  ok('#G60 손잡이가 포인터 이벤트를 다 받는다(누르기·이동·놓기·취소·더블클릭 초기화)',
    ['onPointerDown={(e) => onResizeDown(e, hd.dir)}', 'onPointerMove={onResizeMove}', 'onPointerUp={endResize}',
      'onPointerCancel={endResize}', 'onLostPointerCapture={endResize}', 'onDoubleClick={resetSize}']
      .every((t) => mapBody.includes(t)));
  ok('#G60b 더블클릭 = 기본 크기로(유일한 되돌리기 경로)', /const resetSize = \(\) => \{\s*\n\s*commitSize\(null\);/.test(P));
  // ⚠️ CSS 상한과 계산 여백이 다르면 놓는 순간 크기가 튄다 — 관계를 단언한다(리터럴 하나만 박지 말 것).
  ok('#G61 CSS 상한 = 계산 여백(가로·세로)',
    POPUP.includes(`maxWidth: 'calc(100vw - ${W?.WATCH_VIEW_MARGIN_X ?? 'X'}px)'`)
    && POPUP.includes(`maxHeight: 'calc(100vh - ${W?.WATCH_VIEW_MARGIN_Y ?? 'Y'}px)'`));
  // 저장값이 좁아도 사이드바를 펼치면 리스트가 겹치지 않게 표시 시점에 최소 폭으로 넓힌다.
  ok('#G62 표시 폭은 최소 폭 이상(사이드바·분배금 열 펼침 반영)',
    /const minW = \(sidebarOpen \? SIDEBAR_W \+ LIST_MIN_W : LIST_MIN_W \+ 32\) \+ divExtraW;/.test(P)
    && /const divExtraW = showDiv \? DIV_COL_W : 0;/.test(P)
    && /Math\.max\(minW, curSize\?\.w \?\? PANEL_W \+ divExtraW\)/.test(P));
}

// ── 종목 하이라이트(행 왼쪽 끝 클릭) ──
// ⚠️ 저장값은 종목 항목의 `highlight` — watchlistGroups 안이라 영속화 신규 지점이 0곳이다.
//    그 전제(지문·sticky·브릿지가 배열을 통째로 나른다)가 깨지면 칠한 색이 조용히 사라진다.
{
  const P = stripComments(POPUP);
  ok('#G63 팝업이 순수 모듈의 하이라이트 함수를 쓴다(손복제 금지)',
    /watchHighlightOf, nextWatchHighlight, toggleWatchHighlight, clearWatchHighlights \} from '\.\.\/watchlistGroups'/.test(POPUP));
  // 팝업 안에 팔레트를 다시 만들면 '칠할 때마다 다른 색' 규칙과 화면 색이 갈린다(amber는 드롭 표시와 같은 색이라 제외).
  ok('#G64 팝업에 팔레트 손복제 없음',
    (W?.WATCH_HIGHLIGHT_COLORS || [{ hex: '#__' }]).slice(1).every((c) => !POPUP.toLowerCase().includes(c.hex.toLowerCase())));
  ok('#G65 켜고 끄기는 updateGroups 단일 통로 + 순수 함수',
    /updateGroups\(\(prev\) => toggleWatchHighlight\(prev, gid, stockId\)\)/.test(P));
  ok('#G66 모두 해제도 같은 통로',
    /updateGroups\(\(prev\) => clearWatchHighlights\(prev, gid\)\)/.test(P));
  // ⚠️ 읽기 전용(관리자 열람·창 연결 끊김)에서는 누를 수 없고, 이미 칠한 색은 보인다.
  // 보유종목(가상) 줄도 표시만 — 칠할 저장 행이 없다(updateGroups는 저장된 그룹만 본다).
  const strip = (() => { const i = P.indexOf('{readOnly || s.virtual || sel ? ('); const j = P.indexOf('data-watch-row', i); return i < 0 || j < 0 ? '' : P.slice(i, j); })();
  ok('#G67 읽기 전용·보유종목 줄·종목을 고르는 중이면 띠는 표시만(클릭 없음), 아니면 toggleHighlight(s.id)',
    /\{readOnly \|\| s\.virtual \|\| sel \? \(\s*hl && <span className="absolute left-0 top-0 bottom-0 w-2\.5" style=\{\{ backgroundColor: hl\.hex \}\} \/>/.test(strip)
    && /onClick=\{\(\) => toggleHighlight\(s\.id\)\}/.test(strip));
  ok('#G68 칠한 행은 행 전체를 그 색으로(정렬을 바꿔도 눈이 따라간다)',
    /const hl = watchHighlightOf\(s\.highlight\);/.test(P)
    && /data-watch-id=\{s\.id\}/.test(P)
    && /style=\{hl \? \{ backgroundColor: `\$\{hl\.hex\}24` \} : undefined\}/.test(P));
  // ⚠️ 띠는 행 왼쪽 여백(pl-3) 안에 둔다 — 헤더도 같은 여백이어야 열이 맞는다.
  ok('#G69 헤더·행 왼쪽 여백이 같다(pl-3)',
    /flex items-center gap-2 pl-3 pr-1 py-1 border-b border-gray-700\/60/.test(P)
    && /flex items-center gap-2 pl-3 pr-1 py-1\.5 border-b border-gray-800\/50/.test(P)
    && !/flex items-center gap-2 px-1 py-1/.test(P));
  // 칩 순서 = 리스트 안 순서여야 '어디에 있는지'가 된다 — 저장 순서(activeStocks)로 만들면 정렬과 어긋난다.
  ok('#G70 위치 요약은 화면 순서(sortedStocks)에서 만든다',
    /const highlighted = sortedStocks\s*\n\s*\.map\(\(s, i\) => \(\{ s, i, c: watchHighlightOf\(s\.highlight\) \}\)\)/.test(P)
    && /onClick=\{\(\) => scrollToStock\(s\.id\)\}/.test(P)
    && /querySelectorAll\('\[data-watch-id\]'\)/.test(P));
  // 칩 목록은 기본 숨김(사용자 요청 2026-11) — 평소엔 '하이라이트 · 모두 해제'만, 글자를 눌러야 칩이 나온다(세 곳 같은 규약).
  // ⚠️ PortfolioTable은 `if (!totals) return null;` 뒤에 훅을 두면 조건부 훅으로 화면이 죽는다 — 위치까지 잰다.
  {
    const PT = stripComments(src('src/components/PortfolioTable.tsx'));
    const RB = stripComments(src('src/components/RebalancingPanel.tsx'));
    ok('#G70b 관심종목 칩 목록 기본 숨김 + 글자로 펼침',
      /const \[hlListOpen, setHlListOpen\] = useState\(false\);/.test(P)
      && /onClick=\{\(\) => setHlListOpen\(\(o\) => !o\)\}/.test(P)
      && /\{hlListOpen && highlighted\.map\(/.test(P));
    ok('#G70c 포트폴리오 표 칩 목록 기본 숨김 + 글자로 펼침 + 훅은 조기 return 위',
      /const \[hlListOpen, setHlListOpen\] = useState\(false\);/.test(PT)
      && /onClick=\{\(\) => setHlListOpen\(o => !o\)\}/.test(PT)
      && /\{hlListOpen && hlRows\.map\(/.test(PT)
      && PT.indexOf('useState(false);', PT.indexOf('[hlListOpen')) < PT.indexOf('if (!totals) return null;')
      && PT.indexOf('[hlListOpen') > 0);
    ok('#G70d 리밸런싱 표 칩 목록 기본 숨김 + 글자로 펼침',
      /const \[rbHlListOpen, setRbHlListOpen\] = useState\(false\);/.test(RB)
      && /onClick=\{\(\) => setRbHlListOpen\(o => !o\)\}/.test(RB)
      && /\{rbHlListOpen && rbHlRows\.map\(/.test(RB));
    ok('#G70e 모두 해제 버튼은 접혀 있어도 보인다(칩 목록 조건 밖)',
      /\}\)\}\s*<button onClick=\{\(\) => onResetAllMarkedPortfolioRows\(\)\}/.test(PT)
      && /\}\)\}\s*<button type="button" onClick=\{\(\) => onResetAllMarkedRebalRows\(\)\}/.test(RB)
      && /\}\)\}\s*\{!readOnly && \(\s*<button onClick=\{clearHighlights\}/.test(P));
  }
  ok('#G71 다음 색 = 활성 그룹 기준', /const nextHl = watchHighlightOf\(nextWatchHighlight\(activeStocks\)\);/.test(P));
  // 최근조회는 다시 본 종목을 새 항목으로 맨 앞에 붙인다 — 칠한 색을 옮기지 않으면 등락율 한 번에 사라진다.
  ok('#G72 recordRecent 가 하이라이트를 함께 옮긴다',
    /\.\.\.\(watchHighlightOf\(old\?\.highlight\) \? \{ highlight: old\.highlight \} : \{\}\)/.test(P));
  ok('#G73 하이라이트는 watchlistGroups 지문에 실려 저장된다(영속화 신규 지점 0곳)',
    /JSON\.stringify\(watchlistGroups\),/.test(APP) && !/watchlistHighlight/.test(APP));
}

// ── 미니차트 클릭 → 종목 비교 차트 창 · 분배금 열(사용자 요청 2026-10) ──
{
  const CMOD = src('src/watchlistChart.ts');
  const CHART = src('src/components/StockChartWindow.tsx');
  const QUOTE = src('src/watchlistQuote.ts');
  const P = stripComments(POPUP);
  const CW = stripComments(CHART);
  ok('#G74 소스 3종을 읽었다(watchlistChart · StockChartWindow · watchlistQuote)', !!CMOD && !!CHART && !!QUOTE);
  ok('#G75 watchlistChart.ts 는 import 0건 · enum/namespace 없음(직접 import 검증)',
    !/^\s*import\s/m.test(stripComments(CMOD)) && !/\b(enum|namespace)\s+\w/.test(stripComments(CMOD)));

  // ⚠️ 팝업 등락율과 차트 창 '기간 수익률'의 단일 소스 — 한쪽이라도 손계산으로 돌아가면 같은 기간에 두 숫자가 갈린다.
  ok('#G76 팝업 cutoffFor 는 periodCutoff 위임', /const cutoffFor = \(period\) => periodCutoff\(period, todayKST\(\)\);/.test(P));
  ok('#G77 팝업 기간 구간·등락율은 공용 함수(watchPeriodWindow + windowRate) — 옛 인라인 필터 부재',
    /watchPeriodWindow\(dailyMap\[s\.code\], \{/.test(P) && /const \{ rate, first, last \} = windowRate\(win\);/.test(P)
    && !/daily\.filter\(\(\[dt\]\) => dt >= customStart/.test(P));
  ok('#G78 차트 창도 같은 함수 + 같은 종가 소스(fetchWatchDaily)',
    /watchPeriodWindow\(dailyMap\[s\.code\], \{/.test(CW) && /stat: windowRate\(win\)/.test(CW)
    && /fetchWatchDaily\(s\.market, s\.code, from \|\| undefined\)/.test(CW) && /periodCutoff\(view\.period, today\)/.test(CW));

  // ── 창 부팅·격리 ──
  ok('#G79 main.tsx 가 URL 파라미터로 App 대신 차트 창을 렌더한다',
    /const\s+STOCK_CHART_WINDOW_BOOT\s*=\s*_params\.get\('stockChartWindow'\)\s*===\s*'1'/.test(MAIN)
    && /STOCK_CHART_WINDOW_BOOT \? <StockChartWindow \/>/.test(MAIN));
  ok('#G80 차트 창은 자체 ErrorBoundary label 을 갖는다', /<ErrorBoundary label="종목 차트">/.test(CHART));
  // ⚠️ 이 창은 쓰기가 0이다 — 브라우저 저장소·공유 종가 맵에 닿거나 opener에 쓰기 메시지를 보내는 순간
  //    '두 번째 writer'나 평가액 오염이 된다. opener와는 **읽기 전용 물음 하나**(stockchart:ping)만 허용한다
  //    (보유 매입가 가로선 — 2026-10-30). 보내는 메시지가 늘면 이 가드가 잡는다.
  ok('#G81 차트 창은 저장소·stockHistoryMap 을 쓰지 않고, opener에는 stockchart:ping(물음)과 stockchart:ma(이평선 설정) 둘만 보낸다',
    !/localStorage|sessionStorage|stockHistoryMap|saveDriveFile/.test(CW)
    && (CW.match(/postMessage\(/g) || []).length === 2
    && /op\.postMessage\(\{ type: 'stockchart:ping', codes \}, window\.location\.origin\);/.test(CW)
    && /op\.postMessage\(\{ type: 'stockchart:ma', ma: maSlots\(sel\), maOff: !on \}, window\.location\.origin\);/.test(CW));
  ok('#G81b 차트 창은 같은 출처 · opener의 답(stockchart:holdings)만 받고, null(모름)이면 기존 선을 지우지 않는다',
    /if \(e\.origin !== window\.location\.origin\) return;/.test(CW) && /if \(!window\.opener \|\| e\.source !== window\.opener\) return;/.test(CW)
    && /d\.type !== 'stockchart:holdings'/.test(CW) && /const h = normalizeHoldings\(d\.holdings\);\s*\n\s*if \(!h\) return;/.test(CW));
  // ⚠️ 매입가는 사용자 데이터다 — 주소창·방문 기록에 남는 URL에 실으면 안 된다.
  ok('#G81c 매입가는 주소(stockChartUrl)에 싣지 않는다', !/holding|avg/i.test(stripComments(CMOD.slice(CMOD.indexOf('export function stockChartUrl'), CMOD.indexOf('export function chartPeriodFromWatch')))));
  ok('#G82 비교 종목·기간은 주소에만 남긴다(replaceState + 공용 URL 함수)',
    /window\.history\.replaceState\(null, '', stockChartUrl\(\{/.test(CW));

  // ── 미니차트 클릭 배선 ──
  ok('#G83 미니차트는 버튼 안에 있고 클릭하면 openChartWindow(s, q)',
    /onClick=\{\(\) => openChartWindow\(s, q\)\}[\s\S]{0,700}?<Sparkline points=\{v\.points \|\| \[\]\} rate=\{v\.rate\} avgs=\{holdAvgs\(hold\)\} marks=\{tm\} \/>\s*\n\s*<\/button>/.test(P));
  {
    const m = P.match(/const openChartWindow = \(s, q\) => \{[\s\S]*?\n  \};/);
    const body = m ? m[0] : '';
    // ⚠️ features 인자 금지(크롬이 '팝업'으로 열어 주소창이 사라진다) · 이름 = 종목마다 하나.
    ok('#G84 window.open(공용 URL, 종목별 이름) 2인자 · 이미 열렸으면 앞으로만 · 차단은 패널 안에 알린다',
      /const name = stockChartWindowName\(s\.code\);/.test(body)
      && /window\.open\(stockChartUrl\(\{[\s\S]*?\}\), name\);/.test(body)
      && /if \(existing && !existing\.closed\) \{ try \{ existing\.focus\(\); \} catch \{\} return; \}/.test(body)
      && /if \(!w\) \{ setChartBlocked\(true\); return; \}/.test(body)
      && /\{chartBlocked && \(/.test(P));
    ok('#G84b 팝업 기간을 차트 기간으로 넘긴다(1일 → 1개월)', /period: chartPeriodFromWatch\(period\), customStart, customEnd,/.test(body));
  }

  // ── 차트 렌더 ──
  // ⚠️ 종목 코드를 선 dataKey로 쓰면 'BRK.B'의 점이 recharts 경로로 해석돼 선이 사라진다.
  ok('#G85b 마우스 위치 값마다 가로줄 + 점 + 눈금 쪽 값 표시(수익률·종가 모드 모두) · 구간 선택 중엔 끔',
    /const hoverLevels = !hover \|\| dim \? \[\] : shown\.flatMap\(/.test(CW) && /row\[mode === 'pct' \? s\.key : `px:\$\{s\.key\}`\]/.test(CW)
    && /<ReferenceLine key=\{`hl-\$\{h\.key\}`\} y=\{h\.v\} yAxisId=\{h\.axisId\}/.test(CW) && /<ReferenceDot key=\{`hd-\$\{h\.key\}`\} x=\{hover\} y=\{h\.v\} yAxisId=\{h\.axisId\}/.test(CW)
    && /position: h\.axisId === RIGHT_AXIS \? 'right' : 'left'/.test(CW) && /ReferenceLine, ReferenceDot, Tooltip as RechartsTooltip(?:, [A-Za-z, ]+)? \} from 'recharts';/.test(CW));
  // ⚠️ 종가 보기도 비교 종목을 함께 그린다(사용자 요청 2026-10-30 — 옛 '기준 종목만'(series.slice(0, 1)) 금지).
  //    통화가 다른 종목(원화 ↔ 달러)은 오른쪽 눈금 — 선·매입가 선·호버 선/점이 모두 자기 시리즈의 yAxisId를 따라가야
  //    한 종목의 점선·호버 점이 남의 눈금 높이에 찍히지 않는다.
  ok('#G85c 종가 보기도 모든 종목 · 통화 다르면 오른쪽 눈금(RIGHT_AXIS) · 선·매입가 선이 시리즈 눈금을 따른다',
    !/series\.slice\(0, 1\)/.test(CW)
    && /const shown = series\.map\(\(s\) => \(\{ \.\.\.s, axisId: mode === 'price' && isUsd\(s\.market\) !== isUsd\(main\.market\) \? RIGHT_AXIS : 0 \}\)\);/.test(CW)
    && /\{rightS && \(\s*\n\s*<YAxis yAxisId=\{RIGHT_AXIS\} orientation="right"[^\n]*fmtWatchPrice\(rightS\.market, v\)/.test(CW)
    && /dataKey=\{mode === 'pct' \? s\.key : `px:\$\{s\.key\}`\}\s*\n\s*yAxisId=\{s\.axisId\}/.test(CW)
    && /<ReferenceLine key=\{l\.key\} y=\{l\.v\} yAxisId=\{l\.s\.axisId\}/.test(CW));
  ok('#G85 선 dataKey 는 시리즈 키(s0…) — 종목 코드 금지', /const seriesKey = \(i\) => `s\$\{i\}`;/.test(CW)
    && /dataKey=\{mode === 'pct' \? s\.key : `px:\$\{s\.key\}`\}/.test(CW));
  {
    const iLine = CW.indexOf('<Line');
    const iDim = CW.indexOf('dim?.before && <ReferenceArea');
    ok('#G86 딤 3밴드는 선보다 뒤에 선언 · ifOverflow="hidden" · CHART_SELECTION 토큰',
      iLine > 0 && iDim > iLine
      && (CW.match(/<ReferenceArea [^>]*fill=\{CHART_SELECTION\.[a-zA-Z]+\}[^>]*ifOverflow="hidden"/g) || []).length === 3
      && /fill=\{CHART_SELECTION\.dimFill\}/.test(CW) && /stroke=\{CHART_SELECTION\.windowStroke\}/.test(CW));
  }
  ok('#G87 구간 선택은 ref 정본 + 공용 상태 전이(chartSelStep) + window mouseup/blur 마무리',
    /const selRef = useRef\(EMPTY_CHART_SEL\);/.test(CW)
    && /const next = chartSelStep\(selRef\.current, ev\);\s*\n\s*if \(next === selRef\.current\) return;/.test(CW)
    && /window\.addEventListener\('mouseup', up\);/.test(CW) && /window\.addEventListener\('blur', blur\);/.test(CW)
    && /const up = \(e\) => step\(\{ type: 'up', second: isSecond\(e\) \}\);/.test(CW));
  ok('#G87b 기간을 바꾸면 선택 구간·시작점을 지운다(낡은 구간 잔존 방지)',
    /step\(\{ type: 'clear' \}\);\s*\n\s*\}, \[view\.period, view\.customStart, view\.customEnd\]\);/.test(CW));
  // ── 더블클릭 시작점 고정(사용자 요청 2026-10 — 수익률 차트와 같은 제스처) ──
  ok('#G87c 차트에 더블클릭·mouseup 배선(onDoubleClick은 툴팁이 있어야 바인딩된다)',
    /onMouseUp=\{onUp\} onDoubleClick=\{onDouble\}/.test(CW) && /<RechartsTooltip content=\{\(\) => null\}/.test(CW)
    && /const onDouble = \(e\) => step\(\{ type: 'dbl', label: e\?\.activeLabel \|\| '' \}\);/.test(CW));
  ok('#G87d 더블클릭의 두 번째 클릭은 down·up 모두 무시(detail ≥ 2)',
    /const isSecond = \(ev\) => !!ev && ev\.detail >= 2;/.test(CW)
    && /const onDown = \(e, ev\) => step\(\{ type: 'down', label: e\?\.activeLabel \|\| '', second: isSecond\(ev\) \}\);/.test(CW)
    && /const onUp = \(e, ev\) => step\(\{ type: 'up', second: isSecond\(ev\) \}\);/.test(CW));
  ok('#G87e 이동은 버튼 상태를 넘겨 공용 전이에 맡긴다(자가치유·미리보기 판정은 chartSelStep)',
    /step\(\{ type: 'move', label, buttons: ev \? ev\.buttons : undefined \}\);/.test(CW));
  {
    const iWin = CW.indexOf('{dim && <ReferenceArea x1={dim.start}');
    const iAnc = CW.indexOf('x={sel.anchor}');
    const anc = iAnc > 0 ? CW.slice(iAnc, CW.indexOf('/>', iAnc)) : '';
    ok('#G87f 시작점 선 — 딤·선택창보다 뒤 · ifOverflow="hidden" · CHART_SELECTION 앵커 토큰',
      iWin > 0 && iAnc > iWin && /ifOverflow="hidden"/.test(anc)
      && /stroke=\{CHART_SELECTION\.anchorStroke\}/.test(anc) && /strokeDasharray=\{CHART_SELECTION\.anchorDash\}/.test(anc));
  }
  // 사용자 요청 2026-12-16: 쓰는 데 필요 없는 설명은 숨긴다 — 평소 사용법·계산 방법은 머리의 ⓘ 도움말 안, 구간을 고르는 중에만 짧은 안내.
  ok('#G87g 사용법(드래그·더블클릭)은 ⓘ 도움말 안 · 고르는 중에만 짧은 안내 · 늘 보이던 긴 각주 없음',
    /onClick=\{\(\) => setShowInfo\(\(v\) => !v\)\}/.test(CW) && /\{showInfo && \(/.test(CW)
    && CW.includes('더블클릭으로 시작점 고정 후 끝점 클릭')
    && /\{rows\.length > 1 && \(sel\.anchor \|\| dim\) && \(/.test(CW)
    && !CW.includes('이 창은 아무것도 저장하지 않습니다'));
  ok('#G88 가격 표기는 팝업과 공유(fmtWatchPrice)', /const fmtPrice = fmtWatchPrice;/.test(P) && /fmtWatchPrice\(/.test(CW)
    && /export const fmtWatchPrice = /.test(QUOTE));

  // ── 분배금 열 ──
  // ⚠️ 접힌 칸도 헤더·행 **양쪽**에 같은 폭으로 — 한쪽만 있으면 현재가 열이 어긋난다.
  eq('#G89 접힌 칸(DIV_TOGGLE_W)은 헤더·행 2곳', (P.match(/style=\{\{ width: DIV_TOGGLE_W \}\}/g) || []).length, 2);
  eq('#G89b 펼친 칸(DIV_COL_W)도 헤더·행 2곳', (P.match(/style=\{\{ width: DIV_COL_W \}\}/g) || []).length, 2);
  ok('#G90 펼치기/접기는 보기 상태(patchView)로 — Drive 저장 대상', /const toggleDiv = \(\) => patchView\(\(v\) => \(\{ showDiv: !v\.showDiv \}\)\);/.test(P)
    // 3 = PC 머리글(펼침·접힘) + PC 줄의 접힌 칸 · 1 = 휴대폰 한 줄 머리(compact — 2026-12-16)
    && (P.match(/onClick=\{toggleDiv\}/g) || []).length === 4);
  ok('#G91 분배금 조회는 열을 펼쳤을 때만(effect 게이트)', /if \(!open \|\| !activeGroup \|\| !showDiv\) return;\s*\n\s*\(activeGroup\.stocks \|\| \[\]\)\.forEach\(\(s\) => loadDividend\(s\)\);/.test(P));
  ok('#G92 분배금 결과는 팝업 로컬(divMap)에만 — 계좌 분배 이력에 쓰지 않는다', /setDivMap\(\(p\) => \(\{ \.\.\.p, \[stock\.code\]: r \}\)\);/.test(P)
    && !/dividendHistory|actualDividend/.test(P));
  ok('#G93 헤더는 종목 1개부터(분배금 토글이 헤더에 있다)', /\{activeStocks\.length >= 1 && \(/.test(P));
  // ⚠️ 상태를 뭉뚱그리지 않는다 — '기록 없음'·'조회 실패'·'펀드 미지원'은 사용자가 할 일이 다르다.
  ok('#G94 분배금 칸 상태 구분(조회 중 · 실패 · 펀드 · 없음 · 연간 · 최근 1회)',
    ["line1: '…'", "line2: '조회 실패'", "d.status === 'unsupported'", "line1: '없음'", "d.kind === 'annual'", '연환산 아님'].every((t) => P.includes(t)));
  ok('#G95 분배금 조회 경로: 펀드 미지원 · 국내 ETF 이력 → 일반 주식 연간 요약 · 해외 야후(공용 파서)',
    /if \(market === 'fund'\) return \{ status: 'unsupported' \};/.test(QUOTE)
    && /pickYahooDividend, 10000\)/.test(QUOTE)
    && QUOTE.indexOf('pickNaverDividend);') > 0 && QUOTE.indexOf('pickNaverDividend);') < QUOTE.indexOf('pickNaverAnnualDividend);'));
}

// ── 보유 종목 매입가 가로선(사용자 요청 2026-10-30) — 앱 탭 → 관심종목(팝업·창) → 종목 차트 창, 읽기만 ──
{
  const CHART = src('src/components/StockChartWindow.tsx');
  const P = stripComments(POPUP);
  const CW = stripComments(CHART);
  const A = stripComments(APP);
  const WN = stripComments(WIN);
  // ⚠️ 매입가 계산은 buildHoldings 한 곳 — 화면마다 따로 나누면 표의 구매단가와 선이 갈린다.
  ok('#G96 앱은 portfolios 로 buildHoldings 를 한 번 계산하고, STATE 로드 전에는 null(모름)',
    /import \{ buildHoldings, buildTradeMarks \} from '\.\/watchlistChart';/.test(APP)
    && /\(ledgerDataState === 'ready' \? JSON\.stringify\(buildHoldings\(portfolios\)\) : ''\)/.test(A)
    && /\[portfolios, ledgerDataState\]/.test(A));
  ok('#G96b 인앱 팝업에 holdings 를 넘기고, 관심종목 창 live 메시지에도 싣는다',
    /holdings=\{watchHoldings\}/.test(A) && /type: 'watchlist:live'[^}]*holdings: watchHoldings, trades: watchTrades \}\);/.test(A));
  ok('#G96c 관심종목 창은 받은 holdings 를 정규화해 팝업에 넘기고, null 이면 기존 값을 지킨다',
    /const h = normalizeHoldings\(d\.holdings\);\s*\n\s*if \(h\) setHoldings\(h\);/.test(WN) && /holdings=\{holdings\}/.test(WN)
    && /import \{ normalizeHoldings, normalizeTradeMarks \} from '\.\.\/watchlistChart';/.test(WIN));
  // ⚠️ 응답자는 팝업 컴포넌트 하나 — 앱 탭(인앱 팝업)과 관심종목 창 어느 쪽에서 연 차트 창이든 그 opener가 답한다.
  //    if (!open) return null 보다 **앞**의 effect라 팝업을 닫아도 살아 있어야 한다.
  {
    const iResp = P.indexOf("d.type !== 'stockchart:ping'");
    const iNull = P.indexOf('if (!open) return null;');
    // 찾기용 카탈로그(holdingCatalog — 매입가·수량 없음, 2026-11-01)는 함께 싣되, 매입가는 여전히 물어본 종목 몫만.
    ok('#G97 팝업이 stockchart:ping 에 같은 출처 검사 후 물어본 종목 몫만(pickHoldings) + 찾기용 카탈로그로 답한다 · 모르면 null',
      iResp > 0 && iNull > iResp
      && /e\.source\.postMessage\(\{ type: 'stockchart:holdings', holdings: h \? pickHoldings\(h, d\.codes\) : null, catalog: h \? holdingCatalog\(h\) : null, trades: t \? pickTradeMarks\(t, d\.codes\) : null \}, window\.location\.origin\);/.test(P)
      && /const onMsg = \(e\) => \{\s*\n\s*if \(e\.origin !== window\.location\.origin\) return;\s*\n\s*const d = e\.data;\s*\n\s*if \(!d \|\| typeof d !== 'object' \|\| d\.type !== 'stockchart:ping'/.test(P));
  }
  // ⚠️ 계좌마다 한 선(사용자 요청 2026-10-30) — 합산 매입가 하나로 긋던 옛 방식(avg=)으로 되돌리지 말 것.
  ok('#G98 미니차트 매입가 = 계좌마다 한 선(holdingsFor → holdAvgs) · 전 계좌 매입가로 holdingLayout(40%) 눈금/가장자리 결정',
    /const hold = holdingsFor\(holdings, s\.code, s\.market\);/.test(P)
    && /const holdAvgs = \(hold\) => hold\.map\(\(h\) => \(\{ v: h\.avg, color: HOLD_COLOR \}\)\);/.test(P)
    && /<Sparkline points=\{v\.points \|\| \[\]\} rate=\{v\.rate\} avgs=\{holdAvgs\(hold\)\} marks=\{tm\} \/>/.test(P)
    && /holdingLayout\(min, max, lv\.map\(\(a\) => a\.v\), 0\.4\)/.test(P)
    && !/<Sparkline[^>]*\savg=/.test(P));
  ok('#G99 차트 창 매입가 선 — 계좌마다(holdingsFor) · 수익률 보기는 holdingPct · 눈금마다 holdingLayout(40% — 미니차트와 같은 규칙)',
    /hold: holdingsFor\(holdings, s\.code, s\.market\),/.test(CW)
    && /const v = mode === 'pct' \? holdingPct\(h\.avg, base\) : h\.avg;/.test(CW)
    && /if \(s\.axisId !== ax\) continue;/.test(CW)
    && /holdingLayout\([^;]*avgLines\.map\(\(l\) => \(l\.s\.axisId === ax \? l\.v : NaN\)\), 0\.4\)/.test(CW)
    && /avgLines\.forEach\(\(l, i\) => \{ if \(l\.s\.axisId === ax\) pins\[i\] = lay\.pins\[i\]; \}\);/.test(CW));
  // ⚠️ 눈금을 넓히는 선(extendDomain)은 holdingLayout이 받아들인 것만 — 먼 매입가까지 넓히면 시세가 납작해진다.
  ok('#G99b 눈금 안 선만 ReferenceLine(extendDomain), 범위 밖은 가장자리 표시',
    /\{avgLines\.map\(\(l, i\) => avgLayout\.pins\[i\] === '' && \(\s*\n\s*<ReferenceLine key=\{l\.key\} y=\{l\.v\}[^>]*ifOverflow="extendDomain"/.test(CW)
    && /avgLines\.some\(\(l, i\) => avgLayout\.pins\[i\] === pin\)/.test(CW));
  {
    const iLine = CW.indexOf('<Line');
    const iAvg = CW.indexOf('avgLines.map((l, i) => avgLayout.pins[i]');
    ok('#G99c 매입가 선은 시세 선보다 뒤에 선언(태그가 위에 보인다)', iLine > 0 && iAvg > iLine);
  }
  // ── 계좌 수익률 차트의 비교 종목 매입가 점선(사용자 요청 2026-11-13) — 이 계좌 보유분 · 계산은 compAvgLines 한 곳 ──
  {
    const PCraw = src('src/components/PortfolioChart.tsx');
    const PC = stripComments(PCraw);
    const CU = stripComments(src('src/chartUtils.tsx'));
    ok('#G99d 앱은 이 계좌(activePortfolio)만 buildHoldings 해 계좌 차트에 넘긴다(TEST 계좌도 자기 차트엔 긋는다)',
      /const activeHoldings = useMemo\(\s*\n\s*\(\) => \(activePortfolio \? buildHoldings\(\[\{ \.\.\.activePortfolio, isTest: false \}\]\) : \{\}\),\s*\n\s*\[activePortfolio\],/.test(A)
      && /<PortfolioChart[\s\S]*?compHoldings=\{activeHoldings\}[\s\S]*?\/>/.test(A));
    ok('#G99e 계좌 차트 — compAvgLines(차트 행·비교 종목·이 계좌 보유분·해외면 us) · 비교 종목 선과 같은 표시 조건',
      /import \{ compAvgLines, compTradeDots, rowExtremes \} from '\.\.\/watchlistChart';/.test(PCraw)
      && /const avgLines = showCompLines \? compAvgLines\(finalChartData, compStocks, compHoldings, isOverseas \? 'us' : 'kr', leftLevelKeys\) : \[\];/.test(PC)
      && /\{showCompLines && compStocks\.map\(\(comp, idx\) =>/.test(PC)
      && /\.\.\.\(showCompLines \? compStocks\.map\(\(c, i\) => \(c\.active \? `comp\$\{i \+ 1\}Rate` : ''\)\)\.filter\(Boolean\) : \[\]\),/.test(PC));
    ok('#G99f 계좌 차트 — 눈금 안 선만 ReferenceLine(extendDomain) + 태그 · 범위 밖은 가장자리 표시',
      /\{avgLines\.map\(\(l\) => l\.pin === '' && \(\s*\n\s*<ReferenceLine key=\{`avg-\$\{l\.idx\}`\} yAxisId="left" y=\{l\.v\}[^>]*ifOverflow="extendDomain"\s*\n\s*label=\{\(\{ viewBox \}\) => <AvgTag viewBox=\{viewBox\} text=\{avgText\(l\)\} color=\{avgColor\(l\)\} \/>\} \/>/.test(PC)
      && /avgLines\.some\(\(l\) => l\.pin === pin\)/.test(PC));
    const iComp = PC.indexOf('dataKey={`comp${idx + 1}Rate`}');
    const iAvgL = PC.indexOf('avgLines.map((l) => l.pin');
    const iDim = PC.indexOf('CHART_SELECTION.dimFill');
    ok('#G99g 계좌 차트 — 매입가 선은 비교 종목 선 뒤 · 구간 선택 딤 앞(paint 순서 = 선언 순서)', iComp > 0 && iAvgL > iComp && iDim > iAvgL);
    // ⚠️ 태그·겹침 풀기는 chartUtils 한 곳 — 두 차트가 각자 사본을 들면 한쪽만 고쳐진다.
    ok('#G99h 태그(AvgTag)·겹침 풀기(stackAvgTags)는 chartUtils가 export · 두 차트가 import하고 사본이 없다',
      /export function AvgTag\(/.test(CU) && /export function stackAvgTags\(/.test(CU)
      && /import \{ AvgTag, stackAvgTags \} from '\.\.\/chartUtils';/.test(CHART)
      && /import \{ extractLinkLabel, AvgTag, stackAvgTags \} from '\.\.\/chartUtils';/.test(PCraw)
      && !/function (AvgTag|stackAvgTags)\(/.test(CW) && !/function (AvgTag|stackAvgTags)\(/.test(PC));
    ok('#G99i 계좌 차트 — 차트 상자(ref)에서 MutationObserver로 태그 겹침을 푼다',
      /ref=\{chartBoxRef\}/.test(PC) && /const mo = new MutationObserver\(\(\) => stackAvgTags\(box\)\);/.test(PC));
  }
  // ── 자동 '보유종목' 그룹(사용자 요청 2026-10-30) — 전체 계좌 종목, 같은 종목은 계좌마다 한 줄 ──
  // ⚠️ 가상 그룹은 **화면에만** — 저장 그룹(watchlistGroups)에 들어가면 판 종목이 관심종목에 낡은 사본으로 남는다.
  ok('#G104 보유종목 = holdingWatchStocks(holdings)로 화면에만 끼운 auto·virtual 그룹 · 사이드바/빈 화면 판정은 shownGroups',
    /const holdStocks = useMemo\(\(\) => holdingWatchStocks\(holdings\), \[holdings\]\);/.test(P)
    && /const real = list\.filter\(\(g\) => g && g\.id !== HOLD_ID\);/.test(P)
    && /const vg = \{ id: HOLD_ID, name: HOLD_NAME, auto: true, virtual: true, stocks: holdStocks \};/.test(P)
    && /const activeGroup = shownGroups\.find\(/.test(P)
    && /\{shownGroups\.map\(\(g\) => \{/.test(P) && /\{shownGroups\.length === 0 \? \(/.test(P)
    && /const HOLD_ID = WATCH_HOLD_ID;/.test(P)
    && /\{s\.virtual \? \(\s*\n\s*<span[^>]*\n?[^>]*>\s*\n\s*\{s\.accts\.join\(' · '\)\}/.test(P)
    && !/updateGroups\([^;]*(shownGroups|holdStocks|HOLD_ID)/.test(P));
  // 보유종목은 포트폴리오에서 사고팔면 줄이 바뀐다 — 조회 effect 4곳이 그 코드 목록에도 다시 돈다(수동 그룹은 '' 고정).
  ok('#G105 보유종목은 코드 목록이 바뀌면 다시 조회(activeCodesKey — 조회 effect 4곳) · 수동 그룹은 트리거 없음',
    (P.match(/, activeCodesKey\]\);/g) || []).length === 4
    && /const activeCodesKey = isHoldGroup \? activeGroup\.stocks\.map\(\(s\) => `\$\{s\.code\}:\$\{s\.market\}`\)\.join\(','\) : '';/.test(P)
    && /\}, \[open, activeGroup\?\.id, activeCodesKey\]\);/.test(P));
  ok('#G106 보유종목 줄은 쓰기 경로 없음 — 삭제·시장 보정 숨김 · 종목명 캐시·코드 복원 안 함',
    /\{!readOnly && !s\.virtual && \(\s*\n\s*<button\s*\n\s*onClick=\{\(\) => removeStock\(s\.id\)\}/.test(P)
    && /\{!readOnly && !s\.virtual && \(\['kr', 'us', 'fund'\]\)\.map/.test(P)
    && /if \(d\.name && d\.name !== stock\.name && !stock\.virtual\) \{/.test(P));
  // ⚠️ 매입가 보기(사용자 요청 2026-11-01): 기본 = 계좌마다 한 줄(2026-10-30 요청 그대로) · [통합] = 전 계좌 평균(holdingAvg) 한 줄.
  //    선·머리글·칩이 **같은 보기(holdShown)**를 따라야 한다 — 한 곳만 s.hold로 남으면 선은 통합인데 머리글은 계좌별로 갈린다.
  ok('#G107 차트 창 — 매입가 기본은 계좌마다(무늬 다름) · [통합]은 holdingAvg 한 줄 · 선·머리글·칩이 모두 holdShown',
    /const \[avgMode, setAvgMode\] = useState\('acct'\);/.test(CW)
    && /if \(avgMode !== 'sum' \|\| hold\.length < 2\) return hold;\s*\n\s*const a = holdingAvg\(hold\);/.test(CW)
    && /\.map\(\(s\) => \(\{ \.\.\.s, holdShown: holdLines\(s\.hold, avgMode\) \}\)\), \[[^\]]*\bavgMode, trades\]\);/.test(CW)
    && /return s\.holdShown\.map\(\(h, j\) => \{/.test(CW) && !/return s\.hold\.map\(/.test(CW)
    && /\{mainS\.holdShown\.map\(\(h, j\) => \{/.test(CW) && !/\{mainS\.hold\.map\(/.test(CW)
    && /s\.holdShown\.slice\(0, 3\)\.map\(\(h\) => fmtAvg\(s\.market, h\.avg\)\)\.join\(' \/ '\)/.test(CW)
    && /dash: AVG_DASHES\[j % AVG_DASHES\.length\]/.test(CW) && /strokeDasharray=\{l\.dash\}/.test(CW)
    && /\{holdMulti && \[\['acct', '계좌별'/.test(CW) && /onClick=\{\(\) => setAvgMode\(m\)\}/.test(CW));
  // ── 비교 종목 찾기(사용자 요청 2026-11-01) — 이름 일부·초성·코드 · 계좌 → 종목 계층 · 코드 직접 입력 ──
  ok('#G108 차트 창은 답의 catalog 를 정규화해 메모리에만 둔다(holdings 가 null 이면 둘 다 지킨다)',
    /const h = normalizeHoldings\(d\.holdings\);\s*\n\s*if \(!h\) return;[^\n]*\n[^\n]*\n\s*const cat = normalizeHoldingCatalog\(d\.catalog\);\s*\n\s*if \(cat\) setCatalog\(/.test(CW)
    && /const \[catalog, setCatalog\] = useState\(null\);/.test(CW));
  ok('#G108b 찾기 칸 = CompPicker(카탈로그 검색 searchHoldingCatalog · 계좌 계층 catalogAccounts) · 코드 입력은 addCode',
    /<CompPicker catalog=\{catalog\} has=\{inChart\} onPick=\{pickComp\} onCode=\{addCode\} onMsg=\{setInputMsg\} \/>/.test(CW)
    && /searchHoldingCatalog\(catalog \|\| \[\], q, 40\)/.test(CW) && /catalogAccounts\(catalog \|\| \[\]\)/.test(CW)
    && /\{curAcct\.items\.map\(\(it, i\) => itemRow\(it, i, false\)\)\}/.test(CW)
    && /import \{[^}]*\bList\b[^}]*\bChevronRight\b[^}]*\} from 'lucide-react';/.test(CHART)
    && /holdingKey, normalizeHoldingCatalog, searchHoldingCatalog, catalogAccounts, krCodeWithZeros,/.test(CHART));
  // ⚠️ 한글 조합 중 Enter는 조합 끝 Enter가 한 번 더 온다(브라우저마다) — 무시하지 않으면 같은 종목이 두 번 들어가려 한다.
  ok('#G108c 한글 조합 중 Enter 무시 · 보유 종목은 포트폴리오 행의 시장으로 추가(코드로 추정하지 않는다)',
    /if \(e\.nativeEvent && e\.nativeEvent\.isComposing\) return;/.test(CW)
    && /setComps\(\(p\) => \[\.\.\.p, \{ code: it\.code, market: it\.mk, name: it\.name \|\| '' \}\]\);/.test(CW)
    && /const inChart = \(code\) => \{ const k = holdingKey\(code\); return !!k && all\.some\(\(s\) => holdingKey\(s\.code\) === k\); \};/.test(CW));
}

// ── 앞자리 0이 빠진 국내 코드 복원(사용자 신고 2026-10-30 — 0241D0 이 241D0 으로 들어가 조회 실패) ──
// 네 입구(관심종목 · 종목 차트 창 · 포트폴리오 테이블 · 수익률 차트 비교종목)가 같은 후보 함수로 국내 6자리를 다시 묻고,
// **조회가 맞을 때만** 코드를 고친다(5자 미래에셋 펀드 코드가 있어 확인 없이 바꾸면 안 된다).
{
  const CHART = src('src/components/StockChartWindow.tsx');
  const SD = src('src/hooks/useStockData.ts');
  const P = stripComments(POPUP);
  const CW = stripComments(CHART);
  const SDc = stripComments(SD);
  ok('#G100 관심종목: 조회 실패 시 krCodeWithZeros 후보를 국내로 다시 묻고 맞으면 행을 고친다(해외 판정은 후보 먼저)',
    /krCodeWithZeros, holdingWatchStocks, pickTradeMarks,\r?\n\s*tradeMarksFor, sparkTradeMarks,\r?\n\} from '\.\.\/watchlistChart';/.test(POPUP)
    && /const zero = readOnly \|\| stock\.virtual \? '' : krCodeWithZeros\(stock\.code\);/.test(P)
    && /if \(zero && stock\.market === 'us'\) \{\s*\n\s*const dz = await fetchWatchQuote\('kr', zero\);\s*\n\s*if \(dz\) \{ repairStockCode\(stock, zero, dz\); return; \}/.test(P)
    && /if \(!d && zero && stock\.market !== 'us'\) \{\s*\n\s*const dz = await fetchWatchQuote\('kr', zero\);\s*\n\s*if \(dz\) \{ repairStockCode\(stock, zero, dz\); return; \}/.test(P));
  ok('#G100b 관심종목: 고친 코드가 그룹에 이미 있으면 고장 난 행을 지운다 · 시장은 국내로',
    /const dup = arr\.some\(\(s\) => s\.id !== stock\.id && \(s\.code \|\| ''\)\.toUpperCase\(\) === code\);/.test(P)
    && /stocks: dup \? arr\.filter\(\(s\) => s\.id !== stock\.id\)/.test(P) && /\{ \.\.\.s, code, market: 'kr', name: fixed\.name \}/.test(P));
  ok('#G100c 관심종목·차트 창: 국내 코드는 대문자로 추가한다',
    /const code = detectMarket\(raw\) === 'kr' \? raw\.toUpperCase\(\) : raw;/.test(P)
    && /const c = detectMarket\(c0\) === 'kr' \? c0\.toUpperCase\(\) : c0;/.test(CW));
  ok('#AN7 휴대폰 비교 차트(시안 C): 좁은 화면이면 phoneView · 카드 = chartAnalysis · 고른 종목만 분석 표시 · PC 화면은 같은 조각 그대로',
    /const PHONE_MQ = '\(max-width: 640px\)';/.test(CW) && /if \(narrow\) return phoneView;/.test(CW)
    && /const anMap = useMemo\(\(\) => Object\.fromEntries\(series\.map\(\(s\) => \[s\.key, chartAnalysis\(s\.win\)\]\)\), \[series\]\);/.test(CW)
    && /const fs = narrow \? /.test(CW) && /\{chipsBar\}[\s\S]*\{periodBtns\}[\s\S]*\{viewCtrls\}[\s\S]*\{maBar\}[\s\S]*\{infoBar\}[\s\S]*\{chartBox\}/.test(CW)
    && /\}, \[narrow\]\);/.test(CW));
  ok('#G101 종목 차트 창: 종가 이력 조회 실패 시 국내 6자리로 다시 받고 맞으면 종목 코드를 고친다(겹치면 비교 종목을 뺀다)',
    /krCodeWithZeros,(?: chartAnalysis, pairExtremes, pctFrom, extremeRest,)?\r?\n\} from '\.\.\/watchlistChart';/.test(CHART)
    && /const zero = krCodeWithZeros\(s\.code\);/.test(CW) && /const p2 = await fetchWatchDaily\('kr', zero, from \|\| undefined\);/.test(CW)
    && /if \(isMain\) setMain\(\(m\) => \(m\.code === s\.code \? \{ \.\.\.m, code: zero, market: 'kr' \} : m\)\);/.test(CW)
    && /setComps\(\(p\) => p\.filter\(\(c\) => c\.code !== s\.code\)\);/.test(CW));
  ok('#G102 포트폴리오 테이블(국내): 6자 미만·소문자 코드는 6자·대문자로 조회하고 맞으면 칸의 코드를 고친다',
    /import \{ krCodeWithZeros \} from '\.\.\/watchlistChart';/.test(SD)
    && /const fixed = zero \|\| \(isKoreanCode\(upper\) \? upper : ''\);/.test(SDc)
    && /\{ \.\.\.p, code: fixed, name: dz\.name, currentPrice: dz\.price, changeRate: dz\.changeRate \}/.test(SDc));
  ok('#G103 수익률 차트 비교종목: 후보를 국내로 먼저 묻고 맞으면 칩 코드를 고쳐 같은 함수를 다시 탄다',
    /patchComp\(index, code, \{ code: zero, name: dz\.name \|\| zero \}\);\s*\n\s*return handleCompStockBlur\(index, zero\);/.test(SDc));
}

// ── 이동평균선 배선(사용자 요청 2026-11-05) ──
// 계산은 watchlistChart(#M1~#M13)가 정본이고, 여기서는 창이 그 함수를 **같은 구간·같은 종가**로 부르는지,
// 대상 종목만 앞 종가를 더 받는지, 시세 선 밑에 그리는지, 상태를 주소에만 남기는지를 잰다.
{
  const CHART = src('src/components/StockChartWindow.tsx');
  const CW = stripComments(CHART);
  ok('#G109 이평선 함수·아이콘 import(사용부와 함께)',
    /  MA_PRESETS, MA_MIN, MA_MAX, MAX_MA_LINES, MA_DEFAULT, maSelFromPeriods, maSlots, toggleMaSel, maColor, maFetchFrom, movingAverage, withMaRows,\r?\n/.test(CHART)
    && /import \{[^}]*\bActivity\b[^}]*\} from 'lucide-react';/.test(CHART) && /<Activity size=\{11\} \/> 이평선/.test(CW));
  ok('#G109b 이평선 = 대상 종목의 전체 종가 + 시세 선과 같은 구간(win) · 차트 행에 합친다',
    /pts: movingAverage\(dailyMap\[maS\.code\], maS\.win, m\.n\),/.test(CW) && /key: `ma\$\{m\.n\}`, n: m\.n, color: maColor\(m\.c\), win: maS\.win,/.test(CW)
    && /const rows = useMemo\(\(\) => withMaRows\(baseRows, maLines\), \[baseRows, maLines\]\);/.test(CW)
    && /const baseRows = useMemo\(\(\) => buildChartRows\(series\.map\(\(s\) => \(\{ key: s\.key, win: s\.win \}\)\)\), \[series\]\);/.test(CW));
  ok('#G109c 대상 종목만 가장 긴 이평선만큼 앞 종가를 더 받는다(자동 조회·새로고침 둘 다)',
    /const maFrom = maFetchFrom\(needFrom, maMax\);/.test(CW)
    && (CW.match(/loadDaily\(s, s\.code === maCode \? maFrom : needFrom/g) || []).length === 2
    && /\}, \[all, needFrom, maFrom, maCode, loadDaily\]\);/.test(CW));
  ok('#G109d 이평선은 시세 선보다 먼저 선언(시세 선이 위) · 대상 종목 눈금 · 같은 보기 키(수익률/종가)',
    /\{maLines\.map\(\(m\) => \(\s*\n\s*<Line\s*\n\s*key=\{m\.key\}\s*\n\s*type="monotone"\s*\n\s*dataKey=\{mode === 'pct' \? m\.key : `px:\$\{m\.key\}`\}\s*\n\s*yAxisId=\{maAxis\}\s*\n\s*stroke=\{m\.color\}/.test(CW)
    && CW.indexOf('{maLines.map((m) => (') < CW.indexOf('{shown.map((s) => (\n                <Line'));
  ok('#G109e 이평선 상태(기간·보이기·대상)는 주소에만 — 없으면 기본값',
    /const ma = maSelFromPeriods\(p\.has\('ma'\) \? p\.get\('ma'\) : MA_DEFAULT\);/.test(CW)
    && /ma: maSlots\(maSel\), maOff: !showMa, maTarget,\s*\n\s*\}\)\);/.test(CW)
    && /\}, \[main, comps, view, maSel, showMa, maTarget\]\);/.test(CW));
  ok('#G109f 칩 켜고 끄기는 toggleMaSel(색 칸 유지) · 가득 차면 안내', /const next = toggleMaSel\(maSel, n\);\s*\n\s*if \(next === maSel\) \{ setMaMsg\(/.test(CW)
    && /onClick=\{\(\) => pickMa\(n\)\}/.test(CW));

  // ── 이평선 저장(사용자 요청 2026-11-06): 차트 창 → opener(관심종목) → 보기 상태(chartPrefs.watchlistView) ──
  // ⚠️ 차트 창은 사용자가 바꿀 때만 알린다 — effect에서 보내면 주소로 연 값(새로고침·다른 창)이 저장값을 덮는다.
  const P = stripComments(POPUP);
  ok('#G110 차트 창: 칩·직접 입력(pickMa)과 [이평선] 켜기/끄기(toggleMa)에서만 saveMa — effect에서 보내지 않는다',
    /setMaSel\(next\);\s*\n\s*setMaMsg\(''\);\s*\n\s*saveMa\(next, showMa\);\s*\n\s*return true;/.test(CW)
    && /const on = !showMa;\s*\n\s*setShowMa\(on\);\s*\n\s*setMaMsg\(''\);\s*\n\s*saveMa\(maSel, on\);/.test(CW)
    && /onClick=\{toggleMa\}/.test(CW) && (CW.match(/saveMa\(/g) || []).length === 2
    && !/useEffect\(\(\) => \{[^}]*saveMa\(/.test(CW));
  ok('#G110b 관심종목: 같은 출처의 stockchart:ma 만 받아 patchView(기간·정렬과 같은 저장 경로)로 넣는다',
    /d\.type !== 'stockchart:ma' \|\| !e\.source\) return;\s*\n\s*patchView\(\{ ma: d\.ma, maOff: d\.maOff === true \}\);/.test(P)
    && /\}, \[patchView\]\);/.test(P)
    && (P.match(/if \(e\.origin !== window\.location\.origin\) return;/g) || []).length >= 2);
  ok('#G110c 관심종목: 차트 창을 열 때 저장한 이평선을 주소로 넘긴다',
    /period: chartPeriodFromWatch\(period\), customStart, customEnd,\s*\n\s*ma: curView\.ma, maOff: curView\.maOff,/.test(P));
}
if (C && W) {
  // 보기 상태의 이평선 정리(watchlistGroups — import 0)와 차트 창의 정리(watchlistChart.normalizeMaPeriods)는
  // 같은 규칙이어야 한다 — 한쪽만 고치면 저장값과 화면이 갈린다. 무작위 배열로 대조한다.
  let rnd = 11;
  const r = () => { rnd = (rnd * 1103515245 + 12345) % 2147483648; return rnd / 2147483648; };
  const pool = [0, 1, 2, 3, 5, 10, 20, 60, 120, 150, 200, 399, 400, 401, -5, 2.5, '5', ' 20 ', '', 'x', null, undefined, true, false, NaN, 1e9];
  let bad = 0;
  for (let t = 0; t < 300; t++) {
    const arr = Array.from({ length: Math.floor(r() * 9) }, () => pool[Math.floor(r() * pool.length)]);
    if (JSON.stringify(W.normalizeWatchView({ ma: arr }).ma) !== JSON.stringify(C.normalizeMaPeriods(arr))) bad++;
  }
  eq('#M14 보기 상태의 이평선 정리 = 차트 창의 정리(무작위 300건)', bad, 0);
  eq('#M14b 저장 상한 = 차트 창 상한', W.normalizeWatchView({ ma: [2, 3, 4, 5, 6, 7, 8, 9] }).ma.length, C.MAX_MA_LINES);
}


// ── 보유 종목 매수·매도 표시(사용자 요청 2026-12-02 — M-STOCK 차트처럼 ▲ 매수 · ▼ 매도, 누르면 일자·수량·가격) ──
if (C) {
  // 0190G0 = 과표 계산기가 있는 종목(①만) · 069500 = 계산기가 없는 종목(②③) — 기록·수량은 둘이 같다
  const IT = (q, inv) => [{ type: 'stock', code: '0190G0', quantity: q, investAmount: inv }, { type: 'stock', code: '069500', quantity: q, investAmount: inv }];
  const PF = [{ name: '연금저축', accountType: 'pension', portfolio: [{ type: 'stock', code: '0190G0', quantity: 400, investAmount: 2400000 }, { type: 'stock', code: '069500', quantity: 280, investAmount: 2950000 }],
    taxBaseHistory: { '0190G0': { events: [{ date: '2026-11-04', change: 120, purchasePrice: 11512 }, { date: '2026-11-20', change: -50, sellPrice: 12000 }, { date: 'x', change: 9 }] },
      '069500': { events: [{ date: '2026-11-04', change: 0, taxBase: 100 }, { date: '', change: 5 }] } },
    holdingSnapshots: [
      { date: '2026-10-01', kind: 'baseline', items: IT(100, 1000000) },
      { date: '2026-11-04', kind: 'auto', items: IT(220, 2381440) },
      { date: '2026-11-10', kind: 'auto', items: IT(300, 3181440) },
      { date: '2026-11-15', kind: 'manual', items: IT(330, 3481440), trades: [{ k: 'stock|c:0190G0', side: 'buy', qty: 30, price: 10000 }, { k: 'stock|c:069500', side: 'buy', qty: 30, price: 10000 }] },
      { date: '2026-11-21', kind: 'auto', items: IT(280, 2950000), trades: [{ k: 'stock|c:069500', side: 'sell', qty: 50, price: 12000 }] },
    ] },
    { name: '해외', accountType: 'overseas', portfolio: [], holdingSnapshots: [{ date: '2026-11-01', items: [] }, { date: '2026-11-03', items: [{ type: 'stock', code: 'GPIQ', quantity: 3, investAmountUsd: 150 }] }] },
    { name: '삭제', deletedAt: '2026-11-01', portfolio: [], taxBaseHistory: { '0190G0': { events: [{ date: '2026-11-04', change: 5, purchasePrice: 1 }] } } },
    { name: '금', accountType: 'gold', portfolio: [], taxBaseHistory: { '0190G0': { events: [{ date: '2026-11-04', change: 5, purchasePrice: 1 }] } } }];
  const M = C.buildTradeMarks(PF);
  eq('#T1 과표 계산기가 있는 종목 = 계산기 매매만(매수 120주@11,512 · 매도 50주@12,000) — 자산검증 기록·기록 사이 수량 변화는 그리지 않는다(PC 계산기와 같게 — 사용자 확정 2026-12-14)',
    JSON.stringify(M['0190G0'].map(m => [m.d, m.side, m.qty, Math.round(m.px), !!m.est])),
    JSON.stringify([['2026-11-04', 'b', 120, 11512, false], ['2026-11-20', 's', 50, 12000, false]]));
  eq('#T1a 계산기가 없는 종목(과표만·일자 없는 행뿐) = 기록 사이 수량 변화(늘어난 투자금액 ÷ 늘어난 수량 · 기록일) + 자산검증 기록 · 기록 사이 −50은 기록 매도가 덮어 한 번',
    JSON.stringify(M['069500'].map(m => [m.d, m.side, m.qty, Math.round(m.px), !!m.est])),
    JSON.stringify([['2026-11-04', 'b', 120, 11512, true], ['2026-11-10', 'b', 80, 10000, true], ['2026-11-15', 'b', 30, 10000, false], ['2026-11-21', 's', 50, 12000, false]]));
  {
    // 사용자 사례(2026-12-14 — KODEX 반도체타겟위클리커버드콜): 11.24 매도 400주를 계좌 표에는 11.27에야 넣음 → 옛 규칙은 「11.27 매도 393주」·
    // 「11.22(일) 매수 100주」를 만들었다(PC 계산기엔 없어 지울 곳도 없음). 계산기 종목은 계산기 매매만.
    const it = (q, inv) => [{ type: 'stock', code: '0185J0', quantity: q, investAmount: inv }];
    const UC = [{ name: 'AI일반 증권', accountType: 'portfolio', portfolio: it(0, 0),
      taxBaseHistory: { '0185J0': { events: [{ date: '2026-11-10', change: 7, purchasePrice: 6000 }, { date: '2026-11-17', change: 20, purchasePrice: 6045 },
        { date: '2026-11-20', change: 100, purchasePrice: 5930 }, { date: '2026-11-23', change: 5, purchasePrice: 5875 }, { date: '2026-11-23', change: 268, purchasePrice: 5875 },
        { date: '2026-11-24', change: -400, sellPrice: 6160 }] } },
      holdingSnapshots: [
        { date: '2026-11-16', kind: 'auto', items: it(7, 42000) }, { date: '2026-11-18', kind: 'auto', items: it(27, 162900) },
        { date: '2026-11-21', kind: 'auto', items: it(27, 162900) }, { date: '2026-11-22', kind: 'auto', items: it(127, 755900) },
        { date: '2026-11-26', kind: 'auto', items: it(400, 2359775) }, { date: '2026-11-27', kind: 'auto', items: it(0, 0) },
      ] }];
    const UM = C.buildTradeMarks(UC)['0185J0'] || [];
    eq('#T1b 사용자 사례 — 계좌 표를 늦게 고친 날(11.22 일요일 · 11.27)에 없는 매매를 만들지 않는다 · 같은 날 두 매수는 한 깃발(273주)',
      JSON.stringify(UM.map(m => [m.d, m.side, m.qty, Math.round(m.px), !!m.est])),
      JSON.stringify([['2026-11-10', 'b', 7, 6000, false], ['2026-11-17', 'b', 20, 6045, false], ['2026-11-20', 'b', 100, 5930, false], ['2026-11-23', 'b', 273, 5875, false], ['2026-11-24', 's', 400, 6160, false]]));
    const noTax = C.buildTradeMarks([{ ...UC[0], taxBaseHistory: {} }])['0185J0'] || [];
    ok('#T1c 같은 기록이라도 계산기가 없으면 기록 사이 수량 변화(짐작)로 — 표를 고친 날짜에 est', noTax.length > 0 && noTax.every(m => m.est) && noTax.some(m => m.d === '2026-11-27' && m.side === 's' && m.qty === 400));
  }
  eq('#T2 첫 기록·baseline·manual(정정)은 수량 변화로 치지 않고 · 삭제 계좌·금현물 계좌는 빼고 · 해외는 USD', JSON.stringify([M['0190G0'].length, M['069500'].length, M.GPIQ.map(m => [m.cur, m.qty, m.px])]), JSON.stringify([2, 4, [['USD', 3, 50]]]));
  eq('#T3 시장과 통화가 다르면 표시 안 함(원화 매매를 달러 차트에) · 같으면 표시', JSON.stringify([C.tradeMarksFor(M, 'GPIQ', 'kr').length, C.tradeMarksFor(M, 'gpiq', 'us').length, C.tradeMarksFor(M, '069500', 'kr').length]), JSON.stringify([0, 1, 4]));
  ok('#T4 normalizeTradeMarks 왕복 그대로 · 모양이 틀린 항목 버림 · null·배열 → null', JSON.stringify(C.normalizeTradeMarks(JSON.parse(JSON.stringify(M)))) === JSON.stringify(M)
    && JSON.stringify(C.normalizeTradeMarks({ A: [{ d: '2026-1-1', side: 'b', qty: 1, cur: 'KRW' }, { d: '2026-11-01', side: 'x', qty: 1, cur: 'KRW' }, { d: '2026-11-01', side: 's', qty: -1, cur: 'KRW' }, { d: '2026-11-01', side: 's', qty: 2, cur: 'KRW', px: 'a' }] })) === JSON.stringify({ A: [{ d: '2026-11-01', side: 's', qty: 2, px: 0, acct: '계좌', cur: 'KRW' }] })
    && C.normalizeTradeMarks(null) === null && C.normalizeTradeMarks([]) === null);
  eq('#T5 pickTradeMarks — 물어본 종목만', JSON.stringify(Object.keys(C.pickTradeMarks(M, ['GPIQ', 'ZZZ']))), JSON.stringify(['GPIQ']));
  const P = C.placeTradeMarks([...C.tradeMarksFor(M, '069500', 'kr'), { d: '2026-11-04', side: 'b', qty: 10, px: 0, acct: '다른 계좌', cur: 'KRW' }, { d: '2026-12-31', side: 'b', qty: 1, px: 0, acct: 'x', cur: 'KRW' }],
    ['2026-11-03', '2026-11-04', '2026-11-05', '2026-11-11', '2026-11-17', '2026-11-20', '2026-11-21']);
  eq('#T6 차트 날짜에 놓기 — 같은 날·같은 방향은 한 점(수량 합 · 가격은 가격 있는 것만 가중평균 · 계좌 목록) · 휴장일 기록은 다음 거래일 · 구간 밖 제외',
    JSON.stringify(P.map(m => [m.date, m.side, m.qty, Math.round(m.px), m.accts.join('+')])),
    JSON.stringify([['2026-11-04', 'b', 130, 11512, '연금저축+다른 계좌'], ['2026-11-11', 'b', 80, 10000, '연금저축'], ['2026-11-17', 'b', 30, 10000, '연금저축'], ['2026-11-21', 's', 50, 12000, '연금저축']]));
  const APP = src('src/App.tsx'), POP = src('src/components/WatchlistPopup.tsx'), WIN = src('src/components/WatchlistWindow.tsx'), CH = src('src/components/StockChartWindow.tsx');
  ok('#T7 배선 — 앱 탭 buildTradeMarks(로드 전 null) → 관심종목 팝업·창(watchlist:live trades) → 차트 창 물음 답(pickTradeMarks) → 차트 창(normalizeTradeMarks · 메모리 전용 · 보내는 메시지 그대로)',
    /import \{ buildHoldings, buildTradeMarks \} from '\.\/watchlistChart'/.test(APP) && /ledgerDataState === 'ready' \? JSON\.stringify\(buildTradeMarks\(portfolios\)\) : ''/.test(APP)
    && /holdings: watchHoldings, trades: watchTrades \}/.test(APP) && /trades=\{watchTrades\}/.test(APP)
    && /pickTradeMarks,/.test(POP) && /trades: t \? pickTradeMarks\(t, d\.codes\) : null/.test(POP)
    && /normalizeTradeMarks\(d\.trades\)/.test(WIN) && /trades=\{trades\}/.test(WIN)
    && /normalizeTradeMarks, tradeMarksFor, placeTradeMarks/.test(CH) && /const tm = normalizeTradeMarks\(d\.trades\);/.test(CH)
    && /marks: tradeMarksFor\(trades, s\.code, s\.market\)/.test(CH) && /<TradeMarkShape /.test(CH) && /<TradeMarkPop /.test(CH)
    && /import \{ TradeMarkShape, TradeMarkPop \} from '\.\/TradeMarks';/.test(CH) && !/function TradeMarkShape|function TradeMarkPop/.test(CH));
  const TMK = src('src/components/TradeMarks.tsx');
  ok('#T8 매매 표시 모양·창은 TradeMarks 한 곳(차트 창·계좌 차트 공용) — 누름·놓음·두 번 누름은 차트 구간 선택으로 안 넘긴다 · 브라우저 저장소 없음',
    /export function TradeMarkShape\(/.test(TMK) && /export function TradeMarkPop\(/.test(TMK) && /export const MARK_COLOR = \{ b: '#ef4444', s: '#3b82f6' \};/.test(TMK)
    && /onMouseDown=\{stop\} onMouseUp=\{stop\} onDoubleClick=\{stop\}/.test(TMK) && !/localStorage|sessionStorage/.test(TMK));

  // ── 계좌 수익률 차트(비교 종목)·관심종목 미니차트의 매수·매도 표시(사용자 요청 2026-12-03) ──
  const rows = [
    { date: '2026-11-03', comp1Rate: 0, comp1Point: 11000, comp2Rate: 0, comp2Point: 100 },
    { date: '2026-11-04', comp1Rate: 1, comp1Point: 11110, comp2Rate: null },
    { date: '2026-11-05', comp1Rate: 2, comp1Point: 11220 },
    { date: '2026-11-11', comp1Rate: -1, comp1Point: 10890 },
    { date: '2026-11-17', comp1Rate: 3, comp1Point: 11330 },
    { date: '2026-11-20', comp1Rate: 4, comp1Point: 11440 },
    { date: '2026-11-21', comp1Rate: 5, comp1Point: 11550 }];
  const AM = C.buildTradeMarks([PF[0]]);
  const D = C.compTradeDots(rows, [{ code: '069500', active: true }, { code: '069500', active: false }], AM, 'kr');
  eq('#T9 계좌 차트 — 켜진 비교 종목 선 위(comp{n}Rate)에 놓기 · 가격 없는 기록은 그날 종가 · 꺼진 칩은 번호만 먹고 표시 없음',
    JSON.stringify(D.map((t) => [t.idx, t.date, t.m.side, t.m.qty, t.y, Math.round(t.px), t.byClose])),
    JSON.stringify([[0, '2026-11-04', 'b', 120, 1, 11512, false], [0, '2026-11-11', 'b', 80, -1, 10000, false], [0, '2026-11-17', 'b', 30, 3, 10000, false], [0, '2026-11-21', 's', 50, 5, 12000, false]]));
  const D2 = C.compTradeDots([{ date: '2026-11-10', comp2Rate: 0, comp2Point: 20000 }], [{ code: 'X', active: true }, { code: '0190G0', active: true }],
    { '0190G0': [{ d: '2026-11-10', side: 'b', qty: 3, px: 5000, acct: 'a', cur: 'KRW', est: 1 }, { d: '2026-11-10', side: 's', qty: 1, px: 0, acct: 'a', cur: 'KRW' }] }, 'kr');
  eq('#T10 수량 변화로 잡은 매수 가격이 종가에서 30% 넘게 벗어나면 종가 · 매도 가격 없으면 종가 · 번호 = 배열 자리 + 1',
    JSON.stringify(D2.map((t) => [t.idx, t.m.side, t.px, t.byClose])), JSON.stringify([[1, 'b', 20000, true], [1, 's', 20000, true]]));
  eq('#T11 해외 계좌 차트(us)엔 원화 매매 없음 · 손상 입력에도 던지지 않고 빈 배열',
    JSON.stringify([C.compTradeDots(rows, [{ code: '0190G0', active: true }], AM, 'us').length, C.compTradeDots(null, null, null, 'kr').length, C.compTradeDots(rows, [null, 'x', { active: true }], AM, 'kr').length]),
    JSON.stringify([0, 0, 0]));
  const SP = C.sparkTradeMarks(C.tradeMarksFor(M, '069500', 'kr'), ['2026-11-03', '2026-11-04', '2026-11-05', '2026-11-11', '2026-11-17', '2026-11-20', '2026-11-21']);
  eq('#T12 미니차트 — 종가 배열 자리(i)에 놓기 · 휴장일 기록은 다음 거래일 · 구간 밖 제외',
    JSON.stringify(SP.map((m) => [m.i, m.side, m.qty])), JSON.stringify([[1, 'b', 120], [3, 'b', 80], [4, 'b', 30], [6, 's', 50]]));
  eq('#T12b 미니차트 — 날짜 없음·손상 입력이면 빈 배열', JSON.stringify([C.sparkTradeMarks(C.tradeMarksFor(M, '0190G0', 'kr'), []), C.sparkTradeMarks(null, null)]), JSON.stringify([[], []]));
  const PCT = stripComments(src('src/components/PortfolioChart.tsx'));
  ok('#T13 배선 — 앱은 이 계좌만 buildTradeMarks → 계좌 차트 compTrades → compTradeDots(비교 종목 선과 같은 표시 조건) → ReferenceDot + 공용 모양·창',
    /const activeTrades = useMemo\(\s*\n\s*\(\) => \(activePortfolio \? buildTradeMarks\(\[\{ \.\.\.activePortfolio, isTest: false \}\]\) : \{\}\),\s*\n\s*\[activePortfolio\],/.test(APP)
    && /<PortfolioChart[\s\S]*?compTrades=\{activeTrades\}[\s\S]*?\/>/.test(APP)
    && /showCompLines \? compTradeDots\(finalChartData, compStocks, compTrades, isOverseas \? 'us' : 'kr'\) : \[\]/.test(PCT)
    && /import \{ TradeMarkShape, TradeMarkPop \} from '\.\/TradeMarks';/.test(PCT)
    && /<ReferenceDot key=\{t\.key\} x=\{t\.date\} y=\{t\.y\} yAxisId="left"/.test(PCT) && /<TradeMarkPop pop=\{markPop\}/.test(PCT));
  const iCompL = PCT.indexOf('dataKey={`comp${idx + 1}Rate`}'), iDot = PCT.indexOf('tradeDots.map((t) =>'), iDimL = PCT.indexOf('CHART_SELECTION.dimFill');
  ok('#T14 계좌 차트 — 매매 표시는 비교 종목 선 뒤 · 구간 선택 딤 앞(paint 순서 = 선언 순서)', iCompL > 0 && iDot > iCompL && iDimL > iDot);
  const POPS = stripComments(POP);
  ok('#T15 관심종목 미니차트 — 기간 종가 날짜(dates)와 앱 탭 매매(trades)로 sparkTradeMarks → Sparkline marks(차트 창과 같은 색)',
    /dates: win\.map\(\(\[dt\]\) => dt\),/.test(POPS)
    && /const tm = v\.dates \? sparkTradeMarks\(tradeMarksFor\(trades, s\.code, s\.market\), v\.dates\) : \[\];/.test(POPS)
    && /<Sparkline points=\{v\.points \|\| \[\]\} rate=\{v\.rate\} avgs=\{holdAvgs\(hold\)\} marks=\{tm\} \/>/.test(POPS)
    && /import \{ MARK_COLOR \} from '\.\/TradeMarks';/.test(POPS) && /fill=\{MARK_COLOR\[m\.side\]\}/.test(POPS));

  // ── 휴대폰 화면 종목 차트 화면(사용자 영상 2026-12-03 — M-STOCK 잔고 → 종목 → 「차트」: 봉·거래량·이동평균·평균단가·매수·매도) ──
  const FX = '<?xml?><chartdata><item data="20261103|11000|11200|10900|11100|1000" /><item data="20261104|11100|11300|0|11150|2000" />\n<item data="bad|1|2|3|4|5" /><item data="20261105|0|0|0|11220|0" /><item data="20261104|11100|11300|11000|11140|2100" /><item data="20261106|1|2|3|0|9" /></chartdata>';
  eq('#T16 네이버 fchart 글 → 일봉(날짜|시가|고가|저가|종가|거래량) · 같은 날은 뒤의 것 · 시가·고가·저가가 0이면 종가 · 종가 0·날짜 틀림은 뺌',
    JSON.stringify(C.parseFchartCandles(FX).map((k) => [k.d, k.end, k.o, k.h, k.l, k.c, k.v])),
    JSON.stringify([['2026-11-03', '2026-11-03', 11000, 11200, 10900, 11100, 1000], ['2026-11-04', '2026-11-04', 11100, 11300, 11000, 11140, 2100], ['2026-11-05', '2026-11-05', 11220, 11220, 11220, 11220, 0]]));
  const YJ = { chart: { result: [{ meta: { gmtoffset: -18000 }, timestamp: [1762180200, 1762266600, 1762353000], indicators: { quote: [{ open: [10, null, 12], high: [11, null, 13], low: [9, null, 11], close: [10.5, null, 12.5], volume: [100, null, 300] }] } }] } };
  eq('#T16b 야후 chart → 일봉(날짜 = 거래소 시간 gmtoffset · 종가 없는 칸 뺌) · 종가만 있으면 시가·고가·저가 = 종가',
    JSON.stringify([C.parseYahooCandles(YJ).map((k) => [k.d, k.o, k.h, k.l, k.c, k.v]), C.candlesFromCloses([['2026-11-04', 7], ['x', 1], ['2026-11-03', 6]]).map((k) => [k.d, k.o, k.h, k.l, k.c, k.v])]),
    JSON.stringify([[['2025-11-03', 10, 11, 9, 10.5, 100], ['2025-11-05', 12, 13, 11, 12.5, 300]], [['2026-11-03', 6, 6, 6, 6, 0], ['2026-11-04', 7, 7, 7, 7, 0]]]));
  const K = C.parseFchartCandles(['20261103|11000|11200|10900|11100|10', '20261104|11100|11600|11000|11500|20', '20261105|11500|11500|11200|11220|30',
    '20261111|10950|11050|10800|10890|40', '20261117|11300|11400|11250|11330|50', '20261120|11400|12100|11380|11440|60'].map((t) => `<item data="${t}" />`).join(''));
  eq('#T16c 주봉(월요일 시작) · 월봉 = 첫 시가 · 최고 · 최저 · 마지막 종가 · 거래량 합 · 봉 = 첫 거래일(d)~마지막 거래일(end)',
    JSON.stringify([C.groupCandles(K, 'week').map((k) => [k.d, k.end, k.o, k.h, k.l, k.c, k.v]), C.groupCandles(K, 'month').map((k) => [k.d, k.end, k.o, k.h, k.l, k.c, k.v]), C.groupCandles(K, 'day').length]),
    JSON.stringify([[['2026-11-03', '2026-11-05', 11000, 11600, 10900, 11220, 60], ['2026-11-11', '2026-11-11', 10950, 11050, 10800, 10890, 40], ['2026-11-17', '2026-11-20', 11300, 12100, 11250, 11440, 110]],
      [['2026-11-03', '2026-11-20', 11000, 12100, 10800, 11440, 210]], 6]));
  eq('#T16d 이동평균(종가 단순 평균 · 앞쪽 n-1개 null) · 보이는 구간 최고·최저 봉 · 눈금 1·2·2.5·5×10ⁿ',
    JSON.stringify([C.candleMA(K, 3), C.candleExtremes(K, 1, 4), C.niceTicks(7000, 11000, 4), C.niceTicks(0, 4200000, 2), C.niceTicks(1, 1)]),
    JSON.stringify([[null, null, 11273.333333, 11203.333333, 11146.666667, 11220], { hi: { i: 1, v: 11600 }, lo: { i: 3, v: 10800 } }, [7000, 8000, 9000, 10000, 11000], [0, 2500000], []]));
  const KM = C.tradeMarksFor(M, '069500', 'kr').map((m) => (m.d === '2026-11-21' ? { ...m, d: '2026-11-20' } : m));   // 봉이 11.20까지라 매도를 그날로
  eq('#T16e 봉 위 깃발 = 매매 가격 자리(봉 고가·저가 안으로) · 휴장일 기록은 다음 봉 · 가격 없으면 종가 · 주봉은 그 주 봉에(같은 봉·같은 방향은 한 깃발)',
    JSON.stringify([C.candleTradeDots(K, KM).map((t) => [t.i, t.m.side, t.m.qty, t.y, Math.round(t.px), t.byClose]), C.candleTradeDots(C.groupCandles(K, 'week'), KM).map((t) => [t.i, t.m.side, t.m.qty, t.y, Math.round(t.px)])]),
    JSON.stringify([[[1, 'b', 120, 11512, 11512, false], [3, 'b', 80, 10800, 10000, false], [4, 'b', 30, 11250, 10000, false], [5, 's', 50, 12000, 12000, false]],
      [[0, 'b', 120, 11512, 11512], [1, 'b', 80, 10800, 10000], [2, 'b', 30, 11250, 10000], [2, 's', 50, 12000, 12000]]]));
  // 키움 차트처럼(사용자 요청 2026-12-14): 최고·최저 % = 기준가(오른쪽 끝이 마지막 봉이면 현재가 · 옮기면 보이는 마지막 종가) 대비 · 최저엔 고점 대비 %
  eq('#T16l 기준가 — 끝까지 보이면 현재가(없으면 마지막 종가) · 옮기면 보이는 마지막 봉 종가 · 최고·최저 %(키움 393.88→270.07 = -31.43% · 262.07→270.07 = 3.05%) · 고점 대비 저점',
    JSON.stringify([C.chartRefPrice(K, 6, 11500), C.chartRefPrice(K, 6, 0), C.chartRefPrice(K, 4, 11500), C.chartRefPrice(K, 99, 11500), C.chartRefPrice([], 3, 5), C.chartRefPrice(K, 0, 5),
      C.extremeRates(393.88, 262.07, 270.07), C.extremeRates(8060, 5580, 5855), C.extremeRates(408.61, 262.73, 295.16), C.extremeRates(0, 5, 6)]),
    JSON.stringify([11500, 11440, 10890, 11500, 0, 0,
      { hi: -31.43, lo: 3.05, drop: -33.46 }, { hi: -27.36, lo: 4.93, drop: -30.77 }, { hi: -27.76, lo: 12.34, drop: -35.7 }, { hi: null, lo: 20, drop: null }]));
  // 매수·매도 깃발의 지금 손익(사용자 요청 2026-12-14): 매수 = (현재가 − 산 값) · 매도 = (판 값 − 현재가)
  eq('#T16m 깃발 손익 — 매수 662주 6,474 → 현재 5,855 = -9.56% · -409,778원 · 매도는 판 뒤 내렸으면 수익 · 값이 없으면 null',
    JSON.stringify([C.tradeMarkPnl('b', 6474, 662, 5855), C.tradeMarkPnl('s', 6474, 662, 5855), C.tradeMarkPnl('b', 262.07, 3, 270.07), C.tradeMarkPnl('s', 100, 2, 110),
      C.tradeMarkPnl('b', 0, 5, 10), C.tradeMarkPnl('b', 10, 0, 12), C.tradeMarkPnl('x', 10, 1, 12), C.tradeMarkPnl('b', 10, 1, null)]),
    JSON.stringify([{ pct: -9.56, amt: -409778 }, { pct: 9.56, amt: 409778 }, { pct: 3.05, amt: 24 }, { pct: -10, amt: -20 }, null, null, null, null]));
  eq('#T16m 비교 선 최고·최저 = 값 배열(null 건너뜀 · 같으면 앞쪽) · 보이는 마지막 값 · 값 없으면 null/0',
    JSON.stringify([C.valueExtremes([null, 5, 9, 3, 9, 3, null], 0, 6), C.valueExtremes([5, 9, 3, 7], 2, 3), C.valueExtremes([null, null], 0, 1), C.valueExtremes(null, 0, 3),
      C.lastValueIn([4, 6, null, null], 0, 3), C.lastValueIn([4, 6, null], 2, 2), C.lastValueIn('x', 0, 2)]),
    JSON.stringify([{ hi: { i: 2, v: 9 }, lo: { i: 3, v: 3 } }, { hi: { i: 3, v: 7 }, lo: { i: 2, v: 3 } }, null, null, 6, 0, 0]));
  eq('#T16f 손상 입력에도 던지지 않음', JSON.stringify([C.parseFchartCandles(null), C.parseYahooCandles({}), C.candlesFromCloses('x'), C.groupCandles(null, 'week'), C.candleMA(null, 5), C.candleTradeDots(null, null), C.candleExtremes([], 0, 0)]),
    JSON.stringify([[], [], [], [], [], [], null]));
  // 그날의 실제 가격(사용자 요구 2026-12-03 — 수정주가 말고 매일의 실제 종가): 수정주가 봉 × (실제 종가 ÷ 수정 종가)
  const KA = C.parseFchartCandles(['20261103|8580|8600|8500|8578|10', '20261104|8600|8700|8550|8650|20', '20261105|10000|10100|9900|10050|30', '20261106|10050|10200|10000|10150|40'].map((t) => `<item data="${t}" />`).join(''));
  eq('#T16g rebaseCandles — 맞는 날 = 실제 종가(시가·고가·저가는 같은 배율) · 실제 종가 없는 날 = 앞뒤 배율 가운데 이어지는 쪽 · 마지막 봉(오늘)은 그대로 · 봉에 없는 실제 종가 날은 한 값 봉 · 실제 종가가 없으면 그대로(matched 0)',
    JSON.stringify([C.rebaseCandles(KA, { '2026-11-03': 10002, '2026-11-05': 10050, '2026-11-06': 10140, '2026-11-07': 10200 }, true), C.rebaseCandles(KA, null, true).matched, C.rebaseCandles(KA, [['2026-11-05', 10050]], true).rows[1].c]),
    JSON.stringify([{ rows: [{ d: '2026-11-03', end: '2026-11-03', o: 10004, h: 10028, l: 9911, c: 10002, v: 10 }, { d: '2026-11-04', end: '2026-11-04', o: 10028, h: 10144, l: 9969, c: 10086, v: 20 },
      { d: '2026-11-05', end: '2026-11-05', o: 10000, h: 10100, l: 9900, c: 10050, v: 30 }, { d: '2026-11-06', end: '2026-11-06', o: 10050, h: 10200, l: 10000, c: 10150, v: 40 }, { d: '2026-11-07', end: '2026-11-07', o: 10200, h: 10200, l: 10200, c: 10200, v: 0 }], matched: 2 }, 0, 8650]));
  const YS = { chart: { result: [{ ...YJ.chart.result[0], events: { splits: { 1762353000: { date: 1762353000, numerator: 4, denominator: 1, splitRatio: '4:1' } } } }] } };
  eq('#T16h 야후 분할 되돌리기(events=split) — 분할 전 봉 × 분할 비율 · 분할 날부터 그대로',
    JSON.stringify(C.parseYahooCandles(YS).map((k) => [k.d, k.o, k.h, k.l, k.c, k.v])), JSON.stringify([['2025-11-03', 40, 44, 36, 42, 100], ['2025-11-05', 12, 13, 11, 12.5, 300]]));
  eq('#T16i 십자선 — 손가락 x → 보이는 봉 번호(구간 안으로) · 날짜 글(일 = 요일 · 주 = 첫날~끝날 · 월) · 앞 봉 대비 %(첫 봉 null)',
    JSON.stringify([C.crossIndexAt(55, 10, 50, 10), C.crossIndexAt(-5, 10, 50, 10), C.crossIndexAt(9999, 10, 50, 10), C.crossIndexAt(5, 0, 0, 10),
      C.candleDateLabel({ d: '2026-11-17' }, 'day'), C.candleDateLabel({ d: '2026-11-17', end: '2026-11-21' }, 'week'), C.candleDateLabel({ d: '2026-11-03', end: '2026-11-28' }, 'month'),
      C.candleChange(KA, 1), C.candleChange(KA, 0), C.candleChange(null, 3)]),
    JSON.stringify([15, 10, 49, -1, '2026.11.17 (화)', '2026.11.17 ~ 11.21', '2026.11', 0.839356, null, null]));
  eq('#T16j 손상 입력에도 던지지 않음(되돌리기·십자선)', JSON.stringify([C.rebaseCandles(null, null).rows, C.rebaseCandles('x', {}).matched, C.crossIndexAt(NaN, 0, 5, 0), C.candleDateLabel(null, 'day')]),
    JSON.stringify([[], 0, -1, '']));
  eq('#T16k 종가만 있는 봉(시가 = 고가 = 저가 = 종가 · 거래량 0 — 거래정지일·종가만 받은 날) → 십자선 창 시가·고가·저가 「-」 · 거래량이 있거나 값이 다르면 실제 봉',
    JSON.stringify([C.parseFchartCandles(FX).map(C.candleCloseOnly), C.candlesFromCloses([['2026-11-03', 6]]).map(C.candleCloseOnly), C.candleCloseOnly({ o: 5, h: 5, l: 5, c: 5, v: 10 }), C.candleCloseOnly(null), C.candleCloseOnly({ o: 0, h: 0, l: 0, c: 0, v: 0 })]),
    JSON.stringify([[false, false, true], [true], false, false, false]));
  const MV = stripComments(src('src/components/MobileView.tsx')), MSC = stripComments(src('src/components/MobileStockChart.tsx')), WQ = stripComments(src('src/watchlistQuote.ts'));
  ok('#T17 휴대폰 화면 — 잔고 줄을 펼친 칸의 「차트」 → 종목 차트 화면(주식 행만 · 금현물·코인 제외) · 매매 = 앱 탭 activeTrades · 평균단가·현재가 = 잔고 줄 값 · 뒤로 가기 = 차트 → 잔고',
    /<MobileView\b(?:(?!<[A-Z])[\s\S])*?\btrades=\{activeTrades\}/.test(APP) && /import MobileStockChart from '\.\/MobileStockChart';/.test(MV)
    && /chartMarketOf\(r\) && \(\s*<button type="button" onClick=\{\(\) => openChart\(r\.id\)\}/.test(MV)
    && /<MobileStockChart code=\{chartRow\.code\} name=\{chartRow\.name\} market=\{chartMarketOf\(chartRow\)\} avg=\{chartRow\.avg\} price=\{chartRow\.price\} chg=\{chartRow\.changeRate\}\s*trades=\{trades\} C=\{C\} onClose=\{closeChart\} acct=\{chartAcct\} hideAmounts=\{hideAmounts\} backRef=\{chartBackRef\}(?: marketIndices=\{marketIndices\})? \/>/.test(MV)
    && /const chartAcct = chartRow \? \(\(portfolios \|\| \[\]\)\.find\(\(p\) => p && p\.id === activePortfolioId\) \|\| null\) : null;/.test(MV)
    && /if \(chartPushedRef\.current\) \{\s*if \(chartBackRef\.current\?\.\(\)\) \{\s*try \{ window\.history\.pushState\(window\.history\.state, ''\); \} catch \{ chartPushedRef\.current = false; \}\s*return;\s*\}\s*chartPushedRef\.current = false; setChartId\(''\); return;\s*\}\s*(?:if \(acctPushedRef\.current\) \{[\s\S]{0,300}?acctPushedRef\.current = false; setAcctView\(''\); return;\s*\}\s*)?(?:if \(retPushedRef\.current\) \{ retPushedRef\.current = false; setRetOpen\(false\); return; \}\s*)?(?:if \(divPushedRef\.current\) \{[\s\S]{0,300}?divPushedRef\.current = false; setDivOpen\(false\); return;\s*\}\s*)?(?:if \(calPushedRef\.current\) \{[\s\S]{0,300}?calSetRef\.current\?\.\(false\); return;\s*\}\s*)?if \(!pushedRef\.current\) return;/.test(MV)
    && /r\.kind !== 'stock' \|\| !r\.code \|\| activeAccountType === 'gold' \|\| activeAccountType === 'crypto'/.test(MV));
  ok('#T18 휴대폰 종목 차트 — 일봉 = fetchWatchCandles(국내 fchart 600일을 실제 종가(trend→KIS)로 되돌림 · 못 받으면 수정주가 표시 · 해외 야후 2년 분할 되돌림 · 못 받으면 종가) 메모리에만(브라우저 저장소 없음) · 깃발 = candleTradeDots · 공용 깃발·창(계좌 줄 없음) · 끌기·두 손가락은 그림만(touchAction none)',
    /export async function fetchWatchCandles\(/.test(WQ) && /key: 'stock', code: code\.toUpperCase\(\), count: '600'/.test(WQ) && /parseFchartCandles\(await res\.text\(\)\)/.test(WQ)
    && /fetchNaverDomesticHistory\(code, daysAgo\(900\)\)/.test(WQ) && /const r = rebaseCandles\(fx, actual, true\);\s*\n\s*return r\.matched > 0 \? \{ rows: r\.rows, basis: 'actual' \} : \{ rows: fx, basis: 'adjusted' \};/.test(WQ)
    && /range=2y&interval=1d&events=split/.test(WQ) && /candlesFromCloses\(await fetchWatchDaily\(market, c\)\)/.test(WQ)
    && /fetchWatchCandles\(market, code\)/.test(MSC) && /const candleCache = new Map\(\);/.test(MSC) && !/localStorage|sessionStorage|saveDriveFile/.test(MSC)
    && /const data = d && Array\.isArray\(d\.rows\) && d\.rows\.length >= 2 \? d : null;/.test(MSC) && /const adjusted = !!feed && feed\.basis === 'adjusted';/.test(MSC)
    && /candleTradeDots\(candles, tradeMarksFor\(trades, code, market\)\)/.test(MSC) && /groupCandles\(daily \|\| \[\], unit\)/.test(MSC)
    && /<TradeMarkShape key=\{t\.key\} cx=\{xOf\(t\.i\)\} cy=\{g\.yOf\(t\.y\)\} side=\{t\.m\.side\}/.test(MSC) && /<TradeMarkPop pop=\{pop\} onClose=\{\(\) => setPop\(null\)\} acct=\{!!multiAcct\} onQty=\{noTrade \? null : \(m\) => \{ setTrade\(\{ m \}\); setPop\(null\); \}\} \/>/.test(MSC)
    && /touchAction: 'none'/.test(MSC) && /import \{ fetchWatchCandles, fmtWatchPrice \} from '\.\.\/watchlistQuote';/.test(MSC)
    && /import \{ tradeMarksFor, holdingAvg, groupCandles, candleMA, candleTradeDots, candleExtremes, niceTicks, holdingLayout, crossIndexAt, candleDateLabel, candleChange, candleCloseOnly, chartRefPrice, extremeRates(?:, alignCloses, cmpAxes)?(?:, candleRangeView)?(?:, valueExtremes, lastValueIn)?(?:, firstValueIn, pctFrom)?(?:, extremeRest)? \} from '\.\.\/watchlistChart';/.test(MSC)
    && /import \{ pickNaverDividend, pickNaverAnnualDividend, pickYahooDividend, parseFchartCandles, parseYahooCandles, candlesFromCloses, rebaseCandles \} from '\.\/watchlistChart';/.test(WQ)
    && /fetchNaverStockHistory, fetchUsStockHistory, fetchFundNavHistory, fetchMiraeFundNavHistory, fetchNaverDomesticHistory,/.test(WQ));
  ok('#T18b 십자선 — 누름 = 그날 · 꾹 누름(LONG_PRESS_MS) 뒤 끌면 날을 따라 · 십자선이 있으면 끌기 = 십자선 · 날이 바뀔 때마다 haptic() · 창 = 날짜·종가(수정주가면 그렇게)·앞 봉 대비·켜 둔 이동평균 · ✕ = 끄기 · 단위를 바꾸면 끄기 · 깃발 누름은 십자선 아님',
    /const i = crossIndexAt\(clientX - box\.left, g\.start, g\.end, g\.sw\);\s*\n\s*if \(i < 0 \|\| i === crossRef\.current\) return;\s*\n\s*crossRef\.current = i;\s*\n\s*setCross\(i\);\s*\n\s*haptic\(\);/.test(MSC)
    && /if \(mode\.current === 'cross' && !multi\.current\) \{ crossTo\(pts\[0\]\.x\); return; \}/.test(MSC)
    && /if \(e\.type === 'pointerup' && last && !dragged\.current && !multi\.current && !onFlag\.current\) crossTo\(last\.x\);/.test(MSC)
    && /onFlag\.current = !!\(e\.target && e\.target\.closest && e\.target\.closest\('\[role="button"\]'\)\);/.test(MSC)
    && /mode\.current = 'cross';\s*\n\s*crossTo\(pts\[0\]\.x\);\s*\n\s*\}, LONG_PRESS_MS\);/.test(MSC)
    && /\{ohlcRow\(adjusted \? '종가\(수정주가\)' : '종가', ck\.c, true\)\}/.test(MSC) && /aria-label="십자선 닫기" onClick=\{\(\) => setCross\(null\)\}/.test(MSC)
    && /useEffect\(\(\) => \{ setView\(\(rng && candleRangeView\(candles, rng\.from, rng\.to\)\) \|\| \{ count: VIEW0, end: null \}\); setPop\(null\); setCross\(null\); \}, \[unit\]\);/.test(MSC)
    && /navigator\.vibrate\(10\)/.test(MSC) && /input\.setAttribute\('switch', ''\);/.test(MSC) && /label\.addEventListener\('click', \(e\) => e\.stopPropagation\(\)\);/.test(MSC));
  ok('#T18b2 십자선 창 = 시가·고가·저가·종가·거래량(사용자 요청 2026-12-03 셋째 — 종가만 → 다) · 앞 봉 종가 대비 색 · 종가만 있는 봉 = 시가·고가·저가 「-」 · 자료 전체가 종가뿐이면 그 줄 없음 · 거래량 자료가 있을 때만 거래량 줄',
    /const closeOnly = useMemo\(\(\) => !!daily && daily\.length > 0 && daily\.every\(candleCloseOnly\), \[daily\]\);/.test(MSC)
    && /const cPrev = ck && cross > 0 \? candles\[cross - 1\]\.c : 0;/.test(MSC) && /const cFlat = !!ck && candleCloseOnly\(ck\);/.test(MSC)
    && /color: v > 0 && cPrev > 0 \? tone\(v - cPrev\) : C\.text \}\}>\{v > 0 \? px\(v\) : '-'\}/.test(MSC)
    && /\{(?:!lineMode && )?!closeOnly && \[\['시가', ck\.o\], \['고가', ck\.h\], \['저가', ck\.l\]\]\.map\(\(\[l, v\]\) => ohlcRow\(l, cFlat \? 0 : v, false\)\)\}/.test(MSC)
    && /\{hasVol && \(\s*<div[^>]*>\s*<span style=\{\{ color: C\.sub \}\}>거래량<\/span>\s*<span>\{ck\.v > 0 \? FMT_INT\.format\(ck\.v\) : '-'\}<\/span>/.test(MSC));
  ok('#T18c 이동평균선 설정 — 줄 =useMobileChartMa(켜기·기간·굵기·색 — 이 기기 저장소) · 켠 줄만 candleMA · 「이동평균」 단추·선 이름 줄 → MaSheet(초기화 = MOBILE_MA_DEFAULT)',
    /const \[ma, setMa\] = useMobileChartMa\(\);/.test(MSC) && /const mas = useMemo\(\(\) => ma\.map\(\(l\) => \(l\.on \? candleMA\(candles, l\.n\) : null\)\), \[candles, ma\]\);/.test(MSC)
    && /stroke=\{maColor\(ma\[mi\]\)\} strokeWidth=\{maStrokeWidth\(ma\[mi\]\.w\)\}/.test(MSC) && /\{maOpen && <MaSheet lines=\{ma\} setLines=\{setMa\} C=\{C\} onClose=\{\(\) => setMaOpen\(false\)\} \/>\}/.test(MSC)
    && /onClick=\{\(\) => \{ setLines\(MOBILE_MA_DEFAULT\); setColorAt\(-1\); \}\}/.test(MSC)
    && /import \{ MOBILE_MA_DEFAULT, MOBILE_MA_COLORS, MOBILE_MA_MIN, MOBILE_MA_MAX, clampMaPeriod, maStrokeWidth, maColorOf(?:, [^}]*)? \} from '\.\.\/mobileView';/.test(MSC)
    && /import \{ useMobileChartMa(?:, useMobileChartCmp)? \} from '\.\.\/hooks\/useMobileView';/.test(MSC)
    && !/MA_PERIODS|MA_DARK|MA_LIGHT/.test(MSC));
  ok('#T18d 고점·저점 글 = M-STOCK 형식(사용자 사진 2026-12-23) — 공용 ExtremeMarks · 기준가 ref = chartRefPrice(끝이면 현재가 · 옮기면 보이는 마지막 종가) · 단추 칸·평균단가 선·이름표를 피함 · 오른쪽 가격표도 그 값(옮기면 그 봉의 앞 봉 대비 %) · 매매 창에 현재가(pop.now)',
    /const atEnd = end >= n;\s*\n\s*const ref = chartRefPrice\(candles, end, cur\);/.test(MSC) && /const tagV = atEnd \? cur : ref;/.test(MSC)
    && /const tagChg = atEnd \? chg : candleChange\(candles, end - 1\);/.test(MSC) && /const rt = extremeRates\(xm\.e\.hi\.v, xm\.e\.lo\.v, xm\.r\);/.test(MSC) && /const xm = g && g\.ext \? \{ e: g\.ext, yf: g\.yOf, r: ref, fmt: px, dot: null \} : lineExt;/.test(MSC)
    && /val: xm\.fmt\(e\.v\), rest: extremeRest\(candles\[e\.i\]\.d, rt\[kd\]\), color: xm\.dot \|\| col/.test(MSC) && /avgY != null && \{ x0: 0, x1: plotW, y0: avgY - 1, y1: avgY \+ 1 \}/.test(MSC)
    && /<ExtremeMarks marks=\{marks\} bg=\{C\.bg\} blocks=\{blocks\}/.test(MSC) && !/고점 대비|paintOrder/.test(MSC) && /lines=\{(?:isPct \? \[sPct\(mePct\(tagV\)\), tickText\(tagV\)\] : )?tagChg != null && Number\.isFinite\(tagChg\) \? \[tickText\(tagV\)/.test(MSC)
    && /, now: cur \}\);/.test(MSC) && /const pnl = tradeMarkPnl\(m\.side, t\.px, m\.qty, pop\.now\);/.test(TMK)
    && /import \{ tradeMarkPnl \} from '\.\.\/watchlistChart';/.test(TMK) && /\{pnl && mk !== 'fund' && row\('손익', fmtMarkAmt\(mk, pnl\.amt\), '', pnlCls\)\}/.test(TMK)
    && /, now: tradeNow\(t\.idx\) \}\);/.test(PCT) && /setMarkPop\(\{ t, x: [^\n]*, now \}\);/.test(stripComments(CH)));
  ok('#T19 매매 창 = M-STOCK 모양(「일자 : …」 · 수량 소수 둘째 자리 · 국내 가격 원 단위) · 계좌 줄은 여러 계좌 차트만(계좌 차트는 acct={false})',
    /minimumFractionDigits: 2, maximumFractionDigits: 4/.test(TMK) && /\{acct && row\('계좌', m\.accts\.join\(', '\)\)\}/.test(TMK)
    && /t\.s\.market === 'kr' \? Math\.round\(t\.px\) : t\.px/.test(TMK) && /<span className="text-gray-200">\{label\} : <\/span>/.test(TMK)
    && /onClose=\{\(\) => setMarkPop\(null\)\} acct=\{false\} \/>/.test(PCT) && /<TradeMarkPop pop=\{markPop\} onClose=\{\(\) => setMarkPop\(null\)\} \/>/.test(stripComments(CH)));
}

// ── 종목 차트 「비교」(2026-12-19 사용자 요청 — 비교 종목·지수를 그날 종가 선으로) ──
if (C && C.alignCloses) {
  console.log('\n── 종목 차트 비교: alignCloses · cmpUnitOf · cmpAxes ──');
  const { alignCloses, cmpUnitOf, cmpAxes, candleRangeView } = C;
  const eqJ = (name, got, want) => eq(name, JSON.stringify(got), JSON.stringify(want));
  {
    const ks = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-09', '2026-11-10'].map((d) => ({ d, c: 1 }));
    eqJ('#DR1 「직접」 시작일~종료일 = 그 사이 봉만(끝 = 종료일 이하 마지막 봉 다음 자리)', candleRangeView(ks, '2026-11-03', '2026-11-05'), { count: 3, end: 4 });
    eqJ('#DR2 종료일 빈 칸 = 최근까지(end null)', candleRangeView(ks, '2026-11-04', ''), { count: 5, end: null });
    eqJ('#DR3 종료일이 마지막 봉 뒤여도 최근까지 · 시작일이 쉬는 날이면 다음 봉부터', candleRangeView(ks, '2026-11-07', '2026-12-31'), { count: 2, end: null });
    eqJ('#DR4 시작일이 자료 앞이면 첫 봉부터', candleRangeView(ks, '2020-01-01', ''), { count: 7, end: null });
    eqJ('#DR5 주봉 = 그 주 마지막 날(end)이 시작일 이후면 들어감', candleRangeView(C.groupCandles(ks, 'week'), '2026-11-04', ''), { count: 2, end: null });
    eqJ('#DR6 기간에 봉이 없음·거꾸로·날짜 아님·빈 자료 = null',
      [candleRangeView(ks, '2027-01-01', ''), candleRangeView(ks, '2026-11-06', '2026-11-03'), candleRangeView(ks, '11/03', ''), candleRangeView([], '2026-11-03', ''), candleRangeView(null, '2026-11-03', '')], [null, null, null, null, null]);
  }
  const cs = [{ d: '2026-12-01', c: 10 }, { d: '2026-12-02', c: 11 }, { d: '2026-12-03', c: 12 }, { d: '2026-12-04', c: 13 }];
  eqJ('#CP1 날짜가 같으면 그날 종가 · 비교 쪽이 쉰 날은 앞 종가 · 첫 종가 앞은 null',
    alignCloses(cs, [['2026-12-02', 100], ['2026-12-04', 104]]), [null, 100, 100, 104]);
  eqJ('#CP2 주봉(end) = 그 주 마지막 날 이하의 마지막 종가', alignCloses([{ d: '2026-11-30', end: '2026-12-04', c: 1 }], [['2026-12-01', 5], ['2026-12-03', 7], ['2026-12-08', 9]]), [7]);
  eqJ('#CP3 비교 자료가 비면 모두 null', alignCloses(cs, []), [null, null, null, null]);
  eqJ('#CP3b 차례가 섞여 들어와도 날짜순으로', alignCloses(cs, [['2026-12-03', 3], ['2026-12-01', 1]]), [1, 1, 3, 3]);
  eqJ('#CP4 단위 = 지수는 지수마다 · 해외 usd · 그 밖 krw', [cmpUnitOf({ idx: 'sp500' }), cmpUnitOf({ mk: 'us' }), cmpUnitOf({ mk: 'kr' })], ['idx:sp500', 'usd', 'krw']);
  eqJ('#CP5 눈금 = 기준과 같은 단위 main · 처음 다른 단위 alt(왼쪽) · 그 밖 own',
    cmpAxes('usd', [{ mk: 'us' }, { idx: 'kospi' }, { mk: 'kr' }, { idx: 'kospi' }]), ['main', 'alt', 'own', 'alt']);
  eqJ('#CP5b 가격대가 다르면 단위가 같아도 따로(사용자 신고 2026-12-20 — BUG + LG씨엔에스·삼성에스디에스·글로벌AI사이버) · 2만 원대 선은 그 선만의 높이',
    cmpAxes('usd', [{ mk: 'kr' }, { mk: 'kr' }, { mk: 'kr' }], [[60000, 140000], [150000, 300000], [22000, 25000]], [26, 60]), ['alt', 'own', 'own']);
  eqJ('#CP5c 가격대가 맞으면 한 눈금(main·alt 모두)',
    cmpAxes('krw', [{ mk: 'kr' }, { mk: 'us' }, { mk: 'us' }], [[21000, 26000], [40, 60], [45, 70]], [22000, 25000]), ['main', 'alt', 'alt']);
  eqJ('#CP5d 기준과 같은 단위라도 가격대가 안 맞으면 왼쪽 눈금(alt) · 자료 없는 선은 단위만',
    cmpAxes('krw', [{ mk: 'kr' }, { mk: 'kr' }, { mk: 'us' }], [[280000, 300000], [Infinity, -Infinity], [40, 60]], [22000, 25000]), ['alt', 'main', 'own']);
}
{
  const MSC2 = stripComments(src('src/components/MobileStockChart.tsx')), MV2 = stripComments(src('src/components/MobileView.tsx'));
  ok('#CP6 종목 차트 「비교」 = 단추 → 비교 창(CmpSheet) · 비교가 있으면 봉 대신 종가 선(lineMode) · 비교 선은 alignCloses',
    /data-cmp-open/.test(MSC2) && /function CmpSheet\(/.test(MSC2) && /<CmpSheet /.test(MSC2) && /const lineMode = /.test(MSC2)
    && /alignCloses\(/.test(MSC2) && /const ax = cmpAxes\(market === 'us' \? 'usd' : 'krw', cmpLive, rng, \[lo, hi\]\);/.test(MSC2) && /useMobileChartCmp\(\)/.test(MSC2)
    && /import \{[^}]*alignCloses[^}]*\} from '\.\.\/watchlistChart';/.test(MSC2) && /import \{ useStockHits, useHeldStocks \} from '\.\/StockSuggest';/.test(MSC2));
  ok('#DR7 종목 차트 「직접」 = 일·주·월 옆 단추 → 시작일·종료일(「최근까지」 = 종료일 빈 칸) → candleRangeView · 단위를 바꿔도 같은 기간 · 끌기·확대는 풀림',
    /data-range-open/.test(MSC2) && /aria-label="기간 직접 선택"/.test(MSC2) && />최근까지<\/button>/.test(MSC2)
    && /const v = candleRangeView\(candles, from, to\);/.test(MSC2) && /setView\(\(rng && candleRangeView\(candles, rng\.from, rng\.to\)\) \|\| \{ count: VIEW0, end: null \}\);[^\n]*\}, \[unit\]\);/.test(MSC2)
    && (MSC2.match(/setRng\(null\);/g) || []).length >= 3 && /import \{[^}]*candleRangeView[^}]*\} from '\.\.\/watchlistChart';/.test(MSC2));
  ok('#CP8 비교(lineMode)에도 최고·최저 %(사용자 요청 2026-12-20) — 위 줄 이름을 누르면 그 선(extSel) · 고른 선 = valueExtremes · 기준가 = 이 종목 ref / 비교 선 보이는 마지막 값 · 고른 선 = 굵게 + 빛 · 나머지 흐리게 · 다른 눈금이면 오른쪽 눈금도 그 선(시안 B)',
    /const \[extSel, setExtSel\] = useState\(-1\);/.test(MSC2) && /const e = valueExtremes\(candles\.map\(\(k\) => k\.c\), start, end - 1\);/.test(MSC2)
    && /r: lastValueIn\(vals, start, end - 1\)/.test(MSC2) && /onClick=\{\(\) => \{ setExtSel\(on \? -2 : o\.si\); setPop\(null\); \}\}/.test(MSC2)
    && /strokeWidth=\{plain \? 1\.6 : on \? 2\.8 : 1\.2\} strokeOpacity=\{on \|\| plain \? 1 : 0\.28\}/.test(MSC2) && /const selAx = extAt >= 0 && g && g\.ax \? g\.ax\[extAt\] : 'main';/.test(MSC2) && /ext: lineMode \? null : candleExtremes\(candles, start, end - 1\)/.test(MSC2));
  ok('#CP9 비교 = 수익률 보기 기본(사용자 요청 2026-12-20 — 보이는 구간 첫날 = 0% · 한 눈금 · 「종가」를 고르면 실제 가격 선 cmp.price) · 고른 선을 다시 누르면 강조 없음(-2)',
    /const pctMode = lineMode && !cmp\.price;/.test(MSC2) && /if \(pctMode\) \{/.test(MSC2) && /firstValueIn\(candles\.map\(\(k\) => k\.c\), start, end - 1\)/.test(MSC2)
    && /ax: cmpLive\.map\(\(\) => 'main'\), pct: true/.test(MSC2) && /data-cmp-mode/.test(MSC2) && /setCmp\(\(c\) => \(\{ \.\.\.c, price: pr \}\)\)/.test(MSC2)
    && /const plain = lineMode && extSel === -2;/.test(MSC2) && /if \(!lineMode \|\| !g \|\| plain\) return null;/.test(MSC2));
  {
    const W2 = C;
    if (W2) {
      ok('#CP10 firstValueIn = 보이는 구간 첫 양수 · pctFrom = (값÷기준−1)×100 · 기준·값 없으면 null',
        W2.firstValueIn([null, 0, 50, 60], 0, 3) === 50 && W2.firstValueIn([10, 20], 1, 1) === 20 && W2.firstValueIn([], 0, 3) === 0
        && Math.abs(W2.pctFrom(60, 50) - 20) < 1e-9 && W2.pctFrom(null, 50) === null && W2.pctFrom(60, 0) === null);
    }
  }
  ok('#CP7 휴대폰 종목 차트 세 곳 모두 marketIndices(지수 시세 대신 길)를 넘김', (MV2.match(/<MobileStockChart[\s\S]*?marketIndices=\{marketIndices\}/g) || []).length >= 3);
}

// ── 고점·저점 표시(사용자 사진 2026-12-23 — M-STOCK 형식 「→ 14,219(26.10.07), -22.08%」 / 「9,444(26.11.23), 17.32% ←」) ──
if (C) {
  console.log('\n── 고점·저점 표시: extremeRest · pairExtremes · rateExtremes · rowExtremes · placeExtremes ──');
  const J = JSON.stringify;
  const { extremeRest, extremeEm, pairExtremes, rateExtremes, rowExtremes, placeExtremes } = C;
  {
    const e = pairExtremes([['2026-10-07', 14219], ['2026-11-23', 9444], ['2026-12-22', 11080]]);
    eq('#EX1 사진의 숫자 그대로 — 값(날짜), 지금까지 % · 저점에 + 없음', J([extremeRest(e.hi.d, e.hi.rate), extremeRest(e.lo.d, e.lo.rate)]), J(['(26.10.07), -22.08%', '(26.11.23), 17.32%']));
    eq('#EX1b 지금 값(ref)을 따로 주면 그 값까지 · % 를 모르면 날짜만', J([pairExtremes([['2026-10-07', 100], ['2026-10-08', 50]], 80).hi.rate, pairExtremes([['2026-10-07', 100], ['2026-10-08', 50]], 80).lo.rate, extremeRest('2026-10-07', null)]), J([-20, 60, '(26.10.07)']));
    eq('#EX2 값 2개 미만 · 고점 = 저점 · 손상 입력 = null', J([pairExtremes([['2026-10-07', 1]]), pairExtremes([['a', 5], ['b', 5]]), pairExtremes(null), pairExtremes([null, ['a', 0], ['b', 'x']]), rateExtremes('x')]), J([null, null, null, null, null]));
  }
  {
    // 수익률 선: 고점 +20% 날 → 지금 +8% = 1.08/1.2−1 = −10% · 저점 −10% 날 → 1.08/0.9−1 = 20%
    const r = rateExtremes([['2026-10-01', 0], ['2026-10-02', 20], ['2026-10-05', null], ['2026-10-06', -10], ['2026-10-07', 8]]);
    eq('#EX3 수익률 선 — 자리는 그날 수익률 · % = (1+지금)÷(1+그날)−1(수익률끼리 빼지 않는다)', J([r.hi.d, +r.hi.v.toFixed(6), r.hi.rate, r.lo.d, +r.lo.v.toFixed(6), r.lo.rate]), J(['2026-10-02', 20, -10, '2026-10-06', -10, 20]));
    const rows = [{ date: '2026-10-01', my: 0, c: 0, p: 100 }, { date: '2026-10-02', my: 20, c: 50, p: 150 }, { date: '2026-10-06', my: -10, c: -20, p: 80 }, { date: '2026-10-07', my: 8, c: 20, p: 120 }];
    const f = (v) => String(Math.round(v)), my = { key: 'my', rate: 'my', color: 'R', fmt: f }, cp = { key: 'c0', rate: 'c', price: 'p', color: 'G', fmt: f };
    eq('#EX4 rowExtremes — 비교 종목은 그날 종가(자리는 수익률 칸) · 선이 하나면 빨강·파랑, 여럿이면 그 선의 색 · 꺼진 선(false) 뺌',
      J([rowExtremes(rows, [my, false], 'U', 'D').map((m) => [m.key, m.v, m.val, m.rest, m.color]), rowExtremes(rows, [my, cp], 'U', 'D').slice(2).map((m) => [m.key, m.v, m.val, m.rest, m.color])]),
      J([[['my-hi', 20, '20', '(26.10.02), -10.00%', 'U'], ['my-lo', -10, '-10', '(26.10.06), 20.00%', 'D']], [['c0-hi', 50, '150', '(26.10.02), -20.00%', 'G'], ['c0-lo', -20, '80', '(26.10.06), 50.00%', 'G']]]));
    eq('#EX4b 손상 입력에도 던지지 않음', J([rowExtremes(null, null), rowExtremes([], [my]), rowExtremes([null, {}], [my, cp])]), J([[], [], []]));
  }
  {
    const box = { x0: 0, x1: 300, y0: 0, y1: 200 }, em = 20;
    const [hi, lo] = placeExtremes([{ kd: 'hi', x: 60, y: 60, em }, { kd: 'lo', x: 250, y: 120, em }], box);
    ok('#EX5 자리 — 고점은 점 위·글은 오른쪽 / 저점은 점 아래·글은 왼쪽(점이 있는 쪽의 반대) · 화살표는 점의 가로 자리 · 이음 선 없음',
      hi.side === 1 && hi.ax === 60 && hi.tx === 70 && hi.ty < 60 && hi.lead === null && lo.side === -1 && lo.ax === 250 && lo.tx === 240 && lo.ty > 120 && lo.lead === null);
    const [a, b] = placeExtremes([{ kd: 'hi', x: 60, y: 60, em }, { kd: 'hi', x: 64, y: 60, em }], box);
    ok('#EX6 겹치는 두 글은 뒤의 것이 비켜 가고 점과 이음 선으로 잇는다', a.ty !== b.ty && Array.isArray(b.lead) && a.lead === null);
    const line = placeExtremes([{ kd: 'hi', x: 60, y: 60, em }], box, [{ x0: 0, x1: 300, y0: 49, y1: 51 }, false])[0];
    ok('#EX6b 가로선(평균단가)이 글을 가로지르지 않게 비킨다', line.ty - line.fs * 0.85 >= 51 || line.ty + 2 <= 49);
    let bad = 0, seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 400; k++) {
      const it = Array.from({ length: 6 }, (_, i) => ({ kd: i % 2 ? 'lo' : 'hi', x: rnd() * 300, y: rnd() * 200, em: 14 + rnd() * 6, must: i < 2 }));
      const rs = placeExtremes(it, box).map((p, i) => p && { x0: p.side === 1 ? p.tx : p.tx - it[i].em * p.fs, x1: p.side === 1 ? p.tx + it[i].em * p.fs : p.tx, y0: p.ty - p.fs * 0.85, y1: p.ty + 2 }).filter(Boolean);
      if (rs.some((r) => r.x0 < -0.01 || r.x1 > 300.01 || r.y0 < -2 || r.y1 > 202)) bad++;
      if (rs.some((r, i) => rs.some((q, j) => j > i && r.x0 < q.x1 - 0.01 && q.x0 < r.x1 - 0.01 && r.y0 < q.y1 - 0.01 && q.y0 < r.y1 - 0.01))) bad++;
    }
    ok(`#EX7 무작위 400판(글 6개) — 글이 그림 밖으로 나가거나 서로 겹치지 않는다(어긋남 ${bad})`, bad === 0);
    eq('#EX7b 손상 입력·크기 없는 그림 = 자리 없음(null)', J([placeExtremes(null, box), placeExtremes([{ kd: 'hi', x: NaN, y: 1, em: 5 }], box), placeExtremes([{ kd: 'hi', x: 1, y: 1, em: 5 }], null)]), J([[], [null], [null]]));
    ok('#EX8 글 폭 어림 = 글자 수에 따라 늘고 빈 글은 0', extremeEm('') === 0 && extremeEm('14,219(26.10.07), -22.08%') > extremeEm('14,219') && extremeEm('원') > extremeEm('1'));
  }
  {
    const f = (n) => stripComments(src(`src/components/${n}.tsx`));
    const EXM = f('ExtremeMarks'), layer = (n) => /import \{ ExtremeLayer \} from '\.\/ExtremeMarks';/.test(f(n)) && /<Customized component=\{ExtremeLayer\} marks=\{extMarks\}/.test(f(n)) && /const extMarks = useMemo\(/.test(f(n));
    const inSvg = (n) => /import \{ ExtremeMarks \} from '\.\/ExtremeMarks';/.test(f(n)) && /<ExtremeMarks marks=/.test(f(n));
    ok('#EX9 모든 차트가 같은 모양 하나(ExtremeMarks) — PC 계좌·통합·종목 비교(휴대폰 비교 포함) = <Customized>에 useMemo 값 · 휴대폰 종목 차트·수익률 = 직접 그린 SVG',
      ['PortfolioChart', 'IntegratedDashboard', 'StockChartWindow'].every(layer) && ['MobileStockChart', 'MobileReturnChart'].every(inSvg));
    ok('#EX10 모양 = 값만 굵게 + 이어지는 날짜·% · 화살표 · 누름을 막지 않음 · 구간을 고르는 동안 숨김',
      /<tspan fontWeight=\{700\}>\{val\}<\/tspan><tspan>\{rest\}<\/tspan>/.test(EXM) && /pointerEvents="none" data-ext=\{kd\}/.test(EXM) && /if \(hide \|\| /.test(EXM)
      && /hide=\{!!selectionDim\}/.test(f('PortfolioChart')) && /hide=\{!!selectionDim\}/.test(f('IntegratedDashboard')) && /hide=\{!!dim\}/.test(f('StockChartWindow')));
    ok('#EX11 % 셈은 watchlistChart 한 곳 — 차트 파일에 「최고·최저 대비」 글이 남아 있지 않다', ['PortfolioChart', 'IntegratedDashboard', 'MobileStockChart', 'MobileReturnChart'].every((n) => !/고점 대비|저점 대비|최고 대비/.test(f(n))));
  }
}

console.log(`\n${fail === 0 ? '✅' : '❌'} verify:watchlist — ${pass} passed, ${fail} failed\n`);
process.exit(fail === 0 ? 0 : 1);
