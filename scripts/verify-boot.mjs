#!/usr/bin/env node
// 부팅 = STOCK-first · 영속 마커 증분 조회 · 이력 패스 단일 커밋 · 정착(settled) 게이트 · 하루 1회 종료 백업 검증
//
// 이 기능의 위험은 산식이 아니라 **순서와 횟수**다 — 표시 계층(buildCloseEvalSeries 등)은 한 줄도 바꾸지 않고
// 그 입력(stockHistoryMap)이 언제·몇 번 커밋되는가만 바꾼다. 그래서 검증도 두 파트로 나뉜다:
//
//   파트① 직접 import (미러 금지)
//     src/utils.ts        — '중간값 회귀 기록': 부분 맵(B만 도착)에서 buildCloseEvalSeries가 편입 이후 날짜에
//                           B-only carry-forward 값을 내는 사실을 못 박는다(= 화면에 보이면 안 되는 값의 문서화).
//     src/stockHistorySync.ts (Phase 2~3) — planKorHistoryFetch·normalizeStockMeta·mergeCodeHistory·applyStagedMerges.
//   파트② 소스 텍스트 가드 (G1~)
//     부팅 순서·중복 제거·게이트는 미러로 표현할 수 없어 소스를 직접 읽어 **사용부**를 단언한다
//     (verify-twr.mjs #30d · verify-transfer.mjs 선례). 부재 가드는 구간을 잘라 재고(메모리 규약),
//     ⚠️ 실패 시 **먼저 정규식이 낡았는지 확인**하고, 계약 자체가 바뀐 게 아니면 정규식을 고칠 것.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
const ok = (name, cond) => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}`); }
};
const eq = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}\n      got  ${g}\n      want ${w}`); }
};
// 주석 제거 — 이 저장소는 금지 근거를 바로 그 자리 주석에 적으므로 원문으로 재면 부재 가드가 영구히 실패한다.
const stripComments = (s) => s
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
// 구간 자르기 — 양쪽 마커가 있고 순서가 맞을 때만 본문을 돌려준다(없으면 빈 문자열 → 가드가 실패로 드러난다).
const slice = (src, startMarker, endMarker, fromIndex = 0) => {
  const s = src.indexOf(startMarker, fromIndex);
  if (s < 0) return '';
  const e = src.indexOf(endMarker, s + startMarker.length);
  if (e < 0) return '';
  return src.slice(s, e);
};
const count = (src, re) => (src.match(re) || []).length;

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── 파트① 순수 함수 (src/utils.ts 직접 import) ──');
let U = null;
try {
  U = await import(pathToFileURL(join(ROOT, 'src/utils.ts')).href);
} catch (e) {
  const unsupported = e && (e.code === 'ERR_UNKNOWN_FILE_EXTENSION' || /Unknown file extension/.test(String(e.message)));
  if (unsupported) console.log(`  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 파트①(utils)을 건너뜁니다 (${e.code || e.message}).`);
  else { fail++; console.log(`  ✗ src/utils.ts 를 import하지 못했습니다: ${e.message}`); }
}

if (U) {
  const { buildCloseEvalSeries } = U;
  // 픽스처: B는 baseline부터 보유, A는 2026-06-01 편입. 날짜는 평일만.
  const DATES = ['2026-05-15', '2026-05-18', '2026-05-29', '2026-06-01', '2026-06-02', '2026-06-03'];
  const P = {
    id: 'P', accountType: 'portfolio', baselineDate: '2026-05-15', preBaselineVerified: false, manualPriceOverrides: {},
    holdingSnapshots: [
      { date: '2026-05-15', kind: 'baseline', items: [{ type: 'stock', code: 'B', quantity: 10 }] },
      { date: '2026-06-01', kind: 'auto', items: [{ type: 'stock', code: 'B', quantity: 10 }, { type: 'stock', code: 'A', quantity: 5 }] },
    ],
  };
  const B = { '2026-05-15': 100, '2026-05-18': 101, '2026-05-29': 102, '2026-06-01': 103, '2026-06-02': 104, '2026-06-03': 105 };
  const A = { '2026-05-15': 50, '2026-05-18': 51, '2026-05-29': 52, '2026-06-01': 53, '2026-06-02': 54, '2026-06-03': 55 };
  const EDK = '2026-06-10';
  const full = buildCloseEvalSeries(P, DATES, 'portfolio', { A, B }, {}, EDK);
  const partial = buildCloseEvalSeries(P, DATES, 'portfolio', { B }, {}, EDK);       // A 미도착(부팅 중간 상태)
  const empty = buildCloseEvalSeries(P, DATES, 'portfolio', {}, {}, EDK);            // 빈 맵(옛 부팅 첫 렌더)

  // #1 최종값 — 편입 이후는 B+A
  eq('#1 전 종목 도착 시 편입 이후 날짜 = 10×B + 5×A', [full.get('2026-06-01'), full.get('2026-06-03')], [10 * 103 + 5 * 53, 10 * 105 + 5 * 55]);
  // #1b 중간값 회귀 기록 — B만 도착하면 편입 이후 날짜가 B-only carry-forward(마지막 allExact = 05-29)로 남는다.
  //     이 값이 화면에 보이는 것이 곧 '부팅 중 과거 평가액 흔들림'이다(STOCK-first + 단일 커밋이 없애는 상태).
  eq('#1b 부분 맵(B만)에서 편입 이후 날짜는 B-only carry-forward(=10×102) — 최종값과 다르다',
    [partial.get('2026-06-01'), partial.get('2026-06-03'), partial.get('2026-06-03') !== full.get('2026-06-03')],
    [10 * 102, 10 * 102, true]);
  // #1c 편입 전 날짜는 부분 맵에서도 최종값과 같다(= 흔들리는 범위는 편입 경계 이후뿐)
  eq('#1c 편입 전(05-29) 값은 부분 맵과 최종값이 같다', partial.get('2026-05-29'), full.get('2026-05-29'));
  // #1d 빈 맵(옛 첫 렌더)은 어느 날짜도 미설정 → 호출부 저장값 폴백(= 부팅 직후 S0 상태)
  eq('#1d 빈 맵에서는 어떤 날짜도 설정되지 않는다(저장값 폴백)', empty.size, 0);
  // #1e 오늘(edk)은 항상 미설정
  eq('#1e 오늘(effectiveDateKey)은 미설정', full.get(EDK), undefined);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── 파트① 순수 함수 (src/stockHistorySync.ts 직접 import — Phase 2 영속 마커·증분 조회) ──');
let SH = null;
try {
  SH = await import(pathToFileURL(join(ROOT, 'src/stockHistorySync.ts')).href);
} catch (e) {
  const unsupported = e && (e.code === 'ERR_UNKNOWN_FILE_EXTENSION' || /Unknown file extension/.test(String(e.message)));
  if (unsupported) console.log(`  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 파트①(stockHistorySync)을 건너뜁니다 (${e.code || e.message}).`);
  else { fail++; console.log(`  ✗ src/stockHistorySync.ts 를 import하지 못했습니다: ${e.message}`); }
}
if (SH) {
  const { normalizeStockMeta, mergeStockMeta, planKorHistoryFetch, markerLastDateOf, shiftIsoDays, daysBetweenIso,
          pruneStockMeta, MARKER_FULL_REFRESH_DAYS, MIN_CACHED_KEYS_FOR_INCREMENTAL, REAL_CLOSE_MARKER_VERSION } = SH;
  eq('#2 상수 — 전체 재조회 30일 · 증분 최소 캐시 키 3', [MARKER_FULL_REFRESH_DAYS, MIN_CACHED_KEYS_FOR_INCREMENTAL], [30, 3]);
  eq('#2b 마커 세대 = 2(KIS 100건 상한 페이지 넘김 서버)', REAL_CLOSE_MARKER_VERSION, 2);

  // ── normalizeStockMeta ──
  eq('#3 meta 부재/손상은 빈 마커(미마이그로 강등)', [normalizeStockMeta(undefined), normalizeStockMeta(null), normalizeStockMeta('x'), normalizeStockMeta({ realClose: [] })].map(m => Object.keys(m.realClose).length), [0, 0, 0, 0]);
  eq('#3b 손상 항목만 버리고 정상 항목은 남긴다(날짜 형식·필드 누락)',
    normalizeStockMeta({ realClose: { A: { at: '2026-09-01', lastDate: '2026-09-03' }, B: { at: 'bad', lastDate: '2026-09-03' }, C: { at: '2026-09-01' }, D: null, E: { at: '2026-09-01', lastDate: '2026-9-3' } } }).realClose,
    { A: { at: '2026-09-01', lastDate: '2026-09-03' } });
  {
    const once = normalizeStockMeta({ realClose: { A: { at: '2026-09-01', lastDate: '2026-09-03', extra: 1 } } });
    eq('#3c 정규화 멱등(+여분 필드 제거)', normalizeStockMeta(once), once);
    eq('#3c-2 여분 필드가 제거된다', Object.keys(once.realClose.A).sort(), ['at', 'lastDate']);
  }
  {
    const base = { at: '2026-09-01', lastDate: '2026-09-03' };
    const n = normalizeStockMeta({ realClose: { A: { ...base, v: 2 }, B: { ...base, v: 0 }, C: { ...base, v: 1.5 }, D: { ...base, v: '2' }, E: { ...base, v: null } } }).realClose;
    eq('#3d 세대 v는 양의 정수만 남기고 손상값은 버린다(= 구세대로 강등 → 전체 조회)',
      [n.A.v, 'v' in n.B, 'v' in n.C, 'v' in n.D, 'v' in n.E], [2, false, false, false, false]);
    eq('#3e v가 있는 마커도 정규화 멱등', normalizeStockMeta({ realClose: n }).realClose, n);
  }

  // ── mergeStockMeta ──
  eq('#4 병합은 lastDate가 늦은 쪽(동률이면 at이 늦은 쪽) 채택 + 입력 불변',
    (() => { const base = { A: { at: '2026-08-01', lastDate: '2026-08-10' }, B: { at: '2026-08-01', lastDate: '2026-08-10' } };
             const inc = { A: { at: '2026-08-02', lastDate: '2026-08-09' }, B: { at: '2026-08-03', lastDate: '2026-08-10' }, C: { at: '2026-08-05', lastDate: '2026-08-05' } };
             const out = mergeStockMeta(base, inc);
             return [out.A.at, out.B.at, out.C.at, base.A.at, Object.keys(base).length]; })(),
    ['2026-08-01', '2026-08-03', '2026-08-05', '2026-08-01', 2]);
  {
    const v1 = { at: '2026-10-16', lastDate: '2026-10-15' };            // 같은 날 구서버로 세운 마커
    const v2 = { at: '2026-10-16', lastDate: '2026-10-15', v: 2 };      // 방금 페이지 넘김 응답으로 세운 마커
    eq('#4b 세대가 높은 마커가 이긴다 — 날짜가 같아도 v2가 v1을 대체하고, v1은 lastDate가 늦어도 v2를 밀어내지 못한다',
      [mergeStockMeta({ A: v1 }, { A: v2 }).A.v, mergeStockMeta({ A: v2 }, { A: { at: '2026-10-17', lastDate: '2026-10-16' } }).A.v,
       mergeStockMeta({ A: v2 }, { A: { ...v2, lastDate: '2026-10-16', at: '2026-10-17' } }).A.lastDate],
      [2, 2, '2026-10-16']);
  }

  // ── 날짜 산술 ──
  eq('#5 shiftIsoDays/daysBetweenIso — 월·연 경계', [shiftIsoDays('2026-01-01', -1), shiftIsoDays('2026-02-28', 1), daysBetweenIso('2026-08-01', '2026-09-01'), daysBetweenIso('2026-09-01', '2026-08-31')], ['2025-12-31', '2026-03-01', 31, -1]);

  // ── planKorHistoryFetch ──
  const rich = (n = 10) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`2026-08-${String(i + 1).padStart(2, '0')}`, 100 + i]));
  const O = { force: false, todayKST: '2026-09-04', lastTradingDay: '2026-09-03' };
  // 픽스처는 현재 세대(v: 2) 마커 — v가 없으면 구세대라 #6c·#6d가 전부 full로 바뀐다(#6j가 그 규칙을 따로 단언).
  const fresh = { at: '2026-09-01', lastDate: '2026-09-03', v: 2 };
  const stale = { at: '2026-09-01', lastDate: '2026-08-29', v: 2 };
  const old = { at: '2026-08-01', lastDate: '2026-09-03', v: 2 };       // at이 34일 전 → full
  const edge = { at: '2026-08-05', lastDate: '2026-09-03', v: 2 };      // 정확히 30일 → 아직 증분/skip
  eq('#6 마커 없음 = full', planKorHistoryFetch(['A'], { A: rich() }, {}, O), { full: ['A'], incremental: [], skip: [] });
  eq('#6b 캐시 키 ≤ 3이면 마커가 신선해도 full(단일 stamp 오판 방지)', planKorHistoryFetch(['A'], { A: rich(3) }, { A: fresh }, O).full, ['A']);
  eq('#6c 마커 신선(lastDate ≥ lastTradingDay) = skip', planKorHistoryFetch(['A'], { A: rich() }, { A: fresh }, O), { full: [], incremental: [], skip: ['A'] });
  eq('#6d 마커 낡음 = incremental', planKorHistoryFetch(['A'], { A: rich() }, { A: stale }, O), { full: [], incremental: ['A'], skip: [] });
  eq('#6e force = 전부 full(마커 무시)', planKorHistoryFetch(['A', 'B'], { A: rich(), B: rich() }, { A: fresh, B: stale }, { ...O, force: true }), { full: ['A', 'B'], incremental: [], skip: [] });
  eq('#6f 마커 at이 30일 초과면 full(과거 정정 흡수), 정확히 30일은 아직 아님', [planKorHistoryFetch(['A'], { A: rich() }, { A: old }, O).full, planKorHistoryFetch(['A'], { A: rich() }, { A: edge }, O).skip], [['A'], ['A']]);
  eq('#6g 손상 마커(normalize가 버림) = full', planKorHistoryFetch(['A'], { A: rich() }, normalizeStockMeta({ realClose: { A: { at: 'bad', lastDate: '2026-09-03' } } }).realClose, O).full, ['A']);
  {
    const p = planKorHistoryFetch(['A', 'B', 'C', 'A', '', 'D'], { A: rich(), B: rich(), C: rich(2), D: rich() }, { A: fresh, B: stale, D: fresh }, O);
    const all = [...p.full, ...p.incremental, ...p.skip].sort();
    eq('#6h 세 집합은 서로소이고 합 = 입력(중복·빈 코드 제거)', [all, new Set(all).size], [['A', 'B', 'C', 'D'], 4]);
    eq('#6h-2 분류', p, { full: ['C'], incremental: ['B'], skip: ['A', 'D'] });
  }
  eq('#6i map/meta가 null이어도 던지지 않는다', planKorHistoryFetch(['A'], null, null, O), { full: ['A'], incremental: [], skip: [] });
  {
    const v1 = { at: '2026-09-01', lastDate: '2026-09-03' };           // 페이지 넘김 이전 서버가 세운 마커
    eq('#6j 구세대 마커(v 없음·v:1)는 신선해도 full — 2년 구간마다 앞쪽이 빠진 응답을 한 번 다시 받아 실제종가로 덮는다',
      [planKorHistoryFetch(['A'], { A: rich() }, { A: v1 }, O).full, planKorHistoryFetch(['A'], { A: rich() }, { A: { ...v1, v: 1 } }, O).full,
       planKorHistoryFetch(['A'], { A: rich() }, { A: { ...v1, v: 2 } }, O).skip],
      [['A'], ['A'], ['A']]);
    eq('#6j-2 정규화가 버린 손상 v도 구세대로 본다(full)',
      planKorHistoryFetch(['A'], { A: rich() }, normalizeStockMeta({ realClose: { A: { ...v1, v: 'x' } } }).realClose, O).full, ['A']);
  }

  // ── markerLastDateOf ──
  eq('#7 lastDate = 응답 최대 날짜 중 오늘 미만(장중 당일 행 제외)', markerLastDateOf({ '2026-09-02': 1, '2026-09-03': 1, '2026-09-04': 1 }, '2026-09-04', null), '2026-09-03');
  eq('#7b 21:00 이후(settledToday=오늘)면 오늘 허용', markerLastDateOf({ '2026-09-03': 1, '2026-09-04': 1 }, '2026-09-04', '2026-09-04'), '2026-09-04');
  // ── pruneStockMeta — 맵이 보증하지 못하는 마커는 버린다(저장 직전 최종 방어선) ──
  {
    const meta = { A: { at: '2026-09-01', lastDate: '2026-09-03' }, B: { at: '2026-09-01', lastDate: '2026-09-03' }, C: { at: '2026-09-01', lastDate: '2026-09-03' } };
    const map = { A: { '2026-09-02': 1, '2026-09-03': 2 }, B: { '2026-09-02': 1 } };   // B는 lastDate 키 없음, C는 코드 자체가 없음
    eq('#7d 맵에 lastDate 키가 있는 마커만 남는다(스테이징 중 저장으로 생기는 스큐 차단)', pruneStockMeta(meta, map), { A: { at: '2026-09-01', lastDate: '2026-09-03' } });
    eq('#7e 맵이 비면 전부 버린다 / meta가 비면 빈 객체', [pruneStockMeta(meta, {}), pruneStockMeta({}, map), pruneStockMeta(null, null)], [{}, {}, {}]);
    eq('#7f 손상 마커(lastDate 형식 불량)도 버린다', pruneStockMeta({ X: { at: '2026-09-01', lastDate: 'bad' } }, { X: { bad: 1 } }), {});
    eq('#7g 입력을 변형하지 않는다', [Object.keys(meta).length, Object.keys(map).length], [3, 2]);
    eq('#7h 남는 마커의 세대 v는 그대로 저장된다(빠지면 다음 세션이 구세대로 보고 매번 전체 조회)',
      pruneStockMeta({ A: { at: '2026-09-01', lastDate: '2026-09-03', v: 2 } }, map).A, { at: '2026-09-01', lastDate: '2026-09-03', v: 2 });
  }
  eq('#7c 미래 날짜·손상 키 무시, 채택할 날짜 없으면 null', [markerLastDateOf({ '2026-09-05': 1, 'bad': 1 }, '2026-09-04', null), markerLastDateOf({}, '2026-09-04', null), markerLastDateOf(null, '2026-09-04', null)], [null, null, null]);
}

// ─────────────────────────────────────────────────────────────────────────────
// KIS 일별 시세 페이지 넘김(api/_kisDaily.ts 직접 import · 가짜 fetch).
// 사고(2026-10-16): KIS FHKST03010100은 호출당 최대 100건(구간의 **최근** 100거래일)만 주는데 서버가 2년 구간을
// 한 번씩만 불러 구간마다 앞쪽 ~390거래일을 버렸고(partial:false), 클라이언트가 그 빈 날짜를 fchart 수정종가로
// 채웠다(480040 2026-05-14 실제 19,245 vs 차트 16,509). 가짜 KIS는 그 상한 동작을 그대로 흉내 낸다.
console.log('\n── 파트① KIS 일별 시세 페이지 넘김 (api/_kisDaily.ts 직접 import) ──');
let KD = null;
try {
  KD = await import(pathToFileURL(join(ROOT, 'api/_kisDaily.ts')).href);
} catch (e) {
  const unsupported = e && (e.code === 'ERR_UNKNOWN_FILE_EXTENSION' || /Unknown file extension/.test(String(e.message)));
  if (unsupported) console.log(`  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 이 파트를 건너뜁니다 (${e.code || e.message}).`);
  else { fail++; console.log(`  ✗ api/_kisDaily.ts 를 import하지 못했습니다: ${e.message}`); }
}
if (KD) {
  const { fetchKisDailyRange, prevYmd, KIS_DAILY_PAGE_CAP } = KD;
  // 평일 거래일 생성(YYYYMMDD) — 휴장일은 무시해도 상한 동작 검증에는 충분하다.
  const weekdays = (from, to) => {
    const out = [];
    const t = new Date(Date.UTC(+from.slice(0, 4), +from.slice(4, 6) - 1, +from.slice(6, 8)));
    const end = Date.UTC(+to.slice(0, 4), +to.slice(4, 6) - 1, +to.slice(6, 8));
    for (; t.getTime() <= end; t.setUTCDate(t.getUTCDate() + 1)) {
      const w = t.getUTCDay();
      if (w !== 0 && w !== 6) out.push(t.toISOString().slice(0, 10).replace(/-/g, ''));
    }
    return out;
  };
  const DAYS = weekdays('20240102', '20251231');
  const priceOf = (d) => 10000 + (+d.slice(2)) % 997;
  // 가짜 KIS: 구간 [D1, D2]의 최근 100거래일만(내림차순) 돌려준다. opts로 실패·이상 응답을 주입한다.
  const fakeKis = (opts = {}) => {
    const calls = [];
    const f = async (url) => {
      const q = new URL(url).searchParams;
      const d1 = q.get('FID_INPUT_DATE_1'), d2 = q.get('FID_INPUT_DATE_2');
      calls.push([d1, d2]);
      if (opts.failWhen && opts.failWhen(d1, d2, calls.length)) return { ok: false, status: 500, json: async () => ({}) };
      if (opts.rtFail) return { ok: true, status: 200, json: async () => ({ rt_cd: '1', msg1: 'EGW00201' }) };
      const inRange = (opts.ignoreRange ? DAYS : DAYS.filter(d => d >= d1 && d <= d2)).slice().sort().reverse();
      const page = inRange.slice(0, opts.cap ?? KIS_DAILY_PAGE_CAP).map(d => ({ stck_bsop_date: d, stck_clpr: String(opts.zeroOn?.has(d) ? 0 : priceOf(d)) }));
      return { ok: true, status: 200, json: async () => ({ rt_cd: '0', output2: page }) };
    };
    return { f, calls };
  };
  const base = { code: '480040', token: 't', appKey: 'k', appSecret: 's', retryDelaysMs: [] };
  const iso = (d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
  const expectAll = (from, to) => DAYS.filter(d => d >= from && d <= to).map(iso);
  const silence = async (fn) => { const e = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = e; } };

  eq('#K0 prevYmd — 월·연·윤년 경계', [prevYmd('20260101'), prevYmd('20260301'), prevYmd('20240301'), prevYmd('20261016')], ['20251231', '20260228', '20240229', '20261015']);
  {
    const k = fakeKis();
    const r = await fetchKisDailyRange({ ...base, dateFrom: '20240101', dateTo: '20251231', fetchImpl: k.f });
    const want = expectAll('20240101', '20251231');
    eq('#K1 2년 구간(≈520거래일)을 페이지로 넘겨 **전부** 받는다(옛 서버는 최근 100건뿐)',
      [Object.keys(r.data).sort().length, Object.keys(r.data).sort()[0], r.ok, r.truncated], [want.length, want[0], true, false]);
    // ⚠️ 옵셔널 체이닝 필수 — 페이지 넘김이 죽으면 calls[1]이 없어 스크립트가 통째로 죽고 결과가 '검출'로 위장된다.
    eq('#K1b 페이지 수 = ⌈건수/100⌉, 두 번째 페이지 끝 = 첫 페이지 최초일의 하루 전', [r.pages, k.calls[1]?.[1]],
      [Math.ceil(want.length / 100), prevYmd(DAYS.filter(d => d <= '20251231').slice(-100)[0])]);
    eq('#K1c 값은 그 날짜의 실제 종가(덮어쓰기·누락 없음)', r.data['2024-05-14'], priceOf('20240514'));
  }
  {
    const k = fakeKis();
    const r = await fetchKisDailyRange({ ...base, maxPages: 1, dateFrom: '20240101', dateTo: '20251231', fetchImpl: k.f });
    eq('#K2 (사고 재현) 한 번만 부르면 최근 100건뿐이다 — 상한에 걸려 멈췄으면 truncated로 드러난다',
      [Object.keys(r.data).length, r.truncated, Object.keys(r.data).sort()[0] > '2025-01-01'], [100, true, true]);
  }
  {
    const k = fakeKis();
    const r = await fetchKisDailyRange({ ...base, dateFrom: '20251001', dateTo: '20251231', fetchImpl: k.f });
    eq('#K3 100건 미만 구간은 1페이지로 끝난다', [r.pages, Object.keys(r.data).length, r.ok, r.truncated], [1, expectAll('20251001', '20251231').length, true, false]);
  }
  {
    const want = DAYS.filter(d => d <= '20251231').slice(-100);   // 정확히 100거래일 구간
    const k = fakeKis();
    const r = await fetchKisDailyRange({ ...base, dateFrom: want[0], dateTo: '20251231', fetchImpl: k.f });
    eq('#K4 정확히 100건이면 다음 페이지를 확인하고 구간 시작에서 멈춘다(누락 없음)',
      [Object.keys(r.data).length, r.ok, r.truncated, r.pages <= 2], [100, true, false, true]);
  }
  {
    const k = fakeKis({ failWhen: (d1, d2) => d2 < '20251231' });
    const r = await silence(() => fetchKisDailyRange({ ...base, dateFrom: '20240101', dateTo: '20251231', fetchImpl: k.f }));
    eq('#K5 둘째 페이지 실패 → ok=false(부분), 받은 첫 페이지는 남는다', [r.ok, Object.keys(r.data).length], [false, 100]);
  }
  {
    const k = fakeKis({ failWhen: (d1, d2, n) => n === 1 });
    const r = await silence(() => fetchKisDailyRange({ ...base, retryDelaysMs: [0], dateFrom: '20251001', dateTo: '20251231', fetchImpl: k.f }));
    eq('#K6 실패 후 재시도 성공이면 ok=true(초당 한도 회복)', [r.ok, Object.keys(r.data).length, k.calls.length], [true, expectAll('20251001', '20251231').length, 2]);
  }
  {
    const k = fakeKis({ rtFail: true });
    const r = await silence(() => fetchKisDailyRange({ ...base, dateFrom: '20251001', dateTo: '20251231', fetchImpl: k.f }));
    eq('#K7 rt_cd≠0(초당 한도 등)은 실패로 친다', [r.ok, Object.keys(r.data).length], [false, 0]);
  }
  {
    const k = fakeKis();
    const r = await fetchKisDailyRange({ ...base, deadlineAt: Date.now() - 1, dateFrom: '20240101', dateTo: '20251231', fetchImpl: k.f });
    eq('#K8 시한이 지났으면 부르지 않고 truncated', [r.pages, r.truncated, k.calls.length], [0, true, 0]);
  }
  {
    const k = fakeKis({ ignoreRange: true });
    const r = await fetchKisDailyRange({ ...base, dateFrom: '20240101', dateTo: '20250630', fetchImpl: k.f });
    eq('#K9 구간 끝을 무시하는 응답이면 같은 요청을 반복하지 않고 멈춘다(truncated)', [r.truncated, k.calls.length <= 2], [true, true]);
  }
  {
    // 꽉 찬 페이지에 종가 0(거래정지) 행이 섞여도 '날짜가 있는 행 수'로 상한을 판정해 다음 페이지를 부른다.
    const last100 = DAYS.filter(d => d <= '20251231').slice(-100);
    const k = fakeKis({ zeroOn: new Set(last100.slice(0, 3)) });
    const r = await fetchKisDailyRange({ ...base, dateFrom: '20250101', dateTo: '20251231', fetchImpl: k.f });
    eq('#K10 종가 0 행이 있어도 꽉 찬 페이지면 앞쪽을 계속 받는다(0 종가는 저장하지 않음)',
      [Object.keys(r.data).length, r.pages >= 2, r.data[iso(last100[0])]], [expectAll('20250101', '20251231').length - 3, true, undefined]);
  }
  eq('#K11 구간이 뒤집혔거나 날짜 형식이 틀리면 부르지 않는다',
    [(await fetchKisDailyRange({ ...base, dateFrom: '20251231', dateTo: '20250101', fetchImpl: fakeKis().f })).pages,
     (await fetchKisDailyRange({ ...base, dateFrom: '2025-01-01', dateTo: '20251231', fetchImpl: fakeKis().f })).pages], [0, 0]);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── 파트① 순수 함수 — Phase 3 스테이징(mergeCodeHistory 이전·applyStagedMerges·도착 순서 무관성) ──');
if (SH) {
  const { mergeCodeHistory, applyStagedMerges, mergeStagedPatch } = SH;
  // useStockData에서 이전하기 **전** 본문을 문자 그대로 옮긴 미러 — 이전 과정에서 한 글자라도 바뀌면 여기서 갈린다.
  const mergeCodeHistoryMirror = (base, sources) => {
    const merged = { ...(base || {}) };
    const { overwrite, gapFill } = sources || {};
    if (gapFill) {
      for (const [d, price] of Object.entries(gapFill)) {
        if (merged[d] === undefined) merged[d] = price;
      }
    }
    if (overwrite) {
      for (const [d, price] of Object.entries(overwrite)) {
        merged[d] = price;
      }
    }
    return merged;
  };
  const cases = [
    ['overwrite만', { a: 1, b: 2 }, { overwrite: { b: 20, c: 30 } }],
    ['gapFill만(기존 키는 유지)', { a: 1, b: 2 }, { gapFill: { b: 99, c: 3 } }],
    ['양쪽 겹치는 키 → overwrite가 이긴다', { a: 1 }, { gapFill: { a: 5, b: 6 }, overwrite: { b: 60 } }],
    ['빈 base', {}, { overwrite: { a: 1 }, gapFill: { b: 2 } }],
    ['null base·null sources', null, null],
    ['base에 undefined 값이면 gapFill이 채운다', { a: undefined, b: 2 }, { gapFill: { a: 7 } }],
    ['gapFill·overwrite null', { a: 1 }, { gapFill: null, overwrite: null }],
    ['같은 키를 양쪽에 — 순서 불변(gapFill 먼저·overwrite 나중)', { x: 1 }, { overwrite: { x: 2 }, gapFill: { x: 3 } }],
  ];
  for (const [label, base, src] of cases) {
    eq(`#8 mergeCodeHistory 미러 일치 — ${label}`, mergeCodeHistory(base, src), mergeCodeHistoryMirror(base, src));
  }
  {
    const base = { a: 1 };
    const out = mergeCodeHistory(base, { overwrite: { a: 2, b: 3 } });
    eq('#8b 입력 불변 + 항상 새 객체', [base.a, 'b' in base, out !== base], [1, false, true]);
  }

  // ── applyStagedMerges ──
  const prev = { A: { d1: 100, d2: 101 }, B: { d1: 200 }, C: { d1: 300 } };
  eq('#9 빈/누락 staged → prev 참조 그대로', [applyStagedMerges(prev, {}) === prev, applyStagedMerges(prev, null) === prev, applyStagedMerges(prev, undefined) === prev], [true, true, true]);
  {
    const staged = { A: { overwrite: { d2: 111, d3: 112 }, gapFill: { d1: 1, d4: 104 } }, B: { replace: { d1: 201, d2: 202 }, deleteKeys: ['d1'] } };
    const out = applyStagedMerges(prev, staged);
    // 코드별 순차 setState와 값 동일
    const seqA = mergeCodeHistory(prev.A, { gapFill: staged.A.gapFill, overwrite: staged.A.overwrite });
    const bTmp = { ...prev.B }; delete bTmp.d1; Object.assign(bTmp, staged.B.replace);
    eq('#9b 코드별 순차 병합과 값이 같다(A: gapFill→overwrite, B: deleteKeys→replace)', [out.A, out.B], [seqA, bTmp]);
    eq('#9c A: overwrite가 gapFill을 이기고 기존 키는 gapFill이 못 덮는다', [out.A.d1, out.A.d2, out.A.d3, out.A.d4], [100, 111, 112, 104]);
    eq('#9d B: deleteKeys → replace 순서(지운 키를 replace가 되살린다)', out.B, { d1: 201, d2: 202 });
    ok('#9e 건드리지 않은 코드(C)의 내부 참조 보존 + prev 불변', out.C === prev.C && prev.A.d2 === 101 && !('d3' in prev.A) && out !== prev);
  }
  eq('#9f deleteKeys는 지정 키만 지운다', applyStagedMerges({ F: { d1: 1, d2: 2, d3: 3 } }, { F: { deleteKeys: ['d2'] } }).F, { d1: 1, d3: 3 });
  eq('#9g replace는 Object.assign 의미(기존 키 덮고 새 키 추가)', applyStagedMerges({ F: { d1: 1, d2: 2 } }, { F: { replace: { d2: 20, d3: 30 } } }).F, { d1: 1, d2: 20, d3: 30 });
  eq('#9h prev가 null이어도 던지지 않는다', applyStagedMerges(null, { A: { overwrite: { d1: 1 } } }), { A: { d1: 1 } });
  eq('#9i mergeStagedPatch — 뒤 패치가 같은 키를 이기고 deleteKeys는 합집합',
    mergeStagedPatch({ overwrite: { a: 1, b: 2 }, deleteKeys: ['x'] }, { overwrite: { b: 3 }, gapFill: { c: 4 }, deleteKeys: ['x', 'y'] }),
    { overwrite: { a: 1, b: 3 }, gapFill: { c: 4 }, deleteKeys: ['x', 'y'] });

  // ── 도착 순서 무관성: Drive 맵 D + 코드별 응답을 20순열로 순차 병합 == 한 번에 applyStagedMerges ──
  const D = {
    A: { '2026-05-15': 100, '2026-05-18': 101, '2026-05-29': 102 },
    B: { '2026-05-15': 50, '2026-05-18': 51, '2026-05-29': 52 },
    F: { '2026-05-15': 1000, '2026-06-06': 1001 },
    U: { '2026-05-15': 10 },
  };
  const R = {
    A: { overwrite: { '2026-05-29': 102, '2026-06-01': 103, '2026-06-02': 104, '2026-06-03': 105 }, gapFill: { '2026-05-14': 99, '2026-05-18': 90 } },
    B: { overwrite: { '2026-06-01': 53, '2026-06-02': 54, '2026-06-03': 55 } },
    F: { replace: { '2026-06-01': 1002, '2026-06-02': 1003 }, deleteKeys: ['2026-06-06'] },
    U: { overwrite: { '2026-06-01': 11 } },
  };
  const perms = (arr) => arr.length <= 1 ? [arr] : arr.flatMap((x, i) => perms([...arr.slice(0, i), ...arr.slice(i + 1)]).map(p => [x, ...p]));
  const orders = perms(Object.keys(R)).slice(0, 20);
  const oneShot = applyStagedMerges(D, R);
  let sameAll = true;
  for (const order of orders) {
    let m = D;
    for (const code of order) m = applyStagedMerges(m, { [code]: R[code] });
    if (JSON.stringify(m) !== JSON.stringify(oneShot)) { sameAll = false; break; }
  }
  ok(`#10 코드별 순차 병합 ${orders.length}순열 == 한 번에 applyStagedMerges (도착 순서 무관)`, orders.length === 20 && sameAll);
  eq('#10b 한 번에 병합한 최종값 — A: gapFill은 캐시 없는 날짜만, overwrite는 덮는다 / F: stale 키 삭제', [oneShot.A['2026-05-18'], oneShot.A['2026-05-14'], oneShot.A['2026-06-03'], 'F' in oneShot && oneShot.F['2026-06-06']], [101, 99, 105, undefined]);
  if (U) {
    const { buildCloseEvalSeries } = U;
    const P2 = { id: 'P', accountType: 'portfolio', baselineDate: '2026-05-15', manualPriceOverrides: {}, holdingSnapshots: [
      { date: '2026-05-15', kind: 'baseline', items: [{ type: 'stock', code: 'B', quantity: 10 }] },
      { date: '2026-06-01', kind: 'auto', items: [{ type: 'stock', code: 'B', quantity: 10 }, { type: 'stock', code: 'A', quantity: 5 }] },
    ] };
    const DATES = ['2026-05-15', '2026-05-18', '2026-05-29', '2026-06-01', '2026-06-02', '2026-06-03'];
    const want = [...buildCloseEvalSeries(P2, DATES, 'portfolio', oneShot, {}, '2026-06-10').entries()];
    let evalSame = true;
    for (const order of orders) {
      let m = D;
      for (const code of order) m = applyStagedMerges(m, { [code]: R[code] });
      const got = [...buildCloseEvalSeries(P2, DATES, 'portfolio', m, {}, '2026-06-10').entries()];
      if (JSON.stringify(got) !== JSON.stringify(want)) { evalSame = false; break; }
    }
    ok('#10c 그 최종 맵들에 대한 buildCloseEvalSeries 결과도 전 순열에서 동일(표시 계층 입력 등가)', evalSame && want.length === 6);
  }

  // ── A/B 의도된 차이 1건: 캐시에 있던 날짜에 fchart(수정종가) gapFill이 들어오고 KIS 응답에는 없는 경우 ──
  //    옛 순서(빈 맵 → 코드별 병합 → Drive 베이스 + 메모리 우선)는 수정종가가 Drive 캐시(실제종가)를 덮었다(규약 위반).
  //    새 순서(Drive → 스테이징 1회 커밋)는 규약대로 캐시가 이긴다. 그 외 diff 0건.
  {
    const DA = { d1: 100, d2: 101, d3: 102 };
    const KIS = { d3: 102, d4: 103 };
    const FCH = { d0: 90, d2: 95, d4: 99 };
    const mem = mergeCodeHistory({}, { overwrite: KIS, gapFill: FCH });          // 옛: 빈 메모리에서 시작한 코드별 병합
    const oldA = { ...DA, ...mem };                                                // 옛: Drive 베이스 + 메모리 우선(applyStockData)
    const newA = applyStagedMerges({ A: DA }, { A: { overwrite: KIS, gapFill: FCH } }).A;
    const diffKeys = [...new Set([...Object.keys(oldA), ...Object.keys(newA)])].filter(k => oldA[k] !== newA[k]).sort();
    eq('#11 옛 순서 vs 새 순서의 diff는 정확히 (fchart ∩ 캐시) ∖ KIS = d2 하나', diffKeys, ['d2']);
    eq('#11b 그 날짜는 옛 순서=수정종가(95, 규약 위반) / 새 순서=Drive 실제종가(101)', [oldA.d2, newA.d2], [95, 101]);
    eq('#11c 나머지 키는 값이 같다', [oldA.d0, oldA.d1, oldA.d3, oldA.d4], [newA.d0, newA.d1, newA.d3, newA.d4]);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── 파트② 소스 텍스트 가드 — Phase 1 (순서·중복 제거·게이트) ──');
{
  const dsRaw = read('src/hooks/useDriveSync.ts');
  const ds = stripComments(dsRaw);
  const appRaw = read('src/App.tsx');
  const app = stripComments(appRaw);
  const sdRaw = read('src/hooks/useStockData.ts');
  const sd = stripComments(sdRaw);
  const acRaw = read('src/hooks/useAutoConfirmHistory.ts');
  const ac = stripComments(acRaw);

  // ── G1 loadFromDrive: STATE+MARKET+STOCK allSettled · STOCK 적용이 STATE 적용보다 앞 · 사이에 await 없음 ──
  const lfd = slice(ds, 'const loadFromDrive = async', 'const saveAllToDrive = async');
  ok('G1 loadFromDrive가 Promise.allSettled로 STATE·MARKET·STOCK을 함께 로드한다',
    lfd.length > 500 && /Promise\.allSettled\(\[/.test(lfd) && /DRIVE_FILES\.STOCK/.test(lfd) && /DRIVE_FILES\.STATE/.test(lfd));
  // ⚠️ '첫 applyStockData( 출현'으로 재면 지연 도착 경로(.then 안)의 호출이 대신 통과시킨다(변이로 실증한 죽은 단언)
  //    → fulfilled 분기 **블록 안**의 동기 호출을 본다.
  const FULFILLED = "if (stockRes.status === 'fulfilled' && stockRes.value !== STOCK_TIMED_OUT) {";
  const iStock = lfd.indexOf(FULFILLED);
  const fulfilledBlock = slice(lfd, FULFILLED, '} else if (stockRes.status');
  const iState = lfd.indexOf('applyStateData(');
  ok('G1b STOCK fulfilled 분기 안에서 applyStockData(driveMap)를 동기 호출하고, 그 분기가 applyStateData보다 앞이다(STOCK-first)',
    iStock > 0 && iState > 0 && iStock < iState && fulfilledBlock.length > 50 && /applyStockData\(driveMap, meta\);/.test(fulfilledBlock));
  ok('G1c fulfilled 분기 시작부터 applyStateData까지 await가 없다(같은 동기 블록 → 한 렌더로 배치)',
    iStock > 0 && iState > iStock && !/\bawait\b/.test(lfd.slice(iStock, iState)));
  ok('G1d STOCK 대기 상한(STOCK_HYDRATE_WAIT_MS)이 Promise.race 사용부에 있고 상수가 선언돼 있다',
    /Promise\.race\(\[stockLoad, [^\]]*STOCK_HYDRATE_WAIT_MS/.test(lfd) && /export const STOCK_HYDRATE_WAIT_MS = 10000;/.test(ds));
  ok('G1e STOCK 실패는 stockLoadFailedRef로 강등되고(STATE 적용을 막지 않는다) STATE 실패는 throw로 종전 catch 규약을 탄다',
    /stockRes\.status === 'rejected'[\s\S]{0,80}stockLoadFailedRef\.current = true/.test(lfd)
    && /if \(stateRes\.status === 'rejected'\) throw stateRes\.reason;/.test(lfd));
  ok('G1f 하이드레이션 성공 시 stockHydratedRef=true + lastSavedStockMapRef 시드(방금 받은 맵은 dirty가 아니다)',
    /stockHydratedRef\.current = true;\s*lastSavedStockMapRef\.current = hasMap \? driveMap : null;/.test(lfd));
  ok('G1g stateAppliedRef는 STATE 없음(신규) 분기와 applyStateData 직후 **두 곳**에서 선다',
    count(lfd, /stateAppliedRef\.current = true;/g) === 2
    && /applyStateData\(stateToApply, null, marketData, opts\);\s*stateAppliedRef\.current = true;/.test(lfd));

  // ── G2 applyStockData: refresh 예약 없음 · 빈 메모리면 같은 참조 채택 ──
  const asd = slice(app, 'const applyStockData = (driveStockMap, _meta?) => {', 'applyStockDataRef.current = applyStockData;');
  ok('G2 applyStockData 본문에 setTimeout·refreshPricesRef가 없다(부팅 3번째 refresh 부활 차단)',
    asd.length > 100 && !/setTimeout/.test(asd) && !/refreshPricesRef/.test(asd));
  ok('G2b applyStockData는 메모리가 비어 있으면 Drive 맵을 같은 참조로 채택한다(참조 비교 dirty와 짝)',
    /if \(Object\.keys\(prev\)\.length === 0\) return driveStockMap;/.test(asd));

  // ── G3 로드 effect(bgTimer): 강제 복귀 없음 · STOCK 별도 로드 없음 · 오버레이 해제가 첫 갱신보다 앞 ──
  const bg = slice(app, 'const bgTimer = setTimeout(async () => {', '}, 400);');
  ok('G3 로드 effect에 setShowIntegratedDashboard(true)(강제 복귀)가 없다', bg.length > 1000 && !/setShowIntegratedDashboard\(true\)/.test(bg));
  ok('G3b 로드 effect에 loadStockFromDrive( 호출이 없다(STOCK은 loadFromDrive가 포함)', bg.length > 1000 && !/loadStockFromDrive\(/.test(bg));
  const iAwait = bg.indexOf('awaitingSettleRef.current = true;');
  const iBootSeq = bg.indexOf('setBootRefreshSeq(');
  // ⚠️ 로드 effect는 오버레이를 **닫지 않는다**(사용자 확정 2026-09) — 로딩 팝업이 과거 종가 동기화까지 담당하고,
  //    닫히는 순간 앱이 완전한 상태여야 한다. 여기서는 '정착을 기다린다'는 표시만 세우고, 해제는 정착 effect가 맡는다.
  ok('G3c 로드 effect는 오버레이를 닫지 않고 awaitingSettleRef만 세운다(해제는 정착 effect 한 곳)',
    iAwait > 0 && iBootSeq > iAwait && !/setIsInitialLoading\(false\)/.test(bg));
  ok('G3d 첫 갱신 완료를 기다린 뒤 initSession·isInitialLoad 해제가 온다(순서 유지)',
    /await \(started \? started\.run : refreshPrices\(\)\);/.test(bg)
    && bg.indexOf('await (started') < bg.indexOf('initSession();') && bg.indexOf('initSession();') < bg.indexOf('isInitialLoad.current = false'));
  ok('G3e 부수 로드(세금·알림로그·설정·공지)는 트리거 뒤·완료 대기 앞에서 종전 순서대로 await된다(시작만 병행)',
    iBootSeq > 0 && bg.indexOf('DRIVE_FILES.DIVIDEND_TAX') > iBootSeq && bg.indexOf('action=getNotifications') < bg.indexOf('await (started'));
  // 첫 갱신 effect는 ref 동기화 effect(portfoliosRef)보다 **뒤**에 선언돼야 한다 — 선언 순서 = 실행 순서.
  const iRefSync = app.indexOf('useEffect(() => { portfoliosRef.current = portfolios; }, [portfolios]);');
  const iBootEff = app.indexOf('}, [bootRefreshSeq]);');
  ok('G3f 부팅 첫 갱신 effect가 portfoliosRef 동기화 effect보다 뒤에 선언돼 있다(신선한 ref 보장)',
    iRefSync > 0 && iBootEff > iRefSync && /resolve\?\.\(\{ run \}\);/.test(app));

  // ── G4 refreshPrices 재진입 가드 · 탭 전환 effect 부팅 게이트 ──
  const rp = slice(sd, 'const refreshPrices = (options', 'const refreshPricesRef = useRef(refreshPrices);');
  ok('G4 refreshPrices 진입부가 refreshInFlightRef로 재진입을 막고 같은 Promise를 돌려준다',
    rp.length > 100 && /if \(refreshInFlightRef\.current\) \{/.test(rp) && /return refreshInFlightRef\.current;/.test(rp)
    && /refreshInFlightRef\.current = run;/.test(rp));
  ok('G4a force는 pendingForceRef로 1건만 큐잉되고 완료 후 1회 재실행된다',
    /if \(force\) pendingForceRef\.current = true;/.test(rp) && /pendingForceRef\.current = false; refreshPrices\(\{ force: true \}\);/.test(rp));
  const tab = slice(app, 'autoFundHistoryRef.current = null;', '}, [activePortfolioId]);');
  ok('G4c 계좌 탭 전환 effect는 부팅 중(isInitialLoad) refresh를 쏘지 않는다',
    tab.length > 50 && tab.indexOf('if (isInitialLoad.current) return;') > 0
    && tab.indexOf('if (isInitialLoad.current) return;') < tab.indexOf('refreshPrices();'));

  // ── G6 스테이징 단일 커밋(Phase 3): 스트림 구간에 코드별 setStockHistoryMap 부재 ──
  const rpiG6 = slice(sd, 'const refreshPricesInner = async', 'const refreshPrices = (options');
  const korTaskG6 = slice(rpiG6, 'const korTasks = korCodesNeedingHistory.map(code => async () => {', 'const KIS_CONCURRENCY');
  ok('G6 korTasks(증분·전체)는 setStockHistoryMap 없이 stage(code, …)로만 적재한다',
    korTaskG6.length > 500 && !/setStockHistoryMap\(/.test(korTaskG6) && count(korTaskG6, /stage\(code, /g) >= 2);
  const fap = slice(sd, 'const fetchAllPortfoliosPrices = async', 'const hasAnyResult =');
  const fapAll = slice(fap, 'await Promise.all([', ']);');
  ok('G6b fetchAllPortfoliosPrices: 코드별 stamp는 stampStaging에 모으고(setStockHistoryMap 부재) Promise.all 뒤 1회 커밋 + stampDateFor 유지',
    fapAll.length > 300 && !/setStockHistoryMap\(/.test(fapAll) && count(fapAll, /stampStaging\[code\] = \{ overwrite:/g) === 2
    && /stampDateFor\(/.test(fapAll) && count(fap, /setStockHistoryMap\(prev => applyStagedMerges\(prev, stampStaging\)\)/g) === 1);
  const nav = slice(rpiG6, 'const allFundCodes = Object.keys(fundStartByCode)', 'const [kRes, sRes, nRes]');
  ok('G6c 펀드 NAV 스트림은 stage(code, { replace, deleteKeys })로만 적재하고 streams에 실린다',
    nav.length > 500 && !/setStockHistoryMap\(/.test(nav) && /stage\(code, \{ replace: hist \|\| null, deleteKeys: staleWeekendKeys \}\);/.test(nav)
    && /streams\.push\(Promise\.all\(allFundCodes\.map\(code => tracked\(/.test(nav));
  ok('G6d US 이력 스트림도 stage(code, { overwrite })이고 streams에 실린다',
    /stage\(code, \{ overwrite: r\.data \}\)/.test(rpiG6) && /streams\.push\(Promise\.all\(\[\s*runWithConcurrency\(korTasks\.map\(tracked\)/.test(rpiG6));
  ok('G6e refreshPricesInner 안에 saveAllToDrive 직접 호출이 없다(저장은 commitStaged 한 곳)',
    rpiG6.length > 1000 && !/saveAllToDrive\(/.test(rpiG6));
  ok('G6f 겹친 패스 방어 — 스테이징 ∪ in-flight 코드는 계획(KR·US·NAV)에서 제외한다(skipCode)',
    /const skipCode = \(c: string\) => !!stagedNow\[c\] \|\| inFlight\.has\(c\);/.test(rpiG6)
    && /planKorHistoryFetch\(\[\.\.\.allKoreanCodes\]\.filter\(c => !skipCode\(c\)\)/.test(rpiG6)
    && /if \(skipCode\(code\)\) return false;/.test(rpiG6) && /Object\.keys\(fundStartByCode\)\.filter\(c => !skipCode\(c\)\)/.test(rpiG6));
  ok('G6g commitStaged: 스테이징·마커를 함께 비우고, 둘 다 비면 저장 예약도 하지 않으며, 마커는 맵과 같은 순간 승격한다',
    /const staged = historyStagingRef\.current;\s*const pendingMeta = pendingMetaRef\.current;\s*historyStagingRef\.current = \{\};\s*pendingMetaRef\.current = \{\};/.test(sd)
    && /if \(Object\.keys\(staged\)\.length === 0 && Object\.keys\(pendingMeta\)\.length === 0\) return;/.test(sd)
    && /if \(Object\.keys\(pendingMeta\)\.length > 0\) stockMetaRef\.current = mergeStockMeta\(stockMetaRef\.current, pendingMeta\);/.test(sd)
    && /if \(Object\.keys\(staged\)\.length > 0\) setStockHistoryMap\(prev => applyStagedMerges\(prev, staged\)\);/.test(sd));

  // ── G7 쓰기 게이트(Phase 3): 자동확정 = settled && !partial · 백필 효과#2 = settled · 임시 게이트 식별자 부재 ──
  const acEff = slice(ac, 'useEffect(() => {', '}, [stockHistoryMap');
  ok('G7 useAutoConfirmHistory effect 첫 줄이 histPhase/histPartial 게이트이고 deps에 둘 다 있다',
    /^useEffect\(\(\) => \{\s*if \(histPhase !== 'settled' \|\| histPartial\) return;/.test(acEff) && /histPhase, histPartial\]\);/.test(ac));
  const hbRaw = read('src/hooks/useHistoryBackfill.ts');
  const hb = stripComments(hbRaw);
  const hbEff1 = slice(hb, 'const typeById = new Map', '}, [portfolioSummaries, activePortfolioId, effectiveDateKey, krEffectiveDateKey, marketHolidays]);');
  const iGate = hb.indexOf("if (histPhase !== 'settled') return;");
  const iEff1End = hb.indexOf('}, [portfolioSummaries, activePortfolioId, effectiveDateKey, krEffectiveDateKey, marketHolidays]);');
  const iLoose = hb.indexOf('const looseBoundary = getBackfillBoundaryKR();');
  ok('G7b useHistoryBackfill 효과#2 첫 줄이 histPhase settled 게이트이고 deps에 histPhase가 있다',
    iGate > 0 && iEff1End > 0 && iLoose > 0 && iGate > iEff1End && iGate < iLoose && /marketHolidays, histPhase\]\);/.test(hb));
  ok('G7c (오탐 대조) 효과#1(비활성 계좌 오늘 기록)에는 histPhase가 없다(사전체크/map 미러링 구조 무수정)',
    hbEff1.length > 500 && !/histPhase/.test(hbEff1) && /nonActiveHistRecordedRef\.current\[key\] !== s\.currentEval/.test(hbEff1));
  ok('G7d 임시 게이트 식별자 firstHistoryPassDone·historyPassStarted가 App·useStockData·useAutoConfirmHistory에 없다',
    !/firstHistoryPassDone|historyPassStarted/.test(app + sd + ac));
  const acCall = slice(app, 'useAutoConfirmHistory({', '});');
  const hbCall = slice(app, 'useHistoryBackfill({', '});');
  ok('G7e App이 histPhase(백필)·histPhase+histPartial(자동확정)을 넘기고 호출 순서가 useStockData → useHistoryBackfill → useAutoConfirmHistory다',
    /\n\s*histPhase,\s*$/.test(hbCall) && /histPhase, histPartial,/.test(acCall)
    && app.indexOf('} = useStockData({') < app.indexOf('useHistoryBackfill({')
    && app.indexOf('useHistoryBackfill({') < app.indexOf('useAutoConfirmHistory({'));

  // ── G8 정착 신호: 워치독 + then/catch 양쪽 settle + 무스트림 즉시 settled ──
  ok('G8 워치독 상수가 setTimeout 사용부에 있고 초과 시 도착분 커밋 + partial=true + settled(자기 세대일 때만)',
    /const HISTORY_PASS_WATCHDOG_MS = 90000;/.test(sd)
    && /setTimeout\(\(\) => res\('timeout'\), HISTORY_PASS_WATCHDOG_MS\)/.test(sd)
    && /if \(r !== 'timeout'\) return;\s*commitStaged\(\);\s*if \(!isMyPass\(\)\) return;\s*setHistPartial\(true\);\s*setHistPhase\('settled'\);/.test(sd));
  ok('G8b 최종 정착은 passAll의 fulfilled/rejected 양쪽에서 settleFinal이고, partial은 **무조건** 해제한다(패스 로컬 조건 금지)',
    /passAll\.then\(settleFinal, settleFinal\);/.test(sd)
    && /const settleFinal = \(\) => \{\s*commitStaged\(\);\s*if \(!isMyPass\(\)\) return;[\s\S]{0,400}?setHistPartial\(false\);\s*setHistPhase\('settled'\);/.test(sd)
    && !/if \(watchdogFired\) setHistPartial\(false\)/.test(sd));
  ok('G8c 스트림 0건 패스도 커밋 후 즉시 settled, 시작 시 loading→hydrated|hydrate-failed / 그 외→refreshing',
    /if \(streams\.length === 0\) \{[\s\S]{0,200}?commitStaged\(\);\s*if \(isMyPass\(\)\) \{ setHistPartial\(false\); setHistPhase\('settled'\); \}/.test(sd)
    && /setHistPhase\(prev => \(prev === 'loading' \? \(stockLoadFailedRef\.current \? 'hydrate-failed' : 'hydrated'\) : 'refreshing'\)\);/.test(sd));
  ok('G8d commitStaged 호출이 워치독·최종 정착 두 지점 이상이고 settled 전이가 세 지점 이상이다',
    count(sd, /commitStaged\(\);/g) >= 2 && count(sd, /setHistPhase\('settled'\)/g) >= 3);
  ok('G8e useStockData가 histPhase·histPartial·histProgress를 반환하고 App이 그것을 받는다',
    /histPhase,\s*histPartial,\s*histProgress,\s*\};\s*\}/.test(sd) && /histPhase, histPartial, histProgress,\s*\} = useStockData\(\{/.test(app));

  // ── G9 진행 표시는 **로딩 팝업 한 곳**(사용자 확정 2026-09) — 상단바에는 두지 않는다 ──
  const tabRaw = read('src/components/AccountTabBar.tsx');
  const tabBar = stripComments(tabRaw);
  const ovRaw = read('src/components/LoadingOverlay.tsx');
  const ov = stripComments(ovRaw);
  const step = slice(ov, 'function bootStepText(', 'export default function LoadingOverlay(');
  ok('G9 LoadingOverlay가 hydrate-failed·settled(+partial)·동기화 중(n/N)·하이드레이션 4단계를 낱말(LOADING/READY)·개수·덧붙임으로 낸다',
    step.length > 300 && /phase === 'hydrate-failed'/.test(step) && /phase === 'settled'/.test(step)
    && /partial \?/.test(step) && /const count = progress\.total > 0 \? `\$\{progress\.done\}\/\$\{progress\.total\}` : '';/.test(step)
    && /word: 'READY'/.test(step) && /return \{ word: 'LOADING', count: '', note: '', cls: 'text-gray-400' \};/.test(step));
  ok('G9b 팝업 단계 줄을 실제로 렌더하고 notify(는 쓰지 않는다(알림 최소화 정책)',
    /const step = bootStepText\(histPhase, histProgress, histPartial\);/.test(ov)
    && /<LoadingMotto word=\{step\.word\}/.test(ov) && /\{step\.count && /.test(ov) && /\{step\.note && /.test(ov) && !/notify\(/.test(ov));
  ok('G9c App이 LoadingOverlay에 histPhase·histProgress·histPartial을 넘긴다',
    /<LoadingOverlay[\s\S]{0,400}?histPhase=\{histPhase\}\s*histProgress=\{histProgress\}\s*histPartial=\{histPartial\}/.test(app));
  // ⚠️ 상단바 배지 부활 차단 — 구름 아이콘 옆 상시 문구는 정상 상태에서도 진행 중처럼 보인다(사용자 확정).
  ok('G9d AccountTabBar에 배지 흔적(HistSyncBadge·histPhase·histProgress·histPartial)이 없다',
    !/HistSyncBadge|histPhase|histProgress|histPartial/.test(tabBar));
  // 진행 상태를 받는 곳은 로딩 팝업과 인트로 영상(재생 중에는 팝업 대신 영상 위 막대 — 사용자 확정 2026-11-02) 둘뿐이다.
  const histPropSites = [...app.matchAll(/histPhase=\{histPhase\}/g)].map(m => app.slice(Math.max(0, m.index - 200), m.index));
  ok('G9e App이 AccountTabBar에 진행 상태 prop을 넘기지 않는다(받는 곳 = LoadingOverlay·IntroVideoOverlay 둘뿐)',
    !/histPhase=\{histPhase\}\s*histProgress=\{histProgress\}\s*histPartial=\{histPartial\}\s*\n\s*handleDriveLoadOnly/.test(app)
    && histPropSites.length === 2
    && histPropSites.every(before => /<(LoadingOverlay|IntroVideoOverlay)\b[^<]*$/.test(before)));
  // ⚠️ 해제는 정착 신호 한 곳 — '팝업이 닫히면 동기화도 끝나 있다'가 이 기능의 계약이다.
  ok('G9f 오버레이 해제 effect는 awaitingSettleRef 게이트 + histPhase settled에서만 닫고, 닫을 때 게이트를 내린다',
    /if \(!awaitingSettleRef\.current\) return;\s*if \(histPhase !== 'settled'\) return;\s*awaitingSettleRef\.current = false;\s*setIsInitialLoading\(false\);/.test(app)
    && /\}, \[histPhase\]\);/.test(app));
  ok('G9g 수동 해제(계속 사용하기·자동 해제·인트로 막대 클릭)도 게이트를 내린다(뒤늦은 정착이 다시 닫으려 하지 않게)',
    /const dismissInitialLoading = \(\) => \{ awaitingSettleRef\.current = false; setIsInitialLoading\(false\); \};/.test(app)
    && /<LoadingOverlay[\s\S]{0,200}?onDismiss=\{dismissInitialLoading\}/.test(app));

  // ── G5 STOCK 저장: hydrated 가드가 앞 + 참조 비교 dirty + 성공 후 대입 ──
  ok('G5 STOCK 분기 한 식에서 stockHydratedRef.current && 가 lastSavedStockMapRef 비교보다 앞이고 성공 시 대입한다',
    /Object\.keys\(shm \|\| \{\}\)\.length > 0 && stockHydratedRef\.current && shm !== lastSavedStockMapRef\.current\s*\? saveDriveFile\(token, folderId, DRIVE_FILES\.STOCK, \{ stockHistoryMap: shm, meta: \{ realClose: pruneStockMeta\(stockMetaRef\.current, shm\) \} \}\)\.then\(\(\) => \{ lastSavedStockMapRef\.current = shm; \}\)/.test(ds));

  // ── G5b 종료 저장 3경로의 게이트 = stateAppliedRef (isInitialLoad 부재) · 800ms 자동저장은 isInitialLoad 유지 ──
  const vis = slice(ds, 'const handleVisibilityChange = () => {', 'const handlePageHide = () => {');
  const ph = slice(ds, 'const handlePageHide = () => {', "document.addEventListener('visibilitychange'");
  const inact = slice(ds, 'const handleInactivityLogout = async () => {', 'const handleAutoBackupWithMemo');
  ok('G5b 탭 숨김 저장 게이트가 stateAppliedRef.current이고 isInitialLoad.current가 없다',
    vis.length > 50 && /stateAppliedRef\.current/.test(vis) && !/isInitialLoad\.current/.test(vis));
  ok('G5c pagehide 저장 게이트가 !stateAppliedRef.current이고 isInitialLoad.current가 없다',
    ph.length > 50 && /!stateAppliedRef\.current\) return;/.test(ph) && !/isInitialLoad\.current/.test(ph));
  ok('G5d 비활동 로그아웃 저장 게이트가 stateAppliedRef.current이고 isInitialLoad.current가 없다',
    inact.length > 50 && /stateAppliedRef\.current\) \{/.test(inact) && !/isInitialLoad\.current/.test(inact));
  const autosave = slice(app, 'saveStateRef.current = state;', 'driveSaveTimerRef.current = setTimeout(');
  ok('G5e (오탐 대조) 800ms 자동저장 effect의 isInitialLoad 게이트는 그대로 남아 있다',
    autosave.length > 50 && /!isInitialLoad\.current && driveTokenRef\.current/.test(autosave));
  ok('G5f 폴링(checkAndSyncFromDrive)·자동 백업(handleAutoBackupWithMemo)의 isInitialLoad 게이트는 그대로다',
    /const checkAndSyncFromDrive = async \(\) => \{\s*if \(!driveTokenRef\.current \|\| isInitialLoad\.current\) return;/.test(ds)
    && /if \(!token \|\| !folderId \|\| isInitialLoad\.current\) return;/.test(ds));

  // ── G10 영속 마커·증분 조회 배선(Phase 2) ──
  ok('G10 useStockData에 trendMigratedInSession 식별자가 없다(세션 ref 전량 재조회 부활 차단)', !/trendMigratedInSession/.test(sd));
  ok('G10b STOCK 저장 payload의 meta는 **같은 payload의 맵으로 검증**해서 쓴다(마커만 앞선 파일 차단)',
    /DRIVE_FILES\.STOCK, \{ stockHistoryMap: shm, meta: \{ realClose: pruneStockMeta\(stockMetaRef\.current, shm\) \} \}/.test(ds));
  ok('G10c 로더 3경로(부팅·지연 도착·폴링)가 normalizeStockMeta로 meta를 읽어 stockMetaRef에 병합한다',
    count(ds, /stockMetaRef\.current = mergeStockMeta\(stockMetaRef\.current, meta\.realClose\);/g) === 3
    && count(ds, /normalizeStockMeta\(/g) === 3);
  ok('G10d fetchKISStockHistory 요청 URL에 asOf(KST 날짜)가 붙는다(엣지 캐시 키 하루 회전)',
    /fromYear: String\(fromYear\), asOf: kstDateCompact\(\)/.test(stripComments(read('src/api.ts'))));
  const rpi = slice(sd, 'const refreshPricesInner = async', 'const refreshPrices = (options');
  ok('G10e refreshPrices의 국내 코드 판정이 planKorHistoryFetch(마커 계획)이고 옛 0.5일 신선도 필터가 없다',
    rpi.length > 500 && /const korPlan = planKorHistoryFetch\(\[\.\.\.allKoreanCodes\]\.filter\(c => !skipCode\(c\)\), stockHistoryMapRef\.current, stockMetaRef\.current, korPlanOpts\(force\)\);/.test(rpi)
    && /const korCodesNeedingHistory = \[\.\.\.korPlan\.full, \.\.\.korPlan\.incremental\];/.test(rpi)
    && !/86400000 > 0\.5/.test(rpi));
  const korTask = slice(rpi, 'const korTasks = korCodesNeedingHistory.map(code => async () => {', 'const KIS_CONCURRENCY');
  ok('G10f 증분 코드는 마커 연도 1청크(KIS) → trend(lastDate−7일) 폴백 → overwrite 병합, 마커는 완전 응답에서만(full=false)',
    korTask.length > 500 && /if \(incrementalSet\.has\(code\)\) \{/.test(korTask)
    && /fetchKISStockHistory\(code, fromYear\)/.test(korTask)
    && /fetchNaverDomesticHistory\(code, shiftIsoDays\(marker\.lastDate, -7\)\)/.test(korTask)
    && /markRealClose\(code, inc, false, true\)/.test(korTask)
    && /stage\(code, \{ overwrite: inc \}\)/.test(korTask));
  ok('G10g 전체 조회 경로의 마커 갱신은 완전한 KIS 응답(complete)에서만 — trend 성공만으로 세우지 않는다',
    /if \(complete\) markRealClose\(code, rKIS\.data, true, true\);/.test(korTask)
    && !/markRealClose\(code, rTrend/.test(korTask));
  const mrc = slice(sd, 'const markRealClose = (code', 'const extractFundCode');
  ok('G10h markRealClose: lastDate는 markerLastDateOf(오늘 미만·21:00 이후 오늘 허용), at은 전체 조회일만 갱신',
    mrc.length > 100 && /markerLastDateOf\(data, today, getKrSettledTodayDate\(\)\)/.test(mrc)
    && /const at = full \|\| !prev \? today : prev\.at;/.test(mrc));
  ok('G10i 비교종목 blur·강제 재조회도 planKorHistoryFetch/markRealClose를 쓴다(세션 ref 없음)',
    /planKorHistoryFetch\(\[comp\.code\], stockHistoryMapRef\.current, stockMetaRef\.current, korPlanOpts\(\)\)\.full\.length > 0/.test(sd)
    && count(sd, /markRealClose\(comp\.code, rKIS\.data, true\)/g) === 2);
  ok('G10j App이 useDriveSync의 stockMetaRef를 useStockData에 주입한다',
    /syncStatusRef, stockMetaRef, stockLoadFailedRef,\n/.test(app) && /    stockHistoryMapRef,\n    stockMetaRef,\n    stockLoadFailedRef,\n    saveStateRef, driveTokenRef, saveAllToDrive,/.test(app));
  {
    const sh = read('src/stockHistorySync.ts');
    ok('G10k stockHistorySync.ts는 import 0건·@ts-nocheck 없음·enum/namespace 없음(검증이 직접 import한다)',
      !/^import /m.test(sh) && !/^\/\/\s*@ts-nocheck/m.test(sh) && !/\benum\b|\bnamespace\b/.test(stripComments(sh)));
  }

  // ── G11 폴링 재적용의 뷰 보존(Phase 4) ──
  const asdView = slice(app, 'const applyStateData = (stateData, _stockData, marketData, opts?) => {', 'applyStateDataRef.current = applyStateData;');
  ok('G11 applyStateData가 opts.preserveView를 받고, 뷰 유지 분기에서 활성 계좌 소실·삭제 시 firstLive 폴백을 수행한다',
    asdView.length > 2000 && /const preserveView = !!opts\?\.preserveView;/.test(asdView)
    && /if \(preserveView\) \{[\s\S]{0,400}if \(curActiveId && \(!curActiveP \|\| curActiveP\.deletedAt\)\) \{[\s\S]{0,300}const firstLive = normalizedPortfolios\.find\(p => !p\.deletedAt && p\.accountType !== 'simple' && p\.accountType !== 'matong'\);[\s\S]{0,200}\} else if \(restoredP\?\.deletedAt\) \{/.test(asdView));
  ok('G11b 뷰 유지 시 계좌별 차트 상태·기간 단위 복원은 **현재** 활성 계좌 기준이다(원격 활성 계좌의 조회기간을 씌우지 않는다)',
    /const restoredActiveId = preserveView\s*\? \(activePortfolioIdRef\.current \|\| null\)/.test(asdView)
    && /const _bootId = preserveView \? \(activePortfolioIdRef\.current \|\| null\) : \(stateData\.activePortfolioId \|\| stateData\.portfolios\?\.\[0\]\?\.id\);/.test(asdView));
  ok('G11c 뷰 유지 중 개별 계좌를 보고 있으면 대시보드 비교종목으로 compStocks를 덮지 않는다',
    /if \(!preserveView \|\| showIntegratedDashboard\) setCompStocks\(restoredComps\);/.test(asdView));
  ok('G11d loadFromDrive가 opts를 받아 applyStateData·401 재시도에 전달한다',
    /const loadFromDrive = async \(token: string, updateAccessLog = false, isRetry = false, opts\?: \{ preserveView\?: boolean \}\) => \{/.test(ds)
    && /applyStateData\(stateToApply, null, marketData, opts\);/.test(ds)
    && /return loadFromDrive\(newToken, updateAccessLog, true, opts\);/.test(ds));
  const cas = slice(ds, 'const checkAndSyncFromDrive = async () => {', 'const handleDriveLoadOnly = async');
  ok('G11e checkAndSyncFromDrive는 preserveView로 재적용하고 loadStockFromDrive(를 부르지 않는다(STOCK 이중 다운로드 차단)',
    cas.length > 300 && /await loadFromDrive\(driveTokenRef\.current, false, false, \{ preserveView: true \}\);/.test(cas) && !/loadStockFromDrive\(/.test(cas));
  ok('G11f (오탐 대조) 부팅 로드는 opts 없이 저장된 활성 계좌로 복원한다', /await loadFromDrive\(token, true\);/.test(app));

  // ── G15~G19 하루 1회 종료 백업(Phase 5) ──
  const visP5 = slice(ds, 'const handleVisibilityChange = () => {', 'const handlePageHide = () => {');
  ok("G15 탭 숨김 분기: shouldAutoBackupNow()면 같은 저장 호출에 'auto'를 싣고, 그 직전에 시각을 낙관적으로 세운다",
    visP5.length > 100 && /if \(shouldAutoBackupNow\(\)\) \{\s*lastAutoBackupAtRef\.current = Date\.now\(\);\s*saveAllToDrive\(snap, 'auto'\);\s*\} else \{\s*saveAllToDrive\(snap\);\s*\}/.test(visP5));
  const sab = slice(ds, 'const shouldAutoBackupNow = () => {', 'const seedLastAutoBackupAt = async');
  ok('G15b 조건 3종 — impersonation 금지 · 오늘(KST) 미백업 · 마지막 백업 뒤 변경(portfolioUpdatedAt) 있음',
    sab.length > 100 && /adminViewingAsRef\.current \|\| adminTransitioningRef\.current\) return false;/.test(sab)
    && /kstDateOf\(lastAutoBackupAtRef\.current\) >= getTodayKST\(\)\) return false;/.test(sab)
    && /return portfolioUpdatedAtRef\.current > lastAutoBackupAtRef\.current;/.test(sab));
  const phP5 = slice(ds, 'const handlePageHide = () => {', "document.addEventListener('visibilitychange'");
  ok("G16 pagehide 구간에 'auto' 백업이 없다(브라우저가 요청을 끊을 수 있어 신뢰 불가 — hidden이 먼저 발화해 덮는다)",
    phP5.length > 50 && !/'auto'/.test(phP5) && /saveAllToDrive\(snap\);/.test(phP5));
  ok('G17 driveStorage MAX_BACKUPS = 10 (하루 1회 백업 → 10일치 복구 지점)', /export const MAX_BACKUPS = 10;/.test(read('src/driveStorage.ts')));
  ok('G18 백업 시각을 브라우저 저장소·STATE에 쓰지 않는다(ref + Drive 목록 파생)',
    /const lastAutoBackupAtRef = useRef<number>\(0\);/.test(ds)
    && !/(localStorage|sessionStorage)\.setItem\([^)]*[Bb]ackup/.test(ds + app)
    && !/lastAutoBackupAt(?!Ref)/.test(stripComments(app)) && !/lastAutoBackupAt:/.test(ds + app));
  const seed = slice(ds, 'const seedLastAutoBackupAt = async', 'const ensureDriveFolder = async');
  ok('G19 시드는 listBackups의 _auto.json 최신 createdTime이고 App이 부팅 완료(isInitialLoad 해제) 직후 부른다',
    seed.length > 100 && /listBackups\(token, folderId\)/.test(seed) && /endsWith\('_auto\.json'\)/.test(seed)
    && /isInitialLoad\.current = false;\s*seedLastAutoBackupAt\(\);/.test(app));
  ok("G19b handleAppClose의 auto 백업 성공 시 lastAutoBackupAtRef를 갱신한다(같은 날 이중 생성 방지)",
    /await saveVersionedBackup\(token, folderId, viaSync === null \? stateCore : syncedCore, 'auto'\);\s*lastAutoBackupAtRef\.current = Date\.now\(\);/.test(app));
  ok('G19c 종료 백업 게이트는 stateAppliedRef 안쪽이다(STATE 로드 실패 세션은 백업도 없다)',
    visP5.indexOf('stateAppliedRef.current') > 0 && visP5.indexOf('stateAppliedRef.current') < visP5.indexOf('shouldAutoBackupNow()'));

  // ── G20~G24 적대적 리뷰 확정 결함의 회귀 가드 ──
  // G20 [마커/맵 스큐] 이력 패스 마커는 보류(pendingMetaRef) → commitStaged에서 맵과 함께 승격.
  const mrcNew = slice(sd, 'const markRealClose = (code', 'const extractFundCode');
  ok('G20 markRealClose는 defer 인자를 받고, defer면 pendingMetaRef에만 적재한다(비교종목 경로는 즉시)',
    mrcNew.length > 100
    && /markRealClose = \(code: string, data: Record<string, number> \| null \| undefined, full: boolean, defer = false\)/.test(mrcNew)
    && /if \(defer\) pendingMetaRef\.current = \{ \.\.\.pendingMetaRef\.current, \[code\]: \{ at, lastDate, v \} \};/.test(mrcNew)
    && /else stockMetaRef\.current = \{ \.\.\.stockMetaRef\.current, \[code\]: \{ at, lastDate, v \} \};/.test(mrcNew)
    && /const prev = pendingMetaRef\.current\[code\] \|\| stockMetaRef\.current\[code\];/.test(mrcNew));
  ok('G20b 비교종목 2경로는 defer 없이(맵을 즉시 커밋하므로) 마커를 바로 쓴다',
    count(sd, /markRealClose\(comp\.code, rKIS\.data, true\)/g) === 2);
  ok('G20c pruneStockMeta가 stockHistorySync에 있고 useDriveSync가 import해 쓴다',
    /export const pruneStockMeta = \(/.test(read('src/stockHistorySync.ts'))
    && /import \{ normalizeStockMeta, mergeStockMeta, pruneStockMeta \} from '\.\.\/stockHistorySync';/.test(ds));

  // G21 [세대 게이트] 옛 패스가 새 패스의 상태를 덮지 못한다.
  ok('G21 패스 세대 토큰(passIdRef/myPass/isMyPass)이 상태 전이를 자기 세대로 제한한다',
    /const passIdRef = useRef\(0\);/.test(sd)
    && /const myPass = \+\+passIdRef\.current;/.test(sd)
    && /const isMyPass = \(\) => passIdRef\.current === myPass;/.test(sd));
  ok('G21b 커밋은 세대와 무관하게 수행한다(받아 둔 이력을 버리지 않는다) — commitStaged가 isMyPass 게이트보다 앞',
    /commitStaged\(\);\s*if \(!isMyPass\(\)\) return;/.test(sd));

  // G22 [settle 등록 위치] try 안에서 예외가 나도 반드시 정착한다.
  const iCatch = sd.indexOf('} catch (err) {');
  const iFinally = sd.indexOf('} finally {', iCatch);
  const iSettle = sd.indexOf('const settleFinal = () => {');
  const iPassAll = sd.indexOf('const passAll = Promise.allSettled(streams);');
  ok('G22 정착 등록(passAll·settleFinal)이 catch/finally **뒤**에 있다(try 안 예외로 등록이 유실되지 않게)',
    iCatch > 0 && iFinally > iCatch && iSettle > iFinally && iPassAll > iFinally);
  ok('G22b try 본문에는 정착 등록이 없다(옛 위치 잔존 차단)',
    sd.slice(0, iCatch).indexOf('passAll.then(settleFinal, settleFinal);') === -1);

  // G23 [진행도] 패스마다 리셋 + 언마운트 정리 + total 0이면 카운터 숨김.
  ok('G23 패스 시작에서 resetProgress를 부르고, 그 함수가 ref·state·스로틀 타이머를 모두 되돌린다',
    /setHistPhase\(prev => \(prev === 'loading'[\s\S]{0,200}?\);\s*resetProgress\(\);/.test(sd)
    && /const resetProgress = \(\) => \{\s*histProgressRef\.current = \{ done: 0, total: 0 \};\s*if \(progressTimerRef\.current\) \{ clearTimeout\(progressTimerRef\.current\); progressTimerRef\.current = null; \}\s*setHistProgress\(\{ done: 0, total: 0 \}\);/.test(sd));
  ok('G23b 진행도 스로틀 타이머를 언마운트에서 정리한다',
    /useEffect\(\(\) => \(\) => \{ if \(progressTimerRef\.current\) clearTimeout\(progressTimerRef\.current\); \}, \[\]\);/.test(sd));
  ok('G23c 팝업은 total이 0이면 카운터를 감춘다("0/0"은 멈춘 것처럼 보인다)',
    /progress\.total > 0 \? `\$\{progress\.done\}\/\$\{progress\.total\}` : ''/.test(read('src/components/LoadingOverlay.tsx'))
    && /\{step\.count && <span/.test(read('src/components/LoadingOverlay.tsx')));

  // G24 [in-flight] 겹친 패스의 중복 조회 축소 — 등록·해제가 짝이다.
  ok('G24 조회 시작 시 inFlight에 등록하고 스트림 종료 시 해제한다(KR·US는 passCodes, NAV는 allFundCodes)',
    /const inFlightCodesRef = useRef<Set<string>>\(new Set\(\)\);/.test(sd)
    && /const passCodes = \[\.\.\.korCodesNeedingHistory, \.\.\.usCodesNeedingHistory\];\s*passCodes\.forEach\(c => inFlight\.add\(c\)\);/.test(sd)
    && /\]\)\.finally\(\(\) => passCodes\.forEach\(c => inFlight\.delete\(c\)\)\)\);/.test(sd)
    && /allFundCodes\.forEach\(c => inFlight\.add\(c\)\);/.test(sd));

  // G25 [지연 도착 STOCK] 부팅 분기와 대칭으로 lastSavedStockMapRef를 시드한다.
  ok('G25 STOCK 지연 도착 분기도 lastSavedStockMapRef를 시드한다(방금 받은 맵 되올림 차단)',
    /stockHydratedRef\.current = true;\s*lastSavedStockMapRef\.current = \(driveMap && typeof driveMap === 'object'\) \? driveMap : null;/.test(ds));

  // ── G12 표시 계층 무수정 보조 증거: buildCloseEvalSeries 시그니처 문자 일치 ──
  const utils = read('src/utils.ts');
  const SIG = `export const buildCloseEvalSeries = (
  p: any,
  dates: string[],
  accountType: string,
  stockHistoryMap: Record<string, Record<string, number>>,
  indicatorHistoryMap: Record<string, any>,
  effectiveDateKey: string,
  fxRate = 1,`;
  ok('G12 utils.buildCloseEvalSeries 시그니처가 문자 그대로 유지된다(표시 계층 무수정 보조 증거)', utils.includes(SIG));
  ok('G12b utils.evalSeriesDates 시그니처가 유지된다',
    utils.includes('export const evalSeriesDates = (p: any, histDates: string[], effectiveDateKey: string): string[] => {'));

  // ── G13 관심종목·백테스트·환율 계층은 stockHistoryMap 스테이징/병합 경로를 쓰지 않는다 ──
  for (const rel of ['src/components/WatchlistPopup.tsx', 'src/components/BacktestPage.tsx', 'src/fxRates.ts', 'src/watchlistQuote.ts', 'src/backtestFetch.ts']) {
    const t = stripComments(read(rel));
    ok(`G13 ${rel}: applyStagedMerges·historyStagingRef·setStockHistoryMap 부재`,
      !/applyStagedMerges|historyStagingRef|setStockHistoryMap\(/.test(t));
  }

  // ── G14 외부 의존성 무추가 ──
  const pkg = JSON.parse(read('package.json'));
  eq('G14 package.json dependencies는 4개 그대로다(react·react-dom·recharts·lucide-react)',
    Object.keys(pkg.dependencies).sort(), ['lucide-react', 'react', 'react-dom', 'recharts']);
  ok('G14b package.json에 verify:boot 게이트가 등록돼 있다', pkg.scripts && pkg.scripts['verify:boot'] === 'node scripts/verify-boot.mjs');
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── 파트⑧ 로드 실패·지연 세션의 쓰기 차단 (2026-10 사용자 보고 — 빈 화면) ──');
{
  // 발단: Drive 불러오기가 늦거나 실패해도 부팅은 끝까지 진행돼 isInitialLoad가 풀리고 800ms 자동저장이 열렸다.
  // 화면은 '계좌가 없습니다'라 사용자가 계좌를 만들거나 공지 '확인'·관리자 접근 토글·'앱 닫기'를 누르면
  // 빈(또는 한 계좌짜리) STATE가 Drive의 실제 데이터를 덮을 수 있었다.
  const ds = stripComments(read('src/hooks/useDriveSync.ts'));
  const app = stripComments(read('src/App.tsx'));
  const dash = stripComments(read('src/components/IntegratedDashboard.tsx'));

  // G26 saveAllToDrive 진입부에서 STATE 미적용이면 반환한다(모든 자동·수동·종료 저장의 단일 관문).
  const sad = slice(ds, 'const saveAllToDrive = async', "setSS('saving');");
  ok('G26 saveAllToDrive가 STATE 미적용(로드 실패·지연) 세션에서 저장하지 않는다(fail-closed)',
    sad.length > 100 && /if \(!stateAppliedRef\.current\) \{[\s\S]*?return;\s*\}/.test(sad));
  ok('G26b 그 게이트는 토큰 확인·폴더 조회보다 앞이다(아무것도 쓰지 않고 끝난다)',
    sad.indexOf('stateAppliedRef.current') >= 0 && sad.indexOf('stateAppliedRef.current') < sad.indexOf('const token = driveTokenRef.current'));
  ok('G26c 차단 사실은 세션당 한 번만 알린다(자동저장이 편집마다 다시 부른다)',
    /saveBlockedNotifiedRef\.current = true;[\s\S]{0,200}notify\(/.test(sad));

  // G27 '앱 닫기'(handleAppClose)는 saveAllToDrive를 거치지 않고 STATE를 직접 쓰므로 같은 게이트를 직접 둔다.
  const hac = slice(app, 'const handleAppClose = async', 'saveVersionedBackup(token, folderId, viaSync === null ? stateCore : syncedCore');
  ok('G27 handleAppClose의 직접 STATE 쓰기가 stateAppliedRef로 게이팅된다',
    hac.length > 100 && /if \(driveTokenRef\.current && stateAppliedRef\.current\) \{/.test(hac)
      && hac.indexOf('stateAppliedRef.current') < hac.indexOf('saveDriveFile(token, folderId, DRIVE_FILES.STATE'));
  ok('G27b App이 useDriveSync에서 stateAppliedRef를 받는다', /lastAutoBackupAtRef, stateAppliedRef,\s*syncApplyingRef, syncCloseSave, syncKeepView,\s*\} = useDriveSync\(/.test(app));

  // G28 토큰 갱신 대기가 영영 끝나지 않는 경로 차단 — GIS 오류는 error_callback으로만 온다.
  const itc = slice(ds, 'const initTokenClient = () => {', 'const checkAndSyncFromDrive = async');
  ok('G28 initTokenClient가 error_callback에서 대기 중인 토큰 Promise를 null로 끝낸다',
    /error_callback:\s*\(\)\s*=>\s*\{[\s\S]*?pendingTokenResolveRef\.current\(null\)/.test(itc));

  // G29 빈 화면을 '계좌 없음'으로 보이지 않는다 + 데이터 확정 전엔 계좌 추가 잠금.
  ok('G29 App이 IntegratedDashboard에 dataState(STATE 확정 신호)를 넘긴다',
    /<IntegratedDashboard\s+dataState=\{ledgerDataState\}/.test(app));
  ok("G29b 대시보드 prop 기본값은 'ready'(미전달 시 종전 동작)", /dataState = 'ready',/.test(dash));
  const emptyRow = slice(dash, "portfolioSummaries.filter(s => !s.deletedAt).length === 0 && (", '</tbody>');
  ok("G29c 빈 계좌 행이 error/loading을 '계좌 없음'보다 먼저 분기한다",
    emptyRow.indexOf("dataState === 'error'") > 0
      && emptyRow.indexOf("dataState !== 'ready'") > emptyRow.indexOf("dataState === 'error'")
      && emptyRow.indexOf('계좌가 없습니다') > emptyRow.indexOf("dataState !== 'ready'"));
  ok('G29d 실패·지연 안내에 새로고침 버튼이 있다',
    count(emptyRow, /window\.location\.reload\(\)/g) === 2);
  ok("G29e '새 계좌'·'직접입력' 버튼이 데이터 확정 전 잠긴다",
    count(dash, /disabled=\{dataState !== 'ready'\}/g) === 2);

  // ── G30 KIS 100건 상한 페이지 넘김 + 마커 세대(2026-10 사고: 2년 구간마다 앞쪽 누락 → fchart 수정종가 혼입) ──
  {
    const kd = read('api/_kisDaily.ts');
    const shRoute = stripComments(read('api/stock-history.ts'));
    const hiRoute = stripComments(read('api/history.ts'));
    const sd = stripComments(read('src/hooks/useStockData.ts'));
    const mrcNew = slice(sd, 'const markRealClose = (code', 'const extractFundCode');
    ok('G30 api/_kisDaily.ts는 import 0건·process.env 미사용·enum/namespace 없음(검증이 직접 import한다)',
      !/^import /m.test(kd) && !/process\.env/.test(stripComments(kd)) && !/\benum\b|\bnamespace\b/.test(stripComments(kd)));
    ok('G30b stock-history 라우트는 구간을 fetchKisDailyRange로 받고, KIS 일별 시세를 직접 부르지 않는다(구간당 1회 호출 부활 차단)',
      /import \{ fetchKisDailyRange \} from '\.\/_kisDaily\.js';/.test(shRoute)
      && /batch\.map\(\(\{ from, to \}\) => fetchKisDailyRange\(\{/.test(shRoute)
      && !/inquire-daily-itemchartprice|FHKST03010100/.test(shRoute));
    ok('G30c stock-history 응답에 paged: true가 실린다(클라이언트 완전성 판정의 근거)',
      /JSON\.stringify\(\{ data: result, source: 'KIS-OpenAPI', partial, truncated, failedChunks, paged: true, pages \}\)/.test(shRoute));
    ok('G30d 실패·잘린 구간은 partial에 반영된다(!ok → failedChunks, truncated 전파)',
      /if \(!ok\) failedChunks\+\+;/.test(shRoute) && /if \(cut\) truncated = true;/.test(shRoute)
      && /const partial = truncated \|\| failedChunks > 0;/.test(shRoute));
    ok('G30e 조기 중단은 가장 오래된 구간이 **정상 응답으로** 비었을 때만이다(실패·잘림은 상장 전으로 오인하지 않는다)',
      /oldestEmpty = ok && !cut && Object\.keys\(data\)\.length === 0;/.test(shRoute));
    ok('G30f history 라우트의 KIS 원주가 폴백도 fetchKisDailyRange를 쓰고 KIS 일별 시세를 직접 부르지 않는다',
      /import \{ fetchKisDailyRange \} from '\.\/_kisDaily\.js';/.test(hiRoute)
      && /const r = await fetchKisDailyRange\(\{/.test(slice(hiRoute, 'async function fetchKisDomesticActualHistory', 'export default async function handler'))
      && !/inquire-daily-itemchartprice|FHKST03010100/.test(hiRoute));
    ok('G30g fetchKISStockHistory 요청에 캐시 세대(gen)가 붙는다(같은 날 구버전 응답 캐시 회피)',
      /asOf: kstDateCompact\(\), gen: KIS_HISTORY_CACHE_GEN \}/.test(stripComments(read('src/api.ts'))));
    ok('G30h isCompleteKisHistory는 paged === true && partial === false일 때만 완전이다(건수 휴리스틱 폴백 없음)',
      /const isCompleteKisHistory = \(res: \{ partial\?: boolean; paged\?: boolean \} \| null, _dateCount\?: number\) =>\s*!!res && res\.paged === true && res\.partial === false;/.test(sd)
      && !/dateCount >= 100/.test(stripComments(sd)));
    ok('G30i markRealClose는 마커에 현재 세대 v를 싣는다(빠지면 매 세션 전체 조회)',
      /const v = REAL_CLOSE_MARKER_VERSION;/.test(mrcNew)
      && /import \{[^}]*REAL_CLOSE_MARKER_VERSION[^}]*\} from '\.\.\/stockHistorySync';/.test(sd));
    ok('G30j planKorHistoryFetch는 구세대 마커를 full로 보낸다(사용부)',
      /if \(\(m\.v \|\| 1\) < REAL_CLOSE_MARKER_VERSION\) \{ plan\.full\.push\(code\); continue; \}/.test(read('src/stockHistorySync.ts')));
  }
}

// ─────────────────────────────────────────────────────────────────────────────
console.log(`\n${fail === 0 ? '✅' : '❌'} verify:boot — ${pass} passed, ${fail} failed\n`);
process.exit(fail === 0 ? 0 : 1);
