import { getCurrentWindow } from "@tauri-apps/api/window";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Nib } from "@/components/companion/Nib";
import { CompanionLayer } from "@/components/companion/CompanionLayer";
import { ChatPanel } from "@/components/companion/ChatPanel";
import { LessonDock } from "@/components/teaching/LessonDock";
import { QuizPanel } from "@/components/quiz/QuizPanel";
import { Button } from "@/components/ui";
import { beginSession, endSession } from "@/features/sessions/session";
import { friendly } from "@/lib/errors";
import { ipc } from "@/lib/ipc";
import { locate, useApp } from "@/stores/app";
import { useCompanion } from "@/stores/companion";
import { useReader } from "@/stores/reader";
import { getSettings, useSettings } from "@/stores/settings";
import { PageBar, TopBar } from "./Bars";
import { NotesPanel, SearchPanel, SlidesPanel } from "./Panels";
import { SlideStage } from "./SlideStage";
import { useReaderKeys } from "./useReaderKeys";

export const DOCK_HEIGHT = 158;
const STRIP = 78;
const spring = { type: "spring", stiffness: 340, damping: 36 } as const;

export function ReaderPage({ id }: { id: number }) {
  const { doc, file, error, focusMode, panel, slide, tool } = useReader();
  const lesson = useCompanion((s) => s.lesson);
  const { quiz, chatOpen, chatWide } = useCompanion();
  const hideControls = useSettings((s) => s.settings.hideControls);
  const [away, setAway] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useReaderKeys();

  useEffect(() => {
    const { startSlide } = useApp.getState();
    void useReader.getState().open(id, startSlide).then(async () => {
      const { doc, slide } = useReader.getState();
      if (doc?.id !== id) return;
      const c = useCompanion.getState();
      void c.loadChat(id);
      const chatty = getSettings().companion.proactive === "few";
      if (chatty && !startSlide && doc.seen > 0 && slide > 1) c.say({ text: `Welcome back! We left off at slide ${slide}.` }, 4500);
      await beginSession(id, {
        onIdle: (resting) => useCompanion.setState({ resting }),
        onLongStretch: () => { if (getSettings().companion.proactive === "few" && !useCompanion.getState().lesson) c.say({ text: "That's 50 minutes. A short break is fair, if you want one." }, 9000); },
      }).catch(() => {});
    });
    return () => {
      useCompanion.getState().reset();
      void getCurrentWindow().setFullscreen(false).catch(() => {});
      void endSession().then(() => useReader.getState().close()).then(() => useApp.getState().refresh()).catch(() => {});
    };
  }, [id]);

  // A slide counts as read after a moment on it, not when flicking past.
  useEffect(() => {
    if (!file || !doc) return;
    const t = setTimeout(() => {
      useReader.getState().markSeen(slide);
      if (slide === file.pageCount) void celebrateChapter(doc.id);
    }, 1500);
    return () => clearTimeout(t);
  }, [file, doc, slide]);

  useEffect(() => {
    const l = useCompanion.getState().lesson;
    if (l && l.slide !== slide) useCompanion.getState().control("pause");
  }, [slide]);

  const wake = useCallback(() => {
    setAway(false);
    clearTimeout(timer.current);
    if (hideControls) timer.current = setTimeout(() => setAway(true), 2800);
  }, [hideControls]);
  useEffect(() => { wake(); return () => clearTimeout(timer.current); }, [wake]);

  if (error) {
    const f = friendly(error);
    return (
      <main className="grid h-full place-content-center justify-items-center gap-4 p-8 text-center">
        <div className="size-28"><Nib mood="curious" /></div><h1 className="text-xl">This lecture won't open</h1><p role="alert" className="max-w-md text-ink-2">{f.message}</p>
        <Button tone="primary" onClick={() => useApp.getState().go({ documentId: null })}>Back to my courses</Button>
      </main>
    );
  }
  const side = quiz ? "quiz" : chatOpen && chatWide ? "chat" : panel;
  const sideWidth = side === "slides" ? 232 : 372;
  const footer = lesson ? DOCK_HEIGHT : focusMode ? 14 : STRIP;
  const hidden = focusMode || (away && tool === "none" && !side);
  return (
    <main className="flex h-full overflow-hidden" onPointerMove={wake} onPointerDown={wake} data-testid="reader">
      <AnimatePresence initial={false}>
        {side === "slides" && <motion.div key="slides" className="overflow-hidden border-r border-line bg-surface" initial={{ width: 0 }} animate={{ width: sideWidth }} exit={{ width: 0 }} transition={spring}><div className="h-full" style={{ width: sideWidth }}><SlidesPanel /></div></motion.div>}
      </AnimatePresence>
      <div className="relative flex min-w-0 flex-1 flex-col">
        {!focusMode && <TopBar hidden={hidden} />}
        {!file ? <div className="grid flex-1 place-content-center justify-items-center gap-3 text-ink-2"><div className="size-24"><Nib mood="thinking" /></div><p role="status">Opening your slides…</p></div> : <SlideStage top={focusMode ? 16 : 58} side={focusMode ? 16 : 36} />}
        <motion.footer className="relative shrink-0" initial={false} animate={{ height: footer }} transition={spring}>
          <AnimatePresence mode="popLayout" initial={false}>{lesson ? <LessonDock key="dock" /> : file && !focusMode && <PageBar key="bar" hidden={hidden} />}</AnimatePresence>
        </motion.footer>
        {file && <CompanionLayer />}
      </div>
      <AnimatePresence initial={false}>
        {side && side !== "slides" && (
          <motion.aside key="side" className="overflow-hidden border-l border-line bg-surface" initial={{ width: 0 }} animate={{ width: sideWidth }} exit={{ width: 0 }} transition={spring}>
            <div className="h-full" style={{ width: sideWidth }}>{side === "quiz" ? <QuizPanel /> : side === "chat" ? <ChatPanel wide /> : side === "notes" ? <NotesPanel /> : <SearchPanel />}</div>
          </motion.aside>
        )}
      </AnimatePresence>
    </main>
  );
}

/** Marks a chapter finished once every slide in it has been read, and says so a single time. */
async function celebrateChapter(documentId: number) {
  const app = useApp.getState();
  const before = locate(app.library, documentId);
  if (!before || before.chapter.completedAt) return;
  await app.refresh();
  const at = locate(useApp.getState().library, documentId);
  if (!at || !at.chapter.documents.every((d) => d.seen >= d.pageCount)) return;
  await ipc.setChapterComplete(at.chapter.id, true);
  await app.refresh();
  const c = useCompanion.getState();
  c.feel("celebrating", 2600);
  if (getSettings().companion.proactive === "few") c.say({
    text: "Chapter done! Want to test what stuck, or call it a day?", sticky: true,
    actions: [{ label: "Quiz me", run: () => useCompanion.setState({ quiz: { scope: "chapter" } }) }, { label: "Call it a day", run: () => useApp.getState().go({ documentId: null }) }],
  });
}
