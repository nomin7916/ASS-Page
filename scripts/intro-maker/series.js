// 돈의 역사 3부작 시안(2026-11-30 사용자 요청) — A안(숏츠 다큐) 모양 그대로, 부마다 짧은 시안.
// 1부 조개에서 금까지 · 2부 달러, 왕이 되다(페트로달러) · 3부 달러에 도전하는 자들(비트코인·디지털 위안·브릭스)
const SERIES_CSS = `
  .S-bub { font-family: DoHyeon; font-size: 56px; line-height: 1.25; padding: 20px 32px 22px; border-radius: 34px; display: inline-block; max-width: 820px; box-shadow: 0 12px 26px rgba(0,0,0,.5); text-align: left; }
  .S-bub.L { background: #fff; color: #15161c; border-bottom-left-radius: 8px; }
  .S-bub.R { background: #FFE14D; color: #15161c; border-bottom-right-radius: 8px; }
  .S-who { font-family: BHS; font-size: 40px; color: #fff; text-shadow: ${outline(3)}; margin: 0 8px 8px; }
  .S-part { font-family: BHS; font-size: 64px; color: #15161c; background: #FFE14D; padding: 8px 34px 12px; border-radius: 16px; display: inline-block; letter-spacing: 2px; }
  .S-tag { font-family: BHS; font-size: 60px; color: #fff; background: #E63946; padding: 10px 34px 14px; border-radius: 18px; display: inline-block; }
  .S-coin { position: absolute; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
`;
const FONT_SYM = "'Noto Sans KR', SansKR, sans-serif";
const CREDIT_S = '참고: 홍춘욱 『돈의 역사』 · 사진: Wikimedia Commons(CC0·퍼블릭 도메인) · 자료: BIS·IMF·세계금협회 · 음악: 자체 제작';

function bgFill(r, src, dim = 0.42) {
  if (src) return img(r, src, 'cover', { filter: `blur(18px) brightness(${dim}) saturate(1.1)` });
  return el(r, 'div', 'full', null, { background: 'radial-gradient(ellipse at 50% 35%, #2a2350 0%, #0b0a16 72%)' });
}
function caps(r, c1, c2, sub) {
  const s = {};
  if (c1) s.c1 = words(r, c1, 'A-cap abs center-x', { top: '1150px' });
  if (c2) s.c2 = words(r, c2, 'A-cap A-big abs center-x A-y', { top: '1285px' });
  if (sub) s.sub = el(r, 'div', 'abs center-x', `<span class="A-sub">${sub}</span>`, { top: '1500px' });
  return s;
}
function capsAt(s, lt, at) {
  if (s.c1) popWords(s.c1, lt, at, 0.08);
  if (s.c2) popWords(s.c2, lt, at + 0.22, 0.1);
  if (s.sub) { const k = P(lt, at + 0.8, 0.35); tf(s.sub, { y: (1 - E.outCubic(k)) * 40, o: k }); }
}

// 부 제목 카드
function sTitle(id, part, l1, l2, emos, src) {
  return {
    id,
    build(r) {
      const bg = bgFill(r, src, 0.3);
      const sweep = el(r, 'div', 'abs', null, { left: '-600px', top: '-200px', width: '380px', height: '2400px', background: 'linear-gradient(90deg, transparent, rgba(255,214,90,.18), transparent)' });
      const p = el(r, 'div', 'abs center-x', `<span class="S-part">${typeof part === 'number' ? `돈의 역사 ${part}부` : part}</span>`, { top: '520px' });
      const t1 = words(r, l1, 'A-cap abs center-x', { top: '700px' });
      const t2 = words(r, l2, 'A-cap A-big abs center-x A-y', { top: '840px' });
      const row = el(r, 'div', 'abs center-x', emos.map(e => `<span class="AF-emo" style="display:inline-block;font-size:130px;margin:0 14px">${e}</span>`).join(''), { top: '1130px' });
      return { bg, sweep, p, t1, t2, row };
    },
    render(lt, dur, s) {
      if (s.bg.tagName === 'IMG') kenburns(s.bg, lt, dur, [1.3, 0, 0], [1.45, 0, -30]);
      tf(s.sweep, { x: lerp(0, 2200, E.inOutCubic(P(lt, 0.1, 1.6))), r: 18 });
      const k = P(lt, 0, 0.35);
      tf(s.p, { s: lerp(1.6, 1, E.outBack(k)), o: clamp(k * 3) });
      popWords(s.t1, lt, 0.25, 0.08);
      popWords(s.t2, lt, 0.5, 0.1);
      Array.from(s.row.children).forEach((e, i) => { const q = P(lt, 0.9 + i * 0.1, 0.35); tf(e, { s: E.outBack(q, 2.2), o: clamp(q * 3), y: -Math.abs(Math.sin(lt * 6 + i)) * 24 }); });
    },
  };
}

// 말풍선 대화(메신저처럼) + 아래 두 줄 자막
function sChat(id, src, msgs, c1, c2, sub, opts = {}) {
  return {
    id,
    build(r) {
      const st = { bg: bgFill(r, src, opts.dim ?? 0.4) };
      if (opts.deco) st.deco = opts.deco(r);
      el(r, 'div', 'full', null, { background: 'linear-gradient(180deg, rgba(0,0,0,0) 55%, rgba(0,0,0,.75) 100%)' });
      st.msgs = msgs.map((m, i) => {
        const row = el(r, 'div', 'abs', `<div class="S-who" style="text-align:${m.side === 'R' ? 'right' : 'left'}">${m.who}</div><span class="S-bub ${m.side}">${m.text}</span>`,
          { top: `${(opts.top ?? 480) + i * (opts.gap ?? 205)}px`, [m.side === 'R' ? 'right' : 'left']: '56px', textAlign: m.side === 'R' ? 'right' : 'left', maxWidth: '900px' });
        return row;
      });
      Object.assign(st, caps(r, c1, c2, sub));
      return st;
    },
    render(lt, dur, s) {
      if (s.bg.tagName === 'IMG') { tf(s.bg, { s: 1.25 + 0.06 * clamp(lt / dur) }); }
      if (opts.decoRender) opts.decoRender(lt, dur, s.deco);
      s.msgs.forEach((row, i) => {
        const at = msgs[i].at ?? 0.15 + i * 0.75;
        const k = P(lt, at, 0.35);
        const dir = msgs[i].side === 'R' ? 1 : -1;
        tf(row, { x: dir * (1 - E.outCubic(k)) * 120, s: lerp(0.7, 1, E.outBack(k)), o: clamp(k * 3) });
      });
      capsAt(s, lt, opts.capAt ?? 0.2 + msgs.length * 0.75);
    },
  };
}

// 큰 숫자·그림 한 장면
function sFact(id, { q, num, numAt = 0.4, c1, c2, sub, art, artRender, capAt = 1.6, bg }) {
  return {
    id,
    build(r) {
      const st = { bg: bg ? bg(r) : el(r, 'div', 'full', null, { background: 'radial-gradient(ellipse at 50% 38%, #1d2a44 0%, #07090f 75%)' }) };
      if (q) st.q = words(r, q, 'A-cap abs center-x', { top: '480px', fontSize: '90px' });
      if (num) st.num = el(r, 'div', 'abs center-x AF-num', '', { top: '700px' });
      if (art) st.art = art(r);
      Object.assign(st, caps(r, c1, c2, sub));
      return st;
    },
    render(lt, dur, s) {
      if (s.q) popWords(s.q, lt, 0.05, 0.1);
      if (s.num) { const k = E.outCubic(P(lt, numAt, 1.1)); s.num.textContent = num(k); tf(s.num, { o: P(lt, numAt, 0.2) }); }
      if (artRender) artRender(lt, dur, s.art);
      capsAt(s, lt, capAt);
    },
  };
}

// 다음 부 예고
function sNext(id, l1, l2, tag) {
  return {
    id,
    build(r) {
      el(r, 'div', 'full', null, { background: 'radial-gradient(ellipse at 50% 40%, #33260a 0%, #070707 72%)' });
      const t1 = words(r, l1, 'A-cap abs center-x', { top: '640px' });
      const t2 = words(r, l2, 'A-cap A-big abs center-x A-y', { top: '780px' });
      const tg = el(r, 'div', 'abs center-x', `<span class="S-tag">${tag}</span>`, { top: '1040px' });
      const load = el(r, 'div', 'abs center-x', '', { top: '1260px', fontFamily: 'DoHyeon', fontSize: '56px', color: '#fff' });
      const brand = el(r, 'div', 'abs center-x', 'NOMINFI', { top: '1420px', fontFamily: 'BHS', fontSize: '130px', letterSpacing: '12px', color: '#FFD23F', textShadow: '0 0 40px rgba(255,210,63,.45)' });
      const credit = el(r, 'div', 'abs center-x', CREDIT_S, { top: '1810px', fontFamily: 'DoHyeon', fontSize: '24px', color: 'rgba(255,255,255,.5)' });
      return { t1, t2, tg, load, brand, credit };
    },
    render(lt, dur, s) {
      popWords(s.t1, lt, 0.05, 0.08);
      popWords(s.t2, lt, 0.3, 0.1);
      const k = P(lt, 0.9, 0.35);
      tf(s.tg, { s: E.outBack(k, 2.2) * (1 + 0.04 * Math.sin(lt * 9)), o: clamp(k * 3) });
      s.load.textContent = `내 자산 불러오는 중${'.'.repeat(1 + (Math.floor(lt * 4) % 3))}`;
      tf(s.load, { o: P(lt, 1.3, 0.3) });
      tf(s.brand, { o: P(lt, 1.5, 0.4), s: lerp(0.8, 1, E.outCubic(P(lt, 1.5, 0.4))) });
      tf(s.credit, { o: P(lt, 1.7, 0.4) });
    },
  };
}

function seriesGlobals(part, years) {
  return [{
    build(r) {
      const chip = el(r, 'div', 'abs', `<span class="A-chip">💰 돈의 역사 ${part}부</span>`, { left: '60px', top: '250px' });
      const yr = el(r, 'div', 'abs A-year', '', { left: '60px', top: '330px' });
      const track = el(r, 'div', 'abs', null, { left: '60px', right: '60px', top: '1700px', height: '10px', borderRadius: '5px', background: 'rgba(255,255,255,.18)', overflow: 'hidden' });
      const fill = el(track, 'div', null, null, { height: '100%', width: '0%', background: 'linear-gradient(90deg,#FFE14D,#FF9F1C)' });
      const flash = el(r, 'div', 'full', null, { background: '#fff', opacity: 0 });
      return { chip, yr, track, fill, flash };
    },
    render(t, s, tl) {
      const seg = tl.scenes.find(x => t >= x.start && t < x.end) || tl.scenes[tl.scenes.length - 1];
      const yv = years[seg.id] || '';
      const plain = ['title', 'next', 'end', 'question'].includes(seg.id);
      const noTop = plain || ['bei', 'goldfact'].includes(seg.id);
      tf(s.chip, { o: noTop ? 0 : 1 });
      s.yr.textContent = yv;
      const ky = P(t - seg.start, 0, 0.3);
      tf(s.yr, { y: (1 - E.outCubic(ky)) * 50, o: yv && !noTop ? ky : 0 });
      tf(s.track, { o: plain ? 0 : 1 });
      s.fill.style.width = `${(100 * clamp(t / tl.total)).toFixed(2)}%`;
      const since = t - seg.start;
      s.flash.style.opacity = seg === tl.scenes[0] ? 0 : (0.5 * (1 - clamp(since / 0.14))).toFixed(3);
    },
  }];
}
const AF_SCENE = Object.fromEntries(STYLES.AF.scenes.map(s => [s.id, s]));

// ───── 1부 조개에서 금까지 ─────
STYLES.P1 = {
  stageBg: '#000',
  css: STYLES.AF.css + SERIES_CSS,
  scenes: [
    sTitle('title', 1, '조개껍데기에서', '금까지 🐚→🥇', ['🐚', '🪙', '📜', '🥇'], IMG.shellB),
    AF_SCENE.barter,
    aPhoto('shell', IMG.shellA, { c1: '최초의 돈', c2: '조개껍데기 🐚', sub: '그래서 財·貨·買 한자엔 조개 貝가 산다', kb: [[1.12, 40, 0], [1.32, -30, -60]] }),
    aPhoto('coin', IMG.stater, { c1: '세계 최초의 동전', c2: '리디아 금화 🪙', sub: '기원전 600년경 · 지금의 튀르키예', kb: [[1.0, 0, 120], [1.35, 0, 160]] }),
    aPhoto('paper', 'dl/jiaozi.jpg', { c1: '세계 최초의 지폐', c2: '송나라 ‘교자’ 📜', sub: '11세기 중국 · 무거운 쇠돈 대신 종이로', kb: [[1.05, 0, -60], [1.22, 0, 40]] }),
    aPhoto('gold', IMG.gold, { c1: '1821 영국 금본위제', c2: '파운드의 시대 💷', sub: '“해가 지지 않는 나라”의 돈', kb: [[1.1, -60, 0], [1.3, 60, -40]] }),
    sNext('next', '그런데 지금은', '왜 달러일까? 🤔', '2부에서 계속 ▶'),
  ],
  globals: seriesGlobals(1, { barter: '아주 옛날', shell: 'BC 1600', coin: 'BC 600', paper: '1024', gold: '1821' }),
};

// ───── 2부 달러, 왕이 되다 ─────
STYLES.P2 = {
  stageBg: '#000',
  css: STYLES.AF.css + SERIES_CSS,
  scenes: [
    sTitle('title', 2, '달러는 어떻게', '왕이 됐나? 👑💵', ['💷', '➡️', '💵', '👑'], IMG.usd100),
    aPhoto('war', IMG.gold, { c1: '두 번의 세계대전', c2: '금이 미국으로 💰', sub: '1940년대 말 · 세계 금의 약 3분의 2가 미국에', kb: [[1.1, 60, 0], [1.3, -40, -40]] }),
    sChat('bretton', 'dl/morgenthau.jpg', [
      { who: '🇬🇧 영국 케인스', side: 'L', text: '세계 공용 돈 ‘방코르’ 만들자!' },
      { who: '🇺🇸 미국', side: 'R', text: '그냥 달러 쓰면 되잖아 😎' },
    ], '1944 브레턴우즈', '금 1온스 = 35달러', '다른 나라 돈은 모두 달러에 고정'),
    sChat('degaulle', IMG.usd100, [
      { who: '🇫🇷 프랑스', side: 'L', text: '달러, 너무 많이 찍는 거 아냐? 🤨' },
      { who: '🇫🇷 프랑스', side: 'L', text: '우리 달러, 금으로 바꿔 줘요!' },
    ], '1960년대 달러가 넘치자', '“금으로 주세요!” 🥇', '“달러는 터무니없는 특권” — 프랑스 재무장관'),
    sChat('nixon', 'dl/nixon.jpg', [
      { who: '🇺🇸 닉슨 대통령', side: 'R', text: '오늘부터 금 교환 중단!' },
      { who: '🇺🇸 코널리 재무장관', side: 'R', text: '달러는 우리 돈, 문제는 당신들 몫 😏' },
    ], '1971 닉슨 쇼크', '달러, 금과 작별 👋', '그런데도 달러는 무너지지 않았다', { dim: 0.5 }),
    sChat('petro', null, [
      { who: '🇺🇸 미국', side: 'R', text: '석유는 달러로 팔아 주세요' },
      { who: '🇸🇦 사우디', side: 'L', text: '대신 우리를 지켜 줘요 🛡️' },
      { who: '🇺🇸 미국', side: 'R', text: '남은 달러로 미국 국채도 사 주고요 😉' },
    ], '1974 미국 🤝 사우디', '페트로달러 탄생 🛢️', '석유를 사려면 누구나 달러가 필요해졌다', { top: 420, gap: 200, capAt: 2.3 }),
    sFact('now', {
      q: '그래서 지금도', num: k => `${Math.round(90 * k)}%`, numAt: 0.35,
      c1: '외환 거래 10건 중', c2: '9건에 달러가 낀다', sub: '세계 외환보유액도 절반 넘게 달러(BIS·IMF)', capAt: 1.3,
    }),
    sNext('next', '그런데 이 왕좌,', '영원할까? ⚔️', '3부에서 계속 ▶'),
  ],
  globals: seriesGlobals(2, { war: '1914~1945', bretton: '1944', degaulle: '1965', nixon: '1971', petro: '1974', now: '2026' }),
};

// ───── 3부 달러에 도전하는 자들 ─────
function btcArt(r) {
  const coin = el(r, 'div', 'S-coin', null, { left: '330px', top: '330px', width: '420px', height: '420px', background: 'radial-gradient(circle at 35% 30%, #ffc266, #f7931a 55%, #b8650c)', boxShadow: '0 0 60px rgba(247,147,26,.6), inset 0 -14px 0 rgba(0,0,0,.18)' });
  const b = el(coin, 'div', null, 'B', { fontFamily: 'SansKR', fontWeight: 900, fontSize: '290px', color: '#fff', transform: 'rotate(14deg)', position: 'relative', lineHeight: '1' });
  el(b, 'div', 'abs', null, { left: '72px', top: '-30px', width: '22px', height: '345px', background: '#fff', borderRadius: '6px', zIndex: -1 });
  el(b, 'div', 'abs', null, { left: '122px', top: '-30px', width: '22px', height: '345px', background: '#fff', borderRadius: '6px', zIndex: -1 });
  const piz = el(r, 'div', 'abs', '<div class="S-who">🍕 2010년 미국</div><span class="S-bub L">피자 2판 = 1만 비트코인!</span>', { left: '56px', top: '830px' });
  return { coin, piz };
}
function btcRender(lt, dur, a) {
  const k = P(lt, 0, 0.6);
  tf(a.coin, { sx: Math.cos((1 - E.outCubic(k)) * Math.PI * 3) * E.outBack(k), sy: E.outBack(k), o: clamp(k * 3), y: Math.sin(lt * 3) * 10 });
  const q = P(lt, 1.9, 0.35);
  tf(a.piz, { x: -(1 - E.outCubic(q)) * 120, s: lerp(0.7, 1, E.outBack(q)), o: clamp(q * 3) });
}
function yuanArt(r) {
  const phone = el(r, 'div', 'abs center-x AF-emo', '📱', { top: '300px', fontSize: '400px' });
  const yen = el(r, 'div', 'S-coin', '¥', { left: '600px', top: '520px', width: '230px', height: '230px', background: 'radial-gradient(circle at 35% 30%, #ff6b6b, #d62828 60%, #8d1111)', color: '#FFE14D', fontFamily: FONT_SYM, fontWeight: 900, fontSize: '170px', boxShadow: '0 0 50px rgba(214,40,40,.6)' });
  const arrows = el(r, 'div', 'abs center-x', '🇨🇳 ⇄ 🇸🇦 ⇄ 🇦🇪 ⇄ 🇹🇭', { top: '880px', fontFamily: "'Noto Color Emoji', BHS", fontSize: '70px', color: '#FFE14D' });
  return { phone, yen, arrows };
}
function yuanRender(lt, dur, a) {
  const k = P(lt, 0, 0.5);
  tf(a.phone, { s: E.outBack(k), o: clamp(k * 3), y: Math.sin(lt * 3) * 10 });
  const q = P(lt, 0.4, 0.45);
  tf(a.yen, { s: E.outBack(q, 2.4), o: clamp(q * 3), r: (1 - q) * 90 });
  tf(a.arrows, { o: P(lt, 1.0, 0.4), x: Math.sin(lt * 4) * 10 });
}
function crisisArt(r) {
  const bank = el(r, 'div', 'abs center-x AF-emo', '🏦', { top: '330px', fontSize: '320px' });
  const boom = el(r, 'div', 'abs AF-emo', '💥', { left: '640px', top: '330px', fontSize: '200px' });
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 1080 400');
  Object.assign(svg.style, { position: 'absolute', left: '0', top: '700px', width: '1080px', height: '400px' });
  const path = document.createElementNS(svgNS, 'path');
  path.setAttribute('d', 'M80 60 L260 90 L380 70 L520 220 L640 190 L780 340 L1000 380');
  Object.assign(path.style, { fill: 'none', stroke: '#FF3B3B', strokeWidth: '24', strokeLinecap: 'round', strokeLinejoin: 'round' });
  svg.appendChild(path);
  r.appendChild(svg);
  return { bank, boom, path };
}
function crisisRender(lt, dur, a) {
  const k = P(lt, 0, 0.4);
  tf(a.bank, { s: E.outBack(k), o: clamp(k * 3), x: lt > 0.6 && lt < 1.0 ? Math.sin(lt * 80) * 10 : 0 });
  const b = P(lt, 0.6, 0.25);
  tf(a.boom, { s: lerp(2, 1, E.inCubic(b)), o: b });
  a.path.style.strokeDasharray = '1300';
  a.path.style.strokeDashoffset = `${1300 * (1 - E.outCubic(P(lt, 0.5, 1.2)))}`;
}
function bricsDeco(r) {
  return { row: el(r, 'div', 'abs center-x', '🇧🇷🇷🇺🇮🇳🇨🇳🇿🇦', { top: '470px', fontFamily: 'Noto Color Emoji', fontSize: '110px', letterSpacing: '10px' }) };
}
function bricsDecoRender(lt, dur, d) { tf(d.row, { o: P(lt, 0, 0.3), y: Math.sin(lt * 4) * 8 }); }
STYLES.P3 = {
  stageBg: '#000',
  css: STYLES.AF.css + SERIES_CSS,
  scenes: [
    sTitle('title', 3, '달러에', '도전하는 자들 ⚔️', ['💵', '🆚', '🪙', '📱', '🌏'], null),
    sFact('crisis', { art: crisisArt, artRender: crisisRender, c1: '2008 금융위기 😡', c2: '은행을 못 믿겠다!', sub: '돈을 마구 찍어 은행을 살렸다', capAt: 0.8 }),
    sFact('bitcoin', { art: btcArt, artRender: btcRender, c1: '2009 비트코인 등장', c2: '중앙은행 없는 돈', sub: '발행 한도 2,100만 개 · 누구도 더 못 찍는다', capAt: 0.5 }),
    sFact('ecny', { art: yuanArt, artRender: yuanRender, c1: '중국이 만든 디지털 돈', c2: '디지털 위안 📱', sub: 'CBDC · 달러 없이 나라끼리 바로 송금 실험', capAt: 1.3 }),
    sChat('brics', null, [
      { who: '🌏 브릭스', side: 'L', text: '우리끼리는 우리 돈으로 결제하자!' },
      { who: '🇺🇸 미국', side: 'R', text: '그러면 관세 100%! 😠' },
    ], '브릭스의 도전', '탈달러 🌏', '브라질·러시아·인도·중국·남아공 + 새 회원국', { top: 640, deco: bricsDeco, decoRender: bricsDecoRender }),
    aPhoto('gold', IMG.ingot, { c1: '중앙은행들의 선택은', c2: '다시, 금 🥇', sub: '3년 연속 해마다 1,000톤 넘게(2022~2024)', kb: [[1.15, 0, 0], [1.35, 0, -40]] }),
    sTitle('question', '마지막 질문', '달러의 왕좌는', '계속될까? 👑❓', ['💵', '🪙', '📱', '🥇'], null),
    sNext('end', '정답은 아무도 몰라요', '흐름을 읽자 👀', '돈의 역사 끝 🎬'),
  ],
  globals: seriesGlobals(3, { crisis: '2008', bitcoin: '2009', ecny: '2020', brics: '2024', gold: '2022~2024' }),
};

// ═════ 전체본(사용자 확정 2026-11-30 「적용해줘」) — S1·S2·S3, 부마다 약 36~40초 ═════
const P1S = Object.fromEntries(STYLES.P1.scenes.map(s => [s.id, s]));
const P2S = Object.fromEntries(STYLES.P2.scenes.map(s => [s.id, s]));
const P3S = Object.fromEntries(STYLES.P3.scenes.map(s => [s.id, s]));
function loopArt(r) {
  const nodes = [
    { e: '🌍', t: '석유 사려는 나라', x: 540, y: 470 },
    { e: '🇸🇦', t: '사우디 석유', x: 790, y: 700 },
    { e: '🇺🇸', t: '미국 국채', x: 540, y: 930 },
    { e: '💵', t: '달러 필요!', x: 290, y: 700 },
  ];
  const ring = el(r, 'div', 'abs', null, { left: '310px', top: '470px', width: '460px', height: '460px', borderRadius: '50%', border: '14px dashed rgba(255,225,77,.55)' });
  const ns = nodes.map(n => el(r, 'div', 'abs', `<div class="AF-emo" style="font-size:130px;line-height:1">${n.e}</div><div style="font-family:DoHyeon;font-size:40px;color:#fff;text-shadow:${outline(3)};white-space:nowrap">${n.t}</div>`,
    { left: `${n.x - 150}px`, top: `${n.y - 80}px`, width: '300px', textAlign: 'center' }));
  const coin = el(r, 'div', 'abs AF-emo', '💵', { left: '0', top: '0', fontSize: '84px' });
  return { ring, ns, coin };
}
function loopRender(lt, dur, a) {
  tf(a.ring, { r: lt * 40, o: P(lt, 0, 0.3) });
  a.ns.forEach((n, i) => { const q = P(lt, 0.1 + i * 0.25, 0.35); tf(n, { s: E.outBack(q, 2.2), o: clamp(q * 3) }); });
  const ang = -Math.PI / 2 + Math.max(0, lt - 1.1) * 2.4;
  tf(a.coin, { x: 540 - 42 + Math.cos(ang) * 230, y: 700 - 50 + Math.sin(ang) * 230, o: P(lt, 1.1, 0.2), s: 1 + 0.1 * Math.sin(lt * 10) });
}
function etfArt(r) {
  const chart = el(r, 'div', 'abs center-x AF-emo', '📈', { top: '330px', fontSize: '330px' });
  const coin = el(r, 'div', 'S-coin', 'B', { left: '640px', top: '560px', width: '220px', height: '220px', background: 'radial-gradient(circle at 35% 30%, #ffc266, #f7931a 55%, #b8650c)', color: '#fff', fontFamily: 'SansKR', fontWeight: 900, fontSize: '150px', boxShadow: '0 0 40px rgba(247,147,26,.6)' });
  const tag = el(r, 'div', 'abs center-x', '<span class="S-tag" style="background:#1f6feb">ETF</span>', { top: '870px' });
  return { chart, coin, tag };
}
function etfRender(lt, dur, a) {
  const k = P(lt, 0, 0.45);
  tf(a.chart, { s: E.outBack(k), o: clamp(k * 3) });
  const q = P(lt, 0.35, 0.4);
  tf(a.coin, { s: E.outBack(q, 2.4), o: clamp(q * 3), r: (1 - q) * -120, y: Math.sin(lt * 4) * 8 });
  tf(a.tag, { s: E.outBack(P(lt, 0.7, 0.35), 2.2), o: P(lt, 0.7, 0.2) });
}
function btcArtOnly(r) { const a = btcArt(r); a.piz.style.display = 'none'; return a; }

STYLES.S1 = {
  stageBg: '#000',
  css: STYLES.AF.css + SERIES_CSS,
  scenes: [
    P1S.title, AF_SCENE.barter, A_SCENE.shell, A_SCENE.bei, AF_SCENE.inflation,
    P1S.coin, P1S.paper, P1S.gold, AF_SCENE.goldfact, P1S.next,
  ],
  globals: seriesGlobals(1, { barter: '아주 옛날', shell: 'BC 1600', inflation: '1700년대', coin: 'BC 600', paper: '1024', gold: '1821' }),
};
STYLES.S2 = {
  stageBg: '#000',
  css: STYLES.AF.css + SERIES_CSS,
  scenes: [
    P2S.title,
    aPhoto('pound', 'dl/boe.jpg', { c1: '세계의 돈은', c2: '영국 파운드 💷', sub: '1914년 전까지 · 런던이 세계 금융의 중심', kb: [[1.05, 0, -40], [1.2, 0, 30]] }),
    P2S.war, P2S.bretton, P2S.degaulle, P2S.nixon, P2S.petro,
    sFact('loop', { art: loopArt, artRender: loopRender, c1: '석유 → 달러 → 국채', c2: '달러 고리 완성 🔁', sub: '석유를 사려면 누구나 달러부터 구해야 한다', capAt: 1.6 }),
    P2S.now, P2S.next,
  ],
  globals: seriesGlobals(2, { pound: '1900년대 초', war: '1914~1945', bretton: '1944', degaulle: '1965', nixon: '1971', petro: '1974', loop: '1974~', now: '2026' }),
};
STYLES.S3 = {
  stageBg: '#000',
  css: STYLES.AF.css + SERIES_CSS,
  scenes: [
    P3S.title, P3S.crisis,
    sFact('bitcoin', { art: btcArtOnly, artRender: btcRender, c1: '2009 비트코인 등장', c2: '중앙은행 없는 돈', sub: '발행 한도 2,100만 개 · 누구도 더 못 찍는다', capAt: 0.5 }),
    sChat('genesis', null, [
      { who: '⛓️ 비트코인 첫 블록 · 2009.1.3', side: 'L', text: '“은행 2차 구제금융 임박”<br>— 그날 신문 제목을 새겨 넣었다' },
    ], '만든 사람은 정체불명', '사토시 나카모토 🕵️', '은행을 구하려 돈을 찍는 세상에 던진 질문', { top: 560, capAt: 1.1 }),
    sChat('pizza', null, [
      { who: '🍕 2010년 5월 22일 · 미국', side: 'L', text: '피자 2판 갖다주면<br>1만 비트코인 줄게요!' },
      { who: '🍕 피자 가게', side: 'R', text: '콜! 😋' },
    ], '비트코인 첫 실물 거래', '피자 2판 = 1만 개', '지금 가치로는 상상도 못 할 금액', { top: 520, capAt: 1.5 }),
    sFact('etf', { art: etfArt, artRender: etfRender, c1: '2024 월가에 입성', c2: '별명은 ‘디지털 금’', sub: '미국 비트코인 현물 ETF 승인', capAt: 0.9 }),
    P3S.ecny, P3S.brics, P3S.gold, P3S.question, P3S.end,
  ],
  globals: seriesGlobals(3, { crisis: '2008', bitcoin: '2009', genesis: '2009', pizza: '2010', etf: '2024', ecny: '2020', brics: '2024', gold: '2022~2024' }),
};
