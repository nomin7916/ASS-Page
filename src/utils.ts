export const generateId = () => Date.now().toString(36) + Math.random().toString(36).substring(2);

// ── 관리자 공지 ↔ 학습자료 매칭 (공지 클릭 → 자료 열기) ──
// 알림 레코드(id/targetEmail/message/type/createdAt)에는 자료 fileId/url 참조 필드가 없다(시트 스키마 고정).
// 자료 제목은 등록 후 변경 불가(rename UI 없음)이고 발송 메시지에 그 제목이 박히므로, 제목을 안정 키로
// 사용해 복원한다. ⚠️ 부분 문자열 매칭 금지 — '📚 ${title}가 등록되었습니다.'는 한국어 조사 '가'가 제목에
// 공백 없이 붙어('신규' vs '신규가') includes() 매칭이 다른 자료를 오매칭한다.
// → 정확 템플릿 추출 + 정확 일치만 사용.
// 발송측(AdminPage)과 복원측(App/UserInfoBar)이 같은 빌더/파서를 공유해 문구 드리프트로 인한 무음
// 매칭 실패를 막는다. 검증: npm run verify:notice.
// ⚠️ 시장동향 리포트는 이 채널에서 제거됐다 — 유튜브식 '단일 URL 바로가기'로 바뀌어 복원할 자료 목록
// 자체가 없다. 시트에 남은 옛 '__report__' 공지와 벨 이력의 materialChannel:'report' 태그는 아래 세
// 함수에서 전부 null로 떨어져 평문으로만 표시된다(클릭 불가 — 의도된 graceful degradation).
export const notebookNoticeMessage = (title: string) => `📚 ${title}가 등록되었습니다.`;

export const noticeChannelOf = (targetEmail: string): 'notebook' | null =>
  targetEmail === '__notebook__' ? 'notebook' : null;

// 공지 메시지에서 자료 제목 추출. 정확 템플릿만 매칭(임의 텍스트·수동 브로드캐스트·폐지된 리포트 채널은 null).
// 벨 알림이력의 '[관리자 공지] ' 접두사 허용. NFC 정규화 + trim.
export const parseNoticeTitle = (message: string, channel: 'notebook' | null): string | null => {
  if (typeof message !== 'string' || channel !== 'notebook') return null;
  const body = message.replace(/^\[관리자 공지\]\s*/, '');
  const m = body.match(/^📚 (.+)가 등록되었습니다\.$/);
  return m ? m[1].normalize('NFC').trim() : null;
};

// 채널 배열(이미 기능 게이팅된 notebookLinks)에서 메시지 제목과 정확 일치하는 링크 복원.
// 동일 제목 다수 시 refCreatedAt(공지 발송시각)에 가장 근접한 createdAt 선택. 일치 없으면 null(=클릭 불가).
export const resolveNoticeMaterial = (
  links: any[],
  message: string,
  channel: 'notebook' | null,
  refCreatedAt?: number,
): any | null => {
  if (!Array.isArray(links) || links.length === 0) return null;
  const title = parseNoticeTitle(message, channel);
  if (!title) return null;
  const matches = links.filter(l => ((l && l.title) || '').normalize('NFC').trim() === title);
  if (matches.length === 0) return null;
  if (matches.length === 1) return matches[0];
  if (typeof refCreatedAt === 'number') {
    return matches.reduce((best, l) =>
      Math.abs(((l && l.createdAt) || 0) - refCreatedAt) < Math.abs(((best && best.createdAt) || 0) - refCreatedAt) ? l : best
    );
  }
  return matches[0];
};

export const calcPeriodStart = (period: string, latest: string, earliest: string): string | null => {
  if (period === 'custom') return null;
  if (period === 'all') return earliest;
  const d = new Date(latest);
  if      (period === '1w')  d.setDate(d.getDate() - 7);
  else if (period === '1m')  d.setMonth(d.getMonth() - 1);
  else if (period === '2m')  d.setMonth(d.getMonth() - 2);
  else if (period === '3m')  d.setMonth(d.getMonth() - 3);
  else if (period === '6m')  d.setMonth(d.getMonth() - 6);
  else if (period === '1y')  d.setFullYear(d.getFullYear() - 1);
  else if (period === '2y')  d.setFullYear(d.getFullYear() - 2);
  else if (period === '3y')  d.setFullYear(d.getFullYear() - 3);
  else if (period === '4y')  d.setFullYear(d.getFullYear() - 4);
  else if (period === '5y')  d.setFullYear(d.getFullYear() - 5);
  else if (period === '10y') d.setFullYear(d.getFullYear() - 10);
  else return null;
  const start = d.toISOString().split('T')[0];
  return start < earliest ? earliest : start;
};

export const hexToRgba = (hex: string, alpha: number): string | null => {
  if (!hex || typeof hex !== 'string' || hex.length < 7) return null;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

export const blendWithDarkBg = (hex: string, alpha: number, bgHex = '#1e293b'): string => {
  if (!hex || hex.length < 7) return bgHex;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const bgR = parseInt(bgHex.slice(1, 3), 16);
  const bgG = parseInt(bgHex.slice(3, 5), 16);
  const bgB = parseInt(bgHex.slice(5, 7), 16);
  return `rgb(${Math.round(bgR*(1-alpha)+r*alpha)}, ${Math.round(bgG*(1-alpha)+g*alpha)}, ${Math.round(bgB*(1-alpha)+b*alpha)})`;
};

export const isWeekend = (dateStr) => {
  const d = new Date(dateStr + 'T12:00:00');
  return d.getDay() === 0 || d.getDay() === 6;
};

// dateStr(YYYY-MM-DD)에 영업일 n일을 더한 날짜 반환. 주말 및 holidays(YYYY-MM-DD[]) 제외.
export const addBusinessDays = (dateStr: string, n: number, holidays: string[] = []): string => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return '';
  const set = new Set(holidays || []);
  const d = new Date(dateStr + 'T12:00:00');
  let added = 0;
  while (added < n) {
    d.setDate(d.getDate() + 1);
    const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (d.getDay() === 0 || d.getDay() === 6 || set.has(ds)) continue;
    added++;
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// 분배금 지급(예정)일 = 배당락일 + 2영업일 (한국 ETF 기준일 T+2, 휴일 제외)
export const dividendPayDate = (exDate: string, holidays: string[] = []): string =>
  addBusinessDays(exDate, 2, holidays);

// 최근 7일 범위 내 주말 날짜를 이전 기록값으로 채워서 반환 (저장용)
export const fillWeekendGaps = (history, today) => {
  const sorted = [...history].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length < 2) return [];
  const dateSet = new Set(sorted.map(h => h.date));
  const cutoff = new Date(today + 'T12:00:00');
  cutoff.setDate(cutoff.getDate() - 7);
  const cutoffStr = cutoff.toISOString().split('T')[0];
  const fills = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const curr = sorted[i];
    if (curr.date < cutoffStr) continue;
    const nextDate = sorted[i + 1].date;
    const d = new Date(curr.date + 'T12:00:00');
    d.setDate(d.getDate() + 1);
    while (d.toISOString().split('T')[0] < nextDate) {
      const ds = d.toISOString().split('T')[0];
      if (!dateSet.has(ds) && isWeekend(ds)) {
        fills.push({ date: ds, evalAmount: curr.evalAmount, principal: curr.principal, isFixed: false });
        dateSet.add(ds);
      }
      d.setDate(d.getDate() + 1);
    }
  }
  return fills;
};

// 주말 + 공휴일 날짜를 이전 거래일 값으로 채워서 반환
// 연속 두 레코드 사이 간격이 30일 초과이면 비정상 갭으로 보고 스킵
export const fillNonTradingGaps = (history, krHolidays = [], usHolidays = [], accountType = 'portfolio') => {
  const isNonTrading = (dateStr) => {
    const day = new Date(dateStr + 'T12:00:00').getDay();
    if (day === 0 || day === 6) return true;
    return accountType === 'overseas' ? usHolidays.includes(dateStr) : krHolidays.includes(dateStr);
  };
  const sorted = [...history].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length < 2) return [];
  const dateSet = new Set(sorted.map(h => h.date));
  const fills = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const curr = sorted[i];
    const next = sorted[i + 1];
    const gapMs = new Date(next.date + 'T12:00:00').getTime() - new Date(curr.date + 'T12:00:00').getTime();
    if (gapMs > 30 * 86400000) continue;
    const d = new Date(curr.date + 'T12:00:00');
    d.setDate(d.getDate() + 1);
    while (d.toISOString().split('T')[0] < next.date) {
      const ds = d.toISOString().split('T')[0];
      if (!dateSet.has(ds) && isNonTrading(ds)) {
        fills.push({ date: ds, evalAmount: curr.evalAmount, principal: curr.principal, isFixed: false });
        dateSet.add(ds);
      }
      d.setDate(d.getDate() + 1);
    }
  }
  return fills;
};

// 같은 날짜 history 레코드 중복 제거 — 날짜당 1건만 유지(시계열은 날짜당 단일 값이 정상).
// 우선순위: 실시간 권위값(isFixed:false & evalAmount>0) > 확정값(isFixed:true & adjustedAmount 있음) > 순수 백필.
// 동순위는 나중(배열 뒤) 값을 채택. 등장 순서는 날짜 첫 등장 기준으로 보존.
// 중복이 없으면 원본 배열을 그대로 반환(불필요한 재생성 방지).
// date가 없는 레코드는 시계열에서 무의미하므로 의도적으로 폐기한다.
// 검증: npm run verify:history
export const dedupeHistoryByDate = (history) => {
  if (!Array.isArray(history) || history.length < 2) return history;
  const rank = (h) => {
    if (!h?.isFixed && cleanNum(h?.evalAmount) > 0) return 2;
    if (h?.isFixed && h?.adjustedAmount !== undefined) return 1;
    return 0;
  };
  const best = new Map();
  for (const h of history) {
    if (!h?.date) continue;
    const cur = best.get(h.date);
    if (!cur || rank(h) >= rank(cur)) best.set(h.date, h);
  }
  if (best.size === history.length) return history;
  const seen = new Set();
  const out = [];
  for (const h of history) {
    if (!h?.date || seen.has(h.date)) continue;
    seen.add(h.date);
    out.push(best.get(h.date));
  }
  return out;
};

// 분배금 현황 헤더 사이트 링크를 항상 7슬롯 { initial, url }로 정규화(로드 방어).
export const DIVIDEND_LINK_COUNT = 7;
export const normalizeDividendLinks = (raw) => {
  const src = Array.isArray(raw) ? raw : [];
  return Array.from({ length: DIVIDEND_LINK_COUNT }, (_, i) => ({
    initial: String(src[i]?.initial ?? '').slice(0, 1),
    url: String(src[i]?.url ?? ''),
  }));
};

// 관리자가 공유한 분배금 링크(배열 또는 JSON 문자열) 해석.
// 키가 없거나 빈 배열이면 null = '공유값 없음'(Apps Script 미갱신·관리자 미배포) — 사용자 링크를 건드리지 않는다.
export const parseSharedDividendLinks = (raw) => {
  let arr = raw;
  if (typeof arr === 'string') { try { arr = JSON.parse(arr); } catch { return null; } }
  if (!Array.isArray(arr) || arr.length === 0) return null;
  return normalizeDividendLinks(arr);
};

// 관리자 공유 링크를 사용자 링크에 칸별로 병합(사용자 확정 2026-10: 기본값 + 사용자 수정 가능).
// - 처음(seen 없음): 사용자 칸이 비어 있는 곳만 관리자 값으로 채운다 — 이미 넣어 둔 개인 링크는 지우지 않는다.
// - 이후: 관리자 값이 지난번 반영값(seen)과 달라진 칸만 관리자 값으로 덮는다(사용자가 고친 다른 칸은 유지).
// 결과의 seen은 언제나 이번 공유값이다. shared가 없으면 null(아무것도 바꾸지 않는다).
export const mergeSharedDividendLinks = (userRaw, shared, seenRaw) => {
  if (!Array.isArray(shared) || shared.length === 0) return null;
  const user = normalizeDividendLinks(userRaw);
  const next = normalizeDividendLinks(shared);
  const seen = Array.isArray(seenRaw) && seenRaw.length > 0 ? normalizeDividendLinks(seenRaw) : null;
  const same = (a, b) => a.initial === b.initial && a.url === b.url;
  const links = user.map((u, i) => {
    if (seen) return same(next[i], seen[i]) ? u : next[i];
    return (!u.initial && !u.url.trim()) ? next[i] : u;
  });
  return {
    links,
    seen: next,
    changed: links.some((s, i) => !same(s, user[i])),
    seenChanged: !seen || next.some((s, i) => !same(s, seen[i])),
  };
};

// 관리자 분배금 링크는 설정 시트 'reportLinks' 행에 함께 싣는다 — 배포된 Apps Script의 setSettings 허용 목록에
// 새 키(dividendLinks)가 없어 재배포 전까지 거부되기 때문이다(리포트 링크가 같은 이유로 이 키를 재사용한다).
// 행 = [리포트 항목({title,url})…, 분배금 항목({title, dividendLinks:[7칸]})]. 분배금 항목엔 url 키가 없어
// 리포트 URL을 고르는 쪽(첫 url 항목)이 무시한다 — 분배금 항목에 url 키를 넣지 말 것.
const DIVIDEND_LINKS_ENTRY_TITLE = '분배금 사이트 링크(관리자 공유)';
const isDividendLinksEntry = (e) => !!e && typeof e === 'object' && Array.isArray(e.dividendLinks);
const parseSheetRow = (row) => {
  if (typeof row === 'string') { try { return JSON.parse(row); } catch { return null; } }
  return row;
};
export const sharedDividendLinksFromReportRow = (row) => {
  const arr = parseSheetRow(row);
  if (!Array.isArray(arr)) return null;
  const hit = arr.find(isDividendLinksEntry);
  return hit ? parseSharedDividendLinks(hit.dividendLinks) : null;
};
// patch.report가 오면 리포트 항목만, patch.dividendLinks가 오면 분배금 항목만 바꾸고 나머지는 시트 값 그대로 둔다.
export const patchReportRow = (row, patch) => {
  const parsed = parseSheetRow(row);
  const arr = Array.isArray(parsed) ? parsed : [];
  const report = Array.isArray(patch?.report) ? patch.report : arr.filter(e => !isDividendLinksEntry(e));
  const div = Array.isArray(patch?.dividendLinks)
    ? { title: DIVIDEND_LINKS_ENTRY_TITLE, dividendLinks: normalizeDividendLinks(patch.dividendLinks) }
    : arr.find(isDividendLinksEntry);
  return div ? [...report, div] : report;
};

// YYYY-MM-DD 문자열이 **실제 달력에 존재하는 날짜**인지 검사.
// ⚠️ 정규식(`^\d{4}-\d{2}-\d{2}$`)만으로는 부족하다 — 2026-13-45 같은 값이 통과해 메모 달력의
// 날짜 키로 들어가면 CalendarModal이 실제 날짜로만 셀을 그리므로(dayKeyOf) 그 기록은 화면에
// 영원히 안 보이고 삭제도 못 하는 유령이 된다. `new Date(y, m, 0).getDate()`로 그 달의 실제
// 일수를 계산(윤년 자동 처리) — `new Date('2026-02-30')` 류의 롤오버 파싱에 의존하지 않는다.
export const isValidIsoDate = (s) => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(y, m, 0).getDate();
};

export const cleanNum = (val) => {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') return val;
  const parsed = parseFloat(String(val).replace(/[^0-9.-]+/g, ''));
  return isNaN(parsed) || !isFinite(parsed) ? 0 : parsed;
};

// IEEE754 왕복 잔차 정리(유효숫자 15자리). 14505.01/288*288 = 14505.009999999998 → 14505.01.
// 15자리 이하로 표현되는 정상 값에는 no-op이다.
export const round15 = (n) => (Number.isFinite(n) ? Number(n.toPrecision(15)) : 0);

// ── 해외계좌 투자금액(USD) ────────────────────────────────────────────────────────
// 해외 주식 행의 '투자금액'은 **사용자가 직접 입력해 저장하는 값**이다(item.investAmountUsd, USD).
// 보유수량과 마찬가지로 상대에서 자동 산출하지 않는다(국내 행과 같은 계약).
// 과거엔 저장 필드가 없어 화면이 `purchasePrice × quantity`를 렌더하고 blur에 purchasePrice만
// 기록했다. 그래서 ① 14505.01 입력 → 50.36461805…를 저장했다 되곱해 14505.009999999998로 돌아오고
// ② 수량만 고쳐도 총액이 저절로 바뀌었다. 둘 다 "직접 입력 칸" 계약 위반이라 저장값으로 전환했다.
//
// ⚠️ 저장 필드를 `investAmount`가 아니라 **신규 `investAmountUsd`** 로 둔 것은 의도다 — 합치지 말 것:
//   ① 해외 항목의 `investAmount`에는 **원화 잔존값**이 남아 있을 수 있다(레거시·PasteModal 임포트).
//      거기에 사용자 입력을 얹으면 값만 보고 원화인지 USD인지 구분할 수 없고, 수량 편집 시 미러
//      재산출이 그 원화값을 purchasePrice로 세탁해 아래 `bookCostOf(costBasisOnly)` 방어선을 정확히
//      우회한다(통합 장부 ≈1,390배 오염 → 흡수 판정·누적 TWR 영구 오염).
//   ② `snapshotCompositionKey`는 `investAmount`를 담고 `purchasePrice`는 담지 않는다. `investAmount`에
//      쓰면 **원가 정정만 해도 새 보유 스냅샷**이 생겨 원장 흐름이 0인 날 bookDelta가 점프하고,
//      그 하루가 흡수 판정을 뒤집어 이후 최대 15행(CARRY_MAX_ROWS)의 일간 지표가 '-'로 잠긴다.
//   신규 필드는 두 함정을 구조적으로 회피한다(레거시 점유자 없음 + 구성 지문 밖).
//
// ⚠️ `purchasePrice`는 **파생 미러**(= investAmountUsd / quantity)로 함께 기록된다. 해외 원가 소비자
//    (usePortfolioData·useIntegratedData·bookCostOf costBasisOnly·handleSort·이관)는 전부
//    `purchasePrice × quantity`를 읽으므로 그쪽은 한 줄도 고치지 않는다. 이 미러가 설계의 유일한
//    정합성 근거다 — 금액·수량 **두 편집 경로 모두**에서 반드시 동시에 갱신할 것
//    (`usePortfolioState.handleUpdate`가 유일한 쓰기 지점).

// 저장된 사용자 입력(USD). 입력이 없으면 null(=레거시 행). 0도 유효한 입력이라 0과 미입력을 구분한다.
export const overseasInvestInput = (item) => {
  const v = item?.investAmountUsd;
  if (v === null || v === undefined || v === '') return null;
  const n = cleanNum(v);
  return Number.isFinite(n) ? n : null;
};

// 해외 행 투자금액(USD)의 단일 소스. 저장된 입력이 있으면 그대로, 없으면 레거시 폴백.
// ⚠️ 폴백에 round15를 씌우는 이유: 옛 UI가 만든 행은 단가가 이미 나눗셈 결과라 되곱하면
//    14505.009999999998이 나온다. 표시는 formatUSD(2자리)라 가려지지만 편집 초안(String)에는
//    그대로 노출돼 "고쳤는데 그대로다"가 된다.
export const overseasInvestAmount = (item) =>
  overseasInvestInput(item) ?? round15(cleanNum(item?.purchasePrice) * cleanNum(item?.quantity));

// ── 해외계좌의 원화 예수금 (2026-09 사용자 요청) ────────────────────────────────
// 해외계좌는 예수금·투자금액·원금·원장이 **전부 USD 단일 프레임**인데, 증권사 계좌에는
// 환전 전 원화가 함께 남는다. 그 원화를 담는 **별도 필드**가 item.depositAmountKrw다.
// ⚠️ depositAmount(USD)에 합치지 말 것 — 한 필드에 두 통화가 섞이면 환율을 곱해야 할 몫과
//    곱하면 안 되는 몫을 구분할 수 없어, 평가액이 조용히 ≈1,355배 어긋난다.
// ⚠️ 비해외 계좌에서는 **항상 0**으로 읽는다(계좌 타입이 바뀌어도 잔존값이 이중 계상되지 않게).
//    국내 계좌의 예수금은 그 자체가 원화라 이 필드가 생길 이유가 없다.
export const depositKrwOf = (item, isOverseas) =>
  isOverseas ? cleanNum(item?.depositAmountKrw) : 0;

// 예수금 행의 평가액(**원화 프레임**) = USD 예수금 × 환율 + 원화 예수금.
// ⚠️ 예수금을 더하는 모든 경로가 이 함수 하나를 공유한다(손복제 금지) — 갈리면 같은 계좌의
//    표 TOTAL·요약 카드·통합 대시보드·추이표가 서로 다른 총자산을 표시한다.
// ⚠️ 원화 예수금이 없으면(=기존 모든 계좌) 반환값이 종전과 한 비트도 다르지 않다(하위호환의 축).
export const depositRowEval = (item, fxRate = 1, isOverseas = false) =>
  cleanNum(item?.depositAmount) * (fxRate || 1) + depositKrwOf(item, isOverseas);

// ── 수동 현금 행 (2026-10 사용자 요청 — 아주 이례적인 경우 전용) ──────────────────────
// 시세가 없는 현금성 자산을 종목 표에 한 줄로 적어 두는 용도. **네 조건을 전부** 만족하는 주식 행만
// '투자금액 = 평가금액'으로 평가한다(하나라도 빠지면 종전대로 수량 × 현재가):
//   ① 구분(category) = '현금'  ② 종목코드 없음  ③ 보유수량 정확히 1  ④ 투자금액 > 0
// ⚠️ 조건을 느슨하게 하지 말 것 — 코드를 아직 안 넣은 일반 종목 행이 조용히 투자금액으로 평가되면
//    그 행의 평가액·수익률이 거짓이 된다. 사용자가 '여러 조건이 다 맞을 때만'을 명시했다.
// ⚠️ 해외·금현물 계좌는 대상이 아니다: 해외 행의 `investAmount`는 원화 잔존값일 수 있는 미사용 필드라
//    (저장 필드는 investAmountUsd) 그대로 쓰면 ≈1,390배 오염되고, 금현물 행은 코드가 원래 없다.
// ⚠️ 평가액을 만드는 **모든 경로가 이 두 함수를 공유**한다(usePortfolioData·useIntegratedData·
//    useStockData·calcPortfolioEvalDetail·App 펀드 자동기록) — 손복제하면 표 TOTAL·통합 대시보드·
//    추이표가 서로 다른 총자산을 표시한다.
export const MANUAL_CASH_CATEGORY = '현금';
// 계좌 타입과 무관한 '모양' 판정 — 스냅샷 구성 지문(snapshotCompositionKey)이 쓴다.
export const isManualCashShape = (item) => {
  if (!item) return false;
  const type = item.type || 'stock';
  if (type !== 'stock') return false;
  if (String(item.category ?? '').trim() !== MANUAL_CASH_CATEGORY) return false;
  if (String(item.code ?? '').trim() !== '') return false;
  if (cleanNum(item.quantity) !== 1) return false;
  return cleanNum(item.investAmount) > 0;
};
export const isManualCashRow = (item, accountType?) =>
  accountType !== 'overseas' && accountType !== 'gold' && isManualCashShape(item);
// 수동 현금 행의 평가액(원화) = 투자금액. 대상 계좌가 원화 계좌뿐이라 환율을 곱하지 않는다.
export const manualCashEval = (item) => cleanNum(item?.investAmount);

// ── 통화 분리 원칙 (2026-09 사용자 확정 — 되돌리지 말 것) ──────────────────────
// 원화 예수금은 **달러 계산에 환산해 넣지 않는다.** 원화는 환율과 무관하게 금액이 고정인데,
// 달러로 환산해 더하면 환율이 움직일 때마다 달러 평가액·달러 수익률이 원화 몫만큼 흔들린다
// (환전하지 않은 현금에 가짜 환차손익이 생긴다). 그래서
//   달러 평가액      = 달러 자산만 (주식 + 달러 예수금)
//   원화 예수금      = 원화 그대로
//   총 평가액(원화)  = 달러 자산 × 환율 + 원화 예수금
// ⚠️ 원화 프레임 합계(depositRowEval·calcPortfolioEvalDetail.total·totals.totalEval)에서 달러를
//    되돌릴 때는 반드시 usdOfKrwFrame을 쓴다 — `합계 ÷ 환율`로 되돌리면 원화 몫이 달러로 환산돼
//    섞인다(옛 depositRowNative·overseasUsdEvalAt(fxAt)이 그 형태라 삭제했다).
// ⚠️ 원화 예수금은 투자원금이 아니므로 **원금 대비 수익(률)에서도 뺀다** — 평가에만 넣고 원금에
//    없으면 원화 입금액이 통째로 '수익'으로 찍힌다.
export const depositKrwTotalOf = (items, isOverseas) =>
  (items || []).reduce((s, it) => s + (it?.type === 'deposit' ? depositKrwOf(it, isOverseas) : 0), 0);

// 원화 프레임 값 → **달러 자산만의** 달러 금액 = (값 − 원화 예수금) ÷ 환율.
// 원화 예수금이 0이면 `값 ÷ 환율`과 같다(하위호환의 축).
export const usdOfKrwFrame = (krwFrameValue, krwCash, fxRate) =>
  (cleanNum(krwFrameValue) - cleanNum(krwCash)) / (cleanNum(fxRate) || 1);

// 원장(입출금 내역) 행이 원화로 입력된 행인가. 필드가 없으면 종전대로 USD 행.
export const isKrwLedgerRow = (row) => row?.currency === 'KRW';

// ── 입출금 내역 표 = 날짜순 누적 합계 · 최신 날짜 우선 표시 (2026-09 사용자 보고) ──
// 저장 배열은 **입력 순서**(새 행을 앞에 붙인다)라, 오늘 입금을 먼저 적고 과거 입금을 나중에 적으면
// 배열이 [과거, 오늘] 순이 된다. 옛 코드는 그 배열 순서대로 합계를 쌓아서 **나중에 적은 과거 날짜
// 행에 총합계가 찍혔고**, 기본 표시도 과거 날짜가 위로 왔다.
// → 합계는 **날짜 오름차순**으로 쌓고(같은 날짜는 먼저 입력한 행부터), 표시는 그 정확한 역순이다
//   (최신 날짜가 맨 위 · 맨 윗줄 합계 = 총합계).
// ⚠️ 저장 배열 순서는 건드리지 않는다(표시 전용 파생) — 편집은 `originalIndex`로 저장 배열을 가리킨다.
// ⚠️ 날짜가 빈 행은 가장 오래된 것으로 본다(맨 아래). 날짜 비교는 ISO 문자열 비교(cumDepositsUpTo와 같은 규약).
// ⚠️ 누적 규칙은 종전 그대로 — noPrincipal(미반영) 행은 더하지 않고, 원화 행은 달러와 **따로** 쌓는다.
export const ledgerRowsWithRunningSum = (rows) => {
  const list = Array.isArray(rows) ? rows : [];
  // 저장 인덱스가 클수록 먼저 입력한 행 → 같은 날짜에서는 인덱스가 큰 행부터 누적한다.
  const order = list.map((_, i) => i).sort((a, b) => {
    const da = String(list[a]?.date || ''), db = String(list[b]?.date || '');
    if (da !== db) return da < db ? -1 : 1;
    return b - a;
  });
  let runSum = 0, runKrw = 0;
  const asc = order.map(i => {
    const h = list[i];
    if (!h?.noPrincipal) {
      if (isKrwLedgerRow(h)) runKrw += cleanNum(h?.amount);
      else runSum += cleanNum(h?.amount);
    }
    return { ...h, cumulative: runSum, cumulativeKrw: runKrw, originalIndex: i };
  });
  return asc.reverse();
};

// 입출금 표의 정렬 머리글(일자·금액). 입력은 ledgerRowsWithRunningSum 결과(최신 날짜 우선).
// 일자 정렬은 비교 정렬이 아니라 **기본 순서 / 그 정확한 역순**으로 낸다 — 같은 날짜 여러 건이
// 오름·내림에서 정확히 뒤집혀야 합계 열이 위아래로 단조롭게 읽힌다. 설정이 없으면 기본 순서.
export const sortLedgerRows = (rowsDesc, config) => {
  const list = Array.isArray(rowsDesc) ? rowsDesc : [];
  const dir = config?.direction === 1 ? 1 : -1;
  if (config?.key === 'amount') return [...list].sort((a, b) => (cleanNum(a.amount) - cleanNum(b.amount)) * dir);
  if (config?.key === 'date' && dir === 1) return [...list].reverse();
  return list;
};

// 입출금 내역 누적합 — 특정 날짜까지 (포함). "anchor + delta" 모델용.
// overseas 계좌는 amount가 USD이므로 fxRate 곱하지 않고 USD 합산.
// 비overseas 계좌도 fxRate=1이므로 동일 결과.
// ⚠️ 원화 행(currency:'KRW')은 **투자원금에서 제외**한다(2026-09 사용자 확정) — 환전 전 원화는
//    아직 투자하지 않은 대기 자금이라는 규약. 단위가 다르기도 해서(원화 vs USD) 그대로 더하면
//    원금이 ≈1,355배 오염된다. 흐름(externalFlowInRange)에서는 반대로 **포함**한다(입금일에
//    가짜 수익이 찍히지 않게) — 두 함수를 합치지 말 것.
const cumDepositsUpTo = (date, depositHistory, depositHistory2) => {
  let cum = 0;
  for (const d of depositHistory || []) {
    if ((d.date || '') > date) continue;
    if (isKrwLedgerRow(d)) continue;
    if (!d.noPrincipal) cum += cleanNum(d.amount);
  }
  for (const w of depositHistory2 || []) {
    if ((w.date || '') > date) continue;
    if (isKrwLedgerRow(w)) continue;
    if (!w.noPrincipal) {
      const deducted = w.principalDeducted != null ? cleanNum(w.principalDeducted) : cleanNum(w.amount);
      cum -= deducted;
    }
  }
  return cum;
};

// 개별 계좌 일간 지표용 순 외부현금흐름 — (fromExclusive, toInclusive] 반개구간.
// 통합(useIntegratedData의 원장 집계)과 같은 규칙: 입금은 noPrincipal(배당·이자) 제외, 출금은 전액.
// ⚠️ cumDepositsUpTo(원금 산출용)와 절대 합치지 말 것 — 출금 규칙이 다르다. 원금은
//    principalDeducted·noPrincipal을 반영하지만, 현금흐름은 실제로 계좌를 빠져나간 전액이다.
// rateOf: 행 → 환율(해외계좌는 d.fxRate, 국내는 1). 미전달 시 1(원화 계좌).
// ⚠️ 원화 행(currency:'KRW')은 **rateOf가 있을 때만** 집계한다(fail-safe). 그 행의 amount는
//    원화인데 호출부의 프레임은 USD일 수도 원화일 수도 있어, rateOf 없이 더하면 어느 쪽이든
//    단위가 조용히 어긋난다(USD 프레임에 원화를 더하면 ≈1,355배). 원화 행을 흐름에 넣으려는
//    호출부는 반드시 rateOf에서 그 행을 자기 프레임으로 환산할 것 —
//    원화 프레임이면 1, USD 프레임이면 1/그날환율.
export const externalFlowInRange = (depositHistory, depositHistory2, fromExclusive, toInclusive, rateOf) => {
  const hasRate = typeof rateOf === 'function';
  const rate = hasRate ? rateOf : () => 1;
  const skipKrw = (row) => isKrwLedgerRow(row) && !hasRate;
  let inFlow = 0, outFlow = 0, memoNet = 0;
  const inRange = (dt) => dt && dt > (fromExclusive || '') && dt <= (toInclusive || '');
  // ⚠️ Math.abs 금지 — DepositPanel은 음수 '정정 행'을 빨간 글씨로 명시 지원한다
  //    (DepositPanel.tsx 금액 셀: cleanNum(h.amount) >= 0 ? 파랑 : 빨강).
  //    abs를 씌우면 마이너스 입금이 유입으로 뒤집혀 오차가 원장 금액의 2배가 된다.
  //    코드베이스의 다른 모든 원장 소비자(cumDepositsUpTo·portfolioPrincipalData·
  //    intDepositEvents·depositWithSum)가 부호 있는 합을 쓰므로 여기도 부호를 보존한다.
  for (const d of depositHistory || []) {
    if (!d || !inRange(d.date || '') || skipKrw(d)) continue;
    const v = cleanNum(d.amount) * rate(d);
    if (d.noPrincipal) { memoNet += v; continue; }
    if (v > 0) inFlow += v; else if (v < 0) outFlow += -v;
  }
  for (const w of depositHistory2 || []) {
    if (!w || !inRange(w.date || '') || skipKrw(w)) continue;
    const v = cleanNum(w.amount) * rate(w);
    // ⚠️ **출금도 `noPrincipal`이면 흐름에서 제외**(2026-09 사용자 확정 — 되돌리지 말 것).
    //    '원금 비영향' 표시는 그 행을 **어떤 집계에도 넣지 않는 순수 메모**로 쓰겠다는 뜻이다.
    //    분배금은 계좌가 낸 수익이지만 언제 어디에 쓸지는 사용자가 정하므로, 그 이동을 기록만 하고
    //    성과 계산에서는 빼겠다는 것. 다른 소비자(원금·누적 합계·차트 마커·자산검증)는 이미 전부
    //    제외하고 있었고 **흐름만 예외**였다 — 그 비대칭을 없앤다.
    if (w.noPrincipal) { memoNet -= v; continue; }
    if (v > 0) outFlow += v; else if (v < 0) inFlow += -v;
  }
  // memoNet = Σ(미반영 입금) − Σ(미반영 출금), 부호 보존. **흐름이 아니다** — 장부(예수금) 관측을
  // 보정하는 용도뿐이다(같은 날 실제 외부 흐름이 함께 있을 때만 의미가 있다).
  return { in: inFlow, out: outFlow, net: inFlow - outFlow, memoNet };
};

// 해외계좌 원장 행 → **원화 프레임** 환산 배율(externalFlowInRange·통합 집계의 rateOf).
// ⚠️ 원화 행(currency:'KRW')은 이미 원화라 배율 1이다 — 여기서 걸러내지 않으면 `d.fxRate ||
//    라이브환율` 폴백이 원화 금액에 환율을 곱해 흐름이 ≈1,355배로 부풀고, 그 값이 ΔV와
//    상쇄되지 않아 입금일 손익이 통째로 뒤집힌다(원화 행은 fxRate를 저장하지 않으므로
//    폴백에 그대로 걸린다).
// ⚠️ 날짜별 환율을 1순위로 쓴다 — 원장의 d.fxRate는 '행 생성 시점' 환율로 박제되므로 소급
//    입력 시 V(날짜별 환율 재계산)와 어긋나 그날 가짜 손익이 남는다.
// ⚠️ 추이표(HistoryPanel)·CSV(buildHistoryCSV 호출부)·통합(useIntegratedData)이 **이 한 함수를
//    공유**해야 같은 날짜에 세 화면의 흐름이 갈리지 않는다. 손복제 금지.
export const krwFlowRateOf = (indicatorHistoryMap, liveFx) => (d) =>
  isKrwLedgerRow(d)
    ? 1
    : (getClosestValue(indicatorHistoryMap?.usdkrw, d?.date) || cleanNum(d?.fxRate) || cleanNum(liveFx) || 1);

// 일간 수익률(%) — 유입은 기초(BOD)·유출은 기말(EOD) 가중한 Modified Dietz.
// 통합 대시보드·개별 계좌·CSV가 전부 이 한 함수를 공유해야 값이 어긋나지 않는다.
//   분모를 prevEval로만 두면 소액 계좌에 대형 입금 시 수익률이 폭발하고(고치려던 버그의 재발),
//   유출까지 분모에 넣으면 전액 출금일에 분모가 0이 되어 그날 실수익이 소실된다.
export const dailyFlowAdjustedRate = (prevEval, curEval, flowIn, flowOut) => {
  const base = (prevEval || 0) + (flowIn || 0);
  if (!(base > 0)) return 0;
  const r = (((curEval || 0) + (flowOut || 0)) / base - 1) * 100;
  return Number.isFinite(r) ? r : 0;
};

// 일간 지표 보류 판정 — 원장에 기록된 흐름이 아직 평가액에 반영되지 않은 날을 잡아낸다.
// 판정 근거는 **'V가 그 흐름을 담고 있다고 볼 수 있는가'** 하나다:
//   흐름이 반영됐다면 ΔV는 최소한 흐름의 절반 규모로 움직인다.
//   반영 안 됐다면 ΔV는 시장 변동분뿐이라 흐름 대비 무시할 수준에 머문다.
//   비거래일 carry-forward 행(주말·휴장)은 ΔV가 **정확히 0**이라 항상 여기에 걸린다 — 주 경로다.
// ⚠️ 되돌리지 말아야 할 두 가지 오답:
//   (a) '|ΔV| < |흐름|×5%' — 창이 ±0.37%뿐이라 시장이 조금만 움직여도 보류가 풀려 가짜 대손실.
//   (b) '|ΔV − 흐름| > 전일V×5%' — 흐름이 이미 반영된 날에도 '손익이 크면' 보류해(crypto +10%일 등)
//       그 흐름을 다음 날 한 번 더 차감했고, 반대로 전일V의 5% 미만인 미반영 흐름은 놓쳤다.
const MATERIAL_FLOW_RATIO = 0.01;  // 이 비율 이하의 소액 흐름은 (거래일에 한해) 판정 대상 아님
const ABSORBED_RATIO = 0.5;        // 흐름 방향으로 절반 이상 움직였으면 '반영됨'으로 본다
// bookDelta(장부액 변화, 있으면 우선) — 없으면 ΔV 휴리스틱으로 폴백해 기존 동작을 그대로 유지한다.
//
// 반환 사유(⚠️ 판정 순서 자체는 종전과 한 줄도 다르지 않다 — boolean이 사유 문자열로 넓어졌을 뿐):
//   null              보류 아님
//   'no-data'         비교 대상이 없음
//   'frozen'          ΔV === 0 (비거래일 carry-forward). 장부는 움직였거나 알 수 없음
//   'frozen-idle'     ΔV === 0 **이고** 장부도 그대로 → 그날은 정말 아무 일도 없었다
//   'unreflected-idle' 장부가 **한 푼도** 안 움직였다(bookDelta === 0) → 흐름이 확정적으로 V 밖
//   'unreflected'     그 외 미반영 판정(관측이 애매하거나 ΔV 추측)
//
// ⚠️ `*-idle`(bookDelta === 0)과 그냥 `unreflected`를 절대 합치지 말 것.
//    평가액(buildCloseEvalSeries)과 장부액(buildBookCostSeries)은 **같은 resolveHoldings 스냅샷**을
//    읽으므로, bookDelta가 정확히 0이면 예수금·수량·매입원가가 전부 그대로 = ΔV는 순수 시세 변동이고
//    흐름은 1원도 V에 없다(구조적 보장). 반면 bookDelta가 0이 아니면 구성이 바뀐 것이고 그 변화가
//    흐름의 어느 부분인지 알 수 없다 — 이관은 **시가**로 나가는데 장부는 **원가**만 빠지고
//    (실측: 시가 6,000만 이관 → bookDelta −2,000만 → 미반영 오판), 매도 실현손익도 장부를 움직인다.
//    그 상태에서 값을 단언하면 '-'가 **확정 가짜 손익**으로 승격돼 TWR 곱셈 체인에 영구 고정된다.
export const holdReasonOf = (prevEval, curEval, netFlow, bookDelta) => {
  if (prevEval == null || curEval == null) return 'no-data';
  if (!(prevEval > 0)) return 'no-data';
  const f = netFlow || 0;
  if (f === 0) return null;
  const dV = curEval - prevEval;
  // ⚠️ 비거래일 carry-forward 행(ΔV가 정확히 0)은 시장 정보가 전혀 없어 어떤 크기의 흐름도
  //    이 행에 반영될 수 없다 → 아래 소액 하한보다 **먼저** 판정해야 한다. 하한을 먼저 두면
  //    전일V의 1% 이하 입금(월 적립식 등)이 주말 원장에서 통째로 새어 가짜 손실이 된다.
  //    ⚠️ bookDelta가 있어도 이 규칙엔 예외를 두지 말 것 — 장부가 바뀌었어도 평가액 시계열이
  //    직전값 이월이면 그 흐름은 실제로 V에 안 들어 있다(흐름은 계속 이월된다).
  if (dV === 0) return bookDelta === 0 ? 'frozen-idle' : 'frozen';
  if (Math.abs(f) <= prevEval * MATERIAL_FLOW_RATIO) return null;
  // ⚠️ 흡수 판정의 근거는 ΔV보다 **장부액 변화(bookDelta = Σ(예수금+매입원가)의 전일 대비 변화)** 가
  //    정확하다. 장부액은 시세로 변하지 않고 외부 입출금으로만 변하므로 '흐름이 V에 들어왔는가'를
  //    추측이 아니라 관측으로 답한다. ΔV로만 보면 (a) 정상 반영된 출금이 같은 날 시장이 오르면
  //    '미반영'으로 오판돼 '-'로 가려지고, (b) 그 이월이 다음 날 한 번 더 차감돼 부호가 뒤집힌다
  //    (실측: 2% 인출 + 시장 +1.5% → '-', 다음날 시장 −2%인데 +₩10,000 이익으로 표시).
  // ⚠️ 부호까지 본다. Math.abs로 비교하면 흐름과 반대 방향 변동을 '흡수 증거'로 오인해
  //    (입금일에 하락 등) 보류가 풀리고 흐름 전액이 손익으로 계상된다.
  const absorbed = bookDelta != null ? bookDelta : dV;
  const unreflected = f > 0 ? absorbed < f * ABSORBED_RATIO : absorbed > f * ABSORBED_RATIO;
  if (!unreflected) return null;
  return bookDelta === 0 ? 'unreflected-idle' : 'unreflected';
};
// ⚠️ 이 함수는 '**흐름이 아직 소진되지 않았다**'(=이월한다)를 뜻하며, 화면의 '-'와는 더 이상
//    1:1이 아니다(`*-idle`은 이월하되 표시는 연다). 화면 보류를 단언하려면 반드시
//    `computeDailyMetricsSeries`의 `held`를 볼 것.
export const shouldHoldDailyMetrics = (prevEval, curEval, netFlow, bookDelta) =>
  holdReasonOf(prevEval, curEval, netFlow, bookDelta) != null;

// 장부액(원가 기준) = Σ(예수금 + 매입원가). 시세로는 변하지 않고 **외부 입출금으로만** 변한다.
// ⚠️ 알려진 한계: 매도하면 예수금이 매입원가보다 실현손익만큼 더 늘어 bookDelta가 그만큼 움직인다.
//    흡수 문턱이 흐름의 50%라 대부분 무해하지만, 흐름 대비 실현손익이 매우 크면 오판 여지가 남는다.
// ⚠️ **주식(gold 포함) 항목의 `investAmount`는 0으로 초기화된 뒤 갱신되지 않는다**(usePortfolioState
//    handleAddStock만 세팅, 편집 시 미유지 — 화면은 KrxGoldTable처럼 매입가×수량을 그때그때 계산한다).
//    그래서 `investAmount`만 읽으면 주식 원가가 통째로 빠져, "입금 후 같은 날 매수"에서 bookDelta가
//    0이 되어 정상 반영된 입금을 '미반영'으로 오판한다. 매입가×수량을 폴백으로 반드시 둘 것.
//    (`investAmount`가 권위인 것은 fund·savings뿐 — 그쪽은 매입가×수량 개념이 없다.)
//    `snapshotItemsFromPortfolio`가 purchasePrice·quantity를 보존하므로 과거 날짜도 산출된다.
// ⚠️ `costBasisOnly`(해외계좌 전용): 주식 항목의 `investAmount`를 **무시**하고 매입가×수량만 쓴다.
//    해외 항목의 `investAmount`는 **어떤 UI도 쓰지 않는 잔존 필드**다 — 해외 투자금액 칸이 쓰는
//    저장 필드는 `investAmountUsd`(위 `overseasInvestAmount` 참조)이고, 다른 원가 소비자도 전부
//    `investAmount`를 우회한다(`usePortfolioData` :41·:128, `useIntegratedData` 종목별 비중).
//    즉 해외 항목의 `investAmount`에는 **레거시·PasteModal 임포트 데이터의 원화 값이 남아 있을 수
//    있고**, 통합 경로는 이 장부액에 환율을 곱하므로(≈1,390배) 그런 항목 하나가 단위를 오염시켜
//    흡수 판정을 통째로 무너뜨린다 → 해외는 반드시 매입원가 기준으로 좁힌다.
//    ⚠️ '이제 해외도 투자금액을 저장하니 이 옵션은 불필요'는 **오답**이다 — 새 저장 필드는
//    `investAmountUsd`라 여기서 읽지 않고, 원화 잔존값 위험은 그대로다. 절대 제거하지 말 것.
//    ⚠️ 해외 장부는 `investAmountUsd`가 아니라 **미러 `purchasePrice × quantity`** 로 계산한다(의도) —
//    스냅샷(`snapshotItemsFromPortfolio`)이 보존하는 필드가 그 둘이라 과거 날짜도 같은 식으로 산출된다.
//    fund·savings는 매입가×수량 개념이 없어 `investAmount`가 권위이므로 예외로 유지한다.
export const bookCostOf = (items, opts?) => {
  const costBasisOnly = !!(opts && opts.costBasisOnly);
  return (items || []).reduce((s, it) => {
    if (!it) return s;
    if (it.type === 'deposit') return s + cleanNum(it.depositAmount);
    const investAuthoritative = it.type === 'fund' || it.type === 'savings';
    const stored = cleanNum(it.investAmount);
    if (stored > 0 && (investAuthoritative || !costBasisOnly)) return s + stored;
    return s + cleanNum(it.purchasePrice) * cleanNum(it.quantity);
  }, 0);
};

// 계좌의 날짜별 장부액 Map. ⚠️ `resolveHoldings`가 '추정'(스냅샷 없음·미검증 pre-baseline)인 날짜는
// 구성이 불확실하므로 **넣지 않는다** — 소비자는 미제공을 만나면 기존 ΔV 휴리스틱으로 폴백한다.
// opts.rateOf(date): 장부액을 흐름·평가액과 같은 통화로 맞추는 날짜별 환산율(미전달 시 1 = 원화 계좌).
//   ⚠️ 해외계좌는 장부가 USD다. 소비자의 V와 흐름이 원화 환산이면(통합 대시보드) 반드시 **같은
//   소스의 날짜별 환율**(calcPortfolioEvalDetail와 동일: getClosestValue(usdkrw, date))을 넘겨야
//   bookDelta가 흐름과 같은 단위가 된다. 넘기지 않으면 단위가 어긋나 보류 판정이 무의미해진다.
// opts.costBasisOnly: 위 bookCostOf 참조 — 해외계좌는 반드시 true(잔존 원화 investAmount 오염 차단).
// ⚠️ 두 옵션은 **항상 함께** 쓴다: rateOf만 주면 원화 investAmount에 환율이 곱해진다.
// ⚠️ 해외계좌의 **원화 예수금**(depositKrwOf)은 환율을 곱하지 않고 마지막에 더한다 — 그 몫은
//    이미 원화라 fx를 곱하면 두 번 환산된다. rateOf가 없으면(=USD 프레임) 더하지 않는다
//    (단위 미상 fail-safe. 개별 해외 계좌는 CLAUDE.md 규약상 장부를 아예 공급하지 않는다).
//    원화 예수금도 외부에서 들어온 현금이라 장부에 반영해야 '흐름이 V에 반영됐는가' 관측이
//    성립한다 — 빼면 원화 입금일이 'unreflected-idle'로 분류돼 그 금액이 손익으로 찍힌다.
export const buildBookCostSeries = (p, dates, opts?) => {
  const m = new Map();
  const rate = opts && typeof opts.rateOf === 'function' ? opts.rateOf : null;
  const costBasisOnly = !!(opts && opts.costBasisOnly);
  const krwOn = !!rate && p?.accountType === 'overseas';
  for (const d of dates || []) {
    if (!d || m.has(d)) continue;
    const r = resolveHoldings(p, d);
    if (!r || r.estimated) continue;
    const fx = rate ? (cleanNum(rate(d)) || 1) : 1;
    const krw = krwOn ? depositKrwTotalOf(r.items, true) : 0;
    m.set(d, bookCostOf(r.items, { costBasisOnly }) * fx + krw);
  }
  return m;
};

// 인접한 두 기록일의 장부액 차이. 어느 한쪽이라도 미확보면 null(=폴백).
export const bookDeltaBetween = (bookByDate, prevDate, date) => {
  if (!bookByDate || !prevDate) return null;
  const a = bookByDate.get(prevDate), b = bookByDate.get(date);
  return (a != null && b != null) ? b - a : null;
};

// 일간 지표 시계열 — 보류된 행의 미소진 흐름을 다음 행으로 이월한다.
// ⚠️ 통합(useIntegratedData)·개별 계좌(HistoryPanel)·CSV(buildHistoryCSV) 세 소비자가 반드시
//    이 한 함수를 공유할 것. 한쪽에만 이월을 두면 같은 날짜에 통합 +1.59% vs 개별 +9.10%로
//    두 화면이 정면 모순되고, 고치려던 '입금액=수익' 버그가 개별 뷰에 그대로 살아남는다.
// ⚠️ 이월을 빼지 말 것 — 보류 행에서 흐름을 소각하면 다음 기록일 ΔV에 입금액이 그대로 남아
//    같은 버그가 하루 밀려 재발한다(주말 행은 fillNonTradingGaps·백필 치유로 항상 존재하고
//    buildCloseEvalSeries가 직전 정확값을 이월하므로 흔한 경로다).
// rows: [{ date, evalAmount, flowIn, flowOut, ledger?, flowSuspect?, bookDelta? }] — 반드시 날짜 오름차순
//   bookDelta: 전일 대비 장부액(Σ 예수금+매입원가) 변화. 있으면 보류 판정이 추측 대신 관측을 쓴다(권장).
// 반환: Map<date, { dodAbsChange, dodChange, ledgerFlow, held, holdReason, pendingFlow, spanFrom }>
// ⚠️ 기준(anchor) 행 규약 (2026-09 — 보류 거래일의 ΔV 소실 결함 수정. 되돌리지 말 것):
//    값(dodAbsChange·dodChange)의 기준은 **인접 행이 아니라 직전 '산출' 행**(anchor)이다.
//    보류('-', emitHeld) 행은 anchor를 전진시키지 않으므로, 그 다음 산출 행이 보류 구간 전체의
//    변동(Σ ΔV)을 내고 `spanFrom`(표시 전용)에 그 시작 날짜를 싣는다.
//    옛 코드는 `prev = h`를 무조건 전진시켜 보류 행의 ΔV가 **어느 행에도 실리지 않았다** —
//    흐름만 이월되고 그날 시장 변동은 Σ dodAbsChange·누적 TWR에서 영구 소실됐다(실측 2026-09:
//    09/02 출금 4,550,000이 '미반영'으로 보류되자 그날 −12,208,765가 사라져 구간 TWR +5.55% vs
//    진실 +3.65%/+2.60%). 이 규약이 보존 항등식 **Σ dodAbsChange = ΔV(전체) − Σ(차감된 흐름)** 을
//    되살린다. 보류 **판정**(holdReasonOf)은 종전대로 인접 행 기준이다 — 소액 하한·ΔV 추측·
//    bookDelta 관측은 전부 '하루치' 스케일 가정이라 기준을 바꾸면 판정이 달라진다.
//    'no-data'(직전 V가 0/없음) 행은 비교 기준이 무의미하므로 anchor를 그 행으로 옮긴다.
// 이월 상한 — 흡수되지 않은 흐름을 언제까지 들고 갈 것인가.
//  · FROZEN(ΔV=0, 비거래일 carry-forward): KR 최장 연휴(설·추석+주말, 실측 최장 6일)를 덮어야 한다.
//  · ACTIVE(ΔV≠0, 거래일): 오탐 보류일 가능성이 있으므로 짧게. 상한을 넘기면 이월을 **폐기**하고
//    정상 산출로 복귀한다 — 계속 보류하면 화면이 몇 주씩 '-'로 잠긴다(틀린 숫자보다는 낫지만 과하다).
const CARRY_MAX_ROWS = 15;
const CARRY_MAX_ACTIVE_ROWS = 2;
const ACTIVE_DRIFT_RATIO = 0.05; // 흐름 대비 이만큼도 안 움직인 행은 '거래일 보류'로 세지 않는다
export const computeDailyMetricsSeries = (rows) => {
  const out = new Map();
  let carryIn = 0, carryOut = 0, carryLedger = 0, carryRows = 0, activeRows = 0;
  const list = Array.isArray(rows) ? rows : [];
  let prev = null; // ⚠️ list[i-1]이 아니라 '직전 유효 행' — 무효 행을 건너뛰면 기준이 어긋난다
  // 직전 **산출** 행 — 값의 기준. 보류('-') 행에서는 전진하지 않는다(함수 상단 규약 참조).
  let anchor = null;
  for (let i = 0; i < list.length; i++) {
    const h = list[i];
    if (!h || !h.date) continue;
    if (!prev) {
      // 첫 행은 비교 대상이 없다. ⚠️ 이 행의 흐름을 이월하지 말 것 — 계좌 편입 평가액이라
      //    이미 V에 반영돼 있어, 이월하면 두 번째 행이 그만큼 가짜 손실로 찍힌다.
      out.set(h.date, { dodAbsChange: null, dodChange: 0, ledgerFlow: 0, held: true, holdReason: 'no-prev', pendingFlow: 0, spanFrom: null });
      prev = h;
      anchor = h;
      continue;
    }
    const prevV = prev.evalAmount;
    const dV = h.evalAmount - prevV;
    const ownIn = h.flowIn || 0, ownOut = h.flowOut || 0;
    const ownLedger = h.ledger != null ? h.ledger : (ownIn - ownOut);
    // 미반영(noPrincipal) 원장 행의 순액(`externalFlowInRange.memoNet` — 입금 +, 출금 −).
    // 흐름(IN/OUT)에는 **들어가지 않지만** 예수금(장부)은 그만큼 움직일 수 있으므로, 흡수 판정의 장부
    // 관측에서 이 몫을 걷어내야 '외부 흐름이 V에 반영됐는가'만 남는다. 같은 날 실제 외부 흐름이 함께
    // 있을 때만 의미가 있다(미반영 행만 있으면 f === 0이라 판정 자체를 하지 않는다).
    // ⚠️ 그 행의 것만 쓴다(이월 금지). bookDelta는 전일 대비 '하루치 델타'라, 그 행에서 이미 걷어낸
    //    몫이 다음 날 raw에는 없는데 또 빼면 **순수 이중 차감**이 된다. 실측(2026-09 적대적 검증):
    //    무기한 이월되면 장부가 1원도 안 움직인 날의 미반영 출금이 '흡수됨'으로 확정돼 출금액 전액이
    //    가짜 이익이 된다(TWR +15.12% vs 정답 +3.00%). 반대로 착지한 입금이 미반영으로 오판돼 15행 뒤
    //    폐기되는 경로도 있다. ⚠️ '그 몫이 장부에 반영됐는가'는 관측으로 알 수 없다(bookDelta === memo와
    //    '둘 다 미반영이라 0'이 구조적으로 구별 불가) — 그래서 이월하지 않는 쪽을 택한다.
    const memo = h.memoNet || 0;
    // 1차 — 이월을 실은 채 판정한다. 이 행이 흐름을 흡수했다면(held=false) 이월을 그대로 소비한다.
    let fIn = ownIn + carryIn, fOut = ownOut + carryOut, ledger = ownLedger + carryLedger;
    const bookDelta = h.bookDelta != null ? h.bookDelta - memo : null;
    let reason = h.flowSuspect ? 'suspect' : holdReasonOf(prevV, h.evalAmount, fIn - fOut, bookDelta);
    // ⚠️ `held`는 **이월 판정**이다(종전과 완전히 동일한 값). 화면 보류 여부는 아래 `emitHeld`이며,
    //    둘을 다시 하나로 합치지 말 것 — 이월·폐기 로직이 표시 정책에 끌려다니게 된다.
    let held = reason != null;
    // 2차 — 여전히 보류인데 상한을 넘겼으면 이월을 폐기하고 자기 흐름만으로 재산출한다.
    // ⚠️ 폐기를 '루프 진입부에서 무조건'으로 되돌리지 말 것 — 흐름을 흡수하는 바로 그 행에서
    //    이월이 버려져 입금액 전액이 하루 수익으로 찍힌다(고치려던 +9.10% 버그가 그대로 재현).
    // ⚠️ ACTIVE 폐기는 **bookDelta가 없을 때(ΔV 추측)만** 적용한다. 장부 관측이 있으면 '아직
    //    반영 안 됨'이 확정 사실이므로, 폐기하면 흐름 전액이 그날 가짜 손익으로 찍힌다(출금 원장일과
    //    예수금 수정일이 며칠 어긋나는 것은 구조적으로 정상 — DepositPanel은 평가액을 건드리지 않는다).
    //    FROZEN 상한(CARRY_MAX_ROWS)은 그대로 적용돼 무한 이월은 막는다.
    if (held && (carryRows >= CARRY_MAX_ROWS || (bookDelta == null && activeRows >= CARRY_MAX_ACTIVE_ROWS))) {
      carryIn = 0; carryOut = 0; carryLedger = 0; carryRows = 0; activeRows = 0;
      fIn = ownIn; fOut = ownOut; ledger = ownLedger;
      reason = h.flowSuspect ? 'suspect' : holdReasonOf(prevV, h.evalAmount, fIn - fOut, bookDelta);
      held = reason != null;
    }
    const netFlow = fIn - fOut;
    // ⚠️ 장부가 한 푼도 안 움직인 행(`*-idle`)은 **표시를 보류하지 않는다**.
    //    bookDelta === 0 이면 예수금·수량·매입원가가 전부 그대로이므로 그 행의 ΔV는 정의상
    //    순수 시세 변동이고 흐름은 1원도 V에 없다 → 뺄 것이 없으니 ΔV가 곧 그날의 정답이다.
    //    현행처럼 '-'로 가리면 **시장 손익까지 함께 삼켜지고**(실측: 출금 1건이 최대 15행을
    //    잠그고 누적 TWR 라인이 그동안 평평해진다) 사용자는 그 며칠의 성과를 볼 방법이 없다.
    //    ⚠️ 흐름은 **한 푼도 차감하지 않고 전액 이월**한다(아래 축적 블록은 `held` 기준 무수정) —
    //    반영일(bookDelta가 실제로 움직이는 날)에 정산된다. `ledgerFlow`도 0이어야 배지가
    //    '이 행에서 보정에 쓰인 흐름'이라는 의미를 유지한다.
    //    ⚠️ 조건을 `bookDelta != null`로 넓히지 말 것 — 이관(시가로 나가고 원가만 빠짐)·
    //    매도 실현손익이 섞인 행에서 '-'가 확정 가짜 손익으로 승격돼 TWR에 영구 고정된다.
    const openRow = reason === 'unreflected-idle' || reason === 'frozen-idle';
    const emitHeld = held && !openRow;
    // 값의 기준은 인접 행(prevV)이 아니라 직전 산출 행(anchor)이다 — 보류 행을 사이에 두면
    // spanV가 그 구간 전체의 변동이 되어 보류 행의 ΔV가 여기서 합산된다(함수 상단 규약).
    const baseV = anchor.evalAmount;
    const spanV = h.evalAmount - baseV;
    out.set(h.date, {
      dodAbsChange: emitHeld ? null : (openRow ? spanV : spanV - netFlow),
      dodChange: emitHeld ? 0 : dailyFlowAdjustedRate(baseV, h.evalAmount, openRow ? 0 : fIn, openRow ? 0 : fOut),
      // 배지는 실제로 보정에 쓰인 행에만 — 이월 중인 행에 찍으면 %와 어긋나 보인다
      ledgerFlow: (emitHeld || openRow) ? 0 : ledger,
      held: emitHeld,
      // 표시 전용 3필드 — ⚠️ 값 계산(dodAbsChange/dodChange/ledgerFlow)에 절대 쓰지 말 것.
      holdReason: reason,
      pendingFlow: (emitHeld || openRow) ? netFlow : 0,
      // 직전 산출 행이 인접 행이 아닐 때(=보류 구간을 합산했을 때) 그 시작 날짜. 인접이면 null.
      spanFrom: (!emitHeld && anchor !== prev) ? anchor.date : null,
    });
    // flowSuspect(오늘 라이브 이상치)는 항상 마지막 행이라 이월 대상이 아니다
    if (held && !h.flowSuspect && netFlow !== 0) {
      carryIn = fIn; carryOut = fOut; carryLedger = ledger;
      carryRows += 1;
      // ⚠️ `dV !== 0`으로 세지 말 것 — crypto(24시간 시장)·예적금(일 단위 단리)을 보유하면
      //    비거래일에도 총자산이 몇십만 원씩 움직여, 주말 2행만으로 ACTIVE 예산이 소진되고
      //    월요일에 이월이 폐기돼 원래 버그가 재현된다. 흐름 대비 유의미한 변동만 센다.
      if (Math.abs(dV) > Math.abs(netFlow) * ACTIVE_DRIFT_RATIO) activeRows += 1;
    } else {
      carryIn = 0; carryOut = 0; carryLedger = 0; carryRows = 0; activeRows = 0;
    }
    prev = h;
    // ⚠️ 보류('-') 행은 기준을 전진시키지 않는다 — 그 ΔV는 다음 산출 행이 합산한다.
    //    'no-data'(직전 V 0/없음)만은 비교 기준 자체가 무의미해 이 행을 새 기준으로 삼는다
    //    (#28: 평가 0 행 다음의 정상 행이 1% 복귀로 이어져야 한다).
    if (!emitHeld || reason === 'no-data') anchor = h;
  }
  return out;
};

// 보류·미반영 진단 문구 — `computeDailyMetricsSeries`의 `holdReason`/`pendingFlow`를 사람 말로 옮긴다.
// ⚠️ 화면마다 손복제 금지(periodNoun·avgAdjTooltip과 같은 규약) — 개별 추이표·통합 표가 갈리면
//    같은 날짜에 서로 다른 설명이 뜬다.
// ⚠️ 옛 문구 '(다음 기록일에 합산)'은 `unreflected`(관측 없음/애매)에서만 참이다. 장부 관측이
//    '미반영'을 확정한 행에서는 다음 기록일에도 같은 판정이 반복되므로 그 문구가 거짓이 된다.
// opts: { pendingFlow, fmt, unit } — fmt는 금액 포매터(미전달 시 금액을 말하지 않는다).
export const holdReasonText = (reason, opts?) => {
  const o = opts || {};
  const flow = cleanNum(o.pendingFlow);
  const unit = o.unit || '일간';
  const money = (typeof o.fmt === 'function' && flow !== 0) ? o.fmt(Math.abs(flow)) : '';
  const dir = flow > 0 ? '입금' : '출금';
  const pending = money
    ? `원장 ${dir} ${money}이 아직 평가액에 반영되지 않아 이 값에서 제외했습니다.`
    : '원장 입출금이 아직 평가액에 반영되지 않아 이 값에서 제외했습니다.';
  switch (reason) {
    case 'unreflected-idle':
      // ⚠️ '그날의 시세 변동분'이라 단언하지 말 것 — 기준(anchor) 행 규약상 직전 행이 보류였으면 이 값은
      //    그 구간 전체의 변동이다. 구간 여부는 호출부가 `spanFromText`로 덧붙이므로 여기선 중립 표현을 쓴다.
      return [pending,
        '장부액(예수금+매입원가)이 전일과 같습니다 — 포트폴리오 표의 예수금이 아직 줄지/늘지 않았다는 뜻입니다.',
        `표시된 값은 입출금을 뺀 시세 변동분입니다. 그 날짜의 자산검증에서 예수금을 맞추면 정산됩니다.`].join('\n');
    case 'frozen-idle':
      return [`비거래일이라 평가액이 직전 거래일 종가 그대로입니다(${unit} 변동 0).`, pending].join('\n');
    case 'frozen':
      return `비거래일이라 평가액이 직전 거래일 종가 그대로입니다 — 이 행에는 입출금을 반영하지 않고 다음 기록일로 넘깁니다.`;
    case 'unreflected':
      // ⚠️ 옛 문구 '(다음 기록일에 합산)'은 거짓이었다 — 흐름은 장부가 실제로 움직이는 날에만 정산되고,
      //    그런 날이 없으면 15기록일 뒤 이월을 멈춘다. 합산되는 것은 흐름이 아니라 이 날의 **평가액 변동**이다
      //    (기준 행 규약 — computeDailyMetricsSeries 상단).
      return [
        '입출금이 평가액에 반영됐는지 확인할 수 없어 산출을 보류했습니다.',
        '이 날의 평가액 변동은 다음 산출 행에 합산되고, 입출금은 장부(예수금+매입원가)가 그만큼 움직이는 날 정산됩니다(그런 날이 없으면 15기록일 뒤 이월을 멈춥니다).',
      ].join('\n');
    case 'suspect':
      return '오늘 시세가 아직 다 로드되지 않아 산출을 보류했습니다.';
    case 'no-prev':
      return '비교할 이전 기록이 없어 산출하지 않습니다.';
    case 'no-data':
      // ⚠️ '다음 산출 행에 합산됩니다'라고 쓰지 말 것 — `no-data`는 기준(anchor) 행을 **전진시키는**
      //    유일한 보류 사유라(computeDailyMetricsSeries), 이 행의 변동은 어디에도 합산되지 않는다.
      //    직전 평가액이 0이면 비율의 분모가 없어 애초에 비교가 성립하지 않기 때문이다.
      return '직전 기록의 평가액이 0이라 비교 기준이 없어 산출하지 않습니다 — 다음 기록부터 이 행을 기준으로 다시 계산합니다.';
    default:
      return '입출금 기록과 평가 스냅샷이 어긋나 산출을 보류했습니다 — 이 날의 평가액 변동은 다음 산출 행에 합산됩니다.';
  }
};

// 보류 구간 합산 안내 — computeDailyMetricsSeries의 `spanFrom`(표시 전용)을 사람 말로 옮긴다.
// ⚠️ 화면마다 손복제 금지(holdReasonText와 같은 규약). spanFrom이 없으면(인접 행 기준) 빈 문자열.
export const spanFromText = (spanFrom, opts?) => {
  if (!spanFrom) return '';
  const unit = (opts && opts.unit) || '일간';
  return `${formatVeryShortDate(spanFrom)} 종가 이후 보류('-')된 행의 평가액 변동을 이 값에 합산했습니다 — 하루치 ${unit} 값이 아니라 그 구간 전체의 손익입니다.`;
};

// 누적 TWR(Time-Weighted Return) — 일간 보정 수익률의 곱셈 체인. 개별 계좌 차트 '조회시작 0%' 모드의 라인.
// 왜 곱셈 체인인가(두 대안이 모두 입출금에 왜곡되기 때문):
//   · V(t) ÷ V(시작) − 1  → 입금액이 분자에 그대로 들어가 부풀어 오른다(실측 +747%, 실손익은 −536만).
//   · (V − C) ÷ C         → 입금일에 분모 C가 급증해 시장이 안 움직여도 수익률이 절벽처럼 꺾인다.
//   일간 r(t)는 computeDailyMetricsSeries가 이미 흐름을 제거한 값이므로, 그 곱은 입출금 규모와
//   무관한 순수 시장 성과가 된다. 부수 효과로 지수·비교종목 라인(0% 정규화 가격비)과 같은 축에서 비교 가능.
// ⚠️ held 행(주말 carry-forward·미반영 흐름)은 **배율 1.0**(직전값 유지)이다 — 일간 표시 계약
//    (dodAbsChange=null → '-')과 다른 것이 **정상**이다. null로 빼면 주말마다 선이 끊기고, 보류된
//    흐름은 computeDailyMetricsSeries가 다음 행으로 이월하며, 보류 행의 **ΔV도** 다음 산출 행이
//    기준(anchor) 행 대비로 합산하므로 곱은 그대로 정확하다.
//    ⚠️ '흐름 이월'만으로는 ΔV=0(비거래일)일 때만 정확했다 — 거래일 보류 행의 ΔV는 기준 행
//    규약(computeDailyMetricsSeries 상단)이 없으면 곱에서 영구 소실된다(2026-09 결함).
// ⚠️ 곱셈 체인은 하루짜리 이상치를 **영구 고정**한다(원금대비 방식은 다음 날 자동 복구된다).
//    그래서 입력 평가액은 반드시 buildCloseEvalSeries(allExact·!estimated 게이트)를 통과한 값이어야 한다.
// rows: computeDailyMetricsSeries와 **동일 형식·동일 정렬**(날짜 오름차순)
// 반환: Map<date, 누적 TWR %> — 첫 행은 항상 0
export const computeCumulativeTwrSeries = (rows) => {
  const metrics = computeDailyMetricsSeries(rows);
  const out = new Map();
  const list = Array.isArray(rows) ? rows : [];
  let factor = 1;
  for (const h of list) {
    if (!h || !h.date) continue;
    const m = metrics.get(h.date);
    const r = (m && !m.held) ? (m.dodChange || 0) : 0;
    const next = factor * (1 + r / 100);
    // 평가액 0 + 출금 기록 없음(= r −100%)은 실제 전손보다 '데이터 누락'일 확률이 압도적이다.
    // 곱이 0이 되면 이후 전 구간이 −100%로 영구 고정되므로 그런 행은 배율 1(보류)로 취급한다.
    if (Number.isFinite(next) && next > 0) factor = next;
    out.set(h.date, (factor - 1) * 100);
  }
  return out;
};

// 누적 TWR 재베이스 — 조회구간 시작을 0%로 맞춘다. (1+TWR(t)) ÷ (1+TWR(base)) − 1
// ⚠️ 구간만 잘라 체인하지 말 것: 첫 행이 held(비교 대상 없음)라 경계에서 흐름 이월 상태가 끊긴다.
//    전체 이력에서 한 번 누적하고 표시 시점에 나눠야 조회구간을 바꿔도 곡선 모양이 불변이다.
export const rebaseTwr = (twr, baseTwr) => {
  if (twr == null) return null;
  const b = baseTwr == null ? 0 : baseTwr;
  const denom = 1 + b / 100;
  if (!(denom > 0)) return null;
  const r = ((1 + twr / 100) / denom - 1) * 100;
  return Number.isFinite(r) ? r : null;
};

// ─────────────────────────────────────────────────────────────────────────────
// 평가액 추이 표의 기간 단위(일간/주간/월간/연간)
//   통합 대시보드 '평가액 추이'와 개별 계좌 '자산 평가액 추이'가 공유한다.
//   대표 시점 = **그 기간의 마지막 기록**(사용자 확정). 주 경계는 월요일 시작 ~ 일요일 끝.
// ─────────────────────────────────────────────────────────────────────────────

// ⚠️ 화이트리스트 정규화. 저장(chartPrefs)·백업 복원·별도 창 수신 3곳이 반드시 통과시킬 것 —
//    소비자가 fail-open이라 손상값이 그대로 흐르면 그 화면만 조용히 압축된다.
export const normalizeHistPeriod = (v) => (v === 'week' || v === 'month' || v === 'year') ? v : 'day';

// 그 날짜가 속한 기간의 버킷 키. week = 그 주 **월요일** 날짜(월~일 경계), month = 'YYYY-MM', year = 'YYYY'.
// ⚠️ `new Date(s)`(UTC 자정 파싱) 금지 — 타임존에 따라 요일이 하루 어긋나 주 경계가 밀린다.
//    이 파일의 기존 날짜 계산과 같은 `T12:00:00`(로컬 정오) 규약을 쓴다.
export const periodBucketKey = (date, mode) => {
  const s = typeof date === 'string' ? date : '';
  if (s.length < 10) return s;
  if (mode === 'month') return s.slice(0, 7);
  if (mode === 'year') return s.slice(0, 4);
  if (mode !== 'week') return s;
  const d = new Date(s + 'T12:00:00');
  if (Number.isNaN(d.getTime())) return s;
  const dow = d.getDay();                 // 0=일 … 6=토
  d.setDate(d.getDate() - (dow === 0 ? 6 : dow - 1));   // 그 주 월요일로
  const y = d.getFullYear(), m = d.getMonth() + 1, dd = d.getDate();
  return `${y}-${m < 10 ? '0' : ''}${m}-${dd < 10 ? '0' : ''}${dd}`;
};

// 기간 압축 — 날짜 **오름차순** rows를 기간별 '마지막 행'만 남긴 오름차순 배열로 줄인다.
// 대표는 **그 기간에 실제로 존재하는 마지막 기록 행**이다. 달력상 말일 같은 합성 날짜를 만들지 않는다 —
//   없는 날짜를 대표로 쓰면 buildCloseEvalSeries·bookByDate·overseasEvalByDate 조회가 전부 miss돼
//   저장된 라이브 evalAmount로 조용히 폴백하고, '시장 계좌 평가액은 항상 수량×종가' 불변식이 그 뷰에서만 깨진다.
// 기록이 0건인 기간은 행을 만들지 않는다(그 구간의 흐름은 다음 대표일의 반개구간에 이미 포함된다).
// 반환 원소 = 원본 행을 스프레드한 새 객체 + periodKey/periodStart/periodEnd/periodCount.
// ⚠️ 화이트리스트 fail-safe: week/month/year가 **아니면 입력 배열을 그대로(참조 동일) 반환**한다.
//    'day만 항등'으로 만들면 mode 미전달·prop 누락·손상 Drive 값이 전부 조용한 압축(표 1행 붕괴)이 된다.
//    참조가 동일하므로 일간 모드는 하위호환이 논증이 아니라 **구조**로 보장된다.
export const compressPeriodRows = (rows, mode) => {
  if (mode !== 'week' && mode !== 'month' && mode !== 'year') return rows;
  const list = Array.isArray(rows) ? rows : [];
  const out = [];
  let curKey = null, start = '', count = 0;
  for (const h of list) {
    if (!h || !h.date) continue;
    const key = periodBucketKey(h.date, mode);
    if (key !== curKey) { curKey = key; start = h.date; count = 0; out.push(null); }
    count += 1;
    out[out.length - 1] = { ...h, periodKey: key, periodStart: start, periodEnd: h.date, periodCount: count };
  }
  return out.filter(Boolean);
};

// 기간 라벨 — 일자 셀 첫 줄·툴팁·팝업 제목이 **공유**한다(손복제 금지).
export const periodRangeLabel = (row, mode) => {
  if (!row) return '';
  const key = row.periodKey || '';
  if (mode === 'month') return key || String(row.date || '').slice(0, 7);
  if (mode === 'year') return (key || String(row.date || '').slice(0, 4)) + '년';
  if (mode === 'week') {
    const a = String(row.periodStart || row.date || ''), b = String(row.periodEnd || row.date || '');
    const md = (s) => s.length >= 10 ? `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}` : s;
    return (a && b && a !== b) ? `${md(a)}~${md(b)}` : md(b || a);
  }
  return String(row.date || '');
};

// 기간 모드 문구 — 통합 th·개별 th·셀 툴팁·도움말이 **공유**한다(손복제 금지).
export const periodNoun = (mode) => {
  if (mode === 'week') return { unit: '주간', prev: '전주', span: '그 주', end: '주말' };
  if (mode === 'month') return { unit: '월간', prev: '전월', span: '그 달', end: '월말' };
  if (mode === 'year') return { unit: '연간', prev: '전년', span: '그 해', end: '연말' };
  return { unit: '일간', prev: '전일', span: '그날', end: '당일' };
};

// 기간 버킷 거리 — 직전 대표일과 이번 대표일이 몇 개 버킷만큼 떨어져 있는가(1 = 인접).
// 2 이상이면 그 사이에 **기록이 0건인 기간**이 있어 compressPeriodRows가 행을 만들지 않은 것이다.
// 그 구간의 손익은 반개구간 규약상 이번 행에 정확히 합산돼 들어가지만, 라벨은 자기 버킷만 보여 주므로
// 사용자가 측정 범위를 오독한다(예: 8월 기록이 통째로 없으면 '2026-09' 행이 7/31 기준으로 두 달을 잰다).
// → periodBasisLines가 그 사실을 툴팁으로 알린다. 반환: 정수(>=1) 또는 null(산출 불가·일간 모드).
export const periodBucketSpan = (prevDate, curDate, mode) => {
  const a = periodBucketKey(prevDate, mode), b = periodBucketKey(curDate, mode);
  if (!a || !b || a.length < 4 || b.length < 4) return null;
  if (mode === 'year') {
    const d = Number(b) - Number(a);
    return Number.isFinite(d) ? d : null;
  }
  if (mode === 'month') {
    const ya = Number(a.slice(0, 4)), ma = Number(a.slice(5, 7));
    const yb = Number(b.slice(0, 4)), mb = Number(b.slice(5, 7));
    if (![ya, ma, yb, mb].every(Number.isFinite)) return null;
    return (yb * 12 + mb) - (ya * 12 + ma);
  }
  if (mode !== 'week') return null;
  // week 버킷 키는 그 주 **월요일** 날짜다(periodBucketKey). 정오 파싱이라 DST가 있어도 반올림으로 흡수된다.
  const da = new Date(a + 'T12:00:00'), db = new Date(b + 'T12:00:00');
  if (Number.isNaN(da.getTime()) || Number.isNaN(db.getTime())) return null;
  return Math.round((db.getTime() - da.getTime()) / 604800000);
};

// 기간 행의 '무엇을 기준으로 쟀는가' — 일자 셀·수익률 셀 툴팁이 **공유**한다(손복제 금지).
// 이 표의 기간 값은 (직전 대표일, 이번 대표일] **반개구간**이라, 시작값은 라벨에 적힌 첫 날이 아니라
// **직전 행의 대표일 종가**다(= 화면에서 바로 아래 행의 평가액). 라벨 '8/24~8/26'만 보고 "8/24 종가부터
// 잰다"고 읽으면 8/23→8/24 하루가 빠진 것처럼 보이는데, 실제로는 이미 들어가 있다(사용자 문의 2026-08).
// 이 반개구간 규약 덕에 **모든 기간 손익의 합 = 전체 누적 손익**(연쇄성)이 성립한다 — 라벨대로
// 각 기간의 첫 기록일부터 재면 경계마다 하루치가 통째로 사라진다.
// ⚠️ 직전 대표일이 없으면(가장 오래된 기간) 빈 배열 — 없는 기준을 지어내지 않는다(null 계약).
// ⚠️ 컬럼명이 표마다 다르므로('평가금액' vs '평가자산') 공통 어근 '평가액'으로 쓴다.
export const periodBasisLines = ({ prevDate, curDate, mode }) => {
  if (!prevDate || !curDate) return [];
  const lines = [
    `측정 기준: ${formatShortDate(prevDate)} 종가 → ${formatShortDate(curDate)} 종가`,
    '시작값 = 바로 아래 행의 평가액입니다(라벨의 첫 날이 아닙니다).',
  ];
  const span = periodBucketSpan(prevDate, curDate, mode);
  if (span != null && span > 1) {
    // ⚠️ periodNoun(mode).unit.replace('간','')은 연간에서 '그 연'이라는 비문이 된다 — 쓰지 말 것.
    lines.push(`⚠ 그 사이에 기록이 없는 기간이 있어 ${span}개 기간을 한 번에 잽니다.`);
  }
  return lines;
};

// 기간 행의 '평가금액 차이 = 손익 + 그 외' 분해 문구 — 통합 추이표와 개별 계좌 추이표가 **공유**한다
// (손복제 금지). 표의 평가금액 두 칸으로 직접 검산하는 사용자에게 왜 값이 안 맞는지를 그 자리에서
// 알려 주는 진단 문구다. 산식 자체는 바꾸지 않는다(사용자 확정 2026-08).
// ⚠️ 금액은 **툴팁(hover)에만** 넣을 것 — CLAUDE.md '입출금 금액 배지는 어느 화면에도 상시 렌더하지
//    않는다'(사용자 요청). 상시 배지·셀 텍스트로 승격하지 말 것.
// ⚠️ 잔차(ΔV − 손익)를 원장 순흐름이라 **단언하지 않는다** — 보류 행의 흐름 이월·계좌 편입/이탈
//    경계가 섞일 수 있다. ledger와 값이 일치할 때만 '순입출금'이라 부르고, 아니면 중립 표현을 쓴다.
export const periodGapLines = ({ prevEval, curEval, profit, ledger, fmt, unit, prevDate, curDate }) => {
  const f = typeof fmt === 'function' ? fmt : (v) => String(v);
  const u = unit || '기간';
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  if (!num(prevEval) || !num(curEval) || !num(profit)) return [];
  const dv = curEval - prevEval;
  const gap = dv - profit;
  // ⚠️ 날짜는 **선택 인자**다 — 미전달이면 문장이 종전과 한 글자도 다르지 않다(하위호환).
  //    전달되면 '어느 날 종가에서 어느 날 종가로'를 못 박아, 라벨(버킷 범위)의 첫 날을 시작값으로
  //    오독하는 것을 그 자리에서 막는다. 실제 측정은 (직전 대표일, 이번 대표일] 반개구간이다.
  const dl = (d) => (d ? `${formatVeryShortDate(d)} ` : '');
  const lines = [`평가금액 ${dl(prevDate)}${f(prevEval)} → ${dl(curDate)}${f(curEval)}  (차이 ${f(dv)})`];
  if (Math.abs(gap) < 1) {
    lines.push(`이 기간엔 입출금이 없어 그 차이가 곧 ${u} 손익입니다.`);
    return lines;
  }
  const named = (num(ledger) && Math.abs(gap - ledger) < 1) ? '순입출금' : '입출금 등 시장 외 증감';
  lines.push(`${gap > 0 ? '−' : '+'} ${named} ${f(Math.abs(gap))}`);
  lines.push(`= ${u} 손익 ${f(profit)}`);
  return lines;
};

// 기간 %가 '평가금액 단순 비교'와 다른 이유를 한 줄로 설명한다(위와 같은 공유 규약).
// ⚠️ 두 값이 사실상 같으면(입출금이 없던 기간) 줄을 만들지 않는다 — 맞는 값에 굳이 해명을 붙이면
//    '뭔가 어긋났다'는 잘못된 인상을 준다.
export const periodRateGapLine = ({ prevEval, curEval, rate, unit, basis }) => {
  const u = unit || '기간';
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  // ⚠️ basis(측정 기준 문구)는 **선택 인자**다 — 미전달이면 반환값이 종전과 완전히 동일하다
  //    ('해명이 필요 없으면 빈 문자열' 계약 포함). 전달되면 해명이 없는 기간에도 '무엇을 기준으로
  //    쟀는가'는 남아, cursor-help인데 툴팁이 비어 있던 상태가 사라진다.
  const head = (Array.isArray(basis) ? basis : basis ? [basis] : []).filter(Boolean);
  if (!num(prevEval) || !num(curEval) || !(prevEval > 0)) return head.join('\n');
  const raw = (curEval / prevEval - 1) * 100;
  if (num(rate) && Math.abs(raw - rate) < 0.005) return head.join('\n');
  return [...head, `평가금액만 단순 비교하면 ${raw >= 0 ? '+' : ''}${raw.toFixed(2)}%입니다. 입출금이 있던 날은 그 금액이 그날의 시작 자산(분모)에 더해지므로 ${u} 수익률과 다릅니다.`].join('\n');
};

// 일별 지표 Map을 누적 시계열로 바꾼다 — 기간 표(주/월/년)의 **유일한 산식 소스**.
//   기간 손익   = profit(대표일) − profit(직전 대표일)
//   기간 수익률 = rebaseTwr(twr(대표일), twr(직전 대표일))
// ⚠️ **압축한 행을 computeDailyMetricsSeries에 다시 넣지 말 것.** 그 함수의 상수
//    (MATERIAL_FLOW_RATIO 1% · ABSORBED_RATIO 0.5 · CARRY_MAX_ROWS 15 · CARRY_MAX_ACTIVE_ROWS 2)와
//    bookDelta 관측은 전부 '하루치 흐름 vs 하루치 ΔV' 스케일 가정 위에 서 있는데, 기간 합산은
//    흐름·ΔV·장부 드리프트를 **서로 다른 속도로** 키워 그 가정을 동시에 무너뜨린다(실측 4종):
//      ① 분배금이 예수금(depositAmount)에 쌓여 bookDelta가 흐름과 **반대 부호**가 되면 흡수 판정이
//         실패해 연간 행이 통째로 보류된다. 게다가 `bookDelta == null && activeRows >= 2`라
//         **bookDelta가 있으면 ACTIVE 폐기 게이트가 봉인**돼 held가 자기강화한다(연간 표 전부 '-').
//      ② 이월이 '-'가 아니라 **그럴듯한 틀린 숫자**를 만든다(실측 +₩9,000만 표시 vs 실제 +₩1억 5천만).
//      ③ 월 적립 0.71%(일간에서는 1% 면제로 **구조적 면역**)가 연 합계 8.6%가 되어 판정 대상으로 승격 —
//         일간 모드에 원리적으로 없던 보류 경로가 생긴다.
//      ④ Modified Dietz의 BOD(유입=기초) 가중이 기간에서 왜곡된다. 월말 입금이 한 달 내내 있던 것처럼
//         계산돼 같은 행의 %와 ₩이 최대 2배 어긋난다(손익 ₩1,000만인데 수익률 +5.00%, 실제 +10.00%).
//    누적 차분은 흡수 판정 입력이 **항상 하루치**라 넷을 동시에 없앤다. 부수 효과로 기간 %가
//    수익률 차트 라인(누적 TWR)·드래그 구간 수익률과 **같은 규약**이 된다.
// ⚠️ held 판정은 `dodAbsChange == null`이다 — computeDailyMetricsSeries의 계약이
//    `dodAbsChange: emitHeld ? null : (openRow ? spanV : spanV - netFlow)`이고(값의 기준은 인접 행이
//    아니라 직전 산출 행 — 그 함수 상단 '기준(anchor) 행 규약'), intMonthlyHistory는 held 필드를 싣지 않는다.
// ⚠️ 배율 갱신은 위 computeCumulativeTwrSeries와 **문자 그대로 같아야 한다**
//    (held → 배율 1.0 유지 / next <= 0 → 배율 유지). 한쪽만 고치면 표와 차트가 갈린다.
// ⚠️ **개별 차트·통합 차트의 누적도 이 함수를 쓴다**(App.tsx accountDailySeries · useIntegratedData
//    intTwrCumByDate). 손복제하면 배율 흡수 게이트가 한쪽에만 들어가 %와 ₩이 갈린다(실측 2026-09).
export const accumulateDailySeries = (ascDates, metricsMap) => {
  // count = 그 날짜까지 **실제로 기여한(= held가 아닌) 날**의 누적 개수.
  // ⚠️ 기간 표의 보류 판정에 반드시 필요하다 — 기간의 모든 날이 held면 profit도 factor도
  //    갱신되지 않아 경계 차분이 **정확히 0**이 되고, 그러면 '산출 보류'가 '변동 없음(0.00%)'으로
  //    둔갑한다. 같은 순간 헤더 '오늘 수익' 카드는 '-'를 띄우므로 두 화면이 정면 모순한다
  //    (CLAUDE.md '보류 행 표시 규약 4곳 통일 — 0.00%로 단언 금지').
  const profit = new Map(), twr = new Map(), count = new Map();
  let acc = 0, factor = 1, n = 0;
  for (const d of ascDates || []) {
    if (!d) continue;
    const m = metricsMap ? metricsMap.get(d) : null;
    const ok = !!(m && m.dodAbsChange != null);
    const next = factor * (1 + (ok ? (m.dodChange || 0) : 0) / 100);
    // ⚠️ 손익과 배율은 **같은 게이트**를 지나야 한다. `r = −100%`(평가 0 + 출금 없음 = 데이터 누락·
    //    계좌를 비운 이관)는 배율을 0으로 만들어 이후 전 구간을 −100%에 고정하므로 곱에서 흡수하는데,
    //    손익만 그대로 더하면 그 행의 −V가 누적에 남아 **같은 줄의 %와 ₩이 정면으로 모순**된다
    //    (실측 2026-09: 정보패널 `+1.00%` 옆에 `−₩98,995,000`). 흡수된 행은 손익·기여일에서도 뺀다.
    const usable = Number.isFinite(next) && next > 0;
    if (ok && usable) { acc += m.dodAbsChange; n += 1; }
    if (usable) factor = next;
    profit.set(d, acc);
    twr.set(d, (factor - 1) * 100);
    count.set(d, n);
  }
  return { profit, twr, count };
};

// 해외계좌 차트용 USD 평가액 — 보유 × 해당일 USD 종가(환율 미적용, 예수금은 USD 그대로).
// ⚠️ items는 호출부가 **그날 스냅샷**(resolveHoldings(p, date).items)으로 넘긴다 — 현재 보유를 넘기면
//    입금 전 날짜에도 오늘 예수금이 들어가 입금일마다 TWR이 보류로 평평해진다(App.tsx accountDailySeries 주석).
// ⚠️ App.tsx finalChartData 해외 분기와 개별 계좌 누적 TWR이 반드시 이 한 함수를 공유할 것.
//    한쪽만 자체 계산으로 되돌리면 같은 날짜에 라인과 %가 갈린다.
// 반환: USD 평가액 (가격/예수금 데이터가 하나도 없으면 null)
// ⚠️ **원화 예수금은 더하지 않는다**(2026-09 사용자 확정 — 위 '통화 분리 원칙'). 이 USD 프레임에
//    원화를 환율로 환산해 넣으면 환전하지 않은 현금이 환율 변동만으로 달러 수익률을 흔든다.
//    짝으로 USD 프레임의 흐름(externalFlowInRange를 rateOf 없이 호출)도 원화 원장 행을 뺀다.
//    옛 4번째 인자(fxAt)를 되살리지 말 것.
export const overseasUsdEvalAt = (items, date, stockHistoryMap) => {
  let usd = 0, hasData = false;
  for (const item of items || []) {
    if (!item) continue;
    if (item.type === 'deposit') {
      usd += cleanNum(item.depositAmount);
      hasData = true;
    }
    else if (item.code && stockHistoryMap?.[item.code]) {
      const p = getClosestValue(stockHistoryMap[item.code], date);
      if (p) { usd += p * item.quantity; hasData = true; }
    }
  }
  return hasData ? usd : null;
};

// 수동 anchor + delta: D에서 수동 설정한 원금이 다음 anchor 전까지 자동 전파.
// 전파값 = anchor.principal + (cum_deposits(date) - cum_deposits(anchor.date))
// anchor 없으면 { value: null } → 호출측이 기존 로직으로 폴백.
export const computeEffectivePrincipal = (date, history, depositHistory, depositHistory2, isOverseas) => {
  if (!Array.isArray(history) || history.length === 0) return { value: null, anchor: null };
  let anchor = null;
  for (const h of history) {
    if (!h.principalManual) continue;
    if (cleanNum(h.principal) <= 0) continue;
    if ((h.date || '') > date) continue;
    if (!anchor || (h.date || '') > (anchor.date || '')) anchor = h;
  }
  if (!anchor) return { value: null, anchor: null };
  const cumAtDate = cumDepositsUpTo(date, depositHistory, depositHistory2);
  const cumAtAnchor = cumDepositsUpTo(anchor.date, depositHistory, depositHistory2);
  return { value: cleanNum(anchor.principal) + (cumAtDate - cumAtAnchor), anchor };
};

// 기록(history record)이 있는 날짜의 투자원금.
// ⚠️ 개별 계좌 차트의 '나의 수익률'(App.tsx finalChartData)과 '자산 평가액 추이' 표의 누적(원금대비)
//    컬럼이 **반드시 이 함수를 공유**해야 한다. 한쪽만 자체 계산으로 되돌리면 같은 날짜에 두 화면이
//    서로 다른 누적 수익률을 표시한다(일간 지표의 computeDailyMetricsSeries 단일 소스 규약과 동일한 이유).
//   우선순위: 수동 anchor 전파값 > 그 기록의 principal > 직전 기록의 principal > 계좌 principal 필드
//   effectiveValue: 호출부가 이미 구한 computeEffectivePrincipal(...).value —
//   날짜 루프 안에서 재계산하지 않도록 값으로 받는다(O(n²) 중복 방지).
export const resolveRecordPrincipal = (effectiveValue, record, date, sortedHistAsc, principalProp) => {
  if (effectiveValue != null) return effectiveValue;
  const stored = cleanNum(record?.principal);
  if (stored > 0) return stored;
  const list = sortedHistAsc || [];
  for (let i = list.length - 1; i >= 0; i--) {
    const h = list[i];
    if (h && h.date < date && cleanNum(h.principal) > 0) return cleanNum(h.principal);
  }
  return cleanNum(principalProp);
};

// 해외(overseas) 계좌의 날짜별 투자원금(USD). 원장(입금 − 출금)을 그 날짜까지 적산하고,
// principal 필드(USD 수동 입력)를 하한으로 둔다(depositHistory가 일부만 있을 때 과대 수익률 방지).
// ⚠️ 해외 계좌는 `resolveRecordPrincipal`(원화 계좌용)을 쓰지 않으므로 이 함수가 그 자리를 대신한다 —
//    개별 계좌 차트 '나의 수익률'(App.tsx finalChartData 해외 분기)과 '자산 평가액 추이' 표의
//    누적(HistoryPanel cumulativeByDate)이 **반드시 공유**해야 한다. 한쪽만 principal 필드를 전 행에
//    평탄 적용하면 출금이 있는 계좌에서 출금 이전 과거 행의 원금·수익금이 두 화면에서 갈린다
//    (출금 시 principal 필드만 principalDeducted만큼 줄기 때문).
// sortedDeposits/sortedWithdrawals: 날짜 오름차순(조기 break 전제).
// ⚠️ 원화 행(currency:'KRW')은 건너뛴다 — 이 함수는 **달러 원금**이다(cumDepositsUpTo와 같은 규약). 거르지 않으면
//    원화 입금 20,000,000이 달러 원금에 그대로 더해져 차트 '나의 수익률'·추이표 누적이 통째로 무너진다.
export const overseasPrincipalAt = (date, sortedDeposits, sortedWithdrawals, principalProp, portfolioStartDate) => {
  let amount = 0;
  for (const d of sortedDeposits || []) { if (d.date > date) break; if (isKrwLedgerRow(d)) continue; if (!d.noPrincipal) amount += cleanNum(d.amount); }
  for (const w of sortedWithdrawals || []) { if (w.date > date) break; if (isKrwLedgerRow(w)) continue; if (!w.noPrincipal) amount -= w.principalDeducted != null ? cleanNum(w.principalDeducted) : cleanNum(w.amount); }
  const prin = cleanNum(principalProp);
  if (amount === 0 && date >= (portfolioStartDate || '') && prin > 0) amount = prin;
  if (amount > 0 && prin > amount) amount = prin;
  return amount;
};

// ── 해외계좌 원화 예수금 = 통합 대시보드(원화 프레임)의 **원화 투자원금** (2026-10 사용자 요청) ─────────
// 발단: COVERD 예수금 20,000,000을 해외계좌(환전 전용)의 원화 예수금으로 옮기자, 원계좌 원금은 20,000,000
// 줄었는데 받는 쪽 원금에는 들어가지 않아(옛 규약 ② '투자원금 미반영') 통합 투자원금이 그만큼 줄고 그 돈이
// 통째로 '수익'이 됐다(실측: 현금뿐인 계좌가 수익 +66.30%, 전체 수익율 +11.67%로 부풀림).
// → 통합(원화 프레임)에서는 해외계좌의 원화 예수금을 **그대로 원화 투자원금**으로 본다. 다른 계좌의 원금이
//   이관으로 옮겨 온 돈이라 받는 쪽에서도 원금이어야 통합 투자원금·전체 수익율이 이관 전후로 변하지 않는다.
// ⚠️ 달러 투자원금(p.principal, USD 프레임)에는 종전대로 넣지 않는다 — 개별 해외계좌 화면은 원화를 평가·원금
//    양쪽에서 빼는 '통화 분리 원칙' 그대로다(위 depositKrwTotalOf 주석). 이 함수는 통합 소비자 3곳
//    (useIntegratedData portfolioSummaries·computedIntHistory effectivePrincipal, buildHistDetailRows) +
//    관리자 포털 computePrincipal 전용이다.
// 과거 날짜는 원장의 원화 행으로 역추산한다: 라이브 원화 예수금에서 그 날짜 **이후**의 원화 입금을 빼고 원화
// 출금을 더한다('현재값 − 미래 흐름' — 같은 소비자들의 달러 부분과 동일 규약). 그래서 원화를 옮긴 날짜가
// 원장에 있어야 그 이전 날짜의 원금이 정확하다(현금 이관 모달은 그 행을 자동으로 만든다).
// ⚠️ noPrincipal·principalDeducted를 보지 않는다 — '원화 예수금 = 원화 원금'이라는 정의상 원화 예수금을
//    바꾼 모든 입출금이 곧 원금 변동이다(달러 부분의 역추산도 raw amount만 본다).
// ⚠️ 원화 예수금이 0이고 원화 행이 없으면 항상 0 — 기존 모든 계좌의 통합 원금이 한 원도 바뀌지 않는다(하위호환의 축).
export const overseasKrwPrincipalAt = (date, krwCashLive, depositHistory, depositHistory2) => {
  let v = cleanNum(krwCashLive);
  for (const d of depositHistory || []) {
    if (!d || !isKrwLedgerRow(d) || !((d.date || '') > (date || ''))) continue;
    v -= cleanNum(d.amount);
  }
  for (const w of depositHistory2 || []) {
    if (!w || !isKrwLedgerRow(w) || !((w.date || '') > (date || ''))) continue;
    v += cleanNum(w.amount);
  }
  return Math.max(0, v);
};

// ── 종목 계좌 간 이관 (transfer) ─────────────────────────────────────────────────
// 이관은 "원계좌 출금 + 대상계좌 입금"이라는 **실제 자금 이동**으로 기록한다. 그래야
// Modified Dietz 일간 지표(computeDailyMetricsSeries)가 그 흐름을 정확히 상쇄해, 이관일에
// 원계좌 −평가액 / 대상계좌 +평가액이 가짜 손익으로 찍히는 것을 막는다(수익률 라인이 누적
// TWR = 곱셈 체인이라 하루짜리 오류가 이후 전 구간에 **영구 고정**된다).
//
// ⚠️ 3행 구성인 이유 — "흐름은 시가(M) · 원금은 매입원가(C)"를 신규 저장 필드 없이 동시에 만족시킨다.
//   · 출금 행은 principalDeducted로 그 분리를 네이티브 지원한다 → 원계좌는 1행이면 충분
//     (amount = M → 유출 M / principalDeducted = C → 원금 −C).
//   · 입금 행에는 대응 필드가 없어 amount 하나가 흐름과 원금을 동시에 결정한다. 그래서 입금은
//     M(유입 M)으로 넣고, 차액 G = M − C를 **금액 0 · principalDeducted = G 인 출금 행**으로 상쇄한다.
//     금액이 0이라 흐름에는 전혀 기여하지 않고(externalFlowInRange·통합 ①의 `v > 0 / v < 0` 어느
//     분기에도 안 걸린다), cumDepositsUpTo만 principalDeducted를 빼 원금이 M − G = C가 된다.
//   ⚠️ 이 보정 행을 `amount: -G`(음수 출금)로 되돌리지 말 것 — 이익 포지션에서는 유입이 C + G = M으로
//      맞지만, **손실 포지션(G < 0)에서는 양수 출금**이 되어 유입 C · 유출 |G|로 갈라진다. 순흐름은
//      여전히 M이라 일간 '손익'은 맞지만, 일간 '수익률'의 분모가 prev + M이 아니라 prev + C가 되어
//      이익/손실 포지션의 규약이 갈리고 그 차이가 누적 TWR(곱셈 체인)에 영구 고정된다.
//   이 구성으로 원금 산출 4경로(App.tsx finalChartData epochBase 역산 / computeEffectivePrincipal /
//   overseasPrincipalAt / useIntegratedData effectivePrincipal)의 **과거 값이 전부 불변**이고,
//   통합 effectivePrincipal의 원계좌 +G와 대상계좌 −G가 정확히 상쇄된다.
// ⚠️ 세 행의 (amount, principalDeducted) 조합을 바꾸지 말 것 — 하나만 흔들려도 어느 한 화면의
//    과거 원금 라인이 미실현손익만큼 소급 이동한다. 검증: `npm run verify:transfer`.
// ⚠️ noPrincipal을 쓰지 말 것 — 입금의 noPrincipal은 흐름 IN에서도 제외되고(배당·이자 규약),
//    출금의 noPrincipal은 원금에서만 빠져 흐름에는 전액 남는다. 둘 다 이관 의미와 다르다.
//
// M(시가)은 '이관 기록일 직전 기록일의 종가 × 수량'이다 — 화면의 실시간 평가금액이 아니다.
// 장중 이관이면 그 종목은 당일 V에서 통째로 빠지므로 마지막 기여분이 직전 기록일 종가이고,
// 실시간가를 쓰면 그날 장중 등락분이 양쪽 계좌에 반대 부호의 가짜 손익으로 남는다.
export const buildTransferLedgerRows = (args: any) => {
  const a = args || {};
  const M = cleanNum(a.market);
  const C = cleanNum(a.cost);
  const G = M - C;
  const qty = cleanNum(a.quantity);
  const srcName = String(a.sourceName || '').trim() || '계좌';
  const tgtName = String(a.targetName || '').trim() || '계좌';
  const meta = {
    id: a.transferId || '',
    code: String(a.code || ''),
    name: String(a.name || ''),
    quantity: qty,
    market: M,
    cost: C,
    itemType: a.itemType || 'stock',
    fromId: a.sourceId || '', fromName: srcName,
    toId: a.targetId || '', toName: tgtName,
    // 현금 이관의 통화('KRW'|'USD') — 메모 달력 이관 패드가 해외계좌의 원화 이관을 ₩로 표기하는 근거.
    ...(a.currency ? { currency: String(a.currency) } : {}),
  };
  // 해외계좌 **원화 예수금**(depositAmountKrw) 쪽 행은 원장의 원화 행(currency:'KRW' · fxRate 0)으로 기록한다 —
  // 그래야 cumDepositsUpTo·overseasPrincipalAt(달러 원금)이 그 행을 건너뛰고 krwFlowRateOf가 배율 1로 읽는다.
  // ⚠️ 국내 계좌 쪽 행에는 이 태그를 달지 말 것 — 국내 원장은 그 자체가 원화고, 태그가 붙으면 cumDepositsUpTo가
  //    그 행을 원금에서 빼 버린다. 플래그가 없으면(종목 이관·국내↔국내·달러↔달러) 종전 결과와 한 글자도 다르지 않다.
  const srcKrw = !!a.krwSrc, tgtKrw = !!a.krwTgt;
  const krwRow = (on) => (on ? { currency: 'KRW', fxRate: 0 } : {});
  // 현금(예수금) 이관은 수량 개념이 없다 — 라벨에 금액을 싣는다. 현금은 시가 = 원가라 '평가차익'이
  // 존재할 수 없으므로, 보정 행의 문구도 '원금 미이동'으로 갈린다(아래 tgtGainRow 참조).
  // ⚠️ itemType이 'cash'가 아니면 이 분기는 종전 결과를 한 글자도 바꾸지 않는다(하위호환의 축).
  const isCash = a.itemType === 'cash';
  const unit = a.itemType === 'fund' ? '좌' : (a.itemType === 'savings' || isCash) ? '' : '주';
  const label = isCash
    ? `${meta.name || '예수금'} ${formatNumber(Math.round(M))}`
    : `${meta.name || meta.code || '종목'}${qty > 0 && unit ? ` ${formatNumber(qty)}${unit}` : ''}`;
  const ids = Array.isArray(a.rowIds) ? a.rowIds : [];
  return {
    srcWithdrawal: {
      id: ids[0] || generateId(), date: a.dateSrc, amount: M, principalDeducted: C,
      fxRate: 1, noPrincipal: false, ...krwRow(srcKrw),
      memo: `[이관→${tgtName}] ${label}`,
      transfer: { ...meta, role: 'out' },
    },
    tgtDeposit: {
      id: ids[1] || generateId(), date: a.dateTgt, amount: M,
      fxRate: 1, noPrincipal: false, ...krwRow(tgtKrw),
      memo: `[이관←${srcName}] ${label}`,
      transfer: { ...meta, role: 'in' },
    },
    // 평가차익이 0이면 행을 만들지 않는다(원장 노이즈 방지 — 흐름·원금 모두 이미 정확).
    // 금액 0 = 현금 이동 없음(흐름 기여 0), principalDeducted = G 만큼 원금만 되돌린다.
    tgtGainRow: Math.round(G) === 0 ? null : {
      id: ids[2] || generateId(), date: a.dateTgt, amount: 0, principalDeducted: G,
      fxRate: 1, noPrincipal: false, ...krwRow(tgtKrw),
      memo: isCash
        ? `[이관←${srcName}] ${label} — 원금 미이동 보정(금액 이동 없음)`
        : `[이관←${srcName}] ${label} 평가차익 ${G > 0 ? '+' : ''}${formatNumber(Math.round(G))} — 원금 보정(금액 이동 없음)`,
      transfer: { ...meta, role: 'gain' },
    },
  };
};

// ── 현금(예수금) 계좌 간 이관 ──────────────────────────────────────────────────
// 종목 이관의 특수 케이스다 — 현금은 시가 = 원가이므로 `cost`를 사용자가 고른다:
//   원금 동반 이동 → cost = M → G = 0 → 보정 행 없음(2행). 통합 원금 불변, 두 계좌의 수익금 유지.
//   원금 미이동    → cost = 0 → G = M → 대상계좌 입금(+M)이 올린 원금을 '금액 0 · principalDeducted M'
//                    보정 행이 되돌린다(3행). 양쪽 원금 불변, 수익금이 계좌 사이를 이동.
// ⚠️ 그래서 원장 3행 구성을 복제하지 말고 buildTransferLedgerRows를 그대로 재사용한다 —
//    (amount, principalDeducted) 조합이 이 기능의 유일한 회계 불변식이고, 두 벌로 나뉘면 한쪽만
//    고쳐지는 드리프트가 곧 원금 라인 소급 이동이 된다.

// 계좌의 예수금 행. 시장 계좌는 생성 시 정확히 1행을 갖는다(App.tsx·usePortfolioState 계좌 추가).
export const depositRowOf = (p: any): any =>
  ((p?.portfolio) || []).find((x: any) => x && x.type === 'deposit') || null;

// 지금 옮길 수 있는 현금. 현금성(직접입력) 계좌는 평가액 전체가 곧 현금이다.
// ⚠️ matong(마이너스 통장)은 '보유 현금'이 아니라 한도·사용액이라 0을 돌려준다(대상에서도 차단).
// currency 'KRW'를 주면 해외계좌는 **원화 예수금**(depositAmountKrw)을 돌려준다(국내는 예수금 그 자체가 원화).
// 미전달이면 종전대로 depositAmount(해외 = USD).
export const transferableCashOf = (p: any, currency?: string): number => {
  const t = p?.accountType || 'portfolio';
  if (t === 'matong') return 0;
  if (t === 'simple') return cleanNum(p?.evalAmount);
  const row = depositRowOf(p);
  if (!row) return 0;
  if (t === 'overseas' && currency === 'KRW') return depositKrwOf(row, true);
  return cleanNum(row.depositAmount);
};

// 현금 이관 대상 자격 — 사유 문자열(빈 문자열이면 가능). 화면과 라이터가 **같은 함수**를 써야
// "목록에는 보이는데 눌러도 아무 일이 없다"가 생기지 않는다(fail-closed).
// ⚠️ 종목 이관과 달리 시장(crypto/gold) 구분은 보지 않는다 — 현금은 통화만 맞으면 같은 돈이다.
// currency = 옮기는 돈의 통화('KRW'|'USD'). 미전달이면 원계좌 타입에서 추정(해외 = USD, 그 외 = KRW).
//   · 원화는 국내 계좌로도, 해외계좌의 **원화 예수금**(환전 전 원화)으로도 갈 수 있다(2026-10 사용자 요청 —
//     "COVERD 예수금 일부를 해외계좌 원화 예수금으로 이체").
//   · 달러는 해외계좌끼리만 — 국내 원장 amount·principal은 원화라 단위가 어긋난다.
export const cashTransferBlockReason = (srcType: string, tgt: any, currency?: string): string => {
  if (!tgt) return '계좌 없음';
  if (tgt.deletedAt) return '삭제됨';
  const t = tgt.accountType || 'portfolio';
  if (t === 'matong') return '마통 계좌';
  const cur = currency || (srcType === 'overseas' ? 'USD' : 'KRW');
  if (cur === 'USD' && t !== 'overseas') return '통화 불일치';
  return '';
};

// 계좌의 이관 기록 수집 — 메모 달력이 '언제·어떤 종목·몇 주가 이관됐는지'를 라이브 파생하는 소스.
// ⚠️ calendarMemos에 복사하지 말 것(투자기록·수량변경 파생과 동일 계약) — 원장이 유일한 원본이다.
//    복사하면 DepositPanel에서 원장을 고쳤을 때 달력만 옛 값을 들고 있어 두 화면이 갈린다.
// ⚠️ role 'gain'(평가차익 보정 행)은 제외한다 — 같은 이관이 한 칸에 두 번 뜬다.
export const collectTransferRows = (p: any): any[] => {
  const out: any[] = [];
  const scan = (list: any) => (Array.isArray(list) ? list : []).forEach((r: any) => {
    const t = r && r.transfer;
    if (!t || typeof t !== 'object' || t.role === 'gain') return;
    if (!r.date || typeof r.date !== 'string') return;
    out.push({ ...t, date: r.date, rowId: r.id, amount: cleanNum(r.amount) });
  });
  scan(p?.depositHistory);
  scan(p?.depositHistory2);
  return out;
};

// ── 종목 이관: 동일 코드 '병합' ─────────────────────────────────────────────────
// 대상 계좌가 같은 종목을 이미 보유하면 과거엔 '이미 보유'로 이관을 통째 차단했다. 그 가드는 두 가지를
// 동시에 놓쳤다:
//   ① 정상적인 "두 계좌에 나뉜 같은 종목을 한쪽으로 합치기"가 영영 불가능했다(사용자 요구 2026-09).
//   ② 가드가 `p.portfolio` 행만 봐서, 대상에서 그 종목을 **삭제해 '삭제됨' 유령 행만 남은** 계좌는
//      통과시켰다. 그런데 라이터는 `[code]` 엔트리를 **통째로 교체**했으므로, 가드가 막으려던 바로 그
//      조용한 소실(대상의 실지급 분배금·세액·과표가 원계좌 값으로 덮임)이 정확히 그 경로에서 일어났다.
// 아래 규칙은 **병합 여부와 무관하게 항상** 적용해 ②도 함께 닫는다.
//
// ⚠️ 별도 행 추가(같은 코드 2행) 금지 — `DividendSummaryTable`의 expectedRows/actualRows는
//    `pf.portfolio.forEach`로 행을 만들고 행마다 `actualDividend[code][ym]`을 **다시 읽는다**(:410·:479).
//    같은 코드가 2행이면 월·연 합계와 종목별 분배율이 정확히 2배가 된다. 반드시 한 행으로 합친다.
// ⚠️ 코드 비교는 `transferCodeKey`(trim + 대문자)지만 **맵 키는 원문**이다 — 병합에서는 반드시
//    '대상 항목의 code'를 정본으로 삼아 두 표기가 한 키로 수렴하게 할 것(라이터 호출부 참조).
export const transferCodeKey = (code: any): string => String(code || '').trim().toUpperCase();

// ym별 **합산**하는 맵 — 전부 "그 계좌가 실제로 받은 금액/수량/세액"이라 두 계좌 값을 더하는 것이
// 의미상 옳다(병합 후 한 계좌가 그 달에 받은 총액 = 두 계좌의 합).
export const TRANSFER_SUM_MAPS = [
  'actualDividend', 'actualDividendUsd', 'actualDividendQty',
  'dividendTaxAmounts', 'actualAfterTaxUsd', 'actualAfterTaxKrw',
];
// 대상 값을 **유지**하는 맵 — 주당 분배금·배당락일은 계좌와 무관한 시장 데이터라 양쪽이 같아야
// 정상이다. 합산하면 주당 금액이 2배가 되어 '월 예상 분배금'이 통째로 틀어진다.
export const TRANSFER_KEEP_MAPS = ['dividendHistory', 'dividendExDate'];

// 과표 이력에 실제 입력이 있는가. 양쪽 다 있으면 이관을 차단한다 — events/purchases/sales를 concat하면
// 대상 계좌의 **과거** 월별 평균 과표와 LOFO 매도 기준단가가 소급 변경되고(과거 불변 원칙 위반),
// exTaxBase/avgTaxBase는 한쪽 값을 버려야 해서 조용한 손실이 된다.
export const taxBaseHasData = (rec: any): boolean => {
  if (!rec || typeof rec !== 'object') return false;
  const arr = (v: any) => Array.isArray(v) && v.length > 0;
  const obj = (v: any) => !!v && typeof v === 'object' && Object.keys(v).length > 0;
  return arr(rec.events) || arr(rec.purchases) || arr(rec.sales)
    || obj(rec.exTaxBase) || obj(rec.avgTaxBase) || obj(rec.avgTaxBaseAdj);
};

// 코드별 맵 한 항목(= `map[code]`)을 합친다. mode 'sum' = ym별 덧셈 / 그 외 = 대상 우선(없는 키만 채움).
// ⚠️ 'keep'을 `{ ...t, ...s }`로 뒤집지 말 것 — 소스 값이 이기면 대상 계좌가 손으로 고쳐 둔 배당락일·
//    주당 분배금이 조용히 덮인다(이 함수가 존재하는 이유가 그 소실을 막는 것이다).
export const mergeTransferMapEntry = (tgtEntry: any, srcEntry: any, mode: string): any => {
  const t = (tgtEntry && typeof tgtEntry === 'object') ? tgtEntry : {};
  const s = (srcEntry && typeof srcEntry === 'object') ? srcEntry : {};
  if (mode === 'sum') {
    const out: any = { ...t };
    Object.keys(s).forEach(k => { out[k] = cleanNum((out as any)[k]) + cleanNum((s as any)[k]); });
    return out;
  }
  return { ...s, ...t };
};

// 대상 계좌에 같은 코드가 있는지 판정하고 병합 가능 여부·미리보기 수치를 낸다.
// blocked가 비면 병합 가능(merge=true), 차면 그 사유로 대상 계좌를 차단한다(fail-closed).
export const analyzeTransferMerge = (srcItem: any, srcPf: any, tgtPf: any) => {
  const base = { target: null as any, merge: false, blocked: '', targetQty: 0, mergedQty: 0, sumMonths: 0, keepConflicts: 0 };
  const key = transferCodeKey(srcItem?.code);
  if (!key || !srcItem) return base;
  const target = ((tgtPf?.portfolio) || []).find((x: any) => x && transferCodeKey(x.code) === key) || null;
  if (!target) return base;

  const srcType = srcItem.type || 'stock';
  const tgtType = target.type || 'stock';
  // 예적금은 이율·기간·적립 트랜치가 계좌 고유라 '합친 하나'로 표현할 수 없다.
  if (srcType === 'savings' || tgtType === 'savings') return { ...base, target, blocked: '예적금 병합 불가' };
  if (srcType !== tgtType) return { ...base, target, blocked: '항목 타입 불일치' };

  const srcCode = String(srcItem.code || '');
  const tgtCode = String(target.code || '');
  if (taxBaseHasData((srcPf?.taxBaseHistory || {})[srcCode]) && taxBaseHasData((tgtPf?.taxBaseHistory || {})[tgtCode])) {
    return { ...base, target, blocked: '과표 이력 충돌' };
  }

  const sumSet = new Set<string>();
  const keepSet = new Set<string>();
  TRANSFER_SUM_MAPS.forEach(k => {
    const sEntry = (srcPf?.[k] || {})[srcCode];
    const tEntry = (tgtPf?.[k] || {})[tgtCode];
    if (!sEntry || !tEntry || typeof sEntry !== 'object' || typeof tEntry !== 'object') return;
    Object.keys(sEntry).forEach(ym => { if (ym in tEntry) sumSet.add(ym); });
  });
  TRANSFER_KEEP_MAPS.forEach(k => {
    const sEntry = (srcPf?.[k] || {})[srcCode];
    const tEntry = (tgtPf?.[k] || {})[tgtCode];
    if (!sEntry || !tEntry || typeof sEntry !== 'object' || typeof tEntry !== 'object') return;
    Object.keys(sEntry).forEach(ym => { if (ym in tEntry && String(tEntry[ym]) !== String(sEntry[ym])) keepSet.add(ym); });
  });

  return {
    target, merge: true, blocked: '',
    targetQty: cleanNum(target.quantity),
    mergedQty: cleanNum(target.quantity) + cleanNum(srcItem.quantity),
    sumMonths: sumSet.size,
    keepConflicts: keepSet.size,
  };
};

// 대상 항목 + 소스 항목 → 병합된 한 행. **대상 항목을 베이스로** 만들어 id·목표비중·목표금액·마킹이
// 그대로 유지된다(소스의 목표 계열은 버린다 — 다른 계좌 분모 기준이라 승계하면 의미가 뒤바뀐다).
// ⚠️ 원가 불변식: 이 병합으로 늘어난 대상 계좌 장부액(bookCostOf)이 원장의 원금 이동액 C와 같아야
//    일간 지표의 흡수 판정(bookDelta vs 흐름)이 맞물린다.
//    · 해외: 저장 필드가 `investAmountUsd`(사용자 입력)이고 `purchasePrice`가 그 파생 미러다.
//      두 저장값을 더하고 미러를 다시 깐다 — `qty > 0 && Number.isFinite`일 때만(0으로 나누면
//      Infinity가 저장되고 JSON 직렬화가 null로 만들어 원가가 영구 소실된다).
//    · 그 외: `bookCostOf`가 investAmount를 우선하므로 **두 항목의 장부액 합**을 investAmount에 쓴다.
//      단순히 `investAmount`끼리 더하면, 대상의 investAmount가 0이고 매입가×수량으로 잡혀 있던
//      계좌에서 그 원가가 통째로 사라진다.
export const mergeTransferItem = (targetItem: any, srcItem: any, accountType: string): any => {
  const type = targetItem?.type || 'stock';
  const qty = cleanNum(targetItem?.quantity) + cleanNum(srcItem?.quantity);
  const next: any = { ...targetItem, quantity: qty };
  if (accountType === 'overseas' && type === 'stock') {
    const invest = overseasInvestAmount(targetItem) + overseasInvestAmount(srcItem);
    next.investAmountUsd = invest;
    if (qty > 0 && Number.isFinite(invest)) next.purchasePrice = invest / qty;
  } else {
    const opts = accountType === 'gold' ? { costBasisOnly: true } : undefined;
    next.investAmount = bookCostOf([targetItem], opts) + bookCostOf([srcItem], opts);
  }
  // 펀드는 수량·기준가가 없을 때 evalAmount가 평가액의 권위값이라 함께 더한다(주식은 파생값이라 무의미).
  if (type === 'fund') next.evalAmount = cleanNum(targetItem?.evalAmount) + cleanNum(srcItem?.evalAmount);
  if (!String(next.name || '').trim()) {
    const n = String(srcItem?.name || '').trim();
    if (n) next.name = n;
  }
  return next;
};

// ⚠️ Intl.NumberFormat은 모듈에서 한 번만 만든다 — 호출마다 새로 만들면 표 한 번 그리는 데 수천 번 생성돼
//    계좌 탭 전환 시간의 53~64%를 차지했다(2026-11-15 실측). 출력 글자는 같다. 검증: verify:fmt-cache.
const FMT_KRW = new Intl.NumberFormat('ko-KR', { style: 'currency', currency: 'KRW' });
const FMT_NUM = new Intl.NumberFormat('ko-KR');
const FMT_FUND = new Intl.NumberFormat('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const formatCurrency = (n) => FMT_KRW.format(cleanNum(n));
export const formatPercent = (n) => cleanNum(n).toFixed(2) + '%';
export const formatNumber = (n) => (n === '' || n == null) ? '' : FMT_NUM.format(cleanNum(n));
export const formatFundPrice = (n) => (n === '' || n == null) ? '' : FMT_FUND.format(cleanNum(n));
export const formatChangeRate = (n) => {
  const s = cleanNum(n);
  return (s > 0 ? '▲' : s < 0 ? '▼' : '') + Math.abs(s).toFixed(2) + '%';
};

// ── 예적금(savings) 계산 헬퍼 ──
// 예적금 항목은 입금(deposits) 트랜치별로 연이율 단리 이자를 가입일부터 만기(또는 오늘)까지 누적한다.
// deposits: [{ id, date, amount }] — 없으면 investAmount를 시작일 기준 단일 원금으로 폴백.
export const savingsInvest = (item) =>
  (Array.isArray(item?.deposits) && item.deposits.length)
    ? item.deposits.reduce((s, d) => s + cleanNum(d?.amount), 0)
    : cleanNum(item?.investAmount);

// 날짜 → 일(day) 번호. 'YYYY-MM-DD'를 타임존 무관하게 캘린더 일자로 환산(시:분 오차 제거).
// 시각 단위 비교를 쓰면 입금일을 UTC 자정으로 파싱해 한국 오전엔 '미래'로 오판→스킵되는 버그가 있었음.
const toSavingsDayNum = (v) => {
  if (v == null || v === '') return null;
  if (typeof v === 'string') {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v);
    if (m) return Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000);
  }
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
};
const savingsTodayDayNum = () => { const n = new Date(); return Math.floor(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) / 86400000); };
// 적립 트랜치 목록: deposits 우선, 없으면 investAmount를 시작일 기준 단일 원금으로 폴백.
const savingsDeposits = (item) =>
  (Array.isArray(item?.deposits) && item.deposits.length)
    ? item.deposits
    : (cleanNum(item?.investAmount) > 0 ? [{ date: item?.startDate, amount: cleanNum(item.investAmount) }] : []);

// asOf(YYYY-MM-DD): 해당 날짜 기준 누적값. 미지정 시 오늘. 일(day) 단위로 계산하므로 입금 당일은
// 이자 0(평가금=원금), 다음 날부터 1일치 단리가 붙는다. 만기일 이후로는 만기일에서 누적 정지.
// 날짜별 history 백필에서 과거 평가액을 그 날짜 기준으로 산출(라이브 합산 경로는 asOf 미전달 → 오늘).
export const savingsEval = (item, asOf) => {
  const rate = cleanNum(item?.annualRate) / 100;
  const deposits = savingsDeposits(item);
  if (!deposits.length) return 0;
  const endDay = toSavingsDayNum(item?.endDate);
  const asOfDay = asOf ? toSavingsDayNum(asOf) : null;
  let upper = asOfDay != null ? Math.min(asOfDay, savingsTodayDayNum()) : savingsTodayDayNum();
  if (endDay != null && endDay < upper) upper = endDay; // 만기 도달 시 정지
  let evl = 0;
  for (const d of deposits) {
    const amt = cleanNum(d?.amount);
    if (amt <= 0) continue;
    const depDay = toSavingsDayNum(d?.date) ?? toSavingsDayNum(item?.startDate) ?? upper;
    if (depDay > upper) continue; // 그 시점 이후 적립분은 아직 미입금
    const days = Math.max(0, upper - depDay);
    evl += amt * (1 + rate * days / 365);
  }
  return Math.round(evl);
};

// 만기금액: 각 적립을 만기일(endDate)까지 연이율 단리로 누적(오늘 상한을 두지 않음).
// endDate 미설정이거나 적립이 없으면 0. savingsEval(item, endDate)는 min(asOf,오늘)로 캡되어
// 오늘값이 나오므로 만기 산출에는 쓸 수 없어 별도 함수로 둔다.
export const savingsMaturity = (item) => {
  const rate = cleanNum(item?.annualRate) / 100;
  const deposits = savingsDeposits(item);
  if (!deposits.length) return 0;
  const endDay = toSavingsDayNum(item?.endDate);
  if (endDay == null) return 0;
  let m = 0;
  for (const d of deposits) {
    const amt = cleanNum(d?.amount);
    if (amt <= 0) continue;
    const depDay = toSavingsDayNum(d?.date) ?? toSavingsDayNum(item?.startDate) ?? endDay;
    const days = Math.max(0, endDay - depDay);
    m += amt * (1 + rate * days / 365);
  }
  return Math.round(m);
};

// 단일 적립(트랜치)의 평가금: 입금일부터 asOf(미지정=오늘)까지 연이율 단리 누적. 만기 도달 시 만기에서
// 정지. 입금일이 asOf 이후(미입금)면 0. 모든 적립의 savingsDepositEval 합 = savingsEval(item)(불변식).
export const savingsDepositEval = (item, deposit, asOf) => {
  const rate = cleanNum(item?.annualRate) / 100;
  const amt = cleanNum(deposit?.amount);
  if (amt <= 0) return 0;
  const endDay = toSavingsDayNum(item?.endDate);
  const asOfDay = asOf ? toSavingsDayNum(asOf) : null;
  let upper = asOfDay != null ? Math.min(asOfDay, savingsTodayDayNum()) : savingsTodayDayNum();
  if (endDay != null && endDay < upper) upper = endDay;
  const depDay = toSavingsDayNum(deposit?.date) ?? toSavingsDayNum(item?.startDate) ?? upper;
  if (depDay > upper) return 0; // 아직 미입금
  const days = Math.max(0, upper - depDay);
  return Math.round(amt * (1 + rate * days / 365));
};

// 등락률 칸: 연이율을 1일치로 환산한 일일 수익률(%) 표시
export const formatSavingsDailyRate = (annualRate) => {
  const r = cleanNum(annualRate);
  if (r <= 0) return '-';
  return '▲' + (r / 365).toFixed(4) + '%';
};

// 투자기간 표시: "2년 3개월, 26/03~28/03"
export const formatSavingsPeriod = (startDate, endDate) => {
  if (!startDate && !endDate) return '';
  const fmt = (s) => { const p = (s || '').split('-'); return p.length >= 2 ? `${p[0].slice(2)}/${p[1]}` : ''; };
  const range = `${fmt(startDate)}~${fmt(endDate)}`;
  if (startDate && endDate) {
    const ms = new Date(endDate).getTime() - new Date(startDate).getTime();
    if (!isNaN(ms) && ms > 0) {
      const totalMonths = Math.round(ms / 86400000 / 30.4375);
      const y = Math.floor(totalMonths / 12);
      const m = totalMonths % 12;
      const dur = y > 0 ? (m > 0 ? `${y}년 ${m}개월` : `${y}년`) : `${m}개월`;
      return `${dur}, ${range}`;
    }
  }
  return range;
};
export const formatShortDate = (s) => {
  if (!s) return '';
  const p = s.split('-');
  if (p.length === 3) {
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    return `${p[0].substring(2)}/${p[1]}/${p[2]} (${days[new Date(s).getDay()]})`;
  }
  return s;
};
export const formatVeryShortDate = (s) => {
  if (!s) return '';
  const p = s.split('-');
  return p.length === 3 ? `${p[1]}/${p[2]}` : s;
};
// 수익률 차트 '선택 기간·조회기간' 줄의 길이: "6개월11일" (사용자 요청 2026-11).
// 개월 = 시작일에 N개월을 더한 날(그 달에 같은 날이 없으면 말일)이 종료일을 넘지 않는 가장 큰 N,
// 일 = 그 날부터 종료일까지. UTC 정수로만 계산한다(시간대에 따라 하루가 밀리지 않게).
export const formatSpanMonthsDays = (startDate, endDate) => {
  const parse = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? [+m[1], +m[2] - 1, +m[3]] : null; };
  let a = parse(startDate), b = parse(endDate);
  if (!a || !b) return '';
  if (Date.UTC(b[0], b[1], b[2]) < Date.UTC(a[0], a[1], a[2])) [a, b] = [b, a];
  const [y1, m1, d1] = a;
  const endMs = Date.UTC(b[0], b[1], b[2]);
  const plusMonths = (n) => {
    const t = m1 + n, y = y1 + Math.floor(t / 12), mo = t % 12;
    return Date.UTC(y, mo, Math.min(d1, new Date(Date.UTC(y, mo + 1, 0)).getUTCDate()));
  };
  let months = (b[0] - y1) * 12 + (b[1] - m1);
  while (months > 0 && plusMonths(months) > endMs) months--;
  const days = Math.round((endMs - plusMonths(months)) / 86400000);
  if (months === 0) return `${days}일`;
  return days > 0 ? `${months}개월${days}일` : `${months}개월`;
};
// "24/08/06 ~ 25/02/17 (6개월11일)" — 요일 없이 날짜만 + 기간 길이.
export const formatPeriodRange = (startDate, endDate) => {
  const d = (s) => { const p = (s || '').split('-'); return p.length === 3 ? `${p[0].slice(2)}/${p[1]}/${p[2]}` : (s || ''); };
  const span = formatSpanMonthsDays(startDate, endDate);
  return `${d(startDate)} ~ ${d(endDate)}${span ? ` (${span})` : ''}`;
};

// ── 역사적 경기침체 구간 (차트 음영) ──
// NBER(전미경제연구소) 공식 미국 경기침체 구간 — FRED가 회색 음영으로 표시하는 것과 동일.
// 미국발 침체는 코스피 등 세계 증시에 파급되므로 '세계적 침체 구간' 참조로 사용한다.
// 신규 침체 발표 시(NBER 공식 확정 기준) 배열에 {start, end, label}을 1건 추가.
export const RECESSION_PERIODS: { start: string; end: string; label: string }[] = [
  { start: '1990-07-01', end: '1991-03-31', label: '90년대 초 침체' },
  { start: '2001-03-01', end: '2001-11-30', label: '닷컴 버블 붕괴' },
  { start: '2007-12-01', end: '2009-06-30', label: '글로벌 금융위기' },
  { start: '2020-02-01', end: '2020-04-30', label: '코로나19 침체' },
];

// 차트 category(날짜) 축에 맞춰 각 침체구간을 실제 데이터 날짜 경계로 스냅한다.
// XAxis가 category 축이라 ReferenceArea의 x1/x2는 데이터에 존재하는 날짜여야 정확히 렌더된다.
// dates: 'YYYY-MM-DD' 문자열 배열(정렬 여부 무관 — 내부에서 정렬 후 처리).
// 조회기간과 겹치는 침체구간만, 그 경계를 조회기간 안쪽 데이터 날짜로 클램프하여 반환.
export function recessionBandsForDates(
  dates: string[]
): { x1: string; x2: string; label: string }[] {
  if (!dates || dates.length < 2) return [];
  const sorted = [...dates].sort();
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const bands: { x1: string; x2: string; label: string }[] = [];
  for (const r of RECESSION_PERIODS) {
    if (r.end < first || r.start > last) continue; // 조회기간과 미겹침
    const lo = r.start < first ? first : r.start;
    const hi = r.end > last ? last : r.end;
    const x1 = sorted.find(d => d >= lo);          // lo 이상인 첫 데이터 날짜
    let x2: string | undefined;                     // hi 이하인 마지막 데이터 날짜
    for (let i = sorted.length - 1; i >= 0; i--) { if (sorted[i] <= hi) { x2 = sorted[i]; break; } }
    if (x1 && x2 && x1 <= x2) bands.push({ x1, x2, label: r.label });
  }
  return bands;
}

// ── 차트 드래그 구간 선택 — '비선택 구간 딤(scrim)' 밴드 ──
// 선택 구간을 밝게 칠하는 대신 **그 바깥을 어둡게 덮어** 대비를 만든다(사용자 요청 2026-08).
// 종전의 흰색 8~10% 하이라이트는 어두운 차트 배경에서 선택 범위가 거의 보이지 않았다 —
// 밝기를 더 올리면 선택 구간의 라인 색이 씻기므로, '선택은 원본 그대로 두고 밖을 덮는' 반전이 답이다.
// ⚠️ XAxis가 category(scalePoint) 축이라 ReferenceArea의 x1/x2는 **데이터에 존재하는 날짜**여야
// 정확히 렌더된다(recessionBandsForDates와 동일 제약). scalePoint는 bandwidth가 0이라
// x1..x2가 '두 점의 중심 사이'를 정확히 덮으므로, 아래 before/after 밴드가 선택 창과
// 빈틈·겹침 없이 정확히 상보(complement)를 이룬다.
// ⚠️ 경계를 rows에서만 고르고 하나라도 못 찾으면 **null**을 반환한다 — 조회기간이 바뀌어 낡은
// 선택 날짜가 데이터에 없을 때 '딤만 깔리고 선택 창은 없는(=차트 전체가 어두운)' 중간 상태를
// 차단한다(ReferenceArea의 ifOverflow는 밴드별로 따로 판정하므로 호출부의
// `refAreaLeft && refAreaRight` 조건만으로는 이 상태를 막을 수 없다).
// ⚠️ 이 null 계약만으로는 **부족하다** — 호출부가 3개 밴드에 `ifOverflow="hidden"`을 함께 줘야
// 완결된다. 기본값 'discard'는 `scale(첫 날짜)`가 부동소수 잔차로 `range()[0]`보다 ~1e-13
// 작아지는 폭에서 그 밴드만 통째로 버려, 여기서 정상 결과를 돌려줘도 화면에서는 한쪽만
// 어두워진다(실측 1년치 366행에서 폭의 약 8.6%). 자세한 근거는 CLAUDE.md 해당 절 참조.
// rows: 차트 데이터 배열(날짜 오름차순, 각 항목에 date). left/right: 드래그 양 끝(순서 무관).
export function selectionDimBands(
  rows: { date?: string }[] | null | undefined,
  left: string,
  right: string
): {
  start: string; end: string;
  before: { from: string; to: string } | null;
  after: { from: string; to: string } | null;
} | null {
  if (!rows || rows.length < 2 || !left || !right || left === right) return null;
  const i1 = rows.findIndex(d => d && d.date === left);
  const i2 = rows.findIndex(d => d && d.date === right);
  if (i1 === -1 || i2 === -1 || i1 === i2) return null;
  const lo = Math.min(i1, i2);
  const hi = Math.max(i1, i2);
  const first = rows[0] && rows[0].date;
  const last = rows[rows.length - 1] && rows[rows.length - 1].date;
  if (!first || !last) return null;
  const start = rows[lo].date as string;
  const end = rows[hi].date as string;
  return {
    start, end,
    // 선택 구간이 차트 끝에 닿으면 그쪽 딤은 폭 0이라 만들지 않는다.
    before: lo > 0 ? { from: first, to: start } : null,
    after: hi < rows.length - 1 ? { from: end, to: last } : null,
  };
}
export const getSeededRandom = (seedStr) => {
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) hash = Math.imul(31, hash) + seedStr.charCodeAt(i) | 0;
  const x = Math.sin(hash++) * 10000;
  return x - Math.floor(x);
};
export const getClosestValue = (dataObj, targetDateStr) => {
  if (!dataObj) return null;
  let d = new Date(targetDateStr);
  for (let i = 0; i < 15; i++) {
    const ds = d.toISOString().split('T')[0];
    if (dataObj[ds] !== undefined) return dataObj[ds];
    d.setDate(d.getDate() - 1);
  }
  return null;
};

// ─────────────────────────────────────────────────────────────────────────────
// 통합 수익률 차트·평가액 추이 표 — PC 통합 대시보드와 휴대폰 「투자수익」 화면이 **같이** 쓰는 단일 소스.
//   (2026-12-03 휴대폰 투자수익 화면 — 두 화면이 같은 날 같은 값을 보이게 PC 코드를 그대로 옮겨 왔다. 손복제 금지)
// ─────────────────────────────────────────────────────────────────────────────

// 통합 수익률 차트의 행. all = 조회구간 안의 통합 이력(날짜 오름차순 — useIntegratedData intSortedHistory를 날짜로 거른 것).
// twrCum = useIntegratedData intTwrCumByDate({ twr, cumProfit }).
export const buildIntChartRows = (all, twrCum, compStocks, stockHistoryMap) => {
  if (!Array.isArray(all) || all.length === 0) return [];
  // 조회구간 내 원금·평가가 신뢰 가능한 첫 행부터 그린다(과거 zero-base 모드 유효성 필터를 상시 적용).
  const filtered = (() => { const valid = all.filter(h => h.effectivePrincipal > 0 && h.evalAmount >= h.effectivePrincipal * 0.7); return valid.length > 0 ? valid : all; })();
  // 라인 = 누적 TWR을 조회시작(=filtered[0]) 기준으로 재베이스. 입출금이 있어도 곡선이 왜곡되지 않는다.
  const baseTwr = twrCum?.twr?.get(filtered[0].date) ?? 0;

  const comps = compStocks || [];
  const compBases = comps.map(comp => {
    if (!comp?.active || !comp?.code) return null;
    const series = stockHistoryMap?.[comp.code];
    if (!series) return null;
    for (let i = 0; i < filtered.length; i++) {
      const v = getClosestValue(series, filtered[i].date);
      if (v != null && v > 0) return v;
    }
    return null;
  });

  return filtered.map(h => {
    const t = twrCum?.twr?.get(h.date);
    const row = {
      date: h.date,
      evalAmount: h.evalAmount,
      costAmount: h.effectivePrincipal,
      // 라인 = 재베이스 누적 TWR(입출금 보정). 구간 선택은 두 끝점 TWR의 비 + 누적 실손익 차분을 쓴다.
      returnRate: t != null ? rebaseTwr(t, baseTwr) : 0,
      cumProfit: twrCum?.cumProfit?.get(h.date) ?? null,
    };
    comps.forEach((comp, ci) => {
      const key = `comp${ci + 1}Rate`;
      const base = compBases[ci];
      if (!comp?.active || !comp?.code || base == null) {
        row[key] = null;
        return;
      }
      const v = getClosestValue(stockHistoryMap?.[comp.code], h.date);
      row[key] = (v != null && v > 0) ? ((v / base) - 1) * 100 : null;
      row[`comp${ci + 1}Point`] = (v != null && v > 0) ? v : null;   // 그날 종가 — 매수·매도 표시(compTradeDots)가 쓴다
    });
    return row;
  });
};

// 비교 지수(KOSPI·S&P500·NASDAQ) 수익률 — 차트 행 날짜에 맞춰 그날(없으면 직전) 종가 ÷ 구간 첫 실데이터 − 1.
// 기준은 각 지수의 구간 안 **첫 실데이터**(PC 계좌 차트 finalChartData의 firstBase 규약 — 조회시작이 0%).
// ⚠️ 받은 시세가 없는 날은 null(합성값 금지 — 휴대폰은 실데이터만 그린다).
export const INT_INDEX_KEYS = ['kospi', 'sp500', 'nasdaq'];
export const buildIndexRates = (rows, marketIndices) => {
  const out = {};
  INT_INDEX_KEYS.forEach(k => {
    const series = marketIndices?.[k];
    const pts = (rows || []).map(r => (series ? getClosestValue(series, r.date) : null));
    const base = pts.find(v => v != null && v > 0);
    out[k] = pts.map(v => (base > 0 && v != null && v > 0 ? ((v / base) - 1) * 100 : null));
  });
  return out;
};

// 휴대폰 계좌 「수익률」 차트의 행(사용자 요청 2026-12-15) — 재료는 PC 계좌 차트와 **같은 행**(App buildAcctChart = finalChartData의 몸통)이고,
// 여기서는 고른 기간으로 잘라 PC finalChartData와 같은 규칙으로 다시 0% 맞춤만 한다:
//   나의 수익률 = 누적 TWR(twrByDate, 기록일이 아닌 날은 직전 기록일 값 이월)을 기간 안 첫 평가액>0 행 기준으로 재베이스(rebaseTwr) ·
//   그 행의 principalReturnRate가 null이면 null(PC 라인 미표시 계약) · 비교 종목 = 기간 안 첫 양수 종가 기준(PC compBases · buildIntChartRows와 같다).
// 반환 행 모양은 buildIntChartRows와 같다(evalAmount · costAmount · returnRate · cumProfit · compNRate) — 휴대폰 차트가 그대로 그린다.
// ⚠️ 여기서 평가액·원금을 새로 계산하지 말 것(해외는 USD 그대로 — PC 계좌 차트와 같은 프레임).
export const buildAcctChartRows = (acctRows, winStart, twrByDate, compStocks, stockHistoryMap) => {
  const all = (Array.isArray(acctRows) ? acctRows : []).filter(r => r && r.date && (!winStart || r.date >= winStart));
  if (all.length === 0) return [];
  const twrEntries = twrByDate && typeof twrByDate.entries === 'function'
    ? [...twrByDate.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)) : [];
  const twrAt = new Map();
  let tIdx = 0, curTwr = null;
  for (const r of all) {
    while (tIdx < twrEntries.length && twrEntries[tIdx][0] <= r.date) { curTwr = twrEntries[tIdx][1]; tIdx++; }
    twrAt.set(r.date, curTwr);
  }
  const baseItem = all.find(r => r.evalAmount > 0) || all[0];
  const baseTwr = twrAt.get(baseItem.date);
  const comps = compStocks || [];
  const compBases = comps.map(comp => {
    if (!comp?.active || !comp?.code) return null;
    const series = stockHistoryMap?.[comp.code];
    if (!series) return null;
    for (let i = 0; i < all.length; i++) {
      const v = getClosestValue(series, all[i].date);
      if (v != null && v > 0) return v;
    }
    return null;
  });
  return all.map(r => {
    const row = {
      date: r.date,
      evalAmount: r.evalAmount,
      costAmount: r.principalAmount,
      returnRate: r.principalReturnRate != null ? rebaseTwr(twrAt.get(r.date), baseTwr) : null,
      cumProfit: r.cumProfit ?? null,
    };
    comps.forEach((comp, ci) => {
      const key = `comp${ci + 1}Rate`;
      const base = compBases[ci];
      if (!comp?.active || !comp?.code || base == null) { row[key] = null; return; }
      const v = getClosestValue(stockHistoryMap?.[comp.code], r.date);
      row[key] = (v != null && v > 0) ? ((v / base) - 1) * 100 : null;
      row[`comp${ci + 1}Point`] = (v != null && v > 0) ? v : null;   // 그날 종가 — 매수·매도 표시(compTradeDots)가 쓴다
    });
    return row;
  });
};

// 평가액 추이 표의 행(일간 = intMonthlyHistory 그대로 · 주/월/년 = 대표일 압축 + 누적 차분).
// ⚠️ 기간 값은 **일별 지표의 누적 차분**이다. 압축한 행을 computeDailyMetricsSeries에 다시
//    넣지 말 것 — 그 함수의 상수와 bookDelta 관측이 전부 '하루치' 스케일 가정이라
//    기간 입력에서 동시에 무너진다(accumulateDailySeries 주석의 실측 4종).
//    여기서는 훅이 이미 만들어 둔 intTwrCumByDate(cumProfit·twr)를 경계 차분으로 읽기만 한다 —
//    **수익률 차트 라인과 같은 Map**이라 표와 차트의 구간 수익률이 구조적으로 정합한다.
export const buildIntPeriodRows = (intMonthlyHistory, intTwrCumByDate, intHistPeriod, totalPrincipal) => {
  // 화이트리스트 fail-safe: 'day'는 물론 미지의 값도 원본 배열을 그대로 반환한다(참조 동일).
  if (intHistPeriod !== 'week' && intHistPeriod !== 'month' && intHistPeriod !== 'year') return intMonthlyHistory;
  const asc = [...(intMonthlyHistory || [])].reverse();
  const packed = compressPeriodRows(asc, intHistPeriod);
  const cumProfit = intTwrCumByDate?.cumProfit;
  const twr = intTwrCumByDate?.twr;
  const okCount = intTwrCumByDate?.okCount;
  // ⚠️ 커서는 루프 **밖**에 둔다 — 안에 두면 기간마다 전체 배열을 다시 훑어 O(기간수 × 전체행수)가
  //    되고(주간 3년치면 회당 ~17만 회) 그 비용을 시세 갱신마다 치른다. packed도 asc도 오름차순이라
  //    단조 포인터로 O(n)에 끝난다(HistoryPanel의 periodModifiedCount 루프와 같은 규약).
  let fi = 0;
  const rows = packed.map((r, i) => {
    const prev = i > 0 ? packed[i - 1] : null;
    const ep = r.effectivePrincipal > 0 ? r.effectivePrincipal : totalPrincipal;
    // 기간 흐름 = 그 기간 일별 흐름의 **부호 있는 합**(⚠️ Math.abs 금지 — 음수 정정 행이
    // 유입으로 뒤집히면 오차가 원장 금액의 2배가 된다). 툴팁·진단 전용이며 산식에 쓰지 않는다.
    let pIn = 0, pOut = 0, pLedger = 0;
    while (fi < asc.length && asc[fi].date < r.periodStart) fi += 1;
    for (let k = fi; k < asc.length && asc[k].date <= r.periodEnd; k += 1) {
      const h = asc[k];
      pIn += h.netFlowIn || 0; pOut += h.netFlowOut || 0; pLedger += h.ledgerFlow || 0;
    }
    const cp = cumProfit?.get(r.date), cpP = prev ? cumProfit?.get(prev.date) : 0;
    const t = twr?.get(r.date), tP = prev ? twr?.get(prev.date) : 0;
    // 비교 대상(직전 기간)이 없거나 누적값을 못 구하면 '산출 불가'(null 계약).
    // ⚠️ **그 기간의 모든 날이 보류된 경우도 산출 불가다** — 누적이 갱신되지 않아 차분이 정확히
    //    0이 되지만 그건 '변동 없음'이 아니라 '아직 반영 안 됨'이고, 같은 순간 헤더 '오늘 수익'
    //    카드는 '-'를 띄운다. 기여일 카운트(okCount) 차분이 0이면 보류로 본다.
    //    (okCount 미제공이면 이 조건이 자동으로 꺼져 종전 동작 — 하위호환 fail-safe)
    const n = okCount?.get(r.date), nP = prev ? okCount?.get(prev.date) : 0;
    const noBase = !prev || cp == null || cpP == null || (n != null && nP != null && n === nP);
    return {
      ...r,
      monthlyChange: ep > 0 ? ((r.evalAmount - ep) / ep) * 100 : 0,
      dodAbsChange: noBase ? null : cp - cpP,
      dodChange: noBase ? 0 : (rebaseTwr(t, tP) ?? 0),
      // ⚠️ 압축 전 '대표일 하루치' 스칼라가 남지 않게 반드시 덮어쓴다.
      netFlowIn: pIn, netFlowOut: pOut, ledgerFlow: pLedger, netFlow: pLedger,
      // 직전 대표일의 평가금액 — 셀 툴팁이 '평가금액 차이 = 손익 + 순입출금'을 분해할 때 쓴다
      // (표에 실제로 그려진 두 칸으로 사용자가 검산할 수 있게). 일간 모드에는 없는 필드다.
      periodPrevEval: prev ? prev.evalAmount : null,
      // 직전 대표일 **날짜** — 측정 구간이 (직전 대표일, 이번 대표일] 반개구간임을 툴팁이 못 박을 때 쓴다.
      // ⚠️ 라벨(periodRangeLabel)은 '버킷 범위'라 시작값의 날짜가 아니다. 그 오독이 이 필드의 존재 이유다.
      periodPrevDate: prev ? prev.date : null,
    };
  });
  return rows.reverse();
};

export const getIndexLatest = (histObj) => {
  if (!histObj || Object.keys(histObj).length === 0) return { val: null, chg: null };
  const dates = Object.keys(histObj).sort();
  const latest = histObj[dates[dates.length - 1]];
  const prev = dates.length >= 2 ? histObj[dates[dates.length - 2]] : null;
  const chg = (prev && prev > 0) ? ((latest / prev) - 1) * 100 : null;
  return { val: latest, chg };
};

const getRowFocusables = (el) => {
  const tr = el.closest('tr');
  if (!tr) return [];
  return Array.from(tr.querySelectorAll(
    'input:not([type="hidden"]):not([disabled]), select:not([disabled]), td[tabindex="0"]'
  ));
};

export const handleTableKeyDown = (e, colKey) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    e.target.blur();
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const tbody = e.target.closest('tbody');
    if (!tbody) return;
    const inputs = Array.from(tbody.querySelectorAll(`[data-col="${colKey}"]`));
    const idx = inputs.indexOf(e.target);
    const next = e.key === 'ArrowDown' ? inputs[idx + 1] : inputs[idx - 1];
    if (next) { next.focus(); next.select?.(); }
  } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    const focusables = getRowFocusables(e.target);
    const idx = focusables.indexOf(e.target);
    const next = e.key === 'ArrowRight' ? focusables[idx + 1] : focusables[idx - 1];
    if (next) { next.focus(); next.select?.(); }
  }
};

export const handleReadonlyCellNav = (e) => {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
  e.preventDefault();
  const tr = e.target.closest('tr');
  const tbody = e.target.closest('tbody');
  if (!tr || !tbody) return;
  const focusables = getRowFocusables(e.target);
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const idx = focusables.indexOf(e.target);
    const next = e.key === 'ArrowRight' ? focusables[idx + 1] : focusables[idx - 1];
    if (next) { next.focus(); next.select?.(); }
  } else {
    const rows = Array.from(tbody.querySelectorAll('tr'));
    const rowIdx = rows.indexOf(tr);
    const cellIdx = focusables.indexOf(e.target);
    const nextRow = e.key === 'ArrowDown' ? rows[rowIdx + 1] : rows[rowIdx - 1];
    if (nextRow) {
      const nf = Array.from(nextRow.querySelectorAll(
        'input:not([type="hidden"]):not([disabled]), select:not([disabled]), td[tabindex="0"]'
      ));
      const target = nf[cellIdx] ?? nf[nf.length - 1];
      if (target) { target.focus(); target.select?.(); }
    }
  }
};

export const handleRowArrowNav = (e) => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault();
  const focusables = getRowFocusables(e.target);
  const idx = focusables.indexOf(e.target);
  const next = e.key === 'ArrowRight' ? focusables[idx + 1] : focusables[idx - 1];
  if (next) { next.focus(); next.select?.(); }
};

// ASS-Page 자산검증: 기존 계좌(baselineDate 미보유)의 기준일 = 직전 거래일(2026-05-15 금)
// 신규 계좌는 생성 시 가입일(startDate)을 baselineDate로 설정한다.
export const BASELINE_DEFAULT_DATE = '2026-05-15';

// 종목의 수동 종가 오버라이드 키 (gold는 code가 없으므로 'GOLD' 사용)
const overrideKeyForItem = (item: any, isGold: boolean): string =>
  item?.code || (isGold ? 'GOLD' : '');

// 특정 날짜 이후 최대 forwardDays 일 안의 가장 가까운 다음 값 (주말/공휴일 이후 첫 거래일 폴백)
const getForwardValue = (dataObj: Record<string, number> | null | undefined, targetDateStr: string, forwardDays: number): number | null => {
  if (!dataObj) return null;
  let d = new Date(targetDateStr);
  d.setDate(d.getDate() + 1);
  for (let i = 0; i < forwardDays; i++) {
    const ds = d.toISOString().split('T')[0];
    if (dataObj[ds] !== undefined) return dataObj[ds];
    d.setDate(d.getDate() + 1);
  }
  return null;
};

// 특정 날짜·종목의 단가 결정: 수동입력(manualPriceOverrides) 최우선 → 이력 → 순방향 근사 → 0
const resolvePriceForItem = (
  item: any,
  date: string,
  stockHistoryMap: Record<string, Record<string, number>>,
  indicatorHistoryMap: Record<string, any>,
  isGold: boolean,
  manualPriceOverrides?: Record<string, Record<string, number>> | null
): { price: number; source: 'manual' | 'history' | 'approximate' | 'none' } => {
  const ovKey = overrideKeyForItem(item, isGold);
  const manualRaw = ovKey ? manualPriceOverrides?.[ovKey]?.[date] : undefined;
  if (manualRaw != null && cleanNum(manualRaw) > 0) {
    return { price: cleanNum(manualRaw), source: 'manual' };
  }
  let price = 0;
  if (isGold) price = getClosestValue(indicatorHistoryMap?.goldKr, date) || 0;
  else if (item?.code) price = getClosestValue(stockHistoryMap?.[item.code], date) || 0;
  if (price > 0) return { price, source: 'history' };
  // 소급 조회 실패 시 최대 5거래일 순방향 조회 (주말·휴장일 검증 시 직후 첫 거래일가 활용)
  const dataObj = isGold ? indicatorHistoryMap?.goldKr : (item?.code ? stockHistoryMap?.[item.code] : null);
  const fwdPrice = getForwardValue(dataObj, date, 5) || 0;
  return fwdPrice > 0 ? { price: fwdPrice, source: 'approximate' } : { price: 0, source: 'none' };
};

// 특정 날짜의 종목별 평가 내역 + 합계 (검증 모달 P2가 사용)
export const calcPortfolioEvalDetail = (
  items: any[],
  accountType: string,
  date: string,
  stockHistoryMap: Record<string, Record<string, number>>,
  indicatorHistoryMap: Record<string, any>,
  currentFxRate = 1,
  manualPriceOverrides?: Record<string, Record<string, number>> | null
): { total: number; fxRate: number; items: any[]; hasAnyPrice: boolean; allExact: boolean; krwCash: number } => {
  const isGold = accountType === 'gold';
  const isOverseas = accountType === 'overseas';
  const fxRate = isOverseas
    ? (getClosestValue(indicatorHistoryMap?.usdkrw, date) || currentFxRate || 1)
    : 1;
  let totalEval = 0;
  let krwCash = 0;
  let hasAnyPrice = false;
  const detail: any[] = [];
  (items || []).forEach(item => {
    if (item.type === 'deposit') {
      // 해외계좌는 USD 예수금 × 그날 환율 + **원화 예수금**(환전 전 잔액, 환율 미적용).
      // ⚠️ 평가액을 만드는 모든 경로(추이표·통합 대시보드·자산검증·백필)가 이 한 줄을 지난다.
      const evl = depositRowEval(item, fxRate, isOverseas);
      // 원화 몫을 따로 싣는다(`krw`·`krwCash`) — 달러 표기 화면이 합계에서 원화를 빼고
      // 달러 자산만 되돌리는 데 쓴다(usdOfKrwFrame). 원화 프레임 합계(total)는 종전 그대로.
      const krw = depositKrwOf(item, isOverseas);
      krwCash += krw;
      totalEval += evl;
      hasAnyPrice = true;
      detail.push({ id: item.id, type: 'deposit', code: '', name: '예수금', quantity: null, price: null, source: 'deposit', eval: evl, krw });
      return;
    }
    if (item.type === 'fund') {
      // 펀드: 수동입력 → 해당 날짜 NAV 이력 → 현재 평가액 폴백 (일일 평가액에서 누락 금지)
      const fQty = cleanNum(item.quantity);
      const { price: histPrice, source } = resolvePriceForItem(item, date, stockHistoryMap, indicatorHistoryMap, false, manualPriceOverrides);
      let evl = 0;
      let usedSource: string = source;
      if (fQty > 0 && histPrice > 0) evl = fQty * histPrice * fxRate;
      else if (fQty > 0 && cleanNum(item.currentPrice) > 0) { evl = fQty * cleanNum(item.currentPrice) * fxRate; usedSource = 'currentPrice'; }
      else { evl = cleanNum(item.evalAmount) * fxRate; usedSource = 'evalAmount'; }
      if (evl > 0) { totalEval += evl; hasAnyPrice = true; }
      detail.push({ id: item.id, type: 'fund', code: item.code || '', name: item.name || '', quantity: fQty, price: histPrice || (usedSource === 'currentPrice' ? cleanNum(item.currentPrice) : null), source: usedSource, eval: evl });
      return;
    }
    if (item.type === 'savings') {
      // 예적금: 연이율 단리 누적 평가액 (해당 날짜 기준 — 과거 백필 시 그날까지만 누적)
      const evl = savingsEval(item, date) * fxRate;
      if (evl > 0) { totalEval += evl; hasAnyPrice = true; }
      detail.push({ id: item.id, type: 'savings', code: '', name: item.name || '예적금', quantity: null, price: null, source: 'savings', eval: evl });
      return;
    }
    const qty = cleanNum(item.quantity);
    if (!qty || qty <= 0) return;
    if (isManualCashRow(item, accountType)) {
      // 수동 현금 행: 시세 없이 투자금액이 곧 평가액(보유수량 1이라 단가 = 평가액).
      // source 'cash'는 allExact에서 정확값으로 친다 — 종가가 없다고 '데이터 없음'으로 두면
      // 그 행이 든 모든 날짜가 직전 값 이월로 굳어 추이표가 멈춘다.
      const evl = manualCashEval(item);
      totalEval += evl;
      hasAnyPrice = true;
      detail.push({ id: item.id, type: 'stock', code: '', name: item.name || MANUAL_CASH_CATEGORY, quantity: qty, price: evl, source: 'cash', eval: evl });
      return;
    }
    const { price, source } = resolvePriceForItem(item, date, stockHistoryMap, indicatorHistoryMap, isGold, manualPriceOverrides);
    const evl = price > 0 ? qty * price * fxRate : 0;
    if (evl > 0) { totalEval += evl; hasAnyPrice = true; }
    detail.push({ id: item.id, type: 'stock', code: item.code || '', name: item.name || (isGold ? 'KRX 금현물' : ''), quantity: qty, price: price || null, source, eval: evl });
  });
  // allExact: 모든 가격 종목이 '그 날짜의 정확한 종가/NAV'(또는 manual/deposit/savings)로 평가됐는지.
  // source가 'history'여도 stockHistoryMap[code][date]/goldKr[date] 키가 없으면 getClosestValue 소급
  // 근사(carry-back)이므로 exact 아님 → 종가 확정 기반 표시/기록의 게이트로 사용(useAutoConfirmHistory와 동일 판정).
  const allExact = detail.every(it => {
    if (it.source === 'deposit' || it.source === 'savings' || it.source === 'manual' || it.source === 'cash') return true;
    if (it.source !== 'history') return false;
    const src = isGold ? (indicatorHistoryMap?.goldKr || {}) : (it.code ? (stockHistoryMap?.[it.code] || {}) : {});
    return src[date] != null;
  });
  return { total: hasAnyPrice ? totalEval : 0, fxRate, items: detail, hasAnyPrice, allExact: hasAnyPrice && allExact, krwCash: hasAnyPrice ? krwCash : 0 };
};

// calcPortfolioEvalDetail 결과(detail items)에서 **예수금 몫만** 합산.
// ⚠️ 평가액 총액과 **같은 호출·같은 환율**에서 나온 값이라 '예수금 ⊆ 평가금액'이 논증이 아니라
//    구조로 보장된다. 예수금을 따로 재계산하지 말 것 — 해외계좌는 fxRate 폴백이 3단
//    (getClosestValue → currentFxRate → 1)이라 손 재현이 조용히 갈린다(calcPortfolioEvalDetail 참조).
//    반환값은 그 detail의 통화 프레임을 그대로 따른다(해외는 이미 그날 환율로 원화 환산됨).
export const depositEvalOf = (detailItems: any[]): number =>
  (detailItems || []).reduce((s: number, it: any) => s + (it && it.type === 'deposit' ? cleanNum(it.eval) : 0), 0);

// ── 메모 달력 🔄 종목 수량 변경 — holdingSnapshots 인접 diff에서 **라이브 파생**(복사 금지) ──
// 반환: { [date]: [{ portfolioId, accountName, prevDate, rows, cashBefore, cashAfter, cashDelta, currency, origin, afterManual, deleted }] }
// ⚠️ 달력(CalendarModal)과 종가 열 공급(buildQtyCloseMap, 앱 탭)이 **같은 함수**를 쓴다 — 한쪽만 따로
//    diff를 내면 행 키(row.key)가 갈려 종가 열이 조용히 '-'로 빈다.
// ⚠️ 스냅샷 kind는 baseline/auto 둘이 아니라 **manual**(자산검증 모달 withManualSnapshot)이 더 있고,
//    그건 **과거 임의 날짜**에 삽입된다 → 아래 배제 규칙이 없으면 옛 baseline 날짜에 가짜 칩이 뜬다.
//    `kind === 'baseline'` 단독 판정 금지: baseline 당일을 편집하면 그 kind가 'manual'로 덮여
//    baseline이 사라지므로, 인덱스 0·kind·baselineDate 세 조건을 OR로 걸어야 한다.
export const buildQtyChangesByDate = (portfolios: any[]): Record<string, any[]> => {
  const out: Record<string, any[]> = {};
  (portfolios || []).forEach((p: any) => {
    if (!p || p.accountType === 'simple' || p.accountType === 'matong') return;
    const snaps = (Array.isArray(p.holdingSnapshots) ? p.holdingSnapshots : [])
      .filter((s: any) => s && isValidIsoDate(s.date) && Array.isArray(s.items));
    if (snaps.length < 2) return;
    const sorted = [...snaps].sort((a: any, b: any) => String(a.date).localeCompare(String(b.date)));
    const baselineDate = p.baselineDate || '';
    const accountName = String(p.name || '계좌').trim();
    const keyOf = (it: any) => `${it?.type || 'stock'}:${it?.code || it?.name || ''}`;
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const cur = sorted[i];
      if (cur.kind === 'baseline') continue;                       // 부트스트랩은 '변경'이 아니다
      if (baselineDate && cur.date <= baselineDate) continue;      // pre-baseline 편집 방어
      if (p.deletedAt && cur.date >= p.deletedAt) continue;        // 삭제일 이후 기록 동결
      const acc = new Map();
      let cashBefore = 0;
      let cashAfter = 0;
      const add = (items: any[], field: 'before' | 'after') => (items || []).forEach((it: any) => {
        if (!it) return;
        if (it.type === 'deposit') {
          if (field === 'before') cashBefore += cleanNum(it.depositAmount);
          else cashAfter += cleanNum(it.depositAmount);
          return;
        }
        const k = keyOf(it);
        const e = acc.get(k) || {
          key: k, name: it.name || it.code || '', code: it.code || '', type: it.type || 'stock',
          before: 0, after: 0, unit: it.type === 'savings' ? 'krw' : 'qty',
        };
        if (it.name) e.name = it.name;
        // 예적금은 수량 개념이 없어 적립 원금(investAmount)의 변화를 대신 본다
        e[field] += it.type === 'savings' ? cleanNum(it.investAmount) : cleanNum(it.quantity);
        acc.set(k, e);
      });
      add(prev.items, 'before');
      add(cur.items, 'after');
      const rows = [...acc.values()]
        .map((r: any) => ({ ...r, delta: r.after - r.before }))
        .filter((r: any) => Math.round(r.delta * 1e6) !== 0);
      const cashDelta = cashAfter - cashBefore;
      // 수량·현금 모두 그대로면 항목을 만들지 않는다(구성 지문은 매입금액도 보므로 무변경 스냅샷이 존재)
      if (rows.length === 0 && Math.round(cashDelta) === 0) continue;
      (out[cur.date] = out[cur.date] || []).push({
        portfolioId: p.id, accountName, prevDate: prev.date, rows,
        cashBefore, cashAfter, cashDelta,
        // ⚠️ 해외계좌는 depositAmount 자체가 USD다(calcPortfolioEvalDetail의 deposit 분기가
        // fxRate를 곱하는 대상). ₩로 하드코딩하면 $2,000이 ₩2,000으로 보여 약 1,390배 어긋난다.
        // rebalTarget 기록의 currency 규약과 동일 — 원화 환산은 금지(환율 시점이 섞인다).
        currency: p.accountType === 'overseas' ? 'USD' : 'KRW',
        // manual = 매매가 아니라 자산검증 모달에서 사용자가 수량을 정정한 날
        origin: cur.kind === 'manual' ? 'manual' : 'auto',
        afterManual: prev.kind === 'manual',
        deleted: !!p.deletedAt,
      });
    }
  });
  return out;
};

// 🔄 수량 변경 행의 '그날 종가' — 계좌 통화 그대로(해외=USD, 원화 환산 금지). 시세가 없는 행은 null.
// 단가 결정은 자산검증·추이표와 **같은 resolvePriceForItem**(수동 종가 → 이력 → 순방향 근사)이다.
// exact=false는 그 날짜 키가 없어 가까운 거래일 값을 쓴 경우(주말·휴장일·미수집) — 화면은 흐리게 표시.
export const qtyClosePriceOf = (
  row: any,
  accountType: string,
  date: string,
  stockHistoryMap: Record<string, Record<string, number>>,
  indicatorHistoryMap: Record<string, any>,
  manualPriceOverrides?: Record<string, Record<string, number>> | null
): { price: number; exact: boolean } | null => {
  if (!row || row.type === 'savings' || row.type === 'deposit') return null;
  const isGold = accountType === 'gold';
  if (!isGold && !row.code) return null;   // 수동 현금 행 등 코드 없는 행은 시세가 없다
  const { price, source } = resolvePriceForItem(row, date, stockHistoryMap, indicatorHistoryMap, isGold, manualPriceOverrides);
  if (!(price > 0)) return null;
  const src = isGold ? indicatorHistoryMap?.goldKr : stockHistoryMap?.[row.code];
  return { price, exact: source === 'manual' || (source === 'history' && src?.[date] != null) };
};

// 메모 달력 🔄 패드의 종가 열 공급 — 키 `${portfolioId}|${date}` → { [row.key]: { price, exact } }.
// ⚠️ 앱 탭에서만 계산한다(stockHistoryMap은 앱 탭에만 있다). 별도 달력 창에는 이 작은 맵만 보낸다 —
//    종가 이력 전체를 창에 복제하지 말 것(수량이 바뀐 종목·날짜만 담아 수 KB 이내).
export const buildQtyCloseMap = (
  portfolios: any[],
  stockHistoryMap: Record<string, Record<string, number>>,
  indicatorHistoryMap: Record<string, any>
): Record<string, Record<string, { price: number; exact: boolean }>> => {
  const out: Record<string, Record<string, { price: number; exact: boolean }>> = {};
  const byId = new Map((portfolios || []).filter(Boolean).map((p: any) => [p.id, p]));
  const changes = buildQtyChangesByDate(portfolios);
  Object.keys(changes).forEach((date) => changes[date].forEach((g: any) => {
    const p: any = byId.get(g.portfolioId);
    const m: Record<string, { price: number; exact: boolean }> = {};
    g.rows.forEach((r: any) => {
      const c = qtyClosePriceOf(r, p?.accountType, date, stockHistoryMap, indicatorHistoryMap, p?.manualPriceOverrides);
      if (c) m[r.key] = c;
    });
    if (Object.keys(m).length > 0) out[`${g.portfolioId}|${date}`] = m;
  }));
  return out;
};

// 평가액 시계열을 계산할 날짜 집합 = 기록일(history) ∪ 구성 변경일(holdingSnapshots).
// ⚠️ 구성 변경일을 빼지 말 것(회귀 주의 — 종목 이관 이중 계상): 종목을 전부 다른 계좌로 옮겨
//    비운 계좌는 currentEval이 0이라 그날 라이브 기록이 만들어지지 않는다(useHistoryBackfill
//    효과#1의 `currentEval === 0` skip). 기록일만 평가하면 '비운 날'이 시계열에서 통째로 빠져
//    직전 구성이 carry-forward로 살아남고, 대상계좌는 같은 날 그 종목을 이미 반영하므로 그날
//    총자산이 이관 금액만큼 부풀려진다.
// ⚠️ 상한(effectiveDateKey): 21:00 이후 KR 구성 변경 스냅샷은 '내일' 날짜로 찍히므로
//    (getBackfillBoundaryKR) 미래 날짜가 시계열에 들어오지 않게 자른다.
// ⚠️ 통합(useIntegratedData marketSeries)·개별 차트(App activeCloseEvalByDate)·추이 표
//    (HistoryPanel displayEvalByDate)가 **같은 함수**를 써야 세 화면의 그날 평가액이 일치한다.
export const evalSeriesDates = (p: any, histDates: string[], effectiveDateKey: string): string[] => {
  const hd = [...new Set((histDates || []).filter(Boolean))];
  if (hd.length === 0) return [];
  const first = hd.slice().sort()[0];
  const snaps = (p?.holdingSnapshots || [])
    .map((s: any) => s?.date)
    .filter((d: string) => d && d > first && (!effectiveDateKey || d < effectiveDateKey));
  return [...new Set([...hd, ...snaps])].sort();
};

// 종가 확정 기반 평가액 시계열(carry-forward). 자산 평가액 추이·차트·통합 대시보드가 공용으로 사용해
// '저장된 라이브 값'이 아니라 항상 '수량 × 종가'를 표시하기 위한 단일 소스.
//  각 날짜에 대해:
//   - 정확 종가 완비(allExact) & 보유수량 확정 → 수량 × 종가 재계산값 (검증 모달 '재계산 합계'와 동일)
//   - 주말·공휴일·종가 미로드일·추정 수량 → 직전 정확값을 이월(carry-forward) — carry-back 근사로 튀지 않게
//   - 첫 정확값 이전 or 오늘(effectiveDateKey) → map 미설정 → 호출부가 저장값/라이브값으로 폴백
// 반환: Map<date, number> (정확값 또는 이월값이 있는 날짜만). 호출부는 `map.get(date) ?? 저장값`으로 사용.
//
// ⚠️ 펀드 기준가 공백 구제(fundGapEval — 2026-11-26 사용자 신고, 회귀 주의):
//    그날 **정확값이 빠진 종목이 펀드뿐**이면 그 펀드만 '그날 이전 마지막 기준가'로 계산하고 나머지는
//    그날 종가 그대로 쓴다. 펀드 NAV 조회처(미래에셋)가 막히면 펀드 하나(실측 비중 8%) 때문에
//    allExact가 매일 거짓이 되어 **계좌 전체가 한 달간 직전 값으로 이월**됐다 — 나머지 18종목(92%)의
//    실제 종가가 차트에 전혀 안 나오고 마지막 날 라이브 값에서 −9%p 절벽이 났다(퇴직연금 820,
//    10/28~11/25 평평). 주식·ETF·금은 구제하지 않는다(종가 미로드 = 부팅 중간 상태일 수 있다 —
//    그날은 종전처럼 이월). 펀드도 그날 이전 기준가가 한 번도 없으면 구제하지 않는다.
const fundNavKeysOf = (cache: Map<string, string[]>, stockHistoryMap: Record<string, Record<string, number>>, code: string): string[] => {
  let keys = cache.get(code);
  if (!keys) {
    const src = stockHistoryMap?.[code] || {};
    keys = Object.keys(src).filter(d => isValidIsoDate(d) && Number(src[d]) > 0).sort();
    cache.set(code, keys);
  }
  return keys;
};
export const lastNavOnOrBefore = (
  stockHistoryMap: Record<string, Record<string, number>>,
  code: string,
  date: string,
  cache: Map<string, string[]> = new Map(),
): number | null => {
  const keys = fundNavKeysOf(cache, stockHistoryMap, code);
  let lo = 0, hi = keys.length - 1, at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (keys[mid] <= date) { at = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return at < 0 ? null : Number(stockHistoryMap[code][keys[at]]);
};
// calcPortfolioEvalDetail 결과 r(allExact=false)를 받아, 정확값이 빠진 항목이 **기준가 이력이 있는 펀드뿐**이면
// 그 펀드만 마지막 기준가로 바꾼 합계를 돌려준다. 하나라도 다른 종류가 빠졌으면 null(호출부는 종전대로 이월).
export const fundGapEval = (
  r: { total: number; fxRate: number; items: any[]; hasAnyPrice: boolean },
  date: string,
  stockHistoryMap: Record<string, Record<string, number>>,
  cache: Map<string, string[]> = new Map(),
): number | null => {
  if (!r || !r.hasAnyPrice) return null;
  let total = r.total;
  let rescued = false;
  for (const it of r.items || []) {
    if (it.source === 'deposit' || it.source === 'savings' || it.source === 'manual' || it.source === 'cash') continue;
    if (it.source === 'history' && it.code && stockHistoryMap?.[it.code]?.[date] != null) continue; // 그날 정확값
    if (it.type !== 'fund' || !it.code) return null;
    const qty = cleanNum(it.quantity);
    if (!(qty > 0)) return null;
    const nav = lastNavOnOrBefore(stockHistoryMap, it.code, date, cache);
    if (!(nav != null && nav > 0)) return null;
    total += qty * nav * (r.fxRate || 1) - cleanNum(it.eval);
    rescued = true;
  }
  return rescued && total > 0 ? total : null;
};
export const buildCloseEvalSeries = (
  p: any,
  dates: string[],
  accountType: string,
  stockHistoryMap: Record<string, Record<string, number>>,
  indicatorHistoryMap: Record<string, any>,
  effectiveDateKey: string,
  fxRate = 1,
  // ⚠️ opts.depositOut — 평가액과 **짝을 이루는** 예수금 시계열을 함께 채운다(선택).
  //    미제공이면 이 함수의 동작이 종전과 1바이트도 다르지 않다(하위호환의 축).
  //    ⚠️ 예수금을 별도 함수로 다시 계산하지 말 것: 평가액이 이월(carry-forward)된 날에는
  //       예수금도 **같은 직전 날짜**의 값이어야 한다. 두 시계열을 독립으로 만들면
  //       "주말에 예수금만 갱신 → 예수금 > 평가금액"이 나온다(짝 이월이 그 방어선).
  opts?: { depositOut?: Map<string, number> | null } | null
): Map<string, number> => {
  const map = new Map<string, number>();
  if (!p) return map;
  const depositOut = opts?.depositOut || null;
  const mpo = p.manualPriceOverrides || {};
  const sorted = [...new Set(dates.filter(Boolean))].sort();
  let lastClose: number | null = null;
  let lastDeposit: number | null = null;
  const navKeyCache = new Map<string, string[]>(); // fundGapEval용 — 펀드 코드별 기준가 날짜(호출 1회 동안 재사용)
  for (const date of sorted) {
    if (date === effectiveDateKey) continue; // 오늘=라이브 → 호출부 처리(미설정)
    let closeVal: number | null = null;
    let depVal: number | null = null;
    const resolved = resolveHoldings(p, date);
    if (!resolved.estimated) {
      const r = calcPortfolioEvalDetail(resolved.items, accountType, date, stockHistoryMap, indicatorHistoryMap || {}, fxRate, mpo);
      const fundGap = (r.hasAnyPrice && !r.allExact && accountType !== 'gold') ? fundGapEval(r, date, stockHistoryMap, navKeyCache) : null;
      if (r.hasAnyPrice && r.allExact) { closeVal = r.total; depVal = depositEvalOf(r.items); }
      else if (fundGap != null) { closeVal = fundGap; depVal = depositEvalOf(r.items); }
      // ⚠️ '평가할 포지션이 하나도 없음'과 '가격을 못 구함'을 구분한다(이월 금지 — 회귀 주의).
      //    종목을 전부 다른 계좌로 이관/매도해 비운 계좌는 그날부터 평가액이 **진짜 0**인데,
      //    hasAnyPrice=false(가격 종목 0건)를 '데이터 공백'으로 보고 직전 값을 이월하면 이미
      //    옮겨간 종목이 원계좌에 영구히 남아 대상계좌와 **이중 계상**된다.
      //    detail이 비었다 = 예수금·펀드·예적금·수량>0 종목이 전부 없다 = 평가 대상 자체가 없다.
      else if (r.items.length === 0) { closeVal = 0; depVal = 0; }
    }
    if (closeVal != null) {
      lastClose = closeVal; lastDeposit = depVal;
      map.set(date, closeVal);
      if (depositOut && depVal != null) depositOut.set(date, depVal);
    } else if (lastClose != null) {
      map.set(date, lastClose);
      if (depositOut && lastDeposit != null) depositOut.set(date, lastDeposit);
    }
    // else: 미설정 → get() undefined → 호출부 저장값 폴백
  }
  return map;
};

export const calcPortfolioEvalForDate = (
  items: any[],
  accountType: string,
  date: string,
  stockHistoryMap: Record<string, Record<string, number>>,
  indicatorHistoryMap: Record<string, any>,
  currentFxRate = 1,
  manualPriceOverrides?: Record<string, Record<string, number>> | null
): number =>
  calcPortfolioEvalDetail(items, accountType, date, stockHistoryMap, indicatorHistoryMap, currentFxRate, manualPriceOverrides).total;

// 포트폴리오 항목 → 스냅샷 아이템 (수량·매입금액·구성 보존).
// purchasePrice/currentPrice/evalAmount는 시점별 수익률 차트의 매입금액·평가 폴백용
// (해외·금 계좌 매입단가, 펀드 과거 NAV 폴백). snapshotCompositionKey는 이 필드들을
// 키에 넣지 않으므로 가격 변동만으로 스냅샷이 새로 쌓이지 않는다.
export const snapshotItemsFromPortfolio = (items: any[]): any[] =>
  (items || []).map(it => ({
    code: it.code || '',
    name: it.name || '',
    type: it.type || 'stock',
    // 구분 — 수동 현금 행 판정(isManualCashShape)이 과거 날짜에도 성립하려면 스냅샷에 남아야 한다.
    category: it.category || '',
    quantity: cleanNum(it.quantity),
    investAmount: cleanNum(it.investAmount),
    depositAmount: cleanNum(it.depositAmount),
    // 해외계좌 원화 예수금 — 보존하지 않으면 과거 날짜 평가액이 그 몫만큼 빠져 추이표·차트가
    // 오늘과 갈린다(calcPortfolioEvalDetail이 스냅샷 items로 과거를 재계산하므로).
    depositAmountKrw: cleanNum(it.depositAmountKrw),
    purchasePrice: cleanNum(it.purchasePrice),
    currentPrice: cleanNum(it.currentPrice),
    evalAmount: cleanNum(it.evalAmount),
    // 예적금(savings): 평가액은 연이율로 누적 산출되므로 산출 필드를 함께 보존
    ...(it.type === 'savings' ? {
      annualRate: cleanNum(it.annualRate),
      startDate: it.startDate || '',
      endDate: it.endDate || '',
      deposits: Array.isArray(it.deposits) ? it.deposits.map(d => ({ date: d?.date || '', amount: cleanNum(d?.amount) })) : [],
    } : {}),
  }));

// 삭제된 종목의 종목명 복원용 code→name 맵. 종목 삭제 시 이름은 코드별 데이터(actualDividend/
// taxBaseHistory)에 저장되지 않지만, 보유 중 찍힌 holdingSnapshots에 name이 남아있어 오프라인으로
// 복원 가능하다('삭제됨' 유령 행이 기존처럼 종목명+코드를 표시하도록). 최신 스냅샷 이름이 우선하고,
// 현재 포트폴리오 항목 이름도 포함(정상 종목·무해).
export const buildHeldNameMap = (pf: any): { [code: string]: string } => {
  const map: { [code: string]: string } = {};
  const snaps = Array.isArray(pf?.holdingSnapshots) ? pf.holdingSnapshots : [];
  [...snaps]
    .sort((a: any, b: any) => String(a?.date || '').localeCompare(String(b?.date || '')))
    .forEach((s: any) => (s?.items || []).forEach((it: any) => {
      const code = String(it?.code || '');
      const name = String(it?.name || '').trim();
      if (code && name) map[code] = name;
    }));
  (pf?.portfolio || []).forEach((it: any) => {
    const code = String(it?.code || '');
    const name = String(it?.name || '').trim();
    if (code && name) map[code] = name;
  });
  return map;
};

// 구성 변경 감지용 지문 (가격 제외 — 수량·예수금·종목 구성만)
// ⚠️ 수동 현금 행 토큰(`:cash`)은 **그 모양일 때만** 붙인다 — 구분은 평가에 영향을 주는 유일한 경우가
//    현금 행뿐이라, 구분을 '현금'으로 바꾸거나 되돌린 날 새 스냅샷이 남아야 그날부터 평가가 바뀐다.
//    항상 구분을 담으면 기존 계좌 지문이 배포만으로 달라져 스냅샷이 한 번 더 쌓인다(원화 예수금 토큰과 같은 규약).
export const snapshotCompositionKey = (items: any[]): string =>
  JSON.stringify(
    snapshotItemsFromPortfolio(items)
      .map(it => `${it.type}:${it.code}:${it.quantity}:${it.depositAmount}:${it.investAmount}${it.depositAmountKrw ? `:${it.depositAmountKrw}` : ''}${isManualCashShape(it) ? ':cash' : ''}`)
      .sort()
  );

// 계좌에 자산검증 필드 보강 (로드/생성 시 호출). 기존 계좌는 baselineDate=직전거래일.
export const ensurePortfolioVerificationFields = (p: any): any => {
  if (!p || p.accountType === 'simple' || p.accountType === 'matong') return p;
  const next = { ...p };
  if (!next.manualPriceOverrides || typeof next.manualPriceOverrides !== 'object') next.manualPriceOverrides = {};
  if (typeof next.preBaselineVerified !== 'boolean') next.preBaselineVerified = false;
  if (!Array.isArray(next.holdingSnapshots)) next.holdingSnapshots = [];
  if (!next.baselineDate) {
    const start = next.portfolioStartDate || next.startDate || '';
    next.baselineDate = (start && start > BASELINE_DEFAULT_DATE) ? start : BASELINE_DEFAULT_DATE;
  }
  return next;
};

// 특정 날짜의 보유 종목 해결: baseline 이전 → baseline 스냅샷(추정),
// baseline 이후 → date 이하 최신 스냅샷. 스냅샷 없으면 현재 포트폴리오(추정).
export const resolveHoldings = (
  p: any,
  date: string
): { items: any[]; kind: string; estimated: boolean } => {
  const snaps = (p?.holdingSnapshots || []).filter((s: any) => Array.isArray(s?.items));
  if (snaps.length === 0) {
    return { items: p?.portfolio || [], kind: 'live', estimated: true };
  }
  const sorted = [...snaps].sort((a, b) => a.date.localeCompare(b.date));
  const baselineDate = p?.baselineDate || '';
  if (baselineDate && date < baselineDate) {
    const baseline = sorted.find((s: any) => s.kind === 'baseline') || sorted[0];
    return { items: withLegacyCashCategory(baseline?.items || [], p), kind: 'baseline', estimated: !p?.preBaselineVerified };
  }
  const eligible = sorted.filter((s: any) => s.date <= date);
  const chosen = eligible.length ? eligible[eligible.length - 1] : sorted[0];
  return { items: withLegacyCashCategory(chosen?.items || [], p), kind: chosen?.kind || 'baseline', estimated: false };
};

// 구분(category)을 보존하기 **전에** 찍힌 스냅샷의 수동 현금 행 복원(읽기 전용 — 저장값은 건드리지 않는다).
// 그 스냅샷 항목에는 category 키 자체가 없어 isManualCashShape가 성립하지 않고, 그러면 그 행이 든
// 과거 날짜가 전부 '종가 없음'으로 이월에 갇힌다. 조건: ① category 키가 **없고** ② 나머지 세 조건
// (코드 없음·수량 1·투자금액 > 0)을 만족하며 ③ 지금 계좌에 수동 현금 행이 실제로 있을 때만.
// ⚠️ ③을 빼지 말 것 — 코드를 아직 안 넣은 일반 종목 행이 과거에 잠깐 있었던 계좌에서 그 날짜를
//    현금으로 오인한다. 바뀐 게 없으면 원본 배열을 그대로 돌려준다(참조 보존).
const withLegacyCashCategory = (items: any[], p: any): any[] => {
  if (!Array.isArray(items) || items.length === 0) return items;
  const isLegacyCandidate = (it: any) => !!it && !('category' in it)
    && isManualCashShape({ ...it, category: MANUAL_CASH_CATEGORY });
  if (!items.some(isLegacyCandidate)) return items;
  if (!(p?.portfolio || []).some((it: any) => isManualCashShape(it))) return items;
  return items.map((it: any) => (isLegacyCandidate(it) ? { ...it, category: MANUAL_CASH_CATEGORY } : it));
};

// 그 날짜 보유 스냅샷의 예수금 합(자산검증 모달이 화면에 보여주는 값과 **같은 소스**).
// ⚠️ `kind === 'live'`(holdingSnapshots 0건)이면 **null**을 돌려준다 — 그때 resolveHoldings가 주는
//    items는 과거 구성이 아니라 `p.portfolio`(오늘의 라이브 구성)라, 그대로 쓰면 "과거 날짜에
//    오늘 예수금이 뜬다"는 바로 그 버그가 살아남는다. 호출부는 null이면 종전 폴백을 쓸 것.
//    (P1 스냅샷 효과가 모든 비현금 계좌에 baseline을 만들므로 실사용에서는 과도기 한 프레임뿐이다.)
// ⚠️ fxRate는 **그 날짜 환율**을 넘길 것(라이브 환율 금지 — 평가액 열과 프레임이 갈린다).
export const depositAmountAt = (p: any, date: string, fxRate = 1): number | null => {
  const resolved = resolveHoldings(p, date);
  if (resolved.kind === 'live') return null;
  // 해외계좌는 USD 예수금 × 그날 환율 + 원화 예수금(환율 미적용) — 평가액 열과 같은 프레임.
  const isOv = p?.accountType === 'overseas';
  return (resolved.items || []).reduce(
    (s: number, it: any) => s + (it && it.type === 'deposit' ? depositRowEval(it, fxRate, isOv) : 0), 0);
};

export const buildIndexStatus = (data, source) => {
  const now = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  if (!data || Object.keys(data).length === 0) {
    return { status: 'fail', source: '-', latestDate: '-', latestValue: 0, count: 0, gapDays: null, updatedAt: now };
  }
  const dates = Object.keys(data).sort();
  const latestDate = dates[dates.length - 1];
  const latestValue = data[latestDate];
  const today = new Date().toISOString().split('T')[0];
  const gapDays = Math.floor((new Date(today) - new Date(latestDate)) / (1000 * 60 * 60 * 24));
  const isPartial = dates.length <= 3;
  return {
    status: isPartial ? 'partial' : 'success',
    source,
    latestDate,
    latestValue,
    count: dates.length,
    gapDays,
    updatedAt: now
  };
};

export const parseIndexCSV = (text, fileName) => {
  const lines = text.trim().split('\n');
  if (lines.length < 2) return null;
  const header = lines[0].replace(/"/g, '').toLowerCase();
  const result = {};

  if (header.includes('price') && header.includes('change')) {
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].replace(/"/g, '').split(',');
      if (cols.length >= 2) {
        const rawDate = cols[0].trim();
        const price = parseFloat(cols[1].replace(/,/g, '').trim());
        if (!rawDate || isNaN(price) || price <= 0) continue;
        let dateStr = rawDate;
        if (rawDate.match(/[a-zA-Z]/)) {
          const d = new Date(rawDate);
          if (!isNaN(d)) dateStr = d.toISOString().split('T')[0];
        }
        if (dateStr.match(/^\d{4}-\d{2}-\d{2}$/)) result[dateStr] = price;
      }
    }
  }
  else if (header.includes('날짜') || header.includes('종가')) {
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].replace(/"/g, '').split(',');
      if (cols.length >= 2) {
        const rawDate = cols[0].trim().replace(/\./g, '-');
        const price = parseFloat(cols[1].replace(/,/g, '').trim());
        if (!rawDate || isNaN(price) || price <= 0) continue;
        if (rawDate.match(/^\d{4}-\d{2}-\d{2}$/)) result[rawDate] = price;
      }
    }
  }
  else if (header.includes('close') || header.startsWith('date')) {
    const cols0 = header.split(',');
    const closeIdx = cols0.findIndex(c => c.trim() === 'close');
    const dateIdx = cols0.findIndex(c => c.trim() === 'date');
    const ci = closeIdx >= 0 ? closeIdx : 4;
    const di = dateIdx >= 0 ? dateIdx : 0;
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].replace(/"/g, '').split(',');
      if (cols.length > ci) {
        const dateStr = cols[di]?.trim();
        const price = parseFloat(cols[ci]?.trim());
        if (dateStr && dateStr.match(/^\d{4}-\d{2}-\d{2}$/) && !isNaN(price) && price > 0) {
          result[dateStr] = price;
        }
      }
    }
  }

  return Object.keys(result).length > 0 ? result : null;
};

export const detectIndexFromFileName = (fileName) => {
  const upper = fileName.toUpperCase();
  if (upper.includes('KOSPI') || upper.includes('KS11') || upper.includes('코스피')) return 'kospi';
  if (upper.includes('SP500') || upper.includes('S&P') || upper.includes('SPX') || upper.includes('GSPC')) return 'sp500';
  if (upper.includes('NASDAQ') || upper.includes('NDQ') || upper.includes('IXIC') || upper.includes('나스닥')) return 'nasdaq';
  return null;
};

export const downloadCSV = (filename, csvString) => {
  const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
};

// ⚠️ 화면(HistoryPanel)과 **같은 공용 함수**(computeDailyMetricsSeries)를 써야 CSV 대조 시
//    값이 어긋나지 않는다 — 행별 독립 계산으로 되돌리면 보류 행의 흐름 이월이 깨진다.
//    evalByDate: 화면이 쓰는 평가액 재계산 Map(날짜→원화). 미전달 시 저장 evalAmount 사용.
//    bookByDate: 화면이 쓰는 장부액 Map(buildBookCostSeries). 미전달 시 보류 판정이 ΔV 폴백 →
//                화면과 '-' 판정이 갈릴 수 있으므로 가능하면 함께 넘길 것.
//    depositHistory/depositHistory2 미전달 시 흐름 0 → 기존 동작과 동일(하위호환).
export const buildHistoryCSV = (history, depositHistory, depositHistory2, rateOf, evalByDate, bookByDate) => {
  let csv = '﻿일자,평가자산,일간 손익,전일대비 수익률,순입출금\n';
  const sh = [...history].sort((a, b) => new Date(b.date) - new Date(a.date));
  const asc = [...sh].reverse();
  const evalOf = (h) => (evalByDate && evalByDate.get(h.date) != null) ? evalByDate.get(h.date) : h.evalAmount;
  const rows = asc.map((h, i) => {
    const prev = asc[i - 1];
    const flow = prev
      ? externalFlowInRange(depositHistory, depositHistory2, prev.date, h.date, rateOf)
      : { in: 0, out: 0 };
    return {
      date: h.date, evalAmount: evalOf(h), flowIn: flow.in, flowOut: flow.out, memoNet: flow.memoNet || 0,
      bookDelta: prev ? bookDeltaBetween(bookByDate, prev.date, h.date) : null,
    };
  });
  const metrics = computeDailyMetricsSeries(rows);
  sh.forEach(h => {
    const m = metrics.get(h.date) || { dodAbsChange: null, dodChange: 0, ledgerFlow: 0 };
    const v = evalOf(h);
    if (m.dodAbsChange == null) { csv += `${h.date},${v},,,${m.ledgerFlow || 0}\n`; return; }
    csv += `${h.date},${v},${m.dodAbsChange},${m.dodChange.toFixed(2)}%,${m.ledgerFlow || 0}\n`;
  });
  return csv;
};

export const buildLookupCSV = (lookupRows, history, comparisonMode, currentTotalEval) => {
  const modeText = comparisonMode === 'latestOverPast' ? '(현재/과거)-1 (%)' : '1- (과거/현재) (%)';
  let csv = `﻿일자,평가자산,${modeText}\n`;
  const validRecords = lookupRows.map(r => history.find(h => h.date === r.date)).filter(Boolean);
  let oldestEval = 0;
  if (validRecords.length > 0) oldestEval = validRecords.reduce((min, curr) => new Date(curr.date) < new Date(min.date) ? curr : min).evalAmount;
  [...lookupRows].sort((a, b) => new Date(b.date) - new Date(a.date)).forEach(row => {
    const rec = history.find(h => h.date === row.date);
    if (rec) {
      const pastEval = rec.evalAmount;
      const compareRate = comparisonMode === 'latestOverPast'
        ? (oldestEval > 0 ? ((pastEval / oldestEval) - 1) * 100 : 0)
        : (currentTotalEval > 0 ? (1 - (pastEval / currentTotalEval)) * 100 : 0);
      csv += `${row.date},${pastEval},${compareRate.toFixed(2)}%\n`;
    } else { csv += `${row.date},기록 없음,-\n`; }
  });
  return csv;
};

export const buildDepositCSV = (rows) => {
  let csv = '﻿일자,금액,합계,메모,원금제외\n';
  rows.forEach(h => { csv += `${h.date},${cleanNum(h.amount)},${cleanNum(h.cumulative)},${h.memo || ''},${h.noPrincipal ? 'Y' : ''}\n`; });
  return csv;
};

// ─────────────────────────────────────────────────────────────────────────────
// 한국 ETF 배당 과세 계산 (사용자 입력 매입 과표 → 분배락 과세표준 차분)
// 실제 운용사 관행: 주당 과세표준을 소수 둘째 자리로 반올림한 후 보유수량을 곱한다.
// ─────────────────────────────────────────────────────────────────────────────
export interface KrEtfPurchaseEvent {
  id?: string;
  date: string;            // 'YYYY-MM-DD'
  shares: number;          // 양의 정수
  taxBasePrice: number;    // 매입 시점 과표기준가, > 0 (소수점 허용)
}

export interface KrEtfSaleEvent {
  id?: string;
  date: string;            // 'YYYY-MM-DD'
  shares: number;          // 양의 정수
}

export interface KrEtfDividendEvent {
  exDate: string;             // 'YYYY-MM-DD'
  exTaxBasePrice: number;     // 배당락일 과표기준가, > 0
  perShareGrossDividend: number;  // 주당 세전 배당금, ≥ 0
}

export interface KrEtfTaxOptions {
  taxRate?: number;             // default 0.154 (배당소득세 15.4%)
  saleMethod?: 'avg';           // v1: 평균법만 지원 (FIFO 추후)
  sales?: KrEtfSaleEvent[];
  perShareDecimals?: number;    // 주당 과세표준 반올림 자릿수 (default 2)
}

export interface KrEtfTaxResult {
  weightedAvgTaxBase: number;   // 배당락일 시점 가중평균 매입 과표
  taxablePerShare: number;      // max(0, exBase - 가중평균), 소수 N자리 반올림
  totalShares: number;          // 배당락일 보유수량
  taxableAmount: number;        // taxablePerShare × totalShares (원, 반올림)
  tax: number;                  // 원천징수액 (원, 반올림)
  grossDividend: number;        // 세전 배당금 (원, 반올림)
  netDividend: number;          // 세후 배당금 (gross - tax)
}

export function calculateKrEtfDividendTax(
  purchases: KrEtfPurchaseEvent[],
  dividend: KrEtfDividendEvent,
  options: KrEtfTaxOptions = {},
): KrEtfTaxResult {
  const taxRate = options.taxRate ?? 0.154;
  const saleMethod = options.saleMethod ?? 'avg';
  const sales = options.sales ?? [];
  const perShareDecimals = options.perShareDecimals ?? 2;

  if (!Array.isArray(purchases) || purchases.length === 0) {
    throw new Error('매입 이벤트가 최소 1건 필요합니다.');
  }
  if (!dividend || !/^\d{4}-\d{2}-\d{2}$/.test(String(dividend.exDate || ''))) {
    throw new Error('배당락일이 올바른 YYYY-MM-DD 형식이 아닙니다.');
  }
  if (!(dividend.exTaxBasePrice > 0)) {
    throw new Error('배당락일 과표기준가는 0보다 커야 합니다.');
  }
  if (!(dividend.perShareGrossDividend >= 0)) {
    throw new Error('주당 세전 배당금은 0 이상이어야 합니다.');
  }
  if (saleMethod !== 'avg') {
    throw new Error(`saleMethod '${saleMethod}' 미지원 (v1: 'avg'만 지원)`);
  }

  purchases.forEach((p, i) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.date || ''))) {
      throw new Error(`매입[${i}] 날짜 형식 오류: ${p.date}`);
    }
    if (!Number.isFinite(p.shares) || p.shares <= 0 || !Number.isInteger(p.shares)) {
      throw new Error(`매입[${i}] 주식수는 양의 정수여야 합니다: ${p.shares}`);
    }
    if (!Number.isFinite(p.taxBasePrice) || p.taxBasePrice <= 0) {
      throw new Error(`매입[${i}] 과표기준가는 0보다 커야 합니다: ${p.taxBasePrice}`);
    }
  });
  sales.forEach((s, i) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s.date || ''))) {
      throw new Error(`매도[${i}] 날짜 형식 오류: ${s.date}`);
    }
    if (!Number.isFinite(s.shares) || s.shares <= 0 || !Number.isInteger(s.shares)) {
      throw new Error(`매도[${i}] 주식수는 양의 정수여야 합니다: ${s.shares}`);
    }
  });

  type Evt = { date: string; kind: 'B' | 'S'; shares: number; price?: number };
  const events: Evt[] = [
    ...purchases.map<Evt>(p => ({ date: p.date, kind: 'B', shares: p.shares, price: p.taxBasePrice })),
    ...sales.map<Evt>(s => ({ date: s.date, kind: 'S', shares: s.shares })),
  ]
    .filter(e => e.date < dividend.exDate)   // 배당락 전날 장 마감 보유분만(배당락일 매수는 권리 없음 · 배당락일 매도분은 이미 권리 확정)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.kind === b.kind ? 0 : a.kind === 'B' ? -1 : 1));

  let heldShares = 0;
  let totalCost = 0;
  for (const e of events) {
    if (e.kind === 'B') {
      totalCost += e.shares * (e.price as number);
      heldShares += e.shares;
    } else {
      if (e.shares > heldShares) {
        throw new Error(`매도 ${e.date}: 보유수량(${heldShares}) 초과 매도(${e.shares})`);
      }
      const costPerShare = heldShares > 0 ? totalCost / heldShares : 0;
      totalCost -= e.shares * costPerShare;
      heldShares -= e.shares;
    }
  }

  if (heldShares <= 0) {
    return {
      weightedAvgTaxBase: 0,
      taxablePerShare: 0,
      totalShares: 0,
      taxableAmount: 0,
      tax: 0,
      grossDividend: 0,
      netDividend: 0,
    };
  }

  const weightedAvgTaxBase = totalCost / heldShares;
  const rawTaxablePerShare = Math.max(0, dividend.exTaxBasePrice - weightedAvgTaxBase);
  const factor = 10 ** perShareDecimals;
  const taxablePerShare = Math.round(rawTaxablePerShare * factor) / factor;
  const totalShares = heldShares;
  const taxableAmount = Math.round(taxablePerShare * totalShares);
  const tax = Math.round(taxableAmount * taxRate);
  const grossDividend = Math.round(dividend.perShareGrossDividend * totalShares);
  const netDividend = grossDividend - tax;

  return {
    weightedAvgTaxBase,
    taxablePerShare,
    totalShares,
    taxableAmount,
    tax,
    grossDividend,
    netDividend,
  };
}

// 삼성운용 ETF 배당 과세 CSV 파싱
// 포맷: 1행=펀드명, 2행=기준일, 3행=헤더, 4행~=데이터(지급기준일,실지급일,분배율,분배금액,주당과세표준)
export const parseSamsungFundCSV = (text) => {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const records = {};
  for (let i = 3; i < lines.length; i++) {
    const cols = lines[i].split(',');
    if (cols.length < 5) continue;
    const refDate = cols[0].trim();
    if (!/^\d{8}$/.test(refDate)) continue;
    const yearMonth = `${refDate.slice(0, 4)}-${refDate.slice(4, 6)}`;
    records[yearMonth] = {
      referenceDate: refDate,
      paymentDate: cols[1].trim(),
      distributionRate: parseFloat(cols[2]) || 0,
      perShareAmount: parseInt(cols[3], 10) || 0,
      perShareTaxableBase: parseInt(cols[4], 10) || 0,
    };
  }
  return records;
};

// ─────────────────────────────────────────────────────────────────────────────
// 과거 목표비중 복원 (메모 달력 rebalTarget 기록 → 현재 리밸런싱 표에 적용)
// 상세 규약·회귀 주의는 CLAUDE.md "과거 목표비중 복원" 섹션 참조.
// ⚠️ 이 3함수는 순수 함수다 — calendarMemos를 읽기만 하고 절대 쓰지 않는다(INV-1).
// ─────────────────────────────────────────────────────────────────────────────

// 한 계좌의 rebalTarget 스냅샷 목록. (dayKey, portfolioId)당 1건 upsert라 날짜당 최대 1건.
// 반환: [{ dayKey, memo }] — 날짜 **내림차순**(최신 우선). ISO 문자열 사전순 = 시간순.
export const listRebalTargetSnapshots = (calendarMemos, portfolioId) => {
  if (!calendarMemos || typeof calendarMemos !== 'object' || Array.isArray(calendarMemos) || !portfolioId) return [];
  const out = [];
  for (const dayKey of Object.keys(calendarMemos)) {
    if (!isValidIsoDate(dayKey)) continue;
    const arr = calendarMemos[dayKey];
    if (!Array.isArray(arr)) continue;
    // ⚠️ normalizeCalendarMemos는 "항목이 객체인가"만 보고 rows를 검증하지 않는다 → 여기서 방어.
    const memo = arr.find(m => m && m.kind === 'rebalTarget' && m.portfolioId === portfolioId
      && Array.isArray(m.rows) && m.rows.length > 0);
    if (memo) out.push({ dayKey, memo });
  }
  out.sort((a, b) => (a.dayKey < b.dayKey ? 1 : a.dayKey > b.dayKey ? -1 : 0));
  return out;
};

const rbCodeKey = (s) => String(s ?? '').trim().toUpperCase();
const rbNameKey = (s) => String(s ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

// 스냅샷 rows[] ↔ 현재 표(rebalanceData) 1:1 매칭.
// ⚠️ 스냅샷 rows에는 종목 **id가 없다**(App.tsx buildRebalTargetEntry) → (code, name) 2패스 휴리스틱.
// ⚠️ 인덱스·순서 폴백 금지 — 스냅샷은 카테고리 재배치 순, 현재 표는 정렬 상태 순이라 서로 다르다.
//    순서로 맞추면 엉뚱한 종목에 비중이 조용히 박힌다.
// ⚠️ 애매하면(같은 코드/이름이 2행) 임의 선택 대신 **보류** — 조용한 오적용보다 명시적 미적용이 낫다.
export const matchRebalTargetRows = (rows, items) => {
  const src = Array.isArray(rows) ? rows : [];
  const cur = (Array.isArray(items) ? items : []).filter(it => it && it.id != null);
  const byCode = new Map(), byName = new Map();
  const push = (map, key, v) => { if (!key) return; const a = map.get(key); if (a) a.push(v); else map.set(key, [v]); };
  cur.forEach(it => { push(byCode, rbCodeKey(it.code), it); push(byName, rbNameKey(it.name), it); });

  const used = new Set();
  const matched = [], skipped = [], pending = [];
  const freeOf = (a) => (a || []).filter(it => !used.has(it.id));
  const take = (row, it, value, by) => {
    used.add(it.id);
    matched.push({
      id: it.id, value, by,
      code: it.code || '', curName: it.name || '', snapName: row.name || '',
      prevRatio: cleanNum(it.effectiveTargetRatio), isSavings: it.type === 'savings',
      // 기록된 목표금액(숫자일 때만). 구버전 기록에는 없으므로 null이 정상 — 소비 측에서 건너뛴다.
      amount: typeof row.targetAmount === 'number' && Number.isFinite(row.targetAmount) && row.targetAmount >= 0
        ? row.targetAmount : null,
      prevAmount: it.hasTargetAmount ? cleanNum(it.effectiveTargetAmount) : null,
    });
  };

  // ① 코드 정확 일치(trim+대문자) — 후보가 유일할 때만
  for (const row of src) {
    if (!row || typeof row !== 'object') { skipped.push({ name: '', code: '', value: 0, why: 'bad-row' }); continue; }
    // ⚠️ Number()로 변환하지 말 것 — Number(null)/Number('')/Number([])가 전부 0이 되어 손상된 행이
    //    "목표비중 0%"로 조용히 적용된다. buildRebalTargetEntry는 항상 cleanNum 숫자를 쓴다.
    const value = row.targetRatio;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1000) {
      skipped.push({ name: row.name || '', code: row.code || '', value: 0, why: 'bad-value' });
      continue;
    }
    const ck = rbCodeKey(row.code);
    if (!ck) { pending.push({ row, value }); continue; }          // 예적금·수동 펀드·코드 미입력
    const cand = freeOf(byCode.get(ck));
    if (cand.length === 1) { take(row, cand[0], value, 'code'); continue; }
    if (cand.length > 1) {                                        // 같은 코드 2행(코드 유일성 검사 없음)
      const nk = rbNameKey(row.name);
      const narrow = nk ? cand.filter(it => rbNameKey(it.name) === nk) : [];
      if (narrow.length === 1) take(row, narrow[0], value, 'code+name');
      else skipped.push({ name: row.name || '', code: row.code || '', value, why: 'ambiguous' });
      continue;
    }
    pending.push({ row, value });                                 // 코드 표기 변경 → 이름 폴백
  }

  // ② 이름 정확 일치(NFC+소문자+공백정규화) — 유일할 때만 + 예적금 타입 힌트
  //    curQty === null ⟺ savings (buildRebalTargetEntry) — 코드 없는 행끼리 오매칭을 막는 유일한 단서.
  for (const { row, value } of pending) {
    const nk = rbNameKey(row.name);
    if (!nk) { skipped.push({ name: '', code: row.code || '', value, why: 'blank-key' }); continue; }
    const wantSavings = row.curQty === null;
    const cand = freeOf(byName.get(nk)).filter(it => (it.type === 'savings') === wantSavings);
    if (cand.length === 1) take(row, cand[0], value, 'name');
    else skipped.push({ name: row.name || '', code: row.code || '', value, why: cand.length ? 'ambiguous' : 'missing' });
  }

  const mid = new Set(matched.map(m => m.id));
  const untouched = cur.filter(it => !mid.has(it.id));
  return {
    matched, skipped, untouched,
    appliedSum: matched.reduce((s, m) => s + m.value, 0),
    untouchedSum: untouched.reduce((s, it) => s + cleanNum(it.effectiveTargetRatio), 0),
  };
};

// 투자선택(settings.mode) × 목표모드(settings.targetMode) 조합으로 목표비중 슬롯을 고른다.
// ⚠️ 적립식은 '이번 적립금을 어떻게 나눌지'라 리밸런싱·목표금액의 '자산 전체 목표 배분'과 의미가
//    다르다 → 슬롯을 분리해 두 모드가 서로의 값을 덮지 않게 한다. 값을 실제로 0으로 지우는 방식은
//    되돌릴 수 없어 폐기.
// ⚠️ 미러 상태(mirrorField)도 같이 분리해야 한다 — 공유하면 리밸런싱에서 켠 라이브 미러가 적립식
//    슬롯까지 현재 비중으로 추종시킨다.
// ⚠️ 이 함수가 유일한 슬롯 결정 지점이다. usePortfolioData(계산)·RebalancingPanel(편집·미러·복원)이
//    반드시 공유할 것 — 한쪽만 손복제하면 화면과 계산이 서로 다른 슬롯을 읽는다.
// ⚠️ readFields = '읽기 폴백' 우선순위. 현재 슬롯이 **미설정**이면 이웃 슬롯에서 이어받아 읽는다
//    (readTargetRatio). 쓰기는 **절대 폴백하지 않는다**(항상 slotField) — 저장값 무수정 규약.
//    이게 없으면 슬롯 축(투자선택·고정/수시변경)이 바뀌는 순간, 사용자가 정한 목표가 그대로 살아
//    있는데도 화면·계산이 0%가 된다. 리밸런싱 모드에서 0%는 '전량 매도' 지시라 위험하고, 그 0%가
//    달력 스냅샷(buildRebalTargetEntry)에 박제되면 유일한 복구 기록까지 잃는다.
//    ⚠️ 실제 사고: 2026-08-03 슬롯 분리 배포(ed78d5e)가 targetRatioAcc를 신설하면서, 이미 적립식이던
//    계좌들의 기존 목표비중(targetRatio)이 **사용자 조작 0회로** 화면에서 0%가 됐다.
//    우선순위 = 같은 투자선택의 반대 목표모드(고정↔수시변경 = 잠금 상태 차이일 뿐) → 반대 투자선택.
export const resolveTargetSlots = (settings) => {
  const acc = settings?.mode === 'accumulate';
  const varMode = settings?.targetMode === 'variable';
  const slotOf = (a, v) => (a ? (v ? 'targetRatioAccVar' : 'targetRatioAcc') : (v ? 'targetRatioVar' : 'targetRatio'));
  return {
    isAccumulateSlot: acc,
    slotField: slotOf(acc, varMode),
    readFields: [slotOf(acc, varMode), slotOf(acc, !varMode), slotOf(!acc, varMode), slotOf(!acc, !varMode)],
    overrideField: acc
      ? (varMode ? 'targetRatioAccVarOverride' : 'targetRatioAccOverride')
      : (varMode ? 'targetRatioVarOverride' : 'targetRatioOverride'),
    mirrorField: acc
      ? (varMode ? 'targetMirrorAccVar' : 'targetMirrorAccFixed')
      : (varMode ? 'targetMirrorVar' : 'targetMirrorFixed'),
  };
};

// 목표비중 슬롯이 '설정됨'인가. ⚠️ cleanNum(x) || 0 으로 판정하지 말 것 — 그러면 '미설정'과
// '사용자가 명시적으로 넣은 0%'가 같은 값이 되어, 0% 목표가 폴백에 조용히 덮인다.
// 목표금액의 hasRawTargetAmount(usePortfolioData)와 **같은 타입 기반 규약**이다.
export const hasRatio = (v) => (
  typeof v === 'number' ? Number.isFinite(v) : (typeof v === 'string' ? /\d/.test(v) : false)
);

// 항목의 실효 목표비중을 읽는다(라이브 미러 판정은 호출부 책임). readFields를 순서대로 훑어
// 처음 '설정됨'인 슬롯을 채택하고, 하나도 없으면 0.
// ⚠️ 이 함수는 **읽기 전용**이다. 반환된 field로 되쓰지 말 것 — 쓰기는 항상 slotField다.
export const readTargetRatio = (item, slots) => {
  const fields = (slots && slots.readFields) || [];
  for (let i = 0; i < fields.length; i++) {
    const v = item ? item[fields[i]] : undefined;
    if (hasRatio(v)) return { value: cleanNum(v) || 0, field: fields[i], inherited: i > 0 };
  }
  return { value: 0, field: fields[0], inherited: false };
};

// 매칭된 종목의 목표 슬롯에 복원값을 쓴다. 변경이 없으면 **같은 참조**를 반환(불필요한 저장 트리거 방지).
// ⚠️ overrideField는 미러 상태와 무관하게 **항상 true** — 수동 blur(미러 'on'일 때만 override)와
//    의도적으로 다르다. settings는 같은 accountType 계좌 전체가 공유하므로(updateSettingsForType),
//    형제 계좌에서 미러를 켰다 끄면 override 없는 슬롯이 '현재 비중'으로 영구히 덮어써진다.
//    복원값은 사용자가 의도적으로 채택한 목표이므로 그 사고에서 반드시 보호해야 한다.
export const applyRebalTargetRatios = (items, ratioById, opts) => {
  const slotField = opts?.slotField;
  const overrideField = opts?.overrideField;
  if (!Array.isArray(items) || !ratioById || !slotField) return items;
  let changed = false;
  const next = items.map(it => {
    if (!it || it.id == null || !Object.prototype.hasOwnProperty.call(ratioById, it.id)) return it;
    changed = true;
    const patched = { ...it, [slotField]: ratioById[it.id] };
    if (overrideField) patched[overrideField] = true;
    return patched;
  });
  return changed ? next : items;
};

// 네이버 배당 이력 API 응답(`result[]`) → `{ amounts: {YYYY-MM: 주당분배금}, exDates: {YYYY-MM: YYYY-MM-DD} }`.
// ⚠️ 분배금 현황 표(DividendSummaryTable)와 백테스트 종목 조회(backtestFetch)가 **같은 함수를
//    공유**한다 — 각자 파서를 두면 같은 종목이 화면마다 다른 주당분배금으로 뜬다.
// 저장 키는 앱 전체 규약대로 **배당락월**(지급월 아님)이다.
export const parseDividendApiResult = (result) => {
  const amounts = {};
  const exDates = {};
  (Array.isArray(result) ? result : []).forEach(({ dividendAmount, exDividendAt }) => {
    // Naver 배당락일 형식: "YYYY.MM.DD" — 형식이 어긋난 항목은 건너뜀
    const m = /^(\d{4})\.(\d{1,2})\.(\d{1,2})$/.exec(String(exDividendAt || '').trim());
    if (!m) return;
    const ds = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    const key = `${m[1]}-${m[2].padStart(2, '0')}`;
    amounts[key] = (amounts[key] || 0) + dividendAmount;
    if (!exDates[key] || ds > exDates[key]) exDates[key] = ds;
  });
  return { amounts, exDates };
};

// ── 날짜별 '계좌별 현황' 행 — 통합 대시보드 추이표 팝업과 메모 달력 팝업의 **단일 소스** ─────────
// 원래 IntegratedDashboard의 histDetailRows useMemo 본문이었다. 메모 달력 날짜 칸의 자산 스냅샷을
// 클릭해도 같은 표를 띄우게 되면서 순수 함수로 승격했다.
// ⚠️ 두 화면이 **각자 계산하도록 되돌리지 말 것** — 같은 날짜에 다른 소계가 나오면
//    "달력 칸의 총자산 = 팝업 소계 = 추이 차트 그날 값" 불변식이 깨진다.
// 규칙(전부 종전 그대로 — 아래 4분기의 판정 순서를 바꾸지 말 것):
//  ① isTest 계좌 제외(차트 값과 일치) / 삭제 계좌는 라이브 시점 및 `date >= deletedAt` 제외
//  ② 오늘(realtimeDate + 라이브 자산>0)은 summary.currentEval — 통합 표 합계와 일치
//  ③ 현금성(matong·simple)은 p.history 스냅샷 carry-forward(0 포함), 원금=예수금=평가(수익 0)
//  ④ 시장 계좌는 accountSeriesById(= marketSeries, '수량 × 종가')를 carry-forward
//     — 저장된 라이브 evalAmount가 아니다(buildCloseEvalSeries 단일 소스 규약).
// ⚠️ 빈 결과도 **같은 형태**여야 소비자 가드가 균일해진다(rows/weight/totalReturnRate 접근이
//    분기마다 갈리면 한쪽만 null 가드를 빠뜨린다).
export const EMPTY_HIST_DETAIL = { rows: [], totalEval: 0, totalPrincipal: 0, totalDeposit: 0, totalProfit: 0, totalReturnRate: null };
export const buildHistDetailRows = (opts) => {
  const o = opts || {};
  const date = o.date;
  const portfolios = o.portfolios;
  if (!date || !Array.isArray(portfolios)) return EMPTY_HIST_DETAIL;
  const summaries = Array.isArray(o.portfolioSummaries) ? o.portfolioSummaries : [];
  const seriesById = o.accountSeriesById || {};
  const activePortfolioId = o.activePortfolioId ?? null;
  const activeHistory = Array.isArray(o.activeHistory) ? o.activeHistory : null;
  // realtimeDate = intMonthlyHistory[0].date(오늘 = 실시간 값을 쓰는 날짜).
  // ⚠️ 라이브 자산이 0(예: 유일 계좌 삭제 → 빈 계좌 자동생성)이면 computedIntHistory가 today를
  //    추가하지 않아 그 date가 '과거' 최신점이 된다 → 이때 realtime 취급하면 그 과거점에서 삭제
  //    계좌를 잘못 제외해 차트와 어긋난다. 따라서 라이브 자산이 있을 때만 realtime(오늘)으로 판정.
  const isRealtimeDate = !!o.realtimeDate && date === o.realtimeDate && (o.liveTotalEval || 0) > 0;

  let totalEval = 0, totalPrincipal = 0, totalDeposit = 0;
  const rows = [];
  portfolios.forEach(p => {
    if (!p) return;
    if (p.isTest) return; // TEST 계좌는 추이 팝업 소계에서 제외(차트 값과 일치)
    // 삭제 계좌: 삭제일 이후(및 라이브 시점)는 제외 — 삭제일 이전 과거 날짜만 표시(차트 값과 일치)
    if (p.deletedAt && (isRealtimeDate || date >= p.deletedAt)) return;
    const summary = summaries.find(s => s.id === p.id);
    const isCash = p.accountType === 'matong' || p.accountType === 'simple';
    let evalAmt = 0;
    // 시장 계좌: 평가금액을 만든 **그 날짜·그 계산**에서 나온 예수금(accountSeriesById[].depositMap).
    // 미설정이면 종전대로 summary(라이브)로 폴백한다.
    let seriesDeposit: number | undefined;
    if (isRealtimeDate) {
      // 오늘은 실시간 평가금 사용 → 테이블 합계와 일치
      evalAmt = summary?.currentEval || 0;
    } else if (isCash) {
      // 현금성 계좌(마통·직접입력): 일별 자동 스냅샷(p.history)을 carry-forward로 복원해 그날의
      // 잔액을 그대로 표시한다(현재값을 과거 날짜에 소급하지 않음). 추이 차트(computedIntHistory)와
      // 동일 규칙(스냅샷 carry-forward, 0 포함) → 소계가 차트 그날 값과 일치.
      const startDate = summary?.startDate || p.portfolioStartDate || p.startDate || '';
      if (startDate && startDate > date) return;
      const hist = (activeHistory && p.id === activePortfolioId) ? activeHistory : (p.history || []);
      const sorted = [...hist].filter(h => h?.date && typeof h.evalAmount === 'number' && h.evalAmount >= 0).sort((a, b) => a.date.localeCompare(b.date));
      const rec = sorted.filter(h => h.date <= date).pop();
      evalAmt = rec ? rec.evalAmount : 0;
    } else {
      // 시장 계좌: 통합 추이 차트(computedIntHistory)와 '동일한' 시계열(marketSeries)을 재사용한다.
      const series = seriesById[p.id];
      if (!series || !series.dates || series.dates.length === 0) return;
      let last = 0;
      let lastDate = '';
      for (const d of series.dates) {
        if (d <= date) { last = series.map.get(d); lastDate = d; }
        else break;
      }
      if (!(last > 0)) return;
      evalAmt = last;
      // ⚠️ 예수금은 반드시 평가금액과 **같은 커서(lastDate)** 로 읽는다 — `date`로 다시 조회하면
      //    평가액이 이월된 날(주말·종가 미로드)에 예수금만 최신 스냅샷이 되어 예수금 > 평가금액이 난다.
      const dm = series.depositMap;
      if (dm) {
        const dv = dm.get(lastDate);
        if (Number.isFinite(dv)) seriesDeposit = dv;
      }
    }
    if (evalAmt <= 0) return;
    totalEval += evalAmt;
    const isOverseas = p.accountType === 'overseas';
    const fxRate = isOverseas ? (p.avgExchangeRate || 1) : 1;
    const currentPrincipalKRW = (p.principal || 0) * fxRate;
    const deps = p.depositHistory || [];
    const wds = p.depositHistory2 || [];
    // ⚠️ 원화 행(currency:'KRW')은 달러 원금 역추산에서 빼고, 아래 원화 원금(overseasKrwPrincipalAt)이 따로 본다 —
    //    섞으면 원화 입금이 달러 원금을 소급해서 깎는다(useIntegratedData effectivePrincipal과 같은 분리).
    const futureDeposits = deps.filter(d => d.date > date && !isKrwLedgerRow(d)).reduce((s, d) => s + (d.amount || 0) * (isOverseas ? (d.fxRate || 1) : 1), 0);
    const futureWithdrawals = wds.filter(d => d.date > date && !isKrwLedgerRow(d)).reduce((s, d) => s + (d.amount || 0) * (isOverseas ? (d.fxRate || 1) : 1), 0);
    // 해외계좌 원화 예수금 = 통합(원화 프레임)의 원화 투자원금 — 추이 차트(computedIntHistory)와 같은 공유 함수.
    const krwPrincipal = isOverseas ? overseasKrwPrincipalAt(date, depositKrwTotalOf(p.portfolio, true), deps, wds) : 0;
    // 현금성 계좌는 투자원금=평가금액=예수금 불변 → 수익·수익률 항상 0. 그 외는 입출금 시점 보정식 유지.
    const effPrincipal = isCash
      ? evalAmt
      : Math.max(0, currentPrincipalKRW - futureDeposits + futureWithdrawals) + krwPrincipal;
    totalPrincipal += effPrincipal;
    // ⚠️ 시장 계좌 예수금은 **그날의 기록값**이다(자산검증 모달과 같은 소스 = 보유 스냅샷).
    //    `summary.depositAmount`는 **오늘의 라이브** 예수금이라 과거 날짜에 쓰면 안 된다 —
    //    되돌리면 "과거 어느 날을 눌러도 오늘 예수금이 뜬다"는 버그가 재발한다(2026-08 사용자 보고).
    //    오늘 행(isRealtimeDate)만은 라이브가 정답이다(평가금액도 summary.currentEval이라 같은 프레임).
    const depositAmt = isCash
      ? effPrincipal
      : (seriesDeposit != null ? seriesDeposit : (summary?.depositAmount || 0));
    totalDeposit += depositAmt;
    const name = (summary?.name || p.name || p.id) + (p.deletedAt ? ' (삭제됨)' : '');
    const profit = evalAmt - effPrincipal;
    const returnRate = effPrincipal > 0 ? (profit / effPrincipal) * 100 : 0;
    rows.push({ id: p.id, name, evalAmount: evalAmt, principal: effPrincipal, profit, returnRate, depositAmount: depositAmt, rowColor: p.rowColor || '' });
  });
  // ⚠️ 비중·소계 수익·소계 수익률까지 **여기서** 낸다 — 두 렌더러(통합 대시보드 팝업 · 메모 달력
  //    팝업)가 '순수 포매팅'만 하게 되어 분모를 한쪽만 바꾸는 사고가 구조적으로 불가능해진다.
  // ⚠️ 누적 3개는 rows.push와 **같은 분기 안**에서만 올린다(사후 reduce로 바꾸면 제외된 계좌가
  //    분모에 섞여 tfoot '100%'가 조용히 깨진다).
  // ⚠️ null 계약: 산출 불가는 null이다(0.00%로 단언 금지 — dodAbsChange 규약과 동일).
  //    소비자는 반드시 `== null ? '-' : …` 가드를 통과시킬 것 — CalendarModal의 fmtPct는
  //    null-safe가 아니다(`null >= 0`이 true라 `null.toFixed`로 폭발한다. utils.formatPercent는
  //    cleanNum을 거쳐 안전하다 — 두 파일의 포매터가 다르다는 사실이 이 계약의 근거다).
  const totalProfit = totalEval - totalPrincipal;
  return {
    rows: rows.map(r => ({ ...r, weight: totalEval > 0 ? (r.evalAmount / totalEval) * 100 : null })),
    totalEval, totalPrincipal, totalDeposit,
    totalProfit,
    totalReturnRate: totalPrincipal > 0 ? (totalProfit / totalPrincipal) * 100 : null,
  };
};

// ── 리밸런싱 '추가' 수량 · '추가 가능' 연동 영속화 (앱 탭 전용, chartPrefs) ───────────────
// 두 맵 모두 계좌별이다: 수량 { [portfolioId]: { [itemId]: 정수 } } / 연동 { [portfolioId]: { [itemId]: true } }.
// ⚠️ 과거엔 둘 다 세션 메모리에만 있어(수량 = App state, 연동 = 패널 로컬 state) 앱을 닫았다 열면
//    관리자가 조정해 둔 '추가'가 통째로 사라졌다(사용자 보고 2026-09).
// ⚠️ 손상된 Drive 값은 버린다 — 문자열 '3'을 통과시키면 `(수량 + action + extra) × 가격`이
//    **문자열 결합**이 되어 예상평가금·매수/매도 합계·추가가능 풀이 전부 오염된다(RebalancingPanel 주석).
//    0은 '추가 없음'과 같으므로 저장하지 않는다.
const _plainObj = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v);
export const normalizeRebalExtraQtyMap = (raw: any): Record<string, Record<string, number>> => {
  if (!_plainObj(raw)) return {};
  const out: Record<string, Record<string, number>> = {};
  for (const pid of Object.keys(raw)) {
    const inner = raw[pid];
    if (!_plainObj(inner)) continue;
    const row: Record<string, number> = {};
    for (const id of Object.keys(inner)) {
      const v = inner[id];
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      const n = Math.trunc(v);
      if (n !== 0) row[id] = n;
    }
    if (Object.keys(row).length) out[pid] = row;
  }
  return out;
};
export const normalizeRebalLinkMap = (raw: any): Record<string, Record<string, true>> => {
  if (!_plainObj(raw)) return {};
  const out: Record<string, Record<string, true>> = {};
  for (const pid of Object.keys(raw)) {
    const inner = raw[pid];
    if (!_plainObj(inner)) continue;
    const row: Record<string, true> = {};
    for (const id of Object.keys(inner)) if (inner[id] === true) row[id] = true;
    if (Object.keys(row).length) out[pid] = row;
  }
  return out;
};
// 계좌별 맵의 한 슬라이스 갱신 — App의 setRebalExtraQty/setRebalMaxAddLink가 쓰는 리듀서.
// ⚠️ 함수형 updater를 그대로 지원하고, updater가 **같은 참조(prev)**를 돌려주면 맵도 **같은 참조**로
//    반환한다 — RebalancingPanel의 연동 유지 effect는 deps에 rebalExtraQty를 두고 '변화 없으면 prev'로
//    수렴하므로, 여기서 새 객체를 만들면 effect가 매 렌더 재실행되는 루프가 된다.
// ⚠️ pid가 없으면(통합 대시보드 등) 아무것도 쓰지 않는다 — 'null' 키로 새 슬라이스가 생기면 안 된다.
export const updateRebalAcctMap = (map: any, pid: any, upd: any, empty: any = {}) => {
  const m = _plainObj(map) ? map : {};
  if (!pid) return map;
  const cur = _plainObj(m[pid]) ? m[pid] : empty;
  const next = typeof upd === 'function' ? upd(cur) : upd;
  return next === cur ? map : { ...m, [pid]: next };
};
// 저장 트리거용 지문 — **사용자 의도만** 담는다: 연동되지 않은 행의 수량 + 연동된 행 id.
// ⚠️ 연동된 행의 수량은 절대 넣지 말 것 — 그 값은 유지 effect가 시세·잔액이 바뀔 때마다 다시
//    채우므로(RebalancingPanel), 넣으면 **시세 갱신마다 Drive 저장이 폭주**한다(portfolioStructureKey에
//    시세성 값 금지 규약). 연동 행은 로드 후 그 effect가 현재 잔액으로 다시 계산하므로 잃는 것이 없다.
// ⚠️ 절대 던지지 않는다 — 이 지문은 저장 effect의 첫 블록(portfolioStructureKey)에서 계산되므로
//    던지면 그 세션의 Drive 저장이 통째로 멈춘다(flowFingerprint·backtestFingerprint와 같은 규약).
export const rebalExtraIntentKey = (qtyMap: any, linkMap: any): string => {
  try {
    const q = _plainObj(qtyMap) ? qtyMap : {};
    const l = _plainObj(linkMap) ? linkMap : {};
    const pids = Array.from(new Set([...Object.keys(q), ...Object.keys(l)])).sort();
    const parts: string[] = [];
    for (const pid of pids) {
      const links = _plainObj(l[pid]) ? l[pid] : {};
      const qty = _plainObj(q[pid]) ? q[pid] : {};
      const manual = Object.keys(qty).filter(id => links[id] !== true && qty[id]).sort().map(id => `${id}:${qty[id]}`).join(',');
      const linked = Object.keys(links).filter(id => links[id] === true).sort().join(',');
      if (manual || linked) parts.push(`${pid}[${manual}|${linked}]`);
    }
    return parts.join(';');
  } catch {
    return '';
  }
};

// ── 리밸런싱 목표비중 → 메모 달력 스냅샷 (App 탭 · 카드 별도 창 공유) ───────────────────────
// ⚠️ 순수 함수로 뽑아 둔 이유: 카드 별도 창은 **비활성 계좌**의 리밸런싱 표를 띄우는데, App의
//    옛 구현은 activePortfolio·rebalanceData·settings·rebalExtraQty·정렬을 전부 활성 계좌에서
//    읽어, 창의 편집이 **앱 탭 활성 계좌의 기록을 거짓 내용으로 통째 교체**했다(calendarMemos는
//    백업 복원 sticky라 복구 불가 — 설계 적대적 검증에서 3렌즈가 독립 확인한 결함).
//    이제 창이 **자기 화면 값으로** 엔트리를 만들어 보내므로 '기록 = 화면 표 1:1'이 오히려
//    정확해진다(창 로컬 정렬·'추가' 수량이 그대로 반영된다).
export const buildRebalTargetEntryFrom = (input: any) => {
  const { portfolioId, accountName: rawName, accountType, deletedAt, settings,
    rebalanceData, rebalanceSortConfig, rebalExtraQty, overrideDate } = input || {};
  if (!portfolioId) return null;
  const acct = accountType || 'portfolio';
  if (acct === 'simple' || acct === 'matong' || acct === 'gold') return null; // 리밸런싱 표 자체가 없음
  if (deletedAt) return null;                                                 // 삭제 계좌 신규 기록 동결
  // ⚠️ 오늘로 폴백하지 않는다 — '헤더에 보이는 날짜 = 기록 날짜' 불변식.
  const dayKey = overrideDate || settings?.targetDate;
  if (!isValidIsoDate(dayKey)) return null;
  const yr = parseInt(String(dayKey).slice(0, 4), 10);
  if (yr < 1900 || yr > 2999) return null;
  // ⚠️ 기록 순서는 화면 표와 같아야 한다 — 표는 리밸 정렬이 없을 때 카테고리로 재배치한다.
  const src = rebalanceData || [];
  const ordered = rebalanceSortConfig?.key != null ? src : (() => {
    const order: any[] = [];
    const g = new Map();
    src.forEach((d: any) => {
      const c = d.category || '기타';
      if (!g.has(c)) { g.set(c, []); order.push(c); }
      g.get(c).push(d);
    });
    return order.flatMap(c => g.get(c));
  })();
  const extras = rebalExtraQty || {};
  const rows = ordered.map((d: any) => {
    const qty = cleanNum(d.quantity);
    const extra = extras[d.id] || 0;
    return {
      name: d.name || '',
      code: d.code || '',
      targetRatio: cleanNum(d.effectiveTargetRatio),
      // 목표금액을 **명시 입력한 행만** 기록한다(미입력 행은 비중 파생 힌트라 구분이 안 된다).
      targetAmount: d.hasTargetAmount ? cleanNum(d.effectiveTargetAmount) : null,
      curQty: d.isSavings ? null : qty,
      expQty: d.isSavings ? null : qty + cleanNum(d.action) + extra,
      expEval: cleanNum(d.expEval),
    };
  });
  if (rows.length === 0) return null;
  const accountName = String(rawName || '계좌').trim();
  const totalTargetRatio = rows.reduce((s: number, r: any) => s + r.targetRatio, 0);
  const totalExpEval = rows.reduce((s: number, r: any) => s + r.expEval, 0);
  const content = [
    `📊 목표비중 · ${accountName} (${rows.length}종목)`,
    ...rows.map((r: any, i: number) => `${i + 1}. ${r.name} ${r.targetRatio.toFixed(2)}%` +
      (r.curQty == null ? '' : ` ${formatNumber(r.curQty)} → ${formatNumber(r.expQty)}`)),
    `합계 ${totalTargetRatio.toFixed(2)}%`,
  ].join('\n');
  return {
    dayKey,
    entry: {
      kind: 'rebalTarget',
      portfolioId,
      accountName,
      targetMode: settings?.targetMode === 'variable' ? 'variable' : 'fixed',
      // ⚠️ CalendarModal의 라벨 매핑도 3값을 알아야 한다 — 한쪽만 고치면 '목표금액' 기록이 '적립식'으로 보인다.
      investMode: settings?.mode === 'rebalance' || settings?.mode === 'targetAmount' ? settings.mode : 'accumulate',
      currency: acct === 'overseas' ? 'USD' : 'KRW',
      rows, totalTargetRatio, totalExpEval, content,
    },
  };
};

// 같은 기록인가 — content뿐 아니라 rows JSON·totalExpEval까지 본다(content에는 평가금이 없어
// 평가금만 달라진 스냅샷을 '변경 없음'으로 오판한다).
export const sameRebalTargetEntry = (a: any, b: any) => !!a && !!b
  && a.accountName === b.accountName && a.targetMode === b.targetMode
  && a.investMode === b.investMode && a.currency === b.currency && a.content === b.content
  && Math.round(a.totalExpEval || 0) === Math.round(b.totalExpEval || 0)
  && JSON.stringify(a.rows || []) === JSON.stringify(b.rows || []);

// upsert 키 = (dayKey, kind==='rebalTarget', portfolioId). 같은 날 같은 계좌면 최신 1건으로 교체한다.
// ⚠️ 교체 시 id·createdAt을 **승계**해야 칩 key가 안정되고, 열려 있던 읽기전용 패드가 닫히지 않는다.
// 반환: 변경이 있으면 next memos, 내용이 같거나 대상이 없으면 null.
export const upsertRebalTargetMemo = (memos: any, dayKey: string, entry: any, newId: string, now: number) => {
  if (!dayKey || !entry) return null;
  const cur = memos || {};
  const arr = Array.isArray(cur[dayKey]) ? [...cur[dayKey]] : [];
  const idx = arr.findIndex((m: any) => m?.kind === 'rebalTarget' && m.portfolioId === entry.portfolioId);
  if (idx !== -1 && sameRebalTargetEntry(arr[idx], entry)) return null;
  if (idx === -1) arr.push({ ...entry, id: newId, createdAt: now, updatedAt: now });
  else arr[idx] = { ...entry, id: arr[idx].id, createdAt: arr[idx].createdAt ?? now, updatedAt: now };
  return { ...cur, [dayKey]: arr };
};

// ── 분할 계산기 사용 이력 (메모 달력 ladderLog 기록) ──────────────────────────────
// 사용자가 계산기 타이틀바의 기록 버튼을 눌렀을 때만 남긴다(사용자 확정 2026-09) — 계산기는
// '얼마에 사면 될까'를 훑어보는 탐색 도구로도 자주 열리므로, 자동 기록이면 열어보기만 한 종목이
// 함께 쌓여 정작 주문한 사다리를 찾을 수 없게 된다.
//
// ⚠️ 저장 위치는 calendarMemos 재사용 — **신규 저장 필드 0곳**이다(rebalTarget 선례).
//    지문(App.tsx portfolioStructureKey의 JSON.stringify(calendarMemos))·로드 정규화·백업 sticky·
//    별도 창 브릿지가 전부 자동으로 따라온다. 앱 레벨 새 필드로 두면 영속화 7지점을 새로 만들어야
//    하고 하나만 빠져도 그 편집이 조용히 유실된다.
// ⚠️ 그 대가로 **CalendarModal의 dayMemos 필터에 이 kind를 반드시 제외**해야 한다 —
//    그 필터는 `kind !== 'rebalTarget'`인 항목을 전부 사용자 메모 줄로 렌더하므로, 빠뜨리면
//    달력 칸에 content 첫 줄이 텍스트로 샌다(사용자는 달력 칩 미노출을 택했다).
// ⚠️ dayKey는 **호출부가 넘긴다**(utils는 import 0건 규약이라 getTodayKST를 쓸 수 없다).
//    반드시 getTodayKST() — new Date().toISOString()은 한국 00:00~09:00에 어제 칸에 꽂힌다.

// STATE는 백업 22본으로 복제된다 — 한 날짜에 무한정 쌓이지 않게 상한을 건다.
export const MAX_LADDER_LOG_TRADES = 60;
export const MAX_LADDER_LOG_ROWS = 60;

// 종목 upsert 키 = (코드 또는 이름) + 방향. 같은 날 같은 종목·같은 방향을 다시 기록하면 덮어쓴다
// (사용자 확정 2026-09 — 최신 1건). ⚠️ 코드가 없는 행(일부 펀드)도 이름으로 키를 만든다.
//    둘 다 없으면 ''를 돌려 기록 자체를 막는다(어느 종목인지 특정할 수 없는 기록은 쓸모가 없다).
export const ladderTradeKey = (code: any, name: any, side: any): string => {
  const c = String(code ?? '').trim().toUpperCase();
  const n = String(name ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  const base = c || n;
  return base ? `${base}|${side === 'sell' ? 'sell' : 'buy'}` : '';
};

// 계산기 화면 값 → 기록 1건. ⚠️ 사다리 행에서 총수량·총액·평균단가를 **다시 계산**한다 —
//    화면이 보여 준 요약을 그대로 받아 적으면 나중에 rows만 손댄 호출부에서 둘이 갈린다.
export const buildLadderTrade = (input: any) => {
  const { name, code, side, targetAmount, baseQty, currentPrice, tickSize, mult, rows, at } = input || {};
  const key = ladderTradeKey(code, name, side);
  if (!key) return null;
  const src = Array.isArray(rows) ? rows : [];
  const out: any[] = [];
  for (const r of src) {
    const price = cleanNum(r?.price);
    const qty = cleanNum(r?.qty);
    if (!(price > 0) || !(qty > 0)) continue;
    out.push({ price, qty });
    if (out.length >= MAX_LADDER_LOG_ROWS) break;
  }
  if (out.length === 0) return null;   // 빈 사다리는 기록할 내용이 없다(사유는 화면이 이미 밝힌다)
  const qtyTotal = out.reduce((s: number, r: any) => s + r.qty, 0);
  const totalCost = out.reduce((s: number, r: any) => s + r.price * r.qty, 0);
  const m = cleanNum(mult);
  return {
    key,
    name: String(name || '').trim(),
    code: String(code || '').trim(),
    side: side === 'sell' ? 'sell' : 'buy',
    targetAmount: cleanNum(targetAmount),
    baseQty: cleanNum(baseQty),
    qty: qtyTotal,
    totalCost,
    avgPrice: qtyTotal > 0 ? totalCost / qtyTotal : 0,
    currentPrice: cleanNum(currentPrice),
    tickSize: cleanNum(tickSize),
    mult: m > 0 ? m : 1,
    steps: out.length,
    rows: out,
    at: Number.isFinite(at) ? at : 0,
  };
};

// 사람이 읽는 텍스트 사본 — 백업 JSON 가독성용(rebalTarget의 content와 같은 등급).
// ⚠️ 달력 칩을 띄우지 않으므로 화면에는 쓰이지 않지만, 백업 파일에서 이 기록이 무엇인지
//    알아볼 수 있는 유일한 단서다. 제거하지 말 것.
export const ladderLogContent = (accountName: any, currency: any, trades: any) => {
  const list = Array.isArray(trades) ? trades : [];
  const unit = currency === 'USD' ? '$' : '₩';
  return [
    `🧮 분할 계산기 · ${String(accountName || '계좌').trim()} (${list.length}종목)`,
    ...list.map((t: any, i: number) =>
      `${i + 1}. ${t.name || t.code} ${t.side === 'sell' ? '매도' : '매수'} ${formatNumber(t.qty)}주 · `
      + `평균 ${unit}${formatNumber(Math.round(cleanNum(t.avgPrice)))} · 호가 ${formatNumber(t.tickSize)} · `
      + `배수 ${t.mult} · ${t.steps}단계`),
  ].join('\n');
};

// 같은 기록인가 — 기록 시각(at)은 제외한다. 같은 사다리를 두 번 눌러도 Drive 저장이 헛돌지 않게.
const ladderTradeFp = (t: any) => { try { return JSON.stringify({ ...(t || {}), at: 0 }); } catch { return '?'; } };
export const sameLadderLogEntry = (a: any, b: any) => !!a && !!b
  && a.accountName === b.accountName && a.currency === b.currency
  && (a.trades || []).length === (b.trades || []).length
  && (a.trades || []).every((t: any, i: number) => ladderTradeFp(t) === ladderTradeFp((b.trades || [])[i]));

// upsert 키 = (dayKey, kind==='ladderLog', portfolioId) → 그 안에서 trade.key로 종목 upsert.
// ⚠️ 교체 시 id·createdAt을 **승계**한다(rebalTarget과 같은 규약).
// 반환: 변경이 있으면 next memos, 내용이 같거나 대상이 없으면 null.
export const upsertLadderTradeMemo = (memos: any, dayKey: string, meta: any, trade: any, newId: string, now: number) => {
  if (!dayKey || !trade || !trade.key || !meta || !meta.portfolioId) return null;
  const cur = memos || {};
  const arr = Array.isArray(cur[dayKey]) ? [...cur[dayKey]] : [];
  const idx = arr.findIndex((m: any) => m?.kind === 'ladderLog' && m.portfolioId === meta.portfolioId);
  const prev = idx !== -1 ? arr[idx] : null;
  const prevTrades = Array.isArray(prev?.trades) ? prev.trades : [];
  const trades = [...prevTrades.filter((t: any) => t && t.key !== trade.key), trade];
  // 상한 초과분은 오래된 것부터 버린다(배열 순서 = 기록 순서).
  while (trades.length > MAX_LADDER_LOG_TRADES) trades.shift();
  const accountName = String(meta.accountName || '계좌').trim();
  const currency = meta.currency === 'USD' ? 'USD' : 'KRW';
  const entry = {
    kind: 'ladderLog',
    portfolioId: meta.portfolioId,
    accountName,
    currency,
    trades,
    content: ladderLogContent(accountName, currency, trades),
  };
  if (prev && sameLadderLogEntry(prev, entry)) return null;
  if (idx === -1) arr.push({ ...entry, id: newId, createdAt: now, updatedAt: now });
  else arr[idx] = { ...entry, id: prev.id, createdAt: prev.createdAt ?? now, updatedAt: now };
  return { ...cur, [dayKey]: arr };
};

// 한 계좌의 계산기 이력 목록. 반환 [{ dayKey, memo }] — 날짜 **내림차순**(listRebalTargetSnapshots와 동일).
// ⚠️ trades가 비었거나 배열이 아닌 손상 기록은 건너뛴다(normalizeCalendarMemos는 '객체인가'만 본다).
export const listLadderLogs = (calendarMemos: any, portfolioId: any) => {
  if (!calendarMemos || typeof calendarMemos !== 'object' || Array.isArray(calendarMemos) || !portfolioId) return [];
  const out: any[] = [];
  for (const dayKey of Object.keys(calendarMemos)) {
    if (!isValidIsoDate(dayKey)) continue;
    const arr = calendarMemos[dayKey];
    if (!Array.isArray(arr)) continue;
    const memo = arr.find((m: any) => m && m.kind === 'ladderLog' && m.portfolioId === portfolioId
      && Array.isArray(m.trades) && m.trades.length > 0);
    if (memo) out.push({ dayKey, memo });
  }
  out.sort((a: any, b: any) => (a.dayKey < b.dayKey ? 1 : a.dayKey > b.dayKey ? -1 : 0));
  return out;
};

// 기록 1건 삭제 — 달력 칩을 띄우지 않으므로(사용자 확정) 복원 모달이 **유일한** 삭제 경로다.
// ⚠️ 마지막 종목을 지우면 ladderLog 항목 자체를, 그 날짜에 아무 기록도 안 남으면 날짜 키까지
//    버린다(normalizeCalendarMemos가 빈 날짜 키를 버리는 것과 같은 규약).
// 반환: 변경이 있으면 next memos, 지울 게 없으면 null.
export const deleteLadderTrade = (memos: any, dayKey: string, portfolioId: any, tradeKey: string) => {
  if (!dayKey || !portfolioId || !tradeKey) return null;
  const cur = memos || {};
  const arr = Array.isArray(cur[dayKey]) ? cur[dayKey] : null;
  if (!arr) return null;
  const idx = arr.findIndex((m: any) => m?.kind === 'ladderLog' && m.portfolioId === portfolioId);
  if (idx === -1) return null;
  const prev = arr[idx];
  const prevTrades = Array.isArray(prev.trades) ? prev.trades : [];
  const trades = prevTrades.filter((t: any) => t && t.key !== tradeKey);
  if (trades.length === prevTrades.length) return null;
  const next = [...arr];
  if (trades.length === 0) {
    next.splice(idx, 1);
    if (next.length === 0) { const c = { ...cur }; delete c[dayKey]; return c; }
  } else {
    next[idx] = { ...prev, trades, content: ladderLogContent(prev.accountName, prev.currency, trades) };
  }
  return { ...cur, [dayKey]: next };
};

// 복원 모달의 날짜 리스트 = 목표비중 스냅샷 ∪ 계산기 이력(날짜 내림차순).
// ⚠️ 두 기록은 날짜가 다르다 — 목표비중은 사용자가 지정한 settings.targetDate에, 계산기는
//    '기록을 누른 날'(오늘)에 남는다. 합집합이라야 계산기만 쓴 날짜도 리스트에서 보인다
//    (사용자 확정 2026-09: 같은 리스트에 통합).
export const mergeRestoreSources = (snapshots: any, ladderLogs: any) => {
  const m = new Map<string, any>();
  (Array.isArray(snapshots) ? snapshots : []).forEach((s: any) => {
    if (s && s.dayKey) m.set(s.dayKey, { dayKey: s.dayKey, memo: s.memo, ladder: null });
  });
  (Array.isArray(ladderLogs) ? ladderLogs : []).forEach((l: any) => {
    if (!l || !l.dayKey) return;
    const cur = m.get(l.dayKey);
    if (cur) cur.ladder = l.memo;
    else m.set(l.dayKey, { dayKey: l.dayKey, memo: null, ladder: l.memo });
  });
  return Array.from(m.values()).sort((a: any, b: any) => (a.dayKey < b.dayKey ? 1 : a.dayKey > b.dayKey ? -1 : 0));
};
