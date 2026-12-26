/** Guesses a tidy chapter and title from a lecture's filename. */
const UNIT = /\b(ch(?:apter|ap)?|lec(?:ture)?|week|wk|unit|module|mod|topic|part|session)[\s._-]*0*(\d{1,3})(?![\d])/i;
const LABEL: Record<string, string> = { ch: "Chapter", le: "Lecture", we: "Week", wk: "Week", un: "Unit", mo: "Module", to: "Topic", pa: "Part", se: "Session" };
const NOISE = /\b(final|copy|slides?|v\d+|new|updated|compressed)\b|\(\d+\)/gi;

export interface NameGuess { chapter: string; title: string; order: number | null }

export function guessNames(filename: string): NameGuess {
  const stem = filename.replace(/\.[a-z0-9]{2,5}$/i, "");
  // Underscores count as word characters, so turn separators into spaces first.
  const spaced = stem.replace(/[_]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim();
  const title = spaced || filename;
  const unit = UNIT.exec(spaced);
  const tidy = (s: string) => s.replace(NOISE, " ").replace(/^[\s\-–:.,]+|[\s\-–:.,]+$/g, "").replace(/\s{2,}/g, " ");
  if (unit) {
    const label = `${LABEL[unit[1]!.slice(0, 2).toLowerCase()]} ${Number(unit[2])}`;
    const rest = tidy(spaced.slice(unit.index + unit[0].length));
    return { chapter: rest.length > 2 ? `${label}: ${rest}` : label, title, order: Number(unit[2]) };
  }
  const lead = /^0*(\d{1,2})[\s.\-)]+(?=\p{L})(.+)$/u.exec(spaced);
  if (lead) {
    const rest = tidy(lead[2]!);
    return { chapter: rest || title, title, order: Number(lead[1]) };
  }
  return { chapter: tidy(spaced) || title, title, order: null };
}
