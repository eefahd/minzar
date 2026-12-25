import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../../store/app";

const SIZE = 148; // loupe diameter in px

interface Props {
  /** Image source, already resolved through convertFileSrc. */
  src: string;
  /** Cursor position relative to the stage, or null when the pointer is away. */
  cursor: { x: number; y: number } | null;
  /** Where the image sits on the stage, so we can map cursor → image pixel. */
  placement: { left: number; top: number; width: number; height: number } | null;
  natural: { w: number; h: number };
}

/**
 * Pixel magnifier. Magnification is done with a scaled background image so it
 * stays smooth; the colour readout samples an offscreen canvas, which can fail
 * if the webview treats the asset as cross-origin — in that case the readout is
 * hidden rather than the whole loupe breaking.
 */
export function Loupe({ src, cursor, placement, natural }: Props) {
  const zoom = useAppStore((s) => s.loupeZoom);
  const setZoom = useAppStore((s) => s.setLoupeZoom);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [sample, setSample] = useState<{ r: number; g: number; b: number } | null>(null);
  const [canSample, setCanSample] = useState(true);

  // Draw the image once per source so pixels can be read back cheaply.
  //
  // The asset: URL taints a canvas, so getImageData throws and the colour
  // readout is lost. Fetching the bytes and drawing from a blob: URL keeps the
  // canvas same-origin, which is what makes the readout possible at all.
  useEffect(() => {
    if (!natural.w || !natural.h) return;
    let cancelled = false;
    let objectUrl: string | null = null;

    const draw = (img: HTMLImageElement) => {
      const c = document.createElement("canvas");
      c.width = natural.w;
      c.height = natural.h;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      try {
        ctx.getImageData(0, 0, 1, 1); // probe for a tainted canvas
        canvasRef.current = c;
        setCanSample(true);
      } catch {
        canvasRef.current = null;
        setCanSample(false);
      }
    };

    const load = (url: string) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = url;
      });

    (async () => {
      try {
        const res = await fetch(src);
        const blob = await res.blob();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        draw(await load(objectUrl));
      } catch {
        // Fall back to the direct source: magnification still works even when
        // the canvas ends up tainted and the readout has to be hidden.
        try {
          if (!cancelled) draw(await load(src));
        } catch {
          if (!cancelled) setCanSample(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, natural.w, natural.h]);

  // Image-space coordinate under the cursor.
  const imgPoint =
    cursor && placement && placement.width > 0 && placement.height > 0
      ? {
          x: ((cursor.x - placement.left) / placement.width) * natural.w,
          y: ((cursor.y - placement.top) / placement.height) * natural.h,
        }
      : null;

  const inside =
    imgPoint !== null &&
    imgPoint.x >= 0 &&
    imgPoint.y >= 0 &&
    imgPoint.x < natural.w &&
    imgPoint.y < natural.h;

  useEffect(() => {
    if (!inside || !imgPoint || !canvasRef.current) {
      setSample(null);
      return;
    }
    const ctx = canvasRef.current.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    try {
      const d = ctx.getImageData(Math.floor(imgPoint.x), Math.floor(imgPoint.y), 1, 1).data;
      setSample({ r: d[0], g: d[1], b: d[2] });
    } catch {
      setSample(null);
    }
  }, [inside, imgPoint?.x, imgPoint?.y]);

  if (!cursor || !inside || !imgPoint) return null;

  // Keep the loupe clear of the pointer, flipping side near the right edge.
  const offset = 22;
  const flip = cursor.x > (placement?.left ?? 0) + (placement?.width ?? 0) - SIZE - offset;
  const left = flip ? cursor.x - SIZE - offset : cursor.x + offset;

  const hexColor = sample
    ? `#${[sample.r, sample.g, sample.b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase()}`
    : null;

  return (
    <div className="loupe-wrap" style={{ left, top: cursor.y - SIZE / 2 }}>
      <div
        className="loupe"
        style={{
          width: SIZE,
          height: SIZE,
          backgroundImage: `url("${src}")`,
          backgroundRepeat: "no-repeat",
          // Scale the whole image up, then shift so the sampled pixel centres.
          backgroundSize: `${natural.w * zoom}px ${natural.h * zoom}px`,
          backgroundPosition: `${-imgPoint.x * zoom + SIZE / 2}px ${-imgPoint.y * zoom + SIZE / 2}px`,
          imageRendering: zoom >= 4 ? "pixelated" : "auto",
        }}
      >
        <div className="loupe-cross" />
      </div>
      <div className="loupe-info mono" onMouseDown={(e) => e.stopPropagation()}>
        <div className="loupe-xy">
          {Math.floor(imgPoint.x)}, {Math.floor(imgPoint.y)}
        </div>
        {hexColor ? (
          <div className="loupe-color">
            <span className="sw" style={{ background: hexColor }} />
            {hexColor}
          </div>
        ) : canSample ? null : (
          <div className="loupe-color dim">colour readout unavailable</div>
        )}
        <div className="loupe-zoom">
          <button onClick={() => setZoom(zoom / 2)} title="Less magnification">
            −
          </button>
          <span>{zoom}×</span>
          <button onClick={() => setZoom(zoom * 2)} title="More magnification">
            +
          </button>
        </div>
      </div>
    </div>
  );
}
