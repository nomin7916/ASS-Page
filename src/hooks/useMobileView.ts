// @ts-nocheck
import { useEffect, useState } from 'react';
import { MOBILE_QUERY, readMobileTheme, writeMobileTheme, normalizeThemePref, readPcView, writePcView, isMobileViewOn, readMobileMa, writeMobileMa, normalizeMobileMa, readMobileRet, writeMobileRet, normalizeMobileRet, readMobileCmp, writeMobileCmp, normalizeMobileCmp } from '../mobileView';

// 휴대폰 화면 켜짐 판단('PC 화면으로 보기'를 고르지 않았으면 늘) + 배경 고르기. narrow = 화면 폭(돌아가기 단추 모양만). 규칙은 src/mobileView.ts.
const safeLocal = () => { try { return window.localStorage; } catch { return null; } };
const safeSession = () => { try { return window.sessionStorage; } catch { return null; } };
const media = (q) => { try { return window.matchMedia ? window.matchMedia(q) : null; } catch { return null; } };
const listen = (mq, fn) => {
  if (!mq) return () => {};
  if (mq.addEventListener) { mq.addEventListener('change', fn); return () => mq.removeEventListener('change', fn); }
  if (mq.addListener) { mq.addListener(fn); return () => mq.removeListener(fn); }
  return () => {};
};

export function useMobileView() {
  const [narrow, setNarrow] = useState(() => !!media(MOBILE_QUERY)?.matches);
  const [sysDark, setSysDark] = useState(() => { const m = media('(prefers-color-scheme: dark)'); return m ? !!m.matches : true; });
  const [pcView, setPcViewState] = useState(() => readPcView(safeSession()));
  const [themePref, setThemePrefState] = useState(() => readMobileTheme(safeLocal()));

  useEffect(() => {
    const w = media(MOBILE_QUERY);
    const d = media('(prefers-color-scheme: dark)');
    const offW = listen(w, () => setNarrow(!!w.matches));
    const offD = listen(d, () => setSysDark(!!d.matches));
    return () => { offW(); offD(); };
  }, []);

  const setPcView = (on) => { writePcView(safeSession(), !!on); setPcViewState(!!on); };
  const setThemePref = (v) => { writeMobileTheme(safeLocal(), v); setThemePrefState(normalizeThemePref(v)); };

  return { narrow, sysDark, pcView, setPcView, themePref, setThemePref, active: isMobileViewOn(pcView) };
}

// 종목 차트 이동평균선 설정 — 이 기기 저장소 한 칸(규칙·모양은 src/mobileView.ts). [lines, setLines(값 또는 (앞 값) => 새 값)].
export function useMobileChartMa() {
  const [lines, setLinesState] = useState(() => readMobileMa(safeLocal()));
  const setLines = (v) => setLinesState((prev) => {
    const n = normalizeMobileMa(typeof v === 'function' ? v(prev) : v);
    writeMobileMa(safeLocal(), n);
    return n;
  });
  return [lines, setLines];
}

// 「투자수익」 화면의 보기 설정(보일 선 · 기간 · 표 단위 · 표 펼침) — 이 기기 저장소 한 칸(규칙·모양은 src/mobileView.ts).
// 바꿀 때마다 바로 적는다 → 앱을 닫았다 다시 열어도 마지막 상태. [prefs, patch((앞 값) => 새 값 또는 일부 칸)].
export function useMobileReturnPrefs() {
  const [prefs, setPrefsState] = useState(() => readMobileRet(safeLocal()));
  const patch = (v) => setPrefsState((prev) => {
    const raw = typeof v === 'function' ? v(prev) : { ...prev, ...v };
    const n = normalizeMobileRet(raw);
    writeMobileRet(safeLocal(), n);
    return n;
  });
  return [prefs, patch];
}

// 종목 차트의 「비교」 목록(지수·종목) — 이 기기 저장소 한 칸(규칙·모양은 src/mobileView.ts). [cmp, setCmp(값 또는 (앞 값) => 새 값)].
export function useMobileChartCmp() {
  const [cmp, setCmpState] = useState(() => readMobileCmp(safeLocal()));
  const setCmp = (v) => setCmpState((prev) => {
    const n = normalizeMobileCmp(typeof v === 'function' ? v(prev) : v);
    writeMobileCmp(safeLocal(), n);
    return n;
  });
  return [cmp, setCmp];
}
