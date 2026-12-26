// A project's one config file, checked and filled in with every default. The
// README lists the options; this is where each default lives.
import { existsSync } from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"

export const CONFIG_FILE = "tokens.config.mjs"

export const DEFAULTS = {
  themes: { names: ["light", "dark"], default: "light" },
  fixedColors: [],
  breakpoints: null,
  fluid: null,
  rem: ["font-size", "spacing", "radius"],
  internal: ["font-size"],
  contrast: [],
}

export const ALIAS = /^\{([^{}]+)\}$/

const fail = message => {
  throw new Error(`token-forge config: ${message}`)
}
const show = value => JSON.stringify(value) ?? String(value)
const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v)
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

function checkThemes(themes) {
  if (!isObject(themes)) fail(`"themes" must be an object, got ${show(themes)}`)
  noUnknownKeys('"themes"', themes, ["names", "default"])
  const names = themes.names ?? DEFAULTS.themes.names
  nameList('"themes.names"', names)
  const base = themes.default ?? names[0]
  if (!names.includes(base))
    fail(
      `"themes.default" is ${show(base)}, which is not one of "themes.names" ${show(names)}`,
    )
  return { names, default: base }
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
  return { ...config, themes, breakpoints, fluid: checkFluid(config.fluid) }
}

/** The config in a project's `tokens.config.mjs`. */
export async function loadConfig(cwd = process.cwd()) {
  const file = path.resolve(cwd, CONFIG_FILE)
  if (!existsSync(file))
    throw new Error(`token-forge: no ${CONFIG_FILE} in ${path.resolve(cwd)}`)
  const { default: config } = await import(pathToFileURL(file).href)
  if (config === undefined)
    fail(`${CONFIG_FILE} has no default export; export defineConfig({ … })`)
  return defineConfig(config)
}
