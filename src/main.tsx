import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@/app/App";
import "@/styles/index.css";

// The web view's own menu (Reload, Back) makes no sense in an app. Text fields keep theirs.
document.addEventListener("contextmenu", (e) => { if (!(e.target instanceof HTMLElement && e.target.closest("input, textarea, .selectable"))) e.preventDefault(); });

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
