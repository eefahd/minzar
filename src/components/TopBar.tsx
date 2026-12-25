import type { ReactElement } from "react";
import { useAppStore } from "../store/app";
import {
  Brand,
  Compare,
  Grid,
  Image as ImageIcon,
  List,
  Mode,
  ModeAdv,
  Moon,
  PanelL,
  PanelR,
  Search,
  Settings,
  Sun,
} from "../icons";
import { openFolderDialog, openImageDialog } from "../lib/fileOps";
import { tip } from "../lib/shortcuts";
import { ToolsMenu } from "./ToolsMenu";
import type { ViewMode } from "../types";

const VIEWS: { id: ViewMode; label: string; icon: ReactElement; needsFolder?: boolean }[] = [
  { id: "single", label: "Single", icon: <ImageIcon /> },
  { id: "grid", label: "Grid", icon: <Grid />, needsFolder: true },
  { id: "list", label: "List", icon: <List />, needsFolder: true },
  { id: "compare", label: "Compare", icon: <Compare />, needsFolder: true },
];

export function TopBar() {
  const theme = useAppStore((s) => s.theme);
  const mode = useAppStore((s) => s.mode);
  const left = useAppStore((s) => s.left);
  const right = useAppStore((s) => s.right);
  const view = useAppStore((s) => s.view);
  const search = useAppStore((s) => s.search);
  const folder = useAppStore((s) => s.folderPath);

  const setMode = useAppStore((s) => s.setMode);
  const setView = useAppStore((s) => s.setView);
  const setSearch = useAppStore((s) => s.setSearch);
  const toggleLeft = useAppStore((s) => s.toggleLeft);
  const toggleRight = useAppStore((s) => s.toggleRight);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);

  return (
    <div className="topbar">
      <div className="brand">
        <div className="mark">
          <Brand />
        </div>
        <span>Minzar</span>
      </div>

      <div className="menu">
        <button className="item" onClick={openImageDialog} title={tip("openImage")}>
          Open image
        </button>
        <button className="item" onClick={openFolderDialog} title={tip("openFolder")}>
          Open folder
        </button>
        <ToolsMenu />
      </div>

      <div className="spacer" />

      <div className="seg" title="View mode">
        {VIEWS.map((vw) => {
          const disabled = vw.needsFolder && !folder;
          return (
            <button
              key={vw.id}
              className={view === vw.id ? "on" : ""}
              onClick={() => setView(vw.id)}
              disabled={disabled}
              title={disabled ? `${vw.label} — open a folder first` : vw.label}
            >
              {vw.icon} {vw.label}
            </button>
          );
        })}
      </div>

      <label className="search" title={`Filter the current folder by filename (${tip("focusSearch")})`}>
        <Search />
        <input
          type="text"
          placeholder={folder ? "Filter by name…" : "Open a folder first"}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          disabled={!folder}
          spellCheck={false}
        />
        {search && (
          <button className="search-clear" onClick={() => setSearch("")} title="Clear filter" aria-label="Clear filter">
            ×
          </button>
        )}
      </label>

      <div
        className="seg"
        title="App mode — Simple skips advanced metadata for fast navigation; Advanced loads everything."
      >
        <button className={mode === "simple" ? "on" : ""} onClick={() => setMode("simple")}>
          <Mode /> Simple
        </button>
        <button className={mode === "advanced" ? "on" : ""} onClick={() => setMode("advanced")}>
          <ModeAdv /> Advanced
        </button>
      </div>

      <div className="toggle-rail">
        <button className={left === "open" ? "on" : ""} onClick={toggleLeft} title={tip("toggleLeft")}>
          <PanelL />
        </button>
        <button className={right === "open" ? "on" : ""} onClick={toggleRight} title={tip("toggleRight")}>
          <PanelR />
        </button>
      </div>

      <button className="iconbtn theme-toggle" onClick={toggleTheme} title={tip("toggleTheme")}>
        {theme === "dark" ? <Moon className="moon" /> : <Sun className="sun" />}
      </button>
      <button className="iconbtn" onClick={() => setSettingsOpen(true)} title={tip("openSettings")}>
        <Settings />
      </button>
    </div>
  );
}
