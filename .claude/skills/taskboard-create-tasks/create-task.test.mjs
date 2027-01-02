import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { rmSync, readdirSync, mkdirSync, mkdtempSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createTask, parseTask, serializeTask } from "../../../src/model/task";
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
    const p = createTaskFile({ root: r, title: "Write: report #1", status: "in-progress", priority: "high", project: "Work", date: "2026-12-02", time: "9:05", notes: "Line 1\n\nLine 2", ownVault: "work" });
    expect(dirname(p)).toBe(join(r, "Tasks/Items/In Progress"));
    const text = read(p);
    const t = parseTask(text);
    expect(t).toMatchObject({ title: "Write: report #1", status: "in-progress", priority: "high", vault: "work", project: "Work", targetDate: "2026-12-02", targetTime: "09:05", order: 1000, notes: "Line 1\n\nLine 2", tags: [] });
    expect(text.startsWith("---\ntype: task\nid: t-")).toBe(true);
    expect(text).not.toContain("tags");
    expect(t.id).toMatch(/^t-\d{8}-[0-9a-f]{4}$/);
    expect(basename(p)).toBe(`${t.id}.md`);
    expect(serializeTask(t)).toBe(text);
    // The same aliases as a task created in the plugin.
    expect(t.extra).toEqual(createTask({ title: t.title, vault: "work", order: 1000 }).extra);
  });

  it("writes --project as one property, unchanged in case, and no longer knows --related", () => {
    const script = fileURLToPath(new URL("./create-task.mjs", import.meta.url));
    const p = execFileSync(process.execPath, [script, "--location", root(), "--title", "Rel", "--project", "[[customer Plan, B]]"], { encoding: "utf8" }).trim();
    const text = read(p);
    expect(text).toContain('\nproject: "[[customer Plan, B]]"\n');
    expect(parseTask(text).project).toBe("[[customer Plan, B]]");
    expect(serializeTask(parseTask(text))).toBe(text);
    expect(() => execFileSync(process.execPath, [script, "--title", "Rel", "--related", "x"], { stdio: "pipe" })).toThrow(/unknown argument: --related/);
  });

  it("handles minimal tasks, equal titles and appends order", () => {
    const r = root();
    const a = createTaskFile({ root: r, title: "Same" });
    const b = createTaskFile({ root: r, title: "same", status: "done" });
    const c = createTaskFile({ root: r, title: "Same" });
    for (const p of [a, b, c]) expect(basename(p)).toBe(`${parseTask(read(p)).id}.md`);
    expect(new Set([a, b, c].map((p) => basename(p))).size).toBe(3);
    expect(readdirSync(join(r, "Tasks/Items/Open"))).toHaveLength(2);
    expect(parseTask(read(c)).order).toBe(parseTask(read(a)).order + 1000);
    for (const p of [a, b, c]) expect(serializeTask(parseTask(read(p)))).toBe(read(p));
  });

  it("takes a fresh id when it is in use, as a file name or in an older file, deleted ones included", () => {
    const r = root();
    const now = new Date(2026, 11, 30);
    mkdirSync(join(r, "Tasks/Items/Deleted/Outbox"), { recursive: true });
    writeFileSync(join(r, "Tasks/Items/Deleted/t-20261230-8000.md"), "");
    writeFileSync(join(r, "Tasks/Items/Deleted/Outbox/Sent.md"), "---\nid: t-20261230-4000\n---\n");
    const random = vi.spyOn(Math, "random").mockReturnValueOnce(0.5).mockReturnValueOnce(0.25).mockReturnValueOnce(0.125);
    const p = createTaskFile({ root: r, title: "Same", now });
    random.mockRestore();
    expect(p).toBe(join(r, "Tasks/Items/Open/t-20261230-2000.md"));
    expect(parseTask(read(p)).id).toBe("t-20261230-2000");
  });

  it("has no status on-hold, but still avoids ids in its former folder", () => {
    const r = root();
    expect(() => createTaskFile({ root: r, title: "x", status: "on-hold" })).toThrow(/must be one of open, in-progress, done/);
    mkdirSync(join(r, "Tasks/Items/On Hold"), { recursive: true });
    writeFileSync(join(r, "Tasks/Items/On Hold/t-20261230-8000.md"), "");
    const random = vi.spyOn(Math, "random").mockReturnValueOnce(0.5).mockReturnValueOnce(0.25);
    const p = createTaskFile({ root: r, title: "Same", now: new Date(2026, 11, 30) });
    random.mockRestore();
    expect(basename(p)).toBe("t-20261230-4000.md");
  });

  it("routes tasks for another vault to the outbox", () => {
    const r = root();
    const p = createTaskFile({ root: r, title: "Elsewhere", vault: "private", ownVault: "work" });
    expect(dirname(p)).toBe(join(r, "Tasks/Outbox"));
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
    expect(dirname(p)).toBe(join(sub, "Tasks/Items/Open"));
    expect(parseTask(read(p)).vault).toBe("myvault");
  });

  it("reads the Task location from the plugin settings when given the vault folder", () => {
    const r = root();
    rmSync(join(r, "Tasks"), { recursive: true });
    mkdirSync(join(r, "raw/user/Tasks"), { recursive: true });
    mkdirSync(join(r, ".obsidian/plugins/taskboard"), { recursive: true });
    writeFileSync(join(r, ".obsidian/plugins/taskboard/data.json"), JSON.stringify({ taskFolder: "raw/user" }));
    const p = createTaskFile({ location: r, title: "From settings" });
    expect(dirname(p)).toBe(join(r, "raw/user/Tasks/Items/Open"));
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
