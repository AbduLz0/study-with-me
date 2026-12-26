import type { Box, TextLine } from "@/lib/types";

export const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));

/** Orders the corners and keeps the box on the slide. */
export const tidyBox = ([a, b, c, d]: Box): Box => [clamp(Math.min(a, c)), clamp(Math.min(b, d)), clamp(Math.max(a, c)), clamp(Math.max(b, d))];

export const boxSize = ([a, b, c, d]: Box) => ({ w: c - a, h: d - b });
export const center = ([a, b, c, d]: Box) => ({ x: (a + c) / 2, y: (b + d) / 2 });
export const pad = ([a, b, c, d]: Box, x: number, y = x): Box => tidyBox([a - x, b - y, c + x, d + y]);

export const union = (boxes: Box[]): Box =>
  boxes.reduce((m, b) => [Math.min(m[0], b[0]), Math.min(m[1], b[1]), Math.max(m[2], b[2]), Math.max(m[3], b[3])] as Box);

/** Share of `inner` that lies inside `outer`. */
export function overlap(inner: Box, outer: Box) {
  const w = Math.min(inner[2], outer[2]) - Math.max(inner[0], outer[0]);
  const h = Math.min(inner[3], outer[3]) - Math.max(inner[1], outer[1]);
  const { w: iw, h: ih } = boxSize(inner);
  return w <= 0 || h <= 0 || iw * ih === 0 ? 0 : (w * h) / (iw * ih);
}

export const linesIn = (lines: TextLine[], box: Box, share = 0.4) => lines.filter((l) => overlap(l.box, box) >= share);

/** Screen point to slide fraction. `rect` is the slide's box on screen at this moment. */
export const toSlide = (x: number, y: number, rect: { left: number; top: number; width: number; height: number }) =>
  ({ x: clamp((x - rect.left) / rect.width), y: clamp((y - rect.top) / rect.height) });

/** Parts of the text lines a highlighter stroke covers; the stroke itself when there is no text under it. */
export function highlightBoxes(lines: TextLine[], stroke: Box): Box[] {
  const hits = lines.filter((l) => {
    const mid = (l.box[1] + l.box[3]) / 2;
    return mid >= stroke[1] - 0.008 && mid <= stroke[3] + 0.008 && l.box[2] > stroke[0] && l.box[0] < stroke[2];
  });
  if (!hits.length) return [stroke];
  return hits.map((l) => [Math.max(l.box[0], stroke[0]), l.box[1], Math.min(l.box[2], stroke[2]), l.box[3]] as Box);
}
