// 세미나 보고서 → 관리자 「노트북 LM 슬라이드」(학습자료) 링크.
// 강연 보고서 프로젝트(claude.ai)가 드라이브 「[000]_세미나 보고서」 폴더에 HTML 보고서를 넣고
// 「링크가 있는 사람 보기」로 공유한다(학습자료 뷰어 /api/study-material 는 공개 파일만 읽는다).
// 관리자가 로그인하면 App 이 이 폴더를 한 번 살펴 SEMINAR_SINCE 이후의 강연 보고서를 목록 맨 위에 더한다.
// 그 전 보고서·다른 종류는 관리자 카드의 「세미나 보고서」 칸에서 골라 더한다.
// ⚠️ import 0 — verify:seminar 가 직접 import.
// ⚠️ 세미나 링크(kind 'seminar')를 지우면 목록에서만 숨긴다(gone) — 드라이브 원본은 프로젝트 것이라 지우지 않고,
//    지운 표시를 남겨야 다음 로그인 때 다시 더해지지 않는다.

export const SEMINAR_FOLDER_ID = '1FrqTSwHD-CypMjHewaZ7o4cVfVs7N5tm';
export const SEMINAR_SINCE = '20261203';
export const SEMINAR_PREFIX = '[세미나] ';

export type SeminarKind = 'lec' | 'an' | 'news' | 'yt' | 'etc';
export const SEMINAR_KIND_LABEL: Record<SeminarKind, string> = {
  lec: '강연', an: '분석', news: '증시 뉴스', yt: '영상 요약', etc: '보고서',
};

export interface SeminarFile { id: string; name: string; modifiedTime?: string; mimeType?: string }
export interface SeminarReport { fileId: string; name: string; title: string; date: string; kind: SeminarKind }
export interface SeminarLink { title: string; url?: string; fileId?: string; createdAt: number; kind?: string; gone?: boolean }

const clean = (s: string) => s.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
const ymd = (iso?: string) => (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).replace(/-/g, '') : '');

// 파일 이름 → 보고서. .html 이 아니면 null.
export function parseSeminarName(f: SeminarFile): SeminarReport | null {
  if (!f || typeof f.id !== 'string' || typeof f.name !== 'string') return null;
  if (!/^[a-zA-Z0-9_-]{10,128}$/.test(f.id)) return null;
  const name = f.name.normalize('NFC');
  if (!/\.html?$/i.test(name)) return null;
  const base = name.replace(/\.html?$/i, '');
  const r = (kind: SeminarKind, date: string, title: string): SeminarReport => ({ fileId: f.id, name, kind, date, title: clean(title) || base });
  let m: RegExpMatchArray | null;
  if ((m = base.match(/^강연보고서_(\d{8})_(.+)$/))) return r('lec', m[1], m[2]);
  if ((m = base.match(/^분석보고서_(\d{8})_(.+)$/))) return r('an', m[1], m[2]);
  if ((m = base.match(/^증시뉴스보고서_(.+)_(\d{8})_\d{4}$/))) return r('news', m[2], m[1]);
  if ((m = base.match(/^(\d{8})_(.+)$/))) return r('yt', m[1], m[2]);
  return r('etc', ymd(f.modifiedTime), base);
}

// 폴더 목록 → 보고서(최근 날짜 먼저). 이름이 같은 파일은 하나만.
export function seminarReportsOf(files: SeminarFile[]): SeminarReport[] {
  const seen = new Set<string>();
  const out: SeminarReport[] = [];
  for (const f of Array.isArray(files) ? files : []) {
    if (f?.mimeType && f.mimeType === 'application/vnd.google-apps.folder') continue;
    const r = parseSeminarName(f);
    if (!r || seen.has(r.fileId)) continue;
    seen.add(r.fileId);
    out.push(r);
  }
  return out.sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.name.localeCompare(b.name));
}

// 보고서의 <title> (없으면 null) — 자동으로 더할 때 링크 이름에 쓴다.
export function htmlTitleOf(html: string): string | null {
  if (typeof html !== 'string') return null;
  const m = html.slice(0, 20000).match(/<title[^>]*>([^<]{1,200})<\/title>/i);
  if (!m) return null;
  const t = m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
  return t || null;
}

export const seminarLinkTitle = (title: string) => SEMINAR_PREFIX + clean(title).normalize('NFC');

// 이미 목록에 있는 파일(지운 표시 포함)
export function linkedFileIds(links: SeminarLink[]): Set<string> {
  return new Set((Array.isArray(links) ? links : []).filter(l => l && typeof l.fileId === 'string').map(l => l.fileId as string));
}

// 로그인 때 스스로 더할 보고서: 강연 보고서 · SEMINAR_SINCE 이후 · 목록에 없는 것(지운 것도 다시 더하지 않음).
export function seminarAutoAdds(links: SeminarLink[], reports: SeminarReport[], since = SEMINAR_SINCE): SeminarReport[] {
  const have = linkedFileIds(links);
  return reports.filter(r => r.kind === 'lec' && r.date >= since && !have.has(r.fileId));
}

// 새 링크(목록 맨 위로). createdAt 은 목록의 열쇠라 겹치지 않게 한다.
export function seminarNewLinks(adds: Array<{ report: SeminarReport; title?: string | null }>, links: SeminarLink[], now: number): SeminarLink[] {
  const used = new Set((Array.isArray(links) ? links : []).map(l => l?.createdAt));
  let t = now;
  return adds.map(({ report, title }) => {
    while (used.has(t)) t -= 1;
    used.add(t);
    const link: SeminarLink = { title: seminarLinkTitle(title || report.title), fileId: report.fileId, createdAt: t, kind: 'seminar' };
    t -= 1;
    return link;
  });
}

// 사용자에게 보이는 목록(지운 세미나 빼고)
export const visibleNotebookLinks = <T extends SeminarLink>(links: T[]): T[] =>
  (Array.isArray(links) ? links : []).filter(l => l && !l.gone);

// 지우기: 세미나는 숨김 표시만, 그 밖은 목록에서 뺌
export function removeNotebookLink<T extends SeminarLink>(links: T[], createdAt: number): T[] {
  return links.flatMap(l => (l.createdAt !== createdAt ? [l] : l.kind === 'seminar' ? [{ ...l, gone: true }] : []));
}

// 보이는 줄끼리 자리 바꾸기(숨긴 줄은 자리를 지킴). 바꿀 수 없으면 null.
export function moveVisibleLink<T extends SeminarLink>(links: T[], createdAt: number, dir: 'up' | 'down'): T[] | null {
  const vis = links.map((l, i) => ({ l, i })).filter(x => !x.l.gone);
  const k = vis.findIndex(x => x.l.createdAt === createdAt);
  const j = dir === 'up' ? k - 1 : k + 1;
  if (k < 0 || j < 0 || j >= vis.length) return null;
  const arr = [...links];
  [arr[vis[k].i], arr[vis[j].i]] = [arr[vis[j].i], arr[vis[k].i]];
  return arr;
}

// 관리자 칸에서 더하기: 지운 표시가 있으면 되살려 맨 위로, 없으면 새 링크.
export function addSeminarLink<T extends SeminarLink>(links: T[], report: SeminarReport, title: string | null, now: number): SeminarLink[] {
  const old = links.find(l => l.fileId === report.fileId);
  if (old && !old.gone) return links;
  const rest = links.filter(l => l.fileId !== report.fileId);
  const link = old ? { ...old, gone: undefined } : seminarNewLinks([{ report, title }], links, now)[0];
  if (old) delete (link as SeminarLink).gone;
  return [link, ...rest];
}
