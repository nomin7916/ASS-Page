// Vercel Edge Function — 사진 인식 실패 기록, 앱 쪽 길(2026-12-16). 흐름·열쇠는 api/_ocrLog.ts 머리 주석.
// 모두 관리자만(관리자 접속 중에는 앱이 부르지 않는다).
//   POST {op:'add', issue}                    인식 실패 하나를 남긴다(사진 없이 — 실패 문구·글자 인식 결과·계획) → {id}
//   GET  ?op=list                              목록(요약) + 열쇠 받은 때
//   GET  ?op=get&id=                           기록 하나 전부(분석 결과 포함)
//   POST {op:'decide', id, d, note}            d = approve(이대로 고치기) · hold(보류) · dismiss(닫기) · again(다시 분석 — note가 예약 작업에 간다)
//   POST {op:'key'}                            예약 작업 열쇠를 새로 받는다(앱이 관리자 Drive에만 둔다)
export const config = { runtime: 'edge' };
import { requireAuth, callerEmail, ADMIN_EMAIL } from './_auth.js';
import {
  json, storeOn, cleanIssue, clip, dayOk, addRec, listRecs, getRec, moveRec, summaryOf, mintKey, getKeyRec,
  BODY_MAX, ID_RE, JOB_SITE,
} from './_ocrLog.js';

export default async function handler(request: Request): Promise<Response> {
  const denied = await requireAuth(request);
  if (denied) return denied;
  if ((await callerEmail(request)) !== ADMIN_EMAIL) return json(403, { error: 'admin only' });
  if (!storeOn()) return json(503, { error: 'store' });
  const url = new URL(request.url);
  const now = Date.now();

  if (request.method === 'GET') {
    const op = url.searchParams.get('op') || '';
    if (op === 'list') {
      const recs = await listRecs();
      const k = await getKeyRec();
      return json(200, { items: recs.map(summaryOf), keyAt: k?.at || 0 });
    }
    if (op === 'get') {
      const id = url.searchParams.get('id') || '';
      if (!ID_RE.test(id)) return json(400, { error: 'id' });
      const r = await getRec(id);
      return r ? json(200, { rec: r }) : json(404, { error: 'not found' });
    }
    return json(400, { error: 'op' });
  }
  if (request.method !== 'POST') return json(405, { error: 'method' });

  const text = await request.text();
  if (text.length > BODY_MAX) return json(413, { error: 'too big' });
  let b: any = {};
  try { b = JSON.parse(text); } catch { return json(400, { error: 'json' }); }

  if (b?.op === 'add') {
    const issue = cleanIssue(b?.issue);
    if (!issue) return json(400, { error: 'issue' });
    if (!(await dayOk(now))) return json(429, { error: 'day limit' });
    const id = await addRec(issue, now);
    return id ? json(200, { ok: true, id }) : json(503, { error: 'store' });
  }

  if (b?.op === 'decide') {
    const id = String(b?.id || '');
    const d = String(b?.d || '');
    if (!ID_RE.test(id)) return json(400, { error: 'id' });
    if (!['approve', 'hold', 'dismiss', 'again'].includes(d)) return json(400, { error: 'd' });
    const r = await moveRec(id, d, 'admin', { decide: { at: now, d, note: clip(b?.note, 1000) } }, now);
    return r.ok ? json(200, { ok: true, st: r.rec?.st }) : json(r.error === 'not found' ? 404 : 409, { error: r.error });
  }

  if (b?.op === 'key') {
    const key = await mintKey(now);
    return key ? json(200, { key, site: JOB_SITE, at: now }) : json(503, { error: 'store' });
  }

  return json(400, { error: 'op' });
}
