// Writes a tiny synthetic anndata-shaped HDF5 file with h5wasm's Node build. Used by unit and browser tests.
// Synthetic values only. The fuller fixture generator (several anndata versions) arrives in M1.
import h5wasm from 'h5wasm/node'

export async function writeTinyH5ad(path: string): Promise<void> {
  await h5wasm.ready
  const f = new h5wasm.File(path, 'w')
  f.create_attribute('encoding-type', 'anndata')
  f.create_attribute('encoding-version', '0.1.0')

  const X = f.create_group('X')
  X.create_attribute('encoding-type', 'csr_matrix')
  X.create_attribute('shape', [3, 2])
  X.create_dataset({ name: 'data', data: new Float32Array([1, 2, 3]) })
  X.create_dataset({ name: 'indices', data: new Int32Array([0, 1, 1]) })
  X.create_dataset({ name: 'indptr', data: new Int32Array([0, 1, 2, 3]) })

  const obs = f.create_group('obs')
  obs.create_attribute('encoding-type', 'dataframe')
  obs.create_attribute('_index', '_index')
  obs.create_dataset({ name: '_index', data: ['c1', 'c2', 'c3'] })

  const obsm = f.create_group('obsm')
  obsm.create_dataset({ name: 'X_umap', data: new Float64Array(6), shape: [3, 2] })
  f.close()
}
