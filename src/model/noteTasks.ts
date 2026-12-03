import type { Priority, Status } from "./task";

/**
 * Checkbox tasks inside ordinary notes ("- [ ] Call Anna ⏫ 📅 2026-12-01").
 * The syntax follows the Obsidian Tasks conventions: the mark is the status, emojis carry priority and date.
 *
 *   [ ] open   [/] in progress   [>] on hold   [x] done
 */
export interface NoteLine {
  /** Everything in front of the mark, including "[": indentation, bullet and bracket. */
  head: string;
  mark: string;
  /** Text after the closing bracket (starting with the space). */
  rest: string;
}

const LINE = /^(\s*(?:[-*+]|\d+[.)])\s+\[)(.)(\])(\s.*|)$/;

export function parseNoteLine(line: string): NoteLine | null {
  const m = LINE.exec(line);
  if (!m) return null;
  return { head: m[1], mark: m[2], rest: `${m[3]}${m[4]}` };
}

export function statusFromMark(mark: string): Status | null {
  switch (mark) {
    case " ": return "open";
    case "/": return "in-progress";
    case ">": return "on-hold";
    case "x":
    case "X": return "done";
    default: return null;
  }
}

export const markFromStatus = (status: Status): string =>
  status === "done" ? "x" : status === "in-progress" ? "/" : status === "on-hold" ? ">" : " ";

const PRIORITY_EMOJI: Record<Priority, string> = { high: "⏫", medium: "🔼", low: "🔽" };
const EMOJI_PRIORITY: Record<string, Priority> = { "🔺": "high", "⏫": "high", "🔼": "medium", "🔽": "low", "⏬": "low" };
const PRIORITY_WORD = /(^|\s)!(high|medium|low|1|2|3)(?=\s|$)/;
const WORD_PRIORITY: Record<string, Priority> = { high: "high", "1": "high", medium: "medium", "2": "medium", low: "low", "3": "low" };
const EMOJI_RE = /\s?[🔺⏫🔼🔽⏬]/u;
const DUE_RE = /\s?📅\s*(\d{4}-\d{2}-\d{2})/u;
const SCHEDULED_RE = /\s?⏳\s*(\d{4}-\d{2}-\d{2})/u;
const OTHER_DATES_RE = /\s?[🛫✅➕❌]\s*\d{4}-\d{2}-\d{2}/gu;

export interface NoteMeta {
  title: string;
  priority: Priority;
  /** YYYY-MM-DD from 📅 (due) or, failing that, ⏳ (scheduled); empty when none. */
  date: string;
}

export function readMeta(text: string): NoteMeta {
  let priority: Priority = "medium";
  const emoji = /[🔺⏫🔼🔽⏬]/u.exec(text);
  const word = PRIORITY_WORD.exec(text);
  if (emoji) priority = EMOJI_PRIORITY[emoji[0]];
  else if (word) priority = WORD_PRIORITY[word[2]];
  const date = (DUE_RE.exec(text) ?? SCHEDULED_RE.exec(text))?.[1] ?? "";
  const title = text
    .replace(OTHER_DATES_RE, "")
    .replace(DUE_RE, "")
    .replace(SCHEDULED_RE, "")
    .replace(new RegExp(EMOJI_RE.source, "gu"), "")
    .replace(PRIORITY_WORD, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return { title, priority, date };
}

export interface NoteTaskValues {
  status: Status;
  priority: Priority;
  date: string;
}

/** Reads the values of a checkbox line, or null when it is not a supported open task. */
export function readNoteLine(line: string): (NoteTaskValues & { title: string }) | null {
  const parsed = parseNoteLine(line);
  if (!parsed) return null;
  const status = statusFromMark(parsed.mark);
  if (!status) return null;
  const meta = readMeta(parsed.rest.replace(/^\]/, ""));
  return { status, priority: meta.priority, date: meta.date, title: meta.title };
}

/**
 * Returns the line with status, priority and date changed to `next`. Only what differs is touched,
 * everything else in the line (other emojis, tags, links) stays as it is.
 */
export function applyToLine(line: string, next: NoteTaskValues): string {
  const parsed = parseNoteLine(line);
  if (!parsed) return line;
  const current = readMeta(parsed.rest.replace(/^\]/, ""));
  const currentStatus = statusFromMark(parsed.mark);
  let rest = parsed.rest;
  let mark = parsed.mark;

  if (currentStatus !== next.status) mark = markFromStatus(next.status);

  if (current.priority !== next.priority) {
    const hadWord = PRIORITY_WORD.test(rest);
    rest = rest.replace(new RegExp(EMOJI_RE.source, "gu"), "").replace(PRIORITY_WORD, "$1");
    if (next.priority !== "medium" || hadWord) {
      rest = hadWord ? `${rest.trimEnd()} !${next.priority}` : `${rest.trimEnd()} ${PRIORITY_EMOJI[next.priority]}`;
    }
  }

  if (current.date !== next.date) {
    const re = DUE_RE.test(rest) ? DUE_RE : SCHEDULED_RE.test(rest) ? SCHEDULED_RE : null;
    if (next.date === "") rest = re ? rest.replace(re, "") : rest;
    else if (re) rest = rest.replace(re, (all) => all.replace(/\d{4}-\d{2}-\d{2}/, next.date));
    else rest = `${rest.trimEnd()} 📅 ${next.date}`;
  }
  return `${parsed.head}${mark}${rest}`;
}
