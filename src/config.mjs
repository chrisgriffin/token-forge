// A project's one config file, checked and filled in with every default. The
// README lists the options; this is where each default lives.
import { existsSync } from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"

const CONFIG_FILE = "tokens.config.mjs"

export const DEFAULTS = {
  themes: {
    names: ["light", "dark"],
    default: "light",
    colorScheme: null,
    followSystem: false,
  },
  reducedMotion: false,
  fixedColors: [],
  breakpoints: null,
  fluid: null,
  rem: ["font-size", "spacing", "radius"],
  internal: ["font-size"],
  contrast: [],
  figma: null,
}

const FIGMA_DEFAULTS = {
  names: {},
  unitless: ["line-height", "opacity", "order", "z-index"],
  percent: ["opacity"],
  ignore: [],
}

/** The key in `$extensions.mode` that holds a value for reduced motion. */
export const REDUCED = "reduced"

export const ALIAS = /^\{([^{}]+)\}$/

const fail = message => {
  throw new Error(`token-forge config: ${message}`)
}
export const show = value => JSON.stringify(value) ?? String(value)
export const isObject = v =>
  v !== null && typeof v === "object" && !Array.isArray(v)
const isName = v => typeof v === "string" && /^[a-z0-9][a-z0-9-]*$/.test(v)

function noUnknownKeys(where, value, known) {
  for (const key of Object.keys(value))
    if (!known.includes(key))
      fail(
        `${where} has no option "${key}"; it takes ${known.map(k => `"${k}"`).join(", ")}`,
      )
}

function stringList(where, value) {
  if (!Array.isArray(value) || value.some(v => typeof v !== "string" || !v))
    fail(`${where} must be a list of token ids, got ${show(value)}`)
}

function nameList(where, value) {
  if (!Array.isArray(value) || !value.length || !value.every(isName))
    fail(`${where} must be a list of kebab-case names, got ${show(value)}`)
  if (new Set(value).size !== value.length)
    fail(`${where} names one twice: ${show(value)}`)
}

function trueOrFalse(where, value) {
  if (typeof value !== "boolean")
    fail(`${where} must be true or false, got ${show(value)}`)
}

/** The theme for a machine set the other way from the default theme. */
export const systemTheme = ({ names, default: base, colorScheme }) =>
  names.find(name => colorScheme[name] !== colorScheme[base])

function checkColorScheme(colorScheme, names) {
  if (colorScheme === null) return
  const where = '"themes.colorScheme"'
  if (!isObject(colorScheme))
    fail(`${where} must be an object, got ${show(colorScheme)}`)
  noUnknownKeys(where, colorScheme, names)
  for (const name of names)
    if (!["light", "dark"].includes(colorScheme[name]))
      fail(
        `${where} gives ${name} the scheme ${show(colorScheme[name])}; it is "light" or "dark"`,
      )
}

function checkThemes(themes) {
  if (!isObject(themes)) fail(`"themes" must be an object, got ${show(themes)}`)
  noUnknownKeys('"themes"', themes, Object.keys(DEFAULTS.themes))
  const names = themes.names ?? DEFAULTS.themes.names
  nameList('"themes.names"', names)
  const base = themes.default ?? names[0]
  if (!names.includes(base))
    fail(
      `"themes.default" is ${show(base)}, which is not one of "themes.names" ${show(names)}`,
    )
  const colorScheme = themes.colorScheme ?? DEFAULTS.themes.colorScheme
  const followSystem = themes.followSystem ?? DEFAULTS.themes.followSystem
  checkColorScheme(colorScheme, names)
  trueOrFalse('"themes.followSystem"', followSystem)
  if (followSystem) {
    if (!colorScheme)
      fail(
        `"themes.followSystem" needs "themes.colorScheme", which says which themes are light and which are dark`,
      )
    if (!systemTheme({ names, default: base, colorScheme }))
      fail(
        `"themes.followSystem" needs a light theme and a dark one, and every theme in "themes.colorScheme" is ${colorScheme[base]}`,
      )
  }
  return { names, default: base, colorScheme, followSystem }
}

function checkBreakpoints(breakpoints) {
  if (breakpoints === null) return null
  if (!isObject(breakpoints))
    fail(`"breakpoints" must be an object, got ${show(breakpoints)}`)
  noUnknownKeys('"breakpoints"', breakpoints, ["from", "order"])
  const from = breakpoints.from ?? "breakpoint"
  if (typeof from !== "string" || !from)
    fail(`"breakpoints.from" must be a token group, got ${show(from)}`)
  if (breakpoints.order === undefined)
    fail(`"breakpoints.order" is missing: list the names, smallest first`)
  nameList('"breakpoints.order"', breakpoints.order)
  return { from, order: breakpoints.order }
}

function checkFluid(fluid) {
  if (fluid === null) return null
  if (!isObject(fluid)) fail(`"fluid" must be an object, got ${show(fluid)}`)
  noUnknownKeys('"fluid"', fluid, ["viewport"])
  const { viewport } = fluid
  const isWidth = v =>
    (typeof v === "number" && v > 0) || (typeof v === "string" && ALIAS.test(v))
  if (
    !Array.isArray(viewport) ||
    viewport.length !== 2 ||
    !viewport.every(isWidth)
  )
    fail(
      `"fluid.viewport" must be two widths, each a number of px or an alias like "{viewport.min}", got ${show(viewport)}`,
    )
  return { viewport }
}

function checkContrast(pairs) {
  if (!Array.isArray(pairs))
    fail(`"contrast" must be a list of pairs, got ${show(pairs)}`)
  for (const [i, pair] of pairs.entries()) {
    const where = `"contrast[${i}]"`
    if (!isObject(pair)) fail(`${where} must be an object, got ${show(pair)}`)
    noUnknownKeys(where, pair, ["foreground", "background", "largeText"])
    for (const side of ["foreground", "background"])
      if (typeof pair[side] !== "string")
        fail(`${where} needs a "${side}" token id, got ${show(pair[side])}`)
    if (pair.largeText !== undefined && typeof pair.largeText !== "boolean")
      fail(
        `${where} has a "largeText" that is not true or false: ${show(pair.largeText)}`,
      )
  }
}

function checkCollection(where, collection, { themes, breakpoints }) {
  if (!isObject(collection))
    fail(`${where} must be an object, got ${show(collection)}`)
  noUnknownKeys(where, collection, [
    "tier",
    "group",
    "axis",
    "mode",
    "fluid",
    "single",
  ])
  const { tier = "semantics", group, axis, mode } = collection
  if (!["primitives", "semantics"].includes(tier))
    fail(
      `${where} has the tier ${show(tier)}; it is "primitives" or "semantics"`,
    )
  for (const [key, value] of Object.entries({ group, mode }))
    if (value !== undefined && (typeof value !== "string" || !value))
      fail(`${where} has a "${key}" that is not a name: ${show(value)}`)
  if (![undefined, "theme", "breakpoint"].includes(axis))
    fail(`${where} has the axis ${show(axis)}; it is "theme" or "breakpoint"`)
  if (axis && tier === "primitives")
    fail(`${where} is primitives, which have one value; it takes no "axis"`)
  if (axis && mode !== undefined)
    fail(`${where} has an "axis", which reads every mode, and a "mode"`)
  if (axis === "breakpoint" && !breakpoints)
    fail(`${where} follows the breakpoints, and the config has none`)
  if (axis === "theme" && themes.names.length < 2)
    fail(`${where} follows the themes, and the config has one`)
  const { fluid = [], single = [] } = collection
  for (const [key, value] of Object.entries({ fluid, single })) {
    stringList(`${where} "${key}"`, value)
    if (value.length && axis !== "breakpoint")
      fail(`${where} has "${key}", which needs "axis": "breakpoint"`)
  }
  return { tier, group, axis, mode, fluid, single }
}

function checkFigma(figma, config) {
  if (figma === null) return null
  if (!isObject(figma)) fail(`"figma" must be an object, got ${show(figma)}`)
  noUnknownKeys('"figma"', figma, ["files", ...Object.keys(FIGMA_DEFAULTS)])
  const { files } = figma
  if (!isObject(files) || !Object.keys(files).length)
    fail(`"figma.files" must name at least one file, got ${show(files)}`)
  const checked = {}
  for (const [name, file] of Object.entries(files)) {
    const where = `"figma.files.${name}"`
    if (!isObject(file)) fail(`${where} must be an object, got ${show(file)}`)
    noUnknownKeys(where, file, ["key", "collections"])
    if (file.key !== undefined && (typeof file.key !== "string" || !file.key))
      fail(`${where} has a "key" that is not a file key: ${show(file.key)}`)
    if (!isObject(file.collections) || !Object.keys(file.collections).length)
      fail(
        `${where} must name its "collections", got ${show(file.collections)}`,
      )
    checked[name] = {
      key: file.key,
      collections: Object.fromEntries(
        Object.entries(file.collections).map(([collection, value]) => [
          collection,
          checkCollection(
            `"figma.files.${name}.collections.${collection}"`,
            value,
            config,
          ),
        ]),
      ),
    }
  }
  const { names, ...lists } = Object.fromEntries(
    Object.entries(FIGMA_DEFAULTS).map(([key, value]) => [
      key,
      figma[key] ?? value,
    ]),
  )
  for (const [key, value] of Object.entries(lists))
    stringList(`"figma.${key}"`, value)
  if (typeof names !== "function") {
    if (!isObject(names))
      fail(`"figma.names" must be an object or a function, got ${show(names)}`)
    for (const [name, id] of Object.entries(names))
      if (id !== null && (typeof id !== "string" || !id))
        fail(
          `"figma.names" gives ${name} the id ${show(id)}; it takes a token id, or null for none`,
        )
  }
  return { files: checked, names, ...lists }
}

/**
 * A config with every option checked and every default filled in. Passing the
 * result in again returns the same options.
 */
export function defineConfig(input) {
  if (!isObject(input)) fail(`expected an object, got ${show(input)}`)
  noUnknownKeys("the config", input, ["prefix", ...Object.keys(DEFAULTS)])
  if (input.prefix === undefined)
    fail(`"prefix" is missing: it starts every custom property, like "ds"`)
  if (
    typeof input.prefix !== "string" ||
    !/^[a-z][a-z0-9-]*$/.test(input.prefix)
  )
    fail(`"prefix" must be kebab-case, got ${show(input.prefix)}`)

  const given = Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined),
  )
  const config = { ...DEFAULTS, ...given }
  for (const option of ["fixedColors", "rem", "internal"])
    stringList(`"${option}"`, config[option])
  checkContrast(config.contrast)
  const themes = checkThemes(config.themes)
  const breakpoints = checkBreakpoints(config.breakpoints)
  const both = breakpoints?.order.find(name => themes.names.includes(name))
  if (both) fail(`"${both}" is both a theme and a breakpoint`)
  trueOrFalse('"reducedMotion"', config.reducedMotion)
  if (
    config.reducedMotion &&
    [...themes.names, ...(breakpoints?.order ?? [])].includes(REDUCED)
  )
    fail(
      `"${REDUCED}" is a theme or a breakpoint, and "reducedMotion" reads it as the value for reduced motion; rename it`,
    )
  return {
    ...config,
    themes,
    breakpoints,
    fluid: checkFluid(config.fluid),
    figma: checkFigma(config.figma, { themes, breakpoints }),
  }
}

/** The config in a project's `tokens.config.mjs`. */
export async function loadConfig(root) {
  const file = path.join(root, CONFIG_FILE)
  if (!existsSync(file))
    throw new Error(`token-forge: no ${CONFIG_FILE} in ${root}`)
  const { default: config } = await import(pathToFileURL(file).href)
  if (config === undefined)
    fail(`${CONFIG_FILE} has no default export; export defineConfig({ … })`)
  return defineConfig(config)
}
