# token-forge

token-forge builds a design system's tokens into CSS custom properties. The tokens are JSON files in the [DTCG](https://www.designtokens.org/tr/2025.10/format/) format, and [Terrazzo](https://terrazzo.app) does the parsing.

**Nothing is released yet.** The package is not on npm, and reading variables from a Figma file into the token files is still to come.

- **Themes:** light and dark values on one token. Each theme gets its own `[data-theme]` block, so a light area can sit inside a dark page.
- **Breakpoints:** a token can hold a value per breakpoint, written as `@media` blocks from the smallest up.
- **Fluid sizes:** a minimum and a maximum become one `clamp()`.
- **Alpha:** a token can point at another color and set its own opacity.
- **Units:** sizes are written in px in the source and in rem in the CSS.
- **Checks:** a build fails on a color pair with too little contrast in any theme, on text under 12px, and on two files that define the same token.
- **Manifest:** a list of every token's final value in each theme, for docs pages.

## Set up a project

A project has its token files in `tokens/json/` and one `tokens.config.mjs` beside its `package.json`:

```js
import { defineConfig } from "token-forge"

export default defineConfig({ prefix: "ds" })
```

`token-forge build` writes `tokens/css/tokens.css`. `token-forge manifest` prints the manifest as JSON.

## Token files

Each tier has its own folder, and a token's id is its path inside the file. How primitives and semantics are split into files has no effect on the CSS.

| Folder | What it holds | In the CSS |
| --- | --- | --- |
| `tokens/json/primitives/` | Raw values, like `color.blue.600` | Never |
| `tokens/json/semantics/` | What a value is for, like `color.bg.default` | Yes, except the groups in `internal` |
| `tokens/json/components/` | One component's choices, like `button.bg` | Yes |

The `components/` folder is optional. A file there is named for its component and holds only that component's tokens, each one an alias of a semantic token.

A token's name is its id with dashes: `color.bg.default` is `--ds-color-bg-default`. A token that is an alias of another token in the CSS is written as a `var()` of it, and every other value is written out in full.

### Values per theme and per breakpoint

`$extensions.mode` holds a value for each theme or for each breakpoint, never both on one token. `$value` repeats the default theme's value, or the smallest breakpoint's. A breakpoint with no value keeps the one before it.

```json
{
  "color": {
    "bg": {
      "$type": "color",
      "$value": "{color.white}",
      "$extensions": {
        "mode": { "light": "{color.white}", "dark": "{color.black}" }
      }
    }
  }
}
```

### Extensions

Each key goes in a token's `$extensions`.

| Key | Value | What it does |
| --- | --- | --- |
| `token-forge.alpha` | A number from 0 to 1, or an alias of one | Makes the color, or every stop of a gradient, that see-through. It multiplies with an alpha the color already has. |
| `token-forge.fluid` | `{ "min": …, "max": … }`, each a size or an alias of one | Grows the size from `min` to `max` between the two widths in `fluid.viewport`. `$value` repeats `max`. |
| `token-forge.gradient` | `{ "kind": …, "angle": … }` | Writes the stops as a CSS gradient. `kind` is `linear` (the default), `radial` or `conic`. `angle` is in degrees, for a linear or conic one. |

A gradient token without `token-forge.gradient` is written as its stops alone, for use inside a gradient function of your own.

## Config

Only `prefix` is required.

| Option | Default | What it does |
| --- | --- | --- |
| `prefix` | none | Starts every custom property. |
| `themes` | `{ names: ["light", "dark"], default: "light" }` | The themes. The default one is also on `:root`. When you give `names` alone, the first is the default. |
| `fixedColors` | `[]` | Semantic colors with one value for every theme. Every other one needs a value per theme. |
| `breakpoints` | `null` | `{ order: ["sm", "md"], from: "breakpoint" }`: the names, smallest first, and the token group that holds their widths. `from` is `"breakpoint"` when left out. |
| `fluid` | `null` | `{ viewport: [min, max] }`: the two widths a fluid size grows between, each a number of px or an alias. |
| `rem` | `["font-size", "spacing", "radius"]` | Sizes in px that are written in rem, at 16px to 1rem. A token that points at one is in rem too. |
| `internal` | `["font-size"]` | Semantic tokens that never ship. Text styles carry the font sizes instead. |
| `contrast` | `[]` | Color pairs that must pass WCAG AA in every theme: `{ foreground, background, largeText }`. Large text passes at 3:1, and the rest at 4.5:1. |

`fixedColors`, `rem` and `internal` take token ids. An id also names everything below it, and `*` stands for one segment: `color.*.brand`.

## Checks

A build stops, and names each problem, when:

- a contrast pair fails in any theme, or has a see-through color in it
- a text style is under 12px, at the small end of a fluid size too
- two files define the same token, or two tokens make the same property name
- a token has no `$type`, on it or on its group
- a primitive points at another tier, or has a value per theme
- a semantic color, font family or easing curve has a value of its own where it should be an alias
- a color is outside sRGB, or an id is not kebab-case
- an option names a token that does not exist

A component token that no stylesheet uses is only visible from the stylesheets, so that check is a function for your own tests:

```js
import assert from "node:assert/strict"
import { unusedComponentTokens } from "token-forge"

assert.deepEqual(await unusedComponentTokens({ stylesheets: "src" }), [])
```

## In code

`buildCss()` returns the CSS as a string and `buildManifest()` returns the manifest. Both take `{ cwd, config }`, and both are optional. The manifest has one entry per token, in the order the files hold them:

```js
{
  name: "--ds-color-bg", // null for a token that never ships
  id: "color.bg",
  tier: "semantic",
  type: "color",
  value: "rgb(100% 100% 100%)", // in the default theme
  themes: { light: "rgb(100% 100% 100%)", dark: "rgb(0% 0% 0%)" }
}
```

A token that follows a breakpoint has `breakpoints` in place of `themes`. A fluid size has `fluid`, with its `min` and `max`. A text style has `parts`, with its own properties by CSS name.

## Work on it

Needs Node 22 or newer.

```sh
npm ci
npm run verify
npx --yes knip@6.46.1
```

`develop` takes pull requests, and `main` holds releases. How a release happens is in [docs/releasing.md](docs/releasing.md).

## License

[MIT](LICENSE)
