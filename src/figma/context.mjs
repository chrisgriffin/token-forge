// What every reader of a snapshot shares: how a Figma name becomes an id, what
// a token comes to today, how one Figma value is read against it, and the
// proposals and conflicts so far.
import { isDeepStrictEqual as same } from "node:util"

import { ALIASED_TYPES } from "../checks.mjs"
import { REDUCED } from "../config.mjs"
import { matcher } from "../match.mjs"
import { ALPHA, FLUID, GRADIENT } from "../resolve.mjs"
import { aliasOf, fileFor, typeIn, valueAt } from "../source.mjs"
import { inFormOf, literalOf, sameValue, show } from "./values.mjs"

export { same }
export const allSame = list => list.every(item => same(item, list[0]))
export const groupOf = id => id.split(".")[0]

// A value that cannot be synced. It ends that token and nothing else.
class Conflict extends Error {}
export const conflict = message => {
  throw new Conflict(message)
}

/** "Heading Alt" and "headingAlt" are both heading-alt, as the build wants. */
const kebab = text =>
  text
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()

/** A name's path in kebab case, each part of which has to work as a key. */
export function pathOf(name) {
  const parts = name.split("/")
  const bad = parts.find(part => !/^[^$.{}][^.{}]*$/.test(part) || !kebab(part))
  if (bad !== undefined)
    conflict(
      `"${bad}" cannot be part of a token id; give it one in "figma.names"`,
    )
  return parts.map(kebab)
}

/** A token's extensions with one set, or taken off when undefined. */
export function withExtension(extensions, key, value) {
  const { [key]: old, ...rest } = extensions
  if (value === undefined) return rest
  return old === undefined
    ? { [key]: value, ...rest }
    : { ...extensions, [key]: value }
}

/** How a token reads in the report: its value, and what its extensions add. */
function describe({ $value, $extensions = {} }) {
  const { mode, [ALPHA]: alpha, [FLUID]: fluid } = $extensions
  const modes = Object.entries(mode ?? {})
  // The modes say what $value repeats, except the one for reduced motion.
  const values = [
    ...(modes.every(([name]) => name === REDUCED) ? [show($value)] : []),
    ...modes.map(([name, value]) => `${name} ${show(value)}`),
  ]
  return [
    values.join(", "),
    ...(fluid ? [`fluid from ${show(fluid.min)}`] : []),
    ...(alpha === undefined ? [] : [`alpha ${show(alpha)}`]),
    ...($extensions[GRADIENT] ? [show($extensions[GRADIENT])] : []),
  ].join(", ")
}

export const zip = (names, values) =>
  Object.fromEntries(names.map((name, i) => [name, values[i]]))

/** A token's modes when they are a value for reduced motion. */
const motionOf = token => {
  const mode = token?.$extensions?.mode
  return mode && Object.hasOwn(mode, REDUCED) ? mode : undefined
}
const atRest = tokens =>
  new Map(
    [...tokens].map(([id, token]) => [
      id,
      motionOf(token)
        ? {
            ...token,
            $extensions: withExtension(token.$extensions, "mode", undefined),
          }
        : token,
    ]),
  )

/** `current` is what the tokens come to, `source` unless some are proposed. */
export function createContext(
  { tokens: source, config },
  snapshot,
  current = source,
) {
  // Figma has no reduced motion, so no reader sees a token's value for it, and
  // `propose` puts it back.
  const readable = map => (config.reducedMotion ? atRest(map) : map)
  const tokens = readable(source)
  const { figma, themes } = config
  const settings = figma.files[snapshot.file]
  const order = config.breakpoints?.order ?? []
  const base = { theme: themes.default, breakpoint: order[0] }
  const isFixed = matcher(config.fixedColors)
  const isIgnored = matcher(figma.ignore)
  const isUnitless = matcher(figma.unitless)
  const isPercent = matcher(figma.percent)

  const known = new Map(readable(current)) // With every token proposed so far.
  const proposals = new Map()
  const conflicts = []
  const seen = new Set() // Ids Figma has, whatever became of them.
  const nameOf = new Map() // The Figma name each id came from.
  const covered = new Set() // "<tier> <group>" Figma has something in.

  // -------------------------------------------------------------------------
  // names
  // -------------------------------------------------------------------------
  const entryOf = collection =>
    settings.collections[collection] ??
    Object.values(figma.files).find(file => collection in file.collections)
      ?.collections[collection]

  /** A name's id in the config's `names`: null for none, undefined for unsaid. */
  function namedId(name) {
    if (typeof figma.names === "function") return figma.names(name)
    return Object.hasOwn(figma.names, name) ? figma.names[name] : undefined
  }

  function variableId(name, collection) {
    const named = namedId(name)
    if (named !== undefined) return named
    const group = entryOf(collection)?.group
    return [...(group ? [group] : []), ...pathOf(name)].join(".")
  }

  function aliasTo({ alias, collection }) {
    const id = variableId(alias, collection)
    if (id === null)
      conflict(`points at ${alias}, which "figma.names" leaves out`)
    return `{${id}}`
  }

  // -------------------------------------------------------------------------
  // what a token comes to
  // -------------------------------------------------------------------------
  const alphaAt = (token, input) => {
    const alpha = token.$extensions?.[ALPHA]
    return alpha === undefined ? 1 : literalAt(alpha, input)
  }
  const fade = (color, amount) =>
    Array.isArray(color?.components) && amount !== 1
      ? { ...color, alpha: (color.alpha ?? 1) * amount }
      : color

  /** A value with its aliases followed, or undefined when one leads nowhere. */
  function literalAt(value, input, trail = []) {
    const id = aliasOf(value)
    if (id === undefined) return value
    const token = known.get(id)
    if (!token || trail.includes(id)) return undefined
    const end = literalAt(valueAt(token, input, order), input, [...trail, id])
    return fade(end, alphaAt(token, input))
  }

  /** The two ends of the fluid size a token is an alias of. */
  function fluidBehind(token, trail = []) {
    const id = aliasOf(token.$value)
    const target = known.get(id)
    if (!target || trail.includes(id)) return undefined
    return target.$extensions?.[FLUID] ?? fluidBehind(target, [...trail, id])
  }

  /** The primitive that holds a value: one in `group`, or in any with `anywhere`. */
  function primitiveHolding($type, value, group, anywhere) {
    const holding = [...known.values()].filter(
      ({ id, tier, $value }) =>
        tier === "primitive" &&
        typeIn(known, id) === $type &&
        sameValue($type, literalAt($value, base), value),
    )
    return (
      holding.find(({ id }) => groupOf(id) === group) ??
      (anywhere ? holding[0] : undefined)
    )?.id
  }

  // -------------------------------------------------------------------------
  // one Figma value
  // -------------------------------------------------------------------------
  // Figma holds a color's opacity out of 100, the scale of its own field.
  function alphaOf(opacity, current) {
    if (opacity.alias) return aliasTo(opacity)
    if (typeof opacity.number !== "number")
      conflict("has an opacity that cannot be read")
    const amount = literalOf(opacity, "number", { percent: true })
    return sameValue("number", literalAt(current, base), amount)
      ? current
      : amount
  }

  /**
   * A ref as `{ value, alpha }` for a token, `token` being what `id` is today.
   * `follow` gives the plain ref at the end of an alias inside the snapshot,
   * `step` the ref one alias on.
   */
  function read(ref, { id, $type, tier, token, input, follow, step }) {
    const now = token && valueAt(token, input, order)
    const nowAlpha = token?.$extensions?.[ALPHA]
    let plain = ref
    let alpha
    if (ref.opacity) {
      const { opacity, ...color } = ref
      if (color.rgba && typeof opacity.number === "number") {
        const [r, g, b, a = 1] = color.rgba
        plain = { rgba: [r, g, b, (a * opacity.number) / 100] }
      } else {
        plain = color
        alpha = alphaOf(opacity, nowAlpha)
      }
    }
    // A name that points at another name for the same id is read as that one.
    for (let hops = 0; plain.alias && hops < 10; hops++) {
      if (aliasTo(plain) !== `{${id}}`) break
      plain = step?.(plain) ?? plain
    }
    // A primitive is written plain, even where Figma has one alias another.
    if (plain.alias && tier === "primitive" && aliasOf(now) === undefined)
      plain = follow(plain) ?? plain
    if (plain.alias) return { value: aliasTo(plain), alpha }

    const value = literalOf(plain, $type, { percent: isPercent(id) })
    if (value === undefined)
      conflict(
        Object.keys(plain).length
          ? `holds ${show(Object.values(plain)[0])}, which is not a ${$type}`
          : "holds a value that cannot be read",
      )
    if (now !== undefined) {
      const today = fade(literalAt(now, input), alphaAt(token, input))
      if (sameValue($type, today, value)) return { value: now, alpha: nowAlpha }
    }
    if (tier === "primitive")
      return { value: inFormOf(now, $type, value), alpha }

    const mustAlias = $type in ALIASED_TYPES
    const group = groupOf(aliasOf(now) ?? id)
    const held = primitiveHolding($type, value, group, mustAlias)
    if (held) return { value: `{${held}}`, alpha }
    if (value.alpha !== undefined && alpha === undefined) {
      const { alpha: amount, ...solid } = value
      const under = primitiveHolding($type, solid, group, true)
      if (under) return { value: `{${under}}`, alpha: amount }
    }
    if (mustAlias)
      conflict(`holds ${show(value)}, and no primitive is that value`)
    return { value, alpha }
  }

  // -------------------------------------------------------------------------
  // proposals
  // -------------------------------------------------------------------------
  function propose(id, tier, $type, $value, $extensions) {
    const token = tokens.get(id)
    const next = { id, tier, $type, $value, $extensions }
    if (
      token &&
      same(token.$value, $value) &&
      same(token.$extensions ?? {}, $extensions)
    )
      return
    const motion = config.reducedMotion && motionOf(source.get(id))
    if (motion && ("mode" in $extensions || FLUID in $extensions))
      conflict(
        "has more than one value, and a value for reduced motion in code; a token has one or the other",
      )
    const kept = motion
      ? { ...next, $extensions: withExtension($extensions, "mode", motion) }
      : next
    const file = token?.file ?? fileFor(tokens, id, tier)
    if (!file)
      conflict(`is new, and no ${tier} file holds the group "${groupOf(id)}"`)
    proposals.set(id, {
      id,
      kind: token ? "changed" : "added",
      tier,
      file,
      ...(token && { from: describe(source.get(id)) }),
      to: describe(kept),
      next: kept,
    })
    known.set(id, { ...next, file })
  }

  // Two names can be one token, a step and the size named after it. The second
  // is read as if it were alone, and has to come to what the first did.
  function readAgain(id, first, fn) {
    const proposal = proposals.get(id)
    const token = known.get(id)
    proposals.delete(id)
    try {
      fn(id)
      if (!same(proposals.get(id)?.next, proposal?.next))
        conflict(`is also the id of ${first} in Figma, which has another value`)
    } finally {
      proposals.delete(id)
      if (proposal) proposals.set(id, proposal)
      if (token) known.set(id, token)
      else known.delete(id)
    }
  }

  /** Runs `fn` for one Figma name, and records the conflict that ends it. */
  function attempt(name, idFor, fn) {
    let id
    try {
      id = idFor()
      if (id === null || (id && isIgnored(id))) return
      seen.add(id)
      const first = nameOf.get(id) ?? name
      nameOf.set(id, first)
      if (first === name) fn(id)
      else readAgain(id, first, fn)
    } catch (error) {
      if (!(error instanceof Conflict)) throw error
      const token = source.get(id)
      conflicts.push({
        id: id ?? name,
        problem: error.message,
        ...(token && { code: describe(token) }),
      })
    }
  }

  return {
    tokens,
    snapshot,
    settings,
    themes,
    order,
    base,
    isFixed,
    isIgnored,
    isUnitless,
    known,
    proposals,
    conflicts,
    seen,
    covered,
    namedId,
    variableId,
    aliasTo,
    alphaAt,
    literalAt,
    fluidBehind,
    primitiveHolding,
    read,
    propose,
    attempt,
  }
}
