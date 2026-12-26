/** The open lecture: position, view, tools, notes and marks. Every change is saved as it happens. */
import { create } from "zustand";
import { LectureFile } from "@/features/documents/pdf";
import { ipc } from "@/lib/ipc";
import type { Box, DocumentInfo, FitMode, InkColor, Note, SavedAnnotation, SavedAnnotationData, TextLine } from "@/lib/types";
import { useApp } from "./app";
import { getSettings } from "./settings";

export type Panel = "notes" | "slides" | "search" | null;
export type Tool = "none" | "rectangle" | "ellipse" | "highlight";

interface ReaderStore {
  doc: DocumentInfo | null;
  file: LectureFile | null;
  error: unknown;
  slide: number;
  direction: 1 | -1;
  zoom: number;
  fit: FitMode;
  panel: Panel;
  tool: Tool;
  ink: InkColor;
  focusMode: boolean;
  flash: TextLine | null;
  bookmarks: Set<number>;
  seen: Set<number>;
  notes: Note[];
  annotations: SavedAnnotation[];
  open(id: number, slide?: number | null): Promise<void>;
  close(): Promise<void>;
  goTo(slide: number): void;
  setZoom(zoom: number): void;
  setFit(fit: FitMode): void;
  set(patch: Partial<ReaderStore>): void;
  toggleBookmark(slide?: number): Promise<void>;
  saveNote(id: number | null, slide: number, body: string): Promise<number>;
  annotate(slide: number, author: "student" | "companion", data: SavedAnnotationData): Promise<void>;
  removeAnnotation(id: number): Promise<void>;
  markSeen(slide: number): void;
  savePosition(): Promise<void>;
}

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 5;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let opening = 0;

const blank = {
  doc: null, file: null, error: null, slide: 1, direction: 1 as const, zoom: 1, fit: "slide" as FitMode, panel: null, tool: "none" as Tool,
  focusMode: false, flash: null, bookmarks: new Set<number>(), seen: new Set<number>(), notes: [], annotations: [],
};

export const useReader = create<ReaderStore>((set, get) => {
  const saveSoon = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void get().savePosition(), 300);
  };
  return {
    ...blank, ink: "yellow",
    async open(id, startSlide) {
      const turn = ++opening;
      await get().file?.close();
      set({ ...blank });
      try {
        const [[doc, extras], file] = await Promise.all([ipc.openDocument(id), LectureFile.open(id)]);
        await file.loadSavedText().catch(() => {});
        if (turn !== opening) return void file.close();
        const slide = Math.min(Math.max(1, startSlide ?? doc.lastSlide), file.pageCount);
        const first = doc.seen === 0 && doc.lastSlide === 1;
        set({
          doc, file, slide, zoom: doc.zoom, fit: first ? getSettings().fit : doc.fit, bookmarks: new Set(extras.bookmarks), seen: new Set(extras.seen),
          notes: extras.notes, annotations: extras.annotations.filter((a) => a.data && "type" in a.data),
        });
        setTimeout(() => void file.indexText(), 1500);
      } catch (error) {
        if (turn === opening) set({ error });
      }
    },
    async close() {
      opening++;
      await get().savePosition();
      const { file } = get();
      set({ ...blank });
      await file?.close();
    },
    goTo(slide) {
      const { file, slide: from } = get();
      const to = Math.min(Math.max(1, Math.round(slide)), file?.pageCount ?? 1);
      if (!file || to === from) return;
      set({ slide: to, direction: to > from ? 1 : -1, tool: get().tool === "highlight" ? "highlight" : "none", flash: null });
      saveSoon();
    },
    setZoom(zoom) { set({ zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom)) }); saveSoon(); },
    setFit(fit) { set({ fit, zoom: 1 }); saveSoon(); },
    set,
    async toggleBookmark(slide = get().slide) {
      const { doc, bookmarks } = get();
      if (!doc) return;
      const next = new Set(bookmarks);
      const on = !next.delete(slide);
      if (on) next.add(slide);
      set({ bookmarks: next });
      try { await ipc.setBookmark(doc.id, slide, on); } catch (e) { set({ bookmarks }); useApp.getState().fail(e); }
    },
    async saveNote(id, slide, body) {
      const { doc } = get();
      if (!doc) return 0;
      const saved = await ipc.saveNote(id, doc.id, slide, body);
      set((s) => {
        const rest = s.notes.filter((n) => n.id !== id);
        const old = s.notes.findIndex((n) => n.id === id);
        if (!saved) return { notes: rest };
        const note = { id: saved, slide, body, updatedAt: Date.now() / 1000 };
        return { notes: old >= 0 ? s.notes.with(old, note) : [...rest, note] };
      });
      return saved;
    },
    async annotate(slide, author, data) {
      const { doc } = get();
      if (!doc) return;
      try {
        const id = await ipc.addAnnotation(doc.id, slide, author, data);
        set((s) => ({ annotations: [...s.annotations, { id, slide, author, data }] }));
      } catch (e) { useApp.getState().fail(e); }
    },
    async removeAnnotation(id) {
      const { annotations } = get();
      set({ annotations: annotations.filter((a) => a.id !== id) });
      try { await ipc.deleteAnnotation(id); } catch (e) { set({ annotations }); useApp.getState().fail(e); }
    },
    markSeen(slide) {
      const { doc, seen } = get();
      if (!doc || seen.has(slide)) return;
      set({ seen: new Set(seen).add(slide) });
      void ipc.markSeen(doc.id, slide).catch(() => {});
    },
    async savePosition() {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = null;
      const { doc, slide, zoom, fit, file } = get();
      if (doc && file) await ipc.savePosition(doc.id, slide, zoom, fit).catch(() => {});
    },
  };
});

export const highlightFrom = (boxes: Box[], color: InkColor): SavedAnnotationData => ({ type: "highlight", boxes, color });
