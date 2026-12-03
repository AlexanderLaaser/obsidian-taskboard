import type { Task } from "../model/task";

/** Where task files live. */
export interface StorageAdapter {
  loadAll(): Promise<Task[]>;
  save(task: Task): Promise<void>;
  remove(id: string): Promise<void>;
  /** Vault-relative path of the task file, for adapters that store inside the open vault. */
  pathOf?(id: string): string | null;
}

/**
 * - local: Items folder of the open vault
 * - external: Items folder of another vault, reached via the file system (desktop only)
 * - outbox: folder in the open vault holding tasks that still have to reach another vault
 * - external-outbox: outbox folder of another vault, scanned for tasks addressed to this vault
 * - notes: checkbox tasks inside the notes of the task location (status, priority and date are written back to the note)
 */
export type SourceKind = "local" | "external" | "outbox" | "external-outbox" | "notes";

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
