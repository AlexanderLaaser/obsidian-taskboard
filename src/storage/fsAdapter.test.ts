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
