import { codeCandsFrom, jsonFromBytes, rankCodeSuggestions, mergeCodeSuggestions, suggestQueries, type CodeCand, type CodeSugg } from './holdingsPhoto';
import { fundFeedCode, fundFeedRows, fundFeedWant, feedSlice, feedLatest } from './fundFeed';
import { stockSearchQueries, stockCandsFromAc, plainStockCands, type StockCand } from './stockSearch';

// ── 해외주식 히스토리: 서버사이드 Edge Function 경유 (Naver worldstock → Yahoo Finance) ──
export const fetchUsStockHistory = async (
  code: string,
  fromDate?: string
): Promise<{ data: Record<string, number>; source: string } | null> => {
  try {
    const params = new URLSearchParams({ key: 'worldstock', code });
    if (fromDate) params.set('start', fromDate.replace(/-/g, ''));
    const res = await fetch(`/api/history?${params}`, {
      signal: AbortSignal.timeout(90000), // 청크 다중 수집 시 최대 90초
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
};

// ── KIS 종목 히스토리: 서버사이드 Edge Function 경유 ─────────────────────
// (인증 정보는 서버 env에만 보관 — 브라우저 번들에 미포함)

// 국내 종목코드 정규화 — 영문이 섞인 최신 ETF 코드(0190C0 등)는 대문자가 정본이다.
// ⚠️ 소문자로 요청하면 KIS·네이버가 0건을 반환해 /api/stock-history가 404로 응답하고,
//    그 종목은 실제종가 창구를 전부 놓친 채 fchart(수정종가)로만 채워진다.
//    실측: 0190C0은 KIS 성공(57건)인데 0190c0은 KIS·trend 모두 404 → fchart 폴백.
// 캐시 키는 호출부(item.code)가 정하므로 여기서 대문자로 바꿔도 조회 경로는 영향받지 않는다.
const normalizeKrCode = (code: string) => (code || '').trim().toUpperCase();

// KST 오늘(YYYYMMDD) — 엣지 캐시 키 회전용(아래 asOf).
const kstDateCompact = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, '');

// 서버 응답 형식 세대 — 캐시 키에만 쓴다(서버는 모르는 파라미터라 무시). 2 = KIS 100건 상한 페이지 넘김 서버.
// ⚠️ 서버 수집 방식을 바꿔 과거 응답을 믿을 수 없게 되면 이 값을 올려 엣지 캐시를 비켜 간다.
const KIS_HISTORY_CACHE_GEN = '2';

export const fetchKISStockHistory = async (
  code: string,
  fromYear: number = 2000
): Promise<{ data: Record<string, number>; source: string; partial?: boolean; paged?: boolean } | null> => {
  try {
    // asOf: 서버 라우트는 모르는 파라미터라 무시하지만 **엣지 캐시 키가 하루 단위로 회전**한다 — 같은 날 재요청은
    // 캐시 히트, 다음 날은 새 응답. 이게 없으면 24h 캐시가 전날의 '당일 장중 행'을 다음 날 아침에 다시 돌려준다.
    // gen: 페이지 넘김 이전 서버의 응답(2년 구간마다 앞쪽 누락)이 같은 날 캐시에서 돌아오지 않게 한다.
    const params = new URLSearchParams({ code: normalizeKrCode(code), fromYear: String(fromYear), asOf: kstDateCompact(), gen: KIS_HISTORY_CACHE_GEN });
    const res = await fetch(`/api/stock-history?${params}`, {
      // 서버 maxDuration: 60s와 일치. 동시성 제한(4)로 KIS rate limit 폭주 방지 + 청크별 재시도.
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
};

// ── Naver 국내 종목 실제 종가 이력 (수정주가 미반영, trend API) ──────────────
export const fetchNaverDomesticHistory = async (
  code: string,
  fromDate?: string
): Promise<{ data: Record<string, number>; source: string } | null> => {
  try {
    const params = new URLSearchParams({ key: 'domestic', code: normalizeKrCode(code) });
    if (fromDate) params.set('start', fromDate.replace(/-/g, ''));
    const res = await fetch(`/api/history?${params}`, {
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (!json.data || Object.keys(json.data).length < 3) return null;
    return { data: json.data, source: json.source };
  } catch {
    return null;
  }
};

// ── Naver fchart 종목 히스토리: 서버사이드 경유 (CORS 프록시 불필요) ────────
export const fetchNaverStockHistory = async (
  code: string,
  count: number = 2000
): Promise<{ data: Record<string, number>; source: string } | null> => {
  try {
    const params = new URLSearchParams({ key: 'stock', code: normalizeKrCode(code), count: String(count) });
    const res = await fetch(`/api/history?${params}`, {
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text || text.length < 100) return null;

    const result: Record<string, number> = {};
    const lines = text.split('<item data="');
    for (let i = 1; i < lines.length; i++) {
      const raw   = lines[i].split('"')[0];
      const parts = raw.split('|');
      if (parts.length >= 5) {
        const d     = parts[0];
        const close = parseInt(parts[4], 10);
        if (d.length === 8 && !isNaN(close) && close > 0) {
          result[`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`] = close;
        }
      }
    }
    if (Object.keys(result).length > 10) return { data: result, source: 'naver-fchart' };
  } catch {
    // fall through
  }
  return null;
};
// ─────────────────────────────────────────────────────────────────────────────

export const fetchIndexData = async (symbol: string, startDate?: string) => {
  const yahooQuery = startDate
    ? `period1=${Math.floor(new Date(startDate).getTime() / 1000)}&period2=${Math.floor(Date.now() / 1000)}&interval=1d`
    : `range=2y&interval=1d`;
  const targetUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?${yahooQuery}`;
  const proxies = [
    { url: `/api/proxy?url=${encodeURIComponent(targetUrl)}`, name: 'server' },
    { url: `https://corsproxy.io/?url=${encodeURIComponent(targetUrl)}`, name: 'corsproxy.io' },
    { url: `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`, name: 'allorigins' },
    { url: `https://api.codetabs.com/v1/proxy?quest=${targetUrl}`, name: 'codetabs' }
  ];
  for (const proxy of proxies) {
    try {
      const res = await fetch(proxy.url);
      if (!res.ok) continue;
      const json = await res.json();
      const result: Record<string, number> = {};
      if (json.chart?.result?.[0]) {
        const timestamps: number[] = json.chart.result[0].timestamp;
        const closePrices: (number | null)[] = json.chart.result[0].indicators.quote[0].close;
        if (timestamps && closePrices) {
          timestamps.forEach((ts: number, idx: number) => {
            const dateStr = new Date(ts * 1000).toISOString().split('T')[0];
            if (closePrices[idx] !== null) result[dateStr] = closePrices[idx] as number;
          });
        }
        if (Object.keys(result).length > 0) return { data: result, source: `Yahoo(${proxy.name})` };
      }
    } catch (e) {}
  }
  return null;
};

export const fetchStockInfo = async (code: string) => {
  if (!code || code.length < 5) return null;
  const targetUrl = `https://m.stock.naver.com/api/stock/${code}/basic`;
  const proxies = [
    `/api/proxy?url=${encodeURIComponent(targetUrl)}`,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
    `https://api.codetabs.com/v1/proxy?quest=${targetUrl}`
  ];
  for (const proxy of proxies) {
    try {
      const res = await fetch(proxy, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const data = await res.json();
      if (data?.stockName) {
        return { name: data.stockName, price: parseInt(data.closePrice.replace(/,/g, '')), changeRate: parseFloat(data.fluctuationsRatio) };
      }
    } catch (e) { continue; }
  }
  return null;
};

// 국내 종목 이름 → 코드 후보(사진으로 넣은 새 종목의 코드 찾기). 네이버 자동완성 두 곳 → 그래도 없으면 ETF 전체 목록.
// 답의 모양은 codeCandsFrom이 넓게 읽고, 고른 코드는 부르는 쪽이 fetchStockInfo의 공식 이름으로 다시 확인한다.
let _etfList: Promise<unknown> | null = null;
const proxyJson = async (url: string): Promise<unknown> => {
  try {
    const res = await fetch(`/api/proxy?url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(9000) });
    if (!res.ok) return null;
    return jsonFromBytes(await res.arrayBuffer());
  } catch { return null; }
};
export const searchKrStockCodes = async (query: string): Promise<{ reached: boolean; cands: CodeCand[] }> => {
  const q = String(query || '').trim().slice(0, 40);
  if (!q) return { reached: true, cands: [] };
  let reached = false;
  const sources = [
    `https://ac.stock.naver.com/ac?q=${encodeURIComponent(q)}&target=stock,index,marketindicator`,
    `https://m.stock.naver.com/front-api/search/autoComplete?query=${encodeURIComponent(q)}&target=stock`,
  ];
  for (const url of sources) {
    const json = await proxyJson(url);
    if (json == null) continue;
    reached = true;
    const cands = codeCandsFrom(json, q);
    if (cands.length) return { reached, cands };
  }
  const etf = await etfListJson();
  if (etf != null) {
    reached = true;
    const cands = codeCandsFrom(etf, q);
    if (cands.length) return { reached, cands };
  }
  return { reached, cands: [] };
};
const etfListJson = (): Promise<unknown> => {
  if (!_etfList) {
    _etfList = proxyJson('https://finance.naver.com/api/sise/etfItemList.nhn?etfType=0&targetColumn=market_sum&sortOrder=desc');
    _etfList.then(j => { if (j == null) _etfList = null; });
  }
  return _etfList;
};
// 이름이 비슷한 종목 추천(사진 맞추기 「골라 주세요」·표의 노란 코드 칸, 사용자 요청 2026-11-27) — 자동완성(검색어 몇 개) + ETF 전체 목록에서
// 이름이 비슷한 순(같은 이름이 맨 위). 고르는 것은 사용자다 — 여기서는 순서만 매긴다.
export const suggestKrStockCodes = async (photo: string): Promise<{ reached: boolean; list: CodeSugg[] }> => {
  const qs = suggestQueries(photo);
  if (!qs.length) return { reached: true, list: [] };
  let reached = false;
  const lists: CodeSugg[][] = [];
  for (const q of qs) {
    const json = await proxyJson(`https://ac.stock.naver.com/ac?q=${encodeURIComponent(q)}&target=stock,index,marketindicator`);
    if (json == null) continue;
    reached = true;
    lists.push(rankCodeSuggestions(photo, codeCandsFrom(json), 'search', 8, 0.3));
    if (lists.some(l => l.some(x => x.exact))) break;
  }
  const etf = await etfListJson();
  if (etf != null) { reached = true; lists.push(rankCodeSuggestions(photo, codeCandsFrom(etf, undefined, 3000), 'search', 8, 0.3)); }
  return { reached, list: mergeCodeSuggestions(lists, 8) };
};

// 종목 이름 찾기(사용자 요청 2026-12-15 — 「미국 배당」처럼 몇 글자만 쳐도 이름이 비슷한 종목 목록) — 화면은 components/StockSuggest.
// ① 국내 ETF 전체 목록(한 번 받아 메모리에 — 기기 저장소 금지) ② 네이버 증권 자동완성(국내 + 미국, 친 그대로·띄어쓰기 없이·상표 영문으로 많아야 3번).
// 순위는 stockSearch.rankStockHits 한 곳. /api/proxy 만 쓴다(로그인 토큰은 apiAuth 가 싣는다).
let _etfCands: Promise<StockCand[] | null> | null = null;
export const krEtfCandidates = (): Promise<StockCand[] | null> => {
  if (!_etfCands) {
    _etfCands = etfListJson().then(j => (j == null ? null : plainStockCands(codeCandsFrom(j, undefined, 4000), 'ETF')));
    _etfCands.then(x => { if (!x || !x.length) _etfCands = null; });
  }
  return _etfCands;
};
export const searchStockSuggest = async (query: string): Promise<{ reached: boolean; cands: StockCand[] }> => {
  const qs = stockSearchQueries(query);
  if (!qs.length) return { reached: true, cands: [] };
  const answers = await Promise.all(qs.map(q => proxyJson(`https://ac.stock.naver.com/ac?q=${encodeURIComponent(q)}&target=stock,index,marketindicator`)));
  let reached = false;
  const cands: StockCand[] = [];
  for (const json of answers) {
    if (json == null) continue;
    reached = true;
    cands.push(...stockCandsFromAc(json));
  }
  return { reached, cands };
};

// 해외(미국) 주식/ETF 현재가 조회: 서버사이드 라우트 1순위 → 클라이언트 사이드 fallback
export const fetchUsStockInfo = async (ticker: string): Promise<{ name: string; price: number; changeRate: number } | null> => {
  if (!ticker || ticker.trim().length < 1) return null;
  const upper = ticker.trim().toUpperCase();

  // 1순위: 서버사이드 /api/us-stock-price (Yahoo → KIS → Naver 내부 처리, CORS 없음)
  try {
    const params = new URLSearchParams({ ticker: upper });
    const res = await fetch(`/api/us-stock-price?${params}`, { signal: AbortSignal.timeout(15000) });
    if (res.ok) {
      const data = await res.json();
      if (data?.price > 0) {
        return { name: data.name || upper, price: data.price, changeRate: data.changeRate ?? 0 };
      }
    }
  } catch { /* fall through */ }

  // 2순위: 클라이언트 사이드 Naver polling (서버 라우트 불가 시 fallback)
  const mkNaverProxies = (url: string) => [
    `/api/proxy?url=${encodeURIComponent(url)}`,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
    `https://api.codetabs.com/v1/proxy?quest=${url}`,
  ];
  const hasExchangeSuffix = /\.[A-Z]{1,2}$/.test(upper);
  const baseTicker = hasExchangeSuffix ? upper.split('.')[0] : upper;
  const naverCodes = hasExchangeSuffix
    ? [upper, ...['O','K','N','P','Q'].filter(s => !upper.endsWith(`.${s}`)).map(s => `${baseTicker}.${s}`)]
    : [`${upper}.O`, `${upper}.K`, `${upper}.N`, `${upper}.P`, `${upper}.Q`, upper];

  for (const code of naverCodes) {
    const pollingUrl = `https://polling.finance.naver.com/api/realtime/worldstock/stock/${code}`;
    for (const proxy of mkNaverProxies(pollingUrl)) {
      try {
        const res = await fetch(proxy, { signal: AbortSignal.timeout(6000) });
        if (!res.ok) continue;
        const json = await res.json();
        const datas = json?.datas;
        if (!Array.isArray(datas) || datas.length === 0) continue;
        const d = datas[0];
        const rawName = d?.stockName;
        if (!rawName) continue;
        const rawPrice = String(d.closePrice ?? '0').replace(/,/g, '');
        const price = parseFloat(rawPrice);
        if (price > 0) {
          return { name: rawName, price, changeRate: parseFloat(String(d.fluctuationsRatio ?? '0')) };
        }
      } catch { continue; }
    }
  }

  // 3순위: Yahoo Finance 클라이언트 사이드 (최종 fallback)
  const yahooTicker = upper.includes('.') ? upper.split('.')[0] : upper;
  const yahooUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${yahooTicker}?range=1d&interval=1d`;
  const yahooProxies = [
    `/api/proxy?url=${encodeURIComponent(yahooUrl)}`,
    `https://corsproxy.io/?url=${encodeURIComponent(yahooUrl)}`,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(yahooUrl)}`,
    `https://api.codetabs.com/v1/proxy?quest=${yahooUrl}`,
  ];
  for (const proxy of yahooProxies) {
    try {
      const res = await fetch(proxy, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const json = await res.json();
      if (json.chart?.result?.[0]) {
        const meta = json.chart.result[0].meta;
        const closes: (number | null)[] = json.chart.result[0].indicators?.quote?.[0]?.close ?? [];
        const price = (closes as (number | null)[]).filter(p => p !== null).pop() ?? meta?.regularMarketPrice;
        if (price && price > 0) {
          const prev = meta?.chartPreviousClose || meta?.previousClose;
          const changeRate = prev && prev > 0 ? ((price - prev) / prev) * 100 : (meta?.regularMarketChangePercent ?? 0);
          return { name: meta?.shortName || meta?.symbol || yahooTicker, price, changeRate };
        }
      }
    } catch { continue; }
  }

  return null;
};

// ── funetf.co.kr 펀드 기준가 조회 ─────────────────────────────────────────
// 펀드 기준가 전용 서울(icn1) 중계 — 미래에셋·funetf가 해외 서버(/api/proxy의 싱가포르)를 막는다(2026-10-28~).
// ⚠️ 이 경로를 /api/proxy보다 **앞에** 둘 것 — 뒤로 보내면 막힌 경로에서 시간만 쓰고 펀드 기준가가 다시 멈춘다(api/fund-proxy.ts).
const fundProxyUrl = (u: string) => `/api/fund-proxy?url=${encodeURIComponent(u)}`;
// 펀드 기준가 우편함 — 위 직접 조회(직접 · 서울 중계 · /api/proxy)가 모두 막히면 맥미니 크롬 예약 작업이 넣어 둔 기준가를 쓴다
// (src/fundFeed.ts · api/_fundFeed.ts). ⚠️ 이 대체 길을 빼지 말 것 — 막힌 동안 펀드 기준가가 다시 멈춘다(verify:fund-feed).
const kstTodayIso = () => new Date(Date.now() + 9 * 3600000).toISOString().split('T')[0];

export const fetchFundInfo = async (code: string): Promise<{ name: string; price: number; changeRate: number } | null> => {
  if (!code || code.trim().length < 8) return null;
  const c = code.trim().toUpperCase();

  const targetUrl = `https://www.funetf.co.kr/product/fund/view/${c}`;
  const proxies = [
    fundProxyUrl(targetUrl),
    `/api/proxy?url=${encodeURIComponent(targetUrl)}`,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
    `https://corsproxy.io/?url=${encodeURIComponent(targetUrl)}`,
    `https://api.codetabs.com/v1/proxy?quest=${targetUrl}`,
  ];

  for (const proxy of proxies) {
    try {
      const res = await fetch(proxy, { signal: AbortSignal.timeout(12000) });
      if (!res.ok) continue;
      const html = await res.text();
      if (!html || html.length < 500) continue;

      // Next.js __NEXT_DATA__ 내장 JSON 파싱 시도
      const nextDataMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
      if (nextDataMatch) {
        try {
          const nd = JSON.parse(nextDataMatch[1]);
          const pp = nd?.props?.pageProps;
          if (pp) {
            const rawPrice = pp.nav ?? pp.price ?? pp.basicPrice ?? pp.fundInfo?.nav ?? pp.fundInfo?.price;
            const rawName  = pp.fundName ?? pp.name ?? pp.fundInfo?.fundName ?? pp.fundInfo?.name;
            const rawRate  = pp.changeRate ?? pp.changeRatio ?? pp.fundInfo?.changeRate;
            if (rawPrice && rawName) {
              const price = parseFloat(String(rawPrice).replace(/,/g, ''));
              if (price > 0) return { name: String(rawName), price, changeRate: parseFloat(String(rawRate ?? 0)) };
            }
          }
        } catch { /* HTML 파싱으로 폴백 */ }
      }

      // HTML 파싱 폴백 — 태그 제거 후 텍스트 패턴 매칭
      const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/);
      let name = titleMatch ? titleMatch[1].split('|')[0].split('-')[0].split('·')[0].trim() : '';

      const stripped = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

      let price = 0;
      for (const [pat, src] of [
        [/기준가.{0,80}?([\d]{1,4}(?:,[\d]{3})*\.\d{2})/, stripped],
        [/기준가격.{0,80}?([\d]{1,4}(?:,[\d]{3})*\.\d{2})/, stripped],
        [/"nav"\s*:\s*"?([0-9.]+)"?/, html],
        [/"price"\s*:\s*"?([0-9.]+)"?/, html],
      ] as Array<[RegExp, string]>) {
        const m = src.match(pat);
        if (m) {
          const v = parseFloat(m[1].replace(/,/g, ''));
          if (v > 100) { price = v; break; }
        }
      }

      // 방향 문자(▼/▲) + 변화금액 + (백분율%) 패턴: funetf 형식 "▼ 6.67 (0.40%)"
      let changeRate = 0;
      const dirMatch = stripped.match(/([▼▲])\s*[\d,]+(?:\.\d+)?\s*\(\s*([\d.]+)\s*%?\)/);
      if (dirMatch) {
        changeRate = (dirMatch[1] === '▼' ? -1 : 1) * parseFloat(dirMatch[2]);
      } else {
        for (const pat of [
          /"changeRate"\s*:\s*"?([+\-]?[0-9.]+)"?/,
          /"changeRatio"\s*:\s*"?([+\-]?[0-9.]+)"?/,
        ]) {
          const m = html.match(pat);
          if (m) { changeRate = parseFloat(m[1]); break; }
        }
      }

      if (price > 0) return { name: name || c, price, changeRate };
    } catch { continue; }
  }
  // 우편함 — 최신 2거래일로 등락률
  const fc = fundFeedCode(c, false);
  const latest = feedLatest(await fundFeedRows(fc), kstTodayIso());
  if (latest.length) {
    fundFeedWant(fc, latest[0].date);
    const prev = latest[1]?.price || 0;
    return { name: c, price: latest[0].price, changeRate: prev > 0 ? +(((latest[0].price - prev) / prev) * 100).toFixed(2) : 0 };
  }
  fundFeedWant(fc, new Date(Date.now() - 30 * 86400000).toISOString().split('T')[0]);
  return null;
};

// ── funetf.co.kr 펀드 기준가 이력 조회 ──────────────────────────────────────
export const fetchFundNavHistory = async (
  code: string,
  startDate: string, // YYYY-MM-DD
  endDate: string    // YYYY-MM-DD
): Promise<Record<string, number> | null> => {
  if (!code || code.trim().length < 8) return null;
  const c = code.trim().toUpperCase();
  const today = endDate.replace(/-/g, '');
  const start = startDate.replace(/-/g, '');
  const end = endDate.replace(/-/g, '');
  const apiUrl = `https://www.funetf.co.kr/api/public/product/view/fundnav?gijunYmd=${today}&wGijunYmd=${today}&fundCd=${c}&schNavTerm=A&schNavStDt=${start}&schNavEdDt=${end}&schCtenDvsn=MK_VIEW`;
  const proxies = [
    apiUrl,
    fundProxyUrl(apiUrl),
    `/api/proxy?url=${encodeURIComponent(apiUrl)}`,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(apiUrl)}`,
    `https://corsproxy.io/?url=${encodeURIComponent(apiUrl)}`,
  ];
  for (const url of proxies) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
      if (!res.ok) continue;
      const data = await res.json();
      const list =
        data?.fundNavListInfo?.list ??
        data?.fundNavList ??
        data?.navList ??
        data?.list ??
        (Array.isArray(data) ? data : null);
      if (!Array.isArray(list) || list.length === 0) continue;
      const result: Record<string, number> = {};
      for (const item of list) {
        const dateRaw = item.gijunYmd ?? item.date ?? item.dt ?? item.ymd;
        // funetf 응답 필드: gijunGa(기준가) / ugijunGa(수정기준가). 라이브
        // fetchFundInfo가 기준가를 쓰므로 gijunGa 우선, 그다음 폴백.
        const priceRaw = item.gijunGa ?? item.ugijunGa ?? item.nav ?? item.basicNav ?? item.fundNav ?? item.basicPrice ?? item.price;
        if (!dateRaw || !priceRaw) continue;
        const d = String(dateRaw).replace(/-/g, '');
        if (d.length !== 8) continue;
        const dateStr = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
        const price = parseFloat(String(priceRaw).replace(/,/g, ''));
        if (price > 0) result[dateStr] = price;
      }
      if (Object.keys(result).length > 0) return result;
    } catch { continue; }
  }
  // 우편함 — 막힌 동안 맥미니 크롬 예약 작업이 넣어 둔 기준가(이 구간만)
  const fc = fundFeedCode(c, false);
  fundFeedWant(fc, startDate);
  return feedSlice(await fundFeedRows(fc), startDate, endDate);
};

// ── 미래에셋 기준가 HTML 파싱 헬퍼 ──────────────────────────────────────────
function parseMiraeBasePricesHtml(html: string): Array<{ date: string; price: number }> {
  const results: Array<{ date: string; price: number }> = [];
  const tbodyMatch = html.match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/i);
  const content = tbodyMatch ? tbodyMatch[1] : html;
  const rows = [...content.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  for (const row of rows) {
    const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)];
    if (cells.length < 2) continue;
    const getText = (s: string) => s.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
    const dateRaw = getText(cells[0][1]);
    const priceRaw = getText(cells[1][1]);
    const dm = dateRaw.match(/(\d{4})[.\-\/](\d{2})[.\-\/](\d{2})/);
    if (!dm) continue;
    const date = `${dm[1]}-${dm[2]}-${dm[3]}`;
    const price = parseFloat(priceRaw.replace(/,/g, ''));
    if (price > 0) results.push({ date, price });
  }
  return results;
}

function parseMiraeTotalPages(html: string): number {
  const patterns = [/pageNo=(\d+)/g, /doPage\((\d+)\)/g, /goPage\((\d+)\)/g, /fnPage\((\d+)\)/g];
  let maxPage = 1;
  for (const pat of patterns) {
    for (const m of html.matchAll(pat)) maxPage = Math.max(maxPage, parseInt(m[1]));
  }
  return maxPage;
}

// ── 미래에셋 펀드 기준가 조회 (현재가 + 등락액) ────────────────────────────
export const fetchMiraeFundInfo = async (rawCode: string): Promise<{ name: string; price: number; changeRate: number; changeAmount: number; navDate: string; prevNavDate?: string; prevNavPrice?: number } | null> => {
  const code = rawCode.replace(/^MA:/i, '').toUpperCase();
  const today = new Date().toISOString().split('T')[0];
  const twoWeeksAgo = new Date(Date.now() - 14 * 86400000).toISOString().split('T')[0];
  const priceUrl = `https://investments.miraeasset.com/magi/fund/basePrices/list.do?fundGb=2&fundCd=${code}&startDate=${twoWeeksAgo}&endDate=${today}&pageNo=1&_=${Date.now()}`;
  const viewUrl = `https://investments.miraeasset.com/magi/fund/view.do?fundGb=2&fundCd=${code}`;

  let name = '';
  let viewPagePrice = 0;
  // 펀드명: JSON API → view 페이지 title 순으로 시도
  const infoUrl = `https://investments.miraeasset.com/magi/fund/getBasicInfo.do?fundCd=${code}&fundGb=2&_=${Date.now()}`;
  for (const infoProxy of [infoUrl, fundProxyUrl(infoUrl), `/api/proxy?url=${encodeURIComponent(infoUrl)}`]) {
    try {
      const res = await fetch(infoProxy, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) continue;
      const text = await res.text();
      if (!text || text.length < 5) continue;
      const json = JSON.parse(text);
      const n = json.fundName ?? json.fund_name ?? json.name ?? json.data?.fundName ?? json.result?.fundName;
      if (n && String(n).length > 3) { name = String(n).trim(); break; }
    } catch { continue; }
  }
  // view 페이지: 이름 폴백 + 현재가 파싱 (basePrices API보다 빠르게 반영됨)
  for (const proxy of [viewUrl, fundProxyUrl(viewUrl), `/api/proxy?url=${encodeURIComponent(viewUrl)}`, `https://api.allorigins.win/raw?url=${encodeURIComponent(viewUrl)}`]) {
    try {
      const res = await fetch(proxy, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const html = await res.text();
      if (!html || html.length < 200) continue;
      if (!name) {
        const tm = html.match(/<title[^>]*>([^<]+)<\/title>/i);
        if (tm) {
          const t = tm[1].split('|')[0].split('::')[0].split('-')[0].trim();
          if (t.length > 3 && !/^미래에셋(자산운용)?$/.test(t)) name = t;
        }
      }
      // HTML 태그 제거 후 텍스트 패턴 매칭 (태그가 숫자와 "원" 사이에 있는 구조 대응)
      // generic "X.XX 원" 매칭은 view 페이지의 무관한 숫자(다른 펀드 기준가·운용보수·만기평가액 등)를
      // 잡아낼 위험이 커서 제거. "기준가" 앵커가 있는 패턴 + JSON 키만 신뢰.
      const stripped = html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
      const textPats: Array<[RegExp, string]> = [
        [/기준가.{0,120}?([\d,]+\.\d{2})\s*원/, stripped],
        [/"nav"\s*:\s*"?([\d.]+)"?/, html],
        [/"basicPrice"\s*:\s*"?([\d.]+)"?/, html],
        [/"standardPrice"\s*:\s*"?([\d.]+)"?/, html],
      ];
      for (const [pat, src] of textPats) {
        const m = src.match(pat);
        if (m) {
          const v = parseFloat(m[1].replace(/,/g, ''));
          if (v > 100) { viewPagePrice = v; break; }
        }
      }
      break;
    } catch { continue; }
  }

  // 기준가: basePrices list 에서 최신 2행 파싱 → 등락액 계산
  for (const proxy of [priceUrl, fundProxyUrl(priceUrl), `/api/proxy?url=${encodeURIComponent(priceUrl)}`, `https://api.allorigins.win/raw?url=${encodeURIComponent(priceUrl)}`, `https://corsproxy.io/?url=${encodeURIComponent(priceUrl)}`]) {
    try {
      const res = await fetch(proxy, { signal: AbortSignal.timeout(12000) });
      if (!res.ok) continue;
      const html = await res.text();
      if (!html || html.length < 100) continue;
      const rows = parseMiraeBasePricesHtml(html);
      if (rows.length === 0) continue;
      rows.sort((a, b) => b.date.localeCompare(a.date)); // 날짜 내림차순 정렬
      // view URL에서 이름을 못 가져온 경우 basePrices HTML에서 재시도
      if (!name) {
        const tm = html.match(/<title[^>]*>([^<]+)<\/title>/i);
        if (tm) {
          const t = tm[1].split('|')[0].split('::')[0].trim();
          if (t.length > 5 && !/^미래에셋(자산운용)?$/.test(t) && !t.toLowerCase().includes('error')) name = t;
        }
        if (!name) {
          const h1 = html.match(/<h[123][^>]*>([\s\S]*?)<\/h[123]>/i);
          if (h1) {
            const t = h1[1].replace(/<[^>]+>/g, '').trim();
            if (t.length > 5) name = t;
          }
        }
      }
      // basePrices 최신 날짜가 오늘이 아닌 경우 view 페이지 가격 우선 사용 (장중 빠른 반영용).
      // 단 view 페이지 정규식이 무관한 숫자를 잡아낼 위험이 있어, basePrices 최신값 대비
      // ±10% 이내일 때만 신뢰. 토·일·휴장일에는 어차피 폴백이 발동하지 않도록 sanity 게이트 역할도 함.
      const baseLatest = rows[0].price;
      const viewPriceTrustworthy =
        viewPagePrice > 0 && baseLatest > 0 &&
        Math.abs(viewPagePrice - baseLatest) / baseLatest < 0.1;
      if (rows[0].date < today && viewPriceTrustworthy) {
        const changeAmt = +(viewPagePrice - rows[0].price).toFixed(2);
        const changeRt = rows[0].price > 0 ? +((changeAmt / rows[0].price) * 100).toFixed(2) : 0;
        return { name, price: viewPagePrice, changeRate: changeRt, changeAmount: changeAmt, navDate: today, prevNavDate: rows[0].date, prevNavPrice: rows[0].price };
      }
      const price = rows[0].price;
      const navDate = rows[0].date;
      const changeAmount = rows.length > 1 ? +(rows[0].price - rows[1].price).toFixed(2) : 0;
      const changeRate = (rows.length > 1 && rows[1].price > 0) ? +((changeAmount / rows[1].price) * 100).toFixed(2) : 0;
      const prevNavDate = rows.length > 1 ? rows[1].date : undefined;
      const prevNavPrice = rows.length > 1 ? rows[1].price : undefined;
      return { name, price, changeRate, changeAmount, navDate, prevNavDate, prevNavPrice };
    } catch { continue; }
  }
  // 우편함 — 최신 2거래일(이름은 비워 둔다: 부르는 쪽이 기존 이름을 지킨다 — name: d.name || p.name)
  const fc = fundFeedCode(code, true);
  const latest = feedLatest(await fundFeedRows(fc), kstTodayIso());
  if (latest.length) {
    fundFeedWant(fc, latest[0].date);
    const [a, b] = latest;
    const changeAmount = b ? +(a.price - b.price).toFixed(2) : 0;
    const changeRate = b && b.price > 0 ? +((changeAmount / b.price) * 100).toFixed(2) : 0;
    return { name, price: a.price, changeRate, changeAmount, navDate: a.date, prevNavDate: b?.date, prevNavPrice: b?.price };
  }
  fundFeedWant(fc, twoWeeksAgo);
  return null;
};

// ── 미래에셋 펀드 기준가 이력 조회 (페이지네이션 전체 수집) ──────────────────
export const fetchMiraeFundNavHistory = async (
  rawCode: string,
  startDate: string,
  endDate: string,
): Promise<Record<string, number> | null> => {
  const code = rawCode.replace(/^MA:/i, '').toUpperCase();
  const makeUrl = (page: number) =>
    `https://investments.miraeasset.com/magi/fund/basePrices/list.do?fundGb=2&fundCd=${code}&startDate=${startDate}&endDate=${endDate}&pageNo=${page}&_=${Date.now()}`;

  const fetchPage = async (page: number): Promise<string | null> => {
    const url = makeUrl(page);
    for (const proxy of [url, fundProxyUrl(url), `/api/proxy?url=${encodeURIComponent(url)}`]) {
      try {
        const res = await fetch(proxy, { signal: AbortSignal.timeout(12000) });
        if (!res.ok) continue;
        const html = await res.text();
        if (html && html.length > 100) return html;
      } catch { continue; }
    }
    return null;
  };

  const firstHtml = await fetchPage(1);
  if (!firstHtml) {
    // 우편함 — 막힌 동안 맥미니 크롬 예약 작업이 넣어 둔 기준가(이 구간만). 목록에 올려 다음 실행이 이 구간을 읽게 한다.
    const fc = fundFeedCode(code, true);
    fundFeedWant(fc, startDate);
    return feedSlice(await fundFeedRows(fc), startDate, endDate);
  }

  const totalPages = parseMiraeTotalPages(firstHtml);
  const result: Record<string, number> = {};
  for (const { date, price } of parseMiraeBasePricesHtml(firstHtml)) result[date] = price;

  if (totalPages > 1) {
    const BATCH = 10;
    for (let bStart = 2; bStart <= totalPages; bStart += BATCH) {
      const pages = Array.from({ length: Math.min(BATCH, totalPages - bStart + 1) }, (_, i) => bStart + i);
      const htmls = await Promise.all(pages.map(p => fetchPage(p)));
      for (const html of htmls) {
        if (!html) continue;
        for (const { date, price } of parseMiraeBasePricesHtml(html)) result[date] = price;
      }
    }
  }

  return Object.keys(result).length > 0 ? result : null;
};

export const fetchDividendHistory = async (code: string): Promise<{
  totalCount: number;
  result: Array<{ dividendAmount: number; exDividendAt: string; dividendYield: number }>;
} | null> => {
  if (!code || !/^[A-Z0-9]{5,6}$/i.test(code)) return null;
  const targetUrls = [
    `https://m.stock.naver.com/api/etf/${code}/dividend/history?page=1&pageSize=100&firstPageSize=100`,
    `https://m.stock.naver.com/api/domestic/stock/${code}/dividend/history?page=1&pageSize=100&firstPageSize=100`,
    `https://m.stock.naver.com/api/dividend/history?itemCode=${code}&page=1&pageSize=100`,
  ];
  const proxyFns = [
    (u: string) => `/api/proxy?url=${encodeURIComponent(u)}`,
    (u: string) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
    (u: string) => `https://api.codetabs.com/v1/proxy?quest=${u}`,
  ];
  for (const targetUrl of targetUrls) {
    for (const makeProxy of proxyFns) {
      try {
        const res = await fetch(makeProxy(targetUrl), { signal: AbortSignal.timeout(8000) });
        if (!res.ok) continue;
        const data = await res.json();
        if (data?.result && Array.isArray(data.result) && data.result.length > 0) return data;
      } catch { continue; }
    }
  }
  return null;
};

export const fetchYahooDividendHistory = async (ticker: string): Promise<{
  amounts: { [yearMonth: string]: number };
  exDates: { [yearMonth: string]: string };
} | null> => {
  if (!ticker || !/^[A-Z]{1,5}$/i.test(ticker)) return null;
  const targetUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${ticker.toUpperCase()}?events=div&interval=1d&range=10y`;
  const proxyFns = [
    (u: string) => `/api/proxy?url=${encodeURIComponent(u)}`,
    (u: string) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
    (u: string) => `https://api.codetabs.com/v1/proxy?quest=${u}`,
  ];
  for (const makeProxy of proxyFns) {
    try {
      const res = await fetch(makeProxy(targetUrl), { signal: AbortSignal.timeout(10000) });
      if (!res.ok) continue;
      const data = await res.json();
      const dividends = data?.chart?.result?.[0]?.events?.dividends;
      if (!dividends) continue;
      const entries = Object.values(dividends) as Array<{ amount: number; date: number }>;
      if (!entries.length) continue;
      const amounts: { [yearMonth: string]: number } = {};
      const exDates: { [yearMonth: string]: string } = {};
      entries.forEach(({ amount, date }) => {
        // 배당락일은 UTC 자정 타임스탬프 — 로컬 시간대 변환 시 월이 밀릴 수 있어 UTC 기준으로 고정
        const d = new Date(date * 1000);
        const y = d.getUTCFullYear();
        const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
        const day = String(d.getUTCDate()).padStart(2, '0');
        const key = `${y}-${mo}`;
        const ds = `${y}-${mo}-${day}`;
        amounts[key] = (amounts[key] || 0) + amount;
        if (!exDates[key] || ds > exDates[key]) exDates[key] = ds;
      });
      return Object.keys(amounts).length > 0 ? { amounts, exDates } : null;
    } catch { continue; }
  }
  return null;
};

function _fmtDate(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getFullYear()).slice(2)}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

// ── ETF 구성종목 Top3 조회 (네이버 증권) ────────────────────────────────────
const _etfHoldingsCache = new Map<string, { data: Array<{ name: string; code: string; ratio: number }> | null; ts: number }>();
const _etfHoldingsFetchAt = new Map<string, string>();
export const getEtfHoldingsFetchAt = (code: string): string | null => _etfHoldingsFetchAt.get(code) ?? null;


const _parseHoldingList = (data: any): Array<{ name: string; code: string; ratio: number }> | null => {
  const list = data?.etfTop10MajorConstituentAssets ?? data?.etfComponentStockList ?? data?.holdingList ?? data?.etfHoldingList ?? data?.items ?? (Array.isArray(data) ? data : null) ?? data?.data ?? [];
  if (!Array.isArray(list) || list.length === 0) return null;
  const result = list.slice(0, 3).map((x: any) => ({
    name: x.itemName ?? x.stockName ?? x.name ?? x.holdingName ?? '',
    code: x.itemCode ?? x.stockCode ?? x.code ?? x.symbol ?? x.ticker ?? '',
    ratio: parseFloat(String(x.etfWeight ?? x.holdingRatio ?? x.holdingRate ?? x.ratio ?? x.weight ?? x.constituentRatio ?? x.stockRatio ?? x.holdingWeightRatio ?? 0).replace('%', '')) || 0,
  })).filter((x: any) => x.name);
  if (result.length === 0) return null;
  const nonZero = result.filter((x: any) => x.ratio > 0);
  if (nonZero.length > 0 && Math.max(...nonZero.map((x: any) => x.ratio)) < 2.0) {
    result.forEach((x: any) => { x.ratio = Math.round(x.ratio * 10000) / 100; });
  }
  return result;
};

// etfBaseIndex → 미국 ETF 티커 (클라이언트/서버 공용)
const _matchIndexToUsTicker = (baseIndex: string): string | null => {
  if (!baseIndex) return null;
  const u = baseIndex.toUpperCase();
  if (u.includes('NASDAQ 100') || u.includes('NASDAQ-100') || u.includes('NASDAQ100')) return 'QQQ';
  if (u.includes('S&P 500') || u.includes('S&P500')) return 'SPY';
  if (u.includes('DOW JONES')) return 'DIA';
  if (u.includes('RUSSELL 2000')) return 'IWM';
  if (u.includes('RUSSELL 1000')) return 'IWB';
  if (u.includes('PHLX SEMICONDUCTOR') || u.includes('PHILADELPHIA SEMICONDUCTOR')) return 'SOXX';
  if (u.includes('NIFTY 50') || u.includes('NIFTY50')) return 'INDY';
  if (u.includes('CSI 300') || u.includes('CSI300')) return 'ASHR';
  if (u.includes('MSCI CHINA')) return 'MCHI';
  if (u.includes('MSCI EM') || u.includes('MSCI EMERGING')) return 'EEM';
  if (u.includes('MSCI WORLD')) return 'URTH';
  if (u.includes('MSCI EUROPE')) return 'EZU';
  if (u.includes('NIKKEI')) return 'EWJ';
  if (u.includes('HANG SENG')) return 'EWH';
  if (u.includes('GLOBAL CLEAN ENERGY')) return 'ICLN';
  if (u.includes('BIOTECH')) return 'XBI';
  if (u.includes('FINANCIAL')) return 'XLF';
  if (u.includes('ENERGY') && !u.includes('CLEAN')) return 'XLE';
  if (u.includes('REAL ESTATE') || u.includes('REIT')) return 'VNQ';
  if (u.includes('SEMICONDUCTOR') || u.includes('SOX')) return 'SOXX';
  if (u.includes('GOLD') || u.includes('GLD')) return 'GLD';
  if (u.includes('TREASURY') || u.includes('BOND') || u.includes('TLT')) return 'TLT';
  if (u.includes('DIVIDEND') && (u.includes('US') || u.includes('AMERICA'))) return 'VIG';
  if (u.includes('CHINA') || u.includes('CSI')) return 'MCHI';
  if (u.includes('JAPAN') || u.includes('TOPIX')) return 'EWJ';
  if (u.includes('EUROPE')) return 'EZU';
  if (u.includes('INDIA')) return 'INDY';
  if (u.includes('VIETNAM')) return 'VNM';
  if (u.includes('INDONESIA')) return 'EIDO';
  return null;
};

const _fetchYahooEtfHoldings = async (
  ticker: string
): Promise<Array<{ name: string; code: string; ratio: number }> | null> => {
  const key = ticker.toUpperCase();
  // 1순위: 서버사이드 Edge Function (crumb 인증 포함)
  try {
    const res = await fetch(`/api/etf-holdings?code=${key}`, { signal: AbortSignal.timeout(10000) });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) return data;
    }
  } catch {}
  // 2순위: 직접 조회 (CORS 허용 환경 fallback)
  const targetUrl = `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${key}?modules=topHoldings`;
  for (const proxy of [targetUrl, `/api/proxy?url=${encodeURIComponent(targetUrl)}`]) {
    try {
      const res = await fetch(proxy, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const data = await res.json();
      const holdings = data?.quoteSummary?.result?.[0]?.topHoldings?.holdings;
      if (!Array.isArray(holdings) || holdings.length === 0) continue;
      const result = holdings.slice(0, 3).map((h: any) => ({
        name: h.holdingName ?? h.symbol ?? '',
        code: h.symbol ?? '',
        ratio: (() => { const r = h.holdingPercent?.raw; return (r != null && isFinite(r)) ? Math.round(r * 10000) / 100 : 0; })(),
      })).filter((h: any) => h.name);
      if (result.length > 0) return result;
    } catch { continue; }
  }
  return null;
};

export const fetchEtfTopHoldings = async (
  code: string
): Promise<Array<{ name: string; code: string; ratio: number }> | null> => {
  type H = Array<{ name: string; code: string; ratio: number }>;
  const save = (result: H | null) => {
    _etfHoldingsFetchAt.set(code, _fmtDate(Date.now()));
    _etfHoldingsCache.set(code, { data: result, ts: Date.now() });
  };

  const cached = _etfHoldingsCache.get(code);
  if (cached && Date.now() - cached.ts < 24 * 60 * 60 * 1000) return cached.data;

  // US ETF (알파벳 1~6자): Yahoo Finance topHoldings
  if (/^[A-Za-z]{1,6}$/.test(code)) {
    const result = await _fetchYahooEtfHoldings(code);
    save(result);
    return result;
  }

  // 1순위: 서버사이드 /api/etf-holdings (CORS 제한 없음)
  try {
    const res = await fetch(`/api/etf-holdings?code=${code}`, { signal: AbortSignal.timeout(10000) });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        save(data);
        return data;
      }
    }
  } catch {}

  // 2순위: Naver etfAnalysis 직접 조회 (CORS 허용 환경 fallback)
  try {
    const res = await fetch(
      `https://m.stock.naver.com/api/stock/${code}/etfAnalysis`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (res.ok) {
      const data = await res.json();
      const rawList: any[] = data?.etfTop10MajorConstituentAssets ?? [];
      if (Array.isArray(rawList) && rawList.length > 0) {
        if (rawList[0]?.etfWeight === '-') {
          const etfItemName: string = data?.itemName ?? '';
          const isActiveFund = /액티브|active/i.test(etfItemName);
          if (!isActiveFund) {
            const usTicker = _matchIndexToUsTicker(data?.etfBaseIndex ?? '');
            if (usTicker) {
              const yahooResult = await _fetchYahooEtfHoldings(usTicker);
              if (yahooResult) { save(yahooResult); return yahooResult; }
            }
            const fallback = _parseHoldingList(data);
            save(fallback);
            return fallback;
          }
          // 해외 액티브 ETF: 비중 데이터 없음 → null (셀 숨김)
          save(null);
          return null;
        }
        const result = _parseHoldingList(data);
        if (result) { save(result); return result; }
      }
    }
  } catch {}

  _etfHoldingsCache.set(code, { data: null, ts: Date.now() });
  return null;
};

// ── 국내 종목 PER / 추정PER 조회 ────────────────────────────────────────────
const _stockPerCache = new Map<string, { data: { per: number | null; fper: number | null } | null; ts: number }>();
const _stockPerFetchAt = new Map<string, string>();
export const getStockPerFetchAt = (code: string): string | null => _stockPerFetchAt.get(code) ?? null;

export const fetchStockPer = async (
  code: string
): Promise<{ per: number | null; fper: number | null } | null> => {
  type P = { per: number | null; fper: number | null };
  const perSave = (result: P | null) => {
    _stockPerFetchAt.set(code, _fmtDate(Date.now()));
    _stockPerCache.set(code, { data: result, ts: Date.now() });
  };

  const cached = _stockPerCache.get(code);
  if (cached && Date.now() - cached.ts < 60 * 60 * 1000) return cached.data;

  // 서버사이드 Edge Function 우선 (CORS/401 우회)
  try {
    const res = await fetch(`/api/stock-per?code=${code}`, { signal: AbortSignal.timeout(10000) });
    if (res.ok) {
      const d = await res.json();
      if (d.per !== null || d.fper !== null) {
        perSave(d);
        return d;
      }
    }
  } catch {}

  const parseNum = (v: any): number | null => {
    if (v == null || v === '' || v === '-') return null;
    const n = parseFloat(String(v).replace(/,/g, ''));
    return isNaN(n) || n <= 0 ? null : n;
  };

  const mkProxies = (url: string) => [
    url,
    `/api/proxy?url=${encodeURIComponent(url)}`,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
    `https://api.codetabs.com/v1/proxy?quest=${url}`,
  ];

  let closePrice: number | null = null;
  let isEtf = false;
  let basicPer: number | null = null;
  for (const proxy of mkProxies(`https://m.stock.naver.com/api/stock/${code}/basic`)) {
    try {
      const res = await fetch(proxy, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const data = await res.json();
      if (data?.stockName && data?.closePrice) {
        closePrice = parseNum(String(data.closePrice).replace(/,/g, ''));
        isEtf = data.stockEndType === 'etf';
        basicPer = parseNum(data.per ?? data.perValue ?? data.PER);
        break;
      }
    } catch { continue; }
  }

  if (!closePrice || isEtf) {
    _stockPerCache.set(code, { data: null, ts: Date.now() });
    return null;
  }

  for (const proxy of mkProxies(`https://m.stock.naver.com/api/stock/${code}/finance/annual`)) {
    try {
      const res = await fetch(proxy, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const data = await res.json();
      const epsRow: any[] = (data?.chartEps?.columns as any[])?.find((c: any[]) => c[0] === 'EPS');
      const titleList: any[] = data?.chartEps?.trTitleList;
      if (!epsRow || !titleList) continue;

      const years = titleList.map((t: any, i: number) => ({
        isConsensus: t.isConsensus === 'Y',
        eps: parseNum(epsRow[i + 1]),
      })).filter((y: any) => y.eps !== null);

      const actualY = years.filter((y: any) => !y.isConsensus);
      const consensusY = years.filter((y: any) => y.isConsensus);

      let per: number | null = null;
      const lastActual = actualY[actualY.length - 1];
      if (lastActual?.eps > 0) per = Math.round(closePrice / lastActual.eps * 100) / 100;

      let fper: number | null = null;
      if (consensusY.length > 0 && consensusY[0].eps > 0) {
        fper = Math.round(closePrice / consensusY[0].eps * 100) / 100;
      }

      const result = { per: per ?? basicPer ?? null, fper };
      perSave(result);
      return result;
    } catch { continue; }
  }

  if (basicPer != null) {
    const result = { per: basicPer, fper: null };
    perSave(result);
    return result;
  }

  _stockPerCache.set(code, { data: null, ts: Date.now() });
  return null;
};

// ── 해외 종목 PER / 선행PER 조회 ─────────────────────────────────────────────
// 1차: Naver 해외종목 basic API (CORS 허용, ETF holdings와 동일 경로)
// 2차: Yahoo Finance v7/finance/quote
// 3차: Yahoo Finance v10/quoteSummary?modules=summaryDetail
const _yahooPerCache = new Map<string, { data: { per: number | null; fper: number | null } | null; ts: number }>();

const _toValidPer = (v: any): number | null =>
  v != null && isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;

export const fetchYahooStockPer = async (
  ticker: string
): Promise<{ per: number | null; fper: number | null } | null> => {
  type P = { per: number | null; fper: number | null };
  const key = ticker.toUpperCase();
  const yahooSave = (result: P | null) => {
    _stockPerFetchAt.set(key, _fmtDate(Date.now()));
    _yahooPerCache.set(key, { data: result, ts: Date.now() });
  };

  const cached = _yahooPerCache.get(key);
  if (cached && Date.now() - cached.ts < 60 * 60 * 1000) return cached.data;

  // 서버사이드 Edge Function 우선
  try {
    const res = await fetch(`/api/stock-per?ticker=${key}`, { signal: AbortSignal.timeout(10000) });
    if (res.ok) {
      const d = await res.json();
      yahooSave(d);
      return d;
    }
  } catch {}

  // Naver 해외종목 basic API — 프록시 경유
  for (const suffix of ['.O', '.N', '.A']) {
    const url = `https://m.stock.naver.com/api/overseas/stock/${key}${suffix}/basic`;
    for (const proxy of [`/api/proxy?url=${encodeURIComponent(url)}`]) {
      try {
        const res = await fetch(proxy, { signal: AbortSignal.timeout(6000) });
        if (!res.ok) continue;
        const data = await res.json();
        if (!data?.closePrice) continue;
        const per = _toValidPer(parseFloat(String(data.per ?? data.perValue ?? '').replace(/,/g, '')));
        if (per !== null) {
          const result = { per, fper: null };
          yahooSave(result);
          return result;
        }
      } catch { continue; }
    }
  }

  _yahooPerCache.set(key, { data: null, ts: Date.now() });
  return null;
};

export const fetchNaverKospi = async () => {
  const targetUrl = `https://m.stock.naver.com/api/index/KOSPI/basic`;
  const proxies = [
    `/api/proxy?url=${encodeURIComponent(targetUrl)}`,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
    `https://api.codetabs.com/v1/proxy?quest=${targetUrl}`
  ];
  for (const proxy of proxies) {
    try {
      const res = await fetch(proxy, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const data = await res.json();
      if (data && (data.closePrice || data.price)) {
        const price = parseFloat((data.closePrice || data.price || '0').replace(/,/g, ''));
        if (price > 0) return price;
      }
    } catch (e) { continue; }
  }
  return null;
};
