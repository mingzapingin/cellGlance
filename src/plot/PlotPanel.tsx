// Embedding view: choose an obsm embedding, colour by an obs column or a gene, hover for details.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { MatrixChoice } from '../anndata/matrix'
import type { FrameName } from '../anndata/read'
import { cellAt } from '../anndata/table'
import { BOOL_MISSING, type AnnDataSummary, type ColumnData, type DataFrameTable } from '../anndata/types'
import type { CopyState } from '../h5/messages'
import { formatBytes, formatCount } from '../ui/format'
import {
  categoryColors,
  categoryOrder,
  categoryPalette,
  continuousColors,
  hexToRgba,
  legendOrder,
  PLAIN,
  scaleOf,
  SEQUENTIAL,
  valueOrder,
  ZERO,
  type LegendEntry,
  type Mode,
  type Scale,
} from './colors'
import ScatterPlot from './ScatterPlot'

export type TableState =
  | { state: 'none' }
  | { state: 'loading' }
  | { state: 'ready'; table: DataFrameTable }
  | { state: 'error'; message: string }

export type EmbeddingState =
  | { state: 'loading' }
  | { state: 'ready'; coords: Float32Array; n: number }
  | { state: 'error'; message: string }

export type GeneState =
  | { state: 'loading'; id: number; matrix: string; index: number }
  | { state: 'ready'; matrix: string; index: number; values: Float32Array; ms: number; source: string }
  | { state: 'error'; matrix: string; index: number; message: string }

export interface PlotApi {
  summary: AnnDataSummary
  matrices: MatrixChoice[]
  tables: Partial<Record<FrameName, TableState>>
  embeddings: Record<string, EmbeddingState>
  gene: GeneState | null
  copies: Record<string, CopyState>
  requestTable: (which: FrameName) => void
  requestEmbedding: (key: string) => void
  requestGene: (matrix: string, index: number) => void
  requestCopy: (matrix: string) => void
}

type ColorBy = { kind: 'none' } | { kind: 'obs'; column: string } | { kind: 'gene'; name: string }

const PREFERRED = ['X_umap', 'X_tsne', 'X_draw_graph_fa', 'X_draw_graph_fr', 'spatial', 'X_pca']
const SYMBOL_COLUMN = /^(feature_name|gene_symbols?|gene_names?|symbols?|gene|name)$/i
const MAX_STRING_CATEGORIES = 200

function useColorMode(): Mode {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia('(prefers-color-scheme: dark)')
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
  )
}

/** Any colourable column as categories: categoricals as they are, booleans and low-cardinality strings converted. */
function asCategories(data: ColumnData): { codes: Int32Array; categories: string[] } | null {
  if (data.kind === 'categorical') return { codes: data.codes, categories: data.categories }
  if (data.kind === 'bool' || data.kind === 'nullable-bool') {
    return {
      codes: Int32Array.from(data.values, (v) => (v === BOOL_MISSING ? -1 : v)),
      categories: ['false', 'true'],
    }
  }
  if (data.kind === 'string' || data.kind === 'nullable-string') {
    const index = new Map<string, number>()
    const codes = new Int32Array(data.values.length)
    for (let i = 0; i < data.values.length; i++) {
      const v = data.values[i]
      if (v === null) {
        codes[i] = -1
        continue
      }
      let c = index.get(v)
      if (c === undefined) {
        if (index.size >= MAX_STRING_CATEGORIES) return null
        c = index.size
        index.set(v, c)
      }
      codes[i] = c
    }
    return { codes, categories: [...index.keys()] }
  }
  return null
}

interface GeneName {
  index: number
  name: string
  symbol?: string
}

function geneNames(table: DataFrameTable): GeneName[] {
  const sym = table.columns.find(
    (c) => SYMBOL_COLUMN.test(c.info.name) && (c.info.kind === 'string' || c.info.kind === 'categorical'),
  )
  return table.index.map((name, index) => {
    const s = sym ? cellAt(sym.data, index) : null
    return { index, name, symbol: s && !s.missing && s.text !== name ? s.text : undefined }
  })
}

function searchGenes(names: GeneName[], query: string, limit = 12): GeneName[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const prefix: GeneName[] = []
  const inside: GeneName[] = []
  for (const g of names) {
    const a = g.symbol?.toLowerCase()
    const b = g.name.toLowerCase()
    if (a?.startsWith(q) || b.startsWith(q)) prefix.push(g)
    else if (inside.length < limit && (a?.includes(q) || b.includes(q))) inside.push(g)
    if (prefix.length >= limit) break
  }
  return [...prefix, ...inside].slice(0, limit)
}

function resolveGene(names: GeneName[], name: string): GeneName | undefined {
  const q = name.toLowerCase()
  return names.find((g) => g.name.toLowerCase() === q) ?? names.find((g) => g.symbol?.toLowerCase() === q)
}

export default function PlotPanel({ api }: { api: PlotApi }) {
  const mode = useColorMode()
  const embeddingKeys = useMemo(
    () => api.summary.obsm.filter((e) => e.kind === 'array' && (e.shape?.[1] ?? 0) >= 2).map((e) => e.key),
    [api.summary],
  )
  const [key, setKey] = useState(() => PREFERRED.find((k) => embeddingKeys.includes(k)) ?? embeddingKeys[0])
  const [colorBy, setColorBy] = useState<ColorBy>({ kind: 'none' })
  const [matrix, setMatrix] = useState(api.matrices[0]?.path ?? 'X')
  const [query, setQuery] = useState('')
  const [highlight, setHighlight] = useState<number | null>(null)
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null)

  const matrixChoice = api.matrices.find((m) => m.path === matrix)
  const varFrame: FrameName = matrixChoice?.varFrame ?? 'var'
  const obs = api.tables.obs
  const varTable = api.tables[varFrame]
  const emb = key ? api.embeddings[key] : undefined
  const { requestEmbedding, requestTable, requestGene, requestCopy } = api

  useEffect(() => {
    if (key && !api.embeddings[key]) requestEmbedding(key)
  }, [key, api.embeddings, requestEmbedding])
  useEffect(() => {
    if (!obs || obs.state === 'none') requestTable('obs')
  }, [obs, requestTable])

  const names = useMemo(() => (varTable?.state === 'ready' ? geneNames(varTable.table) : null), [varTable])
  const geneSel = colorBy.kind === 'gene' && names ? resolveGene(names, colorBy.name) : undefined

  // a gene is chosen: read it, and start making this matrix's genes fast
  useEffect(() => {
    if (colorBy.kind !== 'gene') return
    requestCopy(matrix)
    if (geneSel) requestGene(matrix, geneSel.index)
  }, [colorBy.kind, geneSel, matrix, requestGene, requestCopy])

  const obsTable = obs?.state === 'ready' ? obs.table : null
  const obsColumns = useMemo(
    () => (obsTable ? obsTable.columns.filter((c) => c.data.kind !== 'unknown') : []),
    [obsTable],
  )

  // colours, draw order and the legend for the current choice
  const view = useMemo(() => {
    const n = emb?.state === 'ready' ? emb.n : 0
    const plain = () => {
      const c = hexToRgba(PLAIN[mode], 200)
      const out = new Uint8Array(n * 4)
      for (let i = 0; i < n; i++) out.set(c, i * 4)
      return out
    }
    if (colorBy.kind === 'obs' && obsTable) {
      const col = obsTable.columns.find((c) => c.info.name === colorBy.column)
      if (col) {
        const cats = asCategories(col.data)
        if (cats) {
          const legend = categoryPalette(cats.categories, cats.codes, mode, obsTable.colors?.[colorBy.column])
          return {
            colors: categoryColors(cats.codes, legend, mode, highlight),
            order: categoryOrder(cats.codes, highlight),
            legend,
            scale: null,
          }
        }
        if ('values' in col.data && col.data.values instanceof Float64Array) {
          const scale = scaleOf(col.data.values, false)
          return {
            colors: continuousColors(col.data.values, scale, mode, false),
            order: valueOrder(col.data.values),
            legend: null,
            scale,
          }
        }
      }
    }
    if (
      colorBy.kind === 'gene' &&
      geneSel &&
      api.gene?.state === 'ready' &&
      api.gene.matrix === matrix &&
      api.gene.index === geneSel.index
    ) {
      const scale = scaleOf(api.gene.values, true)
      return {
        colors: continuousColors(api.gene.values, scale, mode, true),
        order: valueOrder(api.gene.values),
        legend: null,
        scale,
      }
    }
    return { colors: plain(), order: null, legend: null, scale: null }
  }, [emb, colorBy, obsTable, mode, highlight, geneSel, api.gene, matrix])

  const geneValues =
    colorBy.kind === 'gene' &&
    api.gene?.state === 'ready' &&
    geneSel &&
    api.gene.index === geneSel.index &&
    api.gene.matrix === matrix
      ? api.gene.values
      : null

  if (!key) return <p>This file has no 2-D embedding in obsm to plot.</p>

  const suggestions = names ? searchGenes(names, query) : []
  const copy = api.copies[matrix]

  function hoverText(i: number): string {
    const parts: string[] = []
    if (obsTable) parts.push(obsTable.index[i])
    if (colorBy.kind === 'obs' && obsTable) {
      const col = obsTable.columns.find((c) => c.info.name === colorBy.column)
      if (col) parts.push(`${colorBy.column}: ${cellAt(col.data, i).text}`)
    }
    if (geneValues) parts.push(`${colorBy.kind === 'gene' ? colorBy.name : ''}: ${geneValues[i]}`)
    return parts.join(' · ')
  }

  return (
    <section className="plot-panel" aria-label="Embedding">
      <div className="plot-controls">
        <label>
          Embedding{' '}
          <select value={key} onChange={(e) => setKey(e.target.value)}>
            {embeddingKeys.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label>
          Colour by{' '}
          <select
            aria-label="Colour by obs column"
            value={colorBy.kind === 'obs' ? colorBy.column : ''}
            onChange={(e) => {
              setHighlight(null)
              setColorBy(e.target.value ? { kind: 'obs', column: e.target.value } : { kind: 'none' })
            }}
          >
            <option value="">{obsTable ? '(obs column)' : 'loading obs…'}</option>
            {obsColumns.map((c) => (
              <option key={c.info.name} value={c.info.name}>
                {c.info.name}
              </option>
            ))}
          </select>
        </label>
        <div className="gene-search">
          <input
            type="search"
            placeholder="or search a gene…"
            aria-label="Search a gene"
            value={query}
            onFocus={() => {
              if (!varTable || varTable.state === 'none') requestTable(varFrame)
            }}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && suggestions[0]) {
                setColorBy({ kind: 'gene', name: suggestions[0].symbol ?? suggestions[0].name })
                setQuery('')
              }
            }}
          />
          {query && (
            <ul className="suggestions" role="listbox" aria-label="Matching genes">
              {!names && <li className="meta">loading gene names…</li>}
              {names && suggestions.length === 0 && <li className="meta">no match</li>}
              {suggestions.map((g) => (
                <li key={g.index}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={false}
                    onClick={() => {
                      setColorBy({ kind: 'gene', name: g.symbol ?? g.name })
                      setQuery('')
                    }}
                  >
                    {g.symbol ?? g.name}
                    {g.symbol && <span className="meta"> {g.name}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {api.matrices.length > 1 && (
          <label>
            Values from{' '}
            <select
              value={matrix}
              onChange={(e) => {
                const next = api.matrices.find((m) => m.path === e.target.value)
                setMatrix(e.target.value)
                if (next && !api.tables[next.varFrame]) requestTable(next.varFrame)
              }}
            >
              {api.matrices.map((m) => (
                <option key={m.path} value={m.path}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="plot-area">
        {emb?.state === 'ready' ? (
          <ScatterPlot
            coords={emb.coords}
            colors={view.colors}
            order={view.order}
            flipY={/spatial/i.test(key)}
            label={`${key} scatter plot of ${formatCount(emb.n)} cells`}
            onHover={(i, x, y) => setHover(i === null ? null : { i, x, y })}
          />
        ) : emb?.state === 'error' ? (
          <p className="error" role="alert">
            Could not read obsm/{key}: {emb.message}
          </p>
        ) : (
          <p>Reading obsm/{key}…</p>
        )}
        {hover && (
          <div className="tooltip" style={{ left: hover.x + 12, top: hover.y + 12 }} role="tooltip">
            {hoverText(hover.i)}
          </div>
        )}
      </div>

      <div className="plot-side">
        {colorBy.kind === 'gene' && (
          <GeneStatus
            name={colorBy.name}
            found={!!geneSel || !names}
            gene={api.gene}
            matrixLabel={matrixChoice?.label ?? matrix}
            copy={copy}
          />
        )}
        {view.legend && (
          <Legend
            entries={view.legend}
            highlight={highlight}
            onToggle={(i) => setHighlight((h) => (h === i ? null : i))}
            fromFile={colorBy.kind === 'obs' && !!obsTable?.colors?.[colorBy.column]}
          />
        )}
        {view.scale && <ColorBar scale={view.scale} mode={mode} zeroGrey={colorBy.kind === 'gene'} />}
      </div>
    </section>
  )
}

function Legend({
  entries,
  highlight,
  onToggle,
  fromFile,
}: {
  entries: LegendEntry[]
  highlight: number | null
  onToggle: (i: number) => void
  fromFile: boolean
}) {
  const others = entries.filter((e) => e.other).length
  return (
    <div className="legend" aria-label="Legend">
      <p className="meta">
        {fromFile ? 'Colours from the file. ' : ''}Largest first. Click a category to highlight it.
        {others > 0 && ` ${others} smaller categories are shown in grey ("other").`}
      </p>
      <ul>
        {legendOrder(entries).map((i) => {
          const e = entries[i]
          return (
            <li key={e.label}>
              <button
                type="button"
                aria-pressed={highlight === i}
                onClick={() => onToggle(i)}
                className={highlight !== null && highlight !== i ? 'dim' : ''}
              >
                <span className="swatch" style={{ background: e.color }} />
                {e.label}
                <span className="meta"> {formatCount(e.count)}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function ColorBar({ scale, mode, zeroGrey }: { scale: Scale; mode: Mode; zeroGrey: boolean }) {
  const stops = SEQUENTIAL[mode].join(', ')
  return (
    <div className="colorbar" aria-label="Colour scale">
      <div className="bar" style={{ background: `linear-gradient(to right, ${stops})` }} />
      <div className="ends">
        <span>{Number(scale.min.toPrecision(3))}</span>
        <span>{Number(scale.max.toPrecision(3))}</span>
      </div>
      {zeroGrey && (
        <p className="meta">
          <span className="swatch" style={{ background: ZERO[mode] }} /> 0 (not detected)
        </p>
      )}
    </div>
  )
}

function GeneStatus({
  name,
  found,
  gene,
  matrixLabel,
  copy,
}: {
  name: string
  found: boolean
  gene: GeneState | null
  matrixLabel: string
  copy: CopyState | undefined
}) {
  return (
    <div className="gene-status" role="status">
      <p>
        <strong>{name}</strong> <span className="meta">from {matrixLabel}</span>
      </p>
      {!found && <p className="error">Not found in this matrix's genes.</p>}
      {gene?.state === 'loading' && <p className="meta">Reading the gene…</p>}
      {gene?.state === 'error' && <p className="error">{gene.message}</p>}
      {gene?.state === 'ready' && (
        <p className="meta">
          Read in {gene.ms < 1000 ? `${gene.ms} ms` : `${(gene.ms / 1000).toFixed(1)} s`}
          {gene.source === 'csr-scan' && ' (full scan: this file stores genes cell by cell)'}
        </p>
      )}
      {copy?.state === 'building' && (
        <p className="meta">
          Preparing fast gene access: {Math.round(copy.fraction * 100)}%{' '}
          <progress value={copy.fraction} max={1} />
        </p>
      )}
      {copy?.state === 'ready' && copy.ms > 0 && <p className="meta">Fast gene access ready.</p>}
      {copy?.state === 'skipped' && (
        <p className="meta">
          Fast gene access would need {formatBytes(copy.bytes)} of memory (limit {formatBytes(copy.budget)}),
          so each gene is read from the file.
        </p>
      )}
      {copy?.state === 'failed' && <p className="meta">Fast gene access failed: {copy.message}</p>}
    </div>
  )
}
