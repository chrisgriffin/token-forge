#!/usr/bin/env node
import { mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"

import { buildCss, CSS_FILE } from "./build.mjs"
import { buildManifest } from "./manifest.mjs"

const USAGE = `Usage: token-forge <command>, in a folder with a tokens.config.mjs

  build      write ${CSS_FILE} from tokens/json/
  manifest   print every token's final value as JSON`

const COMMANDS = {
  async build() {
    const css = await buildCss()
    mkdirSync(path.dirname(CSS_FILE), { recursive: true })
    writeFileSync(CSS_FILE, css)
    console.log(`Built ${CSS_FILE}`)
  },
  async manifest() {
    process.stdout.write(`${JSON.stringify(await buildManifest(), null, 2)}\n`)
  },
}

const [command, ...rest] = process.argv.slice(2)
if (command === "--help" || command === "-h") console.log(USAGE)
else if (!Object.hasOwn(COMMANDS, command ?? "") || rest.length) {
  console.error(USAGE)
  process.exitCode = 1
} else
  try {
    await COMMANDS[command]()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
