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
    // Only tasks of this vault: every instance also loads the other vaults' tasks, which would notify twice.
    const own = this.plugin.store.all().filter((t) => t.vault === this.plugin.vaultName);
    const due = dueReminders(own, now, s.reminderLeadMinutes, fired);
    if (due.length === 0) return;
    // Record the keys before anything async happens: the interval and store changes call check() concurrently,
    // and a second call must already see these reminders as fired.
    for (const task of due) fired.add(reminderKey(task));
    s.remindedKeys = pruneKeys([...fired], now);
    await this.requestPermission();
    for (const task of due) {
      this.notify(reminderMessage(task, now), () => new TaskModal(this.plugin.app, this.plugin.store, task.id).open());
    }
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
   * Shows the reminder as an operating system notification (macOS notification centre, Windows toast).
   * Electron's own Notification (via `remote`) is preferred; the web Notification API is the fallback. Only when
   * neither is available (mobile, or both fail) it falls back to an in-app notice.
   */
  private notify(message: string, onClick: () => void): void {
    if (this.osNotify(message, onClick)) return;
    const notice = new Notice(`Taskboard: ${message}`, 30_000);
    notice.messageEl.addEventListener("click", onClick);
  }

  private osNotify(message: string, onClick: () => void): boolean {
    if (Platform.isMobile) return false;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any
      const remote = (require("electron") as any).remote;
      if (remote?.Notification?.isSupported?.()) {
        const n = new remote.Notification({ title: "Taskboard", body: message });
        n.on("click", onClick);
        n.on("failed", () => new Notice(`Taskboard: ${message}`, 30_000).messageEl.addEventListener("click", onClick));
        n.show();
        return true;
      }
    } catch {
      // Try the web API next.
    }
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      try {
        const n = new Notification("Taskboard", { body: message });
        n.onclick = () => {
          onClick();
          n.close();
        };
        return true;
      } catch {
        // Fall back to the in-app notice.
      }
    }
    return false;
  }
}
