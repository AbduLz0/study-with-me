import { useCover } from "@/features/documents/covers";

/** The first slide itself, resting on the course's color. */
export function Cover({ id, color, className = "" }: { id?: number; color: string; className?: string }) {
  const url = useCover(id);
  return (
    <div className={`relative overflow-hidden ${className}`} style={{ background: `color-mix(in srgb, ${color} 20%, var(--surface))` }}>
      {id === undefined ? (
        <div className="absolute inset-x-[16%] top-[24%] grid gap-2 opacity-60" aria-hidden>
          <span className="h-2 w-1/2 rounded-full" style={{ background: color }} /><span className="h-2 rounded-full" style={{ background: color, opacity: 0.5 }} /><span className="h-2 w-4/5 rounded-full" style={{ background: color, opacity: 0.5 }} />
        </div>
      ) : url && <img src={url} alt="" draggable={false} className="absolute top-[13%] left-1/2 w-[78%] -translate-x-1/2 rounded-[5px] shadow-2 transition-transform duration-300 ease-out group-hover:-translate-y-1" />}
    </div>
  );
}
