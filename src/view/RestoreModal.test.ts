import { describe, expect, it, vi } from "vitest";
import { createTask } from "../model/task";
import type { Source } from "../storage/adapter";
import type { TaskStore } from "../store";
import { RestoreModal } from "./RestoreModal";

vi.mock("obsidian", () => ({ FuzzySuggestModal: class { setPlaceholder() {} } }));

describe("RestoreModal", () => {
  it("offers the deleted tasks and restores the chosen one into its source", () => {
    const store = { showVault: () => true, restore: vi.fn(async () => {}) };
    const source = { id: "local" } as Source;
    const task = createTask({ title: "Report", vault: "work", order: 1000 });
    const modal = new RestoreModal({} as never, store as unknown as TaskStore, [{ task, source }]);

    expect(modal.getItems().map((item) => modal.getItemText(item))).toEqual(["Report (Open, work)"]);
    modal.onChooseItem({ task, source });
    expect(store.restore).toHaveBeenCalledWith(source, task.id);
  });
});
