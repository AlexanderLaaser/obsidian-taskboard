import { Menu, Notice, setIcon, type App } from "obsidian";
import { formatGerman } from "./model/dates";
import { relatedLink } from "./model/related";
import { PRIORITY_LABEL, STATUS_LABEL, STATUSES, type Status, type Task } from "./model/task";
import type { Features } from "./features";
import type { TaskStore } from "./store";

const PRIO_ICON: Record<Task["priority"], string> = { high: "⏫", medium: "🔼", low: "🔽" };

const ICON: Record<Status, string> = { open: "", "in-progress": "loader-circle", "on-hold": "pause", done: "check" };

/** The round status icon in front of a task link: a click toggles done / open, with `menu` a right-click offers every status. */
export function createCheck(store: TaskStore, id: string, status: Status, menu = false): HTMLElement {
  const check = createSpan({ cls: "tb-link-check" });
  check.dataset.status = status;
  check.title = `${STATUS_LABEL[status]} – click to ${status === "done" ? "reopen" : "mark as done"}${menu ? ", right-click for all statuses" : ""}`;
  if (ICON[status]) setIcon(check, ICON[status]);
  const toggle = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    store.update(id, { status: status === "done" ? "open" : "done" });
  };
  check.addEventListener("click", toggle);
  if (menu) {
    check.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const choices = new Menu();
      for (const s of STATUSES) choices.addItem((i) => i.setTitle(STATUS_LABEL[s]).setChecked(s === status).onClick(() => store.update(id, { status: s })));
      choices.showAtMouseEvent(event);
    });
  }
  // Keep the editor from moving its cursor onto the widget.
  check.addEventListener("mousedown", (e) => e.preventDefault());
  return check;
}

/** Key that changes whenever what the label shows changes (used by the editor widget's eq). */
export const labelKey = (t: Task, f: Features): string =>
  [t.targetDate, f.targetTime && t.targetTime, f.priority && t.priority, f.category && JSON.stringify(t.related)].join("|");

/** Date and/or time, with the icon of the Due date property. */
function dueChip(parent: HTMLElement, text: string, title: string): void {
  const el = parent.createSpan({ cls: "tb-link-chip", title });
  setIcon(el.createSpan(), "calendar-clock");
  el.createSpan({ text });
}

/** Opens the note of a Related wikilink. False when it is in another vault: opening it here would create an empty note. */
export function openRelated(app: App, store: TaskStore, vault: string, target: string, sourcePath: string): boolean {
  if (vault !== store.defaultVault() && store.vaults().includes(vault)) {
    new Notice(`Taskboard: this note is in vault "${vault}".`);
    return false;
  }
  void app.workspace.openLinkText(target, sourcePath, "tab");
  return true;
}

/** One Related entry; a wikilink is a button that opens the note without triggering what surrounds it. */
export function createRelatedChip(app: App, store: TaskStore, task: Task, entry: string): HTMLElement {
  const link = relatedLink(entry);
  const el: HTMLElement = createEl(link ? "button" : "span", { cls: "tb-tag tb-time tb-cat", title: "Related" });
  setIcon(el.createSpan(), "tag");
  el.createSpan({ text: link?.label ?? entry });
  if (!link) return el;
  el.addClass("tb-related-link");
  el.setAttribute("type", "button");
  el.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    openRelated(app, store, task.vault, link.target, store.filePath(task.id) ?? "");
  });
  el.addEventListener("keydown", (event) => (event.key === "Enter" || event.key === " ") && event.stopPropagation());
  // Draggable itself and cancelled, so dragging the chip does not drag the card around it.
  el.draggable = true;
  el.addEventListener("dragstart", (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  return el;
}

/**
 * Small chips for date and time (one chip, when set), priority (one icon per level) and one per Related entry. Fields whose
 * feature is switched off in the settings are not shown.
 */
export function createLabel(app: App, store: TaskStore, task: Task): HTMLElement {
  const wrap = createSpan({ cls: "tb-link-label" });
  const f = store.features;
  const time = f.targetTime ? task.targetTime : "";
  if (task.targetDate) dueChip(wrap, [formatGerman(task.targetDate), time].filter(Boolean).join(" "), time ? "Due date and time" : "Due date");
  else if (time) dueChip(wrap, time, "Time");
  if (f.priority) wrap.createSpan({ cls: "tb-link-chip", text: PRIO_ICON[task.priority], title: `${PRIORITY_LABEL[task.priority]} priority` });
  // Same look as the chips on the board.
  for (const entry of f.category ? task.related : []) {
    wrap.appendChild(createRelatedChip(app, store, task, entry)).addClass("tb-link-cat");
  }
  // Keep the editor from moving its cursor onto the widget.
  wrap.addEventListener("mousedown", (e) => e.preventDefault());
  return wrap;
}
