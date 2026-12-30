import { describe, expect, it, vi } from "vitest";
import TaskPlugin from "./main";
import { SearchModal } from "./view/SearchModal";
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
  return { Plugin, Notice: Stub, TFile: Stub, MarkdownRenderChild: Stub, debounce: () => () => {} };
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
