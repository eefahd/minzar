import { useMemo } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { useAppStore, type ListSortKey } from "../store/app";
import { openFolderByPath, openImageByPath } from "../lib/fileOps";
import { formatBytes, formatModified } from "../lib/format";
import { ChevDown, Folder } from "../icons";

const COLUMNS: { key: ListSortKey | null; label: string; className: string }[] = [
  { key: null, label: "", className: "col-thumb" },
  { key: "name", label: "Name", className: "col-name" },
  { key: "size", label: "Size", className: "col-size" },
  { key: "modified", label: "Modified", className: "col-mod" },
  { key: null, label: "Type", className: "col-type" },
];

function extension(name: string): string {
  const i = name.lastIndexOf(".");
  return i === -1 ? "—" : name.slice(i + 1).toUpperCase();
}

export function ListView() {
  const subfolders = useAppStore((s) => s.subfolders);
  const images = useAppStore((s) => s.images);
  const search = useAppStore((s) => s.search);
  const current = useAppStore((s) => s.currentPath);
  const sort = useAppStore((s) => s.listSort);
  const setSort = useAppStore((s) => s.setListSort);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q ? images.filter((i) => i.name.toLowerCase().includes(q)) : images;
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sort.key) {
        case "size":
          return ((a.size ?? 0) - (b.size ?? 0)) * dir;
        case "modified":
          return ((a.modified ?? 0) - (b.modified ?? 0)) * dir;
        default:
          return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }) * dir;
      }
    });
  }, [images, search, sort]);

  return (
    <div className="list-stage">
      <div className="list-head">
        {COLUMNS.map((c) => (
          <div
            key={c.label + c.className}
            className={`${c.className} ${c.key ? "sortable" : ""} ${sort.key === c.key ? "sorted" : ""}`}
            onClick={c.key ? () => setSort(c.key!) : undefined}
            role={c.key ? "button" : undefined}
            title={c.key ? `Sort by ${c.label.toLowerCase()}` : undefined}
          >
            {c.label}
            {c.key && sort.key === c.key && (
              <ChevDown
                className="sort-arrow"
                style={{ transform: sort.dir === "asc" ? "rotate(180deg)" : "none" }}
              />
            )}
          </div>
        ))}
      </div>

      <div className="list-scroll">
        {subfolders.map((f) => (
          <div className="list-row folder" key={f.path} onClick={() => void openFolderByPath(f.path)}>
            <div className="col-thumb">
              <Folder />
            </div>
            <div className="col-name">{f.name}</div>
            <div className="col-size mono">—</div>
            <div className="col-mod mono">{formatModified(f.modified)}</div>
            <div className="col-type">
              {f.image_count ?? 0} image{f.image_count === 1 ? "" : "s"}
            </div>
          </div>
        ))}

        {rows.map((img) => (
          <div
            className={`list-row ${img.path === current ? "active" : ""}`}
            key={img.path}
            onClick={() => void openImageByPath(img.path)}
            title={img.path}
          >
            <div className="col-thumb">
              <img src={convertFileSrc(img.path)} alt="" loading="lazy" draggable={false} />
            </div>
            <div className="col-name">{img.name}</div>
            <div className="col-size mono">{img.size ? formatBytes(img.size) : "—"}</div>
            <div className="col-mod mono">{formatModified(img.modified)}</div>
            <div className="col-type">{extension(img.name)}</div>
          </div>
        ))}

        {rows.length === 0 && subfolders.length === 0 && (
          <div className="grid-empty">
            {search ? `No images match “${search}”.` : "This folder has no images."}
          </div>
        )}
      </div>
    </div>
  );
}
