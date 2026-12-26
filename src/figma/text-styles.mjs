// A snapshot's text styles, one typography token each.
import { FLUID } from "../resolve.mjs"
import { aliasOf, typeIn } from "../source.mjs"
import { conflict, groupOf, pathOf } from "./context.mjs"
import { pxOf, sameValue, show, weightOf } from "./values.mjs"

const TYPOGRAPHY = "typography"

export function syncTextStyles(context) {
  const {
    tokens,
    snapshot,
    base,
    known,
    covered,
    namedId,
    themes,
    order,
    variableId,
    aliasTo,
    literalAt,
    primitiveHolding,
    propose,
    attempt,
  } = context

  const inputs = themes.names.flatMap(theme =>
    (order.length ? order : [undefined]).map(breakpoint => ({
      theme,
      breakpoint,
    })),
  )

  function styleId(name) {
    const named = namedId(name)
    if (named !== undefined) return named
    const [group, ...rest] = pathOf(name)
    return [TYPOGRAPHY, group, ...(rest.length ? [rest.join("-")] : [])].join(
      ".",
    )
  }

  /** Whether a value is an alias of `alias`, with nothing added on the way. */
  function isAliasOf(value, alias) {
    for (let hops = 0; hops < 10 && aliasOf(value) !== undefined; hops++) {
      if (value === alias) return true
      const { $value, $extensions = {} } = known.get(aliasOf(value)) ?? {}
      if ("mode" in $extensions || FLUID in $extensions) return false
      value = $value
    }
    return false
  }

  // A style names a family; the token for it is the one it has, the one named
  // like the style, or the first that leads with the family.
  function familyFor(id, family, now) {
    if (sameValue("fontFamily", literalAt(now, base), [family])) return now
    const holding = [...known.values()].filter(
      ({ id: other, $value }) =>
        typeIn(known, other) === "fontFamily" &&
        sameValue("fontFamily", literalAt($value, base), [family]),
    )
    const semantic = holding.filter(({ tier }) => tier === "semantic")
    const role = id.split(".")[1]
    const found =
      semantic.find(({ id: other }) => other.endsWith(`.${role}`)) ??
      semantic[0] ??
      holding[0]
    return found
      ? `{${found.id}}`
      : conflict(`uses ${family}, and no font family token is that font`)
  }

  function syncTextStyle(id, style) {
    const token = tokens.get(id)
    if (token && typeIn(tokens, id) !== TYPOGRAPHY)
      conflict(`is a ${typeIn(tokens, id)} in code and a text style in Figma`)
    if (token && aliasOf(token.$value) !== undefined)
      conflict("is an alias in code and a text style of its own in Figma")
    const now = token?.$value ?? {}
    // The variable a property binds, as code has it. One the config leaves
    // out is no token, so what the style draws is read in its place.
    const bound = (property, part, ...types) => {
      const ref = style.bound?.[property]
      if (!ref?.alias || variableId(ref.alias, ref.collection) === null)
        return undefined
      const alias = aliasTo(ref)
      const $type = typeIn(known, aliasOf(alias))
      if ($type && !types.includes($type)) return undefined
      return isAliasOf(now[part], alias) ? now[part] : alias
    }
    const sizeNow = literalAt(now.fontSize, base)
    const size = { value: style.fontSizePx, unit: "px" }

    const fontFamily =
      bound("fontFamily", "fontFamily", "fontFamily") ??
      familyFor(id, style.fontFamily, now.fontFamily)

    const weight = weightOf(style.fontStyle)
    const weightNow = literalAt(now.fontWeight, base)
    // Figma draws one weight and can be bound to another, in a font that has
    // no such style. Which of the two is meant is not the sync's to say.
    const boundWeight = property => {
      const alias = bound(property, "fontWeight", "fontWeight", "number")
      if (alias === undefined || weight === undefined) return alias
      const held = inputs.map(input => literalAt(alias, input))
      if (typeof held[0] === "number" && !held.includes(weight))
        conflict(
          `is drawn in ${style.fontStyle}, and its weight variable is ${alias}, ${held[0]}`,
        )
      return alias
    }
    const readWeight = () => {
      if (weight === undefined)
        conflict(`has the font style "${style.fontStyle}", which has no weight`)
      if (weight === weightNow) return now.fontWeight
      const group = aliasOf(now.fontWeight) && groupOf(aliasOf(now.fontWeight))
      const held =
        group &&
        [...known.values()].find(
          other =>
            groupOf(other.id) === group &&
            literalAt(other.$value, base) === weight,
        )
      return held ? `{${held.id}}` : weight
    }

    const readSize = () => {
      if (sameValue("dimension", sizeNow, size)) return now.fontSize
      if (known.get(aliasOf(now.fontSize))?.$extensions?.[FLUID])
        conflict(
          `is ${show(size)} with no variable, and code has a fluid size; bind the style to the size's variable`,
        )
      const held = primitiveHolding(
        "dimension",
        size,
        groupOf(aliasOf(now.fontSize) ?? "font-size"),
      )
      return held ? `{${held}}` : size
    }

    const readLineHeight = () => {
      if (style.lineHeight === undefined)
        return now.lineHeight ?? conflict("has an automatic line height")
      return sameValue(
        "number",
        literalAt(now.lineHeight, base),
        style.lineHeight,
      )
        ? now.lineHeight
        : style.lineHeight
    }

    const readSpacing = () => {
      const spacing = literalAt(now.letterSpacing, base)
      const em =
        spacing?.unit === "em"
          ? spacing.value
          : pxOf(spacing) / style.fontSizePx
      return Math.abs(em - style.letterSpacingEm) <= 0.001
        ? now.letterSpacing
        : { value: style.letterSpacingEm, unit: "em" }
    }

    propose(
      id,
      "semantic",
      TYPOGRAPHY,
      {
        ...now,
        fontFamily,
        fontSize: bound("fontSize", "fontSize", "dimension") ?? readSize(),
        fontWeight:
          boundWeight("fontWeight") ?? boundWeight("fontStyle") ?? readWeight(),
        letterSpacing:
          bound("letterSpacing", "letterSpacing", "dimension") ?? readSpacing(),
        lineHeight:
          bound("lineHeight", "lineHeight", "number") ?? readLineHeight(),
      },
      token?.$extensions ?? {},
    )
  }

  for (const style of snapshot.textStyles) {
    covered.add(`semantic ${TYPOGRAPHY}`)
    attempt(
      style.name,
      () => styleId(style.name),
      id => syncTextStyle(id, style),
    )
  }
}
