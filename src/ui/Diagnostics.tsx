import { useState } from 'react'
import type { AnnDataSummary } from '../anndata/types'
import type { TreeNode } from '../h5/tree'
import { diagnosticsText } from './diagnostics'

/** "Copy diagnostics": puts the file's structure on the clipboard for a bug report. Nothing is sent anywhere. */
export function Diagnostics({
  summary,
  tree,
  fileSize,
}: {
  summary: AnnDataSummary
  tree: TreeNode
  fileSize: number
}) {
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no')
  const text = () =>
    diagnosticsText(summary, tree, fileSize, {
      version: __APP_VERSION__,
      commit: __APP_COMMIT__,
      userAgent: navigator.userAgent,
    })
  return (
    <button
      type="button"
      className="secondary"
      title="Copies keys, dtypes and shapes only: no values, file name, cell or gene names"
      onClick={() => {
        navigator.clipboard.writeText(text()).then(
          () => setCopied('yes'),
          () => setCopied('failed'),
        )
      }}
    >
      {copied === 'yes' ? 'Copied: structure only' : copied === 'failed' ? 'Copy failed' : 'Copy diagnostics'}
    </button>
  )
}
