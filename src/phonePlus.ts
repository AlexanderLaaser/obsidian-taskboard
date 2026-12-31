import { Platform } from "obsidian";
import type TaskPlugin from "./main";
import { TaskView } from "./view/TaskView";

interface Navbar {
  /** The + of the native bar (iOS). */
  createNewMenu(): { showAtPosition(position: unknown): unknown };
  /** The + of the bar drawn by Obsidian itself. */
  openNewTab(): void;
}

/**
 * While the board is open, the + in Obsidian's bottom bar on phones creates a task; elsewhere it works as usual.
 * There is no official API for this. If the internals are missing, nothing changes and the board keeps its own +.
 */
export function redirectPhonePlus(plugin: TaskPlugin): void {
  const navbar = (plugin.app as unknown as { mobileNavbar?: Navbar }).mobileNavbar;
  // Android's native + does not go through these methods.
  if (!Platform.isPhone || Platform.isAndroidApp) return;
  if (typeof navbar?.createNewMenu !== "function" || typeof navbar.openNewTab !== "function") return;

  const { createNewMenu, openNewTab } = navbar;
  const board = () => plugin.app.workspace.getActiveViewOfType(TaskView);
  navbar.createNewMenu = () => {
    const view = board();
    return view ? { showAtPosition: () => view.newTask() } : createNewMenu.call(navbar);
  };
  navbar.openNewTab = () => {
    const view = board();
    if (view) view.newTask();
    else openNewTab.call(navbar);
  };
  document.body.classList.add("tb-phone-plus"); // hides the board's own +
  plugin.register(() => {
    Object.assign(navbar, { createNewMenu, openNewTab });
    document.body.classList.remove("tb-phone-plus");
  });
}
