import { memo } from "react";
import type { Mood } from "@/stores/companion";

export interface NibProps { mood?: Mood; liveliness?: "still" | "gentle" | "lively"; className?: string; title?: string }

const CLOSED: Mood[] = ["resting"];
const JOY: Mood[] = ["happy", "celebrating"];
const INK = "#2f3440";

/** Nib: a drop of ink with a pen point for a hat. Pure drawing; all movement lives in styles/nib.css. */
export const Nib = memo(function Nib({ mood = "idle", liveliness = "gentle", className = "", title }: NibProps) {
  const joy = JOY.includes(mood);
  const closed = CLOSED.includes(mood);
  return (
    <svg viewBox="0 0 120 128" className={`nib ${mood} ${liveliness === "still" ? "" : "moves"} ${liveliness} ${className}`} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <ellipse cx="60" cy="122" rx="30" ry="4" fill="#30333c" opacity="0.09" />
      <g className="sparks">
        {mood === "celebrating" && [["#eab020", -34, -26], ["#63b897", 32, -34], ["#ee9f7c", -20, -44], ["#a796e6", 40, -12], ["#648fe8", 12, -48]].map(([c, x, y], i) => (
          <circle key={i} cx="60" cy="40" r="3.2" fill={c as string} style={{ ["--dx" as string]: `${x}px`, ["--dy" as string]: `${y}px`, animationDelay: `${i * 60}ms`, opacity: 0 }} />
        ))}
      </g>
      <g className="body">
        <g className="arm arm-left"><path d="M27 84c-8 1-12 7-11 12 1 4 6 4 9 1l7-7z" fill="#6d97ea" /></g>
        <g className="arm arm-right">
          <path d="M93 84c8 1 12 7 11 12-1 4-6 4-9 1l-7-7z" fill="#6d97ea" />
          <g className="pen"><path d="m101 92 13-25 5 3-13 25-6 4z" fill="#ffffff" stroke={INK} strokeWidth="1.6" strokeLinejoin="round" /><path d="m101 92-1 7 6-4z" fill={INK} /></g>
        </g>
        <path d="M60 24c3 14 33 29 33 60 0 22-14 35-33 35S27 106 27 84c0-31 30-46 33-60z" fill="#7da2ee" />
        <path d="M60 119c-19 0-33-13-33-35 0-6 1-11 3-16 1 24 14 38 36 38 11 0 19-4 25-10-5 15-17 23-31 23z" fill="#648fe8" opacity="0.5" />
        <path d="M41 63c3-7 8-13 12-18" stroke="#fff" strokeWidth="4" strokeLinecap="round" fill="none" opacity="0.55" />
        <g className="tip">
          <path d="M60 4c5 8 8 15 8 21 0 6-3 10-8 10s-8-4-8-10c0-6 3-13 8-21z" fill="#f0c860" stroke="#d3a53a" strokeWidth="1.2" />
          <path d="M60 8v14" stroke="#a87f22" strokeWidth="1.4" strokeLinecap="round" /><circle cx="60" cy="24.5" r="2.1" fill="#a87f22" />
        </g>
        <g className="cheeks" fill="#f5b49b"><ellipse cx="39" cy="90" rx="5" ry="3.2" /><ellipse cx="81" cy="90" rx="5" ry="3.2" /></g>
        <g className="eyes">
          {closed || joy ? (
            <g stroke={INK} strokeWidth="3" strokeLinecap="round" fill="none">
              {closed ? <><path d="M42 80q5 4 10 0" /><path d="M68 80q5 4 10 0" /></> : <><path d="M42 81q5-7 10 0" /><path d="M68 81q5-7 10 0" /></>}
            </g>
          ) : (
            <g className="lids">
              <ellipse cx="47" cy="79" rx="5.2" ry="6.8" fill={INK} /><ellipse cx="73" cy="79" rx="5.2" ry="6.8" fill={INK} />
              <circle cx="49" cy="76.4" r="1.9" fill="#fff" /><circle cx="75" cy="76.4" r="1.9" fill="#fff" />
            </g>
          )}
        </g>
        {mood === "speaking" ? <g className="talk"><path d="M54 92h12c0 6-2.500 9-6 9s-6-3-6-9z" fill={INK} /></g>
          : mood === "curious" || mood === "thinking" ? <ellipse cx="60" cy="94" rx="2.800" ry="3.200" fill={INK} />
          : mood === "celebrating" ? <path d="M53 91h14c0 7-3 10-7 10s-7-3-7-10z" fill={INK} />
          : <path d={joy ? "M53 91q7 8 14 0" : "M55 92q5 4.500 10 0"} stroke={INK} strokeWidth="2.600" strokeLinecap="round" fill="none" />}
      </g>
      <g className="mark dots" fill="#648fe8"><circle cx="90" cy="38" r="3" /><circle cx="100" cy="34" r="3" /><circle cx="110" cy="30" r="3" /></g>
      <g className="mark zz" fill="#648fe8" fontFamily="var(--font-hand)"><text x="88" y="50" fontSize="14">z</text><text x="98" y="38" fontSize="18">z</text></g>
    </svg>
  );
});
