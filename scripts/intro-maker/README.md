# 인트로 만들기(돈의 역사 숏츠, 2026-11-30)

로딩 인트로 영상(public/intro)을 만드는 도구 — 앱 빌드와 무관(사이트에 배포되지 않는다).

- `stage.html` + `engine.js`(시간 t의 순수 함수로 화면을 그림) + `scenes.js`(시안 A 숏츠 다큐 · B 팝 스티커 · C 레트로 타임머신)
- `tools/render.js` — Playwright 크로미움으로 1080×1920 한 프레임씩 찍어 ffmpeg로(장면 전환 = 음악 박자)
- `tools/synth.py` — 배경 음악·효과음을 직접 합성(샘플·외부 음원 없음 → 저작권 문제 없음)
- `tools/build_draft.sh <A|B|C>` — 영상 + 음악(효과음 큐) → `out/draft_<S>.mp4`(720×1280, −22.3 LUFS = 기존 인트로와 같은 크기)
- `tools/build_full.sh` — A안 전체본(`AF`, 47초 13장면) → `out/nominfi-intro-money-v1.mp4`(1080×1920 · CRF 26 · −22.3 LUFS · faststart) → `public/intro/`에 복사
- `series.js` + `tools/build_series.sh <P1|P2|P3>` — 돈의 역사 3부작 시안(1부 조개→금 · 2부 달러 기축통화·페트로달러 · 3부 비트코인·디지털 위안·브릭스) → `out/series_<P>.mp4`
- `tools/build_full_series.sh <S1|S2|S3>` — 3부작 전체본(사용자 확정 2026-11-30) → `out/nominfi-intro-money-p<N>.mp4` → `public/intro/`
- `./fonts.sh` — 글꼴 받기(저장소에 넣지 않음) · 사진은 `dl/`(출처는 CREDITS.md)

```
./fonts.sh && tools/build_draft.sh A     # 시안
./fonts.sh && tools/build_full.sh         # 전체본(사용자 선택 2026-11-30: A안)
```
