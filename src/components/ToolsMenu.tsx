import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../store/app";
import { loadAdvanced, loadEla, loadHistogram } from "../lib/fileOps";
import { keyLabel } from "../lib/shortcuts";

interface Item {
  label: string;
  hint?: string;
  shortcut?: string;
  run: () => void;
  disabled?: boolean;
}

export function ToolsMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const path = useAppStore((s) => s.currentPath);
  const s = useAppStore.getState;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const items: Item[] = [
    {
      label: "Load advanced metadata",
      hint: "EXIF, hashes and JPEG structure",
      shortcut: keyLabel("loadMetadata"),
      disabled: !path,
      run: () => path && void loadAdvanced(path),
    },
    {
      label: "Error Level Analysis",
      hint: "Recompress and amplify the difference",
      shortcut: keyLabel("toggleEla"),
      disabled: !path,
      run: () => path && void loadEla(path),
    },
    {
      label: "Compute histogram",
      hint: "Per-channel tonal distribution",
      disabled: !path,
      run: () => {
        if (!path) return;
        s().setInspectorTab("histogram");
        s().setRight("open");
        void loadHistogram(path);
      },
    },
    {
      label: "Loupe",
      hint: "Pixel magnifier with colour readout",
      shortcut: keyLabel("toggleLoupe"),
      disabled: !path,
      run: () => s().toggleLoupe(),
    },
    {
      label: "Composition grid",
      hint: "Thirds, phi, quarters, diagonals",
      shortcut: keyLabel("toggleGrid"),
      disabled: !path,
      run: () => s().toggleGrid(),
    },
    {
      label: "Compare two images",
      hint: "Split, onion-skin or side by side",
      run: () => s().setView("compare"),
    },
    {
      label: "Hex view",
      hint: "Raw bytes, paged",
      disabled: !path,
      run: () => {
        s().setInspectorTab("hex");
        s().setRight("open");
      },
    },
  ];

  return (
    <div className="menu-wrap" ref={ref}>
      <button
        className={`item ${open ? "on" : ""}`}
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        Tools
      </button>
      {open && (
        <div className="dropdown" role="menu">
          {items.map((it) => (
            <button
              key={it.label}
              className="dd-item"
              role="menuitem"
              disabled={it.disabled}
              onClick={() => {
                it.run();
                setOpen(false);
              }}
            >
              <span className="dd-label">{it.label}</span>
              {it.shortcut && <kbd>{it.shortcut}</kbd>}
              {it.hint && <span className="dd-hint">{it.hint}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
