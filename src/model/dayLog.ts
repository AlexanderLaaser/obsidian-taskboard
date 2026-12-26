/** Adds the heading `## <day>` unless the notes have it; `line` is the empty line at the end of that day's section. */
export function addDayEntry(notes: string, day: string): { notes: string; line: number } {
  const lines = notes.split("\n");
  let fence = "";
  let indent = "";
  let item = Infinity; // content column of the outermost open list item
  // Level 1 and 2 headings end a day's section; "#" lines inside code blocks are not headings.
  const headings = lines.map((l) => {
    const text = l.trimEnd();
    if (text) {
      const col = text.search(/\S/);
      // A code block inside a list item ends with the item, closed or not.
      if (fence && indent.length >= item && col < indent.length) fence = "";
      if (!fence && col < item) item = /^\s*(?:[-*+]|\d{1,9}[.)])\s+/.exec(text)?.[0].length ?? Infinity;
    }
    const m = /^(\s*(?:(?:[-*+]|\d{1,9}[.)])\s+)*)(`{3,}(?=[^`]*$)|~{3,})(.*)$/.exec(text);
    if (m && !fence) {
      indent = m[1].replace(/\S/g, " ");
      fence = m[2];
    } else if (m && !m[1].trim() && m[2].startsWith(fence) && m[3] === "") fence = "";
    return !fence && /^##?\s/.test(l) ? text : "";
  });
  const at = headings.indexOf(`## ${day}`);
  if (at === -1) {
    // Close an unclosed code block first, or the new heading would be code.
    const body = fence ? `${notes.replace(/\n?$/, "\n")}${indent}${fence}` : notes;
    const gap = body === "" || body.endsWith("\n\n") ? "" : body.endsWith("\n") ? "\n" : "\n\n";
    const added = `${body}${gap}## ${day}\n`;
    return { notes: added, line: added.split("\n").length - 1 };
  }
  let end = at + 1;
  while (end < lines.length && headings[end] === "") end++;
  let line = end;
  while (line - 1 > at && lines[line - 1].trim() === "") line--;
  if (line === end) lines.splice(line, 0, "");
  return { notes: lines.join("\n"), line };
}
