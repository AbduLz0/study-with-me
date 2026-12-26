import { create } from "zustand";
import { defaults, settingsSchema, type Settings } from "@/features/settings/schema";
import { ipc } from "@/lib/ipc";

type Group = "companion" | "ai" | "voice";
interface SettingsStore {
  settings: Settings;
  load(): Promise<void>;
  set(patch: Partial<Settings>): void;
  setIn<G extends Group>(group: G, patch: Partial<Settings[G]>): void;
  flush(): Promise<void>;
}

let timer: ReturnType<typeof setTimeout> | null = null;

export const useSettings = create<SettingsStore>((setState, get) => {
  const saveSoon = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void get().flush(), 250);
  };
  return {
    settings: defaults(),
    async load() { setState({ settings: settingsSchema.parse(await ipc.settings().catch(() => ({}))) }); },
    set(patch) { setState((s) => ({ settings: { ...s.settings, ...patch } })); saveSoon(); },
    setIn(group, patch) { setState((s) => ({ settings: { ...s.settings, [group]: { ...s.settings[group], ...patch } } })); saveSoon(); },
    async flush() {
      if (timer) clearTimeout(timer);
      timer = null;
      await ipc.saveSettings(get().settings).catch(() => {});
    },
  };
});
export const getSettings = () => useSettings.getState().settings;
