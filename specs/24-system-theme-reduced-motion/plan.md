# Plan: Build CSS that follows the machine's theme and reduced motion

## Context

Node ESM, Terrazzo 2.11. Reduced motion is a third axis beside theme and breakpoint: a `motion` modifier in the resolver document with the contexts `full` and `reduced`, there only when the option is on. The machine's theme is one more permutation of a theme already resolved. Terrazzo's `baseScheme` works only with the selectors it has deprecated, so `prepare` writes `color-scheme`.

## Design

- none — every part has a home: options in `src/config.mjs`, the axis in `src/resolve.mjs` and `valueAt` in `src/source.mjs`, blocks in `src/build.mjs`, the check in `src/checks.mjs`, the field in `src/manifest.mjs`, the sync in `src/figma/context.mjs`.

## Edge cases

- Neither option set — the same CSS as before, no new block or declaration. Test: test/build.test.mjs › nothing follows the machine unless the config asks
- The machine's block and the theme blocks — the machine's is first. Test: test/build.test.mjs › the machine's theme comes before every data-theme block
- A dark default — the block is for a light machine. Test: test/build.test.mjs › a dark default follows a light machine
- Themes of other names, more than one per scheme — the first of the other scheme. Test: test/build.test.mjs › the machine gets the first theme of the other scheme
- No token follows the theme — every theme looks the same, so `color-scheme` is on `:root` alone. Test: test/build.test.mjs › color-scheme is on :root alone with no themed token
- One theme — `color-scheme` on `:root` alone. Test: test/build.test.mjs › one theme sets color-scheme on :root alone
- A token that reads a duration — declared again in the reduced block. Test: test/build.test.mjs › a token that reads a reduced value is declared again
- Themes, breakpoints and reduced motion in one project — each token in its own block, no value lost. Test: test/build.test.mjs › themes, breakpoints and reduced motion build together
- A duration or transition with no reduced value, or typed only by its alias — the build stops and names it. Test: test/checks.test.mjs › a duration with no reduced value stops the build
- An alias of a duration that has one — passes. Test: test/checks.test.mjs › a duration takes its reduced value from the one it is an alias of
- A reduced text size under 12px — the build stops. Test: test/checks.test.mjs › a reduced text size is checked too
- A token with a reduced value and values per theme or breakpoint — the build stops. Test: test/build.test.mjs › a reduced value and values for themes stops the build
- A `reduced` value with the option off — the build stops and names the option. Test: test/build.test.mjs › a reduced value with the option off stops the build
- `followSystem` with no `colorScheme`, or no theme of the other scheme; a theme with no scheme, an unknown theme or scheme; a theme or breakpoint named `reduced` — the config is refused, naming the option. Test: test/config.test.mjs › the option table
- A checked config checked again — the same. Test: test/config.test.mjs › a checked config can be checked again
- A Figma theme or breakpoint collection holds a token with a reduced value — kept when Figma has one value, a conflict when it has several. Test: test/figma-sync.test.mjs › a reduced value stays, and a gradient's reduced value stays

## Surfaces touched

- `README.md` — the features, values, options, checks, manifest and Figma sections
- `src/index.d.mts` — the three options and the manifest field
