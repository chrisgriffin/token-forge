// What a consumer gets: the package resolves by its own name, and stays
// unpublishable until its first release.
import { test } from "node:test"
import assert from "node:assert/strict"
import pkg from "../package.json" with { type: "json" }

test("token-forge resolves by name through its exports", async () => {
  assert.equal(pkg.name, "token-forge")
  assert.equal(
    import.meta.resolve("token-forge"),
    new URL("../src/index.mjs", import.meta.url).href,
  )
  await import("token-forge")
})

test("the package is private until its first release", () => {
  assert.equal(pkg.private, true)
})
