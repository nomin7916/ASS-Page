#!/usr/bin/env node
// 세미나 보고서 → 관리자 「노트북 LM 슬라이드」 링크 검증.   실행: npm run verify:seminar
//
// 발단(사용자 2026-12-03): "앞으로 보고서를 작성하면 구글 드라이브에 저장하고 자산관리 사이트와 나의 학습사이트 블로그에
//   세미나 보고서 섹션을 만들어서 … 자산관리 사이트에서 관리자 페이지의 노트북 lm 슬라이드에 작성한 보고서를 링크해 줍니다."
// 구성 ① src/seminarReports.ts(import 0) 직접 import — 이름 읽기·자동으로 더할 것·지우기(숨김)·자리 바꾸기·되살리기
//       ② 배선 — App(읽기 성공 뒤에만 · 관리자 접속 중 안 함 · 사용자 목록은 숨긴 것 빼고) · AdminPage(세미나는 드라이브 원본을 지우지 않음)
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const ok = (label, cond) => { if (cond) { pass++; console.log(`  ✓ ${label}`); } else { fail++; console.log(`  ✗ ${label}`); } };
const eq = (label, a, b) => ok(`${label} (${JSON.stringify(a)} === ${JSON.stringify(b)})`, JSON.stringify(a) === JSON.stringify(b));

console.log('\n── 파트① 로직 (src/seminarReports.ts 직접 import) ──');
let S = null;
try { S = await import(pathToFileURL(join(ROOT, 'src/seminarReports.ts')).href); }
catch (e) { ok(`seminarReports.ts 불러오기 — ${e.message}`, false); }

if (S) {
  const ID = (n) => `file${String(n).padStart(10, '0')}`;
  const files = [
    { id: ID(1), name: '강연보고서_20261203_피지컬AI_첫_무인화_혁명.html', modifiedTime: '2026-12-03T05:00:00Z' },
    { id: ID(2), name: '강연보고서_20261020_반도체_사이클.html' },
    { id: ID(3), name: '분석보고서_20261205_배당_ETF.html' },
    { id: ID(4), name: '증시뉴스보고서_미국장_마감_20261204_0700.html' },
    { id: ID(5), name: '20261204_증시각도기_AI_버블.html' },
    { id: ID(6), name: '메모.txt' },
    { id: ID(7), name: '자유 제목.html', modifiedTime: '2026-11-30T01:00:00Z' },
    { id: 'short', name: '강연보고서_20261210_짧은아이디.html' },
    { id: ID(8), name: '폴더', mimeType: 'application/vnd.google-apps.folder' },
    { id: ID(1), name: '강연보고서_20261203_피지컬AI_첫_무인화_혁명.html' },
  ];
  const reps = S.seminarReportsOf(files);
  eq('읽은 보고서 수(txt·폴더·짧은 id·겹침 뺌)', reps.length, 6);
  eq('최근 날짜 먼저', reps.map(r => r.date), ['20261205', '20261204', '20261204', '20261203', '20261130', '20261020']);
  const lec = reps.find(r => r.fileId === ID(1));
  eq('강연 보고서 이름', [lec.kind, lec.date, lec.title], ['lec', '20261203', '피지컬AI 첫 무인화 혁명']);
  const news = reps.find(r => r.fileId === ID(4));
  eq('증시 뉴스 이름', [news.kind, news.date, news.title], ['news', '20261204', '미국장 마감']);
  eq('영상 요약 · 분석 · 그 밖', [reps.find(r => r.fileId === ID(5)).kind, reps.find(r => r.fileId === ID(3)).kind, reps.find(r => r.fileId === ID(7)).kind], ['yt', 'an', 'etc']);
  eq('그 밖은 고친 날', reps.find(r => r.fileId === ID(7)).date, '20261130');

  eq('<title> 읽기', S.htmlTitleOf('<html><head><title>피지컬 AI, 인류 역사상 첫 무인화 혁명</title></head>'), '피지컬 AI, 인류 역사상 첫 무인화 혁명');
  eq('<title> 문자 풀기', S.htmlTitleOf('<title>A &amp; B</title>'), 'A & B');
  eq('<title> 없음', S.htmlTitleOf('<p>x</p>'), null);

  // 자동으로 더할 것: 강연 · SEMINAR_SINCE 이후 · 목록에 없는 것
  eq('기준 날짜', S.SEMINAR_SINCE, '20261203');
  let links = [{ title: '옛 슬라이드', url: 'https://notebooklm.google.com/x', createdAt: 1000 }];
  let adds = S.seminarAutoAdds(links, reps);
  eq('처음 자동으로 더할 것 = 12/03 강연 하나(12/03 전 강연·분석·뉴스 빼고)', adds.map(r => r.fileId), [ID(1)]);
  const now = 1_800_000_000_000;
  const added = S.seminarNewLinks(adds.map(report => ({ report, title: '피지컬 AI, 인류 역사상 첫 무인화 혁명' })), links, now);
  eq('새 링크', added, [{ title: '[세미나] 피지컬 AI, 인류 역사상 첫 무인화 혁명', fileId: ID(1), createdAt: now, kind: 'seminar' }]);
  links = [...added, ...links];
  eq('다시 로그인하면 더할 것 없음', S.seminarAutoAdds(links, reps).length, 0);

  // createdAt 겹침 방지
  const two = S.seminarNewLinks([{ report: reps[0] }, { report: reps[1] }], [{ title: 'x', createdAt: now }], now);
  ok('createdAt 겹치지 않음', new Set([now, ...two.map(l => l.createdAt)]).size === 3);
  eq('제목이 없으면 파일 이름의 제목', two[0].title, '[세미나] 배당 ETF');

  // 지우기 = 숨김 → 다시 더해지지 않음 · 사용자 목록에서 빠짐
  const removed = S.removeNotebookLink(links, now);
  eq('세미나 지우기 = 숨김 표시', removed.find(l => l.createdAt === now)?.gone, true);
  eq('지운 세미나는 다시 더해지지 않음', S.seminarAutoAdds(removed, reps).length, 0);
  eq('사용자 목록에서 빠짐', S.visibleNotebookLinks(removed).map(l => l.title), ['옛 슬라이드']);
  eq('일반 링크 지우기 = 목록에서 뺌', S.removeNotebookLink(links, 1000).map(l => l.createdAt), [now]);

  // 숨긴 줄을 건너뛰어 자리 바꾸기
  const three = [
    { title: 'A', createdAt: 3 }, { title: 'H', createdAt: 2, kind: 'seminar', gone: true }, { title: 'B', createdAt: 1 },
  ];
  eq('B 위로 = A 와 바꿈(숨긴 줄은 자리 지킴)', S.moveVisibleLink(three, 1, 'up').map(l => l.title), ['B', 'H', 'A']);
  eq('맨 위에서 위로 = 바꾸지 않음', S.moveVisibleLink(three, 3, 'up'), null);
  eq('숨긴 줄 옮기기 = 안 함', S.moveVisibleLink(three, 2, 'down'), null);

  // 관리자 칸에서 더하기 · 되살리기
  const back = S.addSeminarLink(removed, lec, '새 제목', now + 5);
  eq('지운 세미나 다시 추가 = 맨 위 · 숨김 풀림 · 제목 그대로', [back[0].fileId, back[0].gone, back[0].title, back.length], [ID(1), undefined, '[세미나] 피지컬 AI, 인류 역사상 첫 무인화 혁명', 2]);
  ok('이미 있는 세미나 더하기 = 그대로', S.addSeminarLink(links, lec, null, now) === links);
  const old = reps.find(r => r.fileId === ID(2));
  const withOld = S.addSeminarLink(links, old, '반도체 사이클 강연', now + 9);
  eq('옛 강연 추가 = 맨 위 새 링크', [withOld[0].fileId, withOld[0].kind, withOld[0].title, withOld.length], [ID(2), 'seminar', '[세미나] 반도체 사이클 강연', 3]);
}

console.log('\n── 파트② 배선 ──');
const app = read('src/App.tsx');
const admin = read('src/components/AdminPage.tsx');
const drive = read('src/driveStorage.ts');
ok('App: seminarReports 를 import', /from '\.\/seminarReports'/.test(app));
ok('App: listDriveFolderHtml import·정의', /listDriveFolderHtml \} from '\.\/driveStorage'/.test(app) && /export async function listDriveFolderHtml\(/.test(drive));
ok('App: notebookNoticeMessage import', /normalizeHistPeriod, notebookNoticeMessage,\n[\s\S]{0,400}\} from '\.\/utils';/.test(app));
ok('App: 설정을 읽은 뒤(읽기 성공·드라이브 정본)에만 자동 연결 준비', /if \(isAdmin && settingsReadOk && driveSettingsFound && !ADMIN_VIEW_EMAIL\) setSeminarSyncReady\(true\);/.test(app));
ok('App: 관리자 접속(impersonation) 중엔 쓰지 않음', /seminarCanWrite = \(\) => !ADMIN_VIEW_EMAIL && !adminViewingAsRef\.current/.test(app));
ok('App: 자동 연결은 세션에 한 번', /if \(!seminarSyncReady \|\| seminarSyncedRef\.current\) return;\n\s+seminarSyncedRef\.current = true;/.test(app));
ok('App: 기다린 뒤 마지막 목록에 더함(옛 목록으로 덮지 않음)', /const links = nbLatestRef\.current\.links;\n\s+const fresh = /.test(app) && /nbLatestRef\.current\.set\(\[\.\.\.added, \.\.\.links\]\)/.test(app));
ok('App: 공개 공유 확인(/api/study-material)을 거친 것만 더함', /if \(peek\.ok\) ok\.push/.test(app));
ok('App: 사용자 목록은 숨긴 세미나를 뺌', /gatedNotebookLinks = notebookAccess \? visibleNotebookLinks\(notebookLinks\) : \[\]/.test(app));
ok('App: AdminPage 에 세미나 목록·더하기 전달', /onSeminarList=\{handleSeminarList\} onSeminarAdd=\{handleSeminarAdd\}/.test(app));
ok('AdminPage: 세미나는 드라이브 원본을 지우지 않음', /target\?\.fileId && target\.kind !== 'seminar' && onDeleteStudyMaterialFile/.test(admin));
ok('AdminPage: 지우기 = removeNotebookLink(세미나 숨김)', /onSetNotebookLinks\(removeNotebookLink\(notebookLinks, createdAt\)\)/.test(admin));
ok('AdminPage: 목록·자리 바꾸기는 보이는 줄로', /visibleNotebookLinks\(notebookLinks\)\.map\(\(link, i, shown\)/.test(admin) && /moveVisibleLink\(notebookLinks, createdAt, direction\)/.test(admin));
ok('AdminPage: seminarReports import', /from '\.\.\/seminarReports'/.test(admin));
ok('seminarReports.ts: import 0', !/^import /m.test(read('src/seminarReports.ts')));

console.log(`\n${fail === 0 ? '✅' : '❌'} verify:seminar — 통과 ${pass} · 실패 ${fail}`);
process.exit(fail === 0 ? 0 : 1);
