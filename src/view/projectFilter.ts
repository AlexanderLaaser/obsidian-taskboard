import { Platform, Scope, setIcon, type App } from "obsidian";
import type { ProjectRow } from "../model/project";
import { popupPosition } from "./whenPopup";

/** What the popup shows and changes; the board keeps the state. */
export interface ProjectFilter {
  rows: () => ProjectRow[];
  isChosen: (key: string) => boolean;
  toggle: (row: ProjectRow) => void;
  star: (key: string) => void;
  clear: () => void;
}

export interface FilterPopup {
  /** Shows the current projects, favourites and counts. */
  refresh: () => void;
  /** Closes and gives the focus back to the button. */
  dismiss: () => void;
  close: () => void;
}

/**
 * Popup of the project filter below its button, or a sheet at the bottom of the screen on phones.
 * Works like the due date popup (whenPopup.ts) and shares its look, but belongs to the board instead of a dialog.
 */
export function openProjectFilter(app: App, button: HTMLElement, filter: ProjectFilter, onClose: () => void): FilterPopup {
  const doc = button.ownerDocument;
  const win = doc.defaultView ?? window;
  const sheet = Platform.isPhone;
  const backdrop = sheet ? doc.body.createDiv({ cls: "tb-when-backdrop" }) : null;
  const popup = (backdrop ?? doc.body).createDiv({
    cls: `tb-when-popup tb-filter${sheet ? " is-sheet" : ""}`,
    attr: { role: "dialog", "aria-modal": String(sheet), "aria-labelledby": "tb-filter-title", tabindex: "-1" },
  });
  // Tab past either end of the popup lands on one of these, and goes back to the button.
  const addEdge = () => popup.createDiv({ cls: "tb-sr-only tb-when-edge", attr: { tabindex: "0" } }).addEventListener("focus", () => dismiss());
  addEdge();
  const head = popup.createDiv({ cls: sheet ? "tb-when-head" : "tb-sr-only" });
  head.createSpan({ text: "Filter by project", attr: { id: "tb-filter-title" } });
  const done = sheet ? head.createEl("button", { cls: "tb-when-done", text: "Done", attr: { type: "button" } }) : null;
  done?.addEventListener("click", () => dismiss());

  const top = popup.createDiv({ cls: "tb-filter-top" });
  const search = top.createEl("input", { type: "search", attr: { placeholder: "Search projects…", "aria-label": "Search projects" } });
  search.addEventListener("input", () => refresh());
  const clear = top.createEl("button", { cls: "tb-filter-clear", text: "Clear", attr: { type: "button" } });
  clear.addEventListener("click", () => {
    filter.clear();
    refresh();
    (done ?? search).focus();
  });
  const list = popup.createDiv({ cls: "tb-filter-list" });
  const none = popup.createDiv({ cls: "tb-filter-none", attr: { role: "status" } });
  addEdge();

  /** Checkboxes and stars by project, to keep the focus when the rows are drawn again. */
  const controls = new Map<string, HTMLElement>();
  const showClear = () => (clear.disabled = !filter.rows().some((row) => filter.isChosen(row.key)));

  const place = () => {
    if (sheet) return;
    const { left, top } = popupPosition(
      button.getBoundingClientRect(),
      { width: popup.offsetWidth, height: popup.offsetHeight },
      { width: win.innerWidth, height: win.innerHeight },
    );
    popup.style.left = `${left}px`;
    popup.style.top = `${top}px`;
  };

  const refresh = () => {
    const focused = [...controls].find(([, el]) => el === doc.activeElement)?.[0];
    const { scrollTop } = list;
    const all = filter.rows();
    const query = search.value.trim().toLowerCase();
    const rows = all.filter((row) => row.key.includes(query));
    list.empty();
    controls.clear();
    for (const row of rows) {
      const el = list.createDiv({ cls: "tb-filter-row" });
      const label = el.createEl("label", { title: row.name });
      const box = label.createEl("input", { type: "checkbox" });
      box.checked = filter.isChosen(row.key);
      // The rows stay as they are, so a project unticked by mistake can be ticked again.
      box.addEventListener("change", () => {
        filter.toggle(row);
        showClear();
      });
      label.createSpan({ cls: "tb-filter-name", text: row.name });
      const count = label.createSpan({ cls: "tb-filter-count", text: String(row.open) });
      count.createSpan({ cls: "tb-sr-only", text: " not done" });
      const star = el.createEl("button", {
        cls: "clickable-icon tb-filter-star",
        attr: { type: "button", "aria-label": `Favourite: ${row.name}`, "aria-pressed": String(row.favourite) },
      });
      setIcon(star, "star");
      star.addEventListener("click", () => {
        filter.star(row.key);
        refresh();
      });
      controls.set(`box ${row.key}`, box).set(`star ${row.key}`, star);
    }
    none.setText(rows.length > 0 ? "" : all.length > 0 ? "No matching projects." : "No task has a project yet.");
    showClear();
    place();
    list.scrollTop = scrollTop;
    if (focused) (controls.get(focused) ?? search).focus();
  };

  const root = backdrop ?? popup;
  const onOutside = (e: Event) => {
    const target = e.target as Node;
    if (!root.contains(target) && !button.contains(target)) close();
  };
  const close = () => {
    doc.removeEventListener("pointerdown", onOutside, true);
    doc.removeEventListener("focusin", onOutside, true);
    win.removeEventListener("resize", place);
    app.keymap.popScope(scope);
    root.remove();
    onClose();
  };
  const dismiss = () => {
    close();
    button.focus();
  };
  // On click and not on pointerdown, so the tap does not go through to the board below.
  backdrop?.addEventListener("click", (e) => e.target === backdrop && dismiss());
  const scope = new Scope(app.scope);
  scope.register([], "Escape", () => {
    dismiss();
    return false;
  });

  doc.addEventListener("pointerdown", onOutside, true);
  doc.addEventListener("focusin", onOutside, true);
  win.addEventListener("resize", place);
  app.keymap.pushScope(scope);
  refresh();
  // On phones the search field would open the keyboard over the list, and Tab from the popup itself would hit its edge.
  (done ?? search).focus();
  return { refresh, dismiss, close };
}
