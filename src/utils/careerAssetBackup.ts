import { LEGACY_STORAGE_KEYS, STORAGE_KEYS } from '../constants/storageKeys'
import { setStorageData } from './storage'

export const CAREER_ASSET_BACKUP_FILENAME = 'career-asset-backup.json'

export type CareerAssetBackupV1 = {
  version: 1
  exportedAt: string
  personalInfo?: unknown
  workExperiences?: unknown
  coreAchievements?: unknown
  atomicExperiences?: unknown
  /** 对应本地 abilityConfigs */
  abilityTags?: unknown
  /** 对应本地 resultTagConfigs */
  resultTags?: unknown
  educationExperiences?: unknown
  /** 简历相关：如 sectionOrder；可扩展 */
  resumeVersions?: { sectionOrder?: string[]; [key: string]: unknown } | null
  /** 用户层匹配规则覆盖（可选） */
  matchRules?: Record<string, string[]> | null
}

const readRaw = (key: string): string | null => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const parseJsonOrNull = <T>(raw: string | null): T | null => {
  if (raw == null || raw === '') return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

/**
 * 构建职业资产备份 JSON。
 * 注意：故意不包含 aiProvider / aiApiKey / aiBaseUrl / aiModel 等本地 AI 私密配置，避免随备份泄露。
 */
export function buildCareerAssetBackup(): CareerAssetBackupV1 {
  const sectionOrder = parseJsonOrNull<string[]>(readRaw(STORAGE_KEYS.resumeSectionOrder))
  const resumeVersionsBlob = parseJsonOrNull<unknown>(readRaw(STORAGE_KEYS.resumeVersions))
  const matchRulesOverride = parseJsonOrNull<Record<string, string[]>>(readRaw(STORAGE_KEYS.matchRulesUserOverride))

  const resumeVersions =
    sectionOrder != null || resumeVersionsBlob != null
      ? {
          ...(typeof resumeVersionsBlob === 'object' && resumeVersionsBlob !== null ? (resumeVersionsBlob as object) : {}),
          ...(sectionOrder != null ? { sectionOrder } : {}),
        }
      : null

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    personalInfo: parseJsonOrNull(readRaw(STORAGE_KEYS.personalInfo)) ?? parseJsonOrNull(readRaw(LEGACY_STORAGE_KEYS.personalInfo)),
    workExperiences:
      parseJsonOrNull(readRaw(STORAGE_KEYS.workExperiences)) ?? parseJsonOrNull(readRaw(LEGACY_STORAGE_KEYS.workExperiences)),
    coreAchievements:
      parseJsonOrNull(readRaw(STORAGE_KEYS.coreAchievements)) ?? parseJsonOrNull(readRaw(LEGACY_STORAGE_KEYS.coreAchievements)),
    atomicExperiences:
      parseJsonOrNull(readRaw(STORAGE_KEYS.atomicExperiences)) ?? parseJsonOrNull(readRaw(LEGACY_STORAGE_KEYS.atomicExperiences)),
    abilityTags: parseJsonOrNull(readRaw(STORAGE_KEYS.abilityConfigs)) ?? parseJsonOrNull(readRaw(LEGACY_STORAGE_KEYS.abilityConfigs)),
    resultTags: parseJsonOrNull(readRaw(STORAGE_KEYS.resultTagConfigs)),
    educationExperiences: parseJsonOrNull(readRaw(STORAGE_KEYS.educationExperiences)),
    resumeVersions,
    matchRules: matchRulesOverride && Object.keys(matchRulesOverride).length > 0 ? matchRulesOverride : null,
  }
}

export function downloadCareerAssetBackup(): void {
  const data = buildCareerAssetBackup()
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = CAREER_ASSET_BACKUP_FILENAME
  a.click()
  URL.revokeObjectURL(url)
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string')

export function validateCareerAssetBackup(raw: unknown): { ok: true; data: CareerAssetBackupV1 } | { ok: false; errors: string[] } {
  const errors: string[] = []
  if (!isPlainObject(raw)) {
    errors.push('根节点必须是 JSON 对象')
    return { ok: false, errors }
  }
  const version = raw.version
  if (version !== undefined && version !== 1) {
    errors.push(`不支持的备份版本: ${String(version)}（当前仅支持 version: 1）`)
  }

  const checkArray = (label: string, v: unknown) => {
    if (v === undefined) return
    if (!Array.isArray(v)) errors.push(`${label} 应为数组或省略`)
  }
  const checkObject = (label: string, v: unknown) => {
    if (v === undefined) return
    if (!isPlainObject(v) && v !== null) errors.push(`${label} 应为对象或 null`)
  }

  checkObject('personalInfo', raw.personalInfo)
  checkArray('workExperiences', raw.workExperiences)
  checkArray('coreAchievements', raw.coreAchievements)
  checkArray('atomicExperiences', raw.atomicExperiences)
  checkArray('abilityTags', raw.abilityTags)
  checkArray('resultTags', raw.resultTags)
  checkArray('educationExperiences', raw.educationExperiences)
  if (raw.resumeVersions !== undefined && raw.resumeVersions !== null && !isPlainObject(raw.resumeVersions)) {
    errors.push('resumeVersions 应为对象或 null')
  }
  if (raw.matchRules !== undefined && raw.matchRules !== null) {
    if (!isPlainObject(raw.matchRules)) errors.push('matchRules 应为对象或 null')
    else {
      for (const [k, v] of Object.entries(raw.matchRules)) {
        if (!isStringArray(v)) errors.push(`matchRules.${k} 应为字符串数组`)
      }
    }
  }

  if (errors.length) return { ok: false, errors }
  return { ok: true, data: raw as CareerAssetBackupV1 }
}

export function applyCareerAssetBackup(data: CareerAssetBackupV1): void {
  if (data.personalInfo !== undefined && data.personalInfo !== null) {
    setStorageData(STORAGE_KEYS.personalInfo, data.personalInfo)
  }
  if (Array.isArray(data.workExperiences)) setStorageData(STORAGE_KEYS.workExperiences, data.workExperiences)
  if (Array.isArray(data.coreAchievements)) setStorageData(STORAGE_KEYS.coreAchievements, data.coreAchievements)
  if (Array.isArray(data.atomicExperiences)) setStorageData(STORAGE_KEYS.atomicExperiences, data.atomicExperiences)
  if (Array.isArray(data.abilityTags)) setStorageData(STORAGE_KEYS.abilityConfigs, data.abilityTags)
  if (Array.isArray(data.resultTags)) setStorageData(STORAGE_KEYS.resultTagConfigs, data.resultTags)
  if (Array.isArray(data.educationExperiences)) setStorageData(STORAGE_KEYS.educationExperiences, data.educationExperiences)

  if (data.resumeVersions && isPlainObject(data.resumeVersions)) {
    const { sectionOrder, ...rest } = data.resumeVersions as { sectionOrder?: string[]; [k: string]: unknown }
    if (Array.isArray(sectionOrder)) setStorageData(STORAGE_KEYS.resumeSectionOrder, sectionOrder)
    if (Object.keys(rest).length > 0) setStorageData(STORAGE_KEYS.resumeVersions, rest)
  }

  if (data.matchRules === null) {
    localStorage.removeItem(STORAGE_KEYS.matchRulesUserOverride)
  } else if (isPlainObject(data.matchRules)) {
    const cleaned: Record<string, string[]> = {}
    for (const [k, v] of Object.entries(data.matchRules)) {
      if (isStringArray(v)) cleaned[k] = v
    }
    if (Object.keys(cleaned).length > 0) setStorageData(STORAGE_KEYS.matchRulesUserOverride, cleaned)
    else localStorage.removeItem(STORAGE_KEYS.matchRulesUserOverride)
  }
}
