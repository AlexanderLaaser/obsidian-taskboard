import { AbstractInputSuggest, App, Platform, PluginSettingTab, Setting, TFolder, type TextComponent } from "obsidian";
import type TaskPlugin from "./main";
import { loadExternal, saveExternal } from "./storage/backend";
import { canPickFolder, pickFolder } from "./storage/folderPicker";

/** Optional task properties and features that can be switched off. */
export interface Features {
  priority: boolean;
  category: boolean;
  targetTime: boolean;
  timeTracking: boolean;
  reminders: boolean;
}

export const FEATURE_LABELS: Record<keyof Features, { name: string; desc: string }> = {
  priority: { name: "Priority", desc: "Priority field, tag and sorting by priority." },
  category: { name: "Category", desc: "Category field and tag." },
  targetTime: { name: "Target time", desc: "Optional time of day for a task." },
  timeTracking: { name: "Time tracking", desc: "Play/pause timer and time spent." },
  reminders: { name: "Reminders", desc: "Notification shortly before a task's target time." },
};

export const DEFAULT_FEATURES: Features = { priority: true, category: true, targetTime: true, timeTracking: true, reminders: true };

export interface TaskSettings {
  /** Vault-relative folder that contains the "Tasks" folder (with Items/ and Outbox/). Empty = vault root. */
  taskFolder: string;
  /** Name under which this vault appears in the task "Vault" field. Empty = Obsidian vault name. */
  vaultName: string;
  /** Names of the other vaults tasks can be assigned to. Their paths are stored per device, not here. */
  otherVaults: string[];
  /** Which optional parts of a task are shown and used. */
  features: Features;
  /** Minutes before the target time at which the reminder fires. */
  reminderLeadMinutes: number;
}

export const DEFAULT_SETTINGS: TaskSettings = {
  taskFolder: "",
  vaultName: "",
  otherVaults: [],
  features: { ...DEFAULT_FEATURES },
  reminderLeadMinutes: 15,
};

class FolderSuggest extends AbstractInputSuggest<TFolder> {
  constructor(app: App, private inputEl: HTMLInputElement) {
    super(app, inputEl);
  }

  protected getSuggestions(query: string): TFolder[] {
    const q = query.toLowerCase();
    return this.app.vault
      .getAllFolders(false)
      .filter((folder) => folder.path.toLowerCase().includes(q));
  }

  renderSuggestion(folder: TFolder, el: HTMLElement): void {
    el.setText(folder.path);
  }

  selectSuggestion(folder: TFolder): void {
    this.setValue(folder.path);
    this.inputEl.dispatchEvent(new Event("input"));
    this.inputEl.dispatchEvent(new Event("change"));
    this.close();
  }
}

const cleanFolder = (value: string) => value.trim().replace(/^\/+|\/+$/g, "");

export class TaskSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: TaskPlugin) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    const s = this.plugin.settings;

    new Setting(containerEl)
      .setName("Task location")
      .setDesc(
        'Folder in this vault that contains the "Tasks" folder (with Items and Outbox). ' +
          "Empty = vault root, e.g. Work gives Work/Tasks. Changing it moves an existing Tasks folder.",
      )
      .addText((text) => {
        new FolderSuggest(this.app, text.inputEl);
        text.setPlaceholder("(vault root)").setValue(s.taskFolder);
        // Apply when the field is left, not on every keystroke: the change moves files.
        text.inputEl.addEventListener("change", async () => {
          const ok = await this.plugin.moveTasksFolder(cleanFolder(text.getValue()));
          text.setValue(ok ? this.plugin.settings.taskFolder : s.taskFolder);
        });
      });

    new Setting(containerEl)
      .setName("Vault name")
      .setDesc("Display name of this vault in the tasks' Vault field, e.g. private or glueckkanja. Empty = name of the Obsidian vault.")
      .addText((text) =>
        text
          .setPlaceholder(this.app.vault.getName())
          .setValue(s.vaultName)
          .onChange(async (value) => {
            s.vaultName = value.trim();
            await this.plugin.saveSettings();
          }),
      );

    this.displayOtherVaults(containerEl);
    this.displayFeatures(containerEl);
  }

  private displayFeatures(containerEl: HTMLElement): void {
    const s = this.plugin.settings;
    new Setting(containerEl).setName("Features").setHeading();
    for (const key of Object.keys(FEATURE_LABELS) as (keyof Features)[]) {
      new Setting(containerEl)
        .setName(FEATURE_LABELS[key].name)
        .setDesc(FEATURE_LABELS[key].desc)
        .addToggle((t) =>
          t.setValue(s.features[key]).onChange(async (value) => {
            s.features[key] = value;
            await this.plugin.saveSettings();
            this.plugin.applySettings();
          }),
        );
    }
  }

  /** Adds a button that fills the given path field from the operating system's folder dialog. */
  private addBrowse(row: Setting, input: () => TextComponent, title: string): void {
    if (!canPickFolder()) return;
    row.addExtraButton((b) =>
      b.setIcon("folder-open").setTooltip("Browse…").onClick(async () => {
        const picked = await pickFolder(title, input().getValue());
        if (picked === null) return;
        input().setValue(picked);
        input().inputEl.dispatchEvent(new Event("input"));
      }),
    );
  }

  private displayOtherVaults(containerEl: HTMLElement): void {
    const s = this.plugin.settings;
    new Setting(containerEl).setName("Other vaults").setHeading();
    containerEl.createEl("p", {
      cls: "setting-item-description",
      text: Platform.isDesktopApp
        ? "Names apply to all devices. The folder paths below are stored on this device only. Without a path (or on the iPhone), tasks for that vault go to the outbox."
        : "On iPhone/iPad other vaults are not directly reachable: tasks for them go to the outbox and are delivered by the desktop version.",
    });

    const external = loadExternal(this.app);
    for (const name of s.otherVaults) {
      const cfg = (external[name] ??= { taskFolder: "" });
      const row = new Setting(containerEl).setName(name);
      if (Platform.isDesktopApp) {
        let taskInput!: TextComponent;
        row
          .addText((t) => {
            taskInput = t;
            t.setPlaceholder("Absolute path of the folder containing its Tasks folder")
              .setValue(cfg.taskFolder)
              .onChange(async (v) => {
                cfg.taskFolder = v.trim();
                saveExternal(this.app, external);
                await this.plugin.reload();
              });
          });
        this.addBrowse(row, () => taskInput, `Location of the Tasks folder in "${name}"`);
      }
      row.addExtraButton((b) =>
        b.setIcon("trash").setTooltip("Remove").onClick(async () => {
          s.otherVaults = s.otherVaults.filter((v) => v !== name);
          delete external[name];
          saveExternal(this.app, external);
          await this.plugin.saveSettings();
          await this.plugin.reload();
          this.plugin.applySettings();
          this.display();
        }),
      );
    }

    let newName = "";
    new Setting(containerEl)
      .setName("Add vault")
      .addText((t) => t.setPlaceholder("e.g. glueckkanja").onChange((v) => (newName = v.trim())))
      .addButton((b) =>
        b.setButtonText("Add").onClick(async () => {
          if (!newName || newName === this.plugin.vaultName || s.otherVaults.includes(newName)) return;
          s.otherVaults = [...s.otherVaults, newName];
          await this.plugin.saveSettings();
          await this.plugin.reload();
          this.plugin.applySettings();
          this.display();
        }),
      );
  }
}
