// @ts-nocheck
// 휴대폰 화면 「분배금」(대시보드 투자수익 옆 — 사용자 요청 2026-12-04 · 시안 A 승인): 예상 · 입금 · 과표(평균 과표 계산기).
// ⚠️ 관리자·분배금 허용 사용자(feature3)만 — App이 `div` 묶음을 넘길 때만 MobileView가 단추를 보인다(PC 분배금 현황과 같은 조건).
// ⚠️ 숫자 = PC 분배금 현황·과표 계산기의 같은 함수(src/mobileDividend.ts 머리말) · 저장 = PC와 같은 App 핸들러.
// ⚠️ 지난 해는 보기만(PC는 확인 창을 거쳐 연다 — 휴대폰은 넣기 단추를 두지 않는다).
// only = 계좌 화면 「분배금」(사용자 요청 2026-12-15 — 계좌에서도 그 계좌의 분배금) — 그 계좌만 · 계좌 목록 없음 · 뒤로 = 계좌 화면(onClose).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronDown, ChevronRight, Camera, Plus, X, Check, RotateCcw, RotateCw, Pencil } from 'lucide-react';
import {
  divPortfolios, buildExpectedDivRows, buildActualDivRows, buildExtraActualDivRows,
  buildCompactExpectedDivRows, buildCompactActualDivRows, divTabTotals, compactDivSums,
  divExpectedCellTax, refreshDivHistory, divPrincipalOf, divRateText,
} from './DividendSummaryTable';
import { taxCalcStocks, buildTaxStockRows, taxPrevQty, taxExpectedTotals, fmtTaxBase } from './KrEtfTaxMatrix';
import { avgAdjPayloadOf } from '../krEtfTaxHelpers';
import { TAX_CALC_TYPES } from '../taxCalcPaste';
import { taxMonthSummary } from '../taxCalcMonths';
import { dividendPastYears, resolveDividendViewYear } from '../dividendYear';
import { getTodayKST } from '../hooks/useMarketCalendar';
import { generateId } from '../utils';
import { MASK, fmtWon, fmtUsd, fmtQty } from '../mobileView';
import {
  DIV_TABS, DIV_TONE_LABEL, TAX_KIND_LABEL, divColors, taxAccountChips, divShowMonths, barHeights, pctOf,
  divMonthTone, divMonthStocks, divActualMonths, divFirstOpen, divAccountList, divStockRates, divPerYear, divPaidBases, parseAmountInput, amountText,
  taxCards, taxNowAvg, taxCalcGroups, taxGroupLabel, taxGroupSummary, taxGroupHold, taxGroupAvg, taxFormOf, taxFormOk, taxEventOf,
  taxEventsWith, taxEventsWithout, taxMonthYms, taxExFormOf, parseExInput, mdOf,
} from '../mobileDividend';

const RESET = { border: 0, padding: 0, margin: 0, background: 'transparent', font: 'inherit', color: 'inherit', cursor: 'pointer', WebkitTapHighlightColor: 'transparent', textAlign: 'inherit' };
const ICON_BTN = { ...RESET, flex: 'none', width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' };
const ELLIPSIS = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };
const INPUT = { font: 'inherit', fontSize: 18, fontWeight: 600, background: 'transparent', border: 0, outline: 'none', margin: 0, padding: 0, minWidth: 0, width: '100%', color: 'inherit' };
const NO_HOL = { kr: [], us: [] };
// 분배금 공시 새로고침 — 화면을 열 때 스스로(이 페이지에서 30분에 한 번) + ↻. PC 분배금 현황 ↻ 와 같은 refreshDivHistory.
// ⚠️ 빼지 말 것 — 새 공시는 이 길로만 들어온다. 없으면 휴대폰만 그 달이 빠져 PC와 갈린다(사용자 신고 2026-12-15).
const AUTO_REFRESH_MS = 30 * 60 * 1000;
let lastAutoRefreshAt = 0;

function Sheet({ C, title, sub, onClose, children }) {
  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 40 }}>
      <button type="button" aria-label="닫기" onClick={onClose} style={{ ...RESET, position: 'absolute', inset: 0, width: '100%', height: '100%', background: C.overlay }} />
      <div role="dialog" aria-modal="true" aria-label={title} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '90%', overflowY: 'auto', background: C.sheet, color: C.text, borderRadius: '22px 22px 0 0', padding: '8px 20px calc(22px + env(safe-area-inset-bottom, 0px))', boxShadow: '0 -8px 30px rgba(0,0,0,0.25)', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div aria-hidden="true" style={{ width: 40, height: 4, borderRadius: 2, background: C.line2, margin: '2px auto 0' }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <h2 style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>{title}</h2>
            {sub ? <span style={{ fontSize: 13, color: C.sub, ...ELLIPSIS }}>{sub}</span> : null}
          </span>
          <button type="button" aria-label="닫기" onClick={onClose} style={{ ...ICON_BTN, marginRight: -10, color: C.text }}><X size={22} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Field({ C, label, value, onChange, unit, inputMode = 'decimal', type = 'text', color, span, placeholder, extra }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 14px', borderRadius: 14, background: C.card, border: `1px solid ${C.line2}`, minWidth: 0, gridColumn: span ? '1 / -1' : 'auto' }}>
      <span style={{ fontSize: 13, color: C.sub }}>{label}</span>
      <span style={{ display: 'flex', alignItems: 'baseline', gap: 4, minWidth: 0 }}>
        <input type={type} inputMode={type === 'text' ? inputMode : undefined} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}
          placeholder={placeholder} style={{ ...INPUT, color: color || C.text, colorScheme: C.scheme }} />
        {unit ? <span style={{ fontSize: 15, flex: 'none' }}>{unit}</span> : null}
        {extra || null}
      </span>
    </label>
  );
}

function Seg({ C, items, value, onPick, height = 42 }) {
  return (
    <div style={{ padding: 4, display: 'grid', gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`, gap: 4, background: C.chip, borderRadius: 15 }}>
      {items.map(([key, label, tone]) => {
        const on = value === key;
        return (
          <button key={key} type="button" aria-pressed={on} onClick={() => onPick(key)}
            style={{ ...RESET, height, borderRadius: 12, background: on ? (tone ? tone[0] : C.segOn) : 'transparent', color: on ? (tone ? tone[1] : C.text) : C.sub, fontSize: 15.5, fontWeight: on ? 700 : 500, textAlign: 'center' }}>
            {label}
          </button>
        );
      })}
    </div>
  );
}

// 12달 막대 — 누르면 그 달
function MonthBars({ C, values, colorOf, sel, onPick, height = 56 }) {
  const hs = barHeights(values, height - 4);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', gap: 4 }}>
      {hs.map((h, i) => (
        <button key={i} type="button" aria-label={`${i + 1}월`} aria-pressed={sel === i} onClick={() => onPick(i)}
          style={{ ...RESET, display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
          <span style={{ height, display: 'flex', alignItems: 'flex-end' }}>
            <span style={{ width: '100%', height: h > 0 ? h : 2, borderRadius: '3px 3px 0 0', background: h > 0 ? colorOf(i) : C.line, opacity: sel === i || h === 0 ? 1 : 0.42 }} />
          </span>
          <span style={{ fontSize: 11.5, textAlign: 'center', color: sel === i ? C.text : C.sub, fontWeight: sel === i ? 700 : 400 }}>{i + 1}</span>
        </button>
      ))}
    </div>
  );
}

export default function MobileDividend({ C, hideAmounts, div, onClose, onPhoto, backRef, only = '' }) {
  const DC = divColors(C.scheme);
  const portfolios = div?.portfolios || [];
  const usdkrw = div?.usdkrw || 1300;
  const holidays = div?.holidays || NO_HOL;
  const dividendTaxHistory = div?.dividendTaxHistory || {};

  const currentYear = new Date().getFullYear();
  const todayKST = getTodayKST();
  const curMi = Number(todayKST.slice(5, 7)) - 1;
  const [tab, setTab] = useState('expected');
  const [acct, setAcct] = useState(only || 'all');
  const [selYear, setSelYear] = useState(null);
  const viewYear = resolveDividendViewYear(selYear, currentYear);
  const isPastYear = viewYear < currentYear;
  const canEdit = !isPastYear;
  const [mi, setMi] = useState(curMi);
  const [openMonths, setOpenMonths] = useState(null);
  const [openOthers, setOpenOthers] = useState({});
  const [sheet, setSheet] = useState(null);
  const [form, setForm] = useState({});
  const [delArm, setDelArm] = useState(false);
  const [calcCode, setCalcCode] = useState('');
  const [calcOpen, setCalcOpen] = useState({});
  const [refreshing, setRefreshing] = useState(false);
  const liveRef = useRef(true);
  useEffect(() => () => { liveRef.current = false; }, []);
  // ↻ 분배금 공시 새로고침 — PC 분배금 현황 ↻ 와 같은 함수 · 같은 저장(App updatePortfolioDividendHistory) · 분배금 계좌 전부(PC 통합 ↻ 와 같은 범위)
  const refreshDiv = async () => {
    if (!div?.onRefresh || refreshing) return;
    setRefreshing(true);
    try { await refreshDivHistory(divPortfolios(portfolios, currentYear, false), div.onRefresh); }
    finally { if (liveRef.current) setRefreshing(false); }
  };
  useEffect(() => {
    if (!div?.autoRefresh || !div?.onRefresh) return;
    if (Date.now() - lastAutoRefreshAt < AUTO_REFRESH_MS) return;
    lastAutoRefreshAt = Date.now();
    refreshDiv();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setMi(isPastYear ? 11 : curMi); setOpenMonths(null); }, [viewYear]);
  useEffect(() => {
    const key = (e) => { if (e.key !== 'Escape') return; if (sheet) setSheet(null); else if (calcCode) setCalcCode(''); else if (!only && acct !== 'all') setAcct('all'); else onClose(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [sheet, calcCode, acct, only, onClose]);
  // 휴대폰 뒤로 가기 — 창(시트) → 계산기 → 계좌 화면 → 분배금(전체) 순서로 닫는다(MobileView가 부른다)
  if (backRef) backRef.current = () => { if (sheet) { setSheet(null); return true; } if (calcCode) { setCalcCode(''); return true; } if (!only && acct !== 'all') { setAcct('all'); return true; } return false; };

  const W = (n) => (hideAmounts ? MASK : fmtWon(n));
  const Q = (n) => (hideAmounts ? '••••' : fmtQty(n));
  const U = (n) => (hideAmounts ? MASK : fmtUsd(n));
  const P = (n) => (n > 0 ? fmtWon(n) : '-');
  // 과표·평균 과표·평균단가 = PC 계산기와 같은 숫자 모양(소수 둘째 자리 fmtTaxBase) — 반올림해 보이면 PC와 달라 보인다
  const TB = (n) => (n > 0 ? fmtTaxBase(n) : '-');

  // ── 분배금 행(PC 분배금 현황과 같은 함수) ──
  const pfsAll = useMemo(() => divPortfolios(portfolios, viewYear, isPastYear), [portfolios, viewYear, isPastYear]);
  const acctId = only ? only : acct !== 'all' && pfsAll.some(p => p.id === acct) ? acct : 'all';
  const many = pfsAll.length > 1;
  const pfs = useMemo(() => (acctId === 'all' ? pfsAll : pfsAll.filter(p => p.id === acctId)), [pfsAll, acctId]);
  const expectedRows = useMemo(() => buildExpectedDivRows(pfs, { holidays, usdkrw, viewYear, isPastYear, todayKST }), [pfs, holidays, usdkrw, viewYear, isPastYear, todayKST]);
  const actualRows = useMemo(() => buildActualDivRows(pfs, { holidays, usdkrw, viewYear, isPastYear, todayKST, compact: true }), [pfs, holidays, usdkrw, viewYear, isPastYear, todayKST]);
  const extraRows = useMemo(() => buildExtraActualDivRows(pfs, { viewYear }), [pfs, viewYear]);
  const rateOf = (id) => ((pfsAll.find(p => p.id === id) || {}).dividendTaxRate ?? 15.4);
  const isSep = (id) => !!(pfsAll.find(p => p.id === id) || {}).dividendSeparateTax;
  // 합계 — 전체 = PC 통합 분배금(분리과세 계좌 제외) · 계좌 = PC 계좌 분배금 머리·합계 줄
  const sums = useMemo(() => {
    if (acctId === 'all') {
      const e = compactDivSums(buildCompactExpectedDivRows(pfsAll, { dividendTaxHistory, holidays, usdkrw, viewYear, isPastYear, todayKST }), isSep);
      const a = compactDivSums(buildCompactActualDivRows(pfsAll, { holidays, usdkrw, viewYear, isPastYear }), isSep);
      return {
        expMonthly: e.monthly, expMonthlyTax: e.monthlyTax, expAnnual: e.annual, expTax: e.annualTax,
        actMonthly: a.monthly, actMonthlyTax: a.monthlyTax, actAnnual: a.annual, actTax: a.monthlyTax.reduce((s, v) => s + v, 0),
      };
    }
    const t = divTabTotals({ expectedRows, actualRows, extraActualRows: extraRows, getTaxRate: rateOf, dividendTaxHistory });
    return {
      expMonthly: t.monthlyTotals, expMonthlyTax: t.monthlyTaxTotals, expAnnual: t.annualTotal, expTax: t.annualTaxTotal,
      actMonthly: t.actualMonthlyAfterKrw, actMonthlyTax: t.actualMonthlyGrossKrw.map((g, i) => g - t.actualMonthlyAfterKrw[i]),
      actAnnual: t.actualAnnualAfterKrw, actTax: t.actualAnnualGrossKrw - t.actualAnnualAfterKrw,
    };
  }, [acctId, pfsAll, expectedRows, actualRows, extraRows, dividendTaxHistory, holidays, usdkrw, viewYear, isPastYear, todayKST]);
  const tones = useMemo(() => Array.from({ length: 12 }, (_, i) => divMonthTone(expectedRows, actualRows, i, extraRows)), [expectedRows, actualRows, extraRows]);
  // 「예상」 종목 줄의 과세·세후 = PC 월 예상 분배금 칸과 같은 함수(divExpectedCellTax)
  const monthStocks = useMemo(
    () => divMonthStocks(expectedRows, actualRows, mi, (row, d) => divExpectedCellTax(row, d, rateOf(row.portfolioId), dividendTaxHistory, usdkrw)),
    [expectedRows, actualRows, mi, pfsAll, dividendTaxHistory, usdkrw]);
  // 배당률의 분모 = 계좌 원금(PC 분배율 줄과 같은 divPrincipalOf)
  const principal = useMemo(() => divPrincipalOf(pfs, usdkrw).totalPrincipal, [pfs, usdkrw]);
  const perYearOf = (s) => divPerYear(((pfsAll.find(p => p.id === s.pid) || {}).dividendHistory || {})[s.code]);
  const actGroups = useMemo(() => divActualMonths(actualRows, extraRows, divShowMonths(viewYear, currentYear, curMi)), [actualRows, extraRows, viewYear, currentYear, curMi]);
  // 「전체」(계좌 여럿) = 계좌 목록(사용자 요청 2026-12-10 — 위 계좌 칩을 세로 줄로, 계좌마다 그 달 예상·입금) · 누르면 그 계좌 화면(예상·입금·과표)
  // 계좌 줄 숫자 = 그 계좌의 행으로 PC 계좌 머리와 같은 divTabTotals(계좌 화면을 열었을 때와 같은 값)
  const overview = acctId === 'all' && many;
  const inAcct = acctId !== 'all' && (many || !!only);
  // 「입금」 분배율(사용자 요청 2026-12-24) — 받은 분배금(세후) ÷ 원금 · 그 달 평가 · 현재 평가. 분모 = App histDetail(통합 대시보드 「계좌별 현황」과 같은 값)
  const paidPid = !overview && pfs.length === 1 ? pfs[0].id : '';
  const paidBases = useMemo(
    () => (tab === 'actual' && paidPid && div?.histDetail
      ? divPaidBases(viewYear, actGroups.map(g => g.mi), div.histToday || todayKST, paidPid, div.histDetail) : null),
    [tab, paidPid, div?.histDetail, div?.histToday, viewYear, actGroups, todayKST]);
  const acctTotals = useMemo(() => {
    if (!overview) return null;
    const out = {};
    for (const p of pfsAll) {
      const mine = (rows) => rows.filter(r => r.portfolioId === p.id);
      out[p.id] = divTabTotals({ expectedRows: mine(expectedRows), actualRows: mine(actualRows), extraActualRows: mine(extraRows), getTaxRate: rateOf, dividendTaxHistory });
    }
    return out;
  }, [overview, pfsAll, expectedRows, actualRows, extraRows, dividendTaxHistory]);
  const acctList = useMemo(() => {
    if (!overview) return [];
    const g = actGroups.find(x => x.mi === mi);
    return divAccountList(pfsAll, acctTotals, mi, monthStocks, g ? g.rows : [], isSep);
  }, [overview, pfsAll, acctTotals, mi, monthStocks, actGroups]);
  const scrollRef = useRef(null);
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = 0; }, [acctId]);
  const goAcct = (pid) => { setAcct(pid); setTab('expected'); setCalcCode(''); setOpenMonths(isPastYear || mi <= curMi ? { [mi]: true } : null); };
  const openSet = openMonths || { [divFirstOpen(actGroups)]: true };

  // ── 과표(PC 평균 과표 계산기와 같은 함수) ──
  const taxChips = useMemo(() => taxAccountChips(pfsAll, TAX_CALC_TYPES, taxCalcStocks), [pfsAll]);
  const taxId = inAcct ? (taxChips.some(c => c.id === acctId) ? acctId : '') : (taxChips[0] ? taxChips[0].id : '');
  const taxPf = pfsAll.find(p => p.id === taxId) || null;
  const monthYms = useMemo(() => taxMonthYms(viewYear), [viewYear]);
  const needTax = !overview && (tab === 'tax' || !!calcCode) && !!taxPf;
  const stockRows = useMemo(() => (needTax ? buildTaxStockRows(taxPf, taxCalcStocks(taxPf), monthYms) : []), [needTax, taxPf, monthYms]);
  const taxTotals = useMemo(() => taxExpectedTotals(stockRows, monthYms), [stockRows, monthYms]);
  const cards = useMemo(() => taxCards(stockRows, mi), [stockRows, mi]);
  const calcRow = calcCode ? stockRows.find(r => String(r.stock.code) === calcCode) || null : null;
  useEffect(() => { if (calcCode && needTax && !calcRow) setCalcCode(''); }, [calcCode, needTax, calcRow]);
  const groups = useMemo(() => (calcRow ? taxCalcGroups(calcRow) : []), [calcRow]);
  const tabs = DIV_TABS.filter(([k]) => k !== 'tax' || !!taxId);
  const tabId = tabs.some(([k]) => k === tab) ? tab : 'expected';

  const acctName = (pid) => { const p = pfsAll.find(x => x.id === pid); return p ? (p.title || p.name || '계좌') : ''; };
  const toneColor = (t) => DC[t] || DC.plan;
  const tag = (kind, label) => {
    const [bg, fg] = DC.tag[kind] || DC.tag.none;
    return <span style={{ flex: 'none', fontSize: 12, fontWeight: 700, padding: '2px 7px', borderRadius: 6, background: bg, color: fg, whiteSpace: 'nowrap' }}>{label}</span>;
  };

  // 사진 — 사진 맞추기 창(분배금 입금·주문·체결·과세 화면도 그 카드에 · src/photoRoute.ts). 전체 보기는 계좌를 고른다.
  const photo = () => {
    const pid = tabId === 'tax' || calcCode ? taxId : acctId;
    if (pid && pid !== 'all') { onPhoto(pid); return; }
    if (pfsAll.length === 1) { onPhoto(pfsAll[0].id); return; }
    setSheet({ kind: 'photoAcct' });
  };

  // ── 입금 입력(월 입금 내역 칸 — PC commitEdit와 같은 저장) ──
  const openActual = (row, gmi) => {
    if (!canEdit || row.extra || !row.cur) return;
    setForm(row.overseas
      ? { usd: amountText(row.cur.usd), krw: amountText(row.cur.krw), tax: amountText(row.cur.tax) }
      : { amt: amountText(row.cur.amt), tax: amountText(row.cur.tax) });
    setSheet({ kind: 'actual', row, mi: gmi });
  };
  const saveActual = (clear) => {
    const r = sheet.row;
    const v = (k) => (clear ? null : parseAmountInput(form[k]));
    if (r.overseas) {
      div.onAfterUsd(r.pid, r.code, r.exYm, v('usd'));
      div.onAfterKrw(r.pid, r.code, r.exYm, v('krw'));
      div.onTaxAmount(r.pid, r.code, r.exYm, v('tax'));
    } else {
      div.onActual(r.pid, r.code, r.exYm, v('amt'));
      div.onTaxAmount(r.pid, r.code, r.exYm, v('tax'));
    }
    setSheet(null);
  };

  // ── 과표 행 넣기·고치기(PC 계산기 행과 같은 모양 · updateTaxBaseEvents / 배당 과표 = updateTaxBaseExPrice) ──
  const eventsOf = (code) => (((taxPf && taxPf.taxBaseHistory) || {})[code] || {}).events || [];
  const prevOf = (date) => (taxPf && /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')) ? taxPrevQty(taxPf, date, calcCode) : 0);
  const monthOf = (ym) => (calcRow ? calcRow.monthData[monthYms.indexOf(ym)] || null : null);
  const openTrade = (evt) => {
    if (!canEdit || !calcRow) return;
    setForm(taxFormOf(evt, todayKST, evt ? undefined : prevOf(todayKST)));
    setDelArm(false);
    setSheet({ kind: 'trade', evt: evt || null });
  };
  const openEx = (ym) => {
    if (!canEdit || !calcRow) return;
    const at = ym || monthYms[isPastYear ? 11 : curMi];
    setForm(taxExFormOf(monthOf(at), at));
    setDelArm(false);
    setSheet({ kind: 'ex', fixed: !!ym });
  };
  const tradeDraft = () => {
    const evt = sheet.evt;
    const id = evt ? evt.id : '__new__';
    const prevQty = evt && evt.date === form.date ? evt.prevQty : 0;
    return taxEventOf(form, { id, prevQty, evt });
  };
  // 미리보기 — 고친 이벤트로 같은 계산기 함수를 한 번 더 돌린 값(새로 계산하지 않는다)
  const preview = useMemo(() => {
    if (!sheet || !calcRow || !taxPf) return null;
    const code = calcCode;
    const rec = (taxPf.taxBaseHistory || {})[code] || {};
    if (sheet.kind === 'trade') {
      if (!taxFormOk(form)) return null;
      const draft = tradeDraft();
      const clone = { ...taxPf, taxBaseHistory: { ...(taxPf.taxBaseHistory || {}), [code]: { ...rec, events: taxEventsWith(rec.events || [], draft) } } };
      const row = buildTaxStockRows(clone, [calcRow.stock], monthYms)[0];
      const hit = (row && row.sortedEventsWithAvg || []).find(x => x.evt && x.evt.id === draft.id);
      if (!hit) return null;
      return { avg: hit.runningAvg, profit: hit.realized && hit.realized.profit != null ? hit.realized.profit : null, sell: form.side === 'sell' };
    }
    if (sheet.kind === 'ex') {
      const i = monthYms.indexOf(form.ym);
      if (i < 0) return null;
      const exv = parseExInput(form.ex);
      const ex = { ...(rec.exTaxBase || {}) };
      if (exv) ex[form.ym] = exv; else delete ex[form.ym];
      const avv = parseExInput(form.avg);
      const av = { ...(rec.avgTaxBase || {}) };
      if (avv) av[form.ym] = avv; else delete av[form.ym];
      const clone = { ...taxPf, taxBaseHistory: { ...(taxPf.taxBaseHistory || {}), [code]: { ...rec, exTaxBase: ex, avgTaxBase: av } } };
      const row = buildTaxStockRows(clone, [calcRow.stock], monthYms)[0];
      const d = row && row.monthData[i];
      return d ? { expected: d.expected, avg: d.avgNum, qty: d.monthQty } : null;
    }
    return null;
  }, [sheet, form, calcRow, taxPf, calcCode, monthYms]);
  const saveTrade = () => {
    if (!taxFormOk(form) || !taxPf) return;
    const evt = sheet.evt;
    const id = evt ? evt.id : generateId();
    const prevQty = evt && evt.date === form.date ? evt.prevQty : taxPrevQty(taxPf, form.date, calcCode);
    div.onTaxEvents(taxPf.id, calcCode, taxEventsWith(eventsOf(calcCode), taxEventOf(form, { id, prevQty, evt })));
    const ym = String(form.date).slice(0, 7);
    setCalcOpen(o => ({ ...o, [ym]: true }));
    setSheet(null);
  };
  const deleteTrade = () => {
    if (!delArm) { setDelArm(true); return; }
    div.onTaxEvents(taxPf.id, calcCode, taxEventsWithout(eventsOf(calcCode), sheet.evt.id));
    setSheet(null);
  };
  const saveEx = (clear) => {
    if (!taxPf || monthYms.indexOf(form.ym) < 0) return;
    div.onTaxEx(taxPf.id, calcCode, form.ym, clear ? null : parseExInput(form.ex));
    // 평균 과표(PC 달 칸의 둘째 입력과 같은 updateTaxBaseAvgPrice) — 바뀐 때만. 빈칸 = 자동
    if (!clear && div.onTaxAvg) {
      const before = taxExFormOf(monthOf(form.ym), form.ym).avg;
      if (String(form.avg || '').trim() !== before) div.onTaxAvg(taxPf.id, calcCode, form.ym, parseExInput(form.avg));
    }
    setCalcOpen(o => ({ ...o, [form.ym]: true }));
    setSheet(null);
  };
  // 실제 과세로 평균 과표 조정 — PC 달 칸의 「→ 적용」·「⚑ 조정됨」과 같은 저장(avgAdjPayloadOf · 직접 넣은 평균 과표는 함께 지운다)
  const applyAdj = (md, on) => {
    if (!taxPf || !md || !div.onTaxAdj) return;
    if (on) {
      if (md.manualBlocks && div.onTaxAvg) div.onTaxAvg(taxPf.id, calcCode, md.ym, null);
      div.onTaxAdj(taxPf.id, calcCode, md.ym, avgAdjPayloadOf(md, getTodayKST()));
    } else {
      div.onTaxAdj(taxPf.id, calcCode, md.ym, null);
    }
    setCalcOpen(o => ({ ...o, [md.ym]: true }));
    setSheet(null);
  };

  const years = [currentYear, ...dividendPastYears(currentYear).slice().reverse()];
  const sectionTitle = (t, right) => (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '20px 20px 8px' }}>
      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t}</h2>
      <span style={{ flex: 1 }} />
      {right}
    </div>
  );
  const bigBtn = (on) => ({ ...RESET, flex: 1, height: 54, borderRadius: 16, background: on ? C.text : C.pill, color: on ? C.bg : C.sub, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 17, fontWeight: 700, textAlign: 'center' });
  const camBtn = { ...RESET, width: 54, height: 54, flex: 'none', borderRadius: 16, border: `1px solid ${C.line2}`, background: C.card, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.text };

  // 예상 줄 — 종목 하나 · 숫자 = PC 월 예상 분배금 칸(세전 · 과세 · 세후 — 해외는 $ 세전 · 세후 $ · 세후 원)
  // 배당률(시안 A) — 이름표 월 % · 연 %
  const ratePair = (label, r) => (
    <span style={{ fontSize: 13, whiteSpace: 'nowrap' }}>
      <span style={{ color: C.sub }}>{label} 월 </span><span style={{ fontWeight: 700 }}>{divRateText(r.mo, r.base)}</span>
      <span style={{ color: C.sub }}> · 연 </span><span style={{ fontWeight: 700 }}>{divRateText(r.yr, r.base)}</span>
    </span>
  );
  const stockRow = (s) => { const rate = divStockRates(s, principal, perYearOf(s)); return (
    <div key={s.key} style={{ padding: '12px 20px', borderTop: `1px solid ${C.line}` }}>
     <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ fontSize: 15.5, fontWeight: 600, ...ELLIPSIS }}>{s.name}</span>
        <span style={{ fontSize: 13, color: C.sub, ...ELLIPSIS }}>
          {s.qty > 0 ? `${Q(s.qty)}주 × ${s.overseas ? fmtUsd(s.perShare) : fmtWon(s.perShare)}${s.srcCount > 1 ? ` 외 ${s.srcCount - 1}건` : ''}` : ''}
        </span>
        {(s.exMD || s.payMD) && (
          <span style={{ fontSize: 12.5, color: C.sub, ...ELLIPSIS }}>{s.exMD ? `배당락 ${s.exPredicted ? '~' : ''}${s.exMD}` : ''}{s.exMD && s.payMD ? ' · ' : ''}{s.payMD ? `지급 ${s.payMD}` : ''}</span>
        )}
      </span>
      <span style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 5 }}>
        {tag(s.tone, DIV_TONE_LABEL[s.tone])}
        {s.amount > 0 && <span style={{ fontSize: 15.5, fontWeight: 600 }}>{W(s.amount)}원</span>}
        {s.amount > 0 && !s.overseas && s.tax != null && (
          <span style={{ fontSize: 12.5, color: C.sub }}>과세 <span style={{ color: DC.tax }}>{W(s.tax)}</span> · 세후 <span style={{ color: DC.paid }}>{W(s.after)}</span></span>
        )}
        {s.amount > 0 && s.overseas && (
          <span style={{ fontSize: 12.5, color: C.sub }}>{U(s.amountUsd)} · 세후 <span style={{ color: DC.paid }}>{U(s.afterUsd)} · {W(s.after)}</span></span>
        )}
        {!(s.amount > 0) && s.net != null && <span style={{ fontSize: 12.5, color: DC.paid }}>세후 {W(s.net)}</span>}
      </span>
     </div>
     {(rate.stock || rate.acct) && (
       <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '4px 12px', marginTop: 8 }}>
         {rate.stock && ratePair(s.overseas ? '종목 세후' : '종목', rate.stock)}
         {rate.acct && ratePair('계좌', rate.acct)}
       </div>
     )}
    </div>
  ); };

  // 12달 막대(예상 세전 · 입금 > 확정 > 예상 색)
  const expBars = () => (
    <div style={{ padding: '14px 20px 4px' }}>
      <MonthBars C={C} values={sums.expMonthly} colorOf={(i) => toneColor(tones[i])} sel={mi} onPick={setMi} />
      <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end', marginTop: 10, fontSize: 12, color: C.sub }}>
        {['paid', 'sure', 'plan'].map(t => (
          <span key={t} style={{ display: 'flex', alignItems: 'center', gap: 5 }}><span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 2, background: toneColor(t) }} />{DIV_TONE_LABEL[t]}</span>
        ))}
      </div>
    </div>
  );

  // ── 화면: 예상 ──
  const renderExpected = () => (
    <div>
      <div style={{ padding: '18px 20px 6px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 14, color: C.sub }}>{viewYear}년 예상 · 세전</span>
        <span style={{ fontSize: 'clamp(26px, 8vw, 32px)', fontWeight: 700, letterSpacing: '-1px', color: DC.plan }}>{W(sums.expAnnual)}원</span>
        {sums.expTax > 0 && (
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 14.5 }}>
            <span><span style={{ color: C.sub }}>세후 </span><span style={{ fontWeight: 600, color: DC.paid }}>{W(sums.expAnnual - sums.expTax)}원</span></span>
            <span><span style={{ color: C.sub }}>과세 </span><span style={{ fontWeight: 600, color: DC.tax }}>{W(sums.expTax)}원</span></span>
          </div>
        )}
        {principal > 0 && sums.expAnnual > 0 && (
          <div style={{ display: 'flex', gap: '4px 16px', flexWrap: 'wrap', fontSize: 14.5 }}>
            <span><span style={{ color: C.sub }}>계좌 배당률 연 </span><span style={{ fontWeight: 700 }}>{divRateText(sums.expAnnual, principal)}</span></span>
            <span><span style={{ color: C.sub }}>월평균 </span><span style={{ fontWeight: 700 }}>{divRateText(sums.expAnnual / 12, principal)}</span></span>
          </div>
        )}
      </div>
      {expBars()}
      {sectionTitle(`${mi + 1}월`, (
        <span style={{ fontSize: 14 }}>
          <span style={{ fontWeight: 700 }}>{W(sums.expMonthly[mi] || 0)}원</span>
          {principal > 0 && (sums.expMonthly[mi] || 0) > 0 && <span style={{ color: C.sub }}> · 월 <span style={{ color: C.text, fontWeight: 700 }}>{divRateText(sums.expMonthly[mi], principal)}</span></span>}
          {(sums.expMonthlyTax[mi] || 0) > 0 && <span style={{ color: C.sub }}> · 과세 <span style={{ color: DC.tax }}>{W(sums.expMonthlyTax[mi])}</span></span>}
        </span>
      ))}
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {monthStocks.length === 0 && <div style={{ padding: '24px 20px', textAlign: 'center', color: C.sub, fontSize: 14 }}>분배금 없음</div>}
        {monthStocks.map(s => stockRow(s))}
      </div>
    </div>
  );

  // 입금 줄 — 종목 하나 · 누르면 그 칸 넣기
  const actRow = (r, gmi) => {
    const edit = canEdit && !r.extra && !!r.cur;
    const inner = (
      <>
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ fontSize: 15, fontWeight: 600, ...ELLIPSIS }}>{r.name}</span>
          <span style={{ fontSize: 12.5, color: C.sub, ...ELLIPSIS }}>
            {[r.overseas ? '해외' : '', r.extra ? '추가 행' : ''].filter(Boolean).join(' · ')}
          </span>
        </span>
        <span style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
          {r.entered ? (
            <>
              <span style={{ fontSize: 15, fontWeight: 600, color: DC.paid }}>{W(r.net)}원</span>
              <span style={{ fontSize: 12, color: C.sub }}>
                {r.gross != null ? `세전 ${W(r.gross)} · ` : ''}
                {r.grossUsd != null && r.grossUsd > 0 ? `세전 ${U(r.grossUsd)} · ` : ''}
                {r.netUsd != null && r.netUsd > 0 ? `세후 ${U(r.netUsd)} · ` : ''}과세 <span style={{ color: DC.tax }}>{r.tax != null ? W(r.tax) : '-'}</span>
              </span>
            </>
          ) : (
            <>
              {!r.guess && <span style={{ fontSize: 14.5, color: C.sub }}>예상 {W(r.predicted)}원</span>}
              {edit && <span style={{ fontSize: 13, fontWeight: 700, padding: '4px 12px', borderRadius: 999, border: `1px solid ${C.line2}`, color: C.text }}>입력</span>}
            </>
          )}
        </span>
      </>
    );
    const rowStyle = { display: 'flex', alignItems: 'center', gap: 12, padding: '11px 20px', minHeight: 60, boxSizing: 'border-box', borderTop: `1px solid ${C.line}`, width: '100%', textAlign: 'left' };
    return edit
      ? <button key={r.key} type="button" onClick={() => openActual(r, gmi)} style={{ ...RESET, ...rowStyle, color: C.text }}>{inner}</button>
      : <div key={r.key} style={rowStyle}>{inner}</div>;
  };

  // ── 화면: 입금 ──
  const expAfter = sums.expAnnual - sums.expTax;
  // 올해 받은 분배금의 분배율 칸 — 이름 · % · 분모 금액
  const paidCard = (label, base, baseLabel) => (
    <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4, padding: 12, borderRadius: 14, background: C.card }}>
      <span style={{ fontSize: 12.5, letterSpacing: '-0.3px', color: C.sub, ...ELLIPSIS }}>{label}</span>
      <span style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.5px' }}>{divRateText(sums.actAnnual, base)}</span>
      <span style={{ fontSize: 12, color: C.sub, ...ELLIPSIS }}>{baseLabel} {base > 0 ? `${W(base)}원` : '-'}</span>
    </span>
  );
  const paidRate = (label, amt, base) => (
    <span style={{ minWidth: 0, fontSize: 11.5, color: C.sub, ...ELLIPSIS }}>{label} <span style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{divRateText(amt, base)}</span></span>
  );
  const renderActual = () => (
    <div>
      <div style={{ padding: '18px 20px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 14, color: C.sub }}>{viewYear}년 받은 분배금 · 세후</span>
        <span style={{ fontSize: 'clamp(26px, 8vw, 32px)', fontWeight: 700, letterSpacing: '-1px', color: DC.paid }}>{W(sums.actAnnual)}원</span>
        {sums.actTax > 0 && <span style={{ fontSize: 14 }}><span style={{ color: C.sub }}>과세 </span><span style={{ fontWeight: 600, color: DC.tax }}>{W(sums.actTax)}원</span></span>}
        {expAfter > 0 && (
          <>
            <div style={{ marginTop: 8, height: 8, borderRadius: 999, background: C.pill, overflow: 'hidden' }}>
              <span style={{ display: 'block', height: '100%', width: `${pctOf(sums.actAnnual, expAfter)}%`, background: DC.paid }} />
            </div>
            <span style={{ fontSize: 13, color: C.sub }}>연간 예상 세후 {W(expAfter)}원</span>
          </>
        )}
        {paidBases && sums.actAnnual > 0 && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginTop: 8 }}>
            {paidCard('원금 대비 분배율', paidBases.yearPrincipal, '원금')}
            {paidCard('현재 평가 대비 분배율', paidBases.nowEval, '평가')}
          </div>
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', borderTop: `1px solid ${C.line}`, marginTop: 8 }}>
        {actGroups.length === 0 && <div style={{ padding: '28px 20px', textAlign: 'center', color: C.sub, fontSize: 14 }}>입금 내역 없음</div>}
        {actGroups.map(g => {
          const open = !!openSet[g.mi];
          const net = sums.actMonthly[g.mi] || 0;
          const base = paidBases && net > 0 ? paidBases.byMonth[g.mi] : null;
          return (
            <div key={g.mi} style={{ borderBottom: `1px solid ${C.line}` }}>
              <button type="button" aria-expanded={open} onClick={() => setOpenMonths({ ...openSet, [g.mi]: !open })}
                style={{ ...RESET, width: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 8, padding: base ? '10px 20px 12px' : '0 20px', minHeight: 54, boxSizing: 'border-box', background: open ? C.head : 'transparent', textAlign: 'left' }}>
                <span style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ width: 44, flex: 'none', fontSize: 16, fontWeight: 700 }}>{g.mi + 1}월</span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: g.entered < g.total ? DC.plan : C.sub }}>입력 {g.entered}/{g.total}</span>
                  <span style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                    {net > 0 && <span style={{ fontSize: 14.5, fontWeight: 600 }}>{W(net)}원</span>}
                    {(sums.actMonthlyTax[g.mi] || 0) > 0 && <span style={{ fontSize: 12, color: DC.tax }}>과세 {W(sums.actMonthlyTax[g.mi])}</span>}
                  </span>
                  <ChevronDown size={20} aria-hidden="true" style={{ flex: 'none', color: C.sub, transform: open ? 'rotate(180deg)' : 'none' }} />
                </span>
                {base && (
                  <span style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 4 }}>
                    {paidRate(`${g.mi + 1}월 원금`, net, base.principal)}
                    {paidRate(`${g.mi + 1}월 평가`, net, base.evalAmt)}
                    {paidRate('현재 평가', net, paidBases.nowEval)}
                  </span>
                )}
              </button>
              {open && (
                <div style={{ background: C.head }}>
                  {g.rows.map(r => actRow(r, g.mi))}
                  {canEdit && g.others.length > 0 && (
                    <button type="button" aria-expanded={!!openOthers[g.mi]} onClick={() => setOpenOthers({ ...openOthers, [g.mi]: !openOthers[g.mi] })}
                      style={{ ...RESET, width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '0 20px', minHeight: 48, boxSizing: 'border-box', borderTop: `1px solid ${C.line}`, color: C.sub, fontSize: 13.5, textAlign: 'left' }}>
                      <Plus size={16} aria-hidden="true" />
                      <span style={{ flex: 1 }}>다른 종목 {g.others.length}</span>
                      <ChevronDown size={18} aria-hidden="true" style={{ flex: 'none', transform: openOthers[g.mi] ? 'rotate(180deg)' : 'none' }} />
                    </button>
                  )}
                  {canEdit && openOthers[g.mi] && g.others.map(r => actRow(r, g.mi))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  // ── 화면: 전체(계좌 여럿) — 계좌 목록 · 계좌마다 그 달 예상·입금 · 누르면 그 계좌 화면 ──
  const renderOverview = () => (
    <div>
      <div style={{ padding: '18px 20px 6px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 14, color: C.sub }}>{viewYear}년 예상 · 세전</span>
        <span style={{ fontSize: 'clamp(26px, 8vw, 32px)', fontWeight: 700, letterSpacing: '-1px', color: DC.plan }}>{W(sums.expAnnual)}원</span>
        {sums.expTax > 0 && (
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 14.5 }}>
            <span><span style={{ color: C.sub }}>세후 </span><span style={{ fontWeight: 600, color: DC.paid }}>{W(expAfter)}원</span></span>
            <span><span style={{ color: C.sub }}>과세 </span><span style={{ fontWeight: 600, color: DC.tax }}>{W(sums.expTax)}원</span></span>
          </div>
        )}
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'baseline', marginTop: 8, fontSize: 14.5 }}>
          <span><span style={{ color: C.sub }}>받은 분배금 · 세후 </span><span style={{ fontWeight: 700, color: DC.paid }}>{W(sums.actAnnual)}원</span></span>
          {sums.actTax > 0 && <span><span style={{ color: C.sub }}>과세 </span><span style={{ fontWeight: 600, color: DC.tax }}>{W(sums.actTax)}원</span></span>}
        </div>
        {expAfter > 0 && (
          <div style={{ height: 8, borderRadius: 999, background: C.pill, overflow: 'hidden' }}>
            <span style={{ display: 'block', height: '100%', width: `${pctOf(sums.actAnnual, expAfter)}%`, background: DC.paid }} />
          </div>
        )}
      </div>
      {expBars()}
      {sectionTitle(`${mi + 1}월`, (
        <span style={{ fontSize: 13.5, display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <span><span style={{ color: C.sub }}>예상 </span><span style={{ fontWeight: 700 }}>{W(sums.expMonthly[mi] || 0)}</span></span>
          <span><span style={{ color: C.sub }}>입금 </span><span style={{ fontWeight: 700, color: DC.paid }}>{W(sums.actMonthly[mi] || 0)}</span></span>
        </span>
      ))}
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {acctList.map(a => {
          const none = !(a.exp > 0) && !(a.net > 0) && a.count === 0;
          return (
            <button key={a.pid} type="button" onClick={() => goAcct(a.pid)}
              style={{ ...RESET, width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '13px 10px 13px 20px', minHeight: 70, boxSizing: 'border-box', borderTop: `1px solid ${C.line}`, color: C.text, textAlign: 'left' }}>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span style={{ fontSize: 16, fontWeight: 700, ...ELLIPSIS }}>{a.name}</span>
                <span style={{ fontSize: 13, color: C.sub, ...ELLIPSIS }}>
                  {a.count > 0 && <span>종목 {a.count}</span>}
                  {a.total > 0 && <span style={{ color: a.entered < a.total ? DC.plan : C.sub }}>{a.count > 0 ? ' · ' : ''}입력 {a.entered}/{a.total}</span>}
                  {a.sep && <span>{a.count > 0 || a.total > 0 ? ' · ' : ''}분리과세</span>}
                </span>
              </span>
              <span style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, opacity: none ? 0.55 : 1 }}>
                <span style={{ fontSize: 15 }}><span style={{ fontSize: 12.5, color: C.sub }}>예상 </span><span style={{ fontWeight: 600 }}>{a.exp > 0 ? `${W(a.exp)}원` : '-'}</span></span>
                <span style={{ fontSize: 15 }}><span style={{ fontSize: 12.5, color: C.sub }}>입금 </span><span style={{ fontWeight: 600, color: a.net > 0 ? DC.paid : C.sub }}>{a.net > 0 ? `${W(a.net)}원` : '-'}</span></span>
              </span>
              <ChevronRight size={20} aria-hidden="true" style={{ flex: 'none', color: C.sub }} />
            </button>
          );
        })}
      </div>
    </div>
  );

  // ── 화면: 과표 ──
  const renderTax = () => (
    <div>
      <div style={{ padding: '18px 20px 6px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 14, color: C.sub }}>{viewYear}년 예상 과세 합계</span>
        <span style={{ fontSize: 'clamp(26px, 8vw, 32px)', fontWeight: 700, letterSpacing: '-1px', color: DC.tax }}>{W(taxTotals.grandExpected)}원</span>
      </div>
      <div style={{ padding: '12px 20px 4px' }}>
        <MonthBars C={C} values={taxTotals.monthlyExpected} colorOf={() => DC.tax} sel={mi} onPick={setMi} height={44} />
      </div>
      {sectionTitle(`${mi + 1}월`, <span style={{ fontSize: 14, fontWeight: 700, color: DC.tax }}>{W(taxTotals.monthlyExpected[mi] || 0)}원</span>)}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '0 20px 8px' }}>
        {cards.length === 0 && <div style={{ padding: '24px 0', textAlign: 'center', color: C.sub, fontSize: 14 }}>국내 ETF 없음</div>}
        {cards.map(c => {
          const hs = barHeights(c.bars, 32);
          return (
            <button key={c.code} type="button" onClick={() => { setCalcCode(c.code); setCalcOpen({}); }}
              style={{ ...RESET, display: 'flex', flexDirection: 'column', gap: 10, padding: 16, borderRadius: 16, background: C.card, color: C.text, textAlign: 'left' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, width: '100%' }}>
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <span style={{ fontSize: 15.5, fontWeight: 700, ...ELLIPSIS }}>{c.name}</span>
                  <span style={{ fontSize: 12.5, color: C.sub, ...ELLIPSIS }}>{c.orphan ? '삭제된 종목' : `보유 ${Q(c.qty)}주`} · 연 {W(c.annual)}원</span>
                </span>
                <ChevronRight size={20} aria-hidden="true" style={{ flex: 'none', color: C.sub }} />
              </span>
              <span aria-hidden="true" style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', alignItems: 'end', gap: 3, height: 34 }}>
                {hs.map((h, i) => <span key={i} style={{ height: h > 0 ? h : 2, borderRadius: '2px 2px 0 0', background: h > 0 ? DC.tax : C.line, opacity: i === mi || h === 0 ? 1 : 0.4 }} />)}
              </span>
              <span style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', paddingTop: 10, borderTop: `1px solid ${C.line}` }}>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}><span style={{ fontSize: 12, color: C.sub }}>배당 과표</span><span style={{ fontSize: 14.5, fontWeight: 600 }}>{TB(c.ex)}</span></span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}><span style={{ fontSize: 12, color: C.sub }}>평균 과표</span><span style={{ fontSize: 14.5, fontWeight: 600, color: DC.plan }}>{TB(c.avg)}</span></span>
                <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}><span style={{ fontSize: 12, color: C.sub }}>예상 과세</span><span style={{ fontSize: 14.5, fontWeight: 700, color: DC.tax }}>{c.expected > 0 ? `${W(c.expected)}원` : '-'}</span></span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  // ── 화면: 평균 과표 계산기(종목 하나) ──
  const renderCalc = () => {
    const row = calcRow;
    const avgNow = taxNowAvg(row, todayKST);
    return (
      <div style={{ position: 'absolute', inset: 0, zIndex: 20, display: 'flex', flexDirection: 'column', background: C.bg }}>
        <div style={{ height: 56, flex: 'none', display: 'flex', alignItems: 'center', padding: '0 4px', borderBottom: `1px solid ${C.line}` }}>
          <button type="button" aria-label="뒤로" onClick={() => setCalcCode('')} style={{ ...ICON_BTN, color: C.text }}><ChevronLeft size={26} /></button>
          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
            <span style={{ fontSize: 17, fontWeight: 700, ...ELLIPSIS }}>{row.stock.name || row.stock.code}</span>
            <span style={{ fontSize: 12.5, color: C.sub, ...ELLIPSIS }}>평균 과표 계산기 · {acctName(taxId)}</span>
          </span>
          <button type="button" aria-label="사진으로 넣기" title="사진으로 넣기" onClick={photo} style={{ ...ICON_BTN, color: C.text }}><Camera size={23} /></button>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', paddingBottom: canEdit ? 96 : 24 }}>
          <div style={{ margin: '16px 20px 8px', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', background: C.card, borderRadius: 14, padding: '14px 0' }}>
            {[['보유', `${Q(row.currentQty)}주`, C.text], ['평균 과표', TB(avgNow), DC.plan], ['평균단가', TB(row.avgBuy && row.avgBuy.value), C.text]].map(([l, v, col], i) => (
              <div key={l} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, borderLeft: i ? `1px solid ${C.line}` : 'none', minWidth: 0, padding: '0 4px' }}>
                <span style={{ fontSize: 12.5, color: C.sub }}>{l}</span>
                <span style={{ fontSize: 16, fontWeight: 700, color: col, ...ELLIPSIS, maxWidth: '100%' }}>{v}</span>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 10, borderTop: `1px solid ${C.line}` }}>
            {groups.length === 0 && <div style={{ padding: '28px 20px', textAlign: 'center', color: C.sub, fontSize: 14 }}>매매 기록 없음</div>}
            {groups.map((g, gi) => {
              const open = calcOpen[g.ym] ?? gi < 2;
              const sm = taxMonthSummary(g.evRows);
              const qn = (n) => `${Q(n)}주`;
              const hold = taxGroupHold(g, sm, qn);
              const gAvg = taxGroupAvg(g, sm, fmtTaxBase);
              const gReal = sm.realizedCount > 0;
              return (
                <div key={g.ym || 'none'} style={{ borderBottom: `1px solid ${C.line}` }}>
                  <button type="button" aria-expanded={open} onClick={() => setCalcOpen(o => ({ ...o, [g.ym]: !open }))}
                    style={{ ...RESET, width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '0 20px', minHeight: 52, background: open ? C.head : 'transparent', textAlign: 'left' }}>
                    <span style={{ flex: 'none', minWidth: 64, fontSize: 15.5, fontWeight: 700 }}>{taxGroupLabel(g.ym)}</span>
                    <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2, padding: '7px 0' }}>
                      <span style={{ fontSize: 13, color: C.sub, ...ELLIPSIS }}>{taxGroupSummary(g, sm, qn)}</span>
                      {hold && <span style={{ fontSize: 12, color: C.sub, opacity: 0.8, ...ELLIPSIS }}>{hold}</span>}
                      {(gAvg || gReal) && (
                        <span style={{ fontSize: 12, color: C.sub, opacity: 0.8, display: 'flex', flexWrap: 'wrap', columnGap: 6 }}>
                          {gAvg && <span style={{ color: DC.plan }}>{gAvg}</span>}
                          {gReal && <span>실현손익 <span style={{ color: sm.realized >= 0 ? C.up : C.down }}>{hideAmounts ? MASK : `${sm.realized >= 0 ? '+' : ''}${fmtWon(sm.realized)}`}</span></span>}
                        </span>
                      )}
                    </span>
                    {g.expected > 0 && <span style={{ flex: 'none', fontSize: 13.5, fontWeight: 600, color: DC.tax }}>{W(g.expected)}원</span>}
                    <ChevronDown size={20} aria-hidden="true" style={{ flex: 'none', color: C.sub, transform: open ? 'rotate(180deg)' : 'none' }} />
                  </button>
                  {open && (
                    <div style={{ background: C.head }}>
                      {g.rows.map(r => {
                        const isDiv = r.kind === 'div';
                        const inner = (
                          <>
                            <span style={{ flex: 'none', width: 54, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 5 }}>
                              <span style={{ fontSize: 14, fontWeight: 700 }}>{mdOf(r.date) || (isDiv ? `${Number(r.ym.slice(5, 7))}월` : '-')}</span>
                              {tag(r.kind, TAX_KIND_LABEL[r.kind])}
                            </span>
                            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
                              <span style={{ fontSize: 14.5, ...ELLIPSIS }}>{isDiv ? `${Q(r.qty)}주` : `${Q(r.qty)}주 × ${P(r.price)}`}</span>
                              <span style={{ fontSize: 12.5, color: C.sub, ...ELLIPSIS }}>{isDiv ? `배당 과표 ${TB(r.ex)}` : r.kind === 'buy' && !(r.taxBase > 0) ? <span style={{ color: DC.plan }}>과표 빈칸</span> : `과표 ${TB(r.taxBase)}`}{isDiv && r.tbBlank > 0 && <span style={{ color: DC.plan }}>{` · 과표 빈칸 ${r.tbBlank}건`}</span>}</span>
                            </span>
                            <span style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 5 }}>
                              <span style={{ fontSize: 12, color: C.sub }}>{isDiv ? '예상 과세' : r.kind === 'sell' && r.profit != null ? '손익' : '평균 과표'}</span>
                              {isDiv
                                ? <span style={{ fontSize: r.avgUnknown ? 12.5 : 14.5, fontWeight: 600, color: r.avgUnknown ? C.sub : DC.tax }}>{r.avgUnknown ? '평균 과표 필요' : r.expected > 0 ? `${W(r.expected)}원` : '-'}</span>
                                : r.kind === 'sell' && r.profit != null
                                  ? <span style={{ fontSize: 14.5, fontWeight: 600, color: r.profit >= 0 ? C.up : C.down }}>{hideAmounts ? MASK : `${r.profit >= 0 ? '+' : ''}${fmtWon(r.profit)}`}</span>
                                  : <span style={{ fontSize: 14.5, fontWeight: 600 }}>{TB(r.avgAfter)}</span>}
                            </span>
                            {canEdit && <Pencil size={15} aria-hidden="true" style={{ flex: 'none', color: C.sub, opacity: 0.7 }} />}
                          </>
                        );
                        const rowStyle = { display: 'flex', alignItems: 'center', gap: 12, padding: '11px 20px', minHeight: 62, boxSizing: 'border-box', borderTop: `1px solid ${C.line}`, width: '100%', textAlign: 'left' };
                        return canEdit
                          ? <button key={r.id} type="button" onClick={() => (isDiv ? openEx(r.ym) : openTrade(r.evt))} style={{ ...RESET, ...rowStyle, color: C.text }}>{inner}</button>
                          : <div key={r.id} style={rowStyle}>{inner}</div>;
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        {canEdit && (
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '12px 20px calc(14px + env(safe-area-inset-bottom, 0px))', display: 'flex', gap: 10, background: C.bg, borderTop: `1px solid ${C.line}` }}>
            <button type="button" aria-label="사진으로 넣기" title="사진으로 넣기" onClick={photo} style={camBtn}><Camera size={24} /></button>
            <button type="button" onClick={() => openTrade(null)} style={bigBtn(true)}><Plus size={20} aria-hidden="true" />행 넣기</button>
          </div>
        )}
      </div>
    );
  };

  // ── 창(아래에서 올라오는 시트) ──
  const renderSheet = () => {
    if (!sheet) return null;
    const close = () => setSheet(null);
    if (sheet.kind === 'year') {
      return (
        <Sheet C={C} title="연도" onClose={close}>
          <div style={{ display: 'flex', flexDirection: 'column', margin: '0 -20px' }}>
            {years.map(y => (
              <button key={y} type="button" aria-pressed={y === viewYear} onClick={() => { setSelYear(y === currentYear ? null : y); close(); }}
                style={{ ...RESET, display: 'flex', alignItems: 'center', gap: 12, padding: '0 24px', minHeight: 54, background: y === viewYear ? C.selRow : 'transparent', fontSize: 16, fontWeight: y === viewYear ? 700 : 500, textAlign: 'left' }}>
                <span style={{ flex: 1 }}>{y}년</span>
                {y === viewYear && <Check size={20} aria-hidden="true" />}
              </button>
            ))}
          </div>
        </Sheet>
      );
    }
    if (sheet.kind === 'photoAcct') {
      return (
        <Sheet C={C} title="어느 계좌의 사진인가요?" onClose={close}>
          <div style={{ display: 'flex', flexDirection: 'column', margin: '0 -20px' }}>
            {pfsAll.map(p => (
              <button key={p.id} type="button" onClick={() => { close(); onPhoto(p.id); }}
                style={{ ...RESET, display: 'flex', alignItems: 'center', gap: 12, padding: '0 24px', minHeight: 54, fontSize: 16, textAlign: 'left' }}>
                <span style={{ flex: 1, minWidth: 0, ...ELLIPSIS }}>{p.title || p.name || '계좌'}</span>
                <ChevronRight size={18} aria-hidden="true" style={{ color: C.sub }} />
              </button>
            ))}
          </div>
        </Sheet>
      );
    }
    if (sheet.kind === 'actual') {
      const r = sheet.row;
      const f = (k) => (v) => setForm(o => ({ ...o, [k]: v }));
      return (
        <Sheet C={C} title="입금 입력" sub={`${r.name} · ${sheet.mi + 1}월${acctId === 'all' && many && r.acct ? ` · ${r.acct}` : ''}`} onClose={close}>
          {r.predicted > 0 && !r.guess && <div style={{ fontSize: 14, color: C.sub }}>예상 세전 <span style={{ color: C.text, fontWeight: 600 }}>{W(r.predicted)}원</span>{r.predictedUsd > 0 ? ` · ${U(r.predictedUsd)}` : ''}</div>}
          {r.overseas ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
              <Field C={C} label="세후 입금액($)" value={form.usd ?? ''} onChange={f('usd')} unit="$" color={DC.paid} />
              <Field C={C} label="세후 입금액(원)" value={form.krw ?? ''} onChange={f('krw')} unit="원" inputMode="numeric" color={DC.paid} />
              <Field C={C} label="과세" value={form.tax ?? ''} onChange={f('tax')} unit="원" inputMode="numeric" color={DC.tax} span />
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
              <Field C={C} label="세후 입금액" value={form.amt ?? ''} onChange={f('amt')} unit="원" inputMode="numeric" color={DC.paid} />
              <Field C={C} label="과세" value={form.tax ?? ''} onChange={f('tax')} unit="원" inputMode="numeric" color={DC.tax} />
            </div>
          )}
          <div style={{ display: 'flex', gap: 10, marginTop: 2 }}>
            {r.entered && <button type="button" onClick={() => saveActual(true)} style={{ ...bigBtn(false), flex: 'none', width: 96, fontSize: 15.5 }}>비우기</button>}
            <button type="button" onClick={() => saveActual(false)} style={bigBtn(true)}>넣기</button>
          </div>
        </Sheet>
      );
    }
    if (sheet.kind === 'trade' || sheet.kind === 'ex') {
      const isEx = sheet.kind === 'ex';
      const editing = isEx ? sheet.fixed : !!sheet.evt;
      const pick = (k) => {
        if (k === 'div') { openEx(''); return; }
        if (isEx) { setForm({ ...taxFormOf(null, todayKST, prevOf(todayKST)), side: k }); setSheet({ kind: 'trade', evt: null }); return; }
        setForm(o => ({ ...o, side: k }));
      };
      const f = (k) => (v) => setForm(o => ({ ...o, [k]: v }));
      // 날짜를 바꾸면 전일 수량을 다시 조회한다(PC handleEventDateChange와 같다) — 그 뒤 직접 고칠 수 있다
      const onDate = (v) => setForm(o => ({ ...o, date: v, prev: /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(prevOf(v)) : o.prev }));
      const md = isEx ? monthOf(form.ym) : null;
      const adjOk = !!(md && div.onTaxAdj);
      const segItems = editing
        ? (isEx ? [['div', '배당', DC.tag.div]] : [['buy', '매수', DC.tag.buy], ['sell', '매도', DC.tag.sell]])
        : [['buy', '매수', DC.tag.buy], ['sell', '매도', DC.tag.sell], ['div', '배당', DC.tag.div]];
      const ok = isEx ? monthYms.indexOf(form.ym) >= 0 : taxFormOk(form);
      return (
        <Sheet C={C} title={editing ? '행 고치기' : '행 넣기'} sub={calcRow ? (calcRow.stock.name || calcRow.stock.code) : ''} onClose={close}>
          <Seg C={C} items={segItems} value={isEx ? 'div' : form.side} onPick={pick} height={44} />
          {isEx ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
              {sheet.fixed ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 14px', borderRadius: 14, background: C.card, border: `1px solid ${C.line2}` }}>
                  <span style={{ fontSize: 13, color: C.sub }}>달</span>
                  <span style={{ fontSize: 18, fontWeight: 600 }}>{viewYear}.{String(form.ym || '').slice(5, 7)}</span>
                </div>
              ) : (
                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 14px', borderRadius: 14, background: C.card, border: `1px solid ${C.line2}`, minWidth: 0 }}>
                  <span style={{ fontSize: 13, color: C.sub }}>달</span>
                  <select value={form.ym || ''} onChange={(e) => setForm(taxExFormOf(monthOf(e.target.value), e.target.value))} aria-label="달" style={{ ...INPUT, colorScheme: C.scheme, appearance: 'none' }}>
                    {monthYms.map(ym => <option key={ym} value={ym}>{viewYear}.{ym.slice(5, 7)}</option>)}
                  </select>
                </label>
              )}
              <Field C={C} label="배당 과표" value={form.ex ?? ''} onChange={f('ex')} unit="원" color={DC.plan} />
              {div.onTaxAvg && (
                <Field C={C} label="평균 과표" value={form.avg ?? ''} onChange={f('avg')} unit="원" color={DC.plan} span
                  placeholder={md && md.computedAvgVal > 0 ? `자동 ${fmtTaxBase(md.computedAvgVal)}` : '자동'} />
              )}
              {adjOk && md.adjApplied && (
                <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 14, background: C.card, border: `1px solid ${C.line2}` }}>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 14.5, color: DC.plan, ...ELLIPSIS }}>⚑ 조정됨 {md.adj && md.adj.kind === 'lowerBound' ? '≥' : ''}{TB(md.adj && md.adj.value)}</span>
                  <button type="button" onClick={() => applyAdj(md, false)} style={{ ...RESET, flex: 'none', height: 36, padding: '0 14px', borderRadius: 10, background: C.pill, fontSize: 14.5, fontWeight: 600 }}>해제</button>
                </div>
              )}
              {adjOk && md.showSuggest && md.suggest && (
                <button type="button" onClick={() => applyAdj(md, true)}
                  style={{ ...RESET, gridColumn: '1 / -1', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '12px 14px', borderRadius: 14, background: C.card, border: `1px solid ${DC.plan}`, color: C.text }}>
                  <span style={{ fontSize: 14.5, ...ELLIPSIS }}>실제 과세 {W(md.obs && md.obs.taxAmount)}원으로 맞추기</span>
                  <span style={{ flex: 'none', fontSize: 15, fontWeight: 700, color: DC.plan }}>→ {md.suggest.kind === 'lowerBound' ? '≥' : ''}{TB(md.suggest.value)}</span>
                </button>
              )}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
              <Field C={C} label="날짜" type="date" value={form.date ?? ''} onChange={onDate} />
              <Field C={C} label="전일 수량" value={form.prev ?? ''} onChange={f('prev')} unit="주" inputMode="numeric"
                extra={<button type="button" aria-label="전일 수량 다시 조회" title="전일 수량 다시 조회" onClick={(e) => { e.preventDefault(); setForm(o => ({ ...o, prev: String(prevOf(o.date)) })); }}
                  style={{ ...RESET, flex: 'none', width: 30, height: 30, marginRight: -6, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.sub }}><RotateCcw size={16} /></button>} />
              <Field C={C} label="수량" value={form.qty ?? ''} onChange={f('qty')} unit="주" inputMode="numeric" />
              <Field C={C} label={form.side === 'sell' ? '매도 단가' : '매수 단가'} value={form.price ?? ''} onChange={f('price')} unit="원" />
              <Field C={C} label="과표기준가" value={form.taxBase ?? ''} onChange={f('taxBase')} unit="원" color={DC.plan} span />
            </div>
          )}
          {preview && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '12px 16px', borderRadius: 12, background: C.head }}>
              <span style={{ fontSize: 14, color: C.sub }}>{isEx ? '예상 과세' : preview.sell && preview.profit != null ? '손익' : '평균 과표'}</span>
              {isEx
                ? <span style={{ fontSize: 16, fontWeight: 700, color: DC.tax }}>{preview.expected > 0 ? `${W(preview.expected)}원` : '-'}</span>
                : preview.sell && preview.profit != null
                  ? <span style={{ fontSize: 16, fontWeight: 700, color: preview.profit >= 0 ? C.up : C.down }}>{hideAmounts ? MASK : `${preview.profit >= 0 ? '+' : ''}${fmtWon(preview.profit)}원`}</span>
                  : <span style={{ fontSize: 16, fontWeight: 700, color: DC.plan }}>{TB(preview.avg)}</span>}
            </div>
          )}
          <div style={{ display: 'flex', gap: 10, marginTop: 2 }}>
            {!isEx && sheet.evt && (
              <button type="button" onClick={deleteTrade} style={{ ...bigBtn(false), flex: 'none', width: delArm ? 124 : 96, fontSize: 15.5, color: delArm ? C.up : C.sub }}>{delArm ? '지우기 확인' : '지우기'}</button>
            )}
            {isEx && sheet.fixed && (
              <button type="button" onClick={() => saveEx(true)} style={{ ...bigBtn(false), flex: 'none', width: 96, fontSize: 15.5 }}>비우기</button>
            )}
            <button type="button" disabled={!ok} onClick={() => (isEx ? saveEx(false) : saveTrade())} style={{ ...bigBtn(ok), opacity: ok ? 1 : 0.6 }}>{editing ? '고치기' : '넣기'}</button>
          </div>
        </Sheet>
      );
    }
    return null;
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="분배금" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', background: C.bg, color: C.text }}>
      <div style={{ height: 56, flex: 'none', display: 'flex', alignItems: 'center', padding: '0 4px', borderBottom: `1px solid ${C.line}` }}>
        <button type="button" aria-label="뒤로" title="뒤로" onClick={inAcct && !only ? () => setAcct('all') : onClose} style={{ ...ICON_BTN, color: C.text }}><ChevronLeft size={26} /></button>
        <span style={{ flex: 1, minWidth: 0, fontSize: 19, fontWeight: 700, letterSpacing: '-0.4px', ...ELLIPSIS }}>{inAcct ? acctName(acctId) || '분배금' : '분배금'}</span>
        {div?.onRefresh && (
          <button type="button" aria-label="분배금 새로고침" title="분배금 새로고침" aria-busy={refreshing} disabled={refreshing} onClick={refreshDiv}
            style={{ ...ICON_BTN, color: C.text, opacity: refreshing ? 0.5 : 1 }}><RotateCw size={21} className={refreshing ? 'animate-spin' : undefined} /></button>
        )}
        <button type="button" aria-label="사진으로 넣기" title="사진으로 넣기" onClick={photo} style={{ ...ICON_BTN, color: C.text }}><Camera size={23} /></button>
        <button type="button" aria-haspopup="dialog" onClick={() => setSheet({ kind: 'year' })}
          style={{ ...RESET, height: 34, display: 'flex', alignItems: 'center', gap: 4, padding: '0 10px 0 14px', marginRight: 10, borderRadius: 999, background: C.pill, fontSize: 15, fontWeight: 600 }}>
          {viewYear}<ChevronDown size={18} aria-hidden="true" />
        </button>
      </div>
      <div ref={scrollRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch', paddingBottom: 30 }}>
        {overview && renderOverview()}
        {!overview && (
          <div style={{ padding: '12px 20px 0' }}>
            <Seg C={C} items={tabs.map(([k, l]) => [k, l])} value={tabId} onPick={(k) => { setTab(k); setCalcCode(''); }} />
          </div>
        )}
        {!overview && tabId === 'expected' && renderExpected()}
        {!overview && tabId === 'actual' && renderActual()}
        {!overview && tabId === 'tax' && renderTax()}
      </div>
      {calcRow && renderCalc()}
      {renderSheet()}
    </div>
  );
}
