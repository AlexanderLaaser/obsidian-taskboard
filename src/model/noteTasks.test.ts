import { describe, expect, it } from "vitest";
import { applyToLine, parseNoteLine, readNoteLine } from "./noteTasks";

describe("readNoteLine", () => {
  it("reads status, priority, date and a clean title", () => {
    expect(readNoteLine("- [ ] Call Anna ⏫ 📅 2026-12-01")).toEqual({ status: "open", priority: "high", date: "2026-12-01", title: "Call Anna" });
    expect(readNoteLine("  * [/] Write report 🔽")).toEqual({ status: "in-progress", priority: "low", date: "", title: "Write report" });
    expect(readNoteLine("1. [>] Wait for reply !high")).toMatchObject({ status: "on-hold", priority: "high", title: "Wait for reply" });
  });

  it("defaults to medium, uses ⏳ as fallback date and ignores completed or unknown marks", () => {
    expect(readNoteLine("- [ ] Plain")).toMatchObject({ priority: "medium", date: "" });
    expect(readNoteLine("- [ ] Later ⏳ 2026-12-05 ➕ 2026-11-01")).toMatchObject({ date: "2026-12-05", title: "Later" });
    expect(readNoteLine("- [-] cancelled")).toBeNull();
    expect(readNoteLine("- not a task")).toBeNull();
  });

  it("reports done tasks as done", () => {
    expect(readNoteLine("- [x] Finished ✅ 2026-11-30")).toMatchObject({ status: "done", title: "Finished" });
  });
});

describe("parseNoteLine", () => {
  it("rejects lines without a checkbox", () => {
    expect(parseNoteLine("- [ ]no space")).toBeNull();
    expect(parseNoteLine("[ ] no bullet")).toBeNull();
  });
});

describe("applyToLine", () => {
  const same = { status: "open", priority: "medium", date: "" } as const;

  it("leaves a line unchanged when nothing differs", () => {
    const line = "- [ ] Call Anna #work 🔁 every week";
    expect(applyToLine(line, same)).toBe(line);
  });

  it("changes the status mark only", () => {
    expect(applyToLine("- [ ] Call Anna ⏫", { ...same, priority: "high", status: "in-progress" })).toBe("- [/] Call Anna ⏫");
    expect(applyToLine("- [/] Call Anna", { ...same, status: "done" })).toBe("- [x] Call Anna");
    expect(applyToLine("- [x] Call Anna", { ...same, status: "on-hold" })).toBe("- [>] Call Anna");
  });

  it("replaces, adds and removes the priority", () => {
    expect(applyToLine("- [ ] A ⏫", { ...same, priority: "low" })).toBe("- [ ] A 🔽");
    expect(applyToLine("- [ ] A", { ...same, priority: "high" })).toBe("- [ ] A ⏫");
    expect(applyToLine("- [ ] A ⏫", { ...same, priority: "medium" })).toBe("- [ ] A");
    expect(applyToLine("- [ ] A !low", { ...same, priority: "high" })).toBe("- [ ] A !high");
  });

  it("sets, changes and clears the date", () => {
    expect(applyToLine("- [ ] A", { ...same, date: "2026-12-03" })).toBe("- [ ] A 📅 2026-12-03");
    expect(applyToLine("- [ ] A 📅 2026-12-01 #x", { ...same, date: "2026-12-03" })).toBe("- [ ] A 📅 2026-12-03 #x");
    expect(applyToLine("- [ ] A 📅 2026-12-01", same)).toBe("- [ ] A");
  });
});
