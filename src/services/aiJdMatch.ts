export type AiJdCapabilityRecommendation = { name: string; reason: string }
export type AiJdAtomicRecommendation = { id: string; reason: string }
export type AiJdCoreAchievementRecommendation = { id: string; reason: string }

export type AiJdMatchResult = {
  recommendedCapabilities: AiJdCapabilityRecommendation[]
  recommendedCoreAchievements: AiJdCoreAchievementRecommendation[]
  recommendedAtomicExperiences: AiJdAtomicRecommendation[]
  summary: string
}

export class AiJdMatchParseError extends Error {
  constructor(message = 'AI 返回格式异常，请重试或调整 JD。') {
    super(message)
    this.name = 'AiJdMatchParseError'
  }
}

export type JdMatchPromptPayload = {
  targetRole: string
  jdText: string
  capabilities: string[]
  atomicExperiences: {
    id: string
    companyName: string
    primaryCapability: string
    secondaryCapabilities: string[]
    projectName: string
    name: string
    statement: string
  }[]
  companies: {
    id: string
    companyName: string
    position: string
    department: string
    timeRange: string
    roleSummary: string
    displayStructureType: string
  }[]
  coreAchievements: { id: string; companyId: string; companyName: string; description: string }[]
}

const MAX_STATEMENT_LEN = 480

function clip(text: string, max: number) {
  const t = text.trim()
  if (t.length <= max) return t
  return `${t.slice(0, max)}…`
}

export function buildJdMatchPrompt(payload: JdMatchPromptPayload): string {
  const capsJson = JSON.stringify(payload.capabilities, null, 0)
  const companiesJson = JSON.stringify(payload.companies, null, 2)
  const atomsForPrompt = payload.atomicExperiences.map((a) => ({
    id: a.id,
    companyName: a.companyName,
    primaryCapability: a.primaryCapability,
    secondaryCapabilities: a.secondaryCapabilities,
    projectName: a.projectName,
    name: a.name,
    statement: clip(a.statement, MAX_STATEMENT_LEN),
  }))
  const atomsJson = JSON.stringify(atomsForPrompt, null, 2)
  const coresJson = JSON.stringify(payload.coreAchievements, null, 2)

  return `你是资深招聘与简历顾问。根据「目标岗位」「岗位 JD」与候选人结构化数据，推荐最适合写入简历的「能力模块」「核心成果」与「原子经历」。

硬性规则：
1. 只输出一个 JSON 对象，不要 Markdown、不要代码围栏、不要任何 JSON 以外的解释性文字或前后缀。
2. recommendedCapabilities 中每项的 name 必须**与下列能力名称列表中的某一项完全一致**（含标点与空格，逐字匹配）。
3. recommendedCoreAchievements 中每项的 id 必须**与下列核心成果列表中某一项的 id 完全一致**。
4. recommendedAtomicExperiences 中每项的 id 必须**与下列原子经历列表中某一项的 id 完全一致**。
5. 推荐数量合理即可（能力模块建议不超过 8 个，核心成果建议不超过 20 条，原子经历建议不超过 25 条），按匹配度从高到低排列。
6. 每条推荐必须给出简洁的中文 reason（与岗位/JD 的关联）。
7. summary 用 1～3 句中文概括整体推荐思路。

【目标岗位】
${payload.targetRole.trim() || '（未填写）'}

【岗位 JD】
${payload.jdText.trim() || '（未填写）'}

【能力名称列表】（name 只能从中选择）
${capsJson}

【工作经历 / 公司信息】
${companiesJson}

【核心成果】（recommendedCoreAchievements 的 id 必须从中选择；若列表为空则 recommendedCoreAchievements 输出 []）
${coresJson}

【原子经历】（id 必须从中选择）
${atomsJson}

【输出 JSON 结构】
{
  "recommendedCapabilities": [
    { "name": "能力名称（与列表完全一致）", "reason": "推荐理由" }
  ],
  "recommendedCoreAchievements": [
    { "id": "achievement-id", "reason": "推荐理由" }
  ],
  "recommendedAtomicExperiences": [
    { "id": "原子经历 id", "reason": "推荐理由" }
  ],
  "summary": "整体说明"
}`
}

function tryParseJsonObject(raw: string): unknown {
  const trimmed = raw.trim()
  const fence = trimmed.match(/^[\s\S]*?```(?:json)?\s*([\s\S]*?)```[\s\S]*$/i)
  const inner = fence ? fence[1].trim() : trimmed
  try {
    return JSON.parse(inner) as unknown
  } catch {
    const start = inner.indexOf('{')
    const end = inner.lastIndexOf('}')
    if (start === -1 || end <= start) throw new AiJdMatchParseError()
    return JSON.parse(inner.slice(start, end + 1)) as unknown
  }
}

function isValidResult(x: unknown): x is AiJdMatchResult {
  if (!x || typeof x !== 'object') return false
  const o = x as Record<string, unknown>
  if (!Array.isArray(o.recommendedCapabilities) || !Array.isArray(o.recommendedAtomicExperiences)) return false
  if (o.recommendedCoreAchievements !== undefined && !Array.isArray(o.recommendedCoreAchievements)) return false
  if (typeof o.summary !== 'string') return false
  for (const item of o.recommendedCapabilities) {
    if (!item || typeof item !== 'object') return false
    const c = item as Record<string, unknown>
    if (typeof c.name !== 'string' || typeof c.reason !== 'string') return false
  }
  const cores = Array.isArray(o.recommendedCoreAchievements) ? o.recommendedCoreAchievements : []
  for (const item of cores) {
    if (!item || typeof item !== 'object') return false
    const k = item as Record<string, unknown>
    if (typeof k.id !== 'string' || typeof k.reason !== 'string') return false
  }
  for (const item of o.recommendedAtomicExperiences) {
    if (!item || typeof item !== 'object') return false
    const a = item as Record<string, unknown>
    if (typeof a.id !== 'string' || typeof a.reason !== 'string') return false
  }
  return true
}

export function parseAiJdMatchResponse(raw: string): AiJdMatchResult {
  let parsed: unknown
  try {
    parsed = tryParseJsonObject(raw)
  } catch {
    throw new AiJdMatchParseError('AI 返回格式异常，请重试或调整 JD。')
  }
  if (!isValidResult(parsed)) {
    throw new AiJdMatchParseError('AI 返回格式异常，请重试或调整 JD。')
  }
  const rawCores = Array.isArray(parsed.recommendedCoreAchievements) ? parsed.recommendedCoreAchievements : []
  return {
    recommendedCapabilities: parsed.recommendedCapabilities.map((c) => ({
      name: c.name.trim(),
      reason: c.reason.trim(),
    })),
    recommendedCoreAchievements: rawCores.map((k) => ({
      id: k.id.trim(),
      reason: k.reason.trim(),
    })),
    recommendedAtomicExperiences: parsed.recommendedAtomicExperiences.map((a) => ({
      id: a.id.trim(),
      reason: a.reason.trim(),
    })),
    summary: parsed.summary.trim(),
  }
}
