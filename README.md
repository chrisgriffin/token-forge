# token-forge

token-forge builds a design system's tokens into CSS custom properties. The tokens are JSON files in the [DTCG](https://www.designtokens.org/tr/2025.10/format/) format, and [Terrazzo](https://terrazzo.app) does the parsing.

- **Themes:** light and dark values on one token. Each theme gets its own `[data-theme]` block, so a light area can sit inside a dark page.
- **The reader's machine:** a page can follow its light or dark setting, set `color-scheme` with the theme, and use a token's value for reduced motion.
- **Breakpoints:** a token can hold a value per breakpoint, written as `@media` blocks from the smallest up.
- **Fluid sizes:** a minimum and a maximum become one `clamp()`.
- **Alpha:** a token can point at another color and set its own opacity.
- **Units:** sizes are written in px in the source and in rem in the CSS.
- **Checks:** a build fails on a color pair with too little contrast in any theme, on text under 12px, on a duration with no value for reduced motion, and on two files that define the same token.
- **Manifest:** a list of every token's final value in each theme, for docs pages.
- **Figma:** variables, text styles and gradients from a Figma file read into the token files.

## Install

Needs Node 22 or newer.

```sh
npm install --save-dev @chrisgriffinio/token-forge
```

## Set up a project

A project has its token files in `tokens/json/` and one `tokens.config.mjs` beside its `package.json`:

```js
import { defineConfig } from "@chrisgriffinio/token-forge"

export default defineConfig({ prefix: "ds" })
```

With the package installed, `npx token-forge build` writes `tokens/css/tokens.css`. `npx token-forge manifest` prints the manifest as JSON.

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

### Values for reduced motion

With `reducedMotion` on, a token can hold a `reduced` value, for a person who asked their machine for less motion. `$value` is its value the rest of the time.

```json
{
  "duration": {
    "fast": {
      "$type": "duration",
      "$value": "{duration.100}",
      "$extensions": { "mode": { "reduced": "{duration.0}" } }
    }
  }
}
```

Every semantic duration needs one, or has to be an alias of a token that has one. So does every transition, or the duration it reads. A token of another type can have one too, except a color. A token with a `reduced` value has no values per theme or per breakpoint.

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
| `themes.colorScheme` | `null` | Which scheme each theme is: `{ light: "light", dark: "dark" }`. Writes `color-scheme` with each theme, so scrollbars and form controls match it. With no token that follows the theme, only `:root` has it. |
| `themes.followSystem` | `false` | A page follows the machine's light or dark setting. See [Follow the machine's theme](#follow-the-machines-theme). |
| `reducedMotion` | `false` | Writes each token's `reduced` value under `prefers-reduced-motion`. See [Values for reduced motion](#values-for-reduced-motion). |
| `fixedColors` | `[]` | Semantic colors with one value for every theme. Every other one needs a value per theme. |
| `breakpoints` | `null` | `{ order: ["sm", "md"], from: "breakpoint" }`: the names, smallest first, and the token group that holds their widths. `from` is `"breakpoint"` when left out. |
| `fluid` | `null` | `{ viewport: [min, max] }`: the two widths a fluid size grows between, each a number of px or an alias. |
| `rem` | `["font-size", "spacing", "radius"]` | Sizes in px that are written in rem, at 16px to 1rem. A token that points at one is in rem too. |
| `internal` | `["font-size"]` | Semantic tokens that never ship. Text styles carry the font sizes instead. |
| `contrast` | `[]` | Color pairs that must pass WCAG AA in every theme: `{ foreground, background, largeText }`. Large text passes at 3:1, and the rest at 4.5:1. |
| `figma` | `null` | The Figma files the tokens come from. See [Read a Figma file](#read-a-figma-file). |

`fixedColors`, `rem` and `internal` take token ids. An id also names everything below it, and `*` stands for one segment: `color.*.brand`.

### Follow the machine's theme

```js
export default defineConfig({
  prefix: "ds",
  themes: {
    names: ["light", "dark", "dim"],
    colorScheme: { light: "light", dark: "dark", dim: "dark" },
    followSystem: true,
  },
})
```

The default theme covers the machines set to its own scheme. The others get the first theme in `names` with the other scheme, here `dark`. A `data-theme` wins over the machine, on the root or on any element below it: set `data-theme="light"` on the root for a page that is only ever light.

## Checks

A build stops, and names each problem, when:

- a contrast pair fails in any theme, or has a see-through color in it
- a text style is under 12px, at the small end of a fluid size too
- two files define the same token, or two tokens make the same property name
- a token has no `$type`, on it or on its group
- a primitive points at another tier, or has a value per theme
- a semantic color, font family or easing curve has a value of its own where it should be an alias
- a duration or a transition has no `reduced` value, or a color has one, with `reducedMotion` on
- a color is outside sRGB, or an id is not kebab-case
- an option names a token that does not exist

A component token that no stylesheet uses is only visible from the stylesheets, so that check is a function for your own tests:

```js
import assert from "node:assert/strict"
import { unusedComponentTokens } from "@chrisgriffinio/token-forge"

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

A token that follows a breakpoint has `breakpoints` in place of `themes`, and one with a value for reduced motion has `reduced`. A fluid size has `fluid`, with its `min` and `max`. A text style has `parts`, with its own properties by CSS name.

## Read a Figma file

`@chrisgriffinio/token-forge/figma` works out what a Figma file would change in the token files. It has two halves, because only a plugin can read a file's variables on every Figma plan. The plugin reads the open file into plain JSON, the snapshot. `syncFigma()` compares that with the tokens in Node. How the snapshot gets from one to the other is up to the project.

In the plugin, `files` is the same object as `figma.files` in the config. Bundle it in, because a plugin has no file system to read a config from:

```js
import {
  buildSnapshot,
  pluginApi,
} from "@chrisgriffinio/token-forge/figma/plugin"

const snapshot = await buildSnapshot(pluginApi(figma), files)
```

In the project:

```js
import { syncFigma, syncReport } from "@chrisgriffinio/token-forge/figma"

const result = await syncFigma({
  snapshot,
  figmaUpdatedAt, // when the Figma file last changed, from its version history for example
  codeUpdatedAt, // when the token files last changed, from git for example
  write: true, // without it, nothing is written
})
console.log(syncReport(result))
```

Every token is compared by what its value comes to, so one that already holds Figma's value keeps the way it is written. A plain value in Figma is written as the primitive that holds it, where the token was an alias before or has to be one. A token is never removed, a Figma variable is never renamed, and a `reduced` value stays as it is. With `reducedMotion` on, a duration that would end up with no `reduced` value is a conflict. The files are written as plain JSON, so run your formatter after.

The result has these lists:

| List | What is in it |
| --- | --- |
| `changes` | What was written, or would be. |
| `held` | Every change, when Figma is not known to be newer than the token files: either time missing is not knowing. The snapshot's own time is when it was taken, so it is never used. `direction` says why. `force: true` takes them anyway. |
| `conflicts` | What the tokens cannot take: an alias with no token behind it, a color no primitive holds, a variable that changed type. None of it is written. |
| `codeOnly` | Tokens Figma has nothing for, in the groups it does have. |
| `leftOut` | Collections the config does not name. |
| `written` | The files that changed. |

### The figma option

```js
figma: {
  files: {
    base: { collections: { primitives: { tier: "primitives" } } },
    web: {
      key: "the key in the file's address",
      collections: {
        theme: { group: "color", axis: "theme" },
        scale: { axis: "breakpoint", fluid: ["font-size"], single: ["stack"] },
        static: {},
      },
    },
  },
  names: { "scale/4x": "spacing.16" },
}
```

A variable's id is its name with a dot for each slash, so `inset/md` is `inset.md`.

| Option | Default | What it does |
| --- | --- | --- |
| `files` | required | Each file by a name of your own, with its `key` and `collections`. The key is only needed when two files have a collection of the same name. |
| `names` | `{}` | Token ids for the names that do not give one, or a function from a name to an id. `null` leaves one out. |
| `unitless` | `["line-height", "opacity", "order", "z-index"]` | New number variables that are not sizes. |
| `percent` | `["opacity"]` | Numbers Figma holds out of 100 and the tokens out of 1. |
| `ignore` | `[]` | Tokens the sync leaves alone. |

A collection takes these:

| Option | Default | What it does |
| --- | --- | --- |
| `tier` | `"semantics"` | Or `"primitives"`. A file that only holds primitives gives no text styles or gradients. |
| `group` | none | Goes in front of each id. With `"color"`, `bg/default` is `color.bg.default`. |
| `axis` | none | `"theme"` or `"breakpoint"`: its modes are the config's themes or breakpoints, by name. |
| `mode` | the first | The one mode to read, with no `axis`. |
| `fluid` | `[]` | On a breakpoint axis, groups that become a fluid size, from the first and last breakpoint. |
| `single` | `[]` | On a breakpoint axis, groups that only take the last breakpoint's value. |

A text style is a `typography` token: `body/lg` is `typography.body.lg`, and `body/lg/bold` is `typography.body.lg-bold`. A gradient paint style is a `gradient` token, and one style per theme, like `hero/light` and `hero/dark`, is one token with a value per theme. The opacity Figma gives the whole gradient is its `token-forge.alpha`.

`buildCensusEnvelopes()` gives the same file as the raw answers of Figma's own tools, for a drift checker that reads those.

## Work on it

```sh
npm ci
npm run verify
npx --yes knip@6.46.1
```

`develop` takes pull requests, and `main` holds releases. How a release happens is in [docs/releasing.md](docs/releasing.md).

## License

[MIT](LICENSE)
