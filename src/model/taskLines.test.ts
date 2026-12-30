import { describe, expect, it } from "vitest";
import { taskLines } from "./taskLines";

describe("taskLines", () => {
  it("finds [] and -[] lines, also indented", () => {
    expect(taskLines(["text", "[] One @morgen", "  -[] Two !high", "- [ ] native", "[]no space", "[] "])).toEqual([1, 2]);
  });
  it("skips frontmatter, code blocks and the given lines", () => {
    const lines = ["---", "x: [] a", "---", "```", "[] in code", "```", "[] typed", "[] done"];
    expect(taskLines(lines, new Set([6]))).toEqual([7]);
  });
});

it("detects a task line that carries related tokens", () => {
  expect(taskLines(['[] A #[[My note]] #"Two words"'])).toEqual([0]);
});
