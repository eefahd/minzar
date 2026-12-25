import { useEffect, useMemo, useRef, useState } from "react";
import { useAppStore } from "../../store/app";
import { loadHistogram } from "../../lib/fileOps";
import type { Histogram } from "../../types";

/**
 * Channel colours.
 *
 * Unusually for a categorical palette these hues are *not* free choices: in an
 * RGB histogram the colour IS the series identity, so recolouring the green
 * channel would make the chart wrong. Red and green are inherently confusable
 * under deuteranopia, so separation is bought with lightness instead of hue,
 * and the panel always carries non-colour encoding: labelled toggles, a neutral
 * luma default, and a split view that gives each channel its own plot.
 *
 * Validated against the inspector surface (see scripts/validate_palette.js):
 * light passes all six checks; dark passes CVD (ΔE 15.7 deutan), chroma,
 * normal-vision and contrast, and deliberately exceeds the lightness band by
 * 0.04 on green — the alternative was a CVD failure, which is far worse.
 */
const CHANNEL_COLORS = {
  dark: { r: "#C2303A", g: "#2FBE6E", b: "#5A8FE8", luma: "#B8BDCB" },
  light: { r: "#A81E28", g: "#2FA85E", b: "#2C5FC4", luma: "#2A3142" },
};

type ChannelKey = "luma" | "r" | "g" | "b";
const CHANNELS: { key: ChannelKey; label: string; full: string }[] = [
  { key: "luma", label: "Luma", full: "Luminance" },
  { key: "r", label: "R", full: "Red" },
  { key: "g", label: "G", full: "Green" },
  { key: "b", label: "B", full: "Blue" },
];

export function HistogramPanel({ path }: { path: string }) {
  const hist = useAppStore((s) => s.histogram);
  const loading = useAppStore((s) => s.histogramLoading);
  const error = useAppStore((s) => s.histogramError);
  const theme = useAppStore((s) => s.theme);

  const [active, setActive] = useState<Set<ChannelKey>>(new Set(["luma"]));
  const [logScale, setLogScale] = useState(false);
  const [split, setSplit] = useState(false);

  // Decoding is expensive, so it happens when this tab is first opened rather
  // than on every navigation.
  useEffect(() => {
    void loadHistogram(path);
  }, [path]);

  if (loading) {
    return (
      <div className="group">
        <div className="skel skel-chart" />
        <div className="panel-note">Decoding image…</div>
      </div>
    );
  }
  if (error) return <div className="panel-error">{error}</div>;
  if (!hist) return <div className="panel-empty">No histogram available.</div>;

  const colors = CHANNEL_COLORS[theme];
  const toggle = (k: ChannelKey) => {
    const next = new Set(active);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    // Never leave every channel off — an empty plot reads as a broken panel.
    if (next.size > 0) setActive(next);
  };

  const shown = CHANNELS.filter((c) => active.has(c.key));

  return (
    <>
      <div className="group">
        <div className="group-h">
          <h4>Tonal distribution</h4>
          <div className="line" />
        </div>

        <div className="chart-controls">
          {CHANNELS.map((c) => (
            <button
              key={c.key}
              className={`chip ${active.has(c.key) ? "on" : ""}`}
              onClick={() => toggle(c.key)}
              title={`${active.has(c.key) ? "Hide" : "Show"} ${c.full}`}
              aria-pressed={active.has(c.key)}
            >
              <span className="swatch" style={{ background: colors[c.key] }} />
              {c.label}
            </button>
          ))}
          <div className="spacer" />
          <button
            className={`chip ${logScale ? "on" : ""}`}
            onClick={() => setLogScale(!logScale)}
            title="Logarithmic count axis — reveals sparse tones a linear axis flattens"
          >
            log
          </button>
          <button
            className={`chip ${split ? "on" : ""}`}
            onClick={() => setSplit(!split)}
            title="One plot per channel, so identity never depends on colour"
          >
            split
          </button>
        </div>

        {split ? (
          <div className="chart-split">
            {shown.map((c) => (
              <div key={c.key} className="chart-split-row">
                <span className="chart-split-label">{c.label}</span>
                <HistogramChart
                  hist={hist}
                  channels={[c.key]}
                  colors={colors}
                  logScale={logScale}
                  height={54}
                />
              </div>
            ))}
          </div>
        ) : (
          <HistogramChart
            hist={hist}
            channels={shown.map((c) => c.key)}
            colors={colors}
            logScale={logScale}
            height={132}
          />
        )}
      </div>

      <div className="group">
        <div className="group-h">
          <h4>Distribution stats</h4>
          <div className="line" />
        </div>
        <div className="kv">
          <div className="k">Clipped shadows</div>
          <div className="v mono">
            {hist.clipped_shadows.toLocaleString()} ({pct(hist.clipped_shadows, hist.sampled)})
          </div>
          <div className="k">Clipped highlights</div>
          <div className="v mono">
            {hist.clipped_highlights.toLocaleString()} ({pct(hist.clipped_highlights, hist.sampled)})
          </div>
          <div className="k">Distinct levels</div>
          <div className="v mono">{hist.distinct_luma} / 256</div>
          <div className="k">Pixels sampled</div>
          <div className="v mono">
            {hist.sampled.toLocaleString()}
            {hist.subsampled ? ` of ${hist.total_pixels.toLocaleString()}` : ""}
          </div>
        </div>
        {hist.subsampled && (
          <p className="panel-note">
            Sampled on a regular stride for speed. Shape is representative; absolute counts are not.
          </p>
        )}
        {hist.distinct_luma < 200 && (
          <p className="panel-note warn">
            Only {hist.distinct_luma} of 256 levels are populated — a gapped histogram is
            typical of heavy tonal editing or a re-saved low-quality source.
          </p>
        )}
      </div>
    </>
  );
}

function pct(n: number, total: number): string {
  if (!total) return "0%";
  const p = (n / total) * 100;
  return p > 0 && p < 0.01 ? "<0.01%" : `${p.toFixed(2)}%`;
}

const W = 256;
const PAD_T = 6;

function HistogramChart({
  hist,
  channels,
  colors,
  logScale,
  height,
}: {
  hist: Histogram;
  channels: ChannelKey[];
  colors: Record<string, string>;
  logScale: boolean;
  height: number;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  const plotH = height - PAD_T;

  const { paths, peak } = useMemo(() => {
    const series = channels.map((k) => hist[k]);
    const peak = Math.max(1, ...series.flat());
    const scale = (v: number) =>
      logScale ? Math.log1p(v) / Math.log1p(peak) : v / peak;

    const paths = channels.map((k, i) => {
      const data = series[i];
      let d = `M 0 ${height}`;
      for (let x = 0; x < 256; x++) {
        const y = height - scale(data[x]) * plotH;
        d += ` L ${x} ${y.toFixed(2)}`;
      }
      d += ` L 255 ${height} Z`;
      return { key: k, d, color: colors[k] };
    });
    return { paths, peak };
  }, [hist, channels, colors, logScale, height, plotH]);

  const onMove = (e: React.MouseEvent) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 255);
    setHover(Math.max(0, Math.min(255, x)));
  };

  return (
    <div className="chart-wrap">
      <svg
        ref={svgRef}
        className="histogram"
        viewBox={`0 0 ${W} ${height}`}
        preserveAspectRatio="none"
        height={height}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
        role="img"
        aria-label={`Histogram of ${channels.join(", ")}`}
      >
        {/* Recessive quarter-tone guides. */}
        {[64, 128, 192].map((x) => (
          <line key={x} x1={x} y1={PAD_T} x2={x} y2={height} className="hgrid" />
        ))}
        {paths.map((p) => (
          <path key={p.key} d={p.d} fill={p.color} fillOpacity={0.32} stroke={p.color} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        {hover !== null && <line x1={hover} y1={0} x2={hover} y2={height} className="hcursor" />}
      </svg>

      <div className="chart-axis">
        <span>0</span>
        <span>128</span>
        <span>255</span>
      </div>

      {hover !== null && (
        <div className="chart-tip" style={{ left: `${(hover / 255) * 100}%` }}>
          <div className="lvl mono">level {hover}</div>
          {channels.map((k) => (
            <div key={k} className="row">
              <span className="swatch" style={{ background: colors[k] }} />
              <span className="nm">{CHANNELS.find((c) => c.key === k)?.label}</span>
              <span className="mono">{hist[k][hover].toLocaleString()}</span>
            </div>
          ))}
          <div className="peak mono">peak {peak.toLocaleString()}</div>
        </div>
      )}
    </div>
  );
}
