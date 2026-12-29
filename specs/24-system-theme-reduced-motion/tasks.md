# Tasks: Build CSS that follows the machine's theme and reduced motion

Each task writes its edge case tests first and sees them fail.

- [ ] T001 Options: `test/config.test.mjs`, then `src/config.mjs`
- [ ] T002 `color-scheme` and the machine's theme: `test/build.test.mjs`, then `src/build.mjs`
- [ ] T003 Reduced motion as an axis: `test/build.test.mjs`, then `src/source.mjs`, `src/resolve.mjs`, `src/build.mjs`
- [ ] T004 The missing `reduced` value, and the checks on a reduced one: `test/checks.test.mjs`, then `src/checks.mjs`
- [ ] T005 The manifest's `reduced`: `test/manifest.test.mjs`, then `src/manifest.mjs`
- [ ] T006 The Figma sync keeps a `reduced` value: `test/figma-sync.test.mjs`, then `src/figma/variables.mjs`, `src/figma/context.mjs`

## Surfaces

- [ ] T007 `README.md`
- [ ] T008 `src/index.d.mts` and `test/types/usage.mts`
