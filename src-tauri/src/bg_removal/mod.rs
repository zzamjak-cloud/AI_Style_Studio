//! AI 배경 제거 — QuickFolder(같은 저작자)의 `image_ops/background_ai` 를 옮겨 왔다.
//!
//! - `runtime`: ONNX Runtime·모델 내려받기, 검증, 세션 관리
//! - `models`: 모델 카탈로그(배포 URL, sha256, 전처리 규칙)
//! - `matte`: 전처리, 마스크 → 알파 합성(경계 정밀화·색 번짐 제거)
//!
//! 단색 배경은 프런트엔드의 `lib/imageTools/colorKey.ts` 가 더 정확하다.
//! → wiki/generator/post-process.md

mod matte;
mod models;
mod runtime;

use std::sync::{Arc, Mutex};

use base64::Engine;
use sha2::{Digest, Sha256};
use tauri::ipc::Channel;

type Result<T> = std::result::Result<T, String>;

/// 다운로드 진행률 (`stage`: "runtime" | "model")
#[derive(Clone, Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiBgDownloadProgress {
    pub stage: String,
    pub downloaded: u64,
    pub total: u64,
}

/// 후처리 옵션
#[derive(Clone, Copy, Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AiBgOptions {
    /// 잔여 반투명 제거 (0-100)
    pub cutoff: u8,
    /// 경계 선명도 (0-100, 높을수록 이진 마스크에 가까움)
    pub sharpness: u8,
    /// 원본 윤곽 기준 경계 정밀화
    pub refine_edges: bool,
    /// 경계 픽셀의 배경색 번짐 제거
    pub decontaminate: bool,
}

impl Default for AiBgOptions {
    fn default() -> Self {
        Self {
            cutoff: 5,
            sharpness: 0,
            refine_edges: false,
            decontaminate: true,
        }
    }
}

#[derive(Clone, Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiBgModelStatus {
    pub id: String,
    pub size_bytes: u64,
    pub installed: bool,
}

#[derive(Clone, Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiBgStatus {
    pub unsupported_reason: Option<String>,
    pub runtime_installed: bool,
    pub runtime_size_bytes: u64,
    pub models: Vec<AiBgModelStatus>,
}

fn resolve_model(id: &str) -> Result<&'static models::AiBgModel> {
    models::find_model(id).ok_or_else(|| format!("알 수 없는 AI 배경 제거 모델: {id}"))
}

/// 설치 상태 조회
#[tauri::command]
pub fn ai_bg_status() -> AiBgStatus {
    AiBgStatus {
        unsupported_reason: runtime::unsupported_reason(),
        runtime_installed: runtime::is_runtime_installed(),
        runtime_size_bytes: runtime::runtime_download_size(),
        models: models::MODELS
            .iter()
            .map(|m| AiBgModelStatus {
                id: m.id.to_string(),
                size_bytes: m.size_bytes,
                installed: runtime::is_model_installed(m),
            })
            .collect(),
    }
}

/// 런타임과 모델을 내려받는다 (이미 있으면 건너뜀)
#[tauri::command]
pub async fn ai_bg_install(model: String, on_progress: Channel<AiBgDownloadProgress>) -> Result<()> {
    let model = resolve_model(&model)?;
    tauri::async_runtime::spawn_blocking(move || {
        runtime::install(model, &|p| {
            let _ = on_progress.send(p);
        })
    })
    .await
    .map_err(|e| format!("AI 모델 설치 태스크 실패: {e}"))?
}

type MaskKey = ([u8; 32], &'static str);

/// 최근 마스크 몇 장만 보관 (1024² f32 = 4MB/장). 슬라이더를 움직일 때 추론을 다시 하지 않는다.
const MASK_CACHE_CAPACITY: usize = 6;
static MASK_CACHE: Mutex<Vec<(MaskKey, Arc<matte::Plane>)>> = Mutex::new(Vec::new());

fn mask_for(bytes: &[u8], img: &image::RgbaImage, model: &'static models::AiBgModel) -> Result<Arc<matte::Plane>> {
    let key: MaskKey = (Sha256::digest(bytes).into(), model.id);
    {
        let cache = MASK_CACHE.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((_, mask)) = cache.iter().find(|(k, _)| *k == key) {
            return Ok(mask.clone());
        }
    }

    let raw = runtime::run_model(model, matte::preprocess(img, model))?;
    let mask = Arc::new(matte::normalize_mask(raw, model));

    let mut cache = MASK_CACHE.lock().unwrap_or_else(|e| e.into_inner());
    if cache.len() >= MASK_CACHE_CAPACITY {
        cache.remove(0);
    }
    cache.push((key, mask.clone()));
    Ok(mask)
}

fn remove_background(bytes: &[u8], model: &'static models::AiBgModel, options: &AiBgOptions) -> Result<Vec<u8>> {
    let img = image::load_from_memory(bytes)
        .map_err(|e| format!("이미지 디코딩 실패: {e}"))?
        .to_rgba8();
    let mask = mask_for(bytes, &img, model)?;
    let mut out = Vec::new();
    matte::compose(&img, &mask, options)
        .write_to(&mut std::io::Cursor::new(&mut out), image::ImageFormat::Png)
        .map_err(|e| format!("PNG 인코딩 실패: {e}"))?;
    Ok(out)
}

/// 배경을 제거한 PNG(base64)를 돌려준다
#[tauri::command]
pub async fn ai_bg_remove(image_base64: String, model: String, options: AiBgOptions) -> Result<String> {
    let model = resolve_model(&model)?;
    tauri::async_runtime::spawn_blocking(move || {
        let engine = base64::engine::general_purpose::STANDARD;
        let bytes = engine
            .decode(image_base64)
            .map_err(|e| format!("base64 디코딩 실패: {e}"))?;
        remove_background(&bytes, model, &options).map(|png| engine.encode(png))
    })
    .await
    .map_err(|e| format!("AI 배경 제거 태스크 실패: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 설치된 모델로 실제 추론한다. 내려받지는 않는다.
    /// `SS_AI_BG_SAMPLE=<이미지> cargo test --release bg_removal -- --ignored --nocapture`
    #[test]
    #[ignore = "모델이 설치된 PC 에서만 실행한다"]
    fn removes_background_with_installed_models() {
        let path = std::env::var("SS_AI_BG_SAMPLE").expect("SS_AI_BG_SAMPLE 필요");
        let bytes = std::fs::read(&path).unwrap();
        let installed: Vec<_> = models::MODELS.iter().filter(|m| runtime::is_model_installed(m)).collect();
        assert!(!installed.is_empty(), "설치된 모델이 없습니다");
        for model in installed {
            let started = std::time::Instant::now();
            let png = remove_background(&bytes, model, &AiBgOptions::default()).unwrap();
            let first = started.elapsed();
            let started = std::time::Instant::now();
            remove_background(&bytes, model, &AiBgOptions::default()).unwrap();
            let out = image::load_from_memory(&png).unwrap().to_rgba8();
            let total = out.pixels().len() as f64;
            let clear = out.pixels().filter(|p| p[3] == 0).count() as f64 / total;
            let opaque = out.pixels().filter(|p| p[3] == 255).count() as f64 / total;
            eprintln!("[{}] 추론 {first:?}, 캐시 {:?}, 투명 {:.0}%, 불투명 {:.0}%", model.id, started.elapsed(), clear * 100.0, opaque * 100.0);
            std::fs::write(format!("{path}.{}.png", model.id), &png).unwrap();
            assert!(clear > 0.0 && opaque > 0.0);
        }
    }
}
