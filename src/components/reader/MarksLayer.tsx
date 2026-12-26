import { useRef, useState, type PointerEvent } from "react";
import { highlightBoxes, tidyBox, toSlide } from "@/features/annotations/geometry";
import { inkColor } from "@/lib/colors";
import type { Box, SavedAnnotation, TextLine } from "@/lib/types";
import { highlightFrom, useReader } from "@/stores/reader";
import { Ink } from "@/components/teaching/Ink";

/** The student's own highlights. Kept apart from Nib's drawings, which are temporary unless saved. */
export function Marks({ items, height }: { items: SavedAnnotation[]; height: number }) {
  return (
    <svg className="marks" viewBox={`0 0 1000 ${height}`} aria-hidden data-testid="marks">
      {items.flatMap((a) => a.data.type !== "highlight" ? [] : a.data.boxes.map((b, i) => <rect key={`${a.id}-${i}`} x={b[0] * 1000 - 2} y={b[1] * height} width={(b[2] - b[0]) * 1000 + 4} height={(b[3] - b[1]) * height} rx="4" fill={inkColor((a.data as { color: string }).color)} opacity="0.36" />))}
    </svg>
  );
}

export function SavedDrawings({ items, height, lines }: { items: SavedAnnotation[]; height: number; lines: TextLine[] }) {
  return <>{items.map((a) => a.data.type === "drawing" && <svg key={a.id} viewBox={`0 0 1000 ${height}`} aria-hidden data-testid="saved-drawing"><Ink actions={a.data.actions} height={height} lines={lines} /></svg>)}</>;
}

/** Drag to highlight. Click an existing highlight to remove it. */
export function HighlightLayer({ items, height, lines }: { items: SavedAnnotation[]; height: number; lines: TextLine[] }) {
  const { ink, slide, annotate, removeAnnotation } = useReader();
  const [stroke, setStroke] = useState<Box | null>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  const at = (e: PointerEvent) => toSlide(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
  const preview = stroke && highlightBoxes(lines, stroke);
  return (
    <>
      {preview && <svg className="marks" viewBox={`0 0 1000 ${height}`} aria-hidden>{preview.map((b, i) => <rect key={i} x={b[0] * 1000} y={b[1] * height} width={(b[2] - b[0]) * 1000} height={(b[3] - b[1]) * height} rx="4" fill={inkColor(ink)} opacity="0.36" />)}</svg>}
      <div className="absolute inset-0 cursor-text touch-none" data-testid="highlight-layer"
        onPointerDown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); from.current = at(e); } }}
        onPointerMove={(e) => { if (from.current) { const p = at(e); setStroke(tidyBox([from.current.x, from.current.y, p.x, p.y])); } }}
        onPointerCancel={() => { from.current = null; setStroke(null); }}
        onPointerUp={(e) => {
          const p = at(e), f = from.current;
          from.current = null;
          setStroke(null);
          if (!f) return;
          if (Math.abs(p.x - f.x) < 0.008) {
            const hit = items.find((a) => a.data.type === "highlight" && a.data.boxes.some((b) => p.x >= b[0] && p.x <= b[2] && p.y >= b[1] && p.y <= b[3]));
            if (hit) void removeAnnotation(hit.id);
            return;
          }
          void annotate(slide, "student", highlightFrom(highlightBoxes(lines, tidyBox([f.x, f.y, p.x, p.y])), ink));
        }} />
    </>
  );
}
