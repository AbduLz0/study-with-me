import { openUrl } from "@tauri-apps/plugin-opener";
import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Button, IconButton } from "@/components/ui";
import type { Recovery } from "@/lib/errors";
import { useApp } from "@/stores/app";

/** The button that helps with a problem, when there is one. */
export function RecoveryButton({ recovery, retry, onDone }: { recovery: Recovery; retry?: () => void; onDone?: () => void }) {
  const { openSettings } = useApp.getState();
  const act: [string, () => void] | null =
    recovery === "ai-settings" ? ["Open settings", () => openSettings("ai")]
    : recovery === "voice-settings" ? ["Voice settings", () => openSettings("voice")]
    : recovery === "get-libreoffice" ? ["Get LibreOffice", () => void openUrl("https://www.libreoffice.org/download/download-libreoffice/")]
    : recovery === "retry" && retry ? ["Try again", retry] : null;
  return act && <Button size="sm" onClick={() => { onDone?.(); act[1](); }}>{act[0]}</Button>;
}

export function Toasts() {
  const { toasts, dismiss } = useApp();
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[70] flex flex-col items-center gap-2 px-4" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div layout key={t.id} role={t.tone === "error" ? "alert" : "status"} className="pointer-events-auto flex max-w-xl items-center gap-3 rounded-2xl border border-line bg-surface py-2.5 pr-2.5 pl-4 shadow-3"
            initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ type: "spring", stiffness: 420, damping: 34 }}>
            <span className={`size-2 shrink-0 rounded-full ${t.tone === "error" ? "bg-peach" : t.tone === "good" ? "bg-mint" : "bg-accent"}`} aria-hidden />
            <span className="text-[0.92rem]">{t.message}</span>
            {t.undo && <Button size="sm" onClick={() => { dismiss(t.id); t.undo!(); }}>Undo</Button>}
            {t.error && <RecoveryButton recovery={t.error.recovery} retry={t.retry} onDone={() => dismiss(t.id)} />}
            <IconButton icon={X} label="Dismiss" size={15} className="size-7" onClick={() => dismiss(t.id)} />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
