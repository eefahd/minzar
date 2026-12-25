//! Best-effort colour space identification from container metadata.
//!
//! Reports what the file *claims*, never what the pixels imply — an untagged
//! JPEG is reported as untagged rather than silently assumed to be sRGB.

use crate::jpeg;
use serde::Serialize;
use std::fs::File;
use std::io::{BufReader, Read};
use std::path::Path;

#[derive(Serialize, Debug, Clone)]
pub struct ColorSpace {
    /// Short label for the inspector, e.g. "sRGB IEC61966-2.1".
    pub name: String,
    /// Where the claim came from: "ICC", "PNG sRGB chunk", "JFIF", "Adobe APP14".
    pub source: String,
    pub has_icc_profile: bool,
}

pub fn detect(path: &Path) -> Option<ColorSpace> {
    if jpeg::is_jpeg(path) {
        return detect_jpeg(path);
    }
    if is_png(path) {
        return detect_png(path);
    }
    None
}

fn detect_jpeg(path: &Path) -> Option<ColorSpace> {
    // ICC profiles arrive as APP2 segments prefixed "ICC_PROFILE\0" then a
    // 1-based chunk number and chunk count, so reassembly is ordered by that
    // number rather than by segment position.
    if let Ok(app2) = jpeg::collect_segments(path, 0xE2) {
        let mut chunks: Vec<(u8, Vec<u8>)> = app2
            .into_iter()
            .filter(|p| p.starts_with(b"ICC_PROFILE\0") && p.len() > 14)
            .map(|p| (p[12], p[14..].to_vec()))
            .collect();
        if !chunks.is_empty() {
            chunks.sort_by_key(|(seq, _)| *seq);
            let profile: Vec<u8> = chunks.into_iter().flat_map(|(_, d)| d).collect();
            let name = icc_description(&profile)
                .unwrap_or_else(|| "Embedded ICC profile".to_string());
            return Some(ColorSpace { name, source: "ICC".into(), has_icc_profile: true });
        }
    }

    // No ICC. Adobe's APP14 transform byte tells us the channel encoding.
    if let Ok(app14) = jpeg::collect_segments(path, 0xEE) {
        if let Some(p) = app14.iter().find(|p| p.starts_with(b"Adobe") && p.len() >= 12) {
            let t = match p[11] {
                0 => "Untagged (RGB or CMYK)",
                1 => "Untagged (YCbCr)",
                2 => "Untagged (YCCK)",
                _ => "Untagged",
            };
            return Some(ColorSpace {
                name: t.into(),
                source: "Adobe APP14".into(),
                has_icc_profile: false,
            });
        }
    }

    // A bare JFIF header implies sRGB by convention, but only by convention.
    if let Ok(app0) = jpeg::collect_segments(path, 0xE0) {
        if app0.iter().any(|p| p.starts_with(b"JFIF\0")) {
            return Some(ColorSpace {
                name: "sRGB (assumed — JFIF, no profile)".into(),
                source: "JFIF".into(),
                has_icc_profile: false,
            });
        }
    }
    None
}

fn is_png(path: &Path) -> bool {
    let mut sig = [0u8; 8];
    match File::open(path) {
        Ok(mut f) => f.read_exact(&mut sig).is_ok() && sig == [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A],
        Err(_) => false,
    }
}

fn detect_png(path: &Path) -> Option<ColorSpace> {
    let f = File::open(path).ok()?;
    let mut r = BufReader::new(f);
    let mut sig = [0u8; 8];
    r.read_exact(&mut sig).ok()?;

    let mut fallback: Option<ColorSpace> = None;
    loop {
        let mut head = [0u8; 8];
        if r.read_exact(&mut head).is_err() {
            return fallback;
        }
        let len = u32::from_be_bytes([head[0], head[1], head[2], head[3]]) as usize;
        let kind = [head[4], head[5], head[6], head[7]];

        // IDAT means we've reached pixel data; colour chunks precede it.
        if &kind == b"IDAT" || &kind == b"IEND" {
            return fallback;
        }
        // Cap the read so a corrupt length field can't request a huge buffer.
        if len > 8 * 1024 * 1024 {
            return fallback;
        }
        let mut data = vec![0u8; len];
        if r.read_exact(&mut data).is_err() {
            return fallback;
        }
        let mut crc = [0u8; 4];
        if r.read_exact(&mut crc).is_err() {
            return fallback;
        }

        if &kind == b"iCCP" {
            // Null-terminated profile name, then a compression byte, then a
            // zlib stream. The name alone is enough to label the space.
            let name = data
                .iter()
                .position(|&b| b == 0)
                .map(|i| String::from_utf8_lossy(&data[..i]).to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "Embedded ICC profile".to_string());
            return Some(ColorSpace { name, source: "ICC".into(), has_icc_profile: true });
        }
        if &kind == b"sRGB" {
            return Some(ColorSpace {
                name: "sRGB".into(),
                source: "PNG sRGB chunk".into(),
                has_icc_profile: false,
            });
        }
        if &kind == b"gAMA" && data.len() == 4 && fallback.is_none() {
            let g = u32::from_be_bytes([data[0], data[1], data[2], data[3]]) as f64 / 100_000.0;
            fallback = Some(ColorSpace {
                name: format!("Untagged (gamma {:.4})", g),
                source: "PNG gAMA chunk".into(),
                has_icc_profile: false,
            });
        }
    }
}

/// Pull the human-readable description out of an ICC profile.
///
/// Handles the v2 `desc` type and the v4 `mluc` type, which is all that
/// appears in practice for the `desc` tag.
fn icc_description(profile: &[u8]) -> Option<String> {
    if profile.len() < 132 {
        return None;
    }
    let tag_count = u32::from_be_bytes(profile[128..132].try_into().ok()?) as usize;
    // Each tag table entry is 12 bytes: signature, offset, size.
    if tag_count > 1024 || 132 + tag_count * 12 > profile.len() {
        return None;
    }
    for i in 0..tag_count {
        let e = 132 + i * 12;
        let sig = &profile[e..e + 4];
        if sig != b"desc" {
            continue;
        }
        let off = u32::from_be_bytes(profile[e + 4..e + 8].try_into().ok()?) as usize;
        let size = u32::from_be_bytes(profile[e + 8..e + 12].try_into().ok()?) as usize;
        if off + size > profile.len() || size < 12 {
            return None;
        }
        let tag = &profile[off..off + size];
        let ttype = &tag[0..4];

        if ttype == b"desc" {
            // v2: type(4) reserved(4) count(4) then ASCII including its NUL.
            let count = u32::from_be_bytes(tag[8..12].try_into().ok()?) as usize;
            let end = (12 + count).min(tag.len());
            if 12 >= end {
                return None;
            }
            let s = String::from_utf8_lossy(&tag[12..end]).trim_end_matches('\0').to_string();
            return (!s.is_empty()).then_some(s);
        }
        if ttype == b"mluc" && tag.len() >= 28 {
            // v4: records of (language, country, length, offset) into the tag.
            let len = u32::from_be_bytes(tag[20..24].try_into().ok()?) as usize;
            let off2 = u32::from_be_bytes(tag[24..28].try_into().ok()?) as usize;
            if off2 + len > tag.len() || len < 2 {
                return None;
            }
            // UTF-16BE.
            let units: Vec<u16> = tag[off2..off2 + len]
                .chunks_exact(2)
                .map(|c| u16::from_be_bytes([c[0], c[1]]))
                .collect();
            let s = String::from_utf16_lossy(&units).trim_end_matches('\0').to_string();
            return (!s.is_empty()).then_some(s);
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageEncoder, RgbImage};
    use std::io::Write;

    fn tmp(name: &str) -> std::path::PathBuf {
        let mut p = std::env::temp_dir();
        p.push(format!("minzar-cs-{}-{}", std::process::id(), name));
        p
    }

    #[test]
    fn plain_jpeg_reports_jfif_assumption_not_a_bare_srgb_claim() {
        let p = tmp("plain.jpg");
        let img = RgbImage::from_fn(32, 32, |x, y| image::Rgb([x as u8, y as u8, 128]));
        let mut buf = Vec::new();
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, 80)
            .write_image(img.as_raw(), 32, 32, image::ExtendedColorType::Rgb8)
            .unwrap();
        File::create(&p).unwrap().write_all(&buf).unwrap();

        let cs = detect(&p);
        // The encoder may or may not emit a JFIF header; either way we must
        // never claim a profile that isn't there.
        if let Some(cs) = cs {
            assert!(!cs.has_icc_profile, "reported a profile that does not exist");
            assert!(cs.name.contains("assumed") || cs.name.contains("Untagged"));
        }
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn png_srgb_chunk_is_detected() {
        // Hand-build a minimal PNG: signature, IHDR, sRGB, IDAT, IEND.
        let p = tmp("srgb.png");
        let mut out: Vec<u8> = vec![0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
        let chunk = |out: &mut Vec<u8>, kind: &[u8; 4], data: &[u8]| {
            out.extend_from_slice(&(data.len() as u32).to_be_bytes());
            out.extend_from_slice(kind);
            out.extend_from_slice(data);
            out.extend_from_slice(&[0, 0, 0, 0]); // CRC unchecked by our reader
        };
        let mut ihdr = Vec::new();
        ihdr.extend_from_slice(&1u32.to_be_bytes());
        ihdr.extend_from_slice(&1u32.to_be_bytes());
        ihdr.extend_from_slice(&[8, 2, 0, 0, 0]);
        chunk(&mut out, b"IHDR", &ihdr);
        chunk(&mut out, b"sRGB", &[0]);
        chunk(&mut out, b"IDAT", &[]);
        chunk(&mut out, b"IEND", &[]);
        File::create(&p).unwrap().write_all(&out).unwrap();

        let cs = detect(&p).expect("should detect sRGB chunk");
        assert_eq!(cs.name, "sRGB");
        assert_eq!(cs.source, "PNG sRGB chunk");
        assert!(!cs.has_icc_profile);
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn unknown_format_yields_none_rather_than_a_guess() {
        let p = tmp("mystery.bin");
        File::create(&p).unwrap().write_all(&[7u8; 64]).unwrap();
        assert!(detect(&p).is_none());
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn icc_v2_description_is_extracted() {
        // Minimal profile: 128-byte header, one tag, a v2 `desc` payload.
        let desc = b"Test RGB Profile\0";
        let mut profile = vec![0u8; 128];
        profile.extend_from_slice(&1u32.to_be_bytes()); // tag count
        let tag_offset = 132 + 12;
        profile.extend_from_slice(b"desc");
        profile.extend_from_slice(&(tag_offset as u32).to_be_bytes());
        profile.extend_from_slice(&((12 + desc.len()) as u32).to_be_bytes());
        profile.extend_from_slice(b"desc");
        profile.extend_from_slice(&0u32.to_be_bytes());
        profile.extend_from_slice(&(desc.len() as u32).to_be_bytes());
        profile.extend_from_slice(desc);

        assert_eq!(icc_description(&profile).as_deref(), Some("Test RGB Profile"));
    }

    #[test]
    fn truncated_icc_profile_does_not_panic() {
        for n in [0usize, 4, 100, 129, 131, 140] {
            let _ = icc_description(&vec![0u8; n]);
        }
    }
}
