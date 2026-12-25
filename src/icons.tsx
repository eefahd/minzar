// Lucide-style line icons inlined as React components — no runtime cost,
// theme via currentColor.
import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement>;
const stroke: P = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
};

export const Search = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m21 21-4.3-4.3" />
  </svg>
);
export const Folder = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
  </svg>
);
export const Image = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <circle cx="9" cy="9" r="2" />
    <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
  </svg>
);
export const Grid = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <rect x="3" y="3" width="7" height="7" />
    <rect x="14" y="3" width="7" height="7" />
    <rect x="3" y="14" width="7" height="7" />
    <rect x="14" y="14" width="7" height="7" />
  </svg>
);
export const List = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <line x1="8" y1="6" x2="21" y2="6" />
    <line x1="8" y1="12" x2="21" y2="12" />
    <line x1="8" y1="18" x2="21" y2="18" />
    <line x1="3" y1="6" x2="3.01" y2="6" />
    <line x1="3" y1="12" x2="3.01" y2="12" />
    <line x1="3" y1="18" x2="3.01" y2="18" />
  </svg>
);
export const Compare = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <rect x="3" y="3" width="18" height="18" rx="1" />
    <path d="M8 3v18" />
    <path d="M16 3v18" />
  </svg>
);
export const Map = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <path d="M3 6v15l6-3 6 3 6-3V3l-6 3-6-3-6 3" />
    <path d="M9 3v15" />
    <path d="M15 6v15" />
  </svg>
);
export const ChevDown = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <path d="m6 9 6 6 6-6" />
  </svg>
);
export const ChevRight = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <path d="m9 18 6-6-6-6" />
  </svg>
);
export const ChevLeft = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <path d="m15 18-6-6 6-6" />
  </svg>
);
export const ChevronsLeft = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <polyline points="11 17 6 12 11 7" />
    <polyline points="18 17 13 12 18 7" />
  </svg>
);
export const ChevronsRight = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <polyline points="13 17 18 12 13 7" />
    <polyline points="6 17 11 12 6 7" />
  </svg>
);
export const Plus = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </svg>
);
export const ZoomIn = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <circle cx="11" cy="11" r="8" />
    <path d="m21 21-4.3-4.3" />
    <path d="M11 8v6" />
    <path d="M8 11h6" />
  </svg>
);
export const ZoomOut = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <circle cx="11" cy="11" r="8" />
    <path d="m21 21-4.3-4.3" />
    <path d="M8 11h6" />
  </svg>
);
export const Fit = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <path d="M3 7V5a2 2 0 0 1 2-2h2" />
    <path d="M17 3h2a2 2 0 0 1 2 2v2" />
    <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
    <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
  </svg>
);
export const RotateCcw = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <path d="M3 12a9 9 0 1 0 9-9" />
    <path d="M3 4v5h5" />
  </svg>
);
export const RotateCw = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <path d="M21 12a9 9 0 1 1-9-9" />
    <path d="M21 4v5h-5" />
  </svg>
);
export const FlipH = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <path d="M8 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3" />
    <path d="M16 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3" />
    <path d="M12 20v2" />
    <path d="M12 14v2" />
    <path d="M12 8v2" />
    <path d="M12 2v2" />
  </svg>
);
export const FlipV = (p: P) => (
  <svg viewBox="0 0 24 24" style={{ transform: "rotate(90deg)" }} {...stroke} {...p}>
    <path d="M8 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3" />
    <path d="M16 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3" />
    <path d="M12 20v2" />
    <path d="M12 14v2" />
    <path d="M12 8v2" />
    <path d="M12 2v2" />
  </svg>
);
export const Loupe = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m21 21-4.3-4.3" />
    <path d="M11 8v6" />
    <path d="M8 11h6" />
  </svg>
);
export const Eye = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
export const GridOverlay = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <rect x="3" y="3" width="18" height="18" rx="1" />
    <path d="M9 3v18" />
    <path d="M15 3v18" />
    <path d="M3 9h18" />
    <path d="M3 15h18" />
  </svg>
);
export const Sun = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2" />
    <path d="M12 20v2" />
    <path d="m4.93 4.93 1.41 1.41" />
    <path d="m17.66 17.66 1.41 1.41" />
    <path d="M2 12h2" />
    <path d="M20 12h2" />
    <path d="m6.34 17.66-1.41 1.41" />
    <path d="m19.07 4.93-1.41 1.41" />
  </svg>
);
export const Moon = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
  </svg>
);
export const Settings = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);
export const PanelL = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <path d="M9 3v18" />
  </svg>
);
export const PanelR = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <path d="M15 3v18" />
  </svg>
);
export const Mode = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M8 12h8" />
  </svg>
);
export const ModeAdv = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M8 12h8" />
    <path d="M12 8v8" />
  </svg>
);
/**
 * The Minzar app mark — the same artwork as the bundle icon, so the in-app
 * brand and the Dock icon are one thing rather than two lookalikes.
 *
 * Gradient ids are namespaced: they live in the document's global id space, and
 * bare names like "bg" or "glass" would collide with anything else on the page.
 */
export const Brand = (p: P) => (
  <svg viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg" {...p}>
    <defs>
      <linearGradient id="mz-bg" x1="1024" y1="0" x2="0" y2="1024" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#1B5289" />
        <stop offset="0.42" stopColor="#123F6D" />
        <stop offset="1" stopColor="#081F3D" />
      </linearGradient>
      <radialGradient id="mz-lift" cx="0.34" cy="0.24" r="0.74">
        <stop offset="0" stopColor="#4C9BD6" stopOpacity="0.30" />
        <stop offset="0.6" stopColor="#4C9BD6" stopOpacity="0.06" />
        <stop offset="1" stopColor="#4C9BD6" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="mz-glow" cx="612" cy="322" r="320" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#52DCF2" stopOpacity="0.32" />
        <stop offset="0.45" stopColor="#52DCF2" stopOpacity="0.10" />
        <stop offset="1" stopColor="#52DCF2" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="mz-metal" x1="770" y1="200" x2="330" y2="880" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#77F5E7" />
        <stop offset="0.26" stopColor="#3AD2EA" />
        <stop offset="0.60" stopColor="#2199E1" />
        <stop offset="1" stopColor="#1563C9" />
      </linearGradient>
      <radialGradient id="mz-glass" cx="0.36" cy="0.30" r="0.84">
        <stop offset="0" stopColor="#FFFFFF" />
        <stop offset="0.13" stopColor="#D3F7FF" />
        <stop offset="0.40" stopColor="#4FBAF7" />
        <stop offset="0.74" stopColor="#1668D6" />
        <stop offset="1" stopColor="#0A3277" />
      </radialGradient>
      <radialGradient id="mz-spec" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.92" />
        <stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.32" />
        <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
      </radialGradient>
    </defs>
    <rect width="1024" height="1024" rx="229" ry="229" fill="url(#mz-bg)" />
    <rect width="1024" height="1024" rx="229" ry="229" fill="url(#mz-lift)" />
    <circle cx="612" cy="322" r="320" fill="url(#mz-glow)" />
    <rect x="1.5" y="1.5" width="1021" height="1021" rx="227.5" ry="227.5" fill="none" stroke="#8FD4FF" strokeOpacity="0.13" strokeWidth="3" />
    <g transform="translate(-56.70,-43.58) scale(1.0937)">
      <path d="M 482 554.6 L 482 646" stroke="url(#mz-metal)" strokeWidth="54" strokeLinecap="round" fill="none" />
      <path d="M 482 646 L 482 812" stroke="url(#mz-metal)" strokeWidth="54" strokeLinecap="round" fill="none" />
      <path d="M 482 646 L 310 806" stroke="url(#mz-metal)" strokeWidth="54" strokeLinecap="round" fill="none" />
      <path d="M 482 646 L 654 806" stroke="url(#mz-metal)" strokeWidth="54" strokeLinecap="round" fill="none" />
      <polygon points="420.0,602.3 544.0,518.6 507.0,624.6 457.0,624.6" fill="url(#mz-metal)" />
      <path d="M 375.1 614.5 L 673.5 413.2 A 110.0 110.0 0 1 0 608.2 431.9" fill="none" stroke="url(#mz-metal)" strokeWidth="70" strokeLinecap="round" />
      <rect x="317.8" y="587.8" width="78" height="78" rx="22" ry="22" fill="url(#mz-metal)" transform="rotate(-34.0 356.8 626.8)" />
      <circle cx="612" cy="322" r="85" fill="url(#mz-glass)" />
      <ellipse cx="584" cy="290.6" rx="29.7" ry="21.4" fill="url(#mz-spec)" transform="rotate(-34.0 584.0 290.6)" />
    </g>
  </svg>
);
export const Spark = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
  </svg>
);
export const Copy = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <rect x="9" y="9" width="13" height="13" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);
export const Info = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 16v-4" />
    <path d="M12 8h.01" />
  </svg>
);
export const Warn = (p: P) => (
  <svg viewBox="0 0 24 24" {...stroke} strokeWidth={2.4} {...p}>
    <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
    <path d="M12 9v4" />
    <path d="M12 17h.01" />
  </svg>
);
