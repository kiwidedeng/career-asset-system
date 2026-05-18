import { callAI } from './aiClient'
import {
  logResumeSmartImportProjectAssignmentSummary,
  reassignProjectsByWorkTime,
} from '../utils/resumeProjectWorkTimeAssignment'

/** 核心成果条目：原文照录 */
export type ResumeCoreAchievementDraft = {
  statement: string
}

/** 原子经历条目：原文为主；suggestedCapabilities / suggestedResultTags 为可选（解析 JSON 时若存在则保留） */
export type ResumeAtomicLineDraft = {
  statement: string
  suggestedCapabilities?: ResumeCompanyCapabilitySuggestDraft[]
  suggestedResultTags?: ResumeCompanyResultTagSuggestDraft[]
}

export type ResumeProjectDraft = {
  projectName: string
  /** 项目内角色/负责人（如简历以「| 角色 |」给出） */
  projectRole: string
  projectSummary: string
  /** 项目开始时间（原文有则填，用于归属公司） */
  startDate: string
  /** 项目结束时间 */
  endDate: string
  coreAchievements: ResumeCoreAchievementDraft[]
  atomicExperiences: ResumeAtomicLineDraft[]
  /** 项目级能力建议（可选，解析 JSON 时若存在则保留） */
  suggestedCapabilities?: ResumeCompanyCapabilitySuggestDraft[]
  /** 项目级结果标签建议（可选） */
  suggestedResultTags?: ResumeCompanyResultTagSuggestDraft[]
  /** 系统未能将项目时间与任一任职区间匹配；保留在 AI 给出的公司下 */
  timeAssignmentUnmatched?: boolean
}

/** 每家公司内的能力标签建议（1～5 条） */
export type ResumeCompanyCapabilitySuggestDraft = {
  name: string
  reason: string
}

/** 每家公司内的结果标签建议 */
export type ResumeCompanyResultTagSuggestDraft = {
  name: string
  reason: string
}

export type ResumeWorkExperienceDraft = {
  company: string
  title: string
  startDate: string
  endDate: string
  description: string
  coreAchievements: ResumeCoreAchievementDraft[]
  atomicExperiences: ResumeAtomicLineDraft[]
  projects: ResumeProjectDraft[]
  suggestedCapabilities: ResumeCompanyCapabilitySuggestDraft[]
  suggestedResultTags: ResumeCompanyResultTagSuggestDraft[]
}

export type ResumeEducationDraft = {
  school: string
  degree: string
  major: string
  startDate: string
  endDate: string
}

export type ResumePersonalInfoDraft = {
  name: string
  phone: string
  email: string
  summary: string
  toolSkills: string[]
  languages: string[]
  certifications: string[]
}

/** 全局去重汇总（由各公司 suggestedCapabilities 合并而来） */
export type ResumeGlobalCapabilitySuggestDraft = {
  name: string
  reason: string
}

/** 全局去重汇总（由各公司 suggestedResultTags 合并而来） */
export type ResumeGlobalResultTagSuggestDraft = {
  name: string
  reason: string
}

/** AI 解析得到的职业资产草稿（未写入本地存储） */
export type ResumeAssetDraft = {
  personalInfo: ResumePersonalInfoDraft
  educationExperiences: ResumeEducationDraft[]
  workExperiences: ResumeWorkExperienceDraft[]
  suggestedCapabilities: ResumeGlobalCapabilitySuggestDraft[]
  suggestedResultTags: ResumeGlobalResultTagSuggestDraft[]
}

export type ParseResumeDraftOptions = {
  /** 本地已配置的能力标签名称；公司内能力建议 name 优先从中选择 */
  systemCapabilityNames?: string[]
}

export class AiResumeParseError extends Error {
  readonly kind: 'INVALID_JSON'

  constructor(message: string) {
    super(message)
    this.name = 'AiResumeParseError'
    this.kind = 'INVALID_JSON'
  }
}

const INVALID_JSON_MSG = 'AI 返回格式异常，请重试或调整简历内容。'

/** 开发态临时日志：排查「AI 返回格式异常」时看控制台；生产构建不输出。 */
function debugResumeParse(phase: string, data: Record<string, unknown>) {
  if (!import.meta.env.DEV) return
  const lines: string[] = [`[ResumeAI parse debug] ${phase}`]
  for (const [k, v] of Object.entries(data)) {
    if (typeof v === 'string') {
      const max = 600
      const s = v.length > max * 2 ? `${v.slice(0, max)}…(省略 ${v.length - max * 2} 字符)…${v.slice(-max)}` : v
      lines.push(`  ${k} (len=${v.length}):`)
      lines.push(s)
    } else {
      lines.push(`  ${k}: ${String(v)}`)
    }
  }
  console.log(lines.join('\n'))
}

/** 结果标签 name 应优先从此类「结果类型」中选择或归纳 */
export const RESULT_TAG_TYPE_CATALOG = [
  '增长',
  '商业化',
  '转化',
  '留存',
  '效率提升',
  '成本优化',
  '质量提升',
  '交付改善',
  '规模化',
  '风险控制',
  '流程优化',
  '供应链优化',
  '组织协同',
  '用户活跃',
  '收入提升',
  '目标达成',
] as const

function asString(v: unknown): string {
  if (typeof v === 'string') return v
  if (v == null) return ''
  return String(v)
}

function normStringArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(asString).map((s) => s.trim()).filter(Boolean)
  if (typeof v === 'string' && v.trim()) {
    return v
      .split(/[，,;；]/)
      .map((s) => s.trim())
      .filter(Boolean)
  }
  return []
}

/** 将 string 或 {statement} 规范为 statement 条目 */
function normStatementItem(raw: unknown): ResumeCoreAchievementDraft | null {
  if (typeof raw === 'string') {
    const s = raw.trim()
    return s ? { statement: s } : null
  }
  if (raw && typeof raw === 'object') {
    const o = raw as Record<string, unknown>
    const s = asString(o.statement).trim()
    return s ? { statement: s } : null
  }
  return null
}

function normCoreAchievementList(v: unknown): ResumeCoreAchievementDraft[] {
  if (!Array.isArray(v)) return []
  const out: ResumeCoreAchievementDraft[] = []
  for (const item of v) {
    const n = normStatementItem(item)
    if (n) out.push(n)
  }
  return out
}

function normAtomicLine(raw: unknown): ResumeAtomicLineDraft | null {
  if (typeof raw === 'string') {
    const s = raw.trim()
    return s ? { statement: s } : null
  }
  if (raw && typeof raw === 'object') {
    const o = raw as Record<string, unknown>
    const s = asString(o.statement).trim()
    if (!s) return null
    const atomCaps = normCompanyCapList(o.suggestedCapabilities, 5)
    const atomTags = normCompanyTagList(o.suggestedResultTags, 8)
    const out: ResumeAtomicLineDraft = { statement: s }
    if (atomCaps.length) out.suggestedCapabilities = atomCaps
    if (atomTags.length) out.suggestedResultTags = atomTags
    return out
  }
  return null
}

function normAtomicLineList(v: unknown): ResumeAtomicLineDraft[] {
  if (!Array.isArray(v)) return []
  const out: ResumeAtomicLineDraft[] = []
  for (const item of v) {
    const n = normAtomicLine(item)
    if (n) out.push(n)
  }
  return out
}

function normNameReason(raw: unknown): { name: string; reason: string } | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const name = asString(o.name).trim()
  if (!name) return null
  return { name, reason: asString(o.reason).trim() }
}

function normCompanyCapList(v: unknown, max: number): ResumeCompanyCapabilitySuggestDraft[] {
  if (!Array.isArray(v)) return []
  const out: ResumeCompanyCapabilitySuggestDraft[] = []
  for (const item of v) {
    const n = normNameReason(item)
    if (n) out.push({ name: n.name, reason: n.reason })
    if (out.length >= max) break
  }
  return out
}

function normCompanyTagList(v: unknown, max: number): ResumeCompanyResultTagSuggestDraft[] {
  if (!Array.isArray(v)) return []
  const out: ResumeCompanyResultTagSuggestDraft[] = []
  for (const item of v) {
    const n = normNameReason(item)
    if (n) out.push({ name: n.name, reason: n.reason })
    if (out.length >= max) break
  }
  return out
}

function normProject(raw: unknown): ResumeProjectDraft {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const projCaps = normCompanyCapList(o.suggestedCapabilities, 5)
  const projTags = normCompanyTagList(o.suggestedResultTags, 8)
  return {
    projectName: asString(o.projectName),
    projectRole: asString(o.projectRole),
    projectSummary: asString(o.projectSummary),
    startDate: asString(o.startDate).trim() || asString(o.projectStartDate).trim(),
    endDate: asString(o.endDate).trim() || asString(o.projectEndDate).trim(),
    coreAchievements: normCoreAchievementList(o.coreAchievements),
    atomicExperiences: normAtomicLineList(o.atomicExperiences),
    ...(projCaps.length ? { suggestedCapabilities: projCaps } : {}),
    ...(projTags.length ? { suggestedResultTags: projTags } : {}),
  }
}

/** 去掉 AI 输出的空壳 project（无名称、无摘要角色时间、无任何 bullet） */
function projectRowHasContent(p: ResumeProjectDraft): boolean {
  if (p.projectName.trim()) return true
  if (p.projectRole.trim()) return true
  if (p.projectSummary.trim()) return true
  if (p.startDate.trim() || p.endDate.trim()) return true
  if (p.coreAchievements.some((c) => c.statement.trim())) return true
  if (p.atomicExperiences.some((a) => a.statement.trim())) return true
  return false
}

function normWork(raw: unknown): ResumeWorkExperienceDraft {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const rawProjects = Array.isArray(o.projects) ? o.projects.map(normProject) : []
  return {
    company: asString(o.company),
    title: asString(o.title),
    startDate: asString(o.startDate),
    endDate: asString(o.endDate),
    description: asString(o.description),
    coreAchievements: normCoreAchievementList(o.coreAchievements),
    atomicExperiences: normAtomicLineList(o.atomicExperiences),
    projects: rawProjects.filter(projectRowHasContent),
    suggestedCapabilities: normCompanyCapList(o.suggestedCapabilities, 5),
    suggestedResultTags: normCompanyTagList(o.suggestedResultTags, 16),
  }
}

function normEducation(raw: unknown): ResumeEducationDraft {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    school: asString(o.school),
    degree: asString(o.degree),
    major: asString(o.major),
    startDate: asString(o.startDate),
    endDate: asString(o.endDate),
  }
}

function normPersonal(raw: unknown): ResumePersonalInfoDraft {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    name: asString(o.name),
    phone: asString(o.phone),
    email: asString(o.email),
    summary: asString(o.summary),
    toolSkills: normStringArray(o.toolSkills),
    languages: normStringArray(o.languages),
    certifications: normStringArray(o.certifications),
  }
}

function dedupeNameReason(items: { name: string; reason: string }[]): { name: string; reason: string }[] {
  const map = new Map<string, string>()
  for (const it of items) {
    const k = it.name.trim()
    if (!k) continue
    if (!map.has(k)) map.set(k, it.reason.trim())
  }
  return [...map.entries()].map(([name, reason]) => ({ name, reason }))
}

function normalizeDraft(raw: Record<string, unknown>): ResumeAssetDraft {
  const worksRaw = Array.isArray(raw.workExperiences) ? raw.workExperiences.map(normWork) : []
  const { works, logs } = reassignProjectsByWorkTime(worksRaw)
  logResumeSmartImportProjectAssignmentSummary(logs)

  const fromWorksCaps = works.flatMap((w) => w.suggestedCapabilities)
  const fromWorksTags = works.flatMap((w) => w.suggestedResultTags)
  const rootCaps = Array.isArray(raw.suggestedCapabilities)
    ? (raw.suggestedCapabilities as unknown[]).flatMap((x) => {
        const n = normNameReason(x)
        return n ? [n] : []
      })
    : []
  const rootTags = Array.isArray(raw.suggestedResultTags)
    ? (raw.suggestedResultTags as unknown[]).flatMap((x) => {
        const n = normNameReason(x)
        return n ? [n] : []
      })
    : []

  const globalCaps = dedupeNameReason([...fromWorksCaps, ...rootCaps])
  const globalTags = dedupeNameReason([...fromWorksTags, ...rootTags])

  return {
    personalInfo: normPersonal(raw.personalInfo),
    educationExperiences: Array.isArray(raw.educationExperiences)
      ? raw.educationExperiences.map(normEducation)
      : [],
    workExperiences: works,
    suggestedCapabilities: globalCaps,
    suggestedResultTags: globalTags,
  }
}

function stripCodeFence(text: string): string {
  const t = text.trim()
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(t)
  if (fence) return fence[1].trim()
  return t
}

function extractTopLevelJsonObject(text: string): string {
  const stripped = stripCodeFence(text.trim())
  const start = stripped.indexOf('{')
  const end = stripped.lastIndexOf('}')
  if (start === -1 || end <= start) return stripped
  return stripped.slice(start, end + 1)
}

function buildPrompt(resumeText: string, systemCapabilityNames: string[]): string {
  const capListBlock =
    systemCapabilityNames.length > 0
      ? `【系统已配置能力名称（公司内 suggestedCapabilities.name 优先从中精确选择）】\n${systemCapabilityNames.map((n) => `- ${n}`).join('\n')}\n若简历表述与上列不完全一致但语义明确对应其中一项，仍使用该名称作为 name，并在 reason 中简要说明对应关系（不要引用整段 bullet）。`
      : '【系统未配置能力列表】公司内 suggestedCapabilities 的 name 须为简短「能力类型」词（如「质量管理」「商业化增长」），禁止直接粘贴整条工作职责 bullet；reason 用一两句话概括该公司经历中支撑该能力的依据，不要引用整条 bullet。'

  const jsonShape = `{
  "personalInfo": {
    "name": "", "phone": "", "email": "", "summary": "",
    "toolSkills": [], "languages": [], "certifications": []
  },
  "educationExperiences": [{ "school": "", "degree": "", "major": "", "startDate": "", "endDate": "" }],
  "workExperiences": [
    {
      "company": "", "title": "", "startDate": "", "endDate": "", "description": "",
      "coreAchievements": [{ "statement": "" }],
      "atomicExperiences": [
        {
          "statement": "",
          "suggestedCapabilities": [{ "name": "", "reason": "" }],
          "suggestedResultTags": [{ "name": "", "reason": "" }]
        }
      ],
      "projects": [],
      "suggestedCapabilities": [{ "name": "", "reason": "" }],
      "suggestedResultTags": [{ "name": "", "reason": "" }]
    }
  ]
}

注意：无显式项目结构时 **projects 必须为 []**，不要输出空壳项目对象。有项目时每条须含 projectName、projectRole、projectSummary、startDate、endDate、coreAchievements、atomicExperiences；其中 **atomicExperiences 每条**也须含与同公司顶层一致的 suggestedCapabilities / suggestedResultTags 结构（逐条、基于该条 statement，见下文「逐条原子经历标签」）。顶层 suggestedCapabilities / suggestedResultTags 可不写；若误写，将与各公司建议**合并后再按 name 去重**生成全局汇总。优先只写各 work 内的建议。`

  const orderRules = `【解析顺序 — 必须严格遵守】
第一步：在全文内识别每一段「公司工作经历」边界（按时间倒序或简历出现顺序均可，但须一一分开）。每段须包含：公司名称、职位、开始时间、结束时间，以及该段在原文中的范围（心中划分即可，输出时按公司写入不同 workExperiences 数组元素）。
第二步：仅在**当前公司段落内部**再识别：核心成果（仅在有成果类标题时按规则提取）、公司层级原子经历（仅在有职责类标题时按规则提取）、该公司专属的能力/结果标签建议。
第三步：在**已确认存在「项目识别」所列的显式项目结构**的前提下，再识别项目并写入对应 work.projects[]；若该公司段落与独立板块中**均无任何显式项目结构**，该公司 **projects 必须为 []**，禁止为「充实结构」而虚构项目。
第四步：若存在独立「项目经历 / Projects」大板块，再按「项目归属」将其中每条项目挂入**唯一**一条 work.projects[]（见下文）；此类项目的 bullet **不得**只堆在公司级 core/atomic 而无对应 project 对象。
禁止先全局扫描「核心成果」「关键工作」再笼统归入第一家公司；禁止把多家公司的 bullet 合并进同一条 work 记录。`

  const boundaryRules = `【公司边界 — 极其重要】
不同公司的内容必须严格分开。某 bullet 只能属于一家公司；禁止归入另一家公司。
- workExperiences 数组长度**必须等于**你识别出的「公司经历段」数量：若原文有 2 段不同雇主/不同公司名/明显分段，则必须输出 2 个对象；有 3 段则 3 个；**严禁**把多家公司的 bullet 全部塞进第一条 work。
- 若无法判断某条归属，归入**时间上最近、且位于该条之上**的公司段落；**禁止**默认全部归入数组第一项。
- 禁止仅输出 1 家公司，除非全文确实只有一段工作经历。`

  const coreRules = `【公司内 — 核心成果 coreAchievements】
仅当**当前公司段落内**出现以下任一类标题（不区分大小写）时，将该标题下、且仍属于本公司的 bullet 写入成果列表：
核心成果、工作成果、Achievement、Achievements、Result、Results、项目成果、业绩、成果。
- 若 bullet 已落在**某条已识别的 project**（含「项目一/二」、管道行项目等，见下文「项目识别」）之下：只写入该项目的 projects[].coreAchievements，**禁止**再写入本公司 work 顶层 coreAchievements；**禁止**出现「该项目有 bullet 但 projects 为空、全部堆在公司级 coreAchievements」的情况。
- 若属于公司段、但不属于任一项目小节：写入本公司 work 顶层 coreAchievements。
规则：每条 { "statement": "..." }；statement **原文照录** bullet，一字不改、不总结、不合并。禁止把「工作内容、工作职责、关键工作、Responsibilities」等职责类标题下的句子写入任何 coreAchievements。`

  const atomicRules = `【公司层级 atomicExperiences — 严格条件】
**只有**当**当前公司工作经历段落内**出现以下**明确小节标题**之一时，才允许把该标题下、且仍属于本公司的 bullet 写入本公司 work.atomicExperiences：
关键工作、工作内容、主要工作、工作职责、重点工作、主要活动、Responsibilities。
- 若当前公司段落内**没有**上述任一标题：work.atomicExperiences **必须为 []**。禁止从公司描述、职位描述、无标题正文、成果类小节或核心成果中「改写」「推断」或编造原子经历。
- 属于**任意项目**（含独立项目经历板块归属到本公司的项目）下的 bullet：**一律**写入对应 projects[].atomicExperiences 或 projects[].coreAchievements（按内容性质），**禁止**写入 work.atomicExperiences。
- 仅当 bullet 在**公司段落内**且处于上述职责类标题下、且**不属于**任一项目小节时，才写入 work.atomicExperiences。
规则：一条 bullet 一条对象，须含 statement 与逐条标签字段（见下条「逐条原子经历标签」）；尽量保留原句；不改写、不合并。**禁止**把成果类标题下的内容写入任何 atomicExperiences。`

  const perAtomTagRules = `【逐条原子经历标签 — 极其重要】
对 **work.atomicExperiences** 与 **projects[].atomicExperiences** 中**每一条**（每一句 statement），都必须输出该条专属的：
- "suggestedCapabilities": [ { "name": "", "reason": "" } ]
- "suggestedResultTags": [ { "name": "", "reason": "" } ]

硬性要求：
- **必须基于该条自身的 statement** 归纳 name 与 reason；reason 可简要说明如何从该句得出该标签，**不要**照抄公司级 work.suggestedCapabilities / work.suggestedResultTags 的整组内容到每一条上。
- **禁止**把公司级同一组 suggestedCapabilities / suggestedResultTags **原样复制**到该公司下每一条 atomicExperience（会导致每条标签完全相同，属于错误输出）。
- **禁止**所有原子经历输出完全相同的 name 列表；若多条经历语义接近，也应在 reason 或 name 上体现与该条 statement 的对应差异；宁可 name 少而准，不要堆叠雷同项。
- 若该条 statement 实在无法判断任何能力或结果类型，则对该条返回 **空数组 []**（不要硬填占位）。
- 能力 name：优先从上方【系统已配置能力名称】列表中择一；若系统未配置列表，则用简短能力类型词，且须与本条 statement 直接相关。
- 结果 name：须为短结果类型，优先从下列中选择或归纳（可微调用词）：${RESULT_TAG_TYPE_CATALOG.join('、')}；须与本条 statement 直接相关。
- 每条建议数组宜短（例如各 0～3 条），**不要**自由发散生成大量新标签；与简历无关的 name 不要输出。
- 项目内 atomicExperiences 同样遵守本规则；若项目整体有 project.suggestedCapabilities / suggestedResultTags，仍须为**每条** atomic 单独输出逐条数组，**禁止**仅依赖项目级而省略每条上的字段（可为空数组）。`

  const projectIdentifyRules = `【项目识别 — 仅显式结构，禁止推断】
只有原文中**明确出现**下列之一时，才允许输出为一条 project，并写入某条 work.projects[]。**禁止**从普通工作叙述、岗位职责、公司介绍、无标题正文、或仅有「核心成果/业绩」类标题而无项目标题的内容中**推断、编造**项目。

**允许的显式项目信号（满足其一即可作为一条 project 的标题行来源）：**
- 行首：**项目一：、项目二：、项目三：** 或 **项目名称：、项目：** 等带「项目」且明显为条目标题的行
- 英文：**Project 1:**、**Project 2:**、**Project Name:**、**Projects** / **Selected Projects** 下分条列出的项目标题行
- 独立大段标题：**项目经历**、**项目经验**、**Projects**、**Selected Projects**（该段内再分条）
- **单行管道三段式**：「名称 | 角色 | 起止时间」（如 2018.03-2018.07），且该行**明显为项目条目标题**，而非表格表头或无关分隔

**一律不得**当作项目的情况（须写入公司级 core/atomic/description 等规则允许处，**不得**为此创建 projects[] 条目）：
- 仅有「工作职责、工作内容、主要工作、Responsibilities、岗位描述、公司简介」等**无项目标题**下的 bullet
- 仅有「核心成果、业绩、Achievements」等**成果类**小节、但**无**上文显式项目标题
- 把整段公司经历概括成一个虚构「项目名」以塞进 projects

**字段提取示例**（日期保留原文点或横线）：
「项目二：新工厂质量体系建立与产线验证项目 | 质量与生产管理负责人 | 2018.03-2018.07」→ projectName 去序号前缀后的名称段、projectRole、startDate/endDate。

**JSON 约束**：禁止根级 projects 数组；项目只能出现在各 work 的 projects 内。无显式项目结构的公司 **projects 必须为 []**（不要输出占位空对象）。`

  const projectAssignRules = `【项目 — 归属公司（时间优先）】
每个按上文识别出的 project **必须**落在**唯一**一条 work.projects[] 中。

1) **任职时间重叠优先**：若项目有 startDate/endDate（或可解析的起止年月），与某条 work 的 startDate–endDate **有交集**，则归入**交集最长**的那条 work；若并列则取任职结束时间更接近项目结束的那条。
2) **独立「项目经历」板块**：若该板块位于若干段工作经历**之后**，按上款用项目时间与各 work 任职区间比对；**无重叠或时间无法解析**时，归入**任职结束时间（或文档中时间上）与项目开始最接近、且位于该独立板块「之上」最近一段工作经历**的那条 work（即简历阅读顺序中紧邻其上方的公司段落；若独立段在全文最末，通常对应时间上最近的一段任职）。
3) **同一项目只归入一家公司**，禁止复制到多家。
4) 禁止顶层 projects；禁止把项目挂在 education 等非 work 路径。`

  const projectInnerRules = `【显式项目标题下的内容 — 写入 project 内部】
自**已识别的** project 标题行起，直至下一个**同级**显式项目标题或离开该项目语境为止，其下内容落在该 project 内：
- 背景、项目背景 → **projectSummary**
- 职责类小节下 bullet → **project.atomicExperiences**
- 成果类小节下 bullet → **project.coreAchievements**
无小节时：紧随项目标题的 bullet 按语义归入 project.atomicExperiences 或 project.coreAchievements，**不要**只堆在公司级。`

  const projectMisplaceRules = `【禁止混淆 — 项目 vs 公司级】
当且仅当存在上文「项目识别」中的**显式**项目标题/管道项目行时，才允许该公司 projects 非空。
若显式项目标题已识别，其下属于该项目的 bullet **禁止**只写在 work.coreAchievements / work.atomicExperiences 而令该公司无对应 project 对象。
若该公司**没有任何**显式项目结构：**projects 必须为 []**，禁止用公司级 bullet 伪造「假项目」。`

  const standaloneProjectRules = `【独立「项目经历 / Projects」大板块】
若简历中存在**单独大段**标题为「项目经历、项目经验、Projects、Selected Projects」等：仅将该段内**显式分条**的项目写入 work.projects[]，并按「项目 — 归属公司」归属到正确 work；**禁止**把该段误拆进无项目标题的公司叙述里当作普通工作经历。`

  const projectRules = `【公司内嵌 projects — 小结】
公司段落内**仅当**出现「项目识别」所列显式形式时，才在对应 work（或经归属后的 work）的 **projects** 中落条，并填写 projectRole、startDate、endDate（原文有则填）。
若该公司段落与归属范围内**均无**显式项目：**projects 为 []**。禁止虚构项目；禁止把无项目标题的职责/成果误标为项目。`

  const capRules = `【公司内 — 能力标签建议 suggestedCapabilities】
每家公司单独输出 1～5 条。结构 { "name": "", "reason": "" }。
- name：偏能力类型（如「质量管理」「供应商管理」），不要直接复制整条 bullet。
- reason：一两句中文，说明**为何**从该公司经历归纳出该能力；不要引用整条 bullet，不要罗列原文句子。
- 禁止编造简历无依据的能力。
${capListBlock}`

  const tagRules = `【公司内 — 结果标签建议 suggestedResultTags】
每家至少 1 条、除非该公司段落完全没有任何结果、指标或业务影响描述（极少数情况才可为空数组）。
结构 { "name": "", "reason": "" }。
- name：须为**短结果类型**，优先从下列中选择或归纳（可微调用词但保持类型粒度）：${RESULT_TAG_TYPE_CATALOG.join('、')}。
- 禁止「用户规模增长220%」等句子型 name。
- reason：一两句说明推荐原因，不要引用整条 bullet，不要空泛套话。
- 禁止编造无依据标签。`

  const hallucination = `【禁止幻觉】
禁止补充简历中未出现的：工具、技术栈、语言、认证、能力名、结果、指标等。personalInfo 的数组字段仅填明确出现的原文片段；若无则 []。`

  return `你必须只输出一个合法的 JSON 对象，不要 Markdown、不要代码围栏、不要解释文字。

${jsonShape}

${orderRules}

${boundaryRules}

${coreRules}

${atomicRules}

${perAtomTagRules}

${projectIdentifyRules}

${projectAssignRules}

${projectInnerRules}

${projectMisplaceRules}

${standaloneProjectRules}

${projectRules}

${capRules}

${tagRules}

${hallucination}

以下是已从 PDF 提取的简历纯文本，请仅依据下文解析：

---
${resumeText}
---`
}

/**
 * 调用 AI 将简历纯文本解析为结构化职业资产草稿。
 * 顶层 suggestedCapabilities / suggestedResultTags 由 normalizeDraft 从各公司建议去重汇总。
 */
export async function parseResumeToAssetDraft(
  resumeText: string,
  options?: ParseResumeDraftOptions,
): Promise<ResumeAssetDraft> {
  const names = (options?.systemCapabilityNames ?? [])
    .map((n) => n.trim())
    .filter(Boolean)
  const unique: string[] = []
  const seen = new Set<string>()
  for (const n of names) {
    if (!seen.has(n)) {
      seen.add(n)
      unique.push(n)
    }
  }
  const capped = unique.slice(0, 80)

  const prompt = buildPrompt(resumeText, capped)
  const raw = await callAI(prompt)

  const rawTrim = raw.trim()
  const openBraces = (jsonStr: string) => (jsonStr.match(/\{/g) ?? []).length
  const closeBraces = (jsonStr: string) => (jsonStr.match(/\}/g) ?? []).length

  debugResumeParse('1) raw from callAI', {
    rawLength: String(raw.length),
    rawTrimStartsWithBacktick: String(rawTrim.startsWith('```')),
    rawIncludesFence: String(raw.includes('```')),
    rawIncludesJsonFence: String(/```\s*json/i.test(raw)),
    rawLooksLikePreamble: String(/^[\s\S]{0,80}?(以下是|解析结果|如下)/m.test(raw)),
    rawPrefix: raw.slice(0, 800),
    rawSuffix: raw.length > 400 ? raw.slice(-400) : '',
  })

  const jsonStr = extractTopLevelJsonObject(raw)
  const start = rawTrim.indexOf('{')
  const strippedForStart = stripCodeFence(rawTrim)
  const startAfterStrip = strippedForStart.indexOf('{')
  const endIdx = strippedForStart.lastIndexOf('}')
  const trailingAfterExtract =
    startAfterStrip !== -1 && endIdx > startAfterStrip ? strippedForStart.slice(endIdx + 1).trim() : ''

  debugResumeParse('2) after extractTopLevelJsonObject', {
    jsonStrLength: String(jsonStr.length),
    firstBraceInRawTrim: String(start),
    firstBraceAfterStripCodeFence: String(startAfterStrip),
    lastBraceIndex: String(endIdx),
    openBraceCount: String(openBraces(jsonStr)),
    closeBraceCount: String(closeBraces(jsonStr)),
    bracesBalanced: String(openBraces(jsonStr) === closeBraces(jsonStr)),
    trailingAfterExtractNonEmpty: String(trailingAfterExtract.length > 0),
    trailingAfterExtractPreview: trailingAfterExtract.slice(0, 200),
    jsonStrPrefix: jsonStr.slice(0, 600),
    jsonStrSuffix: jsonStr.length > 500 ? jsonStr.slice(-500) : '',
  })

  let parsed: unknown
  try {
    parsed = JSON.parse(jsonStr)
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    debugResumeParse('3) JSON.parse failed', {
      errorMessage: msg,
      jsonStrLength: String(jsonStr.length),
      jsonStrAroundError: jsonStr.slice(0, 1200),
    })
    throw new AiResumeParseError(INVALID_JSON_MSG)
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    debugResumeParse('3b) parsed top-level not object', {
      typeofParsed: typeof parsed,
      isArray: String(Array.isArray(parsed)),
    })
    throw new AiResumeParseError(INVALID_JSON_MSG)
  }

  const root = parsed as Record<string, unknown>
  const we = root.workExperiences
  debugResumeParse('4) shape snapshot (post-parse)', {
    workExperiencesIsArray: String(Array.isArray(we)),
    workExperiencesType: typeof we,
    firstWorkProjectsIsArray:
      Array.isArray(we) && we[0] && typeof we[0] === 'object'
        ? String(Array.isArray((we[0] as Record<string, unknown>).projects))
        : 'n/a',
  })

  return normalizeDraft(root)
}
