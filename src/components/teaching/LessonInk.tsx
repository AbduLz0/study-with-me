import { useCompanion } from "@/stores/companion";
import type { TextLine } from "@/lib/types";
import { Ink } from "./Ink";

/** Drawings for the step being explained, with the previous step's left faintly behind for context. */
export function LessonInk({ slide, height, lines }: { slide: number; height: number; lines: TextLine[] }) {
  const lesson = useCompanion((s) => s.lesson);
  if (!lesson || lesson.slide !== slide) return null;
  const { index, shown } = lesson.player;
  const now = lesson.steps[index];
  const before = lesson.steps[index - 1]?.actions.filter((a) => a.type !== "spotlight" && a.type !== "point" && a.type !== "label") ?? [];
  return (
    <svg viewBox={`0 0 1000 ${height}`} data-testid="lesson-ink" aria-hidden>
      {before.length > 0 && <g key={`old${index}`} className="ink-old"><Ink actions={before} height={height} lines={lines} /></g>}
      {now && <g key={index}><Ink actions={now.actions.slice(0, shown)} height={height} lines={lines} /></g>}
    </svg>
  );
}
