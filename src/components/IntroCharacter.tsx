// @ts-nocheck
// 로딩 캐릭터(2026-12-16 사용자 확정 — 품격형 시안 D·E·F, 이어서 시안 G·H·I) — 인트로 목록(src/introVideo.ts)에서 `char`가 있는 항목을 영상 대신 그린다.
// 부엉이(지혜·재물) · 황소(상승장) · 거북이(장기·복리) · 학(장수·노후) · 사슴(녹·봉록) · 잉어(등용문·연년유여). 남색·금색·상아색 한 벌 — 그림은 시안 그대로(viewBox 240).
// 로딩이 끝날 때까지 반복해 움직이고(CSS 애니메이션만), 닫는 일은 IntroVideoOverlay가 한다. ⚠️ id·class는 ic- 로 시작(앱 CSS와 섞이지 않게).
import React from 'react';

export const CHAR_COLORS = { bg: '#0B1120', ink: '#E8ECF3', sub: '#9AA4B5', track: 'rgba(232,236,243,0.12)', gold: '#D9B56E', goldHi: '#F3DFA8' };

const CSS = `
@keyframes icowSway{0%,100%{transform:rotate(-1.6deg)}50%{transform:rotate(1.6deg)}}
@keyframes icowLook{0%,12%{transform:translateX(-3px)}38%,62%{transform:translateX(3px)}88%,100%{transform:translateX(-3px)}}
@keyframes icowBlink{0%,88%,100%{transform:scaleY(0)}92%{transform:scaleY(1)}96%{transform:scaleY(0)}}
@keyframes icowChev{0%,100%{opacity:.25}30%,60%{opacity:1}}
@keyframes icowTw{0%,100%{opacity:0;transform:scale(.3)}50%{opacity:1;transform:scale(1)}}
@keyframes icowShadow{0%,100%{transform:scaleX(1)}50%{transform:scaleX(.95)}}
.ic-ow-body{animation:icowSway 4.4s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 100%}
.ic-ow-look{animation:icowLook 6s ease-in-out infinite}
.ic-ow-lid{animation:icowBlink 5.2s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 0%}
.ic-ow-chev{animation:icowChev 2.4s ease-in-out infinite}
.ic-ow-c2{animation-delay:.3s}.ic-ow-c3{animation-delay:.6s}
.ic-ow-tw{animation:icowTw 3s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
.ic-ow-d1{animation-delay:1.5s}
.ic-ow-shadow{animation:icowShadow 4.4s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
@keyframes icblNod{0%,100%{transform:translateY(0)}50%{transform:translateY(3px)}}
@keyframes icblSun{0%,100%{transform:scale(.92);opacity:.75}50%{transform:scale(1.04);opacity:1}}
@keyframes icblRays{to{transform:rotate(360deg)}}
@keyframes icblShine{0%,55%{transform:translateX(0)}85%,100%{transform:translateX(190px)}}
@keyframes icblBreath{0%,100%{transform:scale(1)}50%{transform:scale(1.035)}}
@keyframes icblChev{0%,100%{opacity:.35}35%,65%{opacity:1}}
@keyframes icblShadow{0%,100%{transform:scaleX(1)}50%{transform:scaleX(.95)}}
.ic-bl-head{animation:icblNod 3.2s ease-in-out infinite}
.ic-bl-sun{animation:icblSun 3.2s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
.ic-bl-rays{animation:icblRays 36s linear infinite;transform-box:fill-box;transform-origin:center}
.ic-bl-shine{animation:icblShine 3.6s ease-in-out infinite}
.ic-bl-muzzle{animation:icblBreath 3.2s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 40%}
.ic-bl-chev{animation:icblChev 2.4s ease-in-out infinite}
.ic-bl-c2{animation-delay:.35s}
.ic-bl-shadow{animation:icblShadow 3.2s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
@keyframes icttRoad{to{stroke-dashoffset:12}}
@keyframes icttStep{0%,100%{transform:rotate(-12deg)}50%{transform:rotate(12deg)}}
@keyframes icttBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-1.6px)}}
@keyframes icttHead{0%,100%{transform:rotate(-2deg)}50%{transform:rotate(3deg)}}
@keyframes icttCoin{0%,6%{opacity:0}16%,72%{opacity:1}86%,100%{opacity:0}}
@keyframes icttArrow{0%,62%{opacity:0;transform:translateY(6px)}74%,86%{opacity:1;transform:translateY(0)}100%{opacity:0;transform:translateY(-4px)}}
.ic-tt-road{animation:icttRoad .8s linear infinite}
.ic-tt-leg{animation:icttStep 1.2s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 0%}
.ic-tt-leg2{animation-delay:-.6s}
.ic-tt-bob{animation:icttBob .6s ease-in-out infinite}
.ic-tt-head{animation:icttHead 2.4s ease-in-out infinite;transform-box:fill-box;transform-origin:0% 60%}
.ic-tt-coin{animation:icttCoin 4.2s ease-in-out infinite}
.ic-tt-k2{animation-delay:.35s}.ic-tt-k3{animation-delay:.7s}.ic-tt-k4{animation-delay:1.05s}.ic-tt-k5{animation-delay:1.4s}.ic-tt-k6{animation-delay:1.75s}
.ic-tt-arrow{animation:icttArrow 4.2s ease-out infinite;transform-box:fill-box;transform-origin:center}
@keyframes ichkWing{0%,100%{transform:rotate(0deg)}45%,55%{transform:rotate(-14deg)}}
@keyframes ichkNod{0%,100%{transform:rotate(-2.5deg)}50%{transform:rotate(3deg)}}
@keyframes ichkBreath{0%,100%{transform:translateY(0)}50%{transform:translateY(-1.6px)}}
@keyframes ichkBlink{0%,90%,100%{transform:scaleY(0)}94%{transform:scaleY(1)}97%{transform:scaleY(0)}}
@keyframes ichkRipple{0%{transform:scale(.5);opacity:.85}100%{transform:scale(1.9);opacity:0}}
@keyframes ichkCloud{0%,100%{transform:translateX(-5px)}50%{transform:translateX(6px)}}
@keyframes ichkSun{0%,100%{opacity:.55}50%{opacity:1}}
@keyframes ichkTw{0%,100%{opacity:0;transform:scale(.3)}50%{opacity:1;transform:scale(1)}}
.ic-hk-body{animation:ichkBreath 5s ease-in-out infinite}
.ic-hk-wing{animation:ichkWing 5s ease-in-out infinite;transform-box:fill-box;transform-origin:92% 18%}
.ic-hk-neck{animation:ichkNod 5s ease-in-out infinite;transform-box:fill-box;transform-origin:8% 100%}
.ic-hk-lid{animation:ichkBlink 5.6s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 0%}
.ic-hk-rip{animation:ichkRipple 2.8s ease-out infinite;transform-box:fill-box;transform-origin:center}
.ic-hk-r2{animation-delay:1.4s}
.ic-hk-cloud{animation:ichkCloud 7s ease-in-out infinite}
.ic-hk-c2{animation-duration:9s;animation-delay:-3s}
.ic-hk-sun{animation:ichkSun 5s ease-in-out infinite}
.ic-hk-tw{animation:ichkTw 3.2s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
.ic-hk-d1{animation-delay:1.6s}
@keyframes icsrTilt{0%,100%{transform:rotate(-2.2deg)}50%{transform:rotate(2.2deg)}}
@keyframes icsrEarL{0%,70%,100%{transform:rotate(0deg)}76%{transform:rotate(-12deg)}82%{transform:rotate(0deg)}}
@keyframes icsrEarR{0%,40%,100%{transform:rotate(0deg)}46%{transform:rotate(12deg)}52%{transform:rotate(0deg)}}
@keyframes icsrBlink{0%,88%,100%{transform:scaleY(0)}92%{transform:scaleY(1)}96%{transform:scaleY(0)}}
@keyframes icsrCoin{0%,100%{opacity:.35;transform:scale(.82)}30%,55%{opacity:1;transform:scale(1.08)}}
@keyframes icsrGlow{0%,100%{opacity:.5}50%{opacity:1}}
@keyframes icsrTw{0%,100%{opacity:0;transform:scale(.3)}50%{opacity:1;transform:scale(1)}}
@keyframes icsrShadow{0%,100%{transform:scaleX(1)}50%{transform:scaleX(.96)}}
.ic-sr-head{animation:icsrTilt 5.2s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 92%}
.ic-sr-earL{animation:icsrEarL 4.6s ease-in-out infinite;transform-box:fill-box;transform-origin:95% 60%}
.ic-sr-earR{animation:icsrEarR 4.6s ease-in-out infinite;transform-box:fill-box;transform-origin:5% 60%}
.ic-sr-lid{animation:icsrBlink 5s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 0%}
.ic-sr-coin{animation:icsrCoin 3s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
.ic-sr-k2{animation-delay:.25s}.ic-sr-k3{animation-delay:.5s}.ic-sr-k4{animation-delay:.75s}.ic-sr-k5{animation-delay:1s}.ic-sr-k6{animation-delay:1.25s}
.ic-sr-glow{animation:icsrGlow 5.2s ease-in-out infinite}
.ic-sr-tw{animation:icsrTw 3s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
.ic-sr-d1{animation-delay:1.5s}
.ic-sr-shadow{animation:icsrShadow 5.2s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
@keyframes icngSwim{0%,100%{transform:translateY(3px) rotate(-1.5deg)}50%{transform:translateY(-4px) rotate(2deg)}}
@keyframes icngTail{0%,100%{transform:rotate(-11deg)}50%{transform:rotate(11deg)}}
@keyframes icngFin{0%,100%{transform:rotate(0deg)}50%{transform:rotate(-16deg)}}
@keyframes icngScale{0%,100%{opacity:.25}30%,60%{opacity:1}}
@keyframes icngWave{0%{transform:translateX(0)}100%{transform:translateX(-30px)}}
@keyframes icngBub{0%{transform:translateY(0);opacity:0}15%{opacity:.9}100%{transform:translateY(-46px);opacity:0}}
@keyframes icngGate{0%,100%{opacity:.45}50%{opacity:.95}}
@keyframes icngBlink{0%,90%,100%{transform:scaleY(0)}94%{transform:scaleY(1)}97%{transform:scaleY(0)}}
.ic-ng-fish{animation:icngSwim 3.6s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
.ic-ng-tail{animation:icngTail 1.2s ease-in-out infinite;transform-box:fill-box;transform-origin:100% 50%}
.ic-ng-fin{animation:icngFin 1.8s ease-in-out infinite;transform-box:fill-box;transform-origin:85% 10%}
.ic-ng-sc{animation:icngScale 2.4s ease-in-out infinite}
.ic-ng-s2{animation-delay:.3s}.ic-ng-s3{animation-delay:.6s}
.ic-ng-wave{animation:icngWave 2.6s linear infinite}
.ic-ng-w2{animation-duration:3.8s}
.ic-ng-bub{animation:icngBub 2.8s ease-out infinite;transform-box:fill-box;transform-origin:center}
.ic-ng-b2{animation-delay:.9s}.ic-ng-b3{animation-delay:1.8s}
.ic-ng-gate{animation:icngGate 4s ease-in-out infinite}
.ic-ng-lid{animation:icngBlink 5.4s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 0%}
@media (prefers-reduced-motion: reduce) { [class^="ic-"], [class*=" ic-"] { animation: none !important } }
`;

const DRAW = {
  owl: (size) => (
    <svg style={{ width: size, height: size, display: 'block' }} viewBox="0 0 240 240" role="img" aria-label="금테 안경을 쓴 부엉이가 가지에 앉아 시장을 살피고, 가슴의 위쪽 화살표 무늬가 차례로 빛나는 모습">
      <defs>
      <clipPath id="ic-ow-eyeL"><circle cx="96" cy="112" r="19" /></clipPath>
      <clipPath id="ic-ow-eyeR"><circle cx="144" cy="112" r="19" /></clipPath>
      <linearGradient id="ic-ow-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F3DFA8" /><stop offset="1" stopColor="#D9B56E" /></linearGradient>
      </defs>
      <ellipse className="ic-ow-shadow" cx="120" cy="214" rx="64" ry="6" fill="rgba(217,181,110,0.16)" />
      <path d="M34 202 L206 202" stroke="#D9B56E" strokeWidth="4" strokeLinecap="round" />
      <path d="M190 202 C 197 193 208 191 215 193 C 209 200 200 204 190 202Z" fill="#D9B56E" />
      <g className="ic-ow-body">
      <path d="M84 80 L75 45 L106 68 Z" fill="#1F2F4F" stroke="#D9B56E" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M156 80 L165 45 L134 68 Z" fill="#1F2F4F" stroke="#D9B56E" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M120 58 C 160 58 178 92 178 132 C 178 172 156 200 120 200 C 84 200 62 172 62 132 C 62 92 80 58 120 58Z" fill="#1F2F4F" stroke="#D9B56E" strokeWidth="2.5" />
      <path d="M66 122 C 54 148 58 180 88 196 C 81 174 79 150 83 128 Z" fill="#172440" stroke="#D9B56E" strokeWidth="2" strokeLinejoin="round" />
      <path d="M174 122 C 186 148 182 180 152 196 C 159 174 161 150 157 128 Z" fill="#172440" stroke="#D9B56E" strokeWidth="2" strokeLinejoin="round" />
      <path d="M120 142 C 143 142 153 159 151 177 C 149 191 137 197 120 197 C 103 197 91 191 89 177 C 87 159 97 142 120 142Z" fill="#F3EBDD" />
      <path className="ic-ow-chev" d="M109 187 L120 179 L131 187" stroke="#D9B56E" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path className="ic-ow-chev ic-ow-c2" d="M109 175 L120 167 L131 175" stroke="#D9B56E" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path className="ic-ow-chev ic-ow-c3" d="M109 163 L120 155 L131 163" stroke="#D9B56E" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="96" cy="112" r="19" fill="#F3EBDD" />
      <circle cx="144" cy="112" r="19" fill="#F3EBDD" />
      <g className="ic-ow-look">
      <circle cx="96" cy="114" r="8" fill="#0B1120" />
      <circle cx="144" cy="114" r="8" fill="#0B1120" />
      <circle cx="99" cy="110.5" r="2.4" fill="#FFFFFF" />
      <circle cx="147" cy="110.5" r="2.4" fill="#FFFFFF" />
      </g>
      <g clipPath="url(#ic-ow-eyeL)"><rect className="ic-ow-lid" x="74" y="92" width="44" height="42" fill="#1F2F4F" /></g>
      <g clipPath="url(#ic-ow-eyeR)"><rect className="ic-ow-lid" x="122" y="92" width="44" height="42" fill="#1F2F4F" /></g>
      <circle cx="96" cy="112" r="22" fill="none" stroke="url(#ic-ow-gold)" strokeWidth="3" />
      <circle cx="144" cy="112" r="22" fill="none" stroke="url(#ic-ow-gold)" strokeWidth="3" />
      <path d="M118 109 Q120 105 122 109" fill="none" stroke="#D9B56E" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M165 120 C 173 132 173 146 165 158" fill="none" stroke="#D9B56E" strokeWidth="1.4" strokeDasharray="1.5 3" strokeLinecap="round" />
      <path d="M120 123 L113 132 L120 143 L127 132Z" fill="url(#ic-ow-gold)" />
      <path d="M97 201 C 99 193 111 193 113 201" fill="#D9B56E" />
      <path d="M127 201 C 129 193 141 193 143 201" fill="#D9B56E" />
      </g>
      <g transform="translate(198 52)"><path className="ic-ow-tw" d="M0 -8 Q1.4 -1.4 8 0 Q1.4 1.4 0 8 Q-1.4 1.4 -8 0 Q-1.4 -1.4 0 -8Z" fill="#F3DFA8" /></g>
      <g transform="translate(40 76)"><path className="ic-ow-tw ic-ow-d1" d="M0 -5 Q0.9 -0.9 5 0 Q0.9 0.9 0 5 Q-0.9 0.9 -5 0 Q-0.9 -0.9 0 -5Z" fill="#F3DFA8" /></g>
    </svg>
  ),
  bull: (size) => (
    <svg style={{ width: size, height: size, display: 'block' }} viewBox="0 0 240 240" role="img" aria-label="떠오르는 금빛 해를 등지고 금빛 뿔에 빛이 흐르는 황소가 천천히 고개를 끄덕이는 모습">
      <defs>
      <linearGradient id="ic-bl-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#F3DFA8" /><stop offset="1" stopColor="#D9B56E" /></linearGradient>
      <radialGradient id="ic-bl-glow"><stop offset="0" stopColor="#F3DFA8" stopOpacity=".45" /><stop offset=".7" stopColor="#D9B56E" stopOpacity=".12" /><stop offset="1" stopColor="#D9B56E" stopOpacity="0" /></radialGradient>
      <clipPath id="ic-bl-horns"><path d="M90 94 C 70 96 50 84 46 58 C 46 51 51 49 55 54 C 63 70 77 78 97 80 Z" /><path d="M150 94 C 170 96 190 84 194 58 C 194 51 189 49 185 54 C 177 70 163 78 143 80 Z" /></clipPath>
      </defs>
      <circle className="ic-bl-sun" cx="120" cy="96" r="72" fill="url(#ic-bl-glow)" />
      <g className="ic-bl-rays"><path d="M196.0 96.0 L208.0 96.0" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" opacity="0.55" /><path d="M190.2 125.1 L201.3 129.7" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" opacity="0.55" /><path d="M173.7 149.7 L182.2 158.2" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" opacity="0.55" /><path d="M149.1 166.2 L153.7 177.3" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" opacity="0.55" /><path d="M120.0 172.0 L120.0 184.0" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" opacity="0.55" /><path d="M90.9 166.2 L86.3 177.3" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" opacity="0.55" /><path d="M66.3 149.7 L57.8 158.2" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" opacity="0.55" /><path d="M49.8 125.1 L38.7 129.7" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" opacity="0.55" /><path d="M44.0 96.0 L32.0 96.0" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" opacity="0.55" /><path d="M49.8 66.9 L38.7 62.3" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" opacity="0.55" /><path d="M66.3 42.3 L57.8 33.8" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" opacity="0.55" /><path d="M90.9 25.8 L86.3 14.7" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" opacity="0.55" /><path d="M120.0 20.0 L120.0 8.0" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" opacity="0.55" /><path d="M149.1 25.8 L153.7 14.7" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" opacity="0.55" /><path d="M173.7 42.3 L182.2 33.8" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" opacity="0.55" /><path d="M190.2 66.9 L201.3 62.3" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" opacity="0.55" /></g>
      <ellipse className="ic-bl-shadow" cx="120" cy="216" rx="52" ry="6" fill="rgba(217,181,110,0.16)" />
      <g className="ic-bl-head">
      <path d="M90 94 C 70 96 50 84 46 58 C 46 51 51 49 55 54 C 63 70 77 78 97 80 Z" fill="url(#ic-bl-gold)" stroke="#D9B56E" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M150 94 C 170 96 190 84 194 58 C 194 51 189 49 185 54 C 177 70 163 78 143 80 Z" fill="url(#ic-bl-gold)" stroke="#D9B56E" strokeWidth="1.5" strokeLinejoin="round" />
      <g clipPath="url(#ic-bl-horns)"><g className="ic-bl-shine"><rect x="22" y="40" width="12" height="70" fill="#FFFFFF" opacity="0.6" transform="skewX(-22)" /></g></g>
      <path d="M88 106 C 72 112 58 108 51 97 C 63 90 78 92 91 99 Z" fill="#172440" stroke="#D9B56E" strokeWidth="2" strokeLinejoin="round" />
      <path d="M152 106 C 168 112 182 108 189 97 C 177 90 162 92 149 99 Z" fill="#172440" stroke="#D9B56E" strokeWidth="2" strokeLinejoin="round" />
      <path d="M120 72 C 148 72 160 88 160 110 C 160 136 151 158 141 178 C 135 191 128 200 120 200 C 112 200 105 191 99 178 C 89 158 80 136 80 110 C 80 88 92 72 120 72Z" fill="#1F2F4F" stroke="#D9B56E" strokeWidth="2.5" />
      <path className="ic-bl-chev" d="M110 104 L120 95 L130 104" stroke="#D9B56E" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path className="ic-bl-chev ic-bl-c2" d="M110 92 L120 83 L130 92" stroke="#D9B56E" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <ellipse cx="101" cy="128" rx="7.5" ry="5.6" fill="#F3EBDD" />
      <ellipse cx="139" cy="128" rx="7.5" ry="5.6" fill="#F3EBDD" />
      <circle cx="102" cy="128.5" r="3.6" fill="#0B1120" />
      <circle cx="138" cy="128.5" r="3.6" fill="#0B1120" />
      <circle cx="103.2" cy="127.2" r="1.1" fill="#FFFFFF" />
      <circle cx="139.2" cy="127.2" r="1.1" fill="#FFFFFF" />
      <path d="M92 124 Q101 118 110 123" fill="none" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" />
      <path d="M148 124 Q139 118 130 123" fill="none" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" />
      <g className="ic-bl-muzzle">
      <ellipse cx="120" cy="173" rx="27" ry="21" fill="#F3EBDD" />
      <ellipse cx="110" cy="173" rx="4.5" ry="6" fill="#172440" />
      <ellipse cx="130" cy="173" rx="4.5" ry="6" fill="#172440" />
      <path d="M112 187 Q120 191 128 187" fill="none" stroke="#172440" strokeWidth="2" strokeLinecap="round" />
      </g>
      </g>
    </svg>
  ),
  turtle: (size) => (
    <svg style={{ width: size, height: size, display: 'block' }} viewBox="0 0 240 240" role="img" aria-label="등껍질의 금화가 아래에서부터 하나씩 차곡차곡 빛나며 쌓이는 거북이가 꾸준히 걸어가는 모습">
      <defs>
      <linearGradient id="ic-tt-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#F3DFA8" /><stop offset="1" stopColor="#D9B56E" /></linearGradient>
      </defs>
      <path className="ic-tt-road" d="M14 194 L226 194" stroke="#D9B56E" strokeWidth="3" strokeDasharray="2 10" strokeLinecap="round" opacity="0.7" />
      <path className="ic-tt-arrow" d="M124 70 L124 84 M117 77 L124 70 L131 77" stroke="#D9B56E" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path className="ic-tt-leg ic-tt-leg2" d="M152 166 L164 166 L166 182 Q166 188 160 188 L156 188 Q150 188 150 182 Z" fill="#172440" stroke="#D9B56E" strokeWidth="1.6" />
      <path className="ic-tt-leg" d="M92 166 L104 166 L106 182 Q106 188 100 188 L96 188 Q90 188 90 182 Z" fill="#172440" stroke="#D9B56E" strokeWidth="1.6" />
      <g className="ic-tt-bob">
      <path d="M58 160 L40 167 L58 170 Z" fill="#F3EBDD" stroke="#D9B56E" strokeWidth="1.6" strokeLinejoin="round" />
      <g className="ic-tt-head">
      <path d="M180 150 C 194 146 204 139 214 139 C 227 139 233 150 231 158 C 229 167 218 169 206 167 C 196 165 188 165 180 167 Z" fill="#F3EBDD" stroke="#D9B56E" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="218" cy="150" r="3.4" fill="#0B1120" />
      <circle cx="219.2" cy="148.8" r="1.1" fill="#FFFFFF" />
      <path d="M221 159 Q225 161.5 229 158" fill="none" stroke="#0B1120" strokeWidth="1.6" strokeLinecap="round" />
      </g>
      <path d="M56 160 C 60 116 91 92 124 92 C 157 92 188 116 192 160 Z" fill="#1F2F4F" stroke="#D9B56E" strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx="100" cy="147" r="9" fill="none" stroke="#D9B56E" strokeWidth="2" opacity="0.55" /><circle className="ic-tt-coin" cx="100" cy="147" r="9" fill="url(#ic-tt-gold)" stroke="#D9B56E" strokeWidth="2" /><circle cx="124" cy="147" r="9" fill="none" stroke="#D9B56E" strokeWidth="2" opacity="0.55" /><circle className="ic-tt-coin ic-tt-k2" cx="124" cy="147" r="9" fill="url(#ic-tt-gold)" stroke="#D9B56E" strokeWidth="2" /><circle cx="148" cy="147" r="9" fill="none" stroke="#D9B56E" strokeWidth="2" opacity="0.55" /><circle className="ic-tt-coin ic-tt-k3" cx="148" cy="147" r="9" fill="url(#ic-tt-gold)" stroke="#D9B56E" strokeWidth="2" /><circle cx="112" cy="128" r="9" fill="none" stroke="#D9B56E" strokeWidth="2" opacity="0.55" /><circle className="ic-tt-coin ic-tt-k4" cx="112" cy="128" r="9" fill="url(#ic-tt-gold)" stroke="#D9B56E" strokeWidth="2" /><circle cx="136" cy="128" r="9" fill="none" stroke="#D9B56E" strokeWidth="2" opacity="0.55" /><circle className="ic-tt-coin ic-tt-k5" cx="136" cy="128" r="9" fill="url(#ic-tt-gold)" stroke="#D9B56E" strokeWidth="2" /><circle cx="124" cy="109" r="9" fill="none" stroke="#D9B56E" strokeWidth="2" opacity="0.55" /><circle className="ic-tt-coin ic-tt-k6" cx="124" cy="109" r="9" fill="url(#ic-tt-gold)" stroke="#D9B56E" strokeWidth="2" />
      <path d="M52 160 L196 160 Q199 168 191 171 L57 171 Q49 168 52 160 Z" fill="#F3EBDD" stroke="#D9B56E" strokeWidth="2" strokeLinejoin="round" />
      <path d="M70 165.5 L178 165.5" stroke="#D9B56E" strokeWidth="1.6" strokeDasharray="1.5 7" strokeLinecap="round" />
      </g>
      <path className="ic-tt-leg ic-tt-leg2" d="M72 166 L86 166 L88 184 Q88 190 82 190 L76 190 Q70 190 70 184 Z" fill="#F3EBDD" stroke="#D9B56E" strokeWidth="2" />
      <path className="ic-tt-leg" d="M166 166 L180 166 L182 184 Q182 190 176 190 L170 190 Q164 190 164 184 Z" fill="#F3EBDD" stroke="#D9B56E" strokeWidth="2" />
    </svg>
  ),
  crane: (size) => (
    <svg style={{ width: size, height: size, display: 'block' }} viewBox="0 0 240 240" role="img" aria-label="금빛 해를 등지고 한 발로 선 학이 날개를 천천히 펴고 접으며 고개를 끄덕이는 모습">
      <defs>
      <radialGradient id="ic-hk-glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stopColor="#F3DFA8" stopOpacity="0.32" /><stop offset="1" stopColor="#F3DFA8" stopOpacity="0" /></radialGradient>
      <linearGradient id="ic-hk-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F3DFA8" /><stop offset="1" stopColor="#D9B56E" /></linearGradient>
      <clipPath id="ic-hk-eye"><circle cx="152.5" cy="34.5" r="2.6" /></clipPath>
      </defs>
      <g className="ic-hk-sun"><circle cx="152" cy="74" r="58" fill="url(#ic-hk-glow)" /><circle cx="152" cy="74" r="40" fill="none" stroke="#D9B56E" strokeWidth="1.2" strokeOpacity="0.45" /></g>
      <g className="ic-hk-cloud"><path d="M30 62 c0 -6 8 -8 11 -4 c2 -6 12 -6 13 1 c6 -1 8 7 2 8 h-24 c-5 0 -6 -5 -2 -5 Z" fill="none" stroke="#F3DFA8" strokeWidth="1.6" strokeLinejoin="round" /></g>
      <g className="ic-hk-cloud ic-hk-c2"><path d="M186 150 c0 -5 7 -7 9 -3 c2 -5 10 -5 11 1 c5 -1 7 6 2 7 h-20 c-4 0 -5 -4 -2 -5 Z" fill="none" stroke="#F3DFA8" strokeWidth="1.4" strokeLinejoin="round" strokeOpacity="0.8" /></g>
      <ellipse className="ic-hk-rip" cx="114" cy="203" rx="16" ry="3.2" fill="none" stroke="#D9B56E" strokeWidth="1.4" />
      <ellipse className="ic-hk-rip ic-hk-r2" cx="114" cy="203" rx="16" ry="3.2" fill="none" stroke="#D9B56E" strokeWidth="1.4" />
      <path d="M44 203 L92 203 M136 203 L196 203" stroke="#D9B56E" strokeWidth="3" strokeLinecap="round" strokeOpacity="0.55" />
      <g className="ic-hk-body">
      <path d="M114 136 L114 202" stroke="#D9B56E" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M106 202 L124 202" stroke="#D9B56E" strokeWidth="3" strokeLinecap="round" />
      <path d="M120 135 L104 150 L117 158" fill="none" stroke="#D9B56E" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M84 118 C 70 124 61 136 58 152 C 68 144 77 139 90 134 Z" fill="#1F2F4F" stroke="#D9B56E" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M93 126 C 83 134 77 145 76 158 C 84 150 91 144 102 138 Z" fill="#172440" stroke="#D9B56E" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M147 96 C 157 110 151 130 129 136 C 109 141 87 136 75 124 C 69 118 71 110 79 106 C 97 96 127 86 147 96 Z" fill="#F3EBDD" stroke="#D9B56E" strokeWidth="2.2" />
      <g className="ic-hk-wing">
      <path d="M142 98 C 120 86 92 92 74 110 C 92 109 110 112 124 116 C 135 113 143 107 142 98 Z" fill="#F3EBDD" stroke="#D9B56E" strokeWidth="2" strokeLinejoin="round" />
      <path d="M74 110 C 88 107 104 109 116 114 C 102 119 86 119 74 110 Z" fill="#1F2F4F" stroke="#D9B56E" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M126 100 C 116 98 104 100 94 105" fill="none" stroke="#D9B56E" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M131 106 C 121 104 110 106 101 109" fill="none" stroke="#D9B56E" strokeWidth="1.5" strokeLinecap="round" />
      </g>
      <g className="ic-hk-neck">
      <path d="M142 102 C 158 84 136 64 147 42" fill="none" stroke="#D9B56E" strokeWidth="11" strokeLinecap="round" />
      <path d="M142 102 C 158 84 136 64 147 42" fill="none" stroke="#1F2F4F" strokeWidth="7" strokeLinecap="round" />
      <path d="M157 34 C 166 35 176 37 187 40 C 176 41.5 166 41.5 157 40 Z" fill="url(#ic-hk-gold)" />
      <circle cx="149" cy="36" r="10" fill="#1F2F4F" stroke="#D9B56E" strokeWidth="2" />
      <ellipse cx="147.5" cy="27" rx="5" ry="3.2" fill="url(#ic-hk-gold)" />
      <path d="M142 33 C 140 39 143 44 148 45 C 146 41 146 37 142 33 Z" fill="#F3EBDD" />
      <circle cx="152.5" cy="34.5" r="2.6" fill="#F3EBDD" />
      <circle cx="153" cy="34.8" r="1.4" fill="#0B1120" />
      <g clipPath="url(#ic-hk-eye)"><rect className="ic-hk-lid" x="149" y="31.5" width="7" height="6.5" fill="#1F2F4F" /></g>
      </g>
      </g>
      <g transform="translate(206 92)"><path className="ic-hk-tw" d="M0 -7 Q1.2 -1.2 7 0 Q1.2 1.2 0 7 Q-1.2 1.2 -7 0 Q-1.2 -1.2 0 -7Z" fill="#F3DFA8" /></g>
      <g transform="translate(92 40)"><path className="ic-hk-tw ic-hk-d1" d="M0 -5 Q0.9 -0.9 5 0 Q0.9 0.9 0 5 Q-0.9 0.9 -5 0 Q-0.9 -0.9 0 -5Z" fill="#F3DFA8" /></g>
    </svg>
  ),
  deer: (size) => (
    <svg style={{ width: size, height: size, display: 'block' }} viewBox="0 0 240 240" role="img" aria-label="금빛 뿔 끝마다 엽전이 차례로 빛나는 사슴이 귀를 쫑긋하며 고개를 살짝 기울이는 모습">
      <defs>
      <radialGradient id="ic-sr-glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stopColor="#F3DFA8" stopOpacity="0.3" /><stop offset="1" stopColor="#F3DFA8" stopOpacity="0" /></radialGradient>
      <linearGradient id="ic-sr-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F3DFA8" /><stop offset="1" stopColor="#D9B56E" /></linearGradient>
      <clipPath id="ic-sr-eyeL"><ellipse cx="104" cy="104" rx="7.5" ry="8.5" /></clipPath>
      <clipPath id="ic-sr-eyeR"><ellipse cx="136" cy="104" rx="7.5" ry="8.5" /></clipPath>
      </defs>
      <circle className="ic-sr-glow" cx="120" cy="58" r="66" fill="url(#ic-sr-glow)" />
      <ellipse className="ic-sr-shadow" cx="120" cy="214" rx="58" ry="5.5" fill="rgba(217,181,110,0.16)" />
      <path d="M104 146 C 100 164 92 184 80 204 L 160 204 C 148 184 140 164 136 146 Z" fill="#172440" stroke="#D9B56E" strokeWidth="2" strokeLinejoin="round" />
      <path d="M120 166 C 131 171 138 186 141 204 L 99 204 C 102 186 109 171 120 166 Z" fill="#F3EBDD" />
      <circle cx="99" cy="184" r="2.6" fill="#F3EBDD" fillOpacity="0.85" />
      <circle cx="93" cy="195" r="2" fill="#F3EBDD" fillOpacity="0.85" />
      <circle cx="141" cy="184" r="2.6" fill="#F3EBDD" fillOpacity="0.85" />
      <circle cx="147" cy="195" r="2" fill="#F3EBDD" fillOpacity="0.85" />
      <g className="ic-sr-head">
      <g fill="none" stroke="url(#ic-sr-gold)" strokeWidth="5" strokeLinecap="round">
      <path d="M106 72 C 98 58 88 46 84 28" />
      <path d="M94 52 C 86 48 78 47 70 40" />
      <path d="M89 41 C 92 34 96 28 101 22" />
      <path d="M134 72 C 142 58 152 46 156 28" />
      <path d="M146 52 C 154 48 162 47 170 40" />
      <path d="M151 41 C 148 34 144 28 139 22" />
      </g>
      <g className="ic-sr-coin"><circle cx="84" cy="26" r="6" fill="url(#ic-sr-gold)" /><rect x="82.2" y="24.2" width="3.6" height="3.6" fill="#0B1120" /></g>
      <g className="ic-sr-coin ic-sr-k2"><circle cx="69" cy="39" r="6" fill="url(#ic-sr-gold)" /><rect x="67.2" y="37.2" width="3.6" height="3.6" fill="#0B1120" /></g>
      <g className="ic-sr-coin ic-sr-k3"><circle cx="102" cy="20" r="6" fill="url(#ic-sr-gold)" /><rect x="100.2" y="18.2" width="3.6" height="3.6" fill="#0B1120" /></g>
      <g className="ic-sr-coin ic-sr-k4"><circle cx="138" cy="20" r="6" fill="url(#ic-sr-gold)" /><rect x="136.2" y="18.2" width="3.6" height="3.6" fill="#0B1120" /></g>
      <g className="ic-sr-coin ic-sr-k5"><circle cx="171" cy="39" r="6" fill="url(#ic-sr-gold)" /><rect x="169.2" y="37.2" width="3.6" height="3.6" fill="#0B1120" /></g>
      <g className="ic-sr-coin ic-sr-k6"><circle cx="156" cy="26" r="6" fill="url(#ic-sr-gold)" /><rect x="154.2" y="24.2" width="3.6" height="3.6" fill="#0B1120" /></g>
      <g className="ic-sr-earL">
      <path d="M94 86 C 76 77 61 79 52 88 C 64 98 80 98 95 95 Z" fill="#1F2F4F" stroke="#D9B56E" strokeWidth="2" strokeLinejoin="round" />
      <path d="M89 89 C 77 85 67 86 60 89 C 70 94 80 94 89 92 Z" fill="#F3EBDD" fillOpacity="0.9" />
      </g>
      <g className="ic-sr-earR">
      <path d="M146 86 C 164 77 179 79 188 88 C 176 98 160 98 145 95 Z" fill="#1F2F4F" stroke="#D9B56E" strokeWidth="2" strokeLinejoin="round" />
      <path d="M151 89 C 163 85 173 86 180 89 C 170 94 160 94 151 92 Z" fill="#F3EBDD" fillOpacity="0.9" />
      </g>
      <path d="M120 70 C 142 70 152 86 150 106 C 148 124 139 140 131 152 C 127 158 113 158 109 152 C 101 140 92 124 90 106 C 88 86 98 70 120 70 Z" fill="#1F2F4F" stroke="#D9B56E" strokeWidth="2.5" />
      <path d="M120 80 L 124 88 L 120 96 L 116 88 Z" fill="url(#ic-sr-gold)" />
      <path d="M120 126 C 131 126 136 138 132 148 C 129 156 111 156 108 148 C 104 138 109 126 120 126 Z" fill="#F3EBDD" />
      <ellipse cx="120" cy="139" rx="6.5" ry="4.2" fill="#0B1120" />
      <path d="M115 148 Q 120 152 125 148" fill="none" stroke="#0B1120" strokeWidth="1.6" strokeLinecap="round" />
      <ellipse cx="104" cy="104" rx="7.5" ry="8.5" fill="#F3EBDD" />
      <ellipse cx="136" cy="104" rx="7.5" ry="8.5" fill="#F3EBDD" />
      <ellipse cx="104.5" cy="105" rx="5.2" ry="6.2" fill="#0B1120" />
      <ellipse cx="135.5" cy="105" rx="5.2" ry="6.2" fill="#0B1120" />
      <circle cx="106.5" cy="102" r="1.9" fill="#FFFFFF" />
      <circle cx="137.5" cy="102" r="1.9" fill="#FFFFFF" />
      <g clipPath="url(#ic-sr-eyeL)"><rect className="ic-sr-lid" x="95" y="95" width="18" height="18" fill="#1F2F4F" /></g>
      <g clipPath="url(#ic-sr-eyeR)"><rect className="ic-sr-lid" x="127" y="95" width="18" height="18" fill="#1F2F4F" /></g>
      <path d="M95 97 Q 104 92 113 97" fill="none" stroke="#D9B56E" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M127 97 Q 136 92 145 97" fill="none" stroke="#D9B56E" strokeWidth="1.8" strokeLinecap="round" />
      </g>
      <g transform="translate(204 92)"><path className="ic-sr-tw" d="M0 -7 Q1.2 -1.2 7 0 Q1.2 1.2 0 7 Q-1.2 1.2 -7 0 Q-1.2 -1.2 0 -7Z" fill="#F3DFA8" /></g>
      <g transform="translate(36 120)"><path className="ic-sr-tw ic-sr-d1" d="M0 -5 Q0.9 -0.9 5 0 Q0.9 0.9 0 5 Q-0.9 0.9 -5 0 Q-0.9 -0.9 0 -5Z" fill="#F3DFA8" /></g>
    </svg>
  ),
  carp: (size) => (
    <svg style={{ width: size, height: size, display: 'block' }} viewBox="0 0 240 240" role="img" aria-label="금빛 문을 향해 물살을 거슬러 오르는 잉어가 꼬리를 흔들고, 비늘이 차례로 빛나며 물방울이 올라가는 모습">
      <defs>
      <radialGradient id="ic-ng-glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stopColor="#F3DFA8" stopOpacity="0.3" /><stop offset="1" stopColor="#F3DFA8" stopOpacity="0" /></radialGradient>
      <linearGradient id="ic-ng-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#F3DFA8" /><stop offset="1" stopColor="#D9B56E" /></linearGradient>
      <clipPath id="ic-ng-eye"><circle cx="164" cy="104" r="5.2" /></clipPath>
      </defs>
      <g className="ic-ng-gate">
      <circle cx="182" cy="58" r="44" fill="url(#ic-ng-glow)" />
      <path d="M160 76 L160 46 M204 76 L204 46" stroke="#D9B56E" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M154 46 C 168 38 196 38 210 46" fill="none" stroke="#D9B56E" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M158 54 L206 54" stroke="#D9B56E" strokeWidth="1.6" strokeLinecap="round" />
      </g>
      <g className="ic-ng-wave"><path d="M-30 188 q7.5 -6 15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0" fill="none" stroke="#D9B56E" strokeWidth="2.4" strokeLinecap="round" /></g>
      <g className="ic-ng-wave ic-ng-w2"><path d="M-30 200 q7.5 -5 15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0" fill="none" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" strokeOpacity="0.55" /></g>
      <circle className="ic-ng-bub" cx="190" cy="92" r="3" fill="none" stroke="#F3DFA8" strokeWidth="1.4" />
      <circle className="ic-ng-bub ic-ng-b2" cx="195" cy="100" r="2.2" fill="none" stroke="#F3DFA8" strokeWidth="1.3" />
      <circle className="ic-ng-bub ic-ng-b3" cx="186" cy="98" r="2.6" fill="none" stroke="#F3DFA8" strokeWidth="1.3" />
      <g transform="rotate(-12 120 118)">
      <g className="ic-ng-fish">
      <g className="ic-ng-tail"><path d="M74 118 C 62 108 52 96 40 88 C 44 102 47 111 51 118 C 47 125 44 134 40 148 C 52 140 62 128 74 118 Z" fill="url(#ic-ng-gold)" stroke="#D9B56E" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M66 116 L48 100 M66 120 L48 136" stroke="#1F2F4F" strokeWidth="1.2" strokeLinecap="round" strokeOpacity="0.6" /></g>
      <path d="M98 96 C 108 80 126 78 140 90 C 128 90 114 92 105 99 Z" fill="url(#ic-ng-gold)" stroke="#D9B56E" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M98 140 C 94 150 86 154 78 156 C 82 148 86 143 92 139 Z" fill="url(#ic-ng-gold)" />
      <path d="M178 116 C 170 96 140 88 110 94 C 92 98 78 108 70 118 C 78 128 92 138 110 142 C 140 148 170 138 178 116 Z" fill="#1F2F4F" stroke="#D9B56E" strokeWidth="2.4" />
      <path d="M174 122 C 164 134 140 140 116 138 C 104 137 92 132 84 126 C 110 130 150 130 174 122 Z" fill="#F3EBDD" />
      <g fill="none" stroke="#D9B56E" strokeWidth="1.7" strokeLinecap="round">
      <g className="ic-ng-sc"><path d="M94 104 q 6 7 12 0" /><path d="M90 116 q 6 7 12 0" /><path d="M96 126 q 6 6 12 0" /></g>
      <g className="ic-ng-sc ic-ng-s2"><path d="M110 100 q 6 7 12 0" /><path d="M106 112 q 6 7 12 0" /><path d="M112 123 q 6 6 12 0" /></g>
      <g className="ic-ng-sc ic-ng-s3"><path d="M126 99 q 6 7 12 0" /><path d="M122 111 q 6 7 12 0" /><path d="M128 122 q 6 6 12 0" /></g>
      </g>
      <path d="M155 100 C 149 110 149 124 155 134" fill="none" stroke="#D9B56E" strokeWidth="2" strokeLinecap="round" />
      <g className="ic-ng-fin"><path d="M146 130 C 144 142 136 148 128 150 C 132 142 136 136 140 131 Z" fill="url(#ic-ng-gold)" stroke="#D9B56E" strokeWidth="1.2" strokeLinejoin="round" /></g>
      <circle cx="164" cy="104" r="5.2" fill="#F3EBDD" />
      <circle cx="165" cy="104.5" r="3" fill="#0B1120" />
      <circle cx="166.2" cy="103" r="1.1" fill="#FFFFFF" />
      <g clipPath="url(#ic-ng-eye)"><rect className="ic-ng-lid" x="158" y="98.5" width="12" height="11" fill="#1F2F4F" /></g>
      <path d="M176 120 C 185 124 188 132 182 137" fill="none" stroke="#F3DFA8" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M173 123 C 179 130 178 137 172 140" fill="none" stroke="#F3DFA8" strokeWidth="1.4" strokeLinecap="round" />
      </g>
      </g>
    </svg>
  ),
};

// size = 숫자(px) 또는 CSS 길이('min(236px, 56vw)')
export default function IntroCharacter({ kind, size = 236 }) {
  const draw = DRAW[kind];
  if (!draw) return null;
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      {draw(size)}
    </>
  );
}
