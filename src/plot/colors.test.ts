import { describe, expect, it } from 'vitest'
import {
  CATEGORICAL,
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
  it('uses slots in category order for up to 8 categories', () => {
    const legend = categoryPalette(['a', 'b', 'c'], Int32Array.from([2, 2, 0, 1]), 'light')
    expect(legend.map((e) => e.color)).toEqual(CATEGORICAL.light.slice(0, 3))
    expect(legend.map((e) => e.count)).toEqual([1, 1, 2])
  })

  it('with more than 8 categories, keeps slots for the 7 largest (in category order) and folds the rest', () => {
    const cats = Array.from({ length: 10 }, (_, i) => `c${i}`)
    // c9 is largest; c0, c1 and c2 are the smallest
    const codes = Int32Array.from([9, 9, 9, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 0, 1, 2])
    const legend = categoryPalette(cats, codes, 'light')
    expect(legend.filter((e) => e.other).map((e) => e.label)).toEqual(['c0', 'c1', 'c2'])
    expect(legend.filter((e) => !e.other).map((e) => e.color)).toEqual(CATEGORICAL.light.slice(0, 7))
    expect(legend[0].color).toBe(OTHER.light)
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
    expect(Array.from(rgba.slice(0, 4))).toEqual(hexToRgba(CATEGORICAL.light[0]))
    expect(Array.from(rgba.slice(8, 12))).toEqual(hexToRgba(CATEGORICAL.light[1]))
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
