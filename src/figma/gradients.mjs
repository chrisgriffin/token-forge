// A snapshot's gradient paint styles, one gradient token each.
import { ALPHA, GRADIENT } from "../resolve.mjs"
import { aliasOf, typeIn, valueAt } from "../source.mjs"
import { conflict, allSame, same, withExtension, zip } from "./context.mjs"
import { literalOf, sameValue, show } from "./values.mjs"

export function syncGradients(context) {
  const {
    tokens,
    snapshot,
    themes,
    order,
    base,
    known,
    variableId,
    aliasTo,
    alphaAt,
    literalAt,
    primitiveHolding,
    propose,
    attempt,
  } = context

  // One paint style per theme, `<name>/<theme>`, is one token. Each name is
  // read on its own, so a second name for an id is held to the first's value.
  function gradientsByName() {
    const byName = new Map()
    for (const style of snapshot.gradients) {
      const parts = style.name.split("/")
      const theme = themes.names.includes(parts.at(-1)) ? parts.at(-1) : null
      const name = theme ? parts.slice(0, -1).join("/") : style.name
      const styles = byName.get(name) ?? new Map()
      byName.set(name, styles.set(theme, style))
    }
    return byName
  }

  const near = (a, b) => Math.abs(a - b) <= 0.005

  /** The alpha of a gradient, times that of each gradient it is an alias of. */
  function fadeAt(token, input) {
    let fade = 1
    const seen = []
    for (let at = token; at && !seen.includes(at);) {
      seen.push(at)
      fade *= alphaAt(at, input)
      at = known.get(aliasOf(valueAt(at, input, order)))
    }
    return fade
  }

  /** Whether a code color, `fade` see-through, is what Figma draws. */
  function sameStop(color, fade, [r, g, b, a], input) {
    const now = literalAt(color, input)
    return (
      Array.isArray(now?.components) &&
      near((now.alpha ?? 1) * fade, a) &&
      sameValue(
        "color",
        { ...now, alpha: 1 },
        literalOf({ rgba: [r, g, b] }, "color"),
      )
    )
  }

  /** A style's stops and alpha: code's own when they draw the same. */
  function readStyle({ stops, opacity = 1 }, token, input) {
    const now = token && valueAt(token, input, order)
    const before = literalAt(now, input)
    const alphaNow = token?.$extensions?.[ALPHA]
    const fade = token ? fadeAt(token, input) : 1
    const oldAt = ({ position }, i) => {
      const old = Array.isArray(before) ? before[i] : undefined
      return old && Math.abs(old.position - position) <= 0.001 ? old : undefined
    }
    const drawn = ([r, g, b, a]) => [r, g, b, a * opacity]
    const isDrawn = (stop, i) => {
      const old = oldAt(stop, i)
      if (!old) return false
      return stop.alias
        ? old.color === aliasTo(stop) && near(fade, opacity)
        : sameStop(old.color, fade, drawn(stop.rgba), input)
    }
    if (before?.length === stops.length && stops.every(isDrawn))
      return { value: now, alpha: alphaNow }

    // Figma can hold a token's alpha on the paint, or in every stop.
    const own = token ? alphaAt(token, input) : 1
    const inStops =
      own < 1 &&
      stops.every(s => near(s.alias ? opacity : drawn(s.rgba)[3], own))
    // Or code holds the paint's opacity in its stop colors, as a stop Figma
    // left alone shows: every stop then takes it, and the alpha stays.
    const colored = ([r, g, b, a]) => [
      r,
      g,
      b,
      Math.min(1, (a * opacity) / own),
    ]
    const inColors =
      !inStops &&
      !near(own, opacity) &&
      stops.every(s => !s.alias && s.rgba[3] * opacity <= own + 0.005) &&
      stops.some((s, i) => {
        const old = oldAt(s, i)
        return old && sameStop(old.color, 1, colored(s.rgba), input)
      })
    const alpha =
      inStops || inColors || near(own, opacity)
        ? alphaNow
        : opacity < 1
          ? opacity
          : undefined
    const value = stops.map((stop, i) => {
      const position = oldAt(stop, i)?.position ?? stop.position
      if (stop.alias) return { color: aliasTo(stop), position }
      const rgba = inStops
        ? [...stop.rgba.slice(0, 3), 1]
        : inColors
          ? colored(stop.rgba)
          : stop.rgba
      const old = Array.isArray(before) ? before[i]?.color : undefined
      if (sameStop(old, 1, rgba, input)) return { color: old, position }
      const color = literalOf({ rgba }, "color")
      const held = primitiveHolding("color", color, "color", true)
      if (!held && aliasOf(old) !== undefined)
        conflict(
          `has ${show(color)} at stop ${i + 1}, where code has ${old}, and no primitive is that value`,
        )
      return { color: held ? `{${held}}` : color, position }
    })
    return { value, alpha }
  }

  function syncGradient(id, { styles }) {
    const token = tokens.get(id)
    if (token && typeIn(tokens, id) !== "gradient")
      conflict(`is a ${typeIn(tokens, id)} in code and a gradient in Figma`)
    const list = [...styles.values()]
    const { kind, angle } = list[0]
    if (!list.every(style => style.kind === kind && same(style.angle, angle)))
      conflict("has another kind or angle in each theme; a token has one")
    if (kind === "diamond")
      conflict("is a diamond gradient, which CSS does not have")
    if (styles.has(null) && styles.size > 1)
      conflict("has one style for every theme and one for a theme alone")

    const old = token?.$extensions ?? {}
    const turned = old[GRADIENT]
    const isAsDrawn =
      turned &&
      (turned.kind ?? "linear") === kind &&
      (angle === undefined ||
        Math.abs((turned.angle ?? (kind === "linear" ? 180 : 0)) - angle) <=
          0.5)
    // A token with no kind is only its stops, on purpose.
    const drawn =
      isAsDrawn || (token && !turned)
        ? turned
        : { kind, ...(angle !== undefined && { angle: Math.round(angle) }) }
    const extensions = withExtension(old, GRADIENT, drawn)

    const finish = (value, alpha, mode) =>
      propose(
        id,
        "semantic",
        "gradient",
        value,
        withExtension(withExtension(extensions, ALPHA, alpha), "mode", mode),
      )

    if (styles.has(null)) {
      const { value, alpha } = readStyle(styles.get(null), token, base)
      return finish(value, alpha)
    }
    const read = themes.names.map(theme => {
      const input = { ...base, theme }
      if (styles.has(theme)) return readStyle(styles.get(theme), token, input)
      return token
        ? { value: valueAt(token, input, order), alpha: old[ALPHA] }
        : conflict(`has no style for the theme "${theme}"`)
    })
    if (!allSame(read.map(({ alpha }) => alpha ?? null)))
      conflict("has a different opacity in each theme; a token has one")
    const values = read.map(({ value }) => value)
    finish(
      values[themes.names.indexOf(themes.default)],
      read[0].alpha,
      allSame(values) && !old.mode ? undefined : zip(themes.names, values),
    )
  }

  for (const [name, styles] of gradientsByName())
    attempt(
      name,
      () => variableId(name),
      id => syncGradient(id, { styles }),
    )
}
