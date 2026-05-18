/** 个人信息在 localStorage 中的形状（与旧版字段兼容读取，不保留已废弃字段）。 */
export type StoredPersonalInfo = {
  name: string
  avatarBase64: string
  phone: string
  email: string
  intro: string
  toolSkills: string
  languageSkills: string
  professionalCerts: string
}

export const EMPTY_PERSONAL_INFO: StoredPersonalInfo = {
  name: '',
  avatarBase64: '',
  phone: '',
  email: '',
  intro: '',
  toolSkills: '',
  languageSkills: '',
  professionalCerts: '',
}

/** 从任意 JSON 对象还原为当前字段；忽略 dataSkills、dataAnalysisAbility 等已废弃键。 */
export function normalizePersonalInfoFromStorage(raw: unknown): StoredPersonalInfo {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    name: typeof r.name === 'string' ? r.name : '',
    avatarBase64: typeof r.avatarBase64 === 'string' ? r.avatarBase64 : '',
    phone: typeof r.phone === 'string' ? r.phone : '',
    email: typeof r.email === 'string' ? r.email : '',
    intro: typeof r.intro === 'string' ? r.intro : '',
    toolSkills: typeof r.toolSkills === 'string' ? r.toolSkills : '',
    languageSkills: typeof r.languageSkills === 'string' ? r.languageSkills : '',
    professionalCerts: typeof r.professionalCerts === 'string' ? r.professionalCerts : '',
  }
}

const splitTags = (raw: string) =>
  raw
    .split(/[，,]/)
    .map((item) => item.trim())
    .filter(Boolean)

/** 简历「能力标签」区：工具技能 → 语言能力 → 专业认证；仅返回有内容的行（用于预览/PDF）。 */
export function getPersonalResumeSkillLines(personal: StoredPersonalInfo | Record<string, unknown>): {
  label: string
  value: string
}[] {
  const p = personal as Record<string, unknown>
  const tool = typeof p.toolSkills === 'string' ? p.toolSkills : ''
  const lang = typeof p.languageSkills === 'string' ? p.languageSkills : ''
  const certs = typeof p.professionalCerts === 'string' ? p.professionalCerts : ''
  const lines: { label: string; value: string }[] = []
  const t1 = splitTags(tool).join(' ｜ ')
  if (t1) lines.push({ label: '工具技能', value: t1 })
  const t2 = splitTags(lang).join(' ｜ ')
  if (t2) lines.push({ label: '语言能力', value: t2 })
  const t3 = splitTags(certs).join(' ｜ ')
  if (t3) lines.push({ label: '专业认证', value: t3 })
  return lines
}
