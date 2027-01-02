import { AbstractInputSuggest, App, Modal, setIcon } from "obsidian";
import { openProject } from "../linkParts";
import { addDayEntry } from "../model/dayLog";
import { parseKey } from "../model/dates";
import { endOf, formatRange, isDay, type DueRange } from "../model/range";
import { projectLink, projectSuggestions } from "../model/project";
import { dateKey, elapsedSeconds, formatDuration, PRIORITIES, PRIORITY_LABEL, STATUSES, STATUS_LABEL, type Priority, type Status } from "../model/task";
import type { TaskPatch, TaskStore } from "../store";
import { PRIORITY_ICON } from "./icons";
import { openTaskFile } from "./taskMenu";
import type { NewTaskInit } from "./dnd";
import { mountNotesEditor, type NotesEditor } from "./notesEditor";
import { openWhenPopup, type WhenPopup } from "./whenPopup";

interface Draft {
  title: string;
  status: Status;
  priority: Priority;
  vault: string;
  project: string;
  targetDate: string;
  targetTime: string;
  targetEndDate: string;
  targetEndTime: string;
  notes: string;
}

/** Obsidian's own suggestion list for the Project input; notes carry a link icon. */
class ProjectSuggest extends AbstractInputSuggest<string> {
  constructor(app: App, input: HTMLInputElement, private find: (query: string) => string[], private pick: (entry: string) => void) {
    super(app, input);
  }

  protected getSuggestions(query: string): string[] {
    return this.find(query);
  }

  renderSuggestion(entry: string, el: HTMLElement): void {
    const link = projectLink(entry);
    el.addClass("tb-project-suggestion");
    el.createSpan({ text: link ? entry.slice(2, -2) : entry });
    if (link) setIcon(el.createSpan(), "link");
  }

  selectSuggestion(entry: string): void {
    this.pick(entry);
    this.close();
  }
}

/**
 * Notion-style page for one task. `id === null` opens an empty draft that becomes a task
 * as soon as it has a title. Everything saves automatically (debounced).
 */
export class TaskModal extends Modal {
  private draft: Draft;
  private pending: TaskPatch = {};
  private timer: number | null = null;
  private editor: NotesEditor | null = null;
  private spentTick: number | null = null;
  private whenPopup: WhenPopup | null = null;
  /** Takes over text still sitting in the Project input, so closing does not lose it. */
  private commitProject: () => void = () => {};

  constructor(app: App, private store: TaskStore, private id: string | null, init: NewTaskInit = {}) {
    super(app);
    const q = id ? store.get(id) : undefined;
    this.draft = q
      ? { title: q.title, status: q.status, priority: q.priority, vault: q.vault, project: q.project, targetDate: q.targetDate, targetTime: q.targetTime, targetEndDate: q.targetEndDate, targetEndTime: q.targetEndTime, notes: q.notes }
      : { title: "", status: init.status ?? "open", priority: "medium", vault: store.defaultVault(), project: init.project ?? "", targetDate: init.targetDate ?? "", targetTime: "", targetEndDate: "", targetEndTime: "", notes: "" };
  }

  onOpen(): void {
    if (this.id && !this.store.get(this.id)) {
      this.close();
      return;
    }
    this.modalEl.addClass("tb-modal");
    this.titleEl.hide();
    const { contentEl } = this;
    contentEl.addClass("tb-page");

    const expand = this.modalEl.createEl("button", {
      cls: "clickable-icon tb-modal-open",
      attr: { "aria-label": "Open as note in Obsidian" },
    });
    setIcon(expand, "maximize-2");
    expand.addEventListener("click", () => void this.openAsNote());
    const existing = this.id ? this.store.get(this.id) : undefined;

    const title = contentEl.createEl("input", {
      cls: "tb-page-title",
      type: "text",
      attr: { placeholder: "New task", "aria-label": "Title" },
    });
    title.value = this.draft.title;
    title.addEventListener("input", () => this.set({ title: title.value }));

    const props = contentEl.createDiv({ cls: "tb-props" });
    const features = this.store.features;
    // Rows of disabled features stay in the DOM (the code below wires them up) but are hidden.
    const row = (icon: string, label: string, visible = true) => {
      const r = props.createDiv({ cls: "tb-prop" });
      if (!visible) r.hide();
      const l = r.createDiv({ cls: "tb-prop-label" });
      setIcon(l.createSpan({ cls: "tb-prop-icon" }), icon);
      l.createSpan({ text: label });
      return r.createDiv({ cls: "tb-prop-value" });
    };

    // Status: coloured pill
    const status = row("loader-circle", "Status").createEl("select", { cls: "tb-pill" });
    for (const s of STATUSES) status.createEl("option", { value: s, text: STATUS_LABEL[s] });
    status.value = this.draft.status;
    status.dataset.status = this.draft.status;
    status.addEventListener("change", () => {
      status.dataset.status = status.value;
      this.set({ status: status.value as Status });
    });

    // Priority
    const priority = row(PRIORITY_ICON, "Priority", features.priority).createEl("select", { cls: "tb-pill is-plain" });
    for (const p of PRIORITIES) priority.createEl("option", { value: p, text: PRIORITY_LABEL[p] });
    priority.value = this.draft.priority;
    priority.dataset.priority = this.draft.priority;
    priority.addEventListener("change", () => {
      priority.dataset.priority = priority.value;
      this.set({ priority: priority.value as Priority });
    });

    // Project: its name, followed by a text input with suggestions that sets or replaces it
    const projectEl = row("hash", "Project", features.category);
    projectEl.addClass("tb-project-field");
    const shown = projectEl.createSpan({ cls: "tb-project-value" });
    const input = projectEl.createEl("input", { cls: "tb-field", type: "text", attr: { "aria-label": "Set project" } });
    projectEl.addEventListener("click", (e) => {
      if (e.target === projectEl) input.focus();
    });
    const taskFiles = new Set(this.store.all().map((t) => this.store.filePath(t.id)));
    const notes = this.app.vault
      .getMarkdownFiles()
      .filter((f) => !taskFiles.has(f.path))
      .map((f) => this.app.metadataCache.fileToLinktext(f, "", true));
    const showProject = () => {
      const { project } = this.draft;
      shown.empty();
      input.setAttribute("placeholder", project === "" ? "Empty" : "Replace …");
      if (project === "") return;
      const link = projectLink(project);
      const label = link?.label ?? project;
      const el = shown.createSpan({ cls: "tb-project", title: project });
      setIcon(el.createSpan(), "hash");
      if (link) {
        const open = el.createEl("button", { cls: "tb-project-link", text: label, attr: { type: "button" } });
        open.addEventListener("click", () => {
          const path = this.id ? this.store.filePath(this.id) : undefined;
          if (openProject(this.app, this.store, this.draft.vault, link.target, path ?? "")) this.close();
        });
      } else el.createSpan({ text: label });
      const remove = shown.createEl("button", { cls: "clickable-icon tb-prop-clear", attr: { type: "button", "aria-label": `Remove ${label}` } });
      setIcon(remove, "x");
      remove.addEventListener("click", () => {
        this.set({ project: "" });
        showProject();
        input.focus();
      });
    };
    const setProject = (project: string) => {
      input.value = "";
      if (project === "" || project === this.draft.project) return;
      this.set({ project });
      showProject();
    };
    this.commitProject = () => setProject(input.value.trim());
    showProject();
    new ProjectSuggest(
      this.app,
      input,
      (query) => projectSuggestions(query, this.store.projects(this.draft.vault), notes, this.draft.vault === this.store.defaultVault(), this.draft.project),
      setProject,
    );
    // "change" covers leaving the field, Enter the case without an open suggestion list.
    input.addEventListener("change", () => this.commitProject());
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        this.commitProject();
      }
    });

    // Due date: the whole range as text; the popup edits it.
    const when = row("calendar-clock", "Due date").createDiv({ cls: "tb-when" });
    const whenButton = when.createEl("button", { cls: "tb-when-value", attr: { type: "button", "aria-haspopup": "dialog" } });
    whenButton.createSpan({ cls: "tb-sr-only", text: "Due date" });
    const whenText = whenButton.createSpan();
    const whenClear = when.createEl("button", { cls: "clickable-icon tb-prop-clear", attr: { type: "button", "aria-label": "Clear date (back to backlog)" } });
    setIcon(whenClear, "x");
    const showWhen = () => {
      const text = formatRange(this.draft, (key) => (isDay(key) ? parseKey(key).toLocaleDateString("en-GB", { dateStyle: "medium" }) : key), features.targetTime);
      whenText.empty();
      // Start and end are a block each, so an end that does not fit begins a new line.
      (text || "Empty").split(/ (?=→)/).forEach((part, i) => {
        if (i > 0) whenText.createSpan({ text: " " });
        // The date is a block too, so its time wraps first; the arrow stays with the day.
        const [date, time] = part.replace("→ ", "→\u00a0").split(/ (?=\d\d:\d\d$)/);
        const moment = whenText.createSpan({ cls: "tb-when-moment" });
        moment.createSpan({ cls: "tb-when-moment", text: date });
        if (time) moment.createSpan({ text: ` ${time}` });
      });
      whenButton.toggleClass("is-empty", text === "");
      whenClear.toggle(text !== "");
    };
    const due = {
      // A hand-written end that does not count is not shown, and only replaced once the due date is edited.
      get: (): DueRange => {
        const { targetDate, targetTime, targetEndDate, targetEndTime } = this.draft;
        const end = endOf(this.draft);
        return { targetDate, targetTime, targetEndDate: end ? targetEndDate : "", targetEndTime: end ? (features.targetTime ? end.time : targetEndTime) : "" };
      },
      set: (range: DueRange) => {
        const changed = Object.entries(range).filter(([key, value]) => this.draft[key as keyof DueRange] !== value);
        if (changed.length > 0) this.set(Object.fromEntries(changed));
        showWhen();
      },
    };
    showWhen();
    whenButton.addEventListener("click", () => {
      this.whenPopup ??= openWhenPopup(this, when, whenButton, due, features.targetTime, () => (this.whenPopup = null));
      this.whenPopup.focus();
    });
    whenClear.addEventListener("click", () => {
      // A time that is hidden because the feature is off stays in the file.
      due.set({ targetDate: "", targetTime: features.targetTime ? "" : this.draft.targetTime, targetEndDate: "", targetEndTime: "" });
      this.whenPopup?.refresh();
      whenButton.focus();
    });

    // Vault
    const vaults = this.store.vaults();
    if (!vaults.includes(this.draft.vault)) vaults.push(this.draft.vault);
    const vault = row("vault", "Vault", this.store.showVault()).createEl("select", { cls: "tb-pill is-plain is-vault" });
    for (const v of vaults) vault.createEl("option", { value: v, text: v });
    vault.value = this.draft.vault;
    vault.addEventListener("change", () => {
      // A project belongs to a vault, so a vault change starts with none.
      input.value = "";
      this.set({ vault: vault.value, project: "" });
      showProject();
    });

    if (existing) {
      const created = new Date(existing.created);
      const text = Number.isNaN(created.getTime()) ? existing.created : created.toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" });
      row("history", "Created").createSpan({ cls: "tb-prop-static", text });
    }

    if (existing) {
      // Tracked time, live while a timer runs. The same value is stored as `timeSpent` (seconds) in the file.
      const spent = row("timer", "Time spent", features.timeTracking).createSpan({ cls: "tb-prop-static" });
      const showSpent = () => {
        const q = this.id ? this.store.get(this.id) : undefined;
        if (!q) return;
        spent.setText(q.timerStart !== "" || q.timeSpent > 0 ? formatDuration(elapsedSeconds(q, Date.now()), q.timerStart !== "") : "Not tracked");
      };
      showSpent();
      this.spentTick = window.setInterval(showSpent, 1000);
    }

    contentEl.createDiv({ cls: "tb-page-divider" });
    const notesEl = contentEl.createDiv({ cls: "tb-notes-editor" });
    // Clicking the empty part below the text still puts the cursor into the editor.
    notesEl.addEventListener("click", (e) => {
      if (e.target === notesEl) this.editor?.focus();
    });
    // Today's heading is only shown: draft and file get it with the first edit of the notes.
    const entry = existing && existing.status !== "done" ? addDayEntry(this.draft.notes, dateKey(new Date())) : null;
    this.editor = mountNotesEditor(this.app, notesEl, entry?.notes ?? this.draft.notes, (value) => {
      // The store starts the task; the select only has to show it.
      if (status.value === "open" && value.trim() !== "") status.value = status.dataset.status = "in-progress";
      this.set({ notes: value });
    });
    if (entry) this.editor.setCursor(entry.line);

    if (this.id) {
      const del = contentEl.createEl("button", { cls: "tb-page-delete", attr: { "aria-label": "Delete task" } });
      setIcon(del, "trash-2");
      del.addEventListener("click", () => {
        this.flush(); // edits still waiting for the debounce belong in the deleted file
        if (this.id) this.store.remove(this.id);
        this.id = null;
        this.draft.title = "";
        this.close();
      });
    }

    title.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        this.editor?.focus();
      }
    });
    if (!this.id) title.focus();
  }

  onClose(): void {
    this.whenPopup?.close();
    if (this.spentTick !== null) window.clearInterval(this.spentTick);
    this.spentTick = null;
    this.commitProject();
    this.flush();
    this.editor?.destroy();
    this.editor = null;
    this.contentEl.empty();
  }

  /** Opens the task's Markdown file as a normal note and closes the dialog. */
  private async openAsNote(): Promise<void> {
    this.commitProject();
    this.flush();
    if (this.id && (await openTaskFile(this.app, this.store, this.id))) this.close();
  }

  private set(patch: TaskPatch): void {
    Object.assign(this.draft, patch);
    this.pending = { ...this.pending, ...patch };
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.flush(), 400);
  }

  private flush(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    if (Object.keys(this.pending).length === 0) return;

    if (this.id === null) {
      // A draft only becomes a task once it has a title; until then edits stay in the draft.
      if (this.draft.title.trim() === "") return;
      const { notes, ...rest } = this.draft;
      const task = this.store.create({ ...rest, title: rest.title.trim() });
      this.id = task.id;
      if (notes !== "") this.store.update(task.id, { notes });
      this.pending = {};
      return;
    }

    const patch = { ...this.pending };
    if (patch.title !== undefined) patch.title = patch.title.trim() === "" ? undefined : patch.title.trim();
    if (patch.title === undefined) delete patch.title;
    this.pending = {};
    this.store.update(this.id, patch);
  }
}
