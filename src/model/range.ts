import { addDays, parseKey, toKey } from "./dates";
import type { Task } from "./task";

/** The due date of a task: a start and an optional end, each with an optional time. */
export type DueRange = Pick<Task, "targetDate" | "targetTime" | "targetEndDate" | "targetEndTime">;

/** True for a real calendar day written as YYYY-MM-DD. */
export const isDay = (key: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(key) && toKey(parseKey(key)) === key;
export const isTime = (time: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(time);

/** True when the end lies before the start; the times only count on the same day and when both are set. */
const isReversed = (r: DueRange): boolean =>
  r.targetEndDate !== "" &&
  (r.targetEndDate < r.targetDate || (r.targetEndDate === r.targetDate && isTime(r.targetTime) && isTime(r.targetEndTime) && r.targetEndTime < r.targetTime));

/** The end that counts, or null: without one, and when a hand-written one is invalid or before the start. */
export function endOf(r: DueRange): { date: string; time: string } | null {
  if (!isDay(r.targetEndDate) || !isDay(r.targetDate) || isReversed(r)) return null;
  return { date: r.targetEndDate, time: isTime(r.targetEndTime) ? r.targetEndTime : "" };
}

/** The last day of the task; its due date when it has no end. */
export const lastDay = (r: DueRange): string => endOf(r)?.date ?? r.targetDate;

export const coversDay = (r: DueRange, day: string): boolean => r.targetDate !== "" && r.targetDate <= day && day <= lastDay(r);

/** The range with start and end in the right order. Without `withTime` the (hidden) times stay where they are if possible. */
export function ordered(r: DueRange, withTime = true): DueRange {
  if (!isReversed(r)) return r;
  const swapped = { targetDate: r.targetEndDate, targetTime: r.targetEndTime, targetEndDate: r.targetDate, targetEndTime: r.targetTime };
  const datesOnly = { ...swapped, targetTime: r.targetTime, targetEndTime: r.targetEndTime };
  return withTime || isReversed(datesOnly) ? swapped : datesOnly;
}

/** `key` moved by the calendar days between `from` and `to`. */
export function shiftDay(key: string, from: string, to: string): string {
  // Rounded, because a day with a clock change has 23 or 25 hours.
  const days = Math.round((parseKey(to).getTime() - parseKey(from).getTime()) / 86_400_000);
  const shifted = toKey(addDays(parseKey(key), days));
  return isDay(shifted) ? shifted : key; // past the year 9999
}

/** What changes when the task starts on `day`: the end moves along, so the length stays. */
export function startOn(r: DueRange, day: string): Partial<DueRange> {
  if (day === "" || !isDay(r.targetDate)) return { targetDate: day, targetEndDate: "", targetEndTime: "" };
  // An ignored end before the start moves too; otherwise it could suddenly count.
  return { targetDate: day, ...(isDay(r.targetEndDate) ? { targetEndDate: shiftDay(r.targetEndDate, r.targetDate, day) } : {}) };
}

/** The end of a range that is dragged in the planner. */
export type Edge = "start" | "end";

/** What changes when one edge is dragged to `day`, at most to the other edge; empty when nothing does. */
export function resizeTo(r: DueRange, edge: Edge, day: string): Partial<DueRange> {
  if (!isDay(r.targetDate)) return {}; // e.g. a sync sent the task to the backlog during the drag
  const last = lastDay(r);
  const [targetDate, targetEndDate] = edge === "start" ? [day < last ? day : last, last] : [r.targetDate, day > r.targetDate ? day : r.targetDate];
  if (targetDate === r.targetDate && targetEndDate === last) return {};
  // The time of an ignored end must not start to count.
  const targetEndTime = endOf(r) ? r.targetEndTime : "";
  const sameDayRange = isTime(r.targetTime) && isTime(targetEndTime) && targetEndTime > r.targetTime;
  if (targetDate === targetEndDate && !sameDayRange) return { targetDate, targetEndDate: "", targetEndTime: "" };
  return { targetDate, targetEndDate, targetEndTime };
}

/** Fills in missing times; on a single day the end is an hour after the start (at most 23:59). */
export function withTimes(r: DueRange): DueRange {
  const targetTime = isTime(r.targetTime) ? r.targetTime : "09:00";
  if (r.targetEndDate === "" || isTime(r.targetEndTime)) return { ...r, targetTime };
  const [h, m] = targetTime.split(":");
  const later = h === "23" ? "23:59" : `${String(Number(h) + 1).padStart(2, "0")}:${m}`;
  return { ...r, targetTime, targetEndTime: r.targetEndDate === r.targetDate ? later : targetTime };
}

/** Adds an end on the start day (`today` without one). */
export function withEnd(r: DueRange, today: string, withTime: boolean): DueRange {
  const day = isDay(r.targetDate) ? r.targetDate : today;
  const next = { ...r, targetDate: day, targetEndDate: day, targetEndTime: "" };
  return withTime && r.targetTime !== "" ? withTimes(next) : next;
}

/** The time to show on `day`: the start on the first day, `→ 13:00` on the last one, nothing in between. */
export function timeOn(r: DueRange, day = r.targetDate): string {
  const end = endOf(r);
  return [day === r.targetDate && r.targetTime, end?.date === day && end.time && `→ ${end.time}`].filter(Boolean).join(" ");
}

/** Whether the last time shown on `day` is still to come or has passed; empty without a time and on done tasks. */
export function timeState(r: DueRange & Pick<Task, "status">, now: Date, day = r.targetDate): "" | "ahead" | "past" {
  const time = timeOn(r, day).slice(-5);
  if (!isDay(day) || !isTime(time) || r.status === "done") return "";
  const clock = [now.getHours(), now.getMinutes()].map((n) => String(n).padStart(2, "0")).join(":");
  return `${day} ${time}` > `${toKey(now)} ${clock}` ? "ahead" : "past";
}

/** The due date as text, `start → end`; `date` formats a day. */
export function formatRange(r: DueRange, date: (key: string) => string, withTime: boolean): string {
  const moment = (day: string, time: string) => [day && date(day), withTime && time].filter(Boolean).join(" ");
  const end = endOf(r);
  return [moment(r.targetDate, r.targetTime), ...(end ? [moment(end.date, end.time)] : [])].join(" → ");
}
