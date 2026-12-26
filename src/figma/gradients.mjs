// A snapshot's gradient paint styles, one gradient token each.
import { GRADIENT } from "../resolve.mjs"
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
    variableId,
    aliasTo,
    alphaAt,
    literalAt,
    primitiveHolding,
    propose,
    attempt,
  } = context

  // One paint style per theme, `<name>/<theme>`, is one token.
  function gradientsById() {
    const byId = new Map()
    for (const style of snapshot.gradients) {
      const parts = style.name.split("/")
      const theme = themes.names.includes(parts.at(-1)) ? parts.at(-1) : null
      const name = theme ? parts.slice(0, -1).join("/") : style.name
      attempt(
        name,
        () => variableId(name),
        id => {
          const found = byId.get(id) ?? { name, styles: new Map() }
          byId.set(id, found)
          found.styles.set(theme, style)
        },
      )
    }
    return byId
  }

  // Figma draws a token's alpha into the color, or leaves it out.
  function sameStop(now, alpha, rgba) {
    if (!Array.isArray(now?.components)) return false
    const solid = sameValue(
      "color",
      { ...now, alpha: 1 },
      literalOf({ rgba: rgba.slice(0, 3) }, "color"),
    )
    const whole = now.alpha ?? 1
    return (
      solid &&
      [1, whole, whole * alpha].some(a => Math.abs(a - rgba[3]) <= 0.005)
    )
  }

  function stopsOf(style, token, input) {
    const now = token && valueAt(token, input, order)
    const stopsNow = literalAt(now, input)
    const alpha = token ? alphaAt(token, input) : 1
    const stops = style.stops.map(({ position, rgba, ...ref }, i) => {
      const old = Array.isArray(stopsNow) ? stopsNow[i] : undefined
      const place =
        old && Math.abs(old.position - position) <= 0.001
          ? old.position
          : position
      if (ref.alias) return { color: aliasTo(ref), position: place }
      if (old && sameStop(literalAt(old.color, input), alpha, rgba))
        return { color: old.color, position: place }
      const color = literalOf({ rgba }, "color")
      const held = primitiveHolding("color", color, "color", true)
      if (!held && aliasOf(old?.color) !== undefined)
        conflict(
          `has ${show(color)} at stop ${i + 1}, where code has ${old.color}, and no primitive is that value`,
        )
      return { color: held ? `{${held}}` : color, position: place }
    })
    return aliasOf(now) !== undefined && same(stops, stopsNow) ? now : stops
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

    if (styles.has(null))
      return propose(
        id,
        "semantic",
        "gradient",
        stopsOf(styles.get(null), token, base),
        withExtension(extensions, "mode"),
      )
    const values = themes.names.map(theme => {
      const input = { ...base, theme }
      if (styles.has(theme)) return stopsOf(styles.get(theme), token, input)
      return token
        ? valueAt(token, input, order)
        : conflict(`has no style for the theme "${theme}"`)
    })
    propose(
      id,
      "semantic",
      "gradient",
      values[themes.names.indexOf(themes.default)],
      allSame(values) && !old.mode
        ? extensions
        : withExtension(extensions, "mode", zip(themes.names, values)),
    )
  }

  for (const [id, found] of gradientsById())
    attempt(
      found.name,
      () => id,
      () => syncGradient(id, found),
    )
}
