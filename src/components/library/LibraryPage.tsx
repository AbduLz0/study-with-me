import { ChevronDown, FileText, Pencil, Play, Plus, Search, Settings, StickyNote, Trash2 } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Nib } from "@/components/companion/Nib";
import { Button, Confirm, IconButton, MenuButton, Progress, Prompt } from "@/components/ui";
import { chooseFiles } from "@/features/documents/import";
import { courseColor } from "@/lib/colors";
import { count, dayDistance } from "@/lib/format";
import { ipc } from "@/lib/ipc";
import type { Course, SearchHit } from "@/lib/types";
import { courseDocuments, courseProgress, latest, locate, useApp } from "@/stores/app";
import { Cover } from "./Cover";

type Ask = "new-course" | "new-semester" | "rename-semester" | "delete-semester" | null;

export function LibraryPage() {
  const { library, semesterId, go, refresh, fail, set, openSettings } = useApp();
  const [query, setQuery] = useState("");
  const [ask, setAsk] = useState<Ask>(null);
  const semester = library.find((s) => s.id === semesterId);
  const last = useMemo(() => latest(semester?.courses.flatMap(courseDocuments) ?? []), [semester]);
  const at = last && locate(library, last.id);
  const run = (job: Promise<unknown>) => job.then(refresh).catch(fail);

  return (
    <main className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[68rem] px-8 pt-7 pb-28">
        <header className="flex items-center gap-3">
          {semester ? (
            <MenuButton label="Semester" align="left" className="-ml-3 flex min-w-0 items-center gap-1.5 rounded-xl px-3 py-1.5 hover:bg-surface-2"
              items={[
                ...(library.length > 1 ? [{ label: "Switch to", heading: true }, ...library.map((s) => ({ label: s.name, checked: s.id === semester.id, run: () => go({ semesterId: s.id, courseId: null }) }))] : []),
                { label: "This semester", heading: true },
                { label: "Rename", icon: Pencil, run: () => setAsk("rename-semester") },
                { label: "Delete", icon: Trash2, danger: true, run: () => setAsk("delete-semester") },
                { label: "New semester", icon: Plus, run: () => setAsk("new-semester") },
              ]}>
              <h1 className="truncate text-[1.7rem]">{semester.name}</h1><ChevronDown size={18} className="mt-1 shrink-0 text-ink-3" aria-hidden />
            </MenuButton>
          ) : <h1 className="text-[1.7rem]">Your courses</h1>}
          <label className="relative ml-auto w-72 max-w-[34vw]">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3" aria-hidden />
            <input type="search" className="field pl-9" aria-label="Search courses, slides and notes" placeholder="Search slides and notes" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQuery("")} />
          </label>
          <IconButton icon={Settings} label="Settings" className="tip-end" onClick={() => openSettings("general")} />
        </header>

        {query.trim().length > 1 ? <Results query={query} /> : !semester ? (
          <Empty title="Start with a semester" body="It's just a folder for your courses. You can rename it later." action="Create a semester" onAction={() => setAsk("new-semester")} />
        ) : (
          <>
            {at && last && (
              <button type="button" data-testid="continue" onClick={() => go({ documentId: last.id })} className="group rise mt-7 flex w-full items-stretch overflow-hidden rounded-[1.6rem] bg-surface text-left shadow-2 transition-shadow hover:shadow-3">
                <Cover id={last.id} color={courseColor(at.course.color)} className="w-[36%] max-w-80 min-w-52" />
                <span className="flex min-w-0 flex-1 flex-col justify-center gap-1 px-8 py-8">
                  <span className="text-[0.88rem] text-ink-2">{at.course.name}, {at.chapter.name}</span>
                  <span className="truncate text-[1.35rem] font-[620] tracking-tight">{last.title}</span>
                  <span className="mt-4 flex items-center gap-4">
                    <span className="inline-flex h-11 items-center gap-2 rounded-xl bg-accent-strong px-5 font-[560] text-white shadow-1 transition group-hover:brightness-[1.07]"><Play size={16} fill="currentColor" aria-hidden />Continue studying</span>
                    <span className="text-[0.9rem] text-ink-2">Slide {last.lastSlide} of {last.pageCount}</span>
                  </span>
                </span>
              </button>
            )}
            <div className="mt-10 mb-4 flex items-center justify-between">
              <h2 className="text-[1.1rem]">Courses</h2>
              <div className="flex gap-2">
                <Button size="sm" icon={Plus} onClick={() => setAsk("new-course")}>New course</Button>
                {semester.courses.length > 0 && <Button size="sm" icon={FileText} onClick={() => chooseFiles().then((p) => p.length && set({ importPaths: p })).catch(fail)}>Add slides</Button>}
              </div>
            </div>
            {semester.courses.length ? (
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-5">{semester.courses.map((c) => <CourseCard key={c.id} course={c} />)}</ul>
            ) : <Empty title="No courses yet" body="Add one, then drop your lecture slides into it." action="Add a course" onAction={() => setAsk("new-course")} />}
          </>
        )}
      </div>

      {ask === "new-course" && semester && <Prompt title="New course" label="Course name" placeholder="Cryptography" action="Add course" onClose={() => setAsk(null)}
        onSubmit={(name) => void ipc.create("course", name, semester.id).then(async (id) => { await refresh(); go({ courseId: id }); }).catch(fail)} />}
      {ask === "new-semester" && <Prompt title="New semester" label="Semester name" placeholder="Spring 2027" action="Create" onClose={() => setAsk(null)}
        onSubmit={(name) => void ipc.create("semester", name).then(async (id) => { go({ semesterId: id, courseId: null }); await refresh(); }).catch(fail)} />}
      {ask === "rename-semester" && semester && <Prompt title="Rename semester" label="Semester name" initial={semester.name} action="Rename" onClose={() => setAsk(null)} onSubmit={(n) => void run(ipc.rename("semester", semester.id, n))} />}
      {ask === "delete-semester" && semester && <Confirm title={`Delete ${semester.name}?`} action="Delete semester" onClose={() => setAsk(null)} onConfirm={() => void run(ipc.remove("semester", semester.id))}
        body="This removes its courses, imported slides, notes and progress from the app. Your original files stay where they are." />}
    </main>
  );
}

function CourseCard({ course }: { course: Course }) {
  const { go } = useApp();
  const docs = courseDocuments(course);
  const last = latest(docs);
  const color = courseColor(course.color);
  const progress = courseProgress(course);
  const exam = course.examDate ? dayDistance(course.examDate) : "";
  return (
    <li className="group relative flex flex-col overflow-hidden rounded-[1.4rem] bg-surface shadow-1 transition duration-200 hover:-translate-y-0.5 hover:shadow-2">
      <Cover id={last?.id ?? docs[0]?.id} color={color} className="h-32" />
      <div className="flex flex-1 flex-col gap-1 p-5 pt-4">
        <h3 className="text-[1.06rem]">
          {/* The whole card opens the course; Resume sits above it. */}
          <button type="button" className="text-left after:absolute after:inset-0 after:rounded-[1.4rem] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent" onClick={() => go({ courseId: course.id })}>{course.name}</button>
        </h3>
        <p className="truncate text-[0.88rem] text-ink-2">{last ? `Last: ${last.title}` : docs.length ? count(course.chapters.length, "chapter") : "No slides yet"}</p>
        <div className="mt-auto flex min-h-9 items-center gap-3 pt-4">
          <div className="flex-1">
            <Progress value={progress} color={color} label={`${course.name} progress`} />
            <p className="mt-1.5 text-[0.8rem] text-ink-3">{docs.length ? `${Math.round(progress * 100)}% read` : "Open to add slides"}{exam && `, ${exam.toLowerCase()}`}</p>
          </div>
          {last && <Button size="sm" className="relative" icon={Play} onClick={() => go({ documentId: last.id })}>Resume</Button>}
        </div>
      </div>
    </li>
  );
}

function Results({ query }: { query: string }) {
  const { library, go } = useApp();
  const text = useDeferredValue(query.trim());
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => ipc.search(text).then((h) => { if (live) setHits(h); }).catch(useApp.getState().fail), 120);
    return () => { live = false; clearTimeout(t); };
  }, [text]);
  const low = text.toLowerCase();
  const places = library.flatMap((s) => s.courses.flatMap((c) => [
    ...(c.name.toLowerCase().includes(low) ? [{ key: `c${c.id}`, title: c.name, sub: s.name, open: () => go({ semesterId: s.id, courseId: c.id }) }] : []),
    ...c.chapters.filter((h) => h.name.toLowerCase().includes(low)).map((h) => ({ key: `h${h.id}`, title: h.name, sub: c.name, open: () => go({ semesterId: s.id, courseId: c.id }) })),
    ...courseDocuments(c).filter((d) => d.title.toLowerCase().includes(low)).map((d) => ({ key: `d${d.id}`, title: d.title, sub: `${c.name}, lecture`, open: () => go({ documentId: d.id }) })),
  ])).slice(0, 12);
  if (!hits) return null;
  const row = "flex w-full items-center gap-4 rounded-xl px-4 py-3 text-left hover:bg-surface-2";
  return (
    <section aria-label="Search results" className="mt-8 grid gap-7">
      {!places.length && !hits.length && <p className="py-16 text-center text-ink-2">Nothing found for “{text}”. Slides become searchable after you first open them.</p>}
      {places.length > 0 && <div><h2 className="mb-2 text-[1rem]">Courses and chapters</h2>{places.map((p) => <button type="button" key={p.key} className={row} onClick={p.open}><span className="flex-1 truncate font-[540]">{p.title}</span><span className="text-[0.86rem] text-ink-3">{p.sub}</span></button>)}</div>}
      {hits.length > 0 && <div><h2 className="mb-2 text-[1rem]">Slides and notes</h2>{hits.map((h) => (
        <button type="button" key={`${h.kind}${h.documentId}-${h.slide}`} className={row} onClick={() => go({ documentId: h.documentId, slide: h.slide })}>
          {h.kind === "note" ? <StickyNote size={17} className="shrink-0 text-ink-3" aria-label="Note" /> : <FileText size={17} className="shrink-0 text-ink-3" aria-label="Slide" />}
          <span className="min-w-0 flex-1"><span className="line-clamp-1">{h.text}</span><span className="block truncate text-[0.84rem] text-ink-3">{h.course}, {h.title}, slide {h.slide}</span></span>
        </button>))}</div>}
    </section>
  );
}

export function Empty({ title, body, action, onAction }: { title: string; body: string; action: string; onAction: () => void }) {
  return (
    <div className="rise mt-6 grid justify-items-center gap-2 rounded-[1.6rem] border border-dashed border-line-strong px-6 py-14 text-center">
      <div className="mb-2 size-24"><Nib mood="curious" /></div><h2 className="text-[1.2rem]">{title}</h2><p className="mb-4 max-w-sm text-ink-2">{body}</p><Button tone="primary" onClick={onAction}>{action}</Button>
    </div>
  );
}
