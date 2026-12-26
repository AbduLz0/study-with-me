import { Bookmark, Captions, Check, MessageCircle, Pause, Play, RotateCcw, SkipBack, SkipForward, Undo2, Volume2, VolumeX, X } from "lucide-react";
import { motion } from "motion/react";
import { RecoveryButton } from "@/app/Toasts";
import { Button, IconButton, MenuButton } from "@/components/ui";
import type { Basis } from "@/lib/types";
import { useCompanion } from "@/stores/companion";
import { useReader } from "@/stores/reader";
import { useSettings } from "@/stores/settings";
import { startSelecting } from "@/components/reader/useReaderKeys";

const SPEEDS = [0.7, 0.85, 1, 1.15, 1.3, 1.5];

export function BasisTag({ basis }: { basis: Basis }) {
  if (basis === "slide") return null;
  return basis === "extra"
    ? <span className="inline-block rounded-md bg-lavender-soft px-2 py-0.5 text-[0.79rem] font-[540] text-[#6650ad]">Not on this slide</span>
    : <span className="inline-block rounded-md bg-peach-soft px-2 py-0.5 text-[0.79rem] font-[540] text-peach-ink">Nib isn't certain</span>;
}

/** Captions and controls under the slide. The slide shrinks to make room, so nothing is covered. */
export function LessonDock() {
  const { lesson, control, stopLesson, keepDrawings, setMuted, explain, acceptOffer } = useCompanion();
  const { slide, goTo } = useReader();
  const { settings, setIn } = useSettings();
  if (!lesson) return null;
  const { player, steps, error, selection } = lesson;
  const step = steps[player.index];
  const elsewhere = lesson.slide !== slide;
  const finished = player.status === "finished" && !lesson.loading;
  const playing = player.status === "playing";
  const again = () => { if (elsewhere) goTo(lesson.slide); void explain(selection); };
  const caption = elsewhere ? `This explanation belongs to slide ${lesson.slide}. It's paused.`
    : error && !step ? error.message
    : player.status === "waiting" ? (steps.length ? "One moment…" : "Okay, let me look at this…")
    : step?.speech;

  return (
    <motion.section aria-label="Explanation" data-testid="lesson" data-status={player.status} data-step={player.index} className="absolute inset-0 flex justify-center border-t border-line bg-surface px-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      {/* Nib sits in the space on the left while explaining. */}
      <div className="flex w-full max-w-[56rem] flex-col justify-center gap-2.5 pb-5 pl-[116px]">
        <div className="flex min-h-[3.4rem] items-center gap-4">
          <div className="max-h-[4.7rem] min-w-0 flex-1 overflow-y-auto">
            <p dir="auto" aria-live="polite" data-testid="caption" className={`selectable text-[1.06rem] leading-[1.45] ${error && !step ? "text-peach-ink" : ""}`}>{caption}</p>
            {finished && !elsewhere && lesson.ask && <p dir="auto" className="mt-0.5 text-ink-2">{lesson.ask} <button type="button" className="ml-1 rounded font-[560] text-accent-strong underline-offset-4 hover:underline" onClick={acceptOffer}>Yes, please</button></p>}
          </div>
          {step && !elsewhere && player.status !== "waiting" && <BasisTag basis={step.basis} />}
        </div>
        <div className="flex items-center gap-1">
          {elsewhere ? <Button size="sm" icon={Undo2} onClick={() => goTo(lesson.slide)}>Back to slide {lesson.slide}</Button> : steps.length > 0 && (
            <>
              <IconButton className="tip-start" icon={SkipBack} label="Previous step" disabled={player.index === 0} onClick={() => control("previous")} />
              {finished ? <IconButton icon={RotateCcw} label="Repeat step" onClick={() => control("repeat")} /> : (
                <>
                  <button type="button" aria-label={playing ? "Pause" : "Continue"} data-tip={playing ? "Pause  Space" : "Continue  Space"} onClick={() => control(playing ? "pause" : "resume")} disabled={player.status === "waiting"} className="tip tip-bottom relative grid size-10 place-items-center rounded-full bg-accent-strong text-white shadow-1 transition hover:brightness-[1.07] disabled:opacity-50">{playing ? <Pause size={18} fill="currentColor" aria-hidden /> : <Play size={18} fill="currentColor" className="translate-x-px" aria-hidden />}</button>
                  <IconButton icon={RotateCcw} label="Repeat step" onClick={() => control("repeat")} />
                </>
              )}
              <IconButton icon={SkipForward} label="Next step" disabled={player.index + 1 >= steps.length && !lesson.loading} onClick={() => control("next")} />
              <span className="mx-2 text-[0.86rem] whitespace-nowrap text-ink-3">{player.index + 1} of {steps.length}{lesson.loading ? "…" : ""}</span>
              <IconButton icon={settings.voice.enabled ? Volume2 : VolumeX} label={settings.voice.enabled ? "Mute" : "Unmute"} onClick={() => setMuted(settings.voice.enabled)} />
              <MenuButton label="Narration speed" className="h-9 rounded-[0.7rem] px-2 text-[0.87rem] font-[540] text-ink-2 hover:bg-surface-2" items={[...SPEEDS.map((v) => ({ label: `${v}×`, checked: Math.abs(settings.voice.speed - v) < 0.01, run: () => setIn("voice", { speed: v }) })), { label: "Wait for me after each step", icon: Captions, checked: !settings.companion.autoAdvance, run: () => setIn("companion", { autoAdvance: !settings.companion.autoAdvance }) }]}>{settings.voice.speed}×</MenuButton>
            </>
          )}
          <span className="flex-1" />
          {error && !elsewhere && <RecoveryButton recovery={error.recovery} retry={again} />}
          {finished && !error && lesson.source !== "chat" && !elsewhere && <Button size="sm" tone="quiet" onClick={startSelecting}>Another area</Button>}
          {steps.length > 0 && steps.some((s) => s.actions.length) && !elsewhere && <Button size="sm" tone="quiet" icon={lesson.kept ? Check : Bookmark} disabled={lesson.kept || lesson.loading} onClick={() => void keepDrawings()}>{lesson.kept ? "Kept" : "Keep drawings"}</Button>}
          {steps.length > 0 && <Button size="sm" icon={MessageCircle} onClick={() => { control("pause"); useCompanion.setState({ chatOpen: true }); }}>Ask</Button>}
          <Button size="sm" tone={finished ? "primary" : "quiet"} icon={finished ? undefined : X} onClick={stopLesson}>{finished ? "Done" : "Stop"}</Button>
        </div>
      </div>
    </motion.section>
  );
}
