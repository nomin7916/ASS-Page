// node render.js <style> <fps> <out.mp4|--stills> [t1,t2,...]
// Timeline = beats per scene × 60/bpm (scene cuts land on the beat of that style's music).
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { once } = require('events');

const ROOT = path.join(__dirname, '..');
const BPM = { A: 120, B: 112, C: 104, AF: 120, P1: 120, P2: 120, P3: 120, S1: 120, S2: 120, S3: 120 };
const DRAFT_BEATS = [['hook', 5], ['shell', 7], ['bei', 7], ['coin', 6], ['gold', 6], ['dollar', 6], ['end', 5]];
// A안 전체본: 금 이야기(goldfact)가 끝나는 32초 = 음악 브레이크 뒤 다시 터지는 자리 → 브레턴우즈
const FULL_BEATS = [['hook', 5], ['barter', 8], ['shell', 7], ['bei', 8], ['inflation', 7], ['coin', 7], ['paper', 7], ['gold', 7], ['goldfact', 8], ['bretton', 7], ['nixon', 7], ['now', 6], ['end', 10]];
// 3부작 시안(짧게)
const SERIES_BEATS = {
  P1: [['title', 5], ['barter', 7], ['shell', 7], ['coin', 6], ['paper', 6], ['gold', 7], ['next', 6]],
  P2: [['title', 5], ['war', 6], ['bretton', 8], ['degaulle', 7], ['nixon', 7], ['petro', 9], ['now', 6], ['next', 6]],
  P3: [['title', 5], ['crisis', 6], ['bitcoin', 8], ['ecny', 7], ['brics', 8], ['gold', 6], ['question', 5], ['end', 7]],
  // 전체본(사용자 확정 2026-11-30)
  S1: [['title', 5], ['barter', 8], ['shell', 7], ['bei', 8], ['inflation', 7], ['coin', 7], ['paper', 7], ['gold', 7], ['goldfact', 8], ['next', 7]],
  S2: [['title', 5], ['pound', 7], ['war', 7], ['bretton', 10], ['degaulle', 9], ['nixon', 9], ['petro', 11], ['loop', 8], ['now', 7], ['next', 7]],
  S3: [['title', 5], ['crisis', 7], ['bitcoin', 7], ['genesis', 8], ['pizza', 7], ['etf', 6], ['ecny', 8], ['brics', 9], ['gold', 7], ['question', 5], ['end', 8]],
};
const beatsOf = (style) => JSON.parse(process.env.BEATS || 'null') || SERIES_BEATS[style] || (style === 'AF' ? FULL_BEATS : DRAFT_BEATS);

function timeline(style) {
  const beat = 60 / BPM[style];
  let t = 0;
  const scenes = beatsOf(style).map(([id, b]) => { const s = { id, start: +t.toFixed(4), end: +(t + b * beat).toFixed(4) }; t += b * beat; return s; });
  return { bpm: BPM[style], beat, scenes, total: t };
}

(async () => {
  const [style, fpsArg, out, times] = process.argv.slice(2);
  const fps = Number(fpsArg) || 30;
  const tl = timeline(style);
  if (out === '--tl') { console.log(JSON.stringify(tl)); return; }
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  page.on('pageerror', e => console.error('PAGEERR', e.message));
  page.on('console', m => { if (m.type() === 'error') console.error('CONSOLE', m.text()); });
  await page.addInitScript(x => { window.TL = x; }, tl);
  await page.goto('file://' + path.join(ROOT, 'stage.html'));
  await page.evaluate(s => window.__init(s), style);
  const clip = { x: 0, y: 0, width: 1080, height: 1920 };
  if (out === '--stills') {
    const ts = (times || '').split(',').map(Number);
    fs.mkdirSync(path.join(ROOT, 'out', 'stills'), { recursive: true });
    for (const t of ts) {
      await page.evaluate(x => window.seek(x), t);
      await page.screenshot({ path: path.join(ROOT, 'out', 'stills', `${style}_${t.toFixed(2)}.jpg`), type: 'jpeg', quality: 80, clip });
    }
    await browser.close();
    console.log('stills', ts.length);
    return;
  }
  const n = Math.round(tl.total * fps);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'medium', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const t0 = Date.now();
  for (let f = 0; f < n; f++) {
    await page.evaluate(x => window.seek(x), f / fps);
    const buf = await page.screenshot({ type: 'jpeg', quality: 93, clip });
    if (!ff.stdin.write(buf)) await once(ff.stdin, 'drain');
    if (f % 150 === 0) console.error(`${style} frame ${f}/${n} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  ff.stdin.end();
  await once(ff, 'close');
  await browser.close();
  console.log(JSON.stringify({ out, frames: n, secs: tl.total, took: (Date.now() - t0) / 1000 }));
})().catch(e => { console.error(e); process.exit(1); });
