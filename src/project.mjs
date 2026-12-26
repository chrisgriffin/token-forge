// Where every entry point starts: the folder, its config and its tokens.
import path from "node:path"
import { fileURLToPath } from "node:url"

import { defineConfig, loadConfig } from "./config.mjs"
import { loadSource, SOURCE_DIR } from "./source.mjs"

/**
 * Reads a project from `{ cwd, config }`, both optional. `nameOf(id)` is a
 * token's custom property.
 */
export async function openProject({ cwd = process.cwd(), config } = {}) {
  const root = path.resolve(cwd instanceof URL ? fileURLToPath(cwd) : cwd)
  const options = config ? defineConfig(config) : await loadConfig(root)
  return {
    root,
    config: options,
    tokens: loadSource(path.join(root, SOURCE_DIR)),
    nameOf: id => `--${options.prefix}-${id.replaceAll(".", "-")}`,
  }
}
