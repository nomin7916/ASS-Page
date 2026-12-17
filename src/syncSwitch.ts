// 여러 기기 동시 사용 ②-b — 스위치: 이 탭이 어느 길로 저장·받기를 하는가
// 값은 src/config.ts `SYNC_MODE` 하나 · 주소에 `?sync=classic`을 붙인 탭은 늘 옛 방식 · 관리자 접속 탭은 `SYNC_ADMIN_VIEW`가 켜지고 all일 때만 새 길
// (⚠️ import 0 — verify:sync-shadow · 명세 「다기기_동시사용_설계_2026-12.md」 §5 ②-b)
export type SyncMode = 'off' | 'shadow' | 'admin' | 'all';
export type SyncPath = 'classic' | 'shadow' | 'engine';
export const SYNC_MODES: SyncMode[] = ['off', 'shadow', 'admin', 'all'];

export function syncClassicAsked(search: string): boolean {
  return /[?&]sync=classic(?:&|$)/.test(String(search || ''));
}

export function syncPathFor(a: { mode: string; email?: string | null; adminEmail?: string | null; impersonating?: boolean; adminView?: boolean; search?: string }): SyncPath {
  const mode = SYNC_MODES.includes(a.mode as SyncMode) ? a.mode : 'off';
  if (mode === 'off' || syncClassicAsked(a.search || '')) return 'classic';
  const email = String(a.email || '').trim().toLowerCase();
  if (!email) return 'classic';
  // 관리자 접속 탭 — 모든 사용자가 새 길(all)이고 스위치(config `SYNC_ADMIN_VIEW`)가 켜졌을 때만 새 길
  if (a.impersonating) return a.adminView === true && mode === 'all' ? 'engine' : 'classic';
  const admin = String(a.adminEmail || '').trim().toLowerCase();
  const isAdmin = !!admin && email === admin;
  if (mode === 'shadow') return isAdmin ? 'shadow' : 'classic';
  if (mode === 'admin') return isAdmin ? 'engine' : 'classic';
  return 'engine';
}

// 「한 번에 한 기기」 규칙(다른 기기가 로그인하면 이 탭은 로그아웃)이 살아 있는가 — 모든 사용자가 새 길(all)일 때만 없다
// 스위치를 내리면(admin·shadow·off) 옛 방식 탭은 다시 이 규칙을 지킨다(확인 없이 덮어쓰는 탭 둘이 같이 켜지지 않게)
export function oneDeviceRule(mode: string): boolean {
  return mode !== 'all';
}
