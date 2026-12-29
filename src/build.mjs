// The build: the source as a resolver document, through Terrazzo, to CSS.
//
//   :root                       every shipped token, in the default theme and
//                               at the smallest breakpoint
//   @media (prefers-color-scheme: …)
//                               the theme for a machine set the other way
//                               from the default theme
//   [data-theme="<theme>"]      the tokens that follow the theme, one block per
//                               theme, the default one too, so any part of a
//                               page can switch to any theme
//   @media (min-width: …)       the tokens that follow the breakpoint
//   @media (prefers-reduced-motion: reduce)
//                               the tokens with a value for reduced motion
//
// The machine's theme comes before the [data-theme] blocks: an attribute
// weighs what `:root` does, so the later block wins, and a page that names its
// theme keeps it. With color schemes in the config, `:root` and every theme's
// block set `color-scheme` too.
//
// A token that is one alias of a shipped token is written as a `var()` of it.
// Every other value is written out, so nothing in the CSS names a token that
// is not in it.
import path from "node:path"
import { pathToFileURL } from "node:url"

import {
  build as terrazzoBuild,
  defineConfig as terrazzoConfig,
  lintRunner,
  Logger,
  parse,
} from "@terrazzo/parser"
import css from "@terrazzo/plugin-css"
import { generateShorthand, transformCSSValue } from "@terrazzo/token-tools/css"

import { checkSource, lintRules, nameContrastPairs } from "./checks.mjs"
import { otherScheme } from "./config.mjs"
import { matcher } from "./match.mjs"
import { openProject } from "./project.mjs"
import { clampText, createModel, sizeText } from "./resolve.mjs"
import { fail, SOURCE_DIR } from "./source.mjs"

export const CSS_FILE = "tokens/css/tokens.css"

const isPx = token => token.$type === "dimension" && token.$value?.unit === "px"

const eachPart = (value, fn) =>
  typeof value === "string"
    ? fn(value)
    : Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fn(v)]))

function gradientText({ kind, angle }, stops) {
  if (kind === "radial") return `radial-gradient(${stops})`
  if (kind === "conic")
    return `conic-gradient(${angle === undefined ? "" : `from ${angle}deg, `}${stops})`
  return `linear-gradient(${angle === undefined ? "" : `${angle}deg, `}${stops})`
}

/**
 * A token's CSS value: text, or an object of parts for a text style. With
 * `isShipped`, an alias of a shipped token is its `var()`; without, every
 * value is written out.
 */
function cssValue(
  model,
  token,
  options,
  isShipped = () => false,
  fromRem = false,
) {
  const { tokensSet, permutation } = options
  const { fluid, gradient } = model.flat(permutation).get(token.id)
  const rem = fromRem || model.isRem(token.id)
  if (fluid) return clampText({ ...fluid, rem: fluid.rem || rem })
  const target = tokensSet[token.aliasChain?.[0]]
  if (target)
    return isShipped(target.id)
      ? transformCSSValue(token, options)
      : cssValue(model, target, options, isShipped, rem)
  if (isPx(token)) return sizeText(token.$value.value, rem)
  const value = transformCSSValue(token, {
    ...options,
    transformAlias: part => cssValue(model, part, options),
  })
  return gradient ? eachPart(value, v => gradientText(gradient, v)) : value
}

// Two ids can make one property (`a.b-c` and `a-b.c`), and Terrazzo keeps the
// first. Collects every property a token writes and stops at the second owner.
function ownProperties() {
  const owner = new Map()
  return (id, name, value) => {
    const names =
      typeof value === "string"
        ? [name]
        : [name, ...Object.keys(value).map(part => `${name}-${part}`)]
    for (const property of names) {
      const other = owner.get(property) ?? id
      if (other !== id)
        fail(`${other} and ${id} are both ${property}; rename one`)
      owner.set(property, id)
    }
  }
}

// A `string` token is written as it stands, so it can still name a property.
function checkReferences(contents, prefix) {
  const declared = new Set(
    [...contents.matchAll(/^\s*(--[\w-]+):/gm)].map(([, name]) => name),
  )
  const code = contents.replace(/\/\*[\s\S]*?\*\//g, "")
  for (const [, name] of code.matchAll(/var\(\s*(--[\w-]+)/g))
    if (name.startsWith(`--${prefix}-`) && !declared.has(name))
      fail(`the CSS reads var(${name}), and no shipped token is ${name}`)
}

// Terrazzo lints one value per token, so each theme and breakpoint is a run.
// Contrast runs apart, because its message has to name the theme.
async function lint(resolve, { inputs, config }, sources, terrazzo, logger) {
  const errors = new Set()
  const run = async (input, wanted, name = text => text) => {
    const rules = Object.fromEntries(
      Object.entries(terrazzo.lint.rules).filter(([id]) => wanted(id)),
    )
    try {
      await lintRunner({
        tokens: resolve(input),
        sources,
        config: { ...terrazzo, lint: { ...terrazzo.lint, rules } },
        logger,
      })
    } catch (error) {
      errors.add(name(error.message))
    }
  }
  const isContrast = id => id === "a11y/min-contrast"
  for (const input of [
    ...inputs.themes,
    ...inputs.breakpoints.slice(1),
    ...inputs.motion,
  ])
    await run(input, id => !isContrast(id))
  for (const input of inputs.themes)
    await run(input, isContrast, text =>
      nameContrastPairs(text, config, input.theme),
    )
  if (errors.size) throw new Error([...errors].join("\n\n"))
}

const only = (model, axis) =>
  [...model.tokens.keys()].filter(id => model.axis(id) === axis)

// Terrazzo writes `color-scheme` only with the selectors it has deprecated.
const withScheme = (scheme, text, indent) =>
  scheme ? `color-scheme: ${scheme};\n\n${indent}${text}` : text
const rule = (selector, scheme) => text =>
  `${selector} {\n  ${withScheme(scheme, text, "  ")}\n}`
const mediaRule = (query, scheme) => text =>
  `@media (${query}) {\n  :root {\n    ${withScheme(scheme, text, "    ")}\n  }\n}`

function permutations(model, isShipped) {
  const { inputs, widths, config } = model
  const { names, default: base, colorScheme, followSystem } = config.themes
  const following = axis => only(model, axis).filter(isShipped)
  const themed = following("theme")
  const responsive = following("breakpoint")
  const moving = following("motion")
  const schemeOf = theme => colorScheme?.[theme]
  const other = followSystem && otherScheme(schemeOf(base))
  const system = inputs.themes.find(({ theme }) => schemeOf(theme) === other)
  return [
    { input: inputs.base, prepare: rule(":root", schemeOf(base)) },
    ...(themed.length && followSystem
      ? [
          {
            input: system,
            include: themed,
            prepare: mediaRule(`prefers-color-scheme: ${other}`, other),
          },
        ]
      : []),
    ...(themed.length && names.length > 1
      ? inputs.themes.map(input => ({
          input,
          include: themed,
          prepare: rule(`[data-theme="${input.theme}"]`, schemeOf(input.theme)),
        }))
      : []),
    ...(responsive.length
      ? inputs.breakpoints.slice(1).map((input, i) => ({
          input,
          include: responsive,
          prepare: mediaRule(`min-width: ${widths[i + 1]}px`),
        }))
      : []),
    ...(moving.length
      ? inputs.motion.map(input => ({
          input,
          include: moving,
          prepare: mediaRule("prefers-reduced-motion: reduce"),
        }))
      : []),
  ]
}

/** Reads, checks and builds a project's tokens. */
export async function compile(options) {
  const { root, config, tokens: source, nameOf } = await openProject(options)
  const model = createModel(source, config)

  const isInternal = matcher(config.internal)
  const isShipped = id =>
    model.tokens.get(id).tier !== "primitive" && !isInternal(id)
  const own = ownProperties()

  const logger = new Logger({ level: "warn" })
  const rootURL = pathToFileURL(`${root}/`)
  const terrazzo = terrazzoConfig(
    {
      outDir: path.posix.dirname(CSS_FILE),
      lint: { rules: lintRules(config) },
      plugins: [
        css({
          filename: path.posix.basename(CSS_FILE),
          exclude: [...model.tokens.keys()].filter(id => !isShipped(id)),
          variableName: token => nameOf(token.id),
          permutations: permutations(model, isShipped),
          transform(token, transformOptions) {
            const value = cssValue(model, token, transformOptions, isShipped)
            own(token.id, nameOf(token.id), value)
            return value
          },
        }),
      ],
    },
    { cwd: rootURL, logger },
  )

  const { tokens, sources, resolver } = await parse(
    [
      {
        filename: new URL(`${SOURCE_DIR}/`, rootURL),
        src: JSON.stringify(model.document),
      },
    ],
    { config: terrazzo, logger, skipLint: true },
  )
  const resolve = input => resolver.apply(input)

  checkSource(
    model,
    model.inputs.themes.map(input => ({
      theme: input.theme,
      tokens: resolve(input),
    })),
  )
  await lint(resolve, model, sources, terrazzo, logger)

  const { outputFiles } = await terrazzoBuild(tokens, {
    resolver,
    sources,
    config: terrazzo,
    logger,
  })
  const contents = String(outputFiles[0].contents)
  checkReferences(contents, config.prefix)

  // A token's value under an input, written out in full, and a text style's
  // parts beside its shorthand.
  const written = (id, input) => {
    const tokensSet = resolve(input)
    const token = tokensSet[id]
    const value = cssValue(model, token, { tokensSet, permutation: input })
    if (typeof value === "string") return { value }
    const text = generateShorthand({
      token: { ...token, $value: value },
      localID: "--part",
    })
    return {
      value: (text ?? "").replace(
        /var\(--part-([\w-]+)\)/g,
        (_, part) => value[part],
      ),
      parts: value,
    }
  }
  return { model, css: contents, isShipped, nameOf, written }
}

/** The CSS a project's tokens build into. */
export async function buildCss(options) {
  return (await compile(options)).css
}
