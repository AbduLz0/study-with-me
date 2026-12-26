/** Counts real study time and saves it every few seconds, so a crash loses almost nothing. */
import { ipc } from "@/lib/ipc";
import { useReader } from "@/stores/reader";

const IDLE_AFTER = 3 * 60_000;
const SAVE_EVERY = 15;

interface Session { id: number; seconds: number; saved: number; timer: ReturnType<typeof setInterval>; stop(): void }
let current: Session | null = null;
let begun = 0;

export interface SessionEvents { onIdle(idle: boolean): void; onLongStretch(): void }

export async function beginSession(documentId: number, events: SessionEvents) {
  await endSession();
  const turn = ++begun;
  const id = await ipc.startSession(documentId, useReader.getState().slide);
  if (turn !== begun) return;
  let active = Date.now(), idle = false, reminded = false;
  const wake = () => { active = Date.now(); if (idle) { idle = false; events.onIdle(false); } };
  const kinds = ["pointermove", "pointerdown", "keydown", "wheel"] as const;
  kinds.forEach((k) => window.addEventListener(k, wake, { passive: true }));
  const timer = setInterval(() => {
    const s = current;
    if (!s) return;
    if (Date.now() - active > IDLE_AFTER) { if (!idle) { idle = true; events.onIdle(true); } return; }
    if (document.hidden || !document.hasFocus()) return;
    s.seconds++;
    if (s.seconds - s.saved >= SAVE_EVERY) { s.saved = s.seconds; void ipc.touchSession(s.id, s.seconds, useReader.getState().slide).catch(() => {}); }
    if (s.seconds >= 50 * 60 && !reminded) { reminded = true; events.onLongStretch(); }
  }, 1000);
  current = { id, seconds: 0, saved: 0, timer, stop: () => { clearInterval(timer); kinds.forEach((k) => window.removeEventListener(k, wake)); } };
}

export async function endSession() {
  begun++;
  const s = current;
  current = null;
  if (!s) return;
  s.stop();
  await ipc.touchSession(s.id, s.seconds, useReader.getState().slide).catch(() => {});
}
