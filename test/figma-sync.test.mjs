import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { test } from "node:test"

import { defineConfig } from "../src/config.mjs"
import { createContext } from "../src/figma/context.mjs"
import { syncFigma, syncReport } from "../src/figma/index.mjs"
import { buildCss } from "../src/index.mjs"
import {
  alias,
  DURATIONS,
  number,
  px,
  reduced,
  srgb,
  themed,
  withSemantics,
} from "./helpers/project.mjs"

const config = {
  prefix: "ds",
  breakpoints: { order: ["sm", "md", "lg"] },
  fluid: { viewport: [600, 1400] },
  figma: {
    files: {
      base: { collections: { primitives: { tier: "primitives" } } },
      web: {
        collections: {
          theme: { group: "color", axis: "theme" },
          scale: {
            axis: "breakpoint",
            fluid: ["font-size"],
            single: ["stack"],
          },
          static: {},
        },
      },
    },
  },
}
const withFigma = more => ({
  ...config,
  ...more,
  figma: { ...config.figma, ...more?.figma },
})
const BREAKPOINTS = {
  breakpoint: {
    sm: alias("dimension", "size.600"),
    md: alias("dimension", "size.1000"),
    lg: alias("dimension", "size.1400"),
  },
}

// ---------------------------------------------------------------------------
// a snapshot, in as few words as a test needs
// ---------------------------------------------------------------------------
const NEWER = "2026-01-02T00:00:00Z"
const OLDER = "2026-01-01T00:00:00Z"
const to = (name, more) => ({ alias: name, collection: "primitives", ...more })
const snapshotOf = (collections = {}, more = {}) => ({
  file: "primitives" in collections ? "base" : "web",
  updatedAt: NEWER,
  collections: Object.entries(collections).map(([name, variables]) => ({
    name,
    modes: Object.keys(Object.values(variables)[0].values),
    variables: Object.entries(variables).map(([variable, value]) => ({
      name: variable,
      ...value,
    })),
  })),
  leftOut: [],
  textStyles: [],
  gradients: [],
  ...more,
})
const one = (type, value) => ({ type, values: { "Mode 1": value } })
const color = (light, dark) => ({ type: "COLOR", values: { light, dark } })
const each = (sm, md = sm, lg = md) => ({
  type: "FLOAT",
  values: Object.fromEntries(
    Object.entries({ sm, md, lg }).map(([name, value]) => [
      name,
      typeof value === "number" ? { number: value } : value,
    ]),
  ),
})

async function sync(tokens, snapshot, { files, ...options } = {}) {
  const cwd = withSemantics({ ...BREAKPOINTS, ...tokens }, files)
  const all = {
    cwd,
    config,
    snapshot,
    figmaUpdatedAt: NEWER,
    codeUpdatedAt: OLDER,
    write: true,
    ...options,
  }
  const result = await syncFigma(all)
  // What was written is what Figma holds, so a second run has nothing to do.
  if (result.written.length) {
    const again = await syncFigma(all)
    assert.deepEqual([again.changes, again.written], [[], []])
    assert.deepEqual(problemsOf({ result: again }), problemsOf({ result }))
  }
  const read = file =>
    JSON.parse(readFileSync(path.join(cwd, "tokens/json", file), "utf8"))
  return { cwd, result, more: read("semantics/more.json"), read }
}
const ids = list => list.map(({ id }) => id)
const problemsOf = ({ result }) =>
  Object.fromEntries(result.conflicts.map(({ id, problem }) => [id, problem]))
const nothing = ({ result }) =>
  assert.deepEqual(
    [result.changes, result.conflicts, result.written],
    [[], [], []],
  )

// ---------------------------------------------------------------------------
// colors
// ---------------------------------------------------------------------------
const BG = color(to("color/white"), to("color/black"))

test("a file that holds what the tokens hold changes nothing", async () => {
  nothing(await sync({}, snapshotOf({ theme: { "bg/default": BG } })))
  // The plain values an alias comes to are the same thing.
  const plain = color({ rgba: [1, 1, 1, 1] }, { rgba: [0, 0, 0.0001, 1] })
  nothing(await sync({}, snapshotOf({ theme: { "bg/default": plain } })))
})

test("a color changed in one theme changes that theme, and the default one $value", async () => {
  const dark = await sync(
    {},
    snapshotOf({
      theme: { "bg/default": color(to("color/white"), to("color/blue/600")) },
    }),
  )
  assert.deepEqual(dark.read("semantics/base.json").color.bg.default, {
    $type: "color",
    $value: "{color.white}",
    $extensions: { mode: { light: "{color.white}", dark: "{color.blue.600}" } },
  })
  assert.deepEqual(dark.result.changes, [
    {
      id: "color.bg.default",
      kind: "changed",
      tier: "semantic",
      file: "semantics/base.json",
      from: "light {color.white}, dark {color.black}",
      to: "light {color.white}, dark {color.blue.600}",
    },
  ])
  assert.deepEqual(dark.result.written, ["tokens/json/semantics/base.json"])

  const light = await sync(
    {},
    snapshotOf({
      theme: { "bg/default": color(to("color/blue/200"), to("color/black")) },
    }),
  )
  const { $value } = light.read("semantics/base.json").color.bg.default
  assert.equal($value, "{color.blue.200}")
})

test("a new color is written beside its group, and the build takes it", async () => {
  const { cwd, result, read } = await sync(
    {},
    snapshotOf({
      theme: {
        "bg/default": BG,
        // Of another variable in its own collection, itself new.
        "bg/raised": color(
          { alias: "bg/sunken", collection: "theme" },
          to("color/blue/600"),
        ),
        "bg/sunken": color(to("color/blue/200"), to("color/black")),
      },
    }),
  )
  assert.deepEqual(ids(result.changes), ["color.bg.raised", "color.bg.sunken"])
  assert.deepEqual(read("semantics/base.json").color.bg.raised, {
    $type: "color",
    $value: "{color.bg.sunken}",
    $extensions: {
      mode: { light: "{color.bg.sunken}", dark: "{color.blue.600}" },
    },
  })
  const css = await buildCss({ cwd, config })
  assert.match(css, /--ds-color-bg-raised: var\(--ds-color-bg-sunken\);/)
})

test("a plain color becomes the primitive that holds it, or is reported", async () => {
  const run = await sync(
    {},
    snapshotOf({
      theme: {
        "bg/default": color(
          { rgba: [0.6, 0.8, 1, 1] },
          { rgba: [0, 0.2, 0.6, 1] },
        ),
        "fg/default": color({ rgba: [0.1, 0.9, 0.1, 1] }, to("color/white")),
      },
    }),
  )
  assert.equal(
    run.result.changes[0].to,
    "light {color.blue.200}, dark {color.blue.600}",
  )
  assert.deepEqual(run.result.conflicts, [
    {
      id: "color.fg.default",
      problem: "holds #1ae61a, and no primitive is that value",
      code: "light {color.black}, dark {color.white}",
    },
  ])
})

test("a theme the config lacks, and one Figma lacks, are both reported", async () => {
  const sepia = {
    type: "COLOR",
    values: { light: to("color/blue/200"), sepia: to("color/black") },
  }
  const run = await sync(
    {},
    snapshotOf({ theme: { "bg/default": sepia, "bg/new": sepia } }),
  )
  // The theme Figma has no value for keeps code's.
  assert.equal(
    run.result.changes[0].to,
    "light {color.blue.200}, dark {color.black}",
  )
  assert.deepEqual(problemsOf(run), {
    "theme (sepia)": "is a mode that is not a theme in the config",
    "color.bg.new": 'has no value for the theme "dark"',
  })
})

test("a fixed color stays one value, and is new as one", async () => {
  const both = color(to("color/blue/600"), to("color/blue/600"))
  const { result, more } = await sync(
    { color: { brand: { main: alias("color", "color.blue.200") } } },
    snapshotOf({ theme: { "brand/main": both, "brand/alt": both } }),
    { config: withFigma({ fixedColors: ["color.brand"] }) },
  )
  assert.deepEqual(ids(result.changes), ["color.brand.main", "color.brand.alt"])
  assert.deepEqual(more.color.brand, {
    main: { $type: "color", $value: "{color.blue.600}" },
    alt: { $type: "color", $value: "{color.blue.600}" },
  })
})

// ---------------------------------------------------------------------------
// opacity
// ---------------------------------------------------------------------------
const ALPHA = "token-forge.alpha"
const scrim = amount => ({
  color: { scrim: themed("color.black", "color.black", { [ALPHA]: amount }) },
})
const black = opacity => to("color/black", { opacity })
const scrimOf = (light, dark = light) =>
  snapshotOf({ theme: { scrim: color(light, dark) } })

test("a color's own opacity is its token-forge.alpha", async () => {
  const half = scrimOf(black(to("opacity/50")))
  nothing(await sync(scrim("{opacity.50}"), half))
  const { more, result } = await sync(scrim("{opacity.10}"), half)
  assert.deepEqual(more.color.scrim.$extensions, {
    [ALPHA]: "{opacity.50}",
    mode: { light: "{color.black}", dark: "{color.black}" },
  })
  assert.match(result.changes[0].from, /, alpha \{opacity\.10\}$/)
})

test("an opacity typed into Figma is out of 100, and keeps an equal alias", async () => {
  nothing(await sync(scrim("{opacity.50}"), scrimOf(black({ number: 50 }))))
  nothing(
    await sync(
      scrim("{opacity.50}"),
      scrimOf({ rgba: [0, 0, 0, 1], opacity: { number: 50 } }),
    ),
  )
  nothing(await sync(scrim("{opacity.50}"), scrimOf({ rgba: [0, 0, 0, 0.5] })))
  const { more } = await sync(
    scrim("{opacity.50}"),
    scrimOf(black({ number: 20 })),
  )
  assert.equal(more.color.scrim.$extensions[ALPHA], 0.2)
  const plain = await sync(
    scrim("{opacity.50}"),
    scrimOf({ rgba: [0, 0, 0, 0.2] }),
  )
  assert.equal(plain.more.color.scrim.$value, "{color.black}")
  assert.equal(plain.more.color.scrim.$extensions[ALPHA], 0.2)
})

test("a color made solid in Figma loses its alpha", async () => {
  const { more } = await sync(scrim("{opacity.50}"), scrimOf(to("color/black")))
  assert.deepEqual(Object.keys(more.color.scrim.$extensions), ["mode"])
})

test("an opacity that cannot be read leaves the token alone", async () => {
  const run = await sync(scrim("{opacity.50}"), scrimOf(black({})))
  assert.deepEqual(run.result.changes, [])
  assert.deepEqual(problemsOf(run), {
    "color.scrim": "has an opacity that cannot be read",
  })
})

test("a different opacity per theme is reported, since a token has one", async () => {
  const run = await sync(
    scrim("{opacity.50}"),
    scrimOf(black({ number: 20 }), black({ number: 30 })),
  )
  assert.match(
    problemsOf(run)["color.scrim"],
    /^has a different opacity per mode/,
  )
})

test("an opacity variable is out of 100, and the token out of 1", async () => {
  const held = snapshotOf({
    primitives: {
      "opacity/10": { type: "FLOAT", values: { Value: { number: 10 } } },
      "opacity/50": { type: "FLOAT", values: { Value: { number: 60 } } },
      "opacity/75": { type: "FLOAT", values: { Value: { number: 75 } } },
    },
  })
  const { result, read } = await sync({}, held)
  assert.deepEqual(ids(result.changes), ["opacity.50", "opacity.75"])
  assert.deepEqual(read("primitives/base.json").opacity, {
    10: number(0.1),
    50: number(0.6),
    75: number(0.75),
  })
})

// ---------------------------------------------------------------------------
// sizes on a breakpoint collection
// ---------------------------------------------------------------------------
const FLUID = "token-forge.fluid"
const fluid = (min, max) =>
  alias("dimension", max, { [FLUID]: { min: `{${min}}`, max: `{${max}}` } })

test("a size with a value per breakpoint has a mode per breakpoint", async () => {
  const gutter = {
    $type: "dimension",
    $value: "{spacing.8}",
    $extensions: { mode: { sm: "{spacing.8}", lg: "{spacing.16}" } },
  }
  const tokens = { layout: { gutter, columns: number(4) } }
  // One left out holds the one before it, so this is what code has.
  nothing(
    await sync(
      tokens,
      snapshotOf({ scale: { "layout/gutter": each(8, 8, 16) } }),
    ),
  )
  const { more } = await sync(
    tokens,
    snapshotOf({
      scale: {
        "layout/gutter": each(8, 16, 24),
        "layout/columns": each(4, 8, 12),
      },
    }),
  )
  assert.deepEqual(more.layout, {
    gutter: {
      $type: "dimension",
      $value: "{spacing.8}",
      $extensions: {
        mode: { sm: "{spacing.8}", lg: "{spacing.24}", md: "{spacing.16}" },
      },
    },
    columns: {
      $type: "number",
      $value: 4,
      $extensions: { mode: { sm: 4, md: 8, lg: 12 } },
    },
  })
})

test("a fluid size is its first and last breakpoint", async () => {
  const tokens = {
    "font-size": { lg: fluid("font-size.16", "font-size.32") },
  }
  const step = (...values) =>
    snapshotOf({ scale: { "font-size/lg": each(...values) } })
  nothing(await sync(tokens, step(16, 24, 32)))
  nothing(
    await sync(
      tokens,
      step(to("font-size/16"), to("font-size/16"), to("font-size/32")),
    ),
  )
  const smaller = await sync(tokens, step(12, 24, 32))
  assert.deepEqual(
    smaller.more["font-size"].lg,
    fluid("font-size.12", "font-size.32"),
  )
  assert.equal(
    smaller.result.changes[0].from,
    "{font-size.32}, fluid from {font-size.16}",
  )

  // One size at both ends is a plain alias.
  const still = await sync(tokens, step(16))
  assert.deepEqual(
    still.more["font-size"].lg,
    alias("dimension", "font-size.16"),
  )
})

test("a new fluid size, and an alias of one, are written as such", async () => {
  const step = name => ({ alias: name, collection: "scale" })
  const { cwd, more } = await sync(
    { "font-size": { sm: alias("dimension", "font-size.12") } },
    snapshotOf({
      scale: {
        "font-size/lg": each(16, 24, 32),
        "font-size/title": each(step("font-size/lg")),
        "font-size/odd": each(17),
      },
    }),
  )
  assert.deepEqual(more["font-size"], {
    sm: alias("dimension", "font-size.12"),
    lg: fluid("font-size.16", "font-size.32"),
    title: alias("dimension", "font-size.lg"),
    odd: px(17),
  })
  await buildCss({ cwd, config })
})

test("an alias of a fluid size is left when Figma holds the same two ends", async () => {
  const tokens = {
    "font-size": {
      lg: fluid("font-size.16", "font-size.32"),
      title: alias("dimension", "font-size.lg"),
    },
  }
  const title = (...values) =>
    snapshotOf({ scale: { "font-size/title": each(...values) } })
  nothing(await sync(tokens, title(16, 24, 32)))
  const { more } = await sync(tokens, title(12, 24, 32))
  assert.deepEqual(
    more["font-size"].title,
    fluid("font-size.12", "font-size.32"),
  )
})

test("a size and the size it is an alias of can change together", async () => {
  const { result } = await sync(
    {
      "font-size": {
        lg: fluid("font-size.16", "font-size.32"),
        title: alias("dimension", "font-size.lg"),
      },
    },
    // Read before the one it follows, and not changed itself.
    snapshotOf({
      scale: {
        "font-size/title": each(16, 24, 32),
        "font-size/lg": each(12, 24, 32),
      },
    }),
  )
  assert.deepEqual(ids(result.changes), ["font-size.title", "font-size.lg"])
})

test("a single group takes the last breakpoint's value", async () => {
  const tokens = { stack: { md: alias("dimension", "spacing.16") } }
  nothing(
    await sync(tokens, snapshotOf({ scale: { "stack/md": each(8, 8, 16) } })),
  )
  const { more } = await sync(
    tokens,
    snapshotOf({ scale: { "stack/md": each(8, 8, 24) } }),
  )
  assert.deepEqual(more.stack.md, alias("dimension", "spacing.24"))
})

test("a one-value read keeps the token's other modes", async () => {
  // A collection with no axis: Figma holds the default theme's value.
  const read = value => snapshotOf({ static: { "color/bg/default": value } })
  nothing(await sync({}, read(one("COLOR", to("color/white")))))
  const { read: file } = await sync(
    {},
    read(one("COLOR", to("color/blue/200"))),
  )
  assert.deepEqual(
    file("semantics/base.json").color.bg.default,
    themed("color.blue.200", "color.black"),
  )
  // A single group: Figma's last breakpoint is the token's last one.
  const stack = {
    $type: "dimension",
    $value: "{spacing.8}",
    $extensions: { mode: { sm: "{spacing.8}", lg: "{spacing.16}" } },
  }
  const tokens = { stack: { md: stack } }
  nothing(
    await sync(tokens, snapshotOf({ scale: { "stack/md": each(8, 8, 16) } })),
  )
  const { more } = await sync(
    tokens,
    snapshotOf({ scale: { "stack/md": each(8, 8, 24) } }),
  )
  assert.deepEqual(more.stack.md.$extensions.mode, {
    sm: "{spacing.8}",
    lg: "{spacing.24}",
  })
  assert.equal(more.stack.md.$value, "{spacing.8}")
})

test("a one-value read keeps a fluid size's smaller end", async () => {
  const tokens = { "font-size": { lg: fluid("font-size.16", "font-size.32") } }
  const read = value =>
    snapshotOf({ static: { "font-size/lg": one("FLOAT", value) } })
  nothing(await sync(tokens, read({ number: 32 })))
  const { more } = await sync(tokens, read({ number: 12 }))
  assert.deepEqual(more["font-size"].lg, fluid("font-size.16", "font-size.12"))
})

test("a breakpoint Figma does not have keeps its value", async () => {
  const gutter = {
    $type: "dimension",
    $value: "{spacing.8}",
    $extensions: { mode: { md: "{spacing.24}", lg: "{spacing.32}" } },
  }
  const { more } = await sync(
    { layout: { gutter } },
    snapshotOf({
      scale: {
        "layout/gutter": {
          type: "FLOAT",
          values: { sm: { number: 8 }, lg: { number: 16 } },
        },
      },
    }),
  )
  assert.deepEqual(more.layout.gutter.$extensions.mode, {
    md: "{spacing.24}",
    lg: "{spacing.16}",
    sm: "{spacing.8}",
  })
})

test("a collection without the smallest breakpoint is reported", async () => {
  const run = await sync(
    {},
    snapshotOf({
      scale: { "inset/md": { type: "FLOAT", values: { md: { number: 8 } } } },
    }),
  )
  assert.deepEqual(problemsOf(run), {
    "inset.md": 'has no value for the smallest breakpoint, "sm"',
  })
})

// ---------------------------------------------------------------------------
// one-mode variables
// ---------------------------------------------------------------------------
const enter = [0, 0, 0.2, 1]

test("curves, durations, fonts and numbers are read in their token's type", async () => {
  const tokens = {
    easing: { enter: alias("cubicBezier", "easing.out") },
    duration: {
      fast: { $type: "duration", $value: { value: 0.15, unit: "s" } },
    },
    "font-family": { body: alias("fontFamily", "font-family.inter") },
    "z-index": { modal: number(10) },
  }
  const file = (curve, ms, family, z) =>
    snapshotOf({
      static: {
        "easing/enter": one("EASING", { cubicBezier: curve }),
        "duration/fast": one("TIMING", { durationMs: ms }),
        "font-family/body": one("STRING", { string: family }),
        "z-index/modal": one("FLOAT", { number: z }),
        "z-index/toast": one("FLOAT", { number: 20 }),
      },
    })
  const equal = await sync(tokens, file(enter, 150, "Inter", 10))
  assert.deepEqual(ids(equal.result.changes), ["z-index.toast"])
  assert.deepEqual(equal.more["z-index"].toast, number(20))

  const changed = await sync(tokens, file([0, 0, 0, 1], 200, "Roboto", 11))
  assert.deepEqual(ids(changed.result.changes), [
    "duration.fast",
    "z-index.modal",
    "z-index.toast",
  ])
  assert.deepEqual(changed.more.duration.fast.$value, {
    value: 200,
    unit: "ms",
  })
  assert.deepEqual(problemsOf(changed), {
    "easing.enter": "holds [0,0,0,1], and no primitive is that value",
    "font-family.body": 'holds ["Roboto"], and no primitive is that value',
  })
})

test("a reduced value stays, whichever collection the token is in (#24)", async () => {
  const collections = {
    theme: { axis: "theme" },
    scale: { axis: "breakpoint" },
    static: {},
  }
  const tokens = {
    duration: { fast: reduced("duration.100", "duration.0") },
  }
  const run = (name, ...ms) => {
    const modes = { theme: ["light", "dark"], scale: ["sm", "md", "lg"] }[name]
    const values = Object.fromEntries(
      (modes ?? ["Mode 1"]).map((mode, i) => [
        mode,
        { durationMs: ms[i] ?? ms[0] },
      ]),
    )
    return sync(
      tokens,
      snapshotOf({ [name]: { "duration/fast": { type: "TIMING", values } } }),
      {
        files: DURATIONS,
        config: {
          ...withFigma({ figma: { files: { web: { collections } } } }),
          reducedMotion: true,
        },
      },
    )
  }
  for (const name of Object.keys(collections)) {
    nothing(await run(name, 100))
    const { cwd, result, more } = await run(name, 200)
    assert.deepEqual(
      more.duration.fast,
      reduced("duration.200", "duration.0"),
      name,
    )
    assert.match(
      syncReport(result),
      /duration\.fast.*duration\.200.*reduced \{duration\.0\}/,
    )
    await buildCss({ cwd, config: { ...config, reducedMotion: true } })
  }
  for (const name of ["theme", "scale"])
    assert.match(
      problemsOf(await run(name, 100, 200))["duration.fast"],
      /has more than one value, and a value for reduced motion in code/,
    )
})

test("a duration Figma would leave with no reduced value is reported (#24)", async () => {
  const tokens = {
    duration: { fast: reduced("duration.100", "duration.0") },
    delay: { tip: alias("duration", "duration.fast") },
  }
  const timing = durationMs => one("TIMING", { durationMs })
  const snapshot = snapshotOf({
    static: { "delay/tip": timing(200), "duration/new": timing(200) },
  })
  const run = reducedMotion =>
    sync(
      reducedMotion
        ? tokens
        : {
            delay: tokens.delay,
            duration: { fast: alias("duration", "duration.100") },
          },
      snapshot,
      {
        files: DURATIONS,
        config: { ...config, reducedMotion },
      },
    )
  const { result, cwd } = await run(true)
  const problem = 'has no "reduced" value; give it one in code'
  assert.deepEqual(problemsOf({ result }), {
    "delay.tip": problem,
    "duration.new": problem,
  })
  assert.deepEqual(result.changes, [])
  await buildCss({ cwd, config: { ...config, reducedMotion: true } })
  assert.deepEqual(problemsOf(await run(false)), {})
})

test("a mode the config picks is the one that is read", async () => {
  const collections = {
    static: {
      "inset/md": {
        type: "FLOAT",
        values: { Compact: { number: 8 }, Full: { number: 16 } },
      },
    },
  }
  const figma = mode => ({
    figma: { files: { web: { collections: { static: { mode } } } } },
  })
  const run = mode =>
    sync({}, snapshotOf(collections), { config: withFigma(figma(mode)) })
  nothing(await run("Full"))
  assert.deepEqual(ids((await run(undefined)).result.changes), ["inset.md"])
  assert.deepEqual(problemsOf(await run("Wide")), {
    "inset.md": 'has no mode "Wide", which the config reads',
  })
})

test("a variable whose type changed is reported, and not read as the old one", async () => {
  const run = await sync(
    {},
    snapshotOf({
      static: { "inset/md": one("COLOR", { rgba: [0, 0, 0, 1] }) },
    }),
  )
  assert.deepEqual(problemsOf(run), {
    "inset.md": "is a dimension in code and a COLOR in Figma",
  })
})

test("a value that cannot be read is reported", async () => {
  const run = await sync(
    {},
    snapshotOf({ static: { "inset/md": one("FLOAT", {}) } }),
  )
  assert.deepEqual(problemsOf(run), {
    "inset.md": "holds a value that cannot be read",
  })
})

// ---------------------------------------------------------------------------
// primitives
// ---------------------------------------------------------------------------
const value = (type, ref) => ({ type, values: { Value: ref } })

test("a primitive is written plain, in the form it has", async () => {
  const { read, result } = await sync(
    {},
    snapshotOf({
      primitives: {
        "color/white": value("COLOR", { rgba: [1, 1, 1, 1] }),
        "color/black": value("COLOR", { rgba: [0.1, 0.1, 0.1, 1] }),
        "spacing/8": value("FLOAT", { number: 8 }),
        "spacing/16": value("FLOAT", { number: 18 }),
        "spacing/40": value("FLOAT", { number: 40 }),
        "font-family/inter": value("STRING", { string: "Inter Tight" }),
        "easing/out": value("STRING", { string: "ease-out" }),
      },
    }),
  )
  assert.deepEqual(ids(result.changes), [
    "color.black",
    "spacing.16",
    "spacing.40",
    "font-family.inter",
    "easing.out",
  ])
  const base = read("primitives/base.json")
  assert.deepEqual(base.color.black.$value, srgb(0.1, 0.1, 0.1))
  assert.deepEqual([base.spacing[16], base.spacing[40]], [px(18), px(40)])
  assert.deepEqual(base["font-family"].inter.$value, [
    "Inter Tight",
    "sans-serif",
  ])
  assert.deepEqual(base.easing.out.$value, [0, 0, 0.58, 1])
  // Only within the groups Figma has, and never removed.
  assert.deepEqual(result.codeOnly, [
    "color.blue.200",
    "color.blue.600",
    "spacing.0",
    "spacing.24",
    "spacing.32",
  ])
  assert.deepEqual(base.spacing[24], px(24))
})

test("a primitive that aliases another is compared by what it comes to", async () => {
  const step = { alias: "spacing/16", collection: "primitives" }
  const run = await sync(
    {},
    snapshotOf({
      primitives: {
        "spacing/16": value("FLOAT", { number: 16 }),
        "font-size/16": value("FLOAT", step),
        "font-size/32": value("FLOAT", step),
      },
    }),
  )
  assert.deepEqual(ids(run.result.changes), ["font-size.32"])
  assert.deepEqual(run.read("primitives/base.json")["font-size"][32], px(16))
})

test("a new group that no file holds is reported", async () => {
  const run = await sync(
    {},
    snapshotOf({ primitives: { "blur/8": value("FLOAT", { number: 8 }) } }),
  )
  assert.deepEqual(problemsOf(run), {
    "blur.8": 'is new, and no primitive file holds the group "blur"',
  })
})

// ---------------------------------------------------------------------------
// names
// ---------------------------------------------------------------------------
test("names gives a variable another id, or none", async () => {
  const collections = {
    static: {
      "inset/md": one("FLOAT", to("scale/3x")),
      "inset/lg": one("FLOAT", to("legacy/big")),
      "legacy/thing": one("FLOAT", { number: 1 }),
      "space/0.5": one("FLOAT", { number: 2 }),
    },
  }
  const run = async names =>
    sync({}, snapshotOf(collections), {
      config: withFigma({ figma: { names } }),
    })
  const map = {
    "scale/3x": "spacing.24",
    "legacy/big": null,
    "legacy/thing": null,
  }
  for (const names of [map, name => map[name]]) {
    const { result, read } = await run(names)
    assert.equal(read("semantics/base.json").inset.md.$value, "{spacing.24}")
    assert.deepEqual(
      result.conflicts.map(({ id, problem }) => [id, problem]),
      [
        ["inset.lg", 'points at legacy/big, which "figma.names" leaves out'],
        [
          "space/0.5",
          '"0.5" cannot be part of a token id; give it one in "figma.names"',
        ],
      ],
    )
  }
})

test("a Figma name becomes a kebab-case id, as the build wants", async () => {
  // A variable and its alias go the way a text style does.
  nothing(await sync({}, snapshotOf({ theme: { "bg/Default": BG } })))
  const { read, result } = await sync(
    {},
    snapshotOf({
      static: {
        "inset/extra Large": one("FLOAT", to("Spacing/32")),
        "inset/Md": one("FLOAT", to("spacing/16")),
      },
    }),
  )
  assert.deepEqual(ids(result.changes), ["inset.extra-large"])
  assert.equal(
    read("semantics/base.json").inset["extra-large"].$value,
    "{spacing.32}",
  )
  assert.deepEqual(result.conflicts, [])
  // A gradient's name too.
  nothing(await sync(HERO, paints(half("Image/Hero"))))
})

test("two names for one id are fine while they agree (#10)", async () => {
  const step = { alias: "scale/4x", collection: "primitives" }
  const both = (size, second = step) =>
    snapshotOf({
      primitives: {
        "scale/4x": value("FLOAT", { number: size }),
        "font-size/16": value("FLOAT", second),
      },
    })
  const options = {
    config: withFigma({ figma: { names: { "scale/4x": "font-size.16" } } }),
  }
  nothing(await sync({}, both(16), options))
  const { result, read } = await sync({}, both(18), options)
  assert.deepEqual(
    [ids(result.changes), result.conflicts],
    [["font-size.16"], []],
  )
  assert.deepEqual(read("primitives/base.json")["font-size"][16], px(18))
})

test("two names for one id with two values are a conflict (#10)", async () => {
  const pair = (first, second) =>
    snapshotOf({
      static: {
        "inset/md": one("FLOAT", first),
        "inset/MD": one("FLOAT", second),
      },
    })
  const problem = "is also the id of inset/md in Figma, which has another value"
  for (const [first, second, kept] of [
    [24, 32, "{spacing.24}"],
    [24, 16, "{spacing.24}"], // The second one is what code has.
    [16, 24, "{spacing.16}"], // The first one is.
  ]) {
    const run = await sync({}, pair({ number: first }, { number: second }))
    assert.deepEqual(problemsOf(run), { "inset.md": problem })
    assert.equal(run.read("semantics/base.json").inset.md.$value, kept)
  }
  // One that cannot be read is named for that, and the first still counts.
  const { result, read } = await sync({}, pair({ number: 24 }, {}))
  assert.equal(result.conflicts.length, 1)
  assert.equal(read("semantics/base.json").inset.md.$value, "{spacing.24}")
})

test("a name that points at the other name for its id agrees (#10)", async () => {
  const config = withFigma({ figma: { names: { "pad/x": "inset.md" } } })
  const pad = ["pad/x", one("FLOAT", { number: 24 })]
  const inset = [
    "inset/md",
    one("FLOAT", { alias: "pad/x", collection: "static" }),
  ]
  for (const pair of [
    [pad, inset],
    [inset, pad],
  ]) {
    const run = await sync(
      {},
      snapshotOf({ static: Object.fromEntries(pair) }),
      { config },
    )
    assert.deepEqual(problemsOf(run), {})
    assert.equal(
      run.read("semantics/base.json").inset.md.$value,
      "{spacing.24}",
    )
  }
  // A primitive whose value in code is an alias of another primitive.
  const steps = {
    "primitives/steps.json": {
      step: { 16: alias("dimension", "font-size.16") },
    },
  }
  const both = size =>
    snapshotOf({
      primitives: {
        "scale/4x": value("FLOAT", { number: size }),
        "step/16": value("FLOAT", {
          alias: "scale/4x",
          collection: "primitives",
        }),
      },
    })
  const options = {
    files: steps,
    config: withFigma({ figma: { names: { "scale/4x": "step.16" } } }),
  }
  nothing(await sync({}, both(16), options))
})

test("two gradient names for one id with two values are a conflict (#10)", async () => {
  const back = [stop(0, 0, 0.2, 0.6), stop(1, 0, 0, 0)]
  const run = await sync(
    HERO,
    paints(half("image/hero"), half("Image/Hero", { stops: back })),
  )
  assert.deepEqual(problemsOf(run), {
    "image.hero":
      "is also the id of image/hero in Figma, which has another value",
  })
  assert.deepEqual(run.read("semantics/more.json").image.hero, HERO.image.hero)
  // The same stops under both names agree.
  nothing(await sync(HERO, paints(half("image/hero"), half("Image/Hero"))))
})

test("a new FLOAT variable in font-weight is a font weight", async () => {
  // No token sits beside it, so its type comes from its group alone.
  const { read } = await sync(
    { "font-weight": { normal: { $type: "fontWeight", $value: 400 } } },
    snapshotOf({
      static: { "font-weight/display/heavy": one("FLOAT", { number: 800 }) },
    }),
  )
  assert.deepEqual(read("semantics/more.json")["font-weight"].display.heavy, {
    $type: "fontWeight",
    $value: 800,
  })
})

test("an ignored group is neither written nor listed", async () => {
  const { result } = await sync(
    { inset: { lg: alias("dimension", "spacing.24") } },
    snapshotOf({ static: { "inset/md": one("FLOAT", { number: 24 }) } }),
    { config: withFigma({ figma: { ignore: ["inset"] } }) },
  )
  assert.deepEqual([result.changes, result.codeOnly], [[], []])
})

test("an alias goes to the collection it names, not to one of the same name", async () => {
  const { more } = await sync(
    {
      bg: { default: alias("dimension", "spacing.8") },
      pad: { a: alias("dimension", "spacing.8") },
    },
    snapshotOf({
      static: {
        "pad/a": one("FLOAT", { alias: "bg/default", collection: "static" }),
      },
    }),
  )
  assert.equal(more.pad.a.$value, "{bg.default}")
})

// ---------------------------------------------------------------------------
// what is not written
// ---------------------------------------------------------------------------
test("an alias with no token behind it is reported, with all that needs it", async () => {
  const run = await sync(
    {},
    snapshotOf({
      theme: {
        "bg/default": color(to("color/white"), to("color/pink/500")),
        "bg/one": color(to("color/pink/500"), to("color/black")),
        "bg/two": color(
          { alias: "bg/one", collection: "theme" },
          to("color/black"),
        ),
      },
    }),
  )
  assert.deepEqual([run.result.changes, run.result.written], [[], []])
  assert.deepEqual(problemsOf(run), {
    "color.bg.default": "points at {color.pink.500}, which is not a token",
    "color.bg.one": "points at {color.pink.500}, which is not a token",
    "color.bg.two": "points at {color.bg.one}, which is not a token",
  })
  const [first] = run.result.conflicts
  assert.equal(first.code, "light {color.white}, dark {color.black}")
  assert.equal(first.figma, "light {color.white}, dark {color.pink.500}")
})

test("a token that would hold a token, or sit in one, is reported", async () => {
  const run = await sync(
    {},
    snapshotOf({
      static: {
        inset: one("FLOAT", { number: 8 }),
        "inset/md/top": one("FLOAT", { number: 8 }),
      },
    }),
  )
  assert.deepEqual(problemsOf(run), {
    inset: "is a group of tokens in code",
    "inset.md.top": "is under inset.md, which is a token",
  })
})

test("a semantic variable named like a primitive is reported", async () => {
  const run = await sync(
    {},
    snapshotOf({ static: { "spacing/8": one("FLOAT", { number: 9 }) } }),
  )
  assert.deepEqual(problemsOf(run), {
    "spacing.8": "is a primitive token in code and a semantic one in Figma",
  })
})

test("changes are held back unless Figma is known to be newer", async () => {
  const snapshot = snapshotOf({
    static: { "inset/md": one("FLOAT", { number: 24 }) },
  })
  for (const [options, direction, isPulled] of [
    [{}, "figma-newer", true],
    [{ codeUpdatedAt: "2026-01-03T00:00:00Z" }, "code-newer", false],
    [{ codeUpdatedAt: NEWER }, "same", false],
    [{ codeUpdatedAt: undefined }, "unknown", false],
    [{ codeUpdatedAt: "last week" }, "unknown", false],
    [{ figmaUpdatedAt: "2025-01-01T00:00:00Z" }, "code-newer", false],
    // The snapshot's own time is when it was taken, never when Figma changed.
    [{ figmaUpdatedAt: undefined }, "unknown", false],
    [{ codeUpdatedAt: undefined, force: true }, "unknown", true],
  ]) {
    const { result, read } = await sync({}, snapshot, options)
    const { changes, held } = result
    assert.equal(result.direction, direction)
    assert.deepEqual(ids(isPulled ? changes : held), ["inset.md"], direction)
    assert.deepEqual(isPulled ? held : changes, [])
    assert.equal(
      read("semantics/base.json").inset.md.$value,
      isPulled ? "{spacing.24}" : "{spacing.16}",
    )
  }
})

test("nothing is written without write", async () => {
  const { result, read } = await sync(
    {},
    snapshotOf({ static: { "inset/md": one("FLOAT", { number: 24 }) } }),
    { write: false },
  )
  assert.deepEqual([ids(result.changes), result.written], [["inset.md"], []])
  assert.equal(read("semantics/base.json").inset.md.$value, "{spacing.16}")
})

test("a config or a snapshot that does not fit says so", async () => {
  await assert.rejects(
    sync({}, snapshotOf(), { config: { prefix: "ds" } }),
    /the config has no "figma" option/,
  )
  await assert.rejects(
    sync({}, snapshotOf({}, { file: "old" })),
    /the snapshot is of "old", which is not in the config's "figma\.files" \(base, web\)/,
  )
})

// ---------------------------------------------------------------------------
// text styles
// ---------------------------------------------------------------------------
const typography = more => ({
  $type: "typography",
  $value: {
    fontFamily: "{font-family.body}",
    fontSize: "{font-size.lg}",
    fontWeight: 400,
    letterSpacing: { value: -0.02, unit: "em" },
    lineHeight: 1.5,
    ...more,
  },
})
const TYPE = {
  "font-family": {
    body: alias("fontFamily", "font-family.inter"),
    label: alias("fontFamily", "font-family.inter"),
  },
  "font-size": { lg: fluid("font-size.16", "font-size.32") },
  typography: { body: { lg: typography() } },
}
const LG = { alias: "font-size/lg", collection: "scale" }
const style = (name, more) => ({
  name,
  fontFamily: "Inter",
  fontStyle: "Regular",
  fontSizePx: 32,
  lineHeight: 1.5,
  letterSpacingEm: -0.02,
  bound: { fontSize: LG },
  ...more,
})
const styles = (...textStyles) => snapshotOf({}, { textStyles })

test("a text style is a composite of the tokens it uses", async () => {
  nothing(await sync(TYPE, styles(style("body/lg"))))
  const { more, result, cwd } = await sync(
    TYPE,
    styles(
      style("body/lg", { fontStyle: "Semi Bold", lineHeight: 1.25 }),
      style("Label/Small Caps", { fontSizePx: 16, bound: {} }),
      style("caption", { fontSizePx: 13, bound: {}, letterSpacingEm: 0 }),
    ),
  )
  assert.deepEqual(more.typography, {
    body: { lg: typography({ fontWeight: 600, lineHeight: 1.25 }) },
    label: {
      "small-caps": typography({
        fontFamily: "{font-family.label}",
        fontSize: "{font-size.16}",
      }),
    },
    caption: typography({
      fontSize: { value: 13, unit: "px" },
      letterSpacing: { value: 0, unit: "em" },
    }),
  })
  assert.equal(result.changes.length, 3)
  await buildCss({ cwd, config })
})

test("a text style's bound variables win over its plain values", async () => {
  const { more } = await sync(
    {
      ...TYPE,
      "line-height": { body: number(1.5) },
      "font-weight": { strong: { $type: "fontWeight", $value: 700 } },
    },
    styles(
      style("body/lg", {
        fontStyle: "Bold",
        bound: {
          fontSize: LG,
          fontFamily: { alias: "font-family/label", collection: "static" },
          fontStyle: { alias: "font-weight/strong", collection: "static" },
          lineHeight: { alias: "line-height/body", collection: "static" },
          // Of a type the property cannot take, so the plain value stands.
          letterSpacing: { alias: "line-height/body", collection: "static" },
        },
      }),
    ),
  )
  assert.deepEqual(
    more.typography.body.lg,
    typography({
      fontFamily: "{font-family.label}",
      fontWeight: "{font-weight.strong}",
      lineHeight: "{line-height.body}",
    }),
  )
})

test("letter spacing in px is compared with the size it is on", async () => {
  const spaced = letterSpacing => ({
    ...TYPE,
    typography: { body: { lg: typography({ letterSpacing }) } },
  })
  for (const spacing of [
    { value: -0.64, unit: "px" },
    { value: -0.04, unit: "rem" },
  ])
    nothing(await sync(spaced(spacing), styles(style("body/lg"))))
  const { more } = await sync(
    spaced({ value: 1, unit: "px" }),
    styles(style("body/lg")),
  )
  assert.deepEqual(more.typography.body.lg, typography())
})

test("a weight that was an alias stays one", async () => {
  const weights = {
    "font-weight": {
      normal: { $type: "fontWeight", $value: 400 },
      strong: { $type: "fontWeight", $value: 700 },
    },
    typography: {
      body: { lg: typography({ fontWeight: "{font-weight.normal}" }) },
    },
  }
  nothing(await sync({ ...TYPE, ...weights }, styles(style("body/lg"))))
  const { more } = await sync(
    { ...TYPE, ...weights },
    styles(style("body/lg", { fontStyle: "Bold" })),
  )
  assert.equal(
    more.typography.body.lg.$value.fontWeight,
    "{font-weight.strong}",
  )
})

test("a weight Figma does not draw is reported (#12)", async () => {
  const tokens = {
    ...TYPE,
    "font-weight": {
      normal: { $type: "fontWeight", $value: 400 },
      strong: { $type: "fontWeight", $value: 700 },
    },
  }
  const bound = name => ({
    fontSize: LG,
    fontStyle: { alias: name, collection: "static" },
  })
  const run = await sync(
    tokens,
    styles(
      style("body/lg", {
        fontStyle: "Bold",
        bound: bound("font-weight/normal"),
      }),
    ),
  )
  assert.deepEqual(run.result.changes, [])
  assert.deepEqual(problemsOf(run), {
    "typography.body.lg":
      "is drawn in Bold, and its weight variable is {font-weight.normal}, 400",
  })
  const { more } = await sync(
    tokens,
    styles(
      style("body/lg", {
        fontStyle: "Bold",
        bound: bound("font-weight/strong"),
      }),
    ),
  )
  assert.equal(
    more.typography.body.lg.$value.fontWeight,
    "{font-weight.strong}",
  )
})

test("a plain alias of the variable a style binds stays (#12)", async () => {
  const bound = {
    fontSize: LG,
    fontFamily: { alias: "font-family/inter", collection: "primitives" },
  }
  nothing(await sync(TYPE, styles(style("body/lg", { bound }))))

  // One with a value per breakpoint is more than that variable.
  const size = alias("dimension", "size.600")
  const tokens = {
    ...TYPE,
    "font-size": {
      lg: {
        ...size,
        $extensions: { mode: { sm: "{size.600}", lg: "{size.1400}" } },
      },
    },
  }
  const { more } = await sync(
    tokens,
    styles(
      style("body/lg", {
        bound: { fontSize: to("size/600") },
        fontSizePx: 600,
      }),
    ),
  )
  assert.equal(more.typography.body.lg.$value.fontSize, "{size.600}")
})

test("a style bound to a variable names leaves out is read as drawn (#12)", async () => {
  const names = withFigma({ figma: { names: { "font-family/wide": null } } })
  const wide = {
    bound: {
      fontSize: LG,
      fontFamily: { alias: "font-family/wide", collection: "primitives" },
    },
  }
  nothing(await sync(TYPE, styles(style("body/lg", wide)), { config: names }))
})

test("an automatic line height keeps code's", async () => {
  const auto = { lineHeight: undefined }
  nothing(await sync(TYPE, styles(style("body/lg", auto))))
  const run = await sync(TYPE, styles(style("body/sm", auto)))
  assert.deepEqual(problemsOf(run), {
    "typography.body.sm": "has an automatic line height",
  })
})

test("a text style the tokens cannot say is reported", async () => {
  const run = await sync(
    TYPE,
    styles(
      style("body/a", { fontFamily: "Papyrus" }),
      style("body/b", { fontStyle: "Condensed" }),
      style("body/lg", { fontSizePx: 30, bound: {} }),
    ),
  )
  assert.deepEqual(run.result.changes, [])
  assert.deepEqual(problemsOf(run), {
    "typography.body.a": "uses Papyrus, and no font family token is that font",
    "typography.body.b": 'has the font style "Condensed", which has no weight',
    "typography.body.lg":
      "is 30px with no variable, and code has a fluid size; bind the style to the size's variable",
  })
})

test("a text style code alone has is listed, once Figma has any", async () => {
  const { result } = await sync(TYPE, styles(style("body/md")))
  assert.deepEqual(result.codeOnly, ["typography.body.lg"])
  assert.deepEqual((await sync(TYPE, styles())).result.codeOnly, [])
})

// ---------------------------------------------------------------------------
// gradients
// ---------------------------------------------------------------------------
const GRADIENT = "token-forge.gradient"
const HERO = {
  image: {
    hero: {
      $type: "gradient",
      $value: [
        { color: "{color.black}", position: 0 },
        { color: "{color.blue.600}", position: 1 },
      ],
      $extensions: { [ALPHA]: 0.5, [GRADIENT]: { angle: 90 } },
    },
  },
}
const stop = (position, r, g, b, a = 1) => ({ position, rgba: [r, g, b, a] })
const paint = (name, more) => ({
  name,
  kind: "linear",
  angle: 90.2,
  stops: [stop(0, 0, 0, 0), stop(1, 0, 0.2, 0.6)],
  ...more,
})
/** One at the opacity `HERO` has. */
const half = (name, more) => paint(name, { opacity: 0.5, ...more })
const paints = (...gradients) => snapshotOf({}, { gradients })

test("a gradient that is the same, solid or faded, changes nothing", async () => {
  nothing(await sync(HERO, paints(half("image/hero"))))
  const faded = [stop(0, 0, 0, 0, 0.5), stop(1, 0, 0.2, 0.6, 0.5)]
  nothing(await sync(HERO, paints(paint("image/hero", { stops: faded }))))
  // The order of the keys says nothing.
  const [first, last] = HERO.image.hero.$value
  const turned = {
    image: {
      hero: {
        ...HERO.image.hero,
        $value: [{ position: 0, color: first.color }, last],
      },
    },
  }
  nothing(await sync(turned, paints(half("image/hero"))))
  // One style per theme, both the same.
  nothing(
    await sync(HERO, paints(half("image/hero/light"), half("image/hero/dark"))),
  )
})

test("a gradient's reduced value stays, with a style per theme too (#24)", async () => {
  const { hero } = HERO.image
  const mode = { reduced: [hero.$value[0], hero.$value[0]] }
  const tokens = {
    image: { hero: { ...hero, $extensions: { ...hero.$extensions, mode } } },
  }
  const run = (...gradients) =>
    sync(tokens, paints(...gradients), {
      config: { ...config, reducedMotion: true },
    })
  nothing(await run(half("image/hero")))
  nothing(await run(half("image/hero/light"), half("image/hero/dark")))
  const { more } = await run(paint("image/hero", { opacity: 0.3 }))
  assert.equal(more.image.hero.$extensions[ALPHA], 0.3)
  assert.deepEqual(more.image.hero.$extensions.mode, mode)
})

test("a gradient's own opacity is its token-forge.alpha (#12)", async () => {
  const ends = (black, blue) => [
    { ...stop(0, 0, 0, 0), ...to(black) },
    { ...stop(1, 0, 0.2, 0.6), ...to(blue) },
  ]
  const hero = more =>
    paint("image/hero", {
      stops: ends("color/black", "color/blue/600"),
      ...more,
    })
  const alphaOf = async (tokens, ...gradients) => {
    const { more } = await sync(tokens, paints(...gradients))
    return more.image.hero.$extensions[ALPHA]
  }
  nothing(await sync(HERO, paints(hero({ opacity: 0.5 }))))
  assert.equal(await alphaOf(HERO, hero({ opacity: 0.3 })), 0.3)
  assert.equal(await alphaOf(HERO, hero()), undefined)

  // An alias of the same opacity stays.
  const { hero: token } = HERO.image
  const $extensions = { ...token.$extensions, [ALPHA]: "{opacity.half}" }
  const tokens = {
    opacity: { half: number(0.5) },
    image: { hero: { ...token, $extensions } },
  }
  assert.equal(
    await alphaOf(
      tokens,
      hero({ opacity: 0.5, stops: ends("color/white", "color/blue/600") }),
    ),
    "{opacity.half}",
  )

  // An alias of a faded gradient is as faded as that one.
  const banner = {
    image: { ...HERO.image, banner: alias("gradient", "image.hero") },
  }
  nothing(
    await sync(banner, paints(hero({ name: "image/banner", opacity: 0.5 }))),
  )

  // Code can hold the fade in the stops, and Figma on the paint.
  const see = srgb(1, 0, 0)
  const drawn = {
    image: {
      hero: {
        ...token,
        $value: [
          { color: { ...see, alpha: 0.3 }, position: 0 },
          { color: { ...see, alpha: 0.3 }, position: 1 },
        ],
        $extensions: { [GRADIENT]: { angle: 90 } },
      },
    },
  }
  const red = [stop(0, 1, 0, 0), stop(1, 1, 0, 0)]
  nothing(await sync(drawn, paints(hero({ stops: red, opacity: 0.3 }))))
  const { more, cwd } = await sync(drawn, paints(hero({ opacity: 0.3 })))
  assert.deepEqual(more.image.hero, {
    ...token,
    $extensions: { [GRADIENT]: { angle: 90 }, [ALPHA]: 0.3 },
  })
  assert.match(
    await buildCss({ cwd, config }),
    /--ds-image-hero: linear-gradient\(90deg, rgb\(0% 0% 0% \/ 0\.3\) 0%/,
  )

  assert.deepEqual(
    problemsOf(
      await sync(
        HERO,
        paints(
          hero({ name: "image/hero/light", opacity: 0.5 }),
          hero({ name: "image/hero/dark", opacity: 0.2 }),
        ),
      ),
    ),
    {
      "image.hero": "has a different opacity in each theme; a token has one",
    },
  )
})

test("a stop Figma left alone keeps code's fade in its color (#12)", async () => {
  const files = {
    "primitives/shade.json": {
      shade: {
        "red-30": { $type: "color", $value: srgb(1, 0, 0, 0.3) },
        "blue-30": { $type: "color", $value: srgb(0, 0.2, 0.6, 0.3) },
      },
    },
  }
  const shaded = (...colors) => ({
    image: {
      hero: {
        $type: "gradient",
        $value: colors.map((color, i) => ({ color, position: i })),
        $extensions: { [GRADIENT]: { angle: 90 } },
      },
    },
  })
  const red = stop(0, 1, 0, 0)
  const blue = stop(1, 0, 0.2, 0.6)
  const hero = (...stops) => paint("image/hero", { stops, opacity: 0.3 })
  const both = shaded("{shade.red-30}", "{shade.red-30}")
  nothing(await sync(both, paints(hero(red, stop(1, 1, 0, 0))), { files }))

  // An alias stop: the edited one takes the primitive at that fade.
  const run = await sync(both, paints(hero(red, blue)), { files })
  assert.deepEqual(problemsOf(run), {})
  assert.deepEqual(
    run.more.image.hero,
    shaded("{shade.red-30}", "{shade.blue-30}").image.hero,
  )

  // A literal stop: the edited one is that color at that fade.
  const see = srgb(1, 0, 0, 0.3)
  const { more } = await sync(shaded(see, see), paints(hero(red, blue)))
  assert.deepEqual(more.image.hero.$value, [
    { color: see, position: 0 },
    { color: srgb(0, 0.2, 0.6, 0.3), position: 1 },
  ])
  assert.equal(more.image.hero.$extensions[ALPHA], undefined)
})

test("a gradient's stops, kind and angle are read", async () => {
  const { more } = await sync(
    HERO,
    paints(
      half("image/hero", {
        kind: "conic",
        angle: 45,
        stops: [
          { ...stop(0, 1, 1, 1), ...to("color/white") },
          stop(0.5, 0.6, 0.8, 1),
        ],
      }),
      paint("image/new", { stops: [stop(0, 1, 0, 0), stop(1, 1, 1, 1)] }),
    ),
  )
  assert.deepEqual(more.image, {
    hero: {
      $type: "gradient",
      $value: [
        { color: "{color.white}", position: 0 },
        { color: "{color.blue.200}", position: 0.5 },
      ],
      $extensions: { [ALPHA]: 0.5, [GRADIENT]: { kind: "conic", angle: 45 } },
    },
    new: {
      $type: "gradient",
      $value: [
        { color: srgb(1, 0, 0), position: 0 },
        { color: "{color.white}", position: 1 },
      ],
      $extensions: { [GRADIENT]: { kind: "linear", angle: 90 } },
    },
  })
})

test("a gradient that differs by theme has a value per theme", async () => {
  const { more, cwd } = await sync(
    HERO,
    paints(
      half("image/hero/light"),
      half("image/hero/dark", {
        stops: [stop(0, 1, 1, 1), stop(1, 0, 0.2, 0.6)],
      }),
    ),
  )
  const { mode } = more.image.hero.$extensions
  assert.equal(mode.light[0].color, "{color.black}")
  assert.equal(mode.dark[0].color, "{color.white}")
  assert.match(
    await buildCss({ cwd, config }),
    /--ds-image-hero: linear-gradient\(90deg, rgb\(100% 100% 100% \/ 0\.5\) 0%/,
  )
})

test("a gradient the tokens cannot say is reported", async () => {
  const run = await sync(
    HERO,
    paints(
      paint("image/hero", { stops: [stop(0, 1, 0, 1), stop(1, 0, 0.2, 0.6)] }),
      paint("image/gem", { kind: "diamond", angle: undefined }),
      paint("image/half/light"),
      paint("image/turn/light"),
      paint("image/turn/dark", { angle: 10 }),
      paint("image/mix"),
      paint("image/mix/light"),
      paint("inset/md"),
    ),
  )
  assert.deepEqual(run.result.changes, [])
  assert.deepEqual(problemsOf(run), {
    "image.hero":
      "has #ff00ff at stop 1, where code has {color.black}, and no primitive is that value",
    "image.gem": "is a diamond gradient, which CSS does not have",
    "image.half": 'has no style for the theme "dark"',
    "image.turn": "has another kind or angle in each theme; a token has one",
    "image.mix": "has one style for every theme and one for a theme alone",
    "inset.md": "is a dimension in code and a gradient in Figma",
  })
})

// ---------------------------------------------------------------------------
// the report
// ---------------------------------------------------------------------------
test("the report is a table of what changed, what is held and why", async () => {
  const snapshot = snapshotOf(
    {
      static: {
        "inset/md": one("FLOAT", { number: 24 }),
        "inset/new": one("FLOAT", { number: 5 }),
        "inset/bad": one("FLOAT", to("spacing/9")),
      },
    },
    { leftOut: ["icons"] },
  )
  const tokens = { inset: { old: alias("dimension", "spacing.8") } }
  const { result } = await sync(tokens, snapshot)
  assert.equal(
    syncReport(result),
    `### Changes (2)

| Token | In code | In Figma |
| --- | --- | --- |
| inset.md | {spacing.16} | {spacing.24} |
| inset.new | new | 5px |

### Not synced (1)

| Name | Problem | In code | In Figma |
| --- | --- | --- | --- |
| inset.bad | points at {spacing.9}, which is not a token |  | {spacing.9} |

### In code and not in Figma (1)

- inset.old

### Collections the config does not name (1)

- icons
`,
  )
  const held = await sync(tokens, snapshot, { codeUpdatedAt: undefined })
  assert.match(
    syncReport(held.result),
    /^### Held back \(2\): there is no telling which side is newer\n/,
  )
  const same = await sync({}, snapshotOf({ theme: { "bg/default": BG } }))
  assert.match(syncReport({ ...same.result, codeOnly: [] }), /match Figma/)
})

test("createContext returns only the keys its consumers read (#20)", () => {
  const context = createContext(
    { tokens: new Map(), config: defineConfig(config) },
    { file: "web", collections: [] },
  )
  for (const key of ["config", "figma", "isPercent"])
    assert.equal(key in context, false, `${key} is in the context`)
})
