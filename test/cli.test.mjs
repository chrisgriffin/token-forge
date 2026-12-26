import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

import { alias, withSemantics } from "./helpers/project.mjs"

const CLI = fileURLToPath(new URL("../src/cli.mjs", import.meta.url))
const run = (cwd, ...args) =>
  new Promise(resolve => {
    execFile(
      process.execPath,
      [CLI, ...args],
      { cwd },
      (error, stdout, stderr) =>
        resolve({ code: error?.code ?? 0, stdout, stderr }),
    )
  })
const configured = (tokens, config = 'export default { prefix: "ds" }\n') => {
  const cwd = withSemantics(tokens)
  writeFileSync(path.join(cwd, "tokens.config.mjs"), config)
  return cwd
}

test("build writes the stylesheet", async () => {
  const cwd = configured()
  assert.deepEqual(await run(cwd, "build"), {
    code: 0,
    stdout: "Built tokens/css/tokens.css\n",
    stderr: "",
  })
  const css = readFileSync(path.join(cwd, "tokens/css/tokens.css"), "utf8")
  assert.match(css, /--ds-color-bg-default: rgb\(100% 100% 100%\);/)
})

test("manifest prints JSON and writes nothing", async () => {
  const cwd = configured()
  const { code, stdout } = await run(cwd, "manifest")
  assert.equal(code, 0)
  assert.ok(JSON.parse(stdout).some(({ id }) => id === "color.bg.default"))
  assert.equal(existsSync(path.join(cwd, "tokens/css")), false)
})

test("a failed build says why, exits 1 and writes nothing", async () => {
  const cwd = configured({ gap: alias("dimension", "spacing.gone") })
  const { code, stderr } = await run(cwd, "build")
  assert.equal(code, 1)
  assert.match(stderr, /spacing\.gone/)
  assert.doesNotMatch(stderr, /\n\s+at /)
  assert.equal(existsSync(path.join(cwd, "tokens/css")), false)
})

test("a missing config says where it looked", async () => {
  const { code, stderr } = await run(withSemantics(), "build")
  assert.equal(code, 1)
  assert.match(stderr, /no tokens\.config\.mjs in /)
})

test("help exits 0, and an unknown command exits 1 with the usage", async () => {
  const cwd = withSemantics()
  const wrong = [[], ["bild"], ["build", "extra"], ["toString"]]
  const [help, ...failed] = await Promise.all(
    [["--help"], ...wrong].map(args => run(cwd, ...args)),
  )
  assert.equal(help.code, 0)
  assert.match(help.stdout, /^Usage: token-forge/)
  for (const [i, { code, stderr }] of failed.entries()) {
    assert.equal(code, 1, wrong[i].join(" "))
    assert.match(stderr, /^Usage: token-forge/)
  }
})
