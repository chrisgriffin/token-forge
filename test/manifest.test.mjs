import assert from "node:assert/strict"
import { test } from "node:test"

import { buildCss, buildManifest } from "../src/index.mjs"
import {
  alias,
  block,
  DURATIONS,
  reduced,
  themed,
  withSemantics,
} from "./helpers/project.mjs"

const cwd = withSemantics(
  {
    breakpoint: {
      sm: alias("dimension", "size.600"),
      md: alias("dimension", "size.1000"),
    },
    layout: {
      gutter: {
        $type: "dimension",
        $value: "{spacing.8}",
        $extensions: { mode: { sm: "{spacing.8}", md: "{spacing.24}" } },
      },
    },
    color: {
      scrim: themed("color.black", "color.white", { "token-forge.alpha": 0.5 }),
    },
    duration: { fast: reduced("duration.100", "duration.0") },
    delay: { tip: alias("duration", "duration.fast") },
    gap: { lg: alias("dimension", "stack.lg") },
    stack: {
      lg: alias("dimension", "spacing.32", {
        "token-forge.fluid": { min: "{spacing.16}", max: "{spacing.32}" },
      }),
    },
    typography: {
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
  },
  {
    ...DURATIONS,
    "components/button.json": {
      button: { bg: alias("color", "color.bg.default") },
    },
  },
)
const options = {
  cwd,
  config: {
    prefix: "ds",
    breakpoints: { order: ["sm", "md"] },
    fluid: { viewport: [600, 1400] },
    reducedMotion: true,
  },
}
const [css, manifest] = await Promise.all([
  buildCss(options),
  buildManifest(options),
])
const REDUCED = "@media (prefers-reduced-motion: reduce)"
const entry = id => manifest.find(token => token.id === id)

test("every token has one entry, in the order of the files", () => {
  const ids = manifest.map(({ id }) => id)
  assert.equal(new Set(ids).size, ids.length)
  assert.deepEqual(
    [...new Set(manifest.map(({ tier }) => tier))],
    ["primitive", "semantic", "component"],
  )
  assert.ok(ids.indexOf("gap.lg") < ids.indexOf("stack.lg"))
})

test("a primitive has a value and no property", () => {
  assert.deepEqual(entry("spacing.16"), {
    name: null,
    id: "spacing.16",
    tier: "primitive",
    type: "dimension",
    value: "1rem",
  })
})

test("a themed color has its value in each theme", () => {
  assert.deepEqual(entry("color.scrim"), {
    name: "--ds-color-scrim",
    id: "color.scrim",
    tier: "semantic",
    type: "color",
    value: "rgb(0% 0% 0% / 0.5)",
    themes: {
      light: "rgb(0% 0% 0% / 0.5)",
      dark: "rgb(100% 100% 100% / 0.5)",
    },
  })
  assert.deepEqual(entry("button.bg").themes, entry("color.bg.default").themes)
})

test("a responsive size has its value at each breakpoint", () => {
  assert.deepEqual(entry("layout.gutter").breakpoints, {
    sm: "0.5rem",
    md: "1.5rem",
  })
})

test("a token has its value under reduced motion, through an alias too (#24)", () => {
  for (const id of ["duration.fast", "delay.tip"]) {
    assert.equal(entry(id).value, "100ms", id)
    assert.equal(entry(id).reduced, "0ms", id)
  }
  assert.equal("reduced" in entry("inset.md"), false)
})

test("a fluid size has its two ends, through an alias too", () => {
  for (const id of ["stack.lg", "gap.lg"]) {
    assert.equal(entry(id).value, "clamp(1rem, 0.25rem + 2vw, 2rem)", id)
    assert.deepEqual(entry(id).fluid, { min: "1rem", max: "2rem" }, id)
  }
})

test("a rem alias of a hidden fluid size in px has its ends in rem", async () => {
  const fluidCwd = withSemantics(
    { spacing: { stack: alias("dimension", "size.fluid") } },
    {
      "primitives/fluid.json": {
        size: {
          fluid: alias("dimension", "size.1000", {
            "token-forge.fluid": { min: "{size.600}", max: "{size.1000}" },
          }),
        },
      },
    },
  )
  const list = await buildManifest({
    cwd: fluidCwd,
    config: { prefix: "ds", fluid: { viewport: [600, 1400] } },
  })
  const stack = list.find(token => token.id === "spacing.stack")
  assert.equal(stack.value, "clamp(37.5rem, 18.75rem + 50vw, 62.5rem)")
  assert.deepEqual(stack.fluid, { min: "37.5rem", max: "62.5rem" })
  // The hidden size itself stays in px.
  const size = list.find(token => token.id === "size.fluid")
  assert.deepEqual(size.fluid, { min: "600px", max: "1000px" })
})

test("a text style has one value and its parts", () => {
  const { value, parts } = entry("typography.body")
  assert.equal(value, '400 1rem/1.5 "Inter", sans-serif')
  assert.deepEqual(parts, {
    "font-family": '"Inter", sans-serif',
    "font-size": "1rem",
    "font-weight": "400",
    "letter-spacing": "0px",
    "line-height": "1.5",
  })
})

// The manifest is what a docs page shows, so it says what the browser computes.
test("every value is the CSS's own, with each var() followed", () => {
  const root = block(css, ":root")
  const blocks = {
    light: { ...root, ...block(css, '[data-theme="light"]') },
    dark: { ...root, ...block(css, '[data-theme="dark"]') },
    md: {
      ...root,
      ...block(css.slice(css.indexOf("@media")), ":root"),
    },
    reduced: { ...root, ...block(css, REDUCED) },
  }
  const follow = (declared, name) => {
    let text = declared[name]
    while (/var\(/.test(text))
      text = text.replace(/var\((--[\w-]+)\)/g, (_, other) => declared[other])
    return text
  }
  const shipped = manifest.filter(({ name }) => name)
  assert.ok(shipped.length > 8)
  for (const { name, value, themes, breakpoints, reduced } of shipped) {
    assert.equal(follow(root, name), value, name)
    for (const [mode, expected] of Object.entries({
      ...themes,
      ...breakpoints,
      ...(reduced && { reduced }),
    }))
      assert.equal(
        follow(blocks[mode] ?? root, name),
        expected,
        `${name} ${mode}`,
      )
  }
  // And nothing in the CSS is missing from the manifest.
  const names = shipped.flatMap(({ name, parts }) => [
    name,
    ...Object.keys(parts ?? {}).map(part => `${name}-${part}`),
  ])
  assert.deepEqual(Object.keys(root).sort(), names.sort())
})
