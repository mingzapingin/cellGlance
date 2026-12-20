// Diagnostics a user can paste into a bug report: structure only (keys, dtypes, shapes, encodings). Never values,
// the file name, cell names or gene names (CLAUDE.md "Privacy is a feature").
import type { AnnDataSummary } from '../anndata/types'
import type { TreeNode } from '../h5/tree'

const MAX_TREE_LINES = 400

function treeLines(node: TreeNode, out: string[]): void {
  if (out.length >= MAX_TREE_LINES) return
  const parts = [node.path || '/', node.kind]
  if (node.shape !== undefined) parts.push(node.shape === null ? 'scalar' : `(${node.shape.join(', ')})`)
  if (node.dtype) parts.push(node.dtype)
  if (node.encoding) parts.push(`encoding=${node.encoding}`)
  if (node.truncated) parts.push('[children not listed]')
  out.push(parts.join(' '))
  for (const c of node.children ?? []) treeLines(c, out)
}

/** Round to 2 significant figures: enough to reproduce a size problem without fingerprinting the file. */
function roughSize(bytes: number): string {
  return `~${Number(bytes.toPrecision(2)).toLocaleString('en-US')} bytes`
}

export function diagnosticsText(
  summary: AnnDataSummary,
  tree: TreeNode,
  fileSize: number,
  env: { version: string; commit: string; userAgent: string },
): string {
  const { X, raw } = summary
  const lines = [
    `cellGlance ${env.version} (${env.commit})`,
    `browser: ${env.userAgent}`,
    `file size: ${roughSize(fileSize)}`,
    `layout: ${summary.layout}${summary.encodingVersion ? ` (encoding-version ${summary.encodingVersion})` : ''}`,
    `shape: ${summary.nObs} x ${summary.nVars}`,
    `X: ${X ? `${X.encoding} ${X.dtype} nnz=${X.nnz} compression=[${X.compression.join(',')}]` : 'none'}`,
    `raw: ${raw ? `X=${raw.X?.encoding ?? 'none'} n_vars=${raw.nVars}` : 'none'}`,
    `layers: ${summary.layers.map((l) => `${l.path} ${l.encoding} ${l.dtype}`).join('; ') || 'none'}`,
    `obs columns: ${summary.obs.map((c) => `${c.name}:${c.kind}:${c.dtype}`).join(', ')}`,
    `var columns: ${summary.var.map((c) => `${c.name}:${c.kind}:${c.dtype}`).join(', ')}`,
    `obsm: ${summary.obsm.map((e) => `${e.key}:${e.kind}${e.shape ? `(${e.shape.join(',')})` : ''}`).join(', ') || 'none'}`,
    `warnings: ${summary.warnings.join(' | ') || 'none'}`,
    '',
    'HDF5 structure:',
  ]
  const t: string[] = []
  treeLines(tree, t)
  if (t.length >= MAX_TREE_LINES) t.push(`… (first ${MAX_TREE_LINES} objects)`)
  return [...lines, ...t].join('\n')
}
