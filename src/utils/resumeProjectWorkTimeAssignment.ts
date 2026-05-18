import type { ResumeProjectDraft, ResumeWorkExperienceDraft } from '../services/aiResumeParser'

export type ProjectAssignmentMatchType =
  | 'exact'
  | 'overlap'
  | 'startOnly'
  | 'endOnly'
  | 'unchanged'
  | 'unassigned'

export type ProjectAssignmentLogRow = {
  projectName: string
  projectStartDate: string
  projectEndDate: string
  originalCompany: string
  assignedCompany: string
  matchType: ProjectAssignmentMatchType
  overlapMonths: number
}

/** 「至今」类：与任职结束解析一致，用足够大的月份序表示开放终点 */
const MONTH_OPEN = 12 * 3000

function normToken(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/[年.]/g, '-')
    .replace(/月/g, '')
    .replace(/\//g, '-')
}

function isOpenEnd(s: string): boolean {
  const t = s.trim().toLowerCase()
  return ['至今', '现在', 'present', 'now', 'current', '今'].includes(t)
}

function toOrdinal(y: number, m: number): number {
  return y * 12 + (m - 1)
}

/** 单月或整年 → 闭区间 [start,end] 月份序 */
function parseDateToOrdinalRange(raw: string): { start: number; end: number } | null {
  const s = raw.trim()
  if (!s || isOpenEnd(s)) return null

  const n = normToken(s)
  const ym = /^(\d{4})-(\d{1,2})$/.exec(n)
  if (ym) {
    const y = parseInt(ym[1], 10)
    const mo = parseInt(ym[2], 10)
    if (mo < 1 || mo > 12 || y < 1900 || y > 2100) return null
    const ord = toOrdinal(y, mo)
    return { start: ord, end: ord }
  }
  const yOnly = /^(\d{4})$/.exec(n)
  if (yOnly) {
    const y = parseInt(yOnly[1], 10)
    if (y < 1900 || y > 2100) return null
    return { start: toOrdinal(y, 1), end: toOrdinal(y, 12) }
  }
  return null
}

function parseWorkEndOrdinal(raw: string): number {
  const s = raw.trim()
  if (!s || isOpenEnd(s)) return MONTH_OPEN
  const r = parseDateToOrdinalRange(s)
  return r ? r.end : MONTH_OPEN
}

function parseWorkSpan(w: ResumeWorkExperienceDraft): { start: number; end: number } | null {
  const sr = parseDateToOrdinalRange(w.startDate.trim())
  if (!sr) return null
  const end = parseWorkEndOrdinal(w.endDate)
  if (sr.start > end) return { start: end, end: sr.start }
  return { start: sr.start, end }
}

type ProjectSpan =
  | { kind: 'none' }
  | { kind: 'full'; start: number; end: number }
  | { kind: 'startOnly'; start: number }
  | { kind: 'endOnly'; end: number }

function parseProjectSpan(p: ResumeProjectDraft): ProjectSpan {
  const sRaw = p.startDate.trim()
  const eRaw = p.endDate.trim()

  if (!sRaw && !eRaw) return { kind: 'none' }

  if (sRaw && eRaw) {
    if (isOpenEnd(eRaw)) {
      const rs = parseDateToOrdinalRange(sRaw)
      if (!rs) return { kind: 'none' }
      return { kind: 'full', start: rs.start, end: MONTH_OPEN }
    }
    const rs = parseDateToOrdinalRange(sRaw)
    const re = parseDateToOrdinalRange(eRaw)
    if (rs && re) {
      const a = Math.min(rs.start, re.start)
      const b = Math.max(rs.end, re.end)
      return { kind: 'full', start: a, end: b }
    }
    if (rs && !re) return { kind: 'startOnly', start: rs.start }
    return { kind: 'none' }
  }

  if (sRaw && !eRaw) {
    const rs = parseDateToOrdinalRange(sRaw)
    if (!rs) return { kind: 'none' }
    return { kind: 'startOnly', start: rs.start }
  }

  if (!sRaw && eRaw && !isOpenEnd(eRaw)) {
    const re = parseDateToOrdinalRange(eRaw)
    if (!re) return { kind: 'none' }
    return { kind: 'endOnly', end: re.end }
  }

  return { kind: 'none' }
}

function overlapMonths(a0: number, a1: number, b0: number, b1: number): number {
  const lo = Math.max(a0, b0)
  const hi = Math.min(a1, b1)
  if (lo > hi) return 0
  return hi - lo + 1
}

function isFullInside(proj: { start: number; end: number }, work: { start: number; end: number }): boolean {
  return proj.start >= work.start && proj.end <= work.end
}

type BestPick = {
  index: number
  overlapMonths: number
  matchType: ProjectAssignmentMatchType
}

function findBestWorkForProject(pSpan: ProjectSpan, works: ResumeWorkExperienceDraft[]): BestPick | null {
  if (pSpan.kind === 'none') return null

  if (pSpan.kind === 'full') {
    let bestIdx = -1
    let bestOv = 0
    for (let wi = 0; wi < works.length; wi++) {
      const wSpan = parseWorkSpan(works[wi])
      if (!wSpan) continue
      const ov = overlapMonths(pSpan.start, pSpan.end, wSpan.start, wSpan.end)
      if (ov <= 0) continue
      if (ov > bestOv || (ov === bestOv && (bestIdx < 0 || wi < bestIdx))) {
        bestOv = ov
        bestIdx = wi
      }
    }
    if (bestOv > 0 && bestIdx >= 0) {
      const wSpan = parseWorkSpan(works[bestIdx]!)!
      const projLen = pSpan.end - pSpan.start + 1
      const exact = isFullInside(pSpan, wSpan) && bestOv === projLen
      return { index: bestIdx, overlapMonths: bestOv, matchType: exact ? 'exact' : 'overlap' }
    }
    for (let wi = 0; wi < works.length; wi++) {
      const wSpan = parseWorkSpan(works[wi])
      if (!wSpan) continue
      if (pSpan.start >= wSpan.start && pSpan.start <= wSpan.end) {
        return { index: wi, overlapMonths: 1, matchType: 'startOnly' }
      }
    }
    for (let wi = 0; wi < works.length; wi++) {
      const wSpan = parseWorkSpan(works[wi])
      if (!wSpan) continue
      if (pSpan.end >= wSpan.start && pSpan.end <= wSpan.end) {
        return { index: wi, overlapMonths: 1, matchType: 'endOnly' }
      }
    }
    return null
  }

  if (pSpan.kind === 'startOnly') {
    for (let wi = 0; wi < works.length; wi++) {
      const wSpan = parseWorkSpan(works[wi])
      if (!wSpan) continue
      if (pSpan.start >= wSpan.start && pSpan.start <= wSpan.end) {
        return { index: wi, overlapMonths: 1, matchType: 'startOnly' }
      }
    }
    return null
  }

  if (pSpan.kind === 'endOnly') {
    for (let wi = 0; wi < works.length; wi++) {
      const wSpan = parseWorkSpan(works[wi])
      if (!wSpan) continue
      if (pSpan.end >= wSpan.start && pSpan.end <= wSpan.end) {
        return { index: wi, overlapMonths: 1, matchType: 'endOnly' }
      }
    }
    return null
  }

  return null
}

function projectDedupeKey(p: ResumeProjectDraft): string {
  return `${p.projectName.trim()}|${p.projectRole.trim()}|${p.startDate.trim()}|${p.endDate.trim()}`
}

function cloneProject(p: ResumeProjectDraft): ResumeProjectDraft {
  return JSON.parse(JSON.stringify(p)) as ResumeProjectDraft
}

/**
 * 按项目时间与任职时间，将各 work 下的 projects 重新归属到「重叠月份最多」的 work。
 * 无可用项目时间则不移动；有日期但无法匹配任何任职区间则保留原 work 并标记 timeAssignmentUnmatched。
 */
export function reassignProjectsByWorkTime(works: ResumeWorkExperienceDraft[]): {
  works: ResumeWorkExperienceDraft[]
  logs: ProjectAssignmentLogRow[]
} {
  const nextWorks: ResumeWorkExperienceDraft[] = works.map((w) => ({
    ...w,
    projects: [] as ResumeProjectDraft[],
  }))

  type Entry = { project: ResumeProjectDraft; fromIdx: number }
  const entries: Entry[] = []
  works.forEach((w, wi) => {
    for (const p of w.projects) {
      entries.push({ project: cloneProject(p), fromIdx: wi })
    }
  })

  const keysByTarget = new Map<number, Set<string>>()
  const logs: ProjectAssignmentLogRow[] = []

  for (const { project, fromIdx } of entries) {
    const originalCompany = works[fromIdx]?.company?.trim() ?? ''
    const pSpan = parseProjectSpan(project)

    let targetIdx = fromIdx
    let matchType: ProjectAssignmentMatchType = 'unchanged'
    let overlapMonths = 0
    delete project.timeAssignmentUnmatched

    if (pSpan.kind === 'none') {
      matchType = 'unchanged'
    } else {
      const best = findBestWorkForProject(pSpan, works)
      if (best && best.overlapMonths > 0) {
        targetIdx = best.index
        overlapMonths = best.overlapMonths
        matchType = targetIdx === fromIdx ? 'unchanged' : best.matchType
      } else {
        matchType = 'unassigned'
        project.timeAssignmentUnmatched = true
      }
    }

    const key = projectDedupeKey(project)
    if (!keysByTarget.has(targetIdx)) keysByTarget.set(targetIdx, new Set())
    const set = keysByTarget.get(targetIdx)!
    if (set.has(key)) {
      logs.push({
        projectName: project.projectName,
        projectStartDate: project.startDate,
        projectEndDate: project.endDate,
        originalCompany,
        assignedCompany: nextWorks[targetIdx]?.company?.trim() ?? '',
        matchType: 'unchanged',
        overlapMonths: 0,
      })
      continue
    }
    set.add(key)
    nextWorks[targetIdx].projects.push(project)

    logs.push({
      projectName: project.projectName,
      projectStartDate: project.startDate,
      projectEndDate: project.endDate,
      originalCompany,
      assignedCompany: nextWorks[targetIdx]?.company?.trim() ?? '',
      matchType,
      overlapMonths,
    })
  }

  return { works: nextWorks, logs }
}

export function logResumeSmartImportProjectAssignmentSummary(logs: ProjectAssignmentLogRow[]): void {
  if (!import.meta.env.DEV || logs.length === 0) return
  // eslint-disable-next-line no-console
  console.log('[ResumeSmartImport] project assignment summary')
  // eslint-disable-next-line no-console
  console.table(logs)
}
