import { describe, expect, it } from "vitest";
import { addDays, addMonths, isoWeek, monthGrid, parseKey, startOfWeek, toKey, weekDays, formatGerman } from "./dates";

describe("dates", () => {
  it("formats German", () => {
    expect(formatGerman("2026-12-24")).toBe("24.12.2026");
  });

  it("round-trips keys as local dates", () => {
    expect(toKey(parseKey("2026-11-29"))).toBe("2026-11-29");
  });

  it("starts the week on Monday, also for Sundays", () => {
    expect(toKey(startOfWeek(parseKey("2026-11-25")))).toBe("2026-11-23"); // Wed
    expect(toKey(startOfWeek(parseKey("2026-11-29")))).toBe("2026-11-23"); // Sun
    expect(toKey(startOfWeek(parseKey("2026-11-30")))).toBe("2026-11-30"); // Mon
  });

  it("returns Monday to Sunday", () => {
    const days = weekDays(parseKey("2026-11-29")).map(toKey);
    expect(days[0]).toBe("2026-11-23");
    expect(days[6]).toBe("2026-11-29");
    expect(days).toHaveLength(7);
  });

  it("builds a month grid with neighbouring days", () => {
    const grid = monthGrid(parseKey("2026-11-15"));
    expect(grid).toHaveLength(6);
    expect(toKey(grid[0][0])).toBe("2026-10-26");
    expect(toKey(grid[5][0])).toBe("2026-11-30");
    expect(monthGrid(parseKey("2026-02-10"))).toHaveLength(5); // 1 Feb 2026 is a Sunday: rows start 26 Jan … 23 Feb
    expect(monthGrid(parseKey("2027-02-10"))).toHaveLength(4); // 1 Feb 2027 is a Monday, 28 days
  });

  it("computes ISO weeks", () => {
    expect(isoWeek(parseKey("2026-11-30"))).toBe(49);
    expect(isoWeek(parseKey("2026-12-31"))).toBe(53);
    expect(isoWeek(parseKey("2027-01-01"))).toBe(53);
    expect(isoWeek(parseKey("2027-01-04"))).toBe(1);
  });

  it("adds days across month and DST boundaries", () => {
    expect(toKey(addDays(parseKey("2026-03-28"), 2))).toBe("2026-03-30");
    expect(toKey(addDays(parseKey("2026-12-31"), 1))).toBe("2027-01-01");
  });

  it("clamps the day when adding months", () => {
    expect(toKey(addMonths(parseKey("2026-01-31"), 1))).toBe("2026-02-28");
    expect(toKey(addMonths(parseKey("2026-12-15"), 1))).toBe("2027-01-15");
    expect(toKey(addMonths(parseKey("2026-01-15"), -1))).toBe("2025-12-15");
  });
});
