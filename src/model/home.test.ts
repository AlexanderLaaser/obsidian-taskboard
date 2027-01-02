import { describe, expect, it } from "vitest";
import { buildHome, byPriority, emptyTexts, isOverdue } from "./home";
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

it("blames the filter for an empty Today or Done today only when neither has a matching task", () => {
  expect(emptyTexts(true, 0)).toEqual({ today: "No tasks match the filter.", done: "No tasks match the filter." });
  expect(emptyTexts(true, 1)).toEqual({ today: "All done for today. Nice work!", done: "Nothing done yet today." });
  expect(emptyTexts(false, 1)).toEqual(emptyTexts(true, 1));
  expect(emptyTexts(false, 0)).toEqual({ today: expect.stringContaining("Nothing planned for today."), done: "Nothing done yet today." });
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

  it("counts a task as overdue until it is done", () => {
    const overdue = (over: Partial<Task>) => isOverdue(make("t", over), today);
    expect(overdue({ targetDate: "2026-12-01" })).toBe(true);
    expect(overdue({ targetDate: "2026-12-01", status: "in-progress" })).toBe(true);
    expect(overdue({ targetDate: "2026-12-01", status: "done" })).toBe(false);
    expect(overdue({ targetDate: today })).toBe(false);
    expect(overdue({ targetDate: "" })).toBe(false);
  });

  it("covers ranges: today and tomorrow while they run, overdue only after the end, also when done", () => {
    const trip = (title: string, targetDate: string, targetEndDate: string, over: Partial<Task> = {}) => make(title, { targetDate, targetEndDate, ...over });
    const home = buildHome(
      [
        trip("runs", "2026-11-30", "2026-12-04"),
        trip("ends today", "2026-12-01", today, { targetTime: "15:00", targetEndTime: "08:00" }),
        make("nine", { targetDate: today, targetTime: "09:00" }),
        trip("done", "2026-12-01", tomorrow, { status: "done" }),
        trip("ended long ago", "2026-11-25", "2026-11-28"),
        trip("ended yesterday", "2026-11-20", "2026-12-01"),
        trip("bad end", "2026-11-29", "2026-11-01"),
      ],
      today,
      tomorrow,
    );
    const titles = (list: Task[]) => list.map((t) => t.title);
    expect(titles(home.today)).toEqual(["ends today", "nine", "runs"]);
    expect(titles(home.doneToday)).toEqual(["done"]);
    expect(titles(home.tomorrow).sort()).toEqual(["done", "runs"]);
    expect(titles(home.overdueAll)).toEqual(["ended yesterday", "bad end", "ended long ago"]);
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
