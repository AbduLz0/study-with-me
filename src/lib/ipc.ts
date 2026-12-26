/** The only place that talks to the desktop backend. */
import { Channel, invoke } from "@tauri-apps/api/core";
import type {
  AiReply, AiRequest, Candidate, CourseSettings, DocumentInfo, ImportResult, ItemKind, KeyName, KeyStatus,
  SavedAnnotationData, SearchHit, Semester, SlideExtras, StoredChat, TextLine, Voice, VoiceProvider, AiProvider,
} from "@/lib/types";

const bytes = async (cmd: string, args: Record<string, unknown>) => new Uint8Array(await invoke<ArrayBuffer>(cmd, args));

export const ipc = {
  library: () => invoke<Semester[]>("get_library"),
  create: (kind: Exclude<ItemKind, "document">, name: string, parentId: number | null = null) => invoke<number>("create_item", { kind, parentId, name }),
  rename: (kind: ItemKind, id: number, name: string) => invoke<void>("rename_item", { kind, id, name }),
  move: (kind: ItemKind, id: number, parentId: number | null, index: number) => invoke<void>("move_item", { kind, id, parentId, index }),
  remove: (kind: ItemKind, id: number) => invoke<void>("delete_item", { kind, id }),
  updateCourse: (id: number, course: CourseSettings) => invoke<void>("update_course", { id, course }),
  setChapterComplete: (id: number, complete: boolean) => invoke<void>("set_chapter_complete", { id, complete }),

  openDocument: (id: number) => invoke<[DocumentInfo, SlideExtras]>("open_document", { id }),
  documentSize: (id: number) => invoke<number>("document_size", { id }),
  readDocument: (id: number, start: number, end: number) => bytes("read_document", { id, start, end }),
  readCover: (id: number) => bytes("read_cover", { id }),
  savePosition: (id: number, slide: number, zoom: number, fit: string) => invoke<void>("save_position", { id, slide, zoom, fit }),
  markSeen: (id: number, slide: number) => invoke<void>("mark_seen", { id, slide }),
  setBookmark: (id: number, slide: number, on: boolean) => invoke<void>("set_bookmark", { id, slide, on }),
  saveNote: (id: number | null, documentId: number, slide: number, body: string) => invoke<number>("save_note", { id, documentId, slide, body }),
  addAnnotation: (documentId: number, slide: number, author: "student" | "companion", data: SavedAnnotationData) =>
    invoke<number>("add_annotation", { documentId, slide, author, data }),
  deleteAnnotation: (id: number) => invoke<void>("delete_annotation", { id }),
  slideText: (id: number) => invoke<[number, TextLine[]][]>("get_slide_text", { id }),
  saveSlideText: (id: number, pages: [number, TextLine[]][]) => invoke<void>("save_slide_text", { id, pages }),
  search: (query: string) => invoke<SearchHit[]>("search_library", { query }),

  startSession: (documentId: number, slide: number) => invoke<number>("start_session", { documentId, slide }),
  touchSession: (id: number, seconds: number, slide: number) => invoke<void>("touch_session", { id, seconds, slide }),
  chat: (documentId: number) => invoke<StoredChat[]>("get_chat", { documentId }),
  addChat: (documentId: number, message: StoredChat) => invoke<void>("add_chat", { documentId, message }),
  clearChat: (documentId: number | null) => invoke<void>("clear_chat", { documentId }),
  saveQuiz: (documentId: number, scope: string, correct: number, total: number) => invoke<void>("save_quiz_result", { documentId, scope, correct, total }),

  settings: () => invoke<unknown>("get_settings"),
  saveSettings: (settings: unknown) => invoke<void>("save_settings", { settings }),
  dataLocation: () => invoke<string>("data_location"),
  exportData: (path: string) => invoke<void>("export_data", { path }),
  deleteAllMaterials: () => invoke<void>("delete_all_materials"),

  inspectPaths: (paths: string[]) => invoke<Candidate[]>("inspect_paths", { paths }),
  converterAvailable: () => invoke<boolean>("converter_available"),
  importFile: (a: { chapterId: number; path: string; title: string; allowDuplicate: boolean }, onStage: (s: string) => void) => {
    const stage = new Channel<string>();
    stage.onmessage = onStage;
    return invoke<ImportResult>("import_file", { ...a, stage });
  },
  finishImport: (id: number, pages: number, cover: string) => invoke<void>("finish_import", { id, pages, cover }),

  setKey: (name: KeyName, value: string) => invoke<KeyStatus>("set_key", { name, value }),
  keyStatus: (name: KeyName) => invoke<KeyStatus>("key_status", { name }),
  deleteKey: (name: KeyName) => invoke<void>("delete_key", { name }),

  aiModels: (provider: AiProvider, baseUrl: string | null) => invoke<string[]>("ai_models", { provider, baseUrl }),
  aiStream: (id: string, request: AiRequest, onText: (t: string) => void) => {
    const channel = new Channel<string>();
    channel.onmessage = onText;
    return invoke<AiReply>("ai_stream", { id, request, onText: channel });
  },
  aiCancel: (id: string) => invoke<void>("ai_cancel", { id }),
  voices: (provider: VoiceProvider) => invoke<Voice[]>("voice_list", { provider }),
  speak: (provider: VoiceProvider, voice: string, text: string) => bytes("voice_speak", { provider, voice, text }),
};
