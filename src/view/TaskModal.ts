import { AbstractInputSuggest, App, Modal, Platform, setIcon } from "obsidian";
import { openRelated } from "../linkParts";
import { addDayEntry } from "../model/dayLog";
import { relatedLink, relatedSuggestions } from "../model/related";
import { dateKey, elapsedSeconds, formatDuration, PRIORITIES, PRIORITY_LABEL, STATUSES, STATUS_LABEL, type Priority, type Status } from "../model/task";
import type { TaskPatch, TaskStore } from "../store";
import { openTaskFile } from "./taskMenu";
import { mountNotesEditor, type NotesEditor } from "./notesEditor";
import { openWhenPopup, type WhenField, type WhenPopup } from "./whenPopup";

interface Draft {
  title: string;
  status: Status;
  priority: Priority;
  vault: string;
  related: string[];
  targetDate: string;
  targetTime: string;
  notes: string;
}

/** Obsidian's own suggestion list for the Related input; notes carry a link icon. */
class RelatedSuggest extends AbstractInputSuggest<string> {
  constructor(app: App, input: HTMLInputElement, private find: (query: string) => string[], private pick: (entry: string) => void) {
    super(app, input);
  }

  protected getSuggestions(query: string): string[] {
    return this.find(query);
  }

  renderSuggestion(entry: string, el: HTMLElement): void {
    const link = relatedLink(entry);
    el.addClass("tb-related-suggestion");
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
  /** Takes over text still sitting in the Related input, so closing does not lose it. */
  private commitRelated: () => void = () => {};

  constructor(app: App, private store: TaskStore, private id: string | null, init: { targetDate?: string; status?: Status } = {}) {
    super(app);
    const q = id ? store.get(id) : undefined;
    this.draft = q
      ? { title: q.title, status: q.status, priority: q.priority, vault: q.vault, related: q.related, targetDate: q.targetDate, targetTime: q.targetTime, notes: q.notes }
      : { title: "", status: init.status ?? "open", priority: "medium", vault: store.defaultVault(), related: [], targetDate: init.targetDate ?? "", targetTime: "", notes: "" };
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
    const priority = row("signal", "Priority", features.priority).createEl("select", { cls: "tb-pill is-plain" });
    for (const p of PRIORITIES) priority.createEl("option", { value: p, text: PRIORITY_LABEL[p] });
    priority.value = this.draft.priority;
    priority.dataset.priority = this.draft.priority;
    priority.addEventListener("change", () => {
      priority.dataset.priority = priority.value;
      this.set({ priority: priority.value as Priority });
    });

    // Related: works like a list property, chips followed by a text input with suggestions
    const relatedEl = row("tag", "Related", features.category);
    relatedEl.addClass("tb-related-field");
    const chips = relatedEl.createSpan({ cls: "tb-related" });
    const input = relatedEl.createEl("input", { cls: "tb-field", type: "text", attr: { placeholder: "Add …", "aria-label": "Add related" } });
    relatedEl.addEventListener("click", (e) => {
      if (e.target === relatedEl) input.focus();
    });
    const taskFiles = new Set(this.store.all().map((t) => this.store.filePath(t.id)));
    const notes = this.app.vault
      .getMarkdownFiles()
      .filter((f) => !taskFiles.has(f.path))
      .map((f) => this.app.metadataCache.fileToLinktext(f, "", true));
    const addChip = (entry: string) => {
      const chip = chips.createSpan({ cls: "tb-tag tb-cat", title: entry });
      const link = relatedLink(entry);
      const label = link?.label ?? entry;
      if (link) {
        const open = chip.createEl("button", { cls: "tb-related-open", text: label, attr: { type: "button" } });
        open.addEventListener("click", () => {
          const path = this.id ? this.store.filePath(this.id) : undefined;
          if (openRelated(this.app, this.store, this.draft.vault, link.target, path ?? "")) this.close();
        });
      } else chip.createSpan({ text: label });
      const remove = chip.createEl("button", { cls: "tb-related-remove", attr: { type: "button", "aria-label": `Remove ${label}` } });
      setIcon(remove, "x");
      remove.addEventListener("click", () => {
        chip.remove();
        this.set({ related: this.draft.related.filter((r) => r !== entry) });
        input.focus();
      });
    };
    const addRelated = (entry: string) => {
      input.value = "";
      if (entry === "" || this.draft.related.includes(entry)) return;
      this.set({ related: [...this.draft.related, entry] });
      addChip(entry);
    };
    this.commitRelated = () => addRelated(input.value.trim());
    this.draft.related.forEach(addChip);
    new RelatedSuggest(
      this.app,
      input,
      (query) => relatedSuggestions(query, this.store.related(this.draft.vault), notes, this.draft.vault === this.store.defaultVault(), this.draft.related),
      addRelated,
    );
    // "change" covers leaving the field, Enter the case without an open suggestion list.
    input.addEventListener("change", () => this.commitRelated());
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        this.commitRelated();
      }
    });

    // Due date and time share one control; the time stays optional and independent of the date.
    const when = row("calendar-clock", "Due date").createDiv({ cls: "tb-when" });
    const whenPart = (type: "date" | "time", key: "targetDate" | "targetTime", label: string, clearLabel: string): WhenField => {
      const part = when.createDiv({ cls: "tb-when-part" });
      const input = part.createEl("input", { cls: "tb-field", type, attr: { "aria-label": label, "aria-haspopup": "dialog" } });
      input.value = this.draft[key];
      input.readOnly = Platform.isMobile; // there, focusing the input would open the system picker
      const clear = part.createEl("button", { cls: "clickable-icon tb-prop-clear", attr: { "aria-label": clearLabel } });
      setIcon(clear, "x");
      const save = () => {
        clear.toggle(input.value !== "");
        this.set({ [key]: input.value });
        this.whenPopup?.refresh();
      };
      clear.toggle(input.value !== "");
      input.addEventListener("change", save);
      clear.addEventListener("click", () => {
        input.value = "";
        save();
        input.focus();
      });
      // preventDefault keeps the browser's own picker closed.
      const openPopup = (e: Event) => {
        e.preventDefault();
        this.whenPopup ??= openWhenPopup(this, when, input, date, time, () => (this.whenPopup = null));
      };
      input.addEventListener("click", openPopup);
      input.addEventListener("keydown", (e) => {
        // The keys that open the browser's picker
        if (e.key !== " " && e.key !== "F4" && !(e.altKey && e.key === "ArrowDown")) return;
        openPopup(e);
        this.whenPopup?.focus();
      });
      return { input, save };
    };
    const date = whenPart("date", "targetDate", "Due date", "Clear date (back to backlog)");
    const time = features.targetTime ? whenPart("time", "targetTime", "Due time", "Clear time") : null;

    // Vault
    const vaults = this.store.vaults();
    if (!vaults.includes(this.draft.vault)) vaults.push(this.draft.vault);
    const vault = row("vault", "Vault", this.store.showVault()).createEl("select", { cls: "tb-pill is-plain is-vault" });
    for (const v of vaults) vault.createEl("option", { value: v, text: v });
    vault.value = this.draft.vault;
    vault.addEventListener("change", () => {
      // Related entries belong to a vault, so a vault change starts with none.
      input.value = "";
      chips.empty();
      this.set({ vault: vault.value, related: [] });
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
    this.editor = mountNotesEditor(this.app, notesEl, entry?.notes ?? this.draft.notes, (value) => this.set({ notes: value }));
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
    this.commitRelated();
    this.flush();
    this.editor?.destroy();
    this.editor = null;
    this.contentEl.empty();
  }

  /** Opens the task's Markdown file as a normal note and closes the dialog. */
  private async openAsNote(): Promise<void> {
    this.commitRelated();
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
