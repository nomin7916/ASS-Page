// @ts-nocheck
// 사진으로 그날 매매 내역 정정 — 미리 보기·결과 카드(src/tradePhoto.ts planTradeFix 의 rows) · 주문내역 사진 창·사진 맞추기 창 공용.
// 보여 주기·단추뿐(저장·fetch 0) — 「정정」·「되돌리기」는 부르는 쪽이 patchAccount로.
import React from 'react';
import { RotateCcw } from 'lucide-react';
import { formatShortDate } from '../utils';
import { TRADE_FIX_TEXT } from '../tradePhoto';

const FMT_QTY = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 });

export default function TradeFixResult({ plan, phase, money, onFix = null, onCancel = null, onUndo = null }) {
  if (!plan) return null;
  const rows = plan.rows || [];
  const lines = (xs) => (xs.length ? xs.map((x, j) => (
    <span key={j} className={`block whitespace-nowrap ${x.side === 'buy' ? 'text-red-300' : 'text-blue-300'}`}>{x.side === 'buy' ? '매수' : '매도'} {FMT_QTY.format(x.qty)}주 <span className="text-gray-400 tabular-nums">{x.price > 0 ? money(x.price) : '-'}</span></span>
  )) : <span className="text-gray-600">-</span>);
  return (
    <div className="rounded-lg border border-amber-600/50 bg-gray-900/40 px-3 py-2 space-y-2 text-[12px]">
      {rows.length === 0 ? (
        <p className="text-amber-200">사진에서 체결된 매매를 찾지 못했습니다</p>
      ) : phase === 'ask' ? (
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className={plan.changes > 0 ? 'text-amber-200 font-semibold' : 'text-gray-300'}>{plan.changes > 0 ? `매매 내역과 다른 날 ${plan.changes}건` : '매매 내역과 같습니다'}</p>
          <div className="flex items-center gap-2">
            {plan.changes > 0 && onFix && <button onClick={onFix} className="px-3 py-1 rounded-md bg-amber-600 hover:bg-amber-500 text-white font-bold text-[12px]">정정</button>}
            {onCancel && <button onClick={onCancel} className="px-3 py-1 rounded-md border border-gray-600 text-gray-300 hover:bg-gray-800 text-[12px]">취소</button>}
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className={phase === 'undone' ? 'text-gray-400' : 'text-emerald-300 font-semibold'}>{phase === 'undone' ? '되돌렸습니다' : `정정했습니다 — ${plan.changes}건`}</p>
          {phase === 'done' && onUndo && (
            <button onClick={onUndo} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-gray-700 hover:bg-gray-600 text-gray-100 text-[12px] font-bold"><RotateCcw size={12} />되돌리기</button>
          )}
        </div>
      )}
      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-[12px] min-w-[420px]">
            <thead><tr className="text-gray-500 border-b border-gray-700/60">
              <th className="text-left py-1 pr-2 font-normal">날짜</th><th className="text-left py-1 px-2 font-normal">종목</th>
              <th className="text-right py-1 px-2 font-normal">지금</th><th className="text-right py-1 px-2 font-normal">사진</th>
              <th className="text-right py-1 pl-2 font-normal">처리</th>
            </tr></thead>
            <tbody>
              {rows.map((r, i) => {
                const go = r.status === 'fix' || r.status === 'add';
                return (
                  <tr key={`${r.d}-${r.k}-${i}`} className="border-b border-gray-800/60 align-top">
                    <td className="py-1 pr-2 text-gray-300 whitespace-nowrap">{r.d ? formatShortDate(r.d) : (r.rawDate || '-')}</td>
                    <td className="py-1 px-2 text-gray-200 max-w-[96px] sm:max-w-[170px] truncate">{r.name || r.code}</td>
                    <td className={`py-1 px-2 text-right ${go ? 'line-through decoration-gray-500' : ''}`}>{lines(r.before)}</td>
                    <td className="py-1 px-2 text-right">{lines(r.after)}</td>
                    <td className={`py-1 pl-2 text-right whitespace-nowrap font-semibold ${go ? 'text-amber-300' : r.status === 'same' ? 'text-gray-500' : 'text-gray-400'}`}>{TRADE_FIX_TEXT[r.status] || r.status}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
