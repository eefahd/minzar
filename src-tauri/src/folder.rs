use crate::error::AppResult;
use serde::Serialize;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

const IMAGE_EXTS: &[&str] = &[
    "jpg", "jpeg", "png", "gif", "webp", "bmp", "tif", "tiff", "ico", "heic", "heif", "avif",
];

#[derive(Serialize, Debug, Clone)]
pub struct FolderEntry {
    pub path: String,
    pub name: String,
    pub is_dir: bool,
    pub size: Option<u64>,
    pub modified: Option<u64>, // unix seconds
    pub image_count: Option<usize>,
}

#[derive(Serialize, Debug)]
pub struct ScanResult {
    pub folder: String,
    pub subfolders: Vec<FolderEntry>,
    pub images: Vec<FolderEntry>,
}

fn is_image(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| IMAGE_EXTS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn modified_unix(path: &Path) -> Option<u64> {
    let md = std::fs::metadata(path).ok()?;
    let m = md.modified().ok()?;
    m.duration_since(std::time::UNIX_EPOCH).ok().map(|d| d.as_secs())
}

#[tauri::command]
pub fn scan_folder(app: tauri::AppHandle, path: String) -> AppResult<ScanResult> {
    let root = PathBuf::from(&path);
    let mut subfolders: Vec<FolderEntry> = Vec::new();
    let mut images: Vec<FolderEntry> = Vec::new();

    if !root.is_dir() {
        return Err(crate::error::AppError::Other(format!(
            "not a directory: {}",
            path
        )));
    }

    // The static asset scope covers home and /Volumes only. A folder browsed
    // anywhere else, such as /private/tmp, would list fine but every thumbnail
    // would be refused, so grant this one folder (not its subfolders).
    crate::allow_asset_dir(&app, &root);

    for entry in std::fs::read_dir(&root)? {
        let entry = entry?;
        let p = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        if p.is_dir() {
            // count images one level deep for badge
            let count = std::fs::read_dir(&p)
                .map(|rd| rd.flatten().filter(|e| is_image(&e.path())).count())
                .ok();
            subfolders.push(FolderEntry {
                path: p.to_string_lossy().into_owned(),
                name,
                is_dir: true,
                size: None,
                modified: modified_unix(&p),
                image_count: count,
            });
        } else if is_image(&p) {
            let md = std::fs::metadata(&p).ok();
            images.push(FolderEntry {
                path: p.to_string_lossy().into_owned(),
                name,
                is_dir: false,
                size: md.as_ref().map(|m| m.len()),
                modified: modified_unix(&p),
                image_count: None,
            });
        }
    }

    subfolders.sort_by(|a, b| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()));
    images.sort_by(|a, b| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()));

    Ok(ScanResult {
        folder: root.to_string_lossy().into_owned(),
        subfolders,
        images,
    })
}

#[tauri::command]
pub fn scan_tree(path: String, max_depth: Option<usize>) -> AppResult<Vec<FolderEntry>> {
    let depth = max_depth.unwrap_or(2);
    let root = PathBuf::from(&path);
    if !root.is_dir() {
        return Err(crate::error::AppError::Other(format!(
            "not a directory: {}",
            path
        )));
    }

    let mut out: Vec<FolderEntry> = Vec::new();
    for entry in WalkDir::new(&root)
        .min_depth(1)
        .max_depth(depth)
        .into_iter()
        .filter_entry(|e| {
            e.file_name()
                .to_str()
                .map(|s| !s.starts_with('.'))
                .unwrap_or(true)
        })
    {
        let entry = match entry {
            Ok(e) => e,
            Err(_) => continue,
        };
        let p = entry.path();
        if !p.is_dir() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        let count = std::fs::read_dir(p)
            .map(|rd| rd.flatten().filter(|e| is_image(&e.path())).count())
            .ok();
        out.push(FolderEntry {
            path: p.to_string_lossy().into_owned(),
            name,
            is_dir: true,
            size: None,
            modified: modified_unix(p),
            image_count: count,
        });
    }
    Ok(out)
}
