// Checks the tree walker on a tiny synthetic anndata-shaped file (tests/tinyFile.ts).
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import h5wasm from 'h5wasm/node'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { writeTinyH5ad } from '../../tests/tinyFile.ts'
import { countNodes, walkTree, type TreeNode } from './tree.ts'

let dir: string
let path: string

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'viewer-test-'))
  path = join(dir, 'tiny.h5ad')
  await writeTinyH5ad(path)
})

afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true })
})

function find(node: TreeNode, p: string): TreeNode | undefined {
  if (node.path === p) return node
  for (const c of node.children ?? []) {
    const hit = find(c, p)
    if (hit) return hit
  }
  return undefined
}

describe('walkTree', () => {
  it('lists groups, datasets, shapes, dtypes and encodings', () => {
    const f = new h5wasm.File(path, 'r')
    try {
      const tree = walkTree(f)
      expect(tree.kind).toBe('group')
      expect(tree.encoding).toBe('anndata')
      expect(tree.children?.map((c) => c.name).sort()).toEqual(['X', 'obs', 'obsm'])

      const X = find(tree, '/X')!
      expect(X.encoding).toBe('csr_matrix')
      expect(X.attrs).toContain('shape')
      expect(find(tree, '/X/data')).toMatchObject({ kind: 'dataset', shape: [3], dtype: '<f4' })

      expect(find(tree, '/obs')?.encoding).toBe('dataframe')
      expect(find(tree, '/obsm/X_umap')).toMatchObject({ kind: 'dataset', shape: [3, 2], dtype: '<f8' })
      expect(countNodes(tree)).toBe(9) // root, X(+3), obs(+1), obsm(+1)
    } finally {
      f.close()
    }
  })

  it('stops at the node limit and marks the group truncated', () => {
    const f = new h5wasm.File(path, 'r')
    try {
      const tree = walkTree(f, { maxNodes: 3, maxDepth: 12 })
      expect(countNodes(tree)).toBeLessThanOrEqual(4)
      expect(JSON.stringify(tree)).toContain('"truncated":true')
    } finally {
      f.close()
    }
  })

  it('stops at the depth limit', () => {
    const f = new h5wasm.File(path, 'r')
    try {
      const tree = walkTree(f, { maxNodes: 100, maxDepth: 1 })
      expect(find(tree, '/X')?.children).toEqual([])
      expect(find(tree, '/X')?.truncated).toBe(true)
    } finally {
      f.close()
    }
  })
})
