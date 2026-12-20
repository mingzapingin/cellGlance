// Sortable, virtualised view of a dataframe (obs or var): only the visible rows are in the DOM.
import { useVirtualizer } from '@tanstack/react-virtual'
import { useMemo, useRef, useState } from 'react'
import { cellAt, sortOrder } from '../anndata/table'
import type { DataFrameTable } from '../anndata/types'
import { formatCount } from './format'

const ROW_HEIGHT = 28
const INDEX_WIDTH = 220
const COL_WIDTH = 150

interface Sort {
  column: number // -1 = index
  descending: boolean
}

export function DataTable({ table, label }: { table: DataFrameTable; label: string }) {
  const [sort, setSort] = useState<Sort | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const order = useMemo(() => (sort ? sortOrder(table, sort.column, sort.descending) : null), [table, sort])
  // oxlint-disable-next-line react/incompatible-library -- only matters with React Compiler, which this build does not use
  const rows = useVirtualizer({
    count: table.index.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 12,
  })
  const width = INDEX_WIDTH + table.columns.length * COL_WIDTH

  function clickHeader(column: number) {
    setSort((s) =>
      s && s.column === column
        ? s.descending
          ? null // third click: back to file order
          : { column, descending: true }
        : { column, descending: false },
    )
  }

  function header(name: string, column: number, w: number, title?: string) {
    const active = sort?.column === column
    const ariaSort = active ? (sort.descending ? 'descending' : 'ascending') : 'none'
    return (
      <div role="columnheader" aria-sort={ariaSort} className="th" style={{ width: w }} title={title}>
        <button type="button" onClick={() => clickHeader(column)}>
          {name}
          <span className="sort">{active ? (sort.descending ? ' ▼' : ' ▲') : ''}</span>
        </button>
      </div>
    )
  }

  const unreadable = table.columns.filter((c) => c.data.kind === 'unknown')

  return (
    <section aria-label={`${label} table`}>
      <p className="meta">
        {formatCount(table.index.length)} rows × {table.columns.length} columns. Click a column name to sort.
      </p>
      {unreadable.length > 0 && (
        <ul className="warnings" role="status">
          {unreadable.map((c) => (
            <li key={c.info.name}>
              {c.info.name}: could not be read ({c.data.kind === 'unknown' ? c.data.reason : ''})
            </li>
          ))}
        </ul>
      )}
      <div
        className="table-scroll"
        ref={scrollRef}
        role="table"
        aria-label={label}
        aria-rowcount={table.index.length + 1}
      >
        <div className="thead" role="row" style={{ width }}>
          {header('index', -1, INDEX_WIDTH)}
          {table.columns.map((c, i) => header(c.info.name, i, COL_WIDTH, `${c.info.kind}, ${c.info.dtype}`))}
        </div>
        <div className="tbody" style={{ height: rows.getTotalSize(), width }}>
          {rows.getVirtualItems().map((v) => {
            const r = order ? order[v.index] : v.index
            return (
              <div
                key={v.key}
                role="row"
                aria-rowindex={v.index + 2}
                className="tr"
                style={{ transform: `translateY(${v.start}px)`, height: ROW_HEIGHT }}
              >
                <div role="cell" className="td index" style={{ width: INDEX_WIDTH }} title={table.index[r]}>
                  {table.index[r]}
                </div>
                {table.columns.map((c) => {
                  const cell = cellAt(c.data, r)
                  return (
                    <div
                      key={c.info.name}
                      role="cell"
                      className={`td${cell.missing ? ' missing' : ''}${c.info.kind === 'int' || c.info.kind === 'float' || c.info.kind === 'nullable-int' ? ' num' : ''}`}
                      style={{ width: COL_WIDTH }}
                      title={cell.text}
                    >
                      {cell.text}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
