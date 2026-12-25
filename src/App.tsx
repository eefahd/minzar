import { useEffect, useLayoutEffect } from "react";
import { useAppStore } from "./store/app";
import { useKeyboard } from "./hooks/useKeyboard";
import { useOpenWith } from "./hooks/useOpenWith";
import { TopBar } from "./components/TopBar";
import { FolderSidebar } from "./components/FolderSidebar";
import { Inspector } from "./components/Inspector";
import { Stage } from "./components/Stage";
import { Filmstrip } from "./components/Filmstrip";
import { Breadcrumb } from "./components/Breadcrumb";
import { SettingsPanel } from "./components/SettingsPanel";
import "./styles.css";

function App() {
  // Store state drives CSS via body data-attributes.
  const theme = useAppStore((s) => s.theme);
  const mode = useAppStore((s) => s.mode);
  const left = useAppStore((s) => s.left);
  const right = useAppStore((s) => s.right);
  const view = useAppStore((s) => s.view);

  useEffect(() => { document.body.dataset.theme = theme; }, [theme]);
  useEffect(() => { document.body.dataset.mode = mode; }, [mode]);
  useEffect(() => { document.body.dataset.left = left; }, [left]);
  useEffect(() => { document.body.dataset.right = right; }, [right]);
  // A layout effect, so the attribute is in place before any child's effects
  // run. The filmstrip is hidden by CSS under data-view="grid", and it scrolls
  // to the current thumb in an effect: with a plain effect here, which React
  // runs after the children's, that scroll hit a still-hidden strip and was lost.
  useLayoutEffect(() => { document.body.dataset.view = view; }, [view]);

  useKeyboard();
  useOpenWith();

  return (
    <div className="app">
      <TopBar />
      <div className="main">
        <FolderSidebar />
        <section className="center">
          <Breadcrumb />
          <Stage />
          <Filmstrip />
        </section>
        <Inspector />
      </div>
      <SettingsPanel />
    </div>
  );
}

export default App;
