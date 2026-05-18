import { LEGACY_STORAGE_KEYS, STORAGE_KEYS } from '../constants/storageKeys'
import {
  type ResumeAssetDraft,
  type ResumeAtomicLineDraft,
  type ResumeProjectDraft,
  type ResumeWorkExperienceDraft,
} from '../services/aiResumeParser'
import { generateAtomicExperienceName } from './generateAtomicExperienceName'
import { normalizePersonalInfoFromStorage, type StoredPersonalInfo } from './personalInfoStorage'
import { getStorageData, setStorageData } from './storage'

/** 与 WorkExperiencePage / localStorage 一致 */
type StoredWorkExperience = {
  id: string
  companyName: string
  isInternship: boolean
  startTime: string
  endTime: string
  department: string
  position: string
  roleSummary: string
  displayStructureType: '能力结构' | '项目结构' | '简单 bullet point'
  isVisible: boolean
}

type StoredEducation = {
  id: string
  schoolName: string
  degree: string
  major: string
  startTime: string
  endTime: string
  note: string
}

type StoredKeyAchievement = {
  id: string
  companyId: string
  companyName: string
  description: string
  showInResume?: boolean
}

type StoredAtomicExperience = {
  id: string
  name: string
  companyId: string
  companyName: string
  projectName: string
  /** 项目附属字段，可选（旧数据可能无） */
  projectRole?: string
  projectStartDate?: string
  projectEndDate?: string
  primaryCapability: string
  secondaryCapabilities: string[]
  resultTag: string
  statement: string
}

type StoredCapability = {
  id: string
  name: string
  description: string
  useAsResumeModule: boolean
}

type StoredResultTag = {
  id: string
  name: string
}

export type ResumeDraftImportStats = {
  addedWork: number
  addedEducation: number
  addedCoreAchievements: number
  addedAtomicExperiences: number
  addedCapabilities: number
  addedResultTags: number
  /** 原子经历因 companyId+statement 重复被跳过 */
  skippedDuplicateAtomicExperiences: number
  /** 教育/工作/核心成果/能力标签/结果标签等重复跳过（不含原子经历） */
  skippedDuplicatesOther: number
  /** skippedDuplicateAtomicExperiences + skippedDuplicatesOther */
  skippedDuplicates: number
}

const SNAPSHOT_KEYS = [
  STORAGE_KEYS.personalInfo,
  STORAGE_KEYS.educationExperiences,
  STORAGE_KEYS.workExperiences,
  STORAGE_KEYS.coreAchievements,
  STORAGE_KEYS.atomicExperiences,
  STORAGE_KEYS.abilityConfigs,
  STORAGE_KEYS.resultTagConfigs,
] as const

function readSnapshot(): Record<string, string | null> {
  const out: Record<string, string | null> = {}
  for (const k of SNAPSHOT_KEYS) {
    try {
      out[k] = localStorage.getItem(k)
    } catch {
      out[k] = null
    }
  }
  return out
}

function restoreSnapshot(snap: Record<string, string | null>) {
  for (const k of SNAPSHOT_KEYS) {
    const v = snap[k]
    try {
      if (v === null) localStorage.removeItem(k)
      else localStorage.setItem(k, v)
    } catch {
      // ignore
    }
  }
}

function norm(s: string): string {
  return s.trim().toLowerCase()
}

function splitCommaList(raw: string): string[] {
  return raw
    .split(/[，,]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function mergeUniqueStrings(existing: string[], incoming: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const x of [...existing, ...incoming]) {
    const t = x.trim()
    if (!t) continue
    const k = norm(t)
    if (seen.has(k)) continue
    seen.add(k)
    out.push(t)
  }
  return out
}

function mergePersonal(local: StoredPersonalInfo, draft: ResumeAssetDraft['personalInfo']): StoredPersonalInfo {
  const fill = (loc: string, incoming: string) => (loc.trim() ? loc : incoming.trim())

  const toolMerged = mergeUniqueStrings(splitCommaList(local.toolSkills), draft.toolSkills)
  const langMerged = mergeUniqueStrings(splitCommaList(local.languageSkills), draft.languages)
  const certMerged = mergeUniqueStrings(splitCommaList(local.professionalCerts), draft.certifications)

  return {
    name: fill(local.name, draft.name),
    phone: fill(local.phone, draft.phone),
    email: fill(local.email, draft.email),
    intro: fill(local.intro, draft.summary),
    toolSkills: toolMerged.join('，'),
    languageSkills: langMerged.join('，'),
    professionalCerts: certMerged.join('，'),
    avatarBase64: local.avatarBase64.trim() ? local.avatarBase64 : '',
  }
}

function dedupeNameReason(
  items: { name: string; reason: string }[],
): { name: string; reason: string }[] {
  const map = new Map<string, string>()
  for (const it of items) {
    const n = it.name.trim()
    if (!n) continue
    if (!map.has(n)) map.set(n, (it.reason ?? '').trim())
  }
  return [...map.entries()].map(([name, reason]) => ({ name, reason }))
}

function collectAllCapabilitySuggestions(draft: ResumeAssetDraft): { name: string; reason: string }[] {
  const raw: { name: string; reason: string }[] = [...draft.suggestedCapabilities]
  for (const w of draft.workExperiences) {
    raw.push(...w.suggestedCapabilities)
    for (const row of w.atomicExperiences) {
      raw.push(...(row.suggestedCapabilities ?? []))
    }
    for (const p of w.projects) {
      raw.push(...(p.suggestedCapabilities ?? []))
      for (const row of p.atomicExperiences) {
        raw.push(...(row.suggestedCapabilities ?? []))
      }
    }
  }
  return dedupeNameReason(raw)
}

function collectAllResultTagSuggestions(draft: ResumeAssetDraft): { name: string; reason: string }[] {
  const raw: { name: string; reason: string }[] = [...draft.suggestedResultTags]
  for (const w of draft.workExperiences) {
    raw.push(...w.suggestedResultTags)
    for (const row of w.atomicExperiences) {
      raw.push(...(row.suggestedResultTags ?? []))
    }
    for (const p of w.projects) {
      raw.push(...(p.suggestedResultTags ?? []))
      for (const row of p.atomicExperiences) {
        raw.push(...(row.suggestedResultTags ?? []))
      }
    }
  }
  return dedupeNameReason(raw)
}

function workKeyDraft(w: ResumeWorkExperienceDraft): string {
  return `${norm(w.company)}|${norm(w.title)}|${norm(w.startDate)}|${norm(w.endDate)}`
}

function workKeyStored(w: StoredWorkExperience): string {
  return `${norm(w.companyName)}|${norm(w.position)}|${norm(w.startTime)}|${norm(w.endTime)}`
}

function eduKeyFromDraft(e: ResumeAssetDraft['educationExperiences'][number]): string {
  return `${norm(e.school)}|${norm(e.degree)}|${norm(e.major)}|${norm(e.startDate)}|${norm(e.endDate)}`
}

function eduKeyFromStored(e: StoredEducation): string {
  return `${norm(e.schoolName)}|${norm(e.degree)}|${norm(e.major)}|${norm(e.startTime)}|${norm(e.endTime)}`
}

function coreDedupeKey(companyName: string, statement: string): string {
  return `${norm(companyName)}@@${norm(statement)}`
}

const UNCATEGORIZED_CAPABILITY = '未分类'
const UNCATEGORIZED_RESULT_TAG = '未分类'

/** 工作经历 id + 草稿公司名 + statement，避免跨公司或错误合并 workId 时误判 */
function atomDedupeKey(companyId: string, companyNameFromDraft: string, statement: string): string {
  return `${companyId}@@${norm(companyNameFromDraft)}@@${norm(statement)}`
}

function isStrongWorkFields(w: ResumeWorkExperienceDraft): boolean {
  return Boolean(
    w.company?.trim() && w.title?.trim() && w.startDate?.trim() && w.endDate?.trim(),
  )
}

function tryResolveExistingWorkId(
  w: ResumeWorkExperienceDraft,
  workKeyToId: Map<string, string>,
  works: StoredWorkExperience[],
): string | null {
  if (!isStrongWorkFields(w)) return null
  const k = workKeyDraft(w)
  const id = workKeyToId.get(k) ?? null
  if (!id) return null
  const found = works.find((x) => x.id === id)
  if (!found) return null
  if (norm(found.companyName) !== norm(w.company.trim())) return null
  return id
}

function ensureUncategorizedCapability(
  caps: StoredCapability[],
  capNameSet: Set<string>,
): void {
  if (capNameSet.has(UNCATEGORIZED_CAPABILITY)) return
  caps.push({
    id: crypto.randomUUID(),
    name: UNCATEGORIZED_CAPABILITY,
    description: '',
    useAsResumeModule: true,
  })
  capNameSet.add(UNCATEGORIZED_CAPABILITY)
}

function ensureUncategorizedResultTag(resultTags: StoredResultTag[], tagNameSet: Set<string>): void {
  if (tagNameSet.has(UNCATEGORIZED_RESULT_TAG)) return
  resultTags.push({ id: crypto.randomUUID(), name: UNCATEGORIZED_RESULT_TAG })
  tagNameSet.add(UNCATEGORIZED_RESULT_TAG)
}

/** 将 AI 建议首条的 name 映射到系统已有标签名（精确或忽略大小写），未命中返回 null */
function mapFirstSuggestionNameToSystem(
  suggestions: { name: string }[] | undefined,
  nameSet: Set<string>,
  orderedNames: string[],
): string | null {
  const raw = suggestions?.[0]?.name?.trim()
  if (!raw) return null
  if (nameSet.has(raw)) return raw
  const rlow = norm(raw)
  for (const n of orderedNames) {
    if (!nameSet.has(n)) continue
    if (norm(n) === rlow) return n
  }
  return null
}

function resolveImportedAtomPrimaryCapability(
  atom: ResumeAtomicLineDraft,
  project: ResumeProjectDraft | undefined,
  capNameSet: Set<string>,
  orderedCapNames: string[],
): string {
  let v = mapFirstSuggestionNameToSystem(atom.suggestedCapabilities, capNameSet, orderedCapNames)
  if (v) return v
  v = mapFirstSuggestionNameToSystem(project?.suggestedCapabilities, capNameSet, orderedCapNames)
  if (v) return v
  return UNCATEGORIZED_CAPABILITY
}

function resolveImportedAtomResultTag(
  atom: ResumeAtomicLineDraft,
  project: ResumeProjectDraft | undefined,
  tagNameSet: Set<string>,
  orderedTagNames: string[],
): string {
  let v = mapFirstSuggestionNameToSystem(atom.suggestedResultTags, tagNameSet, orderedTagNames)
  if (v) return v
  v = mapFirstSuggestionNameToSystem(project?.suggestedResultTags, tagNameSet, orderedTagNames)
  if (v) return v
  return UNCATEGORIZED_RESULT_TAG
}

/**
 * 将简历解析草稿安全追加写入本地职业资产（不覆盖已有标量字段；列表合并去重；记录级去重后追加）。
 * 失败时尽力恢复快照，避免半导入。
 */
export function executeResumeDraftImport(draft: ResumeAssetDraft): ResumeDraftImportStats {
  const snapshot = readSnapshot()
  let restored = false

  try {
    const stats: ResumeDraftImportStats = {
      addedWork: 0,
      addedEducation: 0,
      addedCoreAchievements: 0,
      addedAtomicExperiences: 0,
      addedCapabilities: 0,
      addedResultTags: 0,
      skippedDuplicateAtomicExperiences: 0,
      skippedDuplicatesOther: 0,
      skippedDuplicates: 0,
    }

    const personalRaw = getStorageData<Record<string, unknown>>(
      STORAGE_KEYS.personalInfo,
      {},
      [LEGACY_STORAGE_KEYS.personalInfo],
    )
    let personal = normalizePersonalInfoFromStorage(personalRaw)

    let educations = [...getStorageData<StoredEducation[]>(STORAGE_KEYS.educationExperiences, [])]
    let works = [
      ...getStorageData<StoredWorkExperience[]>(
        STORAGE_KEYS.workExperiences,
        [],
        [LEGACY_STORAGE_KEYS.workExperiences],
      ),
    ]
    let cores = [
      ...getStorageData<StoredKeyAchievement[]>(
        STORAGE_KEYS.coreAchievements,
        [],
        [LEGACY_STORAGE_KEYS.coreAchievements],
      ),
    ]
    let atoms = [
      ...getStorageData<StoredAtomicExperience[]>(
        STORAGE_KEYS.atomicExperiences,
        [],
        [LEGACY_STORAGE_KEYS.atomicExperiences],
      ),
    ]
    let caps = [
      ...getStorageData<StoredCapability[]>(
        STORAGE_KEYS.abilityConfigs,
        [],
        [LEGACY_STORAGE_KEYS.abilityConfigs],
      ),
    ]
    let resultTags = [...getStorageData<StoredResultTag[]>(STORAGE_KEYS.resultTagConfigs, [])]

    if (caps.length === 0) {
      caps.push({
        id: crypto.randomUUID(),
        name: '项目管理',
        description: '',
        useAsResumeModule: true,
      })
    }
    if (resultTags.length === 0) {
      resultTags.push({ id: crypto.randomUUID(), name: '增长' })
    }

    const capNameSet = new Set(caps.map((c) => c.name.trim()).filter(Boolean))
    const tagNameSet = new Set(resultTags.map((t) => t.name.trim()).filter(Boolean))

    for (const { name, reason } of collectAllCapabilitySuggestions(draft)) {
      const n = name.trim()
      if (!n) continue
      if (capNameSet.has(n)) {
        stats.skippedDuplicatesOther += 1
        continue
      }
      caps.push({
        id: crypto.randomUUID(),
        name: n,
        description: reason.trim(),
        useAsResumeModule: true,
      })
      capNameSet.add(n)
      stats.addedCapabilities += 1
    }

    for (const { name } of collectAllResultTagSuggestions(draft)) {
      const n = name.trim()
      if (!n) continue
      if (tagNameSet.has(n)) {
        stats.skippedDuplicatesOther += 1
        continue
      }
      resultTags.push({ id: crypto.randomUUID(), name: n })
      tagNameSet.add(n)
      stats.addedResultTags += 1
    }

    ensureUncategorizedCapability(caps, capNameSet)
    ensureUncategorizedResultTag(resultTags, tagNameSet)
    let orderedCapNames = caps.map((c) => c.name)
    let orderedTagNames = resultTags.map((t) => t.name)

    personal = mergePersonal(personal, draft.personalInfo)

    const eduKeys = new Set(educations.map(eduKeyFromStored))
    for (const e of draft.educationExperiences) {
      const k = eduKeyFromDraft(e)
      if (eduKeys.has(k)) {
        stats.skippedDuplicatesOther += 1
        continue
      }
      eduKeys.add(k)
      educations.push({
        id: crypto.randomUUID(),
        schoolName: e.school.trim(),
        degree: e.degree.trim(),
        major: e.major.trim(),
        startTime: e.startDate.trim(),
        endTime: e.endDate.trim(),
        note: '',
      })
      stats.addedEducation += 1
    }

    const workKeyToId = new Map<string, string>()
    for (const w of works) {
      workKeyToId.set(workKeyStored(w), w.id)
    }

    const coreKeys = new Set(cores.map((c) => coreDedupeKey(c.companyName, c.description)))
    const atomKeys = new Set(
      atoms.map((a) => atomDedupeKey(a.companyId, (a.companyName ?? '').trim(), a.statement)),
    )

    const companyImportSummaryRows: {
      index: number
      company: string
      resolvedWorkId: string
      createdNewWork: boolean
      workCoreAchievementsInput: number
      workAtomicExperiencesInput: number
      projectCount: number
      projectCoreAchievementsInput: number
      projectAtomicExperiencesInput: number
      addedCoreAchievements: number
      addedAtomicExperiences: number
      skippedDuplicateCoreAchievements: number
      skippedDuplicateAtomicExperiences: number
    }[] = []

    for (const [index, w] of draft.workExperiences.entries()) {
      const companyName = w.company.trim()
      let workId = tryResolveExistingWorkId(w, workKeyToId, works)
      let createdNewWork = false
      if (!workId) {
        createdNewWork = true
        const id = crypto.randomUUID()
        const row: StoredWorkExperience = {
          id,
          companyName,
          isInternship: false,
          startTime: w.startDate.trim(),
          endTime: w.endDate.trim(),
          department: '',
          position: w.title.trim(),
          roleSummary: w.description.trim(),
          displayStructureType: '能力结构',
          isVisible: true,
        }
        works.push(row)
        workId = id
        if (isStrongWorkFields(w)) {
          workKeyToId.set(workKeyStored(row), id)
        }
        stats.addedWork += 1
      }

      const workCoreAchievementsInput = w.coreAchievements.length
      const workAtomicExperiencesInput = w.atomicExperiences.length
      const projectCount = w.projects.length
      const projectCoreAchievementsInput = w.projects.reduce((acc, p) => acc + p.coreAchievements.length, 0)
      const projectAtomicExperiencesInput = w.projects.reduce((acc, p) => acc + p.atomicExperiences.length, 0)

      let addedCoreAchievements = 0
      let skippedDuplicateCoreAchievements = 0
      let addedAtomicExperiences = 0
      let skippedDuplicateAtomicExperiences = 0

      for (const row of w.coreAchievements) {
        const st = row.statement.trim()
        if (!st) continue
        const key = coreDedupeKey(companyName, st)
        if (coreKeys.has(key)) {
          stats.skippedDuplicatesOther += 1
          skippedDuplicateCoreAchievements += 1
          continue
        }
        coreKeys.add(key)
        cores.push({
          id: crypto.randomUUID(),
          companyId: workId,
          companyName,
          description: st,
          showInResume: true,
        })
        stats.addedCoreAchievements += 1
        addedCoreAchievements += 1
      }

      for (const p of w.projects) {
        for (const row of p.coreAchievements) {
          const st = row.statement.trim()
          if (!st) continue
          const key = coreDedupeKey(companyName, st)
          if (coreKeys.has(key)) {
            stats.skippedDuplicatesOther += 1
            skippedDuplicateCoreAchievements += 1
            continue
          }
          coreKeys.add(key)
          cores.push({
            id: crypto.randomUUID(),
            companyId: workId,
            companyName,
            description: st,
            showInResume: true,
          })
          stats.addedCoreAchievements += 1
          addedCoreAchievements += 1
        }
      }

      const pushAtom = (
        row: ResumeAtomicLineDraft,
        projectCtx: { project: ResumeProjectDraft } | null,
      ) => {
        const st = row.statement.trim()
        if (!st) return
        const key = atomDedupeKey(workId, companyName, st)
        if (atomKeys.has(key)) {
          stats.skippedDuplicateAtomicExperiences += 1
          skippedDuplicateAtomicExperiences += 1
          return
        }
        atomKeys.add(key)
        const primaryCap = resolveImportedAtomPrimaryCapability(row, projectCtx?.project, capNameSet, orderedCapNames)
        const resultTag = resolveImportedAtomResultTag(row, projectCtx?.project, tagNameSet, orderedTagNames)
        const proj = projectCtx?.project
        const pn = proj?.projectName.trim() ?? ''
        const pr = proj?.projectRole.trim() ?? ''
        const psd = proj?.startDate.trim() ?? ''
        const ped = proj?.endDate.trim() ?? ''
        const atomRow: StoredAtomicExperience = {
          id: crypto.randomUUID(),
          name: generateAtomicExperienceName(st),
          companyId: workId,
          companyName,
          projectName: pn,
          primaryCapability: primaryCap,
          secondaryCapabilities: [],
          resultTag,
          statement: st,
        }
        if (pn) {
          atomRow.projectRole = pr || undefined
          atomRow.projectStartDate = psd || undefined
          atomRow.projectEndDate = ped || undefined
        }
        atoms.push(atomRow)
        stats.addedAtomicExperiences += 1
        addedAtomicExperiences += 1
      }

      for (const row of w.atomicExperiences) {
        pushAtom(row, null)
      }

      for (const p of w.projects) {
        for (const row of p.atomicExperiences) {
          pushAtom(row, { project: p })
        }
      }

      if (import.meta.env.DEV) {
        companyImportSummaryRows.push({
          index,
          company: companyName,
          resolvedWorkId: workId,
          createdNewWork,
          workCoreAchievementsInput,
          workAtomicExperiencesInput,
          projectCount,
          projectCoreAchievementsInput,
          projectAtomicExperiencesInput,
          addedCoreAchievements,
          addedAtomicExperiences,
          skippedDuplicateCoreAchievements,
          skippedDuplicateAtomicExperiences,
        })
      }
    }

    if (import.meta.env.DEV && companyImportSummaryRows.length > 0) {
      // eslint-disable-next-line no-console
      console.log('[resumeDraftImport] company import summary')
      // eslint-disable-next-line no-console
      console.table(companyImportSummaryRows)
    }

    stats.skippedDuplicates = stats.skippedDuplicateAtomicExperiences + stats.skippedDuplicatesOther

    setStorageData(STORAGE_KEYS.abilityConfigs, caps)
    setStorageData(STORAGE_KEYS.resultTagConfigs, resultTags)
    setStorageData(STORAGE_KEYS.workExperiences, works)
    setStorageData(STORAGE_KEYS.personalInfo, personal)
    setStorageData(STORAGE_KEYS.educationExperiences, educations)
    setStorageData(STORAGE_KEYS.coreAchievements, cores)
    setStorageData(STORAGE_KEYS.atomicExperiences, atoms)

    return stats
  } catch {
    if (!restored) {
      restoreSnapshot(snapshot)
      restored = true
    }
    throw new Error('导入失败，请检查解析结果后重试。')
  }
}
