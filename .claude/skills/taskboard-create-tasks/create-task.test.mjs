import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseTask, serializeTask } from "../../../src/model/task";
import { createTaskFile } from "./create-task.mjs";

const root = () => mkdtempSync(join(tmpdir(), "tb-skill-"));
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

  it("routes tasks for another vault to the outbox", () => {
    const r = root();
    const p = createTaskFile({ root: r, title: "Elsewhere", vault: "private", ownVault: "work" });
    expect(p).toBe(join(r, "Tasks/Outbox/Elsewhere.md"));
    expect(parseTask(read(p)).vault).toBe("private");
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
