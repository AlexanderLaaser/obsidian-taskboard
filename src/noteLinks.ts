import { Editor, MarkdownRenderChild, Notice, TFile, type MarkdownPostProcessorContext } from "obsidian";
import { createCheck, createLabel } from "./linkParts";
import { parseQuick } from "./model/quickAdd";
import type TaskPlugin from "./main";
import { TaskModal } from "./view/TaskModal";

const BULLET = /^(\s*(?:[-*+]|\d+[.)])\s+)(\[.\]\s+)?/;

/** Text to turn into a task: the selection, or the current line without its list bullet. Returns the range to replace. */
export function taskTextFrom(editor: Editor): { title: string; from: { line: number; ch: number }; to: { line: number; ch: number } } | null {
  const selection = editor.getSelection();
  if (selection.trim() !== "") {
    return { title: selection.replace(/\s+/g, " ").trim(), from: editor.getCursor("from"), to: editor.getCursor("to") };
  }
  const cursor = editor.getCursor();
  const text = editor.getLine(cursor.line);
  const bullet = BULLET.exec(text);
  // A checkbox is replaced together with the text: the link's badge shows the status instead.
  const start = bullet?.[1].length ?? 0;
  const title = text.slice(bullet ? bullet[0].length : 0).replace(/\s+/g, " ").trim();
  if (title === "") return null;
  return { title, from: { line: cursor.line, ch: start }, to: { line: cursor.line, ch: text.length } };
}

/** Creates a task from the editor text and replaces that text with a link to the new task file. */
export async function createTaskFromEditor(plugin: TaskPlugin, editor: Editor, note: TFile | null): Promise<void> {
  const target = taskTextFrom(editor);
  if (!target) {
    new Notice("Taskboard: select some text or put the cursor on a line first.");
    return;
  }
  const link = await createLinkedTask(plugin, target.title, note?.path ?? null);
  if (link) editor.replaceRange(link, target.from, target.to);
}

/**
 * Creates a task from a line's text (quick-add tokens included) with a `source` link to the note,
 * and returns a Markdown link to the new task file (null when the file could not be found).
 */
export async function createLinkedTask(plugin: TaskPlugin, text: string, notePath: string | null): Promise<string | null> {
  const { store, app } = plugin;
  const quick = parseQuick(text, new Date(), store.features);
  const task = store.create({ ...quick, source: notePath ? `[[${notePath.replace(/\.md$/, "")}]]` : "" });
  await store.whenIdle();
  const path = store.filePath(task.id);
  const file = path ? app.vault.getAbstractFileByPath(path) : null;
  if (!(file instanceof TFile)) {
    new Notice("Taskboard: the task was created, but its file could not be linked.");
    return null;
  }
  return app.fileManager.generateMarkdownLink(file, notePath ?? "", undefined, quick.title);
}

/** True when nothing but whitespace or the list bullet comes before `el` in its list item. */
function startsItem(el: HTMLElement): boolean {
  for (let n = el.previousSibling; n; n = n.previousSibling) {
    if (n.nodeType === Node.TEXT_NODE && !n.textContent?.trim()) continue;
    if (n instanceof HTMLElement && (n.hasClass("list-bullet") || n.hasClass("list-collapse-indicator"))) continue;
    return false;
  }
  return true;
}

/** Shows the task's current title and a live status badge on every link that points to a task file (reading view). */
export function registerTaskLinks(plugin: TaskPlugin): void {
  plugin.registerMarkdownPostProcessor((el: HTMLElement, ctx: MarkdownPostProcessorContext) => {
    for (const a of Array.from(el.querySelectorAll<HTMLAnchorElement>("a.internal-link"))) {
      const href = (a.getAttribute("data-href") ?? a.getAttribute("href") ?? "").split("#")[0];
      const file = href ? plugin.app.metadataCache.getFirstLinkpathDest(href, ctx.sourcePath) : null;
      if (!file || !plugin.backend.isOwnTaskPath(file.path)) continue;
      // Looked up until found: notes that are open at startup are rendered before the tasks are loaded.
      let id = plugin.store.taskForPath(file.path)?.id;
      // A plain click opens the task in the plugin; Ctrl/Cmd+click keeps Obsidian's behaviour (open the file).
      a.addEventListener(
        "click",
        (event) => {
          if (event.metaKey || event.ctrlKey || event.button !== 0 || !id || !plugin.store.get(id)) return;
          event.preventDefault();
          event.stopImmediatePropagation();
          new TaskModal(plugin.app, plugin.store, id).open();
        },
        true,
      );
      const holder = createSpan({ cls: "tb-link-parts" });
      a.before(holder);
      // A list item that starts with the link hides its bullet: the round check takes its place.
      const li = holder.parentElement?.tagName === "LI" && startsItem(holder) ? holder.parentElement : null;
      const label = createSpan();
      a.after(label);
      const linkText = Array.from(a.childNodes);
      const child = new MarkdownRenderChild(holder);
      const update = () => {
        id ??= plugin.store.taskForPath(file.path)?.id;
        const current = id ? plugin.store.get(id) : undefined;
        holder.empty();
        label.empty();
        a.classList.toggle("tb-link-done", current?.status === "done");
        li?.toggleClass("tb-task-item", !!current);
        a.replaceChildren(...(current?.title ? [current.title] : linkText));
        if (!current) return;
        holder.appendChild(createCheck(plugin.store, current.id, current.status, true));
        label.appendChild(createLabel(plugin.app, plugin.store, current));
      };
      child.onload = () => {
        update();
        child.register(plugin.store.subscribe(update));
        child.register(plugin.onSettingsChanged(update));
      };
      child.onunload = () => {
        li?.removeClass("tb-task-item");
        holder.remove();
        label.remove();
        a.classList.remove("tb-link-done");
        a.replaceChildren(...linkText);
      };
      ctx.addChild(child);
    }
  });
}
