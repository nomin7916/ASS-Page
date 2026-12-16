// @ts-nocheck
import React, { useEffect, useRef, useState } from 'react';
import { BG, NOTIFY_CLASS, RULED_BG_STYLE, Z, BORDER } from '../design';
import type { NotificationEntry } from '../hooks/useToast';
import LoadingMotto from './LoadingMotto';

interface Props {
  visible: boolean;
  notificationLog: NotificationEntry[];
  onDismiss: () => void;
  autoCloseMs?: number;
  // 부팅 상태 머신(useStockData) — 이 팝업이 종가 동기화까지 「좋은 투자는 기다림부터 · LOADING」(LoadingMotto)과 개수로 표시하고, 정착되면 App이 닫는다.
  // ⚠️ 상단바에는 같은 정보를 두지 않는다(사용자 확정 2026-09) — 표시는 여기 한 곳뿐이다.
  //    예외: 인트로 영상(IntroVideoOverlay)이 재생되는 동안은 이 팝업을 숨기고 영상 위 막대가 대신 표시한다(2026-11-02).
  histPhase?: 'loading' | 'hydrated' | 'hydrate-failed' | 'refreshing' | 'settled';
  histProgress?: { done: number; total: number };
  histPartial?: boolean;
}

// 현재 단계 한 줄 — 팝업이 닫히는 조건(정착)과 같은 신호를 쓰므로 "무엇을 기다리는 중인지"가 항상 정확하다.
// ⚠️ total은 시세 조회(종목당 최대 10초)가 끝난 뒤에야 정해진다 → 그 전에는 카운터를 감춘다("0/0"은 멈춘 것처럼 보인다).
// 윗줄 문장·아랫줄 낱말(LOADING/READY)은 LoadingMotto, 개수·덧붙임만 여기서 정한다(사용자 확정 2026-12-16 — 시안 ③).
function bootStepText(phase: string, progress: { done: number; total: number }, partial: boolean): { word: string; count: string; note: string; cls: string } {
  const count = progress.total > 0 ? `${progress.done}/${progress.total}` : '';
  if (phase === 'hydrate-failed') return { word: 'LOADING', count, note: '종가 캐시를 불러오지 못했습니다 — 캐시 없이 조회합니다', cls: 'text-orange-400' };
  if (phase === 'settled') return { word: 'READY', count: '', note: partial ? '일부 미수집 — 새로고침으로 재시도할 수 있습니다' : '', cls: partial ? 'text-amber-400' : 'text-emerald-400' };
  if (phase === 'hydrated' || phase === 'refreshing') return { word: 'LOADING', count, note: '', cls: 'text-sky-300' };
  return { word: 'LOADING', count: '', note: '', cls: 'text-gray-400' };
}

export default function LoadingOverlay({ visible, notificationLog, onDismiss, autoCloseMs = 20000, histPhase = 'loading', histProgress = { done: 0, total: 0 }, histPartial = false }: Props) {
  const [elapsed, setElapsed] = useState(0);
  const [canDismiss, setCanDismiss] = useState(false);
  const startRef = useRef<number>(0);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const showBtnRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoCloseRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearAll = () => {
    if (tickRef.current) clearInterval(tickRef.current);
    if (showBtnRef.current) clearTimeout(showBtnRef.current);
    if (autoCloseRef.current) clearTimeout(autoCloseRef.current);
  };

  useEffect(() => {
    if (!visible) { clearAll(); return; }

    setElapsed(0);
    setCanDismiss(false);
    startRef.current = Date.now();

    tickRef.current = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startRef.current) / 1000));
    }, 500);
    showBtnRef.current = setTimeout(() => setCanDismiss(true), 5000);
    autoCloseRef.current = setTimeout(onDismiss, autoCloseMs);

    return clearAll;
  }, [visible]);

  if (!visible) return null;

  const remaining = Math.max(0, Math.round((autoCloseMs / 1000) - elapsed));
  const step = bootStepText(histPhase, histProgress, histPartial);

  return (
    <div
      className="fixed inset-0 flex items-center justify-center"
      style={{ zIndex: Z.overlay, backgroundColor: BG.overlay, cursor: 'wait', pointerEvents: 'all' }}
      onMouseDown={e => e.stopPropagation()}
      onClick={e => e.stopPropagation()}
      onKeyDown={e => e.stopPropagation()}
    >
      <div
        className={`w-80 rounded-xl shadow-2xl overflow-hidden border ${BORDER.default}`}
        style={{ backgroundColor: BG.card }}
      >
        {/* ── 타이틀 바 ── */}
        <div className={`px-4 py-2.5 border-b ${BORDER.subtle} flex items-center justify-between select-none`}>
          <div className="flex items-center gap-2.5">
            {/* macOS 트래픽 라이트 (비활성 — 로딩 중) */}
            <div className="flex gap-1.5">
              <div className="w-3 h-3 rounded-full bg-gray-700" />
              <div className="w-3 h-3 rounded-full bg-gray-700" />
              <div className="w-3 h-3 rounded-full bg-gray-700" />
            </div>
            <span className="text-[11px] text-gray-400 font-mono tracking-widest">데이터 로딩 중</span>
          </div>
          <div className="flex items-center gap-2">
            {/* 스피너 */}
            <svg className="animate-spin w-3 h-3 text-sky-400" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
            </svg>
            <span className="text-[10px] text-gray-600 font-mono">{elapsed}s</span>
          </div>
        </div>

        {/* ── 현재 단계 — 이 팝업이 닫히는 조건과 같은 신호(histPhase) ── */}
        <div className={`px-4 py-3 border-b ${BORDER.subtle} flex flex-col items-center gap-1.5`}>
          <LoadingMotto word={step.word} done={histPhase === 'settled'} size="sm" />
          {step.count && <span className="text-[10px] text-gray-500 font-mono">{step.count}</span>}
          {step.note && <span className={`text-[11px] font-mono text-center ${step.cls}`}>{step.note}</span>}
        </div>

        {/* ── 줄선 메모 영역 — 최근 알림 3개 표시 ── */}
        <div style={{ ...RULED_BG_STYLE, minHeight: 72, padding: '4px 0' }}>
          {notificationLog.length === 0 ? (
            <div
              className="text-[11px] text-gray-600 font-mono px-3"
              style={{ lineHeight: '24px' }}
            >
              계좌·종가 캐시를 불러오는 중...
            </div>
          ) : (
            notificationLog.slice(0, 3).map(entry => (
              <div
                key={entry.id}
                className={`flex items-baseline gap-2 px-3 ${NOTIFY_CLASS[entry.type] ?? NOTIFY_CLASS.info}`}
                style={{ lineHeight: '24px', minHeight: 24 }}
              >
                <span className="flex-shrink-0 text-[9px] text-gray-600 font-mono">
                  {new Date(entry.time).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}
                </span>
                <span className="text-[11px] font-mono truncate">{entry.message}</span>
              </div>
            ))
          )}
        </div>

        {/* ── 푸터 ── */}
        <div className={`px-4 py-2 border-t ${BORDER.subtle} flex items-center justify-between`}>
          <span className="text-[10px] text-gray-600 font-mono">
            {canDismiss ? `${remaining}초 후 자동 해제 · 이후 배경에서 계속` : '잠시만 기다려 주세요...'}
          </span>
          {canDismiss && (
            <button
              onClick={onDismiss}
              className="text-[11px] font-mono text-gray-400 hover:text-sky-300 border border-gray-700 hover:border-sky-700/60 rounded px-3 py-0.5 transition-colors"
            >
              계속 사용하기
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
