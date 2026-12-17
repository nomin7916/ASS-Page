#!/usr/bin/env node
// 여러 기기 동시 사용 ②-b 둘째 배포 — 저장·받기 순서를 앱에 잇는 자리(src/syncLink.ts) 검증.   실행: npm run verify:sync-link
//
// 발단(사용자 요청 2026-12-17): PC와 휴대폰을 같이 쓴다. 저장·받기 순서 모듈(syncEngine.ts)을 앱의 저장 묶음·Drive 도우미에 잇는다.
//   사용자 조건: 「데이터 오류·저장 기록 문제가 생기고 되돌릴 수 없으면 중단」 · 「사이트가 안 열리거나 못 쓰게 되면 안 된다」
//   → 새 길에 문제가 생기면 그 탭은 스스로 예전 방식으로 물러선다. 명세 = 저장소 루트 「다기기_동시사용_설계_2026-12.md」 §5·§7.2.
//
// 구성 ①  src/syncLink.ts 를 **직접 import**(import = syncEngine.ts·stateMerge.ts뿐) — 가짜 Drive(파일 id·서명)와 가짜 기기(저장 묶음·타이머·벨).
// 구성 ②  두 기기가 같이 쓰는 장면 · 저장 표시 · 벨 · 스스로 물러서기 · 되풀이 멈춤 · 통째 교체.
// 구성 ③  무작위 — 기기 3대가 고치기·저장·받기를 마구 섞는다: 모든 기기가 Drive와 같고 빠진 칸이 없다.
// 구성 ④  소스 대조 — 이 모듈은 파일을 지우지 않고, 시계·번호·Drive·화면을 스스로 부르지 않는다.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
const ok = (label, cond) => { if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`); } };
const T = async (label, fn) => { let r = false; try { r = await fn(); } catch (e) { console.log(`    (오류) ${String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')}`); } ok(label, r === true); };

let M, E, L, AV;
try {
  M = await import(pathToFileURL(join(ROOT, 'src/stateMerge.ts')).href);
  E = await import(pathToFileURL(join(ROOT, 'src/syncEngine.ts')).href);
  L = await import(pathToFileURL(join(ROOT, 'src/syncLink.ts')).href);
  AV = await import(pathToFileURL(join(ROOT, 'src/syncAdminView.ts')).href);
} catch (e) {
  if (e && e.code === 'ERR_UNKNOWN_FILE_EXTENSION') {
    console.log('  (건너뜀) 이 Node는 .ts 를 직접 읽지 못합니다 — Node 22.18 이상에서 실행하세요');
    process.exit(0);
  }
  throw e;
}
const { sameData, syncOf, resetOf, NON_STATE_KEYS, VIEW_PREF_FIELDS } = M;
const { SAFE_ORIGIN, SAFE_LOG, SAFE_FILES, SYNC_LIMITS } = E;
const { createSyncLink, snapshotOf, sameSlice, remergeSlice, mixer, sigText, LINK_BRAKE, LINK_OFF, LINK_PAUSED, LINK_TEXT } = L;

const { adminViewDrive, adminSafeName, ADMIN_SAFE_PREFIX } = AV;

const STATE = 'portfolio_state.json';
const clone = (v) => JSON.parse(JSON.stringify(v));
const tick = () => new Promise((r) => setImmediate(r));
const acc = (s, id) => s.portfolios.find((p) => p.id === id);
const item = (s, aid, iid) => acc(s, aid).portfolio.find((x) => x.id === iid);
const bundle = (raw) => { const out = { ...raw }; delete out._sync; return out; };
const unkeep = (k) => { const out = { ...k }; delete out._keep; return out; };

// ── 실제 저장 모양을 줄인 가짜 STATE (값은 전부 지어낸 것) ──
function mini() {
  const stock = (id, name, code, extra = {}) => ({ id, type: 'stock', category: '주식', code, name, quantity: 10, purchasePrice: 1000, investAmount: 10000, targetRatio: 10, currentPrice: 1100, changeRate: 1.2, ...extra });
  const account = (id, name, accountType, portfolio, extra = {}) => ({ id, name, accountType, startDate: '2024-01-02', portfolio, principal: 1000000, history: [{ date: '2026-12-10', evalAmount: 1000000, principal: 1000000, isFixed: true }], depositHistory: [], depositHistory2: [], settings: { mode: 'rebalance', amount: 0 }, holdingSnapshots: [], tradeLog: [], investmentNotes: [], memo: '', ...extra });
  return {
    portfolios: [
      account('A1', '연금계좌', 'pension', [stock('s1', 'KODEX 200', '069500'), stock('s2', 'TIGER 미국S&P500', '360750'), { id: 'c1', type: 'deposit', category: '예수금', name: '예수금', depositAmount: 500000 }]),
      account('A2', '해외계좌', 'overseas', [stock('u1', 'SCHD', 'SCHD', { investAmountUsd: 2500, investAmount: 0, purchasePrice: 25, quantity: 100 }), { id: 'uc', type: 'deposit', category: '예수금', name: '예수금', depositAmount: 120.5 }]),
    ],
    activePortfolioId: 'A1',
    customLinks: [{ name: '금융', url: 'https://example.com/a' }],
    chartPrefs: { showKospi: true, showSp500: false, intChartPeriod: '1y', indicatorScales: { gold: 1 } },
    calendarMemos: {},
    portfolioUpdatedAt: 1000, chartPrefsUpdatedAt: 1000,
  };
}

// ── 가짜 Drive — 파일마다 id·내용(글)·서명. 지우는 동작은 시험만 쓴다(앱 쪽 인터페이스에는 없다) ──
class Drive {
  constructor(initial) { this.byName = new Map(); this.n = 0; this.idN = 0; this.log = []; this.versions = []; this.fail = null; if (initial !== undefined) this.put(STATE, initial); }
  put(name, data) {
    const cur = this.byName.get(name);
    const f = cur || { id: `f${++this.idN}`, name };
    f.text = typeof data === 'string' ? data : JSON.stringify(data);
    f.n = ++this.n;
    this.byName.set(name, f);
    return f;
  }
  drop(name) { this.byName.delete(name); }
  byId(id) { for (const f of this.byName.values()) if (f.id === id) return f; return null; }
  sig(f) { return { id: f.id, md5: `m${f.n}`, rev: `r${f.n}` }; }
  get(name) { const f = this.byName.get(name); return f ? JSON.parse(f.text) : null; }
  state() { return this.get(STATE); }
  count(re) { return this.log.filter((x) => re.test(x)).length; }
  api(dev) {
    const step = async (op) => { await tick(); this.log.push(`${dev} ${op}`); const f = this.fail ? this.fail(dev, op) : null; if (f) throw (f instanceof Error ? f : new Error(f)); };
    return {
      stat: async (name, id) => { await step(`stat ${name}`); const f = id ? this.byId(id) : this.byName.get(name); return f ? this.sig(f) : null; },
      text: async (id) => { await step('text'); const f = this.byId(id); if (!f) throw new Error('[Drive] 파일 읽기 실패 404'); return f.text; },
      save: async (name, data, id) => {
        await step(`save ${name}`);
        if (id && !this.byId(id)) throw new Error(`[Drive] 파일 덮어쓰기(${name}) 실패 404: File not found`);
        return this.sig(this.put(name, data));
      },
      saveVersion: async (at) => { await step('version'); this.versions.push(at); },
    };
  }
}

const keepView = (live, merged) => ({
  ...merged,
  activePortfolioId: live.activePortfolioId,
  ...(live.compStocks !== undefined ? { compStocks: live.compStocks } : {}),
  chartPrefs: { ...(merged.chartPrefs || {}), ...Object.fromEntries(VIEW_PREF_FIELDS.filter((k) => live.chartPrefs && k in live.chartPrefs).map((k) => [k, live.chartPrefs[k]])) },
});

// ── 가짜 기기 — 저장 묶음(live = saveStateRef.current 자리)·타이머·벨. 화면에 넣기 = 저장 묶음을 새 객체로 ──
function mkDev(drive, name, o = {}) {
  const d = {
    name, live: null, now: 1_000_000_000, revN: 0, timers: [], bells: [], synced: [], fallbacks: [], gaps: 0, applies: [], results: [], visible: true, idle: 0, prepared: 0,
    applyImpl: null, liveImpl: null,
  };
  d.deps = {
    stateName: STATE,
    drive: o.driveApi || drive.api(name),
    dev: name,
    now: () => d.now,
    rand: () => `${name}-${++d.revN}`,
    getLive: () => (d.liveImpl ? d.liveImpl() : d.live),
    prepare: () => { d.prepared++; if (o.prepare) o.prepare(d); },
    apply: (merged, live, info) => {
      d.applies.push({ kind: info.kind, conflicts: info.conflicts.length, liveWas: live });
      if (d.applyImpl) return d.applyImpl(merged, live, info);
      d.live = { ...keepView(d.live, merged), stockHistoryMap: d.live.stockHistoryMap };
    },
    onSynced: (m) => d.synced.push(m),
    onGap: () => { d.gaps++; },
    onResult: (r, x) => d.results.push({ ...r, save: x.save }),
    notify: (text, type) => d.bells.push({ text, type }),
    onFallback: (why) => d.fallbacks.push(why),
    timer: (fn, ms) => { const t = { fn, ms, on: true }; d.timers.push(t); return t; },
    clearTimer: (t) => { if (t) t.on = false; },
    visible: () => d.visible,
    idleMs: () => d.idle,
    engineOpts: o.engineOpts,
  };
  d.link = createSyncLink(d.deps);
  d.boot = async () => {
    const f = drive.byName.get(STATE);
    if (!f) { d.live = o.fresh ? o.fresh() : mini(); d.link.boot(null, null, ''); return; }
    const sig = sigText(drive.sig(f));
    d.live = { ...bundle(JSON.parse(f.text)), stockHistoryMap: { x: { '2026-12-01': 1 } } };
    d.link.boot(f.text, sig, f.id);
  };
  // 사용자가 고침 — 저장 묶음은 늘 새 객체(앱의 저장 효과와 같다)
  d.edit = (fn, stamp = true) => { const next = clone(d.live); fn(next); if (stamp) next.portfolioUpdatedAt = ++d.now; d.live = next; };
  d.fire = async () => { const live = d.timers.filter((t) => t.on); d.timers = []; for (const t of live) { t.on = false; t.fn(); } await settleAll(); };
  return d;
}
const settleAll = async () => { for (let i = 0; i < 60; i++) await tick(); };
const dataOf = (s) => snapshotOf(s);

console.log('[1] 한 기기 — 저장·저장 표시·사본');
await T('#L1 저장 = Drive에 이 탭의 묶음(STATE에 두는 칸만) + 계보 · 결과 ok·wrote · 저장 표시(쓴 묶음의 도장)', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  a.edit((s) => { item(s, 'A1', 's1').quantity = 77; });
  const r = await a.link.save();
  const on = drive.state();
  return r.ok && r.wrote && item(on, 'A1', 's1').quantity === 77 && !!syncOf(on) && syncOf(on).dev === 'pc' && NON_STATE_KEYS.every((k) => k === '_sync' || !(k in on))
    && a.synced.length === 1 && a.synced[0].pu === a.live.portfolioUpdatedAt && a.synced[0].cu === 1000 && drive.versions.length === 1 && drive.versions[0] === a.live.portfolioUpdatedAt;
});
await T('#L2 처음 쓰기 전에 「처음 사본」 한 번(계보 없는 Drive 내용 그대로) — 다시 만들지 않는다 · 안전 파일 이름만 쓴다', async () => {
  const first = mini();
  const drive = new Drive(first);
  const a = mkDev(drive, 'pc'); await a.boot();
  a.edit((s) => { item(s, 'A1', 's1').quantity = 5; }); await a.link.save();
  const origin1 = drive.byName.get(SAFE_ORIGIN).n;
  a.edit((s) => { item(s, 'A1', 's1').quantity = 6; }); await a.link.save();
  const names = [...drive.byName.keys()].filter((n) => n !== STATE);
  return sameSlice(drive.get(SAFE_ORIGIN), first) && drive.byName.get(SAFE_ORIGIN).n === origin1 && names.every((n) => SAFE_FILES.includes(n)) && !drive.log.some((x) => /delete|trash/i.test(x));
});
await T('#L3 바뀐 것이 없으면 받기는 아무것도 쓰지 않는다(확인 1번) · 저장 표시도 그대로', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  const n0 = drive.log.length;
  const r = await a.link.poll();
  return r.ok && !r.wrote && r.applied === 0 && drive.log.length - n0 === 1 && /stat/.test(drive.log[n0]) && a.synced.length === 0 && a.applies.length === 0;
});
await T('#L4 사본 격리 — 저장 묶음의 안쪽을 그 자리에서 고쳐도 엔진의 기준은 그대로(다음 합치기에서 「내가 고친 것」으로 본다)', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  const b = mkDev(drive, 'phone'); await b.boot();
  const inner = a.live.portfolios[0].portfolio[0];
  inner.quantity = 31;
  a.live = { ...a.live, portfolioUpdatedAt: ++a.now };
  b.edit((s) => { item(s, 'A1', 'c1').depositAmount = 999; }); await b.link.save();
  const r = await a.link.save();
  const on = drive.state();
  return r.ok && item(on, 'A1', 's1').quantity === 31 && item(on, 'A1', 'c1').depositAmount === 999;
});
await T('#L5 STATE가 없던 계정 — 첫 저장이 파일을 만들고 그 뒤로는 그 파일만 본다', async () => {
  const drive = new Drive();
  const a = mkDev(drive, 'pc'); await a.boot();
  a.edit((s) => { item(s, 'A1', 's1').quantity = 3; });
  const r1 = await a.link.save();
  a.edit((s) => { item(s, 'A1', 's1').quantity = 4; });
  const r2 = await a.link.save();
  return r1.ok && r1.wrote && r2.ok && r2.wrote && item(drive.state(), 'A1', 's1').quantity === 4 && drive.byName.get(STATE).id === 'f1';
});
await T('#L6 snapshotOf — STATE에 두지 않는 칸을 빼고, 이 탭과 끊긴 사본', async () => {
  const live = { ...mini(), stockHistoryMap: { a: 1 }, marketIndices: { b: 1 }, marketIndicators: {}, indicatorHistoryMap: {}, _sync: { rev: 'x' }, odd: undefined };
  const s = snapshotOf(live);
  s.portfolios[0].name = '바꿈';
  return !('stockHistoryMap' in s) && !('marketIndices' in s) && !('_sync' in s) && !('odd' in s) && live.portfolios[0].name === '연금계좌' && snapshotOf(null) === null;
});

console.log('[2] 두 기기 — 받기·합치기·넣기');
await T('#L7 PC는 수량, 휴대폰은 예수금 — 둘 다 남는다 · 두 기기와 Drive가 같아진다', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  const b = mkDev(drive, 'phone'); await b.boot();
  a.edit((s) => { item(s, 'A1', 's1').quantity = 50; });
  b.edit((s) => { item(s, 'A1', 'c1').depositAmount = 123456; });
  const ra = await a.link.save();
  const rb = await b.link.save();
  const rp = await a.link.poll();
  const on = drive.state();
  return ra.ok && rb.ok && rb.applied === 1 && rb.wrote && rp.ok && rp.applied === 1 && !rp.wrote
    && item(on, 'A1', 's1').quantity === 50 && item(on, 'A1', 'c1').depositAmount === 123456
    && sameData(a.live, on) && sameData(b.live, on) && b.applies[0].kind === 'merge' && a.applies.length === 1;
});
await T('#L8 넣기에 넘기는 것 = 합친 묶음(끊긴 사본)·합칠 때 본 저장 묶음·종류 — 넣은 뒤 저장 묶음이 그대로면 다시 쓰지 않는다', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  const b = mkDev(drive, 'phone'); await b.boot();
  b.edit((s) => { item(s, 'A1', 's2').quantity = 8; }); await b.link.save();
  const before = a.live;
  let got = null;
  a.applyImpl = (merged, live, info) => { got = { merged, live, info }; a.live = { ...keepView(a.live, merged) }; };
  const r = await a.link.poll();
  const w = drive.count(/^pc save portfolio_state/);
  got.merged.portfolios[0].name = '몰래 바꿈';
  const r2 = await a.link.poll();
  return r.ok && got.live === before && got.info.kind === 'merge' && item(a.live, 'A1', 's2').quantity === 8 && w === 0 && r2.ok && !r2.wrote && acc(drive.state(), 'A1').name === '연금계좌';
});
await T('#L9 보기 설정은 기기마다 — 서로의 보기 설정을 넣지 않고 되풀이해 쓰지도 않는다', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  const b = mkDev(drive, 'phone'); await b.boot();
  a.edit((s) => { s.chartPrefs.showKospi = false; s.chartPrefsUpdatedAt = ++a.now; }, false);
  await a.link.save();
  const rb = await b.link.poll();
  b.edit((s) => { s.chartPrefs.intChartPeriod = '3m'; s.chartPrefsUpdatedAt = ++b.now; }, false);
  await b.link.save();
  const ra = await a.link.poll();
  await a.link.poll(); await b.link.poll();
  return rb.ok && rb.applied === 0 && ra.ok && ra.applied === 0 && a.live.chartPrefs.showKospi === false && a.live.chartPrefs.intChartPeriod === '1y' && b.live.chartPrefs.showKospi === true
    && drive.count(/save portfolio_state/) === 2;
});
await T('#L10 저장을 부탁했지만 쓸 것이 없었다(상대가 같은 내용을 이미 올림) — 저장 표시는 본 묶음의 도장으로', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  const b = mkDev(drive, 'phone'); await b.boot();
  a.edit((s) => { item(s, 'A1', 's1').quantity = 12; }); await a.link.save();
  b.edit((s) => { item(s, 'A1', 's1').quantity = 12; });
  const r = await b.link.save();
  return r.ok && !r.wrote && b.synced.length === 1 && b.synced[0].pu === b.live.portfolioUpdatedAt;
});
await T('#L11 합치기 전에 준비(prepare)를 부른다 — 준비가 던져도 차례는 이어진다', async () => {
  const drive = new Drive(mini());
  let boom = false;
  const a = mkDev(drive, 'pc', { prepare: () => { if (boom) throw new Error('준비 실패'); } }); await a.boot();
  a.edit((s) => { item(s, 'A1', 's1').quantity = 2; });
  await a.link.save();
  const n = a.prepared;
  boom = true;
  a.edit((s) => { item(s, 'A1', 's1').quantity = 3; });
  const r = await a.link.save();
  return n >= 1 && r.ok && item(drive.state(), 'A1', 's1').quantity === 3;
});
await T('#L12 넣은 내용이 저장 묶음과 다르면(넣는 동안 고침 등) 알린다(onGap) — 쓴 차례에는 알리지 않는다', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  const b = mkDev(drive, 'phone'); await b.boot();
  b.edit((s) => { item(s, 'A1', 's2').quantity = 8; }); await b.link.save();
  a.applyImpl = (merged) => { const next = clone(keepView(a.live, merged)); item(next, 'A1', 's1').quantity = 444; a.live = next; };
  const r = await a.link.poll();
  return r.ok && r.applyGap && !r.wrote && a.gaps === 1;
});

console.log('[3] 한 번에 한 차례');
await T('#L13 잇달아 부른 저장·받기는 모아서 — 도는 차례 + 다음 한 차례 · 부른 곳마다 결과를 받는다', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  a.edit((s) => { item(s, 'A1', 's1').quantity = 21; });
  const p1 = a.link.save();
  a.edit((s) => { item(s, 'A1', 's1').quantity = 22; });
  const p2 = a.link.save(); const p3 = a.link.poll(); const p4 = a.link.save();
  const rs = await Promise.all([p1, p2, p3, p4]);
  return rs.every((r) => r.ok) && drive.count(/^pc save portfolio_state/) === 2 && item(drive.state(), 'A1', 's1').quantity === 22 && rs[1] === rs[2] && rs[2] === rs[3];
});
await T('#L14 쓴 뒤 4초에 다시 확인 — 화면이 보일 때만 · 새로 쓰면 앞 타이머는 끈다', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  a.edit((s) => { item(s, 'A1', 's1').quantity = 2; }); await a.link.save();
  const t1 = a.timers[0];
  a.edit((s) => { item(s, 'A1', 's1').quantity = 3; }); await a.link.save();
  const live = a.timers.filter((t) => t.on);
  const n0 = drive.log.length;
  a.visible = false; await a.fire();
  const hidden = drive.log.length - n0;
  a.edit((s) => { item(s, 'A1', 's1').quantity = 4; }); await a.link.save();
  const n1 = drive.log.length;
  a.visible = true; await a.fire();
  return t1.ms === SYNC_LIMITS.recheckMs && t1.on === false && live.length === 1 && hidden === 0 && drive.log.length - n1 === 1;
});

console.log('[4] 실패 — 벨·보류·스스로 물러서기');
await T('#L15 연결 끊김 — 까닭을 붙여 3번째에 한 번만 벨 · 물러서지 않는다 · 다시 이어지면 밀린 쓰기를 받기 차례가 마친다', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  a.edit((s) => { item(s, 'A1', 's1').quantity = 9; });
  drive.fail = (dev, op) => (/save portfolio_state/.test(op) ? new TypeError('Failed to fetch') : null);
  const r1 = await a.link.save(); const r2 = await a.link.save(); const r3 = await a.link.save(); const r4 = await a.link.save();
  const bells = a.bells.slice();
  drive.fail = null;
  const r5 = await a.link.poll();
  return [r1, r2, r3, r4].every((r) => r.stop === 'error' && /\[Drive\] network/.test(r.error)) && bells.length === 1 && bells[0].text === 'Drive 저장에 실패했습니다 — 연결이 끊김' && bells[0].type === 'error'
    && a.fallbacks.length === 0 && a.link.alive() && r5.ok && r5.wrote && item(drive.state(), 'A1', 's1').quantity === 9;
});
await T('#L15b 받기만 실패한 것은 벨 없음 · 저장 실패 벨은 성공하면 처음부터 다시 센다(다음 끊김에도 3번째에 한 번)', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  drive.fail = () => new TypeError('Failed to fetch');
  for (let i = 0; i < 5; i++) await a.link.poll();
  const pollBells = a.bells.length;
  a.edit((s) => { item(s, 'A1', 's1').quantity = 9; });
  for (let i = 0; i < 4; i++) await a.link.save();
  const first = a.bells.length;
  drive.fail = null;
  const okR = await a.link.poll();
  a.edit((s) => { item(s, 'A1', 's1').quantity = 10; });
  drive.fail = () => new TypeError('Failed to fetch');
  for (let i = 0; i < 2; i++) await a.link.save();
  const two = a.bells.length;
  await a.link.poll();
  const three = a.bells.length;
  return pollBells === 0 && first === 1 && okR.ok && okR.wrote && two === 1 && three === 2 && a.bells.every((b) => b.text === 'Drive 저장에 실패했습니다 — 연결이 끊김') && a.link.alive();
});
await T('#L16 로그인 만료(401) — 결과에 401이 실리고 벨은 남기지 않는다(부르는 쪽이 다시 로그인으로)', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  a.edit((s) => { item(s, 'A1', 's1').quantity = 9; });
  drive.fail = () => '[Drive] 파일 확인 실패 401';
  const rs = [await a.link.save(), await a.link.save(), await a.link.save()];
  return rs.every((r) => r.stop === 'error' && /401/.test(r.error)) && a.bells.length === 0 && a.link.alive();
});
await T('#L17 화면에 넣기가 실패 — 그 탭은 예전 방식으로(한 번만 알림) · 그 뒤 부르면 곧바로 off · Drive에 쓰지 않는다', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  const b = mkDev(drive, 'phone'); await b.boot();
  b.edit((s) => { item(s, 'A1', 's2').quantity = 8; }); await b.link.save();
  a.edit((s) => { item(s, 'A1', 's1').quantity = 70; });
  a.applyImpl = () => { throw new Error('넣기 실패'); };
  const w0 = drive.count(/^pc save/);
  const r = await a.link.save();
  const n0 = drive.log.length;
  const r2 = await a.link.save(); const r3 = await a.link.poll(); const r4 = await a.link.restore(mini()); const r5 = await a.link.force();
  return r.stop === LINK_OFF && a.fallbacks.length === 1 && /apply/.test(a.fallbacks[0]) && !a.link.alive() && [r2, r3, r4, r5].every((x) => x.stop === LINK_OFF && !x.ok)
    && drive.log.length === n0 && drive.count(/^pc save/) === w0 && item(drive.state(), 'A1', 's1').quantity === 10;
});
await T('#L18 Drive와 상관없는 오류가 3번 이어지면 예전 방식으로 — 그 전에는 물러서지 않는다', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  a.edit((s) => { item(s, 'A1', 's1').quantity = 9; });
  a.liveImpl = () => { throw new Error('저장 묶음 읽기 실패'); };
  const r1 = await a.link.save(); const r2 = await a.link.save();
  const mid = a.fallbacks.length;
  const r3 = await a.link.save();
  return r1.stop === 'error' && r2.stop === 'error' && mid === 0 && r3.stop === LINK_OFF && a.fallbacks.length === 1 && /error/.test(a.fallbacks[0]);
});
await T('#L19 자체 검사 실패 — 쓰지도 넣지도 않고 벨 한 번 · 그 뒤는 조용히 보류 · 「이 기기 내용으로 저장」이면 Drive 내용을 안전 사본에 두고 통째로', async () => {
  const drive = new Drive(mini());
  let bad = true;
  const a = mkDev(drive, 'pc', { engineOpts: { selfCheck: (...x) => (bad ? { ok: false, errors: ['가짜 실패'] } : M.selfCheck(...x)) } }); await a.boot();
  const b = mkDev(drive, 'phone'); await b.boot();
  b.edit((s) => { item(s, 'A1', 's2').quantity = 8; }); await b.link.save();
  const theirs = drive.state();
  a.edit((s) => { item(s, 'A1', 's1').quantity = 70; });
  const r1 = await a.link.save();
  const r2 = await a.link.poll();
  const heldBells = a.bells.slice(); const held = a.link.held();
  const before = drive.count(/^pc save portfolio_state/);
  const r3 = await a.link.force();
  const on = drive.state();
  const keeps = [...drive.byName.keys()].filter((n) => /^sync_keep_/.test(n)).map((n) => drive.get(n));
  return r1.stop === 'check-failed' && r2.stop === 'held' && heldBells.length === 1 && heldBells[0].text === '다른 기기와 내용을 합치지 못해 저장을 멈췄습니다' && held === 'check-failed' && before === 0 && a.applies.length === 0
    && r3.ok && r3.wrote && r3.reset && item(on, 'A1', 's1').quantity === 70 && item(on, 'A1', 's2').quantity === 10 && !!resetOf(syncOf(on))
    && keeps.some((k) => k._keep.kind === 'before-force' && sameData(unkeep(k), theirs)) && a.link.held() === '' && a.synced.length === 1;
});
await T('#L20 깨진 STATE — 쓰지 않고 벨 · 파일이 사라짐 — 3번째에 「저장 파일을 찾지 못함」', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  drive.put(STATE, '{"portfolios": [');
  a.edit((s) => { item(s, 'A1', 's1').quantity = 9; });
  const r = await a.link.save();
  const brokenKept = drive.byName.get(STATE).text === '{"portfolios": [';
  const drive2 = new Drive(mini());
  const c = mkDev(drive2, 'pc'); await c.boot();
  drive2.drop(STATE);
  c.edit((s) => { item(s, 'A1', 's1').quantity = 9; });
  const rs = [await c.link.save(), await c.link.save(), await c.link.save()];
  return r.stop === 'bad-remote' && brokenKept && a.bells.length === 1 && rs.every((x) => x.stop === 'missing') && c.bells.length === 1 && c.bells[0].text === 'Drive 저장에 실패했습니다 — 저장 파일을 찾지 못함' && !drive2.byName.has(STATE);
});
await T('#L21 파일이 새 id로 바뀜(지웠다 다시 만듦) — 이름으로 다시 찾아 받고 합친다', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  const next = mini(); item(next, 'A1', 's2').quantity = 66; next.portfolioUpdatedAt = 5000;
  drive.drop(STATE); drive.put(STATE, next);
  a.edit((s) => { item(s, 'A1', 's1').quantity = 9; });
  const r = await a.link.save();
  const on = drive.state();
  return r.ok && r.wrote && item(on, 'A1', 's1').quantity === 9 && item(on, 'A1', 's2').quantity === 66 && drive.byName.get(STATE).id === 'f2';
});
await T('#L22 stop() — 그 뒤로는 Drive를 부르지 않고 off · 알림 없음', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  a.edit((s) => { item(s, 'A1', 's1').quantity = 2; }); await a.link.save();
  a.link.stop();
  const n0 = drive.log.length;
  const r = await a.link.save();
  await a.fire();
  return r.stop === LINK_OFF && drive.log.length === n0 && a.fallbacks.length === 0 && !a.link.alive();
});

await T('#L22b 도는 차례 중에 stop() — 다음 걸음에서 멈춘다(그 뒤 Drive에 쓰지 않는다) · 물러섬 알림 없음', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  const b = mkDev(drive, 'phone'); await b.boot();
  b.edit((s) => { item(s, 'A1', 's2').quantity = 22; }); await b.link.save();
  a.edit((s) => { item(s, 'A1', 's1').quantity = 9; });
  a.applyImpl = () => { a.link.stop(); };
  const n0 = drive.log.filter((l) => /^pc save /.test(l)).length;
  const r = await a.link.save();
  await settleAll();
  const n1 = drive.log.filter((l) => /^pc save /.test(l)).length;
  return r.stop === 'off' && n1 === n0 && a.fallbacks.length === 0 && a.bells.length === 0 && !a.link.alive() && item(drive.state(), 'A1', 's1').quantity === 10 && item(drive.state(), 'A1', 's2').quantity === 22;
});

console.log('[5] 통째 교체(복원)');
await T('#L23 복원 = Drive 내용을 안전 사본에 둔 뒤 넘긴 묶음으로 통째 · 다른 기기는 그 내용으로 바뀌고(고치던 것은 벨) 다시 쓰지 않는다', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  const b = mkDev(drive, 'phone'); await b.boot();
  a.edit((s) => { item(s, 'A1', 's1').quantity = 40; }); await a.link.save();
  await b.link.poll();
  const was = drive.state();
  const backup = mini(); item(backup, 'A1', 's1').quantity = 1; backup.portfolioUpdatedAt = 9000; backup.stockHistoryMap = { z: 1 };
  const r = await a.link.restore(backup);
  a.live = { ...backup };
  const keepsOf = () => [...drive.byName.keys()].filter((n) => /^sync_keep_/.test(n)).map((n) => drive.get(n));
  const keptBefore = keepsOf().some((k) => k._keep.kind === 'before-restore' && sameData(unkeep(k), was));
  b.now += SYNC_LIMITS.keepMs;
  b.edit((s) => { item(s, 'A1', 'c1').depositAmount = 5; });
  const mineB = dataOf(b.live);
  const w0 = drive.count(/^phone save portfolio_state/);
  const rb = await b.link.save();
  const on = drive.state();
  return r.ok && r.wrote && r.reset && item(on, 'A1', 's1').quantity === 1 && !('stockHistoryMap' in on) && !!resetOf(syncOf(on)) && drive.versions.includes(9000)
    && keptBefore && rb.ok && rb.reset && rb.dropped && b.applies.some((x) => x.kind === 'reset')
    && item(b.live, 'A1', 's1').quantity === 1 && item(b.live, 'A1', 'c1').depositAmount === 500000 && drive.count(/^phone save portfolio_state/) === w0
    && b.bells.length === 1 && /복원한 내용으로 바꿨습니다/.test(b.bells[0].text) && keepsOf().some((k) => k._keep.kind === 'local-before-reset' && sameData(unkeep(k), mineB));
});

console.log('[6] 되풀이 멈춤');
await T('#L24 조작 없이 쓰기가 되풀이되면(10분에 20번) 받기를 10분 쉰다 — 벨은 한 번 · 저장은 그대로 · 시간이 지나면 다시 받는다', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  a.idle = LINK_BRAKE.idleMs;
  for (let i = 0; i < LINK_BRAKE.max - 1; i++) { a.edit((s) => { item(s, 'A1', 's1').quantity = 100 + i; }); await a.link.save(); a.now += 1000; }
  const early = a.bells.length;
  a.edit((s) => { item(s, 'A1', 's1').quantity = 999; }); await a.link.save();
  const n0 = drive.log.length;
  const rp = await a.link.poll();
  const pausedCalls = drive.log.length - n0;
  a.edit((s) => { item(s, 'A1', 's1').quantity = 1000; });
  const rs = await a.link.save();
  a.now += LINK_BRAKE.pauseMs + 1;
  const n1 = drive.log.length;
  const rp2 = await a.link.poll();
  return early === 0 && a.bells.length === 1 && a.bells[0].text === LINK_TEXT.brake && rp.stop === LINK_PAUSED && pausedCalls === 0 && rs.ok && rs.wrote && rp2.ok && drive.log.length - n1 === 1 && a.link.alive();
});
await T('#L25 사용자가 고치는 동안의 쓰기는 세지 않는다', async () => {
  const drive = new Drive(mini());
  const a = mkDev(drive, 'pc'); await a.boot();
  a.idle = 0;
  for (let i = 0; i < LINK_BRAKE.max + 5; i++) { a.edit((s) => { item(s, 'A1', 's1').quantity = 100 + i; }); await a.link.save(); a.now += 1000; }
  const rp = await a.link.poll();
  return a.bells.length === 0 && rp.ok;
});

console.log('[7] 화면에 넣을 값 — 그 사이 고친 것과 다시 합치기');
await T('#L26 mixer — 합칠 때 본 값 그대로면 합친 값 · 그 사이 달라졌으면 둘 다 살린다(같은 칸은 화면 값)', async () => {
  const box = { fault: null };
  const mix = mixer(box);
  const was = mini().portfolios;
  const val = clone(was); val[0].portfolio[2].depositAmount = 200;
  const prev = clone(was); prev[0].portfolio[0].quantity = 11;
  const same = mix(['portfolios'], was, val)(was);
  const both = mix(['portfolios'], was, val)(prev);
  const prev2 = clone(was); prev2[0].portfolio[2].depositAmount = 300;
  const clash = mix(['portfolios'], was, val)(prev2);
  const forced = mix(['portfolios'], was, val, 'val')(prev);
  const kept = mix(['portfolios'], was, val, 'prev')(prev);
  const keptSame = mix(['portfolios'], was, val, 'prev')(was);
  return kept === prev && keptSame === val && same === val && both[0].portfolio[0].quantity === 11 && both[0].portfolio[2].depositAmount === 200 && clash[0].portfolio[2].depositAmount === 300 && forced === val && box.fault === null;
});
await T('#L27 remergeSlice — 안쪽 칸(chartPrefs 아래)도 같은 규칙 · 합치지 못하면 화면 값을 두고 오류를 남긴다', async () => {
  const r = remergeSlice(['chartPrefs', 'indicatorScales'], { a: 1 }, { a: 1, b: 2 }, { a: 3 });
  const memo = remergeSlice(['calendarMemos'], { '2026-12-01': [{ id: 'm1', text: '가' }] }, { '2026-12-01': [{ id: 'm1', text: '가' }, { id: 'm2', text: '나' }] }, { '2026-12-01': [{ id: 'm1', text: '가' }], '2026-12-02': [{ id: 'm3', text: '다' }] });
  const box = { fault: null };
  const out = mixer(box)([], 1, 2)(3);
  return r.a === 3 && r.b === 2 && memo['2026-12-01'].length === 2 && memo['2026-12-02'].length === 1 && out === 3 && box.fault instanceof Error;
});

console.log('[8] 무작위 — 기기 3대');
const ROUNDS = Math.max(1, Number(process.env.SYNC_LINK_ROUNDS || 1)) * 60;
await T(`#L28 ${ROUNDS}판 — 고치기·저장·받기를 섞어도 모든 기기가 Drive와 같고 빠진 칸이 없다 · 물러선 기기 0`, async () => {
  let seed = 20261217;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  for (let round = 0; round < ROUNDS; round++) {
    const drive = new Drive(mini());
    const devs = ['pc', 'phone', 'tab'].map((n) => mkDev(drive, n));
    for (const d of devs) await d.boot();
    const want = new Map();
    const cells = [['A1', 's1', 'quantity'], ['A1', 's2', 'quantity'], ['A1', 'c1', 'depositAmount'], ['A2', 'u1', 'quantity'], ['A2', 'uc', 'depositAmount']];
    const jobs = [];
    for (let step = 0; step < 14; step++) {
      const d = devs[rnd(3)];
      const k = rnd(4);
      if (k <= 1) {
        const ci = (devs.indexOf(d) + rnd(2) * 3) % cells.length;
        const [aid, iid, f] = cells[ci];
        const v = 1000 + round * 100 + step;
        d.now = Math.max(...devs.map((x) => x.now)) + 1; devs.forEach((x) => { x.now = d.now; });
        d.edit((s) => { item(s, aid, iid)[f] = v; });
        want.set(ci, v);
        jobs.push(d.link.save());
      } else if (k === 2) jobs.push(d.link.poll());
      else await tick();
      if (rnd(3) === 0) await Promise.all(jobs.splice(0));
    }
    await Promise.all(jobs);
    for (let i = 0; i < 4; i++) for (const d of devs) { await d.link.save(); await d.link.poll(); }
    const on = drive.state();
    for (const d of devs) {
      if (!d.link.alive() || d.fallbacks.length) { console.log(`    (판 ${round}) ${d.name} 물러섬 ${d.fallbacks[0]}`); return false; }
      if (!sameData(d.live, on)) { console.log(`    (판 ${round}) ${d.name} ≠ Drive`); return false; }
    }
    for (const [ci, v] of want) {
      const [aid, iid, f] = cells[ci];
      if (item(on, aid, iid)[f] !== v) { console.log(`    (판 ${round}) 칸 ${cells[ci].join('/')} = ${item(on, aid, iid)[f]} (기대 ${v})`); return false; }
    }
    const w0 = drive.count(/save portfolio_state/);
    for (const d of devs) await d.link.poll();
    if (drive.count(/save portfolio_state/) !== w0) { console.log(`    (판 ${round}) 다 맞춘 뒤 다시 씀`); return false; }
  }
  return true;
});

console.log('[8b] 보기는 이 기기 것(③) — 보기만 바뀐 저장');
{
  const VL = { engineOpts: { viewLocal: true } };
  const viewTap = (s) => { s.activePortfolioId = 'A2'; s.chartPrefs = { ...s.chartPrefs, intChartPeriod: '3m', showKospi: false }; };
  await T('#V1 보기만 바꾸고 저장 — Drive에 쓰지 않는다(확인 1번) · 결과 ok·viewOnly · 저장 표시는 닫는다(본 묶음의 도장) · 쓴 뒤 확인 타이머·버전 쓰기 없음', async () => {
    const drive = new Drive(mini());
    const a = mkDev(drive, 'pc', VL); await a.boot();
    const text0 = drive.byName.get(STATE).text, n0 = drive.log.length;
    a.edit(viewTap);
    const r = await a.link.save();
    return r.ok && r.viewOnly === true && !r.wrote && drive.byName.get(STATE).text === text0 && drive.log.length - n0 === 1 && /stat/.test(drive.log[n0])
      && a.synced.length === 1 && a.synced[0].pu === a.live.portfolioUpdatedAt && a.timers.filter((t) => t.on).length === 0 && drive.versions.length === 0 && [...drive.byName.keys()].join() === STATE;
  });
  await T('#V1b 옵션이 없으면(②) 같은 장면에서 쓴다', async () => {
    const drive = new Drive(mini());
    const a = mkDev(drive, 'pc'); await a.boot();
    a.edit(viewTap);
    const r = await a.link.save();
    return r.ok && r.wrote && r.viewOnly === false && drive.state().activePortfolioId === 'A2';
  });
  await T('#V2 「쓸 것 없음」 물음(viewOnly) — Drive·화면을 건드리지 않고 답한다: 보기만 다르면 참 · 데이터가 다르면 거짓 · 옵션이 없으면 늘 거짓 · 멈춘 연결은 거짓', async () => {
    const drive = new Drive(mini());
    const a = mkDev(drive, 'pc', VL); await a.boot();
    const b = mkDev(drive, 'old'); await b.boot();
    const n0 = drive.log.length, p0 = a.prepared;
    const y0 = a.link.viewOnly();
    a.edit(viewTap);
    const y1 = a.link.viewOnly(), y1b = a.link.viewOnly();
    a.edit((s) => { item(s, 'A1', 's1').quantity = 3; });
    const y2 = a.link.viewOnly();
    b.edit(viewTap);
    const y3 = b.link.viewOnly();
    const quiet = drive.log.length === n0 && a.prepared === p0 && a.synced.length === 0 && a.applies.length === 0;
    await a.link.save();
    const y4 = a.link.viewOnly();
    a.link.stop();
    const y5 = a.link.viewOnly();
    return y0 === true && y1 === true && y1b === true && y2 === false && y3 === false && quiet && y4 === true && y5 === false;
  });
  await T('#V3 저장이 도는 중에는 「쓸 것 없음」이라 하지 않는다(그 차례가 판단한다) · 저장 묶음을 못 읽어도 거짓(오류를 올리지 않는다)', async () => {
    const drive = new Drive(mini());
    const a = mkDev(drive, 'pc', VL); await a.boot();
    a.edit(viewTap);
    const p = a.link.save();
    const mid = a.link.viewOnly();
    const r = await p;
    a.liveImpl = () => { throw new Error('boom'); };
    const bad = a.link.viewOnly();
    return mid === false && r.ok && r.viewOnly && bad === false && a.fallbacks.length === 0;
  });
  await T('#V4 두 기기 — 한쪽이 수량을 고쳐 저장, 다른 쪽은 보기만 바꾼 채 저장: 수량은 넘어오고 보기는 그대로 · 다시 쓰지 않는다', async () => {
    const drive = new Drive(mini());
    const pc = mkDev(drive, 'pc', VL), ph = mkDev(drive, 'ph', VL); await pc.boot(); await ph.boot();
    ph.edit((s) => { item(s, 'A1', 's1').quantity = 800; }); await ph.link.save();
    const saves = drive.count(/save portfolio_state/);
    pc.edit(viewTap);
    const r = await pc.link.save();
    return r.ok && !r.wrote && item(pc.live, 'A1', 's1').quantity === 800 && pc.live.activePortfolioId === 'A2' && pc.live.chartPrefs.intChartPeriod === '3m'
      && drive.count(/save portfolio_state/) === saves && drive.state().activePortfolioId === 'A1' && pc.link.viewOnly() === true && pc.synced.length === 1;
  });
  await T('#V5 보기를 스무 번 바꿔 저장해도 되풀이 멈춤(받기 쉼)에 걸리지 않는다 — 쓴 적이 없다', async () => {
    const drive = new Drive(mini());
    const a = mkDev(drive, 'pc', VL); await a.boot();
    a.idle = LINK_BRAKE.idleMs + 1;
    for (let i = 0; i < LINK_BRAKE.max + 5; i++) { a.edit((s) => { s.chartPrefs = { ...s.chartPrefs, intChartPeriod: `p${i}` }; }); await a.link.save(); }
    return drive.count(/save /) === 0 && a.bells.length === 0 && a.link.state().pausedUntil === 0;
  });
}

// ═══ [8c] 관리자 접속 탭 — 사용자 폴더에 새 파일 0 · 안전 파일은 관리자 폴더 ═══
console.log('\n[8c] 관리자 접속 탭 — 사용자 폴더에는 있는 파일만 고쳐 쓴다 · 안전 파일은 관리자 폴더에');
{
  const WHO = 'User.One@Example.org';
  const U = 'folder-user', ADM = 'folder-admin';
  // 폴더가 있는 가짜 Drive — 파일마다 어느 폴더에 누가 만들었는지 적는다(id는 Drive 전체에서 하나)
  class FDrive {
    constructor() { this.files = []; this.n = 0; this.log = []; this.fail = null; this.versions = []; }
    find(folder, name) { return this.files.find((f) => f.folder === folder && f.name === name) || null; }
    byId(id) { return this.files.find((f) => f.id === id) || null; }
    put(folder, name, data, by) {
      let f = this.find(folder, name);
      if (!f) { f = { id: `g${this.files.length + 1}`, folder, name, by }; this.files.push(f); }
      f.text = typeof data === 'string' ? data : JSON.stringify(data);
      f.n = ++this.n;
      return f;
    }
    sig(f) { return { id: f.id, md5: `m${f.n}`, rev: `r${f.n}` }; }
    names(folder) { return this.files.filter((f) => f.folder === folder).map((f) => f.name).sort(); }
    state() { const f = this.find(U, STATE); return f ? JSON.parse(f.text) : null; }
    at(dev) {
      return (folder) => ({
        stat: async (name, id) => { await tick(); this.log.push(`${dev} stat ${folder}/${name}`); const f = id ? this.byId(id) : this.find(folder, name); return f ? this.sig(f) : null; },
        text: async (id) => { await tick(); const f = this.byId(id); if (!f) throw new Error('[Drive] 파일 읽기 실패 404'); this.log.push(`${dev} text ${f.folder}/${f.name}`); return f.text; },
        save: async (name, data, id) => {
          await tick();
          this.log.push(`${dev} save ${folder}/${name}`);
          const e = this.fail ? this.fail(dev, folder, name) : null;
          if (e) throw new Error(e);
          if (id) { const f = this.byId(id); if (!f) throw new Error(`[Drive] 파일 덮어쓰기(${name}) 실패 404: File not found`); f.text = JSON.stringify(data); f.n = ++this.n; return this.sig(f); }
          return this.sig(this.put(folder, name, data, dev));
        },
      });
    }
  }
  const userApi = (fd, dev) => ({ ...fd.at(dev)(U), saveVersion: async (ts) => { fd.versions.push([dev, ts]); } });
  const adminApi = (fd, o = {}) => adminViewDrive({
    stateName: STATE, email: WHO, userFolder: U, at: fd.at('admin'),
    sideFolder: o.sideFolder || (async () => ADM),
    patchVersion: async (ts) => { fd.versions.push(['admin', ts]); },
  });
  const bootOn = async (fd, d) => {
    const f = fd.find(U, STATE);
    if (!f) { d.live = mini(); d.link.boot(null, null, ''); return; }
    d.live = { ...bundle(JSON.parse(f.text)), stockHistoryMap: { x: { '2026-12-01': 1 } } };
    d.link.boot(f.text, sigText(fd.sig(f)), f.id);
  };
  const seed = () => { const fd = new FDrive(); fd.put(U, STATE, mini(), 'user'); fd.put(U, 'portfolio_version.json', { portfolioUpdatedAt: 1000 }, 'user'); return fd; };
  const sideOf = (name) => adminSafeName(WHO, name);

  ok('#AV1 안전 파일 이름 — 「sync_admin_<누구>_<이름>」 · 소문자 · 이름에 못 쓰는 글자는 _ · 누구·이름이 비면 빈 글', sideOf(SAFE_ORIGIN) === 'sync_admin_user.one@example.org_sync_origin_state.json' && ADMIN_SAFE_PREFIX === 'sync_admin_'
    && adminSafeName(" A b'c/d@x.y ", 'k.json') === 'sync_admin_a_b_c_d@x.y_k.json' && adminSafeName('', SAFE_LOG) === '' && adminSafeName(WHO, '') === '' && SAFE_FILES.every((n) => sideOf(n).startsWith(ADMIN_SAFE_PREFIX) && sideOf(n).endsWith(n) && !SAFE_FILES.includes(sideOf(n))));

  await T('#AV2 관리자 접속 탭의 저장 — STATE는 사용자 폴더의 그 파일을 고쳐 쓴다 · 사용자 폴더의 파일 목록은 그대로 · 「처음 사본」은 관리자 폴더에', async () => {
    const fd = seed();
    const before = fd.names(U).join(), sid = fd.find(U, STATE).id;
    const a = mkDev(null, 'admin', { driveApi: adminApi(fd) }); await bootOn(fd, a);
    a.edit((s) => { item(s, 'A1', 's1').quantity = 31; });
    const r = await a.link.save();
    const on = fd.state();
    return r.ok && r.wrote && item(on, 'A1', 's1').quantity === 31 && syncOf(on).dev === 'admin' && fd.find(U, STATE).id === sid
      && fd.names(U).join() === before && fd.files.filter((f) => f.by === 'admin').every((f) => f.folder === ADM && f.name.startsWith(ADMIN_SAFE_PREFIX))
      && !!fd.find(ADM, sideOf(SAFE_ORIGIN)) && sameData(JSON.parse(fd.find(ADM, sideOf(SAFE_ORIGIN)).text), mini())
      && fd.versions.length === 1 && fd.versions[0][0] === 'admin' && !fd.log.some((x) => /^admin save folder-user\/(?!portfolio_state\.json$)/.test(x));
  });

  await T('#AV3 사용자 휴대폰과 관리자 접속 탭이 같이 고친다 — 둘 다 남는다 · 서로 받는다 · 관리자의 「합치기 전 사본」은 관리자 폴더에 · 사용자 폴더의 안전 파일은 사용자 기기가 만든 것뿐', async () => {
    const fd = seed();
    const ph = mkDev(null, 'phone', { driveApi: userApi(fd, 'phone') }); await bootOn(fd, ph);
    const ad = mkDev(null, 'admin', { driveApi: adminApi(fd) }); await bootOn(fd, ad);
    ph.edit((s) => { item(s, 'A1', 's1').quantity = 50; });
    ad.edit((s) => { item(s, 'A1', 'c1').depositAmount = 123456; });
    const r1 = await ph.link.save();
    const r2 = await ad.link.save();
    const r3 = await ph.link.poll();
    ph.edit((s) => { item(s, 'A1', 's2').quantity = 7; });
    const r4 = await ph.link.save();
    const r5 = await ad.link.poll();
    const on = fd.state();
    const inU = fd.files.filter((f) => f.folder === U);
    return r1.ok && r2.ok && r2.applied === 1 && r2.wrote && r3.ok && r3.applied === 1 && r4.ok && r5.ok && r5.applied === 1 && !r5.wrote
      && item(on, 'A1', 's1').quantity === 50 && item(on, 'A1', 'c1').depositAmount === 123456 && item(on, 'A1', 's2').quantity === 7
      && sameData(ph.live, on) && sameData(ad.live, on)
      && inU.every((f) => f.by === 'user' || f.by === 'phone') && inU.some((f) => f.name === SAFE_ORIGIN && f.by === 'phone')
      && fd.files.some((f) => f.folder === ADM && /^sync_admin_user\.one@example\.org_sync_keep_\d\.json$/.test(f.name) && f.by === 'admin')
      && !fd.log.some((x) => /^admin (save|stat|text) folder-user\/sync_/.test(x)) && !fd.log.some((x) => /^phone \w+ folder-admin\//.test(x));
  });

  await T('#AV4 사용자 폴더에 사용자 기기의 안전 파일이 있어도 관리자 접속 탭은 읽지도 고쳐 쓰지도 않는다', async () => {
    const fd = seed();
    const own = SAFE_FILES.map((n) => fd.put(U, n, n === SAFE_LOG ? { v: 1, lines: [{ at: 1, dev: 'phone', what: 'x' }] } : { mark: n }, 'phone'));
    const ph = mkDev(null, 'phone', { driveApi: userApi(fd, 'phone') }); await bootOn(fd, ph);
    const ad = mkDev(null, 'admin', { driveApi: adminApi(fd) }); await bootOn(fd, ad);
    ph.edit((s) => { item(s, 'A1', 's1').quantity = 5; });
    await ph.link.save();
    const mid = own.map((f) => `${f.id}:${f.n}:${f.text}`).join('|');
    ad.edit((s) => { item(s, 'A2', 'u1').quantity = 90; });
    const r = await ad.link.save();
    return r.ok && r.wrote && r.applied === 1 && own.map((f) => `${f.id}:${f.n}:${f.text}`).join('|') === mid && !fd.log.some((x) => /^admin \w+ folder-user\/sync_/.test(x))
      && item(fd.state(), 'A1', 's1').quantity === 5 && item(fd.state(), 'A2', 'u1').quantity === 90
      && fd.files.filter((f) => f.by === 'admin').length > 0 && fd.files.filter((f) => f.by === 'admin').every((f) => f.folder === ADM);
  });

  await T('#AV5 관리자 폴더에 닿지 못하면 — 안전 사본이 먼저라 STATE를 쓰지 않는다(사용자 폴더 그대로) · 닿으면 다음 차례가 마친다', async () => {
    const fd = seed();
    const before = fd.find(U, STATE).text, list = fd.names(U).join();
    let up = false, asked = 0;
    const a = mkDev(null, 'admin', { driveApi: adminApi(fd, { sideFolder: async () => { asked++; if (!up) throw new Error('[Drive] 관리자 폴더 검색 실패 503'); return ADM; } }) }); await bootOn(fd, a);
    a.edit((s) => { item(s, 'A1', 's1').quantity = 44; });
    const r1 = await a.link.save();
    const held = fd.find(U, STATE).text === before && fd.names(U).join() === list && fd.names(ADM).length === 0;
    up = true;
    const r2 = await a.link.save();
    const n = asked;
    a.edit((s) => { item(s, 'A1', 's2').quantity = 3; });
    const r3 = await a.link.save();
    return !r1.ok && !r1.wrote && held && r2.ok && r2.wrote && item(fd.state(), 'A1', 's1').quantity === 44 && r3.ok && asked === n && fd.names(U).join() === list;
  });

  await T('#AV6 관리자 폴더가 사용자 폴더와 같거나 비어 있으면 안전 파일을 쓰지 않는다(STATE도 쓰지 않는다)', async () => {
    const out = [];
    for (const bad of [U, '']) {
      const fd = seed();
      const before = fd.find(U, STATE).text, list = fd.names(U).join();
      const a = mkDev(null, 'admin', { driveApi: adminApi(fd, { sideFolder: async () => bad }) }); await bootOn(fd, a);
      a.edit((s) => { item(s, 'A1', 's1').quantity = 9; });
      const r = await a.link.save();
      out.push(!r.ok && fd.find(U, STATE).text === before && fd.names(U).join() === list);
    }
    return out.every(Boolean);
  });

  await T('#AV7 사용자 폴더에 STATE가 없으면 만들지 않는다(실패로 끝난다 · 어느 폴더에도 STATE를 만들지 않는다)', async () => {
    const fd = new FDrive();
    const a = mkDev(null, 'admin', { driveApi: adminApi(fd) }); await bootOn(fd, a);
    a.edit((s) => { item(s, 'A1', 's1').quantity = 2; });
    const r = await a.link.save();
    const api = adminApi(fd);
    let threw = '';
    try { await api.save(STATE, { a: 1 }, ''); } catch (e) { threw = String(e.message || e); }
    return !r.ok && !r.wrote && fd.names(U).length === 0 && !fd.files.some((f) => f.name === STATE) && /\[Drive\] 관리자 접속 — 사용자 폴더에 새 파일을 만들지 않음/.test(threw);
  });

  await T('#AV8 버전 파일 — 있는 것만 고쳐 쓰는 함수로만(연결의 쓰기 함수로 만들지 않는다) · 통째 교체(복원)의 「복원 전 사본」도 관리자 폴더에', async () => {
    const fd = seed();
    const list = fd.names(U).join();
    const a = mkDev(null, 'admin', { driveApi: adminApi(fd) }); await bootOn(fd, a);
    const payload = clone(mini()); item(payload, 'A1', 's1').quantity = 1; payload.portfolioUpdatedAt = 5000;
    const r = await a.link.restore(payload);
    return r.ok && r.wrote && item(fd.state(), 'A1', 's1').quantity === 1 && fd.names(U).join() === list && fd.versions.every((v) => v[0] === 'admin')
      && !fd.log.some((x) => /^admin save folder-user\/portfolio_version\.json/.test(x)) && fd.files.filter((f) => f.by === 'admin').every((f) => f.folder === ADM && f.name.startsWith(ADMIN_SAFE_PREFIX))
      && fd.files.some((f) => f.folder === ADM && /_sync_keep_\d\.json$/.test(f.name) && JSON.parse(f.text)._keep.kind === 'before-restore');
  });

  await T('#AV9 관리자 접속 탭이 화면만 바꾼 것(보는 계좌·기간)은 사용자 STATE에 쓰지 않는다(③과 같은 규칙)', async () => {
    const fd = seed();
    const before = fd.find(U, STATE).n;
    const a = mkDev(null, 'admin', { driveApi: adminApi(fd), engineOpts: { viewLocal: true } }); await bootOn(fd, a);
    a.edit((s) => { s.activePortfolioId = 'A2'; s.chartPrefs.intChartPeriod = '3m'; });
    const r = await a.link.save();
    return r.ok && !r.wrote && fd.find(U, STATE).n === before && fd.names(ADM).length === 0 && a.link.viewOnly() === true;
  });
}

console.log('[9] 소스 대조');
const src = read('src/syncLink.ts');
const code = src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
ok('#G1 import = syncEngine.ts·stateMerge.ts뿐', [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]).every((p) => p === './syncEngine.ts' || p === './stateMerge.ts'));
ok('#G2 Drive·시계·번호·타이머·저장소·화면을 스스로 부르지 않는다', !/\bfetch\(|localStorage|sessionStorage|indexedDB|Date\.now\(|new Date\(|Math\.random\(|setTimeout\(|setInterval\(|\bdocument\b|\bwindow\b|from 'react/.test(code));
ok('#G3 파일을 지우는 동작이 없다', !/\bdelete\b|trash|remove\(/i.test(code));
ok('#G4 안전 파일은 정해진 이름만 쓴다(그 밖의 이름은 던진다)', /if \(!SAFE_FILES\.includes\(name\)\) throw/.test(code));
ok('#G5 쓰기는 STATE·안전 파일·버전 파일뿐 — drive.save를 부르는 곳 2군데', (code.match(/deps\.drive\.save\(/g) || []).length === 2 && (code.match(/deps\.drive\.saveVersion\(/g) || []).length === 1);
ok('#G6 벨 글 — 물러섬·되풀이 멈춤', LINK_TEXT.fallback === '새 저장 방식에 문제가 생겨 이 탭은 예전 방식으로 저장합니다' && LINK_TEXT.brake === '다른 기기와 주고받기가 되풀이되어 받기를 잠시 멈췄습니다');
const walk = (dir) => readdirSync(join(ROOT, dir)).flatMap((n) => { const p = `${dir}/${n}`; return statSync(join(ROOT, p)).isDirectory() ? walk(p) : [p]; });
const users = walk('src').filter((p) => /\.(ts|tsx)$/.test(p) && p !== 'src/syncLink.ts' && /from '[^']*syncLink(\.ts)?'/.test(read(p)));
ok('#G7 이 모듈을 부르는 곳은 저장·받기 훅(useDriveSync)뿐이거나 아직 없다', users.every((p) => p === 'src/hooks/useDriveSync.ts'));
ok('#G9 「쓸 것 없음」 물음은 화면을 건드리지 않는다(prepare 없음) · 도는 차례·밀린 저장 요청이 있으면 거짓', /viewOnly: \(\) => \{\n\s*if \(dead \|\| running \|\| wantSave\) return false;\n\s*try \{\n\s*const live = deps\.getLive\(\);\n\s*if \(live !== snapLive\) \{ snapLive = live; snap = snapshotOf\(live\); \}\n\s*return engine\.inSync\(snap\);\n\s*\} catch \(e\) \{[^\n]*return false; \}\n\s*\},/.test(code) && (code.match(/deps\.prepare\(\)/g) || []).length === 1);
{
  const av = read('src/syncAdminView.ts');
  const avc = av.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  ok('#G10 관리자 접속 길 모듈 — import 0 · Drive·시계·저장소·화면을 스스로 부르지 않는다 · 지우는 동작 없음', !/^\s*import\s/m.test(avc) && !/\bfetch\(|googleapis|localStorage|sessionStorage|indexedDB|Date\.now\(|new Date\(|Math\.random\(|setTimeout\(|setInterval\(|\bdocument\b|\bwindow\b/.test(avc) && !/\bdelete\b|trash|remove\(|DELETE/i.test(avc));
  ok('#G11 관리자 접속 길 모듈 — 사용자 폴더 쓰기는 STATE 한 곳(파일 id가 있을 때만) · 그 밖의 이름은 모두 관리자 폴더로', (avc.match(/user\.save\(/g) || []).length === 1 && /if \(!fid\) throw new Error\('\[Drive\] 관리자 접속 — 사용자 폴더에 새 파일을 만들지 않음'\);\n\s*return user\.save\(name, data, fid\);/.test(avc) && /if \(name !== o\.stateName\) return \(await side\(\)\)\.save\(sideName\(name\), data, id\);/.test(avc) && /if \(!id \|\| id === o\.userFolder\) throw new Error\(/.test(avc));
  const usersAv = walk('src').filter((p) => /\.(ts|tsx)$/.test(p) && p !== 'src/syncAdminView.ts' && /from '[^']*syncAdminView(\.ts)?'/.test(read(p)));
  ok('#G12 관리자 접속 길 모듈을 부르는 곳은 저장·받기 훅(useDriveSync)뿐', usersAv.join() === 'src/hooks/useDriveSync.ts');
}
ok('#G8 package.json에 verify:sync-link 등록', JSON.parse(read('package.json')).scripts['verify:sync-link'] === 'node scripts/verify-sync-link.mjs');

// ═══ [10] 앱 연결 대조 — App·useDriveSync ═══
console.log('\n[10] 앱 연결 대조');
{
  const stripC = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const app = stripC(read('src/App.tsx')), uds = stripC(read('src/hooks/useDriveSync.ts'));
  const lit = (/\n    const state = \{ portfolios: currentPortfolios, ([^\n]*) \};\n    saveStateRef\.current = state;/.exec(app) || [])[1] || '';
  const cpLit = (/chartPrefs: \{ ([^}]*) \}/.exec(lit) || [])[1] || '';
  const namesOf = (t) => t.split(',').map((x) => x.trim().split(':')[0].trim()).filter(Boolean);
  const topKeys = ['portfolios', ...namesOf(lit.replace(/chartPrefs: \{[^}]*\}/, 'chartPrefs'))];
  const cpKeys = namesOf(cpLit);
  const rule = M.STATE_RULE.fields;
  const isView = (r) => !!r && r.view === true;
  const dataTop = topKeys.filter((k) => !M.NON_STATE_KEYS.includes(k) && k !== 'chartPrefs' && !isView(rule[k]) && !(rule[k] && rule[k].k === 'max'));
  const dataCp = cpKeys.filter((k) => !M.VIEW_PREF_FIELDS.includes(k));
  const i0 = app.indexOf('const applySyncState = (next, live, { kind, mix, eq }) => {');
  const body = i0 < 0 ? '' : app.slice(i0, app.indexOf('\n  };\n', i0));
  const hasTop = (k) => body.includes(`put(['${k}'],`) || body.includes(`mix(['${k}'],`);
  const hasCp = (k) => body.includes(`put(['chartPrefs', '${k}'],`) || body.includes(`next?.chartPrefs?.${k}`);
  ok('#W1 저장 묶음을 읽었다(최상위 20칸 이상 · chartPrefs 25칸 이상) — 필드 표에 없는 칸이 없다', topKeys.length >= 20 && cpKeys.length >= 25 && topKeys.every((k) => M.NON_STATE_KEYS.includes(k) || k in rule) && cpKeys.every((k) => M.TABLE_FIELDS.chartPrefs.includes(k)));
  ok(`#W2 저장 묶음의 데이터 칸(최상위 ${dataTop.length} · chartPrefs ${dataCp.length})이 「받은 내용 넣기」에 모두 있다 — 빠진 칸: ${[...dataTop.filter((k) => !hasTop(k)), ...dataCp.filter((k) => !hasCp(k))].join(',') || '없음'}`, dataTop.length >= 14 && dataCp.length >= 8 && dataTop.every(hasTop) && dataCp.every(hasCp));
  ok('#W3 보기 칸·시장 자료는 넣지 않는다(기기마다 따로) — 활성 계좌는 보던 계좌가 사라졌을 때만', M.VIEW_PREF_FIELDS.every((k) => !body.includes(`'${k}'`)) && M.NON_STATE_KEYS.every((k) => !body.includes(k)) && !/\['compStocks'\]|\['activePortfolioId'\]/.test(body)
    && (body.match(/setActivePortfolioId\(/g) || []).length === 2 && /if \(curId && \(!curP \|\| curP\.deletedAt\)\) \{/.test(body));
  ok('#W4 계좌 다듬기는 부팅 읽기와 같은 함수 · 넣은 칸이 있으면 저장 효과를 한 번 돌린다', /const val = normalizeLoadedPortfolios\(next\.portfolios\);/.test(body) && /const normalizedPortfolios = normalizeLoadedPortfolios\(stateData\.portfolios\);/.test(app) && /if \(n > 0\) setSyncTick\(t => t \+ 1\);\n\s*return n;/.test(body) && /chartPeriodChanged \? 50 : 800\);\n\s*\}\n\s*\}, \[portfolios, syncTick, activePortfolioId, [^\n]*ledgerSnapshots\]\);/.test(app));
  ok('#W5 계좌가 빈 묶음은 넣지 않는다 · 리밸런싱 쌍은 그 사이 달라졌으면 화면 값', /if \(Array\.isArray\(next\?\.portfolios\) && next\.portfolios\.length > 0 && !eq\(live\?\.portfolios, next\.portfolios\)\) \{/.test(body) && /put\(\['chartPrefs', 'rebalExtraQtyMap'\], setRebalExtraQtyMap, normalizeRebalExtraQtyMap, 'prev'\);/.test(body) && /put\(\['chartPrefs', 'rebalMaxAddLinkMap'\], setRebalMaxAddLinkMap, normalizeRebalLinkMap, 'prev'\);/.test(body));
  ok('#W6 받은 내용을 넣는 동안에는 「바뀜」 도장을 올리지 않는다(받은 것을 곧바로 다시 쓰지 않게)', /if \(!wasInitial && !syncApplyingRef\.current\) \{\n\s*portfolioUpdatedAtRef\.current = Date\.now\(\);\n\s*\}/.test(app));
  ok('#W7 넣기 차례 — 글 치는 중이면 기다림 → 밀린 효과 먼저 흘림 → 깃발 → 한 번에 넣기 → 깃발 내림 → 저장 묶음에 실렸는지 확인', /if \(info\.kind !== 'reset'\) await syncTypingPause\(\);\n\s*flushSync\(\(\) => setSyncBeat\(n => n \+ 1\)\);\n\s*const before = saveStateRef\.current;\n[^\n]*\n[^\n]*\n\s*syncApplyingRef\.current = true;\n\s*try \{\n\s*flushSync\(\(\) => \{ n = h\.apply\(next, live, \{ kind: info\.kind, mix: mixer\(box\), eq: sameSlice \}\) \|\| 0; \}\);\n\s*\} finally \{\n\s*syncApplyingRef\.current = false;\n\s*\}\n\s*if \(box\.fault\) throw box\.fault;/.test(uds)
    && /if \(n > 0 && saveStateRef\.current === before\) throw new Error\(/.test(uds));
  ok('#W8 App이 넣을 곳·올릴 곳을 등록하고 훅에 넘긴다 · 깃발과 닫기 저장을 받는다', /syncHostRef\.current = \{\n\s*prepare: \(\) => \{\n\s*try \{ flowExitCommitRef\.current\?\.\(\); \} catch \{\}\n\s*try \{ backtestExitCommitRef\.current\?\.\(\); \} catch \{\}\n\s*try \{ ledgerExitCommitRef\.current\?\.\(\); \} catch \{\}\n\s*\},\n\s*apply: applySyncState,\n\s*\};/.test(app) && /\n\s*syncHostRef,\n/.test(app) && /syncApplyingRef, syncCloseSave,/.test(app));
  ok('#W9 앱 닫기 — 새 길이 아니면(null) 종전 STATE 쓰기 · 새 길이 실패면 백업을 남기지 않는다', /const viaSync = await syncCloseSave\(state\);\n\s*if \(viaSync === null\) await saveDriveFile\(token, folderId, DRIVE_FILES\.STATE, stateCore\);\n\s*else if \(!viaSync\.ok\) return;/.test(app) && /await saveVersionedBackup\(token, folderId, viaSync === null \? stateCore : syncedCore, 'auto'\);/.test(app));
  ok('#W10 복원 두 곳 — 복원 파일의 계보·사본 표시는 싣지 않는다', (uds.match(/indicatorHistoryMap, _sync, _keep, \.\.\.stateCore \} = stateData;/g) || []).length === 2);
  ok('#W11 새 길은 관리자 접속 대상이 바뀌거나 다른 폴더가 되면 조용히 멈춘다(물러섬 표시·벨 없음) · 부팅 때의 묶음으로는 쓰지 않는다', /const adminAs = adminViewingAsRef\.current \|\| '';/.test(uds) && /if \(\(adminViewingAsRef\.current \|\| ''\) !== adminAs \|\| driveFolderIdRef\.current !== folderId\) \{ link\.stop\(\); throw new Error\('\[Drive\] stopped'\); \}/.test(uds) && /const syncLiveReady = \(\) => !!saveStateRef\.current && saveStateRef\.current !== syncBootLiveRef\.current;/.test(uds) && (uds.match(/if \(!syncLiveReady\(\)\) return/g) || []).length === 2 && /if \(viaLink\) syncBootLiveRef\.current = saveStateRef\.current;\n\s*applyStateData\(stateToApply, null, marketData, opts\);/.test(uds));
  ok('#W12 물러서기 = 그 탭만 옛 방식 + 벨 한 줄 · 받기 타이머는 화면이 보일 때만', /onFallback: \(why\) => \{\n\s*syncOffRef\.current = true;\n[^\n]*\n\s*syncNotifyRef\.current\(LINK_TEXT\.fallback, 'warning'\);\n\s*\},/.test(uds) && /const id = setInterval\(\(\) => \{ if \(!document\.hidden && !isInitialLoad\.current\) syncPoll\(\); \}, LINK_POLL_MS\);/.test(uds) && L.LINK_POLL_MS === 20000);
}

console.log(`\n총 ${pass + fail}건 — 통과 ${pass} / 실패 ${fail}`);
process.exit(fail ? 1 : 0);
