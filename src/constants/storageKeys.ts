export const STORAGE_KEYS = {
  personalInfo: 'personalInfo',
  workExperiences: 'workExperiences',
  coreAchievements: 'coreAchievements',
  atomicExperiences: 'atomicExperiences',
  abilityConfigs: 'abilityConfigs',
  resultTagConfigs: 'resultTagConfigs',
  educationExperiences: 'educationExperiences',
  /** 用户自定义 JD 匹配关键词（覆盖默认 matchRules.json 中的同名能力） */
  matchRulesUserOverride: 'matchRulesUserOverride',
  /** 简历生成器公司区块排序（与备份中的 resumeVersions.sectionOrder 对应） */
  resumeSectionOrder: 'resume_builder_section_order',
  /** 预留：多版本简历快照等 */
  resumeVersions: 'resumeVersions',
  /** 可选 AI 能力（用户本地配置，不上传服务器） */
  aiProvider: 'aiProvider',
  aiApiKey: 'aiApiKey',
  aiBaseUrl: 'aiBaseUrl',
  aiModel: 'aiModel',
} as const

export const LEGACY_STORAGE_KEYS = {
  personalInfo: 'career-asset.personal-info',
  workExperiences: 'career-asset.work-experiences',
  coreAchievements: 'career-asset.key-achievements',
  atomicExperiences: 'career-asset.atomic-experiences',
  abilityConfigs: 'career-asset.capabilities',
} as const

