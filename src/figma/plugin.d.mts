import type { FigmaFiles } from "../index.mjs"

/** Another variable, by its name and its collection's. */
export interface SnapshotAlias {
  alias: string
  collection?: string
}

/**
 * One Figma value: an alias, or one of the plain forms. A color can carry its
 * own opacity. Empty when it could not be read.
 */
export type SnapshotValue = Partial<SnapshotAlias> & {
  rgba?: number[]
  number?: number
  string?: string
  boolean?: boolean
  cubicBezier?: number[]
  durationMs?: number
  opacity?: SnapshotValue
}

export interface SnapshotTextStyle {
  name: string
  fontFamily: string
  fontStyle: string
  fontSizePx: number
  /** A ratio of the font size. Left out when Figma sets it itself. */
  lineHeight?: number
  letterSpacingEm: number
  /** The variables it binds, by property. */
  bound: Record<string, Partial<SnapshotAlias>>
}

export interface SnapshotGradient {
  name: string
  kind: "linear" | "radial" | "conic" | "diamond"
  /** In degrees, as CSS counts them. */
  angle?: number
  /** From 0 to 1. Left out when the gradient is solid. */
  opacity?: number
  stops: ({ position: number; rgba: number[] } & Partial<SnapshotAlias>)[]
}

/** An open Figma file as plain JSON. */
export interface Snapshot {
  /** Its name in the config's `figma.files`. */
  file: string
  /** When the snapshot was taken, not when the file last changed. */
  updatedAt: string
  collections: {
    name: string
    modes: string[]
    variables: {
      name: string
      type: string
      values: Record<string, SnapshotValue>
    }[]
  }[]
  /** Collections the file has and the config does not name. */
  leftOut: string[]
  textStyles: SnapshotTextStyle[]
  gradients: SnapshotGradient[]
}

/** The Plugin API calls the readers make. */
export interface PluginApi {
  fileKey?: string
  now(): string
  collections(): Promise<unknown[]>
  collection(id: string): Promise<unknown>
  variable(id: string): Promise<unknown>
  textStyles(): Promise<unknown[]>
  paintStyles(): Promise<unknown[]>
}

/** One raw answer of a Figma tool, as a drift checker reads it. */
export interface CensusEnvelope {
  provider: "figma"
  providerVersion: string
  fileKey?: string
  tool: string
  gatheredAt: string
  payload: Record<string, unknown[]>
}

/** The calls the readers make, from a plugin's own `figma`. */
export function pluginApi(figma: object): PluginApi

/** The open file, for `syncFigma`. `files` is the config's `figma.files`. */
export function buildSnapshot(
  api: PluginApi,
  files: FigmaFiles,
): Promise<Snapshot>

/** The same file as the raw envelopes a drift checker reads. */
export function buildCensusEnvelopes(
  api: PluginApi,
  snapshot: Snapshot,
  files: FigmaFiles,
): Promise<CensusEnvelope[]>
