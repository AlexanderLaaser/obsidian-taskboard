import { setIcon } from "obsidian";
import type { Priority, Status } from "../model/task";

/** Status and priority differ by shape, not only by colour. */
export const STATUS_ICON: Record<Status, string> = { open: "circle", "in-progress": "circle-dot", "on-hold": "circle-pause", done: "circle-check" };
export const PRIORITY_ICON: Record<Priority, string> = { high: "signal-high", medium: "signal-medium", low: "signal-low" };

/** Svelte action: renders a Lucide icon by name into the element and re-renders when the name changes. */
export function icon(el: HTMLElement, name: string) {
  setIcon(el, name);
  return {
    update(next: string) {
      setIcon(el, next);
    },
  };
}
