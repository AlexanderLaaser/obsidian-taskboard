import { resizeTo, type DueRange, type Edge } from "../model/range";
import type { TaskStore } from "../store";

/** The task being resized, with the dates it would get. */
export type Resizing = { id: string } & Partial<DueRange>;

/**
 * Follows the pointer from a card's handle over the day cells (`data-day`) in `root` and saves once on release.
 * `show` gets the preview, and null at the end. Returns a function that cancels.
 */
export function startResize(event: PointerEvent, root: HTMLElement, store: TaskStore, id: string, edge: Edge, show: (preview: Resizing | null) => void): () => void {
  const doc = root.ownerDocument;
  const cells = [...root.querySelectorAll<HTMLElement>("[data-day]")];
  let day = "";
  const patch = () => {
    const task = store.get(id);
    return task && day !== "" ? resizeTo(task, edge, day) : {};
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== event.pointerId) return;
    const cell = doc.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-day]");
    if (!cell || !root.contains(cell) || cell.dataset.day === day) return;
    day = cell.dataset.day!;
    show({ id, ...patch() });
  };
  const stop = () => {
    doc.removeEventListener("pointermove", move);
    doc.removeEventListener("pointerup", release);
    doc.removeEventListener("pointercancel", cancel);
    doc.removeEventListener("keydown", escape, true);
    for (const cell of cells) cell.style.minHeight = "";
    show(null);
  };
  const release = (e: PointerEvent) => {
    if (e.pointerId !== event.pointerId) return;
    stop();
    // The click that follows the release must not open the card below the pointer.
    doc.addEventListener("click", swallow, true);
    setTimeout(() => doc.removeEventListener("click", swallow, true), 50);
    const changed = patch();
    if (Object.keys(changed).length > 0) store.update(id, changed);
  };
  const cancel = (e: PointerEvent) => {
    if (e.pointerId === event.pointerId) stop();
  };
  const escape = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    swallow(e);
    stop();
  };

  event.preventDefault(); // no text selection
  // Days that lose the card keep their height; otherwise stacked days would move away below the pointer.
  const heights = cells.map((cell) => cell.getBoundingClientRect().height);
  cells.forEach((cell, i) => (cell.style.minHeight = `${heights[i]}px`));
  doc.addEventListener("pointermove", move);
  doc.addEventListener("pointerup", release);
  doc.addEventListener("pointercancel", cancel);
  doc.addEventListener("keydown", escape, true);
  show({ id });
  // On the root and not on the handle, which the preview can remove.
  root.setPointerCapture(event.pointerId);
  return stop;
}

function swallow(event: Event): void {
  event.preventDefault();
  event.stopPropagation();
}
