// Read embeddings and single genes (matrix columns) from an open h5ad, and build a gene-by-gene (CSC) copy of a
// CSR matrix in the background. Runs in the worker (and in Node for tests).
//
// Measured in M1 (results/m1/csr_gene_scan.json): scanning a CSR matrix for one gene costs ~6 s on a 1 GB file
// when int64 indices are read through an Int32Array view, ~41 s when each BigInt is converted. Always use the view.
import type { Dataset, Entity, Group } from 'h5wasm'
import { H5T } from '../h5/dtype'
import { checkFilters, matrixInfo, readValue } from './read'
import type { MatrixInfo } from './types'

// ---------------------------------------------------------------- helpers

function isGroup(e: Entity | null | undefined): e is Group {
  return !!e && (e as { type?: string }).type === 'Group'
}

function isDataset(e: Entity | null | undefined): e is Dataset {
  return !!e && (e as { type?: string }).type === 'Dataset'
}

function getEntity(root: Group, path: string): Entity | null {
  try {
    return root.get(path)
  } catch {
    return null
  }
}

/** Integer chunk accessor. int64 is read through its low 32-bit words: valid for indices < 2^31 (gene and cell
 * counts always are), and ~6x faster than converting each BigInt. */
export interface IntChunk {
  length: number
  get(k: number): number
}

export function intChunk(v: unknown): IntChunk {
  if (v instanceof BigInt64Array || v instanceof BigUint64Array) {
    const w = new Int32Array(v.buffer, v.byteOffset, v.length * 2)
    return { length: v.length, get: (k) => w[2 * k] }
  }
  const a = v as ArrayLike<number>
  return { length: a.length, get: (k) => a[k] }
}

/** indptr values can exceed 2^31 in very large matrices, so these go to float64 (exact up to 2^53). */
function readOffsets(ds: Dataset, start?: number, end?: number): Float64Array {
  const v = start === undefined ? readValue(ds) : readSlice(ds, start, end!)
  if (v instanceof BigInt64Array || v instanceof BigUint64Array) {
    const out = new Float64Array(v.length)
    for (let i = 0; i < v.length; i++) out[i] = Number(v[i])
    return out
  }
  return Float64Array.from(v as ArrayLike<number>)
}

function toFloat32(v: unknown): Float32Array {
  if (v instanceof Float32Array) return v
  if (v instanceof BigInt64Array || v instanceof BigUint64Array) return Float32Array.from(v, Number)
  if (ArrayBuffer.isView(v)) return Float32Array.from(v as unknown as ArrayLike<number>)
  if (Array.isArray(v)) return Float32Array.from(v, Number)
  return new Float32Array(0)
}

/** Slice a 1-D dataset, checking compression first (readValue's filter guard covers whole reads only). */
function readSlice(ds: Dataset, start: number, end: number): unknown {
  checkFilters(ds)
  return ds.slice([[start, end]])
}

// ---------------------------------------------------------------- embeddings

export interface Embedding {
  key: string
  /** x0, y0, x1, y1, ... (first two columns) */
  coords: Float32Array
  n: number
}

/** First two columns of obsm[key]: a 2-D dataset (anndata >= 0.7) or an array field of the obsm compound (< 0.7). */
export function readEmbedding(root: Group, key: string): Embedding {
  const obsm = getEntity(root, 'obsm')
  if (isDataset(obsm) && obsm.metadata.type === H5T.COMPOUND) {
    const members = (obsm.metadata.compound_type?.members ?? []) as { name: string }[]
    const field = members.findIndex((m) => m.name === key)
    if (field < 0) throw new Error(`obsm has no field ${key}`)
    const rows = readValue(obsm) as unknown[][]
    const coords = new Float32Array(rows.length * 2)
    rows.forEach((row, i) => {
      const v = row[field] as ArrayLike<number>
      coords[2 * i] = Number(v[0])
      coords[2 * i + 1] = Number(v[1])
    })
    return { key, coords, n: rows.length }
  }
  const ds = getEntity(root, `obsm/${key}`)
  if (!isDataset(ds) || !ds.shape || ds.shape.length !== 2 || ds.shape[1] < 2) {
    throw new Error(`obsm/${key} is not an array with at least 2 columns`)
  }
  checkFilters(ds)
  const n = ds.shape[0]
  const coords = toFloat32(
    ds.slice([
      [0, n],
      [0, 2],
    ]),
  )
  return { key, coords, n }
}

// ---------------------------------------------------------------- one gene

export type GeneSource = 'dense' | 'csc' | 'csr-scan' | 'copy' | 'cache'

const SCAN_CHUNK = 4_000_000

/** Values of gene `j` (column j) for every cell, from a dense, CSC or CSR matrix. */
export function readGene(
  root: Group,
  info: MatrixInfo,
  j: number,
): { values: Float32Array; source: GeneSource } {
  const [nObs, nVars] = info.shape ?? [0, 0]
  if (j < 0 || j >= nVars) throw new Error(`gene index ${j} out of range (0-${nVars - 1})`)
  const e = getEntity(root, info.path)
  if (info.encoding === 'dense' && isDataset(e)) {
    checkFilters(e)
    return {
      values: toFloat32(
        e.slice([
          [0, nObs],
          [j, j + 1],
        ]),
      ),
      source: 'dense',
    }
  }
  if (!isGroup(e)) throw new Error(`${info.path} is not a sparse matrix group`)
  const indices = e.get('indices') as Dataset
  const data = e.get('data') as Dataset
  const indptrDs = e.get('indptr') as Dataset
  const values = new Float32Array(nObs)

  if (info.encoding === 'csc') {
    const ptr = readOffsets(indptrDs, j, j + 2)
    const [start, end] = [ptr[0], ptr[1]]
    if (end > start) {
      const rows = intChunk(readSlice(indices, start, end))
      const vals = toFloat32(readSlice(data, start, end))
      for (let k = 0; k < rows.length; k++) values[rows.get(k)] = vals[k]
    }
    return { values, source: 'csc' }
  }
  if (info.encoding !== 'csr') throw new Error(`${info.path}: unsupported matrix encoding ${info.encoding}`)

  // CSR: scan every stored index for column j; read the data chunk only where the gene occurs
  const indptr = readOffsets(indptrDs)
  const nnz = indptr[indptr.length - 1]
  let row = 0
  for (let start = 0; start < nnz; start += SCAN_CHUNK) {
    const end = Math.min(nnz, start + SCAN_CHUNK)
    const idx = intChunk(readSlice(indices, start, end))
    let vals: Float32Array | null = null
    for (let k = 0; k < idx.length; k++) {
      if (idx.get(k) !== j) continue
      const pos = start + k
      while (indptr[row + 1] <= pos) row++
      vals ??= toFloat32(readSlice(data, start, end))
      values[row] = vals[k]
    }
  }
  return { values, source: 'csr-scan' }
}

// ---------------------------------------------------------------- gene-by-gene copy of a CSR matrix

export interface CscCopy {
  path: string
  nObs: number
  colPtr: Int32Array // nVars + 1
  rows: Int32Array // nnz
  data: Float32Array // nnz
}

export function copyBytes(info: MatrixInfo): number {
  const nVars = info.shape?.[1] ?? 0
  return (info.nnz ?? 0) * 8 + (nVars + 1) * 4
}

export function geneFromCopy(copy: CscCopy, j: number): Float32Array {
  const values = new Float32Array(copy.nObs)
  for (let k = copy.colPtr[j]; k < copy.colPtr[j + 1]; k++) values[copy.rows[k]] = copy.data[k]
  return values
}

/** Build a CSC copy of a CSR matrix in two passes (count per gene, then fill), yielding between chunks so the
 * worker can still answer requests. `onProgress` gets 0..1. Throws if `signal.aborted` becomes true. */
export async function buildCscCopy(
  root: Group,
  info: MatrixInfo,
  onProgress: (fraction: number) => void,
  signal: { aborted: boolean },
  yieldFn: () => Promise<void> = () => new Promise((r) => setTimeout(r, 0)),
): Promise<CscCopy> {
  if (info.encoding !== 'csr' || !info.shape) throw new Error('only CSR matrices need a copy')
  const [nObs, nVars] = info.shape
  const e = getEntity(root, info.path) as Group
  const indices = e.get('indices') as Dataset
  const data = e.get('data') as Dataset
  const indptr = readOffsets(e.get('indptr') as Dataset)
  const nnz = indptr[indptr.length - 1]
  if (nnz >= 2 ** 31) throw new Error('matrix too large for a copy')
  const chunks = Math.max(1, Math.ceil(nnz / SCAN_CHUNK))

  // pass 1: stored values per gene
  const colPtr = new Int32Array(nVars + 1)
  for (let c = 0; c < chunks; c++) {
    if (signal.aborted) throw new Error('aborted')
    const start = c * SCAN_CHUNK
    const idx = intChunk(readSlice(indices, start, Math.min(nnz, start + SCAN_CHUNK)))
    for (let k = 0; k < idx.length; k++) colPtr[idx.get(k) + 1]++
    onProgress((c + 1) / (2 * chunks))
    await yieldFn()
  }
  for (let j = 0; j < nVars; j++) colPtr[j + 1] += colPtr[j]

  // pass 2: place each value at its gene's next free slot (rows come in increasing order)
  const next = colPtr.slice(0, nVars)
  const rows = new Int32Array(nnz)
  const out = new Float32Array(nnz)
  let row = 0
  for (let c = 0; c < chunks; c++) {
    if (signal.aborted) throw new Error('aborted')
    const start = c * SCAN_CHUNK
    const end = Math.min(nnz, start + SCAN_CHUNK)
    const idx = intChunk(readSlice(indices, start, end))
    const vals = toFloat32(readSlice(data, start, end))
    for (let k = 0; k < idx.length; k++) {
      const pos = start + k
      while (indptr[row + 1] <= pos) row++
      const slot = next[idx.get(k)]++
      rows[slot] = row
      out[slot] = vals[k]
    }
    onProgress(0.5 + (c + 1) / (2 * chunks))
    await yieldFn()
  }
  return { path: info.path, nObs, colPtr, rows, data: out }
}

/** Matrices a user can colour by: X, raw X, and each layer, with the var table their genes come from. */
export interface MatrixChoice {
  label: string
  path: string
  varFrame: 'var' | 'raw-var'
}

export function matrixChoices(root: Group): MatrixChoice[] {
  const out: MatrixChoice[] = []
  if (matrixInfo(root, 'X')) out.push({ label: 'X', path: 'X', varFrame: 'var' })
  for (const p of ['raw/X', 'raw.X']) {
    if (matrixInfo(root, p)) out.push({ label: 'raw', path: p, varFrame: 'raw-var' })
  }
  const layers = getEntity(root, 'layers')
  if (isGroup(layers)) {
    for (const k of layers.keys()) {
      if (matrixInfo(root, `layers/${k}`))
        out.push({ label: `layers/${k}`, path: `layers/${k}`, varFrame: 'var' })
    }
  }
  return out
}
