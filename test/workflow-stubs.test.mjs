// Every workflow here is a thin stub: the job runs in the public
// chrisgriffin/workflows repo and is tested there. These tests hold what only
// this side can get wrong. A called workflow can only narrow what the stub
// grants, so a dropped permission or secret fails on the day of a release,
// where no pull request would have shown it.
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import yaml from "js-yaml"
import pkg from "../package.json" with { type: "json" }

const DIR = new URL("../.github/workflows/", import.meta.url)
const read = file => yaml.load(readFileSync(new URL(file, DIR), "utf8"))

/** Each stub: the shared workflow it calls, and what it hands over. */
const STUBS = {
  "build-check.yml": {
    calls: "node-ci",
    permissions: { contents: "read", packages: "read" },
    secrets: [],
  },
  "claude-mention.yml": {
    calls: "claude-mention",
    permissions: { issues: "write", "pull-requests": "write" },
    secrets: ["OPS_GH_TOKEN"],
  },
  "create-github-release.yml": {
    calls: "create-github-release",
    // `id-token` signs the run in to npm; NPM_TOKEN is the fallback (#16).
    permissions: { contents: "write", "id-token": "write" },
    secrets: ["NPM_TOKEN"],
  },
  "release-pr.yml": {
    calls: "release-pr",
    permissions: { contents: "write", "pull-requests": "write" },
    secrets: ["RELEASE_PR_TOKEN"],
  },
  "sync-main-to-develop.yml": {
    calls: "sync-main-to-develop",
    permissions: { contents: "write", "pull-requests": "write" },
    secrets: ["RELEASE_PR_TOKEN"],
  },
}

test("every workflow file is a stub listed here", () => {
  assert.deepEqual(readdirSync(DIR).sort(), Object.keys(STUBS))
})

for (const [file, { calls, permissions, secrets }] of Object.entries(STUBS))
  test(`${file} calls its shared workflow with the permissions and secrets it needs`, () => {
    const workflow = read(file)
    const [job, ...others] = Object.values(workflow.jobs)
    assert.deepEqual(others, [])
    assert.equal(
      job.uses,
      `chrisgriffin/workflows/.github/workflows/_reusable-${calls}.yml@develop`,
    )
    assert.deepEqual(job.permissions ?? workflow.permissions, permissions)
    // By name, never `inherit`, which would hand over every secret.
    assert.deepEqual(
      job.secrets ?? {},
      Object.fromEntries(secrets.map(s => [s, `\${{ secrets.${s} }}`])),
    )
  })

test("a push to develop refreshes the release pull request", () => {
  assert.deepEqual(read("release-pr.yml").on, {
    push: { branches: ["develop"] },
    workflow_dispatch: null,
  })
})

test("a push to main puts main back into develop", () => {
  assert.deepEqual(read("sync-main-to-develop.yml").on, {
    push: { branches: ["main"] },
  })
})

test("a release needs a merged pull request into main, or a run by hand", () => {
  const { on, jobs } = read("create-github-release.yml")
  assert.deepEqual(on, {
    pull_request: { types: ["closed"], branches: ["main"] },
    workflow_dispatch: null,
  })
  // Which branches cut a release is the called workflow's rule, not restated.
  assert.equal(
    jobs.release.if,
    "github.event_name == 'workflow_dispatch' || github.event.pull_request.merged == true",
  )
})

test("the release publishes to the registry package.json names", () => {
  const { jobs } = read("create-github-release.yml")
  assert.match(pkg.publishConfig.registry, /^https:\/\//)
  assert.equal(jobs.release.with.npm_registry_url, pkg.publishConfig.registry)
  // Unset, the shared workflow's default ties a scope to that registry.
  assert.equal(jobs.release.with.npm_scope, "")
})

test("the checks run when the release pull request is marked ready", () => {
  // It opens as a draft, and the check skips a draft.
  const { pull_request: pr } = read("build-check.yml").on
  assert.ok(pr.types.includes("ready_for_review"))
  assert.equal(pr.branches, undefined)
})
