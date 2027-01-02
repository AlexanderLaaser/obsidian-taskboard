import { fileNameFor, hasOtherType, migrateTask, parseTask, serializeTask, type Task } from "../model/task";
import { deletedFolder, LEGACY_STATUS_FOLDER, STATUS_FOLDERS, statusFolder, uniqueFileName } from "../paths";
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
  private outdated = false; // the last loadAll found files to migrate

  constructor(readonly dir: string, private byStatus = false) {}

  private fs(): Promise<Fs> {
    // Plain require: Obsidian's bundle runs in a webview where a dynamic import() of a node module cannot resolve.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return Promise.resolve((require("fs") as typeof import("node:fs")).promises);
  }

  /** Folders below `dir` that hold task files: "" (the root) plus the status folders, the former one first so a current copy wins. */
  private folders(): string[] {
    return this.byStatus ? ["", LEGACY_STATUS_FOLDER, ...STATUS_FOLDERS] : [""];
  }

  private async list(fs: Fs, path: string): Promise<string[]> {
    try {
      return await fs.readdir(path);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "ENOTDIR") return [];
      throw error;
    }
  }

  private path(folder: string): string {
    return folder ? `${this.dir}/${folder}` : this.dir;
  }

  /** The task files directly in `path`. */
  private async read(fs: Fs, path: string): Promise<{ name: string; task: Task; outdated: boolean }[]> {
    const found: { name: string; task: Task; outdated: boolean }[] = [];
    for (const name of await this.list(fs, path)) {
      if (!name.endsWith(".md") || name.startsWith(".")) continue;
      let text: string;
      try {
        text = await fs.readFile(`${path}/${name}`, "utf8");
      } catch {
        continue; // a directory called "x.md", or the file vanished meanwhile
      }
      const migrated = migrateTask(text);
      const task = parseTask(migrated);
      if (task) found.push({ name, task, outdated: migrated !== text });
    }
    return found;
  }

  async loadAll(): Promise<Task[]> {
    const fs = await this.fs();
    this.files.clear();
    this.outdated = false;
    const tasks: Task[] = [];
    const misplaced: { task: Task; rel: string }[] = [];
    for (const folder of this.folders()) {
      for (const { name, task, outdated } of await this.read(fs, this.path(folder))) {
        const rel = folder ? `${folder}/${name}` : name;
        this.files.set(task.id, rel);
        tasks.push(task);
        if (folder === "" || folder === LEGACY_STATUS_FOLDER) misplaced.push({ task, rel });
        this.outdated ||= outdated;
      }
    }
    if (this.byStatus) {
      // Migration: a file lying directly in the items folder or in the former On Hold folder goes to its status folder.
      for (const { task, rel } of misplaced) {
        try {
          await this.moveToStatusFolder(fs, task, rel);
        } catch {
          /* read-only or locked: the next save moves it */
        }
      }
    }
    return tasks;
  }

  async migrate(onError: (error: unknown) => void): Promise<void> {
    if (!this.outdated) return;
    const fs = await this.fs();
    for (const folder of this.folders()) {
      for (const { name, outdated } of await this.read(fs, this.path(folder))) {
        if (!outdated) continue;
        const path = `${this.path(folder)}/${name}`;
        try {
          const text = await fs.readFile(path, "utf8");
          await this.write(fs, path, migrateTask(text), text);
        } catch (error) {
          onError(error);
        }
      }
    }
  }

  /**
   * Writes to a temp file and renames it, so sync tools never see a half-written task.
   * With `expected` the file is left alone when it no longer has that content.
   */
  private async write(fs: Fs, path: string, text: string, expected?: string): Promise<void> {
    const slash = path.lastIndexOf("/");
    const tmp = `${path.slice(0, slash)}/.${path.slice(slash + 1)}.tmp`;
    await fs.writeFile(tmp, text, "utf8");
    if (expected !== undefined && (await fs.readFile(path, "utf8").catch(() => undefined)) !== expected) return fs.rm(tmp, { force: true });
    await fs.rename(tmp, path);
  }

  /** Refuses a file that was given another `type` since it was loaded: it is no longer a task. */
  private async assertTask(fs: Fs, rel: string): Promise<void> {
    const text = await fs.readFile(`${this.dir}/${rel}`, "utf8").catch(() => "");
    if (hasOtherType(text)) throw new Error(`${this.dir}/${rel} is no longer a task (its type changed)`);
  }

  /** Moves the file of `task` (currently at `rel`) into the folder of its status. Keeps the name unless taken. */
  private async moveToStatusFolder(fs: Fs, task: Task, rel: string): Promise<void> {
    const folder = statusFolder(task.status);
    const current = rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "";
    if (current === folder) return;
    await fs.mkdir(`${this.dir}/${folder}`, { recursive: true });
    const name = rel.slice(rel.lastIndexOf("/") + 1);
    // Names are unique across the tree, so normally the name is kept; only a stray duplicate gets a suffix.
    const taken = await this.newNames(fs);
    const inTarget = new Set((await this.list(fs, this.path(folder))).map((n) => n.toLowerCase()));
    const target = `${folder}/${inTarget.has(name.toLowerCase()) ? uniqueFileName(name, taken) : name}`;
    await fs.rename(`${this.dir}/${rel}`, `${this.dir}/${target}`);
    // Another file with the same id (e.g. a sync conflict) may be the one in use.
    if (this.files.get(task.id) === rel) this.files.set(task.id, target);
  }

  async save(task: Task): Promise<void> {
    const fs = await this.fs();
    let rel = this.files.get(task.id);
    if (!rel) {
      const name = uniqueFileName(fileNameFor(task.id), await this.newNames(fs));
      rel = this.byStatus ? `${statusFolder(task.status)}/${name}` : name;
      this.files.set(task.id, rel);
    } else await this.assertTask(fs, rel);
    const dest = `${this.dir}/${rel}`;
    await fs.mkdir(dest.slice(0, dest.lastIndexOf("/")), { recursive: true });
    await this.write(fs, dest, serializeTask(task));
    if (this.byStatus) await this.moveToStatusFolder(fs, task, rel);
  }

  async remove(id: string): Promise<void> {
    const rel = this.files.get(id);
    if (!rel) return;
    const fs = await this.fs();
    await this.assertTask(fs, rel);
    await fs.rm(`${this.dir}/${rel}`, { force: true });
    this.files.delete(id);
  }

  async delete(id: string): Promise<void> {
    const rel = this.files.get(id);
    if (!rel) return;
    const fs = await this.fs();
    await this.assertTask(fs, rel);
    const folder = this.deletedFolder;
    const taken = new Set((await this.list(fs, folder)).map((n) => n.toLowerCase()));
    await this.move(fs, `${this.dir}/${rel}`, folder, taken);
    this.files.delete(id);
  }

  async loadDeleted(): Promise<Task[]> {
    return (await this.read(await this.fs(), this.deletedFolder)).map((d) => d.task);
  }

  async restore(id: string): Promise<void> {
    const fs = await this.fs();
    const found = (await this.read(fs, this.deletedFolder)).find((d) => d.task.id === id);
    if (!found) throw new Error(`Deleted task ${id} not found`);
    const folder = this.byStatus ? statusFolder(found.task.status) : "";
    // The file keeps its own name when that is free; only a suffixed one also has to avoid Deleted.
    const live = await this.takenNames(fs);
    const taken = live.has(found.name.toLowerCase()) ? await this.newNames(fs) : live;
    const name = await this.move(fs, `${this.deletedFolder}/${found.name}`, this.path(folder), taken);
    this.files.set(id, folder ? `${folder}/${name}` : name);
  }

  private get deletedFolder(): string {
    return deletedFolder(this.dir, !this.byStatus);
  }

  /** Moves a file into `folder` under a name not in `taken`, so rename never replaces a file. Returns the name. */
  private async move(fs: Fs, from: string, folder: string, taken: Set<string>): Promise<string> {
    await fs.mkdir(folder, { recursive: true });
    const name = uniqueFileName(from.slice(from.lastIndexOf("/") + 1), taken);
    await fs.rename(from, `${folder}/${name}`);
    return name;
  }

  /** Lower-cased file names across the whole tree, so names stay unique whatever the status. */
  private async takenNames(fs: Fs): Promise<Set<string>> {
    const taken = new Set<string>();
    for (const folder of this.folders()) for (const n of await this.list(fs, this.path(folder))) taken.add(n.toLowerCase());
    return taken;
  }

  /** Names a new file must avoid: deleted files count too, so links to them stay unambiguous. */
  private async newNames(fs: Fs): Promise<Set<string>> {
    const taken = await this.takenNames(fs);
    const deleted = deletedFolder(this.dir, false);
    for (const path of [deleted, `${deleted}/Outbox`]) for (const n of await this.list(fs, path)) taken.add(n.toLowerCase());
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
