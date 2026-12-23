// 관심종목 「사진으로 목록 만들기」(사용자 요청 2026-12-23) — 증권사 앱의 관심종목 화면 캡처 → 관심 그룹 + 종목. 순수 로직(화면·fetch·저장소 없음).
// 사진은 기기 안의 글자 인식(src/screenOcr.ts)으로만 읽는다 — 서버로 보내지 않는다.
// 읽는 차례: 글줄(0~1 비율 좌표) → parseWatchPhoto(탭 줄 · 전체 수 · 종목) → pickWatchTab(어느 탭을 보고 있나 — 글자가 바탕과 가장 또렷한 탭)
//   → mergeWatchPhotos(같은 탭 이름끼리 한 목록 · 스크롤해 찍은 여러 장은 코드로 한 번만) → resolveWatchStocks(코드 ↔ 이름 확인)
//   → 넣기·되돌리기는 watchlistGroups.planWatchAdd·applyWatchPlans·undoWatchPlans(종목 이동·복사와 같은 함수).
// 실제 화면 고정본 = 미래에셋 M-STOCK 「관심종목」(verify:watch-photo의 FX).
import { nameEq, nameLike, nameStarts, normName } from './etfBrand.ts';

export interface PhotoLine { text: string; conf: number; x0: number; y0: number; x1: number; y1: number }
export interface PhotoTab { text: string; x0: number; y0: number; x1: number; y1: number }
// code '' = 이름만 보인 줄(코드가 없는 화면 · 아래가 잘린 끝 줄)
export interface PhotoStock { code: string; name: string; market: 'kr' | 'us' }
export interface PhotoPage { title: string; tabs: PhotoTab[]; total: number | null; stocks: PhotoStock[] }
export interface PhotoSet { title: string; total: number | null; stocks: PhotoStock[]; photos: number; titles?: string[] }

const cy = (l: { y0: number; y1: number }) => (l.y0 + l.y1) / 2;
const hOf = (l: { y0: number; y1: number }) => Math.max(1e-6, l.y1 - l.y0);
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

// ── 종목코드 줄 ──
// 국내 = 6자(첫 네 자리 숫자 · 다섯째는 숫자나 글자(0204S0) · 끝은 숫자, 우선주만 K·L·M). 글자 인식이 헷갈리는 O·I 등은 숫자 자리에서만 되돌린다.
const DIG: Record<string, string> = { O: '0', Q: '0', D: '0', I: '1', L: '1', '|': '1', Z: '2', S: '5', B: '8' };
export function fixKrCode(raw: string): string {
  const s = String(raw || '').toUpperCase();
  if (!/^[0-9A-Z|]{6}$/.test(s)) return '';
  let out = '';
  for (let i = 0; i < 6; i++) {
    const c = s[i];
    if (i < 4) out += DIG[c] || c;
    else if (i === 4) out += c === 'O' ? '0' : c === 'I' || c === '|' ? '1' : c;   // 다섯째 자리에 I·O 는 쓰이지 않는다
    else out += /[KLM]/.test(c) ? c : (DIG[c] || c);
  }
  return /^\d{4}[0-9A-Z][0-9KLM]$/.test(out) ? out : '';
}
const KR_MARK = 'ETF|ETN|ELW|REITS?|리츠|KOSPI|KOSDAQ|KONEX|KRX|NXT|코스피|코스닥|코넥스|주식|우선주|통합';
const US_MARK = 'NASDAQ|NASD|NYSE|AMEX|ARCA|BATS|나스닥|뉴욕|아멕스|미국|USA?';
const KR_LINE = new RegExp(`^(?:(${KR_MARK})\\s*[·:|.,-]?\\s*)?([0-9OQDILZSB|][0-9A-Z|]{5})$`, 'i');
const US_LINE = new RegExp(`^(?:${US_MARK})\\s*[·:|.,-]?\\s*([A-Z]{1,5}(?:[.\\-][A-Z])?)$`, 'i');
export function codeOfLine(text: string): { code: string; market: 'kr' | 'us'; marked: boolean } | null {
  const t = String(text || '').trim();
  const u = t.match(US_LINE);
  if (u && !/^(?:KOSPI|KOSDAQ)$/i.test(u[1])) return { code: u[1].toUpperCase(), market: 'us', marked: true };
  const k = t.match(KR_LINE);
  if (!k) return null;
  // 표시(ETF 등)가 없는 여섯 글자는 숫자가 다섯 자리 이상일 때만(「KODEX2」 같은 이름이 코드로 읽히지 않게)
  if (!k[1] && (k[2].match(/\d/g) || []).length < 5) return null;
  const code = fixKrCode(k[2]);
  return code ? { code, market: 'kr', marked: !!k[1] } : null;
}

const HEAD_RE = /^종목\s*(?:명)?/;
const COUNT_RE = /^(\d{1,3})\s*(?:개|종목)$/;
const PRICE_RE = /^[$₩]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$|^[$₩]?\d{1,7}(?:\.\d{1,4})?$/;
const LETTER_RE = /[A-Za-z가-힣]/;
// 종목 이름이 아닌 화면 글(머리줄·메뉴·탭 옆 단추)
const CHROME_RE = /^(?:<?\s*관심\s*(?:종목|그룹)?|종목명?|현재가.*|등락.*|대비|전일.*|거래(?:량|대금)|통합.*|전체=?|편집|추가|정렬|봉|홈|메뉴|잔고.*|주문|MY|더보기|검색|국내.*|해외.*|시장|순위|뉴스|설정|최근\s*(?:조회|본).*)$/i;
const tidy = (s: string) => String(s || '').replace(/[<>‹›«»|=•·*]+/g, ' ').replace(/\s+/g, ' ').trim();

export function parseWatchPhoto(input: PhotoLine[]): PhotoPage {
  const lines = (Array.isArray(input) ? input : []).filter(l => l && String(l.text || '').trim() && l.x1 > l.x0 && l.y1 > l.y0)
    .slice().sort((a, b) => cy(a) - cy(b) || a.x0 - b.x0);
  const page: PhotoPage = { title: '', tabs: [], total: null, stocks: [] };
  if (!lines.length) return page;

  // 코드 줄 — 가장 많이 모인 왼쪽 자리(종목 칸)에 있는 것만
  const coded = lines.map(l => ({ l, c: codeOfLine(l.text) })).filter(x => x.c && x.l.x0 < 0.5) as { l: PhotoLine; c: { code: string; market: 'kr' | 'us'; marked: boolean } }[];
  const colX = coded.length ? median(coded.map(x => x.l.x0)) : 0;
  const codes = coded.filter(x => Math.abs(x.l.x0 - colX) < 0.06);
  const unit = median((codes.length ? codes.map(x => x.l) : lines).map(hOf));

  // 머리줄 「종목명 25개 · 현재가 …」 — 전체 수와 표가 시작하는 자리
  const heads = lines.filter(l => HEAD_RE.test(l.text.trim()) && l.x0 < 0.4 && (!codes.length || cy(l) < cy(codes[0].l)));
  const head = heads.length ? heads[heads.length - 1] : null;
  if (head) {
    const inRow = [head, ...lines.filter(l => l !== head && Math.abs(cy(l) - cy(head)) < hOf(head) * 0.7 && l.x0 < 0.5)];
    for (const l of inRow) {
      const m = l.text.trim().match(COUNT_RE) || l.text.trim().match(/^종목명?\s*\(?(\d{1,3})\s*개?\)?$/);
      if (m) { page.total = Number(m[1]); break; }
    }
  }
  const top = head ? head.y1 : 0;

  // 탭 줄 = 머리줄(없으면 첫 종목) 바로 위에서 가장 가까운 글줄 한 줄
  const edge = head ? head.y0 : codes.length ? codes[0].l.y0 - unit * 2.2 : 0;
  const above = lines.filter(l => l.y1 <= edge + unit * 0.3 && l.y0 > edge - unit * 7 && l.conf >= 0.7);
  const names = above.filter(l => LETTER_RE.test(l.text) && !CHROME_RE.test(l.text.trim()) && tidy(l.text).length >= 1 && tidy(l.text).length <= 20);
  if (names.length) {
    const last = names[names.length - 1];
    const row = names.filter(l => Math.abs(cy(l) - cy(last)) < hOf(last) * 0.7).sort((a, b) => a.x0 - b.x0);
    page.tabs = row.map(l => ({ text: tidy(l.text), x0: l.x0, y0: l.y0, x1: l.x1, y1: l.y1 }));
    if (page.tabs.length === 1) page.title = page.tabs[0].text;
  }

  const isName = (l: PhotoLine) => {
    const t = l.text.trim();
    return LETTER_RE.test(t) && !codeOfLine(t) && !CHROME_RE.test(t) && l.conf >= 0.5 && !(t.length === 1 && !/[가-힣]/.test(t));
  };
  const seen = new Set<string>();
  const push = (s: PhotoStock) => {
    const key = s.code || normName(s.name);
    if (!key || seen.has(key)) return;
    seen.add(key);
    page.stocks.push(s);
  };

  if (codes.length) {
    // 이름 = 앞 종목의 코드 줄과 이 코드 줄 사이, 같은 왼쪽 자리의 글(두 줄로 나뉜 이름은 띄어쓰기 없이 잇는다 — 낱말 가운데서 줄이 바뀐다)
    let from = top;
    for (const { l, c } of codes) {
      const mine = lines.filter(n => n !== l && cy(n) > from && cy(n) < cy(l) - unit * 0.3 && cy(l) - cy(n) < unit * 5 && Math.abs(n.x0 - colX) < 0.05 && isName(n));
      push({ code: c.code, name: tidy(mine.map(n => n.text.trim()).join('')), market: c.market });
      from = cy(l) + unit * 0.3;
    }
    // 아래가 잘린 끝 줄(이름과 값은 보이는데 코드 줄은 화면 밖) — 이름으로 찾는다
    for (const s of nameRows(lines.filter(l => cy(l) > from), colX, 0.05, unit, isName)) push(s);
  } else {
    const left = lines.filter(l => cy(l) > top && l.x0 < 0.4 && isName(l));
    const x = left.length ? median(left.map(l => l.x0)) : 0;
    for (const s of nameRows(lines.filter(l => cy(l) > top), x, 0.08, unit, isName)) push(s);
  }
  return page;
}

// 코드가 안 보이는 화면 — 왼쪽 이름(붙은 두 줄은 한 이름) 오른쪽에 값이 있는 줄만 종목으로
function nameRows(body: PhotoLine[], x: number, tol: number, unit: number, isName: (l: PhotoLine) => boolean): PhotoStock[] {
  const left = body.filter(l => Math.abs(l.x0 - x) < tol && isName(l));
  const nums = body.filter(l => l.x0 > x + 0.15 && PRICE_RE.test(l.text.trim()) && l.text.replace(/\D/g, '').length >= 3);
  const groups: PhotoLine[][] = [];
  for (const l of left) {
    const g = groups[groups.length - 1];
    if (g && l.y0 - g[g.length - 1].y1 < unit * 0.25) g.push(l); else groups.push([l]);
  }
  const out: PhotoStock[] = [];
  for (const g of groups) {
    const y0 = g[0].y0 - unit * 0.6, y1 = g[g.length - 1].y1 + unit * 0.6;
    if (!nums.some(n => cy(n) > y0 && cy(n) < y1)) continue;
    const name = tidy(g.map(l => l.text.trim()).join(''));
    if (normName(name).length >= 2) out.push({ code: '', name, market: 'kr' });
  }
  return out;
}

// ── 보고 있는 탭 ── 탭마다 글자와 바탕의 밝기 차이(고른 탭만 또렷하다 — M-STOCK 어두운 화면 실측 235 대 70 · 밝은 화면도 같은 셈)
export function tabInk(rgba: ArrayLike<number>, W: number, H: number, tab: PhotoTab): number {
  const x0 = Math.max(0, Math.floor(tab.x0 * W)), x1 = Math.min(W, Math.ceil(tab.x1 * W));
  const y0 = Math.max(0, Math.floor(tab.y0 * H)), y1 = Math.min(H, Math.ceil(tab.y1 * H));
  const hist = new Array(256).fill(0);
  let n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * W + x) * 4;
    hist[(rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8]++; n++;
  }
  if (n < 20) return 0;
  const at = (q: number) => { let a = 0; for (let v = 0; v < 256; v++) { a += hist[v]; if (a >= n * q) return v; } return 255; };
  const bg = at(0.5);
  return Math.max(at(0.95) - bg, bg - at(0.05));
}
// 뚜렷이 앞서는 탭이 없으면(모두 같은 밝기) 화면 가운데에 놓인 탭, 그것도 없으면 '' — 이름은 화면에서 고칠 수 있다
export function pickWatchTab(tabs: PhotoTab[], ink: number[]): string {
  const list = Array.isArray(tabs) ? tabs : [];
  if (list.length <= 1) return list[0]?.text || '';
  const rank = list.map((t, i) => ({ t, v: Number(ink?.[i]) || 0 })).sort((a, b) => b.v - a.v);
  if (rank[0].v > 0 && rank[0].v >= rank[1].v * 1.35) return rank[0].t.text;
  const mid = list.filter(t => t.x0 <= 0.5 && t.x1 >= 0.5);
  return mid.length === 1 ? mid[0].text : '';
}

// ── 여러 장 ── 같은 탭 이름은 한 목록 · 이름을 모르는 장은 앞 장에 잇는다 · 겹쳐 찍은 종목은 한 번
const titleKey = (s: string) => String(s || '').replace(/\s+/g, '').toLowerCase();
export function mergeWatchPhotos(pages: PhotoPage[]): PhotoSet[] {
  const sets: PhotoSet[] = [];
  const all = (Array.isArray(pages) ? pages : []).filter(p => p && p.stocks?.length);
  const named = [...new Set(all.map(p => titleKey(p.title)).filter(Boolean))];
  const only = named.length === 1 ? all.find(p => p.title)!.title : '';   // 이름을 읽은 장이 한 목록뿐이면 이름줄이 안 보이는 장도 그 목록
  for (const p0 of all) {
    const p = p0.title || (p0.tabs || []).length > 1 ? p0 : { ...p0, title: only };
    const key = titleKey(p.title);
    let set = key ? sets.find(s => titleKey(s.title) === key) : sets[sets.length - 1];
    if (!set) { set = { title: p.title || '', total: null, stocks: [], photos: 0 }; sets.push(set); }
    set.photos++;
    if (p.total != null) set.total = Math.max(set.total || 0, p.total);
    for (const s of p.stocks) {
      const i = set.stocks.findIndex(x => (s.code && x.code ? s.code === x.code : sameName(s.name, x.name)));
      if (i < 0) set.stocks.push({ ...s });
      else if (!set.stocks[i].code && s.code) set.stocks[i] = { ...s };   // 잘린 끝 줄(이름만)이 다음 장에서 코드와 함께 보임
    }
  }
  return sets;
}
// 비어 있는 그룹에서 올린 사진 — 어느 탭을 찍었든 한 묶음(그 그룹에 넣는다). titles = 그 묶음의 사진 속 이름들(다음 장도 그 그룹으로 보내려고)
export const mergeIntoOne = (pages: PhotoPage[]): PhotoSet[] => mergeWatchPhotos((pages || []).map(p => ({ ...p, title: '' })))
  .map(s => ({ ...s, titles: [...new Set((pages || []).map(p => p?.title).filter(Boolean))] as string[] }));
const sameName = (a: string, b: string) => !!a && !!b && (nameEq(a, b) || nameStarts(a, b) || nameStarts(b, a));

// ── 코드 ↔ 이름 확인 ── 공식 이름을 붙이고, 코드를 한두 글자 잘못 읽었으면 이름으로 바로잡는다. 못 가리면 st 'pick'(사용자가 고른다)
export interface ResolvedStock extends PhotoStock { photo: string; st: 'ok' | 'pick' }
export interface WatchPhotoDeps {
  etf: () => Promise<{ code: string; name: string }[] | null>;              // 국내 ETF 전체 목록
  info: (market: 'kr' | 'us', code: string) => Promise<{ name: string } | null>;
  search: (name: string) => Promise<{ code: string; name: string } | null>;  // 이름 → 코드(공식 이름까지 확인된 것만)
}
const LIKE_OK = 0.55;
export async function resolveWatchStocks(stocks: PhotoStock[], deps: WatchPhotoDeps): Promise<ResolvedStock[]> {
  const etf = (await deps.etf().catch(() => null)) || [];
  const byCode = new Map(etf.map(e => [String(e.code).toUpperCase(), e.name]));
  const one = async (s: PhotoStock): Promise<ResolvedStock> => {
    const base = { ...s, photo: s.name };
    const byName = async () => {
      if (!s.name) return null;
      const hit = etf.filter(e => nameEq(e.name, s.name));
      if (hit.length === 1) return hit[0];
      return deps.search(s.name).catch(() => null);
    };
    if (s.code) {
      const official = (s.market === 'kr' ? byCode.get(s.code) : '') || (await deps.info(s.market, s.code).catch(() => null))?.name || '';
      if (official && (!s.name || s.market === 'us' || nameEq(official, s.name) || nameLike(s.name, official) >= LIKE_OK)) return { ...base, name: official, st: 'ok' };
      const alt = await byName();
      if (alt) return { ...base, code: String(alt.code).toUpperCase(), name: alt.name, market: 'kr', st: 'ok' };
      // 조회가 닿지 않음 = 사진대로(목록에서 시세를 다시 받는다) · 공식 이름이 사진과 다름 = 사용자가 고른다
      return official ? { ...base, st: 'pick' } : { ...base, name: s.name || s.code, st: 'ok' };
    }
    const alt = await byName();
    return alt ? { ...base, code: String(alt.code).toUpperCase(), name: alt.name, st: 'ok' } : { ...base, st: 'pick' };
  };
  const out: ResolvedStock[] = new Array(stocks.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, stocks.length) }, async () => { while (next < stocks.length) { const i = next++; out[i] = await one(stocks[i]); } }));
  // 바로잡은 뒤 같은 코드가 된 줄은 하나로
  const seen = new Set<string>();
  return out.filter(s => { if (s.st !== 'ok') return true; const k = `${s.market}:${s.code}`; if (seen.has(k)) return false; seen.add(k); return true; });
}
