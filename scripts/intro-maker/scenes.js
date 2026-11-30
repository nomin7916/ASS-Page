// Three draft styles for the money-history intro (9:16, 1080x1920). Same beats, different looks.
// Safe zone: the app's HUD sits on the top ~220px — keep key text below y=230.
const IMG = {
  shellA: 'dl/cowrie_currency.jpg', shellB: 'dl/cowrie_shang2.jpg', shellC: 'dl/cowrie_shang.jpg',
  stater: 'dl/stater_2.jpg', staterW: 'dl/stater_dp23090.jpg', gold: 'dl/gold_bars.jpg', ingot: 'dl/gold_ingots.jpg',
  usd100: 'dl/dollar100.jpg', usd1: 'dl/dollar1.jpg',
};
const CREDIT = '참고 도서: 홍춘욱 『돈의 역사』 · 사진: Wikimedia Commons (CC0·퍼블릭 도메인)';
const HANJA = [
  { c: '財', m: '재물 재', parts: ['貝', '才'] },
  { c: '貨', m: '재화 화', parts: ['化', '貝'] },
  { c: '買', m: '살 매', parts: ['罒', '貝'] },
  { c: '貯', m: '쌓을 저', parts: ['貝', '宁'] },
];
const CHAIN = ['🐚', '🪙', '🥇', '💵', '📱'];

function kenburns(e, lt, dur, a, b) {
  const k = E.inOutCubic(clamp(lt / dur));
  tf(e, { s: lerp(a[0], b[0], k), x: lerp(a[1], b[1], k), y: lerp(a[2], b[2], k) });
}
function fadeIO(lt, dur, i = 0.25, o = 0.18) {
  return Math.min(clamp(lt / i), clamp((dur - lt) / o));
}
const outline = (px, c = '#000') => {
  const s = [];
  for (let a = 0; a < 16; a++) { const r = (a / 16) * Math.PI * 2; s.push(`${(Math.cos(r) * px).toFixed(1)}px ${(Math.sin(r) * px).toFixed(1)}px 0 ${c}`); }
  return s.join(',');
};

window.STYLES = {};

// ───────────────────────────── A · 숏츠 다큐 ─────────────────────────────
STYLES.A = {
  stageBg: '#000',
  css: `
  .A-cap { font-family: BHS; font-size: 108px; line-height: 1.14; color: #fff; letter-spacing: -1px; text-shadow: ${outline(5)}, 0 12px 24px rgba(0,0,0,.7); }
  .A-cap .y, .A-y { color: #FFE14D; }
  .A-big { font-size: 132px; }
  .A-sub { font-family: DoHyeon; font-size: 60px; color: #fff; background: rgba(0,0,0,.62); padding: 12px 30px; border-radius: 16px; display: inline-block; }
  .A-chip { font-family: BHS; font-size: 46px; color: #fff; background: #E63946; padding: 8px 24px 10px; border-radius: 12px; display: inline-block; letter-spacing: 1px; }
  .A-year { font-family: BHS; font-size: 112px; color: #FFE14D; text-shadow: ${outline(4)}, 0 8px 18px rgba(0,0,0,.6); }
  .A-shade { background: linear-gradient(180deg, rgba(0,0,0,.70) 0%, rgba(0,0,0,.05) 24%, rgba(0,0,0,0) 46%, rgba(0,0,0,.78) 70%, rgba(0,0,0,.94) 100%); }
  .A-chain span { display: inline-block; font-family: 'Noto Color Emoji'; font-size: 64px; margin: 0 18px; }
  .A-hj { font-family: SerifKR; font-weight: 900; }
  .A-eq { font-family: BHS; font-size: 84px; color: #fff; text-shadow: ${outline(4)}; }
  .A-eq .hj { font-size: 104px; }
  .A-eq .g { color: #FFD23F; }
  .A-eq small { font-family: DoHyeon; font-size: 50px; color: #cfd3dc; margin-left: 18px; }
  `,
  scenes: [
    {
      id: 'hook',
      build(r) {
        const bg = img(r, IMG.shellB, 'cover', { filter: 'blur(16px) brightness(.32) saturate(1.2)' });
        const l1 = words(r, '최초의 돈은', 'A-cap abs center-x', { top: '690px' });
        const l2 = words(r, '무엇이었을까?', 'A-cap A-big abs center-x', { top: '830px', color: '#FFE14D' });
        const q = el(r, 'div', 'abs center-x emoji', '🤔', { top: '1080px', fontSize: '220px' });
        return { bg, l1, l2, q };
      },
      render(lt, dur, s) {
        kenburns(s.bg, lt, dur, [1.25, 0, 0], [1.4, 0, -40]);
        popWords(s.l1, lt, 0.05, 0.1);
        popWords(s.l2, lt, 0.45, 0.12);
        const k = P(lt, 0.9, 0.4);
        tf(s.q, { s: E.outBack(k) * (1 + 0.06 * Math.sin(lt * 9)), r: Math.sin(lt * 6) * 8, o: clamp(k * 3) });
      },
    },
    {
      id: 'shell',
      build(r) {
        const bg = img(r, IMG.shellA, 'cover');
        el(r, 'div', 'full A-shade');
        const c1 = words(r, '정답은', 'A-cap abs center-x', { top: '1120px' });
        const c2 = words(r, '조개껍데기 🐚', 'A-cap A-big abs center-x A-y', { top: '1255px' });
        const sub = el(r, 'div', 'abs center-x', '<span class="A-sub">작고 · 단단하고 · 셀 수 있어서!</span>', { top: '1480px' });
        return { bg, c1, c2, sub };
      },
      render(lt, dur, s) {
        kenburns(s.bg, lt, dur, [1.12, 40, 0], [1.32, -30, -60]);
        popWords(s.c1, lt, 0.08);
        popWords(s.c2, lt, 0.3, 0.12);
        const k = P(lt, 1.2, 0.35);
        tf(s.sub, { y: (1 - E.outCubic(k)) * 40, o: k });
      },
    },
    {
      id: 'bei',
      build(r) {
        el(r, 'div', 'full', null, { background: 'radial-gradient(ellipse at 50% 35%, #2a2350 0%, #0d0b1d 70%)' });
        const dots = [];
        for (let i = 0; i < 26; i++) dots.push(el(r, 'div', 'abs', null, { width: '10px', height: '10px', borderRadius: '50%', background: '#FFD23F', left: `${hash(i) * 1080}px`, top: '0px', boxShadow: '0 0 14px #FFD23F' }));
        const cap = words(r, '‘돈’ 한자엔<br>조개가 숨어 있다!', 'A-cap abs center-x', { top: '250px', fontSize: '92px' });
        const big = el(r, 'div', 'abs center-x A-hj', '貝', { top: '470px', fontSize: '360px', lineHeight: '1', color: '#FFD23F', textShadow: '0 0 40px rgba(255,210,63,.7), 0 10px 0 #9c6b00' });
        const lab = el(r, 'div', 'abs center-x', '<span class="A-sub">조개 패(貝)</span>', { top: '860px' });
        const rows = HANJA.map((h, i) => el(r, 'div', 'abs center-x A-eq',
          `<span class="hj A-hj">${h.c}</span> = ${h.parts.map(p => `<span class="hj A-hj ${p === '貝' ? 'g' : ''}">${p}</span>`).join(' + ')}<small>${h.m}</small>`,
          { top: `${1010 + i * 165}px` }));
        return { dots, cap, big, lab, rows };
      },
      render(lt, dur, s) {
        s.dots.forEach((d, i) => tf(d, { y: ((hash(i + 9) * 1920 - lt * (60 + hash(i + 3) * 120)) % 1920 + 1920) % 1920, o: 0.25 + 0.5 * hash(i + 1) }));
        popWords(s.cap, lt, 0.05, 0.1);
        const k = P(lt, 0.15, 0.5);
        tf(s.big, { s: lerp(2.4, 1, E.outBack(k, 1.4)), o: clamp(k * 2), r: (1 - k) * -12 });
        tf(s.lab, { o: P(lt, 0.6, 0.3) });
        s.rows.forEach((row, i) => { const q = P(lt, 1.0 + i * 0.32, 0.35); tf(row, { x: (1 - E.outCubic(q)) * 700, o: q }); });
      },
    },
    {
      id: 'coin',
      build(r) {
        const bg = img(r, IMG.stater, 'cover');
        el(r, 'div', 'full A-shade');
        const c1 = words(r, '세계 최초의 동전', 'A-cap abs center-x', { top: '1120px' });
        const c2 = words(r, '리디아 금화 🪙', 'A-cap A-big abs center-x A-y', { top: '1255px' });
        const sub = el(r, 'div', 'abs center-x', '<span class="A-sub">기원전 600년경 · 지금의 튀르키예</span>', { top: '1480px' });
        return { bg, c1, c2, sub };
      },
      render(lt, dur, s) {
        kenburns(s.bg, lt, dur, [1.0, 0, 120], [1.35, 0, 160]);
        popWords(s.c1, lt, 0.08);
        popWords(s.c2, lt, 0.3, 0.12);
        const k = P(lt, 1.0, 0.35);
        tf(s.sub, { y: (1 - E.outCubic(k)) * 40, o: k });
      },
    },
    {
      id: 'gold',
      build(r) {
        const bg = img(r, IMG.gold, 'cover');
        el(r, 'div', 'full A-shade');
        const c1 = words(r, '녹슬지 않는 금 ✨', 'A-cap abs center-x', { top: '1120px' });
        const c2 = words(r, '세계의 돈이 되다', 'A-cap A-big abs center-x A-y', { top: '1255px' });
        const sub = el(r, 'div', 'abs center-x', '<span class="A-sub">1800년대 금본위제 · 지폐 = 금 보관증</span>', { top: '1480px' });
        return { bg, c1, c2, sub };
      },
      render(lt, dur, s) {
        kenburns(s.bg, lt, dur, [1.1, -60, 0], [1.3, 60, -40]);
        popWords(s.c1, lt, 0.08);
        popWords(s.c2, lt, 0.3, 0.12);
        const k = P(lt, 1.0, 0.35);
        tf(s.sub, { y: (1 - E.outCubic(k)) * 40, o: k });
      },
    },
    {
      id: 'dollar',
      build(r) {
        const bg = img(r, IMG.usd100, 'cover');
        el(r, 'div', 'full A-shade');
        const a1 = words(r, '1944 브레턴우즈', 'A-cap abs center-x', { top: '1120px' });
        const a2 = words(r, '달러 = 세계의 돈 💵', 'A-cap A-big abs center-x A-y', { top: '1255px' });
        const b1 = words(r, '1971 닉슨 쇼크', 'A-cap abs center-x', { top: '1120px' });
        const b2 = words(r, '달러, 금과 작별 👋', 'A-cap A-big abs center-x A-y', { top: '1255px' });
        const sub = el(r, 'div', 'abs center-x', '<span class="A-sub">금 1온스 = 35달러</span>', { top: '1480px' });
        const sub2 = el(r, 'div', 'abs center-x', '<span class="A-sub">이제 돈은 ‘믿음’으로 움직인다</span>', { top: '1480px' });
        return { bg, a1, a2, b1, b2, sub, sub2 };
      },
      render(lt, dur, s) {
        kenburns(s.bg, lt, dur, [1.25, 200, 0], [1.4, -160, 0]);
        const half = dur * 0.5;
        const first = lt < half;
        [s.a1, s.a2, s.sub].forEach(e => (e.style.display = first ? 'block' : 'none'));
        [s.b1, s.b2, s.sub2].forEach(e => (e.style.display = first ? 'none' : 'block'));
        const l = first ? lt : lt - half;
        popWords(first ? s.a1 : s.b1, l, 0.05);
        popWords(first ? s.a2 : s.b2, l, 0.22, 0.1);
        const k = P(l, 0.55, 0.3);
        tf(first ? s.sub : s.sub2, { y: (1 - E.outCubic(k)) * 40, o: k });
      },
    },
    {
      id: 'end',
      build(r) {
        el(r, 'div', 'full', null, { background: 'radial-gradient(ellipse at 50% 40%, #33260a 0%, #070707 72%)' });
        const sweep = el(r, 'div', 'abs', null, { left: '-600px', top: '-200px', width: '400px', height: '2400px', background: 'linear-gradient(90deg, transparent, rgba(255,214,90,.16), transparent)', transform: 'rotate(18deg)' });
        const chain = el(r, 'div', 'abs center-x A-chain', CHAIN.map((e, i) => `<span>${e}</span>${i < CHAIN.length - 1 ? '<span style="font-family:BHS;font-size:44px;color:#FFE14D;margin:0">→</span>' : ''}`).join(''), { top: '640px' });
        const t1 = words(r, '돈은 지금도 변신 중!', 'A-cap abs center-x', { top: '860px', fontSize: '96px' });
        const load = el(r, 'div', 'abs center-x', '', { top: '1090px', fontFamily: 'DoHyeon', fontSize: '60px', color: '#fff' });
        const bar = el(r, 'div', 'abs', null, { left: '290px', top: '1200px', width: '500px', height: '12px', borderRadius: '6px', background: 'rgba(255,255,255,.15)', overflow: 'hidden' });
        const fill = el(bar, 'div', null, null, { height: '100%', width: '0%', background: 'linear-gradient(90deg,#FFE14D,#FF9F1C)' });
        const brand = el(r, 'div', 'abs center-x', 'NOMINFI', { top: '1380px', fontFamily: 'BHS', fontSize: '150px', letterSpacing: '14px', color: '#FFD23F', textShadow: '0 0 40px rgba(255,210,63,.45)' });
        const credit = el(r, 'div', 'abs center-x', CREDIT, { top: '1800px', fontFamily: 'DoHyeon', fontSize: '28px', color: 'rgba(255,255,255,.55)' });
        return { sweep, chain, t1, load, bar, fill, brand, credit };
      },
      render(lt, dur, s) {
        tf(s.sweep, { x: lerp(0, 2200, E.inOutCubic(P(lt, 0.2, 1.6))), r: 18 });
        const spans = Array.from(s.chain.children);
        spans.forEach((sp, i) => { const k = P(lt, 0.05 + i * 0.08, 0.3); tf(sp, { s: E.outBack(k), o: clamp(k * 3), y: Math.sin(lt * 6 + i) * 6 }); });
        popWords(s.t1, lt, 0.5, 0.1);
        const dots = '.'.repeat(1 + (Math.floor(lt * 4) % 3));
        s.load.textContent = `내 자산 불러오는 중${dots}`;
        tf(s.load, { o: P(lt, 0.8, 0.3) });
        tf(s.bar, { o: P(lt, 0.8, 0.3) });
        s.fill.style.width = `${Math.round(100 * E.outCubic(P(lt, 0.8, dur - 0.8)))}%`;
        const kb = P(lt, 1.0, 0.45);
        tf(s.brand, { s: lerp(0.6, 1, E.outBack(kb)), o: kb });
        tf(s.credit, { o: P(lt, 1.2, 0.4) });
      },
    },
  ],
  globals: [
    {
      build(r) {
        const chip = el(r, 'div', 'abs', '<span class="A-chip">💰 1분 돈의 역사</span>', { left: '60px', top: '250px' });
        const yr = el(r, 'div', 'abs A-year', '', { left: '60px', top: '330px' });
        const chain = el(r, 'div', 'abs center-x A-chain', CHAIN.slice(0, 4).map(e => `<span>${e}</span>`).join(''), { top: '1650px' });
        const flash = el(r, 'div', 'full', null, { background: '#fff', opacity: 0 });
        return { chip, yr, chain, flash };
      },
      render(t, s, tl) {
        const seg = tl.scenes.find(x => t >= x.start && t < x.end) || tl.scenes[tl.scenes.length - 1];
        const YEARS = { shell: 'BC 1600', coin: 'BC 600', gold: '1800s', dollar: t - seg.start < (seg.end - seg.start) / 2 ? '1944' : '1971' };
        const idx = { shell: 0, coin: 1, gold: 2, dollar: 3 }[seg.id];
        const showTop = seg.id !== 'hook' && seg.id !== 'end' && seg.id !== 'bei';
        tf(s.chip, { o: showTop ? 1 : 0 });
        const yv = YEARS[seg.id];
        s.yr.textContent = yv || '';
        const ky = P(t - seg.start, 0, 0.3);
        tf(s.yr, { y: (1 - E.outCubic(ky)) * 50, o: yv ? ky : 0 });
        tf(s.chain, { o: idx === undefined ? 0 : 1 });
        Array.from(s.chain.children).forEach((sp, i) => tf(sp, { s: i === idx ? 1.35 + 0.05 * Math.sin(t * 8) : 0.85, o: i === idx ? 1 : i < idx ? 0.75 : 0.3 }));
        const since = t - seg.start;
        s.flash.style.opacity = seg.id === 'hook' ? 0 : (0.55 * (1 - clamp(since / 0.14))).toFixed(3);
      },
    },
  ],
};

// ───────────────────────────── B · 팝 스티커 ─────────────────────────────
const B_COL = { hook: '#FFE27A', shell: '#9FE7D3', bei: '#FFC2A8', coin: '#CDB8FF', gold: '#FFD36E', dollar: '#A8E6A1', end: '#BFE3FF' };
function bBack(r, id) {
  const bg = el(r, 'div', 'full', null, { backgroundColor: B_COL[id], backgroundImage: 'radial-gradient(rgba(255,255,255,.45) 4px, transparent 4.5px)', backgroundSize: '52px 52px' });
  const rays = el(r, 'div', 'abs', null, { left: '-460px', top: '-0px', width: '2000px', height: '2000px', borderRadius: '50%', background: 'repeating-conic-gradient(rgba(255,255,255,.22) 0deg 9deg, transparent 9deg 18deg)' });
  return { bg, rays };
}
function bRays(s, t) { tf(s.rays, { r: t * 10, s: 1.1 }); }
function bSticker(r, src, { x, y, w, h, round = 34, fit = 'cover', pos = 'center' }) {
  const box = el(r, 'div', 'abs', null, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, borderRadius: `${round}px`, background: '#fff', padding: '22px', boxSizing: 'border-box', boxShadow: '0 26px 40px rgba(0,0,0,.22)' });
  img(box, src, null, { width: '100%', height: '100%', objectFit: fit, objectPosition: pos, borderRadius: `${Math.max(0, round - 18)}px`, display: 'block' });
  return box;
}
function bDrop(e, lt, at, rot) {
  const k = P(lt, at, 0.55);
  tf(e, { y: -(1 - E.outBack(k, 1.6)) * 900, r: rot + Math.sin(lt * 3) * 1.2 + (1 - k) * 12, o: clamp(k * 4) });
}
function bubble(r, html, top, size = 84) {
  return el(r, 'div', 'abs center-x', `<span class="B-bubble" style="font-size:${size}px">${html}</span>`, { top: `${top}px` });
}
function popIn(e, lt, at, dur = 0.4, rot = 0) { const k = P(lt, at, dur); tf(e, { s: E.outBack(k, 2.2), o: clamp(k * 4), r: rot }); }
STYLES.B = {
  stageBg: '#FFE27A',
  css: `
  .B-title { font-family: Jua; font-size: 132px; line-height: 1.1; color: #23243A; text-shadow: 0 10px 0 #fff, ${outline(6, '#fff')}; }
  .B-hl { color: #FF4F64; }
  .B-bubble { font-family: Jua; color: #23243A; background: #fff; border-radius: 56px; padding: 26px 48px 30px; display: inline-block; box-shadow: 0 14px 0 rgba(35,36,58,.16); position: relative; border: 6px solid #23243A; }
  .B-bubble:after { content: ''; position: absolute; left: 50%; bottom: -36px; margin-left: -26px; border: 26px solid transparent; border-top: 30px solid #23243A; border-bottom: 0; }
  .B-tag { font-family: Jua; font-size: 56px; color: #fff; background: #23243A; border-radius: 999px; padding: 12px 34px 16px; display: inline-block; margin: 0 10px; }
  .B-card { position: absolute; width: 430px; height: 330px; background: #fff; border-radius: 40px; border: 6px solid #23243A; box-shadow: 0 16px 0 rgba(35,36,58,.18); text-align: center; }
  .B-card .c { font-family: SerifKR; font-weight: 900; font-size: 150px; line-height: 1; margin-top: 30px; color: #23243A; }
  .B-card .m { font-family: Jua; font-size: 52px; color: #23243A; margin-top: 12px; }
  .B-card .p { font-family: SerifKR; font-weight: 900; font-size: 44px; color: #8a8ca8; }
  .B-card .p b { color: #FF4F64; }
  .B-stamp { font-family: SerifKR; font-weight: 900; color: #E0303A; border: 22px solid #E0303A; border-radius: 50%; width: 460px; height: 460px; line-height: 400px; font-size: 300px; text-align: center; box-sizing: border-box; background: rgba(255,255,255,.55); }
  `,
  scenes: [
    {
      id: 'hook',
      build(r) {
        const b = bBack(r, 'hook');
        const t1 = words(r, '최초의 돈은', 'B-title abs center-x', { top: '470px' });
        const t2 = words(r, '<span class="B-hl">뭐</span>였을까?', 'B-title abs center-x', { top: '640px', fontSize: '160px' });
        const q = el(r, 'div', 'abs center-x emoji', '🤔', { top: '1000px', fontSize: '300px' });
        const qs = [0, 1, 2, 3].map(i => el(r, 'div', 'abs emoji', '❓', { left: `${[120, 820, 160, 800][i]}px`, top: `${[380, 420, 1350, 1300][i]}px`, fontSize: '120px' }));
        return { ...b, t1, t2, q, qs };
      },
      render(lt, dur, s, t) {
        bRays(s, t);
        popWords(s.t1, lt, 0.05, 0.1, 0.4, 'drop');
        popWords(s.t2, lt, 0.4, 0.1, 0.4, 'drop');
        const k = P(lt, 0.85, 0.45);
        tf(s.q, { s: E.outElastic(k), r: Math.sin(lt * 7) * 10, o: clamp(k * 4) });
        s.qs.forEach((e, i) => { const kk = P(lt, 0.3 + i * 0.15, 0.4); tf(e, { s: E.outBack(kk), r: Math.sin(lt * 5 + i) * 18, y: Math.sin(lt * 4 + i * 2) * 14, o: clamp(kk * 3) }); });
      },
    },
    {
      id: 'shell',
      build(r) {
        const b = bBack(r, 'shell');
        const st = bSticker(r, IMG.shellB, { x: 110, y: 300, w: 860, h: 760 });
        const emo = [0, 1, 2].map(i => el(r, 'div', 'abs emoji', '🐚', { left: `${[60, 860, 780][i]}px`, top: `${[230, 980, 260][i]}px`, fontSize: '130px' }));
        const bub = bubble(r, '정답! <span class="B-hl">조개껍데기</span> 🐚', 1150, 90);
        const tags = el(r, 'div', 'abs center-x', ['작아요', '튼튼해요', '셀 수 있어요'].map(x => `<span class="B-tag">${x}</span>`).join(''), { top: '1460px' });
        return { ...b, st, emo, bub, tags };
      },
      render(lt, dur, s, t) {
        bRays(s, t);
        bDrop(s.st, lt, 0.0, -4);
        s.emo.forEach((e, i) => popIn(e, lt, 0.45 + i * 0.12, 0.4, Math.sin(lt * 4 + i) * 15));
        popIn(s.bub, lt, 0.6, 0.45);
        Array.from(s.tags.children).forEach((e, i) => popIn(e, lt, 1.3 + i * 0.22, 0.35, i % 2 ? 3 : -3));
      },
    },
    {
      id: 'bei',
      build(r) {
        const b = bBack(r, 'bei');
        const cap = words(r, '‘돈’ 한자엔<br>조개가 쏙!', 'B-title abs center-x', { top: '250px', fontSize: '110px' });
        const stamp = el(r, 'div', 'abs B-stamp', '貝', { left: '310px', top: '530px' });
        const cards = HANJA.map((h, i) => {
          const c = el(r, 'div', 'B-card', `<div class="c">${h.c}</div><div class="m">${h.m}</div><div class="p">${h.parts.map(p => (p === '貝' ? `<b>${p}</b>` : p)).join(' + ')}</div>`,
            { left: `${[90, 560, 90, 560][i]}px`, top: `${[1040, 1040, 1400, 1400][i]}px` });
          return c;
        });
        return { ...b, cap, stamp, cards };
      },
      render(lt, dur, s, t) {
        bRays(s, t);
        popWords(s.cap, lt, 0.05, 0.1, 0.4, 'drop');
        const k = P(lt, 0.35, 0.25);
        const shake = lt > 0.6 && lt < 0.85 ? Math.sin(lt * 90) * 8 : 0;
        tf(s.stamp, { s: lerp(2.6, 1, E.inCubic(k)), r: -10, o: clamp(k * 3), x: shake });
        s.cards.forEach((c, i) => popIn(c, lt, 1.0 + i * 0.25, 0.4, i % 2 ? 3 : -3));
      },
    },
    {
      id: 'coin',
      build(r) {
        const b = bBack(r, 'coin');
        const st = bSticker(r, IMG.staterW, { x: 190, y: 330, w: 700, h: 700, round: 350, fit: 'cover' });
        st.firstChild.style.transform = 'scale(1.7)';
        st.style.overflow = 'hidden';
        const bub = bubble(r, '세계 최초 <span class="B-hl">동전</span> 등장! 🪙', 1150, 84);
        const tags = el(r, 'div', 'abs center-x', ['기원전 600년경', '리디아'].map(x => `<span class="B-tag">${x}</span>`).join(''), { top: '1460px' });
        const sp = [0, 1, 2].map(i => el(r, 'div', 'abs emoji', '✨', { left: `${[150, 830, 820][i]}px`, top: `${[330, 360, 900][i]}px`, fontSize: '110px' }));
        return { ...b, st, bub, tags, sp };
      },
      render(lt, dur, s, t) {
        bRays(s, t);
        const k = P(lt, 0, 0.7);
        const spin = Math.cos((1 - E.outCubic(k)) * Math.PI * 4);
        tf(s.st, { sx: spin * E.outBack(k), sy: E.outBack(k), o: clamp(k * 4) });
        popIn(s.bub, lt, 0.6, 0.45);
        Array.from(s.tags.children).forEach((e, i) => popIn(e, lt, 1.2 + i * 0.22, 0.35, i % 2 ? 3 : -3));
        s.sp.forEach((e, i) => tf(e, { s: 0.6 + 0.5 * Math.abs(Math.sin(lt * 4 + i * 2)), o: P(lt, 0.5 + i * 0.1, 0.2) }));
      },
    },
    {
      id: 'gold',
      build(r) {
        const b = bBack(r, 'gold');
        const st = bSticker(r, IMG.gold, { x: 110, y: 320, w: 860, h: 700 });
        const bub = bubble(r, '반짝반짝 <span class="B-hl">금</span> = 세계의 돈 ✨', 1150, 80);
        const tags = el(r, 'div', 'abs center-x', ['녹슬지 않아요', '나눠 써요'].map(x => `<span class="B-tag">${x}</span>`).join(''), { top: '1460px' });
        const sp = [0, 1, 2, 3].map(i => el(r, 'div', 'abs emoji', '✨', { left: `${[80, 880, 860, 120][i]}px`, top: `${[260, 300, 900, 960][i]}px`, fontSize: '120px' }));
        return { ...b, st, bub, tags, sp };
      },
      render(lt, dur, s, t) {
        bRays(s, t);
        bDrop(s.st, lt, 0.0, 4);
        popIn(s.bub, lt, 0.6, 0.45);
        Array.from(s.tags.children).forEach((e, i) => popIn(e, lt, 1.2 + i * 0.22, 0.35, i % 2 ? 3 : -3));
        s.sp.forEach((e, i) => tf(e, { s: 0.5 + 0.6 * Math.abs(Math.sin(lt * 5 + i * 1.7)), r: lt * 60, o: P(lt, 0.4 + i * 0.1, 0.2) }));
      },
    },
    {
      id: 'dollar',
      build(r) {
        const b = bBack(r, 'dollar');
        const st2 = bSticker(r, IMG.usd1, { x: 140, y: 280, w: 820, h: 400, round: 26, fit: 'cover' });
        const st = bSticker(r, IMG.usd100, { x: 100, y: 560, w: 880, h: 430, round: 26, fit: 'cover' });
        const b1 = bubble(r, '1944 <span class="B-hl">달러</span>가 세계의 돈 💵', 1150, 80);
        const b2 = bubble(r, '1971 금이랑 <span class="B-hl">헤어짐</span> 👋', 1150, 84);
        const tags = el(r, 'div', 'abs center-x', '<span class="B-tag">금 1온스 = 35달러</span>', { top: '1460px' });
        const tags2 = el(r, 'div', 'abs center-x', '<span class="B-tag">이제 돈은 ‘믿음’으로!</span>', { top: '1460px' });
        return { ...b, st, st2, b1, b2, tags, tags2 };
      },
      render(lt, dur, s, t) {
        bRays(s, t);
        bDrop(s.st2, lt, 0.0, 3);
        bDrop(s.st, lt, 0.15, -3);
        const half = dur * 0.5, first = lt < half, l = first ? lt : lt - half;
        s.b1.style.display = s.tags.style.display = first ? 'block' : 'none';
        s.b2.style.display = s.tags2.style.display = first ? 'none' : 'block';
        popIn(first ? s.b1 : s.b2, l, first ? 0.45 : 0.0, 0.4);
        popIn((first ? s.tags : s.tags2).firstChild, l, first ? 0.8 : 0.3, 0.35, -2);
      },
    },
    {
      id: 'end',
      build(r) {
        const b = bBack(r, 'end');
        const chain = el(r, 'div', 'abs center-x', CHAIN.map(e => `<span class="emoji" style="display:inline-block;font-size:120px;margin:0 8px">${e}</span>`).join(''), { top: '520px' });
        const t1 = words(r, '돈은 계속<br><span class="B-hl">변신</span> 중!', 'B-title abs center-x', { top: '760px', fontSize: '124px' });
        const pill = el(r, 'div', 'abs center-x', '<span class="B-tag" style="font-size:60px">내 자산 불러오는 중</span>', { top: '1150px' });
        const brand = el(r, 'div', 'abs center-x', 'NOMINFI', { top: '1330px', fontFamily: 'Jua', fontSize: '150px', letterSpacing: '10px', color: '#23243A', textShadow: `${outline(6, '#fff')}, 0 12px 0 #fff` });
        const credit = el(r, 'div', 'abs center-x', CREDIT, { top: '1800px', fontFamily: 'Jua', fontSize: '28px', color: 'rgba(35,36,58,.6)' });
        return { ...b, chain, t1, pill, brand, credit };
      },
      render(lt, dur, s, t) {
        bRays(s, t);
        Array.from(s.chain.children).forEach((sp, i) => { const k = P(lt, 0.05 + i * 0.1, 0.35); tf(sp, { s: E.outBack(k, 2.4), y: -Math.abs(Math.sin(lt * 6 + i * 0.8)) * 30, o: clamp(k * 3) }); });
        popWords(s.t1, lt, 0.45, 0.1, 0.4, 'drop');
        const dots = '.'.repeat(1 + (Math.floor(lt * 4) % 3));
        s.pill.firstChild.textContent = `내 자산 불러오는 중${dots}`;
        popIn(s.pill, lt, 0.9, 0.35);
        popIn(s.brand, lt, 1.1, 0.45);
        tf(s.credit, { o: P(lt, 1.3, 0.4) });
      },
    },
  ],
  globals: [
    {
      build(r) {
        const wipe = el(r, 'div', 'full', null, { background: '#23243A' });
        return { wipe };
      },
      render(t, s, tl) {
        // diagonal swipe between scenes
        const seg = tl.scenes.find(x => t >= x.start && t < x.end) || tl.scenes[0];
        const since = t - seg.start;
        const k = clamp(since / 0.22);
        if (seg.id === 'hook' || k >= 1) { s.wipe.style.opacity = 0; return; }
        s.wipe.style.opacity = 1;
        s.wipe.style.background = B_COL[seg.id];
        s.wipe.style.clipPath = `polygon(${lerp(0, 120, E.inOutCubic(k))}% 0, 140% 0, 140% 100%, ${lerp(-20, 100, E.inOutCubic(k))}% 100%)`;
      },
    },
  ],
};

// ───────────────────────────── C · 레트로 타임머신 ─────────────────────────────
function paperTexture() {
  const c = document.createElement('canvas');
  c.width = 540; c.height = 960;
  const g = c.getContext('2d');
  g.fillStyle = '#E9D9B8'; g.fillRect(0, 0, 540, 960);
  const id = g.getImageData(0, 0, 540, 960);
  for (let i = 0; i < id.data.length; i += 4) {
    const n = (hash(i * 0.37) - 0.5) * 26;
    id.data[i] += n; id.data[i + 1] += n * 0.95; id.data[i + 2] += n * 0.8;
  }
  g.putImageData(id, 0, 0);
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(120,80,30,${0.02 + hash(i + 5) * 0.04})`; g.beginPath(); g.arc(hash(i) * 540, hash(i + 77) * 960, 20 + hash(i + 3) * 90, 0, 7); g.fill(); }
  return c.toDataURL('image/jpeg', 0.9);
}
let PAPER = null;
function cBack(r, dark = false) {
  if (!PAPER) PAPER = paperTexture();
  el(r, 'div', 'full', null, { backgroundImage: `url(${PAPER})`, backgroundSize: '1080px 1920px', filter: dark ? 'brightness(.35) sepia(.6)' : 'none' });
  el(r, 'div', 'full', null, { background: 'radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 45%, rgba(60,35,10,.55) 100%)' });
}
function cPrint(r, src, { x, y, w, h, sep = 0.85 }) {
  const box = el(r, 'div', 'abs', null, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, background: '#F6EEDC', padding: '20px 20px 70px', boxSizing: 'border-box', boxShadow: '0 20px 34px rgba(50,30,10,.45)' });
  const im = img(box, src, null, { width: '100%', height: '100%', objectFit: 'cover', display: 'block', filter: `sepia(${sep}) contrast(1.05) brightness(.96)` });
  const tape1 = el(box, 'div', 'abs', null, { left: '-40px', top: '-18px', width: '200px', height: '56px', background: 'rgba(240,225,180,.75)', transform: 'rotate(-28deg)' });
  const tape2 = el(box, 'div', 'abs', null, { right: '-40px', top: '-18px', width: '200px', height: '56px', background: 'rgba(240,225,180,.75)', transform: 'rotate(28deg)' });
  box.im = im;
  return box;
}
function cIn(e, lt, at, rot) { const k = P(lt, at, 0.6); tf(e, { y: (1 - E.outCubic(k)) * 120, r: rot + (1 - k) * -6, s: lerp(1.08, 1, E.outCubic(k)), o: clamp(k * 2) }); }
STYLES.C = {
  stageBg: '#E9D9B8',
  css: `
  .C-t { font-family: Gowun; font-weight: 700; font-size: 84px; line-height: 1.28; color: #3B2412; text-align: center; }
  .C-s { font-family: Gowun; font-weight: 700; font-size: 50px; color: #6b4a2a; text-align: center; }
  .C-plate { font-family: SerifKR; font-weight: 900; font-size: 72px; color: #3B2412; background: linear-gradient(180deg,#d8b56a,#a87f2f); border: 6px solid #5b3d12; border-radius: 14px; padding: 6px 30px 10px; display: inline-block; box-shadow: 0 8px 18px rgba(50,30,10,.4); letter-spacing: 4px; }
  .C-orn { font-family: Gowun; font-weight: 700; font-size: 46px; color: #8a5a2b; letter-spacing: 6px; }
  .C-hj { font-family: SerifKR; font-weight: 900; color: #2a1708; }
  `,
  scenes: [
    {
      id: 'hook',
      build(r) {
        cBack(r);
        const orn = el(r, 'div', 'abs center-x C-orn', '— 돈의 역사 —', { top: '520px' });
        const t = el(r, 'div', 'abs center-x C-t', '', { top: '700px', fontSize: '110px' });
        const q = el(r, 'div', 'abs center-x C-hj', '?', { top: '1050px', fontSize: '300px', color: '#8a5a2b' });
        return { orn, t, q };
      },
      render(lt, dur, s) {
        tf(s.orn, { o: P(lt, 0, 0.5) });
        typeText(s.t, '최초의 돈은\n무엇이었을까', lt, 0.2, 9);
        const k = P(lt, 1.6, 0.6);
        tf(s.q, { o: k * (0.75 + 0.25 * Math.sin(lt * 5)), s: lerp(1.4, 1, E.outCubic(k)) });
      },
    },
    {
      id: 'shell',
      build(r) {
        cBack(r);
        const pr = cPrint(r, IMG.shellA, { x: 140, y: 360, w: 800, h: 760 });
        const t = el(r, 'div', 'abs center-x C-t', '', { top: '1250px' });
        const s2 = el(r, 'div', 'abs center-x C-s', '작고, 단단하고, 셀 수 있었으니까.', { top: '1530px' });
        return { pr, t, s2 };
      },
      render(lt, dur, s) {
        cIn(s.pr, lt, 0, -3);
        typeText(s.t, '조개껍데기가\n최초의 돈이었다', lt, 0.5, 11);
        tf(s.s2, { o: P(lt, 2.2, 0.5) });
      },
    },
    {
      id: 'bei',
      build(r) {
        cBack(r);
        el(r, 'div', 'full', null, { background: 'rgba(255,250,235,.35)' });
        const t = el(r, 'div', 'abs center-x C-t', '', { top: '260px', fontSize: '76px' });
        const big = el(r, 'div', 'abs center-x C-hj', '貝', { top: '470px', fontSize: '400px', lineHeight: '1.05' });
        const seal = el(r, 'div', 'abs C-hj', '패', { left: '700px', top: '820px', width: '120px', height: '120px', lineHeight: '120px', fontSize: '80px', color: '#fff', background: '#B3261E', borderRadius: '14px', textAlign: 'center' });
        const row = el(r, 'div', 'abs center-x', HANJA.map(h => `<span style="display:inline-block;margin:0 22px;text-align:center"><span class="C-hj" style="font-size:150px;display:block;line-height:1.1">${h.c}</span><span class="C-s" style="font-size:40px">${h.m}</span></span>`).join(''), { top: '1150px' });
        const s2 = el(r, 'div', 'abs center-x C-s', '모두 貝(조개 패)가 들어 있다', { top: '1560px' });
        return { t, big, seal, row, s2 };
      },
      render(lt, dur, s) {
        typeText(s.t, '그래서 돈과 관련된 한자엔', lt, 0.05, 14, false);
        const k = P(lt, 0.4, 0.9);
        s.big.style.clipPath = `inset(0 0 ${Math.round((1 - E.outCubic(k)) * 100)}% 0)`;
        tf(s.big, { o: 1 });
        const ks = P(lt, 1.3, 0.2);
        tf(s.seal, { s: lerp(1.8, 1, E.inCubic(ks)), o: ks, r: -6 });
        Array.from(s.row.children).forEach((e, i) => { const q = P(lt, 1.6 + i * 0.25, 0.4); tf(e, { y: (1 - E.outCubic(q)) * 60, o: q }); });
        tf(s.s2, { o: P(lt, 2.7, 0.4) });
      },
    },
    {
      id: 'coin',
      build(r) {
        cBack(r);
        const pr = cPrint(r, IMG.stater, { x: 170, y: 380, w: 740, h: 740 });
        const t = el(r, 'div', 'abs center-x C-t', '', { top: '1250px' });
        const s2 = el(r, 'div', 'abs center-x C-s', '리디아 · 지금의 튀르키예', { top: '1530px' });
        return { pr, t, s2 };
      },
      render(lt, dur, s) {
        cIn(s.pr, lt, 0, 3);
        typeText(s.t, '기원전 600년경\n세계 최초의 동전', lt, 0.45, 12);
        tf(s.s2, { o: P(lt, 2.0, 0.5) });
      },
    },
    {
      id: 'gold',
      build(r) {
        cBack(r);
        const pr = cPrint(r, IMG.gold, { x: 120, y: 380, w: 840, h: 740, sep: 0.6 });
        const t = el(r, 'div', 'abs center-x C-t', '', { top: '1250px' });
        const s2 = el(r, 'div', 'abs center-x C-s', '1800년대 · 지폐는 금 보관증', { top: '1530px' });
        return { pr, t, s2 };
      },
      render(lt, dur, s) {
        cIn(s.pr, lt, 0, -2);
        s.pr.im.style.filter = `sepia(${lerp(0.75, 0.15, P(lt, 0.5, 1.5)).toFixed(2)}) contrast(1.05) saturate(${lerp(1, 1.3, P(lt, 0.5, 1.5)).toFixed(2)})`;
        typeText(s.t, '녹슬지 않는 금,\n세계의 돈이 되다', lt, 0.45, 12);
        tf(s.s2, { o: P(lt, 2.0, 0.5) });
      },
    },
    {
      id: 'dollar',
      build(r) {
        cBack(r);
        const pr = cPrint(r, IMG.usd100, { x: 90, y: 470, w: 900, h: 520, sep: 0.1 });
        const t = el(r, 'div', 'abs center-x C-t', '', { top: '1170px' });
        const t2 = el(r, 'div', 'abs center-x C-t', '', { top: '1400px', fontSize: '70px', color: '#8a2b1b' });
        return { pr, t, t2 };
      },
      render(lt, dur, s) {
        cIn(s.pr, lt, 0, 2);
        typeText(s.t, '1944, 달러가\n세계의 돈으로', lt, 0.3, 14, false);
        typeText(s.t2, '1971, 금과의 약속 끝', lt, 1.7, 14);
      },
    },
    {
      id: 'end',
      build(r) {
        el(r, 'div', 'full', null, { background: 'radial-gradient(ellipse at 50% 40%, #3a2a0e 0%, #0b0703 75%)' });
        const t = el(r, 'div', 'abs center-x C-t', '', { top: '560px', color: '#F3E3C0', fontSize: '80px' });
        const chain = el(r, 'div', 'abs center-x', CHAIN.map(e => `<span class="emoji" style="display:inline-block;font-size:100px;margin:0 14px">${e}</span>`).join(''), { top: '880px' });
        const load = el(r, 'div', 'abs center-x C-s', '', { top: '1110px', color: '#d8c49a' });
        const brand = el(r, 'div', 'abs center-x', 'NOMINFI', { top: '1300px', fontFamily: 'SerifKR', fontWeight: 900, fontSize: '140px', letterSpacing: '16px', background: 'linear-gradient(180deg,#FFE7A3,#C8912E)', WebkitBackgroundClip: 'text', color: 'transparent' });
        const credit = el(r, 'div', 'abs center-x C-s', CREDIT, { top: '1800px', fontSize: '27px', color: 'rgba(243,227,192,.55)' });
        return { t, chain, load, brand, credit };
      },
      render(lt, dur, s) {
        typeText(s.t, '그리고 지금,\n돈은 숫자가 되었다', lt, 0.05, 16);
        Array.from(s.chain.children).forEach((sp, i) => { const k = P(lt, 0.9 + i * 0.1, 0.35); tf(sp, { s: E.outBack(k), o: clamp(k * 3) }); });
        const dots = '.'.repeat(1 + (Math.floor(lt * 4) % 3));
        s.load.textContent = `내 자산 불러오는 중${dots}`;
        tf(s.load, { o: P(lt, 1.2, 0.3) });
        const kb = P(lt, 1.3, 0.6);
        tf(s.brand, { o: kb, s: lerp(0.9, 1, E.outCubic(kb)) });
        tf(s.credit, { o: P(lt, 1.5, 0.4) });
      },
    },
  ],
  globals: [
    {
      build(r) {
        const plate = el(r, 'div', 'abs center-x', '<span class="C-plate"></span>', { top: '250px' });
        const grain = document.createElement('canvas');
        grain.width = 270; grain.height = 480;
        Object.assign(grain.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', opacity: '.13', mixBlendMode: 'multiply' });
        r.appendChild(grain);
        const flick = el(r, 'div', 'full', null, { background: '#000', opacity: 0 });
        const fade = el(r, 'div', 'full', null, { background: '#1b1006', opacity: 0 });
        return { plate, grain, g: grain.getContext('2d'), flick, fade };
      },
      render(t, s, tl) {
        const seg = tl.scenes.find(x => t >= x.start && t < x.end) || tl.scenes[tl.scenes.length - 1];
        const YEARS = { shell: 'BC 1600', coin: 'BC 600', gold: '1800s', dollar: '1944 → 1971', end: '2026' };
        const y = YEARS[seg.id];
        const span = s.plate.firstChild;
        span.textContent = y || '';
        const k = P(t - seg.start, 0, 0.35);
        tf(s.plate, { o: y ? 1 : 0 });
        tf(span, { y: (1 - E.outCubic(k)) * -30, o: k });
        // grain (deterministic per frame)
        const f = Math.floor(t * 30);
        const id = s.g.createImageData(270, 480);
        for (let i = 0; i < id.data.length; i += 4) { const v = 128 + (hash(i * 0.013 + f * 17.3) - 0.5) * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255; }
        s.g.putImageData(id, 0, 0);
        s.flick.style.opacity = (0.04 * hash(f)).toFixed(3);
        const since = t - seg.start, left = seg.end - t;
        const last = tl.scenes[tl.scenes.length - 1];
        const fd = seg.id === 'hook' ? clamp(left / 0.25) : seg === last ? clamp(since / 0.25) : Math.min(clamp(since / 0.25), clamp(left / 0.25));
        s.fade.style.opacity = (0.85 * (1 - fd)).toFixed(3);
      },
    },
  ],
};

// ───────────────────────────── AF · A안 전체본(약 47초, 2026-11-30 사용자 선택) ─────────────────────────────
const CHAIN6 = ['🐚', '🪙', '📜', '🥇', '💵', '📱'];
const CREDIT_F = '참고 도서: 홍춘욱 『돈의 역사』 · 사진: Wikimedia Commons(CC0·퍼블릭 도메인) · 음악: 자체 제작';
const A_SCENE = Object.fromEntries(STYLES.A.scenes.map(s => [s.id, s]));
// 사진 한 장 + 두 줄 자막 + 보조 글 (inset = 흐린 배경 위에 또렷한 사진 카드 — 해상도가 낮거나 모양이 안 맞는 사진)
function aPhoto(id, src, { c1, c2, sub, kb = [[1.1, 0, 0], [1.3, 0, -40]], inset = false, swap }) {
  return {
    id,
    build(r) {
      const st = {};
      if (inset) {
        st.bg = img(r, src, 'cover', { filter: 'blur(22px) brightness(.45) saturate(1.1)' });
        st.card = el(r, 'div', 'abs', null, { left: '70px', top: '300px', width: '940px', height: '760px', borderRadius: '22px', overflow: 'hidden', border: '8px solid #fff', boxShadow: '0 30px 60px rgba(0,0,0,.6)', background: '#111' });
        st.ci = img(st.card, src, null, { width: '100%', height: '100%', objectFit: 'cover', display: 'block' });
      } else {
        st.bg = img(r, src, 'cover');
      }
      el(r, 'div', 'full A-shade');
      st.c1 = words(r, c1, 'A-cap abs center-x', { top: '1120px' });
      st.c2 = words(r, c2, 'A-cap A-big abs center-x A-y', { top: '1255px' });
      st.sub = el(r, 'div', 'abs center-x', `<span class="A-sub">${sub}</span>`, { top: '1480px' });
      if (swap) {
        st.d1 = words(r, swap.c1, 'A-cap abs center-x', { top: '1120px' });
        st.d2 = words(r, swap.c2, 'A-cap A-big abs center-x A-y', { top: '1255px' });
        st.sub2 = el(r, 'div', 'abs center-x', `<span class="A-sub">${swap.sub}</span>`, { top: '1480px' });
      }
      return st;
    },
    render(lt, dur, s) {
      if (inset) {
        kenburns(s.ci, lt, dur, [1.0, 0, 0], [1.12, 0, -10]);
        tf(s.bg, { s: 1.25 });
        const k = P(lt, 0, 0.45);
        tf(s.card, { s: lerp(0.86, 1, E.outBack(k, 1.3)), o: clamp(k * 3), r: (1 - k) * -3 });
      } else kenburns(s.bg, lt, dur, kb[0], kb[1]);
      const at = swap ? swap.at : 99;
      const first = lt < at;
      const l = first ? lt : lt - at;
      [s.c1, s.c2, s.sub].forEach(e => (e.style.display = first ? 'block' : 'none'));
      if (swap) [s.d1, s.d2, s.sub2].forEach(e => (e.style.display = first ? 'none' : 'block'));
      popWords(first ? s.c1 : s.d1, l, 0.08);
      popWords(first ? s.c2 : s.d2, l, 0.3, 0.12);
      const k = P(l, first ? 1.0 : 0.6, 0.35);
      tf(first ? s.sub : s.sub2, { y: (1 - E.outCubic(k)) * 40, o: k });
    },
  };
}
STYLES.AF = {
  stageBg: '#000',
  css: STYLES.A.css + `
  .AF-emo { font-family: 'Noto Color Emoji'; line-height: 1; }
  .AF-num { font-family: BHS; font-size: 190px; color: #FFE14D; text-shadow: ${outline(6)}, 0 0 50px rgba(255,210,63,.45); }
  .AF-digit { font-family: BHS; font-size: 54px; color: rgba(255,214,90,.5); position: absolute; }
  `,
  scenes: [
    A_SCENE.hook,
    {
      id: 'barter',
      build(r) {
        el(r, 'div', 'full', null, { background: 'radial-gradient(ellipse at 50% 30%, #24324f 0%, #0a0e18 75%)' });
        const hen = el(r, 'div', 'abs AF-emo', '🐔', { left: '120px', top: '430px', fontSize: '300px' });
        const rice = el(r, 'div', 'abs AF-emo', '🌾', { left: '660px', top: '430px', fontSize: '300px' });
        const arr = el(r, 'div', 'abs center-x', '⇄', { top: '520px', fontFamily: 'BHS', fontSize: '170px', color: '#FFE14D', textShadow: outline(5) });
        const no = el(r, 'div', 'abs AF-emo', '❌', { left: '150px', top: '470px', fontSize: '240px' });
        const shrug = el(r, 'div', 'abs AF-emo', '🙅', { left: '680px', top: '780px', fontSize: '170px' });
        const c1 = words(r, '옛날 옛적엔', 'A-cap abs center-x', { top: '1120px' });
        const c2 = words(r, '물물교환 🤝', 'A-cap A-big abs center-x A-y', { top: '1255px' });
        const sub = el(r, 'div', 'abs center-x', '<span class="A-sub">닭 한 마리 = 쌀 한 자루?</span>', { top: '1480px' });
        const d1 = words(r, '그런데 상대가', 'A-cap abs center-x', { top: '1120px' });
        const d2 = words(r, '닭이 싫다면?! 😱', 'A-cap A-big abs center-x A-y', { top: '1255px' });
        const sub2 = el(r, 'div', 'abs center-x', '<span class="A-sub">그래서 누구나 받는 ‘물건’이 필요했다</span>', { top: '1480px' });
        return { hen, rice, arr, no, shrug, c1, c2, sub, d1, d2, sub2 };
      },
      render(lt, dur, s) {
        const at = dur * 0.5, first = lt < at, l = first ? lt : lt - at;
        const ki = P(lt, 0, 0.45);
        const sw = first ? Math.sin(Math.max(0, lt - 0.5) * 5) : 0;
        tf(s.hen, { s: E.outBack(ki), x: sw * 60, y: -Math.abs(Math.sin(lt * 6)) * 20, r: sw * 8 });
        tf(s.rice, { s: E.outBack(P(lt, 0.12, 0.45)), x: -sw * 60, y: -Math.abs(Math.sin(lt * 6 + 1)) * 20, r: -sw * 8 });
        tf(s.arr, { o: first ? P(lt, 0.4, 0.3) : 0, s: 1 + 0.08 * Math.sin(lt * 10) });
        const kn = P(l, 0.1, 0.25);
        tf(s.no, { o: first ? 0 : kn, s: first ? 0 : lerp(2.2, 1, E.inCubic(kn)), r: -8 });
        tf(s.shrug, { o: first ? 0 : P(l, 0.35, 0.3), s: first ? 0 : E.outBack(P(l, 0.35, 0.35)), r: Math.sin(lt * 6) * 6 });
        [s.c1, s.c2, s.sub].forEach(e => (e.style.display = first ? 'block' : 'none'));
        [s.d1, s.d2, s.sub2].forEach(e => (e.style.display = first ? 'none' : 'block'));
        popWords(first ? s.c1 : s.d1, l, 0.08);
        popWords(first ? s.c2 : s.d2, l, 0.3, 0.12);
        const k = P(l, first ? 0.9 : 0.6, 0.35);
        tf(first ? s.sub : s.sub2, { y: (1 - E.outCubic(k)) * 40, o: k });
      },
    },
    A_SCENE.shell,
    A_SCENE.bei,
    {
      id: 'inflation',
      build(r) {
        const tile = el(r, 'div', 'full', null, { backgroundImage: `url(${IMG.shellB})`, backgroundPosition: 'center', backgroundRepeat: 'repeat' });
        el(r, 'div', 'full A-shade');
        const svgNS = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('viewBox', '0 0 1080 700');
        Object.assign(svg.style, { position: 'absolute', left: '0', top: '440px', width: '1080px', height: '660px' });
        const path = document.createElementNS(svgNS, 'path');
        path.setAttribute('d', 'M120 120 L300 150 L420 130 L560 300 L680 280 L800 470 L960 600');
        Object.assign(path.style, { fill: 'none', stroke: '#FF3B3B', strokeWidth: '26', strokeLinecap: 'round', strokeLinejoin: 'round', filter: 'drop-shadow(0 6px 0 rgba(0,0,0,.6))' });
        svg.appendChild(path);
        r.appendChild(svg);
        const lab = el(r, 'div', 'abs', '<span class="A-sub">조개 1개의 가치</span>', { left: '90px', top: '480px' });
        const c1 = words(r, '그런데 조개가', 'A-cap abs center-x', { top: '1120px' });
        const c2 = words(r, '너무 많아지면?! 📉', 'A-cap A-big abs center-x A-y', { top: '1255px' });
        const sub = el(r, 'div', 'abs center-x', '<span class="A-sub">18~19세기 서아프리카 · 조개가 넘쳐 가치 폭락</span>', { top: '1480px' });
        return { tile, path, lab, c1, c2, sub };
      },
      render(lt, dur, s) {
        const k = E.inOutCubic(P(lt, 0.3, dur - 0.5));
        const size = lerp(2200, 260, k);
        s.tile.style.backgroundSize = `${size}px auto`;
        const len = 1400;
        s.path.style.strokeDasharray = `${len}`;
        s.path.style.strokeDashoffset = `${len * (1 - E.outCubic(P(lt, 0.6, 1.6)))}`;
        tf(s.lab, { o: P(lt, 0.5, 0.3) });
        popWords(s.c1, lt, 0.08);
        popWords(s.c2, lt, 0.3, 0.12);
        const ks = P(lt, 1.1, 0.35);
        tf(s.sub, { y: (1 - E.outCubic(ks)) * 40, o: ks });
      },
    },
    aPhoto('coin', IMG.stater, { c1: '세계 최초의 동전', c2: '리디아 금화 🪙', sub: '기원전 600년경 · 지금의 튀르키예', kb: [[1.0, 0, 120], [1.35, 0, 160]] }),
    aPhoto('paper', 'dl/jiaozi.jpg', { c1: '세계 최초의 지폐', c2: '송나라 ‘교자’ 📜', sub: '11세기 중국 · 무거운 쇠돈 대신 종이로', kb: [[1.05, 0, -60], [1.22, 0, 40]] }),
    aPhoto('gold', IMG.gold, { c1: '녹슬지 않는 금 ✨', c2: '세계의 돈이 되다', sub: '1800년대 금본위제 · 지폐 = 금 교환권', kb: [[1.1, -60, 0], [1.3, 60, -40]] }),
    {
      id: 'goldfact',
      build(r) {
        el(r, 'div', 'full', null, { background: 'radial-gradient(ellipse at 50% 38%, #4a3608 0%, #0c0904 75%)' });
        const q = words(r, '인류가 캔 금을<br>전부 모으면?', 'A-cap abs center-x', { top: '300px', fontSize: '96px' });
        const num = el(r, 'div', 'abs center-x AF-num', '', { top: '610px' });
        const pools = el(r, 'div', 'abs center-x', ['🏊', '🏊', '🏊', '🏊', '🏊'].map((e, i) => `<span class="AF-emo" style="display:inline-block;font-size:150px;margin:0 6px;${i === 4 ? 'clip-path:inset(0 50% 0 0)' : ''}">${e}</span>`).join(''), { top: '900px' });
        const c1 = words(r, '올림픽 수영장', 'A-cap abs center-x', { top: '1120px' });
        const c2 = words(r, '약 4개 반! 🏊', 'A-cap A-big abs center-x A-y', { top: '1255px' });
        const sub = el(r, 'div', 'abs center-x', '<span class="A-sub">약 21만 6천 톤 · 세계금협회(2023년 말)</span>', { top: '1480px' });
        return { q, num, pools, c1, c2, sub };
      },
      render(lt, dur, s) {
        popWords(s.q, lt, 0.05, 0.1);
        const k = E.outCubic(P(lt, 0.5, 1.4));
        s.num.textContent = `${Math.round(216265 * k).toLocaleString('en-US')}톤`;
        tf(s.num, { o: P(lt, 0.45, 0.2), s: 1 + (k < 1 ? 0.02 * Math.sin(lt * 30) : 0) });
        Array.from(s.pools.children).forEach((e, i) => { const q = P(lt, 1.7 + i * 0.12, 0.35); tf(e, { s: E.outBack(q, 2.2), o: clamp(q * 3), y: Math.sin(lt * 5 + i) * 8 }); });
        popWords(s.c1, lt, 2.1, 0.1);
        popWords(s.c2, lt, 2.35, 0.1);
        const ks = P(lt, 2.9, 0.35);
        tf(s.sub, { y: (1 - E.outCubic(ks)) * 40, o: ks });
      },
    },
    aPhoto('bretton', 'dl/morgenthau.jpg', { c1: '1944 브레턴우즈 회의', c2: '달러 = 세계의 돈 💵', sub: '금 1온스 = 35달러로 고정', inset: true }),
    aPhoto('nixon', 'dl/nixon.jpg', { c1: '1971 닉슨 쇼크', c2: '달러, 금과 작별 👋', sub: '이제 돈은 ‘믿음’으로 움직인다', kb: [[1.05, 0, 60], [1.25, 0, 120]] }),
    {
      id: 'now',
      build(r) {
        el(r, 'div', 'full', null, { background: 'radial-gradient(ellipse at 50% 40%, #10243a 0%, #04070c 75%)' });
        const cols = [];
        for (let i = 0; i < 16; i++) {
          const c = el(r, 'div', 'AF-digit', Array.from({ length: 14 }, (_, j) => '0123456789₩$'[Math.floor(hash(i * 31 + j) * 12)]).join('<br>'), { left: `${20 + i * 66}px`, top: '0px', lineHeight: '1.25' });
          cols.push(c);
        }
        const phone = el(r, 'div', 'abs center-x AF-emo', '📱', { top: '430px', fontSize: '360px', filter: 'drop-shadow(0 0 40px rgba(80,180,255,.55))' });
        const c1 = words(r, '그리고 지금', 'A-cap abs center-x', { top: '1120px' });
        const c2 = words(r, '돈은 숫자가 됐다', 'A-cap A-big abs center-x A-y', { top: '1255px' });
        const sub = el(r, 'div', 'abs center-x', '<span class="A-sub">카드 · 계좌 · 앱 속의 숫자</span>', { top: '1480px' });
        return { cols, phone, c1, c2, sub };
      },
      render(lt, dur, s) {
        s.cols.forEach((c, i) => tf(c, { y: ((lt * (140 + hash(i + 5) * 220) + hash(i) * 1900) % 2300) - 1000, o: 0.35 + 0.5 * hash(i + 2) }));
        const k = P(lt, 0.1, 0.5);
        tf(s.phone, { s: E.outBack(k), o: clamp(k * 3), y: Math.sin(lt * 4) * 12 });
        popWords(s.c1, lt, 0.08);
        popWords(s.c2, lt, 0.3, 0.12);
        const ks = P(lt, 1.0, 0.35);
        tf(s.sub, { y: (1 - E.outCubic(ks)) * 40, o: ks });
      },
    },
    {
      id: 'end',
      build(r) {
        el(r, 'div', 'full', null, { background: 'radial-gradient(ellipse at 50% 40%, #33260a 0%, #070707 72%)' });
        const sweep = el(r, 'div', 'abs', null, { left: '-600px', top: '-200px', width: '400px', height: '2400px', background: 'linear-gradient(90deg, transparent, rgba(255,214,90,.16), transparent)' });
        const chain = el(r, 'div', 'abs center-x A-chain', CHAIN6.map((e, i) => `<span style="font-size:76px;margin:0 6px">${e}</span>${i < CHAIN6.length - 1 ? '<span style="font-family:BHS;font-size:40px;color:#FFE14D;margin:0">→</span>' : ''}`).join(''), { top: '600px' });
        const t1 = words(r, '돈은 지금도<br>변신 중!', 'A-cap abs center-x', { top: '790px', fontSize: '112px' });
        const load = el(r, 'div', 'abs center-x', '', { top: '1110px', fontFamily: 'DoHyeon', fontSize: '62px', color: '#fff' });
        const bar = el(r, 'div', 'abs', null, { left: '290px', top: '1220px', width: '500px', height: '12px', borderRadius: '6px', background: 'rgba(255,255,255,.15)', overflow: 'hidden' });
        const fill = el(bar, 'div', null, null, { height: '100%', width: '0%', background: 'linear-gradient(90deg,#FFE14D,#FF9F1C)' });
        const brand = el(r, 'div', 'abs center-x', 'NOMINFI', { top: '1390px', fontFamily: 'BHS', fontSize: '150px', letterSpacing: '14px', color: '#FFD23F', textShadow: '0 0 40px rgba(255,210,63,.45)' });
        const credit = el(r, 'div', 'abs center-x', CREDIT_F, { top: '1810px', fontFamily: 'DoHyeon', fontSize: '26px', color: 'rgba(255,255,255,.55)' });
        return { sweep, chain, t1, load, bar, fill, brand, credit };
      },
      render(lt, dur, s) {
        tf(s.sweep, { x: lerp(0, 2200, E.inOutCubic(P(lt, 0.2, 1.8))), r: 18 });
        Array.from(s.chain.children).forEach((sp, i) => { const k = P(lt, 0.05 + i * 0.07, 0.3); tf(sp, { s: E.outBack(k), o: clamp(k * 3), y: Math.sin(lt * 6 + i) * 6 }); });
        popWords(s.t1, lt, 0.6, 0.1);
        s.load.textContent = `내 자산 불러오는 중${'.'.repeat(1 + (Math.floor(lt * 4) % 3))}`;
        tf(s.load, { o: P(lt, 1.0, 0.3) });
        tf(s.bar, { o: P(lt, 1.0, 0.3) });
        s.fill.style.width = `${Math.round(100 * E.outCubic(P(lt, 1.0, dur - 1.4)))}%`;
        const kb = P(lt, 1.3, 0.45);
        tf(s.brand, { s: lerp(0.6, 1, E.outBack(kb)), o: kb });
        tf(s.credit, { o: P(lt, 1.6, 0.4) * (1 - P(lt, dur - 0.35, 0.35)) });
        tf(s.brand, { s: lerp(0.6, 1, E.outBack(kb)), o: kb * (1 - P(lt, dur - 0.35, 0.35)) });
      },
    },
  ],
  globals: [
    {
      build(r) {
        const chip = el(r, 'div', 'abs', '<span class="A-chip">💰 1분 돈의 역사</span>', { left: '60px', top: '250px' });
        const yr = el(r, 'div', 'abs A-year', '', { left: '60px', top: '330px' });
        const chain = el(r, 'div', 'abs center-x A-chain', CHAIN6.map(e => `<span style="margin:0 12px">${e}</span>`).join(''), { top: '1650px' });
        const flash = el(r, 'div', 'full', null, { background: '#fff', opacity: 0 });
        return { chip, yr, chain, flash };
      },
      render(t, s, tl) {
        const seg = tl.scenes.find(x => t >= x.start && t < x.end) || tl.scenes[tl.scenes.length - 1];
        const YEARS = { barter: '아주 옛날', shell: 'BC 1600', inflation: '1700년대', coin: 'BC 600', paper: '1024', gold: '1800년대', bretton: '1944', nixon: '1971', now: '2026' };
        const idx = { shell: 0, inflation: 0, coin: 1, paper: 2, gold: 3, bretton: 4, nixon: 4, now: 5 }[seg.id];
        const showTop = !['hook', 'bei', 'goldfact', 'end'].includes(seg.id);
        tf(s.chip, { o: showTop ? 1 : 0 });
        const yv = showTop ? YEARS[seg.id] : '';
        s.yr.textContent = yv || '';
        const ky = P(t - seg.start, 0, 0.3);
        tf(s.yr, { y: (1 - E.outCubic(ky)) * 50, o: yv ? ky : 0 });
        tf(s.chain, { o: idx === undefined ? 0 : 1 });
        Array.from(s.chain.children).forEach((sp, i) => tf(sp, { s: i === idx ? 1.35 + 0.05 * Math.sin(t * 8) : 0.85, o: i === idx ? 1 : i < idx ? 0.75 : 0.3 }));
        const since = t - seg.start;
        s.flash.style.opacity = seg.id === 'hook' ? 0 : (0.55 * (1 - clamp(since / 0.14))).toFixed(3);
      },
    },
  ],
};
