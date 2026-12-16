// 사진 인식 실패 기록(2026-12-16 사용자 요청) — 서버 공용 도구. CLAUDE.md '사진 인식 실패 기록 → 매일 분석 → 승인 → 수정' 절.
// 흐름: 관리자 앱의 사진 맞추기 창이 인식에 실패하면(오류 · 확인 필요 · 읽지 못한 줄 · AI로 넘어감 · 모르는 화면 …) 그 문구와
//   글자 인식 결과(글·자리·확신 — 사진 자체는 보내지 않는다)를 op=add로 남긴다(api/ocr-log.ts) →
//   Claude 예약 작업 "[ASS-PAGE-사진 인식 실패 분석·수정]"(지침 docs/ocr-fix-task/TASK.md)이 열쇠로 api/ocr-job.ts에서 받아
//   원인·고칠 곳·시험을 분석해 op=report로 돌려준다 → 관리자가 관리자 페이지 「사진 인식 실패」 카드에서 승인·보류·닫기 →
//   승인한 건은 다음 실행이 앱을 고치고(gate·ship) op=done(커밋)으로 알린다.
// ⚠️ 열쇠: 관리자 앱이 op=key로 받아 관리자 Drive Index_Data 폴더의 ocr_fix_job.json에만 둔다(Redis에는 해시만). 예약 작업은 Drive 커넥터로 읽는다.
//    이 열쇠로 할 수 있는 일은 '실패 기록 읽기 · 분석 결과·수정 결과 적기'뿐이다(사용자 데이터·Drive·다른 키에 닿지 않는다).
// ⚠️ 사진은 저장하지 않는다(화면 약속 「사진은 저장하지 않습니다」) — 글자 인식 결과의 글·자리만. 계좌번호는 앱이 끝 두 묶음만 남기고 가린다.
// ⚠️ import 0건 · enum/namespace 금지 — scripts/verify-ocr-log.mjs가 Node 타입 스트리핑으로 직접 import한다.

export const JOB_HEADER = 'x-job-key';
export const KEY_RE = /^[A-Za-z0-9_-]{43}$/;
export const ID_RE = /^oc[0-9a-z]{6,12}[0-9a-z]{4}$/;
export const JOB_SITE = 'https://14ass-page-eea5.vercel.app';

export const KEY_TTL = 60 * 86_400_000;    // 열쇠 수명 60일 — 관리자 앱이 20일마다 새로 받는다
export const KEY_RENEW = 20 * 86_400_000;
export const PREV_GRACE = 3 * 86_400_000;  // 새 열쇠를 받은 뒤 앞 열쇠가 통하는 기간
export const REC_TTL_S = 60 * 86_400;      // 기록 하나 60일(고칠 때마다 다시 60일)
export const LIST_MAX = 80;                // 목록에 둘 기록 수(넘으면 오래된 것부터 목록에서 빠진다)
export const DAY_MAX = 40;                 // 하루(KST)에 남길 수 있는 기록 수
export const BODY_MAX = 500_000;           // 요청 본문
export const ISSUE_MAX = 450_000;          // 다듬은 기록 하나(JSON 글자 수)
export const PHOTOS_MAX = 6;
export const LINES_MAX = 500;              // 사진 한 장의 글자 인식 줄
export const MSGS_MAX = 40;
export const ROWS_MAX = 120;
export const ITEMS_MAX = 120;
export const TEXT_MAX = 20_000;            // AI 답·OCR이 만든 답 줄 글

export const STATUS = ['new', 'analyzed', 'approved', 'held', 'dismissed', 'fixing', 'fixed', 'failed'] as const;
export type Status = typeof STATUS[number];
// 예약 작업이 할 일 — new(분석) · approved(수정)
export const JOB_TODO: Status[] = ['new', 'approved'];
export const REPORT_KINDS = ['program', 'photo', 'engine', 'none'] as const;

const K_KEY = 'ocl:key';
const K_LIST = 'ocl:list';
const K_REC = (id: string) => `ocl:i:${id}`;
const K_DAY = (d: string) => `ocl:day:${d}`;

export interface KeyRec { v: 1; h: string; at: number; ph: string; pat: number; }
export interface OcrReport { at: number; kind: string; summary: string; cause: string; fix: string; files: string[]; test: string; risk: string; }
export interface OcrDecide { at: number; d: string; note: string; }
export interface OcrDone { at: number; commit: string; note: string; ok: boolean; }
export interface OcrRec {
  v: 1; id: string; at: number; st: Status;
  issue: any;
  report: OcrReport | null; decide: OcrDecide | null; done: OcrDone | null;
  hist: [number, string, string][];
}

function env(name: string): string {
  return (typeof process !== 'undefined' && process.env && process.env[name]) || '';
}
const redisUrl = () => env('UPSTASH_REDIS_REST_URL') || env('KV_REST_API_URL');
const redisTok = () => env('UPSTASH_REDIS_REST_TOKEN') || env('KV_REST_API_TOKEN');
export const storeOn = () => !!(redisUrl() && redisTok());

// 실패는 undefined(값 없음 null과 구별)
export async function redis(cmd: (string | number)[]): Promise<any> {
  if (!storeOn()) return undefined;
  try {
    const res = await fetch(redisUrl(), {
      method: 'POST',
      headers: { Authorization: `Bearer ${redisTok()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(cmd),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return undefined;
    const j = await res.json();
    return j && 'result' in j ? j.result : undefined;
  } catch {
    return undefined;
  }
}

export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const b64u = (bytes: Uint8Array) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const newKey = () => b64u(crypto.getRandomValues(new Uint8Array(32)));
export const kstDay = (now = Date.now()) => new Date(now + 9 * 3_600_000).toISOString().slice(0, 10).replace(/-/g, '');
export function newId(now = Date.now()): string {
  const r = crypto.getRandomValues(new Uint8Array(4));
  const tail = Array.from(r, b => (b % 36).toString(36)).join('');
  return `oc${now.toString(36)}${tail}`;
}

const parse = (s: unknown) => { try { return typeof s === 'string' ? JSON.parse(s) : null; } catch { return null; } };

// ── 다듬기(순수) — 받은 것을 정해진 모양·크기로만 남긴다 ──
export const clip = (v: unknown, n: number): string => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, n);
const num = (v: unknown, lo = -1e15, hi = 1e15): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : 0;
};
const r4 = (v: unknown) => Math.round(num(v, -2, 3) * 10000) / 10000;
const arr = (v: unknown, n: number): any[] => (Array.isArray(v) ? v.slice(0, n) : []);

export function cleanIssue(x: any): any | null {
  if (!x || typeof x !== 'object') return null;
  const photos = arr(x.photos, PHOTOS_MAX).map((p: any) => ({
    w: Math.round(num(p?.w, 0, 20000)), h: Math.round(num(p?.h, 0, 20000)),
    shot: clip(p?.shot, 10),
    lines: arr(p?.lines, LINES_MAX).map((l: any) => (Array.isArray(l)
      ? [clip(l[0], 200), r4(l[1]), r4(l[2]), r4(l[3]), r4(l[4]), r4(l[5])]
      : null)).filter(Boolean),
  }));
  const plan = x.plan && typeof x.plan === 'object' ? {
    outcome: clip(x.plan.outcome, 12),
    rows: arr(x.plan.rows, ROWS_MAX).map((r: any) => (Array.isArray(r)
      ? [clip(r[0], 8), clip(r[1], 80), clip(r[2], 16), num(r[3]), num(r[4]), clip(r[5], 200)]
      : null)).filter(Boolean),
  } : null;
  const out = {
    v: 1,
    win: clip(x.win, 20) || 'holdings',
    path: clip(x.path, 12),
    model: clip(x.model, 80),
    acct: { name: clip(x.acct?.name, 40), type: clip(x.acct?.type, 20), usd: !!x.acct?.usd },
    host: clip(x.host, 60),
    msgs: arr(x.msgs, MSGS_MAX).map((m: unknown) => clip(m, 400)).filter(Boolean),
    err: x.err && typeof x.err === 'object' ? { code: clip(x.err.code, 20), msg: clip(x.err.msg, 600) } : null,
    plan,
    skipped: arr(x.skipped, ROWS_MAX).map((s: any) => (Array.isArray(s) ? [clip(s[0], 300), clip(s[1], 120)] : null)).filter(Boolean),
    bad: arr(x.bad, ROWS_MAX).map((b: any) => (Array.isArray(b) ? [clip(b[0], 80), clip(b[1], 200)] : null)).filter(Boolean),
    unknown: Math.round(num(x.unknown, 0, 100)),
    text: clip(x.text, TEXT_MAX),
    items: arr(x.items, ITEMS_MAX).map((it: any) => (Array.isArray(it) ? [clip(it[0], 80), clip(it[1], 16), num(it[2]), num(it[3])] : null)).filter(Boolean),
    photos,
  };
  if (!out.msgs.length && !out.err) return null; // 실패 문구가 없으면 남길 것이 없다
  return JSON.stringify(out).length <= ISSUE_MAX ? out : null;
}

export function cleanReport(x: any, now = Date.now()): OcrReport | null {
  if (!x || typeof x !== 'object') return null;
  const kind = (REPORT_KINDS as readonly string[]).includes(x.kind) ? String(x.kind) : '';
  const summary = clip(x.summary, 400).trim();
  if (!kind || !summary) return null;
  return {
    at: now, kind, summary,
    cause: clip(x.cause, 4000), fix: clip(x.fix, 4000),
    files: arr(x.files, 12).map((f: unknown) => clip(f, 120)).filter(Boolean),
    test: clip(x.test, 2000), risk: clip(x.risk, 1000),
  };
}

// 상태 옮기기(순수) — 할 수 없는 옮기기는 null
export function nextStatus(st: Status, op: string): Status | null {
  switch (op) {
    case 'report': return st === 'new' || st === 'analyzed' || st === 'held' || st === 'failed' ? 'analyzed' : null;
    case 'approve': return st === 'analyzed' || st === 'held' || st === 'failed' ? 'approved' : null;
    case 'hold': return st === 'new' || st === 'analyzed' || st === 'failed' || st === 'approved' ? 'held' : null;
    case 'dismiss': return st === 'fixing' ? null : 'dismissed';
    case 'again': return st === 'fixing' ? null : 'new';
    case 'fixing': return st === 'approved' ? 'fixing' : null;
    case 'done': return st === 'approved' || st === 'fixing' ? 'fixed' : null;
    case 'fail': return st === 'approved' || st === 'fixing' ? 'failed' : null;
    default: return null;
  }
}

export function summaryOf(r: OcrRec) {
  const i = r.issue || {};
  return {
    id: r.id, at: r.at, st: r.st,
    win: i.win || '', path: i.path || '', acct: i.acct?.name || '',
    msgs: (i.msgs || []).slice(0, 6), err: i.err || null,
    photos: (i.photos || []).length, lines: (i.photos || []).reduce((s: number, p: any) => s + (p.lines || []).length, 0),
    report: r.report ? { kind: r.report.kind, summary: r.report.summary, at: r.report.at } : null,
    decide: r.decide, done: r.done,
  };
}

// ── 저장 ──
export async function getRec(id: string): Promise<OcrRec | null> {
  if (!ID_RE.test(id)) return null;
  const j = parse(await redis(['GET', K_REC(id)]));
  return j && j.v === 1 && j.id === id && (STATUS as readonly string[]).includes(j.st) ? j as OcrRec : null;
}
export async function putRec(r: OcrRec): Promise<boolean> {
  return (await redis(['SET', K_REC(r.id), JSON.stringify(r), 'EX', REC_TTL_S])) === 'OK';
}
export async function listRecs(limit = LIST_MAX): Promise<OcrRec[]> {
  const ids = await redis(['LRANGE', K_LIST, 0, Math.max(0, Math.min(LIST_MAX, limit) - 1)]);
  if (!Array.isArray(ids) || !ids.length) return [];
  const good = ids.filter((x: unknown) => typeof x === 'string' && ID_RE.test(x)) as string[];
  if (!good.length) return [];
  const vals = await redis(['MGET', ...good.map(K_REC)]);
  if (!Array.isArray(vals)) return [];
  const out: OcrRec[] = [];
  vals.forEach((v: unknown, k: number) => {
    const j = parse(v);
    if (j && j.v === 1 && j.id === good[k]) out.push(j as OcrRec);
  });
  return out;
}

// 하루 한도 — 넘으면 false(그날은 더 남기지 않는다)
export async function dayOk(now = Date.now()): Promise<boolean> {
  const k = K_DAY(kstDay(now));
  const n = await redis(['INCR', k]);
  if (typeof n !== 'number') return false;
  if (n === 1) await redis(['EXPIRE', k, 2 * 86_400]);
  return n <= DAY_MAX;
}

export async function addRec(issue: any, now = Date.now()): Promise<string | null> {
  const id = newId(now);
  const rec: OcrRec = { v: 1, id, at: now, st: 'new', issue, report: null, decide: null, done: null, hist: [[now, 'new', 'app']] };
  if (!(await putRec(rec))) return null;
  await redis(['LPUSH', K_LIST, id]);
  await redis(['LTRIM', K_LIST, 0, LIST_MAX - 1]);
  return id;
}

// 상태를 옮기며 고친다 — patch는 report/decide/done 중 하나
export async function moveRec(id: string, op: string, who: string, patch: Partial<OcrRec>, now = Date.now()): Promise<{ ok: boolean; rec?: OcrRec; error?: string }> {
  const r = await getRec(id);
  if (!r) return { ok: false, error: 'not found' };
  const st = nextStatus(r.st, op);
  if (!st) return { ok: false, error: `state ${r.st}` };
  const next: OcrRec = { ...r, ...patch, st, hist: [...(r.hist || []), [now, st, clip(who, 12)] as [number, string, string]].slice(-30) };
  return (await putRec(next)) ? { ok: true, rec: next } : { ok: false, error: 'store' };
}

// ── 열쇠 ──
export async function getKeyRec(): Promise<KeyRec | null> {
  const j = parse(await redis(['GET', K_KEY]));
  return j && j.v === 1 && typeof j.h === 'string' ? j as KeyRec : null;
}
export async function mintKey(now = Date.now()): Promise<string | null> {
  const old = await getKeyRec();
  const key = newKey();
  const rec: KeyRec = { v: 1, h: await sha256Hex(key), at: now, ph: old?.h || '', pat: old?.at || 0 };
  return (await redis(['SET', K_KEY, JSON.stringify(rec)])) === 'OK' ? key : null;
}
// 열쇠 판정(순수) — 지금 열쇠(60일) 또는 앞 열쇠(새 열쇠를 받은 뒤 3일, 앞 열쇠 자체도 60일 안).
export function keyOk(rec: KeyRec | null, hash: string, now = Date.now()): boolean {
  if (!rec || !hash) return false;
  if (rec.h && safeEqual(hash, rec.h) && now - rec.at < KEY_TTL) return true;
  if (rec.ph && safeEqual(hash, rec.ph) && now - rec.at < PREV_GRACE && now - (rec.pat || 0) < KEY_TTL) return true;
  return false;
}

export const json = (status: number, body: unknown) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

// 예약 작업 쪽 경로(/api/ocr-job)의 문 — 처리부 첫 줄에서 부른다:
//   const denied = await requireOcrJobKey(request); if (denied) return denied;
export async function requireOcrJobKey(req: Request, now = Date.now()): Promise<Response | null> {
  const key = (req.headers.get(JOB_HEADER) || '').trim();
  if (!KEY_RE.test(key)) return json(401, { error: 'job key required' });
  if (!storeOn()) return json(503, { error: 'store' });
  if (!keyOk(await getKeyRec(), await sha256Hex(key), now)) return json(401, { error: 'job key required' });
  return null;
}
