#!/usr/bin/env node
// 휴대폰 화면 검증 — 사용자 확정 2026-11-27(미래에셋 MY자산 구조 참고 시안) · 2026-11-28 화면 폭과 상관없이 기본(PC 화면은 고를 때만).
//   src/mobileView.ts 를 직접 import한다(미러 금지). 런타임이 .ts를 못 읽으면 단위 검사만 건너뛴다.
//   ⚠️ 휴대폰 화면은 '모양만' 다르다 — PC 본문을 그대로 마운트한 채 위에 덮고, 같은 App 상태·핸들러만 쓴다.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name}`); } };
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

let M = null;
try { M = await import(pathToFileURL(join(ROOT, 'src/mobileView.ts')).href); }
catch (e) {
  const unsupported = e && (e.code === 'ERR_UNKNOWN_FILE_EXTENSION' || /Unknown file extension/.test(String(e.message)));
  if (unsupported) console.log('  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 단위 검사를 건너뜁니다.');
  else { fail++; console.log(`  ✗ src/mobileView.ts 를 불러오지 못했습니다 — ${e && (e.code || e.message)}`); }
}

const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };

console.log('\n── 파트① 배경·PC 화면 보기 ──');
if (M) {
  const s = mem();
  ok('#T1 기본은 시스템 연동', M.readMobileTheme(s) === 'system' && M.readMobileTheme(null) === 'system');
  M.writeMobileTheme(s, 'beige');
  ok('#T2 고른 배경을 이 기기에 저장', M.readMobileTheme(s) === 'beige');
  M.writeMobileTheme(s, 'system');
  ok('#T3 시스템 연동을 고르면 저장 칸을 지운다(기본값)', !s.m.has(M.MOBILE_THEME_KEY));
  s.setItem(M.MOBILE_THEME_KEY, 'pink');
  ok('#T4 모르는 값은 시스템 연동', M.readMobileTheme(s) === 'system');
  ok('#T5 시스템 연동 = 다크면 블랙, 라이트면 밝은 베이지', M.resolveMobileTheme('system', true) === 'black' && M.resolveMobileTheme('system', false) === 'beige');
  ok('#T6 고른 배경은 휴대폰 설정과 무관', M.resolveMobileTheme('beige', true) === 'beige' && M.resolveMobileTheme('black', false) === 'black' && M.resolveMobileTheme('navy', false) === 'navy');
  ok('#T7 고르기 목록 = 시스템·블랙·밝은 베이지·남색, 기본은 시스템 하나', M.MOBILE_THEME_OPTIONS.map(o => o.key).join() === 'system,black,beige,navy' && M.MOBILE_THEME_OPTIONS.filter(o => o.isDefault).map(o => o.key).join() === 'system');
  ok('#T8 배경마다 같은 색 이름을 모두 가진다', ['black', 'beige', 'navy'].every(k => ['bg', 'card', 'text', 'sub', 'up', 'down', 'line', 'sheet', 'overlay'].every(c => typeof M.MOBILE_THEMES[k][c] === 'string')));
  const ss = mem();
  ok('#P1 PC 화면 보기 기본 꺼짐', M.readPcView(ss) === false);
  M.writePcView(ss, true);
  ok('#P2 PC 화면 보기 켬/끔', M.readPcView(ss) === true && (M.writePcView(ss, false), M.readPcView(ss) === false));
  ok('#P3 화면 폭과 상관없이 휴대폰 화면이 기본 — PC 화면은 고른 탭만(사용자 확정 2026-11-28)', M.isMobileViewOn(false) === true && M.isMobileViewOn(true) === false);
  ok('#P4 넓은 화면은 가운데 한 줄(최대 폭) · 좁은 화면 기준 768px 미만(돌아가기 단추 모양만)', M.MOBILE_COL_MAX >= 360 && M.MOBILE_COL_MAX <= 720 && M.MOBILE_QUERY === '(max-width: 767px)');
  ok('#P5 덮개 z는 PIN 창(500)·사진 맞추기(1000)보다 아래, PC 고정 메뉴(100)보다 위', M.MOBILE_Z > 100 && M.MOBILE_Z < 300);
  // 종목 차트 이동평균선 설정(사용자 영상 2026-12-03 — M-STOCK 「주가이동평균」: 켜기 · 기간 · 굵기 · 색 · 초기화) — 이 기기 저장소 한 칸
  const ms = mem();
  const D = M.MOBILE_MA_DEFAULT;
  ok('#MA1 기본 = 5·20·60·100·200 켬 + 250 끔 · 굵기 1 · 색 0~5', D.map((l) => `${l.on ? 1 : 0}${l.n}w${l.w}c${l.color}`).join() === '15w1c0,120w1c1,160w1c2,1100w1c3,1200w1c4,0250w1c5'
    && M.sameMobileMa(M.readMobileMa(ms), D) && M.sameMobileMa(M.readMobileMa(null), D));
  const mine = D.map((l, i) => (i === 0 ? { ...l, on: false } : i === 1 ? { ...l, n: 33, w: 3, color: 8 } : l));
  M.writeMobileMa(ms, mine);
  ok('#MA2 바꾼 설정을 이 기기에 저장·읽기', ms.m.has(M.MOBILE_MA_KEY) && M.sameMobileMa(M.readMobileMa(ms), mine) && M.MOBILE_MA_KEY === 'assPage:mobileChartMa:v1');
  M.writeMobileMa(ms, D);
  ok('#MA3 초기화(기본값)면 저장 칸을 지운다', !ms.m.has(M.MOBILE_MA_KEY));
  ms.setItem(M.MOBILE_MA_KEY, '{망가짐');
  const bad = M.normalizeMobileMa([{ on: false, n: '7', w: 3, color: 9 }, { n: 0 }, null, { color: 99 }, { n: 9999 }, { w: 7 }, { n: 5 }]);
  ok('#MA4 망가진 값은 칸마다 기본값 · 기간 1~500 · 줄 6개',
    M.sameMobileMa(M.readMobileMa(ms), D) && bad.length === 6 && bad[0].on === false && bad[0].n === 7 && bad[0].w === 3 && bad[0].color === 9
    && bad[1].n === 20 && bad[2].n === 60 && bad[3].color === 3 && bad[4].n === M.MOBILE_MA_MAX && bad[5].w === 1 && M.clampMaPeriod('abc', 12) === 12 && M.clampMaPeriod('0', 12) === 12 && M.clampMaPeriod('12.7', 5) === 13);
  ok('#MA5 굵기 1·2·3 → 선 굵기 · 색은 배경(어두움/밝음)에 맞춰', M.maStrokeWidth(1) < M.maStrokeWidth(2) && M.maStrokeWidth(2) < M.maStrokeWidth(3)
    && M.maColorOf({ color: 0 }, 'dark') === M.MOBILE_MA_COLORS[0][0] && M.maColorOf({ color: 0 }, 'light') === M.MOBILE_MA_COLORS[0][1] && M.MOBILE_MA_COLORS.length >= 6);
}

console.log('\n── 파트② 숫자 모양 ──');
if (M) {
  ok('#F1 원 단위 쉼표', M.fmtWon(1234567.4) === '1,234,567' && M.fmtWon('1,000') === '1,000' && M.fmtWon(null) === '0');
  ok('#F2 부호', M.fmtSigned(1500) === '+1,500' && M.fmtSigned(-1500) === '-1,500' && M.fmtSigned(0) === '0' && M.fmtSigned(-0.2) === '0');
  ok('#F3 수익률 두 자리·부호', M.fmtPct(2.289) === '+2.29' && M.fmtPct(-14.87) === '-14.87' && M.fmtPct(0) === '0.00' && M.fmtPct(-0.001) === '0.00');
  ok('#F4 달러(빼기는 $ 앞)', M.fmtUsd(1228.4) === '$1,228.40' && M.fmtUsd(-17.9) === '-$17.90');
  ok('#F5 색 방향 = 빨강 오름 / 파랑 내림', M.toneOf(1) === 'up' && M.toneOf(-1) === 'down' && M.toneOf(0) === 'flat');
  ok('#F6 날짜 짧게', M.shortDate('2026-11-27') === '11/27' && M.shortDate('') === '');
}

console.log('\n── 파트③ 대시보드 계좌 목록 ──');
if (M) {
  const portfolios = [
    { id: 'a', accountType: 'dc-irp', name: '퇴직' }, { id: 'b', accountType: 'isa' }, { id: 'c', accountType: 'simple' },
    { id: 'd', accountType: 'matong' }, { id: 'e', accountType: 'gold' }, { id: 'x', accountType: 'portfolio', deletedAt: '2026-11-01' },
    { id: 't', accountType: 'portfolio', isTest: true },
  ];
  const sums = [
    { id: 'd', name: '마통', currentEval: 100, principal: 100, returnRate: 0, accountType: 'matong' },
    { id: 'a', name: '퇴직', currentEval: 600, principal: 500, returnRate: 20, accountType: 'portfolio' },
    { id: 'b', name: 'ISA', currentEval: 300, principal: 400, returnRate: -25, accountType: 'portfolio' },
    { id: 'x', name: '삭제', currentEval: 50, principal: 50, returnRate: 0, accountType: 'portfolio', deletedAt: '2026-11-01' },
    { id: 'c', name: '비상금', currentEval: 100, principal: 100, returnRate: 0, accountType: 'simple' },
    { id: 'e', name: '금', currentEval: 0, principal: 0, returnRate: 0, accountType: 'portfolio' },
    { id: 't', name: '테스트', currentEval: 10, principal: 10, returnRate: 0, accountType: 'portfolio', isTest: true },
  ];
  const rows = M.mobileAccountList(portfolios, sums, 1100);
  ok('#A1 삭제 계좌는 안 보인다', !rows.some(r => r.id === 'x'));
  ok('#A2 마통은 맨 아래(PC 통합 표와 같은 차례)', rows[rows.length - 1].id === 'd' && rows[0].id === 'a');
  ok('#A3 종류는 portfolios에서 읽는다(summary는 portfolio로 뭉침)', rows.find(r => r.id === 'a').type === 'dc-irp' && rows.find(r => r.id === 'e').type === 'gold' && rows.find(r => r.id === 'b').badge === 'ISA');
  ok('#A4 수익 = 총자산 − 투자원금(PC 통합 표와 같은 값)', rows.find(r => r.id === 'b').profit === -100 && rows.find(r => r.id === 'a').rate === 20);
  ok('#A5 비중 = 총자산 ÷ 전체 총자산', Math.abs(rows.find(r => r.id === 'a').weight - 600 / 1100 * 100) < 1e-9);
  ok('#A6 TEST 계좌는 비중 없음(합계 제외)', rows.find(r => r.id === 't').weight === null && rows.find(r => r.id === 't').isTest);
  ok('#A7 직접입력·마통은 눌러 열지 않는다(PC 계좌 탭과 같은 규칙)', !rows.find(r => r.id === 'c').canOpen && !rows.find(r => r.id === 'd').canOpen && rows.find(r => r.id === 'a').canOpen);
}

console.log('\n── 파트④ 계좌 잔고 표 ──');
if (M) {
  const calc = [
    { id: 1, type: 'stock', name: 'TIGER 미국S&P500', code: '360750', quantity: '820', purchasePrice: 19480, currentPrice: 21935, investAmount: 15973600, evalAmount: 17986700, profit: 2013100, returnRate: 12.6, evalRatio: 40, changeRate: 0.84 },
    { id: 2, type: 'deposit', depositAmount: 500, evalAmount: 500, investAmount: 500 },
    { id: 3, type: 'fund', name: '어떤 펀드', investAmount: 1000, evalAmount: 1100, profit: 100, returnRate: 10, evalRatio: 5 },
    { id: 4, type: 'stock', name: '', code: '', quantity: '', evalAmount: 0, investAmount: 0 },
    { id: 5, type: 'deposit', depositAmount: 300, evalAmount: 300, investAmount: 300 },
    { id: 6, type: 'stock', name: '현금', isManualCash: true, investAmount: 700, evalAmount: 700, profit: 0, returnRate: 0, evalRatio: 2, quantity: 1 },
  ];
  const d = M.mobileHoldingRows(calc, 'isa');
  ok('#H1 예수금 행들은 합쳐 맨 아래 한 줄', d.depositEval === 800 && !d.rows.some(r => r.kind === 'deposit'));
  ok('#H2 빈 행은 뺀다', d.rows.length === 3);
  ok('#H3 값은 PC 종목 표(calcPortfolio) 그대로', d.rows[0].evalAmount === 17986700 && d.rows[0].invest === 15973600 && d.rows[0].profit === 2013100 && d.rows[0].weight === 40);
  ok('#H4 종류 구분(주식·펀드·현금)', d.rows.map(r => r.kind).join() === 'stock,fund,cash');
  ok('#H5 매입·평가 합계는 예수금 제외', d.holdInvest === 15973600 + 1000 + 700 && d.holdEval === 17986700 + 1100 + 700);
  ok('#H6 오늘 손익 = 평가 × 등락률 ÷ (100 + 등락률)', Math.abs(d.rows[0].today - 17986700 * 0.84 / 100.84) < 1e-6 && d.hasChange);
  ok('#H7 등락률이 없으면 오늘 손익 줄을 숨긴다', M.mobileHoldingRows([calc[2]], 'isa').hasChange === false);
  ok('#H8 단위: 금현물 g · 해외는 달러 표시', M.mobileHoldingRows([calc[0]], 'gold').rows[0].unit === 'g' && M.mobileHoldingRows([calc[0]], 'overseas').rows[0].usd === true && d.rows[0].usd === false);
  const noPp = { id: 9, type: 'stock', name: 'TIGER 머니마켓액티브', code: '488770', quantity: '64', purchasePrice: '', currentPrice: 102000, investAmount: 6650880, evalAmount: 6528000, profit: -122880, returnRate: -1.85, evalRatio: 7.5 };
  const stalePp = { ...noPp, purchasePrice: 28460, investAmount: 10409848, quantity: 300 };
  ok('#H9 평균단가 = PC 구매단가(국내 = 투자금액 ÷ 수량 반올림 · purchasePrice 무시)', M.mobileHoldingRows([noPp], 'isa').rows[0].avg === 103920 && M.mobileHoldingRows([stalePp], 'isa').rows[0].avg === Math.round(10409848 / 300));
  ok('#H10 해외 평균단가 = 저장된 달러 단가', M.mobileHoldingRows([{ ...noPp, purchasePrice: 182.4, quantity: 20, investAmount: 5052480 }], 'overseas').rows[0].avg === 182.4);
  // 수량 0인 종목 줄 밀어서 지우기(사용자 요청 2026-12-17)
  ok('#SW1 수량 0인 주식 줄만 밀어서 지울 수 있다', M.swipeDeletable({ kind: 'stock', qty: 0 }) && !M.swipeDeletable({ kind: 'stock', qty: 64 }) && !M.swipeDeletable({ kind: 'fund', qty: 0 }) && !M.swipeDeletable({ kind: 'cash', qty: 0 }) && !M.swipeDeletable(null));
  ok('#SW2 절반 넘게 밀면 열림 · 덜 밀거나 오른쪽으로 밀면 닫힘', M.swipeSettle(-60, false) && !M.swipeSettle(-30, false) && !M.swipeSettle(60, true) && M.swipeSettle(-10, true));
  {
    const mvSw = read('src/components/MobileView.tsx').replace(/\r\n/g, '\n');
    const appSw = read('src/App.tsx').replace(/\r\n/g, '\n');
    ok('#SW3 삭제 단추 → onDeleteItem(활성 계좌) → App handleDeleteStock(PC와 같은 확인 창·삭제)', /data-swipe-del/.test(mvSw) && /onDeleteItem\?\.\(activePortfolioId, r\.id\)/.test(mvSw) && /swipeDeletable, swipeSettle, SWIPE_DEL_W/.test(mvSw) && /onDeleteItem=\{\(pid, id\) => \(pid === activePortfolioId \? handleDeleteStock\(id\) : null\)\}/.test(appSw));
  }
  // 해외 예수금 = 달러 예수금(달러 그대로) · 원화 예수금(있을 때만) — 원화로 바꿔 더하지 않는다(사용자 확정 2026-12-04 — 사진: $1,533.66 · 10원)
  const fxDep = { id: 7, type: 'deposit', depositAmount: 1533.66, depositAmountKrw: 10, evalAmount: 1533.66 * 1315.18 + 10, investAmount: 1533.66 * 1315.18 + 10 };
  const od = M.mobileHoldingRows([calc[0], fxDep], 'overseas');
  ok('#H11 해외 예수금 — 달러 1,533.66 · 원화 10 따로 · 총자산 셈의 합계(원화 환산)는 그대로',
    od.depositUsd === 1533.66 && od.depositKrw === 10 && Math.round(od.depositEval) === 2017049 && !('depositUsdEval' in od));
  ok('#H12 국내 계좌는 원화 예수금 칸을 읽지 않는다(한 줄 그대로)', d.depositUsd === 0 && d.depositKrw === 0
    && M.mobileHoldingRows([{ ...fxDep, depositAmount: 500, evalAmount: 500 }], 'isa').depositKrw === 0);
  const mvSrc = read('src/components/MobileView.tsx');
  ok('#H13 휴대폰 잔고 — 해외 계좌는 「달러 예수금」(달러 그대로) · 「원화 예수금」(원화가 있을 때만, 원) · 원화 환산 줄 없음 · 그 밖은 「예수금」 한 줄 · 요약 칸 예수금도 같은 글 · 달러도 금액 가리기',
    /\['달러 예수금', '달러', hideAmounts \? MASK : fmtUsd\(detail\.depositUsd\)\]/.test(mvSrc)
    && /\.\.\.\(detail\.depositKrw \? \[\['원화 예수금', '원화', `\$\{W\(detail\.depositKrw\)\}원`\]\] : \[\]\)/.test(mvSrc)
    && /: \[\['예수금', '원화', W\(detail\.depositEval\)\]\];/.test(mvSrc)
    && /\['예수금', depLines\.length \? depLines\.map\(x => x\[2\]\) : \[W\(0\)\]\]/.test(mvSrc)
    && /\{depLines\.map\(\(\[name, sub, text\]\) =>/.test(mvSrc) && !/원화 환산', detail/.test(mvSrc) && !/depositUsdEval/.test(mvSrc));
}

console.log('\n── 파트⑤ 보유종목 탭 ──');
if (M) {
  const ports = [
    { id: 'a', name: '퇴직', accountType: 'dc-irp', portfolio: [{ type: 'stock', name: 'KODEX 200', code: '069500' }, { type: 'deposit' }] },
    { id: 'b', name: '옛 이름', accountType: 'isa', portfolio: [{ type: 'stock', name: 'KODEX 200', code: '069500' }, { type: 'fund', name: '펀드A' }] },
    { id: 'g', name: '금', accountType: 'gold', portfolio: [{ type: 'stock', name: '금 99.99K', code: 'M04020000' }] },
    { id: 't', name: '테스트', isTest: true, accountType: 'isa', portfolio: [{ type: 'stock', name: 'KODEX 200' }] },
  ];
  const names = M.holdingAccountNames(ports, 'b', 'ISA 새 이름');
  ok('#M1 같은 종목은 계좌 이름을 모은다(활성 계좌는 지금 제목)', names['KODEX 200'].join() === '퇴직,ISA 새 이름');
  ok('#M2 금현물은 intHoldingsDonutData와 같은 이름(KRX 금현물)', names['KRX 금현물'].join() === '금');
  ok('#M3 TEST 계좌는 빼고(통합 비중과 같은 규칙)', !names['KODEX 200'].includes('테스트'));
  const merged = M.mobileMergedHoldings([
    { name: 'KODEX 200', value: 1200, cost: 1000, category: '국내주식', code: '069500' },
    { name: '예수금', value: 500, cost: 500, category: '예수금', code: '' },
    { name: '비상금', value: 300, cost: 300, category: '예수금', code: '' },
  ], names);
  ok('#M4 예수금 묶음은 종목 목록에서 빼고 맨 아래 합계 줄로', merged.length === 1 && merged[0].name === 'KODEX 200');
  ok('#M5 수익·수익률 = 평가 − 원가', merged[0].profit === 200 && Math.abs(merged[0].rate - 20) < 1e-9 && merged[0].accounts === '퇴직 · ISA 새 이름');
  // 보유종목 줄 펼친 칸(사용자 요청 2026-12-19 — 계좌 잔고 줄처럼 종목코드·전일대비·오늘 손익·차트)
  const qp = [
    { id: 'o', name: '해외', accountType: 'overseas', portfolio: [{ type: 'stock', name: 'GPIQ 이름', code: 'GPIQ', changeRate: 1.33, currentPrice: 52.5 }] },
    { id: 'k', name: 'ISA', accountType: 'isa', portfolio: [{ type: 'stock', name: 'KODEX 200', code: '069500', changeRate: '' }, { type: 'fund', name: '펀드A', code: 'F1', changeRate: 2 }] },
    { id: 'g', name: '금', accountType: 'gold', portfolio: [{ type: 'stock', name: '금', code: 'M04020000', changeRate: 1 }] },
    { id: 'c', name: '코인', accountType: 'crypto', portfolio: [{ type: 'stock', name: 'BTC', code: 'KRW-BTC', changeRate: 1 }] },
  ];
  const quotes = M.holdingQuotes(qp, 'k', [{ type: 'stock', name: 'KODEX 200', code: '069500', changeRate: -0.5, currentPrice: 40000 }]);
  ok('#M7 줄마다 코드·등락률·현재가 · 지금 계좌는 화면 행(시세가 가장 새것) · 해외는 us 표시', quotes['GPIQ 이름'].usd && quotes['GPIQ 이름'].chg === 1.33 && quotes['KODEX 200'].chg === -0.5 && quotes['KODEX 200'].price === 40000 && !quotes['KODEX 200'].usd);
  ok('#M8 펀드·금현물·코인은 차트 줄이 아니다', !quotes['펀드A'] && !quotes['금'] && !quotes['BTC']);
  const mq = M.mobileMergedHoldings([{ name: 'GPIQ 이름', value: 198488234, cost: 194028462, category: '해외', code: 'GPIQ' }, { name: '펀드A', value: 100, cost: 90, category: 'FUND', code: 'F1' }], {}, quotes);
  ok('#M9 오늘 손익 = 평가 × 등락률 ÷ (100 + 등락률) — 계좌 잔고 줄과 같은 식', mq[0].stock && mq[0].code === 'GPIQ' && mq[0].changeRate === 1.33 && Math.round(mq[0].today) === Math.round(198488234 * 1.33 / 101.33) && mq[0].cost === 194028462);
  ok('#M10 주식이 아닌 줄은 등락률·차트 없음', !mq[1].stock && mq[1].changeRate == null && mq[1].today === 0);
  const t1 = M.todayOf({ date: '2026-11-27', dodAbsChange: 1500, dodChange: 0.5 });
  const t2 = M.todayOf({ date: '2026-11-27', dodAbsChange: null, dodChange: null });
  ok('#M6 오늘의 수익 = PC 헤더 카드와 같은 행(intMonthlyHistory[0]) · 보류는 0으로 삼키지 않는다', !t1.held && t1.amount === 1500 && t2.held && M.todayOf(undefined).held);
}

console.log('\n── 파트⑤-2 리밸런싱 표(계좌 이름 옆 단추) ──');
let RP = null;
try { RP = await import(pathToFileURL(join(ROOT, 'src/rebalPreview.ts')).href); } catch (e) { if (!(e && (e.code === 'ERR_UNKNOWN_FILE_EXTENSION' || /Unknown file extension/.test(String(e.message))))) { fail++; console.log(`  ✗ src/rebalPreview.ts 를 불러오지 못했습니다 — ${e && (e.code || e.message)}`); } }
if (M && RP) {
  const data = [
    { id: 'a', type: 'stock', name: 'TIGER 미국S&P500', code: '360750', quantity: '705', currentPrice: 24265, action: 75, expEval: 780 * 24265 },
    { id: 'b', type: 'stock', name: 'TIME 미국나스닥', code: '426030', quantity: 671, currentPrice: '34,390', action: -20, expEval: 651 * 34390 },
    { id: 'c', type: 'fund', name: '펀드', quantity: 0, currentPrice: 0, action: 0, expEval: 500000 },
    { id: 'd', type: 'savings', name: '정기예금', quantity: '', currentPrice: 0, action: 0, expEval: 1000000, isSavings: true },
    { id: 'e', type: 'stock', name: '현금', isManualCash: true, quantity: 1, currentPrice: 0, action: 0, expEval: 300000 },
  ];
  const extra = { a: 5, b: -1, d: 9 };
  const rows = M.mobileRebalRows(data, extra, 'isa');
  ok('#R1 매매 수량 = action + 추가 수량(PC 표 totalAction과 같다)', rows[0].move === 80 && rows[1].move === -21);
  ok('#R2 예상 수량 = 현재 수량 + 매매', rows[0].expQty === 785 && rows[1].expQty === 650);
  ok('#R3 예상 투자금 = rebalanceData.expEval 그대로(PC 예상평가금)', rows[0].expEval === 780 * 24265 && rows[2].expEval === 500000);
  ok('#R4 예적금·수동 현금은 매매 대상 아님(추가 수량이 있어도 0)', rows[3].fixed && rows[3].move === 0 && rows[4].fixed && rows[4].move === 0);
  ok('#R5 단위: 펀드 좌 · 코인 개', rows[2].unit === '좌' && M.mobileRebalRows([data[0]], {}, 'crypto')[0].unit === '개' && M.mobileRebalRows([data[0]], {}, 'overseas')[0].usd);
  const sum = RP.rebalCashSummary({ rows: data, extraQty: extra, depositAmount: 2000000, settings: { mode: 'rebalance', amount: '1,000,000' } });
  const buy = 80 * 24265, sell = 21 * 34390;
  ok('#R6 매수·매도 금액 = Σ(action+추가)×현재가(쉼표 든 가격도 읽음)', sum.totalBuy === buy && sum.totalSell === sell);
  ok('#R7 잔액 = 예수금 + 적립금 + 매도 − 매수(리밸런싱은 예수금 전액)', sum.balance === 2000000 + 1000000 + sell - buy && sum.isLevelMode);
  const acc = RP.rebalCashSummary({ rows: data, extraQty: extra, depositAmount: 2000000, settings: { mode: 'accumulate', amount: 500000, useDepositAmount: 300000 } });
  ok('#R8 적립식은 쓸 예수금만(사용예수금) — PC 표와 같은 규칙', acc.depositForBuy === 300000 && acc.balance === 300000 + 500000 + sell - buy && !acc.isLevelMode);
  const over = RP.rebalCashSummary({ rows: [], depositAmount: 100, settings: { mode: 'accumulate', useDepositAmount: 999 } });
  ok('#R9 쓸 예수금은 예수금을 넘지 않는다', over.useDeposit === 100);
  ok('#R10 모드 글', M.rebalModeLabel('rebalance').includes('목표 비중') && M.rebalModeLabel('targetAmount').includes('목표 금액') && M.rebalModeLabel('accumulate').includes('적립식'));
}

console.log('\n── 파트⑥ 배선(소스) ──');
const app = read('src/App.tsx');
const mv = read('src/components/MobileView.tsx');
const hook = read('src/hooks/useMobileView.ts');
const css = read('src/index.css');
const hps = read('src/components/HoldingsPhotoSync.tsx');
ok('#W1 App이 MobileView·useMobileView·resolveMobileTheme을 import', /import MobileView from '\.\/components\/MobileView'/.test(app) && /import \{ useMobileView \} from '\.\/hooks\/useMobileView'/.test(app) && /import \{ resolveMobileTheme \} from '\.\/mobileView'/.test(app));
ok('#W2 휴대폰 화면은 덮개 — PC 본문(IntegratedDashboard·PortfolioTable)은 조건 없이 그대로 마운트', /\{mobile\.active && \(\s*<ErrorBoundary label="휴대폰 화면">/.test(app) && !/mobile\.active[^\n]*<IntegratedDashboard/.test(app) && !/!mobile\.active/.test(app));
ok('#W3 같은 핸들러: 대시보드 = goIntegratedDashboard · 계좌 = switchToPortfolioWithSnapshot · 사진 = setHoldPhotoPid', /onGoHome=\{goIntegratedDashboard\}/.test(app) && /onOpenAccount=\{switchToPortfolioWithSnapshot\}/.test(app) && /onPhotoSync=\{\(pid\) => setHoldPhotoPid\(pid\)\}/.test(app));
ok('#W4 숫자는 PC 계산값 그대로(portfolioSummaries·intTotals·intMonthlyHistory·totals)', /portfolioSummaries=\{portfolioSummaries\}/.test(app.slice(app.indexOf('<MobileView'))) && /activeTotals=\{totals\}/.test(app) && /intMonthlyHistory=\{intMonthlyHistory\}/.test(app.slice(app.indexOf('<MobileView'))));
ok('#W5 금액 보이기는 PIN 창(UnlockPinModal) — 숨기기만 바로', /const toggleHideAmountsMobile = \(\) => \{\s*if \(hideAmounts\) \{[\s\S]{0,200}setShowUnlockPinModal\(true\)[\s\S]{0,80}setHideAmounts\(true\)/.test(app));
ok('#W6 로그아웃은 PC와 같은 함수 하나(handleLogout)', /onLogout=\{handleLogout\}[\s\S]*onLogout=\{handleLogout\}/.test(app) && /const handleLogout = \(\) => \{[\s\S]{0,400}teardownCardWinsRef/.test(app));
ok('#W7 PC 화면으로 보기 → 「휴대폰 화면」 단추로 돌아온다(넓은 화면도) · 켜짐은 폭이 아니라 PC 보기 하나', /\{mobile\.pcView && \(/.test(app) && !/mobile\.narrow && mobile\.pcView/.test(app) && /mobile\.setPcView\(false\)/.test(app)
  && /active: isMobileViewOn\(pcView\)/.test(hook) && !/isMobileViewOn\(narrow/.test(hook));
ok('#W8 카메라 = lucide Camera 하나(글은 title·aria-label)', /import \{[^}]*\bCamera\b[^}]*\} from 'lucide-react'/.test(mv) && /aria-label="사진으로 맞추기" title="사진으로 맞추기"[^>]*><Camera size=\{23\} \/><\/button>/.test(mv) && !/ImagePlus/.test(mv));
ok('#W9 금현물 계좌는 카메라 없음(PC도 사진 맞추기 없음)', /activeAccountType !== 'gold'/.test(mv) && /a\.type !== 'gold'/.test(mv));
ok('#W10 배경을 고르면 창이 닫힌다', /onThemePref\(o\.key\); setSheet\(''\);/.test(mv));
ok('#W11 덮개가 떠 있는 동안 문서 스크롤 잠금 + 바탕색', /html\.mobile-view,\s*html\.mobile-view body \{ overflow: hidden;[^}]*background-color: var\(--mv-bg/.test(css) && /classList\.add\(MOBILE_HTML_CLASS\)/.test(mv) && /classList\.remove\(MOBILE_HTML_CLASS\)/.test(mv));
ok('#W12 뒤로 가기 = 계좌 → 대시보드(사이트를 떠나지 않음)', /window\.history\.pushState/.test(mv) && /addEventListener\('popstate'/.test(mv) && /removeEventListener\('popstate'/.test(mv));
ok('#W13 배경·PC 보기 저장은 브라우저 저장소 한 칸(Drive·STATE 아님)', /localStorage/.test(hook) && /sessionStorage/.test(hook) && !/saveDriveFile|saveAllToDrive/.test(mv + hook));
ok('#W14 사진 맞추기 창: 휴대폰은 아래 판, PC(sm 이상)는 종전 가운데 창', /flex items-end sm:items-center justify-center bg-black\/70 px-0 sm:px-3/.test(hps) && /rounded-t-2xl sm:rounded-2xl/.test(hps));
ok('#W15 휴대폰 화면은 숫자를 새로 계산하지 않는다(평가 = 수량×현재가 금지)', !/quantity\)?\s*\*\s*[^;\n]*currentPrice/.test(mv) && !/currentPrice[^;\n]*\*[^;\n]*quantity/.test(mv));

const rbp = read('src/components/RebalancingPanel.tsx');
ok('#W16 리밸런싱 매수·매도·잔액은 rebalCashSummary 하나(PC 표와 휴대폰이 같은 함수)',
  /import \{[^}]*\brebalCashSummary\b[^}]*\} from '\.\.\/rebalPreview'/.test(rbp) && /= rebalCashSummary\(\{ rows: rebalanceData, extraQty: rebalExtraQty, depositAmount: headerDepositAmount, settings \}\)/.test(rbp)
  && !/const headerTotalBuy = rebalanceData\.reduce/.test(rbp)
  && /import \{ rebalCashSummary \} from '\.\.\/rebalPreview'/.test(mv) && /rebalCashSummary\(\{ rows: rebalanceData \|\| \[\], extraQty: rebalExtraQty \|\| \{\}/.test(mv));
ok('#W17 App이 활성 계좌의 rebalanceData·추가 수량·설정을 넘긴다', /rebalanceData=\{rebalanceData\}\s*rebalExtraQty=\{rebalExtraQty\}\s*rebalSettings=\{settings\}/.test(app.slice(app.indexOf('<MobileView'))));
ok('#W18 리밸런싱 단추는 계좌 화면에서만 · 금현물 없음(PC처럼)', /const canRebal = !showDashboard && activeAccountType !== 'gold';/.test(mv) && /\{canRebal && \(/.test(mv) && /aria-pressed=\{rebalOn\}/.test(mv));
ok('#W19 리밸런싱 표 칸 = 종목명·코드 | 현재·예상 수량 | 매수·매도 수량 | 예상 투자금', /\['종목명', '종목코드'\], \['현재 수량', '예상 수량'\], \['매수·매도', '수량'\], \['예상 투자금', ''\]/.test(mv) && /mobileRebalRows\(rebalanceData, rebalExtraQty, activeAccountType\)/.test(mv));

// 카메라 = 누른 그 순간 사진 고르기(휴대폰은 최근 캡처가 맨 앞) + 뒤에서 창 열기 → 고르면 창이 바로 프로그램 읽기(사용자 요청 2026-11-28)
const startFn = (mv.match(/const startPhoto = \(pid\) => \{[\s\S]*?\n  \};/) || [''])[0];
ok('#W20 카메라 — 누름 안에서 사진 고르기를 연다(fileRef.click) · 창도 연다 · 고른 사진은 onPhotoFiles로 그 계좌에 · 첫 화면(총자산) 카메라는 계좌를 묻지 않음(\'*\' — 창이 사진 속 계좌번호로 정함, 사용자 확정 2026-12-08)',
  startFn.indexOf('fileRef.current.click()') > 0 && startFn.indexOf('fileRef.current.click()') < startFn.lastIndexOf('onPhotoSync(pid)')
  && /<input ref=\{fileRef\} type="file" accept=\{PASTE_PHOTO_ACCEPT\} multiple onChange=\{onFilesPicked\}/.test(mv) && /import \{ PASTE_PHOTO_ACCEPT \} from '\.\.\/taxCalcPaste';/.test(mv)
  && /onPhotoFiles\(photoPidRef\.current, files\)/.test(mv) && /startPhoto\(showDashboard \? '\*' : activePortfolioId\);/.test(mv) && !/pickPhotoAccount/.test(mv)
  && /onPhotoFiles=\{\(pid, files\) => \{ setHoldPhotoPid\(pid\); setHoldPhotoFiles\(files\); \}\}/.test(app)
  && /initialFiles=\{holdPhotoFiles\}/.test(app) && /onInitialFilesTaken=\{\(\) => setHoldPhotoFiles\(null\)\}/.test(app));
ok('#W21 사진 맞추기 창 — 고른 사진은 키 확인 뒤 한 번만 읽는다(프로그램이 못 읽으면 AI로 넘길지 정하려고)',
  /if \(!open \|\| !keyState\.loaded \|\| !initialFiles \|\| !initialFiles\.length\) return;\s*const list = initialFiles;\s*if \(onInitialFilesTaken\) onInitialFilesTaken\(\);\s*if \(ocrFilesRef\.current\) ocrFilesRef\.current\(list\);/.test(hps)
  && /ocrFilesRef\.current = ocrFiles;/.test(hps));
ok('#W22 사진 맞추기 창 — 설명·AI로 읽기는 ⓘ를 눌렀을 때만(기본 접힘) · 큰 카메라 칸 하나가 프로그램 읽기',
  /const \[more, setMore\] = useState\(false\);/.test(hps) && /\{more && \(<>/.test(hps) && /setMore\(v => !v\)/.test(hps)
  && /<Camera size=\{46\}/.test(hps) && /<input type="file" accept=\{PASTE_PHOTO_ACCEPT\} multiple disabled=\{reading\} onChange=\{readByOcr\} className="sr-only" \/>\s*<\/label>/.test(hps)
  && hps.indexOf('<Camera size={46}') < hps.indexOf('{more && (<>') && hps.indexOf('증권사 앱의') > hps.indexOf('{more && (<>'));
ok('#W23 PC — 끌어 놓기(창 전체 한 곳에서만 읽음)·붙여넣기(그림 파일만 · 키 칸 글자는 그대로)',
  (hps.match(/onDrop=\{dropFiles\}/g) || []).length === 1 && /onDragOver=\{\(e\) => e\.preventDefault\(\)\} onDrop=\{dropFiles\}/.test(hps)
  && /document\.addEventListener\('paste', onPaste\)/.test(hps) && /document\.removeEventListener\('paste', onPaste\)/.test(hps)
  && /filter\(f => \/\^image\\\/\/\.test\(\(f && f\.type\) \|\| ''\)\)/.test(hps) && /if \(!files\.length \|\| !ocrFilesRef\.current\) return;\s*e\.preventDefault\(\);/.test(hps)
  && /if \(busy \|\| run\.phase === 'ocr'\) return;/.test(hps));
ok('#W24 넓은 화면 = 가운데 한 줄(MOBILE_COL_MAX) — 아래 판(sheet)도 같은 폭', /maxWidth: MOBILE_COL_MAX, minWidth: 0, display: 'flex', flexDirection: 'column'/.test(mv) && /margin: '0 auto', maxWidth: MOBILE_COL_MAX/.test(mv));

// 화면 글은 이름만(사용자 확정 2026-11-28 「상세 설명을 꼭 넣어 달라는 것 이외에는 숨기기」)
ok('#W25 화면 배경 = 제목과 이름 넷뿐(부연 줄·「기본」 표 없음) · 휴대폰 화면에 안내 문장 없음',
  (M ? M.MOBILE_THEME_OPTIONS.every(o => !('sub' in o)) && M.MOBILE_THEME_OPTIONS.map(o => o.label).join() === '시스템 연동,블랙,밝은 베이지,남색' : true)
  && !/고르면 바로 바뀌고|o\.sub\b|>기본</.test(mv) && !/종목을 누르면 코드와|자세한 설정은 PC 화면에서|달러 종목은 지금 환율로|고른 계좌의 수량·매입금액/.test(mv));

// ── 증권사 앱 열기(사용자 요청 2026-11-28 「증권사 앱을 지정하고 열고 캡처하면 바로 넣기」 — 사이트 안에서) ──
let BA = null;
try { BA = await import(pathToFileURL(join(ROOT, 'src/brokerApps.ts')).href); }
catch (e) {
  const unsupported = e && (e.code === 'ERR_UNKNOWN_FILE_EXTENSION' || /Unknown file extension/.test(String(e.message)));
  if (!unsupported) { fail++; console.log(`  ✗ src/brokerApps.ts 를 불러오지 못했습니다 — ${e && (e.code || e.message)}`); }
}
if (BA) {
  ok('#BA1 앱 넷 = M-STOCK·영웅문S#·한국투자·토스증권 · App Store 번호(2026-11-28 apps.apple.com 확인값)',
    BA.BROKER_APPS.map(a => a.name).join() === 'M-STOCK,영웅문S#,한국투자,토스증권'
    && BA.BROKER_APPS.map(a => a.iosId).join() === '1248716281,1570370057,1621986905,839333328');
  ok('#BA2 기기 가리기 — 아이폰·아이패드(맥 글자+터치)=ios · 안드로이드 · PC는 빈 값(앱을 열지 않음)',
    BA.platformOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)') === 'ios' && BA.platformOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5) === 'ios'
    && BA.platformOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0) === '' && BA.platformOf('Mozilla/5.0 (Linux; Android 14)') === 'android' && BA.platformOf('Windows NT 10.0') === '');
  const app = (id) => BA.brokerAppById(id);
  ok('#BA3 아이폰 — 공개 스킴이 없는 앱은 App Store 화면 · 토스만 supertoss:// · PC는 빈 주소',
    BA.brokerAppUrl(app('mstock'), 'ios') === 'https://apps.apple.com/kr/app/id1248716281' && BA.brokerAppUrl(app('kiwoom'), 'ios') === 'https://apps.apple.com/kr/app/id1570370057'
    && BA.brokerAppUrl(app('toss'), 'ios') === 'supertoss://' && BA.brokerAppUrl(app('kis'), '') === '' && BA.brokerAppUrl(null, 'ios') === '');
  const ki = BA.brokerAppUrl(app('kiwoom'), 'android');
  ok('#BA4 안드로이드 — 패키지로 바로(없으면 Play 스토어) · 패키지 모르는 앱은 Play 스토어 검색',
    /^intent:\/\/#Intent;action=android\.intent\.action\.MAIN;category=android\.intent\.category\.LAUNCHER;package=com\.kiwoom\.heromts;S\.browser_fallback_url=https%3A%2F%2Fplay\.google\.com%2Fstore%2Fapps%2Fdetails%3Fid%3Dcom\.kiwoom\.heromts;end$/.test(ki)
    && BA.brokerAppUrl(app('mstock'), 'android') === 'https://play.google.com/store/search?q=' + encodeURIComponent('미래에셋증권 M-STOCK') + '&c=apps');
  const st = mem();
  BA.writeBrokerApp(st, 'acctA', 'kiwoom'); BA.writeBrokerApp(st, 'acctB', 'toss');
  ok('#BA5 계좌마다 하나 — 이 기기 저장소 한 칸에 계좌 id → 앱 id', BA.brokerAppOf(st, 'acctA').id === 'kiwoom' && BA.brokerAppOf(st, 'acctB').id === 'toss' && BA.brokerAppOf(st, 'acctC') === null && BA.brokerAppOf(st, '') === null);
  BA.writeBrokerApp(st, 'acctA', 'nope'); BA.writeBrokerApp(st, 'acctB', null);
  ok('#BA6 모르는 앱·빈 값 = 그 계좌 칸 지움 · 다 지우면 저장 칸도 지움', BA.brokerAppOf(st, 'acctA') === null && !st.m.has(BA.BROKER_KEY));
  st.setItem(BA.BROKER_KEY, '{bad json'); const st2 = mem(); st2.setItem(BA.BROKER_KEY, JSON.stringify({ x: 'kiwoom', y: 'evil' }));
  ok('#BA7 깨진 값·모르는 앱 id는 무시', BA.brokerAppOf(st, 'x') === null && BA.brokerAppOf(st2, 'x').id === 'kiwoom' && BA.brokerAppOf(st2, 'y') === null);
  const st3 = mem(); for (let i = 0; i < 70; i++) BA.writeBrokerApp(st3, 'a' + i, 'kis');
  ok('#BA8 계좌가 많아도 최근 60개까지만', Object.keys(JSON.parse(st3.getItem(BA.BROKER_KEY))).length === 60 && BA.brokerAppOf(st3, 'a69').id === 'kis' && BA.brokerAppOf(st3, 'a0') === null);
  const w = { location: { href: '' } };
  ok('#BA9 열기 = 그 주소로 이동(누름 안) · PC는 아무것도 안 함', BA.openBrokerApp(app('toss'), 'ios', w) === true && w.location.href === 'supertoss://' && BA.openBrokerApp(app('toss'), '', { location: { href: 'x' } }) === false);
}
if (BA) {
  const sh = BA.parseAppLink('토스 - App Store https://apps.apple.com/kr/app/%ED%86%A0%EC%8A%A4/id839333328');
  const pl = BA.parseAppLink('https://play.google.com/store/apps/details?id=com.kiwoom.heromts&hl=ko');
  ok('#BA10 앱 링크 읽기 — App Store 공유 글(이름 짐작)·번호만·Play 스토어·앱 주소 · http·javascript·빈 글은 거절',
    sh && sh.iosId === '839333328' && sh.guessName === '토스' && BA.parseAppLink('839333328').iosId === '839333328' && BA.parseAppLink('id1570370057').iosId === '1570370057'
    && pl && pl.android === 'com.kiwoom.heromts' && BA.parseAppLink('kakaotalk://').scheme === 'kakaotalk://' && BA.parseAppLink('supertoss://securities').guessName === 'supertoss'
    && BA.parseAppLink('javascript://alert(1)') === null && BA.parseAppLink('https://example.com/a') === null && BA.parseAppLink('') === null && BA.parseAppLink('안녕') === null);
  const cs2 = mem();
  const r1 = BA.addCustomApp(cs2, '', 'https://apps.apple.com/kr/app/%ED%95%9C%ED%88%AC-%ED%95%9C%EA%B5%AD%ED%88%AC%EC%9E%90%EC%A6%9D%EA%B6%8C/id1621986905', 'c_a1');
  const r2 = BA.addCustomApp(cs2, '카톡', 'kakaotalk://', 'c_a2');
  const r3 = BA.addCustomApp(cs2, 'x', 'http://evil', 'c_a3');
  const r4 = BA.addCustomApp(cs2, '', 'https://play.google.com/store/apps/details?id=com.x.y', 'c_a4');
  ok('#BA11 앱 더하기 — 이름이 비면 링크에서 짐작 · 못 읽는 링크·이름 없음은 거절 · 처음 넷 뒤에 붙는다',
    r1.app && r1.app.name === '한투' && r2.app && r2.app.scheme === 'kakaotalk://' && r3.error === 'link' && r4.error === 'name'
    && BA.allBrokerApps(cs2).map(a => a.id).join() === 'mstock,kiwoom,kis,toss,c_a1,c_a2');
  BA.writeBrokerApp(cs2, 'acct1', 'c_a2');
  ok('#BA12 더한 앱도 계좌 앱으로 기억 · 주소 = 앱 주소(아이폰·안드로이드 같음) · PC는 열지 않음',
    BA.brokerAppOf(cs2, 'acct1').id === 'c_a2' && BA.brokerAppUrl(BA.brokerAppOf(cs2, 'acct1'), 'ios') === 'kakaotalk://' && BA.brokerAppUrl(r2.app, 'android') === 'kakaotalk://' && BA.brokerAppUrl(r2.app, '') === '');
  const andOnly = BA.addCustomApp(cs2, '안드', 'https://play.google.com/store/apps/details?id=com.only.android', 'c_a5').app;
  ok('#BA13 이 기기에서 열 수 없는 앱은 목록에서 뺀다(아이폰에 Play 링크만 넣은 앱)', !BA.appsForPlatform(BA.allBrokerApps(cs2), 'ios').some(a => a.id === andOnly.id) && BA.appsForPlatform(BA.allBrokerApps(cs2), 'android').some(a => a.id === andOnly.id));
  BA.removeCustomApp(cs2, 'c_a2'); BA.removeCustomApp(cs2, 'toss');
  ok('#BA14 더한 앱 지우기 — 그 앱을 고른 계좌 칸도 지움 · 처음 넷은 지우지 않음', BA.brokerAppOf(cs2, 'acct1') === null && BA.allBrokerApps(cs2).some(a => a.id === 'toss') && !BA.allBrokerApps(cs2).some(a => a.id === 'c_a2'));
  const cs3 = mem(); for (let i = 0; i < 15; i++) BA.addCustomApp(cs3, 'a' + i, 'app' + i + '://', 'c_x' + i);
  cs3.setItem(BA.BROKER_CUSTOM_KEY, JSON.stringify([...JSON.parse(cs3.getItem(BA.BROKER_CUSTOM_KEY)), { id: 'c_bad', name: 'b', scheme: 'javascript://x' }, { id: 'nope', name: 'n', iosId: '123456' }]));
  ok('#BA15 더한 앱은 12개까지 · 저장 칸에 끼워 넣은 나쁜 주소·이름 꼴은 버린다', BA.readCustomApps(cs3).length === 12 && !BA.readCustomApps(cs3).some(a => a.id === 'c_bad' || a.id === 'nope'));
}
ok('#BA16 사진 맞추기 창(휴대폰·태블릿) — 이 계좌 앱 큰 단추 · 다른 앱·더한 앱 단추 · + 더하기(이름·링크) · 연필 = 더한 앱 지우기 · 누른 앱이 이 계좌 앱 · 다녀오면 카메라 칸이 빛남',
  /import \{ platformOf, brokerAppOf, writeBrokerApp, openBrokerApp, localStore, allBrokerApps, appsForPlatform, addCustomApp, removeCustomApp, BROKER_NAME_MAX \} from '\.\.\/brokerApps';/.test(hps)
  && /\{platform && accountId && \(/.test(hps) && /\{app && !editApps && \(/.test(hps) && /apps\.filter\(a => editApps \? a\.custom : !\(app && a\.id === app\.id\)\)/.test(hps)
  && /writeBrokerApp\(localStore\(\), accountId, a\.id\)/.test(hps) && /openBrokerApp\(a, platform\);/.test(hps)
  && /addCustomApp\(st, addName, addLink, `c_\$\{generateId\(\)\}`\)/.test(hps) && /removeCustomApp\(st, a\.id\)/.test(hps)
  && /if \(document\.visibilityState === 'hidden'\) away = true;\s*else if \(away\) \{ away = false; setGlow\(true\); \}/.test(hps)
  && /glow \? 'border-sky-300 bg-sky-900\/40 ring-4/.test(hps) && /if \(busy \|\| run\.phase === 'ocr'\) return;\s*setGlow\(false\);/.test(hps)
  && /accountId=\{hpPid \|\| ''\}/.test(app) && /const hpPid = holdPhotoPid && holdPhotoPid !== '\*' \? holdPhotoPid : null;/.test(app));
ok('#BA17 휴대폰 화면 위 카메라 — 휴대폰·태블릿은 창을 연다(앱·카메라 칸을 고름) · PC는 바로 사진 고르기',
  /const plat = typeof navigator !== 'undefined' \? platformOf\(navigator\.userAgent, navigator\.maxTouchPoints\) : '';\s*if \(plat\) \{ onPhotoSync\(pid\); return; \}/.test(mv)
  && /import \{ platformOf \} from '\.\.\/brokerApps';/.test(mv));

// ── 파트⑦ 안드로이드 「공유」로 캡처 받기(사용자 요청 2026-11-28) — src/shareTarget.ts + public/sw.js + manifest ──
console.log('\n── 파트⑦ 공유로 캡처 받기(안드로이드) ──');
let ST = null;
try { ST = await import(pathToFileURL(join(ROOT, 'src/shareTarget.ts')).href); }
catch (e) {
  const unsupported = e && (e.code === 'ERR_UNKNOWN_FILE_EXTENSION' || /Unknown file extension/.test(String(e.message)));
  if (unsupported) console.log('  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 공유 단위 검사를 건너뜁니다.');
  else { fail++; console.log(`  ✗ src/shareTarget.ts 를 불러오지 못했습니다 — ${e && (e.code || e.message)}`); }
}
const swSrc = read('public/sw.js');
const manifest = JSON.parse(read('public/manifest.webmanifest'));
const pngSize = (rel) => { const b = readFileSync(join(ROOT, rel)); return b.slice(1, 4).toString() === 'PNG' ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null; };
const fakeCaches = () => {
  const stores = new Map();
  const mk = () => { const m = new Map(); return {
    m,
    put: async (req, res) => { m.set(typeof req === 'string' ? req : req.url, res); },
    keys: async () => [...m.keys()].map(u => new Request(u)),
    match: async (req) => { const r = m.get(typeof req === 'string' ? req : req.url); return r ? r.clone() : undefined; },
  }; };
  return { stores, open: async (n) => { if (!stores.has(n)) stores.set(n, mk()); return stores.get(n); }, has: async (n) => stores.has(n), delete: async (n) => stores.delete(n) };
};
if (ST) {
  ok('#SH1 안드로이드에서만 등록 대상', ST.isAndroidUA('Mozilla/5.0 (Linux; Android 14; SM-S928N) Chrome/131') && !ST.isAndroidUA('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)') && !ST.isAndroidUA('Mozilla/5.0 (Macintosh)'));
  const now = Date.UTC(2026, 10, 28, 6, 0, 0);
  ok('#SH2 받은 지 30분 안만 쓴다(시계 1분 앞섬 허용)', ST.shareFresh(now - 60000, now) && ST.shareFresh(now + 30000, now) && !ST.shareFresh(now - 31 * 60000, now) && !ST.shareFresh(now + 5 * 60000, now) && !ST.shareFresh('', now) && !ST.shareFresh(null, now));
  ok('#SH3 저장 칸 차례 읽기', ST.shareIndexOf('https://a.test/__share/3') === 3 && ST.shareIndexOf('https://a.test/__share/x') === -1 && ST.shareIndexOf('https://a.test/other') === -1);
  ok('#SH4 주소에서 shared만 뺀다(다른 값은 그대로)', ST.withoutShareParam('https://a.test/?shared=2') === '/' && ST.withoutShareParam('https://a.test/?a=1&shared=2#h') === '/?a=1#h' && ST.withoutShareParam('https://a.test/?a=1') === null);
  const regs = [];
  const navA = { userAgent: 'Linux; Android 14', serviceWorker: { register: (u, o) => { regs.push([u, o && o.scope]); return Promise.resolve(); } } };
  let loadFn = null;
  const r1 = ST.registerShareWorker(navA, { readyState: 'loading' }, { addEventListener: (t, f) => { if (t === 'load') loadFn = f; } });
  const before = regs.length; if (loadFn) loadFn();
  const r2 = ST.registerShareWorker({ userAgent: 'iPhone', serviceWorker: { register: () => { regs.push(['ios']); return Promise.resolve(); } } }, { readyState: 'complete' }, null);
  ok('#SH5 서비스 워커는 안드로이드만 · 화면이 다 뜬 뒤(load) 등록 · /sw.js 범위 /', r1 === true && before === 0 && regs.length === 1 && regs[0][0] === '/sw.js' && regs[0][1] === '/' && r2 === false);

  // sw.js 를 그대로 돌린다 — 가짜 브라우저 저장소에 공유 2장(+ 글 파일 1개) → /?shared=2 → 앱이 2장을 꺼내고 저장소를 지운다
  const vm = await import('node:vm');
  const handlers = {};
  const cs = fakeCaches();
  const ctx = { caches: cs, URL, Response, Request, URLPattern: globalThis.URLPattern, console, encodeURIComponent };
  ctx.self = { addEventListener: (t, f) => { handlers[t] = f; }, location: new URL('https://app.test/sw.js'), skipWaiting: () => {}, clients: { claim: async () => {} } };
  vm.createContext(ctx);
  vm.runInContext(swSrc, ctx);
  let routes = null; const waits = [];
  handlers.install({ addRoutes: async (r) => { routes = r; }, waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  if (globalThis.URLPattern) {
    ok('#SH6 크롬 길 규칙 — 공유 주소만 서비스 워커, 나머지는 곧장 네트워크(화면·시세가 느려지지 않게)', Array.isArray(routes) && routes.length === 2
      && routes[0].source === 'fetch-event' && routes[0].condition.urlPattern.test('https://app.test/share-target') && !routes[0].condition.urlPattern.test('https://app.test/')
      && routes[1].source === 'network' && routes[1].condition.urlPattern.test('https://app.test/assets/x.js') && routes[1].condition.urlPattern.test('https://query1.finance.yahoo.com/v8/a?b=1'));
  } else console.log('  ⓘ 이 런타임에 URLPattern이 없어 #SH6(길 규칙)을 건너뜁니다.');
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
  const fd = new FormData();
  fd.append('photos', new File([png], 'Screenshot_20261128.png', { type: 'image/png' }));
  fd.append('photos', new File([new Uint8Array([255, 216, 255, 1])], '캡처 2.jpg', { type: 'image/jpeg' }));
  fd.append('photos', new File(['hello'], 'note.txt', { type: 'text/plain' }));
  let responded = null;
  handlers.fetch({ request: new Request('https://app.test/share-target', { method: 'POST', body: fd }), respondWith: (p) => { responded = p; } });
  const res = responded ? await responded : null;
  let other = 0;
  handlers.fetch({ request: new Request('https://app.test/'), respondWith: () => { other++; } });
  handlers.fetch({ request: new Request('https://app.test/api/x', { method: 'POST', body: 'a' }), respondWith: () => { other++; } });
  ok('#SH7 공유(POST /share-target) → 사진 2장만 저장 → 303 /?shared=2 · 다른 요청(GET·다른 POST)은 손대지 않음',
    !!res && res.status === 303 && res.headers.get('location') === 'https://app.test/?shared=2' && other === 0 && (await cs.has(ST.SHARE_CACHE)));
  const got = await ST.takeSharedPhotos(cs);
  ok('#SH8 앱이 꺼낸 사진 = 같은 이름·종류·내용 · 꺼내면 저장소를 지운다', got.length === 2 && got[0].name === 'Screenshot_20261128.png' && got[0].type === 'image/png'
    && got[1].name === '캡처 2.jpg' && got[1].type === 'image/jpeg' && (await got[0].arrayBuffer()).byteLength === png.length && !(await cs.has(ST.SHARE_CACHE)));
  ok('#SH9 받은 것이 없으면 빈 목록(저장소를 만들지 않는다)', (await ST.takeSharedPhotos(cs)).length === 0 && !cs.stores.has(ST.SHARE_CACHE));
  const old = await cs.open(ST.SHARE_CACHE);
  await old.put('https://app.test/__share/0', new Response(new Blob([png], { type: 'image/png' }), { headers: { 'Content-Type': 'image/png', 'X-Share-At': String(Date.now() - 31 * 60000) } }));
  ok('#SH10 30분 넘은 캡처는 버린다(다른 계정이 나중에 로그인해도 남의 사진을 묻지 않게)', (await ST.takeSharedPhotos(cs)).length === 0 && !(await cs.has(ST.SHARE_CACHE)));
  responded = null;
  const fd2 = new FormData(); fd2.append('photos', new File(['x'], 'a.txt', { type: 'text/plain' }));
  handlers.fetch({ request: new Request('https://app.test/share-target', { method: 'POST', body: fd2 }), respondWith: (p) => { responded = p; } });
  const res2 = await responded;
  ok('#SH11 사진이 없는 공유 → /?shared=0 · 저장 안 함', res2.status === 303 && res2.headers.get('location') === 'https://app.test/?shared=0' && !(await cs.has(ST.SHARE_CACHE)));
  ok('#SH12 이름·주소가 세 곳(shareTarget.ts·sw.js·manifest)에서 같다', manifest.share_target.action === ST.SHARE_PATH && manifest.share_target.params.files[0].name === ST.SHARE_FIELD
    && swSrc.includes(`const SHARE_PATH = '${ST.SHARE_PATH}';`) && swSrc.includes(`const SHARE_CACHE = '${ST.SHARE_CACHE}';`) && swSrc.includes(`const SHARE_FIELD = '${ST.SHARE_FIELD}';`) && swSrc.includes(`const SHARE_MAX = ${ST.SHARE_MAX};`)
    && swSrc.includes("`/?shared=${n}`") && ST.SHARE_PARAM === 'shared');
}
ok('#SH13 manifest — 설치할 수 있는 앱(이름·standalone·시작 주소·아이콘 192/512 PNG·maskable) + 공유 받기(POST·multipart·사진)',
  manifest.name && manifest.short_name && manifest.display === 'standalone' && manifest.start_url === '/' && manifest.scope === '/'
  && manifest.icons.every(i => { const d = pngSize(join('public', i.src)); return d && `${d[0]}x${d[1]}` === i.sizes && i.type === 'image/png'; })
  && manifest.icons.some(i => i.sizes === '192x192') && manifest.icons.some(i => i.sizes === '512x512' && i.purpose === 'maskable')
  && manifest.share_target.method === 'POST' && manifest.share_target.enctype === 'multipart/form-data' && manifest.share_target.params.files[0].accept.includes('image/*'));
ok('#SH14 서비스 워커는 캐시하지 않는다(사진 칸 말고는 caches를 쓰지 않음) · 화면이 아니라 공유 주소만 응답', !/caches\.match|cache\.match|addAll\(/.test(swSrc) && (swSrc.match(/respondWith\(/g) || []).length === 1
  && /if \(req\.method !== 'POST'\) return;/.test(swSrc) && /url\.pathname !== SHARE_PATH\) return;/.test(swSrc));
const idx = read('index.html'); const mainSrc = read('src/main.tsx');
ok('#SH15 index.html이 manifest를 잇고 · 앱 탭에서만 서비스 워커 등록(별도 창은 안 함)', /<link rel="manifest" href="\/manifest\.webmanifest" \/>/.test(idx)
  && /import \{ registerShareWorker \} from '\.\/shareTarget'/.test(mainSrc) && /if \(!SEPARATE_WINDOW_BOOT\) registerShareWorker\(\)/.test(mainSrc));
ok('#SH16 App — 부팅 정착 뒤 · 관리자 접속 아닐 때 한 번 꺼내 휴대폰 화면에 넘긴다(PC 보기였으면 휴대폰 화면으로)',
  /import \{ takeSharedPhotos, withoutShareParam \} from '\.\/shareTarget';/.test(app)
  && /if \(histPhase !== 'settled' \|\| sharedTakenRef\.current \|\| ADMIN_VIEW_EMAIL \|\| adminViewingAsRef\.current\) return;/.test(app)
  && /takeSharedPhotos\(\)\.then\(\(files\) => \{\s*if \(!files\.length\) return;\s*if \(mobile\.pcView\) mobile\.setPcView\(false\);\s*setSharedPhotos\(files\);/.test(app)
  && /sharedFiles=\{sharedPhotos\}\s*onSharedTaken=\{\(\) => setSharedPhotos\(null\)\}/.test(app));
ok('#SH17 휴대폰 화면 — 계좌가 하나면 바로 · 여럿이면 계좌를 묻지 않고 사진 맞추기 창(\'*\')이 사진 속 계좌번호로 정함(판별하기 어려우면 창이 알리고 고르게 — 사용자 확정 2026-12-08)',
  /if \(photoAccounts\.length === 1\) \{ const id = photoAccounts\[0\]\.id; onOpenAccount\(id\); onPhotoFiles\(id, files\); return; \}\s*setSheet\(''\);\s*onPhotoFiles\('\*', files\);/.test(mv)
  && !/'shareAcct'|'photoAcct'|pickShareAccount/.test(mv)
  && /const plan = planPhotoAccounts\(per, accountId, photos\.map\(p => photoCashKey\(p\.lines, cands0, today\)\)\);/.test(hps) && /if \(!plan\.id\) \{ setRun\(\{ phase: 'pick', n \}\); return; \}/.test(hps));

// ── 파트⑧ 대시보드 「투자수익」(사용자 확정 2026-12-03 — 미래에셋 MY자산 「투자수익」 · 시안 승인 뒤 「자산·비교지수·차트 고르기 ·
//    나의 수익률만 또는 비교만 · 평가자산·투자원금 켜고 끄기 · 앱을 다시 열어도 마지막 상태」) ──
console.log('\n── 파트⑧ 투자수익 화면(보기 설정 · PC와 같은 계산 함수) ──');
if (M) {
  const rs = mem();
  const D = M.MOBILE_RET_DEFAULT;
  ok('#R1 기본 = 나의 수익률·평가자산·투자원금·KOSPI 켬 · 6개월 · 일간 · 표 접힘', M.MOBILE_RET_KEY === 'assPage:mobileReturns:v1'
    && D.my && D.ev && D.pr && D.idx.kospi && !D.idx.sp500 && !D.idx.nasdaq && D.win === '6m' && D.period === 'day' && D.sheet === false
    && M.sameMobileRet(M.readMobileRet(rs), D) && M.sameMobileRet(M.readMobileRet(null), D));
  const mine = { ...D, my: false, ev: false, idx: { kospi: false, sp500: true, nasdaq: true }, cmp: { '005930': true, QQQ: false }, win: '1y', period: 'month', sheet: true };
  M.writeMobileRet(rs, mine);
  const back = M.readMobileRet(rs);
  ok('#R2 고른 선(나의 수익률 끔 · 비교 지수 · 비교 종목)·기간·표 단위·표 펼침을 이 기기에 저장 → 다시 열어도 그대로', rs.m.has(M.MOBILE_RET_KEY)
    && back.my === false && back.ev === false && back.pr === true && back.idx.sp500 && back.idx.nasdaq && !back.idx.kospi
    && back.cmp['005930'] === true && back.cmp.QQQ === false && back.win === '1y' && back.period === 'month' && back.sheet === true);
  M.writeMobileRet(rs, { ...D });
  ok('#R3 기본값으로 돌아오면 저장 칸을 지운다', !rs.m.has(M.MOBILE_RET_KEY));
  rs.setItem(M.MOBILE_RET_KEY, '{망가짐');
  const many = {}; for (let i = 0; i < 60; i++) many[`C${i}`] = true;
  const bad = M.normalizeMobileRet({ my: 'yes', ev: 0, idx: { kospi: 'x', nasdaq: true, dow: true }, cmp: { ...many, '': true, ['X'.repeat(30)]: true, NUM: 1 }, win: '2y', period: 'hour', sheet: 'open' });
  ok('#R4 망가진 값은 칸마다 기본값 · 모르는 지수·기간은 버림 · 비교 종목은 코드와 켜짐만(40개까지)', M.sameMobileRet(M.readMobileRet(rs), D)
    && bad.my === true && bad.ev === true && bad.idx.kospi === true && bad.idx.nasdaq === true && !('dow' in bad.idx)
    && Object.keys(bad.cmp).length === M.MOBILE_RET_CMP_MAX && !('' in bad.cmp) && !('NUM' in bad.cmp) && bad.win === '6m' && bad.period === 'day' && bad.sheet === false);
  ok('#R5 모든 선을 꺼도 된다(나의 수익률만 · 비교만 · 금액만 — 빈 차트는 안내)', (() => {
    const off = M.normalizeMobileRet({ my: false, ev: false, pr: false, idx: { kospi: false } });
    return off.my === false && off.ev === false && off.pr === false && Object.values(off.idx).every(v => v === false);
  })());
  ok('#R6 비교 종목 — 이 화면에서 고른 적 없으면 PC 차트의 켜짐을 따르고, 고르면 그 값', M.retCompOn({ cmp: {} }, { code: 'A', active: true }) === true
    && M.retCompOn({ cmp: {} }, { code: 'A', active: false }) === false && M.retCompOn({ cmp: { A: false } }, { code: 'A', active: true }) === false
    && M.retCompOn({ cmp: { A: true } }, { code: 'A', active: false }) === true && M.retCompOn({ cmp: {} }, { active: true }) === false);
  ok('#R7 금액 눈금 = 억·만(PC 통합 차트 오른쪽 눈금 모양) · 선 색은 배경에 맞춰', M.fmtEokMan(353131800) === '3.53억' && M.fmtEokMan(25000000) === '2,500만'
    && M.fmtEokMan(12345678901) === '123억' && M.fmtEokMan(1234567890) === '12.3억' && M.fmtEokMan(9000) === '9,000'
    && M.retColor('kospi', 'dark') !== M.retColor('kospi', 'light') && M.retColor('없음', 'dark') === M.retColor('ev', 'dark'));
}
if (M) {
  // 「직접」 기간(사용자 요청 2026-12-18 — 시작일·종료일을 골라 보기)
  const cu = M.normalizeMobileRet({ win: 'custom', from: '2026-03-01', to: '2026-06-30' });
  const sw = M.normalizeMobileRet({ win: 'custom', from: '2026-06-30', to: '2026-03-01' });
  const half = M.normalizeMobileRet({ win: 'custom', from: '2026-03-01' });
  const junk = M.normalizeMobileRet({ win: 'custom', from: '3월', to: '2026-06-30' });
  const pre = M.normalizeMobileRet({ win: '1y', from: '2026-03-01', to: '2026-06-30' });
  const nope = M.normalizeMobileRet({ win: 'custom', to: '2026-06-30' });
  ok('#R4b 「직접」 기간 = 시작일이 있을 때 · 종료일은 비어도 됨(= 가장 최근까지 — 2026-12-19) · 거꾸로면 바꿈 · 시작일이 없거나 틀리면 기본 기간 · 다른 기간이면 날짜를 버림',
    M.MOBILE_RET_CUSTOM === 'custom' && !M.MOBILE_RET_WINDOWS.some(([k]) => k === 'custom')
    && cu.win === 'custom' && cu.from === '2026-03-01' && cu.to === '2026-06-30'
    && sw.from === '2026-03-01' && sw.to === '2026-06-30'
    && half.win === 'custom' && half.from === '2026-03-01' && half.to === ''
    && nope.win === '6m' && nope.to === '' && junk.win === '6m' && pre.win === '1y' && pre.from === '' && pre.to === '');
  const rs2 = mem();
  M.writeMobileRet(rs2, cu);
  const cb = M.readMobileRet(rs2);
  ok('#R4c 「직접」 기간도 이 기기에 저장 → 다시 열어도 그 기간', cb.win === 'custom' && cb.from === '2026-03-01' && cb.to === '2026-06-30');
  const rcx = read('src/components/MobileReturnChart.tsx');
  ok('#R4d 화면 — 기간 줄 끝 「직접」 → 시작일·종료일 창 → 적용 = 종료일 뒤는 자르고 시작일에서 0%(PC 날짜 직접 입력과 같은 뜻) · + − 단추는 숨김',
    /aria-label="기간 직접 선택" onClick=\{openRange\}/.test(rcx) && /type="date"/.test(rcx)
    && /const hist = useMemo\(\(\) => \(winEnd \? histAll\.filter\(\(h\) => h\.date <= winEnd\) : histAll\)/.test(rcx)
    && /patch\(\{ win: MOBILE_RET_CUSTOM, from, to \}\)/.test(rcx) && /\{!custom && <>/.test(rcx)
    && /if \(to && from > to\) \{ setRange/.test(rcx) && />최근까지<\/button>/.test(rcx) && /prefs\.to \? ymd\(prefs\.to\) : '최근'/.test(rcx));
}
let U = null;
try { U = await import(pathToFileURL(join(ROOT, 'src/utils.ts')).href); } catch (e) { if (!(e && (e.code === 'ERR_UNKNOWN_FILE_EXTENSION' || /Unknown file extension/.test(String(e.message))))) { fail++; console.log(`  ✗ src/utils.ts 를 불러오지 못했습니다 — ${e && (e.code || e.message)}`); } }
if (U) {
  const all = [
    { date: '2026-11-02', evalAmount: 50, effectivePrincipal: 100 },   // 원금의 70% 아래 — 신뢰 못 하는 첫 행(그리지 않음)
    { date: '2026-11-03', evalAmount: 100, effectivePrincipal: 100 },
    { date: '2026-11-04', evalAmount: 110, effectivePrincipal: 100 },
    { date: '2026-11-05', evalAmount: 121, effectivePrincipal: 110 },
  ];
  const twrCum = { twr: new Map([['2026-11-02', 0], ['2026-11-03', 0], ['2026-11-04', 10], ['2026-11-05', 21]]), cumProfit: new Map([['2026-11-03', 0], ['2026-11-04', 10], ['2026-11-05', 11]]), okCount: new Map([['2026-11-03', 1], ['2026-11-04', 2], ['2026-11-05', 3]]) };
  const shm = { A: { '2026-11-03': 200, '2026-11-04': 220, '2026-11-05': 180 }, B: { '2026-11-03': 10 } };
  const rows = U.buildIntChartRows(all, twrCum, [{ code: 'A', active: true }, { code: 'B', active: false }], shm);
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  ok('#R8 차트 행(PC와 같은 함수) — 신뢰 못 하는 첫 행 빼고 · 누적 TWR을 조회 시작 기준으로 · 비교 종목은 첫 종가 대비 · 끈 종목은 null',
    rows.length === 3 && rows[0].date === '2026-11-03' && near(rows[0].returnRate, 0) && near(rows[1].returnRate, 10) && near(rows[2].returnRate, 21)
    && rows[2].costAmount === 110 && rows[2].evalAmount === 121 && rows[2].cumProfit === 11
    && near(rows[0].comp1Rate, 0) && near(rows[1].comp1Rate, 10) && near(rows[2].comp1Rate, -10) && rows.every(r => r.comp2Rate === null));
  const idx = U.buildIndexRates(rows, { kospi: { '2026-11-03': 2500, '2026-11-05': 2750 }, sp500: {}, nasdaq: { '2026-11-04': 100, '2026-11-05': 110 } });
  ok('#R9 비교 지수 수익률 — 구간 첫 실데이터가 0% · 빠진 날은 앞 종가 · 시세가 없으면 null(합성 금지)',
    near(idx.kospi[0], 0) && near(idx.kospi[1], 0) && near(idx.kospi[2], 10) && idx.sp500.every(v => v === null)
    && idx.nasdaq[0] === null && near(idx.nasdaq[1], 0) && near(idx.nasdaq[2], 10) && U.buildIndexRates(rows, null).kospi.every(v => v === null));
  const monthly = [
    { date: '2026-12-01', evalAmount: 130, effectivePrincipal: 110 },
    { date: '2026-11-05', evalAmount: 121, effectivePrincipal: 110 },
    { date: '2026-11-04', evalAmount: 110, effectivePrincipal: 100 },
  ];
  const tc2 = { twr: new Map([['2026-11-04', 10], ['2026-11-05', 21], ['2026-12-01', 30]]), cumProfit: new Map([['2026-11-04', 10], ['2026-11-05', 11], ['2026-12-01', 20]]), okCount: new Map([['2026-11-04', 1], ['2026-11-05', 2], ['2026-12-01', 3]]) };
  const pm = U.buildIntPeriodRows(monthly, tc2, 'month', 999);
  ok('#R10 평가액 추이 표(PC와 같은 함수) — 일간은 원본 그대로 · 월간은 대표일 압축 + 누적 차분 · 첫 기간은 산출 불가(-)',
    U.buildIntPeriodRows(monthly, tc2, 'day', 999) === monthly && pm.length === 2 && pm[0].date === '2026-12-01' && pm[1].date === '2026-11-05'
    && pm[0].dodAbsChange === 9 && pm[1].dodAbsChange === null && near(pm[0].monthlyChange, (130 - 110) / 110 * 100));
}
{
  const rc = read('src/components/MobileReturnChart.tsx');
  const intHook = read('src/hooks/useIntegratedData.ts');
  const dash = read('src/components/IntegratedDashboard.tsx');
  const app2 = read('src/App.tsx');
  const hookSrc = read('src/hooks/useMobileView.ts');
  ok('#R11 투자수익 화면의 숫자 = PC와 같은 함수뿐(차트 행·지수·표) · 따로 계산·브라우저 저장소 직접 쓰기 없음',
    /import \{[^}]*\bbuildIntChartRows\b[^}]*\bbuildIndexRates\b[^}]*\bbuildIntPeriodRows\b[^}]*\} from '\.\.\/utils';/.test(rc)
    && /buildIntChartRows\(all, twrCum, comps, stockHistoryMap\)/.test(rc) && /buildIndexRates\(rows, marketIndices\)/.test(rc)
    && /buildIntPeriodRows\(monthly \|\| \[\], twrCum, prefs\.period, totalPrincipal\)/.test(rc)
    && !/computeDailyMetricsSeries|rebaseTwr\(|compressPeriodRows\(|localStorage|sessionStorage/.test(rc) && /useMobileReturnPrefs\(\)/.test(rc));
  ok('#R12 PC 통합 차트·평가액 추이 표도 같은 함수 — 한쪽만 고쳐지지 않게(단일 소스)',
    /return buildIntChartRows\(all, intTwrCumByDate, compStocks, stockHistoryMap\);/.test(intHook)
    && /buildIntPeriodRows\(intMonthlyHistory, intTwrCumByDate, intHistPeriod, intTotals\.totalPrincipal\)/.test(dash));
  ok('#R13 고른 기간 = PC 기간 계산(calcPeriodStart) · 비교 종목 켜짐은 이 화면 값(retCompOn)으로 PC 상태는 안 바꿈',
    /calcPeriodStart\(prefs\.win, latest, earliest\)/.test(rc) && /active: retCompOn\(prefs, c\)/.test(rc) && !/setCompStocks|onCompStocks/.test(rc));
  ok('#R14 바꿀 때마다 이 기기에 바로 저장(앱을 다시 열어도 마지막 상태)',
    /export function useMobileReturnPrefs\(\)/.test(hookSrc) && /readMobileRet\(safeLocal\(\)\)/.test(hookSrc) && /writeMobileRet\(safeLocal\(\), n\);/.test(hookSrc));
  ok('#R15 대시보드 「투자수익」 단추 → 화면 · 휴대폰 뒤로 가기 = 대시보드(기록 한 칸) · 대시보드에서만',
    /onClick=\{openReturns\}/.test(mv) && />투자수익<\/span>/.test(mv) && /if \(retPushedRef\.current\) \{ retPushedRef\.current = false; setRetOpen\(false\); return; \}/.test(mv)
    && /\{retOpen && showDashboard && \(\s*<MobileReturnChart /.test(mv) && /onClose=\{closeReturns\}/.test(mv));
  ok('#R16 App이 PC 값을 그대로 넘긴다(통합 이력·누적 TWR·비교 종목·종가·지수)',
    /intSortedHistory=\{intSortedHistory\}\s*intTwrCumByDate=\{intTwrCumByDate\}\s*compStocks=\{compStocks\}\s*stockHistoryMap=\{stockHistoryMap\}\s*marketIndices=\{marketIndices\}/.test(app2));
  ok('#R17 금액 숨김이면 차트·표·십자선 창의 금액도 가림', /const Wn = \(v\) => \(hideAmounts \? MASK/.test(rc) && /const Sn = \(v\) => \(hideAmounts \? MASK/.test(rc)
    && /!hideAmounts && <text/.test(rc));
}

// ── 투자수익·계좌 수익률 차트 보강(사용자 요청 2026-12-19) — 칩 줄바꿈 · 비교 종목 찾기·빼기 · 매수·매도 깃발 · 종료일 비움 · 구간 수익률 ──
if (M && U) {
  const rr = [
    { date: '2026-01-02', returnRate: 0, evalAmount: 100, cumProfit: 0 },
    { date: '2026-01-03', returnRate: 10, evalAmount: 110, cumProfit: 10 },
    { date: '2026-01-04', returnRate: 21, evalAmount: 121, cumProfit: 21 },
    { date: '2026-01-05', returnRate: 4.5, evalAmount: 104.5, cumProfit: 4.5 },
  ];
  const st = M.retRangeStats(rr, 3, 1, [{ key: 'my', vals: rr.map((r) => r.returnRate) }, { key: 'c', vals: [null, 5, null, 26] }, { key: 'z', vals: [null, null, null, null] }]);
  const near = (a, b) => a != null && b != null && Math.abs(a - b) < 1e-9;
  ok('#RS1 구간 수익률 = PC 구간 선택과 같은 식((100+끝)/(100+시작)−1) · 거꾸로 골라도 · 수익금 = 누적 수익 차 · 값이 없으면 null · 한 점이면 없음',
    st && st.i === 1 && st.j === 3 && st.from === '2026-01-03' && st.to === '2026-01-05'
    && near(st.rates.my, (104.5 / 110 - 1) * 100) && near(st.rates.c, (126 / 105 - 1) * 100) && st.rates.z === null
    && st.ev0 === 110 && st.ev1 === 104.5 && near(st.profit, -5.5) && M.retRangeStats(rr, 2, 2, []) === null && M.retRangeStats([], 0, 1, []) === null);
  const tmOff = M.normalizeMobileRet({ tm: false });
  ok('#RS2 매수·매도 깃발 켜기 = 이 기기 보기 설정(처음 켬)', M.normalizeMobileRet({}).tm === true && tmOff.tm === false);
  const all = [
    { date: '2026-11-03', evalAmount: 100, effectivePrincipal: 100 },
    { date: '2026-11-04', evalAmount: 110, effectivePrincipal: 100 },
  ];
  const tc = { twr: new Map([['2026-11-03', 0], ['2026-11-04', 10]]), cumProfit: new Map([['2026-11-03', 0], ['2026-11-04', 10]]), okCount: new Map([['2026-11-03', 1], ['2026-11-04', 2]]) };
  const ir = U.buildIntChartRows(all, tc, [{ code: 'A', active: true }], { A: { '2026-11-03': 200, '2026-11-04': 220 } });
  ok('#RS3 비교 종목 그날 종가(compNPoint)도 행에 — 매수·매도 깃발(compTradeDots)이 쓴다', ir.length === 2 && ir[1].comp1Point === 220 && near(ir[1].comp1Rate, 10));
  const rcs = read('src/components/MobileReturnChart.tsx');
  const sd = read('src/hooks/useStockData.ts');
  const ap = read('src/App.tsx');
  const ut = read('src/utils.ts');
  ok('#RS4 시안 C — 위 칩 줄·이름 줄 없음 · 머리 「⚙ N」 단추 하나로 고르기 창(내 자산·시장 지수·비교 종목 빼기·찾기·매매 표시) · 선 끝 이름표 · 매매·구간·기간 −/+ = 차트 아래 줄',
    !/data-comp-chip/.test(rcs) && !/legendVals/.test(rcs) && /aria-label="차트 항목" title="차트 항목" aria-haspopup="dialog" onClick=\{openFind\}/.test(rcs)
    && /aria-label="차트 항목 고르기"/.test(rcs) && /aria-label=\{`\$\{it\.label\} 빼기`\}/.test(rcs) && /data-line-tag=\{t\.name\}/.test(rcs) && /\{t\.name && <rect/.test(rcs)
    && /role="toolbar" aria-label="차트 도구"/.test(rcs) && /aria-label="매수·매도 표시"/.test(rcs) && /aria-label="구간 비교"/.test(rcs)
    && M.retShortName('my') === '' && M.retShortName('sp500') === 'S&P500' && M.retShortName('c', 'gpiq', 'Goldman Sachs Nasdaq') === 'GPIQ'
    && M.retShortName('c', '458730', 'TIGER 미국배당다우존스') === '미국배당다우' && M.retShortName('c', '069500', 'KODEX 200') === '200');
  ok('#RS5 찾기 창 = 이름·코드 찾기(useStockHits) · 비면 보유 종목 · 고르면 PC와 같은 비교 종목에 더함(handleAddCompStockCode) · 빼기(handleRemoveCompStockCode)',
    /useStockHits\(q, \{ enabled: find, markets: FIND_MK/.test(rcs) && /useHeldStocks\(\)/.test(rcs) && /onAddComp\(code, h\.name \|\| code\)/.test(rcs) && /onRemoveComp\(code\)/.test(rcs)
    && /const handleAddCompStockCode = /.test(sd) && /const handleRemoveCompStockCode = /.test(sd) && /handleAddCompStockCode, handleRemoveCompStockCode,|handleAddCompStockCode,\s*handleRemoveCompStockCode/.test(sd)
    && /onAddComp=\{handleAddCompStockCode\}/.test(ap) && /onRemoveComp=\{handleRemoveCompStockCode\}/.test(ap)
    && /onAddComp=\{onAddComp\} onRemoveComp=\{onRemoveComp\}/.test(mv) && /export function useHeldStocks\(\)/.test(read('src/components/StockSuggest.tsx')));
  ok('#RS6 매수·매도 깃발 = PC 계좌 차트와 같은 compTradeDots · 계좌 = 그 계좌 매매(activeTrades) · 대시보드 = 모든 계좌(watchTrades)',
    /compTradeDots\(rows, comps, trades, acct\.usd \? 'us' : 'kr'\)/.test(rcs) && /<TradeMarkShape key=\{t\.key\}/.test(rcs) && /<TradeMarkPop pop=\{markPop\}/.test(rcs)
    && /trades=\{trades\} onAddComp=\{onAddComp\}/.test(mv) && /trades=\{watchTrades\} onAddComp=\{onAddComp\}/.test(mv)
    && /row\[`comp\$\{ci \+ 1\}Point`\]/.test(ut));
  ok('#RS7 구간 = 마우스 끌기 · 두 손가락 · 「구간」 뒤 한 손가락 → 구간 수익률 줄 · 「이 구간으로 보기」 = 직접 기간(끝이 마지막 날이면 종료일 비움)',
    /e\.pointerType === 'mouse' \|\| selModeRef\.current \? 'sel' : 'cross'/.test(rcs) && /s\.mode = 'two'/.test(rcs) && /aria-label="구간 비교"/.test(rcs)
    && /retRangeStats\(rows, sel\.a, sel\.b/.test(rcs) && /aria-label="구간 수익률"/.test(rcs)
    && /patch\(\{ win: MOBILE_RET_CUSTOM, from: stats\.from, to: stats\.j >= n - 1 \? '' : stats\.to \}\)/.test(rcs));
}

// ── 계좌 화면 「수익률」·「관심종목」 단추(사용자 요청 2026-12-15) ──
if (U) {
  const near = (a, b) => a != null && b != null && Math.abs(a - b) < 1e-9;
  const acctRows = [
    { date: '2026-11-02', evalAmount: 0, principalAmount: 0, principalReturnRate: null, cumProfit: 0 },
    { date: '2026-11-03', evalAmount: 100, principalAmount: 100, principalReturnRate: 0, cumProfit: 0 },
    { date: '2026-11-04', evalAmount: 110, principalAmount: 100, principalReturnRate: 10, cumProfit: 10 },
    { date: '2026-11-05', evalAmount: 121, principalAmount: 110, principalReturnRate: 21, cumProfit: 11 },
  ];
  const twr = new Map([['2026-11-03', 0], ['2026-11-04', 10], ['2026-11-05', 21]]);
  const shm = { A: { '2026-11-03': 200, '2026-11-04': 220, '2026-11-05': 180 } };
  const full = U.buildAcctChartRows(acctRows, null, twr, [{ code: 'A', active: true }, { code: 'B', active: false }], shm);
  const win = U.buildAcctChartRows(acctRows, '2026-11-04', twr, [{ code: 'A', active: true }], shm);
  ok('#AR1 계좌 수익률 행 = PC 계좌 차트와 같은 규칙 — 평가·원금은 그대로 · 첫 평가>0 행의 누적 TWR이 0% · 기간 시작에서 다시 0% · 원금 수익률이 없는 날은 null',
    full.length === 4 && full[0].returnRate === null && near(full[1].returnRate, 0) && near(full[2].returnRate, 10) && near(full[3].returnRate, 21)
    && full[3].evalAmount === 121 && full[3].costAmount === 110 && full[3].cumProfit === 11
    && win.length === 2 && near(win[0].returnRate, 0) && near(win[1].returnRate, (1.21 / 1.1 - 1) * 100));
  ok('#AR2 비교 종목 = 기간 첫 종가 대비 · 끈 종목·시세 없는 종목은 null',
    near(full[1].comp1Rate, 0) && near(full[2].comp1Rate, 10) && near(full[3].comp1Rate, -10) && full.every(r => r.comp2Rate === null)
    && near(win[0].comp1Rate, 0) && near(win[1].comp1Rate, (180 / 220 - 1) * 100)
    && U.buildAcctChartRows([], null, twr, [], shm).length === 0 && U.buildAcctChartRows(acctRows, '2027-01-01', twr, [], shm).length === 0);
}
if (M) {
  ok('#AR3 해외 계좌 금액 눈금 = 달러(K·M)', M.fmtUsdShort(1234567) === '$1.23M' && M.fmtUsdShort(12345) === '$12.3K' && M.fmtUsdShort(123456) === '$123K'
    && M.fmtUsdShort(999) === '$999' && M.fmtUsdShort(-2500) === '-$2.5K' && M.fmtUsdShort('x') === '$0');
}
{
  const rc = read('src/components/MobileReturnChart.tsx');
  const app3 = read('src/App.tsx');
  const wl = read('src/components/WatchlistPopup.tsx');
  ok('#AR4 PC 계좌 차트와 휴대폰 「수익률」이 같은 행 함수(buildAcctChart) — 한쪽만 고쳐지지 않게',
    /const buildAcctChart = useCallback\(\(dates\) => \{/.test(app3) && /const finalChartData = useMemo\(\(\) => buildAcctChart\(filteredDates\), \[buildAcctChart, filteredDates\]\);/.test(app3)
    && /const mobileAcctRet = useCallback\(\(\) => \{[\s\S]{0,400}?return \{ rows: buildAcctChart\(dates\), twr: accountTwrByDate, usd: activePortfolioAccountType === 'overseas' \};/.test(app3)
    && /acctRet=\{mobileAcctRet\}/.test(app3));
  ok('#AR5 계좌 「수익률」 화면은 기간만 자른다(buildAcctChartRows) · 표 없음 · 따로 계산 없음',
    /import \{[^}]*\bbuildAcctChartRows\b[^}]*\} from '\.\.\/utils';/.test(rc) && /if \(acct\) return buildAcctChartRows\(hist, winStart, acct\.twr, comps, stockHistoryMap\);/.test(rc)
    && /const sheetOpen = !acct && prefs\.sheet;/.test(rc) && !/rebaseTwr\(|computeDailyMetricsSeries/.test(rc));
  ok('#AR6 계좌 화면 단추 넷(수익률·분배금·매매내역·관심종목) · 수익률은 계좌 화면 덮개(뒤로 가기 = 계좌) · 관심종목은 뒤로 가기 = 닫기',
    /data-acct-btn="ret" onClick=\{\(\) => openAcctView\('ret'\)\}/.test(mv) && /data-acct-btn="watch" onClick=\{openWatch\}/.test(mv)
    && /\{acctView === 'ret' && canAcctRet && \(\s*<ErrorBoundary label="수익률">\s*<AcctReturnChart get=\{acctRet\}/.test(mv)
    && /if \(watchPushedRef\.current\) \{ watchPushedRef\.current = false; closeWatchRef\.current\?\.\(\); return; \}/.test(mv)
    && /watchOpen=\{showWatchlist\}\s*onOpenWatchlist=\{\(\) => setShowWatchlist\(true\)\}\s*onCloseWatchlist=\{\(\) => setShowWatchlist\(false\)\}/.test(app3));
  ok('#AR7 휴대폰 관심종목 = 같은 WatchlistPopup을 화면 가득(variant page) · 휴대폰 덮개 위(z 1050) · 감싼 칸은 늘 같은 div(다시 마운트 없음)',
    /<div style=\{mobile\.active && showWatchlist \? \{ position: 'fixed', inset: 0, zIndex: 1050 \} : undefined\}>\s*<WatchlistPopup\s*variant=\{mobile\.active \? 'page' : 'popup'\}/.test(app3)
    && /if \(!open\) return null;/.test(wl) && /if \(isPage\) return panel;/.test(wl));
}
{
  // 휴대폰 관심종목 모양(사용자 확정 2026-12-16 시안 B — 종목명이 잘려 어떤 종목인지 모르던 것)
  const app4 = read('src/App.tsx').replace(/\r\n/g, '\n');
  const wl = read('src/components/WatchlistPopup.tsx').replace(/\r\n/g, '\n');
  const row = (wl.match(/\{compact \? \(\n\s*\/\/ 휴대폰 줄\(시안 B\)[\s\S]*?\n\s*\) : \(\n\s*<div\n\s*data-watch-row/) || [''])[0];
  ok('#WL1 App이 휴대폰 화면일 때만 compact를 넘긴다(별도 창·PC 팝업은 그대로)',
    /variant=\{mobile\.active \? 'page' : 'popup'\}\s*compact=\{mobile\.active\}/.test(app4) && /\n  compact = false,\n/.test(wl) && /\n  onOpenChart = null,\n\}\) \{/.test(wl));
  ok('#WL2 휴대폰은 그룹 목록을 닫은 채 열고, 휴대폰으로 바뀌면 닫는다 · 접힌 세로 막대 없음',
    /useState\(\(\) => !\(compact \|\| \(isPage &&/.test(wl) && /useEffect\(\(\) => \{ if \(compact\) setSidebarOpen\(false\); \}, \[compact\]\);/.test(wl)
    && /\) : !compact && \(\s*\/\* 접힌 사이드바/.test(wl));
  ok('#WL3 그룹 = 위쪽 칩 줄(고르기) + 연필 = 그룹 목록 화면 가득(고르면 닫힘) · 그 동안 종목 칸은 숨김',
    /\{compact && !sidebarOpen && shownGroups\.length > 0 && \(\(\) => \{[\s\S]{0,1200}?<div data-watch-chips[\s\S]{0,1200}?onClick=\{\(\) => setActiveGroupId\(g\.id\)\}/.test(wl)
    && /onClick=\{\(\) => \{ setGroupSheet\(false\); setSidebarOpen\(true\); \}\}/.test(wl)
    && /\$\{compact \? '!w-full' : ''\}`\} style=\{\{ width: SIDEBAR_W \}\}/.test(wl)
    && /onClick=\{\(\) => \{ setActiveGroupId\(g\.id\); if \(compact\) setSidebarOpen\(false\); \}\}/.test(wl)
    && /\$\{compact && sidebarOpen \? 'hidden' : ''\}/.test(wl));
  ok('#WL12 시안 A(2026-12-19) — 칩 줄 = 그룹 순서 맨 앞 CHIP_PIN개(보는 그룹이 밖이면 맨 앞에 더함) + 자리 고정 「전체 N」 → 판(찾기 · 위 줄 · 모든 그룹 · 편집) · 고르면 닫힘',
    /const CHIP_PIN = 4;/.test(wl)
    && /const head = shownGroups\.slice\(0, CHIP_PIN\);/.test(wl)
    && /activeGroup && !head\.some\(\(g\) => g\.id === activeGroup\.id\) \? \[activeGroup, \.\.\.head\] : head/.test(wl)
    && /data-watch-all[\s\S]{0,120}?setGroupSheet\(true\)/.test(wl)
    && /전체 \{shownGroups\.length\}/.test(wl)
    && /\{compact && !sidebarOpen && groupSheet && \(\(\) => \{/.test(wl)
    && /const pick = \(g\) => \{ setActiveGroupId\(g\.id\); setGroupSheet\(false\); \};/.test(wl)
    && /aria-label="그룹 이름 찾기"[\s\S]{0,200}?text-base/.test(wl)
    && /shownGroups\.slice\(CHIP_PIN\)\.map\(chip\)/.test(wl));
  ok('#WL4 휴대폰 줄 = 첫 줄 종목명 전체 폭 · 둘째 줄 미니차트(72) · 현재가·기준가 · 등락율 칸 — 값은 PC와 같은 v(viewByCode)·q·hold',
    !!row && /flex-1 min-w-0 truncate text-left text-\[15px\]/.test(row) && /<Sparkline points=\{v\.points \|\| \[\]\} rate=\{v\.rate\} avgs=\{holdAvgs\(hold\)\} marks=\{tm\} width=\{72\} height=\{26\} \/>/.test(row)
    && /formatChangeRate\(v\.rate\)/.test(row) && /fmtPrice\(s\.market, v\.base\.price\)/.test(row) && /onClick=\{\(\) => viewStock\(s, q\)\}/.test(row)
    && /onClick=\{\(\) => refreshRow\(s\)\}/.test(row) && (row.match(/onClick=\{\(\) => openChart\(s, q\)\}/g) || []).length === 2 && !/openChartWindow\(s, q\)/.test(row)
    && !/windowRate\(|watchPeriodWindow\(|\.reduce\(/.test(row));
  ok('#WL5 휴대폰 지우기는 두 번(삭제 확인 칸) · 입력 칸 글자 16px(아이폰 확대 막기)',
    /onClick=\{\(\) => setRmConfirmId\(s\.id\)\}/.test(row) && /onClick=\{\(\) => \{ removeStock\(s\.id\); setRmConfirmId\(null\); \}\}/.test(row)
    && /const sidebarInput = `[^`]*\$\{compact \? 'py-2 text-base'/.test(wl) && /\$\{compact \? 'py-2 text-base' : 'py-1\.5 text-xs'\}/.test(wl));
  ok('#WL6 휴대폰 머리 한 줄 = 종목 수 · 기간 · 선택(이동·복사) · 등락율 정렬(cycleSort) · 분배금(toggleDiv) · 안내 문구 없음',
    /\{activeStocks\.length >= 1 && \(compact \? \([\s\S]{0,400}?\{sortedStocks\.length\}종목 · \{periodShort\}[\s\S]{0,200}?data-watch-select[\s\S]{0,700}?onClick=\{cycleSort\}[\s\S]{0,700}?onClick=\{toggleDiv\}/.test(wl)
    && /\{isHoldGroup \? \(!compact && \(/.test(wl) && /isAutoGroup \? \(!compact && \(/.test(wl));
}
{
  // 관심종목 → 종목 차트(사용자 확정 2026-12-16 시안 A — 보유종목 차트처럼 앱 안에서) · 대시보드 「관심종목」 단추
  const app5 = read('src/App.tsx').replace(/\r\n/g, '\n');
  const wl = read('src/components/WatchlistPopup.tsx').replace(/\r\n/g, '\n');
  const mv5 = read('src/components/MobileView.tsx').replace(/\r\n/g, '\n');
  const sc = read('src/components/MobileStockChart.tsx').replace(/\r\n/g, '\n');
  ok('#WL7 휴대폰(compact)에서 종목 누름 = onOpenChart(앱 안 차트) · 비교 차트·종목 상세는 같은 openChartWindow·viewStock · PC·별도 창은 그대로 차트 창',
    /const openChart = \(s, q\) => \{\n\s*if \(compact && typeof onOpenChart === 'function' && s\?\.code\) \{/.test(wl)
    && /compare: \(\) => openChartWindow\(s, q\), detail: \(\) => viewStock\(s, q\),/.test(wl)
    && /onOpenChart=\{mobile\.active \? setWatchChart : null\}/.test(app5)
    && /useEffect\(\(\) => \{ if \(!\(showWatchlist && mobile\.active\)\) setWatchChart\(null\); \}, \[showWatchlist, mobile\.active\]\);/.test(app5));
  ok('#WL8 차트 = 같은 MobileStockChart를 관심종목 위(z 1060, body 포털) · 보유 = holdingsFor·holdingAvg(관심종목과 같은 함수) · 매매 = watchTrades · 여러 계좌면 매매 내역 없음',
    /const WATCH_CHART_Z = 1060;/.test(mv5) && /import \{ holdingsFor, holdingAvg, tradeMarksFor \} from '\.\.\/watchlistChart';/.test(mv5)
    && /createPortal\(\s*<div data-watch-chart style=\{\{ position: 'fixed', inset: 0, zIndex: WATCH_CHART_Z,/.test(mv5)
    && /avg=\{holdingAvg\(wchHold\)\?\.avg \|\| 0\}/.test(mv5) && /trades=\{watchTrades\}/.test(mv5)
    && /sub=\{wch\.sub\} hold=\{wchHold\} multiAcct=\{wchAccts\.length > 1\} noTrade=\{wchAccts\.length > 1\}/.test(mv5)
    && /watchChart=\{showWatchlist \? watchChart : null\}\s*onCloseWatchChart=\{\(\) => setWatchChart\(null\)\}\s*watchHoldings=\{watchHoldings\}\s*watchTrades=\{watchTrades\}/.test(app5));
  ok('#WL9 뒤로 가기 = 창(매매·메뉴) → 차트 → 관심종목 · 둘을 함께 닫을 때 history.go 한 번(popstate 한 번)',
    /if \(wchPushedRef\.current\) \{\n\s*if \(wchBackRef\.current\?\.\(\)\) \{/.test(mv5)
    && /if \(n\) \{\s*ignorePopRef\.current = true;\s*try \{ window\.history\.go\(-n\); \}/.test(mv5)
    && /if \(menuOpen\) \{ setMenuOpen\(false\); return true; \}/.test(sc));
  ok('#WL10 시안 A 머리 = 코드·시장 · 큰 현재가 · 「내 보유」(계좌별 펼침은 여러 계좌일 때만) · ⋯ 메뉴 · 금액 가리기',
    /data-watch-price/.test(sc) && /data-watch-hold/.test(sc) && /aria-label="더보기"/.test(sc) && /role="menuitem"/.test(sc)
    && /const holdSum = useMemo\(\(\) => holdingAvg\(holdList\), \[holdList\]\);/.test(sc) && /const multiHold = holdList\.length > 1;/.test(sc)
    && /hideAmounts \? '••••'/.test(sc));
  ok('#WL11 대시보드(내 자산)에 「관심종목」 단추 — 계좌 화면과 같은 openWatch',
    /data-dash-btn="watch" onClick=\{openWatch\}/.test(mv5) && /data-acct-btn="watch" onClick=\{openWatch\}/.test(mv5));
  {
    const mv = read('src/components/MobileView.tsx');
    ok('#HD1 대시보드 보유종목 줄을 누르면 펼친 칸(종목코드·수익률·전일대비·오늘 손익) · 주식 줄만 「차트」',
      /data-merged-open=/.test(mv) && /setOpenRow\(open \? '' : hk\)/.test(mv) && /holdMarketOf\(h\) && \(/.test(mv) && /openChart\(hk\)/.test(mv));
    ok('#HD2 보유종목 차트 = 모든 계좌의 내 보유·매매(watchHoldings·watchTrades) · 뒤로 가기 = 같은 chartId 길',
      /holdingsFor\(watchHoldings, dashChart\.code, dashMarket\)/.test(mv) && /trades=\{watchTrades\} C=\{C\} onClose=\{closeChart\} acct=\{dashAcct\}/.test(mv) && /holdingQuotes/.test(mv) && /import \{[^}]*holdingQuotes[^}]*\} from '\.\.\/mobileView'/.test(mv));
  }
}

if (M && M.normalizeMobileCmp) {
  const { normalizeMobileCmp, MOBILE_CMP_DEFAULT, MOBILE_CMP_MAX, MOBILE_CMP_KEY } = M;
  const n = normalizeMobileCmp({ idx: ['sp500', 'bad', 'sp500'], st: [{ code: ' qqq ', name: 'QQQ', mk: 'us', on: true }, { code: 'qqq' }, { code: '' }, { code: '005930', name: '삼성전자', on: false }, { code: 'A' }, { code: 'B' }, { code: 'C' }] });
  ok('#CM1 비교 설정 다듬기 = 아는 지수만·겹침 없음 · 코드 대문자·겹침·빈 코드 뺌 · 4개까지 · 켜짐 그대로',
    JSON.stringify(n.idx) === '["sp500"]' && n.st.length === MOBILE_CMP_MAX && n.st[0].code === 'QQQ' && n.st[0].mk === 'us' && n.st[1].on === false && n.st[1].mk === 'kr');
  ok('#CM2 깨진 값 = 처음 값 · 칸 이름', JSON.stringify(normalizeMobileCmp('x')) === JSON.stringify(MOBILE_CMP_DEFAULT) && MOBILE_CMP_KEY === 'assPage:mobileChartCmp:v1');
  ok('#CM3 「종가」 보기만 price: true로 남김 · 그 밖은 칸 없음(= 수익률 보기 기본)', normalizeMobileCmp({ idx: [], st: [], price: true }).price === true && !('price' in normalizeMobileCmp({ price: 'yes' })));
}

{
  // 아이폰 홈 화면 앱(black-translucent)은 화면이 시계 줄 밑까지 올라간다 — 위 칸(‹ 돌아가기)이 가려져 돌아갈 수 없던 것(사용자 신고 2026-12-19)
  const html = read('index.html').replace(/\r\n/g, '\n'), mvS = read('src/components/MobileView.tsx').replace(/\r\n/g, '\n'), wlS = read('src/components/WatchlistPopup.tsx').replace(/\r\n/g, '\n');
  const safe = /paddingTop: 'env\(safe-area-inset-top, 0px\)'/;
  ok('#SA1 viewport-fit=cover(안전 여백 값이 0이 아니게)', /viewport-fit=cover/.test(html) && /black-translucent/.test(html));
  ok('#SA2 휴대폰 덮개·관심종목 차트·관심종목 화면 = 위 안전 여백(시계 줄 밑으로 위 칸이 숨지 않게)',
    safe.test((mvS.match(/zIndex: MOBILE_Z, [^\n]*/) || [''])[0]) && safe.test((mvS.match(/zIndex: WATCH_CHART_Z, [^\n]*/) || [''])[0]) && safe.test((wlS.match(/\? \{ position: 'fixed', inset: 0[^\n]*/) || [''])[0]));
}

console.log(`\n${fail ? '❌' : '✅'} verify:mobile-view — ${pass} 통과 / ${fail} 실패`);
process.exit(fail ? 1 : 0);
