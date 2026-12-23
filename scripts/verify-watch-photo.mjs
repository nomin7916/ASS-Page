#!/usr/bin/env node
// verify:watch-photo — 관심종목 사진으로 넣기 · 종목 이동·복사(사용자 요청 2026-12-23)
//
// 막는 것: 사진 속 종목·목록 이름을 잘못 읽는 것 · 같은 이름 그룹이 있는데 새 그룹을 또 만드는 것 · 이동하다 종목이 사라지는 것 ·
//          되돌리기가 원래대로 돌리지 못하는 것 · 사진을 서버로 보내거나 새 서버 경로가 생기는 것(Vercel 무료 한도 — 사용자 지침).
//   파트① src/watchPhoto.ts 직접 import — FX = 미래에셋 M-STOCK 「관심종목」 실제 화면을 앱과 같은 PP-OCRv5로 읽은 결과.
//   파트② src/watchlistGroups.ts 직접 import — planWatchAdd → applyWatchPlans → undoWatchPlans.
//   파트③ 소스 가드 — 카메라 자리와 뜻 · 쓰기 단일 통로 · fetch 없음.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const load = (rel) => import(pathToFileURL(join(ROOT, rel)).href);
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name}`); } };
const eq = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name}\n      got:  ${g}\n      want: ${w}`); }
};

const FX = [["5G 71",0.8,0.703,0.023,0.919,0.05], ["12:54",1.0,0.096,0.023,0.272,0.05], ["현재가=",0.98,0.709,0.086,0.87,0.112], ["통합=전체=",0.99,0.453,0.087,0.715,0.111], ["<관심종목",1.0,0.042,0.084,0.315,0.116], ["후",0.46,0.869,0.084,0.944,0.117],
  ["화학",1.0,0.312,0.148,0.413,0.174], ["연료전지",1.0,0.004,0.148,0.169,0.174], ["금융",1.0,0.193,0.149,0.291,0.174], ["정유 에너지",1.0,0.586,0.148,0.803,0.175], ["NEXT",1.0,0.437,0.149,0.563,0.174], ["<",0.95,0.892,0.15,0.933,0.175],
  ["현재가!",0.83,0.405,0.201,0.553,0.227], ["대비",1.0,0.612,0.2,0.727,0.228], ["등락률봉",0.99,0.759,0.202,0.945,0.226], ["종목명",1.0,0.045,0.202,0.157,0.227], ["A",0.62,0.142,0.204,0.179,0.225], ["25개",1.0,0.194,0.202,0.285,0.228],
  ["-1.79%",0.98,0.757,0.257,0.901,0.284], ["TIGER 코스닥액티브",1.0,0.046,0.26,0.331,0.282], ["6,325",0.97,0.424,0.257,0.587,0.284], ["115",1.0,0.629,0.258,0.723,0.284], ["33.85%",1.0,0.765,0.29,0.9,0.315], ["23,140",1.0,0.608,0.291,0.73,0.315],
  ["ETF 0204S0",0.98,0.046,0.292,0.232,0.314], ["-1.41%",1.0,0.759,0.344,0.9,0.371], ["5,925",0.76,0.425,0.344,0.589,0.372], ["TIME 코스닥액티브",0.97,0.046,0.347,0.314,0.369], ["85",1.0,0.651,0.346,0.719,0.371], ["65.01%",1.0,0.768,0.378,0.901,0.401],
  ["261,176",1.0,0.589,0.378,0.729,0.403], ["ETF 0162Y0",0.99,0.046,0.379,0.229,0.402], ["TIGER코스닥150바",1.0,0.044,0.424,0.328,0.445], ["9,470",0.87,0.426,0.431,0.589,0.458], ["-0.99%",0.9,0.758,0.431,0.899,0.458], ["95",1.0,0.651,0.432,0.721,0.458],
  ["이오테크",1.0,0.044,0.442,0.182,0.466], ["T",0.5,0.901,0.466,0.929,0.48], ["72.68%",1.0,0.766,0.465,0.905,0.489], ["41,200",0.96,0.608,0.465,0.729,0.489], ["ETF 261070",1.0,0.045,0.466,0.234,0.488], ["RISE 코스닥커버드콜",1.0,0.046,0.511,0.339,0.532],
  ["7,585",0.98,0.424,0.518,0.589,0.545], ["-1.17%",1.0,0.754,0.518,0.901,0.546], ["90",0.99,0.649,0.519,0.723,0.546], ["액티브",1.0,0.041,0.528,0.156,0.554], ["81.11%",0.99,0.765,0.551,0.899,0.576], ["335,862",1.0,0.59,0.552,0.728,0.576],
  ["ETF 0223A0",0.99,0.045,0.553,0.232,0.575], ["7,870",1.0,0.424,0.605,0.588,0.632], ["KoAct 코스닥액티브",1.0,0.047,0.608,0.328,0.63], ["135",1.0,0.629,0.605,0.722,0.633], ["-1.69%",0.99,0.755,0.606,0.9,0.632], ["717,118",1.0,0.59,0.638,0.728,0.662],
  ["49.87%",0.93,0.764,0.638,0.899,0.662], ["ETF 0163Y0",0.99,0.046,0.639,0.231,0.662], ["KODEX코스닥150커",1.0,0.045,0.683,0.34,0.706], ["9,910",0.9,0.426,0.692,0.588,0.718], ["145",1.0,0.629,0.692,0.72,0.719], ["-1.44%",1.0,0.755,0.693,0.9,0.719],
  ["버드콜액티브",1.0,0.046,0.703,0.24,0.726], ["72.72%",1.0,0.767,0.725,0.899,0.75], ["3,332,550",1.0,0.569,0.726,0.727,0.749], ["ETF 0284X0",0.99,0.046,0.727,0.232,0.749], ["-0.88%",0.94,0.758,0.779,0.898,0.805], ["KODEX코스닥150",1.0,0.046,0.782,0.311,0.803],
  ["11,760",0.99,0.408,0.78,0.587,0.806], ["105",1.0,0.631,0.78,0.72,0.806], ["<",0.51,0.95,0.777,0.992,0.812], ["-",0.43,0.912,0.815,0.927,0.823], ["87.12%",0.99,0.768,0.813,0.897,0.836], ["20,683,502",1.0,0.55,0.813,0.727,0.837],
  ["ETF 229200",0.96,0.047,0.814,0.23,0.835], ["사이버 보안",1.0,0.412,0.852,0.585,0.878], ["|국내주스",1.0,0.693,0.902,0.834,0.92], ["|국내주식",0.99,0.574,0.901,0.712,0.921], ["국낸준식",0.95,0.444,0.901,0.572,0.922], ["=",0.78,0.054,0.9,0.118,0.925],
  ["광식",0.68,0.328,0.898,0.412,0.939], ["홈",0.85,0.21,0.907,0.256,0.931], ["‘잔고—>",0.75,0.743,0.914,0.857,0.935], ["현재가",1.0,0.459,0.916,0.561,0.937], ["주문",0.73,0.606,0.916,0.683,0.936], ["메뉴",1.0,0.048,0.923,0.122,0.949]];
const lines = (rows) => rows.map(([text, conf, x0, y0, x1, y1]) => ({ text, conf, x0, y0, x1, y1 }));
const W = await load('src/watchPhoto.ts');
const G = await load('src/watchlistGroups.ts');

console.log('① 사진 읽기');
{
  const p = W.parseWatchPhoto(lines(FX));
  eq('#P1 목록 이름 줄 다섯', p.tabs.map(t => t.text), ['연료전지', '금융', '화학', 'NEXT', '정유 에너지']);
  eq('#P2 전체 수', p.total, 25);
  eq('#P3 종목코드 일곱(영문 섞인 코드 포함)', p.stocks.map(s => s.code), ['0204S0', '0162Y0', '261070', '0223A0', '0163Y0', '0284X0', '229200']);
  ok('#P4 두 줄 이름을 잇는다', /코스닥150바\s*이오테크$/.test(p.stocks[2].name) && /커버드콜액티브$/.test(p.stocks[5].name.replace(/\s/g, '')));
  eq('#P5 여러 목록이 보이면 이름은 밝기로 가린다(글만으로는 비움)', p.title, '');

  // 코드가 안 보이는 화면 — 이름으로만
  const noCode = W.parseWatchPhoto(lines(FX.filter(r => !/^ETF /.test(r[0]))));
  ok('#P6 코드 없는 화면도 종목 수가 같다', noCode.stocks.length === 7 && noCode.stocks.every(s => !s.code && s.name));
  // 끝 종목의 코드 줄이 잘린 사진
  const cut = W.parseWatchPhoto(lines(FX.filter(r => r[0] !== 'ETF 229200' && r[3] < 0.84)));
  eq('#P7 아래가 잘린 끝 종목은 이름만', cut.stocks.slice(-1)[0], { code: '', name: 'KODEX코스닥150', market: 'kr' });
  eq('#P8 빈 사진', W.parseWatchPhoto([]).stocks, []);
  ok('#P9 메뉴·머리줄은 종목이 아니다', !p.stocks.concat(noCode.stocks).some(s => /홈|메뉴|현재가|종목명|잔고|사이버/.test(s.name)));

  eq('#C1 코드 줄', W.codeOfLine('ETF 0204S0'), { code: '0204S0', market: 'kr', marked: true });
  eq('#C2 O → 0', W.codeOfLine('ETF 26107O')?.code, '261070');
  eq('#C3 미국 종목', W.codeOfLine('NASDAQ AAPL'), { code: 'AAPL', market: 'us', marked: true });
  eq('#C4 이름은 코드가 아니다', [W.codeOfLine('KODEX2'), W.codeOfLine('11,760'), W.codeOfLine('코스피 200')], [null, null, null]);

  const tabs = p.tabs;
  eq('#T1 또렷한 이름 = 보고 있는 목록', W.pickWatchTab(tabs, [70, 70, 70, 235, 70]), 'NEXT');
  eq('#T2 모두 같은 밝기면 화면 가운데', W.pickWatchTab(tabs, [70, 70, 70, 71, 70]), 'NEXT');
  eq('#T3 이름이 하나뿐', W.pickWatchTab(tabs.slice(0, 1), []), '연료전지');
  // 40×10 그림: 왼쪽 글자 흐림(60)·오른쪽 글자 또렷(230), 바탕 20
  const px = new Uint8Array(40 * 10 * 4);
  for (let y = 0; y < 10; y++) for (let x = 0; x < 40; x++) { const v = y > 2 && y < 7 && x % 5 === 1 ? (x < 20 ? 60 : 230) : 20; px.set([v, v, v, 255], (y * 40 + x) * 4); }
  const L = { text: 'A', x0: 0, x1: 0.5, y0: 0, y1: 1 }, R = { text: 'B', x0: 0.5, x1: 1, y0: 0, y1: 1 };
  eq('#T4 밝기 재기', W.pickWatchTab([L, R], [W.tabInk(px, 40, 10, L), W.tabInk(px, 40, 10, R)]), 'B');
}

console.log('② 여러 장 · 이름 확인');
{
  const pg = (title, codes, total = null, tabs = 5) => ({ title, total, tabs: Array(tabs).fill({ text: 'x' }), stocks: codes.map(c => ({ code: c, name: c, market: 'kr' })) });
  const s1 = W.mergeWatchPhotos([pg('NEXT', ['000001', '000002'], 25), pg('NEXT', ['000002', '000003'], 25)]);
  eq('#M1 같은 목록 두 장 = 한 목록 · 겹친 종목 한 번', s1.map(s => [s.title, s.total, s.stocks.map(x => x.code)]), [['NEXT', 25, ['000001', '000002', '000003']]]);
  eq('#M2 다른 목록은 따로', W.mergeWatchPhotos([pg('금융', ['000001']), pg('화학', ['000002'])]).map(s => s.title), ['금융', '화학']);
  eq('#M3 이름 줄이 안 보이는 장은 하나뿐인 목록에(앞에 있어도)', W.mergeWatchPhotos([pg('', ['000009'], null, 0), pg('NEXT', ['000001'])]).map(s => [s.title, s.stocks.length]), [['NEXT', 2]]);
  eq('#M4 비어 있는 그룹에 넣을 때는 어느 목록이든 한 묶음 · 사진 속 이름은 남긴다', W.mergeIntoOne([pg('금융', ['000001']), pg('화학', ['000002']), pg('', ['000003'], null, 0)]).map(s => [s.title, s.titles, s.stocks.length]), [['', ['금융', '화학'], 3]]);

  const ETF = [['0204S0', 'TIGER 코스닥액티브'], ['0162Y0', 'TIME 코스닥액티브'], ['261070', 'TIGER 코스닥150바이오테크'], ['0223A0', 'RISE 코스닥커버드콜액티브'], ['0163Y0', 'KoAct 코스닥액티브'], ['0284X0', 'KODEX 코스닥150커버드콜액티브'], ['229200', 'KODEX 코스닥150']].map(([code, name]) => ({ code, name }));
  let info = 0, search = 0;
  const deps = { etf: async () => ETF, info: async (m, c) => { info++; return c === '005930' ? { name: '삼성전자' } : c === '000660' ? { name: 'SK하이닉스' } : null; }, search: async (n) => { search++; return n === '삼성전자' ? { code: '005930', name: '삼성전자' } : null; } };
  const r = await W.resolveWatchStocks(W.parseWatchPhoto(lines(FX)).stocks, deps);
  eq('#R1 일곱 종목 모두 공식 이름', r.map(s => [s.st, s.code, s.name]), ETF.map(e => ['ok', e.code, e.name]));
  eq('#R2 ETF만 있으면 종목마다 서버를 부르지 않는다', [info, search], [0, 0]);
  const r2 = await W.resolveWatchStocks([{ code: '', name: '삼성전자', market: 'kr' }, { code: '005930', name: '삼성전자', market: 'kr' }, { code: '000660', name: '한미반도체', market: 'kr' }, { code: '', name: '모르는종목', market: 'kr' }], deps);
  eq('#R3 이름만 → 코드 · 겹침 한 번 · 코드와 이름이 다르면 고르게', r2.map(s => [s.st, s.code, s.name]), [['ok', '005930', '삼성전자'], ['pick', '000660', '한미반도체'], ['pick', '', '모르는종목']]);
  const down = await W.resolveWatchStocks([{ code: '229200', name: 'KODEX 코스닥150', market: 'kr' }], { etf: async () => { throw new Error('x'); }, info: async () => { throw new Error('x'); }, search: async () => { throw new Error('x'); } });
  eq('#R4 조회가 닿지 않으면 사진대로', [down[0].st, down[0].code], ['ok', '229200']);
}

console.log('③ 넣기 · 이동 · 복사 · 되돌리기');
{
  let n = 0;
  const base = { maxStocks: 5, maxGroups: 4, newId: () => `n${++n}`, now: 1 };
  const st = (code, x = {}) => ({ id: `s${code}`, code, market: 'kr', name: code, addedAt: 0, ...x });
  const A = { id: 'a', name: 'Next', stocks: [st('1'), st('2', { highlight: '#f00' }), st('3')], createdAt: 0 };
  const B = { id: 'b', name: '금융', stocks: [st('9')], createdAt: 0 };
  const arr = [A, B];
  const codes = (g) => g?.stocks.map(s => s.code);
  const by = (list, id) => list.find(g => g.id === id);

  const p1 = G.planWatchAdd(arr, { ...base, toName: 'NEXT', stocks: [st('3'), st('4')] });
  eq('#A1 사진 속 이름과 같은 그룹이 있으면 거기에(대소문자 무시)', [p1.toId, p1.made, p1.add.length, p1.dup], ['a', false, 1, 1]);
  const a1 = G.applyWatchPlans(arr, [p1]);
  eq('#A2 있던 종목은 그대로 · 없던 종목만 뒤에', [a1.length, codes(by(a1, 'a'))], [2, ['1', '2', '3', '4']]);
  eq('#A3 되돌리기 = 처음과 같음', G.undoWatchPlans(a1, [p1]), arr);
  ok('#A4 원본을 바꾸지 않는다', codes(A).length === 3);

  const p2 = G.planWatchAdd(arr, { ...base, toName: '연료전지', stocks: [st('7')] });
  const a2 = G.applyWatchPlans(arr, [p2]);
  eq('#A5 같은 이름이 없으면 새 그룹', [p2.made, a2.length, a2[2].name, codes(a2[2])], [true, 3, '연료전지', ['7']]);
  eq('#A6 되돌리면 새 그룹도 없어진다', G.undoWatchPlans(a2, [p2]), arr);
  const a2b = a2.map(g => (g.id === p2.toId ? { ...g, stocks: [...g.stocks, st('8')] } : g));
  eq('#A7 그사이 손으로 넣은 종목이 있으면 그룹은 남긴다', codes(G.undoWatchPlans(a2b, [p2])[2]), ['8']);
  eq('#A8 넣을 그룹을 정해 준 사진은 이름과 상관없이 그 그룹', G.planWatchAdd(arr, { ...base, toId: 'b', toName: 'NEXT', stocks: [st('4')] }).toId, 'b');
  eq('#A9 자동 그룹(보유종목·최근조회)은 같은 이름이어도 넣지 않는다', G.findWatchGroupByName([{ id: G.WATCH_HOLD_ID, name: '보유종목', auto: true, stocks: [] }], '보유종목'), null);
  eq('#A10 I·l·1, 0·O 를 헷갈려 읽어도 같은 그룹', [G.findWatchGroupByName([{ id: 'x', name: 'AI 100' }], 'Al 1OO')?.id, G.findWatchGroupByName(arr, '금 융')?.id, G.findWatchGroupByName(arr, '금융주')], ['x', 'b', null]);
  const full = [...arr, { id: 'c', name: 'c', stocks: [] }, { id: 'd', name: 'd', stocks: [] }];
  const pf = G.planWatchAdd(full, { ...base, toName: '새것', stocks: [st('7')] });
  ok('#A11 그룹 상한이면 아무것도 안 바꾼다', pf.full && G.applyWatchPlans(full, [pf]) === full);

  const mv = G.planWatchAdd(arr, { ...base, toId: 'b', fromId: 'a', stocks: [st('1'), st('2', { highlight: '#f00' })] });
  const m1 = G.applyWatchPlans(arr, [mv]);
  eq('#V1 이동 = 원래 그룹에서 빠지고 새 그룹에', [codes(by(m1, 'a')), codes(by(m1, 'b'))], [['3'], ['9', '1', '2']]);
  eq('#V2 칠한 색도 따라간다', by(m1, 'b').stocks[2].highlight, '#f00');
  eq('#V3 이동 되돌리기 = 자리까지 처음과 같음', G.undoWatchPlans(m1, [mv]), arr);
  const cp = G.planWatchAdd(arr, { ...base, toId: 'b', stocks: [st('1'), st('9')] });
  const c1 = G.applyWatchPlans(arr, [cp]);
  eq('#V4 복사 = 양쪽에 · 이미 있는 것은 한 번', [codes(by(c1, 'a')), codes(by(c1, 'b')), cp.dup], [['1', '2', '3'], ['9', '1'], 1]);
  ok('#V5 복사한 줄은 다른 id', by(c1, 'b').stocks[1].id !== 's1');
  const dupMv = G.planWatchAdd([A, { ...B, stocks: [st('1'), st('9')] }], { ...base, toId: 'b', fromId: 'a', stocks: [st('1')] });
  const d1 = G.applyWatchPlans([A, { ...B, stocks: [st('1'), st('9')] }], [dupMv]);
  eq('#V6 받는 그룹에 이미 있으면 하나만 남는다', [codes(by(d1, 'a')), codes(by(d1, 'b'))], [['2', '3'], ['1', '9']]);
  const over = G.planWatchAdd([{ ...A, stocks: ['1', '2', '3', '4', '5', '6'].map(c => st(c)) }, B], { ...base, toId: 'b', fromId: 'a', stocks: ['1', '2', '3', '4', '5', '6'].map(c => st(c)) });
  eq('#V7 종목 상한을 넘는 것은 원래 그룹에 남는다(사라지지 않는다)', [over.back.length, over.over], [4, 2]);
  const same = G.planWatchAdd(arr, { ...base, toId: 'a', fromId: 'a', stocks: [st('1')] });
  ok('#V8 같은 그룹으로 이동 = 그대로(같은 참조)', G.applyWatchPlans(arr, [same]) === arr);
  ok('#V9 넣을 것이 없으면 같은 참조(헛된 저장 없음)', G.applyWatchPlans(arr, [G.planWatchAdd(arr, { ...base, toId: 'a', stocks: [st('1')] })]) === arr);
}

console.log('③-2 카메라 하나 — 넣을 그룹을 스스로 정한다(사용자 확정 2026-12-23)');
{
  const st = (code) => ({ id: `s${code}`, code, market: 'kr', name: code });
  const A = { id: 'a', name: 'Next', stocks: [st('1')] }, B = { id: 'b', name: '금융', stocks: [st('9')] }, E = { id: 'e', name: '새로 만든 그룹', stocks: [] };
  const hold = { id: G.WATCH_HOLD_ID, name: '보유종목', auto: true, stocks: [st('5')] }, recent = { id: G.WATCH_RECENT_ID, name: '최근조회', auto: true, stocks: [] };
  const arr = [recent, A, B, E];
  const to = (o, list = arr) => G.pickWatchPhotoGroup(list, o)?.id ?? null;
  eq('#D1 그룹을 만들고 바로 올리면 그 그룹(사진 속 이름과 달라도)', to({ title: 'NEXT', viewId: 'e' }), 'e');
  eq('#D2 사진 속 이름과 같은 그룹이 있으면 거기(다른 그룹을 보고 있어도)', to({ title: 'NEXT', viewId: 'b' }), 'a');
  eq('#D3 없는 이름이면 새 그룹 — 보고 있는 그룹에 섞지 않는다', to({ title: '연료전지', viewId: 'b' }), null);
  eq('#D4 이름을 못 읽었으면 보고 있는 그룹', to({ title: '', viewId: 'b' }), 'b');
  eq('#D5 자동 그룹(보유종목·최근조회)을 보고 있으면 이름으로만', [to({ title: '', viewId: recent.id }), to({ title: '', viewId: hold.id }, [...arr, hold]), to({ title: '금융', viewId: recent.id })], [null, null, 'b']);
  const puts = G.putWatchPhoto({}, ['연료전지', ''], 'b');
  eq('#D6 이어 찍은 다음 장은 앞 장을 넣은 그룹으로(이름이 달라도 · 그룹 이름을 고쳐도)', [to({ title: '연료 전지', viewId: 'b', puts }), to({ title: '연료전지', viewId: 'a', puts })], ['b', 'b']);
  eq('#D7 그 그룹이 지워졌으면 이름으로 다시', [to({ title: '연료전지', viewId: 'a', puts }, [A]), to({ title: 'NEXT', viewId: 'b', puts: G.putWatchPhoto({}, ['NEXT'], 'x') })], [null, 'a']);
  const p0 = {}; const p1 = G.putWatchPhoto(p0, ['NEXT'], 'a');
  ok('#D8 기억은 새 객체(되돌리기 = 앞의 객체로)', Object.keys(p0).length === 0 && p1 !== p0 && Object.values(p1)[0] === 'a');
}

console.log('④ 소스 가드');
{
  const pop = read('src/components/WatchlistPopup.tsx'), add = read('src/components/WatchPhotoAdd.tsx'), mod = read('src/watchPhoto.ts'), pick = read('src/components/WatchGroupPicker.tsx');
  ok('#G1 화면 부품은 import와 함께 쓴다', /import \{ useWatchPhoto, WatchPhotoButton, WatchBand \} from '\.\/WatchPhotoAdd'/.test(pop) && /import WatchGroupPicker from '\.\/WatchGroupPicker'/.test(pop) && /planWatchAdd, applyWatchPlans, undoWatchPlans,[^}]*\} from '\.\.\/watchlistGroups'/.test(pop));
  ok('#G2 카메라는 이 창에 하나뿐(사용자 확정 2026-12-23) — 머리줄, 늘 보이는 자리', (pop.match(/<WatchPhotoButton/g) || []).length === 1 && !/<Camera\b/.test(pop) && (pop.match(/photo\.pick\(/g) || []).length === 1
    && pop.indexOf('<WatchPhotoButton') > pop.indexOf('{/* 타이틀 바') && pop.indexOf('<WatchPhotoButton') < pop.indexOf('title="별도 창으로 열기"'));
  ok('#G3 넣을 그룹은 pickWatchPhotoGroup 하나로 정한다 · 되돌리면 기억도 되돌린다', /toId: pickWatchPhotoGroup\(arr, \{ title: set\.title, viewId: target\.viewId, puts: photoPuts \}\)\?\.id \|\| null/.test(pop) && /if \(b\.puts\) photoPuts = b\.puts;/.test(pop) && /pickWatchPhotoGroup, putWatchPhoto,[^}]*\} from '\.\.\/watchlistGroups'/.test(pop));
  ok('#G3b 머리줄은 창 끌기 손잡이 — 카메라 누름은 끌기로 안 넘긴다', /data-watch-photo onMouseDown=\{\(e\) => e\.stopPropagation\(\)\} onTouchStart=\{\(e\) => e\.stopPropagation\(\)\}/.test(add));
  ok('#G4 쓰기는 updateGroups 하나로만', /updateGroups\(\(prev\) => applyWatchPlans\(prev, plans\)\)/.test(pop) && /updateGroups\(\(prev\) => undoWatchPlans\(prev, b\.plans\)\)/.test(pop) && !/onUpdateGroups|setWatch/.test(add + pick));
  ok('#G5 사진을 서버로 보내지 않는다(이 화면에 fetch 없음)', !/\bfetch\(|XMLHttpRequest|sendBeacon/.test(add + mod + pick) && /from '\.\.\/screenOcr'/.test(add));
  ok('#G6 저장소에 새로 쓰지 않는다', !/localStorage|sessionStorage/.test(add + mod + pick));
  ok('#G7 결과는 창 안 띠로만(토스트는 이 창에 가린다)', !/notify\(/.test(add + pick));
  ok('#G8 사진 단추는 카메라 하나', /<Camera size=/.test(add) && !/ImagePlus/.test(add + pop) && /aria-label=\{title\}/.test(add));
  ok('#G9 자동 그룹에서는 이동 단추가 없다(복사만)', /\{!isAutoGroup && \(\s*<button type="button" disabled=\{!sel\.size\} onClick=\{\(\) => setPicker\('move'\)\}/.test(pop));
  ok('#G10 고르는 동안 순서 끌기는 쉰다', /activeStocks\.length >= 2 && !sel;/.test(pop));
}

console.log(`\nverify:watch-photo — ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
