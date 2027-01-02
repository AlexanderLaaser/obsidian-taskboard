import { AbstractInputSuggest, App, Platform, PluginSettingTab, Setting, TFolder, type TextComponent } from "obsidian";
import { DEFAULT_TASKS_DIR } from "./paths";
import { DEFAULT_FEATURES, FEATURE_LABELS, type Features } from "./features";
import type TaskPlugin from "./main";
import { loadExternal, saveExternal } from "./storage/backend";
import { canPickFolder, pickFolder } from "./storage/folderPicker";

export interface TaskSettings {
  /** Vault-relative folder that contains the "Tasks" folder (with Items/ and Outbox/). Empty = vault root. */
  taskFolder: string;
  /** Name of the folder inside the task location that holds Items and Outbox. */
  tasksFolderName: string;
  /** Name under which this vault appears in the task "Vault" field. Empty = Obsidian vault name. */
  vaultName: string;
  /** Names of the other vaults tasks can be assigned to. Their paths are stored per device, not here. */
  otherVaults: string[];
  /** Which optional parts of a task are shown and used. */
  features: Features;
  /** Projects starred in the project filter, as `projectKey`. */
  favouriteProjects: string[];
  /** Minutes before a task's due time at which the reminder fires (0 = at the time). */
  reminderLeadMinutes: number;
  /** Turn finished "[] Title" lines in notes into tasks without Enter (e.g. text from a voice tool). */
  autoConvertTaskLines: boolean;
  /** Keys of reminders already shown, so a reload does not repeat them. */
  remindedKeys: string[];
}

export const DEFAULT_SETTINGS: TaskSettings = {
  taskFolder: "",
  tasksFolderName: DEFAULT_TASKS_DIR,
  vaultName: "",
  otherVaults: [],
  features: { ...DEFAULT_FEATURES },
  favouriteProjects: [],
  reminderLeadMinutes: 15,
  autoConvertTaskLines: true,
  remindedKeys: [],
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
        'Folder in this vault that contains the "Tasks" folder (with Items and, once another vault is configured, Outbox). ' +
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
      .setName("Tasks folder name")
      .setDesc('Name of the folder inside the task location that holds Items and, once another vault is configured, Outbox (default "Tasks"). Changing it renames an existing folder.')
      .addText((text) => {
        text.setPlaceholder(DEFAULT_TASKS_DIR).setValue(s.tasksFolderName);
        text.inputEl.addEventListener("change", async () => {
          const ok = await this.plugin.renameTasksFolder(text.getValue());
          text.setValue(ok ? this.plugin.settings.tasksFolderName : s.tasksFolderName);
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

    new Setting(containerEl)
      .setName("Convert task lines automatically")
      .setDesc("Turns finished \"[] Title\" lines in notes into tasks without pressing Enter, e.g. text written by a voice or sync tool. The line with the cursor is left alone while you type.")
      .addToggle((t) =>
        t.setValue(s.autoConvertTaskLines).onChange(async (value) => {
          s.autoConvertTaskLines = value;
          await this.plugin.saveSettings();
        }),
      );

    this.displayOtherVaults(containerEl);
    this.displayFeatures(containerEl);
    this.displayReminders(containerEl);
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
            this.display(); // shows or hides the reminder settings
          }),
        );
    }
  }

  private displayReminders(containerEl: HTMLElement): void {
    const s = this.plugin.settings;
    if (!s.features.reminders || !s.features.targetTime) return;
    new Setting(containerEl).setName("Reminders").setHeading();
    new Setting(containerEl)
      .setName("Reminder lead time (minutes)")
      .setDesc(
        "Notify this many minutes before a task's due time (0 = at the time). " +
          "Reminders only work while Obsidian is open; on mobile they appear as in-app notices.",
      )
      .addSlider((slider) =>
        slider
          .setLimits(0, 120, 5)
          .setValue(s.reminderLeadMinutes)
          .setDynamicTooltip()
          .onChange(async (value) => {
            s.reminderLeadMinutes = value;
            await this.plugin.saveSettings();
          }),
      );
    new Setting(containerEl)
      .setName("Send test notification")
      .addButton((b) => b.setButtonText("Send").onClick(() => this.plugin.reminders.test()));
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
        ? "Adding the first vault creates the Outbox folder. Names apply to all devices. The folder paths and folder names below are stored on this device only (an empty folder name uses the name of this vault). Without a path (or on the iPhone), tasks for that vault go to the outbox."
        : "Adding the first vault creates the Outbox folder. On iPhone/iPad other vaults are not directly reachable: tasks for them go to the outbox and are delivered by the desktop version.",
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
        row.addText((t) =>
          t.setPlaceholder(`Folder name (default: ${this.plugin.settings.tasksFolderName})`)
            .setValue(cfg.tasksFolderName ?? "")
            .onChange(async (v) => {
              cfg.tasksFolderName = v.trim() || undefined;
              saveExternal(this.app, external);
              await this.plugin.reload();
            }),
        );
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
