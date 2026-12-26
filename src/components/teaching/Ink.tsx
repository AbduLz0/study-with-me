import { useId } from "react";
import { center } from "@/features/annotations/geometry";
import { inkColor } from "@/lib/colors";
import type { Box, TeachAction, TextLine } from "@/lib/types";
import { connector, frame, LABEL_HEIGHT, loop, placeLabel, scaleBox, underline } from "./shapes";

function Stroke({ d, color, className = "" }: { d: string; color: string; className?: string }) {
  return <><path d={d} pathLength={1} className={`stroke casing ${className}`} /><path d={d} pathLength={1} className={`stroke ${className}`} stroke={color} /></>;
}

function Label({ box, text, color }: { box: Box; text: string; color: string }) {
  const w = box[2] - box[0];
  return (
    <g className="pop">
      <rect x={box[0]} y={box[1]} width={w} height={LABEL_HEIGHT} rx="11" fill="#fffef9" stroke={color} strokeWidth="2.4" />
      <text x={box[0] + w / 2} y={box[1] + LABEL_HEIGHT / 2 + 1} fill="#30333c" fontFamily="var(--font-hand)" fontSize="26" textAnchor="middle" dominantBaseline="central" textLength={[...text].length * 12.6 + 26 > 620 ? w - 24 : undefined} lengthAdjust="spacingAndGlyphs">{text}</text>
    </g>
  );
}

/** Draws checked teaching actions. It accepts data only, so there is nothing here for a model to run. */
export function Ink({ actions, height, lines }: { actions: TeachAction[]; height: number; lines: TextLine[] }) {
  const id = useId();
  const spot = actions.filter((a) => a.type === "spotlight");
  const taken: Box[] = actions.filter((a) => a.type !== "label" && a.type !== "spotlight").map((a) => scaleBox(a.box, height));
  return (
    <>
      {spot.length > 0 && (
        <g className="dim">
          <mask id={id}><rect width="1000" height={height} fill="#fff" />{spot.map((a, i) => { const b = scaleBox(a.box, height); return <rect key={i} x={b[0]} y={b[1]} width={b[2] - b[0]} height={b[3] - b[1]} rx="12" fill="#000" />; })}</mask>
          <rect width="1000" height={height} fill="#30333c" opacity="0.42" mask={`url(#${id})`} />
        </g>
      )}
      {actions.map((a, i) => {
        const b = scaleBox(a.box, height);
        const color = inkColor(a.color);
        const c = center(b);
        switch (a.type) {
          case "circle": return <Stroke key={i} d={loop(b)} color={color} />;
          case "rectangle": return <Stroke key={i} d={frame(b)} color={color} />;
          case "underline": return <Stroke key={i} d={underline(b)} color={color} />;
          case "highlight": return <rect key={i} className="wash" x={b[0] - 3} y={b[1] - 2} width={b[2] - b[0] + 6} height={b[3] - b[1] + 4} rx="5" fill={color} opacity="0.34" />;
          case "arrow": case "line": {
            const { line, head } = connector(b, scaleBox(a.to!, height), a.type === "arrow");
            return <g key={i}><Stroke d={line} color={color} />{head && <Stroke d={head} color={color} className="head" />}</g>;
          }
          case "point": return <g key={i}><circle className="ping" cx={c.x} cy={c.y} r="22" fill="none" stroke={color} strokeWidth="4" /><circle className="pop" cx={c.x} cy={c.y} r="9" fill={color} stroke="#fff" strokeWidth="3" /></g>;
          case "number": {
            const x = Math.max(20, b[0] - 20), y = Math.max(20, b[1] + Math.min(18, (b[3] - b[1]) / 2));
            return <g key={i} className="pop"><circle cx={x} cy={y} r="18" fill={color} stroke="#fff" strokeWidth="3" /><text x={x} y={y + 1} fill="#fff" fontSize="22" fontWeight="700" textAnchor="middle" dominantBaseline="central">{a.text}</text></g>;
          }
          case "label": {
            const spotFor = placeLabel(b, a.text!, lines, height, taken);
            taken.push(spotFor);
            return <Label key={i} box={spotFor} text={a.text!} color={color} />;
          }
          default: return null;
        }
      })}
    </>
  );
}
