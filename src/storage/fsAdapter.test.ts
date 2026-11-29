import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTask, parseTask } from "../model/task";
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
});
