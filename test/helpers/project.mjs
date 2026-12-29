// A throwaway project on disk: the token files a test needs and nothing else.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { after } from "node:test"

const made = []
after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true })
})

/** Writes `{ "semantics/color.json": {…} }` under tokens/json/ in a new folder. */
export function project(files) {
  const dir = mkdtempSync(path.join(tmpdir(), "token-forge-"))
  made.push(dir)
  for (const [file, tokens] of Object.entries(files)) {
    const full = path.join(dir, "tokens/json", file)
    mkdirSync(path.dirname(full), { recursive: true })
    writeFileSync(
      full,
      typeof tokens === "string" ? tokens : JSON.stringify(tokens),
    )
  }
  return dir
}

export const px = value => ({
  $type: "dimension",
  $value: { value, unit: "px" },
})
export const srgb = (r, g, b, alpha) => ({
  colorSpace: "srgb",
  components: [r, g, b],
  ...(alpha === undefined ? {} : { alpha }),
})
export const color = (...args) => ({ $type: "color", $value: srgb(...args) })
export const number = $value => ({ $type: "number", $value })
export const alias = ($type, id, $extensions) => ({
  $type,
  $value: `{${id}}`,
  ...($extensions && { $extensions }),
})
/** A color with a value per theme, light first. */
export const themed = (light, dark, $extensions) => ({
  $type: "color",
  $value: `{${light}}`,
  $extensions: {
    ...$extensions,
    mode: { light: `{${light}}`, dark: `{${dark}}` },
  },
})

const PRIMITIVES = {
  color: {
    black: color(0, 0, 0),
    white: color(1, 1, 1),
    blue: { 200: color(0.6, 0.8, 1), 600: color(0, 0.2, 0.6) },
  },
  spacing: { 0: px(0), 8: px(8), 16: px(16), 24: px(24), 32: px(32) },
  size: { 600: px(600), 1000: px(1000), 1400: px(1400) },
  opacity: { 10: number(0.1), 50: number(0.5) },
  "font-family": {
    inter: { $type: "fontFamily", $value: ["Inter", "sans-serif"] },
  },
  "font-size": { 12: px(12), 16: px(16), 32: px(32) },
  easing: { out: { $type: "cubicBezier", $value: [0, 0, 0.2, 1] } },
}
const SEMANTICS = {
  color: {
    bg: { default: themed("color.white", "color.black") },
    fg: { default: themed("color.black", "color.white") },
  },
  inset: { md: alias("dimension", "spacing.16") },
}

const ms = value => ({
  $type: "duration",
  $value: { value, unit: "ms" },
})
/** A file of durations, in ms. */
export const DURATIONS = {
  "primitives/motion.json": {
    duration: { 0: ms(0), 100: ms(100), 200: ms(200) },
  },
}
/** A token, a duration unless told, and what it is under reduced motion. */
export const reduced = (id, value, $type = "duration") =>
  alias($type, id, { mode: { reduced: `{${value}}` } })
/** A transition that takes its duration from a value or an alias. */
export const transition = duration => ({
  $type: "transition",
  $value: {
    duration,
    delay: { value: 0, unit: "ms" },
    timingFunction: "{easing.out}",
  },
})

/**
 * A project with a small set of primitives and two themed colors, plus the
 * given semantic tokens in a file of their own.
 */
export const withSemantics = (tokens = {}, files = {}) =>
  project({
    "primitives/base.json": PRIMITIVES,
    "semantics/base.json": SEMANTICS,
    "semantics/more.json": tokens,
    ...files,
  })

export const REDUCED_MOTION = "@media (prefers-reduced-motion: reduce)"

/**
 * The declarations of one block of a built stylesheet, by property name. A
 * media query's block is the `:root` inside it.
 */
export function block(css, selector) {
  const start = css.indexOf(`${selector} {\n`)
  if (start < 0) return undefined
  const body = css.slice(start, css.indexOf("\n}\n", start))
  return Object.fromEntries(
    [...body.matchAll(/^\s*([\w-]+): (.*);$/gm)].map(m => [m[1], m[2]]),
  )
}
