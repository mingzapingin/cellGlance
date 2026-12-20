import { useCallback, useEffect, useRef, useState } from 'react'
import type { AnnDataSummary, DataFrameTable } from './anndata/types'
import type { WorkerRequest, WorkerResponse } from './h5/messages'
import { countNodes, type TreeNode } from './h5/tree'
import { DataTable } from './ui/DataTable'
import { formatBytes, SUPPORTED_BYTES } from './ui/format'
import { SummaryPanel } from './ui/SummaryPanel'
import { TreeView } from './ui/TreeView'

type Tab = 'summary' | 'obs' | 'var' | 'structure'
type Which = 'obs' | 'var'
type TableState =
  | { state: 'none' }
  | { state: 'loading' }
  | { state: 'ready'; table: DataFrameTable }
  | { state: 'error'; message: string }

interface Loaded {
  fileName: string
  fileSize: number
  summary: AnnDataSummary
  tree: TreeNode
}

type Status =
  | { state: 'idle' }
  | { state: 'loading'; fileName: string; fileSize: number }
  | { state: 'loaded'; file: Loaded }
  | { state: 'error'; message: string }

const NO_TABLES: Record<Which, TableState> = { obs: { state: 'none' }, var: { state: 'none' } }

export default function App() {
  const workerRef = useRef<Worker | null>(null)
  const [status, setStatus] = useState<Status>({ state: 'idle' })
  const [dragging, setDragging] = useState(false)
  const [tab, setTab] = useState<Tab>('summary')
  const [tables, setTables] = useState<Record<Which, TableState>>(NO_TABLES)

  const startWorker = useCallback(function start() {
    workerRef.current?.terminate()
    const worker = new Worker(new URL('./h5/worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const msg = e.data
      if (msg.type === 'opened') {
        setStatus({ state: 'loaded', file: msg })
      } else if (msg.type === 'table') {
        setTables((t) => ({ ...t, [msg.which]: { state: 'ready', table: msg.table } }))
      } else {
        // fatal: the WebAssembly heap may be corrupt, so replace the worker before the next file
        if (msg.fatal) start()
        if (msg.request === 'open' || msg.fatal) {
          setStatus({ state: 'error', message: msg.message })
        } else {
          const failed: TableState = { state: 'error', message: msg.message }
          setTables((t) => ({
            obs: t.obs.state === 'loading' ? failed : t.obs,
            var: t.var.state === 'loading' ? failed : t.var,
          }))
        }
      }
    }
    workerRef.current = worker
  }, [])

  useEffect(() => {
    startWorker()
    return () => workerRef.current?.terminate()
  }, [startWorker])

  const send = (req: WorkerRequest) => workerRef.current?.postMessage(req)

  const openFile = (file: File) => {
    setStatus({ state: 'loading', fileName: file.name, fileSize: file.size })
    setTab('summary')
    setTables(NO_TABLES)
    send({ type: 'open', file })
  }

  function showTab(t: Tab) {
    setTab(t)
    if ((t === 'obs' || t === 'var') && tables[t].state === 'none') {
      setTables((s) => ({ ...s, [t]: { state: 'loading' } }))
      send({ type: 'table', which: t })
    }
  }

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
        className={`dropzone${dragging ? ' dragging' : ''}${status.state === 'loaded' ? ' compact' : ''}`}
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
          {status.state === 'loaded'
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
        {status.state === 'loaded' && (
          <>
            <h2>
              {status.file.fileName} <small>({formatBytes(status.file.fileSize)})</small>
            </h2>
            {status.file.fileSize > SUPPORTED_BYTES && (
              <p className="warnings" role="status">
                This file is larger than {formatBytes(SUPPORTED_BYTES)}, the size this version is tested with.
                Parts of it may fail to load.
              </p>
            )}
            <nav className="tabs" role="tablist">
              {(['summary', 'obs', 'var', 'structure'] as const).map((t) => (
                <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => showTab(t)}>
                  {t === 'structure' ? 'HDF5 structure' : t}
                </button>
              ))}
            </nav>
            <div role="tabpanel">
              {tab === 'summary' && <SummaryPanel s={status.file.summary} />}
              {(tab === 'obs' || tab === 'var') && <TablePanel which={tab} state={tables[tab]} />}
              {tab === 'structure' && (
                <section>
                  <p className="meta">{countNodes(status.file.tree)} objects</p>
                  <ul className="tree" aria-label="HDF5 structure">
                    <TreeView node={status.file.tree} open />
                  </ul>
                </section>
              )}
            </div>
          </>
        )}
      </main>

      <footer>v{__APP_VERSION__} · runs entirely in your browser</footer>
    </div>
  )
}

function TablePanel({ which, state }: { which: Which; state: TableState }) {
  if (state.state === 'loading' || state.state === 'none') return <p>Reading {which}…</p>
  if (state.state === 'error')
    return (
      <p className="error" role="alert">
        Could not read {which}: {state.message}
      </p>
    )
  return <DataTable table={state.table} label={which} />
}
