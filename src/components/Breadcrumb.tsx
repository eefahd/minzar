import { useAppStore } from "../store/app";
import { ChevLeft, ChevRight, Folder } from "../icons";
import { openFolderByPath, selectByIndex, visibleImages } from "../lib/fileOps";

function splitPath(p: string): { segments: string[]; paths: string[] } {
  // POSIX paths: leading "/" → root. Windows paths: "C:\\foo\\bar".
  // For now handle POSIX which is what Tauri returns on macOS/Linux.
  const isPosix = p.startsWith("/");
  const parts = p.split(/[\\/]/).filter(Boolean);
  if (isPosix) {
    const paths = parts.map((_, i) => "/" + parts.slice(0, i + 1).join("/"));
    return { segments: parts, paths };
  }
  // Windows: first part is "C:" — keep as-is, join with backslash
  const paths = parts.map((_, i) => parts.slice(0, i + 1).join("\\"));
  return { segments: parts, paths };
}

export function Breadcrumb() {
  const folder = useAppStore((s) => s.folderPath);
  const path = useAppStore((s) => s.currentPath);
  const mode = useAppStore((s) => s.mode);
  const view = useAppStore((s) => s.view);

  if (!folder && !path) {
    return (
      <div className="breadcrumb">
        <span className="crumb">No folder open</span>
      </div>
    );
  }

  const folderForCrumb = folder ?? (path ? path.replace(/[\\/][^\\/]+$/, "") : "");
  const { segments, paths } = splitPath(folderForCrumb);
  // Show last 4 segments; collapse earlier with an ellipsis crumb (still clickable to the root before the visible ones)
  const showMax = 4;
  const overflow = segments.length > showMax;
  const start = overflow ? segments.length - showMax : 0;
  const visible = segments.slice(start);
  const visiblePaths = paths.slice(start);

  const fileName = path && view === "single" ? path.split(/[\\/]/).pop() : null;
  // Count within the filtered set so "3 / 12" matches what the arrows step through.
  const list = visibleImages();
  const idx = path ? list.findIndex((e) => e.path === path) : -1;

  return (
    <div className="breadcrumb">
      <Folder style={{ width: 13, height: 13, color: "var(--muted)" }} />
      {overflow && (
        <>
          <button
            className="crumb-btn"
            onClick={() => openFolderByPath(paths[start - 1])}
            title={paths[start - 1]}
          >
            …
          </button>
          <span className="sep">›</span>
        </>
      )}
      {visible.map((seg, i) => {
        const isLast = i === visible.length - 1;
        return (
          <span key={visiblePaths[i]} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <button
              className={`crumb-btn ${isLast && !fileName ? "active" : ""}`}
              onClick={() => openFolderByPath(visiblePaths[i])}
              title={visiblePaths[i]}
            >
              {seg}
            </button>
            {(!isLast || fileName) && <span className="sep">›</span>}
          </span>
        );
      })}
      {fileName && <span className="crumb mono active">{fileName}</span>}

      <div className="right">
        {mode === "simple" && (
          <span
            className="lazy-hint"
            title="Simple mode: advanced metadata is not parsed during navigation. Switch to Advanced or open the inspector to load it."
          >
            ⚡ fast nav · metadata deferred
          </span>
        )}
        {view === "single" && path && list.length > 0 && idx !== -1 && (
          <>
            <span className="stat">
              {idx + 1} / {list.length}
            </span>
            <button className="iconbtn" onClick={() => selectByIndex(-1)} title="Previous (←)">
              <ChevLeft />
            </button>
            <button className="iconbtn" onClick={() => selectByIndex(1)} title="Next (→)">
              <ChevRight />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
