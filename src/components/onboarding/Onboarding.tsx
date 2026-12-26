import { ArrowLeft, FileUp, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Nib } from "@/components/companion/Nib";
import { SetupWizard } from "@/components/companion/SetupWizard";
import { Button, Field, IconButton } from "@/components/ui";
import { chooseFiles } from "@/features/documents/import";
import { ipc } from "@/lib/ipc";
import { useApp } from "@/stores/app";
import { useSettings } from "@/stores/settings";
import type { Mood } from "@/stores/companion";

const STEPS = ["hello", "semester", "slides", "nib"] as const;
type Step = (typeof STEPS)[number];
const MOODS: Record<Step, Mood> = { hello: "happy", semester: "curious", slides: "listening", nib: "idle" };

function guessSemester(d = new Date()) {
  const m = d.getMonth();
  return m < 5 ? `Spring ${d.getFullYear()}` : m < 7 ? `Summer ${d.getFullYear()}` : m === 11 && d.getDate() > 15 ? `Spring ${d.getFullYear() + 1}` : `Fall ${d.getFullYear()}`;
}

/** First launch. Every step after the first can be skipped, and nothing is final. */
export function Onboarding() {
  const { refresh, fail, set, importPaths, go } = useApp();
  const [step, setStep] = useState<Step>("hello");
  const [semester, setSemester] = useState(guessSemester);
  const [courses, setCourses] = useState<string[]>([]);
  const [typing, setTyping] = useState("");
  const i = STEPS.indexOf(step);
  const addCourse = () => {
    const names = typing.split(",").map((s) => s.trim()).filter((s) => s && !courses.includes(s));
    if (names.length) setCourses([...courses, ...names]);
    setTyping("");
    return [...courses, ...names];
  };
  async function finish() {
    try {
      const id = await ipc.create("semester", semester.trim() || "My semester");
      const colors = ["blue", "mint", "peach", "lavender", "rose", "sand"];
      for (const [n, name] of courses.entries()) {
        const course = await ipc.create("course", name, id);
        await ipc.updateCourse(course, { name, color: colors[n % colors.length]!, examFormat: null, examDate: null, language: null, depth: null });
      }
      go({ semesterId: id, courseId: null });
      await refresh();
      useSettings.getState().set({ onboarded: true });
      await useSettings.getState().flush();
    } catch (e) { fail(e); }
  }

  return (
    <main className="grid h-full grid-rows-[1fr_auto] overflow-y-auto">
      <div className="mx-auto grid w-full max-w-xl content-center justify-items-center gap-6 px-8 py-10">
        <motion.div layout="position" className={step === "hello" ? "size-44" : "size-24"} transition={{ type: "spring", stiffness: 260, damping: 28 }}><Nib mood={MOODS[step]} title="Nib, your study companion" /></motion.div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.section key={step} className="w-full" initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -14 }} transition={{ duration: 0.18 }}>
            {step === "hello" && (
              <div className="text-center">
                <h1 className="text-[2.1rem]">Your study space, made a little friendlier.</h1>
                <p className="mt-3 text-[1.05rem] text-ink-2">I'm Nib. I'll sit beside your slides and help when something doesn't click.</p>
                <ol className="mt-8 grid grid-cols-3 gap-4 text-[0.93rem]">
                  {["Add your study materials", "Open any lecture", "Ask me whenever you need help"].map((t, n) => <li key={t} className="grid content-start justify-items-center gap-2"><span className="grid size-9 place-items-center rounded-full bg-accent-soft font-[620] text-accent-strong">{n + 1}</span>{t}</li>)}
                </ol>
                <Button tone="primary" size="lg" className="mt-9" onClick={() => setStep("semester")}>Get started</Button>
              </div>
            )}
            {step === "semester" && (
              <div className="grid gap-5">
                <h1 className="text-center text-[1.6rem]">What are you studying?</h1>
                <Field label="Semester"><input className="field" value={semester} maxLength={160} onChange={(e) => setSemester(e.target.value)} /></Field>
                <Field label="Courses" hint="Press Enter after each one. You can add more later.">
                  <span className="flex gap-2"><input autoFocus className="field" placeholder="Cryptography" value={typing} onChange={(e) => setTyping(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCourse(); } }} /><Button disabled={!typing.trim()} onClick={addCourse}>Add</Button></span>
                </Field>
                <ul className="flex min-h-9 flex-wrap gap-2">{courses.map((c) => <li key={c} className="rise flex items-center gap-1 rounded-full bg-accent-soft py-1 pr-1 pl-3.5 font-[540] text-accent-strong">{c}<IconButton icon={X} size={14} label={`Remove ${c}`} className="size-7 rounded-full" onClick={() => setCourses(courses.filter((x) => x !== c))} /></li>)}</ul>
              </div>
            )}
            {step === "slides" && (
              <div className="grid justify-items-center gap-4 text-center">
                <h1 className="text-[1.6rem]">Got any slides handy?</h1>
                <button type="button" onClick={() => chooseFiles().then((p) => p.length && set({ importPaths: p })).catch(fail)} className="grid w-full justify-items-center gap-2 rounded-[1.6rem] border-2 border-dashed border-line-strong px-6 py-12 transition hover:border-accent hover:bg-accent-soft">
                  <FileUp size={32} strokeWidth={1.6} className="text-accent" aria-hidden />
                  <span className="text-[1.02rem] font-[560]">{importPaths?.length ? `${importPaths.length} ready to add` : "Drop files here, or click to choose"}</span>
                  <span className="text-[0.9rem] text-ink-2">{importPaths?.length ? "You'll pick a course for them in a moment." : "PowerPoint or PDF"}</span>
                </button>
              </div>
            )}
            {step === "nib" && <div><h1 className="mb-4 text-center text-[1.6rem]">Want to switch me on?</h1><SetupWizard onDone={() => void finish()} /></div>}
          </motion.section>
        </AnimatePresence>
      </div>
      {step !== "hello" && (
        <footer className="sticky bottom-0 flex items-center justify-between gap-4 border-t border-line bg-paper px-8 py-4">
          <Button tone="quiet" icon={ArrowLeft} onClick={() => setStep(STEPS[i - 1]!)}>Back</Button>
          <span className="flex gap-1.5" aria-label={`Step ${i} of 3`}>{[1, 2, 3].map((n) => <span key={n} className={`h-1.5 rounded-full transition-all duration-300 ${n === i ? "w-6 bg-accent" : "w-1.5 bg-line-strong"}`} />)}</span>
          {step === "nib" ? <Button onClick={() => void finish()}>I'll do this later</Button>
            : <Button tone="primary" onClick={() => { if (step === "semester") addCourse(); setStep(STEPS[i + 1]!); }}>{step === "slides" && !importPaths?.length ? "Skip for now" : "Next"}</Button>}
        </footer>
      )}
    </main>
  );
}
