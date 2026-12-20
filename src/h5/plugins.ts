// Install HDF5 compression plugins into h5wasm's virtual filesystem (browser). Only LZF for now: the one
// non-gzip filter h5py and anndata offer by default. The plugin is served from this site, like the app itself.
import type h5wasm from 'h5wasm'
import lzfUrl from 'h5wasm-plugins/plugins/libH5Zlzf.so?url'

type H5Module = Awaited<(typeof h5wasm)['ready']>

let installed: Promise<void> | null = null

export function installPlugins(Module: H5Module): Promise<void> {
  installed ??= (async () => {
    const dir = Module.get_plugin_search_paths()[0]
    Module.FS.mkdirTree(dir)
    const buf = await (await fetch(lzfUrl)).arrayBuffer()
    Module.FS.writeFile(`${dir}/libH5Zlzf.so`, new Uint8Array(buf))
  })()
  return installed
}
