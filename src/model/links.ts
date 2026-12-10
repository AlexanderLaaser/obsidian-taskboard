const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const decode = (s: string) => {
  try {
    return decodeURI(s);
  } catch {
    return s;
  }
};

/**
 * Replaces the shown text of links to a task ([[target|Old]] and [Old](target)) that still show its old title.
 * Links with any other text are left alone; `isTask` says whether a link target is the task's file.
 */
export function retitleLinks(text: string, oldTitle: string, newTitle: string, isTask: (target: string) => boolean): string {
  const old = escape(oldTitle);
  const shown = newTitle.replace(/[[\]|]/g, " ").trim();
  return text
    .replace(new RegExp(`\\[\\[([^\\]|]+)\\|${old}\\]\\]`, "g"), (all, target: string) => (isTask(target.split("#")[0]) ? `[[${target}|${shown}]]` : all))
    .replace(new RegExp(`\\[${old}\\]\\(((?:[^()\\s]|\\([^()]*\\))+)\\)`, "g"), (all, target: string) =>
      isTask(decode(target.replace(/^<|>$/g, "")).split("#")[0]) ? `[${shown}](${target})` : all,
    );
}
