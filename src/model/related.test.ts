import { describe, expect, it } from "vitest";
import { FEATURE_LABELS } from "../features";
import { relatedLink, relatedSuggestions } from "./related";

describe("related", () => {
  it("shows the note name or alias of a wikilink", () => {
    expect(relatedLink("[[Projects/Plan]]")).toEqual({ target: "Projects/Plan", label: "Plan" });
    expect(relatedLink("[[Projects/Plan|The plan]]")).toEqual({ target: "Projects/Plan", label: "The plan" });
    expect(relatedLink("Client")).toBeNull();
  });

  it("suggests used values, and notes only for the open vault", () => {
    expect(relatedSuggestions(["Acme", "[[Plan]]"], ["Plan", "Other"], true, ["Acme"])).toEqual(["[[Plan]]", "[[Other]]"]);
    expect(relatedSuggestions(["Acme"], ["Plan"], false, [])).toEqual(["Acme"]);
  });

  it("is controlled by the former category setting", () => {
    expect(FEATURE_LABELS.category.name).toBe("Related");
  });
});
