/** Optional task properties and features that can be switched off. */
export interface Features {
  priority: boolean;
  /** Project; the key keeps its former name, so saved settings still count. */
  category: boolean;
  targetTime: boolean;
  timeTracking: boolean;
  reminders: boolean;
}

export const FEATURE_LABELS: Record<keyof Features, { name: string; desc: string }> = {
  priority: { name: "Priority", desc: "Priority field, tag and sorting by priority." },
  category: { name: "Project", desc: "Project field and label, and the project filter." },
  targetTime: { name: "Due time", desc: "Optional time of day for a task." },
  timeTracking: { name: "Time tracking", desc: "Play/pause timer and time spent." },
  reminders: { name: "Reminders", desc: "Notification shortly before a task's due time." },
};

export const DEFAULT_FEATURES: Features = { priority: true, category: true, targetTime: true, timeTracking: true, reminders: true };
