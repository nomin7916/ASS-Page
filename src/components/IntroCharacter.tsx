// @ts-nocheck
// 로딩 캐릭터(2026-12-16 사용자 확정 — 품격형 시안 D·E·F) — 인트로 목록(src/introVideo.ts)에서 `char`가 있는 항목을 영상 대신 그린다.
// 부엉이(지혜·재물) · 황소(상승장) · 거북이(장기·복리). 남색·금색·상아색 한 벌 — 그림은 시안 그대로(viewBox 240).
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
