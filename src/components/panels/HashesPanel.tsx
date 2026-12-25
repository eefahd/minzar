import { useState } from "react";
import type { AdvancedMetadata } from "../../types";
import { Copy } from "../../icons";

export function HashesPanel({ adv }: { adv: AdvancedMetadata }) {
  return (
    <div className="group">
      <div className="group-h">
        <h4>Content hashes</h4>
        <div className="line" />
      </div>
      <HashRow label="MD5" value={adv.hashes.md5} />
      <HashRow label="SHA-256" value={adv.hashes.sha256} />
      <p className="panel-note">
        Computed over the entire file, so any metadata edit changes them — they identify
        the file, not the picture.
      </p>
    </div>
  );
}

function HashRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      /* clipboard unavailable — the value is still selectable on screen */
    }
  };

  return (
    <div className="hash-row">
      <span className="lbl">{label}</span>
      <span className="val mono" title={value}>
        {value}
      </span>
      <button className="iconbtn" onClick={copy} title={copied ? "Copied" : `Copy ${label}`}>
        {copied ? <span className="copied">✓</span> : <Copy />}
      </button>
    </div>
  );
}
