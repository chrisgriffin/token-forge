// The half that runs in Node: what a snapshot of a Figma file would change in
// the token files. It works token by token. Each Figma value is first compared
// with what the token comes to today, so a token that already holds the value
// keeps the way it is written.
import path from "node:path"

import { REDUCED } from "../config.mjs"
import { openProject } from "../project.mjs"
import { ALPHA, FLUID } from "../resolve.mjs"
import { aliasesIn, SOURCE_DIR, stillMoves, writeTokens } from "../source.mjs"
import { createContext, groupOf, same, withExtension } from "./context.mjs"
import { syncGradients } from "./gradients.mjs"
import { syncTextStyles } from "./text-styles.mjs"
import { syncVariables } from "./variables.mjs"

// Takes out every proposal that would not build. Dropping one can leave
// another with an alias of nothing, so it goes round until none is dropped.
function dropBroken({ tokens, config }, { proposals, conflicts }) {
  function drop(id, problem) {
    const { from, to } = proposals.get(id)
    proposals.delete(id)
    conflicts.push({ id, problem, ...(from && { code: from }), figma: to })
  }

  for (let found = true; found;) {
    found = false
    const all = new Map(tokens)
    for (const [id, { next }] of proposals) all.set(id, next)
    const ids = new Set(all.keys())
    const groups = new Set(
      [...ids].flatMap(id =>
        id.split(".").map((_, i, keys) => keys.slice(0, i).join(".")),
      ),
    )
    for (const [id, { kind, tier, next }] of proposals) {
      const { mode, [ALPHA]: alpha, [FLUID]: fluid } = next.$extensions
      const missing = aliasesIn([next.$value, mode, alpha, fluid]).find(
        target => !ids.has(target),
      )
      const keys = id.split(".")
      const above = keys
        .map((_, i) => keys.slice(0, i).join("."))
        .find(group => ids.has(group))
      const problem = missing
        ? `points at {${missing}}, which is not a token`
        : kind === "added" && above
          ? `is under ${above}, which is a token`
          : kind === "added" && groups.has(id)
            ? "is a group of tokens in code"
            : config.reducedMotion && tier === "semantic" && stillMoves(all, id)
              ? `has no "${REDUCED}" value; give it one in code`
              : undefined
      if (!problem) continue
      drop(id, problem)
      found = true
      break
    }
  }
}

function comparePass(project, snapshot, current) {
  const context = createContext(project, snapshot, current)
  // In this order: a text style and a gradient can use a new variable.
  syncVariables(context)
  syncTextStyles(context)
  syncGradients(context)
  dropBroken(project, context)
  return context
}

const MAX_PASSES = 10

// Everything a snapshot would change, whichever side is newer. A token is
// compared by what its aliases come to, and those can change in the same
// snapshot, so it is compared again with the changes in until they settle.
function compare(project, snapshot) {
  const { tokens } = project
  let context = comparePass(project, snapshot)
  for (let pass = 1; pass < MAX_PASSES; pass++) {
    const before = context.proposals
    const changed = [...before].map(([id, { next, file }]) => [
      id,
      { ...next, file },
    ])
    context = comparePass(project, snapshot, new Map([...tokens, ...changed]))
    if (same(before, context.proposals)) break
  }
  const { proposals, conflicts, covered, seen, isIgnored } = context
  const codeOnly = [...tokens.values()]
    .filter(
      ({ id, tier }) =>
        covered.has(`${tier} ${groupOf(id)}`) &&
        !seen.has(id) &&
        !isIgnored(id),
    )
    .map(({ id }) => id)
  return { proposals: [...proposals.values()], conflicts, codeOnly }
}

// Which side moved last. With either time missing there is no telling, and a
// guess would let an old Figma value replace a newer one in code.
function directionOf(figmaTime, codeTime) {
  const figma = Date.parse(figmaTime)
  const code = Date.parse(codeTime)
  if (Number.isNaN(figma) || Number.isNaN(code)) return "unknown"
  if (figma === code) return "same"
  return figma > code ? "figma-newer" : "code-newer"
}

/**
 * What a snapshot would change in the token files. Writes nothing without
 * `write`, and holds every change back unless Figma is known to be the newer
 * side or `force` is set. The snapshot's own time is when it was taken, not
 * when the file last changed, so it never stands in for `figmaUpdatedAt`.
 */
export async function syncFigma({
  cwd,
  config,
  snapshot,
  figmaUpdatedAt,
  codeUpdatedAt,
  force = false,
  write = false,
}) {
  const project = await openProject({ cwd, config })
  if (!project.config.figma)
    throw new Error('token-forge: the config has no "figma" option')
  const { files } = project.config.figma
  if (!Object.hasOwn(files, snapshot.file))
    throw new Error(
      `token-forge: the snapshot is of "${snapshot.file}", which is not in the config's "figma.files" (${Object.keys(files).join(", ")})`,
    )

  const { proposals, conflicts, codeOnly } = compare(project, snapshot)
  const direction = directionOf(figmaUpdatedAt, codeUpdatedAt)
  const isPulled = force || direction === "figma-newer"
  const list = proposals.map(change => withExtension(change, "next"))
  return {
    direction,
    changes: isPulled ? list : [],
    held: isPulled ? [] : list,
    conflicts,
    codeOnly,
    leftOut: snapshot.leftOut ?? [],
    written:
      write && isPulled
        ? writeTokens(
            path.join(project.root, SOURCE_DIR),
            proposals.map(({ file, next }) => ({ ...next, file })),
          ).map(file => path.posix.join(SOURCE_DIR, file))
        : [],
  }
}
