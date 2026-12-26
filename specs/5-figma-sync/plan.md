# Plan: read a Figma file into the token files

## Design

- `src/figma/plugin.mjs`: the Plugin API into a snapshot and census envelopes. No Node import, so a plugin can bundle it. Reuses: nothing
- `src/figma/values.mjs`: a snapshot value as a DTCG value, and whether two values are the same. Reuses: nothing
- `src/figma/sync.mjs`: `syncFigma` and `syncReport`. Reuses: `openProject`, `matcher`, `aliasesIn`, `valueAt`
- `src/figma/index.mjs`: the entry point
- `src/source.mjs`: `writeTokens`, the file a token belongs to, and `valueAt`, moved out of `src/resolve.mjs`
- `src/config.mjs`: the `figma` option

## Edge cases

| Input or state | Behavior | Test |
| --- | --- | --- |
| An opacity that cannot be read | the token is reported, never made solid | `test/figma-sync.test.mjs` |
| No Figma time, or no token time | everything is held back | `test/figma-sync.test.mjs` |
| An alias to a variable that is itself new | written with it | `test/figma-sync.test.mjs` |
| An alias to a token only a dropped change would add | dropped too | `test/figma-sync.test.mjs` |
| Rem and px, or a color a float away | the same value | `test/figma-values.test.mjs` |
| Two collections with one variable name | the alias's own collection decides | `test/figma-sync.test.mjs` |
| A type held on the group in the file | kept there | `test/source.test.mjs` |

## Surfaces touched

- `README.md`: the Figma section and the `figma` option.
- `CLAUDE.md`: where the Figma half is.
- `package.json`: two more `exports`. Types.
