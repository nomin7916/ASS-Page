// 여러 기기 동시 사용 ① — STATE(portfolio_state.json) 세 갈래 합치기 · 필드 표 · 자체 검사
// 명세 = 저장소 루트 「다기기_동시사용_설계_2026-12.md」 §3 (⚠️ import 0 — verify:state-merge)
// 세 가지를 본다: 기준(이 기기가 마지막으로 Drive와 같았던 내용) · 내 것(지금 화면) · Drive 것.
// ⚠️ 앱의 저장·받기는 아직 부르지 않는다(②-a 순서 모듈 · ②-b 그림자 계산만 부른다). 이 파일은 값을 고르기만 한다 — 읽기·쓰기·지우기 없음.
// ⚠️ 저장 묶음(App `const state = {…}`)·구조 지문(`portfolioStructureKey`)에 칸을 더하면 아래 필드 표에도 더한다
//    (verify:state-merge 가 소스를 대조한다 — 표에 없는 목록은 통째로 다뤄 한쪽 줄이 조용히 밀릴 수 있다).
// ⚠️ 기기마다 스스로 달라지는 값(시세·오늘 줄·연동 수량·보기)을 「데이터」로 치지 말 것 — 두 기기가 서로 덮어쓰며 끝없이 저장한다.

type Rule = { k: string; [x: string]: any };
type Side = 'mine' | 'theirs';
type Canon = (v: any) => string;
export type MergeConflict = { path: string[]; names: string[]; kind: 'value' | 'bundle' | 'delete-edit' | 'order'; picked: Side; quiet: boolean; base?: any; mine?: any; theirs?: any };
export type MergeResult = { merged: any; conflicts: MergeConflict[]; fallbacks: { path: string[]; why: string }[]; unknownLists: string[]; winner: Side; needWrite: boolean; needApply: boolean; viewDiffers: boolean };

const isArr = Array.isArray;
const isObj = (v: any) => v !== null && typeof v === 'object' && !isArr(v);
const isPrim = (v: any) => v === null || (typeof v !== 'object' && typeof v !== 'function' && typeof v !== 'symbol');
const has = (o: any, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const num = (v: any) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const setKey = (o: any, k: string, v: any) => {
  if (k === '__proto__') Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true });
  else o[k] = v;
};
const at = (o: any, k: string) => (isObj(o) && has(o, k) ? o[k] : undefined);
const br = (k: string) => `[${k}]`;
const unbr = (s: string) => (s.length > 1 && s[0] === '[' && s[s.length - 1] === ']' ? s.slice(1, -1) : s);

// JSON으로 적었을 때의 뜻이 같으면 같은 글자(열쇠 순서 무시 · undefined 칸은 없는 것 · NaN = null)
function makeCanon(): Canon {
  const cache = new WeakMap<object, string>();
  const canon = (v: any): string => {
    if (v === undefined || typeof v === 'function' || typeof v === 'symbol') return '~';
    if (v === null) return 'null';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'null';
    if (typeof v === 'bigint') return String(v) + 'n';
    if (typeof v !== 'object') return JSON.stringify(v);
    const hit = cache.get(v);
    if (hit !== undefined) return hit;
    let s: string;
    if (typeof v.toJSON === 'function') s = canon(v.toJSON());
    else if (isArr(v)) s = '[' + Array.from(v, (x: any) => { const c = canon(x); return c === '~' ? 'null' : c; }).join(',') + ']';
    else {
      const parts: string[] = [];
      for (const k of Object.keys(v).sort()) { const c = canon(v[k]); if (c !== '~') parts.push(JSON.stringify(k) + ':' + c); }
      s = '{' + parts.join(',') + '}';
    }
    cache.set(v, s);
    return s;
  };
  return canon;
}

export function canonText(v: any): string { return makeCanon()(v); }
export function sameJson(a: any, b: any): boolean { const c = makeCanon(); return c(a) === c(b); }

// ───────────── 규칙 종류 ─────────────
// atom  통째 3자 비교(proj = 비교할 때만 보는 모양 · soft = 데이터로 치지 않음 · pick = 충돌 때 고르기)
// local 이 기기 것(없으면 Drive 것) · theirs Drive 것 그대로 · max 큰 값 · set 모음 · slots 자리 번호
// obj   칸마다(fields·rest · bundles = 한 덩어리 칸 · pair = 리밸런싱 수량+연동) · map 자유 열쇠 · list 줄 목록(key)
// auto  표에 없는 칸 — 모양을 보고 정하고 `unknownLists`에 남긴다

const ATOM: Rule = { k: 'atom' };
const QUIET: Rule = { k: 'atom', quiet: true };
const SOFT: Rule = { k: 'atom', quiet: true, soft: true };
const LOCAL: Rule = { k: 'local' };
const VIEW: Rule = { k: 'local', view: true };
const AUTO: Rule = { k: 'auto' };
const AUTO_OBJ: Rule = { k: 'obj', rest: AUTO };
const SET: Rule = { k: 'set' };
const MAX: Rule = { k: 'max' };

const rowId = (r: any) => (isObj(r) && (typeof r.id === 'string' || typeof r.id === 'number') && String(r.id) !== '' ? String(r.id) : null);
const idOrContent = (r: any, _i: number, canon: Canon) => (rowId(r) !== null ? 'i:' + rowId(r) : 'c:' + canon(r));
const AUTO_LIST: Rule = { k: 'list', key: rowId, of: AUTO };

const byId = (of: Rule, extra: any = {}): Rule => ({ k: 'list', key: idOrContent, of, dupOk: true, ...extra });
const mapOf = (of: Rule, extra: any = {}): Rule => ({ k: 'map', of, ...extra });
const laterBy = (f: string) => (_b: any, m: any, t: any): Side | null => {
  const a = m && m[f], c = t && t[f];
  return typeof a === typeof c && (typeof a === 'number' || typeof a === 'string') && a !== c ? (a > c ? 'mine' : 'theirs') : null;
};

function idKeyed(v: any): boolean {
  if (!isArr(v)) return false;
  const seen = new Set<string>();
  for (const r of v) { const k = rowId(r); if (k === null || seen.has(k)) return false; seen.add(k); }
  return true;
}

function resolveAuto(b: any, m: any, t: any): Rule {
  const live = [m, t].filter(v => v !== undefined);
  if (!live.length) return ATOM;
  if (live.every(isObj) && (b === undefined || isObj(b))) return AUTO_OBJ;
  if (live.every(isArr) && (b === undefined || isArr(b))) return [m, t, b].every(v => v === undefined || idKeyed(v)) ? AUTO_LIST : ATOM;
  return ATOM;
}

function keysOf(rule: Rule, rows: any[], canon: Canon): string[] | null {
  const out: string[] = [];
  const count = new Map<string, number>();
  for (let i = 0; i < rows.length; i++) {
    const k0 = rule.key(rows[i], i, canon);
    if (k0 === null || k0 === undefined) return null;
    const k = String(k0);
    const n = (count.get(k) || 0) + 1;
    count.set(k, n);
    if (n > 1 && !rule.dupOk) return null;
    out.push(n > 1 ? `${k}#dup${n}` : k);
  }
  return out;
}

const arrEq = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const tagOf = (x: any) => typeof x + ':' + String(x);
const nz = (x: any) => (x === undefined ? null : x);
const childRule = (rule: Rule, k: string): Rule => (rule.fields && has(rule.fields, k) ? rule.fields[k] : rule.rest || AUTO);
const rowRuleOf = (rule: Rule, key: string): Rule => (rule.rowRule ? rule.rowRule(key) || rule.of : rule.of);
const isContainer = (r: Rule) => r.k === 'obj' || r.k === 'map' || r.k === 'list';
// 한쪽에만 없는 목록을 「빈 목록」으로 보고 줄마다 합칠 것인가(메모 달력의 날짜 — 마지막 메모를 지우면 날짜째 사라진다)
const emptySide = (r: Rule, m: any, t: any) => r.k === 'list' && !!r.emptyIsAbsent && (m === undefined) !== (t === undefined) && isArr(m !== undefined ? m : t);

// 리밸런싱 「추가」 수량 + 연동 — 사용자 의도만(utils.rebalExtraIntentKey 와 같은 뜻): 연동 행의 수량은 기기마다 스스로 다시 채워진다
const intentOf = (canon: Canon, q: any, l: any) => (l === true ? 'L' : q ? 'M:' + canon(q) : '~');
function pairIntent(pr: any, v: any): any {
  const Q = at(v, pr.qty), L = at(v, pr.link);
  const out: any = {};
  const pids = new Set([...(isObj(Q) ? Object.keys(Q) : []), ...(isObj(L) ? Object.keys(L) : [])]);
  for (const pid of [...pids].sort()) {
    const q = at(Q, pid), l = at(L, pid), row: any = {};
    const ids = new Set([...(isObj(q) ? Object.keys(q) : []), ...(isObj(l) ? Object.keys(l) : [])]);
    for (const id of ids) {
      const lv = at(l, id), qv = at(q, id);
      if (lv === true) setKey(row, id, 'L');
      else if (qv) setKey(row, id, qv);
    }
    if (Object.keys(row).length) setKey(out, pid, row);
  }
  return out;
}

// 데이터만 남긴 모양 — 이 기기 값(시세·보기)·시각 도장·Drive 전용 칸을 뺀다. 「이 값만 다르다고 저장하지 않는다」(§3.4)의 비교 기준.
// withView = 보기 칸은 남긴다(보기만 바뀐 것을 따로 알아보려고)
function project(rule: Rule, v: any, canon: Canon, withView = false): any {
  if (v === undefined) return undefined;
  switch (rule.k) {
    case 'local': return withView && rule.view ? v : undefined;
    case 'theirs': return undefined;
    case 'max': return rule.data ? v : undefined;
    case 'atom': return rule.soft ? undefined : rule.proj ? rule.proj(v) : v;
    case 'set': return isArr(v) && v.every(isPrim) ? [...v].sort((a, b) => (tagOf(a) < tagOf(b) ? -1 : tagOf(a) > tagOf(b) ? 1 : 0)) : v;
    case 'obj': case 'map': {
      if (!isObj(v)) return v;
      const out: any = {};
      const skip = rule.pair ? [rule.pair.qty, rule.pair.link] : [];
      for (const k of Object.keys(v)) {
        if (skip.includes(k)) continue;
        const p = project(rule.k === 'map' ? rule.of : childRule(rule, k), v[k], canon, withView);
        if (p !== undefined) setKey(out, k, p);
      }
      if (rule.pair) setKey(out, rule.pair.name, pairIntent(rule.pair, v));
      return out;
    }
    case 'list': {
      if (!isArr(v)) return v;
      const keys = keysOf(rule, v, canon);
      const rows: [string, any][] = [];
      v.forEach((row: any, i: number) => {
        const p = project(keys ? rowRuleOf(rule, keys[i]) : rule.of, row, canon, withView);
        if (p !== undefined) rows.push([keys ? keys[i] : '', p]);
      });
      if (rule.emptyIsAbsent && !rows.length) return undefined;
      if (keys && rule.unordered) rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
      return rows.map(r => r[1]);
    }
    default: return v;
  }
}

// 줄을 구분할 수 없거나 모양이 다른 목록·묶음은 통째로 다룬다 — 그때도 시세·보기 칸의 차이는 「고침」으로 치지 않는다
const wholeRule = (rule: Rule, canon: Canon): Rule => ({ k: 'atom', proj: (v: any) => project(rule, v, canon) });

type Ctx = { canon: Canon; same: (a: any, b: any) => boolean; winner: Side; conflicts: MergeConflict[]; fallbacks: { path: string[]; why: string }[]; unknown: Set<string> };

function atom3(ctx: Ctx, rule: Rule, b: any, m: any, t: any, path: string[], names: string[], quiet: boolean): any {
  if (ctx.same(m, t)) return m;
  const pj = rule.proj ? (v: any) => (v === undefined ? undefined : rule.proj(v)) : null;
  const pm = pj ? pj(m) : m, pt = pj ? pj(t) : t, pb = pj ? pj(b) : b;
  if (pj && ctx.same(pm, pt)) return ctx.same(m, b) ? t : m;
  if (ctx.same(pm, pb)) return t;
  if (ctx.same(pt, pb)) return m;
  const picked: Side = (rule.pick && rule.pick(b, m, t)) || ctx.winner;
  ctx.conflicts.push({ path, names, kind: 'value', picked, quiet, base: b, mine: m, theirs: t });
  return picked === 'mine' ? m : t;
}

function maxOf(m: any, t: any): any {
  if (m === undefined) return t;
  if (t === undefined) return m;
  if (typeof m === 'number' && typeof t === 'number') return Number.isFinite(m) && !(m < t) ? m : t;
  if (typeof m === 'string' && typeof t === 'string') return m >= t ? m : t;
  return t;
}

// 한쪽에 없는 줄·묶음 — 새로 생긴 것은 남기고, 지운 것은 지우되, 다른 쪽이 그 줄의 데이터를 고쳤으면 고친 쪽이 남는다(§3.3).
function absent3(ctx: Ctx, rule: Rule, b: any, m: any, t: any, path: string[], names: string[], quiet: boolean): any {
  if (m === undefined && t === undefined) return undefined;
  const side: Side = m === undefined ? 'theirs' : 'mine';
  const v = side === 'mine' ? m : t;
  if (b === undefined) return v;
  if (ctx.same(project(rule, v, ctx.canon), project(rule, b, ctx.canon))) return undefined;
  ctx.conflicts.push({ path, names, kind: 'delete-edit', picked: side, quiet, base: b, mine: m, theirs: t });
  return v;
}

function child3(ctx: Ctx, rule: Rule, b: any, m: any, t: any, path: string[], names: string[], quiet: boolean, entry: boolean): any {
  let r = rule;
  if (r.k === 'auto') {
    r = resolveAuto(b, m, t);
    if ([m, t].some(v => isArr(v) || isObj(v))) ctx.unknown.add(path.map(s => (s[0] === '[' ? '*' : s)).join('.'));
  }
  const q = quiet || !!r.quiet;
  if (emptySide(r, m, t)) {
    const v = list3(ctx, r, isArr(b) ? b : [], m === undefined ? [] : m, t === undefined ? [] : t, path, names, q);
    return isArr(v) && !v.length ? undefined : v;
  }
  if ((m === undefined || t === undefined) && (entry || isContainer(r)) && r.k !== 'local' && r.k !== 'theirs' && r.k !== 'max') {
    return absent3(ctx, r, b, m, t, path, names, q);
  }
  return merge3(ctx, r, b, m, t, path, names, q);
}

function merge3(ctx: Ctx, rule: Rule, b: any, m: any, t: any, path: string[], names: string[], quiet: boolean): any {
  switch (rule.k) {
    case 'theirs': return t;
    case 'local': return m !== undefined ? m : t;
    case 'max': return maxOf(m, t);
    case 'set': return set3(ctx, rule, b, m, t, path, names, quiet);
    case 'slots': return slots3(ctx, b, m, t, path, names, quiet);
    case 'obj': case 'map': return obj3(ctx, rule, b, m, t, path, names, quiet);
    case 'list': return list3(ctx, rule, b, m, t, path, names, quiet);
    default: return atom3(ctx, rule, b, m, t, path, names, quiet);
  }
}

function set3(ctx: Ctx, rule: Rule, b: any, m: any, t: any, path: string[], names: string[], quiet: boolean): any {
  if (!isArr(m) || !isArr(t) || !m.every(isPrim) || !t.every(isPrim)) return atom3(ctx, ATOM, b, m, t, path, names, quiet);
  const B = new Set((isArr(b) ? b : []).map(tagOf)), M = new Set(m.map(tagOf)), T = new Set(t.map(tagOf));
  const out: any[] = [];
  const seen = new Set<string>();
  const push = (x: any) => { const g = tagOf(x); if (!seen.has(g)) { seen.add(g); out.push(x); } };
  for (const x of t) if (M.has(tagOf(x)) || rule.union || !B.has(tagOf(x))) push(x);
  for (const x of m) if (!T.has(tagOf(x)) && (rule.union || !B.has(tagOf(x)))) push(x);
  return out.length === m.length && out.every((x, i) => x === m[i]) ? m : out;
}

function slots3(ctx: Ctx, b: any, m: any, t: any, path: string[], names: string[], quiet: boolean): any {
  if (!isArr(m) || !isArr(t)) return atom3(ctx, ATOM, b, m, t, path, names, quiet);
  if (ctx.same(m, t)) return m;
  const ba = isArr(b) ? b : [];
  const n = Math.max(m.length, t.length);
  const out: any[] = [];
  for (let i = 0; i < n; i++) out.push(atom3(ctx, ATOM, nz(ba[i]), nz(m[i]), nz(t[i]), path.concat(br(String(i))), names, quiet));
  return out.length === m.length && out.every((x, i) => x === m[i]) ? m : out;
}

const tupKey = (canon: Canon, o: any, ks: string[]) => ks.map(k => canon(o ? o[k] : undefined)).join('\u0001');

function pair3(ctx: Ctx, pr: any, bo: any, m: any, t: any, path: string[], names: string[], quiet: boolean): { Q: any; L: any } {
  const bQ = at(bo, pr.qty), bL = at(bo, pr.link), mQ = m[pr.qty], mL = m[pr.link], tQ = t[pr.qty], tL = t[pr.link];
  let Q = mQ, L = mL;
  const put = (which: 'Q' | 'L', pid: string, id: string, v: any) => {
    const src = which === 'Q' ? mQ : mL;
    let top = which === 'Q' ? Q : L;
    if (top === src || !isObj(top)) { top = isObj(top) ? { ...top } : {}; if (which === 'Q') Q = top; else L = top; }
    let row = at(top, pid);
    if (!isObj(row) || row === at(src, pid)) { row = isObj(row) ? { ...row } : {}; setKey(top, pid, row); }
    if (v === undefined) delete row[id]; else setKey(row, id, v);
  };
  const keys = (...os: any[]) => { const s = new Set<string>(); for (const o of os) if (isObj(o)) for (const k of Object.keys(o)) s.add(k); return [...s]; };
  for (const pid of keys(mQ, mL, tQ, tL)) {
    for (const id of keys(at(mQ, pid), at(mL, pid), at(tQ, pid), at(tL, pid))) {
      const mq = at(at(mQ, pid), id), ml = at(at(mL, pid), id), tq = at(at(tQ, pid), id), tl = at(at(tL, pid), id), bq = at(at(bQ, pid), id), bl = at(at(bL, pid), id);
      const im = intentOf(ctx.canon, mq, ml), it = intentOf(ctx.canon, tq, tl), ib = intentOf(ctx.canon, bq, bl);
      let side: Side = 'mine';
      if (im === it) side = 'mine';
      else if (im === ib) side = 'theirs';
      else if (it === ib) side = 'mine';
      else {
        side = ctx.winner;
        ctx.conflicts.push({ path: path.concat(pr.name, br(pid), br(id)), names, kind: 'bundle', picked: side, quiet, base: { qty: bq, link: bl }, mine: { qty: mq, link: ml }, theirs: { qty: tq, link: tl } });
      }
      if (side === 'theirs') {
        if (!ctx.same(mq, tq)) put('Q', pid, id, tq);
        if (!ctx.same(ml, tl)) put('L', pid, id, tl);
      }
    }
  }
  return { Q, L };
}

function obj3(ctx: Ctx, rule: Rule, b: any, m: any, t: any, path: string[], names: string[], quiet: boolean): any {
  if (!isObj(m) || !isObj(t)) {
    if (m !== undefined && t !== undefined) ctx.fallbacks.push({ path, why: 'shape' });
    return atom3(ctx, wholeRule(rule, ctx.canon), b, m, t, path, names, quiet);
  }
  if (ctx.same(m, t)) return m;
  const bo = isObj(b) ? b : undefined;
  const out: any = {};
  const done = new Set<string>();
  for (const bd of rule.bundles || []) {
    const ks: string[] = bd.fields;
    ks.forEach(k => done.add(k));
    const tb = tupKey(ctx.canon, bo, ks), tm = tupKey(ctx.canon, m, ks), tt = tupKey(ctx.canon, t, ks);
    let side: Side = 'mine';
    if (tm === tt) side = 'mine';
    else if (tm === tb) side = 'theirs';
    else if (tt === tb) side = 'mine';
    else {
      side = bd.by && num(m[bd.by]) !== num(t[bd.by]) ? (num(m[bd.by]) > num(t[bd.by]) ? 'mine' : 'theirs') : ctx.winner;
      const part = (o: any) => { const x: any = {}; if (o) for (const k of ks) if (o[k] !== undefined) x[k] = o[k]; return x; };
      ctx.conflicts.push({ path: path.concat(bd.name), names, kind: 'bundle', picked: side, quiet: quiet || !!bd.quiet, base: part(bo), mine: part(m), theirs: part(t) });
    }
    const src = side === 'mine' ? m : t;
    for (const k of ks) if (src[k] !== undefined) setKey(out, k, src[k]);
  }
  if (rule.pair) {
    done.add(rule.pair.qty); done.add(rule.pair.link);
    const r = pair3(ctx, rule.pair, bo, m, t, path, names, quiet);
    if (r.Q !== undefined) setKey(out, rule.pair.qty, r.Q);
    if (r.L !== undefined) setKey(out, rule.pair.link, r.L);
  }
  const isMap = rule.k === 'map';
  for (const k of [...Object.keys(m), ...Object.keys(t).filter(x => !has(m, x))]) {
    if (done.has(k)) continue;
    const v = child3(ctx, isMap ? rule.of : childRule(rule, k), bo ? bo[k] : undefined, m[k], t[k], path.concat(isMap ? br(k) : k), names, quiet, isMap);
    if (v !== undefined) setKey(out, k, v);
  }
  const ok = Object.keys(out);
  return ok.length === Object.keys(m).length && ok.every(k => has(m, k) && out[k] === m[k]) ? m : out;
}

function mergeOrder(ctx: Ctx, kb: string[], km: string[], kt: string[], alive: Map<string, any>, path: string[], names: string[]): string[] {
  const sb = new Set(kb), sm = new Set(km), st = new Set(kt);
  const moved = (ks: string[], s: Set<string>) => !arrEq(ks.filter(k => sb.has(k)), kb.filter(k => s.has(k)));
  const mm = moved(km, sm), mt = moved(kt, st);
  let skel: Side = 'theirs';
  if (mm && !mt) skel = 'mine';
  else if (mm && mt && !arrEq(km.filter(k => st.has(k)), kt.filter(k => sm.has(k)))) {
    skel = ctx.winner;
    ctx.conflicts.push({ path: path.concat('#order'), names, kind: 'order', picked: skel, quiet: true });
  }
  const ks = skel === 'mine' ? km : kt, ko = skel === 'mine' ? kt : km;
  const out = ks.filter(k => alive.has(k));
  const inOut = new Set(out);
  for (let i = 0; i < ko.length; i++) {
    const k = ko[i];
    if (!alive.has(k) || inOut.has(k)) continue;
    let pos = 0;
    for (let j = i - 1; j >= 0; j--) if (inOut.has(ko[j])) { pos = out.indexOf(ko[j]) + 1; break; }
    out.splice(pos, 0, k);
    inOut.add(k);
  }
  return out;
}

function list3(ctx: Ctx, rule: Rule, b: any, m: any, t: any, path: string[], names: string[], quiet: boolean): any {
  if (!isArr(m) || !isArr(t)) {
    if (m !== undefined && t !== undefined) ctx.fallbacks.push({ path, why: 'shape' });
    return atom3(ctx, wholeRule(rule, ctx.canon), b, m, t, path, names, quiet);
  }
  if (ctx.same(m, t)) return m;
  const ba: any[] = isArr(b) ? b : [];
  const km = keysOf(rule, m, ctx.canon), kt = keysOf(rule, t, ctx.canon), kb = keysOf(rule, ba, ctx.canon);
  if (!km || !kt || !kb) {
    ctx.fallbacks.push({ path, why: 'key' });
    return atom3(ctx, wholeRule(rule, ctx.canon), b, m, t, path, names, quiet);
  }
  const im = new Map(km.map((k, i) => [k, m[i]])), it = new Map(kt.map((k, i) => [k, t[i]])), ib = new Map(kb.map((k, i) => [k, ba[i]]));
  const alive = new Map<string, any>();
  for (const k of [...km, ...kt.filter(x => !im.has(x))]) {
    const rb = ib.get(k), rm = im.get(k), rt = it.get(k);
    const any1 = rm !== undefined ? rm : rt;
    const nm = isObj(any1) && typeof any1.name === 'string' && any1.name ? names.concat(any1.name) : names;
    const v = child3(ctx, rowRuleOf(rule, k), rb, rm, rt, path.concat(br(k)), nm, quiet, true);
    if (v !== undefined) alive.set(k, v);
  }
  const out = mergeOrder(ctx, kb, km, kt, alive, path, names).map(k => alive.get(k));
  return out.length === m.length && out.every((x, i) => x === m[i]) ? m : out;
}

// ───────────── 필드 표 (설계 문서 §3.2 — 표와 이 코드가 어긋나면 이 코드가 정본, 표를 고친다) ─────────────

// 시세 새로고침이 쓰는 보유 행 칸 — 기기마다 다른 것이 정상(§3.4)
export const ITEM_AUTO_FIELDS = ['currentPrice', 'changeRate', 'changeAmount', 'navDate', 'prevNavDate', 'prevNavPrice'];
// 매매 한 번이 함께 바꾸는 칸 — 따로 섞이면 어느 기기에도 없던 조합이 된다 → 한 덩어리로
export const ITEM_TRADE_FIELDS = ['quantity', 'investAmount', 'investAmountUsd', 'purchasePrice'];
// 칸 하나짜리 값(목록·묶음이 아님) — 지문에 새 칸을 더하면 여기나 표에 적는다(verify:state-merge 소스 대조)
export const ITEM_PLAIN_FIELDS = ['id', 'type', 'code', 'name', 'depositAmount', 'depositAmountKrw', 'targetRatio', 'targetRatioVar', 'targetRatioOverride', 'targetRatioVarOverride', 'targetAmount', 'targetAmountOverride', 'targetRatioAcc', 'targetRatioAccVar', 'targetRatioAccOverride', 'targetRatioAccVarOverride', 'category', 'userCategory', 'assetClass', 'syncNote', 'annualRate', 'startDate', 'endDate', 'evalAmount', 'isManual'];
export const ACCOUNT_PLAIN_FIELDS = ['id', 'name', 'startDate', 'portfolioStartDate', 'accountType', 'principal', 'avgExchangeRate', 'evalAmount', 'principalManual', 'memo', 'rowColor', 'isTest', 'deletedAt', 'baselineDate', 'preBaselineVerified', 'withdrawableTotal', 'currentWithdrawal', 'withdrawalLimit', 'agreedRate'];

const ITEM_RULE: Rule = {
  k: 'obj',
  fields: {
    ...Object.fromEntries(ITEM_AUTO_FIELDS.map(f => [f, LOCAL])),
    ...Object.fromEntries(ITEM_PLAIN_FIELDS.map(f => [f, ATOM])),
    deposits: { k: 'list', key: (r: any) => (rowId(r) !== null ? 'i:' + rowId(r) : isObj(r) ? 'd:' + String(r.date) + ':' + String(r.amount) : null), of: ATOM, dupOk: true },
  },
  bundles: [{ name: 'trade', fields: ITEM_TRADE_FIELDS }],
  rest: AUTO,
};

// 추이 줄 — 확정 안 된 줄의 값은 시세로 스스로 바뀐다(지문 historyVerifyKey 와 같은 기준)
const historyProj = (r: any) => (isObj(r) && !r.isFixed ? { date: r.date, autoConfirmDeclined: !!r.autoConfirmDeclined } : r);
const historyPick = (_b: any, m: any, t: any): Side | null => {
  const fm = !!(m && m.isFixed), ft = !!(t && t.isFixed);
  return fm === ft ? null : fm ? 'mine' : 'theirs';
};
const HISTORY_ROW: Rule = { k: 'atom', quiet: true, proj: historyProj, pick: historyPick };

// 보유 기록 항목엔 id가 없다 — backdatedTrade.tradeKeyOf 와 같은 열쇠
const snapItemKey = (r: any) => (isObj(r) ? `${r.type || 'stock'}|${r.code ? `c:${r.code}` : `n:${r.name || ''}`}` : null);
const SNAP_ITEM_RULE: Rule = { k: 'obj', fields: { currentPrice: SOFT, evalAmount: SOFT, deposits: ATOM }, bundles: [{ name: 'trade', fields: ITEM_TRADE_FIELDS }], rest: ATOM };
const SNAPSHOT_RULE: Rule = {
  k: 'obj',
  fields: {
    date: ATOM,
    kind: QUIET,
    items: { k: 'list', key: snapItemKey, of: SNAP_ITEM_RULE, dupOk: true },
    trades: { k: 'list', key: (r: any, _i: number, canon: Canon) => 'c:' + canon(r), of: ATOM, dupOk: true },
  },
  rest: AUTO,
};

const TAX_REC_RULE: Rule = {
  k: 'obj',
  fields: {
    events: byId(ATOM),
    purchases: byId(ATOM),
    sales: byId(ATOM),
    exTaxBase: mapOf(ATOM),
    avgTaxBase: mapOf(ATOM),
    avgTaxBaseAdj: mapOf(ATOM),
    lastFetched: { k: 'max', data: true },
  },
  rest: AUTO,
};

const CODE_YM: Rule = mapOf(mapOf(ATOM));
// 보유 행 — id가 없는 옛 줄은 종류·코드·이름으로(시세 칸은 열쇠에 넣지 않는다)
const itemKey = (r: any) => (rowId(r) !== null ? 'i:' + rowId(r) : isObj(r) ? `n:${r.type || ''}|${r.code || ''}|${r.name || ''}` : null);
const dateKey = (r: any) => (isObj(r) && typeof r.date === 'string' && r.date ? r.date : null);

const ACCOUNT_RULE: Rule = {
  k: 'obj',
  fields: {
    ...Object.fromEntries(ACCOUNT_PLAIN_FIELDS.map(f => [f, ATOM])),
    portfolio: { k: 'list', key: itemKey, of: ITEM_RULE, dupOk: true },
    history: { k: 'list', key: dateKey, of: HISTORY_ROW, dupOk: true, unordered: true, quiet: true },
    depositHistory: byId(ATOM),
    depositHistory2: byId(ATOM),
    holdingSnapshots: { k: 'list', key: dateKey, of: SNAPSHOT_RULE, dupOk: true },
    tradeLog: byId(ATOM),
    taxBaseHistory: mapOf(TAX_REC_RULE),
    settings: { k: 'obj', rest: ATOM },
    actualDividend: CODE_YM,
    actualDividendUsd: CODE_YM,
    actualAfterTaxUsd: CODE_YM,
    actualAfterTaxKrw: CODE_YM,
    actualDividendQty: CODE_YM,
    dividendTaxAmounts: CODE_YM,
    dividendTaxRate: ATOM,
    dividendSeparateTax: ATOM,
    dividendHistoryUpdatedAt: { k: 'max', data: true },
    extraDividendRows: byId({ k: 'obj', fields: { monthData: mapOf(ATOM) }, rest: ATOM }),
    investmentNotes: byId(ATOM),
    hiddenTaxMonths: SET,
    hiddenDivMonthsExpected: SET,
    hiddenDivMonthsActual: SET,
    hiddenColumnsPortfolio: SET,
    hiddenColumnsRebalancing: SET,
    markedPortfolioRows: mapOf(QUIET),
    markedRebalRows: mapOf(QUIET),
    manualPriceOverrides: mapOf(mapOf(ATOM)),
    categoryViewTable: QUIET,
    categoryViewSummary: QUIET,
    categoryViewRebal: QUIET,
    lookupRows: QUIET,
  },
  bundles: [{ name: 'dividendHistory', fields: ['dividendHistory', 'dividendExDate'], by: 'dividendHistoryUpdatedAt', quiet: true }],
  rest: AUTO,
};

// 「어디를 보고 있나」 — 이 기기 것(결정 C)
// ⚠️ showIndicatorsInChart·goldIndicators·goldIndicatorColors = 지금 보는 계좌 것의 사본(정본은 accountChartStates — 계좌를 바꾸면 App이 그 계좌 값으로 갈아 끼운다).
//    데이터로 치면 한 기기에서 계좌를 바꿀 때마다 다른 기기의 차트 지표가 바뀐다
export const VIEW_PREF_FIELDS = ['showKospi', 'showSp500', 'showNasdaq', 'showTotalEval', 'showReturnRate', 'accountChartStates', 'showMarketPanel', 'hideAmounts', 'sectionCollapsedMap', 'intSec', 'intChartPeriod', 'intDateRange', 'intAppliedRange', 'rebalanceSortConfigMap', 'intHistPeriod', 'acctHistPeriod', 'watchlistView', 'watchlistSize', 'showIndicatorsInChart', 'goldIndicators', 'goldIndicatorColors'];
const REBAL_PAIR = { name: 'rebalExtra', qty: 'rebalExtraQtyMap', link: 'rebalMaxAddLinkMap' };

const CHART_PREFS_RULE: Rule = {
  k: 'obj',
  fields: {
    ...Object.fromEntries(VIEW_PREF_FIELDS.map(f => [f, VIEW])),
    matongClosedIds: mapOf(QUIET),
    indicatorScales: mapOf(QUIET),
    fxCurrencies: QUIET,
    fxSlotCount: QUIET,
    intHiddenDivMonths: { k: 'obj', fields: { expected: SET, actual: SET }, rest: QUIET },
    intDashCompStocks: { k: 'list', key: (r: any) => (isObj(r) && r.code ? String(r.code) : null), of: QUIET, quiet: true },
  },
  pair: REBAL_PAIR,
  rest: AUTO,
};

const memoKey = (r: any, i: number, canon: Canon) => {
  if (isObj(r) && (r.kind === 'rebalTarget' || r.kind === 'ladderLog') && r.portfolioId) return `${r.kind}:${r.portfolioId}`;
  return idOrContent(r, i, canon);
};

export const RECENT_GROUP_ID = '__recent__';
const GROUP_RULE: Rule = {
  k: 'obj',
  fields: { stocks: { k: 'list', key: (r: any) => (isObj(r) && r.code ? String(r.code).toUpperCase() : rowId(r)), of: QUIET } },
  rest: QUIET,
};

// STATE에 저장하지 않는 칸(useDriveSync `_stripStateForSave`)과 계보 칸 — 합치기 전에 세 쪽에서 뺀다
export const NON_STATE_KEYS = ['_sync', 'stockHistoryMap', 'marketIndices', 'marketIndicators', 'indicatorHistoryMap'];

export const STATE_RULE: Rule = {
  k: 'obj',
  fields: {
    portfolios: { k: 'list', key: rowId, of: ACCOUNT_RULE },
    activePortfolioId: VIEW,
    customLinks: ATOM,
    overseasLinks: ATOM,
    dividendLinks: { k: 'slots', quiet: true },
    dividendLinksSeen: { k: 'slots', quiet: true },
    compStocks: VIEW,
    adminAccessAllowed: QUIET,
    chartPrefs: CHART_PREFS_RULE,
    intHistory: QUIET,
    accessLog: { k: 'theirs' },
    calendarMemos: mapOf({ k: 'list', key: memoKey, of: ATOM, dupOk: true, emptyIsAbsent: true }),
    watchlistGroups: { k: 'list', key: rowId, of: GROUP_RULE, rowRule: (key: string) => (key === RECENT_GROUP_ID ? VIEW : null), quiet: true },
    flowMaps: byId({ k: 'atom', pick: laterBy('updatedAt') }),
    backtestScenarios: byId({ k: 'atom', pick: laterBy('updatedAt') }),
    ledgerBooks: byId({ k: 'atom', pick: laterBy('updatedAt') }),
    ledgerSnapshots: byId(ATOM),
    seenAdminNotifIds: { k: 'set', union: true },
    updatedAt: MAX,
    portfolioUpdatedAt: MAX,
    chartPrefsUpdatedAt: MAX,
  },
  rest: AUTO,
};

// 소스 대조 시험이 쓰는 목록 — 표에 이름이 적힌 칸
export const TABLE_FIELDS = {
  top: Object.keys(STATE_RULE.fields),
  chartPrefs: [...Object.keys(CHART_PREFS_RULE.fields), REBAL_PAIR.qty, REBAL_PAIR.link],
  account: [...Object.keys(ACCOUNT_RULE.fields), 'dividendHistory', 'dividendExDate'],
  item: [...Object.keys(ITEM_RULE.fields), ...ITEM_TRADE_FIELDS],
  taxRecord: Object.keys(TAX_REC_RULE.fields),
};

// ───────────── 바깥에서 부르는 것 ─────────────

function stripState(s: any): any {
  if (!isObj(s) || !NON_STATE_KEYS.some(k => has(s, k))) return s;
  const out: any = {};
  for (const k of Object.keys(s)) if (!NON_STATE_KEYS.includes(k)) setKey(out, k, s[k]);
  return out;
}

// 데이터만 적은 글 — 시세·보기·시각 도장·연동 수량은 빠진다(두 묶음의 글이 같으면 데이터가 같다)
export function dataText(v: any): string {
  const c = makeCanon();
  return c(project(STATE_RULE, stripState(v), c));
}

// 데이터가 같은가 — 시세·보기·시각 도장·연동 수량만 다르면 같다고 본다
export function sameData(a: any, b: any): boolean {
  return dataText(a) === dataText(b);
}

function fillRebalNames(conflicts: MergeConflict[], merged: any) {
  for (const c of conflicts) {
    if (c.path[0] !== 'chartPrefs' || c.path[1] !== REBAL_PAIR.name || c.names.length) continue;
    const acc = (isArr(merged.portfolios) ? merged.portfolios : []).find((p: any) => isObj(p) && String(p.id) === unbr(c.path[2] || ''));
    const row = acc && (isArr(acc.portfolio) ? acc.portfolio : []).find((x: any) => isObj(x) && String(x.id) === unbr(c.path[3] || ''));
    c.names = [acc && acc.name, row && row.name].filter((x: any) => typeof x === 'string' && x);
  }
}

// 기준이 없으면(undefined) 두 쪽의 차이를 모두 「둘 다 고침」으로 본다 — 지운 줄이 되살아나므로 부르는 쪽이 기준을 꼭 넘긴다.
export function mergeState(base: any, mine: any, theirs: any, opts: { winner?: Side } = {}): MergeResult {
  const b = stripState(base), m = stripState(mine), t = stripState(theirs);
  if (!isObj(m) || !isObj(t)) throw new Error('stateMerge: 내 것과 Drive 것은 묶음이어야 합니다');
  const canon = makeCanon();
  const winner: Side = opts.winner || (num(m.portfolioUpdatedAt) > num(t.portfolioUpdatedAt) ? 'mine' : 'theirs');
  const ctx: Ctx = { canon, same: (x, y) => x === y || canon(x) === canon(y), winner, conflicts: [], fallbacks: [], unknown: new Set() };
  const merged = obj3(ctx, STATE_RULE, isObj(b) ? b : undefined, m, t, [], [], false);
  fillRebalNames(ctx.conflicts, merged);
  const data = (v: any) => canon(project(STATE_RULE, v, canon));
  const view = (v: any) => canon(project(STATE_RULE, v, canon, true));
  const dm = data(merged);
  return {
    merged,
    conflicts: ctx.conflicts,
    fallbacks: ctx.fallbacks,
    unknownLists: [...ctx.unknown].sort(),
    winner,
    needWrite: dm !== data(t),
    needApply: dm !== data(m),
    viewDiffers: view(merged) !== view(t),
  };
}

const FIELD_LABELS: Record<string, string> = {
  trade: '수량·투자금액', quantity: '수량', investAmount: '투자금액', investAmountUsd: '투자금액($)', purchasePrice: '매입단가',
  depositAmount: '예수금', depositAmountKrw: '원화 예수금', targetRatio: '목표 비중', targetAmount: '목표 금액', category: '구분', userCategory: '사용자 구분',
  name: '이름', memo: '메모', principal: '원금', evalAmount: '평가액', avgExchangeRate: '환율', deletedAt: '삭제 표시', syncNote: '사진 메모',
  portfolios: '계좌', portfolio: '종목', settings: '리밸런싱 설정', tradeLog: '매매 내역', manualPriceOverrides: '수동 종가',
  depositHistory: '입출금', depositHistory2: '입출금', holdingSnapshots: '보유 기록', taxBaseHistory: '과표', actualDividend: '분배금 입금', dividendTaxAmounts: '분배금 세금',
  actualDividendUsd: '분배금 입금($)', actualAfterTaxUsd: '분배금 세후($)', actualAfterTaxKrw: '분배금 세후(원)', actualDividendQty: '분배금 수량',
  extraDividendRows: '분배금 추가 줄', investmentNotes: '투자 메모', calendarMemos: '메모 달력', customLinks: '링크', overseasLinks: '해외 링크',
  flowMaps: '자금 흐름도', backtestScenarios: '백테스트', ledgerBooks: '가계부', ledgerSnapshots: '가계부 기록', rebalExtra: '리밸런싱 추가 수량',
};

// 벨 한 줄(§3.3) — 사용자 데이터 칸의 충돌이 없으면 빈 글
export function conflictSummary(conflicts: MergeConflict[]): string {
  const loud = (conflicts || []).filter(c => !c.quiet);
  if (!loud.length) return '';
  const c = loud[0];
  let label = '';
  for (let i = c.path.length - 1; i >= 0 && !label; i--) label = FIELD_LABELS[c.path[i]] || '';
  if (!label) label = c.path.filter(s => s[0] !== '[').pop() || '';
  const head = [...c.names, c.kind === 'delete-edit' ? `${label}(지운 줄을 남김)` : label].filter(Boolean).join(' ');
  return `다른 기기와 같은 칸을 고쳐 나중 값으로 맞췄습니다 — ${head}${loud.length > 1 ? ` 외 ${loud.length - 1}칸` : ''}`;
}

// ───────────── 계보 `_sync` (§3.5 · §3.6) — 번호·시각·기기 표시는 부르는 쪽이 넣는다 ─────────────

export const SYNC_ANC_MAX = 200;
export type SyncMark = { v: 1; rev: string; dev: string; at: number; anc: string[]; reset?: true; rst?: string };

export function syncOf(state: any): SyncMark | null {
  const s = isObj(state) ? state._sync : null;
  if (!isObj(s) || typeof s.rev !== 'string' || !s.rev) return null;
  return { v: 1, rev: s.rev, dev: typeof s.dev === 'string' ? s.dev : '', at: num(s.at), anc: isArr(s.anc) ? s.anc.filter((x: any) => typeof x === 'string') : [], ...(s.reset === true ? { reset: true as const } : {}), ...(typeof s.rst === 'string' && s.rst ? { rst: s.rst } : {}) };
}

export function nextSync(prev: SyncMark | null, rev: string, dev: string, at: number, reset = false): SyncMark {
  const anc = prev ? [prev.rev, ...prev.anc.filter(x => x !== prev.rev)].slice(0, SYNC_ANC_MAX) : [];
  const rst = reset ? rev : resetOf(prev);
  return { v: 1, rev, dev, at, anc, ...(reset ? { reset: true as const } : {}), ...(rst ? { rst } : {}) };
}

// 그 내용이 거쳐 온 가장 최근의 통째 교체(백업 복원 등) 번호 — 교체 뒤에 다른 기기가 덧쓴 내용만 받아도 교체가 있었음을 안다
export function resetOf(sync: SyncMark | null): string | null {
  if (!sync) return null;
  return sync.rst || (sync.reset ? sync.rev : '') || null;
}

// Drive 내용의 계보에 그 저장 번호가 있는가 — 없으면 그 저장은 덮였다. 계보를 모르면(옛 코드가 쓴 것) null
export function inLineage(sync: SyncMark | null, rev: string): boolean | null {
  if (!sync) return null;
  return sync.rev === rev || sync.anc.includes(rev);
}

// ───────────── 자체 검사 (§3.7) — 합치기 코드와 따로 짠 검사. 하나라도 어긋나면 쓰지 않는다 ─────────────

type Chk = { same: (a: any, b: any) => boolean; canon: Canon; errors: string[] };
const errAt = (c: Chk, path: string[], msg: string) => { if (c.errors.length < 30) c.errors.push(`${path.join('/') || '(맨 위)'} — ${msg}`); };

function chkAtom(c: Chk, rule: Rule, b: any, m: any, t: any, r: any, path: string[]) {
  const rm = c.same(r, m), rt = c.same(r, t);
  if (!rm && !rt) return errAt(c, path, '결과가 내 것도 Drive 것도 아님');
  const pj = (v: any) => (rule.proj && v !== undefined ? rule.proj(v) : v);
  const mb = c.same(pj(m), pj(b)), tb = c.same(pj(t), pj(b));
  if (mb && !tb && !c.same(pj(r), pj(t))) return errAt(c, path, 'Drive 쪽만 고쳤는데 그 값이 아님');
  if (tb && !mb && !c.same(pj(r), pj(m))) return errAt(c, path, '이 기기만 고쳤는데 그 값이 아님');
}

function chkAbsent(c: Chk, rule: Rule, b: any, m: any, t: any, r: any, path: string[]) {
  const v = m === undefined ? t : m;
  if (v === undefined) { if (r !== undefined) errAt(c, path, '두 쪽에 없는 것이 생김'); return; }
  if (b === undefined) { if (!c.same(r, v)) errAt(c, path, '새로 생긴 줄이 그대로가 아님'); return; }
  const edited = !c.same(project(rule, v, c.canon), project(rule, b, c.canon));
  if (edited ? !c.same(r, v) : r !== undefined) errAt(c, path, edited ? '고친 줄이 남지 않음' : '지운 줄이 다시 생김');
}

function chkChild(c: Chk, rule: Rule, b: any, m: any, t: any, r: any, path: string[], entry: boolean) {
  const ru = rule.k === 'auto' ? resolveAuto(b, m, t) : rule;
  if (ru.k === 'theirs') { if (!c.same(r, t)) errAt(c, path, 'Drive 것 그대로가 아님'); return; }
  if (ru.k === 'local') { if (!c.same(r, m !== undefined ? m : t)) errAt(c, path, '이 기기 값이 아님'); return; }
  if (ru.k === 'max') { if (!c.same(r, m) && !c.same(r, t)) errAt(c, path, '시각이 어느 쪽 값도 아님'); return; }
  if (emptySide(ru, m, t)) {
    if (isArr(r) && !r.length) return errAt(c, path, '빈 목록이 남음');
    const mm = m === undefined ? [] : m, tt = t === undefined ? [] : t, rr = r === undefined ? [] : r;
    if (c.same(mm, tt)) { if (!c.same(rr, mm)) errAt(c, path, '두 쪽이 같은데 결과가 다름'); return; }
    return chkList(c, ru, isArr(b) ? b : [], mm, tt, rr, path);
  }
  if ((m === undefined || t === undefined) && (entry || isContainer(ru))) return chkAbsent(c, ru, b, m, t, r, path);
  if (c.same(m, t)) { if (!c.same(r, m)) errAt(c, path, '두 쪽이 같은데 결과가 다름'); return; }
  if (ru.k === 'set') return chkSet(c, ru, b, m, t, r, path);
  if (ru.k === 'slots') return chkSlots(c, b, m, t, r, path);
  if (ru.k === 'obj' || ru.k === 'map') return chkObj(c, ru, b, m, t, r, path);
  if (ru.k === 'list') return chkList(c, ru, b, m, t, r, path);
  return chkAtom(c, ru, b, m, t, r, path);
}

function chkSet(c: Chk, rule: Rule, b: any, m: any, t: any, r: any, path: string[]) {
  if (!isArr(m) || !isArr(t) || !m.every(isPrim) || !t.every(isPrim)) return chkAtom(c, ATOM, b, m, t, r, path);
  if (!isArr(r)) return errAt(c, path, '모음이 목록이 아님');
  const B = new Set((isArr(b) ? b : []).map(tagOf)), M = new Set(m.map(tagOf)), T = new Set(t.map(tagOf)), R = new Set(r.map(tagOf));
  if (R.size !== r.length) errAt(c, path, '모음에 같은 값이 두 번');
  for (const x of R) if (!M.has(x) && !T.has(x)) errAt(c, path, '두 쪽에 없던 값이 생김');
  for (const x of M) {
    const want = T.has(x) || !!rule.union || !B.has(x);
    if (want !== R.has(x)) errAt(c, path, want ? '이 기기가 가진 값이 빠짐' : 'Drive 쪽이 뺀 값이 남음');
  }
  for (const x of T) {
    const want = M.has(x) || !!rule.union || !B.has(x);
    if (want !== R.has(x)) errAt(c, path, want ? 'Drive 쪽이 가진 값이 빠짐' : '이 기기가 뺀 값이 남음');
  }
}

function chkSlots(c: Chk, b: any, m: any, t: any, r: any, path: string[]) {
  if (!isArr(m) || !isArr(t)) return chkAtom(c, ATOM, b, m, t, r, path);
  if (!isArr(r) || r.length !== Math.max(m.length, t.length)) return errAt(c, path, '자리 수가 다름');
  const ba = isArr(b) ? b : [];
  for (let i = 0; i < r.length; i++) chkAtom(c, ATOM, nz(ba[i]), nz(m[i]), nz(t[i]), nz(r[i]), path.concat(br(String(i))));
}

function chkPair(c: Chk, pr: any, bo: any, m: any, t: any, r: any, path: string[]) {
  const cell = (o: any, f: string, pid: string, id: string) => at(at(at(o, f), pid), id);
  const seen = new Set<string>();
  for (const o of [m, t, r]) for (const f of [pr.qty, pr.link]) {
    const top = at(o, f);
    if (!isObj(top)) continue;
    for (const pid of Object.keys(top)) {
      if (!isObj(top[pid])) continue;
      for (const id of Object.keys(top[pid])) seen.add(JSON.stringify([pid, id]));
    }
  }
  for (const s of seen) {
    const [pid, id] = JSON.parse(s);
    const p = path.concat(pr.name, br(pid), br(id));
    const q = (o: any) => cell(o, pr.qty, pid, id), l = (o: any) => cell(o, pr.link, pid, id);
    const ib = intentOf(c.canon, q(bo), l(bo)), im = intentOf(c.canon, q(m), l(m)), it = intentOf(c.canon, q(t), l(t)), ir = intentOf(c.canon, q(r), l(r));
    if (ir !== im && ir !== it) { errAt(c, p, '추가 수량·연동이 어느 쪽 것도 아님'); continue; }
    if (im === ib && it !== ib && ir !== it) errAt(c, p, 'Drive 쪽만 고쳤는데 그 값이 아님');
    if (it === ib && im !== ib && ir !== im) errAt(c, p, '이 기기만 고쳤는데 그 값이 아님');
    const okSide = (o: any) => c.same(q(r), q(o)) && c.same(l(r), l(o));
    if (!okSide(m) && !okSide(t)) errAt(c, p, '추가 수량·연동이 두 쪽 값을 섞음');
  }
}

function chkObj(c: Chk, rule: Rule, b: any, m: any, t: any, r: any, path: string[]) {
  if (!isObj(m) || !isObj(t)) return chkAtom(c, wholeRule(rule, c.canon), b, m, t, r, path);
  if (!isObj(r)) return errAt(c, path, '묶음이 아님');
  const bo = isObj(b) ? b : undefined;
  const skip = new Set<string>();
  for (const bd of rule.bundles || []) {
    const ks: string[] = bd.fields;
    ks.forEach(k => skip.add(k));
    const tb = tupKey(c.canon, bo, ks), tm = tupKey(c.canon, m, ks), tt = tupKey(c.canon, t, ks), tr = tupKey(c.canon, r, ks);
    if (tr !== tm && tr !== tt) errAt(c, path.concat(bd.name), '한 덩어리 칸이 어느 쪽 것도 아님');
    else if (tm === tb && tr !== tt) errAt(c, path.concat(bd.name), 'Drive 쪽만 고쳤는데 그 값이 아님');
    else if (tt === tb && tr !== tm) errAt(c, path.concat(bd.name), '이 기기만 고쳤는데 그 값이 아님');
  }
  if (rule.pair) { skip.add(rule.pair.qty); skip.add(rule.pair.link); chkPair(c, rule.pair, bo, m, t, r, path); }
  const isMap = rule.k === 'map';
  for (const k of new Set([...Object.keys(m), ...Object.keys(t), ...Object.keys(r)])) {
    if (skip.has(k)) continue;
    if (!has(m, k) && !has(t, k)) { if (r[k] !== undefined) errAt(c, path.concat(k), '두 쪽에 없던 칸이 생김'); continue; }
    chkChild(c, isMap ? rule.of : childRule(rule, k), bo ? bo[k] : undefined, m[k], t[k], r[k], path.concat(isMap ? br(k) : k), isMap);
  }
}

function chkList(c: Chk, rule: Rule, b: any, m: any, t: any, r: any, path: string[]) {
  if (!isArr(m) || !isArr(t)) return chkAtom(c, wholeRule(rule, c.canon), b, m, t, r, path);
  const ba: any[] = isArr(b) ? b : [];
  const km = keysOf(rule, m, c.canon), kt = keysOf(rule, t, c.canon), kb = keysOf(rule, ba, c.canon);
  if (!km || !kt || !kb) return chkAtom(c, wholeRule(rule, c.canon), b, m, t, r, path);
  if (!isArr(r)) return errAt(c, path, '목록이 아님');
  const kr = keysOf(rule, r, c.canon);
  if (!kr) return errAt(c, path, '결과 목록의 줄을 구분할 수 없음(열쇠 없음·겹침)');
  const im = new Map(km.map((k, i) => [k, m[i]])), it = new Map(kt.map((k, i) => [k, t[i]])), ib = new Map(kb.map((k, i) => [k, ba[i]])), ir = new Map(kr.map((k, i) => [k, r[i]]));
  if (ir.size !== kr.length) errAt(c, path, '결과 목록에 같은 줄이 두 번');
  for (const k of kr) if (!im.has(k) && !it.has(k)) errAt(c, path.concat(br(k)), '두 쪽에 없던 줄이 생김');
  for (const k of new Set([...km, ...kt])) chkChild(c, rowRuleOf(rule, k), ib.get(k), im.get(k), it.get(k), ir.get(k), path.concat(br(k)), true);
}

// 줄 수 하한 — 두 쪽에 다 있던 줄은 사라질 수 없고, 줄 수는 (적은 쪽 − 기준에서 한쪽이 지운 줄) 아래로 내려가지 않는다
const idsOf = (rows: any, f: string) => (isArr(rows) ? rows.map((x: any) => (isObj(x) ? String(x[f]) : '')) : []);
function chkCount(c: Chk, label: string, f: string, b: any, m: any, t: any, r: any) {
  if (!isArr(m) || !isArr(t)) return;
  if (!isArr(r)) return errAt(c, [label], '목록이 아님');
  const M = new Set(idsOf(m, f)), T = new Set(idsOf(t, f)), R = new Set(idsOf(r, f));
  let lost = 0;
  for (const k of M) if (T.has(k) && !R.has(k)) lost++;
  if (lost) errAt(c, [label], `두 쪽에 다 있는 줄 ${lost}개가 사라짐`);
  const gone = new Set(idsOf(b, f).filter(k => !M.has(k) || !T.has(k))).size;
  const floor = Math.min(M.size, T.size) - gone;
  if (R.size < floor) errAt(c, [label], `줄 수가 모자람(${R.size} < ${floor})`);
}

export function selfCheck(base: any, mine: any, theirs: any, merged: any): { ok: boolean; errors: string[] } {
  const canon = makeCanon();
  const c: Chk = { canon, same: (x, y) => x === y || canon(x) === canon(y), errors: [] };
  const b = stripState(base), m = stripState(mine), t = stripState(theirs);
  try {
    if (!isObj(m) || !isObj(t) || !isObj(merged)) errAt(c, [], '묶음이 아님');
    else {
      if (NON_STATE_KEYS.some(k => has(merged, k))) errAt(c, [], 'STATE에 두지 않는 칸이 들어 있음');
      if (c.same(m, t)) { if (!c.same(merged, m)) errAt(c, [], '두 쪽이 같은데 결과가 다름'); }
      else chkObj(c, STATE_RULE, isObj(b) ? b : undefined, m, t, merged, []);
      const bp = isObj(b) ? b.portfolios : undefined;
      chkCount(c, '계좌', 'id', bp, m.portfolios, t.portfolios, merged.portfolios);
      if (isArr(merged.portfolios) && isArr(m.portfolios) && isArr(t.portfolios)) {
        const pick = (rows: any, id: string) => (isArr(rows) ? rows.find((x: any) => isObj(x) && String(x.id) === id) : undefined);
        for (const acc of merged.portfolios) {
          if (!isObj(acc)) { errAt(c, ['계좌'], '계좌 줄이 묶음이 아님'); continue; }
          const id = String(acc.id), am = pick(m.portfolios, id), act = pick(t.portfolios, id), ab = pick(bp, id);
          if (!am || !act) continue;
          chkCount(c, `계좌 ${id} 보유 행`, 'id', ab && ab.portfolio, am.portfolio, act.portfolio, acc.portfolio);
          chkCount(c, `계좌 ${id} 추이`, 'date', ab && ab.history, am.history, act.history, acc.history);
        }
      }
      if (canon(JSON.parse(JSON.stringify(merged))) !== canon(merged)) errAt(c, [], '글자로 바꿨다 읽으면 달라짐');
    }
  } catch (e: any) {
    errAt(c, [], `검사 중 오류 — ${String((e && e.message) || e)}`);
  }
  return { ok: c.errors.length === 0, errors: c.errors };
}
