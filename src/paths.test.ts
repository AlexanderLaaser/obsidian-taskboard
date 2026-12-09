import { afterEach, describe, expect, it } from "vitest";
import { STATUS_FOLDERS, cleanDirName, externalLocation, itemsFolder, migrateLocation, outboxFolder, setTasksDir, statusFolder, statusFolderPath, tasksRoot, uniqueFileName } from "./paths";

describe("status folders", () => {
  it("names one subfolder per status", () => {
    expect(STATUS_FOLDERS).toEqual(["Open", "In Progress", "On Hold", "Done"]);
    expect(statusFolder("in-progress")).toBe("In Progress");
    expect(statusFolderPath("raw/x", "on-hold")).toBe("raw/x/Tasks/Items/On Hold");
  });

  it("numbers colliding file names, ignoring case", () => {
    expect(uniqueFileName("A.md", new Set())).toBe("A.md");
    expect(uniqueFileName("A.md", new Set(["a.md"]))).toBe("A-2.md");
    expect(uniqueFileName("A", new Set(["a.md", "a-2.md"]))).toBe("A-3.md");
  });
});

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

describe("configurable tasks folder name", () => {
  afterEach(() => setTasksDir("Tasks"));

  it("builds all paths from the name and cleans it", () => {
    setTasksDir("Aufgaben");
    expect(tasksRoot("Work")).toBe("Work/Aufgaben");
    expect(itemsFolder("")).toBe("Aufgaben/Items");
    expect(externalLocation("/v/Work/Aufgaben")).toBe("/v/Work");
    expect(externalLocation("/v/Work/90-Task", "90-Task")).toBe("/v/Work");
    expect(itemsFolder("", "90-Task")).toBe("90-Task/Items");
    expect(cleanDirName(" a/b:c ")).toBe("abc");
    expect(cleanDirName("  ")).toBe("Tasks");
  });
});
