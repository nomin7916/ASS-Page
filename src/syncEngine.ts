// 여러 기기 동시 사용 ②-a — 저장·받기 순서(명세 「다기기_동시사용_설계_2026-12.md」 §4.1) · 계보(§3.5) · 통째 교체(§3.6) · 안전 파일(§4.4) · 실패(§4.5)
// Drive 읽기·쓰기·시계·저장 번호는 밖에서 넣는다. 파일을 지우는 일은 없다. 부르는 곳은 연결 모듈(syncLink.ts) 하나.
import { mergeState, selfCheck, sameData, dataText, conflictSummary, syncOf, nextSync, inLineage, resetOf, NON_STATE_KEYS } from './stateMerge.ts';
import type { MergeConflict, SyncMark } from './stateMerge.ts';

export const SAFE_ORIGIN = 'sync_origin_state.json';
export const SAFE_LOG = 'sync_log.json';
export const SAFE_KEEP_N = 5;
export const safeKeepName = (n: number) => `sync_keep_${n}.json`;
export const SAFE_FILES = [SAFE_ORIGIN, SAFE_LOG, ...Array.from({ length: SAFE_KEEP_N }, (_, n) => safeKeepName(n))];
export const SYNC_BAD = '__sync_bad_json__';

export const SYNC_LIMITS = {
  tries: 3,
  mineMax: 12,
  mineMs: 10 * 60 * 1000,
  ancNear: 150,
  keepMs: 10 * 60 * 1000,
  logMax: 200,
  logChars: 400000,
  logValChars: 2000,
  logConflicts: 10,
  bellAt: 3,
  recheckMs: 4000,
  retryMs: 15000,
  pollMs: 20000,
};

export type SyncIO = {
  stat: () => Promise<string | null>;
  read: () => Promise<any>;
  write: (state: any) => Promise<string | null>;
  writeVersion: (portfolioUpdatedAt: number) => Promise<void>;
  hasSafe: (name: string) => Promise<boolean>;
  readSafe: (name: string) => Promise<any>;
  writeSafe: (name: string, data: any) => Promise<void>;
};
export type SyncApplyInfo = { kind: 'merge' | 'reset'; conflicts: MergeConflict[] };
export type SyncHost = {
  dev: string;
  now: () => number;
  newRev: () => string;
  getLocal: () => any;
  apply: (state: any, info: SyncApplyInfo) => void | Promise<void>;
};
export type SyncStop = 'not-ready' | 'held' | 'check-failed' | 'bad-remote' | 'missing' | 'busy' | 'stale-local' | 'bad-local' | 'error';
export type SyncResult = {
  ok: boolean;
  stop: SyncStop | '';
  error: string;
  errors: string[];
  reads: number;
  applied: number;
  wrote: boolean;
  rev: string;
  kept: boolean;
  origin: boolean;
  version: boolean;
  merged: boolean;
  reset: boolean;
  dropped: boolean;
  revived: number;
  conflicts: MergeConflict[];
  summary: string;
  fallbacks: number;
  unknownLists: string[];
  applyGap: boolean;
  viewOnly: boolean;
  streak: number;
  recheckMs: number;
};
// viewLocal = 보기 칸은 이 기기 것(③) — 데이터가 Drive와 같으면 보기 칸만 달라도 쓰지 않는다
export type SyncEngineOpts = { mergeState?: typeof mergeState; selfCheck?: typeof selfCheck; checkApply?: boolean; viewLocal?: boolean };

type Mine = { rev: string; before: any; at: number; sure: boolean; local: any; payload: any };
type Hold = { why: 'check-failed' | 'bad-remote'; sig: string | null; errors: string[] };

const isObj = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: any) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const errText = (e: any) => (e instanceof Error ? e.message : String(e));
const accounts = (s: any) => (isObj(s) && Array.isArray(s.portfolios) ? s.portfolios.length : -1);

function strip(s: any): any {
  const out: any = {};
  for (const k of Object.keys(s)) if (!NON_STATE_KEYS.includes(k)) out[k] = s[k];
  return out;
}

// 저장 묶음에 계보를 붙인다 — STATE를 직접 쓰는 곳(복원·계정 이전)도 이 함수로
export function stampSync(state: any, prev: SyncMark | null, rev: string, dev: string, at: number, reset = false): any {
  return { ...strip(state), _sync: nextSync(prev, rev, dev, at, reset) };
}

export function keepSlotAt(at: number): number {
  return Math.floor(at / SYNC_LIMITS.keepMs) % SAFE_KEEP_N;
}

const blank = (): SyncResult => ({
  ok: false, stop: '', error: '', errors: [], reads: 0, applied: 0, wrote: false, rev: '', kept: false, origin: false, version: false,
  merged: false, reset: false, dropped: false, revived: 0, conflicts: [], summary: '', fallbacks: 0, unknownLists: [], applyGap: false, viewOnly: false, streak: 0, recheckMs: 0,
});

function cutVal(v: any): any {
  if (v === undefined) return null;
  let t = '';
  try { t = JSON.stringify(v) || ''; } catch { return { _cut: true }; }
  return t.length <= SYNC_LIMITS.logValChars ? v : { _cut: true, len: t.length };
}

function logConflicts(list: MergeConflict[]) {
  const loud = list.filter(c => !c.quiet);
  return {
    conflicts: loud.slice(0, SYNC_LIMITS.logConflicts).map(c => ({ path: c.path.join('/'), names: c.names, kind: c.kind, picked: c.picked, base: cutVal(c.base), mine: cutVal(c.mine), theirs: cutVal(c.theirs) })),
    loud: loud.length,
    quiet: list.length - loud.length,
  };
}

export function trimLog(lines: any[]): any[] {
  let out = lines.slice(-SYNC_LIMITS.logMax);
  while (out.length > 1 && JSON.stringify(out).length > SYNC_LIMITS.logChars) out = out.slice(1);
  return out;
}

export function createSyncEngine(io: SyncIO, host: SyncHost, opts: SyncEngineOpts = {}) {
  const mergeFn = opts.mergeState || mergeState;
  const checkFn = opts.selfCheck || selfCheck;
  const checkApply = opts.checkApply !== false;
  const viewLocal = !!opts.viewLocal;

  let ready = false;
  let base: any;
  let baseSig: string | null | undefined;
  let baseSync: SyncMark | null = null;
  let mine: Mine[] = [];
  let owed = false;
  let mergedSinceWrite = false;
  let originDone = false;
  let appliedFrom: any;
  let hold: Hold | null = null;
  let streak = 0;
  let lastVersion = 0;
  let busy: Promise<any> | null = null;
  let next: { save: boolean; p: Promise<SyncResult> } | null = null;
  let sameBase: any;
  let sameBaseText = '';
  let sameLocal: any;
  let sameHit = false;

  const end = (res: SyncResult, stop: SyncStop | '' = '', error = ''): SyncResult => {
    res.stop = stop;
    res.error = error;
    res.ok = !stop;
    if (stop === 'error' || stop === 'missing') streak++;
    else if (!stop) streak = 0;
    res.streak = streak;
    res.summary = conflictSummary(res.conflicts);
    return res;
  };

  const badRemote = (t: any) => t === SYNC_BAD || accounts(t) < 0 || (accounts(t) === 0 && accounts(base) > 0);
  const badLocal = (l: any) => accounts(l) < 0 || (accounts(l) === 0 && accounts(base) > 0);

  // 이 기기 내용의 데이터가 기준(Drive 내용)과 같은가 — 기준의 글은 기준이 바뀔 때만 다시 만든다
  function sameAsBase(local: any): boolean {
    if (!isObj(base) || !isObj(local)) return false;
    if (sameBase === base && sameLocal === local) return sameHit;
    if (sameBase !== base) { sameBaseText = dataText(base); sameBase = base; }
    sameLocal = local;
    sameHit = dataText(local) === sameBaseText;
    return sameHit;
  }

  function trimMine() {
    const t = host.now();
    mine = mine.filter(w => t - w.at <= SYNC_LIMITS.mineMs && !(baseSync && baseSync.anc.indexOf(w.rev) >= SYNC_LIMITS.ancNear));
    while (mine.length > SYNC_LIMITS.mineMax) {
      const old = mine.shift() as Mine;
      mine[0] = { ...mine[0], before: old.before };
    }
  }

  async function ensureOrigin(content: any, res: SyncResult) {
    if (originDone) return;
    if (isObj(content) && !syncOf(content) && !(await io.hasSafe(SAFE_ORIGIN))) {
      await io.writeSafe(SAFE_ORIGIN, content);
      res.origin = true;
    }
    originDone = true;
  }

  async function keep(kind: string, content: any, res: SyncResult) {
    if (!isObj(content)) return;
    const at = host.now();
    const sync = syncOf(content);
    await io.writeSafe(safeKeepName(keepSlotAt(at)), { ...content, _keep: { v: 1, kind, at, dev: host.dev, rev: sync ? sync.rev : '' } });
    res.kept = true;
  }

  async function log(line: any) {
    try {
      const cur = await io.readSafe(SAFE_LOG);
      const lines = isObj(cur) && Array.isArray(cur.lines) ? cur.lines : [];
      await io.writeSafe(SAFE_LOG, { v: 1, lines: trimLog([...lines, { at: host.now(), dev: host.dev, ...line }]) });
    } catch {}
  }

  function enterHold(res: SyncResult, why: Hold['why'], sig: string | null, errors: string[]): SyncResult {
    const first = !hold || hold.why !== why;
    hold = { why, sig, errors };
    res.errors = errors;
    return end(res, first ? why : 'held');
  }

  async function writeVersion(payload: any, res: SyncResult, always: boolean) {
    const at = num(payload.portfolioUpdatedAt);
    if (!always && at <= lastVersion) return;
    try {
      await io.writeVersion(at);
      lastVersion = Math.max(lastVersion, at);
      res.version = true;
    } catch {}
  }

  async function cycle(save: boolean): Promise<SyncResult> {
    const res = blank();
    if (!ready) return end(res, 'not-ready');
    let want = owed || save;
    try {
      for (;;) {
        const sig = await io.stat();
        if (sig === null && baseSig !== null) { owed = want; return end(res, 'missing'); }
        if (sig === baseSig) {
          mine = mine.filter(w => w.sure);
          if (!want) return end(res);
          const local = host.getLocal();
          if (appliedFrom !== undefined && local === appliedFrom) { owed = true; return end(res, 'stale-local'); }
          if (badLocal(local)) { owed = false; return end(res, 'bad-local'); }
          if (viewLocal && sameAsBase(local)) { owed = false; res.viewOnly = true; return end(res); }
          await ensureOrigin(base, res);
          if (mergedSinceWrite) await keep('pre-merge', base, res);
          const rev = host.newRev();
          const at = host.now();
          const payload = stampSync(local, baseSync, rev, host.dev, at);
          const entry: Mine = { rev, before: base, at, sure: false, local, payload };
          mine.push(entry);
          owed = true;
          const newSig = await io.write(payload);
          entry.sure = true;
          entry.local = entry.payload = undefined;
          base = payload;
          baseSync = payload._sync;
          baseSig = newSig === null ? undefined : newSig;
          owed = false;
          mergedSinceWrite = false;
          appliedFrom = undefined;
          trimMine();
          await writeVersion(payload, res, false);
          res.wrote = true;
          res.rev = rev;
          res.recheckMs = SYNC_LIMITS.recheckMs;
          return end(res);
        }
        if (hold && sig === hold.sig && !save) return end(res, 'held');
        if (res.reads >= SYNC_LIMITS.tries) { owed = want; return end(res, 'busy'); }
        const theirs = await io.read();
        res.reads++;
        if (theirs === null) { owed = want; return end(res, 'missing'); }
        if (badRemote(theirs)) { owed = want; return enterHold(res, 'bad-remote', sig, []); }
        const rs = syncOf(theirs);
        if (rs && baseSync && rs.rev === baseSync.rev) { baseSig = sig; continue; }
        const landed = rs ? mine.find(w => !w.sure && w.rev === rs.rev) : undefined;
        if (landed) {
          const fresh = host.getLocal() !== landed.local;
          landed.sure = true;
          landed.local = landed.payload = undefined;
          base = theirs;
          baseSync = rs;
          baseSig = sig;
          hold = null;
          mergedSinceWrite = false;
          appliedFrom = undefined;
          owed = false;
          want = fresh;
          await writeVersion(theirs, res, false);
          continue;
        }
        const incoming = resetOf(rs);
        if (incoming && incoming !== resetOf(baseSync)) {
          const local = host.getLocal();
          const dirty = base === undefined || !sameData(base, local);
          if (dirty) await keep('local-before-reset', local, res);
          const p = host.apply(strip(theirs), { kind: 'reset', conflicts: [] });
          if (p && typeof (p as any).then === 'function') await p;
          base = theirs;
          baseSync = rs;
          baseSig = sig;
          mine = [];
          hold = null;
          owed = false;
          want = false;
          mergedSinceWrite = false;
          appliedFrom = undefined;
          res.reset = true;
          res.dropped = res.dropped || dirty;
          res.applied++;
          await log({ kind: 'reset', theirs: rs ? rs.rev : '', dropped: dirty });
          continue;
        }
        const lost = rs ? mine.filter(w => inLineage(rs, w.rev) === false) : [];
        const under = rs ? mine.find(w => !w.sure && inLineage(rs, w.rev) === true) : undefined;
        const from = lost.length ? lost[0].before : under ? under.payload : base;
        const local = host.getLocal();
        if (badLocal(local)) { owed = false; return end(res, 'bad-local'); }
        let r: any = null;
        let chk: { ok: boolean; errors: string[] };
        try {
          r = mergeFn(from, local, theirs);
          chk = checkFn(from, local, theirs, r.merged);
        } catch (e) {
          chk = { ok: false, errors: [`합치기 오류 — ${errText(e)}`] };
        }
        if (!chk.ok) {
          owed = want;
          const first = !hold || hold.why !== 'check-failed';
          const out = enterHold(res, 'check-failed', sig, chk.errors);
          if (first) await log({ kind: 'check-failed', theirs: rs ? rs.rev : '', base: baseSync ? baseSync.rev : '', errors: chk.errors });
          return out;
        }
        hold = null;
        if (under) { under.sure = true; under.local = under.payload = undefined; }
        if (r.needApply) {
          appliedFrom = local;
          const p = host.apply(r.merged, { kind: 'merge', conflicts: r.conflicts });
          if (p && typeof (p as any).then === 'function') await p;
          res.applied++;
          if (checkApply && !sameData(host.getLocal(), r.merged)) res.applyGap = true;
        }
        const real = !!(r.needWrite && r.needApply);
        const prevRev = baseSync ? baseSync.rev : '';
        base = theirs;
        baseSync = rs;
        baseSig = sig;
        if (real) { mergedSinceWrite = true; res.merged = true; }
        res.revived += lost.length;
        mine = rs ? mine.filter(w => inLineage(rs, w.rev) === true) : [];
        trimMine();
        want = !!(r.needWrite || (!viewLocal && want && r.viewDiffers));
        owed = want;
        res.conflicts = res.conflicts.concat(r.conflicts);
        res.fallbacks += r.fallbacks.length;
        res.unknownLists = [...new Set([...res.unknownLists, ...r.unknownLists])];
        const lc = logConflicts(r.conflicts);
        if (real || lc.loud || r.fallbacks.length || lost.length || res.applyGap) {
          await log({ kind: 'merge', theirs: rs ? rs.rev : '', base: prevRev, real, revived: lost.length, applyGap: res.applyGap, winner: r.winner, ...lc, fallbacks: r.fallbacks.slice(0, 20).map((f: any) => ({ path: f.path.join('/'), why: f.why })) });
        }
      }
    } catch (e) {
      owed = owed || want;
      return end(res, 'error', errText(e));
    }
  }

  async function doReset(o: { state?: any; kind?: 'force' | 'restore' }): Promise<SyncResult> {
    const res = blank();
    if (!ready) return end(res, 'not-ready');
    const kind = o.kind || 'force';
    try {
      const sig = await io.stat();
      let theirs: any = null;
      if (sig !== null) { theirs = await io.read(); res.reads++; }
      const readable = isObj(theirs);
      const local = o.state !== undefined ? o.state : host.getLocal();
      if (badLocal(local)) return end(res, 'bad-local');
      if (readable) {
        await ensureOrigin(theirs, res);
        await keep(kind === 'restore' ? 'before-restore' : 'before-force', theirs, res);
      }
      const rev = host.newRev();
      const at = host.now();
      const payload = stampSync(local, readable ? syncOf(theirs) : null, rev, host.dev, at, true);
      const entry: Mine = { rev, before: readable ? theirs : undefined, at, sure: false, local: o.state !== undefined ? undefined : local, payload };
      mine = [entry];
      const newSig = await io.write(payload);
      entry.sure = true;
      entry.local = entry.payload = undefined;
      base = payload;
      baseSync = payload._sync;
      baseSig = newSig === null ? undefined : newSig;
      owed = false;
      mergedSinceWrite = false;
      appliedFrom = undefined;
      hold = null;
      await writeVersion(payload, res, true);
      await log({ kind, rev, theirs: readable && syncOf(theirs) ? (syncOf(theirs) as SyncMark).rev : '' });
      res.wrote = true;
      res.rev = rev;
      res.reset = true;
      res.recheckMs = SYNC_LIMITS.recheckMs;
      return end(res);
    } catch (e) {
      return end(res, 'error', errText(e));
    }
  }

  function chain<T>(fn: () => Promise<T>): Promise<T> {
    const prev = busy;
    const p: Promise<T> = (prev ? prev.then(fn, fn) : fn()).finally(() => { if (busy === p) busy = null; });
    busy = p;
    return p;
  }

  // Drive에서 읽은 내용을 화면에 넣은 직후(부팅)에 한 번 — sig = 그 내용을 읽기 **전에** 잰 서명(모르면 undefined)
  function adopt(remote: any, sig?: string | null) {
    base = isObj(remote) ? remote : undefined;
    baseSync = syncOf(base);
    baseSig = base === undefined ? (sig === undefined ? null : sig) : sig;
    mine = [];
    owed = false;
    mergedSinceWrite = false;
    originDone = false;
    appliedFrom = undefined;
    hold = null;
    streak = 0;
    lastVersion = num(base && base.portfolioUpdatedAt);
    ready = true;
  }

  // 한 차례(§4.1) — save: 이 기기에 저장할 것이 있다. 한 번에 하나만 돌고, 도는 중에 부르면 다음 한 차례로 모은다
  function run(o: { save?: boolean } = {}): Promise<SyncResult> {
    const save = !!o.save;
    if (busy && next) { next.save = next.save || save; return next.p; }
    if (!busy) return chain(() => cycle(save));
    const slot: { save: boolean; p: Promise<SyncResult> } = { save, p: null as any };
    slot.p = chain(() => { if (next === slot) next = null; return cycle(slot.save); });
    next = slot;
    return slot.p;
  }

  // 통째 교체(§3.6) — 백업·파일 복원(state를 넘긴다) 또는 보류 중 「이 기기 내용으로 저장」. Drive 내용은 먼저 안전 사본으로
  function resetWrite(o: { state?: any; kind?: 'force' | 'restore' } = {}): Promise<SyncResult> {
    return chain(() => doReset(o));
  }

  const state = () => ({ ready, held: hold ? hold.why : '', owed, streak, rev: baseSync ? baseSync.rev : '', mine: mine.length, busy: !!busy });

  // 지금 쓸 것이 없는가(③) — 도는 차례·밀린 쓰기·멈춤이 없고, 이 기기 내용의 데이터가 Drive 내용과 같다. Drive는 부르지 않는다
  const inSync = (local: any) => viewLocal && ready && !busy && !owed && !hold && mine.every(w => w.sure) && sameAsBase(local);

  return { adopt, run, resetWrite, state, inSync };
}

export function failReasonOf(message: string): string {
  const m = String(message || '');
  if (/\b401\b/.test(m)) return '로그인이 만료됨';
  if (/\b403\b/.test(m)) return '권한 또는 저장 용량';
  if (/\b404\b/.test(m)) return '저장 파일을 찾지 못함';
  if (/\b429\b/.test(m)) return '요청이 너무 잦음';
  if (/\b5\d\d\b/.test(m)) return 'Drive 서버 오류';
  if (/failed to fetch|networkerror|network|load failed|timeout|timed out/i.test(m)) return '연결이 끊김';
  return '알 수 없는 오류';
}

// 벨에 남길 한 줄(§4.5) — 없으면 null. 401은 부르는 쪽이 지금처럼 다시 로그인으로 처리한다
export function syncBellOf(r: SyncResult): { text: string; type: 'error' | 'warning' } | null {
  if (r.stop === 'check-failed' || r.stop === 'bad-remote') return { text: '다른 기기와 내용을 합치지 못해 저장을 멈췄습니다', type: 'error' };
  if (r.stop === 'missing' && r.streak === SYNC_LIMITS.bellAt) return { text: `Drive 저장에 실패했습니다 — ${failReasonOf('404')}`, type: 'error' };
  if (r.stop === 'error' && r.streak === SYNC_LIMITS.bellAt && !/\b401\b/.test(r.error)) return { text: `Drive 저장에 실패했습니다 — ${failReasonOf(r.error)}`, type: 'error' };
  if (r.reset && r.dropped) return { text: '다른 기기에서 복원한 내용으로 바꿨습니다 — 이 기기에서 방금 고친 것은 반영되지 않았습니다', type: 'warning' };
  if (r.summary) return { text: r.summary, type: 'warning' };
  return null;
}
