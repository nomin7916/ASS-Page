// 여러 기기 동시 사용 ②-b 첫 배포 — 그림자 실행의 차례(언제 확인하고 언제 읽는가)
// Drive 확인·읽기·계산·기록은 밖에서 넣는다(이 파일에는 fetch·저장소·시계·작업자가 없다). STATE에 쓰지 않는다 — 기록 파일(sync_shadow.json)뿐.
// (⚠️ import 0 — verify:sync-shadow · 명세 「다기기_동시사용_설계_2026-12.md」 §5 ②-b)
export const SHADOW_LIMITS = {
  FIRST_MS: 4000,
  POLL_MS: 20000,
  SETTLE_GAP_MS: 15000,
  READ_GAP_MS: 60000,
  MAX_READS: 12,
  MAX_TICKS: 900,
  MAX_FAILS: 3,
  MAX_AUTH_SKIPS: 30,
  MAX_LINES: 60,
  COMPUTE_MS: 90000,
};

export type ShadowIo = {
  stat: () => Promise<{ sig: string; size: number } | null>;
  readText: () => Promise<string>;
  localText: () => string | null;
  compute: (msg: any) => Promise<any>;
  report: (line: any) => Promise<any>;
  now: () => number;
  visible: () => boolean;
  settled: () => boolean;
  busy: () => boolean;
};

export function isAuthError(e: any): boolean {
  return /\b401\b/.test(String((e && e.message) || e || ''));
}

export function deviceKind(ua: string): 'phone' | 'pc' {
  return /Mobi|Android|iPhone|iPad|iPod/i.test(String(ua || '')) ? 'phone' : 'pc';
}

// 기록 파일 — 최근 max줄만(깨진 파일이면 새로)
export function trimShadow(file: any, line: any, max = SHADOW_LIMITS.MAX_LINES): { v: 1; lines: any[] } {
  const old = file && typeof file === 'object' && Array.isArray(file.lines) ? file.lines.filter((x: any) => x && typeof x === 'object') : [];
  return { v: 1, lines: [...old, line].slice(-Math.max(1, max)) };
}

export function createShadowRunner(io: ShadowIo, tag: { dev: string; ua: string }, limits = SHADOW_LIMITS) {
  let baseSig: string | null = null;
  let reads = 0, lines = 0, fails = 0, authSkips = 0, ticks = 0;
  let lastReadAt = 0, settledAt = 0;
  let gapDone = false, stopped = false, inFlight = false;
  let sigNote: any = null;
  let why = '';

  const halt = (reason: string) => { stopped = true; why = why || reason; };
  const emit = async (part: any) => {
    const line = { at: io.now(), dev: tag.dev, ua: tag.ua, n: ++lines, ...part };
    if (sigNote) { line.sig = sigNote; sigNote = null; }
    const note = await io.report(line);
    if (note && typeof note === 'object') sigNote = note;
  };

  async function step() {
    const st = await io.stat();
    if (!st || !st.sig) return;
    const t = io.now();
    if (baseSig === null) {
      const text = await io.readText();
      let part: any;
      try { part = await io.compute({ kind: 'first', rawText: text }); } catch (e) { await failLine('first', e); return; }
      baseSig = st.sig; reads++; lastReadAt = t;
      await emit({ ...part, size: st.size });
      return;
    }
    if (st.sig !== baseSig) {
      if (reads >= limits.MAX_READS) { halt('reads'); return; }
      if (t - lastReadAt < limits.READ_GAP_MS || io.busy()) return;
      const local = io.localText();
      if (!local) return;
      const text = await io.readText();
      let part: any;
      try { part = await io.compute({ kind: 'changed', rawText: text, localText: local }); } catch (e) { await failLine('changed', e); return; }
      baseSig = st.sig; reads++; lastReadAt = t;
      await emit({ ...part, size: st.size });
      return;
    }
    if (gapDone || !io.settled()) return;
    if (!settledAt) { settledAt = t; return; }
    if (t - settledAt < limits.SETTLE_GAP_MS || io.busy()) return;
    const local = io.localText();
    if (!local) return;
    gapDone = true;
    let part: any;
    try { part = await io.compute({ kind: 'gap', localText: local }); } catch (e) { await failLine('gap', e); return; }
    await emit(part);
  }

  // 계산이 실패하면 그 세션은 그만둔다 — 까닭 한 줄만 남긴다
  async function failLine(kind: string, e: any) {
    halt('compute');
    const err = String((e && e.message) || e || '').replace(/(["'`]).*?\1/g, "'…'").replace(/\d{3,}/g, '#').slice(0, 80);
    try { await emit({ kind, err: err || '계산 실패' }); } catch { /* 기록도 못 하면 조용히 끝 */ }
  }

  async function tick(): Promise<void> {
    if (stopped || inFlight) return;
    let seen = false;
    try { seen = io.visible(); } catch { halt('io'); return; }
    if (!seen) return;
    if (++ticks > limits.MAX_TICKS) { halt('ticks'); return; }
    inFlight = true;
    try {
      await step();
      fails = 0;
    } catch (e) {
      if (isAuthError(e)) { if (++authSkips >= limits.MAX_AUTH_SKIPS) halt('auth'); }
      else if (++fails >= limits.MAX_FAILS) halt('fails');
    } finally {
      inFlight = false;
    }
  }

  return {
    tick,
    stop: () => halt('stop'),
    state: () => ({ stopped, why, reads, lines, fails, authSkips, gapDone, hasBase: baseSig !== null }),
  };
}
