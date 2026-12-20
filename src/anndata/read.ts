// Read AnnData structure and dataframe columns from an open HDF5 file (h5wasm, browser or Node build).
// Handles the on-disk layouts of anndata < 0.7, 0.7 and >= 0.8. Never reads X values here.
import type { Dataset, Entity, Group, Metadata } from 'h5wasm'
import { H5T, isBoolEnum, metaDtype } from '../h5/dtype'
import {
  BOOL_MISSING,
  type AnnDataSummary,
  type ColumnData,
  type ColumnInfo,
  type ColumnKind,
  type DataFrameTable,
  type EmbeddingInfo,
  type Layout,
  type MatrixInfo,
} from './types'

// ---------------------------------------------------------------- small helpers

function isGroup(e: Entity | null | undefined): e is Group {
  return !!e && (e as { type?: string }).type === 'Group'
}

function isDataset(e: Entity | null | undefined): e is Dataset {
  return !!e && (e as { type?: string }).type === 'Dataset'
}

function getEntity(g: Group, path: string): Entity | null {
  // h5wasm's get() throws or returns null for a missing path depending on version; normalise to null
  try {
    return hasPath(g, path) ? g.get(path) : null
  } catch {
    return null
  }
}

function hasPath(g: Group, path: string): boolean {
  let cur: Group = g
  const parts = path.split('/').filter(Boolean)
  for (let i = 0; i < parts.length; i++) {
    if (!cur.keys().includes(parts[i])) return false
    if (i < parts.length - 1) {
      const next = cur.get(parts[i])
      if (!isGroup(next)) return false
      cur = next
    }
  }
  return true
}

function attrValue(obj: Group | Dataset, name: string): unknown {
  const a = obj.attrs[name]
  return a ? a.value : undefined
}

function attrString(obj: Group | Dataset, name: string): string | undefined {
  const v = attrValue(obj, name)
  return typeof v === 'string' ? v : undefined
}

function attrStrings(obj: Group | Dataset, name: string): string[] {
  const v = attrValue(obj, name)
  if (Array.isArray(v) && v.every((x) => typeof x === 'string')) return v as string[]
  if (typeof v === 'string') return [v]
  return [] // e.g. an empty column-order is written as an empty float array
}

function attrNumbers(obj: Group | Dataset, name: string): number[] | null {
  const v = attrValue(obj, name)
  if (v === undefined || v === null) return null
  if (ArrayBuffer.isView(v) || Array.isArray(v)) return Array.from(v as ArrayLike<number | bigint>, Number)
  if (typeof v === 'number' || typeof v === 'bigint') return [Number(v)]
  return null
}

function encodingType(obj: Group | Dataset): string | undefined {
  return attrString(obj, 'encoding-type')
}

export function toFloat64(v: unknown): Float64Array {
  if (v instanceof Float64Array) return v
  if (v instanceof BigInt64Array || v instanceof BigUint64Array) {
    const out = new Float64Array(v.length)
    for (let i = 0; i < v.length; i++) out[i] = Number(v[i])
    return out
  }
  if (ArrayBuffer.isView(v)) return Float64Array.from(v as unknown as ArrayLike<number>)
  if (Array.isArray(v)) return Float64Array.from(v, (x) => (x === null || x === undefined ? NaN : Number(x)))
  if (typeof v === 'number' || typeof v === 'bigint') return Float64Array.of(Number(v))
  return new Float64Array(0)
}

function toInt32(v: unknown): Int32Array {
  if (v instanceof Int32Array) return v
  if (v instanceof BigInt64Array || v instanceof BigUint64Array) return Int32Array.from(v, Number)
  if (ArrayBuffer.isView(v)) return Int32Array.from(v as unknown as ArrayLike<number>)
  if (Array.isArray(v)) return Int32Array.from(v, (x) => Number(x))
  return new Int32Array(0)
}

function toStrings(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x))
  if (ArrayBuffer.isView(v)) return Array.from(v as unknown as ArrayLike<number>, (x) => String(x))
  if (v === null || v === undefined) return []
  return [String(v)]
}

function toBoolMask(v: unknown): Uint8Array {
  if (ArrayBuffer.isView(v) && !(v instanceof BigInt64Array || v instanceof BigUint64Array)) {
    return Uint8Array.from(v as unknown as ArrayLike<number>, (x) => (x ? 1 : 0))
  }
  if (Array.isArray(v)) return Uint8Array.from(v, (x) => (x ? 1 : 0))
  return new Uint8Array(0)
}

/** HDF5 filters this app can decode: built into h5wasm (1-6), plus LZF from h5wasm-plugins, which the caller must
 * install (the worker does; tests use install_local_plugins). */
const SUPPORTED_FILTERS = new Set([1, 2, 3, 4, 5, 6, 32000])

export class UnsupportedFilterError extends Error {}

/** Throw a clear error if a dataset uses compression we cannot decode: h5wasm would crash instead. */
export function checkFilters(ds: Dataset): void {
  const bad = ds.filters.filter((f) => !SUPPORTED_FILTERS.has(f.id))
  if (bad.length) {
    const names = bad.map((f) => FILTER_NAMES[f.id] ?? f.name ?? `filter ${f.id}`).join(', ')
    throw new UnsupportedFilterError(`${ds.path}: compression "${names}" is not supported yet`)
  }
}

/** Read a dataset's values after checking its compression. */
export function readValue(ds: Dataset): unknown {
  checkFilters(ds)
  return ds.value
}

const FILTER_NAMES: Record<number, string> = {
  1: 'gzip',
  2: 'shuffle',
  3: 'fletcher32',
  4: 'szip',
  307: 'bzip2',
  32000: 'lzf',
  32001: 'blosc',
  32015: 'zstd',
}

function filterNames(ds: Dataset): string[] {
  try {
    return ds.filters.map((f) => FILTER_NAMES[f.id] ?? f.name ?? `filter-${f.id}`)
  } catch {
    return []
  }
}

function kindFromMeta(meta: Metadata): ColumnKind {
  if (meta.type === H5T.ENUM && isBoolEnum(meta)) return 'bool'
  if (meta.type === H5T.INTEGER) return 'int'
  if (meta.type === H5T.FLOAT) return 'float'
  if (meta.type === H5T.STRING) return 'string'
  return 'unknown'
}

function valuesForKind(kind: ColumnKind, raw: unknown): ColumnData {
  switch (kind) {
    case 'int':
    case 'float':
      return { kind, values: toFloat64(raw) }
    case 'bool':
      return { kind, values: toBoolMask(raw) }
    case 'string':
      return { kind, values: toStrings(raw) }
    default:
      return { kind: 'unknown', reason: 'unsupported column type' }
  }
}

// ---------------------------------------------------------------- layout

export function detectLayout(root: Group): Layout {
  const obs = getEntity(root, 'obs')
  if (isDataset(obs)) return 'anndata<0.7'
  if (encodingType(root) === 'anndata') return 'anndata>=0.8'
  if (isGroup(obs)) return 'anndata-0.7'
  return 'unknown'
}

// ---------------------------------------------------------------- dataframes (>= 0.7: a group per dataframe)

function frameIndexName(g: Group): string {
  return attrString(g, '_index') ?? '_index'
}

function frameColumnNames(g: Group): string[] {
  const order = attrStrings(g, 'column-order')
  if (order.length) return order
  const idx = frameIndexName(g)
  return g.keys().filter((k) => k !== idx && k !== '__categories')
}

/** anndata 0.7 stores a categorical column as its codes, with the categories in `__categories/<name>`. */
function categories07(g: Group, name: string): Dataset | null {
  const c = getEntity(g, `__categories/${name}`)
  return isDataset(c) ? c : null
}

function groupColumnInfo(g: Group, name: string): ColumnInfo {
  const e = getEntity(g, name)
  if (isGroup(e)) {
    const enc = encodingType(e)
    if (enc === 'categorical') {
      const codes = getEntity(e, 'codes')
      const cats = getEntity(e, 'categories')
      return {
        name,
        kind: 'categorical',
        dtype: isDataset(codes) ? metaDtype(codes.metadata) : 'unknown',
        nCategories: isDataset(cats) ? (cats.shape?.[0] ?? 0) : 0,
      }
    }
    const values = getEntity(e, 'values')
    const dtype = isDataset(values) ? metaDtype(values.metadata) : 'unknown'
    if (enc === 'nullable-integer') return { name, kind: 'nullable-int', dtype }
    if (enc === 'nullable-boolean') return { name, kind: 'nullable-bool', dtype }
    if (enc === 'nullable-string-array') return { name, kind: 'nullable-string', dtype }
    return { name, kind: 'unknown', dtype: enc ?? 'group' }
  }
  if (isDataset(e)) {
    const cats = categories07(g, name)
    if (cats)
      return { name, kind: 'categorical', dtype: metaDtype(e.metadata), nCategories: cats.shape?.[0] ?? 0 }
    return { name, kind: kindFromMeta(e.metadata), dtype: metaDtype(e.metadata) }
  }
  return { name, kind: 'unknown', dtype: 'missing' }
}

function groupColumnData(g: Group, info: ColumnInfo): ColumnData {
  const e = getEntity(g, info.name)
  if (isGroup(e)) {
    const enc = encodingType(e)
    if (enc === 'categorical') {
      const codes = getEntity(e, 'codes') as Dataset
      const cats = getEntity(e, 'categories') as Dataset
      const ordered = Boolean(attrValue(e, 'ordered'))
      return {
        kind: 'categorical',
        codes: toInt32(readValue(codes)),
        categories: toStrings(readValue(cats)),
        ordered,
      }
    }
    const values = getEntity(e, 'values') as Dataset
    const maskDs = getEntity(e, 'mask') as Dataset | null
    const mask = maskDs ? toBoolMask(readValue(maskDs)) : null
    if (enc === 'nullable-integer') {
      const v = toFloat64(readValue(values))
      if (mask) for (let i = 0; i < v.length; i++) if (mask[i]) v[i] = NaN
      return { kind: 'nullable-int', values: v }
    }
    if (enc === 'nullable-boolean') {
      const v = toBoolMask(readValue(values))
      if (mask) for (let i = 0; i < v.length; i++) if (mask[i]) v[i] = BOOL_MISSING
      return { kind: 'nullable-bool', values: v }
    }
    if (enc === 'nullable-string-array') {
      const v: (string | null)[] = toStrings(readValue(values))
      if (mask) for (let i = 0; i < v.length; i++) if (mask[i]) v[i] = null
      return { kind: 'nullable-string', values: v }
    }
    return { kind: 'unknown', reason: `encoding ${enc ?? 'none'}` }
  }
  if (isDataset(e)) {
    if (info.kind === 'categorical') {
      const cats = categories07(g, info.name) as Dataset
      const ordered = Boolean(attrValue(e, 'ordered'))
      return {
        kind: 'categorical',
        codes: toInt32(readValue(e)),
        categories: toStrings(readValue(cats)),
        ordered,
      }
    }
    return valuesForKind(info.kind, readValue(e))
  }
  return { kind: 'unknown', reason: 'missing' }
}

// ---------------------------------------------------------------- dataframes (< 0.7: one compound dataset)

interface CompoundMember extends Metadata {
  name: string
}

function compoundMembers(ds: Dataset): CompoundMember[] {
  return (ds.metadata.compound_type?.members ?? []) as CompoundMember[]
}

/** anndata < 0.7 keeps a categorical's labels in `uns/<column>_categories`. */
function legacyCategories(root: Group, column: string): Dataset | null {
  const c = getEntity(root, `uns/${column}_categories`)
  return isDataset(c) ? c : null
}

function legacyColumnInfo(root: Group, m: CompoundMember): ColumnInfo {
  const cats = legacyCategories(root, m.name)
  if (cats && m.type === H5T.INTEGER) {
    return { name: m.name, kind: 'categorical', dtype: metaDtype(m), nCategories: cats.shape?.[0] ?? 0 }
  }
  return { name: m.name, kind: kindFromMeta(m), dtype: metaDtype(m) }
}

function legacyFrame(ds: Dataset): { indexField: number; members: CompoundMember[] } {
  const members = compoundMembers(ds)
  const indexField = members.findIndex((m) => m.name === 'index')
  return { indexField, members }
}

function transpose(rows: unknown[][], field: number): unknown[] {
  const out = new Array(rows.length)
  for (let i = 0; i < rows.length; i++) out[i] = rows[i][field]
  return out
}

// ---------------------------------------------------------------- matrices and embeddings

function product(shape: number[] | null): number | null {
  return shape ? shape.reduce((a, b) => a * b, 1) : null
}

export function matrixInfo(root: Group, path: string): MatrixInfo | null {
  const e = getEntity(root, path)
  if (isDataset(e)) {
    return {
      path,
      encoding: 'dense',
      shape: e.shape,
      dtype: metaDtype(e.metadata),
      nnz: product(e.shape),
      compression: filterNames(e),
    }
  }
  if (isGroup(e)) {
    const enc = encodingType(e) ?? attrString(e, 'h5sparse_format') ?? ''
    const encoding = enc.startsWith('csr') ? 'csr' : enc.startsWith('csc') ? 'csc' : 'unknown'
    const shape = attrNumbers(e, 'shape') ?? attrNumbers(e, 'h5sparse_shape')
    const data = getEntity(e, 'data')
    return {
      path,
      encoding,
      shape,
      dtype: isDataset(data) ? metaDtype(data.metadata) : 'unknown',
      nnz: isDataset(data) ? (data.shape?.[0] ?? null) : null,
      compression: isDataset(data) ? filterNames(data) : [],
    }
  }
  return null
}

function embeddings(root: Group, path: string, nRows: number): EmbeddingInfo[] {
  const e = getEntity(root, path)
  if (isDataset(e) && e.metadata.type === H5T.COMPOUND) {
    // < 0.7: one compound dataset; each member is an array field
    return compoundMembers(e).map((m) => ({
      key: m.name,
      kind: 'array' as const,
      shape: [nRows, ...((m.array_type?.shape as number[] | undefined) ?? [])],
      dtype: m.array_type ? metaDtype(m.array_type) : metaDtype(m),
    }))
  }
  if (!isGroup(e)) return []
  return e.keys().map((key) => {
    const v = getEntity(e, key)
    if (isDataset(v))
      return { key, kind: 'array' as const, shape: v.shape ?? [], dtype: metaDtype(v.metadata) }
    if (isGroup(v) && (encodingType(v) === 'dataframe' || attrString(v, '_index') !== undefined)) {
      return { key, kind: 'dataframe' as const, columns: frameColumnNames(v) }
    }
    return { key, kind: 'unknown' as const }
  })
}

function groupKeys(root: Group, path: string): string[] {
  const e = getEntity(root, path)
  return isGroup(e) ? e.keys() : []
}

// ---------------------------------------------------------------- public API

function frameLength(root: Group, which: 'obs' | 'var', layout: Layout): number | null {
  const e = getEntity(root, which)
  if (layout === 'anndata<0.7' && isDataset(e)) return e.shape?.[0] ?? null
  if (isGroup(e)) {
    const idx = getEntity(e, frameIndexName(e))
    if (isDataset(idx)) return idx.shape?.[0] ?? null
  }
  return null
}

function frameColumnInfos(root: Group, which: string, layout: Layout, warnings: string[]): ColumnInfo[] {
  const e = getEntity(root, which)
  if (layout === 'anndata<0.7' && isDataset(e)) {
    const { indexField, members } = legacyFrame(e)
    return members.filter((_, i) => i !== indexField).map((m) => legacyColumnInfo(root, m))
  }
  if (!isGroup(e)) return []
  const infos = frameColumnNames(e).map((name) => groupColumnInfo(e, name))
  for (const c of infos)
    if (c.kind === 'unknown') warnings.push(`${which}/${c.name}: unrecognised encoding (${c.dtype})`)
  return infos
}

export function summarize(root: Group): AnnDataSummary {
  const warnings: string[] = []
  const layout = detectLayout(root)
  if (layout === 'unknown') warnings.push('No obs found: this does not look like an AnnData file.')
  const X = matrixInfo(root, 'X')
  const nObs = frameLength(root, 'obs', layout) ?? X?.shape?.[0] ?? 0
  const nVars = frameLength(root, 'var', layout) ?? X?.shape?.[1] ?? 0

  let raw: AnnDataSummary['raw'] = null
  if (layout === 'anndata<0.7') {
    const rx = matrixInfo(root, 'raw.X')
    const rv = getEntity(root, 'raw.var')
    if (rx || rv) raw = { X: rx, nVars: isDataset(rv) ? (rv.shape?.[0] ?? null) : (rx?.shape?.[1] ?? null) }
  } else if (isGroup(getEntity(root, 'raw'))) {
    const rx = matrixInfo(root, 'raw/X')
    const rv = getEntity(root, 'raw/var')
    let nv: number | null = rx?.shape?.[1] ?? null
    if (isGroup(rv)) {
      const idx = getEntity(rv, frameIndexName(rv))
      if (isDataset(idx)) nv = idx.shape?.[0] ?? nv
    }
    raw = { X: rx, nVars: nv }
  }

  const layers = groupKeys(root, 'layers')
    .map((k) => matrixInfo(root, `layers/${k}`))
    .filter((m): m is MatrixInfo => m !== null)

  return {
    layout,
    encodingVersion: attrString(root, 'encoding-version'),
    nObs,
    nVars,
    X,
    layers,
    raw,
    obs: frameColumnInfos(root, 'obs', layout, warnings),
    var: frameColumnInfos(root, 'var', layout, warnings),
    obsm: embeddings(root, 'obsm', nObs),
    varm: embeddings(root, 'varm', nVars),
    obsp: groupKeys(root, 'obsp'),
    varp: groupKeys(root, 'varp'),
    uns: groupKeys(root, 'uns'),
    warnings,
  }
}

export type FrameName = 'obs' | 'var' | 'raw-var'

function framePath(which: FrameName, layout: Layout): string {
  if (which === 'raw-var') return layout === 'anndata<0.7' ? 'raw.var' : 'raw/var'
  return which
}

/** Colours the file stores for a categorical column (`uns/<name>_colors`), when they match its categories. */
function unsColors(root: Group, table: DataFrameTable): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const { info, data } of table.columns) {
    if (data.kind !== 'categorical') continue
    const ds = getEntity(root, `uns/${info.name}_colors`)
    if (!isDataset(ds)) continue
    try {
      const colors = toStrings(readValue(ds))
      if (
        colors.length >= data.categories.length &&
        colors.every((c) => /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(c))
      ) {
        out[info.name] = colors.slice(0, data.categories.length)
      }
    } catch {
      // unreadable colours are not worth a warning: the default palette applies
    }
  }
  return out
}

/** Read the index and every column of `obs`, `var` or `raw`'s var. A column that cannot be read becomes kind
 * "unknown". */
export function readTable(root: Group, which: FrameName): DataFrameTable {
  const t = readFrame(root, which)
  if (which === 'obs') t.colors = unsColors(root, t)
  return t
}

function readFrame(root: Group, which: FrameName): DataFrameTable {
  const layout = detectLayout(root)
  const e = getEntity(root, framePath(which, layout))
  if (layout === 'anndata<0.7' && isDataset(e)) {
    const { indexField, members } = legacyFrame(e)
    const rows = (readValue(e) ?? []) as unknown[][]
    const index = indexField >= 0 ? toStrings(transpose(rows, indexField)) : rows.map((_, i) => String(i))
    const columns = members.flatMap((m, field) => {
      if (field === indexField) return []
      const info = legacyColumnInfo(root, m)
      const rawValues = transpose(rows, field)
      let data: ColumnData
      try {
        if (info.kind === 'categorical') {
          const cats = legacyCategories(root, m.name) as Dataset
          data = {
            kind: 'categorical',
            codes: toInt32(rawValues),
            categories: toStrings(readValue(cats)),
            ordered: false,
          }
        } else {
          data = valuesForKind(info.kind, rawValues)
        }
      } catch (err) {
        data = { kind: 'unknown', reason: err instanceof Error ? err.message : 'read failed' }
      }
      return [{ info, data }]
    })
    return { index, columns }
  }
  if (!isGroup(e)) return { index: [], columns: [] }
  const idx = getEntity(e, frameIndexName(e))
  const index = isDataset(idx) ? toStrings(readValue(idx)) : []
  const columns = frameColumnNames(e).map((name) => {
    const info = groupColumnInfo(e, name)
    let data: ColumnData
    try {
      data = groupColumnData(e, info)
    } catch (err) {
      data = { kind: 'unknown', reason: err instanceof Error ? err.message : 'read failed' }
    }
    return { info, data }
  })
  return { index, columns }
}
