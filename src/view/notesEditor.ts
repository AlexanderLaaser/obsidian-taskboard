import type { App } from "obsidian";

export interface NotesEditor {
  focus(): void;
  /** Replaces the text and focuses the editor with the cursor at the start of `line` (0-based). */
  focusLine(value: string, line: number): void;
  destroy(): void;
}

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Obsidian does not expose its editor class publicly. Like other plugins do, derive it from the markdown
 * embed (the editor an embedded note uses), which gives the real editor with live preview.
 */
function editorClass(app: App): any {
  const registry = (app as any).embedRegistry;
  const embed = registry.embedByExtension.md({ app, containerEl: createDiv(), state: {} }, null, "");
  embed.load();
  embed.editable = true;
  embed.showEditor();
  const base = Object.getPrototypeOf(Object.getPrototypeOf(embed.editMode)).constructor;
  embed.unload();
  return base;
}

let cached: any;

/** Mounts Obsidian's own markdown editor into `el`. Falls back to a plain textarea if the internals changed. */
export function mountNotesEditor(app: App, el: HTMLElement, value: string, onChange: (value: string) => void): NotesEditor {
  try {
    const Base = (cached ??= editorClass(app));
    // Obsidian's own listeners (status bar, suggesters) read `.editor` and `.file` from this owner object.
    const owner: any = { app, file: null, onMarkdownScroll: () => {}, getMode: () => "source" };
    class Embedded extends Base {
      constructor() {
        super(app, el, owner);
        Object.defineProperty(owner, "editor", { get: () => this.editor, configurable: true });
        this.set(value);
      }
      onUpdate(update: any, changed: boolean) {
        super.onUpdate(update, changed);
        if (changed) onChange(this.editor.getValue());
      }
    }
    const editor: any = new Embedded();
    editor.load?.();
    return {
      focus: () => editor.editor?.focus(),
      focusLine: (text, line) => {
        const cm = editor.editor;
        if (!cm) return;
        if (cm.getValue() !== text) cm.setValue(text);
        const pos = { line, ch: 0 };
        cm.focus();
        cm.setCursor(pos);
        cm.scrollIntoView({ from: pos, to: pos });
      },
      destroy: () => {
        try {
          editor.unload?.();
          editor.destroy?.();
        } catch {
          /* already gone */
        }
      },
    };
  } catch (error) {
    console.warn("Taskboard: native editor unavailable, using a plain textarea", error);
    el.empty();
    const area = el.createEl("textarea", { cls: "tb-notes" });
    area.value = value;
    area.addEventListener("input", () => onChange(area.value));
    const focusLine = (text: string, line: number) => {
      area.value = text;
      // The textarea turns CRLF into LF, so count in its value.
      const pos = area.value.split("\n").slice(0, line).join("\n").length + (line > 0 ? 1 : 0);
      area.focus();
      area.setSelectionRange(pos, pos);
    };
    return { focus: () => area.focus(), focusLine, destroy: () => {} };
  }
}
