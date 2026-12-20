import type { GeneSource, MatrixChoice } from '../anndata/matrix'
import type { FrameName } from '../anndata/read'
import type { AnnDataSummary, DataFrameTable } from '../anndata/types'
import type { TreeNode } from './tree'

export type WorkerRequest =
  | { type: 'open'; file: File }
  | { type: 'table'; which: FrameName }
  | { type: 'embedding'; key: string }
  | { type: 'gene'; id: number; matrix: string; index: number }
  /** Make genes of this matrix fast: build a gene-by-gene copy if it is CSR and fits the memory budget. */
  | { type: 'copy'; matrix: string }

export type CopyState =
  | { state: 'not-needed'; matrix: string } // dense or CSC: genes are cheap to read already
  | { state: 'building'; matrix: string; fraction: number; bytes: number }
  | { state: 'ready'; matrix: string; bytes: number; ms: number }
  | { state: 'skipped'; matrix: string; bytes: number; budget: number }
  | { state: 'failed'; matrix: string; message: string }

export type WorkerResponse =
  | {
      type: 'opened'
      fileName: string
      fileSize: number
      summary: AnnDataSummary
      tree: TreeNode
      matrices: MatrixChoice[]
    }
  | { type: 'table'; which: FrameName; table: DataFrameTable }
  | { type: 'embedding'; key: string; coords: Float32Array; n: number }
  | {
      type: 'gene'
      id: number
      matrix: string
      index: number
      values: Float32Array
      ms: number
      source: GeneSource
    }
  | ({ type: 'copy' } & CopyState)
  /** fatal: the worker's WebAssembly state may be broken; the page should start a new worker. */
  | {
      type: 'error'
      message: string
      fatal: boolean
      request: WorkerRequest['type']
      id?: number
      key?: string
    }
