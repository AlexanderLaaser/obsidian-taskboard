import { describe, expect, it } from "vitest";
import { searchTasks } from "./search";
import { createTask, type Task } from "./task";

const make = (title: string, over: Partial<Task> = {}): Task => ({ ...createTask({ title, vault: "v", order: 1000 }), updated: "2026-12-01T10:00:00", ...over });
const titles = (tasks: Task[], query: string, withRelated = true) => searchTasks(tasks, query, withRelated).map((t) => t.title);

describe("searchTasks", () => {
  it("matches title, Related and notes, ignoring case", () => {
    const tasks = [make("Write OFFER"), make("a", { related: ["[[Projects/Offer 2026|Big offer]]"] }), make("b", { notes: "see\nthe Offer" }), make("other")];
    expect(titles(tasks, "oFFer").sort()).toEqual(["Write OFFER", "a", "b"]);
  });

  it("needs every word, in any order and across the fields", () => {
    const tasks = [make("Call Anna", { related: ["Client"], notes: "about the invoice" }), make("Call Ben", { related: ["Client"] })];
    expect(titles(tasks, "  invoice client  call ")).toEqual(["Call Anna"]);
    expect(titles(tasks, "call missing")).toEqual([]);
  });

  it("ranks title matches first, even done ones, then not-done before done", () => {
    const tasks = [
      make("notes only", { notes: "report" }),
      make("related only, done", { related: ["Report"], status: "done" }),
      make("Report done", { status: "done" }),
      make("Report open"),
    ];
    expect(titles(tasks, "report")).toEqual(["Report open", "Report done", "notes only", "related only, done"]);
  });

  it("ignores Related when the feature is off", () => {
    expect(titles([make("a", { related: ["Client"] })], "client", false)).toEqual([]);
  });

  it("lists all tasks for an empty query, not-done first, latest change first", () => {
    const tasks = [make("done", { status: "done", updated: "2026-12-09T10:00:00" }), make("old"), make("new", { status: "in-progress", updated: "2026-12-05T10:00:00" })];
    expect(titles(tasks, " ")).toEqual(["new", "old", "done"]);
  });
});
