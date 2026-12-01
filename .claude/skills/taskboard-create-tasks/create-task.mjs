#!/usr/bin/env node
// Creates one Taskboard task file. Dependency-free (node >= 20). Mirrors src/model/task.ts byte for byte.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const STATUSES = ["open", "in-progress", "on-hold", "done"];
export const PRIORITIES = ["high", "medium", "low"];
export const STATUS_FOLDER = { open: "Open", "in-progress": "In Progress", "on-hold": "On Hold", done: "Done" };

const pad = (n, len = 2) => String(n).padStart(len, "0");
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTimestamp = (d) => `${dateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

export function newId(now, rand = Math.random) {
  const suffix = Math.floor(rand() * 0x10000).toString(16).padStart(4, "0");
  return `t-${dateKey(now).replace(/-/g, "")}-${suffix}`;
}

export function fileNameFor(title) {
  const name = title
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
    line("id", scalar(t.id)),
    line("title", scalar(t.title)),
    line("status", t.status),
    line("priority", t.priority),
    line("vault", scalar(t.vault)),
    line("category", scalar(t.category)),
    line("targetDate", scalar(t.targetDate)),
    ...(t.targetTime === "" ? [] : [`targetTime: ${JSON.stringify(t.targetTime)}`]),
    line("order", String(t.order)),
    line("created", scalar(t.created)),
    line("updated", scalar(t.updated)),
    "tags: [task]",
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
 * Creates the task file and returns its path.
 * opts: root, title, status, priority, category, date, time, vault, ownVault, notes, now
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
  if (!opts.root) throw new Error("--root is required");
  const root = resolve(opts.root);
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`--root does not exist or is not a folder: ${root}`);

  // Without --own-vault the task simply belongs to the root's vault. Outbox only when both names are given and differ.
  const ownVault = opts.ownVault ?? "";
  const vault = opts.vault ?? ownVault;
  const foreign = opts.vault !== undefined && opts.ownVault !== undefined && opts.vault !== ownVault;

  const tasks = join(root, "Tasks");
  const items = join(tasks, "Items");
  const dir = foreign ? join(tasks, "Outbox") : join(items, STATUS_FOLDER[status]);
  if (!(dir + sep).startsWith(root + sep)) throw new Error("refusing path outside root");

  // File names must be unique (case-insensitive) across every folder the plugin reads.
  const folders = [join(tasks, "Outbox"), ...Object.values(STATUS_FOLDER).map((s) => join(items, s))];
  const taken = new Set(folders.flatMap(listMd).map((f) => f.toLowerCase()));
  const base = fileNameFor(title).replace(/\.md$/, "");
  let name = `${base}.md`;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base}-${n}.md`;

  const now = opts.now ?? new Date();
  const ts = localTimestamp(now);
  // Same rule as the plugin when appending: last order in the list + 1000 (1000 for an empty list).
  const order = (maxOrder(dir) ?? 0) + 1000;
  const task = {
    id: newId(now), title, status, priority, vault, category: opts.category ?? "",
    targetDate: date, targetTime: time, order, created: ts, updated: ts,
    notes: (opts.notes ?? "").replace(/\r\n/g, "\n").replace(/\n+$/, ""),
  };
  mkdirSync(dir, { recursive: true });
  const path = join(dir, name);
  writeFileSync(path, serialize(task), { flag: "wx" }); // wx: never overwrite
  return path;
}

function parseArgs(argv) {
  const map = { root: "root", title: "title", status: "status", priority: "priority", category: "category", date: "date", time: "time", vault: "vault", "own-vault": "ownVault", notes: "notes", "notes-file": "notesFile" };
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const key = map[argv[i].replace(/^--/, "")];
    if (!argv[i].startsWith("--") || !key) throw new Error(`unknown argument: ${argv[i]}`);
    if (i + 1 >= argv.length) throw new Error(`${argv[i]} needs a value`);
    out[key] = argv[++i];
  }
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
