import { openUrl } from "@tauri-apps/plugin-opener";
import { ArrowLeft, CheckCircle2, ExternalLink, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Button, Dialog, Field, IconButton } from "@/components/ui";
import { modelChoices, PROVIDERS } from "@/features/ai/providers";
import { testConnection } from "@/features/ai/service";
import { friendly } from "@/lib/errors";
import { ipc } from "@/lib/ipc";
import type { AiProvider } from "@/lib/types";
import { useApp } from "@/stores/app";
import { getSettings, useSettings } from "@/stores/settings";
import { Nib } from "./Nib";

/** Connects an AI service: pick one, paste a key, check it. Used in onboarding, in Settings and on first use. */
export function SetupWizard({ onDone, start }: { onDone: () => void; start?: AiProvider }) {
  const { settings, setIn } = useSettings();
  const [provider, setProvider] = useState<AiProvider | null>(start ?? null);
  const [key, setKey] = useState("");
  const [address, setAddress] = useState(settings.ai.baseUrl || "http://localhost:11434");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [models, setModels] = useState<{ id: string; label: string }[] | null>(null);
  const [done, setDone] = useState<{ remembered: boolean } | null>(null);
  const info = provider && PROVIDERS[provider];

  async function connect() {
    if (!provider || !info) return;
    setBusy(true);
    setError("");
    const before = getSettings().ai;
    try {
      const saved = key.trim() ? await ipc.setKey(provider, key) : await ipc.keyStatus(provider);
      const available = await ipc.aiModels(provider, provider === "custom" ? address : null);
      const choices = modelChoices(provider, available);
      const chosen = models && choices.some((m) => m.id === before.models[provider]) ? before.models[provider]! : choices[0]?.id;
      if (!chosen) throw { code: "model_missing" };
      setIn("ai", { provider, baseUrl: provider === "custom" ? address : before.baseUrl, models: { ...before.models, [provider]: chosen } });
      setModels(choices);
      await testConnection();
      setDone({ remembered: saved.persisted || !saved.present });
      setKey("");
    } catch (e) {
      setError(friendly(e).message);
    } finally { setBusy(false); }
  }

  if (done && info) return (
    <div className="grid justify-items-center gap-3 text-center">
      <div className="size-28"><Nib mood="celebrating" /></div>
      <h3 className="flex items-center gap-2 text-[1.2rem]"><CheckCircle2 size={21} className="text-mint" aria-hidden />Nib is connected</h3>
      <p className="max-w-sm text-ink-2">Open a lecture, click Nib, and choose “Explain an area”.</p>
      {!done.remembered && <p className="max-w-md rounded-xl bg-peach-soft px-4 py-3 text-[0.9rem] text-peach-ink">This computer has no password store we can use, so the key is only kept until you close the app. On Linux, installing gnome-keyring fixes that.</p>}
      <Button tone="primary" className="mt-2" data-autofocus onClick={onDone}>Great</Button>
    </div>
  );

  if (!info) return (
    <div>
      <p className="mb-5 text-ink-2">Nib thinks with an AI service that you choose. You connect it with a <strong className="font-[600] text-ink">key</strong>: a long password that lets this app use your account there. Which one would you like?</p>
      <div className="grid grid-cols-2 gap-3">
        {Object.values(PROVIDERS).map((p) => (
          <button key={p.id} type="button" onClick={() => { setProvider(p.id); setError(""); setModels(null); }} className="rounded-2xl border border-line-strong px-4 py-3 text-left last:col-span-2 transition hover:border-accent hover:bg-accent-soft">
            <span className="block font-[600]">{p.name}</span><span className="text-[0.88rem] text-ink-2">{p.blurb}</span>
          </button>
        ))}
      </div>
      <p className="mt-4 text-[0.87rem] text-ink-3">Not sure? Any of the first three explains well. Groq has a free plan to try. Reading slides, notes and bookmarks never need this.</p>
    </div>
  );

  return (
    <div className="grid gap-5">
      <div className="flex items-center gap-2"><IconButton icon={ArrowLeft} label="Choose another" className="-ml-2" onClick={() => { setProvider(null); setKey(""); setError(""); }} /><h3 className="text-[1.05rem]">{info.name}</h3></div>
      {info.keyPage && (
        <ol className="grid gap-2 rounded-2xl bg-surface-2 px-5 py-4 text-[0.93rem]">
          <li className="flex flex-wrap items-center gap-x-3 gap-y-2">1. Open the {info.name} key page and sign in.<Button size="sm" icon={ExternalLink} onClick={() => void openUrl(info.keyPage!)}>Open key page</Button></li>
          <li>2. Create a new key and copy it. You may need to add credit first.</li><li>3. Paste it here.</li>
        </ol>
      )}
      {provider === "custom" && <Field label="Server address" hint="Ollama uses http://localhost:11434. LM Studio uses http://localhost:1234."><input className="field" value={address} spellCheck={false} onChange={(e) => setAddress(e.target.value)} /></Field>}
      <Field label={provider === "custom" ? "Key (if your server needs one)" : "Your key"} hint="Kept in your computer's password store, never in our files.">
        <span className="relative block">
          <input data-autofocus className="field pr-11 font-mono text-[0.88rem]" type={show ? "text" : "password"} autoComplete="off" spellCheck={false} placeholder={info.keyExample} value={key} onChange={(e) => setKey(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !busy && (key.trim() || provider === "custom") && void connect()} />
          <span className="absolute top-0.5 right-0.5"><IconButton icon={show ? EyeOff : Eye} label={show ? "Hide key" : "Show key"} size={16} className="tip-end" onClick={() => setShow(!show)} /></span>
        </span>
      </Field>
      {models && models.length > 1 && <Field label="Model"><select className="field" value={settings.ai.models[info.id] ?? ""} onChange={(e) => setIn("ai", { models: { ...settings.ai.models, [info.id]: e.target.value } })}>{models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select></Field>}
      {error && <p role="alert" className="rounded-xl bg-peach-soft px-4 py-3 text-[0.92rem] text-peach-ink">{error}</p>}
      <p className="text-[0.87rem] text-ink-3">{info.cost}</p>
      <Button tone="primary" disabled={busy || (provider !== "custom" && !key.trim() && !models)} onClick={() => void connect()}>{busy ? <><LoaderCircle size={17} className="animate-spin" aria-hidden />Checking…</> : "Connect"}</Button>
    </div>
  );
}

export function SetupDialog() {
  const close = () => useApp.getState().set({ setupOpen: false });
  return <Dialog title="Connect Nib" onClose={close} width={560}><SetupWizard onDone={close} /></Dialog>;
}
