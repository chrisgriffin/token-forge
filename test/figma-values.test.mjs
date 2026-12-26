import assert from "node:assert/strict"
import { test } from "node:test"

import {
  fitsType,
  inFormOf,
  literalOf,
  parseCurve,
  sameValue,
  show,
  typeFor,
  weightOf,
} from "../src/figma/values.mjs"
import { srgb } from "./helpers/project.mjs"

const size = (value, unit = "px") => ({ value, unit })

test("a curve reads from a function or a CSS keyword, in any case", () => {
  assert.deepEqual(parseCurve(" Cubic-Bezier(0.2, 0, 0, 1) "), [0.2, 0, 0, 1])
  assert.deepEqual(parseCurve("EASE-OUT"), [0, 0, 0.58, 1])
  for (const text of [
    "",
    "spring",
    "cubic-bezier(1, 2)",
    "steps(4)",
    "toString",
  ])
    assert.equal(parseCurve(text), undefined, text)
})

test("a font style is a weight, slanted or not", () => {
  for (const [style, weight] of [
    ["Regular", 400],
    ["Italic", 400],
    ["Semi Bold", 600],
    ["SemiBold Italic", 600],
    ["Extra-Light", 200],
    ["650", 650],
    ["Condensed Bold", undefined],
    ["constructor", undefined],
  ])
    assert.equal(weightOf(style), weight, style)
})

test("a Figma value is written in the type of its token", () => {
  for (const [ref, $type, expected, options] of [
    [{ rgba: [1, 0, 0, 1] }, "color", srgb(1, 0, 0)],
    [{ rgba: [1, 0, 0, 0.5] }, "color", srgb(1, 0, 0, 0.5)],
    [{ rgba: [0.20000000298, 0, 0, 1] }, "color", srgb(0.2, 0, 0)],
    [{ number: 16 }, "dimension", size(16)],
    [{ number: 200 }, "duration", size(200, "ms")],
    [{ number: 1.5 }, "number", 1.5],
    [{ number: 8 }, "number", 0.08, { percent: true }],
    [{ durationMs: 150 }, "duration", size(150, "ms")],
    [{ cubicBezier: [0, 0, 1, 1] }, "cubicBezier", [0, 0, 1, 1]],
    [{ string: "linear" }, "cubicBezier", [0, 0, 1, 1]],
    [{ string: "600" }, "fontWeight", 600],
    [{ string: "Inter" }, "fontFamily", ["Inter"]],
    [{ string: "auto" }, "string", "auto"],
    [{ boolean: true }, "boolean", true],
    [{ string: "springy" }, "cubicBezier", undefined],
    [{}, "dimension", undefined],
  ])
    assert.deepEqual(literalOf(ref, $type, options), expected)
})

test("a new variable's type comes from Figma's, then from its group", () => {
  const unitless = id => id.startsWith("z-index")
  for (const [figmaType, id, expected] of [
    ["COLOR", "bg.default", "color"],
    ["FLOAT", "gap.md", "dimension"],
    ["FLOAT", "z-index.modal", "number"],
    ["STRING", "font-family.body", "fontFamily"],
    ["STRING", "easing.enter", "cubicBezier"],
    ["STRING", "font-weight.bold", "fontWeight"],
    ["STRING", "case.label", "string"],
    ["EASING", "easing.enter", "cubicBezier"],
    ["TIMING", "duration.fast", "duration"],
    ["BOOLEAN", "is.on", "boolean"],
  ])
    assert.equal(typeFor(figmaType, id, unitless), expected, id)
})

test("a changed type is seen, and one that only reads differently is not", () => {
  assert.equal(fitsType("COLOR", "dimension"), false)
  assert.equal(fitsType("TIMING", "dimension"), false)
  assert.equal(fitsType("FLOAT", "duration"), true)
  assert.equal(fitsType("STRING", "cubicBezier"), true)
  assert.equal(fitsType("SOMETHING_NEW", "color"), true)
})

test("equal values are the same however they are written", () => {
  for (const [$type, a, b] of [
    ["color", srgb(0.2, 0.4, 0.6), srgb(0.2004, 0.4, 0.5999)],
    ["color", srgb(0, 0, 0), srgb(0, 0, 0, 1)],
    // 0.9 as Figma's hex has it, E6.
    ["color", srgb(0, 0, 0, 0.9), srgb(0, 0, 0, 0.902)],
    ["dimension", size(24), size(1.5, "rem")],
    ["duration", size(200, "ms"), size(0.2, "s")],
    ["dimension", size(0.02, "em"), size(0.02, "em")],
    ["number", 0.1 + 0.2, 0.3],
    ["cubicBezier", [0, 0, 0.58, 1], [0, 0, 0.58001, 1]],
    ["fontFamily", ["Inter Variable", "sans-serif"], ["Inter"]],
    ["fontFamily", "Inter", ["Inter"]],
    ["string", "auto", "auto"],
  ])
    assert.ok(sameValue($type, a, b), `${show(a)} and ${show(b)}`)
})

test("values that differ, or cannot be compared, are not the same", () => {
  for (const [$type, a, b] of [
    ["color", srgb(0, 0, 0), srgb(1 / 255, 0, 0)],
    ["color", srgb(0, 0, 0), srgb(0, 0, 0, 0.9)],
    ["color", srgb(0, 0, 0), undefined],
    ["dimension", size(16), size(16, "em")],
    ["dimension", size(16), size(17)],
    ["dimension", size(16), size(16, "ms")],
    ["fontFamily", ["Inter"], ["Inter Tight"]],
    ["cubicBezier", [0, 0, 1, 1], [0, 0, 1]],
    ["number", 1, "1"],
  ])
    assert.equal(sameValue($type, a, b), false, `${show(a)} and ${show(b)}`)
})

test("a new value keeps the unit and the fallbacks the old one had", () => {
  const form = (old, $type, value) => inFormOf(old, $type, value)
  assert.deepEqual(
    form(size(1, "rem"), "dimension", size(24)),
    size(1.5, "rem"),
  )
  assert.deepEqual(form(size(8), "dimension", size(24)), size(24))
  assert.deepEqual(
    form(size(1, "s"), "duration", size(200, "ms")),
    size(0.2, "s"),
  )
  assert.deepEqual(
    form(["Inter Variable", "Inter Fallback", "Arial"], "fontFamily", [
      "Roboto",
    ]),
    ["Roboto", "Arial"],
  )
  assert.deepEqual(form(undefined, "fontFamily", ["Roboto"]), [
    "Roboto",
    "sans-serif",
  ])
})

test("a value shows as a person writes it", () => {
  for (const [value, text] of [
    [srgb(1, 0, 0), "#ff0000"],
    [srgb(1, 0, 0, 0.5), "#ff000080"],
    [size(1, "rem"), "1rem"],
    ["{color.white}", "{color.white}"],
    [[0, 0, 1, 1], "[0,0,1,1]"],
    [{ fontSize: size(16), lineHeight: 1.5 }, "fontSize 16px, lineHeight 1.5"],
    [
      [
        { color: "{color.white}", position: 0 },
        { color: srgb(1, 0, 0), position: 1 },
      ],
      "color {color.white}, position 0; color #ff0000, position 1",
    ],
    [undefined, "none"],
  ])
    assert.equal(show(value), text)
})
