// 여러 기기 동시 사용 ②-b 둘째 배포 — 저장·받기 순서(syncEngine.ts)를 앱에 잇는 자리(명세 「다기기_동시사용_설계_2026-12.md」 §5 ②-b)
// Drive 도우미 → 엔진의 io · 이 탭의 저장 묶음 → 엔진의 host · 한 번에 한 차례 · 결과 처리(저장 표시·벨·다시 확인) · 스스로 물러서기 · 되풀이 멈춤
// Drive 읽기·쓰기·시계·타이머·화면에 넣기는 밖에서 넣는다. 파일을 지우는 일은 없다.
import { createSyncEngine, SYNC_LIMITS, SYNC_BAD, SAFE_FILES, syncBellOf, failReasonOf } from './syncEngine.ts';
import type { SyncResult, SyncEngineOpts, SyncApplyInfo } from './syncEngine.ts';
import { mergeState, sameJson, NON_STATE_KEYS } from './stateMerge.ts';

export type LinkSig = { id: string; md5: string; rev: string };
export type LinkDrive = {
  stat: (name: string, id: string) => Promise<LinkSig | null>;
  text: (id: string) => Promise<string>;
  save: (name: string, data: any, id: string) => Promise<LinkSig>;
  saveVersion: (at: number) => Promise<void>;
};
export type LinkDeps = {
  stateName: string;
  drive: LinkDrive;
  dev: string;
  now: () => number;
  rand: () => string;
  getLive: () => any;
  prepare?: () => void;
  apply: (merged: any, live: any, info: SyncApplyInfo) => void | Promise<void>;
  onSynced: (m: { pu: number; cu: number }) => void;
  onGap?: () => void;
  onResult?: (r: SyncResult, o: { save: boolean }) => void;
  notify: (text: string, type: string) => void;
  onFallback: (why: string) => void;
  timer: (fn: () => void, ms: number) => any;
  clearTimer: (t: any) => void;
  visible: () => boolean;
  idleMs: () => number;
  log?: (...a: any[]) => void;
  engineOpts?: SyncEngineOpts;
};

// 조작 없이 되풀이되는 쓰기(두 기기가 서로의 내용에 스스로 반응) — 창 안에 max번이면 받기를 pauseMs 동안 쉰다
export const LINK_BRAKE = { idleMs: 60 * 1000, windowMs: 10 * 60 * 1000, max: 20, pauseMs: 10 * 60 * 1000 };
export const LINK_POLL_MS = SYNC_LIMITS.pollMs;
export const LINK_RECHECK_MS = SYNC_LIMITS.recheckMs;
export const LINK_OFF = 'off';
export const LINK_PAUSED = 'paused';
export const LINK_TEXT = {
  fallback: '새 저장 방식에 문제가 생겨 이 탭은 예전 방식으로 저장합니다',
  brake: '다른 기기와 주고받기가 되풀이되어 받기를 잠시 멈췄습니다',
};

const num = (v: any) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const errText = (e: any) => (e instanceof Error ? e.message : String(e));
const isObj = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v);

export const sigText = (s: LinkSig) => `${s.md5}|${s.rev}`;

// 이 탭의 저장 묶음에서 STATE에 두는 칸만, 이 탭과 끊긴 사본으로(JSON으로 적었을 때의 모양 = Drive에 올라가는 모양)
export function snapshotOf(live: any): any {
  if (!isObj(live)) return live;
  const out: any = {};
  for (const k of Object.keys(live)) if (!NON_STATE_KEYS.includes(k)) out[k] = live[k];
  return JSON.parse(JSON.stringify(out));
}

export const sameSlice = (a: any, b: any) => sameJson(a, b);

// 한 칸을 다시 합치기 — was = 합칠 때 본 값 · prev = 지금 화면 값 · val = 합친 값(같은 칸을 둘 다 고쳤으면 화면 값)
export function remergeSlice(path: string[], was: any, prev: any, val: any): any {
  const wrap = (v: any) => path.reduceRight((acc: any, k: string) => ({ [k]: acc }), v);
  const r = mergeState(wrap(was), wrap(prev), wrap(val), { winner: 'mine' });
  return path.reduce((o: any, k: string) => (o == null ? undefined : o[k]), r.merged);
}

// 화면 상태에 넣을 함수 — 합칠 때 본 값 그대로면 합친 값, 그 사이 달라졌으면 다시 합친 값. 오류는 box.fault에 남기고 화면 값을 둔다
export function mixer(box: { fault: any }) {
  return (path: string[], was: any, val: any, onMismatch?: 'val' | 'prev') => (prev: any) => {
    if (prev === was) return val;
    if (onMismatch === 'val') return val;
    if (onMismatch === 'prev') return prev;
    try { return remergeSlice(path, was, prev, val); } catch (e) { box.fault = box.fault || e; return prev; }
  };
}

const offResult = (): SyncResult => ({
  ok: false, stop: LINK_OFF as any, error: '', errors: [], reads: 0, applied: 0, wrote: false, rev: '', kept: false, origin: false, version: false,
  merged: false, reset: false, dropped: false, revived: 0, conflicts: [], summary: '', fallbacks: 0, unknownLists: [], applyGap: false, viewOnly: false, streak: 0, recheckMs: 0,
});

export function createSyncLink(deps: LinkDeps) {
  const log = deps.log || (() => {});
  let stateId = '';
  const safeIds: Record<string, string> = {};
  let dead = false;
  let fault: any = null;
  let wroteStamp: { pu: number; cu: number } | null = null;
  let seenStamp: { pu: number; cu: number } | null = null;
  let lastLive: any;
  let snapLive: any;
  let snap: any;
  let codeErrors = 0;
  let idleWrites: number[] = [];
  let pausedUntil = 0;
  let brakeBelled = false;
  let recheckT: any = null;
  let failN = 0;
  let failBelled = false;

  const gone = () => { if (dead) throw new Error('[Drive] stopped'); };
  const net = async <T>(fn: () => Promise<T>): Promise<T> => {
    gone();
    try { return await fn(); } catch (e) {
      const m = errText(e);
      if (/\[Drive\]/.test(m)) throw e;
      throw new Error(`[Drive] network — ${m}`);
    }
  };
  const parse = (t: string, bad: any) => { try { return JSON.parse(t); } catch { return bad; } };

  const io = {
    stat: () => net(async () => {
      let s = await deps.drive.stat(deps.stateName, stateId);
      if (!s && stateId) { stateId = ''; s = await deps.drive.stat(deps.stateName, ''); }
      stateId = s ? s.id : '';
      return s ? sigText(s) : null;
    }),
    read: () => net(async () => {
      if (!stateId) return null;
      return parse(await deps.drive.text(stateId), SYNC_BAD);
    }),
    write: (state: any) => net(async () => {
      const s = await deps.drive.save(deps.stateName, state, stateId);
      stateId = s.id;
      wroteStamp = { pu: num(state.portfolioUpdatedAt), cu: num(state.chartPrefsUpdatedAt) };
      return s.md5 || s.rev ? sigText(s) : null;
    }),
    writeVersion: (at: number) => net(() => deps.drive.saveVersion(at)),
    hasSafe: (name: string) => net(async () => {
      const s = await deps.drive.stat(name, '');
      safeIds[name] = s ? s.id : '';
      return !!s;
    }),
    readSafe: (name: string) => net(async () => {
      const s = await deps.drive.stat(name, '');
      safeIds[name] = s ? s.id : '';
      return s ? parse(await deps.drive.text(s.id), null) : null;
    }),
    writeSafe: (name: string, data: any) => net(async () => {
      if (!SAFE_FILES.includes(name)) throw new Error(`[Drive] 안전 파일 이름이 아님 — ${name}`);
      const s = await deps.drive.save(name, data, safeIds[name] || '');
      safeIds[name] = s.id;
    }),
  };

  const host = {
    dev: deps.dev,
    now: deps.now,
    newRev: deps.rand,
    getLocal: () => {
      gone();
      try { if (deps.prepare) deps.prepare(); } catch (e) { log('[sync] prepare', errText(e)); }
      const live = deps.getLive();
      lastLive = live;
      if (live !== snapLive) { snapLive = live; snap = snapshotOf(live); }
      seenStamp = isObj(snap) ? { pu: num(snap.portfolioUpdatedAt), cu: num(snap.chartPrefsUpdatedAt) } : null;
      return snap;
    },
    apply: async (merged: any, info: SyncApplyInfo) => {
      gone();
      const next = JSON.parse(JSON.stringify(merged));
      try { await deps.apply(next, lastLive, info); } catch (e) { fault = fault || e; throw e; }
      snapLive = undefined;
    },
  };

  const engine = createSyncEngine(io, host, deps.engineOpts || {});

  let seq = 0;
  let wantSave = false;
  let wantPoll = false;
  let running = false;
  let waiters: { my: number; res: (r: SyncResult) => void }[] = [];

  const settle = (upto: number, r: SyncResult) => {
    const rest: typeof waiters = [];
    for (const w of waiters) { if (w.my <= upto) w.res(r); else rest.push(w); }
    waiters = rest;
  };

  function fall(why: string) {
    if (dead) return;
    dead = true;
    if (recheckT) { deps.clearTimer(recheckT); recheckT = null; }
    log('[sync] 예전 방식으로 —', why);
    try { deps.onFallback(why); } catch { /* 알림 실패는 넘긴다 */ }
    settle(Infinity, offResult());
  }

  function brake(r: SyncResult) {
    if (!r.wrote) return;
    const t = deps.now();
    if (deps.idleMs() >= LINK_BRAKE.idleMs) idleWrites.push(t);
    idleWrites = idleWrites.filter(x => t - x <= LINK_BRAKE.windowMs);
    if (idleWrites.length >= LINK_BRAKE.max && t >= pausedUntil) {
      pausedUntil = t + LINK_BRAKE.pauseMs;
      idleWrites = [];
      log('[sync] 되풀이 — 받기 쉼');
      if (!brakeBelled) { brakeBelled = true; deps.notify(LINK_TEXT.brake, 'warning'); }
    }
  }

  // 저장이 걸린 실패만 센다(받기만 실패한 것은 벨 없음) — bellAt번째에 까닭과 함께 한 번, 성공하면 처음부터
  function failBell(r: SyncResult, save: boolean) {
    if (r.ok) { failN = 0; failBelled = false; return; }
    if (r.stop !== 'error' && r.stop !== 'missing') return;
    if (!save && !engine.state().owed) return;
    failN++;
    if (failN < SYNC_LIMITS.bellAt || failBelled || /\b401\b/.test(r.error)) return;
    failBelled = true;
    deps.notify(`Drive 저장에 실패했습니다 — ${failReasonOf(r.stop === 'missing' ? '404' : r.error)}`, 'error');
  }

  function handle(r: SyncResult, save: boolean) {
    if (dead) return;
    if (fault) { fall(`apply — ${errText(fault)}`); return; }
    if (r.stop === 'error' && !/\[Drive\]/.test(r.error)) {
      codeErrors++;
      if (codeErrors >= SYNC_LIMITS.bellAt) { fall(`error — ${r.error}`); return; }
    } else if (r.ok) codeErrors = 0;
    if (r.ok) {
      if (r.wrote && wroteStamp) deps.onSynced({ pu: wroteStamp.pu, cu: wroteStamp.cu });
      else if (save && seenStamp) deps.onSynced({ pu: seenStamp.pu, cu: seenStamp.cu });
      if (r.applyGap && !r.wrote && deps.onGap) { try { deps.onGap(); } catch (e) { log('[sync] onGap', errText(e)); } }
    }
    failBell(r, save);
    const bell = syncBellOf(r);
    if (bell && r.stop !== 'error' && r.stop !== 'missing') deps.notify(bell.text, bell.type);
    if (r.unknownLists.length || r.applyGap || r.fallbacks) log('[sync]', { unknownLists: r.unknownLists, applyGap: r.applyGap, fallbacks: r.fallbacks });
    brake(r);
    if (r.recheckMs) {
      if (recheckT) deps.clearTimer(recheckT);
      recheckT = deps.timer(() => { recheckT = null; if (!dead && deps.visible()) request(false); }, r.recheckMs);
    }
    if (deps.onResult) { try { deps.onResult(r, { save }); } catch (e) { log('[sync] onResult', errText(e)); } }
  }

  async function pump() {
    try {
      while (!dead && (wantSave || wantPoll)) {
        const save = wantSave;
        const upto = seq;
        wantSave = false;
        wantPoll = false;
        if (!save && deps.now() < pausedUntil && !engine.state().owed) { settle(upto, { ...offResult(), stop: LINK_PAUSED as any }); continue; }
        fault = null;
        wroteStamp = null;
        const r = await engine.run({ save });
        handle(r, save);
        settle(upto, dead ? offResult() : r);
      }
    } catch (e) {
      fall(`pump — ${errText(e)}`);
    } finally {
      running = false;
      if (!dead && (wantSave || wantPoll)) kick();
    }
  }
  function kick() {
    if (running || dead) return;
    running = true;
    pump();
  }
  function request(save: boolean): Promise<SyncResult> {
    if (dead) return Promise.resolve(offResult());
    if (save) wantSave = true; else wantPoll = true;
    const my = ++seq;
    const p = new Promise<SyncResult>(res => { waiters.push({ my, res }); });
    kick();
    return p;
  }

  async function reset(o: { state?: any; kind: 'force' | 'restore' }): Promise<SyncResult> {
    if (dead) return offResult();
    try {
      wroteStamp = null;
      const r = await engine.resetWrite(o.state !== undefined ? { state: snapshotOf(o.state), kind: o.kind } : { kind: o.kind });
      if (r.ok && r.wrote && o.kind === 'force' && wroteStamp) deps.onSynced({ pu: (wroteStamp as any).pu, cu: (wroteStamp as any).cu });
      if (r.recheckMs) {
        if (recheckT) deps.clearTimer(recheckT);
        recheckT = deps.timer(() => { recheckT = null; if (!dead && deps.visible()) request(false); }, r.recheckMs);
      }
      return r;
    } catch (e) {
      fall(`reset — ${errText(e)}`);
      return offResult();
    }
  }

  return {
    // 부팅 — Drive에서 읽은 글(없으면 null)과 읽기 전에 잰 서명·파일 id. 글은 엔진만 쓰는 사본으로 다시 푼다
    boot(text: string | null, sig: string | null, id = '') {
      stateId = id || '';
      snapLive = undefined;
      idleWrites = [];
      pausedUntil = 0;
      codeErrors = 0;
      engine.adopt(text == null ? undefined : JSON.parse(text), sig);
    },
    save: () => request(true),
    poll: () => request(false),
    restore: (state: any) => reset({ state, kind: 'restore' }),
    force: () => reset({ kind: 'force' }),
    // 보기 칸만 달라 쓸 것이 없는가(③ — engineOpts.viewLocal일 때만 참이 될 수 있다) · Drive를 부르지 않는다 · 화면을 건드리지 않는다(prepare 없음)
    viewOnly: () => {
      if (dead || running || wantSave) return false;
      try {
        const live = deps.getLive();
        if (live !== snapLive) { snapLive = live; snap = snapshotOf(live); }
        return engine.inSync(snap);
      } catch (e) { log('[sync] viewOnly', errText(e)); return false; }
    },
    held: () => engine.state().held,
    owed: () => engine.state().owed,
    alive: () => !dead,
    state: () => ({ ...engine.state(), dead, pausedUntil }),
    stop() {
      dead = true;
      if (recheckT) { deps.clearTimer(recheckT); recheckT = null; }
      settle(Infinity, offResult());
    },
  };
}
