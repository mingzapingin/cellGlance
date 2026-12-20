// Short, numpy-style dtype strings from h5wasm metadata: "<f4", "<i8", "|u1", "bool", "S20", "str", "compound".
import type { Metadata } from 'h5wasm'

// HDF5 datatype classes (H5T_class_t)
export const H5T = {
  INTEGER: 0,
  FLOAT: 1,
  STRING: 3,
  COMPOUND: 6,
  REFERENCE: 7,
  ENUM: 8,
  VLEN: 9,
  ARRAY: 10,
} as const

/** h5py stores numpy bool as an enum {FALSE: 0, TRUE: 1}. */
export function isBoolEnum(meta: Metadata): boolean {
  const e = meta.enum_type
  if (!e || e.nmembers !== 2) return false
  const names = Object.keys(e.members)
    .map((k) => k.toUpperCase())
    .sort()
  return names[0] === 'FALSE' && names[1] === 'TRUE'
}

export function metaDtype(meta: Metadata): string {
  const order = meta.size === 1 ? '|' : meta.littleEndian ? '<' : '>'
  switch (meta.type) {
    case H5T.INTEGER:
      return `${order}${meta.signed ? 'i' : 'u'}${meta.size}`
    case H5T.FLOAT:
      return `${order}f${meta.size}`
    case H5T.STRING:
      return meta.vlen ? 'str' : `S${meta.size}`
    case H5T.ENUM:
      return isBoolEnum(meta) ? 'bool' : 'enum'
    case H5T.COMPOUND:
      return 'compound'
    case H5T.ARRAY:
      return meta.array_type ? `array<${metaDtype(meta.array_type)}>` : 'array'
    case H5T.REFERENCE:
      return 'reference'
    case H5T.VLEN:
      return 'vlen'
    default:
      return 'other'
  }
}
