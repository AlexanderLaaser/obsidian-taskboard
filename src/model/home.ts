import { coversDay, lastDay, timeOn, type DueRange } from "./range";
import { PRIORITIES, type Task } from "./task";

const rank = (t: Task) => PRIORITIES.indexOf(t.priority);

/** Tasks with a time on `day` (without it: their start time) come first (earliest first), then high priority first, then manual order. */
export const byPriorityOn = (day?: string) => (a: Task, b: Task): number => {
  const [x, y] = [a, b].map((t) => timeOn(t, day).replace("→ ", "").slice(0, 5));
  return Number(x === "") - Number(y === "") || x.localeCompare(y) || rank(a) - rank(b) || a.order - b.order || a.created.localeCompare(b.created);
};
export const byPriority = byPriorityOn();

export interface HomeData {
  /** The most recently due overdue tasks (yesterday first), at most `OVERDUE_LIMIT`. */
  overdue: Task[];
  /** All overdue tasks: their last day has passed and they are not done. */
  overdueAll: Task[];
  /** Planned for today (also as one of several days) and not done. */
  today: Task[];
  doneToday: Task[];
  /** All tasks planned for tomorrow. */
  tomorrow: Task[];
  /** Best backlog candidates to pull into today. */
  suggestions: Task[];
}

export const OVERDUE_LIMIT = 3;

/** The last day has passed and the task is not done. */
export const isOverdue = (t: DueRange & Pick<Task, "status">, todayKey: string): boolean => t.targetDate !== "" && lastDay(t) < todayKey && t.status !== "done";

/** What Today and Done today say while empty; `total` counts the shown tasks of both. */
export function emptyTexts(filtered: boolean, total: number): { today: string; done: string } {
  if (filtered && total === 0) return { today: "No tasks match the filter.", done: "No tasks match the filter." };
  return {
    today: total > 0 ? "All done for today. Nice work!" : "Nothing planned for today. Add one with the plus button or pull one from your backlog.",
    done: "Nothing done yet today.",
  };
}

export function buildHome(tasks: Task[], todayKey: string, tomorrowKey: string, suggestionCount = 5): HomeData {
  const open = (t: Task) => t.status !== "done";
  const overdueAll = tasks
    .filter((t) => isOverdue(t, todayKey))
    .sort((a, b) => lastDay(b).localeCompare(lastDay(a)) || byPriority(a, b));
  return {
    overdue: overdueAll.slice(0, OVERDUE_LIMIT),
    overdueAll,
    today: tasks.filter((t) => coversDay(t, todayKey) && open(t)).sort(byPriorityOn(todayKey)),
    doneToday: tasks.filter((t) => coversDay(t, todayKey) && !open(t)).sort(byPriorityOn(todayKey)),
    tomorrow: tasks.filter((t) => coversDay(t, tomorrowKey)).sort(byPriorityOn(tomorrowKey)),
    suggestions: tasks
      .filter((t) => t.targetDate === "" && open(t))
      .sort((a, b) => rank(a) - rank(b) || b.created.localeCompare(a.created))
      .slice(0, suggestionCount),
  };
}
