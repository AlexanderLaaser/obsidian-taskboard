import { afterEach, describe, expect, it, vi } from "vitest";
import { registerTaskLinks } from "./noteLinks";

vi.mock("obsidian", () => ({
  Notice: class {},
  TFile: class {},
  MarkdownRenderChild: class {
    onload() {}
    onunload() {}
    cleanups: (() => void)[] = [];
    register(f: () => void) {
      this.cleanups.push(f);
    }
  },
}));
vi.mock("./linkParts", () => ({ createCheck: () => "check", createLabel: () => "label" }));
vi.mock("./view/TaskModal", () => ({ TaskModal: class {} }));

/** Just enough of an element for the post processor; there is no DOM in the tests. */
function element(...childNodes: unknown[]): any {
  const self: any = {
    childNodes,
    classList: { toggle() {}, remove() {} },
    replaceChildren: (...nodes: unknown[]) => void (self.childNodes = nodes),
    appendChild: (node: unknown) => void self.childNodes.push(node),
    empty: () => void (self.childNodes = []),
    getAttribute: () => "t-1",
    addEventListener() {}, before() {}, after() {}, remove() {},
  };
  return self;
}

describe("task links in reading view", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows the current title live, also when the tasks load later, and gives the link text back", () => {
    vi.stubGlobal("createSpan", () => element());
    let task: any;
    let changed = () => {};
    let process: any;
    registerTaskLinks({
      app: { metadataCache: { getFirstLinkpathDest: () => ({ path: "Tasks/Items/Open/t-1.md" }) } },
      backend: { isOwnTaskPath: (p: string) => p.startsWith("Tasks/") },
      store: { taskForPath: () => task, get: () => task, subscribe: (f: () => void) => ((changed = f), () => {}) },
      onSettingsChanged: () => () => {},
      registerMarkdownPostProcessor: (f: unknown) => (process = f),
    } as any);
    const link = element("any text");
    let child: any;
    process({ querySelectorAll: () => [link] }, { sourcePath: "Note.md", addChild: (c: unknown) => (child = c) });
    child.onload();
    expect(link.childNodes).toEqual(["any text"]);

    task = { id: "t-1", title: "Title", status: "open" };
    changed();
    expect(link.childNodes).toEqual(["Title"]);
    task = { ...task, title: "New" };
    changed();
    expect(link.childNodes).toEqual(["New"]);
    const last = task;
    task = undefined;
    changed();
    expect(link.childNodes).toEqual(["any text"]);
    task = last;
    changed();
    child.onunload();
    expect(link.childNodes).toEqual(["any text"]);
  });
});
