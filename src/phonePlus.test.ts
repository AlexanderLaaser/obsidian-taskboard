import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Platform } from "obsidian";
import type TaskPlugin from "./main";
import { redirectPhonePlus } from "./phonePlus";

vi.mock("obsidian", () => ({ Platform: {} }));
vi.mock("./view/TaskView", () => ({ TaskView: class {} }));

const classes = new Set<string>();
beforeEach(() => {
  Object.assign(Platform, { isPhone: true, isAndroidApp: false });
  classes.clear();
  vi.stubGlobal("document", { body: { classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c) } } });
});
afterEach(() => vi.unstubAllGlobals());

function setup(navbar: unknown) {
  const state = { view: null as { newTask: () => void } | null, unload: () => {} };
  redirectPhonePlus({
    app: { mobileNavbar: navbar, workspace: { getActiveViewOfType: () => state.view } },
    register: (cb: () => void) => (state.unload = cb),
  } as unknown as TaskPlugin);
  return state;
}
const bar = () => ({ createNewMenu: vi.fn(() => ({ showAtPosition: vi.fn() })), openNewTab: vi.fn() });

describe("redirectPhonePlus", () => {
  it("creates a task on the board and keeps Obsidian's behaviour elsewhere", () => {
    const navbar = bar();
    const original = { ...navbar };
    const state = setup(navbar);
    expect(classes.has("tb-phone-plus")).toBe(true);

    navbar.createNewMenu();
    navbar.openNewTab();
    expect(original.createNewMenu).toHaveBeenCalledTimes(1);
    expect(original.openNewTab).toHaveBeenCalledTimes(1);

    const newTask = vi.fn();
    state.view = { newTask };
    navbar.createNewMenu().showAtPosition({} as never);
    navbar.openNewTab();
    expect(newTask).toHaveBeenCalledTimes(2);
    expect(original.openNewTab).toHaveBeenCalledTimes(1);

    state.unload();
    expect(navbar).toEqual(original);
    expect(classes.size).toBe(0);
  });

  it("leaves the board's own + in place where the redirect cannot work", () => {
    setup(undefined);
    setup({ openNewTab: () => {} });
    Object.assign(Platform, { isAndroidApp: true });
    setup(bar());
    Object.assign(Platform, { isPhone: false, isAndroidApp: false });
    setup(bar());
    expect(classes.size).toBe(0);
  });
});
