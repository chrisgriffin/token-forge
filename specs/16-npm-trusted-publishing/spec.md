# Spec: Publish token-forge to npm with trusted publishing

## Overview

A release publishes `token-forge` to npm with a stored token, `NPM_TOKEN`. npm [plans to stop accepting direct publishes from such tokens in January 2027](https://docs.npmjs.com/about-access-tokens#direct-publishing-is-being-deprecated). The shared release workflow can sign in with the run's own GitHub identity instead, once this repo's stub grants it ([chrisgriffin/workflows#200](https://github.com/chrisgriffin/workflows/issues/200)). The first publish still needs another way in, because npm only takes that setting on a package that exists.

## Success criteria

- [x] The release job lets the run sign in to npm with its own identity, and still passes `NPM_TOKEN` as the fallback.
- [x] The stub test fails when the permission is dropped.
- [x] `docs/releasing.md` says how the first version gets published before and after npm's change, what the npmjs.com setting is, and how to tell that a release used it.
- [x] **Runnable:** `grep -q "id-token: write" .github/workflows/create-github-release.yml` exits 0. It exits 1 on `develop` today.
