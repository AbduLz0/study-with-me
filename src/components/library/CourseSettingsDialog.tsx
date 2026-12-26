import { Check, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button, Dialog, Field } from "@/components/ui";
import { DEPTHS, EXAM_FORMATS, LANGUAGES } from "@/features/settings/schema";
import { COURSE_COLORS } from "@/lib/colors";
import { ipc } from "@/lib/ipc";
import type { Course, CourseSettings } from "@/lib/types";
import { useApp } from "@/stores/app";

export function CourseSettingsDialog({ course, onClose, onDelete }: { course: Course; onClose: () => void; onDelete: () => void }) {
  const { refresh, fail } = useApp();
  const [c, setC] = useState<CourseSettings>({ name: course.name, color: course.color, examFormat: course.examFormat, examDate: course.examDate, language: course.language, depth: course.depth });
  const edit = (p: Partial<CourseSettings>) => setC((v) => ({ ...v, ...p }));
  const save = () => ipc.updateCourse(course.id, c).then(refresh).then(onClose).catch(fail);
  return (
    <Dialog title="Course settings" onClose={onClose} footer={<><Button tone="danger" icon={Trash2} className="mr-auto" onClick={onDelete}>Delete course</Button><Button onClick={onClose}>Cancel</Button><Button tone="primary" disabled={!c.name.trim()} onClick={save}>Save</Button></>}>
      <div className="grid gap-5">
        <Field label="Name"><input data-autofocus className="field" maxLength={160} value={c.name} onChange={(e) => edit({ name: e.target.value })} /></Field>
        <div role="radiogroup" aria-label="Color" className="flex gap-2.5">
          {COURSE_COLORS.map((k) => <button key={k.id} type="button" role="radio" aria-checked={c.color === k.id} aria-label={k.name} onClick={() => edit({ color: k.id })} className="grid size-9 place-items-center rounded-full text-white transition hover:scale-105" style={{ background: k.value }}>{c.color === k.id && <Check size={17} strokeWidth={3} aria-hidden />}</button>)}
        </div>
        <p className="border-t border-line pt-4 text-[0.9rem] text-ink-2">Everything below is optional. It helps Nib explain things the way you'll need them.</p>
        <div className="grid grid-cols-2 gap-4">
          <Field label="How are you assessed?"><select className="field" value={c.examFormat ?? ""} onChange={(e) => edit({ examFormat: e.target.value || null })}><option value="">Not set</option>{EXAM_FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select></Field>
          <Field label="Exam date"><input type="date" className="field" value={c.examDate ?? ""} onChange={(e) => edit({ examDate: e.target.value || null })} /></Field>
          <Field label="Explain in"><select className="field" value={c.language ?? ""} onChange={(e) => edit({ language: e.target.value || null })}><option value="">Same as my settings</option>{LANGUAGES.map((l) => <option key={l}>{l}</option>)}</select></Field>
          <Field label="Teaching depth"><select className="field" value={c.depth ?? ""} onChange={(e) => edit({ depth: e.target.value || null })}><option value="">Same as my settings</option>{DEPTHS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></Field>
        </div>
      </div>
    </Dialog>
  );
}
