import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTask, parseTask, serializeTask, type Task } from "./model/task";
import type { Backend, Source, SourceKind, StorageAdapter } from "./storage/adapter";
import { COLUMNS, columnPreset, TaskStore } from "./store";

class MemAdapter implements StorageAdapter {
  data = new Map<string, Task>();
  async loadAll() {
    return [...this.data.values()].map((q) => ({ ...q }));
  }
  async migrate() {}
  async save(q: Task) {
    this.data.set(q.id, { ...q });
  }
  async remove(id: string) {
    this.data.delete(id);
  }
  trash = new Map<string, Task>();
  async delete(id: string) {
    this.trash.set(id, this.data.get(id)!);
    this.data.delete(id);
  }
  async loadDeleted() {
    return [...this.trash.values()];
  }
  async restore(id: string) {
    this.data.set(id, this.trash.get(id)!);
    this.trash.delete(id);
  }
}

const src = (id: string, kind: SourceKind, vault: string): Source => ({ id, kind, vault, adapter: new MemAdapter() });
const mem = (s: Source) => (s.adapter as MemAdapter).data;

/** "privat" is the open vault; "work" is reachable via fs only when externalOn. */
class FakeBackend implements Backend {
  local = src("local", "local", "privat");
  outbox = src("outbox", "outbox", "privat");
  extItems = src("external:work", "external", "work");
  extOutbox = src("external-outbox:work", "external-outbox", "work");
  externalOn = false;
  thisVault = () => "privat";
  vaultNames = () => ["privat", "work"];
  sources = () => (this.externalOn ? [this.local, this.outbox, this.extItems, this.extOutbox] : [this.local, this.outbox]);
  route = (vault: string) => (vault === "privat" ? this.local : this.externalOn ? this.extItems : this.outbox);
}

const setup = () => {
  const backend = new FakeBackend();
  const errors: unknown[] = [];
  const store = new TaskStore(backend, (e) => errors.push(e));
  return { backend, store, errors };
};

describe("routing", () => {
  it("writes own-vault tasks to the local source", async () => {
    const { backend, store } = setup();
    const q = store.create({ title: "Privat" });
    await store.load();
    expect(mem(backend.local).has(q.id)).toBe(true);
    expect(q.vault).toBe("privat");
    expect(store.isPending(q.id)).toBe(false);
  });

  it("parks tasks for an unreachable vault in the outbox and marks them pending", async () => {
    const { backend, store } = setup();
    const q = store.create({ title: "Für Arbeit", vault: "work" });
    await store.load();
    expect(mem(backend.outbox).has(q.id)).toBe(true);
    expect(store.isPending(q.id)).toBe(true);
    expect(store.get(q.id)).toBeDefined(); // still visible in the board
  });

  it("writes straight to the other vault when it is reachable", async () => {
    const { backend, store } = setup();
    backend.externalOn = true;
    const q = store.create({ title: "Für Arbeit", vault: "work" });
    await store.load();
    expect(mem(backend.extItems).has(q.id)).toBe(true);
    expect(mem(backend.outbox).size).toBe(0);
  });
});

describe("tasks without a vault", () => {
  it("assigns the own vault and writes it back", async () => {
    const { backend, store } = setup();
    const q = createTask({ title: "Ohne Vault", vault: "", order: 1000 });
    mem(backend.local).set(q.id, q);
    await store.load();
    expect(store.get(q.id)?.vault).toBe("privat");
    await store.whenIdle();
    expect(mem(backend.local).get(q.id)?.vault).toBe("privat");
  });
});

describe("delivery", () => {
  it("moves outbox tasks to the other vault once it is reachable", async () => {
    const { backend, store } = setup();
    const q = store.create({ title: "Wartet", vault: "work" });
    await store.load();
    backend.externalOn = true;
    await store.load();
    expect(mem(backend.extItems).has(q.id)).toBe(true);
    expect(mem(backend.outbox).size).toBe(0);
    expect(store.isPending(q.id)).toBe(false);
  });

  it("imports tasks addressed to this vault from another vault's outbox", async () => {
    const { backend, store } = setup();
    backend.externalOn = true;
    const q = createTask({ title: "Vom Handy", vault: "privat", order: 1000 });
    mem(backend.extOutbox).set(q.id, q);
    await store.load();
    expect(mem(backend.local).has(q.id)).toBe(true);
    expect(mem(backend.extOutbox).size).toBe(0);
  });

  it("drops a stale outbox copy when the real file already exists", async () => {
    const { backend, store } = setup();
    const q = createTask({ title: "Doppelt", vault: "privat", order: 1000 });
    mem(backend.local).set(q.id, q);
    mem(backend.outbox).set(q.id, q);
    await store.load();
    expect(mem(backend.outbox).size).toBe(0);
    expect(mem(backend.local).size).toBe(1);
  });

  it("is idempotent: delivering twice creates no duplicates", async () => {
    const { backend, store } = setup();
    store.create({ title: "Einmal", vault: "work" });
    await store.load();
    backend.externalOn = true;
    await store.load();
    await store.load();
    expect(mem(backend.extItems).size).toBe(1);
    expect(mem(backend.outbox).size).toBe(0);
  });

  it("keeps the task in the outbox when delivery fails", async () => {
    const { backend, store, errors } = setup();
    const q = store.create({ title: "Bleibt", vault: "work" });
    await store.load();
    backend.externalOn = true;
    backend.extItems.adapter.save = async () => {
      throw new Error("disk full");
    };
    await store.load();
    expect(mem(backend.outbox).has(q.id)).toBe(true);
    expect(errors).toHaveLength(1);
  });
});

describe("vault changes", () => {
  it("moves the file to the new vault and clears the project", async () => {
    const { backend, store } = setup();
    backend.externalOn = true;
    const q = store.create({ title: "Wandert", project: "haefele" });
    store.update(q.id, { vault: "work" });
    await store.load();
    expect(mem(backend.local).size).toBe(0);
    expect(mem(backend.extItems).get(q.id)).toMatchObject({ vault: "work", project: "" });
  });

  it("keeps the new project when one is given with the vault change", async () => {
    const { backend, store } = setup();
    backend.externalOn = true;
    const q = store.create({ title: "Wandert", project: "alt" });
    store.update(q.id, { vault: "work", project: "neu" });
    await store.load();
    expect(mem(backend.extItems).get(q.id)?.project).toBe("neu");
  });

  it("does not push tasks to the outbox when only the own vault was renamed", async () => {
    const { backend, store } = setup();
    const old = createTask({ title: "Alt", vault: "umbenannt", order: 1000 });
    mem(backend.local).set(old.id, old);
    await store.load();
    store.update(old.id, { title: "Neuer Titel" });
    await store.load();
    expect(mem(backend.local).get(old.id)?.title).toBe("Neuer Titel");
    expect(mem(backend.outbox).size).toBe(0);
  });
});

describe("planning", () => {
  it("appends to a day and sorts by order", async () => {
    const { store } = setup();
    const a = store.create({ title: "A", targetDate: "2026-12-01" });
    const b = store.create({ title: "B", targetDate: "2026-12-01" });
    expect(store.forDay("2026-12-01").map((q) => q.id)).toEqual([a.id, b.id]);
    expect(store.backlog()).toEqual([]);
  });

  it("moves between days and back to the backlog", async () => {
    const { store } = setup();
    const q = store.create({ title: "Reise" });
    store.setDay(q.id, "2026-12-02");
    expect(store.forDay("2026-12-02")).toHaveLength(1);
    expect(store.backlog()).toHaveLength(0);
    store.setDay(q.id, "");
    expect(store.backlog().map((x) => x.id)).toEqual([q.id]);
  });

  it("inserts a planned task into the backlog at the dropped position", async () => {
    const { store } = setup();
    const a = store.create({ title: "A" });
    const b = store.create({ title: "B" });
    const c = store.create({ title: "C", targetDate: "2026-12-03" });
    store.moveInBacklog(c.id, b.id);
    expect(store.backlog().map((q) => q.title)).toEqual(["A", "C", "B"]);
    expect(a.order).toBeLessThan(store.get(c.id)!.order);
  });

  it("groups scheduled tasks by day", async () => {
    const { store } = setup();
    store.create({ title: "A", targetDate: "2026-12-01" });
    store.create({ title: "B", targetDate: "2026-12-02" });
    store.create({ title: "Backlog" });
    const byDay = store.scheduledByDay(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"]);
    expect([...byDay.keys()].sort()).toEqual(["2026-12-01", "2026-12-02"]);
  });

  const trip = { title: "Trip", targetDate: "2026-12-30", targetTime: "13:00", targetEndDate: "2027-01-02", targetEndTime: "09:00" };
  const due = (store: TaskStore, id: string) => {
    const { targetDate, targetTime, targetEndDate, targetEndTime } = store.get(id)!;
    return [targetDate, targetTime, targetEndDate, targetEndTime].join(" ").trim();
  };

  it("lists a task on every day of its range, sorted by the time shown on that day", () => {
    const { store } = setup();
    store.create(trip);
    for (const day of ["2026-12-30", "2026-12-31", "2027-01-02"]) {
      store.create({ title: "10:00", targetDate: day, targetTime: "10:00" });
      store.create({ title: "high", targetDate: day, priority: "high" });
    }
    const byDay = store.scheduledByDay(["2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
    expect([...byDay].map(([day, list]) => [day, ...list.map((q) => q.title)])).toEqual([
      ["2026-12-30", "10:00", "Trip", "high"],
      ["2026-12-31", "10:00", "high", "Trip"],
      ["2027-01-01", "Trip"],
      ["2027-01-02", "Trip", "10:00", "high"],
    ]);
  });

  it("copes with absurd hand-written ends", () => {
    const { store } = setup();
    for (let i = 0; i < 500; i++) store.create({ title: "Forever", targetDate: "2026-12-01", targetEndDate: "9999-12-31" });
    store.create({ title: "Before start", targetDate: "2026-12-01", targetEndDate: "2026-11-01" });
    const started = performance.now();
    const byDay = store.scheduledByDay(["2026-11-15", "2026-12-01", "2030-01-01"]);
    expect(performance.now() - started).toBeLessThan(1000);
    expect([...byDay.values()].map((list) => list.length)).toEqual([501, 500]);
  });

  it("moves the whole range by the dragged days, or makes the chosen day the start", () => {
    const { store } = setup();
    const q = store.create(trip);
    store.setDay(q.id, "2027-01-04", "2026-12-31");
    expect(due(store, q.id)).toBe("2027-01-03 13:00 2027-01-06 09:00");
    const before = store.get(q.id);
    store.setDay(q.id, "2027-01-05", "2027-01-05");
    store.setDay(q.id, "2027-01-03");
    expect(store.get(q.id)).toBe(before);
    store.setDay(q.id, "2027-03-27");
    expect(due(store, q.id)).toBe("2027-03-27 13:00 2027-03-30 09:00");
  });

  it("clears the end and keeps the start time on every way to the backlog", () => {
    const { store } = setup();
    const ways = [(id: string) => store.setDay(id, ""), (id: string) => store.moveInBacklog(id, null), (id: string) => store.update(id, { targetDate: "" })];
    for (const way of ways) {
      const q = store.create(trip);
      way(q.id);
      expect(due(store, q.id)).toBe("13:00");
    }
  });

  it("duplicates the range", () => {
    const { store } = setup();
    expect(store.duplicate(store.create(trip).id)).toMatchObject(trip);
  });

  it("limits projects to the chosen vault", async () => {
    const { store } = setup();
    store.create({ title: "A", project: "privat-kat" });
    store.create({ title: "B", project: "arbeit-kat", vault: "work" });
    expect(store.projects("work")).toEqual(["arbeit-kat"]);
    expect(store.projects()).toEqual(["arbeit-kat", "privat-kat"]);
  });

  it("duplicates a task with its fields and notes under a new id", async () => {
    const { backend, store } = setup();
    const original = store.create({ title: "Report", project: "Work", priority: "high", targetDate: "2026-12-05" });
    store.update(original.id, { notes: "details", status: "in-progress" });
    const copy = store.duplicate(original.id)!;
    await store.load();
    expect(copy.id).not.toBe(original.id);
    expect(store.get(copy.id)).toMatchObject({ title: "Report", project: "Work", priority: "high", targetDate: "2026-12-05", status: "in-progress", notes: "details" });
    expect(mem(backend.local).has(copy.id)).toBe(true);
    expect(store.forDay("2026-12-05")).toHaveLength(2);
  });
});

describe("reordering while a filter hides tasks", () => {
  it("drops right behind the last visible card, and hidden tasks keep their order", () => {
    const { store } = setup();
    const [a, hidden1, b, hidden2, hidden3] = ["a", "hidden1", "b", "hidden2", "hidden3"].map((title) => store.create({ title }));
    const order = () => store.byColumn("backlog").map((t) => t.title);
    store.moveToColumn(a.id, "backlog", store.nextInColumn("backlog", b.id));
    expect(order()).toEqual(["hidden1", "b", "a", "hidden2", "hidden3"]);
    expect([hidden1, hidden2, hidden3].map((t) => store.get(t.id)!.order)).toEqual([hidden1, hidden2, hidden3].map((t) => t.order));
    expect(store.nextInColumn("backlog", hidden3.id)).toBeNull();
  });
});

describe("board columns", () => {
  const TODAY = "2026-12-26";
  beforeEach(() => void vi.useFakeTimers({ now: new Date(2026, 11, 26, 0, 30) }));
  afterEach(() => void vi.useRealTimers());
  const titles = (store: TaskStore) => Object.fromEntries(COLUMNS.map((c) => [c, store.byColumn(c).map((q) => q.title)]));

  it("split open tasks by date, and the others by status whatever their date", () => {
    const { store } = setup();
    for (const status of ["open", "in-progress", "done"] as const) {
      store.create({ title: `${status} undated`, status });
      store.create({ title: `${status} dated`, status, targetDate: "2026-12-01" });
    }
    expect(COLUMNS).toEqual(["backlog", "open", "in-progress", "done"]);
    const columns = titles(store);
    expect(columns).toMatchObject({ backlog: ["open undated"], open: ["open dated"] });
    expect(columns["in-progress"].sort()).toEqual(["in-progress dated", "in-progress undated"]);
    expect(columns.done.sort()).toEqual(["done dated", "done undated"]);
  });

  it("set status and date on a drop", () => {
    const { store } = setup();
    const dated = store.create({ title: "Dated", targetDate: "2026-12-01", status: "done" }).id;
    const undated = store.create({ title: "Undated" }).id;
    const drop = (id: string, column: (typeof COLUMNS)[number]) => {
      store.moveToColumn(id, column, null);
      const { status, targetDate } = store.get(id)!;
      return [status, targetDate];
    };
    expect(drop(dated, "open")).toEqual(["open", "2026-12-01"]);
    expect(drop(dated, "in-progress")).toEqual(["in-progress", "2026-12-01"]);
    expect(drop(dated, "backlog")).toEqual(["open", ""]);
    expect(drop(undated, "done")).toEqual(["done", ""]);
    expect(drop(undated, "open")).toEqual(["open", TODAY]);
  });

  it("keep a range on a drop, except Backlog, which clears the end and keeps the start time", () => {
    const { store } = setup();
    const trip = { targetDate: "2026-12-30", targetTime: "13:00", targetEndDate: "2027-01-02", targetEndTime: "09:00" };
    const { id } = store.create({ title: "Trip", ...trip });
    for (const column of ["in-progress", "done", "open"] as const) {
      store.moveToColumn(id, column, null);
      expect(store.get(id)).toMatchObject({ status: column, ...trip });
    }
    store.moveToColumn(id, "backlog", null);
    expect(store.get(id)).toMatchObject({ status: "open", targetDate: "", targetTime: "13:00", targetEndDate: "", targetEndTime: "" });
  });

  it("do not let a hand-written end without a start count once Open sets today; reordering the backlog leaves it alone", () => {
    const { store } = setup();
    const { id } = store.create({ title: "Only an end", targetEndDate: "2027-01-10" });
    store.moveToColumn(id, "backlog", null);
    expect(store.get(id)).toMatchObject({ targetDate: "", targetEndDate: "2027-01-10" });
    store.moveToColumn(id, "open", null);
    expect(store.get(id)).toMatchObject({ targetDate: TODAY, targetEndDate: "" });
  });

  it("preset what a new task needs to appear in them", () => {
    expect(COLUMNS.map(columnPreset)).toEqual([{ status: "open", targetDate: "" }, { status: "open", targetDate: TODAY }, { status: "in-progress" }, { status: "done" }]);
    const { store } = setup();
    for (const column of COLUMNS) store.create({ title: column, ...columnPreset(column) });
    expect(titles(store)).toEqual({ backlog: ["backlog"], open: ["open"], "in-progress": ["in-progress"], done: ["done"] });
  });

  it.each(COLUMNS)("reorder within %s and take a task from elsewhere at the dropped position", (column) => {
    const { store } = setup();
    const [a, b, c] = ["A", "B", "C"].map((title, i) => store.create({ title, ...columnPreset(column), order: (i + 1) * 1000 }));
    // Not in the column, so it must not count for the order.
    store.create({ title: "Other", status: column === "done" ? "open" : "done", order: 1500 });
    store.moveToColumn(c.id, column, b.id);
    expect(titles(store)[column]).toEqual(["A", "C", "B"]);
    expect(store.get(c.id)!.order).toBe(1500);
    store.moveToColumn(a.id, column, null);
    expect(titles(store)[column]).toEqual(["C", "B", "A"]);
    const from = store.create({ title: "New", status: column === "done" ? "in-progress" : "done" });
    store.moveToColumn(from.id, column, b.id);
    expect(titles(store)[column]).toEqual(["C", "New", "B", "A"]);
  });
});

describe("timer", () => {
  it("lets several timers run independently", async () => {
    const { store } = setup();
    const a = store.create({ title: "A" });
    const b = store.create({ title: "B" });
    store.toggleTimer(a.id);
    store.toggleTimer(b.id);
    expect(store.get(a.id)!.status).toBe("in-progress");
    expect(store.get(a.id)!.timerStart).not.toBe("");
    expect(store.get(b.id)!.timerStart).not.toBe("");
    store.toggleTimer(a.id);
    expect(store.get(a.id)!.timerStart).toBe("");
    expect(store.get(b.id)!.timerStart).not.toBe("");
  });
});

describe("deleting and restoring", () => {
  const trash = (s: Source) => (s.adapter as MemAdapter).trash;

  it("moves a deleted task to Deleted and keeps it off the board after a reload", async () => {
    const { backend, store } = setup();
    const q = store.create({ title: "Weg", targetDate: "2026-12-01" });
    store.remove(q.id);
    await store.load();
    expect(trash(backend.local).has(q.id)).toBe(true);
    expect(store.all()).toEqual([]);
  });

  it("lists deleted tasks of all sources and restores each to its source and status", async () => {
    const { backend, store } = setup();
    const own = store.create({ title: "Eigen", status: "in-progress" });
    const parked = store.create({ title: "Geparkt", vault: "work" });
    store.remove(own.id);
    store.remove(parked.id);
    const deleted = await store.deleted();
    expect(deleted.map((d) => d.source.id).sort()).toEqual(["local", "outbox"]);
    for (const d of deleted) await store.restore(d.source, d.task.id);
    expect(store.get(own.id)?.status).toBe("in-progress");
    expect(mem(backend.local).has(own.id)).toBe(true);
    expect(store.isPending(parked.id)).toBe(true);
    expect(await store.deleted()).toEqual([]);
  });

  it("reports a failed move and keeps the task", async () => {
    const { backend, store, errors } = setup();
    const q = store.create({ title: "Bleibt" });
    backend.local.adapter.delete = async () => {
      throw new Error("locked");
    };
    store.remove(q.id);
    await store.whenIdle();
    expect(errors).toHaveLength(1);
    expect(store.get(q.id)).toBeDefined();
    expect(mem(backend.local).has(q.id)).toBe(true);
  });

  it("does not fill Deleted on delivery, stale copy cleanup or a vault change", async () => {
    const { backend, store } = setup();
    const stale = createTask({ title: "Doppelt", vault: "privat", order: 1000 });
    mem(backend.local).set(stale.id, stale);
    mem(backend.outbox).set(stale.id, stale);
    store.create({ title: "Wartet", vault: "work" });
    await store.load();
    backend.externalOn = true;
    await store.load();
    store.update(stale.id, { vault: "work" });
    await store.whenIdle();
    expect(mem(backend.outbox).size).toBe(0);
    expect(mem(backend.local).size).toBe(0);
    for (const s of [backend.local, backend.outbox, backend.extItems, backend.extOutbox]) expect(trash(s).size).toBe(0);
  });
});

describe("tasks with an old category", () => {
  const OLD = "---\ntype: task\nid: t-old\ntitle: Old\nstatus: open\npriority: medium\nvault: privat\ncategory: X\ntargetDate:\norder: 1\ncreated:\nupdated:\n---\n";

  const load = async () => {
    const env = setup();
    mem(env.backend.local).set("t-old", parseTask(OLD)!);
    await env.store.load();
    return env;
  };
  const file = (backend: FakeBackend, id = "t-old") => serializeTask(mem(backend.local).get(id)!);

  it("writes no project on load and while other things change", async () => {
    const { backend, store } = await load();
    expect(file(backend)).toBe(OLD);
    store.update("t-old", { status: "done" });
    store.setDay("t-old", "2026-12-01");
    store.toggleTimer("t-old");
    store.update("t-old", { project: "X" });
    await store.whenIdle();
    expect(file(backend)).toContain("\ncategory: X\n");
    expect(file(backend)).not.toContain("project");
  });

  it.each([["category: X", "X"], ['related:\n  - "[[X]]" # c\n  -   Y\ncategory: \'Z\'', "[[X]]"]])("keeps %j when the project is changed, cleared or moved to another vault", async (legacy, shown) => {
    const old = OLD.replace("category: X", legacy);
    for (const [patch, line] of [[{ project: "[[New]]" }, 'project: "[[New]]"'], [{ project: "" }, "project:"], [{ vault: "work" }, "project:"]] as const) {
      const { backend, store } = setup();
      backend.externalOn = true;
      mem(backend.local).set("t-old", parseTask(old)!);
      await store.load();
      expect(store.all().find((t) => t.id === "t-old")!.project).toBe(shown);
      store.update("t-old", patch);
      await store.whenIdle();
      const text = serializeTask(mem("vault" in patch ? backend.extItems : backend.local).get("t-old")!);
      expect(text).toContain(`\n${line}\n${legacy}\ntargetDate:`);
      // A removed project does not come back.
      expect(parseTask(text)!.project).toBe("project" in patch ? patch.project : "");
    }
  });

  it("duplicates with the project and without the old lines, leaving the original alone", async () => {
    const { backend, store } = await load();
    const copy = store.duplicate("t-old")!;
    await store.whenIdle();
    expect(file(backend, copy.id)).toContain("\nproject: X\n");
    expect(file(backend, copy.id)).not.toContain("category");
    expect(file(backend)).toBe(OLD);
  });
});

describe("hand-written related and project properties", () => {
  const head = "---\ntype: task\nid: t-own\ntitle: Own\nstatus: open\npriority: medium\n";
  const task = (vault: string, lines: string) => `${head}vault:${vault}\n${lines}\ntargetDate:\norder: 1\ncreated:\nupdated:\n---\n`;

  it.each([
    "related:\n  # people\n  - name: Anna\n    role: lead\n\n  - name: Bo",
    "related:\n  client:\n    id: 7 # keep",
    "related: |\n  first\n\n  second",
    "category: X\nrelated: []",
    "project:\n  - A\n  - B # two",
    "project:\n  client:\n    id: 7 # keep",
    "project: |\n  first\n\n  second\ncategory: X",
  ])("survives loading and a status change verbatim: %j", async (lines) => {
    const { backend, store } = setup();
    mem(backend.local).set("t-own", parseTask(task("", lines))!); // no vault: load saves it
    await store.load();
    store.update("t-own", { status: "done" });
    await store.whenIdle();
    expect(serializeTask(mem(backend.local).get("t-own")!)).toContain(`\nvault: privat\n${lines}\ntargetDate:`);
  });
});

describe("ids and titles", () => {
  it("never hands out an id that is already in the store", async () => {
    const { backend, store } = setup();
    const random = vi.spyOn(Math, "random").mockReturnValueOnce(0.5).mockReturnValueOnce(0.5).mockReturnValueOnce(0.5).mockReturnValue(0.25);
    const [a, b] = [store.create({ title: "Same" }), store.create({ title: "Same" })];
    random.mockRestore();
    await store.whenIdle();
    expect(a.id).not.toBe(b.id);
    expect([...mem(backend.local).keys()]).toEqual([a.id, b.id]);
  });

  it("writes the title alias with the next save, not on load, and replaces it with the title", async () => {
    const { backend, store } = setup();
    const old = { ...createTask({ title: "Old", vault: "privat", order: 1000 }), extra: ["aliases: [Mine]"] };
    mem(backend.local).set(old.id, old);
    const save = vi.spyOn(backend.local.adapter, "save");
    await store.load();
    expect(save).not.toHaveBeenCalled();
    store.update(old.id, { status: "done" });
    expect(store.get(old.id)?.extra).toEqual(['aliases:\n  - "Mine"\n  - "Old"']);
    store.update(old.id, { title: "New" });
    await store.whenIdle();
    expect(mem(backend.local).get(old.id)?.extra).toEqual(['aliases:\n  - "Mine"\n  - "New"']);
  });
});

describe("writing notes", () => {
  it("starts an open task, but never changes a done one or overrides a chosen status", () => {
    const { store } = setup();
    const status = (id: string) => store.get(id)!.status;
    const open = store.create({ title: "a" });
    store.update(open.id, { notes: "  " });
    expect(status(open.id)).toBe("open");
    store.update(open.id, { notes: "started" });
    expect(status(open.id)).toBe("in-progress");
    store.update(open.id, { status: "done" });
    store.update(open.id, { notes: "more" });
    expect(status(open.id)).toBe("done");
    store.update(open.id, { status: "open" });
    expect(status(open.id)).toBe("open");
    expect(status(store.duplicate(open.id)!.id)).toBe("open");
    store.update(open.id, { notes: "again", status: "open" });
    expect(status(open.id)).toBe("open");
  });
});
