/** Name of the folder the plugin creates inside the configured location. */
export const TASKS_DIR = "Tasks";

/** Folder name used by earlier versions (when the plugin was still called "Quest"). */
export const LEGACY_DIR = "Quests";

const trimSlashes = (p: string) => p.trim().replace(/^\/+|\/+$/g, "");

/** `<location>/Tasks`; an empty location means the vault root. */
export function tasksRoot(location: string): string {
  return [trimSlashes(location), TASKS_DIR].filter(Boolean).join("/");
}

export const itemsFolder = (location: string) => `${tasksRoot(location)}/Items`;

/** The outbox is not configurable: it always sits next to the items. */
export const outboxFolder = (location: string) => `${tasksRoot(location)}/Outbox`;

/**
 * Absolute location of another vault, as typed or picked by the user. Like the local setting it names
 * the folder that contains "Tasks"; a path that already ends in "/Tasks" is accepted too.
 */
export function externalLocation(path: string): string {
  const value = path.trim().replace(/\/+$/, "");
  return stripDir(value);
}

/** Removes a trailing "/Tasks" (or the legacy "/Quests"). */
function stripDir(value: string): string {
  for (const dir of [TASKS_DIR, LEGACY_DIR]) {
    if (value === dir) return "";
    if (value.endsWith(`/${dir}`)) return value.slice(0, -(dir.length + 1));
  }
  return value;
}

/** Settings saved before the location semantics changed pointed at the Tasks/Quests folder itself. */
export function migrateLocation(saved: string | undefined): string {
  return stripDir(trimSlashes(saved ?? ""));
}
