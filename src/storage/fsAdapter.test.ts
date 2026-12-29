import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTask, parseTask, serializeTask } from "../model/task";
import { FsAdapter } from "./fsAdapter";

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "tb-fs-"));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const make = (title: string) => createTask({ title, vault: "glueckkanja", order: 1000 });

describe("FsAdapter", () => {
  it("returns an empty list for a missing folder", async () => {
    expect(await new FsAdapter(join(root, "nope")).loadAll()).toEqual([]);
  });

  it("numbers files whose titles collide, ignoring case", async () => {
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

  it("does not clash on equal titles", async () => {
    const adapter = new FsAdapter(root);
    await adapter.save(make("Gleich"));
    await adapter.save(make("Gleich"));
    expect(await readdir(root)).toHaveLength(2);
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
      const task = { ...make("Alt"), status: "on-hold" as const, notes: "Notiz", extra: ["custom: 1"] };
      await adapter.save(task);
      const text = await readFile(tasks("Items", "On Hold", "Alt.md"), "utf8");
      await adapter.delete(task.id);
      expect(await readFile(tasks("Items", "Deleted", "Alt.md"), "utf8")).toBe(text);
      expect(await new FsAdapter(tasks("Items"), true).loadAll()).toEqual([]);
      expect(await readdir(tasks("Items", "Deleted"))).toEqual(["Alt.md"]); // loading left it there
      const fresh = new FsAdapter(tasks("Items"), true);
      expect((await fresh.loadDeleted()).map((t) => t.id)).toEqual([task.id]);
      await fresh.restore(task.id);
      expect(await readFile(tasks("Items", "On Hold", "Alt.md"), "utf8")).toBe(text);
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
      const task = { ...make('Falsch'), status: 'on-hold' as const };
      await mkdir(join(dir(), 'Open'), { recursive: true });
      await writeFile(join(dir(), 'Open', 'Falsch.md'), serializeTask(task));
      const adapter = new FsAdapter(dir(), true);
      expect(await adapter.loadAll()).toHaveLength(1);
      await adapter.save(task);
      expect(await readdir(join(dir(), 'On Hold'))).toEqual(['Falsch.md']);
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
      const a = make('Dup');
      const b = make('Dup');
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
