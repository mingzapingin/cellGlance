import type { TreeNode } from '../h5/tree'

export function TreeView({ node, open = false }: { node: TreeNode; open?: boolean }) {
  const label = (
    <>
      <span className="name">{node.name}</span>
      {node.kind === 'dataset' && (
        <span className="meta">
          {' '}
          {node.shape ? `[${node.shape.join(' × ')}]` : 'scalar'} {node.dtype}
        </span>
      )}
      {node.kind !== 'group' && node.kind !== 'dataset' && <span className="meta"> ({node.kind})</span>}
      {node.encoding && <span className="encoding"> {node.encoding}</span>}
    </>
  )
  if (node.kind !== 'group') return <li>{label}</li>
  return (
    <li>
      <details open={open}>
        <summary>{label}</summary>
        <ul>
          {node.children?.map((c) => (
            <TreeView key={c.path} node={c} />
          ))}
          {node.truncated && <li className="meta">… more not listed</li>}
        </ul>
      </details>
    </li>
  )
}
