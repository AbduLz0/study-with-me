import { count } from "@/lib/format";
import type { CompatNote } from "@/lib/types";

/** Says plainly what a PowerPoint feature turns into once its slides are still pictures. */
export function compatText({ kind, count: n, names }: CompatNote): string {
  switch (kind) {
    case "animations": return `${count(n, "slide has", "slides have")} animations. You'll see everything on the slide at once.`;
    case "media": return `${count(n, "video or sound clip", "video or sound clips")} won't play here. Open the original file for ${n === 1 ? "it" : "those"}.`;
    case "hidden": return `${count(n, "hidden slide was", "hidden slides were")} left out, just as in a slideshow.`;
    case "embedded": return `${count(n, "embedded object shows", "embedded objects show")} as a picture.`;
    case "fonts": return `This computer doesn't have ${names?.join(", ") || "some of the fonts used"}, so similar fonts are used and some text may sit slightly differently. A PDF exported by your lecturer will match exactly.`;
    case "legacy": return "This is an older PowerPoint format. If something looks off, save it as .pptx or PDF and import that instead.";
  }
}
