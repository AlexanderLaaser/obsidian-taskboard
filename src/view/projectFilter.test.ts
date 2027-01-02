import { beforeEach, expect, it, vi } from "vitest";
import { projectRows } from "../model/project";
import { createTask } from "../model/task";
import { openProjectFilter } from "./projectFilter";

const platform = vi.hoisted(() => ({ isPhone: false }));
vi.mock("obsidian", () => ({
  Platform: platform,
  setIcon: () => {},
  Scope: class {
    keys: Record<string, () => unknown> = {};
    register(_: string[], key: string, handler: () => unknown) {
      this.keys[key] = handler;
    }
  },
}));

// Just enough DOM for the popup.
const doc: any = { listeners: {}, activeElement: null, innerWidth: 800, innerHeight: 600 };
doc.addEventListener = (type: string, f: unknown) => (doc.listeners[type] = f);
doc.removeEventListener = (type: string) => delete doc.listeners[type];
doc.defaultView = doc;
const element = (tag: string, o: any = {}): any => {
  const el: any = { tag, cls: o.cls ?? "", text: o.text ?? "", attr: o.attr ?? {}, value: "", children: [], listeners: {}, style: {}, ownerDocument: doc };
  el.createEl = (t: string, c?: any) => {
    const child = element(t, c);
    child.remove = () => el.children.splice(el.children.indexOf(child), 1);
    el.children.push(child);
    return child;
  };
  el.createDiv = (c?: any) => el.createEl("div", c);
  el.createSpan = (c?: any) => el.createEl("span", c);
  el.addEventListener = (type: string, f: unknown) => (el.listeners[type] = f);
  el.empty = () => (el.children.length = 0);
  el.setText = (text: string) => (el.text = text);
  el.contains = (other: any) => el === other || el.children.some((c: any) => c.contains(other));
  el.focus = () => (doc.activeElement = el);
  el.getBoundingClientRect = () => ({ left: 0, top: 0, bottom: 0 });
  return el;
};

beforeEach(() => {
  platform.isPhone = false;
  doc.body = element("body");
});

function open(chosen = new Map<string, string>()) {
  const task = (project: string, status: "open" | "done" = "open") => createTask({ title: "t", vault: "v", order: 1, project, status });
  const tasks = [task("Acme"), task("Acme"), task("[[Beta]]"), task("Old", "done")];
  const favourites: string[] = [];
  const scopes: any[] = [];
  const app = { scope: {}, keymap: { pushScope: (s: any) => scopes.push(s), popScope: (s: any) => scopes.splice(scopes.indexOf(s), 1) } };
  const button = element("button");
  const onClose = vi.fn();
  const popup = openProjectFilter(
    app as never,
    button,
    {
      rows: () => projectRows(tasks, favourites, chosen),
      isChosen: (key) => chosen.has(key),
      toggle: ({ key, value }) => void (chosen.delete(key) || chosen.set(key, value)),
      star: (key) => void favourites.push(key),
      clear: () => chosen.clear(),
    },
    onClose,
  );
  const all = (el: any): any[] => [el, ...el.children.flatMap(all)];
  const find = (test: (el: any) => boolean) => all(doc.body).find(test);
  const rows = () => all(doc.body).filter((el) => el.cls === "tb-filter-row");
  const name = (row: any) => row.children[0].children[1].text;
  const row = (wanted: string) => rows().find((r) => name(r) === wanted);
  return {
    chosen, scopes, button, onClose, popup,
    names: () => rows().map(name),
    count: (wanted: string) => row(wanted).children[0].children[2].text,
    box: (wanted: string) => row(wanted).children[0].children[0],
    star: (wanted: string) => row(wanted).children[1],
    search: find((el) => el.attr.type === "search" || el.attr["aria-label"] === "Search projects"),
    clear: find((el) => el.text === "Clear"),
    done: find((el) => el.text === "Done"),
    none: () => find((el) => el.cls === "tb-filter-none").text,
    isOpen: () => doc.body.children.length > 0,
  };
}

it("lists the used projects with their tasks that are not done, and finds them by name", () => {
  const p = open();
  expect(p.names()).toEqual(["Acme", "Beta", "Old"]);
  expect(["Acme", "Beta", "Old"].map(p.count)).toEqual(["2", "1", "0"]);
  expect(doc.activeElement).toBe(p.search);
  p.search.value = " bE";
  p.search.listeners.input();
  expect(p.names()).toEqual(["Beta"]);
  expect(p.none()).toBe("");
  p.search.value = "xyz";
  p.search.listeners.input();
  expect(p.names()).toEqual([]);
  expect(p.none()).toBe("No matching projects.");
});

it("stays open while several are ticked, and Clear unticks all", () => {
  const p = open();
  expect(p.clear.disabled).toBe(true);
  p.box("Acme").listeners.change();
  p.box("Beta").listeners.change();
  expect([...p.chosen]).toEqual([["acme", "Acme"], ["beta", "[[Beta]]"]]);
  expect(p.isOpen()).toBe(true);
  expect(p.clear.disabled).toBe(false);
  p.clear.listeners.click();
  expect(p.chosen.size).toBe(0);
  expect(p.box("Acme").checked).toBe(false);
  expect(doc.activeElement).toBe(p.search);
});

it("focuses Done on the phone sheet, at first and after Clear", () => {
  platform.isPhone = true;
  const p = open(new Map([["acme", "Acme"]]));
  expect(p.done.tag).toBe("button");
  expect(doc.activeElement).toBe(p.done);
  p.clear.focus();
  p.clear.listeners.click();
  expect(doc.activeElement).toBe(p.done);
  expect(p.isOpen()).toBe(true);
});

it("moves a starred project to the top and keeps the focus on its star and the choice", () => {
  const p = open(new Map([["beta", "[[Beta]]"]]));
  p.star("Old").focus();
  p.star("Old").listeners.click();
  expect(p.names()).toEqual(["Old", "Acme", "Beta"]);
  expect(p.star("Old").attr["aria-pressed"]).toBe("true");
  expect(doc.activeElement).toBe(p.star("Old"));
  expect(p.box("Beta").checked).toBe(true);
});

it("closes on Escape with the focus back on the button, and leaves nothing behind", () => {
  for (const isPhone of [false, true]) {
    platform.isPhone = isPhone;
    const p = open();
    expect(p.scopes[0].keys.Escape()).toBe(false);
    expect(doc.activeElement).toBe(p.button);
    expect(p.isOpen()).toBe(false);
    expect(p.scopes).toEqual([]);
    expect(doc.listeners).toEqual({});
    expect(p.onClose).toHaveBeenCalledTimes(1);
  }
});

it("closes on a click outside, not on one inside", () => {
  const p = open();
  doc.listeners.pointerdown({ target: p.search });
  expect(p.isOpen()).toBe(true);
  doc.listeners.pointerdown({ target: element("div") });
  expect(p.isOpen()).toBe(false);
});
