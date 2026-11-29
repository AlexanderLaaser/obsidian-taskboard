/* eslint-disable @typescript-eslint/no-explicit-any */

function dialog(): any | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require("electron") as any).remote?.dialog ?? null;
  } catch {
    return null;
  }
}

/** True when the operating system's folder dialog can be used (Obsidian desktop). */
export function canPickFolder(): boolean {
  return dialog() !== null;
}

/** Opens the native folder dialog (Finder / Explorer). Resolves to the absolute path, or null if cancelled. */
export async function pickFolder(title: string, defaultPath?: string): Promise<string | null> {
  const d = dialog();
  if (!d) return null;
  const result = await d.showOpenDialog({
    title,
    defaultPath: defaultPath || undefined,
    properties: ["openDirectory", "createDirectory"],
  });
  return result.canceled || result.filePaths.length === 0 ? null : (result.filePaths[0] as string);
}
