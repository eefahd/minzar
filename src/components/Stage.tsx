import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { useAppStore } from "../store/app";
import { StageTools } from "./StageTools";
import { GridView } from "./GridView";
import { ListView } from "./ListView";
import { CompareView } from "./CompareView";
import { CompositionGrid } from "./overlays/CompositionGrid";
import { Loupe } from "./overlays/Loupe";
import { openFolderDialog, openImageDialog } from "../lib/fileOps";
import { keyLabel } from "../lib/shortcuts";
import { Image as ImageIcon } from "../icons";

/** A click must travel this far before it counts as a pan. */
const DRAG_THRESHOLD = 3;

export function Stage() {
  const view = useAppStore((s) => s.view);
  const path = useAppStore((s) => s.currentPath);
  const folder = useAppStore((s) => s.folderPath);

  if (view === "compare") return <CompareView />;
  if (view === "grid" && folder) return <GridView />;
  if (view === "list" && folder) return <ListView />;
  return <SingleView path={path} />;
}

function SingleView({ path }: { path: string | null }) {
  const v = useAppStore((s) => s.imageView);
  const setImageView = useAppStore((s) => s.setImageView);
  const showGrid = useAppStore((s) => s.showGrid);
  const showLoupe = useAppStore((s) => s.showLoupe);
  const ela = useAppStore((s) => s.ela);
  const elaVisible = useAppStore((s) => s.elaVisible);
  const elaOpacity = useAppStore((s) => s.elaOpacity);

  const stageRef = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState({ w: 0, h: 0 });
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const dragRef = useRef<{ x: number; y: number; px: number; py: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setNatural({ w: 0, h: 0 });
  }, [path]);

  useEffect(() => {
    if (!stageRef.current) return;
    const el = stageRef.current;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      setStage({ w: r.width, h: r.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { scale, panX, panY, ready } = useMemo(() => {
    if (!natural.w || !natural.h || !stage.w || !stage.h) {
      return { scale: 1, panX: 0, panY: 0, ready: false };
    }
    const isRot = Math.abs(v.rotation % 180) === 90;
    const eW = isRot ? natural.h : natural.w;
    const eH = isRot ? natural.w : natural.h;
    const fitScale = Math.min((stage.w - 32) / eW, (stage.h - 32) / eH);
    if (v.fit) {
      return { scale: fitScale, panX: stage.w / 2, panY: stage.h / 2, ready: true };
    }
    return { scale: v.zoom, panX: v.panX || stage.w / 2, panY: v.panY || stage.h / 2, ready: true };
  }, [natural.w, natural.h, stage.w, stage.h, v.fit, v.zoom, v.panX, v.panY, v.rotation]);

  const onWheel = useCallback(
    (e: React.WheelEvent) => {
      if (!path || !ready || !stageRef.current) return;
      e.preventDefault();
      const rect = stageRef.current.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      const newScale = Math.max(0.05, Math.min(64, scale * factor));
      setImageView({
        ...v,
        fit: false,
        zoom: newScale,
        // Keep the image point under the cursor pinned in place.
        panX: cx - (cx - panX) * (newScale / scale),
        panY: cy - (cy - panY) * (newScale / scale),
      });
    },
    [path, ready, scale, panX, panY, v, setImageView]
  );

  const onMouseDown = (e: React.MouseEvent) => {
    if (!path || !ready || e.button !== 0) return;
    dragRef.current = { x: e.clientX, y: e.clientY, px: panX, py: panY, moved: false };
  };

  const onMouseMove = (e: React.MouseEvent) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (rect) setCursor({ x: e.clientX - rect.left, y: e.clientY - rect.top });

    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    // Only commit a pan once the pointer has genuinely travelled. Without this
    // a plain click with a pixel of jitter silently drops the image out of fit.
    if (!d.moved && Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return;
    d.moved = true;
    setDragging(true);
    setImageView({ ...v, fit: false, zoom: scale, panX: d.px + dx, panY: d.py + dy });
  };

  const onMouseUp = () => {
    dragRef.current = null;
    setDragging(false);
  };

  const onDoubleClick = () => {
    if (v.fit) setImageView({ ...v, fit: false, zoom: 1, panX: stage.w / 2, panY: stage.h / 2 });
    else setImageView({ ...v, fit: true });
  };

  // Where the image actually sits on the stage — the loupe needs this to map
  // a cursor position back to an image pixel.
  const placement = useMemo(() => {
    if (!ready) return null;
    const isRot = Math.abs(v.rotation % 180) === 90;
    const w = (isRot ? natural.h : natural.w) * scale;
    const h = (isRot ? natural.w : natural.h) * scale;
    return { left: panX - w / 2, top: panY - h / 2, width: w, height: h };
  }, [ready, natural.w, natural.h, scale, panX, panY, v.rotation]);

  const src = path ? convertFileSrc(path) : "";
  const transform =
    `translate(-50%, -50%) scale(${scale}) rotate(${v.rotation}deg) ` +
    `scaleX(${v.flipH ? -1 : 1}) scaleY(${v.flipV ? -1 : 1})`;

  return (
    <div
      className="stage"
      ref={stageRef}
      onWheel={onWheel}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={() => {
        onMouseUp();
        setCursor(null);
      }}
      onDoubleClick={onDoubleClick}
      style={{ cursor: !path ? "default" : dragging ? "grabbing" : showLoupe ? "crosshair" : "grab" }}
    >
      {path ? (
        <>
          <img
            key={path}
            className="photo"
            src={src}
            alt=""
            draggable={false}
            onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            style={{
              position: "absolute",
              left: panX,
              top: panY,
              width: natural.w || "auto",
              height: natural.h || "auto",
              maxWidth: "none",
              maxHeight: "none",
              transform,
              transformOrigin: "50% 50%",
              visibility: ready ? "visible" : "hidden",
              willChange: "transform",
              userSelect: "none",
              pointerEvents: "none",
              imageRendering: scale > 4 ? "pixelated" : "auto",
            }}
          />

          {/* ELA sits in the same place as the photo so regions line up. */}
          {ela && elaVisible && ready && (
            <img
              className="ela-overlay"
              src={`data:image/png;base64,${ela.png_base64}`}
              alt=""
              draggable={false}
              style={{
                position: "absolute",
                left: panX,
                top: panY,
                width: natural.w || "auto",
                height: natural.h || "auto",
                maxWidth: "none",
                maxHeight: "none",
                transform,
                transformOrigin: "50% 50%",
                opacity: elaOpacity,
                pointerEvents: "none",
              }}
            />
          )}

          {showGrid && placement && (
            <CompositionGrid
              frame={{
                left: placement.left,
                top: placement.top,
                width: placement.width,
                height: placement.height,
              }}
            />
          )}

          {showLoupe && ready && (
            <Loupe src={src} cursor={cursor} placement={placement} natural={natural} />
          )}
        </>
      ) : (
        <EmptyStage />
      )}

      <PhotoHud scale={scale} fit={v.fit} natural={natural} />
      <StageTools />
    </div>
  );
}

function PhotoHud({ scale, fit, natural }: { scale: number; fit: boolean; natural: { w: number; h: number } }) {
  const q = useAppStore((s) => s.quickInfo);
  const ela = useAppStore((s) => s.ela);
  const elaVisible = useAppStore((s) => s.elaVisible);
  const setElaOpacity = useAppStore((s) => s.setElaOpacity);
  const elaOpacity = useAppStore((s) => s.elaOpacity);

  if (!q && !natural.w) return null;
  const w = q?.width || natural.w;
  const h = q?.height || natural.h;

  return (
    <div className="photo-hud" onMouseDown={(e) => e.stopPropagation()}>
      <span className="chip">
        {w} × {h}
      </span>
      <span className="chip">{fit ? "Fit" : `${Math.round(scale * 100)} %`}</span>
      {ela && elaVisible && (
        <span className="chip ela-chip">
          ELA q{ela.quality} ×{ela.amplify}
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={elaOpacity}
            onChange={(e) => setElaOpacity(parseFloat(e.target.value))}
            title="Overlay opacity"
          />
        </span>
      )}
    </div>
  );
}

function EmptyStage() {
  return (
    <div className="empty-stage">
      <div className="ico">
        <ImageIcon />
      </div>
      <h2>Open an image to begin</h2>
      <p>
        Minzar shows previews instantly and parses EXIF, JPEG markers, hashes and forensic
        signals on demand.
      </p>
      <div className="actions">
        <button className="btn" onClick={openImageDialog}>
          Open image ({keyLabel("openImage")})
        </button>
        <button className="btn secondary" onClick={openFolderDialog}>
          Open folder ({keyLabel("openFolder")})
        </button>
      </div>
    </div>
  );
}
