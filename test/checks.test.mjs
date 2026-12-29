import assert from "node:assert/strict"
import { test } from "node:test"

import { buildCss } from "../src/index.mjs"
import {
  alias,
  color,
  DURATIONS,
  px,
  reduced,
  srgb,
  themed,
  transition,
  withSemantics,
} from "./helpers/project.mjs"

const check = (tokens, config, files) =>
  buildCss({
    cwd: withSemantics(tokens, files),
    config: { prefix: "ds", ...config },
  })
const stops = (name, message, ...input) =>
  test(name, async () => {
    await assert.rejects(check(...input), message)
  })
const primitives = tokens => ({ "primitives/more.json": tokens })
const pair = (foreground, background, more) => ({
  contrast: [{ foreground, background, ...more }],
})

// ---------------------------------------------------------------------------
// contrast
// ---------------------------------------------------------------------------
test("a contrast pair passes when it passes in every theme", async () => {
  await check({}, pair("color.fg.default", "color.bg.default"))
})

test("a failed pair is named with its theme, and every theme is reported", async () => {
  const muted = {
    color: {
      faint: themed("color.gray.200", "color.gray.800"),
      half: themed("color.black", "color.gray.800"),
    },
  }
  const grays = primitives({
    color: {
      gray: { 200: color(0.8, 0.8, 0.8), 800: color(0.2, 0.2, 0.2) },
    },
  })
  await assert.rejects(
    check(muted, pair("color.faint", "color.bg.default"), grays),
    ({ message }) => {
      assert.match(
        message,
        /color\.faint on color\.bg\.default failed in light/,
      )
      assert.match(message, /color\.faint on color\.bg\.default failed in dark/)
      return true
    },
  )
  await assert.rejects(
    check(muted, pair("color.half", "color.bg.default"), grays),
    ({ message }) => {
      assert.match(message, /failed in dark/)
      assert.doesNotMatch(message, /failed in light/)
      return true
    },
  )
})

test("large text passes at 3 to 1", async () => {
  const tokens = {
    color: { note: themed("color.gray.500", "color.white") },
  }
  const files = primitives({ color: { gray: { 500: color(0.5, 0.5, 0.5) } } })
  await check(
    tokens,
    pair("color.note", "color.bg.default", { largeText: true }),
    files,
  )
  await assert.rejects(
    check(tokens, pair("color.note", "color.bg.default"), files),
    /failed in light/,
  )
})

stops(
  "a see-through color in a pair stops the build",
  /"contrast" names color\.veil, which is see-through in light/,
  {
    color: {
      veil: themed("color.black", "color.white", { "token-forge.alpha": 0.5 }),
    },
  },
  pair("color.veil", "color.bg.default"),
)
stops(
  "a pair that names no token stops the build",
  /"contrast" names color\.gone, which is not a token/,
  {},
  pair("color.gone", "color.bg.default"),
)

// ---------------------------------------------------------------------------
// text size
// ---------------------------------------------------------------------------
const textStyle = fontSize => ({
  typography: {
    note: {
      $type: "typography",
      $value: {
        fontFamily: "{font-family.inter}",
        fontSize,
        fontWeight: 400,
        lineHeight: 1.5,
        letterSpacing: { value: 0, unit: "px" },
      },
    },
  },
})
const small = { min: "{font-size.10}", max: "{font-size.16}" }
const FLUID = { fluid: { viewport: [600, 1400] } }
const ten = primitives({ "font-size": { 10: px(10) } })

test("a text style at 12px passes", async () => {
  await check(textStyle("{font-size.12}"))
})
stops(
  "a text style under 12px stops the build",
  /min-font-size/,
  textStyle("{font-size.10}"),
  {},
  ten,
)
stops(
  "a text style whose size shrinks under 12px stops the build",
  /typography\.note is 10px on a narrow screen/,
  {
    ...textStyle("{text.fluid}"),
    text: {
      fluid: alias("dimension", "font-size.16", { "token-forge.fluid": small }),
    },
  },
  FLUID,
  ten,
)
stops(
  "a font size that shrinks under 12px stops the build with no text style",
  /font-size\.md is 10px on a narrow screen/,
  {
    "font-size": {
      md: alias("dimension", "font-size.16", { "token-forge.fluid": small }),
    },
  },
  FLUID,
  ten,
)

// ---------------------------------------------------------------------------
// tiers
// ---------------------------------------------------------------------------
stops(
  "a primitive that aliases a semantic token stops the build",
  /color\.brand is a primitive and aliases \{color\.fg\.default\}, a semantic token/,
  {},
  {},
  primitives({ color: { brand: alias("color", "color.fg.default") } }),
)
stops(
  "a primitive with a value per theme stops the build",
  /color\.brand is a primitive with values per mode/,
  {},
  {},
  primitives({ color: { brand: themed("color.black", "color.white") } }),
)
for (const [type, name, $value] of [
  ["color", "color", srgb(1, 0, 0)],
  ["fontFamily", "font family", ["Inter"]],
  ["cubicBezier", "easing curve", [0, 0, 1, 1]],
])
  stops(
    `a semantic ${name} with a value of its own stops the build`,
    new RegExp(`own holds a ${name} of its own`),
    { own: { $type: type, $value } },
    { fixedColors: ["o*"] },
  )

// ---------------------------------------------------------------------------
// themes
// ---------------------------------------------------------------------------
const brand = { color: { brand: alias("color", "color.blue.600") } }
stops(
  "a color with one value for every theme stops the build",
  /color\.brand has one value for every theme; give it "light" and "dark" values/,
  brand,
)
test("a color in fixedColors has one value", async () => {
  assert.match(
    await check(brand, { fixedColors: ["color.brand"] }),
    /--ds-color-brand/,
  )
})
stops(
  "a fixed color with a value per theme stops the build",
  /color\.bg\.default is listed in "fixedColors" and has a value per theme/,
  {},
  { fixedColors: ["color.bg.default"] },
)
stops(
  "a color with a value for one theme only stops the build",
  /color\.half.*"dark"/,
  {
    color: {
      half: {
        $type: "color",
        $value: "{color.black}",
        $extensions: { mode: { light: "{color.black}" } },
      },
    },
  },
)

for (const option of ["fixedColors", "rem", "internal"])
  stops(
    `an id in "${option}" that matches no token stops the build`,
    new RegExp(`"${option}" names gone\\.\\*, and no token matches it`),
    {},
    { [option]: ["gone.*"] },
  )

// ---------------------------------------------------------------------------
// Terrazzo's rules
// ---------------------------------------------------------------------------
stops(
  "a color outside srgb stops the build",
  /colorspace/,
  {},
  {},
  primitives({
    color: {
      neon: {
        $type: "color",
        $value: { colorSpace: "display-p3", components: [0, 1, 0] },
      },
    },
  }),
)
stops("an id that is not kebab-case stops the build", /consistent-naming/, {
  innerGap: alias("dimension", "spacing.8"),
})
stops(
  "a color with a missing component stops the build",
  /color/,
  {},
  {},
  primitives({
    color: {
      odd: {
        $type: "color",
        $value: { colorSpace: "srgb", components: [0, 1] },
      },
    },
  }),
)
stops(
  "a size with no unit stops the build",
  /dimension/i,
  {},
  {},
  primitives({ gap: { odd: { $type: "dimension", $value: 8 } } }),
)

test("every failed check is reported at once", async () => {
  await assert.rejects(
    check(brand, { rem: ["gone"], fixedColors: ["color.bg.default"] }),
    ({ message }) => {
      for (const part of [
        "color.brand has one",
        '"rem" names gone',
        "color.bg.default is listed",
      ])
        assert.ok(message.includes(part), part)
      return true
    },
  )
})

// ---------------------------------------------------------------------------
// reduced motion
// ---------------------------------------------------------------------------
const MOTION = { reducedMotion: true }
for (const [what, tokens, id] of [
  [
    "a duration",
    { duration: { slow: alias("duration", "duration.200") } },
    "duration\\.slow",
  ],
  [
    "a duration outside the duration group, typed by its alias",
    { tip: { delay: { $value: "{duration.100}" } } },
    "tip\\.delay",
  ],
  [
    "a transition",
    { transition: { fade: transition("{duration.100}") } },
    "transition\\.fade",
  ],
])
  stops(
    `${what} with no reduced value stops the build (#24)`,
    new RegExp(`${id} has no "reduced" value`),
    tokens,
    MOTION,
    DURATIONS,
  )

const FAST = { fast: reduced("duration.100", "duration.0") }
stops(
  "a transition with only a reduced delay stops the build (#24)",
  /transition\.fade has no "reduced" value/,
  {
    duration: FAST,
    transition: {
      fade: {
        $type: "transition",
        $value: {
          ...transition("{duration.200}").$value,
          delay: "{duration.fast}",
        },
      },
    },
  },
  MOTION,
  DURATIONS,
)

const perTheme = {
  $type: "duration",
  $value: "{duration.100}",
  $extensions: { mode: { light: "{duration.100}", dark: "{duration.200}" } },
}
stops(
  "a duration with a value per theme is told what it can have (#24)",
  /duration\.slow has no "reduced" value, and follows themes; with "reducedMotion" on it has one value and a reduced one/,
  { duration: { slow: perTheme } },
  MOTION,
  DURATIONS,
)

// Contrast is checked in each theme, which a reduced color would get around.
for (const [what, themes] of [
  ["a color", undefined],
  ["a color in a project with one theme", { names: ["light"] }],
])
  test(`${what} with a reduced value stops the build (#24)`, async () => {
    const files = { "semantics/base.json": {} }
    await assert.rejects(
      check(
        { color: { ink: reduced("color.black", "color.white", "color") } },
        { ...MOTION, themes, fixedColors: ["color.ink"] },
        files,
      ),
      /color\.ink is a color, and follows reduced motion; a color follows the theme/,
    )
  })

test("every duration with no reduced value is named, and no other (#24)", async () => {
  const duration = {
    fast: reduced("duration.100", "duration.0"),
    base: alias("duration", "duration.200"),
    slow: alias("duration", "duration.200"),
  }
  await assert.rejects(
    check({ duration }, MOTION, DURATIONS),
    ({ message }) => {
      assert.deepEqual(message.match(/duration\.\w+ has no "reduced"/g), [
        'duration.base has no "reduced"',
        'duration.slow has no "reduced"',
      ])
      return true
    },
  )
  // A project that does not ask is not checked.
  await check({ duration: { base: duration.base } }, {}, DURATIONS)
})

test("a duration takes its reduced value from the one it is an alias of (#24)", async () => {
  await check(
    {
      duration: { fast: reduced("duration.100", "duration.0") },
      delay: { tip: alias("duration", "duration.fast") },
      transition: { fade: transition("{duration.fast}") },
    },
    MOTION,
    DURATIONS,
  )
})

stops(
  "a reduced text size is checked too (#24)",
  /min-font-size.*typography\.note/s,
  {
    typography: {
      note: {
        $type: "typography",
        $value: {
          fontFamily: "{font-family.inter}",
          fontSize: "{note.size}",
          fontWeight: 400,
          lineHeight: 1.5,
          letterSpacing: { value: 0, unit: "px" },
        },
      },
    },
    note: {
      size: reduced("font-size.16", "spacing.8", "dimension"),
    },
  },
  MOTION,
)
