import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MatrixChoice } from './anndata/matrix'
import type { FrameName } from './anndata/read'
import type { AnnDataSummary } from './anndata/types'
import type { CopyState, WorkerRequest, WorkerResponse } from './h5/messages'
import { countNodes, type TreeNode } from './h5/tree'
import type { EmbeddingState, GeneState, PlotApi, TableState } from './plot/PlotPanel'
import { DataTable } from './ui/DataTable'
import { Diagnostics } from './ui/Diagnostics'
import { formatBytes, SUPPORTED_BYTES } from './ui/format'
import { SummaryPanel } from './ui/SummaryPanel'
import { TreeView } from './ui/TreeView'

// ids of gene requests; a reply counts only while its request is the pending one
let nextGeneId = 1

// deck.gl is large: load the plot code only when a file with an embedding is open
const PlotPanel = lazy(() => import('./plot/PlotPanel'))

type Tab = 'embedding' | 'summary' | 'obs' | 'var' | 'structure'

interface Loaded {
  fileName: string
  fileSize: number
  summary: AnnDataSummary
  tree: TreeNode
  matrices: MatrixChoice[]
}

type Status =
  | { state: 'idle' }
  | { state: 'loading'; fileName: string; fileSize: number }
  | { state: 'loaded'; file: Loaded }
  | { state: 'error'; message: string }

function hasEmbedding(s: AnnDataSummary): boolean {
  return s.obsm.some((e) => e.kind === 'array' && (e.shape?.[1] ?? 0) >= 2)
}

export default function App() {
  const workerRef = useRef<Worker | null>(null)
  const [status, setStatus] = useState<Status>({ state: 'idle' })
  const [dragging, setDragging] = useState(false)
  const [tab, setTab] = useState<Tab>('summary')
  const [tables, setTables] = useState<Partial<Record<FrameName, TableState>>>({})
  const [embeddings, setEmbeddings] = useState<Record<string, EmbeddingState>>({})
  const [gene, setGene] = useState<GeneState | null>(null)
  const [copies, setCopies] = useState<Record<string, CopyState>>({})

  const startWorker = useCallback(function start() {
    workerRef.current?.terminate()
    const worker = new Worker(new URL('./h5/worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const msg = e.data
      switch (msg.type) {
        case 'opened':
          setStatus({ state: 'loaded', file: msg })
          setTab(hasEmbedding(msg.summary) ? 'embedding' : 'summary')
          break
        case 'table':
          setTables((t) => ({ ...t, [msg.which]: { state: 'ready', table: msg.table } }))
          break
        case 'embedding':
          setEmbeddings((m) => ({ ...m, [msg.key]: { state: 'ready', coords: msg.coords, n: msg.n } }))
          break
        case 'gene':
          setGene((g) =>
            g?.state === 'loading' && g.id === msg.id
              ? {
                  state: 'ready',
                  matrix: msg.matrix,
                  index: msg.index,
                  values: msg.values,
                  ms: msg.ms,
                  source: msg.source,
                }
              : g,
          )
          break
        case 'copy': {
          const { type: _type, ...state } = msg
          setCopies((c) => ({ ...c, [msg.matrix]: state }))
          break
        }
        case 'error': {
          // fatal: the WebAssembly heap may be corrupt, so replace the worker before the next file
          if (msg.fatal) start()
          if (msg.request === 'open' || msg.fatal) setStatus({ state: 'error', message: msg.message })
          else if (msg.request === 'table') {
            const failed: TableState = { state: 'error', message: msg.message }
            setTables((t) =>
              Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v?.state === 'loading' ? failed : v])),
            )
          } else if (msg.request === 'embedding' && msg.key) {
            const key = msg.key
            setEmbeddings((m) => ({ ...m, [key]: { state: 'error', message: msg.message } }))
          } else if (msg.request === 'gene') {
            setGene((g) =>
              g?.state === 'loading' && g.id === msg.id
                ? { state: 'error', matrix: g.matrix, index: g.index, message: msg.message }
                : g,
            )
          }
          break
        }
      }
    }
    workerRef.current = worker
  }, [])

  useEffect(() => {
    startWorker()
    return () => workerRef.current?.terminate()
  }, [startWorker])

  const send = useCallback((req: WorkerRequest) => workerRef.current?.postMessage(req), [])

  // what has been asked of the worker for the open file, so each table and embedding is read once
  const requested = useRef(new Set<string>())

  const requestTable = useCallback(
    (which: FrameName) => {
      if (requested.current.has(`table:${which}`)) return
      requested.current.add(`table:${which}`)
      setTables((t) => ({ ...t, [which]: { state: 'loading' } }))
      send({ type: 'table', which })
    },
    [send],
  )
  const requestEmbedding = useCallback(
    (key: string) => {
      if (requested.current.has(`embedding:${key}`)) return
      requested.current.add(`embedding:${key}`)
      setEmbeddings((m) => ({ ...m, [key]: { state: 'loading' } }))
      send({ type: 'embedding', key })
    },
    [send],
  )
  const requestGene = useCallback(
    (matrix: string, index: number) => {
      const id = nextGeneId++
      setGene({ state: 'loading', id, matrix, index })
      send({ type: 'gene', id, matrix, index })
    },
    [send],
  )
  const requestCopy = useCallback((matrix: string) => send({ type: 'copy', matrix }), [send])

  const openFile = (file: File) => {
    setStatus({ state: 'loading', fileName: file.name, fileSize: file.size })
    setTab('summary')
    setTables({})
    setEmbeddings({})
    setGene(null)
    setCopies({})
    requested.current.clear()
    send({ type: 'open', file })
  }

  function showTab(t: Tab) {
    setTab(t)
    if (t === 'obs' || t === 'var') requestTable(t)
  }

  const loaded = status.state === 'loaded' ? status.file : null
  const plotApi = useMemo<PlotApi | null>(
    () =>
      loaded === null
        ? null
        : {
            summary: loaded.summary,
            matrices: loaded.matrices,
            tables,
            embeddings,
            gene,
            copies,
            requestTable,
            requestEmbedding,
            requestGene,
            requestCopy,
          },
    [loaded, tables, embeddings, gene, copies, requestTable, requestEmbedding, requestGene, requestCopy],
  )

  const tabs: Tab[] = loaded
    ? [
        ...(hasEmbedding(loaded.summary) ? (['embedding'] as const) : []),
        'summary',
        'obs',
        'var',
        'structure',
      ]
    : []

  return (
    <div className="app">
      <header>
        <h1>cellGlance</h1>
        <p className="tagline">
          Open an <code>.h5ad</code> file in your browser. Nothing is uploaded: the file never leaves your
          computer.
        </p>
      </header>

      <label
        className={`dropzone${dragging ? ' dragging' : ''}${loaded ? ' compact' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          const file = e.dataTransfer.files[0]
          if (file) openFile(file)
        }}
      >
        <input
          type="file"
          accept=".h5ad,.h5,.hdf5"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) openFile(file)
            e.target.value = ''
          }}
        />
        <span>
          {loaded
            ? 'Drop another file, or click to choose'
            : 'Drop an h5ad file here, or click to choose one'}
        </span>
      </label>

      <main>
        {status.state === 'loading' && (
          <p>
            Reading {status.fileName} ({formatBytes(status.fileSize)})…
          </p>
        )}
        {status.state === 'error' && (
          <p className="error" role="alert">
            Could not read the file: {status.message}
          </p>
        )}
        {loaded && (
          <>
            <div className="file-header">
              <h2>
                {loaded.fileName} <small>({formatBytes(loaded.fileSize)})</small>
              </h2>
              <Diagnostics summary={loaded.summary} tree={loaded.tree} fileSize={loaded.fileSize} />
            </div>
            {loaded.fileSize > SUPPORTED_BYTES && (
              <p className="warnings" role="status">
                This file is larger than about 1 GB, the size this version is tested with. Parts of it may
                fail to load.
              </p>
            )}
            <nav className="tabs" role="tablist">
              {tabs.map((t) => (
                <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => showTab(t)}>
                  {t === 'structure' ? 'HDF5 structure' : t}
                </button>
              ))}
            </nav>
            <div role="tabpanel">
              {tab === 'embedding' && (
                <Suspense fallback={<p>Loading the plot…</p>}>
                  {/* oxlint-disable-next-line react/refs -- plotApi's callbacks read workerRef only when called, from effects and handlers */}
                  {plotApi && <PlotPanel api={plotApi} />}
                </Suspense>
              )}
              {tab === 'summary' && <SummaryPanel s={loaded.summary} />}
              {(tab === 'obs' || tab === 'var') && <TablePanel which={tab} state={tables[tab]} />}
              {tab === 'structure' && (
                <section>
                  <p className="meta">{countNodes(loaded.tree)} objects</p>
                  <ul className="tree" aria-label="HDF5 structure">
                    <TreeView node={loaded.tree} open />
                  </ul>
                </section>
              )}
            </div>
          </>
        )}
      </main>

      <footer>
        v{__APP_VERSION__} ({__APP_COMMIT__}) · runs entirely in your browser ·{' '}
        <a href="https://github.com/mingzapingin/cellGlance/issues/new/choose">report a problem</a>
      </footer>
    </div>
  )
}

function TablePanel({ which, state }: { which: 'obs' | 'var'; state: TableState | undefined }) {
  if (!state || state.state === 'loading' || state.state === 'none') return <p>Reading {which}…</p>
  if (state.state === 'error')
    return (
      <p className="error" role="alert">
        Could not read {which}: {state.message}
      </p>
    )
  return <DataTable table={state.table} label={which} />
}
