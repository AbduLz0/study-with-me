import type { AiProvider } from "@/lib/types";

export interface ProviderInfo {
  id: AiProvider; name: string; blurb: string; keyPage: string | null; keyExample: string; cost: string;
  /** Offered in this order when the account has them. The first is used unless the student picks another. */
  models: { id: string; label: string }[];
  /** Hides models that cannot look at slides. */
  accepts: (id: string) => boolean;
}

export const PROVIDERS: Record<AiProvider, ProviderInfo> = {
  anthropic: {
    id: "anthropic", name: "Claude", blurb: "By Anthropic", keyPage: "https://platform.claude.com/settings/keys", keyExample: "sk-ant-…",
    cost: "You pay Anthropic for what you use. A Claude subscription does not include API credit.",
    models: [
      { id: "claude-opus-5-6", label: "Claude Opus 5.6 (recommended)" },
      { id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6 (about half the price)" },
      { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (lowest price)" },
    ],
    accepts: (id) => id.startsWith("claude-"),
  },
  openai: {
    id: "openai", name: "OpenAI", blurb: "Makers of ChatGPT", keyPage: "https://platform.openai.com/api-keys", keyExample: "sk-…",
    cost: "You pay OpenAI for what you use. A ChatGPT subscription does not include API credit.",
    models: [
      { id: "gpt-6.2-sol", label: "GPT-6.2 Sol (recommended)" },
      { id: "gpt-6.3-astra", label: "GPT-6.3 Astra (most capable)" },
      { id: "gpt-6-luna", label: "GPT-6 Luna (lowest price)" },
    ],
    accepts: (id) => /^gpt-[5-9]/.test(id) && !/audio|realtime|transcribe|tts|image|search|codex/.test(id),
  },
  gemini: {
    id: "gemini", name: "Gemini", blurb: "By Google", keyPage: "https://aistudio.google.com/apikey", keyExample: "AIza…",
    cost: "Google may offer some free use. Past that, you pay for what you use. Check their pricing page for current limits.",
    models: [{ id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (recommended)" }],
    accepts: (id) => /^gemini-/.test(id) && !/tts|image|audio|embedding|live|robotics|computer/.test(id),
  },
  custom: {
    id: "custom", name: "Another service", blurb: "Ollama, LM Studio, and others", keyPage: null, keyExample: "Leave empty if not needed",
    cost: "This depends on the service. Programs that run on your own computer are usually free. Pick a model that can see images.",
    models: [], accepts: () => true,
  },
};

export function modelChoices(provider: AiProvider, available: string[]): { id: string; label: string }[] {
  const info = PROVIDERS[provider];
  const known = info.models.filter((m) => !available.length || available.includes(m.id));
  const rest = available.filter((id) => info.accepts(id) && !info.models.some((m) => m.id === id)).sort().map((id) => ({ id, label: id }));
  return [...known, ...rest];
}
