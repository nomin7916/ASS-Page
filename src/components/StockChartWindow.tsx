// @ts-nocheck
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { ComposedChart, ResponsiveContainer, XAxis, YAxis, CartesianGrid, Line, ReferenceArea, ReferenceLine, ReferenceDot, Tooltip as RechartsTooltip, Customized } from 'recharts';
import { X, Plus, RefreshCw, ExternalLink, Calendar, Percent, TrendingUp, Wallet, Search, List, ChevronRight, ChevronDown, Activity, ArrowUpDown, Info } from 'lucide-react';
import ErrorBoundary from './ErrorBoundary';
import CustomDatePicker from './CustomDatePicker';
import { formatChangeRate, selectionDimBands } from '../utils';
import { CHART_SELECTION } from '../design';
import { AvgTag, stackAvgTags } from '../chartUtils';
import { TradeMarkShape, TradeMarkPop } from './TradeMarks';
import { ExtremeLayer } from './ExtremeMarks';
import { useStockHits, StockHitTag } from './StockSuggest';
import { detectMarket, fetchWatchQuote, fetchWatchDaily, fmtWatchPrice } from '../watchlistQuote';
import {
  CHART_PERIODS, CHART_CUSTOM_PERIOD, CHART_SERIES_COLORS, MAX_CHART_COMPS,
  periodCutoff, watchPeriodWindow, windowRate, buildChartRows, closeOnOrBefore, rangeRate, chartDateLabel,
  normalizeChartCode, normalizeChartComps, normalizeChartView, stockDetailUrl, stockChartUrl,
  EMPTY_CHART_SEL, chartSelStep,
  holdingsFor, holdingAvg, holdingPct, holdingLayout, normalizeHoldings, normalizeTradeMarks, tradeMarksFor, placeTradeMarks,
  MA_PRESETS, MA_MIN, MA_MAX, MAX_MA_LINES, MA_DEFAULT, maSelFromPeriods, maSlots, toggleMaSel, maColor, maFetchFrom, movingAverage, withMaRows,
  holdingKey, normalizeHoldingCatalog, searchHoldingCatalog, catalogAccounts, krCodeWithZeros, chartAnalysis, pairExtremes, pctFrom, extremeRest,
} from '../watchlistChart';

/**
 * 종목 비교 차트 **별도 브라우저 창** (`/?stockChartWindow=1&code=…&market=…&period=…`).
 * 관심종목의 미니차트를 누르면 열린다(사용자 요청 2026-10 — 사진2의 수익률 비교 차트를 종목 하나에 대해).
 *
 * ⚠️ 이 창은 App을 마운트하지 않는다 — 시세·종가를 **스스로** 조회하고(공개 프록시/Edge 함수, 인증 불필요)
 *    아무것도 저장하지 않는다(쓰기 0 — writer는 끝까지 앱 탭 하나).
 *    비교 종목·기간은 이 창의 주소(URL)에만 남긴다(새로고침해도 유지 — localStorage·Drive 금지).
 * ⚠️ opener와는 **읽기 전용 물음 하나**만 주고받는다(사용자 요청 2026-10-30 — 보유 종목 매입가 가로선):
 *    창 → opener `stockchart:ping { codes }` / opener(관심종목 팝업 — 앱 탭 또는 관심종목 창) →
 *    `stockchart:holdings { holdings, catalog }`. 받은 값은 이 창 메모리에만 두고, 이 창이 보내는 메시지는 ping과
 *    이평선 설정(`stockchart:ma` — 아래) 둘뿐이다(그 밖의 쓰기 메시지를 늘리면 '두 번째 writer'가 된다 — 이평선도 저장은
 *    관심종목이 자기 보기 상태 경로로 한다). 매입가를 주소에 싣지 말 것 — 주소창·방문 기록에 남는다.
 *    catalog = 비교 종목 찾기용 보유 종목 목록(계좌·코드·종목명뿐 — 사용자 요청 2026-11-01, 아래 CompPicker).
 *    trades = 보유 종목 매수·매도 표시(사용자 요청 2026-12-02 — 증권사 차트처럼 매수 ▲ 빨강 · 매도 ▼ 파랑, 누르면 일자·수량·가격 ·
 *    watchlistChart.buildTradeMarks). 같은 답에 실려 오고 같은 규칙(메모리 전용 · 주소에 싣지 않음 · 이 창은 보내는 것 없음).
 * ⚠️ 구간 자르기·기간 수익률은 관심종목 팝업과 **같은 함수**(watchlistChart.watchPeriodWindow·windowRate)를
 *    쓰고 종가도 같은 소스(fetchWatchDaily)라, 같은 기간이면 팝업 등락율과 차트 끝점이 한 글자도 다르지 않다.
 * ⚠️ 조회 결과를 공유 stockHistoryMap에 병합하지 말 것 — 이 창은 그 맵에 닿을 수조차 없고(App 미마운트),
 *    닿게 만들면 보유종목 과거 평가액이 영구히 오염된다(관심종목·백테스트와 같은 불변식).
 * ⚠️ 자체 `ErrorBoundary label`이 필요하다(main.tsx 루트 경계는 label이 없어 창 전체가 오류 페이지가 된다).
 * 이동평균선(사용자 요청 2026-11-05): 대상 종목 하나(기본 = 기준 종목)에 고른 기간(5·10·20·60·120·150·200 + 직접 2~400일)마다
 *    한 줄. 계산은 watchlistChart.movingAverage, 색은 종목 선과 겹치지 않는 MA_COLORS. 고른 기간·보이기·대상은 주소에 남기고
 *    (ma · maoff · mat), 기간·보이기는 사용자가 바꿀 때 opener에 `stockchart:ma`로 알린다 → 관심종목 보기 상태
 *    (chartPrefs.watchlistView — 기간·정렬과 같은 저장 경로)에 저장되어 다음에 여는 창이 같은 이평선으로 열린다
 *    (사용자 요청 2026-11-06). ⚠️ 이 창이 보내는 메시지는 ping과 이 둘뿐 — 이 창이 직접 저장하는 것은 여전히 0이다.
 *    대상 종목만 가장 긴 기간만큼 앞 종가를 더 받는다(maFetchFrom).
 */

const MARKETS = ['kr', 'us', 'fund'];
const MARKET_LABEL = { kr: '국내', us: '해외', fund: '펀드' };
const todayKST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' });
const fmtShort = (d) => (typeof d === 'string' && d.length >= 10 ? d.slice(2).replace(/-/g, '/') : '');
const rateCls = (r) => (r == null ? 'text-gray-500' : r > 0 ? 'text-red-400' : r < 0 ? 'text-blue-400' : 'text-gray-400');
const fmtPct = (r) => (r == null || !Number.isFinite(r) ? '-' : `${r > 0 ? '+' : ''}${r.toFixed(2)}%`);
// 선 데이터 키는 's0'…'s8' — 종목 코드를 그대로 쓰면 'BRK.B' 같은 점이 recharts 경로로 해석된다.
const seriesKey = (i) => `s${i}`;
// 종가 보기의 오른쪽 눈금 id — 왼쪽은 recharts 기본(0)이라 딤·시작점·0% 선은 yAxisId 없이 그대로 왼쪽을 쓴다.
const RIGHT_AXIS = 'R';
// 휴대폰 화면(시안 C — 사용자 확정 2026-12-20): 이 폭 이하면 차트 위를 카드 한 줄 · 접는 설정 한 줄로 줄인다.
const PHONE_MQ = '(max-width: 640px)';
function useNarrow() {
  const get = () => { try { return window.matchMedia(PHONE_MQ).matches; } catch { return false; } };
  const [v, setV] = useState(get);
  useEffect(() => {
    let mq;
    try { mq = window.matchMedia(PHONE_MQ); } catch { return undefined; }
    const on = () => setV(mq.matches);
    mq.addEventListener ? mq.addEventListener('change', on) : mq.addListener(on);
    return () => (mq.removeEventListener ? mq.removeEventListener('change', on) : mq.removeListener(on));
  }, []);
  return v;
}
// 차트 위 분석 표시의 글(뒤에 바탕색 테두리 — 선이 지나가도 읽히게)
function MarkText({ x, y, text, color, anchor = 'start' }) {
  return <text x={x} y={y} fill={color} fontSize={10.5} fontWeight={700} textAnchor={anchor} stroke="#0b1120" strokeWidth={3} paintOrder="stroke">{text}</text>;
}
const fmtPct1 = (r) => (r == null || !Number.isFinite(r) ? '-' : `${r > 0 ? '+' : ''}${r.toFixed(1)}%`);
const isUsd = (market) => market === 'us';
// 보유 매입가 물음 주기 — 앱에서 종목을 사고팔거나 계좌를 고치면 이 주기 안에 선이 따라온다.
const HOLD_PING_MS = 4000;
// 국내 원화 매입가는 포트폴리오 테이블처럼 원 단위로 반올림해 보인다(선 높이는 반올림 전 값).
const fmtAvg = (market, v) => fmtWatchPrice(market, market === 'kr' ? Math.round(v) : v);
// 매입가 점선 무늬 — 같은 종목을 여러 계좌에 보유하면 계좌마다 무늬가 달라 선끼리 구분된다(색은 그 종목 색 그대로).
const AVG_DASHES = ['6 4', '2 3', '10 3 2 3', '1 4'];
// 매입가 가로선 태그(AvgTag)·겹침 풀기(stackAvgTags)는 chartUtils 한 곳 — 계좌 수익률 차트(PortfolioChart)와 같은 모양.

// 매입가 보기(사용자 요청 2026-11-01) — 'acct' = 계좌마다 한 줄(기본) · 'sum' = 통합 한 줄(전 계좌 평균 매입가 =
// 총 투자금액 ÷ 총 수량, holdingAvg). 계좌가 하나뿐이면 두 보기가 같다(그대로 둔다).
function holdLines(hold, avgMode) {
  if (avgMode !== 'sum' || hold.length < 2) return hold;
  const a = holdingAvg(hold);
  return a ? [{ acct: `${a.n}계좌 통합`, avg: a.avg, qty: a.qty, cur: hold[0].cur, sum: true, n: a.n }] : hold;
}

const markHit = (str, hit) => (!hit ? str : (
  <>{str.slice(0, hit[0])}<span className="text-amber-300 font-bold">{str.slice(hit[0], hit[1])}</span>{str.slice(hit[1])}</>
));

/**
 * 비교 종목 찾기(사용자 요청 2026-11-01) — 한 칸에서 세 가지로 고른다.
 *   ① 이름 일부 · 초성 · 코드 입력 → 맞는 **보유 종목**이 칸 아래에 뜨고, 더 칠수록 줄어든다(searchHoldingCatalog).
 *   ② [계좌] → 계좌 고르기 → 그 계좌의 보유 종목 고르기(계층 선택 — catalogAccounts).
 *   ③ 보유하지 않은 종목은 코드를 그대로 입력해 추가(목록 맨 끝 '코드로 추가' 줄 · Enter).
 * catalog = opener가 답해 준 보유 종목 목록(매입가 없음 · 메모리 전용) · null = 아직 모름(앱 창이 없으면 코드로만 추가).
 * ⚠️ 한글 조합 중 Enter(isComposing)는 무시한다 — 브라우저에 따라 조합 끝 Enter가 한 번 더 와서 두 번 추가된다.
 */
const FIND_MK = ['kr', 'us'];
const FIND_NO_HELD = [];
function CompPicker({ catalog, has, onPick, onCode, onMsg }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [browse, setBrowse] = useState(false);   // true = 계좌 → 종목 계층 보기
  const [hi, setHi] = useState(0);               // 키보드로 가리킨 줄
  const [acctSel, setAcctSel] = useState('');
  const [alignRight, setAlignRight] = useState(false);   // 칸이 창 오른쪽에 붙어 있으면 목록을 오른쪽 끝에 맞춘다
  const boxRef = useRef(null);
  const listRef = useRef(null);
  const q = text.trim();
  const results = useMemo(() => (q ? searchHoldingCatalog(catalog || [], q, 40) : []), [catalog, q]);
  const accts = useMemo(() => catalogAccounts(catalog || []), [catalog]);
  const code = normalizeChartCode(q);
  // 보유하지 않은 종목도 이름으로(사용자 요청 2026-12-15 — 「미국 배당」 몇 글자만 쳐도 종목명·종목코드) — 국내 ETF 목록 + 네이버 자동완성
  const { hits: found, loading: finding } = useStockHits(q, { enabled: open && !!q && !browse, markets: FIND_MK, held: FIND_NO_HELD, limit: 15 });
  const finds = found.filter((h) => !results.some((r) => holdingKey(r.code) === holdingKey(h.code)));
  // 코드처럼 보이는 입력은 맨 끝에 '코드로 추가' 줄 — 보유 종목·찾은 종목에 같은 코드가 있으면 그 종목 줄이 대신한다.
  const options = !q ? [] : [
    ...results.map((r) => ({ kind: 'hold', r })),
    ...finds.map((h) => ({ kind: 'find', h })),
    ...(code && !results.some((r) => holdingKey(r.code) === holdingKey(code)) && !finds.some((h) => holdingKey(h.code) === holdingKey(code)) ? [{ kind: 'code', code }] : []),
  ];
  const hiIdx = Math.max(0, Math.min(hi, options.length - 1));
  const showBrowse = browse || !q;
  const curAcct = accts.find((a) => a.acct === acctSel) || accts[0] || null;

  const close = () => { setOpen(false); setBrowse(false); setHi(0); };
  useEffect(() => {
    if (!open) return;
    const r = boxRef.current ? boxRef.current.getBoundingClientRect() : null;
    setAlignRight(!!r && r.left + 470 > window.innerWidth && r.right > 470);
    const down = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) close(); };
    document.addEventListener('mousedown', down);
    return () => document.removeEventListener('mousedown', down);
  }, [open]);
  useEffect(() => {
    const el = listRef.current && listRef.current.querySelector('[data-hi="1"]');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }, [hiIdx, open, showBrowse]);

  const choose = (opt) => {
    if (!opt) {
      onMsg(q ? '보유 종목에 맞는 이름이 없습니다 — 종목 코드를 입력하세요.' : '종목명·초성·코드를 입력하거나 [계좌]에서 고르세요.');
      return;
    }
    const ok = opt.kind === 'code' ? onCode(opt.code) : opt.kind === 'find' ? onPick({ code: opt.h.code, mk: opt.h.mk, name: opt.h.name }) : onPick(opt.r);
    if (ok) { setText(''); close(); }
  };

  const itemRow = (it, i, withAccts) => {
    const inChart = has(it.code);
    return (
      <button
        key={`${it.code}:${it.mk}`}
        data-hi={i === hiIdx && !showBrowse ? '1' : undefined}
        onMouseEnter={() => { if (!showBrowse) setHi(i); }}
        onClick={() => choose({ kind: 'hold', r: it })}
        disabled={inChart}
        title={inChart ? '이미 차트에 있는 종목입니다' : `${it.name || it.code} — 비교 종목으로 추가`}
        className={`w-full flex items-center gap-2 px-2.5 py-1.5 text-left transition-colors ${
          inChart ? 'opacity-45 cursor-default' : i === hiIdx && !showBrowse ? 'bg-green-900/30' : 'hover:bg-gray-800'
        }`}
      >
        <span className={`font-mono w-[4.5rem] shrink-0 truncate ${it.codeHit ? 'text-amber-300' : 'text-gray-500'}`}>{it.code}</span>
        <span className="flex-1 min-w-0 truncate text-gray-200">{it.name ? markHit(it.name, it.hit) : it.code}</span>
        {it.mk !== 'kr' && <span className="shrink-0 text-[10px] text-gray-500">{MARKET_LABEL[it.mk]}</span>}
        {inChart
          ? <span className="shrink-0 text-[10px] text-gray-500">차트에 있음</span>
          : withAccts && it.accts && it.accts.length > 0 && (
            <span className="shrink-0 max-w-[9rem] truncate text-[10px] text-sky-300/70" title={it.accts.join(' · ')}>{it.accts.join(' · ')}</span>
          )}
      </button>
    );
  };

  return (
    <span ref={boxRef} className="relative flex items-center gap-1">
      <span className="relative">
        <Search size={11} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-600 pointer-events-none" />
        <input
          value={text}
          onChange={(e) => { setText(e.target.value); setBrowse(false); setOpen(true); setHi(0); onMsg(''); }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.nativeEvent && e.nativeEvent.isComposing) return;
            if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setBrowse(false); setHi(Math.min(hiIdx + 1, options.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(Math.max(hiIdx - 1, 0)); }
            else if (e.key === 'Enter') { e.preventDefault(); choose(showBrowse && !q ? null : options[hiIdx]); }
            else if (e.key === 'Escape') close();
          }}
          placeholder="비교 종목: 이름·초성·코드"
          className="w-52 bg-gray-900 border border-gray-700 rounded pl-6 pr-2 py-1 text-[11px] text-white outline-none focus:border-green-600/60 placeholder:text-gray-600"
        />
      </span>
      <button
        onClick={() => { if (open && browse) close(); else { setBrowse(true); setOpen(true); } }}
        title="보유 계좌에서 고르기 — 계좌 → 종목"
        className={`flex items-center gap-0.5 px-2 py-1 rounded text-[11px] font-bold border transition-colors ${
          open && showBrowse ? 'text-amber-300 border-amber-500/50 bg-amber-500/10' : 'text-gray-500 border-gray-700 hover:text-amber-300 hover:border-amber-700/50'
        }`}
      >
        <List size={11} /> 계좌
      </button>
      <button
        onClick={() => choose(showBrowse && !q ? null : options[hiIdx])}
        title="비교 종목 추가(목록에서 가리킨 종목 · 없으면 입력한 코드)"
        className="flex items-center gap-0.5 px-2 py-1 rounded text-[11px] font-bold text-gray-500 hover:text-green-400 border border-gray-700 hover:border-green-700/50 transition-colors"
      >
        <Plus size={11} /> 추가
      </button>
      {open && (
        <div className={`absolute ${alignRight ? 'right-0' : 'left-0'} top-full mt-1 z-50 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-md border border-gray-700 bg-[#0f1623] shadow-2xl shadow-black/60 text-[11px] font-normal`}>
          {showBrowse ? (
            catalog == null ? (
              <div className="w-80 px-3 py-2.5 text-gray-500 leading-relaxed">
                보유 종목 목록을 아직 받지 못했습니다 — 이 창을 연 앱(또는 관심종목) 창이 열려 있어야 계좌에서 고를 수 있습니다.
                보유하지 않은 종목은 코드를 입력하면 됩니다.
              </div>
            ) : !curAcct ? (
              <div className="w-72 px-3 py-2.5 text-gray-500">보유 종목이 없습니다 — 종목 코드를 입력하세요.</div>
            ) : (
              <div className="flex max-h-[min(360px,60vh)]">
                <div className="w-40 shrink-0 overflow-y-auto border-r border-gray-700/60 py-1">
                  <div className="px-2.5 pb-1 text-[10px] text-gray-500">계좌</div>
                  {accts.map((a) => (
                    <button
                      key={a.acct}
                      onClick={() => setAcctSel(a.acct)}
                      className={`w-full flex items-center gap-1 px-2.5 py-1.5 text-left transition-colors ${
                        curAcct === a ? 'bg-amber-500/10 text-amber-300' : 'text-gray-300 hover:bg-gray-800'
                      }`}
                    >
                      <span className="flex-1 min-w-0 truncate">{a.acct}</span>
                      <span className="text-[10px] text-gray-500 tabular-nums">{a.items.length}</span>
                      <ChevronRight size={11} className="shrink-0 text-gray-500" />
                    </button>
                  ))}
                </div>
                <div ref={listRef} className="w-72 min-w-0 overflow-y-auto py-1">
                  <div className="px-2.5 pb-1 text-[10px] text-gray-500 truncate">{curAcct.acct} · 보유 종목 {curAcct.items.length}개</div>
                  {curAcct.items.map((it, i) => itemRow(it, i, false))}
                </div>
              </div>
            )
          ) : (
            <div ref={listRef} className="w-[23rem] max-w-full max-h-[min(360px,60vh)] overflow-y-auto py-1">
              {options.length === 0 ? (
                <div className="px-3 py-2 text-gray-500 leading-relaxed">
                  {finding ? '찾는 중…' : catalog == null
                    ? '보유 종목 목록을 받지 못했습니다 — 종목 코드(예: 005930 · AAPL)를 입력하세요.'
                    : '보유 종목에 맞는 이름이 없습니다 — 종목 코드(예: 005930 · AAPL)를 입력하세요.'}
                </div>
              ) : options.map((o, i) => (o.kind === 'find' ? (
                <button
                  key={`find:${o.h.mk}:${o.h.code}`}
                  data-hi={i === hiIdx ? '1' : undefined}
                  onMouseEnter={() => setHi(i)}
                  onClick={() => choose(o)}
                  disabled={has(o.h.code)}
                  title={has(o.h.code) ? '이미 차트에 있는 종목입니다' : `${o.h.name || o.h.code} — 비교 종목으로 추가`}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 text-left transition-colors ${has(o.h.code) ? 'opacity-45 cursor-default' : i === hiIdx ? 'bg-green-900/30' : 'hover:bg-gray-800'}`}
                >
                  <span className={`font-mono w-[4.5rem] shrink-0 truncate ${o.h.score >= 700 ? 'text-amber-300' : 'text-gray-500'}`}>{o.h.code}</span>
                  <span className="flex-1 min-w-0 truncate text-gray-200">{o.h.name ? markHit(o.h.name, o.h.hit) : o.h.code}</span>
                  {has(o.h.code) ? <span className="shrink-0 text-[10px] text-gray-500">차트에 있음</span> : <StockHitTag h={o.h} />}
                </button>
              ) : o.kind === 'code' ? (
                <button
                  key="code"
                  data-hi={i === hiIdx ? '1' : undefined}
                  onMouseEnter={() => setHi(i)}
                  onClick={() => choose(o)}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 text-left transition-colors ${i === hiIdx ? 'bg-green-900/30' : 'hover:bg-gray-800'}`}
                >
                  <Plus size={11} className="shrink-0 text-green-400" />
                  <span className="flex-1 min-w-0 truncate text-gray-300">코드 <span className="font-mono font-bold text-gray-100">{o.code}</span> 그대로 추가</span>
                  <span className="shrink-0 text-[10px] text-gray-500">{MARKET_LABEL[detectMarket(o.code)]}</span>
                </button>
              ) : itemRow(o.r, i, true)))}
            </div>
          )}
        </div>
      )}
    </span>
  );
}

function readInitial() {
  const p = new URLSearchParams(window.location.search);
  const code0 = normalizeChartCode(p.get('code') || '');
  const code = detectMarket(code0) === 'kr' ? code0.toUpperCase() : code0;
  const mk = p.get('market');
  const market = MARKETS.includes(mk) ? mk : detectMarket(code);
  const view = normalizeChartView({ period: p.get('period'), customStart: p.get('from') || '', customEnd: p.get('to') || '' });
  const comps = normalizeChartComps(p.get('comp') || '', code).map((c) => ({ code: c, market: detectMarket(c) }));
  // 이평선 — 주소에 ma가 없으면(관심종목에서 새로 연 창) 기본 기간 · 'ma='이면 모두 끔.
  const ma = maSelFromPeriods(p.has('ma') ? p.get('ma') : MA_DEFAULT);
  return { main: { code, market, name: (p.get('name') || '').slice(0, 80) }, view, comps, ma, maOn: p.get('maoff') !== '1', maTarget: normalizeChartCode(p.get('mat') || '') };
}

function StockChartPage() {
  const init = useMemo(readInitial, []);
  const [main, setMain] = useState(init.main);
  const [comps, setComps] = useState(init.comps);
  const [view, setView] = useState(init.view);
  const [mode, setMode] = useState('pct');            // 'pct' = 수익률(%) · 'price' = 종가
  const [quotes, setQuotes] = useState({});            // { [code]: { name, price, changeRate } }
  const [dailyMap, setDailyMap] = useState({});        // { [code]: [date, close][] | null(실패) }
  const [status, setStatus] = useState({});            // { [code]: 'loading' | 'ok' | 'fail' }
  const [inputMsg, setInputMsg] = useState('');
  const [hover, setHover] = useState('');
  const [sel, setSel] = useState(EMPTY_CHART_SEL);
  const selRef = useRef(EMPTY_CHART_SEL);
  // 보유 종목 매입가 `{ [holdingKey]: [{ acct, avg, qty, cur }] }` — opener가 답해 준 값(메모리 전용).
  const [holdings, setHoldings] = useState({});
  // 비교 종목 찾기용 보유 종목 목록 `[{ acct, code, name, mk }]` — opener가 답해 준 값(메모리 전용) · null = 아직 모름.
  const [catalog, setCatalog] = useState(null);
  const [showAvg, setShowAvg] = useState(true);       // 매입가 선 보이기(이 창 안에서만 — 저장하지 않는다)
  const [avgMode, setAvgMode] = useState('acct');     // 매입가 보기 'acct' = 계좌별 · 'sum' = 통합(평균) — 저장하지 않는다
  // 매수·매도 표시 `{ [holdingKey]: [{ d, side, qty, px, acct, cur, est }] }` — opener가 답해 준 값(메모리 전용) · 보이기 · 누른 표시의 창
  const [trades, setTrades] = useState({});
  const [showTrades, setShowTrades] = useState(true);
  const [markPop, setMarkPop] = useState(null);
  const [showInfo, setShowInfo] = useState(false);
  // 휴대폰 화면 — 분석을 보여 줄 종목(''= 기준 종목) · 설정 펼침 · 종목 추가 펼침(이 창 메모리만)
  const narrow = useNarrow();
  const [focusCode, setFocusCode] = useState('');
  const [optOpen, setOptOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);   // ⓘ 도움말(계산 방법·구간 고르기) — 평소엔 접어 둔다(사용자 요청 2026-12-16)
  // 이동평균선 `[{ n, c }]`(n = 일수 · c = 색 칸) · 보이기 · 대상 종목('' = 기준 종목) — 주소에만 남긴다.
  const [maSel, setMaSel] = useState(init.ma);
  const [showMa, setShowMa] = useState(init.maOn);
  const [maTarget, setMaTarget] = useState(init.maTarget);
  const [maText, setMaText] = useState('');
  const [maMsg, setMaMsg] = useState('');
  const dailyFromRef = useRef({});                     // code:market → 받은 이력의 시작일
  const dailySeqRef = useRef({});                      // code:market → 조회 세대(늦게 온 응답 폐기)
  const today = todayKST();

  const all = useMemo(() => [main, ...comps].filter((s) => s.code), [main, comps]);
  const cutoff = view.period === CHART_CUSTOM_PERIOD ? '' : periodCutoff(view.period, today);
  const needFrom = view.period === CHART_CUSTOM_PERIOD ? view.customStart : cutoff;
  // 이평선 대상(차트에서 빠졌으면 기준 종목) — 그 종목만 조회 시작일보다 가장 긴 이평선 일수만큼 앞에서부터 받는다
  // (첫날부터 선이 이어지게). 구간·기간 수익률은 그대로다(watchPeriodWindow가 시작일로 자른다).
  const maTgt = all.find((s) => maTarget && s.code === maTarget) || all[0] || null;
  const maCode = maTgt ? maTgt.code : '';
  const maMax = showMa ? maSel.reduce((m, x) => Math.max(m, x.n), 0) : 0;
  const maFrom = maFetchFrom(needFrom, maMax);

  useEffect(() => {
    const nm = quotes[main.code]?.name || main.name || main.code;
    document.title = nm ? `${nm} — 종목 차트` : '종목 차트';
  }, [quotes, main]);

  // 주소에 현재 상태를 남긴다(새로고침·북마크해도 같은 차트) — 종목·기간만(사용자 데이터 없음).
  useEffect(() => {
    if (!main.code) return;
    try {
      window.history.replaceState(null, '', stockChartUrl({
        code: main.code, market: main.market, name: main.name, period: view.period,
        customStart: view.customStart, customEnd: view.customEnd, comps: comps.map((c) => c.code),
        ma: maSlots(maSel), maOff: !showMa, maTarget,
      }));
    } catch { /* 주소 갱신 실패는 무해 */ }
  }, [main, comps, view, maSel, showMa, maTarget]);

  const loadQuote = useCallback(async (s) => {
    const d = await fetchWatchQuote(s.market, s.code);
    if (d) setQuotes((p) => ({ ...p, [s.code]: d }));
    return !!d;
  }, []);

  // 일별 종가 — 이미 받은 이력이 needFrom보다 늦게 시작하면 더 길게 다시 받는다(관심종목 loadDaily와 같은 규칙).
  const loadDaily = useCallback(async (s, from, force = false) => {
    const key = s.code + ':' + s.market;
    const have = dailyFromRef.current[key];
    if (!force && have && (!from || have <= from)) return;
    const seq = (dailySeqRef.current[key] || 0) + 1;
    dailySeqRef.current[key] = seq;
    setStatus((p) => ({ ...p, [s.code]: 'loading' }));
    const [pairs] = await Promise.all([fetchWatchDaily(s.market, s.code, from || undefined), loadQuote(s)]);
    if (dailySeqRef.current[key] !== seq) return;
    if (pairs && pairs.length >= 2) {
      const oneYear = periodCutoff('1년', todayKST());
      dailyFromRef.current[key] = from && from < oneYear ? from : oneYear;
      setDailyMap((p) => ({ ...p, [s.code]: pairs }));
      setStatus((p) => ({ ...p, [s.code]: 'ok' }));
    } else {
      // 앞자리 0이 빠진 국내 코드('241D0' → '0241D0') — 국내 6자리로 다시 받아 보고 맞으면 그 종목의 코드를 고친다.
      // 받은 이력을 새 코드로 먼저 실어 두므로, 코드가 바뀐 뒤의 loadDaily는 다시 받지 않는다(시세만 새로 묻는다).
      const zero = krCodeWithZeros(s.code);
      const isMain = !!all[0] && all[0].code === s.code;
      if (zero && !isMain && all.some((x) => x.code.toUpperCase() === zero)) {
        setComps((p) => p.filter((c) => c.code !== s.code));   // 고친 코드가 이미 차트에 있다 — 겹친 비교 종목을 뺀다
        return;
      }
      if (zero && !all.some((x) => x.code.toUpperCase() === zero)) {
        const p2 = await fetchWatchDaily('kr', zero, from || undefined);
        if (dailySeqRef.current[key] !== seq) return;
        if (p2 && p2.length >= 2) {
          const oneYear = periodCutoff('1년', todayKST());
          dailyFromRef.current[zero + ':kr'] = from && from < oneYear ? from : oneYear;
          setDailyMap((p) => ({ ...p, [zero]: p2 }));
          setStatus((p) => ({ ...p, [zero]: 'ok' }));
          loadQuote({ code: zero, market: 'kr' });
          if (isMain) setMain((m) => (m.code === s.code ? { ...m, code: zero, market: 'kr' } : m));
          else setComps((p) => p.map((c) => (c.code === s.code ? { ...c, code: zero, market: 'kr' } : c)));
          return;
        }
      }
      setDailyMap((p) => (Array.isArray(p[s.code]) ? p : { ...p, [s.code]: null }));
      setStatus((p) => ({ ...p, [s.code]: 'fail' }));
      delete dailyFromRef.current[key];
    }
  }, [loadQuote, all]);

  useEffect(() => {
    all.forEach((s) => loadDaily(s, s.code === maCode ? maFrom : needFrom));
  }, [all, needFrom, maFrom, maCode, loadDaily]);

  // ── 보유 매입가: opener에 묻고(ping) 답(holdings)만 받는다 — 읽기 전용 ──
  const codesKey = all.map((s) => s.code).join(',');
  useEffect(() => {
    const onMsg = (e) => {
      if (e.origin !== window.location.origin) return;           // ⚠️ 필수 — 교차 출처 무시
      if (!window.opener || e.source !== window.opener) return;   // opener의 답만
      const d = e.data;
      if (!d || typeof d !== 'object' || d.type !== 'stockchart:holdings') return;
      const tm = normalizeTradeMarks(d.trades);
      if (tm) setTrades((prev) => (JSON.stringify(prev) === JSON.stringify(tm) ? prev : tm));
      const h = normalizeHoldings(d.holdings);
      if (!h) return;   // null = opener가 아직 계좌를 다 읽지 못했다 → 기존 선을 지우지 않는다
      setHoldings((prev) => (JSON.stringify(prev) === JSON.stringify(h) ? prev : h));
      const cat = normalizeHoldingCatalog(d.catalog);
      if (cat) setCatalog((prev) => (JSON.stringify(prev) === JSON.stringify(cat) ? prev : cat));
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);
  useEffect(() => {
    const codes = codesKey ? codesKey.split(',') : [];
    const ping = () => {
      const op = window.opener;
      if (!op || op.closed) return;
      try { op.postMessage({ type: 'stockchart:ping', codes }, window.location.origin); } catch { /* 닫히는 중 */ }
    };
    ping();
    const id = setInterval(ping, HOLD_PING_MS);
    return () => clearInterval(id);
  }, [codesKey]);

  const refreshAll = () => {
    dailyFromRef.current = {};
    all.forEach((s) => loadDaily(s, s.code === maCode ? maFrom : needFrom, true));
  };

  // ── 시리즈: 화면의 '기간 수익률'과 같은 구간(watchPeriodWindow) ──
  const series = useMemo(() => all.map((s, i) => {
    const q = quotes[s.code];
    const { win, liveTail } = watchPeriodWindow(dailyMap[s.code], {
      period: view.period, cutoff, customStart: view.customStart, customEnd: view.customEnd,
      livePrice: q ? Number(q.price) : 0, today,
    });
    return {
      ...s, i, key: seriesKey(i), win, liveTail,
      name: q?.name || s.name || s.code,
      color: CHART_SERIES_COLORS[i % CHART_SERIES_COLORS.length],
      stat: windowRate(win),
      hold: holdingsFor(holdings, s.code, s.market),   // 포트폴리오 테이블에 있는 종목이면 계좌별 매입가
      marks: tradeMarksFor(trades, s.code, s.market),  // 보유 종목의 매수·매도 기록(계좌 통화가 시장과 같은 것만)
    };
  }).map((s) => ({ ...s, holdShown: holdLines(s.hold, avgMode) })), [all, quotes, dailyMap, view, cutoff, today, holdings, avgMode, trades]);

  const baseRows = useMemo(() => buildChartRows(series.map((s) => ({ key: s.key, win: s.win }))), [series]);
  // ── 이동평균선: 대상 종목 하나 · 고른 기간마다 한 줄(짧은 기간부터) — 키 'ma5'…(시리즈 키 s0…와 겹치지 않는다) ──
  const maS = series.find((s) => s.code === maCode) || null;
  const maLines = useMemo(() => (!showMa || !maS ? [] : [...maSel].sort((a, b) => a.n - b.n).map((m) => ({
    key: `ma${m.n}`, n: m.n, color: maColor(m.c), win: maS.win,
    pts: movingAverage(dailyMap[maS.code], maS.win, m.n),
  }))), [showMa, maS, maSel, dailyMap]);
  const rows = useMemo(() => withMaRows(baseRows, maLines), [baseRows, maLines]);
  // 종가 보기도 모든 종목을 겹쳐 그린다 — 통화가 같은 종목끼리 한 눈금(실제 가격 그대로 비교),
  // 기준 종목과 통화가 다른 종목(원화 ↔ 달러)만 오른쪽 눈금. 수익률 보기는 전부 왼쪽(%) 하나.
  const shown = series.map((s) => ({ ...s, axisId: mode === 'price' && isUsd(s.market) !== isUsd(main.market) ? RIGHT_AXIS : 0 }));
  const rightS = shown.find((s) => s.axisId === RIGHT_AXIS);
  const maAxis = (maS && shown.find((s) => s.code === maS.code)?.axisId) || 0;
  const dim = sel.left && sel.right ? selectionDimBands(rows, sel.left, sel.right) : null;
  // 마우스가 가리키는 날짜의 값마다 가로줄(수익률 차트와 같은 방식) — 그 값이 차트 전체에서 어느 시기와 같은 높이인지 보이게.
  //   구간 선택(딤) 중에는 끄고, 그날 값이 없는 시리즈(휴장 등)는 건너뛴다
  const hoverLevels = !hover || dim ? [] : shown.flatMap((s) => {
    const row = rows.find((x) => x.date === hover);
    const v = row ? row[mode === 'pct' ? s.key : `px:${s.key}`] : null;
    return v == null || !Number.isFinite(v) ? [] : [{ key: s.key, axisId: s.axisId, color: s.color, v, text: mode === 'pct' ? `${v > 0 ? '+' : ''}${v.toFixed(2)}%` : fmtWatchPrice(s.market, v) }];
  });
  // ── 보유 매입가 가로선(계좌별 = 계좌마다 한 줄 · 통합 = 평균 매입가 한 줄, 그 종목 선 색 점선) ──
  // 수익률 보기: 그 종목 구간 첫 종가(= buildChartRows의 0% 기준)로 환산한 높이 · 종가 보기: 매입가 그대로.
  // 매입가가 시세와 멀어 눈금을 넓히면 시세 선이 높이의 40% 미만으로 눌리는 경우엔 넓히지 않고
  // 차트 위·아래 가장자리에 '범위 밖' 표시만 한다(holdingLayout — 미니차트와 같은 규칙).
  const avgLines = !showAvg ? [] : shown.flatMap((s) => {
    const base = s.stat.first ? s.stat.first[1] : 0;
    const px = Number(quotes[s.code]?.price) > 0 ? Number(quotes[s.code].price) : (s.stat.last ? s.stat.last[1] : 0);
    return s.holdShown.map((h, j) => {
      const v = mode === 'pct' ? holdingPct(h.avg, base) : h.avg;
      const ret = px > 0 ? (px / h.avg - 1) * 100 : null;
      return { key: `avg-${s.key}-${j}`, s, h, v, ret, dash: AVG_DASHES[j % AVG_DASHES.length] };
    }).filter((l) => l.v != null && Number.isFinite(l.v));
  });
  const avgMulti = avgLines.length > 1;
  const avgText = (l) => `${l.h.sum ? '평균 매입가' : '매입가'} ${fmtAvg(l.s.market, l.h.avg)}${l.ret != null ? ` · ${fmtPct(l.ret)}` : ''}${l.h.sum || avgMulti ? ` · ${l.h.acct}` : ''}`;
  // 눈금마다 따로 잰다(원화·달러 눈금은 서로를 넓히지 않는다) — 다른 눈금의 매입가는 NaN으로 넘겨 이번 판정에서 뺀다.
  const avgLayout = (() => {
    const pins = avgLines.map(() => '');
    for (const ax of new Set(shown.map((s) => s.axisId))) {
      let lo = Infinity, hi = -Infinity;
      for (const r of rows) for (const s of shown) {
        if (s.axisId !== ax) continue;
        const v = r[mode === 'pct' ? s.key : `px:${s.key}`];
        if (v != null && Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
      }
      if (mode === 'pct' && Number.isFinite(lo)) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }   // 0% 기준선도 눈금 안
      const lay = holdingLayout(Number.isFinite(lo) ? lo : NaN, Number.isFinite(hi) ? hi : NaN, avgLines.map((l) => (l.s.axisId === ax ? l.v : NaN)), 0.4);
      avgLines.forEach((l, i) => { if (l.s.axisId === ax) pins[i] = lay.pins[i]; });
    }
    return { pins };
  })();
  const holdAny = series.some((s) => s.hold.length > 0);
  // ── 매수·매도 표시: 그 종목 선 위 그날 점에 ▲(매수 · 선 아래) / ▼(매도 · 선 위). 같은 날·같은 방향은 한 점(수량 합) ──
  //   휴장일 기록은 그 뒤 첫 거래일 · 차트 구간 밖은 뺀다(placeTradeMarks). 가격이 없는 기록(매도·수량 변화)은 그날 종가를 「종가」로 보인다 —
  //   수량 변화로 잡은 매수 가격이 그날 종가에서 30% 넘게 벗어나면(이관·정정일 수 있다) 그 가격 대신 종가.
  const tradeAny = series.some((s) => s.marks.length > 0);
  const tradeDots = !showTrades ? [] : shown.flatMap((s) => {
    if (!s.marks.length) return [];
    const vk = mode === 'pct' ? s.key : `px:${s.key}`;
    const byDate = new Map(rows.filter((r) => r[vk] != null && Number.isFinite(r[vk])).map((r) => [r.date, r]));
    return placeTradeMarks(s.marks, [...byDate.keys()]).map((m, j) => {
      const r = byDate.get(m.date);
      const close = Number(r[`px:${s.key}`]) || 0;
      const odd = m.est && m.px > 0 && close > 0 && Math.abs(m.px / close - 1) > 0.3;
      return { key: `tm-${s.key}-${j}`, s, m, y: r[vk], px: m.px > 0 && !odd ? m.px : close, byClose: !(m.px > 0) || odd };
    });
  });
  const holdMulti = series.some((s) => s.hold.length > 1);   // 여러 계좌에 보유한 종목이 있을 때만 계좌별/통합 전환
  // ── 휴대폰 분석(시안 C — 사용자 요청 2026-12-20): 종목마다 최대 하락·최근 저점 대비·전고점까지(watchlistChart.chartAnalysis) ·
  //    카드에서 고른 한 종목만 차트에 최대 하락 구간·최근 저점·전고점·목표를 그린다(나머지 선은 흐리게). PC 화면은 그대로.
  const anMap = useMemo(() => Object.fromEntries(series.map((s) => [s.key, chartAnalysis(s.win)])), [series]);
  const fs = narrow ? (shown.find((s) => s.code === focusCode) || shown[0] || null) : null;
  const fa = fs ? anMap[fs.key] : null;
  const fBase = fs && fs.stat.first ? fs.stat.first[1] : 0;
  const fY = (px) => (mode === 'pct' ? (fBase > 0 ? (px / fBase - 1) * 100 : null) : px);
  // ── 고점·저점 표시(사용자 요청 2026-12-23 — M-STOCK 형식 「→ 14,219(26.10.07), -22.08%」, 뒤 % = 그 값에서 지금까지) ──
  //    PC = 보이는 종목마다(기준 종목이 자리를 먼저) · 휴대폰 = 고른 종목 하나(고점 = 고른 기간 · 저점 = 최근 90거래일, chartAnalysis). 종목이 하나면 빨강·파랑, 여럿이면 그 선의 색.
  const extMarks = useMemo(() => (narrow ? (fs ? [fs] : []) : shown).flatMap((s) => {
    const an = narrow ? anMap[s.key] : null;
    const e = an ? { hi: { d: an.high[0], v: an.high[1], rate: pctFrom(an.cur[1], an.high[1]) }, lo: { d: an.low[0], v: an.low[1], rate: an.fromLow } }
      : narrow ? null : pairExtremes(s.win, s.stat.last ? s.stat.last[1] : 0);
    const base = s.stat.first ? s.stat.first[1] : 0;
    if (!e || (mode === 'pct' && !(base > 0))) return [];
    const one = narrow || shown.length === 1;
    return ['hi', 'lo'].map((kd) => ({
      key: `${s.key}-${kd}`, kd, d: e[kd].d, v: mode === 'pct' ? (e[kd].v / base - 1) * 100 : e[kd].v, axisId: s.axisId,
      val: fmtWatchPrice(s.market, e[kd].v), rest: extremeRest(e[kd].d, e[kd].rate), color: one ? (kd === 'hi' ? '#f87171' : '#60a5fa') : s.color, dot: true, must: narrow,
    }));
  }), [series, mode, narrow, focusCode, anMap, main.market]);   // shown·fs는 이 값들에서 나온다
  // 고점·저점 글이 피해 갈 글 — 매입가 태그 · 휴대폰의 목표 글
  const extTagKey = JSON.stringify([
    ...avgLines.filter((l, i) => avgLayout.pins[i] === '').map((l) => ({ v: l.v, axisId: l.s.axisId, text: avgText(l) })),
    ...(fa && fY(fa.target) != null ? [{ v: fY(fa.target), axisId: fs.axisId, text: `목표 ${fmtPct1(fa.toTarget)}`, dy: -8 }] : []),
  ]);
  const extTags = useMemo(() => JSON.parse(extTagKey), [extTagKey]);
  const chartBoxRef = useRef(null);
  useEffect(() => {
    const box = chartBoxRef.current;
    if (!box || typeof MutationObserver === 'undefined') return;
    stackAvgTags(box);
    const mo = new MutationObserver(() => stackAvgTags(box));
    mo.observe(box, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-avg-y'] });
    return () => mo.disconnect();
  }, [narrow]);   // 휴대폰 ↔ PC 화면이 바뀌면 차트 칸이 새로 생긴다
  const firstDate = rows[0]?.date || '';
  const lastDate = rows[rows.length - 1]?.date || '';

  // ── 구간 선택(드래그 · 더블클릭 시작점 고정 → 끝점 클릭) — 상태 전이는 watchlistChart.chartSelStep이 정본 ──
  // ⚠️ ref가 정본이다 — mousemove 커밋 전에 mouseup이 와도 선택이 사라지지 않게(수익률 차트와 같은 규약).
  //    React state(sel)는 딤·시작점 선을 그리기 위한 거울일 뿐이다.
  const step = useCallback((ev) => {
    const next = chartSelStep(selRef.current, ev);
    if (next === selRef.current) return;   // 바뀐 게 없으면 렌더하지 않는다
    selRef.current = next;
    setSel(next);
  }, []);
  // 더블클릭의 두 번째 클릭(detail ≥ 2)은 down·up 모두 무시한다(시작점 고정 직후 번쩍임 방지).
  const isSecond = (ev) => !!ev && ev.detail >= 2;
  useEffect(() => {
    // 차트 밖에서 버튼을 놓아도 드래그를 마무리하고, 창을 떠나면(alt-tab) 그 자리에서 확정한다.
    const up = (e) => step({ type: 'up', second: isSecond(e) });
    const blur = () => step({ type: 'up' });
    const key = (e) => { if (e.key === 'Escape') step({ type: 'clear' }); };
    window.addEventListener('mouseup', up);
    window.addEventListener('blur', blur);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('mouseup', up); window.removeEventListener('blur', blur); window.removeEventListener('keydown', key); };
  }, [step]);
  // 기간을 바꾸면 선택 구간·시작점을 지운다(수익률 차트의 '조회기간 변경 = 해제' 규약 — 낡은 구간이 남지 않게).
  useEffect(() => {
    step({ type: 'clear' });
  }, [view.period, view.customStart, view.customEnd]);
  const onDown = (e, ev) => step({ type: 'down', label: e?.activeLabel || '', second: isSecond(ev) });
  const onUp = (e, ev) => step({ type: 'up', second: isSecond(ev) });
  // recharts는 플롯 밖 더블클릭에 null을 넘긴다 → activeLabel 가드는 chartSelStep('dbl')이 진다.
  const onDouble = (e) => step({ type: 'dbl', label: e?.activeLabel || '' });
  const onMove = (e, ev) => {
    const label = e?.activeLabel || '';
    if (label !== hover) setHover(label);
    // 드래그 중이면 끝점이 따라오고, 시작점을 고정한 뒤에는 버튼을 안 눌러도 따라온다(미리보기).
    step({ type: 'move', label, buttons: ev ? ev.buttons : undefined });
  };

  // ── 종목 추가·삭제·시장 보정 ──
  // 반환 true = 처리 끝(입력 칸을 비운다) · false = 그대로 두고 안내만.
  const addCode = (raw) => {
    const c0 = normalizeChartCode(raw);
    const c = detectMarket(c0) === 'kr' ? c0.toUpperCase() : c0;   // 국내 코드는 대문자가 정본(관심종목 추가와 같은 규칙)
    if (!c) { setInputMsg('종목 코드를 입력하세요.'); return false; }
    if (all.some((s) => s.code.toLowerCase() === c.toLowerCase())) { setInputMsg('이미 차트에 있는 종목입니다.'); return true; }
    if (comps.length >= MAX_CHART_COMPS) { setInputMsg(`비교 종목은 ${MAX_CHART_COMPS}개까지입니다.`); return false; }
    setComps((p) => [...p, { code: c, market: detectMarket(c) }]);
    setInputMsg('');
    return true;
  };
  // 보유 종목에서 고른 비교 종목 — 시장·종목명은 포트폴리오 행 그대로(코드로 시장을 추정하지 않는다).
  const inChart = (code) => { const k = holdingKey(code); return !!k && all.some((s) => holdingKey(s.code) === k); };
  const pickComp = (it) => {
    if (inChart(it.code)) { setInputMsg('이미 차트에 있는 종목입니다.'); return false; }
    if (comps.length >= MAX_CHART_COMPS) { setInputMsg(`비교 종목은 ${MAX_CHART_COMPS}개까지입니다.`); return false; }
    setComps((p) => [...p, { code: it.code, market: it.mk, name: it.name || '' }]);
    setInputMsg('');
    return true;
  };
  const removeComp = (code) => setComps((p) => p.filter((c) => c.code !== code));
  const fixMarket = (s, market) => {
    if (s.i === 0) setMain((m) => ({ ...m, market }));
    else setComps((p) => p.map((c) => (c.code === s.code ? { ...c, market } : c)));
    delete dailyFromRef.current[s.code + ':' + market];
  };

  // ── 이평선 저장(사용자 요청 2026-11-06) — 고른 기간·숨김을 opener(관심종목)에 알리면 관심종목 보기 상태로 저장되어
  //    다음에 여는 차트 창도 같은 이평선으로 열린다. ⚠️ 사용자가 바꿀 때만 보낸다(열 때·새로고침 때 보내지 않는다 —
  //    주소로 연 값이 저장값을 덮지 않게). 이 창은 여전히 아무것도 직접 저장하지 않는다(쓰기는 관심종목 → 앱 탭 하나).
  const saveMa = (sel, on) => {
    const op = window.opener;
    if (!op || op.closed) return;
    try { op.postMessage({ type: 'stockchart:ma', ma: maSlots(sel), maOff: !on }, window.location.origin); } catch { /* 닫히는 중 */ }
  };
  const toggleMa = () => {
    const on = !showMa;
    setShowMa(on);
    setMaMsg('');
    saveMa(maSel, on);
  };
  // ── 이평선 고르기 — 반환 true = 처리 끝(입력 칸을 비운다) · false = 그대로 두고 안내만 ──
  const pickMa = (n) => {
    const next = toggleMaSel(maSel, n);
    if (next === maSel) { setMaMsg(`이평선은 ${MAX_MA_LINES}개까지 그립니다 — 다른 선을 먼저 끄세요.`); return false; }
    setMaSel(next);
    setMaMsg('');
    saveMa(next, showMa);
    return true;
  };
  const addMaText = () => {
    const t = maText.trim();
    if (!t) { setMaMsg(`원하는 일수(${MA_MIN}~${MA_MAX})를 넣고 Enter`); return; }
    const n = Number(t);
    if (!Number.isInteger(n) || n < MA_MIN || n > MA_MAX) { setMaMsg(`${MA_MIN}~${MA_MAX} 사이의 일수를 넣으세요.`); return; }
    if (maSel.some((x) => x.n === n)) { setMaText(''); setMaMsg(''); return; }   // 이미 그어져 있다
    if (pickMa(n)) setMaText('');
  };
  // 기간 버튼 = 기본 목록 + 직접 넣은 기간(짧은 기간부터)
  const maChips = [...new Set([...MA_PRESETS, ...maSel.map((x) => x.n)])].sort((a, b) => a - b);
  // 칩의 값 — 마우스가 가리키는 날(그날 값이 없으면 직전 값), 아니면 마지막 날. 이격도 = 그날 종가 ÷ 이평선 − 1.
  const maReadout = (l) => {
    const p = hover ? closeOnOrBefore(l.pts, hover) : l.pts[l.pts.length - 1] || null;
    if (!p || !maS) return null;
    const c = closeOnOrBefore(maS.win, p[0]);
    return { date: p[0], v: p[1], gap: c && c[0] === p[0] && p[1] > 0 ? (c[1] / p[1] - 1) * 100 : null };
  };

  // ── 상단 정보 줄: 선택 구간 > 호버 날짜 > 조회기간 요약 ──
  const selFrom = dim ? dim.start : '';
  const selTo = dim ? dim.end : '';
  const infoTitle = dim
    ? (sel.anchor
      ? `선택 중 ${chartDateLabel(selFrom)} ~ ${chartDateLabel(selTo)} — 클릭하면 확정`
      : `선택 구간 ${chartDateLabel(selFrom)} ~ ${chartDateLabel(selTo)}`)
    : sel.anchor
      ? `시작점 ${chartDateLabel(sel.anchor)} 고정 — 마우스를 옮겨 끝점을 클릭하세요`
      : hover
      ? chartDateLabel(hover)
      : firstDate ? `조회기간 ${chartDateLabel(firstDate)} ~ ${chartDateLabel(lastDate)}` : '조회기간';

  const mainQ = quotes[main.code];
  const mainS = series[0];
  // 보유 매입가는 기본 **계좌마다 따로**(사용자 요청 2026-10-30 — 같은 종목을 여러 계좌에 보유하면 계좌별 평균단가),
  // [통합]을 누르면 전 계좌 평균 매입가 한 줄(사용자 요청 2026-11-01). 선·머리글·칩이 모두 같은 보기(holdShown)를 따른다.
  const mainPx = mainQ && Number(mainQ.price) > 0 ? Number(mainQ.price) : 0;
  const fmtQty = (n) => new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 }).format(n);
  const holdTitle = (s) => {
    const px = Number(quotes[s.code]?.price) > 0 ? Number(quotes[s.code].price) : 0;
    const sum = s.hold.length > 1 ? holdingAvg(s.hold) : null;
    const unit = s.market === 'fund' ? '좌' : '주';
    const lines = s.hold.map((h) => `${h.acct} · ${fmtQty(h.qty)}${unit} · 매입가 ${fmtAvg(s.market, h.avg)}${px > 0 ? ` · 현재가 대비 ${fmtPct((px / h.avg - 1) * 100)}` : ''}`);
    const sumLine = sum ? `\n통합 ${fmtQty(sum.qty)}${unit} · 평균 매입가 ${fmtAvg(s.market, sum.avg)}${px > 0 ? ` · 현재가 대비 ${fmtPct((px / sum.avg - 1) * 100)}` : ''}(총 투자금액 ÷ 총 수량)` : '';
    const how = s.holdShown[0]?.sum ? '통합 평균 매입가' : `계좌마다의 매입가${s.hold.length > 1 ? '(점선 무늬로 계좌 구분)' : ''}`;
    return `보유 종목(포트폴리오 테이블 구매단가 — 계좌마다)\n${lines.join('\n')}${sumLine}\n차트의 점선 = ${how}`;
  };
  const periodLabel = view.period === CHART_CUSTOM_PERIOD
    ? `${fmtShort(view.customStart)}~${view.customEnd ? fmtShort(view.customEnd) : '현재'}`
    : view.period;

  const pickPeriod = (pd) => setView((v) => normalizeChartView(pd === CHART_CUSTOM_PERIOD
    ? { ...v, period: pd, customStart: v.customStart || periodCutoff('1개월', todayKST()) }
    : { ...v, period: pd }));
  // ── 화면 조각 — PC(위에서 아래로 한 줄씩)와 휴대폰(시안 C · 사용자 확정 2026-12-20)이 같은 조각을 다르게 놓는다 ──
  const chipsBar = (
      <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-gray-800/70">
        {series.map((s) => {
          const st = status[s.code];
          return (
            <div key={s.code} className="flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px]" style={{ borderColor: `${s.color}80`, backgroundColor: `${s.color}14` }}>
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
              <span className="font-mono text-gray-400">{s.code}</span>
              <span className="font-bold max-w-[180px] truncate" style={{ color: s.color }} title={s.name}>{s.name}</span>
              <span className={`tabular-nums font-semibold ${rateCls(s.stat.rate)}`}>{fmtPct(s.stat.rate)}</span>
              {s.hold.length > 0 && (
                <span className="tabular-nums text-gray-400 cursor-help" title={holdTitle(s)}>
                  {s.holdShown[0]?.sum ? '평균 매입' : '매입'} {s.holdShown.slice(0, 3).map((h) => fmtAvg(s.market, h.avg)).join(' / ')}{s.holdShown.length > 3 ? ` 외 ${s.holdShown.length - 3}계좌` : ''}
                </span>
              )}
              {st === 'loading' && <RefreshCw size={10} className="animate-spin text-gray-500" />}
              {st === 'fail' && (
                <span className="flex items-center gap-0.5 text-red-400/90">
                  조회 실패 · 시장
                  {MARKETS.map((m) => (
                    <button
                      key={m}
                      onClick={() => fixMarket(s, m)}
                      className={`rounded px-1 border ${s.market === m ? 'border-amber-500/50 text-amber-300' : 'border-gray-700 text-gray-400 hover:text-amber-300'}`}
                    >{MARKET_LABEL[m]}</button>
                  ))}
                </span>
              )}
              {s.i > 0 && (
                <button onClick={() => removeComp(s.code)} title="비교에서 빼기" className="text-gray-600 hover:text-red-400 transition-colors">
                  <X size={11} />
                </button>
              )}
            </div>
          );
        })}
        {comps.length < MAX_CHART_COMPS && (
          <CompPicker catalog={catalog} has={inChart} onPick={pickComp} onCode={addCode} onMsg={setInputMsg} />
        )}
        {inputMsg && <span className="text-[11px] text-amber-300">{inputMsg}</span>}
      </div>
  );
  const customRange = (
    <>
        {view.period === CHART_CUSTOM_PERIOD && (
          <span className="flex items-center gap-1 text-[11px] text-gray-300 ml-1">
            <CustomDatePicker
              value={view.customStart}
              followScroll
              onChange={(v) => setView((cur) => normalizeChartView({ ...cur, customStart: v, customEnd: cur.customEnd && v > cur.customEnd ? '' : cur.customEnd }))}
            />
            <span className="text-gray-500">~</span>
            <CustomDatePicker
              value={view.customEnd}
              placeholder="현재"
              followScroll
              onChange={(v) => setView((cur) => normalizeChartView({ ...cur, customEnd: v >= todayKST() ? '' : v }))}
            />
            {view.customEnd && (
              <button onClick={() => setView((cur) => ({ ...cur, customEnd: '' }))} title="종료일 비우기 — 현재까지" className="text-gray-500 hover:text-red-400 p-0.5"><X size={10} /></button>
            )}
          </span>
        )}
    </>
  );
  const periodBtns = (
    <>
        {CHART_PERIODS.map((pd) => (
          <button
            key={pd}
            onClick={() => pickPeriod(pd)}
            className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium border transition-colors ${
              view.period === pd ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : 'border-gray-700 text-gray-400 hover:text-amber-300'
            }`}
          >
            {pd === CHART_CUSTOM_PERIOD && <Calendar size={11} />}{pd === CHART_CUSTOM_PERIOD ? '기간' : pd}
          </button>
        ))}
        {customRange}
    </>
  );
  const viewCtrls = (
    <>
        {tradeAny && (
          <button
            onClick={() => { setShowTrades((v) => !v); setMarkPop(null); }}
            title={showTrades ? '매수·매도 표시 숨기기' : '매수·매도 표시 보이기'}
            className={`flex items-center gap-1 px-2 py-1 rounded border text-[11px] transition-colors ${
              showTrades ? 'border-rose-500/40 bg-rose-500/10 text-rose-300' : 'border-gray-700 text-gray-500 hover:text-rose-300'
            }`}
          ><ArrowUpDown size={11} /> 매매</button>
        )}
        {holdAny && (
          <span className={`flex items-center rounded border overflow-hidden text-[11px] ${showAvg ? 'border-amber-500/40' : 'border-gray-700'}`}>
            <button
              onClick={() => setShowAvg((v) => !v)}
              title={showAvg ? '보유 종목 매입가 점선 숨기기' : '보유 종목 매입가 점선 보이기(포트폴리오 테이블의 구매단가)'}
              className={`flex items-center gap-1 px-2 py-1 transition-colors ${
                showAvg ? 'bg-amber-500/10 text-amber-300' : 'text-gray-500 hover:text-amber-300'
              }`}
            ><Wallet size={11} /> 매입가</button>
            {/* 같은 종목을 여러 계좌에 보유했을 때만 — 계좌별(계좌마다 한 줄) ↔ 통합(전 계좌 평균 매입가 한 줄) */}
            {holdMulti && [['acct', '계좌별', '계좌마다 매입가 한 줄씩(점선 무늬로 계좌 구분)'], ['sum', '통합', '전 계좌 평균 매입가 한 줄(총 투자금액 ÷ 총 수량)']].map(([m, label, tip]) => (
              <button
                key={m}
                onClick={() => setAvgMode(m)}
                title={tip}
                className={`px-2 py-1 border-l transition-colors ${showAvg ? 'border-amber-500/30' : 'border-gray-700'} ${
                  avgMode === m ? 'bg-amber-500/20 text-amber-200 font-semibold' : 'text-gray-500 hover:text-gray-300'
                }`}
              >{label}</button>
            ))}
          </span>
        )}
        <span className="flex items-center rounded border border-gray-700 overflow-hidden text-[11px]">
          <button
            onClick={() => setMode('pct')}
            title="수익률(%) — 각 종목을 조회 시작일 종가 0%로 맞춰 비교"
            className={`flex items-center gap-1 px-2 py-1 transition-colors ${mode === 'pct' ? 'bg-red-900/30 text-red-300' : 'text-gray-500 hover:text-gray-300'}`}
          ><Percent size={11} /> 수익률</button>
          <button
            onClick={() => setMode('price')}
            title="종가 — 각 종목의 실제 시세를 겹쳐 비교(같은 통화는 한 눈금 · 원화와 달러가 섞이면 기준 종목과 다른 통화는 오른쪽 눈금)"
            className={`flex items-center gap-1 px-2 py-1 border-l border-gray-700 transition-colors ${mode === 'price' ? 'bg-sky-900/30 text-sky-300' : 'text-gray-500 hover:text-gray-300'}`}
          ><TrendingUp size={11} /> 종가</button>
        </span>
    </>
  );
  const maBar = (
      <div className="flex flex-wrap items-center gap-1.5 px-4 py-1.5 border-b border-gray-800/70 text-[11px]">
        <button
          onClick={toggleMa}
          title={showMa ? '이동평균선 숨기기(고른 기간은 그대로 둡니다)' : '이동평균선 보이기'}
          className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-medium transition-colors ${
            showMa ? 'bg-lime-500/10 border-lime-500/40 text-lime-300' : 'border-gray-700 text-gray-500 hover:text-lime-300'
          }`}
        ><Activity size={11} /> 이평선</button>
        {showMa && maChips.map((n) => {
          const on = maSel.find((x) => x.n === n);
          const color = on ? maColor(on.c) : '';
          const line = on ? maLines.find((l) => l.n === n) : null;
          const r = line ? maReadout(line) : null;
          const tip = !on
            ? `${n}일 이동평균선 그리기`
            : line && !line.pts.length && status[maCode] === 'ok'
              ? `${n}일 이동평균선 — 종가가 ${n}개보다 적어 아직 그릴 수 없습니다(클릭하면 끕니다)`
              : `${n}일 이동평균선${r ? ` ${fmtWatchPrice(maS.market, r.v)}(${fmtShort(r.date)})${r.gap != null ? ` · 종가는 이평선보다 ${fmtPct(r.gap)}` : ''}` : ''} — 클릭하면 끕니다`;
          return (
            <button
              key={n}
              onClick={() => pickMa(n)}
              title={tip}
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 tabular-nums transition-colors ${
                on ? 'bg-white/[0.04] font-semibold' : 'border-gray-700/80 text-gray-500 hover:text-gray-300 hover:border-gray-500'
              }`}
              style={on ? { borderColor: color, color } : undefined}
            >
              {on && <span className="inline-block w-3 h-[3px] rounded-full" style={{ backgroundColor: color }} />}
              {n}일
              {r && <span className="font-normal text-gray-300">{fmtWatchPrice(maS.market, r.v)}</span>}
              {on && line && !line.pts.length && status[maCode] === 'ok' && <span className="font-normal text-gray-600">자료 부족</span>}
            </button>
          );
        })}
        {showMa && (
          <span className="inline-flex items-center rounded border border-gray-700 overflow-hidden">
            <input
              value={maText}
              onChange={(e) => { setMaText(e.target.value.replace(/[^0-9]/g, '').slice(0, 3)); setMaMsg(''); }}
              onKeyDown={(e) => { if (e.nativeEvent && e.nativeEvent.isComposing) return; if (e.key === 'Enter') addMaText(); }}
              inputMode="numeric"
              placeholder="직접"
              title={`원하는 일수(${MA_MIN}~${MA_MAX})를 넣고 Enter — 예: 33`}
              className="w-10 bg-transparent pl-1.5 py-0.5 text-gray-200 placeholder-gray-600 tabular-nums focus:outline-none"
            />
            <span className="text-gray-600 pr-1">일</span>
            <button onClick={addMaText} title="이 일수의 이동평균선 추가" className="px-1.5 py-1 border-l border-gray-700 text-gray-400 hover:text-lime-300 transition-colors">
              <Plus size={10} />
            </button>
          </span>
        )}
        {showMa && maS && shown.length > 1 && (
          <label className="inline-flex items-center gap-1 text-gray-500 ml-1" title="이동평균선을 그릴 종목">
            대상
            <select
              value={maS.code}
              onChange={(e) => setMaTarget(e.target.value === main.code ? '' : e.target.value)}
              className="bg-gray-900 border border-gray-700 rounded px-1 py-0.5 text-[11px] max-w-[11rem] focus:outline-none focus:border-lime-500/60"
              style={{ color: maS.color }}
            >
              {series.map((s) => <option key={s.key} value={s.code} style={{ color: s.color, backgroundColor: '#111827' }}>{s.name}</option>)}
            </select>
          </label>
        )}
        {maMsg && <span className="text-amber-300">{maMsg}</span>}
      </div>
  );
  const infoBar = (
      <div className="px-4 py-2 border-b border-gray-800/70 text-[12px] flex flex-wrap items-center gap-x-4 gap-y-1 min-h-[34px]">
        <span className="font-semibold text-gray-300">{infoTitle}</span>
        {shown.map((s) => {
          let rate = null, a = null, b = null, note = '';
          if (dim) {
            const r = rangeRate(s.win, selFrom, selTo);
            rate = r.rate; a = r.first; b = r.last;
          } else if (hover) {
            const c = closeOnOrBefore(s.win, hover);
            const row = rows.find((x) => x.date === hover);
            b = c;
            rate = row && row[s.key] != null ? row[s.key] : (c && s.stat.first ? (c[1] / s.stat.first[1] - 1) * 100 : null);
            if (c && c[0] !== hover) note = ` (${fmtShort(c[0])} 종가)`;
          } else {
            rate = s.stat.rate; a = s.stat.first; b = s.stat.last;
          }
          return (
            <span key={s.key} className="flex items-center gap-1.5 tabular-nums">
              <span className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: s.color }} />
              <span className="text-gray-400 max-w-[140px] truncate">{s.name}</span>
              <span className={`font-bold ${rateCls(rate)}`}>{fmtPct(rate)}</span>
              {a && b && (
                <span className="text-gray-500 text-[11px]">
                  {fmtWatchPrice(s.market, a[1])} → {fmtWatchPrice(s.market, b[1])}{!dim && s.liveTail ? '(현재가)' : ''}
                </span>
              )}
              {!a && b && <span className="text-gray-500 text-[11px]">종가 {fmtWatchPrice(s.market, b[1])}{note}</span>}
            </span>
          );
        })}
        {/* 구간을 고르는 중에만 다음 할 일을 짧게 — 평소 사용법은 머리의 ⓘ 도움말(2026-12-16) */}
        {rows.length > 1 && (sel.anchor || dim) && (
          <span className="ml-auto text-[10px] text-gray-500 whitespace-nowrap">
            {sel.anchor ? '끝점 클릭 · Esc 취소' : '클릭 · Esc 해제'}
          </span>
        )}
      </div>
  );
  const chartBox = (
      <div ref={chartBoxRef} className="relative flex-1 min-h-[300px] px-2 py-3 select-none cursor-crosshair">
        {rows.length < 2 ? (
          <div className="h-full flex items-center justify-center text-sm text-gray-500">
            {Object.values(status).includes('loading') || !(main.code in dailyMap)
              ? '종가 이력을 불러오는 중…'
              : status[main.code] === 'fail'
                ? '종가 이력을 불러오지 못했습니다 — 위 칩에서 시장을 바꾸거나 새로고침하세요.'
                : `${periodLabel} 구간에 종가가 1개 이하입니다 — 기간을 넓혀 보세요.`}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%" minHeight={280}>
            {/* onDoubleClick은 <RechartsTooltip>이 있어야 바인딩된다(recharts tooltipEvents) — 툴팁을 빼지 말 것. */}
            <ComposedChart data={rows} onMouseDown={onDown} onMouseMove={onMove} onMouseUp={onUp} onDoubleClick={onDouble} onMouseLeave={() => setHover('')}>
              <CartesianGrid strokeDasharray="3 3" stroke="#374151" vertical={false} />
              <XAxis dataKey="date" tickFormatter={chartDateLabel} stroke="#9ca3af" tick={{ fontSize: 10 }} minTickGap={40} />
              {mode === 'pct' ? (
                <YAxis stroke="#9ca3af" tick={{ fontSize: 10 }} tickFormatter={(v) => `${Number(v).toFixed(0)}%`} width={48} domain={['auto', 'auto']} />
              ) : (
                <YAxis stroke="#9ca3af" tick={{ fontSize: 10 }} tickFormatter={(v) => fmtWatchPrice(main.market, v)} width={72} domain={['auto', 'auto']} />
              )}
              {rightS && (
                <YAxis yAxisId={RIGHT_AXIS} orientation="right" stroke="#9ca3af" tick={{ fontSize: 10 }} tickFormatter={(v) => fmtWatchPrice(rightS.market, v)} width={72} domain={['auto', 'auto']} />
              )}
              {mode === 'pct' && <ReferenceLine y={0} stroke="#6b7280" strokeDasharray="4 3" />}
              <RechartsTooltip content={() => null} cursor={{ stroke: '#e5e7eb', strokeWidth: 1 }} />
              {/* 이동평균선 — 시세 선보다 **앞**에 선언해 시세 선이 위에 그려지게(paint 순서 = 선언 순서).
                  시세 선보다 가늘게, 색은 MA_COLORS(종목 선 색과 겹치지 않는 색)만 쓴다. 대상 종목과 같은 눈금. */}
              {maLines.map((m) => (
                <Line
                  key={m.key}
                  type="monotone"
                  dataKey={mode === 'pct' ? m.key : `px:${m.key}`}
                  yAxisId={maAxis}
                  stroke={m.color}
                  strokeWidth={1.3}
                  strokeOpacity={0.95}
                  dot={false}
                  activeDot={false}
                  connectNulls
                  isAnimationActive={false}
                />
              ))}
              {shown.map((s) => (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={mode === 'pct' ? s.key : `px:${s.key}`}
                  yAxisId={s.axisId}
                  stroke={s.color}
                  strokeWidth={fs ? (s.key === fs.key ? 2.2 : 1.3) : s.i === 0 ? 2 : 1.5}
                  strokeOpacity={fs && s.key !== fs.key ? 0.35 : 1}
                  dot={false}
                  connectNulls
                  isAnimationActive={false}
                />
              ))}
              {/* 휴대폰: 고른 종목의 분석 표시 — 최대 하락 구간(빨강) · 고점(회색 점선) · 목표(하늘색, 피보나치 1.272) · 최근 저점 → 지금(파란 점선). 고점·저점 글과 점은 아래 ExtremeLayer */}
              {fa && fa.peak && fY(fa.peak[1]) != null && (
                <ReferenceArea x1={fa.peak[0]} x2={fa.trough[0]} y1={fY(fa.trough[1])} y2={fY(fa.peak[1])} yAxisId={fs.axisId} fill="#f87171" fillOpacity={0.1} stroke="#f87171" strokeOpacity={0.55} strokeDasharray="3 3" ifOverflow="hidden"
                  label={({ viewBox }) => <MarkText x={viewBox.x + 3} y={viewBox.y + viewBox.height - 4} text={`최대 하락 ${fmtPct1(fa.mdd)}`} color="#f87171" />} />
              )}
              {fa && fY(fa.high[1]) != null && (
                <ReferenceLine y={fY(fa.high[1])} yAxisId={fs.axisId} stroke="#94a3b8" strokeOpacity={0.75} strokeDasharray="1 3" ifOverflow="hidden" />
              )}
              {fa && fY(fa.target) != null && (
                <ReferenceLine y={fY(fa.target)} yAxisId={fs.axisId} stroke="#7dd3fc" strokeOpacity={0.85} strokeDasharray="5 4" ifOverflow="extendDomain"
                  label={({ viewBox }) => <MarkText x={viewBox.x + viewBox.width - 4} y={viewBox.y - 4} anchor="end" text={`목표 ${fmtPct1(fa.toTarget)}`} color="#7dd3fc" />} />
              )}
              {fa && fY(fa.low[1]) != null && fa.low[0] !== fa.cur[0] && (
                <ReferenceLine segment={[{ x: fa.low[0], y: fY(fa.low[1]) }, { x: fa.cur[0], y: fY(fa.cur[1]) }]} yAxisId={fs.axisId} stroke="#60a5fa" strokeOpacity={0.8} strokeDasharray="4 3" ifOverflow="hidden" />
              )}
              {/* 보유 매입가 점선 — 선보다 **뒤**에 선언해 태그가 시세 선 위에 보이게(paint 순서 = 선언 순서).
                  ifOverflow="extendDomain": 눈금을 넓혀 선을 넣는다 — 시세가 납작해질 만큼 먼 매입가는
                  holdingLayout이 미리 가장자리 표시로 돌려 이 목록에서 빠진다(pins[i] !== ''). */}
              {avgLines.map((l, i) => avgLayout.pins[i] === '' && (
                <ReferenceLine key={l.key} y={l.v} yAxisId={l.s.axisId} stroke={l.s.color} strokeOpacity={0.9} strokeWidth={1.2} strokeDasharray={l.dash} ifOverflow="extendDomain"
                  label={({ viewBox }) => <AvgTag viewBox={viewBox} text={avgText(l)} color={l.s.color} />} />
              ))}
              {tradeDots.map((t) => (
                <ReferenceDot key={t.key} x={t.m.date} y={t.y} yAxisId={t.s.axisId} r={9} ifOverflow="visible"
                  shape={(p) => <TradeMarkShape cx={p.cx} cy={p.cy} side={t.m.side}
                    onPick={(el) => {
                      const box = chartBoxRef.current?.getBoundingClientRect();
                      const r = el.getBoundingClientRect();
                      const q = quotes[t.s.code];   // 현재가(시세 → 없으면 구간 마지막 종가) — 매매 창의 수익률·손익
                      const now = q && Number(q.price) > 0 ? Number(q.price) : (t.s.stat.last ? t.s.stat.last[1] : 0);
                      setMarkPop({ t, x: box ? r.left + r.width / 2 - box.left : 0, y: box ? (t.m.side === 'b' ? r.bottom : r.top) - box.top : 0, now });
                    }} />} />
              ))}
              {/* 고점·저점 — 선·매입가·매매 표시보다 뒤(위에 보이게), 구간을 고르는 동안은 숨긴다 */}
              <Customized component={ExtremeLayer} marks={extMarks} tags={extTags} hide={!!dim} />
              {hoverLevels.map((h) => (
                <ReferenceLine key={`hl-${h.key}`} y={h.v} yAxisId={h.axisId} stroke={h.color} strokeOpacity={0.55} strokeWidth={1} ifOverflow="hidden"
                  label={{ value: h.text, position: h.axisId === RIGHT_AXIS ? 'right' : 'left', fill: h.color, fontSize: 10, fontWeight: 700 }} />
              ))}
              {hoverLevels.map((h) => (
                <ReferenceDot key={`hd-${h.key}`} x={hover} y={h.v} yAxisId={h.axisId} r={4} fill="#f9fafb" stroke={h.color} strokeWidth={2} ifOverflow="hidden" />
              ))}
              {/* 비선택 구간 딤 — 선보다 **뒤에** 선언해야 선 위에 덮인다(paint 순서 = 선언 순서).
                  경계 날짜에서 discard로 밴드가 사라지지 않게 ifOverflow="hidden"(수익률 차트와 같은 규약). */}
              {dim?.before && <ReferenceArea x1={dim.before.from} x2={dim.before.to} fill={CHART_SELECTION.dimFill} fillOpacity={CHART_SELECTION.dimOpacity} stroke="none" ifOverflow="hidden" />}
              {dim?.after && <ReferenceArea x1={dim.after.from} x2={dim.after.to} fill={CHART_SELECTION.dimFill} fillOpacity={CHART_SELECTION.dimOpacity} stroke="none" ifOverflow="hidden" />}
              {dim && <ReferenceArea x1={dim.start} x2={dim.end} fill={CHART_SELECTION.windowFill} fillOpacity={CHART_SELECTION.windowOpacity} stroke={CHART_SELECTION.windowStroke} strokeWidth={CHART_SELECTION.windowStrokeWidth} ifOverflow="hidden" />}
              {/* 더블클릭으로 고정한 시작점 — 딤·선택창보다 **뒤**에 그려야 위에 보인다.
                  ifOverflow="hidden" 필수(첫 날짜에 찍으면 기본값 discard가 선을 통째로 버린다 — 수익률 차트와 같은 근거). */}
              {sel.anchor && (
                <ReferenceLine
                  x={sel.anchor}
                  stroke={CHART_SELECTION.anchorStroke}
                  strokeWidth={CHART_SELECTION.anchorStrokeWidth}
                  strokeDasharray={CHART_SELECTION.anchorDash}
                  ifOverflow="hidden"
                  label={{ value: '시작', position: 'insideTopLeft', fill: CHART_SELECTION.anchorStroke, fontSize: 10 }}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        )}
        {markPop && <TradeMarkPop pop={markPop} onClose={() => setMarkPop(null)} />}
        {/* 매입가가 차트 범위 밖(눈금을 넓히면 시세 선이 납작해지는 거리) — 그 방향 가장자리에 값만 표시 */}
        {rows.length > 1 && ['top', 'bottom'].map((pin) => avgLines.some((l, i) => avgLayout.pins[i] === pin) && (
          <div key={pin} className={`absolute ${rightS ? 'right-24' : 'right-6'} ${pin === 'top' ? 'top-4' : 'bottom-12'} flex flex-col items-end gap-1 pointer-events-none`}>
            {avgLines.map((l, i) => avgLayout.pins[i] === pin && (
              <span key={l.key} className="rounded border px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums bg-[#0b1120]/90" style={{ borderColor: l.s.color, color: l.s.color }}>
                {pin === 'top' ? '▲' : '▼'} {avgText(l)}
              </span>
            ))}
          </div>
        ))}
      </div>
  );

  // ── 휴대폰 화면(시안 C — 사용자 확정 2026-12-20): 머리 · 접는 설정 한 줄 · 종목 카드(누르면 그 종목 분석) · 차트 · 아래 기간 ──
  const loadingAny = Object.values(status).includes('loading');
  const optSummary = [
    periodLabel,
    mode === 'pct' ? '수익률' : '종가',
    holdAny ? (showAvg ? `매입가 ${holdMulti ? (avgMode === 'sum' ? '통합' : '계좌별') : '켬'}` : '매입가 끔') : '',
    tradeAny ? `매매 ${showTrades ? '켬' : '끔'}` : '',
    showMa && maSel.length ? `이평선 ${[...maSel].sort((a, b) => a.n - b.n).map((m) => m.n).join('·')}일` : '이평선 끔',
  ].filter(Boolean).join(' · ');
  const cardCell = (label, v, cls) => (
    <span className="min-w-0">
      <span className="block text-[9.5px] text-gray-500">{label}</span>
      <span className={`block text-[11.5px] font-bold tabular-nums truncate ${cls}`}>{v}</span>
    </span>
  );
  const phoneView = (
    <div className="fixed inset-0 bg-[#0b1120] flex flex-col text-gray-200">
      <div className="flex items-center gap-1.5 px-2 py-2 border-b border-gray-800">
        <button onClick={() => { try { window.close(); } catch {} }} aria-label="창 닫기" className="p-1.5 text-gray-400"><X size={18} /></button>
        <span className="flex-1 min-w-0 text-[15px] font-bold text-gray-100 truncate">비교 차트</span>
        <button onClick={refreshAll} aria-label="새로고침" className="p-1.5 text-gray-400"><RefreshCw size={15} className={loadingAny ? 'animate-spin' : ''} /></button>
        {comps.length < MAX_CHART_COMPS && (
          <button
            onClick={() => setAddOpen((v) => !v)}
            aria-expanded={addOpen}
            className={`flex items-center gap-1 rounded-full border px-3 py-1 text-[12px] font-semibold ${addOpen ? 'border-sky-400/60 text-sky-300 bg-sky-500/10' : 'border-gray-600 text-gray-200'}`}
          ><Plus size={13} /> 종목</button>
        )}
      </div>
      {addOpen && comps.length < MAX_CHART_COMPS && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-gray-800">
          <CompPicker catalog={catalog} has={inChart} onPick={pickComp} onCode={addCode} onMsg={setInputMsg} />
          {inputMsg && <span className="text-[11px] text-amber-300">{inputMsg}</span>}
        </div>
      )}
      {!addOpen && inputMsg && <div className="px-3 py-1 text-[11px] text-amber-300 border-b border-gray-800">{inputMsg}</div>}
      <button
        onClick={() => setOptOpen((v) => !v)}
        aria-expanded={optOpen}
        className="flex items-center gap-1.5 px-3 py-2 border-b border-gray-800 text-left text-[12px] text-gray-400"
      >
        <span className="flex-1 min-w-0 truncate">{optSummary}</span>
        <ChevronDown size={14} className={`shrink-0 transition-transform ${optOpen ? 'rotate-180' : ''}`} />
      </button>
      {optOpen && (
        <div className="border-b border-gray-800 max-h-[45vh] overflow-y-auto">
          <div className="flex flex-wrap items-center gap-1.5 px-3 py-2">{viewCtrls}</div>
          {maBar}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 px-3 py-2">
        {series.map((s) => {
          const an = anMap[s.key];
          const on = !!fs && fs.code === s.code;
          const st = status[s.code];
          return (
            <div
              key={s.code}
              role="button"
              tabIndex={0}
              aria-pressed={on}
              onClick={() => setFocusCode(s.i === 0 ? '' : s.code)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFocusCode(s.i === 0 ? '' : s.code); } }}
              className="relative rounded-xl border bg-[#111827] px-2.5 py-2 cursor-pointer"
              style={{ borderColor: on ? s.color : '#1e293b' }}
            >
              <div className="flex items-center gap-1.5 pr-5">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                <span className="text-[12px] font-bold truncate" style={{ color: s.color }}>{s.name}</span>
                {st === 'loading' && <RefreshCw size={10} className="shrink-0 animate-spin text-gray-500" />}
              </div>
              <div className="mt-0.5 flex items-baseline justify-between gap-1">
                <span className="text-[10px] text-gray-500 truncate">{periodLabel}</span>
                <span className={`text-[15px] font-bold tabular-nums ${rateCls(s.stat.rate)}`}>{fmtPct(s.stat.rate)}</span>
              </div>
              {st === 'fail' ? (
                <div className="mt-1 flex flex-wrap items-center gap-1 text-[10.5px] text-red-400/90" onClick={(e) => e.stopPropagation()}>
                  조회 실패
                  {MARKETS.map((m) => (
                    <button key={m} onClick={() => fixMarket(s, m)} className={`rounded px-1 border ${s.market === m ? 'border-amber-500/50 text-amber-300' : 'border-gray-700 text-gray-400'}`}>{MARKET_LABEL[m]}</button>
                  ))}
                </div>
              ) : an && (
                <div className="mt-1 grid grid-cols-3 gap-1">
                  {cardCell('최대 하락', fmtPct1(an.mdd), 'text-blue-400')}
                  {cardCell('저점 대비', fmtPct1(an.fromLow), 'text-red-400')}
                  {cardCell('고점 대비', an.newHigh ? '신고가' : fmtPct1(pctFrom(an.cur[1], an.high[1])), an.newHigh ? 'text-amber-300' : 'text-gray-300')}
                </div>
              )}
              {s.i > 0 && (
                <button
                  onClick={(e) => { e.stopPropagation(); removeComp(s.code); }}
                  aria-label="비교에서 빼기"
                  className="absolute top-1 right-1 p-1 text-gray-600"
                ><X size={12} /></button>
              )}
            </div>
          );
        })}
      </div>
      {(hover || dim || sel.anchor) && infoBar}
      {chartBox}
      {view.period === CHART_CUSTOM_PERIOD && <div className="flex items-center justify-center px-3 pt-2 border-t border-gray-800">{customRange}</div>}
      <div className="flex items-center gap-1 px-2 pt-2 border-t border-gray-800" style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}>
        {CHART_PERIODS.map((pd) => (
          <button
            key={pd}
            onClick={() => pickPeriod(pd)}
            aria-label={pd === CHART_CUSTOM_PERIOD ? '기간 직접 선택' : undefined}
            className={`flex-1 inline-flex items-center justify-center rounded-md py-1.5 text-[11.5px] font-semibold ${view.period === pd ? 'bg-yellow-400 text-gray-900' : 'text-gray-400'}`}
          >{pd === CHART_CUSTOM_PERIOD ? <Calendar size={13} /> : pd}</button>
        ))}
      </div>
    </div>
  );

  if (!main.code) {
    return (
      <div className="fixed inset-0 bg-[#0b1120] flex items-center justify-center text-gray-400 text-sm">
        종목 코드가 없습니다 — 관심종목에서 미니차트를 눌러 여세요.
      </div>
    );
  }

  if (narrow) return phoneView;

  return (
    <div className="fixed inset-0 bg-[#0b1120] flex flex-col text-gray-200">
      {/* 상단 바 — 기준 종목 */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 bg-gray-900 border-b border-gray-700/50">
        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: CHART_SERIES_COLORS[0] }} />
        <span className="text-base font-bold text-gray-100 truncate max-w-[50vw]" title={mainS?.name}>{mainS?.name}</span>
        <span className="text-xs text-gray-500">{main.code} · {MARKET_LABEL[main.market] || main.market}</span>
        {mainQ && (
          <span className="text-sm tabular-nums">
            <span className="text-gray-100 font-semibold">{fmtWatchPrice(main.market, mainQ.price)}</span>
            <span className={`ml-2 text-xs ${rateCls(mainQ.changeRate)}`}>{formatChangeRate(mainQ.changeRate)}</span>
            <span className="ml-1 text-[10px] text-gray-500">전일 대비</span>
          </span>
        )}
        {mainS?.hold.length > 0 && (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs tabular-nums cursor-help" title={holdTitle(mainS)}>
            {mainS.holdShown.length > 1 && <span className="text-gray-500">보유</span>}
            {mainS.holdShown.map((h, j) => {
              const r = mainPx > 0 ? (mainPx / h.avg - 1) * 100 : null;
              return (
                <span key={j} className="flex items-center whitespace-nowrap">
                  {/* 여러 계좌면 그 계좌 점선 무늬 견본 — 차트의 어느 선이 어느 계좌인지 머리글에서 바로 짝짓는다 */}
                  {mainS.holdShown.length > 1 && (
                    <svg width={18} height={6} className="mr-1 shrink-0"><line x1={0} x2={18} y1={3} y2={3} stroke={CHART_SERIES_COLORS[0]} strokeWidth={1.5} strokeDasharray={AVG_DASHES[j % AVG_DASHES.length]} /></svg>
                  )}
                  <span className="font-semibold" style={{ color: CHART_SERIES_COLORS[0] }}>
                    {h.sum ? `통합(${h.n}계좌)` : mainS.holdShown.length > 1 ? h.acct : '보유'} {fmtQty(h.qty)}{main.market === 'fund' ? '좌' : '주'} · {h.sum ? '평균 매입가' : '매입가'} {fmtAvg(main.market, h.avg)}
                  </span>
                  {r != null && <span className={`ml-1.5 font-bold ${rateCls(r)}`}>{fmtPct(r)}</span>}
                </span>
              );
            })}
          </span>
        )}
        <button
          onClick={() => window.open(stockDetailUrl(main.market, main.code), '_blank')}
          title="종목 상세 페이지(네이버 증권·야후 등)"
          className="text-gray-500 hover:text-sky-300 p-1 rounded transition-colors"
        >
          <ExternalLink size={14} />
        </button>
        <span className="flex-1" />
        <button
          onClick={() => setShowInfo((v) => !v)}
          aria-label="도움말"
          aria-expanded={showInfo}
          title="도움말"
          className={`p-1 rounded transition-colors ${showInfo ? 'text-sky-300' : 'text-gray-500 hover:text-sky-300'}`}
        >
          <Info size={15} />
        </button>
        <button
          onClick={refreshAll}
          title="모든 종목 종가·현재가 다시 조회"
          className="flex items-center gap-1 px-2 py-1 rounded border border-gray-700 text-xs text-gray-400 hover:text-teal-300 hover:border-teal-700/60 transition-colors"
        >
          <RefreshCw size={12} className={Object.values(status).includes('loading') ? 'animate-spin' : ''} /> 새로고침
        </button>
        <button onClick={() => { try { window.close(); } catch {} }} title="창 닫기" className="text-gray-400 hover:text-white p-1 rounded transition-colors">
          <X size={15} />
        </button>
      </div>

      {/* ⓘ 도움말 — 계산 방법·구간 고르기는 눌렀을 때만(사용자 요청 2026-12-16: 쓰는 데 필요 없는 설명은 숨긴다) */}
      {showInfo && (
        <ul className="px-4 py-2 space-y-0.5 bg-gray-900/70 border-b border-gray-800 text-[11px] leading-relaxed text-gray-400 list-disc list-inside">
          <li>구간 수익률: 차트를 드래그 · 더블클릭으로 시작점 고정 후 끝점 클릭</li>
          <li>수익률: 조회 시작 후 첫 종가 = 0%</li>
          <li>종가: 같은 통화는 한 눈금 · 원화·달러가 섞이면 다른 통화는 오른쪽 눈금</li>
          <li>기간 종료일을 비우면 마지막 값 = 현재가</li>
          {holdAny && <li>점선 = 매입가 · 계좌별: 계좌마다 한 줄 · 통합: 총 투자금액 ÷ 총 수량</li>}
          {showMa && maLines.length > 0 && <li>이평선 = {maS ? maS.name : ''}의 n거래일 종가 평균</li>}
        </ul>
      )}

      {chipsBar}

      {/* 기간 · 표시 방식 */}
      <div className="flex flex-wrap items-center gap-1.5 px-4 py-2 border-b border-gray-800/70">
        {periodBtns}
        <span className="flex-1" />
        {viewCtrls}
      </div>

      {maBar}

      {infoBar}

      {chartBox}
    </div>
  );
}

export default function StockChartWindow() {
  return (
    <ErrorBoundary label="종목 차트">
      <StockChartPage />
    </ErrorBoundary>
  );
}
