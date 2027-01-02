import { ItemView, WorkspaceLeaf } from "obsidian";
import { mount, unmount } from "svelte";
import { SearchModal } from "./SearchModal";
import TaskBoard from "./TaskBoard.svelte";
import { TaskModal } from "./TaskModal";
import type { NewTaskInit } from "./dnd";
import { clearMenuHost, setMenuHost, type Host } from "./taskMenu";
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

  /** (Re)mounts the UI, so changed settings take effect everywhere. */
  private async rebuild(): Promise<void> {
    if (this.component) {
      await unmount(this.component);
      this.component = null;
    }
    this.contentEl.empty();
    if (this.menuHost) clearMenuHost(this.menuHost);
    const { store } = this.plugin;
    this.menuHost = { app: this.app, store, onopen: (id) => new TaskModal(this.app, store, id).open() };
    setMenuHost(this.menuHost);
    this.component = mount(TaskBoard, {
      target: this.contentEl,
      context: new Map([["app", this.app]]),
      props: {
        store,
        onopen: (id: string) => new TaskModal(this.app, store, id).open(),
        oncreate: (init: NewTaskInit) => new TaskModal(this.app, store, null, init).open(),
        onsearch: () => new SearchModal(this.app, store).open(),
        favourites: () => this.plugin.settings.favouriteProjects,
        onfavourite: (key: string) => void this.plugin.toggleFavouriteProject(key),
      },
    });
  }

  newTask(): void {
    this.component?.newTask();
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
