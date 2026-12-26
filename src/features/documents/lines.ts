import type { Box, TextLine } from "@/lib/types";

/** One run of text as PDF.js reports it, with its matrix already in page pixels. */
export interface TextPiece { text: string; matrix: number[]; width: number; eol: boolean; rtl?: boolean }

/** Joins text runs into lines. Wide gaps split a line, so table cells and columns stay separate. */
export function groupLines(pieces: TextPiece[], pageWidth: number, pageHeight: number): TextLine[] {
  interface Open { text: string; box: Box; size: number; base: number; flat: boolean }
  const out: Open[] = [];
  let cur: Open | null = null;
  let broke = true;
  for (const p of pieces) {
    const [a, b, c, d, e, f] = p.matrix as [number, number, number, number, number, number];
    const size = Math.hypot(c, d) || Math.hypot(a, b);
    if (!size) continue;
    const len = Math.hypot(a, b) || 1;
    // Corners of the run: along the writing direction and up from the baseline.
    const [ux, uy] = [a / len, b / len];
    const [vx, vy] = [c / size, d / size];
    const pts = [[0, -0.22], [p.width, -0.22], [0, 0.82], [p.width, 0.82]].map(([w, h]) => [e + ux * w! + vx * size * h!, f + uy * w! + vy * size * h!] as const);
    const box: Box = [Math.min(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1])), Math.max(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[1]))];
    const flat = Math.abs(uy) < 0.05;
    if (!p.text.trim()) {
      if (cur && p.text && !/\s$/.test(cur.text)) cur.text += " ";
      if (p.eol) broke = true;
      continue;
    }
    const gap: number = cur ? Math.max(box[0] - cur.box[2], cur.box[0] - box[2], 0) : Infinity;
    const joins: boolean = !!cur && flat && cur.flat && Math.abs(f - cur.base) < 0.35 * Math.max(size, cur.size) && gap < 1.1 * Math.max(size, cur.size) && !(broke && gap > 0.6 * size);
    if (joins && cur) {
      if (gap > 0.18 * size && !/\s$/.test(cur.text)) cur.text += " ";
      cur.text += p.text;
      cur.box = [Math.min(cur.box[0], box[0]), Math.min(cur.box[1], box[1]), Math.max(cur.box[2], box[2]), Math.max(cur.box[3], box[3])];
      cur.size = Math.max(cur.size, size);
    } else {
      cur = { text: p.text, box, size, base: f, flat };
      out.push(cur);
    }
    broke = p.eol;
  }
  const round = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 10000) / 10000;
  return out
    .map((l) => ({ text: l.text.replace(/\s+/g, " ").trim(), box: [round(l.box[0] / pageWidth), round(l.box[1] / pageHeight), round(l.box[2] / pageWidth), round(l.box[3] / pageHeight)] as Box }))
    .filter((l) => l.text && l.box[2] > l.box[0] && l.box[3] > l.box[1]);
}
