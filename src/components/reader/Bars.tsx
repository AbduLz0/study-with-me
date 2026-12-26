import { ArrowLeft, Bookmark, ChevronLeft, ChevronRight, Droplet, Expand, Highlighter, LayoutGrid, Maximize2, Minus, MoveHorizontal, NotebookPen, Plus, Search, Settings } from "lucide-react";
import { motion } from "motion/react";
import { IconButton } from "@/components/ui";
import { inkColor } from "@/lib/colors";
import type { InkColor } from "@/lib/types";
import { useApp } from "@/stores/app";
import { useReader } from "@/stores/reader";
import { useSettings } from "@/stores/settings";
import { toggleFullscreen, togglePanel } from "./useReaderKeys";

const INKS: InkColor[] = ["yellow", "mint", "peach", "lavender", "blue"];

export function TopBar({ hidden }: { hidden: boolean }) {
  const { doc, slide, bookmarks, notes, panel, tool, ink, set, toggleBookmark } = useReader();
  const { go, openSettings } = useApp();
  const { settings, setIn } = useSettings();
  return (
    <header className={`chrome ${hidden ? "away" : ""} absolute inset-x-0 top-0 z-20 flex h-[54px] items-center gap-1 px-3`}>
      <IconButton icon={ArrowLeft} label="Back to my courses" className="tip-start" onClick={() => go({ documentId: null })} />
      <span className="mx-2 min-w-0 flex-1 truncate text-[0.93rem] font-[560]">{doc?.title}</span>
      {tool === "highlight" && (
        <span role="radiogroup" aria-label="Highlight color" className="rise mr-1 flex items-center gap-1.5 rounded-xl bg-surface px-2.5 py-1.5 shadow-1">
          {INKS.map((c) => <button key={c} type="button" role="radio" aria-checked={ink === c} aria-label={c} onClick={() => set({ ink: c })} className={`size-5 rounded-full transition ${ink === c ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : "opacity-80 hover:opacity-100"}`} style={{ background: inkColor(c) }} />)}
        </span>
      )}
      <IconButton icon={Highlighter} label="Highlight" keys="H" active={tool === "highlight"} onClick={() => set({ tool: tool === "highlight" ? "none" : "highlight" })} />
      <IconButton icon={Bookmark} label={bookmarks.has(slide) ? "Remove bookmark" : "Bookmark this slide"} keys="B" active={bookmarks.has(slide)} onClick={() => void toggleBookmark()} />
      <IconButton icon={NotebookPen} label={notes.some((n) => n.slide === slide) ? "Notes (this slide has one)" : "Notes"} keys="N" active={panel === "notes"} onClick={() => togglePanel("notes")} />
      <IconButton icon={LayoutGrid} label="All slides" keys="T" active={panel === "slides"} onClick={() => togglePanel("slides")} />
      <IconButton icon={Search} label="Find in this lecture" keys="Ctrl F" active={panel === "search"} onClick={() => togglePanel("search")} />
      {!settings.companion.visible && <IconButton icon={Droplet} label="Bring Nib back" onClick={() => setIn("companion", { visible: true })} />}
      <IconButton icon={Settings} label="Settings" onClick={() => openSettings("study")} />
      <IconButton icon={Maximize2} label="Focus mode" keys="F" className="tip-end" onClick={() => set({ focusMode: true })} />
    </header>
  );
}

export function PageBar({ hidden }: { hidden: boolean }) {
  const { slide, file, zoom, fit, goTo, setZoom, setFit } = useReader();
  const total = file?.pageCount ?? 1;
  return (
    <motion.div className={`chrome ${hidden ? "away" : ""} absolute inset-0 grid place-items-center`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <nav aria-label="Slides and zoom" className="flex items-center gap-1 rounded-2xl bg-surface px-1.5 py-1 shadow-2">
        <IconButton tip="top" icon={ChevronLeft} label="Previous slide" disabled={slide <= 1} onClick={() => goTo(slide - 1)} />
        <label className="flex items-center gap-1 text-[0.92rem] text-ink-2">
          {/* Clicking selects the old number. WebKit would drop that selection when the mouse button is released. */}
          <input key={slide} aria-label="Slide number" inputMode="numeric" className="w-10 rounded-lg bg-transparent py-1 text-right font-[560] text-ink hover:bg-surface-2 focus:bg-surface-2" defaultValue={slide}
            onFocus={(e) => e.target.select()} onMouseUp={(e) => { e.preventDefault(); e.currentTarget.select(); }} onBlur={(e) => { const n = Number(e.target.value.replace(/\D/g, "")); if (n && n !== slide) goTo(n); else e.target.value = String(slide); }}
            onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.currentTarget.value = String(slide); e.currentTarget.blur(); } }} />
          <span className="pr-1">of {total}</span>
        </label>
        <IconButton tip="top" icon={ChevronRight} label="Next slide" disabled={slide >= total} onClick={() => goTo(slide + 1)} />
        <span className="mx-1 h-5 w-px bg-line" />
        <IconButton tip="top" icon={Minus} label="Zoom out" onClick={() => setZoom(zoom / 1.2)} />
        <button type="button" data-tip="Reset zoom  0" aria-label={`Zoom ${Math.round(zoom * 100)}%, reset`} className="tip tip-top relative w-13 rounded-lg py-1 text-[0.87rem] text-ink-2 hover:bg-surface-2" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
        <IconButton tip="top" icon={Plus} label="Zoom in" onClick={() => setZoom(zoom * 1.2)} />
        <IconButton tip="top" icon={MoveHorizontal} label={fit === "width" ? "Fit whole slide" : "Fit to width"} active={fit === "width"} onClick={() => setFit(fit === "width" ? "slide" : "width")} />
        <IconButton tip="top" icon={Expand} label="Full screen" keys="F11" onClick={() => void toggleFullscreen()} />
      </nav>
    </motion.div>
  );
}
