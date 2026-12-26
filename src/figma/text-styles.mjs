// A snapshot's text styles, one typography token each.
import { FLUID } from "../resolve.mjs"
import { aliasOf, typeIn } from "../source.mjs"
import { conflict, groupOf, pathOf } from "./context.mjs"
import { pxOf, sameValue, show, weightOf } from "./values.mjs"

const TYPOGRAPHY = "typography"

/** "Heading Alt" and "headingAlt" are both heading-alt. */
const kebab = text =>
  text
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()

export function syncTextStyles(context) {
  const {
    tokens,
    snapshot,
    base,
    known,
    covered,
    namedId,
    aliasTo,
    literalAt,
    primitiveHolding,
    propose,
    attempt,
  } = context

  function styleId(name) {
    const named = namedId(name)
    if (named !== undefined) return named
    const [group, ...rest] = pathOf(name).map(kebab)
    return [TYPOGRAPHY, group, ...(rest.length ? [rest.join("-")] : [])].join(
      ".",
    )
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
    const bound = (property, ...types) => {
      const ref = style.bound?.[property]
      if (!ref?.alias) return undefined
      const alias = aliasTo(ref)
      const $type = typeIn(known, aliasOf(alias))
      return !$type || types.includes($type) ? alias : undefined
    }
    const sizeNow = literalAt(now.fontSize, base)
    const size = { value: style.fontSizePx, unit: "px" }

    const fontFamily =
      bound("fontFamily", "fontFamily") ??
      familyFor(id, style.fontFamily, now.fontFamily)

    const weight = weightOf(style.fontStyle)
    const weightNow = literalAt(now.fontWeight, base)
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
        fontSize: bound("fontSize", "dimension") ?? readSize(),
        fontWeight:
          bound("fontWeight", "fontWeight", "number") ??
          bound("fontStyle", "fontWeight", "number") ??
          readWeight(),
        letterSpacing: bound("letterSpacing", "dimension") ?? readSpacing(),
        lineHeight: bound("lineHeight", "number") ?? readLineHeight(),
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
