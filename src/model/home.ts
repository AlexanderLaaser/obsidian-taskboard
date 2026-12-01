import { PRIORITIES, type Priority, type Task } from "./task";

const rank = (t: Task) => PRIORITIES.indexOf(t.priority);

/** Tasks with a target time come first (earliest first), then high priority first, then manual order. */
export const byPriority = (a: Task, b: Task): number =>
  Number(a.targetTime === "") - Number(b.targetTime === "") || a.targetTime.localeCompare(b.targetTime) || rank(a) - rank(b) || a.order - b.order || a.created.localeCompare(b.created);

export interface HomeData {
  /** The oldest overdue tasks (by creation date), at most `OVERDUE_LIMIT`. */
  overdue: Task[];
  /** All overdue tasks: planned for an earlier day and not done. */
  overdueAll: Task[];
  /** Planned for today and not done. */
  today: Task[];
  doneToday: Task[];
  /** In progress, but planned for another day (or none): easy to lose sight of. */
  alsoInProgress: Task[];
  /** Tomorrow's first tasks, at most `TOMORROW_LIMIT`. */
  tomorrow: Task[];
  /** All tasks planned for tomorrow. */
  tomorrowAll: Task[];
  /** Best backlog candidates to pull into today. */
  suggestions: Task[];
}

export const OVERDUE_LIMIT = 5;
export const TOMORROW_LIMIT = 5;

export function buildHome(tasks: Task[], todayKey: string, tomorrowKey: string, suggestionCount = 5): HomeData {
  const open = (t: Task) => t.status !== "done";
  const tomorrowAll = tasks.filter((t) => t.targetDate === tomorrowKey).sort(byPriority);
  const overdueAll = tasks
    .filter((t) => t.targetDate !== "" && t.targetDate < todayKey && open(t))
    .sort((a, b) => a.created.localeCompare(b.created) || byPriority(a, b));
  return {
    overdue: overdueAll.slice(0, OVERDUE_LIMIT),
    overdueAll,
    today: tasks.filter((t) => t.targetDate === todayKey && open(t)).sort(byPriority),
    doneToday: tasks.filter((t) => t.targetDate === todayKey && !open(t)).sort(byPriority),
    alsoInProgress: tasks.filter((t) => t.status === "in-progress" && t.targetDate !== todayKey && !(t.targetDate !== "" && t.targetDate < todayKey)).sort(byPriority),
    tomorrow: tomorrowAll.slice(0, TOMORROW_LIMIT),
    tomorrowAll,
    suggestions: tasks
      .filter((t) => t.targetDate === "" && open(t))
      .sort((a, b) => rank(a) - rank(b) || b.created.localeCompare(a.created))
      .slice(0, suggestionCount),
  };
}

export interface QuickAdd {
  title: string;
  category: string;
  priority?: Priority;
  /** "HH:MM" from an `@14:30` token. */
  time?: string;
}

/**
 * Todoist-style shorthand: "Call Anna #Work !high". `#word` sets the category, `!high|!medium|!low`
 * (or !1, !2, !3) the priority, `@14:30` the time. Everything else is the title.
 */
export function parseQuickAdd(text: string): QuickAdd {
  let category = "";
  let priority: Priority | undefined;
  let time: string | undefined;
  const words = text.trim().split(/\s+/).filter((word) => {
    const tag = /^#(\S+)$/.exec(word);
    if (tag) {
      category = tag[1];
      return false;
    }
    const at = /^@(\d{1,2}):(\d{2})$/.exec(word);
    if (at && Number(at[1]) < 24 && Number(at[2]) < 60) {
      time = `${at[1].padStart(2, "0")}:${at[2]}`;
      return false;
    }
    const prio = /^!(high|medium|low|1|2|3)$/i.exec(word);
    if (prio) {
      const v = prio[1].toLowerCase();
      priority = v === "1" ? "high" : v === "2" ? "medium" : v === "3" ? "low" : (v as Priority);
      return false;
    }
    return true;
  });
  return { title: words.join(" "), category, priority, time };
}
