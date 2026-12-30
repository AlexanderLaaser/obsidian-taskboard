import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { registerFileTitles } from "./fileTitles";

const { TFile, WorkspaceLeaf } = vi.hoisted(() => ({
  TFile: class {
    constructor(public path: string) {}
    get basename() {
      return this.path.split("/").pop()!.replace(/\.md$/, "");
    }
  },
  WorkspaceLeaf: class {
    header = "";
    constructor(public view: any) {}
    getDisplayText() {
      return this.view.getDisplayText();
    }
    updateHeader() {
      this.header = this.getDisplayText();
    }
  },
}));
vi.mock("obsidian", () => ({ TFile, WorkspaceLeaf }));

/** Like Obsidian 1.16: the rename field starts with getTitle(), and what stands in it becomes the file name. */
class Item {
  shown = "";
  constructor(public view: any, public file: InstanceType<typeof TFile>) {
    this.updateTitle();
  }
  getTitle() {
    return this.file.basename;
  }
  updateTitle() {
    this.shown = this.getTitle();
  }
}
class Explorer {
  fileItems: Record<string, Item> = {};
  fileBeingRenamed: unknown = null;
  constructor(files: InstanceType<typeof TFile>[]) {
    for (const f of files) this.fileItems[f.path] = new Item(this, f);
  }
  async startRenameFile(file: InstanceType<typeof TFile>) {
    await Promise.resolve();
    const item = this.fileItems[file.path];
    item.shown = item.getTitle();
    this.fileBeingRenamed = file;
  }
  exitRename(file: InstanceType<typeof TFile>) {
    this.fileBeingRenamed = null;
    this.fileItems[file.path].updateTitle();
  }
}

function element() {
  const attrs: Record<string, string> = {};
  return { attrs, setAttribute: (k: string, v: string) => void (attrs[k] = v), removeAttribute: (k: string) => void delete attrs[k] };
}

const originals = { getTitle: Item.prototype.getTitle, start: Explorer.prototype.startRenameFile, text: WorkspaceLeaf.prototype.getDisplayText };

function setup() {
  const [a, b, note, deleted] = ["Tasks/Items/Open/t-1.md", "Tasks/Items/Open/Same-2.md", "Tasks/x.md", "Tasks/Items/Deleted/t-3.md"].map((p) => new TFile(p));
  const files = [a, b, note, deleted];
  const tasks = [{ id: "t-1", title: "Same", path: a.path }, { id: "t-2", title: "Same", path: b.path }];
  const frontmatter = new Map<unknown, object>([[deleted, { id: "t-3", title: "Gone" }]]);
  const explorers: any[] = [];
  const leaves: InstanceType<typeof WorkspaceLeaf>[] = [];
  const cleanups: (() => void)[] = [];
  let changed = () => {};
  let layout = () => {};
  const plugin = {
    settings: { taskFolder: "" },
    store: {
      all: () => tasks,
      filePath: (id: string) => tasks.find((t) => t.id === id)?.path ?? null,
      subscribe: (f: () => void) => ((changed = f), () => (changed = () => {})),
    },
    app: {
      vault: { getMarkdownFiles: () => files, getAbstractFileByPath: (p: string) => files.find((f) => f.path === p) ?? null },
      metadataCache: { getFileCache: (f: unknown) => ({ frontmatter: frontmatter.get(f) ?? { title: "No task" } }) },
      workspace: {
        getLeavesOfType: () => explorers.map((view) => ({ view })),
        iterateAllLeaves: (f: (leaf: unknown) => void) => leaves.forEach(f),
        on: (_: string, f: () => void) => (layout = f),
      },
    },
    register: (f: () => void) => cleanups.push(f),
    registerEvent: () => {},
  };
  return {
    a, b, note, deleted, files, tasks, frontmatter, explorers, leaves,
    start: () => registerFileTitles(plugin as any),
    changed: () => changed(),
    layout: () => layout(),
    unload: () => cleanups.forEach((f) => f()),
  };
}

beforeEach(() => {
  Item.prototype.getTitle = originals.getTitle;
  Explorer.prototype.startRenameFile = originals.start;
  WorkspaceLeaf.prototype.getDisplayText = originals.text;
});

describe("file explorer", () => {
  it("shows titles for new, old and deleted task files, live, also when opened later", () => {
    const s = setup();
    s.start();
    const explorer = new Explorer(s.files);
    s.explorers.push(explorer);
    s.layout();
    const shown = () => s.files.map((f) => explorer.fileItems[f.path].shown);
    expect(shown()).toEqual(["Same", "Same", "x", "Gone"]);

    s.tasks[0].title = "New";
    s.changed();
    expect(shown()).toEqual(["New", "Same", "x", "Gone"]);

    // Obsidian moves the item before the store knows the new path.
    const item = explorer.fileItems[s.a.path];
    s.a.path = "Tasks/Items/Done/t-1.md";
    explorer.fileItems[s.a.path] = item;
    item.updateTitle();
    expect(item.shown).toBe("New");

    const added = new TFile("Tasks/Outbox/t-4.md");
    s.files.push(added);
    s.tasks.push({ id: "t-4", title: "Added", path: added.path });
    explorer.fileItems[added.path] = new Item(explorer, added);
    s.changed();
    expect(explorer.fileItems[added.path].shown).toBe("Added");
  });

  it("shows the file name again when the file's type changed to something else", () => {
    const s = setup();
    const explorer = new Explorer(s.files);
    s.explorers.push(explorer);
    s.start();
    const shown = () => explorer.fileItems[s.a.path].shown;
    s.tasks.shift(); // the reload no longer finds a task in it
    for (const [type, title] of [["note", "t-1"], [["task"], "t-1"], [1, "t-1"], ["task", "Same"], [null, "Same"], [[], "Same"]]) {
      s.frontmatter.set(s.a, { type, id: "t-1", title: "Same" });
      s.changed();
      expect(shown()).toBe(title);
    }
  });

  it("renames from the file name, never from the title", async () => {
    const s = setup();
    const explorer = new Explorer(s.files);
    s.explorers.push(explorer);
    s.start();
    const item = explorer.fileItems[s.a.path];
    await explorer.startRenameFile(s.a);
    expect(item.shown).toBe("t-1");
    item.shown = "typing";
    s.tasks[0].title = "Meanwhile";
    s.changed();
    expect(item.shown).toBe("typing");
    explorer.exitRename(s.a);
    expect(item.shown).toBe("Meanwhile");
  });

  it("restores the names on unload and does nothing when the internals are missing", () => {
    const s = setup();
    const explorer = new Explorer(s.files);
    s.explorers.push({}, explorer);
    s.start();
    s.unload();
    expect(s.files.map((f) => explorer.fileItems[f.path].shown)).toEqual(["t-1", "Same-2", "x", "t-3"]);
    expect(Item.prototype.getTitle).toBe(originals.getTitle);
    expect(Explorer.prototype.startRenameFile).toBe(originals.start);
    expect(WorkspaceLeaf.prototype.getDisplayText).toBe(originals.text);

    const other = setup();
    (Explorer.prototype as any).startRenameFile = undefined; // renaming could not be made safe
    other.explorers.push(new Explorer(other.files));
    other.start();
    expect(other.explorers[0].fileItems[other.a.path].shown).toBe("t-1");
  });
});

describe("open task files", () => {
  it("has a style that shows the title in both headings whose text it hides", () => {
    const css = readFileSync("styles.css", "utf8");
    for (const heading of ["view-header-title", "inline-title"]) {
      expect(css).toMatch(new RegExp(`\\.${heading}\\[data-tb-title\\]:not\\(:focus\\)::after \\{[^}]*content: attr\\(data-tb-title\\)`));
      // Themes size the title in em: a font size of 0 on the heading would make it invisible.
      expect(css).not.toMatch(new RegExp(`\\.${heading}\\[data-tb-title\\][^{}]*\\{[^}]*font-size`));
    }
  });

  it("shows the title in the tab and headings, live, without changing the headings' text, until unload", () => {
    const s = setup();
    const view = { file: s.a, titleEl: element(), inlineTitleEl: element(), getViewType: () => "markdown", getDisplayText: () => s.a.basename };
    const background = { getViewType: () => "markdown", getState: () => ({ file: s.b.path }), getDisplayText: () => "Same-2" };
    const outline = { file: s.a, getViewType: () => "outline", getDisplayText: () => "Outline" };
    s.leaves.push(...[view, background, outline].map((v) => new WorkspaceLeaf(v)));
    s.start();
    s.leaves[2].updateHeader();
    expect(s.leaves.map((l) => l.header)).toEqual(["Same", "Same", "Outline"]);
    s.tasks[0].title = "New";
    s.changed();
    expect(s.leaves[0].header).toBe("New");
    expect([view.titleEl.attrs, view.inlineTitleEl.attrs]).toEqual([{ "data-tb-title": "New" }, { "data-tb-title": "New" }]);
    expect(view.getDisplayText()).toBe("t-1"); // what Obsidian writes into the editable headings
    s.unload();
    expect(s.leaves[0].header).toBe("t-1");
    expect(view.inlineTitleEl.attrs).toEqual({});
  });
});
