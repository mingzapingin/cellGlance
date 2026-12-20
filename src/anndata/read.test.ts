// Every synthetic fixture (fixtures/synthetic/ad<version>_<variant>.h5ad) is read with the viewer's reader and
// compared with its manifest: what the anndata version that wrote the file reads back (fixtures/make_fixtures.py).
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import h5wasm from 'h5wasm/node'
import { install_local_plugins } from 'h5wasm-plugins'
import { beforeAll, describe, expect, it } from 'vitest'
import { readTable, summarize } from './read.ts'
import { BOOL_MISSING, type ColumnData, type DataFrameTable } from './types.ts'

const DIR = fileURLToPath(new URL('../../fixtures/synthetic/', import.meta.url))

interface ManifestColumn {
  name: string
  kind: string
  dtype: string
  categories?: (string | number)[]
  values: (string | number | boolean | null)[]
}
interface Manifest {
  file: string
  variant: string
  versions: { anndata: string }
  n_obs: number
  n_vars: number
  obs_names: string[]
  var_names: string[]
  X: { type: string; shape: number[]; nnz: number }
  obs: ManifestColumn[]
  var: ManifestColumn[]
  obsm: { key: string; kind: string; shape?: number[]; columns?: string[] }[]
  layers: string[]
  raw: { n_vars: number } | null
  uns_keys: string[]
}

const manifests: Manifest[] = readdirSync(DIR)
  .filter((f) => /^ad.*\.json$/.test(f))
  .sort()
  .map((f) => JSON.parse(readFileSync(DIR + f, 'utf8')) as Manifest)

function expectedLayout(version: string): string {
  const [major, minor] = version.split('.').map(Number)
  if (major === 0 && minor < 7) return 'anndata<0.7'
  if (major === 0 && minor === 7) return 'anndata-0.7'
  return 'anndata>=0.8'
}

/** Column values as plain JS (null for missing), to compare with the manifest. */
function plain(data: ColumnData): (string | number | boolean | null)[] {
  switch (data.kind) {
    case 'categorical':
      return Array.from(data.codes, (c) => (c < 0 ? null : data.categories[c]))
    case 'int':
    case 'float':
    case 'nullable-int':
      return Array.from(data.values, (v) => (Number.isNaN(v) ? null : v))
    case 'bool':
    case 'nullable-bool':
      return Array.from(data.values, (v) => (v === BOOL_MISSING ? null : v === 1))
    case 'string':
    case 'nullable-string':
      return data.values
    default:
      return []
  }
}

function compareFrame(table: DataFrameTable, names: string[], expected: ManifestColumn[]) {
  expect(table.index).toEqual(names)
  expect(table.columns.map((c) => c.info.name)).toEqual(expected.map((c) => c.name))
  for (const exp of expected) {
    const col = table.columns.find((c) => c.info.name === exp.name)!
    expect(col.info.kind, `${exp.name} kind`).toBe(exp.kind)
    expect(col.data.kind, `${exp.name} data`).toBe(exp.kind)
    if (exp.categories && col.data.kind === 'categorical') {
      expect(col.data.categories, `${exp.name} categories`).toEqual(exp.categories.map(String))
    }
    const got = plain(col.data)
    expect(got.length, `${exp.name} length`).toBe(exp.values.length)
    exp.values.forEach((v, i) => {
      if (typeof v === 'number') expect(got[i] as number, `${exp.name}[${i}]`).toBeCloseTo(v, 4)
      else expect(got[i], `${exp.name}[${i}]`).toEqual(v)
    })
  }
}

beforeAll(async () => {
  install_local_plugins(await h5wasm.ready) // LZF, as the worker installs it in the browser
})

it('has fixtures to test', () => {
  expect(manifests.length).toBeGreaterThan(0)
})

describe.each(manifests.map((m) => [m.file, m] as const))('%s', (_name, m) => {
  function withFile<T>(fn: (f: InstanceType<typeof h5wasm.File>) => T): T {
    const f = new h5wasm.File(DIR + m.file, 'r')
    try {
      return fn(f)
    } finally {
      f.close()
    }
  }

  it('summary matches', () => {
    const s = withFile((f) => summarize(f))
    expect(s.layout).toBe(expectedLayout(m.versions.anndata))
    expect(s.nObs).toBe(m.n_obs)
    expect(s.nVars).toBe(m.n_vars)
    expect(s.X?.encoding).toBe(m.X.type)
    expect(s.X?.shape).toEqual(m.X.shape)
    if (m.X.type !== 'dense') expect(s.X?.nnz).toBe(m.X.nnz)
    if (m.variant === 'gzip' || m.variant === 'lzf') expect(s.X?.compression).toContain(m.variant)
    expect(s.obs.map((c) => [c.name, c.kind])).toEqual(m.obs.map((c) => [c.name, c.kind]))
    expect(s.var.map((c) => [c.name, c.kind])).toEqual(m.var.map((c) => [c.name, c.kind]))
    expect(s.layers.map((l) => l.path)).toEqual(m.layers.map((k) => `layers/${k}`))
    expect(s.raw === null).toBe(m.raw === null)
    if (m.raw) expect(s.raw?.nVars).toBe(m.raw.n_vars)
    for (const k of m.uns_keys) expect(s.uns).toContain(k)
    expect(s.warnings).toEqual([])
  })

  it('obsm keys, shapes and kinds match', () => {
    const s = withFile((f) => summarize(f))
    const got = Object.fromEntries(s.obsm.map((e) => [e.key, e]))
    expect(Object.keys(got).sort()).toEqual(m.obsm.map((e) => e.key).sort())
    for (const e of m.obsm) {
      expect(got[e.key].kind, e.key).toBe(e.kind)
      if (e.shape) expect(got[e.key].shape, e.key).toEqual(e.shape)
      if (e.columns) expect(got[e.key].columns, e.key).toEqual(e.columns)
    }
  })

  it('obs table values match', () => {
    compareFrame(
      withFile((f) => readTable(f, 'obs')),
      m.obs_names,
      m.obs,
    )
  })

  it('var table values match', () => {
    compareFrame(
      withFile((f) => readTable(f, 'var')),
      m.var_names,
      m.var,
    )
  })
})
