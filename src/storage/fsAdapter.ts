import { fileNameFor, parseTask, serializeTask, type Task } from "../model/task";
import { STATUS_FOLDERS, statusFolder, uniqueFileName } from "../paths";
import type { StorageAdapter } from "./adapter";

type Fs = typeof import("node:fs/promises");

/**
 * Reads and writes task files directly on disk. Desktop only: node modules are loaded lazily,
 * so merely bundling this class does not break the plugin on mobile.
 *
 * With `byStatus` the files live in one subfolder per status below `dir` (see statusFolder) and
 * move when the status changes; without it they all sit directly in `dir` (the outbox).
 */
export class FsAdapter implements StorageAdapter {
  private files = new Map<string, string>(); // task id -> path relative to dir

  constructor(readonly dir: string, private byStatus = false) {}

  private fs(): Promise<Fs> {
    // Plain require: Obsidian's bundle runs in a webview where a dynamic import() of a node module cannot resolve.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return Promise.resolve((require("fs") as typeof import("node:fs")).promises);
  }

  /** Folders below `dir` that hold task files: "" (the root) plus the status folders. */
  private folders(): string[] {
    return this.byStatus ? ["", ...STATUS_FOLDERS] : [""];
  }

  private async list(fs: Fs, folder: string): Promise<string[]> {
    try {
      return await fs.readdir(folder ? `${this.dir}/${folder}` : this.dir);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "ENOTDIR") return [];
      throw error;
    }
  }

  async loadAll(): Promise<Task[]> {
    const fs = await this.fs();
    this.files.clear();
    const tasks: Task[] = [];
    for (const folder of this.folders()) {
      for (const name of await this.list(fs, folder)) {
        if (!name.endsWith(".md") || name.startsWith(".")) continue;
        const rel = folder ? `${folder}/${name}` : name;
        let text: string;
        try {
          text = await fs.readFile(`${this.dir}/${rel}`, "utf8");
        } catch {
          continue; // a directory called "x.md", or the file vanished meanwhile
        }
        const task = parseTask(text);
        if (!task) continue;
        this.files.set(task.id, rel);
        tasks.push(task);
      }
    }
    if (this.byStatus) {
      // One-time migration: a file lying directly in the items folder goes to its status folder.
      for (const task of tasks) {
        const rel = this.files.get(task.id);
        if (!rel || rel.includes("/")) continue;
        try {
          await this.moveToStatusFolder(fs, task, rel);
        } catch {
          /* read-only or locked: the next save moves it */
        }
      }
    }
    return tasks;
  }

  /** Moves the file of `task` (currently at `rel`) into the folder of its status. Keeps the name unless taken. */
  private async moveToStatusFolder(fs: Fs, task: Task, rel: string): Promise<void> {
    const folder = statusFolder(task.status);
    const current = rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "";
    if (current === folder) return;
    await fs.mkdir(`${this.dir}/${folder}`, { recursive: true });
    const name = rel.slice(rel.lastIndexOf("/") + 1);
    // Names are unique across the tree, so normally the name is kept; only a stray duplicate gets a suffix.
    const taken = await this.takenNames(fs);
    const inTarget = new Set((await this.list(fs, folder)).map((n) => n.toLowerCase()));
    const target = `${folder}/${inTarget.has(name.toLowerCase()) ? uniqueFileName(name, taken) : name}`;
    await fs.rename(`${this.dir}/${rel}`, `${this.dir}/${target}`);
    this.files.set(task.id, target);
  }

  async save(task: Task): Promise<void> {
    const fs = await this.fs();
    let rel = this.files.get(task.id);
    if (!rel) {
      const name = uniqueFileName(fileNameFor(task.title), await this.takenNames(fs));
      rel = this.byStatus ? `${statusFolder(task.status)}/${name}` : name;
      this.files.set(task.id, rel);
    }
    const dest = `${this.dir}/${rel}`;
    const folder = dest.slice(0, dest.lastIndexOf("/"));
    await fs.mkdir(folder, { recursive: true });
    // Write to a temp file and rename, so sync tools never see a half-written task.
    const tmp = `${folder}/.${rel.slice(rel.lastIndexOf("/") + 1)}.tmp`;
    await fs.writeFile(tmp, serializeTask(task), "utf8");
    await fs.rename(tmp, dest);
    if (this.byStatus) await this.moveToStatusFolder(fs, task, rel);
  }

  async remove(id: string): Promise<void> {
    const rel = this.files.get(id);
    if (!rel) return;
    const fs = await this.fs();
    await fs.rm(`${this.dir}/${rel}`, { force: true });
    this.files.delete(id);
  }

  /** Lower-cased file names across the whole tree, so names stay unique whatever the status. */
  private async takenNames(fs: Fs): Promise<Set<string>> {
    const taken = new Set<string>();
    for (const folder of this.folders()) for (const n of await this.list(fs, folder)) taken.add(n.toLowerCase());
    return taken;
  }
}

/**
 * Calls `onChange` when a task file below `dir` changes. Watches recursively, so folders that
 * are created later (e.g. an Outbox or a status folder) are covered too. Returns a function that stops watching.
 */
export function watchTaskFolder(dir: string, onChange: () => void): () => void {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const watcher = (require("fs") as typeof import("node:fs")).watch(dir, { persistent: false, recursive: true }, (_event, name) => {
      const base = (name ?? "").split(/[\\/]/).pop() ?? "";
      if (base.endsWith(".md") && !base.startsWith(".")) onChange();
    });
    return () => watcher.close();
  } catch {
    return () => {};
  }
}
