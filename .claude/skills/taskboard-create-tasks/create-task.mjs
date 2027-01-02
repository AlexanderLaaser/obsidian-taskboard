#!/usr/bin/env node
// Creates one Taskboard task file. Dependency-free (node >= 20). Mirrors src/model/task.ts byte for byte.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const STATUSES = ["open", "in-progress", "done"];
export const PRIORITIES = ["high", "medium", "low"];
export const STATUS_FOLDER = { open: "Open", "in-progress": "In Progress", done: "Done" };

const pad = (n, len = 2) => String(n).padStart(len, "0");
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTimestamp = (d) => `${dateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

export function newId(now, rand = Math.random) {
  const suffix = Math.floor(rand() * 0x10000).toString(16).padStart(4, "0");
  return `t-${dateKey(now).replace(/-/g, "")}-${suffix}`;
}

export function fileNameFor(id) {
  const name = id
    .replace(/[\\/:*?"<>|#^[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80)
    .trim()
    .replace(/^\.+/, "");
  return `${name === "" ? "Task" : name}.md`;
}

function needsQuote(v) {
  if (v === "") return false;
  return (
    /^[\s\-?:,[\]{}#&*!|>'"%@`]/.test(v) ||
    /[:#]\s|\s#|[:\s]$/.test(v) ||
    /[\n\r\t]/.test(v) ||
    /^(true|false|null|yes|no|on|off|~)$/i.test(v) ||
    /^[+-]?\d+(\.\d+)?$/.test(v)
  );
}
const scalar = (v) => (needsQuote(v) ? JSON.stringify(v) : v);
const line = (key, value) => (value === "" ? `${key}:` : `${key}: ${value}`);

export function serialize(t) {
  const fm = [
    "type: task",
    line("id", scalar(t.id)),
    line("title", scalar(t.title)),
    line("status", t.status),
    line("priority", t.priority),
    line("vault", scalar(t.vault)),
    ...(t.related.length === 0 ? [] : ["related:", ...t.related.map((r) => `  - ${scalar(r)}`)]),
    line("targetDate", scalar(t.targetDate)),
    ...(t.targetTime === "" ? [] : [`targetTime: ${JSON.stringify(t.targetTime)}`]),
    line("order", String(t.order)),
    line("created", scalar(t.created)),
    line("updated", scalar(t.updated)),
    // Lets Obsidian find the file (named after the id) by its title.
    "aliases:",
    `  - ${JSON.stringify(t.title)}`,
  ];
  return `---\n${fm.join("\n")}\n---\n${t.notes === "" ? "" : `\n${t.notes}\n`}`;
}

function validDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

function listMd(dir) {
  try {
    return readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".md"));
  } catch {
    return [];
  }
}

/** Largest `order` in a folder, or undefined when it holds no tasks. */
function maxOrder(dir) {
  let max;
  for (const f of listMd(dir)) {
    const head = readFileSync(join(dir, f), "utf8").split(/\r?\n---/)[0];
    const m = /^order:[ \t]+(-?\d+(?:\.\d+)?)[ \t]*$/m.exec(head);
    if (m && (max === undefined || Number(m[1]) > max)) max = Number(m[1]);
  }
  return max;
}

/**
 * The vault's name as the plugin sees it: the "Vault name" setting, else the name of the vault folder.
 * Walks up from the task location to the folder that contains `.obsidian`.
 */
export function detectVault(location) {
  let dir = resolve(location);
  for (;;) {
    if (existsSync(join(dir, ".obsidian"))) {
      try {
        const data = JSON.parse(readFileSync(join(dir, ".obsidian", "plugins", "taskboard", "data.json"), "utf8"));
        if (typeof data.vaultName === "string" && data.vaultName.trim() !== "") return data.vaultName.trim();
      } catch {
        // no plugin data: fall back to the folder name, like the plugin does
      }
      return basename(dir);
    }
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

const isDir = (p) => existsSync(p) && statSync(p).isDirectory();

/** The plugin's "Tasks folder name" setting of the vault that contains `start` ("Tasks" by default). */
export function tasksDirName(start) {
  let dir = resolve(start);
  for (;;) {
    if (isDir(join(dir, ".obsidian"))) {
      try {
        const name = JSON.parse(readFileSync(join(dir, ".obsidian", "plugins", "taskboard", "data.json"), "utf8")).tasksFolderName;
        if (typeof name === "string" && name.trim() !== "") return name.trim();
      } catch {
        // no plugin data: default name
      }
      return "Tasks";
    }
    const parent = dirname(dir);
    if (parent === dir) return "Tasks";
    dir = parent;
  }
}

/**
 * Finds the folder that contains "Tasks" from any path: the path itself if it contains a Tasks folder, otherwise the
 * vault above it, using the plugin's "Task location" setting (empty = vault root). Returns undefined if none is found.
 */
export function resolveLocation(start) {
  const from = resolve(start);
  if (isDir(join(from, tasksDirName(from)))) return from;
  let dir = from;
  for (;;) {
    if (isDir(join(dir, ".obsidian"))) {
      let folder = "";
      try {
        folder = JSON.parse(readFileSync(join(dir, ".obsidian", "plugins", "taskboard", "data.json"), "utf8")).taskFolder ?? "";
      } catch {
        // no plugin data: default location is the vault root
      }
      const candidate = join(dir, String(folder).replace(/^\/+|\/+$/g, ""));
      return isDir(join(candidate, tasksDirName(dir))) ? candidate : undefined;
    }
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

/**
 * Creates the task file and returns its path.
 * opts: location (any folder in the vault or the one containing "Tasks"; `root` is an alias), title, status, priority, related (array), date, time,
 * vault (only for another vault), ownVault (override of the detected vault name), notes, now
 */
export function createTaskFile(opts) {
  const title = (opts.title ?? "").replace(/\s+/g, " ").trim();
  if (!title) throw new Error("--title is required");
  const status = opts.status ?? "open";
  const priority = opts.priority ?? "medium";
  if (!STATUSES.includes(status)) throw new Error(`--status must be one of ${STATUSES.join(", ")}`);
  if (!PRIORITIES.includes(priority)) throw new Error(`--priority must be one of ${PRIORITIES.join(", ")}`);
  const date = opts.date ?? "";
  if (date !== "" && !validDate(date)) throw new Error("--date must be a real date as YYYY-MM-DD");
  let time = opts.time ?? "";
  if (time !== "") {
    if (!/^\d{1,2}:\d{2}$/.test(time) || +time.split(":")[0] > 23 || +time.split(":")[1] > 59) throw new Error("--time must be HH:MM (00:00-23:59)");
    time = time.padStart(5, "0");
  }
  const location = opts.location ?? opts.root;
  if (!location) throw new Error("--location is required (any folder inside the vault, or the folder that contains Tasks)");
  if (!isDir(resolve(location))) throw new Error(`--location does not exist or is not a folder: ${resolve(location)}`);
  const root = resolveLocation(location);
  if (!root) {
    throw new Error(`no Tasks folder found for ${resolve(location)}. Pass the vault folder or the Task location from the plugin settings (the folder that contains "Tasks").`);
  }

  // The task belongs to this vault unless --vault names another one (then it goes to the outbox).
  const ownVault = opts.ownVault ?? detectVault(root);
  if (!ownVault) throw new Error("could not determine the vault name: no .obsidian folder above the location; pass --own-vault");
  const vault = opts.vault ?? ownVault;
  const foreign = vault !== ownVault;

  const tasks = join(root, tasksDirName(root));
  const items = join(tasks, "Items");
  const dir = foreign ? join(tasks, "Outbox") : join(items, STATUS_FOLDER[status]);
  if (!(dir + sep).startsWith(root + sep)) throw new Error("refusing path outside root");

  // The file is named after the id; both must be unused in every folder the plugin reads (older files have other names).
  // "On Hold" is the folder of a former status; the plugin empties it on its next load.
  const folders = [join(items, "On Hold"), join(tasks, "Outbox"), join(items, "Deleted"), join(items, "Deleted", "Outbox"), ...Object.values(STATUS_FOLDER).map((s) => join(items, s))];
  const idOf = (path) => /^id:[ \t]+(\S+)/m.exec(readFileSync(path, "utf8").split(/\r?\n---/)[0])?.[1] ?? "";
  const taken = new Set(folders.flatMap((d) => listMd(d).flatMap((f) => [f.toLowerCase(), `${idOf(join(d, f))}.md`])));
  const now = opts.now ?? new Date();
  let id = newId(now);
  while (taken.has(fileNameFor(id))) id = newId(now);

  const ts = localTimestamp(now);
  // Same rule as the plugin when appending: last order in the list + 1000 (1000 for an empty list).
  const order = (maxOrder(dir) ?? 0) + 1000;
  const task = {
    id, title, status, priority, vault, related: [...new Set((opts.related ?? []).map((r) => r.trim()).filter(Boolean))],
    targetDate: date, targetTime: time, order, created: ts, updated: ts,
    notes: (opts.notes ?? "").replace(/\r\n/g, "\n").replace(/\n+$/, ""),
  };
  mkdirSync(dir, { recursive: true });
  const path = join(dir, fileNameFor(id));
  writeFileSync(path, serialize(task), { flag: "wx" }); // wx: never overwrite
  return path;
}

function parseArgs(argv) {
  const map = { location: "location", root: "location", title: "title", status: "status", priority: "priority", related: "related", date: "date", time: "time", vault: "vault", "own-vault": "ownVault", notes: "notes", "notes-file": "notesFile" };
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const key = map[argv[i].replace(/^--/, "")];
    if (!argv[i].startsWith("--") || !key) throw new Error(`unknown argument: ${argv[i]}`);
    if (i + 1 >= argv.length) throw new Error(`${argv[i]} needs a value`);
    if (key === "related") (out.related ??= []).push(argv[++i]);
    else out[key] = argv[++i];
  }
  out.location ??= process.env.TASKBOARD_LOCATION ?? process.cwd();
  if (out.notesFile !== undefined) {
    if (out.notes !== undefined) throw new Error("use either --notes or --notes-file");
    out.notes = readFileSync(out.notesFile, "utf8");
  }
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(createTaskFile(parseArgs(process.argv.slice(2))));
  } catch (e) {
    console.error(`create-task: ${e.message}`);
    process.exit(1);
  }
}
