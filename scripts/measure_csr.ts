// Measure reading one gene (one column of a CSR X) from a large h5ad: the cost M2's "colour by gene" pays on the
// common CSR layout (PLAN.md risk 2). Runs in Node with h5wasm's Node build, which reads the file lazily like the
// browser's WORKERFS mount does; browser timings will differ. Run through jobs/large_file.qsub.
//
//   node scripts/measure_csr.ts <file.h5ad> <out.json> [chunkEntries]
import { createHash } from 'node:crypto'
import { createReadStream, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { execSync } from 'node:child_process'
import h5wasm from 'h5wasm/node'
import { install_local_plugins } from 'h5wasm-plugins'

type Ds = InstanceType<typeof h5wasm.Dataset>

const [file, out, chunkArg] = process.argv.slice(2)
if (!file || !out) {
  console.error('usage: node scripts/measure_csr.ts <file.h5ad> <out.json> [chunkEntries]')
  process.exit(2)
}
const CHUNK = Number(chunkArg ?? 8_000_000)
const REPEATS = 3

async function sha256(path: string): Promise<string> {
  const h = createHash('sha256')
  for await (const chunk of createReadStream(path)) h.update(chunk as Buffer)
  return h.digest('hex')
}

function toNumbers(v: unknown): ArrayLike<number> {
  if (v instanceof BigInt64Array) return Float64Array.from(v, Number)
  return v as ArrayLike<number>
}

type Mode = 'bigint-to-number' | 'int32-view'

/** Index chunk as numbers. 'bigint-to-number' converts int64 values one by one (slow); 'int32-view' reads the low
 * 32-bit words of little-endian int64 in place (valid while indices < 2^31, i.e. any real gene count). */
function indexChunk(v: unknown, mode: Mode): { get: (k: number) => number; length: number } {
  if (v instanceof BigInt64Array) {
    if (mode === 'int32-view') {
      const w = new Int32Array(v.buffer, v.byteOffset, v.length * 2)
      return { get: (k) => w[2 * k], length: v.length }
    }
    const a = Float64Array.from(v, Number)
    return { get: (k) => a[k], length: a.length }
  }
  const a = v as ArrayLike<number>
  return { get: (k) => a[k], length: a.length }
}

/** Scan indices chunk by chunk; read the matching data chunk only when the chunk contains the gene. */
function scanColumn(indptr: ArrayLike<number>, indices: Ds, data: Ds, gene: number, nnz: number, mode: Mode) {
  const values = new Float32Array(indptr.length - 1)
  let found = 0
  let row = 0
  for (let start = 0; start < nnz; start += CHUNK) {
    const end = Math.min(nnz, start + CHUNK)
    const chunk = indexChunk(indices.slice([[start, end]]), mode)
    let chunkData: ArrayLike<number> | null = null
    for (let k = 0; k < chunk.length; k++) {
      if (chunk.get(k) !== gene) continue
      const pos = start + k
      while (indptr[row + 1] <= pos) row++
      chunkData ??= toNumbers(data.slice([[start, end]]))
      values[row] = chunkData[k]
      found++
    }
  }
  return { found, values }
}

const Module = await h5wasm.ready
install_local_plugins(Module)
const f = new h5wasm.File(file, 'r')
const X = f.get('X') as InstanceType<typeof h5wasm.Group>
const enc = X.attrs['encoding-type']?.value
if (enc !== 'csr_matrix') throw new Error(`X is ${String(enc)}, not csr_matrix`)
const shape = Array.from(X.attrs['shape'].value as ArrayLike<number | bigint>, Number)
const indices = X.get('indices') as Ds
const data = X.get('data') as Ds
const indptrDs = X.get('indptr') as Ds
const nnz = indices.shape![0]

let t = performance.now()
const indptr = toNumbers(indptrDs.value)
const indptrMs = performance.now() - t

const genes = [Math.floor(shape[1] / 2), Math.floor(shape[1] / 3)]
const MODES: Mode[] = ['int32-view', 'bigint-to-number']
const scans: { mode: Mode; gene: number; ms: number; nonzero: number }[] = []
for (const mode of MODES) {
  for (let r = 0; r < (mode === 'int32-view' ? REPEATS : 1); r++) {
    for (const gene of genes) {
      t = performance.now()
      const { found } = scanColumn(indptr, indices, data, gene, nnz, mode)
      scans.push({ mode, gene, ms: Math.round(performance.now() - t), nonzero: found })
      console.log(`scan ${mode} gene ${gene} repeat ${r}: ${scans.at(-1)!.ms} ms, ${found} non-zero`)
    }
  }
}
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]
// dataset details must be read before the file is closed (job 9340099 crashed reading them after)
const indexBytes = indices.metadata.size
const dataBytes = data.metadata.size
const compression = indices.filters.map((x) => x.name)
f.close()

const result = {
  command: `node scripts/measure_csr.ts ${file} ${out} ${CHUNK}`,
  git_commit: execSync('git rev-parse HEAD').toString().trim(),
  input: { file, bytes: statSync(file).size, sha256: await sha256(file) },
  node: process.version,
  h5wasm: JSON.parse(execSync('npm pkg get version --prefix node_modules/h5wasm').toString()),
  host: execSync('hostname -s').toString().trim(),
  shape,
  nnz,
  index_dtype_bytes: indexBytes,
  data_dtype_bytes: dataBytes,
  compression,
  chunk_entries: CHUNK,
  indptr_read_ms: Math.round(indptrMs),
  scans,
  median_scan_ms: Object.fromEntries(
    MODES.map((m) => [m, median(scans.filter((s) => s.mode === m).map((s) => s.ms))]),
  ),
  // memory a full CSC copy would need (indices + data + indptr), for the M2 decision
  csc_copy_bytes: nnz * (indexBytes + dataBytes) + (shape[1] + 1) * 8,
  note: 'Node + h5wasm NODERAWFS; a browser (WORKERFS) will differ. Full scan reads every index once per gene.',
}
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, JSON.stringify(result, null, 1) + '\n')
console.log('wrote', out)
