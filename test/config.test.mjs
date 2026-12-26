import assert from "node:assert/strict"
import { writeFileSync } from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { pathToFileURL } from "node:url"

import { defineConfig, loadConfig } from "../src/config.mjs"
import { matcher } from "../src/match.mjs"
import { project } from "./helpers/project.mjs"

test("a prefix alone is a config, and every other option has a default", () => {
  assert.deepEqual(defineConfig({ prefix: "ds" }), {
    prefix: "ds",
    themes: { names: ["light", "dark"], default: "light" },
    fixedColors: [],
    breakpoints: null,
    fluid: null,
    rem: ["font-size", "spacing", "radius"],
    internal: ["font-size"],
    contrast: [],
  })
})

test("a checked config can be checked again", () => {
  const config = defineConfig({
    prefix: "ds",
    themes: { names: ["dim", "bright"] },
    breakpoints: { order: ["sm", "lg"] },
    fluid: { viewport: [400, "{size.1400}"] },
    contrast: [{ foreground: "a", background: "b", largeText: true }],
  })
  assert.equal(config.themes.default, "dim")
  assert.equal(config.breakpoints.from, "breakpoint")
  assert.deepEqual(defineConfig(config), config)
})

for (const [what, options, message] of [
  ["no prefix", { prefix: undefined }, /"prefix" is missing/],
  ["a prefix that is not a name", { prefix: "--ds" }, /"prefix" must be kebab/],
  ["an unknown option", { colour: [] }, /the config has no option "colour"/],
  ["themes that are not an object", { themes: ["a"] }, /"themes" must be/],
  ["an unknown theme option", { themes: { base: "a" } }, /no option "base"/],
  ["no themes", { themes: { names: [] } }, /"themes.names" must be a list/],
  ["a theme twice", { themes: { names: ["a", "a"] } }, /names one twice/],
  [
    "a default that is not a theme",
    { themes: { default: "sepia" } },
    /"themes.default" is "sepia".*not one of/,
  ],
  ["breakpoints as a list", { breakpoints: ["sm"] }, /"breakpoints" must be/],
  ["breakpoints with no order", { breakpoints: {} }, /"breakpoints.order" is/],
  [
    "a breakpoint group that is not one",
    { breakpoints: { from: 1, order: ["sm"] } },
    /"breakpoints.from" must be a token group/,
  ],
  [
    "one name for a theme and a breakpoint",
    { breakpoints: { order: ["dark"] } },
    /"dark" is both a theme and a breakpoint/,
  ],
  ["fluid as a list", { fluid: [1, 2] }, /"fluid" must be an object/],
  ["one viewport width", { fluid: { viewport: [1] } }, /must be two widths/],
  [
    "a viewport width in words",
    { fluid: { viewport: ["576px", 1400] } },
    /must be two widths/,
  ],
  ["rem as text", { rem: "spacing" }, /"rem" must be a list of token ids/],
  ["contrast as an object", { contrast: {} }, /"contrast" must be a list/],
  ["a pair that is not one", { contrast: ["a"] }, /"contrast\[0\]" must be/],
  [
    "a pair with one side",
    { contrast: [{ foreground: "a" }] },
    /"contrast\[0\]" needs a "background"/,
  ],
  [
    "a pair with a level",
    { contrast: [{ foreground: "a", background: "b", level: "AAA" }] },
    /no option "level"/,
  ],
  [
    "largeText in words",
    { contrast: [{ foreground: "a", background: "b", largeText: "yes" }] },
    /"largeText" that is not true or false/,
  ],
])
  test(`${what} stops the build, naming the option`, () => {
    assert.throws(() => defineConfig({ prefix: "ds", ...options }), message)
  })

test("a config that is not an object stops the build", () => {
  assert.throws(() => defineConfig(null), /expected an object, got null/)
})

test("the project's tokens.config.mjs is read and checked", async () => {
  const dir = project({})
  await assert.rejects(loadConfig(dir), /no tokens\.config\.mjs in /)

  const entry = pathToFileURL(path.resolve("src/index.mjs")).href
  writeFileSync(
    path.join(dir, "tokens.config.mjs"),
    `import { defineConfig } from "${entry}"\nexport default defineConfig({ prefix: "ds" })\n`,
  )
  assert.equal((await loadConfig(dir)).prefix, "ds")

  const empty = project({})
  writeFileSync(path.join(empty, "tokens.config.mjs"), "export const a = 1\n")
  await assert.rejects(loadConfig(empty), /has no default export/)
})

test("a pattern names a token and everything below it", () => {
  const cases = [
    ["font-size", "font-size.md", true],
    ["font-size", "font-size", true],
    ["font-size", "font-sizes.md", false],
    ["color.gradient.**", "color.gradient.rainbow.default", true],
    ["color.gradient.**", "color.fg.default", false],
    ["color.*.default", "color.fg.default", true],
    ["color.*.default", "color.fg.link.default", false],
    ["a.b+c", "a.bbc", false],
  ]
  for (const [pattern, id, expected] of cases)
    assert.equal(matcher([pattern])(id), expected, `${pattern} on ${id}`)
  assert.equal(matcher([])("a"), false)
})
