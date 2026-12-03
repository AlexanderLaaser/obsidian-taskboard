import { setIcon } from "obsidian";
import { nextStatus, STATUS_LABEL, type Status } from "./model/task";
import type { TaskStore } from "./store";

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

/** Text label with the status, coloured by status. Every click moves on to the next status. */
export function createLabel(store: TaskStore, id: string, status: Status): HTMLElement {
  const badge = createSpan({ cls: "tb-link-badge", text: STATUS_LABEL[status] });
  badge.dataset.status = status;
  badge.title = `Click for ${STATUS_LABEL[nextStatus(status)]}`;
  badge.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    store.update(id, { status: nextStatus(status) });
  });
  badge.addEventListener("mousedown", (e) => e.preventDefault());
  return badge;
}
