// What the reader reports about an AnnData file. Structure only, except the table data the user asks to see.

/** How the file was written: by anndata >= 0.8 (encoding-type attributes everywhere), 0.7 (dataframe groups,
 * categoricals via __categories), < 0.7 (obs/var as compound datasets), or something unrecognised. */
export type Layout = 'anndata>=0.8' | 'anndata-0.7' | 'anndata<0.7' | 'unknown'

export type ColumnKind =
  | 'categorical'
  | 'int'
  | 'float'
  | 'bool'
  | 'string'
  | 'nullable-int'
  | 'nullable-bool'
  | 'nullable-string'
  | 'unknown'

export interface ColumnInfo {
  name: string
  kind: ColumnKind
  /** Storage dtype, e.g. "<i8", "S20", "bool"; for categoricals the codes' dtype. */
  dtype: string
  nCategories?: number
}

export interface MatrixInfo {
  path: string
  encoding: 'dense' | 'csr' | 'csc' | 'unknown'
  shape: number[] | null
  dtype: string
  /** Stored values (sparse) or element count (dense). */
  nnz: number | null
  /** HDF5 filters on the values, e.g. ["gzip"], ["lzf"], ["shuffle", "gzip"]. */
  compression: string[]
}

export interface EmbeddingInfo {
  key: string
  kind: 'array' | 'dataframe' | 'unknown'
  shape?: number[]
  dtype?: string
  columns?: string[]
}

export interface AnnDataSummary {
  layout: Layout
  /** Root `encoding-version` attribute, when written. */
  encodingVersion?: string
  nObs: number
  nVars: number
  X: MatrixInfo | null
  layers: MatrixInfo[]
  raw: { X: MatrixInfo | null; nVars: number | null } | null
  obs: ColumnInfo[]
  var: ColumnInfo[]
  obsm: EmbeddingInfo[]
  varm: EmbeddingInfo[]
  obsp: string[]
  varp: string[]
  uns: string[]
  /** Things the reader could not interpret; shown to the user, never fatal. */
  warnings: string[]
}

/** Column values for display. Missing values: NaN (numbers), 2 (booleans), -1 (category codes), null (strings). */
export type ColumnData =
  | { kind: 'categorical'; codes: Int32Array; categories: string[]; ordered: boolean }
  | { kind: 'int' | 'float' | 'nullable-int'; values: Float64Array }
  | { kind: 'bool' | 'nullable-bool'; values: Uint8Array }
  | { kind: 'string' | 'nullable-string'; values: (string | null)[] }
  | { kind: 'unknown'; reason: string }

export const BOOL_MISSING = 2

export interface DataFrameTable {
  /** Row names (the dataframe index). */
  index: string[]
  columns: { info: ColumnInfo; data: ColumnData }[]
  /** Per categorical column, the colours the file stores in `uns/<column>_colors` (obs only). */
  colors?: Record<string, string[]>
}
