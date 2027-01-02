import { describe, expect, it } from "vitest";
import { parseQuick } from "./quickAdd";

const now = new Date(2026, 11, 10);

describe("parseQuick", () => {
  it("reads date, priority and project from anywhere in the line", () => {
    expect(parseQuick("Write offer @24.12. !high #Client", now)).toEqual({ title: "Write offer", targetDate: "2026-12-24", priority: "high", project: "Client" });
    expect(parseQuick("@2027-01-05 Call !l back", now)).toEqual({ title: "Call back", targetDate: "2027-01-05", priority: "low" });
  });
  it("understands German, US and ISO dates", () => {
    expect(parseQuick("a @24.12.2026", now).targetDate).toBe("2026-12-24");
    expect(parseQuick("a @12/24/2026", now).targetDate).toBe("2026-12-24");
    expect(parseQuick("a @5.1.", now).targetDate).toBe("2027-01-05");
    expect(parseQuick("a @morgen", now).targetDate).toBe("2026-12-11");
  });
  it("reads a time", () => {
    expect(parseQuick("Call @morgen %9:30", now)).toEqual({ title: "Call", targetDate: "2026-12-11", targetTime: "09:30" });
    expect(parseQuick("a %14", now).targetTime).toBe("14:00");
    expect(parseQuick("a %25:00", now)).toEqual({ title: "a %25:00" });
  });
  it("reads a time right behind the date", () => {
    expect(parseQuick("Call @morgen 9:30 Bob", now)).toEqual({ title: "Call Bob", targetDate: "2026-12-11", targetTime: "09:30" });
    expect(parseQuick("a @24.12. 14:00 15:00", now)).toEqual({ title: "a 15:00", targetDate: "2026-12-24", targetTime: "14:00" });
    expect(parseQuick("a @morgen 14 people", now).title).toBe("a 14 people");
    expect(parseQuick("a @morgen 25:00", now).title).toBe("a 25:00");
    expect(parseQuick("a @bob 14:00", now)).toEqual({ title: "a @bob 14:00" });
    expect(parseQuick("a 14:00 @morgen", now).title).toBe("a 14:00");
    expect(parseQuick("a @morgen @12/24 14:00", now)).toEqual({ title: "a @12/24 14:00", targetDate: "2026-12-11" });
    expect(parseQuick("a @morgen 14:00", now, { priority: true, category: true, targetTime: false }).title).toBe("a 14:00");
  });
  it("leaves tokens of switched-off features in the title", () => {
    expect(parseQuick("a !high #X %9", now, { priority: false, category: false, targetTime: false })).toEqual({ title: "a !high #X %9" });
  });
  it("ignores missing or unknown tokens", () => {
    expect(parseQuick("Plain title", now)).toEqual({ title: "Plain title" });
    expect(parseQuick("Mail a@b.de @31.02. !urgent", now)).toEqual({ title: "Mail a@b.de @31.02. !urgent" });
  });
  it("reads plain, quoted and wikilink projects, and only the first of several like !priority", () => {
    expect(parseQuick('Call #"Two words" about it', now)).toEqual({ title: "Call about it", project: "Two words" });
    expect(parseQuick("Call #[[My note|alias]]", now)).toEqual({ title: "Call", project: "[[My note|alias]]" });
    expect(parseQuick("Call #Acme #Other", now)).toEqual({ title: "Call #Other", project: "Acme" });
    expect(parseQuick("Call !high !low", now)).toEqual({ title: "Call !low", priority: "high" });
    expect(parseQuick('a #"open #[[half', now)).toEqual({ title: 'a #"open #[[half' });
    expect(parseQuick('a #[[My note]]', now, { priority: true, category: false, targetTime: true })).toEqual({ title: "a #[[My note]]" });
  });
});
