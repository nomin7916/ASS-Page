#!/usr/bin/env node
// 여러 기기 동시 사용 ②-a — 저장·받기 순서 모듈 검증.   실행: npm run verify:sync-engine
//
// 발단(사용자 요청 2026-12-17): PC와 휴대폰을 같이 쓴다 — 늦게 저장한 기기가 파일을 통째로 덮지 않게
//   「Drive가 바뀌었나 → 받기 → 합치기 → 자체 검사 → 화면에 넣기 → 쓰기 직전 다시 확인 → 쓰기」 순서로만 저장한다.
//   명세 = 저장소 루트 「다기기_동시사용_설계_2026-12.md」 §3.5·§3.6·§4.1·§4.4·§4.5.
//
// 구성 ①  src/syncEngine.ts 를 **직접 import**(import = stateMerge.ts뿐) — 가짜 Drive(파일·서명·걸음 멈춤)로 장면마다.
// 구성 ②  안전 파일(처음 사본·합치기 전 사본·기록) · 실패(검사 실패·깨진 파일·연결 끊김·응답 유실).
// 구성 ③  무작위 — 기기 3대가 저장 걸음을 마구 섞는다: 빠진 칸 0 · 모든 기기가 Drive와 같음 · 다 맞춘 뒤 다시 쓰지 않음.
//          기본 300판(게이트가 느려지지 않게) · 깊게: SYNC_ENGINE_ROUNDS=10 npm run verify:sync-engine (3,000판)
// 구성 ④  소스 대조 — 이 모듈은 파일을 지우지 않고, 시계·번호·Drive를 스스로 부르지 않고, 연결 모듈(src/syncLink.ts)만 부른다.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
const ok = (label, cond) => { if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`); } };
const T = async (label, fn) => { let r = false; try { r = await fn(); } catch (e) { console.log(`    (오류) ${String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')}`); } ok(label, r === true); };

let M, E;
try {
  M = await import(pathToFileURL(join(ROOT, 'src/stateMerge.ts')).href);
  E = await import(pathToFileURL(join(ROOT, 'src/syncEngine.ts')).href);
} catch (e) {
  if (e && e.code === 'ERR_UNKNOWN_FILE_EXTENSION') {
    console.log('  (건너뜀) 이 Node는 .ts 를 직접 읽지 못합니다 — Node 22.18 이상에서 실행하세요');
    process.exit(0);
  }
  throw e;
}
const { mergeState, selfCheck, sameData, syncOf, nextSync, resetOf, NON_STATE_KEYS } = M;
const { createSyncEngine, stampSync, keepSlotAt, trimLog, failReasonOf, syncBellOf, safeKeepName, SAFE_ORIGIN, SAFE_LOG, SAFE_KEEP_N, SAFE_FILES, SYNC_BAD, SYNC_LIMITS } = E;

const STATE = 'portfolio_state.json', VERSION = 'portfolio_version.json';
const clone = (v) => JSON.parse(JSON.stringify(v));
const tick = () => new Promise((r) => setImmediate(r));
const D = (n) => `2026-12-${String(n).padStart(2, '0')}`;
const acc = (s, id) => s.portfolios.find((p) => p.id === id);
const item = (s, aid, iid) => acc(s, aid).portfolio.find((x) => x.id === iid);
const bundle = (raw) => { const out = { ...raw }; delete out._sync; return out; };

// ── 실제 저장 모양을 줄인 가짜 STATE (값은 전부 지어낸 것) ──
function mini() {
  const stock = (id, name, code, extra = {}) => ({ id, type: 'stock', category: '주식', code, name, quantity: 10, purchasePrice: 1000, investAmount: 10000, targetRatio: 10, currentPrice: 1100, changeRate: 1.2, ...extra });
  const account = (id, name, accountType, portfolio, extra = {}) => ({ id, name, accountType, startDate: '2024-01-02', portfolio, principal: 1000000, history: [{ date: D(10), evalAmount: 1000000, principal: 1000000, isFixed: true }], depositHistory: [], depositHistory2: [], settings: { mode: 'rebalance', amount: 0 }, holdingSnapshots: [], tradeLog: [], investmentNotes: [], memo: '', ...extra });
  return {
    portfolios: [
      account('A1', '연금계좌', 'pension', [stock('s1', 'KODEX 200', '069500'), stock('s2', 'TIGER 미국S&P500', '360750'), { id: 'c1', type: 'deposit', category: '예수금', name: '예수금', depositAmount: 500000 }]),
      account('A2', '해외계좌', 'overseas', [stock('u1', 'SCHD', 'SCHD', { investAmountUsd: 2500, investAmount: 0, purchasePrice: 25, quantity: 100 }), { id: 'uc', type: 'deposit', category: '예수금', name: '예수금', depositAmount: 120.5 }]),
      account('A3', '직접입력', 'simple', [], { evalAmount: 520000, principalManual: true }),
    ],
    activePortfolioId: 'A1',
    customLinks: [{ name: '금융', url: 'https://example.com/a' }],
    chartPrefs: { showKospi: true, showSp500: false, intChartPeriod: '1y' },
    portfolioUpdatedAt: 1000, chartPrefsUpdatedAt: 1000,
  };
}

// ── 가짜 Drive — 파일마다 내용(글)과 서명. manual이면 요청을 멈춰 두고 시험이 하나씩 놓아준다 ──
class Drive {
  constructor(initial) { this.files = new Map(); this.sig = new Map(); this.n = 0; this.stateWrites = 0; this.versionWrites = 0; this.safeWrites = []; this.trace = []; if (initial !== undefined) this.put(STATE, initial); }
  put(name, data) { this.files.set(name, typeof data === 'string' ? data : JSON.stringify(data)); this.sig.set(name, `g${++this.n}`); }
  get(name) { const t = this.files.get(name); if (t === undefined) return null; try { return JSON.parse(t); } catch { return SYNC_BAD; } }
  state() { return this.get(STATE); }
  stateSig() { return this.sig.has(STATE) ? this.sig.get(STATE) : null; }
}
const newCtl = () => ({ manual: false, pending: [], now: 1_000_000_000, revN: 0, fault: null, noSig: false });
function makeIO(drive, dev, ctl) {
  const op = (type, exec) => new Promise((resolve, reject) => {
    const run = () => {
      const plan = ctl.fault ? ctl.fault(dev, type) : null;
      if (plan === 'drop') return reject(new Error('Failed to fetch'));
      if (typeof plan === 'string' && plan !== 'lost') return reject(new Error(plan));
      let v;
      try { v = exec(); } catch (e) { return reject(e); }
      drive.trace.push(`${dev}:${type}`);
      if (plan === 'lost') return reject(new Error('Failed to fetch'));
      resolve(v);
    };
    if (ctl.manual) ctl.pending.push({ dev, type, run }); else run();
  });
  return {
    stat: () => op('stat', () => drive.stateSig()),
    read: () => op('read', () => drive.state()),
    write: (s) => { const text = JSON.stringify(s); return op('write', () => { drive.put(STATE, text); drive.stateWrites++; return ctl.noSig ? null : drive.stateSig(); }); },
    writeVersion: (at) => op('version', () => { drive.put(VERSION, { portfolioUpdatedAt: at }); drive.versionWrites++; }),
    hasSafe: (n) => op('has', () => drive.files.has(n)),
    readSafe: (n) => op('rsafe', () => drive.get(n)),
    writeSafe: (n, d) => { const text = JSON.stringify(d); return op('wsafe', () => { drive.put(n, text); drive.safeWrites.push(n); }); },
  };
}
async function rel(ctl, dev, type) {
  const i = ctl.pending.findIndex((j) => j.dev === dev && (!type || j.type === type));
  if (i < 0) throw new Error(`기다리는 ${dev}/${type || '*'} 없음 — 지금: ${ctl.pending.map((j) => `${j.dev}/${j.type}`).join(',') || '(없음)'}`);
  const [j] = ctl.pending.splice(i, 1);
  j.run();
  await tick();
}
async function relAll(ctl, dev) {
  for (;;) {
    const i = ctl.pending.findIndex((j) => !dev || j.dev === dev);
    if (i < 0) return;
    const [j] = ctl.pending.splice(i, 1);
    j.run();
    await tick();
  }
}
// 그 기기의 요청을 type이 나올 때까지 놓아준다(type은 남겨 둔다)
async function relUntil(ctl, dev, type) {
  for (let n = 0; n < 60; n++) {
    const j = ctl.pending.find((x) => x.dev === dev);
    if (!j) throw new Error(`${dev}의 ${type} 요청이 나오지 않음`);
    if (j.type === type) return;
    await rel(ctl, dev);
  }
  throw new Error(`${dev}의 ${type}까지 너무 김`);
}

class Dev {
  constructor(name, drive, ctl, o = {}) {
    Object.assign(this, { name, drive, ctl, dirty: false, editN: 0, applies: [], results: [], ignoreApply: false });
    const sig = drive.stateSig();
    const raw = drive.state();
    this.local = raw && raw !== SYNC_BAD ? bundle(raw) : (o.fresh || null);
    this.io = makeIO(drive, name, ctl);
    this.eng = createSyncEngine(this.io, { dev: name, now: () => ctl.now, newRev: () => `${name}${++ctl.revN}`, getLocal: () => this.local, apply: (s, info) => this.apply(s, info) }, o.engine || {});
    this.eng.adopt(raw === SYNC_BAD ? null : raw, o.noBootSig ? undefined : sig);
  }
  apply(s, info) { this.applies.push(info.kind); if (!this.ignoreApply) this.local = s; }
  edit(fn) { const n = clone(this.local); fn(n); n.portfolioUpdatedAt = ++this.ctl.now; this.local = n; this.dirty = true; this.editN++; }
  touch(fn) { const n = clone(this.local); fn(n); this.local = n; }
  async sync(save) {
    const n0 = this.editN;
    const want = save === undefined ? this.dirty : save;
    const r = await this.eng.run({ save: want });
    this.results.push(r);
    if (want && r.ok && this.editN === n0) this.dirty = false;
    return r;
  }
}
class OldTab {
  constructor(name, drive, ctl) { Object.assign(this, { name, drive, ctl }); this.reload(); }
  reload() { this.local = bundle(this.drive.state()); }
  edit(fn) { const n = clone(this.local); fn(n); n.portfolioUpdatedAt = ++this.ctl.now; this.local = n; }
  save() { this.drive.put(STATE, this.local); this.drive.stateWrites++; this.drive.put(VERSION, { portfolioUpdatedAt: this.local.portfolioUpdatedAt }); }
}
const settle = async (devs, rounds = 6) => { for (let i = 0; i < rounds; i++) for (const d of devs) await d.sync(); };
const seeded = () => stampSync(mini(), null, 'r0', 'seed', 1);
const setup = (names = ['pc', 'ph'], initial = seeded(), o = {}) => {
  const ctl = newCtl();
  const drive = new Drive(initial);
  const devs = names.map((n) => new Dev(n, drive, ctl, o[n] || {}));
  return { ctl, drive, devs, ...Object.fromEntries(devs.map((d) => [d.name, d])) };
};
const qty = (s, aid = 'A1', iid = 's1') => item(s, aid, iid).quantity;
const setQty = (aid, iid, q) => (s) => { const it = item(s, aid, iid); it.quantity = q; it.investAmount = q * 1000; };
const addNote = (aid, id) => (s) => { acc(s, aid).investmentNotes.push({ id, date: D(3), content: id }); };
const hasNote = (s, aid, id) => acc(s, aid).investmentNotes.some((x) => x.id === id);
const lineage = (s) => { const y = syncOf(s); return y ? [y.rev, ...y.anc] : []; };
const allSame = (drive, devs) => devs.every((d) => sameData(d.local, drive.state()));
const stops = (devs) => devs.flatMap((d) => d.results.map((r) => r.stop)).filter(Boolean);

// ═══ [1] 장면 ═══
console.log('\n[1] 장면 — 저장·받기 순서');

await T('#E1 서로 다른 칸을 차례로 — 둘 다 남고, 받기만 한 기기는 쓰지 않는다', async () => {
  const { drive, pc, ph } = setup();
  ph.edit(setQty('A1', 's1', 800));
  const r1 = await ph.sync();
  pc.edit(addNote('A1', 'n-pc'));
  const r2 = await pc.sync();
  const w = drive.stateWrites;
  await settle([pc, ph]);
  return r1.wrote && r1.reads === 0 && r2.wrote && r2.reads === 1 && r2.applied === 1 && r2.merged && qty(drive.state()) === 800 && hasNote(drive.state(), 'A1', 'n-pc') && qty(pc.local) === 800 && hasNote(ph.local, 'A1', 'n-pc') && drive.stateWrites === w && allSame(drive, [pc, ph]);
});

await T('#E1b 계보 — 쓸 때마다 번호가 붙고 앞 번호가 조상으로 이어진다', async () => {
  const { drive, pc, ph } = setup();
  ph.edit(setQty('A1', 's1', 11)); const a = await ph.sync();
  pc.edit(addNote('A1', 'n1')); const b = await pc.sync();
  const y = syncOf(drive.state());
  return y.rev === b.rev && y.anc[0] === a.rev && y.anc[1] === 'r0' && y.dev === 'pc' && y.at === pc.ctl.now && !y.reset && !('stockHistoryMap' in drive.state());
});

await T('#E2 같은 원본을 보고 둘이 같이 저장(뒤가 앞을 덮음) — 덮인 쪽이 다음 확인에서 되살린다', async () => {
  const { ctl, drive, pc, ph } = setup();
  ph.edit(setQty('A1', 's1', 800));
  pc.edit(addNote('A1', 'n-pc'));
  ctl.manual = true;
  const p1 = ph.sync(), p2 = pc.sync();
  await rel(ctl, 'ph', 'stat'); await rel(ctl, 'pc', 'stat');
  await rel(ctl, 'ph', 'write'); await rel(ctl, 'pc', 'write');
  await relAll(ctl);
  await Promise.all([p1, p2]);
  const covered = qty(drive.state()) === 10 && hasNote(drive.state(), 'A1', 'n-pc');
  ctl.manual = false;
  const r = await ph.sync(false);
  const w = drive.stateWrites;
  await settle([pc, ph]);
  return covered && r.revived === 1 && r.wrote && qty(drive.state()) === 800 && hasNote(drive.state(), 'A1', 'n-pc') && qty(pc.local) === 800 && drive.stateWrites === w && allSame(drive, [pc, ph]);
});

await T('#E2b 되살린 저장의 계보 = 덮은 쪽 번호 위에 — 덮은 기기는 받기만 한다', async () => {
  const { ctl, drive, pc, ph } = setup();
  ph.edit(setQty('A1', 's1', 800)); pc.edit(addNote('A1', 'n-pc'));
  ctl.manual = true;
  const p1 = ph.sync(), p2 = pc.sync();
  await rel(ctl, 'ph', 'stat'); await rel(ctl, 'pc', 'stat'); await rel(ctl, 'ph', 'write'); await rel(ctl, 'pc', 'write'); await relAll(ctl);
  const [, rp] = await Promise.all([p1, p2]);
  ctl.manual = false;
  const r = await ph.sync(false);
  const w = drive.stateWrites;
  const r2 = await pc.sync(false);
  return lineage(drive.state())[0] === r.rev && lineage(drive.state())[1] === rp.rev && r2.applied === 1 && !r2.wrote && r2.revived === 0 && drive.stateWrites === w;
});

await T('#E3 같은 칸을 둘 다 고침 — 나중에 고친 값으로 두 기기가 같아지고 벨 한 줄', async () => {
  const { drive, pc, ph } = setup();
  pc.edit(setQty('A1', 's1', 700));
  ph.edit(setQty('A1', 's1', 800));
  await pc.sync();
  const r = await ph.sync();
  await settle([pc, ph]);
  const bell = syncBellOf(r);
  return qty(drive.state()) === 800 && qty(pc.local) === 800 && r.conflicts.some((c) => !c.quiet) && r.summary.includes('KODEX 200') && bell && bell.text === r.summary && bell.type === 'warning' && allSame(drive, [pc, ph]);
});

await T('#E3b 먼저 저장했어도 나중에 고친 값이 이긴다(저장 순서가 아니라 고친 시각)', async () => {
  const { drive, pc, ph } = setup();
  ph.edit(setQty('A1', 's1', 800));
  pc.edit(setQty('A1', 's1', 700));
  await pc.sync();
  const r = await ph.sync();
  await settle([pc, ph]);
  return qty(drive.state()) === 700 && qty(ph.local) === 700 && !r.wrote && r.applied === 1 && allSame(drive, [pc, ph]);
});

await T('#E4 바뀐 것이 없으면 확인만(읽지도 쓰지도 않는다)', async () => {
  const { drive, pc } = setup();
  const t0 = drive.trace.length;
  const r = await pc.sync(false);
  return r.ok && r.reads === 0 && !r.wrote && drive.trace.slice(t0).join(',') === 'pc:stat' && drive.stateWrites === 0;
});

await T('#E4b 시세만 다른 기기끼리 — 받아도 다시 쓰지 않는다(되풀이 0)', async () => {
  const { drive, pc, ph } = setup();
  pc.touch((s) => { item(s, 'A1', 's1').currentPrice = 1111; });
  ph.touch((s) => { item(s, 'A1', 's1').currentPrice = 2222; });
  ph.edit(setQty('A1', 's2', 5));
  await ph.sync();
  const w = drive.stateWrites;
  await settle([pc, ph], 4);
  return drive.stateWrites === w && item(pc.local, 'A1', 's1').currentPrice === 1111 && qty(pc.local, 'A1', 's2') === 5;
});

await T('#E5 저장은 들어갔는데 응답을 못 받음 — 다음 확인에서 내 저장을 알아보고 다시 쓰지 않는다', async () => {
  const { ctl, drive, pc, ph } = setup();
  ph.edit(setQty('A1', 's1', 800));
  ctl.fault = (dev, type) => (dev === 'ph' && type === 'write' ? 'lost' : null);
  const r1 = await ph.sync();
  ctl.fault = null;
  const landed = qty(drive.state()) === 800 && drive.stateWrites === 1;
  const r2 = await ph.sync();
  pc.edit(addNote('A1', 'n-pc')); await pc.sync();
  await settle([pc, ph]);
  return r1.stop === 'error' && r1.streak === 1 && !r1.wrote && landed && r2.ok && r2.reads === 1 && r2.applied === 0 && !r2.wrote && r2.version && ph.eng.state().mine === 1 && drive.stateWrites === 2 && qty(drive.state()) === 800 && hasNote(drive.state(), 'A1', 'n-pc') && ph.results.every((r) => r.revived === 0);
});

await T('#E5b 응답을 못 받은 사이에 더 고쳤으면 그것만 이어서 쓴다', async () => {
  const { ctl, drive, ph } = setup();
  ph.edit(setQty('A1', 's1', 800));
  ctl.fault = (dev, type) => (type === 'write' ? 'lost' : null);
  await ph.sync();
  ctl.fault = null;
  ph.edit(addNote('A1', 'n2'));
  const r = await ph.sync();
  return r.wrote && r.reads === 1 && r.applied === 0 && drive.stateWrites === 2 && hasNote(drive.state(), 'A1', 'n2') && qty(drive.state()) === 800 && lineage(drive.state()).length === 3;
});

await T('#E5c 저장이 들어가지 않은 실패 — 다음에 그대로 다시 쓴다(되살릴 것 없음)', async () => {
  const { ctl, drive, ph } = setup();
  ph.edit(setQty('A1', 's1', 800));
  ctl.fault = (dev, type) => (type === 'write' ? 'drop' : null);
  const r1 = await ph.sync();
  const none = drive.stateWrites === 0 && ph.eng.state().owed;
  ctl.fault = null;
  const r2 = await ph.sync(false);
  return r1.stop === 'error' && none && r2.wrote && r2.reads === 0 && r2.streak === 0 && drive.stateWrites === 1 && ph.eng.state().mine === 1 && qty(drive.state()) === 800;
});

await T('#E5d 응답 못 받은 내 저장 위에 다른 기기가 덧썼어도 — 잃지 않고, 지운 줄이 되살아나지 않는다', async () => {
  const { ctl, drive, pc, ph } = setup();
  ph.edit(addNote('A1', 'n-ph'));
  ctl.fault = (dev, type) => (dev === 'ph' && type === 'write' ? 'lost' : null);
  await ph.sync();
  ctl.fault = null;
  await pc.sync(false);
  pc.edit((s) => { acc(s, 'A1').investmentNotes = []; s.portfolios[0].memo = 'pc'; });
  await pc.sync();
  const r = await ph.sync();
  await settle([pc, ph]);
  return r.ok && r.revived === 0 && !hasNote(drive.state(), 'A1', 'n-ph') && !hasNote(ph.local, 'A1', 'n-ph') && acc(ph.local, 'A1').memo === 'pc' && ph.eng.state().mine === 1 && allSame(drive, [pc, ph]);
});

await T('#E6 옛 방식 탭(계보 없이 통째로 덮음)이 섞여도 멈추지 않는다 — 내 지금 변경만 얹는다', async () => {
  const ctl = newCtl(); const drive = new Drive(seeded());
  const pc = new Dev('pc', drive, ctl); const old = new OldTab('old', drive, ctl);
  pc.edit(setQty('A1', 's1', 700)); await pc.sync();
  old.edit(addNote('A1', 'n-old')); old.save();
  pc.edit(addNote('A2', 'n-pc'));
  const r = await pc.sync();
  const w = drive.stateWrites;
  await settle([pc], 3);
  const y = syncOf(drive.state());
  return r.ok && r.wrote && r.revived === 0 && qty(drive.state()) === 10 && hasNote(drive.state(), 'A1', 'n-old') && hasNote(drive.state(), 'A2', 'n-pc') && y.anc.length === 0 && pc.eng.state().mine === 1 && drive.stateWrites === w && !stops([pc]).length;
});

await T('#E7 통째 교체(백업 복원) — Drive 내용은 먼저 안전 사본, 다른 기기는 자기 변경을 얹지 않고 그 내용으로', async () => {
  const { ctl, drive, pc, ph } = setup();
  ph.edit(setQty('A1', 's1', 800)); await ph.sync(); await pc.sync(false);
  ph.edit(addNote('A1', 'n-ph-unsaved'));
  const restored = mini(); restored.portfolios[0].memo = '복원본'; restored.portfolioUpdatedAt = ++ctl.now;
  pc.local = restored;
  const r = await pc.eng.resetWrite({ state: restored, kind: 'restore' });
  const y = syncOf(drive.state());
  const slot = safeKeepName(keepSlotAt(ctl.now));
  const kept = drive.get(slot);
  const r2 = await ph.sync();
  const kept2 = drive.get(slot);
  const bell = syncBellOf(r2);
  const w = drive.stateWrites;
  await settle([pc, ph]);
  return r.ok && r.wrote && r.reset && r.kept && r.version && y.reset === true && y.rst === y.rev && y.anc[0] === ph.results[0].rev
    && kept && qty(kept) === 800 && kept._keep.kind === 'before-restore' && kept._sync.rev === ph.results[0].rev
    && r2.ok && r2.reset && r2.dropped && !r2.wrote && ph.applies.join() === 'reset' && acc(ph.local, 'A1').memo === '복원본' && !hasNote(ph.local, 'A1', 'n-ph-unsaved') && qty(ph.local) === 10
    && kept2._keep.kind === 'local-before-reset' && hasNote(kept2, 'A1', 'n-ph-unsaved') && bell && bell.text.includes('복원') && ph.eng.state().mine === 0
    && drive.stateWrites === w && allSame(drive, [pc, ph]) && sameData(drive.state(), restored);
});

await T('#E7b 교체 뒤에 다른 기기가 덧쓴 내용만 받아도 교체가 있었음을 안다(rst)', async () => {
  const { ctl, drive, pc, ph, tb } = setup(['pc', 'ph', 'tb']);
  ph.edit(addNote('A1', 'n-ph-unsaved'));
  const restored = mini(); restored.portfolios[0].memo = '복원본'; restored.portfolioUpdatedAt = ++ctl.now;
  pc.local = restored; await pc.eng.resetWrite({ state: restored, kind: 'restore' });
  await tb.sync(false);
  tb.edit(addNote('A2', 'n-tb')); await tb.sync();
  const y = syncOf(drive.state());
  const r = await ph.sync();
  await settle([pc, ph, tb]);
  return !y.reset && y.rst === pc.eng.state().rev.replace(/^.*$/, lineage(drive.state())[1]) && resetOf(y) === lineage(drive.state())[1] && r.reset && r.dropped && !hasNote(drive.state(), 'A1', 'n-ph-unsaved') && hasNote(ph.local, 'A2', 'n-tb') && allSame(drive, [pc, ph, tb]);
});

await T('#E7c 이미 받은 교체는 다시 교체로 보지 않는다(그 뒤의 내 변경은 평소처럼 합친다)', async () => {
  const { ctl, drive, pc, ph } = setup();
  const restored = mini(); restored.portfolioUpdatedAt = ++ctl.now;
  pc.local = restored; await pc.eng.resetWrite({ state: restored, kind: 'restore' });
  await ph.sync(false);
  pc.edit(addNote('A1', 'n-pc')); await pc.sync();
  ph.edit(setQty('A1', 's1', 800));
  const r = await ph.sync();
  await settle([pc, ph]);
  return !r.reset && r.wrote && r.merged && qty(drive.state()) === 800 && hasNote(drive.state(), 'A1', 'n-pc') && syncOf(drive.state()).rst === lineage(drive.state()).at(-2) && allSame(drive, [pc, ph]);
});

await T('#E7d 내 교체가 같은 때의 다른 저장에 덮였으면 — 복원 내용을 다시 얹는다', async () => {
  const { ctl, drive, pc, ph } = setup();
  ph.edit(addNote('A2', 'n-ph'));
  const restored = mini(); restored.portfolios[0].memo = '복원본'; restored.portfolioUpdatedAt = ++ctl.now;
  pc.local = restored;
  ctl.manual = true;
  const p1 = ph.sync();
  await rel(ctl, 'ph', 'stat');
  const p2 = pc.eng.resetWrite({ state: restored, kind: 'restore' });
  await relAll(ctl, 'pc');
  await relAll(ctl, 'ph');
  await Promise.all([p1, p2]);
  ctl.manual = false;
  const covered = !syncOf(drive.state()).rst && acc(drive.state(), 'A1').memo === '';
  const r = await pc.sync(false);
  await settle([pc, ph]);
  return covered && r.revived === 1 && r.wrote && acc(drive.state(), 'A1').memo === '복원본' && hasNote(drive.state(), 'A2', 'n-ph') && allSame(drive, [pc, ph]);
});

await T('#E8 새 사용자(파일 없음) — 첫 저장이 파일을 만든다 · 둘이 같이 만들어도 하나로 맞춰진다', async () => {
  const ctl = newCtl(); const drive = new Drive();
  const a = new Dev('a', drive, ctl, { fresh: mini() }); const b = new Dev('b', drive, ctl, { fresh: mini() });
  a.edit(addNote('A1', 'n-a')); b.edit(addNote('A2', 'n-b'));
  ctl.manual = true;
  const p1 = a.sync(), p2 = b.sync();
  await rel(ctl, 'a', 'stat'); await rel(ctl, 'b', 'stat'); await rel(ctl, 'a', 'write'); await rel(ctl, 'b', 'write'); await relAll(ctl);
  await Promise.all([p1, p2]);
  ctl.manual = false;
  await settle([a, b]);
  return !drive.files.has(SAFE_ORIGIN) && hasNote(drive.state(), 'A1', 'n-a') && hasNote(drive.state(), 'A2', 'n-b') && acc(drive.state(), 'A1').investmentNotes.length === 1 && drive.state().portfolios.length === 3 && allSame(drive, [a, b]);
});

await T('#E9 확인과 읽기 사이에 다른 저장이 끼어도 놓치지 않는다(서명은 읽기 전에 잰 것)', async () => {
  const { ctl, drive, pc, ph } = setup();
  ph.edit(setQty('A1', 's1', 800)); await ph.sync();
  ctl.manual = true;
  const p = pc.sync(false);
  await rel(ctl, 'pc', 'stat');
  ph.edit(addNote('A1', 'n-ph2')); const q = ph.sync(); await relAll(ctl, 'ph'); await q;
  await relAll(ctl, 'pc');
  const r = await p;
  ctl.manual = false;
  const r2 = await pc.sync(false);
  return r.ok && r.reads === 2 && r.applied === 1 && !r.wrote && qty(pc.local) === 800 && hasNote(pc.local, 'A1', 'n-ph2') && r2.reads === 0;
});

await T('#E10 받은 뒤 쓰기 직전에 다시 확인 — 그 사이 또 바뀌었으면 다시 받아 합친다', async () => {
  const { ctl, drive, pc, ph } = setup();
  ph.edit(setQty('A1', 's1', 800)); await ph.sync();
  pc.edit(addNote('A1', 'n-pc'));
  ctl.manual = true;
  const p = pc.sync();
  await rel(ctl, 'pc', 'stat'); await rel(ctl, 'pc', 'read');
  await relUntil(ctl, 'pc', 'stat');
  ph.edit(setQty('A1', 's2', 55)); const q = ph.sync(); await relAll(ctl, 'ph'); await q;
  await relAll(ctl, 'pc');
  const r = await p;
  ctl.manual = false;
  await settle([pc, ph]);
  return r.ok && r.reads === 2 && r.wrote && qty(drive.state()) === 800 && qty(drive.state(), 'A1', 's2') === 55 && hasNote(drive.state(), 'A1', 'n-pc') && allSame(drive, [pc, ph]);
});

await T(`#E11 ${SYNC_LIMITS.tries}번 다시 받아도 계속 바뀌면 이번 차례는 쉰다(쓰지 않음) — 다음 차례에 잇는다`, async () => {
  const { ctl, drive, pc, ph } = setup();
  pc.edit(addNote('A1', 'n-pc'));
  ph.edit(setQty('A1', 's1', 801)); await ph.sync();
  ctl.manual = true;
  const p = pc.sync();
  for (let i = 0; i < SYNC_LIMITS.tries; i++) {
    await rel(ctl, 'pc', 'stat'); await rel(ctl, 'pc', 'read');
    await relUntil(ctl, 'pc', 'stat');
    ph.edit(setQty('A1', 's1', 802 + i)); const q = ph.sync(); await relAll(ctl, 'ph'); await q;
  }
  await relAll(ctl, 'pc');
  const r = await p;
  ctl.manual = false;
  const before = hasNote(drive.state(), 'A1', 'n-pc');
  const owed = pc.eng.state().owed;
  const r2 = await pc.sync(false);
  return r.stop === 'busy' && !r.wrote && r.reads === SYNC_LIMITS.tries && !before && owed === true && pc.eng.state().owed === false && r2.wrote && hasNote(drive.state(), 'A1', 'n-pc') && qty(drive.state()) === 802 + SYNC_LIMITS.tries - 1;
});

await T('#E12 한 번에 하나만 — 도는 중에 여러 번 불러도 다음 한 차례로 모은다', async () => {
  const { ctl, drive, pc } = setup();
  pc.edit(addNote('A1', 'n1'));
  ctl.manual = true;
  const p1 = pc.eng.run({ save: true });
  const p2 = pc.eng.run({});
  const p3 = pc.eng.run({ save: true });
  const p4 = pc.eng.run({});
  await tick();
  const one = ctl.pending.length === 1 && p2 === p3 && p3 === p4 && p1 !== p2;
  pc.edit(addNote('A1', 'n2'));
  await relAll(ctl);
  const [a, b] = await Promise.all([p1, p2]);
  ctl.manual = false;
  return one && a.wrote && b.wrote && drive.stateWrites === 2 && hasNote(drive.state(), 'A1', 'n2') && !pc.eng.state().busy;
});

await T('#E13 화면에 넣은 것이 아직 저장 묶음에 안 들어왔으면 쓰지 않는다(옛 묶음으로 덮지 않게)', async () => {
  const { drive, pc, ph } = setup();
  ph.edit(setQty('A1', 's1', 800)); await ph.sync();
  pc.edit(addNote('A1', 'n-pc'));
  pc.ignoreApply = true;
  const r = await pc.sync();
  const w = drive.stateWrites;
  const r2 = await pc.sync();
  const still = drive.stateWrites === w && qty(drive.state()) === 800 && !hasNote(drive.state(), 'A1', 'n-pc');
  pc.ignoreApply = false;
  pc.local = mergeState(mini(), pc.local, drive.state()).merged;
  const r3 = await pc.sync();
  return r.stop === 'stale-local' && r.applyGap && !r.wrote && r2.stop === 'stale-local' && still && r3.wrote && qty(drive.state()) === 800 && hasNote(drive.state(), 'A1', 'n-pc');
});

await T('#E14 보기 칸만 바꾼 저장 — 쓰되, 받은 기기는 자기 보기를 지키고 다시 쓰지 않는다', async () => {
  const { drive, pc, ph } = setup();
  pc.touch((s) => { s.chartPrefs.showKospi = false; s.chartPrefsUpdatedAt = 2000; });
  const r = await pc.sync(true);
  const v0 = drive.versionWrites;
  const w = drive.stateWrites;
  const r2 = await ph.sync(false);
  await settle([pc, ph], 3);
  ph.edit(setQty('A1', 's1', 800));
  const r3 = await ph.sync();
  await settle([pc, ph], 3);
  return r.wrote && !r.version && v0 === 0 && r2.ok && !r2.wrote && r2.applied === 0 && ph.local.chartPrefs.showKospi === true && drive.stateWrites === w + 1 && r3.wrote && drive.state().chartPrefs.showKospi === true && pc.local.chartPrefs.showKospi === false && qty(pc.local) === 800;
});

await T('#E14b 받는 차례에 보기 칸만 다른 저장 요청 — 요청이 있을 때만 쓴다', async () => {
  const { drive, pc, ph } = setup();
  pc.edit(setQty('A1', 's1', 700)); await pc.sync();
  ph.touch((s) => { s.chartPrefs.intChartPeriod = '3m'; s.chartPrefsUpdatedAt = 3000; });
  const r = await ph.sync(true);
  return r.reads === 1 && r.applied === 1 && r.wrote && !r.merged && !r.kept && drive.state().chartPrefs.intChartPeriod === '3m' && qty(drive.state()) === 700;
});

await T('#E14c 한쪽만 데이터를 고쳤으면 진짜 합치기가 아니다(합치기 전 사본·기록 없음)', async () => {
  const { drive, pc, ph } = setup();
  pc.touch((s) => { s.chartPrefs.showKospi = false; s.chartPrefsUpdatedAt = 2000; });
  await pc.sync(true);
  ph.edit(setQty('A1', 's1', 800));
  const r = await ph.sync();
  return r.wrote && r.reads === 1 && r.applied === 0 && !r.merged && !r.kept && !drive.files.has(SAFE_LOG) && !drive.safeWrites.length && qty(drive.state()) === 800 && drive.state().chartPrefs.showKospi === true;
});

await T('#E15 VERSION은 계좌 내용 시각이 늘 때만 쓴다', async () => {
  const { drive, pc } = setup();
  pc.edit(addNote('A1', 'n1'));
  const r = await pc.sync();
  pc.touch((s) => { s.chartPrefs.showSp500 = true; });
  const r2 = await pc.sync(true);
  return r.version && drive.get(VERSION).portfolioUpdatedAt === pc.local.portfolioUpdatedAt && !r2.version && drive.versionWrites === 1;
});

await T('#E15b VERSION 쓰기가 실패해도 저장은 끝난다 — 다음 저장에서 다시 쓴다', async () => {
  const { ctl, drive, pc } = setup();
  pc.edit(addNote('A1', 'n1'));
  ctl.fault = (dev, type) => (type === 'version' ? 'drop' : null);
  const r = await pc.sync();
  ctl.fault = null;
  pc.touch((s) => { s.chartPrefs.showSp500 = true; });
  const r2 = await pc.sync(true);
  return r.ok && r.wrote && !r.version && r2.version && drive.versionWrites === 1;
});

await T('#E16 쓰기가 서명을 돌려주지 못해도 — 한 번 읽어 내 저장임을 알아본다(넣지도 쓰지도 않음)', async () => {
  let merges = 0;
  const { ctl, drive, pc } = setup(['pc'], seeded(), { pc: { engine: { mergeState: (...a) => { merges++; return mergeState(...a); } } } });
  ctl.noSig = true;
  pc.edit(addNote('A1', 'n1')); await pc.sync();
  const r = await pc.sync(false);
  const r2 = await pc.sync(false);
  return r.ok && r.reads === 1 && r.applied === 0 && !r.wrote && r2.reads === 0 && drive.stateWrites === 1 && merges === 0;
});

await T('#E17 부팅 때 서명을 못 쟀으면 — 첫 차례에 한 번 읽어 맞춘다', async () => {
  const a = setup(['pc'], seeded(), { pc: { noBootSig: true } });
  const r = await a.pc.sync(false);
  const r2 = await a.pc.sync(false);
  const b = setup(['pc'], mini(), { pc: { noBootSig: true } });
  const r3 = await b.pc.sync(false);
  const r4 = await b.pc.sync(false);
  return r.reads === 1 && r.applied === 0 && !r.wrote && r2.reads === 0 && r3.reads === 1 && r3.applied === 0 && !r3.wrote && r4.reads === 0 && b.drive.stateWrites === 0;
});

await T('#E18 아직 Drive 내용을 받지 않은 엔진은 아무것도 하지 않는다', async () => {
  const ctl = newCtl(); const drive = new Drive(seeded());
  const eng = createSyncEngine(makeIO(drive, 'x', ctl), { dev: 'x', now: () => 1, newRev: () => 'x1', getLocal: () => mini(), apply: () => {} });
  const r = await eng.run({ save: true });
  const r2 = await eng.resetWrite({});
  return r.stop === 'not-ready' && r2.stop === 'not-ready' && drive.trace.length === 0 && drive.stateWrites === 0;
});

await T(`#E19 내 저장 기록 — ${SYNC_LIMITS.mineMax}건까지 · 넘친 것은 앞 기록에 이어 붙여(되살릴 범위는 그대로)`, async () => {
  const { ctl, drive, pc, ph } = setup();
  ctl.manual = true;
  ph.edit(addNote('A2', 'n-ph'));
  const p = ph.sync();
  await rel(ctl, 'ph', 'stat');
  const n = SYNC_LIMITS.mineMax + 3;
  for (let i = 0; i < n; i++) { pc.edit(addNote('A1', `n${i}`)); const q = pc.sync(); await relAll(ctl, 'pc'); await q; }
  const kept = pc.eng.state().mine === SYNC_LIMITS.mineMax;
  await relAll(ctl, 'ph'); await p;
  ctl.manual = false;
  const covered = acc(drive.state(), 'A1').investmentNotes.length === 0;
  const r = await pc.sync(false);
  await settle([pc, ph]);
  return kept && covered && r.revived === SYNC_LIMITS.mineMax && acc(drive.state(), 'A1').investmentNotes.length === n && hasNote(drive.state(), 'A2', 'n-ph') && allSame(drive, [pc, ph]);
});

await T('#E19b 내 저장 기록은 10분만 든다 · 계보에서 멀리 밀린 것도 뺀다', async () => {
  const { ctl, drive, pc, ph } = setup();
  pc.edit(addNote('A1', 'n1')); await pc.sync();
  ctl.now += SYNC_LIMITS.mineMs + 1000;
  pc.edit(addNote('A1', 'n2')); await pc.sync();
  const timed = pc.eng.state().mine === 1;
  for (let i = 0; i < SYNC_LIMITS.ancNear + 5; i++) { ph.edit(setQty('A1', 's1', 100 + i)); await ph.sync(); }
  await pc.sync(false);
  return timed && pc.eng.state().mine === 0 && lineage(drive.state()).includes(pc.results[1].rev);
});

// ═══ [2] 안전 파일 · 실패 ═══
console.log('\n[2] 안전 파일 · 실패');

await T('#K1 처음 사본 — 옛 방식 내용 위에 처음 쓰기 직전 한 번, 손대기 전 내용 그대로', async () => {
  const before = mini();
  const { drive, pc, ph } = setup(['pc', 'ph'], before);
  pc.edit(setQty('A1', 's1', 700));
  const t0 = drive.trace.length;
  const r = await pc.sync();
  const order = drive.trace.slice(t0).join(',');
  const origin = drive.get(SAFE_ORIGIN);
  pc.edit(addNote('A1', 'n1')); const r2 = await pc.sync();
  ph.edit(addNote('A2', 'n2')); const r3 = await ph.sync();
  return r.origin && order === 'pc:stat,pc:has,pc:wsafe,pc:write,pc:version' && JSON.stringify(origin) === JSON.stringify(before) && !r2.origin && !r3.origin && drive.safeWrites.filter((n) => n === SAFE_ORIGIN).length === 1 && JSON.stringify(drive.get(SAFE_ORIGIN)) === JSON.stringify(before);
});

await T('#K1b 처음 사본이 이미 있으면 다시 쓰지 않는다(다른 기기·다음 접속)', async () => {
  const { drive, pc } = setup(['pc'], mini());
  drive.put(SAFE_ORIGIN, { marker: '먼저 있던 사본' });
  pc.edit(setQty('A1', 's1', 700));
  const r = await pc.sync();
  return r.wrote && !r.origin && drive.get(SAFE_ORIGIN).marker === '먼저 있던 사본' && !drive.safeWrites.includes(SAFE_ORIGIN);
});

await T('#K1c 처음 사본을 못 쓰면 STATE도 쓰지 않는다 — 다음 차례에 사본부터 다시', async () => {
  const { ctl, drive, pc } = setup(['pc'], mini());
  pc.edit(setQty('A1', 's1', 700));
  ctl.fault = (dev, type) => (type === 'wsafe' ? 'drop' : null);
  const r = await pc.sync();
  const none = drive.stateWrites === 0 && !drive.files.has(SAFE_ORIGIN);
  ctl.fault = null;
  const r2 = await pc.sync(false);
  return r.stop === 'error' && none && r2.wrote && r2.origin && qty(drive.get(SAFE_ORIGIN)) === 10 && qty(drive.state()) === 700;
});

await T('#K1d 첫 쓰기가 통째 교체(복원)여도 처음 사본부터 남긴다', async () => {
  const before = mini();
  const { ctl, drive, pc } = setup(['pc'], before);
  const restored = mini(); restored.portfolios[0].memo = '복원본'; restored.portfolioUpdatedAt = ++ctl.now;
  pc.local = restored;
  const r = await pc.eng.resetWrite({ state: restored, kind: 'restore' });
  const kept = drive.get(safeKeepName(keepSlotAt(ctl.now)));
  return r.ok && r.origin && r.kept && JSON.stringify(drive.get(SAFE_ORIGIN)) === JSON.stringify(before) && kept._keep.kind === 'before-restore' && kept._keep.rev === '' && acc(kept, 'A1').memo === '' && drive.trace.filter((x) => x === 'pc:wsafe' || x === 'pc:write').join(',') === 'pc:wsafe,pc:wsafe,pc:write,pc:wsafe';
});

await T('#K2 합치기 전 사본 — 두 쪽 다 바뀐 진짜 합치기 때만, 쓰기 직전에, 그때의 Drive 내용', async () => {
  const { ctl, drive, pc, ph } = setup();
  ph.edit(setQty('A1', 's1', 800)); const a = await ph.sync();
  const r0 = await pc.sync(false);
  ph.edit(setQty('A1', 's1', 801)); const b = await ph.sync();
  pc.edit(addNote('A1', 'n-pc'));
  const t0 = drive.trace.length;
  const r = await pc.sync();
  const order = drive.trace.slice(t0).join(',');
  const slot = safeKeepName(keepSlotAt(ctl.now));
  const kept = drive.get(slot);
  return !r0.kept && !a.kept && !b.kept && r.kept && r.merged && order === 'pc:stat,pc:read,pc:rsafe,pc:wsafe,pc:stat,pc:wsafe,pc:write,pc:version' && qty(kept) === 801 && !hasNote(kept, 'A1', 'n-pc') && kept._keep.kind === 'pre-merge' && kept._keep.rev === b.rev && kept._keep.dev === 'pc' && kept._sync.rev === b.rev && drive.safeWrites.filter((n) => /^sync_keep_/.test(n)).length === 1;
});

await T('#K2b 합치기 전 사본을 못 쓰면 합친 내용을 쓰지 않는다 — 다음 차례에 사본부터', async () => {
  const { ctl, drive, pc, ph } = setup();
  ph.edit(setQty('A1', 's1', 800)); await ph.sync();
  pc.edit(addNote('A1', 'n-pc'));
  let n = 0;
  ctl.fault = (dev, type) => (dev === 'pc' && type === 'wsafe' && ++n >= 2 ? 'drop' : null);
  const r = await pc.sync();
  const w = drive.stateWrites;
  ctl.fault = null;
  const r2 = await pc.sync(false);
  return r.stop === 'error' && r.applied === 1 && !r.wrote && w === 1 && r2.wrote && r2.kept && qty(drive.get(safeKeepName(keepSlotAt(ctl.now)))) === 800 && hasNote(drive.state(), 'A1', 'n-pc') && qty(drive.state()) === 800;
});

await T(`#K2c 사본 칸은 ${SAFE_KEEP_N}개를 시각에 따라 돌려 쓴다 · 이름은 정해진 것뿐`, async () => {
  const slots = new Set();
  for (let i = 0; i < 40; i++) slots.add(keepSlotAt(1_700_000_000_000 + i * SYNC_LIMITS.keepMs));
  return slots.size === SAFE_KEEP_N && [...slots].every((n) => n >= 0 && n < SAFE_KEEP_N) && keepSlotAt(5) === keepSlotAt(SYNC_LIMITS.keepMs - 1) && keepSlotAt(0) !== keepSlotAt(SYNC_LIMITS.keepMs)
    && SAFE_FILES.join() === ['sync_origin_state.json', 'sync_log.json', 'sync_keep_0.json', 'sync_keep_1.json', 'sync_keep_2.json', 'sync_keep_3.json', 'sync_keep_4.json'].join();
});

await T('#K3 기록 — 진짜 합치기·충돌(두 값)·되살림을 남긴다 · 받기만 한 것은 남기지 않는다', async () => {
  const { drive, pc, ph } = setup();
  ph.edit(setQty('A1', 's1', 800)); await ph.sync();
  await pc.sync(false);
  const none = !drive.files.has(SAFE_LOG);
  pc.edit(setQty('A1', 's1', 700));
  ph.edit(setQty('A1', 's1', 900));
  await pc.sync(); await ph.sync();
  const lines = drive.get(SAFE_LOG).lines;
  const c = lines.at(-1).conflicts[0];
  return none && lines.length === 1 && lines[0].kind === 'merge' && lines[0].dev === 'ph' && lines[0].loud === 1 && c.path.startsWith('portfolios/') && c.names.includes('KODEX 200') && JSON.stringify(c.mine).includes('900') && JSON.stringify(c.theirs).includes('700') && c.picked === 'mine' && lines[0].theirs === pc.results.at(-1).rev;
});

await T('#K3b 기록을 못 써도 저장은 막지 않는다', async () => {
  const { ctl, drive, pc, ph } = setup();
  ph.edit(setQty('A1', 's1', 800)); await ph.sync();
  pc.edit(addNote('A1', 'n-pc'));
  ctl.fault = (dev, type) => (type === 'rsafe' ? 'drop' : null);
  const r = await pc.sync();
  return r.ok && r.wrote && r.kept && !drive.files.has(SAFE_LOG);
});

await T(`#K3c 기록은 최근 ${SYNC_LIMITS.logMax}건 · 크기 상한 · 큰 값은 줄인다`, async () => {
  const many = trimLog(Array.from({ length: SYNC_LIMITS.logMax + 50 }, (_, i) => ({ i })));
  const fat = trimLog(Array.from({ length: 30 }, (_, i) => ({ i, pad: 'x'.repeat(50000) })));
  const { drive, pc, ph } = setup();
  const big = 'm'.repeat(SYNC_LIMITS.logValChars + 100);
  pc.edit((s) => { acc(s, 'A1').memo = big; }); ph.edit((s) => { acc(s, 'A1').memo = '짧은 메모'; });
  await pc.sync(); await ph.sync();
  const c = drive.get(SAFE_LOG).lines[0].conflicts[0];
  return many.length === SYNC_LIMITS.logMax && many[0].i === 50 && JSON.stringify(fat).length <= SYNC_LIMITS.logChars && fat.at(-1).i === 29 && c.theirs._cut === true && c.theirs.len > SYNC_LIMITS.logValChars && c.mine === '짧은 메모';
});

const broken = (b, m, t, o) => { const r = mergeState(b, m, t, o); return { ...r, merged: { ...r.merged, portfolios: r.merged.portfolios.slice(1) } }; };

await T('#K4 자체 검사 실패 — 쓰지 않고 넣지 않고 멈춘다 · 벨 한 번 · 기록(자리 이름)', async () => {
  let bad = true;
  const { drive, pc, ph } = setup(['pc', 'ph'], seeded(), { ph: { engine: { mergeState: (...a) => (bad ? broken(...a) : mergeState(...a)) } } });
  pc.edit(setQty('A1', 's1', 700)); await pc.sync();
  ph.edit(addNote('A2', 'n-ph'));
  const w = drive.stateWrites;
  const r = await ph.sync();
  const t0 = drive.trace.length;
  const r2 = await ph.sync(false);
  const quiet = drive.trace.slice(t0).join(',') === 'ph:stat';
  const r3 = await ph.sync(true);
  const bell = syncBellOf(r);
  const line = drive.get(SAFE_LOG).lines.at(-1);
  const held = ph.eng.state().held === 'check-failed' && drive.stateWrites === w && ph.applies.length === 0 && qty(ph.local) === 10 && hasNote(ph.local, 'A2', 'n-ph');
  bad = false;
  const r4 = await ph.sync(true);
  return r.stop === 'check-failed' && r.errors.length > 0 && bell && bell.type === 'error' && bell.text === '다른 기기와 내용을 합치지 못해 저장을 멈췄습니다' && r2.stop === 'held' && quiet && r3.stop === 'held' && r3.reads === 1 && syncBellOf(r2) === null && syncBellOf(r3) === null
    && line.kind === 'check-failed' && line.errors.length > 0 && drive.get(SAFE_LOG).lines.filter((l) => l.kind === 'check-failed').length === 1 && held
    && r4.ok && r4.wrote && ph.eng.state().held === '' && qty(drive.state()) === 700 && hasNote(drive.state(), 'A2', 'n-ph');
});

await T('#K4b 멈춘 뒤 「이 기기 내용으로 저장」 — Drive 내용을 안전 사본으로 남기고 통째로 쓴다', async () => {
  const { ctl, drive, pc, ph } = setup(['pc', 'ph'], seeded(), { ph: { engine: { mergeState: broken } } });
  pc.edit(setQty('A1', 's1', 700)); const a = await pc.sync();
  ph.edit(addNote('A2', 'n-ph')); await ph.sync();
  const r = await ph.eng.resetWrite({ kind: 'force' });
  const kept = drive.get(safeKeepName(keepSlotAt(ctl.now)));
  const r2 = await pc.sync(false);
  return r.ok && r.wrote && r.kept && ph.eng.state().held === '' && kept._keep.kind === 'before-force' && qty(kept) === 700 && kept._sync.rev === a.rev && syncOf(drive.state()).reset === true && qty(drive.state()) === 10 && hasNote(drive.state(), 'A2', 'n-ph') && r2.reset && !r2.dropped && qty(pc.local) === 10 && drive.get(SAFE_LOG).lines.at(-1).kind === 'reset';
});

await T('#K4c 합치기 코드가 오류를 내도 같은 길(멈춤) — 화면·Drive는 그대로', async () => {
  const { drive, pc, ph } = setup(['pc', 'ph'], seeded(), { ph: { engine: { mergeState: () => { throw new Error('boom'); } } } });
  pc.edit(setQty('A1', 's1', 700)); await pc.sync();
  ph.edit(addNote('A2', 'n-ph'));
  const w = drive.stateWrites;
  const r = await ph.sync();
  return r.stop === 'check-failed' && r.errors[0].includes('합치기 오류') && drive.stateWrites === w && ph.applies.length === 0;
});

await T('#K5 받은 파일이 깨짐(JSON 아님·계좌 0개·묶음 아님) — 받지 않고 쓰지 않는다', async () => {
  const out = [];
  for (const bad of ['{깨진 글', { ...seeded(), portfolios: [] }, [1, 2], { hello: 1 }]) {
    const { drive, pc } = setup(['pc']);
    pc.edit(addNote('A1', 'n-pc'));
    drive.put(STATE, bad);
    const text = drive.files.get(STATE);
    const r = await pc.sync();
    const r2 = await pc.sync(false);
    out.push(r.stop === 'bad-remote' && syncBellOf(r).type === 'error' && r2.stop === 'held' && drive.files.get(STATE) === text && drive.stateWrites === 0 && pc.applies.length === 0 && hasNote(pc.local, 'A1', 'n-pc') && pc.eng.state().held === 'bad-remote');
  }
  return out.every(Boolean);
});

await T('#K5b 깨진 파일 뒤 「이 기기 내용으로 저장」 — 읽을 수 없는 내용은 사본 없이, 그래도 저장은 된다', async () => {
  const { drive, pc } = setup(['pc']);
  pc.edit(addNote('A1', 'n-pc'));
  drive.put(STATE, '{깨진 글');
  await pc.sync();
  const r = await pc.eng.resetWrite({ kind: 'force' });
  const r2 = await pc.sync(false);
  return r.ok && r.wrote && !r.kept && hasNote(drive.state(), 'A1', 'n-pc') && syncOf(drive.state()).reset === true && syncOf(drive.state()).anc.length === 0 && r2.ok && r2.reads === 0 && pc.eng.state().held === '';
});

await T('#K6 저장 파일이 사라짐 — 새로 만들지 않고 알린다(같은 이름 파일이 둘 생기지 않게)', async () => {
  const { drive, pc } = setup(['pc']);
  pc.edit(addNote('A1', 'n-pc'));
  drive.files.delete(STATE); drive.sig.delete(STATE);
  const rs = [await pc.sync(), await pc.sync(), await pc.sync(), await pc.sync()];
  const bells = rs.map(syncBellOf);
  return rs.every((r) => r.stop === 'missing' && !r.wrote && r.reads === 0) && !drive.files.has(STATE) && rs[2].streak === 3 && bells[0] === null && bells[1] === null && bells[2].text === 'Drive 저장에 실패했습니다 — 저장 파일을 찾지 못함' && bells[3] === null && pc.eng.state().owed;
});

await T('#K7 연결 끊김 — 조용히 다시, 세 번 이어 실패하면 까닭과 함께 한 줄 · 성공하면 처음부터', async () => {
  const { ctl, drive, pc } = setup(['pc']);
  pc.edit(addNote('A1', 'n-pc'));
  ctl.fault = (dev, type) => (type === 'stat' ? 'drop' : null);
  const rs = [await pc.sync(), await pc.sync(), await pc.sync(), await pc.sync()];
  const bells = rs.map(syncBellOf);
  ctl.fault = null;
  const r = await pc.sync();
  ctl.fault = (dev, type) => (type === 'write' ? '[Drive] 파일 덮어쓰기(portfolio_state.json) 실패 403: storageQuotaExceeded' : null);
  pc.edit(addNote('A1', 'n2'));
  const qs = [await pc.sync(), await pc.sync(), await pc.sync()];
  return rs.every((x) => x.stop === 'error') && rs.map((x) => x.streak).join() === '1,2,3,4' && bells[0] === null && bells[1] === null && bells[2].text === 'Drive 저장에 실패했습니다 — 연결이 끊김' && bells[2].type === 'error' && bells[3] === null && r.wrote && r.streak === 0 && hasNote(drive.state(), 'A1', 'n-pc')
    && qs[0].streak === 1 && syncBellOf(qs[2]).text === 'Drive 저장에 실패했습니다 — 권한 또는 저장 용량' && drive.stateWrites === 1;
});

await T('#K7b 401(로그인 만료)은 벨에 남기지 않는다 — 부르는 쪽이 지금처럼 다시 연결한다', async () => {
  const { ctl, pc } = setup(['pc']);
  pc.edit(addNote('A1', 'n-pc'));
  ctl.fault = (dev, type) => (type === 'write' ? '[Drive] 파일 덮어쓰기(portfolio_state.json) 실패 401: Invalid Credentials' : null);
  const rs = [await pc.sync(), await pc.sync(), await pc.sync()];
  return rs[2].streak === 3 && rs[2].error.includes('401') && rs.every((r) => syncBellOf(r) === null);
});

await T('#K7c 까닭 글 — 상태 숫자·연결 오류', async () => {
  const f = failReasonOf;
  return f('실패 401: x') === '로그인이 만료됨' && f('실패 403: x') === '권한 또는 저장 용량' && f('실패 404: x') === '저장 파일을 찾지 못함' && f('실패 429: x') === '요청이 너무 잦음' && f('실패 503: x') === 'Drive 서버 오류' && f('실패 500: x') === 'Drive 서버 오류' && f('TypeError: Failed to fetch') === '연결이 끊김' && f('Load failed') === '연결이 끊김' && f('') === '알 수 없는 오류' && f(undefined) === '알 수 없는 오류';
});

await T('#K8 이 기기 내용이 비었으면(계좌 0개·묶음 아님) 쓰지 않는다 — Drive를 빈 내용으로 덮지 않게', async () => {
  const out = [];
  for (const bad of [{ ...mini(), portfolios: [] }, null, { hello: 1 }]) {
    const { drive, pc, ph } = setup();
    pc.local = bad;
    const r = await pc.sync(true);
    ph.edit(setQty('A1', 's1', 800)); await ph.sync();
    const r2 = await pc.sync(true);
    const r3 = await pc.eng.resetWrite({ kind: 'force' });
    out.push(r.stop === 'bad-local' && r2.stop === 'bad-local' && r3.stop === 'bad-local' && !r.wrote && !r2.wrote && !r3.wrote && drive.stateWrites === 1 && qty(drive.state()) === 800 && pc.applies.length === 0);
  }
  return out.every(Boolean);
});

await T('#K9 계보 붙이기 — STATE에 두지 않는 칸은 빼고 · 교체 표시와 교체 번호', async () => {
  const s = { ...mini(), stockHistoryMap: { a: 1 }, marketIndices: {}, marketIndicators: {}, indicatorHistoryMap: {}, _sync: { v: 1, rev: 'old', dev: 'x', at: 1, anc: [] } };
  const a = stampSync(s, syncOf(s), 'n1', 'pc', 5);
  const b = stampSync(a, syncOf(a), 'n2', 'pc', 6, true);
  const c = stampSync(b, syncOf(b), 'n3', 'ph', 7);
  return NON_STATE_KEYS.filter((k) => k !== '_sync').every((k) => !(k in a)) && a._sync.rev === 'n1' && a._sync.anc.join() === 'old' && !a._sync.rst && b._sync.reset === true && b._sync.rst === 'n2' && !c._sync.reset && c._sync.rst === 'n2' && resetOf(c._sync) === 'n2' && resetOf(a._sync) === null && resetOf(null) === null && s._sync.rev === 'old' && 'stockHistoryMap' in s
    && nextSync(null, 'x', 'd', 1).anc.length === 0 && syncOf({ _sync: { v: 1, rev: 'a', dev: 'd', at: 1, anc: [], rst: 'q' } }).rst === 'q' && !('rst' in syncOf({ _sync: { v: 1, rev: 'a', dev: 'd', at: 1, anc: [], rst: 5 } }));
});

// ═══ [2b] 보기는 이 기기 것(③ — viewLocal) ═══
console.log('\n[2b] 보기는 이 기기 것 — 보기만 바뀐 저장은 쓰지 않는다');
const VL = { engine: { viewLocal: true } };
const viewEdit = (id, period) => (s) => { s.activePortfolioId = id; s.chartPrefs = { ...s.chartPrefs, intChartPeriod: period, showKospi: !s.chartPrefs.showKospi, sectionCollapsedMap: { [id]: { table: true } } }; };

await T('#V1 보기만 바꾸고 저장 — 쓰지 않는다(ok · viewOnly) · Drive 글·서명 그대로 · Drive에는 확인 한 번뿐 · 안전 파일 0', async () => {
  const { drive, pc } = setup(['pc'], seeded(), { pc: VL });
  const text0 = drive.files.get(STATE), sig0 = drive.stateSig(), w0 = drive.stateWrites, t0 = drive.trace.length;
  pc.edit(viewEdit('A2', '3m'));
  const r = await pc.sync(true);
  return r.ok && r.viewOnly === true && !r.wrote && !r.recheckMs && drive.stateWrites === w0 && drive.versionWrites === 0 && drive.files.get(STATE) === text0 && drive.stateSig() === sig0
    && drive.trace.slice(t0).join() === 'pc:stat' && drive.safeWrites.length === 0 && !pc.eng.state().owed && pc.local.activePortfolioId === 'A2';
});

await T('#V1b 옵션이 없으면(②) 같은 장면에서 쓴다 — 기본값은 전과 같다', async () => {
  const { drive, pc } = setup(['pc']);
  const w0 = drive.stateWrites;
  pc.edit(viewEdit('A2', '3m'));
  const r = await pc.sync(true);
  return r.ok && r.wrote && r.viewOnly === false && drive.stateWrites === w0 + 1 && drive.state().activePortfolioId === 'A2';
});

await T('#V2 데이터를 바꾸면 쓴다 — 쓴 묶음에 이 기기의 보기가 실린다(새 기기의 첫 모습)', async () => {
  const { drive, pc } = setup(['pc'], seeded(), { pc: VL });
  pc.edit(viewEdit('A2', '3m'));
  pc.edit(setQty('A1', 's1', 77));
  const r = await pc.sync(true);
  const d = drive.state();
  return r.ok && r.wrote && !r.viewOnly && qty(d) === 77 && d.activePortfolioId === 'A2' && d.chartPrefs.intChartPeriod === '3m';
});

await T('#V3 다른 기기가 고친 것을 받는 차례에 내 보기만 다르면 — 받아 넣고 다시 쓰지 않는다(옵션이 없으면 다시 쓴다)', async () => {
  const out = [];
  for (const on of [true, false]) {
    const o = on ? { pc: VL, ph: VL } : {};
    const { drive, pc, ph } = setup(['pc', 'ph'], seeded(), o);
    ph.edit(setQty('A1', 's1', 55));
    await ph.sync(true);
    const w = drive.stateWrites;
    pc.edit(viewEdit('A3', '6m'));
    const r = await pc.sync(true);
    const got = r.ok && qty(pc.local) === 55 && pc.local.activePortfolioId === 'A3' && pc.local.chartPrefs.intChartPeriod === '6m' && pc.applies.length === 1 && !pc.eng.state().owed;
    out.push(on ? got && !r.wrote && drive.stateWrites === w && drive.state().activePortfolioId === 'A1' : got && r.wrote && drive.stateWrites === w + 1);
  }
  return out.every(Boolean);
});

await T('#V4 두 기기가 보기만 번갈아 바꿔 가며 저장·받기 — Drive 쓰기 0 · 받아 넣기 0 · 서로의 보기는 그대로', async () => {
  const { drive, pc, ph, devs } = setup(['pc', 'ph'], seeded(), { pc: VL, ph: VL });
  const w = drive.stateWrites, text0 = drive.files.get(STATE);
  for (let i = 0; i < 6; i++) {
    pc.edit(viewEdit(i % 2 ? 'A1' : 'A2', `p${i}`));
    await pc.sync(true);
    ph.edit(viewEdit('A3', `h${i}`));
    await ph.sync(true);
    await settle(devs, 2);
  }
  return drive.stateWrites === w && drive.files.get(STATE) === text0 && pc.local.chartPrefs.intChartPeriod === 'p5' && pc.local.activePortfolioId === 'A1' && ph.local.chartPrefs.intChartPeriod === 'h5' && ph.local.activePortfolioId === 'A3'
    && pc.applies.length === 0 && ph.applies.length === 0 && devs.every((d) => !d.dirty && !d.eng.state().owed);
});

await T('#V5 지금 쓸 것이 없는가(inSync) — 보기만 다르면 참 · 데이터가 다르면 거짓 · 쓰고 나면 다시 참 · 옵션이 없으면 늘 거짓 · Drive를 부르지 않는다', async () => {
  const { drive, pc } = setup(['pc'], seeded(), { pc: VL });
  const t0 = drive.trace.length;
  const a = pc.eng.inSync(pc.local);
  pc.edit(viewEdit('A2', '3m'));
  const b = pc.eng.inSync(pc.local), b2 = pc.eng.inSync(pc.local);
  pc.edit(setQty('A1', 's1', 9));
  const c = pc.eng.inSync(pc.local);
  const quiet = drive.trace.length === t0;
  await pc.sync(true);
  const d = pc.eng.inSync(pc.local);
  const old = setup(['pc']).pc;
  return a === true && b === true && b2 === true && c === false && quiet && d === true && old.eng.inSync(old.local) === false && pc.eng.inSync(null) === false && pc.eng.inSync(undefined) === false;
});

await T('#V5b 밀린 쓰기가 있는 동안은 「쓸 것 없음」이 아니다 — 연결이 돌아오면 그 차례가 마친다', async () => {
  const { ctl, drive, pc } = setup(['pc'], seeded(), { pc: VL });
  pc.edit(setQty('A1', 's1', 31));
  ctl.fault = (dev, type) => (type === 'write' ? 'drop' : null);
  const r1 = await pc.sync(true);
  const owed = pc.eng.state().owed, mid = pc.eng.inSync(pc.local);
  ctl.fault = null;
  const r2 = await pc.sync(false);
  return !r1.ok && owed === true && mid === false && r2.ok && r2.wrote && qty(drive.state()) === 31 && pc.eng.inSync(pc.local) === true;
});

await T('#V6 시세 칸만 다른 채 보기를 바꿔 저장 — 쓰지 않는다(시세는 기기마다 스스로 받는다)', async () => {
  const { drive, pc } = setup(['pc'], seeded(), { pc: VL });
  const w0 = drive.stateWrites;
  pc.touch((s) => { item(s, 'A1', 's1').currentPrice = 9999; item(s, 'A1', 's1').changeRate = -3.3; });
  pc.edit(viewEdit('A2', '3m'));
  const r = await pc.sync(true);
  return r.ok && r.viewOnly && drive.stateWrites === w0 && item(drive.state(), 'A1', 's1').currentPrice === 1100;
});

await T('#V7 도장을 올리지 않고 바뀐 데이터가 있으면 보기 저장 때 함께 쓴다(내용으로 판단 — 저장이 빠지지 않는다)', async () => {
  const { drive, pc } = setup(['pc'], seeded(), { pc: VL });
  pc.touch(addNote('A1', 'n-quiet'));
  pc.edit(viewEdit('A2', '3m'));
  const r = await pc.sync(true);
  return r.ok && r.wrote && !r.viewOnly && hasNote(drive.state(), 'A1', 'n-quiet') && drive.state().activePortfolioId === 'A2';
});

await T('#V8 두 기기가 데이터와 보기를 같이 고침 — 데이터는 양쪽에 모두 · 보기는 각자 것 · 맞춘 뒤 다시 쓰지 않는다', async () => {
  const { drive, pc, ph, devs } = setup(['pc', 'ph'], seeded(), { pc: VL, ph: VL });
  pc.edit(viewEdit('A2', 'pc'));
  pc.edit(setQty('A1', 's1', 800));
  ph.edit(viewEdit('A3', 'ph'));
  ph.edit(addNote('A1', 'n-ph'));
  await ph.sync(true);
  await pc.sync(true);
  await settle(devs, 3);
  const w = drive.stateWrites;
  await settle(devs, 2);
  return drive.stateWrites === w && [pc.local, ph.local, drive.state()].every((x) => qty(x) === 800 && hasNote(x, 'A1', 'n-ph'))
    && pc.local.activePortfolioId === 'A2' && pc.local.chartPrefs.intChartPeriod === 'pc' && ph.local.activePortfolioId === 'A3' && ph.local.chartPrefs.intChartPeriod === 'ph' && allSame(drive, devs);
});

await T('#V9 처음 사본·합치기 전 사본은 진짜로 쓸 때만 — 보기 저장으로는 안전 파일이 생기지 않는다(계보 없는 파일도)', async () => {
  const { drive, pc } = setup(['pc'], mini(), { pc: VL });
  pc.edit(viewEdit('A2', '3m'));
  const r1 = await pc.sync(true);
  const none = drive.safeWrites.length === 0 && drive.stateWrites === 0 && !syncOf(drive.state());
  pc.edit(setQty('A1', 's1', 12));
  const r2 = await pc.sync(true);
  return r1.ok && r1.viewOnly && none && r2.wrote && drive.safeWrites.includes(SAFE_ORIGIN) && !!syncOf(drive.state());
});

// ═══ [3] 무작위 ═══
const K = Math.max(1, Number(process.env.SYNC_ENGINE_ROUNDS) || 1);
console.log(`\n[3] 무작위 — 저장 걸음 섞기 (배수 ${K})`);

function mulberry32(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const OWN = { a: ['A1', 's1'], b: ['A1', 's2'], c: ['A2', 'u1'] };
const OWN_ACC = { a: 'A1', b: 'A2', c: 'A3' };
function uniqueEdit(d, rnd, want, tag) {
  const id = `${d.name}-${tag}`;
  const k = Math.floor(rnd() * 5);
  if (k === 0) { d.edit(addNote('A1', id)); want.rows.push(['A1', 'investmentNotes', id]); }
  else if (k === 1) { d.edit((s) => { acc(s, 'A2').depositHistory.push({ id, date: D(4), amount: 1000 + tag, memo: '' }); }); want.rows.push(['A2', 'depositHistory', id]); }
  else if (k === 2) { d.edit((s) => { acc(s, 'A1').tradeLog.push({ id, d: D(12), k: 'stock|c:069500', code: '069500', name: 'KODEX 200', side: 'buy', qty: 1, price: 1000 + tag, src: 'photo', at: '2026-12-12T01:00:00.000Z' }); }); want.rows.push(['A1', 'tradeLog', id]); }
  else if (k === 3) { const [aid, iid] = OWN[d.name]; const v = 100 + tag; d.edit((s) => { const it = item(s, aid, iid); it.quantity = v; if (aid === 'A2') it.investAmountUsd = v * 25; else it.investAmount = v * 1000; }); want.qty.set(`${aid}/${iid}`, v); }
  else { const aid = OWN_ACC[d.name]; d.edit((s) => { acc(s, aid).memo = id; }); want.memo.set(aid, id); }
}
function clashEdit(d, rnd, tag) {
  const k = Math.floor(rnd() * 3);
  if (k === 0) d.edit(setQty('A1', 's1', 200 + tag));
  else if (k === 1) d.edit((s) => { acc(s, 'A1').memo = `${d.name}-${tag}`; });
  else d.edit((s) => { const rows = acc(s, 'A1').investmentNotes; if (rows.length && rnd() < 0.5) rows.splice(Math.floor(rnd() * rows.length), 1); else rows.push({ id: `${d.name}-${tag}`, date: D(3), content: 'x' }); });
}
const noise = (d, rnd) => d.touch((s) => { item(s, 'A1', 's1').currentPrice = 1000 + Math.floor(rnd() * 500); if (rnd() < 0.3) s.chartPrefs.showKospi = rnd() < 0.5; });
// 보기만 바꾸고 저장을 부르는 조작(계좌 전환·기간) — 「저장할 것」 도장이 오른다
const viewTap = (d, rnd) => d.edit((s) => { s.activePortfolioId = ['A1', 'A2', 'A3'][Math.floor(rnd() * 3)]; s.chartPrefs = { ...s.chartPrefs, intChartPeriod: `${d.name}${Math.floor(rnd() * 9)}` }; });
const missingOf = (state, want) => {
  let n = 0;
  for (const [aid, list, id] of want.rows) if (!acc(state, aid)[list].some((x) => x.id === id)) n++;
  for (const [key, v] of want.qty) { const [aid, iid] = key.split('/'); if (item(state, aid, iid).quantity !== v) n++; }
  for (const [aid, v] of want.memo) if (acc(state, aid).memo !== v) n++;
  return n;
};
async function chaos(seed, mode, faultP, verbose = false, engine = null) {
  const say = (...a) => { if (verbose) console.log('   ', ...a); };
  const rnd = mulberry32(seed);
  const ctl = newCtl();
  const drive = new Drive(rnd() < 0.3 ? mini() : seeded());
  const names = mode === 'old' ? ['a', 'b'] : ['a', 'b', 'c'];
  const devs = names.map((n) => new Dev(n, drive, ctl, engine ? { engine } : {}));
  const old = mode === 'old' ? new OldTab('old', drive, ctl) : null;
  const want = { rows: [], qty: new Map(), memo: new Map() };
  const flights = [];
  let edits = 0;
  ctl.manual = true;
  if (faultP) ctl.fault = (dev, type) => (type !== 'wsafe' && type !== 'rsafe' && type !== 'has' && rnd() < faultP ? (rnd() < 0.5 ? 'drop' : 'lost') : null);
  const steps = 10 + Math.floor(rnd() * 50);
  for (let s = 0; s < steps; s++) {
    ctl.now += 1000;
    const d = devs[Math.floor(rnd() * devs.length)];
    const act = rnd();
    if (act < 0.28) { if (mode === 'clash') clashEdit(d, rnd, s); else uniqueEdit(d, rnd, want, s); edits++; say(s, d.name, '고침'); }
    else if (act < 0.34) { if (engine && engine.viewLocal && rnd() < 0.6) viewTap(d, rnd); else noise(d, rnd); }
    else if (act < 0.55) { say(s, d.name, '차례 시작', d.dirty ? '(저장할 것 있음)' : ''); flights.push(d.sync(rnd() < 0.8 ? undefined : false).then((r) => { say('  →', d.name, '차례 끝', r.stop || 'ok', `읽기 ${r.reads} 넣기 ${r.applied} 쓰기 ${r.wrote ? r.rev : '-'} 되살림 ${r.revived}`, r.error); return r; })); }
    else if (old && act < 0.62) { const k = rnd(); if (k < 0.4) old.reload(); else if (k < 0.7) old.edit(addNote('A3', `old-${s}`)); else old.save(); }
    else if (ctl.pending.length) { const i = Math.floor(rnd() * ctl.pending.length); const [j] = ctl.pending.splice(i, 1); say(s, '놓음', `${j.dev}:${j.type}`); j.run(); await tick(); }
  }
  ctl.fault = null;
  say('── 남은 요청 놓기 ──');
  while (ctl.pending.length) { const i = Math.floor(rnd() * ctl.pending.length); const [j] = ctl.pending.splice(i, 1); say('놓음', `${j.dev}:${j.type}`); j.run(); await tick(); }
  await Promise.all(flights);
  ctl.manual = false;
  say('── 맞추기 ──');
  for (let i = 0; i < 6; i++) for (const d of devs) { const r = await d.sync(); if (r.reads || r.wrote || r.stop) say(d.name, r.stop || 'ok', `읽기 ${r.reads} 넣기 ${r.applied} 쓰기 ${r.wrote ? r.rev : '-'} 되살림 ${r.revived}`, r.error); }
  const final = drive.state();
  if (verbose) { say('계보', lineage(final).slice(0, 12).join(' ← ')); for (const [aid, list, id] of want.rows) if (!acc(final, aid)[list].some((x) => x.id === id)) say('빠짐', aid, list, id); for (const [key, v] of want.qty) { const [aid, iid] = key.split('/'); if (item(final, aid, iid).quantity !== v) say('빠짐 수량', key, v, '≠', item(final, aid, iid).quantity); } for (const [aid, v] of want.memo) if (acc(final, aid).memo !== v) say('빠짐 메모', aid, v, '≠', acc(final, aid).memo); for (const d of devs) say(d.name, 'Drive와', sameData(d.local, final) ? '같음' : '다름', JSON.stringify(d.eng.state())); }
  const w0 = drive.stateWrites;
  await settle(devs, 2);
  return {
    edits,
    lost: mode === 'unique' ? missingOf(final, want) : 0,
    diverged: devs.every((d) => sameData(d.local, drive.state())) ? 0 : 1,
    pingpong: drive.stateWrites === w0 ? 0 : 1,
    stuck: devs.some((d) => d.eng.state().held || d.eng.state().owed || d.dirty) ? 1 : 0,
    badStops: stops(devs).filter((x) => x !== 'error' && x !== 'busy').length,
    checkOk: selfCheck(undefined, final, final, bundle(final)).ok ? 0 : 1,
    revived: devs.reduce((n, d) => n + d.results.reduce((m, r) => m + r.revived, 0), 0),
    deleted: SAFE_FILES.concat([STATE]).filter((n) => drive.safeWrites.includes(n) && !drive.files.has(n)).length,
  };
}
async function sweep(label, mode, rounds, faultP, seed0, engine = null) {
  const sum = { edits: 0, lost: 0, diverged: 0, pingpong: 0, stuck: 0, badStops: 0, checkOk: 0, revived: 0, deleted: 0 };
  const bad = [];
  for (let i = 0; i < rounds; i++) {
    const r = await chaos(seed0 + i, mode, faultP, false, engine);
    for (const k of Object.keys(sum)) sum[k] += r[k];
    if ((r.lost || r.diverged || r.pingpong || r.stuck || r.badStops || r.checkOk) && bad.length < 5) bad.push(seed0 + i);
  }
  if (bad.length) console.log(`    (어긋난 판 씨앗) ${bad.join(', ')}`);
  console.log(`    ${label}: ${rounds}판 · 고침 ${sum.edits}번 · 덮였다 되살림 ${sum.revived}번`);
  return sum;
}

if (process.env.SYNC_ENGINE_SEED) {
  const [mode, seed, p] = process.env.SYNC_ENGINE_SEED.split(':');
  console.log(JSON.stringify(await chaos(Number(seed), mode, Number(p) || 0, true, process.env.SYNC_ENGINE_VIEW ? { viewLocal: true } : null)));
  process.exit(0);
}
{
  const s = await sweep('서로 다른 칸', 'unique', 110 * K, 0, 1000);
  ok(`#P1 기기 3대 · 서로 다른 칸 — 빠진 칸 0 (${110 * K}판)`, s.lost === 0);
  ok('#P1b 모든 기기가 Drive와 같다', s.diverged === 0);
  ok('#P1c 다 맞춘 뒤 다시 쓰지 않는다(되풀이 0)', s.pingpong === 0);
  ok('#P1d 멈추거나 저장이 밀린 기기 없음 · 자체 검사 실패 0', s.stuck === 0 && s.badStops === 0 && s.checkOk === 0);
  ok('#P1e 걸음이 섞여 덮인 저장이 실제로 있었고 되살렸다', s.revived > 0);
}
{
  const s = await sweep('서로 다른 칸 + 연결 끊김·응답 유실', 'unique', 90 * K, 0.08, 50000);
  ok(`#P2 실패가 섞여도 — 빠진 칸 0 · 모두 같음 · 되풀이 0 (${90 * K}판)`, s.lost === 0 && s.diverged === 0 && s.pingpong === 0 && s.stuck === 0 && s.badStops === 0);
}
{
  const s = await sweep('같은 칸', 'clash', 60 * K, 0.04, 90000);
  ok(`#P3 같은 칸을 여럿이 고쳐도 — 모두 같은 값으로 · 되풀이 0 · 멈춤 0 (${60 * K}판)`, s.diverged === 0 && s.pingpong === 0 && s.stuck === 0 && s.badStops === 0 && s.checkOk === 0);
}
{
  const s = await sweep('옛 방식 탭 섞임', 'old', 40 * K, 0.04, 130000);
  ok(`#P4 옛 방식 탭이 섞여도 — 멈춤 0 · 새 기기끼리 같음 · 되풀이 0 (${40 * K}판)`, s.diverged === 0 && s.pingpong === 0 && s.stuck === 0 && s.badStops === 0);
  ok('#P5 어느 판에서도 Drive의 파일이 사라지지 않았다', s.deleted === 0);
}
{
  const s = await sweep('보기는 이 기기 것 — 서로 다른 칸 + 보기 바꾸기 + 연결 끊김', 'unique', 90 * K, 0.06, 170000, { viewLocal: true });
  ok(`#P6 보기는 이 기기 것(③) — 빠진 칸 0 · 모두 같음 · 되풀이 0 · 멈춤 0 (${90 * K}판)`, s.lost === 0 && s.diverged === 0 && s.pingpong === 0 && s.stuck === 0 && s.badStops === 0 && s.checkOk === 0 && s.deleted === 0);
  const c = await sweep('보기는 이 기기 것 — 같은 칸', 'clash', 50 * K, 0.04, 210000, { viewLocal: true });
  ok(`#P6b 보기는 이 기기 것(③) · 같은 칸 — 모두 같은 값으로 · 되풀이 0 · 멈춤 0 (${50 * K}판)`, c.diverged === 0 && c.pingpong === 0 && c.stuck === 0 && c.badStops === 0 && c.checkOk === 0);
}

// ═══ [4] 소스 대조 ═══
console.log('\n[4] 소스 대조');
{
  const src = read('src/syncEngine.ts');
  const code = src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  const imports = [...code.matchAll(/^import[^\n]*from\s+'([^']+)'/gm)].map((m) => m[1]);
  ok('#G1 import는 stateMerge.ts뿐', imports.length === 2 && imports.every((p) => p === './stateMerge.ts'));
  ok('#G2 Drive·브라우저 저장소·시계·난수를 스스로 부르지 않는다(밖에서 넣는다)', !/\bfetch\(|localStorage|sessionStorage|indexedDB|setTimeout|setInterval|Date\.now|new Date|Math\.random|saveDriveFile|saveVersionedBackup|loadDriveFile|crypto\./.test(code));
  ok('#G3 파일을 지우는 동작이 없다', !/deleteDriveFileById|files\.delete|\.trash|trashed|removeFile|deleteFile|unlink/i.test(code) && !/\bdelete\w*\s*:/.test(code));
  const ioType = (src.match(/export type SyncIO = \{([\s\S]*?)\n\};/) || [])[1] || '';
  const ioKeys = [...ioType.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]);
  ok('#G4 Drive에 하는 일은 일곱 가지뿐(확인·읽기·쓰기·VERSION·안전 파일 있나/읽기/쓰기)', ioKeys.join() === 'stat,read,write,writeVersion,hasSafe,readSafe,writeSafe');
  ok('#G5 안전 파일에 쓰는 이름은 정해진 것뿐', [...code.matchAll(/io\.writeSafe\(([^,]+),/g)].map((m) => m[1].trim()).every((a) => ['SAFE_ORIGIN', 'SAFE_LOG', 'safeKeepName(keepSlotAt(at))'].includes(a)) && (code.match(/io\.writeSafe\(/g) || []).length === 3);
  ok('#G6 STATE 쓰기는 두 곳(평소 저장·통째 교체) — 둘 다 계보를 붙인 묶음만', (code.match(/io\.write\(/g) || []).length === 2 && (code.match(/io\.write\(payload\)/g) || []).length === 2 && (code.match(/const payload = stampSync\(/g) || []).length === 2);
  ok('#G7 평소 저장은 쓰기 직전에 처음 사본·합치기 전 사본부터', /await ensureOrigin\(base, res\);\s*\n\s*if \(mergedSinceWrite\) await keep\('pre-merge', base, res\);[\s\S]{0,400}?await io\.write\(payload\)/.test(code));
  ok('#G8 자체 검사를 통과하지 못하면 화면에 넣는 줄까지 가지 않는다', code.indexOf("if (!chk.ok) {") > 0 && code.indexOf("if (!chk.ok) {") < code.indexOf("host.apply(r.merged") && /if \(!chk\.ok\) \{[\s\S]{0,500}?return out;\s*\n\s*\}/.test(code));
  const walk = (dir) => readdirSync(join(ROOT, dir)).flatMap((n) => { const p = `${dir}/${n}`; return statSync(join(ROOT, p)).isDirectory() ? walk(p) : [p]; });
  const users = walk('src').concat(walk('api')).filter((p) => /\.(ts|tsx)$/.test(p) && p !== 'src/syncEngine.ts').filter((p) => /syncEngine/.test(read(p)));
  ok('#G9 이 모듈을 부르는 곳은 연결 모듈(src/syncLink.ts)뿐', users.every((p) => p === 'src/syncLink.ts'));
  const sm = read('src/stateMerge.ts').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  ok('#G10 합치기 모듈은 여전히 import 0', !/^import\s/m.test(sm));
  ok('#G13 보기만 바뀐 저장을 건너뛰는 줄은 옵션(viewLocal)이 켜진 때만 — 잘못된 내용 검사 뒤 · 처음 사본·쓰기보다 앞 · 밀린 쓰기 표시를 닫는다', /const viewLocal = !!opts\.viewLocal;/.test(code)
    && /if \(badLocal\(local\)\) \{ owed = false; return end\(res, 'bad-local'\); \}\n\s*if \(viewLocal && sameAsBase\(local\)\) \{ owed = false; res\.viewOnly = true; return end\(res\); \}\n\s*await ensureOrigin\(base, res\);/.test(code)
    && /want = !!\(r\.needWrite \|\| \(!viewLocal && want && r\.viewDiffers\)\);/.test(code) && (code.match(/viewLocal/g) || []).length === 6);
  ok('#G14 「쓸 것 없음」 판단(inSync)은 도는 차례·밀린 쓰기·멈춤·확인 안 된 내 저장이 없을 때만 참', /const inSync = \(local: any\) => viewLocal && ready && !busy && !owed && !hold && mine\.every\(w => w\.sure\) && sameAsBase\(local\);/.test(code));
  const pkg = JSON.parse(read('package.json'));
  ok('#G11 package.json에 verify:sync-engine 등록', pkg.scripts['verify:sync-engine'] === 'node scripts/verify-sync-engine.mjs');
  ok('#G12 한도 숫자 — 다시 받기 3번 · 쓴 뒤 확인 4초 · 다시 시도 15초 · 받기 20초 · 벨 3번째', SYNC_LIMITS.tries === 3 && SYNC_LIMITS.recheckMs === 4000 && SYNC_LIMITS.retryMs === 15000 && SYNC_LIMITS.pollMs === 20000 && SYNC_LIMITS.bellAt === 3 && SYNC_LIMITS.mineMs === 600000 && SYNC_LIMITS.ancNear < M.SYNC_ANC_MAX);
}

console.log(`\n총 ${pass + fail}건 — 통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
