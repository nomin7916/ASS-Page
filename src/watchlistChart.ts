// 관심종목 **기간 구간 · 종목 비교 차트 · 최근 분배금**의 순수 로직.
// 컴포넌트에서 분리해 `verify:watchlist`가 미러 없이 **직접 import**한다.
//
// ⚠️ 이 파일에는 import를 두지 말 것(watchlistGroups.ts와 같은 규약) — Node가 타입만 벗겨 그대로
//    실행해야 검증이 참조 구현 미러 없이 돈다. 미러를 두면 src/미러 한쪽만 고친 변경이 둘 다 통과한다.
// ⚠️ `enum`/`namespace` 금지(Node 타입 스트리핑 미지원).
// ⚠️ 모든 함수는 **절대 던지지 않는다** — 렌더 중 예외는 창 전체를 오류 화면으로 바꾼다.

type Pair = [string, number];

const CUSTOM_PERIOD = '직접';

const isIsoDay = (s: any): boolean => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (y < 1900 || y > 2999) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

const goodPairs = (arr: any): Pair[] =>
  (Array.isArray(arr) ? arr : []).filter(
    (p: any) => Array.isArray(p) && typeof p[0] === 'string' && typeof p[1] === 'number' && Number.isFinite(p[1]) && p[1] > 0,
  );

// ────────────────────────────────────────────────────────────────────────────
// 기간 → 시작 컷오프(YYYY-MM-DD). today = KST 달력일(YYYY-MM-DD).
// ⚠️ 관심종목 팝업의 `cutoffFor`가 이 함수를 그대로 부른다 — 팝업 등락율과 차트 창의 기간 수익률이
//    **같은 시작일**을 쓰게 하는 단일 소스다. 따로 계산하면 같은 기간에 두 화면의 %가 갈린다.
// ⚠️ 월 이동은 JS `setUTCMonth`의 넘침 규칙(3/31 − 1개월 = 3/3)을 그대로 따른다 — 종전 팝업 동작과 같다.
export function periodCutoff(period: any, today: any): string {
  if (!isIsoDay(today)) return '';
  const [y, m, dd] = (today as string).split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, dd));
  if (period === '1주') d.setUTCDate(d.getUTCDate() - 7);
  else if (period === '1개월') d.setUTCMonth(d.getUTCMonth() - 1);
  else if (period === '3개월') d.setUTCMonth(d.getUTCMonth() - 3);
  else if (period === '6개월') d.setUTCMonth(d.getUTCMonth() - 6);
  else if (period === '1년') d.setUTCFullYear(d.getUTCFullYear() - 1);
  else if (period === '3년') d.setUTCFullYear(d.getUTCFullYear() - 3);
  else if (period === '5년') d.setUTCFullYear(d.getUTCFullYear() - 5);
  else return '';
  return d.toISOString().split('T')[0];
}

/**
 * 일별 종가 배열에서 기간 구간을 잘라 낸다 — 관심종목 등락율·미니차트와 종목 차트 창의 **공용 규칙**.
 * - 직접 선택(`period === custom`): 시작일 미지정이면 빈 구간(null 계약 — 0.00%로 단언하지 않는다).
 *   종료일을 비우면 '현재까지' — 마지막 점을 실시간 현재가로 둔다(오늘 일봉이 있으면 대체, 없으면 덧붙임).
 *   시작 종가가 하나도 없으면 현재가만으로 구간을 만들지 않는다.
 * - 그 외: cutoff 이후 종가 전부(cutoff가 빈 문자열이면 전체).
 */
export function watchPeriodWindow(daily: any, opts: any): { win: Pair[]; liveTail: boolean } {
  const o = opts && typeof opts === 'object' ? opts : {};
  const pairs = goodPairs(daily);
  // '직접'은 관심종목(WATCH_CUSTOM_PERIOD)·차트 창(CHART_CUSTOM_PERIOD) 공통 값이다.
  if (o.period === CUSTOM_PERIOD) {
    const start = isIsoDay(o.customStart) ? o.customStart : '';
    const end = isIsoDay(o.customEnd) ? o.customEnd : '';
    let win: Pair[] = start ? pairs.filter(([dt]) => dt >= start && (!end || dt <= end)) : [];
    const livePx = typeof o.livePrice === 'number' && Number.isFinite(o.livePrice) ? o.livePrice : 0;
    if (!end && win.length && livePx > 0 && isIsoDay(o.today)) {
      const lastD = win[win.length - 1][0];
      win = lastD >= o.today ? [...win.slice(0, -1), [lastD, livePx]] : [...win, [o.today, livePx]];
      return { win, liveTail: true };
    }
    return { win, liveTail: false };
  }
  const cut = typeof o.cutoff === 'string' ? o.cutoff : '';
  return { win: cut ? pairs.filter(([dt]) => dt >= cut) : pairs, liveTail: false };
}

/**
 * 구간 등락률(%) = (마지막 종가 ÷ 첫 종가) − 1. 2점 미만·첫 종가 0 이하면 rate = null
 * (0.00%로 단언하지 않는다 — '변동 없음'과 구분할 수 없어진다).
 */
export function windowRate(win: any): { rate: number | null; first: Pair | null; last: Pair | null } {
  const w = goodPairs(win);
  const first = w[0] || null;
  const last = w[w.length - 1] || null;
  const ok = w.length >= 2 && !!first && first[1] > 0;
  return { rate: ok ? ((last as Pair)[1] / (first as Pair)[1] - 1) * 100 : null, first, last };
}

/** 휴대폰 비교 차트(시안 C — 사용자 확정 2026-12-20) 「최근 저점」을 찾는 거래일 수. */
export const CHART_LOW_DAYS = 90;
/** 목표 = 최근 저점 + (구간 최고 − 최근 저점) × 이 값(피보나치 1.272 확장). */
export const CHART_FIB_EXT = 1.272;

/**
 * 비교 차트 종목 카드·차트 표시의 분석 숫자(사용자 요청 2026-12-20 — 최대 하락폭 · 최근 저점 대비 상승 · 앞으로의 목표).
 * - mdd = 구간 안 「그때까지 최고 → 그 뒤 최저」의 가장 큰 하락(%) · peak·trough = 그 고점·저점
 * - low = 마지막 lowDays 거래일의 최저 · fromLow = 지금 ÷ low − 1(%)
 * - high = 구간 최고 · toHigh = high ÷ 지금 − 1(%) · newHigh = 지금이 구간 최고(0.5% 안)
 * - target = low + (high − low) × CHART_FIB_EXT · toTarget = target ÷ 지금 − 1(%)
 * 2점 미만이면 null(0%로 단언하지 않는다).
 */
export function chartAnalysis(win: any, lowDays: any = CHART_LOW_DAYS): any {
  const w = goodPairs(win);
  if (w.length < 2) return null;
  const n = Number.isInteger(lowDays) && lowDays > 1 ? lowDays : CHART_LOW_DAYS;
  let run = w[0], peak = w[0], trough = w[0], mdd = 0, high = w[0];
  for (const p of w) {
    if (p[1] > run[1]) run = p;
    if (p[1] > high[1]) high = p;
    const dd = (p[1] / run[1] - 1) * 100;
    if (dd < mdd) { mdd = dd; peak = run; trough = p; }
  }
  const tail = w.slice(-n);
  let low = tail[0];
  for (const p of tail) if (p[1] < low[1]) low = p;
  const cur = w[w.length - 1];
  const target = low[1] + (high[1] - low[1]) * CHART_FIB_EXT;
  return {
    cur, mdd, peak: mdd < 0 ? peak : null, trough: mdd < 0 ? trough : null,
    low, fromLow: (cur[1] / low[1] - 1) * 100,
    high, toHigh: (high[1] / cur[1] - 1) * 100, newHigh: cur[1] >= high[1] * 0.995,
    target, toTarget: (target / cur[1] - 1) * 100,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// 종목 비교 차트 창(`/?stockChartWindow=1`)

/** 차트 창 기간 버튼(화면 순서 그대로). '1일'은 장중이라 일별 차트로 표현할 수 없어 두지 않는다. */
export const CHART_PERIODS = ['1주', '1개월', '3개월', '6개월', '1년', '3년', '5년', '직접'];
export const CHART_CUSTOM_PERIOD = CUSTOM_PERIOD;
export const CHART_DEFAULT_PERIOD = '1년';
/** 비교 종목 상한 — 앱의 비교종목 칩과 같다. */
export const MAX_CHART_COMPS = 8;
/** 기준 종목 + 비교 종목 선 색(빨강 = 기준 종목, 사진2의 '기간 수익률' 선과 같은 색). */
export const CHART_SERIES_COLORS = Object.freeze(['#f87171', '#facc15', '#4ade80', '#e5e7eb', '#60a5fa', '#c084fc', '#fb923c', '#22d3ee', '#f472b6']);

/** 종목 상세페이지 URL(관심종목 등락율 클릭 · 차트 창 ↗ 공용 — PortfolioTable과 같은 규칙). */
export function stockDetailUrl(market: any, code: any): string {
  const c = typeof code === 'string' ? code.trim() : '';
  if (market === 'fund') {
    return /^MA:/i.test(c)
      ? `https://investments.miraeasset.com/magi/fund/view.do?fundGb=2&fundCd=${c.replace(/^MA:/i, '')}`
      : `https://www.funetf.co.kr/product/fund/view/${c}`;
  }
  if (market === 'us') return `https://finance.yahoo.com/quote/${c.toUpperCase()}`;
  return `https://m.stock.naver.com/domestic/stock/${c.toUpperCase()}/total`;
}

/**
 * 차트 창 이름 — **종목마다 하나**. 같은 종목의 미니차트를 다시 누르면 새 창을 또 만들지 않고 그 창을 쓴다.
 * 창 이름에 쓸 수 없는 문자는 '_'로 바꾼다(펀드 URL 코드 등).
 */
export function stockChartWindowName(code: any): string {
  const c = typeof code === 'string' ? code.trim().toUpperCase() : '';
  return 'ass-stockchart-' + (c.replace(/[^A-Z0-9]/g, '_') || 'none');
}

/**
 * 차트 창 URL. ⚠️ 종목·기간만 싣는다(사용자 데이터·토큰 금지 — 주소창·기록에 그대로 남는다).
 * 직접 선택 기간이면 시작일(from)·종료일(to, 비우면 현재까지)을 함께 싣는다.
 */
export function stockChartUrl(o: any): string {
  const x = o && typeof o === 'object' ? o : {};
  const code = normalizeChartCode(x.code);
  const qs = new URLSearchParams({ stockChartWindow: '1', code });
  if (x.market === 'kr' || x.market === 'us' || x.market === 'fund') qs.set('market', x.market);
  const v = normalizeChartView({ period: x.period, customStart: x.customStart, customEnd: x.customEnd });
  qs.set('period', v.period);
  if (v.period === CHART_CUSTOM_PERIOD) {
    qs.set('from', v.customStart);
    if (v.customEnd) qs.set('to', v.customEnd);
  }
  if (typeof x.name === 'string' && x.name.trim()) qs.set('name', x.name.trim().slice(0, 80));
  const comps = normalizeChartComps(x.comps, code);
  if (comps.length) qs.set('comp', comps.join(','));
  // 이평선 — 넘겨받았을 때만 싣는다(없으면 창이 MA_DEFAULT로 연다). 빈 목록은 'ma='(모두 끔).
  if (Array.isArray(x.ma)) qs.set('ma', normalizeMaPeriods(x.ma).join(','));
  if (x.maOff === true) qs.set('maoff', '1');
  const mat = normalizeChartCode(x.maTarget);
  if (mat && mat.toLowerCase() !== code.toLowerCase()) qs.set('mat', mat);
  return '/?' + qs.toString();
}

/**
 * 관심종목 팝업 기간 → 차트 창 기간. '1일'은 장중 흐름이라 일별 차트로 만들 수 없어 1개월로 연다.
 * 모르는 값은 기본 기간.
 */
export function chartPeriodFromWatch(period: any): string {
  if (period === '1일') return '1개월';
  return CHART_PERIODS.includes(period) ? period : CHART_DEFAULT_PERIOD;
}

const CODE_RE = /^[A-Za-z0-9.:\-_/?=&%#~+]{1,200}$/;

/** URL·입력으로 들어온 종목 코드 하나를 정리한다. 쓸 수 없으면 ''. */
export function normalizeChartCode(raw: any): string {
  if (typeof raw !== 'string') return '';
  const c = raw.trim();
  return CODE_RE.test(c) ? c : '';
}

/**
 * 비교 종목 코드 목록 정리 — 빈 값·잘못된 값 제거, 대소문자 무시 중복 제거, 기준 종목 제외, 상한.
 * 입력은 배열 또는 'A,B,C' 문자열.
 */
export function normalizeChartComps(list: any, mainCode: any): string[] {
  const arr = Array.isArray(list) ? list : typeof list === 'string' ? list.split(',') : [];
  const main = typeof mainCode === 'string' ? mainCode.trim().toLowerCase() : '';
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of arr) {
    const c = normalizeChartCode(raw);
    const k = c.toLowerCase();
    if (!c || k === main || seen.has(k)) continue;
    seen.add(k);
    out.push(c);
    if (out.length >= MAX_CHART_COMPS) break;
  }
  return out;
}

/**
 * 차트 창 보기 상태 정리 — 기간 화이트리스트, 실제 달력 날짜만, 종료일이 시작일보다 앞이면 비움,
 * '직접'인데 시작일이 없으면 기본 기간(결과를 낼 수 없다).
 */
export function normalizeChartView(v: any): { period: string; customStart: string; customEnd: string } {
  const o = v && typeof v === 'object' ? v : {};
  const customStart = isIsoDay(o.customStart) ? o.customStart : '';
  let customEnd = isIsoDay(o.customEnd) ? o.customEnd : '';
  if (customEnd && customStart && customEnd < customStart) customEnd = '';
  let period = CHART_PERIODS.includes(o.period) ? o.period : CHART_DEFAULT_PERIOD;
  if (period === CHART_CUSTOM_PERIOD && !customStart) period = CHART_DEFAULT_PERIOD;
  return { period, customStart, customEnd };
}

/**
 * 비교 차트 행 — 각 종목을 **자기 구간 첫 종가**로 0%에 맞춘 수익률(%)과 종가를 날짜 합집합 위에 싣는다.
 * series = [{ key, win }] (win = watchPeriodWindow 결과 — 화면의 '기간 수익률'과 같은 구간).
 * - 그 날 종가가 없는 종목은 null(국내·해외 휴장일이 다르다 — 선은 connectNulls로 잇는다).
 * - 행 키: `key`(수익률 %) · `px:key`(종가).
 * ⚠️ 마지막 행의 수익률은 windowRate(win).rate와 **같은 값**이어야 한다(차트 끝점 = 화면의 기간 수익률).
 */
export function buildChartRows(series: any): any[] {
  const list = (Array.isArray(series) ? series : []).filter((s: any) => s && typeof s.key === 'string');
  const prepared = list.map((s: any) => {
    const w = goodPairs(s.win);
    const map = new Map<string, number>();
    for (const [d, v] of w) map.set(d, v);
    return { key: s.key as string, base: w.length ? w[0][1] : 0, map };
  });
  const dates = new Set<string>();
  for (const p of prepared) for (const d of p.map.keys()) dates.add(d);
  const sorted = [...dates].sort();
  return sorted.map((date) => {
    const row: any = { date };
    for (const p of prepared) {
      const v = p.map.get(date);
      row[p.key] = v != null && p.base > 0 ? (v / p.base - 1) * 100 : null;
      row['px:' + p.key] = v != null ? v : null;
    }
    return row;
  });
}

/** 정렬된 [date, close] 배열에서 date 이하 마지막 종가(없으면 null) — 호버의 '직전 거래일 값'. */
export function closeOnOrBefore(win: any, date: any): Pair | null {
  const w = goodPairs(win);
  if (typeof date !== 'string' || !w.length) return null;
  let lo = 0, hi = w.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (w[mid][0] <= date) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans >= 0 ? w[ans] : null;
}

/** 드래그로 고른 두 날짜 사이 등락률 — 구간 [from, to] 안 첫·마지막 종가(windowRate와 같은 규칙). */
export function rangeRate(win: any, a: any, b: any): { rate: number | null; first: Pair | null; last: Pair | null } {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return { rate: null, first: null, last: null };
  const from = a < b ? a : b;
  const to = a < b ? b : a;
  return windowRate(goodPairs(win).filter(([d]) => d >= from && d <= to));
}

// ── 차트 구간 선택 상태 전이(수익률 차트와 같은 제스처 — 사용자 요청 2026-10) ──
// ① 드래그 = 구간 선택 ② **더블클릭 = 시작점 고정** → 마우스를 움직이면 버튼을 안 눌러도 끝점이 따라오며
//    미리보기 → 클릭(또는 드래그)으로 끝점 확정. 시작점 위를 다시 누르면 시작점을 유지하고 계속 기다린다.
// state = { dragging, left, right, anchor } — left/right = 선택 양 끝 날짜, anchor = 고정한 시작점(대기 중).
// event = { type:'down'|'move'|'up'|'dbl'|'clear', label?, second?, buttons? }
//   label = 그 지점의 날짜(플롯 밖이면 ''), second = 더블클릭의 두 번째 클릭(detail ≥ 2),
//   buttons = 이동 중 눌린 버튼(0이면 창 밖에서 버튼을 놓고 돌아온 것).
// ⚠️ 바뀐 게 없으면 **같은 참조**를 돌려준다 — 호출부가 참조 비교로 setState를 건너뛴다(이동마다 렌더 방지).
// ⚠️ 더블클릭의 두 번째 클릭(second)은 down·up 모두 무시한다 — 안 그러면 한 제스처 안에서
//    '시작점 고정 → 곧바로 선택 확정 → 해제'가 연달아 일어나 화면이 번쩍인다.
// ⚠️ 버튼 놓침 자가치유(buttons === 0)는 **드래그 중일 때만** — 시작점 대기 중의 미리보기는 원래 버튼 없이
//    따라오므로 buttons만 보면 그 기능이 통째로 죽는다.
export const EMPTY_CHART_SEL = Object.freeze({ dragging: false, left: '', right: '', anchor: '' });

export function chartSelStep(st: any, ev: any): { dragging: boolean; left: string; right: string; anchor: string } {
  const s = st && typeof st === 'object' ? st : EMPTY_CHART_SEL;
  const e = ev && typeof ev === 'object' ? ev : {};
  const label = typeof e.label === 'string' ? e.label : '';
  switch (e.type) {
    case 'clear':
      return s === EMPTY_CHART_SEL || (!s.dragging && !s.left && !s.right && !s.anchor) ? s : EMPTY_CHART_SEL;
    case 'dbl':
      return label ? { dragging: false, left: label, right: '', anchor: label } : s;
    case 'down':
      if (e.second) return s;
      if (!label) return chartSelStep(s, { type: 'clear' });          // 플롯 밖(축 띠 등) 클릭 = 해제
      if (s.anchor) return { ...s, dragging: true, right: label };      // 시작점은 덮어쓰지 않는다 — 끝점 후보
      return { dragging: true, left: label, right: '', anchor: '' };
    case 'move':
      if (!(s.dragging || s.anchor)) return s;
      if (s.dragging && e.buttons === 0) return chartSelStep(s, { type: 'up' });
      if (!label || label === s.right) return s;
      return { ...s, right: label };
    case 'up':
      if (e.second || !s.dragging) return s;
      if (s.left && s.right && s.left !== s.right) return { dragging: false, left: s.left, right: s.right, anchor: '' };
      if (s.anchor) return { dragging: false, left: s.anchor, right: '', anchor: s.anchor };   // 시작점 위 클릭 = 계속 대기
      return EMPTY_CHART_SEL;                                                                  // 단순 클릭 = 해제
    default:
      return s;
  }
}

// ────────────────────────────────────────────────────────────────────────────
// 이동평균선(사용자 요청 2026-11-05 — 5·10·150·200일 등 원하는 기간을 골라 본다).
// 종목 차트 창에서 **대상 종목 하나**(기본 = 기준 종목)에 대해 고른 기간마다 한 줄씩 긋는다.
// 이평선 값 = 그날까지 n거래일 종가의 단순 평균. 조회 기간 앞의 종가도 함께 받아(maFetchFrom)
// 구간 첫날부터 선이 이어진다. 종가가 n개 미만인 날은 긋지 않는다(짧은 평균으로 대신 채우지 않는다).
// ⚠️ 색은 종목 선 색(CHART_SERIES_COLORS — 빨강·주황·노랑·초록·하늘·파랑·보라·분홍·흰색)의 **빈 색상대**에서만
//    고른다(연두·자홍·청록·남색·회청) — 종목 선과 이평선이 같은 색으로 보이면 어느 선이 시세인지 알 수 없다.

/** 기간 버튼(화면 순서 그대로). 그 밖의 기간은 '직접' 칸에 일수를 넣어 추가한다. */
export const MA_PRESETS = [5, 10, 20, 60, 120, 150, 200];
export const MA_MIN = 2;
export const MA_MAX = 400;
/** 한 번에 긋는 이평선 수 — 색이 서로 구분되는 개수까지만. */
export const MAX_MA_LINES = 5;
/** 창을 처음 열 때(주소에 ma가 없을 때)의 이평선 — 증권사 차트의 흔한 기본값. */
export const MA_DEFAULT = [5, 20, 60, 120];
export const MA_COLORS = Object.freeze(['#a3e635', '#e879f9', '#2dd4bf', '#818cf8', '#94a3b8']);

/**
 * 이평선 저장 모양(주소 ma · 관심종목 보기 상태 ma) — **색 칸 순서** 배열, 빈 칸 = 0. 'a,b' 문자열이나 배열 입력.
 * 자리 i = MA_COLORS[i]라 저장했다가 다시 열어도 선마다 색이 그대로다(사용자 요청 2026-11-06 — 저장 후 다시 열기).
 * 정수 · [MA_MIN, MA_MAX]가 아니거나 앞에 나온 기간과 겹치면 빈 칸 · 최대 MAX_MA_LINES자리 · 끝의 빈 칸은 뺀다.
 * ⚠️ watchlistGroups.normalizeWatchMa가 같은 규칙이다(verify:watchlist #M14가 대조).
 */
export function normalizeMaPeriods(raw: any): number[] {
  const arr = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [];
  const out: number[] = [];
  for (const v of arr) {
    if (out.length >= MAX_MA_LINES) break;
    const t = typeof v === 'string' ? v.trim() : v;
    const n = t === '' || t == null || typeof t === 'boolean' ? NaN : Number(t);
    out.push(Number.isInteger(n) && n >= MA_MIN && n <= MA_MAX && !out.includes(n) ? n : 0);
  }
  while (out.length && out[out.length - 1] === 0) out.pop();
  return out;
}

/** 저장 모양 → 선택 목록 `[{ n, c }]`(c = 자리 = MA_COLORS 칸). 빈 칸은 건너뛴다. */
export function maSelFromPeriods(raw: any): { n: number; c: number }[] {
  return normalizeMaPeriods(raw).flatMap((n, c) => (n ? [{ n, c }] : []));
}

/** 선택 목록 → 저장 모양(maSelFromPeriods의 역) — 색 칸 자리에 기간, 빈 칸 0, 끝의 빈 칸 제외. */
export function maSlots(sel: any): number[] {
  const out: number[] = [];
  for (const x of Array.isArray(sel) ? sel : []) {
    if (!x || !Number.isInteger(x.c) || x.c < 0 || x.c >= MAX_MA_LINES) continue;
    const n = Number(x.n);
    if (!Number.isInteger(n) || n < MA_MIN || n > MA_MAX || out.includes(n)) continue;
    while (out.length <= x.c) out.push(0);
    if (!out[x.c]) out[x.c] = n;
  }
  while (out.length && out[out.length - 1] === 0) out.pop();
  return out;
}

/**
 * 이평선 켜고 끄기 — 있으면 빼고, 없으면 **비어 있는 가장 앞 색 칸**으로 넣는다.
 * 다른 선을 끄고 켜도 이미 그어진 선의 색은 바뀌지 않는다(색이 바뀌면 사용자가 선을 다시 찾아야 한다).
 * 이미 MAX_MA_LINES개면 그대로 돌려준다(같은 참조 — 호출부가 안내를 띄운다). 잘못된 기간도 그대로.
 */
export function toggleMaSel(sel: any, n: any): { n: number; c: number }[] {
  const cur = (Array.isArray(sel) ? sel : []).filter(
    (x: any) => x && Number.isInteger(x.n) && Number.isInteger(x.c) && x.c >= 0 && x.c < MA_COLORS.length,
  );
  const p = normalizeMaPeriods([n])[0];
  if (p == null) return Array.isArray(sel) ? sel : cur;
  if (cur.some((x: any) => x.n === p)) return cur.filter((x: any) => x.n !== p);
  if (cur.length >= MAX_MA_LINES) return Array.isArray(sel) ? sel : cur;
  let c = 0;
  while (cur.some((x: any) => x.c === c)) c++;
  return [...cur, { n: p, c }];
}

/** 이평선 색(칸 번호 → MA_COLORS, 모르는 칸은 첫 색). */
export function maColor(c: any): string {
  return Number.isInteger(c) && c >= 0 && c < MA_COLORS.length ? MA_COLORS[c] : MA_COLORS[0];
}

/**
 * 이평선을 조회 첫날부터 그리려면 필요한 종가 시작일 — 시작일에서 n거래일 앞(달력일 n × 1.5 + 14일 여유:
 * 거래일은 달력일의 약 68%이고 설·추석 연휴가 몰린다). n이 없거나 시작일이 없으면 시작일 그대로.
 */
export function maFetchFrom(from: any, maxN: any): string {
  if (!isIsoDay(from)) return typeof from === 'string' ? from : '';
  const n = Number(maxN);
  if (!Number.isFinite(n) || n < 1) return from as string;
  const [y, m, d] = (from as string).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - (Math.ceil(Math.min(n, MA_MAX) * 1.5) + 14));
  return dt.toISOString().split('T')[0];
}

/**
 * n일 이동평균 — 구간(win) 날짜마다 그날까지 n개 종가의 평균 `[date, ma][]`.
 * 구간 앞 종가는 daily(같은 종목의 전체 이력)에서 잇는다. 구간 안은 win 그대로라
 * 직접 선택 '현재까지'의 실시간 끝점(watchPeriodWindow liveTail)도 평균에 들어간다.
 * 종가가 n개 미만인 날은 결과에서 빠진다.
 */
export function movingAverage(daily: any, win: any, n: any): Pair[] {
  const N = Number(n);
  if (!Number.isInteger(N) || N < 1) return [];
  const w = goodPairs(win);
  if (!w.length) return [];
  const start = w[0][0];
  const pre = goodPairs(daily).filter(([d]) => d < start).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const seq = [...pre, ...w];
  const out: Pair[] = [];
  let sum = 0;
  for (let i = 0; i < seq.length; i++) {
    sum += seq[i][1];
    if (i >= N) sum -= seq[i - N][1];
    if (i >= N - 1 && seq[i][0] >= start) out.push([seq[i][0], sum / N]);
  }
  return out;
}

/**
 * 차트 행에 이평선 값을 싣는다(새 배열 — 받은 행은 고치지 않는다). lines = [{ key, pts, win }].
 * - `key` = 수익률(%) — 대상 종목 구간 첫 종가(= buildChartRows의 0% 기준)로 환산해 시세 선과 같은 자리에 선다.
 * - `px:key` = 이평선 값 그대로(종가 보기).
 * 그날 값이 없으면 null(선은 connectNulls로 잇는다).
 */
export function withMaRows(rows: any, lines: any): any[] {
  const list = (Array.isArray(lines) ? lines : []).filter((l: any) => l && typeof l.key === 'string' && l.key);
  const src = Array.isArray(rows) ? rows : [];
  if (!list.length) return src;
  const prepared = list.map((l: any) => {
    const w = goodPairs(l.win);
    const map = new Map<string, number>();
    for (const [d, v] of goodPairs(l.pts)) map.set(d, v);
    return { key: l.key as string, base: w.length ? w[0][1] : 0, map };
  });
  return src.map((r: any) => {
    const row: any = { ...(r && typeof r === 'object' ? r : {}) };
    for (const p of prepared) {
      const v = typeof row.date === 'string' ? p.map.get(row.date) : undefined;
      row[p.key] = v != null && p.base > 0 ? (v / p.base - 1) * 100 : null;
      row['px:' + p.key] = v != null ? v : null;
    }
    return row;
  });
}

// ────────────────────────────────────────────────────────────────────────────
// 보유 종목 매입가 가로선(사용자 요청 2026-10-30 — 증권사 차트의 '매입가' 점선처럼).
// 관심종목 미니차트 · 종목 비교 차트 창에서 **포트폴리오 테이블에 있는 종목**이면 매입가 높이에 가로선을 긋는다.
// ⚠️ 매입가 = 포트폴리오 테이블 '구매단가' 칸과 **같은 식** — 따로 정의하면 표와 선이 갈린다.
//    국내 주식 · 펀드: 투자금액 ÷ 보유수량(투자금액이 비어 있는 옛 주식 행만 저장된 purchasePrice).
//    해외 주식: 투자금액(USD, investAmountUsd) ÷ 보유수량(입력이 없는 옛 행은 purchasePrice — utils.overseasInvestAmount 규칙).
// ⚠️ 한 계좌에 같은 종목 행이 둘이면 합산(총 투자금액 ÷ 총 수량), 계좌가 다르면 **계좌마다 한 줄**.
// ⚠️ 삭제된 계좌(deletedAt)·TEST 계좌는 뺀다 — 통합 대시보드의 '합산·차트 제외' 규약과 같다.
//    직접입력·마통(종목 행 없음), KRX 금현물·CRYPTO(차트 시세와 가격 단위가 다르다)도 뺀다.
// ⚠️ 통화가 차트 시장과 다르면 긋지 않는다(해외 = USD ↔ 'us', 그 외 = KRW ↔ 'kr'·'fund') — 원화 매입가를
//    달러 차트에 그으면 1,300배 엉뚱한 자리에 선이 선다.

// ord = 계좌 탭 순서·행 순서대로 붙인 일련번호(관심종목 '보유종목' 그룹의 줄 순서 — 객체 키 순서는 숫자 코드가 앞으로 섞인다).
// mk·code·name = 그 줄을 관심종목 행으로 조회할 시장·원래 코드·종목명(포트폴리오 행 그대로).
type Holding = { acct: string; avg: number; qty: number; cur: 'KRW' | 'USD'; ord?: number; mk?: 'kr' | 'us' | 'fund'; code?: string; name?: string };

const HOLD_SKIP_ACCOUNTS = ['simple', 'matong', 'gold', 'crypto'];
const MAX_HOLD_KEYS = 500;
const MAX_HOLD_PER_KEY = 20;

// utils.cleanNum과 같은 규칙(이 파일은 import 0 — 미러가 아니라 같은 한 줄 파서).
const holdNum = (v: any): number => {
  if (v === null || v === undefined || v === '') return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v).replace(/[^0-9.-]+/g, ''));
  return Number.isFinite(n) ? n : 0;
};

/**
 * 앞자리 0이 빠진 국내 종목 코드의 복원 후보 — '241D0' → '0241D0', '5930' → '005930'(사용자 신고 2026-10-30:
 * 0241D0을 넣었는데 241D0이 들어가 조회 실패). 국내 단축코드는 **늘 6자**라 앞을 0으로 채운다.
 * 후보는 숫자가 든 1~5자 영숫자만(순수 알파벳은 해외 티커, 'MA:'·URL은 펀드라 후보 없음 = '').
 * ⚠️ 이 값은 '국내로 조회해 보고 **맞으면** 쓰는' 후보다 — 확인 없이 바꾸지 말 것(5자 미래에셋 펀드 코드가 있다).
 */
export function krCodeWithZeros(code: any): string {
  if (typeof code !== 'string') return '';
  const c = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{1,5}$/.test(c) || !/\d/.test(c)) return '';
  return c.padStart(6, '0');
}

/** 보유 종목 매칭 키 — 대소문자 무시 · 미래에셋 펀드 'MA:' 접두어 무시(관심종목은 접두어 없이 넣기도 한다). */
export function holdingKey(code: any): string {
  if (typeof code !== 'string') return '';
  const c = code.trim().toUpperCase().replace(/^MA:/, '');
  return c && c.length <= 200 ? c : '';
}

/**
 * portfolios(계좌 배열 — 앱의 단일 소스) → { [holdingKey]: [{ acct, avg, qty, cur }] }.
 * 순서 = 계좌 탭 순서. 매입가를 낼 수 없는 행(수량 0 · 투자금액 0)은 건너뛴다.
 */
export function buildHoldings(portfolios: any): Record<string, Holding[]> {
  const out: Record<string, Holding[]> = {};
  const list = Array.isArray(portfolios) ? portfolios : [];
  let ord = 0;
  for (const p of list) {
    if (!p || typeof p !== 'object' || p.deletedAt || p.isTest) continue;
    const type = p.accountType || 'portfolio';
    if (HOLD_SKIP_ACCOUNTS.includes(type)) continue;
    const overseas = type === 'overseas';
    const acct = typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 40) : '계좌';
    const sums = new Map<string, { cost: number; qty: number; code: string; name: string; fund: boolean }>();
    for (const it of Array.isArray(p.portfolio) ? p.portfolio : []) {
      if (!it || typeof it !== 'object' || (it.type !== 'stock' && it.type !== 'fund')) continue;
      const key = holdingKey(it.code);
      const qty = holdNum(it.quantity);
      if (!key || !(qty > 0)) continue;
      let cost: number;
      if (it.type === 'fund') cost = holdNum(it.investAmount);
      else if (overseas) {
        const usd = it.investAmountUsd;
        cost = usd === null || usd === undefined || usd === '' ? holdNum(it.purchasePrice) * qty : holdNum(usd);
      } else {
        const inv = holdNum(it.investAmount);
        cost = inv > 0 ? inv : holdNum(it.purchasePrice) * qty;
      }
      if (!(cost > 0)) continue;
      const s = sums.get(key) || { cost: 0, qty: 0, code: it.code.trim().toUpperCase(), name: '', fund: it.type === 'fund' };
      s.cost += cost;
      s.qty += qty;
      if (!s.name && typeof it.name === 'string' && it.name.trim()) s.name = it.name.trim().slice(0, 80);
      sums.set(key, s);
    }
    for (const [key, s] of sums) {
      const avg = s.cost / s.qty;
      if (!Number.isFinite(avg) || avg <= 0) continue;
      if (!out[key]) out[key] = [];
      if (out[key].length >= MAX_HOLD_PER_KEY) continue;
      const mk = overseas ? 'us' : s.fund ? 'fund' : 'kr';
      out[key].push({ acct, avg, qty: s.qty, cur: overseas ? 'USD' : 'KRW', ord: ord++, mk, code: s.code, ...(s.name ? { name: s.name } : {}) });
    }
  }
  return out;
}

/** 차트 한 종목의 보유분 — 키가 같고 **통화가 시장과 맞는** 것만. */
export function holdingsFor(map: any, code: any, market: any): Holding[] {
  const key = holdingKey(code);
  if (!key || !map || typeof map !== 'object') return [];
  const arr = Array.isArray(map[key]) ? map[key] : [];
  const cur = market === 'us' ? 'USD' : 'KRW';
  return arr.filter((h: any) => h && h.cur === cur && typeof h.avg === 'number' && h.avg > 0);
}

/** 요청한 종목 코드의 보유분만 골라 낸다(차트 창에 계좌 전체를 보내지 않는다). */
export function pickHoldings(map: any, codes: any): Record<string, Holding[]> {
  const out: Record<string, Holding[]> = {};
  if (!map || typeof map !== 'object' || !Array.isArray(codes)) return out;
  for (const c of codes.slice(0, MAX_HOLD_KEYS)) {
    const key = holdingKey(c);
    if (key && Array.isArray(map[key]) && map[key].length) out[key] = map[key];
  }
  return out;
}

/**
 * 창 사이 메시지로 받은 보유분 정리 — 모양이 틀린 항목은 버린다(렌더 중 예외 방지).
 * null·배열·원시값 → null(= '아직 모른다' — 받는 쪽은 기존 값을 지우지 않는다).
 */
export function normalizeHoldings(raw: any): Record<string, Holding[]> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Record<string, Holding[]> = {};
  let n = 0;
  for (const k of Object.keys(raw)) {
    if (n >= MAX_HOLD_KEYS) break;
    const key = holdingKey(k);
    const arr = Array.isArray(raw[k]) ? raw[k] : [];
    const good: Holding[] = [];
    for (const h of arr) {
      if (good.length >= MAX_HOLD_PER_KEY) break;
      if (!h || typeof h !== 'object') continue;
      const avg = typeof h.avg === 'number' && Number.isFinite(h.avg) && h.avg > 0 ? h.avg : 0;
      const qty = typeof h.qty === 'number' && Number.isFinite(h.qty) && h.qty > 0 ? h.qty : 0;
      if (!avg || !qty || (h.cur !== 'KRW' && h.cur !== 'USD')) continue;
      const acct = typeof h.acct === 'string' && h.acct.trim() ? h.acct.trim().slice(0, 40) : '계좌';
      const g: Holding = { acct, avg, qty, cur: h.cur };
      if (Number.isInteger(h.ord) && h.ord >= 0) g.ord = h.ord;
      if (h.mk === 'kr' || h.mk === 'us' || h.mk === 'fund') g.mk = h.mk;
      if (typeof h.code === 'string' && key && holdingKey(h.code) === key) g.code = h.code.trim();
      if (typeof h.name === 'string' && h.name.trim()) g.name = h.name.trim().slice(0, 80);
      good.push(g);
    }
    if (key && good.length) { out[key] = good; n++; }
  }
  return out;
}

/**
 * 관심종목 자동 '보유종목' 그룹의 줄 목록(사용자 요청 2026-10-30 — 전체 계좌의 보유 종목).
 * 한 줄 = 종목 하나 — 여러 계좌에 보유한 같은 종목도 **한 줄**이고(사용자 확정 2026-11-01: 관심종목은 시장과 내 자산을
 * 한눈에 보는 곳), 그 줄에 보유 계좌 이름(accts, 계좌 탭 순서)을 싣는다. 계좌마다의 매입가는 차트 점선·툴팁이 보인다.
 * 순서 = 종목이 처음 나온 순서(계좌 탭 순서 → 행 순서, ord — 객체 키 순서는 정수 모양 코드가 앞으로 섞여 쓰지 않는다).
 * 같은 키라도 통화가 다르면(원화 계좌 · 달러 계좌) 시세 단위가 달라 줄을 나눈다(holdingsFor의 통화 맞춤과 같은 기준).
 * ⚠️ 저장하지 않는 가상 줄이다(정본은 앱 탭 portfolios) — 그룹 배열(watchlistGroups)에 넣지 말 것.
 * mk·code가 없는 옛 모양은 통화·키로 시장을 추정한다(USD = 해외, 6자 숫자 포함 = 국내, 그 외 = 펀드).
 */
export function holdingWatchStocks(map: any): any[] {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return [];
  const rows: { key: string; cur: string; first: number; list: { h: any; ord: number }[] }[] = [];
  let seq = 0;
  for (const key of Object.keys(map)) {
    const byCur = new Map<string, { h: any; ord: number }[]>();
    for (const h of Array.isArray(map[key]) ? map[key] : []) {
      if (!h || typeof h !== 'object' || !(h.avg > 0) || !(h.qty > 0) || (h.cur !== 'KRW' && h.cur !== 'USD')) continue;
      const arr = byCur.get(h.cur) || [];
      arr.push({ h, ord: Number.isInteger(h.ord) && h.ord >= 0 ? h.ord : 1e9 + seq });
      byCur.set(h.cur, arr);
      seq++;
    }
    for (const [cur, list] of byCur) {
      list.sort((a, b) => a.ord - b.ord);
      rows.push({ key, cur, first: list[0].ord, list });
    }
  }
  rows.sort((a, b) => a.first - b.first);
  return rows.map(({ key, cur, list }) => {
    const h = list[0].h;
    const market = h.mk === 'kr' || h.mk === 'us' || h.mk === 'fund' ? h.mk
      : cur === 'USD' ? 'us' : /^[A-Z0-9]{6}$/.test(key) && /\d/.test(key) ? 'kr' : 'fund';
    const name = list.map((x) => x.h.name).find((n) => typeof n === 'string' && n) || '';
    return {
      id: `hold:${key}:${cur}`, code: typeof h.code === 'string' && h.code ? h.code : key, market, name,
      accts: [...new Set(list.map((x) => x.h.acct))], virtual: true,
    };
  });
}

/**
 * 여러 계좌 보유분의 합산 매입가(총 투자금액 ÷ 총 수량) — 툴팁·머리글의 합산 요약용.
 * 가로선은 미니차트·차트 창 모두 계좌마다 따로 긋는다(이 값으로 합치지 않는다 — 사용자 요청 2026-10-30).
 */
export function holdingAvg(list: any): { avg: number; qty: number; n: number } | null {
  const arr = (Array.isArray(list) ? list : []).filter(
    (h: any) => h && typeof h.avg === 'number' && h.avg > 0 && typeof h.qty === 'number' && h.qty > 0,
  );
  if (!arr.length) return null;
  let cost = 0, qty = 0;
  for (const h of arr) { cost += h.avg * h.qty; qty += h.qty; }
  const avg = cost / qty;
  return Number.isFinite(avg) && avg > 0 ? { avg, qty, n: arr.length } : null;
}

/** 매입가 → 수익률 차트 높이(%) — 그 종목 구간 첫 종가(base)를 0%로 둔 같은 눈금. base가 없으면 null. */
export function holdingPct(avg: any, base: any): number | null {
  if (typeof avg !== 'number' || typeof base !== 'number' || !(avg > 0) || !(base > 0)) return null;
  return (avg / base - 1) * 100;
}

/**
 * 매입가 선을 눈금 안에 넣을지(눈금 넓히기) · 가장자리에 표시만 할지(pin) 정한다.
 * 매입가가 시세와 멀면 눈금을 넓히는 순간 시세 선이 한쪽 끝에 납작하게 눌린다 → 시세 선이 높이의
 * minShare 미만으로 줄어드는 매입가는 눈금을 넓히지 않고 위('top')·아래('bottom') 가장자리 표시로 돌린다.
 * levels = 매입가 높이 배열(같은 눈금). 반환 = 같은 순서의 pin('' = 눈금 안) + 최종 눈금 lo·hi.
 */
export function holdingLayout(dataMin: any, dataMax: any, levels: any, minShare: any = 0.4): { pins: string[]; lo: number; hi: number } {
  const lv: any[] = Array.isArray(levels) ? levels : [];
  const okMin = typeof dataMin === 'number' && Number.isFinite(dataMin);
  const okMax = typeof dataMax === 'number' && Number.isFinite(dataMax);
  if (!okMin || !okMax || dataMax < dataMin) return { pins: lv.map(() => ''), lo: NaN, hi: NaN };
  const share = typeof minShare === 'number' && minShare > 0 && minShare < 1 ? minShare : 0.4;
  const span = dataMax - dataMin;
  let lo = dataMin, hi = dataMax;
  const pins = lv.map(() => '');
  // 시세 범위에서 가까운 매입가부터 받아들인다 — 먼 것 하나가 가까운 것까지 가장자리로 밀어내지 않게.
  const order = lv.map((v, i) => ({ v, i }))
    .filter((o) => typeof o.v === 'number' && Number.isFinite(o.v))
    .sort((a, b) => Math.max(dataMin - a.v, a.v - dataMax, 0) - Math.max(dataMin - b.v, b.v - dataMax, 0));
  for (const { v, i } of order) {
    if (v >= lo && v <= hi) continue;
    const nlo = Math.min(lo, v), nhi = Math.max(hi, v);
    // 시세가 한 값뿐(span 0)이면 눌릴 모양이 없다 — 넓힌다.
    if (span <= 0 || span / (nhi - nlo) >= share) { lo = nlo; hi = nhi; }
    else pins[i] = v > dataMax ? 'top' : 'bottom';
  }
  lv.forEach((v, i) => { if (typeof v !== 'number' || !Number.isFinite(v)) pins[i] = 'none'; });
  return { pins, lo, hi };
}

/**
 * 계좌 수익률 차트의 비교 종목 매입가 점선(사용자 요청 2026-11-13 — 관심종목 차트 창처럼 평균단가 표시).
 * rows = 차트 행(`comp{n}Point` = 종가 · `comp{n}Rate` = 조회기간 첫 종가 0% — App finalChartData의 compBases와 같은 기준),
 * comps = compStocks(n = 배열 순서 + 1 — 꺼진 칩도 번호를 먹는다), hold = buildHoldings([이 계좌]),
 * market = 'us'(해외 계좌) | 'kr', levelKeys = 왼쪽 % 눈금에 지금 보이는 선의 키(눈금 넓히기 판정용).
 * 반환 = 켜진 비교 종목 중 보유한 것만 [{ idx, avg, qty, mk, v(높이 %), ret(차트 마지막 종가 대비 %), pin }].
 * pin '' = 눈금 안(넓혀서라도 긋는다) · 'top'/'bottom' = 너무 멀어 가장자리 표시(holdingLayout 40% — 차트 창과 같은 규칙).
 * 여러 계좌 보유분을 넘기면 전 계좌 평균 매입가(holdingAvg) 한 줄이다.
 */
export function compAvgLines(rows: any, comps: any, hold: any, market: any, levelKeys: any): any[] {
  const list = Array.isArray(rows) ? rows : [];
  const out: any[] = [];
  (Array.isArray(comps) ? comps : []).forEach((c: any, i: number) => {
    if (!c || typeof c !== 'object' || !c.active || typeof c.code !== 'string' || !c.code.trim()) return;
    const hs = holdingsFor(hold, c.code, market);
    const a = holdingAvg(hs);
    if (!a) return;
    const pk = `comp${i + 1}Point`;
    let base = 0, last = 0;
    for (const r of list) {
      const p = r && typeof r === 'object' ? r[pk] : null;
      if (typeof p === 'number' && Number.isFinite(p) && p > 0) { if (!base) base = p; last = p; }
    }
    const v = holdingPct(a.avg, base);
    if (v == null) return;
    const mk = hs[0].mk === 'kr' || hs[0].mk === 'us' || hs[0].mk === 'fund' ? hs[0].mk : market === 'us' ? 'us' : 'kr';
    out.push({ idx: i, avg: a.avg, qty: a.qty, mk, v, ret: (last / a.avg - 1) * 100, pin: '' });
  });
  if (!out.length) return out;
  const keys = (Array.isArray(levelKeys) ? levelKeys : []).filter((k: any) => typeof k === 'string' && k);
  let lo = 0, hi = 0;   // 0%(조회시작)도 눈금 안 — 차트 창 수익률 보기와 같다
  for (const r of list) {
    if (!r || typeof r !== 'object') continue;
    for (const k of keys) {
      const x = r[k];
      if (typeof x === 'number' && Number.isFinite(x)) { if (x < lo) lo = x; if (x > hi) hi = x; }
    }
  }
  const lay = holdingLayout(lo, hi, out.map((l) => l.v), 0.4);
  out.forEach((l, i) => { l.pin = lay.pins[i]; });
  return out;
}

// ────────────────────────────────────────────────────────────────────────────
// 종목 차트 창 '비교 종목' 찾기(사용자 요청 2026-11-01) — 보유 종목을 **이름 일부 · 초성 · 코드**로 찾고,
// **계좌 → 종목** 계층으로도 고른다.
// 카탈로그 = 보유분에서 매입가·수량을 뺀 `{ acct, code, name, mk }` 줄(계좌 탭 → 행 순서). 차트 창은 찾기용으로
// 이것만 받고, 매입가는 여전히 물어본 종목 몫만 받는다(pickHoldings).

type CatalogItem = { acct: string; code: string; name: string; mk: 'kr' | 'us' | 'fund' };
const MAX_CATALOG = 1000;

// 보유분 한 줄의 시장 — mk가 없는 옛 모양은 통화·키로 추정(USD = 해외, 6자 숫자 포함 = 국내, 그 외 = 펀드).
const holdMarket = (h: any, key: string): 'kr' | 'us' | 'fund' =>
  h.mk === 'kr' || h.mk === 'us' || h.mk === 'fund' ? h.mk
    : h.cur === 'USD' ? 'us' : /^[A-Z0-9]{6}$/.test(key) && /\d/.test(key) ? 'kr' : 'fund';

/** 보유분 → 찾기용 카탈로그(계좌 탭 → 행 순서). 매입가·수량은 싣지 않는다. */
export function holdingCatalog(map: any): CatalogItem[] {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return [];
  const rows: { it: CatalogItem; ord: number }[] = [];
  let seq = 0;
  for (const raw of Object.keys(map)) {
    const key = holdingKey(raw);
    if (!key) continue;
    for (const h of Array.isArray(map[raw]) ? map[raw] : []) {
      if (!h || typeof h !== 'object' || !(h.avg > 0) || !(h.qty > 0) || (h.cur !== 'KRW' && h.cur !== 'USD')) continue;
      const acct = typeof h.acct === 'string' && h.acct.trim() ? h.acct.trim().slice(0, 40) : '계좌';
      const code = typeof h.code === 'string' && holdingKey(h.code) === key ? h.code.trim() : key;
      const name = typeof h.name === 'string' ? h.name.trim().slice(0, 80) : '';
      rows.push({ it: { acct, code, name, mk: holdMarket(h, key) }, ord: Number.isInteger(h.ord) && h.ord >= 0 ? h.ord : 1e9 + seq });
      seq++;
    }
  }
  rows.sort((a, b) => a.ord - b.ord);
  return rows.slice(0, MAX_CATALOG).map((r) => r.it);
}

/** 창 사이 메시지로 받은 카탈로그 정리 — 배열이 아니면 null(모름 — 받는 쪽은 기존 목록을 지킨다), 틀린 줄은 버린다. */
export function normalizeHoldingCatalog(raw: any): CatalogItem[] | null {
  if (!Array.isArray(raw)) return null;
  const out: CatalogItem[] = [];
  for (const r of raw) {
    if (out.length >= MAX_CATALOG) break;
    if (!r || typeof r !== 'object') continue;
    const code = normalizeChartCode(r.code);
    if (!code || !holdingKey(code) || (r.mk !== 'kr' && r.mk !== 'us' && r.mk !== 'fund')) continue;
    const acct = typeof r.acct === 'string' && r.acct.trim() ? r.acct.trim().slice(0, 40) : '계좌';
    const name = typeof r.name === 'string' ? r.name.trim().slice(0, 80) : '';
    out.push({ acct, code, name, mk: r.mk });
  }
  return out;
}

/** 카탈로그 → 계좌 목록(처음 나온 순서 = 계좌 탭 순서) · 계좌마다 종목(같은 종목은 한 번) — 계층 선택의 두 단. */
export function catalogAccounts(catalog: any): { acct: string; items: CatalogItem[] }[] {
  const out: { acct: string; items: CatalogItem[]; seen: Set<string> }[] = [];
  const byAcct = new Map<string, { acct: string; items: CatalogItem[]; seen: Set<string> }>();
  for (const it of Array.isArray(catalog) ? catalog : []) {
    if (!it || typeof it !== 'object' || typeof it.acct !== 'string' || !holdingKey(it.code)) continue;
    let g = byAcct.get(it.acct);
    if (!g) { g = { acct: it.acct, items: [], seen: new Set() }; byAcct.set(it.acct, g); out.push(g); }
    const k = holdingKey(it.code) + ':' + it.mk;
    if (g.seen.has(k)) continue;
    g.seen.add(k);
    g.items.push(it);
  }
  return out.map(({ acct, items }) => ({ acct, items }));
}

// ── 한글 초성·부분 입력 맞춤 ──
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JONG = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';   // 0번 = 받침 없음
// 겹받침 → [남는 받침, 다음 글자로 넘어가는 자음]('닭' + 모음 → '달기')
const JONG_SPLIT: Record<number, [number, string]> = {
  3: [1, 'ㅅ'], 5: [4, 'ㅈ'], 6: [4, 'ㅎ'], 9: [8, 'ㄱ'], 10: [8, 'ㅁ'], 11: [8, 'ㅂ'],
  12: [8, 'ㅅ'], 13: [8, 'ㅌ'], 14: [8, 'ㅍ'], 15: [8, 'ㅎ'], 18: [17, 'ㅅ'],
};
// 겹모음 → 먼저 치는 모음('고' + ㅏ → '과')
const JUNG_HEAD: Record<number, number> = { 9: 8, 10: 8, 11: 8, 14: 13, 15: 13, 16: 13, 19: 18 };

const syl = (ch: string): { cho: number; jung: number; jong: number } | null => {
  if (typeof ch !== 'string' || ch.length !== 1) return null;
  const c = ch.charCodeAt(0) - 0xac00;
  if (!(c >= 0 && c <= 11171)) return null;
  return { cho: Math.floor(c / 588), jung: Math.floor((c % 588) / 28), jong: c % 28 };
};

// 한 글자 — 같은 글자이거나, 입력이 초성(ㄱ…ㅎ)이고 이름 글자의 초성이 그것이면 맞다.
const chEq = (n: string, q: string): boolean => {
  if (n === q) return true;
  const ci = CHO.indexOf(q);
  if (ci < 0) return false;
  const s = syl(n);
  return !!s && s.cho === ci;
};

// 입력의 **마지막 글자**는 아직 조합 중일 수 있다 — '삼서'(→ 삼성) · '고'(→ 과) · '달'(→ 닭) · '탕'(→ 타이).
// 반환 = 이름에서 쓴 글자 수(0 = 안 맞음 · 2 = 받침이 다음 글자 초성으로 넘어간 경우).
const lastEq = (name: string[], i: number, q: string): number => {
  if (chEq(name[i], q)) return 1;
  const a = syl(q), b = syl(name[i]);
  if (!a || !b || a.cho !== b.cho) return 0;
  if (a.jong === 0) return a.jung === b.jung || JUNG_HEAD[b.jung] === a.jung ? 1 : 0;
  if (a.jung !== b.jung) return 0;
  if (JONG_SPLIT[b.jong] && JONG_SPLIT[b.jong][0] === a.jong) return 1;
  const sp = JONG_SPLIT[a.jong];
  const rest = sp ? sp[0] : 0;
  const next = sp ? sp[1] : JONG[a.jong];
  if (b.jong !== rest || i + 1 >= name.length) return 0;
  const ni = CHO.indexOf(next);
  const c = syl(name[i + 1]);
  return ni >= 0 && ((c && c.cho === ni) || name[i + 1] === next) ? 2 : 0;
};

/**
 * 이름에서 입력과 맞는 첫 구간 [시작, 끝)(원래 문자열 위치) — 없으면 null.
 * 대소문자·공백 무시 · 초성만('ㅅㅅㅈㅈ' → 삼성전자) · 섞어서('삼ㅅ') · 조합 중인 마지막 글자.
 */
export function hangulMatch(text: any, query: any): [number, number] | null {
  if (typeof text !== 'string' || typeof query !== 'string') return null;
  const qs = [...query.toLowerCase()].filter((ch) => !/\s/.test(ch));
  if (!qs.length) return null;
  const chars: string[] = [], starts: number[] = [], ends: number[] = [];
  let p = 0;
  for (const ch of text) {
    if (!/\s/.test(ch)) { chars.push(ch.toLowerCase()); starts.push(p); ends.push(p + ch.length); }
    p += ch.length;
  }
  const last = qs.length - 1;
  for (let s = 0; s + last < chars.length; s++) {
    let k = 0;
    while (k < last && chEq(chars[s + k], qs[k])) k++;
    if (k < last) continue;
    const used = lastEq(chars, s + last, qs[last]);
    if (used) return [starts[s], ends[s + last + used - 1]];
  }
  return null;
}

/**
 * 보유 종목 찾기 — 같은 종목(키·시장)은 한 줄로 모으고 보유 계좌를 함께 싣는다.
 * 순위: 코드 일치 → 코드 앞부분 → 이름 첫머리 → 이름 중간(앞에서 맞을수록 위) → 코드 중간 · 같으면 카탈로그 순서.
 * 입력이 길어질수록 맞는 종목이 줄어든다(사용자 요청 — 다 치지 않아도 고를 수 있게).
 */
export function searchHoldingCatalog(catalog: any, query: any, limit: any = 30): {
  code: string; mk: 'kr' | 'us' | 'fund'; name: string; accts: string[]; hit: [number, number] | null; codeHit: boolean;
}[] {
  const q = typeof query === 'string' ? query.trim() : '';
  if (!q) return [];
  const qCode = q.replace(/\s+/g, '').toUpperCase().replace(/^MA:/, '');
  const order: { key: string; code: string; mk: 'kr' | 'us' | 'fund'; name: string; accts: string[] }[] = [];
  const byKey = new Map<string, any>();
  for (const it of Array.isArray(catalog) ? catalog : []) {
    if (!it || typeof it !== 'object') continue;
    const key = holdingKey(it.code);
    if (!key || (it.mk !== 'kr' && it.mk !== 'us' && it.mk !== 'fund')) continue;
    let g = byKey.get(key + ':' + it.mk);
    if (!g) {
      g = { key, code: it.code.trim(), mk: it.mk, name: '', accts: [] };
      byKey.set(key + ':' + it.mk, g);
      order.push(g);
    }
    if (!g.name && typeof it.name === 'string' && it.name.trim()) g.name = it.name.trim();
    if (typeof it.acct === 'string' && it.acct && !g.accts.includes(it.acct)) g.accts.push(it.acct);
  }
  const found: { g: any; hit: [number, number] | null; ci: number; rank: number; at: number; i: number }[] = [];
  order.forEach((g, i) => {
    const hit = g.name ? hangulMatch(g.name, q) : null;
    const ci = qCode ? g.key.indexOf(qCode) : -1;
    const rank = g.key === qCode ? 0 : ci === 0 ? 1 : hit && hit[0] === 0 ? 2 : hit ? 3 : ci > 0 ? 4 : -1;
    if (rank >= 0) found.push({ g, hit, ci, rank, at: hit ? hit[0] : 0, i });
  });
  found.sort((a, b) => a.rank - b.rank || a.at - b.at || a.i - b.i);
  const n = Number.isInteger(limit) && limit > 0 ? limit : 30;
  return found.slice(0, n).map(({ g, hit, ci }) => ({ code: g.code, mk: g.mk, name: g.name, accts: g.accts, hit, codeHit: ci >= 0 }));
}

const WD = ['일', '월', '화', '수', '목', '금', '토'];
/** 'YYYY-MM-DD' → 'YY/MM/DD (요일)'. ⚠️ 요일은 UTC로 잰다(`new Date('YYYY-MM-DD')`는 뷰어 타임존에 따라 하루 밀린다). */
export function chartDateLabel(d: any): string {
  if (!isIsoDay(d)) return typeof d === 'string' ? d : '';
  const [y, m, dd] = (d as string).split('-').map(Number);
  const wd = WD[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()];
  return `${(d as string).slice(2).replace(/-/g, '/')} (${wd})`;
}

// ────────────────────────────────────────────────────────────────────────────
// 최근 분배금(관심종목 '분배금' 열) — 응답 JSON에서 가장 최근 분배 1건을 고른다.
// 결과 상태 3종을 뭉뚱그리지 말 것(사용자가 할 일이 다르다):
//   ok   — 분배 기록이 있다            · none — 응답은 정상인데 분배 기록이 없다
//   null — 응답 모양이 틀렸다(조회 실패로 보고 다음 경로를 시도)
// rate는 **그 분배 1회분의 분배율(%)**이다(연환산 아님). 연간 값(kind:'annual')은 일반 주식의
// 주당배당금·배당수익률이라 화면이 '연'을 붙여 구분한다.

const ymdFromDot = (s: any): string => {
  const m = /^(\d{4})\.(\d{1,2})\.(\d{1,2})$/.exec(String(s || '').trim());
  if (!m) return '';
  const ds = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  return isIsoDay(ds) ? ds : '';
};
const posNum = (v: any): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(/[,%원$\s]/g, '')) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** 네이버 ETF 분배 이력(`/api/etf/{code}/dividend/history`) → 최근 분배. 분배율은 네이버 표기값. */
export function pickNaverDividend(json: any): any {
  if (!json || typeof json !== 'object' || !Array.isArray(json.result)) return null;
  const rows = json.result
    .map((r: any) => ({ exDate: ymdFromDot(r?.exDividendAt), amount: posNum(r?.dividendAmount), rate: posNum(r?.dividendYield) }))
    .filter((r: any) => r.exDate && r.amount != null);
  if (!rows.length) return json.result.length ? null : { status: 'none' };
  rows.sort((a: any, b: any) => (a.exDate < b.exDate ? 1 : a.exDate > b.exDate ? -1 : 0));
  const top = rows[0];
  return { status: 'ok', kind: 'last', amount: top.amount, exDate: top.exDate, rate: top.rate, rateBasis: 'naver', recent: rows.slice(0, 3) };
}

/** 네이버 종목 요약(`/api/stock/{code}/integration`) → 일반 주식의 연간 주당배당금·배당수익률. */
export function pickNaverAnnualDividend(json: any): any {
  if (!json || typeof json !== 'object' || !Array.isArray(json.totalInfos)) return null;
  const find = (code: string) => json.totalInfos.find((t: any) => t && t.code === code);
  const amount = posNum(find('dividend')?.value);
  if (amount == null) return { status: 'none' };
  return { status: 'ok', kind: 'annual', amount, exDate: '', rate: posNum(find('dividendYieldRatio')?.value), rateBasis: 'naver', recent: [] };
}

/**
 * 야후 차트(`v8/finance/chart?events=div&interval=1d`) → 최근 분배.
 * 분배율 = 분배금 ÷ **배당락 직전 거래일 종가**(같은 응답의 일봉 — 추가 조회 없음).
 * 배당락일 = 이벤트 타임스탬프의 UTC 날짜(장 시작 시각이라 미국 날짜와 같다).
 */
export function pickYahooDividend(json: any): any {
  const r = json?.chart?.result?.[0];
  if (!r || typeof r !== 'object') return null;
  const ev = r.events?.dividends;
  const items = ev && typeof ev === 'object' ? Object.values(ev) : [];
  const divs = items
    .map((x: any) => ({ t: Number(x?.date), amount: posNum(x?.amount) }))
    .filter((x: any) => Number.isFinite(x.t) && x.amount != null)
    .map((x: any) => ({ exDate: new Date(x.t * 1000).toISOString().slice(0, 10), amount: x.amount as number }))
    .sort((a: any, b: any) => (a.exDate < b.exDate ? 1 : a.exDate > b.exDate ? -1 : 0));
  if (!divs.length) return { status: 'none' };
  const ts: any[] = Array.isArray(r.timestamp) ? r.timestamp : [];
  const closes: any[] = Array.isArray(r.indicators?.quote?.[0]?.close) ? r.indicators.quote[0].close : [];
  const closePairs: Pair[] = [];
  for (let i = 0; i < ts.length; i++) {
    const t = Number(ts[i]);
    const c = closes[i];
    if (Number.isFinite(t) && typeof c === 'number' && Number.isFinite(c) && c > 0) {
      closePairs.push([new Date(t * 1000).toISOString().slice(0, 10), c]);
    }
  }
  closePairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const rateOf = (d: any) => {
    let prev: Pair | null = null;
    for (const p of closePairs) { if (p[0] < d.exDate) prev = p; else break; }
    return prev ? (d.amount / prev[1]) * 100 : null;
  };
  const recent = divs.slice(0, 3).map((d: any) => ({ ...d, rate: rateOf(d) }));
  return { status: 'ok', kind: 'last', amount: recent[0].amount, exDate: recent[0].exDate, rate: recent[0].rate, rateBasis: 'close', recent };
}

// ────────────────────────────────────────────────────────────────────────────
// 보유 종목 매수·매도 표시(사용자 요청 2026-12-02 — 증권사(M-STOCK) 차트처럼 매수 ▲(빨강)·매도 ▼(파랑), 누르면 일자·수량·가격).
// 정본은 portfolios(단일 소스) — 여기서 한 번 계산해 차트 창에는 물어본 종목 몫만 보낸다(pickTradeMarks · 매입가와 같은 길).
// 출처와 차례(같은 계좌·같은 종목·같은 날·같은 방향이면 위가 이긴다 — 같은 매매를 두 번 세지 않게):
//   ① 과표 계산기 매매(taxBaseHistory[code].events — change +매수/−매도 · purchasePrice/sellPrice)
//   ② 지난 날짜 매매 기록(holdingSnapshots[].trades — 자산검증·주문내역 사진 · k = 'stock|c:CODE')
//      ①과 ②가 같은 날·같은 방향이면 수량이 큰 쪽 하나(같은 매매를 두 곳에 넣는 경우가 흔하다).
//   ③ 기록 사이 수량 변화(holdingSnapshots 인접 diff — utils.buildQtyChangesByDate와 같은 배제 규칙: 첫 기록·baseline·
//      baselineDate 이전·삭제일 이후·manual(자산검증 정정) 제외). ①②가 그 사이(앞 기록일 초과 ~ 이번 기록일)에 같은 방향으로
//      덮는 수량만큼 뺀 나머지만 표시한다. 날짜 = 수량이 바뀐 기록일(est) · 매수 가격 = 늘어난 투자금액 ÷ 늘어난 수량(없으면 0 —
//      창이 그날 종가로 보인다). 매도 가격은 기록에 없어 0 · p = 앞 기록일(그 사이 어느 날 팔았는지 모른다 — 휴대폰 매매 내역이
//      그 사이 거래일 종가 평균을 매도단가로, mobileTrades.closeAvgPx · 사용자 요청 2026-12-15).
// ⚠️ 과표 계산기에 날짜 있는 매매가 하나라도 있는 종목(그 계좌)은 ①만 — ②③은 그리지 않는다(사용자 확정 2026-12-14: 휴대폰 깃발·매매 내역 =
//    PC 과표 계산기 · 계좌 표 수량을 늦게 고치면 ③이 고친 날에 없는 매매를 만든다 — 11.24 매도 400주를 표에 11.27에 넣자 「11.27 매도 393주」가
//    생겼고 PC 계산기엔 없어 지울 곳도 없었다). 계산기가 없는 종목(해외 등)만 ②③ 그대로.
// ⚠️ 통화: 해외 = USD · 그 외 = KRW(holdingsFor와 같은 시장 판정 — tradeMarksFor). 이 파일은 import 0.
export type TradeMark = { d: string; side: 'b' | 's'; qty: number; px: number; acct: string; cur: 'KRW' | 'USD'; est?: 1; p?: string };
const MAX_MARK_PER_KEY = 400;
const ISO_D = /^\d{4}-\d{2}-\d{2}$/;
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

export function buildTradeMarks(portfolios: any): Record<string, TradeMark[]> {
  const out: Record<string, TradeMark[]> = {};
  const list = Array.isArray(portfolios) ? portfolios : [];
  for (const p of list) {
    if (!p || typeof p !== 'object' || p.deletedAt || p.isTest) continue;
    const type = p.accountType || 'portfolio';
    if (HOLD_SKIP_ACCOUNTS.includes(type)) continue;
    const overseas = type === 'overseas';
    const cur: 'KRW' | 'USD' = overseas ? 'USD' : 'KRW';
    const acct = typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 40) : '계좌';
    // ①② 기록된 매매 — 출처별로 모은 뒤 같은 날·같은 방향은 큰 쪽 하나
    const bySrc: Map<string, { qty: number; pq: number; pw: number }>[] = [new Map(), new Map()];
    const put = (si: number, key: string, d: string, side: 'b' | 's', qty: number, px: number) => {
      if (!key || !ISO_D.test(d) || !(qty > 0)) return;
      const m = bySrc[si];
      const k = `${key}|${d}|${side}`;
      const e = m.get(k) || { qty: 0, pq: 0, pw: 0 };
      e.qty += qty;
      if (px > 0) { e.pq += qty; e.pw += px * qty; }
      m.set(k, e);
    };
    const tbh = p.taxBaseHistory && typeof p.taxBaseHistory === 'object' ? p.taxBaseHistory : {};
    const taxKeys = new Set<string>();   // 과표 계산기에 날짜 있는 매매가 있는 종목 — ①만
    for (const code of Object.keys(tbh)) {
      const key = holdingKey(code);
      const evs = tbh[code] && Array.isArray(tbh[code].events) ? tbh[code].events : [];
      for (const e of evs) {
        if (!e) continue;
        const ch = holdNum(e.change);
        if (!ch) continue;
        const d = String(e.date || '');
        if (key && ISO_D.test(d)) taxKeys.add(key);
        put(0, key, d, ch > 0 ? 'b' : 's', Math.abs(ch), holdNum(ch > 0 ? e.purchasePrice : e.sellPrice));
      }
    }
    const snapsAll = (Array.isArray(p.holdingSnapshots) ? p.holdingSnapshots : []).filter((s: any) => s && ISO_D.test(String(s.date)));
    for (const s of snapsAll) {
      for (const t of Array.isArray(s.trades) ? s.trades : []) {
        if (!t) continue;
        const m = /^(stock|fund)\|c:(.+)$/.exec(String(t.k || ''));
        if (!m) continue;
        const key = holdingKey(m[2]);
        if (taxKeys.has(key)) continue;
        const side = t.side === 'buy' ? 'b' : t.side === 'sell' ? 's' : null;
        if (side) put(1, key, s.date, side, Math.abs(holdNum(t.qty)), holdNum(t.price));
      }
    }
    // ② 매매 기록(tradeLog — 주문내역 사진으로 넣은 매매. 계좌 수량·평균단가·예수금은 바꾸지 않는다)
    for (const t of Array.isArray(p.tradeLog) ? p.tradeLog : []) {
      if (!t || t.del) continue;
      const m = /^(stock|fund)\|c:(.+)$/.exec(String(t.k || ''));
      if (!m) continue;
      const key = holdingKey(m[2]);
      if (taxKeys.has(key)) continue;
      const side = t.side === 'buy' ? 'b' : t.side === 'sell' ? 's' : null;
      if (side) put(1, key, String(t.d || ''), side, Math.abs(holdNum(t.qty)), holdNum(t.price));
    }
    const rec = new Map<string, { qty: number; px: number }>();
    for (const k of new Set([...bySrc[0].keys(), ...bySrc[1].keys()])) {
      const a = bySrc[0].get(k), b = bySrc[1].get(k);
      const e = !a ? b! : !b ? a : (b.qty > a.qty ? b : a);
      const other = e === a ? b : a;
      const pw = e.pq > 0 ? e.pw / e.pq : other && other.pq > 0 ? other.pw / other.pq : 0;
      rec.set(k, { qty: r6(e.qty), px: pw });
    }
    const marks: Record<string, TradeMark[]> = {};
    const push = (key: string, m: TradeMark) => { (marks[key] = marks[key] || []).push(m); };
    for (const [k, v] of rec) {
      const [key, d, side] = k.split('|');
      push(key, { d, side: side as 'b' | 's', qty: v.qty, px: v.px > 0 ? v.px : 0, acct, cur });
    }
    // ③ 기록 사이 수량 변화
    const sorted = [...snapsAll].filter((s: any) => Array.isArray(s.items)).sort((a: any, b: any) => String(a.date).localeCompare(String(b.date)));
    const baselineDate = p.baselineDate || '';
    const sumOf = (items: any[]) => {
      const m = new Map<string, { qty: number; cost: number }>();
      for (const it of items || []) {
        if (!it || (it.type !== 'stock' && it.type !== 'fund')) continue;
        const key = holdingKey(it.code);
        if (!key) continue;
        const qty = holdNum(it.quantity);
        let cost: number;
        if (it.type === 'fund') cost = holdNum(it.investAmount);
        else if (overseas) { const usd = it.investAmountUsd; cost = usd === null || usd === undefined || usd === '' ? holdNum(it.purchasePrice) * qty : holdNum(usd); }
        else { const inv = holdNum(it.investAmount); cost = inv > 0 ? inv : holdNum(it.purchasePrice) * qty; }
        const e = m.get(key) || { qty: 0, cost: 0 };
        e.qty += qty; e.cost += cost;
        m.set(key, e);
      }
      return m;
    };
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1], s = sorted[i];
      if (s.kind === 'baseline' || s.kind === 'manual') continue;
      if (baselineDate && s.date <= baselineDate) continue;
      const a = sumOf(prev.items), b = sumOf(s.items);
      for (const key of new Set([...a.keys(), ...b.keys()])) {
        if (taxKeys.has(key)) continue;
        const x = a.get(key) || { qty: 0, cost: 0 }, y = b.get(key) || { qty: 0, cost: 0 };
        const dq = r6(y.qty - x.qty);
        if (!dq) continue;
        const side: 'b' | 's' = dq > 0 ? 'b' : 's';
        let covered = 0;
        for (const m of marks[key] || []) if (!m.est && m.side === side && m.d > prev.date && m.d <= s.date) covered += m.qty;
        const left = r6(Math.abs(dq) - covered);
        if (!(left > 0)) continue;
        const dc = y.cost - x.cost;
        const px = side === 'b' && !covered && dc > 0 ? dc / dq : 0;
        push(key, { d: s.date, side, qty: left, px: Number.isFinite(px) && px > 0 ? px : 0, acct, cur, est: 1, ...(String(prev.date) < String(s.date) ? { p: String(prev.date) } : {}) });
      }
    }
    for (const key of Object.keys(marks)) {
      const arr = marks[key].sort((m, n) => m.d.localeCompare(n.d) || (m.side === n.side ? 0 : m.side === 'b' ? -1 : 1));
      out[key] = [...(out[key] || []), ...arr].slice(-MAX_MARK_PER_KEY);
    }
  }
  for (const key of Object.keys(out)) out[key].sort((m, n) => m.d.localeCompare(n.d));
  return out;
}

/** 요청한 종목 코드의 매매 표시만 골라 낸다(차트 창에 계좌 전체를 보내지 않는다). */
export function pickTradeMarks(map: any, codes: any): Record<string, TradeMark[]> {
  const out: Record<string, TradeMark[]> = {};
  if (!map || typeof map !== 'object' || !Array.isArray(codes)) return out;
  for (const c of codes.slice(0, MAX_HOLD_KEYS)) {
    const key = holdingKey(c);
    if (key && Array.isArray(map[key]) && map[key].length) out[key] = map[key];
  }
  return out;
}

/** 창 사이 메시지로 받은 매매 표시 정리 — 모양이 틀린 항목은 버린다. null·배열·원시값 → null('아직 모른다'). */
export function normalizeTradeMarks(raw: any): Record<string, TradeMark[]> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Record<string, TradeMark[]> = {};
  let n = 0;
  for (const k of Object.keys(raw)) {
    if (n >= MAX_HOLD_KEYS) break;
    const key = holdingKey(k);
    if (!key) continue;
    const good: TradeMark[] = [];
    for (const m of Array.isArray(raw[k]) ? raw[k] : []) {
      if (good.length >= MAX_MARK_PER_KEY) break;
      if (!m || typeof m !== 'object' || typeof m.d !== 'string' || !ISO_D.test(m.d)) continue;
      if (m.side !== 'b' && m.side !== 's') continue;
      if (m.cur !== 'KRW' && m.cur !== 'USD') continue;
      const qty = typeof m.qty === 'number' && Number.isFinite(m.qty) && m.qty > 0 ? m.qty : 0;
      if (!qty) continue;
      const px = typeof m.px === 'number' && Number.isFinite(m.px) && m.px > 0 ? m.px : 0;
      const acct = typeof m.acct === 'string' && m.acct.trim() ? m.acct.trim().slice(0, 40) : '계좌';
      good.push({ d: m.d, side: m.side, qty, px, acct, cur: m.cur, ...(m.est ? { est: 1 as const } : {}), ...(m.est && typeof m.p === 'string' && ISO_D.test(m.p) && m.p < m.d ? { p: m.p } : {}) });
    }
    if (good.length) { out[key] = good; n++; }
  }
  return out;
}

/** 차트 한 종목의 매매 표시 — 통화가 시장과 맞는 것만(원화 매매를 달러 차트에 찍지 않는다). */
export function tradeMarksFor(map: any, code: any, market: any): TradeMark[] {
  const key = holdingKey(code);
  if (!key || !map || typeof map !== 'object') return [];
  const cur = market === 'us' ? 'USD' : 'KRW';
  return (Array.isArray(map[key]) ? map[key] : []).filter((m: any) => m && m.cur === cur);
}

/**
 * 차트 날짜 줄(rows의 date — 오름차순)에 매매 표시를 놓는다 — 같은 날짜·같은 방향은 한 점(수량 합 · 가격 = 가격 있는 것의 가중평균 ·
 * 계좌 목록). 기록일이 휴장일이면 그 뒤 첫 거래일에 · 차트 구간 밖은 뺀다. 반환은 날짜순.
 * from(선택) = 첫 자리가 덮는 시작일(주봉·월봉은 dates = 봉의 마지막 거래일이라 첫 봉 안의 앞쪽 매매가 빠지지 않게).
 */
export function placeTradeMarks(marks: TradeMark[], dates: string[], from?: string): { date: string; d: string; side: 'b' | 's'; qty: number; px: number; accts: string[]; est: boolean }[] {
  const ds = (Array.isArray(dates) ? dates : []).filter(d => typeof d === 'string' && ISO_D.test(d));
  if (!ds.length || !Array.isArray(marks)) return [];
  const first = typeof from === 'string' && ISO_D.test(from) && from < ds[0] ? from : ds[0], last = ds[ds.length - 1];
  const at = (d: string) => { let lo = 0, hi = ds.length - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (ds[mid] < d) lo = mid + 1; else hi = mid; } return ds[lo] >= d ? ds[lo] : ''; };
  const agg = new Map<string, { date: string; d: string; side: 'b' | 's'; qty: number; pq: number; pw: number; accts: string[]; est: boolean }>();
  for (const m of marks) {
    if (!m || m.d < first || m.d > last) continue;
    const date = at(m.d);
    if (!date) continue;
    const k = `${date}|${m.side}`;
    const e = agg.get(k) || { date, d: m.d, side: m.side, qty: 0, pq: 0, pw: 0, accts: [], est: true };
    e.qty = r6(e.qty + m.qty);
    if (m.px > 0) { e.pq += m.qty; e.pw += m.px * m.qty; }
    if (!e.accts.includes(m.acct)) e.accts.push(m.acct);
    if (!m.est) e.est = false;
    if (m.d < e.d) e.d = m.d;
    agg.set(k, e);
  }
  return [...agg.values()].sort((a, b) => a.date.localeCompare(b.date) || (a.side === 'b' ? -1 : 1))
    .map(e => ({ date: e.date, d: e.d, side: e.side, qty: e.qty, px: e.pq > 0 ? e.pw / e.pq : 0, accts: e.accts, est: e.est }));
}

/**
 * 계좌 수익률 차트의 비교 종목 매수·매도 표시(사용자 요청 2026-12-03 — 종목 차트 창과 같은 ▲ 매수 · ▼ 매도, 누르면 일자·수량·가격).
 * rows = 차트 행(`comp{n}Rate` = 선 높이 % · `comp{n}Point` = 종가), comps = compStocks(n = 배열 순서 + 1 — 꺼진 칩도 번호를 먹는다),
 * trades = buildTradeMarks([이 계좌]), market = 'us'(해외 계좌) | 'kr'.
 * 반환 = 켜진 비교 종목의 표시 [{ key, idx, date, y, m, px, byClose }] — 차트 창 tradeDots와 같은 규칙:
 * 선이 있는 날짜에만(placeTradeMarks — 휴장일 기록은 다음 거래일 · 구간 밖 제외) · 가격이 없는 기록은 그날 종가(byClose) ·
 * 수량 변화로 잡은 매수 가격이 그날 종가에서 30% 넘게 벗어나면 종가.
 */
export function compTradeDots(rows: any, comps: any, trades: any, market: any): any[] {
  const list = Array.isArray(rows) ? rows : [];
  const out: any[] = [];
  (Array.isArray(comps) ? comps : []).forEach((c: any, i: number) => {
    if (!c || typeof c !== 'object' || !c.active || typeof c.code !== 'string' || !c.code.trim()) return;
    const marks = tradeMarksFor(trades, c.code, market);
    if (!marks.length) return;
    const rk = `comp${i + 1}Rate`, pk = `comp${i + 1}Point`;
    const byDate = new Map<string, any>();
    for (const r of list) {
      if (!r || typeof r !== 'object' || typeof r.date !== 'string') continue;
      const v = r[rk];
      if (typeof v === 'number' && Number.isFinite(v)) byDate.set(r.date, r);
    }
    placeTradeMarks(marks, [...byDate.keys()].sort()).forEach((m, j) => {
      const r = byDate.get(m.date);
      const p = r[pk];
      const close = typeof p === 'number' && Number.isFinite(p) && p > 0 ? p : 0;
      const odd = m.est && m.px > 0 && close > 0 && Math.abs(m.px / close - 1) > 0.3;
      out.push({ key: `tm-${i}-${j}`, idx: i, date: m.date, y: r[rk], m, px: m.px > 0 && !odd ? m.px : close, byClose: !(m.px > 0) || !!odd });
    });
  });
  return out;
}

// ── 휴대폰 화면 종목 차트 = 봉 차트(사용자 영상 2026-12-03 — M-STOCK 「차트」 화면처럼 봉·거래량·이동평균·평균단가·매수·매도) ──
// 봉 = { d(첫 거래일), end(마지막 거래일), o, h, l, c, v } · 날짜 오름차순 · 일봉은 d === end.
export type Candle = { d: string; end: string; o: number; h: number; l: number; c: number; v: number };
const candleOf = (d: string, o: number, h: number, l: number, c: number, v: number): Candle | null => {
  if (!ISO_D.test(d) || !(c > 0) || !Number.isFinite(c)) return null;
  const oo = o > 0 && Number.isFinite(o) ? o : c;
  const hh = Math.max(h > 0 && Number.isFinite(h) ? h : c, oo, c);
  const ll = Math.min(l > 0 && Number.isFinite(l) ? l : c, oo, c);
  return { d, end: d, o: oo, h: hh, l: ll, c, v: v > 0 && Number.isFinite(v) ? v : 0 };
};
const candleSort = (byDate: Map<string, Candle>): Candle[] => [...byDate.values()].sort((a, b) => (a.d < b.d ? -1 : 1));

/** 네이버 fchart 글(`<item data="YYYYMMDD|시가|고가|저가|종가|거래량" />`) → 일봉. 같은 날짜는 뒤의 것. */
export function parseFchartCandles(text: any): Candle[] {
  const byDate = new Map<string, Candle>();
  if (typeof text !== 'string') return [];
  const parts = text.split('<item data="');
  for (let i = 1; i < parts.length; i++) {
    const f = parts[i].split('"')[0].split('|');
    if (f.length < 5 || !/^\d{8}$/.test(f[0])) continue;
    const d = `${f[0].slice(0, 4)}-${f[0].slice(4, 6)}-${f[0].slice(6, 8)}`;
    const k = candleOf(d, +f[1], +f[2], +f[3], +f[4], +(f[5] || 0));
    if (k) byDate.set(d, k);
  }
  return candleSort(byDate);
}

/**
 * 야후 chart 응답(interval=1d) → 일봉. 날짜는 거래소 시간(meta.gmtoffset) · 종가 없는 칸은 뺀다.
 * 야후의 시가·고가·저가·종가는 주식 분할을 과거로 소급한 값이다 — 응답에 분할(events.splits, `events=split`로 받음)이 있으면
 * 분할 날짜 앞의 봉에 분할 비율(numerator/denominator)을 곱해 **그날의 실제 가격**으로 되돌린다(사용자 요구 2026-12-03 — 수정주가 말고 실제 종가).
 */
export function parseYahooCandles(json: any): Candle[] {
  const r = json && json.chart && Array.isArray(json.chart.result) ? json.chart.result[0] : null;
  const ts = r && Array.isArray(r.timestamp) ? r.timestamp : [];
  const q = r && r.indicators && Array.isArray(r.indicators.quote) ? r.indicators.quote[0] || {} : {};
  const off = Number(r && r.meta && r.meta.gmtoffset) || 0;
  const at = (a: any, i: number) => (Array.isArray(a) && a[i] != null ? Number(a[i]) : 0);
  const dayOf = (t: number) => new Date((t + off) * 1000).toISOString().slice(0, 10);
  const splits: { d: string; f: number }[] = [];
  const ev = r && r.events && r.events.splits && typeof r.events.splits === 'object' ? r.events.splits : null;
  if (ev) {
    for (const s of Object.values(ev) as any[]) {
      const t = Number(s && s.date), num = Number(s && s.numerator), den = Number(s && s.denominator);
      if (Number.isFinite(t) && num > 0 && den > 0 && Number.isFinite(num / den) && num !== den) splits.push({ d: dayOf(t), f: num / den });
    }
  }
  const byDate = new Map<string, Candle>();
  for (let i = 0; i < ts.length; i++) {
    const t = Number(ts[i]);
    if (!Number.isFinite(t)) continue;
    const d = dayOf(t);
    let f = 1;
    for (const s of splits) if (d < s.d) f *= s.f;
    const k = candleOf(d, at(q.open, i) * f, at(q.high, i) * f, at(q.low, i) * f, at(q.close, i) * f, at(q.volume, i));
    if (k) {
      if (f !== 1) { k.o = r6(k.o); k.h = r6(k.h); k.l = r6(k.l); k.c = r6(k.c); }
      byDate.set(d, k);
    }
  }
  return candleSort(byDate);
}

/**
 * 수정주가 봉(네이버 fchart — 뒤에 생긴 분배금·권리락·분할을 과거로 소급해 낮춘 값) → **그날의 실제 가격** 봉.
 * 같은 날 실제 종가 a ÷ 수정 종가 c 를 그날 시가·고가·저가에도 곱한다(수정주가는 그날 네 값에 같은 비율을 곱한 것이다).
 * 실제 종가가 없는 날은 앞·뒤 가장 가까운 날의 비율 가운데 그날 값이 두 이웃 날의 실제 종가와 더 이어지는 쪽(실제 가격은 수정 사유가 생긴 날에도
 * 끊기지 않는다 — 수정주가만 그날 뚝 떨어진다) · 한쪽만 있으면 그쪽 · 실제 종가가 하나도 없으면 그대로(matched 0).
 * 마지막 봉은 비율 1(그 뒤에 생긴 일이 없으니 수정주가 = 실제 가격 · 장중이면 현재가) — 실제 종가 자료의 같은 날 값보다 봉을 믿는다.
 * 봉에 없는 날의 실제 종가(첫 봉 이후)는 종가만 있는 봉으로 더한다. 거래량은 그대로. round = 원 단위 반올림(국내).
 * closes = [[YYYY-MM-DD, 종가], …] 또는 { YYYY-MM-DD: 종가 }.
 */
export function rebaseCandles(candles: any, closes: any, round: any = false): { rows: Candle[]; matched: number } {
  const list: Candle[] = (Array.isArray(candles) ? candles : []).filter((k: any) => k && ISO_D.test(k.d) && k.c > 0 && Number.isFinite(k.c));
  const raw = Array.isArray(closes) ? closes : closes && typeof closes === 'object' ? Object.entries(closes).map(([d, v]) => [d, Number(v)]) : [];
  const act = new Map<string, number>();
  for (const p of goodPairs(raw)) if (ISO_D.test(p[0])) act.set(p[0], p[1]);
  const rnd = (v: number) => (round ? Math.round(v) : r6(v));
  const last = list.length - 1;
  const fac: (number | null)[] = list.map((k, i) => (i < last && act.has(k.d) ? (act.get(k.d) as number) / k.c : null));
  const matched = fac.filter((f) => f != null).length;
  if (!matched) return { rows: list.map((k) => ({ ...k })), matched: 0 };
  fac[last] = 1;
  const known = fac.slice();
  const prevAt: number[] = [], nextAt: number[] = [];
  for (let i = 0, j = -1; i < known.length; i++) { prevAt.push(j); if (known[i] != null) j = i; }
  for (let i = known.length - 1, j = -1; i >= 0; i--) { nextAt[i] = j; if (known[i] != null) j = i; }
  const gap = (v: number, idx: number) => Math.abs(Math.log(v / (list[idx].c * (known[idx] as number))));
  for (let i = 0; i < fac.length; i++) {
    if (known[i] != null) continue;
    const j = prevAt[i], m = nextAt[i];
    if (j < 0 || m < 0) { fac[i] = known[j < 0 ? m : j]; continue; }
    const fj = known[j] as number, fm = known[m] as number;
    const cost = (f: number) => gap(list[i].c * f, j) + gap(list[i].c * f, m);
    fac[i] = Math.abs(fj / fm - 1) < 1e-9 || cost(fm) <= cost(fj) ? fm : fj;
  }
  const byDate = new Map<string, Candle>();
  list.forEach((k, i) => {
    const f = fac[i] as number;
    const c = i < last && act.has(k.d) ? (act.get(k.d) as number) : rnd(k.c * f);
    const o = rnd(k.o * f), h = rnd(k.h * f), l = rnd(k.l * f);
    byDate.set(k.d, { d: k.d, end: k.end || k.d, o, h: Math.max(h, o, c), l: Math.min(l, o, c), c, v: k.v });
  });
  const first = list.length ? list[0].d : '';
  for (const [d, v] of act) if (d >= first && !byDate.has(d)) byDate.set(d, { d, end: d, o: v, h: v, l: v, c: v, v: 0 });
  return { rows: candleSort(byDate), matched };
}

/** 십자선 봉 자리 — 그림 안 x(px) → 보이는 구간 [start, end) 안의 봉 번호(가장자리는 끝 봉). 봉이 없으면 -1. */
export function crossIndexAt(x: any, start: any, end: any, sw: any): number {
  const a = Math.floor(Number(start)), b = Math.floor(Number(end)), w = Number(sw);
  if (!(b > a) || !(w > 0) || !Number.isFinite(Number(x))) return -1;
  return Math.max(a, Math.min(b - 1, a + Math.floor(Number(x) / w)));
}

const WEEK_KO = ['일', '월', '화', '수', '목', '금', '토'];
/** 십자선 창의 날짜 — 일봉 = 2026.11.17 (화) · 주봉 = 2026.11.17 ~ 11.21 · 월봉 = 2026.11. */
export function candleDateLabel(k: any, unit: any): string {
  const d = k && typeof k.d === 'string' && ISO_D.test(k.d) ? k.d : '';
  if (!d) return '';
  const end = typeof k.end === 'string' && ISO_D.test(k.end) ? k.end : d;
  const dot = (s: string) => s.replace(/-/g, '.');
  if (unit === 'month') return dot(d.slice(0, 7));
  if (unit === 'week') return end !== d ? `${dot(d)} ~ ${end.slice(5, 7)}.${end.slice(8, 10)}` : dot(d);
  return `${dot(d)} (${WEEK_KO[new Date(`${d}T00:00:00Z`).getUTCDay()]})`;
}

/** 앞 봉 종가 대비 등락률(%) — 첫 봉·값이 없으면 null. */
export function candleChange(candles: any, i: any): number | null {
  const list = Array.isArray(candles) ? candles : [];
  const j = Math.floor(Number(i));
  if (!(j >= 1) || j >= list.length) return null;
  const a = Number(list[j - 1] && list[j - 1].c), b = Number(list[j] && list[j].c);
  return a > 0 && b > 0 ? r6((b / a - 1) * 100) : null;
}

/** 종가만 있는 봉(시가 = 고가 = 저가 = 종가 · 거래량 0 — 봉 자료를 못 받은 날·거래정지일) — 십자선 창이 시가·고가·저가를 「-」로. */
export function candleCloseOnly(k: any): boolean {
  return !!k && k.c > 0 && !(k.v > 0) && k.o === k.c && k.h === k.c && k.l === k.c;
}

/** 종가만 있을 때(봉 자료를 못 받음) — 시가·고가·저가 = 종가 · 거래량 0. */
export function candlesFromCloses(pairs: any): Candle[] {
  const byDate = new Map<string, Candle>();
  for (const p of goodPairs(pairs)) { const k = candleOf(p[0], p[1], p[1], p[1], p[1], 0); if (k) byDate.set(p[0], k); }
  return candleSort(byDate);
}

/** 일봉 → 주봉(월요일 시작 주) · 월봉. unit = 'day' | 'week' | 'month'. 봉 = 첫 시가 · 최고 · 최저 · 마지막 종가 · 거래량 합. */
export function groupCandles(daily: any, unit: any): Candle[] {
  const list: Candle[] = (Array.isArray(daily) ? daily : []).filter((k: any) => k && ISO_D.test(k.d) && k.c > 0);
  if (unit !== 'week' && unit !== 'month') return list.map((k) => ({ ...k }));
  const keyOf = (d: string) => {
    if (unit === 'month') return d.slice(0, 7);
    const t = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
    return new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10);
  };
  const out: Candle[] = [];
  let key = '';
  for (const k of list) {
    const g = keyOf(k.d);
    const last = out[out.length - 1];
    if (last && g === key) {
      last.end = k.end || k.d; last.h = Math.max(last.h, k.h); last.l = Math.min(last.l, k.l); last.c = k.c; last.v += k.v;
    } else {
      key = g;
      out.push({ d: k.d, end: k.end || k.d, o: k.o, h: k.h, l: k.l, c: k.c, v: k.v });
    }
  }
  return out;
}

/** 종가 단순 이동평균 — 봉과 같은 길이 · 앞쪽 n-1개는 null. */
export function candleMA(candles: any, n: any): (number | null)[] {
  const list = Array.isArray(candles) ? candles : [];
  const w = Math.floor(Number(n));
  const out: (number | null)[] = [];
  let sum = 0;
  for (let i = 0; i < list.length; i++) {
    sum += list[i].c;
    if (i >= w) sum -= list[i - w].c;
    out.push(w > 0 && i >= w - 1 ? r6(sum / w) : null);
  }
  return out;
}

/**
 * 봉 위 매수·매도 깃발 — 봉의 마지막 거래일(end)로 placeTradeMarks(같은 봉·같은 방향은 한 깃발 · 휴장일 기록은 다음 봉).
 * 깃발 높이 = 매매 가격(M-STOCK처럼 그 가격을 가리킨다 — 봉의 고가·저가 안으로) · 가격이 없거나 수량 변화로 잡은 가격이 종가에서 30% 넘게 벗어나면 종가(byClose).
 * 반환 = [{ key, i(봉 자리), y, m, px, byClose }].
 */
export function candleTradeDots(candles: any, marks: any): any[] {
  const list: Candle[] = Array.isArray(candles) ? candles : [];
  const at = new Map<string, number>();
  list.forEach((k, i) => at.set(k.end || k.d, i));
  return placeTradeMarks(Array.isArray(marks) ? marks : [], list.map((k) => k.end || k.d), list.length ? list[0].d : undefined).map((m, j) => {
    const i = at.get(m.date) as number;
    const k = list[i];
    const odd = m.est && m.px > 0 && Math.abs(m.px / k.c - 1) > 0.3;
    const px = m.px > 0 && !odd ? m.px : k.c;
    return { key: `tm-${j}`, i, y: Math.min(k.h, Math.max(k.l, px)), m, px, byClose: !(m.px > 0) || !!odd };
  });
}

/** 보이는 봉(from ~ to, 양끝 포함) 중 최고가·최저가 봉 — 같은 값이면 앞의 봉. */
export function candleExtremes(candles: any, from: any, to: any): { hi: { i: number; v: number }; lo: { i: number; v: number } } | null {
  const list: Candle[] = Array.isArray(candles) ? candles : [];
  const a = Math.max(0, Math.floor(Number(from) || 0)), b = Math.min(list.length - 1, Math.floor(Number(to)));
  if (!(b >= a)) return null;
  let hi = { i: a, v: list[a].h }, lo = { i: a, v: list[a].l };
  for (let i = a + 1; i <= b; i++) {
    if (list[i].h > hi.v) hi = { i, v: list[i].h };
    if (list[i].l < lo.v) lo = { i, v: list[i].l };
  }
  return { hi, lo };
}

/**
 * 비교 선(lineMode)의 보이는 구간 최고·최저(사용자 요청 2026-12-20 — 「비교」에서도 키움처럼 저점 대비·고점 대비 %) — 값 배열(null = 그날 값 없음)의
 * from~to 가운데 가장 큰·작은 값과 자리(같으면 앞쪽). 값이 하나도 없으면 null.
 */
export function valueExtremes(vals: any, from: any, to: any): { hi: { i: number; v: number }; lo: { i: number; v: number } } | null {
  const list: any[] = Array.isArray(vals) ? vals : [];
  const a = Math.max(0, Math.floor(Number(from) || 0)), b = Math.min(list.length - 1, Math.floor(Number(to)));
  let hi: { i: number; v: number } | null = null, lo: { i: number; v: number } | null = null;
  for (let i = a; i <= b; i++) {
    if (list[i] == null) continue;
    const v = Number(list[i]);
    if (!Number.isFinite(v) || !(v > 0)) continue;
    if (!hi || v > hi.v) hi = { i, v };
    if (!lo || v < lo.v) lo = { i, v };
  }
  return hi && lo ? { hi, lo } : null;
}

/** 값 배열의 to 쪽부터 거슬러 처음 만나는 값(from까지) — 비교 선의 최고·최저 % 기준가. 없으면 0. */
export function lastValueIn(vals: any, from: any, to: any): number {
  const list: any[] = Array.isArray(vals) ? vals : [];
  const a = Math.max(0, Math.floor(Number(from) || 0));
  for (let i = Math.min(list.length - 1, Math.floor(Number(to))); i >= a; i--) {
    if (list[i] == null) continue;
    const v = Number(list[i]);
    if (Number.isFinite(v) && v > 0) return v;
  }
  return 0;
}

// 종목 차트 「비교」 수익률 보기(사용자 요청 2026-12-20 — 「두 종목을 기간 대비 수익률로」): 보이는 구간의 첫 값(0보다 큰 첫 값) = 0% 기준 ·
// 값마다 (값 ÷ 기준 − 1) × 100 · 기준이 없으면 0
export function firstValueIn(vals: any, from: any, to: any): number {
  const list: any[] = Array.isArray(vals) ? vals : [];
  const b = Math.min(list.length - 1, Math.floor(Number(to)));
  for (let i = Math.max(0, Math.floor(Number(from) || 0)); i <= b; i++) {
    if (list[i] == null) continue;
    const v = Number(list[i]);
    if (Number.isFinite(v) && v > 0) return v;
  }
  return 0;
}
export function pctFrom(v: any, base: any): number | null {
  const x = Number(v), b = Number(base);
  return v != null && Number.isFinite(x) && x > 0 && b > 0 ? (x / b - 1) * 100 : null;
}

/**
 * 보이는 구간 최고·최저의 기준가(사용자 요청 2026-12-14 — 키움 차트처럼): 오른쪽 끝이 마지막 봉이면 현재가(없으면 마지막 종가) ·
 * 옛날 쪽으로 옮겼으면 보이는 마지막 봉 종가. end = 보이는 마지막 봉 다음 자리(start + count).
 */
export function chartRefPrice(candles: any, end: any, now: any): number {
  const list: Candle[] = Array.isArray(candles) ? candles : [];
  const n = list.length, e = Math.floor(Number(end));
  if (!(n > 0) || !(e >= 1)) return 0;
  if (e >= n) return Number(now) > 0 ? Number(now) : Number(list[n - 1].c) || 0;
  return Number(list[e - 1].c) || 0;
}

/**
 * 최고·최저 % (키움 「최고 393.88(-31.43%)」·「최저 262.07(3.05%)」와 같은 셈) — hi = 기준가 ÷ 최고 − 1 · lo = 기준가 ÷ 최저 − 1 ·
 * drop = 최저 ÷ 최고 − 1(최고점에서 최저점까지 — 사용자 요청 2026-12-14). 값이 없으면 null.
 */
export function extremeRates(hi: any, lo: any, ref: any): { hi: number | null; lo: number | null; drop: number | null } {
  const h = Number(hi), l = Number(lo), r = Number(ref);
  const pct = (a: number, b: number) => (a > 0 && b > 0 ? Math.round((a / b - 1) * 10000) / 100 : null);
  return { hi: pct(r, h), lo: pct(r, l), drop: pct(l, h) };
}

// ── 고점·저점 표시(사용자 요청 2026-12-23 — M-STOCK 형식 「→ 14,219(26.10.07), -22.08%」, 모든 차트 공용) ──
//    고점 = 점 위 · 저점 = 점 아래에 한 줄: 값(굵게)(날짜), 지금 값이 그 고점·저점에 견줘 몇 %. 화살표는 점에서 글 쪽을 가리킨다.

/** 표시의 뒤 글 — 「(26.10.07), -22.08%」(부호는 음수만 · 값이 없으면 날짜까지만). */
export function extremeRest(date: any, rate: any): string {
  const d = String(date || '').slice(2, 10).replace(/-/g, '.');
  const r = rate == null ? NaN : Number(rate);
  return `(${d})${Number.isFinite(r) ? `, ${r.toFixed(2)}%` : ''}`;
}

/** 글 폭 어림(글자 크기 1px당) — 한글 1 · 숫자·영문 0.6 · 점·쉼표·빈칸 0.3 · 괄호 0.35 · % 0.85. */
export function extremeEm(text: any): number {
  let w = 0;
  for (const ch of String(text ?? '')) w += /[가-힣]/.test(ch) ? 1 : /[.,:\s·]/.test(ch) ? 0.3 : /[()]/.test(ch) ? 0.35 : ch === '%' ? 0.85 : 0.6;
  return w * 1.03;
}

/**
 * [날짜, 값] 목록(시간 순 · 값 > 0만)의 고점·저점과 지금 값(ref — 없으면 마지막 값) 대비 % · 같은 값이면 앞쪽.
 * 값이 2개 미만이거나 고점과 저점이 같으면 null. 셈은 extremeRates 하나(휴대폰 종목 차트와 같다).
 */
export function pairExtremes(pairs: any, ref: any = 0): { hi: { d: string; v: number; rate: number | null }; lo: { d: string; v: number; rate: number | null } } | null {
  const w = (Array.isArray(pairs) ? pairs : []).filter((p) => Array.isArray(p) && p[1] != null && Number.isFinite(Number(p[1])) && Number(p[1]) > 0);
  const e = w.length > 1 ? valueExtremes(w.map((p) => p[1]), 0, w.length - 1) : null;
  if (!e || !(e.hi.v > e.lo.v)) return null;
  const rt = extremeRates(e.hi.v, e.lo.v, Number(ref) > 0 ? ref : w[w.length - 1][1]);
  return { hi: { d: String(w[e.hi.i][0]), v: e.hi.v, rate: rt.hi }, lo: { d: String(w[e.lo.i][0]), v: e.lo.v, rate: rt.lo } };
}

/** 수익률(%) 선의 고점·저점 — v = 그날 수익률(%) · rate = 그날부터 지금까지 (1 + 지금) ÷ (1 + 그날) − 1. */
export function rateExtremes(pairs: any): { hi: { d: string; v: number; rate: number | null }; lo: { d: string; v: number; rate: number | null } } | null {
  const w = (Array.isArray(pairs) ? pairs : []).filter((p) => Array.isArray(p) && p[1] != null && Number.isFinite(Number(p[1])));
  const e = pairExtremes(w.map((p) => [p[0], 1 + Number(p[1]) / 100]));
  return e && { hi: { ...e.hi, v: (e.hi.v - 1) * 100 }, lo: { ...e.lo, v: (e.lo.v - 1) * 100 } };
}

export type ExtremeLine = { key: string; rate: string; price?: string; color: string; fmt: (v: number) => string };
/**
 * 수익률 차트 행(rows — date 와 수익률 % 칸)에서 선마다 고점·저점 표시 목록 — 휴대폰 수익률 · PC 계좌 · PC 통합 차트가 같이 쓴다.
 * price 가 있으면(비교 종목) 그 칸의 종가로 고점·저점을 찾고 값도 종가로, 없으면(나의 수익률) 수익률로. 자리(v)는 늘 그날 수익률 칸의 값.
 * 선이 하나면 고점 up·저점 down 색, 여럿이면 그 선의 색 — 어느 선의 표시인지 보이게.
 */
export function rowExtremes(rows: any, lines: any, up = '#f87171', down = '#60a5fa'): { key: string; kd: 'hi' | 'lo'; d: string; v: number; val: string; rest: string; color: string; dot: boolean }[] {
  const rs = Array.isArray(rows) ? rows.filter((r) => r && r.date) : [];
  const ls: ExtremeLine[] = (Array.isArray(lines) ? lines : []).filter(Boolean);
  const at = new Map(rs.map((r) => [String(r.date), r]));
  return ls.flatMap((l) => {
    const e = l.price ? pairExtremes(rs.filter((r) => r[l.rate] != null).map((r) => [r.date, r[l.price as string]])) : rateExtremes(rs.map((r) => [r.date, r[l.rate]]));
    if (!e) return [];
    return (['hi', 'lo'] as const).flatMap((kd) => {
      const v = Number(at.get(e[kd].d)?.[l.rate]);
      return Number.isFinite(v) ? [{ key: `${l.key}-${kd}`, kd, d: e[kd].d, v, val: l.fmt(e[kd].v), rest: extremeRest(e[kd].d, e[kd].rate), color: ls.length === 1 ? (kd === 'hi' ? up : down) : l.color, dot: true }] : [];
    });
  });
}

export type ExtremeItem = { kd: 'hi' | 'lo'; x: number; y: number; em: number; must?: boolean };
export type ExtremePlace = { side: 1 | -1; tx: number; ty: number; fs: number; ax: number | null; ay: number; lead: [number, number, number, number] | null };
const EXT_SIZES = [11.5, 10.5, 9.5];
const EXT_GAP = 10;    // 점의 가로 자리 → 글(그 사이에 화살표)
const EXT_ARROW = 6;   // 화살표 반 길이

/**
 * 표시 글의 자리 — 먼저 넘긴 것부터 놓고, 놓은 글은 다음 글이 피한다.
 * 기본 = 고점은 점 바로 위 · 저점은 점 바로 아래, 글은 자리가 넓은 쪽(왼쪽 반의 점이면 오른쪽). 그림 밖이거나 blocks(단추·이름표·앞 글)에 걸리면
 * 반대쪽 → 작은 글씨 → 한 줄 더 바깥 → 안쪽 순서로 옮기고, 점에서 떨어지면 이음 선(lead)을 준다. 끝내 자리가 없으면 null — must면 그림 안으로 밀어 넣는다.
 */
export function placeExtremes(items: any, box: any, blocks: any = []): (ExtremePlace | null)[] {
  const list: ExtremeItem[] = Array.isArray(items) ? items : [];
  const { x0, x1, y0, y1 } = box || {};
  if (!(x1 > x0) || !(y1 > y0)) return list.map(() => null);
  const taken: any[] = (Array.isArray(blocks) ? blocks : []).filter(Boolean).map((b) => ({ ...b }));
  const free = (r: any) => r.x0 >= x0 && r.x1 <= x1 && r.y0 >= y0 && r.y1 <= y1 && !taken.some((b) => r.x1 > b.x0 && r.x0 < b.x1 && r.y1 > b.y0 && r.y0 < b.y1);
  return list.map((it) => {
    const { kd, x, y, em } = it || ({} as any);
    if (![x, y, em].every(Number.isFinite) || !(em > 0)) return null;
    const up = kd === 'hi';
    const first: 1 | -1 = x < (x0 + x1) / 2 ? 1 : -1;
    const rowsOut = [0, 1, 2, 3], rowsIn = [0, 1, 2, 3];
    const baseOut = (k: number, fs: number) => (up ? y - 6 - k * (fs + 4) : y + 5 + fs * 0.8 + k * (fs + 4));
    const baseIn = (k: number, fs: number) => (up ? y + 14 + fs * 0.8 + k * (fs + 4) : y - 14 - k * (fs + 4));
    const rows = [...rowsOut.map((k) => ({ k, f: baseOut })), ...rowsIn.map((k) => ({ k: k + 9, f: (_: number, fs: number) => baseIn(k, fs) }))];
    for (const row of rows) {
      for (const fs of EXT_SIZES) {
        const ty = row.f(row.k, fs), w = em * fs;
        for (const side of [first, -first] as (1 | -1)[]) {
          const tx = x + side * EXT_GAP;
          const r = { x0: Math.min(tx, tx + side * w), x1: Math.max(tx, tx + side * w), y0: ty - fs * 0.85, y1: ty + 2 };
          // 점이 그림 끝에 붙어 있으면 화살표 반쪽은 조금 넘어가도 된다(글만 안에 있으면)
          const all = { ...r, x0: Math.min(r.x0, Math.max(x0, x - EXT_ARROW)), x1: Math.max(r.x1, Math.min(x1, x + EXT_ARROW)) };
          if (!free(all)) continue;
          taken.push({ x0: all.x0 - 3, x1: all.x1 + 3, y0: all.y0 - 1, y1: all.y1 + 1 });
          const ay = ty - fs * 0.36;
          return { side, tx, ty, fs, ax: x, ay, lead: row.k ? [x, y, x, ay + (ay < y ? 5 : -5)] : null };
        }
      }
    }
    if (!it.must) return null;
    const fs = Math.max(8.5, Math.min(EXT_SIZES[2], (x1 - x0) / em)), w = em * fs;
    const tx = Math.max(x0, Math.min(x1 - w, x - w / 2));
    // 양쪽 다 글이 안 들어가는 자리 — 점 위·아래 가운데로, 앞에 놓은 글과 겹치지 않는 줄부터(없으면 첫 줄)
    const tys = [0, 1, 2, 3, 4, 5].flatMap((k) => (up ? [y - 14 - k * (fs + 4), y + 14 + fs * 0.8 + k * (fs + 4)] : [y + 14 + fs * 0.8 + k * (fs + 4), y - 14 - k * (fs + 4)])).map((t) => Math.max(y0 + fs, Math.min(y1 - 2, t)));
    const ty = tys.find((t) => free({ x0: tx, x1: tx + w, y0: t - fs * 0.85, y1: t + 2 })) ?? tys[0];
    taken.push({ x0: tx - 3, x1: tx + w + 3, y0: ty - fs, y1: ty + 3 });
    const ly = ty < y ? ty + 3 : ty - fs;
    return { side: 1, tx, ty, fs, ax: null, ay: ty, lead: Math.abs(ly - y) > 4 ? [x, y, Math.max(tx, Math.min(tx + w, x)), ly] : null };
  });
}

/**
 * 매수·매도 깃발의 지금 손익(사용자 요청 2026-12-14) — 깃발의 평균 가격(같은 날 여러 번이면 가중평균) × 수량을 현재가와 견준다.
 * 매수 = (현재가 − 산 값) · 매도 = (판 값 − 현재가) — 판 뒤 내렸으면 판 덕에 아낀 돈(수익) · 올랐으면 덜 받은 돈(손실).
 * pct = 그 차이 ÷ 매매 가격(%) · amt = 차이 × 수량. 값이 없으면 null.
 */
export function tradeMarkPnl(side: any, px: any, qty: any, now: any): { pct: number; amt: number } | null {
  const p = Number(px), q = Number(qty), c = Number(now);
  if (!(p > 0) || !(c > 0) || !Number.isFinite(q) || q <= 0 || (side !== 'b' && side !== 's')) return null;
  const d = side === 'b' ? c - p : p - c;
  return { pct: Math.round((d / p) * 10000) / 100, amt: r6(d * q) };
}

/** 눈금 = 1·2·2.5·5 × 10ⁿ 간격(약 n칸 — M-STOCK처럼 500·1,000 단위). */
export function niceTicks(lo: any, hi: any, n: any = 4): number[] {
  const a = Number(lo), b = Number(hi), k = Number(n) > 0 ? Number(n) : 4;
  if (!Number.isFinite(a) || !Number.isFinite(b) || !(b > a)) return [];
  const raw = (b - a) / k, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  const out: number[] = [];
  for (let v = Math.ceil(a / step) * step; v <= b + step * 1e-9 && out.length < 50; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

/**
 * 관심종목 미니차트의 매수·매도 자리(사용자 요청 2026-12-03 — 내 계좌에 있는 종목이면 표시).
 * dates = 미니차트 종가 배열과 같은 순서의 날짜(오름차순). 반환 = [{ i(종가 배열 자리), side, qty, d }] — 같은 날·같은 방향은 한 점(placeTradeMarks).
 */
export function sparkTradeMarks(marks: TradeMark[], dates: any): { i: number; side: 'b' | 's'; qty: number; d: string }[] {
  const ds = Array.isArray(dates) ? dates : [];
  const at = new Map<string, number>();
  ds.forEach((d: any, i: number) => { if (typeof d === 'string' && !at.has(d)) at.set(d, i); });
  return placeTradeMarks(marks, ds).map((m) => ({ i: at.get(m.date) as number, side: m.side, qty: m.qty, d: m.d })).filter((x) => Number.isInteger(x.i));
}

// ────────────────────────────────────────────────────────────────────────────
// 휴대폰 종목 차트의 「비교」(사용자 요청 2026-12-19 — 비교 종목·지수를 찾아 넣으면 봉 대신 날마다의 종가를 잇는 선 · 실제 가격 그대로)
// ────────────────────────────────────────────────────────────────────────────

/** 「직접」 기간 → 보이는 봉 자리 { count, end }(end = 맨 오른쪽 봉 다음 자리 · null = 최신) — 휴대폰 종목 차트(사용자 요청 2026-12-20).
 *  from·to = 'YYYY-MM-DD' · to 빈 칸(또는 마지막 봉 뒤) = 최근까지 · 주·월 봉은 그 봉의 마지막 날(end)이 from 이후면 들어간다 · 그 기간에 봉이 없으면 null. */
export function candleRangeView(candles: any, from: any, to: any): { count: number; end: number | null } | null {
  const list = Array.isArray(candles) ? candles : [];
  const n = list.length;
  const f = String(from || ''), t = String(to || '');
  if (!n || !ISO_D.test(f) || (t && !ISO_D.test(t)) || (t && f > t)) return null;
  const s = list.findIndex((k) => k && String(k.end || k.d) >= f);
  if (s < 0) return null;
  let e = n;
  if (t) { e = 0; for (let i = n - 1; i >= 0; i--) if (list[i] && String(list[i].d) <= t) { e = i + 1; break; } }
  if (e <= s) return null;
  return { count: e - s, end: e >= n ? null : e };
}

/** 비교 종가 [[날짜, 종가]] → 봉마다 그날(주·월 봉은 그 봉의 마지막 날 end) 또는 그 앞 마지막 종가 · 첫 종가보다 앞이면 null.
 *  휴장일이 다른 시장(국내 ↔ 미국)은 앞 종가를 잇는다. */
export function alignCloses(candles: any, pairs: any): (number | null)[] {
  const list = Array.isArray(candles) ? candles : [];
  const w = goodPairs(pairs).slice().sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const out: (number | null)[] = [];
  let j = -1;
  for (const k of list) {
    const d = k && typeof (k.end || k.d) === 'string' ? String(k.end || k.d) : '';
    while (j + 1 < w.length && w[j + 1][0] <= d) j++;
    out.push(d && j >= 0 ? w[j][1] : null);
  }
  return out;
}

/** 비교 선의 눈금 단위 — 국내·펀드 = 원 · 해외 = 달러 · 지수 = 그 지수만의 점수(지수끼리도 크기가 달라 한 눈금에 두지 않는다). */
export function cmpUnitOf(item: any): string {
  if (item && item.idx) return `idx:${item.idx}`;
  return item && item.mk === 'us' ? 'usd' : 'krw';
}

/** 눈금 나누기(PC 종목 비교 창 「종가」 보기와 같은 규칙) — 기준 종목과 단위가 같으면 'main'(오른쪽 눈금 하나에 실제 가격 그대로) ·
 *  처음 나온 다른 단위는 'alt'(왼쪽 눈금) · 그 밖의 단위는 'own'(그 선만의 높이 — 눈금 없이 선 끝 가격표로 읽는다).
 *  ranges(선마다 보이는 [최저, 최고])·mainRange(기준 종목)를 주면 단위가 같아도 **가격대가 맞을 때만** 한 눈금에 묶는다(사용자 신고 2026-12-20 —
 *  2만 원대 종목이 6만~30만 원 종목과 왼쪽 눈금을 같이 써 흐름이 평평하게 보였다): 합친 범위에서 묶인 선마다 제 움직임이 CMP_FIT 이상 차지해야 한다 ·
 *  'main'에 못 들어간 첫 선이 'alt' · 그 뒤 'alt'도 같은 단위·맞는 가격대만 · 나머지는 'own'. */
export const CMP_FIT = 0.35;
export function cmpAxes(mainUnit: string, items: any, ranges?: any, mainRange?: any): string[] {
  const list = Array.isArray(items) ? items : [];
  if (!Array.isArray(ranges)) {
    let alt = '';
    return list.map((it: any) => {
      const u = cmpUnitOf(it);
      if (u === mainUnit) return 'main';
      if (!alt) alt = u;
      return u === alt ? 'alt' : 'own';
    });
  }
  const ok = (r: any) => Array.isArray(r) && Number.isFinite(r[0]) && Number.isFinite(r[1]) && r[1] >= r[0];
  const span = (r: any) => Math.max(r[1] - r[0], Math.abs(r[1]) * 0.01, 1e-9);
  const group = (r: any) => (ok(r) ? { lo: r[0], hi: r[1], min: span(r) } : null);
  const fits = (g: any, r: any) => {
    if (!g) return true;
    const m = Math.max(g.hi, r[1]) - Math.min(g.lo, r[0]);
    return span(r) >= CMP_FIT * m && g.min >= CMP_FIT * m;
  };
  const join = (g: any, r: any) => (g ? { lo: Math.min(g.lo, r[0]), hi: Math.max(g.hi, r[1]), min: Math.min(g.min, span(r)) } : group(r));
  let main = group(mainRange), alt: any = null, altU = '';
  return list.map((it: any, i: number) => {
    const u = cmpUnitOf(it), r = ranges[i];
    if (!ok(r)) return u === mainUnit ? 'main' : 'own';
    if (u === mainUnit && fits(main, r)) { main = join(main, r); return 'main'; }
    if (!altU) { altU = u; alt = group(r); return 'alt'; }
    if (u === altU && fits(alt, r)) { alt = join(alt, r); return 'alt'; }
    return 'own';
  });
}
