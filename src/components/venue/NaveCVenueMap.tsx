import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Crosshair, Layers, Maximize2, Minus, Plus, RotateCw, Search } from 'lucide-react'
import type { Position, Zone } from '@/data/types'
import type { MapMode, VenueMapType, ZoneInfo } from './VenueMap'
import { DOOR_KIND_LABEL, SPOTS, type Door, type NamedStyle, type Rect } from '@/data/venue'
import {
  NC_AISLE_BADGE_X, NC_AISLE_COUNT, NC_AREAS, NC_COL_COUNT, NC_DOORS, NC_FRONT_AISLE, NC_NAMED_SECTIONS,
  NC_OVF_AC_SECTIONS, NC_OVF_AISLE_COUNT, NC_OVF_COLS, NC_OVF_PLAN, NC_OVF_SECTION_COUNT, NC_PLAN, NC_SECTION_COUNT, NC_SKIP_SECTIONS,
  isNcOverflowRef, isNcOverflowZone, ncAisleCenterY, ncAisleRect, ncColCenterX, ncOvfAisleCenterY, ncOvfAisleRect,
  ncOvfColCenterX, ncOvfSectionRect, ncOvfSpotPoint, ncRefRect, ncSectionRect, ncSpotPoint, ncZoneNote, ncZoneRef,
} from '@/data/venueNaveC'
import { cn } from '@/lib/utils'

interface Props {
  zones: Zone[]
  mode?: MapMode
  mapType?: VenueMapType
  onMapTypeChange?: (mapType: VenueMapType) => void
  lockMapType?: boolean
  highlightZoneId?: string
  selectedZoneId?: string
  info?: Record<string, ZoneInfo>
  onSelect?: (zoneId: string) => void
  className?: string
  compact?: boolean
  hideLegend?: boolean
  pinLabel?: string
  positions?: Position[]
  occupants?: Record<string, string>
  highlightPositionId?: string
  onSelectSpot?: (zoneId: string, positionId: string) => void
  uncovered?: Record<string, string>
}

type Orient = 'landscape' | 'portrait'

function project(o: Orient, viewW: number) {
  const rect = (r: Rect): Rect => (o === 'landscape' ? r : { x: r.y, y: viewW - r.x - r.w, w: r.h, h: r.w })
  const pt = (x: number, y: number) => (o === 'landscape' ? { x, y } : { x: y, y: viewW - x })
  return { rect, pt }
}

const NAMED_STYLE_COLORS: Record<NamedStyle, { fill: string; edge: string }> = {
  named: { fill: '#2558D4', edge: '#183C9E' },
  lady: { fill: '#D9436D', edge: '#9F1E46' },
  protocol: { fill: '#2558D4', edge: '#183C9E' },
  contemporaries: { fill: '#3E424A', edge: '#181A1F' },
  international: { fill: '#2558D4', edge: '#183C9E' },
}

const DOOR_COLOR: Record<Door['kind'], string> = {
  aisle: '#2EA053',
  closed: '#F28C1B',
  twoway: '#D8263A',
  workers: '#0F6B58',
  access: '#7C3AED',
}

function tone(c = 0) {
  if (c >= 95) return { solid: '#2F7D57', label: 'Fully staffed' }
  if (c >= 85) return { solid: '#C59E4F', label: 'Nearly staffed' }
  return { solid: '#93304E', label: 'Needs ushers' }
}

type View = { k: number; x: number; y: number }
const MAX_K = 5

function usePanZoom(box: React.RefObject<HTMLDivElement | null>) {
  const [view, setView] = useState<View>({ k: 1, x: 0, y: 0 })
  const viewRef = useRef(view)
  viewRef.current = view
  const moved = useRef(false)

  const clamp = useCallback((v: View): View => {
    const el = box.current
    if (!el) return v
    const w = el.clientWidth
    const h = el.clientHeight
    const k = Math.min(MAX_K, Math.max(1, v.k))
    return { k, x: Math.min(0, Math.max(w - w * k, v.x)), y: Math.min(0, Math.max(h - h * k, v.y)) }
  }, [box])

  const zoomAt = useCallback((k: number, cx: number, cy: number) => {
    const v = viewRef.current
    const nk = Math.min(MAX_K, Math.max(1, k))
    setView(clamp({ k: nk, x: cx - ((cx - v.x) * nk) / v.k, y: cy - ((cy - v.y) * nk) / v.k }))
  }, [clamp])

  useEffect(() => {
    const el = box.current
    if (!el) return
    const pts = new Map<number, { x: number; y: number }>()
    let start: { v: View; d: number; cx: number; cy: number; x: number; y: number } | null = null
    let lastTap = 0
    const local = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const begin = () => {
      const p = [...pts.values()]
      const cx = p.reduce((s, q) => s + q.x, 0) / p.length
      const cy = p.reduce((s, q) => s + q.y, 0) / p.length
      const d = p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0
      start = { v: viewRef.current, d, cx, cy, x: cx, y: cy }
    }
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      if (pts.size === 0) moved.current = false
      pts.set(e.pointerId, local(e))
      begin()
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
      window.addEventListener('pointercancel', cancel)
    }
    const move = (e: PointerEvent) => {
      if (!pts.has(e.pointerId) || !start) return
      pts.set(e.pointerId, local(e))
      const p = [...pts.values()]
      const cx = p.reduce((s, q) => s + q.x, 0) / p.length
      const cy = p.reduce((s, q) => s + q.y, 0) / p.length
      if (Math.hypot(cx - start.x, cy - start.y) > 6 || p.length > 1) moved.current = true
      if (p.length > 1 && start.d > 0) {
        const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)
        const k = Math.min(MAX_K, Math.max(1, (start.v.k * d) / start.d))
        setView(clamp({ k, x: cx - ((start.cx - start.v.x) * k) / start.v.k, y: cy - ((start.cy - start.v.y) * k) / start.v.k }))
      } else if (start.v.k > 1) {
        setView(clamp({ k: start.v.k, x: start.v.x + cx - start.cx, y: start.v.y + cy - start.cy }))
      }
    }
    const end = (e: PointerEvent) => {
      pts.delete(e.pointerId)
      if (pts.size) begin()
      else {
        start = null
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        window.removeEventListener('pointercancel', cancel)
      }
    }
    const up = (e: PointerEvent) => {
      const wasTap = !moved.current && pts.size === 1
      const at = local(e)
      end(e)
      if (wasTap && e.pointerType !== 'mouse') {
        const now = Date.now()
        if (now - lastTap < 300) {
          const v = viewRef.current
          zoomAt(v.k >= 3 ? 1 : v.k * 2, at.x, at.y)
          lastTap = 0
        } else lastTap = now
      }
    }
    const cancel = (e: PointerEvent) => end(e)
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      zoomAt(viewRef.current.k * Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top)
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('wheel', wheel)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
    }
  }, [box, clamp, zoomAt])

  return { view, setView, clamp, zoomAt, moved }
}

export function NaveCVenueMap({
  zones, mode = 'plain', mapType: mapTypeProp, onMapTypeChange, lockMapType,
  highlightZoneId, selectedZoneId, info = {}, onSelect, className, compact, hideLegend,
  pinLabel = 'You', positions, occupants, highlightPositionId, onSelectSpot, uncovered,
}: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [manualOrient, setManualOrient] = useState<Orient | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [hoverSpot, setHoverSpot] = useState<string | null>(null)
  const [find, setFind] = useState('')
  const { view, setView, clamp, zoomAt, moved } = usePanZoom(box)

  const { byRef, unplaced } = useMemo(() => {
    const byRef = new Map<string, Zone>()
    const unplaced: Zone[] = []
    for (const z of [...zones].sort((a, b) => a.order - b.order)) {
      const ref = ncZoneRef(z)
      if (ref && !byRef.has(ref)) byRef.set(ref, z)
      else unplaced.push(z)
    }
    return { byRef, unplaced }
  }, [zones])
  const refOf = useMemo(() => new Map([...byRef.entries()].map(([r, z]) => [z.id, r])), [byRef])

  const focusId = highlightZoneId ?? selectedZoneId
  const focusZone = useMemo(() => (focusId ? zones.find((z) => z.id === focusId) : undefined), [focusId, zones])
  const detectedMapType = useMemo<VenueMapType | undefined>(() => {
    if (mapTypeProp) return mapTypeProp
    if (focusZone && isNcOverflowZone(focusZone)) return 'overflow'
    if (focusZone) return 'main'
    return undefined
  }, [mapTypeProp, focusZone])

  const [internalMapType, setInternalMapType] = useState<VenueMapType>(() => detectedMapType ?? 'main')
  useEffect(() => {
    if (detectedMapType) setInternalMapType(detectedMapType)
  }, [detectedMapType])

  const activeMap: VenueMapType = lockMapType && mapTypeProp ? mapTypeProp : internalMapType
  const isOverflow = activeMap === 'overflow'

  const switchMap = (next: VenueMapType) => {
    setInternalMapType(next)
    setManualOrient(null)
    setHover(null)
    setHoverSpot(null)
    onMapTypeChange?.(next)
  }

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    setWidth(el.clientWidth)
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const orient: Orient = manualOrient ?? (width && width < 640 ? 'portrait' : 'landscape')
  const baseView = isOverflow ? NC_OVF_PLAN.view : NC_PLAN.view
  const P = useMemo(() => project(orient, baseView.w), [orient, baseView.w])
  const vb = P.rect(baseView)
  useEffect(() => setView({ k: 1, x: 0, y: 0 }), [orient, isOverflow, setView])

  const spots = useMemo(() => {
    const posByZoneSpot = new Map<string, Position>()
    const listByZone = new Map<string, Position[]>()
    const unspottedByZone = new Map<string, Position[]>()
    for (const p of positions ?? []) {
      const arr = listByZone.get(p.zoneId) ?? []
      arr.push(p)
      listByZone.set(p.zoneId, arr)
      const spotKey = p.spot ?? SPOTS.find((s) => s.name.toLowerCase() === p.name.trim().toLowerCase())?.key
      if (spotKey) posByZoneSpot.set(`${p.zoneId}_${spotKey}`, p)
      else {
        const uArr = unspottedByZone.get(p.zoneId) ?? []
        uArr.push(p)
        unspottedByZone.set(p.zoneId, uArr)
      }
    }
    const out: {
      key: string
      positionId?: string
      fallbackPositionId?: string
      zoneId?: string
      zoneName: string
      name: string
      x: number
      y: number
    }[] = []
    if (isOverflow) {
      for (let n = 1; n <= NC_OVF_SECTION_COUNT; n++) {
        if (NC_OVF_AC_SECTIONS.has(n)) continue
        const ref = `O${n}`
        const z = byRef.get(ref)
        const zoneName = z?.name ?? `Section O${n}`
        const zPositions = z ? (listByZone.get(z.id) ?? []) : []
        const zUnspotted = z ? (unspottedByZone.get(z.id) ?? []) : []
        const fallback = zPositions[0]
        SPOTS.forEach((sp, idx) => {
          const p = z ? (posByZoneSpot.get(`${z.id}_${sp.key}`) ?? zUnspotted[idx]) : undefined
          out.push({
            key: `${ref}_${sp.key}`,
            positionId: p?.id,
            fallbackPositionId: fallback?.id,
            zoneId: z?.id,
            zoneName,
            name: sp.name,
            ...ncOvfSpotPoint(n, sp.key),
          })
        })
      }
      return out
    }
    for (let n = 1; n <= NC_SECTION_COUNT; n++) {
      if (NC_SKIP_SECTIONS.has(n)) continue
      const ref = `S${n}`
      const z = byRef.get(ref)
      const zoneName = z?.name ?? `Section ${n}`
      const zPositions = z ? (listByZone.get(z.id) ?? []) : []
      const zUnspotted = z ? (unspottedByZone.get(z.id) ?? []) : []
      const fallback = zPositions[0]
      SPOTS.forEach((sp, idx) => {
        const p = z ? (posByZoneSpot.get(`${z.id}_${sp.key}`) ?? zUnspotted[idx]) : undefined
        out.push({
          key: `${ref}_${sp.key}`,
          positionId: p?.id,
          fallbackPositionId: fallback?.id,
          zoneId: z?.id,
          zoneName,
          name: sp.name,
          ...ncSpotPoint(n, sp.key),
        })
      })
    }
    return out
  }, [positions, byRef, isOverflow])

  const mySpot = highlightPositionId ? spots.find((s) => s.positionId === highlightPositionId) : undefined
  const interactive = !!onSelect
  const zoneFor = (ref: string) => byRef.get(ref)
  const isFocus = (ref: string) => !!focusId && refOf.get(focusId) === ref
  const coverageOf = (ref: string) => {
    const z = zoneFor(ref)
    return z ? info[z.id]?.coverage ?? 0 : 0
  }

  const zoomToRef = useCallback((ref: string, k = 2.6) => {
    const r = ncRefRect(ref)
    const el = box.current
    if (!r || !el) return
    const s = P.rect(r)
    const scale = el.clientWidth / vb.w
    const cx = (s.x + s.w / 2 - vb.x) * scale
    const cy = (s.y + s.h / 2 - vb.y) * scale
    setView(clamp({ k, x: el.clientWidth / 2 - cx * k, y: el.clientHeight / 2 - cy * k }))
  }, [P, vb.w, vb.x, vb.y, clamp, setView])

  const zoomToPoint = useCallback((x: number, y: number, k = 3) => {
    const el = box.current
    if (!el) return
    const s = P.pt(x, y)
    const scale = el.clientWidth / vb.w
    setView(clamp({ k, x: el.clientWidth / 2 - (s.x - vb.x) * scale * k, y: el.clientHeight / 2 - (s.y - vb.y) * scale * k }))
  }, [P, vb.w, vb.x, vb.y, clamp, setView])

  const select = (ref: string) => {
    if (moved.current) return
    const z = zoneFor(ref)
    if (z) onSelect?.(z.id)
  }

  const goFind = () => {
    const raw = find.trim()
    if (!raw) return
    const q = raw.toUpperCase().replace(/^SECTION\s*/, '').replace(/^SEC\.?\s*/, '').replace(/^DOOR\s*/, '')
    let ref: string | undefined
    if (/^O\d{1,2}$/.test(q) && +q.slice(1) >= 1 && +q.slice(1) <= NC_OVF_SECTION_COUNT) ref = q
    else if (/^O-?AISLE\s*([1-7])$/.test(q)) ref = `OA${q.slice(-1)}`
    else if (/^S?\d{1,2}$/.test(q)) {
      const n = +q.replace(/^S/, '')
      if (n >= 1 && n <= NC_SECTION_COUNT) ref = `S${n}`
    } else if (/^AISLE\s*([1-4])$/.test(q)) ref = `A${q.slice(-1)}`
    else ref = ncZoneRef({ name: raw })
    if (!ref) return
    if (isNcOverflowRef(ref) && !isOverflow && !lockMapType) switchMap('overflow')
    else if (!isNcOverflowRef(ref) && isOverflow && !lockMapType) switchMap('main')
    setTimeout(() => zoomToRef(ref!), 30)
    const z = zoneFor(ref)
    if (z) onSelect?.(z.id)
    setFind('')
  }

  const hit = (ref: string, label: string) => {
    const z = zoneFor(ref)
    if (!z || !interactive) return { onMouseEnter: () => setHover(ref), onMouseLeave: () => setHover((h) => (h === ref ? null : h)) }
    const zi = info[z.id]
    return {
      role: 'button',
      tabIndex: 0,
      'aria-label': `${label}${zi?.assigned != null ? `, ${zi.assigned} of ${zi.required ?? 0} ushers` : ''}`,
      'aria-pressed': isFocus(ref),
      onClick: () => select(ref),
      onKeyDown: (e: React.KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect?.(z.id)),
      onMouseEnter: () => setHover(ref),
      onMouseLeave: () => setHover((h) => (h === ref ? null : h)),
      onFocus: () => setHover(ref),
      onBlur: () => setHover(null),
      className: 'cursor-pointer outline-none focus-visible:[&>*:first-child]:stroke-[#111827]',
    }
  }

  const R = (r: Rect, props: React.SVGProps<SVGRectElement>) => {
    const s = P.rect(r)
    return <rect x={s.x} y={s.y} width={s.w} height={s.h} {...props} />
  }

  const Txt = ({ x, y, dy = 0, children, size = 14, weight = 700, fill = '#0F1B33', land = 0, port = 0, spacing }: {
    x: number; y: number; dy?: number; children: React.ReactNode; size?: number; weight?: number; fill?: string; land?: number; port?: number; spacing?: number
  }) => {
    const q = P.pt(x, y)
    const p = { x: q.x, y: q.y + dy }
    const rot = orient === 'landscape' ? land : port
    return (
      <text x={p.x} y={p.y} transform={rot ? `rotate(${rot} ${p.x} ${p.y})` : undefined} textAnchor="middle" dominantBaseline="central" fontSize={size} fontWeight={weight} fill={fill} letterSpacing={spacing} pointerEvents="none">
        {children}
      </text>
    )
  }

  const hoveredSpot = hoverSpot ? spots.find((s) => s.key === hoverSpot) : undefined
  const activeRef = hover ?? (focusId ? refOf.get(focusId) : undefined)
  const activeZone = activeRef ? zoneFor(activeRef) : undefined
  const highlightRef = highlightZoneId ? refOf.get(highlightZoneId) : undefined
  const showSwitcher = !lockMapType && mode !== 'locate'

  return (
    <div className={cn('relative', className)}>
      {showSwitcher && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div role="tablist" aria-label="Switch venue map" className="inline-flex rounded-xl bg-ink-900/[.05] p-1 ring-1 ring-line">
            {([
              { key: 'main', label: 'Main Tent (Nave C)', sub: 'Sections 1–30' },
              { key: 'overflow', label: 'Overflow (Nave A+B)', sub: 'O1–O56' },
            ] as const).map((tab) => {
              const on = activeMap === tab.key
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => switchMap(tab.key)}
                  className={cn(
                    'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all sm:text-[13px]',
                    on ? 'bg-ink-950 text-white shadow-soft' : 'text-ink-600 hover:text-ink-900',
                  )}
                >
                  <Layers className={cn('h-3.5 w-3.5 shrink-0', on ? 'text-gold-300' : 'text-ink-400')} />
                  <span>{tab.label}</span>
                  <span className={cn('hidden text-[11px] font-normal sm:inline', on ? 'text-white/70' : 'text-ink-400')}>· {tab.sub}</span>
                </button>
              )
            })}
          </div>
          {!compact && (
            <span className="text-xs text-ink-500">
              {isOverflow ? 'Overflow (Nave A + B) · Sections O1–O56 & O-Aisles 1–7' : 'Main Tent (Nave C) · Sections 1–30, FOXTROT–ALPHA & Aisles 1–4'}
            </span>
          )}
        </div>
      )}

      <div
        ref={box}
        className={cn('relative overflow-hidden rounded-2xl ring-1 ring-line', isOverflow ? 'bg-[#E9F2E5]' : 'bg-[#F4F6FA]')}
        style={{ touchAction: view.k > 1 ? 'none' : 'pan-y', aspectRatio: `${vb.w} / ${vb.h}` }}
      >
        <div style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, transformOrigin: '0 0', transition: 'transform 60ms linear' }} className={cn('h-full w-full', view.k > 1 && 'cursor-grab active:cursor-grabbing')}>
          <svg
            viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
            className="block h-full w-full select-none"
            role="group"
            aria-label={isOverflow ? 'Overflow floor plan: 56 sections O1 to O56 and O-Aisles 1 to 6' : 'Main Tent (Nave C) floor plan: 33 sections, ECHO to ALPHA, aisles 1 to 4 and altar'}
            style={{ fontFamily: 'Manrope, ui-sans-serif, system-ui, sans-serif' }}
          >
            <defs>
              <pattern id="grm-nc-seats" width="11.5" height="6.8" patternUnits="userSpaceOnUse" patternTransform={orient === 'portrait' ? 'rotate(90)' : undefined}>
                <path d="M11 0V6.8M0 6.3H11.5" stroke="#FFFFFF" strokeOpacity=".55" strokeWidth="1" />
              </pattern>
            </defs>

            {isOverflow ? (
              <>
                {R(NC_OVF_PLAN.ground, { fill: '#EAF3E6', stroke: '#4A7C44', strokeWidth: 2, strokeDasharray: '8 6', rx: 6, pointerEvents: 'none' })}
                <Txt x={220} y={885} size={13} weight={800} fill="#2E6B34" port={-90} land={0}>OVERFLOW · Nave A + Nave B · open ground</Txt>

                {/* O-Aisles 1–7 */}
                {Array.from({ length: NC_OVF_AISLE_COUNT }, (_, i) => i + 1).map((a) => {
                  const ref = `OA${a}`
                  const r = ncOvfAisleRect(a)
                  const focus = isFocus(ref)
                  const cy = ncOvfAisleCenterY(a)
                  return (
                    <g key={ref} {...hit(ref, `O-Aisle ${a}`)}>
                      {R(r, { fill: focus || hover === ref ? '#C4DFBF' : '#D9EAD3', stroke: focus || hover === ref ? '#111827' : 'none', strokeWidth: 2 })}
                      {Array.from({ length: NC_OVF_COLS }, (_, col) => (
                        <Txt key={col} x={ncOvfColCenterX(col)} y={cy} size={10} weight={700} fill="#386641" port={-90}>O-AISLE {a}</Txt>
                      ))}
                    </g>
                  )
                })}

                {/* O1–O56 sections (O9 and O25 are AC outdoor units) */}
                {Array.from({ length: NC_OVF_SECTION_COUNT }, (_, i) => i + 1).map((n) => {
                  const ref = `O${n}`
                  const r = ncOvfSectionRect(n)
                  const cx = r.x + r.w / 2
                  const cy = r.y + r.h / 2
                  if (NC_OVF_AC_SECTIONS.has(n)) {
                    return (
                      <g key={ref} pointerEvents="none">
                        {R(r, { fill: '#E5E7EB', stroke: '#9CA3AF', strokeWidth: 1.5, strokeDasharray: '5 4', rx: 2 })}
                        <Txt x={r.x + 16} y={r.y + 12} size={10} weight={700} fill="#4B5563" port={-90} land={0}>O{n}</Txt>
                        <Txt x={cx} y={cy - 6} size={16} weight={800} fill="#6B7280" port={-90} land={0}>AC</Txt>
                        <Txt x={cx} y={cy + 12} size={9.5} weight={600} fill="#6B7280" port={-90} land={0}>outdoor unit</Txt>
                      </g>
                    )
                  }
                  const focus = isFocus(ref)
                  const muted = mode === 'locate' && !!highlightRef && highlightRef !== ref
                  const edgeOn = focus || hover === ref
                  const badge = muted ? '#9CA3AF' : mode === 'coverage' ? tone(coverageOf(ref)).solid : '#0F1B33'
                  return (
                    <g key={ref} {...hit(ref, `Section O${n}`)} opacity={muted ? 0.5 : 1}>
                      {R(r, { fill: muted ? '#D1D5DB' : '#D97B24', stroke: edgeOn ? '#111827' : muted ? '#9CA3AF' : '#A85510', strokeWidth: edgeOn ? 3.5 : 1.5, rx: 2 })}
                      {R({ x: r.x + 2, y: r.y + 2, w: r.w - 4, h: r.h - 4 }, { fill: 'url(#grm-nc-seats)', pointerEvents: 'none' })}
                      {(() => {
                        const p = P.pt(cx, cy)
                        return <circle cx={p.x} cy={p.y} r={16.5} fill={badge} stroke="#FFFFFF" strokeWidth={1.6} pointerEvents="none" />
                      })()}
                      <Txt x={cx} y={cy} size={13.5} weight={800} fill="#FFFFFF">O{n}</Txt>
                    </g>
                  )
                })}

                {/* Hanging LED screen & Line Arrays */}
                <g pointerEvents="none">
                  {R({ x: 1290, y: 175, w: 22, h: 32 }, { fill: '#0F1B33', rx: 2 })}
                  <Txt x={1301} y={191} size={10.5} weight={800} fill="#FFFFFF">LA</Txt>
                  <Txt x={1344} y={191} size={10.5} weight={600} fill="#374151">line array</Txt>

                  {R(NC_OVF_PLAN.screen, { fill: '#0F1B33', stroke: '#17A2B8', strokeWidth: 2, rx: 2 })}
                  <Txt x={1303} y={425} size={11.5} weight={800} fill="#7DE2F0" land={-90} port={0}>HANGING LED SCREEN</Txt>

                  {R({ x: 1290, y: 645, w: 22, h: 32 }, { fill: '#0F1B33', rx: 2 })}
                  <Txt x={1301} y={661} size={10.5} weight={800} fill="#FFFFFF">LA</Txt>
                  <Txt x={1344} y={661} size={10.5} weight={600} fill="#374151">line array</Txt>
                </g>
              </>
            ) : (
              <>
                {/* Main Tent (Nave C) building & seating pad */}
                {R(NC_PLAN.building, { fill: '#FFFFFF', stroke: '#111318', strokeWidth: 5 })}
                {R(NC_PLAN.seating, { fill: '#E3E8F2', rx: 8 })}

                {/* Front aisle */}
                {(() => {
                  const ref = 'front'
                  const focus = isFocus(ref)
                  return (
                    <g {...hit(ref, 'Front Aisle')}>
                      {R(NC_FRONT_AISLE, { fill: '#C5D3F0', stroke: focus || hover === ref ? '#111827' : 'none', strokeWidth: 2 })}
                      <Txt x={NC_FRONT_AISLE.x + NC_FRONT_AISLE.w / 2} y={NC_FRONT_AISLE.y + NC_FRONT_AISLE.h / 2} size={11} weight={800} fill="#2B4AA6" land={-90} port={0}>FRONT AISLE</Txt>
                    </g>
                  )
                })()}

                {/* Aisles 1–4 */}
                {Array.from({ length: NC_AISLE_COUNT }, (_, i) => i + 1).map((n) => {
                  const ref = `A${n}`
                  const r = ncAisleRect(n)
                  const focus = isFocus(ref)
                  const badge = mode === 'coverage' ? tone(coverageOf(ref)).solid : '#0B0D12'
                  const cy = ncAisleCenterY(n)
                  const bp = P.pt(NC_AISLE_BADGE_X, cy)
                  return (
                    <g key={ref} {...hit(ref, `Aisle ${n}`)}>
                      {R(r, { fill: '#C5D3F0', stroke: focus || hover === ref ? '#111827' : 'none', strokeWidth: 2.5 })}
                      {Array.from({ length: NC_COL_COUNT }, (_, col) => (
                        <Txt key={col} x={ncColCenterX(col)} y={cy} size={10.5} weight={700} fill="#2B4AA6" port={-90}>AISLE {n}</Txt>
                      ))}
                      <circle cx={bp.x} cy={bp.y} r={11.5} fill={badge} stroke="#FFFFFF" strokeWidth={2} />
                      <Txt x={NC_AISLE_BADGE_X} y={cy} size={12} weight={800} fill="#FFFFFF">{n}</Txt>
                    </g>
                  )
                })}

                {/* Sections 1–30 (13 is Media/Technical) */}
                {Array.from({ length: NC_SECTION_COUNT }, (_, i) => i + 1).map((n) => {
                  if (NC_SKIP_SECTIONS.has(n)) return null
                  const ref = `S${n}`
                  const r = ncSectionRect(n)
                  const focus = isFocus(ref)
                  const muted = mode === 'locate' && !!highlightRef && highlightRef !== ref
                  const edgeOn = focus || hover === ref
                  const badge = muted ? '#9CA3AF' : mode === 'coverage' ? tone(coverageOf(ref)).solid : '#0B0D12'
                  const cx = r.x + r.w / 2
                  const cy = r.y + r.h / 2
                  return (
                    <g key={ref} {...hit(ref, `Section ${n}`)} opacity={muted ? 0.5 : 1}>
                      {R(r, { fill: muted ? '#D1D5DB' : '#2558D4', stroke: edgeOn ? '#111827' : muted ? '#9CA3AF' : '#183C9E', strokeWidth: edgeOn ? 3.5 : 1.5, rx: 2 })}
                      {R({ x: r.x + 2, y: r.y + 2, w: r.w - 4, h: r.h - 4 }, { fill: 'url(#grm-nc-seats)', pointerEvents: 'none' })}
                      {(() => {
                        const p = P.pt(cx, cy)
                        return <circle cx={p.x} cy={p.y} r={16} fill={badge} stroke="#FFFFFF" strokeWidth={1.6} pointerEvents="none" />
                      })()}
                      <Txt x={cx} y={cy} size={15.5} weight={800} fill="#FFFFFF">{n}</Txt>
                    </g>
                  )
                })}

                {/* Named front sections ECHO..ALPHA */}
                {NC_NAMED_SECTIONS.map((ns) => {
                  const r = ns.rect
                  const col = NAMED_STYLE_COLORS[ns.style]
                  const focus = isFocus(ns.ref)
                  const muted = mode === 'locate' && !!highlightRef && highlightRef !== ns.ref
                  const edgeOn = focus || hover === ns.ref
                  const tagFill = muted ? '#9CA3AF' : mode === 'coverage' ? tone(coverageOf(ns.ref)).solid : '#0B0D12'
                  const seatRect: Rect = { x: r.x, y: r.y, w: 36, h: r.h }
                  const tagRect: Rect = { x: r.x + 38, y: r.y + 4, w: 15, h: r.h - 8 }
                  const cy = r.y + r.h / 2
                  return (
                    <g key={ns.ref} {...hit(ns.ref, `${ns.name} Section`)} opacity={muted ? 0.5 : 1}>
                      {R(seatRect, { fill: muted ? '#D1D5DB' : col.fill, stroke: edgeOn ? '#111827' : muted ? '#9CA3AF' : col.edge, strokeWidth: edgeOn ? 3 : 1.5, rx: 2 })}
                      {R({ x: seatRect.x + 1.5, y: seatRect.y + 1.5, w: seatRect.w - 3, h: seatRect.h - 3 }, { fill: 'url(#grm-nc-seats)', pointerEvents: 'none' })}
                      {ns.ref === 'DELTA' && R({ x: seatRect.x + seatRect.w - 9, y: r.y + 1.5, w: 8, h: r.h - 3 }, { fill: '#67E8F9', pointerEvents: 'none' })}
                      {ns.ref === 'BRAVO' && R({ x: seatRect.x + seatRect.w - 9, y: r.y + 1.5, w: 8, h: r.h - 3 }, { fill: '#93C5FD', pointerEvents: 'none' })}
                      {R(tagRect, { fill: tagFill, stroke: '#FFFFFF', strokeWidth: 1, rx: 3 })}
                      <Txt x={tagRect.x + tagRect.w / 2} y={cy} size={8.5} weight={800} fill="#FFFFFF" land={-90} port={0}>{ns.ref}</Txt>
                    </g>
                  )
                })}

                {/* In-hall Media & Technical desks */}
                {NC_AREAS.filter((a) => ['media1', 'techdesk', 'media2'].includes(a.ref)).map((a) => {
                  const r = a.rect
                  const focus = isFocus(a.ref)
                  const isTech = a.ref === 'techdesk'
                  const isCam = a.ref === 'media2'
                  const cx = r.x + r.w / 2
                  const cy = r.y + r.h / 2
                  return (
                    <g key={a.ref} {...hit(a.ref, a.name)}>
                      {R(r, { fill: isTech ? '#FFFFFF' : '#FFF3E2', stroke: focus || hover === a.ref ? '#111827' : isTech ? '#111318' : '#E89B3C', strokeWidth: 2, rx: 2 })}
                      {a.ref === 'media1' && (
                        <Txt x={r.x + 12} y={r.y + 11} size={10} weight={700} fill="#374151" port={-90} land={0}>13</Txt>
                      )}
                      {isTech ? (
                        <Txt x={cx} y={cy} size={10} weight={800} fill="#111318" port={-90} land={0}>TECHNICAL</Txt>
                      ) : (
                        <>
                          <Txt x={cx} y={cy - 7} size={isCam ? 15 : 12} weight={800} fill="#E8831A" port={-90} land={0}>MEDIA</Txt>
                          <Txt x={cx} y={cy + 9} size={isCam ? 10 : 8} weight={500} fill="#4B5263" port={-90} land={0}>{isCam ? 'camera' : 'videography'}</Txt>
                        </>
                      )}
                    </g>
                  )
                })}

                {/* Stage-side areas */}
                {NC_AREAS.filter((a) => ['tech', 'altar', 'screen', 'walkway', 'apostle'].includes(a.ref)).map((a) => {
                  const r = a.rect
                  const focus = isFocus(a.ref)
                  const cov = mode === 'coverage' && zoneFor(a.ref) ? tone(coverageOf(a.ref)).solid : undefined
                  const cx = r.x + r.w / 2
                  const cy = r.y + r.h / 2
                  return (
                    <g key={a.ref} {...hit(a.ref, a.name)}>
                      {a.ref === 'altar' && (
                        <>
                          {R(r, { fill: '#FDECC8', stroke: focus || hover === a.ref ? '#111827' : '#E89B3C', strokeWidth: 2.5, rx: 6 })}
                          <Txt x={cx} y={cy} dy={-44} size={12.5} weight={600} fill="#8A4208">Pulpit and</Txt>
                          <Txt x={cx} y={cy} dy={-27} size={12.5} weight={600} fill="#8A4208">platform</Txt>
                          <Txt x={cx} y={cy} dy={2} size={25} weight={800} fill="#8A4208">ALTAR</Txt>
                          <Txt x={cx} y={cy} dy={31} size={12.5} weight={700} fill="#8A4208">30 m wide</Txt>
                        </>
                      )}
                      {a.ref === 'tech' && (
                        <>
                          {R(r, { fill: '#FFFFFF', stroke: focus || hover === a.ref ? '#111827' : '#111318', strokeWidth: 2.2, rx: 4 })}
                          <Txt x={cx} y={cy - 7} size={12} weight={800} fill="#111318" port={-90} land={0}>TECHNICAL</Txt>
                          <Txt x={cx} y={cy + 9} size={10.5} weight={500} fill="#4B5263" port={-90} land={0}>space</Txt>
                        </>
                      )}
                      {a.ref === 'screen' && R(r, { fill: '#17A2B8', stroke: '#0F1B33', strokeWidth: 1.2, rx: 2 })}
                      {a.ref === 'walkway' && (
                        <>
                          {R(r, { fill: '#EFE6FF', stroke: focus || hover === a.ref ? '#111827' : '#7C3AED', strokeWidth: 2, rx: 4 })}
                          <Txt x={cx} y={cy - 7} size={9.5} weight={800} fill="#5B21B6" port={-90} land={0}>COVERED</Txt>
                          <Txt x={cx} y={cy + 7} size={9.5} weight={800} fill="#5B21B6" port={-90} land={0}>WALKWAY (SE2)</Txt>
                        </>
                      )}
                      {a.ref === 'apostle' && (
                        <Txt x={cx} y={cy} size={11.5} weight={700} fill="#6D28D9" land={-90} port={0}>Apostle and guest ministers</Txt>
                      )}
                      {cov && a.ref !== 'apostle' && a.ref !== 'screen' && (() => {
                        const q = P.rect(r)
                        return <circle cx={q.x + q.w - 10} cy={q.y + 10} r={7.5} fill={cov} stroke="#FFFFFF" strokeWidth={2} />
                      })()}
                    </g>
                  )
                })}
                <Txt x={1470} y={335} size={10.5} weight={800} fill="#1F2430">SCREEN</Txt>
                <Txt x={1470} y={335} dy={14} size={8.5} weight={500} fill="#4B5263">1 m deep</Txt>

                {/* Doors */}
                {NC_DOORS.map((d) => {
                  const p = P.pt(d.label.x, d.label.y)
                  const focus = isFocus(d.ref)
                  const cov = mode === 'coverage' && zoneFor(d.ref) ? tone(coverageOf(d.ref)).solid : undefined
                  return (
                    <g key={d.ref} {...hit(d.ref, `Door ${d.ref}`)}>
                      <rect x={p.x - 24} y={p.y - 13} width={48} height={26} rx={10} fill={DOOR_COLOR[d.kind]} stroke={focus || hover === d.ref ? '#111827' : '#FFFFFF'} strokeWidth={2} />
                      <Txt x={d.label.x} y={d.label.y} size={13} weight={800} fill="#FFFFFF">{d.ref}</Txt>
                      {d.kind === 'closed' && <Txt x={d.label.x} y={d.label.y + 22} size={8.5} weight={800} fill="#E8711A">CLOSED</Txt>}
                      {d.kind === 'twoway' && <Txt x={d.label.x} y={d.label.y - 22} size={9} weight={800} fill="#D8263A" port={-90} land={0}>ENTRANCE / EXIT</Txt>}
                      {cov && <circle cx={p.x + 22} cy={p.y - 11} r={7} fill={cov} stroke="#FFFFFF" strokeWidth={2} />}
                    </g>
                  )
                })}

                {/* Tent separation bar */}
                <g pointerEvents="none">
                  {R({ x: 350, y: 622, w: 690, h: 20 }, { fill: '#B83324', rx: 3 })}
                  <Txt x={695} y={632} size={9} weight={800} fill="#FFFFFF" port={-90} land={0}>TENT SEPARATION | MAIN TENT (NAVE C) above · OVERFLOW (NAVE A + B) below</Txt>
                </g>
              </>
            )}

            {/* Usher seats (4 yellow corners per section on 1–33 and O1–O56) */}
            {spots.map((sp) => {
              const p = P.pt(sp.x, sp.y)
              const mine = !!sp.positionId && sp.positionId === highlightPositionId
              if (mode === 'locate' && highlightZoneId && sp.zoneId !== highlightZoneId && !mine) return null
              const who = sp.positionId ? occupants?.[sp.positionId] : undefined
              const away = !who && sp.positionId ? uncovered?.[sp.positionId] : undefined
              const filled = mode === 'plain' ? true : !!who
              const targetPosId = sp.positionId ?? sp.fallbackPositionId
              const tappable = !!(onSelectSpot && sp.zoneId && targetPosId) || !!(onSelect && sp.zoneId)
              const hov = hoverSpot === sp.key
              const handleSpotActivate = (e: React.MouseEvent | React.KeyboardEvent) => {
                e.stopPropagation()
                if (moved.current) return
                if (onSelectSpot && sp.zoneId && targetPosId) onSelectSpot(sp.zoneId, targetPosId)
                else if (onSelect && sp.zoneId) onSelect(sp.zoneId)
              }
              return (
                <g
                  key={sp.key}
                  {...(tappable ? {
                    role: 'button',
                    tabIndex: 0,
                    'aria-label': `${sp.zoneName}, ${sp.name}: ${who ?? (away ? `open, ${away} can't make it` : 'open seat')}`,
                    onClick: handleSpotActivate,
                    onKeyDown: (e: React.KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), handleSpotActivate(e)),
                    className: 'cursor-pointer outline-none',
                  } : {})}
                  onMouseEnter={() => setHoverSpot(sp.key)}
                  onMouseLeave={() => setHoverSpot((h) => (h === sp.key ? null : h))}
                >
                  {tappable && <circle cx={p.x} cy={p.y} r={12} fill="transparent" />}
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={mine ? 10 : 6}
                    fill={mine ? '#93304E' : filled ? '#FACC15' : away ? '#FFE4E6' : '#FFFFFF'}
                    stroke={hov ? '#111827' : mine ? '#FFFFFF' : filled ? '#A16207' : away ? '#D8263A' : '#CA8A04'}
                    strokeWidth={hov ? 3 : 2}
                    strokeDasharray={filled || mine ? undefined : '3 2'}
                  />
                </g>
              )
            })}

            {/* You-are-here pin */}
            {mode === 'locate' && highlightRef && (() => {
              const r = ncRefRect(highlightRef)
              if (!r) return null
              const s = P.rect(r)
              const at = mySpot ? P.pt(mySpot.x, mySpot.y) : { x: s.x + s.w / 2, y: s.y + s.h / 2 }
              const cx = at.x
              const cy = at.y
              const fs = 28
              const pillW = pinLabel.length * fs * 0.56 + 38
              const pillH = 50
              const above = cy - 70 - pillH > vb.y
              const py = above ? cy - 32 - pillH : cy + 32
              const px = Math.min(vb.x + vb.w - pillW / 2 - 10, Math.max(vb.x + pillW / 2 + 10, cx))
              return (
                <g pointerEvents="none">
                  <circle cx={cx} cy={cy} r="24" fill="#93304E" opacity=".35" className="animate-pulseRing" style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
                  <circle cx={cx} cy={cy} r="13" fill="#FFFFFF" stroke="#93304E" strokeWidth="6" />
                  <motion.g initial={{ opacity: 0, y: above ? -10 : 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3, duration: 0.35 }}>
                    <rect x={px - pillW / 2} y={py} width={pillW} height={pillH} rx={pillH / 2} fill="#0B1120" />
                    <path d={above ? `M${cx - 10} ${py + pillH - 1}L${cx} ${py + pillH + 12}L${cx + 10} ${py + pillH - 1}Z` : `M${cx - 10} ${py + 1}L${cx} ${py - 12}L${cx + 10} ${py + 1}Z`} fill="#0B1120" />
                    <text x={px} y={py + pillH / 2} textAnchor="middle" dominantBaseline="central" fontSize={fs} fontWeight={700} fill="#FFFFFF">{pinLabel}</text>
                  </motion.g>
                </g>
              )
            })()}
          </svg>
        </div>
      </div>

      {/* Info & Controls */}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-h-[2.5rem] min-w-0 text-sm" aria-live="polite">
          {mode === 'locate' && highlightRef ? (
            <p className="text-ink-600">
              {mySpot && <>Your seat is the <span className="font-semibold text-wine-600">{mySpot.name.toLowerCase()}</span> of {mySpot.zoneName}. </>}
              {highlightZoneId && info[highlightZoneId]?.leaders?.length ? (
                <>Section leader{info[highlightZoneId].leaders!.length > 1 ? 's' : ''}: <span className="font-semibold text-ink-900">{info[highlightZoneId].leaders!.join(', ')}</span>. </>
              ) : null}
              {highlightZoneId && info[highlightZoneId]?.coordinators?.length ? (
                <>Coordinator{info[highlightZoneId].coordinators!.length > 1 ? 's' : ''}: <span className="font-semibold text-ink-900">{info[highlightZoneId].coordinators!.join(', ')}</span>. </>
              ) : null}
              {isOverflow ? 'The Hanging LED screen is on the right of the Overflow plan.' : 'The altar is on the right of the Main Tent plan.'}
            </p>
          ) : hoveredSpot ? (
            <>
              <p className="break-words font-semibold leading-snug text-ink-900">{hoveredSpot.zoneName}<span className="font-normal text-ink-500"> · {hoveredSpot.name}</span></p>
              <p className="break-words leading-relaxed text-ink-500">
                {(hoveredSpot.positionId && occupants?.[hoveredSpot.positionId]) ?? (hoveredSpot.positionId && uncovered?.[hoveredSpot.positionId] ? `Open: ${uncovered[hoveredSpot.positionId]} can't make it` : 'Usher seat')}
                {onSelectSpot ? ' · tap to assign' : ''}
              </p>
            </>
          ) : activeZone ? (
            <>
              <p className="break-words font-semibold leading-snug text-ink-900">{activeZone.name}{ncZoneNote(activeZone) && <span className="font-normal text-ink-500"> · {ncZoneNote(activeZone)}</span>}</p>
              {info[activeZone.id] && (
                <p className="break-words leading-relaxed text-ink-500 tabular">
                  {info[activeZone.id].assigned ?? 0}{info[activeZone.id].required ? ` of ${info[activeZone.id].required}` : ''} ushers
                  {info[activeZone.id].coverage != null && ` · ${info[activeZone.id].coverage}% staffed`}
                </p>
              )}
            </>
          ) : (
            <p className="text-ink-500">{interactive ? 'Tap a section, aisle or door. Pinch or double-tap to zoom.' : 'Pinch or double-tap to zoom.'}</p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {(!compact || highlightRef || view.k > 1) && (
            <div className="flex shrink-0 overflow-hidden rounded-xl border border-line bg-white shadow-soft">
              {!compact && <MapBtn label="Zoom in" onClick={() => zoomAt(view.k * 1.6, (box.current?.clientWidth ?? 0) / 2, (box.current?.clientHeight ?? 0) / 2)} disabled={view.k >= MAX_K}><Plus className="h-4 w-4" /></MapBtn>}
              {!compact && <MapBtn label="Zoom out" onClick={() => zoomAt(view.k / 1.6, (box.current?.clientWidth ?? 0) / 2, (box.current?.clientHeight ?? 0) / 2)} disabled={view.k <= 1}><Minus className="h-4 w-4" /></MapBtn>}
              {highlightRef && <MapBtn label="Zoom to my seat" onClick={() => (mySpot ? zoomToPoint(mySpot.x, mySpot.y, 3.4) : zoomToRef(highlightRef, 2.8))}><Crosshair className="h-4 w-4" /></MapBtn>}
              {view.k > 1 && <MapBtn label="Show whole hall" onClick={() => setView({ k: 1, x: 0, y: 0 })}><Maximize2 className="h-4 w-4" /></MapBtn>}
              {!compact && <MapBtn label="Turn the plan" onClick={() => setManualOrient(orient === 'portrait' ? 'landscape' : 'portrait')}><RotateCw className="h-4 w-4" /></MapBtn>}
            </div>
          )}
          {interactive && !compact && (
            <div className="flex shrink-0 items-center gap-2">
              <label className="relative">
                <span className="sr-only">Find a section, aisle or door</span>
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
                <input
                  value={find}
                  onChange={(e) => setFind(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && goFind()}
                  placeholder={isOverflow ? 'O14, O-Aisle 2' : 'Section 12, Echo, C4'}
                  className="field h-10 w-44 pl-8 text-sm"
                  enterKeyHint="go"
                />
              </label>
              <button onClick={goFind} className="h-10 rounded-lg border border-line bg-white px-3 text-sm font-medium text-ink-700 hover:border-line-strong">Find</button>
            </div>
          )}
        </div>
      </div>

      {mode === 'coverage' && !hideLegend && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-500">
          <span className="font-medium text-ink-700">Badge colour:</span>
          {[98, 90, 50].map((c) => (
            <span key={c} className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: tone(c).solid }} />
              {tone(c).label}
            </span>
          ))}
        </div>
      )}
      {!compact && !hideLegend && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-500">
          {(isOverflow ? [
            ['#D97B24', 'Overflow sections O1–O56 (7 across × 8 deep, 11 rows × 10 seats)'],
            ['#E5E7EB', 'AC outdoor units (O9, O25)'],
            ['#D9EAD3', 'O-Aisles 1–7 and cross lanes'],
            ['#0F1B33', 'Hanging LED screen, line arrays (LA) each side'],
            ['#FACC15', 'Usher seats (yellow): 4 per section (first and last row, both ends)'],
          ] : [
            ['#2558D4', 'Main Tent (Nave C) sections 1–30: 11 rows × 10 seats (FOXTROT, ALPHA front)'],
            ['#D9436D', 'Lady Sandra’s section (ECHO)'],
            ['#67E8F9', 'ADCs & PAs (front row of DELTA)'],
            ['#93C5FD', 'MPFs & Leaders (front row of BRAVO)'],
            ['#7C3AED', 'Apostle & guest ministers (9 chairs), doors SE2, SE4, P10'],
            ['#FDECC8', 'Altar & pulpit platform (30 m wide, Nave C)'],
            ['#2EA053', 'Aisle doors C1, C4'],
            ['#D8263A', 'Two-way door P13: entrance and exit'],
            ['#FACC15', 'Usher seats (yellow): 4 per section on 1–30 (none on named sections)'],
          ]).map(([c, l]) => (
            <span key={l} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 shrink-0 rounded-sm ring-1 ring-black/10" style={{ background: c }} />{l}</span>
          ))}
        </div>
      )}
      {unplaced.length > 0 && !compact && mode !== 'locate' && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-500">
          <span>Outside the hall:</span>
          {unplaced.map((z) => (
            <button key={z.id} onClick={() => onSelect?.(z.id)} className={cn('min-h-[32px] rounded-full border border-line bg-white px-3 py-1 text-ink-700 hover:border-line-strong', z.id === focusId && 'border-wine-400 text-wine-700')}>
              {z.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function MapBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button aria-label={label} title={label} onClick={onClick} disabled={disabled} className="grid h-10 w-10 place-items-center border-r border-line text-ink-600 last:border-r-0 hover:bg-paper disabled:opacity-35">
      {children}
    </button>
  )
}

