import { useAppStore } from "../store/app";
import { loadEla } from "../lib/fileOps";
import { tip } from "../lib/shortcuts";
import {
  Eye,
  Fit,
  FlipH,
  FlipV,
  GridOverlay,
  Loupe as LoupeIcon,
  RotateCcw,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from "../icons";

export function StageTools() {
  const v = useAppStore((s) => s.imageView);
  const path = useAppStore((s) => s.currentPath);
  const view = useAppStore((s) => s.view);
  const zoomIn = useAppStore((s) => s.zoomIn);
  const zoomOut = useAppStore((s) => s.zoomOut);
  const fitImage = useAppStore((s) => s.fitImage);
  const actualSize = useAppStore((s) => s.actualSize);
  const rotateLeft = useAppStore((s) => s.rotateLeft);
  const rotateRight = useAppStore((s) => s.rotateRight);
  const flipH = useAppStore((s) => s.flipHorizontal);
  const flipV = useAppStore((s) => s.flipVertical);

  const showGrid = useAppStore((s) => s.showGrid);
  const toggleGrid = useAppStore((s) => s.toggleGrid);
  const showLoupe = useAppStore((s) => s.showLoupe);
  const toggleLoupe = useAppStore((s) => s.toggleLoupe);
  const ela = useAppStore((s) => s.ela);
  const elaVisible = useAppStore((s) => s.elaVisible);
  const elaLoading = useAppStore((s) => s.elaLoading);
  const toggleEla = useAppStore((s) => s.toggleEla);
  const quickInfo = useAppStore((s) => s.quickInfo);

  if (!path || view !== "single") return null;

  const decodable = quickInfo?.decodable !== false;

  const onEla = () => {
    if (ela) toggleEla();
    else void loadEla(path);
  };

  return (
    <div className="stage-tools" onMouseDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <button className="tool" onClick={zoomOut} title={tip("zoomOut")}>
        <ZoomOut />
      </button>
      <span className="zoom-val">{v.fit ? "Fit" : `${Math.round(v.zoom * 100)} %`}</span>
      <button className="tool" onClick={zoomIn} title={tip("zoomIn")}>
        <ZoomIn />
      </button>

      <span className="div" />

      <button className={`tool ${v.fit ? "on" : ""}`} onClick={fitImage} title={tip("fit")}>
        <Fit />
      </button>
      <button
        className={`tool ${!v.fit && Math.abs(v.zoom - 1) < 0.001 ? "on" : ""}`}
        onClick={actualSize}
        title={tip("actualSize")}
      >
        <span className="mono" style={{ fontSize: 11 }}>
          100%
        </span>
      </button>

      <span className="div" />

      <button className="tool" onClick={rotateLeft} title={tip("rotateLeft")}>
        <RotateCcw />
      </button>
      <button className="tool" onClick={rotateRight} title={tip("rotateRight")}>
        <RotateCw />
      </button>
      <button className={`tool ${v.flipH ? "on" : ""}`} onClick={flipH} title={tip("flipH")}>
        <FlipH />
      </button>
      <button className={`tool ${v.flipV ? "on" : ""}`} onClick={flipV} title={tip("flipV")}>
        <FlipV />
      </button>

      <span className="div" />

      <button className={`tool ${showLoupe ? "on" : ""}`} onClick={toggleLoupe} title={tip("toggleLoupe")}>
        <LoupeIcon />
      </button>
      <button
        className={`tool ${elaVisible ? "on" : ""} ${elaLoading ? "busy" : ""}`}
        onClick={onEla}
        disabled={elaLoading || !decodable}
        title={
          !decodable
            ? "ELA needs a decodable format"
            : elaLoading
              ? "Computing ELA…"
              : tip("toggleEla")
        }
      >
        <Eye />
      </button>
      <button className={`tool ${showGrid ? "on" : ""}`} onClick={toggleGrid} title={tip("toggleGrid")}>
        <GridOverlay />
      </button>
    </div>
  );
}
