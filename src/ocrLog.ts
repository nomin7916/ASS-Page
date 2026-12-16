// 사진 인식 실패 기록(2026-12-16 사용자 요청) — 앱 쪽. 서버·예약 작업 흐름은 api/_ocrLog.ts 머리 주석.
// 사진 맞추기 창(관리자 본인 — 관리자 접속 중 아님)이 인식에 실패하면 그 문구와 글자 인식 결과(글·자리·확신)를 남긴다.
// ⚠️ 사진 자체는 보내지 않는다(창의 약속 「사진은 저장하지 않습니다」) · 계좌번호처럼 긴 숫자는 끝 두 묶음만 남기고 가린다(maskAcct).
// ⚠️ import 0건 — scripts/verify-ocr-log.mjs가 직접 import한다(buildOcrIssue·maskAcct·ocrJobFileStale).

export const OCR_JOB_SITE = 'https://14ass-page-eea5.vercel.app'; // api/_ocrLog.ts JOB_SITE와 같아야 한다(verify:ocr-log가 대조)
export const OCR_JOB_RENEW_MS = 20 * 86_400_000;
const KEY_RE = /^[A-Za-z0-9_-]{43}$/;
// 사용자가 할 일(키·한도·로그인·인터넷) — 인식 실패가 아니다. 단, 프로그램 읽기가 먼저 실패하고 AI로 넘어간 뒤면 남긴다.
export const OCR_LOG_SKIP_CODES = ['needkey', 'badkey', 'credit', 'quota0', 'rate', 'rate1m', 'nokey', 'auth', 'net'];
const LINES_MAX = 500;
const PHOTOS_MAX = 6;

// 계좌번호·전화번호처럼 숫자 묶음 셋 이상 · 숫자 10자 넘는 것은 끝 두 묶음만 남긴다(날짜 2026-12-16은 그대로) · 이어진 숫자 10자 넘으면 끝 4자만
export function maskAcct(s: unknown): string {
  return String(s ?? '')
    .replace(/\d+(?:[-–]\d+){2,}/g, m => {
      const gs = m.split(/([-–])/);
      const digits = m.replace(/\D/g, '').length;
      if (digits < 10) return m;
      const nums = gs.filter((_, i) => i % 2 === 0);
      const keepFrom = nums.length - 2;
      let k = 0;
      return gs.map((g, i) => (i % 2 === 1 ? g : (k++ < keepFrom ? '*'.repeat(g.length) : g))).join('');
    })
    .replace(/\d{10,}/g, m => '*'.repeat(m.length - 4) + m.slice(-4));
}

const normName = (s: unknown) => String(s ?? '').replace(/[^0-9A-Za-z가-힣]/g, '').toUpperCase();
const n0 = (v: unknown) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '')); return Number.isFinite(n) ? n : 0; };

export interface OcrLogInput {
  path: string;                              // 'ocr' · 'ocr→ai'(프로그램 읽기가 잔고 표를 못 찾아 AI로) · 'ai'(처음부터 AI)
  phase: string;                             // run.phase — 'done' · 'error'
  model?: string;
  acct?: { name?: string; type?: string; usd?: boolean };
  host?: string;
  err?: { code: string; msg?: string; text?: string } | null;  // text = 화면에 보인 오류 글
  plan?: { outcome: string; rows: any[] } | null;
  skipped?: { line: string; reason: string }[];
  bad?: [string, string][];                  // 확인 필요 [이름, 까닭 글]
  unknown?: number;                          // 어떤 화면인지 알아보지 못한 사진 수
  trades?: [string, string][];               // 매매 줄 가운데 넣지 못한 것 [줄, 까닭 글]
  text?: string;                             // AI 답 · 프로그램 읽기가 만든 답 줄
  items?: any[];                             // 이 계좌 표의 행(이름·코드·수량·투자금액만 보낸다)
  photos?: { lines: any[]; w?: number; h?: number; shot?: string }[];
}

// 사진에 이름이 보이는데 읽지 못한 종목 — 안 보인 종목(keep·unseen)의 이름 앞부분이 글자 인식 결과에 있으면
export function visibleUnseen(rows: any[], photos: { lines: any[] }[]): string[] {
  const all = normName((photos || []).flatMap(p => (p.lines || []).map((l: any) => (Array.isArray(l) ? l[0] : l && l.text))).join(' '));
  if (!all) return [];
  return (rows || []).filter(r => r && r.kind === 'keep' && r.unseen).map(r => String(r.name || r.code || '')).filter(name => {
    const k = normName(name);
    const head = k.slice(0, Math.min(8, k.length));
    return head.length >= 4 && all.includes(head);
  });
}

const KIND_TEXT: Record<string, string> = { bad: '넣지 않음(숫자를 못 믿음)', cut: '그대로(못 읽음)', pick: '골라 주세요(이 계좌에서 못 찾음)' };

// 남길 기록(순수) — 인식 실패 문구(msgs)가 없으면 null
export function buildOcrIssue(x: OcrLogInput): any | null {
  const path = String(x.path || '');
  const viaOcr = path.startsWith('ocr');
  const msgs: string[] = [];
  if (path === 'ocr→ai') msgs.push('프로그램 글자 인식이 잔고 표를 찾지 못해 AI 읽기로 넘어감');
  const err = x.phase === 'error' && x.err ? x.err : null;
  if (err && (viaOcr || !OCR_LOG_SKIP_CODES.includes(err.code))) msgs.push(`오류(${err.code}): ${err.text || err.msg || ''}`.trim());
  const plan = x.phase === 'done' && x.plan ? x.plan : null;
  if (plan) {
    if (plan.outcome === 'none') msgs.push('사진에서 보유 종목 줄을 찾지 못함');
    if (plan.outcome === 'mismatch') msgs.push('사진 속 종목이 이 계좌 종목과 하나도 맞지 않음');
    for (const r of plan.rows || []) {
      if (KIND_TEXT[r.kind]) msgs.push(`${KIND_TEXT[r.kind]}: ${r.name || r.code || ''}${r.note ? ` — ${r.note}` : ''}`);
    }
    if (viaOcr) for (const name of visibleUnseen(plan.rows, x.photos || [])) msgs.push(`사진에 이름이 보이는데 읽지 못함(그대로 둠): ${name}`);
  }
  if (x.phase === 'done') {
    for (const s of x.skipped || []) msgs.push(`읽지 못한 줄: ${s.line} — ${s.reason}`);
    for (const [name, why] of x.bad || []) msgs.push(`확인 필요: ${name}${why ? ` — ${why}` : ''}`);
    for (const [line, why] of x.trades || []) msgs.push(`매매 넣지 못함: ${line} — ${why}`);
    if (n0(x.unknown) > 0) msgs.push(`어떤 화면인지 알아보지 못한 사진 ${n0(x.unknown)}장`);
  }
  if (!msgs.length) return null;
  const rows = plan ? (plan.rows || []).map((r: any) => [
    r.unseen ? 'unseen' : String(r.kind || ''), String(r.name || ''), String(r.code || ''),
    n0(r.before && r.before.qty), n0(r.after && r.after.qty), String(r.note || ''),
  ]) : [];
  return {
    v: 1,
    win: 'holdings',
    path,
    model: String(x.model || ''),
    acct: { name: String(x.acct?.name || ''), type: String(x.acct?.type || ''), usd: !!x.acct?.usd },
    host: String(x.host || ''),
    msgs: msgs.map(maskAcct),
    err: err ? { code: String(err.code || ''), msg: maskAcct(err.text || err.msg || '') } : null,
    plan: plan ? { outcome: String(plan.outcome || ''), rows } : null,
    skipped: (x.skipped || []).map(s => [maskAcct(s.line), String(s.reason || '')]),
    bad: (x.bad || []).map(([a, b]) => [String(a || ''), String(b || '')]),
    unknown: n0(x.unknown),
    text: maskAcct(String(x.text || '').slice(0, 20_000)),
    items: (x.items || []).slice(0, 120).map((it: any) => [String(it?.name || ''), String(it?.code || ''), n0(it?.quantity), n0(it?.investAmount)]),
    photos: (x.photos || []).slice(0, PHOTOS_MAX).map(p => ({
      w: Math.round(n0(p.w)), h: Math.round(n0(p.h)), shot: String(p.shot || ''),
      lines: (p.lines || []).slice(0, LINES_MAX).map((l: any) => (Array.isArray(l)
        ? [maskAcct(l[0]), n0(l[1]), n0(l[2]), n0(l[3]), n0(l[4]), n0(l[5])]
        : [maskAcct(l && l.text), n0(l && l.conf), n0(l && l.x0), n0(l && l.y0), n0(l && l.x1), n0(l && l.y1)])),
    })),
  };
}

// 서버에 남기기 — 실패해도 창의 일은 그대로(기다리지 않는다) · 결과 'ok' | 'day'(하루 한도) | 'fail'
export async function sendOcrIssue(issue: any): Promise<'ok' | 'day' | 'fail'> {
  try {
    const res = await fetch('/api/ocr-log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'add', issue }),
      signal: AbortSignal.timeout(12000),
    });
    if (res.status === 429) return 'day';
    return res.ok ? 'ok' : 'fail';
  } catch {
    return 'fail';
  }
}

// ── 관리자 카드 ──
export async function fetchOcrIssues(): Promise<{ items: any[]; keyAt: number } | { error: string }> {
  try {
    const res = await fetch('/api/ocr-log?op=list', { signal: AbortSignal.timeout(12000) });
    if (!res.ok) return { error: res.status === 503 ? '저장소 연결 안 됨' : `HTTP ${res.status}` };
    const j = await res.json();
    return { items: Array.isArray(j.items) ? j.items : [], keyAt: Number(j.keyAt) || 0 };
  } catch {
    return { error: '불러오지 못함' };
  }
}
export async function fetchOcrIssue(id: string): Promise<any | null> {
  try {
    const res = await fetch(`/api/ocr-log?op=get&id=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(12000) });
    if (!res.ok) return null;
    return (await res.json()).rec || null;
  } catch {
    return null;
  }
}
export async function decideOcrIssue(id: string, d: string, note = ''): Promise<string | null> {
  try {
    const res = await fetch('/api/ocr-log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'decide', id, d, note }),
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return null;
    return String((await res.json()).st || '');
  } catch {
    return null;
  }
}

// ── 예약 작업 열쇠(관리자 Drive의 ocr_fix_job.json) — 펀드 기준가 우편함(src/fundFeed.ts)과 같은 방식 ──
export function ocrJobFileStale(data: any, now = Date.now()): boolean {
  if (!data || typeof data !== 'object') return true;
  if (!KEY_RE.test(String(data.key || ''))) return true;
  if (data.site !== OCR_JOB_SITE) return true;
  const at = Number(data.atMs) || 0;
  return !(at > 0 && now - at < OCR_JOB_RENEW_MS && at <= now + 60_000);
}

export async function ensureOcrJobKeyFile(
  io: { load: () => Promise<any>; save: (data: any) => Promise<void> },
  now = Date.now(),
): Promise<'ok' | 'minted' | 'fail'> {
  let cur: any = null;
  try { cur = await io.load(); } catch { return 'fail'; } // 읽기 실패면 덮어쓰지 않는다
  if (!ocrJobFileStale(cur, now)) return 'ok';
  try {
    const res = await fetch('/api/ocr-log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'key' }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return 'fail';
    const j = await res.json();
    if (!KEY_RE.test(String(j?.key || ''))) return 'fail';
    await io.save({
      v: 1,
      key: j.key,
      site: OCR_JOB_SITE,
      atMs: now,
      at: new Date(now).toISOString(),
      note: '사진 인식 실패 분석 예약 작업 전용 열쇠(실패 기록 읽기·분석 결과 적기만). 지우거나 나누지 마세요 — 앱이 20일마다 새로 씁니다.',
    });
    return 'minted';
  } catch {
    return 'fail';
  }
}

// 관리자 카드의 상태 이름
export const OCR_ST_TEXT: Record<string, string> = {
  new: '분석 기다림', analyzed: '분석됨 — 승인 기다림', approved: '승인 — 수정 기다림', held: '보류',
  dismissed: '닫음', fixing: '고치는 중', fixed: '고침', failed: '고치지 못함',
};
export const OCR_KIND_TEXT: Record<string, string> = { program: '앱 수정', photo: '사진 문제', engine: '글자 인식 엔진', none: '고칠 것 없음' };
