// @ts-nocheck
// 인트로 영상 — 로그인·PIN 뒤 계좌 로딩 중 전체 화면 재생. 로딩 표시는 가운데 팝업 대신
// 좌측 상단 진행 막대(클릭 = 영상 정지 + 대시보드)와 우측 상단 작은 글씨로 한다. 바탕은 검정 · 고정폭 글씨, 강조색은 지금 영상의 색.
// 처음 영상 = 관리자 인트로 설정(/api/intro-settings — 켜기·처음 영상·게시한 영상, 2026-11-30)의 introForBoot
// (「순서대로」면 이 기기에서 지난번 튼 영상의 다음 — 튼 영상 id를 writeLastIntro로 남긴다).
// 설정을 받는 동안(최대 INTRO_SETTINGS_WAIT_MS)은 막대만 보이고, 꺼져 있거나 게시한 영상이 없으면 바로 닫는다(로딩 팝업이 이어받음).
// 막대 아래 작은 버튼(게시한 영상 수만큼)으로 다른 영상을 고르면 처음부터 튼다.
// Enter·Esc·영상 끝 → onClose(로딩이 남았으면 App이 기존 로딩 팝업을 띄운다), 막대 클릭 → onSkipToDashboard.
// 로딩 캐릭터(목록 항목에 char — 2026-12-16): 영상 대신 남색 바탕 가운데 캐릭터 + 로딩 문구(LoadingMotto — 「좋은 투자는 기다림부터 · LOADING」 한 흐름)·막대·개수(클릭 = 대시보드).
// 로딩이 끝나면(histPhase 'settled') 최소 INTRO_CHAR_MIN_MS는 보이고 스스로 닫혀 대시보드로 · INTRO_CHAR_MAX_MS가 지나도 안 끝나면 닫고 로딩 팝업에 넘긴다.
import React, { useEffect, useRef, useState } from 'react';
import { Z } from '../design';
import { INTRO_VIDEOS, INTRO_VOLUME, INTRO_START_TIMEOUT_MS, INTRO_CHAR_MIN_MS, INTRO_CHAR_MAX_MS, introForBoot, liveIntroVideos, bootProgressRatio, ratchetProgress, introStatusText, introStatusParts, introKeyAction } from '../introVideo';
import { loadIntroSettings, readLastIntro, writeLastIntro } from '../introSettingsApi';
import IntroCharacter, { CHAR_COLORS } from './IntroCharacter';
import LoadingMotto from './LoadingMotto';

const C = {
  bg: '#060606',
  ink: '#F3F1EF',
  mute: '#8A8990',
  dim: '#5E5D63',
  panel: 'rgba(10, 9, 11, 0.72)',
  edge: 'rgba(243, 241, 239, 0.08)',
  track: 'rgba(243, 241, 239, 0.10)',
};

// 설정을 받기 전 막대 색(영상이 정해지면 그 영상 색)
const WAIT_ACCENT = { accent: '#F3F1EF', accentTo: '#BDBBC0', accentRgb: '243, 241, 239' };

const KEYFRAMES = `
@keyframes introFadeIn { from { opacity: 0 } to { opacity: 1 } }
@keyframes introFadeOut { from { opacity: 1 } to { opacity: 0 } }
@keyframes introShimmer { 0% { transform: translateX(-120%) } 100% { transform: translateX(320%) } }
@keyframes introReady { 0%, 100% { opacity: 1 } 50% { opacity: 0.55 } }
`;

export default function IntroVideoOverlay({ histPhase = 'loading', histProgress = { done: 0, total: 0 }, histPartial = false, onClose, onSkipToDashboard }) {
  const [video, setVideo] = useState(null);
  const [choices, setChoices] = useState([]);
  const videoRef = useRef(null);
  const mountAtRef = useRef(Date.now());
  const startedRef = useRef(false);
  const closedRef = useRef(false);
  const ratioRef = useRef(0);
  const cbRef = useRef({ onClose, onSkipToDashboard });
  cbRef.current = { onClose, onSkipToDashboard };
  const [elapsed, setElapsed] = useState(0);
  const [muted, setMuted] = useState(false);
  const [hover, setHover] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const charAtRef = useRef(0);

  const finish = (kind) => {
    if (closedRef.current) return;
    closedRef.current = true;
    try { videoRef.current?.pause(); } catch {}
    const cb = kind === 'dashboard' ? cbRef.current.onSkipToDashboard : cbRef.current.onClose;
    cb?.();
  };

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted;
  }, [muted]);

  // 관리자 설정을 받아 처음 영상을 정한다 — 꺼짐·게시 영상 없음이면 바로 닫는다.
  useEffect(() => {
    let alive = true;
    loadIntroSettings().then(({ settings }) => {
      if (!alive || closedRef.current) return;
      const first = introForBoot(settings, Math.random, INTRO_VIDEOS, readLastIntro());
      if (!first) { finish('close'); return; }
      writeLastIntro(first.id);
      setChoices(liveIntroVideos(settings));
      setVideo(first);
    });
    return () => { alive = false; };
  }, []);

  // 영상이 정해질 때 + 버튼으로 다른 영상을 고를 때마다 그 영상을 처음부터 튼다. 주소가 바뀌면 앞 영상의 play()는
  // 중단 오류로 끝나므로 alive로 무시한다(그걸 자동 재생 차단으로 보고 닫으면 안 된다).
  // 시작 제한 시간은 영상이 정해진 때부터 센다(설정을 기다린 시간은 빼고).
  useEffect(() => {
    const v = videoRef.current;
    let alive = true;
    if (!video || !v || closedRef.current) return;
    v.volume = INTRO_VOLUME;
    v.play().catch(() => {
      if (!alive || closedRef.current) return;
      v.muted = true;
      setMuted(true);
      v.play().catch(() => { if (alive) finish('close'); });
    });
    const startTimer = setTimeout(() => { if (alive && !startedRef.current) finish('close'); }, INTRO_START_TIMEOUT_MS);
    return () => { alive = false; clearTimeout(startTimer); };
  }, [video?.src]);

  // 로딩 캐릭터: 로딩이 끝나면 스스로 닫혀 대시보드로(영상은 끝까지 — 그대로) · 너무 오래면 로딩 팝업에 넘긴다.
  useEffect(() => {
    if (!video?.char || closedRef.current) return;
    if (!charAtRef.current) charAtRef.current = Date.now();
    const since = Date.now() - charAtRef.current;
    if (histPhase === 'settled') {
      const t = setTimeout(() => { setLeaving(true); setTimeout(() => finish('dashboard'), 400); }, Math.max(0, INTRO_CHAR_MIN_MS - since));
      return () => clearTimeout(t);
    }
    const cap = setTimeout(() => finish('close'), Math.max(0, INTRO_CHAR_MAX_MS - since));
    return () => clearTimeout(cap);
  }, [video?.char, histPhase]);

  const chooseVideo = (next) => {
    if (closedRef.current || !video || next.id === video.id) return;
    setVideo(next);
  };

  useEffect(() => {
    const v = videoRef.current;
    const tick = setInterval(() => setElapsed((Date.now() - mountAtRef.current) / 1000), 250);
    const onKey = (e) => {
      if (introKeyAction(e, Date.now() - mountAtRef.current) !== 'skip') return;
      e.preventDefault();
      e.stopPropagation();
      finish('close');
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      clearInterval(tick);
      window.removeEventListener('keydown', onKey, true);
      try { v?.pause(); } catch {}
    };
  }, []);

  ratioRef.current = ratchetProgress(ratioRef.current, bootProgressRatio(histPhase, histProgress, elapsed));
  const pct = Math.round(ratioRef.current * 100);
  const ready = histPhase === 'settled';
  const status = introStatusText(histPhase, histProgress, histPartial);
  const parts = introStatusParts(histPhase, histProgress, histPartial);
  const acc = video || WAIT_ACCENT;
  const isChar = !!video?.char;

  return (
    <div
      className="fixed inset-0 select-none"
      style={{ zIndex: Z.overlay, backgroundColor: isChar ? CHAR_COLORS.bg : C.bg, backgroundImage: video?.portrait ? `radial-gradient(ellipse at 50% 50%, rgba(${video.accentRgb}, 0.16) 0%, rgba(${video.accentRgb}, 0.04) 38%, ${C.bg} 70%)` : 'none', animation: leaving ? 'introFadeOut .4s ease-in forwards' : 'introFadeIn .35s ease-out' }}
      onMouseDown={e => e.stopPropagation()}
      onClick={e => e.stopPropagation()}
    >
      <style dangerouslySetInnerHTML={{ __html: KEYFRAMES }} />
      {video && !video.char && (
        <video
          ref={videoRef}
          src={video.src}
          playsInline
          preload="auto"
          aria-label={video.label}
          onPlaying={() => { startedRef.current = true; }}
          onEnded={() => finish('close')}
          onError={() => finish('close')}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', backgroundColor: video.portrait ? 'transparent' : C.bg }}
        />
      )}

      {isChar && (
        <div className="absolute inset-0 flex flex-col items-center justify-center" style={{ gap: 30, padding: 16 }}>
          <IntroCharacter kind={video.char} size="min(236px, 58vw)" />
          <button
            type="button"
            onClick={() => finish('dashboard')}
            title="클릭하면 바로 대시보드"
            className="flex flex-col items-center"
            style={{ gap: 14, padding: '6px 10px', background: 'transparent', border: 'none', cursor: 'pointer' }}
          >
            <LoadingMotto word={parts.word} done={ready} />
            <span style={{ position: 'relative', display: 'block', width: 200, height: 3 }}>
              <span style={{ display: 'block', width: '100%', height: 3, borderRadius: 2, background: CHAR_COLORS.track, overflow: 'hidden' }}>
                <span style={{ display: 'block', width: `${pct}%`, height: '100%', borderRadius: 2, background: `linear-gradient(90deg, ${CHAR_COLORS.gold}, ${CHAR_COLORS.goldHi})`, transition: 'width .45s ease-out' }} />
              </span>
              {parts.count && (
                <span style={{ position: 'absolute', left: 'calc(100% + 10px)', top: '50%', transform: 'translateY(-50%)', fontSize: 12, lineHeight: 1, whiteSpace: 'nowrap', color: CHAR_COLORS.sub, fontVariantNumeric: 'tabular-nums' }}>{parts.count}</span>
              )}
            </span>
          </button>
        </div>
      )}

      <div className="absolute flex flex-col items-start gap-1.5" style={{ top: 16, left: 16, width: 'min(280px, calc(58vw - 16px))' }}>
        {!isChar && <button
          type="button"
          onClick={() => finish('dashboard')}
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
          title="클릭하면 영상을 멈추고 대시보드로 이동합니다"
          className="text-left font-mono"
          style={{
            width: '100%', padding: '9px 12px 10px',
            background: C.panel, border: `1px solid ${hover ? `rgba(${acc.accentRgb}, 0.5)` : C.edge}`, borderRadius: 6,
            backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', cursor: 'pointer', transition: 'border-color .2s',
          }}
        >
          <div className="flex items-baseline justify-between gap-2" style={{ fontSize: 10, letterSpacing: '0.18em' }}>
            <span className="truncate">
              <span style={{ color: acc.accent }}>{ready ? 'READY' : 'LOADING'}</span>
              <span className="hidden sm:inline"><span style={{ color: C.dim }}> / </span><span style={{ color: C.mute }}>ASSET DATA</span></span>
            </span>
            <span style={{ color: C.ink, letterSpacing: '0.06em' }}>{pct}%</span>
          </div>
          <div style={{ marginTop: 7, height: 3, borderRadius: 2, background: C.track, overflow: 'hidden' }}>
            <div
              style={{
                position: 'relative', width: `${pct}%`, height: '100%', overflow: 'hidden', borderRadius: 2,
                background: `linear-gradient(90deg, ${acc.accent}, ${acc.accentTo})`, boxShadow: `0 0 8px rgba(${acc.accentRgb}, 0.55)`,
                transition: 'width .45s ease-out', animation: ready ? 'introReady 1.6s ease-in-out infinite' : 'none',
              }}
            >
              {!ready && (
                <div style={{ position: 'absolute', inset: 0, width: '35%', background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.55), transparent)', animation: 'introShimmer 1.4s linear infinite' }} />
              )}
            </div>
          </div>
          <div style={{ marginTop: 7, fontSize: 9.5, letterSpacing: '0.06em', lineHeight: 1.45, color: hover || ready ? C.ink : C.mute, transition: 'color .2s' }}>
            {ready ? '준비 완료 — 클릭하면 대시보드' : '클릭하면 바로 대시보드'}<span className="hidden sm:inline">{ready ? ' · Enter / Esc' : ' · Enter / Esc 건너뛰기'}</span>
          </div>
        </button>}

        {video && choices.length > 1 && (
          <div
            role="radiogroup"
            aria-label="인트로 영상 고르기"
            className="font-mono flex flex-col"
            style={{ padding: '5px 8px', gap: 1, background: C.panel, border: `1px solid ${C.edge}`, borderRadius: 6, backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' }}
          >
            {choices.map(v => {
              const on = v.id === video.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => chooseVideo(v)}
                  title={on ? '지금 재생 중인 영상' : `${v.name} 영상으로 바꾸기(처음부터)`}
                  className="flex items-center text-left"
                  style={{ gap: 6, padding: '2px 0', fontSize: 10, letterSpacing: '0.06em', lineHeight: 1.4, color: on ? C.ink : C.mute, background: 'transparent', border: 'none', cursor: on ? 'default' : 'pointer' }}
                >
                  <span
                    aria-hidden="true"
                    style={{ width: 9, height: 9, flex: 'none', borderRadius: '50%', border: `1.5px solid ${v.accent}`, background: on ? v.accent : 'transparent', boxShadow: on ? `0 0 6px rgba(${v.accentRgb}, 0.6)` : 'none' }}
                  />
                  {v.name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {!isChar && <div
        className="absolute font-mono flex flex-col items-end gap-1 text-right"
        style={{ top: 16, right: 16, maxWidth: 'calc(42vw - 32px)', padding: '6px 10px', background: C.panel, borderRadius: 6, backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' }}
      >
        <div style={{ fontSize: 10, letterSpacing: '0.1em', lineHeight: 1.4, color: ready ? C.ink : C.mute }}>
          {status}<span style={{ color: C.dim }}> · {Math.floor(elapsed)}s</span>
        </div>
        <button
          type="button"
          onClick={() => setMuted(m => !m)}
          className="font-mono"
          style={{ fontSize: 9, letterSpacing: '0.18em', color: muted ? C.dim : C.mute, cursor: 'pointer', background: 'transparent', border: 'none', padding: 0 }}
          title={muted ? '소리 켜기' : '소리 끄기'}
        >
          SOUND {muted ? 'OFF' : 'ON'}
        </button>
      </div>}
    </div>
  );
}
