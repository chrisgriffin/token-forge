import assert from "node:assert/strict"
import { mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { test } from "node:test"

import { unusedNames } from "../src/component-tokens.mjs"
import { unusedComponentTokens } from "../src/index.mjs"
import { alias, withSemantics } from "./helpers/project.mjs"

test("a name is used when a var() reads it, spaced or with a fallback", () => {
  for (const css of [
    "a { color: var(--ds-a) }",
    "a { color: var( --ds-a ) }",
    "a { color: var(\n    --ds-a,\n    red\n  ) }",
    "a { color: var(--ds-x, var(--ds-a)) }",
  ])
    assert.deepEqual(unusedNames(["--ds-a"], css), [], css)
})

test("a comment, a declaration or a longer name is not a use", () => {
  for (const css of [
    "",
    "/* var(--ds-a) */",
    "// var(--ds-a)",
    "a { --ds-a: red }",
    "a { color: var(--ds-a-b) }",
    "a { color: var(--ds-ab) }",
  ])
    assert.deepEqual(unusedNames(["--ds-a"], css), ["--ds-a"], css)
})

test("the component tokens no stylesheet uses are listed", async () => {
  const cwd = withSemantics(
    {},
    {
      "components/button.json": {
        button: {
          bg: alias("color", "color.bg.default"),
          fg: alias("color", "color.fg.default"),
          gap: alias("dimension", "inset.md"),
        },
      },
    },
  )
  const write = (file, text) => {
    mkdirSync(path.join(cwd, path.dirname(file)), { recursive: true })
    writeFileSync(path.join(cwd, file), text)
  }
  write("ui/button/button.css", "a { color: var(--ds-button-fg) }")
  write("ui/button/button.module.scss", "a { gap: var(--ds-button-gap) }")
  write("ui/button/notes.md", "var(--ds-button-bg)")
  const config = { prefix: "ds" }
  assert.deepEqual(
    await unusedComponentTokens({
      cwd: pathToFileURL(cwd),
      config,
      stylesheets: "ui",
    }),
    ["--ds-button-bg"],
  )
  await assert.rejects(unusedComponentTokens({ cwd, config }), /components/)
})
