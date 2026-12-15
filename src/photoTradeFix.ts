// 주문내역 사진으로 늘어난 지난 보유 기록 바로잡기 (사용자 신고 2026-12-15 — 해외계좌 GPIQ 2,811주가 지난 기록에서 5,707주)
//
// 발단: 2026-12-15 전의 주문내역 사진 넣기는 매매마다 그날 보유 기록과 그 뒤 기록·계좌 표의 수량·원가를 바꿨다
//   (backdatedTrade). 잔고로 이미 맞춰 둔 수량 위에 사진 매매가 또 더해져 지난 기록이 두 배가 됐고, 사용자가 계좌 표를
//   잔고대로 되돌린(2,811주) 뒤에도 그 전 기록(11/9~12/14)은 부풀린 채 남았다.
//   지금은 사진 매매가 매매 기록(tradeLog)에만 남는다(src/tradePhoto.ts) — 이 파일은 예전 방식이 남긴 기록만 바로잡는다.
// 규칙:
//   · 대상 = 보유 기록의 trades 가운데 src 'photo'(사진으로 넣은 매매)뿐 — 자산검증에서 손으로 넣은 매매(hand)는 건드리지 않는다.
//   · 종목마다 사진 매매의 누적 수량 N(날짜) = 매수 합 − 매도 합 · 누적 원가 C(날짜) = 매수 수량×단가 − 매도 수량×그날 평균단가.
//   · 「되돌린 기록」(reset) = 첫 사진 매매 뒤, 수량이 바로 앞 기록보다 N 만큼 떨어진 기록(차이 ±5%·1주) 또는 계좌 표 —
//     그 앞까지의 기록에서만 N·C 를 뺀다. 되돌린 곳이 없으면 그 종목은 손대지 않는다(사진 매매가 실제로 맞을 수 있다).
//   · 뺀 뒤 수량이 0 아래가 되는 기록이 있으면 그 종목은 손대지 않는다. 계좌 표(오늘)·예수금은 바꾸지 않는다.
//   · 사진 매매 자체는 매매 기록(tradeLog)으로 옮긴다(고른 것만 — 화면이 고르게 한다) · 보유 기록의 trades 에서는 뺀다.
//   · 사용자가 미리 보기를 보고 누를 때만 적용 · 되돌리기 = 손대기 전의 holdingSnapshots·tradeLog.
// ⚠️ import = backdatedTrade.ts 뿐(import 0 모듈) — scripts/verify-photo-trade-fix.mjs 가 직접 import 한다.

import { tradeKeyOf, tradeCostKind, tradeCostOf, writeCost } from './backdatedTrade.ts';

const num = (v: any): number => {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v).replace(/[^0-9.-]+/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const r15 = (n: number): number => (Number.isFinite(n) ? Number(n.toPrecision(15)) : 0);
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export interface PhotoFixTrade { id: string; d: string; k: string; code: string; name: string; side: 'buy' | 'sell'; qty: number; price: number; parts?: [number, number][] }
export interface PhotoFixRow { date: string; kind: string; k: string; name: string; before: number; after: number; costBefore: number; costAfter: number }
export interface PhotoFixStock { k: string; name: string; from: string; reset: string; net: number; rows: number }
export interface PhotoFixPlan { stocks: PhotoFixStock[]; rows: PhotoFixRow[]; trades: PhotoFixTrade[]; skipped: { k: string; name: string; why: string }[] }

const sortedSnaps = (p: any): any[] => (Array.isArray(p && p.holdingSnapshots) ? p.holdingSnapshots : [])
  .map((s: any, i: number) => ({ s, i }))
  .filter(({ s }: any) => s && ISO.test(String(s.date || '')) && Array.isArray(s.items))
  .sort((a: any, b: any) => String(a.s.date).localeCompare(String(b.s.date)));

const itemOf = (items: any[], k: string): any => (Array.isArray(items) ? items.find((it: any) => it && tradeKeyOf(it) === k) : null) || null;
const qtyIn = (items: any[], k: string): number => { const it = itemOf(items, k); return it ? num(it.quantity) : 0; };

// 미리 보기 — 고칠 것이 없으면 null.
export function planPhotoTradeFix(p: any): PhotoFixPlan | null {
  if (!p || typeof p !== 'object') return null;
  const accountType = p.accountType || 'portfolio';
  const snaps = sortedSnaps(p);
  const byKey = new Map<string, PhotoFixTrade[]>();
  for (const { s } of snaps) {
    (Array.isArray(s.trades) ? s.trades : []).forEach((t: any, j: number) => {
      if (!t || t.src !== 'photo' || (t.side !== 'buy' && t.side !== 'sell')) return;
      const k = String(t.k || '');
      const qty = Math.abs(num(t.qty));
      if (!k || !(qty > 0)) return;
      const it = itemOf(s.items, k);
      const m = /^[^|]*\|c:(.+)$/.exec(k);
      const tr: PhotoFixTrade = {
        id: `${s.date}#${j}`, d: String(s.date), k, code: m ? m[1] : '', name: (it && it.name) || (m ? m[1] : k.replace(/^[^|]*\|n:/, '')),
        side: t.side, qty: r15(qty), price: num(t.price) > 0 ? r15(num(t.price)) : 0,
        ...(Array.isArray(t.parts) && t.parts.length ? { parts: t.parts.map((x: any) => [num(x[0]), num(x[1])] as [number, number]) } : {}),
      };
      (byKey.get(k) || byKey.set(k, []).get(k)!).push(tr);
    });
  }
  if (!byKey.size) return null;
  const stocks: PhotoFixStock[] = [], rows: PhotoFixRow[] = [], trades: PhotoFixTrade[] = [], skipped: PhotoFixPlan['skipped'] = [];
  for (const [k, list] of byKey) {
    list.sort((a, b) => a.d.localeCompare(b.d));
    const name = list[0].name;
    const from = list[0].d;
    // 날짜마다 누적 N·C
    const cum = (d: string) => {
      let n = 0, c = 0;
      for (const t of list) {
        if (t.d > d) break;
        if (t.side === 'buy') { n += t.qty; c += t.qty * t.price; }
        else {
          const day = snaps.find(({ s }: any) => s.date === t.d);
          const it = day ? itemOf(day.s.items, k) : null;
          const kind = tradeCostKind(accountType, it);
          const q = it ? num(it.quantity) : 0;
          const avg = it && q > 0 ? tradeCostOf(it, kind) / q : t.price;
          n -= t.qty; c -= t.qty * avg;
        }
      }
      return { n: r15(n), c };
    };
    const chain = snaps.filter(({ s }: any) => s.date >= from).map(({ s, i }: any) => ({ s, i }));
    // 되돌린 기록 찾기 — 앞 기록보다 N(앞 기록 날짜) 만큼 떨어진 첫 기록, 없으면 계좌 표
    let resetIdx = -1, reset = '';
    const near = (drop: number, n: number) => n > 0 && Math.abs(drop - n) <= Math.max(1, Math.abs(n) * 0.05);
    for (let j = 1; j < chain.length; j++) {
      const n = cum(chain[j - 1].s.date).n;
      const drop = qtyIn(chain[j - 1].s.items, k) - qtyIn(chain[j].s.items, k);
      if (near(drop, n) && !list.some(t => t.d === chain[j].s.date)) { resetIdx = j; reset = chain[j].s.date; break; }
    }
    if (resetIdx < 0 && chain.length) {
      const last = chain[chain.length - 1];
      const n = cum(last.s.date).n;
      const drop = qtyIn(last.s.items, k) - qtyIn(p.portfolio, k);
      if (near(drop, n)) { resetIdx = chain.length; reset = 'live'; }
    }
    if (resetIdx < 0) { skipped.push({ k, name, why: 'noreset' }); continue; }
    const mine: PhotoFixRow[] = [];
    let bad = false;
    for (let j = 0; j < resetIdx; j++) {
      const { s } = chain[j];
      const it = itemOf(s.items, k);
      if (!it) continue;
      const { n, c } = cum(s.date);
      if (!n && !c) continue;
      const kind = tradeCostKind(accountType, it);
      const before = num(it.quantity);
      const after = r15(before - n);
      if (after < -1e-9) { bad = true; break; }
      const costBefore = tradeCostOf(it, kind);
      let costAfter = costBefore - c;
      if (!(costAfter > 0) && after > 0) costAfter = before > 0 ? costBefore * after / before : 0;
      if (after <= 0) costAfter = 0;
      mine.push({ date: s.date, kind: String(s.kind || ''), k, name: it.name || name, before, after: Math.max(0, after), costBefore, costAfter: r15(costAfter) });
    }
    if (bad || !mine.length) { skipped.push({ k, name, why: bad ? 'negative' : 'none' }); continue; }
    stocks.push({ k, name, from, reset, net: cum(chain[resetIdx - 1].s.date).n, rows: mine.length });
    rows.push(...mine);
    trades.push(...list.filter(t => t.d < (reset === 'live' ? '9999-99-99' : reset)));
  }
  if (!stocks.length) return null;
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  return { stocks, rows, trades, skipped };
}

// 적용 — keep = 매매 기록(tradeLog)으로 옮길 사진 매매 id(고른 것). 새 계좌 객체(원본은 그대로).
export function applyPhotoTradeFix(p: any, plan: PhotoFixPlan, keep: string[] | Set<string>, genId: () => string, at?: string): any {
  if (!p || !plan || !plan.stocks.length) return p;
  const keepSet = keep instanceof Set ? keep : new Set(Array.isArray(keep) ? keep : []);
  const accountType = p.accountType || 'portfolio';
  const fixKeys = new Set(plan.stocks.map(s => s.k));
  const byDate = new Map<string, PhotoFixRow[]>();
  for (const r of plan.rows) (byDate.get(r.date) || byDate.set(r.date, []).get(r.date)!).push(r);
  const moved = new Set(plan.trades.map(t => t.id));
  const snaps = (Array.isArray(p.holdingSnapshots) ? p.holdingSnapshots : []).map((s: any) => {
    if (!s || !ISO.test(String(s.date || ''))) return s;
    let next = s;
    const rs = byDate.get(String(s.date));
    if (rs && Array.isArray(s.items)) {
      next = { ...next, items: s.items.map((it: any) => {
        if (!it) return it;
        const r = rs.find(x => x.k === tradeKeyOf(it));
        if (!r || num(it.quantity) !== r.before) return it;
        return writeCost(it, tradeCostKind(accountType, it), r.costAfter, r.after, false);
      }) };
    }
    if (Array.isArray(s.trades) && s.trades.length) {
      const left = s.trades.filter((t: any, j: number) => !(t && t.src === 'photo' && fixKeys.has(String(t.k || '')) && moved.has(`${s.date}#${j}`)));
      if (left.length !== s.trades.length) {
        next = { ...next };
        if (left.length) next.trades = left; else delete next.trades;
      }
    }
    return next;
  });
  const stamp = at || new Date().toISOString();
  const add = plan.trades.filter(t => keepSet.has(t.id)).map(t => ({
    id: genId(), d: t.d, k: t.k, code: t.code, name: t.name, side: t.side, qty: t.qty, price: t.price, src: 'photo',
    ...(t.parts ? { parts: t.parts } : {}), at: stamp,
  }));
  const next: any = { ...p, holdingSnapshots: snaps };
  if (add.length) next.tradeLog = [...(Array.isArray(p.tradeLog) ? p.tradeLog : []), ...add].slice(-3000);
  return next;
}

export function photoTradeFixUndo(p: any): any {
  return { snaps: p && p.holdingSnapshots, hasLog: Object.prototype.hasOwnProperty.call(p || {}, 'tradeLog'), tradeLog: p && p.tradeLog };
}
export function undoPhotoTradeFix(p: any, u: any): any {
  if (!p || !u) return p;
  const next: any = { ...p, holdingSnapshots: u.snaps };
  if (u.hasLog) next.tradeLog = u.tradeLog; else delete next.tradeLog;
  return next;
}
