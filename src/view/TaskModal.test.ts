import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TaskModal } from "./TaskModal";
import { mountNotesEditor } from "./notesEditor";
import { popupPosition } from "./whenPopup";

// Just enough DOM for the dialog: every element accepts anything and remembers its listeners.
const { elements, element, doc, keymap, platform } = vi.hoisted(() => {
  const elements: any[] = [];
  const element = (tag = "div", opts: any = {}): any => {
    const el: any = { tag, value: opts.value ?? "", cls: opts.cls, classes: new Set<string>(), hidden: false, text: opts.text, attr: opts.attr ?? {}, children: [], style: {}, dataset: {}, listeners: {} as Record<string, () => void> };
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
    // Like in the browser, the field that loses the focus hears about it before the new one has it.
    el.focus = () => {
      const old = doc.activeElement;
      doc.activeElement = null;
      if (old !== el) old?.listeners.blur?.();
      doc.activeElement = el;
    };
    el.insertBefore = (child: any, before: any) => {
      const index = el.children.indexOf(before);
      child.remove();
      el.children.splice(index, 0, child);
    };
    el.getBoundingClientRect = () => ({ left: 0, top: 0, bottom: 0 });
    el.hide = () => {};
    el.setAttribute = (name: string, value: string) => (el.attr[name] = value);
    el.toggle = (show: boolean) => (el.hidden = !show);
    el.addClass = (cls: string) => el.classes.add(cls);
    el.toggleClass = (cls: string, on: boolean) => (on ? el.classes.add(cls) : el.classes.delete(cls));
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
  return { elements, element, doc, keymap, platform: { isMobile: false, isPhone: false } };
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
  Platform: platform,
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

function open(task: { status?: string; notes?: string; targetDate?: string; targetTime?: string; targetEndDate?: string; targetEndTime?: string; project?: string } | null, features = {}, init = {}) {
  const stored = task && { id: "t", title: "T", status: "open", priority: "medium", vault: "V", project: "", targetDate: "", targetTime: "", targetEndDate: "", targetEndTime: "", notes: "Intro", created: "", timeSpent: 0, timerStart: "", ...task };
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
    projects: () => ["Acme"],
  };
  const modal = new TaskModal({} as never, store as never, stored ? "t" : null, init);
  modal.onOpen();
  const [, , shown, onChange] = vi.mocked(mountNotesEditor).mock.calls[0];
  return { modal, store, shown, onChange };
}

it("shows today's heading with the cursor below it for every task that is not done", () => {
  for (const status of ["open", "in-progress"]) {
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

type Due = { targetDate?: string; targetTime?: string; targetEndDate?: string; targetEndTime?: string };

/** The due field of an open dialog with everything the tests need from its popup. */
function openWhen(task: Due | null, features = { targetTime: true }) {
  doc.body.children.length = 0;
  const { modal, store } = open(task, features);
  const all = (el: any): any[] => [el, ...el.children.flatMap(all)];
  // Some ICU versions put a comma behind the weekday.
  const name = (el: any) => (el.attr["aria-label"] ?? el.children.find((c: any) => c.cls === "tb-sr-only")?.text)?.replace(/^(\w+day),/, "$1");
  const labelled = (root: any, label: string) => all(root).find((el) => name(el) === label);
  const row = () => labelled((modal as any).contentEl, "Due date");
  const clear = () => labelled((modal as any).contentEl, "Clear date (back to backlog)");
  const popup = () => doc.body.children[0];
  const inPopup = (label: string) => labelled(popup(), label);
  const switchOf = (label: string) => all(popup()).find((el) => el.tag === "label" && el.children[0].text === label)?.children[1];
  const type = (label: string, value: string) => (inPopup(label).value = value);
  return {
    modal,
    store,
    row,
    /** The text of the row, with the non-breaking spaces as normal ones. */
    text: () => all(row().children[1]).map((el) => el.text ?? "").join("").replaceAll("\u00a0", " "),
    clear,
    popup,
    inPopup,
    all: () => all(popup()),
    openPopup: () => row().listeners.click(),
    pickDay: (label: string) => inPopup(label).listeners.click(),
    pickTime: (label: string, value: string) => {
      inPopup(label).value = value;
      inPopup(label).listeners.change();
    },
    switchOf,
    flip: (label: string) => {
      switchOf(label).checked = !switchOf(label).checked;
      switchOf(label).listeners.change();
    },
    type,
    leave: (label: string) => inPopup(label).listeners.blur(),
    activate: (side: string) => all(popup()).filter((el) => el.cls === "tb-when-field")[side === "start" ? 0 : 1].listeners.focusin(),
    active: () => all(popup()).filter((el) => el.cls === "tb-when-field").findIndex((el) => el.classes.has("is-active")) === 0 ? "start" : "end",
    key: (el: any, key: string, init = {}) => {
      const e = { preventDefault: vi.fn(), key, ...init };
      el.listeners.keydown(e);
      return e;
    },
    month: () => all(popup()).find((el) => el.attr.id === "tb-when-month").text,
    marked: (attr: string, value: string) => all(popup()).filter((el) => el.attr[attr] === value).map(name),
    focused: () => name(doc.activeElement),
    /** Everything saved so far, as one patch. */
    saved: () => {
      vi.advanceTimersByTime(400);
      return Object.assign({}, ...store.update.mock.calls.map(([, patch]: any) => patch));
    },
  };
}

it("shows the due date as text: a range, Empty, a time without a date, and no end that does not count", () => {
  const text = (task: Due, features?: { targetTime: boolean }) => openWhen(task, features).text();
  const trip = { targetDate: "2027-01-02", targetTime: "13:00", targetEndDate: "2027-01-16", targetEndTime: "13:00" };
  expect(text(trip)).toBe("2 Jan 2027 13:00 → 16 Jan 2027 13:00");
  expect(text(trip, { targetTime: false })).toBe("2 Jan 2027 → 16 Jan 2027");
  expect(text({})).toBe("Empty");
  expect(text({ targetTime: "14:30" })).toBe("14:30");
  expect(text({ ...trip, targetEndDate: "2026-12-01" })).toBe("2 Jan 2027 13:00");
  expect(text({ ...trip, targetEndDate: "soon" })).toBe("2 Jan 2027 13:00");
});

it("opens one popup with calendar and time from the row, which is a button (Enter and Space), and focuses the calendar", () => {
  const w = openWhen({});
  expect(w.row()).toMatchObject({ tag: "button", attr: { "aria-haspopup": "dialog" } });
  w.openPopup();
  w.openPopup();
  expect(doc.body.children).toHaveLength(1);
  expect(w.popup().attr.role).toBe("dialog");
  expect(w.focused()).toBe("Tuesday 29 December 2026");
  expect(w.inPopup("Hour").children).toHaveLength(24);
  w.modal.onClose();
});

it("keeps the browser's own picker closed", () => {
  const w = openWhen({ targetDate: "2027-01-02", targetTime: "13:00" });
  w.openPopup();
  for (const label of ["Start date", "Start time"]) {
    const input = w.inPopup(label);
    const click = { preventDefault: vi.fn() };
    input.listeners.click(click);
    expect(click.preventDefault).toHaveBeenCalled();
    for (const [key, init] of [[" ", {}], ["F4", {}], ["ArrowDown", { altKey: true }]] as const) {
      doc.activeElement = input;
      expect(w.key(input, key, init).preventDefault).toHaveBeenCalled();
      expect(w.focused()).toBe("Saturday 2 January 2027");
    }
    expect(w.key(input, "3").preventDefault).not.toHaveBeenCalled();
  }
  w.modal.onClose();
});

it("moves the focus from a typed field to a day that is still in the calendar", () => {
  const ways: ((w: ReturnType<typeof openWhen>, input: any) => void)[] = [
    (w, input) => w.key(input, " "),
    (w, input) => w.key(input, "F4"),
    (w, input) => w.key(input, "ArrowDown", { altKey: true }),
    (w) => w.openPopup(),
  ];
  for (const move of ways) {
    for (const [label, value, day] of [["Start date", "2027-02-10", "Wednesday 10 February 2027"], ["Start time", "14:10", "Saturday 2 January 2027"]]) {
      const w = openWhen({ targetDate: "2027-01-02", targetTime: "13:00" });
      w.openPopup();
      w.inPopup(label).focus();
      w.type(label, value);
      move(w, w.inPopup(label));
      expect(w.focused()).toBe(day);
      expect(w.all()).toContain(doc.activeElement);
      expect(w.inPopup(label).value).toBe(value);
      w.modal.onClose();
    }
  }
});

it("keeps the minute options when a typed value is taken over, so a click on one of them counts", () => {
  const w = openWhen({ targetDate: "2027-01-02", targetTime: "13:00" });
  w.openPopup();
  const before = [...w.inPopup("Minute").children];
  for (const [time, minutes] of [["14:10", "00 10 15 20 30 40 45 50"], ["14:37", "00 10 15 20 30 37 40 45 50"], ["14:52", "00 10 15 20 30 40 45 50 52"]]) {
    w.type("Start time", time);
    w.leave("Start time");
    const options = w.inPopup("Minute").children;
    expect(options.map((o: any) => o.value).join(" ")).toBe(minutes);
    for (const option of before) expect(options.includes(option)).toBe(true);
  }
  w.modal.onClose();
});

it("shows the current values and today, and changes months", () => {
  const w = openWhen({ targetDate: "2027-01-15", targetTime: "14:37" });
  w.openPopup();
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
  empty.openPopup();
  expect(empty.month()).toBe("December 2026");
  expect(empty.marked("aria-pressed", "true")).toEqual([]);
  empty.modal.onClose();
});

it("sets date and time in the same popup", () => {
  const w = openWhen({});
  w.openPopup();
  w.pickDay("Thursday 31 December 2026");
  expect(w.inPopup("Start date").value).toBe("2026-12-31");
  expect(w.marked("aria-pressed", "true")).toEqual(["Thursday 31 December 2026"]);
  w.pickTime("Hour", "14");
  expect(w.inPopup("Start time").value).toBe("14:00");
  w.pickTime("Minute", "45");
  expect(w.inPopup("Start time").value).toBe("14:45");
  vi.advanceTimersByTime(400);
  expect(w.store.update.mock.calls).toEqual([["t", { targetDate: "2026-12-31", targetTime: "14:45" }]]);
  expect(w.popup()).toBeDefined();
  w.modal.onClose();
});

it("sets one day without time and end when a day is chosen, with both switches off", () => {
  for (const task of [{}, null]) {
    const w = openWhen(task as {});
    w.openPopup();
    w.pickDay("Thursday 31 December 2026");
    expect([w.switchOf("End date").checked, w.switchOf("Include time").checked]).toEqual([false, false]);
    expect(w.text()).toBe("31 Dec 2026");
    if (task) expect(w.saved()).toEqual({ targetDate: "2026-12-31" });
    w.modal.onClose();
  }
});

it("clears start, end and both times, also in the open popup; typing shows there too", () => {
  const w = openWhen({ targetDate: "2026-12-31", targetTime: "14:37", targetEndDate: "2027-01-02", targetEndTime: "10:00" });
  w.openPopup();
  w.clear().listeners.click();
  expect(w.text()).toBe("Empty");
  expect(w.clear().hidden).toBe(true);
  expect(w.marked("aria-pressed", "true")).toEqual([]);
  expect(w.inPopup("Hour").value).toBe("");
  expect(w.inPopup("Minute").disabled).toBe(true);
  expect(w.saved()).toEqual({ targetDate: "", targetTime: "", targetEndDate: "", targetEndTime: "" });
  w.pickTime("Hour", "09");
  w.type("Start date", "2027-02-01");
  w.leave("Start date");
  expect(w.month()).toBe("February 2027");
  w.modal.onClose();
  expect(w.saved()).toEqual({ targetDate: "2027-02-01", targetTime: "09:00", targetEndDate: "", targetEndTime: "" });
});

it("sets the active field with the calendar and the time lists, and marks the range", () => {
  const w = openWhen({ targetDate: "2027-01-02", targetTime: "13:00", targetEndDate: "2027-01-05", targetEndTime: "13:00" });
  w.openPopup();
  expect(w.active()).toBe("start");
  w.activate("end");
  expect(w.active()).toBe("end");
  w.pickDay("Wednesday 6 January 2027");
  w.pickTime("Hour", "15");
  expect(w.marked("aria-pressed", "true")).toEqual(["Saturday 2 January 2027, start", "Wednesday 6 January 2027, end"]);
  expect(w.all().filter((el) => el.classes.has("is-in-range")).map((el) => el.children[0].text)).toEqual(["2", "3", "4", "5", "6"]);
  expect(w.inPopup("Monday 4 January 2027, in range")).toBeDefined();
  w.activate("start");
  w.pickDay("Sunday 3 January 2027, in range");
  expect(w.text()).toBe("3 Jan 2027 13:00 → 6 Jan 2027 15:00");
  w.modal.onClose();
});

it("switches the end date on and off", () => {
  const w = openWhen({ targetDate: "2027-01-02", targetTime: "13:30" });
  w.openPopup();
  expect(w.switchOf("End date")).toMatchObject({ tag: "input", checked: false, attr: { role: "switch" } });
  w.flip("End date");
  expect(w.active()).toBe("end");
  expect(w.saved()).toEqual({ targetEndDate: "2027-01-02", targetEndTime: "14:30" });
  w.flip("End date");
  expect(w.active()).toBe("start");
  expect(w.saved()).toEqual({ targetEndDate: "", targetEndTime: "" });
  w.modal.onClose();

  const empty = openWhen({});
  empty.openPopup();
  empty.flip("End date");
  expect(empty.saved()).toEqual({ targetDate: "2026-12-29", targetEndDate: "2026-12-29" });
  empty.modal.onClose();
});

it("switches both times on and off", () => {
  const w = openWhen({ targetDate: "2027-01-02", targetEndDate: "2027-01-02" });
  w.openPopup();
  expect(w.inPopup("Start time").hidden).toBe(true);
  w.flip("Include time");
  expect(w.inPopup("Start time").hidden).toBe(false);
  expect(w.saved()).toEqual({ targetTime: "09:00", targetEndTime: "10:00" });
  w.flip("Include time");
  expect(w.saved()).toEqual({ targetTime: "", targetEndTime: "" });
  w.modal.onClose();
});

it("swaps a reversed range, and keeps the chosen value active", () => {
  const w = openWhen({ targetDate: "2027-01-02", targetTime: "13:00", targetEndDate: "2027-01-05", targetEndTime: "09:00" });
  w.openPopup();
  w.pickDay("Friday 8 January 2027");
  expect(w.text()).toBe("5 Jan 2027 09:00 → 8 Jan 2027 13:00");
  expect(w.active()).toBe("end");
  w.pickDay("Tuesday 5 January 2027, start");
  w.pickTime("Hour", "08");
  expect(w.text()).toBe("5 Jan 2027 08:00 → 5 Jan 2027 09:00");
  w.modal.onClose();
});

it("moves the focus along when a swap makes the other field active, and saves only once", () => {
  const trip = { targetDate: "2027-01-11", targetTime: "10:00", targetEndDate: "2027-01-13", targetEndTime: "15:00" };
  const swapped = { targetDate: "2027-01-05", targetTime: "15:00", targetEndDate: "2027-01-11", targetEndTime: "10:00" };
  const byDay = (w: ReturnType<typeof openWhen>) => w.pickDay("Tuesday 5 January 2027");
  const byEnter = (w: ReturnType<typeof openWhen>) => {
    w.type("End date", "2027-01-05");
    w.key(w.inPopup("End date"), "Enter");
  };
  for (const [part, swap] of [["date", byDay], ["time", byDay], ["date", byEnter]] as const) {
    const w = openWhen(trip);
    w.openPopup();
    w.activate("end");
    w.inPopup(`End ${part}`).focus();
    swap(w);
    expect(w.active()).toBe("start");
    expect(w.focused()).toBe(`Start ${part}`);
    expect(w.saved()).toEqual(swapped);
    expect(w.store.update).toHaveBeenCalledTimes(1);
    w.modal.onClose();
  }

  // The other way round
  const w = openWhen(trip);
  w.openPopup();
  w.inPopup("Start date").focus();
  w.pickDay("Friday 15 January 2027");
  expect([w.active(), w.focused()]).toEqual(["end", "End date"]);
  w.modal.onClose();
});

it("leaves the focus alone when a swap comes from the lists or from leaving a field", () => {
  const w = openWhen({ targetDate: "2027-01-11", targetTime: "10:00", targetEndDate: "2027-01-11", targetEndTime: "15:00" });
  w.openPopup();
  w.activate("end");
  w.inPopup("Hour").focus();
  w.pickTime("Hour", "08");
  expect([w.active(), w.focused()]).toEqual(["start", "Hour"]);
  w.activate("end");
  w.inPopup("End date").focus();
  w.type("End date", "2027-01-05");
  w.inPopup("Next month").focus();
  expect(w.text()).toBe("5 Jan 2027 10:00 → 11 Jan 2027 08:00");
  expect([w.active(), w.focused()]).toEqual(["start", "Next month"]);
  w.modal.onClose();
});

it("breaks the row before the end and between date and time first, and keeps the arrow with the end", () => {
  const w = openWhen({ targetDate: "2027-01-02", targetTime: "13:00", targetEndDate: "2027-01-16", targetEndTime: "13:00" });
  const moments = w.row().children[1].children.filter((c: any) => c.cls === "tb-when-moment");
  expect(moments.map((m: any) => m.children.map((c: any) => [c.cls, c.text]))).toEqual([
    [["tb-when-moment", "2 Jan 2027"], [undefined, " 13:00"]],
    [["tb-when-moment", "→\u00a016 Jan 2027"], [undefined, " 13:00"]],
  ]);
});

it("checks typed values only when the field is left, and never saves a reversed range", () => {
  const trip = { targetDate: "2027-01-02", targetEndDate: "2027-01-05" };
  const w = openWhen(trip);
  w.openPopup();
  w.type("End date", "2026-12-30");
  expect(w.saved()).toEqual({});
  expect(w.text()).toBe("2 Jan 2027 → 5 Jan 2027");
  w.leave("End date");
  expect(w.saved()).toEqual({ targetDate: "2026-12-30", targetEndDate: "2027-01-02" });
  w.type("End date", "");
  w.leave("End date");
  expect(w.inPopup("End date").value).toBe("2027-01-02");
  w.modal.onClose();

  // Closing the dialog while the field still has the focus
  const closing = openWhen(trip);
  closing.openPopup();
  closing.type("End date", "2026-12-30");
  closing.modal.onClose();
  expect(closing.store.update.mock.calls).toEqual([["t", { targetDate: "2026-12-30", targetEndDate: "2027-01-02" }]]);
});

it("leaves a hand-written end that does not count alone until the due date is edited", () => {
  const w = openWhen({ targetDate: "2027-01-02", targetEndDate: "someday", targetEndTime: "late" });
  w.openPopup();
  w.leave("Start date");
  w.modal.onClose();
  expect(w.store.update).not.toHaveBeenCalled();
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
    w.openPopup();
    doc.listeners.pointerdown({ type: "pointerdown", target: w.inPopup("Hour") });
    doc.listeners.pointerdown({ type: "pointerdown", target: w.row() });
    expect(w.popup()).toBeDefined();
    close();
    expect(w.popup()).toBeUndefined();
    expect(doc.listeners).toEqual({});
    expect(keymap.scopes).toEqual([]);
  }
  expect(closeDialog).not.toHaveBeenCalled();
});

it("returns the focus to the row when Tab leaves the popup for the app behind the dialog", () => {
  const w = openWhen({});
  w.openPopup();
  doc.listeners.focusin({ type: "focusin", target: element() });
  expect(w.popup()).toBeUndefined();
  expect(doc.activeElement).toBe(w.row());
});

it("returns the focus to the row when Tab passes the first or last control", () => {
  for (const edge of [0, -1]) {
    const w = openWhen({ targetDate: "2027-01-02" });
    w.openPopup();
    const last = w.popup().children.at(edge);
    expect(last.attr.tabindex).toBe("0");
    w.inPopup("Start date").focus();
    w.type("Start date", "2027-01-09");
    last.focus();
    last.listeners.focus();
    expect(w.popup()).toBeUndefined();
    expect(doc.activeElement).toBe(w.row());
    expect(w.saved()).toEqual({ targetDate: "2027-01-09" });
  }
});

it("shows nothing about times when due time is switched off, and leaves stored ones alone", () => {
  const w = openWhen({ targetDate: "2027-01-02", targetTime: "13:00", targetEndDate: "2027-01-05", targetEndTime: "09:00" }, { targetTime: false });
  w.openPopup();
  for (const label of ["Hour", "Minute", "Start time", "End time"]) expect(w.inPopup(label)).toBeUndefined();
  expect(w.switchOf("Include time")).toBeUndefined();
  w.pickDay("Friday 8 January 2027");
  expect(w.saved()).toEqual({ targetDate: "2027-01-05", targetEndDate: "2027-01-08" });
  w.modal.onClose();
});

it("is keyboard operable: arrows move across months, Escape returns to the row", () => {
  const w = openWhen({ targetDate: "2026-12-31" });
  w.openPopup();
  expect(w.focused()).toBe("Thursday 31 December 2026");
  const grid = w.all().find((el) => el.cls === "tb-when-grid");
  w.key(grid, "ArrowRight");
  expect(w.month()).toBe("January 2027");
  expect(w.focused()).toBe("Friday 1 January 2027");
  w.key(grid, "ArrowUp");
  expect(w.focused()).toBe("Friday 25 December 2026");
  expect(w.text()).toBe("31 Dec 2026");
  keymap.scopes.at(-1).keys.Escape();
  expect(doc.activeElement).toBe(w.row());
});

it("is a sheet with title, Done and the system time picker on phones, without a date input", () => {
  platform.isMobile = platform.isPhone = true;
  try {
    const w = openWhen({ targetDate: "2027-01-02", targetTime: "13:00" });
    w.openPopup();
    const sheet = w.popup().children[0];
    expect(w.popup().cls).toBe("tb-when-backdrop");
    expect(sheet.attr).toMatchObject({ role: "dialog", "aria-modal": "true", "aria-labelledby": "tb-when-title" });
    expect(w.all().find((el) => el.attr.id === "tb-when-title").text).toBe("Date");
    expect(w.inPopup("Hour")).toBeUndefined();
    expect(w.inPopup("Start time").attr.readonly).toBeUndefined();
    expect(w.inPopup("Start time").listeners.click).toBeUndefined();
    expect(w.inPopup("Start date")).toMatchObject({ value: "2 Jan 2027", attr: { readonly: "" } });
    w.type("Start time", "15:10");
    w.all().find((el) => el.text === "Done").listeners.click();
    expect(w.popup()).toBeUndefined();
    expect(doc.activeElement).toBe(w.row());
    expect(w.saved()).toEqual({ targetTime: "15:10" });

    w.openPopup();
    w.popup().listeners.click({ target: w.popup() });
    expect(w.popup()).toBeUndefined();
  } finally {
    platform.isMobile = platform.isPhone = false;
  }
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
    w.openPopup();
    expect(w.inPopup("Hour").attr.size).toBe("10");
    expect(w.inPopup("Hour").scrollTop).toBe(first * 20);
    w.modal.onClose();
  }
});

it("offers ten-minute steps and quarters, plus the current minute while it is another one", () => {
  const w = openWhen({ targetTime: "14:37" });
  w.openPopup();
  const minutes = () => w.inPopup("Minute").children.map((o: any) => o.value).join(" ");
  expect(minutes()).toBe("00 10 15 20 30 37 40 45 50");
  expect(w.inPopup("Minute").value).toBe("37");
  w.pickTime("Hour", "09");
  expect(w.inPopup("Start time").value).toBe("09:37");
  expect(minutes()).toContain("37");
  w.pickTime("Minute", "15");
  expect(w.inPopup("Start time").value).toBe("09:15");
  expect(minutes()).toBe("00 10 15 20 30 40 45 50");
  w.modal.onClose();
});

it("gives the days their full date as hidden text, not as an aria-label that Obsidian shows as a tooltip", () => {
  const w = openWhen({});
  w.openPopup();
  const day = w.inPopup("Tuesday 29 December 2026");
  expect(day.attr["aria-label"]).toBeUndefined();
  expect(day.children[0]).toMatchObject({ text: "29", attr: { "aria-hidden": "true" } });
  w.modal.onClose();
});

const projectField = () => {
  const input = elements.find((el) => el.attr["aria-label"] === "Set project");
  return { input, shown: elements.find((el) => el.cls === "tb-project-value") };
};
const button = (label: string) => elements.filter((el) => el.attr["aria-label"] === label).at(-1);

it("replaces the project by the typed one, also by text still in the input on close", () => {
  const { modal, store } = open({ project: "[[Customers/Old|Alias]]" });
  const { input, shown } = projectField();
  const name = () => shown.children.map((el: any) => el.children.at(-1)?.text)[0];
  expect(name()).toBe("Alias");
  input.value = " New ";
  input.listeners.change();
  expect(shown.children).toHaveLength(2); // one name, one remove button
  expect(name()).toBe("New");
  input.value = "Last";
  modal.onClose();
  expect(store.update.mock.calls).toEqual([["t", { project: "Last" }]]);
});

it("removes the project with its button", () => {
  const { modal, store } = open({ project: "Old" });
  button("Remove Old").listeners.click();
  expect(projectField().shown.children).toHaveLength(0);
  modal.onClose();
  expect(store.update.mock.calls).toEqual([["t", { project: "" }]]);
});

it("creates a task with the preset project", () => {
  const { modal, store } = open(null, {}, { project: "[[Client]]" });
  store.create.mockReturnValue({ id: "new" });
  const title = elements.find((el) => el.cls === "tb-page-title");
  title.value = "T";
  title.listeners.input();
  modal.onClose();
  expect(store.create.mock.calls[0][0]).toMatchObject({ title: "T", project: "[[Client]]" });
});
