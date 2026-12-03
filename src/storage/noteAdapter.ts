import { App, normalizePath, Notice, TFile } from "obsidian";
import { applyToLine, readNoteLine } from "../model/noteTasks";
import { localTimestamp, type Task } from "../model/task";
import { tasksRoot } from "../paths";
import type { StorageAdapter } from "./adapter";

interface Entry {
  path: string;
  line: number;
  raw: string;
}

/**
 * Reads checkbox tasks from the notes below the task location and writes changes of status, priority and date
 * back into the note line. Task files (the Tasks folder itself) are not scanned; completed tasks are not listed.
 */
export class NoteAdapter implements StorageAdapter {
  private entries = new Map<string, Entry>();
  private parsed = new Map<string, { mtime: number; items: { task: Task; raw: string }[] }>();

  constructor(private app: App, private location: () => string, private vault: () => string) {}

  /** True for notes whose tasks are collected: Markdown below the location, outside the Tasks folder. */
  isNotePath(path: string): boolean {
    if (!path.endsWith(".md")) return false;
    const root = normalizePath(this.location() || "/");
    const inLocation = root === "/" || path.startsWith(`${root}/`);
    const tasks = tasksRoot(this.location());
    return inLocation && !path.startsWith(`${tasks}/`);
  }

  async loadAll(): Promise<Task[]> {
    const tasks: Task[] = [];
    this.entries.clear();
    const seen = new Set<string>();
    for (const file of this.app.vault.getMarkdownFiles()) {
      if (!this.isNotePath(file.path)) continue;
      seen.add(file.path);
      let cached = this.parsed.get(file.path);
      if (!cached || cached.mtime !== file.stat.mtime) {
        cached = { mtime: file.stat.mtime, items: this.scan(file, await this.app.vault.cachedRead(file)) };
        this.parsed.set(file.path, cached);
      }
      for (const { task, raw } of cached.items) {
        tasks.push(task);
        this.entries.set(task.id, { path: file.path, line: task.note!.line, raw });
      }
    }
    for (const path of this.parsed.keys()) if (!seen.has(path)) this.parsed.delete(path);
    return tasks;
  }

  private scan(file: TFile, text: string): { task: Task; raw: string }[] {
    if (!text.includes("[")) return [];
    const items: { task: Task; raw: string }[] = [];
    const created = localTimestamp(new Date(file.stat.ctime));
    let fence = "";
    text.split(/\r?\n/).forEach((line, index) => {
      const marker = /^\s*(```|~~~)/.exec(line);
      if (marker) fence = fence === "" ? marker[1] : fence === marker[1] ? "" : fence;
      if (fence !== "" || marker) return;
      const values = readNoteLine(line);
      // Completed tasks stay in the note only.
      if (!values || values.status === "done" || values.title === "") return;
      const task: Task = {
        id: `note:${file.path}:${index}`,
        title: values.title,
        status: values.status,
        priority: values.priority,
        vault: this.vault(),
        category: "",
        targetDate: values.date,
        targetTime: "",
        timeSpent: 0,
        timerStart: "",
        order: index,
        created,
        updated: created,
        tags: [],
        notes: "",
        extra: [],
        note: { path: file.path, line: index },
      };
      // The raw line lets a write find the task again even if lines moved.
      items.push({ task, raw: line.replace(/\r$/, "") });
    });
    return items;
  }

  async save(task: Task): Promise<void> {
    const entry = this.entries.get(task.id);
    const file = entry && this.app.vault.getAbstractFileByPath(entry.path);
    if (!entry || !(file instanceof TFile)) return;
    let changedTo: string | null = null;
    await this.app.vault.process(file, (data) => {
      const lines = data.split("\n");
      let at = lines[entry.line]?.replace(/\r$/, "") === entry.raw ? entry.line : lines.findIndex((l) => l.replace(/\r$/, "") === entry.raw);
      if (at < 0) {
        new Notice(`Taskboard: the task "${task.title}" changed in its note, so the update was skipped.`);
        return data;
      }
      const cr = lines[at].endsWith("\r") ? "\r" : "";
      const updated = applyToLine(entry.raw, { status: task.status, priority: task.priority, date: task.targetDate });
      if (updated === entry.raw) return data;
      lines[at] = `${updated}${cr}`;
      changedTo = updated;
      return lines.join("\n");
    });
    if (changedTo !== null) entry.raw = changedTo;
  }

  /** Checkbox tasks are never deleted from a note by the board. */
  async remove(): Promise<void> {}

  pathOf(id: string): string | null {
    return this.entries.get(id)?.path ?? null;
  }
}
