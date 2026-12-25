import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../store/app";
import { ChevronsLeft, ChevronsRight, Info, Spark, Warn } from "../icons";
import { loadAdvanced } from "../lib/fileOps";
import { formatBytes, formatModified, megapixels } from "../lib/format";
import { keyLabel, tip } from "../lib/shortcuts";
import type { InspectorTab } from "../types";
import { ExifPanel } from "./panels/ExifPanel";
import { JpegPanel } from "./panels/JpegPanel";
import { HashesPanel } from "./panels/HashesPanel";
import { HistogramPanel } from "./panels/HistogramPanel";
import { HexPanel } from "./panels/HexPanel";
import { C2paPanel } from "./panels/C2paPanel";

/**
 * Tabs that need the advanced parse before they can render anything.
 * Histogram and Hex read the file directly, so they work in simple mode too.
 */
const NEEDS_ADVANCED: InspectorTab[] = ["exif", "jpeg", "hashes"];

const TABS: { id: InspectorTab; label: string }[] = [
  { id: "exif", label: "EXIF" },
  { id: "c2pa", label: "C2PA" },
  { id: "jpeg", label: "JPEG" },
  { id: "hashes", label: "Hashes" },
  { id: "histogram", label: "Histogram" },
  { id: "hex", label: "Hex" },
];

export function Inspector() {
  const setRight = useAppStore((s) => s.setRight);
  const path = useAppStore((s) => s.currentPath);
  const q = useAppStore((s) => s.quickInfo);
  const quickLoading = useAppStore((s) => s.quickLoading);
  const quickError = useAppStore((s) => s.quickError);
  const adv = useAppStore((s) => s.advanced);
  const tab = useAppStore((s) => s.inspectorTab);
  const setTab = useAppStore((s) => s.setInspectorTab);
  const c2pa = useAppStore((s) => s.c2pa);
  const c2paError = useAppStore((s) => s.c2paError);

  const warnCount = adv?.anomalies.filter((a) => a.severity === "warn").length ?? 0;

  // The C2PA tab only exists when there is a credential to show. A failed check
  // keeps it, because an error is not the same answer as "no credential". Until
  // the next image's check finishes, the previous answer stands, so the strip
  // does not flicker while stepping through a folder.
  const [showC2pa, setShowC2pa] = useState(false);
  const c2paAnswer = c2pa ? c2pa.present : c2paError ? true : null;
  if (c2paAnswer !== null && c2paAnswer !== showC2pa) setShowC2pa(c2paAnswer);

  const tabs = showC2pa ? TABS : TABS.filter((t) => t.id !== "c2pa");
  const activeTab = tabs.some((t) => t.id === tab) ? tab : "exif";

  // Six tabs overflow the 340px panel, so keep the selected one in view.
  const stripRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    stripRef.current
      ?.querySelector<HTMLElement>(".tab.on")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeTab, showC2pa]);

  return (
    <aside className="inspector">
      {/* Collapsed rail */}
      <div className="rail-collapsed">
        <button className="iconbtn" onClick={() => setRight("open")} title={tip("toggleRight")}>
          <ChevronsLeft />
        </button>
        <button className="iconbtn on" title="Info" onClick={() => setRight("open")}>
          <Info />
        </button>
        {warnCount > 0 && (
          <button
            className="iconbtn"
            onClick={() => setRight("open")}
            title={`${warnCount} signal${warnCount === 1 ? "" : "s"}`}
            style={{ color: "var(--warn)" }}
          >
            <Warn />
          </button>
        )}
        {c2pa?.present && (
          <button
            className="iconbtn"
            onClick={() => {
              setTab("c2pa");
              setRight("open");
            }}
            title={c2pa.headline}
            style={{ color: c2pa.state === "Invalid" ? "var(--danger)" : "var(--accent)" }}
          >
            <Spark />
          </button>
        )}
      </div>

      <div className="ins-head">
        <div className="head-actions">
          <button className="iconbtn" onClick={() => setRight("closed")} title={tip("toggleRight")}>
            <ChevronsRight />
          </button>
        </div>

        {!path ? (
          <div className="ins-empty">
            No image selected.
            <br />
            Open one via <kbd>{keyLabel("openImage")}</kbd>
          </div>
        ) : (
          <>
            <div className="fname" title={path}>
              {q?.name || path.split(/[\\/]/).pop()}
            </div>
            <div className="fdims">
              {q ? (
                <>
                  <span>{q.decodable ? `${q.width} × ${q.height}` : "dimensions unavailable"}</span>
                  <span>·</span>
                  <span>{formatBytes(q.size_bytes)}</span>
                  <span>·</span>
                  <span>{q.format}</span>
                </>
              ) : quickLoading ? (
                <span>Loading…</span>
              ) : (
                <span>—</span>
              )}
            </div>
          </>
        )}
      </div>

      {path && (
        <div className="tabs" role="tablist" ref={stripRef}>
          {tabs.map((t) => (
            <button
              key={t.id}
              className={`tab ${activeTab === t.id ? "on" : ""}`}
              onClick={() => setTab(t.id)}
              role="tab"
              aria-selected={activeTab === t.id}
            >
              {t.label}
              {t.id === "exif" && warnCount > 0 && <span className="tab-dot" />}
              {t.id === "c2pa" && c2pa?.present && (
                <span className={`tab-dot ${c2pa.state === "Invalid" ? "bad" : "ok"}`} />
              )}
            </button>
          ))}
        </div>
      )}

      <div className="ins-body" role="tabpanel">
        {!path ? null : (
          <>
            {/* Quick info is cheap and always relevant, so it heads every tab. */}
            {activeTab !== "hex" && activeTab !== "c2pa" && <QuickInfoBlock />}

            {quickError && (
              <div className="panel-error">
                Could not read this file: {quickError}
              </div>
            )}

            <TabBody tab={activeTab} path={path} />
          </>
        )}
      </div>
    </aside>
  );
}

function QuickInfoBlock() {
  const q = useAppStore((s) => s.quickInfo);
  return (
    <div className="group">
      <div className="group-h">
        <h4>Quick info</h4>
        <div className="line" />
      </div>
      <div className="kv">
        <div className="k">File</div>
        <div className="v">{q?.name ?? "—"}</div>
        <div className="k">Dimensions</div>
        <div className="v">
          {q && q.decodable ? `${q.width} × ${q.height} · ${megapixels(q.width, q.height)}` : "—"}
        </div>
        <div className="k">Size</div>
        <div className="v">{q ? formatBytes(q.size_bytes) : "—"}</div>
        <div className="k">Format</div>
        <div className="v">{q?.format ?? "—"}</div>
        <div className="k">Colour</div>
        <div className="v" title={q?.color_space?.source}>
          {q?.color_space?.name ?? "—"}
        </div>
        <div className="k">Modified</div>
        <div className="v">{formatModified(q?.modified)}</div>
      </div>
      {q && !q.decodable && (
        <p className="panel-note warn">
          This format has no built-in decoder, so dimensions, histogram and ELA are
          unavailable. The preview is rendered by the system webview.
        </p>
      )}
    </div>
  );
}

function TabBody({ tab, path }: { tab: InspectorTab; path: string }) {
  const adv = useAppStore((s) => s.advanced);
  const advLoading = useAppStore((s) => s.advancedLoading);
  const advError = useAppStore((s) => s.advancedError);
  const mode = useAppStore((s) => s.mode);
  const setMode = useAppStore((s) => s.setMode);
  const quickInfo = useAppStore((s) => s.quickInfo);

  if (tab === "histogram") {
    if (quickInfo && !quickInfo.decodable) {
      return <div className="panel-empty">Cannot decode this format, so no histogram.</div>;
    }
    return <HistogramPanel path={path} />;
  }
  if (tab === "hex") return <HexPanel path={path} />;
  if (tab === "c2pa") return <C2paPanel path={path} />;

  // The remaining tabs all read from the advanced parse.
  if (NEEDS_ADVANCED.includes(tab) && !adv) {
    if (advLoading) {
      return (
        <div className="group">
          <div className="skel skel-row" style={{ width: "60%" }} />
          <div className="skel skel-row" />
          <div className="skel skel-row" style={{ width: "80%" }} />
          <div className="skel skel-row" style={{ width: "40%" }} />
        </div>
      );
    }
    if (advError) return <div className="panel-error">{advError}</div>;

    return (
      <div className="quick-card">
        <div className="ico">
          <Spark />
        </div>
        <div className="ti">Advanced metadata not loaded</div>
        <div className="sub">
          {mode === "simple"
            ? "Simple mode skips EXIF, hashes and JPEG parsing for fast navigation."
            : "This file is above the automatic parsing budget, so it was deferred."}
        </div>
        <div className="btn-row">
          <button className="qbtn primary" onClick={() => void loadAdvanced(path)}>
            Load metadata for this image ({keyLabel("loadMetadata")})
          </button>
          {mode === "simple" && (
            <button className="qbtn" onClick={() => setMode("advanced")}>
              Switch to Advanced mode (auto-load)
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!adv) return null;
  if (tab === "exif") return <ExifPanel adv={adv} />;
  if (tab === "jpeg") return <JpegPanel adv={adv} />;
  if (tab === "hashes") return <HashesPanel adv={adv} />;
  return null;
}
