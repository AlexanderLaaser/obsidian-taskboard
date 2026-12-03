import { RangeSetBuilder, StateEffect } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { editorInfoField, editorLivePreviewField } from "obsidian";
import type TaskPlugin from "./main";
import { createCheck, createLabel } from "./linkParts";
import type { Status } from "./model/task";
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
  constructor(private store: TaskStore, private id: string, private status: Status) {
    super();
  }
  eq(other: LabelWidget): boolean {
    return other.id === this.id && other.status === this.status;
  }
  toDOM(): HTMLElement {
    return createLabel(this.store, this.id, this.status);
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
        this.stop = plugin.store.subscribe(() => this.view.dispatch({ effects: refresh.of(null) }));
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
            // Ranges must be added in order: check (start), done-strike over the link, label (end).
            builder.add(start, start, Decoration.widget({ widget: new CheckWidget(plugin.store, task.id, task.status), side: -1 }));
            if (task.status === "done") builder.add(start, end, Decoration.mark({ class: "tb-link-done" }));
            builder.add(end, end, Decoration.widget({ widget: new LabelWidget(plugin.store, task.id, task.status), side: 1 }));
          }
        }
        return builder.finish();
      }
    },
    { decorations: (v) => v.decorations },
  );

  return [plugin_];
}
