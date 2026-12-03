/** Optional task properties and features that can be switched off. */
export interface Features {
  priority: boolean;
  category: boolean;
  targetTime: boolean;
  timeTracking: boolean;
  reminders: boolean;
  noteTasks: boolean;
}

export const FEATURE_LABELS: Record<keyof Features, { name: string; desc: string }> = {
  priority: { name: "Priority", desc: "Priority field, tag and sorting by priority." },
  category: { name: "Category", desc: "Category field and tag." },
  targetTime: { name: "Target time", desc: "Optional time of day for a task." },
  timeTracking: { name: "Time tracking", desc: "Play/pause timer and time spent." },
  reminders: { name: "Reminders", desc: "Notification shortly before a task's target time." },
  noteTasks: {
    name: "Tasks from notes",
    desc: "Collect checkbox tasks (- [ ] ...) from all notes under the task location into the board. Status, priority and date stay in sync with the note.",
  },
};

export const DEFAULT_FEATURES: Features = { priority: true, category: true, targetTime: true, timeTracking: true, reminders: true, noteTasks: false };
