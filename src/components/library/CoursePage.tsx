import { ArrowDown, ArrowLeft, ArrowUp, CheckCircle2, Circle, Ellipsis, FolderInput, Info, Pencil, Play, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button, Confirm, Dialog, IconButton, MenuButton, Progress, Prompt, type MenuItem } from "@/components/ui";
import { chooseFiles } from "@/features/documents/import";
import { compatText } from "@/features/documents/compat";
import { courseColor } from "@/lib/colors";
import { count, dayDistance, studyTime } from "@/lib/format";
import { ipc } from "@/lib/ipc";
import type { Chapter, DocumentInfo, ItemKind } from "@/lib/types";
import { courseDocuments, courseProgress, latest, useApp } from "@/stores/app";
import { Cover } from "./Cover";
import { CourseSettingsDialog } from "./CourseSettingsDialog";
import { Empty } from "./LibraryPage";

type Ask = { do: "rename" | "delete"; kind: ItemKind; id: number; name: string } | { do: "chapter" | "settings" } | { do: "compat"; doc: DocumentInfo } | null;

export function CoursePage({ id }: { id: number }) {
  const { library, go, refresh, fail, set } = useApp();
  const [ask, setAsk] = useState<Ask>(null);
  const course = library.flatMap((s) => s.courses).find((c) => c.id === id);
  if (!course) return null;
  const color = courseColor(course.color);
  const docs = courseDocuments(course);
  const last = latest(docs);
  const run = (job: Promise<unknown>) => void job.then(refresh).catch(fail);
  const add = () => chooseFiles().then((p) => p.length && set({ importPaths: p })).catch(fail);
  const facts = [count(course.chapters.length, "chapter"), docs.length ? `${Math.round(courseProgress(course) * 100)}% read` : "", studyTime(docs.reduce((n, d) => n + d.studySeconds, 0)), course.examDate ? dayDistance(course.examDate) : ""].filter(Boolean);

  const chapterMenu = (h: Chapter, i: number): MenuItem[] => [
    { label: "Rename", icon: Pencil, run: () => setAsk({ do: "rename", kind: "chapter", id: h.id, name: h.name }) },
    { label: h.completedAt ? "Mark as not finished" : "Mark as finished", icon: CheckCircle2, run: () => run(ipc.setChapterComplete(h.id, !h.completedAt)) },
    { label: "Move up", icon: ArrowUp, disabled: i === 0, run: () => run(ipc.move("chapter", h.id, id, i - 1)) },
    { label: "Move down", icon: ArrowDown, disabled: i === course.chapters.length - 1, run: () => run(ipc.move("chapter", h.id, id, i + 1)) },
    { label: "Delete", icon: Trash2, danger: true, run: () => setAsk({ do: "delete", kind: "chapter", id: h.id, name: h.name }) },
  ];
  const docMenu = (h: Chapter, d: DocumentInfo, i: number): MenuItem[] => [
    { label: "Rename", icon: Pencil, run: () => setAsk({ do: "rename", kind: "document", id: d.id, name: d.title }) },
    { label: "Move up", icon: ArrowUp, disabled: i === 0, run: () => run(ipc.move("document", d.id, h.id, i - 1)) },
    { label: "Move down", icon: ArrowDown, disabled: i === h.documents.length - 1, run: () => run(ipc.move("document", d.id, h.id, i + 1)) },
    ...(course.chapters.length > 1 ? [{ label: "Move to", heading: true }, ...course.chapters.filter((x) => x.id !== h.id).map((x) => ({ label: x.name, icon: FolderInput, run: () => run(ipc.move("document", d.id, x.id, 999)) }))] : []),
    { label: "Delete", icon: Trash2, danger: true, run: () => setAsk({ do: "delete", kind: "document", id: d.id, name: d.title }) },
  ];

  return (
    <main className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[54rem] px-8 pt-6 pb-28">
        <Button tone="quiet" size="sm" icon={ArrowLeft} className="-ml-3" onClick={() => go({ courseId: null })}>All courses</Button>
        <header className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-4">
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-3 text-[1.9rem]"><span className="size-3.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden /><span className="truncate">{course.name}</span></h1>
            <p className="mt-1.5 text-ink-2">{facts.join(" · ")}</p>
          </div>
          <div className="flex gap-2">
            <Button icon={SlidersHorizontal} onClick={() => setAsk({ do: "settings" })}>Course settings</Button>
            {docs.length > 0 && <Button icon={Plus} onClick={add}>Add slides</Button>}
            {last && <Button tone="primary" icon={Play} onClick={() => go({ documentId: last.id })}>Resume</Button>}
          </div>
        </header>

        {!course.chapters.length ? <Empty title="Add your slides" body="Choose PowerPoint or PDF files, or drop them anywhere in this window. We'll sort them into chapters." action="Choose files" onAction={add} /> : (
          <div className="mt-9 grid gap-8">
            {course.chapters.map((h, i) => (
              <section key={h.id} aria-label={h.name}>
                <div className="flex items-center gap-2 pb-2">
                  {h.completedAt ? <CheckCircle2 size={18} className="text-mint" aria-label="Finished" /> : <Circle size={18} className="text-line-strong" aria-hidden />}
                  <h2 className="min-w-0 flex-1 truncate text-[1.06rem]">{h.name}</h2>
                  <MenuButton label={`Options for ${h.name}`} items={chapterMenu(h, i)} className="grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink"><Ellipsis size={18} aria-hidden /></MenuButton>
                </div>
                {!h.documents.length && <p className="rounded-2xl border border-dashed border-line-strong px-5 py-4 text-[0.9rem] text-ink-3">Nothing here yet. Move a lecture in, or drop a file.</p>}
                <ul className="overflow-hidden rounded-[1.25rem] bg-surface shadow-1">
                  {h.documents.map((d, k) => (
                    <li key={d.id} className="group relative flex items-center gap-4 border-line p-3 pr-3 transition-colors hover:bg-surface-2/60 not-first:border-t">
                      <Cover id={d.id} color={color} className="h-[4.1rem] w-28 shrink-0 rounded-xl" />
                      <div className="min-w-0 flex-1">
                        <button type="button" onClick={() => go({ documentId: d.id })} className="block max-w-full truncate text-left font-[560] after:absolute after:inset-0">{d.title}</button>
                        <p className="mt-0.5 text-[0.85rem] text-ink-3">{d.lastOpenedAt && d.lastSlide > 1 ? `Slide ${d.lastSlide} of ${d.pageCount}` : count(d.pageCount, "slide")}</p>
                      </div>
                      {d.compat.length > 0 && <IconButton icon={Info} label="About this import" onClick={() => setAsk({ do: "compat", doc: d })} />}
                      <div className="w-24"><Progress value={Math.min(1, d.seen / d.pageCount)} color={color} label={`${d.title} progress`} /></div>
                      <MenuButton label={`Options for ${d.title}`} items={docMenu(h, d, k)} className="relative grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-surface-3 hover:text-ink"><Ellipsis size={18} aria-hidden /></MenuButton>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <Button tone="quiet" size="sm" icon={Plus} className="justify-self-start" onClick={() => setAsk({ do: "chapter" })}>New chapter</Button>
          </div>
        )}
      </div>

      {ask?.do === "chapter" && <Prompt title="New chapter" label="Chapter name" action="Add chapter" onClose={() => setAsk(null)} onSubmit={(n) => run(ipc.create("chapter", n, id))} />}
      {ask?.do === "settings" && <CourseSettingsDialog course={course} onClose={() => setAsk(null)} onDelete={() => setAsk({ do: "delete", kind: "course", id, name: course.name })} />}
      {ask?.do === "rename" && <Prompt title="Rename" label="Name" initial={ask.name} action="Rename" onClose={() => setAsk(null)} onSubmit={(n) => run(ipc.rename(ask.kind, ask.id, n))} />}
      {ask?.do === "delete" && <Confirm title={`Delete ${ask.name}?`} action="Delete" body={`This removes ${ask.kind === "document" ? "this lecture" : "everything inside it"}, with its notes and progress, from the app. Your original files stay where they are.`} onClose={() => setAsk(null)}
        onConfirm={() => run(ipc.remove(ask.kind, ask.id))} />}
      {ask?.do === "compat" && (
        <Dialog title="About this import" onClose={() => setAsk(null)}>
          <p className="mb-4 text-ink-2">Your slides are shown exactly as they print. A few things in this PowerPoint work differently here:</p>
          <ul className="grid gap-3">{ask.doc.compat.map((c) => <li key={c.kind} className="rounded-xl bg-surface-2 px-4 py-3 text-[0.92rem]">{compatText(c)}</li>)}</ul>
        </Dialog>
      )}
    </main>
  );
}
