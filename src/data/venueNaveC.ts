import type { FloorPlanId, SpotKey, Zone } from './types'
import type { Door, NamedSection, PlanArea, Rect } from './venue'

/**
 * Floor plan for the Nave C (Main Tent 1–33) + Overflow (Nave A + B, O1–O56)
 * service layout, traced from the uploaded schematic and legend.
 */

const EVENT_PLAN_KEY = 'grm-event-floorplans'

export function getSavedEventFloorPlan(eventId: string): FloorPlanId | undefined {
  try {
    const raw = localStorage.getItem(EVENT_PLAN_KEY)
    if (!raw) return undefined
    const map = JSON.parse(raw) as Record<string, FloorPlanId>
    return map[eventId]
  } catch {
    return undefined
  }
}

export function saveEventFloorPlan(eventId: string, floorPlan: FloorPlanId): void {
  try {
    const raw = localStorage.getItem(EVENT_PLAN_KEY)
    const map: Record<string, FloorPlanId> = raw ? JSON.parse(raw) : {}
    map[eventId] = floorPlan
    localStorage.setItem(EVENT_PLAN_KEY, JSON.stringify(map))
  } catch {
    /* ignore storage errors */
  }
}

export function resolveEventFloorPlan(
  event?: { id?: string; floorPlan?: FloorPlanId; venue?: string; name?: string; code?: string; series?: string; description?: string } | null,
  zones?: Pick<Zone, 'name' | 'mapRef'>[],
): FloorPlanId {
  if (event?.floorPlan) return event.floorPlan
  if (event?.id) {
    const saved = getSavedEventFloorPlan(event.id)
    if (saved) return saved
  }
  const meta = `${event?.venue ?? ''} ${event?.name ?? ''} ${event?.code ?? ''} ${event?.series ?? ''} ${event?.description ?? ''}`
  if (/\b(?:nave\s*c|main\s*tent|nms)\b/i.test(meta)) return 'nave_c'
  if (zones && zones.length > 0) {
    const hasOvfO = zones.some((z) => /^(?:section\s*)?O\d{1,2}$/i.test(z.name.trim()) || /^O-?Aisle\s*\d$/i.test(z.name.trim()) || /^O\d{1,2}$/i.test(z.mapRef ?? ''))
    if (hasOvfO) return 'nave_c'
    const numbered = zones
      .map((z) => {
        const m = z.name.trim().match(/^sec(?:tion)?\.?\s*(\d{1,2})$/i) ?? z.mapRef?.trim().match(/^S(\d{1,2})$/i)
        return m ? +m[1] : undefined
      })
      .filter((n): n is number => n !== undefined)
    if (numbered.length > 0 && Math.max(...numbered) <= NC_SECTION_COUNT) return 'nave_c'
  }
  return 'arena'
}

/* ---------- Main Tent (Nave C · Sections 1–33) ---------- */

export const NC_PLAN = {
  view: { x: 0, y: 0, w: 1520, h: 660 } as Rect,
  building: { x: 115, y: 65, w: 1320, h: 555 } as Rect,
  seating: { x: 130, y: 74, w: 1075, h: 536 } as Rect,
}

export const NC_SECTION_COUNT = 33
export const NC_AISLE_COUNT = 4
const NC_COLS = 7
const NC_ROWS = 5
const NC_COL_X = [145, 285, 425, 565, 705, 845, 985]
const NC_COL_W = 124
const NC_ROW_Y = [82, 190, 298, 406, 514]
const NC_ROW_H = 74

// Column (west=0 .. east=6) and row (0..4) for each section 1..33
const NC_CELLS: Record<number, { col: number; row: number }> = {
  1: { col: 6, row: 0 }, 2: { col: 6, row: 1 }, 3: { col: 6, row: 2 }, 4: { col: 6, row: 3 }, 5: { col: 6, row: 4 },
  6: { col: 5, row: 0 }, 7: { col: 5, row: 1 }, 8: { col: 5, row: 2 }, 9: { col: 5, row: 3 }, 10: { col: 5, row: 4 },
  11: { col: 4, row: 0 }, 12: { col: 4, row: 1 }, 13: { col: 4, row: 3 }, 14: { col: 4, row: 4 },
  15: { col: 3, row: 0 }, 16: { col: 3, row: 1 }, 17: { col: 3, row: 2 }, 18: { col: 3, row: 3 }, 19: { col: 3, row: 4 },
  20: { col: 2, row: 0 }, 21: { col: 2, row: 1 }, 22: { col: 2, row: 3 }, 23: { col: 2, row: 4 },
  24: { col: 1, row: 0 }, 25: { col: 1, row: 1 }, 26: { col: 1, row: 2 }, 27: { col: 1, row: 3 }, 28: { col: 1, row: 4 },
  29: { col: 0, row: 0 }, 30: { col: 0, row: 1 }, 31: { col: 0, row: 2 }, 32: { col: 0, row: 3 }, 33: { col: 0, row: 4 },
}

export function ncSectionRect(n: number): Rect {
  const c = NC_CELLS[n] ?? { col: 0, row: 0 }
  return { x: NC_COL_X[c.col], y: NC_ROW_Y[c.row], w: NC_COL_W, h: NC_ROW_H }
}

export const ncColCenterX = (col: number) => NC_COL_X[col] + NC_COL_W / 2
export const NC_COL_COUNT = NC_COLS

export const NC_FRONT_AISLE: Rect = { x: 1178, y: 74, w: 26, h: 536 }

export const NC_NAMED_SECTIONS: NamedSection[] = [
  { ref: 'ECHO', name: 'Echo', rect: { x: 1122, y: NC_ROW_Y[0], w: 54, h: NC_ROW_H }, style: 'lady', tag: 'Lady Sandra’s', note: 'Lady Sandra’s section (5 rows × 10)' },
  { ref: 'DELTA', name: 'Delta', rect: { x: 1122, y: NC_ROW_Y[1], w: 54, h: NC_ROW_H }, style: 'protocol', note: 'ADCs & PAs on the front row (5 rows × 10)' },
  { ref: 'CHARLIE', name: 'Charlie', rect: { x: 1122, y: NC_ROW_Y[2], w: 54, h: NC_ROW_H }, style: 'contemporaries', tag: 'Contemporaries', note: 'Select Contemporaries (5 rows × 10)' },
  { ref: 'BRAVO', name: 'Bravo', rect: { x: 1122, y: NC_ROW_Y[3], w: 54, h: NC_ROW_H }, style: 'international', tag: 'MPFs & Leaders', note: 'MPFs & Leaders on the front row (5 rows × 10)' },
  { ref: 'ALPHA', name: 'Alpha', rect: { x: 1122, y: NC_ROW_Y[4], w: 54, h: NC_ROW_H }, style: 'named', note: 'Named front section (5 rows × 10)' },
]

export function ncAisleRect(n: number): Rect {
  const top = NC_ROW_Y[n - 1] + NC_ROW_H
  const bot = NC_ROW_Y[n]
  return { x: NC_PLAN.seating.x, y: top, w: NC_FRONT_AISLE.x - NC_PLAN.seating.x, h: bot - top }
}

export function ncAisleCenterY(n: number) {
  const r = ncAisleRect(n)
  return r.y + r.h / 2
}

export const NC_AISLE_BADGE_X = 95

export const NC_DOORS: Door[] = [
  { ref: 'C4', kind: 'aisle', side: 'left', a: ncAisleCenterY(1) - 18, b: ncAisleCenterY(1) + 18, label: { x: 52, y: ncAisleCenterY(1) }, note: 'Aisle 1 door, back wall' },
  { ref: 'C3', kind: 'aisle', side: 'left', a: ncAisleCenterY(2) - 18, b: ncAisleCenterY(2) + 18, label: { x: 52, y: ncAisleCenterY(2) }, note: 'Aisle 2 door, back wall' },
  { ref: 'C2', kind: 'closed', side: 'left', a: ncAisleCenterY(3) - 18, b: ncAisleCenterY(3) + 18, label: { x: 52, y: ncAisleCenterY(3) }, note: 'Aisle 3 door, closed during service' },
  { ref: 'C1', kind: 'aisle', side: 'left', a: ncAisleCenterY(4) - 18, b: ncAisleCenterY(4) + 18, label: { x: 52, y: ncAisleCenterY(4) }, note: 'Aisle 4 door, back wall' },
  { ref: 'P13', kind: 'twoway', side: 'top', a: 398, b: 438, label: { x: 418, y: 44 }, note: 'Two-way door, entrance and exit (Nave C)' },
  { ref: 'P10', kind: 'access', side: 'top', a: 1128, b: 1168, label: { x: 1148, y: 44 }, note: 'Access door (lane between Section 1 and ECHO)' },
  { ref: 'SE4', kind: 'access', side: 'right', a: 94, b: 134, label: { x: 1472, y: 114 }, note: 'Technical access door' },
  { ref: 'SE2', kind: 'access', side: 'right', a: 556, b: 596, label: { x: 1472, y: 576 }, note: 'Ministers / Rotunda access door' },
]

export const NC_AREAS: PlanArea[] = [
  { ref: 'tech', name: 'Technical Space', rect: { x: 1230, y: 82, w: 175, h: 64 }, note: 'Technical space (stage), by door SE4' },
  { ref: 'altar', name: 'Altar & Pulpit', rect: { x: 1230, y: 156, w: 175, h: 384 }, note: 'Pulpit and platform, 30 m wide (Nave C)', aliases: ['Altar', 'Altar and Pulpit'] },
  { ref: 'screen', name: 'Crane Screen', rect: { x: 1408, y: 196, w: 14, h: 304 }, note: 'Crane and screen: 1 m strip behind the stage' },
  { ref: 'walkway', name: 'Covered Walkway', rect: { x: 1230, y: 550, w: 175, h: 52 }, note: 'Covered, screened walkway inside: SE2 to stage', aliases: ['Covered Walkway (SE2)'] },
  { ref: 'apostle', name: "Apostle's Chairs", rect: { x: 1208, y: 245, w: 18, h: 205 }, note: 'Nine special chairs for the Apostle and guest ministers', aliases: ['Apostle and Guest Ministers'] },
  { ref: 'media1', name: 'Media Desk 1', rect: { x: 705, y: 298, w: 124, h: 74 }, note: 'Media and videography (central row)' },
  { ref: 'techdesk', name: 'Technical Desk', rect: { x: 487, y: 298, w: 62, h: 74 }, note: 'Technical (central row)' },
  { ref: 'media2', name: 'Media Desk 2', rect: { x: 425, y: 298, w: 62, h: 74 }, note: 'Media and videography (central row)' },
  { ref: 'front', name: 'Front Aisle', rect: NC_FRONT_AISLE, note: 'Between named front sections and the stage, with door P10' },
]

export function ncSpotPoint(n: number, k: SpotKey) {
  const r = ncSectionRect(n)
  // facing the altar (east), left is north (top of the plan)
  const x = k[0] === 'F' ? r.x + r.w : r.x
  const y = k[1] === 'L' ? r.y : r.y + r.h
  return { x, y }
}

/* ---------- Overflow (Nave A + B · Sections O1–O56) ---------- */

export const NC_OVF_PLAN = {
  view: { x: 0, y: 0, w: 1460, h: 860 } as Rect,
  ground: { x: 20, y: 20, w: 1420, h: 760 } as Rect,
  screen: { x: 1295, y: 210, w: 16, h: 360 } as Rect,
}

export const NC_OVF_SECTION_COUNT = 56
export const NC_OVF_AISLE_COUNT = 6
export const NC_OVF_COLS = 8
export const NC_OVF_ROWS = 7

const NC_OVF_COL_X = [45, 195, 345, 495, 645, 795, 945, 1095]
const NC_OVF_COL_W = 128
const NC_OVF_ROW_Y = [70, 170, 270, 370, 470, 570, 670]
const NC_OVF_ROW_H = 68

export function ncOvfSectionCell(n: number) {
  // O1..O7 in col 7 (east, facing LED screen), ..., O50..O56 in col 0 (west)
  const col = NC_OVF_COLS - 1 - Math.floor((n - 1) / NC_OVF_ROWS)
  const row = (n - 1) % NC_OVF_ROWS
  return { col, row }
}

export function ncOvfSectionRect(n: number): Rect {
  const { col, row } = ncOvfSectionCell(n)
  return { x: NC_OVF_COL_X[col], y: NC_OVF_ROW_Y[row], w: NC_OVF_COL_W, h: NC_OVF_ROW_H }
}

export function ncOvfAisleRect(a: number): Rect {
  const top = NC_OVF_ROW_Y[a - 1] + NC_OVF_ROW_H
  const bot = NC_OVF_ROW_Y[a]
  return { x: NC_OVF_COL_X[0], y: top, w: NC_OVF_COL_X[NC_OVF_COLS - 1] + NC_OVF_COL_W - NC_OVF_COL_X[0], h: bot - top }
}

export function ncOvfAisleCenterY(a: number) {
  const r = ncOvfAisleRect(a)
  return r.y + r.h / 2
}

export const ncOvfColCenterX = (col: number) => NC_OVF_COL_X[col] + NC_OVF_COL_W / 2

export const NC_OVF_DOORS: Door[] = [
  { ref: 'X1', kind: 'workers', side: 'bottom', a: 460, b: 500, label: { x: 480, y: 815 }, note: 'Workers only door X1 (Overflow)' },
  { ref: 'X2', kind: 'workers', side: 'bottom', a: 760, b: 800, label: { x: 780, y: 815 }, note: 'Workers only door X2 (Overflow)' },
]

export function ncOvfSpotPoint(n: number, k: SpotKey) {
  const r = ncOvfSectionRect(n)
  // facing the Hanging LED screen (east), left is north (top of the plan)
  const x = k[0] === 'F' ? r.x + r.w : r.x
  const y = k[1] === 'L' ? r.y : r.y + r.h
  return { x, y }
}

/* ---------- Zone ref helpers for Nave C + O1–O56 ---------- */

const squash = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')

export function ncZoneRef(zone: Pick<Zone, 'name' | 'mapRef'>): string | undefined {
  if (zone.mapRef) {
    const m = zone.mapRef.trim().toUpperCase()
    const os = m.match(/^O(\d{1,2})$/)
    if (os && +os[1] >= 1 && +os[1] <= NC_OVF_SECTION_COUNT) return `O${+os[1]}`
    const oa = m.match(/^OA(\d)$/)
    if (oa && +oa[1] >= 1 && +oa[1] <= NC_OVF_AISLE_COUNT) return `OA${+oa[1]}`
    const s = m.match(/^S(\d{1,2})$/)
    if (s && +s[1] >= 1 && +s[1] <= NC_SECTION_COUNT) return `S${+s[1]}`
    const a = m.match(/^A(\d)$/)
    if (a && +a[1] >= 1 && +a[1] <= NC_AISLE_COUNT) return `A${+a[1]}`
    const named = NC_NAMED_SECTIONS.find((x) => x.ref === squash(m))
    if (named) return named.ref
    if (NC_DOORS.some((d) => d.ref === m) || NC_OVF_DOORS.some((d) => d.ref === m)) return m
    if (NC_AREAS.some((ar) => ar.ref === zone.mapRef?.trim())) return zone.mapRef.trim()
  }
  const name = zone.name.trim()
  // Overflow sections O1..O56
  let m = name.match(/^(?:overflow\s*)?(?:sec(?:tion)?\.?\s*)?O(\d{1,2})$/i)
  if (m && +m[1] >= 1 && +m[1] <= NC_OVF_SECTION_COUNT) return `O${+m[1]}`
  // O-Aisle 1..6
  m = name.match(/^O-?Aisle\s*(\d)$/i) ?? name.match(/^Overflow\s*Aisle\s*(\d)$/i)
  if (m && +m[1] >= 1 && +m[1] <= NC_OVF_AISLE_COUNT) return `OA${+m[1]}`
  // Main Tent Section 1..33
  m = name.match(/^sec(?:tion)?\.?\s*(\d{1,2})$/i)
  if (m && +m[1] >= 1 && +m[1] <= NC_SECTION_COUNT) return `S${+m[1]}`
  // Aisle 1..4
  m = name.match(/^aisle\s*(\d)$/i)
  if (m && +m[1] >= 1 && +m[1] <= NC_AISLE_COUNT) return `A${+m[1]}`
  // Named front sections
  const bare = squash(name.replace(/^(?:section|sec\.?)\s+/i, '').replace(/\s+section$/i, ''))
  const named = NC_NAMED_SECTIONS.find((x) => x.ref === bare)
  if (named) return named.ref
  // Doors
  m = name.match(/^(?:door\s*)?([A-Z]{1,2}\d{1,2})\b/i)
  if (m) {
    const ref = m[1].toUpperCase()
    if (NC_DOORS.some((d) => d.ref === ref) || NC_OVF_DOORS.some((d) => d.ref === ref)) return ref
  }
  const key = name.toLowerCase()
  const area = NC_AREAS.find((a) => a.name.toLowerCase() === key || a.aliases?.some((x) => x.toLowerCase() === key))
  return area?.ref
}

export const isNcOverflowRef = (ref: string | undefined) =>
  !!ref && (/^O\d+$/.test(ref) || /^OA\d+$/.test(ref) || ref === 'X1' || ref === 'X2')

export const isNcOverflowZone = (zone: Pick<Zone, 'name' | 'mapRef'> | undefined) =>
  !!zone && (isNcOverflowRef(ncZoneRef(zone)) || /\b(?:overflow|ovf)\b/i.test(zone.name))

export function ncRefRect(ref: string): Rect | undefined {
  if (/^O\d+$/.test(ref)) return ncOvfSectionRect(+ref.slice(1))
  if (/^OA\d+$/.test(ref)) return ncOvfAisleRect(+ref.slice(2))
  if (/^S\d+$/.test(ref)) return ncSectionRect(+ref.slice(1))
  if (/^A\d+$/.test(ref)) return ncAisleRect(+ref.slice(1))
  const named = NC_NAMED_SECTIONS.find((s) => s.ref === ref)
  if (named) return named.rect
  const d = [...NC_DOORS, ...NC_OVF_DOORS].find((x) => x.ref === ref)
  if (d) return { x: d.label.x - 24, y: d.label.y - 14, w: 48, h: 28 }
  return NC_AREAS.find((a) => a.ref === ref)?.rect
}

export function ncZoneNote(zone: Pick<Zone, 'name' | 'mapRef'>): string | undefined {
  const ref = ncZoneRef(zone)
  if (!ref) return undefined
  if (/^O\d+$/.test(ref)) {
    const n = +ref.slice(1)
    const { row } = ncOvfSectionCell(n)
    return `Overflow (Nave A + B) · Row ${row + 1}, 11 rows × 10 seats`
  }
  if (/^OA\d+$/.test(ref)) return `Overflow (Nave A + B) · Horizontal aisle ${ref.slice(2)}`
  if (/^S\d+$/.test(ref)) return `Main Tent (Nave C) · 11 rows × 10 seats`
  if (/^A\d+$/.test(ref)) return `Main Tent (Nave C) · Door C${NC_AISLE_COUNT + 1 - +ref.slice(1)} on the back wall`
  const named = NC_NAMED_SECTIONS.find((s) => s.ref === ref)
  if (named) return `${named.note} · Nave C`
  const d = [...NC_DOORS, ...NC_OVF_DOORS].find((x) => x.ref === ref)
  if (d) return d.note
  return NC_AREAS.find((a) => a.ref === ref)?.note
}

