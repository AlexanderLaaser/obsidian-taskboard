/** Splits a task line into words; `#"Two words"` and `#[[Note name]]` stay one word. */
export const WORDS = /(?<!\S)#(?:"[^"\n]*"|\[\[[^[\]\n]+\]\])(?!\S)|\S+/g;

/** The Related entry of a `#Word`, `#"Two words"` or `#[[Note]]` token; undefined for any other word. */
export function relatedToken(word: string): string | undefined {
  if (word[0] !== "#") return undefined;
  const value = word.slice(1);
  if (value.startsWith('"')) return /^"([^"]*)"$/.exec(value)?.[1].trim() || undefined;
  if (value.startsWith("[[") && !value.endsWith("]]")) return undefined;
  return value || undefined;
}

/** Target and shown text of a `[[Note]]` / `[[Note|alias]]` entry, or null for plain text. */
export function relatedLink(entry: string): { target: string; label: string } | null {
  const m = /^\[\[([^[\]|]+)(?:\|([^[\]]*))?\]\]$/.exec(entry);
  if (!m) return null;
  return { target: m[1].trim(), label: m[2]?.trim() || m[1].trim().split("/").pop()! };
}

/** Suggestions for the Related field: values used in the vault, plus notes (only for the open vault). */
export function relatedSuggestions(used: string[], notes: string[], ownVault: boolean, chosen: string[]): string[] {
  const all = new Set([...used, ...(ownVault ? notes.map((n) => `[[${n}]]`) : [])]);
  return [...all].filter((v) => !chosen.includes(v));
}
