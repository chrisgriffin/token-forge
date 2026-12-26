# Spec: read a Figma file into the token files

Issue: [#5](https://github.com/chrisgriffin/token-forge/issues/5)

## Overview

`token-forge/figma` has two halves. One runs inside a Figma plugin and reads the open file into plain JSON, the snapshot. The other runs in Node and works out what that snapshot would change in the token files. A project with no Figma file never loads either.

## Requirements

- **Snapshot:** the collections the config lists for the open file, with every mode, plus text styles and gradient paint styles. Aliases, a color's own opacity, curves and durations keep their form. A value that cannot be read is `{}` and is never written.
- **Census:** the same file as the two raw envelopes a drift checker reads, with every alias also resolved.
- **Names:** a variable's id is its name with `/` as `.`, under its collection's `group` when it has one. `names` overrides one, and `null` leaves it out.
- **Axes:** a `theme` or `breakpoint` collection fills `$extensions.mode`. In a breakpoint collection, `fluid` groups become `token-forge.fluid` from the first and last mode, and `single` groups take the last mode's value.
- **Compare by value:** a token whose value already comes to what Figma holds is left as written. A plain value is written as the primitive that holds it when the token was an alias or has to be one.
- **Held back:** everything, unless the Figma file is known to be newer than the token files or the caller forces it.
- **Conflicts:** an alias with no token behind it, a value no primitive holds, a changed type, an unknown mode, a new group no file holds. Each is reported and not written.
- **Never:** a token is never removed, and a variable is never renamed.
- **Config:** `figma`, with `files`, `names`, `unitless`, `percent` and `ignore`.

## Success criteria

- [ ] `buildSnapshot()` and `buildCensusEnvelopes()` read an open Figma file's variables, text styles and gradients through the Plugin API into plain JSON.
- [ ] `syncFigma()` takes a snapshot and returns what would change in the token files: aliases, themes, breakpoints, alpha, fluid sizes, gradients, curves, durations and text styles. It writes only when asked to.
- [ ] A change older than the token files is held back and reported, and so is an alias with no token behind it. Neither is written.
- [ ] File keys, collections, names and the units a project's variables use come from the config's `figma` option.
- [ ] **Runnable:** `node -e 'import("token-forge/figma").then(m => process.exit(m.syncFigma ? 0 : 1))'` exits 0. It exits 1 on `develop` today.
