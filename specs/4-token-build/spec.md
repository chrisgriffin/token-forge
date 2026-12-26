# Spec: token files build into CSS and a manifest

Issue: [#4](https://github.com/chrisgriffin/token-forge/issues/4)

## Overview

A project keeps its DTCG token files under `tokens/json/<tier>/` and one `tokens.config.mjs`. `token-forge build` writes `tokens/css/tokens.css`. `buildManifest()` returns every token's final value for docs pages.

## Requirements

- **Source:** three tiers by folder (`primitives`, `semantics`, optional `components`), read recursively. A token id defined twice throws, in one tier or across two. A token holding another token throws. A primitive aliases only primitives. A component token is one alias of a semantic token, its id starts with its file's name, and it has no modes.
- **Themes:** values in `$extensions.mode`, the default theme on `:root`, and every theme in its own `[data-theme]` block. A token that reads a themed token is declared again in each block.
- **Breakpoints:** values in `$extensions.mode`, widths from `breakpoint.*`, the smallest unconditional and the rest in `@media (min-width)`. A token has themes or breakpoints, never both.
- **Extensions:** `token-forge.alpha`, `token-forge.fluid`, `token-forge.gradient`, all flat keys.
- **Output:** primitives and `internal` groups never ship. A token that is one alias of a shipped token is a `var()`. Every other value is written out.
- **Checks:** Terrazzo's recommended rules as errors, kebab-case ids, sRGB, contrast pairs in every theme, 12px minimum for text styles and their fluid minimum, every color in every theme unless listed in `fixedColors`, and semantic colors, fonts and curves aliasing a primitive.
- **Config:** `prefix`, `themes`, `fixedColors`, `breakpoints`, `fluid`, `rem`, `internal`, `contrast`. The `figma` option comes with the Figma entry point, in #5.

## Success criteria

- [ ] `token-forge build` reads `tokens/json/` and `tokens.config.mjs` and writes `tokens/css/tokens.css`, with themes, breakpoints, fluid sizes, alpha, gradients, rem output, component tokens and hidden tiers as the README describes them.
- [ ] Every option except `prefix` has a documented default, and a config with an unknown or malformed option fails with a message that names it.
- [ ] The build fails on a contrast pair under WCAG AA in any theme, text under 12px, a color missing a theme, a token id defined twice, and a color outside sRGB.
- [ ] `buildManifest()` lists every token once with its tier, type and final value, per theme and per breakpoint, and each value is the one in the CSS.
- [ ] **Runnable:** `node -e 'import("token-forge").then(m => process.exit(m.buildCss ? 0 : 1))'` exits 0. It exits 1 on `develop` today.
