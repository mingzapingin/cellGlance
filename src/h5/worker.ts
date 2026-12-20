// Web Worker: mounts the dropped File with Emscripten's WORKERFS, so h5wasm reads byte ranges from it on demand
// instead of copying the whole file into memory. Nothing leaves the browser.
import h5wasm from 'h5wasm'
import { readTable, summarize } from '../anndata/read'
import type { DataFrameTable } from '../anndata/types'
import type { WorkerRequest, WorkerResponse } from './messages'
import { installPlugins } from './plugins'
import { walkTree } from './tree'

const MOUNT = '/work'
let current: InstanceType<typeof h5wasm.File> | null = null
let mounted = false

function post(msg: WorkerResponse, transfer: Transferable[] = []) {
  self.postMessage(msg, { transfer })
}

async function open(file: File) {
  const Module = await h5wasm.ready
  await installPlugins(Module)
  const { FS } = Module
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
  post({ type: 'opened', fileName: file.name, fileSize: file.size, summary, tree })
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

function table(which: 'obs' | 'var') {
  if (!current) throw new Error('No file is open.')
  const t = readTable(current, which)
  post({ type: 'table', which, table: t }, buffersOf(t))
}

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const req = e.data
  try {
    if (req.type === 'open') await open(req.file)
    else if (req.type === 'table') table(req.which)
  } catch (err) {
    const fatal = err instanceof WebAssembly.RuntimeError
    post({
      type: 'error',
      request: req.type,
      fatal,
      message:
        err instanceof Error
          ? fatal
            ? `the HDF5 reader crashed (${err.message}). This file may use an unsupported feature.`
            : err.message
          : 'Could not open this file. Is it an HDF5 (.h5ad) file?',
    })
  }
}
