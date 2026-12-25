//! Per-channel histogram from decoded pixels.

use crate::error::AppResult;
use serde::Serialize;
use std::path::Path;

/// Above this many pixels we sample rather than read every pixel. A histogram
/// is a distribution estimate, so a regular stride over millions of pixels is
/// visually indistinguishable from the full count and far quicker.
const FULL_SCAN_LIMIT: u64 = 4_000_000;

#[derive(Serialize, Debug, Clone)]
pub struct Histogram {
    pub r: Vec<u32>,
    pub g: Vec<u32>,
    pub b: Vec<u32>,
    pub luma: Vec<u32>,
    /// Pixels actually sampled (may be less than the image's pixel count).
    pub sampled: u64,
    pub total_pixels: u64,
    /// True when a stride was used instead of reading every pixel.
    pub subsampled: bool,
    pub clipped_shadows: u64,
    pub clipped_highlights: u64,
    /// Distinct luma levels present — a low count on a large image is a
    /// fingerprint of heavy processing or a limited-palette source.
    pub distinct_luma: u32,
}

pub fn compute(path: &Path) -> AppResult<Histogram> {
    let img = image::ImageReader::open(path)?
        .with_guessed_format()?
        .decode()?
        .to_rgb8();

    let (w, h) = img.dimensions();
    let total = w as u64 * h as u64;

    // Stride is chosen so the sample count lands just under the limit.
    let step = if total > FULL_SCAN_LIMIT {
        (total as f64 / FULL_SCAN_LIMIT as f64).sqrt().ceil() as u32
    } else {
        1
    };

    let mut r = vec![0u32; 256];
    let mut g = vec![0u32; 256];
    let mut b = vec![0u32; 256];
    let mut luma = vec![0u32; 256];
    let mut sampled: u64 = 0;

    let raw = img.as_raw();
    for y in (0..h).step_by(step as usize) {
        for x in (0..w).step_by(step as usize) {
            let i = ((y as usize * w as usize) + x as usize) * 3;
            let (pr, pg, pb) = (raw[i], raw[i + 1], raw[i + 2]);
            r[pr as usize] += 1;
            g[pg as usize] += 1;
            b[pb as usize] += 1;
            // Rec. 601 luma, matching what most photo tools display.
            let l = (0.299 * pr as f32 + 0.587 * pg as f32 + 0.114 * pb as f32).round();
            luma[(l as u32).min(255) as usize] += 1;
            sampled += 1;
        }
    }

    let clipped_shadows = luma[0] as u64;
    let clipped_highlights = luma[255] as u64;
    let distinct_luma = luma.iter().filter(|&&c| c > 0).count() as u32;

    Ok(Histogram {
        r,
        g,
        b,
        luma,
        sampled,
        total_pixels: total,
        subsampled: step > 1,
        clipped_shadows,
        clipped_highlights,
        distinct_luma,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::RgbImage;

    fn tmp(name: &str) -> std::path::PathBuf {
        let mut p = std::env::temp_dir();
        p.push(format!("minzar-hist-{}-{}", std::process::id(), name));
        p
    }

    #[test]
    fn solid_black_fills_the_zero_bin_only() {
        let p = tmp("black.png");
        RgbImage::from_pixel(20, 10, image::Rgb([0, 0, 0])).save(&p).unwrap();
        let hist = compute(&p).unwrap();

        assert_eq!(hist.total_pixels, 200);
        assert_eq!(hist.sampled, 200);
        assert!(!hist.subsampled);
        assert_eq!(hist.r[0], 200);
        assert_eq!(hist.r[1..].iter().sum::<u32>(), 0);
        assert_eq!(hist.luma[0], 200);
        assert_eq!(hist.clipped_shadows, 200);
        assert_eq!(hist.clipped_highlights, 0);
        assert_eq!(hist.distinct_luma, 1);
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn solid_white_registers_as_clipped_highlights() {
        let p = tmp("white.png");
        RgbImage::from_pixel(8, 8, image::Rgb([255, 255, 255])).save(&p).unwrap();
        let hist = compute(&p).unwrap();
        assert_eq!(hist.luma[255], 64);
        assert_eq!(hist.clipped_highlights, 64);
        assert_eq!(hist.clipped_shadows, 0);
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn channels_are_counted_independently() {
        // Pure red: R saturated, G and B at zero. A histogram that collapsed
        // channels together would not show this split.
        let p = tmp("red.png");
        RgbImage::from_pixel(4, 4, image::Rgb([255, 0, 0])).save(&p).unwrap();
        let hist = compute(&p).unwrap();
        assert_eq!(hist.r[255], 16);
        assert_eq!(hist.g[0], 16);
        assert_eq!(hist.b[0], 16);
        // Rec.601 luma of pure red is 0.299 → 76.
        assert_eq!(hist.luma[76], 16);
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn every_bin_array_is_256_long() {
        let p = tmp("dims.png");
        RgbImage::from_pixel(2, 2, image::Rgb([1, 2, 3])).save(&p).unwrap();
        let hist = compute(&p).unwrap();
        for (name, ch) in [("r", &hist.r), ("g", &hist.g), ("b", &hist.b), ("luma", &hist.luma)] {
            assert_eq!(ch.len(), 256, "{} channel wrong length", name);
        }
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn counts_sum_to_the_sampled_total() {
        let p = tmp("gradient.png");
        RgbImage::from_fn(64, 64, |x, y| image::Rgb([x as u8 * 4, y as u8 * 4, 100]))
            .save(&p)
            .unwrap();
        let hist = compute(&p).unwrap();
        assert_eq!(hist.r.iter().map(|&c| c as u64).sum::<u64>(), hist.sampled);
        assert_eq!(hist.luma.iter().map(|&c| c as u64).sum::<u64>(), hist.sampled);
        let _ = std::fs::remove_file(p);
    }
}
