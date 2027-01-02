import { setIcon } from "obsidian";
import type { Status } from "../model/task";

/** Statuses differ by shape, not only by colour. */
export const STATUS_ICON: Record<Status, string> = { open: "circle", "in-progress": "circle-dot", done: "circle-check" };
/** The same for every level; the text next to it names the level. */
export const PRIORITY_ICON = "chevrons-up";

/** Svelte action: renders a Lucide icon by name into the element and re-renders when the name changes. */
export function icon(el: HTMLElement, name: string) {
  setIcon(el, name);
  return {
    update(next: string) {
      setIcon(el, next);
    },
  };
}
