/** Stable hue (0-359) per category name, so every category keeps its own colour. */
export function categoryHue(name: string): number {
  let hash = 2166136261; // FNV-1a: spreads similar names across the colour wheel
  for (const ch of name.toLowerCase()) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  return (hash >>> 0) % 360;
}
