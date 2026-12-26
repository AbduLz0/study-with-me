/** The contract between the AI and the drawing layer. The AI only ever fills in this form; nothing it returns is run. */
import { z } from "zod";
import { boxSize, pad, tidyBox } from "@/features/annotations/geometry";
import { ACTION_TYPES, type Box, type InkColor, type TeachAction, type TeachStep, type TextLine } from "@/lib/types";

export const INKS: InkColor[] = ["blue", "yellow", "mint", "peach", "lavender"];
export const MAX_STEPS = 12;
const MAX_ACTIONS = 6;

/** The picture size the AI measures in. Its answers are divided by this to get slide fractions. */
export interface Space { width: number; height: number }

const orNull = (s: object) => ({ anyOf: [s, { type: "null" }] });
const object = (properties: Record<string, object>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const text = (description: string) => ({ type: "string", description });
const maybeText = (description: string) => ({ type: ["string", "null"], description });

const boxSchema = (description: string) => orNull({ ...object({ x1: { type: "number" }, y1: { type: "number" }, x2: { type: "number" }, y2: { type: "number" } }), description });

const actionSchema = object({
  type: { type: "string", enum: [...ACTION_TYPES] },
  line: maybeText("Id of a text line from the list, such as L3. Best choice when the target is text."),
  phrase: maybeText("Exact words inside that line, when only part of it matters."),
  box: boxSchema("Target area in image coordinates, for diagrams and anything that is not a listed text line."),
  to_line: maybeText("For arrow and line: the text line it ends at."),
  to_box: boxSchema("For arrow and line: the area it ends at."),
  text: maybeText("Words for a label (at most 6) or the digit for a number."),
  color: { type: "string", enum: INKS },
  cue: maybeText("Words copied from this step's speech. The drawing appears when they are spoken."),
});

export const stepSchema = object({
  speech: text("What you say in this step: one to three short spoken sentences."),
  basis: { type: "string", enum: ["slide", "extra", "unsure"], description: "slide: shown on the slide. extra: background knowledge that is not on the slide. unsure: you are not certain." },
  actions: { type: "array", items: actionSchema },
});

export const lessonSchema = object({ steps: { type: "array", items: stepSchema }, ask: text("One short, friendly closing question.") });

export const chatSchema = object({
  reply: text("Your answer in plain conversational text."),
  basis: { type: "string", enum: ["slide", "extra", "unsure"] },
  steps: { type: "array", items: stepSchema, description: "Fill this in only when pointing at the slide would help. Otherwise leave it empty." },
  offer_quiz: { type: "boolean", description: "True only when the student asked to be quizzed." },
});

const num = z.number().finite();
const rawBox = z.object({ x1: num, y1: num, x2: num, y2: num }).nullish().catch(null);
const maybe = z.string().nullish().catch(null);
const rawAction = z.object({
  type: z.enum(ACTION_TYPES), line: maybe, phrase: maybe, box: rawBox, to_line: maybe, to_box: rawBox, text: maybe,
  color: z.enum(["blue", "yellow", "mint", "peach", "lavender"]).catch("blue"), cue: maybe,
});
const rawStep = z.object({ speech: z.string().trim().min(1).max(1200), basis: z.enum(["slide", "extra", "unsure"]).catch("unsure"), actions: z.array(z.unknown()).catch([]) });

const plain = (s: string) => s.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function lineBox(lines: TextLine[], id: string | null | undefined, phrase?: string | null): Box | null {
  const n = /^L?(\d+)$/i.exec(id?.trim() ?? "");
  const line = n ? lines[Number(n[1]) - 1] : undefined;
  if (!line) return null;
  if (phrase) {
    const at = line.text.toLowerCase().indexOf(phrase.toLowerCase().trim());
    // Letters differ in width, so this is a close estimate rather than an exact word box.
    if (at >= 0 && !/[\u0590-\u08ff]/.test(line.text)) {
      const w = line.box[2] - line.box[0];
      const len = line.text.length;
      return [line.box[0] + (w * at) / len, line.box[1], line.box[0] + (w * (at + phrase.trim().length)) / len, line.box[3]];
    }
  }
  return line.box;
}

function areaBox(b: z.infer<typeof rawBox>, space: Space): Box | null {
  if (!b) return null;
  // A box mostly outside the picture is a mistake, not something to squeeze into a corner.
  const xs = [b.x1 / space.width, b.x2 / space.width];
  const ys = [b.y1 / space.height, b.y2 / space.height];
  if (Math.min(...xs, ...ys) < -0.15 || Math.max(...xs, ...ys) > 1.15) return null;
  return tidyBox([xs[0]!, ys[0]!, xs[1]!, ys[1]!]);
}

/** Checks one drawing. Returns null for anything that could not be placed sensibly. */
export function readAction(raw: unknown, speech: string, lines: TextLine[], space: Space): TeachAction | null {
  const parsed = rawAction.safeParse(raw);
  if (!parsed.success) return null;
  const a = parsed.data;
  let box = lineBox(lines, a.line, a.phrase) ?? areaBox(a.box, space);
  if (!box) return null;
  const { w, h } = boxSize(box);
  const isMark = a.type === "point" || a.type === "label" || a.type === "number" || a.type === "arrow" || a.type === "line";
  if (!isMark && (w < 0.004 || h < 0.004)) return null;
  if (a.type === "circle" || a.type === "rectangle") {
    if (w > 0.97 && h > 0.97) return null;
    box = pad(box, 0.008, 0.012);
  }
  if (a.type === "spotlight") box = pad(box, 0.012, 0.018);
  const label = a.text?.replace(/\s+/g, " ").trim().slice(0, a.type === "number" ? 2 : 48);
  if ((a.type === "label" || a.type === "number") && !label) return null;
  let to: Box | undefined;
  if (a.type === "arrow" || a.type === "line") {
    to = lineBox(lines, a.to_line) ?? areaBox(a.to_box, space) ?? undefined;
    if (!to) return null;
  }
  const cue = a.cue ? plain(a.cue) : "";
  const said = plain(speech);
  const found = cue ? said.indexOf(cue) : -1;
  return { type: a.type, box, to, text: label || undefined, color: a.color, at: found > 0 ? Math.min(0.92, found / said.length) : 0 };
}

export function readStep(raw: unknown, lines: TextLine[], space: Space): TeachStep | null {
  const parsed = rawStep.safeParse(raw);
  if (!parsed.success) return null;
  const { speech, basis } = parsed.data;
  const actions = parsed.data.actions.slice(0, MAX_ACTIONS).map((a) => readAction(a, speech, lines, space)).filter((a): a is TeachAction => !!a);
  return { speech: speech.replace(/[*_`#]+/g, "").replace(/\s+/g, " ").trim(), basis, actions: actions.sort((x, y) => x.at - y.at) };
}
