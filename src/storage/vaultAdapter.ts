import { App, normalizePath, TFile } from "obsidian";
import { fileNameFor, parseTask, serializeTask, type Task } from "../model/task";
import { retitleLinks } from "../model/links";
import { statusFolder, uniqueFileName } from "../paths";
import type { StorageAdapter } from "./adapter";

/** Stores tasks as one Markdown file each in a folder of the open vault. */
export class VaultAdapter implements StorageAdapter {
  private paths = new Map<string, string>();

  /** With `byStatus` files sit in one subfolder per status and move when the status changes; the outbox stays flat. */
  constructor(private app: App, private getFolder: () => string, private byStatus = false) {}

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
      // One-time migration: a file lying directly in the items folder goes to its status folder.
      if (this.byStatus && file.parent?.path === this.itemsFolder) await this.moveToStatusFolder(file, task).catch(() => {});
    }
    return tasks;
  }

  async save(task: Task): Promise<void> {
    const text = serializeTask(task);
    const existing = this.fileFor(task.id);
    if (existing) {
      const old = await this.app.vault.read(existing);
      if (old !== text) await this.app.vault.modify(existing, text);
      if (this.byStatus) await this.moveToStatusFolder(existing, task);
      const oldTitle = parseTask(old)?.title;
      if (oldTitle !== undefined && oldTitle !== task.title) await this.renameForTitle(existing, oldTitle, task);
      return;
    }
    const folder = this.targetFolder(task);
    await this.ensureFolder(folder);
    const path = normalizePath(`${folder}/${uniqueFileName(fileNameFor(task.title), this.takenNames())}`);
    const file = await this.app.vault.create(path, text);
    this.paths.set(task.id, file.path);
  }

  private targetFolder(task: Task): string {
    return this.byStatus ? normalizePath(`${this.itemsFolder}/${statusFolder(task.status)}`) : this.itemsFolder;
  }

  /** Moves the file into the folder of its status (renameFile keeps links intact). The name is kept unless taken there. */
  private async moveToStatusFolder(file: TFile, task: Task): Promise<void> {
    const folder = this.targetFolder(task);
    if (file.parent?.path === folder) return;
    await this.ensureFolder(folder);
    const inTarget = this.app.vault.getAbstractFileByPath(normalizePath(`${folder}/${file.name}`));
    const name = inTarget ? uniqueFileName(file.name, this.takenNames()) : file.name;
    const path = normalizePath(`${folder}/${name}`);
    await this.app.fileManager.renameFile(file, path);
    this.paths.set(task.id, path);
  }

  /**
   * The title changed: the file follows it (renameFile updates the links), and links that show the old title
   * as their text show the new one. The task's id in the frontmatter stays, so equal titles are fine ("-2").
   */
  private async renameForTitle(file: TFile, oldTitle: string, task: Task): Promise<void> {
    const backlinks = Object.entries(this.app.metadataCache.resolvedLinks)
      .filter(([source, targets]) => source !== file.path && targets[file.path])
      .map(([source]) => source);
    const wanted = fileNameFor(task.title);
    if (file.name !== wanted && file.basename.replace(/-\d+$/, "") !== wanted.slice(0, -3)) {
      const taken = this.takenNames();
      taken.delete(file.name.toLowerCase());
      const path = normalizePath(`${file.parent?.path ?? this.itemsFolder}/${uniqueFileName(wanted, taken)}`);
      await this.app.fileManager.renameFile(file, path);
      this.paths.set(task.id, path);
    }
    for (const source of backlinks) {
      const note = this.app.vault.getFileByPath(source);
      if (note) await this.app.vault.process(note, (text) => retitleLinks(text, oldTitle, task.title, (target) => this.app.metadataCache.getFirstLinkpathDest(target, source) === file));
    }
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

  /** Lower-cased names of all files below the items folder, so names stay unique whatever the status. */
  private takenNames(): Set<string> {
    return new Set(
      this.app.vault
        .getAllLoadedFiles()
        .filter((f) => f.path.startsWith(`${this.itemsFolder}/`))
        .map((f) => f.name.toLowerCase()),
    );
  }

  private async ensureFolder(folder: string): Promise<void> {
    let current = "";
    for (const part of folder.split("/")) {
      current = current ? `${current}/${part}` : part;
      if (!this.app.vault.getFolderByPath(current)) await this.app.vault.createFolder(current);
    }
  }
}
