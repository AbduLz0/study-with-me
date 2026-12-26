import { ArrowUp, Eraser, PanelRight, PictureInPicture2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { RecoveryButton } from "@/app/Toasts";
import { BasisTag } from "@/components/teaching/LessonDock";
import { Button, IconButton } from "@/components/ui";
import { useCompanion } from "@/stores/companion";

const STARTERS = ["What does this mean?", "Give me an easier example", "Quiz me on this slide"];

export function ChatPanel({ wide = false }: { wide?: boolean }) {
  const { items, send, clearChat, show, set } = useCompanion();
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const busy = items.some((i) => i.pending);
  const last = items.at(-1);
  useEffect(() => end.current?.scrollIntoView({ block: "end" }), [items.length, last?.content, last?.pending]);
  const ask = (q: string) => { if (q.trim() && !busy) { setText(""); void send(q); } };
  return (
    <section aria-label="Talk to Nib" data-testid="chat" className="flex h-full flex-col">
      <header className="flex shrink-0 items-center gap-0.5 py-2 pr-2 pl-5"><h2 className="flex-1 text-[1rem]">Talk to Nib</h2>
        {items.length > 0 && <IconButton icon={Eraser} label="Clear conversation" size={16} onClick={() => void clearChat()} />}
        <IconButton icon={wide ? PictureInPicture2 : PanelRight} label={wide ? "Make smaller" : "Make bigger"} size={16} onClick={() => set({ chatWide: !wide })} />
        <IconButton icon={X} label="Close" size={17} className="tip-end" onClick={() => set({ chatOpen: false })} />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-2">
        {!items.length && <div className="grid h-full content-end gap-2 pb-2"><p className="mb-1 px-1 text-ink-2">I can see the slide you're on. What's on your mind?</p>{STARTERS.map((s) => <button key={s} type="button" onClick={() => ask(s)} className="justify-self-start rounded-full border border-line-strong px-3.5 py-1.5 text-[0.9rem] transition hover:border-accent hover:bg-accent-soft">{s}</button>)}</div>}
        <ol className="grid gap-3" aria-live="polite">
          {items.map((m) => m.role === "user" ? (
            <li key={m.id} dir="auto" className="selectable max-w-[85%] justify-self-end rounded-2xl rounded-br-md bg-accent-soft px-3.5 py-2">{m.content}</li>
          ) : (
            <li key={m.id} className="max-w-[94%]">
              {m.error ? <div className="grid justify-items-start gap-2 rounded-2xl bg-peach-soft px-3.5 py-2.5 text-peach-ink"><p role="alert">{m.error.message}</p><RecoveryButton recovery={m.error.recovery} retry={() => { const q = items[items.indexOf(m) - 1]; if (q) ask(q.content); }} />{m.error.code === "key_missing" && <Button size="sm" onClick={() => set({ chatOpen: false })}>Not now</Button>}</div>
                : <p dir="auto" className="selectable px-1 leading-relaxed whitespace-pre-line">{m.content || (m.pending && <span className="text-ink-3">Thinking…</span>)}</p>}
              {m.reply && <div className="mt-2 flex flex-wrap items-center gap-2 px-1"><BasisTag basis={m.reply.basis} />{m.reply.steps.length > 0 && <Button size="sm" onClick={() => show(m.reply!.steps, m.slide)}>Show me on the slide</Button>}{m.reply.offerQuiz && <Button size="sm" tone="primary" onClick={() => set({ quiz: { scope: "slide" }, chatOpen: false })}>Start the quiz</Button>}</div>}
            </li>
          ))}
        </ol>
        <div ref={end} />
      </div>
      <form className="flex shrink-0 items-end gap-2 p-3" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
        <textarea autoFocus dir="auto" rows={1} maxLength={2000} aria-label="Message Nib" placeholder="Ask about this slide" className="field max-h-28 resize-none [field-sizing:content]" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(text); } }} />
        <button type="submit" aria-label="Send" disabled={!text.trim() || busy} className="grid size-[2.4rem] shrink-0 place-items-center rounded-xl bg-accent-strong text-white transition hover:brightness-[1.07] disabled:opacity-40"><ArrowUp size={18} aria-hidden /></button>
      </form>
    </section>
  );
}
