import { App, Menu, MenuItem, Notice, TFile } from "obsidian";
import { PRIORITIES, PRIORITY_LABEL, STATUSES, STATUS_LABEL, type Task } from "../model/task";
import { addDays, toKey } from "../model/dates";
import type { TaskStore } from "../store";

/** Opens the task's Markdown file as a normal note. Tasks of another vault have no file here. */
export async function openTaskFile(app: App, store: TaskStore, id: string): Promise<boolean> {
  await store.whenIdle();
  const path = store.filePath(id);
  const file = path ? app.vault.getAbstractFileByPath(path) : null;
  if (!(file instanceof TFile)) {
    new Notice("This task lives in another vault or has not been saved yet.");
    return false;
  }
  await app.workspace.getLeaf("tab").openFile(file);
  return true;
}

/** Opens the note that holds a checkbox task, at the task's line. */
export async function openNoteTask(app: App, task: Task): Promise<void> {
  const file = task.note ? app.vault.getAbstractFileByPath(task.note.path) : null;
  if (!(file instanceof TFile) || !task.note) {
    new Notice("The note of this task could not be found.");
    return;
  }
  await app.workspace.getLeaf("tab").openFile(file, { eState: { line: task.note.line } });
}

export interface Host {
  app: App;
  store: TaskStore;
  onopen: (id: string) => void;
}

let host: Host | null = null;

/** The board view registers itself here so any task card can open the context menu. */
export function setMenuHost(next: Host): void {
  host = next;
}

/** Only clears the registration if it still belongs to the closing view (a newer view may have replaced it). */
export function clearMenuHost(old: Host): void {
  if (host === old) host = null;
}

/** Submenus are not in the public typings; fall back to a flat list where unavailable. */
function submenu(menu: Menu, title: string, icon: string, fill: (sub: Menu) => void): void {
  menu.addItem((item: MenuItem) => {
    item.setTitle(title).setIcon(icon);
    const sub = (item as unknown as { setSubmenu?: () => Menu }).setSubmenu?.();
    if (sub) fill(sub);
  });
}

export function showTaskMenu(task: Task, event: MouseEvent): void {
  if (!host) return;
  const { app, store, onopen } = host;
  event.preventDefault();
  event.stopPropagation();
  const menu = new Menu();

  const note = !!task.note;
  if (note) {
    menu.addItem((i) => i.setTitle("Open note").setIcon("file-text").onClick(() => void openNoteTask(app, task)));
  } else {
    menu.addItem((i) => i.setTitle("Open task").setIcon("square-pen").onClick(() => onopen(task.id)));
    menu.addItem((i) => i.setTitle("Open as note").setIcon("maximize-2").onClick(() => void openTaskFile(app, store, task.id)));
    menu.addItem((i) => i.setTitle("Duplicate").setIcon("copy").onClick(() => store.duplicate(task.id)));
  }
  menu.addSeparator();

  submenu(menu, "Status", "loader-circle", (sub) => {
    for (const s of STATUSES) {
      sub.addItem((i) => i.setTitle(STATUS_LABEL[s]).setChecked(task.status === s).onClick(() => store.update(task.id, { status: s })));
    }
  });

  if (store.features.priority) {
    submenu(menu, "Priority", "signal", (sub) => {
      for (const p of PRIORITIES) {
        sub.addItem((i) => i.setTitle(PRIORITY_LABEL[p]).setChecked(task.priority === p).onClick(() => store.update(task.id, { priority: p })));
      }
    });
  }

  if (!note) submenu(menu, "Category", "tag", (sub) => {
    sub.addItem((i) => i.setTitle("None").setChecked(task.category === "").onClick(() => store.update(task.id, { category: "" })));
    for (const c of store.categories(task.vault)) {
      sub.addItem((i) => i.setTitle(c).setChecked(task.category === c).onClick(() => store.update(task.id, { category: c })));
    }
  });

  submenu(menu, "Target date", "calendar", (sub) => {
    const today = new Date();
    const mondayOffset = (8 - today.getDay()) % 7 || 7;
    const options: [string, string][] = [
      ["Today", toKey(today)],
      ["Tomorrow", toKey(addDays(today, 1))],
      ["Next Monday", toKey(addDays(today, mondayOffset))],
      ["No date (backlog)", ""],
    ];
    for (const [label, key] of options) {
      sub.addItem((i) => i.setTitle(label).setChecked(task.targetDate === key).onClick(() => store.setDay(task.id, key)));
    }
  });

  const vaults = store.vaults();
  if (vaults.length > 1 && !note) {
    submenu(menu, "Vault", "vault", (sub) => {
      for (const v of vaults) {
        sub.addItem((i) => i.setTitle(v).setChecked(task.vault === v).onClick(() => store.update(task.id, { vault: v, category: "" })));
      }
    });
  }

  if (!note) menu.addSeparator();
  if (!note) menu.addItem((i) => i.setTitle("Delete").setIcon("trash-2").setWarning(true).onClick(() => store.remove(task.id)));

  menu.showAtMouseEvent(event);
}
