import { LEGACY_STORAGE_KEYS, STORAGE_KEYS } from '../constants/storageKeys'
import type { ResumeAssetDraft } from '../services/aiResumeParser'
import { getStorageData } from './storage'

type StoredWork = { id: string; companyName: string }
type StoredCore = { companyId: string; companyName: string; description: string }
type StoredAtom = { companyId: string; companyName: string; projectName?: string; statement: string }

function countWorksByCompany(rows: StoredWork[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const r of rows) {
    const k = (r.companyName ?? '').trim() || '(空公司名)'
    out[k] = (out[k] ?? 0) + 1
  }
  return out
}

function countCoresByCompany(cores: StoredCore[], works: StoredWork[]): Record<string, number> {
  const idToName = new Map(works.map((w) => [w.id, (w.companyName ?? '').trim() || '(空公司名)']))
  const out: Record<string, number> = {}
  for (const c of cores) {
    const fromId = idToName.get(c.companyId)
    const label = fromId ?? ((c.companyName ?? '').trim() || `(未知 companyId ${c.companyId})`)
    out[label] = (out[label] ?? 0) + 1
  }
  return out
}

function countAtomsByCompany(atoms: StoredAtom[], works: StoredWork[]): Record<string, number> {
  const idToName = new Map(works.map((w) => [w.id, (w.companyName ?? '').trim() || '(空公司名)']))
  const out: Record<string, number> = {}
  for (const a of atoms) {
    const fromId = idToName.get(a.companyId)
    const label = fromId ?? ((a.companyName ?? '').trim() || `(未知 companyId ${a.companyId})`)
    out[label] = (out[label] ?? 0) + 1
  }
  return out
}

/** 解析成功后：draft 工作经历摘要（仅 DEV） */
export function logResumeSmartImportDraftWorkSummary(draft: ResumeAssetDraft): void {
  if (!import.meta.env.DEV) return

  const tableRows = draft.workExperiences.map((w, index) => {
    const projectAtomicExperiencesTotal = w.projects.reduce((acc, p) => acc + p.atomicExperiences.length, 0)
    const projectCoreAchievementsTotal = w.projects.reduce((acc, p) => acc + p.coreAchievements.length, 0)
    return {
      index,
      company: w.company,
      title: w.title,
      startDate: w.startDate,
      endDate: w.endDate,
      'coreAchievements.length': w.coreAchievements.length,
      'atomicExperiences.length': w.atomicExperiences.length,
      'projects.length': w.projects.length,
      projectAtomicExperiencesTotal,
      projectCoreAchievementsTotal,
      'suggestedCapabilities.length': w.suggestedCapabilities.length,
      'suggestedResultTags.length': w.suggestedResultTags.length,
    }
  })

  // eslint-disable-next-line no-console
  console.log('[ResumeSmartImport] draft work summary')
  // eslint-disable-next-line no-console
  console.table(tableRows)
  // eslint-disable-next-line no-console
  console.log('[ResumeSmartImport] draft work summary — draft.workExperiences', draft.workExperiences)
}

/** 确认导入前：待导入摘要（仅 DEV） */
export function logResumeSmartImportBeforeImportSummary(draft: ResumeAssetDraft): void {
  if (!import.meta.env.DEV) return

  const perCompany = draft.workExperiences.map((w, i) => {
    const projectCoreTotal = w.projects.reduce((acc, p) => acc + p.coreAchievements.length, 0)
    const projectAtomTotal = w.projects.reduce((acc, p) => acc + p.atomicExperiences.length, 0)
    return {
      index: i,
      company: w.company,
      workCoreCount: w.coreAchievements.length,
      workAtomicCount: w.atomicExperiences.length,
      projectCount: w.projects.length,
      projectCoreTotal,
      projectAtomTotal,
    }
  })

  // eslint-disable-next-line no-console
  console.log('[ResumeSmartImport] before import summary', {
    workExperiencesLength: draft.workExperiences.length,
    perCompany,
  })
}

/** 导入成功后：localStorage 职业资产摘要（仅 DEV） */
export function logResumeSmartImportAfterImportStorageSummary(): void {
  if (!import.meta.env.DEV) return

  const works = getStorageData<StoredWork[]>(
    STORAGE_KEYS.workExperiences,
    [],
    [LEGACY_STORAGE_KEYS.workExperiences],
  )
  const cores = getStorageData<StoredCore[]>(
    STORAGE_KEYS.coreAchievements,
    [],
    [LEGACY_STORAGE_KEYS.coreAchievements],
  )
  const atoms = getStorageData<StoredAtom[]>(
    STORAGE_KEYS.atomicExperiences,
    [],
    [LEGACY_STORAGE_KEYS.atomicExperiences],
  )

  const withProject = atoms.filter((a) => (a.projectName ?? '').trim().length > 0).length
  const withoutProject = atoms.length - withProject

  // eslint-disable-next-line no-console
  console.log('[ResumeSmartImport] after import storage summary', {
    workExperiencesByCompany: countWorksByCompany(works),
    coreAchievementsByCompany: countCoresByCompany(cores, works),
    atomicExperiencesByCompany: countAtomsByCompany(atoms, works),
    atomicExperiencesWithProjectName: withProject,
    atomicExperiencesWithoutProjectName: withoutProject,
    totals: {
      workExperiences: works.length,
      coreAchievements: cores.length,
      atomicExperiences: atoms.length,
    },
  })
}
