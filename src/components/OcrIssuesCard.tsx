// @ts-nocheck
// 관리자 페이지 「사진 인식 실패」 카드(2026-12-16 사용자 요청) — 사진 맞추기 창이 남긴 인식 실패 기록(src/ocrLog.ts)과
// Claude 예약 작업의 분석(원인·고칠 곳·시험)을 보고 승인(이대로 고치기)·보류·닫기·다시 분석(메모와 함께)을 고른다.
// 승인한 건은 다음 예약 작업이 앱을 고치고 커밋을 적는다(api/_ocrLog.ts 흐름). 사진은 없다(글자 인식 결과만).
import React, { useEffect, useState } from 'react';
import { RefreshCw, ChevronDown, ChevronRight } from 'lucide-react';
import { fetchOcrIssues, fetchOcrIssue, decideOcrIssue, OCR_ST_TEXT, OCR_KIND_TEXT } from '../ocrLog';

const ST_COLOR = {
  new: 'text-gray-400', analyzed: 'text-amber-300', approved: 'text-sky-300', held: 'text-gray-500', dismissed: 'text-gray-600',
  fixing: 'text-sky-300', fixed: 'text-emerald-400', failed: 'text-red-400',
};
const when = (t) => {
  if (!t) return '';
  const d = new Date(t + 9 * 3_600_000).toISOString();
  return `${d.slice(5, 10).replace('-', '/')} ${d.slice(11, 16)}`;
};

function Detail({ id, onChanged }) {
  const [rec, setRec] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');
  const [showLines, setShowLines] = useState(false);
  useEffect(() => { let alive = true; fetchOcrIssue(id).then(r => { if (alive) setRec(r || false); }); return () => { alive = false; }; }, [id]);
  if (rec === null) return <p className="text-[11px] text-gray-500 px-2 py-1">불러오는 중…</p>;
  if (rec === false) return <p className="text-[11px] text-red-400 px-2 py-1">불러오지 못함</p>;
  const i = rec.issue || {};
  const rp = rec.report;
  const decide = async (d) => {
    setBusy(true); setMsg('');
    const st = await decideOcrIssue(id, d, note);
    setBusy(false);
    if (!st) { setMsg('바꾸지 못함'); return; }
    setRec(r => ({ ...r, st, decide: { at: Date.now(), d, note } }));
    setNote('');
    onChanged();
  };
  const canApprove = ['analyzed', 'held', 'failed'].includes(rec.st) && rp && rp.kind === 'program';
  return (
    <div className="px-2 pb-2 space-y-2 text-[11.5px]">
      <div>
        <p className="text-gray-500">실패 문구 · {i.path === 'ocr→ai' ? '프로그램 → AI' : i.path === 'ai' ? 'AI' : '프로그램'}{i.model ? ` · ${i.model}` : ''}</p>
        <ul className="list-disc pl-4 text-gray-300 space-y-0.5">{(i.msgs || []).map((m, k) => <li key={k} className="break-all">{m}</li>)}</ul>
      </div>
      {rp ? (
        <div className="rounded-md border border-gray-700 bg-gray-950/50 px-2 py-1.5 space-y-1">
          <p className="font-semibold text-gray-200">분석 · {OCR_KIND_TEXT[rp.kind] || rp.kind} <span className="font-normal text-gray-500">{when(rp.at)}</span></p>
          <p className="text-gray-200 whitespace-pre-wrap">{rp.summary}</p>
          {rp.cause && <p className="text-gray-400 whitespace-pre-wrap"><b className="text-gray-300">원인</b> {rp.cause}</p>}
          {rp.fix && <p className="text-gray-400 whitespace-pre-wrap"><b className="text-gray-300">고칠 것</b> {rp.fix}</p>}
          {rp.files && rp.files.length > 0 && <p className="text-gray-500 break-all"><b className="text-gray-400">파일</b> {rp.files.join(' · ')}</p>}
          {rp.test && <p className="text-gray-500 whitespace-pre-wrap"><b className="text-gray-400">시험</b> {rp.test}</p>}
          {rp.risk && <p className="text-gray-500 whitespace-pre-wrap"><b className="text-gray-400">주의</b> {rp.risk}</p>}
        </div>
      ) : <p className="text-gray-500">분석 기다림</p>}
      {rec.done && (
        <p className={rec.done.ok ? 'text-emerald-400' : 'text-red-400'}>
          {rec.done.ok ? `고침 · ${rec.done.commit}` : '고치지 못함'} <span className="text-gray-500">{when(rec.done.at)}</span>
          {rec.done.note && <span className="block text-gray-400 whitespace-pre-wrap">{rec.done.note}</span>}
        </p>
      )}
      {rec.decide && rec.decide.note && <p className="text-gray-500 whitespace-pre-wrap">메모 · {rec.decide.note}</p>}
      {rec.st !== 'fixing' && rec.st !== 'fixed' && (
        <div className="space-y-1.5">
          <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={1000} placeholder="메모(다시 분석·승인할 때 함께 전달)"
            className="w-full bg-gray-800 border border-gray-700 rounded-md px-2 py-1 text-[11.5px] text-gray-200 placeholder-gray-600" />
          <div className="flex flex-wrap gap-1.5">
            {canApprove && <button disabled={busy} onClick={() => decide('approve')} className="px-2.5 py-1 rounded-md bg-sky-700 hover:bg-sky-600 text-white font-bold disabled:opacity-50">승인 — 이대로 고치기</button>}
            {rec.st !== 'held' && rec.st !== 'dismissed' && <button disabled={busy} onClick={() => decide('hold')} className="px-2.5 py-1 rounded-md bg-gray-700 hover:bg-gray-600 text-gray-200 disabled:opacity-50">보류</button>}
            <button disabled={busy} onClick={() => decide('again')} className="px-2.5 py-1 rounded-md bg-gray-700 hover:bg-gray-600 text-gray-200 disabled:opacity-50">다시 분석</button>
            {rec.st !== 'dismissed' && <button disabled={busy} onClick={() => decide('dismiss')} className="px-2.5 py-1 rounded-md bg-gray-800 hover:bg-gray-700 text-gray-400 disabled:opacity-50">닫기</button>}
          </div>
          {msg && <p className="text-red-400">{msg}</p>}
        </div>
      )}
      {(i.photos || []).length > 0 && (
        <div>
          <button onClick={() => setShowLines(v => !v)} className="text-gray-500 underline">글자 인식 결과 {(i.photos || []).reduce((s, p) => s + (p.lines || []).length, 0)}줄</button>
          {showLines && (i.photos || []).map((p, k) => (
            <pre key={k} className="mt-1 max-h-48 overflow-auto bg-gray-950 border border-gray-800 rounded p-1.5 text-[10.5px] text-gray-400 whitespace-pre-wrap">
              {(p.lines || []).map(l => `${l[0]}  (${Math.round(Number(l[1]) * 100)}% · ${Number(l[2]).toFixed(2)},${Number(l[3]).toFixed(2)})`).join('\n')}
            </pre>
          ))}
        </div>
      )}
    </div>
  );
}

export default function OcrIssuesCard() {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState('');
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = async () => { setBusy(true); setData(await fetchOcrIssues()); setBusy(false); };
  useEffect(() => { load(); }, []);
  const items = data && data.items ? data.items : [];
  const shown = all ? items : items.filter(x => !['dismissed', 'fixed'].includes(x.st));
  const waiting = items.filter(x => x.st === 'analyzed').length;
  return (
    <div className="mt-4 bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-amber-300 text-xs font-semibold uppercase tracking-wider">사진 인식 실패{waiting > 0 ? ` · 승인 기다림 ${waiting}` : ''}</p>
        <div className="flex items-center gap-2">
          <button onClick={() => setAll(v => !v)} className="text-[11px] text-gray-400 hover:text-gray-200">{all ? '할 일만' : `전체 ${items.length}`}</button>
          <button onClick={load} disabled={busy} title="새로고침" aria-label="새로고침" className="text-gray-400 hover:text-gray-200 disabled:opacity-40"><RefreshCw size={13} className={busy ? 'animate-spin' : ''} /></button>
        </div>
      </div>
      {data && data.error && <p className="text-[11.5px] text-red-400">{data.error}</p>}
      {data && !data.error && <p className="text-[10.5px] text-gray-600">{data.keyAt ? `예약 작업 열쇠 ${when(data.keyAt)}` : '예약 작업 열쇠 없음'}</p>}
      {data && !data.error && shown.length === 0 && <p className="text-[11.5px] text-gray-500">없음</p>}
      <div className="divide-y divide-gray-800">
        {shown.map(x => (
          <div key={x.id}>
            <button onClick={() => setOpen(o => (o === x.id ? '' : x.id))} className="w-full flex items-start gap-1.5 py-1.5 text-left hover:bg-gray-800/40 rounded">
              {open === x.id ? <ChevronDown size={13} className="mt-0.5 text-gray-500 shrink-0" /> : <ChevronRight size={13} className="mt-0.5 text-gray-500 shrink-0" />}
              <span className="min-w-0 flex-1">
                <span className="text-[11.5px] text-gray-300">{when(x.at)} · {x.acct || '계좌'} · <span className={ST_COLOR[x.st] || ''}>{OCR_ST_TEXT[x.st] || x.st}</span></span>
                <span className="block text-[11px] text-gray-500 truncate">{x.report ? x.report.summary : (x.msgs || [])[0] || ''}</span>
              </span>
            </button>
            {open === x.id && <Detail id={x.id} onChanged={load} />}
          </div>
        ))}
      </div>
    </div>
  );
}
