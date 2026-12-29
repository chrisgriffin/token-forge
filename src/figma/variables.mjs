// The variables of a snapshot's collections, one token each.
import { REDUCED } from "../config.mjs"
import { matcher } from "../match.mjs"
import { ALPHA, FLUID } from "../resolve.mjs"
import { aliasOf, typeIn, valueAt } from "../source.mjs"
import {
  conflict,
  groupOf,
  allSame,
  same,
  withExtension,
  zip,
} from "./context.mjs"
import { fitsType, typeFor } from "./values.mjs"

const TIER = { primitives: "primitive", semantics: "semantic" }

export function syncVariables(context) {
  const {
    tokens,
    snapshot,
    settings,
    themes,
    order,
    base,
    isFixed,
    isUnitless,
    known,
    conflicts,
    covered,
    variableId,
    aliasTo,
    fluidBehind,
    read,
    propose,
    attempt,
  } = context

  function typeOfNew(id, tier, variable) {
    const target = Object.values(variable.values).find(ref => ref.alias)
    const pointed = target && typeIn(known, aliasOf(aliasTo(target)))
    if (pointed) return pointed
    const parent = id.slice(0, id.lastIndexOf(".") + 1)
    const sibling = [...tokens.values()].find(
      token => token.tier === tier && parent && token.id.startsWith(parent),
    )
    const $type = sibling && typeIn(tokens, sibling.id)
    return $type && fitsType(variable.type, $type)
      ? $type
      : typeFor(variable.type, id, isUnitless)
  }

  function syncVariable(id, variable, collection, entry) {
    const tier = TIER[entry.tier]
    const token = tokens.get(id)
    if (token && token.tier !== tier)
      conflict(`is a ${token.tier} token in code and a ${tier} one in Figma`)
    const $type = token ? typeIn(tokens, id) : typeOfNew(id, tier, variable)
    if (!fitsType(variable.type, $type))
      conflict(`is a ${$type} in code and a ${variable.type} in Figma`)

    const byName = new Map(collection.variables.map(v => [v.name, v]))
    const readMode = (mode, input, current = token) => {
      const step = ref => byName.get(ref.alias)?.values[mode]
      const follow = (ref, depth = 0) => {
        const next = step(ref)
        return next?.alias && depth < 10 ? follow(next, depth + 1) : next
      }
      return read(variable.values[mode] ?? {}, {
        id,
        $type,
        tier,
        token: current,
        input,
        follow,
        step,
      })
    }
    /** The one alpha of every mode, since a token has one. */
    const oneAlpha = results => {
      if (!allSame(results.map(({ alpha }) => alpha ?? null)))
        conflict(
          "has a different opacity per mode; a token has one, so give it an opacity variable with a value per mode",
        )
      return results[0].alpha
    }
    const old = token?.$extensions ?? {}
    const finish = ($value, { mode, alpha, fluid }) => {
      let next = withExtension(old, "mode", mode)
      next = withExtension(next, FLUID, fluid)
      next = withExtension(next, ALPHA, alpha)
      propose(id, tier, $type, $value, next)
    }
    // One Figma value, read at `input`: it takes the place of what the token
    // has there, and the token's other modes and its fluid start stay.
    const finishOne = ({ value, alpha }, input) => {
      const modes = old.mode ?? {}
      const key = [
        input.theme,
        ...order.slice(0, order.indexOf(input.breakpoint) + 1).reverse(),
      ].find(name => Object.hasOwn(modes, name))
      if (key) {
        const mode = { ...modes, [key]: value }
        const $value = valueAt({ ...token, $extensions: { mode } }, base, order)
        return finish($value, { alpha, mode, fluid: old[FLUID] })
      }
      const min = old[FLUID]?.min
      const fluid =
        old[FLUID] && !same(min, value) ? { min, max: value } : undefined
      return finish(value, { alpha, mode: old.mode, fluid })
    }

    // Figma has no reduced motion, so a value for it stays. A token that has
    // one has no room for a value per theme or breakpoint.
    const isReduced =
      Object.hasOwn(old.mode ?? {}, REDUCED) &&
      ![...themes.names, ...order].includes(REDUCED)
    const finishReduced = (results, alpha) => {
      if (!allSame(results.map(({ value }) => value)))
        conflict(
          "has more than one value, and a value for reduced motion in code; a token has one or the other",
        )
      return finish(results[0].value, { alpha, mode: old.mode })
    }

    if (!entry.axis) {
      const mode = entry.mode ?? collection.modes[0]
      if (!collection.modes.includes(mode))
        conflict(`has no mode "${mode}", which the config reads`)
      return finishOne(readMode(mode, base), base)
    }

    if (entry.axis === "theme") {
      const results = themes.names.map(theme => {
        const input = { ...base, theme }
        if (collection.modes.includes(theme)) return readMode(theme, input)
        if (!token) conflict(`has no value for the theme "${theme}"`)
        return { value: valueAt(token, input, order), alpha: old[ALPHA] }
      })
      const alpha = oneAlpha(results)
      if (isReduced) return finishReduced(results, alpha)
      const values = results.map(({ value }) => value)
      const $value = values[themes.names.indexOf(themes.default)]
      const isPlain = token ? !old.mode : $type !== "color" || isFixed(id)
      if (isPlain && allSame(values)) return finish($value, { alpha })
      return finish($value, {
        alpha,
        mode: { ...old.mode, ...zip(themes.names, values) },
      })
    }

    const present = order.filter(name => collection.modes.includes(name))
    if (present[0] !== order[0])
      conflict(`has no value for the smallest breakpoint, "${order[0]}"`)
    const isSingle = matcher(entry.single)(id)
    const isFluid =
      !isSingle && (matcher(entry.fluid)(id) || old[FLUID] !== undefined)
    if (isSingle) {
      const last = { ...base, breakpoint: present.at(-1) }
      return finishOne(readMode(present.at(-1), last), last)
    }
    const readAll = () =>
      present.map(breakpoint => readMode(breakpoint, { ...base, breakpoint }))
    if (isReduced) {
      const results = readAll()
      return finishReduced(results, oneAlpha(results))
    }
    if (isFluid) {
      const behind = token && !old[FLUID] ? fluidBehind(token) : undefined
      const ends = old[FLUID] ?? behind
      const end = (mode, $value) =>
        readMode(mode, base, token && { ...token, $value }).value
      const min = end(present[0], ends?.min ?? token?.$value)
      const max = end(present.at(-1), ends?.max ?? token?.$value)
      if (same(behind, { min, max })) return
      return finish(max, { fluid: same(min, max) ? undefined : { min, max } })
    }
    const results = readAll()
    const alpha = oneAlpha(results)
    const values = results.map(({ value }) => value)
    const holds = (name, i) =>
      same(
        valueAt(token, { ...base, breakpoint: name }, order),
        values[present.indexOf(name)] ?? values[i],
      )
    if (token && present.every(holds))
      return finish(token.$value, { alpha, mode: old.mode })
    // A breakpoint Figma does not have keeps the value the token gives it.
    const mode = { ...old.mode, ...zip(present, values) }
    if (allSame(Object.values(mode))) return finish(values[0], { alpha })
    return finish(values[0], { alpha, mode })
  }

  function syncCollection(collection) {
    const entry = settings.collections[collection.name]
    if (!entry) {
      conflicts.push({
        id: collection.name,
        problem: `is a collection the config's "figma.files.${snapshot.file}" does not name`,
      })
      return
    }
    const names = { theme: themes.names, breakpoint: order }[entry.axis]
    for (const mode of collection.modes)
      if (names && !names.includes(mode))
        conflicts.push({
          id: `${collection.name} (${mode})`,
          problem: `is a mode that is not a ${entry.axis} in the config`,
        })
    for (const variable of collection.variables)
      attempt(
        variable.name,
        () => variableId(variable.name, collection.name),
        id => {
          covered.add(`${TIER[entry.tier]} ${groupOf(id)}`)
          syncVariable(id, variable, collection, entry)
        },
      )
  }

  for (const collection of snapshot.collections) syncCollection(collection)
}
