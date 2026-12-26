/** Shapes shared with the backend (src-tauri/src/library.rs and friends). */
export type ItemKind = "semester" | "course" | "chapter" | "document";
export type FitMode = "slide" | "width";
export type AiProvider = "anthropic" | "openai" | "gemini" | "groq" | "deepseek" | "openrouter" | "custom";
export type VoiceProvider = "system" | "gemini" | "elevenlabs";
export type KeyName = AiProvider | "elevenlabs";

export interface CompatNote { kind: "animations" | "media" | "hidden" | "embedded" | "fonts" | "legacy"; count: number; names?: string[] }

export interface DocumentInfo {
  id: number; chapterId: number; title: string; originalName: string; kind: "pdf" | "presentation";
  pageCount: number; compat: CompatNote[]; lastSlide: number; zoom: number; fit: FitMode;
  lastOpenedAt: number | null; seen: number; studySeconds: number;
}
export interface Chapter { id: number; courseId: number; name: string; completedAt: number | null; documents: DocumentInfo[] }
export interface CourseSettings {
  name: string; color: string; examFormat: string | null; examDate: string | null; language: string | null; depth: string | null;
}
export interface Course extends CourseSettings { id: number; semesterId: number; chapters: Chapter[] }
export interface Semester { id: number; name: string; courses: Course[] }

/** x0, y0, x1, y1 as fractions of the slide, so nothing depends on zoom or window size. */
export type Box = [number, number, number, number];
export interface TextLine { text: string; box: Box }

export interface Note { id: number; slide: number; body: string; updatedAt: number }
export type SavedAnnotationData = { type: "highlight"; boxes: Box[]; color: InkColor } | { type: "drawing"; actions: TeachAction[]; caption: string };
export interface SavedAnnotation { id: number; slide: number; author: "student" | "companion"; data: SavedAnnotationData }
export interface SlideExtras { bookmarks: number[]; seen: number[]; notes: Note[]; annotations: SavedAnnotation[] }

export type InkColor = "blue" | "yellow" | "mint" | "peach" | "lavender";
export const ACTION_TYPES = ["circle", "rectangle", "underline", "highlight", "arrow", "line", "point", "label", "number", "spotlight"] as const;
export type ActionType = (typeof ACTION_TYPES)[number];
export interface TeachAction {
  type: ActionType; box: Box;
  /** Where an arrow or line ends. */
  to?: Box;
  text?: string; color: InkColor;
  /** When in the narration it appears: 0 is the start of the step, 1 the end. */
  at: number;
}
export type Basis = "slide" | "extra" | "unsure";
export interface TeachStep { speech: string; basis: Basis; actions: TeachAction[] }

export interface Selection { shape: "rectangle" | "ellipse"; box: Box }

export interface Candidate { path: string; name: string; size: number; supported: boolean }
export type ImportResult = { status: "added"; id: number } | { status: "duplicate"; id: number; title: string };
export interface KeyStatus { present: boolean; persisted: boolean; hint: string }
export interface SearchHit { documentId: number; title: string; course: string; slide: number; kind: "note" | "slide"; text: string }
export interface StoredChat { role: "user" | "assistant"; content: string; slide: number }
export interface Voice { id: string; name: string; lang: string }

export interface AiMessage { role: "user" | "assistant"; text: string; images?: string[] }
export interface AiRequest {
  provider: AiProvider; model: string; baseUrl: string | null; system: string; messages: AiMessage[]; schema: unknown; maxTokens: number;
}
export interface AiReply { text: string; inputTokens: number; outputTokens: number }
