import { CheckCircle2, CircleDashed, Info } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { RecoveryButton } from "@/app/Toasts";
import { Nib } from "@/components/companion/Nib";
import { PanelFrame } from "@/components/reader/Panels";
import { Button, Field, Progress, Segmented } from "@/components/ui";
import { grade, makeQuiz, type QuizQuestion, type Verdict } from "@/features/ai/service";
import { LectureFile } from "@/features/documents/pdf";
import { friendly, type FriendlyError } from "@/lib/errors";
import { ipc } from "@/lib/ipc";
import { locate, useApp } from "@/stores/app";
import { useCompanion } from "@/stores/companion";
import { useReader } from "@/stores/reader";

type Scope = "slide" | "range" | "chapter";
interface Answer { given: string; verdict: Verdict }

export function QuizPanel() {
  const { quiz, set, feel } = useCompanion();
  const { slide, file, doc, goTo } = useReader();
  const library = useApp((s) => s.library);
  const [scope, setScope] = useState<Scope>(quiz?.scope ?? "slide");
  const [from, setFrom] = useState(Math.max(1, slide - 4));
  const [to, setTo] = useState(slide);
  const [questions, setQuestions] = useState<QuizQuestion[] | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [at, setAt] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FriendlyError | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  if (!file || !doc) return null;
  const chapter = locate(library, doc.id)?.chapter;
  const close = () => { abort.current?.abort(); set({ quiz: null }); };
  const signal = () => (abort.current = new AbortController()).signal;

  async function start() {
    setBusy(true);
    setError(null);
    const s = signal();
    try {
      let made: QuizQuestion[];
      if (scope === "chapter") {
        // Up to three lectures, five questions in all.
        const docs = (chapter?.documents ?? [doc!]).slice(0, 3);
        const each = Math.max(2, Math.ceil(5 / docs.length));
        const parts: QuizQuestion[][] = [];
        for (const d of docs) {
          const f = d.id === doc!.id ? file! : await LectureFile.open(d.id);
          try {
            await f.loadSavedText();
            parts.push(await makeQuiz({ file: f, slides: Array.from({ length: f.pageCount }, (_, i) => i + 1), count: each, scope: `the lecture "${d.title}"` }, s));
          } finally { if (f !== file) await f.close(); }
        }
        made = parts.flat().slice(0, 6);
      } else {
        const a = scope === "slide" ? slide : Math.min(from, to), b = scope === "slide" ? slide : Math.max(from, to);
        made = await makeQuiz({ file: file!, slides: Array.from({ length: b - a + 1 }, (_, i) => a + i), count: scope === "slide" ? 3 : 5, scope: a === b ? `slide ${a}` : `slides ${a} to ${b}` }, s);
      }
      setQuestions(made);
      setAnswers([]);
      setAt(0);
    } catch (e) {
      const f = friendly(e);
      if (f.code === "key_missing") { set({ quiz: null }); useApp.getState().set({ setupOpen: true }); } else if (f.code !== "cancelled" && f.code !== "consent") setError(f);
    } finally { setBusy(false); }
  }

  const q = questions?.[at];
  const answer = answers[at];
  const right = answers.filter((a) => a.verdict.verdict === "right").length;
  async function submit(given: string) {
    if (!q || answer || busy) return;
    if (q.kind === "choice") {
      const ok = given === q.options[q.correct_option];
      if (ok) feel("happy");
      return setAnswers([...answers, { given, verdict: { verdict: ok ? "right" : "not_yet", feedback: q.explanation } }]);
    }
    setBusy(true);
    setError(null);
    try {
      const v = await grade(q, given, signal());
      if (v.verdict === "right") feel("happy");
      setAnswers([...answers, { given, verdict: v }]);
    } catch (e) { const f = friendly(e); if (f.code !== "cancelled") setError(f); } finally { setBusy(false); }
  }
  const next = () => {
    setText("");
    setAt(at + 1);
    if (questions && at + 1 === questions.length) void ipc.saveQuiz(doc!.id, scope, right, questions.length).catch(() => {});
  };
  const see = (item: QuizQuestion) => (item.documentId === doc.id ? goTo(item.slide) : useApp.getState().go({ documentId: item.documentId, slide: item.slide }));

  return (
    <PanelFrame title="Quick quiz" onClose={close}>
      <div className="grid gap-5 px-5 pb-6" data-testid="quiz">
        {error && <div className="grid justify-items-start gap-2 rounded-2xl bg-peach-soft px-4 py-3 text-peach-ink"><p role="alert">{error.message}</p><RecoveryButton recovery={error.recovery} retry={() => void (q ? submit(text) : start())} /></div>}
        {!questions ? (
          <>
            <p className="text-ink-2">A few questions from your own slides. Nothing is graded or shared.</p>
            <Segmented label="Quiz me on" value={scope} onChange={setScope} options={[{ id: "slide", label: "This slide" }, { id: "range", label: "Some slides" }, { id: "chapter", label: "Chapter" }]} />
            {scope === "range" && <div className="grid grid-cols-2 gap-3"><Field label="From slide"><input type="number" className="field" min={1} max={file.pageCount} value={from} onChange={(e) => setFrom(Math.min(file.pageCount, Math.max(1, Number(e.target.value) || 1)))} /></Field><Field label="To slide"><input type="number" className="field" min={1} max={file.pageCount} value={to} onChange={(e) => setTo(Math.min(file.pageCount, Math.max(1, Number(e.target.value) || 1)))} /></Field></div>}
            {scope === "chapter" && chapter && <p className="text-[0.9rem] text-ink-2">{chapter.name}{chapter.documents.length > 3 ? ", first three lectures" : ""}</p>}
            {busy ? <div className="grid justify-items-center gap-2 py-6 text-ink-2"><div className="size-20"><Nib mood="thinking" /></div><p role="status">Writing questions…</p></div> : <Button tone="primary" onClick={() => void start()}>Quiz me</Button>}
          </>
        ) : !q ? (
          <div className="grid justify-items-center gap-3 py-6 text-center">
            <div className="size-28"><Nib mood={right === questions.length ? "celebrating" : "happy"} /></div>
            <h3 className="text-[1.25rem]">{right} of {questions.length}</h3>
            <p className="text-ink-2">{right === questions.length ? "That stuck." : "The slides below are worth another look."}</p>
            <ul className="grid w-full gap-2 text-left">{questions.map((x, i) => answers[i]?.verdict.verdict !== "right" && <li key={i}><button type="button" onClick={() => see(x)} className="w-full rounded-xl bg-surface-2 px-4 py-2.5 text-left text-[0.9rem] hover:bg-surface-3"><span className="line-clamp-2">{x.question}</span><span className="text-ink-3">Slide {x.slide}</span></button></li>)}</ul>
            <div className="flex gap-2"><Button onClick={() => { setQuestions(null); setAnswers([]); setAt(0); }}>Another quiz</Button><Button tone="primary" onClick={close}>Done</Button></div>
          </div>
        ) : (
          <>
            <div><p className="mb-1.5 text-[0.86rem] text-ink-3">Question {at + 1} of {questions.length}</p><Progress label="Quiz progress" value={(at + (answer ? 1 : 0)) / questions.length} /></div>
            <h3 dir="auto" className="selectable text-[1.08rem] leading-snug">{q.question}</h3>
            {q.kind === "choice" ? (
              <div className="grid gap-2" role="group" aria-label="Answers">{q.options.map((o, i) => {
                const correct = answer && i === q.correct_option, wrong = answer?.given === o && !correct;
                return <button key={i} type="button" dir="auto" disabled={!!answer} onClick={() => void submit(o)} className={`flex items-center gap-3 rounded-xl border px-4 py-2.5 text-left transition ${correct ? "border-mint bg-mint-soft" : wrong ? "border-peach bg-peach-soft" : "border-line-strong enabled:hover:border-accent enabled:hover:bg-accent-soft"}`}><span className="flex-1">{o}</span>{correct && <CheckCircle2 size={18} className="text-mint-ink" aria-label="Right answer" />}{wrong && <span className="text-[0.82rem] text-peach-ink">Your answer</span>}</button>;
              })}</div>
            ) : <div className="grid gap-2"><textarea dir="auto" aria-label="Your answer" className="field min-h-24" placeholder="In your own words" value={text} disabled={!!answer || busy} maxLength={2000} onChange={(e) => setText(e.target.value)} />{!answer && <Button tone="primary" disabled={!text.trim() || busy} onClick={() => void submit(text)}>{busy ? "Reading…" : "Check my answer"}</Button>}</div>}
            {answer && (
              <div role="status" className="rise grid gap-2 rounded-2xl bg-surface-2 px-4 py-3.5">
                <p className="flex items-center gap-2 font-[600]">{answer.verdict.verdict === "right" ? <CheckCircle2 size={17} className="text-mint-ink" aria-hidden /> : answer.verdict.verdict === "partly" ? <CircleDashed size={17} aria-hidden /> : <Info size={17} className="text-peach-ink" aria-hidden />}{{ right: "That's it", partly: "Partly there", not_yet: "Not quite" }[answer.verdict.verdict]}</p>
                <p dir="auto" className="selectable text-[0.93rem]">{answer.verdict.feedback}</p>
                {q.kind === "short" && answer.verdict.verdict !== "right" && <p dir="auto" className="selectable text-[0.9rem] text-ink-2">One good answer: {q.answer}</p>}
                <div className="mt-1 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => see(q)}>See slide {q.slide}</Button>
                  {answer.verdict.verdict !== "right" && q.documentId === doc.id && <Button size="sm" onClick={() => { goTo(q.slide); set({ quiz: null, chatOpen: true }); void useCompanion.getState().send(`I got this quiz question wrong: "${q.question}" I answered "${answer.given}". Can you explain it?`); }}>Explain it to me</Button>}
                </div>
              </div>
            )}
            {answer && <Button tone="primary" data-autofocus onClick={next}>{at + 1 === questions.length ? "See how it went" : "Next question"}</Button>}
          </>
        )}
      </div>
    </PanelFrame>
  );
}
