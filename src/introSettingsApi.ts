// 관리자 인트로 설정 읽기·쓰기(/api/intro-settings, 2026-11-30) + 이 기기에 남긴 마지막 설정 · 「순서대로」용 지난번 튼 영상.
// ⚠️ localStorage 두 칸은 모든 사용자 공통 값뿐 — 사용자 데이터가 아니다(휴장일 캐시와 같은 예외):
//   INTRO_SETTINGS_CACHE_KEY = 설정(서버가 늦거나 안 될 때만 씀 — 관리자가 끈 인트로가 다시 켜지지 않게) · INTRO_LAST_KEY = 이 기기에서 지난번 튼 영상 id.
import { normalizeIntroSettings, defaultIntroSettings, INTRO_SETTINGS_WAIT_MS, INTRO_VIDEOS, type IntroSettings } from './introVideo';

export const INTRO_SETTINGS_CACHE_KEY = 'introSettingsCache_v1';
export const INTRO_LAST_KEY = 'introLastPlayed_v1';

export function readLastIntro(): string {
  try { return localStorage.getItem(INTRO_LAST_KEY) || ''; } catch { return ''; }
}

export function writeLastIntro(id: string): void {
  try { localStorage.setItem(INTRO_LAST_KEY, id); } catch {}
}

const URL_ = '/api/intro-settings';
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export function readCachedIntroSettings(): IntroSettings | null {
  try {
    const s = localStorage.getItem(INTRO_SETTINGS_CACHE_KEY);
    return s ? normalizeIntroSettings(JSON.parse(s)) : null;
  } catch {
    return null;
  }
}

function writeCache(raw: unknown): void {
  try {
    if (raw) localStorage.setItem(INTRO_SETTINGS_CACHE_KEY, JSON.stringify(raw));
    else localStorage.removeItem(INTRO_SETTINGS_CACHE_KEY);
  } catch {}
}

async function getOnce(ms: number): Promise<Response | null> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), Math.max(300, ms));
  try {
    return await fetch(URL_, { cache: 'no-store', signal: ac.signal });
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

// 로딩 때: 서버 값을 기다린다. 로그인 직후엔 토큰이 아직 등록되지 않아 401이 바로 오므로 잠깐 뒤 다시.
// 시간 안에 못 받으면 이 기기의 마지막 설정 → 없으면 기본값.
export async function loadIntroSettings(waitMs: number = INTRO_SETTINGS_WAIT_MS): Promise<{ settings: IntroSettings; from: 'server' | 'cache' | 'default' }> {
  const end = Date.now() + waitMs;
  while (Date.now() < end) {
    const res = await getOnce(end - Date.now());
    if (res && res.ok) {
      const j = await res.json().catch(() => null);
      if (j && typeof j === 'object' && 'settings' in j) {
        if (j.store !== false) writeCache(j.settings);
        return { settings: normalizeIntroSettings(j.settings), from: 'server' };
      }
      break;
    }
    if (res && res.status !== 401) break;
    if (Date.now() + 350 >= end) break;
    await sleep(350);
  }
  const c = readCachedIntroSettings();
  return c ? { settings: c, from: 'cache' } : { settings: defaultIntroSettings(), from: 'default' };
}

// 관리자 페이지: 지금 저장된 값(저장한 적 없으면 기본값 · saved=false)
export async function fetchIntroSettingsAdmin(): Promise<{ settings: IntroSettings; saved: boolean; store: boolean } | { error: string }> {
  const res = await getOnce(10000);
  if (!res) return { error: '연결 실패' };
  if (!res.ok) return { error: `읽기 실패(${res.status})` };
  const j = await res.json().catch(() => null);
  if (!j || typeof j !== 'object') return { error: '읽기 실패' };
  return { settings: normalizeIntroSettings(j.settings), saved: !!j.settings, store: j.store !== false };
}

export async function saveIntroSettingsAdmin(s: IntroSettings): Promise<{ settings: IntroSettings } | { error: string }> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 10000);
  try {
    const res = await fetch(URL_, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ on: s.on, pick: s.pick, live: s.live, known: INTRO_VIDEOS.map(v => v.id) }),
      signal: ac.signal,
    });
    const j = await res.json().catch(() => null);
    if (!res.ok || !j?.ok) return { error: res.status === 503 ? '저장소 연결 안 됨' : `저장 실패(${res.status})` };
    writeCache(j.settings);
    return { settings: normalizeIntroSettings(j.settings) };
  } catch {
    return { error: '연결 실패' };
  } finally {
    clearTimeout(t);
  }
}
