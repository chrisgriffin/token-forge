import type { Options } from "../index.mjs"
import type { Snapshot } from "./plugin.mjs"

export * from "./plugin.mjs"

export interface SyncOptions extends Options {
  snapshot: Snapshot
  /** When the Figma file last changed. Without it, every change is held back. */
  figmaUpdatedAt?: string
  /** When the token files last changed. Without it, every change is held back. */
  codeUpdatedAt?: string
  /** Take Figma's values whichever side is newer. Default: false. */
  force?: boolean
  /** Write the changes to the token files. Default: false. */
  write?: boolean
}

export interface SyncChange {
  id: string
  kind: "added" | "changed"
  tier: "primitive" | "semantic"
  /** The token file, under `tokens/json/`. */
  file: string
  /** What the token is today. Left out for a new one. */
  from?: string
  to: string
}

export interface SyncConflict {
  /** A token id, or a Figma name that has none. */
  id: string
  problem: string
  code?: string
  figma?: string
}

export interface SyncResult {
  direction: "figma-newer" | "code-newer" | "same" | "unknown"
  changes: SyncChange[]
  /** Changes not taken, because Figma is not known to be newer. */
  held: SyncChange[]
  /** What Figma has and the tokens cannot take. */
  conflicts: SyncConflict[]
  /** Tokens Figma has no variable or style for, in the groups it does have. */
  codeOnly: string[]
  /** Collections the config does not name. */
  leftOut: string[]
  /** The files written. */
  written: string[]
}

/** What a snapshot would change in the token files. */
export function syncFigma(options: SyncOptions): Promise<SyncResult>

/** A sync's result as Markdown. */
export function syncReport(result: SyncResult): string
