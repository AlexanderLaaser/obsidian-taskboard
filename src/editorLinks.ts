import { Prec, RangeSetBuilder, StateEffect } from "@codemirror/state";
import { Decoration, EditorView, keymap, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { editorInfoField, editorLivePreviewField, Notice, TFile } from "obsidian";
import type TaskPlugin from "./main";
import { createCheck, createLabel, labelKey } from "./linkParts";
import { parseQuick, type QuickTask } from "./model/quickAdd";
import type { Status, Task } from "./model/task";
import type { TaskStore } from "./store";
import { TaskModal } from "./view/TaskModal";

const WIKILINK = /\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/g;
const refresh = StateEffect.define<null>();

class CheckWidget extends WidgetType {
  constructor(private store: TaskStore, private id: string, private status: Status) {
    super();
  }
  eq(other: CheckWidget): boolean {
    return other.id === this.id && other.status === this.status;
  }
  toDOM(): HTMLElement {
    return createCheck(this.store, this.id, this.status);
  }
  ignoreEvent(): boolean {
    return true;
  }
}

class LabelWidget extends WidgetType {
  // The key is taken when the widget is built, so a changed feature setting redraws it.
  private key: string;
  constructor(private store: TaskStore, private task: Task) {
    super();
    this.key = `${task.id}|${labelKey(task, store.features)}`;
  }
  eq(other: LabelWidget): boolean {
    return other.key === this.key;
  }
  toDOM(): HTMLElement {
    return createLabel(this.store, this.task);
  }
  ignoreEvent(): boolean {
    return true;
  }
}

/**
 * Live Preview: shows the status behind every wikilink that points to a task file, and opens the task
 * dialog instead of the note when such a link is clicked (Ctrl/Cmd+click still opens the note).
 */
export function taskLinkExtension(plugin: TaskPlugin) {
  const taskAt = (view: EditorView, target: string) => {
    const from = view.state.field(editorInfoField, false)?.file?.path ?? "";
    const file = plugin.app.metadataCache.getFirstLinkpathDest(target, from);
    return file ? plugin.store.taskForPath(file.path) : undefined;
  };

  const openTaskFromClick = (event: MouseEvent, view: EditorView): void => {
    if (event.metaKey || event.ctrlKey || event.button !== 0) return;
    if (!(event.target as HTMLElement).closest(".cm-hmd-internal-link, a.internal-link")) return;
    const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
    if (pos === null) return;
    const line = view.state.doc.lineAt(pos);
    for (const match of line.text.matchAll(WIKILINK)) {
      const start = line.from + (match.index ?? 0);
      if (pos < start || pos > start + match[0].length) continue;
      const task = taskAt(view, match[1].trim());
      if (!task) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      new TaskModal(plugin.app, plugin.store, task.id).open();
      return;
    }
  };

  const plugin_ = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      private stop: () => void;
      private onClick = (event: MouseEvent) => openTaskFromClick(event, this.view);

      constructor(private view: EditorView) {
        this.decorations = this.build();
        const redraw = () => this.view.dispatch({ effects: refresh.of(null) });
        const stopStore = plugin.store.subscribe(redraw);
        const stopSettings = plugin.onSettingsChanged(redraw);
        this.stop = () => {
          stopStore();
          stopSettings();
        };
        // Capture phase: Obsidian's own link handling must not run as well.
        this.view.dom.addEventListener("click", this.onClick, true);
      }

      update(update: ViewUpdate): void {
        if (update.docChanged || update.viewportChanged || update.transactions.some((t) => t.effects.some((e) => e.is(refresh)))) {
          this.decorations = this.build();
        }
      }

      destroy(): void {
        this.stop();
        this.view.dom.removeEventListener("click", this.onClick, true);
      }

      build(): DecorationSet {
        const builder = new RangeSetBuilder<Decoration>();
        if (!this.view.state.field(editorLivePreviewField, false)) return builder.finish();
        for (const { from, to } of this.view.visibleRanges) {
          const text = this.view.state.doc.sliceString(from, to);
          for (const match of text.matchAll(WIKILINK)) {
            const task = taskAt(this.view, match[1].trim());
            if (!task) continue;
            const end = from + (match.index ?? 0) + match[0].length;
            const start = from + (match.index ?? 0);
            // Ranges must be added in order: line class, check (start), done-strike over the link, label (end).
            // A list item that starts with the link hides its bullet: the round check takes its place.
            const line = this.view.state.doc.lineAt(start);
            if (/^\s*[-*+]\s+$/.test(this.view.state.doc.sliceString(line.from, start))) {
              builder.add(line.from, line.from, Decoration.line({ class: "tb-task-line" }));
            }
            builder.add(start, start, Decoration.widget({ widget: new CheckWidget(plugin.store, task.id, task.status), side: -1 }));
            if (task.status === "done") builder.add(start, end, Decoration.mark({ class: "tb-link-done" }));
            builder.add(end, end, Decoration.widget({ widget: new LabelWidget(plugin.store, task), side: 1 }));
          }
        }
        return builder.finish();
      }
    },
    { decorations: (v) => v.decorations },
  );

  // "[] Title" (or "-[] Title") + Enter turns the line into a task and continues the list.
  const TRIGGER = /^(\s*)(?:-\s?)?\[\]\s+(\S.*)$/;
  const trigger = Prec.highest(
    keymap.of([
      {
        key: "Enter",
        run(view) {
          const sel = view.state.selection.main;
          const line = view.state.doc.lineAt(sel.head);
          const match = TRIGGER.exec(line.text);
          if (!sel.empty || sel.head !== line.to || !match) return false;
          const fences = view.state.doc.sliceString(0, line.from).split("\n").filter((l) => /^\s*(```|~~~)/.test(l)).length;
          if (fences % 2 === 1) return false;
          const [, indent, rawTitle] = match;
          const quick = parseQuick(rawTitle, new Date(), plugin.store.features);
          const title = quick.title;
          const placeholder = `${indent}- ${title}`;
          const insert = `${placeholder}\n${indent}- `;
          view.dispatch({ changes: { from: line.from, to: line.to, insert }, selection: { anchor: line.from + insert.length }, userEvent: "input" });
          void linkPlaceholder(view, line.number, placeholder, quick);
          return true;
        },
      },
    ]),
  );

  async function linkPlaceholder(view: EditorView, lineNumber: number, placeholder: string, quick: QuickTask): Promise<void> {
    const { title } = quick;
    const note = view.state.field(editorInfoField, false)?.file ?? null;
    const task = plugin.store.create({ ...quick, source: note ? `[[${note.path.replace(/\.md$/, "")}]]` : "" });
    await plugin.store.whenIdle();
    const path = plugin.store.filePath(task.id);
    const file = path ? plugin.app.vault.getAbstractFileByPath(path) : null;
    if (!(file instanceof TFile)) return void new Notice("Taskboard: the task was created, but its file could not be linked.");
    const link = plugin.app.fileManager.generateMarkdownLink(file, note?.path ?? "", undefined, title);
    // The line may have moved while the file was written: look for the placeholder around its old position.
    const doc = view.state.doc;
    for (let d = 0; d < doc.lines; d++) {
      for (const n of d === 0 ? [lineNumber] : [lineNumber - d, lineNumber + d]) {
        if (n < 1 || n > doc.lines) continue;
        const l = doc.line(n);
        if (l.text !== placeholder) continue;
        view.dispatch({ changes: { from: l.from + placeholder.length - title.length, to: l.to, insert: link } });
        return;
      }
    }
  }

  return [plugin_, trigger];
}
