#!/usr/bin/env node
// 여러 기기 동시 사용 ③ — 보기 상태를 기기마다.   실행: npm run verify:view-store
//
// 발단(사용자 요청 2026-12-17): PC와 휴대폰을 같이 쓴다 — PC에서 계좌를 바꿔도 휴대폰 화면은 그대로여야 하고,
//   화면만 바꿀 때는 Drive에 저장하지 않아야 한다(상대 기기가 1.6MB를 다시 받지 않게).
//   명세 = 저장소 루트 「다기기_동시사용_설계_2026-12.md」 §5 ③.
//
// 구성 ①  src/viewStore.ts 를 **직접 import** — 고르기·글·읽기·덮기·저장소(가짜)로 장면마다.
// 구성 ②  성질 — 어떤 보기를 덮어도 데이터는 그대로(합치기 모듈의 「데이터만 적은 글」로 비교) · 금액·수량이 저장소에 안 간다.
// 구성 ③  소스 대조 — 기기 저장소 모듈은 지우지 않는다 · 앱 연결(useDriveSync·App·config)은 새 길 탭에서만 · 옛 길은 그대로.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
const ok = (label, cond) => { if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`); } };
const T = (label, fn) => { let r = false; try { r = fn(); } catch (e) { console.log(`    (오류) ${String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')}`); } ok(label, r === true); };

let M, V;
try {
  M = await import(pathToFileURL(join(ROOT, 'src/stateMerge.ts')).href);
  V = await import(pathToFileURL(join(ROOT, 'src/viewStore.ts')).href);
} catch (e) {
  if (e && e.code === 'ERR_UNKNOWN_FILE_EXTENSION') {
    console.log('  (건너뜀) 이 Node는 .ts 를 직접 읽지 못합니다 — Node 22.18 이상에서 실행하세요');
    process.exit(0);
  }
  throw e;
}
const { VIEW_PREF_FIELDS, dataText, sameData, STATE_RULE } = M;
const { VIEW_STORE_PREFIX, VIEW_STORE_MAX, VIEW_FIELD_KINDS, viewTag, viewStoreKey, pickView, viewText, parseView, overlayView, readDeviceView, writeDeviceView, sameParts } = V;

const clone = (v) => JSON.parse(JSON.stringify(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ── 실제 저장 모양을 줄인 가짜 STATE (값은 전부 지어낸 것 · 금액·수량은 눈에 띄는 숫자) ──
const BIG = [987654321, 876543219, 765432198, 654321987, 543219876];
function mini() {
  const stock = (id, name, code) => ({ id, type: 'stock', category: '주식', code, name, quantity: BIG[0], purchasePrice: 1000, investAmount: BIG[1], targetRatio: 10, currentPrice: 1100 });
  const account = (id, name, accountType, portfolio, extra = {}) => ({ id, name, accountType, startDate: '2024-01-02', portfolio, principal: BIG[2], history: [{ date: '2026-12-10', evalAmount: BIG[3], principal: BIG[2], isFixed: true }], depositHistory: [], investmentNotes: [], ...extra });
  return {
    portfolios: [
      account('A1', '연금계좌', 'pension', [stock('s1', 'KODEX 200', '069500'), { id: 'c1', type: 'deposit', category: '예수금', name: '예수금', depositAmount: BIG[4] }]),
      account('A2', '해외계좌', 'overseas', [stock('u1', 'SCHD', 'SCHD')]),
      account('A9', '지운계좌', 'pension', [], { deletedAt: 5 }),
    ],
    activePortfolioId: 'A1',
    customLinks: [{ name: '금융', url: 'https://example.com/a' }],
    compStocks: [{ id: 1, code: '069500', name: 'KODEX 200', active: true }],
    chartPrefs: {
      showKospi: true, showSp500: false, showNasdaq: false, showTotalEval: true, showReturnRate: true, showMarketPanel: true, hideAmounts: false,
      accountChartStates: { A1: { showKospi: true, compStocks: [{ id: 1, code: '069500', name: 'KODEX 200', active: true }], chartPeriod: '1y', dateRange: { start: '', end: '' }, histPeriod: 'day' } },
      sectionCollapsedMap: { A1: { table: false } }, intSec: { dividend: true, history: true, donut: false },
      intChartPeriod: '1y', intDateRange: { start: '', end: '' }, intAppliedRange: { start: '', end: '' }, rebalanceSortConfigMap: {},
      intHistPeriod: 'day', acctHistPeriod: 'day', watchlistView: { group: 'g1' }, watchlistSize: null,
      showIndicatorsInChart: { us10y: true }, goldIndicators: { goldIntl: true }, goldIndicatorColors: { goldIntl: '#ffd60a' },
      indicatorScales: { us10y: 2 }, matongClosedIds: {}, rebalExtraQtyMap: { A1: { s1: BIG[0] } }, intDashCompStocks: [{ id: 1, code: '360750', active: true }],
    },
    portfolioUpdatedAt: 1000, chartPrefsUpdatedAt: 1000,
  };
}
// 다른 기기에서 본 모습 — 보기 칸만 다르다
function otherView() {
  const s = mini();
  s.activePortfolioId = 'A2';
  Object.assign(s.chartPrefs, {
    showKospi: false, showSp500: true, hideAmounts: true, showMarketPanel: false, intChartPeriod: '3m', intHistPeriod: 'month', acctHistPeriod: 'week',
    accountChartStates: { A2: { showKospi: false, compStocks: [], chartPeriod: '3m' } }, sectionCollapsedMap: { A2: { table: true } }, intSec: { dividend: false, history: true, donut: true },
    intDateRange: { start: '2026-01-01', end: '2026-06-30' }, rebalanceSortConfigMap: { A2: { key: 'name', dir: 'asc' } }, watchlistView: { group: 'g2' }, watchlistSize: { w: 400, h: 600 },
    showIndicatorsInChart: { vix: true }, goldIndicators: { goldKr: true }, goldIndicatorColors: { goldKr: '#ff9f0a' },
  });
  return s;
}
class FakeStore {
  constructor() { this.m = new Map(); this.sets = 0; this.gets = 0; this.fail = false; }
  getItem(k) { this.gets++; if (this.fail) throw new Error('blocked'); return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { if (this.fail) throw new Error('QuotaExceededError'); this.sets++; this.m.set(k, String(v)); }
}
const EMAIL = 'someone@example.com';

console.log('[1] 계정 표시·저장 칸 이름');
T('#K1 계정 표시 = 16자 글(이메일이 들어 있지 않다) · 같은 계정은 늘 같고 대소문자·앞뒤 빈칸을 가리지 않는다 · 다른 계정은 다르다', () => {
  const t = viewTag(EMAIL);
  return /^[0-9a-f]{16}$/.test(t) && t === viewTag('  Someone@Example.com ') && t !== viewTag('someone2@example.com') && t !== viewTag('other@example.com') && !t.includes('someone') && !t.includes('example');
});
T('#K2 저장 칸 이름 = assPage:view:v1:<계정 표시> · 계정을 모르면 빈 글(쓰지도 읽지도 않는다)', () => viewStoreKey(EMAIL) === `assPage:view:v1:${viewTag(EMAIL)}` && VIEW_STORE_PREFIX === 'assPage:view:v1:' && viewStoreKey('') === '' && viewStoreKey(null) === '' && viewTag(undefined) === '');
T('#K3 계정 표시가 겹치지 않는다(지어낸 계정 3,000개)', () => { const seen = new Set(); for (let i = 0; i < 3000; i++) seen.add(viewTag(`user${i}@example.com`)); return seen.size === 3000; });

console.log('\n[2] 고르기 — 보기 칸만');
T('#P1 보기 칸마다 값 모양이 정해져 있다 — 표의 보기 칸 21개와 같은 목록', () => same(Object.keys(VIEW_FIELD_KINDS).sort(), [...VIEW_PREF_FIELDS].sort()) && VIEW_PREF_FIELDS.length === 21 && Object.values(VIEW_FIELD_KINDS).every((k) => ['bool', 'text', 'obj', 'objOrNull'].includes(k)));
T('#P2 고른 것 = { v, active, prefs } — prefs에는 보기 칸만(데이터 칸·시각 도장 없음)', () => {
  const v = pickView(mini());
  const keys = Object.keys(v.prefs);
  return v.v === 1 && v.active === 'A1' && same(Object.keys(v).sort(), ['active', 'prefs', 'v']) && keys.length === 21 && keys.every((k) => VIEW_PREF_FIELDS.includes(k))
    && !('indicatorScales' in v.prefs) && !('rebalExtraQtyMap' in v.prefs) && !('intDashCompStocks' in v.prefs) && !('matongClosedIds' in v.prefs);
});
T('#P3 금액·수량이 저장소에 가지 않는다 — 계좌·종목·기록·추가 수량의 숫자가 글에 없다', () => {
  const text = viewText(pickView(mini()));
  return text.length > 100 && BIG.every((n) => !text.includes(String(n))) && !/quantity|investAmount|principal|depositAmount|evalAmount|purchasePrice|currentPrice|portfolios|depositHistory|investmentNotes/.test(text);
});
T('#P4 묶음이 아니면 고르지 않는다 · chartPrefs가 없어도 오류 없이 빈 보기 · 모양이 다른 칸은 버린다', () => {
  const v = pickView({ activePortfolioId: 7, chartPrefs: { showKospi: 'yes', intChartPeriod: 5, intSec: [1], watchlistSize: 3, hideAmounts: true } });
  return pickView(null) === null && pickView([]) === null && same(pickView({}), { v: 1, active: null, prefs: {} }) && v.active === null && same(v.prefs, { hideAmounts: true });
});

console.log('\n[3] 글 ↔ 보기');
T('#X1 글로 바꿨다 다시 읽으면 같다', () => { const v = pickView(otherView()); return same(parseView(viewText(v)), v); });
T('#X2 못 읽는 글 — 빈 글·깨진 글·다른 판·묶음 아님·너무 큼 = 없음(null)', () => [null, undefined, '', '{', '[]', '"x"', '{"v":2,"prefs":{}}', '{"v":1}', '{"v":1,"prefs":[]}', 5, `{"v":1,"prefs":{},"pad":"${'x'.repeat(VIEW_STORE_MAX)}"}`].every((t) => parseView(t) === null));
T('#X3 모르는 칸·모양이 다른 칸은 버리고 나머지는 읽는다 · 보는 계좌가 글이 아니면 없음', () => {
  const v = parseView(JSON.stringify({ v: 1, active: 12, prefs: { showKospi: false, portfolios: [{ quantity: 1 }], indicatorScales: { a: 1 }, intChartPeriod: { x: 1 }, intSec: 'no', watchlistSize: null, hideAmounts: 1, acctHistPeriod: 'x'.repeat(41) } }));
  return v.active === null && same(v.prefs, { showKospi: false, watchlistSize: null });
});
T('#X4 너무 큰 보기는 적지 않는다(빈 글) · 보기가 아니면 빈 글', () => viewText({ v: 1, active: 'A1', prefs: { accountChartStates: { A1: { pad: 'x'.repeat(VIEW_STORE_MAX) } } } }) === '' && viewText(null) === '' && viewText({ v: 2, prefs: {} }) === '' && viewText({ v: 1 }) === '');

console.log('\n[4] 덮기 — Drive에서 읽은 묶음 위에 이 기기의 보기');
T('#O1 보기 칸은 이 기기 것으로 · 데이터 칸은 Drive 것 그대로(계좌 묶음은 같은 객체)', () => {
  const drive = mini(), mine = pickView(otherView());
  const out = overlayView(drive, mine);
  return out.activePortfolioId === 'A2' && VIEW_PREF_FIELDS.every((f) => same(out.chartPrefs[f], otherView().chartPrefs[f])) && out.portfolios === drive.portfolios && out.customLinks === drive.customLinks
    && same(out.chartPrefs.indicatorScales, drive.chartPrefs.indicatorScales) && same(out.chartPrefs.rebalExtraQtyMap, drive.chartPrefs.rebalExtraQtyMap) && same(out.chartPrefs.intDashCompStocks, drive.chartPrefs.intDashCompStocks)
    && out.portfolioUpdatedAt === 1000 && out.chartPrefsUpdatedAt === 1000 && same(out.compStocks, drive.compStocks);
});
T('#O2 받은 묶음을 고치지 않는다', () => { const drive = mini(), before = JSON.stringify(drive); overlayView(drive, pickView(otherView())); return JSON.stringify(drive) === before; });
T('#O3 이 기기에 보기가 없으면(첫 접속·못 읽음) Drive 묶음 그대로(같은 객체) — 마지막으로 저장한 기기의 모습이 첫 모습', () => { const drive = mini(); return overlayView(drive, null) === drive && overlayView(drive, undefined) === drive && overlayView(drive, { v: 2, prefs: {} }) === drive && overlayView(null, pickView(mini())) === null; });
T('#O4 보는 계좌 — 그 계좌가 지금도 있고 지워지지 않았을 때만(없거나 지운 계좌면 Drive 것)', () => {
  const drive = mini();
  const to = (id) => overlayView(drive, { v: 1, active: id, prefs: {} }).activePortfolioId;
  return to('A2') === 'A2' && to('A9') === 'A1' && to('ZZ') === 'A1' && to(null) === 'A1' && overlayView({ ...drive, portfolios: undefined }, { v: 1, active: 'A2', prefs: {} }).activePortfolioId === 'A1';
});
T('#O5 이 기기에 없는 칸은 Drive 것 그대로(새로 생긴 보기 칸 · 일부만 적힌 보기)', () => {
  const drive = mini();
  const out = overlayView(drive, { v: 1, active: null, prefs: { hideAmounts: true } });
  return out.chartPrefs.hideAmounts === true && VIEW_PREF_FIELDS.filter((f) => f !== 'hideAmounts').every((f) => same(out.chartPrefs[f], drive.chartPrefs[f])) && out.activePortfolioId === 'A1';
});
T('#O6 어떤 보기를 덮어도 데이터는 그대로 — 합치기 모듈의 「데이터만 적은 글」이 같다(무작위 300판)', () => {
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const junk = () => [true, false, 'x', 'A2', 3, null, { a: 1 }, [1], { A1: { k: rnd() } }, ''][Math.floor(rnd() * 10)];
  const drive = mini(), text0 = dataText(drive);
  for (let i = 0; i < 300; i++) {
    const prefs = {};
    for (const f of VIEW_PREF_FIELDS) if (rnd() < 0.6) prefs[f] = junk();
    if (rnd() < 0.3) { prefs.indicatorScales = junk(); prefs.rebalExtraQtyMap = junk(); prefs.portfolios = junk(); }
    const out = overlayView(drive, parseView(JSON.stringify({ v: 1, active: junk(), prefs })));
    if (dataText(out) !== text0 || !sameData(out, drive)) return false;
  }
  return dataText(overlayView(drive, pickView(otherView()))) === text0;
});
T('#O7 표의 보기 칸은 전부 「이 기기 것」 규칙이다(데이터로 합치는 칸을 저장소에 두지 않는다)', () => VIEW_PREF_FIELDS.every((f) => { const r = STATE_RULE.fields.chartPrefs.fields[f]; return !!r && r.k === 'local' && r.view === true; }) && STATE_RULE.fields.activePortfolioId.view === true);

console.log('\n[5] 기기 저장소 — 읽기·쓰기');
T('#S1 적고 다시 읽으면 그 보기 · 다른 계정 칸은 건드리지 않는다', () => {
  const st = new FakeStore();
  st.m.set(viewStoreKey('other@example.com'), 'keep-me');
  const last = writeDeviceView(st, EMAIL, otherView(), null);
  return typeof last === 'string' && last.length > 50 && st.sets === 1 && same(readDeviceView(st, EMAIL), pickView(otherView())) && st.m.get(viewStoreKey('other@example.com')) === 'keep-me' && st.m.size === 2 && readDeviceView(st, 'nobody@example.com') === null;
});
T('#S2 글이 그대로면 다시 적지 않는다 · 데이터만 바뀌어도 적지 않는다 · 보기가 바뀌면 적는다', () => {
  const st = new FakeStore();
  const a = mini();
  let last = writeDeviceView(st, EMAIL, a, null);
  last = writeDeviceView(st, EMAIL, clone(a), last);
  const b = clone(a); b.portfolios[0].portfolio[0].quantity = 5; b.chartPrefs.indicatorScales = { us10y: 9 }; b.portfolioUpdatedAt = 2000;
  last = writeDeviceView(st, EMAIL, b, last);
  const one = st.sets === 1;
  const c = clone(b); c.chartPrefs.hideAmounts = true;
  last = writeDeviceView(st, EMAIL, c, last);
  return one && st.sets === 2 && readDeviceView(st, EMAIL).prefs.hideAmounts === true;
});
T('#S3 저장소가 막혀 있어도(읽기·쓰기 오류) 오류를 올리지 않는다 — 없음·그대로', () => {
  const st = new FakeStore(); st.fail = true;
  return readDeviceView(st, EMAIL) === null && writeDeviceView(st, EMAIL, mini(), 'prev') === 'prev' && readDeviceView(null, EMAIL) === null && writeDeviceView(null, EMAIL, mini(), null) === null && writeDeviceView(st, '', mini(), null) === null && readDeviceView(new FakeStore(), '') === null;
});
T('#S4 깨진 칸은 없는 것으로 읽는다(Drive 것을 쓴다) — 다음 저장이 고쳐 적는다', () => {
  const st = new FakeStore();
  st.m.set(viewStoreKey(EMAIL), '{broken');
  const none = readDeviceView(st, EMAIL) === null && overlayView(mini(), readDeviceView(st, EMAIL)).activePortfolioId === 'A1';
  writeDeviceView(st, EMAIL, otherView(), null);
  return none && readDeviceView(st, EMAIL).active === 'A2';
});
T('#S5 한 바퀴 — 이 기기에서 보던 모습을 적고, 다른 기기가 데이터를 고친 Drive 묶음을 읽어 덮으면: 데이터는 새것 · 보기는 내 것', () => {
  const st = new FakeStore();
  writeDeviceView(st, EMAIL, otherView(), null);
  const drive = mini(); drive.portfolios[0].portfolio[0].quantity = 800; drive.chartPrefs.hideAmounts = false; drive.activePortfolioId = 'A1';
  const out = overlayView(drive, readDeviceView(st, EMAIL));
  return out.portfolios[0].portfolio[0].quantity === 800 && out.activePortfolioId === 'A2' && out.chartPrefs.hideAmounts === true && out.chartPrefs.intChartPeriod === '3m' && sameData(out, drive);
});

console.log('\n[5b] 시장 자료 묶음이 마지막으로 올린 것과 같은가(sameParts) — 같은 객체이거나 갈래의 글이 같다');
T('#M1 같은 객체 · 겉만 새로 만든 묶음(갈래는 같은 객체) · 갈래까지 새로 만들었어도 내용이 같으면 같다', () => {
  const k = { '2026-12-16': 100.5, '2026-12-17': 101 }, sp = { '2026-12-16': 7 };
  const a = { kospi: k, sp500: sp, nasdaq: undefined };
  return sameParts(a, a) && sameParts(a, { kospi: k, sp500: sp, nasdaq: undefined }) && sameParts(a, { kospi: { ...k }, sp500: { ...sp }, nasdaq: undefined }) && sameParts({}, {}) && sameParts({ us10y: 4.2, us10yChg: -0.1 }, { us10y: 4.2, us10yChg: -0.1 });
});
T('#M2 값 하나·날짜 하나·갈래 하나가 달라지면 다르다', () => {
  const a = { kospi: { '2026-12-16': 100.5, '2026-12-17': 101 }, sp500: { '2026-12-16': 7 } };
  return !sameParts(a, { kospi: { '2026-12-16': 100.5, '2026-12-17': 101.1 }, sp500: { '2026-12-16': 7 } })
    && !sameParts(a, { kospi: { '2026-12-16': 100.5, '2026-12-17': 101, '2026-12-18': 102 }, sp500: { '2026-12-16': 7 } })
    && !sameParts(a, { kospi: a.kospi }) && !sameParts(a, { ...a, nasdaq: {} }) && !sameParts(a, { kospi: a.kospi, nasdaq: a.sp500 })
    && !sameParts({ us10y: 4.2 }, { us10y: 4.3 }) && !sameParts({ us10y: 4.2 }, { us10y: '4.2' });
});
T('#M3 없는 것·묶음이 아닌 것은 같은 객체일 때만 같다(모르면 「다르다」 = 올린다)', () => {
  const o = { a: 1 };
  return sameParts(null, null) && sameParts(undefined, undefined) && !sameParts(null, {}) && !sameParts({}, null) && !sameParts(undefined, o) && !sameParts(o, 'x') && !sameParts(1, 1.5) && !sameParts({ a: NaN }, { a: NaN }) && !sameParts({ a: { x: 1 } }, { a: 5 });
});
T('#M4 글로 바꿀 수 없는 갈래(돌고 도는 묶음)는 오류 없이 「다르다」', () => {
  const x = { v: 1 }; x.self = x; const y = { v: 1 }; y.self = y;
  return sameParts({ k: x }, { k: y }) === false && sameParts({ k: x }, { k: x }) === true;
});
T('#M5 받은 묶음을 고치지 않는다', () => {
  const a = { kospi: { d: 1 }, sp500: { d: 2 } }, b = { kospi: { d: 1 }, sp500: { d: 3 } };
  const ta = JSON.stringify(a), tb = JSON.stringify(b);
  sameParts(a, b); sameParts(b, a);
  return JSON.stringify(a) === ta && JSON.stringify(b) === tb;
});

console.log('\n[6] 소스 대조');
{
  const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const vs = read('src/viewStore.ts'), vsc = strip(vs);
  const uds = strip(read('src/hooks/useDriveSync.ts')), app = strip(read('src/App.tsx')), cfg = read('src/config.ts'), sm = strip(read('src/stateMerge.ts'));
  const cnt = (t, re) => (t.match(re) || []).length;
  ok('#G1 기기 저장소 모듈의 import는 합치기 모듈의 보기 칸 목록뿐', same([...vs.matchAll(/^import[^\n]*from\s+'([^']+)'/gm)].map((m) => m[1]), ['./stateMerge.ts']) && /^import \{ VIEW_PREF_FIELDS \} from '\.\/stateMerge\.ts';$/m.test(vs));
  ok('#G2 지우는 동작이 없다(칸 지우기·모두 지우기·파일 지우기) · 저장소·Drive·시계를 스스로 부르지 않는다', !/removeItem|\.clear\(|\bdelete\b|localStorage|sessionStorage|indexedDB|\bfetch\(|Date\.now|new Date|Math\.random|\bwindow\b|\bdocument\b/.test(vsc));
  ok('#G3 저장소에 하는 일은 읽기 한 곳·쓰기 한 곳뿐', cnt(vsc, /store\.getItem\(key\)/g) === 1 && cnt(vsc, /store\.setItem\(key, text\)/g) === 1 && cnt(vsc, /\.getItem\(|\.setItem\(/g) === 2);
  ok('#G4 고르기·읽기·덮기 모두 표의 보기 칸만 돈다', cnt(vsc, /for \(const f of VIEW_PREF_FIELDS\) \{/g) === 3 && !/Object\.assign\(|\.\.\.view\.prefs|\.\.\.raw\.prefs/.test(vsc));
  const walk = (dir) => readdirSync(join(ROOT, dir)).flatMap((n) => { const p = `${dir}/${n}`; return statSync(join(ROOT, p)).isDirectory() ? walk(p) : [p]; });
  const srcFiles = walk('src').filter((p) => /\.(ts|tsx)$/.test(p));
  ok('#G5 이 모듈을 부르는 곳은 저장·받기 훅(useDriveSync)뿐', srcFiles.filter((p) => p !== 'src/viewStore.ts' && /viewStore/.test(strip(read(p)))).join() === 'src/hooks/useDriveSync.ts');
  ok('#G6 저장 칸 이름(assPage:view)을 다른 파일이 직접 쓰지 않는다', srcFiles.filter((p) => p !== 'src/viewStore.ts' && /assPage:view/.test(strip(read(p)))).length === 0);
  ok('#G7 스위치 — config의 한 줄(true·false) · App은 스위치를 모른다', /^export const SYNC_VIEW_LOCAL = (true|false);$/m.test(cfg) && !/SYNC_VIEW_LOCAL/.test(app) && /import \{ GOOGLE_CLIENT_ID, ADMIN_EMAIL, SYNC_MODE, SYNC_VIEW_LOCAL, SYNC_ADMIN_VIEW \} from '\.\.\/config';/.test(uds));
  ok('#G8 엔진에는 연결을 만들 때 옵션으로만 넘긴다(연결 1곳)', cnt(uds, /engineOpts: \{ viewLocal: SYNC_VIEW_LOCAL \},/g) === 1 && cnt(uds, /createSyncLink\(/g) === 1);
  ok('#G9 켜진 조건 = 스위치 · STATE를 정상으로 읽은 뒤 · 전환 중·읽는 중 아님 · 살아 있는 새 길 연결(이 폴더) · 그 연결의 계정 · 넣은 내용이 저장 묶음에 실린 뒤',
    /const syncViewOn = \(\) => \{\n\s*if \(!SYNC_VIEW_LOCAL \|\| !stateAppliedRef\.current \|\| adminTransitioningRef\.current \|\| syncStatusRef\.current === 'loading'\) return null;\n\s*const cur = syncLinkRef\.current;\n\s*return cur && cur\.email && cur\.email === \(authUser\?\.email \|\| ''\) && syncLinkOn\(\) === cur\.link && syncLiveReady\(\) \? cur : null;\n\s*\};/.test(uds)
    && /syncLinkRef\.current = \{ link, folderId, email: authUser\?\.email \|\| '', adminAs \};/.test(uds));
  ok('#G10 기기 저장소 쓰기는 한 곳 — 0.6초 모아 · 그때 다시 조건을 본다 · 저장 묶음에서 고른다',
    /const syncKeepView = \(\) => \{\n\s*if \(syncViewTimerRef\.current \|\| !syncViewOn\(\)\) return;\n\s*syncViewTimerRef\.current = setTimeout\(\(\) => \{\n\s*syncViewTimerRef\.current = null;\n\s*const cur = syncViewOn\(\);\n\s*if \(cur\) syncViewTextRef\.current = writeDeviceView\(syncViewStore\(\), cur\.email, saveStateRef\.current, syncViewTextRef\.current\);\n\s*\}, 600\);\n\s*\};/.test(uds)
    && cnt(uds, /writeDeviceView\(/g) === 1 && cnt(uds, /readDeviceView\(/g) === 1 && cnt(uds, /overlayView\(/g) === 1 && cnt(uds, /localStorage/g) === 1);
  ok('#G11 부팅 — 새 길 탭이고 스위치가 켜진 때만 이 기기의 보기를 덮는다(화면에 넣기 직전 · 옛 길은 Drive 묶음 그대로)',
    /if \(viaLink && SYNC_VIEW_LOCAL\) \{\n\s*syncViewTextRef\.current = null;\n\s*stateToApply = overlayView\(stateToApply, readDeviceView\(syncViewStore\(\), authUser\?\.email\)\);\n\s*\}\n\s*if \(viaLink\) syncBootLiveRef\.current = saveStateRef\.current;\n\s*applyStateData\(stateToApply, null, marketData, opts\);/.test(uds));
  ok('#G12 보기만 바뀐 저장 건너뛰기 — STATE 미적용 가드·토큰 확인 뒤 · 「저장 중」 표시 앞 · 백업을 남기는 저장은 건너뛰지 않는다',
    /if \(!token\) \{ setDriveStatus\('auth_needed'\); return; \}\n\s*if \(!versioned && syncViewOnly\(state\)\) return;\n\s*const isAdminEdit = !!adminViewingAsRef\.current;/.test(uds)
    && uds.indexOf('if (!stateAppliedRef.current) {\n      if (!saveBlockedNotifiedRef.current) {') > 0 && uds.indexOf('if (!stateAppliedRef.current) {\n      if (!saveBlockedNotifiedRef.current) {') < uds.indexOf('if (!versioned && syncViewOnly(state)) return;')
    && uds.indexOf('if (!versioned && syncViewOnly(state)) return;') < uds.indexOf("setSS('saving');\n      setDriveStatus('saving');") && cnt(uds, /syncViewOnly\(state\)/g) === 1);
  const vo = (/const syncViewOnly = \(state: any\) => \{\n([\s\S]*?)\n  \};/.exec(uds) || [])[1] || '';
  ok('#G13 건너뛰는 조건 — 새 길 연결 · 실패 뒤가 아님(ready) · MARKET이 마지막으로 올린 것과 같음(없으면 올린다) · STOCK 그대로 · 저장할 것 표시가 없거나, 있으면 연결이 「쓸 것 없음」이라 답함 → 그때만 표시를 닫는다',
    /^\s*const cur = syncViewOn\(\);\n\s*if \(!state \|\| !cur \|\| syncStatusRef\.current !== 'ready'\) return false;/.test(vo)
    && /if \(!m \|\| !sameParts\(m\.mi, state\.marketIndices\) \|\| !sameParts\(m\.mInd, state\.marketIndicators\) \|\| !sameParts\(m\.ihm, state\.indicatorHistoryMap\)\) return false;/.test(vo)
    && /if \(!changed\(state\)\) return true;\n\s*syncAdopt\(state\);/.test(vo) && vo.indexOf('sameParts(m.mi') < vo.indexOf('if (!changed(state)) return true;') && vo.indexOf('lastSavedStockMapRef.current') < vo.indexOf('if (!changed(state)) return true;')
    && /if \(shm !== lastSavedStockMapRef\.current && stockHydratedRef\.current && Object\.keys\(shm \|\| \{\}\)\.length > 0\) return false;/.test(vo)
    && /syncAdopt\(state\);\n\s*const live = saveStateRef\.current;\n\s*if \(!live \|\| !cur\.link\.viewOnly\(\)\) return false;/.test(vo)
    && vo.indexOf('cur.link.viewOnly()') < vo.indexOf('lastDriveSavedPortfolioUpdatedAtRef.current = pu;') && /return true;$/.test(vo.trim()) && !/saveDriveFile|saveVersionFile|setSS\(|setDriveStatus\(/.test(vo));
  ok('#G14 MARKET을 마지막으로 쓴 객체는 STOCK·MARKET 쓰기가 모두 끝난 뒤에만 적는다(실패한 저장은 적지 않는다)', cnt(uds, /lastSavedMarketRef\.current = /g) === 1
    && /saveDriveFile\(token, folderId, DRIVE_FILES\.MARKET, \{ marketIndices: mi, marketIndicators: mInd, indicatorHistoryMap: ihm \}\),\n\s*\]\);\n\s*lastSavedMarketRef\.current = \{ mi, mInd, ihm \};\n\s*setSS\('ready'\);/.test(uds));
  ok('#G15 App — 저장 묶음을 만든 바로 뒤에 한 줄로 부른다 · 훅에서 받는다 · 저장소를 직접 만지지 않는다',
    /\n    saveStateRef\.current = state;\n    syncKeepView\(\);\n    if \(!isInitialLoad\.current && driveTokenRef\.current\) \{/.test(app) && cnt(app, /syncKeepView/g) === 2 && /syncApplyingRef, syncCloseSave, syncKeepView,\s*\} = useDriveSync\(/.test(app) && !/viewStore|assPage:view/.test(app));
  ok('#G16 옛 길 그대로 — 저장 방아쇠(구조 지문·차트 설정 효과)와 저장 효과의 타이머는 손대지 않았다',
    /if \(portfolioStructureKey !== prevPortfolioStructureRef\.current\) \{\n\s*const wasInitial = prevPortfolioStructureRef\.current === '';\n\s*prevPortfolioStructureRef\.current = portfolioStructureKey;/.test(app)
    && /useEffect\(\(\) => \{\n\s*if \(isInitialLoad\.current\) return;\n\s*chartPrefsUpdatedAtRef\.current = Date\.now\(\);\n\s*\}, \[chartPeriod, dateRange, appliedRange, intChartPeriod, intDateRange, intAppliedRange, intSec, showKospi, showSp500, showNasdaq, showIndicatorsInChart, goldIndicators, goldIndicatorColors, indicatorScales,/.test(app)
    && /driveSaveTimerRef\.current = setTimeout\(\(\) => \{\n\s*saveAllToDrive\(state\);\n\s*\}, chartPeriodChanged \? 50 : 800\);/.test(app));
  const fp = app.slice(app.indexOf('const portfolioStructureKey = JSON.stringify(['), app.indexOf('rebalExtraKey,\n    ]);'));
  ok('#G17 구조 지문에서 칸을 빼지 않았다 — 보는 계좌·접힘·비교 종목 칸이 그대로 있다(보기만 바뀐 저장은 내용 비교로 가린다)', fp.length > 500 && /activePortfolioId, customLinks, overseasLinks/.test(fp) && /intSec, sectionCollapsedMap/.test(fp));
  ok('#G18 차트 지표 세 칸은 보기 칸 — 「받은 내용 넣기」에 없다 · 표에 데이터 규칙으로 남아 있지 않다', ['showIndicatorsInChart', 'goldIndicators', 'goldIndicatorColors'].every((f) => VIEW_PREF_FIELDS.includes(f) && !new RegExp(`\\n\\s*${f}: mapOf\\(`).test(sm) && !app.includes(`put(['chartPrefs', '${f}']`)));
  ok('#G19 package.json에 verify:view-store 등록', JSON.parse(read('package.json')).scripts['verify:view-store'] === 'node scripts/verify-view-store.mjs');
  const claude = read('CLAUDE.md');
  ok('#G20 CLAUDE.md 「브라우저 저장소 정책」에 예외로 적혀 있다(금액·수량 없음)', /assPage:view:v1:/.test(claude.slice(claude.indexOf('## 브라우저 저장소 정책'))) && /viewStore\.ts/.test(claude));
}

console.log(`\n총 ${pass + fail}건 — 통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
