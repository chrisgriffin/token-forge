# Plan: token files build into CSS and a manifest

## Design

All new, placed by `src/` (what ships) and `test/` (tests). Terrazzo 2.11 does parsing, aliases, color formatting, shorthands and lint.

- `src/config.mjs`: `defineConfig` with defaults and errors. Reuses: nothing found
- `src/match.mjs`: one id matcher for every option that names tokens. Reuses: nothing; Terrazzo's matcher is not exported by the parser
- `src/source.mjs`: the token files as tiers, and back to files. Reuses: `node:fs`
- `src/resolve.mjs`: the source as a DTCG resolver document, one context per theme and breakpoint, with extensions flattened. Reuses: Terrazzo's resolver input
- `src/checks.mjs`: the checks Terrazzo has no rule for, and its rule config. Reuses: `RECOMMENDED_CONFIG`
- `src/build.mjs`: parse, lint per theme, `permutations`, `transform`. Reuses: `@terrazzo/plugin-css`, `transformCSSValue`
- `src/manifest.mjs`: the manifest from the same values. Reuses: `build.mjs`
- `src/component-tokens.mjs`: component tokens no stylesheet uses. Reuses: `source.mjs`
- `src/cli.mjs`: `token-forge build` and `token-forge manifest`. Reuses: `node:util` `parseArgs`

## Edge cases

| Input or state | Behavior | Test |
| --- | --- | --- |
| One id in two files or two tiers | throws, naming both files | `test/source.test.mjs` |
| A token inside a token | throws | `test/source.test.mjs` |
| No `components/` folder | an empty tier | `test/source.test.mjs` |
| Alpha on an alias of an alias, per theme, and on a token with alpha | multiplied, per theme | `test/build.test.mjs` |
| Fluid minimum over maximum, or `$value` not the maximum | throws | `test/build.test.mjs` |
| A shadow that reads a themed color | declared in every theme block | `test/build.test.mjs` |
| A light area inside a dark area | gets the light values back | `test/build.test.mjs` |
| A theme value whose color has no alpha over a base that has one | no alpha carried over | `test/build.test.mjs` |
| Two ids that make one property name | throws | `test/build.test.mjs` |
| A translucent color in a contrast pair | throws | `test/checks.test.mjs` |
| Unknown option, bad prefix, unknown token in an option | throws, naming it | `test/config.test.mjs` |

## Surfaces touched

- `README.md`: how to use it, every option and default.
- `CLAUDE.md`: the package is no longer an empty skeleton.
- `package.json`: dependencies, `bin`, `exports`, types.
