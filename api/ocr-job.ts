// Vercel Edge Function — 사진 인식 실패 기록, 예약 작업 쪽 길(2026-12-16). 흐름·열쇠는 api/_ocrLog.ts 머리 주석.
// ⚠️ 구글 로그인 토큰이 아니라 예약 작업 열쇠로 연다(requireOcrJobKey) — verify:api-auth의 JOB_GUARDS 목록에 있다.
//   GET  ?op=list                     할 일(new = 분석 · approved = 수정) 요약 + 최근 기록 요약
//   GET  ?op=get&id=                  기록 하나 전부(글자 인식 결과·계획·관리자 메모)
//   POST ?op=report {id, report}      분석 결과 — report = {kind: program|photo|engine|none, summary, cause, fix, files[], test, risk}
//   POST ?op=fixing {id}              수정 시작(같은 건을 두 실행이 함께 고치지 않게)
//   POST ?op=done {id, commit, note}  수정을 마침(main에 들어간 커밋)
//   POST ?op=fail {id, note}          수정하지 못함(까닭)
export const config = { runtime: 'edge' };
import {
  requireOcrJobKey, json, listRecs, getRec, moveRec, summaryOf, cleanReport, clip, ID_RE, JOB_TODO,
} from './_ocrLog.js';

const JOB_BODY_MAX = 60_000;

export default async function handler(request: Request): Promise<Response> {
  const denied = await requireOcrJobKey(request);
  if (denied) return denied;
  const url = new URL(request.url);
  const op = url.searchParams.get('op') || '';
  const now = Date.now();

  if (request.method === 'GET') {
    if (op === 'list') {
      const recs = await listRecs();
      return json(200, {
        todo: recs.filter(r => JOB_TODO.includes(r.st)).map(summaryOf),
        recent: recs.slice(0, 30).map(summaryOf),
      });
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
  if (text.length > JOB_BODY_MAX) return json(413, { error: 'too big' });
  let b: any = {};
  try { b = JSON.parse(text); } catch { return json(400, { error: 'json' }); }
  const id = String(b?.id || '');
  if (!ID_RE.test(id)) return json(400, { error: 'id' });

  let patch: any = null;
  if (op === 'report') {
    const report = cleanReport(b?.report, now);
    if (!report) return json(400, { error: 'report' });
    patch = { report };
  } else if (op === 'fixing') {
    patch = {};
  } else if (op === 'done') {
    const commit = clip(b?.commit, 40);
    if (!/^[0-9a-f]{7,40}$/.test(commit)) return json(400, { error: 'commit' });
    patch = { done: { at: now, commit, note: clip(b?.note, 2000), ok: true } };
  } else if (op === 'fail') {
    patch = { done: { at: now, commit: '', note: clip(b?.note, 2000), ok: false } };
  } else {
    return json(400, { error: 'op' });
  }
  const r = await moveRec(id, op, 'job', patch, now);
  return r.ok ? json(200, { ok: true, st: r.rec?.st }) : json(r.error === 'not found' ? 404 : 409, { error: r.error });
}
