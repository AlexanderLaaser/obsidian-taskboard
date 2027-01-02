import { App, SuggestModal } from "obsidian";
import { formatGerman } from "../model/dates";
import { formatRange } from "../model/range";
import { projectLink } from "../model/project";
import { searchTasks } from "../model/search";
import { STATUS_LABEL, type Task } from "../model/task";
import type { TaskStore } from "../store";
import { TaskModal } from "./TaskModal";

/** Picker over all tasks on the board; choosing one opens it. */
export class SearchModal extends SuggestModal<Task> {
  constructor(app: App, private store: TaskStore) {
    super(app);
    this.setPlaceholder("Search tasks…");
    this.emptyStateText = "No matching tasks.";
    this.limit = Infinity; // Obsidian would cut the list off
  }

  getSuggestions(query: string): Task[] {
    return searchTasks(this.store.all(), query, this.store.features.category);
  }

  renderSuggestion(task: Task, el: HTMLElement): void {
    const details = [
      STATUS_LABEL[task.status],
      ...(task.targetDate ? [formatRange(task, formatGerman, false)] : []),
      ...(this.store.features.category && task.project ? [projectLink(task.project)?.label ?? task.project] : []),
      ...(this.store.showVault() ? [task.vault] : []),
    ];
    el.createDiv({ text: task.title });
    el.createDiv({ cls: "tb-search-details", text: details.join(" · ") });
  }

  onChooseSuggestion(task: Task): void {
    new TaskModal(this.app, this.store, task.id).open();
  }
}
