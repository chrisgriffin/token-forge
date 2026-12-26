# Spec: token-forge releases the way design-delta does

Issue: [#3](https://github.com/chrisgriffin/token-forge/issues/3)

## Overview

The repo has no release workflows. It gets the three design-delta uses, a doc that says how a release happens, and a test that holds what only this repo's stubs can get wrong.

## Success criteria

- [ ] A push to `develop` opens or updates the `release/next` pull request into `main`, with the version and changelog filled in (after merge).
- [ ] Merging that pull request tags the version, creates the GitHub Release and publishes to npm with the `NPM_TOKEN` secret; a push to `main` then puts `main` back into `develop` (after merge).
- [x] `docs/releasing.md` says how a release happens and what the first one needs.
- [x] `package.json` stays `private`, and nothing is published.
- [x] **Runnable:** `node --test test/workflow-stubs.test.mjs` exits 0. The work adds this file; it exits 1 on `develop` today.
