// @ts-nocheck
// 사진 맞추기 창(HoldingsPhotoSync)의 잔고·예수금 밖 결과 — 분배금 입금 사진(→ 분배금 현황) · 주문·체결내역 사진(→ 지난 날짜 매매 · 과표 계산기 매매) · 과세 화면(→ 과표 계산기).
// 해외 배당 상세·해외배당 표(키움 → 분배금 현황 세후 $·세후 원·세금 원 · ex.usDiv) — 창에 날짜가 없으면 사진을 찍은 달(dateFrom 'shot') · 표는 입금일의 달.
// 계산·넣기는 창(src/photoRoute.ts)이 하고, 여기는 보여 주기와 고르기 단추뿐(분배금 「넣을 종목」 · 지난 해 줄 「넣기」).
import React from 'react';
import { RotateCcw } from 'lucide-react';
import { formatNumber } from '../utils';
import { TRADE_STATUS_TEXT } from '../tradePhoto';

const md = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? String(d).slice(5).replace('-', '.') : String(d || '') || '-');
const won = (n) => `${formatNumber(Math.round(Number(n) || 0))}원`;
const qty = (n) => (Number(n) || 0).toLocaleString('ko-KR', { maximumFractionDigits: 4 });
// 겹쳐 찍은 사진의 한 번만 센 줄(ex.trade.merge — src/photoRoute.ts ocrTradePlan) · 'all' = 따로 셈
const mergeNote = (m) => (!m ? '' : m.mode === 'all' ? '겹친 줄도 따로 셌습니다'
  : m.seams.length + m.doubts.length > 0 ? `사진에서 겹친 줄 ${m.seams.length + m.doubts.length}개는 한 번만 셌습니다 · ${[...m.seams, ...m.doubts].map(t => `${md(t.date || t.rawDate)} ${t.side === 'buy' ? '매수' : '매도'} ${qty(t.qty)}주`).join(' · ')}` : '');
const dol = (n) => `$${(Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const US_STATUS = { same: ['이미 같음', 'text-gray-400'], nomatch: ['이 계좌에 없는 종목', 'text-amber-400'], bad: ['금액을 읽지 못함', 'text-red-400'], dup: ['같은 달 칸에 다른 배당 — 넣지 않음', 'text-amber-400'] };

// 과표 계산기 한 종목의 결과 줄 — 넣은 것(매매 추가·빈칸 채움·배당 과표) · 넣지 않은 까닭(이미 같음·그날 계산기 매매 행 없음·이미 매매가 있는 날·확인 필요)
const taxLine = (t) => {
  const done = [
    t.counts.add > 0 ? `매매 ${t.counts.add}행 추가` : '',
    t.counts.fill > 0 ? `빈칸 ${t.counts.fill}행 채움` : '',
    t.exNew > 0 ? `배당 과표 ${t.exNew}달` : '',
  ].filter(Boolean);
  const why = [
    t.same > 0 ? `이미 같음 ${t.same}행` : '',
    t.noRow > 0 ? `그날 매매 행 없는 과표 ${t.noRow}일` : '',
    t.kept > 0 ? `이미 매매가 있는 날 ${t.kept}건` : '',
    t.exDiffer > 0 ? `배당 과표가 이미 다른 값 ${t.exDiffer}달` : '',
    t.checks > 0 ? `확인 필요 ${t.checks}줄` : '',
  ].filter(Boolean);
  return { done: done.join(' · '), why: why.join(' · ') };
};

export default function PhotoExtraResult({ ex, phase, usd = false, onPickDiv, onYearDiv, onUndo = null }) {
  if (!ex || !(ex.div || ex.trade || ex.taxPlan || ex.usDiv || ex.taxSkip > 0 || ex.divNoName > 0 || ex.divSkip > 0 || ex.usDivSkip > 0)) return null;
  const undone = phase === 'undone';
  const canPick = phase === 'done';
  const money = (n) => (usd ? `$${(Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : won(n));
  const div = ex.div, trade = ex.trade;
  const divDoneN = div ? div.plan.filter(r => r.done).length : 0;
  const usDiv = ex.usDiv;
  const usDoneN = usDiv ? usDiv.plan.filter(r => r.done).length : 0;
  const usStat = (r) => r.status === 'set' ? (r.done ? ['넣음', 'text-emerald-400'] : ['넣지 않음', 'text-gray-500'])
    : r.status === 'year' ? [`${String(r.date).slice(0, 4)}년 — 넣지 않음`, 'text-amber-400'] : (US_STATUS[r.status] || ['', '']);
  const stat = (r) => r.status === 'set' ? (r.done ? ['넣음', 'text-emerald-400'] : ['넣지 않음', 'text-gray-500'])
    : r.status === 'same' ? ['이미 같음', 'text-gray-400']
      : r.status === 'merged' ? ['함께 넣음', 'text-gray-400']
        : r.status === 'pick' || r.status === 'year' ? ['', '']
          : r.status === 'nomatch' ? ['종목을 찾지 못함', 'text-amber-400']
            : ['금액을 읽지 못함', 'text-red-400'];
  return (
    <div className="space-y-2 text-[12px]">
      {onUndo && !undone && (
        <div className="flex justify-end">
          <button onClick={onUndo} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-gray-700 hover:bg-gray-600 text-gray-100 text-[12px] font-bold"><RotateCcw size={12} />되돌리기</button>
        </div>
      )}
      {div && (
        <div className="rounded-lg border border-gray-700/70 bg-gray-900/40 px-3 py-2 space-y-1">
          <p className={undone ? 'text-gray-400' : divDoneN > 0 ? 'text-emerald-300 font-semibold' : 'text-gray-300'}>
            {undone ? '분배금을 되돌렸습니다' : divDoneN > 0 ? `분배금 ${divDoneN}건을 넣었습니다` : '분배금 — 넣은 것 없음'}
          </p>
          <div className="divide-y divide-gray-800 tabular-nums">
            {div.plan.map((r, i) => {
              const [t, c] = stat(r);
              const choose = canPick && (r.status === 'pick' || r.status === 'nomatch') && r.net != null;
              const fuzzy = !!r.holdName && r.how && r.how !== 'name';
              return (
                <div key={i} className="py-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <span className="text-gray-400">{String(r.date).replace(/-/g, '.')}</span>
                  <span className="text-gray-200 break-keep" title={r.name}>{r.holdName || r.name}</span>
                  {fuzzy && <span className="text-gray-500 break-keep">{r.name}</span>}
                  <span className="whitespace-nowrap"><span className="text-gray-500 mr-1">세금</span><span className="text-orange-300/80">{r.tax > 0 ? won(r.tax) : '0원'}</span></span>
                  <span className="whitespace-nowrap"><span className="text-gray-500 mr-1">세후</span><span className="text-emerald-400 font-bold">{r.net != null ? won(r.net) : '-'}</span></span>
                  {t && <span className={`whitespace-nowrap ${c}`}>{t}</span>}
                  {r.status === 'year' && canPick && (
                    <button onClick={() => onYearDiv(i)} title={`${String(r.date).slice(0, 4)}년 기록에 넣기`} className="px-2 py-0.5 rounded border border-amber-500/60 text-amber-200 hover:bg-amber-900/30 whitespace-nowrap">
                      {String(r.date).slice(0, 4)}년에 넣기
                    </button>
                  )}
                  {r.status === 'year' && !canPick && <span className="text-gray-500 whitespace-nowrap">{String(r.date).slice(0, 4)}년</span>}
                  {choose && (
                    <span className="basis-full flex flex-wrap items-center gap-1.5 pt-0.5">
                      {(r.picks || []).map((p, k) => (
                        <button key={k} onClick={() => onPickDiv(i, p)} title="이 종목에 넣기" className="px-2 py-0.5 rounded border border-sky-600/60 text-sky-200 hover:bg-sky-900/40 break-keep">{p.name}</button>
                      ))}
                      <select value="" onChange={e => { const p = (div.cands || [])[Number(e.target.value)]; if (p) onPickDiv(i, p); }} aria-label="종목 고르기"
                        className="max-w-full bg-gray-900 border border-gray-700 rounded px-1 py-0.5 text-gray-300">
                        <option value="">{(r.picks || []).length ? '다른 종목' : '종목 고르기'}</option>
                        {(div.cands || []).map((p, k) => <option key={k} value={k}>{p.name}</option>)}
                      </select>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {usDiv && (
        <div className="rounded-lg border border-gray-700/70 bg-gray-900/40 px-3 py-2 space-y-1">
          <p className={undone ? 'text-gray-400' : usDoneN > 0 ? 'text-emerald-300 font-semibold' : 'text-gray-300'}>
            {undone ? '배당금을 되돌렸습니다' : usDoneN > 0 ? `배당금 ${usDoneN}건을 넣었습니다` : '배당금 — 넣은 것 없음'}
          </p>
          <div className="divide-y divide-gray-800 tabular-nums">
            {usDiv.plan.map((r, i) => {
              const [t, c] = usStat(r);
              return (
                <div key={i} className="py-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <span className="text-gray-400" title={r.dateFrom === 'shot' ? '창에 날짜가 없어 사진을 찍은 날의 달' : String(r.date).replace(/-/g, '.')}>{Number(String(r.date).slice(5, 7))}월</span>
                  <span className="text-gray-200 break-keep" title={r.name}>{r.holdName || r.name}</span>
                  <span className="whitespace-nowrap"><span className="text-gray-500 mr-1">세후</span><span className="text-emerald-400 font-bold">{r.netUsd != null ? dol(r.netUsd) : '-'}</span></span>
                  {r.netKrw != null && <span className="whitespace-nowrap text-gray-300">{won(r.netKrw)}</span>}
                  <span className="whitespace-nowrap"><span className="text-gray-500 mr-1">세금</span><span className="text-orange-300/80">{r.taxKrw != null ? won(r.taxKrw) : '-'}</span></span>
                  {t && <span className={`whitespace-nowrap ${c}`}>{t}</span>}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {trade && (
        <div className="rounded-lg border border-gray-700/70 bg-gray-900/40 px-3 py-2 space-y-1">
          <p className={undone ? 'text-gray-400' : trade.applied > 0 ? 'text-emerald-300 font-semibold' : 'text-gray-300'}>
            {undone ? '매매를 되돌렸습니다' : trade.applied > 0 ? `매매 ${trade.applied}건을 넣었습니다` : '매매 — 넣은 것 없음'}
          </p>
          <div className="divide-y divide-gray-800 tabular-nums">
            {trade.results.map((r, i) => (
              <div key={i} className="py-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <span className="text-gray-400">{md(r.date || r.rawDate)}</span>
                <span className="text-gray-200 break-keep">{r.itemName || r.name}</span>
                <span className={`whitespace-nowrap ${r.side === 'buy' ? 'text-red-300' : 'text-blue-300'}`}>{r.side === 'buy' ? '매수' : '매도'} {qty(r.qty)}주</span>
                {Array.isArray(r.parts) && r.parts.length > 1 && <span className="text-gray-500 whitespace-nowrap">{r.parts.map(x => qty(x[0])).join('·')}</span>}
                {r.price > 0 && <span className="text-gray-400 whitespace-nowrap">{money(r.price)}</span>}
                {r.status === 'ok' && <span className="text-gray-300 whitespace-nowrap">보유 {qty(r.before)} → {qty(r.after)}주</span>}
                {r.already > 0 && <span className="text-gray-500 whitespace-nowrap">이미 넣은 줄 {r.already}개 뺌</span>}
                <span className={`ml-auto whitespace-nowrap ${r.status === 'ok' ? 'text-emerald-400' : 'text-amber-300/90'}`}>{TRADE_STATUS_TEXT[r.status] || r.status}</span>
              </div>
            ))}
          </div>
          {mergeNote(trade.merge) && <p className="text-[11.5px] text-gray-400">{mergeNote(trade.merge)}</p>}
        </div>
      )}
      {ex.taxPlan && (ex.taxPlan.stocks.length > 0 || ex.taxPlan.unknown > 0) && (
        <div className="rounded-lg border border-gray-700/70 bg-gray-900/40 px-3 py-2 space-y-1">
          <p className={undone ? 'text-gray-400' : ex.taxPlan.stocks.some(t => t.undo) ? 'text-emerald-300 font-semibold' : 'text-gray-300'}>
            {undone ? '과표 계산기를 되돌렸습니다' : ex.taxPlan.stocks.some(t => t.undo) ? '과표 계산기에 넣었습니다' : '과표 계산기 — 넣은 것 없음'}
          </p>
          <div className="divide-y divide-gray-800">
            {ex.taxPlan.stocks.map((t, i) => {
              const { done, why } = taxLine(t);
              return (
                <div key={i} className="py-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <span className="text-gray-200 break-keep">{t.name || t.code}</span>
                  <span className={done ? 'text-emerald-400' : 'text-gray-500'}>{done || '넣을 것 없음'}</span>
                  {why && <span className="text-gray-500 basis-full">{why}</span>}
                </div>
              );
            })}
          </div>
          {ex.taxPlan.unknown > 0 && <p className="text-[11.5px] text-amber-300/90">이 계좌 종목을 찾지 못한 과세 화면 {ex.taxPlan.unknown}장은 넣지 않았습니다</p>}
        </div>
      )}
      {(ex.divNoName > 0 || ex.divSkip > 0 || ex.taxSkip > 0 || ex.usDivSkip > 0) && (
        <div className="text-[11.5px] text-amber-300/90 space-y-0.5">
          {ex.divNoName > 0 && <p>종목명 칸이 안 보이는 분배금 사진 {ex.divNoName}장은 건너뛰었습니다</p>}
          {ex.divSkip > 0 && <p>분배금 {ex.divSkip}줄은 넣지 않았습니다{usd ? ' (해외 계좌)' : ''}</p>}
          {ex.taxSkip > 0 && <p>과세 화면 {ex.taxSkip}장은 넣지 않았습니다{usd ? ' (해외 계좌)' : ''}</p>}
          {ex.usDivSkip > 0 && <p>해외 배당 {ex.usDivSkip}건은 넣지 않았습니다{usd ? '' : ' (국내 계좌)'}</p>}
        </div>
      )}
    </div>
  );
}
