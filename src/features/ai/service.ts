/** Everything the companion can be asked to do. Screens call these and never see a provider. */
import { z } from "zod";
import { appError } from "@/lib/errors";
import { ipc } from "@/lib/ipc";
import type { AiMessage, Basis, Selection, TeachStep } from "@/lib/types";
import type { LectureFile } from "@/features/documents/pdf";
import { chatSchema, lessonSchema, MAX_STEPS, readStep, type Space } from "@/features/teaching/lesson";
import type { TextLine } from "@/lib/types";
import { locate, useApp } from "@/stores/app";
import { getSettings, useSettings } from "@/stores/settings";
import { gather } from "./context";
import { finishedItems, parseReply, partialString } from "./partial-json";
import { ASK, chatRules, gradePrompt, quizPrompt, slideBrief, systemPrompt } from "./prompts";
import { PROVIDERS } from "./providers";

/** Makes sure there is a provider, a key and the student's permission before anything leaves the computer. */
export async function ensureReady() {
  const { ai } = getSettings();
  if (!ai.provider) throw appError("key_missing");
  if (ai.provider !== "custom" && !(await ipc.keyStatus(ai.provider)).present) throw appError("key_missing");
  if (!ai.consent.includes(ai.provider)) {
    const provider = ai.provider;
    const ok = await new Promise<boolean>((answer) => useApp.getState().set({ consentAsk: { provider: PROVIDERS[provider].name, answer } }));
    useApp.getState().set({ consentAsk: null });
    if (!ok) throw appError("consent");
    useSettings.getState().setIn("ai", { consent: [...getSettings().ai.consent, provider] });
  }
}

export const currentModel = () => {
  const { ai } = getSettings();
  return ai.provider ? ai.models[ai.provider] || PROVIDERS[ai.provider].models[0]?.id || "" : "";
};

const limits = () => { const { ai } = getSettings(); return PROVIDERS[ai.provider ?? "custom"].limits; };

interface Call { system: string; messages: AiMessage[]; schema: unknown; onText?: (all: string) => void; signal?: AbortSignal }

async function call({ system, messages, schema, onText, signal }: Call): Promise<string> {
  const { ai } = getSettings();
  if (!ai.provider) throw appError("key_missing");
  if (signal?.aborted) throw appError("cancelled");
  const id = crypto.randomUUID();
  const cancel = () => void ipc.aiCancel(id);
  signal?.addEventListener("abort", cancel);
  let all = "";
  const custom = ai.provider === "custom";
  // Small local models often ignore a schema, so the form is spelled out for them too.
  const form = custom ? `\n\nReply with one JSON object only, matching this JSON Schema:\n${JSON.stringify(schema)}` : "";
  try {
    const reply = await ipc.aiStream(
      id,
      { provider: ai.provider, model: currentModel(), baseUrl: custom ? ai.baseUrl : null, system: system + form, messages, schema, maxTokens: limits().reply },
      (t) => { all += t; onText?.(all); },
    );
    const now = getSettings().ai;
    useSettings.getState().setIn("ai", { requests: now.requests + 1, inputTokens: now.inputTokens + reply.inputTokens, outputTokens: now.outputTokens + reply.outputTokens });
    return reply.text;
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}

/** Sends a tiny message to confirm that the key, the model and the account's credit all work. */
export async function testConnection() {
  await call({ system: "Reply briefly.", messages: [{ role: "user", text: 'Set "ok" to true.' }], schema: { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"], additionalProperties: false } });
}

function learner(documentId: number) {
  const s = getSettings();
  const at = locate(useApp.getState().library, documentId);
  return {
    at,
    profile: { language: at?.course.language || s.voice.language, depth: at?.course.depth || s.companion.depth, personality: s.companion.personality, examFormat: at?.course.examFormat ?? null },
  };
}

async function slideMaterial(file: LectureFile, slide: number, selection?: Selection) {
  const { at, profile } = learner(file.id);
  const m = await gather(file, slide, { provider: getSettings().ai.provider!, model: currentModel(), images: limits().images }, selection);
  const brief = slideBrief({
    course: at?.course.name ?? "Not given", chapter: at?.chapter.name ?? "Not given", document: at?.document.title ?? "Lecture",
    slide, slideCount: file.pageCount, lines: m.lines, before: m.before, after: m.after, space: m.space, selection, maxLines: limits().lines, closeUp: m.images.length > 1,
  });
  return { ...m, brief, system: systemPrompt(profile) };
}

/** Hands over each step as soon as it is complete and valid, and never twice. */
export function stepReader(lines: TextLine[], space: Space, onStep: (s: TeachStep) => void) {
  let read = 0;
  let given = 0;
  return {
    feed(all: string) {
      const items = finishedItems(all, "steps");
      for (; read < items.length; read++) {
        const step = given < MAX_STEPS ? readStep(items[read], lines, space) : null;
        if (step) { given++; onStep(step); }
      }
      return given;
    },
  };
}

export interface TeachOptions { file: LectureFile; slide: number; selection?: Selection; onStep(step: TeachStep): void; signal: AbortSignal }

export async function teach({ file, slide, selection, onStep, signal }: TeachOptions): Promise<{ ask: string }> {
  await ensureReady();
  const m = await slideMaterial(file, slide, selection);
  const messages: AiMessage[] = [{ role: "user", text: `${m.brief}\n\n${selection ? ASK.region : ASK.slide}${limits().brief ? ` ${ASK.brief}` : ""}`, images: m.images }];
  for (let attempt = 0; ; attempt++) {
    const reader = stepReader(m.lines, m.space, onStep);
    let given = 0;
    try {
      const text = await call({ system: m.system, messages, schema: lessonSchema, signal, onText: (all) => { given = reader.feed(all); } });
      given = reader.feed(text);
      if (given) return { ask: partialString(text, "ask").slice(0, 200) };
      throw appError("reply_invalid");
    } catch (e) {
      const code = typeof e === "object" && e && "code" in e ? e.code : "";
      // One quiet second try, and only when nothing has been shown yet.
      if (code !== "reply_invalid" || given || attempt) throw e;
    }
  }
}

export interface ChatTurn { role: "user" | "assistant"; content: string; slide: number }
export interface ChatReply { reply: string; basis: Basis; steps: TeachStep[]; offerQuiz: boolean }
const HISTORY = 8;

export async function chat(o: { file: LectureFile; slide: number; history: ChatTurn[]; message: string; selection?: Selection; onText(t: string): void; signal: AbortSignal }): Promise<ChatReply> {
  await ensureReady();
  const m = await slideMaterial(o.file, o.slide, o.selection);
  const past = o.history.slice(-HISTORY);
  // Conversations must open with the student, but Nib's opening question still matters when they answer it.
  if (past[0]?.role === "assistant") past.unshift({ role: "user", content: "Explain this slide to me.", slide: past[0].slide });
  const messages: AiMessage[] = [
    ...past.map((t) => ({ role: t.role, text: t.role === "user" ? `(On slide ${t.slide}) ${t.content}` : t.content })),
    { role: "user", text: `${m.brief}\n\n${chatRules}\n\nStudent: ${o.message}`, images: m.images },
  ];
  const text = await call({ system: m.system, messages, schema: chatSchema, signal: o.signal, onText: (all) => o.onText(partialString(all, "reply")) });
  const reply = partialString(text, "reply").trim();
  if (!reply) throw appError("reply_invalid");
  const steps: TeachStep[] = [];
  stepReader(m.lines, m.space, (s) => steps.push(s)).feed(text);
  const whole = parseReply(text) as { basis?: string; offer_quiz?: boolean } | null;
  return { reply, steps, basis: whole?.basis === "slide" || whole?.basis === "extra" ? whole.basis : "unsure", offerQuiz: whole?.offer_quiz === true };
}

const str = (description: string) => ({ type: "string", description });
const quizSchema = {
  type: "object", required: ["questions"], additionalProperties: false,
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object", required: ["kind", "question", "options", "correct_option", "answer", "explanation", "slide"], additionalProperties: false,
        properties: {
          kind: { type: "string", enum: ["choice", "short"] }, question: str("The question"), options: { type: "array", items: { type: "string" } },
          correct_option: { type: "integer", description: "Zero-based position of the right option, or -1" }, answer: str("Model answer"), explanation: str("Why"), slide: { type: "integer" },
        },
      },
    },
  },
};
const quizQuestion = z.object({
  kind: z.enum(["choice", "short"]), question: z.string().min(3), options: z.array(z.string().min(1)), correct_option: z.number().int(),
  answer: z.string(), explanation: z.string(), slide: z.number().int(),
}).refine((q) => (q.kind === "choice" ? q.options.length >= 2 && q.options.length <= 6 && q.correct_option >= 0 && q.correct_option < q.options.length && new Set(q.options).size === q.options.length : q.answer.length > 0));
export type QuizQuestion = z.infer<typeof quizQuestion> & { documentId: number };

export interface QuizSource { file: LectureFile; slides: number[]; count: number; scope: string }

/** Keeps only sound questions. A broken one is dropped rather than shown. */
export const readQuiz = (raw: unknown) => {
  const list = z.object({ questions: z.array(z.unknown()) }).safeParse(raw);
  return list.success ? list.data.questions.flatMap((q) => { const r = quizQuestion.safeParse(q); return r.success ? [r.data] : []; }) : [];
};

export async function makeQuiz({ file, slides, count, scope }: QuizSource, signal: AbortSignal): Promise<QuizQuestion[]> {
  await ensureReady();
  const { profile } = learner(file.id);
  const texts: string[] = [];
  for (const n of slides) {
    const t = (await file.lines(n).catch((): TextLine[] => [])).map((l) => l.text).join("\n");
    if (t) texts.push(`[Slide ${n}]\n${t}`);
  }
  // Long chapters: shorten every slide evenly instead of cutting off the end.
  const each = Math.max(160, Math.floor(limits().material / Math.max(1, texts.length)));
  let images: string[] | undefined;
  if (slides.length === 1) images = [(await gather(file, slides[0]!, { provider: getSettings().ai.provider!, model: currentModel(), images: 1 })).images[0]!];
  if (!texts.length && !images) throw appError("quiz_no_text");
  const text = await call({
    system: systemPrompt(profile), signal, schema: quizSchema,
    messages: [{ role: "user", text: quizPrompt({ material: texts.map((t) => t.slice(0, each)).join("\n\n") || "(See the image.)", count, examFormat: profile.examFormat, scope }), images }],
  });
  const allowed = new Set(slides);
  const good = readQuiz(parseReply(text)).map((q) => ({ ...q, documentId: file.id, slide: allowed.has(q.slide) ? q.slide : slides[0]! }));
  if (!good.length) throw appError("reply_invalid");
  return good.slice(0, count);
}

const verdict = z.object({ verdict: z.enum(["right", "partly", "not_yet"]), feedback: z.string().min(1) });
export type Verdict = z.infer<typeof verdict>;

export async function grade(q: QuizQuestion, given: string, signal: AbortSignal): Promise<Verdict> {
  const text = await call({
    system: systemPrompt(learner(q.documentId).profile), signal, messages: [{ role: "user", text: gradePrompt(q.question, q.answer, given) }],
    schema: { type: "object", required: ["verdict", "feedback"], additionalProperties: false, properties: { verdict: { type: "string", enum: ["right", "partly", "not_yet"] }, feedback: { type: "string" } } },
  });
  const r = verdict.safeParse(parseReply(text));
  if (!r.success) throw appError("reply_invalid");
  return r.data;
}
