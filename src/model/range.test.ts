import { describe, expect, it } from "vitest";
import { coversDay, endOf, formatRange, isDay, lastDay, ordered, shiftDay, startOn, timeOn, withEnd, withTimes, type DueRange } from "./range";

/** "date time > date time" as a range, with - for an empty part. */
const range = (text: string): DueRange => {
  const [[targetDate, targetTime], [targetEndDate, targetEndTime]] = text.split(" > ").map((p) => p.split(" ").map((v) => (v === "-" ? "" : v)));
  return { targetDate, targetTime, targetEndDate, targetEndTime };
};

describe("range", () => {
  it("knows real days", () => {
    expect(["2027-01-02", "9999-12-31", "2027-02-30", "2027-1-2", "0002-01-01", ""].map(isDay)).toEqual([true, true, false, false, false, false]);
  });

  it("ignores an end that is invalid or before the start", () => {
    for (const bad of ["2027-01-02 - > 2027-01-01 -", "2027-01-02 - > 2027-02-31 -", "2027-01-02 13:00 > 2027-01-02 12:00", "- - > 2027-01-05 -"]) expect(endOf(range(bad))).toBeNull();
    expect(endOf(range("2027-01-02 13:00 > 2027-01-03 25:00"))).toEqual({ date: "2027-01-03", time: "" });
    expect(lastDay(range("2027-01-02 - > 2027-01-01 -"))).toBe("2027-01-02");
  });

  it("covers every day from start to end", () => {
    const days = ["2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04", "2027-01-05"];
    expect(days.filter((d) => coversDay(range("2027-01-02 - > 2027-01-04 -"), d))).toEqual(days.slice(1, 4));
    expect(coversDay(range("- - > - -"), "2027-01-02")).toBe(false);
  });

  it("puts start and end in order by date and time", () => {
    expect(ordered(range("2027-01-05 13:00 > 2027-01-02 15:00"))).toEqual(range("2027-01-02 15:00 > 2027-01-05 13:00"));
    expect(ordered(range("2027-01-05 13:00 > 2027-01-05 12:00"))).toEqual(range("2027-01-05 12:00 > 2027-01-05 13:00"));
    const fine = range("2027-01-05 13:00 > 2027-01-05 -");
    expect(ordered(fine)).toBe(fine);
  });

  it("leaves hidden times where they are, unless the range would be reversed", () => {
    expect(ordered(range("2027-01-05 13:00 > 2027-01-02 09:00"), false)).toEqual(range("2027-01-02 13:00 > 2027-01-05 09:00"));
    expect(ordered(range("2027-01-05 13:00 > 2027-01-05 09:00"), false)).toEqual(range("2027-01-05 09:00 > 2027-01-05 13:00"));
  });

  it("shifts by calendar days, also over clock changes and never past the year 9999", () => {
    expect(shiftDay("2027-03-27", "2027-03-27", "2027-03-29")).toBe("2027-03-29");
    expect(shiftDay("2027-10-30", "2027-11-02", "2027-10-30")).toBe("2027-10-27");
    expect(shiftDay("9999-12-31", "2027-01-01", "2027-01-02")).toBe("9999-12-31");
  });

  it("keeps the length when the start moves, and an ignored end stays ignored", () => {
    expect(startOn(range("2027-01-02 - > 2027-01-05 -"), "2027-03-27")).toEqual({ targetDate: "2027-03-27", targetEndDate: "2027-03-30" });
    expect(startOn(range("2027-01-10 - > 2027-01-05 -"), "2027-01-03")).toEqual({ targetDate: "2027-01-03", targetEndDate: "2026-12-29" });
    expect(startOn(range("2027-01-10 - > soon -"), "2027-01-03")).toEqual({ targetDate: "2027-01-03" });
  });

  it("fills in an end time after the start where the day allows it", () => {
    expect(withTimes(range("2027-01-02 - > - -"))).toEqual(range("2027-01-02 09:00 > - -"));
    expect(withTimes(range("2027-01-02 13:30 > 2027-01-02 -")).targetEndTime).toBe("14:30");
    expect(withTimes(range("2027-01-02 23:30 > 2027-01-02 -")).targetEndTime).toBe("23:59");
    expect(withTimes(range("2027-01-02 13:30 > 2027-01-03 -")).targetEndTime).toBe("13:30");
    expect(withEnd(range("2027-01-02 13:30 > - -"), "2026-12-29", false)).toEqual(range("2027-01-02 13:30 > 2027-01-02 -"));
  });

  it("shows times on the first and last day only", () => {
    const trip = range("2027-01-02 13:00 > 2027-01-04 15:00");
    expect(["2027-01-02", "2027-01-03", "2027-01-04"].map((d) => timeOn(trip, d))).toEqual(["13:00", "", "→ 15:00"]);
    expect(timeOn(range("2027-01-02 13:00 > 2027-01-02 15:00"), "2027-01-02")).toBe("13:00 → 15:00");
  });

  it("formats with and without times", () => {
    const trip = range("2027-01-02 13:00 > 2027-01-04 15:00");
    expect(formatRange(trip, (d) => d, true)).toBe("2027-01-02 13:00 → 2027-01-04 15:00");
    expect(formatRange(trip, (d) => d, false)).toBe("2027-01-02 → 2027-01-04");
    expect(formatRange(range("- 13:00 > - -"), (d) => d, true)).toBe("13:00");
  });
});
