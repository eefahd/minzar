//! Error Level Analysis.
//!
//! Recompress the image at a known JPEG quality and measure how far each pixel
//! moves. Regions that have already been through more compression cycles than
//! their surroundings move less, so a splice or a retouched patch can show up
//! as a block at a different error level from the rest of the frame.
//!
//! ELA is suggestive, never conclusive: resizing, a second save, or a
//! low-quality original all shift the whole field. The UI presents it as one
//! signal among several for that reason.

use crate::error::AppResult;
use base64::Engine;
use image::{ImageEncoder, RgbImage};
use serde::Serialize;
use std::path::Path;

/// Long-edge cap for the returned overlay. Keeps the base64 payload sane and
/// costs nothing diagnostically — ELA is read as regions, not pixels.
const MAX_EDGE: u32 = 2048;

#[derive(Serialize, Debug, Clone)]
pub struct ElaResult {
    /// PNG overlay as a base64 payload, ready for a `data:` URL.
    pub png_base64: String,
    pub width: u32,
    pub height: u32,
    /// Largest per-channel difference found, before amplification (0-255).
    pub max_diff: u8,
    pub mean_diff: f32,
    /// Echoes the settings used, so the UI can label the overlay.
    pub quality: u8,
    pub amplify: u8,
    pub scaled: bool,
}

pub fn compute(path: &Path, quality: u8, amplify: u8) -> AppResult<ElaResult> {
    let quality = quality.clamp(1, 100);
    let amplify = amplify.clamp(1, 50);

    let original = image::ImageReader::open(path)?
        .with_guessed_format()?
        .decode()?
        .to_rgb8();

    let (w0, h0) = original.dimensions();
    let scaled = w0.max(h0) > MAX_EDGE;
    let original = if scaled {
        let ratio = MAX_EDGE as f32 / w0.max(h0) as f32;
        image::imageops::resize(
            &original,
            ((w0 as f32 * ratio) as u32).max(1),
            ((h0 as f32 * ratio) as u32).max(1),
            image::imageops::FilterType::Lanczos3,
        )
    } else {
        original
    };
    let (w, h) = original.dimensions();

    // Round-trip through JPEG at the chosen quality.
    let mut encoded = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut encoded, quality).write_image(
        original.as_raw(),
        w,
        h,
        image::ExtendedColorType::Rgb8,
    )?;
    let recompressed = image::load_from_memory_with_format(&encoded, image::ImageFormat::Jpeg)?
        .to_rgb8();

    let src = original.as_raw();
    let dst = recompressed.as_raw();

    let mut max_diff = 0u8;
    let mut sum_diff: u64 = 0;
    let mut out = RgbImage::new(w, h);
    let buf = out.as_mut();

    for i in 0..src.len() {
        let d = src[i].abs_diff(dst[i]);
        if d > max_diff {
            max_diff = d;
        }
        sum_diff += d as u64;
        buf[i] = d.saturating_mul(amplify);
    }

    let mean_diff = if src.is_empty() { 0.0 } else { sum_diff as f32 / src.len() as f32 };

    let mut png = Vec::new();
    image::codecs::png::PngEncoder::new(&mut png).write_image(
        out.as_raw(),
        w,
        h,
        image::ExtendedColorType::Rgb8,
    )?;

    Ok(ElaResult {
        png_base64: base64::engine::general_purpose::STANDARD.encode(&png),
        width: w,
        height: h,
        max_diff,
        mean_diff,
        quality,
        amplify,
        scaled,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::RgbImage;

    fn tmp(name: &str) -> std::path::PathBuf {
        let mut p = std::env::temp_dir();
        p.push(format!("minzar-ela-{}-{}", std::process::id(), name));
        p
    }

    #[test]
    fn produces_a_decodable_png_of_matching_size() {
        let p = tmp("in.png");
        RgbImage::from_fn(64, 48, |x, y| image::Rgb([(x * 4) as u8, (y * 5) as u8, 90]))
            .save(&p)
            .unwrap();

        let res = compute(&p, 90, 10).unwrap();
        assert_eq!((res.width, res.height), (64, 48));
        assert!(!res.scaled);

        let bytes = base64::engine::general_purpose::STANDARD
            .decode(&res.png_base64)
            .expect("output should be valid base64");
        let decoded = image::load_from_memory_with_format(&bytes, image::ImageFormat::Png).unwrap();
        assert_eq!(decoded.width(), 64);
        assert_eq!(decoded.height(), 48);
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn flat_colour_recompresses_almost_exactly() {
        // A uniform field survives JPEG nearly untouched, so its error level
        // should sit at essentially zero. This is the control case.
        let p = tmp("flat.png");
        RgbImage::from_pixel(64, 64, image::Rgb([120, 120, 120])).save(&p).unwrap();
        let res = compute(&p, 95, 1).unwrap();
        assert!(res.mean_diff < 2.0, "flat image had mean diff {}", res.mean_diff);
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn detailed_content_shows_more_error_than_flat_content() {
        // The signal ELA depends on: high-frequency detail must register a
        // larger recompression error than a flat field at the same quality.
        let flat = tmp("cmp-flat.png");
        RgbImage::from_pixel(96, 96, image::Rgb([128, 128, 128])).save(&flat).unwrap();

        let noisy = tmp("cmp-noisy.png");
        RgbImage::from_fn(96, 96, |x, y| {
            let v = if (x / 2 + y / 2) % 2 == 0 { 20 } else { 235 };
            image::Rgb([v, v, v])
        })
        .save(&noisy)
        .unwrap();

        let a = compute(&flat, 70, 1).unwrap();
        let b = compute(&noisy, 70, 1).unwrap();
        assert!(
            b.mean_diff > a.mean_diff,
            "detailed {} should exceed flat {}",
            b.mean_diff,
            a.mean_diff
        );
        let _ = std::fs::remove_file(flat);
        let _ = std::fs::remove_file(noisy);
    }

    #[test]
    fn large_images_are_scaled_down() {
        let p = tmp("big.png");
        RgbImage::from_fn(2600, 200, |x, y| image::Rgb([(x % 256) as u8, (y % 256) as u8, 0]))
            .save(&p)
            .unwrap();
        let res = compute(&p, 90, 5).unwrap();
        assert!(res.scaled);
        assert_eq!(res.width, MAX_EDGE);
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn parameters_are_clamped_to_valid_ranges() {
        let p = tmp("clamp.png");
        RgbImage::from_pixel(16, 16, image::Rgb([10, 20, 30])).save(&p).unwrap();
        // 0 is not a legal JPEG quality; the encoder would reject it.
        let res = compute(&p, 0, 200).unwrap();
        assert_eq!(res.quality, 1);
        assert_eq!(res.amplify, 50);
        let _ = std::fs::remove_file(p);
    }
}
