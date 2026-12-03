// 사진 맞추기 창(휴대폰 카메라 · 계좌 표 카메라 · 공유로 받은 캡처) — 어떤 사진이든 한 번에(사용자 요청 2026-12-03
// 「계좌에 해당하는 어떤 사진을 넣어도 각 카드에 맞게 — 사진을 구분하지 않고 넣어도 분석해서 해당 카드에」).
// 사진마다 글자 인식 결과(screenOcr)로 화면 종류를 가린다. 잔고·예수금은 창이 종전대로(HoldingsPhotoSync) · 그 밖은 여기서:
//   분배금 입금(거래내역 「분배금입」 줄 → 분배금 현황 세후·세금 — 분배금 현황 머리 카메라와 같은 planDivPhoto)
//   주문·체결내역(→ 지난 날짜 매매 — 주문내역 사진 창과 같은 넣기 ocrTradePlan · 같은 묶음의 잔고 사진 = 기준 수량)
//   과세(과표) 화면(→ 과표 계산기 그 종목 — 화면 제목으로 종목 · 계산기 머리 카메라와 같은 ocrTaxRead → planTaxCalcPaste · 배당 과표는 빈 달만)
//   주문·체결내역은 과표 계산기에도(그 종목 매매 — 과세 화면이 없어도)
// ⚠️ import = tradeOcr·tradePhoto·holdingsPhoto·taxCalcPaste·utils(.ts)만 — verify:photo-route 직접 import.
import { classifyOcr, parseOcrCash, parseOcrDividends, parseOcrTrades, parseOcrTaxBase, mergeOcrPhotos, checkOcrTrades, guessOcrCodes, splitOcrTrades, ocrHoldBad, planDivPhoto, pickDivPlan, ocrTaxRead, ocrRows, matchCand } from './tradeOcr.ts';
import { parseTradeText, groupTrades, anchorToHoldings, runTradePhoto, skippedResult } from './tradePhoto.ts';
import { syncCandidates, KR_CODE_RE } from './holdingsPhoto.ts';
import { parseTaxCalcPaste, planTaxCalcPaste, applyTaxCalcPaste, photoOutcome, pasteCounts, taxExFills } from './taxCalcPaste.ts';
import { resolveHoldings } from './utils.ts';

// ── 사진 한 장의 갈 곳 ──
// 'holdings' = 잔고 표(+ 같은 화면에 보이는 예수금 cash — 잔고 사진의 예수금은 따로 찍은 예수금 사진보다 뒤) ·
// 'other' = 분배금 입금·주문·체결내역·과표 화면(otherPhotoOf) · 'cash' = 예수금 화면 · 'unknown'.
// ⚠️ 「계좌 예수금 상세」 창(popup)은 예수금만 — 창 뒤에 흐리게 깔린 잔고 표를 보유 종목으로 읽지 않는다(2026-12-02).
// ⚠️ 주문 화면의 「매수가능금액」은 예수금이다 — 매매 줄로 읽지 않는다(otherPhotoOf는 머리줄을 찾은 주문·체결 표만 매매).
export function photoRouteOf(lines: any[], cands: { code: string; name: string }[], today: string): { kind: 'holdings' | 'other' | 'cash' | 'unknown'; cash: any; other: PhotoOther | null } {
  const c = parseOcrCash(lines);
  if (classifyOcr(lines) === 'holdings' && !(c && c.popup)) return { kind: 'holdings', cash: c, other: null };
  const o = c && c.popup ? null : otherPhotoOf(lines, cands, today);
  if (o) return { kind: 'other', cash: null, other: o };
  if (c) return { kind: 'cash', cash: c, other: null };
  return { kind: 'unknown', cash: null, other: null };
}

// ── 화면 종류(잔고·예수금이 아닌 것) ──
// divs = 분배금 입금 줄 · divNoName = 분배금 줄은 있는데 종목명 칸이 안 보이는 화면(옆으로 넘긴 둘째 화면) ·
// trades = 주문·체결내역 줄(머리줄을 찾은 표만 — 주문 화면의 「매수가능금액」 같은 숫자는 매매가 아니다) · tax = 과세(과표) 화면 ·
// lines = 그 사진의 글자 인식 결과(과표 계산기가 종목마다 다시 읽는다 — 메모리에만, 사진은 아님).
export interface PhotoOther { divs: any[]; divNoName: boolean; trades: any[] | null; tax: boolean; lines: any[] }
export function otherPhotoOf(lines: any[], cands: { code: string; name: string }[], today: string): PhotoOther | null {
  const ls = Array.isArray(lines) ? lines : [];
  const d = parseOcrDividends(ls);
  const t = classifyOcr(ls) === 'orders' ? parseOcrTrades(ls, cands || [], today) : null;
  const trades = t && t.header && t.trades.length > 0 ? t.trades : null;
  const divNoName = d.rows.length === 0 && d.header && !d.nameCol && ls.some(l => /분배금|배당금/.test(String((l && l.text) || '').replace(/\s/g, '')));
  const tb = !trades && d.rows.length === 0 ? parseOcrTaxBase(ls, null, today) : null;
  const tax = !!tb && tb.header && tb.bases.length + tb.exs.length > 0;
  if (d.rows.length === 0 && !divNoName && !trades && !tax) return null;
  return { divs: d.rows, divNoName, trades, tax, lines: ls };
}

// ── 주문·체결내역 → 지난 날짜 매매(주문내역 사진 창 TradePhotoSync와 이 창이 같이 쓴다) ──
// 프로그램 검수(이름 없는 체결 = 그날 종가로 종목 · 그날 종가와 먼 체결가 = 확인 필요) → 확인 필요 없는 줄만 → 잔고 사진이 있으면 그 수량에 맞는 매매만.
// 반환 = 넣을 묶음(apply)·넣기 옵션(opts)·결과 표(out — 넣지 않은 줄·확인 필요 줄 포함, 날짜순)·확인 필요 줄·잔고 기준.
export function closeOfMap(shm: any): (code: string, date: string) => number {
  return (code, date) => { const m = shm && shm[code]; const v = m ? m[date] : 0; return Number(v && typeof v === 'object' ? v.close : v) || 0; };
}
export function ocrTradePlan(acct: any, perTrades: any[][], holds: any[], closeOf: (code: string, date: string) => number, o: { today: string; cashOn?: boolean }) {
  const cands = syncCandidates((acct && acct.portfolio) || []);
  const { okText, checks } = splitOcrTrades(checkOcrTrades(guessOcrCodes(mergeOcrPhotos(perTrades), cands, closeOf), closeOf));
  const groups = groupTrades(parseTradeText(okText, o.today).rows);
  const goodHolds = (holds || []).filter(h => !ocrHoldBad(h));
  const anc = goodHolds.length ? anchorToHoldings(acct, groups, goodHolds) : { apply: groups, skipped: [], anchors: [] };
  const opts = { accountType: (acct && acct.accountType) || 'portfolio', cashOn: !!o.cashOn, today: o.today };
  const out = runTradePhoto(acct, anc.apply, opts);
  const extra = [
    ...anc.skipped.map(x => skippedResult(x.g, x.status, x.itemName)),
    ...checks.map(t => skippedResult({ date: t.date, rawDate: t.rawDate, code: t.code, name: t.name, side: t.side, qty: t.qty, price: t.price, fills: 1 }, 'check', t.name)),
  ];
  const results = [...out.results, ...extra].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  return { apply: anc.apply, opts, out: { ...out, results }, checks, anchors: anc.anchors };
}

// ── 분배금 입금 → 분배금 현황(이 계좌 국내 종목) ──
// 후보 = 이 계좌의 국내 주식 행(6자리 코드) — 분배금은 계좌에 있는 종목에서만 나온다.
export function divCandsOf(acct: any): { pid: string; code: string; name: string }[] {
  const pid = String((acct && acct.id) || '');
  const seen = new Set<string>();
  const out: { pid: string; code: string; name: string }[] = [];
  for (const it of (acct && acct.portfolio) || []) {
    if (!it || it.type !== 'stock' || it.isManualCash) continue;
    const code = String(it.code ?? '').trim().toUpperCase();
    if (!KR_CODE_RE.test(code) || seen.has(code)) continue;
    seen.add(code);
    out.push({ pid, code, name: String(it.name || code) });
  }
  return out;
}
// 넣기 계획 옵션 — exYmOf(pf, code, date, year) = 분배금 현황이 그 지급일 칸에 쓰는 저장 키(배당락월 · DividendSummaryTable divPayExYm).
// getAcct = 지금 계좌(넣기 전 값 before를 그 순간 값으로). year = 올해 — 지난 해 지급 줄은 'year'(누를 때만 넣는다 · divPlaceYear).
export function divPhotoOpts(getAcct: () => any, exYmOf: (pf: any, code: string, date: string, year: number) => string | null, year: number) {
  return {
    year,
    exYmOf: (_pid: string, code: string, date: string) => exYmOf(getAcct(), code, date, Number(String(date).slice(0, 4))),
    cur: (_pid: string, code: string, exYm: string) => {
      const a = getAcct() || {};
      const am = (a.actualDividend || {})[code] || {}, tx = (a.dividendTaxAmounts || {})[code] || {};
      return { amt: exYm in am ? am[exYm] : null, tax: exYm in tx ? tx[exYm] : null };
    },
  };
}
export function planDivRows(rows: any[], acct: any, opts: any) {
  return planDivPhoto(rows, divCandsOf(acct), opts);
}
// 지난 해 지급 줄(status 'year') — 사용자가 누를 때만 그 해 칸에(분배금 현황의 지난 해 잠금과 같은 뜻: 지난 해는 고를 때만 바꾼다).
export function divPlaceYear(plan: any[], i: number, opts: any): any[] {
  const r = plan && plan[i];
  if (!r || r.status !== 'year' || !r.pid || !r.code) return plan;
  const tmp = plan.map((x, k) => (k === i ? { ...x, status: 'nomatch' } : x));
  const next = pickDivPlan(tmp, i, { pid: r.pid, code: r.code, name: r.holdName || r.name }, { ...opts, year: Number(String(r.date).slice(0, 4)) });
  if (next === tmp) return plan;
  return next.map((x, k) => (k === i ? { ...x, how: r.how } : x));
}
// 아직 넣지 않은 'set' 줄 — 넣을 차례
export const divTodo = (plan: any[]) => (plan || []).map((r, i) => ({ r, i })).filter(x => x.r.status === 'set' && !x.r.done);
export const divDone = (plan: any[]) => (plan || []).filter(r => r && r.done);

// ── 과세(과표) 화면 → 과표 계산기(사용자 요청 2026-12-03 「과표 화면, 과표 계산기에 넣어 주세요」) ──
// 종목 = 화면 제목(이 계좌 국내 종목 가운데) — 하나만 맞으면 그 종목. 한 이름이 다른 이름을 품으면(「KODEX 반도체」 ⊂ 「KODEX 반도체타겟위클리커버드콜」)
// 제목 줄에서 가장 긴 이름. 못 찾으면 null(넣지 않음 — 다른 계좌의 화면일 수 있다).
export function taxStockOf(lines: any[], cands: { code: string; name: string }[], today: string): { code: string; name: string } | null {
  const hit = (cands || []).filter(c => parseOcrTaxBase(lines, c, today).titleOk);
  if (hit.length <= 1) return hit[0] || null;
  for (const row of ocrRows(lines || [])) {
    const m = matchCand(row.map(l => l.text).join(' '), hit);
    if (m) return m;
  }
  return null;
}
// 계산기 새 행의 전일 수량 = 그 날짜 전날의 보유(자산검증 기록 — KrEtfTaxMatrix lookupPrevQty와 같은 뜻).
// acct = 같은 묶음의 매매를 넣은 뒤의 계좌(그 매매가 전일 수량에 들어가야 한다).
export function taxPrevQty(acct: any, date: string, code: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return 0;
  const prev = new Date(Date.parse(`${date}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
  const { items } = resolveHoldings(acct, prev);
  const it = (items || []).find((i: any) => i.code === code);
  const q = it ? parseFloat(String(it.quantity ?? '').replace(/,/g, '')) : 0;
  return Number.isFinite(q) ? q : 0;
}
// 한 종목 — 그 종목의 과세 화면 + 같은 묶음의 주문·체결내역(그 종목 체결만 — ocrTaxRead) → 계산기 머리 카메라와 같은 계획.
// 규칙도 같다: 이미 매매가 있는 날은 새 행을 넣지 않고 · 같은 날·같은 수량 행은 빈 단가·과표만 · 과표 줄은 그날 행의 빈 과표만 · 배당 과표는 빈 달만.
export function taxPlanFor(acct: any, stock: { code: string; name: string }, perLines: any[][], today: string) {
  const ocr = ocrTaxRead(perLines, stock, today);
  const before = ((((acct && acct.taxBaseHistory) || {})[stock.code] || {}).events) || [];
  const parsed = parseTaxCalcPaste(ocr.okText, today);
  const plan = planTaxCalcPaste(parsed, before);
  const kind = photoOutcome(parsed, plan);
  const exFill = taxExFills(acct, stock.code, ocr.exs);
  return { code: stock.code, name: stock.name, before, plan, kind, counts: pasteCounts(plan), exFill,
    checks: ocr.checks.length, noRow: plan.filter(r => r.note === '그날 매매 행 없음').length, kept: plan.filter(r => r.note === '그날 매매가 이미 있어 넣지 않음').length,
    same: plan.filter(r => r.status === 'same' && !r.note).length };
}
// 묶음 전체 — 과세 화면을 종목마다 모아 계획 · 종목을 못 찾은 화면 수(unknown).
// 주문·체결내역만 있는 종목도 그 종목 계산기 매매로(사용자 요청 2026-12-03 「과표 계산기에 매수 수량과 평균 단가를 기입하기 위한 사진도」) —
// 종목 = 체결 줄의 이름(행 칸 또는 화면 제목)이 이 계좌 국내 종목과 맞은 것 · 그 종목 체결이 든 사진만 읽는다(과표기준가는 빈 칸 — 과세 화면을 함께 넣으면 채움).
export function planTaxPhotos(acct: any, taxLines: any[][], orderLines: any[][], today: string) {
  const cands = divCandsOf(acct).map(c => ({ code: c.code, name: c.name }));
  const by = new Map<string, { stock: { code: string; name: string }; lines: any[][] }>();
  let unknown = 0;
  for (const ls of taxLines || []) {
    const s = taxStockOf(ls, cands, today);
    if (!s) { unknown++; continue; }
    const g = by.get(s.code) || { stock: s, lines: [] };
    g.lines.push(ls);
    by.set(s.code, g);
  }
  const ord = new Map<string, { stock: { code: string; name: string }; lines: any[][] }>();
  for (const ls of orderLines || []) {
    for (const t of parseOcrTrades(ls, cands, today).trades) {
      const s = cands.find(c => c.code === t.code);
      if (!s || by.has(s.code)) continue;
      const g = ord.get(s.code) || { stock: s, lines: [] };
      if (!g.lines.includes(ls)) g.lines.push(ls);
      ord.set(s.code, g);
    }
  }
  return {
    stocks: [
      ...[...by.values()].map(g => taxPlanFor(acct, g.stock, [...g.lines, ...(orderLines || [])], today)),
      ...[...ord.values()].map(g => taxPlanFor(acct, g.stock, g.lines, today)),
    ],
    unknown,
  };
}
// 넣을 계산기 이벤트(넣을 것이 없으면 null) · 새 행 id는 newId — 계산기 머리 카메라의 commitPastePlan과 같은 applyTaxCalcPaste.
export function taxNextEvents(t: any, acctAfter: any, newId: () => string): any[] | null {
  if (!t || t.kind !== 'apply') return null;
  return applyTaxCalcPaste(t.before, t.plan, { newId, prevQtyOf: (d: string) => taxPrevQty(acctAfter, d, t.code) });
}
