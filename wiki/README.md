# AI Style Studio Wiki

AI 게임 아트 제작 데스크톱 앱(React 19 + Tauri v2)의 AI 탐색용 위키 인덱스. 작업 전 해당 파일을 먼저 읽으면 소스 탐색 없이 구조 파악 가능.

---

## 작업 원칙

- StyleStudio 기능 추가·개선·회귀 대응은 **wiki를 시작점**으로 한다. 관련 카테고리 문서를 먼저 읽고, 현재 코드가 문서와 다르면 코드 확인 후 문서를 함께 바로 갱신한다.
- 기능 변경이 끝나면 변경된 동작·UI·회귀 포인트를 해당 wiki 문서에 즉시 반영한다. 중간 진행 로그 파일은 만들지 않고, 영속화할 지식은 wiki에 남긴다.

---

## 빠른 진입 (증상 → 파일)

| 증상 / 작업 | 위키 파일 |
|------------|---------|
| 신규 세션 진입 시 흰 화면 / 세션 전환 렉 | `session/overview.md` |
| 자동 저장·디바운스·앱 종료 시 변경 유실 | `session/overview.md` |
| 세션 13종 타입·패널 라우팅·lazy 로딩 | `session/overview.md` |
| import 세션 이미지 손상 / settings.json 비대 | `session/storage.md` |
| dev·prod 전환 후 이미지 사라짐 / 이미지 키 정합 | `session/storage.md` |
| 세션/폴더 내보내기·불러오기 파일 포맷 | `session/storage.md` |
| 사이드바 전체 폴더·세션 스냅샷 저장/전달 | `session/storage.md` |
| 세션 타입 추가 시 라벨·색상·아이콘 누락 | `session/session-config.md` |
| 생성물 저장 경로(~/Downloads/AI_Gen) 문제 | `session/session-config.md` |
| `Port 1420 is already in use` / dev 서버가 안 뜸 | `infra/overview.md` |
| 폴더 드래그앤드롭·순서변경·이동 오동작 | `folders/overview.md` |
| 폴더 삭제 되돌리기(Ctrl+Z) / 세션-폴더 매핑 소실 | `folders/overview.md` |
| 분석 후 패널이 안 뜨거나 흰 화면 | `analysis/overview.md` |
| 캐릭터/UI/로고 카드가 안 보이거나 잘못 나옴 | `analysis/overview.md` |
| 세션 재진입 시 분석 결과가 사라짐 | `analysis/overview.md` |
| 통합 프롬프트만 보이고 세부 분석 카드가 안 보임 | `analysis/overview.md` |
| 카드 편집이 저장 안 되거나 통합 프롬프트 미갱신 | `analysis/analysis-cards.md` |
| 필드 편집 버튼 비활성 / textarea 안 커짐 | `analysis/analysis-cards.md` |
| "JSON 파싱 불가" / "응답 잘림" / 안전필터 차단 | `analysis/analysis-prompt.md` |
| 강화 모드가 일반/전용 프롬프트로 잘못 감 | `analysis/analysis-prompt.md` |
| 모델 바꿨더니 비율/해상도가 리셋됨 | `generator/overview.md` |
| 한글 프롬프트가 번역 안 되고 그대로 전송됨 | `generator/overview.md` → `api/overview.md` |
| 모델 드롭다운 / 나노바나나 2 라이트가 안 보임 | `generator/settings.md` |
| 2.5 플레어·선버스트 계열 상세, 품질 xhigh/max | `generator/image-generation-api.md` |
| 투명 배경(알파 PNG) 체크박스가 안 보임 / 꺼짐 | `generator/settings.md` |
| 부분 수정(칠해서 편집) / 영역 밖이 바뀜 / 편집 이력 트리 | `chat/annotation.md`, `generator/history.md` |
| 배경 제거 / SVG 변환 / 시트 분할·아틀라스 / AI 모델 다운로드·로드 실패 | `generator/post-process.md` |
| 특정 비율/품질이 모델을 바꾸니 사라지거나 튕김 | `generator/image-generation-api.md` |
| Reference Strength를 올려도 효과 없음 | `generator/settings.md` |
| 2K/4K 눌러도 안 바뀜(비용 확인 모달) | `generator/settings.md` |
| 카메라 앵글/렌즈가 안 보임 | `generator/settings.md` |
| 핀 눌러도 즐겨찾기 고정 안 됨 / 삭제 버튼 없음 | `generator/history.md` |
| 히스토리 복원했는데 재생성 안 됨 | `generator/history.md` |
| 히스토리 삭제해도 폴더에 파일이 남음 | `generator/history.md` |
| OpenRouter 전환·모델 슬러그·레거시 세션 마이그레이션 | `generator/image-generation-api.md` |
| 이미지 생성 5xx 반복 / 402 크레딧 부족 | `generator/image-generation-api.md` |
| "안전 시스템 차단"(403/moderation) 오류 | `generator/image-generation-api.md` |
| Ctrl+V가 텍스트만 붙고 이미지가 안 붙음 | `generator/image-generation-api.md` |
| 캐릭터가 참조와 다르게 생성됨 | `prompts/overview.md` |
| 생성 이미지 재편집 시 Gemini 400 / 이어지는 편집이 직전 이미지 반영 못 함 | `chat/overview.md` |
| 대화 요약 후에도 토큰/저장용량 안 줄어듦 | `chat/overview.md` |
| 구세션 모델 ID·극단 비율 마이그레이션 / 이어지는 편집 | `chat/overview.md` |
| 결과 이미지에 어노테이션 컬러 라인/마커가 그대로 남음 | `chat/annotation.md` |
| 부분 편집 영역이 엉뚱한 곳에 적용 / 편집 버튼 안 보임 | `chat/annotation.md` |
| 어노테이션 캔버스에서 이미지가 잘림 / 확대·축소 안 됨 | `chat/annotation.md` |
| 컨셉 3K 선택 시 크기 오류 / 게임 플레이 방식 생성에 반영 안 됨 | `concept/overview.md` |
| 컨셉 히스토리 복원·커스텀 장르 유실·orphan 미정리 | `concept/overview.md` |
| 일러스트 드롭했는데 이미지 안 들어감 / 여러 카드 동시 하이라이트 | `illustration/overview.md` |
| 구도 스케치 버튼이 안 보임 / 스케치가 결과에 반영 안 됨 | `illustration/concept-sketch.md` |
| 투명 PNG가 검게 생성 / 생성 버튼 계속 비활성 | `illustration/overview.md` |
| 저장된 구도 스케치 라벨이 구워져 이동 불가 / 재진입 시 펜 선 사라짐 | `illustration/concept-sketch.md` |
| 스케치 분석 결과가 생성에 반영 안 됨 / 라벨 위 그려짐 | `illustration/concept-sketch.md` |
| 픽셀아트 생성물에 격자선이 그려짐 | `pixelart/overview.md` → `prompts/overview.md` |
| 스프라이트 시트 프레임 수/해상도가 이상함 | `pixelart/overview.md` |
| 확대하면 픽셀이 흐림 / 컬러가 뭉개짐 (픽셀 정규화) | `pixelart/overview.md` |
| 채팅에서 픽셀아트가 정규화 안 됨 / .jpg로 저장됨 | `pixelart/overview.md` → `chat/overview.md` |
| 정규화 후 색이 너무 단순해짐 / 논리 해상도가 엉뚱함 | `pixelart/overview.md` |
| 픽셀 업스케일(pixelArtUpscaler) 동작 안 함 | `pixelart/overview.md` |
| 그리드(1x1~8x8) 선택 UI가 안 보임 | `pixelart/overview.md` |
| 변형 타일을 랜덤 배치하면 이음새가 어긋남 | `tilemap/overview.md` |
| 변형 내부는 다양한데 외곽과 안 이어짐 / 타일에 흐릿한 사각 액자 | `tilemap/overview.md` |
| "예전 방식" 경고 배너가 뜸 / 슬롯 변형 교체가 동작 안 함 | `tilemap/overview.md` |
| 내보낸 시트에 교체 타일이 반영 안 됨 | `tilemap/overview.md` |
| 룰타일이 서로 안 이어짐 / 격자선이 보임 | `tilemap/overview.md` |
| 1칸 폭 통로·고립 셀이 사라짐 / 미리보기가 유니티와 다름 | `tilemap/overview.md` |
| 미리보기 배경이 회색 박스 / 기존 룰타일 세션이 이상함 | `tilemap/overview.md` |
| 룰타일 64장이 전부 같은 재질로 보임 / 바닥이 한 무늬 반복 | `tilemap/overview.md` |
| 경계선을 각지게 하고 싶음 / 아웃라인 투명도·이중 테두리 | `tilemap/overview.md` |
| 룰타일인데 그리드·모델·품질 UI가 안 보임 | `tilemap/overview.md` |
| 지형을 비웠을 때 투명 처리 / 투명 경계에 검은 테두리 | `tilemap/overview.md` |
| 저장한 이미지가 .jpg로 나감 / 투명 PNG가 흰 배경으로 보임 | `generator/overview.md` |
| UI 세션에서 참조 문서 첨부가 안 보임 | `documents/overview.md` |
| 참조 문서 드롭 영역이 커 보이거나 한 줄로 안 보임 | `documents/overview.md` |
| PDF/Excel 파싱 결과가 프롬프트에 안 반영됨 | `documents/overview.md` |
| 긴 문서 내용이 잘리거나 요약이 원문 그대로임 | `documents/overview.md` |
| Google Sheets/웹페이지 첨부가 빈 내용 | `documents/overview.md` |
| dev 서버 포트 충돌 / OpenRouter 호출이 권한·CSP에 막힘 / 결과 폴더 열기 실패 | `infra/overview.md` |
| 앱 버전이 여러 곳에서 불일치 / 콘솔 창이 뜸 | `infra/overview.md` |
| 업데이트 확인 안 됨 / 서명 검증 실패 / 최신인데 계속 알림 | `infra/auto-update.md` |
| 로컬 빌드가 업데이트를 못 받음 / 다운로드 후 재시작 안 됨 | `infra/auto-update.md` |
| 재시작 시 창 위치 복원 안 됨 / 복원된 창이 화면 밖 | `infra/window.md` |
| 파일 드롭이 한 컴포넌트에만 감 / 리스너 중복 / prod에 debug 로그 노출 | `infra/window.md` |
| Claude Code·Codex로 세션 기능 대량 배치 생성 / MCP 도구·비용 견적 / ss-mcp 빌드(Bun)·번들 | `infra/mcp.md` |
| MCP 등록 버튼이 비활성(ss-mcp 없음) / 앱 업데이트 후 에이전트가 구버전 서버 사용 | `infra/mcp.md` |
| API 키 없이 구독 CLI(Antigravity `agy`·Codex)로 생성 / CLI 결과 이미지를 못 찾음 / Codex 이미지 도구 없음 | `api/cli-agents.md` |
| API 에러가 영문 raw로 노출 / 402·429 메시지 안 뜸 | `api/overview.md` |
| 번역이 원문 그대로 나옴 / 배치 번역 순서 어긋남 / API 키 없이 호출 / Gemini·OpenAI·Claude 직접 키 라우팅 / Claude 이미지 분석 | `api/overview.md` |
| 확인창이 안 뜨거나 무한 대기 / Enter·ESC 무반응 | `ui/overview.md` |
| 설정 저장 버튼 눌러도 안 닫힘 / 이미지가 placeholder에서 안 넘어감 | `ui/overview.md` |
| 리사이즈가 안 멈춤 / 진행 토스트 안 보임 / 에러 대신 흰 화면 | `ui/overview.md` |

---

## 카테고리별 파일 목록

### session/ — 세션 코어
| 파일 | 내용 |
|------|------|
| `overview.md` | 세션 모델·타입 13종, 생성/전환/삭제 흐름, 이중 디바운스 자동저장, 앱 셸·패널 라우팅·lazy 로딩 |
| `storage.md` | settings.json 영속화, 이미지 파일저장소(imageStorage) 분리·복원, 저장/로드 파이프라인, 세션 export/import |
| `session-config.md` | SESSION_CONFIG 타입별 프레젠테이션 설정, 접근 헬퍼, paths.ts 생성물 저장 경로 |

### folders/ — 폴더 관리
| 파일 | 내용 |
|------|------|
| `overview.md` | 폴더 계층·session_folder_map 권위, 마우스 기반 드래그앤드롭, 폴더 export/import, Ctrl+Z 삭제 복원 |

### analysis/ — 참조 이미지 분석
| 파일 | 내용 |
|------|------|
| `overview.md` | 참조 분석 전체 흐름(업로드→Gemini→ImageAnalysisResult→카드→편집), 세션 타입별 프롬프트·카드 차이 |
| `analysis-cards.md` | 카드 컴포넌트(공통 AnalysisCard/useFieldEditor), 섹션별 편집 필드, Negative/Unified 예외 |
| `analysis-prompt.md` | analysisPrompt.ts 10종 구조, useGeminiAnalyzer 호출·JSON 파싱·검증, analysisComparator 해시 비교 |

### generator/ — 이미지 생성기
| 파일 | 내용 |
|------|------|
| `overview.md` | 생성 패널 구조·생성 흐름(handleGenerate)·저장 |
| `settings.md` | 모델/비율/해상도/품질/카메라/그리드 설정 전체 |
| `history.md` | 생성 히스토리·즐겨찾기(핀)·복원·자동 저장 경로 |
| `image-generation-api.md` | Gemini/OpenAI 생성 훅·모델 정의·이미지 업로드/붙여넣기/다운스케일 |
| `post-process.md` | 후처리 모달 — 배경 제거(단색·AI)·SVG 변환·시트 분할·아틀라스 |

### prompts/ — 프롬프트 조립
| 파일 | 내용 |
|------|------|
| `overview.md` | promptBuilder·세션별 프롬프트(sessionPrompts)·추론 prefix(thinkingPrefix) |

### chat/ — 채팅(대화형 생성)
| 파일 | 내용 |
|------|------|
| `overview.md` | 대화형 이미지 생성·멀티턴·요약·모델 분기(Gemini/OpenAI) |
| `annotation.md` | 색상별 부분 편집(ImageAnnotator)·좌표 직렬화·마스크 export |

### concept/ — 컨셉 아트
| 파일 | 내용 |
|------|------|
| `overview.md` | 장르/스타일 프리셋 기반 모바일 게임 컨셉 아트·자동 프롬프트·히스토리 |

### illustration/ — 다중 캐릭터 씬
| 파일 | 내용 |
|------|------|
| `overview.md` | 다중 캐릭터 씬(캐릭터별 참조+배경 조합)·통합 드래그앤드롭 |
| `concept-sketch.md` | 구도 스케치(ConceptSketchPanel)·AI 스케치 분석·라벨 보존 |

### pixelart/ — 픽셀아트
| 파일 | 내용 |
|------|------|
| `overview.md` | 픽셀 세션 3종·그리드 레이아웃(1x1~8x8)·스프라이트 시트·업스케일 파이프라인 |

### tilemap/ — 타일맵
| 파일 | 내용 |
|------|------|
| `overview.md` | **변형 v3 절차적 합성**(재질 스와치·엣지 계약·최소오차 컷 + 그래디언트 도메인 이식·변형 재배치)과 **룰타일 절차적 합성**(엣지 계약·signature 테이블·합성 파이프라인·dev self-check)·유니티 내보내기 |

### documents/ — 참조 문서
| 파일 | 내용 |
|------|------|
| `overview.md` | UI 세션 참조 문서 관리(DocumentManager)·PDF/Excel 파싱(fileParser)·프롬프트 주입 |

### infra/ — 인프라(Tauri)
| 파일 | 내용 |
|------|------|
| `overview.md` | Tauri 셸 구조·플러그인·권한·빌드/실행·기술 스택 |
| `auto-update.md` | 인앱 자동 업데이트·업데이터 설정·버전 동기화(3파일+CHANGELOG) |
| `window.md` | 창 상태 저장/복원·드래그앤드롭 버스(windowDragDropBus)·로거 |
| `mcp.md` | AI 에이전트용 대량 배치 생성 MCP 서버(ss-mcp, `mcp/` TS·앱 소스 번들) — 도구·그리드 패킹·n·비용 견적·배포(Node 우선/실행 파일 다운로드)·등록·빌드 |

### api/ — API 공통
| 파일 | 내용 |
|------|------|
| `overview.md` | API 에러 처리(apiErrorHandler)·한↔영 번역(useGeminiTranslator)·API 키/저장 경로 |
| `cli-agents.md` | 구독 CLI(Antigravity `agy`·Codex) 생성 — 라우팅·결과 수집·실측·함정 |

### ui/ — 공통 UI
| 파일 | 내용 |
|------|------|
| `overview.md` | SettingsModal·ConfirmDialog·ErrorBoundary·LazyImage·Resizer·ProgressIndicator·EmptyState |

---

## 주요 파일 좌표 (코드 직접 참조)

| 역할 | 경로 |
|------|------|
| 앱 셸·패널 라우팅·저장 디바운스·폴더 Undo | `src/App.tsx` |
| 영속화 계층(settings.json I/O·export/import) | `src/lib/storage.ts` |
| 이미지 실데이터 저장소(AppData 파일·IndexedDB 폴백) | `src/lib/imageStorage.ts` |
| 고아 이미지 파일 정리(앱 시작 시) | `src/lib/imageOrphanCleanup.ts` + `dev/image-orphan-check.html` |
| 세션 상태·CRUD·앱 초기화 훅 | `src/hooks/useSessionManagement.ts` |
| 폴더 상태·이동·import·복원 훅 | `src/hooks/useFolderManagement.ts` |
| 세션/폴더 트리 UI·드래그앤드롭·rename | `src/components/common/Sidebar.tsx` |
| 세션 타입별 설정 | `src/lib/config/sessionConfig.ts` |
| 참조 분석 API·프롬프트 선택 | `src/hooks/api/useGeminiAnalyzer.ts` |
| 분석 결과 패널·카드 렌더 | `src/components/analysis/AnalysisPanel.tsx` |
| 생성 오케스트레이션(handleGenerate) | `src/components/generator/ImageGeneratorPanel.tsx` |
| 세션별 프롬프트 진입점 | `src/lib/prompts/sessionPrompts.ts` |
| 분석→통합 프롬프트 조립 | `src/lib/promptBuilder.ts` |
| 통합 이미지 생성 훅(OpenRouter, 참조 최대 14장) | `src/hooks/api/useImageGenerator.ts` |
| OpenRouter 공통 클라이언트(chat/images) | `src/lib/api/openrouter.ts` |
| 이미지 모델 카탈로그 | `src/hooks/api/imageModels.ts` |
| 채팅 생성(컨텍스트+직전 이미지 참조) | `src/hooks/useChatImageGeneration.ts` |
| 어노테이션 마스크 export | `src/lib/utils/annotationExport.ts` |
| 컨셉 자동 프롬프트·크기 매핑 | `src/hooks/useConceptGeneration.ts` |
| 일러스트 위치 기반 드롭 판정 | `src/components/illustration/IllustrationSetupPanel.tsx` |
| 구도 스케치(라벨 제외 export) | `src/components/illustration/conceptSketch/ConceptSketchPanel.tsx` |
| 픽셀 그리드 정보(getPixelArtGridInfo) | `src/types/pixelart.ts` |
| 타일맵 후처리 훅(저장·합성·슬롯 할당·변형 재배치) | `src/hooks/useTilemapProcessing.ts` |
| 타일맵 합성·계약 검증·유니티 내보내기 | `src/lib/tilemap/` (`seamlessTexture.ts`·`patchGraft.ts`·`variationComposer.ts`·`ruleTileComposer.ts`·`tilemapSelfCheck.ts`·`tilemapExporter.ts`) |
| 룰타일 절차적 합성(재질·경계·signature·합성) | `src/lib/tilemap/` (`seamlessTexture.ts`·`edgeProfile.ts`·`autotileSignature.ts`·`ruleTileComposer.ts`) |
| 타일맵 파이프라인 검증 (dev 전용) | `src/lib/tilemap/tilemapSelfCheck.ts` + `dev/tilemap-check.html` |
| 참조 문서 파싱 디스패처(parseFile) | `src/lib/utils/fileParser.ts` |
| 참조 문서 관리(processFiles) | `src/components/generator/DocumentManager.tsx` |
| Tauri 플러그인·invoke 핸들러(MCP 등록) | `src-tauri/src/lib.rs` |
| 자동 업데이트(다운로드·재시작) | `src/hooks/useAutoUpdate.ts` |
| 한↔영 번역 | `src/hooks/api/useGeminiTranslator.ts` |
| API 에러 처리 | `src/lib/apiErrorHandler.ts` |
| 버전 동기화 스크립트 | `scripts/bump-version.sh` |
| Tauri 설정(updater·권한) | `src-tauri/tauri.conf.json` |

---

## 알려진 함정 (에이전트 발견)

- **`Header.tsx` 는 미사용** — App 은 Sidebar 헤더의 설정 버튼을 쓴다.
- **저장 디바운스는 상수(`SESSION_LIMITS.AUTO_SAVE_INTERVAL`)가 아니라** `sessionHelpers`의 500ms + App의 1000ms 타이머 조합이 실제 동작.
- **세션 소속 권위는 `Session.folderId`가 아니라 `session_folder_map`** 이며, 아이콘 매핑이 `SESSION_CONFIG`(이모지)와 `getSessionTypeInfo`(lucide) 두 곳으로 분리 — 타입 추가 시 양쪽 갱신 필요.
- **모든 AI 호출은 OpenRouter 통합 키 하나**(store `openrouter_api_key`)로 나간다. 구버전 Gemini/OpenAI 키는 자동 이관되지 않음. Seed/Temperature/Top-K/Top-P·극단 비율(1:3/3:1)은 OpenRouter 미지원으로 제거됨.
- **목록에서 뺀 모델은 반드시 후속으로 이어 준다.** 이미지는 `LEGACY_MODEL_ID_MAP`, 분석은 `resolveAnalysisModel`, Claude 텍스트는 `normalizeClaudeTextModel`. 매핑 없이 빼면 저장값이 기본값으로 떨어져 제공사나 가격대가 바뀐다. 2026-12-24에 종료 예정인 `openai/gpt-image-2`(2027-02-10)를 뺐고 이미지 모델은 9종이다. → `generator/image-generation-api.md`
- **`DEFAULT_IMAGE_MODEL`·`TILEMAP_FIXED_IMAGE_MODEL`은 `openai/gpt-image-2.6-sunburst`다**(2026-12-24). 2.5 선버스트는 2026-09-12 타일맵 시험에서 재질 스케일·변형 랜덤성이 무너져 기본값으로 쓰지 않는다. 기본 모델을 바꿀 때는 이 두 가지를 실제 생성물로 확인할 것. → `tilemap/overview.md`
- **스프라이트 시트는 canvas 분할/합성 코드가 없다** — 프롬프트 지시만으로 모델이 단일 이미지에 격자 배치.
- **이미지 모델 능력치는 추측하지 말고 `openrouter.ai/api/v1/images/models`를 실측해 `imageModels.ts`에 옮긴다** — 최소공통으로 깎으면 주력 모델(덕테이프)의 기능을 못 쓴다. UI는 `supports`만 읽고 **모델 ID를 직접 비교하지 않는다**(`isOpenAIModel()`·`getAnnotationMode()`·`supports.qualities.length > 1`).
- **부분 편집의 좌표 직렬화는 Gemini 전용 우회다** — 덕테이프는 합성본을 직접 받는다. 분기는 `getAnnotationMode()` 한 곳. 마스크는 OpenAI 직접 키에서만 되고, 영역 밖 보존은 앱이 합성으로 보장한다. → `chat/annotation.md`
- **타일맵 엣지 계약은 `seamlessTexture.buildTextureVariants` + `patchGraft.graftInterior` 한 곳에만 있다** — variation·ruletile 두 합성기가 같은 함수를 쓴다. 복사해 두면 한쪽만 고쳤을 때 그쪽 접합만 조용히 깨진다. 상수(`BAND_RATIO`·`EDGE_HOLD_PX`)를 만지면 `dev/tilemap-check.html`의 `이식`·`재질 변형`·`변형 세트` 게이트를 전부 돌릴 것.
- **변형 이식을 알파 블렌딩으로 되돌리지 말 것** — v2가 그랬고, 계약 게이트는 전부 통과하면서 타일마다 흐릿한 사각 액자가 남았다. `이식` 게이트가 중간색 픽셀로 잡는다.
- **`TilemapSessionData.composerVersion`은 mode와 짝으로만 해석된다** — 같은 숫자라도 ruletile은 `COMPOSER_VERSION`, variation은 `VARIATION_COMPOSER_VERSION`이다. 한쪽만 보고 판정하면 레거시 세트를 새 합성기에 넣게 되고 결과가 완전히 달라진다.
- **`tileSlicer.sliceTileSheet`는 레거시 세션 복원 전용** — 새로 만드는 세트는 두 모드 모두 자르지 않는다.
- **`pixelArtUpscaler.ts`는 `upscalePixelArt`만 쓰인다**(픽셀 정규화의 확대 단계) — `upscalePixelArtToSize`·`isLikelyPixelArt`는 호출부가 없다.
- **`PixelArtGridLayout` 타입 중복 정의** — `types/pixelart.ts`, `sessionConfig.ts`.
- **세션 삭제는 이미지 파일을 즉시 지우지 않는다** — `deleteSessionImages`는 dead code, 폴더 삭제 Ctrl+Z가 세션만 복원하므로 즉시 삭제로 연결 금지. 회수는 앱 시작 시 `imageOrphanCleanup`(시작 스냅샷 기준·24h 경과·알려진 키 형식만 `images/.trash/`로 이동 → 14일 후 영구 삭제, dev는 dry-run). 새 이미지 키는 `{sessionId}-` 접두어를 붙이고 세션 객체에 키를 남길 것 — 접두어 없는 키는 참조가 끊기는 순간 고아가 된다(`tilemap-sheet-*`는 참조 없으면 삭제, 모르는 형식은 보존). 새 접미 형식은 `SESSION_PREFIXED_KEY`에 추가해야 삭제 세션분이 회수된다. → `session/storage.md`
- **히스토리의 `imageBase64`와 디스크 자동 저장 파일(`~/Downloads/AI_Gen/`)은 독립** — 히스토리 삭제가 파일을 지우지 않음.
- **`useWindowState()` 는 정의만 있고 호출부 없음** — 창은 `tauri.conf.json`의 `maximized:true`로만 시작.
- **MCP 서버(`mcp/`)는 앱 소스(`src/`)를 그대로 번들한다** — `sessionPrompts`·`openrouter`·`imageModels`·`pixelate`·분석기를 고치면 MCP 동작도 바뀐다(`npm run mcp:test` 로 확인). 공유 코드에 `console.log`·DOM·Tauri 의존을 새로 넣으면 헤드리스 서버가 깨질 수 있다. 등록되는 실행 파일은 `app_local_data_dir/mcp/` 사본이다. → `infra/mcp.md`
- **`useImageGenerator` 는 `promptIsFinal` 이면 세션 템플릿을 다시 씌우지 않는다** — 생성 패널이 이미 완성한 프롬프트를 훅이 또 감싸던 이중 래핑(타일맵은 룰타일 프롬프트가 variation 템플릿 안에 통째로)을 2026-10-08 수정. 새 호출부가 완성 프롬프트를 넘기면 반드시 `promptIsFinal: true`. → `generator/image-generation-api.md`
- **구독 CLI(`cliAgents.ts`)는 MCP 에도 번들된다** — Tauri import 금지, 실행기는 `main.tsx` 가 주입한다. CLI 가 켜진 제공사의 이미지는 API 키보다 우선한다. → `api/cli-agents.md`
- **OpenRouter API 키는 `.env`가 아니라 SettingsModal 입력→store 영속.** 로그인/인증 게이트는 없다(v1.0.0에서 Google OAuth 제거) — 앱은 키만 있으면 누구나 사용한다. `.env`는 필요 없다.
