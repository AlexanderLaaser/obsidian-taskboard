import { Notice, setIcon, type App } from "obsidian";
import { formatGerman } from "./model/dates";
import { relatedLink } from "./model/related";
import { nextStatus, PRIORITY_LABEL, STATUS_LABEL, type Status, type Task } from "./model/task";
import type { Features } from "./features";
import type { TaskStore } from "./store";

const PRIO_ICON: Record<Task["priority"], string> = { high: "⏫", medium: "🔼", low: "🔽" };

const ICON: Record<Status, string> = { open: "", "in-progress": "loader-circle", "on-hold": "pause", done: "check" };

/** The round checkbox in front of a task link: its look shows the status, a click toggles done / open. */
export function createCheck(store: TaskStore, id: string, status: Status): HTMLElement {
  const check = createSpan({ cls: "tb-link-check" });
  check.dataset.status = status;
  check.title = `${STATUS_LABEL[status]} – click to ${status === "done" ? "reopen" : "mark as done"}`;
  if (ICON[status]) setIcon(check, ICON[status]);
  const toggle = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    store.update(id, { status: status === "done" ? "open" : "done" });
  };
  check.addEventListener("click", toggle);
  // Keep the editor from moving its cursor onto the widget.
  check.addEventListener("mousedown", (e) => e.preventDefault());
  return check;
}

/** Key that changes whenever what the label shows changes (used by the editor widget's eq). */
export const labelKey = (t: Task, f: Features): string =>
  [t.status, t.targetDate, f.targetTime && t.targetTime, f.priority && t.priority, f.category && JSON.stringify(t.related)].join("|");

function chip(parent: HTMLElement, icon: string, text: string, title: string): void {
  const el = parent.createSpan({ cls: "tb-link-chip", title });
  el.createSpan({ text: icon });
  if (text) el.createSpan({ text });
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
 * Status label (coloured by status; every click moves on to the next status), followed by small chips
 * for date and time (one chip, when set), priority (one icon per level) and one per Related entry. Fields whose
 * feature is switched off in the settings are not shown.
 */
export function createLabel(app: App, store: TaskStore, task: Task): HTMLElement {
  const { id, status } = task;
  const wrap = createSpan({ cls: "tb-link-label" });
  const badge = wrap.createSpan({ cls: "tb-link-badge", text: STATUS_LABEL[status] });
  badge.dataset.status = status;
  badge.title = `Click for ${STATUS_LABEL[nextStatus(status)]}`;
  badge.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    store.update(id, { status: nextStatus(status) });
  });
  const f = store.features;
  const time = f.targetTime ? task.targetTime : "";
  if (task.targetDate) chip(wrap, "📅", [formatGerman(task.targetDate), time].filter(Boolean).join(" "), time ? "Target date and time" : "Target date");
  else if (time) chip(wrap, "⏰", time, "Time");
  if (f.priority) chip(wrap, PRIO_ICON[task.priority], "", `${PRIORITY_LABEL[task.priority]} priority`);
  // Same look as the chips on the board.
  for (const entry of f.category ? task.related : []) {
    wrap.appendChild(createRelatedChip(app, store, task, entry)).addClass("tb-link-cat");
  }
  // Keep the editor from moving its cursor onto the widget.
  wrap.addEventListener("mousedown", (e) => e.preventDefault());
  return wrap;
}
