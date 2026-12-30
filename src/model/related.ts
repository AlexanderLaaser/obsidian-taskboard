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

/**
 * Suggestions for the Related field: the typed text itself first (so Enter can add plain text although a note
 * matches; not for an unfinished `[[`), then values used in the vault and notes (only for the open vault).
 */
export function relatedSuggestions(query: string, used: string[], notes: string[], ownVault: boolean, chosen: string[]): string[] {
  const text = query.trim();
  const q = text.replace(/^\[\[|\]\]$/g, "").toLowerCase();
  const typed = text !== "" && (!text.startsWith("[[") || relatedLink(text)) ? [text] : [];
  const all = new Set([...typed, ...used, ...(ownVault ? notes.map((n) => `[[${n}]]`) : [])]);
  return [...all].filter((v) => !chosen.includes(v) && (v === text || v.toLowerCase().includes(q)));
}
