// The types are written by hand, so nothing but a test keeps them the same as
// the code. This one compiles a consumer's file against them.
import assert from "node:assert/strict"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import ts from "typescript"

import { DEFAULTS } from "../src/config.mjs"
import * as entry from "../src/index.mjs"
import { alias, themed, withSemantics } from "./helpers/project.mjs"

const TYPES = fileURLToPath(new URL("../src/index.d.mts", import.meta.url))
const USAGE = fileURLToPath(new URL("types/usage.mts", import.meta.url))

const program = ts.createProgram([USAGE, TYPES], {
  noEmit: true,
  strict: true,
  target: ts.ScriptTarget.ES2023,
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  types: [],
})
const checker = program.getTypeChecker()
const exported = checker.getExportsOfModule(
  checker.getSymbolAtLocation(program.getSourceFile(TYPES)),
)
const keysOf = name =>
  checker
    .getDeclaredTypeOfSymbol(exported.find(symbol => symbol.name === name))
    .getProperties()
    .map(property => property.name)
    .sort()

test("a consumer's file compiles, and its marked mistakes do not", () => {
  const errors = ts
    .getPreEmitDiagnostics(program)
    .map(({ messageText }) =>
      ts.flattenDiagnosticMessageText(messageText, "\n"),
    )
  assert.deepEqual(errors, [])
})

test("the types name every function, and every option of the config", () => {
  const functions = exported.filter(s => s.flags & ts.SymbolFlags.Function)
  assert.deepEqual(functions.map(s => s.name).sort(), Object.keys(entry).sort())
  assert.deepEqual(
    keysOf("Config"),
    ["prefix", ...Object.keys(DEFAULTS)].sort(),
  )
})

test("the types name every field of a manifest entry", async () => {
  const manifest = await entry.buildManifest({
    cwd: withSemantics({
      breakpoint: {
        sm: alias("dimension", "size.600"),
        md: alias("dimension", "size.1000"),
      },
      gap: {
        $type: "number",
        $value: 1,
        $extensions: { mode: { sm: 1, md: 2 } },
      },
      color: { line: themed("color.black", "color.white") },
      stack: alias("dimension", "spacing.32", {
        "token-forge.fluid": { min: "{spacing.16}", max: "{spacing.32}" },
      }),
      body: {
        $type: "typography",
        $value: {
          fontFamily: "{font-family.inter}",
          fontSize: "{font-size.16}",
          fontWeight: 400,
          lineHeight: 1.5,
          letterSpacing: { value: 0, unit: "px" },
        },
      },
    }),
    config: {
      prefix: "ds",
      breakpoints: { order: ["sm", "md"] },
      fluid: { viewport: [600, 1400] },
    },
  })
  const fields = new Set(manifest.flatMap(token => Object.keys(token)))
  assert.deepEqual([...fields].sort(), keysOf("ManifestEntry"))
})
