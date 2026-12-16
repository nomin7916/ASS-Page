// @ts-nocheck
// 관리자 페이지 「인트로 영상」 카드(2026-11-30 사용자 요청) — 인트로 켜기·끄기 · 처음 영상(최신·무작위·순서대로·영상 하나) · 영상마다 게시 · 미리보기.
// 로딩 캐릭터(목록 항목에 char — 2026-12-16)도 같은 줄 · 같은 게시 단추 — 미리보기는 영상 대신 캐릭터(남색 바탕).
// 저장 = /api/intro-settings(모든 사용자 공통 한 칸). 모양·기본값은 src/introVideo.ts(IntroSettings).
import React, { useEffect, useState } from 'react';
import { Play, X } from 'lucide-react';
import { INTRO_VIDEOS, INTRO_VOLUME, normalizeIntroSettings } from '../introVideo';
import { fetchIntroSettingsAdmin, saveIntroSettingsAdmin } from '../introSettingsApi';
import IntroCharacter, { CHAR_COLORS } from './IntroCharacter';

const same = (a, b) => !!a && !!b && a.on === b.on && a.pick === b.pick && a.live.join(',') === b.live.join(',');

export default function IntroSettingsCard() {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    let alive = true;
    fetchIntroSettingsAdmin().then(r => {
      if (!alive) return;
      if (r.error) { setMsg({ type: 'error', text: r.error }); return; }
      setSaved(r.settings);
      setDraft(r.settings);
      if (!r.store) setMsg({ type: 'error', text: '저장소 연결 안 됨' });
    });
    return () => { alive = false; };
  }, []);

  const change = (patch) => {
    setMsg(null);
    // known = 지금 목록 전부 — 빼면 새 영상(3부작)이 '아직 모르는 영상'으로 보여 미게시로 꺼도 다시 켜진다
    setDraft(d => normalizeIntroSettings({ ...d, ...patch, known: INTRO_VIDEOS.map(v => v.id) }));
  };
  const toggleLive = (id) => {
    const live = draft.live.includes(id) ? draft.live.filter(x => x !== id) : [...draft.live, id];
    change({ live });
  };
  const save = async () => {
    setBusy(true);
    const r = await saveIntroSettingsAdmin(draft);
    setBusy(false);
    if (r.error) { setMsg({ type: 'error', text: r.error }); return; }
    setSaved(r.settings);
    setDraft(r.settings);
    setMsg({ type: 'success', text: '저장됨' });
  };

  const liveVids = draft ? INTRO_VIDEOS.filter(v => draft.live.includes(v.id)) : [];
  const pickBtn = (val, label) => {
    const on = draft.pick === val;
    return (
      <button
        key={val}
        type="button"
        onClick={() => change({ pick: val })}
        disabled={!draft.on}
        className={`text-xs px-2.5 py-1 rounded-lg border transition-colors disabled:opacity-40 ${on ? 'bg-sky-700 border-sky-500 text-white' : 'bg-gray-800 border-gray-700 text-gray-300 hover:border-gray-500'}`}
      >
        {label}
      </button>
    );
  };

  return (
    <div className="mt-4 bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-3" data-intro-settings>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sky-300 text-xs font-semibold uppercase tracking-wider">인트로 영상</p>
        {draft && (
          <button
            type="button"
            role="switch"
            aria-checked={draft.on}
            onClick={() => change({ on: !draft.on })}
            className={`text-xs font-semibold px-3 py-1 rounded-full border transition-colors ${draft.on ? 'bg-green-800/70 border-green-500 text-green-100' : 'bg-gray-800 border-gray-600 text-gray-400'}`}
          >
            {draft.on ? '켜짐' : '꺼짐'}
          </button>
        )}
      </div>

      {!draft ? (
        <p className={`text-xs ${msg ? 'text-red-400' : 'text-gray-500'}`}>{msg ? msg.text : '불러오는 중…'}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-gray-400 text-xs mr-1">처음 영상</span>
            {pickBtn('latest', '최신')}
            {pickBtn('random', '무작위')}
            {pickBtn('sequence', '순서대로')}
            {liveVids.map(v => pickBtn(v.id, v.name))}
          </div>

          <ul className="space-y-1.5">
            {INTRO_VIDEOS.map(v => {
              const live = draft.live.includes(v.id);
              return (
                <li key={v.id} className="bg-gray-800 rounded-lg px-3 py-2 flex items-center gap-2">
                  <span aria-hidden="true" className="shrink-0 rounded-full" style={{ width: 10, height: 10, background: v.accent, boxShadow: `0 0 6px rgba(${v.accentRgb}, 0.6)` }} />
                  <span className="text-gray-200 text-xs flex-1 min-w-0 truncate">{v.name}<span className="text-gray-500 ml-1.5">{v.added}</span></span>
                  <button
                    type="button"
                    onClick={() => setPreview(v)}
                    className="shrink-0 flex items-center gap-1 text-gray-300 hover:text-white text-[11px] px-2 py-1 rounded-md bg-gray-700 hover:bg-gray-600"
                    title="미리보기"
                    aria-label={`${v.name} 미리보기`}
                  >
                    <Play size={11} />
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={live}
                    onClick={() => toggleLive(v.id)}
                    className={`shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-md border transition-colors ${live ? 'bg-amber-700/70 border-amber-500 text-amber-50' : 'bg-gray-900 border-gray-600 text-gray-400'}`}
                  >
                    {live ? '게시' : '미게시'}
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={save}
              disabled={busy || same(draft, saved)}
              className="bg-sky-700 hover:bg-sky-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold py-2 px-4 rounded-lg transition-colors"
            >
              {busy ? '저장 중…' : '저장'}
            </button>
            {msg && <span className={`text-xs ${msg.type === 'error' ? 'text-red-400' : 'text-green-400'}`}>{msg.text}</span>}
          </div>
        </>
      )}

      {preview && (
        <div className="fixed inset-0 z-[1100] bg-black/90 flex items-center justify-center p-4" onClick={() => setPreview(null)}>
          <div className="relative w-full max-w-3xl" onClick={e => e.stopPropagation()}>
            {preview.char ? (
              <div className="w-full rounded-lg flex items-center justify-center py-10" style={{ background: CHAR_COLORS.bg }}>
                <IntroCharacter kind={preview.char} size="min(280px, 70vw)" />
              </div>
            ) : (
              <video key={preview.src} src={preview.src} controls autoPlay playsInline onLoadedMetadata={e => { e.currentTarget.volume = INTRO_VOLUME; }} className="w-full max-h-[85vh] rounded-lg bg-black" />
            )}
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="absolute -top-3 -right-3 bg-gray-800 hover:bg-gray-700 text-white rounded-full p-1.5 border border-gray-600"
              aria-label="닫기"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
