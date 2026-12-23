// @ts-nocheck
// 관심종목 「사진으로 넣기」(사용자 요청 2026-12-23) — 증권사 앱 관심종목 캡처 → 그룹·종목.
// 카메라는 창 머리줄에 하나뿐이다(사용자 확정 2026-12-23) — 넣을 그룹은 watchlistGroups.pickWatchPhotoGroup이 정한다.
// ⚠️ 사진은 기기 안에서만 읽는다(screenOcr — 서버로 보내지 않는다 · 새 서버 경로 없음). 서버를 쓰는 것은 이름 확인뿐이다:
//    국내 ETF 목록 한 번(탭 메모리) + ETF가 아닌 종목만 하나씩(기존 /api/proxy) — Vercel 무료 한도 안(사용자 지침 2026-12-23).
// ⚠️ 이 창은 z 1050이라 토스트가 가린다 — 진행·결과는 창 아래 띠(WatchBand)뿐이다.
import React, { useRef, useState } from 'react';
import { Camera, Check, RefreshCw, X } from 'lucide-react';
import { ocrImage } from '../screenOcr';
import { krEtfCandidates, fetchStockInfo, fetchUsStockInfo, searchKrStockCodes } from '../api';
import { findCodeByName } from '../holdingsPhoto';
import { PASTE_PHOTO_ACCEPT, isPastePhoto } from '../taxCalcPaste';
import { parseWatchPhoto, tabInk, pickWatchTab, mergeWatchPhotos, mergeIntoOne, resolveWatchStocks } from '../watchPhoto';

const PHOTO_MAX = 10;
const openPhoto = async (file) => {
  try { return await createImageBitmap(file); } catch { /* 옛 브라우저·HEIC */ }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('decode')); im.src = url; });
  } finally { setTimeout(() => URL.revokeObjectURL(url), 30000); }
};

// 사진 한 장 → { title, total, stocks }
async function readPage(file, onp) {
  const src = await openPhoto(file);
  try {
    const page = parseWatchPhoto(await ocrImage(src, onp));
    if (!page.title && page.tabs.length > 1) {
      const k = Math.min(1, 1200 / src.width);
      const cv = document.createElement('canvas');
      cv.width = Math.round(src.width * k); cv.height = Math.round(src.height * k);
      const cx = cv.getContext('2d', { willReadFrequently: true });
      cx.drawImage(src, 0, 0, cv.width, cv.height);
      const px = cx.getImageData(0, 0, cv.width, cv.height).data;
      page.title = pickWatchTab(page.tabs, page.tabs.map((t) => tabInk(px, cv.width, cv.height, t)));
    }
    return page;
  } finally { try { src.close && src.close(); } catch { /* 무시 */ } }
}

const DEPS = {
  etf: krEtfCandidates,
  info: (market, code) => (market === 'us' ? fetchUsStockInfo(code) : fetchStockInfo(code)),
  search: async (name) => (await findCodeByName(name, { search: searchKrStockCodes, info: fetchStockInfo })).found,
};

// onSets(sets, target) — sets = [{ title, total, stocks: ResolvedStock[] }] · target = pick에 준 { viewId, groupId }(groupId = 비어 있는 그 그룹에 모두)
export function useWatchPhoto({ onStart, onSets, onError }) {
  const inputRef = useRef(null);
  const targetRef = useRef(null);
  const busyRef = useRef(false);
  const cb = useRef({});
  cb.current = { onStart, onSets, onError };
  const [busy, setBusy] = useState(null);   // { i, n, f }

  const run = async (files, target) => {
    const list = files.filter(isPastePhoto).slice(0, PHOTO_MAX);
    if (!list.length || busyRef.current) return;
    busyRef.current = true;
    cb.current.onStart?.();
    setBusy({ i: 1, n: list.length, f: 0 });
    try {
      const pages = [];
      for (let i = 0; i < list.length; i++) {
        setBusy({ i: i + 1, n: list.length, f: 0 });
        pages.push(await readPage(list[i], (f) => setBusy({ i: i + 1, n: list.length, f })));
      }
      const sets = target?.groupId ? mergeIntoOne(pages) : mergeWatchPhotos(pages);
      if (!sets.length) { cb.current.onError?.('사진에서 종목을 찾지 못했습니다'); return; }
      setBusy({ i: list.length, n: list.length, f: 1 });
      const out = [];
      for (const s of sets) out.push({ ...s, stocks: await resolveWatchStocks(s.stocks, DEPS) });
      cb.current.onSets?.(out, target);
    } catch (e) {
      console.error('[watchPhoto]', e);
      cb.current.onError?.('사진을 읽지 못했습니다');
    } finally { busyRef.current = false; setBusy(null); }
  };
  const pick = (target) => {
    if (busyRef.current || !inputRef.current) return;
    targetRef.current = target || {};
    inputRef.current.value = '';
    inputRef.current.click();
  };
  const input = (
    <input
      ref={inputRef} type="file" accept={PASTE_PHOTO_ACCEPT} multiple className="hidden" tabIndex={-1} aria-hidden="true"
      onChange={(e) => { const f = Array.from(e.target.files || []); if (f.length) run(f, targetRef.current); }}
    />
  );
  return { pick, busy, input };
}

export function WatchPhotoButton({ onClick, busy, title, className = '', size = 16 }) {
  return (
    <button type="button" data-watch-photo onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()} onClick={onClick} disabled={!!busy} title={title} aria-label={title}
      className={`shrink-0 inline-flex items-center justify-center border transition-colors disabled:opacity-50 ${className}`}>
      <Camera size={size} />
    </button>
  );
}

// 창 맨 아래 띠 — 읽는 중 · 결과(되돌리기) · 오류. children = 골라 주세요 칸.
export function WatchBand({ compact, busy, tone = 'ok', title, sub, actions = [], onClose, children }) {
  const btn = compact ? 'h-10 px-4 text-[14px]' : 'h-7 px-2.5 text-[11px]';
  // 휴대폰은 글과 단추를 두 줄로 — 한 줄이면 「사진 7 / 전체 25」 같은 글이 잘린다
  const acts = actions.map((a) => (
    <button key={a.key} type="button" onClick={a.onClick} title={a.title || a.label} aria-label={a.title || a.label}
      className={`shrink-0 inline-flex items-center justify-center rounded-md border border-gray-600 text-gray-200 hover:text-amber-300 hover:border-amber-500/50 transition-colors ${btn}`}>
      {a.icon || a.label}
    </button>
  ));
  return (
    <div data-watch-band role="status" className={`shrink-0 border-t bg-gray-900 ${tone === 'err' ? 'border-red-900/60' : 'border-gray-700/60'} ${compact ? 'px-3 pt-2.5' : 'px-3 py-2'}`}
      style={compact ? { paddingBottom: 'calc(10px + env(safe-area-inset-bottom, 0px))' } : undefined}>
      <div className="flex items-center gap-2">
        <span className={`shrink-0 ${busy ? 'text-amber-300' : tone === 'err' ? 'text-red-400' : 'text-emerald-400'}`}>
          {busy ? <RefreshCw size={compact ? 17 : 14} className="animate-spin" /> : tone === 'err' ? <X size={compact ? 17 : 14} /> : <Check size={compact ? 17 : 14} />}
        </span>
        <span className="flex-1 min-w-0 leading-tight">
          <span className={`block truncate ${compact ? 'text-[14px]' : 'text-xs'} font-semibold text-gray-100`}>{title}</span>
          {sub && <span className={`block break-keep ${compact ? 'text-[12.5px] leading-snug' : 'text-[11px]'} text-gray-400 mt-0.5`}>{sub}</span>}
        </span>
        {!compact && acts}
        {onClose && (
          <button type="button" onClick={onClose} title="닫기" aria-label="닫기" className={`shrink-0 text-gray-500 hover:text-white ${compact ? 'p-2 -mr-1' : 'p-1'}`}><X size={compact ? 18 : 13} /></button>
        )}
      </div>
      {compact && acts.length > 0 && <div className="mt-2 flex items-center justify-end gap-2">{acts}</div>}
      {busy && (
        <div className="mt-2 h-1 rounded-full bg-gray-800 overflow-hidden">
          <div className="h-full bg-amber-400 transition-[width] duration-200" style={{ width: `${Math.round(((busy.i - 1 + busy.f) / busy.n) * 100)}%` }} />
        </div>
      )}
      {children}
    </div>
  );
}
