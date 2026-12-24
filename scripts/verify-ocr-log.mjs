#!/usr/bin/env node
// verify:ocr-log — 사진 인식 실패 기록 → 매일 분석 → 승인 → 수정(2026-12-16 사용자 요청, api/_ocrLog.ts 머리 주석 · docs/ocr-fix-task/TASK.md)
//
// 막는 것: 사진 맞추기에서 종목을 못 읽었을 때 그 실패가 남지 않는 것 · 실패 기록에 사진·계좌번호가 섞이는 것 ·
//          예약 작업이 승인 없이 고치는 것 · 열쇠가 Redis에 그대로 남는 것.
//   파트① 실제 처리부(api/ocr-log.ts · api/ocr-job.ts)를 직접 import해 가짜 구글·승인 스크립트·Redis로 끝까지 —
//          남기기(관리자만) → 목록 → 열쇠 → 예약 작업 목록 → 분석 적기 → 승인 → 수정 시작 → 마침 · 상태 옮김 규칙 · 하루 한도.
//   파트② src/ocrLog.ts(앱 쪽) — 계좌번호 가리기 · 사진에 보이는데 못 읽은 종목 · 남길 기록 만들기 · 열쇠 파일 판정·만들기.
//   파트③ 소스 가드 — 기록 효과가 이른 return 앞 · 관리자 본인만 · 사진을 보내지 않음 · App 열쇠 효과 · 관리자 카드 · 작업 지시.
import { readFileSync, existsSync } from 'node:fs';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name}`); } };
const eq = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name}\n      got:  ${g}\n      want: ${w}`); }
};

const SITE = 'https://14ass-page-eea5.vercel.app';
const ADMIN_TOK = 'ya29.admin-token-0123456789abcdef';
const USER_TOK = 'ya29.user-token-0123456789abcdefgh';
const authSrc = read('api/_auth.ts');
const CID = (authSrc.match(/export const CLIENT_ID = '([^']+)'/) || [])[1];

// ── 가짜 바깥 세계 ─────────────────────────────────────────
const store = new Map();
const lists = new Map();
let appTok = ADMIN_TOK;
let H = null;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u.startsWith('https://oauth2.googleapis.com/tokeninfo?access_token=')) {
    const tok = decodeURIComponent(u.split('access_token=')[1]);
    const email = tok === ADMIN_TOK ? 'arui114501@gmail.com' : tok === USER_TOK ? 'user@example.com' : '';
    if (!email) return new Response('{"error":"invalid_token"}', { status: 400 });
    return Response.json({ aud: CID, email, email_verified: 'true', expires_in: '3599' });
  }
  if (u.startsWith('https://script.google.com/')) return Response.json({ status: 'approved' });
  if (u === 'https://redis.example') {
    const [c, ...a] = JSON.parse(init.body);
    const r = (result) => Response.json({ result });
    if (c === 'GET') return r(store.has(a[0]) ? store.get(a[0]) : null);
    if (c === 'SET') { store.set(a[0], String(a[1])); return r('OK'); }
    if (c === 'DEL') { let n = 0; for (const k of a) if (store.delete(k)) n++; return r(n); }
    if (c === 'MGET') return r(a.map(k => (store.has(k) ? store.get(k) : null)));
    if (c === 'INCR') { const n = (Number(store.get(a[0])) || 0) + 1; store.set(a[0], String(n)); return r(n); }
    if (c === 'EXPIRE' || c === 'PEXPIRE') return r(1);
    if (c === 'LPUSH') { const l = lists.get(a[0]) || []; l.unshift(...a.slice(1).map(String)); lists.set(a[0], l); return r(l.length); }
    if (c === 'LTRIM') { const l = lists.get(a[0]) || []; lists.set(a[0], l.slice(Number(a[1]), Number(a[2]) + 1)); return r('OK'); }
    if (c === 'LRANGE') { const l = lists.get(a[0]) || []; return r(l.slice(Number(a[1]), Number(a[2]) + 1)); }
    throw new Error(`가짜 Redis가 모르는 명령 ${c}`);
  }
  if (u.startsWith('/api/ocr-log')) {
    const req = new Request('https://nominfi1.vercel.app' + u, {
      method: init.method || 'GET', body: init.body,
      headers: { 'x-app-token': appTok, 'Content-Type': 'application/json' },
    });
    return H.LOG.default(req);
  }
  throw new Error(`예상 밖 fetch ${u}`);
};

try {
  register('data:text/javascript,' + encodeURIComponent(
    'export async function resolve(s, c, n) { try { return await n(s, c); } catch (e) {' +
    ' if (s.startsWith(".") && s.endsWith(".js")) return n(s.slice(0, -3) + ".ts", c);' +
    ' if (s.startsWith(".") && !/\\.[a-z]+$/.test(s)) return n(s + ".ts", c); throw e; } }'));
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'redis-token-for-test';
  process.env.KIS_APP_SECRET = 'kis-secret-for-test';
  H = {
    LOG: await import(pathToFileURL(join(ROOT, 'api/ocr-log.ts')).href),
    JOB: await import(pathToFileURL(join(ROOT, 'api/ocr-job.ts')).href),
    L: await import(pathToFileURL(join(ROOT, 'api/_ocrLog.ts')).href),
    C: await import(pathToFileURL(join(ROOT, 'src/ocrLog.ts')).href),
  };
} catch (e) {
  const unsupported = e && (e.code === 'ERR_UNKNOWN_FILE_EXTENSION' || /Unknown file extension|register/.test(String(e.message)));
  if (unsupported) console.log('  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 파트①②를 건너뜁니다.');
  else { fail++; console.log(`  ✗ 처리부를 불러오지 못했습니다 — ${e && (e.code || e.message)}`); }
  H = null;
}

const log = (method, { tok = ADMIN_TOK, body, q = '' } = {}) => H.LOG.default(new Request(
  `https://nominfi1.vercel.app/api/ocr-log${q}`,
  { method, headers: { 'x-app-token': tok, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }));
const job = (method, op, { key, body, q = '' } = {}) => {
  const h = {};
  if (key) h['x-job-key'] = key;
  if (body !== undefined) h['content-type'] = 'application/json';
  return H.JOB.default(new Request(`${SITE}/api/ocr-job?op=${op}${q}`,
    { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }));
};
const J = async (res) => ({ s: res.status, j: await res.json().catch(() => ({})) });

// 실제 사용자 상황(2026-12-16) — 잘라 찍은 M-STOCK 한 줄 사진 → 프로그램이 잔고 표를 못 찾아 AI로
const PHOTO_LINES = [
  { text: '국내주스 국낸준식 국내주식 광식 홈', conf: 0.61, x0: 0.02, y0: 0.01, x1: 0.95, y1: 0.04 },
  { text: 'TIGER 미국S&P500', conf: 0.97, x0: 0.05, y0: 0.40, x1: 0.48, y1: 0.43 },
  { text: '12', conf: 0.95, x0: 0.62, y0: 0.40, x1: 0.68, y1: 0.43 },
  { text: '계좌 010-8797-1417-6 [ISA]', conf: 0.9, x0: 0.05, y0: 0.08, x1: 0.6, y1: 0.1 },
  { text: '2026-12-16 10:23', conf: 0.9, x0: 0.6, y0: 0.08, x1: 0.95, y1: 0.1 },
];

if (H) {
  const { L, C } = H;
  console.log('\n[파트②] src/ocrLog.ts — 앱 쪽 순수 함수');
  eq('계좌번호 — 끝 두 묶음만 남김', C.maskAcct('계좌 010-8797-1417-6 [ISA]'), '계좌 ***-****-1417-6 [ISA]');
  eq('날짜·시각은 그대로', C.maskAcct('2026-12-16 10:23'), '2026-12-16 10:23');
  eq('붙은 숫자 10자 넘음 → 끝 4자만', C.maskAcct('번호 12345678901'), '번호 *******8901');
  eq('금액(쉼표)은 그대로', C.maskAcct('매입 1,234,567원'), '매입 1,234,567원');
  eq('OCR_JOB_SITE = api JOB_SITE', C.OCR_JOB_SITE, L.JOB_SITE);
  const rows = [
    { kind: 'keep', unseen: true, name: 'KODEX 200', code: '069500', before: { qty: 10 }, after: { qty: 10 } },
    { kind: 'keep', unseen: true, name: 'TIGER 미국S&P500', code: '360750', before: { qty: 12 }, after: { qty: 12 } },
    { kind: 'same', name: 'ACE 미국배당', code: '402970', before: { qty: 3 }, after: { qty: 3 } },
  ];
  eq('사진에 보이는데 못 읽은 종목 — 이름 앞부분이 글자 인식 결과에 있는 것만', C.visibleUnseen(rows, [{ lines: PHOTO_LINES }]), ['TIGER 미국S&P500']);
  eq('글자 인식 결과 없음 → 없음', C.visibleUnseen(rows, []), []);

  eq('실패 문구 없음(모두 같음) → 남기지 않음', C.buildOcrIssue({ path: 'ocr', phase: 'done', plan: { outcome: 'same', rows: [rows[2]] } }), null);
  const viaAi = C.buildOcrIssue({ path: 'ocr→ai', phase: 'done', plan: { outcome: 'apply', rows }, photos: [{ lines: PHOTO_LINES, shot: '2026-12-16' }], text: '보유 | 360750 | TIGER 미국S&P500 | 12 | | ', acct: { name: 'ISA 260', type: 'ISA' }, items: [{ name: 'KODEX 200', code: '069500', quantity: 10, investAmount: 350000, purchasePrice: 35000 }] });
  ok('AI로 넘어감 → 문구', viaAi && viaAi.msgs[0].includes('AI 읽기로 넘어감'));
  ok('사진에 보이는데 못 읽은 종목 → 문구', viaAi && viaAi.msgs.some(m => m.includes('사진에 이름이 보이는데 읽지 못함') && m.includes('TIGER 미국S&P500')));
  ok('남긴 글자 인식 결과의 계좌번호는 가려짐', viaAi && viaAi.photos[0].lines.some(l => l[0] === '계좌 ***-****-1417-6 [ISA]') && !JSON.stringify(viaAi).includes('8797-1417'));
  eq('글자 인식 줄 = [글, 확신, x0, y0, x1, y1]', viaAi && viaAi.photos[0].lines[1], ['TIGER 미국S&P500', 0.97, 0.05, 0.4, 0.48, 0.43]);
  eq('계좌 표 행은 이름·코드·수량·투자금액만', viaAi && viaAi.items, [['KODEX 200', '069500', 10, 350000]]);
  eq('계획 줄 — 안 보인 종목은 unseen', viaAi && viaAi.plan.rows.map(r => r[0]), ['unseen', 'unseen', 'same']);
  ok('사진 그림(이미지 데이터)은 들어 있지 않다', viaAi && !/data:image|base64|"b64"|"img"/.test(JSON.stringify(viaAi)));
  const aiKey = C.buildOcrIssue({ path: 'ai', phase: 'error', err: { code: 'needkey', text: '키 없음' } });
  eq('처음부터 AI · 키·한도 오류는 인식 실패가 아니다 → 남기지 않음', aiKey, null);
  const aiBad = C.buildOcrIssue({ path: 'ai', phase: 'error', err: { code: 'gemini', text: 'AI 답을 받지 못함' } });
  ok('처음부터 AI · 그 밖의 오류 → 남김', aiBad && aiBad.msgs[0] === '오류(gemini): AI 답을 받지 못함' && aiBad.err.code === 'gemini');
  const ocrErr = C.buildOcrIssue({ path: 'ocr', phase: 'error', err: { code: 'ocr', text: '글자를 읽지 못했습니다' } });
  ok('프로그램 읽기 오류 → 남김', ocrErr && ocrErr.msgs[0].startsWith('오류(ocr)'));
  const none = C.buildOcrIssue({ path: 'ocr', phase: 'done', plan: { outcome: 'none', rows: [] }, skipped: [{ line: '이상한 줄', reason: '숫자 없음' }], bad: [['KODEX 200', '수량×평균단가가 매입금액과 다름']], unknown: 1 });
  ok('보유 줄 못 찾음 · 읽지 못한 줄 · 확인 필요 · 모르는 사진 → 모두 문구', none && ['보유 종목 줄을 찾지 못함', '읽지 못한 줄: 이상한 줄', '확인 필요: KODEX 200', '알아보지 못한 사진 1장'].every(t => none.msgs.some(m => m.includes(t))));
  const pick = C.buildOcrIssue({ path: 'ocr', phase: 'done', plan: { outcome: 'apply', rows: [{ kind: 'pick', name: 'RISE 미국나스닥' }, { kind: 'bad', name: 'ACE 미국배당', note: '수량 못 믿음' }] } });
  ok('골라 주세요 · 넣지 않음 → 문구', pick && pick.msgs.some(m => m.startsWith('골라 주세요')) && pick.msgs.some(m => m.startsWith('넣지 않음') && m.includes('수량 못 믿음')));

  const DAY = 86_400_000, NOW = Date.parse('2026-12-16T03:00:00Z');
  const goodFile = { v: 1, key: 'A'.repeat(43), site: SITE, atMs: NOW - 2 * DAY };
  eq('열쇠 파일 — 멀쩡함', C.ocrJobFileStale(goodFile, NOW), false);
  eq('열쇠 파일 — 없음·모양·사이트·20일', [C.ocrJobFileStale(null, NOW), C.ocrJobFileStale({ ...goodFile, key: 'x' }, NOW), C.ocrJobFileStale({ ...goodFile, site: 'https://nominfi1.vercel.app' }, NOW), C.ocrJobFileStale({ ...goodFile, atMs: NOW - 21 * DAY }, NOW)], [true, true, true, true]);

  console.log('\n[파트①] 처리부 끝까지 (가짜 구글·Redis)');
  eq('토큰 없음 → 401', (await J(await log('GET', { tok: '', q: '?op=list' }))).s, 401);
  eq('승인 사용자(관리자 아님) → 403', (await J(await log('GET', { tok: USER_TOK, q: '?op=list' }))).s, 403);
  eq('사용자가 남기기 → 403', (await J(await log('POST', { tok: USER_TOK, body: { op: 'add', issue: viaAi } }))).s, 403);
  eq('빈 기록 → 400', (await J(await log('POST', { body: { op: 'add', issue: { msgs: [] } } }))).s, 400);
  const add1 = await J(await log('POST', { body: { op: 'add', issue: { ...viaAi, img: 'data:image/jpeg;base64,AAAA' } } }));
  ok('관리자 남기기 → ok · id', add1.s === 200 && L.ID_RE.test(add1.j.id));
  const id1 = add1.j.id;
  const stored = store.get(`ocl:i:${id1}`) || '';
  ok('저장된 기록에 모르는 칸(사진 그림)은 없다', stored && !stored.includes('data:image'));
  ok('저장된 기록에 실패 문구·글자 인식 줄은 있다', stored.includes('사진에 이름이 보이는데 읽지 못함') && stored.includes('TIGER 미국S&P500'));

  // 앱의 sendOcrIssue(같은 출처 /api/ocr-log)로 하나 더
  eq('앱 sendOcrIssue → ok', await C.sendOcrIssue(none), 'ok');
  const lst = await J(await log('GET', { q: '?op=list' }));
  eq('목록 — 최근 것이 위 · 상태 new', lst.j.items.map(x => x.st), ['new', 'new']);
  ok('목록 요약에 계좌 이름 · 문구', lst.j.items[1].acct === 'ISA 260' && lst.j.items[1].msgs.length > 0 && lst.j.items[1].lines === PHOTO_LINES.length);
  const listed = await C.fetchOcrIssues();
  ok('앱 fetchOcrIssues → 2건 · 열쇠 없음', listed.items && listed.items.length === 2 && listed.keyAt === 0);

  // 열쇠
  eq('열쇠 — 사용자 → 403', (await J(await log('POST', { tok: USER_TOK, body: { op: 'key' } }))).s, 403);
  let saved = null;
  const minted = await C.ensureOcrJobKeyFile({ load: async () => null, save: async (d) => { saved = d; } });
  eq('앱이 열쇠 파일을 만든다', minted, 'minted');
  const key1 = saved && saved.key;
  ok('열쇠 파일 — 43자 · 사이트 · 시각 · 안내', L.KEY_RE.test(key1 || '') && saved.site === SITE && saved.atMs > 0 && /지우거나 나누지/.test(saved.note));
  ok('Redis에는 열쇠가 그대로 없다(해시만)', ![...store.values()].some(v => String(v).includes(key1)));
  eq('멀쩡한 파일이면 새로 만들지 않는다', await C.ensureOcrJobKeyFile({ load: async () => saved, save: async () => { throw new Error('x'); } }), 'ok');
  eq('파일을 읽지 못하면 덮어쓰지 않는다', await C.ensureOcrJobKeyFile({ load: async () => { throw new Error('drive'); }, save: async () => { throw new Error('x'); } }), 'fail');

  // 예약 작업 쪽
  eq('job — 열쇠 없음 → 401', (await J(await job('GET', 'list'))).s, 401);
  eq('job — 틀린 열쇠 → 401', (await J(await job('GET', 'list', { key: 'B'.repeat(43) }))).s, 401);
  const jl = await J(await job('GET', 'list', { key: key1 }));
  eq('job 목록 — 할 일 2건(new)', jl.j.todo.map(x => x.st), ['new', 'new']);
  const jg = await J(await job('GET', 'get', { key: key1, q: `&id=${id1}` }));
  ok('job 기록 하나 — 글자 인식 줄 · 계획 · 계좌 표 행', jg.s === 200 && jg.j.rec.issue.photos[0].lines.length === PHOTO_LINES.length && jg.j.rec.issue.plan.rows.length === 3 && jg.j.rec.issue.items.length === 1);
  eq('job 수정 시작 — 승인 전 → 409', (await J(await job('POST', 'fixing', { key: key1, body: { id: id1 } }))).s, 409);
  eq('job 분석 — 종류 모름 → 400', (await J(await job('POST', 'report', { key: key1, body: { id: id1, report: { kind: 'x', summary: 's' } } }))).s, 400);
  const rep = { kind: 'program', summary: '잘라 찍은 한 줄 사진은 머리줄이 없어 잔고 표로 못 봄', cause: 'parseOcrHoldings가 머리줄을 찾지 못하면 빈 결과', fix: '머리줄 없는 한 줄도 이름+수량 칸으로 읽기', files: ['src/tradeOcr.ts'], test: 'verify:trade-ocr에 고정본 추가', risk: '다른 화면의 숫자 줄을 종목으로 볼 수 있음' };
  eq('job 분석 적기 → analyzed', (await J(await job('POST', 'report', { key: key1, body: { id: id1, report: rep } }))).j, { ok: true, st: 'analyzed' });
  eq('분석 뒤 할 일에서 빠짐(승인 기다림)', (await J(await job('GET', 'list', { key: key1 }))).j.todo.map(x => x.id).includes(id1), false);

  // 관리자 승인
  eq('관리자 — 모르는 결정 → 400', (await J(await log('POST', { body: { op: 'decide', id: id1, d: 'go' } }))).s, 400);
  eq('앱 decideOcrIssue 승인 → approved', await C.decideOcrIssue(id1, 'approve', '한 줄 사진도 읽게'), 'approved');
  const jl2 = await J(await job('GET', 'list', { key: key1 }));
  ok('승인한 건은 다시 할 일(approved)', jl2.j.todo.some(x => x.id === id1 && x.st === 'approved'));
  const rec2 = await C.fetchOcrIssue(id1);
  ok('기록에 관리자 메모 · 분석 남음', rec2 && rec2.decide.note === '한 줄 사진도 읽게' && rec2.report.kind === 'program');
  eq('job 수정 시작 → fixing', (await J(await job('POST', 'fixing', { key: key1, body: { id: id1 } }))).j.st, 'fixing');
  eq('수정 중에는 닫기 → 409', (await J(await log('POST', { body: { op: 'decide', id: id1, d: 'dismiss' } }))).s, 409);
  eq('job 마침 — 커밋 모양 틀림 → 400', (await J(await job('POST', 'done', { key: key1, body: { id: id1, commit: 'main' } }))).s, 400);
  eq('job 마침 → fixed', (await J(await job('POST', 'done', { key: key1, body: { id: id1, commit: 'f6fc02a', note: 'verify:trade-ocr #X1' } }))).j.st, 'fixed');
  const rec3 = await C.fetchOcrIssue(id1);
  ok('기록 — 커밋 · 상태 지나온 길', rec3 && rec3.done.ok && rec3.done.commit === 'f6fc02a' && rec3.hist.map(h => h[1]).join('>') === 'new>analyzed>approved>fixing>fixed');
  eq('고친 뒤 다시 승인 → 409', (await J(await log('POST', { body: { op: 'decide', id: id1, d: 'approve' } }))).s, 409);
  eq('다시 분석(again) → new', await C.decideOcrIssue(id1, 'again', '아직 안 됨'), 'new');

  // 분석 없이 승인은 안 된다 · 보류 · 실패 뒤 다시 승인
  const id2 = lst.j.items[0].id;
  eq('분석 전 승인 → 409', (await J(await log('POST', { body: { op: 'decide', id: id2, d: 'approve' } }))).s, 409);
  await job('POST', 'report', { key: key1, body: { id: id2, report: { kind: 'photo', summary: '사진이 흐림' } } });
  eq('보류 → held', await C.decideOcrIssue(id2, 'hold', ''), 'held');
  eq('보류 뒤 승인 → approved', await C.decideOcrIssue(id2, 'approve', ''), 'approved');
  eq('job 실패 → failed', (await J(await job('POST', 'fail', { key: key1, body: { id: id2, note: 'gate 실패' } }))).j.st, 'failed');
  eq('실패 뒤 승인 → approved', await C.decideOcrIssue(id2, 'approve', ''), 'approved');
  eq('없는 기록 → 404', (await J(await job('POST', 'report', { key: key1, body: { id: 'ocaaaaaaaaaaaa', report: rep } }))).s, 404);

  // 하루 한도
  let last = 0;
  for (let i = 0; i < L.DAY_MAX + 2; i++) last = (await log('POST', { body: { op: 'add', issue: none } })).status;
  eq(`하루 ${L.DAY_MAX}건 넘으면 429`, last, 429);
  eq('앱 sendOcrIssue — 하루 한도면 day', await C.sendOcrIssue(none), 'day');
  ok(`목록은 ${L.LIST_MAX}건까지`, (lists.get('ocl:list') || []).length <= L.LIST_MAX);

  // 상태 옮김 규칙(순수)
  eq('nextStatus — report: approved에서는 안 됨', L.nextStatus('approved', 'report'), null);
  eq('nextStatus — done: analyzed에서는 안 됨(승인 없이 고치지 않는다)', L.nextStatus('analyzed', 'done'), null);
  eq('nextStatus — fixing: approved만', [L.nextStatus('approved', 'fixing'), L.nextStatus('new', 'fixing'), L.nextStatus('held', 'fixing')], ['fixing', null, null]);
}

console.log('\n[파트③] 소스 가드');
const hps = read('src/components/HoldingsPhotoSync.tsx');
const early = hps.indexOf('if (!open) return null;');
const effAt = hps.indexOf('const issue = buildOcrIssue(');
ok('사진 맞추기 창 — 기록 효과가 이른 return 앞(훅 차례)', effAt > 0 && early > effAt);
ok('사진 맞추기 창 — 관리자 본인만(관리자 접속 중 아님) · 이 앱의 화면을 찍은 사진(run.own)은 남기지 않음', /!isAdmin \|\| viewingAs \|\| run\.own\) return;/.test(hps));
ok('사진 맞추기 창 — 시도마다 한 번(logged)', /ctx\.logged = true;/.test(hps) && /logged: false/.test(hps));
ok('사진 맞추기 창 — 글자 인식 결과만 넘김(사진 파일 아님)', /photos\.map\(p => \(\{ lines: p\.lines, shot: p\.shot \}\)\)/.test(hps));
const cli = read('src/ocrLog.ts');
ok('src/ocrLog.ts — import 0(직접 검사)', !/^\s*import\s/m.test(cli));
ok('src/ocrLog.ts — 사진 줄이기·그림 보내기 없음', !/shrinkPhoto|toDataURL|FileReader|base64/.test(cli));
ok('api/_ocrLog.ts — import 0', !/^\s*import\s/m.test(read('api/_ocrLog.ts')));
const app = read('src/App.tsx');
const keyEff = app.slice(app.indexOf('const ocrJobKeyDoneRef'), app.indexOf('const ocrJobKeyDoneRef') + 1400);
ok('App — 열쇠 효과: 관리자 본인 · 관리자 접속 아님 · STATE 로드 뒤', /isRealAdmin \|\| ADMIN_VIEW_EMAIL \|\| divLinksBootFor !== authUser\.email\.toLowerCase\(\)/.test(keyEff));
ok('App — 열쇠는 관리자 Drive ocr_fix_job.json(saveDriveFile)', /DRIVE_FILES\.OCR_FIX_JOB/.test(keyEff) && /saveDriveFile\(/.test(keyEff) && !/saveVersionedBackup/.test(keyEff));
ok('App — ensureOcrJobKeyFile import', /import \{ ensureOcrJobKeyFile \} from '\.\/ocrLog';/.test(app));
ok('driveStorage — OCR_FIX_JOB 파일 이름', /OCR_FIX_JOB:\s+'ocr_fix_job\.json'/.test(read('src/driveStorage.ts')));
const admin = read('src/components/AdminPage.tsx');
ok('관리자 페이지 — 「사진 인식 실패」 카드', /import OcrIssuesCard from '\.\/OcrIssuesCard';/.test(admin) && /<OcrIssuesCard \/>/.test(admin));
const card = read('src/components/OcrIssuesCard.tsx');
ok('카드 — 승인은 분석이 「앱 수정」일 때만', /rp\.kind === 'program'/.test(card) && /decide\('approve'\)/.test(card));
const task = existsSync(join(ROOT, 'docs/ocr-fix-task/TASK.md')) ? read('docs/ocr-fix-task/TASK.md') : '';
ok('작업 지시 — docs/ocr-fix-task/TASK.md', task.length > 0);
ok('작업 지시 — 열쇠 파일 · 분석 적기 · 승인한 것만 고침 · gate · ship', ['ocr_fix_job.json', 'op=report', 'approved', 'npm run gate', 'npm run ship', 'op=done'].every(t => task.includes(t)));
ok('작업 지시 — 열쇠를 출력·커밋하지 않음 · 계좌번호 가림', /열쇠.*(출력|보이지|적지)/.test(task) && /계좌번호/.test(task));

console.log(`\n${fail === 0 ? '✅' : '❌'} verify:ocr-log — 통과 ${pass} · 실패 ${fail}`);
process.exit(fail === 0 ? 0 : 1);
