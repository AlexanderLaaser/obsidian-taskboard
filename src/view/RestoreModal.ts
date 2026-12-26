import { App, FuzzySuggestModal } from "obsidian";
import { STATUS_LABEL, type Task } from "../model/task";
import type { Source } from "../storage/adapter";
import type { TaskStore } from "../store";

type Deleted = { task: Task; source: Source };

/** Picker for a deleted task; choosing one restores it. */
export class RestoreModal extends FuzzySuggestModal<Deleted> {
  constructor(app: App, private store: TaskStore, private deleted: Deleted[]) {
    super(app);
    this.setPlaceholder("Restore deleted task…");
  }

  getItems(): Deleted[] {
    return this.deleted;
  }

  getItemText({ task }: Deleted): string {
    const details = [STATUS_LABEL[task.status], ...(this.store.showVault() ? [task.vault] : [])];
    return `${task.title} (${details.join(", ")})`;
  }

  onChooseItem({ task, source }: Deleted): void {
    void this.store.restore(source, task.id);
  }
}
