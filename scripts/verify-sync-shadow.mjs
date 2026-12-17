#!/usr/bin/env node
// 여러 기기 동시 사용 ②-b 첫 배포 — 그림자 실행 검증.   실행: npm run verify:sync-shadow
//
// 발단(사용자 요청 2026-12-17): 합치기를 실제 저장에 연결하기 전에, 관리자 계정의 실제 데이터로 「돌려만」 본다
//   (쓰지도 화면에 넣지도 않는다). 사용자 조건 — 데이터·저장 기록에 문제가 생기면 중단 · 사이트가 안 열리면 안 된다.
//   명세 = 저장소 루트 「다기기_동시사용_설계_2026-12.md」 §5 ②-b · §7.2.
//
// 구성 ①  스위치(src/syncSwitch.ts) — 값 하나·주소 ?sync=classic·관리자 본인만.
// 구성 ②  결과 줄에 값이 없다 — 이름·코드·열쇠·금액·날짜를 심은 가짜 STATE로 세 차례를 돌려 줄을 통째로 뒤진다.
// 구성 ③  계산(src/syncShadow.ts) — 제자리 합치기·차이 자리·한쪽만 고침·둘 다 고침·판정.
// 구성 ④  차례(src/syncShadowRun.ts) — 가짜 Drive·시계로: 처음 읽기·보일 때만·간격·횟수 한도·실패하면 그만.
// 구성 ⑤  소스 대조 — 옛 저장·받기 길은 새 코드를 지나지 않는다 · 그림자 길은 STATE에 쓰지 않는다 · 지우는 동작 0.

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
const ok = (label, cond) => { if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`); } };
const T = async (label, fn) => { let r = false; try { r = await fn(); } catch (e) { console.log(`    (오류) ${String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')}`); } ok(label, r === true); };

let M, S, R, W, AV;
try {
  M = await import(pathToFileURL(join(ROOT, 'src/stateMerge.ts')).href);
  S = await import(pathToFileURL(join(ROOT, 'src/syncShadow.ts')).href);
  R = await import(pathToFileURL(join(ROOT, 'src/syncShadowRun.ts')).href);
  W = await import(pathToFileURL(join(ROOT, 'src/syncSwitch.ts')).href);
  AV = await import(pathToFileURL(join(ROOT, 'src/syncAdminView.ts')).href);
} catch (e) {
  if (e && e.code === 'ERR_UNKNOWN_FILE_EXTENSION') {
    console.log('  (건너뜀) 이 Node는 .ts 를 직접 읽지 못합니다 — Node 22.18 이상에서 실행하세요');
    process.exit(0);
  }
  throw e;
}
const { sameData } = M;
const { shadowStep, shadowFlag, gapWhere, safeSeg, safePath, safeError, safeMsg } = S;
const { createShadowRunner, trimShadow, deviceKind, isAuthError, SHADOW_LIMITS } = R;
const { syncPathFor, syncClassicAsked, SYNC_MODES, oneDeviceRule } = W;
const { adminSafeName, adminViewDrive, ADMIN_SAFE_PREFIX } = AV;

const clone = (v) => JSON.parse(JSON.stringify(v));
const acc = (s, id) => s.portfolios.find((p) => p.id === id);
const item = (s, aid, iid) => acc(s, aid).portfolio.find((x) => x.id === iid);
const text = (v) => JSON.stringify(v);

// ── 값을 심은 가짜 STATE(전부 지어낸 것) — 아래 낱말이 결과 줄에 하나라도 보이면 실패 ──
const SECRETS = ['비밀', '몰래', 'ZZTICK', '987650', 'SECRET', '77777777', '31415926', '4242424', '2031-03', 'MEMOX', 'example.com'];
function mini() {
  const stock = (id, name, code, extra = {}) => ({ id, type: 'stock', category: '주식', code, name, quantity: 10, purchasePrice: 1000, investAmount: 77777777, targetRatio: 10, currentPrice: 1100, changeRate: 1.2, ...extra });
  const account = (id, name, accountType, portfolio, extra = {}) => ({ id, name, accountType, startDate: '2024-01-02', portfolio, principal: 31415926, history: [{ date: '2031-03-03', evalAmount: 31415926, principal: 31415926, isFixed: true }], depositHistory: [], depositHistory2: [], settings: { mode: 'rebalance', amount: 0 }, holdingSnapshots: [], tradeLog: [], investmentNotes: [], memo: 'MEMOX 적어 둔 글', actualDividend: { ZZTICK: { '2031-03': 4242424 } }, ...extra });
  return {
    portfolios: [
      account('idSECRET1', '비밀계좌', 'pension', [stock('itSECRET1', '몰래ETF 200', '987650'), stock('itSECRET2', '몰래 미국', 'ZZTICK'), { id: 'cSECRET', type: 'deposit', category: '예수금', name: '예수금', depositAmount: 4242424 }]),
      account('idSECRET2', '비밀해외', 'overseas', [stock('uSECRET', 'ZZTICK', 'ZZTICK', { investAmountUsd: 2500, investAmount: 0, purchasePrice: 25, quantity: 100 })]),
      account('idSECRET3', '비밀직접', 'simple', [], { evalAmount: 77777777, principalManual: true }),
    ],
    activePortfolioId: 'idSECRET1',
    customLinks: [{ name: '비밀 링크', url: 'https://example.com/a' }],
    calendarMemos: { '2031-03-03': [{ id: 'mSECRET', text: 'MEMOX 달력' }] },
    chartPrefs: { showKospi: true, showSp500: false, intChartPeriod: '1y', rebalExtra: { idSECRET1: { itSECRET1: 3 } } },
    portfolioUpdatedAt: 1000, chartPrefsUpdatedAt: 1000,
  };
}
const leaks = (v) => { const s = JSON.stringify(v); return SECRETS.filter((w) => s.includes(w)); };
const A1 = 'idSECRET1', S1 = 'itSECRET1';
const Q = 'portfolios/[*]/portfolio/[*]/quantity';

// ═══ [1] 스위치 ═══
console.log('\n[1] 스위치 — 이 탭이 어느 길로 가는가');
{
  const ADMIN = 'boss@example.org';
  const at = (mode, o = {}) => syncPathFor({ mode, email: ADMIN, adminEmail: ADMIN, impersonating: false, search: '', ...o });
  ok('#W1 값은 넷뿐', SYNC_MODES.join(',') === 'off,shadow,admin,all');
  ok('#W2 off = 누구나 옛 방식', at('off') === 'classic' && at('off', { email: 'u@example.org' }) === 'classic');
  ok('#W3 shadow = 관리자 본인만 그림자 · 다른 사용자는 옛 방식', at('shadow') === 'shadow' && at('shadow', { email: 'u@example.org' }) === 'classic');
  ok('#W4 shadow = 저장·받기를 바꾸는 길(engine)이 아니다', SYNC_MODES.every((m) => m !== 'shadow' || at(m) !== 'engine'));
  ok('#W5 admin = 관리자 본인만 새 길', at('admin') === 'engine' && at('admin', { email: 'u@example.org' }) === 'classic');
  ok('#W6 all = 모두 새 길', at('all') === 'engine' && at('all', { email: 'u@example.org' }) === 'engine');
  ok('#W7 주소 ?sync=classic = 어느 값이든 옛 방식', SYNC_MODES.every((m) => at(m, { search: '?sync=classic' }) === 'classic' && at(m, { search: '?a=1&sync=classic&b=2' }) === 'classic'));
  ok('#W8 비슷한 주소는 아니다', !syncClassicAsked('?sync=classical') && !syncClassicAsked('?async=classic') && !syncClassicAsked('?xsync=classic') && syncClassicAsked('?sync=classic'));
  ok('#W9 관리자 접속(다른 사용자 데이터) — 스위치(adminView)가 없거나 꺼졌으면 어느 값이든 옛 방식', SYNC_MODES.every((m) => at(m, { impersonating: true }) === 'classic' && at(m, { impersonating: true, adminView: false }) === 'classic' && at(m, { impersonating: true, email: 'u@example.org', adminView: undefined }) === 'classic'));
  ok('#W9b 관리자 접속 — 스위치가 켜졌고 모든 사용자가 새 길(all)일 때만 새 길 · admin·shadow·off면 옛 방식 · 참이 아닌 값(글자 등)은 꺼짐', at('all', { impersonating: true, adminView: true, email: 'u@example.org' }) === 'engine' && ['off', 'shadow', 'admin'].every((m) => at(m, { impersonating: true, adminView: true, email: 'u@example.org' }) === 'classic') && at('all', { impersonating: true, adminView: 'yes', email: 'u@example.org' }) === 'classic' && at('all', { impersonating: true, adminView: 1, email: 'u@example.org' }) === 'classic');
  ok('#W9c 관리자 접속 — 주소 ?sync=classic·로그인 전은 스위치가 켜져도 옛 방식 · 관리자 접속이 아닌 탭은 이 스위치와 무관', at('all', { impersonating: true, adminView: true, email: 'u@example.org', search: '?adminView=u%40example.org&sync=classic' }) === 'classic' && at('all', { impersonating: true, adminView: true, email: '' }) === 'classic' && SYNC_MODES.every((m) => at(m, { adminView: true }) === at(m) && at(m, { adminView: false, email: 'u@example.org' }) === at(m, { email: 'u@example.org' })));
  ok('#W10 로그인 전·모르는 값 = 옛 방식', at('shadow', { email: '' }) === 'classic' && at('all', { email: null }) === 'classic' && at('engine') === 'classic' && at(undefined) === 'classic');
  ok('#W11 이메일 대소문자·빈칸은 같게 본다', at('shadow', { email: ' Boss@Example.org ' }) === 'shadow');
  ok('#W12 관리자 이메일이 비면 아무도 관리자가 아니다', at('shadow', { adminEmail: '' }) === 'classic' && at('admin', { adminEmail: null }) === 'classic');
  ok('#W13 「한 기기」 규칙 — 모든 사용자가 새 길(all)일 때만 없다 · 내리면(admin·shadow·off)·모르는 값이면 다시 지킨다', oneDeviceRule('all') === false && ['off', 'shadow', 'admin'].every((m) => oneDeviceRule(m) === true) && oneDeviceRule(undefined) === true && oneDeviceRule('') === true && oneDeviceRule('ALL') === true);
}

// ═══ [2] 결과 줄에 값이 없다 ═══
console.log('\n[2] 결과 줄 — 자리 이름·개수·시간만');
{
  ok('#P1 칸 이름은 그대로 · 열쇠는 가린다', safePath(['portfolios', '[idSECRET1]', 'portfolio', '[itSECRET1]', 'quantity']) === Q);
  ok('#P2 이름처럼 안 생긴 조각은 가린다', safeSeg('2031-03-03') === '[*]' && safeSeg('069500') === '[*]' && safeSeg('비밀계좌') === '[*]' && safeSeg('a b') === '[*]' && safeSeg('quantity') === 'quantity' && safeSeg('#order') === '#order');
  ok('#P3 빈 경로 = 맨 위', safePath([]) === '(맨 위)');
  ok('#P4 검사 오류 글의 열쇠를 가린다', safeError('portfolios/[idSECRET1]/portfolio/[itSECRET1]/quantity — 두 쪽에 없던 값이 생김') === `${Q} — 두 쪽에 없던 값이 생김`);
  ok('#P5 열쇠 안에 빗금이 있어도 새지 않는다', safeError('calendarMemos/[2031/03/SECRET]/[mSECRET] — 지운 줄이 다시 생김') === 'calendarMemos/[*]/[*] — 지운 줄이 다시 생김');
  ok('#P6 오류 글 속 따옴표 안·긴 숫자를 가린다', leaks(safeError('검사 중 오류 — Unexpected token, "비밀계좌 77777777" is not valid JSON 31415926')).length === 0);
  ok('#P7 오류 글은 80자까지', safeMsg(new Error('x'.repeat(500))).length === 80);

  const base = mini();
  const mine = clone(base), theirs = clone(base);
  item(mine, A1, S1).quantity = 11; item(theirs, A1, S1).quantity = 12;
  item(mine, A1, 'itSECRET2').name = '몰래 바꾼 이름'; acc(theirs, A1).memo = 'MEMOX 다른 글';
  acc(theirs, 'idSECRET2').portfolio.push({ id: 'newSECRET', type: 'stock', category: '주식', code: 'ZZTICK', name: '몰래 새 종목', quantity: 1, purchasePrice: 77777777, investAmount: 77777777 });
  mine.calendarMemos['2031-03-04'] = [{ id: 'm2SECRET', text: 'MEMOX 둘째' }];
  const mem = { prev: null };
  const first = shadowStep(mem, { kind: 'first', rawText: text(base) });
  const gap = shadowStep(mem, { kind: 'gap', localText: text(mine) });
  const changed = shadowStep(mem, { kind: 'changed', rawText: text(theirs), localText: text(mine) });
  ok('#P8 세 차례의 줄 어디에도 심어 둔 값이 없다', leaks([first, gap, changed]).length === 0);
  ok('#P9 둘 다 고친 칸은 자리와 종류만 적힌다', changed.three.conflicts.n >= 1 && Object.keys(changed.three.conflicts.where).some((k) => k === 'portfolios/[*]/portfolio/[*]/trade · bundle'));
  ok('#P10 줄에 충돌의 이름·값 칸이 없다', !/"names"|"base"|"mine":\{"qty|"theirs":\{"qty|"picked"|"merged"/.test(JSON.stringify(changed)));
  ok('#P11 줄 하나는 작다(6천 자 안)', [first, gap, changed].every((l) => JSON.stringify(l).length < 6000));
  const odd = clone(base);
  odd['비밀 칸'] = { a: 1 }; odd.portfolios[0]['2031-03'] = [1]; odd.portfolios[0].portfolio[0]['987650'] = 5; odd.chartPrefs['MEMOX 칸'] = 1;
  ok('#P12 모르는 칸 이름이 값처럼 생겼으면 그것도 가린다', leaks(gapWhere(base, odd)).length === 0 && leaks(shadowStep({ prev: null }, { kind: 'first', rawText: text(odd) })).length === 0);
}

// ═══ [3] 계산 ═══
console.log('\n[3] 계산 — 실제 묶음으로 돌려만 본다');
{
  const base = mini();
  const mem = { prev: null };
  const first = shadowStep(mem, { kind: 'first', rawText: text(base) });
  ok('#C1 제자리 합치기 = 쓸 것도 넣을 것도 없음 · 검사 통과', first.ident.ok === true && first.ident.check === true && first.ident.needWrite === false && first.ident.needApply === false && first.ident.conflicts.n === 0);
  ok('#C2 제자리 합치기 결과가 글자까지 같다', first.ident.exact === true && first.ident.exactWhere === undefined);
  ok('#C3 판정 ok · 기준을 기억한다', first.flag === 'ok' && sameData(mem.prev, base));
  ok('#C4 표시(_sync)가 없는 파일임을 적는다', first.ident.hasSync === false && shadowStep({ prev: null }, { kind: 'first', rawText: text({ ...base, _sync: { v: 1, rev: 'r1', dev: 'd', at: 1, anc: [] } }) }).ident.hasSync === true);

  const same = shadowStep(mem, { kind: 'gap', localText: text(base) });
  ok('#C5 같은 묶음 = 차이 0', same.gap.same === true && same.gap.all.n === 0 && same.gap.data.n === 0 && same.mine.needWrite === false && same.flag === 'ok');

  const priced = clone(base);
  item(priced, A1, S1).currentPrice = 2222; item(priced, A1, S1).changeRate = -3; priced.chartPrefs.showKospi = false; priced.activePortfolioId = 'idSECRET2';
  const g1 = shadowStep(mem, { kind: 'gap', localText: text(priced) });
  ok('#C6 시세·보기만 다르면 「데이터는 같다」 — 쓸 것 없음', g1.gap.same === true && g1.gap.data.n === 0 && g1.mine.needWrite === false);
  ok('#C7 그래도 어느 칸이 글자로 다른지는 적는다', g1.gap.all.where['portfolios/[*]/portfolio/[*]/currentPrice'] === 1 && g1.gap.all.where['chartPrefs/showKospi'] === 1 && g1.gap.all.where.activePortfolioId === 1);

  const edited = clone(base);
  item(edited, A1, S1).quantity = 15; acc(edited, 'idSECRET2').memo = '바꾼 글'; edited.customLinks.push({ name: 'n', url: 'u' });
  const g2 = shadowStep(mem, { kind: 'gap', localText: text(edited) });
  ok('#C8 수량·메모·링크를 고치면 그 자리가 「데이터 차이」로', g2.gap.same === false && g2.gap.data.where[Q] === 1 && g2.gap.data.where['portfolios/[*]/memo'] === 1 && g2.gap.data.where.customLinks === 1);
  ok('#C9 이 탭만 고쳤으면 = 쓸 것 있음 · 충돌 0 · 결과는 이 탭 것', g2.mine.needWrite === true && g2.mine.conflicts.n === 0 && g2.mine.same === true && g2.mine.check === true && g2.flag === 'ok');

  const rows = clone(base);
  acc(rows, A1).portfolio.pop(); acc(rows, A1).portfolio.push({ id: 'n1', type: 'stock', category: '주식', code: '111111', name: '새 종목', quantity: 1, purchasePrice: 1, investAmount: 1 });
  rows.portfolios.push({ ...clone(base.portfolios[2]), id: 'A9' }); rows.portfolios.splice(1, 1);
  const g3 = gapWhere(base, rows);
  ok('#C10 생긴 줄·없어진 줄을 따로 센다', g3.all.where['portfolios/[*]/portfolio/[*] (+)'] === 1 && g3.all.where['portfolios/[*]/portfolio/[*] (−)'] === 1 && g3.all.where['portfolios/[*] (+)'] === 1 && g3.all.where['portfolios/[*] (−)'] === 1 && g3.same === false);
  const swapped = clone(base); swapped.portfolios.reverse();
  ok('#C11 순서만 바뀐 것도 적는다', gapWhere(base, swapped).all.where['portfolios#order'] === 1);

  const m2 = { prev: null };
  shadowStep(m2, { kind: 'first', rawText: text(base) });
  const theirs = clone(base); item(theirs, A1, 'itSECRET2').quantity = 99; theirs.portfolioUpdatedAt = 2000;
  const c1 = shadowStep(m2, { kind: 'changed', rawText: text(theirs), localText: text(base) });
  ok('#C12 Drive만 바뀜 = 결과는 Drive 것 · 화면에 넣을 것 있음 · 쓸 것 없음', c1.theirs.same === true && c1.three.needApply === true && c1.three.needWrite === false && c1.three.conflicts.n === 0 && c1.three.check === true);
  ok('#C13 무엇이 바뀌었는지(앞 내용 → 지금 내용) 자리로 적는다', c1.delta.same === false && c1.delta.data.where[Q] === 1 && c1.gap.same === false);
  ok('#C14 읽은 것이 다음 기준이 된다', sameData(m2.prev, theirs) && c1.flag === 'ok');

  const mineB = clone(theirs), theirsB = clone(theirs);
  item(mineB, A1, S1).quantity = 21; mineB.portfolioUpdatedAt = 3000;
  acc(theirsB, 'idSECRET2').memo = '다른 기기 글'; theirsB.portfolioUpdatedAt = 2500;
  const c2 = shadowStep(m2, { kind: 'changed', rawText: text(theirsB), localText: text(mineB) });
  ok('#C15 서로 다른 칸을 고침 = 둘 다 살고 충돌 0 · 쓸 것도 넣을 것도 있음', c2.three.conflicts.n === 0 && c2.three.needWrite === true && c2.three.needApply === true && c2.three.check === true && c2.flag === 'ok');

  const mineC = clone(theirsB), theirsC = clone(theirsB);
  item(mineC, A1, S1).quantity = 31; item(theirsC, A1, S1).quantity = 32;
  const c3 = shadowStep(m2, { kind: 'changed', rawText: text(theirsC), localText: text(mineC) });
  ok('#C16 같은 칸을 다르게 고침 = 충돌로 세고 검사는 통과', c3.three.conflicts.n >= 1 && c3.three.conflicts.loud >= 1 && c3.three.check === true && c3.flag === 'ok');

  ok('#C17 깨진 글·묶음이 아닌 글은 던진다(기준은 그대로)', (() => { const m = { prev: base }; let n = 0; for (const t of ['{"a":', '[1,2]', '"x"', 'null', '']) { try { shadowStep(m, { kind: 'changed', rawText: t, localText: text(base) }); } catch { n++; } } return n === 5 && m.prev === base; })());
  ok('#C18 기준 없이 차이·바뀜 차례를 부르면 던진다', (() => { let n = 0; for (const k of ['gap', 'changed', 'zzz']) { try { shadowStep({ prev: null }, { kind: k, rawText: text(base), localText: text(base) }); } catch { n++; } } return n === 3; })());

  ok('#C19 판정 — 검사 실패·오류 줄·제자리 합치기가 내용을 바꾸면 bad', shadowFlag({ err: 'x' }) === 'bad' && shadowFlag(null) === 'bad' && shadowFlag({ ...first, ident: { ...first.ident, check: false } }) === 'bad' && shadowFlag({ ...first, ident: { ...first.ident, ok: false } }) === 'bad' && shadowFlag({ ...c2, three: { ...c2.three, errN: 1 } }) === 'bad');
  ok('#C20 판정 — 한쪽만 고쳤는데 그쪽 것과 다르면 odd', shadowFlag({ ...c1, theirs: { ...c1.theirs, same: false } }) === 'odd' && shadowFlag({ ...g2, mine: { ...g2.mine, same: false } }) === 'odd' && shadowFlag({ ...first, ident: { ...first.ident, exact: false } }) === 'odd');

  // 무작위 — 「데이터가 다르다」와 「데이터 차이 자리가 있다」가 늘 같이 간다
  let seed = 20261217;
  const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const EDITS = [
    (s) => { item(s, A1, S1).quantity += 1; },
    (s) => { item(s, A1, S1).currentPrice += 7; },
    (s) => { acc(s, A1).memo += '!'; },
    (s) => { acc(s, 'idSECRET2').history.push({ date: `2026-12-${10 + Math.floor(rnd() * 15)}`, evalAmount: 5, principal: 5, isFixed: true }); },
    (s) => { s.chartPrefs.showSp500 = !s.chartPrefs.showSp500; },
    (s) => { s.customLinks.push({ name: 'x', url: 'y' }); },
    (s) => { acc(s, A1).investmentNotes.push({ id: `n${Math.floor(rnd() * 1e6)}`, date: '2026-12-01', content: 'c' }); },
    (s) => { acc(s, A1).portfolio.reverse(); },
    (s) => { s.activePortfolioId = 'idSECRET3'; },
    (s) => { acc(s, 'idSECRET3').evalAmount += 1; },
    (s) => { s.calendarMemos['2026-12-02'] = [{ id: 'k', text: 't' }]; },
    (s) => { item(s, 'idSECRET2', 'uSECRET').changeRate = rnd(); },
  ];
  let agree = 0, differ = 0;
  const N = 200;
  for (let i = 0; i < N; i++) {
    const b = clone(base);
    for (let k = 0, n = 1 + Math.floor(rnd() * 3); k < n; k++) EDITS[Math.floor(rnd() * EDITS.length)](b);
    const g = gapWhere(base, b);
    if (g.same === (g.data.n === 0)) agree++;
    if (!g.same) differ++;
  }
  ok(`#C21 무작위 ${N}판 — 데이터가 다르면 그 자리가 꼭 하나는 적힌다(다름 ${differ}판)`, agree === N && differ > 20 && differ < N);
}

// ═══ [4] 차례 ═══
console.log('\n[4] 차례 — 언제 확인하고 언제 읽는가');
const L = SHADOW_LIMITS;
function rig(o = {}) {
  const c = { sig: 'g1', size: 100, visible: true, settled: false, busy: false, now: 1_000_000, local: '{"a":1}', raw: '{"a":1}', statN: 0, readN: 0, msgs: [], lines: [], statErr: null, computeErr: null, reportErr: null, note: null, order: [] };
  const mem = { prev: null };
  const io = {
    stat: async () => { c.statN++; c.order.push('stat'); if (c.statErr) throw c.statErr; return c.sig ? { sig: c.sig, size: c.size } : null; },
    readText: async () => { c.readN++; c.order.push('read'); return c.raw; },
    localText: () => c.local,
    compute: async (m) => { c.msgs.push(m); c.order.push(`compute:${m.kind}`); if (c.computeErr) throw c.computeErr; return o.real ? shadowStep(mem, m) : { kind: m.kind, flag: 'ok' }; },
    report: async (line) => { c.order.push('report'); if (c.reportErr) throw c.reportErr; c.lines.push(line); return c.note; },
    now: () => c.now, visible: () => c.visible, settled: () => c.settled, busy: () => c.busy,
  };
  return { c, run: createShadowRunner(io, { dev: 'dv', ua: 'pc' }, o.limits || L) };
}
await T('#R1 첫 차례 = 확인 → 읽기 → 계산 → 기록(이 순서 · 이 탭 묶음은 쓰지 않는다)', async () => {
  const { c, run } = rig();
  await run.tick();
  return c.order.join(',') === 'stat,read,compute:first,report' && c.lines.length === 1 && c.lines[0].kind === 'first' && c.lines[0].n === 1 && c.lines[0].dev === 'dv' && c.lines[0].ua === 'pc' && c.lines[0].at === c.now && c.lines[0].size === 100 && c.msgs[0].localText === undefined;
});
await T('#R2 화면이 안 보이면 아무것도 하지 않는다', async () => {
  const { c, run } = rig(); c.visible = false;
  await run.tick(); await run.tick();
  return c.statN === 0 && c.lines.length === 0;
});
await T('#R3 서명이 그대로면 확인만 한다(읽지 않는다)', async () => {
  const { c, run } = rig();
  await run.tick(); for (let i = 0; i < 5; i++) { c.now += L.POLL_MS; await run.tick(); }
  return c.statN === 6 && c.readN === 1 && c.lines.length === 1;
});
await T('#R4 서명이 달라져도 앞 읽기에서 60초 안이면 기다린다 · 지나면 읽는다', async () => {
  const { c, run } = rig();
  await run.tick(); c.sig = 'g2'; c.now += L.READ_GAP_MS - 1; await run.tick();
  const early = c.readN;
  c.now += 1; await run.tick();
  return early === 1 && c.readN === 2 && c.lines[1].kind === 'changed' && c.msgs[1].localText === c.local && c.msgs[1].rawText === c.raw;
});
await T('#R5 이 탭이 저장·받는 중이면 다음 차례로 미룬다', async () => {
  const { c, run } = rig();
  await run.tick(); c.sig = 'g2'; c.now += L.READ_GAP_MS; c.busy = true; await run.tick();
  const held = c.readN;
  c.busy = false; c.now += L.POLL_MS; await run.tick();
  return held === 1 && c.readN === 2;
});
await T('#R6 읽기는 세션에 12번까지 — 넘으면 그만둔다', async () => {
  const { c, run } = rig();
  await run.tick();
  for (let i = 0; i < 20; i++) { c.sig = `s${i}`; c.now += L.READ_GAP_MS; await run.tick(); }
  const st = run.state();
  return c.readN === L.MAX_READS && st.stopped === true && st.why === 'reads' && c.lines.length === L.MAX_READS;
});
await T('#R7 정착 뒤 15초가 지나면 「Drive ↔ 이 탭」 차이를 한 번만', async () => {
  const { c, run } = rig();
  await run.tick(); c.now += L.POLL_MS; await run.tick();
  const before = c.lines.length;
  c.settled = true; c.now += L.POLL_MS; await run.tick();
  const armed = c.lines.length;
  c.now += L.SETTLE_GAP_MS; await run.tick();
  for (let i = 0; i < 4; i++) { c.now += L.POLL_MS; await run.tick(); }
  return before === 1 && armed === 1 && c.lines.length === 2 && c.lines[1].kind === 'gap' && c.msgs[1].rawText === undefined && c.readN === 1;
});
await T('#R8 계산이 실패하면 까닭 한 줄만 남기고 그 세션은 끝', async () => {
  const { c, run } = rig(); c.computeErr = new Error('작업자 "비밀계좌" 오류 77777777');
  await run.tick(); c.now += L.POLL_MS; await run.tick(); await run.tick();
  const st = run.state();
  return st.stopped === true && st.why === 'compute' && c.lines.length === 1 && c.lines[0].kind === 'first' && typeof c.lines[0].err === 'string' && leaks(c.lines).length === 0 && c.statN === 1;
});
await T('#R9 Drive 오류가 세 번 이어지면 그만둔다 · 사이에 성공하면 다시 센다', async () => {
  const { c, run } = rig();
  await run.tick();
  c.statErr = new Error('[Drive] 파일 확인 실패 503'); await run.tick(); await run.tick();
  c.statErr = null; await run.tick();
  const alive = run.state().stopped === false;
  c.statErr = new Error('[Drive] 파일 확인 실패 500'); await run.tick(); await run.tick(); await run.tick(); await run.tick();
  const st = run.state();
  return alive && st.stopped === true && st.why === 'fails' && c.statN === 7;
});
await T('#R10 로그인 만료(401)는 그 차례만 쉰다 — 실패로 세지 않는다', async () => {
  const { c, run } = rig();
  await run.tick(); c.statErr = new Error('[Drive] 파일 확인 실패 401');
  for (let i = 0; i < 10; i++) await run.tick();
  const st = run.state();
  c.statErr = null; c.sig = 'g2'; c.now += L.READ_GAP_MS; await run.tick();
  return st.stopped === false && st.fails === 0 && st.authSkips === 10 && c.lines.length === 2 && isAuthError(new Error('x 401: y')) && !isAuthError(new Error('x 4010')) && !isAuthError(new Error('x 503'));
});
await T('#R11 기록을 못 쓰면 실패로 센다(다음 차례에 다시 읽지 않는다)', async () => {
  const { c, run } = rig(); c.reportErr = new Error('[Drive] 파일 덮어쓰기 실패 500');
  await run.tick(); c.now += L.POLL_MS; await run.tick();
  return run.state().fails === 0 && run.state().hasBase === true && c.readN === 1 && c.lines.length === 0;
});
await T('#R12 쓰기 응답의 서명 확인 결과는 다음 줄에 실린다', async () => {
  const { c, run } = rig(); c.note = { md5: true, rev: true, md5Same: true, revSame: true };
  await run.tick(); c.note = null; c.sig = 'g2'; c.now += L.READ_GAP_MS; await run.tick();
  c.sig = 'g3'; c.now += L.READ_GAP_MS; await run.tick();
  return c.lines[0].sig === undefined && c.lines[1].sig && c.lines[1].sig.md5Same === true && c.lines[2].sig === undefined;
});
await T('#R13 차례가 겹치면 뒤의 것은 그냥 돌아간다', async () => {
  const { c, run } = rig();
  await Promise.all([run.tick(), run.tick(), run.tick()]);
  return c.statN === 1 && c.lines.length === 1;
});
await T('#R14 멈춘 뒤에는 아무것도 하지 않는다 · STATE 파일이 없으면 기다린다', async () => {
  const a = rig(); a.c.sig = '';
  await a.run.tick(); await a.run.tick();
  const b = rig(); await b.run.tick(); b.run.stop(); b.c.sig = 'g2'; b.c.now += L.READ_GAP_MS; await b.run.tick();
  return a.c.readN === 0 && a.c.lines.length === 0 && a.run.state().stopped === false && b.c.statN === 1 && b.run.state().why === 'stop';
});
await T('#R15 총 확인 횟수에도 끝이 있다', async () => {
  const { c, run } = rig({ limits: { ...L, MAX_TICKS: 5 } });
  for (let i = 0; i < 9; i++) { c.now += L.POLL_MS; await run.tick(); }
  return c.statN === 5 && run.state().why === 'ticks';
});
await T('#R16 실제 계산을 물려 처음 → 차이 → 바뀜까지(줄에 값 없음 · 모두 ok)', async () => {
  const { c, run } = rig({ real: true });
  const base = mini();
  c.raw = text(base); c.local = text(base);
  await run.tick();
  c.settled = true; c.now += L.POLL_MS; await run.tick(); c.now += L.SETTLE_GAP_MS; await run.tick();
  const next = clone(base); item(next, A1, S1).quantity = 77; next.portfolioUpdatedAt = 5000;
  c.raw = text(next); c.local = text(next); c.sig = 'g2'; c.now += L.READ_GAP_MS; await run.tick();
  const [f, g, ch] = c.lines;
  return c.lines.length === 3 && f.ident.ok && g.gap.same && ch.theirs.same && ch.three.check && ch.three.needWrite === false && ch.three.needApply === false && ch.delta.data.where[Q] === 1 && ch.gap.same && c.lines.every((l) => l.flag === 'ok') && leaks(c.lines).length === 0;
});
{
  const f = trimShadow(null, { n: 1 });
  const many = { v: 1, lines: Array.from({ length: 100 }, (_, i) => ({ n: i })) };
  const t = trimShadow(many, { n: 'new' });
  ok('#R17 기록 파일 = 최근 60줄(새 줄이 맨 끝) · 깨진 파일이면 새로', f.v === 1 && f.lines.length === 1 && t.lines.length === L.MAX_LINES && t.lines[L.MAX_LINES - 1].n === 'new' && t.lines[0].n === 41 && trimShadow('x', { n: 1 }).lines.length === 1 && trimShadow({ lines: [null, 3, { n: 0 }] }, { n: 1 }).lines.length === 2);
  ok('#R18 기기 종류는 휴대폰·PC 둘로만 적는다', deviceKind('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Mobile/15E148') === 'phone' && deviceKind('Mozilla/5.0 (Linux; Android 15) Mobile') === 'phone' && deviceKind('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)') === 'pc' && deviceKind('') === 'pc');
  ok('#R19 한도 — 확인 20초 · 읽기 사이 60초 · 읽기 12번 · 기록 60줄', L.POLL_MS === 20000 && L.READ_GAP_MS === 60000 && L.MAX_READS === 12 && L.MAX_LINES === 60 && L.FIRST_MS >= 3000);
}

// ═══ [5] 소스 대조 ═══
console.log('\n[5] 소스 대조 — 옛 길은 그대로 · 그림자 길은 STATE에 쓰지 않는다');
{
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const importsOf = (s) => [...strip(s).matchAll(/^\s*import\s[^;]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
  const sw = read('src/syncSwitch.ts'), sh = read('src/syncShadow.ts'), rn = read('src/syncShadowRun.ts'), wk = read('src/syncShadowWorker.ts'), hk = read('src/hooks/useSyncShadow.ts');
  const app = read('src/App.tsx'), ds = read('src/driveStorage.ts'), uds = read('src/hooks/useDriveSync.ts'), cfg = read('src/config.ts');
  const NEW = { 'src/syncSwitch.ts': sw, 'src/syncShadow.ts': sh, 'src/syncShadowRun.ts': rn, 'src/syncShadowWorker.ts': wk, 'src/hooks/useSyncShadow.ts': hk };

  ok('#G1 스위치·차례 모듈은 import 0', importsOf(sw).length === 0 && importsOf(rn).length === 0);
  ok('#G2 계산 모듈의 import = stateMerge.ts뿐 · 작업자의 import = 계산 모듈뿐', importsOf(sh).join() === './stateMerge.ts' && importsOf(wk).join() === './syncShadow.ts');
  ok('#G3 훅은 무거운 계산(합치기)을 화면 쪽으로 끌어오지 않는다', importsOf(hk).every((p) => !/stateMerge|syncEngine|syncShadow(\.ts)?$/.test(p)) && importsOf(hk).includes('../syncShadowRun') && importsOf(hk).includes('../syncSwitch'));
  ok('#G4 작업자는 훅 한 곳에서만 만든다', (hk.match(/new Worker\(/g) || []).length === 1 && /new Worker\(new URL\('\.\.\/syncShadowWorker\.ts', import\.meta\.url\), \{ type: 'module' \}\)/.test(hk) && !/new Worker\(/.test(app));
  ok('#G5 새 파일 어디에도 지우는 동작·브라우저 저장소·벨 알림이 없다', Object.values(NEW).every((s) => { const c = strip(s); return !/DELETE|files\.delete|deleteDriveFile|trashed\s*:\s*true|localStorage|sessionStorage|indexedDB|notify\(/.test(c); }));
  ok('#G6 계산·차례·스위치 모듈은 Drive·화면을 스스로 부르지 않는다', [sw, sh, rn, wk].every((s) => { const c = strip(s); return !/\bfetch\(|googleapis|document\.|window\.|navigator\.|setInterval|setTimeout/.test(c); }));

  const hkc = strip(hk);
  ok('#G7 그림자 길이 쓰는 파일은 기록 파일 하나뿐', (hkc.match(/saveDriveFileSig\(/g) || []).length === 1 && /saveDriveFileSig\(token, folderId, DRIVE_FILES\.SYNC_SHADOW,/.test(hkc) && !/\bsaveDriveFile\(|saveVersionedBackup|saveVersionFile|updateDriveFileIfExists|saveAllToDrive/.test(hkc));
  ok('#G8 STATE는 확인·읽기만(쓰기 함수에 넘기지 않는다) · VERSION·SESSION은 건드리지 않는다', (hkc.match(/DRIVE_FILES\.STATE/g) || []).length === 1 && /driveFileStat\(token, folderId, DRIVE_FILES\.STATE, stateId\)/.test(hkc) && !/DRIVE_FILES\.(VERSION|SESSION|STOCK|MARKET|PIN|MANUAL_LATEST)/.test(hkc));
  ok('#G9 화면 상태를 바꾸지 않는다(set… 호출·applyStateData 없음 · 저장 묶음은 읽기만)', !/\bset(?!Timeout\(|Interval\()[A-Z]\w*\(|applyStateData|applyBackupData|saveStateRef\.current\s*=|driveTokenRef\.current\s*=|driveFolderIdRef\.current\s*=/.test(hkc));
  ok('#G10 폴더를 새로 만들지 않는다(이미 정해진 폴더만)', !/ensureDriveFolder|getOrCreateIndexFolder/.test(hkc));
  ok('#G11 시작·끝·차례가 모두 감싸여 있다(오류가 화면으로 번지지 않게)', /try \{\s*const path = syncPathFor\(/.test(hk) && /\} catch \{\s*console\.warn\('\[sync-shadow\]/.test(hk) && /runner\.tick\(\)\.catch\(\(\) => \{\}\)/.test(hk) && /return \(\) => \{ try \{ if \(stop\) stop\(\); \} catch/.test(hk));
  ok('#G12 그림자가 아닌 길이면 아무것도 시작하지 않는다', /if \(path === 'shadow' && typeof Worker !== 'undefined'\) \{\s*stop = startShadow\(/.test(hk) && (hk.match(/startShadow\(/g) || []).length === 2);

  ok('#G13 App은 훅을 한 번만 부른다 — import 한 줄 + 호출 한 곳', (app.match(/useSyncShadow/g) || []).length === 4 && /^import \{ useSyncShadow \} from '\.\/hooks\/useSyncShadow';$/m.test(app) && (app.match(/\buseSyncShadow\(\{/g) || []).length === 1);
  ok('#G14 관문 = 관리자 본인 · 주소로 보는 관리자 화면 아님 · 이 계정 STATE를 정상으로 읽은 뒤', /useSyncShadow\(\{\s*ready: isRealAdmin && !ADMIN_VIEW_EMAIL && !!authUser && divLinksBootFor === authUser\.email\.toLowerCase\(\),/.test(app));
  ok('#G15 App은 스위치·계산·엔진 모듈을 직접 쓰지 않는다', !/syncSwitch|syncShadowRun|syncShadowWorker|syncEngine|stateMerge|SYNC_MODE/.test(app));
  const udc = strip(uds);
  const cnt = (re) => (udc.match(re) || []).length;
  ok('#G16 저장·받기 훅(useDriveSync) — 새 길은 스위치·연결 모듈로만(엔진·합치기·그림자 모듈을 직접 쓰지 않는다)', !/syncShadow|syncEngine|stateMerge/.test(uds) && importsOf(uds).includes('../syncSwitch') && importsOf(uds).includes('../syncLink')
    && /const syncWanted = \(\) => !syncOffRef\.current && syncPathFor\(\{\s*mode: SYNC_MODE, email: authUser\?\.email, adminEmail: ADMIN_EMAIL, impersonating: !!adminViewingAsRef\.current, adminView: SYNC_ADMIN_VIEW, search: window\.location\.search,\s*\}\) === 'engine';/.test(udc));
  ok('#G16b 연결을 만드는 곳 = 부팅 읽기 두 자리뿐(둘 다 새 길일 때만) · 연결이 없으면 새 길 함수는 모두 「옛 방식」을 돌려준다', cnt(/createSyncLink\(/g) === 1 && cnt(/\bstartSyncLink\(/g) === 2 && /const startSyncLink = \(folderId: string, text: string \| null, sig: any\) => \{/.test(udc) && cnt(/if \(viaLink\) \{[^\n]*startSyncLink\(folderId, /g) + cnt(/if \(viaLink\) \{\n(?:[^\n]*\n){1,6}?\s*startSyncLink\(folderId, bootText, bootSig\);/g) === 2
    && /if \(!cur \|\| syncOffRef\.current \|\| cur\.adminAs !== \(adminViewingAsRef\.current \|\| ''\) \|\| cur\.folderId !== folderId \|\| !cur\.link\.alive\(\)\) return null;/.test(udc)
    && /syncLinkRef\.current = \{ link, folderId, email: authUser\?\.email \|\| '', adminAs \};/.test(udc)
    && /const syncSaveState = async [^\n]*\n\s*const link = syncLinkFor\(folderId\);\n\s*if \(!link\) return null;/.test(udc)
    && /const syncRestoreState = async [^\n]*\n\s*const link = syncLinkFor\(folderId\);\n\s*if \(!link\) return false;/.test(udc)
    && /const syncCloseSave = async [^\n]*\n\s*const link = syncLinkOn\(\);\n\s*if \(!link\) return null;/.test(udc));
  ok('#G16c 옛 길 그대로 ① 부팅 읽기·접속 기록 — 새 길이 아니면 종전 loadDriveFile · 접속 기록 올리기', /const viaLink = syncWanted\(\);/.test(udc) && /const stateLoad = !viaLink \? loadDriveFile\(token, folderId, DRIVE_FILES\.STATE\) : \(async \(\) => \{/.test(udc)
    && /if \(updateAccessLog && !viaLink\) \{/.test(udc) && /saveDriveFile\(token, folderId, DRIVE_FILES\.STATE, _stripStateForSave\(stateToApply\)\)\.catch\(\(\) => \{\}\);/.test(udc));
  ok('#G16d 옛 길 그대로 ② 저장 — 새 길이 아니면(null) 종전 STATE·VERSION 쓰기 줄 그대로', /const viaLink = \(portfolioChanged \|\| chartPrefsChanged\) \? await syncSaveState\(folderId, state, versioned\) : null;\n\s*if \(\(portfolioChanged \|\| chartPrefsChanged\) && viaLink === null\) \{\n\s*await saveDriveFile\(token, folderId, DRIVE_FILES\.STATE, stateCore\);\n\s*if \(portfolioChanged\) \{\n\s*await saveVersionFile\(token, folderId, state\.portfolioUpdatedAt \|\| 0\);\n\s*lastDriveSavedPortfolioUpdatedAtRef\.current = state\.portfolioUpdatedAt \|\| 0;\n\s*\}\n\s*lastDriveSavedChartPrefsAtRef\.current = state\.chartPrefsUpdatedAt \|\| 0;\n\s*\}/.test(udc)
    && /const backupCore = viaLink === null \? stateCore : /.test(udc) && /if \(!syncQuiet && !saveFailNotifiedRef\.current\) \{/.test(udc));
  ok('#G16e 옛 길 그대로 ③ 받기 — 새 길이 아니면 종전 SESSION 확인·VERSION 받기(새 길 갈림은 한 줄)', cnt(/if \(syncLinkOn\(\)\) \{ lastDriveCheckAtRef\.current = Date\.now\(\); syncPoll\(\); return; \}/g) === 1 && /loadDriveFile\(sessionToken, sessionFolderId, DRIVE_FILES\.SESSION\)/.test(udc) && /setTimeout\(\(\) => onForceLogout\(\), 3000\);/.test(udc) && /const driveTs = await loadVersionTimestamp\(driveTokenRef\.current, folderId\);\n\s*if \(driveTs !== null && driveTs > portfolioUpdatedAtRef\.current\) \{/.test(udc) && /await loadFromDrive\(driveTokenRef\.current, false, false, \{ preserveView: true \}\);/.test(udc));
  ok('#G16f 옛 길 그대로 ④ 복원 두 곳 — 새 길이 아니면 종전 STATE·VERSION 쓰기', cnt(/if \(!await syncRestoreState\(folderId, restored\)\) \{\n\s*await saveDriveFile\(driveTokenRef\.current, folderId, DRIVE_FILES\.STATE, restored\);\n\s*await saveVersionFile\(driveTokenRef\.current, folderId, newUpdatedAt\);\n\s*\}/g) === 2);
  ok('#G16g 새 Drive 도우미는 새 길에서만 — 서명 쓰기 1곳(연결) · 확인·글 읽기 2곳씩(부팅·연결) · 훅에 지우는 요청 없음', cnt(/saveDriveFileSig\(/g) === 1 && cnt(/driveFileStat\(/g) === 2 && cnt(/driveFileText\(/g) === 2 && !/method: 'DELETE'|files\.delete|deleteDriveFile|trashed\s*:\s*true/.test(udc));
  ok('#G17 스위치 값 — off·shadow·admin·all 가운데 하나(all = 모든 사용자 · 「한 기기」 로그아웃 없음 — ④)', /^export const SYNC_MODE = '(off|shadow|admin|all)';$/m.test(cfg));
  ok('#G17b 「한 기기」 로그아웃은 스위치에 묶여 있다 — 세션 확인 줄이 oneDeviceRule(SYNC_MODE)로 시작 · 그 줄은 하나 · 로그아웃 줄도 하나', cnt(/if \(oneDeviceRule\(SYNC_MODE\) && sessionToken && sessionFolderId && sessionIdRef\.current\) \{/g) === 1 && cnt(/setTimeout\(\(\) => onForceLogout\(\), 3000\);/g) === 1 && /import \{ syncPathFor, oneDeviceRule \} from '\.\.\/syncSwitch';/.test(udc));
  ok('#G17c 접속 중 표시는 그대로 — 로그인 때 SESSION 쓰기 · 3분마다 lastSeen', /await saveDriveFile\(token, folderId, DRIVE_FILES\.SESSION, \{/.test(udc) && /lastSeen: Date\.now\(\)/.test(udc));
  ok('#G17d 새 길의 접속 기록 — 작은 파일 하나(sync_access.json)에 · 관리자 접속 아님·새 길일 때만 · STATE를 쓰지 않는다 · 읽지 못하면 올리지 않는다', (() => {
    const a = udc.indexOf('const syncNoteAccess = async');
    if (a < 0) return false;
    const body = udc.slice(a, udc.indexOf('\n  };', a));
    return /loadDriveFile\(token, folderId, DRIVE_FILES\.SYNC_ACCESS\)/.test(body) && /saveDriveFile\(token, folderId, DRIVE_FILES\.SYNC_ACCESS, \{ v: 1, count: /.test(body) && !/DRIVE_FILES\.STATE|saveVersionedBackup|saveVersionFile/.test(body) && /\} catch \{\}/.test(body)
      && body.indexOf('loadDriveFile(') < body.indexOf('saveDriveFile(')
      && cnt(/syncNoteAccess\(/g) === 1 && /if \(!adminViewingAsRef\.current && syncLinkFor\(folderId\)\) syncNoteAccess\(token, folderId\);/.test(udc)
      && /SYNC_ACCESS:\s+'sync_access\.json',/.test(read('src/driveStorage.ts'));
  })());

  ok('#G17e 관리자 접속 탭의 새 길 — 스위치 한 줄(SYNC_ADMIN_VIEW = true|false) · 훅은 그 값을 스위치 함수에 넘길 뿐 · 관리자 접속 탭의 Drive 길은 관리자 접속 모듈 하나', /^export const SYNC_ADMIN_VIEW = (true|false);$/m.test(cfg) && cnt(/SYNC_ADMIN_VIEW/g) === 2 && /import \{ GOOGLE_CLIENT_ID, ADMIN_EMAIL, SYNC_MODE, SYNC_VIEW_LOCAL, SYNC_ADMIN_VIEW \} from '\.\.\/config';/.test(udc) && cnt(/adminViewDrive\(/g) === 1 && /import \{ adminViewDrive \} from '\.\.\/syncAdminView';/.test(udc)
    && /const adminDrive = adminAs \? adminViewDrive\(\{\n\s*stateName: DRIVE_FILES\.STATE, email: adminAs, userFolder: folderId, at,\n\s*sideFolder: \(\) => getOrCreateAdminFolder\(tok\(\)\),\n\s*patchVersion: \(ts\) => updateDriveFileIfExists\(tok\(\), folderId, DRIVE_FILES\.VERSION, \{ portfolioUpdatedAt: ts \}\),\n\s*\}\) : null;/.test(udc)
    && /drive: adminDrive \|\| \{ \.\.\.at\(folderId\), saveVersion: \(ts\) => saveVersionFile\(tok\(\), folderId, ts\) \},/.test(udc));
  ok('#G17f 관리자 접속 탭은 사용자 폴더에 새 파일을 만들 수 있는 새 길 호출이 없다 — 관리자 폴더 함수·있는 파일만 고쳐 쓰는 함수는 그 자리 한 번씩 · 접속 기록 파일은 관리자 접속이 아닐 때만', cnt(/getOrCreateAdminFolder\(/g) === 1 && cnt(/updateDriveFileIfExists\(/g) === 1 && /if \(!adminViewingAsRef\.current && syncLinkFor\(folderId\)\) syncNoteAccess\(token, folderId\);/.test(udc));
  ok('#G17g 관리자 접속 탭은 기기 보기 저장소를 읽지도 쓰지도 않는다 — 저장소를 내주는 곳이 관리자 접속이면 null · 저장소를 직접 부르는 곳은 그 한 줄뿐', /const syncViewStore = \(\) => \{ if \(adminViewingAsRef\.current\) return null; try \{ return window\.localStorage; \} catch \{ return null; \} \};/.test(udc) && cnt(/window\.localStorage/g) === 1 && cnt(/readDeviceView\(syncViewStore\(\),/g) === 1 && cnt(/writeDeviceView\(syncViewStore\(\),/g) === 1 && cnt(/readDeviceView\(/g) === 1 && cnt(/writeDeviceView\(/g) === 1);
  ok('#G17h 관리자 접속 길 모듈 — import 0 · 이름 규칙(sync_admin_<누구>_<이름>)', importsOf(read('src/syncAdminView.ts')).length === 0 && adminSafeName('U@Example.org', 'sync_log.json') === 'sync_admin_u@example.org_sync_log.json' && ADMIN_SAFE_PREFIX === 'sync_admin_' && typeof adminViewDrive === 'function');

  const fnOf = (name) => { const i = ds.indexOf(`export async function ${name}(`); if (i < 0) return ''; const j = ds.indexOf('\n}\n', i); return ds.slice(i, j + 3); };
  const save = fnOf('saveDriveFile'), saveSig = fnOf('saveDriveFileSig'), stat = fnOf('driveFileStat'), txt = fnOf('driveFileText');
  ok('#G18 옛 저장 함수(saveDriveFile)는 새 도우미를 부르지 않는다', save.length > 500 && !/saveDriveFileSig|driveFileStat|driveFileText|SIG_FIELDS/.test(save) && /_assertNotRootFolder\(folderId, fileName\);/.test(save));
  ok('#G19 서명을 돌려주는 쓰기도 같은 루트 가드를 맨 먼저 지난다', /\{\n  _assertNotRootFolder\(folderId, fileName\);\n/.test(saveSig) && /uploadType=multipart&fields=\$\{SIG_FIELDS\}/.test(saveSig) && /실패 \$\{res\.status\}/.test(saveSig));
  ok('#G20 확인·읽기 도우미는 GET뿐(쓰기·지우기 없음) · 휴지통 파일은 없는 것', !/method:/.test(stat) && !/method:/.test(txt) && /d\?\.trashed \? null/.test(stat) && /실패 \$\{res\.status\}/.test(stat) && /res\.text\(\)/.test(txt));
  ok('#G21 Drive 모듈의 지우는 요청은 전과 같은 3곳(새 도우미에는 없다 — 늘었다면 이 줄을 보고 고칠 것)', (ds.match(/method: 'DELETE'/g) || []).length === 3 && !/DELETE/.test(saveSig + stat + txt));
  ok('#G22 기록 파일 이름이 파일 표에 있다(백업 이름과 겹치지 않는다)', /SYNC_SHADOW:\s+'sync_shadow\.json'/.test(ds) && !'sync_shadow.json'.startsWith('portfolio_'));
  ok('#G23 작업자는 줄 조각만 내보낸다(묶음·기준을 밖으로 보내지 않는다)', (wk.match(/postMessage\(/g) || []).length === 2 && /postMessage\(\{ id: m\.id, ok: true, part: shadowStep\(mem, m\) \}\)/.test(wk) && /postMessage\(\{ id: m\.id, ok: false, err: safeMsg\(e\) \}\)/.test(wk));
  const shc = strip(sh);
  ok('#G24 계산이 돌려주는 줄에 합친 묶음·충돌 원본을 싣지 않는다', !/\bc\.(names|base|mine|theirs|picked)\b|conflicts: r\.conflicts|fallbacks: r\.fallbacks/.test(shc) && (shc.match(/\bmerged\b/g) || []).length === (shc.match(/(selfCheck|sameData|sameJson|gapWhere)\([^()]*\bmerged\b/g) || []).length && (shc.match(/\bmerged\b/g) || []).length >= 5);
  ok('#G25 package.json에 등록', /"verify:sync-shadow": "node scripts\/verify-sync-shadow\.mjs"/.test(read('package.json')));
}

console.log(`\n총 ${pass + fail}건 — 통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
