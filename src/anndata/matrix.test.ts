// Matrix reads on every synthetic fixture: each gene's column sum must match the manifest (what anndata reads
// back), the background CSC copy must equal a direct read, and embeddings must match their coordinates.
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import h5wasm from 'h5wasm/node'
import { install_local_plugins } from 'h5wasm-plugins'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildCscCopy, geneFromCopy, intChunk, matrixChoices, readEmbedding, readGene } from './matrix.ts'
import { matrixInfo, readTable } from './read.ts'

const DIR = fileURLToPath(new URL('../../fixtures/synthetic/', import.meta.url))

interface Manifest {
  file: string
  n_obs: number
  n_vars: number
  X: { type: string; col_sums: number[] }
  raw: { n_vars: number } | null
  layers: string[]
  obsm_X_umap?: [number, number][] | null
}

const manifests: Manifest[] = readdirSync(DIR)
  .filter((f) => /^ad.*\.json$/.test(f))
  .sort()
  .map((f) => JSON.parse(readFileSync(DIR + f, 'utf8')) as Manifest)

beforeAll(async () => {
  install_local_plugins(await h5wasm.ready)
})

const sum = (a: Float32Array) => a.reduce((s, v) => s + v, 0)

describe('intChunk', () => {
  it('reads int64 through its low words, including negative values', () => {
    const c = intChunk(BigInt64Array.from([0n, 5n, 2147483647n, -1n]))
    expect([c.get(0), c.get(1), c.get(2), c.get(3)]).toEqual([0, 5, 2147483647, -1])
    expect(intChunk(Int32Array.from([7])).get(0)).toBe(7)
  })
})

describe.each(manifests.map((m) => [m.file, m] as const))('%s', (_name, m) => {
  function withFile<T>(fn: (f: InstanceType<typeof h5wasm.File>) => T | Promise<T>): Promise<T> {
    const f = new h5wasm.File(DIR + m.file, 'r')
    return Promise.resolve(fn(f)).finally(() => f.close())
  }

  it('every gene of X sums to the manifest column sum', async () => {
    await withFile((f) => {
      const info = matrixInfo(f, 'X')!
      for (let j = 0; j < m.n_vars; j++) {
        const { values } = readGene(f, info, j)
        expect(values.length).toBe(m.n_obs)
        expect(sum(values), `gene ${j}`).toBeCloseTo(m.X.col_sums[j], 3)
      }
    })
  })

  it('lists X, raw and layers as colour sources; raw genes match raw var', async () => {
    await withFile((f) => {
      const choices = matrixChoices(f)
      expect(choices.map((c) => c.label)).toEqual([
        'X',
        ...(m.raw ? ['raw'] : []),
        ...m.layers.map((l) => `layers/${l}`),
      ])
      const raw = choices.find((c) => c.label === 'raw')
      if (raw) {
        const info = matrixInfo(f, raw.path)!
        expect(readTable(f, 'raw-var').index).toHaveLength(info.shape![1])
        // the fixtures set raw = adata, so raw genes equal X genes
        expect(sum(readGene(f, info, 0).values)).toBeCloseTo(m.X.col_sums[0], 3)
      }
    })
  })

  it.runIf(m.X.type === 'csr')('the CSC copy equals a direct read for every gene', async () => {
    await withFile(async (f) => {
      const info = matrixInfo(f, 'X')!
      const progress: number[] = []
      const copy = await buildCscCopy(
        f,
        info,
        (p) => progress.push(p),
        { aborted: false },
        async () => {},
      )
      expect(progress.at(-1)).toBe(1)
      for (let j = 0; j < m.n_vars; j++) {
        expect(Array.from(geneFromCopy(copy, j)), `gene ${j}`).toEqual(
          Array.from(readGene(f, info, j).values),
        )
      }
    })
  })

  it.runIf(!!m.obsm_X_umap)('reads X_umap coordinates', async () => {
    await withFile((f) => {
      const e = readEmbedding(f, 'X_umap')
      expect(e.n).toBe(m.n_obs)
      m.obsm_X_umap!.forEach(([x, y], i) => {
        expect(e.coords[2 * i]).toBeCloseTo(x, 4)
        expect(e.coords[2 * i + 1]).toBeCloseTo(y, 4)
      })
    })
  })
})
