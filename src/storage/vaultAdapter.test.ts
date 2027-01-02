import { describe, expect, it, vi } from "vitest";
import type { App } from "obsidian";
import { createTask, serializeTask, type Task } from "../model/task";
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

/** Files are named after the id: a hand-written one here, so names are readable and can collide. */
const withId = (id: string, task: Task): Task => ({ ...task, id });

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
      read: async (f: InstanceType<typeof TFile>) => f.text,
      process: vi.fn(async (f: InstanceType<typeof TFile>, fn: (text: string) => string) => (f.text = fn(f.text))),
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
    const task = withId("Same", createTask({ title: "Same", vault: "v", order: 1000, status: "done" }));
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
    const own = withId("Own", createTask({ title: "Own", vault: "v", order: 1000 }));
    const post = withId("Post", createTask({ title: "Post", vault: "work", order: 2000 }));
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
    const task = withId("Post", createTask({ title: "Post", vault: "work", order: 1000 }));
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

  it("does not give a new task the name of a deleted file, and keeps the name of a retitled one", async () => {
    const { app, files } = fakeApp();
    Object.assign(app.vault, { read: async (f: any) => f.text, modify: async (f: any, text: string) => void (f.text = text) });
    Object.assign(app, { metadataCache: { resolvedLinks: {} } });
    files.push(new (TFile as any)("Tasks/Items/Deleted/Same.md"), new (TFile as any)("Tasks/Items/Deleted/Outbox/Post.md"));
    const adapter = new VaultAdapter(app, () => itemsFolder(""), true);
    const same = withId("Same", createTask({ title: "Same", vault: "v", order: 1000 }));
    await adapter.save(same);
    expect(adapter.pathOf(same.id)).toBe("Tasks/Items/Open/Same-2.md");
    const other = withId("Other", createTask({ title: "Other", vault: "v", order: 2000 }));
    await adapter.save(other);
    await adapter.save({ ...other, title: "Post" });
    expect(adapter.pathOf(other.id)).toBe("Tasks/Items/Open/Other.md");
  });
});

describe("file names and titles", () => {
  it("names files after the id in Items and Outbox, so equal titles need no suffix", async () => {
    const { app, files } = fakeApp();
    const items = new VaultAdapter(app, () => itemsFolder(""), true);
    const outbox = new VaultAdapter(app, () => outboxFolder(""));
    const make = (id: string) => withId(id, createTask({ title: "Same", vault: "v", order: 1000 }));
    await items.save(make("t-20261230-a1b2"));
    await items.save(make("t-20261230-c3d4"));
    await outbox.save(make("t-20261230-e5f6"));
    await items.save(make("by/hand: 1"));
    expect(files.map((f) => f.path)).toEqual([
      "Tasks/Items/Open/t-20261230-a1b2.md", "Tasks/Items/Open/t-20261230-c3d4.md", "Tasks/Outbox/t-20261230-e5f6.md", "Tasks/Items/Open/by hand 1.md",
    ]);
  });

  it("never renames a file for its title, but retitles the links to it", async () => {
    const { app, files, renamed } = fakeApp();
    const old = withId("t-1", createTask({ title: "Same", vault: "v", order: 1000 }));
    const file = new (TFile as any)("Tasks/Items/Open/Same-2.md", serializeTask(old));
    const note = new (TFile as any)("Note.md", "[[Same-2|Same]] [[Same-2|mine]] [[Other|Same]]");
    files.push(file, note);
    Object.assign(app.vault, {
      read: async (f: any) => f.text,
      modify: async (f: any, text: string) => void (f.text = text),
      getFileByPath: (path: string) => files.find((f) => f.path === path) ?? null,
      process: async (f: any, change: (text: string) => string) => void (f.text = change(f.text)),
    });
    Object.assign(app, {
      metadataCache: { resolvedLinks: { "Note.md": { [file.path]: 2 } }, getFirstLinkpathDest: (target: string) => (target === "Same-2" ? file : null) },
    });
    const adapter = new VaultAdapter(app, () => itemsFolder(""), true);
    await adapter.loadAll();
    await adapter.save({ ...old, title: "New" });
    expect(renamed).toEqual([]);
    expect(note.text).toBe("[[Same-2|New]] [[Same-2|mine]] [[Other|Same]]");

    const fresh = withId("t-2", createTask({ title: "Same", vault: "v", order: 1000 }));
    await adapter.save(fresh);
    await adapter.save({ ...fresh, title: "New" });
    expect(renamed).toEqual([]);
    await adapter.save({ ...fresh, title: "Newer", status: "done" });
    expect(renamed).toEqual(["Tasks/Items/Open/t-2.md -> Tasks/Items/Done/t-2.md"]);
  });

  it("keeps the paths while the files are read again, and forgets those that are gone", async () => {
    const { app, files } = fakeApp();
    const adapter = new VaultAdapter(app, () => itemsFolder(""), true);
    await adapter.save(withId("t-1", createTask({ title: "A", vault: "v", order: 1000 })));
    const loading = adapter.loadAll();
    expect(adapter.pathOf("t-1")).toBe("Tasks/Items/Open/t-1.md");
    await loading;
    files.length = 0;
    await adapter.loadAll();
    expect(adapter.pathOf("t-1")).toBeNull();
  });

  it("keeps paths set by a newer load or a save while an older load is still reading", async () => {
    const { app, files } = fakeApp();
    // Each read waits until it is released, so the loads can end in any order.
    const reads: (() => void)[] = [];
    Object.assign(app.vault, {
      getMarkdownFiles: () => [...files],
      cachedRead: (f: any) => new Promise((done) => reads.push(() => done(f.text))),
    });
    const adapter = new VaultAdapter(app, () => itemsFolder(""), true);
    const [a, b] = ["t-1", "t-2"].map((id) => withId(id, createTask({ title: "A", vault: "v", order: 1000 })));
    await adapter.save(a);
    await adapter.save(b);
    const [fileA] = files.splice(0, 1);

    const older = adapter.loadAll(); // sees only b
    files.unshift(fileA);
    const newer = adapter.loadAll(); // sees a and b
    reads[1]();
    await vi.waitFor(() => expect(reads).toHaveLength(3));
    reads[2]();
    await newer;
    reads[0]();
    await older;
    expect(adapter.pathOf("t-1")).toBe("Tasks/Items/Open/t-1.md");

    // The file is gone when the load begins and written again before it ends.
    files.splice(0, 1);
    const loading = adapter.loadAll();
    await adapter.save(a);
    reads[3]();
    await loading;
    expect(adapter.pathOf("t-1")).toBe("Tasks/Items/Open/t-1.md");
    await adapter.delete("t-2");
    expect(files.map((f) => f.path).sort()).toEqual(["Tasks/Items/Deleted/t-2.md", "Tasks/Items/Open/t-1.md"]);
  });
});

describe("type migration", () => {
  const OLD = "---\nid: t-1\ntitle: A\nstatus: waiting\nvault: v\ntags: [task]\n---\n\nNote\n";
  const NEW = "---\ntype: task\nid: t-1\ntitle: A\nstatus: waiting\nvault: v\n---\n\nNote\n";
  const load = async (text: string, path = "Tasks/Items/Open/A.md") => {
    const { app, files, renamed } = fakeApp();
    files.push(new (TFile as any)(path, text));
    const adapter = new VaultAdapter(app, () => itemsFolder(""), true);
    return { adapter, files, renamed, process: vi.mocked(app.vault.process), tasks: await adapter.loadAll() };
  };

  it("migrates the current content once, keeping an edit made after loading", async () => {
    const { adapter, files, process } = await load(OLD, "Tasks/Items/A.md");
    files[0].text = OLD.replace("Note", "Newer");
    await adapter.migrate(() => {});
    expect(files[0]).toMatchObject({ path: "Tasks/Items/Open/A.md", text: NEW.replace("Note", "Newer") });
    await adapter.loadAll();
    await adapter.migrate(() => {});
    expect(process).toHaveBeenCalledTimes(1);
  });

  it("moves files of the former status On Hold to Open as open, once and without overwriting", async () => {
    const hold = NEW.replace("status: waiting", "status: on-hold\ntargetDate: 2026-12-02");
    const open = hold.replace("on-hold", "open");
    const { app, files, renamed } = fakeApp();
    files.push(
      new (TFile as any)("Tasks/Items/On Hold/A.md", hold),
      new (TFile as any)("Tasks/Items/On Hold/Same.md", hold.replace("t-1", "t-2")),
      new (TFile as any)("Tasks/Items/Open/same.md", open.replace("t-1", "t-3")),
    );
    const adapter = new VaultAdapter(app, () => itemsFolder(""), true);
    const rename = vi.spyOn(app.fileManager, "renameFile").mockRejectedValueOnce(new Error("locked"));
    const load = async () => {
      const tasks = await adapter.loadAll();
      await adapter.migrate(() => {});
      return tasks;
    };
    // The first move fails: the task is there all the same.
    expect((await load()).map((t) => [t.id, t.status, t.targetDate])).toEqual(["t-1", "t-2", "t-3"].map((id) => [id, "open", "2026-12-02"]));
    expect(adapter.pathOf("t-1")).toBe("Tasks/Items/On Hold/A.md");
    await load();
    expect(files.map((f) => f.path)).toEqual(["Tasks/Items/Open/A.md", "Tasks/Items/Open/Same-2.md", "Tasks/Items/Open/same.md"]);
    expect(files.map((f) => f.text)).toEqual(["t-1", "t-2", "t-3"].map((id) => open.replace("t-1", id)));
    expect(renamed).toHaveLength(2);

    rename.mockClear();
    vi.mocked(app.vault.process).mockClear();
    await load();
    expect(rename).not.toHaveBeenCalled();
    expect(app.vault.process).not.toHaveBeenCalled();
  });

  it("restores a deleted task of the former status On Hold into Open", async () => {
    const { adapter } = await load(NEW.replace("waiting", "on-hold"), "Tasks/Items/Deleted/A.md");
    await adapter.restore("t-1");
    expect(adapter.pathOf("t-1")).toBe("Tasks/Items/Open/A.md");
    expect((await adapter.loadAll())[0].status).toBe("open");
  });

  it("migrates every file when loads overlap, and forgets one whose type changed", async () => {
    const { adapter, files } = await load(OLD);
    files.push(new (TFile as any)("Tasks/Items/Open/B.md", OLD.replace("t-1", "t-2")));
    await Promise.all([adapter.loadAll(), adapter.loadAll()].map((l) => l.then(() => adapter.migrate(() => {}))));
    expect(files.map((f) => f.text)).toEqual([NEW, NEW.replace("t-1", "t-2")]); // no alias added
    expect(files.map((f) => f.path)).toEqual(["Tasks/Items/Open/A.md", "Tasks/Items/Open/B.md"]);
    files[0].text = NEW.replace("type: task", "type: note");
    await adapter.loadAll();
    expect(adapter.pathOf("t-1")).toBeNull();
  });

  it("reports a failed write and still returns the task", async () => {
    const { adapter, files, process, tasks } = await load(OLD);
    process.mockRejectedValueOnce(new Error("locked"));
    const onError = vi.fn();
    await adapter.migrate(onError);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(tasks.map((t) => t.id)).toEqual(["t-1"]);
    expect(files[0].text).toBe(OLD);
  });

  it("neither shows, moves nor migrates a file of another type", async () => {
    const note = OLD.replace("id: t-1", "type: note\nid: t-1");
    const { adapter, files, renamed, process, tasks } = await load(note, "Tasks/Items/A.md");
    await adapter.migrate(() => {});
    expect(tasks).toEqual([]);
    expect(renamed).toEqual([]);
    expect(process).not.toHaveBeenCalled();
    expect(files[0].text).toBe(note);
  });

  it("does not save, delete or remove a file whose type changed after loading", async () => {
    const { adapter, files, renamed, tasks } = await load(NEW);
    files[0].text = NEW.replace("type: task", "type: note");
    await expect(adapter.save({ ...tasks[0], title: "B", status: "done" })).rejects.toThrow(/no longer a task/);
    await expect(adapter.delete("t-1")).rejects.toThrow(/no longer a task/);
    await expect(adapter.remove("t-1")).rejects.toThrow(/no longer a task/);
    expect(renamed).toEqual([]);
    expect(files[0].text).toBe(NEW.replace("type: task", "type: note"));
  });
});
