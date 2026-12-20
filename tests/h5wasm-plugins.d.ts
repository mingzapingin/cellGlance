// Minimal types for the parts of h5wasm-plugins the tests use (the package ships none).
declare module 'h5wasm-plugins' {
  /** Puts node_modules/h5wasm-plugins/plugins first on the HDF5 plugin search path (Node). */
  export function install_local_plugins(h5wasmModule: unknown): void
}
