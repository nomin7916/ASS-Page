#!/usr/bin/env node
// 인트로 영상 검증 — 로그인·PIN 뒤 계좌 로딩 중 재생하는 영상(IntroVideoOverlay)과 진행 막대·키 처리·App 배선.
//   src/introVideo.ts 를 **직접 import**한다(미러 금지). 런타임이 .ts를 못 읽으면 단위 검사만 건너뛴다.
//   사용자 확정(2026-11-02): 영상은 앱 저장소(public/intro)에 둔다 · 로딩이 먼저 끝나도 영상은 끝까지(막대만 '준비 완료') ·
//   Enter/Esc = 영상 닫기(로딩이 남았으면 로딩 팝업) · 좌측 상단 막대 클릭 = 영상 정지 + 대시보드 · 우측 상단 작은 글씨 = 로딩 현황.
import { readFileSync, existsSync, openSync, readSync, closeSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { register } from 'node:module';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; console.log(`  ✓ ${name}`); } else { fail++; console.log(`  ✗ ${name}`); } };
const eq = (name, got, want) => ok(`${name} (got ${JSON.stringify(got)})`, JSON.stringify(got) === JSON.stringify(want));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

let I = null;
try { I = await import(pathToFileURL(join(ROOT, 'src/introVideo.ts')).href); }
catch (e) {
  const unsupported = e && (e.code === 'ERR_UNKNOWN_FILE_EXTENSION' || /Unknown file extension/.test(String(e.message)));
  if (unsupported) console.log('  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 단위 검사를 건너뜁니다.');
  else { fail++; console.log(`  ✗ src/introVideo.ts 를 불러오지 못했습니다 — ${e && (e.code || e.message)}`); }
}

const introSrc = read('src/introVideo.ts');
const videoUrls = [...introSrc.matchAll(/\bsrc:\s*'([^']+)'/g)].map(m => m[1]);

if (I) {
  const { bootProgressRatio: ratio, ratchetProgress: ratchet, introStatusText: status, introKeyAction: key, INTRO_KEY_GRACE_MS: GRACE } = I;

  console.log('\n── 파트⓪ 음량 ──');
  ok(`#V1 재생 음량은 20% 이하(사용자 지시 2026-11-02 — 크면 놀란다) (got ${I.INTRO_VOLUME})`, typeof I.INTRO_VOLUME === 'number' && I.INTRO_VOLUME > 0 && I.INTRO_VOLUME <= 0.2);

  console.log('\n── 파트⓪-2 영상 목록 · 기본 = 최신 · 고르기 버튼(사용자 확정 2026-11-08) ──');
  const { INTRO_VIDEOS: VIDS, INTRO_PICK_MODE: MODE, pickIntroVideo: pick } = I;
  const uniq = (k) => new Set(VIDS.map(v => v[k])).size === VIDS.length;
  const MOVIES = VIDS.filter(v => !v.char);
  ok(`#D1 영상 1편 이상, id·주소·버튼 이름이 모두 다르다 (${VIDS.length}편: ${VIDS.map(v => v.name).join(' · ')})`, VIDS.length >= 1 && uniq('id') && uniq('name') && new Set(MOVIES.map(v => v.src)).size === MOVIES.length);
  ok('#D2 각 항목은 (영상 = 주소 / 로딩 캐릭터 = char, 주소 없음)·이름·버튼 이름·넣은 날(YYYY-MM-DD)·강조색(#rrggbb ×2, "r, g, b")을 갖는다', VIDS.every(v => (v.char ? I.INTRO_CHARS.includes(v.char) && v.src === undefined : /^\/intro\/[\w.-]+\.mp4$/.test(v.src))
    && v.label && typeof v.name === 'string' && v.name.trim().length > 0 && v.name.length <= 8 && /^\d{4}-\d{2}-\d{2}$/.test(v.added)
    && /^#[0-9A-Fa-f]{6}$/.test(v.accent) && /^#[0-9A-Fa-f]{6}$/.test(v.accentTo) && /^\d{1,3}, \d{1,3}, \d{1,3}$/.test(v.accentRgb)));
  ok('#D3 강조색 accentRgb = accent 와 같은 색', VIDS.every(v => v.accentRgb === [1, 3, 5].map(i => parseInt(v.accent.slice(i, i + 2), 16)).join(', ')));
  ok(`#D4 목록은 최신이 맨 앞(넣은 날 내림차순 — 버튼 순서·기본 영상) (${VIDS.map(v => v.added).join(' ≥ ')})`, VIDS.every((v, i) => i === 0 || VIDS[i - 1].added >= v.added));
  eq('#D5 지금 목록: 로딩 캐릭터 부엉이 → 황소 → 거북이(2026-12-16 품격형 시안) → 돈의 역사 1부 → 2부 → 3부(3부작, 2026-11-30 「적용해줘」) → 돈의 역사(단편) → 네온형광 → 빨간색', VIDS.map(v => [v.id, v.name]),
    [['owl', '부엉이'], ['bull', '황소'], ['turtle', '거북이'], ['crane', '학'], ['deer', '사슴'], ['carp', '잉어'], ['money-p1', '돈의 역사 1부'], ['money-p2', '돈의 역사 2부'], ['money-p3', '돈의 역사 3부'], ['money', '돈의 역사'], ['flow', '네온형광'], ['v3', '빨간색']]);
  eq('#D5b 캐릭터 여섯·3부작은 바로 게시(draft 아님) · 3부작은 세로 · 옛 영상 셋(단편·네온·빨강)은 처음엔 미게시(draft)', VIDS.map(v => [v.id, !!v.draft, !!v.portrait]),
    [['owl', false, false], ['bull', false, false], ['turtle', false, false], ['crane', false, false], ['deer', false, false], ['carp', false, false], ['money-p1', false, true], ['money-p2', false, true], ['money-p3', false, true], ['money', true, true], ['flow', true, false], ['v3', true, false]]);
  eq('#D6 로딩 때 처음 트는 방식 = 최신(사용자 확정 — 무작위는 영상이 많아지면)', MODE, 'latest');
  eq('#D7 기본 호출 = 최신(맨 앞)', pick().id, VIDS[0].id);
  eq('#D8 최신 방식은 난수와 무관하게 맨 앞', [pick('latest', () => 0.99).id, pick('latest', () => 0).id], [VIDS[0].id, VIDS[0].id]);
  const L3 = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  eq('#D9 무작위 방식: 난수 구간대로 고른다', [0, 0.34, 0.67, 0.999].map(r => pick('random', () => r, L3).id), ['a', 'b', 'c', 'c']);
  eq('#D10 무작위 방식: 이상한 난수(1·음수·NaN)도 목록 안에서', [1, -0.2, NaN].map(r => pick('random', () => r, L3).id), ['c', 'a', 'a']);
  eq('#D11 모르는 방식 → 최신 · 영상 1편이면 늘 그 영상', [pick('shuffle', () => 0.9, L3).id, pick('random', () => 0.9, [{ id: 'x' }]).id], ['a', 'x']);

  console.log('\n── 파트⓪-3 관리자 인트로 설정(켜기·처음 영상·게시, 2026-11-30) ──');
  const { defaultIntroSettings: dflt, normalizeIntroSettings: norm, liveIntroVideos: liveOf, introForBoot: boot } = I;
  const L = [{ id: 'new', draft: true }, { id: 'a' }, { id: 'b' }, { id: 'c' }];
  eq('#G1 저장한 적 없음 = 켜짐 · 순서대로 · draft 아닌 영상 전부 게시', dflt(L), { on: true, pick: 'sequence', live: ['a', 'b', 'c'], at: 0 });
  eq('#G1b 지금 목록의 기본값 = 기존 영상 전부 게시(새 영상은 draft면 빠진다)', dflt().live, VIDS.filter(v => !v.draft).map(v => v.id));
  eq('#G2 모양이 틀리면 기본값(null·배열·live 없음)', [norm(null, L), norm([1], L), norm({ on: false }, L)].map(x => x.live.join()), ['a,b,c', 'a,b,c', 'a,b,c']);
  eq('#G3 모르는 id는 버리고 목록 순서로', norm({ on: true, pick: 'latest', live: ['zz', 'c', 'new', 'a'], known: ['new', 'a', 'b', 'c'] }, L).live, ['new', 'a', 'c']);
  eq('#G4 pick: random·목록 id는 그대로 · 모르는 값은 최신', ['random', 'b', 'zz', 7].map(p => norm({ live: [], pick: p }, L).pick), ['random', 'b', 'latest', 'latest']);
  eq('#G5 on=false만 꺼짐(빠지면 켜짐) · at 숫자만', [norm({ live: [], on: false }, L).on, norm({ live: [] }, L).on, norm({ live: [], at: 'x' }, L).at, norm({ live: [], at: 5 }, L).at], [false, true, 0, 5]);
  eq('#G6 게시 영상 = 목록 순서', liveOf({ live: ['c', 'a'] }, L).map(v => v.id), ['a', 'c']);
  const S = (o) => ({ on: true, pick: 'latest', live: ['a', 'b', 'c'], at: 0, ...o });
  eq('#G7 꺼짐 → null(인트로 없이 로딩 팝업)', boot(S({ on: false }), () => 0, L), null);
  eq('#G8 게시 영상 없음 → null', boot(S({ live: [] }), () => 0, L), null);
  eq('#G9 최신 = 게시한 것 중 맨 앞(draft는 게시 전엔 안 나온다)', [boot(S(), () => 0.9, L).id, boot(S({ live: ['new', 'b'] }), () => 0.9, L).id], ['a', 'new']);
  eq('#G10 영상 하나를 고르면 그 영상 · 미게시면 최신으로', [boot(S({ pick: 'c' }), () => 0, L).id, boot(S({ pick: 'new' }), () => 0, L).id], ['c', 'a']);
  eq('#G11 무작위 = 게시한 것 안에서만', [0, 0.5, 0.99].map(r => boot(S({ pick: 'random', live: ['b', 'c'] }), () => r, L).id), ['b', 'c', 'c']);
  ok('#G12 설정 기다림 1~5초', I.INTRO_SETTINGS_WAIT_MS >= 1000 && I.INTRO_SETTINGS_WAIT_MS <= 5000);
  const L2 = [{ id: 'p1' }, { id: 'p2', draft: true }, { id: 'flow' }, { id: 'v3' }];
  eq('#G13 known 없는 옛 저장값 → 그 뒤 새 영상은 draft가 아니면 바로 게시(draft는 미게시) · 옛 영상은 저장한 대로', norm({ on: true, pick: 'latest', live: ['flow'] }, L2).live, ['p1', 'flow']);
  eq('#G14 known에 든 영상은 관리자가 끈 대로(새 영상이어도 다시 켜지지 않는다)', norm({ on: true, pick: 'latest', live: ['flow'], known: ['p1', 'p2', 'flow', 'v3'] }, L2).live, ['flow']);
  eq('#G15 「순서대로」 보관', norm({ live: [], pick: 'sequence' }, L).pick, 'sequence');
  const SQ = S({ pick: 'sequence' });
  eq('#G16 순서대로: 처음·다음·끝 다음은 처음·모르는(미게시) 영상 다음은 처음', ['', 'a', 'b', 'c', 'zz', 'new'].map(last => boot(SQ, () => 0.9, L, last).id), ['a', 'b', 'c', 'a', 'a', 'a']);
  eq('#G17 지금 목록·저장한 적 없음 → 캐릭터 여섯·3부작 게시 · 「순서대로」 = 부엉이 → 황소 → 거북이 → 학 → 사슴 → 잉어 → 1부 → 2부 → 3부 → 부엉이',
    ['', 'owl', 'bull', 'turtle', 'crane', 'deer', 'carp', 'money-p1', 'money-p2', 'money-p3'].map(last => boot(dflt(), () => 0, undefined, last).id), ['owl', 'bull', 'turtle', 'crane', 'deer', 'carp', 'money-p1', 'money-p2', 'money-p3', 'owl']);
  eq('#G18 지금 목록·3부작 전에 저장한 설정(known 없음) → 캐릭터·3부작이 저절로 게시 + 저장한 영상 그대로', norm({ on: true, pick: 'latest', live: ['money', 'flow'], at: 1 }).live, ['owl', 'bull', 'turtle', 'crane', 'deer', 'carp', 'money-p1', 'money-p2', 'money-p3', 'money', 'flow']);
  const OLD6 = ['money-p1', 'money-p2', 'money-p3', 'money', 'flow', 'v3'];
  eq('#G19 캐릭터 전에 저장한 설정(known = 영상 6편) → 캐릭터 여섯이 저절로 게시 + 영상은 관리자가 둔 대로', norm({ on: true, pick: 'sequence', live: ['money-p1', 'money-p2', 'money-p3'], known: OLD6, at: 1 }).live, ['owl', 'bull', 'turtle', 'crane', 'deer', 'carp', 'money-p1', 'money-p2', 'money-p3']);
  const OLD9 = ['owl', 'bull', 'turtle', ...OLD6];
  eq('#G22 시안 2만 있을 때 저장한 설정(known = 캐릭터 셋 + 영상 6편, 황소는 미게시) → 학·사슴·잉어만 저절로 게시 · 황소는 꺼진 그대로', norm({ on: true, pick: 'sequence', live: ['owl', 'turtle', 'money-p1'], known: OLD9, at: 1 }).live, ['owl', 'turtle', 'crane', 'deer', 'carp', 'money-p1']);
  const ALLV = VIDS.map(v => v.id);
  eq('#G20 관리자 선택: 캐릭터만 게시 → 「순서대로」는 셋만 차례로 · 하나만(황소) → 늘 황소 · 무작위 → 게시한 것 안에서',
    [['', 'owl', 'turtle'].map(last => boot(norm({ on: true, pick: 'sequence', live: ['owl', 'bull', 'turtle'], known: ALLV }), () => 0, undefined, last).id),
     boot(norm({ on: true, pick: 'bull', live: ['owl', 'bull', 'turtle', 'money-p1'], known: ALLV }), () => 0.9).id,
     [0, 0.5, 0.99].map(r => boot(norm({ on: true, pick: 'random', live: ['owl', 'bull', 'turtle'], known: ALLV }), () => r).id)],
    [['owl', 'bull', 'owl'], 'bull', ['owl', 'bull', 'turtle']]);
  ok('#G21 캐릭터 시간: 최소 1~3초 보이고(번쩍임 방지) · 30~120초가 지나도 로딩이 안 끝나면 로딩 팝업에 넘긴다', I.INTRO_CHAR_MIN_MS >= 1000 && I.INTRO_CHAR_MIN_MS <= 3000 && I.INTRO_CHAR_MAX_MS >= 30000 && I.INTRO_CHAR_MAX_MS <= 120000);

  console.log('\n── 파트① 진행 막대 비율 ──');
  eq('#P1 계좌 로드 시작 = 0', ratio('loading', { done: 0, total: 0 }, 0), 0);
  ok('#P2 계좌 로드는 시간이 지나도 25%를 넘지 않는다', ratio('loading', { done: 0, total: 0 }, 600) <= 0.25 && ratio('loading', { done: 0, total: 0 }, 600) > 0.24);
  ok('#P3 계좌 로드는 시간에 따라 증가', ratio('loading', {}, 1) < ratio('loading', {}, 3) && ratio('loading', {}, 3) < ratio('loading', {}, 9));
  eq('#P4 동기화 시작(total 미정) = 30%', [ratio('hydrated', { done: 0, total: 0 }, 5), ratio('refreshing', { done: 0, total: 0 }, 5), ratio('hydrate-failed', { done: 0, total: 0 }, 5)], [0.3, 0.3, 0.3]);
  eq('#P5 동기화 절반 = 62.5%', ratio('refreshing', { done: 5, total: 10 }, 5), 0.625);
  eq('#P6 동기화 전부(정착 전) = 95%', ratio('hydrated', { done: 10, total: 10 }, 5), 0.95);
  eq('#P7 done > total 이어도 95%에서 멈춘다', ratio('hydrated', { done: 14, total: 10 }, 5), 0.95);
  eq('#P8 정착 = 100%', ratio('settled', { done: 3, total: 10 }, 5), 1);
  ok('#P9 계좌 로드 상한(25%) < 동기화 시작(30%) — 단계가 넘어갈 때 막대가 뒤로 가지 않는다', ratio('loading', {}, 1e6) < ratio('hydrated', { done: 0, total: 0 }, 0));
  eq('#P10 잘못된 값은 0으로', [ratio('loading', {}, NaN), ratio('loading', {}, -5), ratio('refreshing', null, 0)], [0, 0, 0.3]);

  console.log('\n── 파트② 막대는 뒤로 가지 않는다(ratchet) ──');
  eq('#R1 큰 값 유지', ratchet(0.6, 0.3), 0.6);
  eq('#R2 증가는 따라간다', ratchet(0.3, 0.6), 0.6);
  eq('#R3 1을 넘지 않는다', ratchet(0.9, 1.4), 1);
  eq('#R4 NaN·음수 → 0', [ratchet(NaN, NaN), ratchet(0, -1)], [0, 0]);

  console.log('\n── 파트③ 로딩 현황 글씨 — LOADING/READY + 개수(사용자 확정 2026-12-16 — 시안 ③) ──');
  eq('#S1 계좌 로드', status('loading', { done: 0, total: 0 }, false), 'LOADING');
  eq('#S2 동기화 개수', status('refreshing', { done: 3, total: 12 }, false), 'LOADING 3/12');
  eq('#S3 total 미정이면 개수를 감춘다("0/0"은 멈춘 것처럼 보인다)', status('hydrated', { done: 0, total: 0 }, false), 'LOADING');
  eq('#S4 캐시 실패 단계', status('hydrate-failed', { done: 1, total: 4 }, false), 'LOADING 1/4');
  eq('#S5 done > total 은 total로 자른다', status('refreshing', { done: 9, total: 4 }, false), 'LOADING 4/4');
  eq('#S6 정착 = READY', [status('settled', { done: 4, total: 4 }, false), status('settled', { done: 2, total: 4 }, true)], ['READY', 'READY · 일부 종가 미수집']);
  const parts = I.introStatusParts;
  eq('#S7 나눈 값 — 낱말·개수·덧붙임', [parts('refreshing', { done: 3, total: 12 }, false), parts('settled', { done: 2, total: 4 }, true), parts('loading', { done: 0, total: 0 }, false)],
    [{ word: 'LOADING', count: '3/12', note: '' }, { word: 'READY', count: '', note: '일부 종가 미수집' }, { word: 'LOADING', count: '', note: '' }]);
  eq('#S8 문구 = 「좋은 투자는 기다림부터」', I.INTRO_MOTTO, '좋은 투자는 기다림부터');
  {
    const css = I.mottoFlowCss();
    const frames = [...css.matchAll(/@keyframes lmK(\d+)\{0%,([\d.]+)%\{[^}]*\}([\d.]+)%\{color:var\(--lm-hi\)[^}]*\}([\d.]+)%,84%\{color:var\(--lm-gold\)[^}]*\}92%,100%\{color:var\(--lm-dim\)/g)]
      .map(m => ({ i: +m[1], dimTo: +m[2], hi: +m[3], gold: +m[4] }));
    const top = Array.from(I.INTRO_MOTTO).length;
    eq('#S9 글자마다 키프레임 하나(윗줄 + LOADING 7자)', frames.map(f => f.i), Array.from({ length: top + 7 }, (_, i) => i));
    ok('#S10 한 흐름 — 시작 시각이 글자 차례대로 늘고, 윗줄 끝 다음에 한 박자 쉬고 LOADING이 잇는다', frames.every((f, k) => k === 0 || f.dimTo > frames[k - 1].dimTo)
      && Math.abs((frames[top].dimTo - frames[top - 1].dimTo) - 2 * (frames[1].dimTo - frames[0].dimTo)) < 0.05);
    ok('#S11 마지막 글자도 84% 전에 다 켜지고, 모든 글자가 84%~92%에 함께 흐려진다', frames.every(f => f.gold < 84 && f.hi < f.gold));
  }

  console.log('\n── 파트④ Enter·Esc 건너뛰기 ──');
  const after = GRACE + 1;
  eq('#K1 Enter·Esc = skip', [key({ key: 'Enter' }, after), key({ key: 'Escape' }, after)], ['skip', 'skip']);
  eq('#K2 다른 키는 무시', [key({ key: ' ' }, after), key({ key: 'a' }, after), key({ key: 'Tab' }, after)], [null, null, null]);
  eq('#K3 자동 반복(PIN Enter를 누른 채) 무시', key({ key: 'Enter', repeat: true }, after), null);
  eq('#K4 막 뜬 직후 입력 무시', key({ key: 'Enter' }, GRACE - 1), null);
  eq('#K5 한글 조합 중 Enter 무시', key({ key: 'Enter', isComposing: true }, after), null);
  eq('#K6 이벤트 없음·시간 NaN', [key(null, after), key({ key: 'Enter' }, NaN)], [null, null]);
}

console.log('\n── 파트⑤ 영상 파일 ──');
ok(`#F1 영상 주소 6개, 모두 사이트 루트 경로(/intro/…mp4) (${videoUrls.join(' · ')})`, videoUrls.length === 6 && videoUrls.every(u => /^\/intro\/[\w.-]+\.mp4$/.test(u)));
for (const videoUrl of videoUrls) {
  const videoPath = join(ROOT, 'public', videoUrl.slice(1));
  const hasVideo = existsSync(videoPath);
  ok(`#F2 public${videoUrl} 파일이 있다`, hasVideo);
  if (!hasVideo) continue;
  const size = statSync(videoPath).size;
  ok(`#F3 크기 1MB~20MB (${(size / 1048576).toFixed(1)}MB)`, size > 1048576 && size < 20 * 1048576);
  // moov가 mdat보다 앞(faststart) — 뒤에 있으면 브라우저가 파일을 다 받기 전엔 재생을 시작하지 못한다(로딩 대기용이라 치명적).
  const fd = openSync(videoPath, 'r');
  const atoms = [];
  let off = 0;
  const head = Buffer.alloc(16);
  while (off < size && atoms.length < 12) {
    if (readSync(fd, head, 0, 16, off) < 8) break;
    let len = head.readUInt32BE(0);
    const type = head.toString('latin1', 4, 8);
    if (len === 1) len = Number(head.readBigUInt64BE(8));
    if (len < 8) break;
    atoms.push(type);
    off += len;
  }
  closeSync(fd);
  ok(`#F4 mp4 머리 = ftyp (${atoms.join(',')})`, atoms[0] === 'ftyp');
  ok('#F5 moov가 mdat보다 앞(faststart — 받는 즉시 재생)', atoms.includes('moov') && atoms.includes('mdat') && atoms.indexOf('moov') < atoms.indexOf('mdat'));
}

console.log('\n── 파트⑥ 화면(IntroVideoOverlay) ──');
const comp = stripComments(read('src/components/IntroVideoOverlay.tsx'));
ok('#C1 introVideo.ts에서 막대·글씨·키 함수를 import', /import\s*\{[^}]*bootProgressRatio[^}]*\}\s*from\s*'\.\.\/introVideo'/.test(comp)
  && /import\s*\{[^}]*introKeyAction[^}]*\}\s*from\s*'\.\.\/introVideo'/.test(comp)
  && /import\s*\{[^}]*introStatusText[^}]*\}\s*from\s*'\.\.\/introVideo'/.test(comp)
  && /import\s*\{[^}]*ratchetProgress[^}]*\}\s*from\s*'\.\.\/introVideo'/.test(comp));
ok('#C2 Enter·Esc는 캡처 단계 window keydown — 아래 앱 단축키로 새지 않게', /addEventListener\('keydown',\s*onKey,\s*true\)/.test(comp) && /removeEventListener\('keydown',\s*onKey,\s*true\)/.test(comp) && /stopPropagation\(\)/.test(comp));
ok('#C3 영상 끝·오류 → 닫기(검은 화면 방치 금지)', /onEnded=\{\(\)\s*=>\s*finish\('close'\)\}/.test(comp) && /onError=\{\(\)\s*=>\s*finish\('close'\)\}/.test(comp));
ok('#C4 시작 제한 시간 안에 재생이 안 되면 닫기', /INTRO_START_TIMEOUT_MS/.test(comp) && /startedRef\.current\s*=\s*true/.test(comp));
ok('#C5 자동 재생이 막히면 소리 끄고 다시 시도', /v\.muted\s*=\s*true/.test(comp) && /v\.play\(\)\.catch/.test(comp));
ok('#C6 막대 클릭 = finish(\'dashboard\') → onSkipToDashboard', /onClick=\{\(\)\s*=>\s*finish\('dashboard'\)\}/.test(comp) && /onSkipToDashboard/.test(comp));
ok('#C1b 캐릭터 화면 글씨 = LoadingMotto(introStatusParts의 낱말) · 정착하면 멈춘 금빛', /import LoadingMotto from '\.\/LoadingMotto'/.test(comp) && /<LoadingMotto word=\{parts\.word\} done=\{ready\} \/>/.test(comp) && /const parts = introStatusParts\(histPhase, histProgress, histPartial\)/.test(comp));
ok('#C7 막대(+영상 고르기)는 좌측 상단 한 묶음, 로딩 현황 글씨는 우측 상단', /className="absolute flex flex-col[^"]*" style=\{\{ top: 16, left: 16,/.test(comp) && /top:\s*16,\s*right:\s*16/.test(comp));
ok('#C8 모바일 인라인 재생(playsInline)', /\bplaysInline\b/.test(comp));
ok('#C9 벨 알림·브라우저 저장소 없음(알림 최소화·다중 계정 정책)', !/\bnotify\s*\(/.test(comp) && !/localStorage|sessionStorage/.test(comp));
ok('#C10 한 번만 닫힌다(closedRef)', /if\s*\(closedRef\.current\)\s*return;/.test(comp));
ok('#C11 음량(INTRO_VOLUME)을 import해 첫 play() 전에 건다', /import\s*\{[^}]*\bINTRO_VOLUME\b[^}]*\}\s*from\s*'\.\.\/introVideo'/.test(comp)
  && /v\.volume\s*=\s*INTRO_VOLUME;\s*v\.play\(\)/.test(comp));
ok('#C12 처음 영상 = 관리자 설정(loadIntroSettings → introForBoot · 순서대로는 지난번 튼 영상 다음, 튼 영상을 남김) · 없으면 바로 닫기 · 주소는 그 상태에서',
  /import\s*\{[^}]*\bINTRO_VIDEOS\b[^}]*\bintroForBoot\b[^}]*\bliveIntroVideos\b[^}]*\}\s*from\s*'\.\.\/introVideo'/.test(comp)
  && /const \[video, setVideo\] = useState\(null\);/.test(comp)
  && /import \{ loadIntroSettings, readLastIntro, writeLastIntro \} from '\.\.\/introSettingsApi';/.test(comp.replace(/import \{ loadIntroSettings \} from '\.\.\/introSettingsApi';/, ''))
  && /loadIntroSettings\(\)\.then\(\(\{ settings \}\) => \{\s*if \(!alive \|\| closedRef\.current\) return;\s*const first = introForBoot\(settings, Math\.random, INTRO_VIDEOS, readLastIntro\(\)\);\s*if \(!first\) \{ finish\('close'\); return; \}\s*writeLastIntro\(first\.id\);\s*setChoices\(liveIntroVideos\(settings\)\);\s*setVideo\(first\);/.test(comp)
  && /\{video && !video\.char && \(\s*<video[\s\S]*?src=\{video\.src\}/.test(comp) && !/pickIntroVideo/.test(comp));
ok('#C13 강조색은 고른 영상 것(정해지기 전엔 중립색 · 코랄 고정값이 남아 있지 않다)', /const acc = video \|\| WAIT_ACCENT;/.test(comp) && /acc\.accent\b/.test(comp) && /acc\.accentTo\b/.test(comp) && /acc\.accentRgb\b/.test(comp)
  && !/#FF494D|#FF7A6B|255,\s*73,\s*77/i.test(comp));
const playFx = comp.match(/useEffect\(\(\) => \{([\s\S]*?)\n  \}, \[video\?\.src\]\);/);
ok('#C14 영상이 정해지거나 바뀌면(video.src) 그 영상을 처음부터 튼다 — 음량·자동 재생 막힘·시작 제한 시간도 같은 곳', !!playFx
  && /if \(!video \|\| !v \|\| closedRef\.current\) return;/.test(playFx[1])
  && /v\.volume\s*=\s*INTRO_VOLUME;\s*v\.play\(\)/.test(playFx[1]) && /v\.muted\s*=\s*true/.test(playFx[1])
  && /setTimeout\(\(\) => \{ if \(alive && !startedRef\.current\) finish\('close'\); \}, INTRO_START_TIMEOUT_MS\)/.test(playFx[1])
  && /return \(\) => \{ alive = false; clearTimeout\(startTimer\); \};/.test(playFx[1]));
const leftCol = comp.slice(comp.indexOf('top: 16, left: 16'), comp.indexOf('top: 16, right: 16'));
ok('#C15 영상 고르기 버튼: 좌측 묶음 안 · 진행 막대 아래 · 게시한 영상 수만큼(2편 이상일 때) · 라디오 + 이름 · 고르면 chooseVideo',
  leftCol.indexOf("finish('dashboard')") > -1 && leftCol.indexOf('role="radiogroup"') > leftCol.indexOf("finish('dashboard')")
  && /\{video && choices\.length > 1 && \(/.test(leftCol) && /choices\.map\(v => \{/.test(leftCol)
  && /role="radio"/.test(leftCol) && /aria-checked=\{on\}/.test(leftCol) && /onClick=\{\(\) => chooseVideo\(v\)\}/.test(leftCol) && /\{v\.name\}/.test(leftCol));
const chooseDef = comp.match(/const chooseVideo = \(next\) => \{([\s\S]*?)\n  \};/);
ok('#C16 chooseVideo: 닫힌 뒤·영상 전·같은 영상은 무시, 아니면 setVideo', !!chooseDef && /if \(closedRef\.current \|\| !video \|\| next\.id === video\.id\) return;/.test(chooseDef[1]) && /setVideo\(next\)/.test(chooseDef[1]));

const charFx = comp.match(/useEffect\(\(\) => \{([\s\S]*?)\n  \}, \[video\?\.char, histPhase\]\);/);
ok('#C18 로딩 캐릭터: 영상 대신 가운데 캐릭터(IntroCharacter) + 로딩 문구(LoadingMotto)·막대(클릭 = 대시보드) · 소리·우측 글씨·좌측 막대 없음',
  /import IntroCharacter, \{ CHAR_COLORS \} from '\.\/IntroCharacter';/.test(comp) && /const isChar = !!video\?\.char;/.test(comp)
  && /\{isChar && \([\s\S]*?<IntroCharacter kind=\{video\.char\}[\s\S]*?onClick=\{\(\) => finish\('dashboard'\)\}[\s\S]*?<LoadingMotto word=\{parts\.word\}[\s\S]*?width: `\$\{pct\}%`/.test(comp)
  && /\{!isChar && <button\s+type="button"\s+onClick=\{\(\) => finish\('dashboard'\)\}/.test(comp) && /\{!isChar && <div\s+className="absolute font-mono/.test(comp)
  && /backgroundColor: isChar \? CHAR_COLORS\.bg : C\.bg/.test(comp));
ok('#C19 로딩 캐릭터는 로딩이 끝나면(settled) 최소 시간 뒤 스스로 닫혀 대시보드 · 너무 오래면 닫고 로딩 팝업(영상 쪽 동작은 그대로)', !!charFx
  && /if \(!video\?\.char \|\| closedRef\.current\) return;/.test(charFx[1])
  && /if \(histPhase === 'settled'\) \{[\s\S]*?setLeaving\(true\); setTimeout\(\(\) => finish\('dashboard'\), 400\);[\s\S]*?INTRO_CHAR_MIN_MS - since/.test(charFx[1])
  && /const cap = setTimeout\(\(\) => finish\('close'\), Math\.max\(0, INTRO_CHAR_MAX_MS - since\)\);/.test(charFx[1])
  && /animation: leaving \? 'introFadeOut/.test(comp));

ok('#C17 세로 영상(portrait)은 넓은 화면 양옆에 강조색 빛 바탕 · 영상 바탕은 투명', /backgroundImage: video\?\.portrait \? `radial-gradient\(/.test(comp) && /backgroundColor: video\.portrait \? 'transparent' : C\.bg/.test(comp));

console.log('\n── 파트⑦ App 배선 ──');
const app = stripComments(read('src/App.tsx'));
ok('#A1 IntroVideoOverlay import + 사용', /import IntroVideoOverlay from '\.\/components\/IntroVideoOverlay'/.test(app) && /<IntroVideoOverlay[\s>]/.test(app));
ok('#A2 영상 재생 중엔 가운데 로딩 팝업 숨김', /<LoadingOverlay\s+visible=\{isInitialLoading && !introPlaying\}/.test(app));
const startDef = app.match(/const startIntroOnce = \(\) => \{([\s\S]*?)\n  \};/);
ok('#A3 startIntroOnce = 페이지당 한 번 + 관리자 접속 제외', !!startDef && /introShownRef\.current \|\| adminViewingAsRef\.current/.test(startDef[1]) && /introShownRef\.current = true/.test(startDef[1]));
const startCalls = (app.match(/startIntroOnce\(\);/g) || []).length;
ok(`#A4 isInitialLoading을 켜는 두 곳(일반 로그인·부팅 effect)에서 함께 켠다 (${startCalls}곳)`, startCalls === 2
  && /setIsInitialLoading\(true\);\s*startIntroOnce\(\);\s*setDriveLoadReady\(true\);/.test(app)
  && /setIsInitialLoading\(true\);\s*startIntroOnce\(\);\s*const token = authUser\.token;/.test(app));
const imp = app.match(/if \(adminViewUserCtx && email\.toLowerCase\(\)[\s\S]*?return;\s*\}/);
ok('#A5 관리자 접속(impersonation) 진입 블록은 영상을 켜지 않는다', !!imp && !/startIntroOnce|setIntroPlaying\(true\)/.test(imp[0]) && /adminViewingAsRef\.current = email/.test(imp[0]));
ok('#A6 영상 닫기(Enter·Esc·끝) = 영상만 닫는다(로딩 남았으면 팝업이 이어받음)', /onClose=\{\(\) => setIntroPlaying\(false\)\}/.test(app));
const toDash = app.match(/const handleIntroToDashboard = \(\) => \{([\s\S]*?)\n  \};/);
ok('#A7 막대 클릭: 계좌 로드 전이면 빈 대시보드 대신 로드 직후 닫기', !!toDash && /setIntroPlaying\(false\)/.test(toDash[1]) && /histPhase === 'loading'\) introToDashRef\.current = true/.test(toDash[1]) && /else dismissInitialLoading\(\)/.test(toDash[1]));
ok('#A8 로드 직후 닫기 effect', /if \(!introToDashRef\.current \|\| histPhase === 'loading'\) return;\s*introToDashRef\.current = false;\s*dismissInitialLoading\(\);/.test(app));
ok('#A9 해제는 한 함수(dismissInitialLoading) — 정착 대기 플래그도 함께 내린다', /const dismissInitialLoading = \(\) => \{ awaitingSettleRef\.current = false; setIsInitialLoading\(false\); \};/.test(app) && /onDismiss=\{dismissInitialLoading\}/.test(app));
ok('#A10 영상은 로딩 정착으로 닫지 않는다(사용자 확정: 끝까지 재생)', !/setIntroPlaying\(false\)[^\n]*settled|settled[^\n]*setIntroPlaying\(false\)/.test(app));

console.log('\n── 파트⑧ 관리자 인트로 설정: 서버(/api/intro-settings — 가짜 구글·Redis로 처리부 끝까지) ──');
{
  const ADMIN_TOK = 'ya29.admin-token-0123456789abcdef';
  const USER_TOK = 'ya29.user-token-0123456789abcdefgh';
  const CID = (read('api/_auth.ts').match(/export const CLIENT_ID = '([^']+)'/) || [])[1];
  const ADMIN = (read('api/_auth.ts').match(/export const ADMIN_EMAIL = '([^']+)'/) || [])[1];
  const store = new Map();
  let redisDown = false;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.startsWith('https://oauth2.googleapis.com/tokeninfo?access_token=')) {
      const tok = decodeURIComponent(u.split('access_token=')[1]);
      const email = tok === ADMIN_TOK ? ADMIN : tok === USER_TOK ? 'user@example.com' : '';
      if (!email) return new Response('{"error":"invalid_token"}', { status: 400 });
      return Response.json({ aud: CID, email, email_verified: 'true', expires_in: '3599' });
    }
    if (u.startsWith('https://script.google.com/')) return Response.json({ status: 'approved' });
    if (u === 'https://redis.example') {
      if (redisDown) throw new TypeError('redis down');
      const [c, ...a] = JSON.parse(init.body);
      const r = (result) => Response.json({ result });
      if (c === 'GET') return r(store.has(a[0]) ? store.get(a[0]) : null);
      if (c === 'SET') { store.set(a[0], String(a[1])); return r('OK'); }
      throw new Error(`가짜 Redis가 모르는 명령 ${c}`);
    }
    throw new Error(`예상 밖 fetch ${u}`);
  };
  let R = null, X = null;
  try {
    register('data:text/javascript,' + encodeURIComponent(
      'export async function resolve(s, c, n) { try { return await n(s, c); } catch (e) {' +
      ' if (s.startsWith(".") && s.endsWith(".js")) return n(s.slice(0, -3) + ".ts", c); throw e; } }'));
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'redis-token-for-test';
    R = await import(pathToFileURL(join(ROOT, 'api/intro-settings.ts')).href);
    X = await import(pathToFileURL(join(ROOT, 'api/_introSettings.ts')).href);
  } catch (e) {
    const unsupported = e && (e.code === 'ERR_UNKNOWN_FILE_EXTENSION' || /Unknown file extension|register/.test(String(e.message)));
    if (unsupported) console.log('  ⓘ 이 런타임은 .ts 직접 import를 지원하지 않아 서버 처리부 검사를 건너뜁니다.');
    else { fail++; console.log(`  ✗ 서버 처리부를 불러오지 못했습니다 — ${e && (e.code || e.message)}`); }
  }
  if (R && X) {
    const call = async (tok, method = 'GET', body) => {
      const res = await R.default(new Request('https://nominfi1.vercel.app/api/intro-settings', {
        method, headers: { ...(tok ? { 'x-app-token': tok } : {}), 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
      }));
      return { s: res.status, j: await res.json().catch(() => ({})), cc: res.headers.get('cache-control') };
    };
    eq('#SV1 토큰 없음 → 401', (await call('')).s, 401);
    const g0 = await call(USER_TOK);
    eq('#SV2 승인 사용자 GET · 저장한 적 없음 → settings null · 캐시 금지', [g0.s, g0.j, g0.cc], [200, { settings: null, store: true }, 'no-store']);
    eq('#SV3 승인 사용자(관리자 아님) POST → 403(저장 안 함)', [(await call(USER_TOK, 'POST', { on: false, pick: 'latest', live: [] })).s, store.has(X.INTRO_KEY)], [403, false]);
    const bad = [{ on: 'no', pick: 'latest', live: [] }, { on: true, pick: 'Bad Id', live: [] }, { on: true, pick: 'latest', live: 'flow' },
      { on: true, pick: 'latest', live: ['ok', 'X!'] }, { on: true, pick: 'latest', live: Array.from({ length: 31 }, (_, i) => `v${i}`) }, '{not json', [1]];
    const badRes = [];
    for (const b of bad) badRes.push((await call(ADMIN_TOK, 'POST', b)).s);
    eq('#SV4 관리자 POST 모양 틀림 → 400 (on 글자·id 모양·live 글자·live 31개·JSON 아님·배열)', [badRes, store.has(X.INTRO_KEY)], [[400, 400, 400, 400, 400, 400, 400], false]);
    const t0 = Date.now();
    const p1 = await call(ADMIN_TOK, 'POST', { on: false, pick: 'random', live: ['flow', 'flow', 'money'], extra: 'x' });
    eq('#SV5 관리자 POST → 저장(중복 id 하나로 · 다른 칸 버림)', [p1.s, p1.j.ok, p1.j.settings.on, p1.j.settings.pick, p1.j.settings.live, Object.keys(p1.j.settings).sort()],
      [200, true, false, 'random', ['flow', 'money'], ['at', 'live', 'on', 'pick']]);
    ok('#SV5b 저장 시각 = 지금', p1.j.settings.at >= t0 && p1.j.settings.at <= Date.now());
    const g1 = await call(USER_TOK);
    eq('#SV6 다른 사용자 GET = 관리자가 저장한 값', g1.j.settings, p1.j.settings);
    eq('#SV7 PUT → 405', (await call(ADMIN_TOK, 'PUT', {})).s, 405);
    store.set(X.INTRO_KEY, '{broken');
    eq('#SV8 저장값이 깨졌으면 저장한 적 없음(null)', (await call(USER_TOK)).j.settings, null);
    redisDown = true;
    eq('#SV9 저장소가 안 되면 GET·POST 503', [(await call(USER_TOK)).s, (await call(ADMIN_TOK, 'POST', { on: true, pick: 'latest', live: [] })).s], [503, 503]);
    redisDown = false;
    delete process.env.UPSTASH_REDIS_REST_URL;
    eq('#SV10 저장소 설정이 없으면 GET = settings null · store false', (await call(USER_TOK)).j, { settings: null, store: false });
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example';
    const k1 = await call(ADMIN_TOK, 'POST', { on: true, pick: 'sequence', live: ['money-p1'], known: ['money-p1', 'money-p2', 'money-p1'] });
    eq('#SV12 known(지금 목록)도 저장 — 중복은 하나로 · 순서대로 pick', [k1.s, k1.j.settings.pick, k1.j.settings.known, (await call(USER_TOK)).j.settings.known], [200, 'sequence', ['money-p1', 'money-p2'], ['money-p1', 'money-p2']]);
    eq('#SV13 known 모양이 틀리면 400', [(await call(ADMIN_TOK, 'POST', { on: true, pick: 'latest', live: [], known: 'x' })).s, (await call(ADMIN_TOK, 'POST', { on: true, pick: 'latest', live: [], known: ['Bad!'] })).s], [400, 400]);
  }
  globalThis.fetch = realFetch;
  const route = stripComments(read('api/intro-settings.ts'));
  ok('#SV11 관리자 확인이 쓰기(SET)보다 앞', route.indexOf("(await callerEmail(request)) !== ADMIN_EMAIL") > -1 && route.indexOf("(await callerEmail(request)) !== ADMIN_EMAIL") < route.indexOf("'SET'"));
}

console.log('\n── 파트⑨ 관리자 인트로 설정: 화면(읽기·관리자 카드) ──');
{
  const api = stripComments(read('src/introSettingsApi.ts'));
  ok('#U1 로딩 때 읽기: 401(토큰 등록 전)이면 잠깐 뒤 다시 · 다른 실패는 곧장 캐시·기본값 · 시간 제한 INTRO_SETTINGS_WAIT_MS',
    /export async function loadIntroSettings\(waitMs: number = INTRO_SETTINGS_WAIT_MS\)/.test(api)
    && /if \(res && res\.status !== 401\) break;/.test(api) && /await sleep\(350\);/.test(api)
    && /return c \? \{ settings: c, from: 'cache' \} : \{ settings: defaultIntroSettings\(\), from: 'default' \};/.test(api));
  ok('#U2 서버 값은 normalizeIntroSettings로 다시 맞춘다(목록에 없는 영상 버림)', (api.match(/normalizeIntroSettings\(/g) || []).length >= 3);
  ok('#U3 이 기기 저장 = 공통 값 두 칸(설정 introSettingsCache_v1 · 지난번 튼 영상 introLastPlayed_v1)뿐 · sessionStorage 없음', /INTRO_SETTINGS_CACHE_KEY = 'introSettingsCache_v1'/.test(api)
    && /INTRO_LAST_KEY = 'introLastPlayed_v1'/.test(api)
    && (api.match(/localStorage\.(getItem|setItem|removeItem)\(INTRO_SETTINGS_CACHE_KEY/g) || []).length === 3
    && (api.match(/localStorage\.(getItem|setItem)\(INTRO_LAST_KEY/g) || []).length === 2 && !/sessionStorage/.test(api)
    && !/localStorage\.(getItem|setItem|removeItem)\((?!INTRO_SETTINGS_CACHE_KEY|INTRO_LAST_KEY)/.test(api));
  ok('#U4 저장 = POST {on,pick,live,known(지금 목록 전부)}', /body: JSON\.stringify\(\{ on: s\.on, pick: s\.pick, live: s\.live, known: INTRO_VIDEOS\.map\(v => v\.id\) \}\)/.test(api));
  const admin = stripComments(read('src/components/AdminPage.tsx'));
  ok('#U5 관리자 페이지에 「인트로 영상」 카드', /import IntroSettingsCard from '\.\/IntroSettingsCard';/.test(admin) && /<IntroSettingsCard \/>/.test(admin));
  const card = stripComments(read('src/components/IntroSettingsCard.tsx'));
  ok('#U6 카드: 읽기·저장은 introSettingsApi · 켜기/끄기 · 처음 영상(최신·무작위·게시 영상) · 영상마다 게시·미리보기',
    /fetchIntroSettingsAdmin\(\)/.test(card) && /saveIntroSettingsAdmin\(draft\)/.test(card)
    && /onClick=\{\(\) => change\(\{ on: !draft\.on \}\)\}/.test(card) && /pickBtn\('latest', '최신'\)/.test(card) && /pickBtn\('random', '무작위'\)/.test(card) && /pickBtn\('sequence', '순서대로'\)/.test(card)
    && /normalizeIntroSettings\(\{ \.\.\.d, \.\.\.patch, known: INTRO_VIDEOS\.map\(v => v\.id\) \}\)/.test(card)
    && /liveVids\.map\(v => pickBtn\(v\.id, v\.name\)\)/.test(card) && /INTRO_VIDEOS\.map\(v => \{/.test(card)
    && /onClick=\{\(\) => toggleLive\(v\.id\)\}/.test(card) && /onClick=\{\(\) => setPreview\(v\)\}/.test(card));
  ok('#U7 미리보기 음량도 INTRO_VOLUME', /e\.currentTarget\.volume = INTRO_VOLUME;/.test(card));
  ok('#U9 카드 미리보기: 캐릭터면 영상 대신 캐릭터(남색 바탕)', /\{preview\.char \? \([\s\S]*?<IntroCharacter kind=\{preview\.char\}/.test(card) && /import IntroCharacter, \{ CHAR_COLORS \} from '\.\/IntroCharacter';/.test(card));
  ok('#U8 카드는 벨 알림·브라우저 저장소를 쓰지 않는다', !/\bnotify\s*\(/.test(card) && !/localStorage|sessionStorage/.test(card));
}

console.log('\n── 파트⑩ 로딩 캐릭터 그림(IntroCharacter) ──');
{
  const raw = read('src/components/IntroCharacter.tsx');
  const ch = stripComments(raw);
  const keys = [...ch.matchAll(/^  (\w+): \(size\) => \(/gm)].map(m => m[1]);
  eq('#CH1 그림 = 목록의 캐릭터 여섯(owl·bull·turtle·crane·deer·carp)', keys, I ? I.INTRO_CHARS : ['owl', 'bull', 'turtle', 'crane', 'deer', 'carp']);
  const ids = [...ch.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  const classes = [...ch.matchAll(/className="([^"]+)"/g)].flatMap(m => m[1].split(/\s+/));
  ok(`#CH2 id·class는 모두 ic- 로 시작(앱 CSS와 섞이지 않는다) (id ${ids.length} · class ${classes.length})`, ids.length > 0 && classes.length > 0 && ids.every(x => x.startsWith('ic-')) && classes.every(x => x.startsWith('ic-')) && new Set(ids).size === ids.length);
  const used = [...ch.matchAll(/animation:(ic\w+)/g)].map(m => m[1]);
  const defined = new Set([...ch.matchAll(/@keyframes (ic\w+)/g)].map(m => m[1]));
  ok(`#CH3 쓰는 움직임은 모두 정의돼 있다 (${used.length}개)`, used.length >= 15 && used.every(n => defined.has(n)));
  ok('#CH4 url(#…)은 그 파일의 id만', [...ch.matchAll(/url\(#([^)]+)\)/g)].every(m => ids.includes(m[1])));
  ok('#CH5 JSX 속성(stroke-width 같은 SVG 글자 속성·class= 없음) · 움직임 줄이기 설정을 따른다', !/\s(stroke|clip|stop)-[a-z]+="|\sclass="/.test(ch) && /prefers-reduced-motion: reduce/.test(ch));
  ok('#CH6 저장소·벨 알림·외부 주소 없음', !/localStorage|sessionStorage|\bnotify\s*\(|https?:\/\//.test(ch));
}

console.log('\n── 파트⑪ 로딩 문구(LoadingMotto · 시안 ③) ──');
{
  const lm = stripComments(read('src/components/LoadingMotto.tsx'));
  ok('#LM1 문구·키프레임은 introVideo.ts에서(한 곳)', /import\s*\{[^}]*INTRO_MOTTO[^}]*mottoFlowCss[^}]*\}\s*from\s*'\.\.\/introVideo'/.test(lm));
  ok('#LM2 모든 글자 = 같은 시작·같은 길이(animation-delay 없음 — 줄마다 따로 돌면 빛이 둘로 갈라진다)', !/animationDelay|animation-delay/.test(lm) && /animationName: `lmK\$\{k\+\+\}`/.test(lm));
  ok('#LM3 READY면 멈춘 금빛 · 움직임 줄이기 설정을 따른다', /lm-done/.test(lm) && /prefers-reduced-motion: reduce/.test(lm));
  ok('#LM4 class·키프레임은 lm 접두 · 저장소·벨 알림·외부 주소 없음', [...lm.matchAll(/className=\{?["'`]([^"'`]+)/g)].flatMap(m => m[1].split(/\s+/)).every(c => c.startsWith('lm')) && !/localStorage|sessionStorage|\bnotify\s*\(|https?:\/\//.test(lm));
  const lo = stripComments(read('src/components/LoadingOverlay.tsx'));
  ok('#LM5 로딩 팝업도 같은 문구(LoadingMotto) · 정착하면 READY', /import LoadingMotto from '\.\/LoadingMotto'/.test(lo) && /<LoadingMotto word=\{step\.word\} done=\{histPhase === 'settled'\} size="sm" \/>/.test(lo) && /word: 'READY'/.test(lo));
}

console.log(`\n결과: ${pass} 통과 / ${fail} 실패`);
process.exit(fail ? 1 : 0);
