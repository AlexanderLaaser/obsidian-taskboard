import { ItemView, WorkspaceLeaf } from "obsidian";
import { mount, unmount } from "svelte";
import TaskBoard from "./TaskBoard.svelte";
import { TaskModal } from "./TaskModal";
import type { NewTaskInit } from "./dnd";
import { clearMenuHost, openNoteTask, setMenuHost, type Host } from "./taskMenu";
import type TaskPlugin from "../main";

export const VIEW_TYPE_TASK = "taskboard-view";

export class TaskView extends ItemView {
  private component: ReturnType<typeof mount> | null = null;
  private menuHost: Host | null = null;

  constructor(leaf: WorkspaceLeaf, private plugin: TaskPlugin) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE_TASK;
  }

  getDisplayText(): string {
    return "Taskboard";
  }

  getIcon(): string {
    return "list-checks";
  }

  private stopSettings: (() => void) | null = null;

  async onOpen(): Promise<void> {
    this.stopSettings = this.plugin.onSettingsChanged(() => void this.rebuild());
    await this.rebuild();
  }

  /** Own task files open in the dialog; checkbox tasks open their note at the task's line. */
  private openTask(id: string): void {
    const task = this.plugin.store.get(id);
    if (task?.note) void openNoteTask(this.app, task);
    else new TaskModal(this.app, this.plugin.store, id).open();
  }

  /** (Re)mounts the UI, so changed settings take effect everywhere. */
  private async rebuild(): Promise<void> {
    if (this.component) {
      await unmount(this.component);
      this.component = null;
    }
    this.contentEl.empty();
    if (this.menuHost) clearMenuHost(this.menuHost);
    const { store } = this.plugin;
    this.menuHost = { app: this.app, store, onopen: (id) => this.openTask(id) };
    setMenuHost(this.menuHost);
    this.component = mount(TaskBoard, {
      target: this.contentEl,
      context: new Map([["app", this.app]]),
      props: {
        store,
        onopen: (id: string) => this.openTask(id),
        oncreate: (init: NewTaskInit) => new TaskModal(this.app, store, null, init).open(),
      },
    });
  }

  async onClose(): Promise<void> {
    this.stopSettings?.();
    this.stopSettings = null;
    if (this.menuHost) clearMenuHost(this.menuHost);
    if (this.component) {
      await unmount(this.component);
      this.component = null;
    }
  }
}
