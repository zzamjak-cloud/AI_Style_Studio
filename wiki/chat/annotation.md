# 이미지 어노테이션 (부분 편집)

AI 이미지 위에 **색으로 영역을 칠하고 색상별 지시문을 입력**해 부분 편집을 요청하는 기능. 채팅과 생성 화면(미리보기의 연필 버튼)이 같은 모달(`ImageAnnotator`, Konva)과 같은 요청 조립(`partialEditService`)을 쓴다. 생성 화면은 편집할 때마다 이력 트리에 버전을 남긴다 → [generator/history.md](../generator/history.md).

## 전달 방식 — 모델과 키에 따라 갈린다

판정은 `buildPartialEdit()` 한 곳에서만 한다. 마스크는 **OpenAI 직접 키로 GPT Image를 부를 때만** 쓸 수 있다(`usesOpenAIDirect`). OpenRouter에는 mask 필드가 없고(2026-09-09 확인) 구독 CLI에도 없다. 칠하지 않고 공통 지시문만 쓰면 전체 수정(`whole`)이다.

어느 방식이든 모델은 영역 밖을 정확히 지키지 않는다. OpenAI 문서도 마스크를 "entirely prompt-based"라고 설명한다. 그래서 **결과를 받은 뒤 앱이 칠한 영역만 원본 위에 합성한다**(`finish` → `blendInsideMask`). 경계에서 긴 변의 0.8%까지만 섞이고 그 밖은 원본과 바이트까지 같다. 픽셀아트는 섞지 않는다(단, 뒤이은 픽셀 정규화가 전체를 다시 양자화한다).

| 모드 | 대상 | 모델에 주는 것 | 이유 |
|------|------|---------------|------|
| `mask` | GPT Image + OpenAI 직접 키 | 원본 PNG 1장 + 같은 크기의 알파 마스크(투명=편집) + 좌표 텍스트 | 마스크는 **첫 번째 이미지**에 적용되므로 다른 참조를 앞에 끼우면 안 된다 |
| `coordinates` | 나노바나나(Gemini) | **깨끗한 원본만** + stroke bounding box를 정규화 좌표(%) 텍스트로 직렬화 | 합성본을 주면 결과물이 **색상 마커를 그대로 모방해 그린다.** 마커를 안 보여주는 대신 위치 정확도를 잃는 거래 |
| `composite` | 덕테이프(gpt-image 계열) | **합성본 + 깨끗한 원본** 둘 다 + 좌표 직렬화(보조) | 지시 준수도가 높아 "마커는 위치 표시일 뿐 그리지 말라"가 통한다. 모델이 편집 영역을 **픽셀 단위로** 보므로 좌표 텍스트보다 정확하다 |

> 좌표 직렬화는 원래 **Gemini 제약을 우회하려고** 만든 것이다. 덕테이프가 기본 모델이 되면서(v0.8.0) 덕테이프에까지 그 제약을 적용할 이유가 없어져 분기가 생겼다.

- 편집 요청의 참조는 `edit.references`뿐이다. 일반 채팅처럼 직전 생성 이미지를 끼우면, 예전 이미지를 고칠 때 다른 그림이 기준이 된다.
- 투명 배경 요청 여부는 화면 토글이 아니라 **원본의 알파**로 정한다(`hasTransparency`).
- 결과 비율이 원본과 2% 넘게 다르면 위치가 맞지 않아 합성을 건너뛴다. 그래서 편집 요청의 비율은 화면 설정이 아니라 **원본에 가장 가까운 비율**을 쓴다. 지원 비율이 없는 조합(예: 4:5 원본을 GPT Image로)이면 알림을 띄운다.
- 직접 API의 크기는 `editRequestSize()`가 정한다: 16의 배수, 655,360픽셀 이상, 비율 3:1 이하. 상한 1536x1024는 API가 아니라 **비용** 때문이다. 더 큰 원본은 줄여 보내고, 칠한 부분만 다시 키워 원본 해상도에 합성한다.

## 관련 파일

- `src/lib/services/partialEditService.ts` — 방식 판정·프롬프트·마스크 준비·결과 합성
- `src/lib/imageTools/maskedEdit.ts` — 순수 계산(크기·비율·합성·닫힌 획 판정). 테스트 `mcp/test/maskedEdit.test.ts`
- `src/components/chat/annotation/ImageAnnotator.tsx` — 어노테이션 모달(`ImageAnnotator`). Konva `Stage`(Layer 2개: 원본/펜), 펜·지우개·색상·굵기 툴바, 우측 색상별 지시문 입력, `handleSubmit` 에서 `AnnotationResult` 조립
- `src/types/annotation.ts` — `AnnotationStroke`/`AnnotationResult`/`ColorRegion` 타입, `ANNOTATION_COLORS`, `serializeColorInstructions`(색상별 지시문→좌표 포함 자연어), `getColorLabel`
- `src/lib/utils/annotationExport.ts` — Konva 노드 → dataURL 추출(`exportNodeToDataUrl`), 마스크를 OpenAI edits 규격(편집=흰색/보존=검정 binary)으로 정규화(`normalizeMaskToOpenAI`)
- `src/components/chat/ChatPanel.tsx`(`handleAnnotationSubmit`), `src/components/generator/ImageGeneratorPanel.tsx`(`handlePartialEdit`) — 호출부
- `src/hooks/api/imageModels.ts` — `AnnotationMode`·`getAnnotationMode()`. 모델별 판정은 여기에만 둔다

## 데이터 모델

```
AnnotationStroke = { id, tool, points:[x1,y1,...], color, strokeWidth, closed? }   // closed = 안쪽까지 채움
ColorRegion = { x, y, w, h }   // 0~1 정규화 bounding box
AnnotationResult = {
  compositePng,        // 원본에 칠을 반투명하게 얹은 JPEG (composite 모드·대화 기록용)
  maskPng,             // 흰색=편집 마스크 (결과 합성 + OpenAI 직접 마스크)
  textAnnotations,     // 텍스트 라벨 (현재 미사용, [])
  originalImageRef,    // 추적용 메시지 ID/키
  originalImage,       // 1280px 로 줄인 깨끗한 원본 (실제 reference)
  fullImage,           // 줄이지 않은 원본 (합성용)
  keepOutside,         // 칠한 영역 밖을 원본으로 되돌릴지
  colorInstructions,   // { hex(소문자): 지시문 }
  usedColors,          // 실제 사용된 색 hex[]
  colorRegions,        // { hex: ColorRegion } stroke bounding box
  globalInstructions   // 공통 지시문
}
ANNOTATION_COLORS = 빨강 #ff3b30 / 노랑 #ffcc00 / 파랑 #0a84ff / 초록 #34c759
```

## 캔버스 구조 (Konva 2-Layer)

`ImageAnnotator.tsx` Stage 내부:
1. **원본 레이어**(`listening={false}`) — `KonvaImage` 로 배경 이미지. 이미지는 `MAX_CANVAS_DIM=1280` 기준으로 다운스케일해 **논리 좌표계(stageSize)** 결정.
2. **펜 레이어**(`attachPaintLayer`) — 사용자 stroke. 지우개는 `destination-out`. **이 레이어의 알파가 곧 마스크다.** 둘러싼 획(`isClosedLoop`)은 안쪽까지 채운다.
   - 반투명은 Konva `opacity`가 아니라 **CSS**로 준다. `opacity`는 획마다 적용돼 지우개가 덜 지우고, 내보낸 알파도 줄어 마스크가 비어 버린다.


- 색상은 항상 소문자 hex 로 비교/저장. `usedColors`는 지우개 제외 실제 사용 색 집합 → 해당 색만 지시문 textarea 활성화.
- 단축키: Esc(닫기), Ctrl/Cmd+Z(마지막 stroke undo).

### 논리 좌표계 / 표시 배율 분리 (화면 맞춤 + 줌)

- **stageSize 는 논리 좌표계**(원본 해상도, 최대 1280 다운스케일)로 유지하고, 화면에는 `viewScale = fitScale × zoom` 배율로 표시.
  - `fitScale`: 캔버스 컨테이너(ResizeObserver 추적) 안에 이미지 전체가 들어가는 최대 배율(1 초과 안 함) → **이미지가 항상 화면 안에 다 보임**.
  - `zoom`: 사용자 줌(0.25x~4x). 우상단 오버레이 버튼(확대/축소/화면 맞춤) + Ctrl(Cmd)+휠. 휠 줌은 React `onWheel` 이 passive 라 네이티브 리스너(`{passive:false}`)로 등록.
- Stage 는 `width/height = stageSize × viewScale` + `scaleX/scaleY = viewScale` 로 렌더. 포인터 좌표는 `stage.getRelativePointerPosition()` 으로 논리 좌표로 역변환해 stroke 저장 → `colorRegions` 정규화(÷stageSize)는 배율과 무관하게 정합.
- **export 시 `pixelRatio = stageSize.width / 표시폭`** 을 넘겨 composite/마스크를 논리 해상도 그대로 추출 → `downscaledOriginal`(stageSize 크기)과 마스크 치수 일치 유지.
- 캔버스 래퍼는 `flex 중앙정렬 + overflow` 조합이 아니라 **자식 `m-auto`** 방식 — 전자는 컨테이너보다 큰 자식의 위/왼쪽이 스크롤 불가로 잘리는 flexbox 함정.

## 제출 흐름 (handleSubmit)

`ImageAnnotator.tsx` `handleSubmit`:
1. 검증: stroke 도 지시문도 없으면 alert 후 중단.
2. 펜 레이어를 역배율 `pixelRatio` 로 추출 → `normalizeMaskToOpenAI` 로 마스크.
3. **깨끗한 원본** 다운스케일본(JPEG 0.9)을 만들고, 그 위에 칠을 50%로 얹어 `compositePng` 생성.
4. **색상별 bounding box 계산**: 각 펜 stroke 의 points(논리 좌표)를 순회해 색상별 min/max → stageSize 로 나눠 0~1 `colorRegions` 로 정규화.
5. `AnnotationResult` 조립 후 `onSubmit`. 호출부가 던지면 모달과 칠한 내용이 그대로 남는다(생성 화면의 실패 처리).

## 프롬프트 직렬화

`partialEditService`의 `buildPrompt`가 모드별 안내문을 붙인다:
- `serializeColorInstructions(colorInstructions, usedColors, colorRegions)`(annotation.ts:70): 지시문이 채워진 색상만, region 이 있으면 `- 🔴 영역 (가로 x1~x2%, 세로 y1~y2%): 지시문` 형태로 좌표 포함해 나열. 끝에 "명시되지 않은 영역은 원본 유지" 문장 추가.
- 최종 prompt: `[부분 편집 — 지정 영역만 편집]` 헤더 + 좌표 안내 + 색상별 지시 + "결과에 마커/라인/박스 등 어노테이션 흔적 금지" 경고.
- 채팅은 `handleSend(prompt, 표시용 이미지, edit)` 로 보낸다. 마스크 모드에서는 대화에 합성본을 보여 주지만 모델에는 원본만 간다.

## 마스크 정규화 (normalizeMaskToOpenAI)

`annotationExport.ts:28` — OpenAI `/v1/images/edits` 사양(편집=흰색, 보존=검정):
- 투명 canvas 에 칠을 그대로 그리고 **alpha > 16 이면 흰색, 아니면 검정**으로 바꾼다. 배경을 먼저 검게 칠하면 모든 픽셀이 불투명해져 전체가 편집 영역이 된다.
- OpenAI 로 보낼 때는 `toAlphaMask` 가 투명=편집으로 바꾼다.

## 회귀 증상별 원인

| 증상 | 원인 |
|------|------|
| 결과 이미지에 컬러 라인/마커가 그대로 나옴 | 합성본을 reference 로 전송 → **깨끗한 원본만** 전송 + 좌표는 텍스트로(`originalImage` 사용) |
| 편집 영역이 엉뚱한 곳에 적용 | `colorRegions` 정규화 오류(stroke points→stage 크기 나눗셈) 확인 |
| 사용 안 한 색상 지시문이 전송됨 | `usedColors` 필터 누락 → `serializeColorInstructions` 가 채워진 항목만 포함 |
| 지시문 textarea 가 계속 비활성 | 해당 색으로 실제 그리지 않음(`usedColors` 미포함) |
| 어노테이션 버튼(연필) 안 보임 | API Key 없음 또는 `isGeneratedImage=false`(user 첨부 이미지) |
| OpenAI 마스크 편집이 반대로 적용 | 마스크 흑백 반전 → `normalizeMaskToOpenAI` 편집=흰색 규칙 확인 |
| 큰 이미지에서 캔버스 느림/메모리 | `MAX_CANVAS_DIM=1280` 다운스케일 누락 |
| 이미지가 모달 화면에 다 안 들어오고 잘림 | fit 배율(`fitScale`) 미적용 또는 캔버스 래퍼가 `flex 중앙정렬+overflow` 로 회귀(자식 `m-auto` 여야 함) |
| 확대 상태에서 그린 선이 엉뚱한 위치에 찍힘 | 포인터 좌표를 `getPointerPosition`(화면 좌표)으로 저장 → `getRelativePointerPosition`(논리 좌표) 사용해야 함 |
| 줌 후 마스크/composite 해상도가 달라짐 | export 시 역배율 `pixelRatio` 누락 → 논리 해상도(stageSize) 기준으로 추출해야 함 |
