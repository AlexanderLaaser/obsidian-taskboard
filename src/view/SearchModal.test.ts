import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FEATURES } from "../features";
import { createTask, type Task } from "../model/task";
import type { Backend, Source } from "../storage/adapter";
import { TaskStore } from "../store";
import { SearchModal } from "./SearchModal";
import { TaskModal } from "./TaskModal";

vi.mock("obsidian", () => ({ SuggestModal: class { constructor(public app: unknown) {} setPlaceholder() {} } }));
vi.mock("./TaskModal", () => ({ TaskModal: vi.fn(class { open = vi.fn(); }) }));

beforeEach(() => vi.clearAllMocks());

const make = (title: string, over: Partial<Task> = {}): Task => ({ ...createTask({ title, vault: "work", order: 1000 }), ...over });
const app = {} as never;

function details(task: Task, category: boolean, showVault: boolean): string[] {
  const store = { features: { ...DEFAULT_FEATURES, category }, showVault: () => showVault } as unknown as TaskStore;
  const texts: string[] = [];
  new SearchModal(app, store).renderSuggestion(task, { createDiv: (o: { text: string }) => texts.push(o.text) } as unknown as HTMLElement);
  return texts;
}

describe("SearchModal", () => {
  it("lists the tasks of all vaults and statuses, but no deleted ones", async () => {
    const source = (id: string, kind: string, tasks: Task[]) =>
      ({ id, kind, adapter: { loadAll: async () => tasks, loadDeleted: async () => [make("deleted")], delete: async () => {} } }) as unknown as Source;
    const gone = make("removed");
    const sources = [source("local", "local", [make("open"), make("done", { status: "done" }), gone]), source("other", "external", [make("elsewhere", { vault: "private", status: "in-progress" })])];
    const store = new TaskStore({ sources: () => sources, thisVault: () => "work" } as unknown as Backend);
    await store.load();
    store.remove(gone.id);

    const modal = new SearchModal(app, store);
    expect(modal.getSuggestions("").map((t) => t.title).sort()).toEqual(["done", "elsewhere", "open"]);
    expect(modal.limit).toBe(Infinity);
  });

  it("does not search Related while the feature is off", () => {
    const store = { features: { ...DEFAULT_FEATURES }, all: () => [make("a", { related: ["Client"] })] } as unknown as TaskStore;
    expect(new SearchModal(app, store).getSuggestions("client")).toHaveLength(1);
    store.features.category = false;
    expect(new SearchModal(app, store).getSuggestions("client")).toEqual([]);
  });

  it("shows status, date, Related and vault below the title, the last two only when enabled", () => {
    const task = make("Offer", { status: "done", targetDate: "2026-12-24", related: ["Client", "[[Projects/Plan]]"] });
    expect(details(task, true, true)).toEqual(["Offer", "Done · 24.12.2026 · Client · Plan · work"]);
    expect(details(task, false, false)).toEqual(["Offer", "Done · 24.12.2026"]);
    expect(details(make("Trip", { targetDate: "2027-01-02", targetEndDate: "2027-01-16" }), true, false)).toEqual(["Trip", "Open · 02.01.2027 → 16.01.2027"]);
    expect(details(make("Plain"), true, false)).toEqual(["Plain", "Open"]);
  });

  it("opens the chosen task in the task dialog and has an empty-state text", () => {
    const store = {} as TaskStore;
    const task = make("Offer");
    const modal = new SearchModal(app, store);
    modal.onChooseSuggestion(task);
    expect(TaskModal).toHaveBeenCalledWith(app, store, task.id);
    expect(vi.mocked(TaskModal).mock.results[0].value.open).toHaveBeenCalled();
    expect(modal.emptyStateText).toBe("No matching tasks.");
  });
});
