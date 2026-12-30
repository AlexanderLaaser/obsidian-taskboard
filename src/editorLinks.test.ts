import { EditorSelection, EditorState, Prec } from "@codemirror/state";
import { afterEach, describe, expect, it, vi } from "vitest";
import { taskLinkExtension } from "./editorLinks";
import { TaskModal } from "./view/TaskModal";

vi.mock("obsidian", async () => {
  const { StateEffect, StateField } = await import("@codemirror/state");
  const setLivePreview = StateEffect.define<boolean>();
  const field = <T>(value: T) => StateField.define<T>({ create: () => value, update: (v) => v });
  return {
    editorInfoField: field({ file: { path: "Note.md" } }),
    setLivePreview,
    editorLivePreviewField: StateField.define<boolean>({
      create: () => true,
      update: (v, tr) => tr.effects.reduce((on, e) => (e.is(setLivePreview) ? e.value : on), v),
    }),
    Keymap: { isModEvent: (e: MouseEvent) => (e.metaKey ? "tab" : false) },
  };
});
vi.mock("./linkParts", () => ({ createCheck: () => null, createLabel: () => null, labelKey: () => "" }));
vi.mock("./noteLinks", () => ({ createLinkedTask: () => null }));
vi.mock("./view/TaskModal", () => ({ TaskModal: vi.fn(class { open() {} }) }));

const { editorInfoField, editorLivePreviewField, setLivePreview } = (await import("obsidian")) as any;

function setup(doc: string, status = "open", livePreview = true) {
  const task = { id: "t-1", title: "Title", status };
  let changed = () => {};
  const openLinkText = vi.fn();
  const extension: any = taskLinkExtension({
    app: { workspace: { openLinkText }, metadataCache: { getFirstLinkpathDest: (t: string) => (t === "t-1" ? { path: "t-1.md" } : null) } },
    store: { taskForPath: () => ({ ...task }), subscribe: (f: () => void) => ((changed = f), () => {}), features: {} },
    onSettingsChanged: () => () => {},
  } as any)[0];
  const pluginClass = extension.inner;
  let state = EditorState.create({
    doc,
    selection: { anchor: doc.length },
    extensions: [editorInfoField, livePreview ? editorLivePreviewField : editorLivePreviewField.init(() => false), EditorState.allowMultipleSelections.of(true)],
  });
  let plugin: any;
  const view: any = {
    get state() {
      return state;
    },
    visibleRanges: [{ from: 0, to: doc.length }],
    dom: { addEventListener() {} },
    dispatch(spec: any) {
      const tr = state.update(spec);
      state = tr.state;
      plugin.update({ startState: tr.startState, state, docChanged: tr.docChanged, selectionSet: !!tr.selection, viewportChanged: false, transactions: [tr] });
    },
  };
  plugin = pluginClass.create(view);
  /** The text as displayed: replaced ranges as <title>, marks as {class}. */
  const shown = () => {
    let out = "";
    let pos = 0;
    let widgets = 0;
    plugin.decorations.between(0, doc.length, (from: number, to: number, deco: any) => {
      if (from === to) return void (deco.spec.widget && widgets++);
      out += state.doc.sliceString(pos, from) + (deco.spec.widget ? `<${deco.spec.widget.task.title}>` : `{${deco.spec.class}}`);
      pos = to;
    });
    return { text: out + state.doc.sliceString(pos), widgets, doc: state.doc.toString() };
  };
  const titleWidget = () => {
    let widget: any;
    plugin.decorations.between(0, doc.length, (from: number, to: number, deco: any) => void (from < to && (widget = deco.spec.widget)));
    return widget;
  };
  /** Everything drawn at or over a position, in drawing order. */
  const drawn = () => {
    const out: string[] = [];
    plugin.decorations.between(0, doc.length, (from: number, _to: number, deco: any) => void out.push(`${from} ${deco.spec.widget?.constructor.name ?? deco.spec.class}`));
    return out;
  };
  return { extension, drawn, task, view, shown, titleWidget, openLinkText, changed: () => changed() };
}

describe("task links in Live Preview", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows the live title for links with and without alias, without changing the note", () => {
    const doc = "a [[t-1]] b [[t-1|edited]] c [[t-1#Notes|x]] d [[other]] ";
    const s = setup(doc);
    expect(s.shown()).toEqual({ text: "a <Title> b <Title> c <Title> d [[other]] ", widgets: 6, doc });
    s.task.title = "New";
    s.changed();
    expect(s.shown()).toEqual({ text: "a <New> b <New> c <New> d [[other]] ", widgets: 6, doc });
  });

  it("shows the raw link while a cursor or selection touches it", () => {
    const s = setup("a [[t-1|x]] b");
    for (const [anchor, head] of [[2, 2], [5, 5], [11, 11], [0, 2], [13, 11]]) {
      s.view.dispatch({ selection: { anchor, head } });
      expect(s.shown().text).toBe("a [[t-1|x]] b");
    }
    s.view.dispatch({ selection: EditorSelection.create([EditorSelection.cursor(0), EditorSelection.cursor(4)], 0) });
    expect(s.shown().text).toBe("a [[t-1|x]] b");
    s.view.dispatch({ selection: { anchor: 1 } });
    expect(s.shown().text).toBe("a <Title> b");
  });

  it("leaves embeds, code and source mode alone", () => {
    expect(setup("![[t-1]] ").shown()).toMatchObject({ text: "![[t-1]] ", widgets: 0 });
    expect(setup("`[[t-1]]` ").shown().text).toBe("`[[t-1]]` ");
    expect(setup("`[[t-1]]` ", "done").drawn()).toEqual([]);
    expect(setup("```\n- [[t-1]]\n``` ", "done").drawn()).toEqual([]);
    expect(setup("a ` b [[t-1]] ").shown()).toMatchObject({ text: "a ` b <Title> ", widgets: 2 });
    expect(setup("```\n[[t-1]]\n```\n[[t-1]] ").shown().text).toBe("```\n[[t-1]]\n```\n<Title> ");
    expect(setup("[[t-1]] ", "open", false).shown()).toMatchObject({ text: "[[t-1]] ", widgets: 0 });
  });

  it("draws adjacent links in order: check, title, label of each", () => {
    const s = setup("[[t-1]][[t-1|x]] ");
    expect(s.drawn()).toEqual(["0 CheckWidget", "0 TitleWidget", "7 LabelWidget", "7 CheckWidget", "7 TitleWidget", "16 LabelWidget"]);
    s.task.status = "done";
    s.view.dispatch({ selection: { anchor: 7 } });
    expect(s.shown()).toMatchObject({ text: "{tb-link-done}{tb-link-done} ", widgets: 4 });
  });

  it("takes precedence over Obsidian's own decorations, which start at the same position", () => {
    expect(setup("").extension.prec).toBe((Prec.highest([]) as any).prec);
  });

  it("follows a switch between Live Preview and source mode", () => {
    const s = setup("[[t-1]] ");
    s.view.dispatch({ effects: setLivePreview.of(false) });
    expect(s.shown()).toMatchObject({ text: "[[t-1]] ", widgets: 0 });
    s.view.dispatch({ effects: setLivePreview.of(true) });
    expect(s.shown().text).toBe("<Title> ");
  });

  it("opens the dialog on click and the file on Ctrl/Cmd+click, and strikes done tasks", () => {
    const listeners: Record<string, (e: any) => void> = {};
    const classes: string[] = [];
    const span: any = { createSpan: () => span, addClass: (c: string) => classes.push(c), addEventListener: (n: string, f: any) => (listeners[n] = f) };
    vi.stubGlobal("createSpan", () => span);
    const s = setup("[[t-1|x]] ", "done");
    s.titleWidget().toDOM();
    expect(classes).toEqual(["tb-link-done"]);
    const event = { button: 0, preventDefault() {}, stopPropagation() {} };
    listeners.click(event);
    expect(TaskModal).toHaveBeenCalledTimes(1);
    expect(s.openLinkText).not.toHaveBeenCalled();
    listeners.click({ ...event, metaKey: true });
    expect(s.openLinkText).toHaveBeenCalledWith("t-1", "Note.md", "tab");
    expect(TaskModal).toHaveBeenCalledTimes(1);
    // While it is edited, the raw link is struck through as before.
    s.view.dispatch({ selection: { anchor: 0 } });
    expect(s.shown().text).toBe("{tb-link-done} ");
  });
});
