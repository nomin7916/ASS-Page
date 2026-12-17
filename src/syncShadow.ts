// 여러 기기 동시 사용 ②-b 첫 배포 — 그림자 실행의 계산(작업자 syncShadowWorker.ts 안에서 돈다)
// 실제 STATE로 합치기·자체 검사를 돌려만 본다 — 쓰지도 화면에 넣지도 않는다. 결과 줄에는 **자리 이름·개수·시간만**(값·이름·열쇠 없음).
// (⚠️ import = stateMerge.ts뿐 — verify:sync-shadow · 명세 「다기기_동시사용_설계_2026-12.md」 §5 ②-b)
// ⚠️ 결과 줄에 충돌의 names·base·mine·theirs, 계좌·종목 이름, 열쇠(id·날짜·코드)를 싣지 말 것 — 경로 조각은 safeSeg를 지난 것만.
import { mergeState, selfCheck, sameData, sameJson, syncOf, NON_STATE_KEYS, ITEM_AUTO_FIELDS } from './stateMerge.ts';

type Tally = Record<string, number>;
export type ShadowMem = { prev: any };
export type ShadowMsg = { kind: 'first' | 'gap' | 'changed'; rawText?: string; localText?: string };

const isArr = Array.isArray;
const isObj = (v: any) => v !== null && typeof v === 'object' && !isArr(v);
const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/;
const STAR = '[*]';
const TOP_N = 40;
const ERR_N = 12;
const SAME_BUDGET = 200;
const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
const ms = (t0: number) => Math.round(now() - t0);

export function safeSeg(s: string): string {
  return s === '#order' || NAME_RE.test(String(s)) ? String(s) : STAR;
}
export function safePath(path: string[]): string {
  return isArr(path) && path.length ? path.map(safeSeg).join('/') : '(맨 위)';
}
export function safeMsg(e: any): string {
  return String((e && e.message) || e || '')
    .replace(/(["'`]).*?\1/g, "'…'")
    .replace(/\d{3,}/g, '#')
    .slice(0, 80);
}
// 자체 검사 오류 글(`경로 — 고정 문구`)에서 열쇠 조각을 가린다
export function safeError(e: string): string {
  const s = String(e || '');
  const i = s.indexOf(' — ');
  const head = i < 0 ? s : s.slice(0, i);
  const tail = i < 0 ? '' : s.slice(i + 3);
  const out: string[] = [];
  let inKey = false;
  for (const piece of head.split('/')) {
    if (inKey) { if (piece.endsWith(']')) inKey = false; continue; }
    if (piece[0] === '[') { out.push(STAR); inKey = !piece.endsWith(']') || piece.length < 2; continue; }
    out.push(piece === '(맨 위)' || piece === '검사 중 오류' ? piece : safeSeg(piece));
  }
  return tail ? `${out.join('/')} — ${safeMsg(tail)}` : out.join('/');
}

const bump = (t: Tally, k: string) => { t[k] = (t[k] || 0) + 1; };
function top(t: Tally, n = TOP_N): { n: number; where: Tally } {
  const keys = Object.keys(t).sort((a, b) => t[b] - t[a] || (a < b ? -1 : 1));
  const where: Tally = {};
  for (const k of keys.slice(0, n)) where[k] = t[k];
  return { n: keys.reduce((s, k) => s + t[k], 0), where };
}
const unionKeys = (a: any, b: any) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])];
function put(o: any, k: string, v: any) {
  const c = { ...o };
  if (v === undefined) delete c[k]; else c[k] = v;
  return c;
}
function byId(list: any[]): Map<string, any> | null {
  const m = new Map<string, any>();
  for (const x of list) {
    if (!isObj(x) || (typeof x.id !== 'string' && typeof x.id !== 'number') || m.has(String(x.id))) return null;
    m.set(String(x.id), x);
  }
  return m;
}

// 두 묶음이 어느 칸에서 다른가 — 맨 위 칸 · 보기 설정 칸 · 계좌 칸 · 종목 칸의 이름까지만 센다(그 아래는 열쇠·값이라 세지 않는다)
// all = 글자로 다른 칸 · data = 합치기 규칙으로도 「데이터가 다르다」고 보는 칸
export function gapWhere(a: any, b: any): { same: boolean; all: { n: number; where: Tally }; data: { n: number; where: Tally } } {
  const all: Tally = {}, data: Tally = {};
  const A = isObj(a) ? a : {}, B = isObj(b) ? b : {};
  let budget = SAME_BUDGET;
  const differs = (x: any, y: any) => { if (budget <= 0) return false; budget--; return !sameData(x, y); };
  const both = (k: string, isData: boolean) => { bump(all, k); if (isData) bump(data, k); };
  const items = (x: any, y: any) => {
    const P = 'portfolios/[*]/portfolio';
    const ia = byId(x.portfolio), ib = byId(y.portfolio);
    const listData = differs({ portfolios: [x] }, { portfolios: [put(x, 'portfolio', y.portfolio)] });
    if (!ia || !ib) { both(P, listData); return; }
    if (listData) bump(data, P);
    const thin: any = {};
    for (const f of Object.keys(x)) if (!isArr(x[f]) && !isObj(x[f])) thin[f] = x[f];
    for (const id of new Set([...ia.keys(), ...ib.keys()])) {
      const p = ia.get(id), q = ib.get(id);
      if (!p || !q) { bump(all, `${P}/[*] ${p ? '(−)' : '(+)'}`); continue; }
      if (sameJson(p, q)) continue;
      for (const g of unionKeys(p, q)) {
        if (sameJson(p[g], q[g])) continue;
        const k = `${P}/[*]/${safeSeg(g)}`;
        both(k, listData && !ITEM_AUTO_FIELDS.includes(g) && differs({ portfolios: [{ ...thin, portfolio: [p] }] }, { portfolios: [{ ...thin, portfolio: [put(p, g, q[g])] }] }));
      }
    }
    if ([...ia.keys()].filter(k => ib.has(k)).join('\n') !== [...ib.keys()].filter(k => ia.has(k)).join('\n')) bump(all, `${P}#order`);
  };
  const accounts = (la: any[], lb: any[]) => {
    const ia = byId(la), ib = byId(lb);
    if (!ia || !ib) { both('portfolios', differs({ portfolios: la }, { portfolios: lb })); return; }
    for (const id of new Set([...ia.keys(), ...ib.keys()])) {
      const x = ia.get(id), y = ib.get(id);
      if (!x || !y) { both(`portfolios/[*] ${x ? '(−)' : '(+)'}`, true); continue; }
      if (sameJson(x, y)) continue;
      for (const f of unionKeys(x, y)) {
        if (sameJson(x[f], y[f])) continue;
        if (f === 'portfolio' && isArr(x[f]) && isArr(y[f])) { items(x, y); continue; }
        both(`portfolios/[*]/${safeSeg(f)}`, differs({ portfolios: [x] }, { portfolios: [put(x, f, y[f])] }));
      }
    }
    if ([...ia.keys()].filter(k => ib.has(k)).join('\n') !== [...ib.keys()].filter(k => ia.has(k)).join('\n')) bump(all, 'portfolios#order');
  };
  for (const k of unionKeys(A, B)) {
    if (NON_STATE_KEYS.includes(k) || sameJson(A[k], B[k])) continue;
    if (k === 'portfolios' && isArr(A[k]) && isArr(B[k])) { accounts(A[k], B[k]); continue; }
    if (k === 'chartPrefs' && isObj(A[k]) && isObj(B[k])) {
      for (const f of unionKeys(A[k], B[k])) {
        if (sameJson(A[k][f], B[k][f])) continue;
        both(`chartPrefs/${safeSeg(f)}`, differs({ chartPrefs: A[k] }, { chartPrefs: put(A[k], f, B[k][f]) }));
      }
      continue;
    }
    both(safeSeg(k), differs({ [k]: A[k] }, { [k]: B[k] }));
  }
  return { same: sameData(A, B), all: top(all), data: top(data) };
}

function mergeLine(base: any, mine: any, theirs: any) {
  const r = mergeState(base, mine, theirs);
  const chk = selfCheck(base, mine, theirs, r.merged);
  const where: Tally = {}, fb: Tally = {};
  for (const c of r.conflicts) bump(where, `${safePath(c.path)} · ${c.kind}${c.quiet ? ' · q' : ''}`);
  for (const f of r.fallbacks) bump(fb, `${safePath(f.path)} · ${f.why === 'key' ? 'key' : 'shape'}`);
  return {
    r,
    line: {
      check: chk.ok,
      errN: chk.errors.length,
      errs: chk.errors.slice(0, ERR_N).map(safeError),
      needWrite: r.needWrite,
      needApply: r.needApply,
      viewDiffers: r.viewDiffers,
      winner: r.winner,
      conflicts: { loud: r.conflicts.filter(c => !c.quiet).length, ...top(where, 30) },
      fallbacks: top(fb, 30),
      unknown: r.unknownLists.slice(0, TOP_N).map(s => String(s).split('.').map(x => (x === '*' ? STAR : safeSeg(x))).join('/')),
    },
  };
}

function stripTop(s: any) {
  const o: any = {};
  for (const k of Object.keys(s)) if (!NON_STATE_KEYS.includes(k)) o[k] = s[k];
  return o;
}

function parseState(text: string | undefined, what: string) {
  let v: any;
  try { v = JSON.parse(String(text)); } catch { throw new Error(`${what}: JSON 아님`); }
  if (!isObj(v)) throw new Error(`${what}: 묶음 아님`);
  return v;
}

// 한 차례 — 줄 조각을 돌려준다(시각·기기 표시는 부르는 쪽이 붙인다). mem.prev = 마지막으로 읽은 Drive 내용 그대로
export function shadowStep(mem: ShadowMem, msg: ShadowMsg): any {
  const t0 = now();
  const out: any = { kind: msg.kind, bytes: {}, ms: {} };
  if (msg.kind === 'first') {
    let t = now();
    const raw = parseState(msg.rawText, 'Drive');
    out.bytes.raw = String(msg.rawText).length;
    out.ms.parse = ms(t);
    t = now();
    const m = mergeLine(raw, raw, raw);
    const exact = sameJson(m.r.merged, stripTop(raw));
    out.ident = { ...m.line, same: sameData(m.r.merged, raw), exact, exactWhere: exact ? undefined : gapWhere(raw, m.r.merged).all, hasSync: !!syncOf(raw) };
    out.ident.ok = m.line.check && !m.line.needWrite && !m.line.needApply && m.line.conflicts.n === 0 && out.ident.same;
    out.ms.ident = ms(t);
    mem.prev = raw;
  } else if (msg.kind === 'gap') {
    if (!mem.prev) throw new Error('기준 없음');
    let t = now();
    const local = parseState(msg.localText, '이 탭');
    out.bytes.local = String(msg.localText).length;
    out.ms.parse = ms(t);
    t = now();
    out.gap = gapWhere(mem.prev, local);
    out.ms.gap = ms(t);
    t = now();
    const m = mergeLine(mem.prev, local, mem.prev);
    out.mine = { ...m.line, same: sameData(m.r.merged, local) };
    out.ms.mine = ms(t);
  } else if (msg.kind === 'changed') {
    if (!mem.prev) throw new Error('기준 없음');
    let t = now();
    const raw = parseState(msg.rawText, 'Drive');
    const local = parseState(msg.localText, '이 탭');
    out.bytes.raw = String(msg.rawText).length;
    out.bytes.local = String(msg.localText).length;
    out.ms.parse = ms(t);
    t = now();
    out.delta = gapWhere(mem.prev, raw);
    out.ms.delta = ms(t);
    t = now();
    const th = mergeLine(mem.prev, mem.prev, raw);
    out.theirs = { ...th.line, same: sameData(th.r.merged, raw) };
    out.ms.theirs = ms(t);
    t = now();
    const three = mergeLine(mem.prev, local, raw);
    out.three = three.line;
    out.ms.three = ms(t);
    t = now();
    out.gap = gapWhere(raw, local);
    out.ms.gap = ms(t);
    out.hasSync = !!syncOf(raw);
    mem.prev = raw;
  } else throw new Error('모르는 차례');
  out.ms.all = ms(t0);
  out.flag = shadowFlag(out);
  return out;
}

// 줄 하나의 판정 — bad = 자체 검사 오류·제자리 합치기가 내용을 바꿈·계산 실패(명세 §7 중단 조건 1) · odd = 살펴볼 것
export function shadowFlag(line: any): 'ok' | 'odd' | 'bad' {
  if (!line || typeof line !== 'object' || line.err) return 'bad';
  for (const k of ['ident', 'mine', 'theirs', 'three']) if (line[k] && (line[k].check !== true || line[k].errN > 0)) return 'bad';
  if (line.ident && line.ident.ok !== true) return 'bad';
  if (line.theirs && (line.theirs.same !== true || line.theirs.conflicts.n > 0)) return 'odd';
  if (line.mine && (line.mine.same !== true || line.mine.conflicts.n > 0)) return 'odd';
  if (line.ident && (line.ident.exact !== true || line.ident.fallbacks.n > 0 || line.ident.unknown.length > 0)) return 'odd';
  return 'ok';
}
