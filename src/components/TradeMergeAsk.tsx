// @ts-nocheck
// 겹쳐 찍은 주문내역 사진 — 넣기 전 확인(사용자 요청 2026-12-14 「그 날짜에는 몇 개를 매도·매수했다, 맞느냐」).
// 날짜별(최근 먼저) 종목·매수/매도 수량 합 + 줄마다 수량 · 한 번만 센 줄 · 「맞습니다」(한 번) / 「겹친 줄도 따로 세기」 / 「넣지 않음」.
// 계산은 src/photoRoute.ts tradeMergeAsk — 여기는 보여 주기와 단추뿐(사진 맞추기 창·주문내역 사진 창이 함께 씀).
import React from 'react';

const md = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? String(d).slice(5).replace('-', '.') : String(d || '') || '-');
const q = (n) => (Number(n) || 0).toLocaleString('ko-KR', { maximumFractionDigits: 4 });
const rowText = (t) => `${md(t.date || t.rawDate)} ${t.side === 'buy' ? '매수' : '매도'} ${q(t.qty)}주`;

export default function TradeMergeAsk({ ask, onOnce, onAll, onCancel }) {
  if (!ask) return null;
  const altOf = (d) => (ask.alt || []).find(a => a.date === d.date && a.name === d.name && a.side === d.side);
  return (
    <div className="rounded-lg border border-amber-500/50 bg-amber-950/20 px-3 py-2 space-y-2 text-[12.5px]">
      <p className="text-amber-200 font-semibold">사진 {ask.photos}장이 겹칩니다 — 날짜별 매매가 맞습니까?</p>
      <div className="divide-y divide-gray-800 tabular-nums">
        {ask.days.map((d, i) => {
          const a = altOf(d);
          return (
            <div key={i} className="py-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <span className="text-gray-400">{md(d.date)}</span>
              <span className="text-gray-200 break-keep">{d.name}</span>
              <span className={`whitespace-nowrap font-bold ${d.side === 'buy' ? 'text-red-300' : 'text-blue-300'}`}>{d.side === 'buy' ? '매수' : '매도'} {q(d.qty)}주</span>
              {d.parts.length > 1 && <span className="text-gray-500 whitespace-nowrap">{d.parts.map(q).join('·')}</span>}
              {a && a.qty !== d.qty && <span className="text-gray-500 whitespace-nowrap">따로 세면 {q(a.qty)}주</span>}
              {d.check > 0 && <span className="text-amber-300/90 whitespace-nowrap">확인 필요 {d.check}줄</span>}
            </div>
          );
        })}
      </div>
      {ask.seams.length > 0 && <p className="text-gray-300">겹친 줄 {ask.seams.length}개는 한 번만 셌습니다 · {ask.seams.map(rowText).join(' · ')}</p>}
      {ask.doubts.length > 0 && <p className="text-amber-300/90">다른 사진의 똑같은 줄 {ask.doubts.length}개도 한 번만 셌습니다 · {ask.doubts.map(rowText).join(' · ')}</p>}
      <div className="flex flex-wrap gap-2 pt-0.5">
        <button onClick={onOnce} className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold">맞습니다 · 넣기</button>
        <button onClick={onAll} className="h-9 px-3 rounded-lg border border-gray-600 text-gray-200 hover:bg-gray-800">겹친 줄도 따로 세기</button>
        <button onClick={onCancel} className="h-9 px-3 rounded-lg text-gray-400 hover:text-gray-200">넣지 않음</button>
      </div>
    </div>
  );
}
