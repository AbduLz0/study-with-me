/** Plays a lesson step by step. Knows nothing about React, audio files or the AI. */
import type { TeachStep } from "@/lib/types";

export interface Utterance { pause(): void; resume(): void; stop(): void; setRate(rate: number): void }
export interface SpeakerEvents { progress(fraction: number): void; end(): void }
export interface Speaker { speak(text: string, rate: number, events: SpeakerEvents): Utterance; prepare?(text: string): void }

/** waiting: the next step has not arrived yet. between: the step is over and the student decides when to go on. */
export type PlayerStatus = "waiting" | "playing" | "paused" | "between" | "finished";
export interface PlayerState { status: PlayerStatus; index: number; progress: number; shown: number }

const BREATH_MS = 750;

export class LessonPlayer {
  private steps: TeachStep[] = [];
  private complete = false;
  private utterance: Utterance | null = null;
  private breath: ReturnType<typeof setTimeout> | null = null;
  private run = 0;
  state: PlayerState = { status: "waiting", index: 0, progress: 0, shown: 0 };

  constructor(private speaker: Speaker, private options: { rate: number; autoAdvance: boolean }, private onChange: (s: PlayerState) => void) {}

  private set(patch: Partial<PlayerState>) {
    this.state = { ...this.state, ...patch };
    this.onChange(this.state);
  }

  /** Steps can keep arriving while earlier ones play. */
  add(step: TeachStep) {
    this.steps.push(step);
    if (this.steps.length === this.state.index + 2) this.speaker.prepare?.(step.speech);
    if (this.state.status === "waiting" && this.steps[this.state.index]) this.play(this.state.index);
  }

  /** No more steps are coming. */
  finish() {
    this.complete = true;
    if (this.state.status === "waiting" && !this.steps[this.state.index]) this.set({ status: "finished", index: Math.max(0, this.steps.length - 1) });
  }

  private halt() {
    this.run++;
    this.utterance?.stop();
    this.utterance = null;
    if (this.breath) clearTimeout(this.breath);
    this.breath = null;
  }

  private play(index: number) {
    this.halt();
    const step = this.steps[index];
    if (!step) {
      this.set(this.complete ? { status: "finished" } : { status: "waiting", index, progress: 0, shown: 0 });
      return;
    }
    const run = this.run;
    this.set({ status: "playing", index, progress: 0, shown: step.actions.filter((a) => a.at <= 0.02).length });
    const next = this.steps[index + 1];
    if (next) this.speaker.prepare?.(next.speech);
    this.utterance = this.speaker.speak(step.speech, this.options.rate, {
      progress: (fraction) => {
        if (run !== this.run) return;
        const shown = step.actions.filter((a) => a.at <= fraction + 0.02).length;
        if (shown !== this.state.shown || fraction - this.state.progress > 0.02) this.set({ progress: fraction, shown: Math.max(shown, this.state.shown) });
      },
      end: () => {
        if (run !== this.run) return;
        this.utterance = null;
        this.set({ progress: 1, shown: step.actions.length });
        const last = index + 1 >= this.steps.length;
        if (last && this.complete) this.set({ status: "finished" });
        else if (!this.options.autoAdvance) this.set({ status: "between" });
        else this.breath = setTimeout(() => this.play(index + 1), BREATH_MS);
      },
    });
  }

  pause() {
    if (this.state.status !== "playing") return;
    this.utterance?.pause();
    if (this.breath) { clearTimeout(this.breath); this.breath = null; }
    this.set({ status: "paused" });
  }

  resume() {
    if (this.state.status === "between") return this.next();
    if (this.state.status !== "paused") return;
    if (this.utterance) {
      this.set({ status: "playing" });
      this.utterance.resume();
    } else this.play(this.state.progress >= 1 ? this.state.index + 1 : this.state.index);
  }

  next() { if (this.state.index + 1 < this.steps.length || !this.complete) this.play(this.state.index + 1); }
  previous() { this.play(Math.max(0, this.state.index - 1)); }
  repeat() { this.play(this.state.index); }
  stop() { this.halt(); }

  setRate(rate: number) { this.options.rate = rate; this.utterance?.setRate(rate); }
  setAutoAdvance(on: boolean) { this.options.autoAdvance = on; }
  /** Swaps voices mid-lesson, for example when the student mutes. The current step starts over with the new one. */
  setSpeaker(speaker: Speaker) {
    this.speaker = speaker;
    if (this.state.status === "playing") this.play(this.state.index);
    else if (this.state.status === "paused") { this.halt(); this.set({ progress: 0 }); }
  }
}
