import { readFileSync } from "node:fs";
import { compile } from "svelte/compiler";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  // Server-side compile, so component markup can be tested without a DOM.
  plugins: [
    {
      name: "svelte-ssr",
      load: (id) => (id.endsWith(".svelte") ? compile(readFileSync(id, "utf8"), { generate: "server", filename: id }).js : null),
    },
  ],
  test: { exclude: [...configDefaults.exclude, ".claude/worktrees/**"] },
});
