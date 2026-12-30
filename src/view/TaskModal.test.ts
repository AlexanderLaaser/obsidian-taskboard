import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TaskModal } from "./TaskModal";
import { mountNotesEditor } from "./notesEditor";
import { popupPosition } from "./whenPopup";

// Just enough DOM for the dialog: every element accepts anything and remembers its listeners.
const { elements, element, doc, keymap } = vi.hoisted(() => {
  const elements: any[] = [];
  const element = (tag = "div", opts: any = {}): any => {
    const el: any = { tag, value: opts.value ?? "", cls: opts.cls, text: opts.text, attr: opts.attr ?? {}, children: [], style: {}, dataset: {}, listeners: {} as Record<string, () => void> };
    const add = (t: string, o?: any) => {
      const child = element(t, o);
      child.offsetTop = el.children.length * 20;
      child.remove = () => el.children.splice(el.children.indexOf(child), 1);
      el.children.push(child);
      return child;
    };
    el.options = el.children;
    el.addEventListener = (type: string, listener: () => void) => (el.listeners[type] = listener);
    el.createDiv = (o?: any) => add("div", o);
    el.createSpan = (o?: any) => add("span", o);
    el.createEl = add;
    el.empty = () => (el.children.length = 0);
    el.setText = (text: string) => (el.text = text);
    el.contains = (other: any) => el === other || el.children.some((c: any) => c.contains(other));
    el.focus = () => (doc.activeElement = el);
    el.getBoundingClientRect = () => ({ left: 0, top: 0, bottom: 0 });
    el.hide = el.toggle = el.addClass = () => {};
    el.ownerDocument = doc;
    elements.push(el);
    return el;
  };
  // Document and window in one, with the listeners that are currently registered
  const doc: any = { listeners: {}, activeElement: null, innerWidth: 800, innerHeight: 600 };
  doc.addEventListener = (type: string, listener: unknown) => (doc.listeners[type] = listener);
  doc.removeEventListener = (type: string, listener: unknown) => doc.listeners[type] === listener && delete doc.listeners[type];
  doc.defaultView = doc;
  doc.body = element();
  const scopes: any[] = [];
  const keymap = { scopes, pushScope: (s: any) => scopes.push(s), popScope: (s: any) => scopes.splice(scopes.indexOf(s), 1) };
  return { elements, element, doc, keymap };
});
vi.mock("obsidian", () => ({
  AbstractInputSuggest: class {},
  Modal: class {
    modalEl = element();
    titleEl = element();
    contentEl = element();
    app = { vault: { getMarkdownFiles: () => [] }, metadataCache: {}, keymap };
    close() {}
  },
  Platform: { isMobile: false },
  Scope: class {
    keys: Record<string, () => unknown> = {};
    register(_: string[], key: string, handler: () => unknown) {
      this.keys[key] = handler;
    }
  },
  setIcon: () => {},
}));
const editor = { focus: vi.fn(), setCursor: vi.fn(), destroy: vi.fn() };
vi.mock("./notesEditor", () => ({ mountNotesEditor: vi.fn(() => editor) }));
vi.mock("./taskMenu", () => ({ openTaskFile: vi.fn() }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 29, 0, 30));
  vi.stubGlobal("window", globalThis);
  vi.clearAllMocks();
  elements.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function open(task: { status?: string; notes?: string; targetDate?: string; targetTime?: string } | null, features = {}) {
  const stored = task && { id: "t", title: "T", status: "open", priority: "medium", vault: "V", related: [], targetDate: "", targetTime: "", notes: "Intro", created: "", timeSpent: 0, timerStart: "", ...task };
  const store = {
    get: () => stored ?? undefined,
    update: vi.fn(),
    create: vi.fn(),
    remove: vi.fn(),
    features,
    vaults: () => ["V"],
    defaultVault: () => "V",
    showVault: () => false,
    all: () => [],
    related: () => [],
  };
  const modal = new TaskModal({} as never, store as never, stored ? "t" : null);
  modal.onOpen();
  const [, , shown, onChange] = vi.mocked(mountNotesEditor).mock.calls[0];
  return { modal, store, shown, onChange };
}

it("shows today's heading with the cursor below it for every task that is not done", () => {
  for (const status of ["open", "in-progress", "on-hold"]) {
    vi.clearAllMocks();
    expect(open({ status }).shown).toBe("Intro\n\n## 2026-12-29\n");
    expect(editor.setCursor).toHaveBeenCalledWith(3);
    expect(editor.focus).not.toHaveBeenCalled();
  }
});

it("adds nothing to done and new tasks", () => {
  for (const [task, notes] of [[{ status: "done" }, "Intro"], [null, ""]] as const) {
    vi.clearAllMocks();
    expect(open(task).shown).toBe(notes);
    expect(editor.setCursor).not.toHaveBeenCalled();
  }
});

it("does not add a second heading, and puts the cursor on the empty line of today's section", () => {
  expect(open({ notes: "## 2026-12-29\ntext" }).shown).toBe("## 2026-12-29\ntext\n");
  expect(editor.setCursor).toHaveBeenCalledWith(2);
});

it("does not save the heading on close or with other field changes", () => {
  const untouched = open({});
  untouched.modal.onClose();
  expect(untouched.store.update).not.toHaveBeenCalled();

  vi.clearAllMocks();
  elements.length = 0;
  const { modal, store } = open({});
  const title = elements.find((el) => el.tag === "input");
  title.value = "New title";
  title.listeners.input();
  const status = elements.find((el) => el.tag === "select");
  status.value = "done";
  status.listeners.change();
  modal.onClose();
  expect(store.update.mock.calls).toEqual([["t", { title: "New title", status: "done" }]]);
  expect(mountNotesEditor).toHaveBeenCalledTimes(1);
});

it("saves the notes including the heading once they are edited", () => {
  const { modal, store, onChange } = open({});
  onChange("Intro\n\n## 2026-12-29\ndone today");
  modal.onClose();
  expect(store.update).toHaveBeenCalledWith("t", { notes: "Intro\n\n## 2026-12-29\ndone today" });
});

it("does not save the heading when an untouched task is deleted", () => {
  const { store } = open({});
  elements.filter((el) => el.tag === "button").at(-1).listeners.click();
  expect(store.remove).toHaveBeenCalledWith("t");
  expect(store.update).not.toHaveBeenCalled();
});

/** The due field of an open dialog with everything the tests need from its popup. */
function openWhen(task: { targetDate?: string; targetTime?: string }, features = { targetTime: true }) {
  doc.body.children.length = 0;
  const { modal, store } = open(task, features);
  const all = (el: any): any[] => [el, ...el.children.flatMap(all)];
  // Some ICU versions put a comma behind the weekday.
  const name = (el: any) => (el.attr["aria-label"] ?? el.children.find((c: any) => c.cls === "tb-sr-only")?.text)?.replace(",", "");
  const labelled = (root: any, label: string) => all(root).find((el) => name(el) === label);
  const field = (label: string) => labelled((modal as any).contentEl, label);
  const popup = () => doc.body.children[0];
  const event = (init = {}) => ({ preventDefault: vi.fn(), ...init });
  const inPopup = (label: string) => labelled(popup(), label);
  return {
    modal,
    store,
    field,
    popup,
    inPopup,
    click: (label: string) => {
      const e = event();
      field(label).listeners.click(e);
      return e;
    },
    key: (el: any, key: string, init = {}) => {
      const e = event({ key, ...init });
      el.listeners.keydown(e);
      return e;
    },
    pickTime: (label: string, value: string) => {
      inPopup(label).value = value;
      inPopup(label).listeners.change();
    },
    month: () => all(popup()).find((el) => el.attr.id === "tb-when-month").text,
    marked: (attr: string, value: string) => all(popup()).filter((el) => el.attr[attr] === value).map(name),
    focused: () => name(doc.activeElement),
  };
}

it("opens one popup with calendar and time from the date and the time part, not the browser's picker", () => {
  for (const label of ["Due date", "Due time"]) {
    const w = openWhen({});
    expect(w.click(label).preventDefault).toHaveBeenCalled();
    w.click("Due date");
    expect(doc.body.children).toHaveLength(1);
    expect(w.inPopup("Tuesday 29 December 2026")).toBeDefined();
    expect(w.inPopup("Hour").children).toHaveLength(24);
    w.modal.onClose();
  }
});

it("shows the current values and today, and changes months", () => {
  const w = openWhen({ targetDate: "2027-01-15", targetTime: "14:37" });
  w.click("Due date");
  expect(w.month()).toBe("January 2027");
  expect(w.marked("aria-pressed", "true")).toEqual(["Friday 15 January 2027"]);
  expect([w.inPopup("Hour").value, w.inPopup("Minute").value]).toEqual(["14", "37"]);
  w.inPopup("Previous month").listeners.click();
  expect(w.month()).toBe("December 2026");
  expect(w.marked("aria-current", "date")).toEqual(["Tuesday 29 December 2026"]);
  w.inPopup("Next month").listeners.click();
  expect(w.month()).toBe("January 2027");
  w.modal.onClose();

  const empty = openWhen({});
  empty.click("Due date");
  expect(empty.month()).toBe("December 2026");
  expect(empty.marked("aria-pressed", "true")).toEqual([]);
  empty.modal.onClose();
});

it("sets date and time in the same popup", () => {
  const w = openWhen({});
  w.click("Due date");
  w.inPopup("Thursday 31 December 2026").listeners.click();
  expect(w.field("Due date").value).toBe("2026-12-31");
  expect(w.marked("aria-pressed", "true")).toEqual(["Thursday 31 December 2026"]);
  w.pickTime("Hour", "14");
  expect(w.field("Due time").value).toBe("14:00");
  w.pickTime("Minute", "45");
  expect(w.field("Due time").value).toBe("14:45");
  vi.advanceTimersByTime(400);
  expect(w.store.update.mock.calls).toEqual([["t", { targetDate: "2026-12-31", targetTime: "14:45" }]]);
  expect(w.popup()).toBeDefined();
  w.modal.onClose();
});

it("keeps date and time independent; clearing or typing shows in the open popup", () => {
  const w = openWhen({ targetDate: "2026-12-31", targetTime: "14:37" });
  w.click("Due time");
  w.field("Clear date (back to backlog)").listeners.click();
  expect(w.marked("aria-pressed", "true")).toEqual([]);
  expect(w.inPopup("Hour").value).toBe("14");
  w.field("Clear time").listeners.click();
  expect(w.inPopup("Hour").value).toBe("");
  expect(w.inPopup("Minute").disabled).toBe(true);
  w.pickTime("Hour", "09");
  w.field("Due date").value = "2027-02-01";
  w.field("Due date").listeners.change();
  expect(w.month()).toBe("February 2027");
  w.field("Clear date (back to backlog)").listeners.click();
  w.modal.onClose();
  expect(w.store.update).toHaveBeenCalledWith("t", { targetDate: "", targetTime: "09:00" });
});

it("closes the popup on Escape, outside clicks and with the dialog, and leaves nothing behind", () => {
  const w = openWhen({});
  const closeDialog = vi.spyOn(w.modal, "close");
  const ways: (() => void)[] = [
    () => expect(keymap.scopes.at(-1).keys.Escape()).toBe(false),
    () => doc.listeners.pointerdown({ type: "pointerdown", target: element() }),
    () => w.modal.onClose(),
  ];
  for (const close of ways) {
    w.click("Due date");
    doc.listeners.pointerdown({ type: "pointerdown", target: w.inPopup("Hour") });
    doc.listeners.pointerdown({ type: "pointerdown", target: w.field("Due time") });
    expect(w.popup()).toBeDefined();
    close();
    expect(w.popup()).toBeUndefined();
    expect(doc.listeners).toEqual({});
    expect(keymap.scopes).toEqual([]);
  }
  expect(closeDialog).not.toHaveBeenCalled();
});

it("shows only the calendar when due time is switched off", () => {
  const w = openWhen({}, { targetTime: false });
  w.click("Due date");
  expect(w.inPopup("Tuesday 29 December 2026")).toBeDefined();
  expect(w.inPopup("Hour")).toBeUndefined();
  w.modal.onClose();
});

it("is keyboard operable: Space or Alt+Down enters, arrows move across months, typing digits is untouched", () => {
  const w = openWhen({ targetDate: "2026-12-31" });
  const input = w.field("Due date");
  expect(w.key(input, "3").preventDefault).not.toHaveBeenCalled();
  expect(w.popup()).toBeUndefined();
  expect(w.key(input, "ArrowDown", { altKey: true }).preventDefault).toHaveBeenCalled();
  expect(w.focused()).toBe("Thursday 31 December 2026");
  const grid = w.popup().children[0].children[1];
  w.key(grid, "ArrowRight");
  expect(w.month()).toBe("January 2027");
  expect(w.focused()).toBe("Friday 1 January 2027");
  w.key(grid, "ArrowUp");
  expect(w.focused()).toBe("Friday 25 December 2026");
  expect(input.value).toBe("2026-12-31");
  keymap.scopes.at(-1).keys.Escape();
  expect(doc.activeElement).toBe(input);
});

it("keeps the popup inside the window", () => {
  const size = { width: 300, height: 250 };
  const view = { width: 800, height: 600 };
  expect(popupPosition({ left: 100, top: 100, bottom: 128 }, size, view)).toEqual({ left: 100, top: 132 });
  expect(popupPosition({ left: 700, top: 500, bottom: 528 }, size, view)).toEqual({ left: 492, top: 246 });
  expect(popupPosition({ left: 100, top: 100, bottom: 128 }, size, { width: 300, height: 300 })).toEqual({ left: 8, top: 42 });
});

it("opens the hours at 08 with ten rows, or at a selected hour outside of them", () => {
  for (const [targetTime, first] of [["", 8], ["14:30", 8], ["17:00", 8], ["06:00", 6], ["18:00", 18]] as const) {
    const w = openWhen({ targetTime });
    w.click("Due time");
    expect(w.inPopup("Hour").attr.size).toBe("10");
    expect(w.inPopup("Hour").scrollTop).toBe(first * 20);
    w.modal.onClose();
  }
});

it("offers ten-minute steps and quarters, plus the current minute while it is another one", () => {
  const w = openWhen({ targetTime: "14:37" });
  w.click("Due time");
  const minutes = () => w.inPopup("Minute").children.map((o: any) => o.value).join(" ");
  expect(minutes()).toBe("00 10 15 20 30 37 40 45 50");
  expect(w.inPopup("Minute").value).toBe("37");
  w.pickTime("Hour", "09");
  expect(w.field("Due time").value).toBe("09:37");
  expect(minutes()).toContain("37");
  w.pickTime("Minute", "15");
  expect(w.field("Due time").value).toBe("09:15");
  expect(minutes()).toBe("00 10 15 20 30 40 45 50");
  w.modal.onClose();
});

it("gives the days their full date as hidden text, not as an aria-label that Obsidian shows as a tooltip", () => {
  const w = openWhen({});
  w.click("Due date");
  const day = w.inPopup("Tuesday 29 December 2026");
  expect(day.attr["aria-label"]).toBeUndefined();
  expect(day.children[0]).toMatchObject({ text: "29", attr: { "aria-hidden": "true" } });
  w.modal.onClose();
});
