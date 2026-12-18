// 자산 평가액 추이 「📷 주문내역 사진으로 매매 넣기」(사용자 요청 2026-11-26)
//
// 증권사 주문·체결내역 사진 → /api/holdings-photo(kind 'trades', Gemini) → 줄 `매매 | 날짜 | 코드 | 종목명 | 구분 | 체결수량 | 체결단가`
//   → 해석(parseTradeText) → 날짜·종목·구분별로 합침(groupTrades — 같은 날 여러 번 체결 = 수량 합 · 단가 가중평균)
//   → 날짜순(같은 날은 매도 먼저)으로 계좌의 매매 기록(tradeLog)에만 적는다 — ⚠️ 보유 기록·계좌 표 수량·원가·예수금은 바꾸지 않는다
//     (사용자 확정 2026-12-15 · 모든 계좌 — 아래 「매매 기록 = 매매 내역에만」).
// 사용자 사진 사례(미래에셋 MY주식 → 주문내역(최근 1개월)): 종목명은 화면 위 제목에만 있고, 날짜는 '11.17'(연도 없음),
//   열은 주문날짜·구분·주문단가·체결수량·평균체결가 → 체결수량·평균체결가를 쓴다(주문단가 아님).
// 두 번 적지 않기: 매매 기록(tradeLog)과 예전 방식이 그날 보유 기록에 남긴 매매(snapshot.trades)에 종목·구분·수량(또는 줄마다 parts)이 같은 것이 있으면 건너뛴다.
// ⚠️ 사진·계좌번호는 저장하지 않는다. ⚠️ utils·backdatedTrade·holdingsPhoto는 import가 없는 모듈이라
//    scripts/verify-trade-photo.mjs가 이 파일을 직접 import한다(.ts 확장자 import — evalCompare와 같은 규약).

import { resolveHoldings, snapshotItemsFromPortfolio, generateId } from './utils.ts';
import { tradeKeyOf } from './backdatedTrade.ts';
import { normName, nameEq, nameStarts, nameLike } from './holdingsPhoto.ts';

export interface TradeRow { date: string; rawDate: string; code: string; name: string; side: 'buy' | 'sell'; qty: number; price: number; line: string }
export interface TradeSkip { line: string; reason: string }
export interface TradeParsed { rows: TradeRow[]; skipped: TradeSkip[]; none: boolean }
// parts = 사진의 줄마다 [체결수량, 체결가] — 그날 기록에 남겨 사진을 나눠 올려도 이미 넣은 줄은 다시 넣지 않는다(사용자 요청 2026-12-14)
// force = 사용자가 「빠진 N주 넣기」를 고른 묶음(oldmix의 gap) — 이미 넣은 매매 검사를 건너뛴다(2026-12-14)
export interface TradeGroup { date: string; rawDate: string; code: string; name: string; side: 'buy' | 'sell'; qty: number; price: number; fills: number; parts?: [number, number][]; force?: boolean }
export type TradeStatus = 'ok' | 'nodate' | 'future' | 'noitem' | 'notyet' | 'dup' | 'dayedit' | 'noprice' | 'short' | 'fail' | 'intable' | 'anchorfail' | 'check' | 'oldmix';

const num = (v: unknown): number => {
  if (v === '' || v == null) return 0;
  const n = parseFloat(String(v).replace(/[,\s원주$]/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const r15 = (n: number): number => (Number.isFinite(n) ? Number(n.toPrecision(15)) : 0);
const pad = (n: number): string => String(n).padStart(2, '0');
const realDate = (y: number, m: number, d: number): string => {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return '';
  return `${y}-${pad(m)}-${pad(d)}`;
};

// 사진의 날짜 → YYYY-MM-DD. 연도가 없으면(11.17) 오늘 이전의 가장 가까운 날(올해, 오늘보다 뒤면 작년).
export function normTradeDate(raw: unknown, today: string): string {
  const s = String(raw ?? '').trim().replace(/\s+/g, '');
  let m = /^(\d{4})[.\-/년](\d{1,2})[.\-/월](\d{1,2})일?$/.exec(s);
  if (m) return realDate(+m[1], +m[2], +m[3]);
  m = /^(\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})$/.exec(s);
  if (m) return realDate(2000 + +m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[.\-/월](\d{1,2})일?$/.exec(s);
  if (!m) return '';
  const ty = /^\d{4}/.test(today) ? +today.slice(0, 4) : new Date().getFullYear();
  const cur = realDate(ty, +m[1], +m[2]);
  if (cur && (!today || cur <= today)) return cur;
  return realDate(ty - 1, +m[1], +m[2]);
}

// 국내·펀드 코드(4~12) + 해외 티커(3자 이하 영문·점 갈래) — ⚠️ src/holdingsPhoto.ts와 같은 식
const CODE_RE = /^(?:[0-9A-Za-z]{4,12}|[A-Za-z]{1,3}|[A-Za-z]{1,4}\.[A-Za-z]{1,2})$/;

export function parseTradeText(text: string, today: string): TradeParsed {
  const rows: TradeRow[] = [];
  const skipped: TradeSkip[] = [];
  let none = false;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.replace(/^[\s*>`|-]+/, '').trim();
    if (!line) continue;
    if (/^없음\.?$/.test(line)) { none = true; continue; }
    if (!/^매매\s*\|/.test(line)) continue;
    const f = line.split('|').map(x => x.trim());
    if (f.length < 7) { skipped.push({ line, reason: '칸이 모자람' }); continue; }
    const [, rawDate, codeRaw, name, sideRaw, qtyRaw, priceRaw] = f;
    const side = /매수|buy/i.test(sideRaw) ? 'buy' : /매도|sell/i.test(sideRaw) ? 'sell' : '';
    if (!side) { skipped.push({ line, reason: '매수·매도를 못 읽음' }); continue; }
    const qty = num(qtyRaw);
    if (!(qty > 0)) { skipped.push({ line, reason: '체결수량 없음' }); continue; }
    const code = CODE_RE.test(codeRaw) ? codeRaw.toUpperCase() : '';
    if (!code && !name) { skipped.push({ line, reason: '종목을 못 읽음' }); continue; }
    rows.push({ date: normTradeDate(rawDate, today), rawDate, code, name, side, qty, price: Math.max(0, num(priceRaw)), line });
  }
  return { rows, skipped, none: none && rows.length === 0 };
}

// 구독 AI(Gemini 앱·Claude 앱)에 사진과 함께 줄 부탁 글 — API 키 없이 읽는 길(사용자 요청 2026-11-26: Gemini Pro·Claude 구독).
// ⚠️ 답 줄 형식은 서버 부탁 문장(api/_holdingsPhoto.ts buildTradePrompt)과 같아야 한다 — verify:trade-photo #P10이 대조한다.
// 사진을 읽힐 AI(다른 사용자는 이 길만 — 사용자 확정 2026-11-26: "각자 구독 AI와 연동 · 최대한 무료"). 전부 무료 계정으로 사진을 올릴 수 있는 곳,
// 차례 = 무료로 사진 읽기가 넉넉한 순. id는 src/aiProviders.ts AI_HANDS의 id(주소는 그 표 하나 — verify:trade-photo #P12).
export const PHOTO_AI_IDS = ['gemini', 'chatgpt', 'claude', 'copilot', 'grok', 'lechat', 'deepseek'];
export const TRADE_LINE_FORMAT = '매매 | 날짜 | 코드 | 종목명 | 구분 | 체결수량 | 체결단가';
export function tradeAskPrompt({ cands, today }: { cands: { code: string; name: string }[]; today: string }): string {
  const list = (cands || []).length > 0 ? cands.map(c => `${c.code || '-'} ${c.name || ''}`.trim()).join('\n') : '(목록 없음)';
  return [
    `첨부한 증권사 앱의 주문내역·체결내역 사진을 읽어, 체결된 매매마다 아래 형식의 줄 하나로만 답해 주세요. 설명·머리말·표·코드블록 없이 결과 줄만 씁니다.`,
    TRADE_LINE_FORMAT,
    ``,
    `- 날짜는 YYYY-MM-DD로 씁니다. 사진에 연도가 없으면 오늘(${today}) 이전의 가장 가까운 날로 정합니다.`,
    `- 줄마다 종목명이 없고 화면 위(제목)에만 있으면 그 이름을 모든 줄에 씁니다.`,
    `- 아래 [종목 목록]에 같은 종목이 있으면 코드 자리에 그 코드를, 없으면 '-'를 씁니다. 코드를 지어내지 마세요.`,
    `- 구분은 '매수' 또는 '매도'만 씁니다.`,
    `- 체결수량은 '체결수량'(실제 체결)입니다. '주문수량'이 아닙니다. 미체결·취소·거부 줄은 빼 주세요.`,
    `- 체결단가는 '평균체결가'·'체결단가'입니다. '주문단가'가 아닙니다.`,
    `- 같은 날 여러 번 체결했으면 합치지 말고 줄마다 씁니다.`,
    `- 계좌번호·이름 같은 개인정보는 쓰지 않습니다.`,
    ``,
    `[종목 목록]`,
    list,
    ``,
    `예)`,
    `매매 | ${today.slice(0, 4) || '2026'}-11-24 | 0091P0 | TIGER 머니마켓액티브 | 매도 | 50 | 103,920`,
  ].join('\n');
}

// 같은 날·같은 종목·같은 구분 = 한 건(수량 합 · 단가 = 체결가가 있는 줄의 수량 가중평균).
export function groupTrades(rows: TradeRow[]): TradeGroup[] {
  const map = new Map<string, TradeGroup & { pq: number; pv: number }>();
  for (const r of rows) {
    const sk = r.code ? `c:${r.code}` : `n:${normName(r.name)}`;
    const k = `${r.date}|${sk}|${r.side}`;
    const g = map.get(k) || { date: r.date, rawDate: r.rawDate, code: r.code, name: r.name, side: r.side, qty: 0, price: 0, fills: 0, parts: [], pq: 0, pv: 0 };
    g.qty = r15(g.qty + r.qty);
    g.fills += 1;
    g.parts!.push([r.qty, r.price]);
    if (r.price > 0) { g.pq = r15(g.pq + r.qty); g.pv += r.qty * r.price; }
    if (!g.name && r.name) g.name = r.name;
    map.set(k, g);
  }
  return [...map.values()].map(({ pq, pv, ...g }) => ({ ...g, price: pq > 0 ? r15(pv / pq) : 0 }));
}

// 사진 줄 → 그날 보유 항목(스냅샷 항목엔 id가 없다) 위치. 코드 → 이름 같음 → 잘린 이름(앞부분 4글자 이상, 하나뿐) → 글자 인식 실수(I·l, 하나뿐).
// 이름은 운용사·상표를 넘어서(「삼성 KODEX X」=「KODEX X」 · 「KBSTAR X」=「RISE X」 — etfBrand).
export function matchTradeIndex(g: { code: string; name: string }, items: any[]): number {
  const list = Array.isArray(items) ? items : [];
  const ok = (it: any) => it && it.type === 'stock' && !it.isManualCash;
  if (g.code) {
    const i = list.findIndex(it => ok(it) && String(it.code ?? '').trim().toUpperCase() === g.code);
    if (i >= 0) return i;
  }
  const rn = normName(g.name);
  if (!rn) return -1;
  const ex = list.findIndex(it => ok(it) && nameEq(it.name, g.name));
  if (ex >= 0) return ex;
  if (rn.length < 4) return -1;
  const idx = (f: (it: any) => boolean) => list.map((it, i) => (ok(it) && f(it) ? i : -1)).filter(i => i >= 0);
  const head = idx(it => nameStarts(it.name, g.name));
  if (head.length === 1) return head[0];
  const short = idx(it => nameStarts(g.name, it.name));
  if (short.length === 1) return short[0];
  const ocr = idx(it => nameEq(it.name, g.name, true) || nameStarts(it.name, g.name, 4, true));
  if (ocr.length === 1) return ocr[0];
  // 글자가 대부분 같음(사진 맞추기의 분배금·주문내역과 같은 0.75 · 둘째와 0.15 차이 — 사용자 확정 2026-12-14)
  const like = list.map((it, i) => ({ i, s: ok(it) ? nameLike(g.name, it.name) : 0 })).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
  return like.length && like[0].s >= 0.75 && (like.length < 2 || like[0].s - like[1].s >= 0.15) ? like[0].i : -1;
}

const baseAt = (p: any, date: string): any[] => snapshotItemsFromPortfolio(resolveHoldings(p, date).items || []);
const prevDay = (d: string): string => {
  const t = Date.parse(`${d}T00:00:00Z`);
  return Number.isFinite(t) ? new Date(t - 86400000).toISOString().slice(0, 10) : d;
};
const sortedSnaps = (p: any): any[] => (Array.isArray(p?.holdingSnapshots) ? p.holdingSnapshots : [])
  .filter((s: any) => s && Array.isArray(s.items) && s.date)
  .slice().sort((a: any, b: any) => String(a.date).localeCompare(String(b.date)));
const qtyOf = (items: any[], k: string): number => {
  const it = (items || []).find((x: any) => tradeKeyOf(x) === k);
  return it ? num(it.quantity) : 0;
};
const signed = (g: TradeGroup): number => (g.side === 'buy' ? g.qty : -g.qty);

export interface TradeResult extends TradeGroup {
  status: TradeStatus; k: string; itemName: string; before: number; after: number;
  costBefore: number; costAfter: number; mode: '' | 'add' | 'move'; reason: string; already?: number;
  gap?: { qty: number; price: number; cur: number } | null;
}

// 이미 넣은 줄 빼기 — 수량이 같고 체결가가 같으면(어느 한쪽 체결가가 없으면 수량만) 같은 줄.
export function leftParts(parts: [number, number][], done: [number, number][]): [number, number][] {
  const pool = (done || []).map(d => [num(d[0]), num(d[1])]);
  return (parts || []).filter(([q, pr]) => {
    const i = pool.findIndex(([dq, dp]) => r15(dq) === r15(q) && (!(dp > 0) || !(pr > 0) || r15(dp) === r15(pr)));
    if (i < 0) return true;
    pool.splice(i, 1);
    return false;
  });
}
// 예전 기록(줄마다 기록 없음 — 수량 합·가중평균 단가뿐)마다 그 수량·단가가 되는 줄 묶음을 찾아 뺀다 · 하나라도 못 찾으면 null.
export function leftOfOld(parts: [number, number][], olds: { qty: unknown; price: unknown }[]): [number, number][] | null {
  let rest = (parts || []).slice();
  for (const o of olds || []) {
    const want = num(o.qty), price = num(o.price);
    if (rest.length > 20) return null;
    let found: number[] | null = null;
    const walk = (i: number, sel: number[], q: number) => {
      if (found) return;
      if (r15(q) === r15(want)) {
        const pq = sel.filter(j => rest[j][1] > 0).reduce((a, j) => a + rest[j][0], 0);
        const avg = pq > 0 ? sel.reduce((a, j) => a + (rest[j][1] > 0 ? rest[j][0] * rest[j][1] : 0), 0) / pq : 0;
        if (!(price > 0) || !(avg > 0) || Math.abs(avg / price - 1) <= 1e-6) found = sel.slice();
        return;
      }
      if (q > want || i >= rest.length) return;
      sel.push(i); walk(i + 1, sel, q + rest[i][0]); sel.pop();
      walk(i + 1, sel, q);
    };
    walk(0, [], 0);
    if (!found) return null;
    const pick = new Set(found);
    rest = rest.filter((_, i) => !pick.has(i));
  }
  return rest;
}

// ── 매매 기록 = 매매 내역에만(사용자 확정 2026-12-15 — 「매매 기록은 매매 내역에만 · 계좌의 실제 수량·평균단가·예수금은 바꾸지 않는다 · 모든 계좌」) ──
// 전에는 사진 매매를 지난 날짜 매매(backdatedTrade)로 넣어 그날 뒤의 보유 기록과 계좌 표 수량·원가·예수금까지 바꿨다 →
// 해외 8559 GPIQ가 2,644 → 5,707주로 늘어 평가금이 두 배가 됐다(같은 매매가 잔고 사진·표 수정과 겹쳐 두 번 더해짐).
// 이제 계좌의 매매 기록 tradeLog 에만 한 줄씩 남긴다 — 보유 기록·계좌 표·예수금은 손대지 않는다(계좌 수량은 잔고 사진·표에서만 맞춘다).
// tradeLog 한 줄 = { id, d(YYYY-MM-DD), k(tradeKeyOf — 'stock|c:CODE'), code, name, side, qty, price, src('photo'), parts?, at }
// 읽는 곳 = watchlistChart.buildTradeMarks ②(지난 날짜 기록 holdingSnapshots[].trades와 같은 자리) → 휴대폰·PC 매매 내역·차트 깃발.
// ⚠️ 저장 = App Drive 구조 지문의 tradeLogKey — 빼면 기록이 저장되지 않는다.
export interface TradeLogEntry { id: string; d: string; k: string; code: string; name: string; side: 'buy' | 'sell'; qty: number; price: number; src: string; parts?: [number, number][]; shot?: string; at: string }
export const MAX_TRADE_LOG = 3000;
const ISO_D = /^\d{4}-\d{2}-\d{2}$/;
export function tradeLogOf(p: any): TradeLogEntry[] {
  return (Array.isArray(p?.tradeLog) ? p.tradeLog : []).filter((e: any) => e && ISO_D.test(String(e.d || '')) && e.k
    && (e.side === 'buy' || e.side === 'sell') && num(e.qty) > 0);
}
// 이 계좌의 종목 — 그날 보유 → 지금 계좌 표 → 지난 보유 기록(최근부터). 어디에도 없으면 null(넣지 않음 — 남의 종목을 적지 않게).
function tradeItemOf(p: any, g: { code: string; name: string }, date: string): any {
  const base = baseAt(p, date);
  let i = matchTradeIndex(g, base);
  if (i >= 0) return base[i];
  const live = (p && p.portfolio) || [];
  i = matchTradeIndex(g, live);
  if (i >= 0) return live[i];
  for (const s of sortedSnaps(p).reverse()) {
    i = matchTradeIndex(g, s.items);
    if (i >= 0) return s.items[i];
  }
  return null;
}

// 기록 — 계좌 객체 p(계좌 하나)를 받아 새 계좌(tradeLog만 늘어남)와 건마다의 결과를 돌려준다(원본은 바꾸지 않는다).
// 화면은 미리 한 번(결과·되돌리기 준비) · 앱 탭 갱신 함수 안에서 최신 계좌 위에서 한 번 더 부른다(같은 결과).
// live·cash·moved 는 늘 빈 값(계좌 표·예수금을 바꾸지 않는다) — 화면 코드와 맞추려고 남겨 둔 자리.
export function runTradePhoto(p0: any, groups: TradeGroup[], opts: { accountType?: string; cashOn?: boolean; today: string; anchored?: boolean; shot?: string }): {
  next: any; results: TradeResult[]; live: { k: string; name: string; qtyBefore: number; qtyAfter: number; costBefore: number; costAfter: number }[];
  cash: { before: number; after: number } | null; applied: number; moved: string[];
} {
  const today = opts.today || '';
  const order = [...(groups || [])].sort((a, b) =>
    String(a.date).localeCompare(String(b.date)) || (a.side === b.side ? 0 : a.side === 'sell' ? -1 : 1)
    || String(a.name).localeCompare(String(b.name)));
  const snaps0 = sortedSnaps(p0);
  const log0 = tradeLogOf(p0);
  const codeOf = new Map<TradeResult, string>();
  const results: TradeResult[] = order.map(g => {
    const r: TradeResult = { ...g, status: 'ok', k: '', itemName: g.name, before: 0, after: 0, costBefore: 0, costAfter: 0, mode: '', reason: '' };
    if (!g.date) { r.status = 'nodate'; return r; }
    if (today && g.date > today) { r.status = 'future'; return r; }
    const item = tradeItemOf(p0, g, g.date);
    if (!item) { r.status = 'noitem'; return r; }
    r.k = tradeKeyOf(item);
    r.itemName = item.name || g.name;
    codeOf.set(r, String(item.code || g.code || '').trim());
    r.before = r.after = qtyOf(baseAt(p0, g.date), r.k);
    if (g.force) {
      if (g.side === 'buy' && !(g.price > 0)) r.status = 'noprice';
      return r;
    }
    // 이미 적은 매매 — 예전 방식이 그날 보유 기록에 남긴 것(snapshot.trades)과 매매 기록(tradeLog)을 같이 본다
    const day = snaps0.find((s: any) => s.date === g.date);
    const recs = [
      ...(day && Array.isArray(day.trades) ? day.trades : []),
      ...log0.filter(e => e.d === g.date).map(e => ({ k: e.k, side: e.side, qty: e.qty, price: e.price, src: e.src, ...(Array.isArray(e.parts) ? { parts: e.parts } : {}) })),
    ].filter((t: any) => t && t.k === r.k && t.side === g.side);
    if (recs.some((t: any) => r15(num(t.qty)) === r15(g.qty))) { r.status = 'dup'; return r; }
    // 줄마다 남긴 매매(parts)가 있으면 — 이미 적은 줄은 빼고 남은 줄만(겹쳐 찍은 사진을 나눠 올린 때).
    const done = recs.flatMap((t: any) => (Array.isArray(t.parts) ? t.parts : []));
    if (done.length && Array.isArray(g.parts) && g.parts.length) {
      const left = leftParts(g.parts, done);
      if (left.length === 0) { r.status = 'dup'; return r; }
      if (left.length < g.parts.length) {
        const pq = left.filter(([, pr]) => pr > 0).reduce((a, [q]) => a + q, 0);
        r.already = g.parts.length - left.length;
        r.parts = left; r.fills = left.length;
        r.qty = r15(left.reduce((a, [q]) => a + q, 0));
        r.price = pq > 0 ? r15(left.reduce((a, [q, pr]) => a + (pr > 0 ? q * pr : 0), 0) / pq) : 0;
      }
    }
    // 줄마다 기록이 없는 예전 사진 매매(2026-12-14 전에 넣음) — 그 수량·단가가 되는 줄 묶음을 이번 사진에서 찾아 빼고 남은 줄만.
    // 못 찾으면: 이번 사진이 예전보다 적거나 같으면 이미 적은 것(dup) · 많으면 적지 않고 「이미 적은 매매와 안 맞음」(oldmix) —
    // 그때 빠진 수량·단가(gap = 사진 합 − 예전 합)를 붙여 화면이 「빠진 N주 적기」를 고르게 한다(사용자 요청 2026-12-14).
    const olds = recs.filter((t: any) => t.src === 'photo' && !Array.isArray(t.parts));
    if (olds.length && Array.isArray(r.parts) && r.parts.length) {
      const left = leftOfOld(r.parts, olds);
      if (left && left.length === 0) { r.status = 'dup'; return r; }
      if (!left) {
        const oq = r15(olds.reduce((a: number, t: any) => a + num(t.qty), 0));
        if (r15(r.qty) <= oq) { r.status = 'dup'; return r; }
        const oa = olds.reduce((a: number, t: any) => a + num(t.qty) * num(t.price), 0);
        const gq = r15(r.qty - oq);
        const gp = oa > 0 ? Math.round(((r.qty * r.price - oa) / gq) * 100) / 100 : r.price;
        r.status = 'oldmix';
        r.gap = { qty: gq, price: gp > 0 ? gp : r.price, cur: oq };
        return r;
      }
      const pq = left.filter(([, pr]) => pr > 0).reduce((a, [q]) => a + q, 0);
      r.already = (r.already || 0) + r.parts.length - left.length;
      r.parts = left; r.fills = left.length;
      r.qty = r15(left.reduce((a, [q]) => a + q, 0));
      r.price = pq > 0 ? r15(left.reduce((a, [q, pr]) => a + (pr > 0 ? q * pr : 0), 0) / pq) : 0;
    }
    // 그날 손으로 적은 매매(자산검증 · src hand)가 있으면 사진 수량을 그 위에 더하지 않는다(사용자 확정 2026-12-14) —
    // 같거나 적으면 이미 적은 매매(dup) · 많으면 적지 않고 「빠진 N주 적기」를 고르게(oldmix + gap)
    const hands = recs.filter((t: any) => t.src !== 'photo' && !Array.isArray(t.parts));
    if (hands.length) {
      const hq = r15(hands.reduce((a: number, t: any) => a + num(t.qty), 0));
      if (r15(r.qty) <= hq) { r.status = 'dup'; return r; }
      const ha = hands.reduce((a: number, t: any) => a + num(t.qty) * num(t.price), 0);
      const gq = r15(r.qty - hq);
      const gp = ha > 0 && r.price > 0 ? Math.round(((r.qty * r.price - ha) / gq) * 100) / 100 : r.price;
      r.status = 'oldmix';
      r.gap = { qty: gq, price: gp > 0 ? gp : r.price, cur: hq };
      return r;
    }
    if (g.side === 'buy' && !(g.price > 0)) { r.status = 'noprice'; return r; }
    return r;
  });
  // 글자를 잘못 읽은 매도 막기 — 그날(또는 전날) 보유 + 그날까지 적은·적을 매수(매매 내역 — 보유 기록엔 더하지 않으므로)보다
  // 많이 판 기록은 적지 않는다(99,999주 같은 잘못 읽은 숫자). 보유 기록에 없던 종목은 보지 않는다(기록이 모자랄 수 있음).
  for (const r of results) {
    if (r.status !== 'ok' || r.side !== 'sell' || !r.k || r.force) continue;
    const held = Math.max(r.before, qtyOf(baseAt(p0, prevDay(r.date)), r.k));
    if (!(held > 0)) continue;
    const buys = results.filter(x => x !== r && x.k === r.k && x.date <= r.date && x.side === 'buy' && (x.status === 'ok' || x.status === 'dup')).reduce((a, x) => a + num(x.qty), 0)
      + log0.filter(e => e.k === r.k && e.d <= r.date && e.side === 'buy').reduce((a, e) => a + num(e.qty), 0);
    if (r15(r.qty) > r15(held + buys)) r.status = 'short';
  }
  const at = new Date().toISOString();
  const add: TradeLogEntry[] = [];
  for (const r of results) {
    if (r.status !== 'ok') continue;
    add.push({
      id: generateId(), d: r.date, k: r.k, code: codeOf.get(r) || '', name: r.itemName || r.name || '', side: r.side,
      qty: r15(r.qty), price: r.price > 0 ? r15(r.price) : 0, src: 'photo',
      ...(Array.isArray(r.parts) && r.parts.length ? { parts: r.parts.map(([q, pr]) => [num(q), num(pr)] as [number, number]) } : {}),
      ...(opts.shot ? { shot: String(opts.shot) } : {}), at,
    });
  }
  const applied = add.length;
  const next = applied > 0 ? { ...p0, tradeLog: [...(Array.isArray(p0?.tradeLog) ? p0.tradeLog : []), ...add].slice(-MAX_TRADE_LOG) } : p0;
  return { next, results, live: [], cash: null, applied, moved: [] };
}

// 되돌리기 — 적기 전의 매매 기록(tradeLog)으로 돌려놓는다(보유 기록·계좌 표·예수금은 적을 때도 바꾸지 않았다).
export function tradePhotoUndo(p0: any): any {
  return { hasLog: Object.prototype.hasOwnProperty.call(p0 || {}, 'tradeLog'), tradeLog: p0?.tradeLog };
}
export function undoTradePhoto(p: any, u: any): any {
  if (!p || !u) return p;
  const next: any = { ...p };
  if (u.hasLog) next.tradeLog = u.tradeLog; else delete next.tradeLog;
  return next;
}

// oldmix 줄에서 「빠진 N주 넣기」를 고르면 넣을 묶음 — 줄 기록 없이(다음 사진 때 예전 기록과 합쳐 비교) · 이미 넣은 매매 검사는 건너뜀
export function tradeGapGroup(r: TradeResult): TradeGroup | null {
  if (!r || r.status !== 'oldmix' || !r.gap || !(r.gap.qty > 0)) return null;
  return { date: r.date, rawDate: r.rawDate, code: r.code, name: r.name, side: r.side, qty: r.gap.qty, price: r.gap.price, fills: 1, force: true };
}

// ── 사진으로 그날 매매 내역 정정(사용자 요청 2026-12-18 — 해외 계좌 「매수 내역 사진 → 그 날짜의 기존 매매 내역을 사진의 최신 내용으로」) ──
// 정정 단위 = 사진에 나온 (날짜, 종목) — 그 날짜·종목의 매매 기록(tradeLog, 매수·매도 모두)을 사진의 매매로 바꾼다.
//   사진에 없는 날짜·종목은 그대로(다른 종목만 찍힌 같은 날 기록도 그대로).
// ⚠️ 매매 내역(tradeLog)만 바꾼다 — 계좌 수량·평균단가·예수금·지난 보유 기록은 그대로(위 「매매 기록 = 매매 내역에만」).
// ⚠️ 그날 보유 기록에 넣은 매매(holdingSnapshots[].trades — 자산검증에서 넣어 보유 수량에 들어간 매매)가 있는 종목은 정정하지 않는다('hand') —
//    그 매매는 보유 수량과 묶여 있어 사진으로 바꾸면 수량과 어긋난다(자산검증에서 고친다).
// ⚠️ 같은 날·같은 종목 묶음에 체결가를 못 읽은 매수가 하나라도 있으면 그 묶음 전체를 정정하지 않는다('noprice' — 반쪽 정정 금지).
// 화면은 planTradeFix로 미리 보기 → 사용자가 「정정」을 누를 때만 applyTradeFix(앱 탭의 최신 계좌 위에서 다시 계산 — 같은 결과).
// 최신 사진 우선(사용자 요청 2026-12-18 「사진이 가진 생성 날짜를 기준으로 · 최신 사진의 내용으로」): 사진 기록마다 그 사진을 찍은 때(`shot` — 파일 시각)를 남기고,
//   지금 기록이 더 늦게 찍은 사진에서 온 것이면 이번(옛) 사진으로 덮지 않는다('newer'). shot 이 없는 예전 기록은 옛것으로 본다.
// 사진에 없는 기록은 지운다(사용자 요청 2026-12-18 「사진에는 매도·매수 기록이 없는데 기존에 입력된 것이 있다면 사진을 기준으로」) — 'drop':
//   사진이 보여 준 기간(사진 매매의 첫 날 ~ 끝 날) 안의 매매 기록 가운데 사진에 없는 (날짜, 종목). 사진이 한 종목뿐이면(종목으로 걸러 본 화면일 수 있다) 그 종목만.
//   그날 보유 기록에 넣은 매매가 있는 종목('hand')·더 늦게 찍은 사진의 기록('newer')은 지우지 않는다. 미리 보기에 보이고 「정정」을 누를 때만.
export type TradeFixStatus = 'fix' | 'add' | 'drop' | 'same' | 'hand' | 'newer' | 'nodate' | 'future' | 'noitem' | 'noprice';
export const tradeFixGo = (s: TradeFixStatus | string): boolean => s === 'fix' || s === 'add' || s === 'drop';
// 사진 파일 시각(ms) 여럿 → 가장 늦은 시각(ISO) · 없거나 미래(1일 넘게)면 지금
export function photoShotOf(ms: unknown[], now: number = Date.now()): string {
  const t = (Array.isArray(ms) ? ms : []).map(Number).filter(x => Number.isFinite(x) && x > 0 && x <= now + 864e5);
  return new Date(t.length ? Math.max(...t) : now).toISOString();
}
export interface TradeFixLine { side: 'buy' | 'sell'; qty: number; price: number; parts?: [number, number][] }
export interface TradeFixRow { d: string; rawDate: string; k: string; code: string; name: string; status: TradeFixStatus; before: TradeFixLine[]; after: TradeFixLine[]; ids: string[]; shot?: string }
const fixSame = (a: TradeFixLine[], b: TradeFixLine[]): boolean => {
  if (a.length !== b.length) return false;
  const key = (x: TradeFixLine) => `${x.side}|${r15(num(x.qty))}|${r15(num(x.price))}`;
  const ka = a.map(key).sort(), kb = b.map(key).sort();
  return ka.every((x, i) => x === kb[i]);
};
export function planTradeFix(p0: any, groups: TradeGroup[], opts: { today: string; shot?: string }): { rows: TradeFixRow[]; changes: number } {
  const today = opts.today || '';
  const shot = String(opts.shot || '');
  const snaps0 = sortedSnaps(p0);
  const log0 = tradeLogOf(p0);
  const rows: TradeFixRow[] = [];
  const buckets = new Map<string, TradeFixRow & { gs: TradeGroup[] }>();
  const bad = (g: TradeGroup, status: TradeFixStatus): TradeFixRow => ({ d: g.date || '', rawDate: g.rawDate || '', k: '', code: g.code || '', name: g.name || '', status,
    before: [], after: [{ side: g.side, qty: r15(g.qty), price: g.price > 0 ? r15(g.price) : 0 }], ids: [] });
  for (const g of groups || []) {
    if (!g || !g.date) { if (g) rows.push(bad(g, 'nodate')); continue; }
    if (today && g.date > today) { rows.push(bad(g, 'future')); continue; }
    const item = tradeItemOf(p0, g, g.date);
    if (!item) { rows.push(bad(g, 'noitem')); continue; }
    const k = tradeKeyOf(item);
    const bk = `${g.date}|${k}`;
    const b = buckets.get(bk) || { d: g.date, rawDate: g.rawDate || '', k, code: String(item.code || g.code || '').trim(), name: item.name || g.name || '', status: 'fix' as TradeFixStatus, before: [], after: [], ids: [], gs: [] };
    b.gs.push(g);
    buckets.set(bk, b);
  }
  for (const b of buckets.values()) {
    const { gs, ...row } = b;
    row.after = gs.map(g => ({ side: g.side, qty: r15(g.qty), price: g.price > 0 ? r15(g.price) : 0,
      ...(Array.isArray(g.parts) && g.parts.length ? { parts: g.parts.map(([q, pr]) => [num(q), num(pr)] as [number, number]) } : {}) }));
    const mine = log0.filter(e => e.d === row.d && e.k === row.k && !(e as any).del);
    row.before = mine.map(e => ({ side: e.side, qty: r15(num(e.qty)), price: r15(num(e.price)) }));
    row.ids = mine.map(e => String(e.id));
    const lastShot = mine.map(e => String((e as any).shot || '')).sort().pop() || '';
    if (lastShot) row.shot = lastShot;
    const day = snaps0.find((s: any) => s.date === row.d);
    const hands = (day && Array.isArray(day.trades) ? day.trades : []).filter((t: any) => t && t.k === row.k);
    if (hands.length) {
      row.status = 'hand';
      row.before = [...row.before, ...hands.map((t: any) => ({ side: t.side === 'sell' ? 'sell' : 'buy', qty: r15(num(t.qty)), price: r15(num(t.price)) } as TradeFixLine))];
    } else if (gs.some(g => g.side === 'buy' && !(g.price > 0))) row.status = 'noprice';
    else if (fixSame(row.before, row.after)) row.status = 'same';
    else if (shot && lastShot > shot) row.status = 'newer';
    else row.status = row.before.length ? 'fix' : 'add';
    rows.push(row);
  }
  const ds = [...buckets.values()].map(b => b.d).sort();
  if (ds.length) {
    const lo = ds[0], hi = ds[ds.length - 1];
    const ks = new Set([...buckets.values()].map(b => b.k));
    const gone = new Map<string, TradeFixRow>();
    for (const e of log0) {
      if (!e || (e as any).del || !(e.d >= lo && e.d <= hi) || buckets.has(`${e.d}|${e.k}`)) continue;
      if (ks.size === 1 && !ks.has(e.k)) continue;
      const gk = `${e.d}|${e.k}`;
      const r = gone.get(gk) || { d: e.d, rawDate: '', k: e.k, code: String(e.code || ''), name: e.name || '', status: 'drop' as TradeFixStatus, before: [], after: [], ids: [] };
      r.before.push({ side: e.side, qty: r15(num(e.qty)), price: r15(num(e.price)) });
      r.ids.push(String(e.id));
      const es = String((e as any).shot || '');
      if (es && es > String(r.shot || '')) r.shot = es;
      gone.set(gk, r);
    }
    for (const r of gone.values()) {
      const day = snaps0.find((s: any) => s.date === r.d);
      if ((day && Array.isArray(day.trades) ? day.trades : []).some((t: any) => t && t.k === r.k)) r.status = 'hand';
      else if (shot && String(r.shot || '') > shot) r.status = 'newer';
      rows.push(r);
    }
  }
  rows.sort((a, b) => String(a.d).localeCompare(String(b.d)) || String(a.name).localeCompare(String(b.name)));
  return { rows, changes: rows.filter(r => tradeFixGo(r.status)).length };
}
// 정정 — 새 계좌(tradeLog만 바뀜)와 계획. 고칠 (날짜, 종목)의 기존 기록을 모두 빼고 사진의 매매를 넣는다. 원본은 바꾸지 않는다.
export function applyTradeFix(p0: any, groups: TradeGroup[], opts: { today: string; shot?: string }): { next: any; plan: { rows: TradeFixRow[]; changes: number } } {
  const plan = planTradeFix(p0, groups, opts);
  const go = plan.rows.filter(r => tradeFixGo(r.status));
  if (!go.length) return { next: p0, plan };
  const drop = new Set(go.map(r => `${r.d}|${r.k}`));
  const at = new Date().toISOString();
  const keep = (Array.isArray(p0?.tradeLog) ? p0.tradeLog : []).filter((e: any) => !(e && drop.has(`${e.d}|${e.k}`)));
  const add: TradeLogEntry[] = go.flatMap(r => r.after.map(x => ({
    id: generateId(), d: r.d, k: r.k, code: r.code, name: r.name, side: x.side, qty: r15(x.qty), price: x.price > 0 ? r15(x.price) : 0,
    src: 'photo', ...(Array.isArray(x.parts) && x.parts.length ? { parts: x.parts } : {}), ...(opts.shot ? { shot: String(opts.shot) } : {}), at,
  })));
  return { next: { ...p0, tradeLog: [...keep, ...add].slice(-MAX_TRADE_LOG) }, plan };
}
export const TRADE_FIX_TEXT: Record<TradeFixStatus, string> = {
  fix: '정정',
  add: '새로 기록',
  drop: '사진에 없음 — 지움',
  same: '같음',
  newer: '더 최신 사진으로 기록됨',
  hand: '보유 기록의 매매 — 자산검증에서',
  nodate: '날짜를 못 읽음',
  future: '오늘 이후 날짜',
  noitem: '이 계좌에 없는 종목',
  noprice: '체결가를 못 읽음(매수)',
};

export const TRADE_STATUS_TEXT: Record<TradeStatus, string> = {
  ok: '매매 내역에 기록',
  nodate: '날짜를 못 읽음',
  future: '오늘 이후 날짜',
  noitem: '이 계좌에 없는 종목',
  notyet: '그날엔 이 계좌에 없던 종목',
  dup: '이미 기록한 매매',
  dayedit: '그날 표에서 이미 고침',
  noprice: '체결가를 못 읽음(매수)',
  short: '그날 보유보다 많이 판 기록',
  fail: '넣지 못함',
  intable: '이미 표에 있음',
  anchorfail: '잔고와 안 맞음',
  check: '확인 필요',
  oldmix: '이미 기록한 매매와 안 맞음',
};

// ── 잔고 사진을 기준으로(2026-11-26 — 사용자 사진: 주문내역 + MY자산 잔고) ──
// 주문내역은 '최근 1개월'이라 그중 일부는 이미 계좌 표에 들어 있을 수 있다. 잔고 사진의 보유수량(= 지금의 정답)에 맞도록
// 종목마다 **가장 최근 매매부터 거슬러** 몇 건이 아직 빠졌는지 찾는다: 표 수량 + (뒤쪽 k건의 순매매) = 잔고 수량 이 되는 가장 짧은 뒤쪽 묶음만 넣고,
// 그 앞의 매매는 '이미 표에 있음'. 어떤 묶음으로도 맞지 않으면 그 종목은 넣지 않는다(잔고 사진과 맞지 않음 — 확인 필요).
// 실제 사례: TIGER 표 10,885 · 잔고 10,835 → 11/24 매도 50만 넣음(11/17·11/23 매수는 이미 표에 있음) · KODEX 10,527 → 10,127 → 11/24 매도 400만.
export interface HoldAnchor { code: string; name: string; qty: number; invest?: number }
export function anchorToHoldings(p0: any, groups: TradeGroup[], holds: HoldAnchor[]): {
  apply: TradeGroup[]; skipped: { g: TradeGroup; status: 'intable' | 'anchorfail'; itemName: string }[];
  anchors: { name: string; liveQty: number; holdQty: number; holdInvest: number; applied: number; ok: boolean }[];
} {
  const live = (p0 && p0.portfolio) || [];
  const used = new Set<number>();
  const skipped: { g: TradeGroup; status: 'intable' | 'anchorfail'; itemName: string }[] = [];
  const anchors: { name: string; liveQty: number; holdQty: number; holdInvest: number; applied: number; ok: boolean }[] = [];
  const keep: TradeGroup[] = [];
  const idxOf = groups.map(g => matchTradeIndex(g, live));
  for (const h of holds || []) {
    const li = matchTradeIndex({ code: h.code, name: h.name }, live);
    if (li < 0 || used.has(li)) continue;
    used.add(li);
    const mine = groups.map((g, i) => ({ g, i })).filter(x => idxOf[x.i] === li)
      .sort((a, b) => String(a.g.date).localeCompare(String(b.g.date)) || (a.g.side === b.g.side ? 0 : a.g.side === 'sell' ? -1 : 1));
    const liveQty = num(live[li].quantity);
    const need = r15(num(h.qty) - liveQty);
    let k = -1;
    for (let j = mine.length; j >= 0; j--) {
      const net = r15(mine.slice(j).reduce((s, x) => s + signed(x.g), 0));
      if (net === need) { k = j; break; }
    }
    const name = live[li].name || h.name;
    if (k < 0) {
      for (const x of mine) skipped.push({ g: x.g, status: 'anchorfail', itemName: name });
      anchors.push({ name, liveQty, holdQty: num(h.qty), holdInvest: num(h.invest), applied: 0, ok: false });
    } else {
      for (const x of mine.slice(0, k)) skipped.push({ g: x.g, status: 'intable', itemName: name });
      for (const x of mine.slice(k)) keep.push(x.g);
      anchors.push({ name, liveQty, holdQty: num(h.qty), holdInvest: num(h.invest), applied: mine.length - k, ok: true });
    }
    for (const x of mine) idxOf[x.i] = -2;   // 처리함
  }
  groups.forEach((g, i) => { if (idxOf[i] !== -2) keep.push(g); });
  return { apply: keep, skipped, anchors };
}
// 넣지 않은 건을 결과 표의 한 줄로
export function skippedResult(g: TradeGroup, status: TradeStatus, itemName: string): TradeResult {
  return { ...g, status, k: '', itemName: itemName || g.name, before: 0, after: 0, costBefore: 0, costAfter: 0, mode: '', reason: '' };
}
