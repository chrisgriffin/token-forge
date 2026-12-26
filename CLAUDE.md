# Claude Instructions — token-forge

An npm package that builds DTCG token files into CSS custom properties, on
Terrazzo. What it does, and every option, is [`README.md`](README.md).

The fleet rules (spec, branch, commit, PR, and how a CI stub on [chrisgriffin/workflows](https://github.com/chrisgriffin/workflows) couples to check names and rulesets) are the fleet's shared `build.md` and `issue-filing.md`, laid as `.agents/` where the build loop runs; this file never restates them.

## Verify gate

`npm run verify`, then `npx --yes knip@6.46.1`; run both before opening a PR.

## Where things are

`src/source.mjs` reads the token files, `src/resolve.mjs` turns them into
Terrazzo's input, `src/checks.mjs` holds what stops a build and
`src/build.mjs` writes the CSS. Everything else reads the result of the build,
except `src/figma/`, which reads a Figma file into the token files. Nothing in
`src/` imports it. `src/figma/plugin.mjs` runs inside Figma, so it imports
nothing at all.

## Integration branch

`develop`. `main` is the release branch: merging the rolling `release/next` pull
request cuts the release, so never hand-bump `version` outside a hotfix. The
package stays `private` until its first release. How, and what that one needs:
[`docs/releasing.md`](docs/releasing.md).

## Repo rules

- **Nothing consumer-specific, anywhere:** not in defaults, tests or comments.
  What one project needs goes in that project's config.
- **Terrazzo does what it already does:** parsing, alias resolution, color
  formatting and its own lint rules are never rewritten here.
- **The package's DTCG extension keys are flat:** `token-forge.alpha`, never
  an object nested under `token-forge`. Other tools read one key by name.
- **CI needs no registry token:** every dependency is public, so a pull
  request from a fork runs the same checks.
- **The types are written by hand** in `src/index.d.mts`. A change to an export,
  an option or a manifest field changes them too, and `test/types.test.mjs`
  fails until it does.
- Node ESM (`.mjs`), Node 22. Tests are `node --test`, in `test/`.
