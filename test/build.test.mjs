import assert from "node:assert/strict"
import { pathToFileURL } from "node:url"
import { test } from "node:test"

import { buildCss } from "../src/index.mjs"
import {
  alias,
  block,
  color,
  DURATIONS,
  number,
  px,
  reduced,
  srgb,
  themed,
  withSemantics,
} from "./helpers/project.mjs"

const DS = { prefix: "ds" }
const LIGHT = '[data-theme="light"]'
const DARK = '[data-theme="dark"]'
const build = (tokens, config, files) =>
  buildCss({
    cwd: withSemantics(tokens, files),
    config: { ...DS, ...config },
  })

// ---------------------------------------------------------------------------
// themes
// ---------------------------------------------------------------------------
test("the default theme is on :root, and every theme has a block of its own", async () => {
  const css = await build()
  const white = "rgb(100% 100% 100%)"
  const black = "rgb(0% 0% 0%)"
  assert.equal(block(css, ":root")["--ds-color-bg-default"], white)
  // The light block is what lets a light area sit inside a dark one.
  assert.deepEqual(block(css, LIGHT), {
    "--ds-color-bg-default": white,
    "--ds-color-fg-default": black,
  })
  assert.deepEqual(block(css, DARK), {
    "--ds-color-bg-default": black,
    "--ds-color-fg-default": white,
  })
})

test("themes are named by the config, and any one is the default", async () => {
  const theme = (a, b, c) => ({
    $type: "color",
    $value: `{${b}}`,
    $extensions: { mode: { dawn: `{${a}}`, noon: `{${b}}`, dusk: `{${c}}` } },
  })
  const names = ["dawn", "noon", "dusk"]
  const css = await buildCss({
    cwd: withSemantics(
      {},
      {
        "semantics/base.json": {
          color: { bg: theme("color.blue.200", "color.white", "color.black") },
        },
      },
    ),
    config: { ...DS, themes: { names, default: "noon" } },
  })
  const root = block(css, ":root")["--ds-color-bg"]
  assert.equal(root, "rgb(100% 100% 100%)")
  assert.deepEqual(
    names.map(n => block(css, `[data-theme="${n}"]`)["--ds-color-bg"]),
    ["rgb(60% 80% 100%)", root, "rgb(0% 0% 0%)"],
  )
})

test("one theme needs no values per theme and gets no block", async () => {
  const css = await buildCss({
    cwd: withSemantics(
      {},
      {
        "semantics/base.json": {
          color: { bg: alias("color", "color.white") },
        },
      },
    ),
    config: { ...DS, themes: { names: ["light"] } },
  })
  assert.equal(css.includes("data-theme"), false)
  assert.equal(block(css, ":root")["--ds-color-bg"], "rgb(100% 100% 100%)")
})

test("a token that reads a themed color is declared again in every theme", async () => {
  const css = await build({
    color: { ring: alias("color", "color.fg.default") },
    shadow: {
      sm: {
        $type: "shadow",
        $value: {
          color: "{color.fg.default}",
          offsetX: { value: 0, unit: "px" },
          offsetY: { value: 1, unit: "px" },
          blur: { value: 2, unit: "px" },
          spread: { value: 0, unit: "px" },
        },
      },
    },
  })
  assert.equal(
    block(css, DARK)["--ds-color-ring"],
    "var(--ds-color-fg-default)",
  )
  assert.equal(block(css, LIGHT)["--ds-shadow-sm"], "0px 1px 2px rgb(0% 0% 0%)")
  assert.equal(
    block(css, DARK)["--ds-shadow-sm"],
    "0px 1px 2px rgb(100% 100% 100%)",
  )
})

// A context is merged into the set key by key, so a value under it would leave
// its alpha on a color that has none.
test("a see-through color in one theme leaves the other solid", async () => {
  const css = await build(
    { color: { veil: themed("color.mist", "color.white") } },
    {},
    { "primitives/more.json": { color: { mist: color(0, 0, 0, 0.4) } } },
  )
  assert.equal(block(css, LIGHT)["--ds-color-veil"], "rgb(0% 0% 0% / 0.4)")
  assert.equal(block(css, DARK)["--ds-color-veil"], "rgb(100% 100% 100%)")
})

// ---------------------------------------------------------------------------
// the machine's settings
// ---------------------------------------------------------------------------
const SCHEMES = { colorScheme: { light: "light", dark: "dark" } }
const MACHINE = scheme => `@media (prefers-color-scheme: ${scheme})`
const REDUCED = "@media (prefers-reduced-motion: reduce)"
const moving = (tokens, config, files) =>
  build(tokens, config, { ...DURATIONS, ...files })
const blocksOf = css =>
  [...css.matchAll(/^(\S.*) \{$/gm)].map(([, name]) => name)

test("nothing follows the machine unless the config asks (#24)", async () => {
  const css = await moving({
    duration: { fast: alias("duration", "duration.100") },
  })
  assert.deepEqual(blocksOf(css), [":root", LIGHT, DARK])
  assert.doesNotMatch(css, /color-scheme|prefers-/)
})

test("color-scheme is set with each theme (#24)", async () => {
  const css = await build({}, { themes: SCHEMES })
  assert.deepEqual(blocksOf(css), [":root", LIGHT, DARK])
  assert.deepEqual(
    [":root", LIGHT, DARK].map(name => block(css, name)["color-scheme"]),
    ["light", "light", "dark"],
  )
  assert.match(css, /^:root \{\n {2}color-scheme: light;\n\n {2}--ds-/m)
})

// Every theme looks the same, so its scrollbars do too.
test("color-scheme is on :root alone with no themed token (#24)", async () => {
  const css = await buildCss({
    cwd: withSemantics(
      {},
      { "semantics/base.json": { gap: alias("dimension", "spacing.8") } },
    ),
    config: { ...DS, themes: { ...SCHEMES, followSystem: true } },
  })
  assert.deepEqual(blocksOf(css), [":root"])
  assert.equal(block(css, ":root")["color-scheme"], "light")
})

test("one theme sets color-scheme on :root alone (#24)", async () => {
  const css = await buildCss({
    cwd: withSemantics(
      {},
      {
        "semantics/base.json": { color: { bg: alias("color", "color.black") } },
      },
    ),
    config: {
      ...DS,
      themes: { names: ["night"], colorScheme: { night: "dark" } },
    },
  })
  assert.deepEqual(blocksOf(css), [":root"])
  assert.equal(block(css, ":root")["color-scheme"], "dark")
})

// One attribute weighs what `:root` does, so the later block wins: a page set
// to light has to stay light on a dark machine.
test("the machine's theme comes before every data-theme block (#24)", async () => {
  const css = await build(
    { color: { ring: alias("color", "color.fg.default") } },
    { themes: { ...SCHEMES, followSystem: true } },
  )
  assert.deepEqual(blocksOf(css), [":root", MACHINE("dark"), LIGHT, DARK])
  assert.deepEqual(block(css, MACHINE("dark")), block(css, DARK))
  assert.deepEqual(block(css, DARK), {
    "color-scheme": "dark",
    "--ds-color-bg-default": "rgb(0% 0% 0%)",
    "--ds-color-fg-default": "rgb(100% 100% 100%)",
    "--ds-color-ring": "var(--ds-color-fg-default)",
  })
})

test("a dark default follows a light machine (#24)", async () => {
  const css = await buildCss({
    cwd: withSemantics(
      {},
      {
        "semantics/base.json": {
          color: {
            bg: {
              ...themed("color.white", "color.black"),
              $value: "{color.black}",
            },
          },
        },
      },
    ),
    config: {
      ...DS,
      themes: { ...SCHEMES, default: "dark", followSystem: true },
    },
  })
  assert.deepEqual(blocksOf(css), [":root", MACHINE("light"), LIGHT, DARK])
  assert.deepEqual(block(css, ":root"), {
    "color-scheme": "dark",
    "--ds-color-bg": "rgb(0% 0% 0%)",
  })
  assert.deepEqual(block(css, MACHINE("light")), {
    "color-scheme": "light",
    "--ds-color-bg": "rgb(100% 100% 100%)",
  })
})

test("the machine gets the first theme of the other scheme (#24)", async () => {
  const mode = {
    noon: "{color.white}",
    dusk: "{color.blue.600}",
    night: "{color.black}",
  }
  const css = await buildCss({
    cwd: withSemantics(
      {},
      {
        "semantics/base.json": {
          color: {
            bg: { $type: "color", $value: mode.noon, $extensions: { mode } },
          },
        },
      },
    ),
    config: {
      ...DS,
      themes: {
        names: ["noon", "dusk", "night"],
        // Its own order says nothing.
        colorScheme: { night: "dark", dusk: "dark", noon: "light" },
        followSystem: true,
      },
    },
  })
  assert.equal(block(css, MACHINE("dark"))["--ds-color-bg"], "rgb(0% 20% 60%)")
})

const MOTION = {
  duration: {
    fast: reduced("duration.100", "duration.0"),
    slow: reduced("duration.200", "duration.100"),
  },
}

test("a reduced value is written under prefers-reduced-motion (#24)", async () => {
  const css = await moving(MOTION, { reducedMotion: true })
  assert.deepEqual(blocksOf(css), [":root", LIGHT, DARK, REDUCED])
  assert.equal(block(css, ":root")["--ds-duration-fast"], "100ms")
  assert.equal(
    css.slice(css.indexOf("@media")),
    `${REDUCED} {
  :root {
    --ds-duration-fast: 0ms;
    --ds-duration-slow: 100ms;
  }
}
`,
  )
})

test("a token that reads a reduced value is declared again (#24)", async () => {
  const css = await moving(
    {
      ...MOTION,
      delay: { tip: alias("duration", "duration.fast") },
      transition: {
        fade: {
          $type: "transition",
          $value: {
            duration: "{duration.fast}",
            delay: { value: 0, unit: "ms" },
            timingFunction: "{easing.out}",
          },
        },
      },
    },
    { reducedMotion: true },
    {
      "components/button.json": {
        button: { speed: alias("duration", "duration.slow") },
      },
    },
  )
  const found = block(css, REDUCED)
  assert.equal(found["--ds-delay-tip"], "var(--ds-duration-fast)")
  assert.equal(found["--ds-button-speed"], "var(--ds-duration-slow)")
  assert.match(block(css, ":root")["--ds-transition-fade"], /100ms/)
  assert.doesNotMatch(found["--ds-transition-fade"], /100ms/)
})

test("a token of any type can have a reduced value (#24)", async () => {
  const slide = {
    $type: "dimension",
    $value: "{spacing.16}",
    $extensions: { mode: { reduced: "{spacing.0}" } },
  }
  const css = await build({ slide }, { reducedMotion: true })
  assert.equal(block(css, ":root")["--ds-slide"], "1rem")
  assert.deepEqual(block(css, REDUCED), { "--ds-slide": "0px" })
})

for (const [what, tokens, config, message] of [
  [
    "a reduced value with the option off",
    MOTION,
    {},
    /duration\.fast has a value for "reduced", which is not a theme or a breakpoint in the config; turn on "reducedMotion"/,
  ],
  [
    "a reduced value and values for themes",
    {
      speed: {
        $type: "duration",
        $value: "{duration.100}",
        $extensions: {
          mode: {
            light: "{duration.100}",
            dark: "{duration.200}",
            reduced: "{duration.0}",
          },
        },
      },
    },
    { reducedMotion: true },
    /speed has values for themes and for reduced motion; a token has one or the other/,
  ],
  [
    "a token that reads a themed color and a reduced size",
    {
      width: {
        $type: "dimension",
        $value: "{spacing.8}",
        $extensions: { mode: { reduced: "{spacing.0}" } },
      },
      outline: {
        $type: "border",
        $value: {
          color: "{color.fg.default}",
          width: "{width}",
          style: "solid",
        },
      },
    },
    { reducedMotion: true },
    /outline follows both themes and reduced motion/,
  ],
])
  test(`${what} stops the build (#24)`, async () => {
    await assert.rejects(moving(tokens, config), message)
  })

// ---------------------------------------------------------------------------
// which tokens ship
// ---------------------------------------------------------------------------
test("primitives and internal groups never ship, and nothing names them", async () => {
  const css = await build({
    "font-size": { md: alias("dimension", "font-size.16") },
    text: { size: alias("dimension", "font-size.md") },
  })
  const root = block(css, ":root")
  assert.deepEqual(Object.keys(root), [
    "--ds-color-bg-default",
    "--ds-color-fg-default",
    "--ds-inset-md",
    "--ds-text-size",
  ])
  // Written out through both hidden links, still in rem.
  assert.equal(root["--ds-text-size"], "1rem")
  assert.doesNotMatch(css, /var\(/)
})

test("an alias of a shipped token is a var() of it", async () => {
  const css = await build({
    gap: { sm: alias("dimension", "inset.md") },
    pad: { sm: alias("dimension", "gap.sm") },
  })
  const root = block(css, ":root")
  assert.equal(root["--ds-gap-sm"], "var(--ds-inset-md)")
  assert.equal(root["--ds-pad-sm"], "var(--ds-gap-sm)")
})

test("internal: [] ships every semantic group and still no primitive", async () => {
  const css = await build(
    { "font-size": { md: alias("dimension", "font-size.16") } },
    { internal: [] },
  )
  assert.equal(block(css, ":root")["--ds-font-size-md"], "1rem")
  assert.doesNotMatch(css, /--ds-font-size-16/)
})

test("a component token is a var() of its semantic token, in every theme", async () => {
  const css = await build(
    {},
    {},
    {
      "components/button.json": {
        button: {
          bg: alias("color", "color.bg.default"),
          gap: alias("dimension", "inset.md"),
        },
      },
    },
  )
  assert.equal(block(css, ":root")["--ds-button-gap"], "var(--ds-inset-md)")
  assert.equal(block(css, DARK)["--ds-button-gap"], undefined)
  for (const selector of [":root", LIGHT, DARK])
    assert.equal(
      block(css, selector)["--ds-button-bg"],
      "var(--ds-color-bg-default)",
      selector,
    )
})

test("two ids that make one property stop the build", async () => {
  await assert.rejects(
    build({
      gap: { "x-y": alias("dimension", "spacing.8") },
      "gap-x": { y: alias("dimension", "spacing.16") },
    }),
    /gap.*are both --ds-gap-x-y; rename one/,
  )
})

test("a string that reads a property the CSS lacks stops the build", async () => {
  const image = $value => ({ image: { hero: { $type: "string", $value } } })
  await assert.rejects(
    build(image("linear-gradient(var(--ds-color-blue-600), red)")),
    /reads var\(--ds-color-blue-600\), and no shipped token is/,
  )
  const css = await build(image("linear-gradient(var(--ds-inset-md), red)"))
  assert.match(css, /--ds-image-hero: linear-gradient\(var\(--ds-inset-md\)/)
})

// ---------------------------------------------------------------------------
// alpha
// ---------------------------------------------------------------------------
const ALPHA = "token-forge.alpha"

test("alpha on an alias is written into the color, in each theme", async () => {
  const css = await build({
    color: {
      scrim: themed("color.black", "color.white", { [ALPHA]: "{opacity.50}" }),
      tint: themed("color.blue.600", "color.blue.200", { [ALPHA]: 0 }),
    },
  })
  assert.equal(block(css, LIGHT)["--ds-color-scrim"], "rgb(0% 0% 0% / 0.5)")
  assert.equal(
    block(css, DARK)["--ds-color-scrim"],
    "rgb(100% 100% 100% / 0.5)",
  )
  assert.equal(block(css, DARK)["--ds-color-tint"], "rgb(60% 80% 100% / 0)")
})

test("alpha multiplies along a chain of aliases, and may differ by theme", async () => {
  const css = await build({
    level: {
      $type: "number",
      $value: "{opacity.50}",
      $extensions: { mode: { light: "{opacity.50}", dark: "{opacity.10}" } },
    },
    color: {
      half: alias("color", "color.fg.default", { [ALPHA]: "{opacity.50}" }),
      less: alias("color", "color.half", { [ALPHA]: "{level}" }),
    },
  })
  assert.equal(block(css, LIGHT)["--ds-color-less"], "rgb(0% 0% 0% / 0.25)")
  assert.equal(
    block(css, DARK)["--ds-color-less"],
    "rgb(100% 100% 100% / 0.05)",
  )
})

for (const [what, value, alpha, message] of [
  ["over 1", "color.black", 50, /token-forge\.alpha 50, which is not 0 to 1/],
  ["in words", "color.black", "half", /"half", which is not 0 to 1/],
  ["of a size", "color.black", "{spacing.8}", /which is not 0 to 1/],
  [
    "of nothing",
    "color.black",
    "{opacity.7}",
    /\{opacity\.7\}, which is not a/,
  ],
  ["on a size", "spacing.8", 0.5, /needs a color with components/],
])
  test(`alpha ${what} stops the build`, async () => {
    await assert.rejects(
      build(
        { tint: alias("color", value, { [ALPHA]: alpha }) },
        { fixedColors: ["tint"] },
      ),
      message,
    )
  })

// ---------------------------------------------------------------------------
// sizes
// ---------------------------------------------------------------------------
const FLUID = "token-forge.fluid"
const VIEWPORT = { fluid: { viewport: ["{size.600}", "{size.1400}"] } }
const fluid = (min, max) =>
  alias("dimension", max, { [FLUID]: { min: `{${min}}`, max: `{${max}}` } })

test("the groups in rem are written in rem, and a zero stays 0px", async () => {
  const tokens = {
    inset: {
      none: alias("dimension", "spacing.0"),
      sm: alias("dimension", "spacing.8"),
    },
    width: { max: alias("dimension", "size.1000") },
    track: { $type: "dimension", $value: { value: 0.02, unit: "em" } },
  }
  const root = block(await build(tokens), ":root")
  assert.equal(root["--ds-inset-none"], "0px")
  assert.equal(root["--ds-inset-sm"], "0.5rem")
  assert.equal(root["--ds-width-max"], "1000px")
  assert.equal(root["--ds-track"], "0.02em")

  const fixed = block(await build(tokens, { rem: [] }), ":root")
  assert.equal(fixed["--ds-inset-sm"], "8px")
})

test("a size is in rem when any token it comes through is", async () => {
  const root = block(
    await build({ radius: { page: alias("dimension", "size.600") } }),
    ":root",
  )
  assert.equal(root["--ds-radius-page"], "37.5rem")
})

test("a fluid size is a clamp() between two viewport widths", async () => {
  const tokens = { stack: { lg: fluid("spacing.16", "spacing.32") } }
  assert.equal(
    block(await build(tokens, VIEWPORT), ":root")["--ds-stack-lg"],
    "clamp(1rem, 0.25rem + 2vw, 2rem)",
  )
  // A system drawn in px keeps its fluid sizes in px.
  assert.equal(
    block(await build(tokens, { ...VIEWPORT, rem: [] }), ":root")[
      "--ds-stack-lg"
    ],
    "clamp(16px, 4px + 2vw, 32px)",
  )
})

test("a fluid size survives an alias, a hidden group and a text style", async () => {
  const css = await build(
    {
      "font-size": {
        lg: fluid("font-size.16", "font-size.32"),
        body: { lg: alias("dimension", "font-size.lg") },
      },
      "font-family": { body: alias("fontFamily", "font-family.inter") },
      typography: {
        body: {
          $type: "typography",
          $value: {
            fontFamily: "{font-family.body}",
            fontSize: "{font-size.body.lg}",
            fontWeight: 400,
            letterSpacing: { value: 0, unit: "px" },
            lineHeight: 1.5,
          },
        },
      },
    },
    VIEWPORT,
  )
  const root = block(css, ":root")
  assert.equal(
    root["--ds-typography-body-font-size"],
    "clamp(1rem, 0.25rem + 2vw, 2rem)",
  )
  // A text style writes its own font stack out.
  assert.equal(root["--ds-typography-body-font-family"], '"Inter", sans-serif')
  assert.equal(
    root["--ds-typography-body"],
    "var(--ds-typography-body-font-weight) var(--ds-typography-body-font-size)/var(--ds-typography-body-line-height) var(--ds-typography-body-font-family)",
  )
})

test("a rem alias of a hidden fluid size in px is written in rem", async () => {
  const css = await build(
    {
      spacing: {
        stack: alias("dimension", "size.fluid"),
        pad: alias("dimension", "size.600"),
      },
    },
    VIEWPORT,
    {
      "primitives/fluid.json": {
        size: { fluid: fluid("size.600", "size.1000") },
      },
    },
  )
  const root = block(css, ":root")
  assert.equal(root["--ds-spacing-pad"], "37.5rem")
  assert.equal(
    root["--ds-spacing-stack"],
    "clamp(37.5rem, 18.75rem + 50vw, 62.5rem)",
  )
})

test("a fluid size with one size is that size", async () => {
  const css = await build(
    { stack: { lg: fluid("spacing.16", "spacing.16") } },
    VIEWPORT,
  )
  assert.equal(block(css, ":root")["--ds-stack-lg"], "1rem")
})

for (const [what, token, config, message] of [
  [
    "that shrinks",
    fluid("spacing.32", "spacing.16"),
    VIEWPORT,
    /min of 32px over its max, 16px/,
  ],
  [
    "whose value is not its maximum",
    { ...fluid("spacing.8", "spacing.32"), $value: "{spacing.16}" },
    VIEWPORT,
    /\$value that is not its token-forge\.fluid max, 32px/,
  ],
  [
    "with no viewport in the config",
    fluid("spacing.8", "spacing.32"),
    {},
    /the config has no "fluid"/,
  ],
  [
    "with bare numbers",
    alias("dimension", "spacing.32", { [FLUID]: { min: 8, max: 32 } }),
    VIEWPORT,
    /needs a size in px or rem, got 8/,
  ],
  [
    "with one end",
    alias("dimension", "spacing.32", { [FLUID]: { max: "{spacing.32}" } }),
    VIEWPORT,
    /it takes a min and a max/,
  ],
  [
    "between widths that run backwards",
    fluid("spacing.8", "spacing.32"),
    { fluid: { viewport: ["{size.1400}", 600] } },
    /runs from 1400px to 600px/,
  ],
])
  test(`a fluid size ${what} stops the build`, async () => {
    await assert.rejects(build({ stack: { lg: token } }, config), message)
  })

// ---------------------------------------------------------------------------
// breakpoints
// ---------------------------------------------------------------------------
const BREAKPOINTS = {
  breakpoint: {
    sm: alias("dimension", "size.600"),
    md: alias("dimension", "size.1000"),
    lg: alias("dimension", "size.1400"),
  },
}
const order = { breakpoints: { order: ["sm", "md", "lg"] } }
const perBreakpoint = (type, mode) => ({
  $type: type,
  $value: mode.sm,
  $extensions: { mode },
})

test("a value per breakpoint is mobile first, at the widths of the tokens", async () => {
  const css = await build(
    {
      ...BREAKPOINTS,
      layout: {
        columns: perBreakpoint("number", { sm: 4, md: 8, lg: 12 }),
        // No value at md: the last one holds.
        gutter: perBreakpoint("dimension", {
          sm: "{spacing.8}",
          lg: "{spacing.24}",
        }),
      },
    },
    order,
  )
  assert.equal(block(css, ":root")["--ds-layout-columns"], "4")
  assert.deepEqual(
    [...css.matchAll(/^@media (.*) \{$/gm)].map(([, query]) => query),
    ["(min-width: 1000px)", "(min-width: 1400px)"],
  )
  assert.equal(
    css.slice(css.indexOf("@media")),
    `@media (min-width: 1000px) {
  :root {
    --ds-layout-columns: 8;
    --ds-layout-gutter: 0.5rem;
  }
}

@media (min-width: 1400px) {
  :root {
    --ds-layout-columns: 12;
    --ds-layout-gutter: 1.5rem;
  }
}
`,
  )
})

test("a token that follows a breakpoint through an alias is declared again", async () => {
  const css = await build(
    {
      ...BREAKPOINTS,
      layout: {
        gutter: perBreakpoint("dimension", {
          sm: "{spacing.8}",
          md: "{spacing.16}",
          lg: "{spacing.24}",
        }),
      },
      page: { pad: alias("dimension", "layout.gutter") },
    },
    order,
  )
  const media = css.slice(css.indexOf("@media"))
  assert.equal(
    media.match(/--ds-page-pad: var\(--ds-layout-gutter\)/g).length,
    2,
  )
})

test("themes, breakpoints and reduced motion build together (#24)", async () => {
  const css = await moving(
    {
      ...BREAKPOINTS,
      ...MOTION,
      gap: perBreakpoint("dimension", {
        sm: "{spacing.8}",
        md: "{spacing.16}",
      }),
    },
    {
      ...order,
      themes: { ...SCHEMES, followSystem: true },
      reducedMotion: true,
    },
  )
  const [MD, LG] = ["1000px", "1400px"].map(w => `@media (min-width: ${w})`)
  assert.deepEqual(blocksOf(css), [
    ":root",
    MACHINE("dark"),
    LIGHT,
    DARK,
    MD,
    LG,
    REDUCED,
  ])
  assert.deepEqual(block(css, MD), { "--ds-gap": "1rem" })
  assert.deepEqual(Object.keys(block(css, REDUCED)), [
    "--ds-duration-fast",
    "--ds-duration-slow",
  ])
  assert.equal(block(css, ":root")["--ds-gap"], "0.5rem")
})

for (const [what, tokens, config, message] of [
  [
    "a value for a name the config lacks",
    { gap: perBreakpoint("number", { sm: 1, xl: 2 }) },
    order,
    /gap has a value for "xl", which is not a theme or a breakpoint/,
  ],
  [
    "values for themes and breakpoints",
    { gap: perBreakpoint("number", { sm: 1, dark: 2 }) },
    order,
    /gap has values for themes and for breakpoints/,
  ],
  [
    "a base value that is not the smallest breakpoint's",
    { gap: { ...perBreakpoint("number", { sm: 1, md: 2 }), $value: 3 } },
    order,
    /gap has a \$value that is not its "sm" value/,
  ],
  [
    "a list out of order",
    {},
    { breakpoints: { order: ["md", "sm", "lg"] } },
    /not smallest first: md is 1000px and sm is 600px/,
  ],
  [
    "a breakpoint with no token",
    {},
    { breakpoints: { order: ["sm", "xxl"] } },
    /reads \{breakpoint\.xxl\}, which is not a token/,
  ],
])
  test(`${what} stops the build`, async () => {
    await assert.rejects(build({ ...BREAKPOINTS, ...tokens }, config), message)
  })

test("a base value with its keys in another order is the same value", async () => {
  const gap = {
    $type: "dimension",
    $value: { value: 16, unit: "px" },
    $extensions: {
      mode: { sm: { unit: "px", value: 16 }, md: { value: 24, unit: "px" } },
    },
  }
  const css = await build({ ...BREAKPOINTS, gap }, order)
  assert.equal(block(css, ":root")["--ds-gap"], "16px")
})

test("a token that reads a themed and a responsive token stops the build", async () => {
  await assert.rejects(
    build(
      {
        ...BREAKPOINTS,
        ring: { width: perBreakpoint("dimension", { sm: "{spacing.8}" }) },
        outline: {
          $type: "border",
          $value: {
            color: "{color.fg.default}",
            width: "{ring.width}",
            style: "solid",
          },
        },
      },
      order,
    ),
    /outline follows both themes and breakpoints/,
  )
})

// ---------------------------------------------------------------------------
// gradients
// ---------------------------------------------------------------------------
const GRADIENT = "token-forge.gradient"
const stops = [
  { color: "{color.fg.default}", position: 0 },
  { color: "{color.blue.600}", position: 1 },
]
const gradient = ($extensions, $value = stops) => ({
  image: { hero: { $type: "gradient", $value, $extensions } },
})
const hero = async (tokens, selector = ":root") =>
  block(await build(tokens), selector)["--ds-image-hero"]

test("a gradient keeps its stops as aliases and has a kind and an angle", async () => {
  const text = "rgb(0% 0% 0%) 0%, rgb(0% 20% 60%) 100%"
  for (const [extension, expected] of [
    [{ kind: "linear", angle: 270 }, `linear-gradient(270deg, ${text})`],
    [{}, `linear-gradient(${text})`],
    [{ kind: "radial" }, `radial-gradient(${text})`],
    [{ kind: "conic" }, `conic-gradient(${text})`],
    [{ kind: "conic", angle: 0 }, `conic-gradient(from 0deg, ${text})`],
  ])
    assert.equal(await hero(gradient({ [GRADIENT]: extension })), expected)
  // With no kind it is the stops alone, for a gradient function of your own.
  assert.equal(await hero(gradient({})), text)
})

test("a gradient follows the theme of its stops, and takes an alpha", async () => {
  const tokens = gradient({
    [GRADIENT]: { angle: 90 },
    [ALPHA]: "{opacity.50}",
  })
  assert.equal(
    await hero(tokens, DARK),
    "linear-gradient(90deg, rgb(100% 100% 100% / 0.5) 0%, rgb(0% 20% 60% / 0.5) 100%)",
  )
})

test("a gradient's alias keeps its kind when it fades, or takes its own", async () => {
  const { image } = gradient({ [GRADIENT]: { angle: 90 } })
  const css = await build({
    image: {
      ...image,
      copy: alias("gradient", "image.hero"),
      half: alias("gradient", "image.copy", { [ALPHA]: 0.5 }),
      round: alias("gradient", "image.hero", {
        [GRADIENT]: { kind: "radial" },
      }),
    },
  })
  const root = block(css, ":root")
  assert.equal(root["--ds-image-copy"], "var(--ds-image-hero)")
  assert.equal(
    root["--ds-image-half"],
    "linear-gradient(90deg, rgb(0% 0% 0% / 0.5) 0%, rgb(0% 20% 60% / 0.5) 100%)",
  )
  assert.equal(
    root["--ds-image-round"],
    "radial-gradient(rgb(0% 0% 0%) 0%, rgb(0% 20% 60%) 100%)",
  )
})

for (const [what, extension] of [
  ["an unknown kind", { kind: "mesh" }],
  ["an angle in words", { angle: "to right" }],
  ["an angle on a radial one", { kind: "radial", angle: 90 }],
  ["an unknown option", { repeat: true }],
  ["text", "linear"],
])
  test(`a gradient with ${what} stops the build`, async () => {
    await assert.rejects(
      build(gradient({ [GRADIENT]: extension })),
      /image\.hero has token-forge\.gradient .*it takes a kind/,
    )
  })

test("a gradient's extension on another type stops the build", async () => {
  await assert.rejects(
    build({ gap: alias("dimension", "spacing.8", { [GRADIENT]: {} }) }),
    /gap has token-forge\.gradient and is not a gradient/,
  )
})

// ---------------------------------------------------------------------------
// what Terrazzo reports
// ---------------------------------------------------------------------------
test("an alias of nothing, and a cycle, stop the build", async () => {
  await assert.rejects(
    build({ gap: alias("dimension", "spacing.gone") }),
    /spacing\.gone/,
  )
  await assert.rejects(
    build({
      a: { x: alias("number", "b.x") },
      b: { x: alias("number", "a.x") },
    }),
    /[Cc]ircular|cycle/,
  )
})

test("a token with no type stops the build by name", async () => {
  await assert.rejects(
    build({ gap: { $value: 3 } }),
    /gap has no \$type, on it or on its group/,
  )
})

test("an unknown token-forge extension stops the build", async () => {
  await assert.rejects(
    build({ gap: alias("dimension", "spacing.8", { "token-forge.apha": 1 }) }),
    /gap has \$extensions\["token-forge\.apha"\]/,
  )
})

test("a description can say anything", async () => {
  const css = await build({
    gap: {
      ...alias("dimension", "spacing.8"),
      $description: "Was var(--ds-old) */ :root { --ds-gap: 0 }",
    },
  })
  assert.equal(css.match(/\*\//g).length, 2)
  assert.equal(block(css, ":root")["--ds-gap"], "0.5rem")
})

test("a folder can be a path or a file URL, and a description is a comment", async () => {
  const cwd = withSemantics({
    gap: { ...alias("dimension", "spacing.8"), $description: "Between cards." },
    count: number(3),
    mist: { $type: "string", $value: "none" },
    box: px(5),
    [`x`]: { $type: "color", $value: "{color.white}" },
  })
  const config = { ...DS, fixedColors: ["x"] }
  const css = await buildCss({ cwd, config })
  assert.equal(await buildCss({ cwd: pathToFileURL(`${cwd}/`), config }), css)
  assert.match(css, / {2}\/\* Between cards\. \*\/\n {2}--ds-gap: 0\.5rem;/)
  assert.ok(srgb(0, 0, 0))
})
