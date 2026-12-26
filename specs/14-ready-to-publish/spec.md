# Spec: make the package ready to publish

Issue: [#14](https://github.com/chrisgriffin/token-forge/issues/14)

## Overview

The package works and cannot be published. This takes away what stops npm, says how to install it, and holds what the package may contain.

## Requirements

- **Publishable:** `package.json` has no `private`.
- **Contents:** `src/`, the README, the license and `package.json`, and nothing else. Every file `exports` and `bin` name is in it.
- **Docs:** the README has the install line. No page says the package is unreleased.
- **Never:** nothing is published by this work, and no workflow changes.

## Success criteria

- [ ] `package.json` no longer makes npm refuse to publish the package.
- [ ] The published package holds the source, the README, the license and `package.json`. It holds no tests, fixtures, docs or config of this repo.
- [ ] The packed package installs in an empty project, and its command, its three entry points and their types work there.
- [ ] The README says how to install it, and no page says it is unreleased.
- [ ] **Runnable:** `node -e "process.exit(require('./package.json').private ? 1 : 0)"` exits 0. It exits 1 on `develop` today.
