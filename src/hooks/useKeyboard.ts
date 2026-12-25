import { useEffect } from "react";
import { useAppStore } from "../store/app";
import { matchShortcut, SHORTCUTS, type ShortcutId } from "../lib/shortcuts";
import { loadAdvanced, loadEla, openFolderDialog, openImageDialog, selectByIndex } from "../lib/fileOps";

const NEEDS_IMAGE = new Set(SHORTCUTS.filter((s) => s.needsImage).map((s) => s.id));

export function useKeyboard() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      // Escape must still work while typing — it's how you leave the field.
      if (typing && e.key !== "Escape") return;

      const id = matchShortcut(e);
      if (!id) return;

      const s = useAppStore.getState();
      if (NEEDS_IMAGE.has(id) && !s.currentPath) return;

      const handlers: Record<ShortcutId, () => void> = {
        openImage: () => void openImageDialog(),
        openFolder: () => void openFolderDialog(),
        openSettings: () => s.setSettingsOpen(true),

        toggleLeft: s.toggleLeft,
        toggleRight: s.toggleRight,
        focusSearch: () => document.querySelector<HTMLInputElement>(".search input")?.focus(),
        dismiss: () => {
          if (typing) {
            (target as HTMLElement).blur();
            return;
          }
          if (s.settingsOpen) s.setSettingsOpen(false);
          else if (s.elaVisible) s.setElaVisible(false);
          else if (s.showLoupe) s.toggleLoupe();
          else if (s.search) s.setSearch("");
        },

        toggleTheme: s.toggleTheme,
        modeSimple: () => s.setMode("simple"),
        modeAdvanced: () => s.setMode("advanced"),

        prevImage: () => selectByIndex(-1),
        nextImage: () => selectByIndex(1),

        zoomIn: s.zoomIn,
        zoomOut: s.zoomOut,
        fit: s.fitImage,
        actualSize: s.actualSize,
        rotateRight: s.rotateRight,
        rotateLeft: s.rotateLeft,
        flipH: s.flipHorizontal,
        flipV: s.flipVertical,

        loadMetadata: () => s.currentPath && void loadAdvanced(s.currentPath),
        toggleGrid: s.toggleGrid,
        toggleLoupe: s.toggleLoupe,
        toggleEla: () => {
          if (!s.currentPath) return;
          if (s.ela) s.toggleEla();
          else void loadEla(s.currentPath);
        },
      };

      e.preventDefault();
      handlers[id]();
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
