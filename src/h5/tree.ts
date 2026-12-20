// Walk an open HDF5 file and describe its structure: groups, datasets, shapes, dtypes, attribute names.
// Structure only — no dataset values are read. Works on h5wasm objects from the browser or the Node build.
import type { Dataset, Entity, Group } from 'h5wasm'

export type NodeKind = 'group' | 'dataset' | 'soft-link' | 'external-link' | 'datatype' | 'other'

export interface TreeNode {
  name: string
  path: string
  kind: NodeKind
  /** Dataset shape; null for scalar datasets. */
  shape?: number[] | null
  /** Short dtype string, e.g. "<f4", "S10", "compound". */
  dtype?: string
  /** Attribute names on this object. */
  attrs: string[]
  /** anndata `encoding-type` attribute, if present (e.g. "csr_matrix", "dataframe", "categorical"). */
  encoding?: string
  children?: TreeNode[]
  /** Set when children were not listed because a limit was reached. */
  truncated?: boolean
}

export interface WalkLimits {
  /** Stop listing after this many nodes in total. */
  maxNodes: number
  /** Do not descend deeper than this. */
  maxDepth: number
}

export const DEFAULT_LIMITS: WalkLimits = { maxNodes: 5000, maxDepth: 12 }

export function formatDtype(dtype: Dataset['dtype']): string {
  if (typeof dtype === 'string') return dtype
  if (Array.isArray(dtype)) {
    // ArrayDtype is [base, shape]; CompoundDtype is a list of members
    return typeof dtype[0] === 'string' ? `array<${dtype[0]}>` : 'compound'
  }
  if ('compound_type' in dtype) return 'compound'
  if ('array_type' in dtype) return 'array'
  return 'other'
}

function readEncoding(obj: Group | Dataset): string | undefined {
  const attr = obj.attrs['encoding-type']
  if (!attr) return undefined
  const v = attr.value
  return typeof v === 'string' ? v : undefined
}

export function walkTree(root: Group, limits: WalkLimits = DEFAULT_LIMITS): TreeNode {
  let count = 0

  function visitGroup(group: Group, name: string, depth: number): TreeNode {
    count++
    const node: TreeNode = {
      name,
      path: group.path,
      kind: 'group',
      attrs: Object.keys(group.attrs),
      encoding: readEncoding(group),
      children: [],
    }
    if (depth >= limits.maxDepth) {
      node.truncated = group.keys().length > 0
      return node
    }
    for (const key of group.keys()) {
      if (count >= limits.maxNodes) {
        node.truncated = true
        break
      }
      node.children!.push(visit(group.get(key), key, joinPath(group.path, key), depth + 1))
    }
    return node
  }

  function visit(entity: Entity | null, name: string, path: string, depth: number): TreeNode {
    const type = entity && (entity as { type?: string }).type
    switch (type) {
      case 'Group':
        return visitGroup(entity as Group, name, depth)
      case 'Dataset': {
        count++
        const ds = entity as Dataset
        return {
          name,
          path,
          kind: 'dataset',
          shape: ds.shape,
          dtype: formatDtype(ds.dtype),
          attrs: Object.keys(ds.attrs),
          encoding: readEncoding(ds),
        }
      }
      case 'BrokenSoftLink':
        count++
        return { name, path, kind: 'soft-link', attrs: [] }
      case 'ExternalLink':
        count++
        return { name, path, kind: 'external-link', attrs: [] }
      case 'Datatype':
        count++
        return { name, path, kind: 'datatype', attrs: [] }
      default:
        count++
        return { name, path, kind: 'other', attrs: [] }
    }
  }

  return visitGroup(root, '/', 0)
}

function joinPath(parent: string, key: string): string {
  return parent === '/' ? `/${key}` : `${parent}/${key}`
}

export function countNodes(node: TreeNode): number {
  return 1 + (node.children ?? []).reduce((n, c) => n + countNodes(c), 0)
}
