import { useEffect, useMemo, useRef } from "react";
import { useAppStore } from "../store/app";
import { openFolderByPath, openFolderDialog, previewFolder, toggleTreeNode } from "../lib/fileOps";
import { tip } from "../lib/shortcuts";
import { ChevDown, ChevronsLeft, ChevronsRight, Folder, Plus, Search } from "../icons";

function basename(path: string) {
  const i = path.replace(/\\/g, "/").lastIndexOf("/");
  return i === -1 ? path : path.slice(i + 1);
}

interface Row {
  path: string;
  name: string;
  depth: number;
  expanded: boolean;
  loading: boolean;
  count: number | null;
}

export function FolderSidebar() {
  const treeRoot = useAppStore((s) => s.treeRoot);
  const tree = useAppStore((s) => s.tree);
  const selected = useAppStore((s) => s.treeSelected);
  const folderPath = useAppStore((s) => s.folderPath);
  const images = useAppStore((s) => s.images);
  const subfolders = useAppStore((s) => s.subfolders);
  const setLeft = useAppStore((s) => s.setLeft);
  const setTreeSelected = useAppStore((s) => s.setTreeSelected);

  const listRef = useRef<HTMLDivElement>(null);

  /**
   * The tree flattened to the rows actually on screen. Keyboard navigation
   * works on this list, so ↑/↓ move to what you can see rather than to some
   * position in a nested structure.
   */
  const rows = useMemo<Row[]>(() => {
    if (!treeRoot) return [];
    const out: Row[] = [
      {
        path: treeRoot,
        name: basename(treeRoot),
        depth: 0,
        expanded: !!tree[treeRoot],
        loading: !!tree[treeRoot]?.loading,
        count: null,
      },
    ];
    const walk = (parent: string, depth: number) => {
      const node = tree[parent];
      if (!node || node.loading) return;
      for (const child of node.children) {
        out.push({
          path: child.path,
          name: child.name,
          depth,
          expanded: !!tree[child.path],
          loading: !!tree[child.path]?.loading,
          count: child.image_count ?? null,
        });
        if (tree[child.path]) walk(child.path, depth + 1);
      }
    };
    walk(treeRoot, 1);
    return out;
  }, [treeRoot, tree]);

  // Keep the keyboard cursor on screen as it moves.
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(".node.selected")
      ?.scrollIntoView({ block: "nearest" });
  }, [selected, rows.length]);

  const move = (delta: number) => {
    if (rows.length === 0) return;
    const i = rows.findIndex((r) => r.path === selected);
    const next = Math.max(0, Math.min(rows.length - 1, (i === -1 ? 0 : i) + delta));
    previewFolder(rows[next].path);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    // ← and → belong to image navigation unconditionally, so they are left to
    // bubble up to the global handler even while the tree has focus.
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        move(1);
        return;
      case "ArrowUp":
        e.preventDefault();
        move(-1);
        return;
      case "Home":
        e.preventDefault();
        if (rows.length) previewFolder(rows[0].path);
        return;
      case "End":
        e.preventDefault();
        if (rows.length) previewFolder(rows[rows.length - 1].path);
        return;
      case " ":
        // Expand/collapse. ←/→ would be conventional here but they are spoken
        // for by image navigation.
        e.preventDefault();
        if (selected) void toggleTreeNode(selected);
        return;
      case "Enter":
        e.preventDefault();
        if (selected) void openFolderByPath(selected);
        return;
      default:
        return;
    }
  };

  const focusSearch = () => {
    setLeft("open");
    document.querySelector<HTMLInputElement>(".search input")?.focus();
  };

  return (
    <aside className="side">
      <div className="rail-collapsed">
        <button className="iconbtn" onClick={() => setLeft("open")} title={tip("toggleLeft")}>
          <ChevronsRight />
        </button>
        <button className="iconbtn on" title="Folders" onClick={() => setLeft("open")}>
          <Folder />
        </button>
        <button className="iconbtn" title={tip("focusSearch")} onClick={focusSearch}>
          <Search />
        </button>
      </div>

      <div className="side-h">
        <h3>Folders</h3>
        <div style={{ display: "flex", gap: 2 }}>
          <button className="add" onClick={openFolderDialog} title="Open folder…">
            <Plus />
          </button>
          <button className="add" onClick={() => setLeft("closed")} title={tip("toggleLeft")}>
            <ChevronsLeft />
          </button>
        </div>
      </div>

      <div
        className="tree"
        ref={listRef}
        role="tree"
        tabIndex={treeRoot ? 0 : -1}
        aria-label="Folders"
        onKeyDown={onKeyDown}
        // Clicking a row does not focus a tabindex ancestor on its own, so the
        // arrows would silently do nothing after a click — exactly when someone
        // would expect to start using them.
        onMouseDown={() => listRef.current?.focus()}
        onFocus={() => {
          // Give the cursor somewhere to start from on first focus.
          if (!selected && rows.length) setTreeSelected(rows[0].path);
        }}
      >
        {treeRoot ? (
          <>
            {rows.map((r) => (
              <TreeRow
                key={r.path}
                row={r}
                isRoot={r.path === treeRoot}
                isSelected={r.path === selected}
                isShown={r.path === folderPath}
              />
            ))}
            {rows.length === 1 && !tree[treeRoot]?.loading && (
              <div className="tree-note">No subfolders.</div>
            )}
            <div className="tree-hint">
              ↑↓ browse · Space expand · Enter open
            </div>
          </>
        ) : (
          <div className="tree-empty">
            No folder open.
            <button
              className="qbtn primary"
              style={{ marginTop: 12, width: "100%" }}
              onClick={openFolderDialog}
            >
              Open folder…
            </button>
          </div>
        )}
      </div>

      <div className="side-foot">
        <div className="row">
          <span>Items</span>
          <span className="mono">{images.length + subfolders.length}</span>
        </div>
        <div className="row">
          <span>Images</span>
          <span className="mono">{images.length}</span>
        </div>
      </div>
    </aside>
  );
}

function TreeRow({
  row,
  isRoot,
  isSelected,
  isShown,
}: {
  row: Row;
  isRoot: boolean;
  /** Carries the keyboard cursor. */
  isSelected: boolean;
  /** Its contents are what the main area is currently displaying. */
  isShown: boolean;
}) {
  return (
    <div
      className={`node ${isSelected ? "selected" : ""} ${isShown ? "shown" : ""} ${isRoot ? "root" : ""}`}
      style={{ paddingLeft: 10 + row.depth * 12 }}
      title={row.path}
      role="treeitem"
      aria-selected={isSelected}
      aria-expanded={row.expanded}
      aria-level={row.depth + 1}
      // Single click previews. Double-click enters and re-roots.
      onClick={() => previewFolder(row.path)}
      onDoubleClick={() => void openFolderByPath(row.path)}
    >
      <button
        className="chev-btn"
        onClick={(e) => {
          e.stopPropagation();
          void toggleTreeNode(row.path);
        }}
        title={row.expanded ? "Collapse (Space)" : "Expand (Space)"}
        tabIndex={-1}
        aria-hidden="true"
      >
        <ChevDown
          className={`chev ${row.loading ? "spin" : ""}`}
          style={{ transform: row.expanded ? "none" : "rotate(-90deg)" }}
        />
      </button>
      <Folder className="ico" />
      <span className="name">{row.name}</span>
      <span className="count">{row.count ?? ""}</span>
    </div>
  );
}
