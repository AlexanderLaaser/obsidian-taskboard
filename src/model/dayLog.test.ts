import { describe, expect, it } from "vitest";
import { addDayEntry } from "./dayLog";
import { createTask, parseTask, serializeTask } from "./task";

const DAY = "2026-12-26";

describe("addDayEntry", () => {
  it("appends today's heading and keeps the existing notes unchanged", () => {
    for (const notes of ["Intro", "Intro\n", "Intro\n\n"]) {
      expect(addDayEntry(notes, DAY)).toEqual({ notes: `Intro\n\n## ${DAY}\n`, line: 3 });
    }
    expect(addDayEntry("", DAY)).toEqual({ notes: `## ${DAY}\n`, line: 1 });
  });

  it("does not add a second heading for the same day", () => {
    const notes = `## ${DAY}  \n`;
    expect(addDayEntry(notes, DAY)).toEqual({ notes, line: 1 });
  });

  it("ignores other dates, plain text and code blocks", () => {
    for (const notes of ["## 2026-12-25\nx", `Due ${DAY}`, `### ${DAY}`, `\`\`\`\n## ${DAY}\n\`\`\``]) {
      expect(addDayEntry(notes, DAY).notes).toBe(`${notes}\n\n## ${DAY}\n`);
    }
  });

  it("puts the cursor on an empty line below the existing text of today's section", () => {
    expect(addDayEntry(`## ${DAY}\ntext`, DAY)).toEqual({ notes: `## ${DAY}\ntext\n`, line: 2 });
    expect(addDayEntry(`## ${DAY}\ntext\n\n## Other\ny`, DAY)).toEqual({ notes: `## ${DAY}\ntext\n\n## Other\ny`, line: 2 });
    expect(addDayEntry(`## ${DAY}\n## 2026-12-27`, DAY)).toEqual({ notes: `## ${DAY}\n\n## 2026-12-27`, line: 1 });
  });

  it("does not end the section at a comment inside a code block", () => {
    const notes = `## ${DAY}\n\`\`\`sh\n# install\n\`\`\``;
    expect(addDayEntry(notes, DAY)).toEqual({ notes: `${notes}\n`, line: 4 });
  });

  it("finds today's heading after inline code and nested or longer fences", () => {
    for (const before of [
      '```npm i``` installs it',
      "```md\n~~~\n```",
      "````md\n```\n````",
      "~~~\n~~~sh\n~~~",
      "```\r\ncode\r\n```\r",
    ]) {
      const notes = `${before}\n## ${DAY}\n`;
      expect(addDayEntry(notes, DAY).notes).toBe(notes);
    }
  });

  it("closes an unclosed code block before the heading, once", () => {
    for (const [notes, closer] of [["```\ncode", "```"], ["~~~~\ncode\n", "~~~~"], ["- a\n  ```\n  code", "  ```"]]) {
      const added = addDayEntry(notes, DAY).notes;
      expect(added).toBe(`${notes.replace(/\n?$/, "\n")}${closer}\n\n## ${DAY}\n`);
      expect(addDayEntry(added, DAY).notes).toBe(added);
    }
  });

  it("sees a code block opened on a list marker line", () => {
    for (const before of ["- ```js\n  x\n  ```", "1. ```\n   x\n   ```", "- - ~~~\n    x\n    ~~~", "```\n- ```\n```"]) {
      const notes = `${before}\n## ${DAY}\ntext`;
      expect(addDayEntry(notes, DAY).notes).toBe(`${notes}\n`);
    }
    expect(addDayEntry("- ```\n  x", DAY).notes).toBe(`- \`\`\`\n  x\n  \`\`\`\n\n## ${DAY}\n`);
  });

  it("ends an unclosed code block with its list item", () => {
    for (const before of ["- a\n  ```\n  code", "- ```\n  code\n\n  more", "1. a\n\n   ```\n   code\n- b"]) {
      const notes = `${before}\n## ${DAY}\n`;
      expect(addDayEntry(notes, DAY).notes).toBe(notes);
    }
  });

  it("does not end a top-level indented code block at a less indented line", () => {
    for (const before of ["  ```", "- a\ntext\n  ```", "10. a\n  ```"]) {
      const notes = `${before}\n## ${DAY}\n  \`\`\``;
      expect(addDayEntry(notes, DAY).notes).toBe(`${notes}\n\n## ${DAY}\n`);
    }
  });

  it("survives saving to the task file", () => {
    const task = { ...createTask({ title: "T", vault: "V", order: 1 }), notes: addDayEntry("Intro", DAY).notes };
    expect(parseTask(serializeTask(task))?.notes).toBe(task.notes);
  });
});
