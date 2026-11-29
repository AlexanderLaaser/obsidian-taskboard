import { App, normalizePath, TFile } from "obsidian";
import { fileNameFor, parseTask, serializeTask, type Task } from "../model/task";
import type { StorageAdapter } from "./adapter";

/** Stores tasks as one Markdown file each in a folder of the open vault. */
export class VaultAdapter implements StorageAdapter {
  private paths = new Map<string, string>();

  constructor(private app: App, private getFolder: () => string) {}

  get itemsFolder(): string {
    return normalizePath(this.getFolder());
  }

  isItemPath(path: string): boolean {
    return path.startsWith(`${this.itemsFolder}/`) && path.endsWith(".md");
  }

  async loadAll(): Promise<Task[]> {
    const tasks: Task[] = [];
    this.paths.clear();
    const files = this.app.vault.getMarkdownFiles().filter((f) => this.isItemPath(f.path));
    for (const file of files) {
      const task = parseTask(await this.app.vault.cachedRead(file));
      if (!task) continue;
      this.paths.set(task.id, file.path);
      tasks.push(task);
    }
    return tasks;
  }

  async save(task: Task): Promise<void> {
    const text = serializeTask(task);
    const existing = this.fileFor(task.id);
    if (existing) {
      if ((await this.app.vault.read(existing)) !== text) await this.app.vault.modify(existing, text);
      return;
    }
    await this.ensureFolder(this.itemsFolder);
    const path = this.uniquePath(fileNameFor(task.title));
    const file = await this.app.vault.create(path, text);
    this.paths.set(task.id, file.path);
  }

  async remove(id: string): Promise<void> {
    const file = this.fileFor(id);
    if (file) await this.app.fileManager.trashFile(file);
    this.paths.delete(id);
  }

  pathOf(id: string): string | null {
    return this.paths.get(id) ?? null;
  }

  private fileFor(id: string): TFile | null {
    const path = this.paths.get(id);
    if (!path) return null;
    const file = this.app.vault.getAbstractFileByPath(path);
    return file instanceof TFile ? file : null;
  }

  private uniquePath(fileName: string): string {
    const base = fileName.replace(/\.md$/, "");
    // Compare case-insensitively: macOS/Windows file systems treat "Test.md" and "test.md" as the same file.
    const taken = new Set(this.app.vault.getAllLoadedFiles().map((f) => f.path.toLowerCase()));
    let path = normalizePath(`${this.itemsFolder}/${base}.md`);
    for (let n = 2; taken.has(path.toLowerCase()); n++) {
      path = normalizePath(`${this.itemsFolder}/${base}-${n}.md`);
    }
    return path;
  }

  private async ensureFolder(folder: string): Promise<void> {
    let current = "";
    for (const part of folder.split("/")) {
      current = current ? `${current}/${part}` : part;
      if (!this.app.vault.getFolderByPath(current)) await this.app.vault.createFolder(current);
    }
  }
}
