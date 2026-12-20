import { useCallback, useEffect, useRef, useState } from 'react'
import type { WorkerRequest, WorkerResponse } from './h5/messages'
import { countNodes, type TreeNode } from './h5/tree'

type Status =
  | { state: 'idle' }
  | { state: 'loading'; fileName: string }
  | { state: 'loaded'; tree: TreeNode; fileName: string; fileSize: number }
  | { state: 'error'; message: string }

export default function App() {
  const workerRef = useRef<Worker | null>(null)
  const [status, setStatus] = useState<Status>({ state: 'idle' })
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    const worker = new Worker(new URL('./h5/worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const msg = e.data
      if (msg.type === 'tree') {
        setStatus({ state: 'loaded', tree: msg.tree, fileName: msg.fileName, fileSize: msg.fileSize })
      } else {
        setStatus({ state: 'error', message: msg.message })
      }
    }
    workerRef.current = worker
    return () => worker.terminate()
  }, [])

  const openFile = useCallback((file: File) => {
    setStatus({ state: 'loading', fileName: file.name })
    const req: WorkerRequest = { type: 'open', file }
    workerRef.current?.postMessage(req)
  }, [])

  return (
    <div className="app">
      <header>
        <h1>h5ad viewer</h1>
        <p className="tagline">
          Open an <code>.h5ad</code> file in your browser. Nothing is uploaded: the file never leaves your
          computer.
        </p>
      </header>

      <label
        className={`dropzone${dragging ? ' dragging' : ''}`}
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
        <span>Drop an h5ad file here, or click to choose one</span>
      </label>

      <main>
        {status.state === 'loading' && <p>Reading {status.fileName}…</p>}
        {status.state === 'error' && (
          <p className="error" role="alert">
            Could not read the file: {status.message}
          </p>
        )}
        {status.state === 'loaded' && (
          <section>
            <h2>
              {status.fileName}{' '}
              <small>
                ({formatBytes(status.fileSize)}, {countNodes(status.tree)} objects)
              </small>
            </h2>
            <ul className="tree" aria-label="HDF5 structure">
              <TreeView node={status.tree} open />
            </ul>
          </section>
        )}
      </main>

      <footer>v{__APP_VERSION__} · runs entirely in your browser</footer>
    </div>
  )
}

function TreeView({ node, open = false }: { node: TreeNode; open?: boolean }) {
  const label = (
    <>
      <span className="name">{node.name}</span>
      {node.kind === 'dataset' && (
        <span className="meta">
          {' '}
          {node.shape ? `[${node.shape.join(' × ')}]` : 'scalar'} {node.dtype}
        </span>
      )}
      {node.kind !== 'group' && node.kind !== 'dataset' && <span className="meta"> ({node.kind})</span>}
      {node.encoding && <span className="encoding"> {node.encoding}</span>}
    </>
  )
  if (node.kind !== 'group') return <li>{label}</li>
  return (
    <li>
      <details open={open}>
        <summary>{label}</summary>
        <ul>
          {node.children?.map((c) => (
            <TreeView key={c.path} node={c} />
          ))}
          {node.truncated && <li className="meta">… more not listed</li>}
        </ul>
      </details>
    </li>
  )
}

function formatBytes(n: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  let v = n
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}
