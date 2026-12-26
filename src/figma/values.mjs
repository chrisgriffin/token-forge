// One Figma value as a DTCG one, and whether two values are the same. Figma
// holds sizes in px, colors as floats and a font as one family name, so two
// equal values are rarely written alike.
import { REM_PX } from "../resolve.mjs"

const EPSILON = 1e-4
const COLOR_EPSILON = 0.0025 // Over half a step of 8-bit color, and under one.
const round = n => Math.round(n * 10000) / 10000

const near = (a, b, epsilon = EPSILON) => Math.abs(a - b) <= epsilon
const nearAll = (a, b, epsilon) =>
  a.length === b.length && a.every((n, i) => near(n, b[i], epsilon))

const CURVES = {
  ease: [0.25, 0.1, 0.25, 1],
  linear: [0, 0, 1, 1],
  "ease-in": [0.42, 0, 1, 1],
  "ease-out": [0, 0, 0.58, 1],
  "ease-in-out": [0.42, 0, 0.58, 1],
}

/** A curve written as text, `cubic-bezier(…)` or a CSS keyword. */
export function parseCurve(text) {
  const wanted = text.trim().toLowerCase()
  if (Object.hasOwn(CURVES, wanted)) return CURVES[wanted]
  const inside = /^cubic-bezier\(([^)]+)\)$/.exec(wanted)?.[1]
  const points = inside?.split(",").map(Number)
  return points?.length === 4 && points.every(Number.isFinite)
    ? points
    : undefined
}

const WEIGHTS = {
  thin: 100,
  hairline: 100,
  extralight: 200,
  ultralight: 200,
  light: 300,
  regular: 400,
  normal: 400,
  book: 400,
  roman: 400,
  medium: 500,
  semibold: 600,
  demibold: 600,
  bold: 700,
  extrabold: 800,
  ultrabold: 800,
  black: 900,
  heavy: 900,
}

/** A font style's weight: "Semi Bold Italic" is 600. Undefined when unknown. */
export function weightOf(style) {
  const name = style
    .toLowerCase()
    .replace(/\b(italic|oblique)\b/g, "")
    .replace(/[^a-z0-9]/g, "")
  if (!name) return 400 // "Italic" alone is the regular one.
  if (Object.hasOwn(WEIGHTS, name)) return WEIGHTS[name]
  return /^[1-9]\d{0,2}$/.test(name) ? Number(name) : undefined
}

const colorOf = ([r, g, b, alpha = 1]) => ({
  colorSpace: "srgb",
  components: [r, g, b].map(round),
  ...(alpha < 1 && { alpha: round(alpha) }),
})

/** The `$type`s each kind of Figma variable can become. */
const TYPES = {
  COLOR: ["color"],
  FLOAT: ["dimension", "number", "duration", "fontWeight"],
  STRING: ["string", "fontFamily", "cubicBezier", "fontWeight"],
  BOOLEAN: ["boolean"],
  EASING: ["cubicBezier"],
  TIMING: ["duration"],
}
export const fitsType = (figmaType, $type) =>
  TYPES[figmaType]?.includes($type) ?? true

/** The `$type` of a variable that no token has yet. */
export function typeFor(figmaType, id, isUnitless) {
  const group = id.split(".")[0]
  if (figmaType === "FLOAT") {
    if (group === "font-weight") return "fontWeight"
    return isUnitless(id) ? "number" : "dimension"
  }
  if (figmaType !== "STRING") return TYPES[figmaType]?.[0]
  if (group === "font-family") return "fontFamily"
  if (group === "font-weight") return "fontWeight"
  if (group === "easing") return "cubicBezier"
  return "string"
}

/**
 * A plain ref as the `$value` of a `$type`, or undefined when it does not
 * read as one. A number is in px or ms, and in `percent` it is out of 100.
 */
export function literalOf(ref, $type, { percent = false } = {}) {
  if (ref.rgba) return colorOf(ref.rgba)
  if (ref.cubicBezier) return ref.cubicBezier
  if (ref.durationMs !== undefined) return { value: ref.durationMs, unit: "ms" }
  if (ref.boolean !== undefined) return ref.boolean
  if (ref.number !== undefined) {
    if ($type === "dimension") return { value: round(ref.number), unit: "px" }
    if ($type === "duration") return { value: round(ref.number), unit: "ms" }
    return round(percent ? ref.number / 100 : ref.number)
  }
  if (ref.string !== undefined) {
    if ($type === "cubicBezier") return parseCurve(ref.string)
    if ($type === "fontWeight") return weightOf(ref.string)
    if ($type === "fontFamily") return [ref.string]
    return ref.string
  }
  return undefined
}

const PER_UNIT = { px: 1, rem: REM_PX, ms: 1, s: 1000 }
const KIND = { px: "size", rem: "size", ms: "time", s: "time" }

/** A size in px, or NaN when it is not one. */
export const pxOf = size =>
  KIND[size?.unit] === "size" ? size.value * PER_UNIT[size.unit] : NaN

// A variable font's file is named apart from its family: "Inter Variable".
const familyOf = value =>
  String([value].flat()[0])
    .replace(/\s+Variable$/i, "")
    .trim()

/** Whether two resolved values of a `$type` come to the same thing. */
export function sameValue($type, a, b) {
  if (a === undefined || b === undefined) return false
  if ($type === "color")
    return (
      a.colorSpace === b.colorSpace &&
      Array.isArray(a.components) &&
      Array.isArray(b.components) &&
      nearAll(
        [...a.components, a.alpha ?? 1],
        [...b.components, b.alpha ?? 1],
        COLOR_EPSILON,
      )
    )
  if ($type === "fontFamily") return familyOf(a) === familyOf(b)
  if (a?.unit && b?.unit)
    return KIND[a.unit] !== undefined && KIND[a.unit] === KIND[b.unit]
      ? near(a.value * PER_UNIT[a.unit], b.value * PER_UNIT[b.unit], 1e-3)
      : a.unit === b.unit && near(a.value, b.value, 1e-3)
  if (typeof a === "number" && typeof b === "number") return near(a, b)
  if (Array.isArray(a) && Array.isArray(b) && $type === "cubicBezier")
    return nearAll(a, b)
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * A new plain value in the form the token already has: rem stays rem, and a
 * new font family leads the stack the old one had, less the fallbacks made
 * for the old one.
 */
export function inFormOf(existing, $type, value) {
  if ($type === "fontFamily")
    return Array.isArray(existing)
      ? [
          value[0],
          ...existing.slice(1).filter(f => !f.startsWith(familyOf(existing))),
        ]
      : [value[0], "sans-serif"]
  if (value?.unit === "px" && existing?.unit === "rem")
    return { value: round(value.value / REM_PX), unit: "rem" }
  if (value?.unit === "ms" && existing?.unit === "s")
    return { value: round(value.value / 1000), unit: "s" }
  return value
}

/** A value as a person would write it, for the report. */
export function show(value) {
  if (value === undefined) return "none"
  if (Array.isArray(value?.components)) {
    const hex = [
      ...value.components,
      ...("alpha" in value ? [value.alpha] : []),
    ]
      .map(n =>
        Math.round(n * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
    return `#${hex}`
  }
  if (value?.unit) return `${value.value}${value.unit}`
  if (typeof value === "string") return value
  if (Array.isArray(value) && typeof value[0] === "object")
    return value.map(show).join("; ")
  if (typeof value === "object" && !Array.isArray(value))
    return Object.entries(value)
      .map(([key, part]) => `${key} ${show(part)}`)
      .join(", ")
  return JSON.stringify(value)
}
