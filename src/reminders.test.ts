import { describe, expect, it } from "vitest";
import type { Task } from "./model/task";
import { dueReminders, pruneKeys, reminderKey, reminderMessage } from "./reminders";

const task = (o: Partial<Task> = {}): Task =>
  ({ id: "a", title: "Standup", status: "open", targetDate: "2026-12-01", targetTime: "14:30", ...o }) as Task;
const at = (s: string) => new Date(s);

describe("dueReminders", () => {
  it("fires inside the lead window only", () => {
    expect(dueReminders([task()], at("2026-12-01T14:14:00"), 15, new Set())).toHaveLength(0);
    expect(dueReminders([task()], at("2026-12-01T14:15:00"), 15, new Set())).toHaveLength(1);
    expect(dueReminders([task()], at("2026-12-01T14:29:59"), 15, new Set())).toHaveLength(1);
    expect(dueReminders([task()], at("2026-12-01T14:30:00"), 15, new Set())).toHaveLength(0);
  });

  it("skips done tasks, tasks without time or date, and fired keys", () => {
    const now = at("2026-12-01T14:20:00");
    expect(dueReminders([task({ status: "done" })], now, 15, new Set())).toHaveLength(0);
    expect(dueReminders([task({ targetTime: "" })], now, 15, new Set())).toHaveLength(0);
    expect(dueReminders([task({ targetDate: "" })], now, 15, new Set())).toHaveLength(0);
    expect(dueReminders([task()], now, 15, new Set([reminderKey(task())]))).toHaveLength(0);
  });

  it("treats a changed time as a new reminder", () => {
    const fired = new Set([reminderKey(task())]);
    expect(dueReminders([task({ targetTime: "14:40" })], at("2026-12-01T14:30:00"), 15, fired)).toHaveLength(1);
  });

  it("fires at the time itself when lead is 0", () => {
    expect(dueReminders([task()], at("2026-12-01T14:29:00"), 0, new Set())).toHaveLength(0);
    expect(dueReminders([task()], at("2026-12-01T14:30:10"), 0, new Set())).toHaveLength(1);
    expect(dueReminders([task()], at("2026-12-01T14:31:00"), 0, new Set())).toHaveLength(0);
  });
});

describe("reminderMessage / pruneKeys", () => {
  it("formats the message", () => {
    expect(reminderMessage(task(), at("2026-12-01T14:15:00"))).toBe("Standup starts at 14:30 (in 15 min)");
    expect(reminderMessage(task(), at("2026-12-01T14:30:00"))).toBe("Standup starts at 14:30 (now)");
  });

  it("prunes keys older than two days", () => {
    const keys = [reminderKey(task({ targetDate: "2026-11-28" })), reminderKey(task({ targetDate: "2026-11-30" }))];
    expect(pruneKeys(keys, at("2026-12-01T12:00:00"))).toEqual([keys[1]]);
  });

  it("fires for the start of a range, not for its end", () => {
    const trip = task({ targetEndDate: "2026-12-03", targetEndTime: "14:30" });
    expect(dueReminders([trip], at("2026-12-01T14:20:00"), 15, new Set())).toHaveLength(1);
    expect(dueReminders([trip], at("2026-12-03T14:20:00"), 15, new Set())).toHaveLength(0);
  });
});
