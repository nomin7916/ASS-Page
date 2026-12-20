// 휴대폰 화면(화면 폭과 상관없이 기본 — 2026-11-28) — 순수 로직·색·숫자 모양 (사용자 확정 2026-11-27, 미래에셋 MY자산 구조 참고 시안).
// ⚠️ import 0 — verify:mobile-view 가 직접 import한다.
// ⚠️ 휴대폰 화면은 '모양만' 다르다: 숫자는 PC와 같은 계산값(useIntegratedData·usePortfolioData)을 받아 그리기만 한다 —
//    여기서 평가액·원금·수익을 새로 계산하지 말 것(같은 날 PC와 휴대폰 숫자가 갈린다).
// ⚠️ 배경 고르기·PC 화면 보기는 이 기기의 브라우저 저장소 한 칸에만 둔다(Drive·STATE 금지 — 화면 모양 설정이라 계좌 데이터가 아니다).

export const MOBILE_QUERY = '(max-width: 767px)';
export const MOBILE_HTML_CLASS = 'mobile-view';
export const MOBILE_THEME_KEY = 'assPage:mobileTheme:v1';
export const MOBILE_PC_KEY = 'assPage:mobilePc:v1';
// 휴대폰 화면 덮개의 z — PIN 창(500)·사진 맞추기(1000)·확인 창(1000)·로딩(1100)보다 아래, PC 화면의 고정 헤더(30)·메뉴(100)보다 위.
export const MOBILE_Z = 250;

export type MobileThemePref = 'system' | 'black' | 'beige' | 'navy';
export type MobileThemeName = 'black' | 'beige' | 'navy';
export const MOBILE_THEME_PREFS: MobileThemePref[] = ['system', 'black', 'beige', 'navy'];

export const MOBILE_THEMES: Record<MobileThemeName, Record<string, string>> = {
  black: { bg: '#0B0B0C', card: '#1A1A1D', chip: '#1C1C1F', segOn: '#000000', line: '#232327', line2: '#3A3A40', head: '#141416', text: '#F4F4F5', sub: '#A1A1AA', up: '#FF5A5F', down: '#5B8DEF', sheet: '#1C1C1F', overlay: 'rgba(0,0,0,0.62)', pill: '#2A2A2E', selRow: '#26262A', hl: '#1F2633', scheme: 'dark' },
  beige: { bg: '#F5F0E6', card: '#FFFCF5', chip: '#EAE2D3', segOn: '#FFFCF5', line: '#E3DACA', line2: '#CFC4B0', head: '#EDE6D8', text: '#1F1B16', sub: '#625A4F', up: '#C01D26', down: '#1A56C4', sheet: '#FFFCF5', overlay: 'rgba(31,27,22,0.42)', pill: '#EAE2D3', selRow: '#F1EADD', hl: '#F6E7C4', scheme: 'light' },
  navy: { bg: '#0B1120', card: '#111A2E', chip: '#16213A', segOn: '#0B1120', line: '#1E2A3E', line2: '#33415C', head: '#0F172A', text: '#E5E7EB', sub: '#94A3B8', up: '#F87171', down: '#60A5FA', sheet: '#111A2E', overlay: 'rgba(0,0,0,0.6)', pill: '#1E293B', selRow: '#16213A', hl: '#1B2A4A', scheme: 'dark' },
};

export const MOBILE_THEME_OPTIONS: { key: MobileThemePref; label: string; swatch: string; isDefault?: boolean }[] = [
  { key: 'system', label: '시스템 연동', swatch: 'linear-gradient(135deg, #0B0B0C 50%, #F5F0E6 50%)', isDefault: true },
  { key: 'black', label: '블랙', swatch: '#0B0B0C' },
  { key: 'beige', label: '밝은 베이지', swatch: '#F5F0E6' },
  { key: 'navy', label: '남색', swatch: '#0B1120' },
];

export function normalizeThemePref(v: unknown): MobileThemePref {
  return (MOBILE_THEME_PREFS as string[]).includes(String(v)) ? (String(v) as MobileThemePref) : 'system';
}

export function readMobileTheme(storage: any): MobileThemePref {
  try { return normalizeThemePref(storage ? storage.getItem(MOBILE_THEME_KEY) : null); } catch { return 'system'; }
}

export function writeMobileTheme(storage: any, v: unknown): void {
  try {
    if (!storage) return;
    const p = normalizeThemePref(v);
    if (p === 'system') storage.removeItem(MOBILE_THEME_KEY); else storage.setItem(MOBILE_THEME_KEY, p);
  } catch { /* 저장소를 못 쓰는 창에서는 이번 탭에서만 유지 */ }
}

export function resolveMobileTheme(pref: unknown, sysDark: boolean): MobileThemeName {
  const p = normalizeThemePref(pref);
  if (p === 'system') return sysDark ? 'black' : 'beige';
  return p;
}

// 'PC 화면으로 보기'는 이 탭(세션)에서만 — 탭을 닫았다 열면 다시 휴대폰 화면.
export function readPcView(storage: any): boolean {
  try { return !!storage && storage.getItem(MOBILE_PC_KEY) === '1'; } catch { return false; }
}

export function writePcView(storage: any, on: boolean): void {
  try {
    if (!storage) return;
    if (on) storage.setItem(MOBILE_PC_KEY, '1'); else storage.removeItem(MOBILE_PC_KEY);
  } catch { /* 이번 화면에서만 유지 */ }
}

// 화면 폭과 상관없이 휴대폰 화면이 기본 — 'PC 화면으로 보기'를 고른 탭만 PC 화면(사용자 확정 2026-11-28).
export function isMobileViewOn(pcView: boolean): boolean {
  return !pcView;
}

// 종목 차트의 이동평균선 설정(사용자 영상 2026-12-03 — M-STOCK 「주가이동평균」 창: 켜기 · 기간 − n + · 굵기 · 색).
// 이 기기의 브라우저 저장소 한 칸(배경 고르기와 같은 규칙 — 화면 모양 설정이라 계좌 데이터가 아니다 · Drive·STATE 금지) · 기본값이면 칸을 지운다.
export const MOBILE_MA_KEY = 'assPage:mobileChartMa:v1';
export const MOBILE_MA_MIN = 1;
export const MOBILE_MA_MAX = 500;
export const MOBILE_MA_WIDTHS = [1, 2, 3];
// 선 색 — [어두운 배경, 밝은 배경] (처음 다섯 = 바꾸기 전 차트의 5·20·60·100·200 색)
export const MOBILE_MA_COLORS: [string, string][] = [
  ['#c4b5fd', '#7c3aed'], ['#93c5fd', '#2563eb'], ['#fdba74', '#ea580c'], ['#bef264', '#65a30d'], ['#f472b6', '#db2777'],
  ['#5eead4', '#0d9488'], ['#fde047', '#a16207'], ['#f87171', '#dc2626'], ['#67e8f9', '#0891b2'], ['#e4e4e7', '#52525b'],
];
export type MobileMaLine = { on: boolean; n: number; w: number; color: number };
export const MOBILE_MA_DEFAULT: MobileMaLine[] = [
  { on: true, n: 5, w: 1, color: 0 }, { on: true, n: 20, w: 1, color: 1 }, { on: true, n: 60, w: 1, color: 2 },
  { on: true, n: 100, w: 1, color: 3 }, { on: true, n: 200, w: 1, color: 4 }, { on: false, n: 250, w: 1, color: 5 },
];

export function clampMaPeriod(v: unknown, fallback: number): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= MOBILE_MA_MIN ? Math.min(MOBILE_MA_MAX, n) : fallback;
}

// 저장값·손으로 고친 값 → 여섯 줄(줄마다 틀린 칸은 그 줄의 기본값). 모두 꺼도 된다.
export function normalizeMobileMa(v: unknown): MobileMaLine[] {
  const arr = Array.isArray(v) ? v : [];
  return MOBILE_MA_DEFAULT.map((d, i) => {
    const x: any = arr[i] && typeof arr[i] === 'object' ? arr[i] : {};
    return {
      on: typeof x.on === 'boolean' ? x.on : d.on,
      n: clampMaPeriod(x.n, d.n),
      w: MOBILE_MA_WIDTHS.includes(Number(x.w)) ? Number(x.w) : d.w,
      color: Number.isInteger(x.color) && x.color >= 0 && x.color < MOBILE_MA_COLORS.length ? x.color : d.color,
    };
  });
}

export function sameMobileMa(a: unknown, b: unknown): boolean {
  return JSON.stringify(normalizeMobileMa(a)) === JSON.stringify(normalizeMobileMa(b));
}

export function readMobileMa(storage: any): MobileMaLine[] {
  try {
    const raw = storage ? storage.getItem(MOBILE_MA_KEY) : null;
    return normalizeMobileMa(raw ? JSON.parse(raw) : null);
  } catch { return normalizeMobileMa(null); }
}

export function writeMobileMa(storage: any, v: unknown): void {
  try {
    if (!storage) return;
    const n = normalizeMobileMa(v);
    if (sameMobileMa(n, MOBILE_MA_DEFAULT)) storage.removeItem(MOBILE_MA_KEY); else storage.setItem(MOBILE_MA_KEY, JSON.stringify(n));
  } catch { /* 저장소를 못 쓰는 창에서는 이번 화면에서만 */ }
}

// 굵기 1·2·3 → 선 두께(px). 1 = 바꾸기 전 차트의 선(1.2).
export function maStrokeWidth(w: unknown): number {
  return Number(w) === 3 ? 2.7 : Number(w) === 2 ? 1.9 : 1.2;
}

export function maColorOf(line: any, scheme: unknown): string {
  const c = MOBILE_MA_COLORS[line && Number.isInteger(line.color) ? line.color : 0] || MOBILE_MA_COLORS[0];
  return scheme === 'light' ? c[1] : c[0];
}

// 대시보드 「투자수익」 화면(사용자 확정 2026-12-03 — 시안 승인 뒤 「자산·비교지수·차트 고르기 · 나의 수익률만 또는 비교만 ·
// 평가자산·투자원금 켜고 끄기 · 앱을 다시 열어도 마지막 상태」). 이 기기의 브라우저 저장소 한 칸(화면 모양 설정 — 계좌 데이터 아님 ·
// Drive·STATE 금지 · 비교 종목은 코드와 켜짐만) · 기본값이면 칸을 지운다. 숫자는 PC와 같은 함수(utils buildIntChartRows·buildIntPeriodRows).
export const MOBILE_RET_KEY = 'assPage:mobileReturns:v1';
export const MOBILE_RET_WINDOWS: [string, string][] = [['1m', '1개월'], ['3m', '3개월'], ['6m', '6개월'], ['1y', '1년'], ['all', '전체']];
// 「직접」 기간(사용자 요청 2026-12-18 — 시작일·종료일을 골라 보기) — 위 5개와 따로 둔다(+ − 단추의 차례에는 들지 않는다).
export const MOBILE_RET_CUSTOM = 'custom';
const RET_YMD = /^\d{4}-\d{2}-\d{2}$/;
export const MOBILE_RET_PERIODS: [string, string, string, string][] = [['day', '일', '일간', '오늘'], ['week', '주', '주간', '이번 주'], ['month', '월', '월간', '이번 달'], ['year', '년', '연간', '올해']];
export const MOBILE_RET_INDEXES: [string, string][] = [['kospi', 'KOSPI'], ['sp500', 'S&P 500'], ['nasdaq', 'NASDAQ']];
// 선 색 — [어두운 배경, 밝은 배경]. 나의 수익률은 마지막 값의 색(상승·하락)이라 여기 없다.
export const MOBILE_RET_COLORS: Record<string, [string, string]> = {
  kospi: ['#38BDF8', '#0369A1'], sp500: ['#BF5AF2', '#7E22CE'], nasdaq: ['#30D158', '#15803D'],
  ev: ['#F4F4F5', '#1F1B16'], pr: ['#93C5FD', '#1D4ED8'],
};
export const MOBILE_RET_CMP_MAX = 40;
export type MobileRetPrefs = { my: boolean; ev: boolean; pr: boolean; idx: Record<string, boolean>; cmp: Record<string, boolean>; win: string; from: string; to: string; period: string; sheet: boolean; tm: boolean };
export const MOBILE_RET_DEFAULT: MobileRetPrefs = {
  my: true, ev: true, pr: true, idx: { kospi: true, sp500: false, nasdaq: false }, cmp: {}, win: '6m', from: '', to: '', period: 'day', sheet: false, tm: true,
};

// 저장값·손으로 고친 값 → 모양을 맞춘 설정(틀린 칸은 기본값). 모든 선을 꺼도 된다(빈 차트 = 「차트 항목」 안내).
export function normalizeMobileRet(v: unknown): MobileRetPrefs {
  const x: any = v && typeof v === 'object' ? v : {};
  const D = MOBILE_RET_DEFAULT;
  const b = (val: unknown, d: boolean) => (typeof val === 'boolean' ? val : d);
  const idxIn: any = x.idx && typeof x.idx === 'object' ? x.idx : {};
  const idx: Record<string, boolean> = {};
  MOBILE_RET_INDEXES.forEach(([k]) => { idx[k] = b(idxIn[k], D.idx[k]); });
  const cmp: Record<string, boolean> = {};
  const cmpIn: any = x.cmp && typeof x.cmp === 'object' && !Array.isArray(x.cmp) ? x.cmp : {};
  Object.keys(cmpIn).filter((k) => typeof k === 'string' && k.length > 0 && k.length <= 24 && typeof cmpIn[k] === 'boolean')
    .slice(0, MOBILE_RET_CMP_MAX).forEach((k) => { cmp[k] = cmpIn[k]; });
  // 직접 기간 — 시작일 모양(YYYY-MM-DD)이 맞을 때만 · 종료일은 비워도 된다(= 가장 최근까지 — 사용자 요청 2026-12-19) ·
  // 거꾸로면 바꿔 둔다 · 시작일이 없거나 틀리면 기본 기간
  let from = typeof x.from === 'string' && RET_YMD.test(x.from) ? x.from : '';
  let to = typeof x.to === 'string' && RET_YMD.test(x.to) ? x.to : '';
  if (from && to && from > to) { const t = from; from = to; to = t; }
  const custom = x.win === MOBILE_RET_CUSTOM && !!from;
  if (!custom) { from = ''; to = ''; }
  return {
    my: b(x.my, D.my), ev: b(x.ev, D.ev), pr: b(x.pr, D.pr), idx, cmp,
    win: custom ? MOBILE_RET_CUSTOM : MOBILE_RET_WINDOWS.some(([k]) => k === x.win) ? x.win : D.win,
    from, to,
    period: MOBILE_RET_PERIODS.some(([k]) => k === x.period) ? x.period : D.period,
    sheet: b(x.sheet, D.sheet),
    tm: b(x.tm, D.tm),   // 비교 종목 매수·매도 표시(사용자 요청 2026-12-19)
  };
}

export function sameMobileRet(a: unknown, b: unknown): boolean {
  return JSON.stringify(normalizeMobileRet(a)) === JSON.stringify(normalizeMobileRet(b));
}

export function readMobileRet(storage: any): MobileRetPrefs {
  try {
    const raw = storage ? storage.getItem(MOBILE_RET_KEY) : null;
    return normalizeMobileRet(raw ? JSON.parse(raw) : null);
  } catch { return normalizeMobileRet(null); }
}

export function writeMobileRet(storage: any, v: unknown): void {
  try {
    if (!storage) return;
    const n = normalizeMobileRet(v);
    if (sameMobileRet(n, MOBILE_RET_DEFAULT)) storage.removeItem(MOBILE_RET_KEY); else storage.setItem(MOBILE_RET_KEY, JSON.stringify(n));
  } catch { /* 저장소를 못 쓰는 창에서는 이번 화면에서만 */ }
}

// 종목 차트의 「비교」(사용자 요청 2026-12-19) — 비교할 지수·종목 목록. 이 기기 저장소 한 칸(코드·이름·시장·켜짐만 — 금액·수량 없음 ·
// 모든 종목 차트가 같이 쓴다 · 기본값(아무것도 없음)이면 칸을 지운다). 시세는 차트가 그때 받는다(저장하지 않는다).
export const MOBILE_CMP_KEY = 'assPage:mobileChartCmp:v1';
export const MOBILE_CMP_MAX = 4;   // 비교 종목(지수 빼고) — 휴대폰 화면에 선이 너무 많아지지 않게
// 지수 — [id, 이름, 야후 기호, 색(PC 수익률 차트의 지수 색과 같다)] · 선은 점선
export const MOBILE_CMP_INDEX: [string, string, string, string][] = [
  ['kospi', 'KOSPI', '^KS11', '#38bdf8'], ['sp500', 'S&P500', '^GSPC', '#bf5af2'], ['nasdaq', 'NASDAQ', '^IXIC', '#30d158'],
];
export const MOBILE_CMP_COLORS = ['#f59e0b', '#ec4899', '#14b8a6', '#a3e635'];
// price = 「종가」 보기(실제 가격 선) · 없으면 「수익률」 보기(보이는 구간 첫날 = 0% — 사용자 요청 2026-12-20)
export type MobileCmp = { idx: string[]; st: { code: string; name: string; mk: 'kr' | 'us'; on: boolean }[]; price?: boolean };
export const MOBILE_CMP_DEFAULT: MobileCmp = { idx: [], st: [] };

export function normalizeMobileCmp(v: unknown): MobileCmp {
  const x: any = v && typeof v === 'object' ? v : {};
  const ids = MOBILE_CMP_INDEX.map((r) => r[0]);
  const idx = Array.isArray(x.idx) ? ids.filter((id) => x.idx.includes(id)) : [];
  const seen = new Set<string>();
  const st: MobileCmp['st'] = [];
  for (const s of Array.isArray(x.st) ? x.st : []) {
    if (!s || typeof s !== 'object') continue;
    const code = String(s.code || '').trim().toUpperCase().slice(0, 16);
    if (!code || seen.has(code) || !/^[A-Z0-9.^-]+$/.test(code)) continue;
    seen.add(code);
    st.push({ code, name: String(s.name || code).slice(0, 60), mk: s.mk === 'us' ? 'us' : 'kr', on: s.on !== false });
    if (st.length >= MOBILE_CMP_MAX) break;
  }
  return x.price === true ? { idx, st, price: true } : { idx, st };
}

export function readMobileCmp(storage: any): MobileCmp {
  try {
    const raw = storage ? storage.getItem(MOBILE_CMP_KEY) : null;
    return normalizeMobileCmp(raw ? JSON.parse(raw) : null);
  } catch { return normalizeMobileCmp(null); }
}

export function writeMobileCmp(storage: any, v: unknown): void {
  try {
    if (!storage) return;
    const n = normalizeMobileCmp(v);
    if (!n.idx.length && !n.st.length && !n.price) storage.removeItem(MOBILE_CMP_KEY); else storage.setItem(MOBILE_CMP_KEY, JSON.stringify(n));
  } catch { /* 저장소를 못 쓰는 창에서는 이번 화면에서만 */ }
}

// 비교 종목이 이 화면에서 켜져 있는가 — 고른 적이 없으면 PC 차트의 켜짐(comp.active)을 따른다.
export function retCompOn(prefs: any, comp: any): boolean {
  const code = comp && comp.code ? String(comp.code) : '';
  if (!code) return false;
  const m = prefs && prefs.cmp ? prefs.cmp : {};
  return typeof m[code] === 'boolean' ? m[code] : !!(comp && comp.active);
}

// 차트 선 끝 이름표의 짧은 이름(사용자 확정 2026-12-19 시안 C — 위 칩 줄 없이 선 끝에 색 + 짧은 이름):
//   나의 수익률 = 이름표 없음(빈 글 — 사용자 요청 2026-12-19 「나」 표시 불필요, 끝값 알약만) · 지수 = KOSPI · S&P500 · NASDAQ · 비교 종목 = 영문 티커면 코드(GPIQ) · 국내는 상표(TIGER·KODEX…)를 뗀 이름 앞 6글자.
const RET_SHORT_IDX: Record<string, string> = { kospi: 'KOSPI', sp500: 'S&P500', nasdaq: 'NASDAQ' };
const RET_BRAND_RE = /^(?:KB\s*)?(?:TIGER|KODEX|RISE|KBSTAR|ACE|SOL|HANARO|PLUS|KOSEF|ARIRANG|TIMEFOLIO|KoAct|TREX|WOORI|1Q|BNK|FOCUS|HK|파워|마이다스|에셋플러스|UNICORN|VITA|DAISHIN343|ITF|TRUSTON|마이티|히어로즈|KIWOOM)\s+/i;
export function retShortName(key: unknown, code?: unknown, name?: unknown): string {
  const k = String(key ?? '');
  if (k === 'my') return '';
  if (RET_SHORT_IDX[k]) return RET_SHORT_IDX[k];
  const c = String(code ?? '').trim().toUpperCase();
  if (/^[A-Z][A-Z0-9.\-]{0,7}$/.test(c)) return c;
  const n = String(name ?? '').trim().replace(RET_BRAND_RE, '').replace(/\s+/g, '');
  const chars = Array.from(n || c);
  return chars.slice(0, 6).join('');
}

// 차트 구간 비교(사용자 요청 2026-12-19 — PC 차트처럼 시작~끝을 정하면 그 구간의 수익률) — PC useChartInteraction의 구간 선택과 같은 셈:
//   선(0% 맞춤 누적 수익률 %) 구간 수익률 = (100 + 끝) ÷ (100 + 시작) − 1 · 수익금 = 끝 cumProfit − 시작 cumProfit(둘 다 있을 때만) ·
//   평가자산은 두 날의 값 그대로. rows = 차트 행(날짜 오름차순) · i·j = 행 번호(순서 무관) · series = [{ key, vals }].
// 끝·시작 값이 없는 선은 그 구간 안에서 가장 가까운 값(시작은 뒤로 · 끝은 앞으로)으로 — 없으면 null.
export function retRangeStats(rows: any, i: number, j: number, series: any): any {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length || !Number.isFinite(i) || !Number.isFinite(j)) return null;
  let a = Math.max(0, Math.min(list.length - 1, Math.round(Math.min(i, j))));
  let z = Math.max(0, Math.min(list.length - 1, Math.round(Math.max(i, j))));
  if (z <= a) return null;
  const fin = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  const rates: Record<string, number | null> = {};
  (Array.isArray(series) ? series : []).forEach((s: any) => {
    const vals = s && Array.isArray(s.vals) ? s.vals : [];
    let p = a; while (p <= z && !fin(vals[p])) p++;
    let q = z; while (q >= p && !fin(vals[q])) q--;
    rates[s.key] = p < q && 100 + vals[p] > 0 ? ((100 + vals[q]) / (100 + vals[p]) - 1) * 100 : null;
  });
  const s0 = list[a], s1 = list[z];
  const profit = fin(s0.cumProfit) && fin(s1.cumProfit) ? s1.cumProfit - s0.cumProfit : null;
  return {
    i: a, j: z, from: s0.date, to: s1.date, rates,
    ev0: fin(s0.evalAmount) ? s0.evalAmount : null, ev1: fin(s1.evalAmount) ? s1.evalAmount : null, profit,
  };
}

export function retColor(key: string, scheme: unknown): string {
  const c = MOBILE_RET_COLORS[key] || MOBILE_RET_COLORS.ev;
  return scheme === 'light' ? c[1] : c[0];
}

// 금액 눈금(억·만) — PC 통합 차트 오른쪽 눈금과 같은 모양.
export function fmtEokMan(v: unknown): string {
  const n = num(v);
  const a = Math.abs(n);
  if (a >= 1e8) return `${(n / 1e8).toFixed(a >= 1e10 ? 0 : a >= 1e9 ? 1 : 2)}억`;
  if (a >= 1e4) return `${FMT_WON.format(Math.round(n / 1e4))}만`;
  return FMT_WON.format(Math.round(n));
}

// 넓은 화면(PC 브라우저)에서는 휴대폰 화면을 가운데 한 줄로 — 계좌 줄의 이름과 금액이 화면 양 끝으로 벌어지지 않게.
export const MOBILE_COL_MAX = 560;

// 계좌 종류 배지 — 색은 PC 계좌 탭(ACCOUNT_TYPE_CONFIG)과 같은 색 계열에서 흰 글자 대비 4.5:1 이상인 진한 쪽.
export const ACCOUNT_BADGES: Record<string, { badge: string; label: string; bg: string }> = {
  'dc-irp': { badge: '퇴직\n연금', label: '퇴직연금', bg: '#B45309' },
  isa: { badge: 'ISA', label: 'ISA', bg: '#047857' },
  portfolio: { badge: '일반\n증권', label: '일반증권', bg: '#1D4ED8' },
  dividend: { badge: '배당형', label: '배당형', bg: '#15803D' },
  pension: { badge: '개인\n연금', label: '개인연금', bg: '#7E22CE' },
  gold: { badge: '금현물', label: 'KRX 금현물', bg: '#A16207' },
  overseas: { badge: '해외', label: '해외계좌', bg: '#0369A1' },
  crypto: { badge: '코인', label: 'CRYPTO', bg: '#C2410C' },
  simple: { badge: '직접\n입력', label: '직접입력', bg: '#4B5563' },
  matong: { badge: '마통', label: '마이너스통장', bg: '#9F1239' },
};

export function badgeOf(type: unknown) {
  return ACCOUNT_BADGES[String(type || 'portfolio')] || ACCOUNT_BADGES.portfolio;
}

export const MASK = '••••••';
const FMT_WON = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });
const FMT_USD = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const FMT_QTY = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 });

const num = (v: unknown): number => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};

export function fmtWon(n: unknown): string {
  const v = Math.round(num(n));
  return FMT_WON.format(Object.is(v, -0) ? 0 : v);
}

export function fmtSigned(n: unknown): string {
  const v = Math.round(num(n));
  return (v > 0 ? '+' : v < 0 ? '-' : '') + FMT_WON.format(Math.abs(v));
}

export function fmtPct(n: unknown): string {
  const v = num(n);
  return (v > 0.004 ? '+' : v < -0.004 ? '-' : '') + Math.abs(v).toFixed(2);
}

export function fmtUsd(n: unknown): string {
  const v = num(n);
  return (v < 0 ? '-$' : '$') + FMT_USD.format(Math.abs(v));
}

// 달러 금액 눈금(K·M) — 해외 계좌 「수익률」 차트의 평가자산·투자원금 칸(억·만 눈금의 달러판).
export function fmtUsdShort(n: unknown): string {
  const v = num(n);
  const a = Math.abs(v);
  const s = v < 0 ? '-$' : '$';
  if (a >= 1e6) return `${s}${(a / 1e6).toFixed(a >= 1e8 ? 0 : a >= 1e7 ? 1 : 2)}M`;
  if (a >= 1e3) return `${s}${(a / 1e3).toFixed(a >= 1e5 ? 0 : 1)}K`;
  return `${s}${Math.round(a)}`;
}

export function fmtQty(n: unknown): string {
  return FMT_QTY.format(num(n));
}

export function toneOf(n: unknown): 'up' | 'down' | 'flat' {
  const v = num(n);
  return v > 0.0000001 ? 'up' : v < -0.0000001 ? 'down' : 'flat';
}

export type MobileAccountRow = {
  id: string; name: string; type: string; badge: string; label: string; badgeBg: string;
  evalAmount: number; principal: number; profit: number; rate: number;
  weight: number | null; isTest: boolean; canOpen: boolean;
};

// 대시보드 계좌 목록 — portfolioSummaries(useIntegratedData) 그대로. 삭제 계좌 제외, 마통은 맨 아래(PC 통합 표와 같은 차례).
// ⚠️ summary.accountType은 시장 계좌를 모두 'portfolio'로 뭉치므로 종류는 portfolios에서 읽는다.
export function mobileAccountList(portfolios: any[], summaries: any[], totalEval: number): MobileAccountRow[] {
  const typeById: Record<string, string> = {};
  (portfolios || []).forEach(p => { if (p && p.id != null) typeById[p.id] = p.accountType || 'portfolio'; });
  const live = (summaries || []).filter(s => s && !s.deletedAt);
  const ordered = [...live.filter(s => s.accountType !== 'matong'), ...live.filter(s => s.accountType === 'matong')];
  return ordered.map(s => {
    const type = s.accountType === 'simple' || s.accountType === 'matong' ? s.accountType : (typeById[s.id] || 'portfolio');
    const b = badgeOf(type);
    const evalAmount = num(s.currentEval);
    const principal = num(s.principal);
    const isTest = !!s.isTest;
    return {
      id: s.id, name: s.name || b.label, type, badge: b.badge, label: b.label, badgeBg: b.bg,
      evalAmount, principal, profit: evalAmount - principal, rate: num(s.returnRate),
      weight: !isTest && totalEval > 0 ? (evalAmount / totalEval) * 100 : null,
      isTest, canOpen: type !== 'simple' && type !== 'matong',
    };
  });
}

export type MobileHoldingRow = {
  id: string; code: string; name: string; kind: 'stock' | 'fund' | 'savings' | 'cash';
  qty: number; unit: string; weight: number; profit: number; rate: number; evalAmount: number; invest: number;
  price: number; avg: number; usd: boolean; changeRate: number | null; today: number;
};

// 계좌 잔고 표 — usePortfolioData의 totals.calcPortfolio(PC 종목 표와 같은 행) 그대로. 예수금 행은 합쳐 맨 아래.
// 해외 계좌 예수금은 달러·원화를 나눠 보인다(사용자 확정 2026-12-04 — 원화로 바꿔 더하지 않는다): depositUsd = 달러 예수금(depositAmount, 달러) ·
//   depositKrw = 원화 예수금(depositAmountKrw, 원화). depositEval(원화 환산 합계 — PC depositRowEval)은 총자산 셈에만.
export function mobileHoldingRows(calcPortfolio: any[], accountType: string) {
  const usd = accountType === 'overseas';
  const unit = accountType === 'gold' ? 'g' : accountType === 'crypto' ? '개' : '주';
  let depositEval = 0, depositUsd = 0, depositKrw = 0, holdInvest = 0, holdEval = 0, today = 0, hasChange = false;
  const rows: MobileHoldingRow[] = [];
  (calcPortfolio || []).forEach((it: any) => {
    if (!it) return;
    if (it.type === 'deposit') {
      depositEval += num(it.evalAmount);
      if (usd) { depositUsd += num(it.depositAmount); depositKrw += num(it.depositAmountKrw); }
      return;
    }
    const kind: MobileHoldingRow['kind'] = it.type === 'fund' ? 'fund' : it.type === 'savings' ? 'savings' : it.isManualCash ? 'cash' : 'stock';
    const evalAmount = num(it.evalAmount);
    const invest = num(it.investAmount);
    const qty = num(it.quantity);
    if (!it.name && !it.code && !evalAmount && !invest && !qty) return;
    const chgRaw = it.changeRate;
    const chg = kind === 'stock' && chgRaw !== '' && chgRaw != null && Number.isFinite(Number(chgRaw)) ? Number(chgRaw) : null;
    const dayPl = chg != null && chg > -100 ? evalAmount * chg / (100 + chg) : 0;
    if (chg != null) hasChange = true;
    today += dayPl;
    holdInvest += invest;
    holdEval += evalAmount;
    // 평균단가 = PC 종목 표 「구매단가」와 같은 값: 해외는 저장된 달러 단가, 그 밖은 투자금액 ÷ 수량(반올림).
    //   ⚠️ purchasePrice를 그대로 쓰지 말 것 — 국내 행은 비어 있거나 옛 값이라 '-'·다른 숫자가 보였다(사용자 사진 2026-11-27).
    const avg = usd ? num(it.purchasePrice) : (qty > 0 ? Math.round(invest / qty) : 0);
    rows.push({
      id: String(it.id ?? it.code ?? it.name), code: String(it.code || ''), name: String(it.name || it.code || (kind === 'cash' ? '현금' : '이름 없음')), kind,
      qty, unit: kind === 'fund' ? '좌' : unit, weight: num(it.evalRatio), profit: num(it.profit), rate: num(it.returnRate),
      evalAmount, invest, price: num(it.currentPrice), avg, usd, changeRate: chg, today: dayPl,
    });
  });
  return { rows, depositEval, depositUsd, depositKrw, holdInvest, holdEval, today, hasChange };
}

// 계좌 잔고 줄 밀어서 지우기(사용자 요청 2026-12-17 — 다 판 종목을 수량 0으로 바꾼 뒤 그 줄을 오른쪽 → 왼쪽으로 밀면 「삭제」):
//   수량이 0인 주식 줄만(보유 중인 종목·펀드·예적금·현금 줄은 밀리지 않는다 — 잘못 밀어 지우지 않게).
//   지우기는 PC 종목 표와 같은 handleDeleteStock(확인 창 → 계좌 portfolio에서 그 행 삭제 → Drive 저장) 하나.
export function swipeDeletable(row: any): boolean {
  return !!row && row.kind === 'stock' && !(num(row.qty) > 0);
}
// 민 거리(px, 왼쪽이 음수) → 줄이 멈출 자리: 삭제 단추 폭의 절반 넘게 밀면 열림, 아니면 닫힘.
export const SWIPE_DEL_W = 88;
export function swipeSettle(dx: number, wasOpen: boolean): boolean {
  const pos = (wasOpen ? -SWIPE_DEL_W : 0) + (Number(dx) || 0);
  return pos < -SWIPE_DEL_W / 2;
}

export type MobileRebalRow = {
  id: string; code: string; name: string; fixed: boolean;
  qty: number; expQty: number; move: number; unit: string; expEval: number; usd: boolean;
};

// 리밸런싱 표(계좌 이름 옆 「리밸런싱」) — usePortfolioData.rebalanceData 그대로 + 이 계좌의 추가 수량(rebalExtraQty).
// 매매 수량 = action + 추가 · 예상 수량 = 수량 + 매매 · 예상 투자금 = expEval(PC 「예상평가금」, 계좌 통화).
// 예적금·수동 현금 행은 매매 대상이 아니라 PC처럼 수량 칸이 '-'(fixed).
export function mobileRebalRows(rebalanceData: any[], extraQty: Record<string, number>, accountType: string): MobileRebalRow[] {
  const usd = accountType === 'overseas';
  const unit = accountType === 'crypto' ? '개' : '주';
  return (rebalanceData || []).filter(Boolean).map((d: any) => {
    const fixed = !!(d.isSavings || d.isManualCash);
    const qty = num(d.quantity);
    const move = fixed ? 0 : (Number(d.action) || 0) + (Number((extraQty || {})[d.id]) || 0);
    return {
      id: String(d.id ?? d.code ?? d.name), code: String(d.code || ''), name: String(d.name || d.code || (d.isSavings ? '예적금' : '현금')),
      fixed, qty, expQty: qty + move, move, unit: d.type === 'fund' ? '좌' : unit, expEval: num(d.expEval), usd,
    };
  });
}

export function rebalModeLabel(mode: unknown): string {
  if (mode === 'rebalance') return '목표 비중대로 맞출 때';
  if (mode === 'targetAmount') return '목표 금액대로 맞출 때';
  return '적립식 — 이번 투자금 나누기';
}

// 보유종목 탭의 '어느 계좌에 있나' 한 줄 — useIntegratedData.intHoldingsDonutData 의 묶음 이름 규칙을 그대로 따른다.
export function holdingAccountNames(portfolios: any[], activeId: string, activeTitle: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const add = (key: string, name: string) => {
    if (!key) return;
    if (!out[key]) out[key] = [];
    if (!out[key].includes(name)) out[key].push(name);
  };
  (portfolios || []).forEach(p => {
    if (!p || p.isTest || p.deletedAt) return;
    const acct = (p.id === activeId ? activeTitle : p.name) || '';
    if (p.accountType === 'simple' || p.accountType === 'matong') return;
    const isGold = p.accountType === 'gold';
    (p.portfolio || []).forEach((it: any) => {
      if (!it || it.type === 'deposit') return;
      if (it.type === 'fund') add(it.name || it.code || 'FUND', acct);
      else if (it.type === 'savings') add(it.name || '예적금', acct);
      else add(isGold ? 'KRX 금현물' : (it.name || it.code || ''), acct);
    });
  });
  return out;
}

// 대시보드 「보유종목」 줄을 펼친 칸(사용자 요청 2026-12-19 — 계좌 잔고 줄처럼 종목코드·전일대비·오늘 손익·차트):
//   줄 열쇠(이름 — intHoldingsDonutData와 같은 열쇠)마다 주식 행의 코드·등락률·현재가·해외 여부. 지금 보는 계좌는 화면의 행(activeItems — 시세가 가장 새것).
//   금현물·코인·간편·마통 계좌와 펀드·예적금·현금·예수금 행은 넣지 않는다(차트가 없는 줄).
export function holdingQuotes(portfolios: any[], activeId: string, activeItems?: any[]): Record<string, { code: string; chg: number | null; price: number; usd: boolean }> {
  const out: Record<string, { code: string; chg: number | null; price: number; usd: boolean }> = {};
  (portfolios || []).forEach(p => {
    if (!p || p.isTest || p.deletedAt) return;
    const t = p.accountType;
    if (t === 'simple' || t === 'matong' || t === 'gold' || t === 'crypto') return;
    const items = p.id === activeId && Array.isArray(activeItems) ? activeItems : (p.portfolio || []);
    items.forEach((it: any) => {
      if (!it || it.type === 'deposit' || it.type === 'fund' || it.type === 'savings' || it.isManualCash || !it.code) return;
      const key = String(it.name || it.code);
      const c = it.changeRate;
      const chg = c !== '' && c != null && Number.isFinite(Number(c)) ? Number(c) : null;
      const prev = out[key];
      if (prev && (prev.chg != null || chg == null)) return;
      out[key] = { code: String(it.code), chg, price: num(it.currentPrice), usd: t === 'overseas' };
    });
  });
  return out;
}

export function mobileMergedHoldings(donut: any[], names: Record<string, string[]>, quotes: Record<string, any> = {}) {
  return (donut || [])
    .filter(x => x && x.category !== '예수금' && num(x.value) > 0)
    .map(x => {
      const evalAmount = num(x.value);
      const cost = num(x.cost);
      const q = quotes[x.name] || null;
      const chg = q && q.chg != null && q.chg > -100 ? q.chg : null;
      return {
        name: String(x.name), evalAmount, cost, profit: evalAmount - cost, rate: cost > 0 ? (evalAmount - cost) / cost * 100 : 0,
        accounts: (names[x.name] || []).join(' · '),
        code: q ? q.code : String(x.code || ''), changeRate: chg, today: chg != null ? evalAmount * chg / (100 + chg) : 0,
        price: q ? q.price : 0, usd: !!(q && q.usd), stock: !!q,
      };
    });
}

// 오늘의 수익 — PC 통합 헤더 '오늘 수익' 카드와 같은 행(intMonthlyHistory[0]). ⚠️ 보류(dodAbsChange == null)를 0으로 삼키지 말 것.
export function todayOf(rec: any): { held: boolean; amount: number; rate: number; date: string } {
  const held = !rec || rec.dodAbsChange == null;
  return { held, amount: held ? 0 : num(rec.dodAbsChange), rate: held ? 0 : num(rec.dodChange), date: rec?.date ? String(rec.date) : '' };
}

export function shortDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${Number(m[2])}/${Number(m[3])}` : '';
}
