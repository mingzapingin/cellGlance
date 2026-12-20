// The diagnostics text must hold structure only: none of the file's values, cell names or gene names.
import { fileURLToPath } from 'node:url'
import h5wasm from 'h5wasm/node'
import { install_local_plugins } from 'h5wasm-plugins'
import { beforeAll, describe, expect, it } from 'vitest'
import { readTable, summarize } from '../anndata/read.ts'
import { walkTree } from '../h5/tree.ts'
import { diagnosticsText } from './diagnostics.ts'

const DIR = fileURLToPath(new URL('../../fixtures/synthetic/', import.meta.url))

beforeAll(async () => {
  install_local_plugins(await h5wasm.ready)
})

describe.each(['ad0.14.0_csr.h5ad', 'ad0.6.22.post1_dense.h5ad'])('%s', (file) => {
  it('contains no cell names, gene names or category labels', () => {
    const f = new h5wasm.File(DIR + file, 'r')
    try {
      const text = diagnosticsText(summarize(f), walkTree(f), 123456, {
        version: 'v',
        commit: 'c',
        userAgent: 'ua',
      })
      const obs = readTable(f, 'obs')
      const vars = readTable(f, 'var')
      const secrets = [...obs.index, ...vars.index]
      for (const { data } of obs.columns) if (data.kind === 'categorical') secrets.push(...data.categories)
      for (const s of secrets) expect(text, s).not.toContain(s)
      expect(text).not.toContain(file)
      expect(text).toContain('~120,000 bytes')
      expect(text).toContain('obs columns:')
    } finally {
      f.close()
    }
  })
})
