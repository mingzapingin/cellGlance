// Point colours for the embedding plot. Palettes come from the dataviz skill's validated reference palette
// (categorical slots in fixed order, a single-hue blue ramp for magnitude), stepped separately for dark mode.
//
// Deviation from that skill, by design: it validates only 3 categorical slots for scatter plots and folds the rest
// into "Other". Cell-type columns routinely have 10-40 categories, so we use the file's own colours
// (uns/<col>_colors) when present, else 8 slots plus "Other"; identity never relies on colour alone (hover names
// the category, clicking a legend entry highlights it, and the obs table is the table view).

export type Mode = 'light' | 'dark'
export type Rgba = [number, number, number, number]

export const CATEGORICAL: Record<Mode, string[]> = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
}

/** Blue ramp (steps 100-700 of the reference palette), lightest first. */
const BLUE = [
  '#cce3fd',
  '#b6d5f8',
  '#9dc8f7',
  '#84b9f3',
  '#6aabf1',
  '#519ced',
  '#338ced',
  '#257de0',
  '#2370cd',
  '#1b64be',
  '#1757ac',
  '#0f4a96',
  '#0e3d7e',
]
/** Low end first. The step nearest the surface is held off it (light: from step 250; dark: from step 600), so
 * the smallest non-zero value still stands apart from the grey used for zero and missing. */
export const SEQUENTIAL: Record<Mode, string[]> = {
  light: BLUE.slice(3),
  dark: BLUE.slice(0, 11).reverse(),
}

/** "Other" categories and zero expression: recessive greys that sit back from the surface. */
export const OTHER: Record<Mode, string> = { light: '#b8b8b8', dark: '#555555' }
export const ZERO: Record<Mode, string> = { light: '#e4e4e4', dark: '#2c2c2c' }
export const MISSING: Record<Mode, string> = { light: '#f0f0f0', dark: '#242424' }

export const MAX_SLOTS = CATEGORICAL.light.length

export function hexToRgba(hex: string, alpha = 255): Rgba {
  const h = hex.replace('#', '')
  const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) : alpha
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), a]
}

export interface LegendEntry {
  label: string
  color: string
  count: number
  /** true when this category is drawn as "Other" */
  other: boolean
}

/** Colour per category. File colours win; otherwise up to 8 slots in category order (colour follows the category,
 * never its rank), and with more than 8 categories the 7 largest keep slots and the rest are "Other". */
export function categoryPalette(
  categories: string[],
  codes: Int32Array,
  mode: Mode,
  fileColors?: string[],
): LegendEntry[] {
  const counts = new Array<number>(categories.length).fill(0)
  for (let i = 0; i < codes.length; i++) if (codes[i] >= 0 && codes[i] < categories.length) counts[codes[i]]++
  if (fileColors && fileColors.length >= categories.length) {
    return categories.map((label, i) => ({
      label,
      color: fileColors[i].slice(0, 7),
      count: counts[i],
      other: false,
    }))
  }
  const slots = CATEGORICAL[mode]
  let colored: Set<number>
  if (categories.length <= MAX_SLOTS) {
    colored = new Set(categories.map((_, i) => i))
  } else {
    const bySize = categories.map((_, i) => i).sort((a, b) => counts[b] - counts[a] || a - b)
    colored = new Set(bySize.slice(0, MAX_SLOTS - 1))
  }
  let slot = 0
  return categories.map((label, i) => {
    if (!colored.has(i)) return { label, color: OTHER[mode], count: counts[i], other: true }
    return { label, color: slots[slot++], count: counts[i], other: false }
  })
}

/** RGBA per point from category codes. With `highlight` set, every other category is drawn as faint "Other". */
export function categoryColors(
  codes: Int32Array,
  legend: LegendEntry[],
  mode: Mode,
  highlight: number | null = null,
): Uint8Array {
  const rgba = legend.map((e, i) =>
    highlight === null || i === highlight ? hexToRgba(e.color) : hexToRgba(OTHER[mode], 90),
  )
  const missing = hexToRgba(MISSING[mode])
  const out = new Uint8Array(codes.length * 4)
  for (let i = 0; i < codes.length; i++) {
    const c = codes[i]
    out.set(c >= 0 && c < rgba.length ? rgba[c] : missing, i * 4)
  }
  return out
}

/** Draw order so that highlighted points sit on top. */
export function categoryOrder(codes: Int32Array, highlight: number | null): Int32Array | null {
  if (highlight === null) return null
  const order = Int32Array.from({ length: codes.length }, (_, i) => i)
  return order.sort((a, b) => Number(codes[a] === highlight) - Number(codes[b] === highlight) || a - b)
}

export interface Scale {
  min: number
  max: number
}

/** Range of the finite values; `fromZero` pins the bottom at 0 (expression). */
export function scaleOf(values: ArrayLike<number>, fromZero: boolean): Scale {
  let min = Infinity
  let max = -Infinity
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    if (!Number.isFinite(v)) continue
    if (v < min) min = v
    if (v > max) max = v
  }
  if (min === Infinity) return { min: 0, max: 0 }
  return { min: fromZero ? Math.min(0, min) : min, max }
}

export function rampColor(t: number, mode: Mode): Rgba {
  const ramp = SEQUENTIAL[mode]
  const x = Math.min(1, Math.max(0, t)) * (ramp.length - 1)
  const i = Math.min(ramp.length - 2, Math.floor(x))
  const f = x - i
  const a = hexToRgba(ramp[i])
  const b = hexToRgba(ramp[i + 1])
  return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * f)).concat(255) as Rgba
}

/** RGBA per point from numbers. NaN is "missing"; with `zeroIsGrey`, exact zeros (not expressed) are grey. */
export function continuousColors(
  values: ArrayLike<number>,
  scale: Scale,
  mode: Mode,
  zeroIsGrey: boolean,
): Uint8Array {
  const lut: Rgba[] = Array.from({ length: 256 }, (_, i) => rampColor(i / 255, mode))
  const zero = hexToRgba(ZERO[mode])
  const missing = hexToRgba(MISSING[mode])
  const span = scale.max - scale.min
  const out = new Uint8Array(values.length * 4)
  for (let i = 0; i < values.length; i++) {
    const v = values[i]
    let c: Rgba
    if (!Number.isFinite(v)) c = missing
    else if (zeroIsGrey && v === 0) c = zero
    else c = lut[span > 0 ? Math.round(((v - scale.min) / span) * 255) : 255]
    out.set(c, i * 4)
  }
  return out
}

/** Draw order: missing first, then increasing value, so high values are drawn on top. */
export function valueOrder(values: ArrayLike<number>): Int32Array {
  const order = Int32Array.from({ length: values.length }, (_, i) => i)
  const key = (i: number) => (Number.isFinite(values[i]) ? values[i] : -Infinity)
  return order.sort((a, b) => key(a) - key(b) || a - b)
}
