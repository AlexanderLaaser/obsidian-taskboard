import { describe, expect, it } from "vitest";
import { createTask, type Task } from "./model/task";
import type { Backend, Source, SourceKind, StorageAdapter } from "./storage/adapter";
import { TaskStore } from "./store";

class MemAdapter implements StorageAdapter {
  data = new Map<string, Task>();
  async loadAll() {
    return [...this.data.values()].map((q) => ({ ...q }));
  }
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
  it("moves the file to the new vault and clears the category", async () => {
    const { backend, store } = setup();
    backend.externalOn = true;
    const q = store.create({ title: "Wandert", category: "haefele" });
    store.update(q.id, { vault: "work" });
    await store.load();
    expect(mem(backend.local).size).toBe(0);
    expect(mem(backend.extItems).get(q.id)).toMatchObject({ vault: "work", category: "" });
  });

  it("keeps the new category when one is given with the vault change", async () => {
    const { backend, store } = setup();
    backend.externalOn = true;
    const q = store.create({ title: "Wandert", category: "alt" });
    store.update(q.id, { vault: "work", category: "neu" });
    await store.load();
    expect(mem(backend.extItems).get(q.id)?.category).toBe("neu");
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
    const byDay = store.scheduledByDay();
    expect([...byDay.keys()].sort()).toEqual(["2026-12-01", "2026-12-02"]);
  });

  it("limits categories to the chosen vault", async () => {
    const { store } = setup();
    store.create({ title: "A", category: "privat-kat" });
    store.create({ title: "B", category: "arbeit-kat", vault: "work" });
    expect(store.categories("work")).toEqual(["arbeit-kat"]);
    expect(store.categories()).toEqual(["arbeit-kat", "privat-kat"]);
  });

  it("duplicates a task with its fields and notes under a new id", async () => {
    const { backend, store } = setup();
    const original = store.create({ title: "Report", category: "Work", priority: "high", targetDate: "2026-12-05" });
    store.update(original.id, { notes: "details", status: "in-progress" });
    const copy = store.duplicate(original.id)!;
    await store.load();
    expect(copy.id).not.toBe(original.id);
    expect(store.get(copy.id)).toMatchObject({ title: "Report", category: "Work", priority: "high", targetDate: "2026-12-05", status: "in-progress", notes: "details" });
    expect(mem(backend.local).has(copy.id)).toBe(true);
    expect(store.forDay("2026-12-05")).toHaveLength(2);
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
    const own = store.create({ title: "Eigen", status: "on-hold" });
    const parked = store.create({ title: "Geparkt", vault: "work" });
    store.remove(own.id);
    store.remove(parked.id);
    const deleted = await store.deleted();
    expect(deleted.map((d) => d.source.id).sort()).toEqual(["local", "outbox"]);
    for (const d of deleted) await store.restore(d.source, d.task.id);
    expect(store.get(own.id)?.status).toBe("on-hold");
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
