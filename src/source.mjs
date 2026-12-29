// The token files as one map of tokens. A tier is a folder under tokens/json/,
// never part of an id: `primitives/` holds raw values, `semantics/` what a
// project uses, and `components/`, which is optional, one file per component.
// Folders below a tier are free.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"

import { ALIAS, isObject, REDUCED } from "./config.mjs"

export const SOURCE_DIR = "tokens/json"

/** Each tier's folder and the name its tokens carry in the manifest. */
const TIERS = {
  primitives: "primitive",
  semantics: "semantic",
  components: "component",
}

/** Stops the build over the token files. */
export const fail = message => {
  throw new Error(`tokens: ${message}`)
}

// What a group may say about itself. Anything else that starts with `$` is a
// DTCG feature this loader does not read (`$extends`, `$root`, `$ref`), and a
// token lost quietly is worse than a build that stops.
const GROUP_KEYS = [
  "$schema",
  "$type",
  "$description",
  "$deprecated",
  "$extensions",
]

/** Every file in a tier, in path order. */
function tierFiles(dir, tier) {
  const root = path.join(dir, tier)
  if (!existsSync(root)) return []
  return readdirSync(root, { recursive: true })
    .filter(file => file.endsWith(".json"))
    .sort()
    .map(file => path.join(root, file))
}

/**
 * Each token in a tree, as `[id, token]`. A token takes its group's `$type`
 * when it has none, and one that holds another token throws.
 */
function tokenEntries(node, { file = "", type } = {}, trail = []) {
  const id = trail.join(".")
  const where = file && ` (${file})`
  if (!isObject(node))
    fail(`${id || "the file"} is not a token or a group of them${where}`)
  if ("$ref" in node) fail(`${id} uses $ref; use an alias like "{a.b}"${where}`)
  if ("$value" in node) {
    const inside = Object.keys(node).find(key => !key.startsWith("$"))
    if (inside)
      fail(
        `${id} is a token and holds another, "${inside}"; a token holds no other token${where}`,
      )
    const $type = node.$type ?? type
    return [[id, $type ? { ...node, $type } : node]]
  }
  const unread = Object.keys(node).find(
    key => key.startsWith("$") && !GROUP_KEYS.includes(key),
  )
  if (unread)
    fail(`${id || "the file"} uses ${unread}, which is not supported${where}`)
  return Object.entries(node)
    .filter(([key]) => !key.startsWith("$"))
    .flatMap(([key, child]) => {
      if (/[.{}]/.test(key))
        fail(`"${key}" in ${id || "the file"} holds a ".", "{" or "}"${where}`)
      return tokenEntries(child, { file, type: node.$type ?? type }, [
        ...trail,
        key,
      ])
    })
}

function readJSON(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"))
  } catch (error) {
    fail(`${file} is not valid JSON: ${error.message}`)
  }
}

/** Every alias in a value, at any depth, as token ids. */
export function aliasesIn(value) {
  if (typeof value === "string") {
    const target = ALIAS.exec(value)?.[1]
    return target ? [target] : []
  }
  if (value === null || typeof value !== "object") return []
  return Object.values(value).flatMap(aliasesIn)
}

/** The one token a value is an alias of, or undefined. */
export const aliasOf = value =>
  typeof value === "string" ? ALIAS.exec(value)?.[1] : undefined

/** Every value a token holds: its own and each one in `$extensions.mode`. */
export const valuesOf = token => [
  token.$value,
  ...Object.values(token.$extensions?.mode ?? {}),
]

/**
 * A token's value in a theme, at a breakpoint and under a `motion` of
 * "reduced". `order` is the breakpoints, smallest first: one with no value of
 * its own keeps the one before it.
 */
export function valueAt(token, { theme, breakpoint, motion }, order) {
  const mode = token.$extensions?.mode ?? {}
  if (motion === REDUCED && Object.hasOwn(mode, REDUCED)) return mode[REDUCED]
  if (Object.hasOwn(mode, theme)) return mode[theme]
  const name = order
    .slice(0, order.indexOf(breakpoint) + 1)
    .findLast(n => Object.hasOwn(mode, n))
  return name === undefined ? token.$value : mode[name]
}

/** A token's `$type`, or the one of the token it is an alias of. */
export function typeIn(tokens, id, seen = []) {
  const token = tokens.get(id)
  if (!token || token.$type || seen.includes(id)) return token?.$type
  return typeIn(tokens, aliasOf(token.$value), [...seen, id])
}

/**
 * Whether a token is a duration or a transition that takes as long as ever
 * under reduced motion: no value for it, on the token or on the duration it
 * reads.
 */
export function stillMoves(tokens, id) {
  if (!["duration", "transition"].includes(typeIn(tokens, id))) return false
  const seen = new Set()
  for (let next = id; tokens.has(next) && !seen.has(next);) {
    const { $value, $extensions } = tokens.get(next)
    if (Object.hasOwn($extensions?.mode ?? {}, REDUCED)) return false
    seen.add(next)
    next = aliasOf($value) ?? aliasOf($value?.duration)
  }
  return true
}

// `badge.json` holds `badge.…` and nothing else, so an id always says which
// component it belongs to.
function checkComponentFile(tree, file, groups) {
  const name = path.basename(file, ".json")
  for (const key of Object.keys(tree).filter(k => !k.startsWith("$")))
    if (key !== name)
      fail(
        `${file} holds "${key}"; a component file holds only ids that start with its component's name ("${name}.…")`,
      )
  if (name in tree && groups.has(name))
    fail(
      `${file} uses "${name}", a primitive or semantic group; a component token's id starts with its component's name, never a group of another tier`,
    )
}

function checkComponentToken(id, token, tokens) {
  const target = aliasOf(token.$value)
  if (!target)
    fail(
      `component token ${id} must be one alias of a semantic token, like "{color.fg.default}"; its $value is ${JSON.stringify(token.$value)}`,
    )
  if (tokens.get(target)?.tier !== "semantic")
    fail(
      `component token ${id} aliases {${target}}, which is not a semantic token; a component token aliases a semantic token, never a primitive or another component token`,
    )
  const own = Object.keys(token.$extensions ?? {}).find(
    key => key === "mode" || key.startsWith("token-forge."),
  )
  if (own)
    fail(
      `component token ${id} has $extensions.${own}; a component token has no modes or values of its own, it follows {${target}}`,
    )
}

/**
 * The token files under `dir`, checked and merged: every token by id,
 * primitives, then semantics, then components, in the order the files hold
 * them. Each carries its `id`, its `tier` and the `file` it came from.
 */
export function loadSource(dir) {
  const tokens = new Map()
  const groups = new Set()
  for (const [folder, tier] of Object.entries(TIERS)) {
    const files = tierFiles(dir, folder)
    if (!files.length && tier !== "component")
      fail(`no token files in ${path.join(dir, folder)}`)
    for (const full of files) {
      const file = path.relative(dir, full)
      const tree = readJSON(full)
      const entries = tokenEntries(tree, { file })
      if (tier === "component") checkComponentFile(tree, file, groups)
      for (const [id, token] of entries) {
        const other = tokens.get(id)
        if (other)
          fail(
            other.tier === tier
              ? `${id} is defined in two files, ${other.file} and ${file}`
              : `${id} is both a ${other.tier} and a ${tier} token, in ${other.file} and ${file}`,
          )
        tokens.set(id, { ...token, id, tier, file })
        if (tier !== "component") groups.add(id.split(".")[0])
      }
    }
  }
  for (const id of tokens.keys()) {
    const parts = id.split(".")
    for (let n = 1; n < parts.length; n++) {
      const above = parts.slice(0, n).join(".")
      if (tokens.has(above))
        fail(
          `${above} is a token and holds another, "${parts.slice(n).join(".")}", in ${tokens.get(above).file} and ${tokens.get(id).file}; a token holds no other token`,
        )
    }
  }
  for (const [id, token] of tokens)
    if (token.tier === "component") checkComponentToken(id, token, tokens)
  return tokens
}

/**
 * The file a new token belongs in: the one in its tier that already holds the
 * most of its groups. Undefined when none holds even the first.
 */
export function fileFor(tokens, id, tier) {
  const path = id.split(".")
  let best = { shared: 0 }
  for (const token of tokens.values()) {
    if (token.tier !== tier) continue
    const other = token.id.split(".")
    const apart = path.findIndex((key, i) => key !== other[i])
    const shared = apart < 0 ? path.length : apart
    if (shared > best.shared) best = { shared, file: token.file }
  }
  return best.file
}

/**
 * Writes tokens back to the files under `dir`, and returns the files that
 * changed. Each token has its `id` and `file`; one the file already holds
 * keeps everything but its value and extensions.
 */
export function writeTokens(dir, tokens) {
  const byFile = Map.groupBy(tokens, ({ file }) => file)
  const written = []
  for (const [file, changed] of byFile) {
    const full = path.join(dir, file)
    const tree = readJSON(full)
    const before = JSON.stringify(tree)
    for (const { id, $type, $value, $extensions } of changed) {
      const keys = id.split(".")
      const parent = keys.slice(0, -1).reduce((n, key) => (n[key] ??= {}), tree)
      const node = (parent[keys.at(-1)] ??= { $type })
      node.$value = $value
      if ($extensions && Object.keys($extensions).length)
        node.$extensions = $extensions
      else delete node.$extensions
    }
    if (JSON.stringify(tree) === before) continue
    writeFileSync(full, `${JSON.stringify(tree, null, 2)}\n`)
    written.push(file)
  }
  return written
}
