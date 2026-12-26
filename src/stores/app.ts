/** Where the student is in the app, the library itself, and short messages. */
import { create } from "zustand";
import { friendly, type FriendlyError } from "@/lib/errors";
import { ipc } from "@/lib/ipc";
import type { Chapter, Course, DocumentInfo, Semester } from "@/lib/types";

export type SettingsSection = "general" | "study" | "companion" | "ai" | "voice" | "privacy";
export interface Toast { id: number; message: string; tone: "info" | "error" | "good"; error?: FriendlyError; retry?: () => void; undo?: () => void }

interface AppStore {
  ready: boolean;
  library: Semester[];
  semesterId: number | null;
  courseId: number | null;
  documentId: number | null;
  startSlide: number | null;
  settingsOpen: SettingsSection | null;
  setupOpen: boolean;
  importPaths: string[] | null;
  toasts: Toast[];
  consentAsk: { provider: string; answer: (ok: boolean) => void } | null;
  refresh(): Promise<void>;
  go(to: { courseId?: number | null; documentId?: number | null; slide?: number | null; semesterId?: number }): void;
  toast(message: string, tone?: Toast["tone"], extra?: Partial<Toast>): void;
  fail(e: unknown, retry?: () => void): void;
  dismiss(id: number): void;
  openSettings(section: SettingsSection | null): void;
  set(patch: Partial<AppStore>): void;
}

let nextToast = 1;

export const useApp = create<AppStore>((set, get) => ({
  ready: false, library: [], semesterId: null, courseId: null, documentId: null, startSlide: null,
  settingsOpen: null, setupOpen: false, importPaths: null, toasts: [], consentAsk: null,
  async refresh() {
    const library = await ipc.library();
    const { semesterId, courseId } = get();
    const semester = library.find((s) => s.id === semesterId) ?? library.at(-1);
    const course = semester?.courses.find((c) => c.id === courseId);
    set({ library, semesterId: semester?.id ?? null, courseId: course?.id ?? null });
  },
  go({ courseId, documentId = null, slide = null, semesterId }) {
    set((s) => ({ courseId: courseId === undefined ? s.courseId : courseId, documentId, startSlide: slide, semesterId: semesterId ?? s.semesterId }));
  },
  toast(message, tone = "info", extra = {}) {
    const same = get().toasts.find((t) => t.message === message);
    if (same) return;
    const id = nextToast++;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, message, tone, ...extra }] }));
    setTimeout(() => get().dismiss(id), tone === "error" ? 9000 : extra.undo ? 7000 : 4500);
  },
  fail(e, retry) {
    const error = friendly(e);
    if (error.code === "cancelled") return;
    get().toast(error.message, "error", { error, retry: error.recovery === "retry" ? retry : undefined });
  },
  dismiss(id) { set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })); },
  openSettings(section) { set({ settingsOpen: section }); },
  set,
}));

export interface Located { semester: Semester; course: Course; chapter: Chapter; document: DocumentInfo }

export function* allDocuments(library: Semester[]): Generator<Located> {
  for (const semester of library) for (const course of semester.courses) for (const chapter of course.chapters) for (const document of chapter.documents) yield { semester, course, chapter, document };
}
export const locate = (library: Semester[], id: number | null) => { for (const l of allDocuments(library)) if (l.document.id === id) return l; return null; };
export const courseDocuments = (c: Course) => c.chapters.flatMap((h) => h.documents);
export function courseProgress(c: Course) {
  const docs = courseDocuments(c);
  const total = docs.reduce((n, d) => n + d.pageCount, 0);
  return total ? docs.reduce((n, d) => n + Math.min(d.seen, d.pageCount), 0) / total : 0;
}
export const latest = <T extends { lastOpenedAt: number | null }>(docs: T[]) =>
  docs.reduce<T | null>((best, d) => (d.lastOpenedAt && d.lastOpenedAt > (best?.lastOpenedAt ?? 0) ? d : best), null);
