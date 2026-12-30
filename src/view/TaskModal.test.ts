import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TaskModal } from "./TaskModal";
import { mountNotesEditor } from "./notesEditor";

// Just enough DOM for the dialog: every element accepts anything and remembers its listeners.
const { elements, element } = vi.hoisted(() => {
  const elements: any[] = [];
  const element = (tag = "div"): any => {
    const el: any = { tag, value: "", dataset: {}, listeners: {} as Record<string, () => void> };
    el.addEventListener = (type: string, listener: () => void) => (el.listeners[type] = listener);
    el.createDiv = () => element();
    el.createSpan = () => element("span");
    el.createEl = (t: string) => element(t);
    el.hide = el.toggle = el.addClass = el.empty = el.setText = el.focus = () => {};
    elements.push(el);
    return el;
  };
  return { elements, element };
});
vi.mock("obsidian", () => ({
  AbstractInputSuggest: class {},
  Modal: class {
    modalEl = element();
    titleEl = element();
    contentEl = element();
    app = { vault: { getMarkdownFiles: () => [] }, metadataCache: {} };
    close() {}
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

function open(task: { status?: string; notes?: string } | null) {
  const stored = task && { id: "t", title: "T", status: "open", priority: "medium", vault: "V", related: [], targetDate: "", targetTime: "", notes: "Intro", created: "", timeSpent: 0, timerStart: "", ...task };
  const store = {
    get: () => stored ?? undefined,
    update: vi.fn(),
    create: vi.fn(),
    remove: vi.fn(),
    features: {},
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
