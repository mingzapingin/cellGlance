import { describe, expect, it } from 'vitest'
import {
  legendOrder,
  SCANPY_20,
  OTHER,
  categoryColors,
  categoryPalette,
  continuousColors,
  hexToRgba,
  rampColor,
  scaleOf,
  SEQUENTIAL,
  valueOrder,
  ZERO,
} from './colors.ts'

describe('categoryPalette', () => {
  it("uses scanpy's default_20 in category order, as scanpy does", () => {
    const legend = categoryPalette(['a', 'b', 'c'], Int32Array.from([2, 2, 0, 1]), 'light')
    expect(legend.map((e) => e.color)).toEqual(['#1f77b4', '#ff7f0e', '#279e68'])
    expect(legend.map((e) => e.count)).toEqual([1, 1, 2])
    const twenty = Array.from({ length: 20 }, (_, i) => `c${i}`)
    const all = categoryPalette(
      twenty,
      Int32Array.from({ length: 20 }, (_, i) => i),
      'dark',
    )
    expect(all.map((e) => e.color)).toEqual(SCANPY_20)
    expect(all.some((e) => e.other)).toBe(false)
  })

  it('with more than 20 categories, keeps colours for the 20 largest (in category order) and folds the rest', () => {
    const cats = Array.from({ length: 23 }, (_, i) => `c${i}`)
    // c3..c22 have 2 cells each, c0, c1 and c2 one each
    const codes = Int32Array.from([0, 1, 2, ...Array.from({ length: 20 }, (_, i) => [i + 3, i + 3]).flat()])
    const legend = categoryPalette(cats, codes, 'light')
    expect(legend.filter((e) => e.other).map((e) => e.label)).toEqual(['c0', 'c1', 'c2'])
    expect(legend.filter((e) => !e.other).map((e) => e.color)).toEqual(SCANPY_20)
    expect(legend[0].color).toBe(OTHER.light)
  })

  it('lists the legend largest first, ties in category order', () => {
    const legend = categoryPalette(['a', 'b', 'c', 'd'], Int32Array.from([1, 3, 3, 3, 2, 0, 2]), 'light')
    expect(legendOrder(legend)).toEqual([3, 2, 0, 1])
  })

  it('prefers the colours stored in the file', () => {
    const legend = categoryPalette(['a', 'b'], Int32Array.from([0, 1]), 'dark', ['#112233', '#445566ff'])
    expect(legend.map((e) => e.color)).toEqual(['#112233', '#445566'])
  })
})

describe('categoryColors', () => {
  it('colours codes, greys missing, and fades non-highlighted categories', () => {
    const legend = categoryPalette(['a', 'b'], Int32Array.from([0, 1]), 'light')
    const rgba = categoryColors(Int32Array.from([0, -1, 1]), legend, 'light')
    expect(Array.from(rgba.slice(0, 4))).toEqual(hexToRgba(SCANPY_20[0]))
    expect(Array.from(rgba.slice(8, 12))).toEqual(hexToRgba(SCANPY_20[1]))
    const hl = categoryColors(Int32Array.from([0, 1]), legend, 'light', 1)
    expect(hl[3]).toBe(90) // faded alpha for the other category
    expect(hl[7]).toBe(255)
  })
})

describe('continuous', () => {
  it('scales from zero for expression and ignores NaN', () => {
    expect(scaleOf([2, NaN, 5], true)).toEqual({ min: 0, max: 5 })
    expect(scaleOf([2, NaN, 5], false)).toEqual({ min: 2, max: 5 })
    expect(scaleOf([NaN], false)).toEqual({ min: 0, max: 0 })
  })

  it('maps ends of the ramp, greys zeros, and draws high values last', () => {
    expect(rampColor(0, 'light')).toEqual(hexToRgba(SEQUENTIAL.light[0]))
    expect(rampColor(1, 'light')).toEqual(hexToRgba(SEQUENTIAL.light.at(-1)!))
    const rgba = continuousColors([0, 10, 5], { min: 0, max: 10 }, 'light', true)
    expect(Array.from(rgba.slice(0, 4))).toEqual(hexToRgba(ZERO.light))
    expect(Array.from(rgba.slice(4, 8))).toEqual(hexToRgba(SEQUENTIAL.light.at(-1)!))
    expect(Array.from(valueOrder([3, NaN, 1, 2]))).toEqual([1, 2, 3, 0])
  })
})

describe('sequential ramp', () => {
  it('starts clear of the zero grey in both modes', () => {
    expect(SEQUENTIAL.light[0]).toBe('#84b9f3')
    expect(SEQUENTIAL.dark[0]).toBe('#1757ac')
    expect(SEQUENTIAL.dark.at(-1)).toBe('#cce3fd')
  })
})
