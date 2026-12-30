import { App, normalizePath, TFile } from "obsidian";
import { fileNameFor, hasOtherType, migrateTask, parseTask, serializeTask, type Task } from "../model/task";
import { retitleLinks } from "../model/links";
import { deletedFolder, statusFolder, uniqueFileName } from "../paths";
import type { StorageAdapter } from "./adapter";

/** Stores tasks as one Markdown file each in a folder of the open vault. */
export class VaultAdapter implements StorageAdapter {
  private paths = new Map<string, string>();
  private outdated: TFile[] = []; // files the last loadAll found to migrate

  /** With `byStatus` files sit in one subfolder per status and move when the status changes; the outbox stays flat. */
  constructor(private app: App, private getFolder: () => string, private byStatus = false) {}

  get itemsFolder(): string {
    return normalizePath(this.getFolder());
  }

  isItemPath(path: string): boolean {
    return path.startsWith(`${this.itemsFolder}/`) && path.endsWith(".md") && !this.isDeletedPath(path);
  }

  /** Markdown below `<Tasks>/Items/Deleted`, its Outbox subfolder included. */
  isDeletedPath(path: string): boolean {
    return path.startsWith(`${deletedFolder(this.itemsFolder, false)}/`) && path.endsWith(".md");
  }

  async loadAll(): Promise<Task[]> {
    const tasks: Task[] = [];
    this.paths.clear();
    this.outdated = [];
    const files = this.app.vault.getMarkdownFiles().filter((f) => this.isItemPath(f.path));
    for (const file of files) {
      const text = await this.app.vault.cachedRead(file);
      const migrated = migrateTask(text);
      const task = parseTask(migrated);
      if (!task) continue;
      if (migrated !== text) this.outdated.push(file);
      this.paths.set(task.id, file.path);
      tasks.push(task);
      // One-time migration: a file lying directly in the items folder goes to its status folder.
      if (this.byStatus && file.parent?.path === this.itemsFolder) await this.moveToStatusFolder(file, task).catch(() => {});
    }
    return tasks;
  }

  async migrate(onError: (error: unknown) => void): Promise<void> {
    for (const file of this.outdated) {
      // Delivered or deleted since it was loaded.
      if (this.app.vault.getAbstractFileByPath(file.path) !== file) continue;
      try {
        // process works on the current content, so an edit made since loading is kept.
        await this.app.vault.process(file, migrateTask);
      } catch (error) {
        onError(error);
      }
    }
  }

  /** Refuses a file that was given another `type` since it was loaded: it is no longer a task. */
  private assertTask(file: TFile, text: string): void {
    if (hasOtherType(text)) throw new Error(`${file.path} is no longer a task (its type changed)`);
  }

  async save(task: Task): Promise<void> {
    const text = serializeTask(task);
    const existing = this.fileFor(task.id);
    if (existing) {
      const old = await this.app.vault.read(existing);
      this.assertTask(existing, old);
      if (old !== text) await this.app.vault.modify(existing, text);
      if (this.byStatus) await this.moveToStatusFolder(existing, task);
      const oldTitle = parseTask(old)?.title;
      if (oldTitle !== undefined && oldTitle !== task.title) await this.renameForTitle(existing, oldTitle, task);
      return;
    }
    const folder = this.targetFolder(task);
    await this.ensureFolder(folder);
    const path = normalizePath(`${folder}/${uniqueFileName(fileNameFor(task.title), this.newNames())}`);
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
    const name = inTarget ? uniqueFileName(file.name, this.newNames()) : file.name;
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
      for (const name of this.deletedNames()) taken.add(name);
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
    if (file) {
      this.assertTask(file, await this.app.vault.read(file));
      await this.app.fileManager.trashFile(file);
    }
    this.paths.delete(id);
  }

  async delete(id: string): Promise<void> {
    const file = this.fileFor(id);
    if (file) {
      this.assertTask(file, await this.app.vault.read(file));
      const folder = this.deletedFolder;
      await this.move(file, folder, this.takenNames(folder));
    }
    this.paths.delete(id);
  }

  async loadDeleted(): Promise<Task[]> {
    return (await this.deletedFiles()).map((d) => d.task);
  }

  async restore(id: string): Promise<void> {
    const found = (await this.deletedFiles()).find((d) => d.task.id === id);
    if (!found) throw new Error(`Deleted task ${id} not found`);
    // The file keeps its own name when that is free; only a suffixed one also has to avoid Deleted.
    const live = this.takenNames();
    const taken = live.has(found.file.name.toLowerCase()) ? this.newNames() : live;
    this.paths.set(id, await this.move(found.file, this.targetFolder(found.task), taken));
  }

  private get deletedFolder(): string {
    return deletedFolder(this.itemsFolder, !this.byStatus);
  }

  private async deletedFiles(): Promise<{ file: TFile; task: Task }[]> {
    const found: { file: TFile; task: Task }[] = [];
    for (const file of this.app.vault.getMarkdownFiles().filter((f) => f.parent?.path === this.deletedFolder)) {
      const task = parseTask(await this.app.vault.cachedRead(file));
      if (task) found.push({ file, task });
    }
    return found;
  }

  /** Moves the file into `folder` under a name not in `taken` (renameFile keeps links intact). Returns the new path. */
  private async move(file: TFile, folder: string, taken: Set<string>): Promise<string> {
    await this.ensureFolder(folder);
    const path = normalizePath(`${folder}/${uniqueFileName(file.name, taken)}`);
    await this.app.fileManager.renameFile(file, path);
    return path;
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

  /** Lower-cased names of all files below `root` (default: the live files of the items folder, so names stay unique whatever the status). */
  private takenNames(root = this.itemsFolder): Set<string> {
    return new Set(
      this.app.vault
        .getAllLoadedFiles()
        // Deleted lies inside the items folder; its names only count when asked for.
        .filter((f) => f.path.startsWith(`${root}/`) && (root !== this.itemsFolder || !this.isDeletedPath(f.path)))
        .map((f) => f.name.toLowerCase()),
    );
  }

  private deletedNames(): Set<string> {
    return this.takenNames(deletedFolder(this.itemsFolder, false));
  }

  /** Names a new file must avoid: deleted files count too, so links to them stay unambiguous. */
  private newNames(): Set<string> {
    return new Set([...this.takenNames(), ...this.deletedNames()]);
  }

  private async ensureFolder(folder: string): Promise<void> {
    let current = "";
    for (const part of folder.split("/")) {
      current = current ? `${current}/${part}` : part;
      if (!this.app.vault.getFolderByPath(current)) await this.app.vault.createFolder(current);
    }
  }
}
