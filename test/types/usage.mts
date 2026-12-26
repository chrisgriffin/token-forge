import {
  buildCss,
  buildManifest,
  defineConfig,
  unusedComponentTokens,
  type Config,
} from "token-forge"

const config: Config = {
  prefix: "ds",
  themes: { names: ["light", "dark"] },
  fixedColors: ["color.brand"],
  breakpoints: { order: ["sm", "md"] },
  fluid: { viewport: ["{size.min}", 1400] },
  rem: [],
  internal: ["font-size"],
  contrast: [
    { foreground: "color.fg", background: "color.bg", largeText: true },
  ],
}
export default defineConfig(config)

export const css: string = await buildCss()
export const built: string = await buildCss({ cwd: "packages/tokens", config })
export const unused: string[] = await unusedComponentTokens({
  stylesheets: "src",
})
export const dark: (string | undefined)[] = (await buildManifest()).map(
  token => token.themes?.dark,
)

// @ts-expect-error a config needs a prefix
defineConfig({})
// @ts-expect-error the option is "contrast"
defineConfig({ prefix: "ds", contrasts: [] })
// @ts-expect-error a primitive has no name
export const name: string = (await buildManifest())[0].name
