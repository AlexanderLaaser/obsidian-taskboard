import { describe, expect, it } from "vitest";
import { buildHome, byPriority, parseQuickAdd } from "./home";
import { createTask, type Task } from "./task";

const make = (title: string, over: Partial<Task> = {}): Task => ({ ...createTask({ title, vault: "v", order: 1000 }), ...over });

describe("byPriority", () => {
  it("puts timed tasks first by time, then untimed by priority", () => {
    const list = [
      make("high untimed", { priority: "high" }),
      make("15 medium", { priority: "medium", targetTime: "15:00" }),
      make("14 low", { priority: "low", targetTime: "14:00" }),
      make("low untimed", { priority: "low" }),
    ].sort(byPriority);
    expect(list.map((t) => t.title)).toEqual(["14 low", "15 medium", "high untimed", "low untimed"]);
  });
});

describe("buildHome", () => {
  const today = "2026-12-02";
  const tomorrow = "2026-12-03";

  it("sorts today by priority and separates done and overdue tasks", () => {
    const tasks = [
      make("low", { targetDate: today, priority: "low" }),
      make("high", { targetDate: today, priority: "high" }),
      make("done", { targetDate: today, status: "done" }),
      make("late", { targetDate: "2026-12-01" }),
      make("late but done", { targetDate: "2026-12-01", status: "done" }),
    ];
    const home = buildHome(tasks, today, tomorrow);
    expect(home.today.map((t) => t.title)).toEqual(["high", "low"]);
    expect(home.doneToday.map((t) => t.title)).toEqual(["done"]);
    expect(home.overdue.map((t) => t.title)).toEqual(["late"]);
  });

  it("shows the three most recently due overdue tasks and keeps the full list", () => {
    const tasks = [
      make("d1", { targetDate: "2026-11-28" }),
      make("d2", { targetDate: "2026-11-29" }),
      make("d3", { targetDate: "2026-11-30" }),
      make("d4", { targetDate: "2026-12-01" }),
      make("d5", { targetDate: "2026-11-20" }),
    ];
    const home = buildHome(tasks, today, tomorrow);
    expect(home.overdue.map((t) => t.title)).toEqual(["d4", "d3", "d2"]);
    expect(home.overdueAll).toHaveLength(5);
  });

  it("lists in-progress tasks planned elsewhere, but not those already shown", () => {
    const tasks = [
      make("later", { status: "in-progress", targetDate: "2026-12-09" }),
      make("no date", { status: "in-progress" }),
      make("today", { status: "in-progress", targetDate: today }),
      make("overdue", { status: "in-progress", targetDate: "2026-11-30" }),
    ];
    expect(buildHome(tasks, today, tomorrow).alsoInProgress.map((t) => t.title).sort()).toEqual(["later", "no date"]);
  });

  it("suggests the most important backlog tasks, newest first within a priority", () => {
    const tasks = [
      make("old medium", { created: "2026-11-01T10:00:00" }),
      make("new medium", { created: "2026-11-20T10:00:00" }),
      make("high", { priority: "high", created: "2026-10-01T10:00:00" }),
      make("planned", { targetDate: tomorrow }),
    ];
    expect(buildHome(tasks, today, tomorrow, 2).suggestions.map((t) => t.title)).toEqual(["high", "new medium"]);
  });
});

describe("buildHome duplicates", () => {
  it("does not suggest an undated in-progress task that is already listed as in progress", () => {
    const home = buildHome([make("running", { status: "in-progress" }), make("idle")], "2026-12-02", "2026-12-03");
    expect(home.alsoInProgress.map((t) => t.title)).toEqual(["running"]);
    expect(home.suggestions.map((t) => t.title)).toEqual(["idle"]);
  });
});

describe("parseQuickAdd", () => {
  it("extracts category and priority shorthand", () => {
    expect(parseQuickAdd("Call Anna #Work !high")).toEqual({ title: "Call Anna", category: "Work", priority: "high" });
    expect(parseQuickAdd("  !3 Pay rent  ")).toEqual({ title: "Pay rent", category: "", priority: "low" });
  });

  it("leaves plain titles alone", () => {
    expect(parseQuickAdd("Buy milk")).toEqual({ title: "Buy milk", category: "", priority: undefined });
  });
});
