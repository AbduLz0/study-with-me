/** Picks the smallest set of material that answers the question: this slide, the selected part, and a little text either side. */
import { boxSize, pad } from "@/features/annotations/geometry";
import { toJpeg, type LectureFile } from "@/features/documents/pdf";
import type { Space } from "@/features/teaching/lesson";
import type { AiProvider, Selection, TextLine } from "@/lib/types";

/** Largest size every supported model reads without shrinking it first, so coordinates stay true. */
export function pictureSize(width: number, height: number): Space {
  const tokens = (w: number, h: number) => Math.ceil(w / 28) * Math.ceil(h / 28);
  let long = 1540;
  const at = (l: number) => (width >= height ? { width: l, height: Math.max(1, Math.round((l * height) / width)) } : { width: Math.max(1, Math.round((l * width) / height)), height: l });
  while (long > 400 && tokens(at(long).width, at(long).height) > 1560) long -= 14;
  return at(long);
}

/** Claude and GPT answer in pixels. Gemini, Qwen and services that resize the picture first do better on a 0 to 1000 grid. */
export const spaceFor = (provider: AiProvider, model: string, picture: Space): Space =>
  ["gemini", "groq", "deepseek"].includes(provider) || /gemini|gemma|qwen|deepseek/i.test(model) ? { width: 1000, height: 1000 } : picture;

export async function gather(file: LectureFile, slide: number, use: { provider: AiProvider; model: string; images: number }, selection?: Selection) {
  const size = await file.size(slide);
  const picture = pictureSize(size.width, size.height);
  const lines = await file.lines(slide).catch((): TextLine[] => []);
  const images = [toJpeg(await file.paint(slide, picture.width))];
  if (selection && use.images > 1) {
    const area = pad(selection.box, 0.015);
    const { w, h } = boxSize(area);
    const long = Math.max(w * size.width, h * size.height);
    const crop = await file.paint(slide, (w * size.width * 1000) / long, area);
    if (selection.shape === "ellipse") fadeOutsideEllipse(crop);
    images.push(toJpeg(crop));
  }
  const nearby = async (n: number) =>
    n < 1 || n > file.pageCount ? "" : (await file.lines(n).catch((): TextLine[] => [])).map((l) => l.text).join(" / ").slice(0, 500);
  return { lines, images, space: spaceFor(use.provider, use.model, picture), before: await nearby(slide - 1), after: await nearby(slide + 1) };
}

function fadeOutsideEllipse(c: HTMLCanvasElement) {
  const g = c.getContext("2d")!;
  g.fillStyle = "rgba(255,255,255,0.65)";
  g.beginPath();
  g.rect(0, 0, c.width, c.height);
  g.ellipse(c.width / 2, c.height / 2, c.width / 2, c.height / 2, 0, 0, Math.PI * 2);
  g.fill("evenodd");
}
