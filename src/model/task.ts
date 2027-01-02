export const STATUSES = ["open", "in-progress", "done"] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<Status, string> = {
  open: "Open",
  "in-progress": "In Progress",
  done: "Done",
};

export const PRIORITIES = ["high", "medium", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PRIORITY_LABEL: Record<Priority, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
};

export interface Task {
  id: string;
  title: string;
  status: Status;
  priority: Priority;
  vault: string;
  /** Plain text or a `[[wikilink]]`, empty when the task has none. */
  project: string;
  /** The `project` lines of the file, written back verbatim until the project is changed. Missing when it comes from `legacyLines`. */
  projectLines?: string;
  /** The `related` / `category` lines of older versions, always written back verbatim. */
  legacyLines?: string;
  /** YYYY-MM-DD, empty string = backlog */
  targetDate: string;
  /** "HH:MM", or empty when no time is set. */
  targetTime: string;
  /** Last day (YYYY-MM-DD), or empty. Kept as written when invalid or before the start; `endOf` tells what counts. */
  targetEndDate: string;
  /** "HH:MM" on the last day, or empty. Kept as written when invalid. */
  targetEndTime: string;
  /** Tracked working time in seconds, without the currently running stretch. */
  timeSpent: number;
  /** ISO timestamp (UTC) of the running timer's start; empty when no timer runs. */
  timerStart: string;
  order: number;
  created: string;
  updated: string;
  tags: string[];
  /** Markdown body of the file */
  notes: string;
  /** Raw frontmatter blocks of keys this plugin does not know; written back unchanged. */
  extra: string[];
  /** Wikilink to the note this task was created from, e.g. `[[Projects/Plan]]`; empty when created on the board. */
  source: string;
}

// ---------- parsing / serializing ----------

const KNOWN_KEYS = new Set([
  "type", "id", "title", "status", "priority", "vault", "project", "category", "related", "targetDate", "targetTime", "targetEndDate", "targetEndTime", "timeSpent", "timerStart", "order", "created", "updated", "tags", "source",
]);

interface Entry {
  key: string;
  value: string;
  lines: string[];
}

/**
 * A top-level property: a quoted or plain key, then a colon. Brackets, commas, quotes and `- ` at the line start
 * belong to an unindented list of the property above, and a colon after ` #` to a comment.
 */
const KEY = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|(?![-?](?:\s|$))[^\s#[\]{},"'](?:(?!\s#).)*?)[ \t]*:(?:[ \t\r\n]|$)/;

function keyOf(line: string): string | undefined {
  const m = KEY.exec(line);
  return m ? unquote(m[1]) : undefined;
}

function splitEntries(frontmatter: string): Entry[] {
  const entries: Entry[] = [];
  for (const line of frontmatter.split(/\r?\n/)) {
    const m = KEY.exec(line);
    if (m) {
      entries.push({ key: unquote(m[1]), value: line.slice(m[0].length).trim(), lines: [line] });
    } else if (entries.length > 0) {
      entries[entries.length - 1].lines.push(line);
    }
  }
  return entries;
}

function unquote(raw: string): string {
  const v = raw.trim();
  if (v.startsWith('"')) {
    try {
      return JSON.parse(v) as string;
    } catch {
      return v.slice(1, -1);
    }
  }
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) {
    return v.slice(1, -1).replace(/''/g, "'");
  }
  return v;
}

function needsQuote(v: string): boolean {
  if (v === "") return false;
  return (
    /^[\s\-?:,[\]{}#&*!|>'"%@`]/.test(v) ||
    /[:#]\s|\s#|[:\s]$/.test(v) ||
    /[\n\r\t]/.test(v) ||
    /^(true|false|null|yes|no|on|off|~)$/i.test(v) ||
    /^[+-]?\d+(\.\d+)?$/.test(v)
  );
}

function scalar(v: string): string {
  return needsQuote(v) ? JSON.stringify(v) : v;
}

/** Items of an inline list; commas inside quotes or an unquoted [[wikilink]] do not split. */
const FLOW_ITEM = /"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|(?:\[\[[^[\]]*\]\]|[^,\s"'])(?:\[\[[^[\]]*\]\]|[^,])*/g;

/** A frontmatter list: inline, block or a single scalar. */
function parseList(entry: Entry): string[] {
  // A bare [[x]] is a wikilink, not a nested list.
  if (entry.value.startsWith("[") && !/^\[\[[^[\]]*\]\]$/.test(entry.value)) {
    const inline = [entry.value, ...entry.lines.slice(1)].join(" ").trim().replace(/^\[|\]$/g, "");
    return (inline.match(FLOW_ITEM) ?? []).map((t) => unquote(t)).filter((t) => t !== "");
  }
  const tags: string[] = [];
  for (const line of entry.lines.slice(1)) {
    const m = /^\s*-\s+(.+)$/.exec(line);
    if (m) tags.push(unquote(m[1]));
  }
  if (entry.value && tags.length === 0) tags.push(unquote(entry.value));
  return tags;
}

/** A plain value; anything nested below it is kept as text, so that saving does not lose it. */
function textOf(entry: Entry, valid: RegExp): string {
  const value = unquote(entry.value);
  const rest = entry.lines.slice(1).join("\n").trim();
  return rest === "" || valid.test(value) ? value : `${entry.value}\n${rest}`.trim();
}

/** A line without its trailing comment; quoted values and wikilinks are skipped as a whole, so a `#` in them stays. */
const uncomment = (text: string): string =>
  text.replace(/(?<=(?:^|[[,]|^\s*-)\s*)(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*')|\[\[[^[\]]*\]\]|(?:^|\s+)#.*/g, (m) => (/^\s*#/.test(m) ? "" : m));

/** The project of a hand-written value: the first entry of a list; none for an empty or nested value. */
function projectOf(entry: Entry): string {
  const value = uncomment(entry.value);
  if (/^(?:null|~|\{.*)$/i.test(value)) return "";
  // A long text that YAML tools fold over several lines; a # in it is text.
  if (/^[|>][-+\d]*$/.test(value)) return entry.lines.slice(1).map((l) => l.trim()).filter(Boolean).join(" ");
  return parseList({ ...entry, value, lines: entry.lines.map(uncomment) })[0]?.trim() ?? "";
}

/** The `project` property of a changed project; it stays when empty, so the older properties do not count again. */
export const projectLine = (project: string): string => line("project", scalar(project));

const FILE = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/;

/** True when the file's `type` is set to anything but `task`: such a file is not ours and must never be touched. */
export function hasOtherType(text: string): boolean {
  return splitEntries(FILE.exec(text)?.[1] ?? "").some(
    ({ key, value, lines }) =>
      key === "type" &&
      (!/^(?:task|"task"|'task'|""|''|null|~|\[\s*\])?(?:(?:^|\s+)#.*)?$/.test(value) ||
        // A nested value, e.g. a block list.
        lines.slice(1).some((l) => /^(?:\s+[^\s#]|-)/.test(l))),
  );
}

export function parseTask(text: string): Task | null {
  const m = FILE.exec(text);
  if (!m || hasOtherType(text)) return null;

  const task: Task = {
    id: "",
    title: "",
    status: "open",
    priority: "medium",
    vault: "",
    project: "",
    targetDate: "",
    targetTime: "",
    targetEndDate: "",
    targetEndTime: "",
    timeSpent: 0,
    timerStart: "",
    order: 0,
    created: "",
    updated: "",
    tags: [],
    notes: "",
    extra: [],
    source: "",
  };

  let project: string | undefined;
  let related: string | undefined;
  let category: string | undefined;
  const projectLines: string[] = [];
  const legacyLines: string[] = [];
  for (const entry of splitEntries(m[1])) {
    const value = unquote(entry.value);
    switch (entry.key) {
      case "id": task.id = value; break;
      case "title": task.title = value; break;
      case "status": task.status = (STATUSES as readonly string[]).includes(value) ? (value as Status) : "open"; break;
      case "priority": task.priority = (PRIORITIES as readonly string[]).includes(value) ? (value as Priority) : "medium"; break;
      case "vault": task.vault = value; break;
      case "project": project = projectOf(entry); projectLines.push(...entry.lines); break;
      case "category": category = projectOf(entry); legacyLines.push(...entry.lines); break;
      case "related": related = projectOf(entry); legacyLines.push(...entry.lines); break;
      case "targetDate": task.targetDate = value; break;
      case "targetTime": task.targetTime = /^\d{1,2}:\d{2}$/.test(value) ? value.padStart(5, "0") : ""; break;
      case "targetEndDate": task.targetEndDate = textOf(entry, /^\d{4}-\d{2}-\d{2}$/); break;
      case "targetEndTime": task.targetEndTime = textOf(entry, /^\d{1,2}:\d{2}$/).replace(/^\d:\d{2}$/, "0$&"); break;
      case "timeSpent": task.timeSpent = Number.isFinite(Number(value)) && Number(value) > 0 ? Math.round(Number(value)) : 0; break;
      case "timerStart": task.timerStart = Number.isNaN(Date.parse(value)) ? "" : value; break;
      case "order": task.order = Number.isFinite(Number(value)) ? Number(value) : 0; break;
      case "created": task.created = value; break;
      case "updated": task.updated = value; break;
      case "tags": task.tags = parseList(entry).filter((t) => t !== "task"); break;
      case "source": task.source = value; break;
      default:
        if (!KNOWN_KEYS.has(entry.key)) task.extra.push(entry.lines.join("\n"));
    }
  }
  if (task.id === "") return null;
  if (projectLines.length > 0) task.projectLines = projectLines.join("\n");
  if (legacyLines.length > 0) task.legacyLines = legacyLines.join("\n");
  task.project = project ?? related ?? category ?? "";

  let body = m[2];
  if (body.startsWith("\r\n")) body = body.slice(2);
  else if (body.startsWith("\n")) body = body.slice(1);
  if (body.endsWith("\r\n")) body = body.slice(0, -2);
  else if (body.endsWith("\n")) body = body.slice(0, -1);
  task.notes = body;
  return task;
}

/** The lines of a `tags` property without the `task` tag; the property goes when no tag remains. */
function dropTaskTag(lines: string[]): string[] {
  if (/^tags:\s*(?:#.*)?\s*$/.test(lines[0])) {
    const kept = lines.filter((l) => !/^\s*-\s+(?:task|"task"|'task')(?:\s+#.*)?\s*$/.test(l));
    return kept.length === lines.length || kept.some((l) => /^\s*-/.test(l)) ? kept : kept.slice(1);
  }
  // Inline list or plain value, the rest of that line, the lines below.
  const m = /^(tags:[ \t]+)(?:\[((?:"(?:[^"\\]|\\.)*"|'[^']*'|[^\]"'])*)\]|([^[\n]*?))([ \t]*(?:[ \t]#.*)?\r?\n)([\s\S]*)$/.exec(lines.join(""));
  if (!m) return lines;
  const items = (m[2] ?? m[3]).match(/(?:"(?:[^"\\]|\\.)*"|'[^']*'|[^,])+/g) ?? [];
  const kept = items.filter((t) => unquote(t) !== "task");
  if (kept.length === items.length) return lines;
  if (kept.every((t) => t.trim() === "")) return [m[5]];
  const rest = kept.join(",").replace(/^[ \t]+(?!#)/, "");
  return [m[1], m[2] === undefined ? rest : `[${rest}]`, m[4], m[5]];
}

/**
 * The text of a task file with `type: task` as first property, without the `task` tag and with the former status
 * `on-hold` as `open`. Edits only those lines,
 * because parsing and serializing would normalise other values. Returns anything else (and migrated files) unchanged.
 */
export function migrateTask(text: string): string {
  const m = /^(---\r?\n)([\s\S]*?\n)(---[ \t]*(?:\r?\n|$)[\s\S]*)$/.exec(text);
  if (!m || !parseTask(text)) return text;
  const lines: string[] = m[2].match(/[^\n]*\n/g) ?? [];

  // Up to 1.3.1 there was a status On Hold; parseTask reads it as open, like every unknown status.
  lines.forEach((l, i) => {
    if (keyOf(l) === "status") lines[i] = l.replace(/(:[ \t]*)(["']?)on-hold\2(?=[ \t]*\r?\n|[ \t]+#)/, "$1open");
  });

  const tags = lines.findIndex((l) => keyOf(l) === "tags");
  if (tags >= 0) {
    const next = lines.findIndex((l, i) => i > tags && keyOf(l) !== undefined);
    const count = (next < 0 ? lines.length : next) - tags;
    lines.splice(tags, count, ...dropTaskTag(lines.slice(tags, tags + count)));
  }

  const type = lines.findIndex((l) => keyOf(l) === "type");
  const comment = /\s#.*/.exec(lines[type] ?? "")?.[0] ?? "";
  const typeLine = `type: task${comment}${m[1].slice(3)}`;
  if (type >= 0 && type === lines.findIndex((l) => !/^\s*(?:#|$)/.test(l))) lines[type] = typeLine;
  else {
    if (type >= 0) lines.splice(type, 1);
    lines.unshift(typeLine);
  }
  return m[1] + lines.join("") + m[3];
}

function line(key: string, value: string): string {
  return value === "" ? `${key}:` : `${key}: ${value}`;
}

export function serializeTask(q: Task): string {
  const fm = [
    "type: task",
    line("id", scalar(q.id)),
    line("title", scalar(q.title)),
    line("status", q.status),
    line("priority", q.priority),
    line("vault", scalar(q.vault)),
    ...(q.projectLines === undefined ? [] : [q.projectLines]),
    ...(q.legacyLines === undefined ? [] : [q.legacyLines]),
    line("targetDate", scalar(q.targetDate)),
    // Only written when set, so tasks without a time stay byte-identical. Always quoted: an unquoted
    // 14:30 would be read as a number by YAML 1.1 parsers.
    ...(q.targetTime === "" ? [] : [`targetTime: ${JSON.stringify(q.targetTime)}`]),
    // The end, like the time: only written when set.
    ...(q.targetEndDate === "" ? [] : [line("targetEndDate", scalar(q.targetEndDate))]),
    ...(q.targetEndTime === "" ? [] : [`targetEndTime: ${JSON.stringify(q.targetEndTime)}`]),
    // Time tracking: only written when used, so other tasks stay byte-identical.
    ...(q.timeSpent > 0 ? [`timeSpent: ${q.timeSpent}`] : []),
    ...(q.timerStart === "" ? [] : [`timerStart: ${JSON.stringify(q.timerStart)}`]),
    line("order", String(q.order)),
    line("created", scalar(q.created)),
    line("updated", scalar(q.updated)),
    ...(q.tags.length === 0 ? [] : [`tags: [${q.tags.map(scalar).join(", ")}]`]),
    ...(q.source === "" ? [] : [`source: ${JSON.stringify(q.source)}`]),
    ...q.extra,
  ];
  return `---\n${fm.join("\n")}\n---\n${q.notes === "" ? "" : `\n${q.notes}\n`}`;
}

// ---------- creation helpers ----------

const pad = (n: number, len = 2) => String(n).padStart(len, "0");

export function dateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function localTimestamp(d: Date): string {
  return `${dateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function newId(now: Date, rand: () => number = Math.random): string {
  const suffix = Math.floor(rand() * 0x10000).toString(16).padStart(4, "0");
  return `t-${dateKey(now).replace(/-/g, "")}-${suffix}`;
}

/** File name for a task: its id, with characters removed that are invalid in file names or break links (ids can be written by hand). */
export function fileNameFor(id: string): string {
  const name = id
    .replace(/[\\/:*?"<>|#^[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80)
    .trim()
    .replace(/^\.+/, "");
  return `${name === "" ? "Task" : name}.md`;
}

/** The entries of an `aliases` block, or null when it is not one of the plain forms that can be rewritten without loss. */
function parseAliases(block: string): string[] | null {
  if (!/^aliases:/i.test(block)) return null; // a quoted key, or a space before the colon
  const [first, ...rest] = block.split("\n");
  const value = first.slice("aliases:".length).trim();
  let items: string[] = [];
  if (value === "") {
    const indent = /^ */.exec(rest[0] ?? "")![0];
    if (!rest.every((l) => l.startsWith(`${indent}- `))) return null;
    items = rest.map((l) => l.slice(indent.length + 2).trim());
  } else if (rest.length > 0) {
    return null;
  } else if (value.startsWith("[") && value.endsWith("]")) {
    const left = value.slice(1, -1).replace(/\s*("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s,[\]{}"'][^,[\]{}]*)\s*(?:,|$)/g, (_, item: string) => {
      items.push(item.trim());
      return "";
    });
    if (left.trim() !== "") return null;
  } else {
    // One alias in Obsidian 1.16, but probably meant as several: left to the user.
    if (value.includes(",")) return null;
    items = [value];
  }
  const aliases: string[] = [];
  for (const item of items) {
    if (item.startsWith('"')) {
      try {
        aliases.push(JSON.parse(item) as string);
      } catch {
        return null;
      }
    } else if (/^'(?:[^']|'')*'$/.test(item)) aliases.push(unquote(item));
    // Comments, block scalars, nested values, numbers: not plain text.
    else if (item === "" || needsQuote(item)) return null;
    else aliases.push(item);
  }
  return aliases;
}

/**
 * `extra` with the title in the standard `aliases` list, so Obsidian finds the file (named after the id) by its title.
 * The alias of `oldTitle` is replaced, all others stay; a list that needs no change, or is written in a
 * form parseAliases does not know, is kept as written.
 */
export function withTitleAlias(extra: string[], title: string, oldTitle = title): string[] {
  const at = extra.findIndex((block) => keyOf(block)?.toLowerCase() === "aliases");
  const current = at < 0 ? [] : parseAliases(extra[at]);
  if (!current) return extra;
  const next = [...new Set([...current.map((a) => (a === oldTitle ? title : a)), title])].filter((a) => a !== "");
  if (JSON.stringify(next) === JSON.stringify(current)) return extra;
  // Always quoted: Obsidian ignores aliases that YAML reads as a number or date.
  const block = ["aliases:", ...next.map((a) => `  - ${JSON.stringify(a)}`)].join("\n");
  return at < 0 ? [...extra, block] : extra.map((b, i) => (i === at ? block : b));
}

export interface NewTask {
  title: string;
  vault: string;
  order: number;
  project?: string;
  status?: Status;
  priority?: Priority;
  targetDate?: string;
  targetTime?: string;
  targetEndDate?: string;
  targetEndTime?: string;
  source?: string;
}

export function createTask(init: NewTask, now: Date = new Date()): Task {
  const ts = localTimestamp(now);
  return {
    id: newId(now),
    title: init.title,
    status: init.status ?? "open",
    priority: init.priority ?? "medium",
    vault: init.vault,
    project: init.project ?? "",
    ...(init.project ? { projectLines: projectLine(init.project) } : {}),
    targetDate: init.targetDate ?? "",
    targetTime: init.targetTime ?? "",
    targetEndDate: init.targetEndDate ?? "",
    targetEndTime: init.targetEndTime ?? "",
    timeSpent: 0,
    timerStart: "",
    order: init.order,
    created: ts,
    updated: ts,
    tags: [],
    notes: "",
    extra: withTitleAlias([], init.title),
    source: init.source ?? "",
  };
}

/** Sort key between two neighbours; either may be missing (list start/end). */
export function orderBetween(prev: number | undefined, next: number | undefined): number {
  if (prev === undefined && next === undefined) return 1000;
  if (prev === undefined) return (next as number) - 1000;
  if (next === undefined) return prev + 1000;
  return (prev + next) / 2;
}

// ---------- time tracking ----------

/** Total tracked seconds including a running timer. */
export function elapsedSeconds(q: Pick<Task, "timeSpent" | "timerStart">, now: number): number {
  if (q.timerStart === "") return q.timeSpent;
  const start = Date.parse(q.timerStart);
  return q.timeSpent + (Number.isNaN(start) ? 0 : Math.max(0, Math.floor((now - start) / 1000)));
}

/** "1h 05m" for long spans, "12m" for short ones; with seconds while a timer runs ("1:05:09"). */
export function formatDuration(seconds: number, live = false): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const sec = seconds % 60;
  if (live) return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
  if (h > 0) return `${h}h ${pad(m)}m`;
  return m > 0 ? `${m}m` : seconds > 0 ? "<1m" : "0m";
}
