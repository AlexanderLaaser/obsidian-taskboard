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
  const listeners: (() => void)[] = [];
  const state = { view: null as { newTask: () => void } | null, unload: () => {}, change: () => listeners.forEach((l) => l()) };
  redirectPhonePlus({
    app: { mobileNavbar: navbar, workspace: { getActiveViewOfType: () => state.view, on: (_: string, cb: () => void) => listeners.push(cb) } },
    register: (cb: () => void) => (state.unload = cb),
    registerEvent: () => {},
  } as unknown as TaskPlugin);
  return state;
}
const menu = { on: "tap" };
function bar() {
  const button = { menu: menu as unknown, setMenu: (m: unknown) => void (button.menu = m) };
  return { button, buttons: { get: () => button }, openNewTab: vi.fn() };
}

describe("redirectPhonePlus", () => {
  it("creates a task only on a tap on the board, and keeps Obsidian's behaviour elsewhere", () => {
    const navbar = bar();
    const { openNewTab } = navbar;
    const state = setup(navbar);
    expect(classes.has("tb-phone-plus")).toBe(true);
    expect(navbar.button.menu).toBe(menu);
    navbar.openNewTab();
    expect(openNewTab).toHaveBeenCalledTimes(1);

    const newTask = vi.fn();
    state.view = { newTask };
    state.change();
    // iOS asks for menus without a tap, so there must be none that could open the dialog.
    expect(navbar.button.menu).toBeUndefined();
    expect(newTask).not.toHaveBeenCalled();
    navbar.openNewTab();
    expect(newTask).toHaveBeenCalledTimes(1);
    expect(openNewTab).toHaveBeenCalledTimes(1);

    state.view = null;
    state.change();
    expect(navbar.button.menu).toBe(menu);

    state.view = { newTask };
    state.change();
    state.unload();
    expect(navbar.button.menu).toBe(menu);
    expect(navbar.openNewTab).toBe(openNewTab);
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
