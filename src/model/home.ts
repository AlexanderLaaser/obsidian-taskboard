import { PRIORITIES, type Task } from "./task";

const rank = (t: Task) => PRIORITIES.indexOf(t.priority);

/** Tasks with a target time come first (earliest first), then high priority first, then manual order. */
export const byPriority = (a: Task, b: Task): number =>
  Number(a.targetTime === "") - Number(b.targetTime === "") || a.targetTime.localeCompare(b.targetTime) || rank(a) - rank(b) || a.order - b.order || a.created.localeCompare(b.created);

export interface HomeData {
  /** The most recently due overdue tasks (yesterday first), at most `OVERDUE_LIMIT`. */
  overdue: Task[];
  /** All overdue tasks: planned for an earlier day and not done. */
  overdueAll: Task[];
  /** Planned for today and not done. */
  today: Task[];
  doneToday: Task[];
  /** In progress, but planned for another day (or none): easy to lose sight of. */
  alsoInProgress: Task[];
  /** All tasks planned for tomorrow. */
  tomorrow: Task[];
  /** Best backlog candidates to pull into today. */
  suggestions: Task[];
}

export const OVERDUE_LIMIT = 3;

/** Planned for an earlier day and not done. */
export const isOverdue = (t: Pick<Task, "targetDate" | "status">, todayKey: string): boolean => t.targetDate !== "" && t.targetDate < todayKey && t.status !== "done";

export function buildHome(tasks: Task[], todayKey: string, tomorrowKey: string, suggestionCount = 5): HomeData {
  const open = (t: Task) => t.status !== "done";
  const overdueAll = tasks
    .filter((t) => isOverdue(t, todayKey))
    .sort((a, b) => b.targetDate.localeCompare(a.targetDate) || byPriority(a, b));
  return {
    overdue: overdueAll.slice(0, OVERDUE_LIMIT),
    overdueAll,
    today: tasks.filter((t) => t.targetDate === todayKey && open(t)).sort(byPriority),
    doneToday: tasks.filter((t) => t.targetDate === todayKey && !open(t)).sort(byPriority),
    alsoInProgress: tasks.filter((t) => t.status === "in-progress" && t.targetDate !== todayKey && !isOverdue(t, todayKey)).sort(byPriority),
    tomorrow: tasks.filter((t) => t.targetDate === tomorrowKey).sort(byPriority),
    suggestions: tasks
      .filter((t) => t.targetDate === "" && open(t))
      .sort((a, b) => rank(a) - rank(b) || b.created.localeCompare(a.created))
      .slice(0, suggestionCount),
  };
}
