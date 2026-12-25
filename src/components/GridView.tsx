import { useMemo } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { useAppStore } from "../store/app";
import { openFolderByPath, openImageByPath } from "../lib/fileOps";
import { Folder, ZoomIn, ZoomOut } from "../icons";

function bytesShort(n?: number | null): string {
  if (!n) return "";
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function GridView() {
  const subfolders = useAppStore((s) => s.subfolders);
  const images = useAppStore((s) => s.images);
  const search = useAppStore((s) => s.search);
  const thumbSize = useAppStore((s) => s.thumbSize);
  const setThumbSize = useAppStore((s) => s.setThumbSize);
  const current = useAppStore((s) => s.currentPath);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return images;
    return images.filter((i) => i.name.toLowerCase().includes(q));
  }, [images, search]);

  return (
    <div className="grid-stage">
      <div className="grid-toolbar">
        <span className="grid-count">
          {filtered.length}
          {search ? " / " + images.length : ""} image{filtered.length === 1 ? "" : "s"}
          {subfolders.length > 0
            ? ` · ${subfolders.length} folder${subfolders.length === 1 ? "" : "s"}`
            : ""}
        </span>
        <div className="spacer" />
        <button className="iconbtn" onClick={() => setThumbSize(thumbSize - 24)} title="Smaller">
          <ZoomOut />
        </button>
        <input
          type="range"
          min={64}
          max={360}
          step={4}
          value={thumbSize}
          onChange={(e) => setThumbSize(parseInt(e.target.value, 10))}
          className="thumb-slider"
          title={`Thumbnail size: ${thumbSize}px`}
        />
        <button className="iconbtn" onClick={() => setThumbSize(thumbSize + 24)} title="Larger">
          <ZoomIn />
        </button>
      </div>

      <div
        className="grid-scroll"
        style={{ ["--thumb-size" as unknown as string]: `${thumbSize}px` }}
      >
        {subfolders.length > 0 && (
          <>
            <div className="grid-section">Folders</div>
            <div className="grid-cells folders">
              {subfolders.map((s) => (
                <button
                  key={s.path}
                  className="grid-cell folder"
                  onClick={() => void openFolderByPath(s.path)}
                  title={s.path}
                >
                  <div className="cell-img folder-tile">
                    <Folder />
                  </div>
                  <div className="cell-name">{s.name}</div>
                  <div className="cell-meta">
                    {s.image_count ?? 0} image{s.image_count === 1 ? "" : "s"}
                  </div>
                </button>
              ))}
            </div>
          </>
        )}

        {filtered.length > 0 ? (
          <>
            {subfolders.length > 0 && <div className="grid-section">Images</div>}
            <div className="grid-cells">
              {filtered.map((img) => (
                <button
                  key={img.path}
                  className={`grid-cell ${img.path === current ? "active" : ""}`}
                  onClick={() => void openImageByPath(img.path)}
                  title={img.name}
                >
                  <div className="cell-img">
                    <img src={convertFileSrc(img.path)} alt="" loading="lazy" draggable={false} />
                  </div>
                  <div className="cell-name">{img.name}</div>
                  <div className="cell-meta">{bytesShort(img.size)}</div>
                </button>
              ))}
            </div>
          </>
        ) : search ? (
          <div className="grid-empty">No images match “{search}”.</div>
        ) : (
          <div className="grid-empty">This folder has no images.</div>
        )}
      </div>
    </div>
  );
}
