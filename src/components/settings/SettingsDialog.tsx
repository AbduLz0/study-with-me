import { save } from "@tauri-apps/plugin-dialog";
import { AudioLines, BookOpen, Droplet, Folder, KeyRound, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Nib } from "@/components/companion/Nib";
import { SetupWizard } from "@/components/companion/SetupWizard";
import { Button, Confirm, Dialog, Field, Segmented, Switch } from "@/components/ui";
import { modelChoices, PROVIDERS } from "@/features/ai/providers";
import { testConnection } from "@/features/ai/service";
import { DEPTHS, LANGUAGE_CODES, LANGUAGES } from "@/features/settings/schema";
import { VoiceSpeaker } from "@/features/voice/speakers";
import { friendly } from "@/lib/errors";
import { ipc } from "@/lib/ipc";
import type { KeyStatus, Voice, VoiceProvider } from "@/lib/types";
import { useApp, type SettingsSection } from "@/stores/app";
import { useCompanion } from "@/stores/companion";
import { useSettings } from "@/stores/settings";

const SECTIONS: { id: SettingsSection; label: string; icon: LucideIcon }[] = [
  { id: "general", label: "General", icon: SlidersHorizontal }, { id: "study", label: "Study", icon: BookOpen }, { id: "companion", label: "Nib", icon: Droplet },
  { id: "ai", label: "AI connection", icon: KeyRound }, { id: "voice", label: "Voice", icon: AudioLines }, { id: "privacy", label: "Privacy and storage", icon: Folder },
];

export function SettingsDialog() {
  const { settingsOpen, openSettings } = useApp();
  const section = settingsOpen ?? "general";
  const Body = { general: General, study: Study, companion: Companion, ai: Ai, voice: VoiceSection, privacy: Privacy }[section];
  return (
    <Dialog title="Settings" onClose={() => openSettings(null)} width={820} className="h-[min(620px,92vh)]">
      <div className="grid min-h-full grid-cols-[11.5rem_1fr] gap-7">
        <nav aria-label="Settings sections" className="sticky top-0 grid content-start gap-1 self-start">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" aria-current={id === section ? "page" : undefined} onClick={() => openSettings(id)} className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[0.92rem] transition-colors ${id === section ? "bg-accent-soft font-[560] text-accent-strong" : "text-ink-2 hover:bg-surface-2"}`}><Icon size={17} strokeWidth={1.9} aria-hidden />{label}</button>
          ))}
        </nav>
        <div key={section} className="min-w-0 pb-4" style={{ animation: "appear 160ms" }}><Body /></div>
      </div>
    </Dialog>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <div className="flex min-h-14 items-center justify-between gap-6 border-b border-line py-3 last:border-0"><div><div className="font-[540]">{label}</div>{hint && <div className="text-[0.85rem] text-ink-3">{hint}</div>}</div><div className="shrink-0">{children}</div></div>;
}

function General() {
  const { settings: s, set } = useSettings();
  return <>
    <Row label="Appearance" hint="Evening is warmer and easier on tired eyes. Slides stay the same."><Segmented label="Appearance" value={s.theme} onChange={(theme) => set({ theme })} options={[{ id: "light", label: "Light" }, { id: "evening", label: "Evening" }]} /></Row>
    <Row label="Text size"><Segmented label="Text size" value={s.textSize} onChange={(textSize) => set({ textSize })} options={[{ id: "small", label: "Small" }, { id: "regular", label: "Regular" }, { id: "large", label: "Large" }]} /></Row>
    <Row label="Animation" hint="Your system's reduced motion setting always wins."><Segmented label="Animation" value={s.motion} onChange={(motion) => set({ motion })} options={[{ id: "full", label: "Full" }, { id: "gentle", label: "Gentle" }, { id: "none", label: "None" }]} /></Row>
    <Row label="When the app opens"><Segmented label="When the app opens" value={s.startup} onChange={(startup) => set({ startup })} options={[{ id: "library", label: "Show my courses" }, { id: "resume", label: "Open my last lecture" }]} /></Row>
    <Row label="Say goodbye" hint="A quick note of where you stopped when you close the app."><Switch label="Say goodbye" checked={s.farewell} onChange={(farewell) => set({ farewell })} /></Row>
  </>;
}

function Study() {
  const { settings: s, set } = useSettings();
  return <>
    <Row label="New lectures open" hint="Each lecture then remembers how you left it."><Segmented label="New lectures open" value={s.fit} onChange={(fit) => set({ fit })} options={[{ id: "slide", label: "Whole slide" }, { id: "width", label: "Full width" }]} /></Row>
    <Row label="Scroll to change slides" hint="Use the mouse wheel or touchpad to move between slides."><Switch label="Scroll to change slides" checked={s.wheelTurnsPages} onChange={(wheelTurnsPages) => set({ wheelTurnsPages })} /></Row>
    <Row label="Hide controls while reading" hint="They come back when you move the mouse."><Switch label="Hide controls while reading" checked={s.hideControls} onChange={(hideControls) => set({ hideControls })} /></Row>
    <p className="mt-5 text-[0.9rem] text-ink-2">Your place, notes, highlights and progress save by themselves as you go.</p>
    <h3 className="mt-7 mb-2 text-[1rem]">Keyboard</h3>
    <dl className="grid grid-cols-2 gap-x-8 text-[0.89rem]">
      {[["Next or previous slide", "→  ←"], ["First or last slide", "Home  End"], ["Zoom", "+  −  0"], ["Talk to Nib", "C"], ["Explain an area", "E"], ["Highlight", "H"], ["Bookmark", "B"], ["Notes", "N"], ["All slides", "T"], ["Find in lecture", "Ctrl F"], ["Focus mode", "F"], ["Full screen", "F11"]].map(([a, b]) => <div key={a} className="flex justify-between border-b border-line py-1.5"><dt className="text-ink-2">{a}</dt><dd className="font-[540]">{b}</dd></div>)}
    </dl>
  </>;
}

function Companion() {
  const { settings: { companion: c }, setIn } = useSettings();
  const set = (p: Partial<typeof c>) => setIn("companion", p);
  return <>
    <div className="mb-2 flex items-center gap-5 rounded-2xl bg-surface-2 px-5 py-4"><div className="size-20 shrink-0"><Nib mood="happy" liveliness={c.liveliness} /></div><p className="text-ink-2">Drag Nib anywhere in a lecture. It stays where you put it.</p></div>
    <Row label="Show Nib" hint="When hidden, bring Nib back from the reader's top bar."><Switch label="Show Nib" checked={c.visible} onChange={(visible) => set({ visible })} /></Row>
    <Row label="Personality"><Segmented label="Personality" value={c.personality} onChange={(personality) => set({ personality })} options={[{ id: "warm", label: "Warm" }, { id: "playful", label: "Playful" }, { id: "calm", label: "Calm" }]} /></Row>
    <Row label="Teaching depth" hint={DEPTHS.find((d) => d.id === c.depth)?.hint}><Segmented label="Teaching depth" value={c.depth} onChange={(depth) => set({ depth })} options={DEPTHS as { id: typeof c.depth; label: string }[]} /></Row>
    <Row label="Move on by itself" hint="Turn off to press Next after each step."><Switch label="Move on by itself" checked={c.autoAdvance} onChange={(autoAdvance) => set({ autoAdvance })} /></Row>
    <Row label="Movement"><Segmented label="Movement" value={c.liveliness} onChange={(liveliness) => set({ liveliness })} options={[{ id: "still", label: "Still" }, { id: "gentle", label: "Gentle" }, { id: "lively", label: "Lively" }]} /></Row>
    <Row label="Little messages" hint="A welcome back, a finished chapter, one break reminder."><Switch label="Little messages" checked={c.proactive === "few"} onChange={(v) => set({ proactive: v ? "few" : "off" })} /></Row>
  </>;
}

function Ai() {
  const { settings: { ai }, setIn } = useSettings();
  const [status, setStatus] = useState<KeyStatus | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [changing, setChanging] = useState(false);
  const [test, setTest] = useState<{ busy?: boolean; ok?: boolean; message?: string }>({});
  const p = ai.provider;
  useEffect(() => {
    if (!p || changing) return;
    let live = true;
    void ipc.keyStatus(p).then((s) => {
      if (!live) return;
      setStatus(s);
      if (s.present || p === "custom") ipc.aiModels(p, p === "custom" ? ai.baseUrl : null).then((m) => live && setModels(m), () => {});
    }).catch(() => {});
    return () => { live = false; };
  }, [p, changing, ai.baseUrl]);

  if (!p || changing || (status && !status.present && p !== "custom")) return <SetupWizard onDone={() => { setChanging(false); setStatus(null); }} />;
  const info = PROVIDERS[p];
  const choices = modelChoices(p, models);
  const current = ai.models[p] ?? choices[0]?.id ?? "";
  const check = () => {
    setTest({ busy: true });
    testConnection().then(() => setTest({ ok: true, message: "Everything works." }), (e) => setTest({ ok: false, message: friendly(e).message }));
  };
  return <>
    <Row label={info.name} hint={status?.present ? `Key ending in ${status.hint || "…"}${status.persisted ? "" : ", kept until you close the app"}` : "No key needed"}>
      <div className="flex gap-2"><Button size="sm" onClick={() => setChanging(true)}>Change</Button>{status?.present && <Button size="sm" tone="danger" onClick={() => void ipc.deleteKey(p).then(() => { setIn("ai", { provider: null }); setStatus(null); })}>Remove key</Button>}</div>
    </Row>
    <Row label="Model" hint="The recommended one suits most lectures."><select aria-label="Model" className="field max-w-64" value={current} onChange={(e) => { setIn("ai", { models: { ...ai.models, [p]: e.target.value } }); setTest({}); }}>{!choices.some((c) => c.id === current) && <option value={current}>{current}</option>}{choices.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select></Row>
    <Row label="Connection" hint="Sends one tiny message."><div className="flex items-center gap-3">{test.message && <span role="status" className={`max-w-64 text-right text-[0.88rem] ${test.ok ? "text-mint-ink" : "text-peach-ink"}`}>{test.message}</span>}<Button size="sm" disabled={test.busy} onClick={check}>{test.busy ? "Checking…" : "Test"}</Button></div></Row>
    <Row label="Used so far" hint="Counted on this computer. Your provider's billing page has the exact cost."><span className="text-ink-2">{ai.requests.toLocaleString()} requests, {(ai.inputTokens + ai.outputTokens).toLocaleString()} tokens</span></Row>
    <p className="mt-4 text-[0.88rem] text-ink-3">{info.cost}</p>
  </>;
}

function VoiceSection() {
  const { settings: { voice: v }, setIn } = useSettings();
  const set = (p: Partial<typeof v>) => setIn("voice", p);
  const [voices, setVoices] = useState<Voice[]>([]);
  const [needsKey, setNeedsKey] = useState(false);
  const [problem, setProblem] = useState("");
  const [key, setKey] = useState("");
  const load = () => {
    setProblem("");
    setNeedsKey(false);
    setVoices([]);
    const keyName = v.provider === "system" ? null : v.provider;
    void (async () => {
      try {
        if (keyName && !(await ipc.keyStatus(keyName)).present) return setNeedsKey(true);
        setVoices(await ipc.voices(v.provider));
      } catch (e) { setProblem(friendly(e).message); }
    })();
  };
  useEffect(load, [v.provider]);
  const code = LANGUAGE_CODES[v.language] ?? "en";
  const fits = (x: Voice) => x.lang === "any" || x.lang.toLowerCase().startsWith(code);
  const sorted = [...voices.filter(fits), ...voices.filter((x) => !fits(x))];
  const chosen = v.voices[v.provider] ?? "";
  const mismatch = chosen && voices.find((x) => x.id === chosen && !fits(x));
  const tryIt = () => {
    const text: Record<string, string> = { Arabic: "أهلا، أنا نيب. لنبدأ خطوة بخطوة.", French: "Bonjour, moi c'est Nib. Allons-y pas à pas.", Spanish: "Hola, soy Nib. Vamos paso a paso.", German: "Hallo, ich bin Nib. Schritt für Schritt." };
    const s = new VoiceSpeaker(v.provider, chosen, v.volume, (e) => setProblem(friendly(e).message));
    setProblem("");
    s.speak(text[v.language] ?? "Hi, I'm Nib. Let's take this one step at a time.", v.speed, { progress() {}, end() { s.dispose(); } });
  };
  return <>
    <Row label="Speak out loud" hint="Captions always show, with or without voice."><Switch label="Speak out loud" checked={v.enabled} onChange={(on) => { set({ enabled: on }); if (useCompanion.getState().lesson) useCompanion.getState().setMuted(!on); }} /></Row>
    <Row label="Explain in"><select aria-label="Explanation language" className="field" value={v.language} onChange={(e) => {
      const language = e.target.value;
      const match = voices.find((x) => x.lang !== "any" && x.lang.toLowerCase().startsWith(LANGUAGE_CODES[language] ?? "en"));
      set({ language, ...(match ? { voices: { ...v.voices, [v.provider]: match.id } } : {}) });
    }}>{LANGUAGES.map((l) => <option key={l}>{l}</option>)}</select></Row>
    <Row label="Voice from" hint={v.provider === "system" ? "Free and works offline, but sounds a bit robotic on Linux." : v.provider === "gemini" ? "Natural. Uses your Gemini key, billed by Google." : "Natural. Needs an ElevenLabs key and plan."}>
      <select aria-label="Voice provider" className="field" value={v.provider} onChange={(e) => set({ provider: e.target.value as VoiceProvider })}><option value="system">This computer</option><option value="gemini">Gemini</option><option value="elevenlabs">ElevenLabs</option></select>
    </Row>
    {needsKey && <div className="my-3 rounded-2xl bg-surface-2 p-4"><Field label={v.provider === "gemini" ? "Gemini key" : "ElevenLabs key"} hint="Kept in your computer's password store."><span className="flex gap-2"><input type="password" autoComplete="off" className="field" value={key} onChange={(e) => setKey(e.target.value)} /><Button disabled={!key.trim()} onClick={() => void ipc.setKey(v.provider as "gemini" | "elevenlabs", key).then(() => { setKey(""); load(); }, (e) => setProblem(friendly(e).message))}>Save</Button></span></Field></div>}
    {!needsKey && <Row label="Voice"><div className="flex gap-2"><select aria-label="Voice" className="field max-w-60" value={chosen} onChange={(e) => set({ voices: { ...v.voices, [v.provider]: e.target.value } })}><option value="">{v.provider === "elevenlabs" ? "Choose a voice" : "Default"}</option>{sorted.map((x) => <option key={x.id} value={x.id}>{x.name}{x.lang === "any" ? "" : ` (${x.lang})`}</option>)}</select><Button disabled={!v.enabled} onClick={tryIt}>Try it</Button></div></Row>}
    {mismatch && <p className="py-2 text-[0.88rem] text-peach-ink">This voice is for another language, so {v.language} may sound wrong.</p>}
    {problem && <p role="alert" className="my-2 rounded-xl bg-peach-soft px-4 py-3 text-[0.9rem] text-peach-ink">{problem}</p>}
    <Row label="Speed" hint={`${v.speed.toFixed(1)}×`}><input type="range" aria-label="Speech speed" min={0.6} max={1.8} step={0.1} value={v.speed} onChange={(e) => set({ speed: Number(e.target.value) })} /></Row>
    <Row label="Volume" hint={`${Math.round(v.volume * 100)}%`}><input type="range" aria-label="Volume" min={0} max={1} step={0.05} value={v.volume} onChange={(e) => set({ volume: Number(e.target.value) })} /></Row>
    <p className="mt-3 text-[0.87rem] text-ink-3">All voices are computer-generated. Gemini and ElevenLabs receive the words Nib says, but not your slides.</p>
  </>;
}

function Privacy() {
  const { settings: { companion: c }, setIn } = useSettings();
  const { fail, toast, refresh, go } = useApp();
  const [where, setWhere] = useState("");
  const [ask, setAsk] = useState<"chats" | "materials" | null>(null);
  useEffect(() => void ipc.dataLocation().then(setWhere), []);
  const exportAll = async () => {
    const path = await save({ title: "Export study data", defaultPath: "study-with-me.json", filters: [{ name: "JSON", extensions: ["json"] }] });
    if (path) await ipc.exportData(path.endsWith(".json") ? path : `${path}.json`).then(() => toast("Study data exported.", "good"));
  };
  return <>
    <div className="mb-2 rounded-2xl bg-surface-2 px-5 py-4 text-[0.92rem] text-ink-2"><p>Everything you add stays on this computer. There is no account and no tracking.</p><p className="mt-2">When you ask Nib for help, the slide you're on, the area you select, nearby slide text and your question go to the AI service you connected. A quiz sends the text of the slides it covers. Nothing is sent while you just read.</p></div>
    <Row label="Remember conversations" hint="Off means chats are forgotten when you close a lecture."><Switch label="Remember conversations" checked={c.saveChat} onChange={(saveChat) => setIn("companion", { saveChat })} /></Row>
    <Row label="Where your data lives"><code className="selectable block max-w-80 text-right font-mono text-[0.8rem] break-all text-ink-2">{where}</code></Row>
    <Row label="Export study data" hint="Notes, bookmarks, progress and settings. Not your keys."><Button size="sm" onClick={() => void exportAll().catch(fail)}>Export…</Button></Row>
    <Row label="Clear chat history"><Button size="sm" onClick={() => setAsk("chats")}>Clear…</Button></Row>
    <Row label="Delete all imported materials"><Button size="sm" tone="danger" onClick={() => setAsk("materials")}>Delete…</Button></Row>
    {ask === "chats" && <Confirm title="Clear every conversation?" body="This deletes all saved chats with Nib. Your notes stay." action="Clear chats" onClose={() => setAsk(null)} onConfirm={() => void ipc.clearChat(null).then(() => { useCompanion.setState({ items: [] }); toast("Chats cleared."); }).catch(fail)} />}
    {ask === "materials" && <Confirm title="Delete everything you've imported?" body="This removes every semester, course, lecture, note and all progress from the app. It can't be undone. Your original files stay where they are." action="Delete everything" onClose={() => setAsk(null)} onConfirm={() => { go({ documentId: null, courseId: null }); void ipc.deleteAllMaterials().then(refresh).then(() => toast("All materials deleted.")).catch(fail); }} />}
  </>;
}
