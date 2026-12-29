// What a consumer gets: the package resolves by its own name, and npm packs
// its source and nothing else.
import { test } from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import path from "node:path"
import pkg from "../package.json" with { type: "json" }

test("the package resolves by name through its exports", async () => {
  assert.equal(
    import.meta.resolve("@chrisgriffinio/token-forge"),
    new URL("../src/index.mjs", import.meta.url).href,
  )
  await import("@chrisgriffinio/token-forge")
})

test("npm takes the name: scoped, public, with a token-forge command (#19)", () => {
  assert.equal(pkg.name, "@chrisgriffinio/token-forge")
  // npm makes a scoped package private unless this says otherwise.
  assert.equal(pkg.publishConfig.access, "public")
  assert.deepEqual(Object.keys(pkg.bin), ["token-forge"])
})

test("npm packs the source, the README and the license (#14)", () => {
  assert.equal(pkg.private, undefined)
  const out = execFileSync("npm", ["pack", "--dry-run", "--json"], {
    cwd: path.resolve(import.meta.dirname, ".."),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  })
  const packed = JSON.parse(out)[0].files.map(file => file.path)
  const besides = packed.filter(file => !/^src\/.+\.m[jt]s$/.test(file))
  assert.deepEqual(besides.sort(), ["LICENSE", "README.md", "package.json"])
  assert.deepEqual(
    packed.filter(file => /test|fixture/i.test(file)),
    [],
  )
  const entries = [
    ...Object.values(pkg.exports).flatMap(Object.values),
    ...Object.values(pkg.bin),
  ].map(file => path.posix.normalize(file))
  assert.deepEqual(
    entries.filter(file => !packed.includes(file)),
    [],
  )
})

test("every dependency installs from the npm registry, none from git (#18)", () => {
  const deps = { ...pkg.dependencies, ...pkg.devDependencies }
  // npm 12 refuses a dependency fetched from git unless the project allows it.
  assert.deepEqual(
    Object.entries(deps).filter(([, spec]) =>
      /^(github:|git[+:]|https?:)/.test(spec),
    ),
    [],
  )
  assert.equal(pkg.prettier, "@chrisgriffinio/config/prettier")
})
