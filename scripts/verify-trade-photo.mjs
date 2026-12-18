#!/usr/bin/env node
// 자산 평가액 추이 「📷 주문내역 사진으로 매매 넣기」 검증.   실행: npm run verify:trade-photo
//
// 발단(사용자 요청 2026-11-26): 미래에셋 MY주식 → 주문내역(최근 1개월) 사진을 올리면 그날의 수량을 바꾸고 싶다.
//   사진: 종목명은 화면 위 제목에만 · 날짜 '11.17'(연도 없음) · 열 = 주문날짜·구분·주문단가·체결수량·평균체결가
//   11.24 매도 50 @7,490 · 11.23 매수 5 @6,960 · 11.17 매수 30 @7,090 / 20 @7,150 / 10 @7,200
// 구성 ①  src/tradePhoto.ts·src/backdatedTrade.ts·src/utils.ts·api/_holdingsPhoto.ts 직접 import — 해석·합치기·기록·두 번 막기·되돌리기.
// ⚠️ 2026-12-15 사용자 확정: 사진 매매는 매매 내역(계좌 tradeLog)에만 — 계좌 수량·평균단가·예수금·지난 보유 기록은 바꾸지 않는다(모든 계좌).
// 구성 ②  소스 텍스트 가드 — 버튼(추이 머리줄) → 창 → /api/holdings-photo(kind 'trades') → 끝까지 받은 답만 → 같은 함수로 넣기.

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

console.log('\n── 파트① 해석·넣기 (src/tradePhoto.ts 직접 import) ──');
let T = null, U = null, S = null;
try {
  T = await import(pathToFileURL(join(ROOT, 'src/tradePhoto.ts')).href);
  U = await import(pathToFileURL(join(ROOT, 'src/utils.ts')).href);
  S = await import(pathToFileURL(join(ROOT, 'api/_holdingsPhoto.ts')).href);
} catch (e) {
  if (e && e.code === 'ERR_UNKNOWN_FILE_EXTENSION') console.log(`  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 파트①을 건너뜁니다 (${e.code}).`);
  else { fail++; console.log(`  ✗ 모듈 로드 실패 — ${e && (e.code || e.message)}`); }
}

const TODAY = '2026-11-26';
const NAME = 'TIGER 반도체TOP10커버드콜액티브';
// 사용자 사진을 AI가 읽은 답(서버 부탁 문장의 형식)
const PHOTO = [
  `매매 | 11-24 | 0177R0 | ${NAME} | 매도 | 50 | 7,490`,
  `매매 | 11-23 | 0177R0 | ${NAME} | 매수 | 5 | 6,960`,
  `매매 | 11-17 | 0177R0 | ${NAME} | 매수 | 30 | 7,090`,
  `매매 | 11-17 | 0177R0 | ${NAME} | 매수 | 20 | 7,150`,
  `매매 | 11-17 | 0177R0 | ${NAME} | 매수 | 10 | 7,200`,
].join('\n');

const mkLive = (o = {}) => [
  { id: 'd', type: 'deposit', depositAmount: o.cash ?? 2534 },
  { id: 't', type: 'stock', code: '0177R0', name: NAME, quantity: o.tq ?? 10885, investAmount: o.ti ?? 113049394, purchasePrice: 0, currentPrice: 6750 },
  { id: 'k', type: 'stock', code: '0190G0', name: 'KODEX 반도체', quantity: 10527, investAmount: 82781906, purchasePrice: 0, currentPrice: 5695 },
];
const mkAcct = (snapsSpec, liveSpec = {}) => ({
  id: 'p1', name: 'AI일반 증권', accountType: 'portfolio', baselineDate: '2026-10-28', preBaselineVerified: false,
  holdingSnapshots: snapsSpec.map(([date, kind, o]) => ({ date, kind, items: U.snapshotItemsFromPortfolio(mkLive(o)) })),
  portfolio: mkLive(liveSpec),
});
const itemAt = (p, date, code = '0177R0') => (U.resolveHoldings(p, date).items || []).find(i => i.code === code);
const live = (p, code = '0177R0') => p.portfolio.find(i => i.code === code);
const wouldAddSnapshot = (p) => {
  const snaps = [...(p.holdingSnapshots || [])].sort((a, b) => a.date.localeCompare(b.date));
  return U.snapshotCompositionKey(snaps[snaps.length - 1].items || []) !== U.snapshotCompositionKey(p.portfolio || []);
};
const run = (p, text = PHOTO, opts = {}) => {
  const parsed = T.parseTradeText(text, TODAY);
  return T.runTradePhoto(p, T.groupTrades(parsed.rows), { accountType: p.accountType, cashOn: !!opts.cashOn, today: TODAY });
};

if (T && U && S) {
  // ── #P 해석·합치기 ──
  {
    const ps = T.parseTradeText(PHOTO, TODAY);
    const g = T.groupTrades(ps.rows);
    eq('#P1 다섯 줄 → 세 건(11/17 세 번 체결 = 한 건)', g.map(x => [x.date, x.side, x.qty, x.fills]), [['2026-11-24', 'sell', 50, 1], ['2026-11-23', 'buy', 5, 1], ['2026-11-17', 'buy', 60, 3]]);
    ok('#P2 11/17 단가 = 수량 가중평균 7,128.33(평균체결가)', Math.abs(g[2].price - 427700 / 60) < 1e-6);
    eq('#P3 연도 없는 날짜 = 오늘 이전의 가장 가까운 날', [T.normTradeDate('11.17', TODAY), T.normTradeDate('12.30', TODAY), T.normTradeDate('11/26', TODAY), T.normTradeDate('2026.11.17', TODAY), T.normTradeDate('26.11.17', TODAY), T.normTradeDate('2/30', TODAY), T.normTradeDate('', TODAY)],
      ['2026-11-17', '2025-12-30', '2026-11-26', '2026-11-17', '2026-11-17', '', '']);
    const bad = T.parseTradeText('매매 | 11-17 | - | A | 정정 | 3 | 100\n매매 | 11-17 | - | A | 매수 | 0 | 100\n매매 | 11-17 | 0177R0\n없음', TODAY);
    eq('#P4 못 읽는 줄은 까닭과 함께 빼기(구분·체결 0·칸 부족)', bad.skipped.map(s => s.reason), ['매수·매도를 못 읽음', '체결수량 없음', '칸이 모자람']);
    eq('#P5 「없음」 한 줄 = none', T.parseTradeText('없음', TODAY).none, true);
    const pr = S.buildTradePrompt({ account: 'AI', cands: [{ code: '0177R0', name: NAME }], today: TODAY });
    const ex = pr.split('\n').slice(pr.split('\n').indexOf('예)') + 1).join('\n');
    eq('#P6 서버 부탁 문장의 예시 줄 = 해석기 형식', T.parseTradeText(ex, TODAY).rows.map(r => [r.date, r.side, r.qty, r.price]), [['2026-11-24', 'sell', 50, 103920], ['2026-11-17', 'buy', 30, 13050]]);
    ok('#P7 부탁 문장 — 오늘 날짜 · 제목의 종목명 · 체결수량≠주문수량 · 평균체결가≠주문단가 · 계좌번호 안 씀 · 목록',
      pr.includes(`오늘은 ${TODAY}`) && pr.includes('화면 위(제목)') && pr.includes("'주문수량'이 아닙니다") && pr.includes("'주문단가'") && pr.includes('계좌번호') && pr.includes(`0177R0 ${NAME}`));
    const img = { mime: 'image/jpeg', data: 'A'.repeat(200) };
    const req = S.checkHoldReq({ kind: 'trades', account: 'AI', cands: [], images: [img] });
    const gb = JSON.parse(S.holdGeminiBody(req, TODAY));
    eq('#P8 kind trades → 주문내역 부탁 문장 · 없으면 잔고(hold)', [req.kind, gb.contents[0].parts[1].text === S.buildTradePrompt({ account: 'AI', cands: [], today: TODAY }), S.checkHoldReq({ images: [img] }).kind], ['trades', true, 'hold']);
    // #P10 구독 AI(Gemini·Claude 앱)에 줄 부탁 글 — 답 줄 형식이 서버 부탁 문장과 같고, 예시 줄이 해석된다
    const ask = T.tradeAskPrompt({ cands: [{ code: '0177R0', name: NAME }], today: TODAY });
    const fmtLine = (t) => t.split('\n').find(l => l.startsWith('매매 |'));
    eq('#P10 답 줄 형식 = 서버 부탁 문장 · 예시 줄 해석', [fmtLine(ask), fmtLine(pr) === T.TRADE_LINE_FORMAT, T.parseTradeText(ask.split('예)')[1], TODAY).rows.map(r => [r.date, r.side, r.qty])],
      [T.TRADE_LINE_FORMAT, true, [['2026-11-24', 'sell', 50]]]);
    ok('#P10 부탁 글 — 오늘 날짜 · 종목 목록 · 체결수량·평균체결가 · 개인정보 안 씀', ask.includes(TODAY) && ask.includes(`0177R0 ${NAME}`) && ask.includes("'주문수량'이 아닙니다") && ask.includes("'주문단가'가 아닙니다") && ask.includes('계좌번호'));
    // #P12 사진을 읽힐 무료 AI 목록 = 화면 AI_HANDS에 있는 id(주소는 그 표 하나)
    const PV = await import(pathToFileURL(join(ROOT, 'src/aiProviders.ts')).href);
    ok('#P12 PHOTO_AI_IDS 전부 AI_HANDS에 있음 · Gemini가 맨 앞', T.PHOTO_AI_IDS.length >= 5 && T.PHOTO_AI_IDS.every(id => !!PV.aiHandById(id)) && T.PHOTO_AI_IDS[0] === 'gemini');
    // #P11 채팅 AI가 표·코드블록·글머리로 감싸 답해도 읽는다
    const chat = ['```', `| 매매 | 2026-11-24 | 0177R0 | ${NAME} | 매도 | 50 | 7,490 |`, `- 매매 | 2026-11-23 | 0177R0 | ${NAME} | 매수 | 5 | 6,960`, '```', '위와 같이 정리했습니다.'].join('\n');
    eq('#P11 표(|…|)·글머리(-)·코드블록 안의 줄도 읽음, 설명 글은 무시', T.parseTradeText(chat, TODAY).rows.map(r => [r.date, r.side, r.qty, r.price]), [['2026-11-24', 'sell', 50, 7490], ['2026-11-23', 'buy', 5, 6960]]);
    eq('#P9 잘린 이름도 하나뿐이면 맞춤 · 겹치면 안 맞춤', [
      T.matchTradeIndex({ code: '', name: 'TIGER 반도체T' }, mkLive()), T.matchTradeIndex({ code: '', name: 'TIGER 반도체TOP10' }, mkLive()),
      T.matchTradeIndex({ code: '', name: '반도체' }, mkLive()), T.matchTradeIndex({ code: '0190G0', name: '?' }, mkLive()),
    ], [1, 1, -1, 2]);
  }
  // ── #R 사용자 사례 — 매매는 매매 내역(tradeLog)에만 · 계좌 수량·평균단가·예수금·지난 보유 기록은 그대로(사용자 확정 2026-12-15) ──
  {
    const p0 = mkAcct([['2026-10-28', 'baseline', { cash: 0 }], ['2026-11-06', 'auto', {}]]);
    const out = run(p0);
    const n = out.next;
    const logRows = (p) => (p.tradeLog || []).map(e => [e.d, e.side, e.qty, Math.round(e.price * 100) / 100, e.src, e.code]).sort();
    eq('#R1 세 건 모두 매매 내역에 기록', [out.applied, out.results.map(r => r.status)], [3, ['ok', 'ok', 'ok']]);
    eq('#R2 ⚠️ 날짜별 보유 수량 그대로: 11/16·11/17·11/23·11/24 모두 10,885', [itemAt(n, '2026-11-16').quantity, itemAt(n, '2026-11-17').quantity, itemAt(n, '2026-11-23').quantity, itemAt(n, '2026-11-24').quantity], [10885, 10885, 10885, 10885]);
    eq('#R3 ⚠️ 계좌 표 수량·투자금액 그대로(10,885 · 113,049,394) · 보유 기록·계좌 표는 같은 객체', [live(n).quantity, live(n).investAmount, n.holdingSnapshots === p0.holdingSnapshots, n.portfolio === p0.portfolio], [10885, 113049394, true, true]);
    eq('#R4 매매 내역 세 줄(날짜·구분·수량·단가·src photo·코드)', logRows(n),
      [['2026-11-17', 'buy', 60, 7128.33, 'photo', '0177R0'], ['2026-11-23', 'buy', 5, 6960, 'photo', '0177R0'], ['2026-11-24', 'sell', 50, 7490, 'photo', '0177R0']]);
    ok('#R5 ⚠️ 되돌림 기록 없음(마지막 기록 = 계좌 표)', !wouldAddSnapshot(n));
    eq('#R6 ⚠️ 보유 기록(holdingSnapshots)에는 매매를 남기지 않는다', n.holdingSnapshots.filter(s => s.trades).length, 0);
    eq('#R7 ⚠️ 예수금 그대로 · live·cash·moved 빈 값', [n.portfolio[0].depositAmount, out.cash, out.live, out.moved], [2534, null, [], []]);
    ok('#R8 원본은 그대로(불변)', p0.portfolio[1].quantity === 10885 && p0.holdingSnapshots.length === 2 && p0.tradeLog === undefined);
    // 같은 사진을 또 올림 → 전부 건너뜀
    const again = run(n);
    eq('#R9 같은 사진 다시 = 모두 「이미 기록한 매매」 · 바꾸지 않음', [again.applied, again.results.map(r => r.status), again.next === n], [0, ['dup', 'dup', 'dup'], true]);
    eq('#R9b 매매 기록에 줄마다 [수량, 체결가] — 11/17 매수 세 줄(30·20·10)', n.tradeLog.find(e => e.d === '2026-11-17').parts, [[30, 7090], [20, 7150], [10, 7200]]);
    // 11/17 줄 하나(30주)를 더 찍은 사진만 다시 올림 → 이미 기록한 줄 · 줄이 하나 더 있는 사진(10주 한 줄 추가) → 새 줄만
    const one = run(n, [`매매 | 11-17 | 0177R0 | ${NAME} | 매수 | 30 | 7,090`].join('\n'));
    const more = run(n, [...PHOTO.split('\n').filter(l => /11-17/.test(l)), `매매 | 11-17 | 0177R0 | ${NAME} | 매수 | 10 | 7,200`].join('\n'));
    const m17 = more.results[0];
    eq('#R9c 나눠 올린 사진 — 이미 기록한 줄만이면 dup · 줄이 하나 늘면 그 줄(10주)만 · 계좌 표는 그대로 10,885', [one.results[0].status, m17.status, m17.qty, m17.already, more.next.tradeLog.length, live(more.next).quantity], ['dup', 'ok', 10, 3, 4, 10885]);
    eq('#R9d 이미 넣은 줄 빼기 — 수량·체결가가 같은 줄 하나씩 · 체결가가 없는 쪽은 수량만', [T.leftParts([[10, 100], [10, 100], [5, 0]], [[10, 100], [5, 90]]), T.leftParts([[10, 100]], [[10, 101]])], [[[10, 100]], [[10, 100]]]);
    const legacyLog = { ...n, tradeLog: n.tradeLog.map(({ parts, ...t }) => t) };
    eq('#R9e 줄마다 기록이 없는 매매 기록 — 같은 수량이면 dup', run(legacyLog).results.map(r => r.status), ['dup', 'dup', 'dup']);
    // 예전 방식(2026-12-15 전)이 그날 보유 기록에 남긴 사진 매매(snapshot.trades)도 이미 기록한 매매로 본다
    const old = mkAcct([['2026-10-28', 'baseline', { cash: 0 }], ['2026-11-06', 'auto', {}], ['2026-11-17', 'auto', { tq: 10945 }], ['2026-11-23', 'auto', { tq: 10950 }], ['2026-11-24', 'auto', { tq: 10900 }]], { tq: 10900 });
    const K = 'stock|c:0177R0';
    old.holdingSnapshots[2].trades = [{ k: K, side: 'buy', qty: 60, price: 427700 / 60, src: 'photo' }];
    old.holdingSnapshots[3].trades = [{ k: K, side: 'buy', qty: 5, price: 6960, src: 'photo' }];
    old.holdingSnapshots[4].trades = [{ k: K, side: 'sell', qty: 50, price: 7490, src: 'photo' }];
    const oo = run(old);
    eq('#R9f 예전 방식의 그날 기록(snapshot.trades) = dup · 아무것도 바꾸지 않음', [oo.results.map(r => r.status), oo.next === old], [['dup', 'dup', 'dup'], true]);
    // 예수금 체크를 켜도(옛 화면) 예수금은 바꾸지 않는다
    const c = run(p0, PHOTO, { cashOn: true });
    eq('#R10 ⚠️ 예수금 체크를 켜도 2,534 그대로 · cash null', [c.next.portfolio[0].depositAmount, c.cash], [2534, null]);
  }
  // ── #M 표를 이미 맞춘 계좌(잔고 사진·표 수정) — 그래도 계좌 표·보유 기록은 그대로, 매매 내역에만 ──
  {
    const p0 = mkAcct([['2026-10-28', 'baseline', { cash: 0 }], ['2026-11-06', 'auto', {}], ['2026-11-26', 'auto', { tq: 10900 }]], { tq: 10900 });
    const out = run(p0);
    eq('#M1 세 건 기록 · 표 10,900 그대로', [out.applied, live(out.next).quantity], [3, 10900]);
    eq('#M2 날짜 사이 보유 기록 그대로: 11/20 10,885 · 11/26 10,900', [itemAt(out.next, '2026-11-20').quantity, itemAt(out.next, '2026-11-26').quantity], [10885, 10900]);
    ok('#M4 ⚠️ 되돌림 기록 없음', !wouldAddSnapshot(out.next));
  }
  // ── #M6 해외 계좌(사용자 사례 2026-12-15 — 해외 8559 GPIQ: 사진 매매가 수량에 더해져 평가금이 두 배가 됨) ──
  {
    const GQ = (q, o = {}) => [
      { id: 'd', type: 'deposit', depositAmount: 9.97, depositAmountKrw: 10 },
      { id: 'g', type: 'stock', code: 'GPIQ', name: '나스닥 100 코어 프리미엄 인컴', quantity: q, purchasePrice: o.pp ?? 51, currentPrice: 49.68, ...(o.usd !== undefined ? { investAmountUsd: o.usd } : {}) },
    ];
    const ov = (liveQ, liveUsd) => ({
      id: 'o1', name: '해외 6225', accountType: 'overseas', baselineDate: '2026-10-28', preBaselineVerified: false,
      holdingSnapshots: [['2026-10-28', 'baseline'], ['2026-11-06', 'auto']].map(([date, kind]) => ({ date, kind, items: U.snapshotItemsFromPortfolio(GQ(2500)) })),
      portfolio: GQ(liveQ, { usd: liveUsd, pp: liveUsd / liveQ }),
    });
    const KW = ['매매 | 11-09 | GPIQ | GPIQ | 매수 | 1 | 50.50', '매매 | 11-09 | GPIQ | GPIQ | 매수 | 30 | 51.01', '매매 | 11-09 | GPIQ | GPIQ | 매수 | 30 | 51.13', '매매 | 11-09 | GPIQ | GPIQ | 매수 | 89 | 52.40', '매매 | 11-10 | GPIQ | GPIQ | 매수 | 100 | 51.05'].join('\n');
    for (const [label, q, usd] of [['#M6 표 2,750(잔고 사진으로 맞춤)', 2750, 141150.78], ['#M8 표 2,500', 2500, 127500]]) {
      const o = run(ov(q, usd), KW);
      const g = o.next.portfolio.find(i => i.code === 'GPIQ');
      eq(`${label} → 두 건 기록 · ⚠️ 표 수량·달러 원가·평균단가 그대로`, [o.applied, g.quantity, g.investAmountUsd, g.purchasePrice], [2, q, usd, usd / q]);
      eq(`${label} → 보유 기록 11/08·11/09·11/10 모두 2,500 그대로 · 매매 내역(달러 단가)`, [itemAt(o.next, '2026-11-08', 'GPIQ').quantity, itemAt(o.next, '2026-11-09', 'GPIQ').quantity, itemAt(o.next, '2026-11-10', 'GPIQ').quantity,
        o.next.tradeLog.map(e => [e.d, e.side, e.qty, Math.round(e.price * 1e4) / 1e4])], [2500, 2500, 2500, [['2026-11-09', 'buy', 150, Math.round(((50.5 + 1530.3 + 1533.9 + 4663.6) / 150) * 1e4) / 1e4], ['2026-11-10', 'buy', 100, 51.05]]]);
    }
  }
  // ── #D 그날 표에서 이미 고친 날 — 그래도 매매 내역에만 기록(보유 기록은 안 건드리므로 겹칠 걱정이 없다) ──
  {
    const p0 = mkAcct([['2026-10-28', 'baseline', { cash: 0 }], ['2026-11-06', 'auto', {}], ['2026-11-17', 'auto', { tq: 10945 }]], { tq: 10945 });
    const out = run(p0);
    eq('#D1 세 건 모두 기록 · 표 10,945 그대로', [out.results.map(r => [r.date, r.status]), out.applied, live(out.next).quantity], [[['2026-11-17', 'ok'], ['2026-11-23', 'ok'], ['2026-11-24', 'ok']], 3, 10945]);
    ok('#D2 ⚠️ 되돌림 기록 없음', !wouldAddSnapshot(out.next));
  }
  // ── #X 기록하지 않는 경우 ──
  {
    const p0 = mkAcct([['2026-10-28', 'baseline', { cash: 0 }], ['2026-11-06', 'auto', {}]]);
    const txt = [
      '매매 | 11-20 | - | 없는종목ETF | 매수 | 3 | 1,000',
      '매매 | 11-20 | 0177R0 | x | 매도 | 99999 | 7,000',
      '매매 | 11-21 | 0177R0 | x | 매수 | 3 | -',
      '매매 | 어제 | 0177R0 | x | 매수 | 3 | 7,000',
      '매매 | 2026-12-01 | 0177R0 | x | 매수 | 3 | 7,000',
    ].join('\n');
    const out = run(p0, txt);
    const st = Object.fromEntries(out.results.map(r => [`${r.rawDate}|${r.qty}`, r.status]));
    eq('#X1 계좌에 없는 종목 · 보유보다 많이 판 기록(글자 잘못 읽음) · 매수 체결가 없음 · 날짜 못 읽음 · 오늘 이후', [st['11-20|3'], st['11-20|99999'], st['11-21|3'], st['어제|3'], st['2026-12-01|3']], ['noitem', 'short', 'noprice', 'nodate', 'future']);
    eq('#X2 하나도 못 적으면 계좌 그대로', [out.applied, out.next === p0], [0, true]);
    // 그날 산 만큼은 그날 팔 수 있다(같은 사진 안의 매수 + 매도)
    const sameDay = run(p0, ['매매 | 11-20 | 0177R0 | x | 매수 | 100 | 7,000', '매매 | 11-20 | 0177R0 | x | 매도 | 10985 | 7,010'].join('\n'));
    eq('#X3 그날 매수 100 + 보유 10,885 = 10,985주 매도까지는 기록', sameDay.results.map(r => [r.side, r.status]), [['sell', 'ok'], ['buy', 'ok']]);
  }
  // ── #U 되돌리기 — 매매 내역만 돌려놓고 그사이 바뀐 시세는 그대로 ──
  {
    const p0 = mkAcct([['2026-10-28', 'baseline', { cash: 0 }], ['2026-11-06', 'auto', {}]]);
    const u = T.tradePhotoUndo(p0);
    const out = run(p0, PHOTO, { cashOn: true });
    const moved = { ...out.next, portfolio: out.next.portfolio.map(i => (i.id === 't' ? { ...i, currentPrice: 7000 } : i)) };
    const back = T.undoTradePhoto(moved, u);
    eq('#U1 매매 내역 없앰 · 보유 기록·수량·투자금액·예수금 그대로', [back.tradeLog === undefined, back.holdingSnapshots === p0.holdingSnapshots, live(back).quantity, live(back).investAmount, back.portfolio[0].depositAmount], [true, true, 10885, 113049394, 2534]);
    eq('#U2 그사이 바뀐 현재가는 그대로', live(back).currentPrice, 7000);
    ok('#U3 ⚠️ 되돌린 뒤도 되돌림 기록 없음', !wouldAddSnapshot(back));
    // 이미 매매 기록이 있던 계좌 — 되돌리면 그 전 기록으로
    const u2 = T.tradePhotoUndo(out.next);
    const out2 = run(out.next, [`매매 | 11-25 | 0177R0 | ${NAME} | 매도 | 5 | 7,500`].join('\n'));
    eq('#U4 한 줄 더 적은 뒤 되돌리기 = 앞의 세 줄로', [out2.next.tradeLog.length, T.undoTradePhoto(out2.next, u2).tradeLog.length], [4, 3]);
  }
  // ── #XF 사진으로 그날 매매 내역 정정(사용자 요청 2026-12-18 — 해외 계좌) ──
  // 해외 계좌: GPIQ·QQQI 보유 · 매매 내역 11/20 GPIQ 매수 10 @50 + 매도 3 @51 · 11/21 GPIQ 매수 5 · 11/20 QQQI 매수 7
  {
    const usLive = () => [
      { id: 'd', type: 'deposit', depositAmount: 100 },
      { id: 'g', type: 'stock', code: 'GPIQ', name: 'GPIQ', quantity: 2644, investAmountUsd: 130000, purchasePrice: 49, currentPrice: 52 },
      { id: 'q', type: 'stock', code: 'QQQI', name: 'QQQI', quantity: 500, investAmountUsd: 25000, purchasePrice: 50, currentPrice: 51 },
    ];
    const ent = (id, d, code, side, qty, price) => ({ id, d, k: `stock|c:${code}`, code, name: code, side, qty, price, src: 'photo', at: '2026-11-22T00:00:00Z' });
    const us0 = {
      id: 'p9', name: '해외계좌8559', accountType: 'overseas', baselineDate: '2026-10-28',
      holdingSnapshots: [{ date: '2026-10-28', kind: 'baseline', items: U.snapshotItemsFromPortfolio(usLive()) }],
      portfolio: usLive(),
      tradeLog: [ent('a1', '2026-11-20', 'GPIQ', 'buy', 10, 50), ent('a2', '2026-11-20', 'GPIQ', 'sell', 3, 51), ent('a3', '2026-11-21', 'GPIQ', 'buy', 5, 50.5), ent('a4', '2026-11-20', 'QQQI', 'buy', 7, 50)],
    };
    const groupsOf = (text) => T.groupTrades(T.parseTradeText(text, TODAY).rows);
    const photo = ['매매 | 2026-11-20 | GPIQ | GPIQ | 매수 | 12 | 49.8', '매매 | 2026-11-20 | GPIQ | GPIQ | 매수 | 3 | 49.9'].join('\n');
    const plan = T.planTradeFix(us0, groupsOf(photo), { today: TODAY });
    eq('#XF1 미리 보기 — 11/20 GPIQ 한 줄 「정정」 · 지금(매수 10·매도 3) → 사진(매수 15)', [plan.changes, plan.rows.map(r => [r.d, r.code, r.status, r.before.map(x => [x.side, x.qty]), r.after.map(x => [x.side, x.qty])])],
      [1, [['2026-11-20', 'GPIQ', 'fix', [['buy', 10], ['sell', 3]], [['buy', 15]]]]]);
    const fx = T.applyTradeFix(us0, groupsOf(photo), { today: TODAY });
    const rows = (p) => (p.tradeLog || []).map(e => [e.d, e.code, e.side, e.qty]).sort((a, b) => String(a).localeCompare(String(b)));
    eq('#XF2 그 날짜·종목만 사진대로 · 다른 날짜(11/21)·같은 날 다른 종목(QQQI)은 그대로', rows(fx.next),
      [['2026-11-20', 'GPIQ', 'buy', 15], ['2026-11-20', 'QQQI', 'buy', 7], ['2026-11-21', 'GPIQ', 'buy', 5]].sort((a, b) => String(a).localeCompare(String(b))));
    ok('#XF3 다른 기록은 같은 객체(id 그대로) · 새 줄 단가 = 가중평균 · src photo · 줄 기록(parts)',
      fx.next.tradeLog.some(e => e.id === 'a3') && fx.next.tradeLog.some(e => e.id === 'a4') && !fx.next.tradeLog.some(e => e.id === 'a1' || e.id === 'a2')
      && (() => { const e = fx.next.tradeLog.find(x => x.d === '2026-11-20' && x.code === 'GPIQ'); return Math.abs(e.price - (12 * 49.8 + 3 * 49.9) / 15) < 1e-9 && e.src === 'photo' && e.parts.length === 2; })());
    eq('#XF4 ⚠️ 계좌 표·보유 기록·예수금은 같은 객체(매매 내역만 바뀜) · 원본 tradeLog 그대로', [fx.next.portfolio === us0.portfolio, fx.next.holdingSnapshots === us0.holdingSnapshots, us0.tradeLog.length], [true, true, 4]);
    eq('#XF5 같은 사진을 다시 — 「같음」 · 바꾸지 않음', [T.planTradeFix(fx.next, groupsOf(photo), { today: TODAY }).rows.map(r => r.status), T.applyTradeFix(fx.next, groupsOf(photo), { today: TODAY }).next === fx.next], [['same'], true]);
    eq('#XF6 기록이 없던 날 = 「새로 기록」', T.planTradeFix(us0, groupsOf('매매 | 2026-11-24 | GPIQ | GPIQ | 매수 | 4 | 52'), { today: TODAY }).rows.map(r => r.status), ['add']);
    const handAcct = { ...us0, holdingSnapshots: [...us0.holdingSnapshots, { date: '2026-11-20', kind: 'manual', items: U.snapshotItemsFromPortfolio(usLive()), trades: [{ k: 'stock|c:GPIQ', side: 'buy', qty: 10, price: 50, src: 'hand' }] }] };
    eq('#XF7 ⚠️ 그날 보유 기록에 넣은 매매가 있는 종목은 정정하지 않음(hand)', [T.planTradeFix(handAcct, groupsOf(photo), { today: TODAY }).rows.map(r => r.status), T.applyTradeFix(handAcct, groupsOf(photo), { today: TODAY }).next === handAcct], [['hand'], true]);
    eq('#XF8 체결가 없는 매수가 섞이면 그 묶음은 정정하지 않음 · 계좌에 없는 종목·오늘 뒤·날짜 없음은 줄만',
      T.planTradeFix(us0, groupsOf(['매매 | 2026-11-20 | GPIQ | GPIQ | 매수 | 12 | -', '매매 | 2026-11-20 | GPIQ | GPIQ | 매도 | 3 | 51', '매매 | 2026-11-20 | SCHD | SCHD | 매수 | 1 | 27', '매매 | 2026-12-30 | QQQI | QQQI | 매수 | 1 | 50'].join('\n')), { today: TODAY }).rows.map(r => r.status).sort(),
      ['future', 'noitem', 'noprice'].sort());
    // #XF10 최신 사진 우선 — 기록에 사진 시각(shot)을 남기고, 더 늦게 찍은 사진의 기록은 옛 사진으로 덮지 않는다
    const late = T.applyTradeFix(us0, groupsOf(photo), { today: TODAY, shot: '2026-11-25T10:00:00.000Z' }).next;
    ok('#XF10 정정한 기록에 사진 시각(shot)', late.tradeLog.filter(e => e.d === '2026-11-20' && e.code === 'GPIQ').every(e => e.shot === '2026-11-25T10:00:00.000Z'));
    const oldPhoto = '매매 | 2026-11-20 | GPIQ | GPIQ | 매수 | 10 | 50';
    eq('#XF11 더 일찍 찍은 사진 = 「더 최신 사진으로 기록됨」 · 안 바꿈 / 더 늦게 찍은 사진 = 정정',
      [T.planTradeFix(late, groupsOf(oldPhoto), { today: TODAY, shot: '2026-11-24T00:00:00.000Z' }).rows.map(r => r.status), T.applyTradeFix(late, groupsOf(oldPhoto), { today: TODAY, shot: '2026-11-24T00:00:00.000Z' }).next === late,
        T.planTradeFix(late, groupsOf(oldPhoto), { today: TODAY, shot: '2026-11-26T00:00:00.000Z' }).rows.map(r => r.status)],
      [['newer'], true, ['fix']]);
    eq('#XF12 사진 시각 = 파일 시각 가운데 가장 늦은 것 · 없거나 먼 미래면 지금', [T.photoShotOf([Date.UTC(2026, 10, 20), Date.UTC(2026, 10, 22)], Date.UTC(2026, 10, 26)), T.photoShotOf([], Date.UTC(2026, 10, 26)), T.photoShotOf([Date.UTC(2027, 0, 1)], Date.UTC(2026, 10, 26))],
      ['2026-11-22T00:00:00.000Z', '2026-11-26T00:00:00.000Z', '2026-11-26T00:00:00.000Z']);
    eq('#XF13 더하기(runTradePhoto)도 사진 시각을 남긴다', T.runTradePhoto(us0, groupsOf('매매 | 2026-11-24 | GPIQ | GPIQ | 매수 | 4 | 52'), { today: TODAY, shot: '2026-11-25T00:00:00.000Z' }).next.tradeLog.slice(-1)[0].shot, '2026-11-25T00:00:00.000Z');
    // #XF14 사진에 없는 기록은 지움(사용자 요청 2026-12-18) — 사진 기간(첫 날~끝 날) 안 · 사진이 한 종목뿐이면 그 종목만
    const two = ['매매 | 2026-11-20 | GPIQ | GPIQ | 매수 | 10 | 50', '매매 | 2026-11-20 | GPIQ | GPIQ | 매도 | 3 | 51', '매매 | 2026-11-22 | GPIQ | GPIQ | 매수 | 1 | 50'].join('\n');
    const dp = T.planTradeFix(us0, groupsOf(two), { today: TODAY });
    eq('#XF14 한 종목 사진 — 기간 안(11/21) GPIQ 기록 「지움」 · QQQI는 그대로', [dp.changes, dp.rows.map(r => [r.d, r.code, r.status])],
      [2, [['2026-11-20', 'GPIQ', 'same'], ['2026-11-21', 'GPIQ', 'drop'], ['2026-11-22', 'GPIQ', 'add']]]);
    eq('#XF15 정정 뒤 — 11/21 GPIQ 없어짐 · QQQI 그대로', rows(T.applyTradeFix(us0, groupsOf(two), { today: TODAY }).next),
      [['2026-11-20', 'GPIQ', 'buy', 10], ['2026-11-20', 'GPIQ', 'sell', 3], ['2026-11-20', 'QQQI', 'buy', 7], ['2026-11-22', 'GPIQ', 'buy', 1]].sort((a, b) => String(a).localeCompare(String(b))));
    const mix = ['매매 | 2026-11-20 | GPIQ | GPIQ | 매수 | 10 | 50', '매매 | 2026-11-20 | GPIQ | GPIQ | 매도 | 3 | 51', '매매 | 2026-11-21 | QQQI | QQQI | 매수 | 2 | 50'].join('\n');
    eq('#XF16 여러 종목 사진 — 기간 안 모든 종목에서 사진에 없는 것 「지움」 · 기간 밖(11/24)은 그대로',
      T.planTradeFix({ ...us0, tradeLog: [...us0.tradeLog, ent('a5', '2026-11-24', 'QQQI', 'buy', 1, 50)] }, groupsOf(mix), { today: TODAY }).rows.map(r => [r.d, r.code, r.status]),
      [['2026-11-20', 'GPIQ', 'same'], ['2026-11-20', 'QQQI', 'drop'], ['2026-11-21', 'GPIQ', 'drop'], ['2026-11-21', 'QQQI', 'add']]);
    const handDrop = { ...us0, holdingSnapshots: [...us0.holdingSnapshots, { date: '2026-11-21', kind: 'manual', items: U.snapshotItemsFromPortfolio(usLive()), trades: [{ k: 'stock|c:GPIQ', side: 'buy', qty: 5, price: 50.5, src: 'hand' }] }] };
    const lateLog = { ...us0, tradeLog: us0.tradeLog.map(e => e.id === 'a3' ? { ...e, shot: '2026-11-30T00:00:00.000Z' } : e) };
    eq('#XF17 지울 기록도 — 보유 기록 매매 있는 날(hand)·더 늦게 찍은 사진의 기록(newer)은 지우지 않음',
      [T.planTradeFix(handDrop, groupsOf(two), { today: TODAY }).rows.find(r => r.d === '2026-11-21').status,
        T.planTradeFix(lateLog, groupsOf(two), { today: TODAY, shot: '2026-11-25T00:00:00.000Z' }).rows.find(r => r.d === '2026-11-21').status],
      ['hand', 'newer']);
    const u = T.tradePhotoUndo(us0);
    eq('#XF9 되돌리기 = 정정 전 매매 내역 그대로', T.undoTradePhoto(fx.next, u).tradeLog, us0.tradeLog);
  }
}

console.log('\n── 파트② 배선 (소스 텍스트 가드) ──');
const tp = stripComments(read('src/tradePhoto.ts'));
const win = stripComments(read('src/components/TradePhotoSync.tsx'));
const hp = stripComments(read('src/components/HistoryPanel.tsx'));
const app = stripComments(read('src/App.tsx'));
const bt = stripComments(read('src/backdatedTrade.ts'));
const cw = read('src/components/CardWindow.tsx');
const pkg = JSON.parse(read('package.json'));
const importsOf = (s) => [...s.matchAll(/^\s*import\s[^;]*?from\s*'([^']+)'/gm)].map(m => m[1]);
eq('#W1 tradePhoto.ts는 세 모듈만(.ts 확장자 — 검증이 직접 import · holdingsPhoto는 import 0인 etfBrand.ts만 부름)', importsOf(tp), ['./utils.ts', './backdatedTrade.ts', './holdingsPhoto.ts']);
ok('#W2 ⚠️ 사진 매매는 매매 내역(tradeLog)에만 — 지난 날짜 매매(planBackdatedTrade·applyBackdatedTrade)를 부르지 않는다', !/planBackdatedTrade|applyBackdatedTrade/.test(tp) && /tradeLog: \[\.\.\.\(Array\.isArray\(p0\?\.tradeLog\)/.test(tp) && /src: 'photo'/.test(tp));
ok('#W3 그날 기록에 매매를 남긴다(trades — 두 번 넣기 막기)', /trades: \[\.\.\.prevTrades, rec\]/.test(bt) && /trades: \[rec\]/.test(bt));
ok('#W4 창이 tradePhoto 함수를 import', /import\s*\{[^}]*parseTradeText[^}]*groupTrades[^}]*runTradePhoto[^}]*tradePhotoUndo[^}]*undoTradePhoto[^}]*\}\s*from\s*'\.\.\/tradePhoto'/.test(win));
ok('#W5 /api/holdings-photo 에 kind trades로 보낸다 · 그 밖의 fetch는 PC 우편함(/api/pc-ask)뿐(화면은 AI를 직접 부르지 않는다)', /fetch\('\/api\/holdings-photo'/.test(win) && /kind: 'trades'/.test(win)
  && (win.match(/fetch\(/g) || []).length === (win.match(/fetch\('\/api\/holdings-photo'/g) || []).length + (win.match(/fetch\('\/api\/pc-ask'/g) || []).length);
ok('#W6 끝까지 받은 답만 넣는다(st.done)', /if \(st\.error \|\| !st\.done\)/.test(win) && win.indexOf('!st.done') < win.indexOf('runTradePhoto(acct'));
ok('#W7 적용은 앱 탭의 최신 계좌 위에서 다시 계산(patchAccount 안에서 runTradePhoto)', /patchAccount\(p => runTradePhoto\(p, groups,/.test(win));
ok('#W8 추이 머리줄 카메라 버튼(prop이 있을 때만)', /import \{[^}]*Camera[^}]*\} from 'lucide-react'/.test(hp) && /\{onOpenTradePhoto && \(/.test(hp) && /onClick=\{onOpenTradePhoto\}/.test(hp));
ok('#W9 App이 창을 붙이고 버튼을 넘긴다(간편·마통 계좌 제외)', /import TradePhotoSync from '\.\/components\/TradePhotoSync'/.test(app) && /<TradePhotoSync[\s\S]{0,400}patchAccount=/.test(app) && /onOpenTradePhoto=\{\['simple', 'matong'\]\.includes\(activePortfolioAccountType\) \? undefined : \(\) => setTradePhotoPid\(activePortfolioId\)\}/.test(app));
ok('#W10 카드 별도 창에는 버튼 없음(onOpenTradePhoto 미전달)', !/onOpenTradePhoto/.test(cw));
ok('#W12 관리자도 내 키 칸이 보이고 내 키를 먼저 보낸다(사이트 키가 없을 때 막히지 않게) — 관리자 접속 중만 숨김',
  /if \(!keyApi \|\| viewingAs\) \{/.test(win) && /\{viewingAs \? \(/.test(win) && /if \(keyState\.key\) headers\['X-Gemini-Key'\] = keyState\.key/.test(win));
ok('#W13 구독 AI 길 = 부탁 글 복사(tradeAskPrompt) + Gemini·Claude 열기(aiHandById) + 붙여넣기 → 같은 applyText → runTradePhoto',
  /import \{[^}]*tradeAskPrompt[^}]*\} from '\.\.\/tradePhoto'/.test(win) && /import \{ aiHandById \} from '\.\.\/aiProviders'/.test(win)
  && /applyText\(pasteText,/.test(win) && /applyText\(st\.text,/.test(win) && /const applyText = [\s\S]{0,700}runTradePhoto\(acct, groups/.test(win));
ok('#W14 키·한도 오류에서 무료 키 받는 법과 구독 AI 길을 함께 보여 준다(nokey 포함)', /\['needkey', 'nokey', 'badkey', 'credit', 'quota0', 'rate', 'rate1m'\]\.includes\(run\.code\)/.test(win) && /setShowSub\(true\)/.test(win));
ok('#W15 내 PC의 Claude로 읽기 — pcAsk 도구 import · 사진은 target claude + imgs · 한도 PC_PHOTO_N/CHARS · 답은 같은 applyText · 관리자 접속 중 숨김',
  /import \{[^}]*pcWaitText[^}]*pcPhotoAddendum[^}]*PC_PHOTO_N[^}]*PC_PHOTO_CHARS[^}]*\} from '\.\.\/pcAsk'/.test(win)
  && /op: 'ask', target: 'claude', prompt, imgs/.test(win) && /Math\.min\(photoBudget\(files\.length\), PC_PHOTO_CHARS\)/.test(win)
  && /applyText\(text, job0\.n,/.test(win) && /\{isAdmin && !viewingAs && \(\s*<div className="rounded-lg border border-emerald/.test(win));
ok('#W16 PC 읽기는 관리자만 — 칸(isAdmin) · 상태 조회도 관리자만 · 서버도 403(사진 든 질문)',
  /if \(!open \|\| viewingAs \|\| !isAdmin\) return;\s*let alive = true;\s*fetch\('\/api\/pc-ask'/.test(win)
  && /const isAdmin = email\.toLowerCase\(\) === ADMIN_EMAIL\.toLowerCase\(\);/.test(stripComments(read('api/pc-ask.ts')))
  && /c\.imgs\.length > 0 && !isAdmin\) return json\(403/.test(stripComments(read('api/pc-ask.ts'))));
ok('#W17 맨 위 = 프로그램 읽기(사진 올리기) · AI 방법(내 AI·Gemini 키·내 PC)은 「AI로 읽기·검수」 접힘 안 — 무료 AI 목록(PHOTO_AI_IDS) · 휴대폰 공유(share는 await 전)',
  /const \[showAi, setShowAi\] = useState\(false\)/.test(win) && /\{showAi && \(\s*<div[^>]*>\s*\{subSection\}/.test(win)
  && win.indexOf('onChange={readByOcr}') < win.indexOf('{showAi && (') && /PHOTO_AI_IDS\.map\(id =>/.test(win)
  && /const share = photoShareData\(navigator, sharePhotos, prompt\);\s*let sharing = null;\s*if \(share\) \{ try \{ sharing = navigator\.share\(share\.data\)/.test(win));
{
  const mv = stripComments(read('src/components/MobileView.tsx'));
  const mat = stripComments(read('src/components/MobileAcctTrades.tsx'));
  const hps = stripComments(read('src/components/HoldingsPhotoSync.tsx'));
  const per = stripComments(read('src/components/PhotoExtraResult.tsx'));
  const tfr = stripComments(read('src/components/TradeFixResult.tsx'));
  ok('#W18 사진대로 정정 — 해외 계좌 기본(토글) · 미리 보기(fixask: planTradeFix + 사진 시각 shot) → 「정정」(confirmFix)만 patchAccount(applyTradeFix) · 되돌리기',
    /import \{[^}]*planTradeFix[^}]*applyTradeFix[^}]*photoShotOf[^}]*\} from '\.\.\/tradePhoto'/.test(win) && /import TradeFixResult from '\.\/TradeFixResult'/.test(win)
    && /useEffect\(\(\) => \{ if \(open\) setFixMode\(account\?\.accountType === 'overseas'\); \}, \[open\]\)/.test(win)
    && /\{isUsd && \(\s*<div className="inline-flex rounded-lg/.test(win)
    && /if \(fixRef\.current\) \{\s*if \(acct\) setRun\(\{ phase: 'fixask', n, groups, shot: shotRef\.current, plan: planTradeFix\(acct, groups, \{ today, shot: shotRef\.current \}\)/.test(win)
    && /if \(fixRef\.current\) \{\s*setRun\(\{ phase: 'fixask', n, groups: tp\.apply, shot: shotRef\.current, plan: planTradeFix\(acct, tp\.apply, \{ today, shot: shotRef\.current \}\)/.test(win)
    && (win.match(/shotRef\.current = photoShotOf\(add\.map\(f => f\.lastModified\)\)/g) || []).length === 2
    && (win.match(/applyTradeFix\(/g) || []).length === 1 && /const confirmFix = [\s\S]{0,700}patchAccount\(p => applyTradeFix\(p, groups, \{ today, shot \}\)\.next\)/.test(win)
    && /onFix=\{patchAccount \? confirmFix : null\}/.test(win));
  ok('#W19 휴대폰 해외 계좌 「매매내역」 카메라 → 주문내역 사진 창(해외 = 사진대로 정정이 기본)',
    /onTradePhotoFix=\{\(pid\) => setTradePhotoPid\(pid\)\}/.test(app)
    && /onFixPhoto=\{onTradePhotoFix && acctPf\.accountType === 'overseas' \?/.test(mv) && /\{onFixPhoto && <button[^>]*onClick=\{onFixPhoto\}/.test(mat) && /import \{[^}]*Camera[^}]*\} from 'lucide-react'/.test(mat));
  ok('#W20 ⚠️ 사진 맞추기 창(휴대폰 카메라) — 해외 계좌 주문내역은 바로 넣지 않고 정정 미리 보기(ex.fix) · 「정정」을 누를 때만 applyTradeFix · 국내는 그대로 runTradePhoto',
    /import \{[^}]*planTradeFix[^}]*applyTradeFix[^}]*photoShotOf[^}]*\} from '\.\.\/tradePhoto'/.test(hps)
    && /if \(usd\) \{\s*const shot = photoShotOf\(others\.filter\(o => o\.trades\)\.map\(o => o\.ms\)\);\s*ex\.fix = \{ groups: tp\.apply, shot, plan: planTradeFix\(acct, tp\.apply, \{ today, shot \}\)/.test(hps)
    && /\} else \{\s*let undo = null;\s*if \(tp\.out\.applied > 0 && patchAccount\) \{/.test(hps)
    && (hps.match(/applyTradeFix\(/g) || []).length === 1 && /const confirmTradeFix = [\s\S]{0,700}patchAccount\(p => applyTradeFix\(p, f\.groups, \{ today, shot: f\.shot \}\)\.next\)/.test(hps)
    && /ms: p\.file && p\.file\.lastModified/.test(hps) && /onFixTrade=\{patchAccount \? confirmTradeFix : null\}/.test(hps)
    && /import TradeFixResult from '\.\/TradeFixResult'/.test(per) && /<TradeFixResult plan=\{ex\.fix\.plan\}/.test(per)
    && !/fetch\(|patchAccount|localStorage/.test(tfr));
}
ok('#W11 package.json에 verify:trade-photo 등록', pkg.scripts['verify:trade-photo'] === 'node scripts/verify-trade-photo.mjs');

console.log(`\n  총 ${pass + fail}건 — 통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
