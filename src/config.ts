export const UI_CONFIG = {
  VERSION: "v3.3.0 Professional (Modular)",
  COLORS: {
    CHART_PALETTE: ['#3B82F6', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899', '#06B6D4', '#A3E635', '#64748B'],
    CATEGORIES: {
      '주식': 'text-blue-400', '주식-a': 'text-purple-400', '금': 'text-yellow-400',
      '채권': 'text-green-400', '현금': 'text-gray-300', '리츠': 'text-orange-400',
      '배당주식': 'text-pink-400', '예수금': 'text-gray-400'
    },
    CATEGORY_HEX_COLORS: {
      '주식': '#60A5FA',
      '주식-a': '#C084FC',
      '금': '#FACC15',
      '채권': '#4ADE80',
      '현금': '#D1D5DB',
      '리츠': '#FB923C',
      '배당주식': '#F472B6',
      '예수금': '#9CA3AF',
      'FUND': '#818CF8',
      '예적금': '#2DD4BF',
      '미지정': '#64748B',
    } as Record<string, string>,
  },
  DEFAULT_LINKS: [
    { name: "네이버 증권", url: "https://m.stock.naver.com/marketindex/home/metals" },
    { name: "ETFCHECK", url: "https://www.etfcheck.co.kr/mobile/main" },
    { name: "트레이딩 이코노미", url: "https://tradingeconomics.com" },
  ],
  OVERSEAS_DEFAULT_LINKS: [
    { name: "네이버 증권", url: "https://m.stock.naver.com/worldstock/home" },
    { name: "ETFCHEC", url: "https://www.etfcheck.co.kr/mobile/main" },
    { name: "yahoo", url: "https://finance.yahoo.com" },
  ],
  DEFAULTS: { HISTORY_LIMIT: 5, DEPOSIT_LIMIT: 5, PRINCIPAL: 80000000 }
};

// ── Google Drive 연동 ──
// Google Cloud Console에서 발급한 OAuth 2.0 클라이언트 ID를 입력하세요.
// https://console.cloud.google.com → API 및 서비스 → 사용자 인증 정보 → OAuth 2.0 클라이언트 ID
export const GOOGLE_CLIENT_ID = '972766008827-am47e7998m6o299d15gkul2p2r5btkff.apps.googleusercontent.com';

// ── 사용자 승인 시스템 ──
export const ADMIN_EMAIL = 'arui114501@gmail.com';
export const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbyfIO3_P3012idLq6Gms9vASO1c-LMD4bbWykL-ns4XFKEBMK_UGHuxBsX1e7f4hr3L1A/exec';
export const APPROVED_SHEET_ID = '1Fy_LEhXkSNkv1lIihKdoFWu6mopEM00EdpadmTXGeds';
export const APPROVED_SHEET_NAME = 'approved_users';

// ── 여러 기기 동시 사용 스위치 — 'off' | 'shadow' | 'admin' | 'all' (src/syncSwitch.ts) ──
// all = 모든 사용자가 새 저장·받기 길 · 「한 기기」 로그아웃 없음(④) · 내리면(admin·shadow·off) 옛 방식 탭은 다시 한 기기 규칙
export const SYNC_MODE = 'all';
// ③ 보기 상태를 기기마다 — 새 길(engine) 탭에서만 · false면 ② 그대로(src/viewStore.ts)
export const SYNC_VIEW_LOCAL = true;
// 관리자 접속 탭도 새 길로(SYNC_MODE가 all일 때만) — 안전 파일은 관리자 본인 폴더에 · false면 관리자 접속 탭만 옛 방식(src/syncAdminView.ts)
export const SYNC_ADMIN_VIEW = true;
