/** Geometry for pen strokes, in a space 1000 units wide. No React in here. */
import { boxSize, center, overlap } from "@/features/annotations/geometry";
import type { Box, TextLine } from "@/lib/types";

const n = (v: number) => Math.round(v * 10) / 10;
export const scaleBox = ([a, b, c, d]: Box, h: number): Box => [a * 1000, b * h, c * 1000, d * h];

/** An ellipse that overshoots its start a little, as a hand would. */
export function loop([x0, y0, x1, y1]: Box) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const rx = Math.max(14, ((x1 - x0) / 2) * 1.12 + 4), ry = Math.max(12, ((y1 - y0) / 2) * 1.2 + 4);
  const at = (t: number) => { const drift = 1 + 0.035 * Math.sin(t * 1.7) + 0.012 * t; return `${n(cx + rx * drift * Math.cos(t))} ${n(cy + ry * drift * Math.sin(t))}`; };
  const from = -2.2, to = from + Math.PI * 2 + 0.35, count = 44;
  return `M${Array.from({ length: count + 1 }, (_, i) => at(from + ((to - from) * i) / count)).join("L")}`;
}

export const frame = ([x0, y0, x1, y1]: Box) => { const r = Math.min(9, (x1 - x0) / 4, (y1 - y0) / 4); return `M${n(x0 + r)} ${n(y0)}H${n(x1 - r)}Q${n(x1)} ${n(y0)} ${n(x1)} ${n(y0 + r)}V${n(y1 - r)}Q${n(x1)} ${n(y1)} ${n(x1 - r)} ${n(y1)}H${n(x0 + r)}Q${n(x0)} ${n(y1)} ${n(x0)} ${n(y1 - r)}V${n(y0 + r)}Q${n(x0)} ${n(y0)} ${n(x0 + r)} ${n(y0)}`; };
export const underline = ([x0, , x1, y1]: Box) => `M${n(x0)} ${n(y1 + 4)}Q${n((x0 + x1) / 2)} ${n(y1 + 9)} ${n(x1)} ${n(y1 + 3)}`;

/** Where the line from a box's middle toward a point leaves the box, plus a small gap. */
function edge(b: Box, toward: { x: number; y: number }, gap: number) {
  const c = center(b);
  const dx = toward.x - c.x, dy = toward.y - c.y;
  const len = Math.hypot(dx, dy) || 1;
  const { w, h } = boxSize(b);
  const t = Math.min(dx ? w / 2 / Math.abs(dx) : Infinity, dy ? h / 2 / Math.abs(dy) : Infinity, 1);
  return { x: c.x + dx * t + (dx / len) * gap, y: c.y + dy * t + (dy / len) * gap };
}

export function connector(from: Box, to: Box, withHead: boolean) {
  const a = edge(from, center(to), 6), b = edge(to, center(from), 8);
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const bend = withHead ? Math.min(34, len * 0.12) : 0;
  const m = { x: (a.x + b.x) / 2 - (dy / len) * bend, y: (a.y + b.y) / 2 + (dx / len) * bend };
  const angle = Math.atan2(b.y - m.y, b.x - m.x);
  const wing = (s: number) => `${n(b.x - 19 * Math.cos(angle + s))} ${n(b.y - 19 * Math.sin(angle + s))}`;
  return { line: `M${n(a.x)} ${n(a.y)}Q${n(m.x)} ${n(m.y)} ${n(b.x)} ${n(b.y)}`, head: withHead ? `M${wing(0.48)}L${n(b.x)} ${n(b.y)}L${wing(-0.48)}` : "" };
}

export const LABEL_HEIGHT = 40;
export const labelWidth = (text: string) => Math.min(620, [...text].length * 12.6 + 26);

/** Picks the side of the target where a label hides the least. */
export function placeLabel(target: Box, text: string, lines: TextLine[], height: number, taken: Box[] = []): Box {
  const w = labelWidth(text), h = LABEL_HEIGHT, gap = 12;
  const [x0, y0, x1, y1] = target;
  const midX = Math.min(Math.max((x0 + x1 - w) / 2, 6), 994 - w), midY = Math.min(Math.max((y0 + y1 - h) / 2, 6), height - h - 6);
  const spots: Box[] = ([[x1 + gap, midY], [midX, y1 + gap], [midX, y0 - gap - h], [x0 - gap - w, midY], [x0, y1 + gap], [x0, y0 - gap - h]] as const).map(([x, y]) => [x, y, x + w, y + h]);
  const cost = (s: Box) => {
    const off = Math.max(0, -s[0], s[2] - 1000) / w + Math.max(0, -s[1], s[3] - height) / h;
    const hidden = lines.reduce((sum, l) => sum + overlap(s, scaleBox(l.box, height)), 0);
    return off * 6 + hidden + 1.5 * overlap(s, target) + taken.reduce((sum, t) => sum + overlap(s, t) * 2, 0);
  };
  const best = spots.reduce((a, b) => (cost(b) < cost(a) - 0.001 ? b : a));
  const x = Math.min(Math.max(best[0], 4), 996 - w), y = Math.min(Math.max(best[1], 4), height - h - 4);
  return [x, y, x + w, y + h];
}
