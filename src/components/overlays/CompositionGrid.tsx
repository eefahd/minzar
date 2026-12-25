import { useState } from "react";

type GridKind = "thirds" | "phi" | "quarters" | "diagonals";

const KINDS: { id: GridKind; label: string }[] = [
  { id: "thirds", label: "Thirds" },
  { id: "phi", label: "Phi" },
  { id: "quarters", label: "Quarters" },
  { id: "diagonals", label: "Diagonals" },
];

/** Fractional positions of the vertical/horizontal guides for each kind. */
function guides(kind: GridKind): { v: number[]; h: number[]; diagonal: boolean } {
  switch (kind) {
    case "phi": {
      // Golden ratio: 1/φ² ≈ 0.382 and its mirror.
      const a = 0.381966;
      return { v: [a, 1 - a], h: [a, 1 - a], diagonal: false };
    }
    case "quarters":
      return { v: [0.25, 0.5, 0.75], h: [0.25, 0.5, 0.75], diagonal: false };
    case "diagonals":
      return { v: [0.5], h: [0.5], diagonal: true };
    default:
      return { v: [1 / 3, 2 / 3], h: [1 / 3, 2 / 3], diagonal: false };
  }
}

interface Props {
  /** Image bounds within the stage — the guides track the photo, not the panel. */
  frame: { left: number; top: number; width: number; height: number };
}

export function CompositionGrid({ frame }: Props) {
  const [kind, setKind] = useState<GridKind>("thirds");
  const g = guides(kind);

  return (
    <>
      <div className="comp-grid-frame" style={frame}>
      <svg className="comp-grid" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {g.v.map((x) => (
          <line key={`v${x}`} x1={x * 100} y1={0} x2={x * 100} y2={100} />
        ))}
        {g.h.map((y) => (
          <line key={`h${y}`} x1={0} y1={y * 100} x2={100} y2={y * 100} />
        ))}
        {g.diagonal && (
          <>
            <line x1={0} y1={0} x2={100} y2={100} />
            <line x1={100} y1={0} x2={0} y2={100} />
          </>
        )}
      </svg>
      </div>
      <div className="comp-grid-ctl" onMouseDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
        {KINDS.map((k) => (
          <button
            key={k.id}
            className={`chip ${kind === k.id ? "on" : ""}`}
            onClick={() => setKind(k.id)}
          >
            {k.label}
          </button>
        ))}
      </div>
    </>
  );
}
