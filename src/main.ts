import { debounce, normalizePath, Notice, Plugin } from "obsidian";
import { cleanDirName, itemsFolder, LEGACY_DIR, migrateLocation, outboxFolder, setTasksDir, STATUS_FOLDERS, tasksRoot } from "./paths";
import { DEFAULT_FEATURES } from "./features";
import { DEFAULT_SETTINGS, TaskSettingTab, type TaskSettings } from "./settings";
import { VaultBackend } from "./storage/backend";
import { ReminderService } from "./reminderService";
import { taskLinkExtension } from "./editorLinks";
import { createTaskFromEditor, registerTaskLinks } from "./noteLinks";
import { registerAutoConvert } from "./autoConvert";
import { registerFileTitles } from "./fileTitles";
import { TaskStore } from "./store";
import { RestoreModal } from "./view/RestoreModal";
import { SearchModal } from "./view/SearchModal";
import { TaskModal } from "./view/TaskModal";
import { redirectPhonePlus } from "./phonePlus";
import { TaskView, VIEW_TYPE_TASK } from "./view/TaskView";

export default class TaskPlugin extends Plugin {
  settings: TaskSettings = DEFAULT_SETTINGS;
  backend!: VaultBackend;
  store!: TaskStore;
  reminders!: ReminderService;
  private stopWatching: () => void = () => {};
  private warned = new Set<string>();

  get vaultName(): string {
    return this.settings.vaultName || this.app.vault.getName();
  }

  async onload(): Promise<void> {
    await this.loadSettings();

    this.backend = new VaultBackend(this.app, () => this.settings, () => this.vaultName);
    this.store = new TaskStore(this.backend, (error) => {
      console.error("[Taskboard]", error);
      new Notice("Taskboard: saving or delivering failed, see the console.");
    });

    this.store.features = this.settings.features;

    this.registerView(VIEW_TYPE_TASK, (leaf) => new TaskView(leaf, this));
    this.addRibbonIcon("list-checks", "Open Taskboard", () => this.activateView());
    this.addCommand({
      id: "open-board",
      name: "Open board",
      icon: "list-checks",
      callback: () => this.activateView(),
    });
    this.addCommand({
      id: "new-task",
      name: "New task",
      icon: "circle-plus",
      callback: () => new TaskModal(this.app, this.store, null).open(),
    });
    this.addCommand({
      id: "search-tasks",
      name: "Search tasks",
      icon: "text-search",
      callback: () => new SearchModal(this.app, this.store).open(),
    });
    this.addCommand({
      id: "restore-deleted-task",
      name: "Restore deleted task",
      icon: "archive-restore",
      callback: async () => {
        const deleted = await this.store.deleted();
        if (deleted.length === 0) new Notice("Taskboard: there are no deleted tasks.");
        else new RestoreModal(this.app, this.store, deleted).open();
      },
    });
    this.addCommand({
      id: "create-task-from-selection",
      name: "Create task from selection",
      icon: "list-plus",
      editorCallback: (editor, view) => void createTaskFromEditor(this, editor, view.file),
    });
    registerTaskLinks(this);
    redirectPhonePlus(this);
    this.registerEditorExtension(taskLinkExtension(this));
    this.addSettingTab(new TaskSettingTab(this.app, this));
    this.reminders = new ReminderService(this);
    this.reminders.start();

    // Wait for the layout so the initial file scan does not fire one event per file.
    this.app.workspace.onLayoutReady(async () => {
      await this.reload();
      const reload = debounce(() => void this.reload(), 300, true);
      const onFile = (path: string) => this.backend.isOwnTaskPath(path) && reload();
      this.registerEvent(this.app.vault.on("create", (f) => onFile(f.path)));
      this.registerEvent(this.app.vault.on("modify", (f) => onFile(f.path)));
      this.registerEvent(this.app.vault.on("delete", (f) => onFile(f.path)));
      this.registerEvent(this.app.vault.on("rename", (f, oldPath) => (onFile(f.path), onFile(oldPath))));
      registerAutoConvert(this);
      registerFileTitles(this);
    });
  }

  onunload(): void {
    this.stopWatching();
  }

  /** Re-reads all sources, delivers pending outbox tasks and restarts the folder watchers. */
  reload = async (): Promise<void> => {
    await this.ensureFolders();
    await this.store.load();
    for (const vault of this.backend.unreachable) {
      if (this.warned.has(vault)) continue;
      this.warned.add(vault);
      new Notice(`Taskboard: vault "${vault}" is not reachable. New tasks for it are kept in the outbox.`);
    }
    this.stopWatching();
    this.stopWatching = this.backend.watchExternal(debounce(() => void this.store.load(), 300, true));
  };

  async activateView(): Promise<void> {
    const { workspace } = this.app;
    const leaf = workspace.getLeavesOfType(VIEW_TYPE_TASK)[0] ?? workspace.getLeaf("tab");
    await leaf.setViewState({ type: VIEW_TYPE_TASK, active: true });
    await workspace.revealLeaf(leaf);
  }

  async loadSettings(): Promise<void> {
    let saved = await this.loadData();
    if (!saved) saved = await this.readLegacySettings();
    saved ??= {};
    delete saved.outboxFolder; // no longer configurable
    // Earlier versions (plugin id "quest") called the setting "questFolder".
    const location = saved.taskFolder ?? saved.questFolder;
    delete saved.questFolder;
    this.settings = {
      ...DEFAULT_SETTINGS,
      ...saved,
      features: { ...DEFAULT_FEATURES, ...(saved.features ?? {}) },
      taskFolder: migrateLocation(location),
    };
    setTasksDir(this.settings.tasksFolderName);
  }

  /** Creates the Tasks folder with Items (and Outbox once another vault is configured), so it exists (and is visible) from the start. */
  private async ensureFolders(): Promise<void> {
    // Earlier versions called the folder "Quests": rename it once, unless "Tasks" already exists.
    const legacy = `${[this.settings.taskFolder, LEGACY_DIR].filter(Boolean).join("/")}`;
    const legacyFolder = this.app.vault.getFolderByPath(legacy);
    if (legacyFolder && !this.app.vault.getAbstractFileByPath(tasksRoot(this.settings.taskFolder))) {
      await this.app.fileManager.renameFile(legacyFolder, tasksRoot(this.settings.taskFolder));
    }
    const statusFolders = STATUS_FOLDERS.map((name) => `${itemsFolder(this.settings.taskFolder)}/${name}`);
    const outbox = this.backend.vaultNames().length > 1 ? [outboxFolder(this.settings.taskFolder)] : [];
    for (const folder of [...statusFolders, ...outbox]) {
      let current = "";
      for (const part of folder.split("/")) {
        current = current ? `${current}/${part}` : part;
        if (!this.app.vault.getFolderByPath(current)) await this.app.vault.createFolder(current);
      }
    }
  }

  /**
   * Changes the location and/or the name of the Tasks folder. An existing folder is moved along
   * (with link updates); returns false if the change was refused.
   */
  async moveTasksFolder(location: string, name = this.settings.tasksFolderName): Promise<boolean> {
    const from = tasksRoot(this.settings.taskFolder);
    const oldName = this.settings.tasksFolderName;
    setTasksDir(name);
    const to = tasksRoot(location);
    if (from !== to) {
      if (to.startsWith(`${from}/`)) {
        setTasksDir(oldName);
        new Notice("Taskboard: the new location cannot be inside the current Tasks folder.");
        return false;
      }
      const folder = this.app.vault.getFolderByPath(from);
      if (folder) {
        if (this.app.vault.getAbstractFileByPath(to)) {
          new Notice(`Taskboard: "${to}" already exists, so "${from}" was not moved. Existing tasks there are used.`);
        } else {
          const parent = to.split("/").slice(0, -1);
          let current = "";
          for (const part of parent) {
            current = current ? `${current}/${part}` : part;
            if (!this.app.vault.getFolderByPath(current)) await this.app.vault.createFolder(current);
          }
          await this.app.fileManager.renameFile(folder, normalizePath(to));
        }
      }
    }
    this.settings.taskFolder = location;
    this.settings.tasksFolderName = cleanDirName(name);
    await this.saveSettings();
    await this.reload();
    return true;
  }

  renameTasksFolder(name: string): Promise<boolean> {
    return this.moveTasksFolder(this.settings.taskFolder, name);
  }

  /** Settings of the plugin's former id ("quest"), so an upgrade keeps vault names and the like. */
  private async readLegacySettings(): Promise<Record<string, unknown> | null> {
    try {
      const path = `${this.app.vault.configDir}/plugins/quest/data.json`;
      return JSON.parse(await this.app.vault.adapter.read(path));
    } catch {
      return null;
    }
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  /** Stars a project in the filter or removes its star. No applySettings: the board would be built anew and lose its filter. */
  async toggleFavouriteProject(key: string): Promise<void> {
    const old = this.settings.favouriteProjects;
    this.settings.favouriteProjects = old.includes(key) ? old.filter((k) => k !== key) : [...old, key];
    await this.saveSettings();
  }

  private settingsListeners = new Set<() => void>();

  /** Called by views that must rebuild when features or vault settings change. Returns an unsubscribe function. */
  onSettingsChanged(listener: () => void): () => void {
    this.settingsListeners.add(listener);
    return () => this.settingsListeners.delete(listener);
  }

  /** Pushes the current settings into the store and tells the views to rebuild. */
  applySettings(): void {
    this.store.features = this.settings.features;
    for (const listener of this.settingsListeners) listener();
  }
}
