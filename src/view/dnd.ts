import { toKey } from "../model/dates";
import { isDay } from "../model/range";
import type { Status } from "../model/task";
import type { TaskStore } from "../store";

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

/** Where the current drag started (a Home section or a planner day as YYYY-MM-DD), empty if unknown. */
export const dragSource = () => draggedFrom;

export function droppedId(event: DragEvent): string {
  return event.dataTransfer?.getData("text/plain") || draggedId;
}

/** From another day the whole range moves along; from anywhere else `key` becomes its first day. */
export function dropOnDay(event: DragEvent, store: TaskStore, key: string): void {
  const id = droppedId(event);
  if (id !== "") store.setDay(id, key, isDay(draggedFrom) ? draggedFrom : "");
  endDrag();
}

/** Presets for the "new task" dialog, depending on where its + button was clicked. */
export interface NewTaskInit {
  targetDate?: string;
  targetTime?: string;
  status?: Status;
}

/** What the "New task" button next to the tabs presets: today on Home, nothing elsewhere. */
export const newTaskInit = (tab: "home" | "plan" | "board"): NewTaskInit => (tab === "home" ? { targetDate: toKey(new Date()) } : {});
