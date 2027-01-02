import { describe, expect, it, vi } from "vitest";
import TaskPlugin from "./main";
import { createTask, serializeTask } from "./model/task";
import { SearchModal } from "./view/SearchModal";
import { TaskStore } from "./store";
import { TaskModal } from "./view/TaskModal";

// "obsidian" ships types only, and the views need Svelte and a DOM, so both are stubbed.
vi.mock("obsidian", () => {
  class Stub {}
  class Plugin {
    app = { vault: { getName: () => "vault", configDir: ".obsidian" }, workspace: { onLayoutReady: () => {} } };
    commands: unknown[] = [];
    addCommand(command: unknown) {
      this.commands.push(command);
    }
    loadData = async () => ({});
    registerView() {}
    addRibbonIcon() {}
    registerEditorExtension() {}
    registerMarkdownPostProcessor() {}
    addSettingTab() {}
  }
  return { Plugin, Notice: Stub, TFile: Stub, MarkdownRenderChild: Stub, debounce: () => () => {}, normalizePath: (p: string) => p, Platform: { isDesktopApp: false } };
});
vi.mock("./view/TaskModal", () => ({ TaskModal: vi.fn(class { open = vi.fn(); }) }));
vi.mock("./view/RestoreModal", () => ({ RestoreModal: class {} }));
vi.mock("./view/SearchModal", () => ({ SearchModal: vi.fn(class { open = vi.fn(); }) }));
vi.mock("./view/TaskView", () => ({ TaskView: class {}, VIEW_TYPE_TASK: "taskboard-view" }));
vi.mock("./settings", () => ({ DEFAULT_SETTINGS: { tasksFolderName: "Tasks" }, TaskSettingTab: class {} }));
vi.mock("./storage/backend", () => ({ VaultBackend: class {} }));
vi.mock("./reminderService", () => ({ ReminderService: class { start() {} } }));
vi.mock("./editorLinks", () => ({ taskLinkExtension: () => [] }));
vi.mock("./fileTitles", () => ({ registerFileTitles: () => {} }));
vi.mock("./autoConvert", () => ({ registerAutoConvert: () => {} }));

describe("New task command", () => {
  it("opens the dialog for an empty task, needs no view or editor and has no default hotkey", async () => {
    const plugin = new (TaskPlugin as unknown as new () => TaskPlugin)();
    await plugin.onload();
    const command = (plugin as unknown as { commands: any[] }).commands.find((c) => c.id === "new-task");

    expect(command.name).toBe("New task");
    expect(command.hotkeys).toBeUndefined();
    expect(command.editorCallback ?? command.checkCallback).toBeUndefined();

    command.callback();
    // Same class and arguments as the board's "+" (TaskView `oncreate`), so creating behaves the same.
    expect(TaskModal).toHaveBeenCalledWith(plugin.app, plugin.store, null);
    expect(vi.mocked(TaskModal).mock.results[0].value.open).toHaveBeenCalled();
  });
});

describe("Search tasks command", () => {
  it("opens the picker, needs no view or editor and has no default hotkey", async () => {
    const plugin = new (TaskPlugin as unknown as new () => TaskPlugin)();
    await plugin.onload();
    const command = (plugin as unknown as { commands: any[] }).commands.find((c) => c.id === "search-tasks");

    expect(command.name).toBe("Search tasks");
    expect(command.hotkeys).toBeUndefined();
    expect(command.editorCallback ?? command.checkCallback).toBeUndefined();

    command.callback();
    expect(SearchModal).toHaveBeenCalledWith(plugin.app, plugin.store);
    expect(vi.mocked(SearchModal).mock.results[0].value.open).toHaveBeenCalled();
  });
});

describe("Favourite projects", () => {
  it("are saved without telling the views to rebuild", async () => {
    const plugin = new (TaskPlugin as unknown as new () => TaskPlugin)();
    const saved: string[][] = [];
    plugin.loadData = async () => ({ favouriteProjects: ["a"], features: { category: false } });
    plugin.saveData = async (settings: { favouriteProjects: string[] }) => void saved.push(settings.favouriteProjects);
    await plugin.onload();
    const rebuild = vi.fn();
    plugin.onSettingsChanged(rebuild);
    await plugin.toggleFavouriteProject("b");
    await plugin.toggleFavouriteProject("a");
    expect(saved).toEqual([["a", "b"], ["b"]]);
    expect(rebuild).not.toHaveBeenCalled();
    // The Project feature still uses the former key, so a user who switched it off keeps it off.
    expect(plugin.store.features.category).toBe(false);
  });
});

describe("Outbox folder", () => {
  /** A loaded plugin with the real backend and store on an in-memory vault; `files` maps paths to contents. */
  async function setup(otherVaults: string[], files: Record<string, string> = {}, folders: string[] = []) {
    const { VaultBackend } = await vi.importActual<typeof import("./storage/backend")>("./storage/backend");
    const plugin = new (TaskPlugin as unknown as new () => TaskPlugin)();
    plugin.loadData = async () => ({ taskFolder: "", vaultName: "own", otherVaults });
    await plugin.onload();
    const list = () => Object.keys(files).map((path) => ({ path, name: path.split("/").pop()!, parent: { path: path.slice(0, path.lastIndexOf("/")) } }));
    Object.assign(plugin.app.vault, {
      getFolderByPath: (path: string) => (folders.includes(path) ? { path } : null),
      getAbstractFileByPath: () => null,
      createFolder: async (path: string) => void folders.push(path),
      getMarkdownFiles: list,
      getAllLoadedFiles: list,
      cachedRead: async (f: { path: string }) => files[f.path],
      create: async (path: string, text: string) => ((files[path] = text), { path }),
    });
    const onError = vi.fn();
    plugin.backend = new VaultBackend(plugin.app, () => plugin.settings, () => plugin.vaultName, () => ({}));
    plugin.store = new TaskStore(plugin.backend, onError);
    await plugin.reload();
    return { plugin, files, folders, onError };
  }
  const items = ["Tasks", "Tasks/Items", "Tasks/Items/Open", "Tasks/Items/In Progress", "Tasks/Items/Done"];

  it("is not created without another vault, the own name does not count", async () => {
    for (const others of [[], ["own"]]) {
      const { folders, onError } = await setup(others);
      expect([...folders].sort()).toEqual([...items].sort());
      expect(onError).not.toHaveBeenCalled();
    }
  });

  it("is created on load with another vault", async () => {
    expect((await setup(["work"])).folders).toContain("Tasks/Outbox");
  });

  it("is created by the reload that follows adding the first other vault", async () => {
    const { plugin, folders } = await setup([]);
    plugin.settings.otherVaults = ["work"];
    await plugin.reload();
    expect(folders).toContain("Tasks/Outbox");
  });

  it("stays, with its tasks shown, after the last other vault is removed", async () => {
    const task = createTask({ title: "Parked", vault: "work", order: 1000 });
    const { plugin, files, folders, onError } = await setup(["work"], { "Tasks/Outbox/Parked.md": serializeTask(task) });
    plugin.settings.otherVaults = [];
    await plugin.reload();
    expect(folders).toContain("Tasks/Outbox");
    expect(Object.keys(files)).toEqual(["Tasks/Outbox/Parked.md"]);
    expect(plugin.store.get(task.id)?.title).toBe("Parked");
    expect(plugin.store.isPending(task.id)).toBe(true);
    expect(onError).not.toHaveBeenCalled();
  });

  it("is created on demand when a task for an unreachable vault is saved", async () => {
    const { plugin, files, folders } = await setup([]);
    expect(folders).not.toContain("Tasks/Outbox");
    const task = createTask({ title: "Post", vault: "work", order: 1000 });
    await plugin.backend.route("work").adapter.save(task);
    expect(folders).toContain("Tasks/Outbox");
    expect(Object.keys(files)).toEqual([`Tasks/Outbox/${task.id}.md`]);
  });
});
