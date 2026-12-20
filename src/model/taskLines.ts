/** "[] Title" or "-[] Title": a line that becomes a task. Group 1 = indent, group 2 = title with quick-add tokens. */
export const TASK_LINE = /^(\s*)(?:-\s?)?\[\]\s+(\S.*)$/;

/** Indexes of the task lines in `lines`, outside frontmatter and code blocks, without the lines in `skip`. */
export function taskLines(lines: string[], skip: ReadonlySet<number> = new Set()): number[] {
  const found: number[] = [];
  let inFence = false;
  let inFrontmatter = lines[0] === "---";
  lines.forEach((line, i) => {
    if (inFrontmatter) {
      if (i > 0 && line === "---") inFrontmatter = false;
      return;
    }
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    else if (!inFence && !skip.has(i) && TASK_LINE.test(line)) found.push(i);
  });
  return found;
}
