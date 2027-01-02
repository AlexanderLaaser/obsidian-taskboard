import { Menu, Notice, setIcon, type App } from "obsidian";
import { formatGerman } from "./model/dates";
import { formatRange } from "./model/range";
import { projectLink } from "./model/project";
import { PRIORITY_LABEL, STATUS_LABEL, STATUSES, type Status, type Task } from "./model/task";
import type { Features } from "./features";
import type { TaskStore } from "./store";

const PRIO_ICON: Record<Task["priority"], string> = { high: "⏫", medium: "🔼", low: "🔽" };

const ICON: Record<Status, string> = { open: "", "in-progress": "", done: "check" };

/** Lets the user choose a status, in a menu below `el`. */
export function showStatusMenu(store: TaskStore, id: string, status: Status, el: HTMLElement): void {
  const menu = new Menu();
  for (const s of STATUSES) menu.addItem((i) => i.setTitle(STATUS_LABEL[s]).setChecked(s === status).onClick(() => store.update(id, { status: s })));
  const { left, bottom } = el.getBoundingClientRect();
  menu.showAtPosition({ x: left, y: bottom }, el.ownerDocument);
}

/** The round status icon in front of a task link: a click ticks off or reopens, a right-click offers every status. */
export function createCheck(store: TaskStore, id: string, status: Status): HTMLElement {
  const check = createSpan({ cls: "tb-link-check" });
  check.dataset.status = status;
  check.title = `Status: ${STATUS_LABEL[status]} – click to ${status === "done" ? "reopen" : "mark as done"}`;
  if (ICON[status]) setIcon(check, ICON[status]);
  check.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    store.update(id, { status: status === "done" ? "open" : "done" });
  });
  check.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    event.stopPropagation();
    showStatusMenu(store, id, status, check);
  });
  // Keep the editor from moving its cursor onto the widget.
  check.addEventListener("mousedown", (e) => e.preventDefault());
  return check;
}

/** Key that changes whenever what the label shows changes (used by the editor widget's eq). */
export const labelKey = (t: Task, f: Features): string =>
  [t.targetDate, t.targetEndDate, f.targetTime && t.targetTime, f.targetTime && t.targetEndTime, f.priority && t.priority, f.category && t.project].join("|");

/** Date and/or time, with the icon of the Due date property. */
function dueChip(parent: HTMLElement, text: string, title: string): void {
  const el = parent.createSpan({ cls: "tb-link-chip", title });
  setIcon(el.createSpan(), "calendar-clock");
  el.createSpan({ text });
}

/** Opens the note of a project wikilink. False when it is in another vault: opening it here would create an empty note. */
export function openProject(app: App, store: TaskStore, vault: string, target: string, sourcePath: string): boolean {
  if (vault !== store.defaultVault() && store.vaults().includes(vault)) {
    new Notice(`Taskboard: this note is in vault "${vault}".`);
    return false;
  }
  void app.workspace.openLinkText(target, sourcePath, "tab");
  return true;
}

/** "# Name" of the task's project; a wikilink is a button that opens the note without triggering what surrounds it. */
export function createProjectLabel(app: App, store: TaskStore, task: Task): HTMLElement {
  const link = projectLink(task.project);
  const name = link?.label ?? task.project;
  const el: HTMLElement = createEl(link ? "button" : "span", { cls: "tb-project", title: `Project: ${name}` });
  setIcon(el.createSpan(), "hash");
  el.createSpan({ text: name });
  if (!link) return el;
  el.addClass("tb-project-link");
  el.setAttribute("type", "button");
  el.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openProject(app, store, task.vault, link.target, store.filePath(task.id) ?? "");
  });
  el.addEventListener("keydown", (event) => (event.key === "Enter" || event.key === " ") && event.stopPropagation());
  // Draggable itself and cancelled, so dragging the label does not drag the card around it.
  el.draggable = true;
  el.addEventListener("dragstart", (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  return el;
}

/**
 * Small chips for date and time (one chip, when set), priority (one icon per level), and the project. Fields whose
 * feature is switched off in the settings are not shown.
 */
export function createLabel(app: App, store: TaskStore, task: Task): HTMLElement {
  const wrap = createSpan({ cls: "tb-link-label" });
  const f = store.features;
  const time = f.targetTime ? task.targetTime : "";
  if (task.targetDate) dueChip(wrap, formatRange(task, formatGerman, f.targetTime), time ? "Due date and time" : "Due date");
  else if (time) dueChip(wrap, time, "Time");
  if (f.priority) wrap.createSpan({ cls: "tb-link-chip", text: PRIO_ICON[task.priority], title: `${PRIORITY_LABEL[task.priority]} priority` });
  if (f.category && task.project) wrap.appendChild(createProjectLabel(app, store, task));
  // Keep the editor from moving its cursor onto the widget.
  wrap.addEventListener("mousedown", (e) => e.preventDefault());
  return wrap;
}
