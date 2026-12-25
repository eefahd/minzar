export type Theme = "dark" | "light";
export type AppMode = "simple" | "advanced";
export type SidePanelState = "open" | "closed";
export type ViewMode = "single" | "grid" | "list" | "compare";
export type InspectorTab = "exif" | "jpeg" | "hashes" | "histogram" | "hex" | "c2pa";
export type CompareMode = "split" | "onion" | "sbs";

export interface FolderEntry {
  path: string;
  name: string;
  is_dir: boolean;
  size?: number | null;
  modified?: number | null;
  image_count?: number | null;
}

export interface ScanResult {
  folder: string;
  subfolders: FolderEntry[];
  images: FolderEntry[];
}

export interface ColorSpace {
  name: string;
  source: string;
  has_icc_profile: boolean;
}

export interface QuickInfo {
  path: string;
  name: string;
  size_bytes: number;
  modified: number | null;
  format: string;
  width: number;
  height: number;
  color_space: ColorSpace | null;
  /** False for formats our Rust decoder can't read (HEIC/AVIF). */
  decodable: boolean;
}

export interface ExifTag {
  group: string;
  key: string;
  value: string;
}

export interface Hashes {
  md5: string;
  sha256: string;
}

export interface JpegQuant {
  /** 64 values in raster order — ready to render as an 8×8 grid. */
  table: number[];
  estimated_quality: number | null;
  /** 0 = luma, 1 = chroma. */
  table_index: number;
}

export interface JpegMarker {
  offset: number;
  marker: number;
  name: string;
  length: number;
  detail: string | null;
}

export interface GpsFix {
  latitude: number;
  longitude: number;
  altitude: number | null;
}

export interface Anomaly {
  severity: "warn" | "info";
  message: string;
}

export interface AdvancedMetadata {
  exif: ExifTag[];
  hashes: Hashes;
  jpeg_quant: JpegQuant[];
  jpeg_markers: JpegMarker[];
  gps: GpsFix | null;
  anomalies: Anomaly[];
}

export interface Histogram {
  r: number[];
  g: number[];
  b: number[];
  luma: number[];
  sampled: number;
  total_pixels: number;
  subsampled: boolean;
  clipped_shadows: number;
  clipped_highlights: number;
  distinct_luma: number;
}

export interface ElaResult {
  png_base64: string;
  width: number;
  height: number;
  max_diff: number;
  mean_diff: number;
  quality: number;
  amplify: number;
  scaled: boolean;
}

export interface FileChunk {
  offset: number;
  bytes: number[];
  total_size: number;
}

// ─── C2PA / Content Credentials ───

export interface C2paSignature {
  issuer: string | null;
  common_name: string | null;
  alg: string | null;
  cert_serial: string | null;
  time: string | null;
}

export interface C2paAction {
  action: string;
  label: string;
  software_agent: string | null;
  when: string | null;
  digital_source_type: string | null;
  source_label: string | null;
}

export interface C2paIngredient {
  title: string | null;
  format: string | null;
  relationship: string;
  document_id: string | null;
  validation_state: string | null;
}

export interface C2paManifest {
  label: string | null;
  title: string | null;
  format: string | null;
  claim_generator: string | null;
  claim_version: number | null;
  is_active: boolean;
  signature: C2paSignature | null;
  actions: C2paAction[];
  ingredients: C2paIngredient[];
  assertion_labels: string[];
  ai_generated: boolean;
}

export interface C2paStatus {
  code: string;
  explanation: string | null;
  url: string | null;
  meaning: string;
}

export interface C2paReport {
  present: boolean;
  source: "embedded" | "remote" | "none";
  remote_url: string | null;
  state: "Trusted" | "Valid" | "Invalid" | null;
  headline: string;
  detail: string;
  active: C2paManifest | null;
  manifests: C2paManifest[];
  failures: C2paStatus[];
  /** Reported by the SDK as failures, but expected when running without a
   *  trust list. Kept separate so a normal offline result doesn't look broken. */
  expected_offline: C2paStatus[];
  informational: C2paStatus[];
  raw_json: string | null;
}
