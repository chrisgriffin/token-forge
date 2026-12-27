// The Plugin API is only there inside Figma, so these run on a fake of the
// calls the readers make, with values in the shapes Figma gives them.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import {
  buildCensusEnvelopes,
  buildSnapshot,
  pluginApi,
} from "../src/figma/plugin.mjs"

const alias = id => ({ type: "VARIABLE_ALIAS", id })
const rgb = (r, g, b) => ({ r, g, b })
const NOW = "2026-01-02T03:04:05.000Z"

const FILES = {
  base: { key: "BASEKEY", collections: { primitives: { tier: "primitives" } } },
  web: {
    key: "WEBKEY",
    collections: { theme: { group: "color", axis: "theme" }, static: {} },
  },
}

const VARIABLES = {
  black: {
    name: "color/black",
    resolvedType: "COLOR",
    variableCollectionId: "lib",
    valuesByMode: { v: { ...rgb(0, 0, 0), a: 1 } },
  },
  half: {
    name: "opacity/50",
    resolvedType: "FLOAT",
    variableCollectionId: "lib",
    valuesByMode: { v: 50 },
  },
  bg: {
    name: "bg/default",
    resolvedType: "COLOR",
    variableCollectionId: "t",
    valuesByMode: { l: rgb(1, 1, 1), d: alias("black") },
  },
  scrim: {
    name: "bg/scrim",
    resolvedType: "COLOR",
    variableCollectionId: "t",
    valuesByMode: {
      l: { color: alias("black"), opacity: alias("half") },
      d: { color: alias("bg"), opacity: 40 },
    },
  },
  lost: {
    name: "bg/lost",
    resolvedType: "COLOR",
    variableCollectionId: "t",
    valuesByMode: {
      l: alias("gone"),
      d: { color: alias("black"), opacity: alias("gone") },
    },
  },
  tenth: {
    name: "opacity/10",
    resolvedType: "FLOAT",
    variableCollectionId: "lib",
    valuesByMode: { v: 10 },
  },
  tint: {
    name: "bg/tint",
    resolvedType: "COLOR",
    variableCollectionId: "t",
    valuesByMode: {
      l: { color: alias("black"), opacity: alias("tenth") },
      d: { color: alias("black"), opacity: alias("tenth") },
    },
  },
  curve: {
    name: "easing/enter",
    resolvedType: "EASING",
    variableCollectionId: "s",
    valuesByMode: {
      one: {
        type: "CUSTOM_CUBIC_BEZIER",
        easingFunctionCubicBezier: { x1: 0.33333333, y1: 1, x2: 0.68, y2: 1 },
      },
    },
  },
  spring: {
    name: "easing/spring",
    resolvedType: "EASING",
    variableCollectionId: "s",
    valuesByMode: { one: { type: "CUSTOM_SPRING" } },
  },
  fast: {
    name: "duration/fast",
    resolvedType: "TIMING",
    variableCollectionId: "s",
    valuesByMode: { one: 0.15 },
  },
  size: {
    name: "font-size/body",
    resolvedType: "FLOAT",
    variableCollectionId: "s",
    valuesByMode: { one: 16 },
  },
  family: {
    name: "font-family/body",
    resolvedType: "STRING",
    variableCollectionId: "s",
    valuesByMode: { one: "Inter" },
  },
  on: {
    name: "is/on",
    resolvedType: "BOOLEAN",
    variableCollectionId: "s",
    valuesByMode: { one: true },
  },
}
for (const [id, variable] of Object.entries(VARIABLES)) variable.id = id

const LIBRARY = {
  id: "lib",
  name: "primitives",
  defaultModeId: "v",
  modes: [{ modeId: "v", name: "Value" }],
  variableIds: ["black", "half"],
}
const LOCAL = [
  {
    id: "t",
    name: "theme",
    defaultModeId: "l",
    modes: [
      { modeId: "l", name: "light" },
      { modeId: "d", name: "dark" },
    ],
    variableIds: ["bg", "scrim", "lost", "deleted"],
  },
  {
    id: "s",
    name: "static",
    defaultModeId: "one",
    modes: [{ modeId: "one", name: "Mode 1" }],
    variableIds: ["curve", "spring", "fast", "size", "family", "on"],
  },
  {
    id: "i",
    name: "icons",
    defaultModeId: "one",
    modes: [{ modeId: "one", name: "Mode 1" }],
    variableIds: [],
  },
]
const TEXT_STYLES = [
  {
    name: "body/md",
    fontName: { family: "Inter", style: "Regular" },
    fontSize: 16,
    lineHeight: { unit: "PERCENT", value: 150 },
    letterSpacing: { unit: "PERCENT", value: -2 },
    textCase: "ORIGINAL",
    textDecoration: "NONE",
    boundVariables: { fontSize: alias("size"), fontFamily: [alias("family")] },
  },
  {
    name: "label",
    fontName: { family: "Inter", style: "Bold" },
    fontSize: 20,
    lineHeight: { unit: "PIXELS", value: 25 },
    letterSpacing: { unit: "PIXELS", value: 1 },
  },
  {
    name: "auto",
    fontName: { family: "Inter", style: "Bold" },
    fontSize: 20,
    lineHeight: { unit: "AUTO" },
  },
]
const stops = [
  {
    position: 0,
    color: { ...rgb(0, 0, 0), a: 0.5 },
    boundVariables: { color: alias("black") },
  },
  { position: 0.33333334, color: { ...rgb(1, 0, 0), a: 1 } },
]
const paint = (type, gradientTransform) => ({
  type,
  gradientTransform,
  gradientStops: stops,
})
const RIGHT = [
  [1, 0, 0],
  [0, 1, 0],
]
const PAINT_STYLES = [
  { name: "gradient/right", paints: [paint("GRADIENT_LINEAR", RIGHT)] },
  { name: "gradient/round", paints: [paint("GRADIENT_RADIAL", RIGHT)] },
  { name: "gradient/sweep", paints: [paint("GRADIENT_ANGULAR", RIGHT)] },
  { name: "gradient/gem", paints: [paint("GRADIENT_DIAMOND", RIGHT)] },
  { name: "solid", paints: [{ type: "SOLID" }] },
  { name: "empty", paints: [] },
]

const fake = (local = LOCAL, library = [LIBRARY], fileKey) => ({
  fileKey,
  now: () => NOW,
  collections: async () => local,
  collection: async id => [...local, ...library].find(c => c.id === id) ?? null,
  variable: async id => VARIABLES[id] ?? null,
  textStyles: async () => TEXT_STYLES,
  paintStyles: async () => PAINT_STYLES,
})

test("a snapshot has the config's collections, and names the rest", async () => {
  const snapshot = await buildSnapshot(fake(), FILES)
  assert.equal(snapshot.file, "web")
  assert.equal(snapshot.updatedAt, NOW)
  assert.deepEqual(
    snapshot.collections.map(({ name, modes }) => [name, modes]),
    [
      ["theme", ["light", "dark"]],
      ["static", ["Mode 1"]],
    ],
  )
  assert.deepEqual(snapshot.leftOut, ["icons"])
  // It goes through a file, so nothing in it may be more than JSON.
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot)), snapshot)
})

test("each value keeps the form Figma has it in", async () => {
  const { collections } = await buildSnapshot(fake(), FILES)
  const values = Object.fromEntries(
    collections.flatMap(({ variables }) =>
      variables.map(variable => [variable.name, variable.values]),
    ),
  )
  const black = { alias: "color/black", collection: "primitives" }
  assert.deepEqual(values, {
    "bg/default": { light: { rgba: [1, 1, 1, 1] }, dark: black },
    "bg/scrim": {
      light: {
        ...black,
        opacity: { alias: "opacity/50", collection: "primitives" },
      },
      dark: {
        alias: "bg/default",
        collection: "theme",
        opacity: { number: 40 },
      },
    },
    // Its library is gone: no value, never a wrong one.
    "bg/lost": { light: {}, dark: { ...black, opacity: {} } },
    "easing/enter": { "Mode 1": { cubicBezier: [0.3333, 1, 0.68, 1] } },
    "easing/spring": { "Mode 1": {} },
    "duration/fast": { "Mode 1": { durationMs: 150 } },
    "font-size/body": { "Mode 1": { number: 16 } },
    "font-family/body": { "Mode 1": { string: "Inter" } },
    "is/on": { "Mode 1": { boolean: true } },
  })
})

test("a text style has its sizes as ratios, and the variables it binds", async () => {
  const { textStyles } = await buildSnapshot(fake(), FILES)
  const [body, label, auto] = textStyles
  assert.deepEqual(body, {
    name: "body/md",
    fontFamily: "Inter",
    fontStyle: "Regular",
    fontSizePx: 16,
    lineHeight: 1.5,
    letterSpacingEm: -0.02,
    bound: {
      fontSize: { alias: "font-size/body", collection: "static" },
      fontFamily: { alias: "font-family/body", collection: "static" },
    },
  })
  assert.equal(label.lineHeight, 1.25)
  assert.equal(label.letterSpacingEm, 0.05)
  assert.equal("lineHeight" in auto, false)
  assert.equal(auto.letterSpacingEm, 0)
})

test("a paint style is read when it is a gradient", async () => {
  const { gradients } = await buildSnapshot(fake(), FILES)
  assert.deepEqual(
    gradients.map(({ name, kind, angle }) => [name, kind, angle]),
    [
      ["gradient/right", "linear", 90],
      ["gradient/round", "radial", undefined],
      ["gradient/sweep", "conic", 90],
      ["gradient/gem", "diamond", undefined],
    ],
  )
  assert.deepEqual(gradients[0].stops, [
    {
      position: 0,
      rgba: [0, 0, 0, 0.5],
      alias: "color/black",
      collection: "primitives",
    },
    { position: 0.3333, rgba: [1, 0, 0, 1] },
  ])
})

test("a gradient has the opacity of its own paint (#12)", async () => {
  const faded = opacity => ({ ...paint("GRADIENT_LINEAR", RIGHT), opacity })
  const api = {
    ...fake(),
    paintStyles: async () => [
      { name: "faded", paints: [faded(0.30000001192092896)] },
      { name: "solid", paints: [faded(1)] },
    ],
  }
  const { gradients } = await buildSnapshot(api, FILES)
  assert.equal(gradients[0].opacity, 0.3)
  assert.equal("opacity" in gradients[1], false)
})

test("a gradient's transform gives its CSS angle", async () => {
  // The transform that turns the layer until the gradient runs `degrees`.
  const turned = degrees => {
    const t = ((degrees - 90) * Math.PI) / 180
    const [cos, sin] = [Math.cos(t), Math.sin(t)]
    return [
      [cos, sin, 0.5 - (cos + sin) / 2],
      [-sin, cos, 0.5 + (sin - cos) / 2],
    ]
  }
  for (const degrees of [0, 45, 90, 180, 270, 300]) {
    const api = {
      ...fake(),
      paintStyles: async () => [
        { name: "g", paints: [paint("GRADIENT_LINEAR", turned(degrees))] },
      ],
    }
    const { gradients } = await buildSnapshot(api, FILES)
    assert.ok(Math.abs((gradients[0].angle % 360) - degrees) < 0.01, degrees)
  }
})

test("the open file is found by its key, then by its collections", async () => {
  const base = fake([LIBRARY], [])
  const snapshot = await buildSnapshot(base, FILES)
  assert.equal(snapshot.file, "base")
  // Its other styles are not what a project's semantics come from.
  assert.deepEqual([snapshot.textStyles, snapshot.gradients], [[], []])

  const both = fake([LIBRARY, ...LOCAL], [], "WEBKEY")
  assert.equal((await buildSnapshot(both, FILES)).file, "web")
  await assert.rejects(
    buildSnapshot(fake([LOCAL[2]], []), FILES),
    /none of the collections in the config's "figma\.files"; it has icons/,
  )
})

test("the census follows every alias, and brings its targets along", async () => {
  const api = fake()
  const snapshot = await buildSnapshot(api, FILES)
  const [variables, styles] = await buildCensusEnvelopes(api, snapshot, FILES)
  assert.deepEqual(
    [variables.tool, variables.fileKey, variables.gatheredAt],
    ["figma_get_variables", "WEBKEY", NOW],
  )
  const { payload } = variables
  const resolved = name =>
    payload.variables.find(v => v.name === name).resolvedValuesByMode
  assert.deepEqual(resolved("bg/default"), {
    light: { value: rgb(1, 1, 1) },
    dark: { value: { ...rgb(0, 0, 0), a: 1 } },
  })
  assert.equal("light" in resolved("bg/lost"), false)
  assert.deepEqual(resolved("color/black"), {
    Value: { value: { ...rgb(0, 0, 0), a: 1 } },
  })
  assert.deepEqual(
    payload.variableCollections.map(({ name }) => name),
    ["theme", "static", "primitives"],
  )
  assert.equal(styles.tool, "figma_get_text_styles")
  assert.equal(styles.payload.styles[0].fontFamily, "Inter")

  const base = fake([LIBRARY], [])
  const envelopes = await buildCensusEnvelopes(
    base,
    await buildSnapshot(base, FILES),
    FILES,
  )
  assert.equal(envelopes.length, 1)
})

test("the census has both halves of a color and its opacity (#12)", async () => {
  const theme = { ...LOCAL[0], variableIds: ["tint", "scrim", "lost"] }
  const api = fake([theme])
  const snapshot = await buildSnapshot(api, FILES)
  const [{ payload }] = await buildCensusEnvelopes(api, snapshot, FILES)
  const names = payload.variables.map(({ name }) => name)
  for (const name of ["color/black", "opacity/10", "opacity/50", "bg/default"])
    assert.ok(names.includes(name), name)
  const resolved = name =>
    payload.variables.find(v => v.name === name).resolvedValuesByMode
  const black = a => ({ value: { ...rgb(0, 0, 0), a } })
  assert.deepEqual(resolved("bg/tint"), { light: black(0.1), dark: black(0.1) })
  assert.deepEqual(resolved("bg/scrim"), {
    light: black(0.5),
    dark: black(0.4),
  })
  // One half leads nowhere, so neither does the pair.
  assert.deepEqual(resolved("bg/lost"), {})
})

test("an alias that loops, or whose collection is gone, still reads", async () => {
  const loop = {
    id: "loop",
    name: "loop",
    resolvedType: "COLOR",
    variableCollectionId: "away",
    valuesByMode: { x: alias("loop") },
  }
  const api = {
    ...fake([{ ...LOCAL[0], variableIds: ["start"] }], []),
    variable: async id =>
      ({
        loop,
        start: {
          id: "start",
          name: "start",
          resolvedType: "COLOR",
          variableCollectionId: "t",
          valuesByMode: { l: alias("loop"), d: alias("loop") },
        },
      })[id] ?? null,
  }
  const snapshot = await buildSnapshot(api, FILES)
  assert.deepEqual(snapshot.collections[0].variables[0].values.light, {
    alias: "loop",
  })
  const [{ payload }] = await buildCensusEnvelopes(api, snapshot, FILES)
  assert.deepEqual(payload.variables[0].resolvedValuesByMode, {})
  assert.deepEqual(payload.variableCollections[1], {
    id: "away",
    name: "library",
    defaultModeId: "x",
    modes: [{ modeId: "x", name: "x" }],
  })
})

test("pluginApi makes each call on Figma's own object", async () => {
  const called = []
  const spy = name => async id => called.push([name, id])
  const api = pluginApi({
    fileKey: "KEY",
    variables: {
      getLocalVariableCollectionsAsync: spy("collections"),
      getVariableCollectionByIdAsync: spy("collection"),
      getVariableByIdAsync: spy("variable"),
    },
    getLocalTextStylesAsync: spy("textStyles"),
    getLocalPaintStylesAsync: spy("paintStyles"),
  })
  await api.collections()
  await api.collection("c")
  await api.variable("v")
  await api.textStyles()
  await api.paintStyles()
  assert.equal(api.fileKey, "KEY")
  assert.ok(!Number.isNaN(Date.parse(api.now())))
  assert.deepEqual(called, [
    ["collections", undefined],
    ["collection", "c"],
    ["variable", "v"],
    ["textStyles", undefined],
    ["paintStyles", undefined],
  ])
})

test("the plugin half imports nothing, so a plugin can bundle it", () => {
  const source = readFileSync(
    new URL("../src/figma/plugin.mjs", import.meta.url),
    "utf8",
  )
  assert.doesNotMatch(source, /^\s*import |\bimport\(|\brequire\(/m)
})
