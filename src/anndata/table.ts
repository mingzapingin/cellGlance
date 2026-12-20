// Display helpers for dataframe tables: cell text and sort order. Pure functions, tested in table.test.ts.
import { BOOL_MISSING, type ColumnData, type DataFrameTable } from './types'

export interface Cell {
  text: string
  missing: boolean
}

const MISSING: Cell = { text: '—', missing: true }

export function formatNumber(v: number, isInt: boolean): string {
  if (isInt || Number.isInteger(v)) return String(v)
  const a = Math.abs(v)
  if (a !== 0 && (a < 1e-3 || a >= 1e6)) return v.toExponential(3)
  return String(Number(v.toPrecision(5)))
}

export function cellAt(data: ColumnData, row: number): Cell {
  switch (data.kind) {
    case 'categorical': {
      const c = data.codes[row]
      return c < 0 || c >= data.categories.length ? MISSING : { text: data.categories[c], missing: false }
    }
    case 'int':
    case 'nullable-int':
    case 'float': {
      const v = data.values[row]
      return Number.isNaN(v) ? MISSING : { text: formatNumber(v, data.kind !== 'float'), missing: false }
    }
    case 'bool':
    case 'nullable-bool': {
      const v = data.values[row]
      return v === BOOL_MISSING ? MISSING : { text: v ? 'true' : 'false', missing: false }
    }
    case 'string':
    case 'nullable-string': {
      const v = data.values[row]
      return v === null ? MISSING : { text: v, missing: false }
    }
    default:
      return { text: '?', missing: true }
  }
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/** Sort key per row: number or string, or null for missing (always sorted last). */
function keys(data: ColumnData): (number | string | null)[] | Float64Array {
  switch (data.kind) {
    case 'categorical': {
      // order categories by label, unless the categorical is ordered
      const rank = new Float64Array(data.categories.length)
      const order = data.categories.map((_, i) => i)
      if (!data.ordered) order.sort((a, b) => compareStrings(data.categories[a], data.categories[b]))
      order.forEach((cat, r) => (rank[cat] = r))
      return Float64Array.from(data.codes, (c) => (c < 0 ? NaN : rank[c]))
    }
    case 'int':
    case 'nullable-int':
    case 'float':
      return data.values
    case 'bool':
    case 'nullable-bool':
      return Float64Array.from(data.values, (v) => (v === BOOL_MISSING ? NaN : v))
    case 'string':
    case 'nullable-string':
      return data.values
    default:
      return []
  }
}

/** Row order for a column (`column` = -1 for the index), missing values last in both directions. */
export function sortOrder(table: DataFrameTable, column: number, descending: boolean): Int32Array {
  const n = table.index.length
  const order = Int32Array.from({ length: n }, (_, i) => i)
  const k = column < 0 ? table.index : keys(table.columns[column].data)
  const sign = descending ? -1 : 1
  const isMissing = (v: number | string | null | undefined) =>
    v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))
  order.sort((a, b) => {
    const va = k[a]
    const vb = k[b]
    const ma = isMissing(va)
    const mb = isMissing(vb)
    if (ma || mb) return ma === mb ? a - b : ma ? 1 : -1
    const c =
      typeof va === 'number' ? (va as number) - (vb as number) : compareStrings(va as string, vb as string)
    return c === 0 ? a - b : sign * c
  })
  return order
}
