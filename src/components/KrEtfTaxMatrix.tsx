// @ts-nocheck
import React, { useMemo, useState, useRef, useCallback } from 'react';
import { Plus, Trash2, ChevronDown, ChevronRight, RotateCcw, ExternalLink, Eye, ClipboardPaste, Camera, Share2, X } from 'lucide-react';
import { generateId, cleanNum, formatCurrency, formatPercent, resolveHoldings, buildHeldNameMap } from '../utils';
import { getTodayKST } from '../hooks/useMarketCalendar';
import {
  getKrEtfStocks,
  getCodeTaxBase,
  safeNum,
  computeMonthlyAvgForGrid,
  computeMonthlyQtyForGrid,
  computeSellTaxRow,
  computeSellRealized,
  buildLofoLotSeries,
  compareTaxEvents,
  resolveAvgBuyPrice,
  isKrCode,
  resolveActualTaxObservation,
  avgTaxBaseAdjNeeded,
  avgAdjTooltip,
  buildAvgTaxAnchors,
  monthEndOfYm,
  exCutOf,
} from '../krEtfTaxHelpers';
import { taxRowMonth, groupTaxRowsByMonth, taxMonthOpen, showTaxMonthHeads, taxMonthLabel, taxMonthSummary } from '../taxCalcMonths';
import { parseTaxCalcPaste, planTaxCalcPaste, applyTaxCalcPaste, pasteCounts, buildPastePrompt, mergePastePhotos, photoShareData, PASTE_PHOTO_MAX, PASTE_PHOTO_ACCEPT, photoBudget, photoFitSize, PHOTO_TRIES, photoReadInit, photoReadStep, photoErrorText, photoOutcome } from '../taxCalcPaste';
import { taxExFills, pasteMore, pastePick } from '../taxCalcPaste';
import { TaxAskRow } from './PhotoExtraResult';
import TaxPhotoJobs from './TaxPhotoJobs';
import { loadOcrEngine, ocrFile } from '../screenOcr';
import { ocrTaxRead } from '../tradeOcr';
import { splitByStock } from '../taxPhotoJob';
const FUNETF_ORIGIN = 'https://www.funetf.co.kr';

function tickerToIsin(ticker) {
  const base = 'KR7' + ticker.toUpperCase() + '00';
  const digits = [];
  for (const c of base) {
    if (c >= '0' && c <= '9') digits.push(parseInt(c, 10));
    else if (c >= 'A' && c <= 'Z') { const v = c.charCodeAt(0) - 65 + 10; digits.push(Math.floor(v / 10), v % 10); }
  }
  digits.push(0);
  let sum = 0;
  const len = digits.length;
  for (let i = len - 1; i >= 0; i--) {
    let d = digits[i];
    if ((len - i) % 2 === 0) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return base + String((10 - (sum % 10)) % 10);
}

const funetfEtfUrl = (code) => `${FUNETF_ORIGIN}/product/etf/view/${tickerToIsin(code)}`;

const MONTHS = ['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월'];
const CURRENT_YEAR = new Date().getFullYear().toString();

const numInputCls = 'w-full bg-gray-900 border border-gray-700 focus:border-amber-500 rounded px-1 py-0.5 text-[10px] text-gray-100 outline-none tabular-nums text-right';
const exInputCls = 'w-full bg-gray-900/60 border border-gray-700 focus:border-amber-500 rounded px-1 py-0.5 text-[10px] text-amber-300 outline-none tabular-nums text-right';
const avgInputCls = 'w-full bg-gray-900/60 border border-gray-700 focus:border-sky-400 rounded px-1 py-0.5 text-[10px] text-sky-200 outline-none tabular-nums text-right';

// 평균단가(구매단가)를 어디서 가져왔는지 — 툴팁 표기용 (resolveAvgBuyPrice의 source와 1:1)
const AVG_SRC_LABEL = {
  portfolio: '포트폴리오 테이블 구매단가 (투자금액 ÷ 보유수량)',
  item: '종목의 구매단가 필드 (해외·붙여넣기 임포트)',
  events: '계산기 매수 이벤트 평균 매입단가 (포트폴리오에 수량·투자금액이 없어 폴백)',
  unreliable: '매입단가가 비어 있는 매수 행이 있어 계산기 매수 평균을 신뢰할 수 없음',
  none: '',
};
// 헤더에 상시 노출하는 짧은 출처 라벨 — 툴팁에만 두면 호버하지 않는 사용자는 화면에 없는 값으로
// 판정이 내려진 사실을 알 수 없다(특히 'item' 폴백은 포트폴리오 표의 구매단가와 다를 수 있다).
const AVG_SRC_SHORT = { portfolio: '포트폴리오 구매단가', item: '임포트 매입단가', events: '계산기 매수 평균', unreliable: '', none: '' };
// 실현손익 기준단가의 출처 — resolveBasis의 source와 1:1. 'lofo'가 정상 경로이고 나머지는 폴백이라
// 셀에 * 를 붙여 "이 행은 최저가 매칭이 아니라 평균단가로 계산됐다"를 알린다.
const BASIS_SRC_LABEL = {
  lofo: '최저가 우선 매칭 — 매도 시점까지 남아 있는 매수분 중 가장 싼 것부터 배정',
  running: '계산기 매수 이벤트의 매도 시점 러닝 평균 매입단가 — 최저가 매칭이 불가해 폴백',
  portfolio: '포트폴리오 테이블 구매단가 (투자금액 ÷ 보유수량) — 최저가 매칭·러닝 평균이 없어 폴백',
  item: '종목의 구매단가 필드 (해외·붙여넣기 임포트) — 최저가 매칭·러닝 평균이 없어 폴백',
  events: '계산기 매수 이벤트 평균 매입단가 — 최저가 매칭·러닝 평균이 없어 폴백',
};
const BASIS_SRC_SHORT = { lofo: '최저가 우선', running: '러닝 평균', portfolio: '포트폴리오 구매단가', item: '임포트 매입단가', events: '계산기 매수 평균' };
// 포트폴리오 구매단가와 계산기 매수 평균이 이만큼 벌어지면 경고 — 매도를 포트폴리오 표에
// 반영할 때 보유수량만 줄이고 투자금액을 그대로 두면 구매단가가 폭등한다.
const AVG_BUY_MISMATCH_RATIO = 0.05;

// 이벤트 일자 형식. ⚠️ 인라인 정규식 리터럴을 다시 복제하지 말 것 — 신규 필터를 손으로 베끼다
// 백슬래시가 소실된 채 복제돼(빌드는 통과한다) 날짜 매칭이 전부 실패하고 매도 요약이
// 통째로 죽은 이력이 있다. g 플래그가 없으므로 lastIndex 상태가 없어 인스턴스 공유가 안전하다.
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const fmtTaxBase = (v) => {
  const n = safeNum(v);
  if (!n) return '0.00';
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const PASTE_PLACEHOLDER = [
  '쓰시는 AI가 사진을 옮겨 준 글을 붙여넣으세요. 예)',
  '2026-11-23 매수 5주 6,960원',
  '2026-11-24 매도 50주 7,490원 과표 1,234.56',
  '2026-11-24 과표 1,234.56   ← 과표기준가만 (그날 행의 빈칸을 채움)',
  '11.17 매수 7,100 30 7,090   ← 미래에셋 표 그대로(주문단가 체결수량 평균체결가)도 됩니다',
].join('\n');
const PASTE_STATUS = {
  add: { label: '추가', cls: 'text-emerald-400' },
  fill: { label: '빈칸 채움', cls: 'text-sky-300' },
  same: { label: '이미 있음', cls: 'text-gray-500' },
  grow: { label: '빠진 줄 더함', cls: 'text-emerald-400' },
  ask: { label: '수량 다름', cls: 'text-amber-300' },
};
const fmtPastePrice = (v) => (safeNum(v) > 0 ? safeNum(v).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '-');

// 사진으로 넣기 — 고른 사진을 기기에서 JPEG로 줄인다(서버 요청 크기 안에 들게, 글자는 읽히게). 저장하지 않는다.
const loadPhotoImage = (file) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => resolve({ img, url });
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
  img.src = url;
});
const photoToJpegB64 = (img, w, h, q) => new Promise((resolve, reject) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (!g) { reject(new Error('decode')); return; }
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, w, h);
  g.drawImage(img, 0, 0, w, h);
  const fromUrl = () => { try { resolve(String(c.toDataURL('image/jpeg', q)).split(',')[1] || ''); } catch { reject(new Error('decode')); } };
  if (!c.toBlob) { fromUrl(); return; }
  c.toBlob((blob) => {
    if (!blob) { fromUrl(); return; }
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || '').split(',')[1] || '');
    fr.onerror = () => reject(new Error('decode'));
    fr.readAsDataURL(blob);
  }, 'image/jpeg', q);
});
async function shrinkPhoto(file, budget) {
  const { img, url } = await loadPhotoImage(file);
  try {
    for (const t of PHOTO_TRIES) {
      const { w, h } = photoFitSize(img.naturalWidth, img.naturalHeight, t.scale);
      const b64 = await photoToJpegB64(img, w, h, t.q);
      if (b64 && b64.length <= budget) return b64;
    }
    throw new Error('big');
  } finally {
    URL.revokeObjectURL(url);
  }
}

// 최저가 우선 매칭으로 그 매도에 배정된 매수 로트를 사람이 읽는 줄로. 툴팁 전용(셀 폭 128px에
// 다 넣을 수 없다). ⚠️ 배정 내역은 이 기능의 근거 그 자체라 화면 어딘가에 반드시 노출해야 한다 —
// 기준단가 숫자 하나만 보이면 "왜 7,227원인가"를 사용자가 추적할 수 없다.
const lotsDetailText = (lots) => (lots || [])
  .map(l => `  ${l.date} · ${l.qty.toLocaleString()}주 × ${fmtTaxBase(l.price)}원 = ${formatCurrency(Math.round(l.qty * l.price))}`)
  .join('\n');

// 과표 이력에 실제 입력값이 있는지 (삭제된 종목의 '삭제됨' 유령 행 트리거용)
const taxBaseHasData = (rec) => !!rec && (
  (rec.events && rec.events.length > 0) ||
  (rec.purchases && rec.purchases.length > 0) ||
  (rec.sales && rec.sales.length > 0) ||
  (rec.exTaxBase && Object.keys(rec.exTaxBase).length > 0) ||
  (rec.avgTaxBase && Object.keys(rec.avgTaxBase).length > 0) ||
  (rec.avgTaxBaseAdj && Object.keys(rec.avgTaxBaseAdj).length > 0)
);

// 과표 계산기 종목 = 국내 ETF + 삭제됐지만 과표 이력이 남은 코드(유령 행). PC 계산기와 휴대폰 분배금 「과표」가 함께 쓴다.
export function taxCalcStocks(portfolio) {
  const base = getKrEtfStocks(portfolio);
  const inPortfolio = new Set(base.map(s => String(s.code)));
  const nameMap = buildHeldNameMap(portfolio); // 삭제된 종목명은 보유 스냅샷에서 복원
  const orphans = Object.entries(portfolio?.taxBaseHistory || {})
    .filter(([code, rec]) => isKrCode(code) && !inPortfolio.has(String(code)) && taxBaseHasData(rec))
    .map(([code]) => ({ code, name: nameMap[code] || '', quantity: 0, type: 'stock', __orphan: true }));
  return [...base, ...orphans];
}

// 자산검증 스냅샷에서 전일 수량 조회 — 새 매매 행의 전일 수량(PC 계산기·휴대폰 행 넣기 공용)
export function taxPrevQty(portfolio, date, stockCode) {
    if (!ISO_DATE.test(date)) return 0;
    const d = new Date(date);
    d.setDate(d.getDate() - 1);
    const prevDate = d.toISOString().slice(0, 10);
    const { items } = resolveHoldings(portfolio, prevDate);
    const item = (items || []).find(i => i.code === stockCode);
    return item ? safeNum(item.quantity) : 0;
}

// 계산기 종목 행(월별 배당 과표·평균 과표·예상 과세 · 매매 행 러닝 평균 · 매수·매도 요약) — PC 계산기와 휴대폰 분배금 「과표」의 단일 소스.
// ⚠️ 휴대폰에서 같은 값을 따로 계산하지 말 것(src/mobileDividend.ts 머리말). 본문 들여쓰기는 옮기기 전 그대로(검증 가드가 글자로 본다).
export function buildTaxStockRows(portfolio, krStocks, monthYms) {
  // 이벤트 목록에서 날짜순 정렬 + 누적 평균 과표(runningAvg) + 누적 평균 매입단가(runningBuyAvg) 계산.
  // ⚠️ runningBuyAvg는 **매도 실현손익의 기준단가**다. 별도 함수(computeRunningAvgPurchaseSnapshots)를
  //    쓰지 않고 이 루프에서 함께 뽑는 이유: 그 함수는 change===0 행을 제외하는데 여기는 유지하므로
  //    인덱스 조인이 한 칸씩 밀린다(그 함수는 현재 호출부 0건 · 검증 0건).
  // ⚠️ 이동평균법 — **매도는 평균단가를 바꾸지 않고 수량만 줄인다**(매수만 가중평균 갱신).
  // ⚠️ anchors(실제 과세금 역산 앵커)는 **행을 만들지 않고 러닝 평균만 갱신**한다 — 이 함수의
  //    반환값은 계산기 표의 '행'이라 앵커를 push하면 사용자가 입력한 적 없는 매매 행이 생긴다.
  //    computeRunningAvgSnapshots(시계열)와 목적이 달라 구현이 갈리는 것은 기존 설계 그대로다.
  const buildSortedEventsWithAvg = (events, anchors) => {
    const valid = (events || [])
      .filter(e => ISO_DATE.test(String(e.date || '')))
      .sort(compareTaxEvents);
    const anchorList = (anchors || [])
      .filter(a => ISO_DATE.test(String(a?.date || '')) && safeNum(a?.value) > 0)
      .map(a => ({ date: String(a.date), value: safeNum(a.value) }))
      .sort((a, b) => a.date.localeCompare(b.date));
    let anchorIdx = 0;
    // 날짜가 없는 행은 순서를 알 수 없어 러닝 평균의 어느 지점에 들어갈지 정할 수 없다
    // → 전 구간을 신뢰 불가로 본다(시점별 판정으로 좁힐 수 없는 유일한 경우).
    // ⚠️ **매수·매도 둘 다** 본다(change !== 0). 매수만 검사하던 옛 가드는 일자 없는 **매도**가
    //    buyQty를 줄이지 않아 가중평균이 왜곡되는데도 신뢰로 통과시켰다(실측 7,000 vs 참값 9,000).
    //    `buildLofoLotSeries`의 `undatedTrade`와 **같은 판정**이라야 두 경로가 함께 폴백한다 —
    //    한쪽만 고치면 LOFO는 막히는데 러닝 평균 폴백이 같은 오염값을 그대로 내보낸다.
    const undatedTrade = (events || []).some(e => safeNum(e.change) !== 0 && !ISO_DATE.test(String(e.date || '')));
    // runKnown = 과표를 아는 수량(평균 과표의 무게) — 과표 빈 매수는 평균에 넣지 않는다(krEtfTaxHelpers.computeRunningAvgSnapshots와 같은 규칙).
    let runQty = 0, runAvg = 0, runKnown = 0;
    let buyQty = 0, buyAvg = 0;
    // ⚠️ 신뢰도는 **그 행 시점까지**로 판정한다. 전체 이벤트 기준(buyExcludedCount === 0)으로 재면
    //    매도보다 **뒤에 있는** 불완전 매수 행 1건이 그 매도의 완전한 러닝 평균을 폐기시켜
    //    현재 시점 avgBuy로 폴백하고, 이 기능이 막으려던 부호 뒤집힘이 그대로 재현된다
    //    ('행 추가' 직후 매입단가를 아직 안 넣은 상태만으로도 발동한다).
    let excludedSeen = undatedTrade;
    const withAvg = valid.map(evt => {
      while (anchorIdx < anchorList.length && anchorList[anchorIdx].date <= String(evt.date || '')) {
        runAvg = anchorList[anchorIdx].value;
        runKnown = runQty;
        anchorIdx++;
      }
      const change = safeNum(evt.change);
      if (change > 0) {
        const tb = safeNum(evt.taxBasePrice);
        if (tb > 0) {
          const nk = runKnown + change;
          runAvg = nk > 0 ? (runKnown * runAvg + change * tb) / nk : 0;
          runKnown = nk;
        }
        runQty = runQty + change;
        // 매입단가가 빈 매수 행은 평균에 넣지 않는다(0원 매수로 평균이 무너진다). 그런 행이 있으면
        // 그 시점부터 러닝 평균은 '부분 평균'이라 excludedSeen을 세워 이후 행의 기준단가로 채택하지 않는다.
        const pp = safeNum(evt.purchasePrice);
        if (pp > 0) {
          const nq = buyQty + change;
          buyAvg = nq > 0 ? (buyQty * buyAvg + change * pp) / nq : 0;
          buyQty = nq;
        } else {
          excludedSeen = true;
        }
      } else if (change < 0) {
        const newQty = Math.max(0, runQty + change);
        runKnown = runKnown >= runQty ? newQty : (runQty > 0 ? (runKnown * newQty) / runQty : 0);
        runQty = newQty;
        buyQty = Math.max(0, buyQty + change);
      }
      return { evt, runningAvg: runAvg, runningQty: runQty, runningBuyAvg: buyAvg, buyAvgTrusted: !excludedSeen };
    });
    // 날짜 미입력 이벤트는 뒤에 추가
    const invalid = (events || []).filter(e => !ISO_DATE.test(String(e.date || '')));
    return [...withAvg, ...invalid.map(evt => ({ evt, runningAvg: 0, runningQty: 0, runningBuyAvg: 0, buyAvgTrusted: false }))];
  };

  // 앵커 날짜 = 그 종목·그 달의 **실제 배당락일**. 없으면 빈 문자열 → 조정을 적용하지 않는다.
  // ⚠️ 말일로 폴백하지 말 것 — 앵커는 같은 날짜 매매보다 먼저 적용되므로, 말일 앵커는 그 달
  //    배당락일 이후~말일 사이의 매수를 **가중평균에서 통째로 소각**한다(실측: 8/20 매수
  //    2,000주@10,500이 반영되지 않아 9월 예상 과세가 ₩1,106,558 과대). 배당락일은 분배금 표
  //    새로고침으로 채워지므로, 없으면 그때까지 기다리는 편이 틀린 앵커를 박는 것보다 낫다.
  // ⚠️ 저장 시 박제되므로 나중에 배당락일 입력이 바뀌어도 확정한 앵커는 흔들리지 않는다.
  const exDateOf = (code, ym) => {
    const d = portfolio?.dividendExDate?.[code]?.[ym];
    return ISO_DATE.test(String(d || '')) ? String(d) : '';
  };

  const stockRows = krStocks.map(stock => {
    const { events, purchases, sales, exTaxBase, avgTaxBase, avgTaxBaseAdj } = getCodeTaxBase(portfolio, stock.code);
    // 실제 과세금에서 역산해 확정한 평균 과표 앵커 — **그 시점 이후 전체**의 자동 계산 기준이 된다
    // (사용자 확정 2026-09: 그 달 셀만 대체하는 것이 아니라 이후 매매를 그 참값에서 다시 누적).
    // ⚠️ 날짜는 저장 시 박제한 exDate를 쓴다 — 나중에 배당락일 입력이 바뀌어도 확정한 앵커가
    //    조용히 흔들리면 안 된다. 폴백은 그 달 말일(UTC 조립 — 로컬 TZ로 하루 밀리지 않게).
    const anchors = buildAvgTaxAnchors(avgTaxBaseAdj);
    // 배당락일이 있는 달은 배당락 전날 장 마감 기준(평균 과표·보유 수량) — 분배금 권리가 정해지는 시점(krEtfTaxHelpers.exCutOf).
    const exDateMap = portfolio?.dividendExDate?.[stock.code] || {};
    const computedAvg = computeMonthlyAvgForGrid(events, monthYms, anchors, exDateMap);
    const computedQtyMap = computeMonthlyQtyForGrid(events, monthYms, exDateMap);
    const hasQtyEvents = Object.keys(computedQtyMap).length > 0;
    const sortedEventsRaw = buildSortedEventsWithAvg(events, anchors);
    // 현재가 — 포트폴리오 테이블과 같은 라이브 시세(item.currentPrice). 삭제된 종목(유령 행)이나
    // 시세 미로드면 0 → 평가금액·손익은 '-'로 두고 계산하지 않는다.
    const curPrice = cleanNum(stock.currentPrice);
    // 매수 요약: 매입단가>0 인 매수 이벤트 기준 매수일·총 매수수량·총 매입금액·평균 매입단가
    const buyEvts = (events || [])
      .filter(e => ISO_DATE.test(String(e.date || '')) && safeNum(e.change) > 0 && safeNum(e.purchasePrice) > 0)
      .sort((a, b) => a.date.localeCompare(b.date));
    const buyQtyTotal = buyEvts.reduce((s, e) => s + safeNum(e.change), 0);
    const buyAmountTotal = buyEvts.reduce((s, e) => s + safeNum(e.change) * safeNum(e.purchasePrice), 0);
    // 매입단가가 비어 있는 매수 행은 합계에서 빠진다 — '요약 = 행별 값의 단순 합' 불변식을 지키되
    // 빠진 건수를 요약에 명시해 사용자가 누락을 알아채게 한다.
    const buyNoPriceCount = (events || [])
      .filter(e => ISO_DATE.test(String(e.date || '')) && safeNum(e.change) > 0 && !(safeNum(e.purchasePrice) > 0))
      .length;
    // 손익 = 현재가 × 총 매수수량 − 총 매입금액 (매수 이벤트 전체 기준 — 중간 매도분도 포함)
    const buyEvalTotal = curPrice > 0 ? curPrice * buyQtyTotal : 0;
    const buyProfitTotal = buyEvalTotal - buyAmountTotal;
    const buySummary = {
      count: buyEvts.length,
      firstDate: buyEvts[0]?.date || '',
      lastDate: buyEvts[buyEvts.length - 1]?.date || '',
      qtyTotal: buyQtyTotal,
      amountTotal: buyAmountTotal,
      avgPrice: buyQtyTotal > 0 ? buyAmountTotal / buyQtyTotal : 0,
      noPriceCount: buyNoPriceCount,
      hasCurPrice: curPrice > 0,
      evalTotal: buyEvalTotal,
      profitTotal: curPrice > 0 ? buyProfitTotal : 0,
      profitRate: curPrice > 0 && buyAmountTotal > 0 ? (buyProfitTotal / buyAmountTotal) * 100 : 0,
    };
    // 평균단가(구매단가) — 단가 기준 과세 판정에 쓰는 값. ⚠️ 국내 주식 행의 포트폴리오 '구매단가'는
    // item.purchasePrice가 아니라 투자금액 ÷ 보유수량이다(PortfolioTable 국내 분기). 자세한 폴백
    // 순서는 resolveAvgBuyPrice 주석 참조.
    // ⚠️ 매수 평균에서 빠진 행이 하나라도 있으면 계산기 매수 평균은 '부분 평균'이라 폴백으로
    //    쓰지 않는다(비과세 오확정 방지). 같은 이유로 괴리가 크면 헤더에 경고를 띄운다.
    //    빠지는 경우는 '매입단가 미입력'뿐 아니라 '날짜 미입력'도 있으므로 buyEvts의 여집합으로 센다
    //    (buyNoPriceCount는 날짜가 유효한 행만 세므로 날짜를 지운 매수 행을 놓친다).
    const buyExcludedCount = (events || [])
      .filter(e => safeNum(e.change) > 0)
      .filter(e => !(ISO_DATE.test(String(e.date || '')) && safeNum(e.purchasePrice) > 0))
      .length;
    const eventsAvg = buyExcludedCount === 0 ? buySummary.avgPrice : 0;
    const avgBuyBase = resolveAvgBuyPrice(stock, buySummary.avgPrice, buyExcludedCount === 0);
    // ⚠️ 교차검증 상태는 3값이다. 과거엔 'eventsAvg가 있고 5% 이상 다를 때'만 경고했는데, eventsAvg는
    //    매수 행이 불완전하면 0이 되므로 **경고가 가장 필요한 계좌에서 정확히 꺼졌다**(적대적 리뷰
    //    3렌즈 독립 확인). 비교 대상이 없는 것은 '정상'이 아니라 '교차검증 불가'로 표기해야 한다.
    const avgBuy = {
      ...avgBuyBase,
      alt: eventsAvg,
      excluded: buyExcludedCount,
      verify: avgBuyBase.source !== 'portfolio' || !(avgBuyBase.value > 0)
        ? 'na'
        : !(eventsAvg > 0)
          ? 'none'
          : Math.abs(avgBuyBase.value - eventsAvg) / eventsAvg >= AVG_BUY_MISMATCH_RATIO ? 'mismatch' : 'ok',
    };
    // ── 매도 실현손익 ────────────────────────────────────────────────────────
    // 기준단가(basis) 우선순위: ① 최저가 우선 매칭(LOFO) ② 매도 시점 러닝 평균 ③ avgBuy.value.
    // ⚠️ ①이 1순위 — 사용자 정의(2026-08). 전체 평균이 아니라 "가장 싸게 산 매수분부터 팔았다고
    //    보면 이 매도가 이익인가"를 보려는 **분석용 원가법**이다(세법상 이동평균법이 아니다 —
    //    과세 3열은 종전대로 avgBuy.value를 쓴다. 같은 행에서 '이익' + '비과세'가 정상이다).
    // ⚠️ ①②는 둘 다 **매도 시점까지의 매수만** 본다. 실현손익은 **확정된 과거 사실**이라 나중
    //    매수로 소급 변경되면 안 되기 때문이다. avgBuy.value(포트폴리오 구매단가)는 '현재 시점'
    //    값이라 100주@8,000 매수 → 50주@9,000 매도 → 100주@12,000 매수 순서에서 참값 +50,000을
    //    −83,333으로 **부호까지 뒤집는다** → 그래서 마지막 폴백이다.
    // ⚠️ 매입단가·일자가 빠진 매수 행이 있으면 로트 풀도 러닝 평균도 '부분'이라 채택하지 않는다
    //    (resolveAvgBuyPrice의 fallbackReliable과 같은 근거 — 잘못된 손익 확정 방지).
    // ⚠️ 배정이 모자란 행(shortfallQty > 0, 매수 이력 부족)은 매칭된 몫의 원가를 전체 수량에
    //    퍼뜨리지 않고 ②로 내려보낸다 — 없는 매수분을 싼값으로 단언하지 않기 위해서다.
    // ⚠️ 신뢰도는 행별(trusted/buyAvgTrusted)이다 — 전역 buyExcludedCount로 재지 말 것(위 주석).
    //    buyExcludedCount는 종전대로 resolveAvgBuyPrice(과세열)의 전역 판정에만 쓴다.
    const lofoByEvt = buildLofoLotSeries(events);
    const resolveBasis = (row) => {
      const lf = lofoByEvt.get(row.evt);
      const short = lf ? lf.shortfallQty : 0;
      if (lf && lf.trusted && lf.shortfallQty === 0 && lf.basis > 0) {
        return { value: lf.basis, source: 'lofo', lots: lf.lots, shortfallQty: 0 };
      }
      if (row.buyAvgTrusted && row.runningBuyAvg > 0) return { value: row.runningBuyAvg, source: 'running', lots: null, shortfallQty: short };
      if (avgBuy.value > 0) return { value: avgBuy.value, source: avgBuy.source, lots: null, shortfallQty: short };
      return { value: 0, source: avgBuy.source, lots: null, shortfallQty: short };
    };
    const sortedEventsWithAvg = sortedEventsRaw.map(row => {
      const basis = resolveBasis(row);
      return {
        ...row,
        basis,
        // 기준단가가 '과세 금액(단가)'의 평균단가와 크게 벌어지면 두 칸이 다른 손익을 말하게 되므로 고지한다.
        // ⚠️ 최저가 매칭(lofo)에서는 제외한다 — 벌어지는 것이 **설계상 상시**라 전 행에 ⚠가 떠서
        //    경보가 죽고(가드는 위험 상태에서만 발동해야 한다), 그 행은 배정 내역을 대신 노출한다.
        basisDiverged: basis.source !== 'lofo' && basis.value > 0 && avgBuy.value > 0
          && Math.abs(basis.value - avgBuy.value) / avgBuy.value >= AVG_BUY_MISMATCH_RATIO,
        realized: computeSellRealized({ change: row.evt.change, sellPrice: row.evt.sellPrice, basisPrice: basis.value }),
      };
    });

    // 매도 요약 — ⚠️ 자체 산식(평균단가 × 총수량) 금지. 행마다 기준단가가 다를 수 있어
    //    Σ(basis_i × q_i) 를 **행별 값에서 누적**해야 '요약 = 행별 값의 단순 합' 불변식이 유지된다.
    //    (상수 하나로 곱하면 매도 후 추가매수가 있는 계좌에서 부호까지 뒤집힌다.)
    // ⚠️ computeSellRealized의 게이트를 우회하지 않으므로 기준단가가 없을 때 매도금액 전액을
    //    '수익'으로 단언하는 사고가 구조적으로 불가능하다.
    const sellRowsAll = sortedEventsWithAvg.filter(r => r.realized.isSell);
    const sellRows = sellRowsAll.filter(r => r.realized.profit !== null && ISO_DATE.test(String(r.evt.date || '')));
    const sellQtyTotal = sellRows.reduce((a, r) => a + r.realized.soldQty, 0);
    const sellAmountTotal = sellRows.reduce((a, r) => a + r.realized.amount, 0);
    const sellCostTotal = sellRows.reduce((a, r) => a + r.realized.cost, 0);
    const sellProfitTotal = sellRows.reduce((a, r) => a + r.realized.profit, 0);
    const sellBasisSources = [...new Set(sellRows.map(r => r.basis.source))];
    const sellDates = sellRows.map(r => r.evt.date).sort((a, b) => a.localeCompare(b));
    const sellSummary = {
      count: sellRows.length,
      excluded: sellRowsAll.length - sellRows.length,
      firstDate: sellDates[0] || '',
      lastDate: sellDates[sellDates.length - 1] || '',
      qtyTotal: sellQtyTotal,
      amountTotal: sellAmountTotal,
      costTotal: sellCostTotal,
      profitTotal: sellProfitTotal,
      avgPrice: sellQtyTotal > 0 ? sellAmountTotal / sellQtyTotal : 0,
      avgBasis: sellQtyTotal > 0 ? sellCostTotal / sellQtyTotal : 0,
      profitRate: sellCostTotal > 0 ? (sellProfitTotal / sellCostTotal) * 100 : null,
      basisSources: sellBasisSources,
      // 기준단가를 못 구해 실현손익을 낼 수 없는 매도 행이 있는가(사유 구분용)
      blockedByBasis: sellRowsAll.some(r => r.realized.profit === null && r.basis.value <= 0),
      // 최저가 매칭에 배정할 매수분이 모자란 행(매수 이력 부족) — 폴백으로 계산됐음을 알린다.
      shortfallRows: sellRowsAll.filter(r => r.basis.shortfallQty > 0).length,
    };
    const currentQty = cleanNum(stock.quantity || 0);
    // 과표기준가가 빈 매수 행(평균 과표에 넣지 않는다 — computeRunningAvgSnapshots) — 달마다 그 달 평균에 빠진 건수를 센다.
    const tbBlankDates = (events || [])
      .filter(e => ISO_DATE.test(String(e.date || '')) && safeNum(e.change) > 0 && !(safeNum(e.taxBasePrice) > 0))
      .map(e => String(e.date));
    const monthData = monthYms.map(ym => {
      const exVal = exTaxBase[ym];
      const manualAvgVal = avgTaxBase[ym] !== undefined ? avgTaxBase[ym] : undefined;
      const computedAvgVal = computedAvg[ym];
      const avgVal = manualAvgVal !== undefined ? manualAvgVal : computedAvgVal;
      const exNum = safeNum(exVal);
      const avgNum = safeNum(avgVal);
      // ⚠️ 평균 과표를 모르면(0) 예상 과세를 내지 않는다 — 배당 과표 전체(1만 원대) × 수량이 '과세'로 나와
      //    분배금보다 큰 값이 된다(사용자 신고 2026-12-15).
      const avgUnknown = exNum > 0 && !(avgNum > 0);
      const taxBasePerShare = avgUnknown ? 0 : exNum - avgNum;
      const monthQty = hasQtyEvents ? (computedQtyMap[ym] ?? 0) : currentQty;
      const expected = Math.max(0, taxBasePerShare) * monthQty;
      // 그 달 평균(배당락 전날 장 마감 · 마지막 앵커 뒤)에 들어갈 자리였던 과표 빈 매수 건수
      const monthEnd = monthEndOfYm(ym);
      const cut = exCutOf(exDateMap, ym);
      const lastAnchor = anchors.filter(a => a.date <= monthEnd).reduce((m, a) => (a.date > m ? a.date : m), '');
      const tbBlank = manualAvgVal !== undefined ? 0 : tbBlankDates
        .filter(dt => dt <= monthEnd && (!cut || dt < cut) && (!lastAnchor || dt >= lastAnchor)).length;
      // ── 실제 과세금 관측 → 평균 과표 조정 ────────────────────────────────
      const adj = (avgTaxBaseAdj || {})[ym];
      const obs = resolveActualTaxObservation(portfolio, stock.code, ym);
      // ⚠️ 제안 판정의 예상 과세는 화면의 `expected`(monthQty 기준)가 아니라 **관측 수량 기준**으로
      //    낸다. 화면 수량(이벤트 누적)과 관측 수량(실제 배당 지급 대상)이 다를 수 있어, 화면
      //    기준으로 재면 조정을 적용해 평균 과표가 정확해진 뒤에도 수량 차이 때문에 제안이
      //    영원히 꺼지지 않는다.
      // ⚠️ 두 전제가 모두 있어야 역산한다. 하나라도 없으면 **계산하지 않고 사유를 표시**한다
      //    (조용한 오적용보다 명시적 미적용):
      //    ① 수량 신뢰(세후 분배금 또는 직접 지정) — 없으면 수량이 수십 분의 1로 줄어든다
      //    ② 실제 배당락일 — 없으면 앵커 날짜를 정할 수 없다(말일 폴백은 그 달 매수를 소각)
      const anchorDate = exDateOf(stock.code, ym);
      const suggest = (obs && obs.qtyTrusted && anchorDate)
        ? avgTaxBaseAdjNeeded({ exTaxBase: exNum, avgTaxBase: avgNum, taxAmount: obs.taxAmount, qty: obs.qty })
        : null;
      // 이미 그 값으로 조정돼 있으면(값이 같으면) 다시 제안하지 않는다.
      const adjApplied = !!adj && safeNum(adj.value) > 0;
      const showSuggest = !!suggest && suggest.needed
        && !(adjApplied && Math.abs(safeNum(adj.value) - suggest.value) < 0.005);
      return {
        ym, exVal, manualAvgVal, computedAvgVal, avgVal, exNum, avgNum, taxBasePerShare, expected, monthQty, exCut: cut, avgUnknown, tbBlank,
        adj, adjApplied, obs, suggest, showSuggest, anchorDate,
        // ⚠️ 수동 평균 과표는 자동값(앵커 반영)보다 우선하므로, 그대로 두면 조정을 적용해도
        //    화면 값이 1원도 바뀌지 않는데 배지만 '조정됨'이 된다 → 적용 시 함께 지운다.
        manualBlocks: manualAvgVal !== undefined,
      };
    });
    const annualExpected = monthData.reduce((s, d) => s + d.expected, 0);
    return { stock, events, sortedEventsWithAvg, buySummary, sellSummary, avgBuy, purchases, sales, currentQty, curPrice, monthData, annualExpected, avgTaxBaseAdj };
  });
  return stockRows;
}

// 월별·연간 예상 과세 합계(머리줄 「연간 예상 과세 합계」·합계 줄) — PC 계산기와 휴대폰 분배금 「과표」 공용.
export function taxExpectedTotals(stockRows, monthYms) {
  const monthlyExpected = monthYms.map((_, i) =>
    stockRows.reduce((s, r) => s + (r.monthData[i].expected || 0), 0),
  );
  const grandExpected = monthlyExpected.reduce((s, v) => s + v, 0);
  return { monthlyExpected, grandExpected };
}

export default function KrEtfTaxMatrix({
  portfolio,
  year,
  updateTaxBaseEvents,
  updateTaxBasePurchases,
  updateTaxBaseSales,
  updateTaxBaseExPrice,
  updateTaxBaseAvgPrice,
  updateTaxBaseAvgAdj,
  onToggleTaxMonth = () => {},
  deletePortfolioTaxData,
  confirmDialog,
  notify,
  aiPhoto = false,
}) {
  const [expandedCode, setExpandedCode] = useState(null);
  // 계산 규약·각주 펼침 — 기본은 접힘(사용자 요청 2026-08 "평소에는 숨기고 확인이 필요할 때만").
  // ⚠️ 세션 로컬이다. Drive 저장 지점 0곳 — 뷰 선호도이고, 영속화하면 계좌 필드(hiddenTaxMonths)나
  //    chartPrefs 5지점을 새로 걸어야 하는데 '?' 한 번 클릭으로 복구되는 상태라 값이 없다.
  const [showTaxHelp, setShowTaxHelp] = useState(false);
  // 평균 과표 계산기 월별 접기 — `${code}|${ym}` → 펼침 여부. 누른 적 없는 달은 taxMonthOpen 기본값(지난 달만 접힘).
  // ⚠️ 세션 로컬이다(showTaxHelp와 같은 근거) — 기본값이 '지난 달 접힘'이라 저장하지 않아도 다시 열면 같은 모양이다.
  const [calcMonthOpen, setCalcMonthOpen] = useState({});
  // 계산기 '사진으로 넣기'(주문내역 사진 → AI가 읽어 바로 넣음 · 다른 방법 = AI 답 직접 붙여넣기) — 열린 종목 코드와 붙여넣은 글. 세션 로컬.
  const [pasteFor, setPasteFor] = useState(null);
  const [pasteText, setPasteText] = useState('');
  // 붙여넣기 미리보기에서 수량이 다른 날(ask)에 고른 것 — 날짜|구분 → 'gap'|'photo'|'keep' (2026-12-14)
  const [pastePicks, setPastePicks] = useState({});
  // 'AI 부탁 문장 복사' 결과 — 'copied'(버튼 글씨로 확인) | 'manual'(클립보드 거부 → 문장을 보여 주고 직접 복사).
  const [promptCopy, setPromptCopy] = useState('');
  // 올린 주문내역 사진 [{file,url}](url=미리보기용 object URL). 세션 로컬·메모리만 — 줄여서 /api/tax-photo로 읽힐 뿐 저장하지 않는다.
  // 읽기에 실패하면 남겨 둔다(다시 읽기 · '다른 방법'의 AI 앱으로 보내기에 쓴다).
  const [pastePhotos, setPastePhotos] = useState([]);
  // AI 앱으로 보내기 결과 'sent'|'cancel'|'fail'|'nosupport' · 클립보드 읽기 결과 'empty'|'fail' · 사진 고르기에서 뺀 것 안내
  const [photoNote, setPhotoNote] = useState('');
  const [clipNote, setClipNote] = useState('');
  const [pickNote, setPickNote] = useState('');
  const pasteBoxRef = useRef(null);
  // 사진으로 넣기(사용자 요청 2026-11-24 — 사진만 올리면 AI가 읽고 바로 넣는다). 세션 로컬.
  // phase: 'idle'|'shrink'|'read'|'apply'|'same'|'none'|'error'|'undone' · undo = 넣기 전 이벤트(되돌리기용)
  const [photoRun, setPhotoRun] = useState({ phase: 'idle' });
  const [pasteMore, setPasteMore] = useState(false);
  const photoRunId = useRef(0);
  const photoAbort = useRef(null);
  // 읽는 사이(10~30초) 사용자가 다른 행을 고쳤을 수 있다 — 넣을 때는 그 순간의 이벤트로 계획을 다시 세운다.
  const portfolioRef = useRef(portfolio);
  portfolioRef.current = portfolio;
  // 머리줄 「📷 사진 맡기기」(관리자 — Claude 예약 작업이 사진에서 종목을 찾아 읽음) 칸 펼침과 읽는 중 수. 세션 로컬.
  const [photoJobsOpen, setPhotoJobsOpen] = useState(false);
  const [photoJobsBadge, setPhotoJobsBadge] = useState({ waiting: 0, connected: false });

  // 가로 스크롤 시 '평균 과표 계산기'(확장 행)를 왼쪽에 고정(엑셀 틀 고정)하기 위해, 스크롤
  // 컨테이너의 가시 폭을 측정해 sticky 패널 너비로 사용한다. 콜백 ref + ResizeObserver로
  // 마운트/리사이즈 시점에 자동 갱신(초기 0이면 패널은 블록 기본폭으로 폴백).
  const [viewportW, setViewportW] = useState(0);
  const roRef = useRef(null);
  const setScrollRef = useCallback((node) => {
    if (roRef.current) { roRef.current.disconnect(); roRef.current = null; }
    if (node && typeof ResizeObserver !== 'undefined') {
      const update = () => setViewportW(node.clientWidth);
      update();
      roRef.current = new ResizeObserver(update);
      roRef.current.observe(node);
    }
  }, []);

  // 포트폴리오 종목 + 삭제됐지만 과표 이력이 남은 코드('삭제됨' 유령 행). 종목 삭제는 종목 행만
  // 지우고 taxBaseHistory[code]는 계좌에 그대로 남으므로, 그 입력값을 계속 표시·편집하도록 노출한다.
  const krStocks = useMemo(() => taxCalcStocks(portfolio), [portfolio?.portfolio, portfolio?.taxBaseHistory, portfolio?.holdingSnapshots]);
  // 사진 맡기기의 종목 후보 — Claude가 사진 속 종목 이름을 이 목록에서 찾는다(이 계좌의 국내 ETF · 과표 이력이 남은 삭제 종목 포함).
  const photoCands = useMemo(() => krStocks.map(s => ({ code: String(s.code), name: s.name || '' })), [krStocks]);

  if (!portfolio) return null;

  if (krStocks.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-gray-500">
        한국 ETF 종목이 없습니다. 종목을 추가하면 과표 계산을 사용할 수 있습니다.
      </div>
    );
  }

  // 보는 연도(분배금 현황 연도 버튼). 매매 이벤트는 날짜로 이어지므로 평균 과표는 연도와 무관하게 누적된다.
  const gridYear = year ? String(year) : CURRENT_YEAR;
  const monthYms = MONTHS.map((_, i) => `${gridYear}-${String(i + 1).padStart(2, '0')}`);

  // 월(0~11) 컬럼 숨기기 — 계좌별 hiddenTaxMonths. 표시 편의용이라 연합계·월별 합계 계산에는
  // 영향을 주지 않고(전 12개월로 계산 유지) 렌더만 숨긴다. 종목 열/연합계/평균 과표 계산기는 숨김 대상 아님.
  const hiddenTaxMonths = portfolio?.hiddenTaxMonths ?? [];
  const isMonthHidden = (i) => hiddenTaxMonths.includes(i);
  const visibleMonthCount = MONTHS.reduce((n, _, i) => n + (isMonthHidden(i) ? 0 : 1), 0);
  const monthHideStrip = (i) => (
    <div
      className="absolute top-0 left-0 right-0 h-3 cursor-pointer z-10 hover:bg-indigo-400/25 transition-colors"
      onClick={e => { e.stopPropagation(); onToggleTaxMonth(portfolio.id, i); }}
      title="클릭하여 이 월 숨기기"
    />
  );

  // 자산검증 스냅샷에서 전일 수량 조회
  const lookupPrevQty = (date, stockCode) => taxPrevQty(portfolio, date, stockCode);

  const stockRows = buildTaxStockRows(portfolio, krStocks, monthYms);

  const { monthlyExpected, grandExpected } = taxExpectedTotals(stockRows, monthYms);

  // ── 이벤트 CRUD ─────────────────────────────────────────────────────────────
  const persistEvents = (code, next) => updateTaxBaseEvents(portfolio.id, code, next);

  // 새 행 일자 = 오늘(KST). ⚠️ UTC 날짜를 쓰면 매월 1일 09시 전에 지난 달 날짜가 박혀 새 행이 접힌 달 안으로 숨는다.
  const addEvent = (code, events) => persistEvents(code, [
    ...events,
    { id: generateId(), date: getTodayKST(), prevQty: 0, change: 0, taxBasePrice: 0 },
  ]);

  const updateEvent = (code, events, id, field, value) => persistEvents(code, events.map(e =>
    e.id !== id ? e : { ...e, [field]: field === 'date' ? String(value) : value },
  ));

  const deleteEvent = (code, events, id) => persistEvents(code, events.filter(e => e.id !== id));

  // ── 계산기 월별 접기 ────────────────────────────────────────────────────────
  const currentYm = getTodayKST().slice(0, 7);
  const toggleCalcMonth = (code, ym, open) => setCalcMonthOpen(prev => ({ ...prev, [`${code}|${ym}`]: open }));
  const setCalcMonthsOpen = (code, groups, open) => setCalcMonthOpen(prev => {
    const next = { ...prev };
    groups.forEach(g => { next[`${code}|${g.ym}`] = open; });
    return next;
  });

  const handleEventDateChange = (stock, events, id, newDate) => {
    const updates = { date: newDate };
    if (ISO_DATE.test(newDate)) {
      updates.prevQty = lookupPrevQty(newDate, stock.code);
      // 지난 달로 날짜를 옮기면 그 달이 접혀 있어 방금 고친 행이 사라진다 → 그 달을 펼친다.
      const ym = taxRowMonth(newDate);
      if (ym < currentYm) toggleCalcMonth(stock.code, ym, true);
    }
    persistEvents(stock.code, events.map(e => e.id !== id ? e : { ...e, ...updates }));
  };

  const refetchPrevQty = (stock, events, evt) => {
    if (!ISO_DATE.test(String(evt.date || ''))) return;
    const prevQty = lookupPrevQty(evt.date, stock.code);
    persistEvents(stock.code, events.map(e => e.id !== evt.id ? e : { ...e, prevQty }));
  };

  // 붙여넣기 적용 — 새 행은 '행 추가'와 같은 모양(전일 수량은 자산검증 조회), 기존 행은 빈칸만 채운다.
  // 넣은 행이 접힌 지난 달에 있으면 그 달을 펼친다(handleEventDateChange와 같은 이유).
  const commitPastePlan = (stock, events, plan) => {
    persistEvents(stock.code, applyTaxCalcPaste(events, plan, {
      newId: generateId,
      prevQtyOf: (date) => lookupPrevQty(date, stock.code),
    }));
    plan.forEach(r => {
      const ym = taxRowMonth(r.date);
      if (ym && ym < currentYm && r.status !== 'same') toggleCalcMonth(stock.code, ym, true);
    });
  };
  const applyPaste = (stock, events, plan) => {
    commitPastePlan(stock, events, plan);
    resetPaste(null);
  };

  // 붙여넣기 패널을 열고 닫을 때 — 초안 글·사진·안내를 모두 비운다(사진 미리보기 주소도 돌려준다).
  const resetPaste = (code) => {
    photoRunId.current += 1;
    if (photoAbort.current) { try { photoAbort.current.abort(); } catch { /* 이미 끝남 */ } photoAbort.current = null; }
    setPhotoRun({ phase: 'idle' });
    setPasteMore(false);
    pastePhotos.forEach(p => URL.revokeObjectURL(p.url));
    setPastePhotos([]);
    setPasteText('');
    setPastePicks({});
    setPromptCopy('');
    setPhotoNote('');
    setClipNote('');
    setPickNote('');
    setPasteFor(code);
  };

  // 사진 올리기 = 한 번 고른 사진이 한 묶음(겹친 화면은 AI가 한 번만 쓴다). 고르자마자 읽고 넣는다 — 버튼을 더 누르지 않는다.
  const pickAndReadPhotos = (stock, e) => {
    const list = Array.from(e.target.files || []);
    e.target.value = '';   // 같은 사진을 다시 고를 수 있게
    const { add, notImage, over } = mergePastePhotos([], list);
    setPickNote([
      notImage > 0 ? `사진이 아닌 파일 ${notImage}개는 뺐습니다` : '',
      over > 0 ? `한 번에 ${PASTE_PHOTO_MAX}장까지라 ${over}장은 뺐습니다` : '',
    ].filter(Boolean).join(' · '));
    if (add.length === 0) return;
    pastePhotos.forEach(p => URL.revokeObjectURL(p.url));
    const photos = add.map(f => ({ file: f, url: URL.createObjectURL(f) }));
    setPastePhotos(photos);
    setPhotoNote('');
    readPhotosAndApply(stock, photos.map(p => p.file));
  };

  // 사진 → ① 프로그램 글자 인식(AI 없이·무료·사진은 기기 밖으로 안 나감 — src/screenOcr.ts + tradeOcr.ocrTaxRead) 1순위
  //   → 이 종목 체결·과표기준가를 하나라도 또렷하게 읽으면 그것만 넣고 끝(확인 필요한 줄은 붙여넣기 칸으로 — 고쳐서 '넣기').
  // ② 프로그램이 이 종목 것을 하나도 못 읽었을 때만(또는 'AI로 검수'를 눌렀을 때) 기기에서 줄이기 → /api/tax-photo(구글 Gemini가 읽음).
  // (사용자 확정 2026-11-26: 사진으로 넣는 곳은 모두 OCR 1순위 · AI 2순위.) 넣는 규칙은 붙여넣기와 같다 — 같은 날·같은
  // 수량 행은 빈칸만 채우고 입력된 값은 덮지 않는다. 넣은 뒤 '되돌리기'로 넣기 전으로 돌릴 수 있다.
  // ⚠️ AI 답은 끝까지 받은({d:1}) 때만 넣는다 — 중간에 끊긴 글을 넣으면 체결이 빠진 채 들어간다.
  const readPhotosAndApply = async (stock, files, opts = {}) => {
    const id = ++photoRunId.current;
    const live = () => photoRunId.current === id;
    if (photoAbort.current) { try { photoAbort.current.abort(); } catch { /* 이미 끝남 */ } }
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    photoAbort.current = ac;
    const n = files.length;
    let ocr = null;
    if (!opts.ai) {
      setPhotoRun({ phase: 'ocr', stage: 'load', n, f: 0 });
      let engineOk = true;
      try { await loadOcrEngine(f => { if (live()) setPhotoRun(r => (r.phase === 'ocr' && r.stage === 'load' ? { ...r, f } : r)); }); }
      catch { engineOk = false; }
      if (!live()) return;
      if (engineOk) {
        const per = [];
        for (let i = 0; i < n; i++) {
          setPhotoRun({ phase: 'ocr', stage: 'read', n, i: i + 1, f: 0 });
          try { per.push(await ocrFile(files[i], f => { if (live()) setPhotoRun(r => (r.phase === 'ocr' && r.stage === 'read' ? { ...r, f } : r)); })); }
          catch { /* 그림을 못 연 사진은 건너뛴다 */ }
          if (!live()) return;
        }
        ocr = ocrTaxRead(per, { code: stock.code, name: stock.name || '' }, getTodayKST());
      }
      if (ocr && ocr.okN > 0) {
        const today = getTodayKST();
        const before = getCodeTaxBase(portfolioRef.current, stock.code).events || [];
        const parsed = parseTaxCalcPaste(ocr.okText, today);
        const plan = planTaxCalcPaste(parsed, before);
        let kind = photoOutcome(parsed, plan);
        const exFill = exFillsOf(stock, ocr.exs);
        const exNew = exFill.filter(x => x.status === 'fill');
        if (kind === 'apply') commitPastePlan(stock, before, plan);
        exNew.forEach(x => updateTaxBaseExPrice(portfolio.id, stock.code, x.ym, x.value));
        if (exNew.length > 0) kind = 'apply';
        else if (kind === 'none' && exFill.length > 0) kind = 'same';
        if (ocr.checkText) { setPasteText(ocr.checkText); setPasteMore(true); }
        if (ocr.checks.length === 0 && kind !== 'none') setPastePhotos(prev => { prev.forEach(p => URL.revokeObjectURL(p.url)); return []; });
        setPhotoRun({
          phase: kind, n, text: ocr.okText, plan, counts: pasteCounts(plan), skipped: parsed.skipped, model: '프로그램 글자 인식(AI 없이)',
          via: 'ocr', checks: ocr.checks, other: ocr.other, otherScreens: ocr.otherScreens, exFill,
          undo: kind === 'apply' ? { code: stock.code, prev: before, ex: exNew.map(x => x.ym) } : null,
        });
        return;
      }
      // 다른 종목의 과세 화면뿐이면 AI에 물어도 이 종목 값이 없다 — 묻지 않고 알린다.
      if (ocr && ocr.okN === 0 && ocr.otherScreens > 0 && !ocr.checkText) {
        setPhotoRun({ phase: 'none', n, via: 'ocr', otherScreens: ocr.otherScreens, skipped: [] });
        return;
      }
    }
    // AI도 못 읽으면 프로그램이 읽은 '확인 필요' 줄이라도 붙여넣기 칸에 남긴다(고쳐서 '넣기').
    const ocrToPaste = () => { if (ocr && ocr.checkText) { setPasteText(ocr.checkText); setPasteMore(true); } };
    setPhotoRun({ phase: 'shrink', n, ocr });
    let images = [];
    try {
      const budget = photoBudget(n);
      for (const f of files) {
        images.push({ mime: 'image/jpeg', data: await shrinkPhoto(f, budget) });
        if (!live()) return;
      }
    } catch (err) {
      if (live()) { ocrToPaste(); setPhotoRun({ phase: 'error', n, ocr, code: err && err.message === 'big' ? 'big' : 'decode' }); }
      return;
    }
    if (!live()) return;
    setPhotoRun({ phase: 'read', n, got: 0, ocr });
    const today = getTodayKST();
    let st = photoReadInit();
    try {
      const res = await fetch('/api/tax-photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: stock.name || '', code: stock.code, year: Number(today.slice(0, 4)), images }),
        signal: ac ? ac.signal : undefined,
      });
      images = [];
      if (!res.ok) {
        let msg = '';
        try { msg = String((await res.json()).error || ''); } catch { /* 글 아님 */ }
        const code = res.status === 401 || res.status === 403 ? 'auth' : (res.status === 400 || res.status === 413 ? 'bad' : 'gemini');
        if (live()) { ocrToPaste(); setPhotoRun({ phase: 'error', n, ocr, code, msg: msg || `HTTP ${res.status}` }); }
        return;
      }
      if (res.body && res.body.getReader) {
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          st = photoReadStep(st, dec.decode(value, { stream: true }));
          if (!live()) { try { reader.cancel(); } catch { /* 무시 */ } return; }
          const got = st.text.length;
          setPhotoRun(r => (r.phase === 'read' ? { ...r, got } : r));
        }
        st = photoReadStep(st, dec.decode(), true);
      } else {
        st = photoReadStep(st, await res.text(), true);
      }
    } catch (err) {
      if (!live() || (err && err.name === 'AbortError')) return;
      ocrToPaste();
      setPhotoRun({ phase: 'error', n, ocr, code: 'net' });
      return;
    }
    if (!live()) return;
    if (st.error || !st.done) {
      ocrToPaste();
      setPhotoRun({ phase: 'error', n, ocr, code: st.error || 'cut', msg: st.msg, text: st.text });
      return;
    }
    const text = st.text.trim();
    const before = getCodeTaxBase(portfolioRef.current, stock.code).events || [];
    const parsed = parseTaxCalcPaste(text, today);
    const plan = planTaxCalcPaste(parsed, before);
    const kind = photoOutcome(parsed, plan);
    if (kind === 'apply') commitPastePlan(stock, before, plan);
    if (kind !== 'none') {
      setPastePhotos(prev => { prev.forEach(p => URL.revokeObjectURL(p.url)); return []; });
    } else ocrToPaste();
    setPhotoRun({
      phase: kind, n, text, plan, counts: pasteCounts(plan), skipped: parsed.skipped, model: st.model, via: 'ai', ocr,
      undo: kind === 'apply' ? { code: stock.code, prev: before } : null,
    });
  };

  // 사진으로 넣은 뒤 — 계산기와 수량이 다른 날(ask)에서 고른 것 하나만 지금 행 위에 넣는다(되돌리기는 처음 넣기 전 이벤트로 · 2026-12-14)
  const pickPhotoAsk = (stock, row, pick) => {
    const pr = photoRun;
    const i = (pr.plan || []).indexOf(row);
    if (i < 0 || row.status !== 'ask' || row.pick) return;
    const now = getCodeTaxBase(portfolioRef.current, stock.code).events || [];
    const one = pick === 'keep' ? null : pastePick([{ ...row, pick: undefined }], 0, pick);
    if (one && one[0].pick) commitPastePlan(stock, now, one);
    const plan = pr.plan.map((r, k) => (k === i ? { ...r, pick } : r));
    const put = !!(one && one[0].pick);
    setPhotoRun(r => ({
      ...r, plan, counts: pasteCounts(plan),
      phase: put && r.phase === 'same' ? 'apply' : r.phase,
      undo: put && !r.undo ? { code: stock.code, prev: now, ex: [] } : r.undo,
    }));
  };

  // 과세 화면 사진의 배당 과표(빈 달만) — 사진 맞추기 창과 같은 함수(taxCalcPaste.taxExFills)
  const exFillsOf = (stock, exs) => taxExFills(portfolioRef.current, stock.code, exs);

  // 사진으로 넣은 것을 넣기 전으로 — 넣기 직전의 이벤트를 그대로 되돌려 쓴다(사진으로 채운 「배당 과표」 달은 다시 비운다).
  const undoPhotoApply = () => {
    const u = photoRun.undo;
    if (!u) return;
    persistEvents(u.code, u.prev);
    (u.ex || []).forEach(ym => updateTaxBaseExPrice(portfolio.id, u.code, ym, null));
    setPhotoRun(r => ({ ...r, phase: 'undone', undo: null }));
  };

  // 머리줄 「📷 사진 맡기기」 — Claude가 돌려준 글(`종목 <코드>` 줄로 나뉨)을 종목마다 바로 넣는다(규칙은 붙여넣기와 같다 —
  // 이미 매매가 있는 날은 넣지 않고 없는 날만 · 같은 날·같은 수량 행은 빈칸만). → { lines: 종목마다 한 줄, undo: 넣기 전으로 }
  const applyPhotoJobText = (text, job) => {
    const today = getTodayKST();
    const { sections, lost } = splitByStock(text, job && job.code);
    const lines = [];
    const undos = [];
    for (const sec of sections) {
      const stock = krStocks.find(s => String(s.code).toUpperCase() === sec.code);
      if (!stock) { lines.push(`${sec.code} — 이 계좌에 없는 종목이라 넣지 않았습니다`); continue; }
      const label = stock.name || stock.code;
      const before = getCodeTaxBase(portfolioRef.current, stock.code).events || [];
      const parsed = parseTaxCalcPaste(sec.text, today);
      const plan = planTaxCalcPaste(parsed, before);
      const kind = photoOutcome(parsed, plan);
      const kept = plan.filter(r => r.status === 'ask').length;
      const tail = [
        kept > 0 ? `계산기와 수량이 다른 날 ${kept}건은 넣지 않음(붙여넣기 칸에서 고르기)` : '',
        parsed.skipped.length > 0 ? `읽지 못한 줄 ${parsed.skipped.length}개` : '',
      ].filter(Boolean).join(' · ');
      if (kind === 'apply') {
        commitPastePlan(stock, before, plan);
        undos.push({ code: stock.code, prev: before });
        const c = pasteCounts(plan);
        lines.push(`${label} — 추가 ${c.add}행${c.fill > 0 ? ` · 빈칸 채움 ${c.fill}행` : ''}${tail ? ` · ${tail}` : ''}`);
      } else if (kind === 'same') {
        lines.push(`${label} — 넣을 것 없음(모두 이미 있음)${tail ? ` · ${tail}` : ''}`);
      } else {
        lines.push(`${label} — 매매·과표 줄을 찾지 못했습니다${tail ? ` · ${tail}` : ''}`);
      }
    }
    if (lost > 0) lines.push(`어느 종목인지 없는 줄 ${lost}개는 넣지 않았습니다`);
    if (sections.length === 0 && lost === 0) lines.push('넣을 줄이 없습니다');
    return {
      lines,
      undo: undos.length > 0 ? () => undos.forEach(u => persistEvents(u.code, u.prev)) : null,
    };
  };

  const removePastePhoto = (url) => {
    URL.revokeObjectURL(url);
    setPastePhotos(prev => prev.filter(p => p.url !== url));
    setPhotoNote('');
  };

  // '다른 방법' — 올린 사진 + 부탁 문장을 기기의 '공유' 창으로 AI 앱에 보낸다.
  // ⚠️ navigator.share 는 누른 바로 그 순간에만 열린다(아이폰 사파리) — await 보다 먼저, 클립보드보다도 먼저 부른다.
  //    부탁 문장은 그 뒤에 클립보드로도 복사한다(AI 앱이 함께 보낸 글을 받지 않으면 붙여넣기만 하면 되게). 누를 때마다 새로
  //    복사한다 — 그 사이 AI 답을 복사했을 수 있어 '복사됨' 표시만 믿으면 다른 글이 붙는다.
  const sendPhotosToAI = async (prompt) => {
    const share = photoShareData(navigator, pastePhotos.map(p => p.file), prompt);
    let sharing = null;
    if (share) { try { sharing = navigator.share(share.data); } catch (err) { sharing = Promise.reject(err); } }
    const copying = navigator.clipboard && navigator.clipboard.writeText
      ? navigator.clipboard.writeText(prompt).then(() => true, () => false)
      : Promise.resolve(false);
    if (!sharing) {
      const copied = await copying;
      setPromptCopy(copied ? 'copied' : 'manual');
      setPhotoNote('nosupport');
      return;
    }
    let result = 'sent';
    try { await sharing; }
    catch (err) { result = err && err.name === 'AbortError' ? 'cancel' : 'fail'; }
    const copied = await copying;
    setPromptCopy(copied ? 'copied' : (share.withText ? '' : 'manual'));
    setPhotoNote(result);
  };

  // '다른 방법' — AI가 준 글을 클립보드에서 바로 칸에 넣는다 — 휴대폰에서 칸을 길게 눌러 붙여넣기가 번거로워서.
  //    아이폰은 '붙여넣기' 말풍선이 한 번 더 뜬다(누르면 들어온다). 막히면 칸에 초점을 주고 직접 붙여넣기를 안내한다.
  const pasteFromClipboard = async () => {
    try {
      const t = navigator.clipboard && navigator.clipboard.readText ? await navigator.clipboard.readText() : null;
      if (t == null) throw new Error('unsupported');
      if (!String(t).trim()) { setClipNote('empty'); return; }
      setPasteText(String(t));
      setClipNote('');
    } catch {
      setClipNote('fail');
      if (pasteBoxRef.current) pasteBoxRef.current.focus();
    }
  };

  const copyPastePrompt = async (prompt) => {
    try {
      await navigator.clipboard.writeText(prompt);
      setPromptCopy('copied');
    } catch {
      setPromptCopy('manual');
    }
  };

  return (
    <div className="overflow-x-auto" ref={setScrollRef}>
      <div className="px-3 py-2 bg-[#0f172a]/60 border-b border-gray-700/50 flex items-center gap-3 flex-wrap text-[10px]">
        <span className="text-gray-500">{gridYear}년 · 과세 과표 = 배당 과표 − 평균 과표 · 예상 과세 = max(0, 과세과표) × 보유주식수</span>
        <span className="text-gray-600">|</span>
        <span className="text-gray-500">연간 예상 과세 합계</span>
        <span className="text-emerald-400 font-semibold tabular-nums">{formatCurrency(grandExpected)}</span>
        {hiddenTaxMonths.length > 0 && (
          <span className="flex items-center gap-1 flex-wrap">
            <span className="text-gray-600">|</span>
            <span className="text-gray-500">숨긴 월</span>
            {[...hiddenTaxMonths].sort((a, b) => a - b).map(i => (
              <button
                key={i}
                onClick={() => onToggleTaxMonth(portfolio.id, i)}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-bold text-gray-400 border border-gray-600 rounded bg-gray-800/80 hover:bg-gray-700 hover:text-amber-300 transition-colors"
                title={`${MONTHS[i]} 다시 표시`}
              >
                <Eye size={9} /> {MONTHS[i]}
              </button>
            ))}
          </span>
        )}
        <span className="ml-auto flex items-center gap-2">
          <span className="text-gray-600">월 상단 클릭 → 숨기기 · 종목명 클릭 → 평균 과표 계산기</span>
          {aiPhoto && (
            <button
              onClick={() => setPhotoJobsOpen(v => !v)}
              aria-expanded={photoJobsOpen}
              className={'inline-flex items-center gap-1 px-2 py-0.5 rounded border transition-colors ' + (photoJobsOpen ? 'border-violet-500 text-violet-100 bg-violet-800/40' : 'border-violet-700/60 text-violet-300 hover:text-violet-100 hover:bg-violet-900/30')}
              title="사진 맡기기(관리자) — 주문내역 사진을 맡기면 Claude가 어느 ETF인지 찾아 매매 수량·단가·과표기준가를 그 종목 계산기에 넣습니다"
              aria-label="사진 맡기기(관리자)"
            >
              <Camera size={13} />{photoJobsBadge.waiting > 0 ? ` 읽는 중 ${photoJobsBadge.waiting}` : ''} {photoJobsOpen ? '▴' : '▾'}
            </button>
          )}
        </span>
      </div>
      {aiPhoto && (
        <TaxPhotoJobs
          cands={photoCands}
          open={photoJobsOpen}
          onOpen={() => setPhotoJobsOpen(true)}
          onApply={applyPhotoJobText}
          onBadge={setPhotoJobsBadge}
        />
      )}
      <table className="w-full text-[11px] text-center">
        <thead className="bg-[#1e293b] text-gray-400 border-b border-gray-600">
          <tr>
            <th className="py-2 px-3 text-left sticky left-0 z-20 bg-[#1e293b] min-w-[170px] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)]">종목</th>
            {MONTHS.map((m, i) => !isMonthHidden(i) && (
              <th key={m} className="py-2 px-1 min-w-[128px] font-normal relative">
                {monthHideStrip(i)}
                {m}
              </th>
            ))}
            <th className="py-2 px-2 min-w-[96px] text-yellow-500 font-bold">연합계</th>
          </tr>
        </thead>
        <tbody>
          {stockRows.map(({ stock, events, sortedEventsWithAvg, buySummary, sellSummary, avgBuy, purchases, sales, currentQty, curPrice, monthData, annualExpected, avgTaxBaseAdj }) => {
            const isExpanded = expandedCode === stock.code;
            // 계산기 행을 월별로 묶어 지난 달은 접는다(표시만 — 계산은 sortedEventsWithAvg 전 행 그대로).
            const monthGroups = isExpanded ? groupTaxRowsByMonth(sortedEventsWithAvg, currentYm, r => r.evt.date) : [];
            const monthHeads = showTaxMonthHeads(monthGroups);
            const isCalcMonthOpen = (g) => taxMonthOpen(g, calcMonthOpen[`${stock.code}|${g.ym}`]);
            const pastGroups = monthGroups.filter(g => g.past);
            const pastClosed = pastGroups.filter(g => !isCalcMonthOpen(g)).length;
            const calcRows = monthHeads
              ? monthGroups.flatMap(g => {
                const open = isCalcMonthOpen(g);
                return [{ monthHead: g, open }, ...(open ? g.rows : [])];
              })
              : sortedEventsWithAvg;
            return (
              <React.Fragment key={stock.code}>
                <tr className="border-b border-gray-700/40 hover:bg-gray-800/20">
                  <td className="py-2 px-3 text-left sticky left-0 z-20 bg-[#1e293b] [box-shadow:2px_0_6px_rgba(0,0,0,0.5)]">
                    <div className="mb-1 flex items-center gap-1 flex-wrap">
                      <a
                        href={funetfEtfUrl(stock.code)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] px-2 py-0.5 rounded border border-gray-700/60 text-gray-400 hover:text-gray-200 hover:border-gray-500 hover:bg-gray-800/40 inline-flex items-center gap-1 transition"
                        title={`FunETF 상세 페이지 — ${stock.name || stock.code}`}
                      >
                        <ExternalLink size={10} /> FunETF
                      </a>
                      {stock.__orphan && (
                        <span className="text-[8px] px-1 py-0.5 rounded border border-rose-500/40 text-rose-300/80 font-bold leading-none" title="포트폴리오에서 삭제된 종목 — 입력한 과표 기록은 보존됩니다">삭제됨</span>
                      )}
                      {stock.__orphan && deletePortfolioTaxData && (
                        <button
                          onClick={async () => {
                            const ok = confirmDialog
                              ? await confirmDialog(`'${stock.name || stock.code}'의 과표 입력 기록을 영구 삭제할까요?`, '삭제')
                              : true;
                            if (ok) deletePortfolioTaxData(portfolio.id, stock.code);
                          }}
                          title="이 종목의 과표 입력 기록 영구 삭제"
                          className="ml-auto text-gray-600 hover:text-red-400 transition-colors"
                        ><Trash2 size={11} /></button>
                      )}
                    </div>
                    <button
                      onClick={() => setExpandedCode(isExpanded ? null : stock.code)}
                      className="flex items-start gap-1.5 text-left w-full hover:text-amber-300"
                    >
                      {isExpanded
                        ? <ChevronDown size={12} className="text-amber-400 mt-0.5 shrink-0" />
                        : <ChevronRight size={12} className="text-gray-500 mt-0.5 shrink-0" />}
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] text-gray-100 font-medium truncate">{stock.name || stock.code}</div>
                        <div className="text-[9px] text-gray-500 tabular-nums">
                          {stock.code} · 보유 {currentQty.toLocaleString()}주
                          {events.length > 0 && (
                            <span className="text-sky-400/70 ml-1">· 이벤트 {events.length}건</span>
                          )}
                        </div>
                      </div>
                    </button>
                  </td>
                  {monthData.map((d, i) => !isMonthHidden(i) && (
                    <td key={d.ym} className="py-1 px-1 align-top">
                      <div className="space-y-0.5">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={d.exVal ?? ''}
                          onChange={e => updateTaxBaseExPrice(portfolio.id, stock.code, d.ym, e.target.value)}
                          placeholder="배당 과표"
                          className={exInputCls}
                          title="배당락일 과표기준가 (1주당)"
                        />
                        <div className="text-[9px] text-gray-500 tabular-nums text-right px-0.5" title={d.exCut ? `배당락일(${d.exCut}) 전날 장 마감 보유 주식수 — 분배금·과세가 붙는 수량` : '해당 월 말 기준 보유 주식수'}>
                          보유 {d.monthQty.toLocaleString()}주
                        </div>
                        <div className="relative">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={
                              d.manualAvgVal !== undefined
                                ? d.manualAvgVal
                                : (d.computedAvgVal ? fmtTaxBase(d.computedAvgVal) : '')
                            }
                            onChange={e => {
                              const val = e.target.value;
                              updateTaxBaseAvgPrice(portfolio.id, stock.code, d.ym, val === '' ? null : val);
                            }}
                            placeholder={d.computedAvgVal ? '자동' : '평균 과표'}
                            className={
                              avgInputCls +
                              (d.manualAvgVal === undefined && d.computedAvgVal ? ' opacity-60' : '')
                            }
                            title={
                              d.manualAvgVal === undefined && d.computedAvgVal
                                ? '이벤트 기반 자동 계산 (수정하면 수동 저장, 빈칸으로 되돌리기)'
                                : '평균 과표 (수동 입력)'
                            }
                          />
                        </div>
                        {d.manualAvgVal === undefined && d.computedAvgVal ? (
                          <div className="text-[8px] text-sky-500/50 text-right px-0.5">자동</div>
                        ) : d.manualAvgVal !== undefined && d.computedAvgVal ? (
                          <button
                            onClick={() => updateTaxBaseAvgPrice(portfolio.id, stock.code, d.ym, null)}
                            className="text-[8px] text-sky-500/60 hover:text-sky-400 text-right px-0.5 block w-full"
                            title="이벤트 기반 자동 계산값으로 되돌리기"
                          >↺ 자동</button>
                        ) : null}
                        {/* 실제 과세금 역산 조정 — 적용됨 배지(해제 가능) / 미적용이면 제안 버튼.
                            ⚠️ 툴팁 문구는 avgAdjTooltip 공유 포매터로만 만든다(월 입금 내역과 같은 설명). */}
                        {d.adjApplied && (
                          <button
                            onClick={() => updateTaxBaseAvgAdj && updateTaxBaseAvgAdj(portfolio.id, stock.code, d.ym, null)}
                            title={avgAdjTooltip({
                              kind: d.adj.kind, value: safeNum(d.adj.value), exTaxBase: safeNum(d.adj.exTaxBase ?? d.exNum),
                              taxAmount: safeNum(d.adj.taxAmount), qty: safeNum(d.adj.qty), exDate: d.adj.exDate,
                              prevAvg: safeNum(d.adj.prevAvg), applied: true, at: d.adj.at, qtySource: d.adj.qtySource,
                              screenQty: d.monthQty,
                            }) + '\n\n(클릭하면 조정을 해제하고 매매 이벤트 기준으로 되돌립니다)'}
                            className="w-full text-[8px] text-amber-300/90 hover:text-amber-200 text-right px-0.5 block leading-tight"
                          >⚑ 조정됨 {d.adj.kind === 'lowerBound' ? '(하한)' : ''}</button>
                        )}
                        {d.obs && d.obs.qtyTrusted && !d.anchorDate && !d.adjApplied && (
                          <div
                            className="text-[8px] text-gray-500 text-right px-0.5 leading-tight"
                            title={'실제 과세 ' + formatCurrency(d.obs.taxAmount) + '이 입력돼 있지만 이 달의 배당락일을 몰라 조정 기준일을 정할 수 없습니다.\n\n분배금 현황 표에서 새로고침하면 배당락일이 채워집니다.\n(말일로 대신하면 배당락일 이후 매수가 평균 과표에서 소각되어 더 큰 오차가 납니다)'}
                          >실제 과세 {formatCurrency(d.obs.taxAmount)}<br />· 배당락일 필요</div>
                        )}
                        {d.obs && !d.obs.qtyTrusted && !d.adjApplied && (
                          <div
                            className="text-[8px] text-gray-500 text-right px-0.5 leading-tight"
                            title={'실제 과세 ' + formatCurrency(d.obs.taxAmount) + '이 입력돼 있지만 과세 대상 주식수를 알 수 없어 평균 과표를 역산하지 않았습니다.\n\n월 입금 내역에서 세후 분배금을 함께 입력하거나, 수량 칸에 주식수를 직접 지정하면 조정값이 계산됩니다.\n(세후 금액이 비어 있으면 세전 = 과세금뿐이라 수량이 실제의 수십 분의 1로 역산됩니다)'}
                          >실제 과세 {formatCurrency(d.obs.taxAmount)}<br />· 수량 확인 필요</div>
                        )}
                        {d.showSuggest && (
                          <button
                            onClick={() => {
                              if (!updateTaxBaseAvgAdj) return;
                              // ⚠️ 수동 평균 과표가 있으면 자동값을 덮으므로 함께 지운다 —
                              //    안 지우면 적용해도 화면이 그대로인데 배지만 바뀐다.
                              if (d.manualBlocks) updateTaxBaseAvgPrice(portfolio.id, stock.code, d.ym, null);
                              updateTaxBaseAvgAdj(portfolio.id, stock.code, d.ym, {
                                value: d.suggest.value,
                                kind: d.suggest.kind,
                                exTaxBase: d.exNum,
                                taxAmount: d.obs.taxAmount,
                                qty: d.obs.qty,
                                exDate: d.anchorDate,
                                prevAvg: d.avgNum,
                                qtySource: d.obs.qtyIsManual ? 'manual' : 'derived',
                                at: getTodayKST(),
                              });
                            }}
                            title={avgAdjTooltip({
                              kind: d.suggest.kind, value: d.suggest.value, exTaxBase: d.exNum,
                              taxAmount: d.obs.taxAmount, qty: d.obs.qty, exDate: d.anchorDate,
                              prevAvg: d.avgNum, applied: false, qtySource: d.obs.qtyIsManual ? 'manual' : 'derived',
                              screenQty: d.monthQty,
                            })
                              + (d.manualBlocks
                                ? '\n\n⚠ 이 달에 직접 입력한 평균 과표(' + fmtTaxBase(d.avgNum) + ')가 있습니다.\n   적용하면 그 값은 지워지고 조정값이 대신 쓰입니다.'
                                : '')
                              + '\n\n(클릭하면 이 값으로 평균 과표를 조정합니다)'}
                            className="w-full text-[8px] text-amber-400 hover:text-amber-300 text-right px-0.5 block leading-tight border border-amber-600/40 rounded hover:border-amber-500/70"
                          >
                            실제 과세 {formatCurrency(d.obs.taxAmount)}
                            <br />→ {d.suggest.kind === 'lowerBound' ? '≥' : ''}{fmtTaxBase(d.suggest.value)} 적용
                          </button>
                        )}
                        {d.tbBlank > 0 && (
                          <div className="text-[8px] text-amber-400/90 text-right px-0.5 leading-tight" title={'과표기준가가 빈 매수 ' + d.tbBlank + '건은 평균 과표에 넣지 않았습니다(0원으로 넣으면 평균이 무너집니다).\n매매 행의 과표 칸을 채우면 그 값으로 다시 계산합니다.'}>
                            과표 빈칸 {d.tbBlank}건
                          </div>
                        )}
                        {d.avgUnknown ? (
                          <div className="text-[9px] text-gray-500 text-right px-0.5" title="평균 과표를 몰라 예상 과세를 계산하지 않았습니다">평균 과표 필요</div>
                        ) : (
                          <>
                            <div className="text-[9px] text-sky-300 tabular-nums text-right px-0.5" title="과세 과표 = 배당 과표 − 평균 과표 (1주당)">
                              과세 {fmtTaxBase(d.taxBasePerShare)}
                            </div>
                            <div className="text-[10px] text-emerald-400 tabular-nums text-right px-0.5 font-medium" title="예상 과세 = max(0, 과세 과표) × 보유 주식수">
                              예상 {formatCurrency(d.expected)}
                            </div>
                          </>
                        )}
                      </div>
                    </td>
                  ))}
                  <td className="py-1 px-2 text-center tabular-nums align-top">
                    <div className="text-[11px] text-emerald-400 font-semibold">{annualExpected > 0 ? formatCurrency(annualExpected) : '-'}</div>
                  </td>
                </tr>
                {isExpanded && (
                  <tr className="bg-[#0b1322] border-b border-gray-700/40">
                    <td colSpan={visibleMonthCount + 2} className="p-0 align-top">
                      <div className="sticky left-0 px-4 py-3" style={{ width: viewportW || undefined }}>
                      <div className="border border-gray-700/60 rounded-lg bg-gray-900/40">
                        <div className="flex items-center gap-2 px-3 py-1.5 border-b border-gray-800">
                          <span className="text-[11px] font-semibold text-gray-200">평균 과표 계산기</span>
                          <span className="text-[10px] text-gray-500">{events.length}건</span>
                          <button
                            onClick={() => addEvent(stock.code, events)}
                            className="text-[10px] px-2 py-0.5 rounded border border-blue-700/60 text-blue-400 hover:text-blue-300 hover:border-blue-500 inline-flex items-center gap-1"
                          >
                            <Plus size={10} /> 행 추가
                          </button>
                          <button
                            onClick={() => resetPaste(pasteFor === stock.code ? null : stock.code)}
                            className={'text-[10px] px-2 py-0.5 rounded border inline-flex items-center gap-1 ' + (pasteFor === stock.code
                              ? 'border-violet-500 text-violet-200 bg-violet-900/30'
                              : 'border-violet-700/60 text-violet-300 hover:text-violet-200 hover:border-violet-500')}
                            title="사진으로 넣기 — 주문내역(체결내역)·종목 정보 「과세」 화면 사진을 올리면 프로그램이 글자를 읽어(AI 없이) 날짜별 매수·매도 수량, 평균 단가, 과표기준가, 배당 과표를 바로 넣습니다 — 못 읽으면 AI가 읽습니다"
                            aria-label="사진으로 넣기"
                          >
                            <Camera size={13} />
                          </button>
                          {monthHeads && pastGroups.length > 0 && (
                            <button
                              onClick={() => setCalcMonthsOpen(stock.code, pastGroups, pastClosed > 0)}
                              className="text-[10px] px-2 py-0.5 rounded border border-gray-700/60 text-gray-400 hover:text-gray-200 hover:border-gray-500 inline-flex items-center gap-1"
                              title={pastClosed > 0 ? '지난 달 기록을 모두 펼칩니다' : '지난 달 기록을 모두 접습니다 (기록은 지워지지 않습니다)'}
                            >
                              {pastClosed > 0 ? <ChevronRight size={10} /> : <ChevronDown size={10} />}
                              지난 달 {pastGroups.length}개월 · {pastClosed > 0 ? '모두 펼치기' : '모두 접기'}
                            </button>
                          )}
                        </div>
                        {pasteFor === stock.code && (() => {
                          const parsed = parseTaxCalcPaste(pasteText, getTodayKST());
                          const plan = planTaxCalcPaste(parsed, events).map(r => (r.status === 'ask' && pastePicks[`${r.date}|${r.side}`] ? { ...r, pick: pastePicks[`${r.date}|${r.side}`] } : r));
                          const counts = pasteCounts(plan);
                          const more = pasteMore(plan);
                          const prompt = buildPastePrompt({ name: stock.name || '', code: stock.code, year: Number(getTodayKST().slice(0, 4)) });
                          const pr = photoRun;
                          const busy = pr.phase === 'ocr' || pr.phase === 'shrink' || pr.phase === 'read';
                          const pct = (f) => `${Math.round((Number(f) || 0) * 100)}%`;
                          // 프로그램(OCR)으로 넣은 뒤 — 확인 필요한 줄·뺀 다른 종목 · 'AI로 검수'(사진을 AI에 한 번 더 — 2순위)
                          const ocrNotes = (r) => (r.via === 'ocr' || r.ocr) && (
                            <div className="space-y-1 text-[10px]">
                              {r.via === 'ocr' && <div className="text-gray-500">프로그램 글자 인식으로 읽었습니다(AI 없이 · 무료 · 사진은 기기 밖으로 나가지 않았습니다)</div>}
                              {r.via === 'ai' && r.ocr && <div className="text-gray-500">프로그램 글자 인식으로 이 종목 체결을 찾지 못해 AI로 읽었습니다</div>}
                              {r.via === 'ocr' && r.other > 0 && <div className="text-gray-500">다른 종목 체결 {r.other}건은 뺐습니다</div>}
                              {r.via === 'ocr' && r.otherScreens > 0 && <div className="text-amber-400/90">다른 종목의 과세 화면 {r.otherScreens}장은 넣지 않았습니다 — 화면 위 종목 이름을 확인해 주세요</div>}
                              {r.via === 'ocr' && r.checks && r.checks.length > 0 && (
                                <div className="text-amber-400/90 space-y-0.5">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span>확인 필요 {r.checks.length}줄은 넣지 않았습니다 — 아래 붙여넣기 칸에서 고쳐 '넣기'를 누르세요</span>
                                    {pastePhotos.length > 0 && (
                                      <button
                                        onClick={() => readPhotosAndApply(stock, pastePhotos.map(p => p.file), { ai: true })}
                                        className="px-2 py-0.5 rounded border border-violet-500 text-violet-100 bg-violet-800/40 hover:bg-violet-700/50"
                                        title="같은 사진을 AI(구글 Gemini)에 한 번 더 읽힙니다 — 이미 넣은 날은 다시 넣지 않습니다"
                                      >
                                        AI로 검수
                                      </button>
                                    )}
                                  </div>
                                  {r.checks.slice(0, 5).map((c, i) => <div key={i} className="font-mono text-gray-400">{c.line} <span className="text-amber-400/80 font-sans">({c.why})</span></div>)}
                                  {r.checks.length > 5 && <div className="text-gray-500">… 외 {r.checks.length - 5}줄</div>}
                                </div>
                              )}
                            </div>
                          );
                          // 과세 화면 사진은 날짜가 많다 — 그날 매매 행이 없는 날(넣을 곳 없음)은 표에서 빼고 한 줄로만.
                          const planTable = (all, onPick = null, preview = false) => {
                            const rows = (all || []).filter(r => !(r.side === null && r.note === '그날 매매 행 없음'));
                            const idle = (all || []).length - rows.length;
                            const asks = rows.filter(r => r.status === 'ask');
                            return (<>
                            {rows.length > 0 && <table className="text-[10px] border-collapse">
                              <thead className="text-gray-500 border-b border-gray-700/50">
                                <tr>
                                  <th className="text-left py-0.5 pr-3 font-normal">일자</th>
                                  <th className="text-left py-0.5 pr-3 font-normal">구분</th>
                                  <th className="text-right py-0.5 pr-3 font-normal">수량</th>
                                  <th className="text-right py-0.5 pr-3 font-normal">단가</th>
                                  <th className="text-right py-0.5 pr-3 font-normal">과표기준가</th>
                                  <th className="text-left py-0.5 pr-3 font-normal">처리</th>
                                </tr>
                              </thead>
                              <tbody>
                                {rows.map((r, i) => (
                                  <tr key={i} className="border-b border-gray-800/40 last:border-0">
                                    <td className="py-0.5 pr-3 tabular-nums text-gray-300">{r.date}</td>
                                    <td className={'py-0.5 pr-3 ' + (r.side === 'sell' ? 'text-rose-400' : r.side === 'buy' ? 'text-emerald-400' : 'text-gray-500')}>
                                      {r.side === 'sell' ? '매도' : r.side === 'buy' ? '매수' : '-'}
                                      {r.fills > 1 && <span className="text-gray-500 ml-1">({r.fills}건 합침)</span>}
                                    </td>
                                    <td className="py-0.5 pr-3 text-right tabular-nums text-gray-200">{r.qty > 0 ? r.qty.toLocaleString() : '-'}</td>
                                    <td className="py-0.5 pr-3 text-right tabular-nums text-orange-300">{fmtPastePrice(r.price)}</td>
                                    <td className="py-0.5 pr-3 text-right tabular-nums text-sky-300">{fmtPastePrice(r.taxBase)}</td>
                                    <td className="py-0.5 pr-3">
                                      <span className={(PASTE_STATUS[r.status] || PASTE_STATUS.same).cls}>{(PASTE_STATUS[r.status] || PASTE_STATUS.same).label}</span>
                                      {r.status === 'ask' && r.cur && <span className="text-gray-400 ml-1.5">계산기 {r.cur.qty.toLocaleString()}주</span>}
                                      {r.status === 'grow' && r.already > 0 && <span className="text-gray-500 ml-1.5">이미 넣은 줄 {r.already}개 뺌</span>}
                                      {r.note && <span className="text-amber-400/80 ml-1.5">{r.note}</span>}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>}
                            {asks.length > 0 && (
                              <div className="max-w-[720px] rounded border border-amber-600/40 bg-amber-950/20 px-2 py-1 text-[11px]">
                                <div className="text-amber-300/90">계산기와 수량이 다른 날</div>
                                <div className="divide-y divide-gray-800">
                                  {asks.map((a, j) => <TaxAskRow key={j} a={a} canPick={!!onPick} preview={preview} onPick={(k) => onPick(a, k)} />)}
                                </div>
                              </div>
                            )}
                            {idle > 0 && <div className="text-[10px] text-gray-500">과표기준가를 읽은 날 중 매매 행이 없는 {idle}일은 넣을 곳이 없어 건너뛰었습니다</div>}
                            </>);
                          };
                          const exLines = (r) => r.exFill && r.exFill.length > 0 && (
                            <div className="text-[10px] space-y-0.5">
                              {r.exFill.map(x => (
                                <div key={x.ym} className={x.status === 'fill' ? 'text-sky-300' : 'text-gray-500'}>
                                  {Number(x.ym.slice(5))}월 배당 과표 {fmtPastePrice(x.value)} ({x.date.slice(5).replace('-', '.')} 전일배당전과표기준가격)
                                  {x.status === 'fill' ? ' — 넣음' : x.status === 'same' ? ' — 이미 같음' : ` — 입력된 값 ${fmtPastePrice(x.cur)}과 달라 그대로 둠`}
                                </div>
                              ))}
                            </div>
                          );
                          const skippedLine = (list) => list && list.length > 0 && (
                            <div className="text-[10px] text-gray-500">
                              읽지 못한 줄 {list.length}개 — {list.slice(0, 3).map(s => `"${s.line}"(${s.reason})`).join(', ')}{list.length > 3 ? ' …' : ''}
                            </div>
                          );
                          const readText = (t) => t && (
                            <details className="text-[10px] text-gray-500">
                              <summary className="cursor-pointer select-none hover:text-gray-300">{pr.via === 'ocr' ? '프로그램이 사진에서 읽은 글 보기' : 'AI가 사진에서 읽은 글 보기'}</summary>
                              <pre className="mt-1 max-w-[720px] whitespace-pre-wrap bg-gray-950 border border-gray-800 rounded px-2 py-1 text-gray-300 font-mono">{t}</pre>
                            </details>
                          );
                          return (
                            <div className="px-3 py-2 border-b border-gray-800 space-y-2 text-left">
                              <div className="flex items-center gap-2 flex-wrap text-[11px]">
                                <label
                                  className={'px-3 py-1.5 rounded border border-violet-400 text-white bg-violet-700/70 hover:bg-violet-600/80 inline-flex items-center gap-1.5 font-medium '
                                    + (busy ? 'opacity-50 pointer-events-none' : 'cursor-pointer')}
                                  title="사진 올리기(주문내역 · 과세 화면) — 휴대폰은 사진 보관함·사진 찍기·파일에서 고릅니다. 고르면 프로그램이 글자를 읽어(AI 없이) 바로 넣습니다 — 못 읽으면 AI가 읽습니다. 사진은 저장하지 않습니다."
                                  aria-label="사진 올리기(주문내역 · 과세 화면)"
                                >
                                  <Camera size={18} />
                                  <input type="file" accept={PASTE_PHOTO_ACCEPT} multiple disabled={busy} onChange={e => pickAndReadPhotos(stock, e)} className="sr-only" />
                                </label>
                                <span className="text-[10px] text-gray-500">
                                  사진을 고르면 프로그램이 글자를 읽어(AI 없이 · 무료) 주문내역은 날짜별 매수·매도 수량·평균 단가를, 종목 정보 「과세」 화면은 매매한 날의 과표기준가와 그 달 배당 과표를 바로 넣습니다 · 못 읽으면 AI가 읽습니다 · 여러 장은 한 번에 고르세요(최대 {PASTE_PHOTO_MAX}장)
                                </span>
                              </div>
                              {pastePhotos.length > 0 && (
                                <div className="flex items-center gap-2 flex-wrap">
                                  {pastePhotos.map(p => (
                                    <div key={p.url} className="relative">
                                      <img src={p.url} alt={p.file.name || '주문내역 사진'} className={'h-16 w-16 object-cover rounded border border-gray-700' + (busy ? ' opacity-60' : '')} />
                                      {!busy && (
                                        <button
                                          onClick={() => removePastePhoto(p.url)}
                                          className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-gray-900 border border-gray-600 text-gray-300 hover:text-white inline-flex items-center justify-center"
                                          title="이 사진 빼기"
                                          aria-label="이 사진 빼기"
                                        >
                                          <X size={11} />
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                              {pickNote && <div className="text-[10px] text-amber-400/90">{pickNote}</div>}
                              {busy && (
                                <div className="text-[11px] text-violet-200 inline-flex items-center gap-2" role="status">
                                  <span className="inline-block h-3 w-3 rounded-full border-2 border-violet-300 border-t-transparent animate-spin" />
                                  {pr.phase === 'ocr'
                                    ? (pr.stage === 'load'
                                      ? `글자 인식 엔진 받는 중… ${pct(pr.f)} (처음 한 번 약 17MB · AI 없이 기기에서 읽습니다)`
                                      : `사진 ${pr.i}/${pr.n}장 글자 읽는 중… ${pct(pr.f)} (사진은 기기 밖으로 나가지 않습니다)`)
                                    : `${pr.ocr ? '프로그램이 이 종목 체결을 찾지 못해 AI로 읽습니다 — ' : ''}${pr.phase === 'shrink' ? `사진 ${pr.n}장을 보낼 크기로 줄이는 중…` : `AI가 사진 ${pr.n}장을 읽는 중… 보통 10~30초 걸립니다`}`}
                                </div>
                              )}
                              {pr.phase === 'apply' && (
                                <div className="space-y-1.5">
                                  <div className="text-[11px] text-emerald-400 flex items-center gap-2 flex-wrap">
                                    <span>✓ 넣었습니다 — 추가 {pr.counts.add}행{pasteMore(pr.plan || []).grow > 0 ? ` · 그날 행 고침 ${pasteMore(pr.plan || []).grow}행` : ''}{pr.counts.fill > 0 ? ` · 빈칸 채움 ${pr.counts.fill}행` : ''}{pr.exFill && pr.exFill.some(x => x.status === 'fill') ? ` · 배당 과표 ${pr.exFill.filter(x => x.status === 'fill').length}개월` : ''}</span>
                                    {pr.undo && (
                                      <button
                                        onClick={undoPhotoApply}
                                        className="text-[10px] px-2 py-0.5 rounded border border-gray-600 text-gray-300 hover:text-white hover:border-gray-400 inline-flex items-center gap-1"
                                        title="방금 사진으로 넣은 것을 넣기 전으로 되돌립니다"
                                      >
                                        <RotateCcw size={10} /> 되돌리기
                                      </button>
                                    )}
                                  </div>
                                  {planTable(pr.plan, (a, k) => pickPhotoAsk(stock, a, k))}
                                  {exLines(pr)}
                                  {ocrNotes(pr)}
                                  {skippedLine(pr.skipped)}
                                  {readText(pr.text)}
                                </div>
                              )}
                              {pr.phase === 'same' && (
                                <div className="space-y-1.5">
                                  <div className="text-[11px] text-gray-300">{pasteMore(pr.plan || []).ask > 0 ? `계산기와 수량이 다른 날 ${pasteMore(pr.plan || []).ask}건` : '사진의 체결은 모두 이미 들어 있습니다 — 바꾼 것이 없습니다.'}</div>
                                  {planTable(pr.plan, (a, k) => pickPhotoAsk(stock, a, k))}
                                  {exLines(pr)}
                                  {ocrNotes(pr)}
                                  {skippedLine(pr.skipped)}
                                  {readText(pr.text)}
                                </div>
                              )}
                              {pr.phase === 'none' && (
                                <div className="space-y-1.5">
                                  <div className="text-[11px] text-amber-400">사진에서 이 종목({stock.name || stock.code})의 체결·과표기준가를 찾지 못했습니다 — 주문내역(체결내역) 화면이나 종목 정보의 「과세」 화면인지 확인해 주세요.</div>
                                  {ocrNotes(pr)}
                                  {pr.ocr && pr.ocr.checkText && <div className="text-[10px] text-amber-400/90">프로그램이 읽은 확인 필요 {pr.ocr.checks.length}줄을 아래 붙여넣기 칸에 넣어 두었습니다 — 고쳐서 '넣기'를 누르세요</div>}
                                  {skippedLine(pr.skipped)}
                                  {readText(pr.text)}
                                </div>
                              )}
                              {pr.phase === 'undone' && <div className="text-[11px] text-gray-300">되돌렸습니다 — 넣기 전으로 돌아갔습니다.</div>}
                              {pr.phase === 'error' && (
                                <div className="space-y-1.5">
                                  <div className="text-[11px] text-amber-400 flex items-center gap-2 flex-wrap">
                                    <span>{pr.code === 'bad' && pr.msg ? `${pr.msg} — 사진을 다시 골라 주세요.` : photoErrorText(pr.code)}</span>
                                    {pastePhotos.length > 0 && (
                                      <button
                                        onClick={() => readPhotosAndApply(stock, pastePhotos.map(p => p.file))}
                                        className="text-[10px] px-2 py-0.5 rounded border border-violet-500 text-violet-100 bg-violet-800/40 hover:bg-violet-700/50"
                                      >
                                        다시 읽기
                                      </button>
                                    )}
                                  </div>
                                  {pr.msg && pr.code !== 'bad' && <div className="text-[10px] text-gray-600 break-all">({pr.msg})</div>}
                                  {pr.ocr && (
                                    <div className="text-[10px] text-gray-500">
                                      프로그램 글자 인식으로는 이 종목 것을 찾지 못해 AI에 물었습니다{pr.ocr.checkText ? ` — 프로그램이 읽은 확인 필요 ${pr.ocr.checks.length}줄은 아래 붙여넣기 칸에 넣어 두었습니다` : ''}
                                    </div>
                                  )}
                                </div>
                              )}
                              <button
                                onClick={() => setPasteMore(v => !v)}
                                className="text-[10px] text-gray-500 hover:text-gray-300 inline-flex items-center gap-1"
                                aria-expanded={pasteMore}
                              >
                                {pasteMore ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
                                다른 방법 — 사진을 쓰시는 AI 앱으로 보내기 · AI 답 직접 붙여넣기
                              </button>
                              {pasteMore && (
                                <div className="pl-3 border-l border-gray-800 space-y-2">
                                  <div className="flex items-center gap-2 flex-wrap text-[11px]">
                                    <button
                                      disabled={pastePhotos.length === 0}
                                      onClick={() => sendPhotosToAI(prompt)}
                                      className="px-2.5 py-1 rounded border border-violet-500 text-violet-100 bg-violet-800/40 hover:bg-violet-700/50 inline-flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
                                      title="올린 사진과 부탁 문장을 휴대폰의 '공유' 창으로 쓰시는 AI 앱(Claude·ChatGPT·Gemini)에 보냅니다"
                                    >
                                      <Share2 size={12} /> AI 앱으로 보내기{pastePhotos.length > 0 ? ` (${pastePhotos.length}장)` : ''}
                                    </button>
                                    <button
                                      onClick={pasteFromClipboard}
                                      className="px-2.5 py-1 rounded border border-violet-500 text-violet-100 bg-violet-800/40 hover:bg-violet-700/50 inline-flex items-center gap-1"
                                      title="AI가 준 답을 길게 눌러 복사한 뒤 누르면 아래 칸에 들어갑니다"
                                    >
                                      <ClipboardPaste size={12} /> AI 답 붙여넣기
                                    </button>
                                    <button
                                      onClick={() => copyPastePrompt(prompt)}
                                      className="px-2 py-1 rounded border border-gray-700/60 text-gray-400 hover:text-gray-200 hover:border-gray-500"
                                      title={prompt}
                                    >
                                      {promptCopy === 'copied' ? '✓ 부탁 문장 복사됨' : 'AI 부탁 문장만 복사'}
                                    </button>
                                  </div>
                                  <div className="text-[10px] text-gray-500 leading-relaxed">
                                    사진 읽기가 안 될 때 — 위에서 올린 사진을 'AI 앱으로 보내기'로 쓰시는 AI 앱에 보내고, AI 답을 복사해 'AI 답 붙여넣기'를 누른 뒤 '넣기'를 누르세요.
                                  </div>
                                  {photoNote === 'sent' && (
                                    <div className="text-[10px] text-emerald-400">
                                      ✓ AI 앱으로 보냈습니다 — AI 앱에 부탁 문장이 안 보이면 입력 칸을 길게 눌러 붙여넣기 하세요{promptCopy === 'copied' ? '(복사해 두었습니다)' : ''}. 답을 받으면 복사해서 'AI 답 붙여넣기'를 누르세요.
                                    </div>
                                  )}
                                  {photoNote === 'cancel' && <div className="text-[10px] text-gray-400">보내기를 취소했습니다.</div>}
                                  {photoNote === 'fail' && <div className="text-[10px] text-amber-400">보내지 못했습니다 — 한 번 더 눌러 주세요.</div>}
                                  {photoNote === 'nosupport' && (
                                    <div className="text-[10px] text-amber-400">
                                      이 브라우저는 사진을 다른 앱으로 바로 보내지 못합니다 — 쓰시는 AI 앱이나 사이트(claude.ai 등)에 같은 사진을 직접 올리고, 부탁 문장을 붙여넣으세요{promptCopy === 'copied' ? '(부탁 문장은 복사했습니다)' : '(아래 칸의 부탁 문장을 복사하세요)'}.
                                    </div>
                                  )}
                                  {promptCopy === 'manual' && (
                                    <textarea
                                      readOnly
                                      value={prompt}
                                      rows={6}
                                      onFocus={e => e.target.select()}
                                      className="w-full max-w-[720px] bg-gray-950 border border-amber-700/50 rounded px-2 py-1 text-[10px] text-gray-300 font-mono"
                                      title="이 브라우저가 자동 복사를 막았습니다 — 눌러서 전체 선택 후 직접 복사하세요"
                                    />
                                  )}
                                  {clipNote === 'empty' && <div className="text-[10px] text-amber-400">복사된 글이 없습니다 — AI 답을 길게 눌러 복사한 뒤 다시 누르세요.</div>}
                                  {clipNote === 'fail' && <div className="text-[10px] text-amber-400">이 브라우저가 바로 붙여넣기를 막았습니다 — 아래 칸을 길게 눌러 '붙여넣기'를 누르세요.</div>}
                                  <textarea
                                    ref={pasteBoxRef}
                                    value={pasteText}
                                    onChange={e => { setPasteText(e.target.value); setClipNote(''); }}
                                    rows={5}
                                    placeholder={PASTE_PLACEHOLDER}
                                    className="w-full max-w-[720px] bg-gray-950 border border-gray-700 rounded px-2 py-1 text-[11px] text-gray-200 font-mono placeholder:text-gray-600 focus:outline-none focus:border-violet-500"
                                  />
                                  {plan.length > 0 && planTable(plan, (a, k) => setPastePicks(m => ({ ...m, [`${a.date}|${a.side}`]: k })), true)}
                                  {skippedLine(parsed.skipped)}
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <button
                                      disabled={counts.add + counts.fill + more.grow === 0}
                                      onClick={() => applyPaste(stock, events, plan)}
                                      className="text-[10px] px-2.5 py-0.5 rounded border border-violet-500 text-violet-100 bg-violet-800/40 hover:bg-violet-700/50 disabled:opacity-40 disabled:cursor-not-allowed"
                                    >
                                      넣기 · 추가 {counts.add}행{more.grow > 0 ? ` · 그날 행 고침 ${more.grow}행` : ''}{counts.fill > 0 ? ` · 빈칸 채움 ${counts.fill}행` : ''}
                                    </button>
                                  </div>
                                </div>
                              )}
                              <div className="flex items-center gap-2 flex-wrap">
                                <button
                                  onClick={() => resetPaste(null)}
                                  className="text-[10px] px-2 py-0.5 rounded border border-gray-700/60 text-gray-400 hover:text-gray-200 hover:border-gray-500"
                                >
                                  닫기
                                </button>
                                <span className="text-[10px] text-gray-600">이미 매수·매도가 있는 날은 수량이 다르면 고른 것만 넣습니다 · 같은 날·같은 수량 행은 빈 단가·과표기준가만 채웁니다 · 이미 입력된 값은 덮지 않습니다 · 사진은 저장하지 않습니다</span>
                              </div>
                            </div>
                          );
                        })()}
                        {events.length === 0 ? (
                          <div className="text-[10px] text-gray-600 text-center py-4">
                            이벤트가 없습니다. '행 추가'로 매입/매도를 입력하세요.
                          </div>
                        ) : (
                          <>
                            {/* 가로 스크롤은 표에만 — 하단 요약 바를 이 컨테이너에 넣으면 열이 많을 때 함께 밀린다 */}
                            <div className="overflow-x-auto">
                              <table className="text-[10px] border-collapse">
                                <thead className="text-gray-500 border-b border-gray-700/50">
                                  <tr>
                                    <th className="text-left py-1 pl-2 pr-1 font-normal w-[108px]">일자</th>
                                    <th className="text-right py-1 px-1 font-normal w-[84px]">
                                      전일 수량
                                      <span className="text-gray-600 font-normal ml-0.5" title="자산검증 전일 수량 자동 조회">↺</span>
                                    </th>
                                    <th className="text-right py-1 px-1 font-normal w-[68px]" title="매수=양수 / 매도=음수">매매수량</th>
                                    <th className="text-right py-1 px-1 font-normal w-[92px] text-orange-400/70" title="매수 행 = 매입단가 / 매도 행 = 매도단가(그날의 종가)">매입/매도단가</th>
                                    <th className="text-right py-1 px-1 font-normal w-[104px]" title="매수 = 매매수량 × 매입단가 / 매도 = 매도수량 × 매도단가">매입/매도금액</th>
                                    <th
                                      className="text-right py-1 px-1 font-normal w-[128px]"
                                      title={`매수 행 = 현재가격 × 매매수량 (그 매입 수량의 현재 평가금액) — 아직 팔지 않은 미실현 평가손익
매도 행 = 실현손익 = 매도금액 − 매입원가 = (매도단가 − 기준단가) × 매도수량
기준단가 = 최저가 우선 매칭 — 그 매도 시점까지 남아 있는 매수분 중 가장 싼 것부터 매도수량만큼 배정하고, 모자라면 그 다음으로 싼 매수분을 씁니다
⚠ 분석용 원가법입니다 — 세법상 이동평균법이 아니므로 오른쪽 과세 3열과 결론이 다를 수 있습니다(실현손익 '이익' + 과세 '비과세'가 정상)
배정할 매수분이 모자라면(매수 이력 부족) 러닝 평균 매입단가로, 매수 행에 매입단가·일자가 비어 있으면 '과세 금액(단가)'의 평균단가로 폴백하고 * 를 붙입니다
이익 빨강 / 손실 파랑`}
                                    >
                                      현재 평가 / 실현손익
                                      <div className="text-[8px] text-gray-600 font-normal tabular-nums">
                                        {curPrice > 0 ? `현재가 ${curPrice.toLocaleString()}원` : '현재가 없음 (실현손익은 계산됨)'}
                                      </div>
                                      <div className="text-[8px] font-normal text-rose-300/60">매도 = 실현손익 · 최저가 우선</div>
                                    </th>
                                    <th className="text-right py-1 px-1 font-normal w-[88px]">과표기준가</th>
                                    <th className="text-right py-1 px-1 font-normal w-[80px]">평균 과표</th>
                                    <th className="text-right py-1 px-1 font-normal w-[100px] text-emerald-400/70" title="과표 기준 과세표준 = (매도 과표기준가 − 평균 과표) × 매도주식수, 0 이하면 비과세">과세 금액(과표)</th>
                                    <th
                                      className="text-right py-1 px-1 font-normal w-[110px] text-emerald-400/70"
                                      title={
                                        '단가 기준 과세표준 = (매도단가 − 평균단가) × 매도주식수, 0 이하면 비과세'
                                        + (avgBuy.source !== 'none' ? `\n평균단가 출처: ${AVG_SRC_LABEL[avgBuy.source]}` : '')
                                        + (avgBuy.alt > 0 ? `\n계산기 매수 평균: ${fmtTaxBase(avgBuy.alt)}원` : '')
                                        + (avgBuy.verify === 'mismatch' ? '\n⚠ 두 값이 5% 이상 다릅니다 — 포트폴리오의 보유수량·투자금액이 매도 반영과 어긋났을 수 있습니다' : '')
                                        + (avgBuy.verify === 'none' ? '\n⚠ 계산기 매수 평균이 없어(매수 행 없음 또는 매입단가·일자 미입력) 이 값을 교차검증할 수 없습니다 — 매도를 포트폴리오 표에 반영할 때 보유수량만 줄이고 투자금액을 그대로 두면 구매단가가 실제보다 커집니다' : '')
                                      }
                                    >
                                      과세 금액(단가)
                                      <div className={`text-[8px] font-normal tabular-nums ${avgBuy.verify === 'mismatch' ? 'text-amber-400/80' : 'text-gray-600'}`}>
                                        {avgBuy.value > 0
                                          ? `평균단가 ${fmtTaxBase(avgBuy.value)}원${avgBuy.verify === 'mismatch' ? ' ⚠' : ''}`
                                          : avgBuy.source === 'unreliable' ? '평균단가 불확실' : '평균단가 없음'}
                                      </div>
                                      {avgBuy.value > 0 && (
                                        <div className={`text-[8px] font-normal ${avgBuy.verify === 'none' ? 'text-amber-400/60' : 'text-gray-700'}`}>
                                          {AVG_SRC_SHORT[avgBuy.source]}{avgBuy.verify === 'none' ? ' · 교차검증 불가' : ''}
                                        </div>
                                      )}
                                    </th>
                                    <th className="text-right py-1 px-1 font-normal w-[96px] text-amber-300/70" title="실제 과세 = 과표 기준·단가 기준이 모두 0보다 클 때만 과세. 금액은 둘 중 작은 쪽(min)">실제 과세</th>
                                    <th className="py-1 px-1 w-[20px]"></th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {calcRows.map((row) => {
                                    if (row.monthHead) {
                                      const g = row.monthHead;
                                      const sm = taxMonthSummary(g.rows);
                                      return (
                                        <tr
                                          key={`month-${g.ym || 'none'}`}
                                          onClick={() => g.ym && toggleCalcMonth(stock.code, g.ym, !row.open)}
                                          className={`border-b border-gray-800/60 bg-gray-800/25 select-none ${g.ym ? 'cursor-pointer hover:bg-gray-800/50' : ''}`}
                                          title={g.ym ? (row.open ? `${taxMonthLabel(g.ym)} 기록 접기` : `${taxMonthLabel(g.ym)} 기록 펼치기 — 접어도 기록과 계산은 그대로입니다`) : '일자가 없는 행 — 일자를 넣으면 그 달로 옮겨집니다'}
                                        >
                                          <td colSpan={12} className="py-1 pl-2 pr-2">
                                            <div className="flex items-center gap-x-2.5 gap-y-0.5 flex-wrap text-[10px]">
                                              {row.open
                                                ? <ChevronDown size={10} className="text-amber-400/80 shrink-0" />
                                                : <ChevronRight size={10} className="text-gray-500 shrink-0" />}
                                              <span className={`font-semibold ${g.past ? 'text-gray-300' : 'text-amber-300'}`}>{taxMonthLabel(g.ym)}</span>
                                              <span className="text-gray-500">{sm.count}건</span>
                                              {sm.buyQty > 0 && <span className="text-gray-500">매수 <span className="text-emerald-400/80 tabular-nums">{sm.buyQty.toLocaleString()}주</span></span>}
                                              {sm.sellQty > 0 && <span className="text-gray-500">매도 <span className="text-rose-400/80 tabular-nums">{sm.sellQty.toLocaleString()}주</span></span>}
                                              {g.ym && <span className="text-gray-500" title="그 달 마지막 행까지의 누적 보유 (계산기 매매수량 합)">보유 <span className="text-gray-300 tabular-nums">{sm.endQty.toLocaleString()}주</span></span>}
                                              {g.ym && sm.endAvg > 0 && <span className="text-gray-500" title="그 달 마지막 행의 평균 과표">평균 과표 <span className="text-sky-300/80 tabular-nums">{fmtTaxBase(sm.endAvg)}</span></span>}
                                              {sm.realizedCount > 0 && (
                                                <span className="text-gray-500" title="그 달 매도 행 실현손익의 합 (최저가 우선 · 분석용)">실현손익 <span className={`tabular-nums ${sm.realized >= 0 ? 'text-red-400/80' : 'text-blue-400/80'}`}>{(sm.realized >= 0 ? '+' : '') + formatCurrency(Math.round(sm.realized))}</span></span>
                                              )}
                                              {!row.open && <span className="text-gray-600 ml-auto">눌러서 펼치기</span>}
                                            </div>
                                          </td>
                                        </tr>
                                      );
                                    }
                                    const { evt, runningAvg, basis, basisDiverged, realized: rz } = row;
                                    const changeNum = safeNum(evt.change);
                                    const isSell = changeNum < 0;
                                    const isBuy = changeNum > 0;
                                    // 매입금액 = 매매수량 × 매입단가 / 현재 평가 = 현재가 × 매매수량 (둘 다 매수 행만)
                                    const buyPrice = safeNum(evt.purchasePrice);
                                    const buyAmount = isBuy && buyPrice > 0 ? changeNum * buyPrice : 0;
                                    const buyEval = isBuy && curPrice > 0 ? changeNum * curPrice : 0;
                                    const rowProfit = buyAmount > 0 && curPrice > 0 ? buyEval - buyAmount : null;
                                    const rowProfitRate = rowProfit !== null ? (rowProfit / buyAmount) * 100 : null;
                                    // ⚠️ 매도단가는 evt.sellPrice, 매입단가는 evt.purchasePrice — 화면은 한 칸이지만
                                    //    저장 필드는 분리한다. 한 필드를 공유하면 매매수량 부호를 정정하는 순간
                                    //    (예: -630 오타를 +630으로) 저장된 값이 반대 의미로 재해석돼, 입력한 적 없는
                                    //    매입단가가 매수 요약·손익을 오염시키거나 그 반대가 된다.
                                    const sellUnit = safeNum(evt.sellPrice);
                                    const priceField = isSell ? 'sellPrice' : 'purchasePrice';
                                    const priceRaw = evt[priceField];
                                    // 매도 1건의 과세 3종(과표 기준 · 단가 기준 · 실제 과세)
                                    const sc = computeSellTaxRow({
                                      change: evt.change,
                                      taxBasePrice: evt.taxBasePrice,
                                      sellPrice: evt.sellPrice,
                                      avgTaxBase: runningAvg,
                                      avgBuyPrice: avgBuy.value,
                                    });
                                    return (
                                      <tr key={evt.id} className="border-b border-gray-800/40 last:border-0 hover:bg-gray-800/10">
                                        <td className="py-1 pl-2 pr-0.5">
                                          <input
                                            type="date"
                                            value={evt.date || ''}
                                            onChange={e => handleEventDateChange(stock, events, evt.id, e.target.value)}
                                            className="bg-gray-900 border border-gray-700 focus:border-amber-500 rounded px-1 py-0.5 text-[10px] text-gray-100 outline-none w-[100px]"
                                          />
                                        </td>
                                        <td className="py-1 px-1">
                                          <div className="flex items-center gap-0.5">
                                            <input
                                              type="text"
                                              inputMode="numeric"
                                              value={evt.prevQty !== undefined && evt.prevQty !== null && evt.prevQty !== '' ? evt.prevQty : ''}
                                              onChange={e => updateEvent(stock.code, events, evt.id, 'prevQty', e.target.value)}
                                              placeholder="0"
                                              className={numInputCls + ' flex-1 min-w-0'}
                                              title="전일 보유 수량 (직접 입력 가능)"
                                            />
                                            <button
                                              onClick={() => refetchPrevQty(stock, events, evt)}
                                              className="text-gray-600 hover:text-sky-400 p-0.5 rounded shrink-0 transition"
                                              title="자산검증에서 전일 수량 재조회"
                                            ><RotateCcw size={9} /></button>
                                          </div>
                                        </td>
                                        <td className="py-1 px-1">
                                          <input
                                            type="text"
                                            inputMode="numeric"
                                            value={evt.change !== undefined && evt.change !== '' ? evt.change : ''}
                                            onChange={e => updateEvent(stock.code, events, evt.id, 'change', e.target.value)}
                                            placeholder="0"
                                            className={numInputCls + (isSell ? ' !text-rose-400' : isBuy ? ' !text-emerald-400' : '')}
                                            title="매수=양수, 매도=음수"
                                          />
                                        </td>
                                        <td className="py-1 px-1">
                                          {isBuy || isSell ? (
                                            <input
                                              type="text"
                                              inputMode="numeric"
                                              value={priceRaw !== undefined && priceRaw !== '' ? priceRaw : ''}
                                              onChange={e => updateEvent(stock.code, events, evt.id, priceField, e.target.value)}
                                              placeholder={isSell ? '매도단가' : '0'}
                                              className={numInputCls + (isSell ? ' !text-rose-300' : ' !text-orange-300')}
                                              title={isSell
                                                ? '매도단가 (그날의 종가) — 매도금액과 단가 기준 과세 계산에 사용'
                                                : '실제 매입단가 (차트 평균단가 기준 수익률 계산용)'}
                                            />
                                          ) : (
                                            <div className="text-[10px] text-gray-700 text-right px-1">-</div>
                                          )}
                                        </td>
                                        <td
                                          className="py-1 px-1 text-right tabular-nums text-gray-300"
                                          title={buyAmount > 0
                                            ? `${changeNum.toLocaleString()}주 × ${buyPrice.toLocaleString()}원`
                                            : sc.sellAmount !== null
                                              ? `매도 ${sc.soldQty.toLocaleString()}주 × ${sellUnit.toLocaleString()}원 (매도단가)`
                                              : undefined}
                                        >
                                          {buyAmount > 0
                                            ? formatCurrency(Math.round(buyAmount))
                                            : sc.sellAmount !== null
                                              ? <span className="text-rose-300">{formatCurrency(Math.round(sc.sellAmount))}</span>
                                              : <span className="text-gray-700">-</span>}
                                        </td>
                                        <td className="py-1 px-1 text-right tabular-nums">
                                          {isBuy && curPrice > 0 ? (
                                            <>
                                              <div className="text-gray-100" title={`${changeNum.toLocaleString()}주 × ${curPrice.toLocaleString()}원 (현재가)`}>
                                                {formatCurrency(Math.round(buyEval))}
                                              </div>
                                              {rowProfit !== null ? (
                                                <div
                                                  className={`text-[8px] font-medium ${rowProfit >= 0 ? 'text-red-400' : 'text-blue-400'}`}
                                                  title="손익 = 현재가 × 매매수량 − 매입금액"
                                                >
                                                  {(rowProfit >= 0 ? '+' : '') + formatCurrency(Math.round(rowProfit))}
                                                  {' · '}
                                                  {(rowProfitRate >= 0 ? '+' : '') + formatPercent(rowProfitRate)}
                                                </div>
                                              ) : (
                                                <div className="text-[8px] text-gray-600" title="매입단가를 입력하면 손익·수익률이 계산됩니다">매입단가 미입력</div>
                                              )}
                                            </>
                                          ) : rz.isSell ? (
                                            // 매도 행 = 실현손익(매도금액 − 매입원가). ⚠️ 기준단가는 '과세 금액(단가)'의
                                            // avgBuy.value가 아니라 **최저가 우선 매칭**(폴백 시 러닝 평균)이라 두 칸의 주당
                                            // 금액이 다를 수 있다 — 그래서 기준단가와 **배정된 매수분**을 아랫줄에 상시 노출한다.
                                            // ⚠️ basisDiverged ⚠는 lofo 행에서 억제한다(설계상 상시 발동이라 경보가 죽는다).
                                            rz.profit !== null ? (
                                              <>
                                                <div
                                                  className={`font-medium ${rz.profit >= 0 ? 'text-red-400' : 'text-blue-400'}`}
                                                  title={`실현손익 = 매도금액 ${formatCurrency(Math.round(rz.amount))} − 매입원가 ${formatCurrency(Math.round(rz.cost))}
매입원가 = 기준단가 ${fmtTaxBase(rz.basis)}원 × ${rz.soldQty.toLocaleString()}주
기준단가 출처: ${BASIS_SRC_LABEL[basis.source] || basis.source}${basis.source === 'lofo' ? `
배정된 매수분 (최저가 우선)
${lotsDetailText(basis.lots)}` : ''}${basis.shortfallQty > 0 ? `
⚠ 매수 이력이 ${basis.shortfallQty.toLocaleString()}주 모자라 최저가 매칭을 쓰지 못했습니다 — 그 앞의 매수 행을 채우세요` : ''}
수익률 ${rz.rate !== null ? formatPercent(rz.rate) : '-'} = 실현손익 ÷ 매입원가 (매수 행의 손익 ÷ 매입금액과 같은 규약)${basisDiverged ? `
⚠ '과세 금액(단가)'의 평균단가 ${fmtTaxBase(avgBuy.value)}원과 5% 이상 다릅니다 — 두 칸의 주당 금액이 어긋나 보입니다` : ''}`}
                                                >
                                                  {(rz.profit >= 0 ? '+' : '') + formatCurrency(Math.round(rz.profit))}
                                                  {basisDiverged && <span className="text-amber-400/80 ml-0.5">⚠</span>}
                                                </div>
                                                <div className={`text-[8px] font-medium ${rz.profit >= 0 ? 'text-red-400/70' : 'text-blue-400/70'}`}>
                                                  {(rz.perShare >= 0 ? '+' : '') + fmtTaxBase(rz.perShare)}/주
                                                  {rz.rate !== null && (
                                                    <> · {(rz.rate >= 0 ? '+' : '') + formatPercent(rz.rate)}</>
                                                  )}
                                                </div>
                                                <div className="text-[8px] text-gray-600 tabular-nums" title={BASIS_SRC_LABEL[basis.source] || ''}>
                                                  기준 {fmtTaxBase(rz.basis)}
                                                  {basis.source === 'lofo' && basis.lots && basis.lots.length > 0 && (
                                                    <span className="text-emerald-400/60 ml-0.5" title={`최저가 우선으로 배정된 매수분\n${lotsDetailText(basis.lots)}`}>
                                                      {basis.lots.length === 1 ? basis.lots[0].date.slice(5) : `${basis.lots.length}건`}
                                                    </span>
                                                  )}
                                                  {basis.source !== 'lofo' && <span className="text-amber-400/50 ml-0.5">*</span>}
                                                </div>
                                              </>
                                            ) : (
                                              <span
                                                className={`text-[9px] ${basis.value <= 0 ? 'text-amber-400/70' : 'text-gray-600'}`}
                                                title={basis.value > 0
                                                  ? '매입단가 칸에 매도단가(그날의 종가)를 입력하면 실현손익이 계산됩니다'
                                                  : avgBuy.source === 'unreliable'
                                                    ? `매입단가·일자가 빠진 매수 행이 ${avgBuy.excluded}건 있어 평균 매입단가를 신뢰할 수 없습니다 — 잘못된 손익을 확정하지 않도록 계산하지 않습니다`
                                                    : '기준단가(평균 매입단가)를 구할 수 없어 실현손익을 계산할 수 없습니다 — 매수 행의 매입단가나 포트폴리오의 보유수량·투자금액을 입력하세요'}
                                              >{basis.value > 0 ? '매도단가 미입력' : avgBuy.source === 'unreliable' ? '기준단가 불확실' : '기준단가 없음'}</span>
                                            )
                                          ) : (
                                            <span className="text-gray-700">-</span>
                                          )}
                                        </td>
                                        <td className="py-1 px-1">
                                          <input
                                            type="text"
                                            inputMode="decimal"
                                            value={evt.taxBasePrice !== undefined && evt.taxBasePrice !== '' ? evt.taxBasePrice : ''}
                                            onChange={e => updateEvent(stock.code, events, evt.id, 'taxBasePrice', e.target.value)}
                                            placeholder="0.00"
                                            className={numInputCls}
                                          />
                                        </td>
                                        <td className="py-1 px-1 text-right tabular-nums text-sky-300">
                                          {runningAvg > 0 ? fmtTaxBase(runningAvg) : <span className="text-gray-700">-</span>}
                                        </td>
                                        <td className="py-1 px-1 text-right tabular-nums">
                                          {sc.baseReady ? (
                                            sc.basePerShare > 0 ? (
                                              <>
                                                <div className="text-emerald-400 font-medium" title="과세금액 = (과표기준가 − 평균 과표) × 매도주식수">
                                                  {formatCurrency(sc.baseAmount)}
                                                </div>
                                                <div className="text-[8px] text-gray-500">+{fmtTaxBase(sc.basePerShare)}/주 × {sc.soldQty.toLocaleString()}</div>
                                              </>
                                            ) : (
                                              <>
                                                <div className="text-gray-400" title="과표기준가 ≤ 평균 과표 → 비과세">비과세</div>
                                                <div className="text-[8px] text-gray-600">{fmtTaxBase(sc.basePerShare)}/주</div>
                                              </>
                                            )
                                          ) : (
                                            <span className="text-gray-700">-</span>
                                          )}
                                        </td>
                                        <td className="py-1 px-1 text-right tabular-nums">
                                          {sc.priceReady ? (
                                            sc.pricePerShare > 0 ? (
                                              <>
                                                <div className="text-emerald-400 font-medium" title="과세금액 = (매도단가 − 평균단가) × 매도주식수">
                                                  {formatCurrency(sc.priceAmount)}
                                                </div>
                                                <div className="text-[8px] text-gray-500">+{fmtTaxBase(sc.pricePerShare)}/주 × {sc.soldQty.toLocaleString()}</div>
                                              </>
                                            ) : (
                                              <>
                                                <div className="text-gray-400" title="매도단가 ≤ 평균단가 → 비과세">비과세</div>
                                                <div className="text-[8px] text-gray-600">{fmtTaxBase(sc.pricePerShare)}/주</div>
                                              </>
                                            )
                                          ) : sc.isSell ? (
                                            <span
                                              className={`text-[9px] ${avgBuy.source === 'unreliable' ? 'text-amber-400/70' : 'text-gray-600'}`}
                                              title={avgBuy.value > 0
                                                ? '매입단가 칸에 매도단가(그날의 종가)를 입력하면 계산됩니다'
                                                : avgBuy.source === 'unreliable'
                                                  ? `매수 평균에서 빠진 매수 행이 ${avgBuy.excluded}건(매입단가 또는 일자 미입력) 있어 평균단가를 신뢰할 수 없습니다 — 그 행을 채우거나 포트폴리오의 보유수량·투자금액을 입력하세요`
                                                  : '평균단가(구매단가)를 구할 수 없습니다 — 포트폴리오의 보유수량·투자금액 또는 매수 이벤트의 매입단가를 입력하세요'}
                                            >{avgBuy.value > 0 ? '매도단가 미입력' : avgBuy.source === 'unreliable' ? '평균단가 불확실' : '평균단가 없음'}</span>
                                          ) : (
                                            <span className="text-gray-700">-</span>
                                          )}
                                        </td>
                                        <td className="py-1 px-1 text-right tabular-nums">
                                          {sc.taxable === true ? (
                                            <>
                                              <div className="text-amber-300 font-semibold" title="실제 과세표준 = min(과표 기준, 단가 기준) — 둘 다 0보다 클 때만 과세">
                                                {formatCurrency(sc.actualAmount)}
                                              </div>
                                              <div className="text-[8px] text-amber-500/70">과세 · min {fmtTaxBase(sc.actualPerShare)}/주</div>
                                            </>
                                          ) : sc.taxable === false ? (
                                            <>
                                              <div className="text-gray-400" title="과표 기준·단가 기준 중 하나라도 0 이하면 비과세">비과세</div>
                                              <div className="text-[8px] text-gray-600">
                                                {sc.exemptReason === 'both' ? '과표·단가 모두 ≤ 0' : sc.exemptReason === 'base' ? '과표 ≤ 0' : '단가 ≤ 0'}
                                              </div>
                                            </>
                                          ) : sc.isSell ? (
                                            <span
                                              className="text-[9px] text-gray-600"
                                              title="과표기준가·평균 과표·매도단가·평균단가가 모두 있어야 과세 여부를 확정할 수 있습니다"
                                            >판정 불가</span>
                                          ) : (
                                            <span className="text-gray-700">-</span>
                                          )}
                                        </td>
                                        <td className="py-1 px-1 text-center">
                                          <button
                                            onClick={() => deleteEvent(stock.code, events, evt.id)}
                                            className="text-gray-600 hover:text-red-400 p-0.5 rounded transition"
                                            title="삭제"
                                          ><Trash2 size={10} /></button>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                            {/* ⚠️ 래퍼 조건은 매수·매도 OR — 매수 요약(count>0)만 보면 매수 행을 아직 안 넣은
                                계좌에서 매도 요약이 통째로 사라진다(테두리·배경도 이 래퍼가 갖는다). */}
                            {(buySummary.count > 0 || sellSummary.count > 0 || sellSummary.excluded > 0) && (
                              <div className="border-t border-gray-700/50 bg-gray-900/40">
                            {buySummary.count > 0 && (
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[10px]">
                                <span className="text-gray-500">매수일
                                  <span className="text-gray-200 font-semibold ml-1">{buySummary.firstDate}{buySummary.lastDate !== buySummary.firstDate ? ` ~ ${buySummary.lastDate}` : ''}</span>
                                  <span className="text-gray-600 ml-1">({buySummary.count}건)</span>
                                </span>
                                <span className="text-gray-700">·</span>
                                <span className="text-gray-500">매수 합계
                                  <span className="text-emerald-300 font-semibold ml-1 tabular-nums">{buySummary.qtyTotal.toLocaleString()}주</span>
                                </span>
                                <span className="text-gray-700">·</span>
                                <span className="text-gray-500">매입금액
                                  <span className="text-gray-200 font-semibold ml-1 tabular-nums">{formatCurrency(Math.round(buySummary.amountTotal))}</span>
                                </span>
                                <span className="text-gray-700">·</span>
                                <span className="text-gray-500">매입 평균 단가
                                  <span className="text-orange-300 font-bold ml-1 tabular-nums">{buySummary.avgPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}원</span>
                                </span>
                                {buySummary.hasCurPrice ? (
                                  <>
                                    <span className="text-gray-700">·</span>
                                    <span className="text-gray-500">현재 평가
                                      <span className="text-gray-200 font-semibold ml-1 tabular-nums" title={`${buySummary.qtyTotal.toLocaleString()}주 × ${curPrice.toLocaleString()}원 (현재가)`}>
                                        {formatCurrency(Math.round(buySummary.evalTotal))}
                                      </span>
                                    </span>
                                    <span className="text-gray-700">·</span>
                                    <span className="text-gray-500">손익
                                      <span
                                        className={`font-bold ml-1 tabular-nums ${buySummary.profitTotal >= 0 ? 'text-red-400' : 'text-blue-400'}`}
                                        title="손익 = 현재가 × 총 매수수량 − 총 매입금액 (매수 이벤트 전체 기준)"
                                      >
                                        {(buySummary.profitTotal >= 0 ? '+' : '') + formatCurrency(Math.round(buySummary.profitTotal))}
                                        <span className="ml-1">({(buySummary.profitRate >= 0 ? '+' : '') + formatPercent(buySummary.profitRate)})</span>
                                      </span>
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <span className="text-gray-700">·</span>
                                    <span className="text-gray-600" title="포트폴리오에 현재가가 없어(삭제된 종목·시세 미로드) 평가·손익을 계산할 수 없습니다">현재가 없음 → 손익 계산 불가</span>
                                  </>
                                )}
                                {buySummary.noPriceCount > 0 && (
                                  <>
                                    <span className="text-gray-700">·</span>
                                    <span className="text-amber-400/70" title="매입단가가 비어 있는 매수 행은 매입금액·현재 평가·손익 합계에서 제외됩니다">매입단가 미입력 {buySummary.noPriceCount}건 제외</span>
                                  </>
                                )}
                              </div>
                            )}
                            {(sellSummary.count > 0 || sellSummary.excluded > 0) && (
                              <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[10px]${buySummary.count > 0 ? ' border-t border-gray-800/60' : ''}`}>
                                {sellSummary.count > 0 ? (
                                  <>
                                    <span className="text-gray-500">매도일
                                      <span className="text-gray-200 font-semibold ml-1">{sellSummary.firstDate}{sellSummary.lastDate !== sellSummary.firstDate ? ` ~ ${sellSummary.lastDate}` : ''}</span>
                                      <span className="text-gray-600 ml-1">({sellSummary.count}건)</span>
                                    </span>
                                    <span className="text-gray-700">·</span>
                                    <span className="text-gray-500">매도 합계
                                      <span className="text-rose-300 font-semibold ml-1 tabular-nums">{sellSummary.qtyTotal.toLocaleString()}주</span>
                                    </span>
                                    <span className="text-gray-700">·</span>
                                    <span className="text-gray-500">매도금액
                                      <span className="text-gray-200 font-semibold ml-1 tabular-nums">{formatCurrency(Math.round(sellSummary.amountTotal))}</span>
                                    </span>
                                    <span className="text-gray-700">·</span>
                                    <span className="text-gray-500">평균 매도단가
                                      <span className="text-rose-300 font-bold ml-1 tabular-nums">{fmtTaxBase(sellSummary.avgPrice)}원</span>
                                    </span>
                                    <span className="text-gray-700">·</span>
                                    <span className="text-gray-500">매입원가
                                      <span
                                        className="text-gray-200 font-semibold ml-1 tabular-nums"
                                        title={`Σ(행별 기준단가 × 매도수량) — 가중평균 기준단가 ${fmtTaxBase(sellSummary.avgBasis)}원 × ${sellSummary.qtyTotal.toLocaleString()}주
기준단가 출처: ${sellSummary.basisSources.map(k => BASIS_SRC_SHORT[k] || k).join(' / ')}
최저가 우선 매칭 = 매도 시점까지 남아 있는 매수분 중 가장 싼 것부터 배정 (분석용 원가법 — 세법상 이동평균법이 아님)`}
                                      >{formatCurrency(Math.round(sellSummary.costTotal))}</span>
                                    </span>
                                    <span className="text-gray-700">·</span>
                                    <span className="text-gray-500">실현손익
                                      <span
                                        className={`font-bold ml-1 tabular-nums ${sellSummary.profitTotal >= 0 ? 'text-red-400' : 'text-blue-400'}`}
                                        title={`실현손익 = 총 매도금액 − 매입원가 (행별 실현손익의 합)
⚠ 위 '손익'(매수 요약)은 매도한 주식까지 현재가로 평가한 값이라 이 값과 겹칩니다 — 두 수를 더하지 마세요`}
                                      >
                                        {(sellSummary.profitTotal >= 0 ? '+' : '') + formatCurrency(Math.round(sellSummary.profitTotal))}
                                        {sellSummary.profitRate !== null && (
                                          <span className="ml-1">({(sellSummary.profitRate >= 0 ? '+' : '') + formatPercent(sellSummary.profitRate)})</span>
                                        )}
                                      </span>
                                    </span>
                                  </>
                                ) : (
                                  <span className="text-gray-500">매도 <span className="text-rose-300 font-semibold">{sellSummary.excluded}건</span></span>
                                )}
                                {sellSummary.excluded > 0 && (
                                  <>
                                    <span className="text-gray-700">·</span>
                                    <span className={sellSummary.blockedByBasis ? 'text-amber-400/70' : 'text-gray-600'} title={sellSummary.blockedByBasis
                                      ? '기준단가(평균 매입단가)를 구할 수 없거나 매도단가·일자가 비어 있는 매도 행은 실현손익 합계에서 제외됩니다'
                                      : '매도단가 또는 일자가 비어 있는 매도 행은 매도금액·매입원가·실현손익 합계에서 제외됩니다'}>
                                      합계 제외 {sellSummary.excluded}건
                                    </span>
                                  </>
                                )}
                                {sellSummary.shortfallRows > 0 && (
                                  <>
                                    <span className="text-gray-700">·</span>
                                    <span className="text-amber-400/70" title="배정할 매수분이 모자라(매수 이력 부족) 최저가 우선 매칭을 쓰지 못한 매도 행입니다 — 실현손익이 산출된 행은 러닝 평균·평균단가로 대체 계산되고 셀에 * 가 붙습니다(기준단가를 아예 못 구한 행은 '합계 제외'로 함께 표시됩니다)">
                                      매수 이력 부족 {sellSummary.shortfallRows}건
                                    </span>
                                  </>
                                )}
                              </div>
                            )}
                              </div>
                            )}
                          </>
                        )}
                        {/* 계산 규약·각주 — 평소엔 접어 두고 '?' 로 펼친다(사용자 요청 2026-08).
                            ⚠️ 접어도 **항상 보이는** 두 곳이 '분석용 원가법' 고지를 계속 진다:
                            열 헤더 서브라인(`매도 = 실현손익 · 최저가 우선`)과 그 헤더 title 툴팁.
                            셋 다 지우면 실현손익이 과세 근거로 오해된다(#G7·#G8이 각각 단언). */}
                        <div className="border-t border-gray-800/50">
                          <button
                            onClick={() => setShowTaxHelp(v => !v)}
                            className="w-full flex items-center gap-1.5 px-3 py-1.5 text-[9px] text-gray-500 hover:text-gray-300 hover:bg-gray-800/30 transition-colors"
                            title={showTaxHelp ? '계산 규약·각주 접기' : '계산 규약·각주 펼치기 — 각 열의 정의, 기준단가 배정 규칙, 폴백·주의사항'}
                          >
                            <span className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-full border text-[8px] font-bold leading-none shrink-0 ${showTaxHelp ? 'border-amber-500/70 text-amber-400' : 'border-gray-600 text-gray-500'}`}>?</span>
                            <span>계산 규약 · 각주</span>
                            {showTaxHelp
                              ? <ChevronDown size={10} className="text-amber-400/70 shrink-0" />
                              : <ChevronRight size={10} className="text-gray-600 shrink-0" />}
                            <span className="ml-auto text-gray-600 text-right">
                              실현손익 = <span className="text-rose-300/60">최저가 우선 매칭</span> · 분석용(세법상 이동평균법 아님)
                            </span>
                          </button>
                        {/* 적용된 평균 과표 조정 — ⚠️ **연도 무관 전체**를 나열한다.
                            월 셀의 '⚑ 조정됨' 해제 버튼은 올해 12개월 그리드 안에만 있어서,
                            해가 바뀌거나 전년 12월 배당락월(1월 지급분)이면 앵커는 계속 작동하는데
                            해제할 방법이 화면에서 사라진다(그때 남는 수단은 종목의 과표 기록을
                            통째로 지우는 것뿐이었다). 여기가 그 유일한 탈출구다. */}
                        {Object.keys(avgTaxBaseAdj || {}).length > 0 && (
                          <div className="px-3 py-1.5 border-t border-gray-800 flex items-start gap-2 flex-wrap">
                            <span className="text-[9px] text-amber-400/80 font-medium shrink-0">⚑ 적용된 평균 과표 조정</span>
                            {Object.entries(avgTaxBaseAdj)
                              .sort((a, b) => String(a[0]).localeCompare(String(b[0])))
                              .map(([ym, a]) => (
                                <button
                                  key={ym}
                                  onClick={() => updateTaxBaseAvgAdj && updateTaxBaseAvgAdj(portfolio.id, stock.code, ym, null)}
                                  title={avgAdjTooltip({
                                    kind: a?.kind, value: safeNum(a?.value), exTaxBase: safeNum(a?.exTaxBase),
                                    taxAmount: safeNum(a?.taxAmount), qty: safeNum(a?.qty), exDate: a?.exDate,
                                    prevAvg: safeNum(a?.prevAvg), applied: true, at: a?.at, qtySource: a?.qtySource,
                                  }) + '\n\n(클릭하면 이 조정을 해제하고 매매 이벤트 기준으로 되돌립니다)'}
                                  className="text-[9px] px-1.5 py-0.5 rounded border border-amber-600/40 text-amber-300/90 hover:text-amber-200 hover:border-amber-500/70 tabular-nums inline-flex items-center gap-1"
                                >
                                  {ym} · {a?.kind === 'lowerBound' ? '≥' : ''}{fmtTaxBase(safeNum(a?.value))}
                                  <span className="text-gray-600">✕</span>
                                </button>
                              ))}
                          </div>
                        )}
                        {showTaxHelp && (
                        <div className="px-3 pb-2 text-[9px] text-gray-600">
                          일자 선택 시 자산검증 전일 수량 자동 조회 &nbsp;·&nbsp; 매수=양수 / 매도=음수 &nbsp;·&nbsp; 평균 과표는 이벤트 순서로 자동 계산되어 위 표에 반영됨
                          <br />
                          <span className="text-orange-400/60">매입단가</span> 는 아래 매수 요약(평균 매입단가) 산출에 사용됩니다 · 차트 '일일 수익률'(🎯)은 포트폴리오 테이블 매입금액 기준으로 증권사 수익률과 일치
                          <br />
                          <span className="text-gray-500">매입금액</span> = 매매수량 × 매입단가 &nbsp;·&nbsp; <span className="text-gray-500">현재가 × 매매수량</span> = 그 매입 수량의 현재 평가금액(포트폴리오 테이블과 같은 라이브 시세)이며 아랫줄에 손익·수익률(<span className="text-red-400/70">이익</span>/<span className="text-blue-400/70">손실</span>)을 표시 &nbsp;·&nbsp; 매도 행은 매입금액 칸에 <span className="text-rose-300/70">매도금액</span>을 표시
                          <br />
                          하단 요약 <span className="text-gray-500">손익</span> = 현재가 × 총 매수수량 − 총 매입금액 &nbsp;·&nbsp; 매수 이벤트 전체 기준(중간 매도분 포함)이라 위 행별 값의 단순 합과 같음 &nbsp;·&nbsp; 매도 행은 매수 요약에 포함되지 않음
                          <br />
                          <span className="text-rose-300/70">매도단가</span> = 매도 행의 매입단가 칸에 그날의 종가를 입력 → <span className="text-gray-500">매도금액</span> = 매도수량 × 매도단가
                          <br />
<span className="text-emerald-400/70">과세 금액(과표)</span> = (매도 과표기준가 − 평균 과표) × 매도주식수 &nbsp;·&nbsp; <span className="text-emerald-400/70">과세 금액(단가)</span> = (매도단가 − 평균단가) × 매도주식수 &nbsp;·&nbsp; 각각 0 이하면 <span className="text-gray-400">비과세</span> (세율 미적용 과세표준)
                          <br />
                          <span className="text-amber-300/70">실제 과세</span> = 위 두 값이 <b className="text-gray-400">모두</b> 0보다 클 때만 과세이며 금액은 작은 쪽(min) &nbsp;·&nbsp; 하나라도 0 이하면 <span className="text-gray-400">비과세</span> &nbsp;·&nbsp; 한쪽이 미입력이어도 나머지가 0 이하면 비과세로 확정, 둘 다 필요한 '과세'는 <span className="text-gray-500">판정 불가</span>로 표기
                          <br />
                          과세 판정의 <span className="text-gray-500">평균단가</span>는 ① 포트폴리오 구매단가(투자금액 ÷ 보유수량) → ② 종목의 구매단가 필드(붙여넣기 임포트) → ③ 계산기 매수 평균 순으로 채택하며 <b className="text-gray-400">실제 사용된 출처를 헤더 아래에 표시</b>합니다 &nbsp;·&nbsp; ③은 매입단가·일자가 빠진 매수 행이 하나라도 있으면 부분 평균이라 쓰지 않고 <span className="text-amber-400/70">평균단가 불확실</span>로 두어 단가 기준 과세를 계산하지 않습니다(잘못된 비과세 확정 방지)
                          <br />
                          ①은 <b className="text-gray-400">현재 시점</b> 값이라 매도·추가매수를 포트폴리오 표에 반영하면 과거 매도 행의 <b className="text-gray-400">과세 판정</b>도 함께 바뀝니다 &nbsp;·&nbsp; 특히 <b className="text-gray-400">보유수량만 줄이고 투자금액을 그대로 두면</b> 구매단가가 실제보다 커져 과세 건이 비과세로 뒤집힙니다 → ③과 5% 이상 벌어지면 <span className="text-amber-400/80">⚠</span>, ③이 없어 대조할 수 없으면 <span className="text-amber-400/60">교차검증 불가</span>로 헤더에 표시합니다 &nbsp;·&nbsp; <b className="text-gray-400">실현손익은 이 소급성을 피하려고 아래의 최저가 우선 매칭을 쓰므로 위 ①~③과 다를 수 있습니다</b>
                          <br />
                                                    <b className="text-gray-400">매도 행의 '현재 평가 / 실현손익' 칸 = <span className="text-rose-300/70">실현손익</span></b> = 매도금액 − 매입원가 = (매도단가 − 기준단가) × 매도수량 &nbsp;·&nbsp; 2번째 줄은 주당 손익 · 수익률(분모 = 매입원가, 매수 행의 손익 ÷ 매입금액과 같은 규약) &nbsp;·&nbsp; 3번째 줄은 그 행에 실제로 쓰인 <span className="text-gray-500">기준단가</span>와 <span className="text-emerald-400/60">배정된 매수분</span>(1건이면 그 매수일 <span className="text-emerald-400/60">MM-DD</span>, 여러 건이면 <span className="text-emerald-400/60">N건</span> — 마우스를 올리면 매수일·수량·단가 내역) &nbsp;·&nbsp; <span className="text-red-400/70">이익 빨강</span> / <span className="text-blue-400/70">손실 파랑</span>
                          <br />
                          <span className="text-gray-500">기준단가</span> = <b className="text-gray-400">최저가 우선 매칭</b> — 그 매도 시점까지 <b className="text-gray-400">남아 있는 매수분 중 가장 싼 것부터</b> 매도수량만큼 배정하고, <b className="text-gray-400">모자라면 그 다음으로 싼 매수분</b>을 씁니다(예: 7/29 761주@7,227 · 7/28 2,113주@7,778 보유 중 630주 매도 → 전부 7,227원에 배정) &nbsp;·&nbsp; 한 번 배정된 매수분은 소진되어 다음 매도에 다시 쓰이지 않습니다 &nbsp;·&nbsp; 매도 <b className="text-gray-400">시점 이후</b>의 매수는 배정 대상이 아니므로 나중 매수가 과거 실현손익을 <b className="text-gray-400">소급 변경하지 않습니다</b>
                          <br />
                          <b className="text-amber-400/70">⚠ 이 실현손익은 분석용 원가법입니다</b> — 세법상 원가법(이동평균법)이 아니므로 오른쪽 <span className="text-emerald-400/70">과세 금액(과표)</span>·<span className="text-emerald-400/70">과세 금액(단가)</span>·<span className="text-amber-300/70">실제 과세</span> 3열과 <b className="text-gray-400">결론이 다를 수 있습니다</b>(과세 3열은 종전대로 평균단가를 씁니다) &nbsp;·&nbsp; 같은 행에서 실현손익 <span className="text-red-400/70">이익</span> + 과세 <span className="text-gray-400">비과세</span>로 표시되는 것이 <b className="text-gray-400">정상</b>입니다
                          <br />
                          <b className="text-gray-400">폴백은 사유에 따라 갈립니다</b> &nbsp;·&nbsp; ⓐ 배정할 매수분이 모자라면(<span className="text-amber-400/70">매수 이력 부족</span>) <b className="text-gray-400">그 매도 시점까지의 러닝 평균 매입단가</b>(이동평균법 — 매도는 평균단가를 바꾸지 않음)로 &nbsp;·&nbsp; ⓑ 그 매도 시점까지의 매수 행에 <b className="text-gray-400">매입단가·일자가 빠져 있으면</b> 러닝 평균도 같은 이유로 부분값이라 건너뛰고 <span className="text-emerald-400/70">과세 금액(단가)</span>의 평균단가로 &nbsp;·&nbsp; 어느 쪽이든 셀에 <span className="text-amber-400/50">*</span> 를 붙이고 <b className="text-gray-400">실제 출처를 툴팁에 표시</b>합니다(그것도 없으면 <b className="text-gray-400">계산하지 않습니다</b> — 0원으로 단언하지 않음) &nbsp;·&nbsp; 폴백 값이 평균단가와 5% 이상 벌어지면 <span className="text-amber-400/80">⚠</span> 로 표시합니다
                          <br />
                          <b className="text-gray-400">일자를 비운 행</b>은 매수·매도 <b className="text-gray-400">모두</b> 순서를 정할 수 없어 전 구간을 폴백으로 돌립니다 &nbsp;·&nbsp; 특히 일자 없는 <b className="text-gray-400">매도</b> 행은 이미 팔린 로트가 풀에 남아 이후 매도의 기준단가를 실제보다 낮춥니다 → 반드시 일자를 채우세요
                          <br />
                          하단 <span className="text-rose-300/70">매도 요약</span> — <span className="text-gray-500">매입원가</span> = Σ(행별 기준단가 × 매도수량) &nbsp;·&nbsp; <span className="text-gray-500">실현손익</span> = 총 매도금액 − 매입원가 &nbsp;·&nbsp; 행마다 기준단가가 다를 수 있어 <b className="text-gray-400">행별 값을 누적</b>합니다(평균단가 하나로 곱하지 않음) &nbsp;·&nbsp; 표시 반올림 때문에 행별 표시값의 합과 1원 단위 차이가 날 수 있습니다
                          <br />
                          <b className="text-amber-400/70">⚠ 매수 요약의 '손익'과 매도 요약의 '실현손익'을 더하지 마세요</b> — 매수 요약 손익은 <b className="text-gray-400">이미 매도한 주식까지</b> 현재가로 평가한 값이라 두 값이 겹칩니다(매도분이 이중 계상됨)
                        </div>
                        )}
                        </div>
                      </div>
                      </div>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
        <tfoot className="bg-[#0f172a] border-t border-gray-600">
          <tr>
            <td className="py-2 px-3 text-left sticky left-0 z-20 bg-[#0f172a] text-[11px] font-bold text-gray-300 [box-shadow:2px_0_6px_rgba(0,0,0,0.5)]">
              월별 예상 과세 합계
            </td>
            {monthlyExpected.map((v, i) => !isMonthHidden(i) && (
              <td key={i} className="py-1 px-1 tabular-nums">
                <div className="text-[10px] text-emerald-400 font-semibold">{v > 0 ? formatCurrency(v) : '-'}</div>
              </td>
            ))}
            <td className="py-1 px-2 tabular-nums">
              <div className="text-[11px] text-yellow-400 font-bold">{grandExpected > 0 ? formatCurrency(grandExpected) : '-'}</div>
            </td>
          </tr>
        </tfoot>
      </table>
      <div className="px-3 py-1.5 bg-[#0f172a]/60 text-[10px] text-gray-600 border-t border-gray-700/50">
        배당 과표·평균 과표 입력 → 과세 과표(배당-평균)·예상 과세 자동 계산 · 평균 과표 "자동" = 이벤트 기반 자동 산출 (빈칸 입력 시 되돌리기)
      </div>
    </div>
  );
}
