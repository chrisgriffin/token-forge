import assert from "node:assert/strict"
import { readFileSync, statSync } from "node:fs"
import path from "node:path"
import { test } from "node:test"

import { fileFor, loadSource, writeTokens } from "../src/source.mjs"
import { alias, number, project, px } from "./helpers/project.mjs"

const load = files => loadSource(path.join(project(files), "tokens/json"))
const base = {
  "primitives/space.json": { spacing: { 8: px(8), 16: px(16) } },
  "semantics/space.json": { inset: { sm: alias("dimension", "spacing.8") } },
}
const button = { bg: alias("dimension", "inset.sm") }

test("a tier is a folder, and folders below it are free", () => {
  const tokens = load({
    ...base,
    "primitives/deep/er/space.json": { spacing: { 96: px(96) } },
    "semantics/scale/space.json": {
      inset: { xl: alias("dimension", "spacing.96") },
    },
    "components/forms/button.json": { button },
    "semantics/notes.txt": "not a token file",
  })
  assert.deepEqual(
    [...tokens.values()].map(t => [t.id, t.tier, t.file]),
    [
      ["spacing.96", "primitive", path.join("primitives/deep/er/space.json")],
      ["spacing.8", "primitive", path.join("primitives/space.json")],
      ["spacing.16", "primitive", path.join("primitives/space.json")],
      ["inset.xl", "semantic", path.join("semantics/scale/space.json")],
      ["inset.sm", "semantic", path.join("semantics/space.json")],
      ["button.bg", "component", path.join("components/forms/button.json")],
    ],
  )
})

test("a source with no components folder has an empty tier", () => {
  assert.equal(
    [...load(base).values()].some(t => t.tier === "component"),
    false,
  )
})

test("a tier with no token files stops the build", () => {
  assert.throws(
    () => load({ "primitives/space.json": {}, "semantics/notes.txt": "" }),
    /no token files in .*semantics/,
  )
})

for (const [tier, first, second, id] of [
  [
    "primitives",
    "primitives/space.json",
    { spacing: { 8: px(9) } },
    "spacing.8",
  ],
  [
    "semantics",
    "semantics/space.json",
    { inset: { sm: alias("dimension", "spacing.16") } },
    "inset.sm",
  ],
  ["components", "components/button.json", { button }, "button.bg"],
])
  test(`a token two ${tier} files define stops the build, naming both`, () => {
    const file = `${tier}/zz/${path.basename(first)}`
    assert.throws(
      () =>
        load({ ...base, "components/button.json": { button }, [file]: second }),
      {
        message: `tokens: ${id} is defined in two files, ${first} and ${file}`,
      },
    )
  })

test("a token in two tiers stops the build, naming both", () => {
  assert.throws(
    () => load({ ...base, "semantics/more.json": { spacing: { 8: px(8) } } }),
    {
      message:
        "tokens: spacing.8 is both a primitive and a semantic token, in primitives/space.json and semantics/more.json",
    },
  )
})

test("a token nested in another stops the build, in one file or across two", () => {
  assert.throws(
    () =>
      load({
        ...base,
        "semantics/more.json": { gap: { ...px(1), wide: px(2) } },
      }),
    /gap is a token and holds another, "wide"/,
  )
  assert.throws(
    () =>
      load({
        ...base,
        "primitives/more.json": { inset: { sm: { wide: px(12) } } },
      }),
    /inset\.sm is a token and holds another, "wide", in semantics\/space\.json and primitives\/more\.json/,
  )
})

test("a token takes its group's type", () => {
  const tokens = load({
    ...base,
    "primitives/more.json": {
      size: {
        $type: "dimension",
        $description: "Widths",
        sm: { $value: { value: 1, unit: "px" } },
        ratio: number(2),
      },
    },
  })
  assert.equal(tokens.get("size.sm").$type, "dimension")
  assert.equal(tokens.get("size.ratio").$type, "number")
})

for (const [what, tokens, message] of [
  ["a bare value", { gap: { sm: "8px" } }, /gap\.sm is not a token or a group/],
  ["a null", { gap: null }, /gap is not a token or a group/],
  ["a list", { gap: [1] }, /gap is not a token or a group/],
  ["$extends", { gap: { $extends: "{a}" } }, /gap uses \$extends/],
  ["$root", { gap: { $root: px(1) } }, /gap uses \$root/],
  ["$ref", { gap: { $ref: "#/a" } }, /gap uses \$ref/],
  ["a dot in a name", { gap: { 1.5: px(1) } }, /"1\.5" in gap holds a "\."/],
  ["broken JSON", "{", /semantics\/more\.json is not valid JSON/],
])
  test(`${what} in a token file stops the build instead of losing a token`, () => {
    assert.throws(
      () => load({ ...base, "semantics/more.json": tokens }),
      message,
    )
  })

// ---------------------------------------------------------------------------
// the component tier
// ---------------------------------------------------------------------------
for (const [what, value, message] of [
  ["a literal", "8px", /button\.fg must be one alias of a semantic token/],
  ["a primitive", "{spacing.8}", /\{spacing\.8\}, which is not a semantic/],
  ["another component token", "{button.bg}", /which is not a semantic token/],
  ["two aliases", "{inset.sm} {inset.sm}", /button\.fg must be one alias/],
  ["nothing that exists", "{inset.gone}", /which is not a semantic token/],
])
  test(`a component token that is ${what} stops the build`, () => {
    const fg = { $type: "dimension", $value: value }
    assert.throws(
      () =>
        load({
          ...base,
          "components/button.json": { button: { ...button, fg } },
        }),
      message,
    )
  })

for (const $extensions of [
  { mode: { dark: "{inset.sm}" } },
  { "token-forge.alpha": 0.5 },
])
  test(`a component token with its own ${Object.keys($extensions)[0]} stops the build`, () => {
    const bg = { ...button.bg, $extensions }
    assert.throws(
      () => load({ ...base, "components/button.json": { button: { bg } } }),
      /button\.bg has \$extensions\..*it follows \{inset\.sm\}/,
    )
  })

test("a component file holds only ids that start with its component's name", () => {
  assert.throws(
    () => load({ ...base, "components/badge.json": { button } }),
    /components\/badge\.json holds "button".*\("badge\.…"\)/,
  )
})

test("a component cannot take the name of another tier's group", () => {
  assert.throws(
    () =>
      load({ ...base, "components/inset.json": { inset: { x: button.bg } } }),
    /components\/inset\.json uses "inset", a primitive or semantic group/,
  )
})

test("a new token goes to the file that holds the most of its groups", () => {
  const tokens = load({
    ...base,
    "semantics/a.json": { font: { size: { sm: px(1) } } },
    "semantics/b.json": { font: { size: { body: { md: px(1) } } } },
  })
  for (const [id, tier, file] of [
    ["font.size.lg", "semantic", "semantics/a.json"],
    ["font.size.body.lg", "semantic", "semantics/b.json"],
    ["font.weight.bold", "semantic", "semantics/a.json"],
    ["spacing.24", "primitive", "primitives/space.json"],
    ["spacing.24", "semantic", undefined],
    ["blur.8", "primitive", undefined],
  ])
    assert.equal(fileFor(tokens, id, tier), file && path.join(file), id)
})

test("writing a token changes its value and nothing else in the file", () => {
  const inset = {
    $type: "dimension",
    $description: "Inside a card.",
    sm: {
      $value: "{spacing.8}",
      $description: "Tight.",
      $extensions: { a: 1 },
    },
    md: { $value: "{spacing.16}" },
  }
  const dir = path.join(
    project({ ...base, "semantics/space.json": { inset } }),
    "tokens/json",
  )
  const file = "semantics/space.json"
  const read = () => JSON.parse(readFileSync(path.join(dir, file), "utf8"))
  const token = (id, $value, $extensions) => ({
    id,
    file,
    $type: "dimension",
    $value,
    $extensions,
  })
  assert.deepEqual(
    writeTokens(dir, [
      token("inset.sm", "{spacing.16}", {}),
      token("inset.lg.top", "{spacing.8}", { b: 2 }),
    ]),
    [file],
  )
  assert.deepEqual(read().inset, {
    ...inset,
    // Its type is still the group's.
    sm: { $value: "{spacing.16}", $description: "Tight." },
    lg: {
      top: {
        $type: "dimension",
        $value: "{spacing.8}",
        $extensions: { b: 2 },
      },
    },
  })
})

test("a file whose tokens did not change is not written", () => {
  const dir = path.join(project(base), "tokens/json")
  const full = path.join(dir, "semantics/space.json")
  const before = statSync(full).mtimeMs
  assert.deepEqual(writeTokens(dir, [...loadSource(dir).values()]), [])
  assert.equal(statSync(full).mtimeMs, before)
})
