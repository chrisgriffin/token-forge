# token-forge

token-forge will build a design system's tokens into CSS custom properties. The tokens are JSON files in the [DTCG](https://www.designtokens.org/tr/2025.10/format/) format, and [Terrazzo](https://terrazzo.app) does the parsing.

**Nothing is released yet.** The package is empty, and the list below is what the first release is planned to do.

- **Themes:** light and dark values on one token. Each theme gets its own `[data-theme]` block, so a light area can sit inside a dark page.
- **Breakpoints:** a token can hold a value per breakpoint, written as `@media` blocks from the smallest up.
- **Fluid sizes:** a minimum and a maximum become one `clamp()`.
- **Alpha:** a token can point at another color and set its own opacity.
- **Units:** sizes are written in px in the source and in rem in the CSS.
- **Tiers:** primitive, semantic and component tokens live in their own folders. The config says which ones ship as custom properties.
- **Checks:** a build fails on a color pair with too little contrast in any theme, on text under 12px, and on two files that define the same token.
- **Manifest:** a list of every token's final value in each theme, for docs pages.
- **Figma:** variables from a Figma file read into the token files.

A project will keep its token files and one config file. The config holds the prefix, themes, breakpoints and contrast pairs.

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
