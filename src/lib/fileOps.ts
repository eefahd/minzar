import { open } from "@tauri-apps/plugin-dialog";
import { useAppStore } from "../store/app";
import {
  computeEla,
  computeHistogram,
  readAdvancedMetadata,
  readC2pa,
  readQuickInfo,
  scanFolder,
  scanTree,
} from "./commands";

/**
 * Extensions offered in the open dialog.
 *
 * Kept in step with the Rust scanner's list — they diverged before, so folder
 * scans surfaced HEIC files that the file picker refused to open.
 */
const IMAGE_EXTS = [
  "jpg", "jpeg", "png", "gif", "webp", "bmp", "tif", "tiff", "ico", "heic", "heif", "avif",
];

export async function openImageDialog() {
  const path = await open({
    multiple: false,
    directory: false,
    filters: [{ name: "Images", extensions: IMAGE_EXTS }],
  });
  if (typeof path === "string") await openImageByPath(path, { revealInTree: true });
}

export async function openFolderDialog() {
  const path = await open({ multiple: false, directory: true });
  if (typeof path === "string") await openFolderByPath(path);
}

interface OpenImageOptions {
  /**
   * Point the folder tree at the image's directory.
   *
   * Set when an image arrives from outside the app — Finder, Open With, or the
   * open dialog — where the sidebar would otherwise keep showing whatever
   * folder was last browsed. Clicks inside the grid or filmstrip deliberately
   * leave the tree alone, so opening a file does not undo a folder preview.
   */
  revealInTree?: boolean;
}

/** Is `folder` the tree root, or somewhere beneath it? */
function isUnder(folder: string, root: string) {
  return folder === root || folder.startsWith(root + "/") || folder.startsWith(root + "\\");
}

/**
 * Show a folder in the sidebar tree.
 *
 * Within the tree already on screen it expands down to the folder and keeps the
 * existing root, so opening a file from a folder you are already browsing does
 * not throw away your place. Anywhere else the tree re-roots there.
 */
async function revealFolderInTree(folder: string) {
  const store = useAppStore.getState();
  const root = store.treeRoot;

  if (!root || !isUnder(folder, root)) {
    store.resetTree();
    store.setTreeRoot(folder);
    store.setTreeSelected(folder);
    await loadTreeChildren(folder);
    return;
  }

  // Every ancestor has to be expanded for the folder to exist as a visible row.
  let current = root;
  if (!useAppStore.getState().tree[current]) await loadTreeChildren(current);
  for (const segment of folder.slice(root.length).split(/[\\/]/).filter(Boolean)) {
    current = `${current}/${segment}`;
    if (!useAppStore.getState().tree[current]) await loadTreeChildren(current);
  }
  store.setTreeSelected(folder);
}

export async function openImageByPath(path: string, opts: OpenImageOptions = {}) {
  const store = useAppStore.getState();
  store.setCurrentPath(path);
  if (store.view !== "single") store.setView("single");

  // Scan the parent folder so the filmstrip and arrow-key navigation work.
  const parent = path.replace(/[\\/][^\\/]+$/, "");
  if (parent && parent !== store.folderPath) {
    try {
      const scan = await scanFolder(parent);
      store.setFolder(scan.folder, scan.subfolders, scan.images);
    } catch {
      /* non-fatal: a single image can still be inspected without its folder */
    }
  }
  // Reveal on request, and always when the tree has nowhere to start — that
  // would otherwise read "No folder open" beside a perfectly loaded folder.
  if (parent && (opts.revealInTree || !useAppStore.getState().treeRoot)) {
    await revealFolderInTree(parent);
  }

  await loadQuickInfo(path);

  const after = useAppStore.getState();
  if (after.currentPath !== path) return;
  if (after.mode === "advanced" && withinAutoParseBudget(path)) {
    void loadAdvanced(path);
  }
  // Provenance is cheap to read and is a headline signal, so it loads in both
  // modes and in parallel with the advanced parse rather than behind it.
  void loadC2pa(path);
}

export async function loadC2pa(path: string) {
  const store = useAppStore.getState();
  // No "already loading" guard: a read still running for the previous image must
  // not block this one, or its credential would go unreported.
  store.setC2paLoading(true);
  try {
    const r = await readC2pa(path);
    if (useAppStore.getState().currentPath === path) store.setC2pa(r);
  } catch (e) {
    if (useAppStore.getState().currentPath === path) store.setC2paError(String(e));
  }
}

/**
 * Advanced parsing hashes the whole file. Above the configured budget we defer
 * to the explicit "Load metadata" action rather than stalling navigation.
 */
function withinAutoParseBudget(path: string): boolean {
  const { autoHashMaxMb, quickInfo } = useAppStore.getState();
  if (autoHashMaxMb <= 0) return true;
  if (!quickInfo || quickInfo.path !== path) return true;
  return quickInfo.size_bytes <= autoHashMaxMb * 1024 * 1024;
}

/**
 * Enter a folder: show its contents *and* re-root the sidebar tree.
 *
 * This is the explicit navigation path — the open dialog, the breadcrumb, a
 * grid folder tile, or Enter/double-click on a tree node.
 */
export async function openFolderByPath(path: string) {
  const store = useAppStore.getState();
  const scan = await scanFolder(path);
  store.setFolder(scan.folder, scan.subfolders, scan.images);
  store.setView("grid");
  store.setCurrentPath(null);
  store.setSearch("");

  // Re-rooting invalidates the old expansion state.
  store.resetTree();
  store.setTreeRoot(path);
  store.setTreeSelected(path);
  await loadTreeChildren(path);
}

/** Fetch a node's child directories into the tree map, marking it expanded. */
export async function loadTreeChildren(path: string) {
  const store = useAppStore.getState();
  store.setTreeNode(path, { children: [], loading: true });
  try {
    const children = await scanTree(path, 1);
    store.setTreeNode(path, { children, loading: false });
  } catch {
    store.collapseTreeNode(path);
  }
}

// Preview scheduling. Holding an arrow key would otherwise fire a scan per row,
// and those can return out of order — the slowest would win, not the latest.
let previewTimer: ReturnType<typeof setTimeout> | undefined;
let previewSeq = 0;
const PREVIEW_DEBOUNCE_MS = 120;

/**
 * Show a folder's contents without touching the tree's root or expansion.
 *
 * This is what a single click or an arrow key does, so you can run down a list
 * of folders looking at each without losing your place among their siblings.
 */
export function previewFolder(path: string) {
  const store = useAppStore.getState();
  store.setTreeSelected(path);
  // Browsing folders implies wanting to see their contents, but only Single
  // has nothing useful to show for a folder. Grid, List and Compare are all
  // folder-scoped already, so leave the chosen view alone.
  if (store.view === "single") store.setView("grid");

  if (previewTimer) clearTimeout(previewTimer);
  const seq = ++previewSeq;
  previewTimer = setTimeout(async () => {
    try {
      const scan = await scanFolder(path);
      // Two guards: a newer preview was requested, or the cursor moved on while
      // this scan was in flight.
      if (seq !== previewSeq) return;
      if (useAppStore.getState().treeSelected !== path) return;
      const s = useAppStore.getState();
      s.setFolder(scan.folder, scan.subfolders, scan.images);
      // The previously open image is not in this folder.
      if (s.currentPath) s.setCurrentPath(null);
    } catch {
      /* unreadable directory — leave the previous contents in place */
    }
  }, PREVIEW_DEBOUNCE_MS);
}

export async function loadQuickInfo(path: string) {
  const store = useAppStore.getState();
  store.setQuickLoading(true);
  try {
    const q = await readQuickInfo(path);
    if (useAppStore.getState().currentPath === path) store.setQuickInfo(q);
  } catch (e) {
    // Guard the failure path too. Without this, a slow error from an image the
    // user already navigated away from lands on the current one.
    if (useAppStore.getState().currentPath === path) store.setQuickError(String(e));
  }
}

export async function loadAdvanced(path: string) {
  const store = useAppStore.getState();
  if (store.advanced && store.currentPath === path) return; // already parsed
  if (store.advancedLoading) return;
  store.setAdvancedLoading(true);
  try {
    const a = await readAdvancedMetadata(path);
    if (useAppStore.getState().currentPath === path) store.setAdvanced(a);
  } catch (e) {
    if (useAppStore.getState().currentPath === path) store.setAdvancedError(String(e));
  }
}

export async function loadHistogram(path: string) {
  const store = useAppStore.getState();
  if (store.histogram && store.currentPath === path) return;
  if (store.histogramLoading) return;
  store.setHistogramLoading(true);
  try {
    const h = await computeHistogram(path);
    if (useAppStore.getState().currentPath === path) store.setHistogram(h);
  } catch (e) {
    if (useAppStore.getState().currentPath === path) store.setHistogramError(String(e));
  }
}

export async function loadEla(path: string) {
  const store = useAppStore.getState();
  if (store.elaLoading) return;
  store.setElaLoading(true);
  try {
    const r = await computeEla(path, store.elaQuality, store.elaAmplify);
    if (useAppStore.getState().currentPath === path) store.setEla(r);
  } catch (e) {
    if (useAppStore.getState().currentPath === path) store.setElaError(String(e));
  }
}

/** Expand a folder-tree node, or collapse it if already open. */
export async function toggleTreeNode(path: string) {
  const store = useAppStore.getState();
  if (store.tree[path]) {
    // Never collapse the root out from under the tree.
    if (path === store.treeRoot) return;
    store.collapseTreeNode(path);
    return;
  }
  await loadTreeChildren(path);
}

/** Images currently visible, honouring the filename filter. */
export function visibleImages() {
  const { images, search } = useAppStore.getState();
  const q = search.trim().toLowerCase();
  return q ? images.filter((i) => i.name.toLowerCase().includes(q)) : images;
}

export function selectByIndex(delta: number) {
  // Navigate within the filtered set — stepping onto a hidden image would look
  // like the arrow key had skipped at random.
  const list = visibleImages();
  if (list.length === 0) return;
  const { currentPath } = useAppStore.getState();
  const idx = currentPath ? list.findIndex((e) => e.path === currentPath) : -1;
  const next = ((idx === -1 ? 0 : idx) + delta + list.length) % list.length;
  void openImageByPath(list[next].path);
}
