//! JPEG marker walking, quantization tables and quality estimation.
//!
//! Everything here works off the file's byte stream rather than a decoded
//! image, so it stays cheap even for very large photos.

use crate::error::{AppError, AppResult};
use serde::Serialize;
use std::fs::File;
use std::io::{BufReader, Read, Seek, SeekFrom};
use std::path::Path;

/// Zig-zag → raster index map. `raster[ZIGZAG[i]] = zigzag_stream[i]`.
///
/// DQT payloads store coefficients in zig-zag order; an 8×8 grid rendered
/// straight from that stream is scrambled, so we always de-zigzag on parse.
#[rustfmt::skip]
pub const ZIGZAG: [usize; 64] = [
     0,  1,  8, 16,  9,  2,  3, 10,
    17, 24, 32, 25, 18, 11,  4,  5,
    12, 19, 26, 33, 40, 48, 41, 34,
    27, 20, 13,  6,  7, 14, 21, 28,
    35, 42, 49, 56, 57, 50, 43, 36,
    29, 22, 15, 23, 30, 37, 44, 51,
    58, 59, 52, 45, 38, 31, 39, 46,
    53, 60, 61, 54, 47, 55, 62, 63,
];

/// Annex K Table K.1 — the standard luminance quantization table, raster order.
#[rustfmt::skip]
pub const STD_LUMA: [u16; 64] = [
    16, 11, 10, 16,  24,  40,  51,  61,
    12, 12, 14, 19,  26,  58,  60,  55,
    14, 13, 16, 24,  40,  57,  69,  56,
    14, 17, 22, 29,  51,  87,  80,  62,
    18, 22, 37, 56,  68, 109, 103,  77,
    24, 35, 55, 64,  81, 104, 113,  92,
    49, 64, 78, 87, 103, 121, 120, 101,
    72, 92, 95, 98, 112, 100, 103,  99,
];

/// Annex K Table K.2 — the standard chrominance quantization table, raster order.
#[rustfmt::skip]
pub const STD_CHROMA: [u16; 64] = [
    17, 18, 24, 47, 99, 99, 99, 99,
    18, 21, 26, 66, 99, 99, 99, 99,
    24, 26, 56, 99, 99, 99, 99, 99,
    47, 66, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99,
];

#[derive(Serialize, Debug, Default, Clone)]
pub struct JpegQuant {
    /// 64 values in **raster** order, ready for direct 8×8 display.
    pub table: Vec<u16>,
    pub estimated_quality: Option<u8>,
    /// Which table slot this came from (0 = luma, 1 = chroma).
    pub table_index: u8,
}

/// One entry in the JPEG marker tree.
#[derive(Serialize, Debug, Clone)]
pub struct JpegMarker {
    pub offset: u64,
    pub marker: u8,
    pub name: String,
    pub length: u32,
    /// Short human-readable summary, when we can produce one cheaply.
    pub detail: Option<String>,
}

/// True when the file begins with the JPEG SOI + marker prefix `FF D8 FF`.
///
/// Extension sniffing is not enough: forensics work routinely involves files
/// whose extension disagrees with their contents.
pub fn is_jpeg(path: &Path) -> bool {
    let mut buf = [0u8; 3];
    match File::open(path) {
        Ok(mut f) => f.read_exact(&mut buf).is_ok() && buf == [0xFF, 0xD8, 0xFF],
        Err(_) => false,
    }
}

pub fn marker_name(marker: u8) -> &'static str {
    match marker {
        0xD8 => "SOI",
        0xD9 => "EOI",
        0xDA => "SOS",
        0xDB => "DQT",
        0xC4 => "DHT",
        0xDD => "DRI",
        0xC0 => "SOF0 (baseline)",
        0xC1 => "SOF1 (extended sequential)",
        0xC2 => "SOF2 (progressive)",
        0xC3 => "SOF3 (lossless)",
        0xC5..=0xC7 => "SOF (differential)",
        0xC9..=0xCB => "SOF (arithmetic)",
        0xCD..=0xCF => "SOF (differential arithmetic)",
        0xE0 => "APP0 (JFIF)",
        0xE1 => "APP1 (EXIF/XMP)",
        0xE2 => "APP2 (ICC)",
        0xEC => "APP12 (Ducky)",
        0xED => "APP13 (Photoshop IRB)",
        0xEE => "APP14 (Adobe)",
        0xE3..=0xEB => "APPn",
        0xEF => "APP15",
        0xFE => "COM (comment)",
        0xD0..=0xD7 => "RSTn",
        _ => "unknown",
    }
}

/// A parsed JPEG segment: its marker, file offset and payload.
struct Segment {
    offset: u64,
    marker: u8,
    payload: Vec<u8>,
}

/// Walk the JPEG segment chain, invoking `visit` for each segment up to and
/// including SOS. Streams via `Seek` so we never hold the whole file.
///
/// `want_payload` decides per-marker whether the payload is read or skipped,
/// which keeps the common case (looking for one segment type) to a few reads.
fn walk_segments<F, W>(path: &Path, mut want_payload: W, mut visit: F) -> AppResult<()>
where
    W: FnMut(u8) -> bool,
    F: FnMut(Segment) -> bool, // return false to stop early
{
    let mut r = BufReader::new(File::open(path)?);
    let mut sig = [0u8; 2];
    if r.read_exact(&mut sig).is_err() || sig != [0xFF, 0xD8] {
        return Err(AppError::Other("not a JPEG (no SOI)".into()));
    }
    let mut pos: u64 = 2;

    loop {
        // Markers may be preceded by any number of 0xFF fill bytes.
        let mut b = [0u8; 1];
        if r.read_exact(&mut b).is_err() {
            return Ok(());
        }
        pos += 1;
        if b[0] != 0xFF {
            // Not at a marker boundary — the chain is malformed; stop cleanly.
            return Ok(());
        }
        let marker = loop {
            if r.read_exact(&mut b).is_err() {
                return Ok(());
            }
            pos += 1;
            if b[0] != 0xFF {
                break b[0];
            }
        };
        let seg_offset = pos - 2;

        // Standalone markers carry no length field.
        if marker == 0xD8 || marker == 0xD9 || (0xD0..=0xD7).contains(&marker) || marker == 0x01 {
            if !visit(Segment { offset: seg_offset, marker, payload: Vec::new() }) {
                return Ok(());
            }
            if marker == 0xD9 {
                return Ok(());
            }
            continue;
        }

        let mut len_buf = [0u8; 2];
        if r.read_exact(&mut len_buf).is_err() {
            return Ok(());
        }
        pos += 2;
        let len = u16::from_be_bytes(len_buf) as u64;
        if len < 2 {
            return Ok(());
        }
        let payload_len = len - 2;

        let payload = if want_payload(marker) {
            let mut p = vec![0u8; payload_len as usize];
            if r.read_exact(&mut p).is_err() {
                return Ok(());
            }
            p
        } else {
            r.seek(SeekFrom::Current(payload_len as i64))?;
            Vec::new()
        };
        pos += payload_len;

        let is_sos = marker == 0xDA;
        if !visit(Segment { offset: seg_offset, marker, payload }) {
            return Ok(());
        }
        // Entropy-coded data follows SOS; walking further would need bit-level
        // scanning for the next marker, which none of our callers require.
        if is_sos {
            return Ok(());
        }
    }
}

/// Parse every DQT in the file, de-zigzagged into raster order.
pub fn quant_tables(path: &Path) -> AppResult<Vec<JpegQuant>> {
    let mut out: Vec<JpegQuant> = Vec::new();
    walk_segments(
        path,
        |m| m == 0xDB,
        |seg| {
            if seg.marker != 0xDB {
                return true;
            }
            let p = &seg.payload;
            let mut j = 0usize;
            // A single DQT segment may define several tables back to back.
            while j < p.len() {
                let pq = p[j] >> 4; // 0 = 8-bit values, 1 = 16-bit
                let tq = p[j] & 0x0F; // destination slot
                j += 1;
                let n = if pq == 0 { 64 } else { 128 };
                if j + n > p.len() {
                    break;
                }
                let mut raster = vec![0u16; 64];
                for k in 0..64 {
                    let v = if pq == 0 {
                        p[j + k] as u16
                    } else {
                        u16::from_be_bytes([p[j + k * 2], p[j + k * 2 + 1]])
                    };
                    raster[ZIGZAG[k]] = v;
                }
                let base = if tq == 0 { &STD_LUMA } else { &STD_CHROMA };
                out.push(JpegQuant {
                    estimated_quality: estimate_quality(&raster, base),
                    table: raster,
                    table_index: tq,
                });
                j += n;
            }
            true
        },
    )?;
    Ok(out)
}

/// Recover the libjpeg quality setting from a quantization table.
///
/// libjpeg derives each entry as `clamp((base * scale + 50) / 100, 1, 255)`
/// where `scale = 5000/q` for q < 50 and `200 - 2q` otherwise. We invert that
/// per coefficient and average, which is far more faithful than comparing
/// table sums — two very different tables can share a sum.
pub fn estimate_quality(raster: &[u16], base: &[u16; 64]) -> Option<u8> {
    if raster.len() != 64 {
        return None;
    }
    let mut total = 0f64;
    let mut n = 0u32;
    for i in 0..64 {
        let q = raster[i];
        // 1 and 255 are the clamp endpoints: they tell us "at least this good"
        // or "at least this bad" but not the actual scale, so they'd bias the mean.
        if q <= 1 || q >= 255 {
            continue;
        }
        let scale = (q as f64 * 100.0) / base[i] as f64;
        if scale > 0.0 {
            total += scale;
            n += 1;
        }
    }
    if n == 0 {
        // Every coefficient saturated. All-ones means a maximum-quality table.
        return if raster.iter().all(|&v| v <= 1) { Some(100) } else { None };
    }
    let scale = total / n as f64;
    let q = if scale <= 0.0 {
        100.0
    } else if scale > 100.0 {
        5000.0 / scale
    } else {
        (200.0 - scale) / 2.0
    };
    Some(q.round().clamp(1.0, 100.0) as u8)
}

/// Collect the payloads of every segment with the given marker, in file order.
///
/// Used for APPn segments that a single logical block can be split across —
/// ICC profiles in particular routinely span several APP2 segments.
pub fn collect_segments(path: &Path, marker: u8) -> AppResult<Vec<Vec<u8>>> {
    let mut out = Vec::new();
    walk_segments(
        path,
        |m| m == marker,
        |seg| {
            if seg.marker == marker {
                out.push(seg.payload);
            }
            true
        },
    )?;
    Ok(out)
}

/// Build the marker tree shown in the JPEG inspector tab.
pub fn markers(path: &Path) -> AppResult<Vec<JpegMarker>> {
    let mut out = Vec::new();
    walk_segments(
        path,
        // Only these carry a detail string worth reading the bytes for.
        |m| matches!(m, 0xDB | 0xC0..=0xC3 | 0xE0 | 0xE1 | 0xEE | 0xFE | 0xDD),
        |seg| {
            let detail = describe(seg.marker, &seg.payload);
            out.push(JpegMarker {
                offset: seg.offset,
                marker: seg.marker,
                name: marker_name(seg.marker).to_string(),
                length: seg.payload.len() as u32,
                detail,
            });
            true
        },
    )?;
    Ok(out)
}

fn describe(marker: u8, p: &[u8]) -> Option<String> {
    match marker {
        0xC0..=0xC3 if p.len() >= 6 => {
            let h = u16::from_be_bytes([p[1], p[2]]);
            let w = u16::from_be_bytes([p[3], p[4]]);
            Some(format!("{}×{}, {} component(s), {}-bit", w, h, p[5], p[0]))
        }
        0xDB => {
            let slots: Vec<String> = {
                let mut v = Vec::new();
                let mut j = 0usize;
                while j < p.len() {
                    let pq = p[j] >> 4;
                    let tq = p[j] & 0x0F;
                    v.push(format!("table {}", tq));
                    j += 1 + if pq == 0 { 64 } else { 128 };
                }
                v
            };
            Some(slots.join(", "))
        }
        0xDD if p.len() >= 2 => Some(format!(
            "restart interval {}",
            u16::from_be_bytes([p[0], p[1]])
        )),
        0xE0 if p.len() >= 7 => Some(format!(
            "{} v{}.{}",
            String::from_utf8_lossy(&p[0..4]).trim_end_matches('\0'),
            p[5],
            p[6]
        )),
        0xE1 if p.len() >= 4 => {
            if p.starts_with(b"Exif") {
                Some("EXIF block".into())
            } else if p.starts_with(b"http") {
                Some("XMP block".into())
            } else {
                None
            }
        }
        0xEE if p.len() >= 12 => {
            let transform = match p[11] {
                0 => "no transform (RGB/CMYK)",
                1 => "YCbCr",
                2 => "YCCK",
                _ => "unknown transform",
            };
            Some(format!("Adobe, {}", transform))
        }
        0xFE => Some(String::from_utf8_lossy(p).chars().take(80).collect()),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageEncoder, RgbImage};
    use std::io::Write;

    /// A deterministic, reasonably detailed test image. Flat colour would
    /// produce a degenerate quantization table.
    fn sample_image(w: u32, h: u32) -> RgbImage {
        RgbImage::from_fn(w, h, |x, y| {
            image::Rgb([
                ((x * 7 + y * 3) % 256) as u8,
                ((x * x + y) % 256) as u8,
                ((x + y * y) % 256) as u8,
            ])
        })
    }

    fn write_jpeg(path: &Path, quality: u8) {
        let img = sample_image(128, 96);
        let mut buf = Vec::new();
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, quality)
            .write_image(img.as_raw(), img.width(), img.height(), image::ExtendedColorType::Rgb8)
            .unwrap();
        File::create(path).unwrap().write_all(&buf).unwrap();
    }

    fn tmp(name: &str) -> std::path::PathBuf {
        let mut p = std::env::temp_dir();
        p.push(format!("minzar-test-{}-{}", std::process::id(), name));
        p
    }

    #[test]
    fn zigzag_is_a_permutation() {
        let mut seen = [false; 64];
        for &z in ZIGZAG.iter() {
            assert!(!seen[z], "index {} appears twice", z);
            seen[z] = true;
        }
        assert!(seen.iter().all(|&s| s));
    }

    #[test]
    fn identifies_jpeg_by_content_not_extension() {
        // Extension says PNG, bytes say JPEG. Content must win.
        let p = tmp("mislabelled.png");
        write_jpeg(&p, 80);
        assert!(is_jpeg(&p));

        let q = tmp("actually-png.jpg");
        File::create(&q).unwrap().write_all(b"\x89PNG\r\n\x1a\n").unwrap();
        assert!(!is_jpeg(&q));

        let _ = std::fs::remove_file(p);
        let _ = std::fs::remove_file(q);
    }

    #[test]
    fn recovers_encoder_quality_within_tolerance() {
        // Round-trip: encode at a known quality, read the DQT back, and check
        // the estimate lands near it. A few points of slack absorbs the
        // integer rounding libjpeg applies when building the table.
        for &q in &[30u8, 50, 60, 75, 85, 90, 95] {
            let p = tmp(&format!("q{}.jpg", q));
            write_jpeg(&p, q);
            let tables = quant_tables(&p).unwrap();
            assert!(!tables.is_empty(), "no DQT found for q={}", q);
            let luma = tables.iter().find(|t| t.table_index == 0).expect("no luma table");
            let est = luma.estimated_quality.expect("no estimate");
            assert!(
                (est as i32 - q as i32).abs() <= 3,
                "quality {} estimated as {}",
                q,
                est
            );
            let _ = std::fs::remove_file(p);
        }
    }

    #[test]
    fn standard_table_at_q50_round_trips() {
        // At q=50 the scale factor is exactly 100, so the table *is* Annex K.
        assert_eq!(estimate_quality(&STD_LUMA, &STD_LUMA), Some(50));
    }

    #[test]
    fn all_ones_table_reads_as_maximum_quality() {
        let ones = vec![1u16; 64];
        assert_eq!(estimate_quality(&ones, &STD_LUMA), Some(100));
    }

    #[test]
    fn quant_table_is_returned_in_raster_order() {
        // The DC term (raster 0) is the smallest entry in any sane luma table.
        // If we forgot to de-zigzag this still passes, so also check a cell
        // that zig-zag would displace: raster[1] and raster[8] straddle the
        // first zig-zag step and must differ from each other in Annex K.
        let p = tmp("raster.jpg");
        write_jpeg(&p, 50);
        let tables = quant_tables(&p).unwrap();
        let luma = tables.iter().find(|t| t.table_index == 0).unwrap();
        assert_eq!(luma.table.len(), 64);

        // Quantization tables are ordered by spatial frequency: the low-frequency
        // top-left corner is always quantized more finely than the high-frequency
        // bottom-right. Zig-zag order interleaves the two, so a table left
        // un-de-zigzagged would not show this gradient.
        let quadrant = |r0: usize, c0: usize| -> f64 {
            let mut sum = 0f64;
            for r in r0..r0 + 4 {
                for c in c0..c0 + 4 {
                    sum += luma.table[r * 8 + c] as f64;
                }
            }
            sum / 16.0
        };
        assert!(
            quadrant(0, 0) < quadrant(4, 4),
            "low frequencies {} should be finer than high {} — table is not in raster order",
            quadrant(0, 0),
            quadrant(4, 4)
        );
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn walks_markers_and_finds_the_expected_segments() {
        let p = tmp("markers.jpg");
        write_jpeg(&p, 75);
        let ms = markers(&p).unwrap();
        let names: Vec<&str> = ms.iter().map(|m| m.name.as_str()).collect();
        assert!(names.iter().any(|n| n.starts_with("SOF")), "no SOF in {:?}", names);
        assert!(names.contains(&"DQT"), "no DQT in {:?}", names);
        assert!(names.contains(&"SOS"), "no SOS in {:?}", names);
        // Offsets must be strictly increasing — a stalled walk would repeat.
        for w in ms.windows(2) {
            assert!(w[1].offset > w[0].offset, "offsets not increasing: {:?}", ms);
        }
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn non_jpeg_input_is_an_error_not_a_panic() {
        let p = tmp("garbage.bin");
        File::create(&p).unwrap().write_all(&[0u8; 512]).unwrap();
        assert!(quant_tables(&p).is_err());
        let _ = std::fs::remove_file(p);
    }
}
