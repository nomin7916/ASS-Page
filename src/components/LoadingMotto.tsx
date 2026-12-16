// @ts-nocheck
// 로딩 문구(사용자 확정 2026-12-16 — 시안 ③): 윗줄 「좋은 투자는 기다림부터」 + 아랫줄 LOADING/READY.
// 빛 하나가 윗줄 첫 글자부터 아랫줄 끝 글자까지 한 흐름으로 지나가고, 다 채워지면 머물렀다 함께 흐려진다.
// 캐릭터 화면(IntroVideoOverlay)·로딩 팝업(LoadingOverlay) 공용. READY(done)면 멈춘 금빛.
// ⚠️ class·keyframe 은 `lm` 접두(앱 CSS와 안 겹치게) · 움직임 줄이기 설정이면 멈춘 금빛.
import React from 'react';
import { INTRO_MOTTO, MOTTO_CYCLE, mottoFlowCss } from '../introVideo';

const COLORS = { '--lm-dim': '#9AA4B5', '--lm-hi': '#F3DFA8', '--lm-gold': '#D9B56E', '--lm-glow': 'rgba(217,181,110,0.28)' };

const CSS = `${mottoFlowCss()}
.lm-l>span{color:var(--lm-dim);animation-duration:${MOTTO_CYCLE}s;animation-timing-function:ease-out;animation-iteration-count:infinite}
.lm-done .lm-l>span{animation:none!important;color:var(--lm-gold)}
@media (prefers-reduced-motion: reduce){.lm-l>span{animation:none!important;color:var(--lm-gold)}}`;

export default function LoadingMotto({ word = 'LOADING', done = false, size = 'lg' }: { word?: string; done?: boolean; size?: 'lg' | 'sm' }) {
  const big = size === 'lg';
  let k = 0;
  const letters = (text: string) => Array.from(text).map((ch, i) => (
    <span key={i} aria-hidden="true" style={{ animationName: `lmK${k++}` }}>{ch}</span>
  ));
  return (
    <span className={done ? 'lm lm-done' : 'lm'} role="status" aria-label={`${INTRO_MOTTO} ${word}`}
      style={{ ...COLORS, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: big ? 8 : 4 }}>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <span className="lm-l" style={{ fontSize: big ? 17 : 14, fontWeight: 500, letterSpacing: '-0.3px', lineHeight: 1.45, whiteSpace: 'pre' }}>{letters(INTRO_MOTTO)}</span>
      <span className="lm-l" style={{ fontSize: big ? 12 : 10, fontWeight: 500, letterSpacing: big ? 4 : 3, paddingLeft: big ? 4 : 3, lineHeight: 1.4 }}>{letters(word)}</span>
    </span>
  );
}
