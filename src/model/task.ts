export const STATUSES = ["open", "in-progress", "on-hold", "done"] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<Status, string> = {
  open: "Open",
  "in-progress": "In Progress",
  "on-hold": "On Hold",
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
  /** Customers, projects, notes, tags: plain text or `[[wikilinks]]`. */
  related: string[];
  /**
   * The file's own `related` lines (and the `category` line of a task written before Related existed),
   * written back verbatim until Related is changed.
   */
  relatedLines?: string;
  /** YYYY-MM-DD, empty string = backlog */
  targetDate: string;
  /** "HH:MM", or empty when no time is set. */
  targetTime: string;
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

export function nextStatus(status: Status): Status {
  return STATUSES[(STATUSES.indexOf(status) + 1) % STATUSES.length];
}

// ---------- parsing / serializing ----------

const KNOWN_KEYS = new Set([
  "id", "title", "status", "priority", "vault", "category", "related", "targetDate", "targetTime", "timeSpent", "timerStart", "order", "created", "updated", "tags", "source",
]);

interface Entry {
  key: string;
  value: string;
  lines: string[];
}

function splitEntries(frontmatter: string): Entry[] {
  const entries: Entry[] = [];
  for (const line of frontmatter.split(/\r?\n/)) {
    const m = /^([A-Za-z_][\w-]*):(?:[ \t]+(.*))?$/.exec(line);
    if (m) {
      entries.push({ key: m[1], value: (m[2] ?? "").trim(), lines: [line] });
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

export function parseTask(text: string): Task | null {
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(text);
  if (!m) return null;

  const task: Task = {
    id: "",
    title: "",
    status: "open",
    priority: "medium",
    vault: "",
    related: [],
    targetDate: "",
    targetTime: "",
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

  let related: string[] | undefined;
  let category: string[] | undefined;
  const relatedLines: string[] = [];
  for (const entry of splitEntries(m[1])) {
    const value = unquote(entry.value);
    switch (entry.key) {
      case "id": task.id = value; break;
      case "title": task.title = value; break;
      case "status": task.status = (STATUSES as readonly string[]).includes(value) ? (value as Status) : "open"; break;
      case "priority": task.priority = (PRIORITIES as readonly string[]).includes(value) ? (value as Priority) : "medium"; break;
      case "vault": task.vault = value; break;
      case "category": category = parseList(entry); relatedLines.push(...entry.lines); break;
      case "related": related = parseList(entry); relatedLines.push(...entry.lines); break;
      case "targetDate": task.targetDate = value; break;
      case "targetTime": task.targetTime = /^\d{1,2}:\d{2}$/.test(value) ? value.padStart(5, "0") : ""; break;
      case "timeSpent": task.timeSpent = Number.isFinite(Number(value)) && Number(value) > 0 ? Math.round(Number(value)) : 0; break;
      case "timerStart": task.timerStart = Number.isNaN(Date.parse(value)) ? "" : value; break;
      case "order": task.order = Number.isFinite(Number(value)) ? Number(value) : 0; break;
      case "created": task.created = value; break;
      case "updated": task.updated = value; break;
      case "tags": task.tags = parseList(entry); break;
      case "source": task.source = value; break;
      default:
        if (!KNOWN_KEYS.has(entry.key)) task.extra.push(entry.lines.join("\n"));
    }
  }
  if (task.id === "") return null;
  if (relatedLines.length > 0) task.relatedLines = relatedLines.join("\n");
  task.related = related ?? category ?? [];

  let body = m[2];
  if (body.startsWith("\r\n")) body = body.slice(2);
  else if (body.startsWith("\n")) body = body.slice(1);
  if (body.endsWith("\r\n")) body = body.slice(0, -2);
  else if (body.endsWith("\n")) body = body.slice(0, -1);
  task.notes = body;
  return task;
}

function line(key: string, value: string): string {
  return value === "" ? `${key}:` : `${key}: ${value}`;
}

export function serializeTask(q: Task): string {
  const tags = q.tags.includes("task") ? q.tags : ["task", ...q.tags];
  const fm = [
    line("id", scalar(q.id)),
    line("title", scalar(q.title)),
    line("status", q.status),
    line("priority", q.priority),
    line("vault", scalar(q.vault)),
    ...(q.relatedLines !== undefined ? [q.relatedLines] : q.related.length === 0 ? [] : ["related:", ...q.related.map((r) => `  - ${scalar(r)}`)]),
    line("targetDate", scalar(q.targetDate)),
    // Only written when set, so tasks without a time stay byte-identical. Always quoted: an unquoted
    // 14:30 would be read as a number by YAML 1.1 parsers.
    ...(q.targetTime === "" ? [] : [`targetTime: ${JSON.stringify(q.targetTime)}`]),
    // Time tracking: only written when used, so other tasks stay byte-identical.
    ...(q.timeSpent > 0 ? [`timeSpent: ${q.timeSpent}`] : []),
    ...(q.timerStart === "" ? [] : [`timerStart: ${JSON.stringify(q.timerStart)}`]),
    line("order", String(q.order)),
    line("created", scalar(q.created)),
    line("updated", scalar(q.updated)),
    `tags: [${tags.map(scalar).join(", ")}]`,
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

/** File name for a task: its title, with characters removed that are invalid in file names or break links. */
export function fileNameFor(title: string): string {
  const name = title
    .replace(/[\\/:*?"<>|#^[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80)
    .trim()
    .replace(/^\.+/, "");
  return `${name === "" ? "Task" : name}.md`;
}

export interface NewTask {
  title: string;
  vault: string;
  order: number;
  related?: string[];
  status?: Status;
  priority?: Priority;
  targetDate?: string;
  targetTime?: string;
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
    related: [...(init.related ?? [])],
    targetDate: init.targetDate ?? "",
    targetTime: init.targetTime ?? "",
    timeSpent: 0,
    timerStart: "",
    order: init.order,
    created: ts,
    updated: ts,
    tags: ["task"],
    notes: "",
    extra: [],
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
