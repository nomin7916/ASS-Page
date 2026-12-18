// @ts-nocheck
// 사진 맞추기 창(HoldingsPhotoSync)의 잔고·예수금 밖 결과 — 분배금 입금 사진(→ 분배금 현황) · 주문·체결내역 사진(→ 매매 내역 기록 tradeLog · 과표 계산기 매매) · 과세 화면(→ 과표 계산기).
// ⚠️ 매매 기록은 계좌 수량·예수금을 바꾸지 않는다(사용자 확정 2026-12-15) — 결과 줄에 「보유 a → b」를 다시 넣지 말 것.
// 해외 배당 상세·해외배당 표(키움 → 분배금 현황 세후 $·세후 원·세금 원 · ex.usDiv) — 창에 날짜가 없으면 사진을 찍은 달(dateFrom 'shot') · 표는 입금일의 달.
// 계산·넣기는 창(src/photoRoute.ts)이 하고, 여기는 보여 주기와 고르기 단추뿐(분배금 「넣을 종목」 · 지난 해 줄 「넣기」).
import React from 'react';
import { RotateCcw } from 'lucide-react';
import { formatNumber } from '../utils';
import { TRADE_STATUS_TEXT } from '../tradePhoto';
import TradeFixResult from './TradeFixResult';

const md = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? String(d).slice(5).replace('-', '.') : String(d || '') || '-');
const won = (n) => `${formatNumber(Math.round(Number(n) || 0))}원`;
const qty = (n) => (Number(n) || 0).toLocaleString('ko-KR', { maximumFractionDigits: 4 });
// 겹쳐 찍은 사진의 한 번만 센 줄(ex.trade.merge — src/photoRoute.ts ocrTradePlan) · 'all' = 따로 셈
// joined = 옆으로 밀어 찍은 사진끼리 합친 줄(미래에셋 주식체결/미체결 표) · orphans = 짝을 못 찾은 오른쪽 사진의 줄
const mergeNote = (m) => (!m ? '' : [
  m.mode === 'all' ? '겹친 줄도 따로 셌습니다'
    : m.seams.length + m.doubts.length > 0 ? `사진에서 겹친 줄 ${m.seams.length + m.doubts.length}개는 한 번만 셌습니다 · ${[...m.seams, ...m.doubts].map(t => `${md(t.date || t.rawDate)} ${t.side === 'buy' ? '매수' : '매도'} ${qty(t.qty)}주`).join(' · ')}` : '',
  m.joined > 0 ? `옆으로 넘겨 찍은 사진의 줄 ${m.joined}개를 합쳤습니다` : '',
  m.orphans > 0 ? `매매구분이 보이는 사진과 짝을 찾지 못한 줄 ${m.orphans}개는 넣지 않았습니다` : '',
].filter(Boolean).join(' · '));
const dol = (n) => `$${(Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const US_STATUS = { same: ['이미 같음', 'text-gray-400'], nomatch: ['이 계좌에 없는 종목', 'text-amber-400'], bad: ['금액을 읽지 못함', 'text-red-400'], dup: ['같은 달 칸에 다른 배당 — 넣지 않음', 'text-amber-400'] };

// 과표 계산기 한 종목의 결과 줄 — 넣은 것(매매 추가·빈칸 채움·배당 과표) · 넣지 않은 까닭(이미 같음·그날 계산기 매매 행 없음·이미 매매가 있는 날·확인 필요)
const taxLine = (t) => {
  const picked = (t.asks || []).filter(a => a.pick && a.pick !== 'keep').length;
  const grow = t.more ? t.more.grow : 0;
  const done = [
    t.counts.add > 0 ? `매매 ${t.counts.add}행 추가` : '',
    grow > 0 ? `그날 행에 빠진 줄 더함 ${grow}행` : '',
    picked > 0 ? `고른 것 ${picked}건 넣음` : '',
    t.counts.fill > 0 ? `빈칸 ${t.counts.fill}행 채움` : '',
    t.exNew > 0 ? `배당 과표 ${t.exNew}달` : '',
  ].filter(Boolean);
  const why = [
    t.same > 0 ? `이미 같음 ${t.same}행` : '',
    t.noRow > 0 ? `그날 매매 행 없는 과표 ${t.noRow}일` : '',
    t.exDiffer > 0 ? `배당 과표가 이미 다른 값 ${t.exDiffer}달` : '',
    t.checks > 0 ? `확인 필요 ${t.checks}줄` : '',
  ].filter(Boolean);
  return { done: done.join(' · '), why: why.join(' · ') };
};
// 계좌 매매 — 예전에 기록한 매매와 줄이 안 맞는 날(oldmix)에 사진이 더 많으면 「빠진 N주 기록」·「그대로」(사용자 요청 2026-12-14)
// r.pick = 'gap'(넣음 — r.gapRes 결과) | 'keep' · money = 단가 모양(원·달러)
export function TradeGapPick({ r, canPick, onPick, money = won }) {
  if (!r || r.status !== 'oldmix' || !r.gap || !(r.gap.qty > 0)) return null;
  if (r.pick === 'keep') return <span className="text-gray-400 whitespace-nowrap">그대로 두었습니다</span>;
  if (r.pick === 'gap') {
    const g = r.gapRes;
    return g && g.status === 'ok'
      ? <span className="text-emerald-400 whitespace-nowrap">빠진 {qty(r.gap.qty)}주 기록함</span>
      : <span className="text-amber-300/90 whitespace-nowrap">{TRADE_STATUS_TEXT[g ? g.status : 'fail'] || '넣지 못함'}</span>;
  }
  if (!canPick) return null;
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      <span className="text-gray-400 whitespace-nowrap">기록 {qty(r.gap.cur)}주 → 사진 {qty(r.gap.cur + r.gap.qty)}주</span>
      <button onClick={() => onPick('gap')} className="px-2 py-0.5 rounded border border-sky-600/60 text-sky-200 hover:bg-sky-900/40 whitespace-nowrap">
        빠진 {qty(r.gap.qty)}주 기록<span className="text-gray-400 ml-1">{money(r.gap.price)}</span>
      </button>
      <button onClick={() => onPick('keep')} className="px-2 py-0.5 rounded border border-gray-600 text-gray-300 hover:bg-gray-800 whitespace-nowrap">그대로</button>
    </span>
  );
}
// 수량이 다른 날(ask) 한 줄 — 계산기 그날 수량 · 사진 수량(줄마다) · 고르기 단추(빠진 N주 더하기 · 사진대로 N주로 · 그대로)
const ASK_DONE = { gap: '빠진 수량을 더했습니다', photo: '사진대로 고쳤습니다', keep: '그대로 두었습니다' };
const lineQs = (ls) => (Array.isArray(ls) && ls.length > 1 ? ls.map(x => qty(x[0])).join('·') : '');
// preview = 붙여넣기 미리보기(「넣기」를 누를 때 넣음) — 고른 단추를 밝히고 다시 고를 수 있다
export function TaxAskRow({ a, canPick, onPick, preview = false }) {
  const side = a.side === 'sell' ? '매도' : '매수';
  const same = !!a.cur && Number(a.cur.qty) === Number(a.qty);
  const choices = [
    ...(a.gap && a.gap.qty > 0 ? [['gap', `빠진 ${qty(a.gap.qty)}주 더하기`, a.gap.lines ? lineQs(a.gap.lines) || `${qty(a.gap.qty)}주` : `평균 ${won(a.gap.price)}`]] : []),
    ...(a.cur && a.cur.id ? [['photo', same ? `사진 단가 ${won(a.price)}로` : `사진대로 ${qty(a.qty)}주로`, '']] : []),
    ['keep', '그대로', ''],
  ];
  return (
    <div className="py-1 space-y-1 tabular-nums">
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
        <span className="text-gray-400">{md(a.date)}</span>
        <span className={a.side === 'buy' ? 'text-red-300' : 'text-blue-300'}>{side}</span>
        <span className="text-gray-300 whitespace-nowrap">계산기 {qty(a.cur ? a.cur.qty : 0)}주{same && a.cur ? ` ${won(a.cur.price)}` : ''}</span>
        <span className="text-gray-500">→</span>
        <span className="text-gray-100 font-semibold whitespace-nowrap">사진 {qty(a.qty)}주{same ? ` ${won(a.price)}` : ''}</span>
        {lineQs(a.parts) && <span className="text-gray-500 whitespace-nowrap">{lineQs(a.parts)}</span>}
        {a.pick && !preview && <span className="ml-auto text-emerald-400 whitespace-nowrap">{ASK_DONE[a.pick]}</span>}
      </div>
      {(!a.pick || preview) && canPick && (
        <div className="flex flex-wrap gap-1.5">
          {choices.map(([k, label, sub]) => (
            <button key={k} onClick={() => onPick(k)}
              className={`px-2 py-0.5 rounded border whitespace-nowrap ${preview && a.pick === k ? 'border-emerald-500 text-emerald-200 bg-emerald-900/40' : k === 'keep' ? 'border-gray-600 text-gray-300 hover:bg-gray-800' : 'border-sky-600/60 text-sky-200 hover:bg-sky-900/40'}`}>
              {label}{sub && <span className="text-gray-400 ml-1">{sub}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function PhotoExtraResult({ ex, phase, usd = false, onPickDiv, onYearDiv, onPickTax = null, onPickTrade = null, onUndo = null, onFixTrade = null, onUndoFix = null }) {
  if (!ex || !(ex.div || ex.trade || ex.fix || ex.taxPlan || ex.usDiv || ex.taxSkip > 0 || ex.divNoName > 0 || ex.divSkip > 0 || ex.usDivSkip > 0)) return null;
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
      {ex.fix && (
        <div className="space-y-1">
          <TradeFixResult plan={ex.fix.plan} money={money} phase={undone && ex.fix.state !== 'ask' ? 'undone' : ex.fix.state}
            onFix={canPick ? onFixTrade : null} onUndo={canPick && ex.fix.undo ? onUndoFix : null} />
          {ex.fix.checks && ex.fix.checks.length > 0 && <p className="text-[11.5px] text-amber-200/90">확인 필요 {ex.fix.checks.length}건 — 정정에서 뺌 · {ex.fix.checks.map(t => `${md(t.date || t.rawDate)} ${t.name || ''} ${t.side === 'buy' ? '매수' : '매도'}${t.qty > 0 ? ` ${qty(t.qty)}주` : ''}`).join(' · ')}</p>}
        </div>
      )}
      {trade && (
        <div className="rounded-lg border border-gray-700/70 bg-gray-900/40 px-3 py-2 space-y-1">
          <p className={undone ? 'text-gray-400' : trade.applied > 0 ? 'text-emerald-300 font-semibold' : 'text-gray-300'}>
            {undone ? '매매 기록을 되돌렸습니다' : trade.applied > 0 ? `매매 ${trade.applied}건을 매매 내역에 기록했습니다 — 계좌 수량·예수금은 그대로` : '매매 — 기록한 것 없음'}
          </p>
          <div className="divide-y divide-gray-800 tabular-nums">
            {trade.results.map((r, i) => (
              <div key={i} className="py-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <span className="text-gray-400">{md(r.date || r.rawDate)}</span>
                <span className="text-gray-200 break-keep">{r.itemName || r.name}</span>
                <span className={`whitespace-nowrap ${r.side === 'buy' ? 'text-red-300' : 'text-blue-300'}`}>{r.side === 'buy' ? '매수' : '매도'}{r.qty > 0 ? ` ${qty(r.qty)}주` : ''}</span>
                {Array.isArray(r.parts) && r.parts.length > 1 && <span className="text-gray-500 whitespace-nowrap">{r.parts.map(x => qty(x[0])).join('·')}</span>}
                {r.price > 0 && <span className="text-gray-400 whitespace-nowrap">{money(r.price)}</span>}
                {r.already > 0 && <span className="text-gray-500 whitespace-nowrap">이미 기록한 줄 {r.already}개 뺌</span>}
                <span className={`ml-auto whitespace-nowrap ${r.status === 'ok' ? 'text-emerald-400' : 'text-amber-300/90'}`}>{TRADE_STATUS_TEXT[r.status] || r.status}</span>
                {r.status === 'check' && r.why && <span className="basis-full text-[11.5px] text-amber-200/80 break-keep">{r.why}</span>}
                {r.status === 'oldmix' && r.gap && !undone && (
                  <span className="basis-full flex justify-end"><TradeGapPick r={r} canPick={canPick && !!onPickTrade} onPick={(k) => onPickTrade(i, k)} money={money} /></span>
                )}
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
              const asks = t.asks || [];
              return (
                <div key={i} className="py-1 space-y-0.5">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <span className="text-gray-200 break-keep">{t.name || t.code}</span>
                    <span className={done ? 'text-emerald-400' : 'text-gray-500'}>{done || (asks.some(a => !a.pick) ? '' : '넣을 것 없음')}</span>
                    {why && <span className="text-gray-500 basis-full">{why}</span>}
                  </div>
                  {asks.length > 0 && !undone && (
                    <div className="rounded-md border border-amber-600/40 bg-amber-950/20 px-2 py-1">
                      <p className="text-amber-300/90">계산기와 수량이 다른 날</p>
                      <div className="divide-y divide-gray-800">
                        {asks.map((a, j) => <TaxAskRow key={j} a={a} canPick={canPick && !!onPickTax} onPick={(k) => onPickTax(i, j, k)} />)}
                      </div>
                    </div>
                  )}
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
