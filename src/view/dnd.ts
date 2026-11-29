import type { Status } from "../model/task";

/**
 * Drag & drop between the backlog and the day cells.
 * The id travels in dataTransfer and additionally in this variable, because some webviews
 * restrict dataTransfer.getData() during drag events.
 */
let draggedId = "";

export function startDrag(event: DragEvent, id: string): void {
  draggedId = id;
  event.dataTransfer?.setData("text/plain", id);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
}

export function endDrag(): void {
  draggedId = "";
}

export function droppedId(event: DragEvent): string {
  return event.dataTransfer?.getData("text/plain") || draggedId;
}

/** Presets for the "new task" dialog, depending on where its + button was clicked. */
export interface NewTaskInit {
  targetDate?: string;
  targetTime?: string;
  status?: Status;
}
