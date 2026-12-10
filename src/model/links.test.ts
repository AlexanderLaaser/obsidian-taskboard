import { describe, expect, it } from "vitest";
import { retitleLinks } from "./links";

const isTask = (t: string) => t === "Tasks/Items/Open/Old (1)" || t === "Tasks/Items/Open/Old (1).md";

describe("retitleLinks", () => {
  it("updates wikilink and markdown link text that shows the old title", () => {
    const text = "- [[Tasks/Items/Open/Old (1)|Old (1)]] and [Old (1)](Tasks/Items/Open/Old%20(1).md)";
    expect(retitleLinks(text, "Old (1)", "New $1 title", isTask)).toBe(
      "- [[Tasks/Items/Open/Old (1)|New $1 title]] and [New $1 title](Tasks/Items/Open/Old%20(1).md)",
    );
  });
  it("leaves other links and custom texts alone", () => {
    const text = "[[Other|Old (1)]] [[Tasks/Items/Open/Old (1)|my text]]";
    expect(retitleLinks(text, "Old (1)", "New", isTask)).toBe(text);
  });
});
