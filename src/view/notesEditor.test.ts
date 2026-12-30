import { expect, it, vi } from "vitest";
import { mountNotesEditor } from "./notesEditor";

it("places the textarea fallback cursor correctly in CRLF notes without taking the focus", () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  let value = "";
  const area = {
    // Like a real textarea, which normalizes line breaks.
    set value(v: string) {
      value = v.replace(/\r\n/g, "\n");
    },
    get value() {
      return value;
    },
    addEventListener: () => {},
    focus: vi.fn(),
    setSelectionRange: vi.fn(),
  };
  const el = { empty: () => {}, createEl: () => area };
  mountNotesEditor({} as never, el as never, "a\r\nb\r\n", () => {}).setCursor(2);
  expect(area.focus).not.toHaveBeenCalled();
  expect(area.setSelectionRange).toHaveBeenCalledWith(4, 4);
  vi.restoreAllMocks();
});
