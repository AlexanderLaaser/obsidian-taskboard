import esbuild from "esbuild";
import esbuildSvelte from "esbuild-svelte";
import { builtinModules } from "node:module";
import { copyFileSync, mkdirSync } from "node:fs";
import { delimiter, join } from "node:path";

const prod = process.argv[2] === "production";

// Optional: path(s) to vaults (separated by ":" or ";" on Windows) via OBSIDIAN_VAULT. After each build the plugin files are copied
// into <vault>/.obsidian/plugins/taskboard as real files (no symlink, so Obsidian Sync picks them up).
const vaults = (process.env.OBSIDIAN_VAULT ?? "").split(delimiter).filter(Boolean);

const copyToVault = {
  name: "copy-to-vault",
  setup(build) {
    build.onEnd((result) => {
      if (result.errors.length > 0) return;
      for (const vault of vaults) {
        const target = join(vault, ".obsidian", "plugins", "taskboard");
        mkdirSync(target, { recursive: true });
        for (const file of ["main.js", "manifest.json", "styles.css"]) {
          copyFileSync(file, join(target, file));
        }
        console.log(`Copied plugin to ${target}`);
      }
    });
  },
};

const context = await esbuild.context({
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: [
    "obsidian",
    "electron",
    "@codemirror/*",
    "@lezer/*",
    "node:*",
    ...builtinModules,
  ],
  format: "cjs",
  target: "es2022",
  conditions: ["svelte", "browser"],
  plugins: [esbuildSvelte({ compilerOptions: { css: "injected" } }), copyToVault],
  logLevel: "info",
  sourcemap: prod ? false : "inline",
  treeShaking: true,
  minify: prod,
  outfile: "main.js",
});

if (prod) {
  await context.rebuild();
  await context.dispose();
} else {
  await context.watch();
}
