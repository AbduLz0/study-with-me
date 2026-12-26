import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { AnimatePresence, MotionConfig } from "motion/react";
import { useEffect, useState } from "react";
import { ConsentDialog } from "@/components/companion/ConsentDialog";
import { SetupDialog } from "@/components/companion/SetupWizard";
import { CoursePage } from "@/components/library/CoursePage";
import { ImportDialog } from "@/components/library/ImportDialog";
import { LibraryPage } from "@/components/library/LibraryPage";
import { Onboarding } from "@/components/onboarding/Onboarding";
import { ReaderPage } from "@/components/reader/ReaderPage";
import { SettingsDialog } from "@/components/settings/SettingsDialog";
import { allDocuments, latest, useApp } from "@/stores/app";
import { getSettings, useSettings } from "@/stores/settings";
import { useReader } from "@/stores/reader";
import { Farewell } from "./Farewell";
import { Toasts } from "./Toasts";
import { DropHint } from "./DropHint";
import { ErrorBoundary } from "./ErrorBoundary";
import { endSession } from "@/features/sessions/session";

export function App() {
  const { ready, courseId, documentId, settingsOpen, setupOpen, importPaths, consentAsk } = useApp();
  const settings = useSettings((s) => s.settings);
  const [dropping, setDropping] = useState(false);
  const [leaving, setLeaving] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const app = useApp.getState();
      await useSettings.getState().load();
      await app.refresh().catch((e) => app.fail(e));
      if (getSettings().startup === "resume" && getSettings().onboarded) {
        const last = latest([...allDocuments(useApp.getState().library)].map((l) => l.document));
        if (last) app.go({ documentId: last.id });
      }
      app.set({ ready: true });
    })();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    root.dataset.text = settings.textSize;
    root.dataset.motion = settings.motion;
  }, [settings.theme, settings.textSize, settings.motion]);

  useEffect(() => {
    const off = getCurrentWebview().onDragDropEvent(({ payload }) => {
      if (payload.type === "enter" || payload.type === "over") setDropping(true);
      else setDropping(false);
      if (payload.type === "drop" && payload.paths.length) {
        if (useReader.getState().doc) useApp.getState().go({ documentId: null });
        useApp.getState().set({ importPaths: payload.paths });
      }
    });
    return () => void off.then((f) => f());
  }, []);

  useEffect(() => {
    const win = getCurrentWindow();
    let closing = false;
    const off = win.onCloseRequested(async (e) => {
      e.preventDefault();
      if (closing) return void win.destroy();
      closing = true;
      const { doc, slide } = useReader.getState();
      // Everything is already saved as you go; this catches the last second. Closing never waits on it for long.
      const saved = Promise.allSettled([useReader.getState().savePosition(), endSession(), useSettings.getState().flush()]);
      const patience = (ms: number) => new Promise((r) => setTimeout(r, ms));
      if (doc && getSettings().farewell) {
        setLeaving(`You're stopping at slide ${slide}. I'll keep your place ready.`);
        await patience(1500);
      }
      await Promise.race([saved, patience(1200)]);
      await win.destroy();
    });
    return () => void off.then((f) => f());
  }, []);

  if (!ready) return null;
  return (
    <MotionConfig reducedMotion={settings.motion === "full" ? "user" : "always"}>
      <ErrorBoundary key={documentId ?? 0}>
        {!settings.onboarded ? <Onboarding /> : documentId ? <ReaderPage id={documentId} /> : courseId ? <CoursePage id={courseId} /> : <LibraryPage />}
      </ErrorBoundary>
      {settingsOpen && <SettingsDialog />}
      {setupOpen && <SetupDialog />}
      {importPaths && settings.onboarded && <ImportDialog paths={importPaths} />}
      {consentAsk && <ConsentDialog />}
      <AnimatePresence>{dropping && <DropHint />}</AnimatePresence>
      <Toasts />
      <AnimatePresence>{leaving && <Farewell message={leaving} onSkip={() => void getCurrentWindow().destroy()} />}</AnimatePresence>
    </MotionConfig>
  );
}
