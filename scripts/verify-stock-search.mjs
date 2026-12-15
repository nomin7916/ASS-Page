#!/usr/bin/env node
// 종목 이름 찾기 목록 검증.   실행: npm run verify:stock-search
//
// 발단(사용자 2026-12-15): "종목 이름을 치면 비슷한 이름이 뜨면서 고르면 종목코드와 함께 적용 … 「미국 배당」·「미국 배당 다우존스」·
//   「타이거 미국」처럼 몇 글자만 쳐도 그 종목의 풀 종목명과 종목코드가 포트폴리오 테이블과 관심 종목에 · 수익률 차트도 ·
//   그 종목을 조회하는 모든 곳에".
// 구성 ① src/stockSearch.ts 직접 import — 찾는 말 나누기(한글 상표 읽기 타이거 → TIGER)·점수·순위(보유 먼저)·네이버 답 읽기
//      ② 배선 — 포트폴리오 표(종목명·코드 칸) · 관심종목 추가 · 수익률 차트 비교 종목 칩 · 종목 차트 창 · 백테스트 · App 보유 후보 · api 길
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const ok = (label, cond) => { if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`); } };
const eq = (label, a, b) => ok(`${label} (${JSON.stringify(a)} === ${JSON.stringify(b)})`, JSON.stringify(a) === JSON.stringify(b));
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');

console.log('\n── 파트① 찾기·순위 (src/stockSearch.ts 직접 import) ──');
let S = null;
try {
  S = await import(pathToFileURL(join(ROOT, 'src/stockSearch.ts')).href);
} catch (e) {
  if (e && e.code === 'ERR_UNKNOWN_FILE_EXTENSION') console.log(`  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 파트①을 건너뜁니다 (${e.code}).`);
  else { fail++; console.log(`  ✗ 모듈 로드 실패 — ${e && (e.code || e.message)}`); }
}

if (S) {
  const etf = [
    { code: '458730', name: 'TIGER 미국배당다우존스', mk: 'kr', tag: 'ETF' },
    { code: '458760', name: 'TIGER 미국배당다우존스타겟커버드콜2호', mk: 'kr', tag: 'ETF' },
    { code: '446720', name: 'SOL 미국배당다우존스', mk: 'kr', tag: 'ETF' },
    { code: '402970', name: 'ACE 미국배당다우존스', mk: 'kr', tag: 'ETF' },
    { code: '360750', name: 'TIGER 미국S&P500', mk: 'kr', tag: 'ETF' },
    { code: '069500', name: 'KODEX 200', mk: 'kr', tag: 'ETF' },
    { code: '0241D0', name: 'KODEX 미국AI전력핵심인프라', mk: 'kr', tag: 'ETF' },
  ];
  const held = S.heldStockCands([
    { acct: 'ISA', code: '446720', name: 'SOL 미국배당다우존스', mk: 'kr' },
    { acct: '연금', code: '446720', name: 'SOL 미국배당', mk: 'kr' },
    { acct: '해외', code: 'AAPL', name: '애플', mk: 'us' },
  ]);
  const rank = (q, opt = { markets: ['kr'] }) => S.rankStockHits(q, [held, etf], opt);
  const codes = (q, opt) => rank(q, opt).map(h => h.code);

  // 찾는 말 나누기
  eq('#Q1 「타이거 미국 배당」 — 그대로·붙여서·상표 영문', S.stockSearchQueries('타이거 미국 배당'), ['타이거 미국 배당', '타이거미국배당', 'TIGER 미국 배당']);
  ok('#Q2 빈 말 — 묻지 않음', S.stockSearchQueries('   ').length === 0);
  ok('#Q3 코드 모양 — AAPL·005930·0241D0 은 코드 · 「미국」은 아님', S.looksLikeStockCode('AAPL') && S.looksLikeStockCode('005930') && S.looksLikeStockCode('0241D0') && !S.looksLikeStockCode('미국'));

  // 이름 일부·띄어쓰기·초성·한글 상표
  const r1 = rank('미국 배당');
  ok('#R1 「미국 배당」 — 미국배당다우존스 4종이 모두 나옴', ['458730', '458760', '446720', '402970'].every(c => r1.some(h => h.code === c)));
  ok('#R2 「미국 배당」 — 보유 종목(SOL)이 같은 점수 가운데 맨 위 · 계좌 둘 묶음', r1[0].code === '446720' && JSON.stringify(r1[0].held) === JSON.stringify(['ISA', '연금']));
  ok('#R2b 보유 종목 이름은 공식 이름(목록)이 이긴다', r1[0].name === 'SOL 미국배당다우존스');
  eq('#R3 「미국배당」(붙여 씀)도 같은 종목들', codes('미국배당').slice().sort(), ['402970', '446720', '458730', '458760']);
  ok('#R4 「미국 배당 다우존스」 — 이어 쓴 이름', codes('미국 배당 다우존스').includes('458730'));
  ok('#R5 「ㅁㄱㅂㄷ」 초성', codes('ㅁㄱㅂㄷ').includes('458730'));
  ok('#R6 「미국배」 — 쓰는 중(마지막 글자 조합 중)도', codes('미국배').includes('402970'));
  const t = rank('타이거 미국');
  ok('#R7 「타이거 미국」 — TIGER 종목만 맨 앞', t.length >= 3 && t.slice(0, 3).every(h => h.name.startsWith('TIGER')));
  ok('#R8 「타이거미국배당」 — TIGER 미국배당…', codes('타이거미국배당')[0] === '458730');
  ok('#R9 「에이스 미국」 — ACE', codes('에이스 미국')[0] === '402970');
  ok('#R10 「에스앤피」 — TIGER 미국S&P500', codes('에스앤피').includes('360750'));
  ok('#R11 「tiger 다우」 — 낱말 여럿', codes('tiger 다우').includes('458730'));
  // 코드로
  const c1 = rank('458730');
  ok('#C1 코드 그대로 — 그 종목이 1000점으로 맨 위', c1[0].code === '458730' && c1[0].score === 1000);
  ok('#C2 코드 앞부분 「4587」', codes('4587').includes('458730') && codes('4587').includes('458760'));
  ok('#C3 영문 섞인 국내 코드 「0241d0」(소문자)', codes('0241d0')[0] === '0241D0');
  // 시장 거르기
  ok('#M1 국내 계좌 표 — 해외 종목(애플)은 나오지 않음', !codes('애플').includes('AAPL'));
  ok('#M2 해외 계좌 표 — 애플', codes('애플', { markets: ['us'] })[0] === 'AAPL');
  ok('#M3 시장을 안 주면 모두', codes('애플', {}).includes('AAPL'));
  // 맞지 않는 말
  ok('#N1 「없는종목이름」 — 0건', rank('없는종목이름').length === 0);
  ok('#N2 같은 이름 그대로 950', S.scoreStockName('에이스침대', '089470', '에이스침대').score === 950);
  // 네이버 자동완성 답 읽기
  const ac = S.stockCandsFromAc({ query: 'x', items: [
    { code: 'AAPL', name: '<b>애플</b>', nationCode: 'USA', reutersCode: 'AAPL.O', typeName: '나스닥', category: 'stock' },
    { code: '458730', name: 'TIGER 미국배당다우존스', nationCode: 'KOR', typeName: 'ETF', category: 'stock' },
    { code: 'KOSPI', name: '코스피', category: 'index', nationCode: 'KOR' },
  ] });
  ok('#A1 네이버 답 — 미국(나스닥) 애플 · 국내 ETF · 지수는 뺌', ac.length === 2 && ac.some(c => c.code === 'AAPL' && c.mk === 'us' && c.name === '애플') && ac.some(c => c.code === '458730' && c.mk === 'kr'));
  ok('#A2 모르는 모양의 답 — 빈 목록(오류 없음)', Array.isArray(S.stockCandsFromAc(null)) && S.stockCandsFromAc('x').length === 0);
  const pc = S.plainStockCands([{ code: '458730', name: 'TIGER 미국배당다우존스' }, { code: 'QQQ', name: 'Invesco QQQ' }], 'ETF');
  ok('#P1 코드·이름 목록 — 국내 6자 = kr · 티커 = us', pc[0].mk === 'kr' && pc[1].mk === 'us' && pc[0].tag === 'ETF');
}

console.log('\n── 파트② 배선 ──');
const sug = read('src/components/StockSuggest.tsx');
const sugC = stripComments(sug);
ok('#W1 StockSuggest — stockSearch(순위·보유·목록) + api(ETF 목록·자동완성) 사용', /import \{ rankStockHits, heldStockCands, plainStockCands \} from '\.\.\/stockSearch';/.test(sug) && /import \{ searchStockSuggest, krEtfCandidates \} from '\.\.\/api';/.test(sug));
ok('#W2 StockSuggest — body 포털 · 줄 mousedown 막기(입력 칸 포커스 지킴)', /createPortal\(/.test(sugC) && /onMouseDown=\{\(e\) => e\.preventDefault\(\)\}/.test(sugC));
ok('#W3 StockSuggest — 브라우저 저장소를 쓰지 않음(검색 답은 탭 메모리)', !/localStorage|sessionStorage/.test(sugC));
ok('#W4 StockSuggest — 한글 조합 중 키는 넘김 · ↑↓ Enter Esc', /isComposing/.test(sugC) && /'ArrowDown'/.test(sugC) && /'Enter'/.test(sugC) && /'Escape'/.test(sugC));
ok('#W5 StockSuggest — export setStockSearchHeld · useStockHits · StockHitTag', /export function setStockSearchHeld\(/.test(sug) && /export function useStockHits\(/.test(sug) && /export function StockHitTag\(/.test(sug));

const api = stripComments(read('src/api.ts'));
ok('#W6 api — stockSearch import · searchStockSuggest·krEtfCandidates export', /from '\.\/stockSearch';/.test(api) && /export const searchStockSuggest = /.test(api) && /export const krEtfCandidates = /.test(api));
ok('#W7 api — 네이버 자동완성은 /api/proxy(proxyJson)로만', /ac\.stock\.naver\.com\/ac\?q=/.test(api) && /searchStockSuggest[\s\S]{0,600}proxyJson\(/.test(api));

const app = read('src/App.tsx');
ok('#W8 App — 보유 후보 채우기(setStockSearchHeld + holdingCatalog import)', /import \{ setStockSearchHeld \} from '\.\/components\/StockSuggest';/.test(app) && /import \{[^}]*\bholdingCatalog\b[^}]*\} from '\.\/watchlistChart';/.test(app) && /setStockSearchHeld\(watchHoldings \? holdingCatalog\(watchHoldings\) : \[\]\)/.test(app));
ok('#W9 App — 포트폴리오 표 시장(해외 = us · 코인·간편 = 끔 · 그 밖 kr)', /suggestMarkets=\{activePortfolioAccountType === 'overseas' \? \['us'\] : \(activePortfolioAccountType === 'crypto' \|\| activePortfolioAccountType === 'simple'\) \? null : \['kr'\]\}/.test(app));

const pt = read('src/components/PortfolioTable.tsx');
ok('#W10 포트폴리오 표 — StockSuggest import·렌더', /import StockSuggest from '\.\/StockSuggest';/.test(pt) && /<StockSuggest\b/.test(pt));
ok('#W11 포트폴리오 표 — 종목명·코드 칸이 목록을 엶 · 키는 목록 먼저', /data-col="name"[^\n]*openSugg\(item\.id, 'name', e\)[^\n]*suggKey\(e, 'name'\)/.test(pt) && /data-col="code"[^\n]*openSugg\(item\.id, 'code', e\)[^\n]*suggKey\(e, 'code'\)/.test(pt));
ok('#W12 포트폴리오 표 — 고르면 코드·이름을 넣고 현재가 조회(onBlur) · 구분 이어받기', /const pickStock = \(h\) =>[\s\S]{0,900}onUpdate\(item\.id, 'code', h\.code\);[\s\S]{0,120}onUpdate\(item\.id, 'name', h\.name\);[\s\S]{0,60}onBlur\(item\.id, h\.code\);[\s\S]{0,200}onCodeChanged\(item\.id\)/.test(pt));
ok('#W13 포트폴리오 표 — 코드 칸에 이름을 쳐 놓고 나가면 코드로 조회하지 않고 되돌림', /data-col="code"[^\n]*\/\[가-힣ㄱ-ㅎ\]\/\.test\(e\.target\.value\)[^\n]*onUpdate\(item\.id, 'code', w\.code \?\? ''\); return;/.test(pt));

const wl = read('src/components/WatchlistPopup.tsx');
ok('#W14 관심종목 — StockSuggest · 고르면 addStock(h) · 보유 후보 = holdings', /import StockSuggest from '\.\/StockSuggest';/.test(wl) && /onPick=\{\(h\) => addStock\(h\)\}/.test(wl) && /held=\{heldCatalog\}/.test(wl) && /const heldCatalog = useMemo\(\(\) => holdingCatalog\(holdings\), \[holdings\]\);/.test(wl));
ok('#W15 관심종목 — 고른 종목의 시장·이름으로 추가 · 이름 글자를 코드로 넣지 않음', /market: \(picked && \(picked\.mk === 'kr'/.test(wl) && /if \(!picked && \/\[가-힣ㄱ-ㅎ\]\/\.test\(raw\)\)/.test(wl));

const cc = read('src/components/CompStockChips.tsx');
ok('#W16 수익률 차트 비교 칩 — StockSuggest · 고르면 코드·이름 + 이력 조회', /import StockSuggest from '\.\/StockSuggest';/.test(cc) && /<StockSuggest\b/.test(cc) && /const pickComp = \(h\) =>[\s\S]{0,500}handleCompStockBlur\(cur\.idx, code\);/.test(cc));
ok('#W17 비교 칩 — 이름을 쳐 놓고 나가면 들어올 때 코드로', /HANGUL_RE\.test\(v\)\) \{ const n = \[\.\.\.compStocks\]; n\[idx\] = \{ \.\.\.n\[idx\], code: cur && cur\.idx === idx \? cur\.prev : '' \}/.test(cc));
ok('#W18 비교 칩 — PortfolioChart·IntegratedDashboard 둘 다 이 칩', /<CompStockChips\b/.test(read('src/components/PortfolioChart.tsx')) && /<CompStockChips\b/.test(read('src/components/IntegratedDashboard.tsx')));

const sc = read('src/components/StockChartWindow.tsx');
ok('#W19 종목 차트 창 — 보유하지 않은 종목도 이름으로(useStockHits · kind find → onPick)', /import \{ useStockHits, StockHitTag \} from '\.\/StockSuggest';/.test(sc) && /kind: 'find'/.test(sc) && /opt\.kind === 'find' \? onPick\(\{ code: opt\.h\.code, mk: opt\.h\.mk, name: opt\.h\.name \}\)/.test(sc));

const bt = read('src/components/BacktestPage.tsx');
ok('#W20 백테스트 — StockSuggest(카탈로그 + 찾기) · 고르면 addAsset(코드, 이름) · datalist 없앰', /import StockSuggest from '\.\/StockSuggest';/.test(bt) && /onPick=\{\(h\) => addAsset\(h\.code, h\.name\)\}/.test(bt) && /extra=\{catalog\}/.test(bt) && !/<datalist id="bt-catalog">/.test(bt));

const pkg = JSON.parse(read('package.json'));
ok('#W21 package.json — verify:stock-search', pkg.scripts && pkg.scripts['verify:stock-search'] === 'node scripts/verify-stock-search.mjs');

console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
process.exit(fail ? 1 : 0);
