import { z } from "zod";

const text = (d: string) => z.string().catch(d);
const flag = (d: boolean) => z.boolean().catch(d);
const between = (lo: number, hi: number, d: number) => z.number().min(lo).max(hi).catch(d);
/** A group that fills in its own defaults, so older saved settings keep working. */
const group = <T extends z.ZodRawShape>(shape: T) => z.preprocess((v) => (v && typeof v === "object" ? v : {}), z.object(shape));

export const settingsSchema = group({
  onboarded: flag(false),
  theme: z.enum(["light", "evening"]).catch("light"),
  textSize: z.enum(["small", "regular", "large"]).catch("regular"),
  motion: z.enum(["full", "gentle", "none"]).catch("full"),
  startup: z.enum(["library", "resume"]).catch("library"),
  fit: z.enum(["slide", "width"]).catch("slide"),
  wheelTurnsPages: flag(true),
  hideControls: flag(true),
  farewell: flag(true),
  companion: group({
    visible: flag(true),
    personality: z.enum(["warm", "playful", "calm"]).catch("warm"),
    liveliness: z.enum(["still", "gentle", "lively"]).catch("gentle"),
    proactive: z.enum(["off", "few"]).catch("few"),
    depth: z.enum(["gentle", "balanced", "detailed"]).catch("balanced"),
    /** Position as a fraction of the free space, so it survives window resizing. */
    x: between(0, 1, 0.98),
    y: between(0, 1, 0.94),
    autoAdvance: flag(true),
    saveChat: flag(false),
  }),
  ai: group({
    provider: z.enum(["anthropic", "openai", "gemini", "groq", "deepseek", "openrouter", "custom"]).nullable().catch(null),
    models: z.record(z.string(), z.string()).catch({}),
    baseUrl: text(""),
    consent: z.array(z.string()).catch([]),
    requests: between(0, 1e12, 0),
    inputTokens: between(0, 1e15, 0),
    outputTokens: between(0, 1e15, 0),
  }),
  voice: group({
    enabled: flag(true),
    provider: z.enum(["system", "gemini", "elevenlabs"]).catch("system"),
    voices: z.record(z.string(), z.string()).catch({}),
    speed: between(0.6, 1.8, 1),
    volume: between(0, 1, 0.9),
    language: text("English"),
  }),
});
export type Settings = z.infer<typeof settingsSchema>;
export const defaults = (): Settings => settingsSchema.parse({});

export const LANGUAGES = ["English", "Arabic", "French", "Spanish", "German", "Turkish", "Urdu", "Hindi", "Indonesian", "Portuguese", "Chinese", "Japanese"];
/** Language codes used to suggest a matching voice. */
export const LANGUAGE_CODES: Record<string, string> = {
  English: "en", Arabic: "ar", French: "fr", Spanish: "es", German: "de", Turkish: "tr", Urdu: "ur", Hindi: "hi", Indonesian: "id", Portuguese: "pt", Chinese: "cmn", Japanese: "ja",
};

export const EXAM_FORMATS = [
  { id: "multiple-choice", label: "Multiple choice" }, { id: "short-answer", label: "Short answers" }, { id: "essay", label: "Essays" },
  { id: "calculation", label: "Calculations" }, { id: "practical", label: "Practical or lab" },
];
export const DEPTHS = [
  { id: "gentle", label: "Start from zero", hint: "Every term explained" }, { id: "balanced", label: "Balanced", hint: "Assumes the basics" }, { id: "detailed", label: "In depth", hint: "The full reasoning" },
];
