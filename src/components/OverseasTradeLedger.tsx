// @ts-nocheck
// PC 해외 계좌 분배금 현황 「매매 계산」 탭(사용자 요청 2026-12-15 — 해외 계좌도 일반 계좌처럼 날짜별 평균 매수가·매도 실현손익).
// 숫자 = src/mobileTrades.ts markLedgerStocks(휴대폰 「매매 내역」과 같은 mobileTradeView·markLedger 이동평균) · 매매 = buildTradeMarks(이 계좌 —
// 주문내역 사진·지난 날짜 매매 기록·기록 사이 수량 변화) · 보여 주기만(저장·fetch 0).
import React, { useMemo, useState } from 'react';
import { buildTradeMarks } from '../watchlistChart';
import { markLedgerStocks, TRADE_BASIS_SHORT } from '../mobileTrades';

const FMT_USD = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const FMT_PX = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const FMT_QTY = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 });
const FMT_PCT = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const px = (v) => (v > 0 ? `$${FMT_PX.format(v)}` : '-');
const usd = (v) => (v == null ? '-' : `${v < 0 ? '-' : ''}$${FMT_USD.format(Math.abs(v))}`);
const signed = (v) => (v == null ? '-' : `${v > 0 ? '+' : v < 0 ? '-' : ''}$${FMT_USD.format(Math.abs(v))}`);
const pct = (v) => (v == null || !Number.isFinite(v) ? '' : `${v > 0 ? '+' : v < 0 ? '-' : ''}${FMT_PCT.format(Math.abs(v))}%`);
const qty = (v) => (v == null ? '-' : FMT_QTY.format(v));
const tone = (v) => (v > 0 ? 'text-rose-400' : v < 0 ? 'text-sky-400' : 'text-gray-300');

export default function OverseasTradeLedger({ portfolio }) {
  const stocks = useMemo(
    () => (portfolio ? markLedgerStocks(portfolio, buildTradeMarks([{ ...portfolio, isTest: false }]), 'USD') : []),
    [portfolio],
  );
  const [sel, setSel] = useState('');
  if (!stocks.length) return <div className="px-4 py-10 text-center text-sm text-gray-500">매매 기록이 없습니다</div>;
  const cur = stocks.find((s) => s.key === sel) || stocks[0];
  const { sum } = cur.view;
  const rows = [...cur.view.rows].reverse();   // 날짜 오름차순(위 = 오래된 매매 — 평균단가가 내려가며 쌓인다)
  const cell = 'py-1.5 px-2 text-right tabular-nums whitespace-nowrap';

  return (
    <div className="p-3 flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="종목">
        {stocks.map((s) => {
          const on = s.key === cur.key;
          return (
            <button key={s.key} type="button" role="tab" aria-selected={on} onClick={() => setSel(s.key)} title={s.name}
              className={`px-2.5 py-1 rounded-lg border text-xs font-bold transition-colors max-w-[16rem] truncate ${on ? 'bg-amber-700/70 border-amber-500/60 text-white' : 'border-gray-700 text-gray-400 hover:bg-gray-700/50'} ${s.held ? '' : 'opacity-70'}`}>
              {s.key}<span className="font-normal ml-1">{s.name !== s.key ? s.name : ''}</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
        <div className="rounded-lg border border-gray-700 bg-[#0f172a] px-3 py-2">
          <div className="text-gray-500">매수</div>
          <div className="text-gray-100 font-bold tabular-nums">{sum.buyCount}건 · {qty(sum.buyQty)}주</div>
          {sum.buyAvg > 0 && <div className="text-gray-400 tabular-nums">평균 {px(sum.buyAvg)}</div>}
        </div>
        <div className="rounded-lg border border-gray-700 bg-[#0f172a] px-3 py-2">
          <div className="text-gray-500">매도</div>
          <div className="text-gray-100 font-bold tabular-nums">{sum.sellCount}건 · {qty(sum.sellQty)}주</div>
          {sum.sellAvg > 0 && <div className="text-gray-400 tabular-nums">평균 {px(sum.sellAvg)}</div>}
          {sum.sellExcluded > 0 && <div className="text-gray-500">손익 제외 {sum.sellExcluded}건</div>}
        </div>
        <div className="rounded-lg border border-gray-700 bg-[#0f172a] px-3 py-2">
          <div className="text-gray-500">실현손익</div>
          <div className={`font-bold tabular-nums ${sum.realized != null ? tone(sum.realized) : 'text-gray-500'}`}>
            {sum.realized != null ? `${signed(sum.realized)} ${pct(sum.realizedRate)}` : '-'}
          </div>
          {sum.sellAvgBasis > 0 && <div className="text-gray-400 tabular-nums">기준단가 {px(sum.sellAvgBasis)}</div>}
        </div>
        <div className="rounded-lg border border-gray-700 bg-[#0f172a] px-3 py-2">
          <div className="text-gray-500">보유</div>
          <div className="text-gray-100 font-bold tabular-nums">{sum.holdQty != null ? `${qty(sum.holdQty)}주` : '-'}</div>
          {sum.avgNow != null && <div className="text-amber-300 tabular-nums">평균단가 {px(sum.avgNow)}</div>}
          {sum.now > 0 && <div className="text-gray-400 tabular-nums">현재가 {px(sum.now)}</div>}
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-gray-700">
        <table className="w-full text-xs">
          <thead className="bg-[#0f172a] text-gray-500">
            <tr>
              <th className="py-1.5 px-2 text-left">날짜</th>
              <th className="py-1.5 px-2 text-center">구분</th>
              <th className="py-1.5 px-2 text-right">수량</th>
              <th className="py-1.5 px-2 text-right">단가</th>
              <th className="py-1.5 px-2 text-right">금액</th>
              <th className="py-1.5 px-2 text-right">기준단가</th>
              <th className="py-1.5 px-2 text-right">손익</th>
              <th className="py-1.5 px-2 text-right">보유</th>
              <th className="py-1.5 px-2 text-right">평균단가</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const buy = r.side === 'b';
              return (
                <tr key={r.key} className="border-t border-gray-700/60 hover:bg-gray-800/40">
                  <td className="py-1.5 px-2 text-left tabular-nums whitespace-nowrap text-gray-300">
                    {r.d || '-'}
                    {r.est && <span className="ml-1.5 px-1 rounded border border-gray-600 text-[10px] text-gray-500">수량 변화</span>}
                  </td>
                  <td className="py-1.5 px-2 text-center">
                    <span className={`px-1.5 py-0.5 rounded text-[11px] font-bold text-white ${buy ? 'bg-rose-600' : 'bg-blue-600'}`}>{buy ? '매수' : '매도'}</span>
                  </td>
                  <td className={`${cell} text-gray-200`}>{qty(r.qty)}</td>
                  <td className={`${cell} text-gray-200`}>{px(r.px)}</td>
                  <td className={`${cell} text-gray-300`}>{usd(r.amount)}</td>
                  <td className={`${cell} text-gray-400`} title={r.basisSrc ? TRADE_BASIS_SHORT[r.basisSrc] || '' : ''}>{buy ? '' : px(r.basis)}</td>
                  <td className={`${cell} ${r.pnl != null ? tone(r.pnl) : 'text-gray-500'}`}>
                    {r.pnl != null ? <>{signed(r.pnl)} <span className="text-[10px]">{pct(r.rate)}</span></> : (r.reason || '-')}
                  </td>
                  <td className={`${cell} text-gray-300`}>{qty(r.qtyAfter)}</td>
                  <td className={`${cell} text-amber-300 font-semibold`}>{r.avgAfter != null ? px(r.avgAfter) : '-'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
