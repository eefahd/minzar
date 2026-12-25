import { useCallback, useEffect, useState } from "react";
import { readFileBytes } from "../../lib/commands";
import { formatBytes, hex } from "../../lib/format";
import type { FileChunk } from "../../types";
import { ChevLeft, ChevRight } from "../../icons";

const PAGE = 1024; // bytes per page
// 8 bytes per row rather than the conventional 16: the inspector is ~340px, and
// 16 columns plus the ASCII gutter overflows it, clipping the gutter entirely.
const ROW = 8;

export function HexPanel({ path }: { path: string }) {
  const [chunk, setChunk] = useState<FileChunk | null>(null);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [gotoValue, setGotoValue] = useState("");

  // A new file always restarts at byte zero.
  useEffect(() => {
    setOffset(0);
    setChunk(null);
    setError(null);
  }, [path]);

  const load = useCallback(
    async (at: number) => {
      setLoading(true);
      try {
        const c = await readFileBytes(path, at, PAGE);
        setChunk(c);
        setError(null);
      } catch (e) {
        setError(String(e));
      } finally {
        setLoading(false);
      }
    },
    [path]
  );

  useEffect(() => {
    void load(offset);
  }, [load, offset]);

  if (error) return <div className="panel-error">{error}</div>;
  if (!chunk) return <div className="panel-empty">{loading ? "Reading…" : "No data."}</div>;

  const total = chunk.total_size;
  const maxOffset = Math.max(0, Math.floor((total - 1) / PAGE) * PAGE);
  const page = Math.floor(offset / PAGE) + 1;
  const pages = Math.max(1, Math.ceil(total / PAGE));

  const rows: number[][] = [];
  for (let i = 0; i < chunk.bytes.length; i += ROW) {
    rows.push(chunk.bytes.slice(i, i + ROW));
  }

  const jump = () => {
    // Accept both "0x1f40" and plain decimal.
    const raw = gotoValue.trim();
    if (!raw) return;
    const n = raw.toLowerCase().startsWith("0x") ? parseInt(raw.slice(2), 16) : parseInt(raw, 10);
    if (Number.isFinite(n) && n >= 0) {
      setOffset(Math.min(Math.floor(n / PAGE) * PAGE, maxOffset));
    }
  };

  return (
    <div className="group">
      <div className="group-h">
        <h4>Raw bytes</h4>
        <div className="line" />
      </div>

      <div className="hex-toolbar">
        <button
          className="iconbtn"
          disabled={offset === 0}
          onClick={() => setOffset(Math.max(0, offset - PAGE))}
          title="Previous page"
        >
          <ChevLeft />
        </button>
        <span className="mono hex-pos">
          0x{hex(offset, 8)} · page {page} / {pages}
        </span>
        <button
          className="iconbtn"
          disabled={offset >= maxOffset}
          onClick={() => setOffset(Math.min(maxOffset, offset + PAGE))}
          title="Next page"
        >
          <ChevRight />
        </button>
        <div className="spacer" />
        <input
          className="hex-goto mono"
          placeholder="offset"
          value={gotoValue}
          onChange={(e) => setGotoValue(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && jump()}
          title="Jump to a byte offset — decimal, or 0x-prefixed hex"
          spellCheck={false}
        />
      </div>

      <div className="hex-view mono">
        {rows.map((row, i) => {
          const rowOffset = offset + i * ROW;
          return (
            <div className="hex-row" key={rowOffset}>
              <span className="hex-off">{hex(rowOffset, 8)}</span>
              <span className="hex-bytes">
                {Array.from({ length: ROW }, (_, j) => (
                  <span key={j} className={j === ROW / 2 ? "gap" : undefined}>
                    {j < row.length ? hex(row[j]) : "\u00A0\u00A0"}
                  </span>
                ))}
              </span>
              <span className="hex-ascii">
                {row.map((b, j) => (
                  <span key={j} className={b >= 32 && b < 127 ? "" : "np"}>
                    {b >= 32 && b < 127 ? String.fromCharCode(b) : "·"}
                  </span>
                ))}
              </span>
            </div>
          );
        })}
      </div>

      <p className="panel-note">
        {formatBytes(total)} total · showing {chunk.bytes.length} bytes from 0x{hex(offset, 8)}
      </p>
    </div>
  );
}
