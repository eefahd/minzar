import { useAppStore } from "../../store/app";
import type { AdvancedMetadata } from "../../types";
import { Spark, Warn } from "../../icons";

/** Display order for EXIF groups; anything unlisted falls under "Other". */
const GROUP_ORDER = ["Camera", "Exposure", "Time", "GPS", "Software", "Other"];

export function ExifPanel({ adv }: { adv: AdvancedMetadata }) {
  const checks = useAppStore((s) => s.anomalyChecks);
  const c2pa = useAppStore((s) => s.c2pa);
  const setTab = useAppStore((s) => s.setInspectorTab);

  const groups = adv.exif.reduce<Record<string, typeof adv.exif>>((acc, t) => {
    (acc[t.group] ||= []).push(t);
    return acc;
  }, {});

  const anomalies = adv.anomalies.filter((a) => {
    const m = a.message.toLowerCase();
    if (m.includes("edited with")) return checks.editorSoftware;
    if (m.includes("after capture")) return checks.timestamps;
    if (m.includes("exif")) return checks.missingExif;
    if (m.includes("quality")) return checks.lowQuality;
    return true;
  });

  return (
    <>
      {(anomalies.length > 0 || c2pa?.present) && (
        <div className="group">
          <div className="group-h">
            <h4>Signals</h4>
            <div className="line" />
          </div>
          <div className="anomaly-list">
            {/* Provenance leads: it is the strongest signal available when present. */}
            {c2pa?.present && (
              <button
                className={`anomaly link ${c2pa.state === "Invalid" ? "warn" : "info"}`}
                onClick={() => setTab("c2pa")}
                title="Open the C2PA tab"
              >
                {c2pa.state === "Invalid" ? <Warn /> : <Spark />}
                <span>{c2pa.headline}</span>
              </button>
            )}
            {anomalies.map((a, i) => (
              <div key={i} className={`anomaly ${a.severity}`}>
                <Warn />
                <span>{a.message}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {adv.gps && (
        <div className="group">
          <div className="group-h">
            <h4>Location</h4>
            <div className="line" />
          </div>
          <div className="kv">
            <div className="k">Latitude</div>
            <div className="v mono">{adv.gps.latitude.toFixed(6)}°</div>
            <div className="k">Longitude</div>
            <div className="v mono">{adv.gps.longitude.toFixed(6)}°</div>
            {adv.gps.altitude !== null && (
              <>
                <div className="k">Altitude</div>
                <div className="v mono">{adv.gps.altitude.toFixed(1)} m</div>
              </>
            )}
          </div>
          <button
            className="qbtn"
            style={{ marginTop: 8, width: "100%" }}
            onClick={() =>
              navigator.clipboard.writeText(`${adv.gps!.latitude}, ${adv.gps!.longitude}`)
            }
          >
            Copy coordinates
          </button>
        </div>
      )}

      {GROUP_ORDER.filter((g) => groups[g]?.length).map((g) => (
        <div className="group" key={g}>
          <div className="group-h">
            <h4>{g}</h4>
            <div className="line" />
          </div>
          <div className="kv">
            {groups[g].map((t, i) => (
              <div key={i} style={{ display: "contents" }}>
                <div className="k">{t.key}</div>
                <div className="v">{t.value}</div>
              </div>
            ))}
          </div>
        </div>
      ))}

      {adv.exif.length === 0 && (
        <div className="panel-empty">
          No EXIF metadata in this file.
          <br />
          It was either stripped, or never written by the source device.
        </div>
      )}
    </>
  );
}
