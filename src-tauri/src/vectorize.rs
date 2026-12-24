//! 래스터 이미지 → SVG (vtracer). 로고·아이콘처럼 평면적인 그림용이다.
//! → wiki/generator/post-process.md

use base64::Engine;
use vtracer::{Color, ColorImage, Config, FitMode, Preset};

#[derive(Clone, Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VectorizeOptions {
    /// true 면 곡선으로 다듬지 않고 픽셀 격자를 그대로 따른다 (픽셀아트용)
    pub pixel: bool,
    /// 쓸 색 (비우면 제한 없음). 색 고르기는 앱의 k-means(`pixelart/palette.ts`)가 한다 —
    /// vtracer 의 max_colors 는 흔한 색 위주로 골라 면적이 작은 강조색을 잃는다
    pub palette: Vec<[u8; 3]>,
    /// 이 크기(한 변 px)보다 작은 얼룩은 버린다
    pub filter_speckle: usize,
}

fn vectorize(bytes: &[u8], options: VectorizeOptions) -> Result<String, String> {
    let mut img = image::load_from_memory(bytes)
        .map_err(|e| format!("이미지 디코딩 실패: {e}"))?
        .to_rgba8();
    // SVG 면은 단색이라 반투명 경계를 표현하지 못한다. 그대로 넘기면 경계가 별도의 띠로 남으므로 이진화한다.
    for p in img.pixels_mut() {
        if p[3] < 128 {
            *p = image::Rgba([0, 0, 0, 0]);
        } else {
            p[3] = 255;
            // 추적 전에 색을 맞춰야 같은 색 면이 하나로 이어진다 (추적 뒤에 색만 바꾸면 도형 수가 그대로다)
            let nearest = options.palette.iter().min_by_key(|color| {
                (0..3).map(|c| (color[c] as i32 - p[c] as i32).pow(2)).sum::<i32>()
            });
            if let Some(color) = nearest {
                p.0[..3].copy_from_slice(color);
            }
        }
    }
    let (width, height) = img.dimensions();
    let source = ColorImage {
        pixels: img.into_raw(),
        width: width as usize,
        height: height as usize,
    };

    let mut config = Config::from_preset(Preset::Poster);
    config.palette = options.palette.iter().map(|&[r, g, b]| Color::new(r, g, b)).collect();
    config.filter_speckle = options.filter_speckle;
    config.optimize = 2;
    if options.pixel {
        config.mode = FitMode::Pixel;
    }
    let svg = config
        .build()
        .and_then(|pipeline| pipeline.to_svg(&source))
        .map_err(|e| format!("SVG 변환 실패: {e}"))?;
    // vtracer 는 viewBox 를 쓰지 않는다. 없으면 CSS·에디터에서 크기를 바꿀 때 그림이 따라 커지지 않는다.
    Ok(svg.replacen("<svg ", &format!("<svg viewBox=\"0 0 {width} {height}\" "), 1))
}

#[tauri::command]
pub async fn vectorize_image(image_base64: String, options: VectorizeOptions) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(image_base64)
            .map_err(|e| format!("base64 디코딩 실패: {e}"))?;
        vectorize(&bytes, options)
    })
    .await
    .map_err(|e| format!("SVG 변환 태스크 실패: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 투명 배경 위 빨간 원 (경계 1px 반투명)
    fn disc_png() -> Vec<u8> {
        let img = image::RgbaImage::from_fn(64, 64, |x, y| {
            let d = ((x as f32 - 31.5).powi(2) + (y as f32 - 31.5).powi(2)).sqrt();
            let a = ((21.0 - d).clamp(0.0, 1.0) * 255.0) as u8;
            image::Rgba([220, 30, 30, a])
        });
        let mut out = Vec::new();
        img.write_to(&mut std::io::Cursor::new(&mut out), image::ImageFormat::Png).unwrap();
        out
    }

    #[test]
    fn traces_one_shape_and_keeps_transparent_background() {
        for pixel in [false, true] {
            let svg = vectorize(&disc_png(), VectorizeOptions { pixel, palette: vec![], filter_speckle: 4 }).unwrap();
            assert!(svg.contains("viewBox=\"0 0 64 64\""), "{svg}");
            assert_eq!(svg.matches("<path").count(), 1, "배경 면이나 경계 띠가 생기면 안 된다: {svg}");
        }
    }

    /// `SS_SVG_SAMPLE=<이미지> cargo test --release vectorize -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn traces_sample_file() {
        let path = std::env::var("SS_SVG_SAMPLE").expect("SS_SVG_SAMPLE 필요");
        let started = std::time::Instant::now();
        let svg = vectorize(&std::fs::read(&path).unwrap(), VectorizeOptions { pixel: false, palette: vec![], filter_speckle: 4 }).unwrap();
        eprintln!("{:?}, {}KB, path {}개", started.elapsed(), svg.len() / 1024, svg.matches("<path").count());
        std::fs::write(format!("{path}.svg"), svg).unwrap();
    }
}
