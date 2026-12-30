import {
  buildCss,
  buildManifest,
  defineConfig,
  unusedComponentTokens,
  type Config,
} from "@chrisgriffinio/token-forge"
import {
  syncFigma,
  syncReport,
  type Snapshot,
} from "@chrisgriffinio/token-forge/figma"
import {
  buildSnapshot,
  pluginApi,
} from "@chrisgriffinio/token-forge/figma/plugin"

const config: Config = {
  prefix: "ds",
  themes: {
    names: ["light", "dark"],
    colorScheme: { light: "light", dark: "dark" },
    followSystem: true,
  },
  reducedMotion: true,
  fixedColors: ["color.brand"],
  breakpoints: { order: ["sm", "md"] },
  fluid: { viewport: ["{size.min}", 1400] },
  rem: [],
  internal: ["font-size"],
  contrast: [
    { foreground: "color.fg", background: "color.bg", largeText: true },
  ],
  figma: {
    files: { web: { collections: { theme: { axis: "theme" } } } },
    names: { "scale/4x": "spacing.16", old: null },
  },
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

const files = { web: { collections: { static: {} } } }
export const read = (figma: object): Promise<Snapshot> =>
  buildSnapshot(pluginApi(figma), files)
export const report = async (snapshot: Snapshot): Promise<string> =>
  syncReport(await syncFigma({ snapshot, codeUpdatedAt: "2026-01-01" }))

// @ts-expect-error a sync needs a snapshot
syncFigma({ config })
// @ts-expect-error a config needs a prefix
defineConfig({})
// @ts-expect-error the option is "contrast"
defineConfig({ prefix: "ds", contrasts: [] })
// @ts-expect-error a color scheme is "light" or "dark"
defineConfig({ prefix: "ds", themes: { colorScheme: { light: "bright" } } })
// @ts-expect-error a primitive has no name
export const name: string = (await buildManifest())[0].name
