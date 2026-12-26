/** Small shared building blocks. Restyle the whole app from here and styles/tokens.css. */
import { Check, X, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

type Tone = "primary" | "soft" | "quiet" | "danger";
const TONES: Record<Tone, string> = {
  primary: "bg-accent-strong text-white hover:brightness-[1.07] shadow-1",
  soft: "bg-surface text-ink border border-line-strong hover:bg-surface-2",
  quiet: "text-ink-2 hover:bg-surface-2 hover:text-ink",
  danger: "bg-peach-soft text-peach-ink hover:brightness-[0.97]",
};

export function Button({ tone = "soft", icon: Icon, size = "md", className = "", children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; icon?: LucideIcon; size?: "sm" | "md" | "lg" }) {
  const sizes = { sm: "h-8 px-3 text-[0.84rem] rounded-lg gap-1.5", md: "h-10 px-4 rounded-xl gap-2", lg: "h-12 px-6 rounded-2xl gap-2 text-[1.02rem]" };
  return (
    <button type="button" {...rest} className={`inline-flex shrink-0 items-center justify-center font-[560] whitespace-nowrap transition duration-150 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100 ${sizes[size]} ${TONES[tone]} ${className}`}>
      {Icon && <Icon size={size === "sm" ? 15 : 17} strokeWidth={2} aria-hidden />}{children}
    </button>
  );
}

export function IconButton({ icon: Icon, label, keys, active, tip = "bottom", className = "", size = 18, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string; keys?: string; active?: boolean; tip?: "top" | "bottom"; size?: number }) {
  return (
    <button type="button" aria-label={label} aria-pressed={active} {...rest}
      className={`tip tip-${tip} relative inline-grid size-9 shrink-0 place-items-center rounded-[0.7rem] transition-colors duration-150 disabled:opacity-35 ${active ? "bg-accent-soft text-accent-strong" : "text-ink-2 hover:bg-surface-2 hover:text-ink"} ${className}`}
      data-tip={keys ? `${label}  ${keys}` : label}>
      <Icon size={size} strokeWidth={1.9} aria-hidden />
    </button>
  );
}

/** Keeps Tab inside an open dialog and gives focus back afterwards. */
export function useFocusTrap(ref: RefObject<HTMLElement | null>, active = true) {
  useEffect(() => {
    if (!active) return;
    const before = document.activeElement as HTMLElement | null;
    const box = ref.current;
    const items = () => [...(box?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select, textarea, a[href], [tabindex="0"]') ?? [])].filter((e) => e.offsetParent);
    if (!box?.contains(before)) (box?.querySelector<HTMLElement>("[data-autofocus]") ?? box)?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const all = items();
      const first = all[0], last = all.at(-1);
      if (!first || !last) return;
      if (e.shiftKey && (document.activeElement === first || document.activeElement === box)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    box?.addEventListener("keydown", onKey);
    return () => { box?.removeEventListener("keydown", onKey); if (before?.isConnected) before.focus({ preventScroll: true }); };
  }, [ref, active]);
}

export function Dialog({ title, hideTitle, onClose, children, width = 520, footer, className = "" }: { title: string; hideTitle?: boolean; onClose?: () => void; children: ReactNode; width?: number; footer?: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useFocusTrap(ref);
  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center p-5" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose?.(); } }}>
      <motion.div className="absolute inset-0 bg-[#3a372c]/18" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.16 }} onClick={onClose} />
      <motion.div ref={ref} role="dialog" aria-modal aria-labelledby={id} tabIndex={-1} style={{ width }}
        className={`relative flex max-h-full max-w-full flex-col overflow-hidden rounded-[1.4rem] bg-surface shadow-3 outline-none ${className}`}
        initial={{ opacity: 0, y: 14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 420, damping: 34 }}>
        <div className={hideTitle ? "sr-only" : "flex items-center justify-between gap-4 px-6 pt-5 pb-1"}><h2 id={id} className="text-[1.2rem]">{title}</h2>{onClose && !hideTitle && <IconButton icon={X} label="Close" onClick={onClose} className="-mr-2" />}</div>
        <div className={`min-h-0 flex-1 overflow-x-hidden overflow-y-auto ${hideTitle ? "" : "px-6 pt-2 pb-6"}`}>{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-line bg-surface px-6 py-4">{footer}</div>}
      </motion.div>
    </div>, document.body);
}

export function Confirm({ title, body, action, onConfirm, onClose }: { title: string; body: string; action: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Dialog title={title} onClose={onClose} width={430} footer={<><Button data-autofocus onClick={onClose}>Keep it</Button><Button tone="danger" onClick={() => { onClose(); onConfirm(); }}>{action}</Button></>}>
      <p className="text-ink-2">{body}</p>
    </Dialog>
  );
}

/** Asks for one line of text, such as a new name. */
export function Prompt({ title, label, initial = "", action, placeholder, onSubmit, onClose }: { title: string; label: string; initial?: string; action: string; placeholder?: string; onSubmit: (v: string) => void; onClose: () => void }) {
  const [value, setValue] = useState(initial);
  const ok = () => { if (value.trim()) { onClose(); onSubmit(value.trim()); } };
  return (
    <Dialog title={title} onClose={onClose} width={430} footer={<><Button onClick={onClose}>Cancel</Button><Button tone="primary" disabled={!value.trim()} onClick={ok}>{action}</Button></>}>
      <Field label={label}><input data-autofocus className="field" maxLength={160} value={value} placeholder={placeholder} onFocus={(e) => e.target.select()} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ok()} /></Field>
    </Dialog>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return <label className="block"><span className="mb-1.5 block text-[0.86rem] font-[560] text-ink">{label}</span>{children}{hint && <span className="mt-1.5 block text-[0.82rem] text-ink-3">{hint}</span>}</label>;
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={`relative h-6 w-10 shrink-0 rounded-full transition-colors duration-200 ${checked ? "bg-accent-strong" : "bg-line-strong"}`}>
      <span className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow-1 transition-transform duration-200 ${checked ? "translate-x-4" : ""}`} />
    </button>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  const move = (e: KeyboardEvent, i: number) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + options.length) % options.length;
    onChange(options[next]!.id);
    (e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl bg-surface-2 p-1">
      {options.map((o, i) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} tabIndex={value === o.id ? 0 : -1} onKeyDown={(e) => move(e, i)} onClick={() => onChange(o.id)}
          className={`rounded-[0.6rem] px-3 py-1.5 text-[0.86rem] font-[540] whitespace-nowrap transition ${value === o.id ? "bg-surface text-ink shadow-1" : "text-ink-2 hover:text-ink"}`}>{o.label}</button>
      ))}
    </div>
  );
}

export function Progress({ value, color = "var(--accent)", label }: { value: number; color?: string; label: string }) {
  const p = Math.round(value * 100);
  return <div role="progressbar" aria-label={label} aria-valuenow={p} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded-full bg-surface-3"><div className="h-full origin-left rounded-full transition-transform duration-500" style={{ background: color, transform: `scaleX(${value})` }} /></div>;
}

export interface MenuItem { label: string; icon?: LucideIcon; run?: () => void; danger?: boolean; checked?: boolean; disabled?: boolean; heading?: boolean }

/** A button that opens a small list. Arrow keys move, Escape closes. */
export function MenuButton({ items, label, children, className = "", align = "right" }: { items: MenuItem[]; label: string; children: ReactNode; className?: string; align?: "left" | "right" }) {
  const [at, setAt] = useState<{ x: number; y: number; up: boolean } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const close = (refocus = true) => { setAt(null); if (refocus) button.current?.focus(); };
  const open = () => {
    const r = button.current!.getBoundingClientRect();
    const up = r.bottom + items.length * 38 + 20 > window.innerHeight && r.top > window.innerHeight / 2;
    setAt({ x: align === "right" ? window.innerWidth - r.right : r.left, y: up ? window.innerHeight - r.top + 6 : r.bottom + 6, up });
  };
  useLayoutEffect(() => { if (at) list.current?.querySelector<HTMLElement>("[role^=menuitem]:not(:disabled)")?.focus(); }, [at]);
  const onKey = (e: KeyboardEvent) => {
    const all = [...(list.current?.querySelectorAll<HTMLElement>("[role^=menuitem]:not(:disabled)") ?? [])];
    const i = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); e.stopPropagation(); close(); }
    if (e.key === "ArrowDown") { e.preventDefault(); all[(i + 1) % all.length]?.focus(); }
    if (e.key === "ArrowUp") { e.preventDefault(); all.at(i - 1)?.focus(); }
  };
  return (
    <>
      <button ref={button} type="button" aria-label={label} aria-haspopup="menu" aria-expanded={!!at} className={className} onClick={(e) => { e.stopPropagation(); if (at) close(); else open(); }}>{children}</button>
      {createPortal(<AnimatePresence>{at && (
        <div className="fixed inset-0 z-[60]" onClick={(e) => { e.stopPropagation(); close(false); }} onContextMenu={(e) => { e.preventDefault(); close(false); }}>
          <motion.div ref={list} role="menu" aria-label={label} onKeyDown={onKey} onClick={(e) => e.stopPropagation()} style={{ [align]: at.x, [at.up ? "bottom" : "top"]: at.y }}
            className="absolute max-h-[70vh] min-w-48 overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-3"
            initial={{ opacity: 0, scale: 0.96, y: at.up ? 4 : -4 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.13 }}>
            {items.map((item, i) => item.heading ? <div key={i} className="px-3 pt-2 pb-1 text-[0.78rem] font-[560] text-ink-3">{item.label}</div> : (
              <button key={i} type="button" role={item.checked === undefined ? "menuitem" : "menuitemradio"} aria-checked={item.checked} disabled={item.disabled} onClick={() => { close(); item.run?.(); }}
                className={`flex w-full items-center gap-2.5 rounded-[0.65rem] px-3 py-2 text-left text-[0.9rem] outline-none disabled:opacity-40 focus:bg-surface-2 hover:bg-surface-2 ${item.danger ? "text-peach-ink" : ""}`}>
                {item.icon && <item.icon size={16} strokeWidth={1.9} aria-hidden />}<span className="flex-1">{item.label}</span>{item.checked && <Check size={15} className="text-accent-strong" aria-hidden />}
              </button>
            ))}
          </motion.div>
        </div>)}</AnimatePresence>, document.body)}
    </>
  );
}
