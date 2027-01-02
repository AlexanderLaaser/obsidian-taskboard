import { describe, expect, it } from "vitest";
import {
  createTask, elapsedSeconds, fileNameFor, formatDuration, migrateTask, orderBetween, parseTask, serializeTask, withTitleAlias,
} from "./task";

const SAMPLE = `---
type: task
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
tags: [work]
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
    const text = SAMPLE.replace("tags: [work]", "tags: [work]\nowner: alex\nlinks:\n  - a\n  - b");
    const q = parseTask(text)!;
    expect(q.extra).toEqual(["owner: alex", "links:\n  - a\n  - b"]);
    expect(serializeTask(q)).toBe(text);
  });

  it("reads tags written as block list (Obsidian properties UI)", () => {
    const text = SAMPLE.replace("tags: [work]", "tags:\n  - task\n  - work");
    expect(parseTask(text)!.tags).toEqual(["work"]);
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

  it("writes the end only when set, the time quoted", () => {
    const base = createTask({ title: "Trip", vault: "v", order: 1000, targetDate: "2027-01-02", targetEndDate: "2027-01-16", targetEndTime: "13:00" });
    const text = serializeTask(base);
    expect(text).toContain('\ntargetDate: 2027-01-02\ntargetEndDate: 2027-01-16\ntargetEndTime: "13:00"\norder:');
    expect(parseTask(text)).toMatchObject({ targetEndDate: "2027-01-16", targetEndTime: "13:00" });
    expect(serializeTask({ ...base, targetEndDate: "", targetEndTime: "" })).not.toContain("targetEnd");
    expect(parseTask(text.replace('"13:00"', "9:05"))?.targetEndTime).toBe("09:05");
  });

  it.each(["targetEndDate: 2026-01-01", "targetEndDate: next week", 'targetEndTime: "25 Uhr"', "targetEndDate: 2027-02-31"])("keeps a hand-written end that does not count: %s", (lines) => {
    const text = serializeTask(createTask({ title: "T", vault: "v", order: 1, targetDate: "2027-01-02" })).replace("\norder:", `\n${lines}\norder:`);
    expect(serializeTask({ ...parseTask(text)!, status: "done" })).toContain(`\n${lines}\n`);
  });

  it("keeps the content of an end written as a list", () => {
    const text = serializeTask(createTask({ title: "T", vault: "v", order: 1 })).replace("\norder:", "\ntargetEndDate:\n  - 2027-01-05\norder:");
    expect(serializeTask(parseTask(text)!)).toContain('targetEndDate: "- 2027-01-05"');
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
  it("uses the id as file name and strips characters that are invalid in file names", () => {
    expect(fileNameFor("Steuererklärung")).toBe("Steuererklärung.md");
    expect(fileNameFor('Plan: A/B [v2]? #1')).toBe("Plan A B v2 1.md");
    expect(fileNameFor("???")).toBe("Task.md");
    expect(fileNameFor("x".repeat(200))).toBe(`${"x".repeat(80)}.md`);
  });


  it("computes order between neighbours", () => {
    expect(orderBetween(undefined, undefined)).toBe(1000);
    expect(orderBetween(undefined, 1000)).toBe(0);
    expect(orderBetween(3000, undefined)).toBe(4000);
    expect(orderBetween(1000, 2000)).toBe(1500);
  });
});

describe("title alias", () => {
  it("round-trips any title through the aliases list", () => {
    for (const title of ['a, b', 'say "hi"', "it's: #1", "[x] y", "2026", "1e3", "- dash", "back\\slash"]) {
      const text = serializeTask(createTask({ title, vault: "v", order: 1000 }));
      expect(text).toContain(`\naliases:\n  - ${JSON.stringify(title)}\n`);
      const back = parseTask(text)!;
      expect(serializeTask(back)).toBe(text);
      expect(withTitleAlias(back.extra, title)).toBe(back.extra); // recognised, so not added twice
    }
  });

  it("replaces the old title and keeps the user's own aliases, in any notation", () => {
    for (const own of ['aliases: [Old, "x, y"]', "aliases:\n  - Old\n  - x, y", 'aliases:\n- "Old"\n- \'x, y\'']) {
      expect(withTitleAlias(["a: 1", own], "New", "Old")).toEqual(["a: 1", 'aliases:\n  - "New"\n  - "x, y"']);
    }
    expect(withTitleAlias(["aliases: Mine"], "New", "Old")).toEqual(['aliases:\n  - "Mine"\n  - "New"']);
    expect(withTitleAlias(["aliases: [New, Mine]"], "New", "Old")).toEqual(["aliases: [New, Mine]"]);
    expect(withTitleAlias([], "")).toEqual([]);
  });

  it.each([
    ["literal block scalar", "aliases: |\n  One\n  Two"],
    ["folded block scalar", "aliases: >-\n  One\n  Two"],
    ["block scalar in an item", "aliases:\n  - |\n    One"],
    ["comment after an inline list", "aliases: [A, B] # note"],
    ["comment after an inline list that ends with a bracket", "aliases: [A, B] # [note]"],
    ["comment after an item", "aliases:\n  - Foo # note\n  - Old"],
    ["comment after a quoted item", 'aliases:\n  - "Foo" # note'],
    ["comment after a scalar", "aliases: Foo # note"],
    ["comment after the key", "aliases: # note\n  - Foo"],
    ["comment line", "aliases:\n  - Foo\n  # note\n  - Old"],
    ["comma scalar", "aliases: One, Two"],
    ["quoted comma scalar", 'aliases: "One, Two"'],
    ["multi-line item", "aliases:\n  - Foo\n    bar"],
    ["multi-line inline list", "aliases: [A,\n  B]"],
    ["nested list", "aliases: [A, [B, C]]"],
    ["mapping in an item", "aliases:\n  - a: b"],
    ["YAML-only escape", 'aliases: ["\\x41"]'],
    ["another property attached to the block", "aliases:\n  - Foo\n? my key\n: 1"],
    ["quoted key", '"aliases": [Foo]'],
    ["space before the colon", "aliases : Foo"],
  ])("leaves a form it cannot rewrite safely as written: %s", (_, block) => {
    const text = serializeTask({ ...createTask({ title: "Old", vault: "v", order: 1000 }), extra: [block, "z: 1"] });
    const { extra } = parseTask(text)!;
    expect(withTitleAlias(extra, "New", "Old")).toEqual([block, "z: 1"]);
  });

  it("keeps a property with a space in its name that follows the list", () => {
    const text = serializeTask({ ...createTask({ title: "Old", vault: "v", order: 1000 }), extra: ["aliases:\n  - Foo\nmy key: 1", "z: 1"] });
    expect(withTitleAlias(parseTask(text)!.extra, "New", "Old")).toEqual(['aliases:\n  - "Foo"\n  - "New"', "my key: 1", "z: 1"]);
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

describe("type property", () => {
  const file = (...lines: string[]) => `---\n${lines.join("\n")}\n---\n`;

  it("writes type first, the other properties in order, and no tags line without tags", () => {
    const task = createTask({ title: "x", vault: "v", order: 1, related: ["r"], source: "[[N]]" }, new Date(2026, 11, 1));
    const keys = (text: string) => [...text.matchAll(/^(\w+):/gm)].map((m) => m[1]);
    const order = ["type", "id", "title", "status", "priority", "vault", "related", "targetDate", "order", "created", "updated"];
    expect(serializeTask(task).startsWith("---\ntype: task\nid: ")).toBe(true);
    expect(keys(serializeTask(task))).toEqual([...order, "source", "aliases"]);
    expect(keys(serializeTask({ ...task, tags: ["work"], extra: ["owner: a"] }))).toEqual([...order, "tags", "source", "owner"]);
  });

  it.each(["type: note", "type: Task", "type: task#1", 'type: "a # b"', "type: [task]", "type:\n  - task", "type:\n- note", "type: tasks # task"])(
    "does not treat %j as a task, nor migrate it", (type) => {
      const text = file("id: t-1", type, "tags: [task]");
      expect(parseTask(text)).toBeNull();
      expect(migrateTask(text)).toBe(text);
    },
  );

  it.each(["type:", 'type: ""', "type: null", "type: []", "type: # note", "type: task", 'type: "task"', "type: task # note"])("reads %j as a task", (type) => {
    const migrated = migrateTask(file("id: t-1", type));
    expect(parseTask(file("id: t-1", type))?.id).toBe("t-1");
    expect(migrated).toBe(file(`type: task${type.includes("#") ? " # note" : ""}`, "id: t-1"));
    expect(migrateTask(migrated)).toBe(migrated);
  });

  it("loads without type, with or without the task tag, but not without an id", () => {
    expect(parseTask(file("id: t-1"))?.tags).toEqual([]);
    expect(parseTask(file("id: t-1", "tags: [task, work]"))?.tags).toEqual(["work"]);
    expect(migrateTask(file("title: x", "tags: [task]"))).toBe(file("title: x", "tags: [task]"));
  });

  it.each([
    ["tags: [task]", []],
    ["tags: task", []],
    ["tags: task # c", []],
    ["tags:\n  - task", []],
    ["tags:\n- 'task'\n# c", ["# c"]],
    ["tags: [task, work]", ["tags: [work]"]],
    ["tags: [work, 'task', \"a, task\"] # c]", ["tags: [work, \"a, task\"] # c]"]],
    ["tags: [\n  task,\n  work\n]", ["tags: [\n  work\n]"]],
    ["tags: task, work", ["tags: work"]],
    ["tags:\n  - task # c\n  - task-list\n  - work", ["tags:\n  - task-list\n  - work"]],
    ["tags: [tasks, work]", ["tags: [tasks, work]"]],
    ["tags: []", ["tags: []"]],
    ["tags: [task]\ngröße: L\nlist:\n  - task", ["größe: L\nlist:\n  - task"]],
  ])("migrates %j", (tags, kept) => {
    const migrated = migrateTask(file("id: t-1", tags, "end: 1"));
    expect(migrated).toBe(file("type: task", "id: t-1", ...kept, "end: 1"));
    expect(migrateTask(migrated)).toBe(migrated);
  });

  it("changes nothing else, not even values the parser normalises", () => {
    const rest = [
      "# a comment", "id: 't-1'", "title:   Spaced  ", "status: waiting # custom", "priority: urgent", "targetTime: 25 Uhr", "category: 'X'",
      "timeSpent: -4", "order: abc", "updated: 2026-11-29T14:03:11", "description: |\n  tags: [task]\n  type: note", "größe: L",
    ];
    const body = "\n\ntype: note\ntags: [task]\n---\n\n\n";
    const migrated = migrateTask(file(...rest, "tags: [task]") + body);
    expect(migrated).toBe(file("type: task", ...rest) + body);
  });

  describe.each(["Betroffene Kunden:", "Nächste Schritte:", "Größe:", '"my key":', "'it''s: mine':", "2026 plan:", "a:b c :"])("a list property named %j", (key) => {
    const list = `${key}\n  - A\n  - B`;

    it.each([
      ["first, without type", [list, "id: t-1", "tags: [task]"], [list, "id: t-1"]],
      ["first, unindented items", [`${key}\n- A`, "id: t-1"], [`${key}\n- A`, "id: t-1"]],
      ["directly after type", ["type: task", list, "id: t-1"], [list, "id: t-1"]],
      ["directly after tags", ["id: t-1", "tags:\n  - task", `${key}\n  - task`], ["id: t-1", `${key}\n  - task`]],
    ])("stays a task and keeps the property: %s", (_, before, after) => {
      const migrated = migrateTask(file(...before));
      expect(migrated).toBe(file("type: task", ...after));
      expect(migrateTask(migrated)).toBe(migrated);
      const task = parseTask(migrated);
      const property = after.find((l) => l.startsWith(key))!;
      expect(task).toMatchObject({ id: "t-1", tags: [], extra: [property] });
      expect(serializeTask(task!)).toContain(`\n${property}\n`);
      expect(parseTask(serializeTask(task!))).toEqual(task);
    });
  });

  it("keeps a scalar property with an umlaut directly after a known key", () => {
    expect(serializeTask(parseTask(file("type: task", "Größe: L", "id: t-1"))!)).toContain("\nGröße: L\n");
  });

  it("recognises a quoted type key", () => {
    expect(parseTask(file("id: t-1", '"type": note'))).toBeNull();
    expect(migrateTask(file("id: t-1", '"type": task'))).toBe(file("type: task", "id: t-1"));
  });

  it("does not take the lines of a multi-line value for properties", () => {
    const related = 'related: [\n"[[A: b]]",\n[[C: d]],\nplain, # note: x\n]';
    const extra = ["list:\n- a b: c\n- d", "text: |\n  Some words: x\n\n  type: note", 'quoted: "one\n  two words: x"', "last: 1\n# a comment: x"];
    const text = file("type: task", "id: t-1", related, ...extra);
    expect(migrateTask(text)).toBe(text);
    expect(parseTask(text)).toMatchObject({ relatedLines: related, extra });
    expect(migrateTask(file("id: t-1", "tags: [\ntask,\nwork\n]"))).toBe(file("type: task", "id: t-1", "tags: [\nwork\n]"));
  });

  it.each([["on-hold", "open"], ['"on-hold"', "open"], ["'on-hold' # later", "open # later"]])("turns the former status %s into open and changes nothing else", (before, after) => {
    const text = (status: string) => file("type: task", "id: t-1", `status: ${status}`, "targetDate: 2026-12-02", "owner: on-hold", "text: |\n  status: on-hold") + "\nstatus: on-hold\n";
    expect(migrateTask(text(before))).toBe(text(after));
    expect(parseTask(text(before))).toMatchObject({ status: "open", targetDate: "2026-12-02" });
    expect(migrateTask(text(after))).toBe(text(after));
  });

  it("keeps CRLF line endings", () => {
    const crlf = (text: string) => text.replace(/\n/g, "\r\n");
    expect(migrateTask(crlf(file("id: t-1", "tags: [task]", "type: task") + "\nNote\n"))).toBe(crlf(file("type: task", "id: t-1") + "\nNote\n"));
  });

  it("cleans up what an older plugin version wrote", () => {
    expect(migrateTask(file("type: task", "id: t-1", "tags: [task]"))).toBe(file("type: task", "id: t-1"));
    expect(migrateTask(file("id: t-1", "tags: [task, work]", "type: task"))).toBe(file("type: task", "id: t-1", "tags: [work]"));
  });
});
