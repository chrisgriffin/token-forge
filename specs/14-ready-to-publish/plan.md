# Plan: make the package ready to publish

## Design

- `package.json`: `private` goes. `files` stays `["src"]`: npm adds the README, the license and `package.json` itself.
- `test/package.test.mjs`: the test that held `private` becomes one on what `npm pack` lists.

## Edge cases

| Input or state | Behavior | Test |
| --- | --- | --- |
| A test or fixture put under `src/` | the test names it | `test/package.test.mjs` |
| An entry point outside `files` | the test names it | `test/package.test.mjs` |

## Surfaces touched

- `README.md`, `docs/releasing.md`, `CLAUDE.md`
