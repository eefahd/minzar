import { useState } from "react";
import { useAppStore } from "../../store/app";
import type { C2paManifest, C2paReport, C2paStatus } from "../../types";
import { Copy, Spark, Warn } from "../../icons";

/**
 * Content Credentials.
 *
 * The panel's job is to keep three different claims apart, because conflating
 * them is how a provenance UI misleads: whether a manifest exists, whether it
 * is cryptographically intact, and whether its signer is anyone you should
 * believe. Offline we can settle the first two and not the third, so the
 * verdict never renders as a bare green tick.
 */
export function C2paPanel({ path }: { path: string }) {
  const report = useAppStore((s) => s.c2pa);
  const loading = useAppStore((s) => s.c2paLoading);
  const error = useAppStore((s) => s.c2paError);

  if (loading) {
    return (
      <div className="group">
        <div className="skel skel-row" style={{ width: "70%" }} />
        <div className="skel skel-row" />
        <div className="panel-note">Verifying credential…</div>
      </div>
    );
  }
  if (error) return <div className="panel-error">{error}</div>;
  if (!report) return <div className="panel-empty">Not checked yet.</div>;

  return (
    <>
      <Verdict report={report} />
      {report.active && <ManifestBlock m={report.active} />}
      <StatusList title="Problems found" items={report.failures} tone="fail" />
      <StatusList
        title="Not checked offline"
        items={report.expected_offline}
        tone="expected"
        note="These need a trust list or a network call, which Minzar does not make."
      />
      {report.manifests.length > 1 && <Chain report={report} />}
      {report.raw_json && <RawJson json={report.raw_json} path={path} />}
    </>
  );
}

function Verdict({ report }: { report: C2paReport }) {
  // Absent is the common case and must not read as a negative finding.
  const tone = !report.present
    ? "none"
    : report.state === "Invalid"
      ? "bad"
      : report.state === "Trusted"
        ? "good"
        : report.state === "Valid"
          ? "partial"
          : "unknown";

  return (
    <div className={`c2pa-verdict ${tone}`}>
      <div className="cv-head">
        {tone === "bad" ? <Warn /> : <Spark />}
        <span>{report.headline}</span>
      </div>
      <p>{report.detail}</p>
      {report.remote_url && (
        <div className="cv-url">
          <span className="mono" title={report.remote_url}>{report.remote_url}</span>
          <button
            className="iconbtn"
            onClick={() => navigator.clipboard.writeText(report.remote_url!).catch(() => {})}
            title="Copy manifest URL"
          >
            <Copy />
          </button>
        </div>
      )}
      {report.active?.ai_generated && (
        <div className="cv-ai">
          <Warn /> This credential declares the content as algorithmically generated.
        </div>
      )}
    </div>
  );
}

function ManifestBlock({ m }: { m: C2paManifest }) {
  return (
    <>
      <div className="group">
        <div className="group-h">
          <h4>Credential</h4>
          <div className="line" />
        </div>
        <div className="kv">
          {m.title && (
            <>
              <div className="k">Title</div>
              <div className="v">{m.title}</div>
            </>
          )}
          <div className="k">Produced by</div>
          <div className="v">{m.claim_generator ?? "—"}</div>
          {m.signature?.common_name && (
            <>
              <div className="k">Signed by</div>
              <div className="v">{m.signature.common_name}</div>
            </>
          )}
          {m.signature?.issuer && m.signature.issuer !== m.signature.common_name && (
            <>
              <div className="k">Issuer</div>
              <div className="v">{m.signature.issuer}</div>
            </>
          )}
          {m.signature?.time && (
            <>
              <div className="k">Signed at</div>
              <div className="v mono">{m.signature.time}</div>
            </>
          )}
          {m.signature?.alg && (
            <>
              <div className="k">Algorithm</div>
              <div className="v mono">{m.signature.alg}</div>
            </>
          )}
          {m.claim_version != null && (
            <>
              <div className="k">Claim version</div>
              <div className="v mono">{m.claim_version}</div>
            </>
          )}
        </div>
      </div>

      {m.actions.length > 0 && (
        <div className="group">
          <div className="group-h">
            <h4>Recorded history</h4>
            <div className="line" />
          </div>
          <ol className="c2pa-actions">
            {m.actions.map((a, i) => (
              <li key={i}>
                <div className="ca-label">{a.label}</div>
                <div className="ca-meta">
                  {a.software_agent && <span>{a.software_agent}</span>}
                  {a.when && <span className="mono">{a.when}</span>}
                </div>
                {a.source_label && <div className="ca-source">{a.source_label}</div>}
              </li>
            ))}
          </ol>
          <p className="panel-note">
            This is what the signer chose to record. Absence of an edit here is not proof
            that none happened.
          </p>
        </div>
      )}

      {m.ingredients.length > 0 && (
        <div className="group">
          <div className="group-h">
            <h4>Ingredients</h4>
            <div className="line" />
          </div>
          {m.ingredients.map((ing, i) => (
            <div className="c2pa-ingredient" key={i}>
              <span className="ci-title">{ing.title ?? "(untitled)"}</span>
              <span className="ci-rel">{ing.relationship}</span>
              {ing.validation_state && (
                <span className={`ci-state ${ing.validation_state.toLowerCase()}`}>
                  {ing.validation_state}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {m.assertion_labels.length > 0 && (
        <div className="group">
          <div className="group-h">
            <h4>Assertions</h4>
            <div className="line" />
          </div>
          <div className="c2pa-assertions">
            {m.assertion_labels.map((l) => (
              <span className="chip static" key={l}>
                {l}
              </span>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function StatusList({
  title,
  items,
  tone,
  note,
}: {
  title: string;
  items: C2paStatus[];
  tone: "fail" | "expected";
  note?: string;
}) {
  if (items.length === 0) return null;
  return (
    <div className="group">
      <div className="group-h">
        <h4>{title}</h4>
        <div className="line" />
      </div>
      {items.map((s, i) => (
        <div className={`c2pa-status ${tone}`} key={i}>
          <code>{s.code}</code>
          <p>{s.meaning}</p>
          {s.explanation && s.explanation !== s.meaning && (
            <p className="cs-raw">{s.explanation}</p>
          )}
        </div>
      ))}
      {note && <p className="panel-note">{note}</p>}
    </div>
  );
}

function Chain({ report }: { report: C2paReport }) {
  return (
    <div className="group">
      <div className="group-h">
        <h4>Manifest chain ({report.manifests.length})</h4>
        <div className="line" />
      </div>
      {report.manifests.map((m, i) => (
        <div className={`c2pa-chain-item ${m.is_active ? "active" : ""}`} key={i}>
          <span className="cc-title">{m.title ?? m.label ?? `manifest ${i + 1}`}</span>
          {m.is_active && <span className="cc-badge">active</span>}
          <span className="cc-gen">{m.claim_generator}</span>
        </div>
      ))}
    </div>
  );
}

function RawJson({ json, path }: { json: string; path: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  // Pretty-print when possible; fall back to the raw string rather than hiding it.
  let pretty = json;
  try {
    pretty = JSON.stringify(JSON.parse(json), null, 2);
  } catch {
    /* keep as-is */
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pretty);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      /* nothing to do — the text is on screen */
    }
  };

  return (
    <div className="group">
      <div className="group-h">
        <h4>
          <button className="disclose" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? "▾" : "▸"} Raw manifest
          </button>
        </h4>
        <div className="line" />
        {open && (
          <button className="iconbtn" onClick={copy} title={copied ? "Copied" : "Copy JSON"}>
            {copied ? <span className="copied">✓</span> : <Copy />}
          </button>
        )}
      </div>
      {open && (
        <>
          <pre className="c2pa-raw mono">{pretty}</pre>
          <p className="panel-note">
            Full manifest store for {path.split(/[\\/]/).pop()}, exactly as parsed — nothing
            summarised away.
          </p>
        </>
      )}
    </div>
  );
}
