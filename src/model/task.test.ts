import { describe, expect, it } from "vitest";
import {
  createTask, elapsedSeconds, fileNameFor, formatDuration, nextStatus, orderBetween, parseTask, serializeTask,
} from "./task";

const SAMPLE = `---
id: q-20261129-a7f3
title: Angebot Kunde X vorbereiten
status: in-progress
priority: high
vault: glueckkanja
category: haefele
targetDate: 2026-12-02
order: 2000
created: 2026-11-29T10:12:00
updated: 2026-11-29T14:03:11
tags: [task]
---

Notizen zur Task.
- Preisblatt prüfen
`;

describe("parse/serialize", () => {
  it("parses all fields", () => {
    const q = parseTask(SAMPLE)!;
    expect(q).toMatchObject({
      id: "q-20261129-a7f3",
      title: "Angebot Kunde X vorbereiten",
      status: "in-progress",
      priority: "high",
      vault: "glueckkanja",
      related: ["haefele"],
      targetDate: "2026-12-02",
      order: 2000,
    });
    expect(q.notes).toBe("Notizen zur Task.\n- Preisblatt prüfen");
  });

  it("roundtrips byte-identical", () => {
    expect(serializeTask(parseTask(SAMPLE)!)).toBe(SAMPLE);
  });

  it("keeps unknown frontmatter, including block lists", () => {
    const text = SAMPLE.replace("tags: [task]", "tags: [task]\nowner: alex\nlinks:\n  - a\n  - b");
    const q = parseTask(text)!;
    expect(q.extra).toEqual(["owner: alex", "links:\n  - a\n  - b"]);
    expect(serializeTask(q)).toBe(text);
  });

  it("reads tags written as block list (Obsidian properties UI)", () => {
    const text = SAMPLE.replace("tags: [task]", "tags:\n  - task\n  - work");
    expect(parseTask(text)!.tags).toEqual(["task", "work"]);
  });

  it("quotes titles with special characters and reads them back", () => {
    const q = createTask({ title: 'Fix: "Login" #42', vault: "privat", order: 1000 });
    const back = parseTask(serializeTask(q))!;
    expect(back.title).toBe('Fix: "Login" #42');
  });

  it("stores the target time quoted and omits it when empty", () => {
    const base = createTask({ title: "Call", vault: "v", order: 1000, targetDate: "2026-12-02", targetTime: "14:30" });
    const text = serializeTask(base);
    expect(text).toContain('\ntargetTime: "14:30"\n');
    expect(parseTask(text)?.targetTime).toBe("14:30");
    expect(serializeTask({ ...base, targetTime: "" })).not.toContain("targetTime");
    expect(parseTask(serializeTask({ ...base, targetTime: "" }))?.targetTime).toBe("");
  });

  it("treats empty targetDate and related as empty values", () => {
    const q = createTask({ title: "Backlog item", vault: "privat", order: 1000 });
    const text = serializeTask(q);
    expect(text).toContain("\ntargetDate:\n");
    const back = parseTask(text)!;
    expect(back.targetDate).toBe("");
    expect(back.related).toEqual([]);
  });

  it("falls back to open for invalid status", () => {
    expect(parseTask(SAMPLE.replace("in-progress", "bogus"))!.status).toBe("open");
  });

  it("defaults priority to medium when missing or invalid", () => {
    expect(parseTask(SAMPLE.replace("priority: high\n", ""))!.priority).toBe("medium");
    expect(parseTask(SAMPLE.replace("priority: high", "priority: urgent"))!.priority).toBe("medium");
  });

  it("returns null without frontmatter or id", () => {
    expect(parseTask("just text")).toBeNull();
    expect(parseTask("---\ntitle: x\n---\n")).toBeNull();
  });

  it("handles empty notes", () => {
    const q = createTask({ title: "x", vault: "v", order: 1 });
    expect(parseTask(serializeTask(q))!.notes).toBe("");
  });
});

describe("helpers", () => {
  it("uses the title as file name and strips characters that are invalid in file names", () => {
    expect(fileNameFor("Steuererklärung")).toBe("Steuererklärung.md");
    expect(fileNameFor('Plan: A/B [v2]? #1')).toBe("Plan A B v2 1.md");
    expect(fileNameFor("???")).toBe("Task.md");
    expect(fileNameFor("x".repeat(200))).toBe(`${"x".repeat(80)}.md`);
  });

  it("cycles statuses", () => {
    expect(nextStatus("open")).toBe("in-progress");
    expect(nextStatus("done")).toBe("open");
  });

  it("computes order between neighbours", () => {
    expect(orderBetween(undefined, undefined)).toBe(1000);
    expect(orderBetween(undefined, 1000)).toBe(0);
    expect(orderBetween(3000, undefined)).toBe(4000);
    expect(orderBetween(1000, 2000)).toBe(1500);
  });
});

describe("time tracking", () => {
  it("roundtrips timeSpent and timerStart and omits them when unused", () => {
    const q = { ...createTask({ title: "Arbeit", vault: "v", order: 1000 }), timeSpent: 125, timerStart: "2026-12-01T10:00:00.000Z" };
    const text = serializeTask(q);
    expect(text).toContain("timeSpent: 125");
    expect(text).toContain('timerStart: "2026-12-01T10:00:00.000Z"');
    expect(parseTask(text)).toMatchObject({ timeSpent: 125, timerStart: "2026-12-01T10:00:00.000Z" });
    const plain = serializeTask(createTask({ title: "Leer", vault: "v", order: 1000 }));
    expect(plain).not.toContain("timeSpent");
    expect(plain).not.toContain("timerStart");
  });

  it("adds the running stretch and formats durations", () => {
    const start = Date.parse("2026-12-01T10:00:00.000Z");
    expect(elapsedSeconds({ timeSpent: 60, timerStart: "2026-12-01T10:00:00.000Z" }, start + 90_000)).toBe(150);
    expect(elapsedSeconds({ timeSpent: 60, timerStart: "" }, start)).toBe(60);
    expect(formatDuration(3900)).toBe("1h 05m");
    expect(formatDuration(30)).toBe("<1m");
    expect(formatDuration(3909, true)).toBe("1:05:09");
  });
});

describe("source note link", () => {
  it("round-trips the source wikilink and omits it when empty", () => {
    const task = createTask({ title: "From a note", vault: "v", order: 1000, source: "[[Projects/Plan]]" });
    expect(serializeTask(task)).toContain('source: "[[Projects/Plan]]"');
    expect(parseTask(serializeTask(task))?.source).toBe("[[Projects/Plan]]");
    expect(serializeTask({ ...task, source: "" })).not.toContain("source:");
  });
});

describe("related", () => {
  const withLines = (lines: string) => SAMPLE.replace("category: haefele", lines);

  it("writes a YAML list only when there are entries, without a category line", () => {
    const task = createTask({ title: "x", vault: "v", order: 1, related: ["Client", "[[Note, A]]"] });
    const text = serializeTask(task);
    expect(text).toContain('\nrelated:\n  - Client\n  - "[[Note, A]]"\n');
    expect(parseTask(text)?.related).toEqual(["Client", "[[Note, A]]"]);
    const empty = serializeTask(createTask({ title: "x", vault: "v", order: 1 }));
    expect(empty).not.toContain("related");
    expect(empty).not.toContain("category");
  });

  it("reads block lists, inline lists and a single scalar", () => {
    const read = (lines: string) => parseTask(withLines(lines))!.related;
    expect(read('related:\n  - a\n  - "[[B, C]]"')).toEqual(["a", "[[B, C]]"]);
    expect(read(`related: [a, "[[B, C]]", '[[D]]', [[E, F]]]`)).toEqual(["a", "[[B, C]]", "[[D]]", "[[E, F]]"]);
    expect(read('related: [a, "b, c"]')).toEqual(["a", "b, c"]);
    expect(read("related: Client")).toEqual(["Client"]);
    expect(read('related: "[[Note]]"')).toEqual(["[[Note]]"]);
    expect(read("related: [[Note]]")).toEqual(["[[Note]]"]);
    expect(read("related: []")).toEqual([]);
  });

  it("shows an old category and keeps its line byte for byte", () => {
    for (const lines of ["category: haefele", "category: 'haefele'", "category:"]) {
      const text = withLines(lines);
      expect(serializeTask(parseTask(text)!)).toBe(text);
    }
    expect(parseTask(withLines("category: 'haefele'"))!.related).toEqual(["haefele"]);
    expect(parseTask(withLines("category:"))!.related).toEqual([]);
  });
});
