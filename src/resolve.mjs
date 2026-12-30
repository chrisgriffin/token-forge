// The source as Terrazzo reads it: a DTCG resolver document with one context
// per theme, per breakpoint and for reduced motion. A token keeps its values
// together in `$extensions.mode`; this splits them into the contexts, and works
// out what DTCG has no way to say (alpha on an alias, fluid sizes) on the way.
import { isDeepStrictEqual } from "node:util"

import { isObject, REDUCED, show } from "./config.mjs"
import { matcher } from "./match.mjs"
import {
  aliasesIn,
  aliasOf,
  fail,
  typeIn,
  valueAt,
  valuesOf,
} from "./source.mjs"

export const ALPHA = "token-forge.alpha"
export const FLUID = "token-forge.fluid"
export const GRADIENT = "token-forge.gradient"
const EXTENSIONS = [ALPHA, FLUID, GRADIENT]
const GRADIENT_KINDS = ["linear", "radial", "conic"]

export const REM_PX = 16

// What a token's value can follow, one of them at most, as a message says it.
export const AXES = {
  theme: "themes",
  breakpoint: "breakpoints",
  motion: "reduced motion",
}

/** The axes among some, each once and in one order. */
const axesIn = some => Object.keys(AXES).filter(axis => some.includes(axis))

/** Throws every problem at once, one per line. */
export function report(problems) {
  if (problems.length) fail(problems.join("\ntokens: "))
}

/**
 * Everything the build needs to know about a source under one config:
 *
 * - `inputs`: `base`, and a list of resolver inputs per axis: one per theme,
 *   one per breakpoint, and the one for reduced motion when the config has it.
 *   `all` has each once
 * - `axis(id)`: "theme", "breakpoint" or "motion" when the token's value
 *   follows one
 * - `flat(input)`: each token's value under an input, as `{ $value, fluid }`
 * - `document`: the resolver document
 */
export function createModel(tokens, config) {
  const { names: themes, default: baseTheme } = config.themes
  const order = config.breakpoints?.order ?? []
  const axisOf = name => {
    if (themes.includes(name)) return "theme"
    if (order.includes(name)) return "breakpoint"
    return config.reducedMotion && name === REDUCED ? "motion" : undefined
  }
  const isRem = matcher(config.rem)
  const typeOf = id => typeIn(tokens, id)

  // -------------------------------------------------------------------------
  // which values a token has, and which it follows
  // -------------------------------------------------------------------------
  const own = new Map() // id → the axis of its own values
  const problems = []
  for (const [id, token] of tokens) {
    if (!typeOf(id)) problems.push(`${id} has no $type, on it or on its group`)
    const unknown = Object.keys(token.$extensions ?? {}).find(
      key => key.startsWith("token-forge.") && !EXTENSIONS.includes(key),
    )
    if (unknown)
      problems.push(
        `${id} has $extensions["${unknown}"], which is not one of ${EXTENSIONS.join(", ")}`,
      )
    const mode = token.$extensions?.mode
    if (mode === undefined) continue
    if (!isObject(mode)) {
      problems.push(`${id} has a $extensions.mode that is not an object`)
      continue
    }
    const names = Object.keys(mode)
    const stray = names.find(n => !axisOf(n))
    if (stray !== undefined) {
      const hint =
        stray === REDUCED ? `; turn on "reducedMotion" to use it` : ""
      problems.push(
        `${id} has a value for "${stray}", which is not a theme or a breakpoint in the config${hint}`,
      )
      continue
    }
    const [followed, other] = axesIn(names.map(axisOf))
    if (other) {
      problems.push(
        `${id} has values for ${AXES[followed]} and for ${AXES[other]}; a token has one or the other`,
      )
      continue
    }
    if (!followed) continue
    own.set(id, followed)
    // Its $value is what it is the rest of the time.
    if (followed === "motion") continue
    const themed = followed === "theme"
    if (themed)
      for (const theme of themes)
        if (!(theme in mode))
          problems.push(`${id} has no value for the theme "${theme}"`)
    const base = themed ? baseTheme : order[0]
    if (base in mode && !isDeepStrictEqual(mode[base], token.$value))
      problems.push(
        `${id} has a $value that is not its "${base}" value; $value is the ${themed ? "default theme" : "smallest breakpoint"}'s`,
      )
  }
  report(problems)

  const extensionOf = (token, key) => token.$extensions?.[key]
  const reads = token =>
    aliasesIn([
      valuesOf(token),
      extensionOf(token, ALPHA),
      extensionOf(token, FLUID),
    ])

  const axes = new Map()
  function axesOf(id) {
    if (axes.has(id)) return axes.get(id)
    const found = new Set(own.has(id) ? [own.get(id)] : [])
    axes.set(id, found) // Before the walk, so a cycle ends; Terrazzo reports it.
    for (const target of reads(tokens.get(id)))
      if (tokens.has(target)) for (const a of axesOf(target)) found.add(a)
    return found
  }
  for (const id of tokens.keys())
    if (axesOf(id).size > 1) {
      const [a, b] = axesIn([...axesOf(id)])
      problems.push(
        `${id} follows both ${AXES[a]} and ${AXES[b]} through the tokens it reads; a token follows one or the other`,
      )
    }
  report(problems)
  const axis = id => [...axesOf(id)][0]

  // -------------------------------------------------------------------------
  // a token's value under one input
  // -------------------------------------------------------------------------
  const raw = (token, input) => valueAt(token, input, order)

  // The value at the end of an alias chain, each link's alpha applied.
  // `visit` sees every token on the way.
  function follow(value, input, by, visit = () => {}, seen = []) {
    const target = aliasOf(value)
    if (target === undefined) return value
    const token = tokens.get(target)
    if (!token) fail(`${by} reads {${target}}, which is not a token`)
    if (seen.includes(target))
      fail(`${by} reads an alias cycle: ${[...seen, target].join(" → ")}`)
    visit(token)
    const end = follow(raw(token, input), input, by, visit, [...seen, target])
    return withAlpha(end, token, input)
  }

  function fade(color, amount, id) {
    if (!Array.isArray(color?.components))
      fail(
        `${id} has ${ALPHA}, which needs a color with components, got ${show(color)}`,
      )
    return { ...color, alpha: amount * (color.alpha ?? 1) }
  }

  function withAlpha(value, token, input) {
    const alpha = extensionOf(token, ALPHA)
    if (alpha === undefined) return value
    const amount = follow(alpha, input, `${token.id}'s ${ALPHA}`)
    if (typeof amount !== "number" || !(amount >= 0 && amount <= 1))
      fail(`${token.id} has ${ALPHA} ${show(alpha)}, which is not 0 to 1`)
    // A gradient is a list of stops, each with a color of its own.
    return Array.isArray(value)
      ? value.map(stop => ({
          ...stop,
          color: fade(follow(stop.color, input, token.id), amount, token.id),
        }))
      : fade(value, amount, token.id)
  }

  // A size in px, and whether any token it came from is written in rem.
  function sizeOf(value, input, by) {
    let rem = false
    const end = follow(value, input, by, token => (rem ||= isRem(token.id)))
    const px =
      end?.unit === "px"
        ? end.value
        : end?.unit === "rem"
          ? end.value * REM_PX
          : undefined
    if (typeof px !== "number")
      fail(`${by} needs a size in px or rem, got ${show(value)}`)
    return { px, rem }
  }

  const baseInput = { theme: baseTheme }
  if (order.length) baseInput.breakpoint = order[0]
  if (config.reducedMotion) baseInput.motion = "full"

  const viewport = config.fluid?.viewport.map(width =>
    typeof width === "number"
      ? width
      : sizeOf(width, baseInput, `"fluid.viewport"`).px,
  )
  if (viewport && viewport[0] >= viewport[1])
    fail(
      `"fluid.viewport" runs from ${viewport[0]}px to ${viewport[1]}px; the first width is the smaller one`,
    )

  function fluidOf(token, input) {
    const { id } = token
    const anchors = extensionOf(token, FLUID)
    if (anchors === undefined) return undefined
    if (!isObject(anchors) || Object.keys(anchors).sort().join() !== "max,min")
      fail(`${id} has ${FLUID} ${show(anchors)}; it takes a min and a max`)
    if (!viewport) fail(`${id} has ${FLUID}, and the config has no "fluid"`)
    if (own.has(id))
      fail(`${id} has ${FLUID} and values for ${AXES[own.get(id)]}; use one`)
    const min = sizeOf(anchors.min, input, `${id}'s ${FLUID} min`)
    const max = sizeOf(anchors.max, input, `${id}'s ${FLUID} max`)
    if (min.px > max.px)
      fail(`${id} has a ${FLUID} min of ${min.px}px over its max, ${max.px}px`)
    if (sizeOf(token.$value, input, id).px !== max.px)
      fail(
        `${id} has a $value that is not its ${FLUID} max, ${max.px}px; $value is the maximum`,
      )
    return {
      min: min.px,
      max: max.px,
      rem: isRem(id) || min.rem || max.rem,
      viewport,
    }
  }

  // Its own, or that of the token it is an alias of.
  function gradientOf(token, input, seen = []) {
    const gradient = extensionOf(token, GRADIENT)
    if (gradient === undefined) {
      const target = tokens.get(aliasOf(raw(token, input)))
      return target && !seen.includes(target)
        ? gradientOf(target, input, [...seen, target])
        : undefined
    }
    const {
      kind = "linear",
      angle,
      ...rest
    } = isObject(gradient) ? gradient : { kind: null }
    const [other] = Object.keys(rest)
    if (
      other !== undefined ||
      !GRADIENT_KINDS.includes(kind) ||
      (angle !== undefined && (typeof angle !== "number" || kind === "radial"))
    )
      fail(
        `${token.id} has ${GRADIENT} ${show(gradient)}; it takes a kind (${GRADIENT_KINDS.join(", ")}) and, unless it is radial, an angle in degrees`,
      )
    if (typeOf(token.id) !== "gradient")
      fail(`${token.id} has ${GRADIENT} and is not a gradient`)
    return { kind, angle }
  }

  const cache = new Map()
  function flat(input) {
    const key = JSON.stringify([input.theme, input.breakpoint, input.motion])
    if (!cache.has(key))
      cache.set(
        key,
        new Map(
          [...tokens].map(([id, token]) => {
            const value = raw(token, input)
            // One of these changes the value, so it is no longer an alias.
            const changed = [ALPHA, GRADIENT].some(
              key => extensionOf(token, key) !== undefined,
            )
            const $value = changed
              ? withAlpha(follow(value, input, id), token, input)
              : value
            return [
              id,
              {
                $value,
                fluid: fluidOf(token, input),
                gradient: gradientOf(token, input),
              },
            ]
          }),
        ),
      )
    return cache.get(key)
  }

  const inputs = {
    base: baseInput,
    themes: themes.map(theme => ({ ...baseInput, theme })),
    breakpoints: order.map(breakpoint => ({ ...baseInput, breakpoint })),
    motion: config.reducedMotion ? [{ ...baseInput, motion: REDUCED }] : [],
  }
  // The smallest breakpoint is the base, which the default theme covers.
  inputs.all = [
    ...inputs.themes,
    ...inputs.breakpoints.slice(1),
    ...inputs.motion,
  ]

  const widths = order.map(name => {
    const id = `${config.breakpoints.from}.${name}`
    return sizeOf(`{${id}}`, baseInput, `"breakpoints"`).px
  })
  const down = widths.findIndex((w, i) => i > 0 && w <= widths[i - 1])
  if (down > 0)
    fail(
      `"breakpoints.order" is not smallest first: ${order[down - 1]} is ${widths[down - 1]}px and ${order[down]} is ${widths[down]}px`,
    )

  // -------------------------------------------------------------------------
  // the resolver document
  // -------------------------------------------------------------------------
  // A token that follows an axis lives in that axis's contexts and nowhere
  // else. Terrazzo merges a context into the set key by key, so a base value
  // under it would leave its alpha on a color that has none.
  const tree = (input, wanted) => {
    const root = {}
    for (const [id, { $value }] of flat(input)) {
      if (axis(id) !== wanted) continue
      const { $description, $deprecated } = tokens.get(id)
      // It becomes a CSS comment, which it must not end.
      const comment = $description?.replaceAll("*/", "* /")
      const path = id.split(".")
      const parent = path.slice(0, -1).reduce((n, key) => (n[key] ??= {}), root)
      parent[path.at(-1)] = JSON.parse(
        JSON.stringify({
          $type: typeOf(id),
          $value,
          $description: comment,
          $deprecated,
        }),
      )
    }
    return root
  }
  const modifier = (list, key) => ({
    contexts: Object.fromEntries(
      list.map(input => [input[key], [tree(input, key)]]),
    ),
    default: baseInput[key],
  })
  const modifiers = {
    theme: modifier(inputs.themes, "theme"),
    ...(order.length && {
      breakpoint: modifier(inputs.breakpoints, "breakpoint"),
    }),
    ...(config.reducedMotion && {
      motion: modifier([baseInput, ...inputs.motion], "motion"),
    }),
  }
  const document = {
    name: "token-forge",
    version: "2025.10",
    sets: { tokens: { sources: [tree(baseInput, undefined)] } },
    modifiers,
    resolutionOrder: [
      { $ref: "#/sets/tokens" },
      ...Object.keys(modifiers).map(key => ({ $ref: `#/modifiers/${key}` })),
    ],
  }

  return { tokens, config, inputs, axis, flat, typeOf, widths, document, isRem }
}

/** A size's rem or px text, to four places. */
const trim = n => String(parseFloat(n.toFixed(4)))
export const sizeText = (px, rem) =>
  rem && px !== 0 ? `${trim(px / REM_PX)}rem` : `${trim(px)}px`

/**
 * The `clamp()` that grows from `min` to `max` between the two viewport
 * widths. In px when the size is not a rem one.
 */
export function clampText({ min, max, rem, viewport: [from, to] }) {
  if (min === max) return sizeText(max, rem)
  const slope = (max - min) / (to - from)
  const start = min - slope * from
  return `clamp(${sizeText(min, rem)}, ${sizeText(start, rem)} + ${trim(100 * slope)}vw, ${sizeText(max, rem)})`
}
