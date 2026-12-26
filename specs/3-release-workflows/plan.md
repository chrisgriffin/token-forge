# Plan: token-forge releases the way design-delta does

## Design

- `.github/workflows/release-pr.yml`, `create-github-release.yml`, `sync-main-to-develop.yml` — triggers, permissions and secrets by name. Placed by: GitHub. Reuses: the three shared bodies in `chrisgriffin/workflows`
- `docs/releasing.md` — how a release happens. Placed by: design-delta's `docs/releasing.md`. Reuses: its wording
- `test/workflow-stubs.test.mjs` — reads each stub as YAML. Placed by: `test/` holds the tests. Reuses: design-delta's `workflow-stubs.test.js` and `registry-url.test.js`
- `package.json` — `publishConfig.registry`, and `js-yaml` for the test.

No changelog tool or version script: the shared release workflow installs its own.

## Edge cases

- a stub loses a permission or a secret. Test: `test/workflow-stubs.test.mjs` › each stub calls its shared workflow
- a pull request into `main` closes without merging. Test: › a release needs a merged pull request, or a run by hand
- the registry is changed in one file only. Test: › the release publishes to the registry package.json names
- the release pull request is marked ready and no check runs. Test: › the checks run when the release pull request is marked ready

## Surfaces touched

- `README.md` — links the releasing doc.
- `CLAUDE.md` — the integration branch section.
