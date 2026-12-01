import type { Task } from "./model/task";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Local start time of the task, or null without a valid date and time. */
export function taskStart(task: Pick<Task, "targetDate" | "targetTime">): Date | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(task.targetDate);
  const t = /^(\d{1,2}):(\d{2})$/.exec(task.targetTime);
  if (!d || !t) return null;
  return new Date(+d[1], +d[2] - 1, +d[3], +t[1], +t[2]);
}

/** Key that makes a reminder fire once; a changed date or time yields a new key. */
export const reminderKey = (task: Pick<Task, "id" | "targetDate" | "targetTime">): string =>
  `${task.id}|${task.targetDate}|${task.targetTime}`;

/**
 * Tasks to notify now: not done, not yet fired, and now inside [start - lead, start).
 * With lead 0 ("at the time") the window is the start minute itself, [start, start + 1 min).
 */
export function dueReminders(tasks: Task[], now: Date, leadMinutes: number, alreadyFired: Set<string>): Task[] {
  const lead = Math.max(0, leadMinutes) * MINUTE;
  const t = now.getTime();
  return tasks.filter((task) => {
    if (task.status === "done" || alreadyFired.has(reminderKey(task))) return false;
    const start = taskStart(task)?.getTime();
    if (start === undefined) return false;
    return lead === 0 ? t >= start && t < start + MINUTE : t >= start - lead && t < start;
  });
}

export function reminderMessage(task: Pick<Task, "title" | "targetTime" | "targetDate">, now: Date): string {
  const start = taskStart(task);
  const mins = start ? Math.max(0, Math.ceil((start.getTime() - now.getTime()) / MINUTE)) : 0;
  return `${task.title} starts at ${task.targetTime} (${mins === 0 ? "now" : `in ${mins} min`})`;
}

/** Drops fired keys whose task time is more than two days in the past. */
export function pruneKeys(keys: string[], now: Date): string[] {
  const limit = now.getTime() - 2 * DAY;
  return keys.filter((key) => {
    const [, targetDate = "", targetTime = ""] = key.split("|");
    const start = taskStart({ targetDate, targetTime });
    return !start || start.getTime() >= limit;
  });
}
