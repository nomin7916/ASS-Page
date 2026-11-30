// Deterministic timeline engine: everything on screen is a pure function of time t (seconds).
const W = 1080, H = 1920;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const P = (t, a, d) => clamp((t - a) / d);
const E = {
  lin: t => t,
  outCubic: t => 1 - Math.pow(1 - t, 3),
  inCubic: t => t * t * t,
  inOutCubic: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t, s = 1.9) => (t <= 0 ? 0 : 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2)),
  outElastic: t => (t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI) / 3) + 1),
  outQuint: t => 1 - Math.pow(1 - t, 5),
};
// pseudo random (deterministic)
function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

function el(parent, tag, cls, html, style) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined && html !== null) e.innerHTML = html;
  if (style) Object.assign(e.style, style);
  parent.appendChild(e);
  return e;
}
function img(parent, src, cls, style) {
  const e = el(parent, 'img', cls, null, style);
  e.src = src;
  return e;
}
function tf(e, { x = 0, y = 0, s = 1, r = 0, o = 1, sx, sy } = {}) {
  const scale = sx !== undefined ? `scale(${sx}, ${sy})` : `scale(${s})`;
  e.style.transform = `translate(${x}px, ${y}px) ${scale} rotate(${r}deg)`;
  e.style.opacity = o;
}
// words wrapped in spans for staggered reveals
function words(parent, text, cls, style) {
  const box = el(parent, 'div', cls, null, style);
  const parts = text.split(/(<br>|\s+)(?![^<]*>)/).filter(Boolean);
  const spans = [];
  for (const p of parts) {
    if (p === '<br>') { el(box, 'br'); continue; }
    if (/^\s+$/.test(p)) { box.appendChild(document.createTextNode(' ')); continue; }
    const s = el(box, 'span', 'w', p, { display: 'inline-block' });
    spans.push(s);
  }
  box.spans = spans;
  return box;
}
function popWords(box, lt, at, gap = 0.08, dur = 0.35, kind = 'pop') {
  box.spans.forEach((s, i) => {
    const k = P(lt, at + i * gap, dur);
    if (kind === 'pop') tf(s, { s: 0.3 + 0.7 * E.outBack(k), o: clamp(k * 3), y: (1 - E.outCubic(k)) * 30 });
    else if (kind === 'up') tf(s, { y: (1 - E.outCubic(k)) * 70, o: clamp(k * 2) });
    else if (kind === 'drop') tf(s, { y: -(1 - E.outBack(k)) * 120, o: clamp(k * 3), r: (1 - k) * (i % 2 ? 8 : -8) });
  });
}
function typeText(e, full, lt, at, cps = 16, cursor = true) {
  const k = Math.max(0, lt - at) * cps;
  const shown = Array.from(full).slice(0, Math.floor(k)).join('');
  const done = Math.floor(k) >= Array.from(full).length;
  const blink = cursor && (!done || Math.floor(lt * 2.5) % 2 === 0);
  e.innerHTML = shown.replace(/\n/g, '<br>') + (blink ? '<span style="opacity:.8">▌</span>' : '');
}

const STAGE = document.getElementById('stage');
let SCENES = [];
let GLOBALS = [];
let TL = window.TL || null;

function setup(def) {
  document.getElementById('styleCss').textContent = def.css || '';
  if (def.stageBg) STAGE.style.background = def.stageBg;
  for (const s of def.scenes) {
    const root = el(STAGE, 'div', 'scene');
    root.dataset.id = s.id;
    const st = s.build(root) || {};
    SCENES.push({ ...s, root, st });
  }
  for (const g of def.globals || []) {
    const root = el(STAGE, 'div', 'full');
    root.style.pointerEvents = 'none';
    const st = g.build(root) || {};
    GLOBALS.push({ ...g, root, st });
  }
}

function seek(t) {
  const tl = window.TL;
  for (const s of SCENES) {
    const seg = tl.scenes.find(x => x.id === s.id);
    if (!seg) { s.root.style.display = 'none'; continue; }
    const pre = s.pre || 0, post = s.post || 0;
    const on = t >= seg.start - pre && t < seg.end + post;
    s.root.style.display = on ? 'block' : 'none';
    if (on) s.render(t - seg.start, seg.end - seg.start, s.st, t, seg);
  }
  for (const g of GLOBALS) g.render(t, g.st, tl);
}

window.__init = async function (styleName) {
  const def = window.STYLES[styleName];
  setup(def);
  const imgs = Array.from(document.images);
  await Promise.all(imgs.map(i => (i.complete ? Promise.resolve() : new Promise(r => { i.onload = i.onerror = r; }))));
  await document.fonts.ready;
  // force-load each font face used
  const fams = ['BHS', 'Jua', 'DoHyeon', 'SerifKR', 'SansKR', 'Gowun', 'Gaegu'];
  await Promise.all(fams.map(f => document.fonts.load(`900 40px ${f}`, '가貝A').catch(() => null)));
  await Promise.all(fams.map(f => document.fonts.load(`40px ${f}`, '가貝A').catch(() => null)));
  seek(0);
  return true;
};
window.seek = seek;
