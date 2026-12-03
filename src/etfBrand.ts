// 국내 ETF 운용사·상표(브랜드) 표 + 이름 맞추기 (⚠️ import 0 · enum/namespace 금지 — scripts/verify-etf-brand.mjs가 Node 타입 스트리핑으로 직접 import한다)
//
// 발단(사용자 2026-12-03): 미래에셋 거래내역 분배금 사진의 「KB RISE 미국AI밸류체인데일리고…」가 계좌의 「RISE 미국AI밸류체인데일리고정커버드콜」과
//   맞지 않아 「이 계좌에 없는 종목」. 증권사 화면은 운용사 이름을 앞에 붙이고(KB·삼성·신한…), 운용사는 상표를 바꾼다(KBSTAR→RISE …).
// 열쇠 = 운용사 이름을 떼고 상표(지금·옛)를 운용사 표시 #ID# 로 바꾼 글 — 「KB RISE X」「RISE X」「KBSTAR X」「KB X」는 모두 #KB#X.
// ⚠️ 상표는 경계에서만 — 영문 상표 뒤에 영문이 붙으면(SOLUM) 상표 아님 · 한글 상표 뒤에 한글이 붙으면(파워로직스) 상표 아님.
// ⚠️ 운용사 이름만 있으면 빈칸 뒤일 때만 뗀다(「삼성전자」「KB금융」「신한지주」는 그대로).
// ⚠️ 다른 운용사의 같은 이름(「KODEX 미국S&P500」↔「TIGER 미국S&P500」)은 어느 단계에서도 같다고 하지 않는다.
// 상표가 바뀌면: 종목 새로고침이 공식 이름으로 바꾸고(useStockData) 그때 learnEtfRename이 옛·새 상표를 같은 운용사로 배운다
//   (이 기기 localStorage `etfBrandLearned_v1` — 상표 글자와 운용사 표시만, 사용자와 무관한 공통 자료).

export interface EtfIssuer { id: string; name: string; alias: string[]; brand: string[]; old?: string[] }

// 2026-12 조사(운용사 21곳 + 상표 바꾼 곳). 새 상표는 brand 맨 앞, 옛 상표는 old.
export const ETF_ISSUERS: EtfIssuer[] = [
  { id: 'SAMSUNG', name: '삼성자산운용', alias: ['삼성', 'SAMSUNG'], brand: ['KODEX'] },
  { id: 'MIRAE', name: '미래에셋자산운용', alias: ['미래에셋', 'MIRAE'], brand: ['TIGER'] },
  { id: 'KB', name: 'KB자산운용', alias: ['KB', '케이비'], brand: ['RISE'], old: ['KBSTAR'] },                    // 2024-07
  { id: 'KIM', name: '한국투자신탁운용', alias: ['한국투자', '한투'], brand: ['ACE'], old: ['KINDEX'] },               // 2022-10
  { id: 'SHINHAN', name: '신한자산운용', alias: ['신한', 'SHINHAN'], brand: ['SOL'], old: ['SMART'] },
  { id: 'HANWHA', name: '한화자산운용', alias: ['한화', 'HANWHA'], brand: ['PLUS'], old: ['ARIRANG'] },               // 2024-08
  { id: 'KIWOOM', name: '키움투자자산운용', alias: ['키움'], brand: ['KIWOOM'], old: ['KOSEF', 'HEROES', '히어로즈'] },
  { id: 'NH', name: 'NH아문디자산운용', alias: ['NH Amundi', 'NH-Amundi', 'NH아문디', 'NH-아문디', '엔에이치아문디', 'NH'], brand: ['HANARO'] },
  { id: 'HANA', name: '하나자산운용', alias: ['하나'], brand: ['1Q'], old: ['KTOP'] },
  { id: 'WOORI', name: '우리자산운용', alias: ['우리'], brand: ['WON'], old: ['WOORI'] },
  { id: 'TIMEFOLIO', name: '타임폴리오자산운용', alias: ['타임폴리오'], brand: ['TIME'], old: ['TIMEFOLIO'] },        // 2026-01-22
  { id: 'IBK', name: 'IBK자산운용', alias: ['IBK', '아이비케이'], brand: ['IBK'], old: ['ITF'] },                    // 2026-05
  { id: 'MIDAS', name: '마이다스에셋자산운용', alias: ['마이다스에셋', '마이다스'], brand: ['MIDAS'], old: ['마이다스'] }, // 2026-04-23
  { id: 'DAISHIN', name: '대신자산운용', alias: ['대신'], brand: ['대신343', 'DAISHIN343'] },
  { id: 'ASSETPLUS', name: '에셋플러스자산운용', alias: ['에셋플러스'], brand: ['에셋플러스'] },
  { id: 'YURIE', name: '유리자산운용', alias: ['유리'], brand: ['TREX'] },
  { id: 'DB', name: 'DB자산운용', alias: ['DB', '디비'], brand: ['마이티', 'MIGHTY'] },
  { id: 'HEUNGKUK', name: '흥국자산운용', alias: ['흥국'], brand: ['HK', '흥국'] },
  { id: 'KYOBO', name: '교보악사자산운용', alias: ['교보악사', '교보'], brand: ['파워', 'POWER'] },
  { id: 'KIVAM', name: '한국투자밸류자산운용', alias: ['한국투자밸류', '한국밸류'], brand: ['VITA'] },
  { id: 'IM', name: '아이엠에셋자산운용', alias: ['아이엠에셋', 'iM에셋', '아이엠', 'iM'], brand: ['아이엠에셋', 'iM'] },
  { id: 'VI', name: '브이아이자산운용', alias: ['브이아이', 'VI'], brand: ['FOCUS'] },
  { id: 'BNK', name: 'BNK자산운용', alias: ['BNK', '비엔케이'], brand: ['BNK'] },
  { id: 'SAMSUNGACT', name: '삼성액티브자산운용', alias: ['삼성액티브'], brand: ['KoAct'] },
  { id: 'TRUSTON', name: '트러스톤자산운용', alias: ['트러스톤'], brand: ['TRUSTON'] },
  { id: 'HYUNDAI', name: '현대자산운용', alias: ['현대'], brand: ['UNICORN'] },
  { id: 'KCGI', name: 'KCGI자산운용', alias: ['KCGI'], brand: ['KCGI'] },
];

// 종목 이름 비교용 — 띄어쓰기·점·괄호 등을 걷고 대문자로(holdingsPhoto가 다시 내보낸다).
export function normName(s: unknown): string {
  return String(s ?? '').toUpperCase().replace(/[\s·.\-_()（）[\]{}'"`/&+]/g, '');
}

// ── 배운 상표(종목 새로고침에서 옛 이름 → 공식 이름이 상표만 바뀐 것) ──
const LS_KEY = 'etfBrandLearned_v1';
const LEARN_MAX = 60;
const TOKEN_RE = /^[A-Za-z0-9가-힣&]{2,12}$/;
const ID_RE = /^[A-Z0-9가-힣:&]{1,24}$/;
let learned: { b: string; id: string }[] | null = null;
let brandCache: { tok: string; id: string; hangulEnd: boolean; digitEnd: boolean }[] | null = null;
const lsGet = (): any => { try { return (globalThis as any).localStorage || null; } catch { return null; } };
function learnedList(): { b: string; id: string }[] {
  if (learned) return learned;
  learned = [];
  try {
    const raw = lsGet()?.getItem(LS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    if (Array.isArray(arr)) for (const x of arr.slice(-LEARN_MAX)) if (x && TOKEN_RE.test(String(x.b)) && ID_RE.test(String(x.id))) learned.push({ b: String(x.b).toUpperCase(), id: String(x.id) });
  } catch { learned = []; }
  return learned;
}
// 시험용 — 배운 상표를 비운다(저장소도).
export function resetLearnedBrands(): void {
  learned = [];
  brandCache = null;
  try { lsGet()?.removeItem(LS_KEY); } catch { /* 저장소 없음 */ }
}
export function learnedBrands(): { b: string; id: string }[] { return learnedList().map(x => ({ ...x })); }

function brands() {
  if (brandCache) return brandCache;
  const map = new Map<string, string>();
  for (const x of learnedList()) map.set(x.b, x.id);
  for (const is of ETF_ISSUERS) for (const b of [...is.brand, ...(is.old || [])]) map.set(b.toUpperCase(), is.id);
  brandCache = [...map.entries()].map(([tok, id]) => ({ tok, id, hangulEnd: /[가-힣]$/.test(tok), digitEnd: /[0-9]$/.test(tok) }))
    .sort((a, b) => b.tok.length - a.tok.length);
  return brandCache;
}
export function brandIssuer(token: unknown): string | null {
  const t = String(token ?? '').trim().toUpperCase();
  const hit = brands().find(b => b.tok === t);
  return hit ? hit.id : null;
}
// s의 i 자리에서 시작하는 상표(경계까지) — 없으면 null
function brandAt(s: string, i: number): { tok: string; id: string; end: number } | null {
  const up = s.toUpperCase();
  for (const b of brands()) {
    if (up.startsWith(b.tok, i)) {
      const end = i + b.tok.length, c = s.charAt(end);
      if (!c || /\s/.test(c)) return { tok: b.tok, id: b.id, end };
      if (/[A-Za-z]/.test(c)) continue;
      if (b.hangulEnd && /[가-힣]/.test(c)) continue;
      if (b.digitEnd && /[0-9]/.test(c)) continue;
      return { tok: b.tok, id: b.id, end };
    }
  }
  return null;
}
const ALIAS_LIST = ETF_ISSUERS.flatMap(is => is.alias.map(a => ({ a, id: is.id }))).sort((x, y) => y.a.length - x.a.length);
const ALIAS_ID = new Map(ALIAS_LIST.map(x => [x.a.toUpperCase(), x.id]));
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ALIAS_RE = new RegExp(`^(${ALIAS_LIST.map(x => esc(x.a)).join('|')})(?:투자신탁운용|투자자산운용|에셋자산운용|자산운용|신탁운용|운용)?(\\s*)`, 'i');

// 이름 풀기 — id = 운용사 표시(상표나 운용사 이름에서) · rest = 상표 뒤 글 · lead = 떼어 낸 앞부분
//   via 'brand' = 상표가 있음 · 'issuer' = 운용사 이름 + 빈칸만(상표를 모름 — word = 그 뒤 첫 영문 낱말, 새 상표일 수 있음)
export interface EtfName { id: string | null; brand: string | null; via: 'brand' | 'issuer' | ''; rest: string; lead: string; word: string }
export function parseEtfName(name: unknown): EtfName {
  const s = String(name ?? '').trim();
  const m = ALIAS_RE.exec(s);
  if (m) {
    const b = brandAt(s, m[0].length);
    if (b) return { id: b.id, brand: b.tok, via: 'brand', rest: s.slice(b.end).trim(), lead: s.slice(0, m[0].length).trim(), word: '' };
  }
  const b0 = brandAt(s, 0);
  if (b0) return { id: b0.id, brand: b0.tok, via: 'brand', rest: s.slice(b0.end).trim(), lead: '', word: '' };
  if (m && m[2]) {
    const rest = s.slice(m[0].length).trim();
    const w = /^([A-Za-z][A-Za-z0-9&]{1,11})\s+\S/.exec(rest);
    return { id: ALIAS_ID.get(m[1].toUpperCase()) || null, brand: null, via: 'issuer', rest, lead: s.slice(0, m[0].length).trim(), word: w ? w[1] : '' };
  }
  return { id: null, brand: null, via: '', rest: s, lead: '', word: '' };
}

// 증권사가 붙인 운용사 이름만 뗀 이름 — 「KB RISE X」→「RISE X」 · 「미래에셋TIGER X」→「TIGER X」 · 「KB KBSTAR X」→「KBSTAR X」 · 「KBSTAR X」 그대로
export function stripEtfIssuer(name: unknown): string {
  const s = String(name ?? '').trim();
  const p = parseEtfName(s);
  return p.lead ? s.slice(p.lead.length).trim() : s;
}

// 비교 모양들 — 그냥 이름 · #운용사#상표 뒤 글 · 운용사 이름만 뗀 이름. 끝의 … 는 걷는다(잘린 이름).
const ELLIPSIS_RE = /[\s…⋯·.]+$/;
const MARK_RE = /^#[^#]*#/;
const bodyOf = (f: string) => f.replace(MARK_RE, '');
export function nameForms(name: unknown): string[] {
  const s = String(name ?? '').replace(ELLIPSIS_RE, '').trim();
  if (!s) return [];
  const out = [normName(s).replace(/#/g, '')];
  const p = parseEtfName(s);
  if (p.id) {
    const rest = p.via === 'issuer' && p.word ? p.rest.slice(p.word.length) : p.rest;
    out.push(`#${p.id}#${normName(rest).replace(/#/g, '')}`);
  }
  if (p.via === 'issuer') out.push(normName(p.rest).replace(/#/g, ''));
  return [...new Set(out.filter(f => bodyOf(f)))];
}
// 글자 인식이 자주 헷갈리는 것 — 대문자 I · 소문자 l · 세로줄 | (「미국AI」를 「미국Al」로 읽음). 양쪽에 같이 쓴다.
const fold = (f: string) => f.replace(/[L|]/g, 'I');
const formsOf = (name: unknown, loose: boolean) => (loose ? nameForms(name).map(fold) : nameForms(name));

// 같은 종목 이름인가(운용사 이름·옛 상표를 넘어서). loose = 글자 인식 실수(I·l) 무시.
export function nameEq(a: unknown, b: unknown, loose = false): boolean {
  const A = formsOf(a, loose), B = new Set(formsOf(b, loose));
  return A.some(f => B.has(f));
}
// part가 full의 앞부분인가(잘린 이름) — part의 상표 뒤 글이 min자 이상일 때만.
export function nameStarts(full: unknown, part: unknown, min = 4, loose = false): boolean {
  const F = formsOf(full, loose);
  return formsOf(part, loose).some(p => bodyOf(p).length >= min && F.some(f => f.startsWith(p)));
}
// 거의 같은가(0~1) — 잘린 이름은 앞부분끼리. ⚠️ 서로 다른 운용사의 상표면 0.
export function nameNear(part: unknown, full: unknown): number {
  const pa = parseEtfName(part), pb = parseEtfName(full);
  if (pa.id && pb.id && pa.id !== pb.id) return 0;
  let best = 0;
  for (const x of formsOf(part, true)) for (const y of formsOf(full, true)) {
    const mx = (MARK_RE.exec(x) || [''])[0], my = (MARK_RE.exec(y) || [''])[0];
    if (mx !== my) continue;
    const a = bodyOf(x), b0 = bodyOf(y);
    if (a.length < 4 || b0.length < 4) continue;
    const b = b0.length > a.length ? b0.slice(0, a.length) : b0;
    best = Math.max(best, sim(a, b));
  }
  return best;
}
function sim(a: string, b: string): number {
  const m = a.length, n = b.length;
  if (!m || !n) return 0;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return 1 - prev[n] / Math.max(m, n);
}

// 종목 새로고침: 옛 이름 → 공식 이름이 첫 낱말(상표)만 바뀌었으면 두 상표를 같은 운용사로 배운다.
// 둘 다 아는 상표인데 운용사가 다르면(운용사가 바뀐 종목) 배우지 않는다. 배우면 true.
const firstWord = (s: string) => { const m = /^(\S+)\s+(\S[\s\S]*)$/.exec(s.trim()); return m ? { w: m[1], rest: m[2] } : null; };
export function learnEtfRename(oldName: unknown, newName: unknown): boolean {
  const a = firstWord(String(oldName ?? '')), b = firstWord(String(newName ?? ''));
  if (!a || !b) return false;
  const wa = a.w.toUpperCase(), wb = b.w.toUpperCase();
  if (wa === wb || !TOKEN_RE.test(wa) || !TOKEN_RE.test(wb)) return false;
  const ra = normName(a.rest), rb = normName(b.rest);
  if (ra.length < 2 || ra !== rb) return false;
  const ia = brandIssuer(wa), ib = brandIssuer(wb);
  if (ia && ib) return false;
  const list = learnedList();
  if (ia) list.push({ b: wb, id: ia });
  else if (ib) list.push({ b: wa, id: ib });
  else { const id = `L:${wb}`; list.push({ b: wa, id }, { b: wb, id }); }
  while (list.length > LEARN_MAX) list.shift();
  brandCache = null;
  try { lsGet()?.setItem(LS_KEY, JSON.stringify(list)); } catch { /* 저장소 없음·가득 참 — 이번 접속 동안만 */ }
  return true;
}
