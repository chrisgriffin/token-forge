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
  })
})

test("a checked config can be checked again", () => {
  const config = defineConfig({
    prefix: "ds",
    themes: {
      names: ["dim", "bright"],
      colorScheme: { dim: "dark", bright: "light" },
      followSystem: true,
    },
    reducedMotion: true,
    breakpoints: { order: ["sm", "lg"] },
    fluid: { viewport: [400, "{size.1400}"] },
    contrast: [{ foreground: "a", background: "b", largeText: true }],
    figma: {
      files: {
        web: {
          key: "abc",
          collections: {
            theme: { group: "color", axis: "theme" },
            scale: { axis: "breakpoint", single: ["stack"] },
            static: {},
          },
        },
      },
      names: { "scale/4x": "spacing.16", old: null },
    },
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
  [
    "a color scheme that is not an object",
    { themes: { colorScheme: "dark" } },
    /"themes.colorScheme" must be an object/,
  ],
  [
    "a theme with no color scheme",
    { themes: { colorScheme: { light: "light" } } },
    /"themes.colorScheme" gives dark the scheme undefined; it is "light" or "dark"/,
  ],
  [
    "a color scheme CSS does not have",
    { themes: { colorScheme: { light: "light", dark: "dim" } } },
    /gives dark the scheme "dim"/,
  ],
  [
    "a color scheme for no theme",
    {
      themes: { colorScheme: { light: "light", dark: "dark", sepia: "light" } },
    },
    /"themes.colorScheme" has no option "sepia"/,
  ],
  [
    "followSystem in words",
    { themes: { followSystem: "yes" } },
    /"themes.followSystem" must be true or false, got "yes"/,
  ],
  [
    "followSystem with no color schemes",
    { themes: { followSystem: true } },
    /"themes.followSystem" needs "themes.colorScheme"/,
  ],
  [
    "followSystem with one scheme",
    {
      themes: {
        colorScheme: { light: "light", dark: "light" },
        followSystem: true,
      },
    },
    /"themes.followSystem" needs a light theme and a dark one/,
  ],
  [
    "reducedMotion in words",
    { reducedMotion: "yes" },
    /"reducedMotion" must be true or false, got "yes"/,
  ],
  [
    "a theme named as the reduced value is",
    { reducedMotion: true, themes: { names: ["full", "reduced"] } },
    /"reduced" is a theme or a breakpoint, and "reducedMotion" reads it/,
  ],
  [
    "a breakpoint named as the reduced value is",
    { reducedMotion: true, breakpoints: { order: ["reduced"] } },
    /"reduced" is a theme or a breakpoint, and "reducedMotion" reads it/,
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
    ["color.gradient.**", "color.gradient.hero.default", true],
    ["color.gradient.**", "color.fg.default", false],
    ["color.*.default", "color.fg.default", true],
    ["color.*.default", "color.fg.link.default", false],
    ["a.b+c", "a.bbc", false],
  ]
  for (const [pattern, id, expected] of cases)
    assert.equal(matcher([pattern])(id), expected, `${pattern} on ${id}`)
  assert.equal(matcher([])("a"), false)
})

test("figma has a default for everything but its files", () => {
  const files = { web: { collections: { static: {} } } }
  assert.deepEqual(defineConfig({ prefix: "ds", figma: { files } }).figma, {
    files: {
      web: {
        key: undefined,
        collections: {
          static: {
            tier: "semantics",
            group: undefined,
            axis: undefined,
            mode: undefined,
            fluid: [],
            single: [],
          },
        },
      },
    },
    names: {},
    unitless: ["line-height", "opacity", "order", "z-index"],
    percent: ["opacity"],
    ignore: [],
  })
})

const collection = value => ({
  figma: { files: { web: { collections: { scale: value } } } },
})
const file = value => ({ figma: { files: { web: value } } })
const listed = more => ({
  figma: { files: { web: { collections: { scale: {} } } }, ...more },
})
for (const [what, options, message] of [
  ["figma as a list", { figma: [] }, /"figma" must be an object/],
  ["figma with no files", { figma: {} }, /"figma\.files" must name at least/],
  ["an unknown figma option", listed({ rename: {} }), /no option "rename"/],
  [
    "a file that is a key",
    file("abc"),
    /"figma\.files\.web" must be an object/,
  ],
  ["a file with no collections", file({ key: "a" }), /must name its "coll/],
  ["an empty file key", file({ key: "" }), /"key" that is not a file key/],
  ["a collection as text", collection("theme"), /scale" must be an object/],
  ["an unknown collection option", collection({ modes: 1 }), /option "modes"/],
  ["an unknown tier", collection({ tier: "base" }), /has the tier "base"/],
  ["an empty group", collection({ group: "" }), /"group" that is not a name/],
  ["an unknown axis", collection({ axis: "size" }), /has the axis "size"/],
  [
    "primitives with an axis",
    collection({ tier: "primitives", axis: "theme" }),
    /it takes no "axis"/,
  ],
  [
    "an axis and a mode",
    collection({ axis: "theme", mode: "light" }),
    /has an "axis", which reads every mode, and a "mode"/,
  ],
  [
    "a breakpoint axis with no breakpoints",
    collection({ axis: "breakpoint" }),
    /follows the breakpoints, and the config has none/,
  ],
  [
    "a theme axis with one theme",
    { themes: { names: ["light"] }, ...collection({ axis: "theme" }) },
    /follows the themes, and the config has one/,
  ],
  [
    "fluid groups off a breakpoint axis",
    collection({ fluid: ["font-size"] }),
    /"fluid", which needs "axis": "breakpoint"/,
  ],
  ["names as a list", listed({ names: [] }), /"figma\.names" must be an/],
  [
    "a name with no id",
    listed({ names: { a: 1 } }),
    /"figma\.names" gives a the id 1/,
  ],
  ["ignore as text", listed({ ignore: "a" }), /"figma\.ignore" must be a list/],
])
  test(`${what} is refused`, () => {
    assert.throws(() => defineConfig({ prefix: "ds", ...options }), message)
  })
