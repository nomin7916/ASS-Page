// 종목 이름 찾기(사용자 요청 2026-12-15) — 「미국 배당」·「미국배당 다우존스」·「타이거 미국」처럼 이름 몇 글자만 쳐도
// 이름이 비슷한 종목(종목명 + 종목코드)을 순서대로 보여 주고, 고르면 이름과 코드가 함께 들어간다.
// 이 파일은 순수 셈뿐이다(화면·fetch 없음) — 목록 모으기·순위·네이버 자동완성 답 읽기. 화면은 components/StockSuggest.tsx,
// 네이버 묻기는 api.searchStockSuggest·krEtfCandidates.
// ⚠️ import = watchlistChart.ts(hangulMatch — 초성·조합 중 글자)뿐 — verify:stock-search 가 직접 import 한다.
import { hangulMatch } from './watchlistChart.ts';

export type StockMk = 'kr' | 'us' | 'fund';
/** 찾기 후보 한 줄 — held = 보유 계좌(있으면), tag = ETF·코스피·나스닥 같은 꼬리표 */
export interface StockCand { code: string; name: string; mk: StockMk; held?: string[]; tag?: string }
export interface StockHit extends StockCand { score: number; hit: [number, number] | null }

export const KR_STOCK_CODE_RE = /^[0-9][0-9A-Z]{5}$/;
const US_TICKER_RE = /^[A-Z][A-Z0-9.\-]{0,9}$/;

// ETF 상표의 한글 읽기 → 영문 상표(「타이거 미국」 → TIGER 미국). 긴 것부터 맞춘다.
// ⚠️ 원래 글자도 늘 함께 맞춰 본다(「에이스침대」 · 「솔브레인」처럼 상표 읽기로 시작하는 한글 이름이 있다).
export const BRAND_READINGS: [string, string][] = [
  ['케이비스타', 'kbstar'], ['타임폴리오', 'timefolio'], ['히어로즈', 'heroes'], ['아리랑', 'arirang'],
  ['하나로', 'hanaro'], ['코덱스', 'kodex'], ['킨덱스', 'kindex'], ['코세프', 'kosef'], ['타이거', 'tiger'],
  ['라이즈', 'rise'], ['플러스', 'plus'], ['트렉스', 'trex'], ['포커스', 'focus'], ['에이스', 'ace'],
  ['에스앤피', 's&p'], ['에스엔피', 's&p'], ['키움', 'kiwoom'], ['파워', 'power'], ['원큐', '1q'], ['솔', 'sol'],
];

const clean = (s: unknown): string => String(s ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const squash = (s: string): string => s.toLowerCase().replace(/[\s·()\[\]]/g, '');

/** 한 낱말 → 맞춰 볼 글자들(원래 글자 + 상표 읽기를 영문으로 바꾼 글자) */
function tokenAlts(tok: string): string[] {
  const t = tok.toLowerCase();
  const out = [t];
  for (const [read, brand] of BRAND_READINGS) {
    if (t === read) { out.push(brand); break; }
    if (read.length >= 2 && t.startsWith(read) && t.length > read.length) { out.push(brand + t.slice(read.length)); break; }
  }
  return [...new Set(out)];
}

/** 찾는 말 → 낱말마다 맞춰 볼 글자들. 빈 말이면 []. */
export function stockQueryTokens(query: unknown): string[][] {
  const q = clean(query).slice(0, 40);
  if (!q) return [];
  return q.split(' ').filter(Boolean).slice(0, 6).map(tokenAlts);
}

/** 네이버 자동완성에 물을 말 — 친 그대로 → 띄어쓰기 없이 → 상표 읽기를 영문으로(많아야 3개) */
export function stockSearchQueries(query: unknown): string[] {
  const q = clean(query).slice(0, 40);
  if (!q) return [];
  const out = [q];
  const joined = q.replace(/\s+/g, '');
  if (joined !== q && joined.length >= 2) out.push(joined);
  const toks = q.split(' ');
  const mapped = toks.map((t) => { const a = tokenAlts(t); return a.length > 1 ? a[1].toUpperCase() : t; }).join(' ');
  if (mapped !== q) out.push(mapped);
  return [...new Set(out)].slice(0, 3);
}

/** 코드처럼 보이는 입력인가(국내 6자 · 미국 티커 · 펀드 MA:) — 엔터를 「이 코드로 넣기」로 둘지 정할 때 */
export function looksLikeStockCode(query: unknown): boolean {
  const q = clean(query).replace(/\s+/g, '');
  if (!q || /[가-힣ㄱ-ㅎ]/.test(q)) return false;
  return KR_STOCK_CODE_RE.test(q.toUpperCase()) || /^MA:/i.test(q) || /^[A-Za-z][A-Za-z.\-]{0,6}$/.test(q) || /^\d{1,6}$/.test(q);
}

/**
 * 이름·코드가 찾는 말과 맞는가 — 맞으면 { score, hit }(hit = 이름에서 칠할 구간), 아니면 null.
 * 순위: 코드 같음 1000 → 이름 같음 950 → 띄어쓰기 없이 이어서 맞음(앞머리 900 · 가운데 800−자리) → 코드 앞머리 700
 *       → 낱말마다 따로 맞음 600 · 초성(ㅅㅅㅈㅈ)·조합 중인 마지막 글자도 맞는다(watchlistChart.hangulMatch).
 */
export function scoreStockName(name: unknown, code: unknown, query: unknown): { score: number; hit: [number, number] | null } | null {
  const nm = clean(name), cd = clean(code).toUpperCase();
  const toks = stockQueryTokens(query);
  if (!toks.length) return null;
  const qCode = clean(query).replace(/\s+/g, '').toUpperCase().replace(/^MA:/, '');
  const cdKey = cd.replace(/^MA:/, '');
  if (cdKey && qCode && cdKey === qCode) return { score: 1000, hit: null };
  if (nm) {
    const nq = squash(nm);
    // 띄어쓰기 없이 이은 말(상표 읽기 바꾼 것도) — 이어서 맞으면 위로
    const joinedAlts = [...new Set([toks.map((a) => a[0]).join(''), toks.map((a) => a[a.length - 1]).join('')])];
    if (joinedAlts.includes(nq)) return { score: 950, hit: [0, nm.length] };
    for (const j of joinedAlts) {
      const h = hangulMatch(nm, j);
      if (h) return { score: h[0] === 0 ? 900 : 800 - Math.min(80, squash(nm.slice(0, h[0])).length), hit: h };
    }
  }
  if (cdKey && qCode.length >= 2 && cdKey.startsWith(qCode)) return { score: 700, hit: null };
  if (nm && toks.length > 1) {
    let first: [number, number] | null = null;
    for (const alts of toks) {
      let h: [number, number] | null = null;
      for (const a of alts) { h = hangulMatch(nm, a); if (h) break; }
      if (!h) return null;
      if (!first || h[0] < first[0]) first = h;
    }
    return { score: 600, hit: first };
  }
  return null;
}

// 같은 종목 열쇠 — 국내·미국은 코드 대문자 · 펀드는 MA: 뗀 대문자
const candKey = (c: StockCand): string => `${c.mk}:${clean(c.code).toUpperCase().replace(/^MA:/, '')}`;

/**
 * 여러 출처(보유 종목 · ETF 전체 목록 · 네이버 자동완성)를 한 목록으로 — 같은 종목은 한 줄(보유 계좌는 모은다).
 * 이름은 보유 종목의 이름보다 검색 출처(공식 이름)가 먼저다. markets = 이 칸이 받는 시장(국내 계좌 표 = ['kr']).
 * 정렬: 점수 → 보유 종목 먼저 → 이름 짧은 순 → 들어온 차례.
 */
export function rankStockHits(query: unknown, pools: (StockCand[] | null | undefined)[], opts: { markets?: StockMk[]; limit?: number } = {}): StockHit[] {
  const markets = Array.isArray(opts.markets) && opts.markets.length ? opts.markets : ['kr', 'us', 'fund'];
  const limit = Number.isInteger(opts.limit) && (opts.limit as number) > 0 ? (opts.limit as number) : 12;
  const merged = new Map<string, StockCand & { ord: number; official: boolean }>();
  let ord = 0;
  for (const pool of pools) {
    for (const c of Array.isArray(pool) ? pool : []) {
      if (!c || !markets.includes(c.mk)) continue;
      const code = clean(c.code);
      const name = clean(c.name);
      if (!code) continue;
      const isHeld = !!(c.held && c.held.length);
      const k = candKey({ ...c, code });
      const prev = merged.get(k);
      if (!prev) {
        merged.set(k, { code: c.mk === 'fund' ? code : code.toUpperCase(), name, mk: c.mk, held: isHeld ? [...c.held!] : undefined, tag: c.tag, ord: ord++, official: !isHeld && !!name });
        continue;
      }
      if (isHeld) prev.held = [...new Set([...(prev.held || []), ...c.held!])];
      // 이름 — 검색 출처(공식 이름)가 보유 종목 행에 적힌 이름보다 먼저 · 처음 온 공식 이름을 지킨다
      if (name && !isHeld && !prev.official) { prev.name = name; prev.official = true; }
      else if (name && !prev.name) prev.name = name;
      if (!prev.tag && c.tag) prev.tag = c.tag;
    }
  }
  const out: (StockHit & { ord: number })[] = [];
  for (const { official: _f, ...c } of merged.values()) {
    const s = scoreStockName(c.name, c.code, query);
    if (!s) continue;
    out.push({ ...c, score: s.score, hit: s.hit });
  }
  out.sort((a, b) => b.score - a.score || (b.held ? 1 : 0) - (a.held ? 1 : 0) || a.name.length - b.name.length || a.ord - b.ord);
  return out.slice(0, limit).map(({ ord: _o, ...h }) => h);
}

/** 보유 카탈로그(watchlistChart.holdingCatalog — { acct, code, name, mk }) → 찾기 후보(같은 종목은 한 줄 · 보유 계좌 모음) */
export function heldStockCands(catalog: unknown): StockCand[] {
  const by = new Map<string, StockCand>();
  for (const it of Array.isArray(catalog) ? catalog : []) {
    if (!it || typeof it !== 'object') continue;
    const r = it as any;
    const mk: StockMk = r.mk === 'us' || r.mk === 'fund' ? r.mk : 'kr';
    const code = clean(r.code);
    if (!code) continue;
    const k = candKey({ code, name: '', mk });
    const acct = clean(r.acct);
    let c = by.get(k);
    if (!c) { c = { code: mk === 'fund' ? code : code.toUpperCase(), name: clean(r.name), mk, held: [] }; by.set(k, c); }
    if (!c.name && clean(r.name)) c.name = clean(r.name);
    if (acct && !c.held!.includes(acct)) c.held!.push(acct);
  }
  return [...by.values()].map((c) => (c.held && c.held.length ? c : { ...c, held: undefined }));
}

/** 코드·이름만 있는 목록(백테스트 카탈로그 · ETF 목록) → 찾기 후보 */
export function plainStockCands(list: unknown, tag?: string): StockCand[] {
  const out: StockCand[] = [];
  for (const it of Array.isArray(list) ? list : []) {
    if (!it || typeof it !== 'object') continue;
    const code = clean((it as any).code).toUpperCase();
    if (!code) continue;
    const mk: StockMk = KR_STOCK_CODE_RE.test(code) ? 'kr' : US_TICKER_RE.test(code) ? 'us' : 'fund';
    out.push({ code, name: clean((it as any).name), mk, ...(tag ? { tag } : {}) });
  }
  return out;
}

/**
 * 네이버 증권 자동완성 답(ac.stock.naver.com · m.stock.naver.com 자동완성) → 국내(6자 코드)·미국(티커) 후보.
 * 모양이 바뀌어도 읽게 넓게 본다 — 객체의 code/name/nationCode/reutersCode/typeName/category, 옛 [["이름"],["코드"]] 줄.
 * 지수·시장지표(category index·marketindicator)는 뺀다 · 이름의 <b> 강조 태그는 뗀다.
 */
export function stockCandsFromAc(json: unknown, max = 40): StockCand[] {
  const out: StockCand[] = [];
  const seen = new Set<string>();
  let visits = 0;
  const add = (c: StockCand) => {
    const k = candKey(c);
    if (seen.has(k) || !c.name) return;
    seen.add(k);
    out.push(c);
  };
  const walk = (v: any, depth: number) => {
    if (v == null || typeof v !== 'object' || depth > 8 || out.length >= max || ++visits > 20000) return;
    if (Array.isArray(v)) {
      const cells = v.map((x) => (Array.isArray(x) && x.length === 1 ? x[0] : x));
      if (cells.length >= 2 && cells.every((x) => typeof x === 'string' || typeof x === 'number')) {
        const code = cells.map((x) => String(x).trim().toUpperCase()).find((x) => KR_STOCK_CODE_RE.test(x));
        const name = cells.find((x) => typeof x === 'string' && !KR_STOCK_CODE_RE.test(x.trim().toUpperCase()) && /[가-힣A-Za-z]/.test(x));
        if (code && name != null) add({ code, name: clean(name).slice(0, 80), mk: 'kr' });
        return;
      }
      for (const x of v) walk(x, depth + 1);
      return;
    }
    const name = clean(v.name ?? v.nm ?? v.itemName ?? v.stockName ?? v.korName).slice(0, 80);
    const cat = String(v.category ?? '').toLowerCase();
    const rawCode = clean(v.code ?? v.cd ?? v.itemCode ?? v.symbolCode ?? v.stockCode).toUpperCase();
    const reuters = clean(v.reutersCode).toUpperCase();
    if (name && (rawCode || reuters) && !(cat && /index|indicator|marketindex/.test(cat))) {
      const nation = String(v.nationCode ?? v.nation ?? '').toUpperCase();
      const tag = clean(v.typeName ?? v.typeCode ?? '').slice(0, 12) || undefined;
      const krCode = KR_STOCK_CODE_RE.test(rawCode) ? rawCode : KR_STOCK_CODE_RE.test(reuters) ? reuters : '';
      if ((nation === '' || nation === 'KOR' || nation === 'KR') && krCode) add({ code: krCode, name, mk: 'kr', tag });
      else if (nation === 'USA' || nation === 'US') {
        const t = US_TICKER_RE.test(rawCode) ? rawCode : reuters.replace(/\.[A-Z]{1,2}$/, '');
        if (US_TICKER_RE.test(t)) add({ code: t, name, mk: 'us', tag });
      }
    }
    for (const k of Object.keys(v)) if (v[k] && typeof v[k] === 'object') walk(v[k], depth + 1);
  };
  walk(json, 0);
  return out;
}
