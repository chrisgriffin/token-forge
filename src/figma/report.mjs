// A sync's result for a person to read.

const WHY_HELD = {
  "code-newer": "the token files are newer than the Figma file",
  same: "the token files and the Figma file have the same time",
  unknown: "there is no telling which side is newer",
}

/** A sync's result as Markdown, for a pull request or a terminal. */
export function syncReport(result) {
  const { direction, changes, held, conflicts, codeOnly, leftOut } = result
  const cell = text => String(text ?? "").replace(/\|/g, "\\|")
  const table = (heads, rows) =>
    [heads, heads.map(() => "---"), ...rows]
      .map(row => `| ${row.map(cell).join(" | ")} |`)
      .join("\n")
  const changeTable = list =>
    table(
      ["Token", "In code", "In Figma"],
      list.map(({ id, from, to }) => [id, from ?? "new", to]),
    )
  const sections = [
    changes.length && [`Changes (${changes.length})`, changeTable(changes)],
    held.length && [
      `Held back (${held.length}): ${WHY_HELD[direction]}`,
      changeTable(held),
    ],
    conflicts.length && [
      `Not synced (${conflicts.length})`,
      table(
        ["Name", "Problem", "In code", "In Figma"],
        conflicts.map(({ id, problem, code, figma }) => [
          id,
          problem,
          code,
          figma,
        ]),
      ),
    ],
    codeOnly.length && [
      `In code and not in Figma (${codeOnly.length})`,
      codeOnly.map(id => `- ${id}`).join("\n"),
    ],
    leftOut.length && [
      `Collections the config does not name (${leftOut.length})`,
      leftOut.map(name => `- ${name}`).join("\n"),
    ],
  ].filter(Boolean)
  return sections.length
    ? `${sections.map(([title, body]) => `### ${title}\n\n${body}`).join("\n\n")}\n`
    : "The token files match Figma.\n"
}
