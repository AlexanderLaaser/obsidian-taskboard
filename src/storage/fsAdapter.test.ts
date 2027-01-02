import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promises } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTask, parseTask, serializeTask } from "../model/task";
import type { Source } from "./adapter";
import { TaskStore } from "../store";
import { FsAdapter } from "./fsAdapter";

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "tb-fs-"));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

/** Files are named after the id: a hand-written one here, so names are readable and can collide. */
const make = (title: string, id = title) => ({ ...createTask({ title, vault: "glueckkanja", order: 1000 }), id });

describe("FsAdapter", () => {
  it("returns an empty list for a missing folder", async () => {
    expect(await new FsAdapter(join(root, "nope")).loadAll()).toEqual([]);
  });

  it("numbers files whose ids collide, ignoring case", async () => {
    const dir = join(root, "Items");
    const adapter = new FsAdapter(dir);
    await adapter.save(make("Same"));
    await adapter.save(make("same"));
    expect((await readdir(dir)).sort()).toEqual(["Same.md", "same-2.md"]);
  });

  it("creates the folder, writes the file and reads it back", async () => {
    const dir = join(root, "Tasks", "Items");
    const adapter = new FsAdapter(dir);
    const task = make("Angebot prüfen");
    await adapter.save(task);

    const files = await readdir(dir);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^Angebot prüfen\.md$/);
    expect(parseTask(await readFile(join(dir, files[0]), "utf8"))?.id).toBe(task.id);

    const loaded = await new FsAdapter(dir).loadAll();
    expect(loaded.map((q) => q.id)).toEqual([task.id]);
  });

  it("overwrites the same file on update and leaves no temp files", async () => {
    const adapter = new FsAdapter(root);
    const task = make("Task");
    await adapter.save(task);
    await adapter.save({ ...task, status: "done", notes: "fertig" });
    const files = await readdir(root);
    expect(files).toHaveLength(1);
    expect((await adapter.loadAll())[0]).toMatchObject({ status: "done", notes: "fertig" });
  });

  it("names files after the id, so equal titles give two files without a suffix", async () => {
    const adapter = new FsAdapter(root);
    await adapter.save(make("Gleich", "t-20261230-a1b2"));
    await adapter.save(make("Gleich", "t-20261230-c3d4"));
    await adapter.save(make("Gleich", "by/hand: 1"));
    expect((await readdir(root)).sort()).toEqual(["by hand 1.md", "t-20261230-a1b2.md", "t-20261230-c3d4.md"]);
  });

  it("keeps the file name when the title changes, for new and older files", async () => {
    const old = make("Same", "t-1");
    await mkdir(join(root, "Open"), { recursive: true });
    await writeFile(join(root, "Open", "Same-2.md"), serializeTask(old));
    const adapter = new FsAdapter(root, true);
    await adapter.loadAll();
    const fresh = make("Same", "t-2");
    await adapter.save(fresh);
    await adapter.save({ ...old, title: "Renamed" });
    await adapter.save({ ...fresh, title: "Renamed", status: "done" });
    expect(await readdir(join(root, "Open"))).toEqual(["Same-2.md"]);
    expect(await readdir(join(root, "Done"))).toEqual(["t-2.md"]);
  });

  it("removes tasks and ignores unrelated files", async () => {
    const adapter = new FsAdapter(root);
    const task = make("Weg damit");
    await adapter.save(task);
    await writeFile(join(root, "notes.txt"), "x");
    await writeFile(join(root, "plain.md"), "no frontmatter");
    expect((await adapter.loadAll()).map((q) => q.id)).toEqual([task.id]);
    await adapter.remove(task.id);
    expect(await adapter.loadAll()).toEqual([]);
  });

  describe("deleted tasks", () => {
    const tasks = (...p: string[]) => join(root, "Aufgaben", ...p);

    it("moves a deleted file unchanged to <Tasks>/Items/Deleted and restores it into its status folder", async () => {
      const adapter = new FsAdapter(tasks("Items"), true);
      const task = { ...make("Alt"), status: "in-progress" as const, notes: "Notiz", extra: ["custom: 1"] };
      await adapter.save(task);
      const text = await readFile(tasks("Items", "In Progress", "Alt.md"), "utf8");
      await adapter.delete(task.id);
      expect(await readFile(tasks("Items", "Deleted", "Alt.md"), "utf8")).toBe(text);
      expect(await new FsAdapter(tasks("Items"), true).loadAll()).toEqual([]);
      expect(await readdir(tasks("Items", "Deleted"))).toEqual(["Alt.md"]); // loading left it there
      const fresh = new FsAdapter(tasks("Items"), true);
      expect((await fresh.loadDeleted()).map((t) => t.id)).toEqual([task.id]);
      await fresh.restore(task.id);
      expect(await readFile(tasks("Items", "In Progress", "Alt.md"), "utf8")).toBe(text);
      expect(await readdir(tasks("Items", "Deleted"))).toEqual([]);
    });

    it("keeps outbox deletions apart, so they return to the outbox", async () => {
      const outbox = new FsAdapter(tasks("Outbox"));
      const task = make("Post");
      await outbox.save(task);
      await outbox.delete(task.id);
      expect(await readdir(tasks("Items", "Deleted", "Outbox"))).toEqual(["Post.md"]);
      expect(await new FsAdapter(tasks("Items"), true).loadDeleted()).toEqual([]);
      await outbox.restore(task.id);
      expect(await readdir(tasks("Outbox"))).toEqual(["Post.md"]);
    });

    it("never overwrites on a name collision, in Deleted or on restore", async () => {
      const adapter = new FsAdapter(tasks("Items"), true);
      const first = make("Same");
      await adapter.save(first);
      await adapter.delete(first.id);
      const second = make("same");
      await adapter.save(second);
      await adapter.delete(second.id);
      expect((await readdir(tasks("Items", "Deleted"))).sort()).toEqual(["Same.md", "same-2.md"]);
      const third = make("SAME");
      await writeFile(tasks("Items", "Open", "SAME.md"), serializeTask(third)); // e.g. brought in by sync
      await adapter.restore(first.id);
      expect((await readdir(tasks("Items", "Open"))).sort()).toEqual(["SAME.md", "Same-3.md"]);
      expect((await adapter.loadAll()).map((t) => t.id).sort()).toEqual([first.id, third.id].sort());
    });

    it("gives new tasks no name of a deleted file, but restores under the own name", async () => {
      const outbox = new FsAdapter(tasks("Outbox"));
      const posted = make("Post");
      await outbox.save(posted);
      await outbox.delete(posted.id);
      const adapter = new FsAdapter(tasks("Items"), true);
      const old = make("Same");
      await adapter.save(old);
      await adapter.delete(old.id);
      await adapter.save(make("same"));
      await adapter.save(make("Post"));
      expect((await readdir(tasks("Items", "Open"))).sort()).toEqual(["Post-2.md", "same-2.md"]);
      await adapter.restore(old.id);
      expect(await readdir(tasks("Items", "Open"))).toContain("Same.md");
    });

    it("leaves the file in place when the move fails", async () => {
      const adapter = new FsAdapter(tasks("Items"), true);
      const task = make("Fest");
      await adapter.save(task);
      await writeFile(tasks("Items", "Deleted"), "a file where the folder should be");
      await expect(adapter.delete(task.id)).rejects.toThrow();
      expect(await readdir(tasks("Items", "Open"))).toEqual(["Fest.md"]);
    });
  });

  describe('by status', () => {
    const dir = () => join(root, 'Items');

    it('writes into the status folder and moves the file when the status changes', async () => {
      const adapter = new FsAdapter(dir(), true);
      const task = make('Angebot');
      await adapter.save(task);
      expect(await readdir(join(dir(), 'Open'))).toEqual(['Angebot.md']);
      await adapter.save({ ...task, status: 'in-progress' });
      expect(await readdir(join(dir(), 'Open'))).toEqual([]);
      expect(await readdir(join(dir(), 'In Progress'))).toEqual(['Angebot.md']);
      await adapter.save({ ...task, status: 'done' });
      expect(await readdir(join(dir(), 'Done'))).toEqual(['Angebot.md']);
      const loaded = await new FsAdapter(dir(), true).loadAll();
      expect(loaded).toHaveLength(1);
      expect(loaded[0].status).toBe('done');
    });

    it('keeps names unique across all status folders', async () => {
      const adapter = new FsAdapter(dir(), true);
      const a = make('Same');
      await adapter.save(a);
      await adapter.save({ ...a, status: 'done' });
      await adapter.save(make('same'));
      expect(await readdir(join(dir(), 'Open'))).toEqual(['same-2.md']);
      expect(await readdir(join(dir(), 'Done'))).toEqual(['Same.md']);
    });

    it('moves a file that sits in the wrong folder on the next save', async () => {
      const task = { ...make('Falsch'), status: 'in-progress' as const };
      await mkdir(join(dir(), 'Open'), { recursive: true });
      await writeFile(join(dir(), 'Open', 'Falsch.md'), serializeTask(task));
      const adapter = new FsAdapter(dir(), true);
      expect(await adapter.loadAll()).toHaveLength(1);
      await adapter.save(task);
      expect(await readdir(join(dir(), 'In Progress'))).toEqual(['Falsch.md']);
      expect(await readdir(join(dir(), 'Open'))).toEqual([]);
    });

    it('migrates flat files into status folders, idempotently', async () => {
      const a = { ...make('Alt eins'), status: 'done' as const };
      const b = make('Alt zwei');
      await mkdir(dir(), { recursive: true });
      await writeFile(join(dir(), 'Alt eins.md'), serializeTask(a));
      await writeFile(join(dir(), 'Alt zwei.md'), serializeTask(b));
      await writeFile(join(dir(), 'plain.md'), 'no frontmatter');
      const adapter = new FsAdapter(dir(), true);
      expect((await adapter.loadAll()).map((t) => t.id).sort()).toEqual([a.id, b.id].sort());
      expect(await readdir(join(dir(), 'Done'))).toEqual(['Alt eins.md']);
      expect(await readdir(join(dir(), 'Open'))).toEqual(['Alt zwei.md']);
      expect((await adapter.loadAll()).length).toBe(2);
      expect((await readdir(dir())).sort()).toEqual(['Done', 'Open', 'plain.md']);
    });

    it('does not overwrite a same-named file when migrating', async () => {
      const a = make('Dup', 'a');
      const b = make('Dup', 'b');
      await mkdir(join(dir(), 'Open'), { recursive: true });
      await writeFile(join(dir(), 'Open', 'Dup.md'), serializeTask(a));
      await writeFile(join(dir(), 'Dup.md'), serializeTask(b));
      const loaded = await new FsAdapter(dir(), true).loadAll();
      expect(loaded).toHaveLength(2);
      expect((await readdir(join(dir(), 'Open'))).sort()).toEqual(['Dup-2.md', 'Dup.md']);
    });

    it('keeps the outbox layout flat by default', async () => {
      await new FsAdapter(dir()).save(make('Flach'));
      expect(await readdir(dir())).toEqual(['Flach.md']);
    });
  });
});

describe("type migration", () => {
  const OLD = "---\nid: t-1\ntitle: A\nstatus: waiting\nvault: v\ncategory: X\nupdated: 2026-01-01T00:00:00\ntags: [task, work]\nowner: me\n---\n\nNote\n";
  const NEW = OLD.replace("id: t-1", "type: task\nid: t-1").replace("[task, work]", "[work]");
  const at = (...p: string[]) => join(root, ...p);
  const text = (...p: string[]) => readFile(at(...p), "utf8");
  const put = async (content: string, ...p: string[]) => {
    await mkdir(at(...p.slice(0, -1)), { recursive: true });
    await writeFile(at(...p), content);
  };
  afterEach(() => vi.restoreAllMocks());

  const setup = () => {
    const errors: unknown[] = [];
    const source = (kind: Source["kind"], vault: string, dir: string, byStatus: boolean): Source => ({ id: `${kind}:${vault}`, kind, vault, adapter: new FsAdapter(at(dir), byStatus) });
    const local = source("local", "v", "Items", true);
    const outbox = source("outbox", "v", "Outbox", false);
    const external = source("external", "w", "Ext", true);
    const store = new TaskStore(
      { thisVault: () => "v", vaultNames: () => ["v", "w"], sources: () => [local, outbox, external], route: (vault) => (vault === "v" ? local : vault === "w" ? external : outbox) },
      (e) => errors.push(e),
    );
    const load = async () => {
      await store.load();
      await store.whenIdle();
    };
    return { store, errors, load, local };
  };

  it("migrates every source once and writes nothing on the next load", async () => {
    const other = (id: string, vault: string, s = OLD) => s.replace("t-1", id).replace("vault: v", `vault: ${vault}`);
    await put(OLD, "Items", "Open", "A.md");
    await put(OLD, "Items", "Open", "A copy.md"); // same id, e.g. a sync conflict
    await put(other("t-2", "z"), "Outbox", "B.md");
    await put(other("t-3", "w"), "Ext", "C.md"); // old layout: moved and migrated
    const { store, errors, load } = setup();
    await load();
    const migrated = async () => [await text("Items", "Open", "A.md"), await text("Items", "Open", "A copy.md"), await text("Outbox", "B.md"), await text("Ext", "Open", "C.md")];
    expect(await migrated()).toEqual([NEW, NEW, other("t-2", "z", NEW), other("t-3", "w", NEW)]);
    expect(store.get("t-1")?.tags).toEqual(["work"]);

    const write = vi.spyOn(promises, "writeFile");
    const rename = vi.spyOn(promises, "rename");
    await load();
    expect(write).not.toHaveBeenCalled();
    expect(rename).not.toHaveBeenCalled();
    expect(errors).toEqual([]);
  });

  describe("former status On Hold", () => {
    const HOLD = NEW.replace("status: waiting", "status: on-hold\ntargetDate: 2026-12-02");
    const OPEN = HOLD.replace("on-hold", "open");
    const as = (id: string, content: string) => content.replace("t-1", id);

    it("moves the files to Open as open, without overwriting, and is stable afterwards", async () => {
      await put(as("t-1", HOLD), "Ext", "On Hold", "A.md");
      await put(as("t-2", HOLD), "Ext", "On Hold", "Same.md");
      await put(as("t-3", OPEN), "Ext", "Open", "same.md");
      await put(as("t-4", HOLD), "Ext", "Open", "D.md"); // sits in Open already
      await put(as("t-5", HOLD), "Outbox", "E.md");
      const { store, errors, load } = setup();
      await load();
      for (const id of ["t-1", "t-2", "t-3", "t-4", "t-5"]) expect(store.get(id)).toMatchObject({ status: "open", targetDate: "2026-12-02", notes: "Note" });
      expect(await readdir(at("Ext", "On Hold"))).toEqual([]);
      expect((await readdir(at("Ext", "Open"))).sort()).toEqual(["A.md", "D.md", "Same-2.md", "same.md"]);
      expect(await text("Ext", "Open", "A.md")).toBe(OPEN);
      expect(await text("Ext", "Open", "Same-2.md")).toBe(as("t-2", OPEN));
      expect(await text("Ext", "Open", "same.md")).toBe(as("t-3", OPEN));
      expect(await text("Ext", "Open", "D.md")).toBe(as("t-4", OPEN));

      const write = vi.spyOn(promises, "writeFile");
      const rename = vi.spyOn(promises, "rename");
      await load();
      expect(write).not.toHaveBeenCalled();
      expect(rename).not.toHaveBeenCalled();
      expect(errors).toEqual([]);
      vi.restoreAllMocks();

      await put(as("t-6", HOLD), "Ext", "On Hold", "Late.md"); // e.g. synced from an older version
      await load();
      expect(await text("Ext", "Open", "Late.md")).toBe(as("t-6", OPEN));
    });

    it("moves a stale copy of a task too, while the current file stays the one in use", async () => {
      await put(HOLD, "Ext", "On Hold", "A.md");
      await put(OPEN.replace("status: open", "status: done"), "Ext", "Done", "A.md");
      const { store, load } = setup();
      await load();
      expect(await readdir(at("Ext", "Open"))).toEqual(["A.md"]);
      expect(store.get("t-1")?.status).toBe("done");
      await load();
      expect(store.get("t-1")?.status).toBe("done");
      store.update("t-1", { title: "B" });
      await store.whenIdle();
      expect(await text("Ext", "Done", "A.md")).toContain("title: B");
      expect(await text("Ext", "Open", "A.md")).toBe(OPEN);
    });

    it("keeps the task usable when the move fails, and its name taken", async () => {
      await put(HOLD, "Items", "On Hold", "A.md");
      const adapter = new FsAdapter(at("Items"), true);
      vi.spyOn(promises, "rename").mockRejectedValueOnce(new Error("locked"));
      const [task] = await adapter.loadAll();
      expect(task).toMatchObject({ id: "t-1", status: "open" });
      await adapter.save(make("a"));
      expect(await readdir(at("Items", "Open"))).toEqual(["a-2.md"]);
      await adapter.save({ ...task, status: "done" });
      expect(await readdir(at("Items", "On Hold"))).toEqual([]);
      expect(await text("Items", "Done", "A.md")).toContain("status: done");
    });

    it("restores a deleted one as open into Open", async () => {
      await put(HOLD, "Items", "Deleted", "A.md");
      const { store, load, local } = setup();
      await load();
      expect((await store.deleted()).find((d) => d.source === local)?.task.status).toBe("open");
      await store.restore(local, "t-1");
      await store.whenIdle();
      expect(store.get("t-1")?.status).toBe("open");
      expect(await text("Items", "Open", "A.md")).toBe(OPEN);
    });
  });

  it("does not bring back an outbox file that was just delivered", async () => {
    await put(OLD.replace("vault: v", "vault: w"), "Outbox", "A.md");
    const { load } = setup();
    await load();
    expect(await readdir(at("Outbox"))).toEqual([]);
    expect(await text("Ext", "Open", "t-1.md")).toContain("type: task\nid: t-1");
  });

  it("leaves files of another type alone, also in the old layout", async () => {
    const note = OLD.replace("id: t-1", "id: t-1\ntype: note");
    await put(note, "Items", "Note.md");
    const { store, load } = setup();
    await load();
    expect(store.all()).toEqual([]);
    expect(await text("Items", "Note.md")).toBe(note);
  });

  it("does not save, move or delete a file whose type changed after loading", async () => {
    await put(NEW, "Items", "Open", "A.md");
    const { store, errors, load, local } = setup();
    await load();
    const note = NEW.replace("type: task", "type: note");
    await put(note, "Items", "Open", "A.md");
    store.update("t-1", { status: "done" });
    store.remove("t-1");
    await store.whenIdle();
    await expect(local.adapter.remove("t-1")).rejects.toThrow(/no longer a task/);
    expect(errors).toHaveLength(2);
    expect(await text("Items", "Open", "A.md")).toBe(note);
  });

  it("reports a failed write and keeps the task", async () => {
    await put(OLD, "Items", "Open", "A.md");
    await mkdir(at("Items", "Open", ".A.md.tmp")); // blocks the temp file
    const { store, errors, load } = setup();
    await load();
    expect(errors).toHaveLength(1);
    expect(store.get("t-1")?.title).toBe("A");
    expect(await text("Items", "Open", "A.md")).toBe(OLD);
  });

  it("keeps an edit made after loading, and one made while writing", async () => {
    await put(OLD, "Items", "A.md");
    const adapter = new FsAdapter(at("Items"));
    await adapter.loadAll();
    await put(OLD.replace("Note", "Newer"), "Items", "A.md");
    await adapter.migrate(() => {});
    expect(await text("Items", "A.md")).toBe(NEW.replace("Note", "Newer"));

    await put(OLD, "Items", "A.md");
    await adapter.loadAll();
    const write = promises.writeFile;
    vi.spyOn(promises, "writeFile").mockImplementationOnce(async (...args) => {
      await write(...args);
      await write(at("Items", "A.md"), OLD.replace("Note", "Newest"));
    });
    await adapter.migrate(() => {});
    expect(await text("Items", "A.md")).toBe(OLD.replace("Note", "Newest")); // migrated on the next load
    expect(await readdir(at("Items"))).toEqual(["A.md"]);
  });
});
