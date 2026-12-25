mod c2pa_info;
mod colorspace;
mod ela;
mod error;
mod folder;
mod hashing;
mod histogram;
mod image_info;
mod jpeg;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::Manager;
#[cfg(target_os = "macos")]
use tauri::{Emitter, WindowEvent};

/// Files we were asked to open before the frontend was listening.
///
/// Launching by double-clicking an image delivers the path on the command line,
/// or on macOS as an application event, which can arrive before the webview
/// exists. Buffering it means a cold start opens the file the user actually
/// clicked instead of an empty window.
#[derive(Default)]
struct PendingOpen {
    paths: Mutex<Vec<String>>,
    /// Set once the frontend has asked for the buffer, which is the only
    /// reliable signal that it is listening for the live event.
    frontend_ready: AtomicBool,
}

/// Drain the buffer. Called once by the frontend on mount.
#[tauri::command]
fn take_pending_open(app: tauri::AppHandle, state: tauri::State<'_, PendingOpen>) -> Vec<String> {
    state.frontend_ready.store(true, Ordering::Release);
    let paths = match state.paths.lock() {
        Ok(mut v) => std::mem::take(&mut *v),
        Err(_) => Vec::new(),
    };
    allow_parent_dirs(&app, &paths);
    paths
}

/// Files named on the command line.
///
/// Windows and Linux open a file by starting the app with its path, where macOS
/// sends an event instead.
fn files_from_args(args: impl Iterator<Item = std::ffi::OsString>) -> Vec<String> {
    args.skip(1)
        .filter_map(|arg| std::path::absolute(arg).ok())
        .filter(|path| path.is_file())
        .map(|path| path.to_string_lossy().into_owned())
        .collect()
}

/// Let the webview load images from `dir` through the asset protocol.
///
/// The static scope in tauri.conf.json covers home and /Volumes. Files opened
/// from Finder or browsed elsewhere, such as /private/tmp, need a runtime grant
/// or the <img> load is refused and the image never appears.
pub(crate) fn allow_asset_dir(app: &tauri::AppHandle, dir: &std::path::Path) {
    let _ = app.asset_protocol_scope().allow_directory(dir, false);
}

/// Allow the folder of each file, so that the filmstrip can show its neighbours.
fn allow_parent_dirs(app: &tauri::AppHandle, paths: &[String]) {
    for p in paths {
        if let Some(dir) = std::path::Path::new(p).parent() {
            allow_asset_dir(app, dir);
        }
    }
}

/// Bring the main window back into view.
///
/// Used when the Dock icon is clicked or a file is handed to an already-running
/// instance — in both cases the window may be hidden rather than gone.
#[cfg(target_os = "macos")]
fn show_main(handle: &tauri::AppHandle) {
    if let Some(window) = handle.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .manage(PendingOpen {
            paths: Mutex::new(files_from_args(std::env::args_os())),
            ..Default::default()
        })
        .on_window_event(|window, event| {
            // On macOS an app outlives its windows: closing the last one hides
            // the app rather than quitting it, and Cmd+Q is how you actually
            // leave. Tearing the window down instead meant every reopen paid
            // for a full process start and a fresh frontend load. Hiding keeps
            // the webview alive, so coming back is immediate.
            #[cfg(target_os = "macos")]
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
            #[cfg(not(target_os = "macos"))]
            {
                let _ = (window, event);
            }
        })
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            folder::scan_folder,
            folder::scan_tree,
            image_info::read_quick_info,
            image_info::read_advanced_metadata,
            image_info::read_file_bytes,
            image_info::compute_histogram,
            image_info::compute_ela,
            image_info::read_c2pa,
            take_pending_open,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|handle, event| {
        // Dock icon clicked while the window was hidden.
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen { .. } = event {
            show_main(handle);
            return;
        }

        // Tauri does not define this event on Linux or Windows, so without the
        // gate the app does not compile there.
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Opened { urls } = event {
            let paths: Vec<String> = urls
                .iter()
                .filter_map(|u| u.to_file_path().ok())
                .map(|p| p.to_string_lossy().into_owned())
                .collect();
            if paths.is_empty() {
                return;
            }
            // Grant before the frontend hears about it, so the first <img>
            // load is already allowed.
            allow_parent_dirs(handle, &paths);
            // Buffer only until the frontend is listening. Past that point the
            // live event is enough, and appending would grow a list nothing
            // ever drains — which matters now the app outlives its window and
            // a single session can serve many opens.
            if let Some(state) = handle.try_state::<PendingOpen>() {
                if !state.frontend_ready.load(Ordering::Acquire) {
                    if let Ok(mut v) = state.paths.lock() {
                        v.extend(paths.iter().cloned());
                    }
                }
            }
            let _ = handle.emit("minzar://open-files", paths);
            // The window may be hidden from an earlier close.
            show_main(handle);
        }

        #[cfg(not(target_os = "macos"))]
        {
            let _ = (handle, event);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::files_from_args;
    use std::ffi::OsString;

    #[test]
    fn a_file_named_on_the_command_line_is_opened() {
        let file = std::env::temp_dir().join(format!("minzar args {}.jpg", std::process::id()));
        std::fs::write(&file, b"x").unwrap();
        let args = ["minzar", file.to_str().unwrap()].map(OsString::from);
        let found = files_from_args(args.into_iter());
        std::fs::remove_file(&file).unwrap();
        assert_eq!(found, [file.to_str().unwrap()]);
    }

    #[test]
    fn a_relative_path_becomes_absolute() {
        // Tests run from the crate root, so Cargo.toml is always there.
        let args = ["minzar", "Cargo.toml"].map(OsString::from);
        let expected = std::env::current_dir().unwrap().join("Cargo.toml");
        assert_eq!(files_from_args(args.into_iter()), [expected.to_str().unwrap()]);
    }

    #[test]
    fn the_program_itself_flags_and_missing_files_are_ignored() {
        let exe = std::env::current_exe().unwrap().into_os_string();
        let args = [exe, "--flag".into(), "/no/such/image.jpg".into()];
        assert!(files_from_args(args.into_iter()).is_empty());
    }
}
