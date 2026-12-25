/**
 * The single source of truth for keyboard shortcuts.
 *
 * `useKeyboard` dispatches from this table, tooltips label themselves from it,
 * and the settings panel lists it. Previously the README, the tooltips and the
 * handler each described a different set of bindings — several tooltips named
 * chords the handler actively excluded. Deriving all three from one table makes
 * that class of drift impossible.
 */

export type ShortcutId =
  | "openImage"
  | "openFolder"
  | "toggleLeft"
  | "toggleRight"
  | "toggleTheme"
  | "modeSimple"
  | "modeAdvanced"
  | "prevImage"
  | "nextImage"
  | "zoomIn"
  | "zoomOut"
  | "fit"
  | "actualSize"
  | "rotateRight"
  | "rotateLeft"
  | "flipH"
  | "flipV"
  | "loadMetadata"
  | "toggleGrid"
  | "toggleLoupe"
  | "toggleEla"
  | "focusSearch"
  | "openSettings"
  | "dismiss";

export interface Chord {
  key: string;
  mod?: boolean; // ⌘ on macOS, Ctrl elsewhere
  shift?: boolean;
  alt?: boolean;
}

export interface Shortcut {
  id: ShortcutId;
  chords: Chord[];
  label: string;
  group: "File" | "View" | "Navigate" | "Image" | "Forensics" | "Panels";
  /** Only fires while an image is open. */
  needsImage?: boolean;
}

const isMac = typeof navigator !== "undefined" && /Mac|iP(hone|ad|od)/.test(navigator.platform);

export const SHORTCUTS: Shortcut[] = [
  { id: "openImage", chords: [{ key: "o", mod: true }], label: "Open image", group: "File" },
  { id: "openFolder", chords: [{ key: "o", mod: true, shift: true }], label: "Open folder", group: "File" },
  { id: "openSettings", chords: [{ key: ",", mod: true }], label: "Settings", group: "File" },

  { id: "toggleLeft", chords: [{ key: "[", mod: true }], label: "Toggle folders panel", group: "Panels" },
  { id: "toggleRight", chords: [{ key: "]", mod: true }], label: "Toggle inspector", group: "Panels" },
  { id: "focusSearch", chords: [{ key: "/" }], label: "Focus filter", group: "Panels" },
  { id: "dismiss", chords: [{ key: "Escape" }], label: "Close dialog / clear overlay", group: "Panels" },

  { id: "toggleTheme", chords: [{ key: "t" }], label: "Toggle theme", group: "View" },
  { id: "modeSimple", chords: [{ key: "s" }], label: "Simple mode", group: "View" },
  { id: "modeAdvanced", chords: [{ key: "a" }], label: "Advanced mode", group: "View" },

  { id: "prevImage", chords: [{ key: "ArrowLeft" }], label: "Previous image", group: "Navigate" },
  { id: "nextImage", chords: [{ key: "ArrowRight" }], label: "Next image", group: "Navigate" },

  { id: "zoomIn", chords: [{ key: "+" }, { key: "=" }], label: "Zoom in", group: "Image", needsImage: true },
  { id: "zoomOut", chords: [{ key: "-" }, { key: "_" }], label: "Zoom out", group: "Image", needsImage: true },
  { id: "fit", chords: [{ key: "f" }], label: "Fit to viewport", group: "Image", needsImage: true },
  { id: "actualSize", chords: [{ key: "1" }], label: "Actual size (100%)", group: "Image", needsImage: true },
  { id: "rotateRight", chords: [{ key: "r" }], label: "Rotate right", group: "Image", needsImage: true },
  { id: "rotateLeft", chords: [{ key: "r", shift: true }], label: "Rotate left", group: "Image", needsImage: true },
  { id: "flipH", chords: [{ key: "h" }], label: "Flip horizontal", group: "Image", needsImage: true },
  { id: "flipV", chords: [{ key: "v" }], label: "Flip vertical", group: "Image", needsImage: true },

  { id: "loadMetadata", chords: [{ key: "m" }], label: "Load advanced metadata", group: "Forensics", needsImage: true },
  { id: "toggleGrid", chords: [{ key: "g" }], label: "Composition grid", group: "Forensics", needsImage: true },
  { id: "toggleLoupe", chords: [{ key: "z" }], label: "Loupe", group: "Forensics", needsImage: true },
  { id: "toggleEla", chords: [{ key: "e" }], label: "ELA overlay", group: "Forensics", needsImage: true },
];

const BY_ID = new Map(SHORTCUTS.map((s) => [s.id, s]));

const KEY_GLYPH: Record<string, string> = {
  ArrowLeft: "←",
  ArrowRight: "→",
  Escape: "Esc",
  " ": "Space",
};

function renderChord(c: Chord): string {
  const parts: string[] = [];
  if (c.mod) parts.push(isMac ? "⌘" : "Ctrl");
  if (c.shift) parts.push(isMac ? "⇧" : "Shift");
  if (c.alt) parts.push(isMac ? "⌥" : "Alt");
  const k = KEY_GLYPH[c.key] ?? (c.key.length === 1 ? c.key.toUpperCase() : c.key);
  parts.push(k);
  return isMac ? parts.join("") : parts.join("+");
}

/** Display form of a shortcut, e.g. "⌘O" — for tooltips and the settings list. */
export function keyLabel(id: ShortcutId): string {
  const s = BY_ID.get(id);
  return s ? renderChord(s.chords[0]) : "";
}

/** "Rotate left (⇧R)" — the standard tooltip form. */
export function tip(id: ShortcutId): string {
  const s = BY_ID.get(id);
  return s ? `${s.label} (${renderChord(s.chords[0])})` : "";
}

function chordMatches(c: Chord, e: KeyboardEvent): boolean {
  const wantMod = !!c.mod;
  const hasMod = e.metaKey || e.ctrlKey;
  if (wantMod !== hasMod) return false;
  if (!!c.alt !== e.altKey) return false;

  // Printable keys carry their shifted form in `e.key` ("+" vs "="), so only
  // enforce the shift flag for keys where it is not already encoded.
  const isNamedKey = c.key.length > 1;
  const isLetter = /^[a-z]$/i.test(c.key);
  if (isNamedKey || isLetter) {
    if (!!c.shift !== e.shiftKey) return false;
  }

  return e.key.toLowerCase() === c.key.toLowerCase();
}

/** Resolve a keyboard event to a shortcut id, or null. */
export function matchShortcut(e: KeyboardEvent): ShortcutId | null {
  for (const s of SHORTCUTS) {
    if (s.chords.some((c) => chordMatches(c, e))) return s.id;
  }
  return null;
}

export function shortcutsByGroup(): [string, Shortcut[]][] {
  const order: Shortcut["group"][] = ["File", "Navigate", "View", "Image", "Forensics", "Panels"];
  return order
    .map((g) => [g, SHORTCUTS.filter((s) => s.group === g)] as [string, Shortcut[]])
    .filter(([, list]) => list.length > 0);
}

export function chordText(s: Shortcut): string {
  return s.chords.map(renderChord).join(" or ");
}
