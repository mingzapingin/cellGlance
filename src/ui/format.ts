/** Decimal (SI) units, as file managers on macOS and most download pages show them. */
export function formatBytes(n: number): string {
  const units = ['B', 'kB', 'MB', 'GB', 'TB']
  let i = 0
  let v = n
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000
    i++
  }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}

export function formatCount(n: number): string {
  return n.toLocaleString('en-US')
}

/** The size this release promises to open (PLAN.md risk 1). Larger files get a warning, not a refusal. */
export const SUPPORTED_BYTES = 1024 ** 3 // ~1.07 GB: the tested 1.0 GB file (fixtures/real.csv) sits below it
