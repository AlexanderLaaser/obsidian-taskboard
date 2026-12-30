import type { Task } from "../model/task";

/** Where task files live. */
export interface StorageAdapter {
  loadAll(): Promise<Task[]>;
  /** Brings the files of the last `loadAll` that are still in an older format up to date; failures go to `onError`. */
  migrate(onError: (error: unknown) => void): Promise<void>;
  save(task: Task): Promise<void>;
  /** Internal removal after the task was written elsewhere; a deletion by the user is `delete`. */
  remove(id: string): Promise<void>;
  /** Moves the task file to the Deleted folder, never overwriting. */
  delete(id: string): Promise<void>;
  loadDeleted(): Promise<Task[]>;
  /** Moves a deleted task file back into this source, never overwriting. */
  restore(id: string): Promise<void>;
  /** Vault-relative path of the task file, for adapters that store inside the open vault. */
  pathOf?(id: string): string | null;
}

/**
 * - local: Items folder of the open vault
 * - external: Items folder of another vault, reached via the file system (desktop only)
 * - outbox: folder in the open vault holding tasks that still have to reach another vault
 * - external-outbox: outbox folder of another vault, scanned for tasks addressed to this vault
 */
export type SourceKind = "local" | "external" | "outbox" | "external-outbox";

export interface Source {
  id: string;
  kind: SourceKind;
  /** Vault this source belongs to: the open vault for local/outbox, the other vault otherwise. */
  vault: string;
  adapter: StorageAdapter;
}

export interface Backend {
  /** Name of the vault Obsidian currently has open (as shown in the task "Vault" field). */
  thisVault(): string;
  /** Names of all vaults a task can be assigned to: this vault first, then the others. */
  vaultNames(): string[];
  /** Every place tasks are read from. */
  sources(): Source[];
  /** Where a task assigned to `vault` has to be written. */
  route(vault: string): Source;
}

export const isOutbox = (source: Source): boolean => source.kind === "outbox" || source.kind === "external-outbox";
