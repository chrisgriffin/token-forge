// A component token exists only for its component, so one that no stylesheet
// uses is dead. Nothing in the token files can show that; the stylesheets can.
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"

import { defineConfig, loadConfig } from "./config.mjs"
import { loadSource, SOURCE_DIR } from "./source.mjs"

const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** The names in `names` whose `var()` is nowhere in `css`, comments aside. */
export function unusedNames(names, css) {
  const code = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")
  return names.filter(
    name => !new RegExp(`var\\(\\s*${escape(name)}\\s*[,)]`).test(code),
  )
}

/**
 * The component tokens no stylesheet under `stylesheets` uses, as custom
 * property names. Reads every .css and .scss file in the folder.
 */
export async function unusedComponentTokens({
  cwd = process.cwd(),
  config,
  stylesheets = "components",
} = {}) {
  const { prefix } = config ? defineConfig(config) : await loadConfig(cwd)
  const names = [...loadSource(path.resolve(cwd, SOURCE_DIR)).values()]
    .filter(({ tier }) => tier === "component")
    .map(({ id }) => `--${prefix}-${id.replaceAll(".", "-")}`)
  const dir = path.resolve(cwd, stylesheets)
  const css = readdirSync(dir, { recursive: true })
    .filter(file => /\.s?css$/.test(file))
    .map(file => readFileSync(path.join(dir, file), "utf8"))
    .join("\n")
  return unusedNames(names, css)
}
