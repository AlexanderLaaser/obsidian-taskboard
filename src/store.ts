import { DEFAULT_FEATURES, type Features } from "./features";
import { byPriorityOn } from "./model/home";
import { coversDay, shiftDay, startOn, type DueRange } from "./model/range";
import { createTask, elapsedSeconds, localTimestamp, newId, dateKey, orderBetween, projectLine, withTitleAlias, STATUSES, type NewTask, type Task, type Status } from "./model/task";
import { isOutbox, type Backend, type Source } from "./storage/adapter";

export type TaskPatch = Partial<
  Pick<Task, "title" | "status" | "priority" | "vault" | "project" | "targetDate" | "targetTime" | "targetEndDate" | "targetEndTime" | "timeSpent" | "timerStart" | "order" | "notes">
>;

export type NewTaskInput = Omit<NewTask, "vault" | "order"> & { vault?: string; order?: number };

/** The board's columns: open tasks without a date are the backlog, every other task is in the column of its status. */
export const COLUMNS = ["backlog", ...STATUSES] as const;
export type Column = (typeof COLUMNS)[number];

const columnOf = (q: Task): Column => (q.status === "open" && q.targetDate === "" ? "backlog" : q.status);

/** What makes a new task appear in `column`: Backlog has no date, Open gets today's. */
export function columnPreset(column: Column): { status: Status; targetDate?: string } {
  if (column === "backlog") return { status: "open", targetDate: "" };
  return column === "open" ? { status: "open", targetDate: dateKey(new Date()) } : { status: column };
}

/** In-memory index of all tasks across sources; writes go through to the right adapter, in order. */
export class TaskStore {
  private tasks = new Map<string, Task>();
  private owner = new Map<string, Source>();
  private listeners = new Set<() => void>();
  private writeQueue: Promise<void> = Promise.resolve();
  /** Which optional properties are enabled (set by the plugin from its settings). */
  features: Features = { ...DEFAULT_FEATURES };

  constructor(private backend: Backend, private onError: (error: unknown) => void = console.error) {}

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // ---------- loading ----------

  async load(): Promise<void> {
    await this.writeQueue;
    const loaded = await Promise.all(
      this.backend.sources().map(async (source) => {
        try {
          return { source, list: await source.adapter.loadAll() };
        } catch (error) {
          this.onError(error);
          return { source, list: [] };
        }
      }),
    );

    const tasks = new Map<string, Task>();
    const owner = new Map<string, Source>();
    const leftovers: { source: Source; id: string }[] = [];
    // Outboxes first, so a real copy in an Items folder wins over a stale outbox copy.
    for (const { source, list } of [...loaded].sort((a, b) => Number(isOutbox(b.source)) - Number(isOutbox(a.source)))) {
      for (const task of list) {
        const previous = owner.get(task.id);
        if (previous && isOutbox(previous)) leftovers.push({ source: previous, id: task.id });
        tasks.set(task.id, task);
        owner.set(task.id, source);
      }
    }
    // A task file without a vault (e.g. written by hand or by another tool) belongs to this vault.
    const own = this.backend.thisVault();
    for (const [id, task] of tasks) {
      const source = owner.get(id);
      if (task.vault !== "" || !source || source.kind !== "local") continue;
      const fixed = { ...task, vault: own };
      tasks.set(id, fixed);
      this.enqueue(() => source.adapter.save(fixed));
    }
    this.tasks = tasks;
    this.owner = owner;
    this.notify();

    await this.deliver(leftovers);
    // After delivering, so a file that just left an outbox is not written back.
    for (const { source } of loaded) this.enqueue(() => source.adapter.migrate(this.onError));
  }

  /** Moves tasks out of outboxes to where they belong, and drops stale duplicates. */
  private async deliver(leftovers: { source: Source; id: string }[]): Promise<void> {
    let changed = false;
    for (const { source, id } of leftovers) {
      try {
        await source.adapter.remove(id);
      } catch (error) {
        this.onError(error);
      }
    }
    for (const [id, task] of this.tasks) {
      const from = this.owner.get(id);
      if (!from || !isOutbox(from)) continue;
      const target = this.backend.route(task.vault);
      if (target.id === from.id) continue;
      try {
        await target.adapter.save(task);
        await from.adapter.remove(id);
        this.owner.set(id, target);
        changed = true;
      } catch (error) {
        this.onError(error);
      }
    }
    if (changed) this.notify();
  }

  // ---------- reading ----------

  get(id: string): Task | undefined {
    return this.tasks.get(id);
  }

  /** Path of the task's file inside the open vault, or null when it lives elsewhere (another vault) or is not written yet. */
  filePath(id: string): string | null {
    return this.owner.get(id)?.adapter.pathOf?.(id) ?? null;
  }

  /** The task whose file is at `path` (inside the open vault), if any. */
  taskForPath(path: string): Task | undefined {
    for (const id of this.tasks.keys()) if (this.owner.get(id)?.adapter.pathOf?.(id) === path) return this.tasks.get(id);
    return undefined;
  }

  /** Resolves once all queued writes are done. */
  whenIdle(): Promise<void> {
    return this.writeQueue;
  }

  defaultVault(): string {
    return this.backend.thisVault();
  }

  /** True when more than one vault is configured: only then is the vault shown on tasks. */
  showVault(): boolean {
    return this.backend.vaultNames().length > 1;
  }

  vaults(): string[] {
    return this.backend.vaultNames();
  }

  /** True while a task waits in an outbox for the next sync/desktop run. */
  isPending(id: string): boolean {
    const source = this.owner.get(id);
    return !!source && isOutbox(source);
  }

  private sorted(list: Task[]): Task[] {
    return list.sort((a, b) => a.order - b.order || a.created.localeCompare(b.created));
  }

  /** Every task, unsorted. */
  all(): Task[] {
    return [...this.tasks.values()];
  }

  /** Tasks without a target date, in backlog order. */
  backlog(): Task[] {
    return this.sorted([...this.tasks.values()].filter((q) => q.targetDate === ""));
  }

  /** Tasks in the given board column, in order. */
  byColumn(column: Column): Task[] {
    return this.sorted([...this.tasks.values()].filter((q) => columnOf(q) === column));
  }

  /** Tasks whose due date or range covers `key` (YYYY-MM-DD): timed tasks first by time, then high priority first, then the manual order. `preview` replaces dates of one task without saving them. */
  forDay(key: string, preview?: { id: string } & Partial<DueRange>): Task[] {
    return [...this.tasks.values()].map((q) => (q.id === preview?.id ? { ...q, ...preview } : q)).filter((q) => coversDay(q, key)).sort(byPriorityOn(key));
  }

  /** The tasks of each of the given days that has any. Only these days are looked at, so a range without a sensible end costs nothing. */
  scheduledByDay(days: string[], preview?: { id: string } & Partial<DueRange>): Map<string, Task[]> {
    return new Map(days.map((day): [string, Task[]] => [day, this.forDay(day, preview)]).filter(([, list]) => list.length > 0));
  }

  /** Id of the task behind `id` in a board column, also when a filter hides it; null at the end. */
  nextInColumn(column: Column, id: string): string | null {
    const list = this.byColumn(column);
    return list[list.findIndex((q) => q.id === id) + 1]?.id ?? null;
  }

  /** Projects in use, optionally only those of one vault. */
  projects(vault?: string): string[] {
    const set = new Set<string>();
    for (const q of this.tasks.values()) if (q.project !== "" && (vault === undefined || q.vault === vault)) set.add(q.project);
    return [...set].sort((a, b) => a.localeCompare(b));
  }

  // ---------- writing ----------

  create(init: NewTaskInput): Task {
    const list = init.targetDate ? this.forDay(init.targetDate) : this.backlog();
    const task = createTask({
      ...init,
      vault: init.vault ?? this.backend.thisVault(),
      order: init.order ?? orderBetween(list.at(-1)?.order, undefined),
    });
    while (this.tasks.has(task.id)) task.id = newId(new Date());
    this.tasks.set(task.id, task);
    const target = this.backend.route(task.vault);
    this.owner.set(task.id, target);
    this.enqueue(() => target.adapter.save(task));
    this.notify();
    return task;
  }

  /** Creates a copy (same fields and notes) at the end of the same list. */
  duplicate(id: string): Task | undefined {
    const source = this.tasks.get(id);
    if (!source) return undefined;
    const copy = this.create({
      title: source.title,
      vault: source.vault,
      project: source.project,
      priority: source.priority,
      status: source.status,
      targetDate: source.targetDate,
      targetTime: source.targetTime,
      targetEndDate: source.targetEndDate,
      targetEndTime: source.targetEndTime,
      source: source.source,
    });
    if (source.notes !== "") this.update(copy.id, { notes: source.notes, status: source.status });
    return this.tasks.get(copy.id);
  }

  update(id: string, patch: TaskPatch): void {
    const current = this.tasks.get(id);
    if (!current) return;
    const next: Task = { ...current, ...patch, updated: localTimestamp(new Date()) };
    // Without a start there is no end.
    if (patch.targetDate === "" && current.targetDate !== "") next.targetEndDate = next.targetEndTime = "";
    // A task that changes vault leaves its old project behind, unless a new one is given.
    if (patch.vault !== undefined && patch.vault !== current.vault && patch.project === undefined) next.project = "";
    if (next.project !== current.project) next.projectLines = projectLine(next.project);
    // Writing notes starts an open task, unless the same change chooses a status.
    const notes = next.notes.trim();
    if (current.status === "open" && patch.status === undefined && notes !== "" && notes !== current.notes.trim()) next.status = "in-progress";
    next.extra = withTitleAlias(next.extra, next.title, current.title);
    this.tasks.set(id, next);

    const from = this.owner.get(id);
    if (next.vault !== current.vault) {
      // Only a deliberate vault change moves the file; renaming the own vault must not push tasks to the outbox.
      const to = this.backend.route(next.vault);
      this.owner.set(id, to);
      this.enqueue(async () => {
        await to.adapter.save(next);
        if (from && from.id !== to.id) await from.adapter.remove(id);
      });
    } else if (from) {
      this.enqueue(() => from.adapter.save(next));
    }
    this.notify();
  }

  /** Starts or stops the timer of a task. Timers are independent: any number can run at once. Starting one sets the task to in progress. */
  toggleTimer(id: string): void {
    const task = this.tasks.get(id);
    if (!task) return;
    const now = Date.now();
    if (task.timerStart !== "") this.update(id, { timeSpent: elapsedSeconds(task, now), timerStart: "" });
    else this.update(id, { timerStart: new Date(now).toISOString(), status: "in-progress" });
  }

  /** Deletion by the user: the file moves to the Deleted folder. */
  remove(id: string): void {
    const task = this.tasks.get(id);
    const from = this.owner.get(id);
    if (!task) return;
    this.tasks.delete(id);
    this.owner.delete(id);
    if (from)
      this.enqueue(async () => {
        try {
          await from.adapter.delete(id);
        } catch (error) {
          // The file stayed where it was, so the task stays on the board.
          this.tasks.set(id, task);
          this.owner.set(id, from);
          this.notify();
          throw error;
        }
      });
    this.notify();
  }

  /** Deleted tasks of all sources, newest change first. */
  async deleted(): Promise<{ task: Task; source: Source }[]> {
    await this.writeQueue;
    const lists = await Promise.all(
      this.backend.sources().map(async (source) => {
        try {
          return (await source.adapter.loadDeleted()).map((task) => ({ task, source }));
        } catch (error) {
          this.onError(error);
          return [];
        }
      }),
    );
    return lists.flat().sort((a, b) => b.task.updated.localeCompare(a.task.updated));
  }

  /** Moves a deleted task back into the source it was deleted from. */
  async restore(source: Source, id: string): Promise<void> {
    if (this.tasks.has(id)) return this.onError(new Error(`Task ${id} is already on the board`));
    this.enqueue(() => source.adapter.restore(id));
    await this.load();
  }

  /**
   * Plans a task for `key`, or sends it back to the backlog when `key` is empty. Goes to the end of that list.
   * `key` becomes the first day; with `from` (the day it was dragged from) the task moves by the days in between.
   */
  setDay(id: string, key: string, from = ""): void {
    const task = this.tasks.get(id);
    if (!task) return;
    const start = from === "" ? key : shiftDay(task.targetDate, from, key);
    if (task.targetDate === start) return;
    const list = (key === "" ? this.backlog() : this.forDay(key)).filter((q) => q.id !== id);
    this.update(id, { ...startOn(task, start), order: orderBetween(list.at(-1)?.order, undefined) });
  }

  /** Moves a task into a board column (= sets its status, and the date for Backlog and Open) in front of `beforeId`, or to the end when null. */
  moveToColumn(id: string, column: Column, beforeId: string | null): void {
    const list = this.byColumn(column).filter((q) => q.id !== id);
    const index = beforeId === null ? list.length : list.findIndex((q) => q.id === beforeId);
    if (index < 0) return;
    const task = this.tasks.get(id);
    if (!task) return;
    const { status, targetDate } = columnPreset(column);
    // Open keeps a date (or range) the task already has; Backlog clears it.
    const keep = targetDate === undefined || targetDate === task.targetDate || (column === "open" && task.targetDate !== "");
    const due = keep ? {} : startOn(task, targetDate);
    this.update(id, { status, ...due, order: orderBetween(list[index - 1]?.order, list[index]?.order) });
  }

  /** Moves a task into the backlog in front of `beforeId` (or to the end when null). */
  moveInBacklog(id: string, beforeId: string | null): void {
    const list = this.backlog().filter((q) => q.id !== id);
    const index = beforeId === null ? list.length : list.findIndex((q) => q.id === beforeId);
    if (index < 0) return;
    this.update(id, { targetDate: "", order: orderBetween(list[index - 1]?.order, list[index]?.order) });
  }

  private enqueue(task: () => Promise<void>): void {
    this.writeQueue = this.writeQueue.then(task).catch(this.onError);
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}
