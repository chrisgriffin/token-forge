/** How one Figma collection becomes tokens. */
export interface FigmaCollection {
  /** Which tokens it holds. Default: `"semantics"`. */
  tier?: "primitives" | "semantics"
  /** The group its names go under: `"color"` makes `bg/default` `color.bg.default`. */
  group?: string
  /** What its modes are. Left out, one mode is read. */
  axis?: "theme" | "breakpoint"
  /** With no `axis`, the mode to read. Default: the first. */
  mode?: string
  /** On a breakpoint axis, groups that are fluid between the first and last. */
  fluid?: TokenPattern[]
  /** On a breakpoint axis, groups that only take the last breakpoint's value. */
  single?: TokenPattern[]
}

export type FigmaFiles = Record<
  string,
  {
    /** The key in the file's address. */
    key?: string
    collections: Record<string, FigmaCollection>
  }
>

export interface FigmaConfig {
  files: FigmaFiles
  /**
   * Token ids for the variables and styles whose own name does not give one.
   * `null` leaves one out. Default: none.
   */
  names?:
    | Record<string, string | null>
    | ((name: string) => string | null | undefined)
  /** New number variables with no unit. Default: `["line-height", "opacity", "order", "z-index"]`. */
  unitless?: TokenPattern[]
  /** Numbers Figma holds out of 100 and the tokens out of 1. Default: `["opacity"]`. */
  percent?: TokenPattern[]
  /** Tokens the sync leaves alone. Default: none. */
  ignore?: TokenPattern[]
}

/** A token or a group, with everything below it. `*` stands for one segment. */
type TokenPattern = string

/** What goes in `tokens.config.mjs`. The README describes each option. */
export interface Config {
  /** Starts every custom property: `"ds"` gives `--ds-color-bg`. */
  prefix: string
  /** Default: `{ names: ["light", "dark"], default: "light" }`. */
  themes?: Themes
  /**
   * Writes each token's `reduced` value for a person who asked for less
   * motion. Every duration and transition then needs one. Default: `false`.
   */
  reducedMotion?: boolean
  /** Colors with one value for every theme. Default: none. */
  fixedColors?: TokenPattern[]
  /**
   * The breakpoint names, smallest first, and the token group that holds their
   * widths. `from` is `"breakpoint"` when left out. Default: no breakpoints.
   */
  breakpoints?: { from?: string; order: string[] } | null
  /**
   * The two viewport widths a fluid size grows between, each in px or as an
   * alias of a size token. Default: no fluid sizes.
   */
  fluid?: { viewport: [number | string, number | string] } | null
  /** Sizes written in rem. Default: `["font-size", "spacing", "radius"]`. */
  rem?: TokenPattern[]
  /** Semantic tokens that never ship. Default: `["font-size"]`. */
  internal?: TokenPattern[]
  /** Color pairs that must pass WCAG AA in every theme. Default: none. */
  contrast?: ContrastPair[]
  /** The Figma files `@chrisgriffinio/token-forge/figma` reads. Default: none. */
  figma?: FigmaConfig | null
}

export interface Themes {
  names?: string[]
  /** The one on `:root`. Default: the first. */
  default?: string
  /**
   * Which scheme each theme is, by its name. Writes `color-scheme` with each
   * theme. Default: none written.
   */
  colorScheme?: Record<string, "light" | "dark"> | null
  /**
   * Gives a machine set the other way from the default theme the first theme
   * of that scheme. Needs `colorScheme`. Default: `false`.
   */
  followSystem?: boolean
}

export interface ContrastPair {
  foreground: string
  background: string
  /** Large text passes at 3:1 where the rest needs 4.5:1. */
  largeText?: boolean
}

/** Where the tokens are, and their config. */
export interface Options {
  /** The project's folder. Default: the working directory. */
  cwd?: string | URL
  /** Default: the default export of `tokens.config.mjs` in `cwd`. */
  config?: Config
}

export interface ManifestEntry {
  /** The custom property, or null for a token that never ships. */
  name: string | null
  id: string
  tier: "primitive" | "semantic" | "component"
  /** Its DTCG type. */
  type: string
  /** Its value in the default theme, at the smallest breakpoint. */
  value: string
  /** A text style's own properties, by CSS name. */
  parts?: Record<string, string>
  /** Its value in each theme, when it follows the theme. */
  themes?: Record<string, string>
  /** Its value at each breakpoint, when it follows one. */
  breakpoints?: Record<string, string>
  /** Its value under reduced motion, when it has one. */
  reduced?: string
  /** The two ends of a fluid size. */
  fluid?: { min: string; max: string }
}

/** Checks a config and fills in its defaults. */
export function defineConfig(config: Config): Required<Config>

/** The CSS a project's tokens build into. */
export function buildCss(options?: Options): Promise<string>

/** Every token's final value, in the order the files hold them. */
export function buildManifest(options?: Options): Promise<ManifestEntry[]>

/**
 * The component tokens no .css or .scss file under `stylesheets` uses, as
 * custom property names. `stylesheets` is `"components"` when left out.
 */
export function unusedComponentTokens(
  options?: Options & { stylesheets?: string },
): Promise<string[]>
