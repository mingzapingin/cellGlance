import type { AnnDataSummary, ColumnInfo, EmbeddingInfo, MatrixInfo } from '../anndata/types'
import { formatCount } from './format'

const LAYOUT_LABEL: Record<AnnDataSummary['layout'], string> = {
  'anndata>=0.8': 'anndata ≥ 0.8',
  'anndata-0.7': 'anndata 0.7',
  'anndata<0.7': 'anndata < 0.7 (legacy layout)',
  unknown: 'not recognised as AnnData',
}

function Matrix({ m }: { m: MatrixInfo | null }) {
  if (!m) return <span className="meta">none</span>
  const density =
    m.encoding !== 'dense' && m.nnz !== null && m.shape && m.shape[0] * m.shape[1] > 0
      ? ` · ${((100 * m.nnz) / (m.shape[0] * m.shape[1])).toFixed(1)}% non-zero`
      : ''
  return (
    <span>
      {m.encoding === 'dense' ? 'dense' : m.encoding.toUpperCase()} {m.dtype}
      {m.shape && <span className="meta"> [{m.shape.map(formatCount).join(' × ')}]</span>}
      <span className="meta">
        {density}
        {m.compression.length > 0 && ` · ${m.compression.join('+')}`}
      </span>
    </span>
  )
}

function Columns({ cols }: { cols: ColumnInfo[] }) {
  if (cols.length === 0) return <span className="meta">none</span>
  return (
    <ul className="chips">
      {cols.map((c) => (
        <li key={c.name} className={`chip kind-${c.kind}`} title={`${c.kind}, ${c.dtype}`}>
          {c.name}
          <span className="meta"> {c.kind === 'categorical' ? `${c.nCategories} cat.` : c.kind}</span>
        </li>
      ))}
    </ul>
  )
}

function Embeddings({ items }: { items: EmbeddingInfo[] }) {
  if (items.length === 0) return <span className="meta">none</span>
  return (
    <ul className="chips">
      {items.map((e) => (
        <li key={e.key} className="chip">
          {e.key}
          <span className="meta">
            {' '}
            {e.kind === 'array' && e.shape ? `[${e.shape.map(formatCount).join(' × ')}]` : e.kind}
          </span>
        </li>
      ))}
    </ul>
  )
}

function Keys({ keys }: { keys: string[] }) {
  return keys.length ? <span>{keys.join(', ')}</span> : <span className="meta">none</span>
}

export function SummaryPanel({ s }: { s: AnnDataSummary }) {
  return (
    <section className="summary" aria-label="Summary">
      <p className="headline">
        <strong>{formatCount(s.nObs)}</strong> cells × <strong>{formatCount(s.nVars)}</strong> genes
        <span className="meta">
          {' '}
          · written by {LAYOUT_LABEL[s.layout]}
          {s.encodingVersion && ` (encoding ${s.encodingVersion})`}
        </span>
      </p>
      {s.warnings.length > 0 && (
        <ul className="warnings" role="status">
          {s.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <dl>
        <dt>X</dt>
        <dd>
          <Matrix m={s.X} />
        </dd>
        <dt>raw</dt>
        <dd>
          {s.raw ? (
            <span>
              <Matrix m={s.raw.X} />
              {s.raw.nVars !== null && <span className="meta"> · {formatCount(s.raw.nVars)} genes</span>}
            </span>
          ) : (
            <span className="meta">none</span>
          )}
        </dd>
        <dt>layers</dt>
        <dd>
          {s.layers.length ? (
            <ul className="plain">
              {s.layers.map((l) => (
                <li key={l.path}>
                  {l.path.replace(/^layers\//, '')}: <Matrix m={l} />
                </li>
              ))}
            </ul>
          ) : (
            <span className="meta">none</span>
          )}
        </dd>
        <dt>obsm</dt>
        <dd>
          <Embeddings items={s.obsm} />
        </dd>
        <dt>obs columns</dt>
        <dd>
          <Columns cols={s.obs} />
        </dd>
        <dt>var columns</dt>
        <dd>
          <Columns cols={s.var} />
        </dd>
        <dt>varm</dt>
        <dd>
          <Embeddings items={s.varm} />
        </dd>
        <dt>obsp / varp</dt>
        <dd>
          <Keys keys={[...s.obsp.map((k) => `obsp/${k}`), ...s.varp.map((k) => `varp/${k}`)]} />
        </dd>
        <dt>uns</dt>
        <dd>
          <Keys keys={s.uns} />
        </dd>
      </dl>
    </section>
  )
}
