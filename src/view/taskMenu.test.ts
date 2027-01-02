import { expect, it, vi } from "vitest";
import { DEFAULT_FEATURES } from "../features";
import { createTask } from "../model/task";
import { setMenuHost, showTaskMenu } from "./taskMenu";

interface Item { title: string; checked: boolean; click: () => void; sub?: Item[] }
const { menus, Menu } = vi.hoisted(() => {
  const menus: { items: Item[] }[] = [];
  class Menu {
    items: Item[] = [];
    constructor() {
      menus.push(this);
    }
    addItem(build: (item: unknown) => void) {
      const entry: Item = { title: "", checked: false, click: () => {} };
      const item: any = {
        setTitle: (t: string) => ((entry.title = t), item),
        setChecked: (on: boolean) => ((entry.checked = on), item),
        onClick: (f: () => void) => ((entry.click = f), item),
        setIcon: () => item,
        setWarning: () => item,
        setSubmenu: () => {
          const sub = new Menu();
          entry.sub = sub.items;
          return sub;
        },
      };
      build(item);
      this.items.push(entry);
    }
    addSeparator() {}
    showAtMouseEvent() {}
  }
  return { menus, Menu };
});
vi.mock("obsidian", () => ({ Menu, MenuItem: class {}, Notice: class {}, TFile: class {} }));

it("offers None and the projects in use, one checked; choosing another replaces it", () => {
  const update = vi.fn();
  const store = { features: DEFAULT_FEATURES, vaults: () => ["v"], projects: () => ["Acme", "[[Beta]]"], update };
  setMenuHost({ app: {}, store, onopen: () => {} } as never);
  const task = createTask({ title: "t", vault: "v", order: 1, project: "Acme" });
  showTaskMenu(task, { preventDefault() {}, stopPropagation() {} } as MouseEvent);
  const project = menus[0].items.find((i) => i.title === "Project")!.sub!;
  expect(project.map((i) => [i.title, i.checked])).toEqual([["None", false], ["Acme", true], ["[[Beta]]", false]]);
  project[2].click();
  project[0].click();
  expect(update.mock.calls).toEqual([[task.id, { project: "[[Beta]]" }], [task.id, { project: "" }]]);
});
