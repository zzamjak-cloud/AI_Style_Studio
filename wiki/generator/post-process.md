# 후처리 (배경 제거 · SVG · 시트 분할·아틀라스)

생성 결과 미리보기의 요술봉 버튼으로 여는 모달. 배경 제거 결과가 SVG·시트 탭의 입력이 된다. **원본·히스토리는 바꾸지 않고** 세션 폴더(`~/Downloads/AI_Gen/{세션}/`)에 새 파일로만 저장한다. `ImageGeneratorPanel`을 쓰는 세션에서 뜬다(타일맵 제외, 채팅·컨셉은 별도 패널이라 없음).

## 관련 파일

- `src/components/generator/PostProcessModal.tsx` — 모달 UI. 진입 버튼은 `GeneratorPreview.tsx`
- `src/lib/services/postProcessService.ts` — Tauri 호출·파일 저장
- `src/lib/imageTools/colorKey.ts` — 단색 배경 제거 (순수 함수)
- `src/lib/imageTools/spriteSheet.ts` — 시트 분할·아틀라스 (순수 함수, `splitSheet`·`crop`은 MCP와 공용)
- `src-tauri/src/bg_removal/` — AI 배경 제거 (ONNX). `runtime.rs`(다운로드·세션)·`models.rs`(카탈로그)·`matte.rs`(합성)
- `src-tauri/src/vectorize.rs` — SVG 변환 (vtracer)
- 테스트: `mcp/test/imageTools.test.ts`, `cargo test bg_removal`·`vectorize` (실제 모델 추론은 `#[ignore]`, 실행법은 테스트 주석)

## 배경 제거 — 단색과 AI는 용도가 다르다

| 방식 | 맞는 이미지 | 약점 |
|------|------------|------|
| 단색 | 캐릭터·아이콘·로고·픽셀아트 (순백 배경을 요구하는 세션의 기본값) | 풍경·그라데이션 배경 |
| AI | 일러스트·장면 | 흰 배경에서 피사체의 흰 부분(가면·모자)까지 지운다. 여러 캐릭터 시트에 anime 모델을 쓰면 대부분 사라진다 |

- 단색: 테두리 최빈색을 배경색으로 추정 → 가장자리에서 플러드 필 → 경계 2px에서 섞인 배경색을 분리해 알파 복원. 픽셀아트는 `hardEdge`로 반투명을 만들지 않는다.
- AI: QuickFolder의 `background_ai`를 옮겼다. 런타임·모델은 번들하지 않고 처음 쓸 때 받아 sha256을 검증한다.
- **모델 폴더는 QuickFolder와 공유한다** (`dirs::data_dir()/QuickFolder Widget/ai_bg/`). 임시 파일명에 PID를 붙여 두 앱이 동시에 받아도 겹치지 않는다.
- `ort`의 `api-31` feature와 `runtime.rs`의 `ORT_VERSION`(1.31)은 같이 올려야 한다. 런타임이 더 낮으면 로드를 거부한다.
- macOS는 `src-tauri/entitlements.plist`의 `disable-library-validation`이 있어야 내려받은 dylib를 로드한다. Intel Mac은 ONNX Runtime 배포본이 없어 AI 방식을 지원하지 않는다.
- 속도(실측, Apple Silicon·1024px): 단색 약 0.1초, AI 첫 추론 약 12초(모델 로드 포함), 같은 이미지 재실행 약 0.1초(마스크 캐시).

## SVG 변환

- 색 수를 정하면 앱의 k-means(`pixelart/palette.ts`)로 팔레트를 만들어 Rust에 넘긴다. **vtracer의 `max_colors`를 쓰지 말 것** — 흔한 색 위주로 골라 주황 로고가 회색이 됐다.
- 추적 **전에** 픽셀을 팔레트로 맞춘다. 추적 뒤에 색만 바꾸면 도형 수가 줄지 않는다(실측 7,640개 → 3,471개).
- 반투명 픽셀은 이진화한다. 그대로 넘기면 경계에 색 띠가 생긴다.
- vtracer는 `viewBox`를 쓰지 않아 `vectorize.rs`가 붙인다.
- npm `@visioncortex/vtracer`는 Node 전용 빌드라 웹뷰에서 못 쓴다.

## 시트 분할·아틀라스

- **균등 분할만 쓰면 스프라이트가 잘린다.** 모델이 칸을 지키지 않아 실제 4x4 시트에서 16칸 중 14칸이 잘렸다. 투명 배경이면 `splitSheetBySprite`가 이어진 덩어리를 통째로 한 칸에 배정한다.
- 넘친 만큼 **모든 셀을 같은 크기로** 넓혀 칸 안의 상대 위치를 유지한다(애니메이션 프레임이 흔들리지 않게).
- 작은 덩어리(이펙트·파편)는 가장 가까운 몸통의 칸으로 간다. 이웃과 붙은 덩어리(셀의 1.7배 초과)는 칸 경계로 자른다.
- 불투명 이미지는 덩어리를 나눌 수 없어 균등 분할로 동작한다.
- 아틀라스는 투명 여백을 잘라 모은 `atlas.png`와 TexturePacker "JSON Hash" 형식 `atlas.json`이다. 원래 셀 안의 위치는 `spriteSourceSize`에 남는다.
- MCP의 `split_grid`는 여전히 균등 분할이다.
