import { STATUSES, STATUS_LABEL, type Status } from "./model/task";

export const DEFAULT_TASKS_DIR = "Tasks";

/** Name of the folder the plugin creates inside the configured location (a setting). */
// shortcut: module-level state, set from the settings on load; other vaults are assumed to use the same name.
let tasksDir = DEFAULT_TASKS_DIR;
export const setTasksDir = (name: string): void => {
  tasksDir = cleanDirName(name);
};
export const getTasksDir = (): string => tasksDir;

/** A folder name without path separators or characters Obsidian rejects; empty falls back to "Tasks". */
export const cleanDirName = (name: string): string => name.replace(/[\\/:*?"<>|#^[\]]/g, "").trim() || DEFAULT_TASKS_DIR;

/** Folder name used by earlier versions (when the plugin was still called "Quest"). */
export const LEGACY_DIR = "Quests";

const trimSlashes = (p: string) => p.trim().replace(/^\/+|\/+$/g, "");

/** `<location>/Tasks`; an empty location means the vault root. */
export function tasksRoot(location: string, dir: string = tasksDir): string {
  return [trimSlashes(location), dir].filter(Boolean).join("/");
}

export const itemsFolder = (location: string, dir?: string) => `${tasksRoot(location, dir)}/Items`;

/** Subfolder of the items folder that holds tasks with this status ("Open", "In Progress", ...). */
export const statusFolder = (status: Status): string => STATUS_LABEL[status];

/** All status subfolder names, in status order. */
export const STATUS_FOLDERS: string[] = STATUSES.map(statusFolder);

/** Folder of the former status On Hold (up to 1.3.1); its files move to the folder of their status on load. */
export const LEGACY_STATUS_FOLDER = "On Hold";

/** Full folder path for tasks with this status. */
export const statusFolderPath = (location: string, status: Status) => `${itemsFolder(location)}/${statusFolder(status)}`;

/**
 * Picks a file name that is free (case-insensitive) in `taken` (lower-cased names), keeping
 * the "-2", "-3" suffix scheme. `fileName` may or may not end in ".md".
 */
export function uniqueFileName(fileName: string, taken: ReadonlySet<string>): string {
  const base = fileName.replace(/\.md$/, "");
  let name = `${base}.md`;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base}-${n}.md`;
  return name;
}

/** The outbox is not configurable: it always sits next to the items. */
export const outboxFolder = (location: string, dir?: string) => `${tasksRoot(location, dir)}/Outbox`;

/** Where deleted tasks of an Items or Outbox folder go: `<Tasks>/Items/Deleted`, outbox tasks in its `Outbox` subfolder (so restore knows the origin). */
export const deletedFolder = (folder: string, outbox: boolean) => `${folder.slice(0, folder.lastIndexOf("/"))}/Items/Deleted${outbox ? "/Outbox" : ""}`;

/**
 * Absolute location of another vault, as typed or picked by the user. Like the local setting it names
 * the folder that contains "Tasks"; a path that already ends in "/Tasks" is accepted too.
 */
export function externalLocation(path: string, dir: string = tasksDir): string {
  const value = path.trim().replace(/\/+$/, "");
  return stripDir(value, dir);
}

/** Removes a trailing "/Tasks" (or the legacy "/Quests"). */
function stripDir(value: string, name: string = tasksDir): string {
  for (const dir of [name, LEGACY_DIR]) {
    if (value === dir) return "";
    if (value.endsWith(`/${dir}`)) return value.slice(0, -(dir.length + 1));
  }
  return value;
}

/** Settings saved before the location semantics changed pointed at the Tasks/Quests folder itself. */
export function migrateLocation(saved: string | undefined): string {
  return stripDir(trimSlashes(saved ?? ""));
}
