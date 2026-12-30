import { addDays, toKey } from "./dates";
import type { Features } from "../features";
import { relatedToken, WORDS } from "./related";
import type { Priority } from "./task";

export interface QuickTask {
  title: string;
  targetDate?: string;
  targetTime?: string;
  priority?: Priority;
  related?: string[];
}

const PRIORITY: Record<string, Priority> = { high: "high", h: "high", medium: "medium", med: "medium", m: "medium", low: "low", l: "low" };

/** A real calendar date as YYYY-MM-DD, or undefined (31.02. is not one). */
function ymd(y: number, m: number, d: number): string | undefined {
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? toKey(date) : undefined;
}

/** Without a year: this year, or next year when the day has already passed. */
function withYear(m: number, d: number, now: Date): string | undefined {
  const key = ymd(now.getFullYear(), m, d);
  return key && key < toKey(now) ? ymd(now.getFullYear() + 1, m, d) : key;
}

/** ISO (2026-12-24), German (24.12. / 24.12.2026), US (12/24 / 12/24/2026), plus today/tomorrow. */
export function parseDate(text: string, now: Date = new Date()): string | undefined {
  const s = text.toLowerCase();
  if (s === "today" || s === "heute") return toKey(now);
  if (s === "tomorrow" || s === "morgen") return toKey(addDays(now, 1));
  const year = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return ymd(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})\.(\d{1,2})\.(?:(\d{4}|\d{2}))?$/.exec(s);
  if (m) return m[3] ? ymd(year(m[3]), Number(m[2]), Number(m[1])) : withYear(Number(m[2]), Number(m[1]), now);
  m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?$/.exec(s);
  if (m) return m[3] ? ymd(year(m[3]), Number(m[1]), Number(m[2])) : withYear(Number(m[1]), Number(m[2]), now);
  return undefined;
}

/** 14:30, 9:05, 14.30 or 14 as HH:MM, or undefined. */
export function parseTime(text: string): string | undefined {
  const m = /^(\d{1,2})(?:[:.](\d{2}))?$/.exec(text);
  if (!m || Number(m[1]) > 23 || Number(m[2] ?? 0) > 59) return undefined;
  return `${m[1].padStart(2, "0")}:${m[2] ?? "00"}`;
}

/**
 * Reads "@date", "@date HH:MM", "%time", "!priority" and "#related" tokens out of a task line. Tokens that are not
 * understood, or whose feature is switched off, stay in the title; a missing token leaves its field unset.
 */
export function parseQuick(text: string, now: Date = new Date(), features?: Pick<Features, "priority" | "category" | "targetTime">): QuickTask {
  const on = { priority: true, category: true, targetTime: true, ...features };
  const result: QuickTask = { title: "" };
  let timeAt = -1;
  const words = (text.match(WORDS) ?? []).filter((word, i) => {
    const value = word.slice(1);
    if (word[0] === "@" && value && !result.targetDate) {
      result.targetDate = parseDate(value, now);
      if (result.targetDate) timeAt = i + 1;
      return !result.targetDate;
    }
    // Only with minutes and right behind the date used: "@tomorrow 14 people" is no time.
    if (i === timeAt && on.targetTime && !result.targetTime && /^\d{1,2}:\d{2}$/.test(word)) return !(result.targetTime = parseTime(word));
    if (word[0] === "%" && on.targetTime && value && !result.targetTime) return !(result.targetTime = parseTime(value));
    if (word[0] === "!" && on.priority && value && !result.priority) return !(result.priority = PRIORITY[value.toLowerCase()]);
    const related = on.category ? relatedToken(word) : undefined;
    if (related) {
      result.related = [...new Set([...(result.related ?? []), related])];
      return false;
    }
    return true;
  });
  // A line that is only tokens keeps its text as the title.
  result.title = words.join(" ") || text.trim();
  return result;
}
