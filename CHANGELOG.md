# Changelog

이 프로젝트의 모든 주요 변경 사항을 기록합니다.
형식은 [Keep a Changelog](https://keepachangelog.com/ko/1.1.0/)를 기반으로 합니다.

## [Unreleased]

## [1.7.0] - 2026-12-24

### Added

- **후처리 창**: 생성 결과 미리보기의 요술봉 버튼으로 엽니다. 원본은 그대로 두고 세션 폴더에 새 파일로 저장합니다.
  - **배경 제거**: 단색 배경(배경색 자동 인식)과 AI 방식 중 고를 수 있습니다. AI 방식은 이 PC에서 처리하며, 처음 쓸 때 모델을 내려받습니다. QuickFolder에서 받은 모델은 함께 씁니다. Intel Mac은 AI 방식을 지원하지 않습니다.
  - **SVG 변환**: 로고·아이콘을 벡터 파일로 저장합니다. 색 수를 정할 수 있습니다.
  - **시트 분할·아틀라스**: 그리드 이미지를 개별 PNG로 나누거나, 여백을 잘라 모은 아틀라스(PNG + TexturePacker JSON)로 저장합니다. 무기·이펙트가 옆 칸으로 넘어가도 잘리지 않습니다.

- **생성 화면 부분 수정**: 결과 미리보기의 연필 버튼으로 바꿀 곳을 칠하고 지시문을 써서 그 부분만 다시 그립니다. 칠하지 않으면 전체를 수정합니다.
- **편집 이력**: 수정한 버전이 가지로 이어져 남습니다. 이전 버전을 열어 거기서 다시 수정할 수 있습니다.

### Changed

- **기본 모델을 최신으로 교체**: 이미지 생성과 타일맵은 덕테이프 2.6 선버스트, 번역·요약·분석은 Gemini 4 Hydrogen을 기본으로 씁니다. Claude는 Opus 5.6·Sonnet 5.6으로 바뀌었습니다.
- **부분 편집 정확도**: 칠한 영역 밖은 원본 그대로 유지됩니다(끌 수 있음). OpenAI API 키로 GPT Image를 쓰면 영역을 마스크로 직접 전달합니다. 테두리를 둘러 그리면 안쪽까지 칠해지고, 굵은 붓이 추가되었습니다.
- **빌드 워크플로 갱신**: GitHub Actions(checkout·setup-node v7, Pages 액션)를 Node 24 런타임 버전으로 올리고, 릴리스 빌드의 Node를 22로 올렸습니다.

### Removed

- **종료·교체되는 모델**: 2027년 2월 10일 종료되는 덕테이프(gpt-image-2)와 Gemini 3.7 Flash를 목록에서 뺐습니다. Gemini 3.8 Flash와 Claude 5.5는 후속 모델로 바꿨습니다. 이 모델로 저장된 세션과 설정은 자동으로 후속 모델로 이어집니다.

## [1.6.0] - 2026-12-11

### Added

- **구독 CLI로 생성 (API 키 없이)**: 설정에서 "Antigravity CLI로 생성"을 켜면 Gemini(나노바나나) 모델 이미지를 `agy` 구독으로 생성합니다. 참조 이미지와 비율이 반영되며 장당 30~70초 걸립니다. API 키가 없으면 참조 분석도 CLI로 처리합니다.
- **Codex CLI 구독 생성 (준비)**: "Codex CLI로 생성"을 켜면 GPT Image 모델을 ChatGPT 구독으로 생성합니다. ChatGPT 구독이 활성인 Codex 로그인에서만 동작합니다.
- **Antigravity MCP 등록**: 설정 → AI 에이전트 연동에서 Antigravity CLI(`agy`)에도 StyleStudio MCP 서버를 등록할 수 있습니다.

## [1.5.0] - 2026-12-10

### Added

- **나노바나나 3 이미지 모델**: 이미지 모델 목록에 나노바나나 3이 추가되었습니다. 해상도는 1K·2K·4K입니다.

## [1.4.0] - 2026-11-26

### Added

- **나노바나나 2.1 이미지 모델**: 이미지 모델 목록에 나노바나나 2.1이 추가되었습니다. 해상도는 1K·2K·4K입니다.

### Changed

- **나노바나나 프로·나노바나나2 정식판 전환**: 프리뷰 모델 대신 정식판 모델을 씁니다. 예전 프리뷰 모델로 저장된 세션과 MCP 호출은 자동으로 정식판으로 이어집니다.

## [1.3.0] - 2026-11-20

### Added

- **Anthropic(Claude) API Key 입력**: 설정에서 Claude API Key를 입력할 수 있습니다.
- **Claude로 참조 이미지 분석**: 분석 모델 목록에 Claude Opus 5.5·Claude Sonnet 5.5가 추가되었습니다. Claude 키가 있으면 Claude API로 직접 호출하고, 없으면 OpenRouter 키로 호출합니다. 두 키가 모두 없으면 다른 모델로 바꾸지 않고 안내 메시지를 띄웁니다.
  - 안전 필터 오탐으로 거절되면 서버가 다른 Claude 모델로 자동 재시도합니다(Haiku 제외).
- **Claude 텍스트 모델 선택**: Claude 키만 있을 때 번역·요약에 쓸 모델(Opus 5.5·Sonnet 5.5·Haiku 5.5)을 설정에서 고를 수 있습니다.
- **MCP 서버**: 앱 설정의 Claude 키와 텍스트 모델 설정을 함께 읽습니다. `ss_info`의 `api_keys`에 `anthropic`이 추가되었습니다.

## [1.2.0] - 2026-11-12

### Added

- **덕테이프 2.6 플레어·선버스트 모델 추가**: GPT Image 2.6을 이미지 모델 목록에 추가했습니다. 플레어는 2.5보다 약 50% 빠르게 생성하고, 선버스트는 반복 편집에서 디테일 일관성이 좋아졌습니다. 품질 xhigh/max와 투명 배경을 지원합니다.

## [1.1.0] - 2026-11-01

### Added

- **Gemini·OpenAI API Key 직접 입력**: 설정에서 OpenRouter 외에 Google Gemini API Key와 OpenAI API Key를 입력할 수 있습니다. 하나 이상만 입력하면 됩니다.
  - 해당 제공사 키가 있으면 그 모델(Gemini 이미지·분석·번역 / GPT Image)은 제공사 API로 직접 호출하고, 없으면 OpenRouter 키로 호출합니다.
  - 번역·분석은 Gemini 키와 OpenRouter 키가 모두 없으면 OpenAI 텍스트 모델로 대체됩니다.
  - OpenAI 직접 호출 시 비율은 표준 크기(1024×1024, 1536×1024, 1024×1536)로 맞춰지고, 품질 xhigh/max는 high로 처리됩니다.
- **MCP 서버 다중 키 지원**: MCP 서버도 앱 설정의 Gemini·OpenAI 키를 읽어 같은 규칙으로 호출합니다. `ss_info`에 제공사별 키 설정 여부(`api_keys`)가 추가되었습니다.

## [1.0.0] - 2026-10-28

AI Style Studio 첫 공개 버전입니다. [StyleStudio](https://github.com/zzamjak-cloud/StyleStudio) v0.11.0을 기반으로 한 별도 프로젝트로, 로그인 없이 누구나 OpenRouter API Key만 입력해 사용할 수 있습니다.

### Changed — StyleStudio v0.11.0 대비 수정 사항

- **Google 계정 로그인 제거**: 앱 실행 시 로그인 화면이 없고, 특정 도메인 계정 제한도 없습니다. 설정에서 OpenRouter API Key를 입력하면 바로 사용할 수 있습니다.
  - 로그인 게이트(`AuthGuard`·`LoginScreen`·`useAuth`·`authService`)와 설정 화면의 계정/로그아웃 섹션을 제거했습니다.
  - OAuth 콜백 로컬 서버(`oauth_server.rs`, 포트 9528), deep-link 플러그인, Google OAuth HTTP 허용 오리진, `.env`의 OAuth 환경 변수를 제거했습니다.
- **앱 식별자 분리**: 앱 이름 `AI Style Studio`, 번들 식별자 `com.zzamjak.ai-style-studio`. 원본 StyleStudio와 한 PC에 함께 설치해도 설정·세션 데이터가 섞이지 않습니다.
- **MCP 서버 등록 이름 분리**: AI 에이전트 설정에 `ai-style-studio` 이름으로 등록되며, 데이터 경로 환경 변수는 `AI_STYLE_STUDIO_DATA_DIR` 입니다.
- **자동 업데이트 채널 분리**: 이 저장소의 릴리스와 새 서명 키를 사용합니다.

### 포함된 기능

- 세션 기반 이미지 생성: 채팅·스타일·캐릭터·배경·아이콘·픽셀아트·UI·로고·일러스트·컨셉·타일맵
- 참조 이미지 분석, 참조 문서(PDF·엑셀·CSV·마크다운·웹페이지·구글 스프레드시트)
- 폴더 관리, 세션/폴더 내보내기·불러오기 (StyleStudio에서 내보낸 `.stylestudio.json` 파일도 불러올 수 있습니다)
- AI 에이전트 대량 배치 생성 (MCP)
- 인앱 자동 업데이트
