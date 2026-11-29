import { describe, expect, it } from "vitest";
import { externalLocation, itemsFolder, migrateLocation, outboxFolder, tasksRoot } from "./paths";

describe("task paths", () => {
  it("puts the Tasks folder in the vault root by default", () => {
    expect(tasksRoot("")).toBe("Tasks");
    expect(itemsFolder("")).toBe("Tasks/Items");
    expect(outboxFolder("")).toBe("Tasks/Outbox");
  });

  it("puts it below the configured location", () => {
    expect(tasksRoot("raw/allaa")).toBe("raw/allaa/Tasks");
    expect(tasksRoot("/raw/allaa/")).toBe("raw/allaa/Tasks");
    expect(outboxFolder("raw/allaa")).toBe("raw/allaa/Tasks/Outbox");
  });

  it("accepts an absolute location of another vault with or without /Tasks", () => {
    expect(externalLocation("/vaults/ranger/raw/allaa")).toBe("/vaults/ranger/raw/allaa");
    expect(externalLocation("/vaults/ranger/raw/allaa/")).toBe("/vaults/ranger/raw/allaa");
    expect(externalLocation("/vaults/ranger/raw/allaa/Tasks")).toBe("/vaults/ranger/raw/allaa");
  });

  it("migrates settings that pointed at the Tasks folder itself", () => {
    expect(migrateLocation("Tasks")).toBe("");
    expect(migrateLocation("raw/allaa/Tasks")).toBe("raw/allaa");
    expect(migrateLocation("raw/allaa")).toBe("raw/allaa");
    expect(migrateLocation(undefined)).toBe("");
  });
});
