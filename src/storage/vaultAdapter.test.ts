import { describe, expect, it, vi } from "vitest";
import type { App } from "obsidian";
import { createTask } from "../model/task";
import { itemsFolder, outboxFolder, setTasksDir } from "../paths";
import { VaultBackend } from "./backend";
import { VaultAdapter } from "./vaultAdapter";

const { TFile } = vi.hoisted(() => ({
  TFile: class {
    constructor(public path: string, public text = "") {}
    get name() {
      return this.path.split("/").pop()!;
    }
    get basename() {
      return this.name.replace(/\.md$/, "");
    }
    get parent() {
      return { path: this.path.split("/").slice(0, -1).join("/") };
    }
  },
}));
vi.mock("obsidian", () => ({ TFile, normalizePath: (p: string) => p, Platform: { isDesktopApp: false } }));

function fakeApp() {
  const files: InstanceType<typeof TFile>[] = [];
  const renamed: string[] = [];
  const app = {
    vault: {
      getMarkdownFiles: () => files,
      getAllLoadedFiles: () => files,
      getAbstractFileByPath: (path: string) => files.find((f) => f.path === path) ?? null,
      getFolderByPath: () => null,
      createFolder: async () => {},
      cachedRead: async (f: InstanceType<typeof TFile>) => f.text,
      create: async (path: string, text: string) => files[files.push(new TFile(path, text)) - 1],
    },
    // renameFile is the call that makes Obsidian update links to the file.
    fileManager: {
      renameFile: async (file: InstanceType<typeof TFile>, path: string) => {
        if (files.some((f) => f !== file && f.path.toLowerCase() === path.toLowerCase())) throw new Error("exists");
        renamed.push(`${file.path} -> ${path}`);
        file.path = path;
      },
    },
  };
  return { app: app as unknown as App, files, renamed };
}

describe("VaultAdapter deleted tasks", () => {
  it("moves with link updates to the configured <Tasks>/Items/Deleted and back, without overwriting", async () => {
    setTasksDir("Aufgaben");
    const { app, files, renamed } = fakeApp();
    const adapter = new VaultAdapter(app, () => itemsFolder("Work"), true);
    const task = createTask({ title: "Same", vault: "v", order: 1000, status: "done" });
    await adapter.save(task);
    const text = files[0].text;
    files.push(new (TFile as any)("Work/Aufgaben/Items/Deleted/Same.md", "older"));

    await adapter.delete(task.id);
    expect(renamed).toEqual(["Work/Aufgaben/Items/Done/Same.md -> Work/Aufgaben/Items/Deleted/Same-2.md"]);
    expect(adapter.pathOf(task.id)).toBeNull();
    expect(await adapter.loadAll()).toEqual([]);
    expect((await adapter.loadDeleted()).map((t) => t.id)).toEqual([task.id]);

    await adapter.restore(task.id);
    expect(adapter.pathOf(task.id)).toBe("Work/Aufgaben/Items/Done/Same-2.md");
    expect(files.map((f) => f.text)).toEqual([text, "older"]);
    setTasksDir("Tasks");
  });

  it("keeps deleted files off the board, unmoved, and restores under the own name", async () => {
    const { app, files, renamed } = fakeApp();
    const items = new VaultAdapter(app, () => itemsFolder(""), true);
    const outbox = new VaultAdapter(app, () => outboxFolder(""));
    const own = createTask({ title: "Own", vault: "v", order: 1000 });
    const post = createTask({ title: "Post", vault: "work", order: 2000 });
    await items.save(own);
    await outbox.save(post);
    await items.delete(own.id);
    await outbox.delete(post.id);
    renamed.length = 0;
    expect(await items.loadAll()).toEqual([]);
    expect(renamed).toEqual([]);
    expect(files.map((f) => f.path)).toEqual(["Tasks/Items/Deleted/Own.md", "Tasks/Items/Deleted/Outbox/Post.md"]);
    await items.restore(own.id);
    expect(items.pathOf(own.id)).toBe("Tasks/Items/Open/Own.md");
  });

  it("returns an outbox task to the outbox", async () => {
    const { app } = fakeApp();
    const adapter = new VaultAdapter(app, () => outboxFolder(""));
    const task = createTask({ title: "Post", vault: "work", order: 1000 });
    await adapter.save(task);
    await adapter.delete(task.id);
    await adapter.restore(task.id);
    expect(adapter.pathOf(task.id)).toBe("Tasks/Outbox/Post.md");
  });
});

describe("deleted task files and new names", () => {
  it("counts both Deleted folders as task paths, so auto-convert leaves them alone", () => {
    setTasksDir("Aufgaben");
    const settings = { taskFolder: "Work", otherVaults: [] } as any;
    const backend = new VaultBackend(fakeApp().app, () => settings, () => "v", () => ({}));
    expect(backend.isOwnTaskPath("Work/Aufgaben/Items/Deleted/A.md")).toBe(true);
    expect(backend.isOwnTaskPath("Work/Aufgaben/Items/Deleted/Outbox/A.md")).toBe(true);
    expect(backend.isOwnTaskPath("Aufgaben/Items/Deleted/A.md")).toBe(false);
    expect(backend.isOwnTaskPath("Work/Notes/A.md")).toBe(false);
    setTasksDir("Tasks");
  });

  it("does not give a new or retitled task the name of a deleted file", async () => {
    const { app, files } = fakeApp();
    Object.assign(app.vault, { read: async (f: any) => f.text, modify: async (f: any, text: string) => void (f.text = text) });
    Object.assign(app, { metadataCache: { resolvedLinks: {} } });
    files.push(new (TFile as any)("Tasks/Items/Deleted/Same.md"), new (TFile as any)("Tasks/Items/Deleted/Outbox/Post.md"));
    const adapter = new VaultAdapter(app, () => itemsFolder(""), true);
    const same = createTask({ title: "Same", vault: "v", order: 1000 });
    await adapter.save(same);
    expect(adapter.pathOf(same.id)).toBe("Tasks/Items/Open/Same-2.md");
    const other = createTask({ title: "Other", vault: "v", order: 2000 });
    await adapter.save(other);
    await adapter.save({ ...other, title: "Post" });
    expect(adapter.pathOf(other.id)).toBe("Tasks/Items/Open/Post-2.md");
  });
});
