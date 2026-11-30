// 관리자 인트로 설정(2026-11-30) — 모든 사용자 공통 한 칸(Redis). 화면 쪽 모양·기본값은 src/introVideo.ts(IntroSettings).
// ⚠️ 서버는 모양만 본다(영상 id가 실제로 있는지는 화면 normalizeIntroSettings가 목록과 맞춰 버린다).
// ⚠️ 사용자 데이터 없음 — 켜기·처음 영상·게시한 영상 id·저장 시각뿐.
export const INTRO_KEY = 'intro:settings:v1';
export const INTRO_ID_RE = /^[a-z0-9-]{1,40}$/;
export const INTRO_LIVE_MAX = 30;

export type IntroBody = { on: boolean; pick: string; live: string[]; known?: string[] };

// 관리자가 보낸 본문 → 저장할 값(틀리면 null = 400)
export function cleanIntroBody(b: any): IntroBody | null {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null;
  if (typeof b.on !== 'boolean') return null;
  const pick = typeof b.pick === 'string' ? b.pick : '';
  if (!INTRO_ID_RE.test(pick)) return null;
  if (!Array.isArray(b.live) || b.live.length > INTRO_LIVE_MAX) return null;
  if (!b.live.every((id: unknown) => typeof id === 'string' && INTRO_ID_RE.test(id))) return null;
  const out: IntroBody = { on: b.on, pick, live: [...new Set(b.live as string[])] };
  // known = 저장할 때 화면 목록에 있던 영상(그 뒤 새로 넣은 영상을 화면이 가려 낸다) — 없으면 옛 저장값처럼 둔다
  if (b.known !== undefined) {
    if (!Array.isArray(b.known) || b.known.length > INTRO_LIVE_MAX) return null;
    if (!b.known.every((id: unknown) => typeof id === 'string' && INTRO_ID_RE.test(id))) return null;
    out.known = [...new Set(b.known as string[])];
  }
  return out;
}

// Redis 글 → 화면에 줄 값(없거나 깨졌으면 null = 저장한 적 없음 · 화면이 기본값을 쓴다)
export function readStored(s: unknown): (IntroBody & { at: number }) | null {
  if (typeof s !== 'string' || !s) return null;
  try {
    const o = JSON.parse(s);
    const c = cleanIntroBody(o);
    const at = Number(o?.at);
    return c ? { ...c, at: Number.isFinite(at) && at > 0 ? at : 0 } : null;
  } catch {
    return null;
  }
}
