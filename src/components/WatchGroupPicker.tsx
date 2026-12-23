// @ts-nocheck
// 관심종목 — 고른 종목을 옮기거나 복사할 그룹 고르기(사용자 요청 2026-12-23).
// 휴대폰(compact) = 아래에서 올라오는 판 · PC·별도 창 = 창 안 가운데 상자. 쓰기는 하지 않는다(고른 그룹만 알린다).
import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';

export default function WatchGroupPicker({ compact, title, groups, canAdd, onPick, onNew, onClose }) {
  const [making, setMaking] = useState(groups.length === 0);
  const [name, setName] = useState('');
  const make = () => { const n = name.trim(); if (n) onNew(n); };
  const row = compact ? 'h-12 px-3 text-[15px]' : 'h-9 px-2.5 text-[13px]';
  return (
    <div data-watch-picker className={`absolute inset-0 z-30 flex ${compact ? 'flex-col justify-end' : 'items-center justify-center p-4'}`}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <button type="button" aria-label="닫기" className={`absolute inset-0 bg-black/60 ${compact ? '' : 'rounded-2xl'}`} onClick={onClose} />
      <div role="dialog" aria-label={title} className={compact
        ? 'relative max-h-[80%] flex flex-col bg-gray-900 rounded-t-2xl px-4 pt-2.5 pb-6 gap-2'
        : 'relative w-full max-w-[320px] max-h-full flex flex-col bg-gray-900 border border-gray-700 rounded-xl p-3 gap-2 shadow-2xl'}>
        {compact && <div className="w-10 h-1.5 rounded-full bg-gray-600 self-center" />}
        <div className="flex items-center justify-between">
          <span className={`${compact ? 'text-base' : 'text-sm'} font-semibold text-gray-100`}>{title}</span>
          <button type="button" onClick={onClose} title="닫기" aria-label="닫기" className={`text-gray-400 hover:text-white ${compact ? 'p-2.5 -mr-2' : 'p-1'}`}><X size={compact ? 18 : 14} /></button>
        </div>
        {canAdd && (making ? (
          <div className="flex items-center gap-1.5">
            <input
              autoFocus value={name} maxLength={20} placeholder="그룹 이름" aria-label="그룹 이름"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !(e.nativeEvent && e.nativeEvent.isComposing)) make(); }}
              className={`flex-1 min-w-0 bg-gray-950 border border-amber-500/50 rounded-lg px-2.5 text-white outline-none ${compact ? 'h-11 text-base' : 'h-9 text-[13px]'}`}
            />
            <button type="button" onClick={make} disabled={!name.trim()} className={`shrink-0 rounded-lg font-medium bg-amber-500/15 border border-amber-500/40 text-amber-300 disabled:opacity-40 ${compact ? 'h-11 px-4 text-sm' : 'h-9 px-3 text-xs'}`}>만들기</button>
          </div>
        ) : (
          <button type="button" onClick={() => setMaking(true)} className={`w-full flex items-center gap-1.5 rounded-lg border border-dashed border-gray-600 text-gray-300 hover:text-amber-300 hover:border-amber-500/50 transition-colors ${row}`}>
            <Plus size={compact ? 16 : 13} /> 새 그룹
          </button>
        ))}
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1" style={{ touchAction: 'auto' }}>
          {groups.map((g) => (
            <button key={g.id} type="button" onClick={() => onPick(g)} className={`shrink-0 w-full flex items-center justify-between gap-2 rounded-lg bg-gray-800/70 text-gray-100 hover:bg-gray-700/80 transition-colors ${row}`}>
              <span className="truncate">{g.name}</span>
              <span className={`shrink-0 tabular-nums text-gray-500 ${compact ? 'text-[13px]' : 'text-[11px]'}`}>{(g.stocks || []).length}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
