// @ts-nocheck
// 고점·저점 표시(사용자 요청 2026-12-23 — M-STOCK 형식 「→ 14,219(26.10.07), -22.08%」) — 모든 차트가 이 모양 하나를 쓴다.
//   글·자리·% 셈 = src/watchlistChart.ts(extremeRest·placeExtremes·pairExtremes·rateExtremes) · 여기는 그리기만.
//   ⚠️ recharts 차트에는 <Customized component={ExtremeLayer} marks={useMemo 값} />로만 넣는다(마크마다 ReferenceDot을 직접 자식으로 두면 그림 전체가 다시 셈된다).
import React from 'react';
import { extremeEm, placeExtremes } from '../watchlistChart';

/** 놓인 표시 하나. p = placeExtremes 결과 · val = 굵은 값 · rest = 「(날짜), %」 · dot = 선 차트에서 고점·저점 자리의 작은 점 */
export function ExtremeMark({ p, kd, x, y, val, rest, color, bg, dot = false }) {
  if (!p) return null;
  const { side, tx, ty, fs, ax, ay, lead } = p;
  const at = { x: tx, y: ty, textAnchor: side === 1 ? 'start' : 'end', fontSize: fs };
  const body = <><tspan fontWeight={700}>{val}</tspan><tspan>{rest}</tspan></>;
  const arrow = ax == null ? '' : `M${ax - side * 6} ${ay}H${ax + side * 5}M${ax + side * 1.5} ${ay - 3.5}L${ax + side * 5.5} ${ay}L${ax + side * 1.5} ${ay + 3.5}`;
  return (
    <g pointerEvents="none" data-ext={kd}>
      {lead && <line x1={lead[0]} y1={lead[1]} x2={lead[2]} y2={lead[3]} stroke={color} strokeWidth={1} strokeOpacity={0.8} />}
      {dot && <circle cx={x} cy={y} r={2.8} fill={color} stroke={bg} strokeWidth={1} />}
      {arrow && <path d={arrow} fill="none" stroke={bg} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />}
      {arrow && <path d={arrow} fill="none" stroke={color} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />}
      <text {...at} fill={bg} stroke={bg} strokeWidth={3} strokeLinejoin="round" aria-hidden="true">{body}</text>
      <text {...at} fill={color}>{body}</text>
    </g>
  );
}

/** 표시 여러 개를 자리까지 정해 그린다. marks = [{ key, kd, x, y, val, rest, color, dot, must }] — 앞에 둔 것이 자리를 먼저 갖는다. */
export function ExtremeMarks({ marks, box, blocks, bg }) {
  const list = marks || [];
  const at = placeExtremes(list.map((m) => ({ kd: m.kd, x: m.x, y: m.y, em: extremeEm(m.val) * 1.04 + extremeEm(m.rest), must: m.must })), box, blocks);
  return <>{list.map(({ key, ...m }, i) => <ExtremeMark key={key} {...m} p={at[i]} bg={bg} />)}</>;
}

/**
 * recharts <Customized>용 — marks = [{ key, kd, d(날짜), v(축 값), axisId, val, rest, color, dot, must }] · 축 눈금은 차트가 넘겨 준다.
 * tags = 피해 갈 글 [{ v(축 값), axisId, text, dy, d }] — 오른쪽 끝에 붙은 글(매입가 태그 등), d가 있으면 그 날짜에서 시작하는 글.
 */
export function ExtremeLayer({ xAxisMap, yAxisMap, offset, marks, tags, hide = false, bg = '#0b1120' }) {
  const xa = xAxisMap && Object.values(xAxisMap)[0];
  if (hide || !xa || !xa.scale || !offset || !marks || !marks.length) return null;
  const half = typeof xa.scale.bandwidth === 'function' ? xa.scale.bandwidth() / 2 : 0;
  const xOf = (d) => Number(xa.scale(d)) + half;
  const yOf = (id, v) => { const ya = yAxisMap && yAxisMap[id ?? 0]; return ya && ya.scale ? Number(ya.scale(v)) : NaN; };
  const list = marks.map((m) => ({ ...m, x: xOf(m.d), y: yOf(m.axisId, m.v) })).filter((m) => Number.isFinite(m.x) && Number.isFinite(m.y));
  const x1 = offset.left + offset.width;
  const box = { x0: offset.left + 2, x1: x1 - 2, y0: Math.max(0, offset.top - 4), y1: offset.top + offset.height - 1 };
  const blocks = (tags || []).map((t) => {
    const w = extremeEm(t.text) * 10.5 + 12, y = yOf(t.axisId, t.v) + (t.dy || 0), at = t.d ? xOf(t.d) : x1 - w - 4;
    return { x0: at, x1: at + w, y0: y - 9, y1: y + 9 };
  }).filter((b) => Number.isFinite(b.x0) && Number.isFinite(b.y0));
  return <g className="ext-layer"><ExtremeMarks marks={list} box={box} blocks={blocks} bg={bg} /></g>;
}
