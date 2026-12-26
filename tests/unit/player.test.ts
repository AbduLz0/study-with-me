import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LessonPlayer, type PlayerState } from "@/features/teaching/player";
import type { TeachStep } from "@/lib/types";

vi.mock("@/lib/ipc", () => ({ ipc: {} }));
const { silentSpeaker, readingTime } = await import("@/features/voice/speakers");

const step = (speech: string, ats: number[] = [0]): TeachStep => ({
  speech, basis: "slide", actions: ats.map((at) => ({ type: "circle", box: [0, 0, 0.1, 0.1], color: "blue", at })),
});
const make = (autoAdvance = true) => {
  const seen: PlayerState[] = [];
  return { p: new LessonPlayer(silentSpeaker, { rate: 1, autoAdvance }, (s) => seen.push(s)), seen };
};

describe("LessonPlayer", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("starts with the first step while later ones are still arriving", () => {
    const { p } = make();
    expect(p.state.status).toBe("waiting");
    p.add(step("one two three"));
    expect(p.state).toMatchObject({ status: "playing", index: 0 });
    vi.advanceTimersByTime(20_000);
    expect(p.state).toMatchObject({ status: "waiting", index: 1 });
    p.add(step("four five"));
    expect(p.state).toMatchObject({ status: "playing", index: 1 });
    p.finish();
    vi.advanceTimersByTime(20_000);
    expect(p.state).toMatchObject({ status: "finished", index: 1 });
  });

  it("finishes cleanly when the stream ends while waiting", () => {
    const { p } = make();
    p.add(step("a"));
    vi.advanceTimersByTime(20_000);
    p.finish();
    expect(p.state).toMatchObject({ status: "finished", index: 0 });
  });

  it("reveals each drawing when its words come up", () => {
    const { p } = make();
    const s = step("a fairly long sentence with several words in it to speak", [0, 0.5]);
    p.add(s);
    expect(p.state.shown).toBe(1);
    vi.advanceTimersByTime(readingTime(s.speech) * 0.4);
    expect(p.state.shown).toBe(1);
    vi.advanceTimersByTime(readingTime(s.speech) * 0.2);
    expect(p.state.shown).toBe(2);
  });

  it("holds its place while paused", () => {
    const { p } = make();
    p.add(step("some words to say here"));
    vi.advanceTimersByTime(1000);
    p.pause();
    const at = p.state.progress;
    vi.advanceTimersByTime(60_000);
    expect(p.state).toMatchObject({ status: "paused", progress: at });
    p.resume();
    vi.advanceTimersByTime(500);
    expect(p.state.progress).toBeGreaterThan(at);
  });

  it("repeats, goes back, and waits for the student when asked to", () => {
    const { p } = make(false);
    [step("one"), step("two")].forEach((s) => p.add(s));
    p.finish();
    vi.advanceTimersByTime(20_000);
    expect(p.state).toMatchObject({ status: "between", index: 0 });
    p.next();
    expect(p.state.index).toBe(1);
    p.previous();
    expect(p.state).toMatchObject({ status: "playing", index: 0, progress: 0 });
    vi.advanceTimersByTime(1000);
    p.repeat();
    expect(p.state.progress).toBe(0);
  });

  it("stays silent after stop", () => {
    const { p, seen } = make();
    p.add(step("one"));
    p.stop();
    const n = seen.length;
    vi.advanceTimersByTime(20_000);
    expect(seen.length).toBe(n);
  });
});
