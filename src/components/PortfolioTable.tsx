// @ts-nocheck
import React, { useState, useRef, useEffect } from 'react';
import { Trash2, RefreshCw, Plus, Calendar, FileSpreadsheet, Camera, Search } from 'lucide-react';
import { UI_CONFIG } from '../config';
import { rowHighlightOf, nextRowHighlight } from '../watchlistGroups';
import {
  cleanNum, formatCurrency, formatPercent, formatNumber, formatFundPrice,
  formatChangeRate, formatSavingsDailyRate, formatSavingsPeriod, savingsMaturity, savingsDepositEval,
  handleTableKeyDown, handleReadonlyCellNav, handleRowArrowNav, overseasInvestAmount,
  depositKrwOf, usdOfKrwFrame, blendWithDarkBg
} from '../utils';
// 엑셀 내보내기 — 외부 npm 의존성 0(직접 조립한 .xlsx). 순수 모듈이라 화면 상태와 무관하다.
import { downloadPortfolioXlsx, portfolioExcelFileName } from '../portfolioExcel';
// ⚠️ 파일명 날짜는 **클릭 시점에** KST로 구한다 — 이 파일의 `todayStr`은
//    `new Date().toISOString()`(UTC) 파생이라 KST 00:00~09:00에 하루 밀린다.
import { getTodayKST } from '../hooks/useMarketCalendar';
import CustomDatePicker from './CustomDatePicker';
import CategoryViewSwitch from './CategoryViewSwitch';
import { normalizeUserCategory, userCategoryNames, userCategoryColor, normalizeCategoryView, effectiveUserCategory, USER_CATEGORY_MAX } from '../userCategory';
import { photoCodeState, codeTypedNote, codeFoundNote } from '../holdingsPhoto';
import CodeSuggestList from './CodeSuggestList';
import StockSuggest from './StockSuggest';

const formatUSD = (n) => {
  const v = cleanNum(n);
  if (v === 0) return '$0.00';
  return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

// 보유수량 표시 전용. formatNumber(Intl 기본값)는 소수 3자리에서 잘려 해외 소수점 주식의
// 입력값이 화면에서만 달라 보인다(저장값은 온전) → 직접 입력 칸이므로 8자리까지 그대로 보여준다.
const FMT_QTY = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 8 });
const formatQty = (n) => (n === '' || n == null) ? '' : FMT_QTY.format(cleanNum(n));

const SAFE_CATEGORIES = ['채권', '현금', '예수금'];
const getAssetClass = (cat) => SAFE_CATEGORIES.includes(cat) ? 'S' : 'D';

// 이관 아이콘 — 저장소에서 한 번도 쓰이지 않은 lucide 아이콘은 이 버전에 존재한다는 근거가 없어
// 인라인 SVG로 둔다(AccountTabBar의 FlowIcon 선례 — CLAUDE.md '외부 의존성' 규약과 같은 취지).
const TransferIcon = ({ size = 13 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5" />
    <path d="M10 17l5-5-5-5" />
    <path d="M15 12H3" />
  </svg>
);

const CELL_FOCUS = 'focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-500';
const RO_FOCUS = 'focus:ring-2 focus:ring-inset focus:ring-blue-500 focus:outline-none';

const PT_COLS = [
  { key: 'category', label: '구분' },
  { key: 'name', label: '종목명' },
  { key: 'code', label: '코드' },
  { key: 'changeRate', label: '등락률' },
  { key: 'currentPrice', label: '현재가' },
  { key: 'purchasePrice', label: '구매단가' },
  { key: 'quantity', label: '보유수량' },
  { key: 'investAmount', label: '투자금액' },
  { key: 'investRatio', label: '투자비중' },
  { key: 'evalAmount', label: '평가금액' },
  { key: 'evalRatio', label: '평가비중' },
  { key: 'returnRate', label: '수익률' },
  { key: 'profit', label: '차익' },
];

const CategoryCell = ({ item, portfolio, showAssetClass, onUpdate }) => {
  const [mode, setMode] = useState('idle');
  const [dropPos, setDropPos] = useState({ top: 0, left: 0 });
  const wrapRef = useRef(null);
  const dropRef = useRef(null);
  const editRef = useRef(null);
  const validCats = Object.keys(UI_CONFIG.COLORS.CATEGORIES);
  const normalize = s => s.replace(/\s/g, '').replace('α', 'a').replace('A', 'a');
  const matchCat = s =>
    validCats.find(c => normalize(c) === normalize(s)) ||
    validCats.find(c => normalize(s).includes(normalize(c)));
  const colorClass = UI_CONFIG.COLORS.CATEGORIES[item.category] || 'text-white';

  useEffect(() => {
    if (mode !== 'dropdown') return;
    const close = e => {
      if (!wrapRef.current?.contains(e.target) && !dropRef.current?.contains(e.target))
        setMode('idle');
    };
    const closeOnScroll = () => setMode('idle');
    document.addEventListener('mousedown', close);
    document.addEventListener('scroll', closeOnScroll, true);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('scroll', closeOnScroll, true);
    };
  }, [mode]);

  useEffect(() => {
    if (mode === 'edit' && editRef.current) { editRef.current.focus(); editRef.current.select(); }
  }, [mode]);

  const openDropdown = () => {
    if (wrapRef.current) {
      const rect = wrapRef.current.getBoundingClientRect();
      setDropPos({ top: rect.bottom + 2, left: rect.left });
    }
    setMode('dropdown');
  };

  const applyCategory = cat => {
    onUpdate(item.id, 'category', cat);
    if (showAssetClass) onUpdate(item.id, 'assetClass', getAssetClass(cat));
    setMode('idle');
  };

  const handlePaste = e => {
    e.preventDefault();
    const text = e.clipboardData.getData('text');
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length <= 1) {
      const match = matchCat(lines[0] || '');
      if (match) applyCategory(match);
    } else {
      const allStockItems = portfolio.filter(p => p.type === 'stock');
      const startIdx = allStockItems.findIndex(p => p.id === item.id);
      lines.forEach((line, i) => {
        const target = allStockItems[startIdx + i];
        if (!target) return;
        const match = matchCat(line);
        if (match) {
          onUpdate(target.id, 'category', match);
          if (showAssetClass) onUpdate(target.id, 'assetClass', getAssetClass(match));
        }
      });
    }
    setMode('idle');
  };

  return (
    <div ref={wrapRef} className="flex-1 min-w-0">
      {mode !== 'edit' ? (
        <div
          tabIndex={0}
          className={`w-full text-center text-xs font-bold cursor-pointer px-1 py-3 outline-none select-none ${colorClass} ${mode === 'dropdown' ? 'bg-blue-900/30' : ''}`}
          onClick={e => {
            if (e.detail === 2) return;
            if (mode === 'dropdown') setMode('idle');
            else openDropdown();
          }}
          onDoubleClick={() => setMode('edit')}
          onPaste={handlePaste}
          onKeyDown={handleRowArrowNav}
        >
          {item.category}
        </div>
      ) : (
        <input
          ref={editRef}
          className={`w-full bg-blue-900/30 text-center text-xs outline-none font-bold px-1 py-3 ${colorClass} caret-blue-400`}
          value={item.category}
          onChange={e => onUpdate(item.id, 'category', e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Escape' || e.key === 'Enter') setMode('idle');
            else handleRowArrowNav(e);
          }}
          onBlur={e => {
            const val = e.target.value;
            if (!validCats.includes(val)) {
              const match = validCats.find(c => normalize(c) === normalize(val));
              if (match) {
                onUpdate(item.id, 'category', match);
                if (showAssetClass) onUpdate(item.id, 'assetClass', getAssetClass(match));
              }
            } else if (showAssetClass) {
              onUpdate(item.id, 'assetClass', getAssetClass(val));
            }
            setMode('idle');
          }}
          onPaste={handlePaste}
        />
      )}
      {mode === 'dropdown' && (
        <div
          ref={dropRef}
          className="fixed z-[100] bg-[#1e293b] border border-gray-600 rounded-lg shadow-2xl overflow-hidden py-1"
          style={{ top: dropPos.top, left: dropPos.left, minWidth: 96 }}
        >
          {validCats.map(cat => (
            <button
              key={cat}
              className={`block w-full text-center px-4 py-1.5 text-xs font-bold hover:bg-gray-700/60 transition-colors ${UI_CONFIG.COLORS.CATEGORIES[cat]} ${cat === item.category ? 'bg-gray-700/40' : ''}`}
              onMouseDown={e => { e.preventDefault(); applyCategory(cat); }}
            >
              {cat}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

// 사용자 구분 이름의 색 — 자산군과 같은 이름이면 그 색, 아니면 계좌 목록 순번의 팔레트 색.
const userCatStyle = (name, list) => {
  const cls = UI_CONFIG.COLORS.CATEGORIES[name];
  if (cls) return { className: cls, style: undefined };
  const hex = userCategoryColor(name, list, UI_CONFIG.COLORS.CHART_PALETTE);
  return { className: hex ? '' : 'text-white', style: hex ? { color: hex } : undefined };
};

// 사용자 구분 칸(구분 열 '사용자' 보기). 비어 있으면 자산군 이름(fallback)을 흐리게 보여 준다 —
// 자산 비중의 사용자 보기도 빈 행을 그 자산군으로 묶는다(userCategory.groupCategoryOf).
// 값은 종목마다 하나다 — 자기 값이 없으면 다른 계좌의 같은 종목 값(shared)을 보여 주고, 고치면 모든 계좌에 쓴다.
// 클릭 = 입력 상자(직접 입력 · 전 계좌에서 쓴 구분 고르기 · 지우기), Delete = 지우기,
// 여러 줄 붙여넣기 = 이 행부터 아래로 채우기(rowIds = 표에 보이는 종목·펀드·예적금 순서).
const UserCategoryCell = ({ item, fallback, list, shared, rowIds, onUpdate }) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [dropPos, setDropPos] = useState({ top: 0, left: 0 });
  const wrapRef = useRef(null);
  const dropRef = useRef(null);
  const inputRef = useRef(null);
  const draftRef = useRef('');
  draftRef.current = draft;
  const cur = effectiveUserCategory(item, shared);
  const inherited = !!cur && !normalizeUserCategory(item.userCategory);

  const commit = (v) => {
    const next = normalizeUserCategory(v);
    if (next !== cur) onUpdate(item.id, 'userCategory', next);
    setOpen(false);
  };
  const commitRef = useRef(commit);
  commitRef.current = commit;

  useEffect(() => {
    if (!open) return;
    const close = e => {
      if (!wrapRef.current?.contains(e.target) && !dropRef.current?.contains(e.target))
        commitRef.current(draftRef.current);
    };
    const closeOnScroll = e => {
      if (!dropRef.current?.contains(e.target)) commitRef.current(draftRef.current);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('scroll', closeOnScroll, true);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('scroll', closeOnScroll, true);
    };
  }, [open]);

  useEffect(() => {
    if (open && inputRef.current) { inputRef.current.focus(); inputRef.current.select(); }
  }, [open]);

  const openBox = () => {
    if (wrapRef.current) {
      const rect = wrapRef.current.getBoundingClientRect();
      setDropPos({ top: rect.bottom + 2, left: rect.left });
    }
    setDraft(cur);
    setOpen(true);
  };

  const handlePaste = e => {
    e.preventDefault();
    const lines = e.clipboardData.getData('text').split(/\r?\n/).map(l => l.trim());
    while (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
    if (lines.length <= 1) { commit(lines[0] || ''); return; }
    const startIdx = rowIds.indexOf(item.id);
    if (startIdx < 0) return;
    lines.forEach((line, i) => {
      const id = rowIds[startIdx + i];
      if (id) onUpdate(id, 'userCategory', normalizeUserCategory(line));
    });
    setOpen(false);
  };

  const shown = cur ? userCatStyle(cur, list) : null;
  const q = normalizeUserCategory(draft);
  const picks = list.filter(c => !q || c === cur || c.includes(q));

  return (
    <div ref={wrapRef} className="flex-1 min-w-0">
      <div
        tabIndex={0}
        className={`w-full text-center text-xs font-bold cursor-pointer px-1 py-3 outline-none select-none truncate ${open ? 'bg-blue-900/30' : ''} ${shown ? shown.className : 'text-gray-600'}`}
        style={shown?.style}
        title={cur ? `사용자 구분: ${cur}${inherited ? ' (다른 계좌의 같은 종목)' : ''} — 바꾸면 모든 계좌의 같은 종목에 적용됩니다` : `사용자 구분 없음 — 자산군(${fallback})으로 묶입니다. 클릭하여 입력`}
        onClick={() => (open ? commit(draft) : openBox())}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); openBox(); }
          else if ((e.key === 'Delete' || e.key === 'Backspace') && cur) { e.preventDefault(); onUpdate(item.id, 'userCategory', ''); }
          else handleRowArrowNav(e);
        }}
        onPaste={handlePaste}
      >
        {cur || fallback}
      </div>
      {open && (
        <div
          ref={dropRef}
          className="fixed z-[100] bg-[#1e293b] border border-gray-600 rounded-lg shadow-2xl overflow-hidden py-1"
          style={{ top: dropPos.top, left: dropPos.left, minWidth: 150 }}
        >
          <div className="px-2 pt-1 pb-1.5">
            <input
              ref={inputRef}
              className="w-full bg-gray-900 border border-gray-600 rounded px-2 py-1 text-xs text-white outline-none focus:border-blue-500"
              value={draft}
              maxLength={USER_CATEGORY_MAX}
              placeholder="직접 입력 후 Enter"
              onChange={e => setDraft(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') { e.preventDefault(); commit(draft); }
                else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
              }}
              onPaste={e => { if (/\r?\n/.test(e.clipboardData.getData('text').trim())) handlePaste(e); }}
            />
            <div className="text-[10px] text-gray-500 mt-1 text-left leading-snug">모든 계좌의 같은 종목에 적용 · 비우면 자산군({fallback})</div>
          </div>
          {picks.length > 0 && (
            <div className="max-h-[220px] overflow-y-auto border-t border-gray-700/60 pt-1">
              {picks.map(c => {
                const st = userCatStyle(c, list);
                return (
                  <button
                    key={c}
                    className={`block w-full text-center px-4 py-1.5 text-xs font-bold hover:bg-gray-700/60 transition-colors ${st.className} ${c === cur ? 'bg-gray-700/40' : ''}`}
                    style={st.style}
                    onMouseDown={e => { e.preventDefault(); commit(c); }}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          )}
          {cur && (
            <button
              className="block w-full text-center px-4 py-1.5 text-[11px] text-gray-400 hover:text-red-300 hover:bg-gray-700/60 border-t border-gray-700/60 transition-colors"
              onMouseDown={e => { e.preventDefault(); commit(''); }}
            >
              지우기 (자산군 따름)
            </button>
          )}
        </div>
      )}
    </div>
  );
};

// 계좌 타입별 기능 게이팅 (혼동/회귀 방지 — CLAUDE.md "계좌 타입별 D/S·펀드 게이팅" 참조)
//  · isRetirement   : 펀드 행 + "펀드 추가" 버튼 — 퇴직연금(DC/IRP) + 개인연금(pension)
//  · showAssetClass : 위험/안전(D/S) 자산 구분 배지 — 퇴직연금(DC/IRP) 전용 (개인연금 제외)
const PortfolioTable = ({ portfolio, totals, sortConfig, onSort, onUpdate, onBlur, onDelete, onTransfer = null, onTransferCash = null, onAddStock, onAddFund, onAddSavings = () => {}, onUpdateSavingsField = () => {}, onAddSavingsDeposit = () => {}, onRemoveSavingsDeposit = () => {}, showSavings = false, stockFetchStatus, onSingleRefresh, isOverseas = false, usdkrw = 1, isRetirement = false, showAssetClass = false, showRetirementStats = false, hiddenColumns = [], onToggleColumn = () => {}, markedPortfolioRows = {}, onToggleMarkedPortfolioRow = () => {}, onResetAllMarkedPortfolioRows = () => {}, accountName = '', categoryView = 'asset', onCategoryViewChange = null, onCodeChanged = null, suggestMarkets = ['kr'], onPhotoSync = null }) => {
  const td = "py-3 px-3 border-r border-gray-600 align-middle text-[13px] whitespace-nowrap";
  const inp = "w-full bg-transparent outline-none font-bold focus:bg-blue-900/30 transition-colors";

  const [fundModal, setFundModal] = useState(null);
  const [modalAddInvest, setModalAddInvest] = useState('');
  const [modalEvalAfter, setModalEvalAfter] = useState('');
  const [savingsModalId, setSavingsModalId] = useState(null); // 예적금 적립 모달 대상 id
  const [savingsAddDate, setSavingsAddDate] = useState('');
  const [savingsAddAmount, setSavingsAddAmount] = useState('');
  const todayStr = new Date().toISOString().split('T')[0];
  const openSavingsModal = (item) => {
    setSavingsModalId(item.id);
    setSavingsAddDate(todayStr); // 입금일 기본값=오늘(미래 가입일에 묶여 평가금 0이 되는 것 방지)
    setSavingsAddAmount('');
  };
  const closeSavingsModal = () => { setSavingsModalId(null); setSavingsAddDate(''); setSavingsAddAmount(''); };
  const [editingInvestId, setEditingInvestId] = useState(null);
  const [editingInvestVal, setEditingInvestVal] = useState('');
  const [editingCell, setEditingCell] = useState(null);
  const numericVal = (id, col, fmt) =>
    editingCell?.id === id && editingCell?.col === col ? editingCell.val : fmt;
  const numericFocus = (id, col, raw) => e => {
    const n = cleanNum(raw);
    setEditingCell({ id, col, val: n ? String(n) : '' });
    e.target.select();
  };
  const numericChange = val => setEditingCell(prev => prev ? { ...prev, val } : null);
  const numericBlur = (id, col) => () => {
    if (editingCell?.id === id && editingCell?.col === col)
      onUpdate(id, col, editingCell.val);
    setEditingCell(null);
  };

  // 엑셀 내보내기 결과 표시 — 'idle' | 'done' | 'fail'.
  // ⚠️ notify()를 쓰지 않는다: CLAUDE.md 「알림 최소화 정책」상 성공은 벨에 남기지 않고,
  //    이 컴포넌트에는 notify prop 자체가 없다. 아이콘 1.5초 플래시가 피드백이다
  //    (RebalancingPanel 목표 날짜 칩과 같은 규약).
  // ⚠️ 훅은 전부 아래 `if (!totals) return null;` **위**에 있어야 한다 — 조건부 훅 금지.
  const [excelFlash, setExcelFlash] = useState('idle');
  // 📝 사진 맞추기 메모 보기 { id, text, x, y } | null
  const [notePop, setNotePop] = useState(null);
  // 노란 코드 칸(사진으로 넣었는데 코드를 못 찾은 종목)의 「비슷한 이름 추천」 — 고르면 코드를 넣고 현재가를 부른다(사용자 요청 2026-11-27)
  const [codePop, setCodePop] = useState(null);
  const pickSuggestedCode = (id, s) => {
    onUpdate(id, 'code', s.code);
    onBlur(id, s.code);
    if (onCodeChanged) onCodeChanged(id);
    onUpdate(id, 'syncNote', codeFoundNote(getTodayKST(), s.code, s.name, 'pick'));
    setCodePop(null);
  };
  // 종목명·코드 칸 이름 찾기(사용자 요청 2026-12-15) — 「미국 배당」처럼 몇 글자만 쳐도 비슷한 종목이 뜨고, 고르면 이름·코드를 같이 넣고 현재가를 부른다.
  // sugg = { id, col: 'name'|'code', el, q } · 코드 칸에서 고른 뒤 그 칸을 나갈 때 같은 조회를 두 번 하지 않게 pickedRef.
  const [sugg, setSugg] = useState(null);
  const suggNavRef = useRef(null);
  const pickedRef = useRef(null);
  const openSugg = (id, col, e) => { if (suggestMarkets) setSugg({ id, col, el: e.target, q: e.target.value }); };
  const closeSugg = (id, col) => setSugg(p => (p && p.id === id && p.col === col ? null : p));
  const suggKey = (e, col) => { if (suggNavRef.current && suggNavRef.current.key(e)) return; handleTableKeyDown(e, col); };
  const pickStock = (h) => {
    const cur = sugg;
    if (!cur) return;
    const item = (portfolio || []).find(x => x.id === cur.id);
    setSugg(null);
    if (!item) return;
    const was = String((cur.col === 'code' && codeFocusRef.current?.id === item.id ? codeFocusRef.current.code : item.code) ?? '').trim();
    onUpdate(item.id, 'code', h.code);
    if (h.name) onUpdate(item.id, 'name', h.name);
    onBlur(item.id, h.code);
    if (onCodeChanged && was.toUpperCase() !== String(h.code).toUpperCase()) onCodeChanged(item.id);
    if (!was && photoCodeState({ ...item, code: '' })) onUpdate(item.id, 'syncNote', codeFoundNote(getTodayKST(), h.code, h.name, 'pick'));
    if (cur.col === 'code') { pickedRef.current = { id: item.id, code: String(h.code) }; codeFocusRef.current = { id: item.id, code: h.code }; }
  };
  const excelTimerRef = useRef(null);
  const tableWrapRef = useRef(null);
  const [hlListOpen, setHlListOpen] = useState(false);
  // 코드 칸에 들어갈 때의 코드 — 나갈 때 바뀌었으면 다른 계좌의 같은 종목 구분을 이어받는다(onCodeChanged).
  const codeFocusRef = useRef(null);
  useEffect(() => () => { if (excelTimerRef.current) clearTimeout(excelTimerRef.current); }, []);

  if (!totals) return null;

  const H = (k) => hiddenColumns.includes(k);

  // ───────── 행 하이라이트 — 관심종목과 같은 팔레트·규칙(사용자 요청 2026-10) ─────────
  // 띠를 누르면 칠하고 다시 누르면 지운다. 칠할 때마다 아직 안 쓴 색이다(정본 = watchlistGroups.ts).
  // 칠한 행은 행 전체를 그 색으로 옅게, 가로 스크롤 고정 칸(종목명)은 불투명한 같은 색으로 칠한다.
  const nextHl = rowHighlightOf(nextRowHighlight(markedPortfolioRows));
  const hlRowStyle = (hl) => (hl ? { backgroundColor: `${hl.hex}24` } : undefined);
  const hlStickyStyle = (hl) => (hl ? { backgroundColor: blendWithDarkBg(hl.hex, 0.14, '#0f172a') } : undefined);
  const hlStrip = (id, hl) => (
    <button
      onClick={() => onToggleMarkedPortfolioRow(id)}
      aria-label={hl ? '하이라이트 해제' : '하이라이트'}
      title={hl ? `하이라이트(${hl.label}) — 다시 누르면 해제` : `클릭하여 하이라이트${nextHl ? `(${nextHl.label})` : ''} — 정렬을 바꿔도 이 색으로 위치를 찾을 수 있습니다`}
      className={`absolute inset-0 w-full cursor-pointer border-0 outline-none transition-opacity ${hl ? '' : 'opacity-0 group-hover:opacity-30 hover:!opacity-70'}`}
      style={{ backgroundColor: hl ? hl.hex : nextHl?.hex }}
    />
  );

  const fmtDual = (krwAmount: number) => (
    <div className="flex flex-col items-end gap-0.5">
      <span>{formatUSD(krwAmount / usdkrw)}</span>
      <span className="text-[11px] text-gray-500">{formatCurrency(krwAmount)}</span>
    </div>
  );

  // ── 해외계좌 원화 예수금 = 달러와 **분리** 표시 (2026-09 사용자 확정 — 되돌리지 말 것) ──
  // ⚠️ 원화를 달러로 환산해 달러 줄에 섞지 말 것 — 환율이 움직일 때마다 원화 몫이 달러 평가액을
  //    흔든다. 달러 줄은 달러 자산만, 원화는 원화 그대로, 총액만 `달러 × 환율 + 원화`로 합친다.
  //    합계(totals)는 원화 프레임이라 원화를 이미 포함하므로 usdOfKrwFrame으로 원화를 빼고 되돌린다.
  // ⚠️ 원화 예수금이 0이면 fmtDual 그대로라 기존 계좌의 표는 한 글자도 달라지지 않는다.
  const krwCash = isOverseas ? cleanNum(totals.krwCash) : 0;
  const fmtSplitTotal = (krwFrame: number) => {
    if (!krwCash) return fmtDual(krwFrame);
    const usd = usdOfKrwFrame(krwFrame, krwCash, usdkrw);
    return (
      <div
        className="flex flex-col items-end gap-0.5"
        title={`달러 자산 ${formatUSD(usd)} × ₩${Math.round(usdkrw).toLocaleString()} = ${formatCurrency(krwFrame - krwCash)}\n원화 예수금 ${formatCurrency(krwCash)} (환율 미적용)\n합계 ${formatCurrency(krwFrame)}`}
      >
        <span>{formatUSD(usd)}</span>
        <span className="text-[11px] text-amber-400/90">+ {formatCurrency(krwCash)}</span>
        <span className="text-[11px] text-gray-300">= {formatCurrency(krwFrame)}</span>
      </div>
    );
  };
  const ratioOf = (v: number, tot: number) => (tot > 0 ? v / tot * 100 : 0);

  const stockItems = portfolio.filter(p => p.type === 'stock');
  const depositItems = portfolio.filter(p => p.type === 'deposit');
  const fundItems = portfolio.filter(p => p.type === 'fund');
  const savingsItems = portfolio.filter(p => p.type === 'savings');
  // 화면 순서(주식 → 펀드 → 예적금) — 위치 요약 칩이 이 순서를 그대로 쓴다.
  const displayRows = [...stockItems, ...(isRetirement ? fundItems : []), ...(showSavings ? savingsItems : [])];
  // 구분 열 보기 — 'user'면 종목·펀드·예적금 행의 구분 칸이 사용자 구분 입력 칸이 된다(예수금 행은 그대로).
  const isUserCatView = normalizeCategoryView(categoryView) === 'user';
  const sharedUserCats = totals.sharedUserCats || null;
  const userCats = totals.userCategoryNames || userCategoryNames(portfolio, sharedUserCats);
  const userCatRowIds = displayRows.map(r => r.id);
  const hlRows = displayRows.map((item, i) => ({ item, i, c: rowHighlightOf(markedPortfolioRows[item.id]) })).filter(x => x.c);
  const scrollToRow = (id) => {
    const rows = tableWrapRef.current?.querySelectorAll('[data-pt-row]') || [];
    for (const el of rows) {
      if (el.getAttribute('data-pt-row') === id) { el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); break; }
    }
  };

  const retirementStats = showRetirementStats ? (() => {
    const dangerEval = stockItems
      .filter(p => (p.assetClass ?? getAssetClass(p.category)) === 'D')
      .reduce((sum, p) => sum + cleanNum(p.evalAmount), 0);
    const safeStockEval = stockItems
      .filter(p => (p.assetClass ?? getAssetClass(p.category)) === 'S')
      .reduce((sum, p) => sum + cleanNum(p.evalAmount), 0);
    const depositEval = depositItems.reduce((sum, p) => sum + (cleanNum(p.evalAmount) || cleanNum(p.depositAmount) || 0), 0);
    const fundDangerEval = fundItems.filter(p => (p.assetClass ?? 'S') === 'D').reduce((sum, p) => sum + cleanNum(p.evalAmount), 0);
    const fundSafeEval = fundItems.filter(p => (p.assetClass ?? 'S') === 'S').reduce((sum, p) => sum + cleanNum(p.evalAmount), 0);
    const savingsDangerEval = savingsItems.filter(p => (p.assetClass ?? 'S') === 'D').reduce((sum, p) => sum + cleanNum(p.evalAmount), 0);
    const savingsSafeEval = savingsItems.filter(p => (p.assetClass ?? 'S') === 'S').reduce((sum, p) => sum + cleanNum(p.evalAmount), 0);
    const totalEval = dangerEval + fundDangerEval + savingsDangerEval + safeStockEval + fundSafeEval + savingsSafeEval + depositEval;
    const dRatio = totalEval > 0 ? (dangerEval + fundDangerEval + savingsDangerEval) / totalEval * 100 : 0;
    const sRatio = totalEval > 0 ? (safeStockEval + fundSafeEval + savingsSafeEval + depositEval) / totalEval * 100 : 0;
    return { dRatio, sRatio, totalEval };
  })() : null;

  // ── 엑셀(.xlsx) 내보내기 ────────────────────────────────────────────────────
  // 화면에 보이는 표를 그대로 시트로 옮긴다. 숨긴 열은 빠지고, 퇴직연금 D/S 비율 행은
  // **화면이 이미 계산한 `retirementStats`를 그대로 넘긴다**(엑셀 쪽에서 재계산하면
  // 두 값이 갈릴 수 있다).
  const excelAccountName = (accountName || '').trim() || '포트폴리오';
  const excelFileLabel = portfolioExcelFileName(getTodayKST(), excelAccountName);
  const handleDownloadExcel = () => {
    if (excelTimerRef.current) clearTimeout(excelTimerRef.current);
    try {
      downloadPortfolioXlsx({
        accountName: excelAccountName,
        dateKST: getTodayKST(),
        portfolio,
        totals,
        hiddenColumns,
        isOverseas,
        usdkrw,
        isRetirement,
        showSavings,
        showAssetClass,
        retirementStats,
        // 사용자가 칠해 둔 행 색상(4색 사이클)도 그대로 옮긴다.
        markedRows: markedPortfolioRows,
      });
      setExcelFlash('done');
    } catch {
      setExcelFlash('fail');
    }
    excelTimerRef.current = setTimeout(() => setExcelFlash('idle'), 1500);
  };

  const savingsModalItem = savingsModalId ? portfolio.find(p => p.id === savingsModalId && p.type === 'savings') : null;

  const modalAddInvestNum = cleanNum(modalAddInvest);
  const modalEvalAfterNum = cleanNum(modalEvalAfter);
  const modalMode = modalEvalAfterNum > 0
    ? (modalAddInvestNum > 0 ? 'confirmed' : 'correction')
    : (modalAddInvestNum > 0 ? 'projected' : 'idle');
  const modalNewQty = (() => {
    if (!fundModal || fundModal.currentPrice <= 0) return fundModal?.currentQty ?? 0;
    if (modalEvalAfterNum > 0) return modalEvalAfterNum / fundModal.currentPrice;
    if (modalAddInvestNum > 0) return fundModal.currentQty + (modalAddInvestNum / fundModal.currentPrice);
    return fundModal.currentQty;
  })();
  const modalQtyDelta = fundModal ? modalNewQty - fundModal.currentQty : 0;
  const modalNewInvest = fundModal ? fundModal.currentInvest + modalAddInvestNum : 0;
  const modalAvgPrice = modalNewQty > 0 ? modalNewInvest / modalNewQty : 0;

  const projAddQty = fundModal && fundModal.currentPrice > 0 && modalAddInvestNum > 0
    ? modalAddInvestNum / fundModal.currentPrice : 0;
  const projTotalQty = fundModal ? fundModal.currentQty + projAddQty : 0;
  const projTotalInvest = fundModal ? fundModal.currentInvest + modalAddInvestNum : 0;
  const projTotalEval = projTotalQty * (fundModal?.currentPrice ?? 0);
  const projReturnRate = projTotalInvest > 0
    ? (projTotalEval - projTotalInvest) / projTotalInvest * 100 : 0;

  const spanColKeys = ['category', 'name', 'code', 'changeRate', 'currentPrice', 'purchasePrice', 'quantity'];
  const depositColSpan = spanColKeys.filter(k => !H(k)).length;
  const totalColCount = 15 - hiddenColumns.length;

  const hideStrip = (key) => (
    <div
      className="absolute top-0 left-0 right-0 h-3 cursor-pointer z-10 hover:bg-indigo-400/25 transition-colors"
      onClick={e => { e.stopPropagation(); onToggleColumn(key); }}
      title="클릭하여 열 숨기기"
    />
  );

  return (
    <>
    {fundModal && (
      <div className="fixed inset-0 bg-black/70 z-[100] flex items-center justify-center" onClick={() => setFundModal(null)}>
        <div className="bg-[#1e293b] rounded-xl border border-indigo-600/50 shadow-2xl p-5 w-[360px] max-w-[92vw]" onClick={e => e.stopPropagation()}>
          <h3 className="text-indigo-300 font-bold text-sm mb-3 flex items-center gap-2">
            📊 펀드 매수 수량 계산
            {fundModal.currentQty > 0 && <span className="text-[11px] text-gray-500 font-normal">(추가 적립)</span>}
          </h3>
          <div className="text-[12px] text-gray-400 bg-gray-900/60 rounded-lg px-3 py-2.5 mb-3 space-y-1">
            <div className="flex justify-between"><span>현재 기준가</span><span className="text-indigo-200 font-bold">{formatFundPrice(fundModal.currentPrice)}원</span></div>
            {fundModal.currentQty > 0 && <>
              <div className="flex justify-between"><span>현재 보유수량</span><span className="text-indigo-300">{fundModal.currentQty.toFixed(3)}</span></div>
              <div className="flex justify-between"><span>현재 투자금액</span><span className="text-blue-300">{formatCurrency(fundModal.currentInvest)}</span></div>
            </>}
          </div>
          <div className="space-y-2.5 mb-3">
            <div>
              <label className="text-[11px] text-gray-400 mb-1 block">{fundModal.currentQty > 0 ? '추가' : ''}투자금액</label>
              <input type="text" className="w-full bg-gray-900 border border-gray-600 rounded-lg px-3 py-2 text-blue-200 font-bold text-sm outline-none focus:border-indigo-500 caret-blue-400" value={modalAddInvest} placeholder="예: 1,000,000" onFocus={e => e.target.select()} onChange={e => setModalAddInvest(e.target.value)} autoFocus />
            </div>
            <div>
              <label className="text-[11px] text-gray-400 mb-1 block">매수 후 평가금액 <span className="text-gray-600">(결제 후 계좌에서 확인)</span></label>
              <input type="text" className="w-full bg-gray-900 border border-gray-600 rounded-lg px-3 py-2 text-white font-bold text-sm outline-none focus:border-indigo-500 caret-blue-400" value={modalEvalAfter} placeholder="예: 1,005,000" onFocus={e => e.target.select()} onChange={e => setModalEvalAfter(e.target.value)} />
            </div>
          </div>
          {modalMode !== 'idle' && modalNewQty > 0 && (
            <div className={`text-[12px] rounded-lg px-3 py-2.5 space-y-1.5 mb-3 border ${
              modalMode === 'projected'
                ? 'bg-amber-950/30 border-amber-700/40'
                : 'bg-indigo-950/60 border-indigo-800/40'
            }`}>
              <div className={`font-bold text-[11px] mb-1 ${
                modalMode === 'projected' ? 'text-amber-300' : 'text-indigo-200'
              }`}>
                {modalMode === 'projected' && '📊 예상치로 적용 (현재 기준가 기준)'}
                {modalMode === 'correction' && '🔧 수량 보정 (투자금액 유지)'}
                {modalMode === 'confirmed' && '✅ 확정 계산 (계좌 평가금액 기준)'}
              </div>
              {Math.abs(modalQtyDelta) > 0.0005 && (
                <div className="flex justify-between">
                  <span className="text-gray-400">
                    {modalMode === 'correction' ? '수량 보정' : '추가 수량'}
                    {modalMode === 'projected' && <span className="text-gray-600 ml-1">(예상)</span>}
                  </span>
                  <span className={`font-bold ${modalQtyDelta >= 0 ? 'text-indigo-300' : 'text-orange-300'}`}>
                    {modalQtyDelta >= 0 ? '+' : ''}{modalQtyDelta.toFixed(3)}
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-indigo-800/30 pt-1.5">
                <span className="text-gray-300 font-bold">총 보유수량</span>
                <span className={`font-bold ${modalMode === 'projected' ? 'text-amber-200' : 'text-indigo-200'}`}>
                  {modalNewQty.toFixed(3)}
                </span>
              </div>
              {modalNewInvest > 0 && (
                <div className="flex justify-between">
                  <span className="text-gray-400">
                    총 투자금액
                    {modalMode === 'correction' && <span className="text-gray-600 text-[10px] ml-1">(변경 없음)</span>}
                  </span>
                  <span className="text-blue-300 font-bold">{formatCurrency(modalNewInvest)}</span>
                </div>
              )}
              {modalAvgPrice > 0 && (
                <div className="flex justify-between">
                  <span className="text-gray-400">평균 구매단가</span>
                  <span className="text-yellow-300 font-bold">{formatNumber(Math.round(modalAvgPrice))}원</span>
                </div>
              )}
              {modalMode === 'projected' && (
                <div className="text-[10px] text-amber-200/70 leading-snug pt-1.5 border-t border-amber-700/20">
                  지금 적용 시 수량은 예상치로 저장됩니다.<br/>
                  며칠 뒤 "매수 후 평가금액"만 입력해서 수량 보정 가능합니다.
                </div>
              )}
            </div>
          )}
          {modalAddInvestNum > 0 && fundModal.currentPrice > 0 && (
            <div className="text-[11px] bg-gray-900/40 border border-amber-700/30 rounded-lg px-3 py-2.5 mb-3 space-y-1.5">
              <div className="text-amber-300 font-bold text-[11px] flex items-center gap-1">
                📐 계산 과정 {modalMode === 'confirmed' ? '(검증용)' : '(예상치 산출)'}
              </div>
              <div className="text-[10px] text-gray-500 leading-snug pb-1">
                {modalMode === 'confirmed'
                  ? '위 ✅ 확정 계산과 일치하는지 확인하세요.'
                  : '결제까지 며칠 걸리므로 실제 매수가는 다를 수 있습니다.'}
              </div>
              <div className="space-y-1 border-t border-amber-700/20 pt-1.5">
                <div className="text-[10px] text-gray-400">① 매수 가능 수량 = 추가금액 ÷ 기준가</div>
                <div className="text-[10px] text-gray-500 pl-3">
                  = {formatNumber(modalAddInvestNum)} ÷ {formatFundPrice(fundModal.currentPrice)}
                  <span className="text-amber-200 font-bold ml-1">= {projAddQty.toFixed(3)}</span>
                </div>
              </div>
              {fundModal.currentQty > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] text-gray-400">② 예상 총 보유수량 = 현재 보유 + 매수</div>
                  <div className="text-[10px] text-gray-500 pl-3">
                    = {fundModal.currentQty.toFixed(3)} + {projAddQty.toFixed(3)}
                    <span className="text-amber-200 font-bold ml-1">= {projTotalQty.toFixed(3)}</span>
                  </div>
                </div>
              )}
              <div className="space-y-1">
                <div className="text-[10px] text-gray-400">③ 예상 총 투자금액 = 현재 투자 + 추가금액</div>
                <div className="text-[10px] text-gray-500 pl-3">
                  = {formatCurrency(fundModal.currentInvest)} + {formatCurrency(modalAddInvestNum)}
                  <span className="text-blue-300 font-bold ml-1">= {formatCurrency(projTotalInvest)}</span>
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-[10px] text-gray-400">④ 예상 총 평가금액 = 총 수량 × 기준가</div>
                <div className="text-[10px] text-gray-500 pl-3">
                  = {projTotalQty.toFixed(3)} × {formatFundPrice(fundModal.currentPrice)}
                  <span className="text-indigo-200 font-bold ml-1">= {formatCurrency(Math.round(projTotalEval))}</span>
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-[10px] text-gray-400">⑤ 예상 수익률 = (평가 − 투자) ÷ 투자</div>
                <div className="text-[10px] text-gray-500 pl-3">
                  = ({formatCurrency(Math.round(projTotalEval))} − {formatCurrency(projTotalInvest)}) ÷ {formatCurrency(projTotalInvest)}
                  <span className={`font-bold ml-1 ${projReturnRate >= 0 ? 'text-red-300' : 'text-blue-300'}`}>
                    = {projReturnRate >= 0 ? '+' : ''}{projReturnRate.toFixed(2)}%
                  </span>
                </div>
              </div>
            </div>
          )}
          <div className="flex gap-2">
            <button onClick={() => { setFundModal(null); setModalAddInvest(''); setModalEvalAfter(''); }} className="flex-1 py-2 rounded-lg bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm transition-colors">취소</button>
            <button disabled={modalMode === 'idle' || modalNewQty <= 0} onClick={() => {
              onUpdate(fundModal.id, 'quantity', modalNewQty);
              onUpdate(fundModal.id, 'investAmount', modalNewInvest);
              setFundModal(null); setModalAddInvest(''); setModalEvalAfter('');
            }} className="flex-1 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:bg-gray-700 disabled:text-gray-500 text-white text-sm font-bold transition-colors" title={modalMode === 'idle' ? '추가투자금액 또는 평가금액을 입력하세요' : ''}>적용</button>
          </div>
        </div>
      </div>
    )}
    {savingsModalItem && (
      <div className="fixed inset-0 bg-black/70 z-[100] flex items-center justify-center" onClick={closeSavingsModal}>
        <div className="bg-[#1e293b] rounded-xl border border-emerald-600/50 shadow-2xl p-5 w-[420px] max-w-[94vw]" onClick={e => e.stopPropagation()}>
          <h3 className="text-emerald-300 font-bold text-sm mb-3 flex items-center gap-2">
            🏦 예적금 적립{savingsModalItem.name && <span className="text-gray-400 font-normal">— {savingsModalItem.name}</span>}
          </h3>
          {/* 요약 */}
          <div className="text-[12px] text-gray-400 bg-gray-900/60 rounded-lg px-3 py-2.5 mb-3 space-y-1">
            <div className="flex justify-between"><span>연이율</span><span className="text-emerald-200 font-bold">{cleanNum(savingsModalItem.annualRate)}%</span></div>
            {(savingsModalItem.startDate || savingsModalItem.endDate) && (
              <div className="flex justify-between"><span>투자기간</span><span className="text-emerald-200">{formatSavingsPeriod(savingsModalItem.startDate, savingsModalItem.endDate)}</span></div>
            )}
            {savingsMaturity(savingsModalItem) > 0 && (
              <div className="flex justify-between"><span>만기금액</span><span className="text-emerald-300 font-bold">{formatCurrency(savingsMaturity(savingsModalItem))}</span></div>
            )}
            <div className="flex justify-between border-t border-gray-700/50 pt-1"><span>총 투자금액</span><span className="text-blue-300 font-bold">{formatCurrency(savingsModalItem.investAmount)}</span></div>
            <div className="flex justify-between"><span>예상 평가금액(현재)</span><span className="text-white font-bold">{formatCurrency(savingsModalItem.evalAmount)}</span></div>
            <div className="flex justify-between"><span>차익</span><span className={`font-bold ${cleanNum(savingsModalItem.profit) >= 0 ? 'text-red-300' : 'text-blue-300'}`}>{formatCurrency(savingsModalItem.profit)}</span></div>
          </div>
          {/* 적립 내역 */}
          {(savingsModalItem.deposits || []).length > 0 && (
            <div className="mb-3">
              <div className="text-[11px] text-gray-400 mb-1">적립 내역 ({savingsModalItem.deposits.length}건) · 입금액 <span className="text-emerald-300/80">(현재 평가금)</span></div>
              <div className="max-h-[150px] overflow-y-auto space-y-1 pr-0.5">
                {savingsModalItem.deposits.map(d => {
                  const depEval = savingsDepositEval(savingsModalItem, d);
                  return (
                  <div key={d.id} className="flex items-center justify-between bg-gray-900/40 rounded px-2.5 py-1.5 text-[12px]">
                    <span className="text-gray-300 font-mono">{d.date || '날짜미정'}</span>
                    <span className="text-right">
                      <span className="text-blue-200 font-bold">{formatCurrency(d.amount)}</span>
                      <span className="text-emerald-300/80 ml-1">({depEval > 0 ? formatCurrency(depEval) : '예정'})</span>
                    </span>
                    <button onClick={() => onRemoveSavingsDeposit(savingsModalItem.id, d.id)} className="text-gray-500 hover:text-red-300 transition-colors ml-1 shrink-0" title="이 적립 삭제"><Trash2 size={12} /></button>
                  </div>
                  );
                })}
              </div>
            </div>
          )}
          {/* 적립 추가 폼 */}
          <div className="bg-gray-900/40 border border-emerald-700/30 rounded-lg px-3 py-2.5 mb-3 space-y-2">
            <div className="text-emerald-300 font-bold text-[11px]">적립 입금 추가</div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 bg-gray-900 border border-gray-600 rounded-lg px-2 py-2 shrink-0">
                <Calendar size={12} className="text-gray-400" />
                <CustomDatePicker value={savingsAddDate} onChange={setSavingsAddDate} placeholder="입금일" />
              </div>
              <input type="text" inputMode="numeric" className="flex-1 min-w-0 bg-gray-900 border border-gray-600 rounded-lg px-3 py-2 text-blue-200 font-bold text-sm outline-none focus:border-emerald-500 caret-blue-400" value={savingsAddAmount} placeholder="예: 1,000,000" onFocus={e => e.target.select()}
                onChange={e => setSavingsAddAmount(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && cleanNum(savingsAddAmount) > 0) { onAddSavingsDeposit(savingsModalItem.id, savingsAddDate || todayStr, savingsAddAmount); setSavingsAddAmount(''); } }} />
              <button disabled={cleanNum(savingsAddAmount) <= 0} onClick={() => { onAddSavingsDeposit(savingsModalItem.id, savingsAddDate || todayStr, savingsAddAmount); setSavingsAddAmount(''); }} className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-gray-700 disabled:text-gray-500 text-white text-sm font-bold transition-colors shrink-0">추가</button>
            </div>
            {cleanNum(savingsAddAmount) > 0 && (
              <div className="text-[10px] text-gray-500">{savingsAddDate || todayStr} 에 {formatCurrency(cleanNum(savingsAddAmount))} 적립 → 가입일부터 연이율 단리 누적</div>
            )}
          </div>
          <button onClick={closeSavingsModal} className="w-full py-2 rounded-lg bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm transition-colors">닫기</button>
        </div>
      </div>
    )}
    {/* 📝 사진 맞추기 메모(syncNote) — 휴대폰은 마우스 올리기가 없어 눌러서 본다. 표 밖(fixed)에 띄워 스크롤 칸에 잘리지 않게 */}
    {notePop && (
      <div className="fixed inset-0 z-[1000]" onClick={() => setNotePop(null)}>
        <div className="fixed w-[290px] max-w-[calc(100vw-16px)] rounded-lg border border-amber-500/40 bg-[#1e293b] shadow-2xl px-3 py-2 text-[12px] text-gray-200" style={{ left: notePop.x, top: notePop.y }} onClick={e => e.stopPropagation()}>
          <div className="text-amber-300 font-bold mb-1">📝 메모</div>
          <div className="whitespace-pre-wrap leading-relaxed">{notePop.text}</div>
          <div className="flex justify-end gap-2 mt-2">
            <button onClick={() => { onUpdate(notePop.id, 'syncNote', ''); setNotePop(null); }} className="px-2 py-0.5 rounded border border-gray-600 text-gray-400 hover:text-red-300 hover:bg-gray-800 text-[11.5px]">메모 지우기</button>
            <button onClick={() => setNotePop(null)} className="px-2 py-0.5 rounded bg-gray-700 hover:bg-gray-600 text-gray-100 text-[11.5px]">닫기</button>
          </div>
        </div>
      </div>
    )}
    <StockSuggest
      anchor={sugg?.el} query={sugg?.q} open={!!sugg} navRef={suggNavRef}
      markets={suggestMarkets || undefined} enter={sugg?.col === 'name' ? 'pointed' : 'pick'}
      onPick={pickStock} onClose={() => setSugg(null)}
    />
    {codePop && (
      <div className="fixed inset-0 z-[1000]" onClick={() => setCodePop(null)}>
        <div className="fixed w-[340px] max-w-[calc(100vw-16px)] rounded-lg border border-amber-500/40 bg-[#1e293b] shadow-2xl px-3 py-2 text-[12px] text-gray-200 space-y-1.5" style={{ left: codePop.x, top: codePop.y }} onClick={e => e.stopPropagation()}>
          <div className="text-amber-300 font-bold truncate">종목코드 추천 — {codePop.name}</div>
          <p className="text-[11px] text-gray-400">이름이 비슷한 순입니다. 누르면 그 코드를 넣고 현재가를 불러옵니다(맞지 않으면 코드 칸에 직접 넣으세요).</p>
          <CodeSuggestList name={codePop.name} onPick={s => pickSuggestedCode(codePop.id, s)} />
          <div className="flex justify-end"><button onClick={() => setCodePop(null)} className="px-2 py-0.5 rounded bg-gray-700 hover:bg-gray-600 text-gray-100 text-[11.5px]">닫기</button></div>
        </div>
      </div>
    )}
    <div className="bg-[#0f172a] rounded-xl shadow-lg border border-gray-700 overflow-hidden w-full">
      {hiddenColumns.length > 0 && (
        <div className="flex items-end gap-1 px-3 pt-2 pb-0 flex-wrap bg-[#080e1c]">
          {PT_COLS.filter(c => hiddenColumns.includes(c.key)).map(col => (
            <button
              key={col.key}
              onClick={() => onToggleColumn(col.key)}
              className="px-2.5 py-1 text-[10px] font-bold text-gray-400 border border-gray-600 border-b-0 rounded-t-md bg-gray-800/80 hover:bg-gray-700 hover:text-gray-200 transition-colors"
              title={`${col.label} 열 표시`}
            >
              {col.label}
            </button>
          ))}
        </div>
      )}
      {/* 하이라이트 위치 요약 — 칩 순서 = 표 안 순서. 누르면 그 행으로 이동(관심종목과 같은 규약). 칩 목록은 기본 숨김 — '하이라이트' 글자를 누르면 펼친다 */}
      {hlRows.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 px-3 py-1.5 text-[11px] border-b border-gray-700/60">
          <button type="button" onClick={() => setHlListOpen(o => !o)} aria-expanded={hlListOpen} title={hlListOpen ? '하이라이트 목록 접기' : '하이라이트 목록 펼치기'} className="text-gray-500 hover:text-gray-300 mr-0.5 transition-colors">하이라이트</button>
          {hlListOpen && hlRows.map(({ item, i, c }) => {
            const r = item.changeRate;
            const nm = item.name || item.code || '(이름 없음)';
            return (
              <button
                key={item.id}
                onClick={() => scrollToRow(item.id)}
                title={`${nm} — 표 ${i + 1}번째 / ${displayRows.length}행 · 클릭하면 그 행으로 이동`}
                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 hover:brightness-125 transition"
                style={{ borderColor: `${c.hex}80`, backgroundColor: `${c.hex}1f` }}
              >
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: c.hex }} />
                <span className="max-w-[140px] truncate text-gray-200">{nm}</span>
                <span className="text-gray-400 tabular-nums">{i + 1}/{displayRows.length}</span>
                {r != null && item.type === 'stock' && <span className={`tabular-nums ${r > 0 ? 'text-red-400' : r < 0 ? 'text-blue-400' : 'text-gray-500'}`}>{formatChangeRate(r)}</span>}
              </button>
            );
          })}
          <button onClick={() => onResetAllMarkedPortfolioRows()} title="이 표의 하이라이트를 모두 지웁니다" className="ml-1 text-gray-500 hover:text-red-400 transition-colors">
            모두 해제
          </button>
        </div>
      )}
      <div className="overflow-x-auto w-full" ref={tableWrapRef}>
        <table className="w-full text-right">
          <thead className="bg-[#1e293b] text-gray-300 border-b border-gray-600 font-bold">
            <tr className="text-center">
              <th className="p-0 border-r border-gray-600 cursor-pointer hover:bg-red-400/15 transition-colors" style={{width:'10px',minWidth:'10px'}} onClick={() => onResetAllMarkedPortfolioRows()} title="클릭하여 하이라이트 모두 해제"></th>
              {!H('category') && (
                <th
                  className={`py-2 cursor-pointer hover:bg-gray-700 relative ${onCategoryViewChange ? 'min-w-[84px]' : 'min-w-[60px]'}`}
                  onClick={() => (isUserCatView ? onSort('userCategory') : onSort(null))}
                  title={isUserCatView ? '클릭하여 사용자 구분 이름순으로 정렬 (비어 있으면 자산군 이름)' : '클릭하여 자산군 순서로 정렬 (주식→주식-a→채권→금→배당주식→리츠→현금→예수금→FUND)'}
                >
                  {hideStrip('category')}
                  <div>구분</div>
                  {onCategoryViewChange && <CategoryViewSwitch view={isUserCatView ? 'user' : 'asset'} onChange={onCategoryViewChange} />}
                </th>
              )}
              {!H('name') && (
                <th className="py-2 min-w-[130px] text-center px-2 text-gray-300 cursor-pointer hover:bg-gray-700 sticky left-0 z-20 bg-[#1e293b] [box-shadow:2px_0_6px_rgba(0,0,0,0.6)] relative" onClick={() => onSort('name')}>
                  {hideStrip('name')}
                  종목명
                </th>
              )}
              {!H('code') && (
                <th className="py-2 min-w-[65px] cursor-pointer hover:bg-gray-700 relative" onClick={() => onSort('code')}>
                  {hideStrip('code')}
                  코드
                </th>
              )}
              {!H('changeRate') && (
                <th className="py-2 min-w-[65px] cursor-pointer hover:bg-gray-700 relative" onClick={() => onSort('changeRate')}>
                  {hideStrip('changeRate')}
                  등락률
                </th>
              )}
              {!H('currentPrice') && (
                <th className="py-2 min-w-[85px] text-center cursor-pointer hover:bg-gray-700 relative" onClick={() => onSort('currentPrice')}>
                  {hideStrip('currentPrice')}
                  {isOverseas ? '현재가(USD)' : '현재가'}
                </th>
              )}
              {!H('purchasePrice') && (
                <th className="py-2 min-w-[85px] text-center cursor-pointer hover:bg-gray-700 relative" onClick={() => onSort('purchasePrice')}>
                  {hideStrip('purchasePrice')}
                  {isOverseas ? '구매단가(USD)' : '구매단가'}
                </th>
              )}
              {!H('quantity') && (
                <th className="py-2 min-w-[75px] bg-blue-900/20 text-blue-200 cursor-pointer hover:bg-blue-800/50 relative" onClick={() => onSort('quantity')}>
                  {hideStrip('quantity')}
                  보유수량
                </th>
              )}
              {!H('investAmount') && (
                <th className="py-2 min-w-[90px] bg-blue-900/20 text-blue-200 cursor-pointer hover:bg-blue-800/50 relative" onClick={() => onSort('investAmount')}>
                  {hideStrip('investAmount')}
                  투자금액
                </th>
              )}
              {!H('investRatio') && (
                <th className="py-2 min-w-[60px] bg-blue-900/20 text-blue-200 cursor-pointer hover:bg-blue-800/50 relative" onClick={() => onSort('investRatio')}>
                  {hideStrip('investRatio')}
                  비중
                </th>
              )}
              {!H('evalAmount') && (
                <th className="py-2 min-w-[90px] bg-yellow-900/20 text-yellow-500 cursor-pointer hover:bg-yellow-800/50 relative" onClick={() => onSort('evalAmount')}>
                  {hideStrip('evalAmount')}
                  평가금액
                </th>
              )}
              {!H('evalRatio') && (
                <th className="py-2 min-w-[60px] bg-yellow-900/20 text-yellow-500 cursor-pointer hover:bg-yellow-800/50 relative" onClick={() => onSort('evalRatio')}>
                  {hideStrip('evalRatio')}
                  비중
                </th>
              )}
              {!H('returnRate') && (
                <th className="py-2 min-w-[65px] cursor-pointer hover:bg-gray-700 relative" onClick={() => onSort('returnRate')}>
                  {hideStrip('returnRate')}
                  수익률
                </th>
              )}
              {!H('profit') && (
                <th className="py-2 min-w-[80px] cursor-pointer hover:bg-gray-700 relative" onClick={() => onSort('profit')}>
                  {hideStrip('profit')}
                  차익
                </th>
              )}
              {/* 엑셀 내려받기(위) + 종목 추가(아래). 열 개수는 그대로 1칸이다. */}
              <th className={`py-1 text-center ${isRetirement ? 'w-[64px] min-w-[64px]' : 'w-[36px] min-w-[36px]'}`}>
                <div className="flex flex-col items-center gap-0">
                  <button
                    onClick={handleDownloadExcel}
                    title={excelFlash === 'fail' ? '엑셀 파일을 만들지 못했습니다' : `엑셀로 내려받기 — ${excelFileLabel}`}
                    className={`transition-colors p-0.5 ${excelFlash === 'done' ? 'text-emerald-400' : excelFlash === 'fail' ? 'text-red-400' : 'text-gray-400 hover:text-emerald-400'}`}
                  ><FileSpreadsheet size={14} /></button>
                  {onPhotoSync && <button onClick={onPhotoSync} title="사진으로 보유 맞추기 — 증권사 잔고(보유종목) 화면 사진으로 보유수량·투자금액을 맞춥니다" aria-label="사진으로 보유 맞추기" className="text-gray-400 hover:text-sky-300 transition-colors p-0.5"><Camera size={14} /></button>}
                  <button onClick={onAddStock} title="종목 추가" className="text-gray-400 hover:text-purple-400 transition-colors p-0.5"><Plus size={14} /></button>
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            {stockItems.map((item) => {
              const fStatus = stockFetchStatus?.[item.code];
              const isRefreshing = fStatus === 'loading';
              // 사진으로 넣은 새 종목의 코드 칸 — 찾는 중 / 찾지 못함(노란 칸 · 사용자가 넣는다)
              const codeState = photoCodeState(item);
              // 해외 투자금액(USD) — 사용자가 저장한 입력값이 단일 소스.
              // ⚠️ `item`은 totals.calcPortfolio 행이라 `item.investAmount`가 이미 **원화 환산값**으로
              //    덮여 있다(usePortfolioData). 신규 필드 `investAmountUsd`는 그 덮어쓰기 대상이
              //    아니라 스프레드로 원본이 그대로 넘어오므로 헬퍼가 안전하게 읽는다.
              const overseasInvest = isOverseas ? overseasInvestAmount(item) : 0;
              const assetClass = item.assetClass ?? getAssetClass(item.category);
              const hl = rowHighlightOf(markedPortfolioRows[item.id]);
              const rowMarkClass = hl ? '' : 'hover:bg-gray-800/40';
              const stickyMarkClass = hl ? '' : 'bg-[#0f172a] group-hover:bg-[#1a2535]';
              return (
                <tr key={item.id} data-pt-row={item.id} className={`group transition-colors border-b border-gray-700 ${rowMarkClass}`} style={hlRowStyle(hl)}>
                  {/* 하이라이트 띠 — 관심종목과 같은 규칙(누를 때마다 다른 색, 다시 누르면 해제) */}
                  <td className="p-0 border-r border-gray-600 relative" style={{width:'10px',minWidth:'10px'}}>
                    {hlStrip(item.id, hl)}
                  </td>
                  {/* 구분 */}
                  {!H('category') && (
                    <td className={`p-0 border-r border-gray-600 ${CELL_FOCUS}`}>
                      <div className="flex flex-row h-full">
                        {isUserCatView
                          ? <UserCategoryCell item={item} fallback={item.category || '미지정'} list={userCats} shared={sharedUserCats} rowIds={userCatRowIds} onUpdate={onUpdate} />
                          : <CategoryCell item={item} portfolio={portfolio} showAssetClass={showAssetClass} onUpdate={onUpdate} />}
                        {showAssetClass && (
                          <>
                            <div className="w-px bg-gray-600/60 self-stretch" />
                            <span
                              className="w-5 shrink-0 flex items-center justify-center text-[10px] font-bold cursor-pointer select-none text-gray-500 hover:text-gray-400 transition-colors"
                              onClick={() => onUpdate(item.id, 'assetClass', assetClass === 'D' ? 'S' : 'D')}
                              title={`클릭: ${assetClass === 'D' ? '안전(S)' : '위험(D)'}으로 변경`}
                            >{assetClass}</span>
                          </>
                        )}
                      </div>
                    </td>
                  )}
                  {/* 종목명 */}
                  {!H('name') && (
                    <td className={`p-0 border-r border-gray-600 sticky left-0 z-10 ${stickyMarkClass} [box-shadow:2px_0_6px_rgba(0,0,0,0.6)] ${CELL_FOCUS}`} style={hlStickyStyle(hl)}>
                      <div className="flex items-center gap-1 px-1">
                        <input type="text" data-col="name" className={`${inp} text-center flex-1 px-2 text-gray-300 caret-blue-400`} value={item.name} autoComplete="off" onFocus={e => e.target.select()} onChange={e => { onUpdate(item.id, 'name', e.target.value); openSugg(item.id, 'name', e); }} onBlur={() => closeSugg(item.id, 'name')} onKeyDown={e => suggKey(e, 'name')} />
                        {item.syncNote && (
                          <button type="button" tabIndex={-1} title={`${item.syncNote}\n(누르면 메모 보기·지우기)`} className="shrink-0 text-[11px] leading-none opacity-90 hover:opacity-100"
                            onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setNotePop(p => (p && p.id === item.id) ? null : { id: item.id, text: item.syncNote, x: Math.max(8, Math.min(r.left - 8, window.innerWidth - 298)), y: Math.min(r.bottom + 6, window.innerHeight - 140) }); }}>📝</button>
                        )}
                        {fStatus === 'success' && <span className="w-2 h-2 rounded-full bg-green-400 shrink-0" title="갱신 완료" />}
                        {fStatus === 'fail' && <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" title="갱신 실패" />}
                        {fStatus === 'loading' && <RefreshCw size={10} className="animate-spin text-yellow-400 shrink-0" title="갱신 중..." />}
                        {!fStatus && item.code && <span className="w-2 h-2 rounded-full bg-gray-600 shrink-0" title="미갱신" />}
                      </div>
                    </td>
                  )}
                  {/* 코드 */}
                  {!H('code') && (
                    <td className={`p-0 relative border-r border-gray-600 ${CELL_FOCUS} ${codeState === 'miss' ? 'bg-amber-500/20 ring-1 ring-inset ring-amber-400' : ''}`} title={codeState === 'miss' ? '종목코드를 찾지 못했습니다 — 6자리 종목코드를 넣으면 현재가를 불러옵니다' : codeState === 'wait' ? '종목코드를 찾는 중입니다' : undefined}>
                      <input type="text" data-col="code" className={`${inp} text-center ${codeState === 'miss' ? 'text-amber-200 placeholder:text-amber-300' : 'text-gray-400 placeholder:text-gray-500'} text-xs font-mono caret-blue-400`} value={item.code} placeholder={codeState === 'miss' ? '코드 입력' : codeState === 'wait' ? '찾는 중…' : undefined} onFocus={e => { codeFocusRef.current = { id: item.id, code: item.code }; e.target.select(); }} autoComplete="off" onChange={e => { onUpdate(item.id, 'code', e.target.value); openSugg(item.id, 'code', e); }} onBlur={e => { closeSugg(item.id, 'code'); const picked = pickedRef.current; pickedRef.current = null; if (picked && picked.id === item.id && picked.code.toUpperCase() === e.target.value.trim().toUpperCase()) { codeFocusRef.current = null; return; } if (/[가-힣ㄱ-ㅎ]/.test(e.target.value)) { const w = codeFocusRef.current; codeFocusRef.current = null; if (w?.id === item.id) onUpdate(item.id, 'code', w.code ?? ''); return; } const was = codeFocusRef.current; codeFocusRef.current = null; onBlur(item.id, e.target.value); if (onCodeChanged && was?.id === item.id && String(was.code ?? '').trim().toUpperCase() !== e.target.value.trim().toUpperCase()) onCodeChanged(item.id); if (was?.id === item.id && !String(was.code ?? '').trim() && e.target.value.trim() && photoCodeState({ ...item, code: '' })) onUpdate(item.id, 'syncNote', codeTypedNote(getTodayKST())); }} onKeyDown={e => suggKey(e, 'code')} />
                      {codeState === 'miss' && (
                        <button type="button" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setCodePop(p => (p && p.id === item.id) ? null : { id: item.id, name: item.name, x: Math.max(8, Math.min(r.left - 160, window.innerWidth - 348)), y: Math.min(r.bottom + 6, window.innerHeight - 280) }); }}
                          title="이름이 비슷한 종목의 종목코드 추천 보기" aria-label="종목코드 추천" className="absolute right-0.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-amber-300 hover:text-amber-100 hover:bg-amber-500/20"><Search size={12} /></button>
                      )}
                    </td>
                  )}
                  {/* 등락률 */}
                  {!H('changeRate') && (
                    <td className={`p-0 border-r border-gray-600 align-middle text-[13px] whitespace-nowrap ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>
                      <div className={`w-full h-full py-3 px-3 flex items-center justify-center cursor-pointer hover:bg-gray-700/50 transition-colors font-bold ${item.changeRate > 0 ? 'text-red-400' : item.changeRate < 0 ? 'text-blue-400' : 'text-gray-500'}`} onClick={() => item.code && window.open((isOverseas || /^[A-Za-z]+$/.test(item.code)) ? `https://finance.yahoo.com/quote/${item.code.toUpperCase()}` : `https://m.stock.naver.com/domestic/stock/${item.code.toUpperCase()}/total`, '_blank')} title="상세">{formatChangeRate(item.changeRate)}</div>
                    </td>
                  )}
                  {/* 현재가 */}
                  {!H('currentPrice') && (
                    <td className={`p-0 border-r border-gray-600 ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>
                      <div className={`w-full h-full py-3 px-3 text-right text-gray-300 font-bold cursor-pointer hover:bg-teal-900/30 transition-colors flex items-center justify-end gap-1 ${isRefreshing ? 'animate-pulse' : ''}`} onClick={() => item.code && onSingleRefresh(item.id, item.code)} title={item.code ? (isOverseas ? `클릭하여 현재가 새로고침 (≈${formatNumber(Math.round(cleanNum(item.currentPrice) * usdkrw))}원)` : "클릭하여 현재가 새로고침") : "종목코드를 먼저 입력하세요"}>
                        {isRefreshing && <RefreshCw size={11} className="text-teal-400 animate-spin shrink-0" />}
                        {/* 수동 현금 행(구분 현금·코드 없음·수량 1)은 시세가 없다 — 0을 찍으면 평가금액과 모순돼 보인다. */}
                        {item.isManualCash
                          ? <span className="text-gray-500 font-normal" title="현금 행 — 구분 '현금' · 종목코드 없음 · 보유수량 1 · 투자금액 입력. 투자금액을 그대로 평가금액으로 반영합니다.">-</span>
                          : <span>{isOverseas ? formatUSD(item.currentPrice) : formatNumber(item.currentPrice)}</span>}
                      </div>
                    </td>
                  )}
                  {/* 구매단가 */}
                  {!H('purchasePrice') && (
                    <td className={`${td} text-right text-gray-400 ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>
                      {isOverseas
                        ? (cleanNum(item.purchasePrice) > 0 ? formatUSD(item.purchasePrice) : <span className="text-gray-600">-</span>)
                        : (cleanNum(item.quantity) > 0 ? formatNumber(Math.round(cleanNum(item.investAmount) / cleanNum(item.quantity))) : <span className="text-gray-600">-</span>)
                      }
                    </td>
                  )}
                  {/* 보유수량 */}
                  {!H('quantity') && (
                    <td className={`p-0 border-r border-gray-600 bg-blue-900/10 ${CELL_FOCUS}`}>
                      <input type="text" data-col="quantity" className={`${inp} text-center text-blue-200 caret-blue-400`} value={numericVal(item.id, 'quantity', formatQty(item.quantity))} onFocus={numericFocus(item.id, 'quantity', item.quantity)} onChange={e => numericChange(e.target.value)} onBlur={numericBlur(item.id, 'quantity')} onKeyDown={e => handleTableKeyDown(e, 'quantity')} />
                    </td>
                  )}
                  {/* 투자금액 */}
                  {!H('investAmount') && (
                    <td className={`p-0 border-r border-gray-600 bg-blue-900/10 ${CELL_FOCUS}`}>
                      {isOverseas
                        ? <input type="text" data-col="investAmountUSD" title="투자금액(USD) — 직접 입력합니다. 보유수량을 바꿔도 이 값은 그대로 유지되고 구매단가(= 투자금액 ÷ 보유수량)만 다시 계산됩니다." className={`${inp} text-right text-blue-200 px-3 caret-blue-400`} value={editingInvestId === item.id ? editingInvestVal : formatUSD(overseasInvest)} onFocus={e => { setEditingInvestId(item.id); setEditingInvestVal(overseasInvest ? String(overseasInvest) : ''); e.target.select(); }} onChange={e => setEditingInvestVal(e.target.value)} onBlur={() => {
                            // ⚠️ 저장 필드는 `investAmountUsd`(사용자 입력 그대로). 파생 미러
                            //    purchasePrice는 handleUpdate가 함께 기록한다 — 여기서 손으로 나누지 말 것
                            //    (수량 0에서 0으로 나뉘고, 수량 편집 경로와 규약이 갈린다).
                            // ⚠️ setEditingInvestId(null)은 모든 early return보다 **앞** — 뒤에 두면
                            //    조기 반환 경로에서 셀이 초안 문자열에 갇힌다.
                            setEditingInvestId(null);
                            // ⚠️ cleanNum만 쓰면 '지나감(빈칸)'과 '0 입력'이 구분되지 않는다 → 숫자 센티넬.
                            const trimmed = String(editingInvestVal ?? '').trim();
                            if (!/\d/.test(trimmed)) return;
                            const next = cleanNum(trimmed);
                            // ⚠️ 값이 그대로면 아무것도 쓰지 않는다 — 칸을 훑기만 해도 지문이 바뀌어
                            //    Drive 전량 저장이 헛돈다(↑/↓ 열 이동이 행마다 blur를 유발한다).
                            //    비교 기준이 저장값이라 왕복 오차로 '변경됨' 오판이 나지 않는다.
                            if (next === overseasInvest) return;
                            onUpdate(item.id, 'investAmountUsd', next);
                          }} onKeyDown={e => handleTableKeyDown(e, 'investAmountUSD')} />
                        : <input type="text" data-col="investAmount" className={`${inp} text-right text-blue-200 px-3 caret-blue-400`} value={numericVal(item.id, 'investAmount', formatNumber(item.investAmount))} onFocus={numericFocus(item.id, 'investAmount', item.investAmount)} onChange={e => numericChange(e.target.value)} onBlur={numericBlur(item.id, 'investAmount')} onKeyDown={e => handleTableKeyDown(e, 'investAmount')} />
                      }
                    </td>
                  )}
                  {/* 비중(투자) */}
                  {!H('investRatio') && (
                    <td className={`${td} text-blue-300 bg-blue-900/10 text-center ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>{formatPercent(item.investRatio)}</td>
                  )}
                  {/* 평가금액 */}
                  {!H('evalAmount') && (
                    <td className={`${td} text-white font-bold text-right bg-[rgba(113,63,18,0.2)] ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav} title={item.isManualCash ? '현금 행 — 투자금액을 그대로 평가금액으로 반영합니다(구분 현금 · 종목코드 없음 · 보유수량 1)' : undefined}>{isOverseas ? fmtDual(item.evalAmount) : formatCurrency(item.evalAmount)}</td>
                  )}
                  {/* 비중(평가) */}
                  {!H('evalRatio') && (
                    <td className={`${td} text-yellow-600 bg-yellow-900/10 text-center ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>{formatPercent(item.evalRatio)}</td>
                  )}
                  {/* 수익률 */}
                  {!H('returnRate') && (
                    <td className={`${td} text-center font-bold ${item.returnRate > 0 ? 'text-red-400' : 'text-blue-400'} ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>{formatPercent(item.returnRate)}</td>
                  )}
                  {/* 차익 */}
                  {!H('profit') && (
                    <td className={`${td} font-bold text-right ${item.profit > 0 ? 'text-red-400' : 'text-blue-400'} ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>{isOverseas ? fmtDual(item.profit) : formatCurrency(item.profit)}</td>
                  )}
                  {/* 액션: 이관 + 삭제 (펀드·예적금 행과 동일한 2버튼 패턴 — 열 개수는 그대로 1칸) */}
                  <td className="p-0 align-middle">
                    {onTransfer ? (
                      <div className="flex items-stretch justify-center h-full min-h-[36px]">
                        <button
                          onClick={() => onTransfer(item.id)}
                          className="flex-1 flex items-center justify-center text-sky-400 hover:text-sky-100 hover:bg-sky-600/40 border-r border-gray-600/60 transition-colors"
                          title="다른 계좌로 이관"
                        ><TransferIcon size={13} /></button>
                        <button
                          onClick={() => onDelete(item.id)}
                          className="flex-1 flex items-center justify-center text-gray-500 hover:text-red-200 hover:bg-red-600/40 transition-colors"
                          title="종목 삭제"
                        ><Trash2 size={13} /></button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center py-2.5">
                        <button onClick={() => onDelete(item.id)} className="text-gray-500 hover:text-red-400 transition-colors p-1"><Trash2 size={14} /></button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
            {depositItems.map((item, di) => {
              // 이 예수금 항목의 원화 몫(해외계좌만, 그 외 0). calc 행의 investAmount·evalAmount는
              // 원화 프레임이라 원화를 포함하므로, 달러 행은 그 몫을 빼고 그린다(원화는 아래 별도 행).
              const krw = depositKrwOf(item, isOverseas);
              return (
              <React.Fragment key={item.id}>
              <tr className="bg-gray-800/80 font-bold border-t-2 border-b border-gray-600">
                <td className="p-0 border-r border-gray-600" style={{width:'10px',minWidth:'10px'}}></td>
                {depositColSpan > 0 && (
                  <td className="py-3 px-3 border-r border-gray-600 text-center text-yellow-500 tracking-[0.2em] text-[14px]" colSpan={depositColSpan}>{isOverseas ? '예수금 (USD CASH)' : '예수금 (CASH)'}</td>
                )}
                {!H('investAmount') && (
                  <td className={`p-0 border-r border-gray-600 bg-blue-900/20 ${CELL_FOCUS}`}><input type="text" className="w-full h-full bg-transparent outline-none font-bold text-right text-blue-300 px-3 py-3 focus:bg-blue-800/50 transition-colors text-[14px] caret-blue-400" value={numericVal(item.id, 'depositAmount', formatNumber(item.depositAmount))} onFocus={numericFocus(item.id, 'depositAmount', item.depositAmount)} onChange={e => numericChange(e.target.value)} onBlur={numericBlur(item.id, 'depositAmount')} onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); }} /></td>
                )}
                {!H('investRatio') && (
                  <td className="py-3 px-3 border-r border-gray-600 text-blue-300 bg-blue-900/20 text-right">{formatPercent(krw ? ratioOf(item.investAmount - krw, totals.totalInvest) : item.investRatio)}</td>
                )}
                {!H('evalAmount') && (
                  <td className="py-3 px-3 border-r border-gray-600 text-white font-bold text-right bg-yellow-900/20 text-[14px]">{isOverseas ? fmtDual(item.evalAmount - krw) : formatCurrency(item.evalAmount)}</td>
                )}
                {!H('evalRatio') && (
                  <td className="py-3 px-3 border-r border-gray-600 text-yellow-500 bg-yellow-900/20 text-right">{formatPercent(krw ? ratioOf(item.evalAmount - krw, totals.totalEval) : item.evalRatio)}</td>
                )}
                {!H('returnRate') && (
                  <td className="py-3 px-3 border-r border-gray-600 text-center text-gray-500">-</td>
                )}
                {!H('profit') && (
                  <td className="py-3 px-3 border-r border-gray-600 text-right text-gray-500">{isOverseas ? '$0.00' : '₩0'}</td>
                )}
                {/* 액션: 현금 이관 + 자물쇠(예수금 행은 삭제 대상이 아니다) — 열 개수는 그대로 1칸.
                    ⚠️ 버튼은 **첫 예수금 행에만** — 라이터(transferCashToPortfolio)가 계좌의 첫
                       예수금 행을 옮기므로, 여러 행이 있을 때 다른 행에 버튼을 두면 누른 행과
                       실제로 줄어드는 행이 갈린다. */}
                {onTransferCash && di === 0 ? (
                  <td className="p-0 align-middle bg-gray-800/50">
                    <div className="flex items-stretch justify-center h-full min-h-[36px]">
                      <button
                        onClick={() => onTransferCash()}
                        className="flex-1 flex items-center justify-center text-sky-400 hover:text-sky-100 hover:bg-sky-600/40 border-r border-gray-600/60 transition-colors"
                        title={isOverseas ? '달러 예수금을 다른 해외계좌로 이관' : '예수금을 다른 계좌로 이관 (해외계좌의 원화 예수금으로도 보낼 수 있습니다)'}
                      ><TransferIcon size={13} /></button>
                      <span className="flex-1 flex items-center justify-center" title="예수금 행은 삭제할 수 없습니다">🔒</span>
                    </div>
                  </td>
                ) : (
                  <td className="text-center py-2.5 bg-gray-800/50">🔒</td>
                )}
              </tr>
              {/* ── 원화 예수금 행 (해외계좌 전용) — 달러 예수금과 **따로** 표시한다 ──
                  환전 전 원화는 환율을 곱하지 않고 원화 그대로 총 평가액에 더하며, 달러 금액에는
                  환산해 넣지 않는다(환율이 움직여도 이 행의 값은 변하지 않는다). 투자원금에도 미반영.
                  ⚠️ 열 구성은 위 달러 예수금 행과 **완전히 같다**(라벨 colSpan + 금액 6칸 + 액션 1칸) —
                     칸 하나만 빠져도 그 행부터 표 정렬이 깨진다. 입력칸은 달러 예수금과 같은 자리(투자금액). */}
              {isOverseas && (
                <tr className="bg-gray-800/80 font-bold border-b border-gray-600">
                  <td className="p-0 border-r border-gray-600" style={{width:'10px',minWidth:'10px'}}></td>
                  {depositColSpan > 0 && (
                    <td
                      className="py-3 px-3 border-r border-gray-600 text-center text-amber-400 text-[14px] cursor-help"
                      colSpan={depositColSpan}
                      title={'환전 전 원화 잔액\n· 평가금액: 환율을 곱하지 않고 원화 그대로 총 평가액에 더합니다\n· 달러 금액·달러 수익률에는 넣지 않습니다(환율이 움직여도 이 값은 변하지 않습니다)\n· 달러 투자원금에는 반영되지 않습니다 (통합 대시보드에서는 원화 투자원금으로 집계합니다)\n· 입출금 내역의 ₩+ 버튼으로 원화 입금·출금을 기록합니다\n· 오른쪽 이관 아이콘으로 다른 계좌와 원화를 주고받습니다'}
                    >
                      <span className="tracking-[0.2em]">예수금 (KRW CASH)</span>
                    </td>
                  )}
                  {!H('investAmount') && (
                    <td className={`p-0 border-r border-gray-600 bg-amber-900/10 ${CELL_FOCUS}`}>
                      <input
                        type="text"
                        className="w-full h-full bg-transparent outline-none font-bold text-right text-amber-300 px-3 py-3 focus:bg-amber-900/30 transition-colors text-[14px] caret-amber-400"
                        value={numericVal(item.id, 'depositAmountKrw', formatNumber(item.depositAmountKrw))}
                        onFocus={numericFocus(item.id, 'depositAmountKrw', item.depositAmountKrw)}
                        onChange={e => numericChange(e.target.value)}
                        onBlur={numericBlur(item.id, 'depositAmountKrw')}
                        onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); }}
                        placeholder="0"
                        title="원화(₩) 금액을 입력하세요"
                      />
                    </td>
                  )}
                  {!H('investRatio') && (
                    <td className="py-3 px-3 border-r border-gray-600 text-amber-300/80 bg-blue-900/20 text-right">{formatPercent(ratioOf(krw, totals.totalInvest))}</td>
                  )}
                  {!H('evalAmount') && (
                    <td className="py-3 px-3 border-r border-gray-600 text-amber-200 font-bold text-right bg-yellow-900/20 text-[14px]">{formatCurrency(krw)}</td>
                  )}
                  {!H('evalRatio') && (
                    <td className="py-3 px-3 border-r border-gray-600 text-amber-400/80 bg-yellow-900/20 text-right">{formatPercent(ratioOf(krw, totals.totalEval))}</td>
                  )}
                  {!H('returnRate') && (
                    <td className="py-3 px-3 border-r border-gray-600 text-center text-gray-500">-</td>
                  )}
                  {!H('profit') && (
                    <td className="py-3 px-3 border-r border-gray-600 text-right text-gray-500">₩0</td>
                  )}
                  {/* 원화 예수금 이관(국내 계좌·다른 해외계좌의 원화 예수금으로) + 자물쇠 — 열 개수는 그대로 1칸.
                      onTransferCash('KRW')가 모달을 원화 모드로 연다(App cashTransferCurrency). */}
                  {onTransferCash ? (
                    <td className="p-0 align-middle bg-gray-800/50">
                      <div className="flex items-stretch justify-center h-full min-h-[36px]">
                        <button
                          onClick={() => onTransferCash('KRW')}
                          className="flex-1 flex items-center justify-center text-amber-300 hover:text-amber-100 hover:bg-amber-600/30 border-r border-gray-600/60 transition-colors"
                          title="원화 예수금을 다른 계좌로 이관 (국내 계좌 또는 다른 해외계좌의 원화 예수금)"
                        ><TransferIcon size={13} /></button>
                        <span className="flex-1 flex items-center justify-center" title="원화 예수금 행은 삭제할 수 없습니다(비우려면 0을 입력하세요)">🔒</span>
                      </div>
                    </td>
                  ) : (
                    <td className="text-center py-2.5 bg-gray-800/50" title="원화 예수금 행은 삭제할 수 없습니다(비우려면 0을 입력하세요)">🔒</td>
                  )}
                </tr>
              )}
              </React.Fragment>
              );
            })}
            {isRetirement && fundItems.map((item) => {
              const fStatus = stockFetchStatus?.[item.code];
              const isRefreshing = fStatus === 'loading';
              const assetClass = item.assetClass ?? 'S';
              const storedQty = cleanNum(item.quantity);
              const purchasePriceCalc = storedQty > 0 ? Math.round(cleanNum(item.investAmount) / storedQty) : 0;
              const hl = rowHighlightOf(markedPortfolioRows[item.id]);
              const rowMarkClass = hl ? '' : 'bg-indigo-950/30 hover:bg-indigo-900/20';
              const stickyMarkClass = hl ? '' : 'bg-indigo-950/60 group-hover:bg-indigo-900/30';
              return (
                <tr key={item.id} data-pt-row={item.id} className={`group transition-colors border-b border-indigo-800/30 ${rowMarkClass}`} style={hlRowStyle(hl)}>
                  {/* 하이라이트 띠 — 관심종목과 같은 규칙(누를 때마다 다른 색, 다시 누르면 해제) */}
                  <td className="p-0 border-r border-gray-600 relative" style={{width:'10px',minWidth:'10px'}}>
                    {hlStrip(item.id, hl)}
                  </td>
                  {/* 구분: FUND 링크 + S/D 텍스트 토글 */}
                  {!H('category') && (
                    <td className={`p-0 border-r border-gray-600 ${CELL_FOCUS}`}>
                      <div className="flex flex-row h-full items-stretch">
                        {isUserCatView ? (
                          <UserCategoryCell item={item} fallback={item.category || 'FUND'} list={userCats} shared={sharedUserCats} rowIds={userCatRowIds} onUpdate={onUpdate} />
                        ) : (
                        <a href={item.code?.startsWith('MA:') ? 'https://investments.miraeasset.com' : 'https://www.funetf.co.kr/'} target="_blank" rel="noopener noreferrer"
                           className="flex-1 py-3 px-1 text-center text-xs font-bold text-indigo-300 hover:text-indigo-100 hover:underline transition-colors"
                           title={item.code?.startsWith('MA:') ? '미래에셋자산운용' : 'funetf'}>
                          {item.code?.startsWith('MA:') ? 'MIRAE' : 'FUND'}
                        </a>
                        )}
                        {showAssetClass && (
                          <>
                            <div className="w-px bg-gray-600/60 self-stretch" />
                            <span
                              className={`w-5 shrink-0 flex items-center justify-center text-[10px] font-bold cursor-pointer select-none transition-colors ${assetClass === 'D' ? 'text-red-400 hover:text-red-300' : 'text-emerald-400 hover:text-emerald-300'}`}
                              onClick={() => onUpdate(item.id, 'assetClass', assetClass === 'D' ? 'S' : 'D')}
                              title={`클릭: ${assetClass === 'D' ? '안전(S)' : '위험(D)'}으로 변경`}
                            >{assetClass}</span>
                          </>
                        )}
                      </div>
                    </td>
                  )}
                  {/* 종목명 */}
                  {!H('name') && (
                    <td className={`p-0 border-r border-gray-600 sticky left-0 z-10 ${stickyMarkClass} [box-shadow:2px_0_6px_rgba(0,0,0,0.6)] ${CELL_FOCUS}`} style={hlStickyStyle(hl)}>
                      <div className="flex items-center gap-1 px-1">
                        <input type="text" data-col="name" className={`${inp} text-center flex-1 px-2 text-indigo-200 caret-blue-400`} value={item.name} placeholder="펀드명" onFocus={e => e.target.select()} onChange={e => onUpdate(item.id, 'name', e.target.value)} onKeyDown={e => handleTableKeyDown(e, 'name')} />
                        {fStatus === 'success' && <span className="w-2 h-2 rounded-full bg-green-400 shrink-0" title="갱신 완료" />}
                        {fStatus === 'fail' && <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" title="갱신 실패" />}
                        {fStatus === 'loading' && <RefreshCw size={10} className="animate-spin text-yellow-400 shrink-0" title="갱신 중..." />}
                      </div>
                    </td>
                  )}
                  {/* 코드 */}
                  {!H('code') && (
                    <td className={`p-0 border-r border-gray-600 ${CELL_FOCUS}`}>
                      <input type="text" data-col="code" className={`${inp} text-center text-indigo-400 text-[11px] font-mono caret-blue-400`} value={item.code} placeholder="K55301DW8222" onFocus={e => e.target.select()} onChange={e => onUpdate(item.id, 'code', e.target.value)} onBlur={e => onBlur(item.id, e.target.value)} onKeyDown={e => handleTableKeyDown(e, 'code')} />
                    </td>
                  )}
                  {/* 등락률 / 등락액 */}
                  {!H('changeRate') && (
                    <td className={`p-0 border-r border-gray-600 align-middle ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>
                      {(() => {
                        const isMirae = item.code?.startsWith('MA:');
                        const changeVal = item.changeRate ?? 0;
                        const display = formatChangeRate(changeVal);
                        const url = isMirae
                          ? `https://investments.miraeasset.com/magi/fund/view.do?fundGb=2&fundCd=${item.code.replace('MA:', '')}`
                          : `https://www.funetf.co.kr/product/fund/view/${item.code}`;
                        const linkTitle = isMirae ? '미래에셋에서 상세보기' : 'funetf에서 상세보기';
                        return (
                          <div className={`w-full h-full py-3 px-3 flex items-center justify-center font-bold text-[13px] cursor-pointer hover:bg-indigo-900/30 transition-colors ${changeVal > 0 ? 'text-red-400' : changeVal < 0 ? 'text-blue-400' : 'text-gray-500'}`}
                               onClick={() => item.code && window.open(url, '_blank')}
                               title={item.code ? linkTitle : ''}>
                            {display}
                          </div>
                        );
                      })()}
                    </td>
                  )}
                  {/* 현재가(기준가) */}
                  {!H('currentPrice') && (
                    <td className={`p-0 border-r border-gray-600 ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>
                      <div className={`w-full h-full py-3 px-3 text-right text-indigo-200 font-bold cursor-pointer hover:bg-indigo-900/30 transition-colors flex items-center justify-end gap-1 ${isRefreshing ? 'animate-pulse' : ''}`}
                           onClick={() => item.code && onSingleRefresh(item.id, item.code)}
                           title={item.code ? '클릭하여 기준가 새로고침' : '펀드코드를 먼저 입력하세요'}>
                        {isRefreshing && <RefreshCw size={11} className="text-indigo-400 animate-spin shrink-0" />}
                        <span>{formatFundPrice(item.currentPrice)}</span>
                      </div>
                    </td>
                  )}
                  {/* 구매단가 - 자동계산 */}
                  {!H('purchasePrice') && (
                    <td className={`${td} text-right text-gray-400 ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>
                      {purchasePriceCalc > 0 ? formatNumber(purchasePriceCalc) : <span className="text-gray-600">-</span>}
                    </td>
                  )}
                  {/* 보유수량 */}
                  {!H('quantity') && (
                    <td className={`${td} text-center bg-blue-900/10 ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>
                      {storedQty > 0
                        ? <span className="text-indigo-300 font-bold">{formatNumber(Math.round(storedQty))}</span>
                        : <span className="text-orange-400 text-[11px] cursor-pointer hover:text-orange-300" onClick={() => { setFundModal({ id: item.id, currentPrice: cleanNum(item.currentPrice), currentQty: 0, currentInvest: 0 }); setModalAddInvest(''); setModalEvalAfter(''); }} title="클릭하여 수량 설정">미설정</span>
                      }
                    </td>
                  )}
                  {/* 투자금액 */}
                  {!H('investAmount') && (
                    <td className={`p-0 border-r border-gray-600 bg-blue-900/10 ${CELL_FOCUS}`}>
                      <input type="text" data-col="investAmount" className={`${inp} text-right text-blue-200 px-3 caret-blue-400`} value={numericVal(item.id, 'investAmount', formatNumber(item.investAmount))} onFocus={numericFocus(item.id, 'investAmount', item.investAmount)} onChange={e => numericChange(e.target.value)} onBlur={numericBlur(item.id, 'investAmount')} onKeyDown={e => handleTableKeyDown(e, 'investAmount')} />
                    </td>
                  )}
                  {/* 비중(투자) */}
                  {!H('investRatio') && (
                    <td className={`${td} text-blue-300 bg-blue-900/10 text-center ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>{formatPercent(item.investRatio)}</td>
                  )}
                  {/* 평가금액 */}
                  {!H('evalAmount') && (
                    <td className={`${td} text-white font-bold text-right bg-yellow-900/20 ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>{formatCurrency(item.evalAmount)}</td>
                  )}
                  {/* 비중(평가) */}
                  {!H('evalRatio') && (
                    <td className={`${td} text-yellow-600 bg-yellow-900/10 text-center ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>{formatPercent(item.evalRatio)}</td>
                  )}
                  {/* 수익률 */}
                  {!H('returnRate') && (
                    <td className={`${td} text-center font-bold ${item.returnRate > 0 ? 'text-red-400' : 'text-blue-400'} ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>{formatPercent(item.returnRate)}</td>
                  )}
                  {/* 차익 */}
                  {!H('profit') && (
                    <td className={`${td} font-bold text-right ${item.profit > 0 ? 'text-red-400' : 'text-blue-400'} ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>{formatCurrency(item.profit)}</td>
                  )}
                  <td className="p-0 align-middle">
                    <div className="flex items-stretch justify-center h-full min-h-[36px]">
                      <button
                        onClick={() => { setFundModal({ id: item.id, currentPrice: cleanNum(item.currentPrice), currentQty: storedQty, currentInvest: cleanNum(item.investAmount) }); setModalAddInvest(''); setModalEvalAfter(''); }}
                        className="flex-1 flex items-center justify-center text-indigo-400 hover:text-indigo-100 hover:bg-indigo-600/40 border-r border-gray-600/60 transition-colors"
                        title="매수/적립 수량 계산"
                      ><Plus size={14} /></button>
                      <button
                        onClick={() => onDelete(item.id)}
                        className="flex-1 flex items-center justify-center text-gray-500 hover:text-red-200 hover:bg-red-600/40 transition-colors"
                        title="펀드 삭제"
                      ><Trash2 size={13} /></button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {isRetirement && (
              <tr className="border-b border-indigo-800/20 bg-indigo-950/10">
                <td colSpan={totalColCount} className="py-1.5 text-center">
                  <button onClick={onAddFund} className="text-indigo-500 hover:text-indigo-300 text-xs flex items-center gap-1 mx-auto transition-colors px-3 py-1 rounded hover:bg-indigo-900/30">
                    <Plus size={12} /> 펀드 추가
                  </button>
                </td>
              </tr>
            )}
            {/* ── 예적금(savings) 행 — 퇴직연금(dc-irp) 전용 ── */}
            {showSavings && savingsItems.map((item) => {
              const assetClass = item.assetClass ?? 'S';
              const hl = rowHighlightOf(markedPortfolioRows[item.id]);
              const rowMarkClass = hl ? '' : 'bg-emerald-950/20 hover:bg-emerald-900/20';
              const stickyMarkClass = hl ? '' : 'bg-emerald-950/50 group-hover:bg-emerald-900/30';
              const investAmt = cleanNum(item.investAmount);
              const periodLabel = formatSavingsPeriod(item.startDate, item.endDate);
              const maturityAmt = savingsMaturity(item);
              return (
                <tr key={item.id} data-pt-row={item.id} className={`group transition-colors border-b border-emerald-800/30 ${rowMarkClass}`} style={hlRowStyle(hl)}>
                  {/* 하이라이트 띠 — 관심종목과 같은 규칙(누를 때마다 다른 색, 다시 누르면 해제) */}
                  <td className="p-0 border-r border-gray-600 relative" style={{width:'10px',minWidth:'10px'}}>
                    {hlStrip(item.id, hl)}
                  </td>
                  {/* 구분: 예적금 배지 + S/D 토글 */}
                  {!H('category') && (
                    <td className={`p-0 border-r border-gray-600 ${CELL_FOCUS}`}>
                      <div className="flex flex-row h-full items-stretch">
                        {isUserCatView
                          ? <UserCategoryCell item={item} fallback={item.category || '예적금'} list={userCats} shared={sharedUserCats} rowIds={userCatRowIds} onUpdate={onUpdate} />
                          : <span className="flex-1 py-3 px-1 text-center text-xs font-bold text-emerald-300">예적금</span>}
                        {showAssetClass && (
                          <>
                            <div className="w-px bg-gray-600/60 self-stretch" />
                            <span
                              className={`w-5 shrink-0 flex items-center justify-center text-[10px] font-bold cursor-pointer select-none transition-colors ${assetClass === 'D' ? 'text-red-400 hover:text-red-300' : 'text-emerald-400 hover:text-emerald-300'}`}
                              onClick={() => onUpdateSavingsField(item.id, 'assetClass', assetClass === 'D' ? 'S' : 'D')}
                              title={`클릭: ${assetClass === 'D' ? '안전(S)' : '위험(D)'}으로 변경`}
                            >{assetClass}</span>
                          </>
                        )}
                      </div>
                    </td>
                  )}
                  {/* 종목명 */}
                  {!H('name') && (
                    <td className={`p-0 border-r border-gray-600 sticky left-0 z-10 ${stickyMarkClass} [box-shadow:2px_0_6px_rgba(0,0,0,0.6)] ${CELL_FOCUS}`} style={hlStickyStyle(hl)}>
                      <input type="text" className={`${inp} text-center w-full px-2 text-emerald-200 caret-blue-400`} value={item.name} placeholder="예적금명" onFocus={e => e.target.select()} onChange={e => onUpdateSavingsField(item.id, 'name', e.target.value)} />
                    </td>
                  )}
                  {/* 코드 칸 → 연이율 */}
                  {!H('code') && (
                    <td className={`p-0 border-r border-gray-600 ${CELL_FOCUS}`}>
                      <div className="flex items-center justify-center gap-0.5 px-1">
                        <span className="text-emerald-400 text-[11px]">연</span>
                        <input type="text" inputMode="decimal" className={`${inp} text-right text-emerald-300 text-[12px] w-[40px] caret-blue-400`} value={item.annualRate ? String(item.annualRate) : ''} placeholder="0" onFocus={e => e.target.select()} onChange={e => { const v = e.target.value; if (v === '' || /^[0-9]*\.?[0-9]*$/.test(v)) onUpdateSavingsField(item.id, 'annualRate', v); }} />
                        <span className="text-emerald-400 text-[11px]">%</span>
                      </div>
                    </td>
                  )}
                  {/* 등락률 칸 → 연이율 1일 환산 */}
                  {!H('changeRate') && (
                    <td className={`${td} text-center font-bold text-red-400 ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav} title="연이율 1일 환산 수익률">
                      {formatSavingsDailyRate(item.annualRate)}
                    </td>
                  )}
                  {/* 현재가 칸 → 투자기간 (달력) */}
                  {!H('currentPrice') && (
                    <td className="p-0 border-r border-gray-600">
                      <div className="flex flex-col items-center justify-center gap-0.5 py-2 px-1.5 min-w-[120px]">
                        <span className="text-emerald-200 text-[11px] font-bold text-center leading-tight">
                          {periodLabel || <span className="text-gray-600">기간 미설정</span>}
                        </span>
                        <div className="flex items-center gap-1.5 text-[10px]">
                          <CustomDatePicker value={item.startDate} onChange={v => onUpdateSavingsField(item.id, 'startDate', v)}
                            trigger={<button className="flex items-center gap-0.5 text-gray-400 hover:text-emerald-300 transition-colors" title="시작일 선택"><Calendar size={11} />{!item.startDate && '시작'}</button>} />
                          <span className="text-gray-600">~</span>
                          <CustomDatePicker value={item.endDate} onChange={v => onUpdateSavingsField(item.id, 'endDate', v)} align="right"
                            trigger={<button className="flex items-center gap-0.5 text-gray-400 hover:text-emerald-300 transition-colors" title="종료일 선택"><Calendar size={11} />{!item.endDate && '종료'}</button>} />
                        </div>
                      </div>
                    </td>
                  )}
                  {/* 구매단가 칸 → 미사용 */}
                  {!H('purchasePrice') && (
                    <td className={`${td} text-center text-gray-600 ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>-</td>
                  )}
                  {/* 보유수량 칸 → 미사용 */}
                  {!H('quantity') && (
                    <td className={`${td} text-center text-gray-600 bg-blue-900/10 ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>-</td>
                  )}
                  {/* 투자금액 → 적립 모달 */}
                  {!H('investAmount') && (
                    <td className={`${td} bg-blue-900/10 text-right ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>
                      {investAmt > 0
                        ? <button className="text-blue-200 font-bold hover:text-blue-100 hover:underline" onClick={() => openSavingsModal(item)} title="클릭하여 적립 내역 관리">{formatCurrency(investAmt)}</button>
                        : <span className="text-orange-400 text-[11px] cursor-pointer hover:text-orange-300" onClick={() => openSavingsModal(item)} title="클릭하여 적립 입력">미설정</span>}
                    </td>
                  )}
                  {/* 투자비중 */}
                  {!H('investRatio') && (
                    <td className={`${td} text-blue-300 bg-blue-900/10 text-center ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>{formatPercent(item.investRatio)}</td>
                  )}
                  {/* 평가금액 (+ 만기금액 작은 글씨) */}
                  {!H('evalAmount') && (
                    <td className={`${td} text-right bg-yellow-900/20 ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav} title={maturityAmt > 0 ? `만기금액 ${formatCurrency(maturityAmt)}` : undefined}>
                      <div className="leading-tight">
                        <div className="text-white font-bold">{formatCurrency(item.evalAmount)}</div>
                        {maturityAmt > 0 && (
                          <div className="text-[10px] text-emerald-400/70 font-normal mt-0.5">만기 {formatCurrency(maturityAmt)}</div>
                        )}
                      </div>
                    </td>
                  )}
                  {/* 평가비중 */}
                  {!H('evalRatio') && (
                    <td className={`${td} text-yellow-600 bg-yellow-900/10 text-center ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>{formatPercent(item.evalRatio)}</td>
                  )}
                  {/* 수익률 */}
                  {!H('returnRate') && (
                    <td className={`${td} text-center font-bold ${item.returnRate > 0 ? 'text-red-400' : item.returnRate < 0 ? 'text-blue-400' : 'text-gray-500'} ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>{formatPercent(item.returnRate)}</td>
                  )}
                  {/* 차익 */}
                  {!H('profit') && (
                    <td className={`${td} font-bold text-right ${item.profit > 0 ? 'text-red-400' : item.profit < 0 ? 'text-blue-400' : 'text-gray-500'} ${RO_FOCUS}`} tabIndex={0} onKeyDown={handleReadonlyCellNav}>{formatCurrency(item.profit)}</td>
                  )}
                  {/* 액션: 적립 + 삭제 */}
                  <td className="p-0 align-middle">
                    <div className="flex items-stretch justify-center h-full min-h-[36px]">
                      <button
                        onClick={() => openSavingsModal(item)}
                        className="flex-1 flex items-center justify-center text-emerald-400 hover:text-emerald-100 hover:bg-emerald-600/40 border-r border-gray-600/60 transition-colors"
                        title="적립 입금"
                      ><Plus size={14} /></button>
                      <button
                        onClick={() => onDelete(item.id)}
                        className="flex-1 flex items-center justify-center text-gray-500 hover:text-red-200 hover:bg-red-600/40 transition-colors"
                        title="예적금 삭제"
                      ><Trash2 size={13} /></button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {showSavings && (
              <tr className="border-b border-emerald-800/20 bg-emerald-950/10">
                <td colSpan={totalColCount} className="py-1.5 text-center">
                  <button onClick={onAddSavings} className="text-emerald-500 hover:text-emerald-300 text-xs flex items-center gap-1 mx-auto transition-colors px-3 py-1 rounded hover:bg-emerald-900/30">
                    <Plus size={12} /> 예적금 추가
                  </button>
                </td>
              </tr>
            )}
          </tbody>
          <tfoot className="bg-[#1e293b] font-bold border-t-2 border-gray-500">
            {showRetirementStats && retirementStats && (
              <tr className="border-b border-amber-600/30 bg-amber-950/20">
                <td colSpan={totalColCount} className="py-2.5 px-4">
                  <div className="flex items-center gap-4 flex-wrap">
                    <span className="text-amber-400 font-bold text-xs tracking-wide">퇴직연금 자산 비율</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-red-400 font-bold text-xs">위험 D</span>
                      <span className={`font-bold text-sm ${Math.abs(retirementStats.dRatio - 70) <= 5 ? 'text-red-400' : 'text-red-300'}`}>
                        {retirementStats.dRatio.toFixed(1)}%
                      </span>
                      <span className="text-gray-600 text-[11px]">(목표 70%)</span>
                      {Math.abs(retirementStats.dRatio - 70) > 5 && (
                        <span className="text-orange-400 text-[11px]">
                          {retirementStats.dRatio > 70 ? `+${(retirementStats.dRatio - 70).toFixed(1)}%` : `${(retirementStats.dRatio - 70).toFixed(1)}%`}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-emerald-400 font-bold text-xs">안전 S</span>
                      <span className={`font-bold text-sm ${Math.abs(retirementStats.sRatio - 30) <= 5 ? 'text-emerald-400' : 'text-emerald-300'}`}>
                        {retirementStats.sRatio.toFixed(1)}%
                      </span>
                      <span className="text-gray-600 text-[11px]">(목표 30%)</span>
                    </div>
                    <div className="flex-1 flex items-center gap-1 min-w-[120px]">
                      <div className="flex-1 h-2.5 bg-gray-700 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${Math.min(retirementStats.dRatio, 100)}%`,
                            background: Math.abs(retirementStats.dRatio - 70) <= 5
                              ? 'linear-gradient(90deg, #ef4444 0%, #f97316 100%)'
                              : 'linear-gradient(90deg, #dc2626 0%, #ea580c 100%)',
                          }}
                        />
                      </div>
                      <span className="text-[10px] text-gray-500 shrink-0">D70/S30</span>
                    </div>
                  </div>
                </td>
              </tr>
            )}
            <tr>
              <td className="p-0 border-r border-gray-600" style={{width:'10px',minWidth:'10px'}}></td>
              {depositColSpan > 0 && (
                <td colSpan={depositColSpan} className="py-3 text-center border-r border-gray-600 uppercase tracking-widest text-gray-500">Total Calculation</td>
              )}
              {!H('investAmount') && (
                <td className="py-3 px-2 text-blue-200 bg-blue-900/10 border-r border-gray-600">{isOverseas ? fmtSplitTotal(totals.totalInvest) : formatCurrency(totals.totalInvest)}</td>
              )}
              {!H('investRatio') && (
                <td className="py-3 text-center text-gray-400 bg-blue-900/10 border-r border-gray-600">100%</td>
              )}
              {!H('evalAmount') && (
                <td className="py-3 px-2 text-white bg-yellow-900/10 border-r border-gray-600">{isOverseas ? fmtSplitTotal(totals.totalEval) : formatCurrency(totals.totalEval)}</td>
              )}
              {!H('evalRatio') && (
                <td className="py-3 text-center text-yellow-500 bg-yellow-900/10 border-r border-gray-600">100%</td>
              )}
              {!H('returnRate') && (
                <td className={`py-3 text-center border-r border-gray-600 ${totals.totalProfit >= 0 ? 'text-red-400' : 'text-blue-400'}`}>{formatPercent(totals.totalInvest > 0 ? totals.totalProfit / totals.totalInvest * 100 : 0)}</td>
              )}
              {!H('profit') && (
                <td className={`py-3 px-2 border-r border-gray-600 ${totals.totalProfit >= 0 ? 'text-red-400' : 'text-blue-400'}`}>{isOverseas ? fmtDual(totals.totalProfit) : formatCurrency(totals.totalProfit)}</td>
              )}
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
    </>
  );
};

export default PortfolioTable;
