/** Opening, drawing and reading lecture PDFs. No React in here. */
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { appError } from "@/lib/errors";
import { ipc } from "@/lib/ipc";
import type { Box, TextLine } from "@/lib/types";
import { groupLines, type TextPiece } from "./lines";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const CHUNK = 512 * 1024;
const MAX_PIXELS = 14_000_000;
const CACHE_PIXELS = 60_000_000;

interface Drawn { canvas: HTMLCanvasElement; width: number }

export class LectureFile {
  private pages = new Map<number, Promise<PDFPageProxy>>();
  private drawn = new Map<number, Drawn>();
  private drawing = new Map<string, Promise<HTMLCanvasElement>>();
  private text = new Map<number, TextLine[]>();
  private unsaved: [number, TextLine[]][] = [];
  private closed = false;

  private constructor(readonly id: number, private pdf: PDFDocumentProxy) {}

  static async open(id: number): Promise<LectureFile> {
    const size = await ipc.documentSize(id);
    let failRead: (e: unknown) => void = () => {};
    const readFailed = new Promise<never>((_, reject) => (failRead = reject));
    readFailed.catch(() => {});
    // Only the parts of the file that a slide needs are read from disk.
    class Transport extends pdfjs.PDFDataRangeTransport {
      requestDataRange(begin: number, end: number) {
        ipc.readDocument(id, begin, end).then((b) => this.onDataRange(begin, b), failRead);
      }
    }
    const task = pdfjs.getDocument({
      range: new Transport(size, null), rangeChunkSize: CHUNK, disableAutoFetch: true, disableStream: true,
      cMapUrl: "/pdfjs/cmaps/", cMapPacked: true, standardFontDataUrl: "/pdfjs/standard_fonts/",
      wasmUrl: "/pdfjs/wasm/", iccUrl: "/pdfjs/iccs/", useWorkerFetch: false, enableXfa: false, verbosity: 0,
    });
    try {
      const pdf = await Promise.race([task.promise, readFailed]);
      return new LectureFile(id, pdf);
    } catch (e) {
      void task.destroy();
      const name = e instanceof Error ? e.name : "";
      throw name === "PasswordException" ? appError("password") : e && typeof e === "object" && "code" in e && typeof e.code === "string" ? e : appError("damaged", String(e));
    }
  }

  get pageCount() { return this.pdf.numPages; }

  private page(n: number) {
    let p = this.pages.get(n);
    if (!p) this.pages.set(n, (p = this.pdf.getPage(n)));
    return p;
  }

  async size(n: number) {
    const v = (await this.page(n)).getViewport({ scale: 1 });
    return { width: v.width, height: v.height };
  }

  /** The best picture already in memory, for showing something at once while a sharp one is drawn. */
  peek(n: number) { return this.drawn.get(n)?.canvas; }

  /** Draws a slide `width` device pixels wide. Reuses the last drawing when it is at least that sharp. */
  async draw(n: number, width: number): Promise<HTMLCanvasElement> {
    const { width: w, height: h } = await this.size(n);
    const target = Math.round(Math.min(width, Math.sqrt((MAX_PIXELS * w) / h)));
    const have = this.drawn.get(n);
    if (have && have.width >= target && have.width <= target * 1.6) {
      this.drawn.delete(n);
      this.drawn.set(n, have);
      return have.canvas;
    }
    const key = `${n}@${target}`;
    let job = this.drawing.get(key);
    if (!job) {
      job = this.paint(n, target).then((canvas) => {
        this.drawn.delete(n);
        this.drawn.set(n, { canvas, width: target });
        this.trim();
        return canvas;
      }).finally(() => this.drawing.delete(key));
      this.drawing.set(key, job);
    }
    return job;
  }

  /** A one-off picture that is not cached, for thumbnails and for the AI. */
  async paint(n: number, width: number, area?: Box): Promise<HTMLCanvasElement> {
    const page = await this.page(n);
    const base = page.getViewport({ scale: 1 });
    const [x0, y0, x1, y1] = area ?? [0, 0, 1, 1];
    const scale = width / (base.width * (x1 - x0));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(viewport.width * (x1 - x0)));
    canvas.height = Math.max(1, Math.round(viewport.height * (y1 - y0)));
    await page.render({ canvas, viewport, transform: [1, 0, 0, 1, -x0 * viewport.width, -y0 * viewport.height] }).promise;
    return canvas;
  }

  private trim() {
    let total = [...this.drawn.values()].reduce((s, d) => s + d.canvas.width * d.canvas.height, 0);
    for (const [n, d] of this.drawn) {
      if (total <= CACHE_PIXELS || this.drawn.size <= 3) break;
      total -= d.canvas.width * d.canvas.height;
      this.drawn.delete(n);
    }
  }

  async loadSavedText() {
    for (const [n, lines] of await ipc.slideText(this.id)) this.text.set(n, lines);
  }

  async lines(n: number): Promise<TextLine[]> {
    const known = this.text.get(n);
    if (known) return known;
    const page = await this.page(n);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const pieces: TextPiece[] = [];
    for (const item of content.items) {
      if (!("str" in item) || !item.str) continue;
      const t = pdfjs.Util.transform(viewport.transform, item.transform) as number[];
      pieces.push({ text: item.str, matrix: t, width: item.width, eol: item.hasEOL, rtl: item.dir === "rtl" });
    }
    const lines = groupLines(pieces, viewport.width, viewport.height);
    this.text.set(n, lines);
    this.unsaved.push([n, lines]);
    return lines;
  }

  /** Reads the text of every slide a little at a time, so search works without slowing anything down. */
  async indexText() {
    for (let n = 1; n <= this.pageCount && !this.closed; n++) {
      if (this.text.has(n)) continue;
      await this.lines(n).catch(() => []);
      if (this.unsaved.length >= 20) await this.flushText();
      await new Promise((r) => setTimeout(r, 40));
    }
    await this.flushText();
  }

  private async flushText() {
    const pages = this.unsaved.splice(0);
    if (pages.length) await ipc.saveSlideText(this.id, pages).catch(() => {});
  }

  async close() {
    this.closed = true;
    await this.flushText();
    this.drawn.clear();
    await this.pdf.loadingTask.destroy();
  }
}

export function toJpeg(canvas: HTMLCanvasElement, quality = 0.86): string {
  // JPEG has no transparency, so put white behind the slide first.
  const c = document.createElement("canvas");
  c.width = canvas.width;
  c.height = canvas.height;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(canvas, 0, 0);
  return c.toDataURL("image/jpeg", quality).split(",")[1]!;
}
