import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect } from "react";
import { useApp } from "@/stores/app";
import { useCompanion } from "@/stores/companion";
import { useReader, type Panel } from "@/stores/reader";

export async function toggleFullscreen() {
  const w = getCurrentWindow();
  await w.setFullscreen(!(await w.isFullscreen()));
}
export const togglePanel = (p: Exclude<Panel, null>) => {
  useCompanion.setState({ quiz: null, chatWide: false });
  useReader.setState((s) => ({ panel: s.panel === p ? null : p }));
};
export const startSelecting = () => {
  useCompanion.getState().stopLesson();
  useCompanion.setState({ menuOpen: false, chatOpen: false, bubble: null });
  useReader.setState({ tool: "rectangle" });
};

export function useReaderKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const r = useReader.getState(), c = useCompanion.getState();
      const target = e.target as HTMLElement;
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "f") { e.preventDefault(); return useReader.setState({ panel: "search" }); }
      if (e.key === "F11") { e.preventDefault(); return void toggleFullscreen(); }
      if (e.key === "Escape") {
        // A closing panel must not keep the keyboard, or the next shortcut would be typed into it.
        if (target.closest("input, textarea")) target.blur();
        if (r.tool !== "none") return useReader.setState({ tool: "none" });
        if (c.menuOpen) return c.set({ menuOpen: false });
        if (c.chatOpen) return c.set({ chatOpen: false });
        if (c.lesson) return c.stopLesson();
        if (c.quiz) return c.set({ quiz: null });
        if (r.panel) return useReader.setState({ panel: null });
        if (r.focusMode) return useReader.setState({ focusMode: false });
        return;
      }
      if (target.closest("input, textarea, select, [contenteditable]")) return;
      if (mod && (e.key === "=" || e.key === "+")) { e.preventDefault(); return r.setZoom(r.zoom * 1.2); }
      if (mod && e.key === "-") { e.preventDefault(); return r.setZoom(r.zoom / 1.2); }
      if (mod && e.key === "0") { e.preventDefault(); return r.setZoom(1); }
      if (mod || e.altKey) return;
      const onButton = target.closest("button, [role=radio]");
      const keys: Record<string, () => void> = {
        ArrowRight: () => r.goTo(r.slide + 1), ArrowDown: () => r.goTo(r.slide + 1), PageDown: () => r.goTo(r.slide + 1),
        ArrowLeft: () => r.goTo(r.slide - 1), ArrowUp: () => r.goTo(r.slide - 1), PageUp: () => r.goTo(r.slide - 1),
        Home: () => r.goTo(1), End: () => r.goTo(r.file?.pageCount ?? 1),
        "+": () => r.setZoom(r.zoom * 1.2), "=": () => r.setZoom(r.zoom * 1.2), "-": () => r.setZoom(r.zoom / 1.2), "0": () => r.setZoom(1),
        b: () => void r.toggleBookmark(), n: () => togglePanel("notes"), t: () => togglePanel("slides"), h: () => r.set({ tool: r.tool === "highlight" ? "none" : "highlight" }),
        f: () => r.set({ focusMode: !r.focusMode }), e: startSelecting, c: () => c.set({ menuOpen: !c.menuOpen }),
        " ": () => {
          // Space pauses a lesson; otherwise it turns the page.
          if (c.lesson) c.control(c.lesson.player.status === "playing" ? "pause" : "resume");
          else r.goTo(r.slide + (e.shiftKey ? -1 : 1));
        },
      };
      const run = keys[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (!run || (onButton && (e.key === " " || e.key === "Enter"))) return;
      if (useApp.getState().settingsOpen) return;
      e.preventDefault();
      run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
