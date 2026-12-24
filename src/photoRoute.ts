// 사진 맞추기 창(휴대폰 카메라 · 계좌 표 카메라 · 공유로 받은 캡처) — 어떤 사진이든 한 번에(사용자 요청 2026-12-03
// 「계좌에 해당하는 어떤 사진을 넣어도 각 카드에 맞게 — 사진을 구분하지 않고 넣어도 분석해서 해당 카드에」).
// 사진마다 글자 인식 결과(screenOcr)로 화면 종류를 가린다. 잔고·예수금은 창이 종전대로(HoldingsPhotoSync) · 그 밖은 여기서:
//   분배금 입금(거래내역 「분배금입」 줄 → 분배금 현황 세후·세금 — 분배금 현황 머리 카메라와 같은 planDivPhoto)
//   주문·체결내역(→ 지난 날짜 매매 — 주문내역 사진 창과 같은 넣기 ocrTradePlan · 같은 묶음의 잔고 사진 = 기준 수량)
//   과세(과표) 화면(→ 과표 계산기 그 종목 — 화면 제목으로 종목 · 계산기 머리 카메라와 같은 ocrTaxRead → planTaxCalcPaste · 배당 과표는 빈 달만)
//   주문·체결내역은 과표 계산기에도(그 종목 매매 — 과세 화면이 없어도)
// ⚠️ import = tradeOcr·tradePhoto·holdingsPhoto·taxCalcPaste·utils(.ts)만 — verify:photo-route 직접 import.
import { classifyOcr, parseOcrCash, parseOcrDividends, parseOcrDivNotice, parseOcrUsDividends, parseOcrUsDivTable, mergeUsDivParts, parseOcrTrades, parseOcrTaxBase, mergeOcrPhotosInfo, ocrTradeDays, checkOcrTrades, guessOcrCodes, splitOcrTrades, planDivPhoto, pickDivPlan, ocrTaxRead, ocrRows, matchCand, OCR_FLAG_TEXT } from './tradeOcr.ts';
import { parseTradeText, groupTrades, runTradePhoto, skippedResult } from './tradePhoto.ts';
import { syncCandidates, KR_CODE_RE } from './holdingsPhoto.ts';
import { parseTaxCalcPaste, planTaxCalcPaste, applyTaxCalcPaste, photoOutcome, pasteCounts, pasteMore, pastePick, taxExFills } from './taxCalcPaste.ts';
import { resolveHoldings, buildHeldNameMap } from './utils.ts';

// ── 사진 한 장의 갈 곳('app' = 이 앱의 분배금 화면 — 넣을 것 없음) ──
// 'holdings' = 잔고 표(+ 같은 화면에 보이는 예수금 cash — 잔고 사진의 예수금은 따로 찍은 예수금 사진보다 뒤) ·
// 'other' = 분배금 입금·주문·체결내역·과표 화면(otherPhotoOf) · 'cash' = 예수금 화면 · 'unknown'.
// ⚠️ 「계좌 예수금 상세」 창(popup)은 예수금만 — 창 뒤에 흐리게 깔린 잔고 표를 보유 종목으로 읽지 않는다(2026-12-02).
// ⚠️ 주문 화면의 「매수가능금액」은 예수금이다 — 매매 줄로 읽지 않는다(otherPhotoOf는 머리줄을 찾은 주문·체결 표만 매매).
export function photoRouteOf(lines: any[], cands: { code: string; name: string }[], today: string): { kind: 'holdings' | 'other' | 'cash' | 'app' | 'unknown'; cash: any; other: PhotoOther | null } {
  const c = parseOcrCash(lines);
  if (classifyOcr(lines) === 'holdings' && !(c && c.popup)) return { kind: 'holdings', cash: c, other: null };
  const o = c && c.popup ? null : otherPhotoOf(lines, cands, today);
  if (o) return { kind: 'other', cash: null, other: o };
  if (c) return { kind: 'cash', cash: c, other: null };
  return { kind: isOwnDivShot(lines) ? 'app' : 'unknown', cash: null, other: null };
}
// 이 앱의 휴대폰 「분배금 › 입금」 화면을 찍은 사진인가 — 「7월 원금 1.53%」·「7월 평가 …%」·「현재 평가 …%」 줄이 셋 이상 + 「입력 2/3」.
// 증권사 화면이 아니라 넣을 것이 없다 — AI 잔고 읽기로 넘기지 않는다(사용자 신고 2026-12-25: AI가 종목 이름만 잔고로 읽어 「사진과 이 계좌가 이미 같습니다」).
export function isOwnDivShot(lines: any[]): boolean {
  const t = (Array.isArray(lines) ? lines : []).map(l => String((l && l.text) || '').replace(/\s/g, ''));
  return t.filter(x => /^(\d{1,2}월|현재)(원금|평가)[\d.,]+%$/.test(x)).length >= 3 && t.some(x => /^입력\d+\/\d+$/.test(x));
}

// 예수금 화면 사진의 금액 글(planPhotoAccounts cashKey) — 예수금 화면이 아니면 null
export function photoCashKey(lines: any[], cands: { code: string; name: string }[], today: string): string | null {
  const r = photoRouteOf(lines, cands, today);
  return r.kind === 'cash' && r.cash ? `${r.cash.krw == null ? '' : r.cash.krw}|${r.cash.usd == null ? '' : r.cash.usd}` : null;
}

// ── 화면 종류(잔고·예수금이 아닌 것) ──
// divs = 분배금 입금 줄 · divNoName = 분배금 줄은 있는데 종목명 칸이 안 보이는 화면(옆으로 넘긴 둘째 화면) ·
// trades = 주문·체결내역 줄(머리줄을 찾은 표만 — 주문 화면의 「매수가능금액」 같은 숫자는 매매가 아니다) · tax = 과세(과표) 화면 ·
// lines = 그 사진의 글자 인식 결과(과표 계산기가 종목마다 다시 읽는다 — 메모리에만, 사진은 아님).
// usDivs = 해외 배당 상세(키움 「배당내역 상세」 창 — parseOcrUsDividends) · 해외배당 표 조각(키움 「배당내역 · 해외배당」 — parseOcrUsDivTable, 옆으로 넘겨 찍은
//   여러 장은 planUsDivPhoto가 합친다) · shot = 그 사진을 찍은 날(창에 날짜가 없을 때의 칸).
export interface PhotoOther { divs: any[]; divNoName: boolean; trades: any[] | null; tax: boolean; lines: any[]; usDivs: any[] }
export function otherPhotoOf(lines: any[], cands: { code: string; name: string }[], today: string): PhotoOther | null {
  const ls = Array.isArray(lines) ? lines : [];
  const ut = parseOcrUsDivTable(ls).rows;
  if (ut.length) return { divs: [], divNoName: false, trades: null, tax: false, lines: ls, usDivs: ut };
  const us = parseOcrUsDividends(ls).rows;
  if (us.length) return { divs: [], divNoName: false, trades: null, tax: false, lines: ls, usDivs: us };
  const d0 = parseOcrDividends(ls);
  // 거래내역 표가 아니면 「권리 입금 안내」 알림톡(카카오톡) — 날짜가 없으면 '' (사진 맞추기 창이 찍은 날로 채운다)
  const nt = d0.rows.length ? [] : parseOcrDivNotice(ls);
  const d = nt.length ? { rows: nt, header: true, nameCol: true } : d0;
  const t = classifyOcr(ls) === 'orders' ? parseOcrTrades(ls, cands || [], today) : null;
  const trades = t && t.header && t.trades.length > 0 ? t.trades : null;
  const divNoName = d.rows.length === 0 && d.header && !d.nameCol && ls.some(l => /분배금|배당금/.test(String((l && l.text) || '').replace(/\s/g, '')));
  const tb = !trades && d.rows.length === 0 ? parseOcrTaxBase(ls, null, today) : null;
  const tax = !!tb && tb.header && tb.bases.length + tb.exs.length > 0;
  if (d.rows.length === 0 && !divNoName && !trades && !tax) return null;
  return { divs: d.rows, divNoName, trades, tax, lines: ls, usDivs: [] };
}

// ── 주문·체결내역 → 매매 내역 기록(주문내역 사진 창 TradePhotoSync와 이 창이 같이 쓴다) ──
// 프로그램 검수(이름 없는 체결 = 그날 종가로 종목 · 그날 종가와 먼 체결가 = 확인 필요) → 확인 필요 없는 줄만 → 매매 기록(tradeLog)에 모두.
// ⚠️ 잔고 사진으로 매매를 고르지 않는다(사용자 확정 2026-12-15 — 매매는 매매 내역에만 · 계좌 수량은 잔고 사진이 따로 맞춘다).
//    전에는 잔고 수량에 맞는 매매만 계좌 표에 더했다(anchorToHoldings) — 이제 계좌 표를 바꾸지 않으니 고를 까닭이 없다(anchors는 늘 빈 목록).
// 반환 = 적을 묶음(apply)·옵션(opts)·결과 표(out — 적지 않은 줄·확인 필요 줄 포함, 날짜순)·확인 필요 줄.
export function closeOfMap(shm: any): (code: string, date: string) => number {
  return (code, date) => { const m = shm && shm[code]; const v = m ? m[date] : 0; return Number(v && typeof v === 'object' ? v.close : v) || 0; };
}
// merge = 겹쳐 찍은 사진의 겹친 줄 — 'once'(한 번 · 기본) | 'all'(따로 — 확인 창에서 「따로 세기」) · 반환 merge = 겹친 자리(결과에 표시).
export function ocrTradePlan(acct: any, perTrades: any[][], holds: any[], closeOf: (code: string, date: string) => number, o: { today: string; cashOn?: boolean; merge?: 'once' | 'all' }) {
  const cands = syncCandidates((acct && acct.portfolio) || []);
  const merge = mergeOcrPhotosInfo(perTrades, o.merge || 'once');
  const { okText, checks } = splitOcrTrades(checkOcrTrades(guessOcrCodes(merge.trades, cands, closeOf), closeOf));
  const groups = groupTrades(parseTradeText(okText, o.today).rows);
  const opts = { accountType: (acct && acct.accountType) || 'portfolio', cashOn: false, today: o.today };
  const out = runTradePhoto(acct, groups, opts);
  // 확인 필요 줄 — why = 까닭(OCR_FLAG_TEXT · 결과 줄 아래에 보인다 — 잘린 칸이면 옆으로 밀어 한 장 더 찍으라는 것까지)
  const extra = checks.map(t => ({ ...skippedResult({ date: t.date, rawDate: t.rawDate, code: t.code, name: t.name, side: t.side, qty: t.qty, price: t.price, fills: 1 }, 'check', t.name), why: [...new Set((t.flags || []).map((f: string) => OCR_FLAG_TEXT[f]).filter(Boolean))].join(' · ') }));
  const results = [...out.results, ...extra].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  return { apply: groups, opts, out: { ...out, results }, checks, anchors: [], merge: { mode: o.merge || 'once', seams: merge.seams.flatMap(x => x.rows), doubts: merge.doubts, joined: merge.joined || 0, orphans: merge.orphans || 0 } };
}

// 겹쳐 찍은 주문내역 사진 — 넣기 전에 날짜별 매매가 맞는지 묻는다(사용자 요청 2026-12-14 「그 날짜에는 몇 개를 매도·매수했다, 맞느냐」).
// 사진 두 장 이상에서 한 번만 센 줄(겹친 자리 seams · 다른 사진의 똑같은 줄 doubts)이 있을 때만 — 없으면 null(바로 넣기).
// days = 한 번만 센 날짜별 매매 · alt = 따로 셀 때 · 줄 이름은 이 계좌 종목으로(이름 없는 체결 = 그날 종가로 찾은 종목).
export function tradeMergeAsk(acct: any, perTrades: any[][], closeOf: (code: string, date: string) => number) {
  const once = mergeOcrPhotosInfo(perTrades, 'once');
  if (once.photos < 2 || (once.seams.length === 0 && once.doubts.length === 0)) return null;
  const cands = syncCandidates((acct && acct.portfolio) || []);
  const fix = (ts: any[]) => guessOcrCodes(ts, cands, closeOf);
  return {
    photos: once.photos,
    days: ocrTradeDays(fix(once.trades)),
    alt: ocrTradeDays(fix(mergeOcrPhotosInfo(perTrades, 'all').trades)),
    seams: fix(once.seams.flatMap(x => x.rows)),
    doubts: fix(once.doubts),
  };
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
// 분배금 입금 사진의 후보 = 지금 종목 + 전에 가지고 있던 종목(보유 기록·분배금 기록에 남은 코드) — 팔고 지운 종목의 입금도 제 종목으로
// (사용자 신고 2026-12-25: 지운 「미국성장커버드콜」 93원이 「미국배당커버드콜」로 갔다). 과표 계산기 종목(planTaxPhotos)은 지금 종목만.
export function divPhotoCandsOf(acct: any): { pid: string; code: string; name: string }[] {
  const out = divCandsOf(acct);
  const pid = String((acct && acct.id) || '');
  const seen = new Set(out.map(c => c.code));
  const names = buildHeldNameMap(acct);
  const past = [
    ...((acct && acct.holdingSnapshots) || []).flatMap((s: any) => ((s && s.items) || []).filter((it: any) => it && it.type === 'stock' && !it.isManualCash).map((it: any) => it.code)),
    ...Object.keys((acct && acct.actualDividend) || {}), ...Object.keys((acct && acct.dividendTaxAmounts) || {}),
  ];
  for (const c of past) {
    const code = String(c ?? '').trim().toUpperCase();
    const name = names[String(c ?? '')] || '';
    if (!name || !KR_CODE_RE.test(code) || seen.has(code)) continue;
    seen.add(code);
    out.push({ pid, code, name });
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
  return planDivPhoto(rows, divPhotoCandsOf(acct), opts);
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
export function taxPlanFor(acct: any, stock: { code: string; name: string }, perLines: any[][], today: string, merge: 'once' | 'all' = 'once') {
  const ocr = ocrTaxRead(perLines, stock, today, merge);
  const before = ((((acct && acct.taxBaseHistory) || {})[stock.code] || {}).events) || [];
  const parsed = parseTaxCalcPaste(ocr.okText, today);
  const plan = planTaxCalcPaste(parsed, before);
  const kind = photoOutcome(parsed, plan);
  const exFill = taxExFills(acct, stock.code, ocr.exs);
  return { code: stock.code, name: stock.name, before, plan, kind, counts: pasteCounts(plan), more: pasteMore(plan), exFill,
    checks: ocr.checks.length, noRow: plan.filter(r => r.note === '그날 매매 행 없음').length, kept: plan.filter(r => r.status === 'ask').length,
    same: plan.filter(r => r.status === 'same' && (!r.note || r.note === '이미 넣은 줄')).length };
}
// 묶음 전체 — 과세 화면을 종목마다 모아 계획 · 종목을 못 찾은 화면 수(unknown).
// 주문·체결내역만 있는 종목도 그 종목 계산기 매매로(사용자 요청 2026-12-03 「과표 계산기에 매수 수량과 평균 단가를 기입하기 위한 사진도」) —
// 종목 = 체결 줄의 이름(행 칸 또는 화면 제목)이 이 계좌 국내 종목과 맞은 것 · 그 종목 체결이 든 사진만 읽는다(과표기준가는 빈 칸 — 과세 화면을 함께 넣으면 채움).
export function planTaxPhotos(acct: any, taxLines: any[][], orderLines: any[][], today: string, merge: 'once' | 'all' = 'once') {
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
      ...[...by.values()].map(g => taxPlanFor(acct, g.stock, [...g.lines, ...(orderLines || [])], today, merge)),
      ...[...ord.values()].map(g => taxPlanFor(acct, g.stock, g.lines, today, merge)),
    ],
    unknown,
  };
}
// 넣을 계산기 이벤트(넣을 것이 없으면 null) · 새 행 id는 newId — 계산기 머리 카메라의 commitPastePlan과 같은 applyTaxCalcPaste.
export function taxNextEvents(t: any, acctAfter: any, newId: () => string): any[] | null {
  if (!t || t.kind !== 'apply') return null;
  return applyTaxCalcPaste(t.before, t.plan, { newId, prevQtyOf: (d: string) => taxPrevQty(acctAfter, d, t.code) });
}
// 수량이 다른 날(ask) — 사용자가 고른 것 하나만 지금 계산기 행 위에 넣는다(2026-12-14 · 「빠진 N주 더하기」·「사진대로 N주로」·「그대로」).
// 지금 계좌(acct)의 그 종목 이벤트 → 넣을 이벤트(바꿀 것이 없으면 null)
export function taxAskEvents(acct: any, code: string, row: any, pick: 'gap' | 'photo' | 'keep', newId: () => string): any[] | null {
  if (!row || row.status !== 'ask' || pick === 'keep') return null;
  const plan = pastePick([{ ...row, pick: undefined }], 0, pick);
  if (!plan[0].pick) return null;
  const now = ((((acct && acct.taxBaseHistory) || {})[code] || {}).events) || [];
  return applyTaxCalcPaste(now, plan, { newId, prevQtyOf: (d: string) => taxPrevQty(acct, d, code) });
}

// ── 사진 속 계좌번호 → 계좌(사용자 확정 2026-12-08 「계좌 이름 끝 네 자리를 기준으로 — 사진에 계좌번호가 있으면 그 번호로 계좌를 찾아
//   종목·분배금을 넣고, 판별하기 어렵다면 알려서 어느 계좌에 넣을지 고르게」) ──
// 계좌번호 꼴 = 숫자 묶음을 줄표로 이은 것(「6225-1234」·「010-1234-5678-9」 — 가린 자리 * 포함). 날짜(2026-12-08 · 2026-12)는 아니다.
// nick = 같은 줄의 번호 뒤 글자(미래에셋 「010-…-6 [종합_주식]AI」의 「AI」 — [ ] 안의 계좌 종류는 뺌 · 영문 2자 이상·한글 2자 이상 낱말)
export interface PhotoAcctNo { raw: string; digits: string; segs: string[]; nick?: string[] }
const nickOf = (after: string): string[] => (String(after || '').replace(/\[[^\]]*\]?/g, ' ').match(/[A-Za-z]{2,}|[가-힣]{2,}/g) || []).slice(0, 2);
const ACCT_NO_RE = /[\d*]{2,6}(?:[-‐–][\d*]{1,8}){1,3}/g;
const ACCT_NO_SPLIT = /[\d*]{2,6}(?:[-‐–][\d*]{1,8}){1,3}/;
export function photoAcctNos(lines: any[]): PhotoAcctNo[] {
  const out: PhotoAcctNo[] = [];
  const seen = new Set<string>();
  for (const l of Array.isArray(lines) ? lines : []) {
    const t = String((l && l.text) || '');
    for (const mm of t.matchAll(ACCT_NO_RE)) {
      const m = mm[0], at = mm.index || 0;
      // 금액·비율의 한 조각(「-6,356,825-3.34%」)은 아니다 — 앞에 숫자·쉼표·점, 뒤에 숫자·점·쉼표·%가 붙으면 뺀다
      if (/[\d.,]/.test(t.charAt(at - 1)) || /[\d.,%]/.test(t.charAt(at + m.length))) continue;
      const raw = m.replace(/[‐–]/g, '-');
      const segs = raw.split('-');
      if (/^(19|20)\d{2}-\d{1,2}(-\d{1,2})?$/.test(raw)) continue;
      const digits = segs.join('').replace(/\*/g, '');
      if (digits.length < 4 || seen.has(raw)) continue;
      seen.add(raw);
      out.push({ raw, digits: segs.join(''), segs, nick: nickOf(t.slice(at + m.length).split(ACCT_NO_SPLIT)[0]) });
    }
  }
  return out;
}
// 사진이 맞출 수 있는 계좌 — 지운 계좌·금현물·간편·마통 밖
export function photoAcctsOf(portfolios: any[]): { id: string; name: string; type: string }[] {
  return (portfolios || []).filter(p => p && p.id && !p.deletedAt && !['gold', 'simple', 'matong'].includes(p.accountType))
    .map(p => ({ id: String(p.id), name: String(p.name || ''), type: String(p.accountType || 'portfolio') }));
}
// 계좌 이름 속 숫자(세 자리 이상)가 사진 계좌번호의 맨 끝(마지막 묶음까지 — 미래에셋 「…-1417-6」이면 「…14176」의 끝)과 같으면 그 계좌.
// ⚠️ 가운데 묶음·끝 한 자리를 뗀 번호로 맞추지 말 것(사용자 확정 2026-12-11 — 미래에셋 계좌가 모두 「010-8797-1417-…」이라 이름 「CMA 1417」이
//   AI 계좌(…-1417-6)의 사진을 가져갔다 · 「계좌번호 끝에 숫자나 글자를 인식해 그와 같은 것」).
const noEnds = (no: PhotoAcctNo, tail: string) => no.digits.length >= tail.length && !no.digits.slice(-tail.length).includes('*') && no.digits.endsWith(tail);
export function acctNameTails(name: string): string[] {
  return (String(name || '').match(/\d{3,}/g) || []).map(d => d.slice(-4));
}
// 번호 뒤 글자(별명)가 계좌 이름에 있는가 — 영문은 앞뒤가 영문이 아닐 때만(「AI」 ≠ 「MAIN」) · 대소문자 무시
const nickIn = (name: string, nick: string) => {
  const n = String(name || '').toLowerCase(), k = nick.toLowerCase();
  if (/^[a-z]+$/.test(k)) return new RegExp(`(^|[^a-z])${k}($|[^a-z])`).test(n);
  return n.replace(/\s/g, '').includes(k);
};
// 결과: match(그 계좌 하나) · many(여러 계좌에 맞음 — 고르게) · nomatch(번호는 있는데 이름이 맞는 계좌가 없음 — 고르게) · none(번호가 안 보임)
//   번호 끝으로 맞은 계좌와 번호 뒤 글자로 맞은 계좌가 둘 다 있으면 겹치는 계좌(겹치지 않으면 둘 다 — 고르게)
// shown = 화면에 보일 번호 끝(사진에 적힌 꼴 — 「720-…-4560-0」 → 「4560-0」 · 숫자만 이은 「5600」은 다른 계좌처럼 보였다, 사용자 사진 2026-12-14)
export interface PhotoAcct { status: 'match' | 'many' | 'nomatch' | 'none'; id: string; ids: string[]; tail: string; shown?: string }
export function acctNoShown(raw: string): string {
  const segs = String(raw || '').split(/[-‐–]/).filter(Boolean);
  const out: string[] = [];
  let n = 0;
  for (let i = segs.length - 1; i >= 0 && n < 4; i--) { out.unshift(segs[i]); n += segs[i].replace(/\*/g, '').length; }
  return out.join('-');
}
export function acctOfPhoto(lines: any[], accounts: { id: string; name: string }[]): PhotoAcct {
  const nos = photoAcctNos(lines);
  if (!nos.length) return { status: 'none', id: '', ids: [], tail: '' };
  const vis = nos[0].digits.replace(/\*/g, '');
  const tail = vis.slice(-4);
  const shown = acctNoShown(nos[0].raw) || tail;
  const accs = accounts || [];
  const byNo = accs.filter(a => acctNameTails(a.name).some(t => nos.some(no => noEnds(no, t)))).map(a => a.id);
  const nickHit = (a: { name: string }) => nos.flatMap(no => no.nick || []).find(k => nickIn(a.name, k));
  const byNick = accs.filter(a => nickHit(a)).map(a => a.id);
  const both = byNo.filter(id => byNick.includes(id));
  const uniq = [...new Set(byNo.length && byNick.length ? (both.length ? both : [...byNo, ...byNick]) : [...byNo, ...byNick])];
  if (uniq.length === 1) {
    const k = nickHit(accs.find(a => a.id === uniq[0]) as { name: string });
    return { status: 'match', id: uniq[0], ids: uniq, tail: k ? `${tail} ${k}` : tail, shown: k ? `${shown} ${k}` : shown };
  }
  return { status: uniq.length > 1 ? 'many' : 'nomatch', id: '', ids: uniq, tail, shown };
}
// 사진 묶음 → 넣을 계좌. cur = 창을 연 계좌('' = 휴대폰 첫 화면 카메라 · 공유로 받은 캡처 — 아직 계좌 없음).
//   ⚠️ 계좌에서 연 카메라(cur 있음)는 모든 사진을 그 계좌에만(사용자 확정 2026-12-11 「그 계좌에서 사진을 열어서 업로드 하는 경우에는 그 계좌에만 반영」 —
//   사진 속 번호로 다른 계좌를 고르지 않는다 · 다른 계좌로 보내는 길로 되돌리지 말 것).
//   cur가 없을 때: 번호가 맞은 계좌가 있으면 그 계좌 — 번호가 안 보이는 사진은 같이 · 다른 계좌의 사진은 rest(다음 차례) · 그 밖은 ask(알리고 고르게).
//   cashKey(선택) = 사진마다 예수금 화면이면 그 금액 글(photoCashKey) · 아니면 null — 번호가 보이는 예수금 사진이 있는 계좌에 번호가 안 보이는
//   예수금 사진(금액이 다른 것)은 붙이지 않고 고르게 한다(사용자 사진 2026-12-11: 퇴직연금 창(계좌번호 보임) + 다른 계좌의 「계좌 예수금 상세」
//   (계좌 줄이 창에 가려 번호 없음)을 한 번에 올리면 두 사진이 퇴직연금 계좌로 가서 다른 계좌의 예수금이 들어갔을 것 — 한 계좌에 예수금 화면은 둘일 까닭이 없다).
export interface PhotoAcctPlan { id: string; idx: number[]; rest: { id: string; idx: number[] }[]; ask: null | { why: 'none' | 'nomatch' | 'many'; tail: string; ids: string[]; idx: number[]; shown?: string } }
export function planPhotoAccounts(per: PhotoAcct[], cur: string, cashKey?: (string | null)[]): PhotoAcctPlan {
  if (cur) return { id: cur, idx: per.map((_, i) => i), rest: [], ask: null };
  const byId = new Map<string, number[]>();
  per.forEach((r, i) => { if (r.status === 'match') byId.set(r.id, [...(byId.get(r.id) || []), i]); });
  const loose = per.map((r, i) => ({ r, i })).filter(x => x.r.status === 'none').map(x => x.i);
  const odd = per.map((r, i) => ({ r, i })).filter(x => x.r.status === 'nomatch' || x.r.status === 'many');
  if (byId.size) {
    const id = [...byId.keys()][0];
    const rest = [...byId.entries()].filter(([k]) => k !== id).map(([k, idx]) => ({ id: k, idx }));
    const ck = (i: number) => (cashKey && cashKey[i] != null ? cashKey[i] : null);
    const own = (byId.get(id) || []).map(ck).filter(k => k != null);
    const stray = own.length ? loose.filter(i => ck(i) != null && !own.includes(ck(i))) : [];
    const keep = loose.filter(i => !stray.includes(i));
    let ask: PhotoAcctPlan['ask'] = odd.length ? { why: odd[0].r.status as 'nomatch' | 'many', tail: odd[0].r.tail, ids: [...new Set(odd.flatMap(x => x.r.ids))], idx: odd.map(x => x.i), shown: odd[0].r.shown } : null;
    if (stray.length) ask = ask ? { ...ask, idx: [...ask.idx, ...stray].sort((a, b) => a - b) } : { why: 'none', tail: '', ids: [], idx: stray };
    return { id, idx: [...(byId.get(id) || []), ...keep].sort((a, b) => a - b), rest, ask };
  }
  const first = odd[0];
  return { id: '', idx: [], rest: [], ask: { why: first ? first.r.status as 'nomatch' | 'many' : 'none', tail: first ? first.r.tail : '', ids: first ? [...new Set(odd.flatMap(x => x.r.ids))] : [], idx: per.map((_, i) => i), shown: first ? first.r.shown : '' } };
}

// ── 해외 배당 상세 → 분배금 현황(이 계좌 해외 종목 · 사용자 확정 2026-12-08) ──
// 넣는 칸 = 휴대폰 분배금 입금 창의 해외 칸과 같다: 세후 $(actualAfterTaxUsd) · 세후 원(actualAfterTaxKrw) · 과세 원(dividendTaxAmounts).
// 날짜: 창에 날짜가 없으면 사진을 찍은 날(shot — 「캡처한 날을 기준으로 · 분배금은 월 단위라 12월로」) → 그 지급월 칸(exYmOf).
// 해외배당 표(입금일이 있는 표 — 사용자 요청 2026-12-08)는 그 입금일의 지급월 칸 · 같은 묶음의 표 조각은 먼저 한 줄로 합친다(mergeUsDivParts).
export function usDivCandsOf(acct: any): { code: string; name: string }[] {
  const seen = new Set<string>();
  const out: { code: string; name: string }[] = [];
  for (const it of (acct && acct.portfolio) || []) {
    if (!it || it.type !== 'stock' || it.isManualCash) continue;
    const code = String(it.code ?? '').trim().toUpperCase();
    if (!code || KR_CODE_RE.test(code) || !/^[A-Z][A-Z0-9.\-]{0,11}$/.test(code) || seen.has(code)) continue;
    seen.add(code);
    out.push({ code, name: String(it.name || code) });
  }
  return out;
}
// 사진을 찍은 날(한국 시각) — 파일의 마지막 수정 시각이 이상하면(없음·앞날·400일 넘게 전) 오늘
export function shotDateOf(ms: number, today: string): string {
  if (!(Number(ms) > 0)) return today;
  const d = new Date(Number(ms) + 9 * 3600e3).toISOString().slice(0, 10);
  const age = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${d}T00:00:00Z`)) / 864e5;
  return age < 0 || age > 400 ? today : d;
}
export interface UsDivPlanRow { date: string; dateFrom: 'photo' | 'shot'; name: string; grossUsd: number | null; netUsd: number | null; netKrw: number | null; taxKrw: number | null; status: 'set' | 'same' | 'nomatch' | 'bad' | 'year' | 'dup'; code?: string; holdName?: string; exYm?: string; before?: { usd: number | null; krw: number | null; tax: number | null }; done?: boolean }
export interface UsDivPlanOpts { year: number; today: string; exYmOf: (code: string, date: string) => string | null; cur: (code: string, exYm: string) => { usd: number | null; krw: number | null; tax: number | null } }
export function planUsDivPhoto(rows: any[], acct: any, opts: UsDivPlanOpts): UsDivPlanRow[] {
  const cands = usDivCandsOf(acct);
  const out: UsDivPlanRow[] = [];
  for (const r of mergeUsDivParts(rows || [])) {
    const date = r.date || r.shot || opts.today;
    const rate = r.grossKrw != null && r.grossUsd ? r.grossKrw / r.grossUsd : 0;
    const netKrw = r.netKrw != null ? r.netKrw : (rate && r.netUsd != null ? Math.round(r.netUsd * rate) : null);
    const base = { date, dateFrom: (r.date ? 'photo' : 'shot') as 'photo' | 'shot', name: r.name, grossUsd: r.grossUsd, netUsd: r.netUsd, netKrw, taxKrw: r.taxKrw };
    if (!r.ok || r.netUsd == null) { out.push({ ...base, status: 'bad' }); continue; }
    const up = String(r.name || '').toUpperCase().replace(/\s/g, '');
    const c = cands.find(x => x.code === up) || matchCand(r.name, cands);
    if (!c) { out.push({ ...base, status: 'nomatch' }); continue; }
    const who = { code: c.code, holdName: c.name };
    if (Number(date.slice(0, 4)) !== opts.year) { out.push({ ...base, ...who, status: 'year' }); continue; }
    const exYm = opts.exYmOf(c.code, date);
    if (!exYm) { out.push({ ...base, ...who, status: 'bad' }); continue; }
    const prev = out.find(x => (x.status === 'set' || x.status === 'same') && x.code === c.code && x.exYm === exYm);
    if (prev) {
      if (prev.netUsd === r.netUsd && prev.netKrw === netKrw) continue;
      out.push({ ...base, ...who, exYm, status: 'dup' });
      continue;
    }
    const before = opts.cur(c.code, exYm);
    const same = before.usd != null && Math.round(before.usd * 100) === Math.round(r.netUsd * 100)
      && (netKrw == null || before.krw === netKrw) && (r.taxKrw == null || before.tax === r.taxKrw);
    out.push({ ...base, ...who, exYm, status: same ? 'same' : 'set', before });
  }
  return out;
}
export const usDivTodo = (plan: UsDivPlanRow[]) => (plan || []).map((r, i) => ({ r, i })).filter(x => x.r.status === 'set' && !x.r.done);
