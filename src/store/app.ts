import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type {
  AdvancedMetadata,
  C2paReport,
  AppMode,
  CompareMode,
  ElaResult,
  FolderEntry,
  Histogram,
  InspectorTab,
  QuickInfo,
  SidePanelState,
  Theme,
  ViewMode,
} from "../types";

interface ImageView {
  fit: boolean; // when true, render fitted; pan/zoom values are ignored
  zoom: number; // user-controlled scale (1 = 100% — 1 image px per CSS px)
  panX: number; // screen-space coordinate of image *center* on stage
  panY: number;
  rotation: number; // 0/90/180/270
  flipH: boolean;
  flipV: boolean;
}

const defaultImageView: ImageView = {
  fit: true,
  zoom: 1,
  panX: 0,
  panY: 0,
  rotation: 0,
  flipH: false,
  flipV: false,
};

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export type ListSortKey = "name" | "size" | "modified";

interface TreeNode {
  children: FolderEntry[];
  loading: boolean;
}

interface AppState {
  // ── Persisted preferences ──
  theme: Theme;
  mode: AppMode;
  left: SidePanelState;
  right: SidePanelState;
  thumbSize: number;
  inspectorTab: InspectorTab;
  compareMode: CompareMode;
  elaQuality: number;
  elaAmplify: number;
  loupeZoom: number;
  /** Skip automatic hashing for files above this size, in MB. 0 disables the cap. */
  autoHashMaxMb: number;
  /** Which anomaly checks the inspector surfaces. */
  anomalyChecks: { editorSoftware: boolean; timestamps: boolean; missingExif: boolean; lowQuality: boolean };

  // ── Session state ──
  view: ViewMode;
  search: string;
  settingsOpen: boolean;
  listSort: { key: ListSortKey; dir: "asc" | "desc" };

  /** The folder whose contents fill the grid, list and filmstrip. */
  folderPath: string | null;
  subfolders: FolderEntry[];
  images: FolderEntry[];
  /** Expanded nodes, keyed by path. Presence in this map means "expanded". */
  tree: Record<string, TreeNode>;
  /**
   * What the sidebar tree is rooted at. Deliberately separate from
   * `folderPath`: previewing a folder shows its contents without uprooting the
   * tree, so you keep your place while browsing siblings.
   */
  treeRoot: string | null;
  /** Highlighted row in the tree — the keyboard cursor. */
  treeSelected: string | null;

  currentPath: string | null;
  quickInfo: QuickInfo | null;
  quickLoading: boolean;
  quickError: string | null;

  advanced: AdvancedMetadata | null;
  advancedLoading: boolean;
  advancedError: string | null;

  histogram: Histogram | null;
  histogramLoading: boolean;
  histogramError: string | null;

  c2pa: C2paReport | null;
  c2paLoading: boolean;
  c2paError: string | null;

  ela: ElaResult | null;
  elaLoading: boolean;
  elaError: string | null;
  elaVisible: boolean;
  elaOpacity: number;

  showGrid: boolean;
  showLoupe: boolean;

  compareA: string | null;
  compareB: string | null;
  compareSplit: number; // 0..1
  compareOnion: number; // 0..1

  imageView: ImageView;
}

interface AppActions {
  setTheme: (t: Theme) => void;
  toggleTheme: () => void;
  setMode: (m: AppMode) => void;
  setView: (v: ViewMode) => void;
  setSearch: (s: string) => void;
  setThumbSize: (n: number) => void;
  setInspectorTab: (t: InspectorTab) => void;
  setSettingsOpen: (b: boolean) => void;
  setListSort: (k: ListSortKey) => void;

  setLeft: (s: SidePanelState) => void;
  setRight: (s: SidePanelState) => void;
  toggleLeft: () => void;
  toggleRight: () => void;

  setFolder: (folder: string, subfolders: FolderEntry[], images: FolderEntry[]) => void;
  setTreeNode: (path: string, node: TreeNode) => void;
  collapseTreeNode: (path: string) => void;
  setTreeRoot: (path: string | null) => void;
  setTreeSelected: (path: string | null) => void;
  resetTree: () => void;

  setCurrentPath: (p: string | null) => void;
  setQuickInfo: (q: QuickInfo | null) => void;
  setQuickLoading: (b: boolean) => void;
  setQuickError: (e: string | null) => void;

  setAdvanced: (a: AdvancedMetadata | null) => void;
  setAdvancedLoading: (b: boolean) => void;
  setAdvancedError: (e: string | null) => void;

  setHistogram: (h: Histogram | null) => void;
  setHistogramLoading: (b: boolean) => void;
  setHistogramError: (e: string | null) => void;

  setC2pa: (r: C2paReport | null) => void;
  setC2paLoading: (b: boolean) => void;
  setC2paError: (e: string | null) => void;

  setEla: (e: ElaResult | null) => void;
  setElaLoading: (b: boolean) => void;
  setElaError: (e: string | null) => void;
  setElaVisible: (b: boolean) => void;
  toggleEla: () => void;
  setElaOpacity: (n: number) => void;
  setElaQuality: (n: number) => void;
  setElaAmplify: (n: number) => void;

  toggleGrid: () => void;
  toggleLoupe: () => void;
  setLoupeZoom: (n: number) => void;

  setCompareA: (p: string | null) => void;
  setCompareB: (p: string | null) => void;
  setCompareMode: (m: CompareMode) => void;
  setCompareSplit: (n: number) => void;
  setCompareOnion: (n: number) => void;

  setAutoHashMaxMb: (n: number) => void;
  setAnomalyCheck: (k: keyof AppState["anomalyChecks"], v: boolean) => void;

  setImageView: (v: ImageView) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  fitImage: () => void;
  actualSize: () => void;
  rotateLeft: () => void;
  rotateRight: () => void;
  flipHorizontal: () => void;
  flipVertical: () => void;
  resetView: () => void;
  resetPreferences: () => void;
}

export type AppStore = AppState & AppActions;

const PREFERENCE_DEFAULTS = {
  theme: "dark" as Theme,
  mode: "advanced" as AppMode,
  left: "open" as SidePanelState,
  right: "open" as SidePanelState,
  thumbSize: 140,
  inspectorTab: "exif" as InspectorTab,
  compareMode: "split" as CompareMode,
  elaQuality: 90,
  elaAmplify: 12,
  loupeZoom: 8,
  autoHashMaxMb: 256,
  anomalyChecks: { editorSoftware: true, timestamps: true, missingExif: true, lowQuality: true },
};

const PREFERENCES_KEY = "minzar-preferences";

export const useAppStore = create<AppStore>()(
  persist(
    (set) => ({
      ...PREFERENCE_DEFAULTS,

      view: "single",
      search: "",
      settingsOpen: false,
      listSort: { key: "name", dir: "asc" },

      folderPath: null,
      subfolders: [],
      images: [],
      tree: {},
      treeRoot: null,
      treeSelected: null,

      currentPath: null,
      quickInfo: null,
      quickLoading: false,
      quickError: null,

      advanced: null,
      advancedLoading: false,
      advancedError: null,

      histogram: null,
      histogramLoading: false,
      histogramError: null,

      c2pa: null,
      c2paLoading: false,
      c2paError: null,

      ela: null,
      elaLoading: false,
      elaError: null,
      elaVisible: false,
      elaOpacity: 1,

      showGrid: false,
      showLoupe: false,

      compareA: null,
      compareB: null,
      compareSplit: 0.5,
      compareOnion: 0.5,

      imageView: { ...defaultImageView },

      setTheme: (t) => set({ theme: t }),
      toggleTheme: () => set((s) => ({ theme: s.theme === "dark" ? "light" : "dark" })),

      setMode: (m) =>
        set(m === "simple" ? { mode: m, left: "closed", right: "closed" } : { mode: m, left: "open", right: "open" }),
      setView: (v) => set({ view: v }),
      setSearch: (s) => set({ search: s }),
      setThumbSize: (n) => set({ thumbSize: clamp(Math.round(n), 64, 360) }),
      setInspectorTab: (t) => set({ inspectorTab: t }),
      setSettingsOpen: (b) => set({ settingsOpen: b }),
      setListSort: (k) =>
        set((s) => ({
          listSort: s.listSort.key === k ? { key: k, dir: s.listSort.dir === "asc" ? "desc" : "asc" } : { key: k, dir: "asc" },
        })),

      setLeft: (s) => set({ left: s }),
      setRight: (s) => set({ right: s }),
      toggleLeft: () => set((s) => ({ left: s.left === "open" ? "closed" : "open" })),
      toggleRight: () => set((s) => ({ right: s.right === "open" ? "closed" : "open" })),

      setFolder: (folder, subfolders, images) => set({ folderPath: folder, subfolders, images }),
      setTreeNode: (path, node) => set((s) => ({ tree: { ...s.tree, [path]: node } })),
      collapseTreeNode: (path) =>
        set((s) => {
          const next = { ...s.tree };
          // Drop descendants too, so re-expanding shows fresh state rather than
          // a stale subtree from a folder that may have changed on disk.
          for (const key of Object.keys(next)) {
            if (key === path || key.startsWith(path + "/")) delete next[key];
          }
          return { tree: next };
        }),
      setTreeRoot: (path) => set({ treeRoot: path }),
      setTreeSelected: (path) => set({ treeSelected: path }),
      resetTree: () => set({ tree: {} }),

      setCurrentPath: (p) =>
        set({
          currentPath: p,
          quickInfo: null,
          quickError: null,
          advanced: null,
          advancedError: null,
          // Derived views are image-specific — carrying them across a
          // navigation would show the previous file's data under a new name.
          histogram: null,
          histogramError: null,
          c2pa: null,
          c2paError: null,
          ela: null,
          elaError: null,
          elaVisible: false,
          imageView: { ...defaultImageView },
        }),

      setQuickInfo: (q) => set({ quickInfo: q, quickLoading: false, quickError: null }),
      setQuickLoading: (b) => set({ quickLoading: b }),
      setQuickError: (e) => set({ quickError: e, quickLoading: false }),

      setAdvanced: (a) => set({ advanced: a, advancedLoading: false, advancedError: null }),
      setAdvancedLoading: (b) => set({ advancedLoading: b }),
      setAdvancedError: (e) => set({ advancedError: e, advancedLoading: false }),

      setHistogram: (h) => set({ histogram: h, histogramLoading: false, histogramError: null }),
      setHistogramLoading: (b) => set({ histogramLoading: b }),
      setHistogramError: (e) => set({ histogramError: e, histogramLoading: false }),

      setC2pa: (r) => set({ c2pa: r, c2paLoading: false, c2paError: null }),
      setC2paLoading: (b) => set({ c2paLoading: b }),
      setC2paError: (e) => set({ c2paError: e, c2paLoading: false }),

      setEla: (e) => set({ ela: e, elaLoading: false, elaError: null, elaVisible: e !== null }),
      setElaLoading: (b) => set({ elaLoading: b }),
      setElaError: (e) => set({ elaError: e, elaLoading: false }),
      setElaVisible: (b) => set({ elaVisible: b }),
      toggleEla: () => set((s) => ({ elaVisible: !s.elaVisible })),
      setElaOpacity: (n) => set({ elaOpacity: clamp(n, 0, 1) }),
      setElaQuality: (n) => set({ elaQuality: clamp(Math.round(n), 1, 100) }),
      setElaAmplify: (n) => set({ elaAmplify: clamp(Math.round(n), 1, 50) }),

      toggleGrid: () => set((s) => ({ showGrid: !s.showGrid })),
      toggleLoupe: () => set((s) => ({ showLoupe: !s.showLoupe })),
      setLoupeZoom: (n) => set({ loupeZoom: clamp(Math.round(n), 2, 32) }),

      setCompareA: (p) => set({ compareA: p }),
      setCompareB: (p) => set({ compareB: p }),
      setCompareMode: (m) => set({ compareMode: m }),
      setCompareSplit: (n) => set({ compareSplit: clamp(n, 0, 1) }),
      setCompareOnion: (n) => set({ compareOnion: clamp(n, 0, 1) }),

      setAutoHashMaxMb: (n) => set({ autoHashMaxMb: Math.max(0, Math.round(n)) }),
      setAnomalyCheck: (k, v) => set((s) => ({ anomalyChecks: { ...s.anomalyChecks, [k]: v } })),

      setImageView: (v) => set({ imageView: v }),

      // Zoom from buttons / keys: scales about current pan (image center on
      // screen). Since the image sits at (panX,panY) with a centre transform
      // origin, scaling doesn't move the centre → pan is preserved.
      zoomIn: () =>
        set((s) => ({ imageView: { ...s.imageView, fit: false, zoom: clamp(s.imageView.zoom * 1.25, 0.05, 64) } })),
      zoomOut: () =>
        set((s) => ({ imageView: { ...s.imageView, fit: false, zoom: clamp(s.imageView.zoom / 1.25, 0.05, 64) } })),

      fitImage: () => set((s) => ({ imageView: { ...s.imageView, fit: true } })),
      actualSize: () => set((s) => ({ imageView: { ...s.imageView, fit: false, zoom: 1 } })),

      rotateLeft: () => set((s) => ({ imageView: { ...s.imageView, fit: true, rotation: (s.imageView.rotation + 270) % 360 } })),
      rotateRight: () => set((s) => ({ imageView: { ...s.imageView, fit: true, rotation: (s.imageView.rotation + 90) % 360 } })),
      flipHorizontal: () => set((s) => ({ imageView: { ...s.imageView, flipH: !s.imageView.flipH } })),
      flipVertical: () => set((s) => ({ imageView: { ...s.imageView, flipV: !s.imageView.flipV } })),
      resetView: () => set({ imageView: { ...defaultImageView } }),
      resetPreferences: () => set({ ...PREFERENCE_DEFAULTS }),
    }),
    {
      name: PREFERENCES_KEY,
      storage: createJSONStorage(() => localStorage),
      version: 1,
      // Only durable preferences are written. Session state (the open image,
      // scan results, parsed metadata) is deliberately excluded: restoring a
      // path that has since moved would show a broken app on launch.
      partialize: (s) => ({
        theme: s.theme,
        mode: s.mode,
        left: s.left,
        right: s.right,
        thumbSize: s.thumbSize,
        inspectorTab: s.inspectorTab,
        compareMode: s.compareMode,
        elaQuality: s.elaQuality,
        elaAmplify: s.elaAmplify,
        loupeZoom: s.loupeZoom,
        autoHashMaxMb: s.autoHashMaxMb,
        anomalyChecks: s.anomalyChecks,
      }),
    }
  )
);
