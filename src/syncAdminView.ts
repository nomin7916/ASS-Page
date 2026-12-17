// 여러 기기 동시 사용 — 관리자 접속 탭의 Drive 길(연결 `createSyncLink`의 drive 자리에 끼운다)
// 사용자 폴더: 이미 있는 STATE·VERSION만 고쳐 쓴다 — 새 파일을 만들지 않는다(관리자 토큰으로 만든 파일은 관리자 소유라 사용자 앱이 읽지 못할 수 있고, 그러면 그 사용자의 저장이 막힌다)
// 안전 파일(sync_origin_state · sync_keep_N · sync_log): 관리자 본인 폴더에, 누구 것인지 이름에 붙여서
// Drive 읽기·쓰기는 밖에서 넣는다 · 지우는 동작 없음 (⚠️ import 0 — verify:sync-link #AV · verify:sync-shadow #G17h · 명세 「다기기_동시사용_설계_2026-12.md」 §5 ④-2)
type Sig = { id: string; [k: string]: any };
type FolderIo = {
  stat: (name: string, id: string) => Promise<Sig | null>;
  text: (id: string) => Promise<string>;
  save: (name: string, data: any, id: string) => Promise<Sig>;
};

export const ADMIN_SAFE_PREFIX = 'sync_admin_';

export function adminSafeName(email: string, name: string): string {
  const who = String(email || '').trim().toLowerCase().replace(/[^a-z0-9._@-]/g, '_');
  const file = String(name || '').trim();
  return who && file ? `${ADMIN_SAFE_PREFIX}${who}_${file}` : '';
}

export function adminViewDrive(o: {
  stateName: string;
  email: string;
  userFolder: string;
  at: (folder: string) => FolderIo;
  sideFolder: () => Promise<string>;
  patchVersion: (at: number) => Promise<any>;
}) {
  const user = o.at(o.userFolder);
  let sideP: Promise<FolderIo> | null = null;
  const side = () => sideP || (sideP = o.sideFolder().then((id) => {
    if (!id || id === o.userFolder) throw new Error('[Drive] 관리자 접속 — 관리자 폴더를 찾지 못함');
    return o.at(id);
  }).catch((e) => { sideP = null; throw e; }));
  const sideName = (name: string) => {
    const n = adminSafeName(o.email, name);
    if (!n) throw new Error('[Drive] 관리자 접속 — 안전 파일 이름을 만들지 못함');
    return n;
  };
  return {
    stat: async (name: string, id: string) => (name === o.stateName ? user.stat(name, id) : (await side()).stat(sideName(name), id)),
    text: (id: string) => user.text(id),
    save: async (name: string, data: any, id: string) => {
      if (name !== o.stateName) return (await side()).save(sideName(name), data, id);
      const fid = id || ((await user.stat(name, '')) || { id: '' }).id;
      if (!fid) throw new Error('[Drive] 관리자 접속 — 사용자 폴더에 새 파일을 만들지 않음');
      return user.save(name, data, fid);
    },
    saveVersion: async (at: number) => { await o.patchVersion(at); },
    warm: () => { side().catch(() => {}); },
  };
}
