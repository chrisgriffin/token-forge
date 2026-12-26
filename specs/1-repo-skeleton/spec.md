# Spec: a repo that checks its own pull requests

Issue: [#1](https://github.com/chrisgriffin/token-forge/issues/1)

## Overview

The repo needs CI, a code owner, a README, its agent rules and an empty package before the build itself starts.

## Success criteria

- [x] A pull request runs `npm run verify` as the `build / ci` check.
- [x] `.github/CODEOWNERS` asks the owner to review pull requests by default.
- [x] `README.md` says what the package will do and that nothing is released yet.
- [x] `CLAUDE.md` holds this repo's own facts: its verify gate, integration branch and rules.
- [x] **Runnable:** `npm run verify` exits 0. It exits 254 on `develop` today, because there is no `package.json`.
