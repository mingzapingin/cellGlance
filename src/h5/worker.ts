// Web Worker: mounts the dropped File with Emscripten's WORKERFS, so h5wasm reads byte ranges from it on demand
// instead of copying the whole file into memory. Nothing leaves the browser.
import h5wasm from 'h5wasm'
import type { WorkerRequest, WorkerResponse } from './messages'
import { walkTree } from './tree'

const MOUNT = '/work'
let current: InstanceType<typeof h5wasm.File> | null = null
let mounted = false

function post(msg: WorkerResponse) {
  self.postMessage(msg)
}

async function open(file: File) {
  const { FS } = await h5wasm.ready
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
  const tree = walkTree(current)
  post({ type: 'tree', tree, fileName: file.name, fileSize: file.size })
}

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  if (e.data.type !== 'open') return
  try {
    await open(e.data.file)
  } catch (err) {
    post({
      type: 'error',
      message: err instanceof Error ? err.message : 'Could not open this file. Is it an HDF5 (.h5ad) file?',
    })
  }
}
