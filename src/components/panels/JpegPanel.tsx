import type { AdvancedMetadata, JpegQuant } from "../../types";
import { hex } from "../../lib/format";

export function JpegPanel({ adv }: { adv: AdvancedMetadata }) {
  if (adv.jpeg_quant.length === 0 && adv.jpeg_markers.length === 0) {
    return <div className="panel-empty">Not a JPEG — no marker structure to show.</div>;
  }

  return (
    <>
      {adv.jpeg_quant.map((q) => (
        <div className="group" key={q.table_index}>
          <div className="group-h">
            <h4>
              Quantization · {q.table_index === 0 ? "luma" : `chroma ${q.table_index}`}
              {q.estimated_quality !== null ? ` · q ≈ ${q.estimated_quality}` : ""}
            </h4>
            <div className="line" />
          </div>
          <QuantTable values={q.table} />
        </div>
      ))}

      {adv.jpeg_markers.length > 0 && (
        <div className="group">
          <div className="group-h">
            <h4>Marker tree</h4>
            <div className="line" />
          </div>
          <div className="marker-list">
            {adv.jpeg_markers.map((m, i) => (
              <div className="marker" key={i}>
                <span className="mono off">0x{hex(m.offset, 6)}</span>
                <span className="mono tag">FF{hex(m.marker)}</span>
                <span className="nm">{m.name}</span>
                <span className="len mono">{m.length ? `${m.length} B` : ""}</span>
                {m.detail && <span className="detail">{m.detail}</span>}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/**
 * 8×8 quantization table. Values arrive in raster order from Rust, so index
 * `r*8+c` is genuinely row r, column c — the DC term sits top-left.
 */
function QuantTable({ values }: { values: JpegQuant["table"] }) {
  if (values.length !== 64) {
    return <div className="panel-empty">Table has {values.length} values (expected 64).</div>;
  }
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = Math.max(1, max - min);

  return (
    <div className="qtable">
      {values.map((v, i) => {
        // Coarser quantization (a larger divisor) reads as a hotter cell.
        const norm = (v - min) / range;
        return (
          <div
            key={i}
            className="cell"
            style={{
              background: `color-mix(in srgb, var(--accent) ${Math.round(norm * 55)}%, var(--surface-2))`,
              color: norm > 0.6 ? "#fff" : "var(--fg-2)",
            }}
            title={`row ${Math.floor(i / 8)}, col ${i % 8} — divisor ${v}`}
          >
            {v}
          </div>
        );
      })}
    </div>
  );
}
