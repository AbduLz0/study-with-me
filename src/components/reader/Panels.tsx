import { Bookmark, NotebookPen, Pencil, Trash2, X } from "lucide-react";
import { useDeferredValue, useEffect, useRef, useState, type ReactNode } from "react";
import { IconButton } from "@/components/ui";
import type { LectureFile } from "@/features/documents/pdf";
import type { TextLine } from "@/lib/types";
import { useApp } from "@/stores/app";
import { useReader } from "@/stores/reader";

export function PanelFrame({ title, onClose, children, actions }: { title: string; onClose: () => void; children: ReactNode; actions?: ReactNode }) {
  return <section aria-label={title} className="flex h-full flex-col"><header className="flex h-[54px] shrink-0 items-center gap-1 pr-2 pl-5"><h2 className="flex-1 text-[1.02rem]">{title}</h2>{actions}<IconButton icon={X} label="Close" keys="Esc" className="tip-end" onClick={onClose} /></header><div className="min-h-0 flex-1 overflow-y-auto">{children}</div></section>;
}
const close = () => useReader.setState({ panel: null });

export function NotesPanel() {
  const { slide, notes, bookmarks, annotations, goTo, toggleBookmark, removeAnnotation } = useReader();
  const others = [...new Set([...notes.map((n) => n.slide), ...bookmarks])].filter((s) => s !== slide).sort((a, b) => a - b);
  const drawings = annotations.filter((a) => a.slide === slide && a.author === "companion");
  return (
    <PanelFrame title="Notes" onClose={close}>
      <div className="px-5 pb-6">
        <NoteEditor key={slide} slide={slide} />
        {drawings.length > 0 && <div className="mt-6"><h3 className="mb-2 text-[0.92rem]">Kept from Nib</h3><ul className="grid gap-2">{drawings.map((d) => <li key={d.id} className="flex items-start gap-2 rounded-xl bg-accent-soft p-3 text-[0.88rem]"><Pencil size={15} className="mt-0.5 shrink-0 text-accent-strong" aria-hidden /><span className="selectable line-clamp-4 flex-1">{d.data.type === "drawing" ? d.data.caption : ""}</span><IconButton icon={Trash2} label="Remove these drawings" size={15} className="tip-end size-7" onClick={() => void removeAnnotation(d.id)} /></li>)}</ul></div>}
        <h3 className="mt-7 mb-1 text-[0.92rem]">On other slides</h3>
        {!others.length && <p className="text-[0.88rem] text-ink-3">Notes and bookmarks you add will be listed here.</p>}
        <ul className="-mx-2">{others.map((s) => (
          <li key={s} className="flex items-center rounded-xl hover:bg-surface-2">
            <button type="button" className="flex min-w-0 flex-1 items-start gap-3 rounded-xl px-2 py-2.5 text-left" onClick={() => goTo(s)}><span className="w-14 shrink-0 text-[0.86rem] font-[560] text-ink-2">Slide {s}</span><span className="line-clamp-2 text-[0.89rem]">{notes.find((n) => n.slide === s)?.body ?? <span className="text-ink-3">Bookmarked</span>}</span></button>
            {bookmarks.has(s) && <IconButton icon={Bookmark} active label="Remove bookmark" size={15} className="tip-end size-7" onClick={() => void toggleBookmark(s)} />}
          </li>))}</ul>
      </div>
    </PanelFrame>
  );
}

/** One note per slide, saved while you type. */
function NoteEditor({ slide }: { slide: number }) {
  const { notes, saveNote } = useReader();
  const first = notes.find((n) => n.slide === slide);
  const [text, setText] = useState(first?.body ?? "");
  const [state, setState] = useState<"" | "saving" | "saved" | "failed">("");
  const id = useRef<number | null>(first?.id ?? null);
  const latest = useRef(text);
  const dirty = useRef(false);
  // Saves run one after another, so quick typing can never create two notes.
  const chain = useRef<Promise<void>>(Promise.resolve());
  const flush = useRef(() => {});
  flush.current = () => {
    if (!dirty.current) return;
    dirty.current = false;
    const body = latest.current;
    chain.current = chain.current.then(async () => {
      try { id.current = (await saveNote(id.current, slide, body)) || null; setState("saved"); } catch (e) { dirty.current = true; setState("failed"); useApp.getState().fail(e); }
    });
  };
  useEffect(() => {
    if (!dirty.current) return;
    const t = setTimeout(() => flush.current(), 450);
    return () => clearTimeout(t);
  }, [text]);
  useEffect(() => () => flush.current(), []);
  return (
    <div>
      <label className="mb-2 flex items-center gap-2 text-[0.92rem] font-[560]" htmlFor="note"><NotebookPen size={15} aria-hidden />Slide {slide}<span role="status" className="ml-auto font-normal text-ink-3">{{ "": "", saving: "Saving…", saved: "Saved", failed: "Not saved" }[state]}</span></label>
      <textarea id="note" dir="auto" className="field min-h-44 resize-y leading-relaxed" placeholder="Write anything you want to remember about this slide" value={text} onChange={(e) => { setText(e.target.value); latest.current = e.target.value; dirty.current = true; setState("saving"); }} onBlur={() => flush.current()} />
    </div>
  );
}

const thumbs = new WeakMap<LectureFile, Map<number, Promise<string>>>();
function thumb(file: LectureFile, n: number) {
  let all = thumbs.get(file);
  if (!all) thumbs.set(file, (all = new Map()));
  let t = all.get(n);
  if (!t) all.set(n, (t = file.paint(n, 360).then((c) => c.toDataURL("image/jpeg", 0.75))));
  return t;
}

export function SlidesPanel() {
  const { file, slide, goTo, bookmarks, seen } = useReader();
  const list = useRef<HTMLUListElement>(null);
  const [ratio, setRatio] = useState(9 / 16);
  useEffect(() => void file?.size(1).then((s) => setRatio(s.height / s.width)), [file]);
  useEffect(() => { list.current?.children[slide - 1]?.scrollIntoView({ block: "nearest" }); }, [slide, ratio]);
  if (!file) return null;
  return (
    <PanelFrame title="All slides" onClose={close}>
      <ul ref={list} className="grid gap-3 px-5 pt-1 pb-6">
        {Array.from({ length: file.pageCount }, (_, i) => i + 1).map((n) => (
          <li key={n} className="relative [contain-intrinsic-size:auto_130px] [content-visibility:auto]">
            <button type="button" aria-label={`Slide ${n}`} aria-current={n === slide} onClick={() => goTo(n)} className={`block w-full overflow-hidden rounded-lg bg-white outline-2 -outline-offset-1 transition ${n === slide ? "outline-accent" : "outline-line hover:outline-line-strong"}`} style={{ aspectRatio: 1 / ratio }}><Thumb file={file} n={n} /></button>
            <span className="mt-1 flex items-center gap-1.5 text-[0.8rem] text-ink-3">{n}{bookmarks.has(n) && <Bookmark size={12} fill="currentColor" className="text-accent" aria-label="Bookmarked" />}{seen.has(n) && <span className="sr-only">read</span>}</span>
          </li>
        ))}
      </ul>
    </PanelFrame>
  );
}

function Thumb({ file, n }: { file: LectureFile; n: number }) {
  const holder = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState("");
  useEffect(() => {
    let live = true;
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      io.disconnect();
      thumb(file, n).then((u) => live && setUrl(u), () => {});
    }, { rootMargin: "300px" });
    io.observe(holder.current!);
    return () => { live = false; io.disconnect(); };
  }, [file, n]);
  return <span ref={holder} className="block size-full">{url && <img src={url} alt="" draggable={false} className="size-full object-contain" />}</span>;
}

export function SearchPanel() {
  const { file, goTo, set } = useReader();
  const [query, setQuery] = useState("");
  const text = useDeferredValue(query.trim().toLowerCase());
  const [hits, setHits] = useState<{ slide: number; line: TextLine }[]>([]);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!file || text.length < 2) return setHits([]);
    let live = true;
    setDone(false);
    void (async () => {
      const found: { slide: number; line: TextLine }[] = [];
      for (let n = 1; n <= file.pageCount && live && found.length < 200; n++) {
        for (const line of await file.lines(n).catch((): TextLine[] => [])) if (line.text.toLowerCase().includes(text)) found.push({ slide: n, line });
        if (live && n % 25 === 0) setHits([...found]);
      }
      if (live) { setHits(found); setDone(true); }
    })();
    return () => { live = false; };
  }, [file, text]);
  return (
    <PanelFrame title="Find in this lecture" onClose={() => { set({ panel: null, flash: null }); }}>
      <div className="px-5 pb-6">
        <input autoFocus type="search" className="field" aria-label="Find in this lecture" placeholder="A word or phrase" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && hits[0]) { goTo(hits[0].slide); set({ flash: hits[0].line }); } }} />
        {text.length > 1 && done && <p role="status" className="mt-3 text-[0.87rem] text-ink-3">{hits.length ? `${hits.length} found` : "Nothing found. Slides that are only pictures can't be searched."}</p>}
        <ul className="-mx-2 mt-2">{hits.map((h, i) => <li key={i}><button type="button" className="flex w-full gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-surface-2" onClick={() => { goTo(h.slide); set({ flash: h.line }); }}><span className="w-14 shrink-0 text-[0.86rem] font-[560] text-ink-2">Slide {h.slide}</span><span className="line-clamp-2 text-[0.89rem]">{h.line.text}</span></button></li>)}</ul>
      </div>
    </PanelFrame>
  );
}
