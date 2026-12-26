import { ipc } from "@/lib/ipc";
import type { VoiceProvider } from "@/lib/types";
import type { Speaker, SpeakerEvents, Utterance } from "@/features/teaching/player";

/** Reading time for a caption, in milliseconds. Uses letters as well as words so unspaced scripts work. */
export function readingTime(text: string) {
  const words = text.trim().split(/\s+/).length;
  return Math.max(2200, Math.max(words / 2.6, text.length / 16) * 1000 + 500);
}

/** Moves a lesson along at reading pace without any sound. */
export const silentSpeaker: Speaker = {
  speak(text, startRate, events): Utterance {
    const total = readingTime(text);
    let rate = startRate, done = 0, last = Date.now(), stopped = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    const halt = () => { if (timer) clearInterval(timer); timer = null; };
    const tick = () => {
      const now = Date.now();
      done += (now - last) * rate;
      last = now;
      if (done >= total) { halt(); events.end(); } else events.progress(done / total);
    };
    const go = () => { if (!timer && !stopped) { last = Date.now(); timer = setInterval(tick, 80); } };
    go();
    return { pause: halt, resume: go, stop() { stopped = true; halt(); }, setRate(r) { rate = r; } };
  },
};

/** Speaks through a voice provider. If a step cannot be spoken, that step carries on silently and `onTrouble` hears why. */
export class VoiceSpeaker implements Speaker {
  private clips = new Map<string, Promise<string>>();
  volume: number;
  private playing: HTMLAudioElement | null = null;

  constructor(private provider: VoiceProvider, private voice: string, volume: number, private onTrouble: (e: unknown) => void) { this.volume = volume; }

  private clip(text: string) {
    let c = this.clips.get(text);
    if (!c) {
      c = ipc.speak(this.provider, this.voice, text).then((b) => {
        const type = b[0] === 0x52 && b[1] === 0x49 ? "audio/wav" : "audio/mpeg";
        return URL.createObjectURL(new Blob([b as BlobPart], { type }));
      });
      c.catch(() => this.clips.delete(text));
      this.clips.set(text, c);
    }
    return c;
  }

  prepare(text: string) { this.clip(text).catch(() => {}); }

  setVolume(v: number) { this.volume = v; if (this.playing) this.playing.volume = v; }

  speak(text: string, startRate: number, events: SpeakerEvents): Utterance {
    let rate = startRate, paused = false, stopped = false, frame = 0;
    let audio: HTMLAudioElement | null = null;
    let silent: Utterance | null = null;
    const watch = () => {
      if (audio && audio.duration > 0 && Number.isFinite(audio.duration)) events.progress(Math.min(1, audio.currentTime / audio.duration));
      if (!stopped && !paused) frame = requestAnimationFrame(watch);
    };
    const fallBack = (e: unknown) => {
      if (stopped || silent) return;
      cancelAnimationFrame(frame);
      this.onTrouble(e);
      silent = silentSpeaker.speak(text, rate, events);
      if (paused) silent.pause();
    };
    this.clip(text).then((url) => {
      if (stopped) return;
      audio = new Audio(url);
      audio.volume = this.volume;
      audio.preservesPitch = true;
      audio.defaultPlaybackRate = audio.playbackRate = rate;
      audio.onended = () => { cancelAnimationFrame(frame); if (!stopped) events.end(); };
      audio.onerror = () => fallBack({ code: "voice_failed" });
      this.playing = audio;
      if (!paused) audio.play().then(watch, () => fallBack({ code: "voice_failed" }));
    }, fallBack);
    return {
      pause() { paused = true; cancelAnimationFrame(frame); audio?.pause(); silent?.pause(); },
      resume() { paused = false; if (silent) silent.resume(); else audio?.play().then(watch, () => fallBack({ code: "voice_failed" })); },
      stop() { stopped = true; cancelAnimationFrame(frame); if (audio) { audio.onerror = null; audio.pause(); } silent?.stop(); },
      setRate(r) { rate = r; if (audio) audio.playbackRate = r; silent?.setRate(r); },
    };
  }

  dispose() {
    this.playing?.pause();
    for (const c of this.clips.values()) c.then((u) => URL.revokeObjectURL(u), () => {});
    this.clips.clear();
  }
}
