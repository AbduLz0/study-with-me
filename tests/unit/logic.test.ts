import { describe, expect, it, vi } from "vitest";
import { highlightBoxes, tidyBox, toSlide } from "@/features/annotations/geometry";
import { finishedItems, parseReply, partialString } from "@/features/ai/partial-json";
import { modelChoices } from "@/features/ai/providers";
import { groupLines, type TextPiece } from "@/features/documents/lines";
import { defaults, settingsSchema } from "@/features/settings/schema";
import { readAction, readStep } from "@/features/teaching/lesson";
import { friendly } from "@/lib/errors";
import { guessNames } from "@/lib/names";
import type { TextLine } from "@/lib/types";

vi.mock("@/lib/ipc", () => ({ ipc: {} }));
vi.mock("@/features/documents/pdf", () => ({ LectureFile: class {}, toJpeg: () => "" }));
const { readQuiz, stepReader } = await import("@/features/ai/service");
const { pictureSize, spaceFor } = await import("@/features/ai/context");

const lines: TextLine[] = [{ text: "Public key encryption", box: [0.1, 0.1, 0.5, 0.15] }, { text: "Private key", box: [0.1, 0.3, 0.3, 0.35] }];
const space = { width: 1000, height: 500 };
const act = (o: object, speech = "First look at the public key now") =>
  readAction({ type: "circle", line: null, phrase: null, box: null, to_line: null, to_box: null, text: null, color: "blue", cue: null, ...o }, speech, lines, space);

describe("AI drawings are checked before they reach the slide", () => {
  it("turns pixels into slide fractions", () => {
    expect(act({ type: "highlight", box: { x1: 100, y1: 50, x2: 300, y2: 100 } })?.box).toEqual([0.1, 0.1, 0.3, 0.2]);
  });
  it("uses the real position of a text line, and of a phrase inside it", () => {
    expect(act({ type: "highlight", line: "L2" })?.box).toEqual(lines[1]!.box);
    const b = act({ type: "underline", line: "L1", phrase: "public" })!.box;
    expect(b[0]).toBeCloseTo(0.1);
    expect(b[2]).toBeLessThan(0.25);
  });
  it("drops anything it cannot place", () => {
    expect(act({})).toBeNull();
    expect(act({ line: "L99" })).toBeNull();
    expect(act({ box: { x1: 4000, y1: 0, x2: 5000, y2: 10 } })).toBeNull();
    expect(act({ box: { x1: NaN, y1: 0, x2: 1, y2: 1 } })).toBeNull();
    expect(act({ type: "run_script", line: "L1" })).toBeNull();
    expect(act({ type: "arrow", line: "L1" })).toBeNull();
    expect(act({ type: "label", line: "L1" })).toBeNull();
    expect(act({ box: { x1: 0, y1: 0, x2: 1000, y2: 500 } })).toBeNull();
  });
  it("times a drawing to the words it belongs to", () => {
    expect(act({ line: "L1", cue: "Public key" })!.at).toBeGreaterThan(0.4);
    expect(act({ line: "L1", cue: "never said" })!.at).toBe(0);
  });
  it("keeps a step whose drawings are all bad, because the words still help", () => {
    expect(readStep({ speech: "Hello **there**", basis: "wat", actions: [{ type: "circle" }, 7] }, lines, space)).toEqual({ speech: "Hello there", basis: "unsure", actions: [] });
    expect(readStep({ speech: " ", actions: [] }, lines, space)).toBeNull();
  });
});

describe("reading a reply while it arrives", () => {
  const full = JSON.stringify({ steps: [{ speech: 'a "}" b', actions: [{ x: [1] }] }, { speech: "two", actions: [] }], ask: "Say \"hi\"? \\ ok é" });
  it("gives each step exactly once, however the text is cut", () => {
    for (const size of [1, 7, 50]) {
      const got: string[] = [];
      const r = stepReader([], space, (s) => got.push(s.speech));
      for (let i = size; i < full.length + size; i += size) r.feed(full.slice(0, i));
      expect(got).toEqual(['a "}" b', "two"]);
    }
  });
  it("shows growing text without broken characters", () => {
    for (let i = 0; i <= full.length; i++) expect("Say \"hi\"? \\ ok é".startsWith(partialString(full.slice(0, i), "ask"))).toBe(true);
    expect(partialString(full, "ask")).toBe("Say \"hi\"? \\ ok é");
  });
  it("is not fooled by the same key deeper down", () => {
    expect(finishedItems('{"a":{"steps":[{"n":1}]},"steps":[{"n":2}]}', "steps")).toEqual([{ n: 2 }]);
  });
  it("accepts a fenced reply and rejects nonsense", () => {
    expect(parseReply('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseReply("sorry")).toBeNull();
  });
});

describe("quiz checks", () => {
  const q = { kind: "choice", question: "Which one?", options: ["a", "b"], correct_option: 1, answer: "b", explanation: "x", slide: 1 };
  it("drops questions that cannot be answered correctly", () => {
    expect(readQuiz({ questions: [q, { ...q, correct_option: 5 }, { ...q, options: ["a", "a"] }, { ...q, kind: "short", answer: "" }] })).toHaveLength(1);
    expect(readQuiz(null)).toEqual([]);
  });
});

describe("text lines", () => {
  const piece = (text: string, x: number, y: number, width: number, eol = false): TextPiece => ({ text, matrix: [10, 0, 0, -10, x, y], width, eol });
  it("joins a line and keeps columns apart", () => {
    const got = groupLines([piece("Public", 10, 50, 30), piece(" ", 40, 50, 3), piece("key", 43, 50, 15, true), piece("Column", 150, 50, 30)], 200, 100);
    expect(got.map((l) => l.text)).toEqual(["Public key", "Column"]);
    expect(got[0]!.box[0]).toBeCloseTo(0.05);
    expect(got[0]!.box[2]).toBeCloseTo(0.29);
  });
});

describe("selection and highlighting", () => {
  it("maps a click to the same slide point at any zoom", () => {
    const at = (left: number, top: number, width: number) => toSlide(left + width * 0.3, top + (width / 2) * 0.6, { left, top, width, height: width / 2 });
    for (const p of [at(0, 0, 400), at(-812.5, 33.3, 2711)]) { expect(p.x).toBeCloseTo(0.3); expect(p.y).toBeCloseTo(0.6); }
  });
  it("orders corners and stays on the slide", () => expect(tidyBox([0.9, 1.4, 0.2, -1])).toEqual([0.2, 0, 0.9, 1]));
  it("snaps to text, or keeps the stroke on a picture", () => {
    expect(highlightBoxes(lines, [0.2, 0.11, 0.4, 0.14])).toEqual([[0.2, 0.1, 0.4, 0.15]]);
    expect(highlightBoxes(lines, [0.6, 0.6, 0.9, 0.8])).toEqual([[0.6, 0.6, 0.9, 0.8]]);
  });
});

describe("chapter names from filenames", () => {
  it.each([
    ["Ch03_Public-Key Cryptography.pptx", "Chapter 3: Public-Key Cryptography"], ["Lecture 5 - TCP.pdf", "Lecture 5: TCP"], ["week2.pdf", "Week 2"],
    ["04. Hash Functions (1).pdf", "Hash Functions"], ["CS101-lec07-Trees_final.pdf", "Lecture 7: Trees"], ["Databases.pdf", "Databases"], ["2024 Review.pdf", "2024 Review"],
    ["محاضرة التشفير.pdf", "محاضرة التشفير"],
  ])("%s", (file, chapter) => expect(guessNames(file).chapter).toBe(chapter));
});

describe("settings, pictures and messages", () => {
  it("survives damaged or older settings", () => {
    expect(settingsSchema.parse(null)).toEqual(defaults());
    const s = settingsSchema.parse({ theme: "neon", voice: { speed: 99, volume: 0.2 }, companion: "x" });
    expect(s).toMatchObject({ theme: "light", voice: { speed: 1, volume: 0.2 }, companion: { visible: true } });
  });
  it("keeps pictures under every provider's resize limit", () => {
    for (const [w, h] of [[960, 540], [720, 540], [612, 792], [3000, 400]] as const) {
      const s = pictureSize(w, h);
      expect(Math.max(s.width, s.height)).toBeLessThanOrEqual(1568);
      expect(Math.ceil(s.width / 28) * Math.ceil(s.height / 28)).toBeLessThanOrEqual(1568);
      expect(s.width / s.height).toBeCloseTo(w / h, 1);
    }
  });
  it("never shows a raw error", () => {
    expect(friendly(new Error("HTTP 401")).message).not.toContain("401");
    expect(friendly({ code: "key_invalid" }).recovery).toBe("ai-settings");
  });
  it("only offers models the account has", () => {
    expect(modelChoices("anthropic", ["claude-sonnet-5-6", "claude-x"]).map((m) => m.id)).toEqual(["claude-sonnet-5-6", "claude-x"]);
  });
  it("leaves out models that cannot see slides", () => {
    expect(modelChoices("groq", ["openai/gpt-oss-120b", "whisper-large-v3", "qwen/qwen3-32b", "qwen/qwen3.8-27b"]).map((m) => m.id)).toEqual(["qwen/qwen3.8-27b"]);
    expect(modelChoices("deepseek", ["deepseek-v4-pro", "deepseek-flash"]).map((m) => m.id)).toEqual(["deepseek-flash"]);
  });
  it("measures on the grid each model expects", () => {
    const picture = { width: 1540, height: 866 };
    expect(spaceFor("anthropic", "claude-sonnet-5-6", picture)).toBe(picture);
    expect(spaceFor("openrouter", "anthropic/claude-sonnet-5.6", picture)).toBe(picture);
    for (const [p, m] of [["groq", "qwen/qwen3.8-27b"], ["openrouter", "google/gemini-3.8-flash"]] as const) expect(spaceFor(p, m, picture)).toEqual({ width: 1000, height: 1000 });
  });
});
