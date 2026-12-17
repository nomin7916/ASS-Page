// 여러 기기 동시 사용 ③ — 보기 상태를 기기마다(명세 「다기기_동시사용_설계_2026-12.md」 §5 ③)
// 「어디를 보고 있나」 칸(보는 계좌 · 접힘 · 기간 · 정렬 · 선 켜기 · 계좌별 차트 상태)만 이 기기 저장소 한 칸에 둔다.
// 금액·수량·기록은 담지 않는다 — 담는 칸은 합치기 필드 표의 보기 칸(stateMerge VIEW_PREF_FIELDS) + 보는 계좌 id뿐.
// 값을 고르고 글로 바꾸기만 한다. 저장소는 부르는 쪽이 넣는다(지우는 동작 없음).
import { VIEW_PREF_FIELDS } from './stateMerge.ts';

export const VIEW_STORE_PREFIX = 'assPage:view:v1:';
export const VIEW_STORE_MAX = 300000;

const isObj = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v);
const has = (o: any, k: string) => Object.prototype.hasOwnProperty.call(o, k);

// 칸마다 값의 모양 — 저장소의 값이 이 모양이 아니면 그 칸은 버린다(Drive 것을 쓴다)
const BOOL = ['showKospi', 'showSp500', 'showNasdaq', 'showTotalEval', 'showReturnRate', 'showMarketPanel', 'hideAmounts'];
const TEXT = ['intChartPeriod', 'intHistPeriod', 'acctHistPeriod'];
const OBJ = ['accountChartStates', 'sectionCollapsedMap', 'intSec', 'intDateRange', 'intAppliedRange', 'rebalanceSortConfigMap', 'watchlistView', 'showIndicatorsInChart', 'goldIndicators', 'goldIndicatorColors'];
const OBJ_OR_NULL = ['watchlistSize'];
export const VIEW_FIELD_KINDS: Record<string, string> = {
  ...Object.fromEntries(BOOL.map(f => [f, 'bool'])),
  ...Object.fromEntries(TEXT.map(f => [f, 'text'])),
  ...Object.fromEntries(OBJ.map(f => [f, 'obj'])),
  ...Object.fromEntries(OBJ_OR_NULL.map(f => [f, 'objOrNull'])),
};

function fits(kind: string, v: any): boolean {
  if (kind === 'bool') return typeof v === 'boolean';
  if (kind === 'text') return typeof v === 'string' && v.length <= 40;
  if (kind === 'obj') return isObj(v);
  if (kind === 'objOrNull') return v === null || isObj(v);
  return false;
}

// 계정 표시 — 이메일을 그대로 적지 않는다(같은 기기의 다른 계정과 칸이 갈리게만)
export function viewTag(email: string): string {
  const s = String(email || '').trim().toLowerCase();
  if (!s) return '';
  const fnv = (seed: number) => {
    let h = seed >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h.toString(16).padStart(8, '0');
  };
  return fnv(2166136261) + fnv(84696351);
}

export function viewStoreKey(email: string): string {
  const t = viewTag(email);
  return t ? VIEW_STORE_PREFIX + t : '';
}

// 저장 묶음에서 보기 칸만 — { v, active(보는 계좌 id), prefs(chartPrefs의 보기 칸) }
export function pickView(state: any): any {
  if (!isObj(state)) return null;
  const cp = isObj(state.chartPrefs) ? state.chartPrefs : {};
  const prefs: any = {};
  for (const f of VIEW_PREF_FIELDS) {
    const kind = VIEW_FIELD_KINDS[f];
    if (kind && has(cp, f) && fits(kind, cp[f])) prefs[f] = cp[f];
  }
  return { v: 1, active: typeof state.activePortfolioId === 'string' ? state.activePortfolioId : null, prefs };
}

// 저장소에 적을 글 — 적을 수 없으면(너무 큼 · 글로 못 바꿈) 빈 글
export function viewText(view: any): string {
  if (!isObj(view) || view.v !== 1 || !isObj(view.prefs)) return '';
  let t = '';
  try { t = JSON.stringify(view); } catch { return ''; }
  return t.length <= VIEW_STORE_MAX ? t : '';
}

// 저장소의 글 → 보기(모양이 맞는 칸만) — 못 읽으면 null
export function parseView(text: any): any {
  if (typeof text !== 'string' || !text || text.length > VIEW_STORE_MAX) return null;
  let raw: any = null;
  try { raw = JSON.parse(text); } catch { return null; }
  if (!isObj(raw) || raw.v !== 1 || !isObj(raw.prefs)) return null;
  const prefs: any = {};
  for (const f of VIEW_PREF_FIELDS) {
    const kind = VIEW_FIELD_KINDS[f];
    if (kind && has(raw.prefs, f) && fits(kind, raw.prefs[f])) prefs[f] = raw.prefs[f];
  }
  return { v: 1, active: typeof raw.active === 'string' && raw.active ? raw.active : null, prefs };
}

// Drive에서 읽은 묶음 위에 이 기기의 보기를 덮는다 — 데이터 칸은 손대지 않는다(받은 묶음도 고치지 않는다)
// 보는 계좌는 그 계좌가 지금도 있고 지워지지 않았을 때만.
export function overlayView(state: any, view: any): any {
  if (!isObj(state) || !isObj(view) || view.v !== 1 || !isObj(view.prefs)) return state;
  const cp = { ...(isObj(state.chartPrefs) ? state.chartPrefs : {}) };
  for (const f of VIEW_PREF_FIELDS) {
    const kind = VIEW_FIELD_KINDS[f];
    if (kind && has(view.prefs, f) && fits(kind, view.prefs[f])) cp[f] = view.prefs[f];
  }
  const out: any = { ...state, chartPrefs: cp };
  const list = Array.isArray(state.portfolios) ? state.portfolios : [];
  if (typeof view.active === 'string' && list.some((p: any) => isObj(p) && p.id === view.active && !p.deletedAt)) out.activePortfolioId = view.active;
  return out;
}

// 두 묶음이 갈래마다 같은가 — 같은 객체이거나, 새로 만든 묶음이어도 갈래의 글이 같으면 같다(시장 자료를 같은 내용으로 다시 올리지 않으려고)
export function sameParts(a: any, b: any): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  const deep = (x: any, y: any) => !!x && !!y && typeof x === 'object' && typeof y === 'object' && JSON.stringify(x) === JSON.stringify(y);
  try { return ka.every(k => has(b, k) && (a[k] === b[k] || deep(a[k], b[k]))); } catch { return false; }
}

type Store = { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void };

export function readDeviceView(store: Store | null | undefined, email: string): any {
  const key = viewStoreKey(email);
  if (!store || !key) return null;
  try { return parseView(store.getItem(key)); } catch { return null; }
}

// 달라졌을 때만 적는다 — last = 마지막으로 적은 글. 적은 글(또는 그대로인 글)을 돌려준다. 못 적으면 last 그대로
export function writeDeviceView(store: Store | null | undefined, email: string, state: any, last: string | null): string | null {
  const key = viewStoreKey(email);
  if (!store || !key) return last;
  const text = viewText(pickView(state));
  if (!text || text === last) return last;
  try { store.setItem(key, text); return text; } catch { return last; }
}
