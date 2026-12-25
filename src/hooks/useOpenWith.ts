import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { openImageByPath } from "../lib/fileOps";

/**
 * Open images handed to us by the OS — double-clicking a file in Finder, or
 * "Open With → Minzar".
 *
 * Two paths are needed because the event can land either side of the webview
 * existing: a cold start buffers it in Rust and we drain that on mount, while a
 * warm start delivers it live.
 */
export function useOpenWith() {
  useEffect(() => {
    let disposed = false;

    // Cold start: whatever arrived before we were listening.
    void invoke<string[]>("take_pending_open")
      .then((paths) => {
        if (!disposed && paths.length > 0) void openImageByPath(paths[0], { revealInTree: true });
      })
      .catch(() => {
        /* not fatal — the app simply opens empty */
      });

    // Warm start: the app is already running and Finder hands it another file.
    const unlisten = listen<string[]>("minzar://open-files", (e) => {
      const paths = e.payload;
      if (!disposed && paths?.length) void openImageByPath(paths[0], { revealInTree: true });
    });

    return () => {
      disposed = true;
      void unlisten.then((f) => f());
    };
  }, []);
}
