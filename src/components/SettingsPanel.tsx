import { useEffect } from "react";
import { useAppStore } from "../store/app";
import { chordText, shortcutsByGroup } from "../lib/shortcuts";

export function SettingsPanel() {
  const open = useAppStore((s) => s.settingsOpen);
  const close = () => useAppStore.getState().setSettingsOpen(false);

  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const mode = useAppStore((s) => s.mode);
  const setMode = useAppStore((s) => s.setMode);
  const thumbSize = useAppStore((s) => s.thumbSize);
  const setThumbSize = useAppStore((s) => s.setThumbSize);

  const elaQuality = useAppStore((s) => s.elaQuality);
  const setElaQuality = useAppStore((s) => s.setElaQuality);
  const elaAmplify = useAppStore((s) => s.elaAmplify);
  const setElaAmplify = useAppStore((s) => s.setElaAmplify);
  const loupeZoom = useAppStore((s) => s.loupeZoom);
  const setLoupeZoom = useAppStore((s) => s.setLoupeZoom);

  const autoHashMaxMb = useAppStore((s) => s.autoHashMaxMb);
  const setAutoHashMaxMb = useAppStore((s) => s.setAutoHashMaxMb);
  const checks = useAppStore((s) => s.anomalyChecks);
  const setCheck = useAppStore((s) => s.setAnomalyCheck);
  const reset = useAppStore((s) => s.resetPreferences);

  // Lock background scrolling while the dialog is up.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={close}>
      <div
        className="modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
      >
        <div className="modal-head">
          <h2>Settings</h2>
          <button className="iconbtn" onClick={close} title="Close (Esc)">
            ×
          </button>
        </div>

        <div className="modal-body">
          <Section title="Appearance" note="Saved automatically and restored next launch.">
            <Row label="Theme">
              <div className="seg inline">
                <button className={theme === "dark" ? "on" : ""} onClick={() => setTheme("dark")}>
                  Dark
                </button>
                <button className={theme === "light" ? "on" : ""} onClick={() => setTheme("light")}>
                  Light
                </button>
              </div>
            </Row>
            <Row label="Default mode">
              <div className="seg inline">
                <button className={mode === "simple" ? "on" : ""} onClick={() => setMode("simple")}>
                  Simple
                </button>
                <button className={mode === "advanced" ? "on" : ""} onClick={() => setMode("advanced")}>
                  Advanced
                </button>
              </div>
            </Row>
            <Row label="Thumbnail size" value={`${thumbSize} px`}>
              <input
                type="range"
                min={64}
                max={360}
                step={4}
                value={thumbSize}
                onChange={(e) => setThumbSize(parseInt(e.target.value, 10))}
                className="thumb-slider"
              />
            </Row>
          </Section>

          <Section
            title="Forensics"
            note="ELA recompresses the image and amplifies the difference. Higher quality isolates finer edits; higher amplification makes faint differences visible but also exaggerates noise."
          >
            <Row label="ELA quality" value={String(elaQuality)}>
              <input
                type="range"
                min={1}
                max={100}
                value={elaQuality}
                onChange={(e) => setElaQuality(parseInt(e.target.value, 10))}
                className="thumb-slider"
              />
            </Row>
            <Row label="ELA amplification" value={`${elaAmplify}×`}>
              <input
                type="range"
                min={1}
                max={50}
                value={elaAmplify}
                onChange={(e) => setElaAmplify(parseInt(e.target.value, 10))}
                className="thumb-slider"
              />
            </Row>
            <Row label="Loupe magnification" value={`${loupeZoom}×`}>
              <input
                type="range"
                min={2}
                max={32}
                step={2}
                value={loupeZoom}
                onChange={(e) => setLoupeZoom(parseInt(e.target.value, 10))}
                className="thumb-slider"
              />
            </Row>
            <Row label="Anomaly checks">
              <div className="check-list">
                <Check on={checks.editorSoftware} set={(v) => setCheck("editorSoftware", v)} label="Editor software in EXIF" />
                <Check on={checks.timestamps} set={(v) => setCheck("timestamps", v)} label="Timestamp mismatch" />
                <Check on={checks.missingExif} set={(v) => setCheck("missingExif", v)} label="Missing or stripped EXIF" />
                <Check on={checks.lowQuality} set={(v) => setCheck("lowQuality", v)} label="Low JPEG quality" />
              </div>
            </Row>
          </Section>

          <Section
            title="Performance"
            note="Advanced parsing hashes the whole file. Large files are deferred to an explicit action so navigation stays responsive."
          >
            <Row label="Auto-parse limit" value={autoHashMaxMb === 0 ? "no limit" : `${autoHashMaxMb} MB`}>
              <input
                type="range"
                min={0}
                max={2048}
                step={32}
                value={autoHashMaxMb}
                onChange={(e) => setAutoHashMaxMb(parseInt(e.target.value, 10))}
                className="thumb-slider"
              />
            </Row>
          </Section>

          <Section title="Keyboard" note="Every binding the app responds to.">
            <div className="shortcut-table">
              {shortcutsByGroup().map(([group, list]) => (
                <div key={group} className="shortcut-group">
                  <h4>{group}</h4>
                  {list.map((s) => (
                    <div className="shortcut-row" key={s.id}>
                      <span className="sc-label">{s.label}</span>
                      <kbd>{chordText(s)}</kbd>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </Section>
        </div>

        <div className="modal-foot">
          <button className="qbtn" onClick={reset}>
            Reset to defaults
          </button>
          <div className="spacer" />
          <button className="qbtn primary" onClick={close}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="settings-section">
      <div className="group-h">
        <h3>{title}</h3>
        <div className="line" />
      </div>
      {note && <p className="panel-note">{note}</p>}
      {children}
    </section>
  );
}

function Row({ label, value, children }: { label: string; value?: string; children: React.ReactNode }) {
  return (
    <div className="settings-row">
      <div className="sr-label">
        {label}
        {value && <span className="sr-value mono">{value}</span>}
      </div>
      <div className="sr-control">{children}</div>
    </div>
  );
}

function Check({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return (
    <label className="check">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}
