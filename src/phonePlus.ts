import { Platform } from "obsidian";
import type TaskPlugin from "./main";
import { TaskView } from "./view/TaskView";

interface PlusButton {
  menu?: unknown;
  setMenu(menu: unknown): void;
}
interface Navbar {
  buttons: { get(role: string): PlusButton | null };
  /** Runs on a tap on the + when the button has no menu (native bar), and always in the bar drawn by Obsidian itself. */
  openNewTab(): void;
}

/**
 * While the board is open, the + in Obsidian's bottom bar on phones creates a task; elsewhere it works as usual.
 * There is no official API for this. If the internals are missing, nothing changes and the board keeps its own +.
 *
 * The button's menu is taken away on the board instead of being replaced: iOS builds menus ahead of time, without a tap.
 */
export function redirectPhonePlus(plugin: TaskPlugin): void {
  const navbar = (plugin.app as unknown as { mobileNavbar?: Navbar }).mobileNavbar;
  // Android's native + does not use this button.
  if (!Platform.isPhone || Platform.isAndroidApp) return;
  const button = navbar?.buttons?.get?.("new-tab");
  if (!navbar || typeof button?.setMenu !== "function" || typeof navbar.openNewTab !== "function") return;

  const { workspace } = plugin.app;
  const { menu } = button;
  const { openNewTab } = navbar;
  const board = () => workspace.getActiveViewOfType(TaskView);
  const update = () => button.setMenu(board() ? undefined : menu);

  navbar.openNewTab = () => {
    const view = board();
    if (view) view.newTask();
    else openNewTab.call(navbar);
  };
  plugin.registerEvent(workspace.on("active-leaf-change", update));
  plugin.registerEvent(workspace.on("layout-change", update));
  update();
  document.body.classList.add("tb-phone-plus"); // hides the board's own +
  plugin.register(() => {
    navbar.openNewTab = openNewTab;
    button.setMenu(menu);
    document.body.classList.remove("tb-phone-plus");
  });
}
