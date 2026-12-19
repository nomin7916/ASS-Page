// @ts-nocheck
// 종목 이름 찾기 목록(사용자 요청 2026-12-15) — 이름 몇 글자(「미국 배당」·「타이거 미국」·초성)만 쳐도 이름이 비슷한 종목이
// 칸 아래에 「종목명 · 종목코드」로 뜨고, 고르면 부르는 쪽이 이름과 코드를 함께 넣는다.
// 쓰는 곳: 포트폴리오 표(종목명·코드 칸) · 관심종목 추가 칸 · 수익률 차트 비교 종목 칩 · 종목 차트 창 비교 종목 · 백테스트 종목 추가.
// 후보 = 보유 종목(App이 setStockSearchHeld로 채움 — 메모리만) + 국내 ETF 전체 목록 + 네이버 자동완성(국내·미국) — 순위는 stockSearch.rankStockHits.
// ⚠️ 목록은 body 포털(fixed)이라 표의 overflow에 잘리지 않는다 · 줄은 mousedown을 막아 입력 칸의 포커스(blur)를 지킨다.
// ⚠️ 브라우저 저장소에 아무것도 남기지 않는다(검색 답은 탭 메모리 Map — CLAUDE.md 「브라우저 저장소 정책」).
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { rankStockHits, heldStockCands, plainStockCands } from '../stockSearch';
import { searchStockSuggest, krEtfCandidates } from '../api';

// ── 보유 종목(모든 계좌) — App이 watchHoldings로 채운다. 별도 창은 held prop으로 따로 넘긴다. ──
let heldCands = [];
const heldSubs = new Set();
export function setStockSearchHeld(catalog) {
  heldCands = heldStockCands(catalog);
  heldSubs.forEach((f) => f());
}
const subscribeHeld = (cb) => { heldSubs.add(cb); return () => heldSubs.delete(cb); };
const getHeld = () => heldCands;
/** 보유 종목 후보(모든 계좌 — 찾는 말이 비었을 때 「보유 종목」 목록으로) */
export function useHeldStocks() { return useSyncExternalStore(subscribeHeld, getHeld); }

// 네이버 자동완성 답 — 같은 말을 다시 묻지 않게 탭 메모리에만(많아야 80개)
const remoteCache = new Map();
const REMOTE_MAX = 80;
const ALL_MK = ['kr', 'us', 'fund'];

/**
 * 찾는 말 → 순위 매긴 후보. markets = 받는 시장(국내 계좌 표 ['kr'] · 해외 ['us']) · held = 보유 카탈로그(없으면 App 저장소)
 * · extra = 코드·이름 목록(백테스트 카탈로그) · remote=false면 네이버에 묻지 않는다.
 */
export function useStockHits(query, { enabled = true, markets = ALL_MK, held = null, extra = null, remote = true, limit = 12 } = {}) {
  const storeHeld = useSyncExternalStore(subscribeHeld, getHeld);
  const heldList = useMemo(() => (held ? heldStockCands(held) : storeHeld), [held, storeHeld]);
  const extraList = useMemo(() => (extra ? plainStockCands(extra) : null), [extra]);
  const mkKey = (Array.isArray(markets) && markets.length ? markets : ALL_MK).join(',');
  const q = String(query || '').replace(/\s+/g, ' ').trim();
  const wantKr = mkKey.includes('kr');
  const [etf, setEtf] = useState(null);
  useEffect(() => {
    if (!enabled || !wantKr || etf) return undefined;
    let alive = true;
    krEtfCandidates().then((l) => { if (alive && l) setEtf(l); }).catch(() => {});
    return () => { alive = false; };
  }, [enabled, wantKr, etf]);
  const [rem, setRem] = useState({ q: '', reached: true, cands: [], loading: false });
  useEffect(() => {
    const ask = enabled && remote && q && (q.length >= 2 || /[가-힣]/.test(q));
    if (!ask) { setRem({ q, reached: true, cands: [], loading: false }); return undefined; }
    const cached = remoteCache.get(q);
    if (cached) { setRem({ q, ...cached, loading: false }); return undefined; }
    setRem((r) => ({ ...r, loading: true }));   // 앞 답은 그대로 두고(깜빡임 없게) 새 말로 다시 순위만
    let alive = true;
    const t = setTimeout(() => {
      searchStockSuggest(q).then((r) => {
        if (r && r.reached) {
          remoteCache.set(q, { reached: true, cands: r.cands });
          if (remoteCache.size > REMOTE_MAX) remoteCache.delete(remoteCache.keys().next().value);
        }
        if (alive) setRem({ q, reached: !!(r && r.reached), cands: (r && r.cands) || [], loading: false });
      }).catch(() => { if (alive) setRem({ q, reached: false, cands: [], loading: false }); });
    }, 260);
    return () => { alive = false; clearTimeout(t); };
  }, [q, enabled, remote]);
  const hits = useMemo(
    () => (enabled && q ? rankStockHits(q, [heldList, extraList, etf, rem.cands], { markets: mkKey.split(','), limit }) : []),
    [enabled, q, heldList, extraList, etf, rem.cands, mkKey, limit],
  );
  return { hits, loading: !!enabled && !!q && (rem.loading || (wantKr && !etf)), reached: rem.reached };
}

const MK_LABEL = { kr: '국내', us: '미국', fund: '펀드' };
const markHit = (s, hit) => (!hit ? s : (
  <>{s.slice(0, hit[0])}<span className="text-amber-300 font-bold">{s.slice(hit[0], hit[1])}</span>{s.slice(hit[1])}</>
));

/** 한 줄 꼬리표 — 보유 계좌가 먼저, 없으면 ETF·코스피·나스닥 같은 구분 */
export function StockHitTag({ h }) {
  if (h.held && h.held.length) {
    return <span className="shrink-0 max-w-[8rem] truncate text-[10px] text-sky-300/80" title={`보유: ${h.held.join(' · ')}`}>보유 {h.held.join('·')}</span>;
  }
  const t = h.tag || (h.mk !== 'kr' ? MK_LABEL[h.mk] : '');
  return t ? <span className="shrink-0 text-[10px] text-gray-500">{t}</span> : null;
}

/** 엔터를 첫 줄 고르기로 볼 때 — 코드가 같은 줄이 맨 위이거나, 한글·띄어쓰기가 든 말(이름 찾기) */
export const enterPicksFirst = (q, hits) => !!hits.length && (hits[0].score >= 1000 || /[가-힣ㄱ-ㅎ\s]/.test(String(q || '').trim()));

/**
 * 입력 칸 아래 목록(body 포털). anchor = 입력 칸 요소 · navRef = 부르는 칸의 onKeyDown에서 navRef.current?.key(e)를 먼저 부른다
 * (↑↓ 가리키기 · Enter 고르기 · Esc 닫기 — 처리했으면 true).
 * enter = 'pick'(가리킨 줄이 없으면 enterPicksFirst) | 'pointed'(가리킨 줄만 — 표의 이름 칸처럼 아무 글이나 넣는 칸).
 */
export default function StockSuggest({
  anchor, query, open, onPick, onClose, navRef = null,
  markets = ALL_MK, held = null, extra = null, remote = true, enter = 'pick', z = 1150,
}) {
  const q = String(query || '').trim();
  const live = !!(open && anchor && q);
  const { hits, loading, reached } = useStockHits(q, { enabled: live, markets, held, extra, remote });
  const [hi, setHi] = useState(-1);
  const [, setTick] = useState(0);
  const listRef = useRef(null);
  useEffect(() => { setHi(-1); }, [q]);
  useEffect(() => {
    if (!live) return undefined;
    const re = () => setTick((n) => n + 1);
    window.addEventListener('scroll', re, true);
    window.addEventListener('resize', re);
    return () => { window.removeEventListener('scroll', re, true); window.removeEventListener('resize', re); };
  }, [live]);
  useEffect(() => {
    const el = listRef.current && listRef.current.querySelector('[data-hi="1"]');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }, [hi]);

  const hiIdx = hi >= hits.length ? hits.length - 1 : hi;
  if (navRef) {
    navRef.current = !live ? null : {
      key(e) {
        if (e.nativeEvent && e.nativeEvent.isComposing) return false;
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose && onClose(); return true; }
        if (!hits.length) return false;
        if (e.key === 'ArrowDown') { e.preventDefault(); setHi(Math.min(hiIdx + 1, hits.length - 1)); return true; }
        if (e.key === 'ArrowUp') { if (hiIdx < 0) return false; e.preventDefault(); setHi(hiIdx - 1); return true; }
        if (e.key === 'Enter') {
          const i = hiIdx >= 0 ? hiIdx : (enter === 'pick' && enterPicksFirst(q, hits) ? 0 : -1);
          if (i < 0 || !hits[i]) return false;
          e.preventDefault();
          onPick(hits[i]);
          return true;
        }
        return false;
      },
    };
  }
  if (!live || typeof document === 'undefined' || !anchor.isConnected) return null;

  const r = anchor.getBoundingClientRect();
  const vw = window.innerWidth, vh = window.innerHeight;
  const width = Math.min(Math.max(r.width, 320), 440, vw - 16);
  const left = Math.max(8, Math.min(r.left, vw - width - 8));
  const below = vh - r.bottom;
  const up = below < 220 && r.top > below;
  const maxH = Math.max(140, Math.min(320, (up ? r.top : below) - 12));
  const pos = up ? { bottom: vh - r.top + 2 } : { top: r.bottom + 2 };
  return createPortal(
    <div
      ref={listRef}
      role="listbox"
      className="fixed overflow-y-auto rounded-md border border-gray-600 bg-[#0f1623] shadow-2xl shadow-black/60 text-[12px] font-normal text-left"
      style={{ left, width, maxHeight: maxH, zIndex: z, ...pos }}
      onMouseDown={(e) => e.preventDefault()}
    >
      {hits.map((h, i) => (
        <button
          key={`${h.mk}:${h.code}`}
          type="button"
          role="option"
          aria-selected={i === hiIdx}
          data-hi={i === hiIdx ? '1' : undefined}
          onMouseDown={(e) => e.preventDefault()}
          onMouseEnter={() => setHi(i)}
          onClick={() => onPick(h)}
          title={`${h.name} (${h.code})`}
          className={`w-full flex items-center gap-2 px-2.5 py-1.5 text-left transition-colors ${i === hiIdx ? 'bg-sky-900/40' : 'hover:bg-gray-800'}`}
        >
          <span className="flex-1 min-w-0 truncate text-gray-100">{markHit(h.name || h.code, h.name ? h.hit : null)}</span>
          <span className={`shrink-0 font-mono text-[11px] ${h.score >= 1000 || h.score === 700 ? 'text-amber-300' : 'text-gray-400'}`}>{h.code}</span>
          <StockHitTag h={h} />
        </button>
      ))}
      {loading && <div className="px-2.5 py-1.5 text-[11px] text-gray-500 animate-pulse">찾는 중…</div>}
      {!loading && hits.length === 0 && (
        <div className="px-2.5 py-1.5 text-[11px] text-gray-500">{reached ? '맞는 종목이 없습니다' : '연결이 안 돼 찾지 못했습니다'}</div>
      )}
    </div>,
    document.body,
  );
}
