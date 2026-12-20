import { EditorView } from "@codemirror/view";
import { editorInfoField, MarkdownView, TFile } from "obsidian";
import type TaskPlugin from "./main";
import { TASK_LINE, taskLines } from "./model/taskLines";
import { createLinkedTask } from "./noteLinks";

/**
 * Turns finished "[] Title" lines into tasks without Enter, e.g. lines written by a voice or sync tool.
 * Runs shortly after a note changes, when the cursor leaves a task line and when you switch to another note
 * (both change no file). In the editor you are typing in the line with the cursor is skipped (it may still be
 * typed) and the replacement goes through the editor, so the cursor does not jump.
 */
export function registerAutoConvert(plugin: TaskPlugin): void {
  const timers = new Map<string, number>();
  const busy = new Set<string>();

  const editorsOf = (path: string) =>
    plugin.app.workspace
      .getLeavesOfType("markdown")
      .map((leaf) => leaf.view)
      .filter((view): view is MarkdownView => view instanceof MarkdownView && view.file?.path === path);

  async function convert(file: TFile): Promise<void> {
    if (busy.has(file.path)) return;
    busy.add(file.path);
    try {
      const editors = editorsOf(file.path);
      const text = editors[0] ? editors[0].editor.getValue() : await plugin.app.vault.read(file);
      const lines = text.split("\n");
      // Only the editor you are typing in keeps its cursor line; a note open in a background tab does not.
      const typing = editors.filter((v) => v.editor.hasFocus()).map((v) => v.editor.getCursor().line);
      const found = taskLines(lines, new Set(typing));
      const done: { from: string; to: string }[] = [];
      // One after another, so the tasks keep the order of the lines.
      for (const i of found) {
        const [, indent, title] = TASK_LINE.exec(lines[i]) ?? [];
        const link = await createLinkedTask(plugin, title, file.path);
        if (link) done.push({ from: lines[i], to: `${indent}- ${link}` });
      }
      if (done.length === 0) return;
      // The note may have changed meanwhile: each line is looked up again by its text.
      const editor = editorsOf(file.path)[0]?.editor;
      if (editor) {
        for (const { from, to } of done) {
          const line = editor.getValue().split("\n").indexOf(from);
          if (line >= 0) editor.replaceRange(to, { line, ch: 0 }, { line, ch: from.length });
        }
      } else {
        await plugin.app.vault.process(file, (current) => {
          const ls = current.split("\n");
          for (const { from, to } of done) {
            const i = ls.indexOf(from);
            if (i >= 0) ls[i] = to;
          }
          return ls.join("\n");
        });
      }
    } finally {
      busy.delete(file.path);
    }
  }

  const schedule = (file: TFile) => {
    if (file.extension !== "md" || !plugin.settings.autoConvertTaskLines) return;
    if (plugin.backend.isOwnTaskPath(file.path)) return;
    window.clearTimeout(timers.get(file.path));
    timers.set(
      file.path,
      window.setTimeout(() => {
        timers.delete(file.path);
        void convert(file);
      }, 500),
    );
  };

  // Switching to another note or tab: the note you left is checked again (leaving it changes no file).
  let lastFile: TFile | null = plugin.app.workspace.getActiveFile();
  const onActiveChange = () => {
    const current = plugin.app.workspace.getActiveFile();
    if (lastFile && lastFile.path !== current?.path) schedule(lastFile);
    lastFile = current;
  };
  plugin.registerEvent(plugin.app.workspace.on("active-leaf-change", onActiveChange));
  plugin.registerEvent(plugin.app.workspace.on("file-open", onActiveChange));
  plugin.registerEvent(plugin.app.vault.on("modify", (file) => file instanceof TFile && schedule(file)));
  plugin.registerEditorExtension(
    EditorView.updateListener.of((update) => {
      if (!update.selectionSet) return;
      const before = update.startState.doc.lineAt(Math.min(update.startState.selection.main.head, update.startState.doc.length));
      if (before.number === update.state.doc.lineAt(update.state.selection.main.head).number) return;
      if (!TASK_LINE.test(update.state.doc.line(Math.min(before.number, update.state.doc.lines)).text)) return;
      const file = update.state.field(editorInfoField, false)?.file;
      if (file) schedule(file);
    }),
  );
  plugin.register(() => timers.forEach((t) => window.clearTimeout(t)));
}
