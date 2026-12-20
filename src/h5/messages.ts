import type { AnnDataSummary, DataFrameTable } from '../anndata/types'
import type { TreeNode } from './tree'

export type WorkerRequest = { type: 'open'; file: File } | { type: 'table'; which: 'obs' | 'var' }

export type WorkerResponse =
  | { type: 'opened'; fileName: string; fileSize: number; summary: AnnDataSummary; tree: TreeNode }
  | { type: 'table'; which: 'obs' | 'var'; table: DataFrameTable }
  /** fatal: the worker's WebAssembly state may be broken; the page should start a new worker. */
  | { type: 'error'; message: string; fatal: boolean; request: WorkerRequest['type'] }
