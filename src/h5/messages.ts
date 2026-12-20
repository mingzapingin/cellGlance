import type { TreeNode } from './tree'

export type WorkerRequest = { type: 'open'; file: File }

export type WorkerResponse =
  { type: 'tree'; tree: TreeNode; fileName: string; fileSize: number } | { type: 'error'; message: string }
