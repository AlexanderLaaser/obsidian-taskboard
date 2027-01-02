import type { Task } from "./task";

/**
 * Tasks containing every word of `query` in title, notes or (if `withProject`) the project, ignoring case. Tasks with more
 * words in the title come first, then not-done before done, then the latest change. An empty query returns all tasks.
 */
export function searchTasks(tasks: Task[], query: string, withProject: boolean): Task[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return tasks
    .map((task) => {
      const title = task.title.toLowerCase();
      const rest = [...(withProject ? [task.project] : []), task.notes].join("\n").toLowerCase();
      return { task, matches: words.every((w) => title.includes(w) || rest.includes(w)), inTitle: words.filter((w) => title.includes(w)).length };
    })
    .filter((r) => r.matches)
    .sort((a, b) => b.inTitle - a.inTitle || Number(a.task.status === "done") - Number(b.task.status === "done") || b.task.updated.localeCompare(a.task.updated))
    .map((r) => r.task);
}
