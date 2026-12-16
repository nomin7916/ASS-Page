// 인트로 영상·로딩 캐릭터(로그인·PIN 뒤 계좌 로딩 중) — 순수 로직. ⚠️ import 0 — verify:intro가 직접 import한다.
// 영상 파일은 public/intro/ (사이트와 함께 배포). 화면은 components/IntroVideoOverlay.tsx, 배선은 App.tsx.

// 영상 목록 — ⚠️ 최신이 맨 앞(사용자 확정 2026-11-08: 기본 = 최신 · 영상 고르기 버튼도 이 순서).
// 새 영상은 맨 앞에 한 줄 넣으면 버튼이 하나 늘어난다. name = 버튼 글씨(색 이름), added = 넣은 날(최신 순서 확인용).
// 영상을 바꿀 때는 파일 이름도 바꾼다 — 같은 주소면 브라우저·CDN 캐시가 옛 영상을 계속 틀 수 있다.
// accent = 진행 막대·글씨·버튼 점 강조색(그 영상의 색에 맞춘다). accentRgb는 같은 색의 'r, g, b'(반투명 테두리·빛번짐용).
// draft = 처음엔 미게시(관리자가 게시해야 보임) — 설정을 저장한 적이 없을 때, 그리고 저장 뒤 새로 넣은 영상(known에 없음)에만 쓰는 기본값.
//   draft가 아닌 새 영상은 저장한 설정이 있어도 바로 게시된다(사용자 확정 2026-11-30 「적용해줘」 — 3부작은 곧바로 나와야 한다).
// portrait = 세로(9:16) 영상 — 넓은 화면에선 양옆이 비므로 바탕에 강조색 빛을 깐다. 만든 도구: scripts/intro-maker(README).
// char = 영상 대신 로딩 캐릭터(components/IntroCharacter.tsx — 'owl'·'bull'·'turtle'·'crane'·'deer'·'carp') — 주소(src) 없음 · 로딩이 끝날 때까지 반복해 움직이고
//   로딩이 끝나면 스스로 닫혀 대시보드로(영상은 끝까지 재생 — 그대로). 사용자 확정 2026-12-16: 품격형 시안 D·E·F를 모두 넣고 관리자가 고른다.
export type IntroChar = 'owl' | 'bull' | 'turtle' | 'crane' | 'deer' | 'carp';
export type IntroVideo = { id: string; name: string; added: string; src?: string; char?: IntroChar; label: string; accent: string; accentTo: string; accentRgb: string; draft?: boolean; portrait?: boolean };
export const INTRO_CHARS: IntroChar[] = ['owl', 'bull', 'turtle', 'crane', 'deer', 'carp'];
// 로딩 캐릭터 시간 — 너무 빨리 끝나도 이만큼은 보여 주고(번쩍임 방지), 이만큼 지나도 로딩이 안 끝나면 로딩 팝업에 넘긴다.
export const INTRO_CHAR_MIN_MS = 1800;
export const INTRO_CHAR_MAX_MS = 60000;
// 「돈의 역사」 3부작(2026-11-30) = 1부 → 2부 → 3부 차례로 — 「순서대로」가 이 차례로 돈다(캐릭터 셋 다음).
export const INTRO_VIDEOS: IntroVideo[] = [
  { id: 'owl', name: '부엉이', added: '2026-12-16', char: 'owl', label: '노민파이 로딩 캐릭터 — 금테 안경 부엉이(지혜·재물)', accent: '#D9B56E', accentTo: '#F3DFA8', accentRgb: '217, 181, 110' },
  { id: 'bull', name: '황소', added: '2026-12-16', char: 'bull', label: '노민파이 로딩 캐릭터 — 금빛 뿔 황소(상승장)', accent: '#D9B56E', accentTo: '#F3DFA8', accentRgb: '217, 181, 110' },
  { id: 'turtle', name: '거북이', added: '2026-12-16', char: 'turtle', label: '노민파이 로딩 캐릭터 — 금화를 쌓는 거북이(장기·복리)', accent: '#D9B56E', accentTo: '#F3DFA8', accentRgb: '217, 181, 110' },
  { id: 'crane', name: '학', added: '2026-12-16', char: 'crane', label: '노민파이 로딩 캐릭터 — 금빛 해 앞의 학(장수·노후)', accent: '#D9B56E', accentTo: '#F3DFA8', accentRgb: '217, 181, 110' },
  { id: 'deer', name: '사슴', added: '2026-12-16', char: 'deer', label: '노민파이 로딩 캐릭터 — 뿔 끝에 엽전이 빛나는 사슴(녹·봉록)', accent: '#D9B56E', accentTo: '#F3DFA8', accentRgb: '217, 181, 110' },
  { id: 'carp', name: '잉어', added: '2026-12-16', char: 'carp', label: '노민파이 로딩 캐릭터 — 금빛 문을 향해 오르는 잉어(등용문·연년유여)', accent: '#D9B56E', accentTo: '#F3DFA8', accentRgb: '217, 181, 110' },
  { id: 'money-p1', name: '돈의 역사 1부', added: '2026-11-30', src: '/intro/nominfi-intro-money-p1.mp4', label: '노민파이 × 돈의 역사 1부 — 조개껍데기에서 금까지', accent: '#FFE14D', accentTo: '#FF9F1C', accentRgb: '255, 225, 77', portrait: true },
  { id: 'money-p2', name: '돈의 역사 2부', added: '2026-11-30', src: '/intro/nominfi-intro-money-p2.mp4', label: '노민파이 × 돈의 역사 2부 — 달러는 어떻게 왕이 됐나', accent: '#FFC233', accentTo: '#FF8A00', accentRgb: '255, 194, 51', portrait: true },
  { id: 'money-p3', name: '돈의 역사 3부', added: '2026-11-30', src: '/intro/nominfi-intro-money-p3.mp4', label: '노민파이 × 돈의 역사 3부 — 달러에 도전하는 자들', accent: '#FF9F1C', accentTo: '#FF6B00', accentRgb: '255, 159, 28', portrait: true },
  { id: 'money', name: '돈의 역사', added: '2026-11-30', src: '/intro/nominfi-intro-money-v1.mp4', label: '노민파이 × 돈의 역사(조개껍데기에서 달러까지) 숏츠 인트로 영상', accent: '#FFE14D', accentTo: '#FF9F1C', accentRgb: '255, 225, 77', draft: true, portrait: true },
  { id: 'flow', name: '네온형광', added: '2026-11-08', src: '/intro/nominfi-intro-flow-v1.mp4', label: '노민파이 × 돈의 흐름에 올라타라 인트로 영상', accent: '#39FF14', accentTo: '#A6FF8C', accentRgb: '57, 255, 20', draft: true },
  { id: 'v3', name: '빨간색', added: '2026-11-02', src: '/intro/nominfi-intro-v3.mp4', label: '노민파이 인트로 영상', accent: '#FF494D', accentTo: '#FF7A6B', accentRgb: '255, 73, 77', draft: true },
];

// 로딩 때 처음 트는 영상: 'latest' = 최신(맨 앞) · 'random' = 무작위(영상이 많아지면 쓸 예정 — 사용자 계획 2026-11-08).
// 저장소를 쓰지 않는다(다중 계정 정책) — 고른 영상은 그 화면에서만 유지된다.
export const INTRO_PICK_MODE: 'latest' | 'random' = 'latest';

export function pickIntroVideo(mode: string = INTRO_PICK_MODE, rnd: () => number = Math.random, list: IntroVideo[] = INTRO_VIDEOS): IntroVideo {
  if (mode !== 'random' || list.length < 2) return list[0];
  const r = Number(rnd());
  const i = Number.isFinite(r) ? Math.floor(r * list.length) : 0;
  return list[Math.min(list.length - 1, Math.max(0, i))];
}

// ── 관리자 인트로 설정(사용자 요청 2026-11-30: 관리자가 켜고 끄기·처음 영상 고르기·새 영상 게시) ──
// 모든 사용자 공통 한 칸 — 서버 Redis(/api/intro-settings · GET = 승인 사용자 · POST = 관리자만).
// on = 인트로를 튼다 · pick = 처음 영상('latest' 게시한 것 중 최신 · 'random' · 'sequence' 접속마다 다음 영상 · 영상 id) · live = 게시한 영상 id
// · known = 저장할 때 목록에 있던 영상 id(그 뒤 새로 넣은 영상을 가려 draft가 아니면 바로 게시).
// ⚠️ 저장한 적이 없으면 draft가 아닌 영상 전부 게시 + 「순서대로」(3부작 차례) · 저장한 뒤에는 live 그대로 + 새 영상만 draft 여부로.
export type IntroSettings = { on: boolean; pick: string; live: string[]; at: number };
export const INTRO_ID_RE = /^[a-z0-9-]{1,40}$/;
export const INTRO_LIVE_MAX = 30;
// known이 없는 옛 저장값(2026-11-30 3부작 전)이 알던 영상 — 그 밖의 영상은 '새 영상'으로 본다.
export const INTRO_LEGACY_KNOWN = ['money', 'flow', 'v3'];

export function defaultIntroSettings(list: IntroVideo[] = INTRO_VIDEOS): IntroSettings {
  return { on: true, pick: 'sequence', live: list.filter(v => !v.draft).map(v => v.id), at: 0 };
}

// 서버·캐시에서 온 값을 믿지 않고 다시 맞춘다 — 모르는 id는 버리고(목록에서 지운 영상), 모양이 틀리면 기본값.
export function normalizeIntroSettings(raw: any, list: IntroVideo[] = INTRO_VIDEOS): IntroSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.live)) return defaultIntroSettings(list);
  const ids = new Set(list.map(v => v.id));
  const known: string[] = Array.isArray(raw.known) && raw.known.length ? raw.known : INTRO_LEGACY_KNOWN;
  const live = list.filter(v => raw.live.includes(v.id) || (!known.includes(v.id) && !v.draft)).map(v => v.id);
  const p = typeof raw.pick === 'string' ? raw.pick : '';
  const pick = p === 'random' || p === 'sequence' || ids.has(p) ? p : 'latest';
  const at = Number(raw.at);
  return { on: raw.on !== false, pick, live, at: Number.isFinite(at) && at > 0 ? at : 0 };
}

// 사용자에게 보이는 영상(게시한 것, INTRO_VIDEOS 순서 = 최신이 맨 앞).
export function liveIntroVideos(s: IntroSettings, list: IntroVideo[] = INTRO_VIDEOS): IntroVideo[] {
  return list.filter(v => s.live.includes(v.id));
}

// 로딩 때 처음 틀 영상 — 꺼져 있거나 게시한 영상이 없으면 null(인트로 없이 로딩 팝업).
// 'sequence' = 이 기기에서 지난번 튼 영상(lastId)의 다음 게시 영상(목록 차례 · 끝이면 처음 · 모르면 처음).
export function introForBoot(s: IntroSettings, rnd: () => number = Math.random, list: IntroVideo[] = INTRO_VIDEOS, lastId: string = ''): IntroVideo | null {
  if (!s || !s.on) return null;
  const live = liveIntroVideos(s, list);
  if (live.length === 0) return null;
  const chosen = live.find(v => v.id === s.pick);
  if (chosen) return chosen;
  if (s.pick === 'sequence') return live[(live.findIndex(v => v.id === lastId) + 1) % live.length];
  return pickIntroVideo(s.pick === 'random' ? 'random' : 'latest', rnd, live);
}

// 설정을 기다리는 시간 — 넘으면 이 기기에 남긴 마지막 설정(없으면 기본값)으로 튼다.
export const INTRO_SETTINGS_WAIT_MS = 3000;

// 재생 음량 — 사용자 지시 '20% 이하'(2026-11-02). v3 원본은 v2보다 약 9.4dB 작아(−22.3 vs −12.9 LUFS)
// 20%로 틀어도 v2를 10%로 틀던 것보다 조용하다. 두 영상 모두 원본을 −22.3 LUFS로 맞춰 두었다(flow-v1은 인코딩 때 정규화) —
// 영상을 더하거나 바꾸면 원본 음량을 재서 같은 값으로 맞추거나 이 값을 다시 정할 것.
export const INTRO_VOLUME = 0.2;

// 영상이 이 시간 안에 재생을 시작하지 못하면 닫고 기존 로딩 팝업으로 넘긴다(검은 화면 방치 금지).
export const INTRO_START_TIMEOUT_MS = 6000;

// 막 뜬 직후의 키 입력은 무시한다 — PIN 입력을 마친 Enter를 누른 채로 있으면 자동 반복으로 영상이 바로 꺼진다.
export const INTRO_KEY_GRACE_MS = 400;

export type BootPhase = 'loading' | 'hydrated' | 'hydrate-failed' | 'refreshing' | 'settled';
export type BootProgress = { done: number; total: number };

// 진행 막대 비율(0~1). 'loading'(Drive 계좌 로드)은 끝을 알 수 없어 시간에 따라 25%까지만 천천히 차오르고,
// 과거 종가 동기화는 30%에서 출발해 done/total로 95%까지, 정착하면 100%.
// 화면은 이 값의 최댓값만 따라간다(ratchetProgress) — total이 늦게 정해져도 막대가 뒤로 가지 않게.
export function bootProgressRatio(phase: BootPhase, progress: BootProgress, elapsedSec: number): number {
  if (phase === 'settled') return 1;
  if (phase === 'loading') {
    const t = Math.max(0, Number(elapsedSec) || 0);
    return 0.25 * (1 - Math.exp(-t / 3));
  }
  const done = Math.max(0, Number(progress?.done) || 0);
  const total = Math.max(0, Number(progress?.total) || 0);
  if (total <= 0) return 0.3;
  return 0.3 + 0.65 * Math.min(1, done / total);
}

export function ratchetProgress(prev: number, next: number): number {
  const p = Number.isFinite(prev) ? prev : 0;
  const n = Number.isFinite(next) ? next : 0;
  return Math.min(1, Math.max(p, n, 0));
}

// 로딩 문구(사용자 확정 2026-12-16 — 시안 ③): 윗줄 문장 + 아랫줄 LOADING/READY, 빛 하나가 윗줄 첫 글자부터
// 아랫줄 끝 글자까지 한 흐름으로 지나간다(LoadingMotto — 캐릭터 화면·로딩 팝업 공용).
export const INTRO_MOTTO = '좋은 투자는 기다림부터';
export const MOTTO_STEP = 0.12;   // 글자 사이(초)
export const MOTTO_CYCLE = 5.2;   // 한 바퀴(초) — 다 채운 뒤 84%까지 머물고 92%까지 함께 흐려진다
export const MOTTO_WORD_MAX = 7;  // 'LOADING'

// 글자마다 키프레임 하나(lmK0…). ⚠️ 모든 글자가 같은 시작·같은 길이로 돈다 — 글자마다 animation-delay로 돌리면
// 줄마다 따로 도는 흐름이 되어(사용자 신고 2026-12-16) 윗줄과 아랫줄의 빛이 둘로 갈라진다.
export function mottoFlowCss(topLen: number = Array.from(INTRO_MOTTO).length, bottomLen: number = MOTTO_WORD_MAX): string {
  const pct = (t: number) => `${Math.min(100, (t / MOTTO_CYCLE) * 100).toFixed(2)}%`;
  const out: string[] = [];
  for (let i = 0; i < topLen + bottomLen; i++) {
    const slot = i < topLen ? i : i + 1; // 아랫줄 앞에서 한 박자 쉼
    const t = slot * MOTTO_STEP;
    out.push(`@keyframes lmK${i}{0%,${pct(t)}{color:var(--lm-dim);text-shadow:none}${pct(t + 0.12)}{color:var(--lm-hi);text-shadow:0 0 12px var(--lm-glow)}${pct(t + 0.45)},84%{color:var(--lm-gold);text-shadow:none}92%,100%{color:var(--lm-dim);text-shadow:none}}`);
  }
  return out.join('\n');
}

// 지금 무엇을 기다리는지 — 아랫줄 낱말(LOADING/READY)·막대 옆 개수·덧붙임.
export function introStatusParts(phase: BootPhase, progress: BootProgress, partial: boolean): { word: 'LOADING' | 'READY'; count: string; note: string } {
  if (phase === 'settled') return { word: 'READY', count: '', note: partial ? '일부 종가 미수집' : '' };
  if (phase === 'loading') return { word: 'LOADING', count: '', note: '' };
  const done = Math.max(0, Number(progress?.done) || 0);
  const total = Math.max(0, Number(progress?.total) || 0);
  return { word: 'LOADING', count: total > 0 ? `${Math.min(done, total)}/${total}` : '', note: '' };
}

// 영상 위 왼쪽 위 작은 글씨 한 줄.
export function introStatusText(phase: BootPhase, progress: BootProgress, partial: boolean): string {
  const p = introStatusParts(phase, progress, partial);
  return `${p.word}${p.count ? ` ${p.count}` : ''}${p.note ? ` · ${p.note}` : ''}`;
}

// Enter·Esc → 영상 닫기. 자동 반복·한글 조합 중·막 뜬 직후 입력은 무시.
export function introKeyAction(
  e: { key?: string; repeat?: boolean; isComposing?: boolean },
  msSinceMount: number,
): 'skip' | null {
  if (!e || e.repeat || e.isComposing) return null;
  if (!(msSinceMount >= INTRO_KEY_GRACE_MS)) return null;
  return e.key === 'Enter' || e.key === 'Escape' ? 'skip' : null;
}
