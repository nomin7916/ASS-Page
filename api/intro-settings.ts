// Vercel Edge Function — 관리자 인트로 설정(2026-11-30 사용자 요청: 관리자가 인트로를 켜고 끄기·처음 영상 고르기·새 영상 게시).
//   GET              승인 사용자 — { settings: {on,pick,live,at} | null(저장한 적 없음), store }
//   POST {on,pick,live}  관리자만 — 저장(모든 사용자 공통 한 칸)
// 모양·흐름은 api/_introSettings.ts · src/introVideo.ts 머리 주석.
export const config = { runtime: 'edge' };
import { requireAuth, callerEmail, ADMIN_EMAIL } from './_auth.js';
import { json, redis, storeOn } from './_aiTax.js';
import { INTRO_KEY, cleanIntroBody, readStored } from './_introSettings.js';

export default async function handler(request: Request): Promise<Response> {
  const denied = await requireAuth(request);
  if (denied) return denied;

  if (request.method === 'GET') {
    if (!storeOn()) return json(200, { settings: null, store: false });
    const s = await redis(['GET', INTRO_KEY]);
    if (s === undefined) return json(503, { error: 'store' });
    return json(200, { settings: readStored(s), store: true });
  }
  if (request.method !== 'POST') return json(405, { error: 'method' });
  if ((await callerEmail(request)) !== ADMIN_EMAIL) return json(403, { error: 'admin only' });
  if (!storeOn()) return json(503, { error: 'store' });
  let b: unknown = null;
  try { b = await request.json(); } catch { b = null; }
  const c = cleanIntroBody(b);
  if (!c) return json(400, { error: 'bad' });
  const saved = { ...c, at: Date.now() };
  if ((await redis(['SET', INTRO_KEY, JSON.stringify(saved)])) !== 'OK') return json(503, { error: 'store' });
  return json(200, { ok: true, settings: saved });
}
