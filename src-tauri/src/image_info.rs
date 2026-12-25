//! Image inspection commands: fast header reads and the on-demand deep parse.

use crate::colorspace::{self, ColorSpace};
use crate::error::AppResult;
use crate::hashing::{self, Hashes};
use crate::jpeg::{self, JpegMarker, JpegQuant};
use image::ImageReader;
use serde::Serialize;
use std::fs;
use std::io::{Read, Seek, SeekFrom};
use std::path::PathBuf;

#[derive(Serialize, Debug, Clone)]
pub struct QuickInfo {
    pub path: String,
    pub name: String,
    pub size_bytes: u64,
    pub modified: Option<u64>,
    pub format: String,
    pub width: u32,
    pub height: u32,
    pub color_space: Option<ColorSpace>,
    /// False when our decoder cannot read this format (HEIC, AVIF and friends).
    /// The webview may still preview the file natively, so this is a capability
    /// note for the metadata panels rather than an error.
    pub decodable: bool,
}

/// Header-only read. Deliberately cheap: this runs on every navigation.
#[tauri::command]
pub fn read_quick_info(path: String) -> AppResult<QuickInfo> {
    let p = PathBuf::from(&path);
    let md = fs::metadata(&p)?;
    let name = p
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| path.clone());
    let modified = md
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs());
    let ext_label = || {
        p.extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_uppercase())
            .unwrap_or_else(|| "?".into())
    };

    // Formats we can't decode still deserve a useful panel: size, timestamp
    // and format label are all readable without a decoder. Returning an error
    // here would leave the inspector permanently blank for every HEIC.
    let (format, width, height) = match ImageReader::open(&p).and_then(|r| r.with_guessed_format()) {
        Ok(reader) => {
            let format = reader.format().map(format_label).unwrap_or_else(ext_label);
            match reader.into_dimensions() {
                Ok((w, h)) => (format, w, h),
                Err(_) => (format, 0, 0),
            }
        }
        Err(_) => (ext_label(), 0, 0),
    };

    Ok(QuickInfo {
        path: p.to_string_lossy().into_owned(),
        name,
        size_bytes: md.len(),
        modified,
        format,
        width,
        height,
        color_space: colorspace::detect(&p),
        decodable: width > 0 && height > 0,
    })
}

fn format_label(f: image::ImageFormat) -> String {
    // `{:?}` gives "Jpeg"/"WebP"; these are the spellings users expect.
    match f {
        image::ImageFormat::Jpeg => "JPEG".into(),
        image::ImageFormat::Png => "PNG".into(),
        image::ImageFormat::Gif => "GIF".into(),
        image::ImageFormat::WebP => "WebP".into(),
        image::ImageFormat::Tiff => "TIFF".into(),
        image::ImageFormat::Bmp => "BMP".into(),
        image::ImageFormat::Ico => "ICO".into(),
        other => format!("{:?}", other).to_uppercase(),
    }
}

#[derive(Serialize, Debug, Default, Clone)]
pub struct ExifTag {
    pub group: String,
    pub key: String,
    pub value: String,
}

/// A GPS fix resolved to decimal degrees, when the file carries one.
#[derive(Serialize, Debug, Clone)]
pub struct GpsFix {
    pub latitude: f64,
    pub longitude: f64,
    pub altitude: Option<f64>,
}

#[derive(Serialize, Debug, Clone)]
pub struct Anomaly {
    pub severity: String, // "warn" | "info"
    pub message: String,
}

#[derive(Serialize, Debug, Clone)]
pub struct AdvancedMetadata {
    pub exif: Vec<ExifTag>,
    pub hashes: Hashes,
    pub jpeg_quant: Vec<JpegQuant>,
    pub jpeg_markers: Vec<JpegMarker>,
    pub gps: Option<GpsFix>,
    pub anomalies: Vec<Anomaly>,
}

/// The expensive parse — EXIF, hashes, JPEG structure. Called on demand.
#[tauri::command]
pub fn read_advanced_metadata(path: String) -> AppResult<AdvancedMetadata> {
    let p = PathBuf::from(&path);

    // EXIF is best-effort: plenty of valid images simply have none.
    let mut exif_tags: Vec<ExifTag> = Vec::new();
    let mut gps = None;
    if let Ok(file) = fs::File::open(&p) {
        let mut bufreader = std::io::BufReader::new(&file);
        if let Ok(meta) = exif::Reader::new().read_from_container(&mut bufreader) {
            for f in meta.fields() {
                exif_tags.push(ExifTag {
                    group: group_for_tag(&f.tag),
                    key: format!("{}", f.tag),
                    value: f.display_value().with_unit(&meta).to_string(),
                });
            }
            gps = extract_gps(&meta);
        }
    }

    let hashes = hashing::hash_file(&p)?;

    // JPEG structure only applies to actual JPEGs — decided by magic bytes,
    // not by the extension, which can lie.
    let (jpeg_quant, jpeg_markers) = if jpeg::is_jpeg(&p) {
        (
            jpeg::quant_tables(&p).unwrap_or_default(),
            jpeg::markers(&p).unwrap_or_default(),
        )
    } else {
        (Vec::new(), Vec::new())
    };

    let anomalies = detect_anomalies(&exif_tags, &jpeg_quant);

    Ok(AdvancedMetadata {
        exif: exif_tags,
        hashes,
        jpeg_quant,
        jpeg_markers,
        gps,
        anomalies,
    })
}

fn group_for_tag(tag: &exif::Tag) -> String {
    use exif::{Context, Tag};
    // `Tag` derives Debug as `Tag(Gps, 2)`, so matching on a formatted string
    // silently never fires. The context is the authoritative source.
    if tag.context() == Context::Gps {
        return "GPS".into();
    }
    if matches!(
        *tag,
        Tag::Make | Tag::Model | Tag::LensModel | Tag::LensMake | Tag::LensSerialNumber | Tag::BodySerialNumber
    ) {
        "Camera".into()
    } else if matches!(
        *tag,
        Tag::ExposureTime
            | Tag::FNumber
            | Tag::PhotographicSensitivity
            | Tag::FocalLength
            | Tag::FocalLengthIn35mmFilm
            | Tag::Flash
            | Tag::WhiteBalance
            | Tag::MeteringMode
            | Tag::ExposureBiasValue
            | Tag::ExposureProgram
            | Tag::ApertureValue
            | Tag::ShutterSpeedValue
    ) {
        "Exposure".into()
    } else if matches!(
        *tag,
        Tag::DateTime | Tag::DateTimeOriginal | Tag::DateTimeDigitized | Tag::OffsetTime | Tag::OffsetTimeOriginal
    ) {
        "Time".into()
    } else if matches!(*tag, Tag::Software | Tag::Artist | Tag::Copyright | Tag::ImageDescription) {
        // Previously folded into Camera, which left the Inspector's "Software"
        // group permanently empty.
        "Software".into()
    } else {
        "Other".into()
    }
}

/// Convert EXIF's degrees/minutes/seconds rationals plus a N/S/E/W reference
/// into signed decimal degrees.
fn extract_gps(meta: &exif::Exif) -> Option<GpsFix> {
    use exif::{In, Tag, Value};

    fn dms(v: &Value) -> Option<f64> {
        match v {
            Value::Rational(r) if r.len() >= 3 => {
                Some(r[0].to_f64() + r[1].to_f64() / 60.0 + r[2].to_f64() / 3600.0)
            }
            _ => None,
        }
    }
    fn reference(meta: &exif::Exif, tag: Tag) -> Option<String> {
        meta.get_field(tag, In::PRIMARY)
            .map(|f| f.display_value().to_string().trim().to_uppercase())
    }

    let lat = dms(&meta.get_field(Tag::GPSLatitude, In::PRIMARY)?.value)?;
    let lon = dms(&meta.get_field(Tag::GPSLongitude, In::PRIMARY)?.value)?;

    let lat = if reference(meta, Tag::GPSLatitudeRef).as_deref() == Some("S") { -lat } else { lat };
    let lon = if reference(meta, Tag::GPSLongitudeRef).as_deref() == Some("W") { -lon } else { lon };

    if !(-90.0..=90.0).contains(&lat) || !(-180.0..=180.0).contains(&lon) {
        return None;
    }

    let altitude = meta.get_field(Tag::GPSAltitude, In::PRIMARY).and_then(|f| match &f.value {
        Value::Rational(r) if !r.is_empty() => Some(r[0].to_f64()),
        _ => None,
    });

    Some(GpsFix { latitude: lat, longitude: lon, altitude })
}

fn detect_anomalies(exif: &[ExifTag], quant: &[JpegQuant]) -> Vec<Anomaly> {
    let mut out = Vec::new();
    let find = |k: &str| exif.iter().find(|t| t.key == k).map(|t| t.value.clone());

    if let Some(sw) = find("Software") {
        let v = sw.to_ascii_lowercase();
        const EDITORS: &[&str] = &[
            "photoshop", "gimp", "affinity", "lightroom", "pixelmator", "capture one",
            "luminar", "snapseed", "picsart", "facetune",
        ];
        if EDITORS.iter().any(|e| v.contains(e)) {
            out.push(Anomaly { severity: "warn".into(), message: format!("Edited with {}", sw) });
        }
    }

    if let (Some(taken), Some(modified)) = (find("DateTimeOriginal"), find("DateTime")) {
        if taken != modified {
            out.push(Anomaly {
                severity: "warn".into(),
                message: format!("Modified {} after capture at {}", modified, taken),
            });
        }
    }

    if exif.is_empty() {
        out.push(Anomaly {
            severity: "info".into(),
            message: "No EXIF present — stripped, or never written".into(),
        });
    } else if find("Make").is_none() && find("Model").is_none() {
        out.push(Anomaly {
            severity: "info".into(),
            message: "EXIF present but camera make and model are absent".into(),
        });
    }

    // A very low quality factor points at repeated saves or heavy processing.
    if let Some(q) = quant.iter().find(|t| t.table_index == 0).and_then(|t| t.estimated_quality) {
        if q < 70 {
            out.push(Anomaly {
                severity: "info".into(),
                message: format!("Low JPEG quality (≈{}) — recompressed or heavily processed", q),
            });
        }
    }

    out
}

/// Paged byte reader backing the hex view.
///
/// Takes an offset so the viewer can page through a file of any size; the
/// previous head-only version could never read past the first block.
#[tauri::command]
pub fn read_file_bytes(path: String, offset: u64, len: u32) -> AppResult<FileChunk> {
    // Cap a single request so a bad length can't try to allocate the world.
    let len = len.min(1024 * 1024) as usize;
    let mut f = fs::File::open(&path)?;
    let total = f.metadata()?.len();
    f.seek(SeekFrom::Start(offset.min(total)))?;
    let mut buf = vec![0u8; len];
    let read = f.read(&mut buf)?;
    buf.truncate(read);
    Ok(FileChunk { offset, bytes: buf, total_size: total })
}

#[derive(Serialize, Debug, Clone)]
pub struct FileChunk {
    pub offset: u64,
    pub bytes: Vec<u8>,
    pub total_size: u64,
}

#[tauri::command]
pub fn compute_histogram(path: String) -> AppResult<crate::histogram::Histogram> {
    crate::histogram::compute(&PathBuf::from(path))
}

#[tauri::command]
pub fn compute_ela(path: String, quality: u8, amplify: u8) -> AppResult<crate::ela::ElaResult> {
    crate::ela::compute(&PathBuf::from(path), quality, amplify)
}

/// Content Credentials. Kept out of `read_advanced_metadata` on purpose: a
/// malformed manifest must not be able to take EXIF and hashes down with it.
#[tauri::command]
pub fn read_c2pa(path: String) -> AppResult<crate::c2pa_info::C2paReport> {
    crate::c2pa_info::read(&PathBuf::from(path))
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageEncoder, RgbImage};
    use std::io::Write;

    fn tmp(name: &str) -> PathBuf {
        let mut p = std::env::temp_dir();
        p.push(format!("minzar-info-{}-{}", std::process::id(), name));
        p
    }

    #[test]
    fn quick_info_reports_real_dimensions_and_format() {
        let p = tmp("q.png");
        RgbImage::from_pixel(37, 19, image::Rgb([1, 2, 3])).save(&p).unwrap();
        let info = read_quick_info(p.to_string_lossy().into_owned()).unwrap();
        assert_eq!((info.width, info.height), (37, 19));
        assert_eq!(info.format, "PNG");
        assert!(info.size_bytes > 0);
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn paged_reads_can_reach_past_the_first_block() {
        // The regression this replaces: a head-only reader can't do this.
        let p = tmp("paged.bin");
        let data: Vec<u8> = (0..1000u32).map(|i| (i % 256) as u8).collect();
        fs::File::create(&p).unwrap().write_all(&data).unwrap();

        let mid = read_file_bytes(p.to_string_lossy().into_owned(), 900, 64).unwrap();
        assert_eq!(mid.offset, 900);
        assert_eq!(mid.total_size, 1000);
        assert_eq!(mid.bytes.len(), 64);
        assert_eq!(mid.bytes[0], data[900]);

        // A request running off the end returns only what exists.
        let tail = read_file_bytes(p.to_string_lossy().into_owned(), 900, 200).unwrap();
        assert_eq!(tail.bytes.len(), 100, "should stop at EOF");
        assert_eq!(tail.bytes[99], data[999]);
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn reading_past_eof_yields_an_empty_chunk_not_an_error() {
        let p = tmp("short.bin");
        fs::File::create(&p).unwrap().write_all(b"hello").unwrap();
        let chunk = read_file_bytes(p.to_string_lossy().into_owned(), 9_999, 32).unwrap();
        assert!(chunk.bytes.is_empty());
        assert_eq!(chunk.total_size, 5);
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn missing_exif_is_reported_as_an_anomaly_rather_than_failing() {
        let p = tmp("noexif.png");
        RgbImage::from_pixel(4, 4, image::Rgb([9, 9, 9])).save(&p).unwrap();
        let adv = read_advanced_metadata(p.to_string_lossy().into_owned()).unwrap();
        assert!(adv.exif.is_empty());
        assert!(adv.anomalies.iter().any(|a| a.message.contains("No EXIF")));
        // Hashes must still be produced for a file with no metadata.
        assert_eq!(adv.hashes.md5.len(), 32);
        assert_eq!(adv.hashes.sha256.len(), 64);
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn non_jpeg_yields_no_jpeg_structure() {
        let p = tmp("plain.png");
        RgbImage::from_pixel(4, 4, image::Rgb([9, 9, 9])).save(&p).unwrap();
        let adv = read_advanced_metadata(p.to_string_lossy().into_owned()).unwrap();
        assert!(adv.jpeg_quant.is_empty());
        assert!(adv.jpeg_markers.is_empty());
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn a_jpeg_named_png_is_still_parsed_as_jpeg() {
        // Extension-based detection would miss this entirely.
        let p = tmp("liar.png");
        let img = RgbImage::from_fn(64, 64, |x, y| {
            image::Rgb([(x * 3) as u8, (y * 3) as u8, ((x + y) * 2) as u8])
        });
        let mut buf = Vec::new();
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, 85)
            .write_image(img.as_raw(), 64, 64, image::ExtendedColorType::Rgb8)
            .unwrap();
        fs::File::create(&p).unwrap().write_all(&buf).unwrap();

        let adv = read_advanced_metadata(p.to_string_lossy().into_owned()).unwrap();
        assert!(!adv.jpeg_quant.is_empty(), "JPEG content should be parsed regardless of name");
        let _ = std::fs::remove_file(p);
    }

    #[test]
    fn software_tag_lands_in_its_own_group() {
        // Guards the dead-group bug: the Inspector orders a "Software" group,
        // so grouping must actually emit one.
        assert_eq!(group_for_tag(&exif::Tag::Software), "Software");
        assert_eq!(group_for_tag(&exif::Tag::Make), "Camera");
        assert_eq!(group_for_tag(&exif::Tag::DateTimeOriginal), "Time");
        assert_eq!(group_for_tag(&exif::Tag::GPSLatitude), "GPS");
    }

    #[test]
    fn editor_software_is_flagged() {
        let exif = vec![ExifTag {
            group: "Software".into(),
            key: "Software".into(),
            value: "Adobe Photoshop 25.0".into(),
        }];
        let a = detect_anomalies(&exif, &[]);
        assert!(a.iter().any(|x| x.severity == "warn" && x.message.contains("Photoshop")));
    }

    #[test]
    fn timestamp_mismatch_is_flagged() {
        let exif = vec![
            ExifTag { group: "Time".into(), key: "DateTimeOriginal".into(), value: "2024-01-01 10:00:00".into() },
            ExifTag { group: "Time".into(), key: "DateTime".into(), value: "2024-06-02 18:30:00".into() },
        ];
        let a = detect_anomalies(&exif, &[]);
        assert!(a.iter().any(|x| x.message.contains("after capture")));
    }

    #[test]
    fn matching_timestamps_are_not_flagged() {
        let exif = vec![
            ExifTag { group: "Time".into(), key: "DateTimeOriginal".into(), value: "2024-01-01 10:00:00".into() },
            ExifTag { group: "Time".into(), key: "DateTime".into(), value: "2024-01-01 10:00:00".into() },
        ];
        let a = detect_anomalies(&exif, &[]);
        assert!(!a.iter().any(|x| x.message.contains("after capture")));
    }
}
