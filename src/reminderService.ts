import { Notice, Platform } from "obsidian";
import type TaskPlugin from "./main";
import { dueReminders, pruneKeys, reminderKey, reminderMessage } from "./reminders";
import { TaskModal } from "./view/TaskModal";

/** Checks regularly for tasks that start soon and notifies once per task, date and time. */
export class ReminderService {
  constructor(private plugin: TaskPlugin) {}

  start(): void {
    this.plugin.registerInterval(window.setInterval(() => void this.check(), 30_000));
    this.plugin.store.subscribe(() => void this.check());
    void this.check();
  }

  get enabled(): boolean {
    const { features } = this.plugin.settings;
    return features.reminders && features.targetTime;
  }

  async check(): Promise<void> {
    if (!this.enabled) return;
    const s = this.plugin.settings;
    const now = new Date();
    const fired = new Set(s.remindedKeys);
    const due = dueReminders(this.plugin.store.all(), now, s.reminderLeadMinutes, fired);
    if (due.length === 0) return;
    await this.requestPermission();
    for (const task of due) {
      fired.add(reminderKey(task));
      this.notify(reminderMessage(task, now), () => new TaskModal(this.plugin.app, this.plugin.store, task.id).open());
    }
    s.remindedKeys = pruneKeys([...fired], now);
    await this.plugin.saveSettings();
  }

  test(): void {
    void this.requestPermission().then(() =>
      this.notify("Test notification: reminders are working.", () => {}),
    );
  }

  private async requestPermission(): Promise<void> {
    if (Platform.isMobile || typeof Notification === "undefined") return;
    if (Notification.permission === "default") {
      try {
        await Notification.requestPermission();
      } catch {
        // Falls back to a notice below.
      }
    }
  }

  /**
   * Shows the reminder as an in-app notice (always) and as an operating system notification (desktop).
   * The notice is the safety net: macOS or Windows can silently drop a system notification (Focus mode,
   * notifications disabled for Obsidian), and the app cannot detect that.
   */
  private notify(message: string, onClick: () => void): void {
    const notice = new Notice(`Taskboard: ${message}`, 30_000);
    notice.messageEl.addEventListener("click", onClick);
    if (Platform.isMobile || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    try {
      const n = new Notification("Taskboard", { body: message });
      n.onclick = () => {
        onClick();
        n.close();
      };
    } catch {
      // The in-app notice above already covers this.
    }
  }
}
