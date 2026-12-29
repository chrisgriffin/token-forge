// Every token's final value, for docs pages and anything else that needs a
// literal. The values come from the build, so a page shows what ships.
import { compile } from "./build.mjs"
import { sizeText } from "./resolve.mjs"
import { aliasOf } from "./source.mjs"

/**
 * One entry per token, in the order the files hold them:
 *
 * - `name`: its custom property, or null for one that never ships
 * - `id`, `tier` ("primitive", "semantic" or "component") and `type`
 * - `value`: in the default theme, at the smallest breakpoint
 * - `parts`: a text style's own properties, by CSS name
 * - `themes`, `breakpoints`: its value in each, when it follows one
 * - `reduced`: its value under reduced motion, when it has one
 * - `fluid`: the smallest and largest size of a fluid one
 */
export async function buildManifest(options) {
  const { model, isShipped, nameOf, written } = await compile(options)
  const { inputs, flat } = model
  const perInput = (id, list, key) =>
    Object.fromEntries(
      list.map(input => [input[key], written(id, input).value]),
    )
  const base = flat(inputs.base)
  // In rem when any token on the way to it is, as the CSS writes it.
  const fluidOf = (id, rem = false) => {
    if (!base.has(id)) return undefined
    const { fluid, $value } = base.get(id)
    const isRem = rem || model.isRem(id)
    if (fluid) return { ...fluid, rem: fluid.rem || isRem }
    return fluidOf(aliasOf($value), isRem)
  }
  return [...model.tokens.values()].map(({ id, tier }) => {
    const fluid = fluidOf(id)
    const axis = model.axis(id)
    return {
      name: isShipped(id) ? nameOf(id) : null,
      id,
      tier,
      type: model.typeOf(id),
      ...written(id, inputs.base),
      ...(axis === "theme" && {
        themes: perInput(id, inputs.themes, "theme"),
      }),
      ...(axis === "breakpoint" && {
        breakpoints: perInput(id, inputs.breakpoints, "breakpoint"),
      }),
      ...(axis === "motion" && {
        reduced: written(id, inputs.motion[0]).value,
      }),
      ...(fluid && {
        fluid: {
          min: sizeText(fluid.min, fluid.rem),
          max: sizeText(fluid.max, fluid.rem),
        },
      }),
    }
  })
}
