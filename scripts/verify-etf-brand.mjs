#!/usr/bin/env node
// 국내 ETF 운용사·상표 표와 이름 맞추기 검증.   실행: npm run verify:etf-brand
//
// 발단(사용자 2026-12-03): 미래에셋 거래내역 분배금 사진의 「KB RISE 미국AI밸류체인데일리고…」가 계좌의 「RISE 미국AI밸류체인데일리고정커버드콜」(490590)과
//   맞지 않아 「이 계좌에 없는 종목」. "운용사마다 브랜드가 있다(KB=RISE · 신한=SOL · 삼성=KODEX) — 국내 모든 운용사 브랜드를 조사해 맞추고,
//   브랜드가 바뀌어도 종목 새로고침하면 맞게 · 분배금에 KB·삼성·신한으로 와도 맞게".
// 구성 ① src/etfBrand.ts(import 0)·src/tradeOcr.ts·src/holdingsPhoto.ts·src/tradePhoto.ts 직접 import — 같음·잘린 이름·옛 상표·운용사 이름만·글자 인식 실수(I·l)·
//        다른 운용사는 아님·배우기(가짜 localStorage, 다시 불러도 남음)  ② 배선(새로고침이 배우기를 부름 · import 규약).
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const ok = (label, cond) => { if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`); } };
const eq = (label, a, b) => ok(`${label} (${JSON.stringify(a)} === ${JSON.stringify(b)})`, JSON.stringify(a) === JSON.stringify(b));
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');

// 가짜 localStorage(이 기기 저장소) — 배운 상표가 다시 불러도 남는지
const store = new Map();
globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };

console.log('\n── 파트① 표·이름 맞추기 (src 직접 import) ──');
let B = null, O = null, H = null, T = null;
try {
  B = await import(pathToFileURL(join(ROOT, 'src/etfBrand.ts')).href);
  O = await import(pathToFileURL(join(ROOT, 'src/tradeOcr.ts')).href);
  H = await import(pathToFileURL(join(ROOT, 'src/holdingsPhoto.ts')).href);
  T = await import(pathToFileURL(join(ROOT, 'src/tradePhoto.ts')).href);
} catch (e) {
  if (e && e.code === 'ERR_UNKNOWN_FILE_EXTENSION') console.log(`  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 파트①을 건너뜁니다 (${e.code}).`);
  else { fail++; console.log(`  ✗ 모듈 로드 실패 — ${e && (e.code || e.message)}`); }
}

if (B && O && H && T) {
  B.resetLearnedBrands();
  const IS = B.ETF_ISSUERS;
  const ids = IS.map(i => i.id);
  ok('#T1 운용사 표 — id 겹침 없음 · 운용사 21곳 이상(2026-11 ETF 발행사 21곳)', new Set(ids).size === ids.length && ids.length >= 21);
  const owner = new Map();
  let dup = '';
  for (const i of IS) for (const b of [...i.brand, ...(i.old || [])]) { const k = b.toUpperCase(); if (owner.has(k) && owner.get(k) !== i.id) dup = k; owner.set(k, i.id); }
  ok('#T2 한 상표 = 한 운용사(지금·옛 상표 전부)', !dup);
  const cur = (id) => IS.find(i => i.id === id)?.brand[0];
  eq('#T3 지금 상표 — 삼성 KODEX · 미래에셋 TIGER · KB RISE · 한국투자 ACE · 신한 SOL · 한화 PLUS · 키움 KIWOOM · NH HANARO · 하나 1Q · 우리 WON',
    ['SAMSUNG', 'MIRAE', 'KB', 'KIM', 'SHINHAN', 'HANWHA', 'KIWOOM', 'NH', 'HANA', 'WOORI'].map(cur), ['KODEX', 'TIGER', 'RISE', 'ACE', 'SOL', 'PLUS', 'KIWOOM', 'HANARO', '1Q', 'WON']);
  eq('#T4 바뀐 상표(옛 → 지금) — KBSTAR→RISE · KINDEX→ACE · ARIRANG→PLUS · KOSEF→KIWOOM · TIMEFOLIO→TIME(2026-01) · ITF→IBK(2026-05) · 마이다스→MIDAS(2026-04)',
    ['KBSTAR', 'KINDEX', 'ARIRANG', 'KOSEF', 'TIMEFOLIO', 'ITF', '마이다스'].map(B.brandIssuer).map(cur), ['RISE', 'ACE', 'PLUS', 'KIWOOM', 'TIME', 'IBK', 'MIDAS']);

  // ── 사용자 사진(미래에셋 거래내역 2026/12/02 「ETF/상장클래스 분배금입」 866,856원) ──
  const cands = [
    { pid: 'p600', code: '441640', name: 'KODEX 미국배당커버드콜액티브' },
    { pid: 'p600', code: '490590', name: 'RISE 미국AI밸류체인데일리고정커버드콜' },
    { pid: 'p600', code: '473330', name: 'SOL 미국30년국채커버드콜(합성)' },
    { pid: 'p600', code: '498400', name: 'KODEX 200타겟위클리커버드콜' },
    { pid: 'p600', code: '493810', name: 'TIGER 미국AI빅테크10타겟데일리커버드콜' },
  ];
  const photoNames = ['KB RISE 미국AI밸류체인데일리고', 'KB RISE 미국Al밸류체인데일리고', 'KB RISE 미국A|밸류체인데일리고', 'KBRISE 미국AI밸류체인데일리고', 'KB RISE 미국AI밸류체인데일리고…', 'kb rise 미국AI밸류체인데일리고', 'KB자산운용 RISE 미국AI밸류체인데일리고'];
  eq('#U1 사진 「KB RISE 미국AI밸류체인데일리고(…)」 → 490590 — 운용사 이름 붙음·붙어 읽힘·소문자·「AI」를 「Al」「A|」로 읽음·끝의 …',
    photoNames.map(n => O.matchDivName(n, cands)?.code ?? null), photoNames.map(() => '490590'));
  const plan = O.planDivPhoto([{ date: '2026-12-02', name: 'KB RISE 미국Al밸류체인데일리고', gross: 866856, tax: 0, net: 866856, conf: 0.9, kind: 'ETF/상장클래스 분배금입' }], cands,
    { year: 2026, exYmOf: () => '2026-11', cur: () => ({ amt: null, tax: null }) });
  eq('#U2 분배금 사진 계획 — 「이 계좌에 없는 종목」이 아니라 넣음(490590 · 2026-11 칸 · 세후 866,856)', plan.map(r => [r.status, r.code, r.exYm, r.net]), [['set', '490590', '2026-11', 866856]]);
  eq('#U3 다른 운용사 이름도 — 「신한 SOL 미국30년국채…」「삼성 KODEX 미국배당커버드콜…」「미래에셋 TIGER 미국AI빅테크10…」「삼성 KODEX 200타겟…」',
    ['신한 SOL 미국30년국채커버드콜', '삼성 KODEX 미국배당커버드콜액', '미래에셋 TIGER 미국AI빅테크10타겟', '삼성 KODEX 200타겟위클리커버드콜'].map(n => O.matchDivName(n, cands)?.code ?? null),
    ['473330', '441640', '493810', '498400']);
  eq('#U4 운용사 이름만(상표 없이) — 「KB 미국AI밸류…」「신한 미국30년국채…」「삼성 미국배당커버드콜…」',
    ['KB 미국AI밸류체인데일리고정커버드콜', '신한 미국30년국채커버드콜(합성)', '삼성 미국배당커버드콜액티브'].map(n => O.matchDivName(n, cands)?.code ?? null), ['490590', '473330', '441640']);

  // ── 옛 상표 · 운용사 이름 · 붙어 읽힘 ──
  const same = [
    ['KBSTAR 200', 'RISE 200'], ['KB KBSTAR 미국나스닥100', 'RISE 미국나스닥100'], ['한화 ARIRANG 고배당주', 'PLUS 고배당주'], ['KINDEX 미국S&P500', 'ACE 미국S&P500'],
    ['KOSEF 국고채10년', 'KIWOOM 국고채10년'], ['TIMEFOLIO 코스피액티브', 'TIME 코스피액티브'], ['ITF K-AI반도체코어테크', 'IBK K-AI반도체코어테크'],
    ['IBK IBK K-AI반도체코어테크', 'IBK K-AI반도체코어테크'], ['마이다스 코리아밸류업액티브', 'MIDAS 코리아밸류업액티브'], ['NH-Amundi HANARO 200', 'HANARO 200'], ['NH아문디 HANARO 200', 'HANARO 200'],
    ['하나 1Q 미국S&P500', '1Q 미국S&P500'], ['우리 WON 반도체밸류체인', 'WON 반도체밸류체인'], ['WOORI 반도체밸류체인', 'WON 반도체밸류체인'], ['키움 HEROES 코리아', 'KIWOOM 코리아'],
    ['교보악사 파워 200', 'POWER 200'], ['DB 마이티 200', '마이티 200'], ['삼성 KoAct 배당성장액티브', 'KoAct 배당성장액티브'], ['미래에셋TIGER 미국S&P500', 'TIGER 미국S&P500'], ['KODEX200', 'KODEX 200'],
  ];
  const bad = same.filter(([a, b]) => !B.nameEq(a, b));
  ok(`#U5 같은 종목 ${same.length}쌍(옛 상표·운용사 이름·붙어 읽힘) — 모두 같음${bad.length ? ' — 틀림: ' + JSON.stringify(bad) : ''}`, bad.length === 0);
  const diff = [
    ['KODEX 미국S&P500', 'TIGER 미국S&P500'], ['RISE 200', 'KODEX 200'], ['삼성 KODEX 200', 'TIGER 200'], ['KB 200', 'KODEX 200'], ['ACE 미국S&P500', 'SOL 미국S&P500'],
    ['삼성전자', '삼성전자우'], ['KB금융', 'RISE 금융'], ['KODEX 200', 'KODEX 200TR'],
  ];
  const wrong = diff.filter(([a, b]) => B.nameEq(a, b) || B.nameEq(a, b, true));
  ok(`#U6 다른 종목 ${diff.length}쌍(같은 이름 다른 운용사·보통주/우선주·KB금융) — 같다고 하지 않음${wrong.length ? ' — 틀림: ' + JSON.stringify(wrong) : ''}`, wrong.length === 0);
  eq('#U7 거의 같음 — 다른 운용사 상표면 0 · 같은 운용사 글자 1자 틀림은 0.85 이상',
    [B.nameNear('KODEX 미국AI밸류체인데일리고정커버드콜', 'RISE 미국AI밸류체인데일리고정커버드콜'), B.nameNear('KB RISE 미국AI벨류체인데일리고', 'RISE 미국AI밸류체인데일리고정커버드콜') >= 0.85],
    [0, true]);
  const G = 'KODEX 미국성장커버드콜액티브', D = 'KODEX 미국배당커버드콜액티브';
  eq('#U7b 앞뒤는 같고 가운데 낱말이 다른 종목(사용자 신고 2026-12-25) — 「미국성장커버드콜액」은 「미국배당커버드콜액티브」가 아님 · 1호≠2호 · 저절로 맞추지 않음',
    [B.nameOther('삼성 KODEX 미국성장커버드콜액', D), B.nameNear('삼성 KODEX 미국성장커버드콜액', D) <= 0.8, B.nameLike('삼성 KODEX 미국성장커버드콜액', D) < 0.5,
      O.matchDivName('삼성 KODEX 미국성장커버드콜액', [{ code: '441640', name: D }]), O.matchDivName('삼성 KODEX 미국성장커버드콜액', [{ code: '441640', name: D }, { code: '0144L0', name: G }])?.code ?? null],
    [true, true, true, null, '0144L0']);
  eq('#U7c 글자 인식 실수는 다른 종목이 아님 — 잘린 끝 글자(…커버드콜S) · 벨/밸 · Al/AI', [B.nameOther('삼성 KODEX 미국배당커버드콜S', D), B.nameOther('KB RISE 미국AI벨류체인데일리고', 'RISE 미국AI밸류체인데일리고정커버드콜'),
    O.matchDivName('삼성 KODEX 미국배당커버드콜S', [{ code: '441640', name: D }])?.code ?? null], [false, false, '441640']);
  eq('#U8 보통 주식 이름은 그대로 — 「삼성전자」「KB금융」「신한지주」「파워로직스」「SOLUM」은 상표·운용사로 풀지 않음',
    ['삼성전자', 'KB금융', '신한지주', '파워로직스', 'SOLUM'].map(n => B.parseEtfName(n).id), [null, null, null, null, null]);
  eq('#U9 운용사 떼기(stripIssuer) — KBSTAR는 그대로 · 붙은 상표 앞 · 자산운용 꼬리',
    ['KB RISE 미국AI', 'KB자산운용 RISE 200', 'KBSTAR 200', 'KB KBSTAR 200', '삼성 KODEX 200', '신한 SOL 미국배당다우존스'].map(O.stripIssuer),
    ['RISE 미국AI', 'RISE 200', 'KBSTAR 200', 'KBSTAR 200', 'KODEX 200', 'SOL 미국배당다우존스']);
  const plain = B.nameForms('KODEX 200');
  ok('#U10 비교 모양 — 그냥 이름 + #운용사# 열쇠', plain.includes('KODEX200') && plain.includes('#SAMSUNG#200'));

  // ── 보유 맞추기·매매 사진도 같은 표 ──
  const items = [{ id: 'a', type: 'stock', code: '490590', name: 'RISE 미국AI밸류체인데일리고정커버드콜', quantity: 10 }, { id: 'b', type: 'stock', code: '069500', name: 'KODEX 200', quantity: 5 }, { id: 'c', type: 'stock', code: '102110', name: 'TIGER 200', quantity: 5 }];
  eq('#U11 사진으로 보유 맞추기 — 「KB RISE …(잘림·Al)」→ a · 「삼성 KODEX 200」→ b · 「KBSTAR 미국AI…」→ a',
    ['KB RISE 미국Al밸류체인데일리고', '삼성 KODEX 200', 'KBSTAR 미국AI밸류체인데일리고정커버드콜'].map(n => H.matchHolding({ code: '', name: n, qty: 1, invest: 1, avg: 1, cut: false, unread: '', line: '' }, items, new Set())?.id ?? null),
    ['a', 'b', 'a']);
  eq('#U12 주문내역 사진 — 「KB RISE 미국AI밸류…」→ 0번 · 「미래에셋 TIGER 200」→ 2번', [T.matchTradeIndex({ code: '', name: 'KB RISE 미국AI밸류체인' }, items), T.matchTradeIndex({ code: '', name: '미래에셋 TIGER 200' }, items)], [0, 2]);
  eq('#U13 새 종목 코드 찾기 — 검색어에서 운용사 이름을 떼고 · 공식 이름과 운용사 이름 넘어 맞음', [H.nameFits('KB RISE 미국AI밸류체인데일리고', 'RISE 미국AI밸류체인데일리고정커버드콜'), H.nameFits('KB RISE 200', 'KODEX 200')], [true, false]);
  let asked = '';
  const found = await H.findCodeByName('KB RISE 미국AI밸류체인데일리고정커버드콜', {
    search: async (q) => { asked = q; return { reached: true, cands: [{ code: '490590', name: 'RISE 미국AI밸류체인데일리고정커버드콜' }] }; },
    info: async () => ({ name: 'RISE 미국AI밸류체인데일리고정커버드콜', price: 9500, changeRate: 0.1 }),
  });
  eq('#U14 findCodeByName — 네이버 검색어 = 「RISE 미국AI…」(KB 뗌) → 490590', [asked, found.found?.code], ['RISE 미국AI밸류체인데일리고정커버드콜', '490590']);
  let asked2 = '';
  await H.findCodeByName('삼성 SDI', { search: async (q) => { asked2 = q; return { reached: true, cands: [] }; }, info: async () => null });
  eq('#U15 상표 없는 보통 주식은 검색어 그대로(「삼성 SDI」를 「SDI」로 줄이지 않음)', asked2, '삼성 SDI');

  // ── 상표가 바뀌면: 종목 새로고침(옛 이름 → 공식 이름)에서 배운다 ──
  B.resetLearnedBrands();
  const before = B.nameEq('KB NEWB 미국AI밸류체인데일리고정커버드콜', 'NEWB 미국AI밸류체인데일리고정커버드콜');
  eq('#L1 배우기 — RISE→NEWB(상표만 바뀜) true · 둘 다 아는 다른 운용사(KODEX→TIGER) false · 뒤 이름도 바뀜 false · 같은 이름 false',
    [B.learnEtfRename('RISE 미국AI밸류체인데일리고정커버드콜', 'NEWB 미국AI밸류체인데일리고정커버드콜'), B.learnEtfRename('KODEX 200', 'TIGER 200'), B.learnEtfRename('SOL 미국배당', 'NEWS 미국배당다우존스'), B.learnEtfRename('KODEX 200', 'KODEX 200')],
    [true, false, false, false]);
  eq('#L2 배운 뒤 — NEWB = KB 운용사 · 「KB NEWB X」=「NEWB X」=「RISE X」=「KBSTAR X」 · 「KODEX X」와는 다름',
    [B.brandIssuer('NEWB'), B.nameEq('KB NEWB 미국AI밸류체인데일리고정커버드콜', 'RISE 미국AI밸류체인데일리고정커버드콜'), B.nameEq('NEWB 미국AI밸류체인데일리고정커버드콜', 'KBSTAR 미국AI밸류체인데일리고정커버드콜'), B.nameEq('NEWB 200', 'KODEX 200')],
    ['KB', true, true, false]);
  ok('#L3 운용사 이름 + 모르는 새 상표도 — 배우기 전에도 「KB NEWB X」↔「NEWB X」(운용사 이름만 뗀 모양)', before === true);
  eq('#L4 둘 다 모르는 상표(FOO→BAR) — 같은 묶음으로 배움', [B.learnEtfRename('FOO 반도체', 'BAR 반도체'), B.nameEq('FOO 반도체', 'BAR 반도체'), B.nameEq('BAR 반도체', 'KODEX 반도체')], [true, true, false]);
  const saved = JSON.parse(store.get('etfBrandLearned_v1') || '[]');
  ok('#L5 이 기기 저장소 etfBrandLearned_v1 — 상표 글자와 운용사 표시만(종목 이름·수량 없음)', saved.length === 3 && saved.every(x => Object.keys(x).sort().join() === 'b,id' && !/미국|반도체/.test(x.b)));
  const B2 = await import(pathToFileURL(join(ROOT, 'src/etfBrand.ts')).href + '?reload=1');
  eq('#L6 다시 불러도(새로고침·다음 접속) 배운 상표가 남음', [B2.brandIssuer('NEWB'), B2.nameEq('KB NEWB 200', 'RISE 200')], ['KB', true]);
  store.set('etfBrandLearned_v1', '[{"b":"<x>","id":"KB"},{"b":"OK1","id":"KB"},"bad"]');
  const B3 = await import(pathToFileURL(join(ROOT, 'src/etfBrand.ts')).href + '?reload=2');
  eq('#L7 저장소의 이상한 값은 버림', [B3.learnedBrands().map(x => x.b)], [['OK1']]);
  B.resetLearnedBrands();

  // ── 사용자 사진(2026-12-03 미래에셋 거래내역 2026.12.02 분배금 ₩440): 「미래에셋 TIGERMSCIUS 리츠부동」 = 계좌의 「TIGER 미국MSCI리츠(합성 H)」(182480) ──
  const pm = B.parseEtfName('미래에셋 TIGERMSCIUS 리츠부동');
  eq('#M1 운용사 이름 뒤 그 운용사 상표는 영문이 붙어 읽혀도 상표(TIGER + MSCIUS) · 붙은 글(미래에셋TIGERMSCIUS…)도',
    [pm.id, pm.brand, pm.rest, B.parseEtfName('미래에셋TIGERMSCIUS리츠부동').brand], ['MIRAE', 'TIGER', 'MSCIUS 리츠부동', 'TIGER']);
  eq('#M2 그대로인 것 — 「KBSTAR 200」(KB+STAR 아님) · 「신한지주」·「삼성전자」(상표 없음) · 「SOLUM」(SOL 아님)',
    ['KBSTAR 200', '신한지주', '삼성전자', 'SOLUM'].map(n => B.parseEtfName(n).brand), ['KBSTAR', null, null, null]);
  const reit = ['TIGER 미국MSCI리츠(합성 H)', 'KODEX 일본부동산리츠(H)', 'RISE 글로벌리얼티인컴', 'KODEX 한국부동산리츠인프라', 'TIGER 리츠부동산인프라', 'TIGER 미국S&P500', 'TIGER 미국배당다우존스'];
  const top = (ph) => reit.map(c => [c, B.nameLike(ph, c)]).sort((a, b) => b[1] - a[1]);
  const t1 = top('미래에셋 TIGERMSCIUS 리츠부동');
  ok(`#M3 글자가 대부분 같음 — 「미래에셋 TIGERMSCIUS 리츠부동」→「TIGER 미국MSCI리츠(합성 H)」 ${t1[0][1].toFixed(2)} ≥ 0.75 · 둘째 ${t1[1][1].toFixed(2)} < 0.4 (US=미국 · 리츠부동(산) 꼬리 · 차례 무관)`,
    t1[0][0] === 'TIGER 미국MSCI리츠(합성 H)' && t1[0][1] >= 0.75 && t1[1][1] < 0.4);
  eq('#M4 같은 결과 — 「미래에셋 TIGER MSCI US 리츠부동산」·「TIGERMSCIUS 리츠부동」(운용사 줄 없음)·「미래에셋 TIGER미국배당다우존스증권상장」(펀드 이름 꼬리)',
    ['미래에셋 TIGER MSCI US 리츠부동산', 'TIGERMSCIUS 리츠부동', '미래에셋 TIGER미국배당다우존스증권상장'].map(n => top(n)[0][0]), ['TIGER 미국MSCI리츠(합성 H)', 'TIGER 미국MSCI리츠(합성 H)', 'TIGER 미국배당다우존스']);
  eq('#M5 다른 운용사 상표끼리는 0 — 「삼성 KODEX 미국MSCI리츠」↔「TIGER 미국MSCI리츠(합성 H)」 · 「KB RISE 일본부동산리츠」↔「KODEX 일본부동산리츠(H)」',
    [B.nameLike('삼성 KODEX 미국MSCI리츠', 'TIGER 미국MSCI리츠(합성 H)'), B.nameLike('KB RISE 일본부동산리츠', 'KODEX 일본부동산리츠(H)')], [0, 0]);
  B.resetPhotoNames();
  eq('#M6 사용자가 고른 사진 이름 → 코드(다음부터 바로) · 띄어쓰기·끝의 … 무관 · 이상한 코드·짧은 이름은 배우지 않음',
    [B.learnPhotoName('미래에셋 TIGER 미국리츠', '182480'), B.learnedPhotoCode('미래에셋TIGER미국리츠…'), B.learnPhotoName('미래에셋 X', '1824'), B.learnPhotoName('AB', '182480'), B.learnedPhotoCode('없는 이름이에요')],
    [true, '182480', false, false, null]);
  const pn = JSON.parse(store.get('etfPhotoName_v1') || '[]');
  ok('#M7 이 기기 저장소 etfPhotoName_v1 — 사진 이름 글자와 공개 종목 코드만(수량·금액 없음)', pn.length === 1 && Object.keys(pn[0]).sort().join() === 'c,n' && pn[0].c === '182480');
  const B4 = await import(pathToFileURL(join(ROOT, 'src/etfBrand.ts')).href + '?reload=3');
  eq('#M8 다시 불러도 남음', B4.learnedPhotoCode('미래에셋 TIGER 미국리츠'), '182480');
  B.resetPhotoNames();
}

console.log('\n── 파트② 배선 ──');
const eb = read('src/etfBrand.ts'), sd = read('src/hooks/useStockData.ts'), to = read('src/tradeOcr.ts'), hp = read('src/holdingsPhoto.ts'), tp = read('src/tradePhoto.ts');
const importsOf = (s) => [...stripComments(s).matchAll(/^\s*import\s[^;]*?from\s*'([^']+)'/gm)].map(m => m[1]);
eq('#W1 etfBrand.ts는 import 0', importsOf(eb), []);
eq('#W2 holdingsPhoto.ts의 import는 etfBrand.ts 하나(다시 내보냄)', [...new Set(importsOf(hp))], ['./etfBrand.ts']);
ok('#W3 tradeOcr.ts가 etfBrand로 맞춤(옛 ISSUER·ETF_BRAND 정규식 없음)', /import \{ nameEq, nameStarts, nameNear, stripEtfIssuer, nameLike, learnedPhotoCode \} from '\.\/etfBrand\.ts';/.test(to) && !/const ETF_BRAND = /.test(to) && !/const ISSUER = /.test(to));
ok('#W4 tradePhoto.matchTradeIndex가 nameEq·nameStarts·nameLike(글자가 대부분 같음 0.75 — 2026-12-14)', /import \{ normName, nameEq, nameStarts, nameLike \} from '\.\/holdingsPhoto\.ts';/.test(tp) && /nameEq\(it\.name, g\.name\)/.test(tp) && /nameLike\(g\.name, it\.name\)/.test(tp));
const sdc = stripComments(sd);
ok('#W5 종목 새로고침 — learnEtfRename import · 국내 이름 바뀜마다 noteRename(일괄 2곳 · 한 종목 2곳)',
  /import \{ learnEtfRename \} from '\.\.\/etfBrand';/.test(sd) && (sdc.match(/noteRename\(item\.name, d\.name\)/g) || []).length === 2 && (sdc.match(/noteRename\(p\.name, d\.name\)/g) || []).length === 2
  && /if \(p\.accountType !== 'overseas'\) noteRename\(item\.name, d\.name\);\s*return \{ \.\.\.item, name: d\.name/.test(sdc));
ok('#W6 배운 상표 저장 = localStorage etfBrandLearned_v1 한 칸(CLAUDE.md 공통 자료 예외에 적힘)', /const LS_KEY = 'etfBrandLearned_v1';/.test(eb) && read('CLAUDE.md').includes('etfBrandLearned_v1'));
ok('#W6b 고른 사진 이름 저장 = localStorage etfPhotoName_v1 한 칸(CLAUDE.md 공통 자료 예외에 적힘)', /const PN_KEY = 'etfPhotoName_v1';/.test(eb) && read('CLAUDE.md').includes('etfPhotoName_v1'));
const pkg = JSON.parse(read('package.json'));
ok('#W7 package.json에 verify:etf-brand 등록', pkg.scripts['verify:etf-brand'] === 'node scripts/verify-etf-brand.mjs');

console.log(`\n  총 ${pass + fail}건 — 통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
