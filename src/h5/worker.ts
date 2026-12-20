// Web Worker: mounts the dropped File with Emscripten's WORKERFS, so h5wasm reads byte ranges from it on demand
// instead of copying the whole file into memory. Nothing leaves the browser.
import h5wasm from 'h5wasm'
import {
  buildCscCopy,
  copyBytes,
  geneFromCopy,
  matrixChoices,
  readEmbedding,
  readGene,
  type CscCopy,
  type GeneSource,
} from '../anndata/matrix'
import { matrixInfo, readTable, summarize } from '../anndata/read'
import type { DataFrameTable } from '../anndata/types'
import type { CopyState, WorkerRequest, WorkerResponse } from './messages'
import { installPlugins } from './plugins'
import { walkTree } from './tree'

const MOUNT = '/work'
let current: InstanceType<typeof h5wasm.File> | null = null
let mounted = false

// genes already read, most recent last (keyed "matrix:index")
const GENE_CACHE_SIZE = 32
const geneCache = new Map<string, Float32Array>()

// the gene-by-gene copy of one matrix, built in the background
let copy: CscCopy | null = null
let building: { matrix: string; signal: { aborted: boolean } } | null = null

/** Memory a copy may use: a fraction of the device's RAM when the browser reports it (Chromium), else 1 GiB. */
function copyBudget(): number {
  const gb = (self.navigator as Navigator & { deviceMemory?: number }).deviceMemory
  return gb ? gb * 0.15 * 1024 ** 3 : 1024 ** 3
}

function post(msg: WorkerResponse, transfer: Transferable[] = []) {
  self.postMessage(msg, { transfer })
}

function postCopy(state: CopyState) {
  post({ type: 'copy', ...state })
}

function resetFileState() {
  if (building) building.signal.aborted = true
  building = null
  copy = null
  geneCache.clear()
}

async function open(file: File) {
  const Module = await h5wasm.ready
  await installPlugins(Module)
  const { FS } = Module
  resetFileState()
  if (current) {
    current.close()
    current = null
  }
  if (mounted) {
    FS.unmount(MOUNT)
    mounted = false
  } else if (!FS.analyzePath(MOUNT).exists) {
    FS.mkdir(MOUNT)
  }
  FS.mount(FS.filesystems.WORKERFS, { files: [file] }, MOUNT)
  mounted = true
  current = new h5wasm.File(`${MOUNT}/${file.name}`, 'r')
  const summary = summarize(current)
  const tree = walkTree(current)
  post({
    type: 'opened',
    fileName: file.name,
    fileSize: file.size,
    summary,
    tree,
    matrices: matrixChoices(current),
  })
}

/** Typed-array buffers in a table, moved to the page instead of copied. */
function buffersOf(table: DataFrameTable): Transferable[] {
  const out: Transferable[] = []
  for (const { data } of table.columns) {
    if (data.kind === 'categorical') out.push(data.codes.buffer)
    else if ('values' in data && ArrayBuffer.isView(data.values)) out.push(data.values.buffer)
  }
  return out
}

function file(): InstanceType<typeof h5wasm.File> {
  if (!current) throw new Error('No file is open.')
  return current
}

function gene(id: number, matrix: string, index: number) {
  const t0 = performance.now()
  const key = `${matrix}:${index}`
  let values = geneCache.get(key)
  let source: GeneSource = 'cache'
  if (values) {
    geneCache.delete(key)
  } else if (copy && copy.path === matrix) {
    values = geneFromCopy(copy, index)
    source = 'copy'
  } else {
    const info = matrixInfo(file(), matrix)
    if (!info) throw new Error(`No matrix at ${matrix}`)
    const r = readGene(file(), info, index)
    values = r.values
    source = r.source
  }
  geneCache.set(key, values)
  if (geneCache.size > GENE_CACHE_SIZE) geneCache.delete(geneCache.keys().next().value!)
  // send a copy: the cached array stays here
  const out = values.slice()
  post({ type: 'gene', id, matrix, index, values: out, ms: Math.round(performance.now() - t0), source }, [
    out.buffer,
  ])
}

async function startCopy(matrix: string) {
  const f = file()
  const info = matrixInfo(f, matrix)
  if (!info) throw new Error(`No matrix at ${matrix}`)
  if (copy?.path === matrix) {
    postCopy({ state: 'ready', matrix, bytes: copyBytes(info), ms: 0 })
    return
  }
  if (building?.matrix === matrix) return
  if (building) building.signal.aborted = true
  building = null
  copy = null
  if (info.encoding !== 'csr') {
    postCopy({ state: 'not-needed', matrix })
    return
  }
  const bytes = copyBytes(info)
  const budget = copyBudget()
  if (bytes > budget) {
    postCopy({ state: 'skipped', matrix, bytes, budget })
    return
  }
  const job = { matrix, signal: { aborted: false } }
  building = job
  const t0 = performance.now()
  let last = 0
  try {
    postCopy({ state: 'building', matrix, fraction: 0, bytes })
    const result = await buildCscCopy(
      f,
      info,
      (fraction) => {
        if (fraction - last >= 0.02 || fraction === 1) {
          last = fraction
          postCopy({ state: 'building', matrix, fraction, bytes })
        }
      },
      job.signal,
    )
    if (job.signal.aborted || building !== job) return
    copy = result
    building = null
    postCopy({ state: 'ready', matrix, bytes, ms: Math.round(performance.now() - t0) })
  } catch (err) {
    if (job.signal.aborted) return
    building = null
    postCopy({ state: 'failed', matrix, message: err instanceof Error ? err.message : 'copy failed' })
  }
}

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const req = e.data
  try {
    if (req.type === 'open') await open(req.file)
    else if (req.type === 'table') {
      const t = readTable(file(), req.which)
      post({ type: 'table', which: req.which, table: t }, buffersOf(t))
    } else if (req.type === 'embedding') {
      const emb = readEmbedding(file(), req.key)
      post({ type: 'embedding', key: req.key, coords: emb.coords, n: emb.n }, [emb.coords.buffer])
    } else if (req.type === 'gene') gene(req.id, req.matrix, req.index)
    else if (req.type === 'copy') await startCopy(req.matrix)
  } catch (err) {
    const fatal = err instanceof WebAssembly.RuntimeError
    post({
      type: 'error',
      request: req.type,
      fatal,
      id: req.type === 'gene' ? req.id : undefined,
      key: req.type === 'embedding' ? req.key : undefined,
      message:
        err instanceof Error
          ? fatal
            ? `the HDF5 reader crashed (${err.message}). This file may use an unsupported feature.`
            : err.message
          : 'Could not open this file. Is it an HDF5 (.h5ad) file?',
    })
  }
}
