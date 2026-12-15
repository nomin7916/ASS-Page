// @ts-nocheck
import { calculateKrEtfDividendTax } from './utils';

export const isKrCode = (code) => /^[A-Z0-9]{5,6}$/i.test(String(code || ''));

export function safeNum(v) {
  if (v === '' || v == null) return 0;
  const n = parseFloat(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
}

// 같은 날짜 이벤트의 상대 순서 — **매수 우선**.
// ⚠️ localeCompare만 쓰면 같은 날짜에서 비교값이 0이라 Array.sort의 안정 정렬이 '배열 삽입 순서'를
//    그대로 채택한다. 사용자에게 행 재정렬 UI가 없으므로 결정 요인이 화면에 존재하지 않는데,
//    실현손익은 부호까지 갈린다(같은 날 매수 100@20,000 + 매도 50@12,000 → 기준 15,000이면 −150,000,
//    10,000이면 +100,000). 이동평균법 관례대로 그날 매수를 먼저 반영해 결정적으로 만든다.
// ⚠️ 러닝 평균을 만드는 **모든** 순회가 이 비교자를 공유해야 한다 — 계산기 행(buildSortedEventsWithAvg)과
//    월별 그리드(computeRunningAvgSnapshots)가 다른 순서를 쓰면 같은 달의 평균 과표가 두 값이 된다.
export function compareTaxEvents(a, b) {
  const byDate = String(a?.date || '').localeCompare(String(b?.date || ''));
  if (byDate !== 0) return byDate;
  return (safeNum(b?.change) > 0 ? 1 : 0) - (safeNum(a?.change) > 0 ? 1 : 0);
}

export function getKrEtfStocks(portfolio) {
  return (portfolio?.portfolio || []).filter(it => it.type === 'stock' && isKrCode(it.code));
}

export function getCodeTaxBase(portfolio, code) {
  const rec = portfolio?.taxBaseHistory?.[code] || {};
  return {
    events: rec.events || [],
    purchases: rec.purchases || [],
    sales: rec.sales || [],
    exTaxBase: rec.exTaxBase || {},
    avgTaxBase: rec.avgTaxBase || {},
    // 실제 과세금에서 역산한 평균 과표 조정 앵커 — { [ym]: { value, exDate, taxAmount, qty, kind, at } }
    avgTaxBaseAdj: rec.avgTaxBaseAdj || {},
  };
}

// 이벤트 목록에서 날짜순 정렬 후 누적 평균 매입단가 계산 (차트 수익률용)
// purchasePrice > 0 인 매수 이벤트만 가중평균 업데이트, 매도는 qty만 감소
// 반환: [{date, qty, avgPurchasePrice}]
export function computeRunningAvgPurchaseSnapshots(events) {
  const valid = (events || [])
    .filter(e => /^\d{4}-\d{2}-\d{2}$/.test(String(e.date || '')) && safeNum(e.change) !== 0)
    .sort(compareTaxEvents);
  let qty = 0;
  let avgPurchasePrice = 0;
  const result = [];
  for (const e of valid) {
    const change = safeNum(e.change);
    if (change > 0) {
      const purchasePrice = safeNum(e.purchasePrice);
      const newQty = qty + change;
      if (purchasePrice > 0) {
        avgPurchasePrice = newQty > 0
          ? (qty * avgPurchasePrice + change * purchasePrice) / newQty
          : purchasePrice;
      }
      qty = newQty;
    } else {
      qty = Math.max(0, qty + change);
    }
    result.push({ date: e.date, qty, avgPurchasePrice });
  }
  return result;
}

// 이벤트 목록에서 날짜 순으로 정렬 후 각 이벤트 후 누적 수량·평균 과표 계산
// change > 0: 매수, change < 0: 매도 (매도 시 평균 과표 유지)
//
// ⚠️ 선택 인자 `anchors` — **미전달 시 반환값이 종전과 한 바이트도 다르지 않다**(하위호환의 축).
//    앵커는 "그 날짜의 평균 과표는 실제로 이 값이었다"는 **관측**이다(실제 원천징수 과세금에서
//    역산 — solveAvgTaxBaseFromTax). 이벤트로 누적한 추정값이 실제 과세와 어긋났을 때 그 시점을
//    참값으로 고정하고 **이후 매매를 그 값에서 다시 누적**한다(사용자 확정 2026-09: 그 달만
//    대체하는 것이 아니라 이후 전체를 보정).
// ⚠️ 같은 날짜면 앵커가 그날 매매보다 **먼저** 적용된다 — 앵커는 배당락 시점(그날 장 시작 전
//    확정된 과표기준가) 기준이고 배당락일 매수는 그 배당의 권리가 없기 때문이다. 이 순서라야
//    반환 배열의 날짜 오름차순이 유지되어, 호출부의 `else break` 스캔이 성립한다.
// ⚠️ 과표기준가가 빈 매수(0 — 주문내역 사진·휴대폰 행 넣기는 과표를 비워 둔다)는 **평균에 넣지 않는다**
//    (사용자 신고 2026-12-15: 빈 과표 9건이 0원으로 들어가 평균 과표 10,260 → 3,900, 예상 과세 70,171,676원이
//    분배금보다 컸다). 수량(qty)은 늘리되 평균의 무게(known = 과표를 아는 수량)에는 넣지 않는다 —
//    계산기 매수 평균이 매입단가 빈 행을 빼는 것과 같은 규칙. 매도는 known을 보유 비율대로 줄인다.
//    과표를 모두 알면 known === qty라 결과가 종전과 같다. 앵커(실제 과세 역산)는 보유 전체의 값이라 known = qty.
export function computeRunningAvgSnapshots(events, anchors?) {
  const valid = (events || [])
    .filter(e => /^\d{4}-\d{2}-\d{2}$/.test(String(e.date || '')) && safeNum(e.change) !== 0)
    .sort(compareTaxEvents);
  const anchorList = (anchors || [])
    .filter(a => /^\d{4}-\d{2}-\d{2}$/.test(String(a?.date || '')) && safeNum(a?.value) > 0)
    .map(a => ({ date: String(a.date), value: safeNum(a.value) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  let qty = 0;
  let avg = 0;
  let known = 0;
  let ai = 0;
  const out: any[] = [];
  // date === null 이면 남은 앵커를 전부 흘려보낸다(마지막 이벤트 이후 날짜의 앵커 — 실데이터의
  // 기본 경로다. 배당락일은 보통 마지막 매매보다 뒤에 온다).
  const flushAnchorsTo = (date) => {
    while (ai < anchorList.length && (date == null || anchorList[ai].date <= date)) {
      avg = anchorList[ai].value;
      known = qty;
      out.push({ id: `__anchor:${anchorList[ai].date}`, date: anchorList[ai].date, qty, avgPrice: avg, anchored: true });
      ai++;
    }
  };
  for (const e of valid) {
    flushAnchorsTo(e.date);
    const change = safeNum(e.change);
    if (change > 0) {
      const tb = safeNum(e.taxBasePrice);
      if (tb > 0) {
        const nk = known + change;
        avg = nk > 0 ? (known * avg + change * tb) / nk : 0;
        known = nk;
      }
      qty = qty + change;
    } else {
      const newQty = Math.max(0, qty + change);
      known = known >= qty ? newQty : (qty > 0 ? (known * newQty) / qty : 0);
      qty = newQty;
    }
    out.push({ id: e.id, date: e.date, qty, avgPrice: avg });
  }
  flushAnchorsTo(null);
  return out;
}

// ── 실제 과세금 → 평균 과표 역산 ─────────────────────────────────────────────
// 예상 과세 = max(0, 배당과표 − 평균과표) × 보유주식수 를 평균과표에 대해 푼 것.
//   평균과표 = 배당과표 − (실제 과세금 ÷ 보유주식수)
//
// ⚠️ `taxAmount == null`(미입력)과 `0`(과세 없음)은 **다른 사건**이다. 미입력은 아무것도 알려주지
//    않으므로 null을 반환하고, 0원은 "배당과표 ≤ 평균과표"라는 **부등식**만 알려주므로 정확한
//    역산이 불가능해 `kind:'lowerBound'`로 하한(=배당과표)만 낸다(사용자 확정 2026-09).
//    safeNum(null)이 0이므로 이 가드를 지우면 미입력이 조용히 '과세 0원'으로 오인된다.
// ⚠️ 보유주식수는 **실제 분배금이 지급된 주식수**(월 입금 내역 기준)를 넘긴다 — 실제 과세금이
//    매겨진 대상이 곧 그 주식수이기 때문이다(사용자 확정 2026-09).
export function solveAvgTaxBaseFromTax({ exTaxBase, taxAmount, qty }) {
  const ex = safeNum(exTaxBase);
  const q = safeNum(qty);
  if (!(ex > 0) || !(q > 0)) return null;
  if (taxAmount == null || taxAmount === '') return null;
  const tax = safeNum(taxAmount);
  if (!Number.isFinite(tax) || tax < 0) return null;
  if (tax === 0) return { value: ex, kind: 'lowerBound', perShareTax: 0 };
  const perShareTax = tax / q;
  const value = ex - perShareTax;
  // 과세금이 배당과표 × 수량을 넘으면(입력 오류) 평균과표가 0 이하가 된다 → 단언하지 않는다.
  if (!Number.isFinite(value) || value <= 0) return null;
  return { value, kind: 'exact', perShareTax };
}

// 'YYYY-MM' → 그 달 말일(앵커 날짜 폴백).
// ⚠️ **computeMonthlyAvgForGrid / computeMonthlyQtyForGrid 의 월말 경계와 반드시 같은 식**이어야
//    한다. 한때 Date.UTC로 조립했는데, 그리드 경계는 `new Date(y, m, 0)`(로컬 자정)이라 KST에서
//    하루 앞당겨진다 → 폴백 앵커가 경계보다 항상 하루 뒤가 되어 **그 달 셀에는 반영되지 않고
//    다음 달부터만** 적용됐다(실측: 2026-01 앵커 01-31 vs 경계 01-30). 배지는 '조정됨'으로
//    바뀌는데 값은 그대로라 원인을 알 수 없는 증상이었다. 두 그리드 함수가 이 헬퍼를 호출해
//    구조적으로 일치시킨다 — 식을 바꾸려면 세 곳을 함께 바꿀 것.
export function monthEndOfYm(ym) {
  const [y, m] = String(ym || '').split('-').map(Number);
  if (!(y > 0) || !(m >= 1 && m <= 12)) return '';
  return new Date(y, m, 0).toISOString().slice(0, 10);
}

// 저장된 조정 맵 → computeRunningAvgSnapshots가 받는 앵커 배열.
// ⚠️ 과표 계산 탭과 분배금 표가 **이 함수 하나를 공유**한다 — 앵커 날짜 해석이 갈리면 같은 달에
//    두 화면의 평균 과표가 달라진다.
export function buildAvgTaxAnchors(avgTaxBaseAdj) {
  // ⚠️ 폴백 판정은 truthy가 아니라 **ISO 형식**으로 한다 — 손상된 exDate('bad' 등)는 truthy라
  //    `|| monthEndOfYm(ym)`을 건너뛰고 아래 필터에서 앵커가 통째로 사라진다(사용자가 확정한
  //    조정이 조용히 무시된다).
  return Object.entries(avgTaxBaseAdj || {})
    .map(([ym, a]: any) => {
      const raw = String(a?.exDate || '');
      const date = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : monthEndOfYm(ym);
      return { date, value: safeNum(a?.value) };
    })
    .filter(a => /^\d{4}-\d{2}-\d{2}$/.test(a.date) && a.value > 0);
}

// 평균 과표 조정의 설명 문구 — **과표 계산 탭과 월 입금 내역이 이 포매터 하나를 공유**한다.
// 손복제하면 같은 조정을 두 화면이 다르게 설명하고, 한쪽만 고쳐진 채 남는다(periodNoun 규약과 동일).
// ⚠️ title 속성에 들어가므로 개행은 \n 이다(마크다운 파서 없음).
const fmtNum = (v, d = 2) => Number(v).toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtWon = (v) => '₩' + Math.round(Number(v) || 0).toLocaleString('ko-KR');

export function avgAdjTooltip({ kind, value, exTaxBase, taxAmount, qty, exDate, prevAvg, applied, at, qtySource, screenQty }) {
  const head = applied ? '평균 과표 조정 — 적용됨' : '평균 과표 조정 제안';
  const when = exDate ? ` (${exDate} 기준)` : '';
  const lines = [`${head}${when}`, ''];
  lines.push('매매 이벤트로 계산한 평균 과표가 실제 원천징수 과세금과 맞지 않아,');
  lines.push('실제 과세금에서 역산한 값으로 평균 과표를 바로잡습니다.');
  lines.push('');
  if (kind === 'lowerBound') {
    // ⚠️ 과세 0원은 부등식만 알려준다 — 정확한 값을 안다고 단언하지 않는다.
    lines.push(`  실제 과세      ${fmtWon(0)} (비과세)`);
    lines.push(`  → 평균 과표는 배당 과표 이상이라는 것만 확정됩니다`);
    lines.push(`  평균 과표 ≥ ${fmtNum(exTaxBase)} (하한)`);
  } else {
    lines.push(`  배당 과표      ${fmtNum(exTaxBase)}`);
    const qtySrc = qtySource === 'manual' ? ' 직접 입력' : qtySource === 'derived' ? ' 분배금에서 역산' : '';
    lines.push(`  − 실제 과세    ${fmtWon(taxAmount)} ÷ ${Number(qty).toLocaleString('ko-KR')}주${qtySrc} = ${fmtNum(taxAmount / (qty || 1), 4)}/주`);
    lines.push(`  = 평균 과표    ${fmtNum(value)}`);
  }
  if (prevAvg > 0) lines.push(`  (계산값 ${fmtNum(prevAvg)} → ${fmtNum(value)}, ${value >= prevAvg ? '+' : ''}${fmtNum(value - prevAvg)})`);
  lines.push('');
  lines.push(`이 값은 ${exDate || '해당 시점'} 이후 평균 과표의 기준점이 됩니다`);
  lines.push('(이후 매수는 이 값에서 다시 가중평균으로 누적).');
  // ⚠️ 조정 판정은 '실제 과세가 매겨진 주식수'로, 화면의 예상 과세는 '이벤트 누적 보유수량'으로
  //    계산한다. 두 수량이 다르면 조정을 적용해도 예상 과세가 실제와 정확히 같아지지 않는데,
  //    그 잔차에 아무 단서가 없으면 사용자는 조정이 실패했다고 읽는다(실측 ₩216 = 40주 차이).
  //    그리고 그 차이는 대개 **매매 이벤트 누락**의 신호다 — 알려 주는 편이 유용하다.
  if (screenQty > 0 && qty > 0 && screenQty !== qty && kind !== 'lowerBound') {
    const gap = Math.abs(screenQty - qty);
    const perShare = taxAmount / qty;
    lines.push('');
    lines.push(`※ 적용해도 예상 과세는 실제와 ${fmtWon(gap * perShare)} 남습니다`);
    lines.push(`   과세 대상 ${Number(qty).toLocaleString('ko-KR')}주 vs 이 표의 보유 ${Number(screenQty).toLocaleString('ko-KR')}주 (${gap.toLocaleString('ko-KR')}주 차이)`);
    lines.push('   평균 과표는 정확합니다 — 매매 이벤트에 빠진 거래가 없는지 확인해 보세요.');
  }
  lines.push('상세 계산은 종목명을 눌러 여는 \'평균 과표 계산기\'에서 볼 수 있습니다.');
  if (applied && at) lines.push(`조정 적용: ${at}`);
  return lines.join('\n');
}

// 그 배당락월(ym)의 **실제 과세 관측** — 사용자가 '월 입금 내역'에 직접 입력한 과세금과 그
// 과세가 매겨진 주식수. 과표 계산 탭과 분배금 표가 **이 함수 하나를 공유**한다(손복제 금지 —
// 갈라지면 같은 달에 두 화면이 서로 다른 조정값을 제시한다).
//
// ⚠️ 키는 **배당락월(exYm)** 이다. 분배금 표는 지급월로 재배치해 보여주지만 저장 키는 전부
//    배당락월이므로(dividendHistory·actualDividend·dividendTaxAmounts·dividendExDate 동일)
//    ym 하나에 대해 독립적으로 성립한다.
// ⚠️ 과세금 미입력이면 **null**(관측 없음). safeNum이 null을 0으로 만들므로 이 가드를 지우면
//    입력한 적 없는 달이 '과세 0원 관측'으로 둔갑해 평균 과표에 가짜 하한 앵커가 박힌다.
// ⚠️ 수량 역산식(세전 ÷ 주당분배금, 반올림)은 DividendSummaryTable 국내 분기의 calcQty와 **같은
//    식**이라야 화면에 보이는 '10,401주 × ₩144'와 역산 근거가 일치한다.
export function resolveActualTaxObservation(portfolio, code, ym) {
  const taxRaw = portfolio?.dividendTaxAmounts?.[code]?.[ym];
  if (taxRaw == null || taxRaw === '') return null;
  const tax = safeNum(taxRaw);
  if (!Number.isFinite(tax) || tax < 0) return null;
  const afterTax = safeNum(portfolio?.actualDividend?.[code]?.[ym]);
  const perShare = safeNum(portfolio?.dividendHistory?.[code]?.[ym]);
  const manualQty = safeNum(portfolio?.actualDividendQty?.[code]?.[ym]);
  const gross = afterTax + tax;
  const calcQty = (perShare > 0 && gross > 0) ? Math.round(gross / perShare) : 0;
  const qty = manualQty > 0 ? manualQty : calcQty;
  // ⚠️ 역산 수량은 **세후 분배금이 실제로 입력돼 있을 때만** 신뢰할 수 있다. 세후를 비우고
  //    과세금만 입력하면 gross가 세금뿐이라 수량이 수십 분의 1로 줄고(실측 10,401 → 389주)
  //    역산 평균 과표가 참값보다 138원/주 낮게 나오는데, 화면은 그것을 '실제 과세 기준'이라며
  //    확정 제시한다. 그 앵커를 박으면 이후 예상 과세가 월 144만원 규모로 과대해진다.
  //    수량을 직접 지정한 경우(actualDividendQty)는 gross와 무관하므로 신뢰한다.
  const qtyTrusted = manualQty > 0 || afterTax > 0;
  return { taxAmount: tax, afterTax, gross, perShare, qty, qtyIsManual: manualQty > 0, calcQty, qtyTrusted };
}

// 예상 과세(현재 평균 과표 기준)와 실제 과세금의 차이가 조정을 제안할 만한가.
// ⚠️ 임계 ₩1 — 사용자 확정 2026-09. 실제 과세금은 사용자가 직접 입력하는 값이라 자주 바뀌지
//    않아 노이즈가 크지 않고, 더 넓히면 소액 종목의 비율상 큰 오차를 놓친다.
export const AVG_ADJ_MIN_DIFF = 1;

export function avgTaxBaseAdjNeeded({ exTaxBase, avgTaxBase, taxAmount, qty }) {
  const solved = solveAvgTaxBaseFromTax({ exTaxBase, taxAmount, qty });
  if (!solved) return null;
  const expected = Math.max(0, safeNum(exTaxBase) - safeNum(avgTaxBase)) * safeNum(qty);
  const diff = expected - safeNum(taxAmount);
  return { ...solved, expected, diff, needed: Math.abs(diff) >= AVG_ADJ_MIN_DIFF };
}

// 각 배당락 월(YYYY-MM)의 평균 과표 자동 계산 (세금 계산용)
// exDateMap: { 'YYYY-MM': 'YYYY-MM-DD' } (portfolio.dividendExDate[code])
export function computeMonthlyAvgFromEvents(events, exDateMap, anchors?) {
  const snapshots = computeRunningAvgSnapshots(events, anchors);
  const result: Record<string, number> = {};
  for (const [ym, exDate] of Object.entries(exDateMap || {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(exDate || ''))) continue;
    let best = null;
    for (const s of snapshots) {
      if (s.date < exDate || (s.anchored && s.date === exDate)) best = s;   // 배당락 전날 장 마감(배당락일 매매 제외 · 그날 앵커는 포함)
      else break;
    }
    if (best && best.avgPrice > 0) result[ym] = best.avgPrice;
  }
  return result;
}

// 배당락월 셀의 기준 시점(사용자 확정 2026-11-26 — 미래에셋 종목 정보 「과세」 화면으로 확인):
//   과표기준가격은 표시된 날짜에 산정·공고되는 값(전일 장 마감 기준)이라 그 날짜의 매매에 쓴다 — 매매한 다음 날을 기다릴 필요 없음.
//   배당락일 줄의 과표기준가격 = 전일배당전과표기준가격 = 그 분배금의 과세 기준(배당 과표).
//   분배금은 배당락 전날 장 마감 보유분에 붙는다(dividendQty.ts와 같은 규칙) → 배당락일이 있는 달은 배당락일 **전** 매매까지만
//   평균 과표·수량에 넣는다(배당락일 매수는 권리 없음 · 배당락일 매도분은 이미 권리 확정 → 둘 다 빼면 그 전날 보유).
//   앵커(실제 과세 역산)는 그 달 배당 기준의 참값이라 그 달 말일까지의 앵커는 넣는다(배당락일 박제 · 말일 폴백 둘 다).
//   배당락일을 모르는 달(exDateMap 없음·빈 칸)은 전처럼 그 달 말일.
export function exCutOf(exDateMap, ym) {
  const ex = exDateMap ? String(exDateMap[ym] || '') : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(ex) ? ex : '';
}

// 연간 그리드 표시용 — 배당락일 없는 달도 포함, 각 달 말일(배당락일이 있으면 그 전날 장 마감) 기준 평균 과표 계산
// monthYms: ['YYYY-01', ..., 'YYYY-12'] · exDateMap: { 'YYYY-MM': 'YYYY-MM-DD' } (portfolio.dividendExDate[code])
export function computeMonthlyAvgForGrid(events, monthYms, anchors?, exDateMap?) {
  const snapshots = computeRunningAvgSnapshots(events, anchors);
  const result: Record<string, number> = {};
  for (const ym of (monthYms || [])) {
    const lastDay = monthEndOfYm(ym);
    const ex = exCutOf(exDateMap, ym);
    let best = null;
    for (const s of snapshots) {
      if (s.date > lastDay) break;
      if (!ex || s.date < ex || s.anchored) best = s;
    }
    if (best && best.avgPrice > 0) result[ym] = best.avgPrice;
  }
  return result;
}

// 연간 그리드 표시용 — 각 달 말일(배당락일이 있으면 그 전날 장 마감) 기준 누적 보유 수량 계산
// 이벤트가 없으면 {} 반환 (호출부에서 currentQty로 폴백)
export function computeMonthlyQtyForGrid(events, monthYms, exDateMap?) {
  const snapshots = computeRunningAvgSnapshots(events);
  if (snapshots.length === 0) return {};
  const result: Record<string, number> = {};
  for (const ym of (monthYms || [])) {
    const lastDay = monthEndOfYm(ym);
    const ex = exCutOf(exDateMap, ym);
    let best = null;
    for (const s of snapshots) {
      if (s.date > lastDay || (ex && s.date >= ex)) break;
      best = s;
    }
    result[ym] = best != null ? best.qty : 0;
  }
  return result;
}

// ── 매도 행 과세 산출 (평균 과표 계산기) ──────────────────────────────────────
// 평균단가(=구매단가) 해석. ⚠️ 국내 주식 행의 포트폴리오 테이블 '구매단가'는 item.purchasePrice가
// 아니라 investAmount ÷ quantity 다(PortfolioTable 국내 분기). purchasePrice 필드는 해외 계좌와
// 붙여넣기 임포트에서만 기록되므로 국내 종목에서는 거의 항상 0 → 그대로 읽으면 단가 기준 과세가
// 통째로 '판정 불가'가 된다. 전량 매도·삭제된 종목(유령 행)은 둘 다 없으므로 계산기 매수 평균으로 폴백.
// 반올림하지 않는다 — 표 표시만 반올림이고 판정은 원본 정밀도로 한다.
// ⚠️ fallbackReliable=false면 events 폴백을 **쓰지 않는다**. 폴백값(계산기 매수 평균)은 매입단가가
//    비어 있는 매수 행을 통째로 제외한 '부분 평균'이라, 그대로 쓰면 실제보다 높거나 낮은 평균단가로
//    '비과세'를 확정해 버린다(조용한 오적용). 신뢰할 수 없으면 판정 불가로 흘려보내는 편이 낫다.
export function resolveAvgBuyPrice(stock, fallbackAvg, fallbackReliable = true) {
  const qty = safeNum(stock?.quantity);
  const inv = safeNum(stock?.investAmount);
  if (qty > 0 && inv > 0) return { value: inv / qty, source: 'portfolio' };
  const pp = safeNum(stock?.purchasePrice);
  if (pp > 0) return { value: pp, source: 'item' };
  const fb = safeNum(fallbackAvg);
  if (fb > 0) return fallbackReliable ? { value: fb, source: 'events' } : { value: 0, source: 'unreliable' };
  return { value: 0, source: 'none' };
}

// 매도 1건의 과세 3종(과표 기준 · 단가 기준 · 실제 과세)을 한 번에 산출한다.
//   과표 기준 = 과표기준가 − 평균 과표          (기존 '과세 금액' 열과 동일 규약)
//   단가 기준 = 매도단가   − 평균단가(구매단가)  (신규)
//   실제 과세 = 둘 다 > 0일 때만 과세, 금액은 1주당 min × 매도수량
// ⚠️ 0은 비과세다(`> 0`이 과세) — 기존 열의 `sellPerShareTax > 0` 규약과 갈리면 두 열이 모순된다.
// ⚠️ 한쪽만 준비돼도 그 값이 0 이하면 '비과세'를 확정한다(이미 확정된 사실을 '-'로 감추지 않는다).
//    반대로 '과세' 확정은 반드시 양쪽이 다 준비돼야 한다(조용한 오적용 금지).
// 세율 미적용 과세표준이다.
// ⚠️ 1주당 차이는 PER_SHARE_EPS로 0에 스냅한다 — 과표기준가는 소수 2자리가 실질 단위인데 가중평균
//    누적에서 IEEE754 잔차(1e-12 규모)가 남아, 수학적으로 0인 행이 `> 0`을 통과해 '과세 ₩0'으로
//    표시된다(표기는 0.00인데 판정은 과세라 사용자가 원인을 추적할 단서가 없다).
export const PER_SHARE_EPS = 1e-6;
const snapZero = (v) => (Math.abs(v) < PER_SHARE_EPS ? 0 : v);

export function computeSellTaxRow({ change, taxBasePrice, sellPrice, avgTaxBase, avgBuyPrice }) {
  const changeNum = safeNum(change);
  const isSell = changeNum < 0;
  const soldQty = isSell ? -changeNum : 0;
  const sell = safeNum(sellPrice);
  const exBase = safeNum(taxBasePrice);
  const avgTb = safeNum(avgTaxBase);
  const avgBuy = safeNum(avgBuyPrice);

  const sellAmount = isSell && sell > 0 ? soldQty * sell : null;

  const baseReady = isSell && exBase > 0 && avgTb > 0;
  const basePerShare = baseReady ? snapZero(exBase - avgTb) : 0;
  const baseAmount = basePerShare > 0 ? basePerShare * soldQty : 0;

  const priceReady = isSell && sell > 0 && avgBuy > 0;
  const pricePerShare = priceReady ? snapZero(sell - avgBuy) : 0;
  const priceAmount = pricePerShare > 0 ? pricePerShare * soldQty : 0;

  let taxable = null;      // true=과세 / false=비과세 / null=판정 불가(입력 부족)
  let exemptReason = null; // 'base' | 'price' | 'both'
  if (isSell) {
    const baseExempt = baseReady && basePerShare <= 0;
    const priceExempt = priceReady && pricePerShare <= 0;
    if (baseExempt || priceExempt) {
      taxable = false;
      exemptReason = baseExempt && priceExempt ? 'both' : baseExempt ? 'base' : 'price';
    } else if (baseReady && priceReady) {
      taxable = true;
    }
  }
  const actualPerShare = taxable ? Math.min(basePerShare, pricePerShare) : 0;
  const actualAmount = taxable ? actualPerShare * soldQty : 0;

  return {
    isSell, soldQty, sellAmount,
    baseReady, basePerShare, baseAmount,
    priceReady, pricePerShare, priceAmount,
    taxable, exemptReason, actualPerShare, actualAmount,
  };
}

// ── 매도 실현손익 (평균 과표 계산기) ────────────────────────────────────────
// "이 매도로 얼마를 벌었나" = 매도금액 − 매입원가 = (매도단가 − 기준단가) × 매도수량.
// 매수 행이 (현재가 × 수량 − 매입금액)으로 **미실현** 평가손익을 보여주는 것과 짝을 이루는 **실현**손익이다.
//
// ⚠️ 기준단가(basisPrice)는 '과세 금액(단가)'가 쓰는 avgBuy.value(= 포트폴리오의 **현재 시점**
//    구매단가)가 아니라 **매도 시점 러닝 평균 매입단가**여야 한다. 실현손익은 이미 확정된 과거
//    사실이라 나중 매수로 소급 변경되면 안 되기 때문이다. 그래서 별도 함수로 분리했다
//    (computeSellTaxRow는 과세 판정 전용 — 그쪽의 '현재 시점 값' 규약은 사용자 선택이라 유지).
//    되돌리면 재발하는 오류 2종:
//    ① 매도 후 추가매수(데이터 정상): 100주@8,000 매수 → 50주@9,000 매도 → 100주@12,000 매수.
//       참값 +50,000인데 현재 평균(10,666.67) 기준이면 −83,333으로 **부호가 뒤집힌다**.
//    ② 매도를 포트폴리오 표에 반영할 때 보유수량만 줄이고 투자금액을 그대로 두면 구매단가가
//       폭등해(예 8,000 → 21,621) 이익 매도가 −8,417,822 손실로 표시된다.
// ⚠️ 수익률 분모는 매도금액이 아니라 **매입원가** — 매수 행의 (손익 ÷ 매입금액)과 같은 규약이라야
//    한 표에 두 정의가 공존하지 않는다. 매도금액 분모는 전액 손실에서 −∞로 발산하기도 한다.
// ⚠️ null 계약 — 준비되지 않으면 0이 아니라 null이다. 0은 '정확히 본전'만 뜻한다.
//    (기준단가 0에 곱해 "매도금액 전액이 수익"이라고 단언하는 것이 최악의 오적용이다.)
// ⚠️ 1주당 차이는 computeSellTaxRow와 같은 PER_SHARE_EPS로 0에 스냅한다 — 스냅이 없으면
//    수학적으로 본전인 매도가 +6.3e-9 이익으로 잡혀 **이익 색(빨강)**으로 표시된다.
// ⚠️ 매도수량은 floor하지 않는다 — 같은 행의 '과세 금액(단가)'(0.5주 기준)와 값이 갈린다.
export function computeSellRealized({ change, sellPrice, basisPrice }) {
  const changeNum = safeNum(change);
  const isSell = changeNum < 0;
  const soldQty = isSell ? -changeNum : 0;
  const sell = safeNum(sellPrice);
  const basis = safeNum(basisPrice);

  const ready = isSell && sell > 0 && basis > 0;
  const amount = ready ? soldQty * sell : null;         // 매도금액
  const cost = ready ? basis * soldQty : null;          // 매입원가
  const perShare = ready ? snapZero(sell - basis) : null;
  const profit = ready ? perShare * soldQty : null;
  const rate = ready && cost > 0 ? (profit / cost) * 100 : null;

  return { isSell, soldQty, basis: ready ? basis : null, amount, cost, perShare, profit, rate };
}

// ── 매도 실현손익 기준단가 = '최저가 우선(LOFO)' 로트 매칭 ──────────────────
// 사용자 정의(2026-08): "최저점 매수가격과 매수수량으로 매도일에 대한 수익을 표시. 매수수량을
// 초과한 매도시에는 다음 최저 가격을 기준으로." → 매도수량을 **그 시점까지 남아 있는 매수분 중
// 가장 싼 로트부터** 차례로 소진시켜 원가를 구한다(lowest-cost-first-out).
// 예) 7/28 2,113주@7,778 + 7/29 761주@7,227 보유 상태에서 8/5 630주@8,260 매도
//     → 7,227 로트에서 630주 배정 → 기준단가 7,227 → +650,790(평균법 8,699.20 기준이면 −276,694).
//
// ⚠️ 이것은 **분석용 원가법**이다. 세법상 원가법(이동평균법)이 아니므로 과세 3열
//    (computeSellTaxRow)에는 절대 연결하지 말 것 — 그쪽은 종전대로 평균단가를 쓴다.
//    같은 행에서 실현손익 '이익' + 과세 '비과세'가 동시에 나오는 것이 정상이다.
// ⚠️ 로트 풀은 반드시 compareTaxEvents 순서로 **순차 소진**한다(같은 날짜는 매수 우선).
//    매도 시점 이후의 매수는 풀에 아직 없으므로, 나중 매수가 과거 실현손익을 소급 변경하지
//    못한다 — 러닝 평균 설계가 지키던 '확정된 과거 사실' 불변식을 그대로 유지한다.
// ⚠️ 같은 단가 로트는 **먼저 매수한 것부터**(seq) 배정한다. 원가 합은 같지만 배정 내역이
//    화면에 표시되므로 결정적이어야 한다(compareTaxEvents 타이브레이커와 같은 근거).
// ⚠️ 매입단가가 빈 매수 행은 로트를 만들지 못하므로 그 시점부터 풀 구성이 불완전해진다
//    → excludedSeen을 세워 이후 행을 trusted:false로 내리고 호출부가 폴백하게 한다
//    (resolveAvgBuyPrice의 fallbackReliable, buildSortedEventsWithAvg의 buyAvgTrusted와 같은 근거).
// ⚠️ 일자 없는 행은 **매수·매도 둘 다** 전 구간 신뢰 불가로 본다(`undatedTrade`, change !== 0).
//    매수만 검사하던 옛 가드는 **일자 없는 매도**를 놓쳐, 이미 팔린 최저가 로트가 풀에 그대로 남아
//    이후 매도의 기준단가를 낮추는데도 `trusted:true`로 확정했다(적대적 리뷰 실측: 100주@5,000 매수 →
//    무일자 100주 매도 → 100주@9,000 매수 → 100주 매도에서 참값 +50,000이 **+450,000**, 9배 과대.
//    게다가 셀 툴팁이 '2026-01-02 100주 × 5,000원'을 근거로 적극 단언한다).
//    무일자 행은 순서를 알 수 없어 어느 로트가 소진됐는지 정할 수 없다 — 폴백이 유일한 정답이다.
// ⚠️ 배정이 모자라면(매수 이력 부족) shortfallQty > 0으로 알리고 basis를 **단정하지 않는다** —
//    매칭된 몫의 원가를 전체 수량에 퍼뜨리면 없는 매수분을 0원 또는 싼값으로 단언하게 된다.
// ⚠️ 반환은 이벤트 **객체 식별자** 키 Map이다. 인덱스 조인은 호출부(buildSortedEventsWithAvg)가
//    날짜 없는 행을 뒤에 덧붙이는 순간 한 칸씩 밀린다(id는 중복·누락 가능).
export const LOT_QTY_EPS = 1e-9;

export function buildLofoLotSeries(events) {
  const valid = (events || [])
    .filter(e => /^\d{4}-\d{2}-\d{2}$/.test(String(e.date || '')))
    .sort(compareTaxEvents);
  const undatedTrade = (events || []).some(e => safeNum(e.change) !== 0 && !/^\d{4}-\d{2}-\d{2}$/.test(String(e.date || '')));
  const lots = [];
  let excludedSeen = undatedTrade;
  let seq = 0;
  const out = new Map();
  for (const evt of valid) {
    const change = safeNum(evt.change);
    if (change > 0) {
      const pp = safeNum(evt.purchasePrice);
      if (pp > 0) lots.push({ price: pp, qty: change, date: String(evt.date || ''), seq: seq++ });
      else excludedSeen = true;
      continue;
    }
    if (change === 0) continue;
    const order = lots
      .filter(l => l.qty > LOT_QTY_EPS)
      .sort((a, b) => (a.price - b.price) || (a.seq - b.seq));
    let rest = -change;
    const matched = [];
    for (const l of order) {
      if (rest <= LOT_QTY_EPS) break;
      const take = Math.min(l.qty, rest);
      l.qty -= take;
      rest -= take;
      matched.push({ date: l.date, price: l.price, qty: take });
    }
    const matchedQty = -change - rest;
    const cost = matched.reduce((s, m) => s + m.price * m.qty, 0);
    out.set(evt, {
      basis: matchedQty > LOT_QTY_EPS ? cost / matchedQty : 0,
      cost,
      lots: matched,
      matchedQty,
      shortfallQty: rest > LOT_QTY_EPS ? rest : 0,
      trusted: !excludedSeen,
    });
  }
  return out;
}

export function buildDividendEvents(portfolio, code) {
  if (!code) return [];
  const hist = portfolio?.dividendHistory?.[code] || {};
  const exMap = portfolio?.dividendExDate?.[code] || {};
  return Object.keys(hist)
    .map(ym => ({
      yearMonth: ym,
      exDate: exMap[ym] || `${ym}-01`,
      perShareGrossDividend: hist[ym] || 0,
    }))
    .filter(e => /^\d{4}-\d{2}-\d{2}$/.test(e.exDate))
    .sort((a, b) => b.yearMonth.localeCompare(a.yearMonth));
}

export function computeForEvent(portfolio, code, ev, taxRate) {
  const { purchases, sales, exTaxBase } = getCodeTaxBase(portfolio, code);
  const exPrice = safeNum(exTaxBase[ev.yearMonth]);
  if (!(exPrice > 0)) return null;
  const validPurchases = purchases
    .map(p => ({ ...p, shares: safeNum(p.shares), taxBasePrice: safeNum(p.taxBasePrice) }))
    .filter(p => p.shares > 0 && p.taxBasePrice > 0 && /^\d{4}-\d{2}-\d{2}$/.test(p.date))
    .map(p => ({ id: p.id, date: p.date, shares: Math.floor(p.shares), taxBasePrice: p.taxBasePrice }));
  if (validPurchases.length === 0) return null;
  const validSales = sales
    .map(s => ({ ...s, shares: safeNum(s.shares) }))
    .filter(s => s.shares > 0 && /^\d{4}-\d{2}-\d{2}$/.test(s.date))
    .map(s => ({ id: s.id, date: s.date, shares: Math.floor(s.shares) }));
  try {
    return calculateKrEtfDividendTax(
      validPurchases,
      { exDate: ev.exDate, exTaxBasePrice: exPrice, perShareGrossDividend: ev.perShareGrossDividend },
      { taxRate: taxRate / 100, sales: validSales },
    );
  } catch (e) {
    return { error: e.message };
  }
}

export function computeCodeMonthTax(portfolio, code, yearMonth, taxRate) {
  const exMap = portfolio?.dividendExDate?.[code] || {};
  const hist = portfolio?.dividendHistory?.[code] || {};
  const exDate = exMap[yearMonth];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(exDate || ''))) return null;
  const ev = {
    yearMonth,
    exDate,
    perShareGrossDividend: hist[yearMonth] || 0,
  };
  return computeForEvent(portfolio, code, ev, taxRate);
}

// 그 종목·그 배당락월의 **평균 과표 조정 상태** — 분배금 표(월 입금 내역)가 쓰는 통합 진입점.
// ⚠️ 판정은 avgTaxBaseAdjNeeded를 그대로 쓴다 — 과표 계산 탭과 **같은 함수**라 두 화면의 '조정
//    필요' 판정이 구조적으로 갈릴 수 없다. 여기서 별도 산식을 세우지 말 것.
// ⚠️ 배당 과표(exTaxBase)가 없으면 역산이 불가능하다 → null(모르는 값을 단언하지 않는다).
// 실제 과세로 평균 과표 조정 — 적용할 때 저장하는 값(역산값·근거를 함께 박제). PC 계산기 칸과 휴대폰 계산기 「배당」 창이
// 같은 함수로 만든다(사용자 요청 2026-12-15 「핸드폰에서도 수정 · PC와 일치」). d = buildTaxStockRows의 monthData 한 칸.
export function avgAdjPayloadOf(d, today) {
  return {
    value: d.suggest.value,
    kind: d.suggest.kind,
    exTaxBase: d.exNum,
    taxAmount: d.obs.taxAmount,
    qty: d.obs.qty,
    exDate: d.anchorDate,
    prevAvg: d.avgNum,
    qtySource: d.obs.qtyIsManual ? 'manual' : 'derived',
    at: today,
  };
}

export function resolveAvgAdjState(portfolio, code, ym) {
  if (!ym) return null;
  const { events, exTaxBase, avgTaxBase, avgTaxBaseAdj } = getCodeTaxBase(portfolio, code);
  const exNum = safeNum(exTaxBase[ym]);
  if (!(exNum > 0)) return null;
  const obs = resolveActualTaxObservation(portfolio, code, ym);
  if (!obs) return null;
  const adjRec = (avgTaxBaseAdj || {})[ym];
  // ⚠️ 수량을 믿을 수 없으면 **역산하지 않는다**(조용한 오적용보다 명시적 미적용). 이미 적용된
  //    조정이 있으면 그 배지는 계속 보여야 하므로 상태 자체는 돌려준다.
  if (!obs.qtyTrusted) {
    return {
      ym, exNum, avgNum: NaN, obs, adj: adjRec, applied: !!adjRec && safeNum(adjRec.value) > 0,
      suggest: null, showSuggest: false, qtyUntrusted: true,
    };
  }
  const anchors = buildAvgTaxAnchors(avgTaxBaseAdj);
  const computed = computeMonthlyAvgForGrid(events, [ym], anchors, portfolio?.dividendExDate?.[code])[ym];
  const avgNum = avgTaxBase[ym] !== undefined ? safeNum(avgTaxBase[ym]) : safeNum(computed);
  const suggest = avgTaxBaseAdjNeeded({ exTaxBase: exNum, avgTaxBase: avgNum, taxAmount: obs.taxAmount, qty: obs.qty });
  if (!suggest) return null;
  const adj = adjRec;
  const applied = !!adj && safeNum(adj.value) > 0;
  // 이미 그 값으로 조정돼 있으면 다시 제안하지 않는다(적용 후 배지만 남는다).
  const showSuggest = suggest.needed && !(applied && Math.abs(safeNum(adj.value) - suggest.value) < 0.005);
  return { ym, exNum, avgNum, obs, adj, applied, suggest, showSuggest, qtyUntrusted: false };
}
