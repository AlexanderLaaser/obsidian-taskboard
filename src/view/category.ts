/** Stable hue (0-359) per category name, so every category keeps its own colour. */
export function categoryHue(name: string): number {
  let hash = 0;
  for (const ch of name.toLowerCase()) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  return hash;
}
