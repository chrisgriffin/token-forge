# Spec: Build CSS that follows the machine's theme and reduced motion

Issue: [#24](https://github.com/chrisgriffin/token-forge/issues/24)

## Overview

A reader's machine has a light or dark setting and a reduced motion setting. A project turns on, in its config, that its CSS follows them. Nothing changes for a project that does not.

## Scenarios

- A reader with a dark machine opens a page with no `data-theme` and gets the dark theme, dark scrollbars and dark form controls.
- The same reader opens a page whose root has `data-theme="light"` and gets the light theme.
- A reader who asked for reduced motion gets each token's `reduced` value.
- A designer adds a duration and forgets its `reduced` value. The build stops and names it.

## Requirements

- **`themes.colorScheme`:** which scheme, `light` or `dark`, each theme is, by theme name. Every theme has one. `color-scheme` is then written on `:root` for the default theme and in each theme's block. Default: none written.
- **`themes.followSystem`:** needs `colorScheme`. The default theme covers its own scheme. The first theme in `names` with the other scheme is also written on `:root` inside `@media (prefers-color-scheme: <other>)`. That block is before every `[data-theme]` block, because both weigh the same and the later one wins. Default: off.
- **`reducedMotion`:** a token can hold a `reduced` value in `$extensions.mode`. It is written on `:root` inside `@media (prefers-reduced-motion: reduce)`, with every token that reads it. Default: off.
- A token has values per theme, per breakpoint, or for reduced motion: one of the three.
- **Check:** with `reducedMotion` on, a semantic duration or transition with no `reduced` value, its own or that of a token it reads, stops the build by name.
- **Manifest:** an entry has `reduced`, its value under reduced motion, when it has one.
- **Figma sync:** a token's `reduced` value stays as it is.

## Success criteria

- [ ] With one option on, a page with no `data-theme` takes the theme that matches the machine's light or dark setting. A `data-theme` still wins over the machine, on the root and on any element below it.
- [ ] With one option on, `color-scheme` is set on `:root` and in every theme block.
- [ ] With one option on, a token's `reduced` value is used under `prefers-reduced-motion: reduce`, and a duration with none stops the build by name.
- [ ] A config that sets none of the three builds the same CSS as before.
- [ ] **Runnable:** `node -e 'import("@chrisgriffinio/token-forge").then(m => m.defineConfig({ prefix: "ds", reducedMotion: true, themes: { colorScheme: { light: "light", dark: "dark" }, followSystem: true } })).catch(() => process.exit(1))'` exits 0. It exits 1 on `develop`, which has none of the three options.
