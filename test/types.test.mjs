// The types are written by hand, so nothing but a test keeps them the same as
// the code. This one compiles a consumer's file against them.
import assert from "node:assert/strict"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import ts from "typescript"

import { DEFAULTS, defineConfig } from "../src/config.mjs"
import * as figma from "../src/figma/index.mjs"
import * as plugin from "../src/figma/plugin.mjs"
import * as entry from "../src/index.mjs"
import {
  alias,
  DURATIONS,
  reduced,
  themed,
  withSemantics,
} from "./helpers/project.mjs"

const typesOf = file =>
  fileURLToPath(new URL(`../src/${file}.d.mts`, import.meta.url))
const TYPES = {
  [typesOf("index")]: entry,
  [typesOf("figma/index")]: figma,
  [typesOf("figma/plugin")]: plugin,
}
const USAGE = fileURLToPath(new URL("types/usage.mts", import.meta.url))

const program = ts.createProgram([USAGE, ...Object.keys(TYPES)], {
  noEmit: true,
  strict: true,
  target: ts.ScriptTarget.ES2023,
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  types: [],
})
const checker = program.getTypeChecker()
const exportsOf = file =>
  checker.getExportsOfModule(
    checker.getSymbolAtLocation(program.getSourceFile(file)),
  )
const keysOf = name =>
  checker
    .getDeclaredTypeOfSymbol(
      exportsOf(typesOf("index")).find(symbol => symbol.name === name),
    )
    .getProperties()
    .map(property => property.name)
    .sort()
const isFunction = symbol =>
  (symbol.flags & ts.SymbolFlags.Alias
    ? checker.getAliasedSymbol(symbol)
    : symbol
  ).flags & ts.SymbolFlags.Function

test("a consumer's file compiles, and its marked mistakes do not", () => {
  const errors = ts
    .getPreEmitDiagnostics(program)
    .map(({ messageText }) =>
      ts.flattenDiagnosticMessageText(messageText, "\n"),
    )
  assert.deepEqual(errors, [])
})

test("the types name every function, and every option of the config", () => {
  for (const [file, module] of Object.entries(TYPES))
    assert.deepEqual(
      exportsOf(file)
        .filter(isFunction)
        .map(({ name }) => name)
        .sort(),
      Object.keys(module).sort(),
      file,
    )
  assert.deepEqual(
    keysOf("Config"),
    ["prefix", ...Object.keys(DEFAULTS)].sort(),
  )
  assert.deepEqual(keysOf("Themes"), Object.keys(DEFAULTS.themes).sort())
  const { figma: checked } = defineConfig({
    prefix: "ds",
    figma: { files: { web: { collections: { static: {} } } } },
  })
  assert.deepEqual(keysOf("FigmaConfig"), Object.keys(checked).sort())
  assert.deepEqual(
    keysOf("FigmaCollection"),
    Object.keys(checked.files.web.collections.static).sort(),
  )
})

test("the types name every field of a manifest entry", async () => {
  const manifest = await entry.buildManifest({
    cwd: withSemantics(
      {
        duration: { fast: reduced("duration.100", "duration.0") },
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
      },
      DURATIONS,
    ),
    config: {
      prefix: "ds",
      reducedMotion: true,
      breakpoints: { order: ["sm", "md"] },
      fluid: { viewport: [600, 1400] },
    },
  })
  const fields = new Set(manifest.flatMap(token => Object.keys(token)))
  assert.deepEqual([...fields].sort(), keysOf("ManifestEntry"))
})
