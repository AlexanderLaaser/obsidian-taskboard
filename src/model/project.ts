import type { Task } from "./task";

/** Splits a task line into words; `#"Two words"` and `#[[Note name]]` stay one word. */
export const WORDS = /(?<!\S)#(?:"[^"\n]*"|\[\[[^[\]\n]+\]\])(?!\S)|\S+/g;

/** The project of a `#Word`, `#"Two words"` or `#[[Note]]` token; undefined for any other word. */
export function projectToken(word: string): string | undefined {
  if (word[0] !== "#") return undefined;
  const value = word.slice(1);
  if (value.startsWith('"')) return /^"([^"]*)"$/.exec(value)?.[1].trim() || undefined;
  if (value.startsWith("[[") && !value.endsWith("]]")) return undefined;
  return value || undefined;
}

/** Target and shown text of a `[[Note]]` / `[[Note|alias]]` project, or null for plain text. */
export function projectLink(project: string): { target: string; label: string } | null {
  const m = /^\[\[([^[\]|]+)(?:\|([^[\]]*))?\]\]$/.exec(project);
  if (!m) return null;
  return { target: m[1].trim(), label: m[2]?.trim() || m[1].trim().split("/").pop()! };
}

/**
 * Suggestions for the Project field: the typed text itself first (so Enter can set plain text although a note
 * matches; not for an unfinished `[[`), then values used in the vault and notes (only for the open vault).
 */
export function projectSuggestions(query: string, used: string[], notes: string[], ownVault: boolean, current: string): string[] {
  const text = query.trim();
  const q = text.replace(/^\[\[|\]\]$/g, "").toLowerCase();
  const typed = text !== "" && (!text.startsWith("[[") || projectLink(text)) ? [text] : [];
  const all = new Set([...typed, ...used, ...(ownVault ? notes.map((n) => `[[${n}]]`) : [])]);
  return [...all].filter((v) => v !== current && (v === text || v.toLowerCase().includes(q)));
}

// ---------- filter ----------

/** `Client`, `[[Client]]` and `[[client|Alias]]` are the same project. */
export const projectKey = (project: string): string => (projectLink(project)?.target ?? project.trim()).toLowerCase();

/** The projects chosen in the filter: key -> value for a new task. Empty = no filter. */
export type ChosenProjects = ReadonlyMap<string, string>;

/** The tasks of the chosen projects; all tasks when none is chosen. */
export const inProjects = (tasks: Task[], chosen: ChosenProjects): Task[] =>
  chosen.size === 0 ? tasks : tasks.filter((t) => t.project !== "" && chosen.has(projectKey(t.project)));

export interface ProjectRow {
  key: string;
  /** What a new task gets: the link (without alias) when any task has one, else the plain name. */
  value: string;
  name: string;
  /** Number of tasks that are not done. */
  open: number;
  favourite: boolean;
}

/** The projects that tasks use, plus the chosen ones: favourites first, then those with tasks that are not done, then the rest, each by name. */
export function projectRows(tasks: Task[], favourites: string[], chosen: ChosenProjects): ProjectRow[] {
  const rows = new Map<string, ProjectRow>();
  const row = (project: string): ProjectRow => {
    const key = projectKey(project);
    const target = projectLink(project)?.target;
    const found = rows.get(key) ?? { key, value: project, name: target ?? project, open: 0, favourite: favourites.includes(key) };
    if (target) found.value = `[[${target}]]`;
    rows.set(key, found);
    return found;
  };
  for (const t of tasks) if (t.project !== "") row(t.project).open += t.status === "done" ? 0 : 1;
  for (const value of chosen.values()) row(value);
  const group = (r: ProjectRow) => (r.favourite ? 0 : r.open > 0 ? 1 : 2);
  return [...rows.values()].sort((a, b) => group(a) - group(b) || a.name.localeCompare(b.name));
}
