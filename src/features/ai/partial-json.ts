/** Reads finished pieces out of JSON that is still arriving, so a lesson can start before the whole reply is in. */

/** Index just past the string that starts at `i`, or -1 if it has not ended yet. */
function skipString(s: string, i: number) {
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === "\\") j++;
    else if (s[j] === '"') return j + 1;
  }
  return -1;
}

/** Position of a top-level key's value, or -1. */
function findValue(s: string, key: string) {
  let depth = 0;
  for (let i = s.indexOf("{"); i >= 0 && i < s.length; i++) {
    const c = s[i];
    if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") depth--;
    else if (c === '"') {
      const end = skipString(s, i);
      if (end < 0) return -1;
      const m = depth === 1 && s.slice(i, end) === `"${key}"` ? /^\s*:\s*/.exec(s.slice(end)) : null;
      if (m) return end + m[0].length;
      i = end - 1;
    }
  }
  return -1;
}

/** Every complete object so far in the top-level array called `key`. */
export function finishedItems(s: string, key: string): unknown[] {
  let i = findValue(s, key);
  if (i < 0 || s[i] !== "[") return [];
  const out: unknown[] = [];
  let start = -1;
  let depth = 0;
  for (i++; i < s.length; i++) {
    const c = s[i];
    if (c === '"') {
      const end = skipString(s, i);
      if (end < 0) break;
      i = end - 1;
    } else if (c === "{" || c === "[") {
      if (depth++ === 0) start = i;
    } else if (c === "}" || c === "]") {
      if (depth === 0) break;
      if (--depth === 0) {
        try { out.push(JSON.parse(s.slice(start, i + 1))); } catch { return out; }
      }
    }
  }
  return out;
}

/** The text so far of the top-level string called `key`. */
export function partialString(s: string, key: string): string {
  const i = findValue(s, key);
  if (i < 0 || s[i] !== '"') return "";
  const end = skipString(s, i);
  let body = end < 0 ? s.slice(i + 1) : s.slice(i + 1, end - 1);
  // Drop an escape sequence that has only half arrived.
  if (end < 0) body = body.replace(/(?<=(?:^|[^\\])(?:\\\\)*)\\(?:u[0-9a-fA-F]{0,3})?$/, "");
  try { return JSON.parse(`"${body}"`) as string; } catch { return ""; }
}

/** Parses a full reply, allowing for a code fence or stray words around it. */
export function parseReply(s: string): unknown {
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  try { return JSON.parse(s.slice(start, end + 1)); } catch { return null; }
}
