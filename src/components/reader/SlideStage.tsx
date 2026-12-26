import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { TextLine } from "@/lib/types";
import { useCompanion } from "@/stores/companion";
import { MAX_ZOOM, MIN_ZOOM, useReader } from "@/stores/reader";
import { useSettings } from "@/stores/settings";
import { LessonInk } from "@/components/teaching/LessonInk";
import { SelectionShade, SelectLayer } from "@/components/teaching/SelectLayer";
import { HighlightLayer, Marks, SavedDrawings } from "./MarksLayer";

/** Shows one slide at the right size and keeps every overlay glued to it. */
export function SlideStage({ top, side }: { top: number; side: number }) {
  const { file, slide, zoom, fit, tool, annotations, direction, flash, goTo, setZoom } = useReader();
  const lesson = useCompanion((s) => s.lesson);
  const wheelTurns = useSettings((s) => s.settings.wheelTurnsPages);
  const stage = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const [page, setPage] = useState<{ slide: number; width: number; height: number; lines: TextLine[] } | null>(null);
  const anchor = useRef<{ fx: number; fy: number; x: number; y: number } | null>(null);
  const landAtBottom = useRef(false);

  useLayoutEffect(() => {
    const el = stage.current!;
    const measure = () => setRoom({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  useEffect(() => {
    if (!file) return;
    let live = true;
    void file.size(slide).then(async (s) => {
      if (live) setPage((p) => ({ slide, ...s, lines: p?.slide === slide ? p.lines : [] }));
      const lines = await file.lines(slide).catch((): TextLine[] => []);
      if (live) setPage({ slide, ...s, lines });
    }).catch(() => {});
    return () => { live = false; };
  }, [file, slide]);

  // Until the new slide's size is known, keep the last shape so nothing jumps.
  const ratio = page ? page.height / page.width : 9 / 16;
  const freeW = Math.max(120, room.w - side * 2), freeH = Math.max(80, room.h - top - 14);
  const base = fit === "width" ? Math.min(freeW, 1500) : Math.min(freeW, freeH / ratio);
  const width = Math.round(base * zoom), height = Math.round(width * ratio);
  const units = 1000 * ratio;

  // Keep the point under the cursor still while zooming.
  useLayoutEffect(() => {
    const a = anchor.current, el = stage.current, p = paper.current;
    anchor.current = null;
    if (!a || !el || !p) return;
    const r = p.getBoundingClientRect();
    el.scrollLeft += r.left + a.fx * r.width - a.x;
    el.scrollTop += r.top + a.fy * r.height - a.y;
  }, [width]);

  useLayoutEffect(() => {
    if (stage.current) stage.current.scrollTop = landAtBottom.current ? stage.current.scrollHeight : 0;
    landAtBottom.current = false;
  }, [slide]);

  useEffect(() => {
    const el = stage.current!;
    let total = 0, last = 0, turned = 0;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const r = paper.current?.getBoundingClientRect();
        if (r) anchor.current = { fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height, x: e.clientX, y: e.clientY };
        const dy = e.deltaMode === 1 ? e.deltaY * 20 : e.deltaY;
        return setZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, useReader.getState().zoom * Math.exp(-Math.max(-60, Math.min(60, dy)) * 0.0035))));
      }
      if (!wheelTurns || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const down = e.deltaY > 0;
      const overflow = el.scrollHeight - el.clientHeight;
      if (overflow > 4 && (down ? el.scrollTop < overflow - 2 : el.scrollTop > 2)) { total = 0; turned = e.timeStamp; return; }
      e.preventDefault();
      const quiet = e.timeStamp - last;
      last = e.timeStamp;
      if (quiet > 220) total = 0;
      const notch = e.deltaMode === 1 || Math.abs(e.deltaY) >= 90;
      // One flick of a touchpad keeps sending events; count it as one turn.
      if (e.timeStamp - turned < (notch ? 110 : 650) && quiet < 110) return;
      total += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY;
      if (Math.abs(total) < 45) return;
      total = 0;
      turned = e.timeStamp;
      landAtBottom.current = !down;
      goTo(useReader.getState().slide + (down ? 1 : -1));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [wheelTurns, goTo, setZoom]);

  const mine = annotations.filter((a) => a.slide === slide);
  const lines = page?.slide === slide ? page.lines : [];
  const selection = lesson?.slide === slide ? lesson.selection : undefined;
  const speaking = lesson && lesson.steps.length > 0;
  return (
    <div ref={stage} className={`min-h-0 flex-1 ${fit === "slide" && zoom <= 1 ? "overflow-hidden" : "overflow-auto"}`} data-testid="stage">
      <div className="grid min-h-full min-w-fit place-content-center" style={{ padding: `${top}px ${side}px 14px` }}>
        {room.w > 0 && (
          <div ref={paper} key={slide} data-testid="slide" role="img" aria-label={`Slide ${slide}${lines.length ? `: ${lines.map((l) => l.text).join(". ").slice(0, 1500)}` : ""}`} className="slide slide-turn" style={{ width, height, ["--turn" as string]: direction }}>
            <Picture slide={slide} width={width} />
            <Marks items={mine} height={units} />
            {!lesson && <SavedDrawings items={mine} height={units} lines={lines} />}
            {flash && <svg viewBox={`0 0 1000 ${units}`} aria-hidden><rect className="wash" x={flash.box[0] * 1000 - 5} y={flash.box[1] * units - 4} width={(flash.box[2] - flash.box[0]) * 1000 + 10} height={(flash.box[3] - flash.box[1]) * units + 8} rx="6" fill="var(--draw-yellow)" opacity="0.4" /></svg>}
            {selection && tool === "none" && <SelectionShade selection={selection} height={units} strong={!speaking} />}
            <LessonInk slide={slide} height={units} lines={lines} />
            {(tool === "rectangle" || tool === "ellipse") && <SelectLayer height={units} />}
            {tool === "highlight" && <HighlightLayer items={mine} height={units} lines={lines} />}
          </div>
        )}
      </div>
    </div>
  );
}

function Picture({ slide, width }: { slide: number; width: number }) {
  const file = useReader((s) => s.file);
  const holder = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useLayoutEffect(() => {
    const ready = file?.peek(slide);
    if (ready) holder.current?.replaceChildren(ready);
  }, [file, slide]);
  useEffect(() => {
    if (!file) return;
    let live = true;
    setFailed(false);
    const pixels = width * Math.min(3, window.devicePixelRatio || 1);
    // While the window is being resized the old picture stretches; a sharp one follows once it settles.
    const wait = setTimeout(() => {
      file.draw(slide, pixels).then(async (canvas) => {
        if (!live) return;
        holder.current?.replaceChildren(canvas);
        holder.current?.setAttribute("data-ready", String(slide));
        for (const n of [slide + 1, slide - 1]) if (live && n >= 1 && n <= file.pageCount) await file.draw(n, pixels).catch(() => {});
      }, () => { if (live) setFailed(true); });
    }, file.peek(slide) ? 140 : 0);
    return () => { live = false; clearTimeout(wait); };
  }, [file, slide, width]);
  return <><div ref={holder} className="picture" data-testid="picture" />{failed && <p role="alert" className="absolute inset-0 grid place-content-center p-8 text-center text-[#5f6370]">This slide couldn't be drawn. The others should still work.</p>}</>;
}
