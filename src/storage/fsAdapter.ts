import { fileNameFor, parseTask, serializeTask, type Task } from "../model/task";
import type { StorageAdapter } from "./adapter";

type Fs = typeof import("node:fs/promises");

/**
 * Reads and writes task files directly on disk. Desktop only: node modules are loaded lazily,
 * so merely bundling this class does not break the plugin on mobile.
 */
export class FsAdapter implements StorageAdapter {
  private files = new Map<string, string>(); // task id -> file name

  constructor(readonly dir: string) {}

  private fs(): Promise<Fs> {
    // Plain require: Obsidian's bundle runs in a webview where a dynamic import() of a node module cannot resolve.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return Promise.resolve((require("fs") as typeof import("node:fs")).promises);
  }

  async loadAll(): Promise<Task[]> {
    const fs = await this.fs();
    this.files.clear();
    let names: string[];
    try {
      names = await fs.readdir(this.dir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
    const tasks: Task[] = [];
    for (const name of names) {
      if (!name.endsWith(".md") || name.startsWith(".")) continue;
      const task = parseTask(await fs.readFile(`${this.dir}/${name}`, "utf8"));
      if (!task) continue;
      this.files.set(task.id, name);
      tasks.push(task);
    }
    return tasks;
  }

  async save(task: Task): Promise<void> {
    const fs = await this.fs();
    await fs.mkdir(this.dir, { recursive: true });
    let name = this.files.get(task.id);
    if (!name) {
      name = await this.uniqueName(fs, fileNameFor(task.title));
      this.files.set(task.id, name);
    }
    // Write to a temp file and rename, so sync tools never see a half-written task.
    const tmp = `${this.dir}/.${name}.tmp`;
    await fs.writeFile(tmp, serializeTask(task), "utf8");
    await fs.rename(tmp, `${this.dir}/${name}`);
  }

  async remove(id: string): Promise<void> {
    const name = this.files.get(id);
    if (!name) return;
    const fs = await this.fs();
    await fs.rm(`${this.dir}/${name}`, { force: true });
    this.files.delete(id);
  }

  private async uniqueName(fs: Fs, fileName: string): Promise<string> {
    const base = fileName.replace(/\.md$/, "");
    // Case-insensitive: macOS/Windows file systems treat "Test.md" and "test.md" as the same file.
    const taken = new Set((await fs.readdir(this.dir)).map((n) => n.toLowerCase()));
    let name = `${base}.md`;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base}-${n}.md`;
    return name;
  }
}

/**
 * Calls `onChange` when a task file below `dir` changes. Watches recursively, so folders that
 * are created later (e.g. an Outbox) are covered too. Returns a function that stops watching.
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
