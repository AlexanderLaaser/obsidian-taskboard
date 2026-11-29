import { setIcon } from "obsidian";

/** Svelte action: renders a Lucide icon by name into the element and re-renders when the name changes. */
export function icon(el: HTMLElement, name: string) {
  setIcon(el, name);
  return {
    update(next: string) {
      setIcon(el, next);
    },
  };
}
