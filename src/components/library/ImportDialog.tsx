import { AlertCircle, CheckCircle2, CopyCheck, FileText, LoaderCircle, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { RecoveryButton } from "@/app/Toasts";
import { Button, Dialog, Field, IconButton } from "@/components/ui";
import { compatText } from "@/features/documents/compat";
import { importLecture, type Stage } from "@/features/documents/import";
import { friendly, type FriendlyError } from "@/lib/errors";
import { count } from "@/lib/format";
import { ipc } from "@/lib/ipc";
import { guessNames } from "@/lib/names";
import type { CompatNote } from "@/lib/types";
import { locate, useApp } from "@/stores/app";

type State = { is: "ready" } | { is: "queued" } | { is: "working"; stage: Stage } | { is: "done"; id: number; compat: CompatNote[] } | { is: "duplicate"; title: string; id: number } | { is: "failed"; error: FriendlyError };
interface Row { path: string; name: string; title: string; chapter: string; state: State }

const STAGES: Record<Stage, string> = { copying: "Copying…", converting: "Preparing slides…", checking: "Almost there…" };

export function ImportDialog({ paths }: { paths: string[] }) {
  const { library, semesterId, courseId, set, refresh, go, fail } = useApp();
  const semester = library.find((s) => s.id === semesterId);
  const courses = semester?.courses ?? [];
  const [target, setTarget] = useState<string>(String(courseId ?? (courses.length === 1 ? courses[0]!.id : courses[0]?.id ?? "new")));
  const [newCourse, setNewCourse] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const cancelled = useRef(false);
  const listId = useId();
  const course = courses.find((c) => String(c.id) === target);
  const chapters = useMemo(() => [...new Set([...(course?.chapters.map((c) => c.name) ?? []), ...(rows?.map((r) => r.chapter) ?? [])])], [course, rows]);

  useEffect(() => {
    void ipc.inspectPaths(paths).then((found) => {
      const guessed = found.map((f) => ({ f, g: guessNames(f.name) })).sort((a, b) => (a.g.order ?? 999) - (b.g.order ?? 999));
      setRows(guessed.map(({ f, g }) => ({ path: f.path, name: f.name, title: g.title, chapter: g.chapter, state: f.supported ? { is: "ready" } : { is: "failed", error: friendly({ code: "unsupported_type" }) } })));
    }).catch(fail);
    return () => { cancelled.current = true; };
  }, [paths, fail]);

  if (!rows) return null;
  const close = () => { cancelled.current = true; set({ importPaths: null }); };
  const edit = (path: string, p: Partial<Row>) => setRows((r) => r?.map((x) => (x.path === path ? { ...x, ...p } : x)) ?? null);
  const ready = rows.filter((r) => r.state.is === "ready");
  const done = rows.filter((r) => r.state.is === "done");
  const finished = !busy && !ready.length;

  async function run(items: Row[], allowDuplicate = false) {
    setBusy(true);
    try {
      let semId = semesterId;
      if (!semId) semId = await ipc.create("semester", "My semester");
      let courseTo = Number(target);
      if (target === "new") {
        courseTo = await ipc.create("course", newCourse.trim(), semId);
        setTarget(String(courseTo));
      }
      await refresh();
      const known = new Map(useApp.getState().library.flatMap((s) => s.courses).find((c) => c.id === courseTo)?.chapters.map((c) => [c.name.toLowerCase(), c.id]));
      items.forEach((r) => edit(r.path, { state: { is: "queued" } }));
      for (const row of items) {
        if (cancelled.current) break;
        const name = row.chapter.trim() || row.title;
        const fresh = !known.has(name.toLowerCase());
        const chapterId = known.get(name.toLowerCase()) ?? (await ipc.create("chapter", name, courseTo));
        known.set(name.toLowerCase(), chapterId);
        const undoChapter = async () => { if (fresh) { known.delete(name.toLowerCase()); await ipc.remove("chapter", chapterId).catch(() => {}); } };
        try {
          edit(row.path, { state: { is: "working", stage: "copying" } });
          const r = await importLecture({ chapterId, path: row.path, title: row.title, allowDuplicate }, (stage) => edit(row.path, { state: { is: "working", stage } }));
          if (r.status === "duplicate") { await undoChapter(); edit(row.path, { state: { is: "duplicate", title: r.title, id: r.id } }); continue; }
          await refresh();
          edit(row.path, { state: { is: "done", id: r.id, compat: locate(useApp.getState().library, r.id)?.document.compat ?? [] } });
        } catch (e) {
          await undoChapter();
          edit(row.path, { state: { is: "failed", error: friendly(e) } });
        }
      }
      go({ courseId: courseTo });
      await refresh();
    } catch (e) { fail(e); } finally { setBusy(false); }
  }

  return (
    <Dialog title={finished && done.length ? "Your slides are in" : "Add slides"} width={680} onClose={close}
      footer={finished ? <><Button onClick={close}>Done</Button>{done.length > 0 && <Button tone="primary" data-autofocus onClick={() => { const s = done[0]!.state; close(); if (s.is === "done") go({ documentId: s.id }); }}>{done.length === 1 ? "Open it" : "Open the first one"}</Button>}</>
        : <><Button onClick={close}>{busy ? "Stop after this one" : "Cancel"}</Button><Button tone="primary" disabled={busy || !ready.length || (target === "new" && !newCourse.trim())} onClick={() => void run(ready)}>{busy ? "Adding…" : `Add ${count(ready.length, "file")}`}</Button></>}>
      {!busy && ready.length > 0 && (
        <div className="mb-5 grid grid-cols-2 gap-4">
          <Field label="Course"><select className="field" value={target} onChange={(e) => setTarget(e.target.value)}>{courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}<option value="new">New course…</option></select></Field>
          {target === "new" && <Field label="New course name"><input className="field" autoFocus maxLength={160} value={newCourse} onChange={(e) => setNewCourse(e.target.value)} /></Field>}
        </div>
      )}
      <datalist id={listId}>{chapters.map((c) => <option key={c} value={c} />)}</datalist>
      <ul className="grid gap-2">
        {rows.map((r) => (
          <li key={r.path} className="rounded-2xl border border-line px-4 py-3">
            <div className="flex items-center gap-3">
              <StateIcon state={r.state} />
              {r.state.is === "ready" ? (
                <div className="grid flex-1 grid-cols-[1.1fr_1fr] gap-3">
                  <input aria-label="Title" className="field" value={r.title} maxLength={160} onChange={(e) => edit(r.path, { title: e.target.value })} />
                  <input aria-label="Chapter" className="field" value={r.chapter} list={listId} maxLength={160} onChange={(e) => edit(r.path, { chapter: e.target.value })} />
                </div>
              ) : <span className="min-w-0 flex-1 truncate font-[540]">{r.state.is === "failed" ? r.name : r.title}</span>}
              {r.state.is === "working" && <span role="status" className="text-[0.87rem] text-ink-2">{STAGES[r.state.stage]}</span>}
              {r.state.is === "queued" && <span className="text-[0.87rem] text-ink-3">Waiting</span>}
              {r.state.is === "duplicate" && <Button size="sm" disabled={busy} onClick={() => void run([r], true)}>Add a second copy</Button>}
              {r.state.is === "ready" && rows.length > 1 && <IconButton icon={X} label={`Leave out ${r.name}`} size={16} onClick={() => setRows(rows.filter((x) => x !== r))} />}
              {r.state.is === "failed" && <RecoveryButton recovery={r.state.error.recovery} retry={() => void run([r])} />}
            </div>
            {r.state.is === "failed" && <p role="alert" className="mt-1.5 pl-8 text-[0.88rem] text-peach-ink">{r.state.error.message}</p>}
            {r.state.is === "duplicate" && <p className="mt-1 pl-8 text-[0.88rem] text-ink-2">You already have this one, as “{r.state.title}”.</p>}
            {r.state.is === "done" && r.state.compat.length > 0 && <ul className="mt-1.5 grid gap-1 pl-8 text-[0.86rem] text-ink-2">{r.state.compat.map((c) => <li key={c.kind}>{compatText(c)}</li>)}</ul>}
          </li>
        ))}
        {!rows.length && <li className="py-6 text-center text-ink-2">There were no slides in there. We can open PDF and PowerPoint files.</li>}
      </ul>
    </Dialog>
  );
}

function StateIcon({ state }: { state: State }) {
  if (state.is === "done") return <CheckCircle2 size={20} className="shrink-0 text-mint" aria-label="Added" />;
  if (state.is === "failed") return <AlertCircle size={20} className="shrink-0 text-peach" aria-label="Problem" />;
  if (state.is === "duplicate") return <CopyCheck size={20} className="shrink-0 text-lavender" aria-label="Already added" />;
  if (state.is === "working") return <LoaderCircle size={20} className="shrink-0 animate-spin text-accent" aria-hidden />;
  return <FileText size={20} strokeWidth={1.7} className="shrink-0 text-ink-3" aria-hidden />;
}
