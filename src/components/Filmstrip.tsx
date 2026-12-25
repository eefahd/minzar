import { useEffect, useMemo, useRef } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { useAppStore } from "../store/app";
import { openImageByPath } from "../lib/fileOps";

export function Filmstrip() {
  const images = useAppStore((s) => s.images);
  const current = useAppStore((s) => s.currentPath);
  const search = useAppStore((s) => s.search);
  const view = useAppStore((s) => s.view);
  const stripRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return images;
    return images.filter((i) => i.name.toLowerCase().includes(q));
  }, [images, search]);

  // Keep the current thumb in view.
  //
  // This has to depend on the thumbnails as well as the selection. Opening an
  // image from another folder sets the path first and only then swaps the list,
  // so on the selection change alone there is no active thumb to scroll to yet,
  // and by the time one exists the selection has stopped changing.
  //
  // It has to depend on the view too. A newly opened folder shows the grid, and
  // the strip is not rendered there; picking an image sets the selection and
  // switches back to single view, so the strip appears with neither the
  // selection nor the list changing again.
  const previousImages = useRef(filtered);
  const wasShown = useRef(false);
  useEffect(() => {
    const strip = stripRef.current;
    const appeared = !wasShown.current && strip !== null;
    wasShown.current = strip !== null;
    const listChanged = previousImages.current !== filtered;
    previousImages.current = filtered;
    if (!current || !strip) return;
    const active = strip.querySelector<HTMLElement>(".thumb.active");
    if (!active) return;
    // Gliding across an entirely different set of thumbnails, or across a strip
    // that was just hidden, looks like a glitch, so those jump; stepping within
    // a folder animates.
    active.scrollIntoView({
      block: "nearest",
      inline: "center",
      behavior: listChanged || appeared || document.hidden ? "auto" : "smooth",
    });
  }, [current, filtered, view]);

  // Opening a file from Finder while the window is closed selects it while the
  // window is still hidden, and WebKit drops a scroll made then. Catch up once
  // the window is back on screen.
  useEffect(() => {
    const catchUp = () => {
      if (document.hidden) return;
      stripRef.current
        ?.querySelector<HTMLElement>(".thumb.active")
        ?.scrollIntoView({ block: "nearest", inline: "center", behavior: "auto" });
    };
    document.addEventListener("visibilitychange", catchUp);
    window.addEventListener("focus", catchUp);
    return () => {
      document.removeEventListener("visibilitychange", catchUp);
      window.removeEventListener("focus", catchUp);
    };
  }, []);

  // The grid, list and compare views already show the whole folder.
  if (view !== "single") {
    return null;
  }

  if (images.length === 0) {
    return (
      <div className="strip">
        <div className="strip-empty">No folder open · open one to see a filmstrip</div>
      </div>
    );
  }

  return (
    <div className="strip" ref={stripRef}>
      {filtered.map((img) => {
        const isCurrent = img.path === current;
        const label = img.name.replace(/\.[^.]+$/, "");
        return (
          <button
            key={img.path}
            className={`thumb ${isCurrent ? "active" : ""}`}
            onClick={() => openImageByPath(img.path)}
            title={img.name}
          >
            <img src={convertFileSrc(img.path)} alt="" loading="lazy" draggable={false} />
            <span className="lbl">{label}</span>
          </button>
        );
      })}
      {filtered.length === 0 && search && (
        <div className="strip-empty">No images match “{search}”</div>
      )}
    </div>
  );
}
