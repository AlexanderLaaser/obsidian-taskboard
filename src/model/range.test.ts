import { describe, expect, it } from "vitest";
import { coversDay, endOf, formatRange, isDay, lastDay, ordered, resizeTo, shiftDay, startOn, timeOn, withEnd, withTimes, type DueRange, timeState } from "./range";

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

  it("moves one edge, stops at the other one and leaves the times alone", () => {
    const resize = (text: string, edge: "start" | "end", day: string) => {
      const r = range(text);
      return { ...r, ...resizeTo(r, edge, day) };
    };
    for (const [from, edge, day, to] of [
      ["2027-01-02 - > - -", "end", "2027-01-04", "2027-01-02 - > 2027-01-04 -"],
      ["2027-01-02 13:00 > - -", "start", "2026-12-31", "2026-12-31 13:00 > 2027-01-02 -"],
      ["2027-01-02 13:00 > 2027-01-05 09:00", "end", "2027-01-03", "2027-01-02 13:00 > 2027-01-03 09:00"],
      ["2027-01-02 13:00 > 2027-01-05 09:00", "start", "2027-01-04", "2027-01-04 13:00 > 2027-01-05 09:00"],
      // Clamped to one day: the end goes, unless its time is after the start time
      ["2027-01-02 13:00 > 2027-01-05 09:00", "start", "2027-01-09", "2027-01-05 13:00 > - -"],
      ["2027-01-02 13:00 > 2027-01-05 09:00", "end", "2026-12-01", "2027-01-02 13:00 > - -"],
      ["2027-01-02 13:00 > 2027-01-05 15:00", "start", "2027-01-09", "2027-01-05 13:00 > 2027-01-05 15:00"],
      ["2027-01-02 13:00 > 2027-01-05 15:00", "end", "2026-12-01", "2027-01-02 13:00 > 2027-01-02 15:00"],
      ["2027-01-02 - > 2027-01-05 -", "end", "2027-01-02", "2027-01-02 - > - -"],
      // An ignored end is replaced and never counts, nor does its time
      ["2027-01-10 - > 2027-01-05 09:00", "start", "2027-01-03", "2027-01-03 - > 2027-01-10 -"],
      ["2027-01-10 13:00 > 2027-01-10 12:00", "start", "2027-01-03", "2027-01-03 13:00 > 2027-01-10 -"],
      ["2027-01-10 - > soon 09:00", "end", "2027-01-12", "2027-01-10 - > 2027-01-12 -"],
    ] as const) expect(resize(from, edge, day), `${from} ${edge} ${day}`).toEqual(range(to));
  });

  it("does not give a task without a start an end", () => {
    for (const edge of ["start", "end"] as const) expect(resizeTo(range("- - > - -"), edge, "2027-01-02")).toEqual({});
  });

  it("changes nothing when an edge stays on its day", () => {
    for (const text of ["2027-01-02 - > - -", "2027-01-02 13:00 > 2027-01-02 15:00", "2027-01-02 - > 2027-01-01 -"]) {
      expect(resizeTo(range(text), "start", "2027-01-02")).toEqual({});
      expect(resizeTo(range(text), "end", "2027-01-02")).toEqual({});
      expect(resizeTo(range(text), "start", "2027-01-08")).toEqual({});
    }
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

describe("timeState", () => {
  const task = { targetDate: "2026-12-30", targetTime: "13:00", targetEndDate: "", targetEndTime: "", status: "open" as const };
  const at = (h: number, m: number, day = 30) => new Date(2026, 11, day, h, m);

  it("is ahead before the time, past from then on, on the day of the card", () => {
    expect(timeState(task, at(12, 59))).toBe("ahead");
    expect(timeState(task, at(13, 0))).toBe("past");
    expect(timeState(task, at(23, 0, 29))).toBe("ahead");
    expect(timeState(task, at(8, 0, 31))).toBe("past");
  });

  it("follows the end time where it is shown", () => {
    expect(timeState({ ...task, targetEndDate: "2026-12-30", targetEndTime: "15:00" }, at(14, 0))).toBe("ahead");
    const days = { ...task, targetEndDate: "2026-12-31", targetEndTime: "09:00" };
    expect(timeState(days, at(8, 0, 31), "2026-12-31")).toBe("ahead");
    expect(timeState(days, at(10, 0, 31), "2026-12-31")).toBe("past");
  });

  it("is empty on done tasks and without a time or date", () => {
    expect(timeState({ ...task, status: "done" }, at(14, 0))).toBe("");
    expect(timeState({ ...task, targetTime: "" }, at(14, 0))).toBe("");
    expect(timeState({ ...task, targetDate: "" }, at(14, 0))).toBe("");
  });
});
