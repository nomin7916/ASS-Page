// 여러 기기 동시 사용 ②-b — 스위치: 이 탭이 어느 길로 저장·받기를 하는가
// 값은 src/config.ts `SYNC_MODE` 하나 · 주소에 `?sync=classic`을 붙인 탭은 늘 옛 방식
// (⚠️ import 0 — verify:sync-shadow · 명세 「다기기_동시사용_설계_2026-12.md」 §5 ②-b)
export type SyncMode = 'off' | 'shadow' | 'admin' | 'all';
export type SyncPath = 'classic' | 'shadow' | 'engine';
export const SYNC_MODES: SyncMode[] = ['off', 'shadow', 'admin', 'all'];

export function syncClassicAsked(search: string): boolean {
  return /[?&]sync=classic(?:&|$)/.test(String(search || ''));
}

export function syncPathFor(a: { mode: string; email?: string | null; adminEmail?: string | null; impersonating?: boolean; search?: string }): SyncPath {
  const mode = SYNC_MODES.includes(a.mode as SyncMode) ? a.mode : 'off';
  if (mode === 'off' || syncClassicAsked(a.search || '')) return 'classic';
  const email = String(a.email || '').trim().toLowerCase();
  if (!email || a.impersonating) return 'classic';
  const admin = String(a.adminEmail || '').trim().toLowerCase();
  const isAdmin = !!admin && email === admin;
  if (mode === 'shadow') return isAdmin ? 'shadow' : 'classic';
  if (mode === 'admin') return isAdmin ? 'engine' : 'classic';
  return 'engine';
}
