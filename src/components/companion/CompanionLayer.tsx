import { EyeOff, MessageCircle, Presentation, SquareDashedMousePointer } from "lucide-react";
import { AnimatePresence, motion, useMotionValue, animate } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { DOCK_HEIGHT } from "@/components/reader/ReaderPage";
import { startSelecting } from "@/components/reader/useReaderKeys";
import { Button } from "@/components/ui";
import { currentMood, useCompanion } from "@/stores/companion";
import { useReader } from "@/stores/reader";
import { useSettings } from "@/stores/settings";
import { ChatPanel } from "./ChatPanel";
import { Nib } from "./Nib";

const SIZE = 84;
const spring = { type: "spring", stiffness: 260, damping: 26 } as const;

/** Nib inside the reader: where it sits, dragging, its menu, messages and the small chat window. */
export function CompanionLayer() {
  const layer = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const store = useCompanion();
  const { lesson, menuOpen, chatOpen, chatWide, bubble, set, say } = store;
  const tool = useReader((s) => s.tool);
  const { settings: { companion }, setIn } = useSettings();
  const x = useMotionValue(0), y = useMotionValue(0);
  const placed = useRef(false);
  const moved = useRef(false);
  const button = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const el = layer.current!;
    const see = new ResizeObserver(() => setRoom({ w: el.clientWidth, h: el.clientHeight }));
    see.observe(el);
    return () => see.disconnect();
  }, []);

  const freeW = Math.max(0, room.w - SIZE - 16), freeH = Math.max(0, room.h - SIZE - 12);
  // While explaining, Nib hops down beside the captions; afterwards it goes back to its own spot.
  const home = lesson ? { x: Math.max(20, (room.w - 896) / 2 + 12), y: room.h - DOCK_HEIGHT + (DOCK_HEIGHT - SIZE) / 2 } : { x: 8 + companion.x * freeW, y: 6 + companion.y * freeH };
  useEffect(() => {
    if (!room.w) return;
    if (!placed.current) { x.set(home.x); y.set(home.y); placed.current = true; return; }
    const a = animate(x, home.x, spring), b = animate(y, home.y, spring);
    return () => { a.stop(); b.stop(); };
  }, [home.x, home.y, room.w, x, y]);

  useEffect(() => {
    if (!menuOpen) return;
    const off = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest("[data-nib]")) set({ menuOpen: false }); };
    window.addEventListener("pointerdown", off);
    return () => window.removeEventListener("pointerdown", off);
  }, [menuOpen, set]);

  if (!companion.visible && !lesson && !chatOpen && !menuOpen) return <div ref={layer} className="pointer-events-none absolute inset-0" />;
  const onRight = home.x + SIZE / 2 > room.w / 2, below = home.y > room.h * 0.45;
  /** Anchors a pop-up beside Nib, on whichever side has room. */
  const beside = (gap = 10) => ({
    ...(onRight ? { right: Math.max(12, room.w - home.x - SIZE) } : { left: Math.max(12, home.x) }),
    ...(below ? { bottom: room.h - home.y + gap } : { top: home.y + SIZE + gap }),
    transformOrigin: `${onRight ? "right" : "left"} ${below ? "bottom" : "top"}`,
  });
  const pop = { initial: { opacity: 0, scale: 0.92, y: below ? 8 : -8 }, animate: { opacity: 1, scale: 1, y: 0 }, exit: { opacity: 0, scale: 0.96 }, transition: { type: "spring", stiffness: 480, damping: 32 } } as const;
  return (
    <div ref={layer} className="pointer-events-none absolute inset-0 z-30">
      <motion.button ref={button} type="button" data-nib data-testid="nib" aria-label="Nib, your study companion. Open menu." aria-haspopup="menu" aria-expanded={menuOpen}
        className="pointer-events-auto absolute top-0 left-0 cursor-pointer rounded-full focus-visible:outline-offset-4" style={{ x, y, width: SIZE, height: SIZE }}
        drag={!lesson} dragMomentum={false} dragElastic={0.05} dragConstraints={{ left: 8, right: 8 + freeW, top: 6, bottom: 6 + freeH }} whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.96 }}
        onPointerDown={() => { moved.current = false; }} onDragStart={() => { moved.current = true; set({ menuOpen: false }); }}
        onDragEnd={() => setIn("companion", { x: freeW ? Math.min(1, Math.max(0, (x.get() - 8) / freeW)) : 1, y: freeH ? Math.min(1, Math.max(0, (y.get() - 6) / freeH)) : 1 })}
        onClick={() => { if (moved.current) return; say(null); set({ menuOpen: !menuOpen, resting: false }); }}>
        <Nib mood={currentMood(store, tool)} liveliness={companion.liveliness} />
      </motion.button>

      <AnimatePresence>
        {menuOpen && <motion.div key="menu" {...pop} className="pointer-events-auto absolute" style={beside()} data-nib><Menu onClose={() => { set({ menuOpen: false }); button.current?.focus(); }} /></motion.div>}
        {bubble && !menuOpen && !chatOpen && !lesson && (
          <motion.div key="bubble" {...pop} role="status" className="pointer-events-auto absolute max-w-72 rounded-2xl border border-line bg-surface px-4 py-3 text-[0.94rem] shadow-2" style={beside(4)}>
            <button type="button" className="block text-left" aria-label={`${bubble.text} Dismiss.`} onClick={() => say(null)}>{bubble.text}</button>
            {bubble.actions && <div className="mt-3 flex gap-2">{bubble.actions.map((a, i) => <Button key={a.label} size="sm" tone={i ? "quiet" : "primary"} onClick={() => { say(null); a.run(); }}>{a.label}</Button>)}</div>}
          </motion.div>
        )}
        {chatOpen && !chatWide && <motion.div key="chat" {...pop} className="pointer-events-auto absolute h-[27rem] max-h-[calc(100%-7rem)] w-[23rem] overflow-hidden rounded-[1.4rem] border border-line bg-surface shadow-3" style={lesson ? { right: 16, bottom: DOCK_HEIGHT + 12, transformOrigin: "right bottom" } : beside()}><ChatPanel /></motion.div>}
      </AnimatePresence>
    </div>
  );
}

function Menu({ onClose }: { onClose: () => void }) {
  const { set, explain } = useCompanion();
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => list.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true }), []);
  const items = [
    { icon: SquareDashedMousePointer, label: "Explain an area", hint: "Select the part that's confusing", run: startSelecting },
    { icon: Presentation, label: "Teach this slide", hint: "Walk through it step by step", run: () => void explain() },
    { icon: MessageCircle, label: "Talk to me", hint: "Ask anything about this slide", run: () => set({ menuOpen: false, chatOpen: true }) },
  ];
  return (
    <div ref={list} role="menu" aria-label="What would you like?" className="w-68 rounded-[1.3rem] border border-line bg-surface p-1.5 shadow-3"
      onKeyDown={(e) => {
        const all = [...list.current!.querySelectorAll<HTMLElement>("[role=menuitem]")];
        const i = all.indexOf(document.activeElement as HTMLElement);
        if (e.key === "ArrowDown") { e.preventDefault(); all[(i + 1) % all.length]?.focus(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); all.at(i - 1)?.focus(); }
        else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); onClose(); }
      }}>
      {items.map(({ icon: Icon, label, hint, run }) => (
        <button key={label} type="button" role="menuitem" onClick={run} className="flex w-full items-center gap-3.5 rounded-2xl px-3 py-2.5 text-left transition-colors outline-none hover:bg-accent-soft focus:bg-accent-soft">
          <Icon size={20} strokeWidth={1.8} className="shrink-0 text-accent-strong" aria-hidden /><span><span className="block font-[560]">{label}</span><span className="block text-[0.84rem] text-ink-3">{hint}</span></span>
        </button>
      ))}
      <button type="button" role="menuitem" onClick={() => { set({ menuOpen: false }); useSettings.getState().setIn("companion", { visible: false }); }} className="mt-1 flex w-full items-center gap-3.5 rounded-2xl border-t border-line px-3 py-2 text-left text-[0.88rem] text-ink-2 outline-none hover:bg-surface-2 focus:bg-surface-2"><EyeOff size={16} className="mx-0.5" aria-hidden />Hide Nib</button>
    </div>
  );
}
