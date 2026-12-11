# 구독 CLI 생성 (Antigravity · Codex) — API 키 없이

API 키 대신 사용자가 터미널에서 로그인해 둔 **로컬 CLI 에이전트의 구독**으로 이미지를 생성한다.
설정 → "구독 CLI로 생성"에서 켠다. 앱(Tauri) 전용이며 MCP 서버(`ss-mcp`)는 계속 API 키만 쓴다.

| 백엔드 | 대상 모델 | 실행 | 결과 위치 |
|---|---|---|---|
| Antigravity CLI (`agy`) | `google/*` (나노바나나 계열) | `agy -p <지시> --output-format json --effort low --mode accept-edits` | `~/.gemini/antigravity-cli/brain/<conversation_id>/` 최상위 |
| Codex CLI (`codex`) | `openai/*` (덕테이프 계열) | `codex exec --json -m <모델> --enable image_generation -s read-only -i <참조>… -` (프롬프트는 stdin) | `$CODEX_HOME/generated_images/<thread_id>/` |

## 관련 파일

| 역할 | 파일 |
|---|---|
| CLI 탐지·실행·결과 수집·Tauri command (`cli_agent_status`·`cli_generate_image`·`cli_complete_text`) | `src-tauri/src/cli_agent.rs` |
| 라우팅·실행기 주입 지점 (**Tauri 비의존 — MCP 에 번들됨**) | `src/lib/api/cliAgents.ts` |
| Tauri 실행기 등록(`main.tsx` 에서 1회)·상태 조회 | `src/lib/services/cliAgentService.ts` |
| 이미지·텍스트 경로 분기 | `src/lib/api/openrouter.ts` (`generateImagesViaCli`, `chatCompleteViaCli`) |
| 설정 필드 `cliAntigravity`·`cliCodex`·`codexModel` | `src/lib/api/providerKeys.ts`, 저장 `src/lib/storage.ts` (store `cli_antigravity_enabled`·`cli_codex_enabled`·`cli_codex_model`) |
| 설정 UI | `src/components/common/SettingsModal.tsx` |

## 라우팅 규칙

- **이미지**: 켜진 CLI 가 해당 제공사 모델을 맡으면 **직접 키·OpenRouter 보다 우선**한다(사용자가 구독 사용을 명시적으로 골랐다). `n` 장은 순차 호출(요청당 1장).
- **텍스트(분석·스케치 분석·문서 요약·채팅 요약)**: 맞는 API 키가 하나도 없을 때만 마지막 경로로 CLI(Antigravity 우선). chat 메시지를 `### ROLE` 블록으로 펼치고 이미지 파트는 순서대로 첨부 파일로 넘긴다.
- **번역은 CLI 로 보내지 않는다**(`allowCli: false`) — 요청당 수십 초라서. 키가 없으면 번역 실패 → 원문(한국어)으로 생성하며, CLI 이미지 모델은 한국어를 그대로 이해한다.
- `hasAnyApiKey` 는 CLI 플래그도 센다 — 키 없이 CLI 만 켜도 설정 모달이 자동으로 뜨지 않고 `!apiKey` 가드를 통과한다(`DIRECT_KEYS_ONLY_MARKER`).
- MCP(`mcp/src/env.ts`)는 CLI 플래그를 항상 false 로 둔다. 실행기가 없는 곳에서 CLI 경로로 가면 `getCliRunner` 가 명확한 오류를 던진다.

## 실측 (2026-12-11, agy 1.5.29)

- 내장 도구 `generate_image` 인자: `Prompt`·`ImagePaths`(참조 파일 경로 배열)·`AspectRatio`·`ImageName`. 모델·해상도·품질 인자는 없다 — 실제 이미지 모델은 확인 불가.
- 참조 이미지 1장 + 16:9 요청 → 참조 형태·화풍 유지, 결과 1344×756 JPG. 1:1 → 1024×1024.
- 소요: 33~65초(대부분 에이전트 오케스트레이션). `--effort low` 로 고정 지시문을 주면 약 33~40초.
- `ImageName` 을 지정하면 파일명이 `<ImageName>_<숫자>.jpg` — 결과 탐지에 이 접두사를 쓴다.
- 이미지 생성은 `image-generator` 서브에이전트가 맡고, 파일은 **부모 대화 폴더**에 저장됐다. 응답 문구가 "생성 중"이어도 파일은 프로세스 종료 전에 저장돼 있었다 — 그래도 종료를 완료 신호로 믿지 않고 최대 45초 폴더를 다시 확인한다.
- `-p` 모드에서 셸 명령은 자동 거부된다(`denied_actions`).
- 텍스트+이미지(분석) 경로: JSON 만 달라는 요청에 JSON 만 돌려줬다(16초).

### Codex (구독 일시중지 상태라 생성은 미검증)

- `generated_images/<폴더>` 이름 = 스레드 ID (세션 로그 `rollout-…-<thread_id>.jsonl` 과 일치) — 수집 규칙의 근거.
- `config.toml` 의 기본 모델(`gpt-6.1-sol`)은 ChatGPT 로그인에서 거부됐다 → **`-m` 을 항상 명시**(설정 "Codex 모델", 기본 `gpt-6-luna`).
- 구독이 멈춘 계정에서는 내장 `image_gen` 도구가 노출되지 않았다. 이때 지시문이 `IMAGE_TOOL_UNAVAILABLE` 을 답하게 해 구독·로그인 확인 오류로 바꾼다(API 키가 필요한 스크립트 대체 경로로 빠지지 않게 금지).
- 설정 경고(`item.type=error`)는 무시하고 `turn.failed`·최상위 `error` 만 실패로 본다.

## 함정

- **결과 탐지는 폴더 최상위만 본다** — `.user_uploaded`·`.system_generated` 에 참조 사본이 들어갈 수 있어 "가장 새 이미지"로 찾으면 참조를 결과로 돌려준다.
- Finder 로 띄운 macOS 앱 PATH 에는 `~/.local/bin` 이 없다 → 로그인 셸 PATH(`$SHELL -ilc`)로 찾고, 자식 프로세스에도 그 PATH 를 넘긴다.
- 출력은 파이프가 아니라 작업 폴더 파일로 받는다(파이프가 차서 멈추지 않게). 작업 폴더(`$TMPDIR/ai-style-studio-cli/…`)는 끝나면 지운다. 제한 시간 기본 360초 초과 시 프로세스를 죽인다.
- UI 의 해상도·품질·투명 배경 선택은 CLI 경로에서 반영되지 않는다(투명 배경은 Codex 에만 문구로 요청). 취소(`signal`)는 다음 장 시작 전에만 확인한다 — 진행 중인 CLI 호출은 끝까지 돈다.
- 구독 CLI 를 앱 백엔드로 쓰는 것은 개인 PC 용도 기준이다. 배포판 기본 기능으로 내세우기 전에 각 서비스 약관을 확인할 것.

## 수동 통합 테스트 (구독 쿼터 사용)

```
cd src-tauri
SS_CLI_BACKEND=antigravity cargo test --lib real_cli_generates_image -- --ignored --nocapture
SS_CLI_IMAGE=<이미지> cargo test --lib real_cli_answers_about_image -- --ignored --nocapture
SS_CLI_BACKEND=codex SS_CLI_MODEL=gpt-6-luna cargo test --lib real_cli_generates_image -- --ignored --nocapture   # Codex 구독 재개 후
```
