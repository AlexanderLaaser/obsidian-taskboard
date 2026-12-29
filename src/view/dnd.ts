import { toKey } from "../model/dates";
import type { Status } from "../model/task";

/**
 * Drag & drop between the backlog and the day cells.
 * The id travels in dataTransfer and additionally in this variable, because some webviews
 * restrict dataTransfer.getData() during drag events.
 */
let draggedId = "";
let draggedFrom = "";

export function startDrag(event: DragEvent, id: string, from = ""): void {
  draggedId = id;
  draggedFrom = from;
  event.dataTransfer?.setData("text/plain", id);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
}

export function endDrag(): void {
  draggedId = "";
  draggedFrom = "";
}

/** Where the current drag started (e.g. a Home section), empty if unknown. */
export const dragSource = () => draggedFrom;

export function droppedId(event: DragEvent): string {
  return event.dataTransfer?.getData("text/plain") || draggedId;
}

/** Presets for the "new task" dialog, depending on where its + button was clicked. */
export interface NewTaskInit {
  targetDate?: string;
  targetTime?: string;
  status?: Status;
}

/** What the "New task" button next to the tabs presets: today on Home, nothing elsewhere. */
export const newTaskInit = (tab: "home" | "plan" | "board"): NewTaskInit => (tab === "home" ? { targetDate: toKey(new Date()) } : {});
