import { readFileSync } from "node:fs";
import { render } from "svelte/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCheck, createLabel, labelKey } from "../linkParts";
import { DEFAULT_FEATURES } from "../features";
import { createTask, STATUSES } from "../model/task";
import { TaskStore } from "../store";
import { dragSource, dropOnDay, newTaskInit, startDrag } from "./dnd";
import Backlog from "./Backlog.svelte";
import Board from "./Board.svelte";
import DayCell from "./DayCell.svelte";
import Home from "./Home.svelte";
import HomeTask from "./HomeTask.svelte";
import Plan from "./Plan.svelte";
import TaskBoard from "./TaskBoard.svelte";
import TaskCard from "./TaskCard.svelte";

const menu = vi.hoisted(() => ({ items: [] as { title: string; click: () => void }[] }));
vi.mock("obsidian", () => ({
  setIcon: () => {},
  Component: class {},
  MarkdownRenderer: {},
  Menu: class {
    addItem(build: (item: unknown) => void) {
      const entry = { title: "", click: () => {} };
      const item = { setTitle: (t: string) => ((entry.title = t), item), setChecked: () => item, onClick: (f: () => void) => ((entry.click = f), item) };
      build(item);
      menu.items.push(entry);
    }
    showAtPosition() {}
  },
}));
vi.mock("./notesEditor", () => ({ mountNotesEditor: () => {} }));
vi.mock("./taskMenu", () => ({ showTaskMenu: () => {} }));

afterEach(() => vi.unstubAllGlobals());

const storeWith = (timeTracking: boolean) =>
  ({ features: { ...DEFAULT_FEATURES, timeTracking }, showVault: () => false, update: vi.fn() }) as unknown as TaskStore;
const html = (component: unknown, props: object) => render(component as never, { props: props as never }).body;
const row = (timeTracking: boolean, status: (typeof STATUSES)[number]) => {
  const task = { ...createTask({ title: "t", vault: "v", order: 1 }), status, targetDate: newTaskInit("home").targetDate! };
  return html(HomeTask, { task, store: storeWith(timeTracking), onopen: () => {} });
};

describe("Status control", () => {
  it("is only the pill on Home, with and without time tracking", () => {
    for (const status of STATUSES) {
      expect(row(false, status).match(/tb-ht-pillwrap/g)).toHaveLength(1);
      expect(row(false, status)).not.toMatch(/tb-link-check|tb-timer-btn/);
    }
    expect(row(true, "open")).toContain("tb-timer-btn");
  });

  it("opens a menu with every status from the icon, without the click reaching the row", () => {
    const listeners: Record<string, (e: unknown) => void> = {};
    vi.stubGlobal("createSpan", () => ({ dataset: {}, addEventListener: (n: string, f: (e: unknown) => void) => (listeners[n] = f), getBoundingClientRect: () => ({ left: 1, bottom: 2 }) }));
    const store = storeWith(false);
    createCheck(store, "id", "open");
    const event = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
    listeners.click(event);
    expect(event.stopPropagation).toHaveBeenCalled();
    expect(store.update).not.toHaveBeenCalled();
    expect(menu.items.map((i) => i.title)).toEqual(["Open", "In Progress", "Done"]);
    menu.items[1].click();
    expect(store.update).toHaveBeenCalledWith("id", { status: "in-progress" });
  });
});

describe("Home layout", () => {
  const home = () => html(Home, { store: storeWith(true), onopen: () => {} });

  it("has no greeting or date line", () => {
    expect(home()).not.toMatch(/Good (morning|afternoon|evening|night)|tb-home-date|<h2/);
  });

  it("has no quick-add row, shortcut hint or own New task button", () => {
    expect(home()).not.toMatch(/<input|Shortcuts|tb-home-add|tb-home-new|Add a task/);
  });

  it("hides the side panel at first and toggles it from the tab row, without a page header", () => {
    expect(home()).not.toContain("<header");
    expect(home()).not.toContain("tb-home-side");
    expect(html(Home, { store: storeWith(true), onopen: () => {}, sideOpen: true })).toContain("tb-home-side");
    const board = html(TaskBoard, { store: storeWith(true), onopen: () => {}, oncreate: () => {}, onsearch: () => {} });
    expect(board).not.toContain("tb-home-side");
    expect(board.slice(board.indexOf("<nav"), board.indexOf("</nav>"))).toMatch(/tb-tabs-side[^>]*title="Show side panel"[^>]*aria-expanded="false"/);
  });

  it("points the empty state at the plus button", () => {
    expect(home()).toContain("Add one with the plus button");
  });
});

describe("New task button", () => {
  it("sits once in the tab row", () => {
    const body = html(TaskBoard, { store: storeWith(true), onopen: () => {}, oncreate: () => {} });
    const tabs = body.slice(body.indexOf("<nav"), body.indexOf("</nav>"));
    expect(tabs).toContain("tb-tabs-new");
    expect(body.match(/aria-label="New task"/g)).toHaveLength(1);
  });

  it("shows only the plus icon, named by tooltip and aria-label", () => {
    const body = html(TaskBoard, { store: storeWith(true), onopen: () => {}, oncreate: () => {} });
    const [, attrs, content] = body.match(/<button class="tb-tabs-new"([^>]*)>(.*?)<\/button>/s)!;
    expect(attrs).toContain('title="New task" aria-label="New task"');
    expect(content).toContain("<span");
    expect(content.replace(/<[^>]*>/g, "").trim()).toBe("");
  });

  it("presets today on Home only", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 26, 12) });
    expect(newTaskInit("home")).toEqual({ targetDate: "2026-12-26" });
    expect(newTaskInit("plan")).toEqual({});
    expect(newTaskInit("board")).toEqual({});
    vi.useRealTimers();
  });
});

describe("Search button", () => {
  it("sits in the shared tab row right before New task", () => {
    const body = html(TaskBoard, { store: storeWith(true), onopen: () => {}, oncreate: () => {}, onsearch: () => {} });
    const tabs = body.slice(body.indexOf("<nav"), body.indexOf("</nav>"));
    expect(tabs).toMatch(/<button class="tb-tabs-search" title="Search tasks" aria-label="Search tasks">.*?<\/button>\s*<button class="tb-tabs-new"/);
  });
});

describe("Board", () => {
  it("has the columns Backlog, Open, In Progress and Done, each with its own add button", () => {
    const body = html(Board, { store: storeWith(false), onopen: () => {}, oncreate: () => {} });
    expect([...body.matchAll(/tb-column-title">([^<]+)</g)].map((m) => m[1])).toEqual(["Backlog", "Open", "In Progress", "Done"]);
    expect([...body.matchAll(/aria-label="Add task to ([^"]+)"/g)].map((m) => m[1])).toEqual(["Backlog", "Open", "In Progress", "Done"]);
  });
});

describe("Planner cards", () => {
  const task = { ...createTask({ title: "t", vault: "v", order: 1 }), status: "in-progress" as const, related: ["Customer", "Tag"] };
  const day = (store: TaskStore) => html(DayCell, { date: new Date(2026, 11, 30), tasks: [task], store, onopen: () => {}, oncreate: () => {}, pendingIds: new Set() });

  it("have the status pill in the week and in the month", () => {
    for (const compact of [false, true]) {
      const body = html(DayCell, { date: new Date(2026, 11, 30), tasks: [task], store: storeWith(false), onopen: () => {}, oncreate: () => {}, pendingIds: new Set(), compact });
      expect(body).toContain("tb-ht-pillwrap");
      expect(body).not.toContain("tb-status-bar");
    }
  });

  it("show Related only while the feature is on", () => {
    expect(day(storeWith(false)).match(/class="tb-related"/g)).toHaveLength(2);
    const off = { ...storeWith(false), features: { ...DEFAULT_FEATURES, category: false } } as unknown as TaskStore;
    expect(day(off)).not.toContain("tb-related");
  });

  it("show the status as text for screen readers where the control is off (board)", () => {
    const card = html(TaskCard, { task, store: storeWith(false), onopen: () => {}, showStatus: false });
    expect(card).not.toContain("tb-ht-pillwrap");
    expect(card).toMatch(/tb-sr-only">, status: In progress</i);
  });

  it("show the status pill in the backlog, but no vault", () => {
    const card = html(TaskCard, { task, store: { ...storeWith(false), showVault: () => true } as unknown as TaskStore, onopen: () => {} });
    expect(card).toContain("tb-ht-pillwrap");
    expect(card).not.toContain("tb-sr-only");
    expect(card).not.toContain("tb-vault");
  });
});

describe("Tasks over several days", () => {
  const trip = { ...createTask({ title: "Trip", vault: "v", order: 1, targetDate: "2026-12-30", targetTime: "13:00", targetEndDate: "2027-01-02", targetEndTime: "15:00" }) };
  const time = (body: string) => body.match(/class="tb-at[^>]*>([^<]*)</)?.[1];

  it("show the start time on the first planner day, the end time on the last and none in between", () => {
    const shown = [30, 31, 33].map((d) =>
      time(html(DayCell, { date: new Date(2026, 11, d), tasks: [trip], store: storeWith(false), onopen: () => {}, oncreate: () => {}, pendingIds: new Set() })),
    );
    expect(shown).toEqual(["13:00", undefined, "→ 15:00"]);
    expect(time(html(TaskCard, { task: trip, store: storeWith(false), onopen: () => {} }))).toBe("13:00");
  });

  it("can be tracked on every day of the range, and are red only after it", () => {
    const on = (day: number) => {
      vi.useFakeTimers({ now: new Date(2026, 11, day, 12) });
      const body = html(HomeTask, { task: trip, store: storeWith(true), onopen: () => {} });
      vi.useRealTimers();
      return [body.includes("tb-timer-btn"), body.includes("is-overdue")];
    };
    expect([29, 30, 31, 33, 34].map(on)).toEqual([[false, false], [true, false], [true, false], [true, false], [false, true]]);
  });

  it("show the range on task links, and a changed end changes the link", () => {
    const make = (o: any = {}): any => ({ ...o, children: [], dataset: {}, createSpan(c: any) { const el = make(c); this.children.push(el); return el; }, addEventListener: () => {} });
    vi.stubGlobal("createSpan", make);
    const text = (store: TaskStore) => (createLabel({} as never, store, trip) as any).children[0].children[1].text;
    expect(text(storeWith(false))).toBe("30.12.2026 13:00 → 02.01.2027 15:00");
    const off = { ...DEFAULT_FEATURES, targetTime: false };
    expect(text({ features: off } as TaskStore)).toBe("30.12.2026 → 02.01.2027");
    const key = labelKey(trip, DEFAULT_FEATURES);
    expect(labelKey({ ...trip, targetEndDate: "2027-01-03" }, DEFAULT_FEATURES)).not.toBe(key);
    expect(labelKey({ ...trip, targetEndTime: "16:00" }, DEFAULT_FEATURES)).not.toBe(key);
  });

  it("move by the days between two planner days when dropped, and start on the day when dragged from elsewhere", () => {
    const local = { id: "local", kind: "local", vault: "v", adapter: { save: async () => {} } };
    const store = new TaskStore({ thisVault: () => "v", route: () => local } as never);
    const drop = (from: string, on: string) => {
      const { id } = store.create({ title: "Trip", targetDate: "2026-12-30", targetEndDate: "2027-01-02" });
      startDrag({} as DragEvent, id, from);
      dropOnDay({} as DragEvent, store, on);
      expect(dragSource()).toBe("");
      return [store.get(id)!.targetDate, store.get(id)!.targetEndDate];
    };
    expect(drop("2026-12-31", "2027-01-04")).toEqual(["2027-01-03", "2027-01-06"]);
    expect(drop("2027-01-02", "2027-01-01")).toEqual(["2026-12-29", "2027-01-01"]);
    for (const from of ["", "today"]) expect(drop(from, "2027-01-04")).toEqual(["2027-01-04", "2027-01-07"]);
  });

  it("have a handle for the start on the first planner day and for the end on the last, and none elsewhere", () => {
    const handles = (task: typeof trip, d: number, compact: boolean) =>
      [...html(DayCell, { date: new Date(2026, 11, d), tasks: [task], store: storeWith(false), onopen: () => {}, oncreate: () => {}, pendingIds: new Set(), compact }).matchAll(/class="tb-resize is-(\w+)" aria-hidden="true" data-ignore-swipe="true"/g)].map((m) => m[1]);
    for (const compact of [false, true]) {
      expect([30, 31, 33].map((d) => handles(trip, d, compact))).toEqual([["start"], [], ["end"]]);
      expect(handles({ ...trip, targetEndDate: "" }, 30, compact)).toEqual(["start", "end"]);
    }
    const store = { ...storeWith(false), byColumn: () => [trip], backlog: () => [trip], all: () => [trip], isPending: () => false, subscribe: () => () => {} } as unknown as TaskStore;
    for (const view of [Board, Backlog, Home]) expect(html(view, { store, onopen: () => {}, oncreate: () => {} })).not.toContain("tb-resize");
    expect(html(TaskCard, { task: trip, store, onopen: () => {} }) + html(HomeTask, { task: trip, store, onopen: () => {} })).not.toContain("tb-resize");
  });

  it("tint the days they cover while a handle is dragged", () => {
    const tinted = (resizing?: string) => html(DayCell, { date: new Date(2026, 11, 31), tasks: [trip], store: storeWith(false), onopen: () => {}, oncreate: () => {}, pendingIds: new Set(), resizing }).includes("is-resized");
    expect([tinted(trip.id), tinted("other"), tinted()]).toEqual([true, false, false]);
  });

  it("remember the planner day a drag started on", async () => {
    const { dragSource, endDrag } = await import("./dnd");
    startDrag({} as DragEvent, trip.id, "2026-12-31");
    expect(dragSource()).toBe("2026-12-31");
    endDrag();
    expect(dragSource()).toBe("");
  });
});

describe("Planner days", () => {
  const store = { ...storeWith(false), scheduledByDay: () => new Map(), isPending: () => false, subscribe: () => () => {} } as unknown as TaskStore;
  const css = readFileSync("styles.css", "utf8");
  const narrow = css.match(/@container \(max-width: 760px\) \{\n  \.tb-week .*?\n\}/s)![0];

  it("have one row of weekday names above the seven cells of the week", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 30, 12) });
    const body = html(Plan, { store, onopen: () => {}, oncreate: () => {} });
    vi.useRealTimers();
    expect(body.match(/tb-month-head/g)).toHaveLength(1);
    const head = body.slice(body.indexOf("tb-month-head"), body.indexOf('class="tb-week"'));
    expect([...head.matchAll(/<span>(\w+)<\/span>/g)].map((m) => m[1])).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    expect(body.match(/class="tb-day-head"/g)).toHaveLength(7);
    expect(body.match(/class="tb-day [^"]*is-today/g)).toHaveLength(1);
    expect(body).not.toContain("is-compact");
  });

  it("show weekday and day number the same way in week and month, with the full date as name", () => {
    for (const compact of [false, true]) {
      const body = html(DayCell, { date: new Date(2026, 11, 28), tasks: [], store, onopen: () => {}, oncreate: () => {}, pendingIds: new Set(), compact });
      expect(body).toContain('<span class="tb-day-label"><span class="tb-day-weekday">Mon</span> 28</span>');
      expect(body).toMatch(/aria-label="Monday,? 28 December 2026"/);
      expect(body).toContain("tb-day-add");
    }
  });

  it("have resize handles on the sides, and above and below the card where they are stacked", () => {
    expect(css.replace(narrow, "")).toMatch(/\.tb-resize \{[^}]*cursor: ew-resize;\s*touch-action: none;/);
    expect(narrow).toMatch(/\.tb-resize \{[^}]*cursor: ns-resize;/);
    expect(css.match(/touch-action/g)).toHaveLength(1);
  });

  it("swap the row of names for the weekday in the cell in narrow panes", () => {
    expect(css.replace(narrow, "")).toContain(".tb-day-weekday { display: none; }");
    expect(narrow).toContain(".tb-month-head { display: none; }");
    expect(narrow).toContain(".tb-day-weekday { display: inline; }");
  });
});
