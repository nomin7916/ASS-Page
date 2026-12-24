// @ts-nocheck
import React, { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import { cleanNum, formatCurrency, dividendPayDate, buildHeldNameMap, parseDividendApiResult, overseasInvestAmount, bookCostOf, resolveHoldings } from '../utils';
import { fetchDividendHistory, fetchYahooDividendHistory, fetchStockInfo, fetchUsStockInfo } from '../api';
import KrEtfTaxMatrix from './KrEtfTaxMatrix';
import OverseasTradeLedger from './OverseasTradeLedger';
import ErrorBoundary from './ErrorBoundary';
import CardExpandButton from './CardExpandButton';
import { resolveAvgAdjState, avgAdjTooltip } from '../krEtfTaxHelpers';
import { dividendYearChoices, resolveDividendViewYear } from '../dividendYear';
import { dividendRecordQty } from '../dividendQty';
import { getTodayKST } from '../hooks/useMarketCalendar';
import { Camera, RotateCcw, X } from 'lucide-react';
import { loadOcrEngine, ocrFile } from '../screenOcr';
import { parseOcrDividends, parseOcrDivNotice, planDivPhoto, pickDivPlan } from '../tradeOcr';
import { shotDateOf } from '../photoRoute';
import { learnPhotoName } from '../etfBrand';
import { PASTE_PHOTO_ACCEPT, TAX_CALC_TYPES } from '../taxCalcPaste';

const MONTHS = ['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월'];
const formatUsd = (v) => v > 0 ? `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : null;

const isKrCode = (code) => /^[A-Z0-9]{5,6}$/i.test(String(code || ''));
const isUsCode = (code) => /^[A-Z]{1,5}$/i.test(String(code || ''));
const getCodeType = (code, pf) => {
  if (pf.accountType === 'overseas') return isUsCode(code) ? 'us' : null;
  return isKrCode(code) ? 'kr' : null;
};

// 포트폴리오 테이블에서 삭제됐지만 사용자가 입력한 분배금 데이터가 계좌에 남아있는 코드('삭제됨'
// 유령 행). handleDeleteStock은 종목 행만 지우고 코드별 분배금 맵은 그대로 두므로, 그 데이터를
// 계속 표시·편집할 수 있도록 유령 행으로 노출한다(금액이 실제 입력된 맵만 트리거 — 수량 override
// 단독은 제외해 빈 행 방지). 저장 키(exYm)는 삭제 전과 동일한 dividendHistory/exDate에서 산출되므로
// 삭제 후에도 같은 셀에 그대로 매핑된다.
function getDividendOrphanCodes(pf, items = pf.portfolio) {
  const inPortfolio = new Set((items || []).map(i => String(i.code)));
  // 같은 코드로 만든 '수동 추가 행'(extraDividendRows)이 이미 있으면 유령 행을 만들지 않는다.
  // extraDividendRows도 '제거된 종목의 과거 배당 기록용'이라 목적이 동일 — 둘 다 합산되면 같은
  // 배당이 월/연 합계에서 이중 계상되고 같은 종목이 2줄로 뜬다. 기존 수동 행(사용자의 명시적 선택)을
  // 우선하고 유령 행은 억제한다(actualDividend 데이터는 계좌에 남아, 수동 행 삭제 시 유령 행 복원).
  const extraCodes = new Set((pf.extraDividendRows || []).map(r => String(r.code || '').trim()).filter(Boolean));
  const codes = new Set();
  const collect = (m) => Object.entries(m || {}).forEach(([code, byMonth]) => {
    if (byMonth && Object.keys(byMonth).length > 0
      && !inPortfolio.has(String(code)) && !extraCodes.has(String(code))
      && getCodeType(code, pf)) codes.add(String(code));
  });
  collect(pf.actualDividend);
  collect(pf.actualDividendUsd);
  collect(pf.actualAfterTaxUsd);
  collect(pf.actualAfterTaxKrw);
  collect(pf.dividendTaxAmounts);
  return [...codes];
}

// maxYear가 있으면 그 해 이하의 값만 본다 — 지난 연도 표에 그 뒤 해의 공시액이 끌려오지 않게(look-ahead 금지).
function buildMonthPrediction(codeHistory, maxYear = null) {
  const pred = {};
  for (let m = 1; m <= 12; m++) {
    const mo = String(m).padStart(2, '0');
    const entries = Object.entries(codeHistory || {})
      .filter(([key]) => key.endsWith(`-${mo}`) && (maxYear == null || Number(key.slice(0, 4)) <= maxYear))
      .sort(([a], [b]) => b.localeCompare(a));
    if (entries.length > 0) pred[m] = entries[0][1];
  }
  return pred;
}

// 월별 배당락일 예측: 같은 월(MM)의 가장 최근 연도 배당락일(YYYY-MM-DD) 선택
function buildMonthExPrediction(codeExHistory, maxYear = null) {
  const pred = {};
  for (let m = 1; m <= 12; m++) {
    const mo = String(m).padStart(2, '0');
    const entries = Object.entries(codeExHistory || {})
      .filter(([key]) => key.endsWith(`-${mo}`) && (maxYear == null || Number(key.slice(0, 4)) <= maxYear))
      .sort(([a], [b]) => b.localeCompare(a));
    if (entries.length > 0) pred[m] = entries[0][1];
  }
  return pred;
}

// 'YYYY-MM-DD' → 'MM/DD' (없으면 '')
const fmtMD = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? `${s.slice(5, 7)}/${s.slice(8, 10)}` : '';

// 지난 연도 표의 보유 종목·수량 = 그 해 말일의 자산검증 스냅샷(그 해 마지막 보유 구성).
// 올해는 지금 포트폴리오 그대로. 스냅샷이 하나도 없으면(kind 'live') 지금 포트폴리오로 폴백한다.
// ⚠️ 그 해가 끝난 뒤에 기록을 시작한 계좌(baselineDate > 그 해 말일)는 보유 없음 — resolveHoldings는 이때
//    baseline 스냅샷(나중 구성)을 '추정'으로 돌려주므로, 그대로 쓰면 없던 계좌에 그 해 예상 분배금이 생긴다.
function holdingsForYear(pf, year, isPast) {
  if (!isPast) return pf.portfolio || [];
  const yearEnd = `${year}-12-31`;
  if (pf.baselineDate && yearEnd < String(pf.baselineDate)) return [];
  const r = resolveHoldings(pf, yearEnd);
  return r.kind === 'live' ? (pf.portfolio || []) : (r.items || []);
}

// 그날 장 마감 보유 수량(자산검증 스냅샷 — 계산기 '전일 수량'과 같은 소스). 스냅샷이 하나도 없으면(live) 모름 → null.
function holdingQtyAt(pf, code, date) {
  const r = resolveHoldings(pf, date);
  if (r.kind === 'live') return null;
  const it = (r.items || []).find(i => String(i.code) === String(code));
  return it ? cleanNum(it.quantity) : 0;
}

// 그날 보유가 추정인가 — 첫 기록(baselineDate) 전 날짜는 첫 기록의 구성을 빌려 올 뿐이라 그때 정말 가지고 있었는지 모른다
// (자산검증에서 확인한 계좌는 추정이 아니다). 기록이 하나도 없는 계좌(live)는 종전대로.
function holdingGuessed(pf, date) {
  const r = resolveHoldings(pf, date);
  return r.kind === 'baseline' && !!r.estimated;
}

// 분배금 한 건의 계산 수량 — 공시된 분배금은 공시일(배당락 전 영업일) 장 마감 보유 수량(규칙은 dividendQty.ts).
// ⚠️ 국내 계좌만. 해외는 스냅샷 날짜(KST 기록일)와 미국 거래일이 하루 어긋나 그날 보유를 잘못 읽는다 → 지금 수량.
function srcDividendQty(pf, code, s, codeHistory, currentQty, today, hol) {
  if (pf.accountType === 'overseas') return { qty: currentQty, source: 'current', qtyDate: '' };
  return dividendRecordQty({
    exDate: s.exDateRaw,
    announced: !s.exPredicted && !!codeHistory?.[s.exYm],
    today,
    holidays: hol,
    currentQty,
    holdingAt: (d) => holdingQtyAt(pf, code, d),
  });
}

// 종목의 배당락→지급 슬롯 오프셋(개월) 추정. 월배당 T+2 관례상 직전월 배당락→익월
// 지급이면 1, 배당락·지급이 동월(월초/월중형)이면 0. 비어있는 미래 지급월의 폴백
// 배당락 키를 실제 소스와 동일 오프셋으로 맞춰, 폴백 키가 다른 슬롯의 실제 저장 키와
// 겹쳐 두 달 셀이 같은 키를 읽고/쓰는 버그(한 셀 수정·삭제가 옆 달에 전이)를 막는다.
function slotExOffset(slots) {
  const counts = new Map();
  slots.forEach((srcs, payIdx) => {
    srcs.forEach(s => {
      const off = ((payIdx - s.exMonthIdx) % 12 + 12) % 12;
      counts.set(off, (counts.get(off) || 0) + 1);
    });
  });
  if (!counts.size) return 1; // 실제 소스가 전혀 없으면 월배당 관례(1)로 가정
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
}

// 비어있는 미래 지급월에 사용자가 실수령액을 직접 기록할 때 쓸 폴백 배당락 키.
// 빈 슬롯은 예측 분배금을 표시하지 않고(빈 셀) 사용자 입력만 받으므로, 폴백 키가
// (1) 실제 소스의 배당락월 키, (2) 다른 빈 슬롯의 폴백 키와 절대 겹치지 않도록
// 보장한다. 겹치면 한 셀 편집·삭제가 옆 달로 전이된다(사용자 보고 버그).
// 반환: 슬롯별 폴백 exYm 배열(실제 소스 있는 슬롯은 null). slots가 고정이면
// 결과도 결정적이라 입력 전후 같은 키를 가리켜 값이 같은 셀에 유지된다.
function buildFallbackExYms(slots, CY) {
  const off = slotExOffset(slots);
  const used = new Set();
  slots.forEach(srcs => srcs.forEach(s => used.add(s.exYm)));
  return slots.map((srcs, payIdx) => {
    if (srcs.length) return null;
    let raw = payIdx - off;
    let exYm = '';
    for (let guard = 0; guard < 24; guard++) {
      const exMonthIdx = ((raw % 12) + 12) % 12;
      const year = raw < 0 ? CY - 1 : raw > 11 ? CY + 1 : CY;
      exYm = `${year}-${String(exMonthIdx + 1).padStart(2, '0')}`;
      if (!used.has(exYm)) break;
      raw -= 1; // 충돌 시 한 달 앞으로 이동해 고유 키 확보
    }
    used.add(exYm);
    return exYm;
  });
}

// 종목 배당 주기/지급 시점 분류 배지 (코드명 옆 표시).
// - 데이터상 연 1회 → '년말', 연 2~6회 → '분기'
// - 월배당(연 7회 이상) → 대표 배당락일의 지급일(+2영업일) 일자로 월초/월중/월말
//   (배당락 월말 → 지급 월초 → '월초', 배당락 10~15일 → 지급 월중 → '월중')
function classifyCadence(hist, exH, hol) {
  const keys = Object.keys(hist || {});
  if (!keys.length) return null;
  const byYear = {};
  keys.forEach(k => {
    const [y, m] = String(k).split('-');
    if (!y || !m) return;
    (byYear[y] || (byYear[y] = new Set())).add(m);
  });
  const counts = Object.values(byYear).map(s => s.size);
  if (!counts.length) return null;
  const freq = Math.max(...counts);
  if (freq <= 1) return { label: '년말', cls: 'text-purple-300 border-purple-400/50' };
  if (freq <= 6) return { label: '분기', cls: 'text-teal-300 border-teal-400/50' };
  const payDays = Object.values(exH || {})
    .map(ex => dividendPayDate(ex, hol))
    .filter(pd => /^\d{4}-\d{2}-\d{2}$/.test(String(pd)))
    .map(pd => Number(pd.slice(8, 10)))
    .sort((a, b) => a - b);
  if (!payDays.length) return { label: '월', cls: 'text-sky-300 border-sky-400/50' };
  const med = payDays[Math.floor(payDays.length / 2)];
  if (med <= 10) return { label: '월초', cls: 'text-sky-300 border-sky-400/50' };
  if (med <= 20) return { label: '월중', cls: 'text-amber-300 border-amber-400/50' };
  return { label: '월말', cls: 'text-rose-300 border-rose-400/50' };
}

// 한 종목의 배당락 이벤트들을 'CY년 지급월' 슬롯으로 재배치한다(CY = 보고 있는 연도).
// 저장 키는 배당락월(exYm) 그대로 유지하고 표시 위치만 지급월 기준으로 옮긴다.
// 반환: slots[payIdx 0-11] = [{ exYm, exMonthIdx, perShare, exDateRaw, payDateRaw, exPredicted }]
// - 배당락일 미확정 예측월: 직전연도 배당락일 + 2영업일로 추정 배치
// - CY년 12월 배당락 → 이듬해 1월 지급분은 CY년 표에서 제외
// - 직전연도 12월 배당락 → CY년 1월 지급분은 1월 슬롯에 편입
// ⚠️ 주당분배금·예측 배당락일은 **그 배당락 해(exYear) 이하**의 값만 쓴다 — 그 해 값이 있으면 그 값,
//    없으면 그 이전 가장 최근 해. 지난 연도 표에 그 뒤 해의 공시액이 끌려오면 같은 저장 키에 다른 주당액이
//    붙어 수량 역산이 틀어진다(직전연도 12월 → 1월 지급분이 올해 12월 주당액을 쓰던 것도 같은 결함).
function buildPaySlots(codeHistory, codeExHistory, hol, CY) {
  const predByYear = {};
  const predFor = (exYear) => predByYear[exYear] || (predByYear[exYear] = {
    amt: buildMonthPrediction(codeHistory, exYear),
    ex: buildMonthExPrediction(codeExHistory, exYear),
  });
  // 캘린더 응답이 직전연도를 누락하더라도 직전연도 12월 말 배당락의 지급일(T+2)이
  // KRX 연말 휴장(12/31)을 건너뛰어 CY년 1월로 넘어가도록 방어적으로 보강한다.
  const holAug = [...(hol || []), `${CY - 1}-12-31`];
  const slots = Array.from({ length: 12 }, () => []);
  const consider = (exYear, mIdx, prevDecToJan = false) => {
    const m = mIdx + 1;
    const mo = String(m).padStart(2, '0');
    const { amt: monthPred, ex: exPred } = predFor(exYear);
    const perShare = monthPred[m] || 0;
    if (!(perShare > 0)) return;
    const exYm = `${exYear}-${mo}`;
    const actualEx = codeExHistory?.[exYm];
    // 직전연도 12월: 실배당락일이 확정되지 않으면 월배당 관례상 월말 배당락
    // (→ 올해 1월 지급)으로 추정해 1월 슬롯에 편입한다. 확정 배당락일이 있으면
    // 아래 일반 로직이 12월 지급분(연내)을 올해 표에서 정상 제외한다.
    if (prevDecToJan && !actualEx) {
      const exDateRaw = `${exYear}-12-31`;
      slots[0].push({ exYm, exMonthIdx: mIdx, perShare, exDateRaw, payDateRaw: dividendPayDate(exDateRaw, holAug), exPredicted: true });
      return;
    }
    let exDateRaw, exPredicted;
    if (actualEx) { exDateRaw = actualEx; exPredicted = false; }
    else if (exPred[m]) { exDateRaw = `${exYear}-${mo}-${exPred[m].slice(8, 10)}`; exPredicted = true; }
    else return;
    const payDateRaw = dividendPayDate(exDateRaw, holAug);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(payDateRaw))) return;
    if (Number(payDateRaw.slice(0, 4)) !== CY) return;
    slots[Number(payDateRaw.slice(5, 7)) - 1].push({ exYm, exMonthIdx: mIdx, perShare, exDateRaw, payDateRaw, exPredicted });
  };
  for (let i = 0; i < 12; i++) consider(CY, i);
  consider(CY - 1, 11, true); // 직전연도 12월 → 올해 1월 지급 (배당락일 미확정 시 월말 추정)
  // ⚠️ 이중 계상 방지(회귀 주의): 한 지급월 슬롯에 '확정 배당락(exPredicted=false)'
  // 소스가 있으면, 같은 슬롯의 '직전연도 추정(exPredicted=true)' 소스는 제거한다.
  // 배당 일정이 바뀌는 과도기(예: 월중→월초)에 직전연도 기준 예측 배당락이 실제
  // 배당락의 지급월로 잘못 끌려와, 같은 달에 실제 분배금 + 예측 분배금이 합산되어
  // 셀 합계 ≠ (지배 소스 수량 × 주당분배금)으로 보이는 버그를 방지한다.
  // 확정 데이터가 있는 달엔 예측을 노이즈로 보고 버린다(확정 우선).
  // 검증: npm run verify:dividend
  return slots.map(srcs => {
    if (srcs.length <= 1 || !srcs.some(s => !s.exPredicted)) return srcs;
    return srcs.filter(s => !s.exPredicted);
  });
}

// 분배금 입금일(사진) → 그 종목의 저장 키(배당락월) — 표의 지급월 칸과 같은 셈(buildPaySlots·buildFallbackExYms).
// 분배금 현황 머리 카메라와 사진 맞추기 창(src/photoRoute.ts — 휴대폰 카메라)이 이 함수 하나를 쓴다. viewYear = 지급일의 해.
export function divPayExYm(pf, code, date, hol, viewYear) {
  if (!pf) return null;
  const exH = (pf.dividendExDate || {})[code] || {};
  const slots = buildPaySlots(pf.dividendHistory?.[code], exH, hol || [], viewYear);
  const fb = buildFallbackExYms(slots, viewYear);
  const idx = Number(String(date).slice(5, 7)) - 1;
  if (!(idx >= 0 && idx < 12)) return null;
  const day = (d) => Date.parse(`${d}T00:00:00Z`) / 864e5;
  const all = slots.flat().filter(s => /^\d{4}-\d{2}-\d{2}$/.test(String(s.payDateRaw)));
  const exact = all.find(s => s.payDateRaw === date);
  if (exact) return exact.exYm;
  const near = all.map(s => ({ s, d: Math.abs(day(s.payDateRaw) - day(date)) })).filter(x => x.d <= 7).sort((a, b) => a.d - b.d)[0];
  if (near) return near.s.exYm;
  if (slots[idx].length) return slots[idx][0].exYm;
  return fb[idx];
}

// 슬롯 내 지배(금액 큰) 소스 — 표시용 분배락/지급일·주당분배금 기준
const pickDominant = (parts) => parts.reduce((a, b) => (b._w > a._w ? b : a), parts[0]);

// 월 셀 상단: 분배락/지급일 + 수량×주당분배금 (예측월은 ~ 표기)
// 하늘색 수량 = 공시일(배당락 전 영업일) 장 마감 보유 수량. 그날 보유가 0주면 금액이 없어 셀이 '-'가 되므로
// 그 이유를 한 줄 남긴다(안 남기면 공시된 분배금이 사라진 것처럼 보인다).
function DivMeta({ d, isOverseas }) {
  const recordTitle = d.qtyRecord && d.qtyDate
    ? `공시일 ${fmtMD(d.qtyDate)} 장 마감 보유 수량 — 배당락(${d.exMD}) 전날까지 보유한 주식에 분배금이 붙습니다 (자산검증 기록)`
    : undefined;
  if (!(d.amount > 0)) {
    return d.qtyRecord && d.perShare > 0 && d.qtyDate ? (
      <span className="text-gray-600 text-[9px] leading-tight" title={recordTitle}>
        {fmtMD(d.qtyDate)} 보유 0주
      </span>
    ) : null;
  }
  const tilde = d.exPredicted ? '~' : '';
  const per = isOverseas ? formatUsd(d.perShare) : formatCurrency(d.perShare);
  return (
    <>
      {d.exMD && (
        <span className="text-gray-500 text-[9px] leading-tight">
          {tilde}{d.exMD}{d.payMD ? `-${d.payMD}` : ''}
        </span>
      )}
      <span
        className={`text-[9px] leading-tight ${d.qtyBackCalc ? 'text-amber-400/70' : d.qtyRecord ? 'text-sky-300/80' : 'text-gray-500'}`}
        title={recordTitle}
      >
        {d.qty.toLocaleString()}주 × {per}{d.srcCount > 1 ? ` 외 ${d.srcCount - 1}건` : ''}
      </span>
    </>
  );
}

// 분배금 현황 헤더 사이트 링크 바 — 7개 버튼(사용자 정의 이니셜 1자 + URL) + 편집 팝오버.
const DIV_LINK_COUNT = 7;
const normalizeLinkUrl = (u) => {
  const s = String(u || '').trim();
  if (!s) return '';
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
};

function DividendLinkBar({ links, onChange, note }) {
  const [editing, setEditing] = useState(false);
  const [anchor, setAnchor] = useState(null); // {top,right} — 카드 overflow-hidden 탈출용 fixed 좌표
  const wrapRef = useRef(null);
  const gearRef = useRef(null);
  const slots = useMemo(() => Array.from({ length: DIV_LINK_COUNT }, (_, i) => ({
    initial: String(links?.[i]?.initial ?? '').slice(0, 1),
    url: String(links?.[i]?.url ?? ''),
  })), [links]);

  useEffect(() => {
    if (!editing) return;
    const onDown = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setEditing(false); };
    const onDismiss = () => setEditing(false);
    document.addEventListener('mousedown', onDown);
    window.addEventListener('resize', onDismiss);
    window.addEventListener('scroll', onDismiss, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', onDismiss);
      window.removeEventListener('scroll', onDismiss, true);
    };
  }, [editing]);

  const openEditor = () => {
    if (gearRef.current) {
      const r = gearRef.current.getBoundingClientRect();
      setAnchor({ top: r.bottom + 6, right: Math.max(8, window.innerWidth - r.right) });
    }
    setEditing(true);
  };

  const patch = (i, field, value) => {
    if (!onChange) return;
    onChange(slots.map((s, idx) => idx === i
      ? { ...s, [field]: field === 'initial' ? String(value).slice(0, 1) : value }
      : s));
  };

  const openLink = (s) => {
    const url = normalizeLinkUrl(s.url);
    if (url) window.open(url, '_blank', 'noopener');
    else openEditor();
  };

  return (
    <div ref={wrapRef} className="relative flex items-center gap-1">
      {slots.map((s, i) => {
        const hasUrl = !!normalizeLinkUrl(s.url);
        return (
          <button
            key={i}
            onClick={() => openLink(s)}
            title={hasUrl ? normalizeLinkUrl(s.url) : '사이트 링크 미설정 — ⚙️로 편집'}
            className={`w-6 h-6 rounded flex items-center justify-center text-[11px] font-bold transition-all active:scale-95 border ${
              hasUrl
                ? 'border-sky-600/50 bg-sky-900/30 text-sky-300 hover:bg-sky-800/50 hover:border-sky-500'
                : 'border-dashed border-gray-700 text-gray-600 hover:border-gray-500 hover:text-gray-400'
            }`}
          >
            {s.initial || <span className="text-[9px] opacity-50">{i + 1}</span>}
          </button>
        );
      })}
      <button
        ref={gearRef}
        onClick={() => (editing ? setEditing(false) : openEditor())}
        title="사이트 링크 편집"
        className={`w-6 h-6 rounded flex items-center justify-center transition-all active:scale-95 border ${
          editing ? 'border-gray-500 bg-gray-700/50 text-gray-200' : 'border-gray-700 text-gray-500 hover:bg-gray-700/40 hover:text-gray-300'
        }`}
      >
        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3"/>
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
        </svg>
      </button>
      {editing && (
        <div
          style={{ position: 'fixed', top: anchor?.top ?? 0, right: anchor?.right ?? 8, zIndex: 1000 }}
          className="w-[300px] bg-[#0f172a] border border-gray-700 rounded-lg shadow-2xl p-3"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-gray-200 text-xs font-bold">🔗 사이트 링크 설정</span>
            <button onClick={() => setEditing(false)} className="text-gray-500 hover:text-gray-300 text-sm leading-none">✕</button>
          </div>
          <div className="flex flex-col gap-1.5">
            {slots.map((s, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <input
                  value={s.initial}
                  onChange={e => patch(i, 'initial', e.target.value)}
                  maxLength={1}
                  placeholder={String(i + 1)}
                  className="w-7 h-7 shrink-0 bg-[#1e293b] border border-gray-600 rounded text-center text-[11px] text-sky-300 font-bold outline-none focus:border-sky-500"
                />
                <input
                  value={s.url}
                  onChange={e => patch(i, 'url', e.target.value)}
                  placeholder="https://..."
                  className="flex-1 min-w-0 h-7 bg-[#1e293b] border border-gray-600 rounded px-2 text-[11px] text-gray-200 outline-none focus:border-sky-500"
                />
              </div>
            ))}
          </div>
          <div className="mt-2 text-[10px] text-gray-500 leading-relaxed">
            이니셜(영문·한글 1자)과 링크를 입력하세요. 버튼을 누르면 새 탭으로 열립니다.
          </div>
          {note && (
            <div className={`mt-1.5 text-[10px] leading-relaxed ${note.tone === 'error' ? 'text-red-400' : note.tone === 'ok' ? 'text-green-400' : 'text-sky-300/80'}`}>
              {note.text}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// 분배금 현황 계좌 — 금현물 제외 · 삭제 계좌 제외(지난 연도 보기는 그 해 말일 뒤 삭제된 계좌 포함). PC 표·휴대폰 분배금 공용.
export function divPortfolios(portfolios, viewYear, isPastYear) {
  return (portfolios || []).filter(p => p.accountType !== 'gold'
    && (!p.deletedAt || (isPastYear && String(p.deletedAt) > `${viewYear}-12-31`)));
}

// 월 예상 분배금 종목 행 — PC 표와 휴대폰 분배금 「예상」의 단일 소스(⚠️ 휴대폰에서 따로 계산하지 말 것).
export function buildExpectedDivRows(nonGoldPortfolios, { holidays, usdkrw, viewYear, isPastYear, todayKST }) {
  const result = [];
  nonGoldPortfolios.forEach(pf => {
    const divHistory = pf.dividendHistory || {};
    const isOverseas = pf.accountType === 'overseas';
    const fxRate = isOverseas ? usdkrw : 1;
    const exHistoryAll = pf.dividendExDate || {};
    const actualDiv = pf.actualDividend || {};
    const actualDivUsd = pf.actualDividendUsd || {};
    const hol = isOverseas ? (holidays?.us || []) : (holidays?.kr || []);
    holdingsForYear(pf, viewYear, isPastYear).forEach(item => {
      if (!getCodeType(item.code, pf)) return;
      const baseQty = cleanNum(item.quantity);
      if (!baseQty) return;
      const pred = divHistory[item.code] ? buildMonthPrediction(divHistory[item.code]) : {};
      const exHistory = exHistoryAll[item.code] || {};
      const codeActual = isOverseas ? (actualDivUsd[item.code] || {}) : (actualDiv[item.code] || {});
      // 지급월 기준 재배치 (저장 키는 배당락월 유지)
      const slots = buildPaySlots(divHistory[item.code], exHistory, hol, viewYear);
      const monthData = slots.map((srcs) => {
        if (!srcs.length) {
          return {
            amount: 0, amountUsd: 0, isActual: false, qty: baseQty, perShare: 0,
            qtyBackCalc: false, qtyRecord: false, qtyDate: '', exMD: '', payMD: '', exPredicted: false, yearMonth: '', srcCount: 0,
          };
        }
        let amountUsd = 0;
        const parts = srcs.map(s => {
          // 수량: 실지급액이 입력된 달은 (실지급액 ÷ 주당분배금) 역산 → 공시된 분배금은 공시일 보유 수량 → 그 외 지금 수량
          const actualAmt = codeActual[s.exYm];
          const backCalc = actualAmt > 0 && s.perShare > 0;
          const rq = backCalc ? null : srcDividendQty(pf, item.code, s, divHistory[item.code], baseQty, todayKST, hol);
          const q = backCalc ? Math.round(actualAmt / s.perShare) : rq.qty;
          const aUsd = s.perShare * q;
          amountUsd += aUsd;
          return { ...s, q, _w: aUsd, backCalc, recordQty: rq?.source === 'record', qtyDate: rq?.qtyDate || '' };
        });
        const dom = pickDominant(parts);
        const isActual = srcs.some(s => !s.exPredicted && !!divHistory[item.code]?.[s.exYm]);
        return {
          amount: amountUsd * fxRate, amountUsd: isOverseas ? amountUsd : 0, isActual,
          qty: dom.q, perShare: dom.perShare, qtyBackCalc: dom.backCalc, qtyRecord: dom.recordQty, qtyDate: dom.qtyDate,
          exMD: fmtMD(dom.exDateRaw), payMD: fmtMD(dom.payDateRaw), exPredicted: dom.exPredicted,
          yearMonth: dom.exYm, srcCount: parts.length,
        };
      });
      result.push({
        portfolioTitle: pf.title || pf.name || '계좌',
        portfolioId: pf.id,
        code: item.code,
        name: item.name,
        qty: baseQty,
        isOverseas,
        cadence: classifyCadence(divHistory[item.code], exHistory, hol),
        hasDivData: Object.keys(pred).length > 0,
        monthData,
        // 종목별 분배율의 분모(USD). ⚠️ 해외는 `item.investAmount`(원화 잔존값 가능 → ≈1,390배 오염)가
        // 아니라 반드시 `overseasInvestAmount`(investAmountUsd ?? 매입가×수량)를 쓴다.
        investUsd: isOverseas ? overseasInvestAmount(item) : 0,
        // 국내 종목에 넣은 돈(원) — 휴대폰 「예상」 종목 배당률의 분모
        investKrw: isOverseas ? 0 : bookCostOf([item]),
        annual: monthData.reduce((s, d) => s + d.amount, 0),
        annualUsd: isOverseas ? monthData.reduce((s, d) => s + d.amountUsd, 0) : 0,
      });
    });
  });
  return result;
}

// 월 입금 내역 종목 행(예상값 + 사용자 입력) — PC 표와 휴대폰 분배금 「입금」의 단일 소스.
export function buildActualDivRows(nonGoldPortfolios, { holidays, usdkrw, viewYear, isPastYear, todayKST, compact }) {
  const result = [];
  nonGoldPortfolios.forEach(pf => {
    const divHistory = pf.dividendHistory || {};
    const actualDividend = pf.actualDividend || {};
    const actualDividendUsd = pf.actualDividendUsd || {};
    const actualDividendQty = pf.actualDividendQty || {};
    const isOverseas = pf.accountType === 'overseas';
    const taxRate = pf.dividendTaxRate ?? 15.4;
    const exHistoryAll = pf.dividendExDate || {};
    const hol = isOverseas ? (holidays?.us || []) : (holidays?.kr || []);
    const orphanNameMap = buildHeldNameMap(pf);
    const yearItems = holdingsForYear(pf, viewYear, isPastYear);
    const orphanItems = getDividendOrphanCodes(pf, yearItems).map(code => ({ code, name: orphanNameMap[code] || '', quantity: 0, __orphan: true }));
    [...yearItems, ...orphanItems].forEach(item => {
      if (!getCodeType(item.code, pf)) return;
      const qty = cleanNum(item.quantity);
      if (!qty && !item.__orphan) return;
      const pred = divHistory[item.code] ? buildMonthPrediction(divHistory[item.code]) : {};
      const codeQtyOv = actualDividendQty[item.code] || {};
      // 지급월 기준 재배치 (저장 키는 배당락월 유지)
      const slots = buildPaySlots(divHistory[item.code], exHistoryAll[item.code] || {}, hol, viewYear);
      const fbExYms = buildFallbackExYms(slots, viewYear);
      const monthData = slots.map((slotSrcs, payIdx) => {
        // 예상 분배금 슬롯이 없어도 사용자가 실수령액을 직접 기록할 수 있도록
        // 충돌 없는 폴백 배당락 키를 가진 합성 소스를 사용한다. 단 예측 분배금은
        // 표시하지 않으므로(빈 셀) perShare=0 — 사용자가 입력해야만 값이 표시된다.
        const srcs = slotSrcs.length ? slotSrcs : [{
          exYm: fbExYms[payIdx],
          exMonthIdx: Number(fbExYms[payIdx].slice(5, 7)) - 1,
          perShare: 0,
          exDateRaw: '', payDateRaw: '', exPredicted: false,
        }];
        if (isOverseas) {
          const codeActualUsd = actualDividendUsd[item.code] || {};
          const codeAfterTaxUsd = (pf.actualAfterTaxUsd || {})[item.code] || {};
          const codeAfterTaxKrw = (pf.actualAfterTaxKrw || {})[item.code] || {};
          let grossUsd = 0, grossKrw = 0, afterTaxUsd = 0, afterTaxKrw = 0, effectiveTaxKrw = 0, taxKrwManual = 0, calcQty = 0;
          let hasManualGross = false, hasManualAfterTax = false;
          const parts = srcs.map(s => {
            const ek = s.exYm;
            const tkm = (pf.dividendTaxAmounts || {})[item.code]?.[ek] || 0;
            const hmg = ek in codeActualUsd;
            const sAfterUsd = codeAfterTaxUsd[ek];
            const sAfterKrw = codeAfterTaxKrw[ek];
            const hmat = sAfterUsd != null || sAfterKrw != null;
            let gUsd, gKrw, etk;
            if (hmat) {
              const atKrw = sAfterKrw != null ? sAfterKrw : Math.round((sAfterUsd || 0) * usdkrw);
              etk = tkm > 0 ? tkm : (taxRate > 0 && taxRate < 100 ? Math.round(atKrw * taxRate / (100 - taxRate)) : 0);
              gKrw = atKrw + etk;
              gUsd = gKrw / (usdkrw || 1);
            } else if (hmg) {
              gUsd = codeActualUsd[ek];
              gKrw = Math.round(gUsd * usdkrw);
              etk = tkm > 0 ? tkm : (taxRate > 0 ? Math.round(gKrw * taxRate / 100) : 0);
            } else {
              gUsd = s.perShare * qty;
              gKrw = Math.round(gUsd * usdkrw);
              etk = 0;
            }
            const autoAfterUsd = gUsd * (1 - taxRate / 100);
            const atUsd = sAfterUsd != null ? sAfterUsd : autoAfterUsd;
            const atKrw = sAfterKrw != null ? sAfterKrw : Math.round(atUsd * usdkrw);
            const cq = (s.perShare > 0 && gUsd > 0) ? Math.round(gUsd / s.perShare) : 0;
            grossUsd += gUsd; grossKrw += gKrw; afterTaxUsd += atUsd; afterTaxKrw += atKrw;
            effectiveTaxKrw += etk; taxKrwManual += tkm; calcQty += cq;
            if (hmg) hasManualGross = true;
            if (hmat) hasManualAfterTax = true;
            return { ...s, _w: gKrw };
          });
          const dom = pickDominant(parts);
          const overrideQty = codeQtyOv[dom.exYm];
          return { grossUsd, grossKrw, afterTaxUsd, afterTaxKrw, hasManualGross, hasManualAfterTax, hasManual: hasManualGross || hasManualAfterTax, taxKrwManual, effectiveTaxKrw, yearMonth: dom.exYm, perShare: dom.perShare, calcQty, qtyVal: overrideQty > 0 ? overrideQty : calcQty, qtyIsManual: overrideQty > 0 };
        } else {
          const codeActual = actualDividend[item.code] || {};
          let amount = 0, predicted = 0, calcQty = 0, taxSum = 0, hasManual = false, taxAny = false, sure = false;
          const parts = srcs.map(s => {
            const ek = s.exYm;
            const cm = ek in codeActual;
            // 예상값(입력 전 기본값)도 월 예상 분배금과 같은 수량 — 공시된 분배금은 공시일 보유 수량.
            // 유령 행(삭제 종목)은 종전대로 0주(예상값을 새로 만들지 않는다 — 실입력만 보여 준다).
            const pq = item.__orphan ? { qty, source: 'current', qtyDate: '' } : srcDividendQty(pf, item.code, s, divHistory[item.code], qty, todayKST, hol);
            const predS = s.perShare * pq.qty;
            if (predS > 0 && !(pq.source === 'record' && holdingGuessed(pf, pq.qtyDate))) sure = true;
            const amtS = cm ? codeActual[ek] : predS;
            const taxS = (pf.dividendTaxAmounts || {})[item.code]?.[ek];
            const gS = amtS + (taxS || 0);
            const cqS = (s.perShare > 0 && gS > 0) ? Math.round(gS / s.perShare) : 0;
            amount += amtS; predicted += predS; calcQty += cqS;
            if (cm) hasManual = true;
            if (taxS != null) { taxSum += taxS; taxAny = true; }
            return { ...s, _w: amtS };
          });
          const dom = pickDominant(parts);
          const overrideQty = codeQtyOv[dom.exYm];
          // 평균 과표 조정 상태 — 사용자가 입력한 실제 과세금과 과표 계산 탭의 평균 과표가
          // 어긋나면 역산값을 여기서 보여 준다(적용은 과표 계산 탭에서).
          // ⚠️ 판정·역산은 resolveAvgAdjState(=avgTaxBaseAdjNeeded) 공유 함수가 한다 — 여기서
          //    산식을 손복제하면 같은 달에 두 화면이 다른 값을 제시한다.
          // ⚠️ 키는 지배 소스의 배당락월(dom.exYm)이다. 한 지급월에 2건이 합산된 셀이어도
          //    조정은 그 exYm 하나의 저장값(배당과표·과세금)만 보므로 합산과 무관하게 정확하다.
          // ⚠️ 과표 계산 탭 그리드는 **올해 12개월만** 그리므로, 전년 배당락월(직전연도 12월
          //    배당락 → 올해 1월 지급분)은 적용 버튼이 화면에 존재하지 않는다. 그런데도 제안을
          //    띄우면 "적용은 과표 계산 탭에서" 안내가 갈 곳 없는 거짓말이 된다 → 제안은 끄고,
          //    이미 적용된 조정의 배지만 남긴다(해제는 계산기 확장 행의 조정 목록에서).
          // ⚠️ 통합(compact) 뷰는 조정 UI를 렌더하지 않는데도 이 memo는 계좌×종목×12개월 전부
          //    돌아간다 — resolveAvgAdjState는 과세금이 입력된 달에서 전체 이벤트 스냅샷을
          //    만들므로, 안 쓸 결과를 위해 그 비용을 치를 이유가 없다.
          const avgAdjRaw = compact ? null : resolveAvgAdjState(pf, item.code, dom.exYm);
          const avgAdj = (avgAdjRaw && !String(dom.exYm).startsWith(String(viewYear)))
            ? { ...avgAdjRaw, showSuggest: false }
            : avgAdjRaw;
          // predGuess = 예상 수량이 모두 추정(첫 기록 전) — 휴대폰 「입금」이 빠진 입력으로 세지 않는다(사용자 신고 2026-12-25: 받지 않은 달에 「예상 398,000원 · 입력」)
          return { amount, amountUsd: 0, predicted, predGuess: !hasManual && predicted > 0 && !sure, hasManual, yearMonth: dom.exYm, taxAmount: taxAny ? taxSum : null, perShare: dom.perShare, calcQty, qtyVal: overrideQty > 0 ? overrideQty : calcQty, qtyIsManual: overrideQty > 0, avgAdj, srcCount: parts.length };
        }
      });
      result.push({
        portfolioTitle: pf.title || pf.name || '계좌',
        portfolioId: pf.id,
        code: item.code,
        name: item.name,
        qty,
        isOverseas,
        isOrphan: !!item.__orphan,
        cadence: classifyCadence(divHistory[item.code], exHistoryAll[item.code] || {}, hol),
        hasDivData: Object.keys(pred).length > 0,
        monthData,
        // 종목별 분배율의 분모(USD). ⚠️ 해외는 `item.investAmount`(원화 잔존값 가능 → ≈1,390배 오염)가
        // 아니라 반드시 `overseasInvestAmount`를 쓴다. 유령 행(__orphan)은 필드가 없어 0 → '-'로 표시.
        investUsd: isOverseas ? overseasInvestAmount(item) : 0,
        annual: isOverseas
          ? monthData.reduce((s, d) => s + (d.hasManual ? d.grossKrw : 0), 0)
          : monthData.reduce((s, d) => s + (d.hasManual ? d.amount : 0), 0),
        annualUsd: isOverseas ? monthData.reduce((s, d) => s + (d.hasManual ? d.grossUsd : 0), 0) : 0,
        annualAfterKrw: isOverseas ? monthData.reduce((s, d) => s + (d.hasManual ? d.afterTaxKrw : 0), 0) : 0,
        annualAfterUsd: isOverseas ? monthData.reduce((s, d) => s + (d.hasManual ? d.afterTaxUsd : 0), 0) : 0,
      });
    });
  });
  return result;
}

// 수동 추가 행(포트폴리오에서 제거된 종목의 과거 배당금 기록) — PC 표·휴대폰 공용.
export function buildExtraActualDivRows(nonGoldPortfolios, { viewYear }) {
  const result = [];
  nonGoldPortfolios.forEach(pf => {
    const isOverseas = pf.accountType === 'overseas';
    (pf.extraDividendRows || []).forEach(row => {
      const monthData = Array.from({ length: 12 }, (_, i) => {
        const mo = String(i + 1).padStart(2, '0');
        const yearMonth = `${viewYear}-${mo}`;
        const entry = row.monthData?.[yearMonth] || {};
        return { yearMonth, afterTaxUsd: entry.afterTaxUsd || 0, afterTaxKrw: entry.afterTaxKrw || 0, taxKrw: entry.taxKrw || 0 };
      });
      result.push({
        portfolioId: pf.id,
        rowId: row.id,
        code: row.code || '',
        name: row.name || '',
        isOverseas,
        isExtra: true,
        monthData,
        annualAfterKrw: monthData.reduce((s, d) => s + d.afterTaxKrw, 0),
        annualTaxKrw: monthData.reduce((s, d) => s + d.taxKrw, 0),
        annualAfterUsd: isOverseas ? monthData.reduce((s, d) => s + d.afterTaxUsd, 0) : 0,
      });
    });
  });
  return result;
}

// 통합(compact) 계좌별 월 예상 합계 — PC 통합 대시보드 분배금과 휴대폰 분배금 「전체」 공용.
export function buildCompactExpectedDivRows(nonGoldPortfolios, { dividendTaxHistory, holidays, usdkrw, viewYear, isPastYear, todayKST }) {
  return nonGoldPortfolios.map(pf => {
    const divHistory = pf.dividendHistory || {};
    const isOverseas = pf.accountType === 'overseas';
    const fxRate = isOverseas ? usdkrw : 1;
    const taxRate = pf.dividendTaxRate ?? 15.4;
    const hol = isOverseas ? (holidays?.us || []) : (holidays?.kr || []);
    const monthData = Array.from({ length: 12 }, () => ({ amount: 0, amountUsd: 0, taxKrw: 0, hasActual: false }));
    holdingsForYear(pf, viewYear, isPastYear).forEach(item => {
      if (!getCodeType(item.code, pf)) return;
      const qty = cleanNum(item.quantity);
      if (!qty) return;
      const exH = (pf.dividendExDate || {})[item.code] || {};
      const slots = buildPaySlots(divHistory[item.code], exH, hol, viewYear);
      slots.forEach((srcs, pi) => {
        srcs.forEach(s => {
          const perShareUsd = s.perShare || 0;
          // 계좌 합계도 종목 표와 같은 수량 — 공시된 분배금은 공시일 보유 수량
          const q = srcDividendQty(pf, item.code, s, divHistory[item.code], qty, todayKST, hol).qty;
          if (isOverseas) monthData[pi].amountUsd += perShareUsd * q;
          const grossKrw = perShareUsd * q * fxRate;
          monthData[pi].amount += grossKrw;
          const taxRec = !isOverseas && dividendTaxHistory?.[item.code]?.records?.[s.exYm];
          monthData[pi].taxKrw += taxRec && q > 0
            ? Math.round(taxRec.perShareTaxableBase * q * taxRate / 100)
            : Math.round(grossKrw * taxRate / 100);
          if (!s.exPredicted && !!divHistory[item.code]?.[s.exYm]) monthData[pi].hasActual = true;
        });
      });
    });
    monthData.forEach(d => { if (!isOverseas) d.amountUsd = 0; });
    const annual = monthData.reduce((s, d) => s + d.amount, 0);
    const annualUsd = isOverseas ? monthData.reduce((s, d) => s + d.amountUsd, 0) : 0;
    const annualTax = monthData.reduce((s, d) => s + d.taxKrw, 0);
    return { portfolioId: pf.id, portfolioTitle: pf.title || pf.name || '계좌', rowColor: pf.rowColor || '', isOverseas, monthData, annual, annualUsd, annualTax };
  }).filter(row => row.annual > 0);
}

// 통합(compact) 계좌별 월 입금 합계 — PC 통합 대시보드 분배금과 휴대폰 분배금 「전체」 공용.
export function buildCompactActualDivRows(nonGoldPortfolios, { holidays, usdkrw, viewYear, isPastYear }) {
  return nonGoldPortfolios.map(pf => {
    const divHistory = pf.dividendHistory || {};
    const actualDividend = pf.actualDividend || {};
    const actualDividendUsd = pf.actualDividendUsd || {};
    const isOverseas = pf.accountType === 'overseas';
    const taxRate = pf.dividendTaxRate ?? 15.4;
    const hol = isOverseas ? (holidays?.us || []) : (holidays?.kr || []);
    // 종목별 지급월 슬롯 1회 산출 (저장 키는 배당락월 유지). 삭제된 종목의 유령 코드도 포함 —
    // 그 계좌 월별/연간 합계에 과거 실입금이 계속 반영되도록(수량 없이 절대 입력값 사용).
    const yearItems = holdingsForYear(pf, viewYear, isPastYear);
    const orphanItems = getDividendOrphanCodes(pf, yearItems).map(code => ({ code, quantity: 0, __orphan: true }));
    const stockSlots = [...yearItems, ...orphanItems].map(item => {
      if (!getCodeType(item.code, pf)) return null;
      const qty = cleanNum(item.quantity);
      if (!qty && !item.__orphan) return null;
      const exH = (pf.dividendExDate || {})[item.code] || {};
      const slots = buildPaySlots(divHistory[item.code], exH, hol, viewYear);
      return { code: item.code, slots, fbExYms: buildFallbackExYms(slots, viewYear) };
    }).filter(Boolean);
    const monthData = Array.from({ length: 12 }, (_, i) => {
      const mo = String(i + 1).padStart(2, '0');
      const yearMonth = `${viewYear}-${mo}`;
      if (isOverseas) {
        let pfAfterUsd = 0, pfAfterKrw = 0, pfHasActual = false;
        stockSlots.forEach(({ code, slots, fbExYms }) => {
          const codeActualUsd = actualDividendUsd[code] || {};
          const codeAfterTaxUsd = (pf.actualAfterTaxUsd || {})[code] || {};
          const codeAfterTaxKrw = (pf.actualAfterTaxKrw || {})[code] || {};
          (slots[i].length ? slots[i] : [{ exYm: fbExYms[i] }]).forEach(s => {
            const ek = s.exYm;
            const hasManualGross = ek in codeActualUsd;
            const storedAfterUsd = codeAfterTaxUsd[ek];
            const storedAfterKrw = codeAfterTaxKrw[ek];
            const hasManualAfterTax = storedAfterUsd != null || storedAfterKrw != null;
            if (!hasManualGross && !hasManualAfterTax) return;
            pfHasActual = true;
            let afterUsd, afterKrw;
            if (hasManualAfterTax) {
              afterUsd = storedAfterUsd != null ? storedAfterUsd : (storedAfterKrw != null && usdkrw > 0 ? storedAfterKrw / usdkrw : 0);
              afterKrw = storedAfterKrw != null ? storedAfterKrw : Math.round(afterUsd * usdkrw);
            } else {
              const grossUsd = codeActualUsd[ek];
              afterUsd = grossUsd * (1 - taxRate / 100);
              afterKrw = Math.round(afterUsd * usdkrw);
            }
            pfAfterUsd += afterUsd;
            pfAfterKrw += afterKrw;
          });
        });
        let extraAfterUsd = 0, extraAfterKrw = 0, extraHasActual = false;
        (pf.extraDividendRows || []).forEach(row => {
          const entry = row.monthData?.[yearMonth] || {};
          const atKrw = entry.afterTaxKrw || 0;
          extraAfterUsd += entry.afterTaxUsd || 0;
          extraAfterKrw += atKrw;
          if ((entry.afterTaxUsd || 0) > 0 || atKrw > 0) extraHasActual = true;
        });
        const totalAfterKrw = pfAfterKrw + extraAfterKrw;
        const hasActual = pfHasActual || extraHasActual;
        const taxKrw = (hasActual && taxRate > 0 && taxRate < 100)
          ? Math.round(totalAfterKrw * taxRate / (100 - taxRate))
          : 0;
        return { amount: totalAfterKrw, amountUsd: pfAfterUsd + extraAfterUsd, taxKrw, yearMonth, hasActual };
      } else {
        let amount = 0, taxKrw = 0, hasManual = false;
        stockSlots.forEach(({ code, slots, fbExYms }) => {
          const codeActual = actualDividend[code] || {};
          (slots[i].length ? slots[i] : [{ exYm: fbExYms[i] }]).forEach(s => {
            const ek = s.exYm;
            if (!(ek in codeActual)) return;
            amount += codeActual[ek];
            taxKrw += (pf.dividendTaxAmounts || {})[code]?.[ek] || 0;
            hasManual = true;
          });
        });
        amount += (pf.extraDividendRows || []).reduce((s, row) => {
          const entry = row.monthData?.[yearMonth] || {};
          return s + (entry.afterTaxKrw || 0);
        }, 0);
        if ((pf.extraDividendRows || []).some(row => ((row.monthData?.[yearMonth] || {}).afterTaxKrw || 0) > 0)) hasManual = true;
        taxKrw += (pf.extraDividendRows || []).reduce((s, row) => {
          const entry = row.monthData?.[yearMonth] || {};
          return s + (entry.taxKrw || 0);
        }, 0);
        return { amount, amountUsd: 0, taxKrw, yearMonth, hasManual };
      }
    });
    const annual = isOverseas
      ? monthData.reduce((s, d) => s + (d.hasActual ? d.amount : 0), 0)
      : monthData.reduce((s, d) => s + (d.hasManual ? d.amount : 0), 0);
    const annualUsd = isOverseas ? monthData.reduce((s, d) => s + (d.hasActual ? d.amountUsd : 0), 0) : 0;
    const annualTax = isOverseas
      ? monthData.reduce((s, d) => s + (d.hasActual ? (d.taxKrw || 0) : 0), 0)
      : monthData.reduce((s, d) => s + (d.hasManual ? (d.taxKrw || 0) : 0), 0);
    return { portfolioId: pf.id, portfolioTitle: pf.title || pf.name || '계좌', rowColor: pf.rowColor || '', isOverseas, monthData, annual, annualUsd, annualTax };
  }).filter(row => row.annual > 0);
}

// 계좌 보기 월·연간 합계(월 예상 세전·과세 · 월 입금 세전·세후·과세) — PC 표 머리·합계 줄과 휴대폰 분배금이 같은 값을 쓴다.
export function divTabTotals({ expectedRows, actualRows, extraActualRows, getTaxRate, dividendTaxHistory }) {
  // ── 월 예상 분배금 탭 totals ──
  const monthlyTotals = Array.from({ length: 12 }, (_, i) =>
    expectedRows.reduce((sum, row) => sum + row.monthData[i].amount, 0)
  );
  const annualTotal = monthlyTotals.reduce((s, v) => s + v, 0);
  const monthlyTaxTotals = Array.from({ length: 12 }, (_, i) => {
    return expectedRows.reduce((sum, row) => {
      const rate = getTaxRate(row.portfolioId);
      const taxRec = dividendTaxHistory?.[row.code]?.records?.[row.monthData[i].yearMonth];
      const mQty = row.monthData[i].qty;
      if (taxRec && mQty > 0) {
        return sum + Math.round(taxRec.perShareTaxableBase * mQty * rate / 100);
      }
      return sum + Math.round(row.monthData[i].amount * rate / 100);
    }, 0);
  });
  const annualTaxTotal = monthlyTaxTotals.reduce((s, v) => s + v, 0);
  const monthlyUsdTotals = Array.from({ length: 12 }, (_, i) =>
    expectedRows.filter(r => r.isOverseas).reduce((sum, row) => sum + row.monthData[i].amountUsd, 0)
  );
  const annualUsdTotal = monthlyUsdTotals.reduce((s, v) => s + v, 0);
  const monthlyUsdTaxTotals = Array.from({ length: 12 }, (_, i) =>
    expectedRows.filter(r => r.isOverseas).reduce((sum, row) => {
      const rate = getTaxRate(row.portfolioId);
      return sum + row.monthData[i].amountUsd * rate / 100;
    }, 0)
  );
  const annualUsdTaxTotal = monthlyUsdTaxTotals.reduce((s, v) => s + v, 0);

  // ── 월 입금 내역 탭 totals (수동 추가 행 포함) ──
  const actualHasOverseas = actualRows.some(r => r.isOverseas) || extraActualRows.some(r => r.isOverseas);

  const actualMonthlyGrossKrw = Array.from({ length: 12 }, (_, i) =>
    actualRows.reduce((s, r) => {
      if (r.isOverseas) return s + (r.monthData[i].hasManual ? r.monthData[i].grossKrw : 0);
      const d = r.monthData[i];
      return s + (d.hasManual ? d.amount + (d.taxAmount || 0) : 0);
    }, 0) +
    extraActualRows.reduce((s, r) => s + r.monthData[i].afterTaxKrw + (r.monthData[i].taxKrw || 0), 0)
  );
  const actualMonthlyGrossUsd = Array.from({ length: 12 }, (_, i) =>
    actualRows.filter(r => r.isOverseas).reduce((s, r) => s + (r.monthData[i].hasManual ? r.monthData[i].grossUsd : 0), 0) +
    extraActualRows.filter(r => r.isOverseas).reduce((s, r) => s + r.monthData[i].afterTaxUsd, 0)
  );
  const actualMonthlyAfterKrw = Array.from({ length: 12 }, (_, i) =>
    actualRows.reduce((s, r) => {
      if (r.isOverseas) return s + (r.monthData[i].hasManual ? r.monthData[i].afterTaxKrw : 0);
      const d = r.monthData[i];
      return s + (d.hasManual ? d.amount : 0);
    }, 0) +
    extraActualRows.reduce((s, r) => s + r.monthData[i].afterTaxKrw, 0)
  );
  const actualMonthlyAfterUsd = Array.from({ length: 12 }, (_, i) =>
    actualRows.filter(r => r.isOverseas).reduce((s, r) => s + (r.monthData[i].hasManual ? r.monthData[i].afterTaxUsd : 0), 0) +
    extraActualRows.filter(r => r.isOverseas).reduce((s, r) => s + r.monthData[i].afterTaxUsd, 0)
  );
  const actualAnnualGrossKrw = actualMonthlyGrossKrw.reduce((s, v) => s + v, 0);
  const actualAnnualGrossUsd = actualMonthlyGrossUsd.reduce((s, v) => s + v, 0);
  const actualAnnualAfterKrw = actualMonthlyAfterKrw.reduce((s, v) => s + v, 0);
  const actualAnnualAfterUsd = actualMonthlyAfterUsd.reduce((s, v) => s + v, 0);
  const actualMonthlyTaxTotals = Array.from({ length: 12 }, (_, i) =>
    actualRows.filter(r => !r.isOverseas).reduce((s, r) => {
      const d = r.monthData[i];
      if (!d.hasManual) return s;
      return s + (d.taxAmount || 0);
    }, 0) +
    extraActualRows.filter(r => !r.isOverseas).reduce((s, r) => s + (r.monthData[i].taxKrw || 0), 0)
  );
  const actualAnnualTaxTotal = actualMonthlyTaxTotals.reduce((s, v) => s + v, 0);

  const actualMonthlyOverseasTaxKrw = Array.from({ length: 12 }, (_, i) =>
    actualRows.filter(r => r.isOverseas).reduce((s, r) => {
      const d = r.monthData[i];
      return s + (d.hasManual ? (d.effectiveTaxKrw || 0) : 0);
    }, 0)
  );
  const actualAnnualOverseasTaxKrw = actualMonthlyOverseasTaxKrw.reduce((s, v) => s + v, 0);
  return { monthlyTotals, annualTotal, monthlyTaxTotals, annualTaxTotal, monthlyUsdTotals, annualUsdTotal, monthlyUsdTaxTotals, annualUsdTaxTotal, actualHasOverseas, actualMonthlyGrossKrw, actualMonthlyGrossUsd, actualMonthlyAfterKrw, actualMonthlyAfterUsd, actualAnnualGrossKrw, actualAnnualGrossUsd, actualAnnualAfterKrw, actualAnnualAfterUsd, actualMonthlyTaxTotals, actualAnnualTaxTotal, actualMonthlyOverseasTaxKrw, actualAnnualOverseasTaxKrw };
}

// 통합(compact) 행 합계 — 분리과세 계좌(dividendSeparateTax)는 뺀다. monthly = 월 금액 · monthlyTax = 월 과세(taxKrw) · annualTax = 행의 연간 과세 합.
// PC 통합 분배금 머리·합계 줄과 휴대폰 분배금 「전체」가 같은 값을 쓴다.
export function compactDivSums(rows, isSeparate) {
  const live = (rows || []).filter(r => !isSeparate(r.portfolioId));
  return {
    monthly: Array.from({ length: 12 }, (_, i) => live.reduce((sum, row) => sum + row.monthData[i].amount, 0)),
    monthlyTax: Array.from({ length: 12 }, (_, i) => live.reduce((s, r) => s + (r.monthData[i].taxKrw || 0), 0)),
    annual: live.reduce((s, r) => s + r.annual, 0),
    annualTax: live.reduce((sum, row) => sum + (row.annualTax || 0), 0),
  };
}

// 월 예상 분배금 칸 하나의 과세·세후 — PC 표 칸·연간 칸과 휴대폰 「예상」 종목 줄이 같은 값(⚠️ 휴대폰에서 따로 계산하지 말 것 — 사용자 신고 2026-12-15:
// 휴대폰은 입금한 실제 세후 60,060, PC 칸은 예상 세후 50,191이라 같은 달 「세후」가 갈려 보였다).
// 국내 = 주당 과세표준이 있으면 과표 × 그 칸 수량 × 세율, 없으면 세전 × 세율(세율 0·금액 0이면 과세 없음 — PC 칸에 과세 줄이 없다).
// 해외 = 세후 $ = 세전 $ × (1 − 세율) · 세후 원 = 세후 $ × 환율(PC 칸은 과세 원을 보이지 않는다 → tax null).
export function divExpectedCellTax(row, d, taxRate, dividendTaxHistory, usdkrw) {
  if (row?.isOverseas) {
    const afterUsd = (d?.amountUsd || 0) * (1 - taxRate / 100);
    return { tax: null, after: Math.round(afterUsd * usdkrw), afterUsd };
  }
  const amount = d?.amount || 0;
  if (!(taxRate > 0) || !(amount > 0)) return { tax: null, after: amount, afterUsd: 0 };
  const taxRec = dividendTaxHistory?.[row.code]?.records?.[d.yearMonth];
  const tax = taxRec && d.qty > 0
    ? Math.round(taxRec.perShareTaxableBase * d.qty * taxRate / 100)
    : Math.round(amount * taxRate / 100);
  return { tax, after: amount - tax, afterUsd: 0 };
}

// 분배율의 분모(투자원금) — PC 분배율 줄과 휴대폰 「예상」 계좌 배당률이 같은 값. 해외계좌 원금은 USD라 환율로 원화 환산해 더한다.
// 환율 미확보 시 해외 원금을 원화로 환산할 수 없다 → 분모 0으로 두어 '-'로 표시(부풀린 값을 단언하지 않는다).
export function divPrincipalOf(pfs, usdkrw) {
  const principalUsd = (pfs || []).reduce((s, p) => s + (p.accountType === 'overseas' ? (cleanNum(p.principal) || 0) : 0), 0);
  const domesticKrw = (pfs || []).reduce((s, p) => s + (p.accountType === 'overseas' ? 0 : (cleanNum(p.principal) || 0)), 0);
  return { principalUsd, totalPrincipal: (principalUsd > 0 && !(usdkrw > 0)) ? 0 : domesticKrw + principalUsd * usdkrw };
}

// 분배율 글 — PC 분배율 칸과 휴대폰 배당률이 같은 모양(소수 둘째 자리 · 분모가 없으면 '-')
export function divRateText(amt, base) {
  return base > 0 ? `${(amt / base * 100).toFixed(2)}%` : '-';
}

// 분배금 공시 새로고침 — PC 분배금 현황 ↻ 와 휴대폰 분배금 ↻·처음 열 때가 같은 함수.
// 공시된 주당 분배금·배당락일을 받아 계좌마다 update(계좌 id, 분배금, 배당락일)로 넣는다(저장은 그 핸들러가 — App updatePortfolioDividendHistory).
// ⚠️ 새 공시(예: 월중 ETF 12/11 공시 12/14 배당락분)는 이 함수로만 들어온다 — 휴대폰에서 부르지 못하면 휴대폰은 그 달이 통째로 빠져
//    PC와 갈린다(사용자 신고 2026-12-15 · TIGER 반도체TOP10커버드콜액티브 12월). 올해 상장한 종목은 작년 같은 달 기록이 없어 예측으로도 채워지지 않는다.
// 같은 종목은 계좌가 여럿이어도 한 번만 받는다(받은 값은 같다). 이미 같은 공시인 종목은 넣지 않는다(휴대폰이 열 때마다 Drive 저장을 일으키지 않게).
export async function refreshDivHistory(nonGoldPortfolios, update) {
  if (typeof update !== 'function') return;
  const sameAs = (cur, inc) => Object.entries(inc || {}).every(([k, v]) => (cur || {})[k] === v);
  const once = new Map();
  const fetchOnce = (codeType, code) => {
    const key = `${codeType}|${code}`;
    if (!once.has(key)) {
      once.set(key, (async () => {
        if (codeType === 'us') return await fetchYahooDividendHistory(code);
        const data = await fetchDividendHistory(code);
        return data?.result?.length ? parseDividendApiResult(data.result) : null;
      })().catch(() => null));
    }
    return once.get(key);
  };
  await Promise.all((nonGoldPortfolios || []).filter(pf => !pf.deletedAt).map(async pf => {
    const stocks = (pf.portfolio || []).filter(item => getCodeType(item.code, pf) !== null);
    if (!stocks.length) return;
    const mergeMap = {};
    const exDateMap = {};
    await Promise.all(stocks.map(async item => {
      const parsed = await fetchOnce(getCodeType(item.code, pf), String(item.code));
      if (parsed?.amounts && Object.keys(parsed.amounts).length) {
        if (sameAs(pf.dividendHistory?.[item.code], parsed.amounts) && sameAs(pf.dividendExDate?.[item.code], parsed.exDates)) return;
        mergeMap[item.code] = parsed.amounts;
        if (parsed.exDates && Object.keys(parsed.exDates).length) exDateMap[item.code] = parsed.exDates;
      }
    }));
    if (Object.keys(mergeMap).length) update(pf.id, mergeMap, exDateMap);
  }));
}

export default function DividendSummaryTable({ portfolios, updatePortfolioDividendHistory, updatePortfolioActualDividend, updatePortfolioActualDividendUsd, updatePortfolioActualDividendQty, updatePortfolioDividendTaxRate, updatePortfolioDividendSeparateTax, updatePortfolioDividendTaxAmount, updatePortfolioActualAfterTaxUsd, updatePortfolioActualAfterTaxKrw, addPortfolioExtraRow, updatePortfolioExtraRowCode, deletePortfolioExtraRow, updatePortfolioExtraRowMonth, updateTaxBaseEvents, updateTaxBasePurchases, updateTaxBaseSales, updateTaxBaseExPrice, updateTaxBaseAvgPrice, updateTaxBaseAvgAdj, onToggleTaxMonth, hiddenMonths = { expected: [], actual: [] }, onToggleHiddenMonth, deletePortfolioDividendData, deletePortfolioTaxData, confirmDialog, notify, compact = false, usdkrw = 1300, dividendTaxHistory = {}, onDividendTaxHistoryUpdate, holidays = { kr: [], us: [] }, dividendLinks = [], setDividendLinks, dividendLinksNote = null, onExpand, cardWindowOpen, aiPhoto = false }) {
  const [activeTab, setActiveTab] = useState('expected');
  const [loading, setLoading] = useState(false);
  const [editingCell, setEditingCell] = useState(null);
  const inputRef = useRef(null);
  const krwInputRef = useRef(null);
  const afterTaxBlurTimer = useRef(null);

  // ── 연도 보기(dividendYear.ts) — 제목 위 '올해', 제목 아래 지난 연도 버튼. 세션 로컬(저장 지점 0곳) ──
  // ⚠️ 지난 연도는 기본 **읽기 전용**이다. 모든 쓰기는 whenEditable을 지나고, 잠긴 동안엔 확인 창
  //    (열쇠 버튼과 같은 창)을 먼저 띄운다 — 승인하면 그 해만 열리고, 다른 해로 옮기면 다시 잠긴다.
  const currentYear = new Date().getFullYear();
  // 공시일 보유 수량 판정의 '오늘'(KST) — 날짜가 바뀌면 그 전날이 공시일인 분배금이 지금 수량 → 공시일 수량으로 넘어간다.
  const todayKST = getTodayKST();
  const [selectedYear, setSelectedYear] = useState(null);
  const viewYear = resolveDividendViewYear(selectedYear, currentYear);
  const isPastYear = viewYear < currentYear;
  const yearChoices = dividendYearChoices(currentYear);
  const [unlockedYear, setUnlockedYear] = useState(null);
  const pastLocked = isPastYear && unlockedYear !== viewYear;
  const pastLockedRef = useRef(pastLocked);
  pastLockedRef.current = pastLocked;
  const unlockPendingRef = useRef(null);
  const requestPastUnlock = () => {
    if (!pastLockedRef.current) return Promise.resolve(true);
    if (unlockPendingRef.current) return unlockPendingRef.current;
    if (!confirmDialog) return Promise.resolve(false);
    const y = viewYear;
    const p = Promise.resolve(confirmDialog(`${y}년 과거 기록을 수정할까요?\n\n수정하면 저장된 ${y}년 분배금 기록이 그대로 바뀝니다.\n다른 연도로 옮기면 다시 잠깁니다.`, '수정하기'))
      .then(ok => {
        unlockPendingRef.current = null;
        if (ok) { pastLockedRef.current = false; setUnlockedYear(y); }
        return !!ok;
      });
    unlockPendingRef.current = p;
    return p;
  };
  const whenEditable = (fn) => (fn ? (...args) => {
    if (!pastLockedRef.current) return fn(...args);
    requestPastUnlock().then(ok => { if (ok) fn(...args); });
  } : fn);

  // 삭제 계좌는 분배금 현황(통합 compact)에서 제외 — 데이터는 계좌에 보존(복원 시 재노출).
  // 단 지난 연도 보기에서는 그 해 말일 뒤에 삭제된 계좌가 그 해엔 있었으므로 포함한다.
  const nonGoldPortfolios = useMemo(() => divPortfolios(portfolios, viewYear, isPastYear), [portfolios, viewYear, isPastYear]);
  // 해외 계좌 한 곳(개별 보기) = 「매매 계산」 탭 — 과표 계산기가 없는 해외 종목의 날짜별 평균단가·매도 실현손익(사용자 요청 2026-12-15 · OverseasTradeLedger)
  const tradeTabOn = !compact && nonGoldPortfolios.length === 1 && nonGoldPortfolios[0]?.accountType === 'overseas';
  useEffect(() => { if (activeTab === 'trade' && !tradeTabOn) setActiveTab('expected'); }, [activeTab, tradeTabOn]);

  // Fix: 셀 identity(code+monthIdx+field)가 바뀔 때만 focus/select 실행
  const editingCellKey = editingCell
    ? `${editingCell.portfolioId}-${editingCell.code ?? editingCell.rowId}-${editingCell.monthIdx}-${editingCell.field}`
    : null;

  useEffect(() => {
    if (editingCell && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingCellKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ↻ 분배금 공시 새로고침 — 휴대폰 분배금과 같은 함수(refreshDivHistory)
  const handleRefreshAll = useCallback(async () => {
    setLoading(true);
    try { await refreshDivHistory(nonGoldPortfolios, updatePortfolioDividendHistory); } finally { setLoading(false); }
  }, [nonGoldPortfolios, updatePortfolioDividendHistory]);

  // 월 예상 분배금 rows
  const expectedRows = useMemo(() => buildExpectedDivRows(nonGoldPortfolios, { holidays, usdkrw, viewYear, isPastYear, todayKST }), [nonGoldPortfolios, holidays, usdkrw, viewYear, isPastYear, todayKST]);

  // 월 입금 내역 rows — 예상값 기반 + 사용자 직접 입력 override
  const actualRows = useMemo(() => buildActualDivRows(nonGoldPortfolios, { holidays, usdkrw, viewYear, isPastYear, todayKST, compact }), [nonGoldPortfolios, holidays, usdkrw, viewYear, isPastYear, todayKST]);

  // ── 거래내역 「분배금 입금」 사진(사용자 요청 2026-12-02 — 입금 날짜에 그 종목의 분배금·세금·세후 금액) ──
  // 프로그램 읽기(PP-OCRv5 · 사진은 기기 밖으로 나가지 않음) → parseOcrDividends → planDivPhoto → 바로 넣기 + 「되돌리기」.
  // 저장 = 월 입금 내역의 세후(actualDividend)·과세(dividendTaxAmounts — 세금 빈칸이면 0원 = 비과세) · 과표 계산 탭의 실제 과세도 이 값을 읽는다.
  // ⚠️ 저장 키는 그 지급일의 **배당락월**이다(표의 지급월 칸과 같은 셈 — buildPaySlots·buildFallbackExYms). 지급월로 쓰면 옆 달 칸에 들어간다.
  // ⚠️ 국내 계좌만 · 보는 해의 지급분만(지난 해는 whenEditable 잠금) · 넣기 전 값을 쥐고 있다가 되돌린다.
  const [divPhoto, setDivPhoto] = useState(null);
  const divPhotoRun = useRef(0);
  const divPhotoKr = nonGoldPortfolios.some(p => p.accountType !== 'overseas');
  const divExYmOf = (pid, code, date) => divPayExYm(nonGoldPortfolios.find(p => p.id === pid), code, date, holidays?.kr || [], viewYear);
  // 지금 저장값(세후 · 세금) · 그 지급월 예상 세전 분배금(표의 월 예상과 같은 값 — 사진 금액이 맞는 종목을 고를 때)
  const divCurOf = (pid, code, exYm) => {
    const pf = nonGoldPortfolios.find(p => p.id === pid) || {};
    const a = (pf.actualDividend || {})[code] || {}, t = (pf.dividendTaxAmounts || {})[code] || {};
    return { amt: exYm in a ? a[exYm] : null, tax: exYm in t ? t[exYm] : null };
  };
  const divExpectOf = (pid, code, date) => {
    const row = actualRows.find(x => x.portfolioId === pid && x.code === code && !x.isOverseas);
    const v = row?.monthData?.[Number(String(date).slice(5, 7)) - 1]?.predicted;
    return v > 0 ? v : null;
  };
  const divOpts = (year) => ({ year, exYmOf: divExYmOf, cur: divCurOf, expect: divExpectOf });
  const readDivPhotos = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    const run = ++divPhotoRun.current;
    const live = () => divPhotoRun.current === run;
    setDivPhoto({ phase: 'read', n: files.length, i: 0 });
    try { await loadOcrEngine(); } catch { if (live()) setDivPhoto({ phase: 'err', msg: '글자 읽기 도구를 불러오지 못했습니다' }); return; }
    const rows = [];
    let noName = 0, none = 0;
    for (let i = 0; i < files.length; i++) {
      if (!live()) return;
      setDivPhoto({ phase: 'read', n: files.length, i: i + 1 });
      let lines;
      try { lines = await ocrFile(files[i]); } catch { none++; continue; }
      const r = parseOcrDividends(lines);
      // 「권리 입금 안내」 알림톡(카카오톡) — 날짜가 글에 없으면 사진 찍은 날
      const nt = r.rows.length ? [] : parseOcrDivNotice(lines);
      if (r.rows.length) rows.push(...r.rows);
      else if (nt.length) { const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); rows.push(...nt.map(x => (x.date ? x : { ...x, date: shotDateOf(files[i] && files[i].lastModified, today) }))); }
      else if (r.header && !r.nameCol) noName++;
      else none++;
    }
    if (!live()) return;
    // 후보 = 이 표의 국내 종목(분배금은 계좌에 있는 종목에서만 나온다) — 계좌가 여럿이면 계좌 이름도
    const many = new Set(actualRows.map(r => r.portfolioId)).size > 1;
    const acctName = (pid) => (nonGoldPortfolios.find(p => p.id === pid) || {}).name || '';
    const cands = actualRows.filter(r => !r.isOverseas).map(r => ({ pid: r.portfolioId, code: r.code, name: r.name || r.code, ...(many ? { acct: acctName(r.portfolioId) } : {}) }));
    const plan = planDivPhoto(rows, cands, divOpts(viewYear));
    const todo = plan.filter(r => r.status === 'set');
    setDivPhoto({ phase: 'done', plan, cands, noName, none, year: viewYear });
    if (!todo.length) return;
    whenEditable(() => {
      if (!live()) return;
      todo.forEach(r => {
        updatePortfolioActualDividend(r.pid, r.code, r.exYm, r.net);
        updatePortfolioDividendTaxAmount(r.pid, r.code, r.exYm, r.tax);
      });
      setDivPhoto(d => (d && d.plan === plan ? { ...d, plan: plan.map(r => (r.status === 'set' ? { ...r, done: true } : r)) } : d));
      if (activeTab === 'expected') setActiveTab('actual');
    })();
  };
  // 「넣을 종목」 고르기(비슷한 종목 단추 · 종목 고르기) — 그 종목 칸에 넣고, 같은 사진 이름은 다음부터 바로 맞춘다(learnPhotoName)
  const pickDivRow = (i, c) => {
    const d = divPhoto;
    if (!d || d.phase !== 'done' || d.year !== viewYear) return;
    const next = pickDivPlan(d.plan, i, c, divOpts(d.year));
    if (next === d.plan) return;
    learnPhotoName(d.plan[i].name, c.code);
    const ti = next[i].status === 'merged' ? next[i].into : i;
    const t = next[ti];
    if (t.status !== 'set') { setDivPhoto({ ...d, plan: next }); return; }
    whenEditable(() => {
      updatePortfolioActualDividend(t.pid, t.code, t.exYm, t.net);
      updatePortfolioDividendTaxAmount(t.pid, t.code, t.exYm, t.tax);
      setDivPhoto(cur => (cur && cur.plan === d.plan ? { ...cur, plan: next.map((r, k) => (k === ti ? { ...r, done: true } : r)) } : cur));
      if (activeTab === 'expected') setActiveTab('actual');
    })();
  };
  const undoDivPhoto = () => {
    const d = divPhoto;
    const done = (d?.plan || []).filter(r => r.done);
    if (!done.length) return;
    whenEditable(() => {
      [...done].reverse().forEach(r => {
        updatePortfolioActualDividend(r.pid, r.code, r.exYm, r.before?.amt ?? null);
        updatePortfolioDividendTaxAmount(r.pid, r.code, r.exYm, r.before?.tax ?? null);
      });
      setDivPhoto(null);
    })();
  };
  const divPhotoBox = () => {
    const d = divPhoto;
    if (!d) return null;
    const close = () => { divPhotoRun.current++; setDivPhoto(null); };
    const applied = (d.plan || []).some(r => r.done);
    const canPick = d.phase === 'done' && d.year === viewYear;
    const stat = (r) => r.status === 'set' ? (r.done ? ['넣음', 'text-emerald-400'] : ['넣지 않음', 'text-gray-500'])
      : r.status === 'same' ? ['이미 같음', 'text-gray-400']
      : r.status === 'merged' ? ['함께 넣음', 'text-gray-400']
      : r.status === 'pick' ? ['', '']
      : r.status === 'nomatch' ? ['종목을 찾지 못함', 'text-amber-400']
      : r.status === 'year' ? [`${String(r.date).slice(0, 4)}년 보기에서`, 'text-amber-400']
      : ['금액을 읽지 못함', 'text-red-400'];
    return (
      <div className="px-3 py-2 bg-[#0b1324] border-b border-gray-700 text-[11px]">
        <div className="flex items-center gap-2">
          <Camera className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="font-bold text-gray-300">분배금 입금 사진</span>
          {d.phase === 'read' && <span className="text-sky-300 animate-pulse">읽는 중… {d.i}/{d.n}</span>}
          {d.phase === 'err' && <span className="text-red-400">{d.msg}</span>}
          <span className="ml-auto flex items-center gap-1">
            {applied && (
              <button onClick={undoDivPhoto} className="flex items-center gap-1 px-2 py-0.5 rounded border border-gray-600 text-gray-300 hover:bg-gray-700/50">
                <RotateCcw className="w-3 h-3" />되돌리기
              </button>
            )}
            <button onClick={close} title="닫기" aria-label="닫기" className="w-6 h-6 flex items-center justify-center rounded text-gray-500 hover:text-gray-200 hover:bg-gray-700/50"><X className="w-3.5 h-3.5" /></button>
          </span>
        </div>
        {d.phase === 'done' && (
          <>
            {d.plan.length > 0 ? (
              <div className="mt-1 divide-y divide-gray-800 tabular-nums">
                {d.plan.map((r, i) => {
                  const [t, c] = stat(r);
                  const fuzzy = !!r.holdName && r.how && r.how !== 'name';
                  const choose = canPick && (r.status === 'pick' || r.status === 'nomatch') && r.net != null;
                  return (
                    <div key={i} className="py-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                      <span className="text-gray-400">{String(r.date).replace(/-/g, '.')}</span>
                      <span className="text-gray-200 break-keep" title={r.name}>{r.holdName || r.name}</span>
                      {fuzzy && <span className="text-gray-500 break-keep">{r.name}</span>}
                      <span className="whitespace-nowrap"><span className="text-gray-500 mr-1">세전</span><span className="text-blue-300">{r.gross != null ? formatCurrency(r.gross) : '-'}</span></span>
                      <span className="whitespace-nowrap"><span className="text-gray-500 mr-1">세금</span><span className="text-orange-300/80">{r.tax > 0 ? formatCurrency(r.tax) : '0원'}</span></span>
                      <span className="whitespace-nowrap"><span className="text-gray-500 mr-1">세후</span><span className="text-emerald-400 font-bold">{r.net != null ? formatCurrency(r.net) : '-'}</span></span>
                      {t && <span className={`whitespace-nowrap ${c}`}>{t}</span>}
                      {choose && (
                        <span className="basis-full flex flex-wrap items-center gap-1.5 pt-0.5">
                          {(r.picks || []).map((p, k) => (
                            <button key={k} onClick={() => pickDivRow(i, p)} title="이 종목에 넣기" className="px-2 py-0.5 rounded border border-sky-600/60 text-sky-200 hover:bg-sky-900/40 break-keep">
                              {p.name}{p.acct ? ` · ${p.acct}` : ''}
                            </button>
                          ))}
                          <select value="" onChange={e => { const p = (d.cands || [])[Number(e.target.value)]; if (p) pickDivRow(i, p); }} aria-label="종목 고르기"
                            className="max-w-full bg-gray-900 border border-gray-700 rounded px-1 py-0.5 text-gray-300">
                            <option value="">{(r.picks || []).length ? '다른 종목' : '종목 고르기'}</option>
                            {(d.cands || []).map((p, k) => <option key={k} value={k}>{p.name}{p.acct ? ` · ${p.acct}` : ''}</option>)}
                          </select>
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mt-1 text-amber-400">분배금 입금 줄 없음</div>
            )}
            {(d.noName > 0 || d.none > 0) && (
              <div className="mt-1 text-gray-500">
                {d.noName > 0 && <span className="mr-3">종목명 칸이 안 보이는 사진 {d.noName}장</span>}
                {d.none > 0 && <span>분배금 입금 줄을 찾지 못한 사진 {d.none}장</span>}
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  // 수동 추가 행 (포트폴리오에서 제거된 종목의 과거 배당금 기록용)
  const extraActualRows = useMemo(() => buildExtraActualDivRows(nonGoldPortfolios, { viewYear }), [nonGoldPortfolios, viewYear, isPastYear]);

  // compact 모드 — 계좌별 월 합계
  const compactExpectedRows = useMemo(() => (compact ? buildCompactExpectedDivRows(nonGoldPortfolios, { dividendTaxHistory, holidays, usdkrw, viewYear, isPastYear, todayKST }) : []), [compact, nonGoldPortfolios, dividendTaxHistory, holidays, usdkrw, viewYear, isPastYear, todayKST]);

  const compactActualRows = useMemo(() => (compact ? buildCompactActualDivRows(nonGoldPortfolios, { holidays, usdkrw, viewYear, isPastYear }) : []), [compact, nonGoldPortfolios, holidays, usdkrw, viewYear, isPastYear]);

  const commitEdit = () => {
    if (!editingCell) return;
    const { portfolioId, code, yearMonth, field, isOverseas, isExtra, rowId } = editingCell;
    if (field === 'qty') {
      const raw = String(editingCell.value || '').trim();
      const num = raw === '' ? null : (parseFloat(raw.replace(/,/g, '')) || 0);
      updatePortfolioActualDividendQty(portfolioId, code, yearMonth, num);
      setEditingCell(null);
      return;
    }
    if (isExtra) {
      if (isOverseas) {
        const usdNum = parseFloat(String(editingCell.usdValue || '').replace(/,/g, '')) || 0;
        const krwNum = parseFloat(String(editingCell.krwValue || '').replace(/,/g, '')) || 0;
        updatePortfolioExtraRowMonth(portfolioId, rowId, yearMonth, usdNum, krwNum, 0);
      } else {
        const krwNum = parseFloat(String(editingCell.value || '').replace(/,/g, '')) || 0;
        const taxNum = parseFloat(String(editingCell.taxValue || '').replace(/,/g, '')) || 0;
        updatePortfolioExtraRowMonth(portfolioId, rowId, yearMonth, 0, krwNum, taxNum);
      }
      setEditingCell(null);
      return;
    }
    if (field === 'afterTax' && isOverseas) {
      const usdRaw = String(editingCell.usdValue || '').trim();
      const krwRaw = String(editingCell.krwValue || '').trim();
      const taxRaw = String(editingCell.taxKrwValue || '').trim();
      const usdNum = usdRaw === '' ? null : (parseFloat(usdRaw.replace(/,/g, '')) || 0);
      const krwNum = krwRaw === '' ? null : (parseFloat(krwRaw.replace(/,/g, '')) || 0);
      // ⚠️ 빈칸은 0이 아니라 null(미입력) — 라이터가 이제 0을 '비과세 확인'으로 저장하므로,
      //    빈칸을 0으로 넘기면 손대지 않은 셀이 전부 비과세로 확정된다.
      const taxNum = taxRaw === '' ? null : (parseFloat(taxRaw.replace(/,/g, '')) || 0);
      updatePortfolioActualAfterTaxUsd(portfolioId, code, yearMonth, usdNum);
      updatePortfolioActualAfterTaxKrw(portfolioId, code, yearMonth, krwNum);
      updatePortfolioDividendTaxAmount(portfolioId, code, yearMonth, taxNum);
    } else if (!isOverseas) {
      const raw = String(editingCell.value).trim();
      const num = raw === '' ? null : (parseFloat(raw.replace(/,/g, '')) || 0);
      const taxRaw = String(editingCell.taxValue || '').trim();
      // ⚠️ 빈칸 = 미입력(null), '0' 입력 = 비과세 확인(0 저장). 위 해외 분기와 같은 규약.
      const taxNum = taxRaw === '' ? null : (parseFloat(taxRaw.replace(/,/g, '')) || 0);
      updatePortfolioActualDividend(portfolioId, code, yearMonth, num);
      updatePortfolioDividendTaxAmount(portfolioId, code, yearMonth, taxNum);
    }
    setEditingCell(null);
  };


  const handleAfterTaxCellClick = whenEditable((row, monthIdx) => {
    const d = row.monthData[monthIdx];
    setEditingCell({
      portfolioId: row.portfolioId, code: row.code, monthIdx,
      yearMonth: d.yearMonth, isOverseas: true, field: 'afterTax',
      usdValue: d.hasManualAfterTax ? String(Number(d.afterTaxUsd.toFixed(4))) : '',
      krwValue: d.hasManualAfterTax ? String(d.afterTaxKrw) : '',
      taxKrwValue: d.taxKrwManual > 0 ? String(d.taxKrwManual) : '',
    });
  });

  const handleKrwCellClick = whenEditable((row, monthIdx) => {
    const d = row.monthData[monthIdx];
    setEditingCell({
      portfolioId: row.portfolioId, code: row.code, monthIdx,
      yearMonth: d.yearMonth, isOverseas: false, field: 'krw',
      value: d.hasManual ? String(d.amount) : '',
      taxValue: d.taxAmount != null ? String(d.taxAmount) : '',
    });
  });

  const handleQtyDblClick = whenEditable((row, monthIdx) => {
    const d = row.monthData[monthIdx];
    setEditingCell({
      portfolioId: row.portfolioId, code: row.code, monthIdx,
      yearMonth: d.yearMonth, isOverseas: row.isOverseas, field: 'qty',
      value: d.qtyIsManual ? String(d.qtyVal) : (d.calcQty > 0 ? String(d.calcQty) : ''),
    });
  });

  const handleExtraOverseasCellClick = whenEditable((row, monthIdx) => {
    const d = row.monthData[monthIdx];
    setEditingCell({
      portfolioId: row.portfolioId, rowId: row.rowId, monthIdx,
      yearMonth: d.yearMonth, isOverseas: true, field: 'afterTax', isExtra: true,
      usdValue: d.afterTaxUsd > 0 ? String(Number(d.afterTaxUsd.toFixed(4))) : '',
      krwValue: d.afterTaxKrw > 0 ? String(d.afterTaxKrw) : '',
    });
  });

  const handleExtraKrwCellClick = whenEditable((row, monthIdx) => {
    const d = row.monthData[monthIdx];
    setEditingCell({
      portfolioId: row.portfolioId, rowId: row.rowId, monthIdx,
      yearMonth: d.yearMonth, isOverseas: false, field: 'krw', isExtra: true,
      value: d.afterTaxKrw > 0 ? String(d.afterTaxKrw) : '',
      taxValue: d.taxKrw > 0 ? String(d.taxKrw) : '',
    });
  });

  const handleExtraRowCodeBlur = useCallback(async (portfolioId, rowId, code, isOverseas) => {
    if (!code || code.trim().length < 2 || pastLockedRef.current) return;
    const info = isOverseas
      ? await fetchUsStockInfo(code.trim())
      : await fetchStockInfo(code.trim());
    if (info?.name) {
      updatePortfolioExtraRowCode(portfolioId, rowId, code.trim(), info.name);
    }
  }, [updatePortfolioExtraRowCode]);

  const handleCellKeyDown = (e) => {
    if (e.key === 'Enter') commitEdit();
    if (e.key === 'Escape') setEditingCell(null);
  };

  const handleAfterTaxBlur = () => {
    afterTaxBlurTimer.current = setTimeout(commitEdit, 150);
  };

  const handleAfterTaxFocus = () => {
    if (afterTaxBlurTimer.current) clearTimeout(afterTaxBlurTimer.current);
  };

  const handleTaxChange = (portfolioId, code, yearMonth, value) => {
    const num = parseFloat(String(value).replace(/,/g, '')) || 0;
    updatePortfolioDividendTaxAmount(portfolioId, code, yearMonth, num);
  };

  const getTaxRate = (portfolioId) => {
    const pf = nonGoldPortfolios.find(p => p.id === portfolioId);
    return pf?.dividendTaxRate ?? 15.4;
  };

  // 비해외 계좌 전용 세금 계산
  // hasManual=true → 입력값이 세후이므로 역산: 세후 × 세율/(100-세율)
  // hasManual=false → 입력값이 세전 예측값이므로 직접: 세전 × 세율/100
  // qty > 0 이고 dividendTaxHistory[code][yearMonth] 있으면 주당과세표준 × qty × 세율 우선 적용
  const getEffectiveTax = (amount, portfolioId, code, yearMonth, hasManual = false, qty = 0) => {
    const pf = nonGoldPortfolios.find(p => p.id === portfolioId);
    const manualKrw = pf?.dividendTaxAmounts?.[code]?.[yearMonth] || 0;
    if (manualKrw > 0) return manualKrw;
    const rate = getTaxRate(portfolioId);
    if (rate <= 0 || amount <= 0) return 0;
    // 주당 과세 표준액이 있으면 우선 적용 (수동 세금 없을 때만)
    const taxRec = dividendTaxHistory?.[code]?.records?.[yearMonth];
    if (taxRec && qty > 0) {
      return Math.round(taxRec.perShareTaxableBase * qty * rate / 100);
    }
    return hasManual
      ? Math.round(amount * rate / (100 - rate))
      : Math.round(amount * rate / 100);
  };

  // 비해외 계좌 전용 월 세금 합계 (compact 모드)
  const getPortfolioMonthTax = (pf, monthIdx) => {
    const mo = String(monthIdx + 1).padStart(2, '0');
    const yearMonth = `${viewYear}-${mo}`;
    const actualDividend = pf.actualDividend || {};
    return holdingsForYear(pf, viewYear, isPastYear).reduce((sum, item) => {
      if (!getCodeType(item.code, pf)) return sum;
      const qty = cleanNum(item.quantity);
      if (!qty) return sum;
      const codeActual = actualDividend[item.code] || {};
      if (!(yearMonth in codeActual)) return sum;
      return sum + getEffectiveTax(codeActual[yearMonth], pf.id, item.code, yearMonth, true, qty);
    }, 0);
  };

  const isSeparateTax = (portfolioId) => {
    const pf = nonGoldPortfolios.find(p => p.id === portfolioId);
    return !!pf?.dividendSeparateTax;
  };

  if (!nonGoldPortfolios.length) return null;

  // ── 월(0~11) 컬럼 숨기기 — 탭별 독립(expected/actual). KrEtfTaxMatrix의 hiddenTaxMonths와 같은
  // 표시 편의용이라 월별 합계·연간합계·분배율 계산에는 전혀 영향을 주지 않고(전 12개월로 계산 유지)
  // 렌더만 숨긴다. 저장 위치는 호출부가 결정(개별 계좌=계좌 필드, 통합=앱 레벨 chartPrefs).
  // 과표 탭은 KrEtfTaxMatrix가 자체 hiddenTaxMonths로 처리하므로 여기서 제외한다.
  // 저장 버킷은 expected/actual 둘뿐 — activeTab이 'tax'여도 그 값이 그대로 새어나가지 않도록 정규화한다.
  const hiddenTab = activeTab === 'actual' ? 'actual' : 'expected';
  const hiddenMonthList = hiddenMonths?.[hiddenTab] || [];
  const isMonthHidden = (i) => activeTab !== 'tax' && hiddenMonthList.includes(i);
  // 마지막으로 보이는 월 — 열 오른쪽 경계선이 원래 `i === 11` 고정이라 12월을 숨기면 표 끝에
  // 불필요한 세로선이 남는다. 이 값으로 비교해 항상 실제 마지막 열만 경계선을 뺀다.
  const lastVisibleMonth = MONTHS.reduce((last, _, i) => isMonthHidden(i) ? last : i, -1);
  // 숨김 토글 — 편집 중이면 blur 커밋 타이머를 정리하고 즉시 커밋한다. 안 그러면 셀이 언마운트된 뒤
  // 150ms 타이머만 살아남아 '보이지 않는 월'에 조용히 커밋된다(blur=커밋 시맨틱 자체는 유지).
  const toggleMonth = (i) => {
    if (afterTaxBlurTimer.current) { clearTimeout(afterTaxBlurTimer.current); afterTaxBlurTimer.current = null; }
    if (editingCell) commitEdit();
    onToggleHiddenMonth(hiddenTab, i);
  };
  // 연도 전환 — 편집 중이던 셀은 원래 연도 키로 먼저 커밋하고(toggleMonth와 같은 규약), 잠금은 다시 건다.
  const selectYear = (y) => {
    if (afterTaxBlurTimer.current) { clearTimeout(afterTaxBlurTimer.current); afterTaxBlurTimer.current = null; }
    if (editingCell) commitEdit();
    setSelectedYear(y != null && y < currentYear ? y : null);
    setUnlockedYear(null);
  };
  const togglePastLock = () => {
    if (!isPastYear) return;
    if (pastLocked) requestPastUnlock();
    else setUnlockedYear(null);
  };
  const yearChipCls = (on) => `px-1.5 py-px rounded text-[10px] font-semibold tabular-nums leading-4 border transition-colors ${on
    ? 'bg-amber-500/20 text-amber-200 border-amber-500/60'
    : 'bg-gray-700/40 text-gray-400 border-gray-600/50 hover:bg-gray-600/50 hover:text-gray-200'}`;
  // 제목 블록: 위 = 올해(금년도) · 가운데 = 제목 · 아래 = 지난 연도 버튼(최근 5년, 그 이전은 드롭다운) + 열쇠
  const titleWithYears = () => (
    <div className="flex flex-col items-start gap-0.5 shrink-0 self-center">
      {isPastYear ? (
        <button
          onClick={() => selectYear(null)}
          title={`올해(${currentYear}년) 분배금 현황으로 돌아가기`}
          className="text-[10px] leading-3 font-semibold tabular-nums text-sky-300/90 hover:text-sky-200 transition-colors"
        >{currentYear}년 ↩</button>
      ) : (
        <span className="text-[10px] leading-3 font-semibold tabular-nums text-gray-400" title="금년도">{currentYear}년</span>
      )}
      <span className="text-white font-bold text-sm leading-5">💰 분배금 현황</span>
      {yearChoices.chips.length > 0 && (
        <div className="flex items-center gap-1 flex-wrap">
          {yearChoices.older.length > 0 && (
            <select
              value={yearChoices.older.includes(viewYear) ? String(viewYear) : ''}
              onChange={e => selectYear(e.target.value ? Number(e.target.value) : null)}
              title="그 이전 연도"
              className={`h-[18px] rounded text-[10px] font-semibold tabular-nums border outline-none cursor-pointer bg-[#1e293b] ${yearChoices.older.includes(viewYear) ? 'text-amber-200 border-amber-500/60' : 'text-gray-400 border-gray-600/50'}`}
            >
              <option value="">이전 연도</option>
              {yearChoices.older.map(y => <option key={y} value={y}>{y}년</option>)}
            </select>
          )}
          {yearChoices.chips.map(y => (
            <button
              key={y}
              onClick={() => selectYear(viewYear === y ? null : y)}
              title={viewYear === y ? `${y}년 보는 중 — 다시 누르면 올해로` : `${y}년 분배금 현황 보기`}
              className={yearChipCls(viewYear === y)}
            >{y}년</button>
          ))}
          {isPastYear && (
            <button
              onClick={togglePastLock}
              title={pastLocked
                ? `${viewYear}년 과거 기록은 잠겨 있습니다(읽기 전용).\n누르면 정말 수정할지 묻고 잠금을 풉니다.`
                : `${viewYear}년 기록 수정 중 — 누르면 다시 잠급니다.`}
              className={`inline-flex items-center gap-0.5 px-1.5 py-px rounded text-[10px] font-semibold leading-4 border transition-colors ${pastLocked
                ? 'text-amber-300/90 border-amber-600/50 bg-amber-900/20 hover:bg-amber-800/30'
                : 'text-rose-300 border-rose-500/60 bg-rose-900/30 hover:bg-rose-800/40'}`}
            >
              <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="7.5" cy="15.5" r="4.5"/>
                <path d="M10.7 12.3 21 2"/>
                <path d="m16 7 3 3"/>
                <path d="m19 4 2 2"/>
              </svg>
              {pastLocked ? '잠김' : '수정 중'}
            </button>
          )}
        </div>
      )}
    </div>
  );
  // ⚠️ z-[1] — 이 표의 첫 열(계좌/코드) sticky th는 z-10이고 월 th는 sticky가 아니다. 스트립을
  // 과표표처럼 z-10으로 두면 동률+DOM 후순위라 가로 스크롤 시 스트립이 sticky 열 위로 얹혀
  // 그 영역의 클릭을 가로챈다(과표표는 sticky th가 z-20이라 무사). 텍스트 위에만 뜨면 되므로 z-1.
  const monthHideStrip = (i) => onToggleHiddenMonth ? (
    <div
      className="absolute top-0 left-0 right-0 h-3 cursor-pointer z-[1] hover:bg-indigo-400/25 transition-colors"
      onClick={e => { e.stopPropagation(); toggleMonth(i); }}
      title="클릭하여 이 월 숨기기"
    />
  ) : null;
  // 숨긴 월 복원 칩 — 과표 계산 툴바와 동일한 UI(Eye + 월 이름)
  const hiddenMonthChips = () => (activeTab !== 'tax' && activeTab !== 'trade' && onToggleHiddenMonth && hiddenMonthList.length > 0) ? (
    <span className="flex items-center gap-1 flex-wrap self-center min-w-0">
      <span className="text-gray-600 text-[10px]">숨긴 월</span>
      {[...hiddenMonthList].sort((a, b) => a - b).map(i => (
        <button
          key={i}
          onClick={() => toggleMonth(i)}
          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-bold text-gray-400 border border-gray-600 rounded bg-gray-800/80 hover:bg-gray-700 hover:text-amber-300 transition-colors"
          title={`${MONTHS[i]} 다시 표시`}
        >
          <svg viewBox="0 0 24 24" className="w-2.5 h-2.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
            <circle cx="12" cy="12" r="3"/>
          </svg>
          {MONTHS[i]}
        </button>
      ))}
    </span>
  ) : null;

  // ── 분배율 = 월(또는 연간) 합계 ÷ 투자원금 ──
  // ⚠️ 해외계좌(overseas)의 `p.principal`은 USD다(원금·평가 모두 USD 기준 — CLAUDE.md 해외계좌 규약).
  // 과거엔 그 USD 원금을 원화 분배금 합계의 분모로 그대로 써서 분배율이 환율 배수(≈1,390배)만큼
  // 부풀었다(원금 $28,304 · 12월 ₩346,802 → 1328.79%). 통화를 맞춰 두 기준으로 나눠 계산한다.
  //  · 달러 기준(굵게)  = 달러 분배금 ÷ 달러 원금
  //  · 원화 기준(작게)  = 원화 분배금 ÷ 원화 환산 원금(현재 환율)
  // 두 값은 일치하지 않는 것이 정상 — 원화 분배금은 사용자가 실제 입금 시점 환율로 입력한 값이고
  // 원화 환산 원금은 현재 환율(usdkrw)로 환산하기 때문이다.
  const { principalUsd, totalPrincipal } = divPrincipalOf(nonGoldPortfolios, usdkrw);
  const fmtRate = divRateText;
  // usdMonthlyArr가 주어지고 달러 원금이 있으면 2줄(달러 굵게 / 원화 작게), 아니면 종전처럼 1줄.
  const renderDistRateRow = (monthlyArr, annualVal, hasOverseas, usdMonthlyArr = null, usdAnnualVal = 0) => {
    const dual = !!usdMonthlyArr && principalUsd > 0;
    const rateCell = (krwAmt, usdAmt) => dual ? (
      <div className="flex flex-col items-center leading-[1.25]">
        <span className={`font-bold ${usdAmt > 0 ? 'text-teal-300' : 'text-gray-600'}`}>{usdAmt > 0 ? fmtRate(usdAmt, principalUsd) : '-'}</span>
        <span className={`text-[9px] font-normal ${krwAmt > 0 ? 'text-teal-300/45' : 'text-gray-700'}`}>{krwAmt > 0 ? fmtRate(krwAmt, totalPrincipal) : '-'}</span>
      </div>
    ) : (krwAmt > 0 ? fmtRate(krwAmt, totalPrincipal) : '-');
    return (
      <tr className="border-t border-gray-700/40">
        <td className="py-1.5 px-3 text-left sticky left-0 z-[5] bg-[#1e293b] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)]">
          <div className="text-[11px] font-bold text-teal-300">분배율</div>
          {dual ? (<>
            <div className="text-gray-500 text-[9px] font-normal">$ 합계 ÷ 원금 {formatUsd(principalUsd) || '$0'}</div>
            <div className="text-gray-600 text-[9px] font-normal">₩ 합계 ÷ 원금 {formatCurrency(totalPrincipal)}</div>
          </>) : (
            <div className="text-gray-500 text-[9px] font-normal">월 합계 ÷ 원금 {formatCurrency(totalPrincipal)}</div>
          )}
        </td>
        {monthlyArr.map((total, i) => !isMonthHidden(i) && (
          <td key={i} colSpan={hasOverseas ? 2 : 1} className={`py-1.5 px-1 text-center text-[10px] font-semibold ${(total > 0 || (dual && usdMonthlyArr[i] > 0)) ? 'text-teal-300/80' : 'text-gray-600'}`}>
            {rateCell(total, dual ? (usdMonthlyArr[i] || 0) : 0)}
          </td>
        ))}
        <td colSpan={hasOverseas ? 2 : 1} className={`py-1.5 px-2 text-center text-[10px] font-bold ${(annualVal > 0 || (dual && usdAnnualVal > 0)) ? 'text-teal-300' : 'text-gray-600'}`}>
          {rateCell(annualVal, dual ? (usdAnnualVal || 0) : 0)}
        </td>
      </tr>
    );
  };

  // ── 종목별 분배율 (해외계좌 전용) — 계좌 총원금이 아니라 '그 종목의 투자금액'이 분모 ──
  // 사용자 요청(2026-08): "실제 분배금을 지급하는 종목에 대한 분배율이 더 정확하고 유용하다".
  // 계좌 총원금(principal)에는 분배금을 한 푼도 주지 않는 종목·예수금·현금이 섞여 있어 분배율을
  // 구조적으로 희석시킨다. 종목 단위로 나누면 "이 종목에 넣은 돈이 매달 몇 % 를 돌려주는가"가 된다.
  // 규약(⚠️ 되돌리지 말 것):
  //  · 분자 = **세후(net) USD** — 실수령 기준(사용자 확정). 세전으로 바꾸면 같은 표의 세후 열과 갈린다.
  //  · 분모 = `overseasInvestAmount(item)` (USD, 사용자 입력 investAmountUsd 우선).
  //  · 통화는 **달러 1가지만** — 원화 병기 금지(입금 시점 환율과 현재 환율이 섞여 의미가 흐려진다).
  //  · 월 셀 = `세후분배금 / 투자금` 위, `월분배율 (연환산=월×12)` 아래. 연간 셀은 이미 연간이라 괄호 없음.
  // ⚠️ `hasOverseas`는 반드시 **인자로** 받는다 — `expectedHasOverseas`는 탭 IIFE 지역 변수라
  //    컴포넌트 스코프에서 그냥 참조하면 런타임 ReferenceError로 표 전체가 ErrorBoundary 화면이 된다
  //    (@ts-nocheck + esbuild라 컴파일러가 못 잡는다 — CLAUDE.md initTradeRest 장애와 동일 부류).
  // showAnnualized=true면 `0.82% (9.84%)`처럼 괄호에 연환산(월 분배율 × 12)을 붙인다.
  // 연간합계 셀은 이미 1년치라 연환산이 무의미하므로 false로 부른다.
  const stockRateCell = (net, investUsd, showAnnualized) => net > 0 ? (
    <div className="flex flex-col items-center leading-[1.25]">
      <span className="text-[9px] text-gray-500 whitespace-nowrap">
        {formatUsd(net)} / {investUsd > 0 ? formatUsd(investUsd) : '-'}
      </span>
      <span className="text-[10px] whitespace-nowrap">
        <span className={investUsd > 0 ? 'font-bold text-teal-300' : 'text-gray-600'}>
          {investUsd > 0 ? fmtRate(net, investUsd) : '-'}
        </span>
        {investUsd > 0 && showAnnualized && (
          <span className="ml-1 text-[9px] font-normal text-teal-300/50">({fmtRate(net * 12, investUsd)})</span>
        )}
      </span>
    </div>
  ) : <span className="text-[10px] text-gray-600">-</span>;

  const renderStockRateRows = (rateRows, hasOverseas) => rateRows.map((r, ri) => (
    <tr key={`rate-${r.portfolioId}-${r.code}`} className={ri === 0 ? 'border-t border-gray-700/40' : ''}>
      <td className="py-1.5 px-3 text-left sticky left-0 z-[5] bg-[#1e293b] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)]">
        {ri === 0 && <div className="text-[9px] text-teal-400/70 font-normal">분배율 · 종목 투자금 대비</div>}
        <div className="text-[11px] font-bold text-teal-300 truncate" title={`${r.name || r.code}${r.investUsd > 0 ? ` · 투자금 ${formatUsd(r.investUsd)}` : ' · 투자금액 미입력'}`}>{r.code}</div>
      </td>
      {/* ⚠️ 12칸 원본 배열을 그대로 순회하고 반환값만 거른다 — .filter().map()으로 바꾸면 인덱스가 밀린다 */}
      {r.monthly.map((net, i) => !isMonthHidden(i) && (
        <td key={i} colSpan={hasOverseas ? 2 : 1} className="py-1.5 px-1 text-center">
          {stockRateCell(net, r.investUsd, true)}
        </td>
      ))}
      <td colSpan={hasOverseas ? 2 : 1} className="py-1.5 px-2 text-center">
        {stockRateCell(r.annual, r.investUsd, false)}
      </td>
    </tr>
  ));

  // 월 예상 분배금 탭 — 세후 = 세전 × (1 − 세율/100). tbody 종목 행(:afterTaxUsd)·연간 셀과 **동일 산식**.
  const expectedStockRates = expectedRows.filter(r => r.isOverseas).map(r => {
    const net = 1 - getTaxRate(r.portfolioId) / 100;
    return {
      portfolioId: r.portfolioId, code: r.code, name: r.name, investUsd: r.investUsd,
      monthly: r.monthData.map(d => d.amountUsd * net),
      annual: r.annualUsd * net,
    };
  }).filter(r => r.annual > 0);

  // 월 입금 내역 탭 — 실입력(hasManual)된 세후 USD만. tbody 세후 셀·연간 셀과 **동일 소스**.
  // ⚠️ extraActualRows(수동 추가 행)는 수량·투자금액 개념이 구조적으로 없어 제외한다.
  const actualStockRates = actualRows.filter(r => r.isOverseas).map(r => ({
    portfolioId: r.portfolioId, code: r.code, name: r.name, investUsd: r.investUsd,
    monthly: r.monthData.map(d => d.hasManual ? d.afterTaxUsd : 0),
    annual: r.annualAfterUsd,
  })).filter(r => r.annual > 0);

  const { monthlyTotals, annualTotal, monthlyTaxTotals, annualTaxTotal, monthlyUsdTotals, annualUsdTotal, monthlyUsdTaxTotals, annualUsdTaxTotal, actualHasOverseas, actualMonthlyGrossKrw, actualMonthlyGrossUsd, actualMonthlyAfterKrw, actualMonthlyAfterUsd, actualAnnualGrossKrw, actualAnnualGrossUsd, actualAnnualAfterKrw, actualAnnualAfterUsd, actualMonthlyTaxTotals, actualAnnualTaxTotal, actualMonthlyOverseasTaxKrw, actualAnnualOverseasTaxKrw } = divTabTotals({ expectedRows, actualRows, extraActualRows, getTaxRate, dividendTaxHistory });

  // ── compact 모드 totals ──
  const compactTabSums = compactDivSums(activeTab === 'expected' ? compactExpectedRows : compactActualRows, isSeparateTax);
  const compactAnnualTotal = compactTabSums.annual;
  const compactAnnualTax = compactDivSums(compactExpectedRows, isSeparateTax).annualTax;
  const compactMonthlyTotals = compactTabSums.monthly;

  if (compact) {
    const rows = activeTab === 'expected' ? compactExpectedRows : compactActualRows;
    const totalAnnual = compactAnnualTotal;
    const compactExpectedHasOverseas = compactExpectedRows.filter(r => !isSeparateTax(r.portfolioId)).some(r => r.isOverseas);
    const compactExpectedMonthlyUsd = Array.from({ length: 12 }, (_, i) =>
      compactExpectedRows.filter(r => r.isOverseas && !isSeparateTax(r.portfolioId)).reduce((s, r) => s + (r.monthData[i].amountUsd || 0), 0)
    );
    const compactExpectedAnnualUsd = compactExpectedRows.filter(r => !isSeparateTax(r.portfolioId)).reduce((s, r) => s + (r.annualUsd || 0), 0);
    const compactExpectedMonthlyDomesticKrw = Array.from({ length: 12 }, (_, i) =>
      compactExpectedRows.filter(r => !r.isOverseas && !isSeparateTax(r.portfolioId)).reduce((s, r) => s + r.monthData[i].amount, 0)
    );
    const compactExpectedDomesticAnnual = compactExpectedRows.filter(r => !r.isOverseas && !isSeparateTax(r.portfolioId)).reduce((s, r) => s + r.annual, 0);
    const compactActualHasOverseas = compactActualRows.filter(r => !isSeparateTax(r.portfolioId)).some(r => r.isOverseas);
    const compactActualAnnualUsd = compactActualRows.filter(r => !isSeparateTax(r.portfolioId)).reduce((s, r) => s + (r.annualUsd || 0), 0);
    const compactActualMonthlyUsd = Array.from({ length: 12 }, (_, i) =>
      compactActualRows.filter(r => r.isOverseas && !isSeparateTax(r.portfolioId)).reduce((s, r) => s + (r.monthData[i].amountUsd || 0), 0)
    );
    const compactActualMonthlyTaxCombined = compactDivSums(compactActualRows, isSeparateTax).monthlyTax;
    const compactActualAnnualTaxCombined = compactActualMonthlyTaxCombined.reduce((s, v) => s + v, 0);
    const compactActualMonthlyDomesticKrw = Array.from({ length: 12 }, (_, i) =>
      compactActualRows.filter(r => !r.isOverseas && !isSeparateTax(r.portfolioId)).reduce((s, r) => s + r.monthData[i].amount, 0)
    );
    const compactActualDomesticAnnual = compactActualRows.filter(r => !r.isOverseas && !isSeparateTax(r.portfolioId)).reduce((s, r) => s + r.annual, 0);
    return (
      <div className="bg-[#1e293b] rounded-xl border border-gray-700 shadow-lg overflow-hidden w-full">
        <div className="p-4 bg-[#0f172a] border-b border-gray-700 flex items-center gap-2 flex-wrap">
          {titleWithYears()}
          <div className="flex rounded-lg overflow-hidden border border-gray-700 ml-2">
            <button
              onClick={() => setActiveTab('expected')}
              className={`px-3 py-1 text-xs font-bold transition-colors ${activeTab === 'expected' ? 'bg-blue-700/80 text-white' : 'bg-transparent text-gray-400 hover:bg-gray-700/50'}`}
            >월 예상 분배금</button>
            <button
              onClick={() => setActiveTab('actual')}
              className={`px-3 py-1 text-xs font-bold transition-colors border-l border-gray-700 ${activeTab === 'actual' ? 'bg-emerald-700/80 text-white' : 'bg-transparent text-gray-400 hover:bg-gray-700/50'}`}
            >월 입금 내역</button>
          </div>
          {totalAnnual > 0 && (
            <div className="text-[10px] leading-[1.65]">
              {activeTab === 'expected' ? (
                <>
                  <div className="flex items-center gap-1.5">
                    <span className="text-gray-500 w-14 shrink-0">연간 예상</span>
                    <span className="text-yellow-400 font-bold tabular-nums">{formatCurrency(totalAnnual)}</span>
                    {compactExpectedHasOverseas && compactExpectedAnnualUsd > 0 && <span className="text-gray-700">|</span>}
                    {compactExpectedHasOverseas && compactExpectedAnnualUsd > 0 && <span className="text-yellow-400/60 text-[9px] tabular-nums">{formatUsd(compactExpectedAnnualUsd)}</span>}
                  </div>
                  {compactAnnualTax > 0 && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-gray-500 w-14 shrink-0">세후(예상)</span>
                      <span className="text-emerald-400 font-bold tabular-nums">{formatCurrency(totalAnnual - compactAnnualTax)}</span>
                    </div>
                  )}
                  {compactAnnualTax > 0 && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-gray-500 w-14 shrink-0">과세</span>
                      <span className="text-orange-300/70 font-semibold tabular-nums">{formatCurrency(compactAnnualTax)}</span>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="flex items-center gap-1.5">
                    <span className="text-gray-500 w-14 shrink-0">세후합계</span>
                    <span className="text-emerald-400 font-bold tabular-nums">{formatCurrency(totalAnnual)}</span>
                    {compactActualHasOverseas && compactActualAnnualUsd > 0 && <span className="text-gray-700">|</span>}
                    {compactActualHasOverseas && compactActualAnnualUsd > 0 && <span className="text-emerald-400/60 text-[9px] tabular-nums">{formatUsd(compactActualAnnualUsd)}</span>}
                  </div>
                  {compactActualAnnualTaxCombined > 0 && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-gray-500 w-14 shrink-0">과세합계</span>
                      <span className="text-orange-300/70 font-semibold tabular-nums">{formatCurrency(compactActualAnnualTaxCombined)}</span>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
          {hiddenMonthChips()}
          {onToggleHiddenMonth && <span className="text-gray-600 text-[10px]">월 상단 클릭 → 숨기기</span>}
          <button
            onClick={handleRefreshAll}
            disabled={loading}
            title={loading ? '조회 중...' : '분배금 최신값 조회·저장됩니다'}
            className="ml-auto w-7 h-7 flex items-center justify-center rounded border border-gray-600/70 text-gray-400 hover:bg-gray-700/50 hover:text-gray-200 hover:border-gray-500 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <svg viewBox="0 0 24 24" className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="23 4 23 10 17 10"/>
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
            </svg>
          </button>
        </div>
        <div className="overflow-x-auto">
          {rows.length === 0 ? (
            <div className="py-8 text-center text-gray-500 text-xs">
              {loading ? '분배금 데이터 조회 중...' : '분배금 데이터가 없습니다.'}
            </div>
          ) : (
            <table className="w-full text-[11px] text-center">
              <thead className="bg-[#1e293b] text-gray-400 border-b border-gray-600">
                <tr>
                  <th className="py-3 px-3 text-left sticky left-0 z-10 bg-[#1e293b] min-w-[130px] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)]">계좌</th>
                  {MONTHS.map((m, i) => !isMonthHidden(i) && (
                    <th key={m} className="py-2.5 px-1 min-w-[68px] text-center relative">
                      {monthHideStrip(i)}
                      {m}
                    </th>
                  ))}
                  <th className={`py-2 px-2 min-w-[88px] font-bold text-center ${activeTab === 'expected' ? 'text-yellow-500' : 'text-emerald-500'}`}>연간합계</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(row => {
                  const rowTaxRate = getTaxRate(row.portfolioId);
                  return (
                    <tr key={row.portfolioId} className="border-b border-gray-700/50 hover:bg-gray-800/30">
                      <td className="py-2 px-3 text-left sticky left-0 z-[5] bg-[#0f172a] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)] font-bold">
                        <div className="flex items-center justify-between gap-1">
                          <div className="line-clamp-1" style={{ color: row.rowColor || '#93c5fd' }}>{row.portfolioTitle}</div>
                          {rowTaxRate > 0 && (
                            <button
                              onClick={() => whenEditable(updatePortfolioDividendSeparateTax)(row.portfolioId, !isSeparateTax(row.portfolioId))}
                              title={isSeparateTax(row.portfolioId) ? '분리과세 ON (과세합계 제외)' : '분리과세 OFF (과세합계 포함)'}
                              className={`text-[10px] font-bold tracking-wide transition-colors shrink-0 ${isSeparateTax(row.portfolioId) ? 'text-sky-300' : 'text-gray-600 hover:text-gray-400'}`}
                            >TAX</button>
                          )}
                        </div>
                        <div className="flex items-center gap-1 mt-0.5">
                          <span className="text-gray-600 text-[9px]">과세율</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={rowTaxRate}
                            onChange={e => { const v = parseFloat(e.target.value); whenEditable(updatePortfolioDividendTaxRate)(row.portfolioId, isNaN(v) ? 0 : v); }}
                            onClick={e => e.stopPropagation()}
                            className="w-8 bg-transparent text-orange-300/70 text-[9px] text-center border-b border-gray-700/40 outline-none"
                          />
                          <span className="text-gray-600 text-[9px]">%</span>
                        </div>
                      </td>
                      {row.monthData.map((d, i) => {
                        if (isMonthHidden(i)) return null;
                        if (activeTab === 'actual' && row.isOverseas) {
                          return (
                            <td key={i} className={`py-1.5 px-1 text-center text-[10px] ${d.amountUsd > 0 ? 'text-emerald-400 bg-emerald-900/20' : 'text-gray-700'}`}>
                              <div className="flex flex-col items-center justify-center gap-0">
                                <span className="font-semibold">{d.amountUsd > 0 ? formatUsd(d.amountUsd) : '-'}</span>
                                {d.amount > 0 && <span className="text-emerald-400/40 text-[9px]">{formatCurrency(d.amount)}</span>}
                                {d.taxKrw > 0 && <span className="text-orange-300/55 text-[9px]">{formatCurrency(d.taxKrw)}</span>}
                              </div>
                            </td>
                          );
                        }
                        if (activeTab === 'expected' && row.isOverseas) {
                          const taxKrw = rowTaxRate > 0 && d.amount > 0 ? Math.round(d.amount * rowTaxRate / 100) : 0;
                          return (
                            <td key={i} className={`py-1.5 px-1 text-center text-[10px] ${
                              d.amountUsd > 0
                                ? d.hasActual ? 'text-emerald-300 font-bold bg-emerald-900/25' : 'text-blue-300/80'
                                : 'text-gray-700'
                            }`}>
                              <div className="flex flex-col items-center justify-center gap-0">
                                <span className="font-semibold">{d.amountUsd > 0 ? formatUsd(d.amountUsd) : '-'}</span>
                                {d.amount > 0 && <span className="text-blue-300/40 text-[9px]">{formatCurrency(d.amount)}</span>}
                                {taxKrw > 0 && <span className="text-orange-300/55 text-[9px]">{formatCurrency(taxKrw)}</span>}
                              </div>
                            </td>
                          );
                        }
                        const isActualTab = activeTab === 'actual';
                        const taxAmt = d.taxKrw || 0;
                        if (isActualTab && !d.hasManual) {
                          return <td key={i} className="py-1.5 px-1 text-center text-[10px] text-gray-700">-</td>;
                        }
                        const line1 = isActualTab ? d.amount + taxAmt : d.amount;
                        const line3 = isActualTab ? d.amount : Math.max(0, d.amount - taxAmt);
                        return (
                          <td key={i} className={`py-1.5 px-1 text-center text-[10px] ${
                            d.amount > 0
                              ? isActualTab
                                ? 'text-emerald-300 bg-emerald-900/20'
                                : d.hasActual ? 'text-emerald-300 font-bold bg-emerald-900/25' : 'text-blue-300/70'
                              : 'text-gray-700'
                          }`}>
                            <div className="flex flex-col items-center justify-center gap-0">
                              <span>{d.amount > 0 ? formatCurrency(line1) : '-'}</span>
                              {taxAmt > 0 && (
                                <span className="text-orange-300/55 text-[9px]">{formatCurrency(taxAmt)}</span>
                              )}
                              {taxAmt > 0 && d.amount > 0 && (
                                <span className="text-green-400/60 text-[9px]">{formatCurrency(line3)}</span>
                              )}
                            </div>
                          </td>
                        );
                      })}
                      {activeTab === 'actual' && row.isOverseas ? (
                        <td className={`py-2 px-2 text-center font-bold ${row.annualUsd > 0 ? 'text-emerald-400' : 'text-gray-600'}`}>
                          <div className="flex flex-col items-center justify-center gap-0">
                            <span>{row.annualUsd > 0 ? formatUsd(row.annualUsd) : '-'}</span>
                            {row.annual > 0 && <span className="text-emerald-400/40 text-[9px] font-normal">{formatCurrency(row.annual)}</span>}
                            {(row.annualTax || 0) > 0 && <span className="text-orange-300/55 text-[9px] font-normal">{formatCurrency(row.annualTax)}</span>}
                          </div>
                        </td>
                      ) : activeTab === 'expected' && row.isOverseas ? (
                        <td className={`py-2 px-2 text-center font-bold ${row.annualUsd > 0 ? 'text-blue-400' : 'text-gray-600'}`}>
                          <div className="flex flex-col items-center justify-center gap-0">
                            <span>{row.annualUsd > 0 ? formatUsd(row.annualUsd) : '-'}</span>
                            {row.annual > 0 && <span className="text-blue-300/40 text-[9px] font-normal">{formatCurrency(row.annual)}</span>}
                            {rowTaxRate > 0 && row.annual > 0 && <span className="text-orange-300/55 text-[9px] font-normal">{formatCurrency(Math.round(row.annual * rowTaxRate / 100))}</span>}
                          </div>
                        </td>
                      ) : (
                        <td className={`py-2 px-2 text-center font-bold ${row.annual > 0 ? (activeTab === 'expected' ? 'text-yellow-400' : 'text-emerald-400') : 'text-gray-600'}`}>
                          <div className="flex flex-col items-center justify-center gap-0">
                            <span>{row.annual > 0 ? formatCurrency(row.annual) : '-'}</span>
                            {activeTab === 'expected' && (row.annualTax || 0) > 0 && (() => {
                              const annualTax = row.annualTax || 0;
                              return (<>
                                <span className="text-orange-300/55 text-[9px] font-normal">{formatCurrency(annualTax)}</span>
                                <span className="text-green-400/70 text-[9px] font-normal">{formatCurrency(row.annual - annualTax)}</span>
                              </>);
                            })()}
                            {activeTab === 'actual' && (row.annualTax || 0) > 0 && (<>
                              <span className="text-orange-300/55 text-[9px] font-normal">{formatCurrency(row.annualTax)}</span>
                              <span className="text-green-400/70 text-[9px] font-normal">{formatCurrency(row.annual - row.annualTax)}</span>
                            </>)}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-[#1e293b] border-t-2 border-gray-500">
                <tr>
                  <td className="py-3 px-3 text-left text-gray-300 font-bold sticky left-0 z-[5] bg-[#1e293b] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)]">합계</td>
                  {activeTab === 'actual' && compactActualHasOverseas ? (
                    compactActualMonthlyUsd.map((usdTotal, i) => !isMonthHidden(i) && (
                      <td key={i} className="py-2.5 px-1 text-center font-bold text-[10px]">
                        <div className="flex flex-col items-center">
                          {usdTotal > 0 ? <span className="text-emerald-300">{formatUsd(usdTotal)}</span> : null}
                          {compactActualMonthlyDomesticKrw[i] > 0 ? <span className="text-emerald-300/40 text-[9px]">{formatCurrency(compactActualMonthlyDomesticKrw[i])}</span> : (!usdTotal ? <span className="text-gray-600">-</span> : null)}
                        </div>
                      </td>
                    ))
                  ) : activeTab === 'expected' && compactExpectedHasOverseas ? (
                    compactExpectedMonthlyUsd.map((usdTotal, i) => !isMonthHidden(i) && (
                      <td key={i} className="py-2.5 px-1 text-center font-bold text-[10px]">
                        <div className="flex flex-col items-center">
                          {usdTotal > 0 ? <span className="text-yellow-300">{formatUsd(usdTotal)}</span> : null}
                          {compactExpectedMonthlyDomesticKrw[i] > 0 ? <span className="text-yellow-300/40 text-[9px]">{formatCurrency(compactExpectedMonthlyDomesticKrw[i])}</span> : (!usdTotal ? <span className="text-gray-600">-</span> : null)}
                        </div>
                      </td>
                    ))
                  ) : (
                    compactMonthlyTotals.map((total, i) => !isMonthHidden(i) && (
                      <td key={i} className={`py-2.5 px-1 text-center font-bold text-[10px] ${total > 0 ? 'text-green-300' : 'text-gray-600'}`}>
                        {total > 0 ? formatCurrency(total) : '-'}
                      </td>
                    ))
                  )}
                  {activeTab === 'actual' && compactActualHasOverseas ? (
                    <td className="py-2 px-2 text-center font-bold text-emerald-300">
                      <div className="flex flex-col items-center">
                        {compactActualAnnualUsd > 0 && <span>{formatUsd(compactActualAnnualUsd)}</span>}
                        {compactActualDomesticAnnual > 0 && <span className="text-emerald-300/40 text-[9px] font-normal">{formatCurrency(compactActualDomesticAnnual)}</span>}
                      </div>
                    </td>
                  ) : activeTab === 'expected' && compactExpectedHasOverseas ? (
                    <td className="py-2 px-2 text-center font-bold text-yellow-300">
                      <div className="flex flex-col items-center">
                        {compactExpectedAnnualUsd > 0 && <span>{formatUsd(compactExpectedAnnualUsd)}</span>}
                        {compactExpectedDomesticAnnual > 0 && <span className="text-yellow-300/40 text-[9px] font-normal">{formatCurrency(compactExpectedDomesticAnnual)}</span>}
                      </div>
                    </td>
                  ) : (
                    <td className={`py-2 px-2 text-center font-bold ${activeTab === 'expected' ? 'text-yellow-300' : 'text-emerald-300'}`}>
                      {totalAnnual > 0 ? formatCurrency(totalAnnual) : '-'}
                    </td>
                  )}
                </tr>
                {renderDistRateRow(
                  compactMonthlyTotals, totalAnnual, false,
                  activeTab === 'expected' ? compactExpectedMonthlyUsd : compactActualMonthlyUsd,
                  activeTab === 'expected' ? compactExpectedAnnualUsd : compactActualAnnualUsd
                )}
                {activeTab === 'expected' && compactAnnualTax > 0 && (() => {
                  const monthlyTaxArr = Array.from({ length: 12 }, (_, i) =>
                    compactExpectedRows
                      .filter(r => !isSeparateTax(r.portfolioId))
                      .reduce((sum, row) => sum + (row.monthData[i]?.taxKrw || 0), 0)
                  );
                  return (
                    <tr className="text-orange-300/60">
                      <td className="py-1 px-3 text-left text-[10px] sticky left-0 z-[5] bg-[#1e293b] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)]">과세합계</td>
                      {monthlyTaxArr.map((tax, i) => !isMonthHidden(i) && (
                        <td key={i} className="py-1 px-1 text-center text-[9px]">{tax > 0 ? formatCurrency(tax) : '-'}</td>
                      ))}
                      <td className="py-1 px-2 text-center text-[10px]">{formatCurrency(compactAnnualTax)}</td>
                    </tr>
                  );
                })()}
                {activeTab === 'actual' && compactActualAnnualTaxCombined > 0 && (
                  <tr className="text-orange-300/60">
                    <td className="py-1 px-3 text-left text-[10px] sticky left-0 z-[5] bg-[#1e293b] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)]">과세합계</td>
                    {compactActualMonthlyTaxCombined.map((tax, i) => !isMonthHidden(i) && (
                      <td key={i} className="py-1 px-1 text-center text-[9px]">{tax > 0 ? formatCurrency(tax) : '-'}</td>
                    ))}
                    <td className="py-1 px-2 text-center text-[10px]">{formatCurrency(compactActualAnnualTaxCombined)}</td>
                  </tr>
                )}
              </tfoot>
            </table>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#1e293b] rounded-xl border border-gray-700 shadow-lg overflow-hidden w-full">
      {/* flex-wrap 필수 — 카드가 overflow-hidden이라 툴바가 넘치면 우측 그룹(행 추가·새로고침·숨긴 월 칩)이
          잘려 클릭 불가가 된다. 숨긴 월 칩은 개수가 가변이므로 shrink-0 그룹 밖에 두고 줄바꿈되게 한다. */}
      <div className="px-3 py-2.5 bg-[#0f172a] border-b border-gray-700 flex items-start gap-3 flex-wrap">
        {titleWithYears()}
        <CardExpandButton onExpand={onExpand} opened={cardWindowOpen} label="분배금 현황" />
        <div className="flex rounded-lg overflow-hidden border border-gray-700 shrink-0 self-center">
          <button
            onClick={() => setActiveTab('expected')}
            className={`px-3 py-1 text-xs font-bold transition-colors ${activeTab === 'expected' ? 'bg-blue-700/80 text-white' : 'bg-transparent text-gray-400 hover:bg-gray-700/50'}`}
          >
            월 예상 분배금
          </button>
          <button
            onClick={() => setActiveTab('actual')}
            className={`px-3 py-1 text-xs font-bold transition-colors border-l border-gray-700 ${activeTab === 'actual' ? 'bg-emerald-700/80 text-white' : 'bg-transparent text-gray-400 hover:bg-gray-700/50'}`}
          >
            월 입금 내역
          </button>
          {TAX_CALC_TYPES.includes(nonGoldPortfolios[0]?.accountType) && updateTaxBasePurchases && (
            <button
              onClick={() => setActiveTab('tax')}
              className={`px-3 py-1 text-xs font-bold transition-colors border-l border-gray-700 ${activeTab === 'tax' ? 'bg-amber-700/80 text-white' : 'bg-transparent text-gray-400 hover:bg-gray-700/50'}`}
            >
              과표 계산
            </button>
          )}
          {tradeTabOn && (
            <button
              onClick={() => setActiveTab('trade')}
              className={`px-3 py-1 text-xs font-bold transition-colors border-l border-gray-700 ${activeTab === 'trade' ? 'bg-amber-700/80 text-white' : 'bg-transparent text-gray-400 hover:bg-gray-700/50'}`}
            >
              매매 계산
            </button>
          )}
        </div>
        {activeTab === 'expected' && annualTotal > 0 && (
          <div className="flex items-start gap-3 self-center">
            <div className="text-[10px] leading-[1.65]">
              <div className="flex items-center gap-1.5">
                <span className="text-gray-500 w-12 shrink-0">세전합계</span>
                <span className="text-blue-300 font-bold tabular-nums">{formatCurrency(annualTotal)}</span>
                {annualUsdTotal > 0 && <span className="text-gray-700">|</span>}
                {annualUsdTotal > 0 && <span className="text-blue-300/60 text-[9px] tabular-nums">{formatUsd(annualUsdTotal)}</span>}
              </div>
              {annualTaxTotal > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="text-gray-500 w-12 shrink-0">세후(예상)</span>
                  <span className="text-emerald-400 font-bold tabular-nums">{formatCurrency(annualTotal - annualTaxTotal)}</span>
                  {annualUsdTaxTotal > 0 && <span className="text-gray-700">|</span>}
                  {annualUsdTaxTotal > 0 && <span className="text-emerald-400/60 text-[9px] tabular-nums">{formatUsd(annualUsdTotal - annualUsdTaxTotal)}</span>}
                </div>
              )}
              {annualTaxTotal > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="text-gray-500 w-12 shrink-0">과세</span>
                  <span className="text-orange-300/70 font-semibold tabular-nums">{formatCurrency(annualTaxTotal)}</span>
                  {annualUsdTaxTotal > 0 && <span className="text-gray-700">|</span>}
                  {annualUsdTaxTotal > 0 && <span className="text-orange-300/50 text-[9px] tabular-nums">{formatUsd(annualUsdTaxTotal)}</span>}
                </div>
              )}
            </div>
            <div className="flex items-center gap-0.5 self-center">
              <span className="text-gray-500 text-[10px]">과세율</span>
              <input
                type="text"
                inputMode="decimal"
                value={getTaxRate(nonGoldPortfolios[0]?.id)}
                onChange={e => { const v = parseFloat(e.target.value); whenEditable(updatePortfolioDividendTaxRate)(nonGoldPortfolios[0]?.id, isNaN(v) ? 0 : v); }}
                className="w-10 bg-transparent text-orange-300 text-[10px] text-center border-b border-gray-600/50 outline-none"
              />
              <span className="text-gray-500 text-[10px]">%</span>
            </div>
          </div>
        )}
        {activeTab === 'actual' && actualAnnualGrossKrw > 0 && (
          <div className="text-[10px] leading-[1.65] self-center">
            <div className="flex items-center gap-1.5">
              <span className="text-gray-500 w-12 shrink-0">세전합계</span>
              <span className="text-blue-300 font-bold tabular-nums">{formatCurrency(actualAnnualGrossKrw)}</span>
              {actualAnnualGrossUsd > 0 && <span className="text-gray-700">|</span>}
              {actualAnnualGrossUsd > 0 && <span className="text-blue-300/60 text-[9px] tabular-nums">{formatUsd(actualAnnualGrossUsd)}</span>}
            </div>
            {actualAnnualAfterKrw > 0 && (
              <div className="flex items-center gap-1.5">
                <span className="text-gray-500 w-12 shrink-0">세후</span>
                <span className="text-emerald-400 font-bold tabular-nums">{formatCurrency(actualAnnualAfterKrw)}</span>
                {actualAnnualAfterUsd > 0 && <span className="text-gray-700">|</span>}
                {actualAnnualAfterUsd > 0 && <span className="text-emerald-400/60 text-[9px] tabular-nums">{formatUsd(actualAnnualAfterUsd)}</span>}
              </div>
            )}
            {(actualAnnualGrossKrw - actualAnnualAfterKrw) > 0 && (
              <div className="flex items-center gap-1.5">
                <span className="text-gray-500 w-12 shrink-0">과세</span>
                <span className="text-orange-300/70 font-semibold tabular-nums">{formatCurrency(actualAnnualGrossKrw - actualAnnualAfterKrw)}</span>
                {actualAnnualGrossUsd > 0 && <span className="text-gray-700">|</span>}
                {actualAnnualGrossUsd > 0 && <span className="text-orange-300/50 text-[9px] tabular-nums">{formatUsd(actualAnnualGrossUsd - actualAnnualAfterUsd)}</span>}
              </div>
            )}
          </div>
        )}
        {hiddenMonthChips()}
        <div className="ml-auto flex items-center gap-1.5 shrink-0 self-center">
          <DividendLinkBar links={dividendLinks} onChange={setDividendLinks} note={dividendLinksNote} />
          <span className="w-px h-5 bg-gray-700/60 mx-0.5" />
          {activeTab === 'actual' && addPortfolioExtraRow && (
            <button
              onClick={() => whenEditable(addPortfolioExtraRow)(nonGoldPortfolios[0]?.id)}
              title="과거 종목 배당금 행 추가"
              className="w-7 h-7 flex items-center justify-center rounded border border-emerald-700/50 text-emerald-400/80 hover:bg-emerald-900/30 hover:text-emerald-300 hover:border-emerald-600 active:scale-95 transition-all"
            >
              <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="8" y1="3" x2="8" y2="13"/>
                <line x1="3" y1="8" x2="13" y2="8"/>
              </svg>
            </button>
          )}
          {divPhotoKr && updatePortfolioActualDividend && updatePortfolioDividendTaxAmount && (
            <label
              title="분배금 입금 사진(거래내역)"
              aria-label="분배금 입금 사진(거래내역)"
              className={`w-7 h-7 flex items-center justify-center rounded border border-sky-700/50 text-sky-400/80 hover:bg-sky-900/30 hover:text-sky-300 hover:border-sky-600 active:scale-95 transition-all cursor-pointer ${divPhoto?.phase === 'read' ? 'opacity-40 pointer-events-none' : ''}`}
            >
              <Camera className="w-3.5 h-3.5" />
              <input type="file" accept={PASTE_PHOTO_ACCEPT} multiple disabled={divPhoto?.phase === 'read'} onChange={readDivPhotos} className="sr-only" />
            </label>
          )}
          <button
            onClick={handleRefreshAll}
            disabled={loading}
            title={loading ? '조회 중...' : '분배금 최신값 조회·저장됩니다'}
            className="w-7 h-7 flex items-center justify-center rounded border border-gray-600/70 text-gray-400 hover:bg-gray-700/50 hover:text-gray-200 hover:border-gray-500 active:scale-95 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <svg viewBox="0 0 24 24" className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="23 4 23 10 17 10"/>
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
            </svg>
          </button>
        </div>
      </div>
      {divPhotoBox()}

      {/* 월 예상 분배금 탭 */}
      {activeTab === 'expected' && (() => {
        const expectedHasOverseas = expectedRows.some(r => r.isOverseas);
        return (
          <div className="overflow-x-auto">
            {loading && expectedRows.every(r => !r.hasDivData) ? (
              <div className="py-8 text-center text-blue-400 text-xs animate-pulse">분배금 데이터 조회 중...</div>
            ) : expectedRows.length === 0 ? (
              <div className="py-8 text-center text-gray-500 text-xs">주식·ETF 종목이 없습니다.</div>
            ) : (
              <table className="w-full text-[11px] text-center">
                <thead className="bg-[#1e293b] text-gray-400 border-b border-gray-600">
                  <tr>
                    <th className="py-3 px-3 text-left sticky left-0 z-10 bg-[#1e293b] min-w-[130px] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)]">코드</th>
                    {MONTHS.map((m, i) => !isMonthHidden(i) && (
                      <th key={m} colSpan={expectedHasOverseas ? 2 : 1} className="py-2.5 px-1 min-w-[104px] relative">
                        {monthHideStrip(i)}
                        {m}
                      </th>
                    ))}
                    <th colSpan={expectedHasOverseas ? 2 : 1} className="py-2 px-2 min-w-[88px] text-yellow-500 font-bold">연간합계</th>
                  </tr>
                  {expectedHasOverseas && (
                    <tr className="text-[9px] border-b border-gray-700/50">
                      <th className="sticky left-0 z-10 bg-[#1e293b] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)]"></th>
                      {MONTHS.map((m, i) => !isMonthHidden(i) && (
                        <React.Fragment key={m}>
                          <th className="py-1 text-blue-400 font-normal min-w-[62px]">세전</th>
                          <th className="py-1 text-emerald-400 font-normal min-w-[62px]">세후</th>
                        </React.Fragment>
                      ))}
                      <th className="py-1 text-blue-400 font-normal min-w-[62px]">세전</th>
                      <th className="py-1 text-emerald-400 font-normal min-w-[62px]">세후</th>
                    </tr>
                  )}
                </thead>
                <tbody>
                  {expectedRows.map((row) => {
                    const taxRate = getTaxRate(row.portfolioId);
                    return (
                      <tr key={`${row.portfolioId}-${row.code}`} className="border-b border-gray-700/50 hover:bg-gray-800/30">
                        <td className="py-3 px-3 text-left sticky left-0 z-[5] bg-[#0f172a] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)] font-bold text-blue-300">
                          <div className="flex items-center gap-1">
                            <div className="line-clamp-1">{row.name || row.code}</div>
                            {row.cadence && <span className={`shrink-0 px-1 py-0.5 rounded border text-[8px] font-bold leading-none ${row.cadence.cls}`}>{row.cadence.label}</span>}
                          </div>
                          {row.name && <div className="text-gray-500 text-[9px] font-normal">({row.code})</div>}
                        </td>
                        {row.isOverseas && expectedHasOverseas ? (
                          row.monthData.map((d, i) => {
                            if (isMonthHidden(i)) return null;
                            const { afterUsd: afterTaxUsd, after: afterTaxKrw } = divExpectedCellTax(row, d, taxRate, dividendTaxHistory, usdkrw);
                            const isLastCol = i === lastVisibleMonth;
                            return (
                              <React.Fragment key={i}>
                                <td className={`py-0.5 px-1 text-center text-[10px] border-r border-gray-700/20 ${
                                  d.amountUsd > 0
                                    ? d.isActual ? 'text-blue-300 font-bold bg-blue-900/10' : 'text-blue-300/60'
                                    : 'text-gray-700'
                                }`}>
                                  <div className="flex flex-col items-center gap-0">
                                    <DivMeta d={d} isOverseas={true} />
                                    <span>{d.amountUsd > 0 ? formatUsd(d.amountUsd) : loading && !row.hasDivData ? '...' : '-'}</span>
                                    {d.amount > 0 && <span className="text-gray-500 text-[9px]">{formatCurrency(d.amount)}</span>}
                                  </div>
                                </td>
                                <td className={`py-0.5 px-1 text-center text-[10px] ${isLastCol ? '' : 'border-r border-gray-600/40'} ${
                                  afterTaxUsd > 0
                                    ? d.isActual ? 'text-emerald-300 font-bold bg-emerald-900/10' : 'text-emerald-300/70'
                                    : 'text-gray-700'
                                }`}>
                                  <div className="flex flex-col items-center gap-0">
                                    <span>{afterTaxUsd > 0 ? formatUsd(afterTaxUsd) : '-'}</span>
                                    {afterTaxKrw > 0 && <span className="text-gray-500 text-[9px]">{formatCurrency(afterTaxKrw)}</span>}
                                  </div>
                                </td>
                              </React.Fragment>
                            );
                          })
                        ) : (
                          row.monthData.map((d, i) => !isMonthHidden(i) && (
                            <td key={i} colSpan={expectedHasOverseas ? 2 : 1} className={`py-1.5 px-1 text-center text-[10px] ${
                              d.amount > 0
                                ? d.isActual ? 'text-emerald-300 font-bold bg-emerald-900/25' : 'text-blue-300/70'
                                : 'text-gray-700'
                            }`}>
                              <div className="flex flex-col items-center gap-0">
                                <DivMeta d={d} isOverseas={false} />
                                <span>{d.amount > 0 ? formatCurrency(d.amount) : loading && !row.hasDivData ? '...' : '-'}</span>
                                {taxRate > 0 && d.amount > 0 && (() => {
                                  const { tax: taxAmt, after } = divExpectedCellTax(row, d, taxRate, dividendTaxHistory, usdkrw);
                                  return (<>
                                    <span className="text-orange-300/55 text-[9px]">{formatCurrency(taxAmt)}</span>
                                    <span className="text-green-400/60 text-[9px]">{formatCurrency(after)}</span>
                                  </>);
                                })()}
                              </div>
                            </td>
                          ))
                        )}
                        {row.isOverseas && expectedHasOverseas ? (() => {
                          const annualAfterUsd = row.annualUsd * (1 - taxRate / 100);
                          const annualAfterKrw = Math.round(annualAfterUsd * usdkrw);
                          return (
                            <React.Fragment key="annual">
                              <td className={`py-2 px-2 text-center font-bold border-r border-gray-700/20 ${row.annualUsd > 0 ? 'text-yellow-400' : 'text-gray-600'}`}>
                                <div className="flex flex-col items-center gap-0">
                                  <span>{row.annualUsd > 0 ? formatUsd(row.annualUsd) : loading && !row.hasDivData ? '...' : '-'}</span>
                                  {row.annual > 0 && <span className="text-gray-400 text-[9px] font-normal">{formatCurrency(row.annual)}</span>}
                                </div>
                              </td>
                              <td className={`py-2 px-2 text-center font-bold ${annualAfterUsd > 0 ? 'text-emerald-400' : 'text-gray-600'}`}>
                                <div className="flex flex-col items-center gap-0">
                                  <span>{annualAfterUsd > 0 ? formatUsd(annualAfterUsd) : '-'}</span>
                                  {annualAfterKrw > 0 && <span className="text-gray-400 text-[9px] font-normal">{formatCurrency(annualAfterKrw)}</span>}
                                </div>
                              </td>
                            </React.Fragment>
                          );
                        })() : (
                          <td colSpan={expectedHasOverseas ? 2 : 1} className={`py-2 px-2 text-center font-bold ${row.annual > 0 ? 'text-yellow-400' : 'text-gray-600'}`}>
                            <div className="flex flex-col items-center gap-0">
                              <span>{row.annual > 0 ? formatCurrency(row.annual) : loading && !row.hasDivData ? '...' : '-'}</span>
                              {taxRate > 0 && row.annual > 0 && (() => {
                                const tax = row.monthData.reduce((s, d) => s + (divExpectedCellTax(row, d, taxRate, dividendTaxHistory, usdkrw).tax || 0), 0);
                                return (<>
                                  <span className="text-orange-300/55 text-[9px] font-normal">{formatCurrency(tax)}</span>
                                  <span className="text-green-400/70 text-[9px] font-normal">{formatCurrency(row.annual - tax)}</span>
                                </>);
                              })()}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-[#1e293b] border-t-2 border-gray-500">
                  <tr>
                    <td className="py-3 px-3 text-left text-gray-300 font-bold sticky left-0 z-[5] bg-[#1e293b] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)]">합계</td>
                    {expectedHasOverseas ? (
                      MONTHS.map((_, i) => !isMonthHidden(i) && (
                        <React.Fragment key={i}>
                          <td className={`py-2.5 px-1 text-center font-bold text-[10px] border-r border-gray-700/20 ${monthlyUsdTotals[i] > 0 ? 'text-blue-300/70' : 'text-gray-600'}`}>
                            <div className="flex flex-col items-center">
                              {monthlyUsdTotals[i] > 0 && <span>{formatUsd(monthlyUsdTotals[i])}</span>}
                              {monthlyTotals[i] > 0 ? formatCurrency(monthlyTotals[i]) : '-'}
                            </div>
                          </td>
                          <td className={`py-2.5 px-1 text-center font-bold text-[10px] ${i < lastVisibleMonth ? 'border-r border-gray-600/40' : ''} ${(monthlyUsdTotals[i] - monthlyUsdTaxTotals[i]) > 0 ? 'text-emerald-300' : 'text-gray-600'}`}>
                            <div className="flex flex-col items-center">
                              {monthlyUsdTotals[i] > 0 && <span>{formatUsd(monthlyUsdTotals[i] - monthlyUsdTaxTotals[i])}</span>}
                              {monthlyTotals[i] > 0 ? formatCurrency(monthlyTotals[i] - (monthlyTaxTotals[i] || 0)) : '-'}
                            </div>
                          </td>
                        </React.Fragment>
                      ))
                    ) : (
                      monthlyTotals.map((total, i) => !isMonthHidden(i) && (
                        <td key={i} className={`py-2.5 px-1 text-center font-bold text-[10px] ${total > 0 ? 'text-green-300' : 'text-gray-600'}`}>
                          {total > 0 ? formatCurrency(total) : '-'}
                        </td>
                      ))
                    )}
                    {expectedHasOverseas ? (
                      <>
                        <td className="py-2 px-2 text-center font-bold text-blue-300 border-r border-gray-700/20">
                          <div className="flex flex-col items-center">
                            {annualUsdTotal > 0 && <span className="text-[9px] font-normal">{formatUsd(annualUsdTotal)}</span>}
                            {annualTotal > 0 ? formatCurrency(annualTotal) : '-'}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-center font-bold text-emerald-300">
                          <div className="flex flex-col items-center">
                            {annualUsdTotal > 0 && <span className="text-[9px] font-normal">{formatUsd(annualUsdTotal - annualUsdTaxTotal)}</span>}
                            {annualTotal > 0 ? formatCurrency(annualTotal - annualTaxTotal) : '-'}
                          </div>
                        </td>
                      </>
                    ) : (
                      <td className="py-2 px-2 text-center font-bold text-yellow-300">
                        <div className="flex flex-col items-center">
                          {annualUsdTotal > 0 && <span className="text-gray-400 text-[9px] font-normal">{formatUsd(annualUsdTotal)}</span>}
                          {annualTotal > 0 ? formatCurrency(annualTotal) : '-'}
                        </div>
                      </td>
                    )}
                  </tr>
                  {/* 해외계좌는 종목별 분배율(달러·세후·종목 투자금 대비), 국내는 종전 계좌 총원금 기준 1행.
                      ⚠️ 게이트는 `hasOverseas`가 아니라 **종목별 행이 실제로 있는가**다 — hasOverseas로 재면
                      종목별 행이 0개인 상태(배당 데이터 미조회 등)에서 분배율 섹션이 통째로 사라지고
                      각주 설명만 남는다. 국내 계좌는 `expectedStockRates`가 구조적으로 항상 빈 배열이라
                      이 조건만으로 종전 경로가 그대로 유지된다. */}
                  {expectedStockRates.length > 0
                    ? renderStockRateRows(expectedStockRates, expectedHasOverseas)
                    : renderDistRateRow(monthlyTotals, annualTotal, expectedHasOverseas, monthlyUsdTotals, annualUsdTotal)}
                </tfoot>
              </table>
            )}
            {!loading && expectedRows.length > 0 && (
              <div className="px-3 py-1.5 bg-[#0f172a]/60 text-[10px] text-gray-600 border-t border-gray-700/50">
                초록 배경 = {viewYear}년 실제 지급 데이터 &nbsp;·&nbsp; 파란 글씨 = 직전연도 기준 예측 &nbsp;·&nbsp; 날짜 = 배당락-지급일(~ 는 직전연도 기준 추정) &nbsp;·&nbsp; <span className="text-amber-400/70">주황 수량</span> = 실지급액 역산 &nbsp;·&nbsp; <span className="text-sky-300/80">하늘 수량</span> = 공시일(배당락 전 영업일) 보유 &nbsp;·&nbsp; 월 상단 클릭 → 숨기기
                {expectedHasOverseas && <> &nbsp;·&nbsp; <span className="text-teal-400/70">분배율</span> = 종목 세후 분배금 ÷ 그 종목 투자금(달러), 괄호 = 연환산(월×12)</>}
              </div>
            )}
          </div>
        );
      })()}

      {/* 월 입금 내역 탭 */}
      {activeTab === 'actual' && (
        <div className="overflow-x-auto">
          {actualRows.length === 0 && extraActualRows.length === 0 ? (
            <div className="py-8 text-center text-gray-500 text-xs">주식·ETF 종목이 없습니다.</div>
          ) : (
            <table className="w-full text-[11px] text-center">
              <thead className="bg-[#1e293b] text-gray-400 border-b border-gray-600">
                <tr>
                  <th className="py-3 px-3 text-left sticky left-0 z-10 bg-[#1e293b] min-w-[130px] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)]">코드</th>
                  {MONTHS.map((m, i) => !isMonthHidden(i) && (
                    <th key={m} colSpan={actualHasOverseas ? 2 : 1} className="py-2.5 px-1 min-w-[96px] relative">
                      {monthHideStrip(i)}
                      {m}
                    </th>
                  ))}
                  <th colSpan={actualHasOverseas ? 2 : 1} className="py-2 px-2 min-w-[88px] text-emerald-500 font-bold">연간합계</th>
                </tr>
                {actualHasOverseas && (
                  <tr className="text-[9px] border-b border-gray-700/50">
                    <th className="sticky left-0 z-10 bg-[#1e293b] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)]"></th>
                    {MONTHS.map((m, i) => !isMonthHidden(i) && (
                      <React.Fragment key={m}>
                        <th className="py-1 text-blue-400 font-normal min-w-[62px]">세전</th>
                        <th className="py-1 text-emerald-400 font-normal min-w-[62px]">세후</th>
                      </React.Fragment>
                    ))}
                    <th className="py-1 text-blue-400 font-normal min-w-[62px]">세전</th>
                    <th className="py-1 text-emerald-400 font-normal min-w-[62px]">세후</th>
                  </tr>
                )}
              </thead>
              <tbody>
                {actualRows.map((row) => (
                  <tr key={`${row.portfolioId}-${row.code}`} className={`border-b border-gray-700/50 hover:bg-gray-800/30 ${row.isOrphan ? 'bg-rose-950/10' : ''}`}>
                    <td className="py-3 px-3 text-left sticky left-0 z-[5] bg-[#0f172a] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)] font-bold text-blue-300">
                      <div className="flex items-center gap-1">
                        <div className={`line-clamp-1 ${row.isOrphan ? 'text-gray-400' : ''}`}>{row.name || row.code}</div>
                        {row.isOrphan && <span className="shrink-0 px-1 py-0.5 rounded border border-rose-500/40 text-rose-300/80 text-[8px] font-bold leading-none" title="포트폴리오에서 삭제된 종목 — 입력한 분배금 기록은 보존됩니다">삭제됨</span>}
                        {row.cadence && <span className={`shrink-0 px-1 py-0.5 rounded border text-[8px] font-bold leading-none ${row.cadence.cls}`}>{row.cadence.label}</span>}
                        {row.isOrphan && deletePortfolioDividendData && (
                          <button
                            onClick={async () => {
                              const ok = confirmDialog
                                ? await confirmDialog(`'${row.name || row.code}'의 분배금 입력 기록을 영구 삭제할까요?`, '삭제')
                                : true;
                              if (ok) whenEditable(deletePortfolioDividendData)(row.portfolioId, row.code);
                            }}
                            title="이 종목의 분배금 입력 기록 영구 삭제"
                            className="ml-auto shrink-0 text-gray-600 hover:text-red-400 transition-colors text-[10px]"
                          >✕</button>
                        )}
                      </div>
                      {row.name && <div className="text-gray-500 text-[9px] font-normal">({row.code})</div>}
                    </td>
                    {row.monthData.map((d, i) => {
                      if (isMonthHidden(i)) return null;
                      const isEditingQty = editingCell?.portfolioId === row.portfolioId
                        && editingCell?.code === row.code
                        && editingCell?.monthIdx === i
                        && !editingCell?.isExtra
                        && editingCell?.field === 'qty';
                      const isEditingCell = editingCell?.portfolioId === row.portfolioId
                        && editingCell?.code === row.code
                        && editingCell?.monthIdx === i
                        && !editingCell?.isExtra
                        && editingCell?.field !== 'qty';
                      const isEditingAfterTax = isEditingCell && editingCell?.field === 'afterTax';
                      const isLastMonthCol = i === lastVisibleMonth;
                      const qtyNode = isEditingQty ? (
                        <input
                          ref={inputRef}
                          type="text" inputMode="numeric"
                          value={editingCell.value}
                          onChange={e => setEditingCell(prev => ({ ...prev, value: e.target.value }))}
                          onClick={e => e.stopPropagation()}
                          onBlur={handleAfterTaxBlur}
                          onFocus={handleAfterTaxFocus}
                          onKeyDown={handleCellKeyDown}
                          className="w-14 bg-transparent text-amber-300 text-center text-[10px] outline-none border-b border-amber-500/60"
                          placeholder="수량"
                        />
                      ) : ((d.hasManual || d.qtyIsManual) && d.qtyVal > 0) ? (
                        <span
                          onClick={e => e.stopPropagation()}
                          onDoubleClick={e => { e.stopPropagation(); handleQtyDblClick(row, i); }}
                          title="더블클릭하여 수량 수정"
                          className={`text-[9px] leading-tight cursor-pointer hover:underline ${d.qtyIsManual ? 'text-amber-400/80' : 'text-gray-500'}`}
                        >
                          {d.qtyVal.toLocaleString()}주{d.perShare > 0 ? ` × ${row.isOverseas ? formatUsd(d.perShare) : formatCurrency(d.perShare)}` : ''}
                        </span>
                      ) : null;

                      if (row.isOverseas) {
                        return (
                          <React.Fragment key={i}>
                            {/* 세전 열: 계산값 표시만 (읽기전용) */}
                            <td className={`py-0.5 px-1 text-center text-[10px] border-r border-gray-700/20 ${d.hasManual ? 'text-blue-300/70' : 'text-gray-700'}`}>
                              {(d.hasManual || qtyNode) ? (
                                <div className="flex flex-col items-center gap-0">
                                  {qtyNode}
                                  {d.hasManual && <span>{formatUsd(d.grossUsd)}</span>}
                                  {d.hasManual && <span className="text-gray-600 text-[9px]">{formatCurrency(d.grossKrw)}</span>}
                                </div>
                              ) : '-'}
                            </td>
                            {/* 세후 + 과세금 입력 열 */}
                            <td
                              onClick={() => !isEditingCell && handleAfterTaxCellClick(row, i)}
                              className={`py-0.5 px-1 text-center text-[10px] cursor-pointer transition-colors ${
                                isLastMonthCol ? '' : 'border-r border-gray-600/40'
                              } ${
                                isEditingAfterTax ? 'bg-emerald-900/30' :
                                d.hasManual ? 'text-emerald-300 font-bold bg-emerald-900/10 hover:bg-emerald-900/30' :
                                'text-gray-700 hover:bg-gray-700/20'
                              }`}
                            >
                              {isEditingAfterTax ? (
                                <div className="flex flex-col gap-0.5 py-0.5">
                                  <div className="flex items-center gap-0.5 justify-center">
                                    <span className="text-[8px] text-emerald-500/70">세후$</span>
                                    <input
                                      ref={inputRef}
                                      type="text" inputMode="decimal"
                                      value={editingCell.usdValue}
                                      onChange={e => setEditingCell(prev => ({ ...prev, usdValue: e.target.value }))}
                                      onBlur={handleAfterTaxBlur}
                                      onFocus={handleAfterTaxFocus}
                                      onKeyDown={handleCellKeyDown}
                                      className="w-14 bg-transparent text-emerald-300 text-right text-[10px] outline-none border-b border-emerald-500/60"
                                      placeholder="세후 $"
                                    />
                                  </div>
                                  <div className="flex items-center gap-0.5 justify-center">
                                    <span className="text-[8px] text-emerald-500/50">세후₩</span>
                                    <input
                                      ref={krwInputRef}
                                      type="text" inputMode="numeric"
                                      value={editingCell.krwValue}
                                      onChange={e => setEditingCell(prev => ({ ...prev, krwValue: e.target.value }))}
                                      onBlur={handleAfterTaxBlur}
                                      onFocus={handleAfterTaxFocus}
                                      onKeyDown={handleCellKeyDown}
                                      className="w-14 bg-transparent text-emerald-300/80 text-right text-[10px] outline-none border-b border-emerald-500/40"
                                      placeholder="세후 ₩"
                                    />
                                  </div>
                                  <div className="flex items-center gap-0.5 justify-center">
                                    <span className="text-[8px] text-orange-400/70">과세₩</span>
                                    <input
                                      type="text" inputMode="numeric"
                                      value={editingCell.taxKrwValue || ''}
                                      onChange={e => setEditingCell(prev => ({ ...prev, taxKrwValue: e.target.value }))}
                                      onBlur={handleAfterTaxBlur}
                                      onFocus={handleAfterTaxFocus}
                                      onKeyDown={handleCellKeyDown}
                                      className="w-14 bg-transparent text-orange-300 text-right text-[10px] outline-none border-b border-orange-500/40"
                                      placeholder="과세금 ₩"
                                    />
                                  </div>
                                </div>
                              ) : d.hasManual ? (
                                <div className="flex flex-col items-center gap-0">
                                  <span>{formatUsd(d.afterTaxUsd)}</span>
                                  {d.afterTaxKrw > 0 && <span className="text-emerald-300/50 text-[9px]">{formatCurrency(d.afterTaxKrw)}</span>}
                                  {(d.effectiveTaxKrw || 0) > 0 && <span className="text-orange-300/55 text-[9px]">{formatCurrency(d.effectiveTaxKrw)}</span>}
                                </div>
                              ) : '-'}
                            </td>
                          </React.Fragment>
                        );
                      } else {
                        const taxAmt = d.taxAmount != null ? d.taxAmount : 0;
                        const beforeTax = d.amount + taxAmt;
                        return (
                          <td
                            key={i}
                            colSpan={actualHasOverseas ? 2 : 1}
                            onClick={() => !isEditingCell && !isEditingQty && handleKrwCellClick(row, i)}
                            className={`py-0.5 px-0.5 text-center text-[10px] cursor-pointer transition-colors ${
                              isLastMonthCol ? '' : 'border-r border-gray-600/40'
                            } ${
                              isEditingCell ? 'bg-emerald-900/30' :
                              d.hasManual ? 'text-emerald-300 font-bold bg-emerald-900/20 hover:bg-emerald-900/40' :
                              'text-gray-700 hover:bg-gray-700/30'
                            }`}
                          >
                            {isEditingCell ? (
                              <div className="flex flex-col gap-0.5 py-0.5">
                                <div className="flex items-center gap-0.5 justify-center">
                                  <span className="text-[8px] text-emerald-500/70">세후</span>
                                  <input
                                    ref={inputRef}
                                    type="text" inputMode="numeric"
                                    value={editingCell.value}
                                    onChange={e => setEditingCell(prev => ({ ...prev, value: e.target.value }))}
                                    onBlur={handleAfterTaxBlur}
                                    onFocus={handleAfterTaxFocus}
                                    onKeyDown={handleCellKeyDown}
                                    className="w-14 bg-transparent text-emerald-300 text-right text-[10px] outline-none border-b border-emerald-500/60"
                                    placeholder="세후 ₩"
                                  />
                                </div>
                                <div className="flex items-center gap-0.5 justify-center">
                                  <span className="text-[8px] text-orange-400/70">과세</span>
                                  <input
                                    ref={krwInputRef}
                                    type="text" inputMode="numeric"
                                    value={editingCell.taxValue || ''}
                                    onChange={e => setEditingCell(prev => ({ ...prev, taxValue: e.target.value }))}
                                    onBlur={handleAfterTaxBlur}
                                    onFocus={handleAfterTaxFocus}
                                    onKeyDown={handleCellKeyDown}
                                    className="w-14 bg-transparent text-orange-300 text-right text-[10px] outline-none border-b border-orange-500/40"
                                    placeholder="과세금 ₩"
                                    title={'실제 원천징수 세액. 비워 두면 미입력이고, 0을 넣으면 \'비과세 확인\'으로 저장됩니다.\n(평균 과표 조정은 이 값을 근거로 역산합니다)'}
                                  />
                                </div>
                              </div>
                            ) : (d.hasManual || qtyNode) ? (
                              <div className="flex flex-col items-center gap-0">
                                {qtyNode}
                                {/* 과세금이 없는 달(0원·미입력 — 사진에 세금 칸이 비어 있던 입금 포함)은 세전·과세·과표 표시 없이 금액 하나만(사용자 확정 2026-12-03 · 연간합계·통합 뷰와 같은 규칙) */}
                                {d.hasManual && taxAmt > 0 && <span className="text-blue-300/70 text-[9px]">{formatCurrency(beforeTax)}</span>}
                                {d.hasManual && taxAmt > 0 && <span className="text-orange-300/55 text-[9px]">{formatCurrency(taxAmt)}</span>}
                                {d.hasManual && <span>{d.amount > 0 ? formatCurrency(d.amount) : '₩0'}</span>}
                                {/* 실제 과세금 역산 평균 과표 — 과표 계산 탭의 평균 과표와 어긋날 때만 노출.
                                    ⚠️ 여기서는 표시만 하고 적용은 과표 계산 탭에서 한다(사용자 확정). */}
                                {taxAmt > 0 && d.avgAdj && (d.avgAdj.showSuggest || d.avgAdj.applied) && (
                                  <span
                                    className={`text-[9px] leading-tight ${d.avgAdj.showSuggest ? 'text-amber-400' : 'text-amber-300/60'}`}
                                    title={avgAdjTooltip({
                                      // ⚠️ suggest는 null일 수 있다(수량 신뢰 불가) — 적용된 조정만 남은 경우
                                      //    저장값(adj)에서 읽어야 렌더 중 TypeError로 표가 통째로 죽지 않는다.
                                      kind: d.avgAdj.showSuggest ? d.avgAdj.suggest.kind : d.avgAdj.adj?.kind,
                                      value: d.avgAdj.showSuggest ? d.avgAdj.suggest.value : cleanNum(d.avgAdj.adj?.value),
                                      exTaxBase: d.avgAdj.exNum,
                                      taxAmount: d.avgAdj.obs.taxAmount,
                                      qty: d.avgAdj.obs.qty,
                                      exDate: d.avgAdj.adj?.exDate || '',
                                      prevAvg: d.avgAdj.avgNum,
                                      applied: !d.avgAdj.showSuggest,
                                      at: d.avgAdj.adj?.at,
                                      qtySource: d.avgAdj.showSuggest
                                        ? (d.avgAdj.obs.qtyIsManual ? 'manual' : 'derived')
                                        : d.avgAdj.adj?.qtySource,
                                    }) + (d.srcCount > 1 ? '\n\n※ 이 셀은 2건 이상이 합산된 값입니다 — 조정은 지배 소스의 배당락월 기준입니다.' : '')
                                      + '\n\n적용은 [과표 계산] 탭에서 합니다.'}
                                  >
                                    {d.avgAdj.showSuggest ? '⚑ 과표 ' : '⚑ 조정 '}
                                    {d.avgAdj.showSuggest && d.avgAdj.suggest.kind === 'lowerBound' ? '≥' : ''}
                                    {(d.avgAdj.showSuggest ? d.avgAdj.suggest.value : cleanNum(d.avgAdj.adj?.value)).toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span>-</span>
                            )}
                          </td>
                        );
                      }
                    })}
                    {row.isOverseas ? (
                      <React.Fragment key="annual">
                        <td className={`py-2 px-2 text-center font-bold border-r border-gray-700/20 ${row.annual > 0 ? 'text-blue-400' : 'text-gray-600'}`}>
                          <div className="flex flex-col items-center gap-0">
                            {row.annualUsd > 0 && <span className="text-[9px] font-normal">{formatUsd(row.annualUsd)}</span>}
                            <span>{row.annual > 0 ? formatCurrency(row.annual) : '-'}</span>
                          </div>
                        </td>
                        <td className={`py-2 px-2 text-center font-bold ${row.annualAfterKrw > 0 ? 'text-emerald-400' : 'text-gray-600'}`}>
                          <div className="flex flex-col items-center gap-0">
                            {row.annualAfterUsd > 0 && <span className="text-[9px] font-normal">{formatUsd(row.annualAfterUsd)}</span>}
                            <span>{row.annualAfterKrw > 0 ? formatCurrency(row.annualAfterKrw) : '-'}</span>
                          </div>
                        </td>
                      </React.Fragment>
                    ) : (
                      <td colSpan={actualHasOverseas ? 2 : 1} className={`py-2 px-2 text-center font-bold ${row.annual > 0 ? 'text-emerald-400' : 'text-gray-600'}`}>
                        <div className="flex flex-col items-center gap-0">
                          {(() => {
                            const annualTax = row.monthData.reduce((s, d) => s + (d.taxAmount || 0), 0);
                            const annualAfter = row.annual; // row.annual = 세후 합계
                            const annualBefore = annualAfter + annualTax;
                            if (annualBefore <= 0) return <span className="text-gray-600">-</span>;
                            return (<>
                              {annualBefore > annualAfter && <span className="text-blue-300/70 text-[9px] font-normal">{formatCurrency(annualBefore)}</span>}
                              {annualTax > 0 && <span className="text-orange-300/55 text-[9px] font-normal">{formatCurrency(annualTax)}</span>}
                              <span>{formatCurrency(annualAfter)}</span>
                            </>);
                          })()}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
                {/* 수동 추가 행 */}
                {extraActualRows.map((row) => {
                  return (
                    <tr key={`extra-${row.portfolioId}-${row.rowId}`} className="border-b border-gray-700/40 hover:bg-gray-800/30 bg-gray-900/10">
                      <td className="py-2 px-2 text-left sticky left-0 z-[5] bg-[#0a1120] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)]">
                        <div className="flex items-start gap-1">
                          <div className="flex-1 min-w-0">
                            <input
                              type="text"
                              value={row.code}
                              onChange={e => whenEditable(updatePortfolioExtraRowCode)(row.portfolioId, row.rowId, e.target.value)}
                              onBlur={e => handleExtraRowCodeBlur(row.portfolioId, row.rowId, e.target.value, row.isOverseas)}
                              placeholder="코드/종목명"
                              className="w-full bg-transparent text-blue-300/80 text-[10px] border-b border-gray-700/40 outline-none placeholder-gray-700"
                            />
                            {row.name && <div className="text-gray-400 text-[9px] mt-0.5 line-clamp-1">{row.name}</div>}
                          </div>
                          <button
                            onClick={() => whenEditable(deletePortfolioExtraRow)(row.portfolioId, row.rowId)}
                            className="text-gray-600 hover:text-red-400 transition-colors text-[10px] shrink-0 mt-0.5"
                            title="행 삭제"
                          >✕</button>
                        </div>
                      </td>
                      {row.monthData.map((d, i) => {
                        if (isMonthHidden(i)) return null;
                        const isEditingCell = editingCell?.isExtra && editingCell?.rowId === row.rowId && editingCell?.monthIdx === i;
                        const isEditingAfterTax = isEditingCell && editingCell?.field === 'afterTax';
                        const isEditingKrw = isEditingCell && editingCell?.field === 'krw';
                        const isLastMonthCol = i === lastVisibleMonth;

                        if (row.isOverseas) {
                          return (
                            <React.Fragment key={i}>
                              <td className="py-0.5 px-1 text-center text-[10px] text-gray-700 border-r border-gray-700/20">-</td>
                              <td
                                onClick={() => !isEditingCell && handleExtraOverseasCellClick(row, i)}
                                className={`py-0.5 px-1 text-center text-[10px] cursor-pointer transition-colors ${isLastMonthCol ? '' : 'border-r border-gray-600/40'} ${
                                  isEditingAfterTax ? 'bg-emerald-900/30' :
                                  d.afterTaxUsd > 0 || d.afterTaxKrw > 0 ? 'text-emerald-300 font-bold bg-emerald-900/10 hover:bg-emerald-900/30' :
                                  'text-gray-700 hover:bg-gray-700/20'
                                }`}
                              >
                                {isEditingAfterTax ? (
                                  <div className="flex flex-col gap-0.5 py-0.5">
                                    <div className="flex items-center gap-0.5 justify-center">
                                      <span className="text-[8px] text-gray-500">$</span>
                                      <input
                                        ref={inputRef}
                                        type="text" inputMode="decimal"
                                        value={editingCell.usdValue}
                                        onChange={e => setEditingCell(prev => ({ ...prev, usdValue: e.target.value }))}
                                        onBlur={handleAfterTaxBlur}
                                        onFocus={handleAfterTaxFocus}
                                        onKeyDown={handleCellKeyDown}
                                        className="w-14 bg-transparent text-emerald-300 text-right text-[10px] outline-none border-b border-emerald-500/60"
                                        placeholder="세후 $"
                                      />
                                    </div>
                                    <div className="flex items-center gap-0.5 justify-center">
                                      <span className="text-[8px] text-gray-500">₩</span>
                                      <input
                                        ref={krwInputRef}
                                        type="text" inputMode="numeric"
                                        value={editingCell.krwValue}
                                        onChange={e => setEditingCell(prev => ({ ...prev, krwValue: e.target.value }))}
                                        onBlur={handleAfterTaxBlur}
                                        onFocus={handleAfterTaxFocus}
                                        onKeyDown={handleCellKeyDown}
                                        className="w-14 bg-transparent text-emerald-300/80 text-right text-[10px] outline-none border-b border-emerald-500/40"
                                        placeholder="세후 ₩"
                                      />
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex flex-col items-center gap-0">
                                    <span>{d.afterTaxUsd > 0 ? formatUsd(d.afterTaxUsd) : '-'}</span>
                                    {d.afterTaxKrw > 0 && <span className="text-gray-500 text-[9px]">{formatCurrency(d.afterTaxKrw)}</span>}
                                  </div>
                                )}
                              </td>
                            </React.Fragment>
                          );
                        } else {
                          const grossKrw = d.afterTaxKrw + (d.taxKrw || 0);
                          return (
                            <td
                              key={i}
                              colSpan={actualHasOverseas ? 2 : 1}
                              onClick={() => !isEditingCell && handleExtraKrwCellClick(row, i)}
                              className={`py-0.5 px-0.5 text-center text-[10px] cursor-pointer transition-colors ${isLastMonthCol ? '' : 'border-r border-gray-600/40'} ${
                                isEditingKrw ? 'bg-emerald-900/30' :
                                d.afterTaxKrw > 0 ? 'text-emerald-300 font-bold bg-emerald-900/20 hover:bg-emerald-900/40' :
                                'text-gray-700 hover:bg-gray-700/30'
                              }`}
                            >
                              {isEditingKrw ? (
                                <div className="flex flex-col gap-0.5 py-0.5">
                                  <div className="flex items-center gap-0.5 justify-center">
                                    <span className="text-[8px] text-emerald-500/70">세후</span>
                                    <input
                                      ref={inputRef}
                                      type="text" inputMode="numeric"
                                      value={editingCell.value}
                                      onChange={e => setEditingCell(prev => ({ ...prev, value: e.target.value }))}
                                      onBlur={handleAfterTaxBlur}
                                      onFocus={handleAfterTaxFocus}
                                      onKeyDown={handleCellKeyDown}
                                      className="w-14 bg-transparent text-emerald-300 text-right text-[10px] outline-none border-b border-emerald-500/60"
                                      placeholder="세후 ₩"
                                    />
                                  </div>
                                  <div className="flex items-center gap-0.5 justify-center">
                                    <span className="text-[8px] text-orange-400/70">과세</span>
                                    <input
                                      type="text" inputMode="numeric"
                                      value={editingCell.taxValue || ''}
                                      onChange={e => setEditingCell(prev => ({ ...prev, taxValue: e.target.value }))}
                                      onBlur={handleAfterTaxBlur}
                                      onFocus={handleAfterTaxFocus}
                                      onKeyDown={handleCellKeyDown}
                                      className="w-14 bg-transparent text-orange-300 text-right text-[10px] outline-none border-b border-orange-500/40"
                                      placeholder="과세금 ₩"
                                    />
                                  </div>
                                </div>
                              ) : (
                                <div className="flex flex-col items-center gap-0">
                                  {grossKrw > d.afterTaxKrw && <span className="text-blue-300/70 text-[9px]">{formatCurrency(grossKrw)}</span>}
                                  {d.taxKrw > 0 && <span className="text-orange-300/55 text-[9px]">{formatCurrency(d.taxKrw)}</span>}
                                  <span>{d.afterTaxKrw > 0 ? formatCurrency(d.afterTaxKrw) : '-'}</span>
                                </div>
                              )}
                            </td>
                          );
                        }
                      })}
                      {row.isOverseas ? (
                        <React.Fragment key="annual">
                          <td className="py-2 px-2 text-center font-bold text-gray-600 border-r border-gray-700/20">-</td>
                          <td className={`py-2 px-2 text-center font-bold ${row.annualAfterKrw > 0 ? 'text-emerald-400' : 'text-gray-600'}`}>
                            <div className="flex flex-col items-center gap-0">
                              {row.annualAfterUsd > 0 && <span className="text-[9px] font-normal">{formatUsd(row.annualAfterUsd)}</span>}
                              <span>{row.annualAfterKrw > 0 ? formatCurrency(row.annualAfterKrw) : '-'}</span>
                            </div>
                          </td>
                        </React.Fragment>
                      ) : (
                        <td colSpan={actualHasOverseas ? 2 : 1} className={`py-2 px-2 text-center font-bold ${row.annualAfterKrw > 0 ? 'text-emerald-400' : 'text-gray-600'}`}>
                          {row.annualAfterKrw > 0 ? (
                            <div className="flex flex-col items-center gap-0">
                              {(row.annualAfterKrw + (row.annualTaxKrw || 0)) > row.annualAfterKrw && (
                                <span className="text-blue-300/70 text-[9px] font-normal">{formatCurrency(row.annualAfterKrw + row.annualTaxKrw)}</span>
                              )}
                              {(row.annualTaxKrw || 0) > 0 && (
                                <span className="text-orange-300/55 text-[9px] font-normal">{formatCurrency(row.annualTaxKrw)}</span>
                              )}
                              <span>{formatCurrency(row.annualAfterKrw)}</span>
                            </div>
                          ) : '-'}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-[#1e293b] border-t-2 border-gray-500">
                <tr>
                  <td className="py-3 px-3 text-left text-gray-300 font-bold sticky left-0 z-[5] bg-[#1e293b] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)]">합계</td>
                  {actualHasOverseas ? (
                    MONTHS.map((_, i) => !isMonthHidden(i) && (
                      <React.Fragment key={i}>
                        <td className={`py-2.5 px-1 text-center font-bold text-[10px] border-r border-gray-700/20 ${actualMonthlyGrossKrw[i] > 0 ? 'text-blue-300/70' : 'text-gray-600'}`}>
                          <div className="flex flex-col items-center">
                            {actualMonthlyGrossUsd[i] > 0 && <span className="text-[9px]">{formatUsd(actualMonthlyGrossUsd[i])}</span>}
                            {actualMonthlyGrossKrw[i] > 0 ? formatCurrency(actualMonthlyGrossKrw[i]) : '-'}
                          </div>
                        </td>
                        <td className={`py-2.5 px-1 text-center font-bold text-[10px] ${i < lastVisibleMonth ? 'border-r border-gray-600/40' : ''} ${actualMonthlyAfterKrw[i] > 0 ? 'text-emerald-300' : 'text-gray-600'}`}>
                          <div className="flex flex-col items-center">
                            {actualMonthlyAfterUsd[i] > 0 && <span className="text-[9px]">{formatUsd(actualMonthlyAfterUsd[i])}</span>}
                            {actualMonthlyAfterKrw[i] > 0 ? formatCurrency(actualMonthlyAfterKrw[i]) : '-'}
                          </div>
                        </td>
                      </React.Fragment>
                    ))
                  ) : (
                    actualMonthlyGrossKrw.map((total, i) => !isMonthHidden(i) && (
                      <td key={i} className={`py-2.5 px-1 text-center font-bold text-[10px] ${total > 0 ? 'text-emerald-300' : 'text-gray-600'}`}>
                        {total > 0 ? formatCurrency(total) : '-'}
                      </td>
                    ))
                  )}
                  {actualHasOverseas ? (
                    <>
                      <td className="py-2 px-2 text-center font-bold text-blue-300 border-r border-gray-700/20">
                        <div className="flex flex-col items-center">
                          {actualAnnualGrossUsd > 0 && <span className="text-[9px] font-normal">{formatUsd(actualAnnualGrossUsd)}</span>}
                          {actualAnnualGrossKrw > 0 ? formatCurrency(actualAnnualGrossKrw) : '-'}
                        </div>
                      </td>
                      <td className="py-2 px-2 text-center font-bold text-emerald-300">
                        <div className="flex flex-col items-center">
                          {actualAnnualAfterUsd > 0 && <span className="text-[9px] font-normal">{formatUsd(actualAnnualAfterUsd)}</span>}
                          {actualAnnualAfterKrw > 0 ? formatCurrency(actualAnnualAfterKrw) : '-'}
                        </div>
                      </td>
                    </>
                  ) : (
                    <td className="py-2 px-2 text-center font-bold text-emerald-300">
                      {actualAnnualGrossKrw > 0 ? formatCurrency(actualAnnualGrossKrw) : '-'}
                    </td>
                  )}
                </tr>
                {/* 해외계좌는 종목별 분배율(달러·세후·종목 투자금 대비), 국내는 종전 계좌 총원금 기준 1행.
                    ⚠️ 게이트는 `actualHasOverseas`가 아니라 **종목별 행이 실제로 있는가**다 —
                    `actualHasOverseas`는 `extraActualRows`(수동 추가 행)까지 포함해 판정하는데
                    `actualStockRates`는 `actualRows`만 보므로, '보유 종목 0 + 수동 행만' 계좌에서
                    분배율 섹션이 통째로 사라지고 각주 설명만 남는다(적대적 리뷰 확정 결함).
                    빈 배열이면 종전 계좌 기준 행으로 폴백해 수동 행의 분배금도 분모를 얻는다. */}
                {actualStockRates.length > 0
                  ? renderStockRateRows(actualStockRates, actualHasOverseas)
                  : renderDistRateRow(actualMonthlyGrossKrw, actualAnnualGrossKrw, actualHasOverseas, actualMonthlyGrossUsd, actualAnnualGrossUsd)}
                {!actualHasOverseas && actualAnnualTaxTotal > 0 && (<>
                  <tr className="text-orange-300/60">
                    <td className="py-1 px-3 text-left text-[10px] sticky left-0 z-[5] bg-[#1e293b] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)]">
                      과세합계
                    </td>
                    {actualMonthlyTaxTotals.map((tax, i) => !isMonthHidden(i) && (
                      <td key={i} className="py-1 px-1 text-center text-[9px]">
                        {tax > 0 ? formatCurrency(tax) : '-'}
                      </td>
                    ))}
                    <td className="py-1 px-2 text-center text-[10px]">{formatCurrency(actualAnnualTaxTotal)}</td>
                  </tr>
                  <tr className="text-green-400/70">
                    <td className="py-1 px-3 text-left text-[10px] sticky left-0 z-[5] bg-[#1e293b] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)]">실 수령(세후)</td>
                    {actualMonthlyGrossKrw.map((total, i) => !isMonthHidden(i) && (
                      <td key={i} className="py-1 px-1 text-center text-[9px]">
                        {total > 0 ? formatCurrency(total - (actualMonthlyTaxTotals[i] || 0)) : '-'}
                      </td>
                    ))}
                    <td className="py-1 px-2 text-center text-[10px] font-bold">
                      {formatCurrency(actualAnnualGrossKrw - actualAnnualTaxTotal)}
                    </td>
                  </tr>
                </>)}
                {actualHasOverseas && actualAnnualOverseasTaxKrw > 0 && (
                  <tr className="text-orange-300/60">
                    <td className="py-1 px-3 text-left text-[10px] sticky left-0 z-[5] bg-[#1e293b] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)]">과세합계</td>
                    {actualMonthlyOverseasTaxKrw.map((tax, i) => !isMonthHidden(i) && (
                      <React.Fragment key={i}>
                        <td className="py-1 px-1 text-center text-[9px] text-gray-700">-</td>
                        <td className="py-1 px-1 text-center text-[9px]">{tax > 0 ? formatCurrency(tax) : '-'}</td>
                      </React.Fragment>
                    ))}
                    <td className="py-1 px-2 text-center text-[10px] text-gray-700">-</td>
                    <td className="py-1 px-2 text-center text-[10px]">{formatCurrency(actualAnnualOverseasTaxKrw)}</td>
                  </tr>
                )}
              </tfoot>
            </table>
          )}
          <div className="px-3 py-1.5 bg-[#0f172a]/60 text-[10px] text-gray-600 border-t border-gray-700/50">
            셀 클릭 → 실제 입금액 직접 입력 (Enter 저장 · Esc 취소) &nbsp;·&nbsp; 초록 = 직접 입력 &nbsp;·&nbsp; 파란 = 예상값 &nbsp;·&nbsp; 수량 = (세후+과세)÷주당분배금 계산값, <span className="text-amber-400/80">더블클릭 시 직접 수정</span> &nbsp;·&nbsp; 월 상단 클릭 → 숨기기
            {actualHasOverseas && <> &nbsp;·&nbsp; <span className="text-teal-400/70">분배율</span> = 종목 세후 분배금 ÷ 그 종목 투자금(달러), 괄호 = 연환산(월×12)</>}
          </div>
        </div>
      )}
      {activeTab === 'tax' && TAX_CALC_TYPES.includes(nonGoldPortfolios[0]?.accountType) && updateTaxBasePurchases && (
        <ErrorBoundary label="과표 계산">
          <KrEtfTaxMatrix
            portfolio={nonGoldPortfolios[0]}
            year={viewYear}
            updateTaxBaseEvents={whenEditable(updateTaxBaseEvents)}
            updateTaxBasePurchases={whenEditable(updateTaxBasePurchases)}
            updateTaxBaseSales={whenEditable(updateTaxBaseSales)}
            updateTaxBaseExPrice={whenEditable(updateTaxBaseExPrice)}
            updateTaxBaseAvgPrice={whenEditable(updateTaxBaseAvgPrice)}
            updateTaxBaseAvgAdj={whenEditable(updateTaxBaseAvgAdj)}
            onToggleTaxMonth={onToggleTaxMonth}
            updatePortfolioDividendTaxAmount={whenEditable(updatePortfolioDividendTaxAmount)}
            deletePortfolioTaxData={whenEditable(deletePortfolioTaxData)}
            confirmDialog={confirmDialog}
            notify={notify || (() => {})}
            aiPhoto={aiPhoto}
          />
        </ErrorBoundary>
      )}
      {activeTab === 'trade' && tradeTabOn && (
        <ErrorBoundary label="매매 계산">
          <OverseasTradeLedger portfolio={nonGoldPortfolios[0]} />
        </ErrorBoundary>
      )}
    </div>
  );
}
