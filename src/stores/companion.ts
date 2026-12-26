/** What Nib is doing right now: menu, lesson, conversation, quiz and mood. */
import { create } from "zustand";
import { chat, teach, type ChatReply, type ChatTurn } from "@/features/ai/service";
import type { LectureFile } from "@/features/documents/pdf";
import { LessonPlayer, type PlayerState, type Speaker } from "@/features/teaching/player";
import { silentSpeaker, VoiceSpeaker } from "@/features/voice/speakers";
import { friendly, type FriendlyError } from "@/lib/errors";
import { ipc } from "@/lib/ipc";
import type { Selection, TeachStep } from "@/lib/types";
import { useApp } from "./app";
import { useReader } from "./reader";
import { getSettings, useSettings } from "./settings";

export type Mood = "idle" | "listening" | "thinking" | "speaking" | "explaining" | "happy" | "curious" | "resting" | "celebrating";
export interface Lesson {
  slide: number; selection?: Selection; steps: TeachStep[]; ask: string; loading: boolean; player: PlayerState;
  error: FriendlyError | null; kept: boolean; source: "region" | "slide" | "chat";
}
export interface ChatItem extends ChatTurn { id: number; reply?: ChatReply; pending?: boolean; error?: FriendlyError }
export interface Bubble { text: string; actions?: { label: string; run(): void }[]; sticky?: boolean }

interface CompanionStore {
  menuOpen: boolean;
  chatOpen: boolean;
  chatWide: boolean;
  quiz: { scope: "slide" | "chapter" | "range" } | null;
  lesson: Lesson | null;
  items: ChatItem[];
  bubble: Bubble | null;
  flashMood: Mood | null;
  resting: boolean;
  set(patch: Partial<CompanionStore>): void;
  say(bubble: Bubble | null, ms?: number): void;
  feel(mood: Mood, ms?: number): void;
  explain(selection?: Selection): Promise<void>;
  show(steps: TeachStep[], slide: number): void;
  control(action: "pause" | "resume" | "next" | "previous" | "repeat"): void;
  stopLesson(): void;
  keepDrawings(): Promise<void>;
  setMuted(muted: boolean): void;
  /** Says yes to the question Nib ended the lesson with. */
  acceptOffer(): void;
  send(message: string): Promise<void>;
  loadChat(documentId: number): Promise<void>;
  clearChat(): Promise<void>;
  reset(): void;
}

let player: LessonPlayer | null = null;
let voice: VoiceSpeaker | null = null;
let lessonAbort: AbortController | null = null;
let chatAbort: AbortController | null = null;
let bubbleTimer: ReturnType<typeof setTimeout> | null = null;
let moodTimer: ReturnType<typeof setTimeout> | null = null;
let nextItem = 1;

function makeSpeaker(): Speaker {
  voice?.dispose();
  voice = null;
  const { voice: v } = getSettings();
  if (!v.enabled) return silentSpeaker;
  voice = new VoiceSpeaker(v.provider, v.voices[v.provider] ?? "", v.volume, (e) => useApp.getState().fail(e));
  return voice;
}

export const useCompanion = create<CompanionStore>((set, get) => {
  const patchLesson = (p: Partial<Lesson>) => set((s) => (s.lesson ? { lesson: { ...s.lesson, ...p } } : {}));

  function begin(slide: number, source: Lesson["source"], selection?: Selection) {
    get().stopLesson();
    const { companion, voice: v } = getSettings();
    const made = new LessonPlayer(makeSpeaker(), { rate: v.speed, autoAdvance: companion.autoAdvance }, (state) => { if (player === made) patchLesson({ player: state }); });
    player = made;
    set({
      menuOpen: false, bubble: null, resting: false, chatOpen: source === "chat" ? get().chatOpen : false,
      lesson: { slide, selection, source, steps: [], ask: "", loading: true, player: made.state, error: null, kept: false },
    });
    return made;
  }
  const push = (p: LessonPlayer, step: TeachStep) => {
    if (player !== p) return;
    set((s) => (s.lesson ? { lesson: { ...s.lesson, steps: [...s.lesson.steps, step] } } : {}));
    p.add(step);
  };

  return {
    menuOpen: false, chatOpen: false, chatWide: false, quiz: null, lesson: null, items: [], bubble: null, flashMood: null, resting: false,
    set,
    say(bubble, ms = 6000) {
      if (bubbleTimer) clearTimeout(bubbleTimer);
      set({ bubble });
      if (bubble && !bubble.sticky) bubbleTimer = setTimeout(() => set({ bubble: null }), ms);
    },
    feel(mood, ms = 1800) {
      if (moodTimer) clearTimeout(moodTimer);
      set({ flashMood: mood });
      moodTimer = setTimeout(() => set({ flashMood: null }), ms);
    },
    async explain(selection) {
      const { file, slide } = useReader.getState();
      if (!file) return;
      const p = begin(slide, selection ? "region" : "slide", selection);
      const abort = (lessonAbort = new AbortController());
      try {
        const { ask } = await teach({ file, slide, selection, signal: abort.signal, onStep: (s) => push(p, s) });
        if (player !== p) return;
        patchLesson({ ask, loading: false });
        p.finish();
      } catch (e) {
        if (player !== p) return;
        const error = friendly(e);
        const had = get().lesson?.steps.length ?? 0;
        if (error.code === "cancelled") return get().stopLesson();
        if (error.code === "key_missing") { get().stopLesson(); return useApp.getState().set({ setupOpen: true }); }
        if (error.code === "consent") { get().stopLesson(); return get().say({ text: error.message }); }
        patchLesson({ loading: false, error });
        // Whatever already arrived is still worth watching.
        if (had) p.finish(); else p.stop();
      }
    },
    show(steps, slide) {
      if (!steps.length) return;
      if (useReader.getState().slide !== slide) useReader.getState().goTo(slide);
      const p = begin(slide, "chat");
      patchLesson({ loading: false });
      steps.forEach((s) => push(p, s));
      p.finish();
    },
    control(action) { player?.[action](); },
    stopLesson() {
      lessonAbort?.abort();
      lessonAbort = null;
      player?.stop();
      player = null;
      voice?.dispose();
      voice = null;
      set({ lesson: null });
    },
    async keepDrawings() {
      const { lesson } = get();
      if (!lesson || lesson.kept) return;
      const steps = lesson.steps.filter((s) => s.actions.some((a) => a.type !== "spotlight" && a.type !== "point"));
      if (!steps.length) return;
      patchLesson({ kept: true });
      await useReader.getState().annotate(lesson.slide, "companion", {
        type: "drawing", caption: lesson.steps.map((s) => s.speech).join(" "),
        actions: steps.flatMap((s) => s.actions.filter((a) => a.type !== "spotlight" && a.type !== "point")),
      });
      useApp.getState().toast("Drawings kept on this slide.", "good");
    },
    setMuted(muted) { useSettings.getState().setIn("voice", { enabled: !muted }); player?.setSpeaker(makeSpeaker()); },
    acceptOffer() {
      const { lesson } = get();
      if (!lesson?.ask) return;
      set((s) => ({ chatOpen: true, items: [...s.items, { id: nextItem++, role: "assistant", content: lesson.ask, slide: lesson.slide }] }));
      patchLesson({ ask: "" });
      void get().send("Yes, please.");
    },
    async send(message) {
      const { file, slide, doc } = useReader.getState();
      const text = message.trim();
      if (!file || !doc || !text) return;
      if (player && get().lesson?.player.status === "playing") player.pause();
      chatAbort?.abort();
      const abort = (chatAbort = new AbortController());
      const history = get().items.filter((i) => !i.pending && !i.error).map(({ role, content, slide }) => ({ role, content, slide }));
      const mine: ChatItem = { id: nextItem++, role: "user", content: text, slide };
      const answer: ChatItem = { id: nextItem++, role: "assistant", content: "", slide, pending: true };
      set((s) => ({ items: [...s.items.filter((i) => !i.pending), mine, answer] }));
      const update = (p: Partial<ChatItem>) => set((s) => ({ items: s.items.map((i) => (i.id === answer.id ? { ...i, ...p } : i)) }));
      const selection = get().lesson?.slide === slide ? get().lesson?.selection : undefined;
      try {
        const reply = await chat({ file: file as LectureFile, slide, history, message: text, selection, signal: abort.signal, onText: (t) => update({ content: t }) });
        update({ content: reply.reply, reply, pending: false });
        if (getSettings().companion.saveChat) {
          await ipc.addChat(doc.id, { role: "user", content: text, slide });
          await ipc.addChat(doc.id, { role: "assistant", content: reply.reply, slide });
        }
      } catch (e) {
        const error = friendly(e);
        if (error.code === "cancelled") return set((s) => ({ items: s.items.filter((i) => i.id !== answer.id) }));
        update({ pending: false, error });
      }
    },
    async loadChat(documentId) {
      set({ items: [] });
      if (!getSettings().companion.saveChat) return;
      const saved = await ipc.chat(documentId).catch(() => []);
      set({ items: saved.map((m) => ({ ...m, id: nextItem++ })) });
    },
    async clearChat() {
      chatAbort?.abort();
      set({ items: [] });
      const { doc } = useReader.getState();
      if (doc) await ipc.clearChat(doc.id).catch((e) => useApp.getState().fail(e));
    },
    reset() {
      get().stopLesson();
      chatAbort?.abort();
      set({ menuOpen: false, chatOpen: false, quiz: null, items: [], bubble: null });
    },
  };
});

// Settings changed mid-lesson apply at once.
useSettings.subscribe((now, before) => {
  const a = now.settings, b = before.settings;
  if (a.voice.speed !== b.voice.speed) player?.setRate(a.voice.speed);
  if (a.voice.volume !== b.voice.volume) voice?.setVolume(a.voice.volume);
  if (a.companion.autoAdvance !== b.companion.autoAdvance) player?.setAutoAdvance(a.companion.autoAdvance);
});

/** Nib's expression, worked out from what is going on. */
export function currentMood(s: CompanionStore, tool: string): Mood {
  if (s.flashMood) return s.flashMood;
  if (s.lesson) {
    if (s.lesson.error && !s.lesson.steps.length) return "curious";
    if (s.lesson.player.status === "waiting") return "thinking";
    if (s.lesson.player.status === "playing") return getSettings().voice.enabled ? "speaking" : "explaining";
    if (s.lesson.player.status === "finished") return "happy";
    return "listening";
  }
  if (s.items.some((i) => i.pending)) return "thinking";
  if (tool === "rectangle" || tool === "ellipse" || s.menuOpen) return "curious";
  if (s.chatOpen) return "listening";
  return s.resting ? "resting" : "idle";
}
