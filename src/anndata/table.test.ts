import { describe, expect, it } from 'vitest'
import { cellAt, formatNumber, sortOrder } from './table.ts'
import type { DataFrameTable } from './types.ts'

const table: DataFrameTable = {
  index: ['c', 'a', 'b', 'd'],
  columns: [
    {
      info: { name: 'type', kind: 'categorical', dtype: '|i1', nCategories: 3 },
      data: {
        kind: 'categorical',
        codes: Int32Array.from([2, -1, 0, 1]),
        categories: ['zeta', 'alpha', 'mid'],
        ordered: false,
      },
    },
    {
      info: { name: 'score', kind: 'float', dtype: '<f8' },
      data: { kind: 'float', values: Float64Array.from([0.5, NaN, -1, 2]) },
    },
    {
      info: { name: 'flag', kind: 'nullable-bool', dtype: '|u1' },
      data: { kind: 'nullable-bool', values: Uint8Array.from([1, 0, 2, 1]) },
    },
    {
      info: { name: 'note', kind: 'nullable-string', dtype: 'str' },
      data: { kind: 'nullable-string', values: ['x', null, 'b', 'a'] },
    },
  ],
}

describe('cellAt', () => {
  it('formats each kind and marks missing values', () => {
    expect(cellAt(table.columns[0].data, 0)).toEqual({ text: 'mid', missing: false })
    expect(cellAt(table.columns[0].data, 1).missing).toBe(true)
    expect(cellAt(table.columns[1].data, 1).missing).toBe(true)
    expect(cellAt(table.columns[2].data, 2).missing).toBe(true)
    expect(cellAt(table.columns[2].data, 0).text).toBe('true')
    expect(cellAt(table.columns[3].data, 1).missing).toBe(true)
  })
})

describe('formatNumber', () => {
  it('keeps integers, trims floats, uses exponents for extremes', () => {
    expect(formatNumber(42, true)).toBe('42')
    expect(formatNumber(0.123456789, false)).toBe('0.12346')
    expect(formatNumber(0.00001234, false)).toBe('1.234e-5')
    expect(formatNumber(0, false)).toBe('0')
  })
})

describe('sortOrder', () => {
  const names = (order: Int32Array) => Array.from(order, (i) => table.index[i])
  it('sorts the index', () => {
    expect(names(sortOrder(table, -1, false))).toEqual(['a', 'b', 'c', 'd'])
    expect(names(sortOrder(table, -1, true))).toEqual(['d', 'c', 'b', 'a'])
  })
  it('sorts categoricals by label, missing last both ways', () => {
    expect(names(sortOrder(table, 0, false))).toEqual(['d', 'c', 'b', 'a']) // alpha, mid, zeta, missing
    expect(names(sortOrder(table, 0, true))).toEqual(['b', 'c', 'd', 'a'])
  })
  it('sorts numbers with NaN last', () => {
    expect(names(sortOrder(table, 1, false))).toEqual(['b', 'c', 'd', 'a'])
    expect(names(sortOrder(table, 1, true))).toEqual(['d', 'c', 'b', 'a'])
  })
  it('sorts booleans and strings with missing last', () => {
    expect(names(sortOrder(table, 2, false))).toEqual(['a', 'c', 'd', 'b'])
    expect(names(sortOrder(table, 3, false))).toEqual(['d', 'b', 'c', 'a'])
  })
})
