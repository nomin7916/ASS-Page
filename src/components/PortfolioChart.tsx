// @ts-nocheck
import React, { useState, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { Settings, Search, BarChart2, Percent, PanelLeftClose, PanelLeft, RefreshCw, X, TrendingUp, HelpCircle, ArrowUpDown } from 'lucide-react';
import { ComposedChart, ResponsiveContainer, XAxis, YAxis, CartesianGrid, Area, Line, ReferenceArea, ReferenceLine, ReferenceDot, Tooltip as RechartsTooltip, Label, Customized } from 'recharts';
import { formatShortDate, formatPeriodRange, formatCurrency, formatNumber, formatFundPrice, buildIndexStatus, recessionBandsForDates, externalFlowInRange, selectionDimBands } from '../utils';
import { CHART_SELECTION } from '../design';
import CustomDatePicker from './CustomDatePicker';
import ChartRangeControls from './ChartRangeControls';
import CompStockChips from './CompStockChips';
import { extractLinkLabel, AvgTag, stackAvgTags } from '../chartUtils';
import { compAvgLines, compTradeDots, rowExtremes } from '../watchlistChart';
import { detectMarket } from '../watchlistQuote';
import { TradeMarkShape, TradeMarkPop } from './TradeMarks';
import { ExtremeLayer } from './ExtremeMarks';
import { CHART_NAME_TO_POINT_KEY } from '../constants';

export default function PortfolioChart({
  activePortfolioAccountType,
  customLinks, setCustomLinks,
  overseasLinks, setOverseasLinks,
  isLinkSettingsOpen, setIsLinkSettingsOpen,
  dateRange, setDateRange,
  chartPeriod, setChartPeriod,
  showTotalEval, setShowTotalEval,
  showReturnRate, setShowReturnRate,
  isAvgPriceMode, setIsAvgPriceMode,
  showCalcVerify, setShowCalcVerify,
  showMarketPanel, setShowMarketPanel,
  setIsScaleSettingOpen,
  showIndexVerify, setShowIndexVerify,
  showKospi,
  showSp500,
  showNasdaq,
  goldIndicators, setGoldIndicators,
  goldIndicatorColors, setGoldIndicatorColors,
  compStocks, setCompStocks,
  compHoldings,
  compTrades,
  userFeatures,
  finalChartData,
  effectiveShowIndicators,
  selectionResult,
  refAreaLeft, refAreaRight,
  hoverStore,
  appliedRange,
  stockListingDates, setStockListingDates,
  autoFetchedCodes,
  indicatorHistoryMap,
  stockHistoryMap,
  indicatorHistoryLoading,
  stockFetchStatus,
  fetchIndicatorHistory,
  handleSearchClick,
  handleAddCompStock,
  handleChartMouseDown,
  handleChartMouseMove,
  handleChartMouseUp,
  handleChartMouseLeave,
  handleChartDoubleClick,
  anchorDate,
  handleCompStockBlur,
  handleToggleComp,
  handleFetchCompHistory,
  handleForceRefetchComp,
  handleRemoveCompStock,
  defaultSelectionResult,
  effectiveDateKey,
  depositHistory,
  depositHistory2,
}) {
  const [showPrincipal, setShowPrincipal] = useState(false);
  const [isXl, setIsXl] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1280px)').matches);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1280px)');
    const apply = () => setIsXl(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  const chartDateSet = new Set(finalChartData.map(d => d.date));
  // 조회기간에 겹치는 역사적 경기침체(NBER) 구간을 실제 데이터 날짜로 스냅해 음영 표시
  // (드래그 선택 시 매 mousemove 재렌더 → 정렬 반복 방지 위해 memo)
  const recessionBands = useMemo(
    () => recessionBandsForDates(finalChartData.map(d => d.date)),
    [finalChartData]
  );
  // 드래그 구간 선택 — 선택 '밖'을 덮을 딤 밴드(선택 창은 원본 그대로 두어 대비를 만든다).
  // 드래그 중 매 mousemove마다 refAreaRight가 바뀌므로 memo로 findIndex 반복을 줄인다.
  const selectionDim = useMemo(
    () => selectionDimBands(finalChartData, refAreaLeft, refAreaRight),
    [finalChartData, refAreaLeft, refAreaRight]
  );
  const isOverseas = activePortfolioAccountType === 'overseas';
  const fmtMoney = (v) => isOverseas
    ? '$' + Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 })
    : formatCurrency(v);

  // 수익률 라인 = **항상 누적 TWR 재베이스**('기간 수익률', 2026-07 통일 — 시계 아이콘 토글 제거).
  //   입출금 보정 완료 → 입금해도 곡선이 왜곡되지 않는다. 원금대비 (V−C)/C는 요약 카드·추이 표
  //   누적 열에만 남는다(차트 라인 아님).
  // ⚠️ 라인을 'V(t)÷V(시작)−1'(평가액 증감률: 입금액이 분자에 들어가 +747%로 부풀고 실손익 −536만)나
  //    원금대비(입금일 분모 급증 절벽)로 되돌리지 말 것 — 라벨도 '평가액 증감'으로 되돌리지 말 것.
  // ⚠️ 범례·툴팁·정보패널이 반드시 같은 라벨을 써야 한다. chartUtils의 [구간: x%] 태그 매칭도
  //    이 문자열을 보므로, 여기를 바꾸면 chartUtils의 name 비교도 같이 바꿀 것.
  const myReturnLabel = '기간 수익률';

  // 비교 종목 중 이 계좌가 보유한 종목의 매입가 점선(사용자 요청 2026-11-13 — 관심종목 차트 창처럼).
  // 높이 = 그 종목 조회기간 첫 종가 0% 눈금(holdingPct) · 시세 선이 40% 미만으로 눌릴 만큼 먼 매입가는
  // 눈금을 넓히지 않고 위·아래 가장자리에 표시만 한다(compAvgLines → holdingLayout, 차트 창과 같은 규칙).
  // 눈금 판정에 넣는 선 = 아래 렌더에서 왼쪽 % 눈금에 실제로 그리는 선과 같은 조건.
  const showCompLines = userFeatures.feature1 && activePortfolioAccountType !== 'gold';
  const leftLevelKeys = [
    ...(showReturnRate ? ['principalReturnRate'] : []),
    ...(userFeatures.feature1 && showKospi ? ['kospiRate'] : []),
    ...(userFeatures.feature1 && showSp500 ? ['sp500Rate'] : []),
    ...(userFeatures.feature1 && showNasdaq ? ['nasdaqRate'] : []),
    ...(userFeatures.feature1 ? Object.keys(effectiveShowIndicators || {}).filter(k => effectiveShowIndicators[k] && indicatorHistoryMap[k]).map(k => `${k}RateScaled`) : []),
    ...(showCompLines ? compStocks.map((c, i) => (c.active ? `comp${i + 1}Rate` : '')).filter(Boolean) : []),
  ];
  const avgLines = showCompLines ? compAvgLines(finalChartData, compStocks, compHoldings, isOverseas ? 'us' : 'kr', leftLevelKeys) : [];
  const avgColor = (l) => compStocks[l.idx]?.color || '#10b981';
  const fmtAvgPx = (mk, v) => mk === 'us'
    ? '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : mk === 'fund' ? formatFundPrice(v) : formatNumber(Math.round(v));
  const avgText = (l) => `매입가 ${fmtAvgPx(l.mk, l.avg)}${Number.isFinite(l.ret) ? ` · ${l.ret > 0 ? '+' : ''}${l.ret.toFixed(2)}%` : ''}`;
  const chartBoxRef = useRef(null);
  useEffect(() => {
    const box = chartBoxRef.current;
    if (!box || typeof MutationObserver === 'undefined') return;
    stackAvgTags(box);
    const mo = new MutationObserver(() => stackAvgTags(box));
    mo.observe(box, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-avg-y'] });
    return () => mo.disconnect();
  }, []);
  // 비교 종목 중 이 계좌에서 사고판 종목의 매수 ▲(빨강)·매도 ▼(파랑) 표시(사용자 요청 2026-12-03 — 종목 차트 창과 같은 모양·규칙).
  // 계산은 compTradeDots 한 곳(차트 행·비교 종목·이 계좌 매매 기록 buildTradeMarks) · 누르면 일자·수량·가격·계좌.
  const [showTrades, setShowTrades] = useState(true);
  const [markPop, setMarkPop] = useState(null);
  const tradeAll = useMemo(
    () => (showCompLines ? compTradeDots(finalChartData, compStocks, compTrades, isOverseas ? 'us' : 'kr') : []),
    [showCompLines, finalChartData, compStocks, compTrades, isOverseas],
  );
  const tradeDots = showTrades ? tradeAll : [];
  const tradeMk = (idx) => (isOverseas ? 'us' : detectMarket(compStocks[idx]?.code || '') === 'fund' ? 'fund' : 'kr');
  // 매매 창의 현재가 = 그 비교 종목의 차트 마지막 종가(사용자 요청 2026-12-14 — 수익률·손익)
  const tradeNow = (idx) => {
    const k = `comp${idx + 1}Point`;
    for (let i = finalChartData.length - 1; i >= 0; i--) { const v = finalChartData[i]?.[k]; if (typeof v === 'number' && v > 0) return v; }
    return 0;
  };

  // 고점·저점 표시(사용자 요청 2026-12-23 — M-STOCK 형식 「→ 14,219(26.10.07), -22.08%」): 나의 수익률 = 그날 수익률 · 비교 종목 = 그날 종가 · 뒤 % = 그 고점·저점에서 지금까지
  const extMarks = useMemo(() => rowExtremes(finalChartData, [
    showReturnRate && { key: 'my', rate: 'principalReturnRate', color: '#ef4444', fmt: (v) => `${v > 0 ? '+' : ''}${v.toFixed(2)}%` },
    ...(showCompLines ? compStocks.map((c, i) => c.active && { key: `c${i}`, rate: `comp${i + 1}Rate`, price: `comp${i + 1}Point`, color: c.color || '#10b981', fmt: (v) => fmtAvgPx(tradeMk(i), v) }) : []),
  ]).map((m) => ({ ...m, axisId: 'left' })), [finalChartData, showReturnRate, showCompLines, compStocks, isOverseas]);
  // 고점·저점 글이 피해 갈 매입가 태그
  const extTagKey = avgLines.filter((l) => l.pin === '').map((l) => `${l.v}|${avgText(l)}`).join('\n');
  const extTags = useMemo(() => (extTagKey ? extTagKey.split('\n').map((t) => { const k = t.indexOf('|'); return { v: Number(t.slice(0, k)), axisId: 'left', text: t.slice(k + 1) }; }) : []), [extTagKey]);

  const fmtMarkerAmt = (amt) => {
    const a = Math.abs(amt);
    if (a >= 1e8) return (amt / 1e8).toFixed(1).replace(/\.0$/, '') + '억';
    if (a >= 1e4) return Math.round(amt / 1e4) + '만';
    return String(amt);
  };
  const depositMarkers = Object.entries(
    (depositHistory || [])
      .filter(d => !d.noPrincipal && d.amount && chartDateSet.has(d.date))
      .reduce((acc, d) => { acc[d.date] = (acc[d.date] || 0) + d.amount; return acc; }, {} as Record<string, number>)
  ).map(([date, amount]) => ({ date, amount, type: 'deposit' }));
  const withdrawalMarkers = Object.entries(
    (depositHistory2 || [])
      .filter(d => !d.noPrincipal && d.amount && chartDateSet.has(d.date))
      .reduce((acc, d) => { acc[d.date] = (acc[d.date] || 0) + d.amount; return acc; }, {} as Record<string, number>)
  ).map(([date, amount]) => ({ date, amount, type: 'withdrawal' }));

  return (
    <div className="bg-[#1e293b] rounded-xl border border-gray-700 overflow-hidden shadow-lg flex-1 min-w-0 flex flex-col">
      <div className="p-3 bg-[#0f172a] text-white font-bold text-sm border-b border-gray-700 flex flex-col shrink-0 gap-3">
        {/* 사이트 링크 버튼 */}
        {(() => {
          const isOverseasChart = activePortfolioAccountType === 'overseas';
          const activeLinks = isOverseasChart ? overseasLinks : customLinks;
          const setActiveLinks = isOverseasChart ? setOverseasLinks : setCustomLinks;
          return (
            <>
              <div className="flex items-center gap-1.5">
                {activeLinks.slice(0, 3).map((link, i) => {
                  const label = link.name?.trim() ? link.name.trim().slice(0, 7) : extractLinkLabel(link.url);
                  return (
                    <button key={i} onClick={() => link.url && window.open(link.url.startsWith('http') ? link.url : 'https://' + link.url, '_blank')} className={`bg-gray-800 hover:bg-gray-700 text-blue-300 h-[28px] rounded shadow transition border border-gray-600 flex items-center justify-center font-bold tracking-tight ${label ? 'px-2 text-[11px] min-w-[28px]' : 'w-[28px] text-xs'}`} title={link.url || `버튼 ${i + 1} 설정 필요`}>{label ?? (i + 1)}</button>
                  );
                })}
                <button onClick={() => setIsLinkSettingsOpen(!isLinkSettingsOpen)} className="bg-gray-800 hover:bg-gray-700 text-gray-400 w-[30px] h-[30px] rounded shadow transition border border-gray-600 flex items-center justify-center" title="퀵 링크 설정"><Settings size={14} /></button>
              </div>
              {isLinkSettingsOpen && (
                <div className="flex flex-wrap gap-3 pb-1 border-b border-gray-700/50">
                  {isOverseasChart && <div className="w-full text-[10px] text-sky-400/70 font-bold">🌐 해외계좌 전용 링크 (다른 계좌에 영향 없음)</div>}
                  {activeLinks.slice(0, 3).map((l, i) => (
                    <div key={i} className="flex flex-col gap-1.5 flex-1 min-w-[160px] max-w-[240px]">
                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] text-gray-500 font-bold ml-1">버튼 {i + 1} 이름 <span className="text-gray-600 font-normal">(직접 입력, 최대 7자)</span></span>
                        <input type="text" maxLength={7} className="bg-gray-900 border border-gray-600 rounded px-2 py-1.5 text-xs text-white w-full outline-none focus:border-blue-400 shadow-inner font-normal" value={l.name || ''} onChange={(e) => { const n = [...activeLinks]; n[i] = { ...n[i], name: e.target.value }; setActiveLinks(n); }} placeholder="비워두면 URL에서 자동 추출" />
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] text-gray-500 font-bold ml-1">버튼 {i + 1} 연결 (URL)</span>
                        <input type="text" className="bg-gray-900 border border-gray-600 rounded px-2 py-1.5 text-xs text-white w-full outline-none focus:border-blue-500 shadow-inner font-normal" value={l.url} onChange={(e) => { const n = [...activeLinks]; n[i] = { ...n[i], url: e.target.value }; setActiveLinks(n); }} placeholder="https://..." />
                      </div>
                    </div>
                  ))}
                  <button onClick={() => setIsLinkSettingsOpen(false)} className="self-end bg-blue-600 hover:bg-blue-500 text-white px-4 py-1.5 rounded text-xs font-bold shadow transition">완료</button>
                </div>
              )}
            </>
          );
        })()}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* gold 계좌: 고정 지표 4개 칩 / 그 외: 비교종목 칩 */}
            {userFeatures.feature1 && activePortfolioAccountType === 'gold' && (
              <div className="flex flex-wrap items-center gap-2">
                {([
                  { key: 'goldIntl', label: 'Gold(국제)' },
                  { key: 'goldKr',   label: '국내금(KRX)' },
                  { key: 'usdkrw',  label: 'USD/KRW' },
                  { key: 'dxy',     label: 'DXY' },
                ] as const).map(({ key, label }) => {
                  const active = goldIndicators[key];
                  const color = goldIndicatorColors[key];
                  const loading = indicatorHistoryLoading[key];
                  return (
                    <div
                      key={key}
                      className="flex items-center gap-0 rounded-md overflow-hidden shrink-0 border transition-colors select-none"
                      style={{ borderColor: active ? color : '#4b5563', backgroundColor: active ? `${color}22` : '#1f2937' }}
                    >
                      <div
                        className="relative flex items-center justify-center w-5 self-stretch border-r border-gray-700/50 hover:bg-gray-700/30 transition-colors cursor-pointer"
                        title="선 색상 변경"
                        onClick={e => e.stopPropagation()}
                      >
                        <div className="w-2.5 h-2.5 rounded-full shadow-sm pointer-events-none" style={{ backgroundColor: color }} />
                        <input
                          type="color"
                          value={color}
                          onChange={e => setGoldIndicatorColors(p => ({ ...p, [key]: e.target.value }))}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        />
                      </div>
                      <button
                        className="pr-2.5 pl-2 py-1.5 text-[10px] font-bold transition-colors flex items-center gap-1 cursor-pointer"
                        style={{ color: active ? color : '#6b7280', backgroundColor: 'transparent' }}
                        onClick={() => {
                          if (!indicatorHistoryMap[key]) fetchIndicatorHistory(key, null, null);
                          setGoldIndicators(p => ({ ...p, [key]: !p[key] }));
                        }}
                      >
                        {label}
                        {loading && <RefreshCw size={10} className="animate-spin text-gray-400" />}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
            {userFeatures.feature1 && activePortfolioAccountType !== 'gold' && <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1 w-full xl:w-auto xl:flex-wrap xl:overflow-visible xl:pb-0 xl:mx-0 xl:px-0">
              <CompStockChips
                compStocks={compStocks}
                setCompStocks={setCompStocks}
                stockHistoryMap={stockHistoryMap}
                stockListingDates={stockListingDates}
                setStockListingDates={setStockListingDates}
                appliedRange={appliedRange}
                autoFetchedCodes={autoFetchedCodes}
                stockFetchStatus={stockFetchStatus}
                handleAddCompStock={handleAddCompStock}
                handleToggleComp={handleToggleComp}
                handleCompStockBlur={handleCompStockBlur}
                handleFetchCompHistory={handleFetchCompHistory}
                handleForceRefetchComp={handleForceRefetchComp}
                handleRemoveCompStock={handleRemoveCompStock}
              />
              <button onClick={() => setShowIndexVerify(!showIndexVerify)} className={`shrink-0 px-2 py-1.5 rounded text-[11px] font-bold transition-colors flex items-center gap-1 ml-1 ${showIndexVerify ? 'bg-blue-900/50 text-blue-300 border border-blue-500/50' : 'bg-transparent text-gray-500 hover:bg-gray-700 border border-gray-700'}`} title="지수 데이터 검증">
                <Search size={12} />
              </button>
            </div>}
          </div>
          <div className="flex items-center justify-end gap-3 w-full xl:w-auto">
            <ChartRangeControls
              dateRange={dateRange}
              setDateRange={setDateRange}
              period={chartPeriod}
              setPeriod={setChartPeriod}
              onSearch={handleSearchClick}
            />
          </div>
        </div>
        {userFeatures.feature1 && (
        <div className="flex justify-between items-center pt-2 border-t border-gray-700/50">
          <div className="flex items-center gap-1">
            <button
              onClick={() => setShowTotalEval(!showTotalEval)}
              className={`p-1.5 rounded border flex items-center justify-center transition-colors ${showTotalEval ? 'text-gray-300 bg-gray-800 border-gray-600' : 'text-gray-500 border-transparent hover:text-gray-300 hover:bg-gray-800 hover:border-gray-700'}`}
              title="자산 총액 표시"
            ><BarChart2 size={14} /></button>
            <button
              onClick={() => setShowPrincipal(!showPrincipal)}
              className={`p-1.5 rounded border flex items-center justify-center transition-colors ${showPrincipal ? 'text-cyan-400 bg-cyan-900/20 border-cyan-700/40' : 'text-gray-500 border-transparent hover:text-gray-300 hover:bg-gray-800 hover:border-gray-700'}`}
              title="투자원금 표시"
            ><TrendingUp size={14} /></button>
            <button
              onClick={() => setShowReturnRate(!showReturnRate)}
              className={`p-1.5 rounded border flex items-center justify-center transition-colors ${showReturnRate ? 'text-red-400 bg-red-900/20 border-red-700/40' : 'text-gray-500 border-transparent hover:text-gray-300 hover:bg-gray-800 hover:border-gray-700'}`}
              title="기간 수익률(%) 표시 — 조회시작을 0%로 두고 입출금 영향을 제거한 순수 시장 수익률(TWR)입니다. 입금·출금이 있어도 곡선이 왜곡되지 않습니다."
            ><Percent size={14} /></button>
            {tradeAll.length > 0 && (
              <button
                onClick={() => { setShowTrades((v) => !v); setMarkPop(null); }}
                className={`px-1.5 py-1 rounded border flex items-center gap-1 text-[11px] transition-colors ${showTrades ? 'text-rose-300 bg-rose-500/10 border-rose-500/40' : 'text-gray-500 border-transparent hover:text-rose-300 hover:bg-gray-800 hover:border-gray-700'}`}
                title={showTrades ? '매수·매도 표시 숨기기' : '매수·매도 표시 보이기'}
              ><ArrowUpDown size={12} /> 매매</button>
            )}
            {activePortfolioAccountType !== 'gold' && (<>
              <div className="w-px h-3 bg-gray-700 mx-0.5" />
              <button
                onClick={() => setShowMarketPanel(p => !p)}
                className={`p-1.5 rounded border flex items-center justify-center transition-colors ${showMarketPanel ? 'text-blue-400 bg-blue-900/20 border-blue-700/40' : 'text-gray-500 border-transparent hover:text-gray-300 hover:bg-gray-800 hover:border-gray-700'}`}
                title={showMarketPanel ? '시장 지표 숨기기' : '시장 지표 표시'}
              >{showMarketPanel ? <PanelLeftClose size={14} /> : <PanelLeft size={14} />}</button>
            </>)}
          </div>
          <button
            onClick={() => setIsScaleSettingOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-bold transition-all bg-indigo-900/40 text-indigo-300 border border-indigo-500/40 hover:bg-indigo-800/60"
            title="지표별 변동폭 배율 설정"
          >
            ⚙️ 지표 배율 설정
          </button>
        </div>
        )}

        {showIndexVerify && (
          <div className="mt-2 border-t border-gray-700/50 pt-3 animate-in fade-in slide-in-from-top-1">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                 <span className="text-[11px] text-blue-300 font-bold">📊 종목 데이터 검증</span>
                 <span className="text-[10px] text-gray-500">새로고침(🔄) 버튼으로 최신 데이터 수집 | 🟢 정상 🟡 부분/구형 🔴 실패 ⚪ 미수집</span>
              </div>
              <button onClick={() => setShowIndexVerify(false)} className="text-gray-500 hover:text-white p-1"><X size={12} /></button>
            </div>
            <div className="mb-3 p-2 bg-gray-800/60 rounded-lg border border-gray-700 text-[10px] text-gray-400 leading-relaxed">
              <span className="text-yellow-400 font-bold">📥 수동 CSV 업로드 방법:</span>
              <span className="ml-2">주황색 📤 버튼 → CSV 파일 선택. 파일명에 </span>
              <span className="text-yellow-300 font-bold">KOSPI</span> / <span className="text-purple-300 font-bold">SP500</span> / <span className="text-teal-300 font-bold">NASDAQ</span>
              <span className="ml-1">포함 필요.</span>
              <span className="ml-2 text-gray-500">지원형식: 네이버증권 / investing.com / stooq CSV</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] border-collapse min-w-[600px]">
                <thead>
                  <tr className="text-gray-500 border-b border-gray-700">
                    <th className="py-1.5 px-3 text-left font-normal">지수/종목</th>
                    <th className="py-1.5 px-3 text-center font-normal">상태</th>
                    <th className="py-1.5 px-3 text-center font-normal">출처</th>
                    <th className="py-1.5 px-3 text-right font-normal">데이터 건수</th>
                    <th className="py-1.5 px-3 text-center font-normal">최신일자</th>
                    <th className="py-1.5 px-3 text-right font-normal">최신값</th>
                    <th className="py-1.5 px-3 text-center font-normal">오늘과의 차이</th>
                    <th className="py-1.5 px-3 text-center font-normal">수집시각</th>
                  </tr>
                </thead>
                <tbody>
                  {compStocks.filter(c => c.code && c.active).map((comp, idx) => {
                     const hist = stockHistoryMap[comp.code];
                     const hasData = hist && Object.keys(hist).length > 0;
                     const actualStatus = hasData ? buildIndexStatus(hist, '종목데이터') : null;

                     const statusBadge = !actualStatus ? (
                      <span className="text-gray-500">⚪ 미수집</span>
                    ) : actualStatus.status === 'success' ? (
                      <span className="text-green-400">🟢 정상</span>
                    ) : actualStatus.status === 'partial' ? (
                      <span className="text-yellow-400">🟡 현재가만</span>
                    ) : (
                      <span className="text-red-400">🔴 실패</span>
                    );
                    const gapText = actualStatus?.gapDays != null
                      ? (actualStatus.gapDays === 0 ? '오늘' : actualStatus.gapDays <= 3 ? `${actualStatus.gapDays}일 전 (정상)` : actualStatus.gapDays <= 7 ? `${actualStatus.gapDays}일 전 ⚠️` : `${actualStatus.gapDays}일 전 ❌`)
                      : '-';
                    const gapColor = actualStatus?.gapDays != null
                      ? (actualStatus.gapDays <= 3 ? 'text-green-400' : actualStatus.gapDays <= 7 ? 'text-yellow-400' : 'text-red-400')
                      : 'text-gray-500';

                     return (
                       <tr key={`comp-${idx}`} className="border-b border-gray-700/50 hover:bg-gray-800/30">
                        <td className={`py-2 px-3 font-bold text-gray-300`}>{comp.name || comp.code} <span className="text-[9px] text-gray-500 font-mono ml-1">({comp.code})</span></td>
                        <td className="py-2 px-3 text-center">{statusBadge}</td>
                        <td className="py-2 px-3 text-center text-gray-400">{actualStatus?.source || '-'}</td>
                        <td className="py-2 px-3 text-right text-gray-300 font-mono">{actualStatus?.count ? `${actualStatus.count.toLocaleString()}건` : '-'}</td>
                        <td className="py-2 px-3 text-center text-gray-300 font-mono">{actualStatus?.latestDate || '-'}</td>
                        <td className="py-2 px-3 text-right text-white font-bold font-mono">
                          {actualStatus?.latestValue ? actualStatus.latestValue.toLocaleString('ko-KR', { maximumFractionDigits: 2 }) : '-'}
                        </td>
                        <td className={`py-2 px-3 text-center font-bold ${gapColor}`}>{gapText}</td>
                        <td className="py-2 px-3 text-center text-gray-500">{actualStatus?.updatedAt || '-'}</td>
                      </tr>
                     )
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-2 text-[10px] text-gray-600 flex flex-wrap gap-3">
              <span>💡 오늘과의 차이가 3일 이하면 정상 | 4~7일: 주의 | 8일 이상: 재수집 필요</span>
              <span>💾 백업 파일 저장 시 수집된 지수 데이터도 함께 저장됩니다</span>
              <span>📥 직접 수집 실패 시 Colab 버튼으로 JSON 파일 다운 후 주입 가능</span>
            </div>
          </div>
        )}
      </div>

      {/* 호버 정보 패널 — 마우스 위치 저장소를 이 조각만 구독한다(성능 개선 2-2) */}
      <HoverInfoPanel hoverStore={hoverStore} finalChartData={finalChartData} isOverseas={isOverseas} />

      {/* 드래그 기간 선택 결과 패널 */}
      {(() => {
        const displayResult = selectionResult ?? defaultSelectionResult;
        // 표기 기준: 조회시작 0%(TWR) 모드는 선택기간 구간 수익률(두 끝점 TWR의 비),
        // 일반 모드는 투자원금 기준 누적 수익률(종료일 시점). 과거엔 두 모드 모두 누적값을 써
        // 구간이 하락해도 +누적%가 표시되는 불일치(예: 손익 −81M인데 +64%)가 있었음.
        // ⚠️ TWR 모드에서 displayResult.rate(평가액 비율)로 되돌리지 말 것 — 입금액이 분자에
        //    들어가 라인(+보정된 %)과 정보패널(+부풀린 %)이 정면으로 갈린다.
        const myReturnRate = displayResult ? (displayResult.myReturnPeriodRate ?? null) : null;
        // (시작일, 종료일] 반개구간 — 시작일 평가액엔 그 이전 흐름이 이미 반영돼 있다.
        // 해외계좌는 차트 평가액이 USD이므로 원장 금액(USD)을 환산 없이 그대로 쓴다(App.tsx 해외 원금 계산과 동일).
        // ⚠️ 이 흐름은 '입출금 보정됨' 배지 **표시 전용**이다. ₩ 값은 아래 displayResult.profit(누적 Σ dodAbsChange
        //    차분 — %와 같은 소스)이며, 옛 `endEval − startEval − periodNetFlow`(원장 raw)로 되돌리지 말 것:
        //    %는 보류·이월·장부 관측을 거친 TWR인데 ₩만 raw면 같은 줄에서 모순된다(실측 +0.14% vs +5,078,791).
        const periodFlow = displayResult
          ? externalFlowInRange(depositHistory, depositHistory2, displayResult.startDate, displayResult.endDate)
          : null;
        const periodNetFlow = periodFlow ? periodFlow.in - periodFlow.out : 0;
        return (
          <div className="px-4 py-2 border-t border-gray-700/40 bg-[#060f1e]/70 min-h-[36px] shrink-0">
            {displayResult ? (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowCalcVerify(!showCalcVerify)}
                    className={`shrink-0 p-0.5 rounded transition-colors flex items-center justify-center ${showCalcVerify ? 'text-sky-300' : 'text-gray-600 hover:text-gray-300'}`}
                    title="각 선의 계산식·데이터 출처 검증"
                  >
                    <HelpCircle size={13} />
                  </button>
                  <span className="text-gray-500 text-[10px] font-bold shrink-0" title="드래그로 구간 선택 · 더블클릭으로 시작점을 고정한 뒤 클릭하거나 드래그해 끝점 지정 (Esc 취소)">{selectionResult ? '선택 기간' : '조회기간'}</span>
                  <span className="text-gray-300 text-[11px] font-bold">{formatPeriodRange(displayResult.startDate, displayResult.endDate)}</span>
                  {anchorDate && <span className="text-sky-300 text-[10px] font-bold shrink-0 ml-1">시작점 고정 {formatShortDate(anchorDate)} — 끝점을 클릭하거나 드래그해 놓으세요 (Esc 취소)</span>}
                </div>
                {showCalcVerify && (() => {
                  const vStart = finalChartData.find(d => d.date === displayResult.startDate);
                  const vEnd = finalChartData.find(d => d.date === displayResult.endDate);
                  const fmtRate = (r) => r == null ? '—' : `${r > 0 ? '+' : ''}${Number(r).toFixed(2)}%`;
                  const rateCls = (r) => r == null ? 'text-gray-400' : (r >= 0 ? 'text-red-400' : 'text-blue-400');
                  const fmtPt = (v) => v == null ? '—' : Number(v).toLocaleString();
                  const isOverseasComp = activePortfolioAccountType === 'overseas';
                  const Row = ({ label, source, value, date, extra }) => (
                    <>
                      <span className="text-gray-500 whitespace-nowrap">{label}</span>
                      <span className="text-gray-300 leading-snug">
                        <span className="text-gray-400">{source}</span>
                        <span className="mx-1 text-gray-600">·</span>
                        <span className="font-mono text-gray-200">{value}</span>
                        {date && <span className="ml-1 text-gray-600">({date})</span>}
                        {extra}
                      </span>
                    </>
                  );
                  return (
                    <div className="rounded-lg border border-sky-700/40 bg-[#0a1322]/80 p-2.5 animate-in fade-in slide-in-from-top-1">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[11px] text-sky-300 font-bold">🔍 시리즈별 계산식 · 데이터 출처</span>
                        <button onClick={() => setShowCalcVerify(false)} className="text-gray-500 hover:text-white p-0.5"><X size={12} /></button>
                      </div>

                      {/* ① 수익률 — 기간 수익률(누적 TWR, 입출금 보정) */}
                      <div className="py-2 border-t border-gray-700/30 first:border-t-0 first:pt-0">
                        <div className="flex items-center gap-1.5 mb-1">
                          <div className="w-2 h-2 rounded-sm shrink-0 bg-red-500" />
                          <span className="text-[11px] font-bold text-red-400">{myReturnLabel}</span>
                          <span className={`text-[11px] font-black ${rateCls(myReturnRate)}`}>{fmtRate(myReturnRate)}</span>
                        </div>
                        {myReturnRate != null ? (
                          <>
                            <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[10px] pl-3.5">
                              <Row
                                label="시작"
                                source="투자원금 / 평가자산(예수금 포함)"
                                value={`${vStart?.principalAmount != null ? fmtMoney(vStart.principalAmount) : '—'} / ${vStart?.evalAmount != null ? fmtMoney(vStart.evalAmount) : '—'}`}
                                date={formatShortDate(displayResult.startDate)}
                                extra={(() => {
                                  // TWR 모드: 두 끝점 모두 '조회시작 기준 누적 TWR'을 그대로 보여준다.
                                  // (헤드라인 myReturnRate는 두 값의 비 = 선택 구간 수익률)
                                  // 과거처럼 시작을 0으로 단언하면 드래그로 중간 구간을 잡았을 때 틀린다.
                                  const startRate = vStart?.principalReturnRate;
                                  return startRate != null && <span className={`ml-1 font-bold ${rateCls(startRate)}`}>→ {fmtRate(startRate)}</span>;
                                })()}
                              />
                              <Row
                                label="종료"
                                source="투자원금 / 평가자산(예수금 포함)"
                                value={`${displayResult.principalAtEnd != null ? fmtMoney(displayResult.principalAtEnd) : '—'} / ${displayResult.endEval != null ? fmtMoney(displayResult.endEval) : '—'}`}
                                date={formatShortDate(displayResult.endDate)}
                                extra={(() => {
                                  // 시작 행과 같은 기준(누적)을 쓴다. 원금대비 모드에서는
                                  // vEnd.principalReturnRate === principalReturnRateAtEnd === myReturnRate 로 동일하다.
                                  const endRate = vEnd?.principalReturnRate ?? myReturnRate;
                                  return endRate != null && <span className={`ml-1 font-bold ${rateCls(endRate)}`}>→ {fmtRate(endRate)}</span>;
                                })()}
                              />
                              <span className="text-gray-500">계산식</span>
                              <span className="text-sky-200/90 font-mono leading-snug">
                                {'누적 = Π(1 + 일간 수익률) − 1 · 일간 = (당일 평가 + 출금) ÷ (전일 평가 + 입금) − 1 · 구간 = (1+누적종료) ÷ (1+누적시작) − 1'}
                              </span>
                              <span className="text-gray-500">출처</span>
                              <span className="text-gray-400 leading-snug">
                                {'일간 수익률 = 자산 평가액 추이 표의 일간 수익률과 동일한 입출금 보정값(Modified Dietz — 입금은 기초·출금은 기말 가중) · 평가자산 = 당일 총평가액(예수금 포함, 수량×종가 재계산) · 주말·휴장 등 평가 변동이 없는 날은 배율 1(직전값 유지)'}
                              </span>
                            </div>
                            <div className="mt-1.5 ml-3.5 p-1.5 rounded bg-gray-800/40 border border-gray-700/40 text-[9.5px] text-gray-400 leading-relaxed">
                              <>ℹ️ 조회 시작일을 0%로 둔 <b>기간 수익률(TWR)</b>입니다. 입금·출금은 일간 수익률 단계에서 이미 제거되므로 <b className="text-green-400">입출금 규모가 곡선을 왜곡하지 않습니다</b> — 돈을 넣었다고 수익률이 오르거나, 원금이 늘어 수익률이 희석되는 일이 없습니다. 지수·비교종목 선과 같은 기준(시작 0%)이라 직접 비교할 수 있습니다. 내 돈이 원금 대비 얼마나 불었는지는 요약 카드·자산 평가액 추이 표에서 확인할 수 있습니다.</>
                            </div>
                          </>
                        ) : (
                          <div className="ml-3.5 text-[10px] text-gray-500">입출금 내역 또는 투자 원금을 입력하면 표시됩니다.</div>
                        )}
                      </div>

                      {/* ③ 비교종목 */}
                      {compStocks.map((comp, ci) => {
                        if (!comp.active || !comp.code) return null;
                        const rate = displayResult[`comp${ci + 1}PeriodRate`];
                        if (rate == null) return null;
                        const startPt = vStart?.[`comp${ci + 1}Point`];
                        const endPt = vEnd?.[`comp${ci + 1}Point`];
                        const color = comp.color || '#10b981';
                        return (
                          <div key={comp.id} className="py-2 border-t border-gray-700/30">
                            <div className="flex items-center gap-1.5 mb-1">
                              <div className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: color }} />
                              <span className="text-[11px] font-bold" style={{ color }}>{comp.name || comp.code}</span>
                              <span className={`text-[11px] font-black ${rateCls(rate)}`}>{fmtRate(rate)}</span>
                            </div>
                            <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[10px] pl-3.5">
                              <Row label="시작" source={`비교종목 ${isOverseasComp ? '해외 ' : ''}API 종가`} value={fmtPt(startPt)} date={formatShortDate(displayResult.startDate)} />
                              <Row label="종료" source={`비교종목 ${isOverseasComp ? '해외 ' : ''}API 종가`} value={fmtPt(endPt)} date={formatShortDate(displayResult.endDate)} />
                              <span className="text-gray-500">계산식</span>
                              <span className="text-sky-200/90 font-mono leading-snug">(종료종가 ÷ 시작종가 − 1) × 100 = {fmtRate(rate)}</span>
                            </div>
                            <div className="mt-1 ml-3.5 text-[9.5px] text-gray-500 leading-snug">* 네이버→KIS→야후 종가, 15일 역탐색·수정주가 미반영. 차트 선은 0% 기준 정규화이나 이 %는 원시 시작/종료 종가로 직접 계산.</div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <div className="w-2 h-2 rounded-sm bg-red-500 shrink-0" />
                    <span className="text-[11px] font-bold text-gray-300 whitespace-nowrap">{myReturnLabel}</span>
                    {myReturnRate != null ? (() => {
                      const prin = displayResult.principalAtEnd;
                      const evl = displayResult.endEval;
                      const startEvl = displayResult.startEval;
                      // ₩ 값 = 누적 Σ dodAbsChange의 두 끝점 차분(useChartInteraction/App이 계산) — %(두 끝점
                      // 누적 TWR의 비)와 **같은 일간 지표**에서 나오므로 보류·이월·장부 관측이 둘에 똑같이 반영된다.
                      const prof = displayResult.profit ?? null;
                      return (
                        <>
                          <span className={`text-[12px] font-black whitespace-nowrap ${myReturnRate >= 0 ? 'text-red-400' : 'text-blue-400'}`}>
                            {myReturnRate > 0 ? '+' : ''}{myReturnRate.toFixed(2)}%
                          </span>
                          {prof != null && (
                            <span className={`text-[10px] font-bold whitespace-nowrap ${prof >= 0 ? 'text-red-300/80' : 'text-blue-300/80'}`}>
                              ({prof >= 0 ? '+' : ''}{fmtMoney(prof)})
                            </span>
                          )}
                          {startEvl != null && evl != null && (
                            <span className="text-[10px] text-gray-500 font-mono whitespace-nowrap">
                              ({selectionResult ? '선택시작' : '조회시작'} {fmtMoney(startEvl)} → 평가 {fmtMoney(evl)})
                            </span>
                          )}
                          {/* ⚠️ 과거의 '⚠ 순입금 N 포함 · 실손익 M' 고지는 제거됐다. 그 문구는 이 모드의
                              %가 입금액을 분자에 넣어 거짓말을 하던 시절의 **오표시 정정 고지**였는데,
                              이제 %(TWR)도 ₩(실손익)도 흐름이 제거된 값이라 전제가 사라졌다.
                              입출금 금액 배지 비표시 규칙(CLAUDE.md)에 예외 없이 합류한다. */}
                          {periodNetFlow !== 0 && (
                            <span className="text-[10px] text-gray-500 whitespace-nowrap">입출금 보정됨</span>
                          )}
                        </>
                      );
                    })() : (
                      <span className="text-[10px] text-gray-500 whitespace-nowrap">입출금 내역 또는 투자 원금 입력 필요</span>
                    )}
                  </div>
                </div>
                {compStocks.some(c => c.active && c.code) && (
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                    {compStocks.map((comp, ci) => {
                      if (!comp.active || !comp.code) return null;
                      const rate = displayResult[`comp${ci + 1}PeriodRate`];
                      if (rate == null) return null;
                      const startPt = finalChartData.find(d => d.date === displayResult.startDate)?.[`comp${ci + 1}Point`];
                      const endPt = finalChartData.find(d => d.date === displayResult.endDate)?.[`comp${ci + 1}Point`];
                      return (
                        <div key={comp.id} className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <div className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: comp.color || '#10b981' }} />
                          <span className="text-[11px] font-bold whitespace-nowrap" style={{ color: comp.color || '#10b981' }}>{comp.name}</span>
                          <span className={`text-[12px] font-black whitespace-nowrap ${rate >= 0 ? 'text-red-400' : 'text-blue-400'}`}>
                            {rate > 0 ? '+' : ''}{rate.toFixed(2)}%
                          </span>
                          {startPt != null && endPt != null && (
                            <span className="text-[10px] text-gray-500 font-mono whitespace-nowrap">
                              ({Number(startPt).toLocaleString()} → {Number(endPt).toLocaleString()})
                            </span>
                          )}
                          {(() => {
                            const al = avgLines.find((l) => l.idx === ci);
                            return al ? (
                              <span className="text-[10px] font-bold whitespace-nowrap" style={{ color: comp.color || '#10b981' }}
                                title={`이 계좌 보유 ${formatNumber(al.qty)}${al.mk === 'fund' ? '좌' : '주'} · 평균 매입가(포트폴리오 표의 구매단가) — 차트의 같은 색 점선`}>
                                · 매입가 {fmtAvgPx(al.mk, al.avg)}
                              </span>
                            ) : null;
                          })()}
                        </div>
                      );
                    })}
                  </div>
                )}
                {userFeatures.feature1 && activePortfolioAccountType !== 'gold' && (() => {
                  const marketItems = [
                    ...(showKospi ? [{ key: 'kospi', label: 'KOSPI', color: '#38bdf8', isKrw: true }] : []),
                    ...(showSp500 ? [{ key: 'sp500', label: 'S&P500', color: '#bf5af2', isKrw: false }] : []),
                    ...(showNasdaq ? [{ key: 'nasdaq', label: 'NASDAQ', color: '#30d158', isKrw: false }] : []),
                  ];
                  const indItems = [
                    { key: 'us10y', label: 'US 10Y', color: '#8e8e93' },
                    { key: 'kr10y', label: 'KR 10Y', color: '#636366' },
                    { key: 'us2y', label: '미국 2년', color: '#a1a1aa' },
                    { key: 'us30y', label: '미국 30년', color: '#71717a' },
                    { key: 'us3m', label: '미국 3개월', color: '#d4d4d8' },
                    { key: 't10y2y', label: '10년−2년', color: '#2dd4bf', unit: '%p' },
                    { key: 't10y3m', label: '10년−3개월', color: '#14b8a6', unit: '%p' },
                    { key: 'hyYield', label: '하이일드 금리', color: '#f472b6' },
                    { key: 'hySpread', label: '하이일드 스프레드', color: '#e879f9', unit: '%p' },
                    { key: 'mort30', label: '30년 모기지', color: '#fbbf24' },
                    { key: 'mbsSpread', label: 'MBS 스프레드', color: '#fb923c', unit: '%p' },
                    { key: 'move', label: 'MOVE', color: '#a78bfa' },
                    { key: 'kr3y', label: '국고채 3년', color: '#a3a3a3' },
                    { key: 'krBase', label: '한국 기준금리', color: '#f43f5e' },
                    { key: 'krUs10y', label: '한미 10년 금리차', color: '#22d3ee', unit: '%p' },
                    { key: 'brSelic', label: '브라질 기준금리', color: '#22c55e' },
                    { key: 'brIpca', label: '브라질 물가', color: '#eab308' },
                    { key: 'brExp12', label: '브라질 기대물가', color: '#facc15' },
                    { key: 'br10y', label: '브라질 10년', color: '#4ade80' },
                    { key: 'brlusd', label: '헤알·달러', color: '#10b981' },
                    { key: 'brlkrw', label: '헤알·원', color: '#34d399' },
                    { key: 'brReal', label: '브라질 실질금리', color: '#86efac', unit: '%p' },
                    { key: 'goldIntl', label: 'Gold(국제)', color: goldIndicatorColors.goldIntl },
                    { key: 'goldKr', label: '국내금', color: goldIndicatorColors.goldKr },
                    { key: 'usdkrw', label: 'USD/KRW', color: goldIndicatorColors.usdkrw },
                    { key: 'dxy', label: 'DXY', color: goldIndicatorColors.dxy },
                    { key: 'fedRate', label: '기준금리', color: '#ff375f' },
                    { key: 'vix', label: 'VIX', color: '#ff453a' },
                    { key: 'btc', label: 'Bitcoin', color: '#f7931a' },
                    { key: 'eth', label: 'Ethereum', color: '#627eea' },
                  ].filter(({ key }) => effectiveShowIndicators[key]);
                  const allItems = [...marketItems, ...indItems];
                  const visibleItems = allItems.filter(({ key }) => {
                    const rate = displayResult[`${key}PeriodRate`];
                    return rate != null;
                  });
                  if (!visibleItems.length) return null;
                  return (
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                      {visibleItems.map(({ key, label, color, isKrw, unit }) => {
                        const rate = displayResult[`${key}PeriodRate`];
                        const startPt = finalChartData.find(d => d.date === displayResult.startDate)?.[`${key}Point`];
                        const endPt = finalChartData.find(d => d.date === displayResult.endDate)?.[`${key}Point`];
                        const fmtPt = (v) => (isKrw ?? false)
                          ? Number(v).toLocaleString('ko-KR', { maximumFractionDigits: 0 })
                          : Number(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                        return (
                          <div key={key} className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            <div className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: color }} />
                            <span className="text-[11px] font-bold whitespace-nowrap" style={{ color }}>{label}</span>
                            <span className={`text-[12px] font-black whitespace-nowrap ${rate >= 0 ? 'text-red-400' : 'text-blue-400'}`}>
                              {rate > 0 ? '+' : ''}{rate.toFixed(2)}{unit || '%'}
                            </span>
                            {startPt != null && endPt != null && (
                              <span className="text-[10px] text-gray-500 font-mono whitespace-nowrap">
                                ({fmtPt(startPt)} → {fmtPt(endPt)})
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
                {activePortfolioAccountType === 'gold' && (
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                    {([
                      { key: 'goldIntl', label: 'Gold(국제)' },
                      { key: 'goldKr',   label: '국내금(KRX)' },
                      { key: 'usdkrw',  label: 'USD/KRW' },
                      { key: 'dxy',     label: 'DXY' },
                    ] as const).map(({ key, label }) => {
                      const color = goldIndicatorColors[key];
                      if (!goldIndicators[key]) return null;
                      const rate = displayResult[`${key}PeriodRate`];
                      if (rate == null) return null;
                      const startPt = finalChartData.find(d => d.date === displayResult.startDate)?.[`${key}Point`];
                      const endPt = finalChartData.find(d => d.date === displayResult.endDate)?.[`${key}Point`];
                      return (
                        <div key={key} className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <div className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: color }} />
                          <span className="text-[11px] font-bold whitespace-nowrap" style={{ color }}>{label}</span>
                          <span className={`text-[12px] font-black whitespace-nowrap ${rate >= 0 ? 'text-red-400' : 'text-blue-400'}`}>
                            {rate > 0 ? '+' : ''}{rate.toFixed(2)}%
                          </span>
                          {startPt != null && endPt != null && (
                            <span className="text-[10px] text-gray-500 font-mono whitespace-nowrap">
                              ({Number(startPt).toLocaleString()} → {Number(endPt).toLocaleString()})
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <span className="text-gray-600 text-[10px]">차트에 마우스를 올리면 상세 값이 표시됩니다</span>
            )}
          </div>
        );
      })()}

      <div
        ref={chartBoxRef}
        className="chart-container-for-drag p-2 sm:p-3 md:p-4 h-[320px] sm:h-[380px] md:h-[440px] xl:h-auto xl:min-h-[400px] xl:flex-1 relative select-none"
      >
        <ResponsiveContainer width="100%" height="100%" minHeight={260}>
          <ComposedChart data={finalChartData} onMouseDown={handleChartMouseDown} onMouseMove={handleChartMouseMove} onMouseUp={handleChartMouseUp} onMouseLeave={handleChartMouseLeave} onDoubleClick={handleChartDoubleClick}>
            <defs>
              <filter id="neonGlow">
                <feGaussianBlur stdDeviation="2" result="coloredBlur"/>
                <feMerge>
                  <feMergeNode in="coloredBlur"/>
                  <feMergeNode in="SourceGraphic"/>
                </feMerge>
              </filter>
              <linearGradient id="vixGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ff453a" stopOpacity={0.3}/>
                <stop offset="50%" stopColor="#ff453a" stopOpacity={0.1}/>
                <stop offset="100%" stopColor="#ff453a" stopOpacity={0.02}/>
              </linearGradient>
              <linearGradient id="goldKrGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={goldIndicatorColors.goldKr} stopOpacity={0.4}/>
                <stop offset="95%" stopColor={goldIndicatorColors.goldKr} stopOpacity={0.02}/>
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#374151" vertical={false} />
            <XAxis dataKey="date" tickFormatter={formatShortDate} stroke="#9ca3af" tick={{ fontSize: 10 }} />
            <YAxis yAxisId="left" stroke="#9ca3af" tickFormatter={v => v + '%'} tick={{ fontSize: 10 }} />
            {(showTotalEval || showPrincipal) && <YAxis yAxisId="right" orientation="right" stroke="#9ca3af" tickFormatter={v => activePortfolioAccountType === 'overseas' ? '$' + (Math.abs(v) >= 1000 ? (v / 1000).toFixed(0) + 'k' : v.toFixed(0)) : v / 10000 + '만'} tick={{ fontSize: 10 }} />}
            {isXl && effectiveShowIndicators.us10y && indicatorHistoryMap.us10y && <YAxis yAxisId="right-us10y" orientation="right" stroke="#8e8e93" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)} width={52} domain={['dataMin', 'dataMax']}><Label value="US 10Y" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#8e8e93', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.goldIntl && indicatorHistoryMap.goldIntl && <YAxis yAxisId="right-goldIntl" orientation="right" stroke={goldIndicatorColors.goldIntl} tick={{ fontSize: 9 }} tickFormatter={v => Math.round(v).toLocaleString()} width={56} domain={['dataMin', 'dataMax']}><Label value="Gold" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: goldIndicatorColors.goldIntl, fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.goldKr && indicatorHistoryMap.goldKr && <YAxis yAxisId="right-goldKr" orientation="right" stroke={goldIndicatorColors.goldKr} tick={{ fontSize: 9 }} tickFormatter={v => Math.round(v).toLocaleString()} width={62} domain={['dataMin', 'dataMax']}><Label value="국내금" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: goldIndicatorColors.goldKr, fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.usdkrw && indicatorHistoryMap.usdkrw && <YAxis yAxisId="right-usdkrw" orientation="right" stroke={goldIndicatorColors.usdkrw} tick={{ fontSize: 9 }} tickFormatter={v => Math.round(v).toLocaleString()} width={56} domain={['dataMin', 'dataMax']}><Label value="USD/KRW" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: goldIndicatorColors.usdkrw, fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.dxy && indicatorHistoryMap.dxy && <YAxis yAxisId="right-dxy" orientation="right" stroke={goldIndicatorColors.dxy} tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(1)} width={52} domain={['dataMin', 'dataMax']}><Label value="DXY" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: goldIndicatorColors.dxy, fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.fedRate && indicatorHistoryMap.fedRate && <YAxis yAxisId="right-fedRate" orientation="right" stroke="#ff375f" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)+'%'} width={54} domain={['dataMin', 'dataMax']}><Label value="기준금리" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#ff375f', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.us2y && indicatorHistoryMap.us2y && <YAxis yAxisId="right-us2y" orientation="right" stroke="#a1a1aa" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)+'%'} width={54} domain={['dataMin', 'dataMax']}><Label value="미국 2년" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#a1a1aa', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.us30y && indicatorHistoryMap.us30y && <YAxis yAxisId="right-us30y" orientation="right" stroke="#71717a" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)+'%'} width={54} domain={['dataMin', 'dataMax']}><Label value="미국 30년" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#71717a', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.us3m && indicatorHistoryMap.us3m && <YAxis yAxisId="right-us3m" orientation="right" stroke="#d4d4d8" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)+'%'} width={54} domain={['dataMin', 'dataMax']}><Label value="미국 3개월" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#d4d4d8', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.t10y2y && indicatorHistoryMap.t10y2y && <YAxis yAxisId="right-t10y2y" orientation="right" stroke="#2dd4bf" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)+'%p'} width={54} domain={['dataMin', 'dataMax']}><Label value="10년−2년" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#2dd4bf', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.t10y3m && indicatorHistoryMap.t10y3m && <YAxis yAxisId="right-t10y3m" orientation="right" stroke="#14b8a6" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)+'%p'} width={54} domain={['dataMin', 'dataMax']}><Label value="10년−3개월" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#14b8a6', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.hyYield && indicatorHistoryMap.hyYield && <YAxis yAxisId="right-hyYield" orientation="right" stroke="#f472b6" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)+'%'} width={54} domain={['dataMin', 'dataMax']}><Label value="하이일드 금리" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#f472b6', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.hySpread && indicatorHistoryMap.hySpread && <YAxis yAxisId="right-hySpread" orientation="right" stroke="#e879f9" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)+'%p'} width={54} domain={['dataMin', 'dataMax']}><Label value="하이일드 스프레드" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#e879f9', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.mort30 && indicatorHistoryMap.mort30 && <YAxis yAxisId="right-mort30" orientation="right" stroke="#fbbf24" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)+'%'} width={54} domain={['dataMin', 'dataMax']}><Label value="30년 모기지" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#fbbf24', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.mbsSpread && indicatorHistoryMap.mbsSpread && <YAxis yAxisId="right-mbsSpread" orientation="right" stroke="#fb923c" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)+'%p'} width={54} domain={['dataMin', 'dataMax']}><Label value="MBS 스프레드" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#fb923c', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.move && indicatorHistoryMap.move && <YAxis yAxisId="right-move" orientation="right" stroke="#a78bfa" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(1)} width={54} domain={['dataMin', 'dataMax']}><Label value="MOVE" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#a78bfa', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.kr3y && indicatorHistoryMap.kr3y && <YAxis yAxisId="right-kr3y" orientation="right" stroke="#a3a3a3" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)+'%'} width={54} domain={['dataMin', 'dataMax']}><Label value="국고채 3년" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#a3a3a3', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.krBase && indicatorHistoryMap.krBase && <YAxis yAxisId="right-krBase" orientation="right" stroke="#f43f5e" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)+'%'} width={54} domain={['dataMin', 'dataMax']}><Label value="한국 기준금리" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#f43f5e', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.krUs10y && indicatorHistoryMap.krUs10y && <YAxis yAxisId="right-krUs10y" orientation="right" stroke="#22d3ee" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)+'%p'} width={54} domain={['dataMin', 'dataMax']}><Label value="한미 10년 금리차" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#22d3ee', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.brSelic && indicatorHistoryMap.brSelic && <YAxis yAxisId="right-brSelic" orientation="right" stroke="#22c55e" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)+'%'} width={54} domain={['dataMin', 'dataMax']}><Label value="브라질 기준금리" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#22c55e', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.brIpca && indicatorHistoryMap.brIpca && <YAxis yAxisId="right-brIpca" orientation="right" stroke="#eab308" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)+'%'} width={54} domain={['dataMin', 'dataMax']}><Label value="브라질 물가" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#eab308', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.brExp12 && indicatorHistoryMap.brExp12 && <YAxis yAxisId="right-brExp12" orientation="right" stroke="#facc15" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)+'%'} width={54} domain={['dataMin', 'dataMax']}><Label value="브라질 기대물가" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#facc15', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.br10y && indicatorHistoryMap.br10y && <YAxis yAxisId="right-br10y" orientation="right" stroke="#4ade80" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)+'%'} width={54} domain={['dataMin', 'dataMax']}><Label value="브라질 10년" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#4ade80', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.brlusd && indicatorHistoryMap.brlusd && <YAxis yAxisId="right-brlusd" orientation="right" stroke="#10b981" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(4)} width={54} domain={['dataMin', 'dataMax']}><Label value="헤알·달러" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#10b981', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.brlkrw && indicatorHistoryMap.brlkrw && <YAxis yAxisId="right-brlkrw" orientation="right" stroke="#34d399" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(1)} width={54} domain={['dataMin', 'dataMax']}><Label value="헤알·원" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#34d399', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.brReal && indicatorHistoryMap.brReal && <YAxis yAxisId="right-brReal" orientation="right" stroke="#86efac" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)+'%p'} width={54} domain={['dataMin', 'dataMax']}><Label value="브라질 실질금리" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#86efac', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.kr10y && indicatorHistoryMap.kr10y && <YAxis yAxisId="right-kr10y" orientation="right" stroke="#636366" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(2)+'%'} width={52} domain={['dataMin', 'dataMax']}><Label value="KR 10Y" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#636366', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.vix && indicatorHistoryMap.vix && <YAxis yAxisId="right-vix" orientation="right" stroke="#ff453a" tick={{ fontSize: 9 }} tickFormatter={v => Number(v).toFixed(1)} width={48} domain={['dataMin', 'dataMax']}><Label value="VIX" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#ff453a', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.btc && indicatorHistoryMap.btc && <YAxis yAxisId="right-btc" orientation="right" stroke="#f7931a" tick={{ fontSize: 9 }} tickFormatter={v => '$' + Math.round(v).toLocaleString()} width={72} domain={['dataMin', 'dataMax']}><Label value="BTC" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#f7931a', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            {isXl && effectiveShowIndicators.eth && indicatorHistoryMap.eth && <YAxis yAxisId="right-eth" orientation="right" stroke="#627eea" tick={{ fontSize: 9 }} tickFormatter={v => '$' + Math.round(v).toLocaleString()} width={72} domain={['dataMin', 'dataMax']}><Label value="ETH" angle={90} position="insideRight" offset={14} style={{ textAnchor: 'middle', fill: '#627eea', fontSize: 11, fontWeight: 500 }} /></YAxis>}
            <RechartsTooltip content={() => null} />
            {/* 역사적 경기침체(NBER) 음영 — 데이터 선보다 먼저 선언해 뒤쪽 배경으로 렌더 */}
            {recessionBands.map((b, i) => (
              <ReferenceArea
                key={`rec-${i}`}
                yAxisId="left"
                x1={b.x1}
                x2={b.x2}
                fill="#94a3b8"
                fillOpacity={0.13}
                stroke="none"
                label={({ viewBox }) => {
                  const w = viewBox?.width ?? 0;
                  if (w < 48) return null;
                  const cx = (viewBox?.x ?? 0) + w / 2;
                  const ty = (viewBox?.y ?? 0) + 11;
                  return (
                    <text x={cx} y={ty} textAnchor="middle" fill="#94a3b8" fillOpacity={0.75} fontSize={9} fontWeight={600}>{b.label}</text>
                  );
                }}
              />
            ))}
            {showTotalEval && <Area isAnimationActive={false} yAxisId="right" type="monotone" dataKey="evalAmount" name="총자산" fill="rgba(156, 163, 175, 0.1)" stroke="#9ca3af" strokeWidth={2} dot={false} activeDot={{ r: 5 }} />}
            {showPrincipal && <Line isAnimationActive={false} yAxisId="right" type="monotone" dataKey="principalAmount" name="투자원금" stroke="#22d3ee" strokeWidth={1.5} dot={false} strokeDasharray="5 3" connectNulls />}
            {showReturnRate && <Area isAnimationActive={false} yAxisId="left" type="monotone" dataKey="principalReturnRate" name={myReturnLabel} fill="rgba(239, 68, 68, 0.1)" stroke="#ef4444" strokeWidth={2} dot={false} activeDot={{ r: 5 }} connectNulls />}
            {userFeatures.feature1 && showKospi && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="kospiRate" name="KOSPI" stroke="#38bdf8" strokeWidth={1.5} dot={false} strokeDasharray="3 3" filter="url(#neonGlow)" />}
            {userFeatures.feature1 && showSp500 && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="sp500Rate" name="S&P500" stroke="#bf5af2" strokeWidth={1.5} dot={false} strokeDasharray="3 3" filter="url(#neonGlow)" />}
            {userFeatures.feature1 && showNasdaq && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="nasdaqRate" name="NASDAQ" stroke="#30d158" strokeWidth={1.5} dot={false} strokeDasharray="3 3" filter="url(#neonGlow)" />}
            {userFeatures.feature1 && effectiveShowIndicators.us10y && indicatorHistoryMap.us10y && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="us10yRateScaled" name="US 10Y" stroke="#8e8e93" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.us10y && indicatorHistoryMap.us10y && <Line isAnimationActive={false} yAxisId="right-us10y" dataKey="us10yPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.goldIntl && indicatorHistoryMap.goldIntl && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="goldIntlRateScaled" name="Gold" stroke={goldIndicatorColors.goldIntl} strokeWidth={1.5} dot={false} strokeDasharray={activePortfolioAccountType === 'gold' ? undefined : "4 2"} connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.goldIntl && indicatorHistoryMap.goldIntl && <Line isAnimationActive={false} yAxisId="right-goldIntl" dataKey="goldIntlPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.goldKr && indicatorHistoryMap.goldKr && (
              activePortfolioAccountType === 'gold'
                ? <Area isAnimationActive={false} yAxisId="left" type="monotone" dataKey="goldKrRateScaled" name="국내금" stroke={goldIndicatorColors.goldKr} strokeWidth={2} fill="url(#goldKrGradient)" dot={false} connectNulls />
                : <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="goldKrRateScaled" name="국내금" stroke={goldIndicatorColors.goldKr} strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />
            )}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.goldKr && indicatorHistoryMap.goldKr && <Line isAnimationActive={false} yAxisId="right-goldKr" dataKey="goldKrPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.usdkrw && indicatorHistoryMap.usdkrw && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="usdkrwRateScaled" name="USDKRW" stroke={goldIndicatorColors.usdkrw} strokeWidth={1.5} dot={false} strokeDasharray={activePortfolioAccountType === 'gold' ? undefined : "4 2"} connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.usdkrw && indicatorHistoryMap.usdkrw && <Line isAnimationActive={false} yAxisId="right-usdkrw" dataKey="usdkrwPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.dxy && indicatorHistoryMap.dxy && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="dxyRateScaled" name="DXY" stroke={goldIndicatorColors.dxy} strokeWidth={1.5} dot={false} strokeDasharray={activePortfolioAccountType === 'gold' ? undefined : "4 2"} connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.dxy && indicatorHistoryMap.dxy && <Line isAnimationActive={false} yAxisId="right-dxy" dataKey="dxyPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.fedRate && indicatorHistoryMap.fedRate && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="fedRateRateScaled" name="기준금리" stroke="#ff375f" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.fedRate && indicatorHistoryMap.fedRate && <Line isAnimationActive={false} yAxisId="right-fedRate" dataKey="fedRatePoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.us2y && indicatorHistoryMap.us2y && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="us2yRateScaled" name="미국 2년" stroke="#a1a1aa" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.us2y && indicatorHistoryMap.us2y && <Line isAnimationActive={false} yAxisId="right-us2y" dataKey="us2yPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.us30y && indicatorHistoryMap.us30y && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="us30yRateScaled" name="미국 30년" stroke="#71717a" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.us30y && indicatorHistoryMap.us30y && <Line isAnimationActive={false} yAxisId="right-us30y" dataKey="us30yPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.us3m && indicatorHistoryMap.us3m && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="us3mRateScaled" name="미국 3개월" stroke="#d4d4d8" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.us3m && indicatorHistoryMap.us3m && <Line isAnimationActive={false} yAxisId="right-us3m" dataKey="us3mPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.t10y2y && indicatorHistoryMap.t10y2y && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="t10y2yRateScaled" name="10년−2년" stroke="#2dd4bf" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.t10y2y && indicatorHistoryMap.t10y2y && <Line isAnimationActive={false} yAxisId="right-t10y2y" dataKey="t10y2yPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.t10y3m && indicatorHistoryMap.t10y3m && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="t10y3mRateScaled" name="10년−3개월" stroke="#14b8a6" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.t10y3m && indicatorHistoryMap.t10y3m && <Line isAnimationActive={false} yAxisId="right-t10y3m" dataKey="t10y3mPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.hyYield && indicatorHistoryMap.hyYield && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="hyYieldRateScaled" name="하이일드 금리" stroke="#f472b6" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.hyYield && indicatorHistoryMap.hyYield && <Line isAnimationActive={false} yAxisId="right-hyYield" dataKey="hyYieldPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.hySpread && indicatorHistoryMap.hySpread && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="hySpreadRateScaled" name="하이일드 스프레드" stroke="#e879f9" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.hySpread && indicatorHistoryMap.hySpread && <Line isAnimationActive={false} yAxisId="right-hySpread" dataKey="hySpreadPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.mort30 && indicatorHistoryMap.mort30 && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="mort30RateScaled" name="30년 모기지" stroke="#fbbf24" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.mort30 && indicatorHistoryMap.mort30 && <Line isAnimationActive={false} yAxisId="right-mort30" dataKey="mort30Point" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.mbsSpread && indicatorHistoryMap.mbsSpread && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="mbsSpreadRateScaled" name="MBS 스프레드" stroke="#fb923c" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.mbsSpread && indicatorHistoryMap.mbsSpread && <Line isAnimationActive={false} yAxisId="right-mbsSpread" dataKey="mbsSpreadPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.move && indicatorHistoryMap.move && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="moveRateScaled" name="MOVE" stroke="#a78bfa" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.move && indicatorHistoryMap.move && <Line isAnimationActive={false} yAxisId="right-move" dataKey="movePoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.kr3y && indicatorHistoryMap.kr3y && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="kr3yRateScaled" name="국고채 3년" stroke="#a3a3a3" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.kr3y && indicatorHistoryMap.kr3y && <Line isAnimationActive={false} yAxisId="right-kr3y" dataKey="kr3yPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.krBase && indicatorHistoryMap.krBase && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="krBaseRateScaled" name="한국 기준금리" stroke="#f43f5e" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.krBase && indicatorHistoryMap.krBase && <Line isAnimationActive={false} yAxisId="right-krBase" dataKey="krBasePoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.krUs10y && indicatorHistoryMap.krUs10y && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="krUs10yRateScaled" name="한미 10년 금리차" stroke="#22d3ee" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.krUs10y && indicatorHistoryMap.krUs10y && <Line isAnimationActive={false} yAxisId="right-krUs10y" dataKey="krUs10yPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.brSelic && indicatorHistoryMap.brSelic && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="brSelicRateScaled" name="브라질 기준금리" stroke="#22c55e" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.brSelic && indicatorHistoryMap.brSelic && <Line isAnimationActive={false} yAxisId="right-brSelic" dataKey="brSelicPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.brIpca && indicatorHistoryMap.brIpca && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="brIpcaRateScaled" name="브라질 물가" stroke="#eab308" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.brIpca && indicatorHistoryMap.brIpca && <Line isAnimationActive={false} yAxisId="right-brIpca" dataKey="brIpcaPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.brExp12 && indicatorHistoryMap.brExp12 && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="brExp12RateScaled" name="브라질 기대물가" stroke="#facc15" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.brExp12 && indicatorHistoryMap.brExp12 && <Line isAnimationActive={false} yAxisId="right-brExp12" dataKey="brExp12Point" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.br10y && indicatorHistoryMap.br10y && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="br10yRateScaled" name="브라질 10년" stroke="#4ade80" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.br10y && indicatorHistoryMap.br10y && <Line isAnimationActive={false} yAxisId="right-br10y" dataKey="br10yPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.brlusd && indicatorHistoryMap.brlusd && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="brlusdRateScaled" name="헤알·달러" stroke="#10b981" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.brlusd && indicatorHistoryMap.brlusd && <Line isAnimationActive={false} yAxisId="right-brlusd" dataKey="brlusdPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.brlkrw && indicatorHistoryMap.brlkrw && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="brlkrwRateScaled" name="헤알·원" stroke="#34d399" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.brlkrw && indicatorHistoryMap.brlkrw && <Line isAnimationActive={false} yAxisId="right-brlkrw" dataKey="brlkrwPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.brReal && indicatorHistoryMap.brReal && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="brRealRateScaled" name="브라질 실질금리" stroke="#86efac" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.brReal && indicatorHistoryMap.brReal && <Line isAnimationActive={false} yAxisId="right-brReal" dataKey="brRealPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.kr10y && indicatorHistoryMap.kr10y && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="kr10yRateScaled" name="KR 10Y" stroke="#636366" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.kr10y && indicatorHistoryMap.kr10y && <Line isAnimationActive={false} yAxisId="right-kr10y" dataKey="kr10yPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.vix && indicatorHistoryMap.vix && <Area isAnimationActive={false} yAxisId="left" type="monotone" dataKey="vixRateScaled" name="VIX" stroke="#ff453a" strokeWidth={1.5} fill="url(#vixGradient)" strokeDasharray="4 2" connectNulls dot={false} />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.vix && indicatorHistoryMap.vix && <Line isAnimationActive={false} yAxisId="right-vix" dataKey="vixPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.btc && indicatorHistoryMap.btc && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="btcRateScaled" name="Bitcoin" stroke="#f7931a" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.btc && indicatorHistoryMap.btc && <Line isAnimationActive={false} yAxisId="right-btc" dataKey="btcPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {userFeatures.feature1 && effectiveShowIndicators.eth && indicatorHistoryMap.eth && <Line isAnimationActive={false} yAxisId="left" type="monotone" dataKey="ethRateScaled" name="Ethereum" stroke="#627eea" strokeWidth={1.5} dot={false} strokeDasharray="4 2" connectNulls />}
            {isXl && userFeatures.feature1 && effectiveShowIndicators.eth && indicatorHistoryMap.eth && <Line isAnimationActive={false} yAxisId="right-eth" dataKey="ethPoint" stroke="transparent" dot={false} activeDot={false} legendType="none" tooltipType="none" connectNulls />}
            {showCompLines && compStocks.map((comp, idx) =>
              comp.active ? <Line key={comp.id} yAxisId="left" type="monotone" dataKey={`comp${idx + 1}Rate`} name={comp.name} stroke={comp.color || '#10b981'} strokeWidth={1.5} dot={false} connectNulls={false} /> : null
            )}
            {/* 보유 비교 종목 매입가 점선 — 비교 종목 선보다 **뒤**에 선언해 태그가 선 위에 보이게(paint 순서 = 선언 순서).
                ifOverflow="extendDomain": 눈금을 넓혀 선을 넣는다 — 너무 먼 매입가는 compAvgLines가 가장자리 표시로 돌린다(pin !== ''). */}
            {avgLines.map((l) => l.pin === '' && (
              <ReferenceLine key={`avg-${l.idx}`} yAxisId="left" y={l.v} stroke={avgColor(l)} strokeOpacity={0.9} strokeWidth={1.2} strokeDasharray="6 4" ifOverflow="extendDomain"
                label={({ viewBox }) => <AvgTag viewBox={viewBox} text={avgText(l)} color={avgColor(l)} />} />
            ))}
            {depositMarkers.map((evt, i) => (
              <ReferenceLine key={`dep-${i}`} yAxisId="left" x={evt.date} stroke="#22c55e" strokeWidth={1} strokeDasharray="2 4" strokeOpacity={0.7}
                label={({ viewBox }) => {
                  const { x, y } = viewBox;
                  return (
                    <g>
                      <text x={x} y={y + 10} textAnchor="middle" fill="#22c55e" fontSize={9} fontWeight={700}>▲</text>
                      <text x={x} y={y + 20} textAnchor="middle" fill="#22c55e" fontSize={8}>{fmtMarkerAmt(evt.amount)}</text>
                    </g>
                  );
                }}
              />
            ))}
            {withdrawalMarkers.map((evt, i) => (
              <ReferenceLine key={`wdw-${i}`} yAxisId="left" x={evt.date} stroke="#f87171" strokeWidth={1} strokeDasharray="2 4" strokeOpacity={0.7}
                label={({ viewBox }) => {
                  const { x, y } = viewBox;
                  return (
                    <g>
                      <text x={x} y={y + 10} textAnchor="middle" fill="#f87171" fontSize={9} fontWeight={700}>▼</text>
                      <text x={x} y={y + 20} textAnchor="middle" fill="#f87171" fontSize={8}>{fmtMarkerAmt(evt.amount)}</text>
                    </g>
                  );
                }}
              />
            ))}
            {/* 비교 종목 매수·매도 표시 — 선·입출금 표시보다 **뒤**에 선언해 위에 보이게(paint 순서 = 선언 순서). 선택 딤은 그 위. */}
            {tradeDots.map((t) => (
              <ReferenceDot key={t.key} x={t.date} y={t.y} yAxisId="left" r={9} ifOverflow="visible"
                shape={(p) => <TradeMarkShape cx={p.cx} cy={p.cy} side={t.m.side}
                  onPick={(el) => {
                    const box = chartBoxRef.current?.getBoundingClientRect();
                    const r = el.getBoundingClientRect();
                    setMarkPop({ t: { ...t, s: { market: tradeMk(t.idx) } }, x: box ? r.left + r.width / 2 - box.left : 0, y: box ? (t.m.side === 'b' ? r.bottom : r.top) - box.top : 0, now: tradeNow(t.idx) });
                  }} />} />
            ))}
            {/* 고점·저점 — 선·매매 표시보다 뒤(위에 보이게), 구간을 고르는 동안은 숨긴다 */}
            <Customized component={ExtremeLayer} marks={extMarks} tags={extTags} hide={!!selectionDim} bg="#1e293b" />
            {/* 드래그 구간 선택 — 선택 '밖'을 어둡게 덮고 선택 창만 원본 밝기로 남긴다.
                ⚠️ 데이터 선·마커보다 **뒤에 선언**해야 위에 덮인다(recharts는 선언 순서 = paint 순서.
                   ReferenceArea의 isFront prop은 2.x에서 무시되므로 순서가 유일한 수단이다).
                ⚠️ Fragment로 묶지 말고 형제로 둘 것 — 배열/형제는 renderByOrder가 확실히 훑는다. */}
            {selectionDim?.before && <ReferenceArea yAxisId="left" x1={selectionDim.before.from} x2={selectionDim.before.to} fill={CHART_SELECTION.dimFill} fillOpacity={CHART_SELECTION.dimOpacity} stroke="none" ifOverflow="hidden" />}
            {selectionDim?.after && <ReferenceArea yAxisId="left" x1={selectionDim.after.from} x2={selectionDim.after.to} fill={CHART_SELECTION.dimFill} fillOpacity={CHART_SELECTION.dimOpacity} stroke="none" ifOverflow="hidden" />}
            {selectionDim && <ReferenceArea yAxisId="left" x1={selectionDim.start} x2={selectionDim.end} fill={CHART_SELECTION.windowFill} fillOpacity={CHART_SELECTION.windowOpacity} stroke={CHART_SELECTION.windowStroke} strokeWidth={CHART_SELECTION.windowStrokeWidth} ifOverflow="hidden" />}
            {/* 더블클릭으로 고정한 시작점(앵커) — 종료점을 고르기 전까지 남는다.
                ⚠️ 딤·선택창보다 **뒤에 선언**해야 위에 보인다(paint 순서 = 선언 순서).
                ⚠️ ifOverflow="hidden" 필수 — 조회기간 첫 날짜에 앵커를 찍으면 scalePoint 잔차로
                   기본값 'discard'가 표시선을 통째로 버려 '더블클릭했는데 아무 표시도 없다'가 된다. */}
            {anchorDate && <ReferenceLine yAxisId="left" x={anchorDate} stroke={CHART_SELECTION.anchorStroke} strokeWidth={CHART_SELECTION.anchorStrokeWidth} strokeDasharray={CHART_SELECTION.anchorDash} ifOverflow="hidden"
              label={({ viewBox }) => {
                const lx = (viewBox?.x ?? 0) + 4;
                const ly = (viewBox?.y ?? 0) + 10;
                return <text x={lx} y={ly} textAnchor="start" fill={CHART_SELECTION.anchorStroke} fontSize={9} fontWeight={700}>시작</text>;
              }}
            />}
            {/* 호버 안내선(세로선 + 시리즈별 가로선·% 글자) — <Customized> 안에서 저장소를 구독한다(성능 개선 2-2).
                ⚠️ 차트의 직접 자식 ReferenceLine으로 되돌리지 말 것 — 호버마다 자식 비교(isChildrenEqual)가 깨져
                   recharts가 축·모든 선 좌표를 처음부터 다시 계산한다. component·hoverStore는 안정 참조라 비교를 통과한다.
                ⚠️ 선택 딤·앵커보다 **뒤**(맨 위에 그려짐) — 종전 선언 위치 그대로 둘 것. */}
            <Customized component={AcctHoverCrosshair} hoverStore={hoverStore} hideHover={!!refAreaLeft} />
          </ComposedChart>
        </ResponsiveContainer>
        {markPop && <TradeMarkPop pop={markPop} onClose={() => setMarkPop(null)} acct={false} />}
        {/* 매입가가 차트 범위 밖(눈금을 넓히면 선들이 납작해지는 거리) — 그 방향 가장자리에 값만 표시 */}
        {finalChartData.length > 1 && ['top', 'bottom'].map((pin) => avgLines.some((l) => l.pin === pin) && (
          <div key={pin} className={`absolute ${(showTotalEval || showPrincipal) ? 'right-20' : 'right-8'} ${pin === 'top' ? 'top-5' : 'bottom-14'} flex flex-col items-end gap-1 pointer-events-none`}>
            {avgLines.filter((l) => l.pin === pin).map((l) => (
              <span key={l.idx} className="rounded border px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums bg-[#0b1120]/90" style={{ borderColor: avgColor(l), color: avgColor(l) }}>
                {pin === 'top' ? '▲' : '▼'} {avgText(l)} <span className="font-normal text-gray-500">— 차트 {pin === 'top' ? '위' : '아래'}쪽 범위 밖</span>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

// 호버 정보 패널 — 마우스 위치 저장소를 직접 구독해 **이 조각만** 다시 그린다(성능 개선 2-2).
// ⚠️ PortfolioChart 본문에서 호버 값을 읽지 말 것 — 읽는 순간 차트 전체가 마우스 이동마다 다시 그려진다.
function HoverInfoPanel({ hoverStore, finalChartData, isOverseas }) {
  const hoveredPoint = useSyncExternalStore(hoverStore.subscribe, hoverStore.get);

  // 호버 시 '조회시작일 → 해당일' 병기용: 시리즈 키별 조회기간 첫 유효값(시작값).
  // 비교종목 등 시작 시점 데이터 없으면 첫 non-null 시점을 base로 사용(rate baseline과 일치).
  const firstNonNullVal = (key: string) => {
    if (!key) return null;
    for (const d of finalChartData) { if (d[key] != null) return d[key]; }
    return null;
  };

  return (
    <div className="px-4 py-2 border-t border-gray-700/40 bg-[#0a1628]/60 min-h-[36px] flex items-center gap-3 overflow-x-auto shrink-0">
      {hoveredPoint ? (
        <>
          <span className="text-gray-400 text-[11px] font-bold shrink-0 mr-1">{formatShortDate(hoveredPoint.label)}</span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5">
            {hoveredPoint.payload
              .filter(entry => entry.dataKey && !String(entry.dataKey).endsWith('Point') && entry.value != null)
              .map((entry, i) => {
                const dk = entry.dataKey as string;
                const rawValue = entry.value;
                const value = dk?.endsWith('RateScaled')
                  ? (entry.payload?.[dk.replace('RateScaled', 'Rate')] ?? rawValue)
                  : rawValue;
                let displayVal: string;
                let detailStr = '';
                let isMyReturn = false;
                if (entry.name === '총자산' || entry.name === '투자원금') {
                  displayVal = isOverseas
                    ? '$' + Number(rawValue).toLocaleString('en-US', { maximumFractionDigits: 0 })
                    : formatNumber(rawValue);
                } else {
                  const pointKey = CHART_NAME_TO_POINT_KEY[entry.name];
                  const inlineCompMatch = dk?.match(/^comp(\d+)Rate$/);
                  const compPointKey = inlineCompMatch ? `comp${inlineCompMatch[1]}Point` : null;
                  let pointVal = pointKey && entry.payload ? entry.payload[pointKey] : null;
                  if (pointVal == null && compPointKey && entry.payload) {
                    pointVal = entry.payload[compPointKey];
                  }
                  const sign = Number(value) >= 0 ? '+' : '';
                  const rateStr = `${sign}${Number(value).toFixed(2)}%`;
                  // 조회시작일 → 해당일 병기. 가격 있는 시리즈(비교종목·지수·금)는 시작가→해당일가,
                  // 가격 없는 시리즈(나의 수익률 등)는 시작 %→해당일 %.
                  if (pointVal != null) {
                    const isComp = !!inlineCompMatch;
                    const isKrwPoint = ['국내금', 'USDKRW', 'KOSPI'].includes(entry.name);
                    const fmtPrice = (v: any) => (isComp || isKrwPoint)
                      ? Number(v).toLocaleString('ko-KR', { maximumFractionDigits: 0 })
                      : Number(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                    const startPrice = firstNonNullVal(compPointKey || pointKey);
                    displayVal = startPrice != null
                      ? `${rateStr} (${fmtPrice(startPrice)} → ${fmtPrice(pointVal)})`
                      : `${rateStr} (${fmtPrice(pointVal)})`;
                  } else if (dk === 'principalReturnRate') {
                    isMyReturn = true;
                    const dayPrin = entry.payload?.principalAmount;
                    const dayEval = entry.payload?.evalAmount;
                    const fmtEval = (v: any) => isOverseas
                      ? '$' + Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 })
                      : Number(v).toLocaleString('ko-KR', { maximumFractionDigits: 0 });
                    // 총수익률(displayVal)은 크게·적색, 조회기간 상세(detailStr)는 작게·회색으로 분리 렌더.
                    // 조회시작 0%(TWR) 모드: 조회시작 평가 ~ 해당일 평가 + '입출금 보정' 명시.
                    // ⚠️ 이 모드의 %는 평가액 비율이 아니라 누적 TWR이다 — 두 평가액만 나란히 두면
                    //    "12.5M→106M인데 −5%?"로 읽히므로 '입출금 보정' 문구를 반드시 함께 낸다.
                    // 일반(투자원금 기준) 모드: 해당일 원금 → 평가.
                    const ymd = (s: string) => { const p = String(s).split('-'); return p.length === 3 ? `${p[0].slice(2)}/${p[1]}/${p[2]}` : s; };
                    const mmdd = (s: string) => { const p = String(s).split('-'); return p.length === 3 ? `${p[1]}/${p[2]}` : s; };
                    const rateParen = `(${Number(value).toFixed(2)}%)`;
                    displayVal = rateStr;
                    {
                      const startEntry = finalChartData.find(d => d.evalAmount != null);
                      const startEval = startEntry?.evalAmount;
                      const startDate = startEntry?.date;
                      if (dayEval != null && startEval != null && startDate)
                        detailStr = `${ymd(startDate)}~${mmdd(hoveredPoint.label)} : 평가 ${fmtEval(startEval)} → ${fmtEval(dayEval)} · 입출금 보정 ${rateParen}`;
                    }
                  } else {
                    const startRate = firstNonNullVal(dk);
                    displayVal = startRate != null
                      ? `${rateStr} (시작 ${Number(startRate) >= 0 ? '+' : ''}${Number(startRate).toFixed(2)}% → ${rateStr})`
                      : rateStr;
                  }
                }
                return (
                  <div key={i} className="flex items-center gap-1.5 shrink-0">
                    <div className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: entry.color || '#e5e7eb' }} />
                    <span className="text-[11px] font-bold" style={{ color: entry.color || '#e5e7eb' }}>{entry.name}</span>
                    {isMyReturn ? (
                      <>
                        <span className={`text-[14px] font-black ${Number(value) >= 0 ? 'text-red-400' : 'text-blue-400'}`}>{displayVal}</span>
                        {detailStr && <span className="text-[10px] text-gray-400">{detailStr}</span>}
                      </>
                    ) : (
                      <span className="text-[11px] text-gray-300">{displayVal}</span>
                    )}
                  </div>
                );
              })}
          </div>
        </>
      ) : (
        <span className="text-gray-600 text-[10px]">차트에 마우스를 올리면 상세 값이 표시됩니다</span>
      )}
    </div>
  );
}

// 호버 안내선 — <Customized component={AcctHoverCrosshair}>로 차트 안에 그린다. ReferenceLine은 축을
// 차트 context에서 읽으므로 직접 자식일 때와 같은 자리에 같은 모양으로 그려진다.
// (hideHover = 구간 선택 중 — 종전 `!refAreaLeft` 조건 그대로)
function AcctHoverCrosshair({ hoverStore, hideHover }) {
  const hoveredPoint = useSyncExternalStore(hoverStore.subscribe, hoverStore.get);
  if (!hoveredPoint || hideHover) return null;
  return (
    <>
      <ReferenceLine yAxisId="left" x={hoveredPoint.label} stroke="rgba(255,255,255,0.25)" strokeWidth={1} />
      {hoveredPoint.payload
        .filter(p =>
          p.value != null &&
          typeof p.value === 'number' &&
          !String(p.dataKey ?? '').endsWith('Point') &&
          p.dataKey !== 'evalAmount' &&
          (!p.yAxisId || p.yAxisId === 'left')
        )
        .map((entry, i) => {
          const yVal = entry.value;
          const labelText = `${yVal >= 0 ? '+' : ''}${yVal.toFixed(2)}%`;
          const color = entry.stroke || entry.color || '#ef4444';
          return (
            <ReferenceLine
              key={i}
              yAxisId="left"
              y={yVal}
              stroke={color}
              strokeOpacity={0.6}
              strokeWidth={1}
              label={({ viewBox }) => {
                const { x, y } = viewBox;
                return (
                  <text x={x - 4} y={y + 3.5} textAnchor="end" fill={color} fontSize={10} fontWeight={700}>
                    {labelText}
                  </text>
                );
              }}
            />
          );
        })
      }
    </>
  );
}
