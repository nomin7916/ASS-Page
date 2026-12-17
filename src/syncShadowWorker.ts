// 여러 기기 동시 사용 ②-b 첫 배포 — 그림자 실행 작업자(화면과 따로 도는 계산 · 값은 밖으로 내보내지 않는다 — 줄 조각만)
import { shadowStep, safeMsg } from './syncShadow.ts';

const mem = { prev: null as any };
const scope: any = self;
scope.onmessage = (ev: MessageEvent) => {
  const m: any = ev.data || {};
  try {
    scope.postMessage({ id: m.id, ok: true, part: shadowStep(mem, m) });
  } catch (e) {
    scope.postMessage({ id: m.id, ok: false, err: safeMsg(e) });
  }
};
