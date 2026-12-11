//! 로컬 CLI 에이전트(구독) 기반 이미지 생성·텍스트 응답
//!
//! API 키 대신 사용자가 로그인해 둔 CLI 의 구독으로 생성한다.
//! - Antigravity CLI(`agy -p`): 내장 `generate_image` 도구(인자 `Prompt`·`ImagePaths`·`AspectRatio`·`ImageName`).
//!   결과는 작업 폴더가 아니라 `~/.gemini/antigravity-cli/brain/<conversation_id>/` 최상위에 저장된다.
//! - Codex CLI(`codex exec --json`): 내장 `image_gen` 도구. 결과는 `$CODEX_HOME/generated_images/<thread_id>/`.
//!   ChatGPT 구독 로그인일 때만 내장 도구가 열린다(API 키 로그인은 해당 없음).
//!
//! 두 CLI 모두 에이전트가 도구를 대신 부르는 구조라 모델·해상도를 파라미터로 고를 수 없고 요청당 1장이다.
//! 프로세스 종료를 완료 신호로 믿지 않는다 — 응답 문구가 "생성 중"이어도 파일이 남아 있을 수 있어
//! 정해진 폴더를 짧게 다시 확인한다. → wiki/api/cli-agents.md

use std::collections::HashSet;
use std::fs::File;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::OnceLock;
use std::time::{Duration, Instant, SystemTime};

use base64::Engine;

use crate::mcp_runtime::run_capture;

const IMAGE_EXTS: &[&str] = &["png", "jpg", "jpeg", "webp"];
/// 기본 제한 시간 — 실측 장당 30~70초(대부분 에이전트 오케스트레이션)
const DEFAULT_TIMEOUT_SECS: u64 = 360;
/// 프로세스가 끝난 뒤 결과 파일이 늦게 나타나는 경우를 기다리는 시간
const RESULT_GRACE: Duration = Duration::from_secs(45);

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Backend {
    Antigravity,
    Codex,
}

impl Backend {
    pub fn parse(id: &str) -> Result<Self, String> {
        match id {
            "antigravity" => Ok(Backend::Antigravity),
            "codex" => Ok(Backend::Codex),
            _ => Err(format!("알 수 없는 CLI 백엔드: {}", id)),
        }
    }

    fn bin_name(self) -> &'static str {
        match self {
            Backend::Antigravity => "agy",
            Backend::Codex => "codex",
        }
    }

    fn label(self) -> &'static str {
        match self {
            Backend::Antigravity => "Antigravity CLI",
            Backend::Codex => "Codex CLI",
        }
    }
}

#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliImageRequest {
    pub backend: String,
    pub prompt: String,
    pub aspect_ratio: Option<String>,
    /// 참조 이미지 data URL (또는 순수 base64)
    #[serde(default)]
    pub references: Vec<String>,
    /// 오케스트레이션 에이전트 모델 (Codex 는 필수 — config.toml 기본 모델이 ChatGPT 로그인에서 거부될 수 있다)
    pub model: Option<String>,
    pub timeout_secs: Option<u64>,
}

#[derive(Debug, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliTextRequest {
    pub backend: String,
    pub prompt: String,
    #[serde(default)]
    pub images: Vec<String>,
    pub model: Option<String>,
    pub timeout_secs: Option<u64>,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CliImage {
    pub base64: String,
    pub media_type: String,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CliBackendStatus {
    pub id: &'static str,
    pub label: &'static str,
    pub path: Option<String>,
    /// 사용자에게 보여 줄 로그인·구독 상태 설명
    pub note: String,
}

// ---------------------------------------------------------------------------
// 실행 파일 탐지 — Finder 로 띄운 macOS 앱 PATH 에는 ~/.local/bin·Homebrew 가 없다
// ---------------------------------------------------------------------------

/// 로그인 셸의 PATH (한 번만 구한다). 자식 CLI 가 node·git 등을 찾을 수 있게 넘겨 준다.
fn login_path() -> Option<&'static str> {
    static CACHE: OnceLock<Option<String>> = OnceLock::new();
    CACHE
        .get_or_init(|| {
            #[cfg(not(target_os = "windows"))]
            {
                let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".to_string());
                run_capture(Path::new(&shell), &["-ilc", "printf '%s' \"$PATH\""], Duration::from_secs(5))
                    .and_then(|out| out.lines().last().map(|l| l.trim().to_string()))
                    .filter(|p| !p.is_empty())
            }
            #[cfg(target_os = "windows")]
            {
                None
            }
        })
        .as_deref()
}

fn candidate_names(name: &str) -> Vec<String> {
    if cfg!(target_os = "windows") {
        vec![format!("{name}.exe"), format!("{name}.cmd"), name.to_string()]
    } else {
        vec![name.to_string()]
    }
}

pub fn find_cli(name: &str) -> Option<PathBuf> {
    let mut dirs_list: Vec<PathBuf> = Vec::new();
    if let Some(path) = std::env::var_os("PATH") {
        dirs_list.extend(std::env::split_paths(&path));
    }
    if let Some(path) = login_path() {
        dirs_list.extend(std::env::split_paths(path));
    }
    if let Some(home) = dirs::home_dir() {
        dirs_list.push(home.join(".local").join("bin"));
        dirs_list.push(home.join(".npm-global").join("bin"));
    }
    #[cfg(not(target_os = "windows"))]
    for dir in ["/opt/homebrew/bin", "/usr/local/bin"] {
        dirs_list.push(PathBuf::from(dir));
    }
    #[cfg(target_os = "windows")]
    if let Some(appdata) = std::env::var_os("APPDATA") {
        dirs_list.push(PathBuf::from(appdata).join("npm"));
    }
    let mut seen = HashSet::new();
    for dir in dirs_list.into_iter().filter(|d| seen.insert(d.clone())) {
        for file in candidate_names(name) {
            let candidate = dir.join(&file);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

fn codex_home() -> Option<PathBuf> {
    std::env::var_os("CODEX_HOME")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
        .or_else(|| dirs::home_dir().map(|h| h.join(".codex")))
}

fn agy_brain_dir() -> Option<PathBuf> {
    dirs::home_dir().map(|h| h.join(".gemini").join("antigravity-cli").join("brain"))
}

pub fn statuses() -> Vec<CliBackendStatus> {
    [Backend::Antigravity, Backend::Codex]
        .into_iter()
        .map(|backend| {
            let path = find_cli(backend.bin_name());
            let note = match (backend, &path) {
                (_, None) => format!("`{}` 실행 파일을 찾지 못했습니다", backend.bin_name()),
                (Backend::Antigravity, Some(_)) => "설치됨 — 로그인이 안 되어 있으면 터미널에서 `agy login`".to_string(),
                (Backend::Codex, Some(_)) => codex_auth_note(),
            };
            CliBackendStatus {
                id: match backend {
                    Backend::Antigravity => "antigravity",
                    Backend::Codex => "codex",
                },
                label: backend.label(),
                path: path.map(|p| p.display().to_string()),
                note,
            }
        })
        .collect()
}

/// `auth.json` 의 로그인 방식만 읽는다(토큰은 읽지 않는다)
fn codex_auth_note() -> String {
    let Some(file) = codex_home().map(|h| h.join("auth.json")) else {
        return "로그인 정보를 찾지 못했습니다 — `codex login`".to_string();
    };
    let mode = std::fs::read_to_string(&file)
        .ok()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .and_then(|v| v.get("auth_mode").and_then(|m| m.as_str()).map(str::to_string));
    match mode.as_deref() {
        Some("chatgpt") => "ChatGPT 로그인 — 구독이 활성일 때 내장 이미지 생성 사용".to_string(),
        Some(other) => format!("로그인 방식 `{other}` — 구독 이미지 생성은 ChatGPT 로그인(`codex login`)에서만 됩니다"),
        None => "로그인되어 있지 않습니다 — `codex login`".to_string(),
    }
}

// ---------------------------------------------------------------------------
// 공통: 작업 폴더·참조 파일·프로세스 실행
// ---------------------------------------------------------------------------

struct WorkDir(PathBuf);

impl WorkDir {
    fn create() -> Result<Self, String> {
        static COUNTER: AtomicU64 = AtomicU64::new(0);
        let stamp = SystemTime::now()
            .duration_since(SystemTime::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let dir = std::env::temp_dir()
            .join("ai-style-studio-cli")
            .join(format!("{}-{}-{}", stamp, std::process::id(), COUNTER.fetch_add(1, Ordering::Relaxed)));
        std::fs::create_dir_all(&dir).map_err(|e| format!("작업 폴더를 만들 수 없습니다: {e}"))?;
        Ok(WorkDir(dir))
    }
}

impl Drop for WorkDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// data URL → (확장자, 바이트)
fn decode_image(input: &str) -> Result<(&'static str, Vec<u8>), String> {
    let (mime, data) = match input.strip_prefix("data:").and_then(|rest| rest.split_once(',')) {
        Some((meta, data)) => (meta.split(';').next().unwrap_or("image/png").to_string(), data),
        None => ("image/png".to_string(), input),
    };
    let ext = match mime.as_str() {
        "image/jpeg" | "image/jpg" => "jpg",
        "image/webp" => "webp",
        _ => "png",
    };
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data.trim())
        .map_err(|e| format!("참조 이미지를 해석할 수 없습니다: {e}"))?;
    Ok((ext, bytes))
}

fn write_images(dir: &Path, images: &[String], prefix: &str) -> Result<Vec<PathBuf>, String> {
    images
        .iter()
        .enumerate()
        .map(|(i, img)| {
            let (ext, bytes) = decode_image(img)?;
            let path = dir.join(format!("{prefix}_{}.{ext}", i + 1));
            std::fs::write(&path, bytes).map_err(|e| format!("참조 이미지를 쓸 수 없습니다: {e}"))?;
            Ok(path)
        })
        .collect()
}

struct RunOutput {
    success: bool,
    stdout: String,
    stderr: String,
}

/// CLI 를 실행한다. 파이프가 차서 멈추지 않도록 출력은 작업 폴더의 파일로 받는다.
fn run_cli(program: &Path, args: &[String], stdin_text: Option<&str>, cwd: &Path, timeout: Duration) -> Result<RunOutput, String> {
    let out_path = cwd.join(".stdout");
    let err_path = cwd.join(".stderr");
    let stdout = File::create(&out_path).map_err(|e| e.to_string())?;
    let stderr = File::create(&err_path).map_err(|e| e.to_string())?;

    let is_cmd_script = program
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("cmd") || e.eq_ignore_ascii_case("bat"));
    let mut command = if is_cmd_script {
        let mut c = Command::new("cmd");
        c.arg("/C").arg(program);
        c
    } else {
        Command::new(program)
    };
    command
        .args(args)
        .current_dir(cwd)
        .stdin(if stdin_text.is_some() { Stdio::piped() } else { Stdio::null() })
        .stdout(Stdio::from(stdout))
        .stderr(Stdio::from(stderr));
    if let Some(path) = login_path() {
        command.env("PATH", path);
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }

    let mut child = command
        .spawn()
        .map_err(|e| format!("{} 실행 실패: {e}", program.display()))?;
    if let Some(text) = stdin_text {
        if let Some(mut pipe) = child.stdin.take() {
            let _ = pipe.write_all(text.as_bytes());
        }
    }

    let started = Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) if started.elapsed() < timeout => std::thread::sleep(Duration::from_millis(200)),
            Ok(None) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(format!("CLI 응답 시간 초과 ({}초)", timeout.as_secs()));
            }
            Err(e) => return Err(format!("CLI 상태 확인 실패: {e}")),
        }
    };

    let read = |p: &Path| {
        let mut s = String::new();
        let _ = File::open(p).and_then(|mut f| f.read_to_string(&mut s));
        s
    };
    Ok(RunOutput {
        success: status.success(),
        stdout: read(&out_path),
        stderr: read(&err_path),
    })
}

fn tail(text: &str, max: usize) -> String {
    let trimmed = text.trim();
    let start = trimmed.char_indices().rev().nth(max).map(|(i, _)| i).unwrap_or(0);
    trimmed[start..].to_string()
}

fn is_image(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| IMAGE_EXTS.contains(&e.to_ascii_lowercase().as_str()))
}

/// 폴더 최상위의 이미지 중 `since` 이후 수정된 것 (하위 폴더 — 업로드 사본·시스템 기록 — 은 보지 않는다)
fn new_images_in(dir: &Path, since: SystemTime) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut found: Vec<(SystemTime, PathBuf)> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_file() && is_image(p))
        .filter_map(|p| {
            let modified = std::fs::metadata(&p).and_then(|m| m.modified()).ok()?;
            (modified >= since).then_some((modified, p))
        })
        .collect();
    found.sort();
    found.into_iter().map(|(_, p)| p).collect()
}

fn wait_for_images(dirs: impl Fn() -> Vec<PathBuf>, since: SystemTime, prefer_prefix: Option<&str>) -> Vec<PathBuf> {
    let deadline = Instant::now() + RESULT_GRACE;
    loop {
        let mut found: Vec<PathBuf> = dirs().iter().flat_map(|d| new_images_in(d, since)).collect();
        if let Some(prefix) = prefer_prefix {
            let preferred: Vec<PathBuf> = found
                .iter()
                .filter(|p| p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with(prefix)))
                .cloned()
                .collect();
            if !preferred.is_empty() {
                found = preferred;
            }
        }
        if !found.is_empty() || Instant::now() >= deadline {
            return found;
        }
        std::thread::sleep(Duration::from_millis(500));
    }
}

fn load_images(paths: &[PathBuf]) -> Result<Vec<CliImage>, String> {
    paths
        .iter()
        .map(|p| {
            let bytes = std::fs::read(p).map_err(|e| format!("결과 이미지를 읽을 수 없습니다: {e}"))?;
            let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("png").to_ascii_lowercase();
            let media_type = match ext.as_str() {
                "jpg" | "jpeg" => "image/jpeg",
                "webp" => "image/webp",
                _ => "image/png",
            };
            Ok(CliImage {
                base64: base64::engine::general_purpose::STANDARD.encode(bytes),
                media_type: media_type.to_string(),
            })
        })
        .collect()
}

fn timeout_of(secs: Option<u64>) -> Duration {
    Duration::from_secs(secs.unwrap_or(DEFAULT_TIMEOUT_SECS).clamp(30, 1800))
}

fn path_list(paths: &[PathBuf]) -> String {
    paths
        .iter()
        .map(|p| format!("\"{}\"", p.display()))
        .collect::<Vec<_>>()
        .join(", ")
}

// ---------------------------------------------------------------------------
// Antigravity
// ---------------------------------------------------------------------------

#[derive(Debug)]
struct AgyResult {
    conversation_id: String,
    response: String,
}

/// `--output-format json` 결과(한 줄 JSON). 앞뒤에 다른 줄이 섞여도 마지막 JSON 줄을 쓴다.
fn parse_agy_output(out: &RunOutput) -> Result<AgyResult, String> {
    let value = out
        .stdout
        .lines()
        .rev()
        .filter(|l| l.trim_start().starts_with('{'))
        .find_map(|l| serde_json::from_str::<serde_json::Value>(l.trim()).ok())
        .ok_or_else(|| {
            format!(
                "Antigravity CLI 응답을 해석할 수 없습니다{}. 터미널에서 `agy login` 상태를 확인하세요. {}",
                if out.success { "" } else { " (비정상 종료)" },
                tail(if out.stderr.trim().is_empty() { &out.stdout } else { &out.stderr }, 400)
            )
        })?;
    let text = |k: &str| value.get(k).and_then(|v| v.as_str()).unwrap_or("").to_string();
    let status = text("status");
    let response = text("response");
    if status != "SUCCESS" {
        let detail = if response.is_empty() { tail(&out.stdout, 400) } else { response };
        return Err(format!("Antigravity CLI 실패 ({status}): {detail}"));
    }
    Ok(AgyResult {
        conversation_id: text("conversation_id"),
        response,
    })
}

fn agy_args(text: String, model: Option<&str>, timeout: Duration) -> Vec<String> {
    let mut args = vec![
        "-p".to_string(),
        text,
        "--output-format".to_string(),
        "json".to_string(),
        "--effort".to_string(),
        "low".to_string(),
        "--mode".to_string(),
        "accept-edits".to_string(),
        "--print-timeout".to_string(),
        format!("{}s", timeout.as_secs().saturating_sub(10).max(20)),
    ];
    if let Some(m) = model.filter(|m| !m.trim().is_empty()) {
        args.push("--model".to_string());
        args.push(m.trim().to_string());
    }
    args
}

/// 대화 폴더와 그 대화가 띄운 서브에이전트 폴더 (이미지 생성은 `image-generator` 서브에이전트가 맡는다)
fn agy_result_dirs(conversation_id: &str) -> Vec<PathBuf> {
    let Some(brain) = agy_brain_dir() else {
        return Vec::new();
    };
    let root = brain.join(conversation_id);
    let mut dirs_list = vec![root.clone()];
    if let Ok(entries) = std::fs::read_dir(root.join(".system_generated").join("subagents")) {
        for entry in entries.flatten() {
            let sub = std::fs::read_to_string(entry.path())
                .ok()
                .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
                .and_then(|v| v.get("conversationId").and_then(|c| c.as_str()).map(str::to_string));
            if let Some(id) = sub.filter(|id| !id.contains(['/', '\\', '.'])) {
                dirs_list.push(brain.join(id));
            }
        }
    }
    dirs_list
}

fn agy_image(req: &CliImageRequest, program: &Path) -> Result<Vec<CliImage>, String> {
    let work = WorkDir::create()?;
    let refs = write_images(&work.0, &req.references, "ref")?;
    let image_name = format!(
        "ss_{}",
        SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0)
    );
    let mut lines = vec![
        "You are an image generation backend. Make exactly one generate_image call and nothing else \
         (no shell commands, no file edits, no verification, no questions)."
            .to_string(),
        "generate_image arguments:".to_string(),
        format!("- ImageName: {image_name}"),
    ];
    if let Some(ar) = req.aspect_ratio.as_deref().filter(|a| !a.is_empty()) {
        lines.push(format!("- AspectRatio: {ar}"));
    }
    if !refs.is_empty() {
        lines.push(format!("- ImagePaths: [{}]", path_list(&refs)));
    }
    lines.push("- Prompt: the text between <prompt> tags, verbatim.".to_string());
    lines.push(format!("<prompt>\n{}\n</prompt>", req.prompt.trim()));
    lines.push("After the call returns, reply with only the saved absolute file path.".to_string());

    let timeout = timeout_of(req.timeout_secs);
    // 파일 시각 해상도·시계 오차 여유
    let since = SystemTime::now() - Duration::from_secs(2);
    let out = run_cli(program, &agy_args(lines.join("\n"), req.model.as_deref(), timeout), None, &work.0, timeout)?;
    let result = parse_agy_output(&out)?;
    if result.conversation_id.is_empty() {
        return Err("Antigravity CLI 응답에 대화 ID 가 없습니다".to_string());
    }
    let found = wait_for_images(|| agy_result_dirs(&result.conversation_id), since, Some(&image_name));
    if found.is_empty() {
        return Err(format!("Antigravity 가 이미지를 만들지 않았습니다: {}", tail(&result.response, 400)));
    }
    // 한 번의 호출로 여러 장이 나오면 지정한 이름의 마지막 결과만 쓴다 (요청당 1장 계약)
    load_images(&found[found.len() - 1..])
}

fn agy_text(req: &CliTextRequest, program: &Path) -> Result<String, String> {
    let work = WorkDir::create()?;
    let images = write_images(&work.0, &req.images, "input")?;
    let mut text = String::from(
        "Act as a plain text-completion API. Do not run shell commands, create or edit files, generate images, \
         or ask questions. Reply with only the answer to the request — no preamble, no commentary, no progress messages.\n",
    );
    if !images.is_empty() {
        text.push_str(&format!(
            "The request comes with {} image(s). View these files first, in this order, and treat them as the attached images: [{}]\n",
            images.len(),
            path_list(&images)
        ));
    }
    text.push_str("<request>\n");
    text.push_str(req.prompt.trim());
    text.push_str("\n</request>");

    let timeout = timeout_of(req.timeout_secs);
    let out = run_cli(program, &agy_args(text, req.model.as_deref(), timeout), None, &work.0, timeout)?;
    let result = parse_agy_output(&out)?;
    if result.response.trim().is_empty() {
        return Err("Antigravity CLI 응답이 비어 있습니다".to_string());
    }
    Ok(result.response)
}

// ---------------------------------------------------------------------------
// Codex
// ---------------------------------------------------------------------------

const CODEX_TOOL_MISSING: &str = "IMAGE_TOOL_UNAVAILABLE";

#[derive(Debug)]
struct CodexResult {
    thread_id: String,
    last_message: String,
}

/// `codex exec --json` 이벤트(JSONL) 해석. 설정 경고(`item.type=error`)는 무시하고 턴 실패만 오류로 본다.
fn parse_codex_output(out: &RunOutput) -> Result<CodexResult, String> {
    let mut thread_id = String::new();
    let mut last_message = String::new();
    let mut failure: Option<String> = None;
    for line in out.stdout.lines() {
        let Ok(event) = serde_json::from_str::<serde_json::Value>(line.trim()) else {
            continue;
        };
        let kind = event.get("type").and_then(|t| t.as_str()).unwrap_or("");
        match kind {
            "thread.started" => {
                thread_id = event.get("thread_id").and_then(|t| t.as_str()).unwrap_or("").to_string();
            }
            "item.completed" => {
                let item = event.get("item");
                if item.and_then(|i| i.get("type")).and_then(|t| t.as_str()) == Some("agent_message") {
                    if let Some(text) = item.and_then(|i| i.get("text")).and_then(|t| t.as_str()) {
                        last_message = text.to_string();
                    }
                }
            }
            "turn.failed" => {
                failure = event
                    .get("error")
                    .and_then(|e| e.get("message"))
                    .and_then(|m| m.as_str())
                    .map(str::to_string)
                    .or(failure);
            }
            "error" => {
                if failure.is_none() {
                    failure = event.get("message").and_then(|m| m.as_str()).map(str::to_string);
                }
            }
            _ => {}
        }
    }
    if let Some(message) = failure {
        return Err(format!("Codex CLI 실패: {message}"));
    }
    if thread_id.is_empty() {
        return Err(format!(
            "Codex CLI 응답을 해석할 수 없습니다. 터미널에서 `codex login` 상태를 확인하세요. {}",
            tail(if out.stderr.trim().is_empty() { &out.stdout } else { &out.stderr }, 400)
        ));
    }
    Ok(CodexResult { thread_id, last_message })
}

fn codex_args(model: Option<&str>, cwd: &Path, images: &[PathBuf], enable_image_gen: bool) -> Result<Vec<String>, String> {
    let model = model
        .map(str::trim)
        .filter(|m| !m.is_empty())
        .ok_or("Codex 모델이 비어 있습니다. 설정에서 Codex 모델을 입력하세요.")?;
    let mut args = vec![
        "exec".to_string(),
        "--json".to_string(),
        "--skip-git-repo-check".to_string(),
        "-s".to_string(),
        "read-only".to_string(),
        "-C".to_string(),
        cwd.display().to_string(),
        "-m".to_string(),
        model.to_string(),
    ];
    if enable_image_gen {
        args.push("--enable".to_string());
        args.push("image_generation".to_string());
    }
    for image in images {
        args.push("-i".to_string());
        args.push(image.display().to_string());
    }
    // `-i` 가 여러 값을 받으므로 프롬프트는 위치 인자가 아니라 stdin 으로 넘긴다
    args.push("-".to_string());
    Ok(args)
}

fn codex_image(req: &CliImageRequest, program: &Path) -> Result<Vec<CliImage>, String> {
    let work = WorkDir::create()?;
    let refs = write_images(&work.0, &req.references, "ref")?;
    let mut lines = vec![format!(
        "Use the built-in image_gen tool exactly once, then stop. Do not run shell commands, write scripts, \
         or use any CLI/API fallback. If the image_gen tool is not available, reply exactly {CODEX_TOOL_MISSING}."
    )];
    if !refs.is_empty() {
        lines.push("The attached images are reference images — follow their style, characters and details.".to_string());
    }
    if let Some(ar) = req.aspect_ratio.as_deref().filter(|a| !a.is_empty()) {
        lines.push(format!("Aspect ratio: {ar}."));
    }
    lines.push(format!("Image prompt:\n{}", req.prompt.trim()));

    let timeout = timeout_of(req.timeout_secs);
    let since = SystemTime::now() - Duration::from_secs(2);
    let args = codex_args(req.model.as_deref(), &work.0, &refs, true)?;
    let out = run_cli(program, &args, Some(&lines.join("\n")), &work.0, timeout)?;
    let result = parse_codex_output(&out)?;
    if result.last_message.contains(CODEX_TOOL_MISSING) {
        return Err(
            "Codex 에 내장 이미지 생성 도구가 열리지 않았습니다. ChatGPT 구독 로그인(`codex login`)과 구독 상태를 확인하세요."
                .to_string(),
        );
    }
    let thread_id = result.thread_id.clone();
    if thread_id.contains(['/', '\\', '.']) {
        return Err("Codex 스레드 ID 가 올바르지 않습니다".to_string());
    }
    let found = wait_for_images(
        || codex_home().map(|h| vec![h.join("generated_images").join(&thread_id)]).unwrap_or_default(),
        since,
        None,
    );
    if found.is_empty() {
        return Err(format!("Codex 가 이미지를 만들지 않았습니다: {}", tail(&result.last_message, 400)));
    }
    load_images(&found[found.len() - 1..])
}

fn codex_text(req: &CliTextRequest, program: &Path) -> Result<String, String> {
    let work = WorkDir::create()?;
    let images = write_images(&work.0, &req.images, "input")?;
    let text = format!(
        "Act as a plain text-completion API. Do not run shell commands, edit files or generate images. \
         Reply with only the answer to the request — no preamble or commentary.{}\n<request>\n{}\n</request>",
        if images.is_empty() { "" } else { " The attached images belong to the request, in order." },
        req.prompt.trim()
    );
    let timeout = timeout_of(req.timeout_secs);
    let args = codex_args(req.model.as_deref(), &work.0, &images, false)?;
    let out = run_cli(program, &args, Some(&text), &work.0, timeout)?;
    let result = parse_codex_output(&out)?;
    if result.last_message.trim().is_empty() {
        return Err("Codex CLI 응답이 비어 있습니다".to_string());
    }
    Ok(result.last_message)
}

// ---------------------------------------------------------------------------
// 진입점
// ---------------------------------------------------------------------------

fn program_for(backend: Backend) -> Result<PathBuf, String> {
    find_cli(backend.bin_name()).ok_or_else(|| {
        format!(
            "{} (`{}`) 를 찾지 못했습니다. 설치 후 터미널에서 로그인하세요.",
            backend.label(),
            backend.bin_name()
        )
    })
}

pub fn generate_image(req: &CliImageRequest) -> Result<Vec<CliImage>, String> {
    let backend = Backend::parse(&req.backend)?;
    let program = program_for(backend)?;
    match backend {
        Backend::Antigravity => agy_image(req, &program),
        Backend::Codex => codex_image(req, &program),
    }
}

pub fn complete_text(req: &CliTextRequest) -> Result<String, String> {
    let backend = Backend::parse(&req.backend)?;
    let program = program_for(backend)?;
    match backend {
        Backend::Antigravity => agy_text(req, &program),
        Backend::Codex => codex_text(req, &program),
    }
}

#[tauri::command]
pub async fn cli_agent_status() -> Result<Vec<CliBackendStatus>, String> {
    tauri::async_runtime::spawn_blocking(statuses)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn cli_generate_image(request: CliImageRequest) -> Result<Vec<CliImage>, String> {
    tauri::async_runtime::spawn_blocking(move || generate_image(&request))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn cli_complete_text(request: CliTextRequest) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || complete_text(&request))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn out(stdout: &str) -> RunOutput {
        RunOutput {
            success: true,
            stdout: stdout.to_string(),
            stderr: String::new(),
        }
    }

    #[test]
    fn parses_agy_json_and_failure() {
        let ok = parse_agy_output(&out(
            "noise\n{\"conversation_id\":\"abc\",\"status\":\"SUCCESS\",\"response\":\"/x/a.jpg\"}\n",
        ))
        .unwrap();
        assert_eq!(ok.conversation_id, "abc");
        assert_eq!(ok.response, "/x/a.jpg");
        assert!(parse_agy_output(&out("{\"status\":\"ERROR\",\"response\":\"quota\"}")).is_err());
        assert!(parse_agy_output(&out("not json")).is_err());
    }

    #[test]
    fn codex_ignores_config_warnings_but_reports_turn_failure() {
        let ok = parse_codex_output(&out(concat!(
            "{\"type\":\"thread.started\",\"thread_id\":\"t1\"}\n",
            "{\"type\":\"item.completed\",\"item\":{\"type\":\"error\",\"message\":\"config warning\"}}\n",
            "{\"type\":\"item.completed\",\"item\":{\"type\":\"agent_message\",\"text\":\"done\"}}\n",
        )))
        .unwrap();
        assert_eq!(ok.thread_id, "t1");
        assert_eq!(ok.last_message, "done");

        let failed = parse_codex_output(&out(concat!(
            "{\"type\":\"thread.started\",\"thread_id\":\"t1\"}\n",
            "{\"type\":\"error\",\"message\":\"model not supported\"}\n",
            "{\"type\":\"turn.failed\",\"error\":{\"message\":\"model not supported\"}}\n",
        )));
        assert!(failed.unwrap_err().contains("model not supported"));
    }

    #[test]
    fn codex_prompt_goes_to_stdin_after_images() {
        let args = codex_args(Some("gpt-x"), Path::new("/w"), &[PathBuf::from("/w/ref_1.png")], true).unwrap();
        assert_eq!(args.last().unwrap(), "-");
        let i = args.iter().position(|a| a == "-i").unwrap();
        assert_eq!(args[i + 1], "/w/ref_1.png");
        assert!(codex_args(None, Path::new("/w"), &[], true).is_err());
    }

    #[test]
    fn finds_only_new_top_level_images() {
        let dir = std::env::temp_dir().join(format!("ss-cli-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join(".user_uploaded")).unwrap();
        std::fs::write(dir.join(".user_uploaded").join("ref.png"), b"x").unwrap();
        std::fs::write(dir.join("note.txt"), b"x").unwrap();
        let since = SystemTime::now() - Duration::from_secs(2);
        std::fs::write(dir.join("ss_1_123.jpg"), b"x").unwrap();
        std::fs::write(dir.join("other.png"), b"x").unwrap();
        let found = wait_for_images(|| vec![dir.clone()], since, Some("ss_1"));
        assert_eq!(found, vec![dir.join("ss_1_123.jpg")]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// `cliAgentService.ts` 가 invoke 로 보내는 모양 그대로 (null·빈 배열 포함)
    #[test]
    fn deserializes_frontend_payloads() {
        let image: CliImageRequest = serde_json::from_str(
            r#"{"backend":"antigravity","prompt":"p","aspectRatio":null,"references":[],"model":null}"#,
        )
        .unwrap();
        assert_eq!(image.backend, "antigravity");
        assert!(image.aspect_ratio.is_none() && image.model.is_none() && image.timeout_secs.is_none());
        let image: CliImageRequest = serde_json::from_str(
            r#"{"backend":"codex","prompt":"p","aspectRatio":"16:9","references":["data:image/png;base64,aGk="],"model":"gpt-6-luna"}"#,
        )
        .unwrap();
        assert_eq!(image.aspect_ratio.as_deref(), Some("16:9"));
        assert_eq!(image.references.len(), 1);
        let text: CliTextRequest =
            serde_json::from_str(r#"{"backend":"antigravity","prompt":"p","images":[],"model":null}"#).unwrap();
        assert!(text.images.is_empty());
    }

    #[test]
    fn decodes_data_url_extension() {
        let (ext, bytes) = decode_image("data:image/jpeg;base64,aGk=").unwrap();
        assert_eq!((ext, bytes.as_slice()), ("jpg", b"hi".as_slice()));
        assert_eq!(decode_image("aGk=").unwrap().0, "png");
    }

    /// 실제 CLI 로 1장 생성 — 구독 쿼터를 쓰므로 수동 실행만:
    /// `SS_CLI_BACKEND=antigravity cargo test --lib real_cli_generates_image -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn real_cli_generates_image() {
        let backend = std::env::var("SS_CLI_BACKEND").unwrap_or_else(|_| "antigravity".to_string());
        let images = generate_image(&CliImageRequest {
            backend,
            prompt: "A flat game icon of a yellow star on a pure white background.".to_string(),
            aspect_ratio: Some("1:1".to_string()),
            references: Vec::new(),
            model: std::env::var("SS_CLI_MODEL").ok(),
            timeout_secs: Some(300),
        })
        .unwrap();
        assert_eq!(images.len(), 1);
        assert!(images[0].base64.len() > 1000);
    }

    /// 실제 CLI 로 이미지 첨부 텍스트(분석) 1회 — `SS_CLI_IMAGE=<png|jpg 경로>` 필요
    #[test]
    #[ignore]
    fn real_cli_answers_about_image() {
        let backend = std::env::var("SS_CLI_BACKEND").unwrap_or_else(|_| "antigravity".to_string());
        let path = std::env::var("SS_CLI_IMAGE").expect("SS_CLI_IMAGE");
        let bytes = std::fs::read(&path).unwrap();
        let data_url = format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes));
        let text = complete_text(&CliTextRequest {
            backend,
            prompt: "### USER\n[attached image #1]\nDescribe the main object. Respond with only JSON: {\"object\": string, \"main_color\": string}".to_string(),
            images: vec![data_url],
            model: std::env::var("SS_CLI_MODEL").ok(),
            timeout_secs: Some(300),
        })
        .unwrap();
        println!("CLI_TEXT<<{text}>>");
        assert!(text.contains('{'));
    }
}
