// Real public files from fixtures/real.csv. They are git-ignored, so this suite runs only where they have been
// downloaded (e.g. on SCC); CI skips it. Expected values come from the walker runs recorded in STATE.md.
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import h5wasm from 'h5wasm/node'
import { install_local_plugins } from 'h5wasm-plugins'
import { beforeAll, describe, expect, it } from 'vitest'
import { readTable, summarize } from './read.ts'

const DIR = fileURLToPath(new URL('../../fixtures/real/', import.meta.url))
const PBMC = DIR + 'pbmc3k.h5ad'
const CXG = DIR + 'cxg_ad_sfg_microglia.h5ad'

beforeAll(async () => {
  install_local_plugins(await h5wasm.ready)
})

function open<T>(path: string, fn: (f: InstanceType<typeof h5wasm.File>) => T): T {
  const f = new h5wasm.File(path, 'r')
  try {
    return fn(f)
  } finally {
    f.close()
  }
}

describe.skipIf(!existsSync(PBMC))('pbmc3k (legacy pre-0.7 layout)', () => {
  it('summarises', () => {
    const s = open(PBMC, summarize)
    expect(s.layout).toBe('anndata<0.7')
    expect([s.nObs, s.nVars]).toEqual([2638, 1838])
    expect(s.X).toMatchObject({ encoding: 'dense', shape: [2638, 1838], dtype: '<f4' })
    expect(s.raw).toMatchObject({ X: { encoding: 'csr', shape: [2638, 13714] }, nVars: 13714 })
    expect(s.obsm.map((e) => [e.key, e.shape])).toContainEqual(['X_umap', [2638, 2]])
    expect(s.warnings).toEqual([])
  })
  it('reads obs, with categories from uns/<column>_categories', () => {
    const t = open(PBMC, (f) => readTable(f, 'obs'))
    expect(t.index[0]).toBe('AAACATACAACCAC-1')
    const louvain = t.columns.find((c) => c.info.name === 'louvain')!
    expect(louvain.data.kind).toBe('categorical')
    if (louvain.data.kind === 'categorical') {
      expect(louvain.data.categories).toHaveLength(8)
      expect(louvain.data.categories[louvain.data.codes[0]]).toBe('CD4 T cells')
    }
    expect(t.columns.find((c) => c.info.name === 'n_genes')?.data.kind).toBe('int')
  })
})

describe.skipIf(!existsSync(CXG))('CELLxGENE SFG microglia (anndata >= 0.8)', () => {
  it('summarises', () => {
    const s = open(CXG, summarize)
    expect(s.layout).toBe('anndata>=0.8')
    expect([s.nObs, s.nVars]).toEqual([3799, 31997])
    expect(s.X).toMatchObject({ encoding: 'csr', compression: ['gzip'] })
    expect(s.obs.find((c) => c.name === 'is_primary_data')).toMatchObject({ kind: 'bool', dtype: 'bool' })
    expect(s.warnings).toEqual([])
  })
  it('reads obs and var', () => {
    const obs = open(CXG, (f) => readTable(f, 'obs'))
    expect(obs.index).toHaveLength(3799)
    expect(obs.columns.every((c) => c.data.kind !== 'unknown')).toBe(true)
    const vr = open(CXG, (f) => readTable(f, 'var'))
    expect(vr.index).toHaveLength(31997)
    expect(vr.columns.every((c) => c.data.kind !== 'unknown')).toBe(true)
  })
})
