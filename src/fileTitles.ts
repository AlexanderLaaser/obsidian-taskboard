import { TFile, WorkspaceLeaf } from "obsidian";
import type TaskPlugin from "./main";
import { itemsFolder, outboxFolder } from "./paths";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Replaces a method and returns the function that puts the original back. */
function patch(target: any, name: string, make: (original: any) => (this: any, ...args: any[]) => unknown): () => void {
  const original = target[name];
  const patched = (target[name] = make(original));
  return () => {
    if (target[name] === patched) target[name] = original;
  };
}

/**
 * Task files are named after their id: shows the task's title instead in the file explorer, in the tab and in the headings
 * of an open task file. Display only. Uses Obsidian's internals like other plugins do; where they are missing, the normal
 * names stay.
 */
export function registerFileTitles(plugin: TaskPlugin): void {
  const { app, store } = plugin;
  // Keyed by file, not by path, so a file keeps its title while it moves to another folder.
  let titles = new Map<unknown, string>();
  const undo: (() => void)[] = [];
  let explorerPatched = false;
  /** The file whose rename field the explorer is about to open. */
  let renaming: unknown = null;

  const readTitles = () => {
    const byPath = new Map(store.all().map((task) => [store.filePath(task.id), task.title]));
    const folders = [itemsFolder, outboxFolder].map((folder) => `${folder(plugin.settings.taskFolder)}/`);
    const next = new Map<unknown, string>();
    for (const file of app.vault.getMarkdownFiles()) {
      if (!folders.some((folder) => file.path.startsWith(folder))) continue;
      // Deleted tasks are not in the store. A file of another type is not a task (see hasOtherType).
      const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
      const type = frontmatter?.type ?? "";
      const title = byPath.get(file.path) ?? ((type === "task" || type.length === 0) && frontmatter?.id && frontmatter.title);
      if (title) next.set(file, String(title));
    }
    return next;
  };

  const explorers = (): any[] => app.workspace.getLeavesOfType("file-explorer").map((leaf) => leaf.view);

  const patchExplorer = (): boolean => {
    for (const view of explorers()) {
      const item: any = Object.values(view.fileItems ?? {}).find((i: any) => i.file instanceof TFile);
      if (!item) continue;
      // Without all of these a rename could start with the title in the field and rename the file to it.
      if (![item.getTitle, item.updateTitle, view.startRenameFile].every((f) => typeof f === "function")) continue;
      undo.push(
        patch(Object.getPrototypeOf(item), "getTitle", (original) => function () {
          const editing = renaming === this.file || this.view?.fileBeingRenamed === this.file;
          return (!editing && titles.get(this.file)) || original.call(this);
        }),
        patch(Object.getPrototypeOf(view), "startRenameFile", (original) => async function (file) {
          renaming = file;
          try {
            this.fileItems[file.path]?.updateTitle();
            return await original.call(this, file);
          } finally {
            renaming = null;
          }
        }),
      );
      return true;
    }
    return false;
  };

  const showInExplorer = (files: Iterable<unknown>) => {
    for (const view of explorers()) {
      for (const file of files as Iterable<TFile>) if (view.fileBeingRenamed !== file) view.fileItems?.[file.path]?.updateTitle?.();
    }
  };

  const showInTabs = () =>
    app.workspace.iterateAllLeaves((leaf: any) => {
      if (leaf.view?.getViewType() !== "markdown") return;
      const title = titles.get(leaf.view.file);
      // The text itself stays the file name (see styles.css): Obsidian renames the file to whatever stands there.
      for (const el of [leaf.view.titleEl, leaf.view.inlineTitleEl]) {
        if (title) el?.setAttribute("data-tb-title", title);
        else el?.removeAttribute("data-tb-title");
      }
      leaf.updateHeader?.();
    });

  const update = () => {
    const before = titles;
    titles = readTitles();
    const changed = [...new Set([...before.keys(), ...titles.keys()])].filter((file) => before.get(file) !== titles.get(file));
    const first = !explorerPatched && (explorerPatched = patchExplorer());
    showInExplorer(first ? titles.keys() : changed);
    showInTabs();
  };

  undo.push(
    patch(WorkspaceLeaf.prototype, "getDisplayText", (original) => function () {
      const view = this.view;
      // A background tab that was not opened yet knows only the path of its file.
      const file = view?.getViewType() === "markdown" && (view.file ?? app.vault.getAbstractFileByPath(view.getState()?.file ?? ""));
      return titles.get(file) ?? original.call(this);
    }),
  );
  plugin.register(store.subscribe(update));
  plugin.registerEvent(app.workspace.on("layout-change", update));
  plugin.register(() => {
    const files = [...titles.keys()];
    titles = new Map();
    undo.forEach((restore) => restore());
    showInExplorer(files);
    showInTabs();
  });
  update();
}
