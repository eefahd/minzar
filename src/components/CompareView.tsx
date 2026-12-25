import { useCallback, useEffect, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { useAppStore } from "../store/app";
import type { CompareMode } from "../types";

const MODES: { id: CompareMode; label: string; hint: string }[] = [
  { id: "split", label: "Split", hint: "Drag the divider to wipe between A and B" },
  { id: "onion", label: "Onion-skin", hint: "Fade A over B" },
  { id: "sbs", label: "Side by side", hint: "Two panes, zoom and pan locked together" },
];

export function CompareView() {
  const images = useAppStore((s) => s.images);
  const a = useAppStore((s) => s.compareA);
  const b = useAppStore((s) => s.compareB);
  const setA = useAppStore((s) => s.setCompareA);
  const setB = useAppStore((s) => s.setCompareB);
  const mode = useAppStore((s) => s.compareMode);
  const setMode = useAppStore((s) => s.setCompareMode);
  const current = useAppStore((s) => s.currentPath);

  // Keep the pair pointing at images that actually exist in the folder on
  // screen. Testing only for "both set" meant that previewing another folder
  // left the previous folder's two images loaded, so the view ignored where you
  // had browsed to. A selection that is still valid is preserved.
  useEffect(() => {
    const pool = images.map((i) => i.path);
    if (pool.length === 0) return;
    const aOk = !!a && pool.includes(a);
    const bOk = !!b && pool.includes(b);
    if (aOk && bOk) return;

    const first = aOk ? a! : current && pool.includes(current) ? current : pool[0];
    if (!aOk) setA(first);
    if (!bOk) setB(pool.find((p) => p !== first) ?? first);
  }, [images, a, b, current, setA, setB]);

  if (images.length === 0) {
    return (
      <div className="stage">
        <div className="empty-stage">
          <h2>Compare needs a folder</h2>
          <p>Open a folder so there are two images to put side by side.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="compare-stage">
      <div className="compare-bar">
        <label className="cmp-pick">
          <span className="ab a">A</span>
          <select value={a ?? ""} onChange={(e) => setA(e.target.value)}>
            {images.map((i) => (
              <option key={i.path} value={i.path}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
        <label className="cmp-pick">
          <span className="ab b">B</span>
          <select value={b ?? ""} onChange={(e) => setB(e.target.value)}>
            {images.map((i) => (
              <option key={i.path} value={i.path}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
        <button
          className="qbtn"
          onClick={() => {
            setA(b);
            setB(a);
          }}
          title="Swap A and B"
        >
          Swap
        </button>
        <div className="spacer" />
        <div className="seg">
          {MODES.map((m) => (
            <button
              key={m.id}
              className={mode === m.id ? "on" : ""}
              onClick={() => setMode(m.id)}
              title={m.hint}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {a && b && (
        <div className="compare-body">
          {mode === "split" && <SplitCompare a={a} b={b} />}
          {mode === "onion" && <OnionCompare a={a} b={b} />}
          {mode === "sbs" && <SideBySide a={a} b={b} />}
        </div>
      )}
    </div>
  );
}

function SplitCompare({ a, b }: { a: string; b: string }) {
  const split = useAppStore((s) => s.compareSplit);
  const setSplit = useAppStore((s) => s.setCompareSplit);
  const ref = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const positionFromEvent = useCallback(
    (clientX: number) => {
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      setSplit((clientX - r.left) / r.width);
    },
    [setSplit]
  );

  // Tracking on window means the drag survives the pointer leaving the element.
  useEffect(() => {
    if (!dragging) return;
    const move = (e: MouseEvent) => positionFromEvent(e.clientX);
    const up = () => setDragging(false);
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, [dragging, positionFromEvent]);

  return (
    <div
      className="cmp-split"
      ref={ref}
      onMouseDown={(e) => {
        setDragging(true);
        positionFromEvent(e.clientX);
      }}
    >
      <img className="cmp-img" src={convertFileSrc(b)} alt="" draggable={false} />
      {/* Clip-path rather than a narrowed wrapper: shrinking the container
          would rescale the contained image, so the two halves would no longer
          line up geometrically as the divider moved. */}
      <img
        className="cmp-img"
        src={convertFileSrc(a)}
        alt=""
        draggable={false}
        style={{ clipPath: `inset(0 ${(1 - split) * 100}% 0 0)` }}
      />
      <div className="cmp-divider" style={{ left: `${split * 100}%` }}>
        <div className="knob" />
      </div>
      <span className="cmp-tag a" style={{ opacity: split > 0.08 ? 1 : 0 }}>A</span>
      <span className="cmp-tag b" style={{ opacity: split < 0.92 ? 1 : 0 }}>B</span>
    </div>
  );
}

function OnionCompare({ a, b }: { a: string; b: string }) {
  const onion = useAppStore((s) => s.compareOnion);
  const setOnion = useAppStore((s) => s.setCompareOnion);

  return (
    <div className="cmp-onion">
      <div className="cmp-onion-stage">
        <img className="cmp-img" src={convertFileSrc(b)} alt="" draggable={false} />
        <img
          className="cmp-img overlay"
          src={convertFileSrc(a)}
          alt=""
          draggable={false}
          style={{ opacity: onion }}
        />
      </div>
      <div className="cmp-onion-ctl">
        <span className="ab b">B</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={onion}
          onChange={(e) => setOnion(parseFloat(e.target.value))}
          className="thumb-slider"
        />
        <span className="ab a">A</span>
        <span className="mono pct">{Math.round(onion * 100)}%</span>
      </div>
    </div>
  );
}

/**
 * Two panes whose zoom and pan are shared, so the same region of each image
 * stays under the same part of the screen.
 */
function SideBySide({ a, b }: { a: string; b: string }) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    setZoom((z) => Math.max(0.1, Math.min(16, z * (e.deltaY < 0 ? 1.1 : 1 / 1.1))));
  };
  const onDown = (e: React.MouseEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
  };
  const onMove = (e: React.MouseEvent) => {
    if (!drag.current) return;
    setPan({
      x: drag.current.px + (e.clientX - drag.current.x),
      y: drag.current.py + (e.clientY - drag.current.y),
    });
  };
  const stop = () => {
    drag.current = null;
  };

  const transform = `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`;

  return (
    <div className="cmp-sbs" onWheel={onWheel} onMouseDown={onDown} onMouseMove={onMove} onMouseUp={stop} onMouseLeave={stop}>
      {[
        { src: a, tag: "A", cls: "a" },
        { src: b, tag: "B", cls: "b" },
      ].map((pane) => (
        <div className="cmp-pane" key={pane.tag}>
          <img className="cmp-img" src={convertFileSrc(pane.src)} alt="" draggable={false} style={{ transform }} />
          <span className={`cmp-tag ${pane.cls}`}>{pane.tag}</span>
        </div>
      ))}
      <div className="cmp-sbs-hud mono">{Math.round(zoom * 100)}% · locked</div>
    </div>
  );
}
