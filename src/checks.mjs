// What stops a build. Terrazzo's own lint rules do what they can; the checks
// here are the ones it has no rule for, or whose rule reads a single value
// where a token has several.
import { RECOMMENDED_CONFIG } from "@terrazzo/parser"

import { DEFAULTS, REDUCED } from "./config.mjs"
import { matcher } from "./match.mjs"
import { AXES, REM_PX, report } from "./resolve.mjs"
import { aliasesIn, aliasOf, stillMoves, valuesOf } from "./source.mjs"

const MIN_FONT_PX = 12

// Semantic tokens of these types name a primitive, so a value has one home.
export const ALIASED_TYPES = {
  color: "color",
  fontFamily: "font family",
  cubicBezier: "easing curve",
}

/** Terrazzo's rules, every one an error. */
export function lintRules({ contrast }) {
  return {
    ...RECOMMENDED_CONFIG,
    "core/consistent-naming": ["error", { format: "kebab-case" }],
    "core/colorspace": ["error", { colorSpace: "srgb" }],
    "core/max-gamut": ["error", { gamut: "srgb" }],
    "a11y/min-font-size": [
      "error",
      { minSizePx: MIN_FONT_PX, minSizeRem: MIN_FONT_PX / REM_PX },
    ],
    ...(contrast.length && {
      "a11y/min-contrast": ["error", { level: "AA", pairs: contrast }],
    }),
  }
}

/** Terrazzo numbers a failed pair; this names its colors and the theme. */
export function nameContrastPairs(message, { contrast }, theme) {
  return message.replace(/Pair (\d+) failed/g, (whole, n) => {
    const pair = contrast[n - 1]
    return pair
      ? `${pair.foreground} on ${pair.background} failed in ${theme}`
      : whole
  })
}

function checkOptions({ tokens, config }) {
  const problems = []
  const ids = [...tokens.keys()]
  for (const option of ["fixedColors", "rem", "internal"]) {
    if (config[option] === DEFAULTS[option]) continue
    for (const pattern of config[option])
      if (!ids.some(matcher([pattern])))
        problems.push(`"${option}" names ${pattern}, and no token matches it`)
  }
  return problems
}

function checkTiers({ tokens, typeOf }) {
  const problems = []
  for (const [id, token] of tokens) {
    if (token.tier === "primitive") {
      if (token.$extensions?.mode)
        problems.push(
          `${id} is a primitive with values per mode; put them on a semantic token`,
        )
      for (const target of aliasesIn(valuesOf(token)))
        if (tokens.has(target) && tokens.get(target).tier !== "primitive")
          problems.push(
            `${id} is a primitive and aliases {${target}}, a ${tokens.get(target).tier} token; a primitive aliases only primitives`,
          )
      continue
    }
    const type = ALIASED_TYPES[typeOf(id)]
    if (type && valuesOf(token).some(value => aliasOf(value) === undefined))
      problems.push(
        `${id} holds a ${type} of its own; a semantic ${type} is an alias of a primitive`,
      )
  }
  return problems
}

function checkThemes({ tokens, typeOf, axis, config }) {
  const problems = []
  if (config.themes.names.length < 2) return problems
  const isFixed = matcher(config.fixedColors)
  for (const [id, { tier }] of tokens) {
    if (tier !== "semantic" || typeOf(id) !== "color") continue
    const themed = axis(id) === "theme"
    if (themed && isFixed(id))
      problems.push(
        `${id} is listed in "fixedColors" and has a value per theme; a fixed color has one`,
      )
    if (!themed && !isFixed(id))
      problems.push(
        `${id} has one value for every theme; give it ${config.themes.names.map(n => `"${n}"`).join(" and ")} values, or list it in "fixedColors"`,
      )
  }
  return problems
}

function checkMotion({ tokens, typeOf, axis, config }) {
  const problems = []
  if (!config.reducedMotion) return problems
  for (const [id, { tier }] of tokens) {
    if (tier !== "semantic") continue
    // The contrast pairs are checked in each theme, and nowhere else.
    if (typeOf(id) === "color" && axis(id) === "motion")
      problems.push(
        `${id} is a color, and follows reduced motion; a color follows the theme`,
      )
    if (!stillMoves(tokens, id)) continue
    const other = axis(id) !== "motion" && AXES[axis(id)]
    problems.push(
      other
        ? `${id} has no "${REDUCED}" value, and follows ${other}; with "reducedMotion" on it has one value and a reduced one`
        : `${id} has no "${REDUCED}" value; give it one in $extensions.mode, or make it read a token that has one`,
    )
  }
  return problems
}

// Terrazzo's rule reads a text style's resolved size, which for a fluid one is
// its maximum. The minimum is what a phone shows.
function checkFluidText({ tokens, typeOf, flat, inputs }) {
  const problems = new Set()
  for (const input of inputs.all) {
    const values = flat(input)
    const check = (id, by, seen = []) => {
      if (!values.has(id) || seen.includes(id)) return
      const { fluid, $value } = values.get(id)
      if (!fluid) return check(aliasOf($value), by, [...seen, id])
      if (fluid.min < MIN_FONT_PX)
        problems.add(
          `${by} is ${fluid.min}px on a narrow screen; text is at least ${MIN_FONT_PX}px`,
        )
    }
    for (const id of tokens.keys()) {
      if (id.split(".")[0] === "font-size") check(id, id)
      if (typeOf(id) === "typography")
        check(aliasOf(values.get(id).$value?.fontSize), id)
    }
  }
  return [...problems]
}

// The contrast formula has no alpha: Terrazzo would measure a see-through
// color as if it were solid, and pass it.
function checkPairs({ tokens, config }, resolved) {
  const problems = new Set()
  for (const { theme, tokens: values } of resolved)
    for (const { foreground, background } of config.contrast)
      for (const id of [foreground, background]) {
        if (!tokens.has(id))
          problems.add(`"contrast" names ${id}, which is not a token`)
        else if ((values[id].$value?.alpha ?? 1) < 1)
          problems.add(
            `"contrast" names ${id}, which is see-through in ${theme}; its contrast depends on what is behind it`,
          )
      }
  return [...problems]
}

/** Every check of its own, reported together. */
export function checkSource(model, resolved) {
  report([
    ...checkOptions(model),
    ...checkTiers(model),
    ...checkThemes(model),
    ...checkMotion(model),
    ...checkFluidText(model),
    ...checkPairs(model, resolved),
  ])
}
