// 주문내역 사진 → 글자 인식(src/screenOcr.ts)이 돌려준 글줄 → 표 구조 파악 → 매매 줄(2026-11-26 사용자 요청: "OCR로 텍스트 추출 → 사진의 구조 파악 → 계산·적용 · AI는 최종 검수만").
// 흐름: 글줄을 같은 높이끼리 행으로 묶는다 → 머리줄(주문날짜·구분·체결수량·평균체결가…)을 찾아 칸의 가로 자리를 잡는다 → 아래 행의 글자를 가장 가까운 칸에 넣는다
//   → 날짜·매수/매도·체결수량·체결가를 꺼낸다. 종목은 행의 종목명 칸, 없으면 위쪽 제목(미래에셋 MY주식처럼 종목명이 화면 위에만 있는 화면)을 이 계좌 종목과 맞춘다.
// 결과는 AI 답과 같은 줄(`매매 | 날짜 | 코드 | 종목명 | 구분 | 체결수량 | 체결단가`)이라 그 뒤는 같은 넣기(parseTradeText → runTradePhoto)를 지난다.
// 프로그램이 스스로 검사한다(AI 없이): 글자 확신이 낮음 · 머리줄 없이 짐작 · 주문단가뿐 · 그날 종가와 15% 넘게 다름 → 「확인 필요」(바로 넣지 않는다).
// ⚠️ DOM 없음 — scripts/verify-trade-ocr.mjs가 직접 import한다(tradePhoto·holdingsPhoto와 같은 .ts import 규약).

import { normTradeDate } from './tradePhoto.ts';
import { normName } from './holdingsPhoto.ts';
import { nameEq, nameStarts, nameNear, stripEtfIssuer, nameLike, learnedPhotoCode } from './etfBrand.ts';

export interface OcrLineIn { text: string; conf: number; x0: number; y0: number; x1: number; y1: number }
export type OcrFlag = 'lowconf' | 'noheader' | 'orderprice' | 'farclose' | 'noprice' | 'nodate' | 'noname' | 'selfcheck' | 'plcheck' | 'cut' | 'dateorder' | 'curmix' | 'cutright' | 'noside';
export interface OcrTrade { rawDate: string; date: string; code: string; name: string; side: 'buy' | 'sell'; qty: number; price: number; conf: number; flags: OcrFlag[]; src: string; guess?: boolean; part?: OcrPart }
export interface OcrParsed { trades: OcrTrade[]; header: boolean; title: string }

export const OCR_LOWCONF = 0.85;
export const OCR_FAR_CLOSE = 0.15;
export const OCR_FLAG_TEXT: Record<OcrFlag, string> = {
  lowconf: '글자를 또렷하게 읽지 못함',
  noheader: '표 머리줄을 못 찾아 칸을 짐작함',
  orderprice: '체결가 칸이 없어 주문단가를 씀',
  farclose: '그날 종가와 15% 넘게 다름',
  noprice: '체결가를 못 읽음',
  nodate: '날짜를 못 읽음',
  noname: '종목을 못 찾음',
  selfcheck: '보유수량×평균단가가 매입금액과 맞지 않음',
  plcheck: '평가금액−매입금액이 손익 줄과 맞지 않음',
  cut: '사진 아래가 잘려 숫자가 없음',
  dateorder: '날짜가 앞뒤 줄과 이어지지 않음',
  curmix: '외화 화면인데 금액의 소수점을 읽지 못함',
  cutright: '수량·가격 칸이 화면 오른쪽 밖에 잘림 — 표를 왼쪽으로 밀어 오른쪽 칸이 보이게 한 장 더 찍어 함께 올려 주세요',
  noside: '매수·매도를 못 읽음 — 매매구분이 보이는 사진을 함께 올려 주세요',
};
export const OCR_SELF_TOL = 0.01;   // 보유수량 × 평균단가 ≈ 매입금액(1% 안) — 숫자 하나를 잘못 읽으면 어긋난다

type Col = 'date' | 'side' | 'qty' | 'fill' | 'price' | 'order' | 'name' | 'other';
// 머리줄 낱말 → 칸 종류(긴 것부터 맞춘다 — '주문단가'를 '단가'로 잘못 보지 않게)
const HEAD: [RegExp, Col][] = [
  [/^(주문|체결|매매|거래)?(날짜|일자|일)$/, 'date'],
  [/^(평균)?체결(단가|가격|가)$|^평균(단가|가)$/, 'fill'],
  [/^주문(단가|가격|가)$/, 'order'],
  [/^(체결)?(수량|량)$|^체결량$/, 'qty'],
  [/^(매매|주문|거래)?구분$|^종류$|^매수\/?매도$/, 'side'],
  [/^종목(명)?$/, 'name'],
  [/^(단가|가격)$/, 'price'],
];
const headOf = (t: string): Col | null => {
  const s = t.replace(/[\s()·:]/g, '');
  for (const [re, c] of HEAD) if (re.test(s)) return c;
  return null;
};
const SIDE_RE = /(매수|매도)/;
const NUM_RE = /^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$|^[+-]?\d+(\.\d+)?$/;
const DATE_RE = /^(\d{4}[./-]\d{1,2}[./-]\d{1,2}|\d{2}[./-]\d{1,2}[./-]\d{1,2}|\d{1,2}[./-]\d{1,2})$/;
const num = (s: string) => Number(String(s).replace(/[,원주\s]/g, ''));

interface Tok { t: string; xc: number; conf: number }
// 쉼표 숫자 둘이 붙어 읽힌 덩어리(「-21,981,85057,654,546」 = -21,981,850 + 57,654,546)를 나눈다 — 쉼표 뒤는 늘 세 자리.
const GLUED = /[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?/g;
export function splitGlued(t: string): string[] {
  const m = t.match(GLUED);
  return m && m.length >= 2 && m.join('') === t ? m : [t];
}
// 글줄 상자 하나에 낱말이 여럿이면(칸이 붙어 한 상자로 읽힘) 글자 수 비례로 가로 자리를 나눈다.
function toksOf(l: OcrLineIn): Tok[] {
  const parts = l.text.split(/\s+/).filter(Boolean).flatMap(splitGlued);
  if (parts.length <= 1) return [{ t: l.text.trim(), xc: (l.x0 + l.x1) / 2, conf: l.conf }];
  const total = parts.reduce((a, p) => a + p.length, 0) + parts.length - 1;
  const out: Tok[] = [];
  let at = 0;
  for (const p of parts) { const c = at + p.length / 2; out.push({ t: p, xc: l.x0 + (l.x1 - l.x0) * (c / total), conf: l.conf }); at += p.length + 1; }
  return out;
}

// 같은 높이의 글줄을 한 행으로
export function ocrRows(lines: OcrLineIn[]): OcrLineIn[][] {
  const ls = [...lines].sort((a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2);
  const rows: { y: number; h: number; ls: OcrLineIn[] }[] = [];
  for (const l of ls) {
    const y = (l.y0 + l.y1) / 2, h = l.y1 - l.y0;
    const r = rows.length ? rows[rows.length - 1] : null;
    if (r && Math.abs(y - r.y) < 0.5 * Math.min(h, r.h)) { r.ls.push(l); r.y = (r.y * (r.ls.length - 1) + y) / r.ls.length; }
    else rows.push({ y, h, ls: [l] });
  }
  return rows.map(r => r.ls.sort((a, b) => a.x0 - b.x0));
}

// 글에서 이 계좌 종목 찾기 — 코드 → 이름이 들어 있음 → 같은 이름(운용사·옛 상표를 넘어서) → 잘린 이름(앞부분 4자 이상) → 글자 인식 실수(I·l)
//   → 거의 같음(1~2자 · 다른 운용사 상표끼리는 0 · 둘째와 0.1 넘게 앞설 때만). 이름 비교 = etfBrand(「KB RISE X」=「RISE X」=「KBSTAR X」).
// 종목 화면 제목 줄의 화면 글 — 거래소 고르기(「KRX전용」·「NXT」·「통합」) · 이름 옆 돋보기(「Q」로 읽힘, 이름에 붙어 읽히기도)는 이름이 아니다
// (사용자 사진 2026-12-14 — 미래에셋 새 화면 「RISE 미국AI밸류체인데일리고정커버드콜 🔍 KRX전용」이 「이 계좌에 없는 종목」이 됐다)
export function stripTitleChrome(text: string): string {
  const toks = String(text || '').split(/\s+/).filter(Boolean).filter(t => !/^(KRX|NXT)(전용)?$|^통합$|^Q$/i.test(t));
  const out = toks.join(' ').replace(/([가-힣])Q$/, '$1').trim();
  return out || String(text || '').trim();
}
// withLike = 글자가 대부분 같음까지(분배금 사진은 decideDivCand가 따로 'like'로 가린다 — matchDivName은 false)
export function matchCand(text: string, cands: { code: string; name: string }[], withLike = true): { code: string; name: string } | null {
  const raw = stripTitleChrome(String(text || ''));
  const t = normName(raw);
  if (t.length < 2) return null;
  for (const c of cands) if (c.code && new RegExp(`(^|[^0-9A-Z])${c.code}([^0-9A-Z]|$)`, 'i').test(raw.toUpperCase())) return c;
  let best: { code: string; name: string } | null = null, bl = 0;
  for (const c of cands) { const n = normName(c.name); if (n.length >= 2 && t.includes(n) && n.length > bl) { best = c; bl = n.length; } }
  if (best) return best;
  const eq = cands.filter(c => nameEq(raw, c.name));
  if (eq.length === 1) return eq[0];
  if (t.length >= 4) {
    const head = cands.filter(c => nameStarts(c.name, raw));
    if (head.length === 1) return head[0];
    const ocr = cands.filter(c => nameEq(raw, c.name, true) || nameStarts(c.name, raw, 4, true));
    if (ocr.length === 1) return ocr[0];
  }
  const near = cands.filter(c => normName(c.name).length >= 4).map(c => ({ c, s: nameNear(raw, c.name) })).sort((a, b) => b.s - a.s);
  if (near.length && near[0].s >= 0.85 && (near.length < 2 || near[0].s - near[1].s >= 0.1)) return near[0].c;
  if (!withLike) return null;
  // 글자가 대부분 같음 — 분배금 사진과 같은 규칙(DIV_LIKE_AUTO·DIV_LIKE_GAP · 다른 운용사 0) · cands = 그 계좌 종목
  // (사용자 확정 2026-12-14 「그 계좌에 이름이 거의 같은 종목이 있으면 그 종목」 — 흐린 제목 「미국A벨류」 = 「미국AI밸류」)
  const like = cands.map(c => ({ c, s: nameLike(raw, c.name) })).sort((a, b) => b.s - a.s);
  return like.length && like[0].s >= DIV_LIKE_AUTO && (like.length < 2 || like[0].s - like[1].s >= DIV_LIKE_GAP) ? like[0].c : null;
}
const isWordy = (t: string) => /[가-힣A-Za-z]/.test(t) && !NUM_RE.test(t.replace(/[원%+\s]/g, ''));

// ── 두 줄 머리줄 거래내역(키움 해외 「거래내역」: 거래일자/처리시간 · 거래종류/적요명 · 거래단가·환율/거래수량 · 거래금액/거래금액(외)) ──
// 한 거래 = 위·아래 두 줄. 위 줄 칸은 위 머리줄, 아래 줄 칸은 아래 머리줄에서 가장 가까운 것. 거래종류가 '매매'가 아닌 줄(입금·환전·배당)은 뺀다.
// 프로그램 검수: 거래수량 × 거래단가 ≈ 거래금액(외)(0.5% 안) — 숫자 하나를 잘못 읽으면 어긋난다(selfcheck).
// 종목명 칸이 화면 밖이면(「전체」 보기) 이름 없음(noname) → 화면(TradePhotoSync)이 guessOcrCodes로 그날 종가와 맞춰 찾는다.
type TCol2 = 'date' | 'time' | 'kind' | 'side' | 'price' | 'qty' | 'amt' | 'amtF' | 'name';
const HEAD2: [RegExp, TCol2][] = [
  [/^(거래|주문|체결|매매)?(일자|날짜)$/, 'date'],
  [/^(처리|체결|주문|거래)?시간$/, 'time'],
  [/^거래(종류|구분)$/, 'kind'],
  [/^적요(명)?$|^(매매)?구분$/, 'side'],
  [/^(거래|체결|평균체결)?단가(\/?환율)?$|^체결가$/, 'price'],
  [/^(거래|체결)?수량$/, 'qty'],
  [/^거래금액(외|\(외\))$/, 'amtF'],
  [/^거래금액$/, 'amt'],
  [/^종목(명)?$/, 'name'],
];
const head2Of = (t: string): TCol2 | null => {
  const w = t.replace(/[\s·:]/g, '').replace(/\((외)\)/, '$1');
  for (const [re, c] of HEAD2) if (re.test(w)) return c;
  return null;
};
// 머리줄 위 조회 조건 줄의 종목(키움 해외 거래내역 「종목 ▾ | 나스닥 100 … GPIQ」 — 사용자 사진 2026-12-15).
// 왼쪽 고르기 칸이 「종목」일 때만(「전체」면 옆 칸은 지난번 고른 종목이 흐리게 남아 있을 뿐 — FX3). 끝의 티커(대문자 2~5자) → 이 계좌 종목 코드, 없으면 이름으로.
// 티커가 이 계좌에 없어도 그 티커를 코드로(해외 종목 코드 = 티커) — 계좌에 없는 종목이면 넣기 단계가 알린다.
export function ocrFilterStock(lines: OcrLineIn[], cands: { code: string; name: string }[]): { code: string; name: string } | null {
  for (const row of ocrRows(lines || [])) {
    const ws = row.flatMap(l => l.text.split(/\s+/).filter(Boolean));
    const flat = ws.join('');
    if (!/^종목(선택)?[▼▾vV∨]?/.test(flat) || /전체/.test(flat)) continue;
    const name = ws.join(' ').replace(/^종목(선택)?[▼▾vV∨]?\s*/, '').split(/\s+/)
      .filter(w => !DATE_RE.test(w) && !/~|^\d{4}[./-]\d{1,2}/.test(w)).join(' ').trim();
    if (!/[가-힣A-Za-z]/.test(name)) continue;
    const tick = ((name.replace(/[\s.…·]/g, '').match(/([A-Z]{2,5})$/) || [])[1]) || '';
    const byCode = tick ? (cands || []).find(c => String(c.code || '').toUpperCase() === tick) : null;
    if (byCode) return byCode;
    const m = matchCand(name, cands || []);
    if (m) return m;
    if (tick) return { code: tick, name };
  }
  return null;
}
function parseOcrTrades2(lines: OcrLineIn[], cands: { code: string; name: string }[], today: string): OcrParsed | null {
  const ts = ptoks(lines || []);
  const heads = ts.filter(k => !k.lnum).map(k => ({ k, c: head2Of(k.t) })).filter(x => x.c) as { k: PTok; c: TCol2 }[];
  const has = (c: TCol2) => heads.some(x => x.c === c);
  if (!(has('date') && has('qty') && has('price'))) return null;
  const qh = heads.find(x => x.c === 'qty') as { k: PTok; c: TCol2 }, ph = heads.find(x => x.c === 'price') as { k: PTok; c: TCol2 };
  const lh = qh.k.y1 - qh.k.y0;
  if (Math.abs(qh.k.yc - ph.k.yc) < 0.6 * lh) return null;   // 한 줄 머리줄 → 기존 해석
  const band = heads.filter(x => Math.abs(x.k.yc - qh.k.yc) < 3 * lh);
  const midY = (Math.min(...band.map(x => x.k.yc)) + Math.max(...band.map(x => x.k.yc))) / 2;
  const top = band.filter(x => x.k.yc < midY), bot = band.filter(x => x.k.yc >= midY);
  const hb = Math.max(...band.map(x => x.k.y1));
  const body = lines.filter(l => l.y0 > hb - 0.002);
  const ht = Math.min(...band.map(x => x.k.y0));
  const fstock = ocrFilterStock(lines.filter(l => l.y1 < ht + 0.002), cands);
  const trades: OcrTrade[] = [];
  const nearOf = (k: Tok, list: { k: PTok; c: TCol2 }[]) => list.reduce((b, x) => (Math.abs(x.k.xc - k.xc) < Math.abs(b.k.xc - k.xc) ? x : b)).c;
  // 날짜 줄 = 거래일자 칸에 있는 날짜만(「55.14」 같은 금액이 짧은 날짜 꼴로 읽혀도 거래를 나누지 않게)
  const dates = body.filter(l => DATE_RE.test(l.text.trim()) && nearOf({ t: l.text, xc: (l.x0 + l.x1) / 2, conf: l.conf }, top) === 'date').sort((a, b) => a.y0 - b.y0);
  dates.forEach((dl, i) => {
    const h = dl.y1 - dl.y0;
    const lo = dl.y0 - 0.4 * h, hi = i + 1 < dates.length ? dates[i + 1].y0 - 0.4 * h : 1.01;
    const rows = ocrRows(body.filter(l => (l.y0 + l.y1) / 2 >= lo && (l.y0 + l.y1) / 2 < hi));
    if (rows.length === 0) return;
    const got: Partial<Record<TCol2, Tok[]>> = {};
    rows.slice(0, 2).forEach((row, ri) => {
      for (const k of row.flatMap(toksOf)) (got[nearOf(k, ri === 0 ? top : bot)] ||= []).push(k);
    });
    const all = rows.flatMap(r => r.flatMap(toksOf));
    const sideTok = all.find(k => /^(매수|매도)$/.test(k.t));
    const kindTok = (got.kind || []).find(k => isWordy(k.t));
    if (!sideTok || (kindTok && !/매매/.test(kindTok.t))) return;
    const numIn = (c: TCol2) => (got[c] || []).find(k => NUM_RE.test(k.t.replace(/[원주$]/g, '')));
    const pT = numIn('price'), qT = numIn('qty'), aT = numIn('amtF');
    const qty = qT ? num(qT.t) : 0, price = pT ? num(pT.t) : 0, amtF = aT ? num(aT.t) : 0;
    if (!(qty > 0)) return;
    // 수량 × 단가 = 거래금액(외)이 맞으면 두 숫자는 서로 확인된 것 — 한 자리 수량(「1」)의 낮은 글자 확신은 보지 않는다
    const agree = price > 0 && amtF > 0 && Math.abs(qty * price / amtF - 1) <= 0.005;
    const used = (agree ? [sideTok] : [sideTok, pT, qT]).filter(Boolean) as Tok[];
    const conf = Math.min(dl.conf, ...used.map(k => k.conf));
    const flags: OcrFlag[] = [];
    if (conf < OCR_LOWCONF) flags.push('lowconf');
    if (!(price > 0)) flags.push('noprice');
    else if (amtF > 0 && Math.abs(qty * price / amtF - 1) > 0.005) flags.push('selfcheck');
    const date = normTradeDate(dl.text.trim(), today);
    if (!date) flags.push('nodate');
    const nameText = (got.name || []).filter(k => isWordy(k.t)).map(k => k.t).join(' ');
    const m = (nameText ? matchCand(nameText, cands) : null) || (nameText ? null : fstock);
    if (!m) flags.push('noname');
    trades.push({ rawDate: dl.text.trim(), date, code: m ? m.code : '', name: m ? m.name : nameText, side: (sideTok.t === '매수' ? 'buy' : 'sell'), qty, price, conf, flags, src: rows.map(r => r.map(l => l.text).join(' ')).join(' / ') });
  });
  return { trades, header: true, title: fstock ? fstock.name : '' };
}

// ── 미래에셋 「주식체결/미체결」(주문내역·체결 탭) — 두 줄 머리줄 · 옆으로 넘기는 표(맨 왼쪽 주문일자/종목명 칸은 고정) ──
// 사용자 사진 2026-12-16(ISA 「주문내역 · 매도」): 주문일자/종목명 · 주문번호/매매구분 · 거래소/가격구분 · 주문수량/주문단가 — 매매구분은 「ETF매도」이고
//   주문수량·주문단가 칸이 화면 오른쪽 끝에서 잘렸다(「22,22」 = 22,22x · 수량은 아예 못 읽음). 전에는 이 화면을 못 알아봐 AI 잔고 읽기로 넘어가 「바꿀 것이 없습니다」가 됐다.
// 한 주문 = 위·아래 두 줄(위 줄 칸 = 위 머리줄, 아래 줄 칸 = 아래 머리줄). 머리줄 낱말이 화면 오른쪽 끝에 걸린 칸은 잘린 칸 — 그 칸 끝에 붙은 숫자는 믿지 않는다(cutright).
// 값: 체결수량·체결단가가 보이면 그것(체결 0 = 안 된 주문 → 뺀다) · 주문수량·주문단가뿐이면 'orderprice'(확인 필요 — 체결된 값이 아닐 수 있다).
// 옆으로 밀어 찍은 오른쪽 사진은 joinOcrParts가 같은 높이·같은 날짜·같은 이름(·같은 주문번호)인 줄과 합친다 — 줄마다 part에 칸 값을 남긴다.
type MCol = 'date' | 'name' | 'ordno' | 'side' | 'exch' | 'ptype' | 'oqty' | 'oprice' | 'fqty' | 'fprice' | 'rest' | 'status' | 'time';
type MNum = 'ordno' | 'oqty' | 'oprice' | 'fqty' | 'fprice' | 'rest';
export interface OcrPart { cells: Partial<Record<MNum, number>>; cut: MNum[]; heads: MCol[]; side: 'buy' | 'sell' | null; yc: number; h: number; nameText: string; status: string; nofill?: boolean; joined?: boolean }
const HEAD3: [RegExp, MCol][] = [
  [/^(주문|체결|거래|매매)(일자|날짜)$/, 'date'],
  [/^종목(명)?$/, 'name'],
  [/^(원)?주문번호$/, 'ordno'],
  [/^(매매|주문)구분$|^매(수|도)\/?매(수|도)$/, 'side'],
  [/^거래소$|^시장$/, 'exch'],
  [/^(가격|호가)(구분|유형|조건)$|^주문(유형|조건)$/, 'ptype'],
  [/^주문(수량|량)$/, 'oqty'],
  [/^주문(단가|가격|가)$/, 'oprice'],
  [/^체결(수량|량)$/, 'fqty'],
  [/^(평균)?체결(단가|가격|가)$/, 'fprice'],
  [/^미체결(수량|량|잔량)?$|^잔량$/, 'rest'],
  [/^(주문|체결|처리)?상태$/, 'status'],
  [/^(주문|체결|접수)?(시간|시각)$/, 'time'],
];
const head3Of = (t: string): MCol | null => { const w = t.replace(/[\s·:()]/g, ''); for (const [re, c] of HEAD3) if (re.test(w)) return c; return null; };
const MNUMS: MNum[] = ['ordno', 'oqty', 'oprice', 'fqty', 'fprice', 'rest'];
const OCR_EDGE_R = 0.985;   // 화면 오른쪽 끝 — 이보다 오른쪽에 걸린 머리줄 낱말·숫자는 잘린 것
interface MHead { c: MCol; xc: number; cut: boolean }
// 머리줄 — 두 줄(위·아래)이고 수량·단가 칸이 있으며, 주문일자 바로 아래 종목명이 있거나(고정 칸) 주문번호·매매구분이 있는 표.
// 키움 거래내역(거래종류·거래금액)은 아니다 · 한 줄 머리줄(미래에셋 MY주식 주문내역 · 체결내역)은 기존 해석.
function orderTableHead(lines: OcrLineIn[]): { top: MHead[]; bot: MHead[]; hb: number; lh: number } | null {
  const ts = ptoks(lines || []);
  if (ts.some(k => !k.lnum && /^거래(종류|금액)/.test(k.t.replace(/\s/g, '')))) return null;
  const heads = ts.filter(k => !k.lnum).map(k => ({ k, c: head3Of(k.t) })).filter(x => x.c) as { k: PTok; c: MCol }[];
  for (const a of heads.filter(x => x.c === 'oqty' || x.c === 'oprice' || x.c === 'fqty' || x.c === 'fprice')) {
    const lh = a.k.y1 - a.k.y0;
    const band = heads.filter(x => Math.abs(x.k.yc - a.k.yc) < 2.2 * lh);
    const ys = band.map(x => x.k.yc);
    if (Math.max(...ys) - Math.min(...ys) < 0.6 * lh) continue;
    const has = (c: MCol) => band.some(x => x.c === c);
    const dh = band.find(x => x.c === 'date'), nh = band.find(x => x.c === 'name');
    const stacked = !!(dh && nh && Math.abs(dh.k.xc - nh.k.xc) < 0.08 && Math.abs(dh.k.yc - nh.k.yc) >= 0.6 * lh);
    // 옆으로 밀어 찍어 고정 칸이 안 보이는 사진 — 주문·체결 칸 이름이 셋 넘게(두 줄)
    const many = (['ordno', 'oqty', 'oprice', 'fqty', 'fprice', 'rest', 'ptype', 'exch'] as MCol[]).filter(has).length >= 4;
    if (!(stacked || (has('ordno') && has('side')) || many)) continue;
    const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
    // 잘린 머리줄 = 그 글줄이 화면 오른쪽 끝에 닿고 이 낱말이 글줄의 마지막 낱말
    const lastOf = (k: PTok) => !ts.some(o => o.li === k.li && o.xc > k.xc);
    const toH = (x: { k: PTok; c: MCol }): MHead => ({ c: x.c, xc: x.k.xc, cut: (lines[x.k.li]?.x1 ?? 0) >= OCR_EDGE_R && lastOf(x.k) });
    const top = band.filter(x => x.k.yc < midY).map(toH), bot = band.filter(x => x.k.yc >= midY).map(toH);
    if (!top.length || !bot.length) continue;
    return { top, bot, hb: Math.max(...band.map(x => x.k.y1)), lh };
  }
  return null;
}
export const isOrderTable2 = (lines: OcrLineIn[]) => !!orderTableHead(lines);
// 칸 값 → 수량·가격·확인 플래그(같은 규칙을 사진 한 장에도, 합친 줄에도) — nofill = 체결 0(안 된 주문 · 넣지 않음)
function finishPart(t: OcrTrade): OcrTrade {
  const p = t.part as OcrPart;
  const c = p.cells, cut = new Set(p.cut), hs = new Set(p.heads);
  const flags: OcrFlag[] = t.flags.filter(f => !['orderprice', 'cutright', 'noprice', 'noside', 'nodate', 'noname'].includes(f));
  if (!t.date) flags.push('nodate');
  if (!t.code) flags.push('noname');
  let qty = 0, price = 0, nofill = false;
  if (c.fqty != null) {
    qty = c.fqty;
    if (!(qty > 0)) nofill = true;
    else if (c.fprice != null && c.fprice > 0) price = c.fprice;
    else if (cut.has('fprice') || !hs.has('fprice')) flags.push('cutright');
    else flags.push('noprice');
  } else if (cut.has('fqty') || cut.has('fprice')) flags.push('cutright');
  else {
    // 체결 칸이 안 보이는 화면 — 주문 값(확인 필요 · 체결된 값이 아닐 수 있다)
    if (c.oqty != null && c.oqty > 0) qty = c.oqty;
    if (c.oprice != null && c.oprice > 0) price = c.oprice;
    if (qty > 0 && price > 0) flags.push('orderprice');
    else flags.push(cut.has('oqty') || cut.has('oprice') || !hs.has('oqty') || !hs.has('oprice') ? 'cutright' : 'noprice');
  }
  if (!p.side) flags.push('noside');
  return { ...t, side: p.side || t.side, qty, price, flags: [...new Set(flags)], part: { ...p, nofill } };
}
const MSKIP = /취소|거부|정정확인/;
function parseOcrOrderTable(lines: OcrLineIn[], cands: { code: string; name: string }[], today: string): OcrParsed | null {
  const hd = orderTableHead(lines);
  if (!hd) return null;
  const { top, bot, hb } = hd;
  const lvlOf = (c: MCol): 'top' | 'bot' | null => (top.some(h => h.c === c) ? 'top' : bot.some(h => h.c === c) ? 'bot' : null);
  const body = (lines || []).filter(l => l.y0 > hb - 0.002 && l.text.trim());
  const rows = ocrRows(body);
  const rowY = (r: OcrLineIn[]) => r.reduce((a, l) => a + (l.y0 + l.y1) / 2, 0) / r.length;
  const rowH = (r: OcrLineIn[]) => Math.max(...r.map(l => l.y1 - l.y0));
  // 줄의 층(위·아래) — 날짜가 있으면 날짜 칸의 층 · 매수/매도 글이면 매매구분 칸의 층 · 이름 글이면 종목명 칸의 층 · 모르면 앞 줄과의 틈으로
  const levelOf = (r: OcrLineIn[]): 'top' | 'bot' | null => {
    const ks = r.flatMap(toksOf);
    if (ks.some(k => DATE_RE.test(k.t)) && lvlOf('date')) return lvlOf('date');
    if (ks.some(k => SIDE_RE.test(k.t)) && lvlOf('side')) return lvlOf('side');
    if (ks.some(k => isWordy(k.t) && !head3Of(k.t)) && lvlOf('name')) return lvlOf('name');
    return null;
  };
  const recs: { top: OcrLineIn[] | null; bot: OcrLineIn[] | null; y: number; h: number }[] = [];
  // 주문일자 칸(고정 칸)이 보이면 날짜 줄마다 한 주문 — 같은 주문 안의 칸이 위아래로 조금 어긋나 찍혀도 날짜와 종목명 사이 가운데로 위·아래를 가른다
  const dhd = top.find(x => x.c === 'date') || bot.find(x => x.c === 'date');
  const nhd = top.find(x => x.c === 'name') || bot.find(x => x.c === 'name');
  const lhs = body.map(l => l.y1 - l.y0).sort((a, b) => a - b);
  const mh = lhs.length ? lhs[lhs.length >> 1] : 0.03;
  const lyc = (l: OcrLineIn) => (l.y0 + l.y1) / 2, lxc = (l: OcrLineIn) => (l.x0 + l.x1) / 2;
  const anchors = dhd ? body.filter(l => DATE_RE.test(l.text.trim()) && Math.abs(lxc(l) - dhd.xc) < 0.15).sort((a, b) => lyc(a) - lyc(b)) : [];
  if (anchors.length && nhd && lvlOf('date') === 'top' && lvlOf('name') === 'bot') {
    anchors.forEach((a, i) => {
      const y0 = lyc(a) - 0.75 * mh, y1 = i + 1 < anchors.length ? lyc(anchors[i + 1]) - 0.75 * mh : 2;
      const inr = body.filter(l => lyc(l) >= y0 && lyc(l) < y1);
      const nl = inr.find(l => l !== a && lyc(l) > lyc(a) + 0.4 * mh && Math.abs(lxc(l) - nhd.xc) < 0.2 && isWordy(l.text));
      const mid = nl ? (lyc(a) + lyc(nl)) / 2 : lyc(a) + 0.8 * mh;
      const tp = inr.filter(l => lyc(l) < mid), bt = inr.filter(l => lyc(l) >= mid);
      recs.push({ top: tp.length ? tp : null, bot: bt.length ? bt : null, y: lyc(a), h: mh });
    });
  } else for (const r of rows) {
    const y = rowY(r), h = rowH(r);
    const last = recs.length ? recs[recs.length - 1] : null;
    const near = !!last && last.top && !last.bot && y - last.y < 1.6 * Math.max(h, last.h);
    const lv = levelOf(r) || (near ? 'bot' : 'top');
    if (lv === 'bot' && near && last) { last.bot = r; continue; }
    if (lv === 'bot') recs.push({ top: null, bot: r, y, h });
    else recs.push({ top: r, bot: null, y, h });
  }
  const trades: OcrTrade[] = [];
  const heads = [...top, ...bot].map(h => h.c);
  for (const rec of recs) {
    const got: Partial<Record<MCol, { k: Tok; x1: number }[]>> = {};
    const put = (r: OcrLineIn[] | null, hs: MHead[]) => {
      if (!r) return;
      for (const l of r) for (const k of toksOf(l)) {
        const h = hs.reduce((b, x) => (Math.abs(x.xc - k.xc) < Math.abs(b.xc - k.xc) ? x : b));
        (got[h.c] ||= []).push({ k, x1: l.x1 });
      }
    };
    put(rec.top, top);
    put(rec.bot, bot);
    const all = [...(rec.top || []), ...(rec.bot || [])];
    if (!all.length) continue;
    const sideTxt = (got.side || []).map(x => x.k.t).join('') || all.map(l => l.text).find(t => SIDE_RE.test(t)) || '';
    const statusTxt = (got.status || []).map(x => x.k.t).join(' ');
    if (MSKIP.test(sideTxt) || MSKIP.test(statusTxt)) continue;
    const sm = sideTxt.match(SIDE_RE);
    const side: 'buy' | 'sell' | null = sm ? (sm[1] === '매수' ? 'buy' : 'sell') : null;
    const cells: Partial<Record<MNum, number>> = {};
    const cut: MNum[] = [];
    for (const c of MNUMS) {
      const hd2 = [...top, ...bot].find(h => h.c === c);
      if (!hd2) continue;
      const xs = got[c] || [];
      const edge = xs.some(x => x.x1 >= OCR_EDGE_R - 0.005);
      const nT = xs.find(x => NUM_RE.test(x.k.t.replace(/[원주]$/, '')) && !DATE_RE.test(x.k.t));
      if (hd2.cut && (edge || !nT)) { cut.push(c); continue; }   // 잘린 칸 끝의 숫자 = 뒷자리가 잘렸을 수 있다
      if (nT) cells[c] = num(nT.k.t);
      else if (xs.some(x => /\d/.test(x.k.t)) && edge) cut.push(c);
    }
    const dT = (got.date || []).find(x => DATE_RE.test(x.k.t)) || all.flatMap(toksOf).map(k => ({ k, x1: 0 })).find(x => DATE_RE.test(x.k.t));
    const nameText = (got.name || []).map(x => x.k.t).filter(t => isWordy(t)).join(' ').replace(/[.…·]+$/, '').trim();
    const m = nameText ? matchCand(nameText, cands) : null;
    // 확신 = 날짜·종목·매매구분·수량·단가 칸의 글줄만(상태·거래소 칸의 「0」을 「O」로 읽은 것은 뺀다)
    const keyCols: MCol[] = ['date', 'name', 'side', 'oqty', 'oprice', 'fqty', 'fprice'];
    const keyToks = new Set(keyCols.flatMap(c => (got[c] || []).map(x => x.k.t)));
    const used = all.filter(l => l.text.trim() && toksOf(l).some(k => keyToks.has(k.t)));
    const conf = used.length ? Math.min(...used.map(l => l.conf)) : Math.min(...all.map(l => l.conf));
    const flags: OcrFlag[] = conf < OCR_LOWCONF ? ['lowconf'] : [];
    const rawDate = dT ? dT.k.t : '';
    const t: OcrTrade = {
      rawDate, date: rawDate ? normTradeDate(rawDate, today) : '', code: m ? m.code : '', name: m ? m.name : nameText,
      side: side || 'buy', qty: 0, price: 0, conf, flags, src: [rec.top, rec.bot].filter(Boolean).map(r => (r as OcrLineIn[]).map(l => l.text).join(' ')).join(' / '),
      part: { cells, cut, heads, side, yc: rec.y, h: rec.h, nameText, status: statusTxt },
    };
    trades.push(finishPart(t));
  }
  return { trades, header: true, title: '' };
}
// 옆으로 밀어 찍은 사진끼리 같은 주문 줄을 합친다(미래에셋 「주식체결/미체결」 — 왼쪽 = 날짜·이름·매매구분·잘린 수량, 오른쪽 = 체결수량·체결단가).
// 같은 주문 = 주문번호가 둘 다 보이면 같은 번호 · 아니면 같은 높이(줄 높이의 0.6배 안)이고 날짜·종목·이름이 어긋나지 않으며 둘 다 보이는 칸 값이 같음.
// 다른 사진의 줄끼리만 · 합친 줄은 매매구분이 있는 쪽 자리에 · 매매구분이 끝내 없는 줄(오른쪽 사진만 온 줄)은 뺀다(orphans).
export function joinOcrParts(per: OcrTrade[][]): { lists: OcrTrade[][]; joined: number; orphans: number } {
  const lists = (per || []).map(l => (Array.isArray(l) ? l.slice() : []));
  const nm = (s: string) => normName(String(s || '').replace(/[.…·]+$/, ''));
  // byY = 같은 높이 · 아니면(두 번째 차례) 같은 날짜·종목 묶음의 차례로 — 두 사진 사이에 화면이 위아래로 조금 움직였을 때
  const fits = (a: OcrTrade, b: OcrTrade, byY = true) => {
    const pa = a.part as OcrPart, pb = b.part as OcrPart;
    for (const k of MNUMS) if (pa.cells[k] != null && pb.cells[k] != null && pa.cells[k] !== pb.cells[k]) return false;
    if (pa.cells.ordno != null && pb.cells.ordno != null) return true;
    if (byY && Math.abs(pa.yc - pb.yc) > 0.6 * Math.max(pa.h, pb.h)) return false;
    if (a.date && b.date && a.date !== b.date) return false;
    if (a.code && b.code) return a.code === b.code;
    const x = nm(pa.nameText || a.name), y = nm(pb.nameText || b.name);
    return !(x && y && !(x.startsWith(y) || y.startsWith(x)));
  };
  let joined = 0;
  const join1 = (i: number, ai: number, j: number, bi: number): number => {
    let a = lists[i][ai];
    const b = lists[j][bi];
    const pa = a.part as OcrPart, pb = b.part as OcrPart;
    const cells = { ...pb.cells, ...pa.cells };
    for (const k of MNUMS) if (cells[k] == null && pb.cells[k] != null) cells[k] = pb.cells[k];
    const part: OcrPart = {
      cells, cut: [...new Set([...pa.cut, ...pb.cut])].filter(k => cells[k] == null), heads: [...new Set([...pa.heads, ...pb.heads])],
      side: pa.side || pb.side, yc: pa.yc, h: Math.max(pa.h, pb.h), nameText: pa.nameText.length >= pb.nameText.length ? pa.nameText : pb.nameText,
      status: pa.status || pb.status, joined: true,
    };
    const named = a.code ? a : b.code ? b : a;
    const lowconf = a.flags.includes('lowconf') || b.flags.includes('lowconf');
    a = finishPart({ ...a, date: a.date || b.date, rawDate: a.rawDate || b.rawDate, code: named.code, name: named.code ? named.name : (a.name || b.name),
      conf: Math.min(a.conf, b.conf), flags: lowconf ? ['lowconf'] : [], src: `${a.src} + ${b.src}`, part });
    lists[j].splice(bi, 1);
    joined++;
    if (!pa.side && pb.side) { lists[i].splice(ai, 1); lists[j].splice(bi, 0, a); return -1; }
    lists[i][ai] = a;
    return ai;
  };
  for (let i = 0; i < lists.length; i++) {
    for (let ai = 0; ai < lists[i].length; ai++) {
      if (!lists[i][ai].part) continue;
      for (let j = 0; j < lists.length; j++) {
        if (j === i) continue;
        const bi = lists[j].findIndex(b => b.part && fits(lists[i][ai], b));
        if (bi < 0) continue;
        if (join1(i, ai, j, bi) < 0) { ai--; break; }
      }
    }
  }
  // 두 번째 차례 — 아직 매매구분이 없는 줄(오른쪽 사진)과 값이 잘린 줄(왼쪽 사진)을 같은 날짜·종목 묶음 안에서 위에서부터 차례로(수가 같을 때만)
  const gkey = (t: OcrTrade) => `${t.date || t.rawDate}|${t.code || nm((t.part as OcrPart).nameText || t.name).slice(0, 6)}`;
  const want = (t: OcrTrade) => !!t.part && !!t.part.side && t.flags.includes('cutright');
  const lone = (t: OcrTrade) => !!t.part && !t.part.side;
  for (let i = 0; i < lists.length; i++) for (let j = 0; j < lists.length; j++) {
    if (i === j) continue;
    const keys = new Set(lists[i].filter(want).map(gkey));
    for (const key of keys) {
      const A = lists[i].filter(t => want(t) && gkey(t) === key).sort((x, y) => (x.part as OcrPart).yc - (y.part as OcrPart).yc);
      const B = lists[j].filter(t => lone(t) && gkey(t) === key).sort((x, y) => (x.part as OcrPart).yc - (y.part as OcrPart).yc);
      if (!A.length || A.length !== B.length || !A.every((a, n) => fits(a, B[n], false))) continue;
      A.forEach((a, n) => join1(i, lists[i].indexOf(a), j, lists[j].indexOf(B[n])));
    }
  }
  let orphans = 0;
  const out = lists.map(l => l.filter(t => {
    if (!t.part) return true;
    if (!t.part.side) { orphans++; return false; }
    return !t.part.nofill;
  }));
  return { lists: out, joined, orphans };
}

// 이름 없는 체결 → 그날(또는 그 앞 4일 — 해외는 한국 날짜가 미국 거래일보다 하루 뒤) 종가와 체결가가 2% 안인 이 계좌 종목이 **하나뿐**이면 그 종목(guess).
// 둘 이상이거나 없으면 그대로(확인 필요). closeOf(code, date) = 그날 종가(없으면 0).
export const OCR_GUESS_TOL = 0.02;
export function guessOcrCodes(trades: OcrTrade[], cands: { code: string; name: string }[], closeOf: (code: string, date: string) => number): OcrTrade[] {
  return trades.map(t => {
    if (t.code || !t.date || !(t.price > 0) || !t.flags.includes('noname')) return t;
    const d0 = dayNum(t.date);
    const hit = cands.filter(c => c.code && [0, 1, 2, 3, 4].some(back => {
      const cl = Number(closeOf(c.code, dayStr(d0 - back))) || 0;
      return cl > 0 && Math.abs(t.price / cl - 1) <= OCR_GUESS_TOL;
    }));
    if (hit.length !== 1) return t;
    return { ...t, code: hit[0].code, name: hit[0].name, flags: t.flags.filter(f => f !== 'noname'), guess: true };
  });
}

export function parseOcrTrades(lines: OcrLineIn[], cands: { code: string; name: string }[], today: string): OcrParsed {
  const tbl = parseOcrOrderTable(lines, cands, today);
  if (tbl) return tbl;
  const two = parseOcrTrades2(lines, cands, today);
  if (two) return two;
  const rows = ocrRows(lines || []);
  const trades: OcrTrade[] = [];
  let cols: { c: Col; xc: number }[] | null = null;
  let curName: { code: string; name: string } | null = null;
  let title = '';
  for (const row of rows) {
    const toks = row.flatMap(toksOf);
    const heads = toks.map(k => ({ k, c: headOf(k.t) })).filter(x => x.c);
    const kinds = new Set(heads.map(x => x.c));
    if (heads.length >= 2 && (kinds.has('qty') || kinds.has('fill') || kinds.has('order')) && !toks.some(k => SIDE_RE.test(k.t) && !headOf(k.t))) {
      cols = heads.map(x => ({ c: x.c as Col, xc: x.k.xc }));
      continue;
    }
    const rowText = row.map(l => l.text).join(' ');
    const sideTok = toks.find(k => SIDE_RE.test(k.t));
    const nums = toks.filter(k => NUM_RE.test(k.t.replace(/[원주]$/, '')) && !DATE_RE.test(k.t));
    if (!sideTok || nums.length === 0) {
      // 종목 이름 줄(제목·묶음 머리) — 이 계좌 종목과 맞으면 아래 행들의 종목이 된다
      const m = matchCand(rowText, cands);
      if (m) curName = m;
      else if (!title && !cols && isWordy(rowText) && !/주문|체결|내역|조회|계좌|잔고|합계|전체/.test(rowText)) title = stripTitleChrome(rowText);
      continue;
    }
    const flags: OcrFlag[] = [];
    const confMin = Math.min(...row.map(l => l.conf));
    if (confMin < OCR_LOWCONF) flags.push('lowconf');
    const side: 'buy' | 'sell' = (sideTok.t.match(SIDE_RE) as RegExpMatchArray)[1] === '매수' ? 'buy' : 'sell';
    const dateTok = toks.find(k => DATE_RE.test(k.t));
    let qty = 0, price = 0, nameText = '';
    if (cols && cols.length) {
      const colOf = (k: Tok) => { let best = cols![0], bd = 9; for (const c of cols!) { const d = Math.abs(c.xc - k.xc); if (d < bd) { bd = d; best = c; } } return best.c; };
      const by: Record<string, Tok[]> = {};
      for (const k of toks) (by[colOf(k)] ||= []).push(k);
      const n1 = (c: Col) => (by[c] || []).map(k => k.t.replace(/[원주]$/, '')).find(t => NUM_RE.test(t) && !DATE_RE.test(t));
      const q = n1('qty');
      if (q) qty = num(q);
      const f = n1('fill') || n1('price');
      if (f) price = num(f);
      else { const o = n1('order'); if (o) { price = num(o); flags.push('orderprice'); } }
      nameText = (by.name || []).map(k => k.t).join(' ');
    } else {
      // 머리줄 없음 — 숫자를 왼→오른 차례로: [주문단가, 체결수량, 체결가] 또는 [체결수량, 체결가]로 짐작(늘 확인 필요)
      flags.push('noheader');
      const ns = nums.map(k => k.t.replace(/[원주]$/, ''));
      if (ns.length >= 3) { qty = num(ns[ns.length - 2]); price = num(ns[ns.length - 1]); }
      else if (ns.length === 2) { qty = num(ns[0]); price = num(ns[1]); }
      else qty = num(ns[0]);
      nameText = toks.filter(k => isWordy(k.t) && !SIDE_RE.test(k.t)).map(k => k.t).join(' ');
    }
    if (!(price > 0)) flags.push('noprice');
    const date = dateTok ? normTradeDate(dateTok.t, today) : '';
    if (!date) flags.push('nodate');
    const m = (nameText && matchCand(nameText, cands)) || curName;
    if (!m && !nameText && !title) flags.push('noname');
    if (!(qty > 0)) continue;
    trades.push({
      rawDate: dateTok ? dateTok.t : '', date, code: m ? m.code : '', name: m ? m.name : (nameText || title),
      side, qty, price, conf: confMin, flags, src: rowText,
    });
  }
  return { trades, header: !!cols, title: curName ? curName.name : title };
}

// 머리줄·종목명 없이 주문내역 아래쪽만 찍힌 사진 — 같이 올린 주문내역 사진의 종목·머리줄을 위에 이어 준다(사진 인식 실패 기록 2026-12-21).
// 그 사진 혼자서는 어느 종목인지 알 수 없으므로 모두 맞을 때만: 묶음의 주문내역 종목이 하나(이 계좌 종목) · 머리줄은 한 줄(종목명 칸 없음) ·
//   첫 매매 줄 위에 한글 글이 없음(다른 종목 제목일 수 있다) · 매매 줄마다 날짜·구분·숫자 칸이 그 머리줄 칸과 같은 자리. 안 맞으면 받은 줄 그대로.
export const OCR_CONT_TOL = 0.07;   // 한 자리 수량 「1」은 머리줄 「체결수량」 가운데에서 0.051 떨어진다(오른쪽 맞춤) · 칸 사이 0.17의 절반보다 좁게
export function continueOrderPhotos(photos: OcrLineIn[][], cands: { code: string; name: string }[], today: string): OcrLineIn[][] {
  const list = photos || [];
  if (list.length < 2) return list;
  const rowInfo = (row: OcrLineIn[]) => {
    const toks = row.flatMap(toksOf);
    const nums = toks.filter(k => NUM_RE.test(k.t.replace(/[원주]$/, '')) && !DATE_RE.test(k.t));
    const side = toks.find(k => SIDE_RE.test(k.t) && !headOf(k.t)), date = toks.find(k => DATE_RE.test(k.t));
    return { toks, nums, side, date, heads: toks.map(k => ({ k, c: headOf(k.t) })).filter(x => x.c) as { k: Tok; c: Col }[] };
  };
  const parsed = list.map(ls => (classifyOcr(ls) === 'orders' ? parseOcrTrades(ls, cands, today) : null));
  const withHead = parsed.filter(p => p && p.header && p.trades.length > 0) as OcrParsed[];
  const codes = new Set(withHead.flatMap(p => p.trades.map(t => t.code)));
  const code = [...codes][0];
  const stock = codes.size === 1 && code ? cands.find(c => c.code === code) : null;
  if (!stock) return list;
  const heads = list.filter((ls, i) => parsed[i]?.header && !isOrderTable2(ls)).flatMap(ls => ocrRows(ls).map(row => ({ row, h: rowInfo(row).heads })))
    .filter(({ h }) => { const cs = new Set(h.map(x => x.c)); return cs.size === h.length && cs.has('date') && cs.has('side') && cs.has('qty') && cs.has('fill') && !cs.has('name'); });
  if (!heads.length) return list;
  return list.map((ls, i) => {
    if (parsed[i]?.header || !ls.length || classifyOcr(ls) === 'holdings') return ls;
    const rows = ocrRows(ls).map(row => ({ row, ...rowInfo(row) }));
    if (rows.some(r => r.heads.length >= 2)) return ls;
    const first = rows.findIndex(r => r.side && r.nums.length > 0);
    if (first < 0 || rows.slice(0, first).some(r => r.row.some(l => /[가-힣]{2}/.test(l.text)))) return ls;
    const trades = rows.filter(r => r.side && r.nums.length > 0);
    const fit = heads.find(({ h }) => trades.every(r => {
      const at = (c: Col, k?: Tok) => !!k && Math.abs((h.find(x => x.c === c) as { k: Tok }).k.xc - k.xc) <= OCR_CONT_TOL;
      const numHeads = h.filter(x => x.c === 'qty' || x.c === 'fill' || x.c === 'order' || x.c === 'price');
      return at('date', r.date) && at('side', r.side) && r.nums.length === numHeads.length && numHeads.every(x => r.nums.some(k => at(x.c, k)));
    }));
    if (!fit) return ls;
    // 종목 줄·머리줄을 이 사진 맨 위보다 위에
    const top = Math.min(...ls.map(l => l.y0)), hy0 = Math.min(...fit.row.map(l => l.y0)), hy1 = Math.max(...fit.row.map(l => l.y1)), hh = hy1 - hy0;
    const dy = top - hh - hy1;
    return [{ text: stock.name, conf: 1, x0: 0.04, x1: 0.4, y0: hy0 + dy - 2 * hh, y1: hy0 + dy - hh }, ...fit.row.map(l => ({ ...l, y0: l.y0 + dy, y1: l.y1 + dy })), ...ls];
  });
}

// 여러 장 — 겹쳐 찍은 사진(위 사진 아래쪽 줄 = 다음 사진 위쪽 줄, 차례도 같음)은 겹친 줄을 한 번만(seams) ·
// 같은 사진 안의 똑같은 줄은 실제 체결이 둘이라 둔다(사용자 사진 2026-12-14 — 12.02 매수 10주 11,440원이 한 사진에 두 줄 · 두 사진의 겹친 16주·10주는 한 번).
// 사진 차례와 상관없이 겹친 자리를 찾는다(아래쪽 사진을 먼저 올려도) · 한 장이 다른 장 안에 다 들어 있으면 그 장은 통째로 한 번.
// 겹친 자리가 아닌데 다른 사진에 똑같은 줄(날짜·구분·수량·단가)이 있으면 한 번만 세되 doubts에 남긴다(사용자 규칙: 사진끼리 날짜·수량이 같으면 한 번).
// mode 'all' = 겹친 줄도 따로(사용자가 확인 창에서 「따로 세기」를 고른 때). photos = 매매 줄이 있는 사진 수.
export interface OcrSeam { a: number; b: number; rows: OcrTrade[] }
export interface OcrMerge { trades: OcrTrade[]; seams: OcrSeam[]; doubts: OcrTrade[]; photos: number; joined?: number; orphans?: number }
const tradeSig = (t: OcrTrade) => [t.date || t.rawDate, t.code || normName(t.name), t.side, t.qty, t.price].join('|');
export function mergeOcrPhotosInfo(perPhoto: OcrTrade[][], mode: 'once' | 'all' = 'once'): OcrMerge {
  const jn = joinOcrParts(perPhoto || []);
  const lists = jn.lists;
  const photos = lists.filter(l => l.length > 0).length;
  const extra = jn.joined || jn.orphans ? { joined: jn.joined, orphans: jn.orphans } : {};
  if (mode === 'all') return { trades: lists.flat(), seams: [], doubts: [], photos, ...extra };
  let segs = lists.map((l, i) => ({ rows: l.slice(), sig: l.map(tradeSig), first: i, top: i, bot: i })).filter(s => s.rows.length > 0);
  const seams: OcrSeam[] = [];
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
  for (;;) {
    let best: { i: number; j: number; k: number; inside: boolean } | null = null;
    for (let i = 0; i < segs.length; i++) for (let j = 0; j < segs.length; j++) {
      if (i === j) continue;
      const A = segs[i].sig, B = segs[j].sig;
      let k = 0;
      for (let n = Math.min(A.length, B.length); n > 0; n--) if (same(A.slice(A.length - n), B.slice(0, n))) { k = n; break; }
      let inside = false;
      if (k < B.length && B.length <= A.length) {
        for (let s = 0; s + B.length <= A.length; s++) if (same(A.slice(s, s + B.length), B)) { k = B.length; inside = true; break; }
      }
      if (k > 0 && (!best || k > best.k || (k === best.k && segs[i].first < segs[best.i].first))) best = { i, j, k, inside };
    }
    if (!best) break;
    const A = segs[best.i], B = segs[best.j];
    seams.push({ a: best.inside ? A.top : A.bot, b: B.top, rows: B.rows.slice(0, best.k) });
    const merged = best.inside ? { ...A, first: Math.min(A.first, B.first) }
      : { rows: [...A.rows, ...B.rows.slice(best.k)], sig: [...A.sig, ...B.sig.slice(best.k)], first: Math.min(A.first, B.first), top: A.top, bot: B.bot };
    segs = segs.filter((_, x) => x !== best!.i && x !== best!.j).concat([merged]);
  }
  segs.sort((a, b) => a.first - b.first);
  const out: OcrTrade[] = [];
  const doubts: OcrTrade[] = [];
  segs.forEach((s, si) => {
    const before = new Map<string, number>();
    if (si > 0) for (const t of out) before.set(tradeSig(t), (before.get(tradeSig(t)) || 0) + 1);
    s.rows.forEach((t, ri) => {
      const n = before.get(s.sig[ri]) || 0;
      if (n > 0) { before.set(s.sig[ri], n - 1); doubts.push(t); return; }
      out.push(t);
    });
  });
  return { trades: out, seams, doubts, photos, ...extra };
}
export function mergeOcrPhotos(perPhoto: OcrTrade[][], mode: 'once' | 'all' = 'once'): OcrTrade[] {
  return mergeOcrPhotosInfo(perPhoto, mode).trades;
}

// 날짜별 매매(확인 창 · 결과) — 날짜(최근 먼저, 증권사 화면과 같은 차례)·종목·구분마다 수량 합과 줄마다의 수량 · check = 확인 필요 줄(넣지 않음)
export interface OcrDay { date: string; name: string; side: 'buy' | 'sell'; qty: number; parts: number[]; check: number }
export function ocrTradeDays(trades: OcrTrade[]): OcrDay[] {
  const map = new Map<string, OcrDay>();
  for (const t of trades || []) {
    const date = t.date || t.rawDate || '';
    const key = `${date}|${t.code || normName(t.name)}|${t.side}`;
    const d = map.get(key) || { date, name: t.name || t.code || '', side: t.side, qty: 0, parts: [], check: 0 };
    d.qty = Number((d.qty + t.qty).toPrecision(15));
    d.parts.push(t.qty);
    if (t.flags && t.flags.length) d.check += 1;
    map.set(key, d);
  }
  return [...map.values()].sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name) || (a.side === b.side ? 0 : a.side === 'sell' ? -1 : 1));
}

// 그날 종가와 견주기(프로그램 검수) — closeOf(code, date) 가 0 이면 견주지 않는다.
export function checkOcrTrades(trades: OcrTrade[], closeOf: (code: string, date: string) => number): OcrTrade[] {
  return trades.map(t => {
    if (!t.code || !t.date || !(t.price > 0)) return t;
    const c = Number(closeOf(t.code, t.date)) || 0;
    if (c > 0 && Math.abs(t.price / c - 1) > OCR_FAR_CLOSE && !t.flags.includes('farclose')) return { ...t, flags: [...t.flags, 'farclose'] };
    return t;
  });
}

// 매매 줄(AI 답과 같은 꼴) — 확인 필요 없는 것 / 확인 필요한 것을 나눈다.
export const ocrTradeLine = (t: OcrTrade) => `매매 | ${t.date || t.rawDate || '-'} | ${t.code || '-'} | ${t.name || '-'} | ${t.side === 'buy' ? '매수' : '매도'} | ${t.qty} | ${t.price > 0 ? t.price : '-'}`;
export function splitOcrTrades(trades: OcrTrade[]): { okText: string; checkText: string; checks: OcrTrade[] } {
  const ok = trades.filter(t => t.flags.length === 0), checks = trades.filter(t => t.flags.length > 0);
  return { okText: ok.map(ocrTradeLine).join('\n'), checkText: checks.map(ocrTradeLine).join('\n'), checks };
}

// ── 잔고(보유) 화면 — MY자산·잔고처럼 종목마다 두 줄(종목명/주문가능·보유수량 · 평가손익/수익률 · 평가금액/매입금액 · 현재가/평균단가)이거나 한 줄 ──
// 머리줄 낱말의 가로 자리로 칸을 잡고, 같은 가로 자리에 머리줄이 위아래 둘이면(평가금액 위 · 매입금액 아래) 종목 칸 안의 숫자도 위아래 차례로 나눈다.
// fund = 펀드·디폴트옵션 카드(보유수량 없이 매입금액·평가금액만) · eval = 평가금액(카드형 화면)
export interface OcrHold { code: string; name: string; qty: number; invest: number; avg: number; conf: number; flags: OcrFlag[]; cut?: boolean; ticker?: string; usd?: boolean; scr?: 'usd' | 'krw'; eval?: number; fund?: boolean }
type HCol = 'name' | 'qty' | 'avail' | 'invest' | 'avg' | 'eval' | 'pl' | 'rate' | 'cur';
const HHEAD: [RegExp, HCol][] = [
  [/^종목(명)?$/, 'name'],
  [/^주문가능(수량)?$|^매도가능(수량)?$|^가능수량$/, 'avail'],
  [/^보유(수량)?$|^잔고(수량)?$|^수량$/, 'qty'],
  [/^매입(금액|원가)$|^매수금액$|^투자(금액|원금)$/, 'invest'],
  [/^평균(단가|매입가|매수가)$|^매입(단가|가)$/, 'avg'],
  [/^평가손익$|^손익$/, 'pl'],
  [/^평가(금액)?$/, 'eval'],
  [/^수익률(%)?$/, 'rate'],
  [/^현재가$/, 'cur'],
];
const hheadOf = (t: string): HCol | null => {
  const s = t.replace(/[\s()·:%]/g, '');
  for (const [re, c] of HHEAD) if (re.test(s)) return c;
  return null;
};
// li = 원래 글줄 번호 · lnum = 그 글줄에 숫자가 있음(머리줄 낱말은 글자만 있는 줄에서만 — 키움 원화 잔고 위 요약 「매입금액 189,890,144」를 머리줄로 보지 않게)
interface PTok extends Tok { yc: number; y0: number; y1: number; li: number; lnum: boolean }
function ptoks(lines: OcrLineIn[]): PTok[] {
  return lines.flatMap((l, li) => {
    const ks = toksOf(l);
    const lnum = ks.some(k => NUM_RE.test(k.t.replace(/[원주%]$/, '')));
    return ks.map(k => ({ ...k, yc: (l.y0 + l.y1) / 2, y0: l.y0, y1: l.y1, li, lnum }));
  });
}
const TICKER_RE = /^[A-Z]{1,5}(\.[A-Z]{1,2})?$/;
// 증권사 앱의 표 밖 글 — 지수 막대(「지수」「실시간」 꼬리표)·아래 단추 줄(낱말 둘 이상: 메뉴·관심종목·현재가·주문·차트·계좌·투자…). 종목 이름에는 이런 낱말이 둘씩 나오지 않는다.
const TICKER_BAR_RE = /^(지수|실시간)$/;
// 국내주식·해외주식 = M-STOCK 아래 탭(사용자 사진 2026-12-16 — 「국내주식 홈」·「'잔고-> '주문 메뉴」가 종목으로 읽혀 「확인 필요」에 섞였다).
//   낱말의 따옴표·화살표·꺾쇠는 떼고 본다(「'잔고->」 = 잔고).
const CHROME_RE = /^(메뉴|전체메뉴|홈|관심|관심종목|현재가|주문|차트|계좌|투자|투지|더보기|검색|설정|알림|혜택|잔고|MY|마이|국내주식|해외주식)$/;
export function isChromeName(parts: string[]): boolean {
  const ws = parts.join(' ').split(/\s+/).filter(Boolean);
  const bare = (w: string): string => w.replace(/^['"‘’“”<>\-–—→←·•]+|['"‘’“”<>\-–—→←·•]+$/g, '');
  return ws.some(w => TICKER_BAR_RE.test(w)) || ws.filter(w => CHROME_RE.test(bare(w))).length >= 2;
}
// ── 카드형 잔고(사용자 사진 2026-11-27 미래에셋 「연금계좌현황」: 종목 이름 줄(오른쪽 끝 「>」) 아래 왼쪽 이름표·오른쪽 값 —
//    「매입금액 17,090,157원」 · 「보유수량/매입단가 1,342주/12,734원」 · 「평가금액 14,983,430원」 · 손익 줄 「2,106,727원(-12.33%)」 · 매수/매도 단추) ──
// 펀드·디폴트옵션 카드는 보유수량 줄 없이 매입금액·평가금액만 있다(fund) → 표의 펀드 행 매입금액·평가금액.
// 검수: 주식 = 보유수량×매입단가 ≈ 매입금액(selfcheck) · 펀드 = |평가금액−매입금액| = 손익 줄 금액(plcheck).
// ⚠️ 값에 「원」이 붙은 왼쪽 이름표 줄이 있어야 카드형이다 — 키움 잔고 위 요약(「매입금액 189,890,144」, 원 없음)·표 머리줄은 카드형이 아니다.
type CLab = 'invest' | 'qtyavg' | 'qty' | 'avg' | 'eval';
const CLAB: [RegExp, CLab][] = [
  [/^(매입|매수)금액$|^(투자|매입)원금$/, 'invest'],
  [/^보유(수량|잔고)[\/|]?(매입|평균)(단가|가)$/, 'qtyavg'],
  [/^보유(수량|잔고)$|^잔고수량$/, 'qty'],
  [/^(매입|평균)(단가|가)$/, 'avg'],
  [/^평가금액$/, 'eval'],
];
const clabOf = (t: string): CLab | null => {
  const s = String(t || '').replace(/[\s:·]/g, '');
  for (const [re, c] of CLAB) if (re.test(s)) return c;
  return null;
};
const NUMW = '([\\d,]+(?:\\.\\d+)?)';
const WON_RE = new RegExp(`^[+-]?${NUMW}원$`);
const PL_RE = new RegExp(`^[▲▼△▽+-]?${NUMW}원\\(([+-]?\\d+(?:\\.\\d+)?)%\\)$`);
const CARD_BTN_RE = /^(매수|매도|교체매매|정정|취소|주문|상세|더보기)$/;
const CHEVRON_RE = /^[>〉›»]$/;
interface CRow { ls: OcrLineIn[]; y0: number; y1: number; yc: number; h: number }
function cardRows(lines: OcrLineIn[]): CRow[] {
  return ocrRows(lines || []).map(ls => {
    const y0 = Math.min(...ls.map(l => l.y0)), y1 = Math.max(...ls.map(l => l.y1));
    return { ls, y0, y1, yc: (y0 + y1) / 2, h: Math.min(...ls.map(l => l.y1 - l.y0)) };
  });
}
// 이름표 줄 — 맨 왼쪽 글이 이름표이고, 나머지(오른쪽)가 값
const rowLabel = (r: CRow): { c: CLab; v: string; conf: number; x1: number } | null => {
  const [first, ...rest] = r.ls;
  const c = first && first.x0 < 0.35 ? clabOf(first.text) : null;
  if (!c) return null;
  const vs = rest.filter(l => l.x0 >= first.x1 - 0.01);
  return { c, v: vs.map(l => l.text).join('').replace(/\s+/g, ''), conf: Math.min(1, ...vs.map(l => l.conf)), x1: Math.max(0, ...vs.map(l => l.x1)) };
};
export function isCardLayout(lines: OcrLineIn[]): boolean {
  return cardRows(lines).some(r => { const lb = rowLabel(r); return !!lb && lb.c === 'invest' && WON_RE.test(lb.v) && lb.x1 > 0.7; });
}
export function parseOcrCards(lines: OcrLineIn[], cands: { code: string; name: string }[]): { holds: OcrHold[]; header: boolean } {
  const rows = cardRows(lines);
  const labs = rows.map(rowLabel);
  const isNameRow = (i: number): string => {
    const r = rows[i];
    if (labs[i]) return '';
    const words = r.ls.filter(l => !CHEVRON_RE.test(l.text.trim()));
    const first = words[0];
    if (!first || first.x0 > 0.3 || words.length !== 1) return '';
    const t = first.text.replace(/\s*[>〉›»]\s*$/, '').trim();
    if (!isWordy(t) || /^[<‹〈]/.test(t) || CARD_BTN_RE.test(t.replace(/\s+/g, '')) || normName(t).length < 2 || isChromeName([t])) return '';
    if (/\d원/.test(t.replace(/\s+/g, ''))) return '';
    const chevron = r.ls.some(l => CHEVRON_RE.test(l.text.trim()) && l.x0 > 0.75);
    const next = labs[i + 1];
    const nextOk = !!next && next.c === 'invest' && rows[i + 1].y0 - r.y1 < 2.5 * r.h;
    return chevron || nextOk ? t : '';
  };
  const names: { i: number; t: string; conf: number }[] = [];
  rows.forEach((r, i) => { const t = isNameRow(i); if (t) names.push({ i, t, conf: Math.min(...r.ls.filter(l => !CHEVRON_RE.test(l.text.trim())).map(l => l.conf)) }); });
  const holds: OcrHold[] = [];
  names.forEach((nm, k) => {
    const end = k + 1 < names.length ? names[k + 1].i : rows.length;
    const got: Partial<Record<CLab, { v: string; conf: number; i: number }>> = {};
    let pl: { amt: number; conf: number } | null = null;
    for (let i = nm.i + 1; i < end; i++) {
      const lb = labs[i];
      if (lb) { if (!got[lb.c] && lb.v) got[lb.c] = { v: lb.v, conf: lb.conf, i }; continue; }
      const one = rows[i].ls.map(l => l.text).join('').replace(/\s+/g, '');
      const m = one.match(PL_RE);
      if (m && !pl) pl = { amt: num(m[1]), conf: Math.min(...rows[i].ls.map(l => l.conf)) };
    }
    const won = (x?: { v: string }) => { const m = x && x.v.match(WON_RE); return m ? num(m[1]) : 0; };
    const invest = won(got.invest), evalAmt = won(got.eval);
    let qty = 0, avg = 0;
    const qa = got.qtyavg && got.qtyavg.v.match(new RegExp(`^${NUMW}주[/|lI]?${NUMW}원?$`));
    if (qa) { qty = num(qa[1]); avg = num(qa[2]); }
    else {
      const q = got.qty && got.qty.v.match(new RegExp(`^${NUMW}주?$`));
      if (q) qty = num(q[1]);
      const a = got.avg && got.avg.v.match(WON_RE);
      if (a) avg = num(a[1]);
    }
    const m = matchCand(nm.t, cands);
    const base = { code: m ? m.code : '', name: m ? m.name : nm.t };
    const confOf = (...xs: ({ conf: number } | null | undefined)[]) => Math.min(nm.conf, ...xs.filter(Boolean).map(x => (x as { conf: number }).conf));
    const plBad = !!pl && invest > 0 && evalAmt > 0 && Math.abs(Math.abs(evalAmt - invest) - pl.amt) > Math.max(2, invest * 0.0005);
    if (qty > 0 && (invest > 0 || avg > 0)) {
      const flags: OcrFlag[] = [];
      const inv = invest > 0 ? invest : Math.round(qty * avg);
      if (invest > 0 && avg > 0 && Math.abs(qty * avg / invest - 1) > OCR_SELF_TOL) flags.push('selfcheck');
      const conf = confOf(got.invest, got.qtyavg || got.qty, got.avg);
      if (conf < OCR_LOWCONF) flags.push('lowconf');
      if (!m) flags.push('noname');
      holds.push({ ...base, qty, invest: inv, avg, conf, flags, eval: evalAmt || undefined });
      return;
    }
    // 펀드 카드 — 매입금액 줄 바로 다음 줄이 평가금액(사이에 보유수량 줄이 없음)
    if (invest > 0 && evalAmt > 0 && !got.qtyavg && !got.qty && got.eval && got.invest && got.eval.i === got.invest.i + 1) {
      const flags: OcrFlag[] = [];
      if (plBad) flags.push('plcheck');
      const conf = confOf(got.invest, got.eval);
      if (conf < OCR_LOWCONF) flags.push('lowconf');
      holds.push({ code: '', name: nm.t, qty: 0, invest, avg: 0, conf, flags, eval: evalAmt, fund: true });
      return;
    }
    holds.push({ ...base, qty: 0, invest: 0, avg: 0, conf: nm.conf, flags: ['cut'], cut: true });
  });
  return { holds, header: names.length > 0 };
}

export function classifyOcr(lines: OcrLineIn[]): 'orders' | 'holdings' | 'unknown' {
  if (isCardLayout(lines || [])) return 'holdings';
  if (orderTableHead(lines || [])) return 'orders';
  const ts = ptoks(lines || []);
  const hs = new Set(ts.map(k => hheadOf(k.t)).filter(Boolean));
  const os = new Set(ts.map(k => headOf(k.t)).filter(Boolean));
  const sides = ts.filter(k => /^(매수|매도)$/.test(k.t)).length;
  if ((hs.has('qty') || hs.has('invest')) && (hs.has('avg') || hs.has('invest')) && sides === 0) return 'holdings';
  if ((os.has('qty') || os.has('fill')) && sides > 0) return 'orders';
  if (sides >= 2) return 'orders';
  return 'unknown';
}

// end = 표가 이 사진 안에서 끝났다(마지막 종목 아래가 비고 그 밑에 화면 단추 줄 등 표 밖 글이 있다 — 목록이 아래로 이어지면 마지막 줄이 단추 줄 바로 위에 붙는다).
//   사진 맞추기가 「사진에 안 보인 종목 = 판 종목」으로 0으로 할지 가르는 표시(사용자 요청 2026-12-21 — 매도한 종목이 그대로 남음). 카드형·머리줄 없음은 false.
export function parseOcrHoldings(lines: OcrLineIn[], cands: { code: string; name: string }[]): { holds: OcrHold[]; header: boolean; cur?: '' | 'usd' | 'krw'; end?: boolean } {
  if (isCardLayout(lines || [])) return parseOcrCards(lines, cands);
  const ts = ptoks(lines || []);
  const heads = ts.filter(k => !k.lnum).map(k => ({ k, c: hheadOf(k.t) })).filter(x => x.c) as { k: PTok; c: HCol }[];
  // 기준 머리줄 = 보유수량·매입금액 낱말 중 둘레(±0.07)에 머리줄 낱말이 가장 많은 것 — 화면 위 탭 「일반 잔고」의 '잔고' 같은 외톨이 낱말은 머리줄이 아니다
  const near = (a: { k: PTok }) => heads.filter(x => Math.abs(x.k.yc - a.k.yc) < 0.07).length;
  const anchor = heads.filter(x => x.c === 'qty' || x.c === 'invest').reduce((b: { k: PTok; c: HCol } | null, x) => (!b || near(x) > near(b) || (near(x) === near(b) && x.c === 'qty' && b.c !== 'qty') ? x : b), null);
  if (!anchor || near(anchor) < 2) return { holds: [], header: false };
  const band = heads.filter(x => Math.abs(x.k.yc - anchor.k.yc) < 0.07);
  const hb = Math.max(...band.map(x => x.k.y1));
  const cols = band.map(x => ({ c: x.c, xc: x.k.xc, yc: x.k.yc }));
  const numCols = cols.filter(c => c.c !== 'name');
  const isNum = (t: string) => NUM_RE.test(t.replace(/[원주%]$/, ''));
  const body = ts.filter(k => k.y0 > hb - 0.002);
  // 종목 이름 = 이름 낱말이 든 글줄 통째(「나스닥 100 코」의 100도 이름) · 위아래로 붙은 줄은 한 이름(키움: 「나스닥 100 코」/「어 프리미엄 인…」/「GPIQ」)
  const nameLi = new Set(body.filter(k => isWordy(k.t) && !hheadOf(k.t) && !/합계|총|예수금|평가|매매비용|현금/.test(k.t) && !isNum(k.t)).map(k => k.li));
  const nameLines = [...nameLi].map(li => lines[li]).sort((a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2 || a.x0 - b.x0);
  const nearestX = (k: PTok) => { let b = numCols[0], d = 9; for (const c of numCols) { const dd = Math.abs(c.xc - k.xc); if (dd < d) { d = dd; b = c; } } return b.xc; };
  // 종목 사이 경계(사용자 사진 2026-12-03 키움 해외잔고 두 종목: 줄 간격이 좁아 「알파벳 A/GOOGL」과 「나스닥 100 코/어 프리미엄 인/GPIQ」가 한 이름으로 붙어
  //   매입금액·매입가를 못 읽고 「원화 화면」으로 잘못 알렸다) — ① 보유수량 칸 숫자를 칸 층수(보유수량/가능수량 = 2)씩 묶은 사이 ② 이름 묶음이 티커 줄(GOOGL)로 끝남.
  //   ①은 숫자 수가 층수의 배수이고, 묶음 사이 틈이 묶음 안 틈보다 좁지 않을 때만(숫자 하나를 놓치거나 층수를 잘못 세면 한 종목 이름을 가르게 된다).
  //   층수 = 보유수량 칸 층수 — 그 머리줄 낱말을 못 읽었으면(「'가능수량」) 다른 칸(매입금액/평가금액)의 층수.
  const qtyCol = numCols.find(c => c.c === 'qty');
  const stackOf = (c: { xc: number }) => numCols.filter(d => Math.abs(d.xc - c.xc) < 0.07);
  const qStack = qtyCol ? stackOf(qtyCol) : [];
  const qXs = new Set(qStack.map(c => c.xc));
  const qNums = qtyCol ? body.filter(k => isNum(k.t) && !nameLi.has(k.li) && qXs.has(nearestX(k))).sort((a, b) => a.yc - b.yc) : [];
  const S = qStack.length > 1 ? qStack.length : Math.max(0, ...numCols.map(c => stackOf(c).length));
  const rowCuts: number[] = [];
  if (S > 1 && qNums.length >= 2 * S && qNums.length % S === 0) {
    let inMax = 0, betMin = 9;
    for (let i = 1; i < qNums.length; i++) { const g = qNums[i].yc - qNums[i - 1].yc; if (i % S === 0) betMin = Math.min(betMin, g); else inMax = Math.max(inMax, g); }
    if (betMin >= 0.95 * inMax) for (let i = S; i < qNums.length; i += S) rowCuts.push((qNums[i - 1].yc + qNums[i].yc) / 2);
  }
  const names: { t: string; y0: number; y1: number; yc: number; conf: number; h: number; parts: string[] }[] = [];
  for (const l of nameLines) {
    const last = names[names.length - 1];
    const h = l.y1 - l.y0, yc = (l.y0 + l.y1) / 2;
    if (last && Math.abs(last.yc - yc) < 0.5 * h) { last.parts[last.parts.length - 1] += ' ' + l.text.trim(); last.conf = Math.min(last.conf, l.conf); continue; }
    const tickerEnd = !!last && last.parts.length > 1 && TICKER_RE.test(last.parts[last.parts.length - 1]);
    const crossRow = !!last && rowCuts.some(c => last.yc < c && yc > c);
    if (last && !tickerEnd && !crossRow && l.y0 - last.y1 < 0.5 * Math.min(h, last.h)) { last.parts.push(l.text.trim()); last.y1 = Math.max(last.y1, l.y1); last.conf = Math.min(last.conf, l.conf); continue; }
    names.push({ t: '', y0: l.y0, y1: l.y1, yc, conf: l.conf, h, parts: [l.text.trim()] });
  }
  for (const nm of names) {
    // 한글로 끝나고 한글로 이어지는 줄바꿈은 글자 단위로 잘린 것(「코」/「어」 = 코어) — 붙인다
    nm.t = nm.parts.reduce((acc, p) => (!acc ? p : /[가-힣]$/.test(acc) && /^[가-힣]/.test(p) ? acc + p : acc + ' ' + p), '').replace(/\.{2,}|…/g, '').trim();
  }
  // 표 밖 글은 종목이 아니다(사용자 사진 2026-11-26 키움 해외잔고: 화면 아래 「지수 실시간 나스닥 23,585.80」 막대 · 「메뉴 관심종목 현재가 주문 차트 계좌 투자」 단추 줄이
  //   '잘린 종목'으로 읽혀 「넣지 않음」 두 줄이 생겼다) — ① 앞 종목과 머리줄 높이의 2배(최소 0.08)보다 멀리 떨어진 글부터는 표가 끝난 것 ② 지수 막대·단추 줄 낱말.
  //   표 밖 글도 바로 위 종목 숫자 범위의 끝으로는 쓴다(지수 막대 숫자가 마지막 종목에 섞이지 않게).
  const headSpan = hb - Math.min(...band.map(x => x.k.y0));
  const gapMax = Math.max(2 * headSpan, 0.08);
  const out = names.map(nm => isChromeName(nm.parts));
  for (let i = 1, ended = false; i < names.length; i++) {
    if (!ended && names[i].y0 - names[i - 1].y1 > gapMax) ended = true;
    if (ended) out[i] = true;
  }
  const nameToksLi = nameLi;
  // 화면 통화 단추(키움 해외잔고 「외화」·「원화」 — 머리줄 위 외톨이 낱말). 「총 평가손익(원)」처럼 외화 화면에도 원화로 보이는 합계 줄은 보지 않는다.
  const curWords = ts.filter(k => k.y1 < hb && /^(외화|원화)$/.test(k.t.replace(/[^가-힣]/g, '')) && k.t.replace(/[\s:·•.]/g, '').length <= 3);
  const screenCur: '' | 'usd' | 'krw' = curWords.some(k => /외화/.test(k.t)) && !curWords.some(k => /원화/.test(k.t)) ? 'usd'
    : curWords.some(k => /원화/.test(k.t)) && !curWords.some(k => /외화/.test(k.t)) ? 'krw' : '';
  const holds: OcrHold[] = [];
  const inIdx: number[] = [];
  names.forEach((nm, i) => {
    if (out[i]) return;
    inIdx.push(i);
    const h = nm.h;
    // 숫자 범위 = 이름 위 조금 ~ 다음 글 위(표 밖 글 포함) · 많아야 이름 위부터 행 높이(머리줄 높이)의 1.6배 — 표 아래 이름 없는 숫자(지수 막대 등)가 섞이지 않게
    const top = nm.y0 - 0.6 * h, bot = Math.min(i + 1 < names.length ? names[i + 1].y0 - 0.6 * h : 1.01, nm.y0 + 1.6 * Math.max(headSpan, nm.y1 - nm.y0));
    const nums = body.filter(k => k.yc >= top && k.yc < bot && isNum(k.t) && !nameToksLi.has(k.li));
    // 이름 덩어리 마지막 줄이 티커(GPIQ)면 따로 — 해외 종목 코드
    const lastPart = nm.parts[nm.parts.length - 1];
    const ticker = nm.parts.length > 1 && TICKER_RE.test(lastPart) ? lastPart : (TICKER_RE.test(nm.t) ? nm.t : '');
    const shownName = ticker && nm.parts.length > 1 ? nm.parts.slice(0, -1).reduce((acc, p) => (!acc ? p : /[가-힣]$/.test(acc) && /^[가-힣]/.test(p) ? acc + p : acc + ' ' + p), '').replace(/\.{2,}|…/g, '').trim() : nm.t;
    const valueOf = (key: HCol): { v: number; conf: number } | null => {
      const col = numCols.find(c => c.c === key);
      if (!col) return null;
      const stack = numCols.filter(c => Math.abs(c.xc - col.xc) < 0.07).sort((a, b) => a.yc - b.yc);
      const xs = new Set(stack.map(c => c.xc));
      const mine = nums.filter(k => xs.has(nearestX(k))).sort((a, b) => a.yc - b.yc);
      const idx = stack.indexOf(col);
      const pick = mine.length === stack.length ? mine[idx] : (stack.length === 1 && mine.length >= 1 ? mine[0] : null);
      return pick ? { v: num(pick.t.replace(/[원주%]$/, '')), conf: pick.conf, dec: /\.\d/.test(pick.t) } : null;
    };
    const q = valueOf('qty'), inv = valueOf('invest'), avg = valueOf('avg');
    const m0 = matchCand(nm.t, cands);
    if (!q || !(q.v >= 0)) {   // 이름은 보이는데 숫자 줄이 없다 = 사진 아래가 잘림 → 그 종목은 그대로(0으로 하지 않게 '잘림' 줄)
      holds.push({ code: m0 ? m0.code : '', name: m0 ? m0.name : shownName, qty: 0, invest: 0, avg: 0, conf: nm.conf, flags: ['cut'], cut: true, ticker });
      return;
    }
    const flags: OcrFlag[] = [];
    if (q.v > 0 && inv && avg && inv.v > 0 && avg.v > 0 && Math.abs(q.v * avg.v / inv.v - 1) > OCR_SELF_TOL) flags.push('selfcheck');
    const conf = Math.min(nm.conf, q.conf, inv ? inv.conf : 1, avg ? avg.conf : 1);
    if (conf < OCR_LOWCONF) flags.push('lowconf');
    const m = m0;
    if (!m) flags.push('noname');
    // 통화(키움 해외잔고) — 외화 화면은 매입금액·매입가가 소수(141,150.7800) · 원화 화면은 정수(「원화」 단추 화면이면 원화).
    //   금액을 하나도 못 읽은 줄은 모름(undefined — 「원화 화면」으로 세지 않는다). 화면 단추는 scr로 넘겨 해외 계좌만 splitUsdHolds에서 쓴다.
    const money = !!((inv && inv.v > 0) || (avg && avg.v > 0));
    const dec = !!((inv && inv.dec) || (avg && avg.dec));
    const usd = money ? (screenCur === 'krw' ? false : dec) : undefined;
    holds.push({ code: m ? m.code : '', name: m ? m.name : shownName, qty: q.v, invest: inv ? inv.v : 0, avg: avg ? avg.v : 0, conf, flags, ticker, usd, ...(screenCur ? { scr: screenCur } : {}) });
  });
  // 표 끝 — 마지막 종목과 그 아래 표 밖 글 사이가 종목 한 줄 간격(pitch)의 1.3배·표 끝 틈(gapMax)보다 넓을 때만. 잘린 줄이 있으면 아님.
  let end = false;
  if (inIdx.length && !holds.some(h => h.cut)) {
    const li = inIdx[inIdx.length - 1];
    const ds = inIdx.slice(1).map((v, k) => names[v].y0 - names[inIdx[k]].y0).sort((a, b) => a - b);
    const pitch = ds.length ? ds[Math.floor(ds.length / 2)] : 0;
    const need = Math.max(gapMax, 1.3 * pitch);
    end = names.some((nm, j) => j > li && out[j] && nm.y0 - names[li].y1 > need);
  }
  return { holds, header: true, cur: screenCur, end };
}
// 해외 계좌(외화 화면만 넣는다) — 원화 줄(금액을 정수로 읽음 · usd === false)은 빼고 이름만 돌려준다(「원화 화면」 알림).
//   금액을 못 읽은 줄(usd 모름)은 원화로 세지 않고 그대로 넘긴다(맞추기에서 '숫자를 못 읽어 그대로') · 「외화」 단추 화면인데 정수로 읽힌 줄 = 소수점을 놓친 것(curmix — 넣지 않음).
export function splitUsdHolds(holds: OcrHold[]): { keep: OcrHold[]; krwNames: string[] } {
  const fixed = holds.map(h => (!h.cut && h.usd === false && h.scr === 'usd' ? { ...h, usd: undefined, flags: [...h.flags, 'curmix' as OcrFlag] } : h));
  return { keep: fixed.filter(h => h.cut || h.usd !== false), krwNames: fixed.filter(h => !h.cut && h.usd === false).map(h => h.ticker || h.code || h.name) };
}
// 사진으로 보유 맞추기(src/holdingsPhoto.ts parseHoldingsText)가 읽는 줄
// 확인이 필요한 줄(글자 확신 낮음·자체 검사 어긋남·잘림)은 '잘림'으로 — 그 종목은 바꾸지 않는다.
export const ocrHoldBad = (h: OcrHold) => !!h.cut || h.flags.includes('lowconf') || h.flags.includes('selfcheck') || h.flags.includes('plcheck') || h.flags.includes('curmix');
// 펀드 카드 = 보유수량 '-' + 7번째 칸 평가금액(holdingsPhoto.parseHoldingsText가 펀드 줄로 읽는다)
export const ocrHoldLine = (h: OcrHold) => ocrHoldBad(h)
  ? `보유 | ${h.code || h.ticker || '-'} | ${h.name} | 잘림`
  : h.fund
    ? `보유 | ${h.code || '-'} | ${h.name} | - | ${h.invest} | - | ${h.eval || '-'}`
    : `보유 | ${h.code || h.ticker || '-'} | ${h.name} | ${h.qty} | ${h.invest > 0 ? h.invest : '-'} | ${h.avg > 0 ? h.avg : '-'}`;

// ── 평균 과표 계산기(한 종목) 「주문내역 사진 올리기」 1순위(2026-11-26 사용자 확정: 사진은 OCR 먼저, AI는 그다음) ──
// 주문내역 사진 → 이 종목 체결만 계산기 붙여넣기 줄(`2026-11-24 매도 50주 7490원` — taxCalcPaste.parseTaxCalcPaste가 읽는 꼴).
// 과세 화면 사진(미래에셋 종목 → 정보 → 과세: 일자 · 과표기준가격 · 전일배당전과표기준가격) →
//   과표기준가격 = `2026-11-24 과표 10266.18` 줄(그날 매매 행의 빈 과표기준가) · 전일배당전과표기준가격(배당락일에만 0이 아님) = 그 달 「배당 과표」.
//   화면이 좁으면 머리줄 '과표기준가격'의 앞이 잘려 '기준가격'으로 읽힌다 — 같은 머리줄에 '…배당전과표…' 칸이 있을 때만 그 칸을 과표로 본다.
//   화면 위 제목이 이 종목과 맞지 않으면(다른 종목 화면) 모두 확인 필요(noname).
// 확인 필요한 줄은 넣지 않고 따로 돌려준다(붙여넣기 칸에서 고쳐 넣기). 다른 종목 이름이 보이는 체결은 뺀다(other) · 종목 이름이 아예 없는 체결은 확인 필요.
export interface OcrTaxBase { date: string; rawDate: string; taxBase: number; conf: number; flags: OcrFlag[] }
type TCol = 'tax' | 'ex' | 'guess' | 'date' | 'other';
const tcolOf = (t: string): TCol => {
  const s = t.replace(/^[^가-힣A-Za-z0-9]+|[^가-힣A-Za-z0-9]+$/g, '').replace(/[\s()·:]/g, '');
  // 배당 과표 = 「전일배당전과표기준가격」(이름에 배당·당전이 있을 때만). ⚠️ 미래에셋 새 과세 화면의 「전일과표기준가격」은 그날의 과표다(사용자 신고 2026-12-17 —
  //   「전일」만 보고 배당 과표로 읽어 매매 과표가 비고 「배당 과표가 이미 다른 값」만 떴다)
  if (/당전.*과표|배당.*과표/.test(s)) return 'ex';
  if (/^(전일)?(과표|과세표준)(기준가격?|기준가)?$/.test(s)) return 'tax';
  if (/^기준가격?$/.test(s)) return 'guess';
  if (/일자|날짜|기준일/.test(s)) return 'date';
  return 'other';
};
// 과세 화면은 하루씩 이어진 달력 날짜다(미래에셋 — 주말 포함). 날짜 + 줄 번호가 거의 모든 줄에서 같으면(이어진 날짜) 그 값에서 벗어난 줄은
//   잘못 읽은 것: 읽은 글자가 맞는 날짜의 앞부분이면(「2026.11.1」 ← 2026.11.11, 끝자리가 잘려 읽힘) 고치고, 아니면 확인 필요.
//   이어진 날짜가 아니면(영업일만 보이는 화면) 가장 긴 한 방향 차례에서 벗어난 줄만 확인 필요.
const dayNum = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5 : NaN);
const dayStr = (n: number) => new Date(n * 864e5).toISOString().slice(0, 10);
function fixDateOrder<T extends { date: string; raw: string; bad?: boolean }>(recs: T[]): T[] {
  if (recs.length < 3) return recs;
  const d = recs.map(r => dayNum(r.date));
  let up = 0, down = 0;
  for (let i = 1; i < d.length; i++) { if (d[i] > d[i - 1]) up++; else if (d[i] < d[i - 1]) down++; }
  const dir = down >= up ? -1 : 1;
  const cnt = new Map<number, number>();
  d.forEach((v, i) => { if (Number.isFinite(v)) { const o = v - dir * i; cnt.set(o, (cnt.get(o) || 0) + 1); } });
  let mode = NaN, mc = 0;
  cnt.forEach((c, o) => { if (c > mc) { mc = c; mode = o; } });
  if (mc >= Math.max(3, Math.ceil(recs.length * 0.6))) {
    return recs.map((r, i) => {
      if (d[i] - dir * i === mode) return r;
      const want = dayStr(mode + dir * i), raw = r.raw.replace(/\D/g, ''), w = want.replace(/\D/g, '');
      if (raw.length >= 3 && (w.startsWith(raw) || w.slice(4).startsWith(raw))) return { ...r, date: want };
      return { ...r, bad: true };
    });
  }
  // 가장 긴 한 방향 차례(줄 수 적음 — 30줄 안팎)
  const len = d.map(() => 1), prev = d.map(() => -1);
  for (let i = 0; i < d.length; i++) {
    if (!Number.isFinite(d[i])) { len[i] = 0; continue; }
    for (let j = 0; j < i; j++) if (Number.isFinite(d[j]) && (d[i] - d[j]) * dir > 0 && len[j] + 1 > len[i]) { len[i] = len[j] + 1; prev[i] = j; }
  }
  let end = 0;
  len.forEach((l, i) => { if (l > len[end]) end = i; });
  const keep = new Set<number>();
  for (let i = end; i >= 0 && len[i] > 0; i = prev[i]) keep.add(i);
  return recs.map((r, i) => (keep.has(i) ? r : { ...r, bad: true }));
}
export function parseOcrTaxBase(lines: OcrLineIn[], stock: { code: string; name: string } | null, today: string): { bases: OcrTaxBase[]; exs: OcrTaxBase[]; header: boolean; titleOk: boolean } {
  const bases: OcrTaxBase[] = [], exs: OcrTaxBase[] = [];
  let cols: { xc: number; c: TCol }[] = [];
  let titleOk = !stock;
  let recs: { date: string; raw: string; conf: number; tax?: Tok; ex?: Tok; bad?: boolean }[] = [];
  for (const row of ocrRows(lines || [])) {
    const toks = row.flatMap(toksOf);
    if (toks.some(k => /과표|과세표준/.test(k.t)) && toks.some(k => tcolOf(k.t) === 'tax' || tcolOf(k.t) === 'ex')) {
      cols = toks.filter(k => isWordy(k.t)).map(k => ({ xc: k.xc, c: tcolOf(k.t) }));
      if (!cols.some(c => c.c === 'tax') && cols.some(c => c.c === 'ex')) cols = cols.map(c => (c.c === 'guess' ? { ...c, c: 'tax' } : c));
      continue;
    }
    if (!cols.length) {
      if (stock && !titleOk && matchCand(row.map(l => l.text).join(' '), [stock])) titleOk = true;
      continue;
    }
    const dateTok = toks.find(k => DATE_RE.test(k.t));
    if (!dateTok) continue;
    const near = (k: Tok) => cols.reduce((b, c) => (Math.abs(c.xc - k.xc) < Math.abs(b.xc - k.xc) ? c : b)).c;
    const numOf = (c: TCol) => toks.find(k => k !== dateTok && NUM_RE.test(k.t.replace(/원$/, '')) && near(k) === c);
    recs.push({ date: normTradeDate(dateTok.t, today), raw: dateTok.t, conf: dateTok.conf, tax: numOf('tax'), ex: numOf('ex') });
  }
  recs = fixDateOrder(recs);
  for (const r of recs) {
    const push = (list: OcrTaxBase[], k: Tok | undefined) => {
      if (!k) return;
      const v = num(k.t);
      if (!(v > 0)) return;
      const flags: OcrFlag[] = [];
      const conf = Math.min(r.conf, k.conf);
      if (conf < OCR_LOWCONF) flags.push('lowconf');
      if (!r.date) flags.push('nodate');
      else if (r.bad) flags.push('dateorder');
      if (!titleOk) flags.push('noname');
      list.push({ date: r.date, rawDate: r.raw, taxBase: v, conf, flags });
    };
    push(bases, r.tax);
    push(exs, r.ex);
  }
  return { bases, exs, header: cols.length > 0, titleOk };
}
export const taxTradeLine = (t: OcrTrade) => `${t.date || t.rawDate || '?'} ${t.side === 'buy' ? '매수' : '매도'} ${t.qty}주 ${t.price > 0 ? t.price : '?'}원`;
export const taxBaseLine = (b: OcrTaxBase) => `${b.date || b.rawDate || '?'} 과표 ${b.taxBase}`;
export interface OcrTaxRead {
  okText: string; okN: number; checkText: string; checks: { line: string; why: string }[]; other: number; holdings: number;
  exs: { date: string; value: number }[]; otherScreens: number;
}
export function ocrTaxRead(perPhoto: OcrLineIn[][], stock: { code: string; name: string }, today: string, merge: 'once' | 'all' = 'once'): OcrTaxRead {
  const cand = { code: stock.code, name: stock.name || stock.code };
  const lists: OcrTrade[][] = [];
  const bases: OcrTaxBase[] = [], exs: OcrTaxBase[] = [];
  let other = 0, holdings = 0, otherScreens = 0;
  for (const lines of perPhoto) {
    if (classifyOcr(lines) === 'holdings') { holdings++; continue; }
    const mine: OcrTrade[] = [];
    for (const t of parseOcrTrades(lines, [cand], today).trades) {
      if (t.code === stock.code) mine.push(t);
      else if (normName(t.name).length >= 2) other++;
      else mine.push(t.flags.includes('noname') ? t : { ...t, flags: [...t.flags, 'noname'] });
    }
    lists.push(mine);
    const tb = parseOcrTaxBase(lines, cand, today);
    // 화면 위 종목 이름이 이 종목과 다르면(다른 종목의 과세 화면) 그 사진의 과표는 통째로 뺀다 — 확인 줄로도 넣지 않는다.
    if (!tb.titleOk && (tb.bases.length || tb.exs.length)) { otherScreens++; continue; }
    const add = (to: OcrTaxBase[], from: OcrTaxBase[]) => { const seen = new Set(to.map(b => b.date || b.rawDate)); for (const b of from) if (!seen.has(b.date || b.rawDate)) to.push(b); };
    add(bases, tb.bases);
    add(exs, tb.exs);
  }
  const trades = mergeOcrPhotos(lists, merge);
  const okT = trades.filter(t => t.flags.length === 0), badT = trades.filter(t => t.flags.length > 0);
  const okB = bases.filter(b => b.flags.length === 0), badB = bases.filter(b => b.flags.length > 0);
  const okE = exs.filter(b => b.flags.length === 0), badE = exs.filter(b => b.flags.length > 0);
  const why = (fs: OcrFlag[]) => fs.map(f => OCR_FLAG_TEXT[f]).join(' · ');
  const checks = [
    ...badT.map(t => ({ line: taxTradeLine(t), why: why(t.flags) })),
    ...badB.map(b => ({ line: taxBaseLine(b), why: why(b.flags) })),
    ...badE.map(b => ({ line: `${b.date || b.rawDate || '?'} 배당 과표 ${b.taxBase}`, why: why(b.flags) + ' — 그 달 「배당 과표」 칸에 직접 넣어 주세요' })),
  ];
  return {
    okText: [...okT.map(taxTradeLine), ...okB.map(taxBaseLine)].join('\n'),
    okN: okT.length + okB.length + okE.length,
    // ⚠️ 배당 과표 줄은 붙여넣기 칸에 넣지 않는다 — `… 과표 N`으로 읽혀 그날 매매 행의 과표기준가에 들어간다.
    checkText: [...badT.map(taxTradeLine), ...badB.map(taxBaseLine)].join('\n'),
    checks, other, holdings, otherScreens,
    exs: okE.map(b => ({ date: b.date, value: b.taxBase })),
  };
}

// ── 예수금 화면(키움 해외 「예수금」: 「원화예수금 12원」 줄 · 두 줄 머리줄 표 — 통화 | 외화예수금 | 인출가능금 / 외화기타대여금 | 외화 주문가능금액 | 외화 연체이자) ──
// 원화 = 「원화예수금」 낱말 오른쪽 숫자 · 달러 = **외화 주문가능금액**(사용자 확정 2026-12-04 — 「예수금에 적용돼야 되는 금액은 매입 가능 금액」:
//   외화예수금 $1,823.32 · 주문가능금액 $1,533.66 사진에서 1,823.32가 들어가던 것). 통화마다 두 줄 — 미국달러 줄(외화예수금·인출가능금)
//   아래 둘째 줄(기타대여금·주문가능금액·연체이자)에서, 둘째 머리줄 「외화 주문가능금액」 칸에 가장 가까운 숫자. 외화예수금·주문가능금액은
//   **같은 가로 칸**이라 가로 자리로는 못 가른다 — 머리줄 두 줄의 높이 차이만큼 미국달러 줄 아래의 숫자를 본다.
//   주문가능금액 칸을 못 찾으면(잘린 사진) 미국달러 줄의 외화예수금 — usdLabel 로 어느 값인지 화면에 알린다.
// 미래에셋(사용자 사진 2026-12-02): 「계좌 예수금 상세」 창(출금가능금액 · D현금성자산 · +예수금 · D+1/D+2 추정현금성자산) ·
//   퇴직연금 창(현금성자산 · 매수가능금액) · 주문 화면(매수가능금액 · 디폴트증거금). 값 = 이름표와 같은 줄 오른쪽 숫자.
//   ⚠️ 원칙(사용자 확정 2026-12-11): 「캡처하는 사진마다 예수금 = 투자 가능 금액 · 「계좌 예수금 상세」 창은 D+2 추정현금성자산이 예수금」.
//   ⚠️ 남은 예수금 차례(CASH_RANK) — 사용자 확정: 「퇴직연금은 매수가능금액이 총 남아 있는 예수금」.
//   연금저축처럼 매수가능금액이 없는 창은 D+2 추정현금성자산(사용자 확정 2026-12-11 · 오늘 산 주식의 결제까지 뺀 돈 — 사진의 보유 수량은 이미
//   산 뒤라 +예수금을 쓰면 같은 돈을 두 번 센다) → D+1 → 출금가능금액 → 예수금 → 현금성자산.
//   ⚠️ 「미래에셋증권현금성자산」 카드(연금계좌현황)는 이름표가 다르다 — 예수금으로 쓰지 않는다(퇴직연금 규칙).
const CASH_RANK: [RegExp, string][] = [
  [/^매수가능(금액)?$/, '매수가능금액'],
  [/^주문가능금액$/, '주문가능금액'],
  [/^D\+2추정현금성자산$/, 'D+2 추정현금성자산'],
  [/^D\+1추정현금성자산$/, 'D+1 추정현금성자산'],
  [/^출금가능(금액)?$/, '출금가능금액'],
  [/^예수금$/, '예수금'],
  [/^D?현금성자산$/, '현금성자산'],
];
const cashLabel = (t: string) => t.replace(/[\s·:]/g, '').replace(/^[+＋]/, '');
export interface OcrCash { krw: number | null; usd: number | null; conf: number; label?: string; usdLabel?: string; popup?: boolean }
const ORD_HDR = /^외화주문가능(금액|금)?$/;
export function parseOcrCash(lines: OcrLineIn[]): OcrCash | null {
  let krw: number | null = null, usd: number | null = null, kConf = 1, uConf = 1;
  // 「계좌 예수금 상세」 창 — 뒤에 흐리게 깔린 잔고 표를 보유 종목으로 읽지 않게 알린다(퇴직연금 사진)
  const popup = (lines || []).some(l => /예수금상세/.test(String(l.text).replace(/\s/g, '')));
  let best: { r: number; v: number; conf: number; label: string } | null = null;
  const isN = (t: string) => NUM_RE.test(t.replace(/[원$]/g, ''));
  // 키움 해외 표: hA = 「외화예수금」 머리줄(첫째) · hB = 「외화 주문가능금액」 머리줄(둘째) · uY = 미국달러 줄 높이
  let hA: { x: number; y: number } | null = null, hB: { x: number; y: number } | null = null, uY = -1;
  const nums: { t: string; xc: number; y: number; conf: number }[] = [];
  for (const row of ocrRows(lines || [])) {
    const toks = row.flatMap(toksOf);
    const w = (k: Tok) => k.t.replace(/\s/g, '');
    const ry = row.reduce((a, l) => a + (l.y0 + l.y1) / 2, 0) / row.length;
    const hasN = toks.some(k => isN(k.t));
    toks.forEach(k => { if (isN(k.t)) nums.push({ t: k.t, xc: k.xc, y: ry, conf: k.conf }); });
    const ki = toks.findIndex(k => w(k) === '원화예수금');
    if (ki >= 0) {
      const n = toks.slice(ki + 1).find(k => isN(k.t));
      if (n && krw == null) { krw = num(n.t.replace(/[원$]/g, '')); kConf = Math.min(kConf, n.conf); }
      continue;
    }
    // 미래에셋 — 이름표 오른쪽 숫자(같은 줄). 차례가 앞선 이름표가 이긴다.
    // 이름표가 띄어 읽혀 낱말 둘·셋으로 나뉜 것(「D+2 추정현금성자산」·「매수가능 금액」 — 사용자 사진 2026-12-11: 같은 창이 붙어 읽히던 사진과 달리
    // 띄어 읽혀 D+2 를 못 알아보고 D+1 값 2,004,945를 잡았다)도 이어 붙여 본다 — 숫자 낱말은 잇지 않는다.
    for (let i = 0; i < toks.length; i++) {
      let lab = '';
      for (let j = i; j < Math.min(toks.length, i + 3) && !isN(toks[j].t); j++) {
        lab += cashLabel(toks[j].t);
        const r = CASH_RANK.findIndex(([re]) => re.test(lab));
        if (r < 0 || (best && best.r <= r)) continue;
        const n = toks.slice(j + 1).find(k => isN(k.t));
        if (n) best = { r, v: num(n.t.replace(/[원$]/g, '')), conf: n.conf, label: CASH_RANK[r][1] };
      }
    }
    if (!hasN && !hB) {
      // 「외화 주문가능금액」 — 한 글줄(빈칸으로 두 낱말)이거나 글줄이 붙어 「외화」·「주문가능금액」 낱말로 나뉜 것
      const whole = row.find(l => ORD_HDR.test(l.text.replace(/\s/g, '')));
      if (whole) hB = { x: (whole.x0 + whole.x1) / 2, y: ry };
      else {
        const i = toks.findIndex((k, j) => ORD_HDR.test(w(k)) || (j > 0 && /^주문가능(금액|금)?$/.test(w(k)) && w(toks[j - 1]) === '외화'));
        if (i >= 0) {
          const a = ORD_HDR.test(w(toks[i])) ? toks[i] : toks[i - 1], b = toks[i];
          hB = { x: a === b ? b.xc : (a.xc * w(a).length + b.xc * w(b).length) / (w(a).length + w(b).length), y: ry };
        }
      }
    }
    const hx = toks.find(k => w(k) === '외화예수금');
    if (hx && !hasN) { hA = { x: hx.xc, y: ry }; continue; }
    if (hA && usd == null && toks.some(k => /^(미국달러|USD|달러)$/.test(w(k)))) {
      const ax = hA.x;
      const n = toks.filter(k => isN(k.t)).reduce((b: Tok | null, k) => (!b || Math.abs(k.xc - ax) < Math.abs(b.xc - ax) ? k : b), null);
      if (n) { usd = num(n.t.replace(/[원$]/g, '')); uConf = n.conf; uY = ry; }
    }
  }
  let usdLabel = usd != null ? '외화예수금' : '';
  if (uY >= 0 && hA && hB && hB.y > hA.y) {
    const d = hB.y - hA.y, ty = uY + d, bx = hB.x;
    const n = nums.filter(k => k.y > uY + 0.3 * d && Math.abs(k.y - ty) < 0.6 * d && Math.abs(k.xc - bx) < 0.15)
      .reduce((b: typeof nums[number] | null, k) => (!b || Math.abs(k.xc - bx) < Math.abs(b.xc - bx) ? k : b), null);
    if (n) { usd = num(n.t.replace(/[원$]/g, '')); uConf = n.conf; usdLabel = '외화 주문가능금액'; }
  }
  let label = krw != null ? '원화예수금' : '';
  // 키움 「환전하기」 화면(사용자 사진 2026-12-08 — 키움 새 화면: 「환전가능금액을 계좌의 예수금으로 · 이 화면이 들어가면 예수금으로 반영」):
  //   한국 KRW 칸 「환전가능금액 10원」 = 원화 예수금 · 미국 USD 칸 「잔고 497.26달러」 = 달러 예수금. 위아래를 바꾼 화면(USD → KRW)은
  //   USD 칸이 환전가능금액·KRW 칸이 잔고라 통화는 숫자 꼬리(원·달러·$)로, 꼬리가 없으면 바로 위 통화 줄(한국 KRW·미국 USD)로 가린다.
  //   「환전가능」 글이 있는 화면에서만 — 「적용환율 1,322.13」·「환율우대 95%」는 이름표가 달라 읽지 않는다.
  if ((lines || []).some(l => /환전가능/.test(String(l.text).replace(/\s/g, '')))) {
    const FX_RE = /^(환전가능(?:금액|금)?|잔고)[:：]?([+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?|[+-]?\d+(?:\.\d+)?)(원|달러|\$|USD)?$/i;
    let cur = '';
    for (const row of ocrRows(lines || [])) {
      const toks = row.flatMap(toksOf);
      const whole = toks.map(k => k.t).join('');
      if (/KRW|한국/i.test(whole)) cur = 'krw';
      else if (/USD|미국/i.test(whole)) cur = 'usd';
      for (let i = 0; i < toks.length; i++) {
        const m = (toks[i].t + (toks[i + 1] ? toks[i + 1].t : '')).replace(/\s/g, '').match(FX_RE) || toks[i].t.replace(/\s/g, '').match(FX_RE);
        if (!m) continue;
        const v = num(m[2]);
        const c = m[3] ? (m[3] === '원' ? 'krw' : 'usd') : cur;
        const conf = Math.min(toks[i].conf, toks[i + 1] ? toks[i + 1].conf : 1);
        const lab = m[1].startsWith('환전') ? '환전가능금액' : '잔고';
        if (!Number.isFinite(v) || v < 0 || !c) break;
        if (c === 'krw' && krw == null) { krw = v; kConf = Math.min(kConf, conf); label = lab; }
        if (c === 'usd' && usd == null) { usd = v; uConf = conf; usdLabel = `달러 ${lab}`; }
        break;
      }
    }
  }
  if (krw == null && best && Number.isFinite(best.v) && best.v >= 0) { krw = best.v; kConf = Math.min(kConf, best.conf); label = best.label; }
  const conf = Math.min(krw != null ? kConf : 1, usd != null ? uConf : 1);
  return krw == null && usd == null ? null : { krw, usd, conf, ...(label ? { label } : {}), ...(usdLabel ? { usdLabel } : {}), ...(popup ? { popup } : {}) };
}

// ── 거래내역 「분배금 입금」 줄(사용자 요청 2026-12-02 — 「거래내역에서 분배금 입금 문구가 있으면 그 종목에 입금 날짜·세금·세후 금액」) ──
// 미래에셋 거래내역(두 줄 머리줄): 거래일자/거래종류 · 종목명/세금+수수료 · 거래금액/예수금잔액(옆으로 넘기면 거래수량/단가 · 입출금액).
//   한 거래 = 날짜 줄 + 그 아래 거래종류 줄(「ETF/상장클래스 분배금입」). 종목명은 두 줄로 잘려 날짜보다 위에서 시작한다
//   (「삼성 KODEX 반도」/「체타겟위클리커…」) → 다른 글줄은 **가장 가까운 거래(날짜·종류 줄 가운데)**에 붙인다.
//   거래금액 = 세전(예: 61,800) · 세금+수수료 = 세금(빈칸 = 0원 — 비과세) · 세후 = 거래금액 − 세금(= 그 줄 입출금액 60,060).
//   ⚠️ 종목명 칸이 없는 화면(옆으로 넘긴 둘째·셋째 화면)은 종목을 알 수 없다 → rows 없이 nameCol:false.
export interface OcrDivRow { date: string; name: string; gross: number | null; tax: number; net: number | null; conf: number; kind: string; code?: string }
const DIV_KIND = /분배|배당/;
const DIV_NOT = /출금|취소|정정|재투자/;
export function parseOcrDividends(lines: OcrLineIn[]): { rows: OcrDivRow[]; header: boolean; nameCol: boolean } {
  const ls = (lines || []).filter(l => l && typeof l.text === 'string' && l.text.trim());
  const nz = (t: string) => t.replace(/\s/g, '');
  const xc = (l: OcrLineIn) => (l.x0 + l.x1) / 2, yc = (l: OcrLineIn) => (l.y0 + l.y1) / 2, hh = (l: OcrLineIn) => l.y1 - l.y0;
  const find = (re: RegExp) => ls.find(l => re.test(nz(l.text)));
  const hDate = find(/^거래(일자|일)$/), hKind = find(/^거래종류$|^적요(명)?$/);
  const hName = find(/^종목(명)?$/), hTax = find(/^(세금\+?수수료|제세금|세금|세금\/수수료)$/);
  const hAmt = find(/^거래금액$/), hIo = find(/^입출금액$/);
  const heads = [hDate, hKind, hName, hTax, hAmt, hIo].filter(Boolean) as OcrLineIn[];
  if (!(hDate || hKind) || !(hAmt || hIo)) return { rows: [], header: false, nameCol: false };
  const top = Math.max(...heads.map(l => l.y1));
  const nameL = hName || hTax;
  if (!nameL) return { rows: [], header: true, nameCol: false };
  const x1c = xc((hDate || hKind) as OcrLineIn), x2c = xc(nameL), x3c = xc((hAmt || hIo) as OcrLineIn);
  const b1 = (x1c + x2c) / 2, b2 = (x2c + x3c) / 2;
  const body = ls.filter(l => l.y0 > top - 0.002 && !heads.includes(l));
  const DATE = /^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/;
  const dates = body.filter(l => xc(l) < b1 && DATE.test(nz(l.text))).sort((a, b) => yc(a) - yc(b));
  const recs = dates.map(d => {
    const kind = body.find(l => l !== d && xc(l) < b1 && !DATE.test(nz(l.text)) && yc(l) > yc(d) && yc(l) - yc(d) < 2.2 * hh(d));
    const m = nz(d.text).match(DATE) as RegExpMatchArray;
    const date = `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
    return { d, kind, date, y: kind ? (yc(d) + yc(kind)) / 2 : yc(d) + 0.6 * hh(d), cells: [] as OcrLineIn[] };
  });
  if (!recs.length) return { rows: [], header: true, nameCol: true };
  const used = new Set<OcrLineIn>(recs.flatMap(r => (r.kind ? [r.d, r.kind] : [r.d])));
  for (const l of body) {
    if (used.has(l) || xc(l) < b1) continue;
    let best: typeof recs[number] | null = null;
    for (const r of recs) if (!best || Math.abs(yc(l) - r.y) < Math.abs(yc(l) - best.y)) best = r;
    if (best && Math.abs(yc(l) - best.y) < 3.2 * hh(best.d)) best.cells.push(l);
  }
  const isN = (t: string) => NUM_RE.test(nz(t).replace(/원$/, ''));
  const rows: OcrDivRow[] = [];
  for (const r of recs) {
    const kind = r.kind ? r.kind.text.trim() : '';
    if (!DIV_KIND.test(kind) || DIV_NOT.test(kind)) continue;
    const c2 = r.cells.filter(l => xc(l) < b2).sort((a, b) => yc(a) - yc(b));
    const c3 = r.cells.filter(l => xc(l) >= b2 && isN(l.text)).sort((a, b) => yc(a) - yc(b));
    const name = c2.filter(l => !isN(l.text)).map(l => l.text.trim()).join('').replace(/(…|\.{2,})$/, '').trim();
    const taxL = c2.find(l => isN(l.text));
    const tax = taxL ? num(nz(taxL.text)) : 0;
    const first = c3.length ? num(nz(c3[0].text)) : null;
    const gross = hAmt ? first : null;
    const net = hAmt ? (gross != null ? gross - tax : null) : first;
    const conf = Math.min(r.d.conf, r.kind ? r.kind.conf : 1, ...r.cells.map(l => l.conf));
    rows.push({ date: r.date, name, gross, tax: Number.isFinite(tax) ? tax : 0, net, conf, kind });
  }
  return { rows, header: true, nameCol: !!hName };
}

// ── 미래에셋 「권리 입금 안내」 알림톡(카카오톡 · 사용자 요청 2026-12-17 「이 사진을 넣어도 분배금 실입금액과 과세 금액이 적용」) ──
// 「- 종목명 : A0177R0 미래에셋 TIGER 반도체TOP10커버드콜액티브증권상장지수투자신탁(주식-파생형)」(여러 줄로 잘림) ·
// 「- 배정금액(세전) : 1,273,216원」 · 「- 소득세 : 41,480원」 · 「- 지방소득세 : 4,140원」 · 「- 세후금액 : 1,227,596원」.
// 세금 = 소득세 + 지방소득세 · 세후가 없으면 세전 − 세금. 날짜는 글에 없다(있으면 읽는다) → date '' (부르는 쪽이 사진 찍은 날로).
// 종목코드(A + 6자리)가 있으면 code — 이름보다 먼저 맞춘다(decideDivCand).
export function parseOcrDivNotice(lines: OcrLineIn[]): OcrDivRow[] {
  const ls = (lines || []).filter(l => l && typeof l.text === 'string' && l.text.trim())
    .slice().sort((a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2 || a.x0 - b.x0);
  const nz = (t: string) => t.replace(/\s/g, '').replace(/[–—]/g, '-');
  const all = ls.map(l => nz(l.text)).join('');
  if (!/(분배금|배당금|권리)입금/.test(all) || !/세후금액|배정금액/.test(all)) return [];
  const amt = (t: string, re: RegExp) => { const m = t.match(re); return m ? num(m[1]) : null; };
  const rows: OcrDivRow[] = [];
  const starts = ls.map((l, i) => (/종목명[:：]/.test(nz(l.text)) ? i : -1)).filter(i => i >= 0);
  starts.forEach((st, si) => {
    const end = si + 1 < starts.length ? starts[si + 1] : ls.length;
    const seg = ls.slice(st, end);
    let name = nz(seg[0].text).split(/종목명[:：]/)[1] || '';
    let conf = seg[0].conf;
    for (let k = 1; k < seg.length; k++) {
      const t = nz(seg[k].text);
      if (/^[■□▪●•\-·*]|[:：]|입금내역/.test(t)) break;
      name += t; conf = Math.min(conf, seg[k].conf);
    }
    let code: string | undefined;
    const cm = name.match(/^A?([0-9O][0-9A-Z]{5})(?=[가-힣A-Za-z])/);
    if (cm) { code = cm[1]; name = name.slice(cm[0].length); }
    name = name.replace(/(증권|부동산)?(자?투자신탁|상장지수).*$/, '').replace(/\(.*$/, '').trim();
    const body = seg.map(l => nz(l.text).replace(/^[-·•*]+/, ''));
    const pick = (re: RegExp) => { for (const t of body) { const v = amt(t, re); if (v != null) return v; } return null; };
    const N = '([0-9][0-9,]*)원?';
    const gross = pick(new RegExp(`^배정금액(?:\\(?세전\\)?)?[:：]${N}`));
    const inc = pick(new RegExp(`^소득세[:：]${N}`)) || 0;
    const loc = pick(new RegExp(`^지방소득세[:：]${N}`)) || 0;
    let net = pick(new RegExp(`^세후금액[:：]${N}`));
    const tax = inc + loc;
    if (net == null && gross != null) net = gross - tax;
    const dm = body.join('').match(/(20\d{2})[./-](\d{1,2})[./-](\d{1,2})/);
    const date = dm ? `${dm[1]}-${dm[2].padStart(2, '0')}-${dm[3].padStart(2, '0')}` : '';
    if (net == null || !name) return;
    rows.push({ date, name, gross, tax, net, conf: Math.min(conf, ...seg.map(l => l.conf)), kind: '권리입금', ...(code ? { code } : {}) });
  });
  return rows;
}

// 거래내역 종목명 → 이 계좌 종목. 증권사 화면은 운용사 이름을 앞에 붙이고(「KB RISE …」「삼성 KODEX …」「신한 SOL …」), 운용사는 상표를 바꾼다
//   (KBSTAR→RISE · TIMEFOLIO→TIME …) — 운용사·상표 표(src/etfBrand.ts)로 같은 종목을 찾는다(사용자 요청 2026-12-03).
//   ⚠️ 붙어 읽힌 「KBSTAR」처럼 상표 자체가 운용사 이름으로 시작하는 경우를 망치지 않게, 떼는 것은 빈칸 뒤 또는 알려진 상표 앞일 때뿐.
export const stripIssuer = (name: string): string => stripEtfIssuer(name);
//   거래내역 칸이 좁아 이름이 잘린다(「KODEX 반도체타겟위클리커…」) → 잘린 이름으로 **시작하는** 종목이 하나면 그것이 먼저
//   (「이름이 들어 있음」만 보면 더 짧은 「KODEX 반도체」가 이긴다). 그다음 글자 인식 실수(「미국AI」→「미국Al」)를 I·l 구분 없이 한 번 더.
export function matchDivName<T extends { code: string; name: string }>(name: string, cands: T[]): T | null {
  const raw = String(name || '').trim();
  if (normName(raw).length >= 4) {
    for (const loose of [false, true]) {
      const eq = cands.filter(c => nameEq(raw, c.name, loose));
      if (eq.length === 1) return eq[0];
      const head = cands.filter(c => nameStarts(c.name, raw, 4, loose));
      if (head.length === 1) return head[0];
    }
  }
  const s = stripIssuer(raw);
  return ((s !== raw ? matchCand(s, cands, false) : null) || matchCand(raw, cands, false)) as T | null;
}

// 사진 줄 → 넣을 계획. exYmOf(pid, code, date) = 표가 그 지급일 칸에 쓰는 저장 키(배당락월 — DividendSummaryTable의 지급월 칸과 같은 셈).
// cur(pid, code, exYm) = 지금 저장값(세후 · 세금 — 없으면 null). year = 보고 있는 해(다른 해 지급분은 넣지 않는다 — 지난 해는 읽기 전용).
// expect(pid, code, date) = 표의 그 지급월 예상 세전 분배금(공시 주당 분배금 × 수량 — 모르면 null).
// 같은 날·같은 종목·같은 세전 금액은 한 번(겹쳐 찍은 사진) · 같은 칸에 두 줄이면 더한다.
// 종목 찾기 차례(사용자 요청 2026-12-03 — 「분배금은 계좌에 있는 종목에서만 나온다 · 글자가 대부분 같으면 그 종목 · 애매하면 넣을지 고르게」):
//   ① 같은 이름·잘린 이름(matchDivName) ② 전에 사용자가 고른 사진 이름(learnedPhotoCode) ③ 글자가 대부분 같음(nameLike ≥ 0.75 · 둘째와 0.15 넘게 앞섬)
//   ④ 비슷한 이름 가운데 예상 분배금과 세전 금액이 맞는 종목이 하나(how 'amt') ⑤ 그 밖에 비슷한 종목이 있으면 「pick」(화면이 고르게) ⑥ 없으면 nomatch(화면이 모든 종목에서 고르게).
export type DivHow = 'name' | 'learn' | 'like' | 'amt' | 'pick';
export interface DivCand { pid: string; code: string; name: string; acct?: string }
export interface DivPick extends DivCand { score: number; amt: boolean }
export interface DivPlanRow { date: string; name: string; gross: number | null; tax: number; net: number | null; status: 'set' | 'same' | 'pick' | 'nomatch' | 'year' | 'bad' | 'merged'; pid?: string; code?: string; holdName?: string; exYm?: string; before?: { amt: number | null; tax: number | null }; how?: DivHow; picks?: DivPick[]; done?: boolean; into?: number }
export interface DivPlanOpts { year: number; exYmOf: (pid: string, code: string, date: string) => string | null; cur: (pid: string, code: string, exYm: string) => { amt: number | null; tax: number | null }; expect?: (pid: string, code: string, date: string) => number | null }
export const DIV_LIKE_AUTO = 0.75, DIV_LIKE_GAP = 0.15, DIV_LIKE_PICK = 0.4;
// 비슷한 순 — 같은 점수면 예상 분배금이 맞는 종목 먼저
export function rankDivCands(r: { date: string; name: string; gross: number | null }, cands: DivCand[], expect?: DivPlanOpts['expect']): DivPick[] {
  const amtOk = (c: DivCand) => {
    if (!expect || r.gross == null || !(r.gross > 0)) return false;
    const e = expect(c.pid, c.code, r.date);
    return e != null && e > 0 && Math.abs(e - r.gross) <= Math.max(1, r.gross * 0.005);
  };
  return (cands || []).map(c => ({ ...c, score: nameLike(r.name, c.name), amt: amtOk(c) }))
    .sort((a, b) => b.score - a.score || Number(b.amt) - Number(a.amt));
}
// 사진 한 줄의 종목 정하기 — { c, how } 또는 { picks }(고르기) 또는 null(비슷한 종목 없음)
export function decideDivCand(r: { date: string; name: string; gross: number | null; code?: string }, cands: DivCand[], expect?: DivPlanOpts['expect']): { c: DivCand; how: DivHow } | { picks: DivPick[] } | null {
  const cn = (x: any) => String(x || '').toUpperCase().replace(/O/g, '0');
  const byCode = r.code ? cands.filter(c => cn(c.code) === cn(r.code)) : [];
  if (byCode.length === 1) return { c: byCode[0], how: 'name' };
  const m = matchDivName(r.name, cands);
  if (m) return { c: m, how: 'name' };
  const lc = learnedPhotoCode(r.name);
  const lm = lc ? cands.filter(c => c.code === lc) : [];
  if (lm.length === 1) return { c: lm[0], how: 'learn' };
  const list = rankDivCands(r, cands, expect);
  const [top, second] = list;
  if (!top) return null;
  if (top.score >= DIV_LIKE_AUTO && (!second || top.score - second.score >= DIV_LIKE_GAP)) return { c: top, how: 'like' };
  const amt = list.filter(x => x.amt && x.score >= DIV_LIKE_PICK);
  if (amt.length === 1 && amt[0].score >= 0.5 && !list.some(x => x !== amt[0] && x.amt)) return { c: amt[0], how: 'amt' };
  const picks = list.filter(x => x.amt || x.score >= Math.max(DIV_LIKE_PICK, top.score - 0.25))
    .sort((a, b) => Number(b.amt) - Number(a.amt) || b.score - a.score).slice(0, 3);
  return picks.length ? { picks } : null;
}
// 한 줄을 종목 칸에 놓는다 — 같은 칸에 먼저 놓인 줄이 있으면 그 줄에 더한다(merged).
function placeDivRow(out: DivPlanRow[], i: number, c: DivCand, how: DivHow, opts: DivPlanOpts): void {
  const r = out[i];
  const base = { date: r.date, name: r.name, gross: r.gross, tax: r.tax, net: r.net };
  const who = { pid: c.pid, code: c.code, holdName: c.name, how };
  if (Number(r.date.slice(0, 4)) !== opts.year) { out[i] = { ...base, ...who, status: 'year' }; return; }
  const exYm = opts.exYmOf(c.pid, c.code, r.date);
  if (!exYm) { out[i] = { ...base, ...who, status: 'bad' }; return; }
  const j = out.findIndex((x, k) => k !== i && (x.status === 'set' || x.status === 'same') && x.pid === c.pid && x.code === c.code && x.exYm === exYm);
  if (j >= 0) {
    const p = out[j];
    out[j] = { ...p, status: 'set', gross: (p.gross || 0) + (r.gross || 0), tax: p.tax + r.tax, net: (p.net || 0) + (r.net as number) };
    out[i] = { ...base, ...who, exYm, status: 'merged', into: j };
    return;
  }
  out[i] = { ...base, ...who, exYm, status: 'set', before: opts.cur(c.pid, c.code, exYm) };
}
const sameDiv = (r: DivPlanRow) => {
  const b = r.before || { amt: null, tax: null };
  return b.amt != null && Math.round(b.amt) === Math.round(r.net as number) && b.tax != null && Math.round(b.tax) === Math.round(r.tax);
};
export function planDivPhoto(rows: OcrDivRow[], cands: DivCand[], opts: DivPlanOpts): DivPlanRow[] {
  const seen = new Set<string>();
  const out: DivPlanRow[] = [];
  for (const r of rows || []) {
    const key = `${r.date}|${normName(stripIssuer(r.name))}|${r.gross}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const base = { date: r.date, name: r.name, gross: r.gross, tax: r.tax, net: r.net };
    if (r.net == null || !(r.net >= 0) || !r.name) { out.push({ ...base, status: 'bad' }); continue; }
    const d = decideDivCand(r, cands, opts.expect);
    out.push({ ...base, status: 'nomatch' });
    if (!d) continue;
    if ('picks' in d) { out[out.length - 1] = { ...base, status: 'pick', picks: d.picks }; continue; }
    placeDivRow(out, out.length - 1, d.c, d.how, opts);
  }
  for (const r of out) if (r.status === 'set' && sameDiv(r)) r.status = 'same';
  return out;
}
// 사용자가 고른 종목으로 i번째 줄을 놓는다(pick·nomatch 줄) — 새 계획. 이미 넣은 줄(done)에 더해지면 그 줄은 다시 넣어야 하므로 done을 지운다.
export function pickDivPlan(plan: DivPlanRow[], i: number, c: DivCand, opts: DivPlanOpts): DivPlanRow[] {
  const out = plan.map(r => ({ ...r }));
  const r = out[i];
  if (!r || !(r.status === 'pick' || r.status === 'nomatch') || r.net == null) return plan;
  placeDivRow(out, i, c, 'pick', opts);
  const t = out[i].status === 'merged' ? out[out[i].into as number] : out[i];
  if (t.status === 'set') { t.done = false; if (sameDiv(t)) t.status = 'same'; }
  return out;
}

// ── 해외 배당 상세(키움 「미국 배당내역 상세」 → 「배당내역 상세」 창, 사용자 요청 2026-12-08) ──
// 이름표(왼쪽) · 값(오른쪽)이 한 줄씩: 종목명 GPIQ · 배당금(세전) $21.31 · 배당금(세후) $18.11 · 원화배당금(세전) 30,886원 ·
//   원화배당금(세후) 26,248원 · 납부세액 $3.20 · 수수료 $0.00 · 원천징수세액 0원 · 통화 USD.
// 세금(원) = 원화 세전 − 원화 세후(원화가 없으면 납부세액 × 그 창의 환율 = 원화 세전 ÷ 달러 세전). 날짜는 창에 없다(있으면 읽는다 — 배당일·지급일·입금일).
// ok = 세전 − 납부세액 − 수수료 ≈ 세후(달러 1센트 안) — 숫자 하나를 잘못 읽으면 어긋난다.
export interface OcrUsDiv { date: string; name: string; grossUsd: number | null; netUsd: number | null; taxUsd: number | null; feeUsd: number; grossKrw: number | null; netKrw: number | null; taxKrw: number | null; conf: number; ok: boolean }
const US_DIV_LAB: [RegExp, string][] = [
  [/^종목(명|코드)?$/, 'name'],
  [/^원화배당금\(?세전\)?$/, 'grossKrw'],
  [/^원화배당금\(?세후\)?$/, 'netKrw'],
  [/^배당금\(?세전\)?$/, 'grossUsd'],
  [/^배당금\(?세후\)?$/, 'netUsd'],
  [/^(납부세액|외국납부세액|현지세금|세금)$/, 'taxUsd'],
  [/^수수료$/, 'feeUsd'],
  [/^(배당|지급|입금|결제)(일|일자)$/, 'date'],
];
export function parseOcrUsDividends(lines: OcrLineIn[]): { rows: OcrUsDiv[] } {
  const v: Record<string, { t: string; conf: number }> = {};
  for (const row of ocrRows((lines || []).filter(l => l && typeof l.text === 'string' && l.text.trim()))) {
    if (row.length < 2) continue;
    const lab = row[0].text.replace(/\s/g, '');
    const hit = US_DIV_LAB.find(([re]) => re.test(lab));
    if (!hit || v[hit[1]]) continue;
    const last = row[row.length - 1];
    v[hit[1]] = { t: last.text.trim(), conf: Math.min(row[0].conf, last.conf) };
  }
  if (!v.grossUsd && !v.netUsd) return { rows: [] };
  const money = (k: string) => {
    if (!v[k]) return null;
    const s = v[k].t.replace(/[$원\s]/g, '').replace(/^US\$?/i, '');
    return NUM_RE.test(s) ? num(s) : null;
  };
  const name = v.name ? v.name.t.replace(/[>›〉»\s]+$/g, '').replace(/^[<‹〈«\s]+/g, '').trim() : '';
  if (!name) return { rows: [] };
  const grossUsd = money('grossUsd'), netUsd = money('netUsd'), taxUsd = money('taxUsd'), feeUsd = money('feeUsd') || 0;
  const grossKrw = money('grossKrw'), netKrw = money('netKrw');
  let taxKrw: number | null = null;
  if (grossKrw != null && netKrw != null && grossKrw >= netKrw) taxKrw = Math.round(grossKrw - netKrw);
  else if (taxUsd != null && grossKrw != null && grossUsd) taxKrw = Math.round(taxUsd * grossKrw / grossUsd);
  const d = v.date ? normTradeDate(v.date.t.replace(/\s/g, ''), '') : '';
  const ok = grossUsd != null && netUsd != null && Math.abs(grossUsd - (taxUsd || 0) - feeUsd - netUsd) <= 0.011;
  const conf = Math.min(...Object.values(v).map(x => x.conf));
  return { rows: [{ date: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '', name, grossUsd, netUsd, taxUsd, feeUsd, grossKrw, netKrw, taxKrw, conf, ok }] };
}

// ── 해외 배당 표(키움 「배당내역」 → 아래 「해외배당」 탭, 사용자 요청 2026-12-08) ──
// 표가 화면보다 넓어 옆으로 넘겨 여러 장으로 찍는다 — 사진마다 칸이 다르다: ① 입금일·종목명·배당금(세전)·배당금(세후)
//   ② 입금일·원화배당금(세전)·원화배당금(세후) ③ 입금일·납부세액·수수료·원천징수세액. 숫자는 머리줄 칸의 가로 자리로 붙인다
//   (화면 끝에 잘려 읽힌 머리 「납부게」는 모르는 칸 — 그 아래의 잘린 숫자 「18」은 버린다).
// 종목 = 종목명 칸 → 없으면 위 「종목별」에 고른 종목(티커). 그 종목의 표가 한 줄이면 위 합계(세전·세후 USD)로 달러 칸을 채운다.
// 한 장은 조각(part) — 같은 묶음의 사진은 mergeUsDivParts가 종목·입금일·그날 몇째 줄로 한 줄로 합친다(planUsDivPhoto가 부른다).
export interface OcrUsDivPart { part: true; date: string; name: string; k: number; grossUsd: number | null; netUsd: number | null; taxUsd: number | null; feeUsd: number | null; grossKrw: number | null; netKrw: number | null; conf: number; shot?: string }
const US_TBL_HEAD: [RegExp, string][] = [
  [/^종목(명|코드)?$/, 'name'],
  [/^원화배당금\(?세전\)?$/, 'grossKrw'],
  [/^원화배당금\(?세후\)?$/, 'netKrw'],
  [/^배당금\(?세전\)?$/, 'grossUsd'],
  [/^배당금\(?세후\)?$/, 'netUsd'],
  [/^(납부세액|외국납부세액|현지세금)$/, 'taxUsd'],
  [/^수수료$/, 'feeUsd'],
  [/^(입금|지급|배당)(일|일자)$/, 'date'],
];
const US_TBL_DATE = /^\d{4}[./-]\d{1,2}[./-]\d{1,2}$/;
const US_TICKER = /^[A-Z][A-Z0-9.\-]{0,9}$/;
export function parseOcrUsDivTable(lines: OcrLineIn[]): { rows: OcrUsDivPart[]; header: boolean } {
  const ls = (lines || []).filter(l => l && typeof l.text === 'string' && l.text.trim());
  if (!ls.some(l => /USD|원화배당금/i.test(l.text))) return { rows: [], header: false };
  let head: { key: string | null; xc: number }[] | null = null;
  let headY = 0;
  for (const row of ocrRows(ls)) {
    const cols = row.map(l => {
      const s = l.text.replace(/\s/g, '');
      const h = US_TBL_HEAD.find(([re]) => re.test(s));
      return { key: h ? h[1] : null, xc: (l.x0 + l.x1) / 2, y1: l.y1 };
    });
    if (cols.some(c => c.key === 'date') && cols.some(c => c.key && c.key !== 'date' && c.key !== 'name')) {
      head = cols;
      headY = Math.max(...cols.map(c => c.y1));
      break;
    }
  }
  if (!head) return { rows: [], header: false };
  const sel = ls.find(l => l.text.replace(/\s/g, '') === '종목별');
  const ticker = sel ? (ls.filter(l => l.x0 > sel.x1 && l.y0 < sel.y1 && l.y1 > sel.y0).sort((a, b) => a.x0 - b.x0).map(l => l.text.trim()).find(t => US_TICKER.test(t)) || '') : '';
  const tot: Record<string, number> = {};
  for (const row of ocrRows(ls.filter(l => l.y1 <= headY))) {
    const ts = row.map(l => l.text.replace(/\s/g, ''));
    const key = ts.includes('세전') ? 'grossUsd' : ts.includes('세후') ? 'netUsd' : '';
    if (!key || tot[key] != null) continue;
    const m = ts.map(t => t.match(/^\$?([\d,]+(?:\.\d+)?)USD$/i)).find(Boolean);
    if (m && NUM_RE.test(m[1])) tot[key] = num(m[1]);
  }
  const dates = ls.filter(l => l.y0 >= headY - 0.005 && US_TBL_DATE.test(l.text.replace(/\s/g, ''))).sort((a, b) => a.y0 - b.y0);
  const seen: Record<string, number> = {};
  const rows: OcrUsDivPart[] = [];
  for (const dl of dates) {
    const date = normTradeDate(dl.text.replace(/\s/g, ''), '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const r: OcrUsDivPart = { part: true, date, name: '', k: seen[date] || 0, grossUsd: null, netUsd: null, taxUsd: null, feeUsd: null, grossKrw: null, netKrw: null, conf: dl.conf };
    seen[date] = r.k + 1;
    for (const l of ls) {
      const yc = (l.y0 + l.y1) / 2;
      if (l === dl || yc < dl.y0 || yc > dl.y1) continue;
      for (const tk of toksOf(l)) {
        let best: { key: string | null; xc: number } | null = null;
        for (const c of head) if (!best || Math.abs(c.xc - tk.xc) < Math.abs(best.xc - tk.xc)) best = c;
        if (!best || !best.key || best.key === 'date' || Math.abs(best.xc - tk.xc) > 0.3) continue;
        if (best.key === 'name') {
          if (!r.name) { r.name = tk.t.replace(/[>›〉»]+$/g, '').trim(); r.conf = Math.min(r.conf, tk.conf); }
          continue;
        }
        const s = tk.t.replace(/[$원\s]/g, '').replace(/USD$/i, '');
        if ((r as any)[best.key] != null || !NUM_RE.test(s)) continue;
        (r as any)[best.key] = num(s);
        r.conf = Math.min(r.conf, tk.conf);
      }
    }
    if (!r.name && ticker) r.name = ticker;
    rows.push(r);
  }
  // 고른 종목 하나 · 표 한 줄 = 위 합계가 그 줄(달러 칸이 없는 사진도 달러 세전·세후를 안다)
  if (ticker && rows.length === 1) {
    if (rows[0].grossUsd == null && tot.grossUsd != null) rows[0].grossUsd = tot.grossUsd;
    if (rows[0].netUsd == null && tot.netUsd != null) rows[0].netUsd = tot.netUsd;
  }
  return { rows, header: true };
}
// 같은 묶음의 조각을 한 줄로 — 이름 없는 조각은 같은 입금일·같은 차례의 이름 있는 조각의 종목. 조각이 아닌 줄(배당내역 상세 창)은 그대로.
// 세금(원) = 원화 세전 − 원화 세후 · ok = 세전 − 납부세액 − 수수료 ≈ 세후(1센트 안 — 납부세액을 찍지 않았으면 세후 ≤ 세전)
//   · 원화가 있으면 원화 세후 ≈ 달러 세후 × (원화 세전 ÷ 달러 세전)(센트 끝수만큼 + 2원 안 — 원화 숫자 하나를 잘못 읽으면 어긋난다).
export function mergeUsDivParts(rows: any[]): any[] {
  const list = (rows || []).filter(Boolean);
  const parts = list.filter(r => r.part).map(r => ({ ...r }));
  if (!parts.length) return list;
  const named = parts.filter(p => p.name);
  for (const p of parts) if (!p.name) { const m = named.find(q => q.date === p.date && q.k === p.k); if (m) p.name = m.name; }
  const FIELDS = ['grossUsd', 'netUsd', 'taxUsd', 'feeUsd', 'grossKrw', 'netKrw'];
  const groups = new Map<string, any>();
  for (const p of parts) {
    const key = `${String(p.name).toUpperCase().replace(/\s/g, '')}|${p.date}|${p.k}`;
    const g = groups.get(key);
    if (!g) { groups.set(key, { ...p }); continue; }
    for (const f of FIELDS) if (g[f] == null && p[f] != null) g[f] = p[f];
    g.conf = Math.min(g.conf, p.conf);
    if (!g.shot && p.shot) g.shot = p.shot;
  }
  const merged = [...groups.values()].map(g => {
    const feeUsd = g.feeUsd != null ? g.feeUsd : 0;
    let taxKrw: number | null = null;
    if (g.grossKrw != null && g.netKrw != null && g.grossKrw >= g.netKrw) taxKrw = Math.round(g.grossKrw - g.netKrw);
    else if (g.taxUsd != null && g.grossKrw != null && g.grossUsd) taxKrw = Math.round(g.taxUsd * g.grossKrw / g.grossUsd);
    let ok = !!g.name && g.grossUsd != null && g.netUsd != null;
    if (ok) ok = g.taxUsd != null ? Math.abs(g.grossUsd - g.taxUsd - feeUsd - g.netUsd) <= 0.011 : g.netUsd > 0 && g.netUsd <= g.grossUsd;
    if (ok && g.grossKrw != null && g.netKrw != null && g.grossUsd > 0) {
      const rate = g.grossKrw / g.grossUsd;
      ok = Math.abs(g.netKrw - g.netUsd * rate) <= rate * 0.011 + 2;
    }
    const out: any = { date: g.date, name: g.name, grossUsd: g.grossUsd, netUsd: g.netUsd, taxUsd: g.taxUsd, feeUsd, grossKrw: g.grossKrw, netKrw: g.netKrw, taxKrw, conf: g.conf, ok, table: true };
    if (g.shot) out.shot = g.shot;
    return out;
  });
  return [...list.filter(r => !r.part), ...merged];
}
