import { describe, expect, it } from "vitest";
import { FEATURE_LABELS } from "../features";
import { inProjects, projectKey, projectLink, projectRows, projectSuggestions } from "./project";
import { createTask, type Status } from "./task";

describe("project", () => {
  it("shows the note name or alias of a wikilink", () => {
    expect(projectLink("[[Projects/Plan]]")).toEqual({ target: "Projects/Plan", label: "Plan" });
    expect(projectLink("[[Projects/Plan|The plan]]")).toEqual({ target: "Projects/Plan", label: "The plan" });
    expect(projectLink("Client")).toBeNull();
  });

  it("suggests used values, and notes only for the open vault", () => {
    expect(projectSuggestions("", ["Acme", "[[Plan]]"], ["Plan", "Other"], true, "Acme")).toEqual(["[[Plan]]", "[[Other]]"]);
    expect(projectSuggestions("", ["Acme"], ["Plan"], false, "")).toEqual(["Acme"]);
  });

  it("offers the typed text first, then matches; an unfinished link offers notes only", () => {
    expect(projectSuggestions("azure", ["Acme"], ["Azure", "Other"], true, "")).toEqual(["azure", "[[Azure]]"]);
    expect(projectSuggestions("[[az", [], ["Azure", "Other"], true, "")).toEqual(["[[Azure]]"]);
    expect(projectSuggestions("[[New]]", [], ["Azure"], true, "")).toEqual(["[[New]]"]);
    expect(projectSuggestions("Acme", ["Acme"], [], true, "Acme")).toEqual([]);
  });

  it("is controlled by the former category setting", () => {
    expect(FEATURE_LABELS.category.name).toBe("Project");
  });
});

describe("project filter", () => {
  const task = (project: string, status: Status = "open") => createTask({ title: project, vault: "v", order: 1, project, status });
  const names = (...args: Parameters<typeof projectRows>) => projectRows(...args).map((r) => r.name);

  it("takes plain name, link and alias in any case as one project, counting only tasks that are not done", () => {
    for (const same of ["Client", " client ", "[[Client]]", "[[CLIENT|X]]"]) expect(projectKey(same)).toBe("client");
    expect(projectKey("[[Customers/Client]]")).not.toBe("client");
    const tasks = [task("Client"), task("[[Client|X]]", "in-progress"), task("[[client]]", "done"), task("")];
    expect(projectRows(tasks, [], new Map())).toEqual([{ key: "client", value: "[[client]]", name: "Client", open: 2, favourite: false }]);
  });

  it("orders favourites, projects with open tasks, then the rest, each by name", () => {
    const tasks = [task("b"), task("A"), task("done b", "done"), task("Done a", "done"), task("z fav", "done"), task("Y fav")];
    expect(names(tasks, ["z fav", "y fav", "unused"], new Map())).toEqual(["Y fav", "z fav", "A", "b", "Done a", "done b"]);
  });

  it("keeps a chosen project that no task uses any more", () => {
    expect(projectRows([task("A")], [], new Map([["gone", "[[Gone]]"]]))).toMatchObject([{ name: "A", open: 1 }, { key: "gone", name: "Gone", open: 0 }]);
  });

  it("shows the tasks of any chosen project, and all without a choice", () => {
    const tasks = [task("A"), task("[[b|B]]"), task("C"), task("")];
    const shown = (...keys: string[]) => inProjects(tasks, new Map(keys.map((k) => [k, k]))).map((t) => t.project);
    expect(shown("a", "b")).toEqual(["A", "[[b|B]]"]);
    expect(shown("other")).toEqual([]);
    expect(shown()).toHaveLength(4);
  });
});
