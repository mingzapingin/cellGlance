// WebGL scatter plot of an embedding (deck.gl). Positions and colours are passed as binary attributes, so a million
// points never become a million JS objects. `order` (optional) is the draw order: later points are drawn on top.
import { Deck, OrthographicView, type OrthographicViewState } from '@deck.gl/core'
import { ScatterplotLayer } from '@deck.gl/layers'
import { useEffect, useMemo, useRef, useState } from 'react'

export interface ScatterProps {
  coords: Float32Array // x0, y0, x1, y1, ...
  colors: Uint8Array // r, g, b, a per point
  order: Int32Array | null
  /** true for image-like coordinates (y grows downwards), e.g. obsm['spatial'] */
  flipY: boolean
  onHover: (index: number | null, x: number, y: number) => void
  label: string
}

/** WebGL2 is what deck.gl 9 needs; some browsers turn it off (no GPU, blocklisted driver, privacy settings). */
function hasWebGL2(): boolean {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
}

function pointRadius(n: number): number {
  return n < 5_000 ? 4 : n < 50_000 ? 2 : n < 300_000 ? 1.4 : 1
}

/** View that fits all points in the canvas. */
function fitView(coords: Float32Array, width: number, height: number): OrthographicViewState {
  let x0 = Infinity
  let x1 = -Infinity
  let y0 = Infinity
  let y1 = -Infinity
  for (let i = 0; i < coords.length; i += 2) {
    const x = coords[i]
    const y = coords[i + 1]
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
  }
  if (x0 === Infinity) return { target: [0, 0, 0], zoom: 0 }
  const span = Math.max((x1 - x0) / width, (y1 - y0) / height) || 1
  return { target: [(x0 + x1) / 2, (y0 + y1) / 2, 0], zoom: Math.log2(0.9 / span) }
}

export default function ScatterPlot({ coords, colors, order, flipY, onHover, label }: ScatterProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const deckRef = useRef<Deck<OrthographicView> | null>(null)
  const hoverRef = useRef(onHover)
  const orderRef = useRef(order)
  const [glError, setGlError] = useState<string | null>(() =>
    hasWebGL2() ? null : 'This browser has WebGL 2 turned off or unavailable, which the plot needs.',
  )

  useEffect(() => {
    hoverRef.current = onHover
    orderRef.current = order
  })

  // positions and colours in draw order
  const { positions, fills } = useMemo(() => {
    if (!order) return { positions: coords, fills: colors }
    const n = order.length
    const p = new Float32Array(n * 2)
    const c = new Uint8Array(n * 4)
    for (let k = 0; k < n; k++) {
      const i = order[k]
      p[2 * k] = coords[2 * i]
      p[2 * k + 1] = coords[2 * i + 1]
      c.set(colors.subarray(4 * i, 4 * i + 4), 4 * k)
    }
    return { positions: p, fills: c }
  }, [coords, colors, order])

  // create the deck once per embedding / orientation; fit the view to the points
  useEffect(() => {
    const el = containerRef.current
    if (!el || glError) return
    const deck = new Deck<OrthographicView>({
      parent: el,
      width: '100%',
      height: '100%',
      views: new OrthographicView({ id: 'embedding', flipY, controller: true }),
      initialViewState: fitView(coords, el.clientWidth || 600, el.clientHeight || 500),
      controller: { doubleClickZoom: true, inertia: false },
      getCursor: ({ isDragging, isHovering }) =>
        isDragging ? 'grabbing' : isHovering ? 'crosshair' : 'grab',
      onHover: (info) => {
        const k = info.index
        const i = k >= 0 ? (orderRef.current ? orderRef.current[k] : k) : null
        hoverRef.current(i, info.x, info.y)
      },
      onError: (error) => setGlError(`The plot could not be drawn: ${error.message}`),
    })
    deckRef.current = deck
    return () => {
      deck.finalize()
      deckRef.current = null
    }
  }, [coords, flipY, glError])

  useEffect(() => {
    const n = positions.length / 2
    deckRef.current?.setProps({
      layers: [
        new ScatterplotLayer({
          id: 'cells',
          data: {
            length: n,
            attributes: {
              getPosition: { value: positions, size: 2 },
              getFillColor: { value: fills, size: 4, normalized: true },
            },
          },
          radiusUnits: 'pixels',
          getRadius: pointRadius(n),
          stroked: false,
          pickable: true,
          autoHighlight: true,
          highlightColor: [0, 0, 0, 160],
          updateTriggers: { getFillColor: fills, getPosition: positions },
        }),
      ],
    })
  }, [positions, fills])

  if (glError) {
    return (
      <p className="error" role="alert">
        {glError} Try another browser, or turn on hardware acceleration. The other tabs work without it.
      </p>
    )
  }
  return <div className="scatter" ref={containerRef} role="img" aria-label={label} />
}
