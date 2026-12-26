import { Circle, Square, X } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { IconButton } from "@/components/ui";
import { boxSize, tidyBox, toSlide } from "@/features/annotations/geometry";
import type { Box, Selection } from "@/lib/types";
import { useCompanion } from "@/stores/companion";
import { useReader } from "@/stores/reader";

const START: Box = [0.3, 0.3, 0.7, 0.6];

/** Dims everything except the selected part of the slide. */
export function SelectionShade({ selection, height, strong }: { selection: Selection; height: number; strong?: boolean }) {
  const [x0, y0, x1, y1] = selection.box;
  const x = x0 * 1000, y = y0 * height, w = (x1 - x0) * 1000, h = (y1 - y0) * height;
  const hole = selection.shape === "ellipse" ? `M${x} ${y + h / 2}a${w / 2} ${h / 2} 0 1 0 ${w} 0a${w / 2} ${h / 2} 0 1 0 ${-w} 0Z` : `M${x} ${y}h${w}v${h}h${-w}Z`;
  return (
    <svg viewBox={`0 0 1000 ${height}`} aria-hidden data-testid="selection-shade">
      <path d={`M0 0H1000V${height}H0Z${hole}`} fillRule="evenodd" fill="#30333c" opacity={strong ? 0.26 : 0.05} style={{ transition: "opacity 300ms" }} />
      <path d={hole} fill="none" stroke="var(--accent)" strokeWidth="3" strokeDasharray={strong ? undefined : "9 7"} />
    </svg>
  );
}

/** Lets the student mark the part they want explained, by dragging or with the arrow keys. */
export function SelectLayer({ height }: { height: number }) {
  const { tool, set } = useReader();
  const [box, setBox] = useState<Box | null>(null);
  const [hint, setHint] = useState("");
  const from = useRef<{ x: number; y: number } | null>(null);
  const layer = useRef<HTMLDivElement>(null);
  const shape = tool === "ellipse" ? "ellipse" : "rectangle";
  useEffect(() => layer.current?.focus({ preventScroll: true }), []);

  const at = (e: PointerEvent) => toSlide(e.clientX, e.clientY, layer.current!.getBoundingClientRect());
  const finish = (b: Box) => {
    const { w, h } = boxSize(b);
    if (w < 0.015 || h < 0.015) { setBox(null); return setHint("That was tiny. Drag across a bigger area."); }
    set({ tool: "none" });
    void useCompanion.getState().explain({ shape, box: b });
  };
  return (
    <>
      {box ? <SelectionShade selection={{ shape, box }} height={height} strong /> : <div className="pointer-events-none absolute inset-0 bg-[#30333c]/15" style={{ animation: "appear 200ms" }} />}
      <div ref={layer} tabIndex={0} role="application" data-testid="select-layer" className="absolute inset-0 cursor-crosshair touch-none outline-none"
        aria-label="Choose an area to explain. Drag, or use the arrow keys to move, Shift with arrows to resize, and Enter to confirm."
        onPointerDown={(e) => { if (e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); from.current = at(e); setBox(null); setHint(""); }}
        onPointerMove={(e) => { if (from.current) { const p = at(e); setBox(tidyBox([from.current.x, from.current.y, p.x, p.y])); } }}
        onPointerUp={(e) => { const f = from.current; from.current = null; if (f) { const p = at(e); finish(tidyBox([f.x, f.y, p.x, p.y])); } }}
        onPointerCancel={() => { from.current = null; setBox(null); }}
        onKeyDown={(e) => {
          const d = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key];
          if (d) {
            e.preventDefault(); e.stopPropagation();
            const [a, b, c, f] = box ?? START;
            const [dx, dy] = d as [number, number];
            setBox(!box ? START : tidyBox(e.shiftKey ? [a, b, Math.max(a + 0.04, c + dx), Math.max(b + 0.04, f + dy)] : [a + dx, b + dy, c + dx, f + dy]));
          } else if (e.key === "Enter" && box) { e.preventDefault(); e.stopPropagation(); finish(box); }
        }} />
      {createPortal(
        <div className="rise fixed top-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-line bg-surface py-1.5 pr-1.5 pl-4 shadow-3">
          <span role="status" className="mr-2 text-[0.93rem]">{hint || "Drag around the part you want explained"}</span>
          <IconButton icon={Square} label="Rectangle" active={shape === "rectangle"} onClick={() => set({ tool: "rectangle" })} />
          <IconButton icon={Circle} label="Circle" active={shape === "ellipse"} onClick={() => set({ tool: "ellipse" })} />
          <IconButton icon={X} label="Cancel" keys="Esc" onClick={() => set({ tool: "none" })} />
        </div>, document.body)}
    </>
  );
}
