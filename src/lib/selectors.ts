import { useMemo } from 'react'
import { useStore } from '@/store/useStore'
import type { Assignment, Member, MinistryEvent, Position, SpotKey, Zone } from '@/data/types'
import { OVERFLOW_AISLE_COUNT, OVERFLOW_SECTION_COUNT, OVERFLOW_SPOTS, SECTION_COUNT, SPOTS, overflowSectionOfRef, sectionOfRef, spotName, spotsForSection, zoneRef } from '@/data/venue'
import { NC_OVF_AISLE_COUNT, NC_OVF_SECTION_COUNT, NC_SECTION_COUNT, ncZoneRef, resolveEventFloorPlan } from '@/data/venueNaveC'
import { normalizePhone, sessionOrder } from './utils'

export function parseVirtualZoneId(zoneId: string): { eventId: string; ref: string; name: string; kind: Zone['kind']; order: number } | undefined {
  const m = zoneId.match(/^vzone__(.+)__([A-Z0-9]+)$/)
  if (!m) return undefined
  const [, eventId, ref] = m
  const sec = sectionOfRef(ref)
  if (sec) return { eventId, ref, name: `Section ${sec}`, kind: 'section', order: 9 + sec }
  if (/^O\d+$/.test(ref)) {
    const n = +ref.slice(1)
    return { eventId, ref, name: `Section O${n}`, kind: 'section', order: 300 + n }
  }
  const ovfSec = overflowSectionOfRef(ref)
  if (ovfSec) return { eventId, ref, name: `Overflow Section ${ovfSec}`, kind: 'section', order: 200 + ovfSec }
  if (/^OA\d$/.test(ref)) {
    const a = +ref.slice(2)
    return { eventId, ref, name: `Overflow Aisle ${a}`, kind: 'aisle', order: 190 + a }
  }
  if (/^X[12]$/.test(ref)) {
    return { eventId, ref, name: `Door ${ref}`, kind: 'door', order: 180 + +ref.slice(1) }
  }
  return undefined
}

export function parseVirtualPositionId(positionId: string): { zoneId: string; spot: SpotKey; name: string; order: number } | undefined {
  const m = positionId.match(/^vpos__(.+)__(FL|FR|BL|BR)$/)
  if (!m) return undefined
  const spot = m[2] as SpotKey
  const order = SPOTS.findIndex((s) => s.key === spot)
  return { zoneId: m[1], spot, name: spotName(spot), order: order >= 0 ? order : 0 }
}

export interface ZoneStat {
  zone: Zone
  positions: Position[]
  assigned: number
  required: number
  coverage: number // 0-100, capped
  lead?: Member
  coordinators: Member[]
  leaders: Member[]
}

export interface EventData {
  event?: MinistryEvent
  zones: Zone[]
  positionsByZone: Map<string, Position[]>
  positionById: Map<string, Position>
  zoneById: Map<string, Zone>
  /** working assignments: everyone except ushers who said they can't make it */
  assignments: Assignment[]
  /** ushers who said they can't make this session */
  unavailable: Assignment[]
  byMember: Map<string, Assignment>
  byZone: Map<string, Assignment[]>
  zoneStats: ZoneStat[]
  stats: { totalMembers: number; assigned: number; unassigned: number; positions: number; zones: number; coverage: number; required: number; confirmed: number }
}

export function computeEventData(
  eventId: string,
  s: { events: MinistryEvent[]; zones: Zone[]; positions: Position[]; assignments: Assignment[]; members: Member[] },
): EventData {
  const event = s.events.find((e) => e.id === eventId)
  const rawZones = s.zones.filter((z) => z.eventId === eventId)
  const floorPlan = resolveEventFloorPlan(event, rawZones)
  const zones: Zone[] = [...rawZones]

  if (rawZones.length > 0) {
    if (floorPlan === 'nave_c') {
      const existingRefs = new Set(rawZones.map((z) => ncZoneRef(z)).filter(Boolean))
      for (let n = 1; n <= NC_SECTION_COUNT; n++) {
        const ref = `S${n}`
        if (!existingRefs.has(ref)) {
          zones.push({ id: `vzone__${eventId}__${ref}`, name: `Section ${n}`, eventId, kind: 'section', order: 9 + n, mapRef: ref })
        }
      }
      for (let oa = 1; oa <= NC_OVF_AISLE_COUNT; oa++) {
        const ref = `OA${oa}`
        if (!existingRefs.has(ref)) {
          zones.push({ id: `vzone__${eventId}__${ref}`, name: `O-Aisle ${oa}`, eventId, kind: 'aisle', order: 190 + oa, mapRef: ref })
        }
      }
      for (let on = 1; on <= NC_OVF_SECTION_COUNT; on++) {
        const ref = `O${on}`
        if (!existingRefs.has(ref)) {
          zones.push({ id: `vzone__${eventId}__${ref}`, name: `Section O${on}`, eventId, kind: 'section', order: 300 + on, mapRef: ref })
        }
      }
      for (const d of ['X1', 'X2'] as const) {
        if (!existingRefs.has(d)) {
          zones.push({ id: `vzone__${eventId}__${d}`, name: `Door ${d}`, eventId, kind: 'door', order: 180 + +d.slice(1), mapRef: d })
        }
      }
    } else {
      const existingRefs = new Set(rawZones.map((z) => zoneRef(z)).filter(Boolean))
      for (let n = 1; n <= SECTION_COUNT; n++) {
        const ref = `S${n}`
        if (!existingRefs.has(ref)) {
          zones.push({ id: `vzone__${eventId}__${ref}`, name: `Section ${n}`, eventId, kind: 'section', order: 9 + n, mapRef: ref })
        }
      }
      for (let oa = 1; oa <= OVERFLOW_AISLE_COUNT; oa++) {
        const ref = `OA${oa}`
        if (!existingRefs.has(ref)) {
          zones.push({ id: `vzone__${eventId}__${ref}`, name: `Overflow Aisle ${oa}`, eventId, kind: 'aisle', order: 190 + oa, mapRef: ref })
        }
      }
      for (let on = 1; on <= OVERFLOW_SECTION_COUNT; on++) {
        const ref = `OS${on}`
        if (!existingRefs.has(ref)) {
          zones.push({ id: `vzone__${eventId}__${ref}`, name: `Overflow Section ${on}`, eventId, kind: 'section', order: 200 + on, mapRef: ref })
        }
      }
    }
  }
  zones.sort((a, b) => a.order - b.order)

  const zoneIds = new Set(zones.map((z) => z.id))
  const zoneById = new Map(zones.map((z) => [z.id, z]))
  const positionsByZone = new Map<string, Position[]>()
  const positionById = new Map<string, Position>()
  for (const p of s.positions) {
    if (!zoneIds.has(p.zoneId)) continue
    positionById.set(p.id, p)
    const arr = positionsByZone.get(p.zoneId) ?? []
    arr.push(p)
    positionsByZone.set(p.zoneId, arr)
  }

  // Ensure every numbered section (and Overflow section) has its required usher seat positions
  for (const z of zones) {
    let expectedSpots: { key: SpotKey; name: string }[] = []
    if (floorPlan === 'nave_c') {
      const ref = ncZoneRef(z)
      if ((ref && /^S\d+$/.test(ref) && +ref.slice(1) <= NC_SECTION_COUNT) || (ref && /^O\d+$/.test(ref))) {
        expectedSpots = SPOTS
      }
    } else {
      const ref = zoneRef(z)
      const secNum = sectionOfRef(ref)
      const ovfSecNum = overflowSectionOfRef(ref)
      if (secNum) expectedSpots = spotsForSection(secNum)
      else if (ovfSecNum) expectedSpots = OVERFLOW_SPOTS
    }
    if (expectedSpots.length === 0) continue
    const arr = positionsByZone.get(z.id) ?? []
    for (let i = 0; i < expectedSpots.length; i++) {
      const sp = expectedSpots[i]
      const has = arr.some((p) => p.spot === sp.key || p.name.trim().toLowerCase() === sp.name.toLowerCase())
      if (!has) {
        const vp: Position = {
          id: `vpos__${z.id}__${sp.key}`,
          name: sp.name,
          zoneId: z.id,
          order: i,
          required: 1,
          spot: sp.key,
          duty: 'seat',
        }
        arr.push(vp)
        positionById.set(vp.id, vp)
      }
    }
    positionsByZone.set(z.id, arr)
  }

  positionsByZone.forEach((arr) => arr.sort((a, b) => a.order - b.order))
  const memberById = new Map(s.members.map((m) => [m.id, m]))
  const all = s.assignments.filter((a) => a.eventId === eventId && memberById.has(a.memberId))
  const assignments = all.filter((a) => a.status !== 'unavailable')
  const unavailable = all.filter((a) => a.status === 'unavailable')
  const byMember = new Map(assignments.map((a) => [a.memberId, a]))
  const byZone = new Map<string, Assignment[]>()
  for (const a of assignments) {
    const arr = byZone.get(a.zoneId) ?? []
    arr.push(a)
    byZone.set(a.zoneId, arr)
  }
  const zoneStats: ZoneStat[] = zones.map((zone) => {
    const positions = positionsByZone.get(zone.id) ?? []
    const list = byZone.get(zone.id) ?? []
    const required = positions.reduce((n, p) => n + (p.required ?? 0), 0)
    const leadA = list.find((a) => a.isTeamLead)
    const coordinators = coordinatorsFor(s.members, zone.name)
    const leaders = leadersForZone(s.members, zone.name)
    return {
      zone, positions, assigned: list.length, required,
      coverage: required ? Math.min(100, Math.round((list.length / required) * 100)) : list.length ? 100 : 0,
      lead: leadA ? memberById.get(leadA.memberId) : undefined,
      coordinators,
      leaders,
    }
  })
  const assignedMemberIds = new Set(byMember.keys())
  for (const m of s.members) {
    if (m.status === 'active' && (m.role === 'coordinator' || m.role === 'leader')) {
      assignedMemberIds.add(m.id)
    }
  }
  const assigned = assignedMemberIds.size
  const required = zoneStats.reduce((n, z) => n + z.required, 0)
  return {
    event, zones, positionsByZone, positionById, zoneById, assignments, unavailable, byMember, byZone, zoneStats,
    stats: {
      totalMembers: s.members.length, assigned, unassigned: Math.max(0, s.members.length - assigned),
      positions: positionById.size, zones: zones.length,
      coverage: s.members.length ? Number(((assigned / s.members.length) * 100).toFixed(1)) : 0,
      required, confirmed: assignments.filter((a) => a.status === 'confirmed').length,
    },
  }
}

export function useEventData(eventId: string) {
  const events = useStore((s) => s.events)
  const zones = useStore((s) => s.zones)
  const positions = useStore((s) => s.positions)
  const assignments = useStore((s) => s.assignments)
  const members = useStore((s) => s.members)
  return useMemo(() => computeEventData(eventId, { events, zones, positions, assignments, members }), [eventId, events, zones, positions, assignments, members])
}

export function useMemberMap() {
  const members = useStore((s) => s.members)
  return useMemo(() => new Map(members.map((m) => [m.id, m])), [members])
}

export interface Teammate {
  member: Member
  position: Position
  isTeamLead: boolean
  isYou: boolean
}

export interface AssignmentView {
  event: MinistryEvent
  assignment: Assignment
  zone: Zone
  position: Position
  teamLead?: Member
  teammates: Teammate[]
  /** the coordinator over this zone, if one is set */
  coordinator?: Member
  /** all coordinators overseeing this zone */
  coordinators?: Member[]
  /** primary leader overseeing this zone */
  leader?: Member
  /** all leaders overseeing this zone (via its coordinators or direct) */
  leaders?: Member[]
}

/** One session of the series the usher is looking at. */
export interface SessionEntry {
  event: MinistryEvent
  /** the usher's assignment in this session, when the roster is published */
  view?: AssignmentView
}

export type LookupResult =
  | { kind: 'not-found'; phone: string }
  | { kind: 'member'; member: Member; series?: string; sessions: SessionEntry[]; others: AssignmentView[] }

/** All coordinators who oversee a zone, by zone name. */
export function coordinatorsFor(members: Member[], zoneName: string): Member[] {
  return members.filter((m) => m.role === 'coordinator' && m.coordinates?.includes(zoneName))
}

/** The coordinator who oversees a zone, by zone name. */
export function coordinatorFor(members: Member[], zoneName: string) {
  return coordinatorsFor(members, zoneName)[0]
}

/** Resolves all leader members attached to a coordinator or member. */
export function leadersForMember(member: Member | undefined, members: Member[]): Member[] {
  if (!member) return []
  const ids = leaderIdsOf(member)
  if (!ids.length) return []
  const byId = new Map(members.map((m) => [m.id, m]))
  const out: Member[] = []
  const seen = new Set<string>()
  for (const id of ids) {
    const l = byId.get(id)
    if (l && !seen.has(l.id)) {
      seen.add(l.id)
      out.push(l)
    }
  }
  return out
}

/** Resolves all unique leaders attached to a section/zone (via its coordinators or direct). */
export function leadersForZone(members: Member[], zoneName: string): Member[] {
  const byId = new Map(members.map((m) => [m.id, m]))
  const seen = new Set<string>()
  const out: Member[] = []
  const add = (m: Member | undefined) => {
    if (m && !seen.has(m.id)) {
      seen.add(m.id)
      out.push(m)
    }
  }
  for (const c of coordinatorsFor(members, zoneName)) {
    for (const id of leaderIdsOf(c)) add(byId.get(id))
  }
  for (const m of members) {
    if (m.role === 'leader' && m.coordinates?.includes(zoneName)) add(m)
  }
  return out
}

/** The sessions of the event's series in service order, or just the event. */
export function sessionsOf(events: MinistryEvent[], event: MinistryEvent) {
  if (!event.series) return [event]
  return events.filter((e) => e.series === event.series && e.status !== 'archived').sort((a, b) => sessionOrder(a).localeCompare(sessionOrder(b)))
}

export function lookupByPhone(phone: string): LookupResult {
  const s = useStore.getState()
  const p = normalizePhone(phone)
  const member = s.members.find((m) => m.phone === p)
  if (!member) return { kind: 'not-found', phone: p }
  const memberById = new Map(s.members.map((m) => [m.id, m]))

  const viewFor = (a: Assignment): AssignmentView | null => {
    const event = s.events.find((e) => e.id === a.eventId)
    const zone = s.zones.find((z) => z.id === a.zoneId)
    const position = s.positions.find((x) => x.id === a.positionId)
    if (!event || !zone || !position) return null
    const zoneAs = s.assignments.filter((x) => x.zoneId === zone.id && (x.status !== 'unavailable' || x.memberId === member.id))
    const posOrder = new Map(s.positions.filter((x) => x.zoneId === zone.id).map((x) => [x.id, x]))
    const lead = zoneAs.find((x) => x.isTeamLead && x.status !== 'unavailable')
    const teammates: Teammate[] = zoneAs
      .map((x) => ({ member: memberById.get(x.memberId)!, position: posOrder.get(x.positionId)!, isTeamLead: x.isTeamLead, isYou: x.memberId === member.id }))
      .filter((t) => t.member && t.position)
      .sort((a, b) => Number(b.isTeamLead) - Number(a.isTeamLead) || Number(b.isYou) - Number(a.isYou) || a.position.order - b.position.order || a.member.firstName.localeCompare(b.member.firstName))
    const coordinators = coordinatorsFor(s.members, zone.name)
    const zoneLeaders = leadersForZone(s.members, zone.name)
    const memberLeaders = leadersForMember(member, s.members)
    const leaders = [...zoneLeaders, ...memberLeaders.filter((l) => !zoneLeaders.some((z) => z.id === l.id))]
    return {
      event,
      assignment: a,
      zone,
      position,
      teamLead: lead ? memberById.get(lead.memberId) : undefined,
      teammates,
      coordinator: coordinators[0],
      coordinators,
      leader: leaders[0],
      leaders,
    }
  }

  const mine = s.assignments.filter((a) => a.memberId === member.id)
  const active = s.events.find((e) => e.id === s.activeEventId) ?? s.events[0]
  const sessions: SessionEntry[] = sessionsOf(s.events, active).map((event) => {
    const a = event.rosterStatus === 'published' ? mine.find((x) => x.eventId === event.id) : undefined
    return { event, view: a ? viewFor(a) ?? undefined : undefined }
  })
  const inSeries = new Set(sessions.map((x) => x.event.id))
  const others = mine
    .map((a) => ({ a, e: s.events.find((e) => e.id === a.eventId) }))
    .filter((x) => x.e && !inSeries.has(x.e.id) && x.e.rosterStatus === 'published' && x.e.status !== 'archived')
    .map((x) => viewFor(x.a))
    .filter(Boolean)
    .sort((a, b) => a!.event.date.localeCompare(b!.event.date)) as AssignmentView[]
  return { kind: 'member', member, series: active.series, sessions, others }
}

/**
 * Who stands at each usher spot, by position id. `onlyZoneId` keeps names to
 * one zone (an usher's own section) and marks the rest just as taken.
 */
export function spotOccupants(data: EventData, members: Map<string, Member>, onlyZoneId?: string | string[]) {
  const only = onlyZoneId == null ? undefined : new Set(Array.isArray(onlyZoneId) ? onlyZoneId : [onlyZoneId])
  const out: Record<string, string> = {}
  for (const a of data.assignments) {
    const p = data.positionById.get(a.positionId)
    if (!p) continue
    const m = members.get(a.memberId)
    if (!m) continue
    out[p.id] = !only || only.has(a.zoneId) ? `${m.firstName} ${m.lastName}` : 'Usher assigned'
  }
  return out
}

export function positionsOf(data: EventData) {
  return [...data.positionById.values()]
}

/** Open usher seats whose usher said they can't make it, by position id → their name. */
export function uncoveredSpots(data: EventData, members: Map<string, Member>) {
  const taken = new Set(data.assignments.map((a) => a.positionId))
  const out: Record<string, string> = {}
  for (const a of data.unavailable) {
    const p = data.positionById.get(a.positionId)
    const m = members.get(a.memberId)
    if (p && m && !taken.has(p.id)) out[p.id] = `${m.firstName} ${m.lastName}`
  }
  return out
}

/** Absences in a session, with whether someone has covered each one. */
export function absenceList(data: EventData, members: Map<string, Member>) {
  return data.unavailable
    .map((a) => {
      const p = data.positionById.get(a.positionId)
      const covered = p?.spot
        ? data.assignments.some((x) => x.positionId === a.positionId)
        : (data.assignments.filter((x) => x.positionId === a.positionId).length >= (p?.required ?? 0))
      return { assignment: a, member: members.get(a.memberId)!, zone: data.zoneById.get(a.zoneId)!, position: p!, covered }
    })
    .filter((x) => x.member && x.zone && x.position)
    .sort((a, b) => Number(a.covered) - Number(b.covered) || a.zone.order - b.zone.order)
}

/** Returns all leader IDs a coordinator reports to (`leaderIds` or single `leaderId`). */
export function leaderIdsOf(m: Member): string[] {
  if (m.leaderIds?.length) return m.leaderIds
  return m.leaderId ? [m.leaderId] : []
}

/** What a coordinator or leader can see: the zones they oversee and, for a leader, their coordinators. */
export function teamScope(me: Member, members: Member[]) {
  const coordinators = me.role === 'leader' ? members.filter((m) => m.role === 'coordinator' && leaderIdsOf(m).includes(me.id)) : me.role === 'coordinator' ? [me] : []
  const zoneNames = new Set([
    ...(me.coordinates ?? []),
    ...coordinators.flatMap((c) => c.coordinates ?? []),
  ])
  return { coordinators, zoneNames }
}

/** Returns the list of zones/sections a coordinator or leader handles. */
export function memberRoleZones(m: Member, members: Member[]): string[] {
  if (m.role !== 'coordinator' && m.role !== 'leader') return []
  return [...teamScope(m, members).zoneNames]
}
