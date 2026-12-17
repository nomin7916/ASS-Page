// 여러 기기 동시 사용 ②-b 첫 배포 — 그림자 실행(관리자 본인 탭만 · 저장·받기는 옛 방식 그대로)
// Drive의 STATE를 확인·읽기만 하고, 합치기·자체 검사는 작업자(syncShadowWorker.ts)에서 돌려 결과 줄(자리 이름·개수·시간 — 값 없음)을
// 이 계정 Index_Data 폴더의 sync_shadow.json에 남긴다. ⚠️ STATE·VERSION·SESSION에 쓰지 않는다 · 화면 상태를 바꾸지 않는다 · 벨 알림 없음.
// 어디서든 오류가 나면 그 탭의 그림자 실행만 조용히 끝난다(명세 「다기기_동시사용_설계_2026-12.md」 §5 ②-b · §7.2 ⑤).
import { useEffect, useRef } from 'react';
import { SYNC_MODE, ADMIN_EMAIL } from '../config';
import { syncPathFor } from '../syncSwitch';
import { createShadowRunner, deviceKind, trimShadow, SHADOW_LIMITS } from '../syncShadowRun';
import { DRIVE_FILES, driveFileStat, driveFileText, loadDriveFile, saveDriveFileSig } from '../driveStorage';

function startShadow(a: any) {
  let worker: Worker | null = null;
  let dead = false;
  let seq = 0;
  let stateId = '';
  const waits = new Map<number, { res: (v: any) => void; rej: (e: any) => void; t: any }>();

  const killWorker = () => {
    try { if (worker) worker.terminate(); } catch { /* 이미 끝남 */ }
    worker = null;
    for (const w of waits.values()) { clearTimeout(w.t); w.rej(new Error('worker')); }
    waits.clear();
  };
  const compute = (msg: any) => new Promise((res, rej) => {
    if (dead) { rej(new Error('stopped')); return; }
    try {
      if (!worker) {
        worker = new Worker(new URL('../syncShadowWorker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (ev: MessageEvent) => {
          const d: any = ev.data || {};
          const w = waits.get(d.id);
          if (!w) return;
          waits.delete(d.id);
          clearTimeout(w.t);
          if (d.ok) w.res(d.part); else w.rej(new Error(d.err || 'compute'));
        };
        worker.onerror = () => killWorker();
      }
      const id = ++seq;
      const t = setTimeout(() => { if (waits.has(id)) killWorker(); }, SHADOW_LIMITS.COMPUTE_MS);
      waits.set(id, { res, rej, t });
      worker.postMessage({ ...msg, id });
    } catch (e) {
      killWorker();
      rej(e);
    }
  });

  const drive = () => {
    const token = a.driveTokenRef.current, folderId = a.driveFolderIdRef.current;
    if (!token || !folderId) throw new Error('drive');
    return { token, folderId };
  };
  const io = {
    stat: async () => {
      if (!a.driveTokenRef.current || !a.driveFolderIdRef.current) return null;
      const { token, folderId } = drive();
      const s = await driveFileStat(token, folderId, DRIVE_FILES.STATE, stateId);
      stateId = s ? s.id : '';
      return s ? { sig: `${s.md5}|${s.rev}`, size: s.size } : null;
    },
    readText: async () => {
      if (!stateId) throw new Error('state');
      return driveFileText(drive().token, stateId);
    },
    localText: () => {
      const st = a.saveStateRef.current;
      if (!st || typeof st !== 'object') return null;
      const { stockHistoryMap, marketIndices, marketIndicators, indicatorHistoryMap, ...core } = st;
      return JSON.stringify(core);
    },
    compute,
    report: async (line: any) => {
      const { token, folderId } = drive();
      let old: any = null;
      try { old = await loadDriveFile(token, folderId, DRIVE_FILES.SYNC_SHADOW); } catch (e) { if (!(e instanceof SyntaxError)) throw e; }
      const w = await saveDriveFileSig(token, folderId, DRIVE_FILES.SYNC_SHADOW, trimShadow(old, line));
      const s = await driveFileStat(token, folderId, DRIVE_FILES.SYNC_SHADOW, w.id);
      console.info('[sync-shadow]', line.kind, line.flag || '', line.ms ? line.ms.all : '');
      return { md5: !!w.md5, rev: !!w.rev, md5Same: !!s && !!w.md5 && s.md5 === w.md5, revSame: !!s && !!w.rev && s.rev === w.rev };
    },
    now: () => Date.now(),
    visible: () => document.visibilityState === 'visible',
    settled: () => !!a.settledRef.current,
    busy: () => {
      const s = a.syncStatusRef.current;
      return s === 'saving' || s === 'loading' || !!a.adminViewingAsRef.current;
    },
  };

  const runner = createShadowRunner(io, { dev: Math.random().toString(36).slice(2, 8), ua: deviceKind(navigator.userAgent) });
  let t0: any = null, iv: any = null;
  const stop = () => {
    dead = true;
    if (t0) clearTimeout(t0);
    if (iv) clearInterval(iv);
    t0 = iv = null;
    runner.stop();
    killWorker();
  };
  const run = () => {
    if (dead) return;
    if (runner.state().stopped) { stop(); return; }
    runner.tick().catch(() => {});
  };
  t0 = setTimeout(run, SHADOW_LIMITS.FIRST_MS);
  iv = setInterval(run, SHADOW_LIMITS.POLL_MS);
  return stop;
}

export function useSyncShadow({ ready, email, settled, driveTokenRef, driveFolderIdRef, saveStateRef, syncStatusRef, adminViewingAsRef }: any) {
  const settledRef = useRef(false);
  useEffect(() => { settledRef.current = !!settled; }, [settled]);
  useEffect(() => {
    if (!ready || !email) return;
    let stop: null | (() => void) = null;
    try {
      const path = syncPathFor({ mode: SYNC_MODE, email, adminEmail: ADMIN_EMAIL, impersonating: !!adminViewingAsRef.current, search: window.location.search });
      if (path === 'shadow' && typeof Worker !== 'undefined') {
        stop = startShadow({ driveTokenRef, driveFolderIdRef, saveStateRef, syncStatusRef, adminViewingAsRef, settledRef });
      }
    } catch {
      console.warn('[sync-shadow] 시작하지 못했습니다');
    }
    return () => { try { if (stop) stop(); } catch { /* 끝내는 중 오류는 버린다 */ } };
  }, [ready, email]);
}
