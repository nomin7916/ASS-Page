#!/usr/bin/env node
// 주문내역 사진으로 늘어난 지난 보유 기록 바로잡기 검증.   실행: npm run verify:photo-trade-fix
//
// 발단(사용자 신고 2026-12-15): 해외계좌 GPIQ — 사진으로 넣은 매매가 지난 보유 기록·계좌 표 수량에 더해져 평가금이 두 배가 됐다.
//   사용자가 계좌 표를 잔고대로(2,811주) 되돌렸지만 그 전 기록(11/9~12/14)은 부풀린 채 남았다.
//   규칙(src/photoTradeFix.ts 머리 주석) — 사진 매매(src photo)만 · 되돌린 기록(reset) 앞까지만 · 손 매매(hand)·계좌 표·예수금은 그대로.
// 구성 ①  src/photoTradeFix.ts 직접 import — 미리 보기·적용·되돌리기.
// 구성 ②  소스 텍스트 가드 — 휴대폰 「매매내역」 카드(PhotoTradeFixCard) · App 저장 지문(tradeLogKey) · 앱 탭에서만 고침(onPatch).

import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
const ok = (label, cond) => { if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`); } };
const eq = (label, a, b) => ok(`${label} (${JSON.stringify(a)} === ${JSON.stringify(b)})`, JSON.stringify(a) === JSON.stringify(b));
const stripComments = (s) => s
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

console.log('\n── 파트① 미리 보기·적용·되돌리기 (src/photoTradeFix.ts 직접 import) ──');
let F = null;
try {
  F = await import(pathToFileURL(join(ROOT, 'src/photoTradeFix.ts')).href);
} catch (e) {
  if (e && e.code === 'ERR_UNKNOWN_FILE_EXTENSION') console.log(`  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 파트①을 건너뜁니다 (${e.code}).`);
  else { fail++; console.log(`  ✗ 모듈 로드 실패 — ${e && (e.code || e.message)}`); }
}

const K = 'stock|c:GPIQ';
const G = (q, usd) => ({ id: 'g', type: 'stock', code: 'GPIQ', name: '나스닥 100 코어 프리미엄 인컴', quantity: q, investAmountUsd: usd, purchasePrice: usd / q, currentPrice: 49.68 });
const D = { id: 'd', type: 'deposit', depositAmount: 50.2, depositAmountKrw: 3 };
const A = (q, usd) => ({ id: 'a', type: 'stock', code: 'GOOGL', name: 'Alphabet', quantity: q, investAmountUsd: usd, purchasePrice: usd / q, currentPrice: 300 });
const snap = (date, q, usd, trades) => ({ date, kind: 'auto', items: [D, G(q, usd), A(8, 2000)], ...(trades ? { trades } : {}) });
// 실제 2,644주(원가 $134,844) · 11/09 사진 매수 150 @52 · 11/10 사진 매수 100 @51 · 11/19 자산검증(손) 매수 15 @50 · 12/15 사용자가 표를 잔고대로(2,659)
const mkAcct = (over = {}) => ({
  id: 'o1', name: '해외계좌8559', accountType: 'overseas', baselineDate: '2026-10-28',
  holdingSnapshots: [
    snap('2026-11-06', 2644, 134844),
    snap('2026-11-09', 2794, 142644, [{ k: K, side: 'buy', qty: 150, price: 52, src: 'photo', parts: [[100, 52], [50, 52]] }]),
    snap('2026-11-10', 2894, 147744, [{ k: K, side: 'buy', qty: 100, price: 51, src: 'photo' }]),
    snap('2026-11-12', 2894, 147744),
    snap('2026-11-19', 2909, 148494, [{ k: K, side: 'buy', qty: 15, price: 50, src: 'hand' }]),
    snap('2026-12-15', 2659, 135594),
  ],
  portfolio: [D, G(2659, 135594), A(8, 2000)],
  ...over,
});
const qAt = (p, date) => p.holdingSnapshots.find(s => s.date === date).items.find(i => i.code === 'GPIQ').quantity;
const usdAt = (p, date) => p.holdingSnapshots.find(s => s.date === date).items.find(i => i.code === 'GPIQ').investAmountUsd;
let seq = 0;
const gid = () => `id${++seq}`;

if (F) {
  const p0 = mkAcct();
  const plan = F.planPhotoTradeFix(p0);
  eq('#F1 미리 보기 — 종목 1 · 사진 매매 첫날 11/09 · 되돌린 기록 12/15 · 사진 순매수 250주', plan && plan.stocks.map(s => [s.k, s.from, s.reset, s.net, s.rows]), [[K, '2026-11-09', '2026-12-15', 250, 4]]);
  eq('#F2 고칠 기록 — 11/09 2,794→2,644 · 11/10·11/12 2,894→2,644 · 11/19 2,909→2,659(손 매매 15주는 남김)',
    plan.rows.map(r => [r.date, r.before, r.after]), [['2026-11-09', 2794, 2644], ['2026-11-10', 2894, 2644], ['2026-11-12', 2894, 2644], ['2026-11-19', 2909, 2659]]);
  eq('#F3 원가($) — 사진 매수 금액만 빼기(11/09 $142,644 → $134,844 · 11/19 $148,494 → $135,594)', plan.rows.map(r => [r.date, r.costBefore, r.costAfter]),
    [['2026-11-09', 142644, 134844], ['2026-11-10', 147744, 134844], ['2026-11-12', 147744, 134844], ['2026-11-19', 148494, 135594]]);
  eq('#F4 옮길 사진 매매 둘(손 매매는 아님) · 줄 기록(parts) 그대로', plan.trades.map(t => [t.id, t.d, t.side, t.qty, t.price, t.parts || null]),
    [['2026-11-09#0', '2026-11-09', 'buy', 150, 52, [[100, 52], [50, 52]]], ['2026-11-10#0', '2026-11-10', 'buy', 100, 51, null]]);
  const u = F.photoTradeFixUndo(p0);
  const n = F.applyPhotoTradeFix(p0, plan, ['2026-11-09#0'], gid, '2026-12-15T00:00:00.000Z');
  eq('#F5 적용 — 지난 기록 수량 바로잡음 · ⚠️ 되돌린 기록(12/15)·계좌 표·예수금 그대로', [qAt(n, '2026-11-09'), qAt(n, '2026-11-10'), qAt(n, '2026-11-12'), qAt(n, '2026-11-19'), qAt(n, '2026-12-15'),
    n.portfolio === p0.portfolio, n.portfolio[0].depositAmount], [2644, 2644, 2644, 2659, 2659, true, 50.2]);
  eq('#F6 원가·평균단가도 바로잡음(11/19 $135,594 · 평균 $51.0)', [usdAt(n, '2026-11-09'), usdAt(n, '2026-11-19'), Math.round(n.holdingSnapshots[4].items[1].purchasePrice * 1e4) / 1e4], [134844, 135594, Math.round(135594 / 2659 * 1e4) / 1e4]);
  eq('#F7 다른 종목(Alphabet)은 그대로', n.holdingSnapshots.map(s => s.items[2].quantity), [8, 8, 8, 8, 8, 8]);
  eq('#F8 보유 기록의 사진 매매는 빼고 손 매매는 남김', n.holdingSnapshots.map(s => (s.trades || []).map(t => [t.side, t.qty, t.src])),
    [[], [], [], [], [['buy', 15, 'hand']], []]);
  eq('#F9 고른 사진 매매만 매매 내역(tradeLog)으로 — 11/09 150주(줄 기록 포함) · 11/10 100주는 고르지 않음', n.tradeLog.map(e => [e.id, e.d, e.k, e.code, e.side, e.qty, e.price, e.src, e.parts || null]),
    [['id1', '2026-11-09', K, 'GPIQ', 'buy', 150, 52, 'photo', [[100, 52], [50, 52]]]]);
  eq('#F10 바로잡은 뒤 다시 보면 고칠 것 없음(null) · 원본은 그대로(불변)', [F.planPhotoTradeFix(n), qAt(p0, '2026-11-10'), p0.tradeLog === undefined], [null, 2894, true]);
  const back = F.undoPhotoTradeFix(n, u);
  eq('#F11 되돌리기 — 보유 기록·매매 내역 원래대로', [back.holdingSnapshots === p0.holdingSnapshots, back.tradeLog === undefined, qAt(back, '2026-11-10')], [true, true, 2894]);
  // 되돌린 기록이 없으면(사진 매매가 실제로 맞을 수 있다) 손대지 않는다
  const real = mkAcct({ holdingSnapshots: mkAcct().holdingSnapshots.slice(0, 5), portfolio: [D, G(2909, 148494), A(8, 2000)] });
  eq('#F12 되돌린 기록 없음(표 2,909 그대로) = 고칠 것 없음(null)', F.planPhotoTradeFix(real), null);
  // 표(계좌 표)를 잔고대로 되돌린 것이 마지막이면 reset = live
  const liveReset = mkAcct({ holdingSnapshots: mkAcct().holdingSnapshots.slice(0, 5) });
  const pl = F.planPhotoTradeFix(liveReset);
  eq('#F13 마지막 기록 뒤 계좌 표가 잔고대로(2,659)면 reset = live · 모든 기록을 고침', pl && [pl.stocks[0].reset, pl.rows.length, pl.trades.length], ['live', 4, 2]);
  // 손 매매만 있는 계좌 · 빼면 음수가 되는 기록
  const hand = mkAcct({ holdingSnapshots: mkAcct().holdingSnapshots.map(s => (s.trades ? { ...s, trades: s.trades.map(t => ({ ...t, src: 'hand' })) } : s)) });
  eq('#F14 사진 매매가 없으면(자산검증 손 매매뿐) null', F.planPhotoTradeFix(hand), null);
  const neg = mkAcct();
  neg.holdingSnapshots = neg.holdingSnapshots.map(s => (s.date === '2026-11-12' ? snap('2026-11-12', 200, 9000) : s));
  neg.holdingSnapshots.push(snap('2026-11-13', 200, 9000));
  const pn = F.planPhotoTradeFix(neg);
  eq('#F15 빼면 0 아래가 되는 기록이 있으면 그 종목은 손대지 않음', pn, null);
  // 국내 계좌(원가 = investAmount)
  const KR = 'stock|c:0177R0';
  const T = (q, inv) => ({ id: 't', type: 'stock', code: '0177R0', name: 'TIGER 반도체TOP10커버드콜액티브', quantity: q, investAmount: inv, purchasePrice: 0, currentPrice: 6750 });
  const kr = {
    id: 'p1', name: 'AI일반 증권', accountType: 'portfolio', baselineDate: '2026-10-28',
    holdingSnapshots: [
      { date: '2026-11-06', kind: 'auto', items: [T(10885, 113049394)] },
      { date: '2026-11-17', kind: 'auto', items: [T(10945, 113477094)], trades: [{ k: KR, side: 'buy', qty: 60, price: 427700 / 60, src: 'photo' }] },
      { date: '2026-11-24', kind: 'auto', items: [T(10895, 112958910)], trades: [{ k: KR, side: 'sell', qty: 50, price: 7490, src: 'photo' }] },
      { date: '2026-11-26', kind: 'auto', items: [T(10885, 113049394)] },
    ],
    portfolio: [T(10885, 113049394)],
  };
  const pk = F.planPhotoTradeFix(kr);
  const avg17 = 113477094 / 10945;
  eq('#F16 국내 — 매도 원가는 그날 평균단가로 · 11/17 10,945→10,885 · 11/24 10,895→10,885', pk && pk.rows.map(r => [r.date, r.before, r.after, Math.round(r.costAfter)]),
    [['2026-11-17', 10945, 10885, 113049394], ['2026-11-24', 10895, 10885, Math.round(112958910 - (427700 - 50 * (112958910 / 10895)))]]);
  ok('#F16b (평균단가 참고) 11/17 평균 ≈ 10,368', Math.abs(avg17 - 10368) < 1);
}

console.log('\n── 파트② 배선 (소스 텍스트 가드) ──');
const fx = stripComments(read('src/photoTradeFix.ts'));
const card = stripComments(read('src/components/PhotoTradeFixCard.tsx'));
const mat = stripComments(read('src/components/MobileAcctTrades.tsx'));
const mv = stripComments(read('src/components/MobileView.tsx'));
const app = stripComments(read('src/App.tsx'));
const pkg = JSON.parse(read('package.json'));
const importsOf = (s) => [...s.matchAll(/^\s*import\s[^;]*?from\s*'([^']+)'/gm)].map(m => m[1]);
eq('#W1 photoTradeFix.ts는 backdatedTrade.ts만 import(.ts 확장자 — 검증이 직접 import)', importsOf(fx), ['./backdatedTrade.ts']);
ok('#W2 사진 매매(src photo)만 대상 — 손 매매(hand)는 건드리지 않음', /t\.src !== 'photo'/.test(fx) && /t\.src === 'photo' && fixKeys\.has/.test(fx));
ok('#W3 카드 — 미리 보기(planPhotoTradeFix) → 「바로잡기」를 누를 때만 지금 계좌 위에서 다시 계산해 적용 · 되돌리기',
  /planPhotoTradeFix\(acct\)/.test(card) && /onClick=\{apply\}/.test(card) && /onPatch\(\(?p\)? => \{[\s\S]{0,300}planPhotoTradeFix\(p\)[\s\S]{0,200}applyPhotoTradeFix\(p, fresh, keep, generateId\)/.test(card) && /undoPhotoTradeFix\(/.test(card));
ok('#W4 휴대폰 계좌 「매매내역」 화면에 카드 · 고치기는 앱 탭의 계좌 갱신(onPatch → onPatchAcct → setPortfolios)만',
  /import PhotoTradeFixCard from '\.\/PhotoTradeFixCard'/.test(mat) && /<PhotoTradeFixCard C=\{C\} acct=\{acct\} us=\{us\} hideAmounts=\{hideAmounts\} onPatch=\{onPatch\} \/>/.test(mat)
  && /onPatch=\{onPatchAcct \? \(fn\) => onPatchAcct\(acctPf\.id, fn\) : null\}/.test(mv)
  && /onPatchAcct=\{\(pid, fn\) => setPortfolios\(prev => prev\.map\(p => \(p\.id !== pid \? p : fn\(p\)\)\)\)\}/.test(app));
ok('#W5 ⚠️ 매매 내역(tradeLog)이 Drive 구조 지문에 있어야 저장된다(tradeLogKey)', /tradeLogKey: \(Array\.isArray\(p\.tradeLog\) \? p\.tradeLog : \[\]\)\.map\(t => `\$\{t\?\.id\}:\$\{t\?\.d\}:\$\{t\?\.k\}:\$\{t\?\.side\}:\$\{t\?\.qty\}:\$\{t\?\.price\}`\)\.join\('\|'\)/.test(app));
ok('#W6 package.json에 verify:photo-trade-fix 등록', pkg.scripts['verify:photo-trade-fix'] === 'node scripts/verify-photo-trade-fix.mjs');

console.log(`\n  총 ${pass + fail}건 — 통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
