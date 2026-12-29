import { rmSync, mkdirSync, mkdtempSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseTask, serializeTask } from "../../../src/model/task";
import { createTaskFile, resolveLocation } from "./create-task.mjs";

/** A vault folder called "myvault" with .obsidian and an empty Tasks folder; returns the Task location (= vault root). */
const root = () => {
  const dir = join(mkdtempSync(join(tmpdir(), "tb-skill-")), "myvault");
  mkdirSync(join(dir, ".obsidian"), { recursive: true });
  mkdirSync(join(dir, "Tasks"), { recursive: true });
  return dir;
};
const read = (p) => readFileSync(p, "utf8");

describe("create-task.mjs", () => {
  it("writes a task that parses and roundtrips byte for byte", () => {
    const r = root();
    const p = createTaskFile({ root: r, title: "Write: report #1", status: "in-progress", priority: "high", category: "Work", date: "2026-12-02", time: "9:05", notes: "Line 1\n\nLine 2", ownVault: "work" });
    expect(p).toBe(join(r, "Tasks/Items/In Progress/Write report 1.md"));
    const text = read(p);
    const t = parseTask(text);
    expect(t).toMatchObject({ title: "Write: report #1", status: "in-progress", priority: "high", vault: "work", category: "Work", targetDate: "2026-12-02", targetTime: "09:05", order: 1000, notes: "Line 1\n\nLine 2", tags: ["task"] });
    expect(t.id).toMatch(/^t-\d{8}-[0-9a-f]{4}$/);
    expect(serializeTask(t)).toBe(text);
  });

  it("capitalises the category", () => {
    const p = createTaskFile({ location: root(), title: "Cat", category: "customer work" });
    expect(parseTask(read(p)).category).toBe("Customer work");
  });

  it("handles minimal tasks, collisions and appends order", () => {
    const r = root();
    const a = createTaskFile({ root: r, title: "Same" });
    const b = createTaskFile({ root: r, title: "same", status: "done" });
    const c = createTaskFile({ root: r, title: "Same" });
    expect(b.endsWith("Done/same-2.md")).toBe(true);
    expect(c.endsWith("Open/Same-3.md")).toBe(true);
    expect(parseTask(read(c)).order).toBe(parseTask(read(a)).order + 1000);
    for (const p of [a, b, c]) expect(serializeTask(parseTask(read(p)))).toBe(read(p));
  });

  it("never reuses the name of a deleted task", () => {
    const r = root();
    mkdirSync(join(r, "Tasks/Items/Deleted/Outbox"), { recursive: true });
    writeFileSync(join(r, "Tasks/Items/Deleted/Same.md"), "");
    writeFileSync(join(r, "Tasks/Items/Deleted/Outbox/Sent.md"), "");
    expect(createTaskFile({ root: r, title: "Same" })).toBe(join(r, "Tasks/Items/Open/Same-2.md"));
    expect(createTaskFile({ root: r, title: "Sent" })).toBe(join(r, "Tasks/Items/Open/Sent-2.md"));
  });

  it("routes tasks for another vault to the outbox", () => {
    const r = root();
    const p = createTaskFile({ root: r, title: "Elsewhere", vault: "private", ownVault: "work" });
    expect(p).toBe(join(r, "Tasks/Outbox/Elsewhere.md"));
    expect(parseTask(read(p)).vault).toBe("private");
  });

  it("derives the vault name from the plugin setting or the vault folder", () => {
    const r = root();
    expect(parseTask(read(createTaskFile({ location: r, title: "A" }))).vault).toBe("myvault");
    mkdirSync(join(r, ".obsidian/plugins/taskboard"), { recursive: true });
    writeFileSync(join(r, ".obsidian/plugins/taskboard/data.json"), JSON.stringify({ vaultName: "work" }));
    expect(parseTask(read(createTaskFile({ location: r, title: "B" }))).vault).toBe("work");
  });

  it("finds the vault when the task location is a subfolder", () => {
    const r = root();
    const sub = join(r, "raw/user");
    mkdirSync(join(sub, "Tasks"), { recursive: true });
    const p = createTaskFile({ location: sub, title: "Nested" });
    expect(p).toBe(join(sub, "Tasks/Items/Open/Nested.md"));
    expect(parseTask(read(p)).vault).toBe("myvault");
  });

  it("reads the Task location from the plugin settings when given the vault folder", () => {
    const r = root();
    rmSync(join(r, "Tasks"), { recursive: true });
    mkdirSync(join(r, "raw/user/Tasks"), { recursive: true });
    mkdirSync(join(r, ".obsidian/plugins/taskboard"), { recursive: true });
    writeFileSync(join(r, ".obsidian/plugins/taskboard/data.json"), JSON.stringify({ taskFolder: "raw/user" }));
    const p = createTaskFile({ location: r, title: "From settings" });
    expect(p).toBe(join(r, "raw/user/Tasks/Items/Open/From settings.md"));
    expect(resolveLocation(join(r, "raw"))).toBe(join(r, "raw/user"));
  });

  it("refuses a location without a Tasks folder", () => {
    const r = root();
    rmSync(join(r, "Tasks"), { recursive: true });
    expect(() => createTaskFile({ location: r, title: "x" })).toThrow(/no Tasks folder/);
  });

  it("validates input and never escapes the root", () => {
    const r = root();
    expect(() => createTaskFile({ root: r, title: "x", date: "2026-02-30" })).toThrow();
    expect(() => createTaskFile({ root: r, title: "x", time: "24:00" })).toThrow();
    expect(() => createTaskFile({ root: r, title: "x", status: "bad" })).toThrow();
    expect(() => createTaskFile({ root: r, title: "x", priority: "urgent" })).toThrow();
    expect(() => createTaskFile({ root: join(r, "missing"), title: "x" })).toThrow();
    const p = createTaskFile({ root: r, title: "../../evil" });
    expect(p.startsWith(join(r, "Tasks/Items/Open/"))).toBe(true);
    expect(existsSync(p)).toBe(true);
  });
});
