import { invoke } from "@tauri-apps/api/core";
import type {
  AdvancedMetadata,
  C2paReport,
  ElaResult,
  FileChunk,
  FolderEntry,
  Histogram,
  QuickInfo,
  ScanResult,
} from "../types";

export const scanFolder = (path: string) => invoke<ScanResult>("scan_folder", { path });

/** Directories only, with image counts — backs lazy folder-tree expansion. */
export const scanTree = (path: string, maxDepth = 1) =>
  invoke<FolderEntry[]>("scan_tree", { path, maxDepth });

export const readQuickInfo = (path: string) => invoke<QuickInfo>("read_quick_info", { path });

export const readAdvancedMetadata = (path: string) =>
  invoke<AdvancedMetadata>("read_advanced_metadata", { path });

export const computeHistogram = (path: string) => invoke<Histogram>("compute_histogram", { path });

export const computeEla = (path: string, quality: number, amplify: number) =>
  invoke<ElaResult>("compute_ela", { path, quality, amplify });

export const readFileBytes = (path: string, offset: number, len: number) =>
  invoke<FileChunk>("read_file_bytes", { path, offset, len });

export const readC2pa = (path: string) => invoke<C2paReport>("read_c2pa", { path });
