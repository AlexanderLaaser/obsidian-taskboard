import { App, Platform } from "obsidian";
import type { TaskSettings } from "../settings";
import { isOutbox, type Backend, type Source } from "./adapter";
import { externalLocation, itemsFolder, outboxFolder, tasksRoot } from "../paths";
import { FsAdapter, watchTaskFolder } from "./fsAdapter";
import { NoteAdapter } from "./noteAdapter";
import { VaultAdapter } from "./vaultAdapter";

/** Per-device paths to other vaults. Kept in localStorage, never in synced plugin data. */
export interface ExternalVault {
  /** Absolute path of the folder in the other vault that contains its "Tasks" folder (a path ending in /Tasks works too). */
  taskFolder: string;
}
export type ExternalMap = Record<string, ExternalVault>;

const STORAGE_KEY = "taskboard-external-vaults";
const LEGACY_STORAGE_KEY = "quest-external-vaults";

export function loadExternal(app: App): ExternalMap {
  const value = app.loadLocalStorage(STORAGE_KEY) ?? app.loadLocalStorage(LEGACY_STORAGE_KEY);
  if (!value || typeof value !== "object") return {};
  // Earlier versions stored the path as "questFolder".
  const map: ExternalMap = {};
  for (const [name, cfg] of Object.entries(value as Record<string, { taskFolder?: string; questFolder?: string }>)) {
    map[name] = { taskFolder: cfg.taskFolder ?? cfg.questFolder ?? "" };
  }
  return map;
}

export function saveExternal(app: App, map: ExternalMap): void {
  app.saveLocalStorage(STORAGE_KEY, map);
}

/**
 * Decides which adapters exist and where a task has to be written:
 * own vault -> local; other vault -> its folder via fs (desktop, folder reachable); otherwise -> outbox.
 */
export class VaultBackend implements Backend {
  private cache = new Map<string, Source>();
  /** Other vaults that are configured on this device but whose folder cannot be reached right now. */
  unreachable: string[] = [];

  constructor(
    private app: App,
    private settings: () => TaskSettings,
    private thisVaultName: () => string,
    private external: () => ExternalMap = () => loadExternal(app),
  ) {}

  thisVault(): string {
    return this.thisVaultName();
  }

  vaultNames(): string[] {
    const others = this.settings().otherVaults.filter((v) => v !== this.thisVault());
    return [this.thisVault(), ...others];
  }

  private source(id: string, kind: Source["kind"], vault: string, path: string, create: () => Source["adapter"]): Source {
    const key = `${id}|${path}`;
    let source = this.cache.get(key);
    if (!source) {
      source = { id, kind, vault, adapter: create() };
      this.cache.set(key, source);
    }
    return source;
  }

  private local(): Source {
    const s = this.settings();
    return this.source("local", "local", this.thisVault(), s.taskFolder, () => new VaultAdapter(this.app, () => itemsFolder(this.settings().taskFolder), true));
  }

  private ownOutbox(): Source {
    return this.source("outbox", "outbox", this.thisVault(), "", () => new VaultAdapter(this.app, () => outboxFolder(this.settings().taskFolder)));
  }

  /** Where the file-system access to another vault points to, or null when unavailable. */
  private externalPaths(vault: string): { items: string; outbox: string } | null {
    if (!Platform.isDesktopApp) return null;
    const cfg = this.external()[vault];
    if (!cfg?.taskFolder.trim()) return null;
    const location = externalLocation(cfg.taskFolder);
    return { items: `${location}/${itemsFolder("")}`, outbox: `${location}/${outboxFolder("")}` };
  }

  private reachable(vault: string): boolean {
    const cfg = this.external()[vault];
    return !!cfg && this.pathExists(externalLocation(cfg.taskFolder));
  }

  private externalSource(vault: string): Source | null {
    const paths = this.externalPaths(vault);
    if (!paths || !this.reachable(vault)) return null;
    return this.source(`external:${vault}`, "external", vault, paths.items, () => new FsAdapter(paths.items, true));
  }

  private externalOutbox(vault: string): Source | null {
    const paths = this.externalPaths(vault);
    if (!paths || !this.reachable(vault)) return null;
    return this.source(`external-outbox:${vault}`, "external-outbox", vault, paths.outbox, () => new FsAdapter(paths.outbox));
  }

  private notes(): Source {
    return this.source("notes", "notes", this.thisVault(), this.settings().taskFolder, () => new NoteAdapter(this.app, () => this.settings().taskFolder, () => this.thisVault()));
  }

  sources(): Source[] {
    this.unreachable = [];
    const list = [this.local(), this.ownOutbox()];
    if (this.settings().features.noteTasks) list.push(this.notes());
    for (const vault of this.vaultNames().slice(1)) {
      const items = this.externalSource(vault);
      const outbox = this.externalOutbox(vault);
      if (items && outbox) list.push(items, outbox);
      else if (this.externalPaths(vault)) this.unreachable.push(vault);
    }
    return list;
  }

  route(vault: string): Source {
    if (vault === this.thisVault()) return this.local();
    return this.externalSource(vault) ?? this.ownOutbox();
  }

  /** Watches the task folders of reachable other vaults. Returns a function that stops all watchers. */
  watchExternal(onChange: () => void): () => void {
    const stops: (() => void)[] = [];
    for (const vault of this.vaultNames().slice(1)) {
      const cfg = this.external()[vault];
      if (!this.externalPaths(vault) || !this.reachable(vault) || !cfg) continue;
      const root = `${externalLocation(cfg.taskFolder)}/${tasksRoot("")}`;
      this.makeDir(root);
      stops.push(watchTaskFolder(root, onChange));
    }
    return () => stops.forEach((stop) => stop());
  }

  private makeDir(path: string): void {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require("fs") as typeof import("node:fs")).mkdirSync(path, { recursive: true });
    } catch {
      /* unreachable or read-only: the watcher simply does not start */
    }
  }

  private pathExists(path: string): boolean {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      return (require("fs") as typeof import("node:fs")).existsSync(path);
    } catch {
      return false;
    }
  }

  /** True for paths inside this vault that hold task files (items folder or outbox) or notes with collected checkbox tasks. */
  isOwnTaskPath(path: string): boolean {
    return this.sources().some((s) =>
      s.adapter instanceof VaultAdapter ? s.adapter.isItemPath(path) : s.adapter instanceof NoteAdapter && s.adapter.isNotePath(path),
    );
  }
}

export { isOutbox };
