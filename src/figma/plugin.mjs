// The half that runs inside a Figma plugin: the open file as plain JSON. Only
// a plugin can read a file's variables on every Figma plan. Nothing here
// imports Node, so a plugin can bundle this file as it is.
//
// A snapshot holds each value as a ref:
//
//   { alias, collection }            another variable, by name
//   { rgba: [r, g, b, a] }           a color, 0 to 1
//   { number } { string } { boolean }
//   { cubicBezier: [x1, y1, x2, y2] }, { durationMs }
//   { …, opacity }                   a color with its own opacity, a ref too
//   {}                               a value that could not be read

const round = n => Math.round(n * 10000) / 10000
const isAlias = value => value?.type === "VARIABLE_ALIAS"
// A color with an opacity of its own. Either half can be an alias.
const isPair = value =>
  value !== null && typeof value === "object" && "color" in value
const halvesOf = value =>
  isPair(value) ? [value.color, value.opacity] : [value]

/** The Plugin API calls the two readers make, from a plugin's `figma`. */
export function pluginApi(figma) {
  return {
    fileKey: figma.fileKey,
    now: () => new Date().toISOString(),
    collections: () => figma.variables.getLocalVariableCollectionsAsync(),
    collection: id => figma.variables.getVariableCollectionByIdAsync(id),
    variable: id => figma.variables.getVariableByIdAsync(id),
    textStyles: () => figma.getLocalTextStylesAsync(),
    paintStyles: () => figma.getLocalPaintStylesAsync(),
  }
}

async function aliasRef(id, api) {
  const target = await api.variable(id)
  if (!target) return {} // From a library the file no longer uses.
  const collection = await api.collection(target.variableCollectionId)
  return {
    alias: target.name,
    ...(collection && { collection: collection.name }),
  }
}

async function toRef(value, type, api) {
  if (isAlias(value)) return aliasRef(value.id, api)
  if (type === "EASING") {
    // CSS has no one curve for a spring.
    const curve = value?.easingFunctionCubicBezier
    return value?.type === "CUSTOM_CUBIC_BEZIER" && curve
      ? {
          cubicBezier: [curve.x1, curve.y1, curve.x2, curve.y2].map(round),
        }
      : {}
  }
  if (type === "TIMING" && typeof value === "number")
    return { durationMs: round(value * 1000) }
  if (value !== null && typeof value === "object") {
    if (isPair(value))
      return {
        ...(await toRef(value.color, type, api)),
        opacity: await toRef(value.opacity, "FLOAT", api),
      }
    if ("r" in value) return { rgba: rgbaOf(value) }
    return {}
  }
  if (["number", "string", "boolean"].includes(typeof value))
    return { [typeof value]: value }
  return {}
}

const rgbaOf = ({ r, g, b, a = 1 }) => [r, g, b, a]

// The variables a style binds, by property. A binding is one alias, or a list
// of one for each run of text.
async function boundRefs(bound, api) {
  const refs = {}
  for (const [property, binding] of Object.entries(bound ?? {})) {
    const first = [binding].flat()[0]
    if (isAlias(first)) refs[property] = await aliasRef(first.id, api)
  }
  return refs
}

async function textStyleOf(style, api) {
  const { lineHeight, letterSpacing, fontSize } = style
  return {
    name: style.name,
    fontFamily: style.fontName.family,
    fontStyle: style.fontName.style,
    fontSizePx: fontSize,
    ...(lineHeight?.unit === "PERCENT" && {
      lineHeight: round(lineHeight.value / 100),
    }),
    ...(lineHeight?.unit === "PIXELS" && {
      lineHeight: round(lineHeight.value / fontSize),
    }),
    letterSpacingEm: round(
      letterSpacing?.unit === "PIXELS"
        ? letterSpacing.value / fontSize
        : (letterSpacing?.value ?? 0) / 100,
    ),
    bound: await boundRefs(style.boundVariables, api),
  }
}

const GRADIENTS = {
  GRADIENT_LINEAR: "linear",
  GRADIENT_RADIAL: "radial",
  GRADIENT_ANGULAR: "conic",
  GRADIENT_DIAMOND: "diamond",
}

// Which way a gradient runs, as a CSS angle: 0 is up and 90 is right. The
// transform maps the layer to the gradient, so its inverse turns the
// gradient's own axis into the layer's. True for a square; Figma stretches
// the angle with the layer and CSS does not.
function angleOf([[a, c], [b, d]]) {
  const size = a * d - b * c
  const degrees = (Math.atan2(d / size, b / size) * 180) / Math.PI
  return round((degrees + 360) % 360)
}

async function gradientStyleOf(style, api) {
  const paint = style.paints?.find(({ type }) => type in GRADIENTS)
  if (!paint) return undefined
  const kind = GRADIENTS[paint.type]
  // 0 to 1, where a variable's is out of 100, and never on the stops.
  const opacity = round(paint.opacity ?? 1)
  return {
    name: style.name,
    kind,
    ...(["linear", "conic"].includes(kind) &&
      paint.gradientTransform && { angle: angleOf(paint.gradientTransform) }),
    ...(opacity < 1 && { opacity }),
    stops: await Promise.all(
      paint.gradientStops.map(async ({ position, color, boundVariables }) => ({
        position: round(position),
        rgba: rgbaOf(color),
        ...(isAlias(boundVariables?.color) &&
          (await aliasRef(boundVariables.color.id, api))),
      })),
    ),
  }
}

/** Which of the config's files is open: by its key, else by its collections. */
function openFile(files, fileKey, names) {
  const entries = Object.entries(files)
  const found =
    entries.find(([, { key }]) => key && key === fileKey) ??
    entries.find(([, { collections }]) =>
      names.some(name => name in collections),
    )
  if (!found)
    throw new Error(
      `token-forge: this file has none of the collections in the config's "figma.files"; it has ${names.join(", ") || "none"}`,
    )
  return found
}

const hasStyles = ({ collections }) =>
  Object.values(collections).some(({ tier }) => tier !== "primitives")

/**
 * The open file, for `syncFigma`. `files` is the config's `figma.files`. A
 * file that only holds primitives gives no styles.
 */
export async function buildSnapshot(api, files) {
  const local = await api.collections()
  const [file, settings] = openFile(
    files,
    api.fileKey,
    local.map(({ name }) => name),
  )
  const isListed = ({ name }) => name in settings.collections
  const collections = []
  for (const { name, modes, variableIds } of local.filter(isListed)) {
    const variables = await Promise.all(variableIds.map(id => api.variable(id)))
    collections.push({
      name,
      modes: modes.map(mode => mode.name),
      variables: await Promise.all(
        variables.filter(Boolean).map(async variable => ({
          name: variable.name,
          type: variable.resolvedType,
          values: Object.fromEntries(
            await Promise.all(
              modes.map(async ({ modeId, name: mode }) => [
                mode,
                await toRef(
                  variable.valuesByMode[modeId],
                  variable.resolvedType,
                  api,
                ),
              ]),
            ),
          ),
        })),
      ),
    })
  }
  const styles = hasStyles(settings)
  const each = async (list, read) =>
    (await Promise.all(list.map(style => read(style, api)))).filter(Boolean)
  return {
    file,
    updatedAt: api.now(),
    collections,
    leftOut: local.filter(c => !isListed(c)).map(({ name }) => name),
    textStyles: styles ? await each(await api.textStyles(), textStyleOf) : [],
    gradients: styles
      ? await each(await api.paintStyles(), gradientStyleOf)
      : [],
  }
}

// A value with every alias followed to its end, or undefined. A target in
// another collection is read in that collection's default mode, unless it has
// the same mode.
async function resolveValue(value, modeId, api, seen = []) {
  if (isPair(value)) {
    const [color, opacity] = await Promise.all(
      halvesOf(value).map(half => resolveValue(half, modeId, api, seen)),
    )
    return color && typeof opacity === "number"
      ? { ...color, a: (color.a ?? 1) * (opacity / 100) }
      : undefined
  }
  if (!isAlias(value))
    return value !== null && typeof value === "object" && "type" in value
      ? undefined
      : value
  if (seen.includes(value.id)) return undefined
  const target = await api.variable(value.id)
  if (!target) return undefined
  const modes = Object.keys(target.valuesByMode)
  const collection = await api.collection(target.variableCollectionId)
  const mode = modes.includes(modeId)
    ? modeId
    : (collection?.defaultModeId ?? modes[0])
  return resolveValue(target.valuesByMode[mode], mode, api, [...seen, value.id])
}

/**
 * The same file as the raw envelopes a drift checker reads: every variable,
 * the ones its aliases reach included, and every text style.
 */
export async function buildCensusEnvelopes(api, snapshot, files) {
  const kept = new Set(snapshot.collections.map(({ name }) => name))
  const collections = new Map()
  const queue = []
  for (const collection of await api.collections()) {
    if (!kept.has(collection.name)) continue
    const { id, name, defaultModeId, modes } = collection
    collections.set(id, { id, name, defaultModeId, modes })
    queue.push(...collection.variableIds)
  }

  const variables = []
  const seen = new Set()
  for (const id of queue) {
    if (seen.has(id)) continue
    seen.add(id)
    const variable = await api.variable(id)
    if (!variable) continue
    const { name, resolvedType, variableCollectionId, valuesByMode } = variable
    if (!collections.has(variableCollectionId)) {
      const library = await api.collection(variableCollectionId)
      const modeIds = Object.keys(valuesByMode)
      collections.set(variableCollectionId, {
        id: variableCollectionId,
        name: library?.name ?? "library",
        defaultModeId: library?.defaultModeId ?? modeIds[0],
        modes:
          library?.modes ?? modeIds.map(modeId => ({ modeId, name: modeId })),
      })
    }
    const resolvedValuesByMode = {}
    for (const { modeId, name: mode } of collections.get(variableCollectionId)
      .modes) {
      const raw = valuesByMode[modeId]
      for (const half of halvesOf(raw)) if (isAlias(half)) queue.push(half.id)
      const value = await resolveValue(raw, modeId, api)
      if (value !== undefined) resolvedValuesByMode[mode] = { value }
    }
    variables.push({
      id: variable.id,
      name,
      resolvedType,
      variableCollectionId,
      valuesByMode,
      resolvedValuesByMode,
    })
  }

  const settings = files[snapshot.file]
  const envelope = (tool, payload) => ({
    provider: "figma",
    providerVersion: "token-forge",
    fileKey: api.fileKey ?? settings.key,
    tool,
    gatheredAt: snapshot.updatedAt,
    payload,
  })
  const styles = hasStyles(settings)
    ? (await api.textStyles()).map(style => ({
        name: style.name,
        fontFamily: style.fontName.family,
        fontStyle: style.fontName.style,
        fontSize: style.fontSize,
        lineHeight: style.lineHeight,
        letterSpacing: style.letterSpacing,
        textCase: style.textCase,
        textDecoration: style.textDecoration,
      }))
    : undefined
  return [
    envelope("figma_get_variables", {
      variables,
      variableCollections: [...collections.values()],
    }),
    ...(styles ? [envelope("figma_get_text_styles", { styles })] : []),
  ]
}
