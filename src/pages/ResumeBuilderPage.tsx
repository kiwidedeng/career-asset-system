import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import defaultJdMatchRules from '../config/matchRules.json' with { type: 'json' }
import { LEGACY_STORAGE_KEYS, STORAGE_KEYS } from '../constants/storageKeys'
import { AiRequestError, callAI, isAiConfigured } from '../services/aiClient'
import {
  AiJdMatchParseError,
  buildJdMatchPrompt,
  parseAiJdMatchResponse,
  type AiJdAtomicRecommendation,
  type AiJdCoreAchievementRecommendation,
  type AiJdMatchResult,
} from '../services/aiJdMatch'
import { getPersonalResumeSkillLines, normalizePersonalInfoFromStorage } from '../utils/personalInfoStorage'
import { redactDeep, redactSecretsInString } from '../utils/maskApiKey'
import {
  companySectionHasAtomicBullets,
  sectionHasKeyWorkExperience,
  sectionHasProjectExperience,
} from '../utils/resumeKeyWorkVisibility'
import {
  coreAchievementLinesToTexts,
  hasVisibleCoreAchievements,
  mergeCoreLinesPreserveIds,
  normalizeCoreAchievementLines,
  type CoreAchievementLine,
} from '../utils/resumeDraftCoreLines'
import {
  type AtomicPickerModule,
  atomicAtomMatchesCapabilityModule,
  atomicAtomMatchesProjectModule,
  buildAtomicPickerModules,
  effectiveKeyWorkUsesAbilityBlocks,
  inferAtomicPickerMode,
} from '../utils/resumeKeyWorkLayout'
import { buildProjectExperienceTitle } from '../utils/resumeProjectExperienceTitle'
import { collectResumePrimaryCapabilitiesFromAtomicSelection } from '../utils/resumeCoreCapabilityAggregate'
import { getStorageData, setStorageData } from '../utils/storage'
import './ResumeBuilderPage.css'

type PersonalInfo = {
  name: string
  avatarBase64: string
  phone: string
  email: string
  intro: string
  toolSkills: string
  languageSkills: string
  professionalCerts: string
}
type WorkExperience = {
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
type AtomicExperience = {
  id: string
  companyId: string
  name: string
  projectName: string
  /** 可选：简历展示用，旧数据可无 */
  projectRole?: string
  projectStartDate?: string
  projectEndDate?: string
  primaryCapability: string
  secondaryCapabilities: string[]
  statement: string
}
type KeyAchievement = { id: string; companyId: string; description: string; showInResume?: boolean }
type CoreResumePick = 'default' | Map<string, boolean>
type CapabilityConfig = { id: string; name: string; useAsResumeModule: boolean }
type EducationExperience = {
  id: string
  schoolName: string
  degree: string
  major: string
  startTime: string
  endTime: string
  note: string
}
type Bullet = { id: string; atomicId: string; text: string }
type AbilityBlock = { id: string; title: string; sourceCapabilities: string[]; bullets: Bullet[] }
type CompanySection = {
  workId: string
  companyTitle: string
  timeText: string
  departmentPosition: string
  /** 简历编辑区可覆盖；与工作经历 roleSummary 分离 */
  roleSummary: string
  /** 关键工作布局：能力模块 vs 简单 bullet（由数据与旧 displayStructureType 综合推断） */
  displayType: '能力结构' | '简单 bullet point'
  coreAchievements: CoreAchievementLine[]
  abilityBlocks: AbilityBlock[]
  bullets: Bullet[]
  /** title：简历展示名（可编辑）；sourceProjectKey：来自原子经历的分组键，仅用于重建 draft 时匹配保留 title */
  projectBlocks: { id: string; title: string; sourceProjectKey?: string; bullets: Bullet[] }[]
}
type ResumeDraft = { sections: CompanySection[] }
type MergeableAbilityBlock = AbilityBlock & {
  mergedFrom?: string[]
  splitPayload?: { first: AbilityBlock; second: AbilityBlock }
}
type SelectedAtomicItem = { abilityName: string; atomicId: string }
type ViewMode = 'edit' | 'preview'
const PROJECT_PICK_PREFIX = '__PROJECT__'
const SIMPLE_PICK_PREFIX = '__SIMPLE__'

function resolveAbilityNameForAtomic(
  atom: AtomicExperience,
  work: WorkExperience,
  orderedCapabilityNames: string[],
  validCapabilityNames: string[],
): string {
  const capsOrdered = orderedCapabilityNames.filter((c) => validCapabilityNames.includes(c))
  if (work.displayStructureType === '能力结构') {
    if (capsOrdered.length === 0) {
      if (validCapabilityNames.includes(atom.primaryCapability)) return atom.primaryCapability
      const sec = atom.secondaryCapabilities.find((s) => validCapabilityNames.includes(s))
      return sec ?? atom.primaryCapability
    }
    if (validCapabilityNames.includes(atom.primaryCapability) && capsOrdered.includes(atom.primaryCapability)) {
      return atom.primaryCapability
    }
    const matchedSecondary = atom.secondaryCapabilities.find(
      (s) => validCapabilityNames.includes(s) && capsOrdered.includes(s),
    )
    if (matchedSecondary) return matchedSecondary
    const firstOrdered = capsOrdered[0]
    if (firstOrdered) return firstOrdered
    if (validCapabilityNames.includes(atom.primaryCapability)) return atom.primaryCapability
    const anySecondary = atom.secondaryCapabilities.find((s) => validCapabilityNames.includes(s))
    if (anySecondary) return anySecondary
    return atom.primaryCapability
  }
  if (work.displayStructureType === '项目结构') {
    return `${PROJECT_PICK_PREFIX}${work.id}`
  }
  return `${SIMPLE_PICK_PREFIX}${work.id}`
}

function buildSelectionFromAiMatch(
  result: AiJdMatchResult,
  atoms: AtomicExperience[],
  works: WorkExperience[],
  validCapabilityNames: string[],
): { items: SelectedAtomicItem[]; caps: string[] } {
  const recommendedCaps = result.recommendedCapabilities
    .map((c) => c.name.trim())
    .filter((n) => validCapabilityNames.includes(n))
  const seen = new Set<string>()
  const caps: string[] = []
  for (const n of recommendedCaps) {
    if (!seen.has(n)) {
      seen.add(n)
      caps.push(n)
    }
  }

  const items: SelectedAtomicItem[] = []
  for (const rec of result.recommendedAtomicExperiences) {
    const atom = atoms.find((a) => a.id === rec.id)
    if (!atom) continue
    const work = works.find((w) => w.id === atom.companyId)
    if (!work) continue
    const abilityName = resolveAbilityNameForAtomic(atom, work, caps, validCapabilityNames)
    if (!items.some((i) => i.atomicId === atom.id)) {
      items.push({ atomicId: atom.id, abilityName })
    }
  }

  const fromItems = new Set(
    items
      .map((i) => i.abilityName)
      .filter((n) => !n.startsWith(PROJECT_PICK_PREFIX) && !n.startsWith(SIMPLE_PICK_PREFIX)),
  )
  const mergedCaps = [...caps]
  for (const c of fromItems) {
    if (validCapabilityNames.includes(c) && !mergedCaps.includes(c)) mergedCaps.push(c)
  }

  return { items, caps: mergedCaps }
}

const getJdKeywordMap = (): Record<string, string[]> => {
  const base: Record<string, string[]> = { ...defaultJdMatchRules }
  const override = getStorageData<Record<string, unknown>>(STORAGE_KEYS.matchRulesUserOverride, {})
  for (const [cap, keywords] of Object.entries(override)) {
    if (Array.isArray(keywords) && keywords.every((k) => typeof k === 'string')) {
      base[cap] = keywords as string[]
    }
  }
  return base
}
type PdfDiagContext = {
  draft: ResumeDraft | null
  selectedAtomicItems: SelectedAtomicItem[]
  personalInfo: PersonalInfo
  workExperiences: WorkExperience[]
  educationExperiences: EducationExperience[]
  resumePdfData?: {
    personal: PersonalInfo
    selectedCapabilities: string[]
    draft: ResumeDraft
    educations: EducationExperience[]
  } | null
}

const collectPdfDraftIssues = (draft: ResumeDraft | null) => {
  const issues: string[] = []
  if (!draft) {
    issues.push('draft is null')
    return issues
  }
  if (!Array.isArray(draft.sections)) {
    issues.push('draft.sections is not an array')
    return issues
  }
  if (draft.sections.length === 0) issues.push('draft.sections is empty')

  draft.sections.forEach((section, index) => {
    if (!section || typeof section !== 'object') {
      issues.push(`section[${index}] is not an object`)
      return
    }
    if (!section.workId) issues.push(`section[${index}] missing workId`)
    if (!section.displayType) issues.push(`section[${index}] missing displayType`)
    if (!Array.isArray(section.coreAchievements)) {
      issues.push(`section[${index}].coreAchievements is not an array`)
    } else {
      section.coreAchievements.forEach((line: unknown, li: number) => {
        if (typeof line === 'string') return
        if (!line || typeof line !== 'object') {
          issues.push(`section[${index}].coreAchievements[${li}] invalid entry`)
          return
        }
        const o = line as Record<string, unknown>
        if (typeof o.id !== 'string' || !o.id.trim()) {
          issues.push(`section[${index}].coreAchievements[${li}] missing id`)
        }
      })
    }
    if (!Array.isArray(section.abilityBlocks)) issues.push(`section[${index}].abilityBlocks is not an array`)
    if (!Array.isArray(section.projectBlocks)) issues.push(`section[${index}].projectBlocks is not an array`)
    if (!Array.isArray(section.bullets)) issues.push(`section[${index}].bullets is not an array`)
    section.abilityBlocks?.forEach((block, bi) => {
      if (!block?.id) issues.push(`section[${index}].abilityBlocks[${bi}] missing id`)
      if (!Array.isArray(block?.bullets)) issues.push(`section[${index}].abilityBlocks[${bi}].bullets is not an array`)
    })
    section.projectBlocks?.forEach((block, bi) => {
      if (!block?.id) issues.push(`section[${index}].projectBlocks[${bi}] missing id`)
      if (!Array.isArray(block?.bullets)) issues.push(`section[${index}].projectBlocks[${bi}].bullets is not an array`)
    })
    section.bullets?.forEach((bullet, bi) => {
      if (!bullet?.id) issues.push(`section[${index}].bullets[${bi}] missing id`)
      if (!bullet?.text) issues.push(`section[${index}].bullets[${bi}] missing text`)
    })
  })
  return issues
}

const logPdfExportDiagnostics = (tag: string, payload: PdfDiagContext, error?: unknown) => {
  const issues = collectPdfDraftIssues(payload.draft)
  const workMap = new Set(payload.workExperiences.map((w) => w.id))
  const sectionWorkMismatches = payload.draft?.sections?.filter((s) => !workMap.has(s.workId)).map((s) => s.workId) ?? []
  const workMissingDates = payload.workExperiences.filter((w) => !w.startTime || !w.endTime).map((w) => w.id)

  console.group(`[pdf-export][diagnostic] ${tag}`)
  if (error instanceof Error) {
    console.error('error.name:', error.name)
    console.error('error.message:', redactSecretsInString(error.message))
    if (error.stack) console.error('error.stack:', redactSecretsInString(error.stack))
  } else if (error) {
    console.error('error.message:', redactSecretsInString(String((error as { message?: unknown })?.message ?? error)))
  }
  console.error('draft:', redactDeep(payload.draft))
  console.error('draft.sections:', redactDeep(payload.draft?.sections))
  console.error('selectedAtomicItems:', redactDeep(payload.selectedAtomicItems))
  console.error('personalInfo:', redactDeep(payload.personalInfo))
  console.error('workExperiences:', redactDeep(payload.workExperiences))
  console.error('educationExperiences:', redactDeep(payload.educationExperiences))
  console.error('resumePdfData:', redactDeep(payload.resumePdfData ?? null))
  console.error('draft structure issues:', issues)
  console.error('section workId mismatches:', sectionWorkMismatches)
  console.error('work missing start/end dates:', workMissingDates)
  console.groupEnd()
}

const reorder = <T,>(list: T[], from: number, to: number) => {
  const next = [...list]
  const [m] = next.splice(from, 1)
  next.splice(to, 0, m)
  return next
}

const getWorkSortTimestamp = (work: WorkExperience) => {
  const normalizeDate = (raw: string) => {
    const value = raw.trim()
    if (!value) return ''
    return value.replace(/[年./]/g, '-').replace(/月/g, '-').replace(/日/g, '')
  }
  const endRaw = (work.endTime || '').trim().toLowerCase()
  if (['至今', '现在', 'current', 'present'].includes(endRaw)) return Number.POSITIVE_INFINITY
  const end = Date.parse(normalizeDate(work.endTime || ''))
  if (!Number.isNaN(end)) return end
  const start = Date.parse(normalizeDate(work.startTime || ''))
  if (!Number.isNaN(start)) return start
  return Number.NEGATIVE_INFINITY
}

function ResumePreview({
  personal,
  resumeCoreCapabilityTags,
  draft,
  educations,
}: {
  personal: PersonalInfo
  /** 来自当前选中原子经历的能力主标签（已去重、已过滤空/「-」） */
  resumeCoreCapabilityTags: string[]
  draft: ResumeDraft
  educations: EducationExperience[]
}) {
  const personalAny = personal as Record<string, unknown>
  const resumePhoto =
    (typeof personalAny.avatarBase64 === 'string' && personalAny.avatarBase64) ||
    (typeof personalAny.avatar === 'string' && personalAny.avatar) ||
    (typeof personalAny.photo === 'string' && personalAny.photo) ||
    ''

  const extraSkillLines = getPersonalResumeSkillLines(personal)
  const showCapabilitySection = resumeCoreCapabilityTags.length > 0 || extraSkillLines.length > 0
  const sortedEducations = [...educations].sort((a, b) =>
    `${b.startTime}-${b.endTime}`.localeCompare(`${a.startTime}-${a.endTime}`),
  )

  return (
    <div className="resume-preview">
      <header className="resume-header">
        <div className="resume-top-line">
          {resumePhoto ? <img src={resumePhoto} alt="简历照片" className="resume-photo" /> : null}
          <div className="resume-name">{personal.name || '姓名'}</div>
        </div>
        <div className="resume-contact">
          <span>Phone：{personal.phone || '-'}</span>
          <span>E-Mail：{personal.email || '-'}</span>
        </div>
        {personal.intro ? <div className="resume-intro">{personal.intro}</div> : null}
      </header>

      {showCapabilitySection ? (
        <section className="resume-section">
          <div className="resume-section-title">能力标签</div>
          <div className="resume-divider" />
          {resumeCoreCapabilityTags.length > 0 ? (
            <div>核心能力：{resumeCoreCapabilityTags.join(' ｜ ')}</div>
          ) : null}
          {extraSkillLines.map((row) => (
            <div key={row.label}>
              {row.label}：{row.value}
            </div>
          ))}
        </section>
      ) : null}

      <section className="resume-section">
        <div className="resume-section-title">工作经历</div>
        <div className="resume-divider" />
        {draft.sections.map((s) => (
          <article key={s.workId} className="resume-work-item company-block">
            <div className="company-line company-header">
              <span>{s.companyTitle}</span>
              <span>{s.timeText}</span>
            </div>
            <div>{s.departmentPosition}</div>
            {s.roleSummary?.trim() ? <div className="job-summary">{s.roleSummary}</div> : null}

            {hasVisibleCoreAchievements(s.coreAchievements) ? (
              <div className="resume-subsection core-achievements-block">
                <div className="resume-subtitle section-label">核心成果：</div>
                <ul className="module-list resume-list">
                  {coreAchievementLinesToTexts(s.coreAchievements).map((text, i) => (
                    <li key={`${text}-${i}`}>{text}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {companySectionHasAtomicBullets(s) ? (
              <div className="resume-subsection">
                {sectionHasKeyWorkExperience(s) ? (
                  <>
                    <div className="resume-subtitle section-label">关键工作：</div>
                    {s.displayType === '能力结构'
                      ? s.abilityBlocks.map((b) => (
                          <div key={b.id} className="resume-group ability-block">
                            <div className="resume-group-title module-title ability-title">{b.title}</div>
                            <ul className="module-list resume-list">
                              {b.bullets.map((bl) => (
                                <li key={bl.id}>{bl.text}</li>
                              ))}
                            </ul>
                          </div>
                        ))
                      : null}
                    {s.displayType !== '能力结构' ? (
                      <div className="resume-group">
                        <ul className="module-list resume-list">
                          {s.bullets.map((bl) => (
                            <li key={bl.id}>{bl.text}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </>
                ) : null}

                {sectionHasProjectExperience(s) ? (
                  <>
                    <div
                      className={
                        sectionHasKeyWorkExperience(s)
                          ? 'resume-subtitle section-label mt-3'
                          : 'resume-subtitle section-label'
                      }
                    >
                      项目经历：
                    </div>
                    {s.projectBlocks.map((p) => (
                      <div key={p.id} className="resume-group project-block">
                        <div className="resume-group-title module-title project-title">{p.title}</div>
                        <ul className="module-list resume-list">
                          {p.bullets.map((bl) => (
                            <li key={bl.id}>{bl.text}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </>
                ) : null}
              </div>
            ) : null}
          </article>
        ))}
      </section>

      <section className="resume-section">
        <div className="resume-section-title">教育经历</div>
        <div className="resume-divider" />
        {sortedEducations.map((e) => (
            <div key={e.id} className="resume-education-item">
              <div className="company-line">
                <span>{e.schoolName} {e.degree} {e.major}</span>
                <span>{e.startTime} - {e.endTime}</span>
              </div>
              {e.note ? <div>{e.note}</div> : null}
            </div>
          ))}
      </section>
    </div>
  )
}

export function ResumeBuilderPage() {
  const navigate = useNavigate()
  const previewRef = useRef<HTMLDivElement | null>(null)
  const personal = useMemo(() => {
    const raw = getStorageData<Record<string, unknown>>(
      STORAGE_KEYS.personalInfo,
      {},
      [LEGACY_STORAGE_KEYS.personalInfo],
    )
    return normalizePersonalInfoFromStorage(raw) as PersonalInfo
  }, [])
  const works = useMemo(
    () =>
      getStorageData<WorkExperience[]>(STORAGE_KEYS.workExperiences, [], [LEGACY_STORAGE_KEYS.workExperiences]).filter(
        (w) => w.isVisible,
      ),
    [],
  )
  const atoms = useMemo(
    () =>
      getStorageData<AtomicExperience[]>(STORAGE_KEYS.atomicExperiences, [], [LEGACY_STORAGE_KEYS.atomicExperiences]),
    [],
  )
  const achievements = useMemo(
    () =>
      getStorageData<KeyAchievement[]>(STORAGE_KEYS.coreAchievements, [], [LEGACY_STORAGE_KEYS.coreAchievements]).map(
        (k) => ({ ...k, showInResume: k.showInResume !== false }),
      ),
    [],
  )
  const capabilities = useMemo(
    () =>
      getStorageData<CapabilityConfig[]>(STORAGE_KEYS.abilityConfigs, [], [LEGACY_STORAGE_KEYS.abilityConfigs])
        .filter((c) => c.useAsResumeModule)
        .map((c) => c.name),
    [],
  )
  const educations = useMemo(
    () => getStorageData<EducationExperience[]>(STORAGE_KEYS.educationExperiences, []),
    [],
  )

  const [targetRole, setTargetRole] = useState('')
  const [jd, setJd] = useState('')
  const [selectedCapabilities, setSelectedCapabilities] = useState<string[]>([])
  const [selectedAtomicItems, setSelectedAtomicItems] = useState<SelectedAtomicItem[]>([])
  const [dragCap, setDragCap] = useState<string | null>(null)
  const [dragAtomic, setDragAtomic] = useState<string | null>(null)
  const [dragProject, setDragProject] = useState<string | null>(null)
  const [dragCore, setDragCore] = useState<string | null>(null)
  const [dragSection, setDragSection] = useState<string | null>(null)
  const [draft, setDraft] = useState<ResumeDraft | null>(null)
  const [viewMode, setViewMode] = useState<ViewMode>('edit')
  const [mergeSelectionBySection, setMergeSelectionBySection] = useState<Record<string, string[]>>({})
  const [expandedByCompany, setExpandedByCompany] = useState<Record<string, boolean>>({})
  const [activeModuleByCompany, setActiveModuleByCompany] = useState<Record<string, string>>({})
  const [parseFeedback, setParseFeedback] = useState('')
  /** 规则匹配成功后的轻量提示（与 AI 成功提示互斥展示） */
  const [ruleMatchApplyHint, setRuleMatchApplyHint] = useState('')
  const [aiMatchResult, setAiMatchResult] = useState<AiJdMatchResult | null>(null)
  const [aiMatchModalOpen, setAiMatchModalOpen] = useState(false)
  const [aiMatchLoading, setAiMatchLoading] = useState(false)
  const [aiMatchError, setAiMatchError] = useState('')
  const [aiMatchApplyHint, setAiMatchApplyHint] = useState('')
  /** AI 推荐确认面板：按列表下标勾选，避免 render 时用 AI 结果覆盖用户选择 */
  const [aiPanelCapChecked, setAiPanelCapChecked] = useState<Record<string, boolean>>({})
  const [aiPanelCoreChecked, setAiPanelCoreChecked] = useState<Record<string, boolean>>({})
  const [aiPanelAtomChecked, setAiPanelAtomChecked] = useState<Record<string, boolean>>({})
  /** 最近一次 AI 确认后，对「本次出现在 AI 推荐列表中的核心成果 id」的勾选结果；不影响数据页 showInResume */
  const [resumeCoreAchievementPick, setResumeCoreAchievementPick] = useState<CoreResumePick>('default')
  const [aiMatchHelpOpen, setAiMatchHelpOpen] = useState(false)
  const [aiMatchBubbleShiftX, setAiMatchBubbleShiftX] = useState(0)
  const aiMatchAnchorRef = useRef<HTMLDivElement | null>(null)
  const aiMatchBubbleRef = useRef<HTMLDivElement | null>(null)
  const aiMatchHelpCloseTimerRef = useRef<number | null>(null)

  const clearAiMatchHelpCloseTimer = () => {
    if (aiMatchHelpCloseTimerRef.current != null) {
      window.clearTimeout(aiMatchHelpCloseTimerRef.current)
      aiMatchHelpCloseTimerRef.current = null
    }
  }

  const scheduleAiMatchHelpClose = () => {
    clearAiMatchHelpCloseTimer()
    aiMatchHelpCloseTimerRef.current = window.setTimeout(() => {
      aiMatchHelpCloseTimerRef.current = null
      setAiMatchHelpOpen(false)
    }, 180)
  }

  const openAiMatchHelp = () => {
    clearAiMatchHelpCloseTimer()
    setAiMatchHelpOpen(true)
  }
  const [pdfLoading, setPdfLoading] = useState(false)
  const [pdfExportError, setPdfExportError] = useState('')
  const [sectionOrder, setSectionOrder] = useState<string[]>(() =>
    getStorageData<string[]>(STORAGE_KEYS.resumeSectionOrder, []),
  )
  const selectedAtomicById = useMemo(
    () => new Map(selectedAtomicItems.map((item) => [item.atomicId, item.abilityName])),
    [selectedAtomicItems],
  )

  const resumeHeaderCapabilityTags = useMemo(
    () => collectResumePrimaryCapabilitiesFromAtomicSelection(selectedAtomicItems, atoms),
    [selectedAtomicItems, atoms],
  )

  const atomicsByCompany = useMemo(() => {
    const grouped = atoms.reduce<Record<string, AtomicExperience[]>>((acc, atom) => {
      if (!acc[atom.companyId]) acc[atom.companyId] = []
      acc[atom.companyId].push(atom)
      return acc
    }, {})
    return grouped
  }, [atoms])
  const companyCards = useMemo(
    () =>
      [...works]
        .sort((a, b) => getWorkSortTimestamp(b) - getWorkSortTimestamp(a))
        .map((work) => {
          const items = atomicsByCompany[work.id] ?? []
          if (items.length === 0) return null
          const isSimplePicker = work.displayStructureType === '简单 bullet point'
          const modules: AtomicPickerModule[] = isSimplePicker ? [] : buildAtomicPickerModules(items)
          return {
            work,
            items,
            modules,
            pickerMode: isSimplePicker ? ('simple' as const) : ('mixed' as const),
          }
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x)),
    [atomicsByCompany, works],
  )

  type AiMatchCompanyBlock = {
    workId: string
    companyName: string
    coreRows: { rec: AiJdCoreAchievementRecommendation; index: number; description: string }[]
    atomRows: { rec: AiJdAtomicRecommendation; index: number }[]
  }

  const aiMatchModalByCompany = useMemo(() => {
    if (!aiMatchResult) return [] as AiMatchCompanyBlock[]
    const merged = new Map<string, AiMatchCompanyBlock>()

    const ensure = (workId: string, companyName: string) => {
      if (!merged.has(workId)) merged.set(workId, { workId, companyName, coreRows: [], atomRows: [] })
      return merged.get(workId)!
    }

    aiMatchResult.recommendedCoreAchievements.forEach((rec, index) => {
      const ach = achievements.find((a) => a.id === rec.id)
      const work = ach ? works.find((w) => w.id === ach.companyId) : undefined
      const workId = work?.id ?? (ach?.companyId ? `orphan-${ach.companyId}` : `orphan-${rec.id}`)
      const companyName = work?.companyName ?? '（未知公司）'
      const description = ach?.description ?? '（本地无此 id，确认时将忽略）'
      ensure(workId, companyName).coreRows.push({ rec, index, description })
    })

    aiMatchResult.recommendedAtomicExperiences.forEach((rec, index) => {
      const atom = atoms.find((a) => a.id === rec.id)
      const work = atom ? works.find((w) => w.id === atom.companyId) : undefined
      const workId = work?.id ?? (atom?.companyId ? `orphan-${atom.companyId}` : `orphan-${rec.id}`)
      const companyName = work?.companyName ?? '（未知公司）'
      ensure(workId, companyName).atomRows.push({ rec, index })
    })

    const orderedWorkIds = [...works]
      .sort((a, b) => getWorkSortTimestamp(b) - getWorkSortTimestamp(a))
      .map((w) => w.id)
    const out: AiMatchCompanyBlock[] = []
    const seen = new Set<string>()
    for (const id of orderedWorkIds) {
      const g = merged.get(id)
      if (g && (g.coreRows.length > 0 || g.atomRows.length > 0)) {
        out.push(g)
        seen.add(id)
      }
    }
    for (const g of merged.values()) {
      if (!seen.has(g.workId) && (g.coreRows.length > 0 || g.atomRows.length > 0)) out.push(g)
    }
    return out
  }, [achievements, aiMatchResult, atoms, works])

  useEffect(() => {
    if (!aiMatchModalOpen || !aiMatchResult) return
    const nextCaps: Record<string, boolean> = {}
    aiMatchResult.recommendedCapabilities.forEach((_, i) => {
      nextCaps[`c-${i}`] = true
    })
    const nextAtoms: Record<string, boolean> = {}
    aiMatchResult.recommendedAtomicExperiences.forEach((_, i) => {
      nextAtoms[`a-${i}`] = true
    })
    const nextCores: Record<string, boolean> = {}
    aiMatchResult.recommendedCoreAchievements.forEach((_, i) => {
      nextCores[`k-${i}`] = true
    })
    setAiPanelCapChecked(nextCaps)
    setAiPanelCoreChecked(nextCores)
    setAiPanelAtomChecked(nextAtoms)
  }, [aiMatchModalOpen, aiMatchResult])

  useEffect(() => {
    setStorageData(STORAGE_KEYS.resumeSectionOrder, sectionOrder)
  }, [sectionOrder])

  const AI_MATCH_BUBBLE_W = 300

  const updateAiMatchBubbleShift = useCallback(() => {
    if (!aiMatchHelpOpen) return
    const anchor = aiMatchAnchorRef.current
    const bubble = aiMatchBubbleRef.current
    if (!anchor || !bubble) return
    const ar = anchor.getBoundingClientRect()
    const bw = bubble.offsetWidth || AI_MATCH_BUBBLE_W
    const gap = 12
    const margin = 10
    const rightEdge = ar.right + gap + bw
    const overflow = Math.max(0, rightEdge - (window.innerWidth - margin))
    setAiMatchBubbleShiftX(overflow)
  }, [aiMatchHelpOpen])

  useLayoutEffect(() => {
    if (!aiMatchHelpOpen) {
      setAiMatchBubbleShiftX(0)
      return
    }
    updateAiMatchBubbleShift()
    const id = window.requestAnimationFrame(() => updateAiMatchBubbleShift())
    return () => window.cancelAnimationFrame(id)
  }, [aiMatchHelpOpen, updateAiMatchBubbleShift])

  useEffect(() => {
    if (!aiMatchHelpOpen) return
    const onResizeOrScroll = () => updateAiMatchBubbleShift()
    window.addEventListener('resize', onResizeOrScroll)
    window.addEventListener('scroll', onResizeOrScroll, true)
    return () => {
      window.removeEventListener('resize', onResizeOrScroll)
      window.removeEventListener('scroll', onResizeOrScroll, true)
    }
  }, [aiMatchHelpOpen, updateAiMatchBubbleShift])

  useEffect(() => () => clearAiMatchHelpCloseTimer(), [])

  const toggleAtomic = (abilityName: string, atomicId: string) => {
    setSelectedAtomicItems((prev) => {
      const existing = prev.find((x) => x.atomicId === atomicId)
      let next: SelectedAtomicItem[]
      if (existing?.abilityName === abilityName) {
        next = prev.filter((x) => !(x.atomicId === atomicId && x.abilityName === abilityName))
      } else {
        // 方案B：如果该原子经历已归属其他模块，自动移除并移动到当前模块
        next = [...prev.filter((x) => x.atomicId !== atomicId), { abilityName, atomicId }]
      }
      if (draft) setDraft(buildDraft(next, selectedCapabilities))
      if (!abilityName.startsWith(PROJECT_PICK_PREFIX) && !abilityName.startsWith(SIMPLE_PICK_PREFIX)) {
        setSelectedCapabilities((prevCaps) => {
          const needed = new Set(
            next
              .map((item) => item.abilityName)
              .filter((name) => !name.startsWith(PROJECT_PICK_PREFIX) && !name.startsWith(SIMPLE_PICK_PREFIX)),
          )
          const kept = prevCaps.filter((cap) => needed.has(cap))
          const added = Array.from(needed).filter((cap) => !prevCaps.includes(cap))
          return [...kept, ...added]
        })
      }
      return next
    })
  }

  const toggleCompanyAtomics = (abilityName: string, atomicIds: string[]) => {
    if (atomicIds.length === 0) return
    setSelectedAtomicItems((prev) => {
      const selectedByAtomicId = new Map(prev.map((item) => [item.atomicId, item.abilityName]))
      const allCheckedInCurrentAbility = atomicIds.every((id) => selectedByAtomicId.get(id) === abilityName)
      const nextBase = prev.filter((item) => !atomicIds.includes(item.atomicId))
      const next = allCheckedInCurrentAbility
        ? nextBase
        : [...nextBase, ...atomicIds.map((atomicId) => ({ abilityName, atomicId }))]
      if (draft) setDraft(buildDraft(next, selectedCapabilities))
      if (!abilityName.startsWith(PROJECT_PICK_PREFIX) && !abilityName.startsWith(SIMPLE_PICK_PREFIX)) {
        setSelectedCapabilities((prevCaps) => {
          const needed = new Set(
            next
              .map((item) => item.abilityName)
              .filter((name) => !name.startsWith(PROJECT_PICK_PREFIX) && !name.startsWith(SIMPLE_PICK_PREFIX)),
          )
          const kept = prevCaps.filter((cap) => needed.has(cap))
          const added = Array.from(needed).filter((cap) => !prevCaps.includes(cap))
          return [...kept, ...added]
        })
      }
      return next
    })
  }

  const resetAtomicSelections = () => {
    setSelectedAtomicItems([])
    setSelectedCapabilities([])
    if (draft) setDraft(buildDraft([], selectedCapabilities))
  }

  const resetCompanySelections = (companyId: string) => {
    setSelectedAtomicItems((prev) => {
      const next = prev.filter((item) => {
        const atom = atoms.find((a) => a.id === item.atomicId)
        return atom?.companyId !== companyId
      })
      const neededCaps = new Set(
        next
          .map((item) => item.abilityName)
          .filter((name) => !name.startsWith(PROJECT_PICK_PREFIX) && !name.startsWith(SIMPLE_PICK_PREFIX)),
      )
      setSelectedCapabilities((prevCaps) => prevCaps.filter((cap) => neededCaps.has(cap)))
      if (draft) setDraft(buildDraft(next, selectedCapabilities))
      return next
    })
  }

  const buildDraft = (
    selectedItems: SelectedAtomicItem[],
    caps: string[],
    sectionOrderOverride?: string[],
    corePickArg?: CoreResumePick,
  ): ResumeDraft => {
    const effectivePick: CoreResumePick = corePickArg === undefined ? resumeCoreAchievementPick : corePickArg
    const aiPickedIds = effectivePick instanceof Map ? new Set(effectivePick.keys()) : null
    const selectedByAtomicId = new Map(selectedItems.map((item) => [item.atomicId, item.abilityName]))
    const order = new Map(selectedItems.map((item, i) => [item.atomicId, i]))
    const defaultSortedWorks = [...works].sort((a, b) => getWorkSortTimestamp(b) - getWorkSortTimestamp(a))
    const effectiveOrder = sectionOrderOverride ?? sectionOrder
    const orderMap = new Map(effectiveOrder.map((id, index) => [id, index]))
    const sortedWorks = [...defaultSortedWorks].sort((a, b) => {
      const aOrder = orderMap.get(a.id)
      const bOrder = orderMap.get(b.id)
      if (aOrder === undefined && bOrder === undefined) return 0
      if (aOrder === undefined) return 1
      if (bOrder === undefined) return -1
      return aOrder - bOrder
    })

    const sections = sortedWorks.map((w) => {
      const companyAtoms = atoms
        .filter((a) => a.companyId === w.id && selectedByAtomicId.has(a.id))
        .sort((a, b) => (order.get(a.id) ?? 99999) - (order.get(b.id) ?? 99999))
      const makeBullet = (a: AtomicExperience): Bullet => ({ id: crypto.randomUUID(), atomicId: a.id, text: a.statement })

      const projectAtoms = companyAtoms.filter((a) => Boolean(a.projectName?.trim()))
      const nonProjectAtoms = companyAtoms.filter((a) => !a.projectName?.trim())

      const prevSec = draft?.sections.find((sec) => sec.workId === w.id)

      const usesAbilityBlocks = effectiveKeyWorkUsesAbilityBlocks(
        w.displayStructureType,
        projectAtoms.length,
        nonProjectAtoms,
      )

      const abilityBlocks: MergeableAbilityBlock[] = usesAbilityBlocks
        ? caps
            .map((cap) => ({
              id: crypto.randomUUID(),
              title: cap,
              sourceCapabilities: [cap],
              bullets: nonProjectAtoms.filter((a) => selectedByAtomicId.get(a.id) === cap).map(makeBullet),
            }))
            .filter((g) => g.bullets.length > 0)
        : []

      const projectMap = new Map<string, AtomicExperience[]>()
      projectAtoms.forEach((a) => {
        const key = a.projectName.trim()
        const arr = projectMap.get(key) ?? []
        arr.push(a)
        projectMap.set(key, arr)
      })

      const projectTitleByBulletSig = new Map<string, string>()
      if (prevSec?.projectBlocks?.length) {
        for (const pb of prevSec.projectBlocks) {
          const sig = [...pb.bullets].map((b) => b.atomicId).sort().join('\0')
          if (pb.title.trim()) projectTitleByBulletSig.set(sig, pb.title)
        }
      }

      const projectBlocks = [...projectMap.entries()].map(([sourceKey, group]) => {
        const bullets = group.map(makeBullet)
        const sig = [...bullets].map((b) => b.atomicId).sort().join('\0')
        const preserved = projectTitleByBulletSig.get(sig)
        const autoTitle = buildProjectExperienceTitle(group)
        const title =
          preserved !== undefined && preserved.trim() !== '' ? preserved.trim() : autoTitle
        return {
          id: crypto.randomUUID(),
          title,
          sourceProjectKey: sourceKey,
          bullets,
        }
      })

      const bullets: Bullet[] = usesAbilityBlocks ? [] : nonProjectAtoms.map(makeBullet)

      const displayType: '能力结构' | '简单 bullet point' = usesAbilityBlocks ? '能力结构' : '简单 bullet point'

      const coreAchievementTexts = achievements
        .filter((k) => k.companyId === w.id)
        .filter((k) => {
          if (effectivePick === 'default') return k.showInResume !== false
          const listed = aiPickedIds?.has(k.id) ?? false
          if (listed) return effectivePick.get(k.id) === true
          return k.showInResume !== false
        })
        .map((k) => k.description)

      const prevCoreLines = normalizeCoreAchievementLines(prevSec?.coreAchievements as unknown)
      const coreAchievements = mergeCoreLinesPreserveIds(
        prevCoreLines.length ? prevCoreLines : undefined,
        coreAchievementTexts,
      )

      return {
        workId: w.id,
        companyTitle: w.isInternship ? `${w.companyName}（实习）` : w.companyName,
        timeText: `${w.startTime} - ${w.endTime}`,
        departmentPosition: w.department ? `${w.department}｜${w.position}` : w.position,
        roleSummary: prevSec ? prevSec.roleSummary : w.roleSummary,
        displayType,
        coreAchievements,
        abilityBlocks,
        bullets,
        projectBlocks,
      } satisfies CompanySection
    })

    return { sections }
  }

  const generateManually = () => {
    setResumeCoreAchievementPick('default')
    setSectionOrder([])
    setDraft(buildDraft(selectedAtomicItems, selectedCapabilities, []))
  }

  const parseAndGenerate = () => {
    setAiMatchApplyHint('')
    setRuleMatchApplyHint('')
    setParseFeedback('')
    const jdText = jd.trim()
    if (!jdText) {
      setParseFeedback('请先输入岗位 JD，或使用手动选择方式生成简历。')
      return
    }

    const keywordMap = getJdKeywordMap()
    const text = `${targetRole} ${jd}`.toLowerCase()
    const capabilityScores = capabilities
      .map((cap) => {
        const keywords = keywordMap[cap] ?? []
        const hitCount = keywords.reduce((count, keyword) => count + (text.includes(keyword.toLowerCase()) ? 1 : 0), 0)
        return { cap, score: hitCount }
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)

    if (capabilityScores.length === 0) {
      setResumeCoreAchievementPick('default')
      setSelectedCapabilities([])
      setSelectedAtomicItems([])
      setSectionOrder([])
      setDraft(buildDraft([], [], []))
      setViewMode('edit')
      setParseFeedback('未匹配到能力关键词，请手动选择能力模块与原子经历。')
      return
    }

    const pickedCount = Math.min(5, capabilityScores.length)
    const pickedCaps = capabilityScores.slice(0, pickedCount).map((item) => item.cap)
    const matchedKeywordSet = new Set(
      pickedCaps.flatMap((cap) => (keywordMap[cap] ?? []).map((k) => k.toLowerCase())),
    )

    const recommendationByAtomicId = new Map<
      string,
      { module: string; score: number; isPrimary: boolean; atomic: AtomicExperience }
    >()
    atoms.forEach((atom) => {
      pickedCaps.forEach((cap) => {
        const primaryScore = atom.primaryCapability === cap ? 5 : 0
        const secondaryScore = atom.secondaryCapabilities.includes(cap) ? 3 : 0
        if (primaryScore === 0 && secondaryScore === 0) return
        const statement = atom.statement.toLowerCase()
        const statementHitScore = Array.from(matchedKeywordSet).reduce(
          (count, keyword) => count + (statement.includes(keyword) ? 1 : 0),
          0,
        )
        const totalScore = primaryScore + secondaryScore + statementHitScore
        const current = recommendationByAtomicId.get(atom.id)
        const isPrimary = primaryScore > 0
        if (
          !current ||
          totalScore > current.score ||
          (totalScore === current.score && isPrimary && !current.isPrimary)
        ) {
          recommendationByAtomicId.set(atom.id, { module: cap, score: totalScore, isPrimary, atomic: atom })
        }
      })
    })

    const scoredByModule = new Map<string, { atomic: AtomicExperience; score: number }[]>()
    pickedCaps.forEach((cap) => scoredByModule.set(cap, []))
    recommendationByAtomicId.forEach((item) => {
      const list = scoredByModule.get(item.module)
      if (!list) return
      list.push({ atomic: item.atomic, score: item.score })
    })

    const recommendedItems: SelectedAtomicItem[] = []
    pickedCaps.forEach((cap) => {
      const ranked = (scoredByModule.get(cap) ?? [])
        .sort((a, b) => b.score - a.score)
        .slice(0, 5)
      ranked.forEach(({ atomic }) => {
        const work = works.find((w) => w.id === atomic.companyId)
        if (!work) return
        const workItems = atomicsByCompany[work.id] ?? []
        const pickerMode = inferAtomicPickerMode(work.displayStructureType, workItems)
        const abilityName =
          pickerMode === 'capability'
            ? cap
            : pickerMode === 'project'
              ? `${PROJECT_PICK_PREFIX}${work.id}`
              : `${SIMPLE_PICK_PREFIX}${work.id}`
        if (!recommendedItems.some((item) => item.atomicId === atomic.id)) {
          recommendedItems.push({ abilityName, atomicId: atomic.id })
        }
      })
    })

    setResumeCoreAchievementPick('default')
    setSelectedCapabilities(pickedCaps)
    setSelectedAtomicItems(recommendedItems)
    setSectionOrder([])
    setDraft(buildDraft(recommendedItems, pickedCaps, []))
    setViewMode('edit')
    setParseFeedback('')
    setRuleMatchApplyHint('已根据规则匹配生成简历，可继续手动调整。')
  }

  const handleAiMatchJd = async () => {
    clearAiMatchHelpCloseTimer()
    setAiMatchHelpOpen(false)
    setAiMatchError('')
    setParseFeedback('')
    setRuleMatchApplyHint('')
    setAiMatchApplyHint('')
    setAiMatchModalOpen(false)
    setAiMatchResult(null)
    setResumeCoreAchievementPick('default')
    const jdText = jd.trim()
    const roleText = targetRole.trim()
    if (!jdText && !roleText) {
      setAiMatchError('请先填写目标岗位或岗位 JD。')
      return
    }
    if (!isAiConfigured()) {
      setAiMatchError('请先前往「AI 能力 → AI 设置」配置 API Key、Base URL 和 Model 后再使用 AI 匹配。')
      return
    }
    if (atoms.length === 0) {
      setAiMatchError('当前还没有原子经历，请先在「数据管理 → 原子经历」中录入或导入原子经历。')
      return
    }
    if (capabilities.length === 0) {
      setAiMatchError('当前还没有能力标签，请先在「数据管理 → 标签配置」中配置能力标签。')
      return
    }

    const workById = new Map(works.map((w) => [w.id, w]))
    const prompt = buildJdMatchPrompt({
      targetRole: roleText,
      jdText,
      capabilities,
      atomicExperiences: atoms.map((a) => ({
        id: a.id,
        companyName: workById.get(a.companyId)?.companyName ?? '',
        primaryCapability: a.primaryCapability,
        secondaryCapabilities: a.secondaryCapabilities,
        projectName: a.projectName,
        name: a.name,
        statement: a.statement,
      })),
      companies: works.map((w) => ({
        id: w.id,
        companyName: w.companyName,
        position: w.position,
        department: w.department,
        timeRange: `${w.startTime} - ${w.endTime}`,
        roleSummary: w.roleSummary,
        displayStructureType: w.displayStructureType,
      })),
      coreAchievements: achievements.map((k) => {
        const w = works.find((x) => x.id === k.companyId)
        return {
          id: k.id,
          companyId: k.companyId,
          companyName: w?.companyName ?? '',
          description: k.description,
        }
      }),
    })

    setAiMatchLoading(true)
    try {
      const raw = await callAI(prompt)
      const parsed = parseAiJdMatchResponse(raw)
      setAiMatchResult(parsed)
      setAiMatchModalOpen(true)
    } catch (e) {
      if (e instanceof AiJdMatchParseError) {
        setAiMatchError(e.message)
      } else if (e instanceof AiRequestError) {
        setAiMatchError(e.message)
      } else {
        setAiMatchError('AI 请求失败，请检查 API Key、Base URL 和 Model 配置。')
      }
    } finally {
      setAiMatchLoading(false)
    }
  }

  const closeAiMatchModal = () => {
    setAiMatchModalOpen(false)
    setAiMatchResult(null)
    setAiMatchError('')
    setAiPanelCapChecked({})
    setAiPanelCoreChecked({})
    setAiPanelAtomChecked({})
  }

  const confirmAiMatchAndBuildResume = () => {
    if (!aiMatchResult) return
    setAiMatchError('')
    setParseFeedback('')
    setRuleMatchApplyHint('')
    setAiMatchApplyHint('')
    const filteredResult: AiJdMatchResult = {
      summary: aiMatchResult.summary,
      recommendedCapabilities: aiMatchResult.recommendedCapabilities.filter(
        (_, i) => aiPanelCapChecked[`c-${i}`] !== false,
      ),
      recommendedCoreAchievements: aiMatchResult.recommendedCoreAchievements.filter(
        (_, i) => aiPanelCoreChecked[`k-${i}`] !== false,
      ),
      recommendedAtomicExperiences: aiMatchResult.recommendedAtomicExperiences.filter(
        (_, i) => aiPanelAtomChecked[`a-${i}`] !== false,
      ),
    }
    const atomIdSet = new Set(atoms.map((a) => a.id))
    for (const rec of filteredResult.recommendedAtomicExperiences) {
      if (!atomIdSet.has(rec.id)) {
        console.warn('[AI JD匹配] 忽略未找到的原子经历 id:', rec.id)
      }
    }
    const achievementIdSet = new Set(achievements.map((a) => a.id))
    const corePickMap = new Map<string, boolean>()
    aiMatchResult.recommendedCoreAchievements.forEach((rec, i) => {
      if (!achievementIdSet.has(rec.id)) return
      corePickMap.set(rec.id, aiPanelCoreChecked[`k-${i}`] !== false)
    })
    const hasAnyCoreChecked = [...corePickMap.values()].some(Boolean)

    const { items, caps } = buildSelectionFromAiMatch(filteredResult, atoms, works, capabilities)
    const hasAtomicOrCap = items.length > 0 || caps.length > 0
    if (!hasAtomicOrCap && !hasAnyCoreChecked) {
      setAiMatchError('没有可应用的推荐结果，请至少勾选一项能力、核心成果或原子经历，并确认 id 与本地数据一致。')
      return
    }
    const pickToApply: CoreResumePick = corePickMap.size > 0 ? corePickMap : 'default'
    setResumeCoreAchievementPick(pickToApply)
    setSelectedCapabilities(caps)
    setSelectedAtomicItems(items)
    setSectionOrder([])
    setDraft(buildDraft(items, caps, [], pickToApply))
    setViewMode('edit')
    setAiMatchModalOpen(false)
    setAiMatchResult(null)
    setAiPanelCapChecked({})
    setAiPanelCoreChecked({})
    setAiPanelAtomChecked({})
    setAiMatchApplyHint('已根据 AI 推荐生成简历，可继续手动调整。')
  }

  const updateSection = (workId: string, updater: (s: CompanySection) => CompanySection) =>
    setDraft((prev) =>
      prev ? { ...prev, sections: prev.sections.map((s) => (s.workId === workId ? updater(s) : s)) } : prev,
    )

  const applySectionReorder = (fromWorkId: string, toWorkId: string) => {
    setDraft((prev) => {
      if (!prev) return prev
      const from = prev.sections.findIndex((s) => s.workId === fromWorkId)
      const to = prev.sections.findIndex((s) => s.workId === toWorkId)
      if (from < 0 || to < 0 || from === to) return prev
      const nextSections = reorder(prev.sections, from, to)
      setSectionOrder(nextSections.map((s) => s.workId))
      return { ...prev, sections: nextSections }
    })
  }

  const onDeleteAbilityBlock = (workId: string, block: MergeableAbilityBlock) => {
    updateSection(workId, (s) => ({ ...s, abilityBlocks: s.abilityBlocks.filter((b) => b.id !== block.id) }))
    setMergeSelectionBySection((prev) => ({
      ...prev,
      [workId]: (prev[workId] ?? []).filter((id) => id !== block.id),
    }))
    if (!block.mergedFrom || block.mergedFrom.length <= 1) {
      setSelectedCapabilities((prev) => prev.filter((c) => !block.sourceCapabilities.includes(c)))
    }
  }

  const mergeTwoBlocks = (workId: string, firstId: string, secondId: string) => {
    updateSection(workId, (s) => {
      const first = s.abilityBlocks.find((b) => b.id === firstId)
      const second = s.abilityBlocks.find((b) => b.id === secondId)
      if (!first || !second || first.id === second.id) return s
      const firstIndex = s.abilityBlocks.findIndex((b) => b.id === firstId)
      const secondIndex = s.abilityBlocks.findIndex((b) => b.id === secondId)
      const insertIndex = Math.min(firstIndex, secondIndex)
      const firstBase: AbilityBlock = {
        id: first.id,
        title: first.title,
        sourceCapabilities: first.sourceCapabilities,
        bullets: first.bullets,
      }
      const secondBase: AbilityBlock = {
        id: second.id,
        title: second.title,
        sourceCapabilities: second.sourceCapabilities,
        bullets: second.bullets,
      }
      const merged: AbilityBlock = {
        id: crypto.randomUUID(),
        title: `${first.title}及${second.title}`,
        sourceCapabilities: [...new Set([...first.sourceCapabilities, ...second.sourceCapabilities])],
        bullets: [...first.bullets, ...second.bullets],
      }
      const mergedBlock: MergeableAbilityBlock = {
        ...merged,
        mergedFrom: [first.title, second.title],
        splitPayload: { first: firstBase, second: secondBase },
      }
      const remained = s.abilityBlocks.filter((b) => b.id !== firstId && b.id !== secondId)
      const next = [...remained]
      next.splice(insertIndex, 0, mergedBlock)
      return { ...s, abilityBlocks: next }
    })
    setMergeSelectionBySection((prev) => ({ ...prev, [workId]: [] }))
  }

  const splitMergedBlock = (workId: string, mergedBlockId: string) => {
    updateSection(workId, (section) => {
      const mergedIndex = section.abilityBlocks.findIndex((b) => b.id === mergedBlockId)
      if (mergedIndex < 0) return section
      const merged = section.abilityBlocks[mergedIndex] as MergeableAbilityBlock
      if (!merged.splitPayload) return section
      const nextBlocks = [...section.abilityBlocks]
      nextBlocks.splice(mergedIndex, 1, merged.splitPayload.first, merged.splitPayload.second)
      return { ...section, abilityBlocks: nextBlocks }
    })
    setMergeSelectionBySection((prev) => ({ ...prev, [workId]: [] }))
  }

  const toggleMergeSelection = (workId: string, blockId: string) => {
    setMergeSelectionBySection((prev) => {
      const selected = prev[workId] ?? []
      const exists = selected.includes(blockId)
      if (exists) {
        return { ...prev, [workId]: selected.filter((id) => id !== blockId) }
      }
      if (selected.length >= 2) {
        return { ...prev, [workId]: [selected[1], blockId] }
      }
      return { ...prev, [workId]: [...selected, blockId] }
    })
  }

  const pdfFileName = useMemo(() => {
    const safeName = personal.name || '姓名'
    const roleName = targetRole.trim()
    return roleName ? `${safeName}_${roleName}_简历.pdf` : `${safeName}_简历.pdf`
  }, [personal.name, targetRole])
  const resumePdfData = useMemo(() => {
    try {
      if (!draft || !Array.isArray(draft.sections) || draft.sections.length === 0) return null
      return {
        personal,
        /** 与预览一致：由当前选中原子经历汇总能力主标签；buildDraft 仍使用 state 中的 selectedCapabilities */
        selectedCapabilities: resumeHeaderCapabilityTags,
        draft,
        educations,
      }
    } catch (error) {
      logPdfExportDiagnostics(
        'resumePdfData-build-failed',
        {
          draft,
          selectedAtomicItems,
          personalInfo: personal,
          workExperiences: works,
          educationExperiences: educations,
          resumePdfData: null,
        },
        error,
      )
      return null
    }
  }, [draft, personal, educations, resumeHeaderCapabilityTags])

  const handleExportPdf = async () => {
    if (!resumePdfData) {
      logPdfExportDiagnostics('resumePdfData-null-before-export', {
        draft,
        selectedAtomicItems,
        personalInfo: personal,
        workExperiences: works,
        educationExperiences: educations,
        resumePdfData: null,
      })
      return
    }
    setPdfExportError('')
    setPdfLoading(true)
    try {
      const response = await fetch('/api/export-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(resumePdfData),
      })
      if (!response.ok) {
        throw new Error(`Request failed: ${response.status}`)
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = pdfFileName
      link.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      logPdfExportDiagnostics(
        'export-request-failed',
        {
          draft,
          selectedAtomicItems,
          personalInfo: personal,
          workExperiences: works,
          educationExperiences: educations,
          resumePdfData,
        },
        error,
      )
      setPdfExportError('PDF数据生成失败，请检查简历数据。')
    } finally {
      setPdfLoading(false)
    }
  }

  const resumePhoto = useMemo(() => {
    const payload = personal as Record<string, unknown>
    const avatarBase64 = typeof payload.avatarBase64 === 'string' ? payload.avatarBase64 : ''
    const avatar = typeof payload.avatar === 'string' ? payload.avatar : ''
    const photo = typeof payload.photo === 'string' ? payload.photo : ''
    return avatarBase64 || avatar || photo || ''
  }, [personal])

  const removeAtomicFromDraftAndSelection = (atomicId: string) => {
    const assignedCap = selectedAtomicById.get(atomicId)
    if (!assignedCap) return
    setSelectedAtomicItems((prev) => {
      const next = prev.filter((item) => !(item.atomicId === atomicId && item.abilityName === assignedCap))
      if (draft) setDraft(buildDraft(next, selectedCapabilities))
      return next
    })
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto w-full max-w-7xl space-y-4 px-4 py-6">
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => navigate('/data/personal-info')}
            className="inline-flex items-center rounded border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
          >
            返回数据管理
          </button>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-slate-900">简历生成器</h1>
            <p className="text-sm text-slate-600">本地关键词匹配生成 + 可编辑 + PDF下载。</p>
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-7xl space-y-4 px-4 pb-6">
        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="mb-2 text-sm font-semibold text-slate-900">岗位输入区</h2>
          <div className="space-y-2">
            <input
              className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              placeholder="目标岗位"
            />
            <textarea
              rows={5}
              className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
              value={jd}
              onChange={(e) => setJd(e.target.value)}
              placeholder="岗位 JD（可选）"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={parseAndGenerate}
                title="使用当前本地关键词规则，根据岗位和 JD 匹配能力模块与原子经历。"
                className="rounded bg-slate-900 px-3 py-2 text-xs text-white"
              >
                规则匹配
              </button>
              <div ref={aiMatchAnchorRef} className="relative inline-block align-middle">
                <button
                  type="button"
                  onClick={handleAiMatchJd}
                  disabled={aiMatchLoading}
                  className="relative inline-flex min-h-[36px] items-center justify-center rounded border border-slate-800 bg-white px-4 py-2 pl-3 pr-10 text-xs font-medium text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {aiMatchLoading ? (
                    'AI 匹配中…'
                  ) : (
                    <>
                      <span className="pointer-events-none">AI 匹配</span>
                      <span
                        className="pointer-events-auto absolute right-[10px] top-[8px] z-10 inline-flex h-[18px] w-[18px] items-center justify-center rounded-full border border-slate-300 bg-white text-[12px] font-medium leading-none text-slate-600 shadow-sm transition-colors hover:border-slate-400 hover:bg-slate-50 hover:text-slate-700"
                        aria-label="AI 匹配说明"
                        onMouseEnter={openAiMatchHelp}
                        onMouseLeave={scheduleAiMatchHelpClose}
                      >
                        ?
                      </span>
                    </>
                  )}
                </button>
                {aiMatchHelpOpen ? (
                  <div
                    ref={aiMatchBubbleRef}
                    id="ai-match-help-popover"
                    role="tooltip"
                    className="ai-match-help-bubble absolute z-[400] box-border min-w-[300px] max-w-[320px] w-[300px] whitespace-normal break-normal rounded-xl border border-slate-200 bg-white px-[14px] py-[12px] text-left text-[13px] leading-[1.6] text-slate-700 shadow-[0_4px_20px_-4px_rgba(15,23,42,0.12)]"
                    style={{
                      left: 'calc(100% + 12px)',
                      top: '50%',
                      transform: `translate(calc(-1 * ${aiMatchBubbleShiftX}px), -50%)`,
                    }}
                    onMouseEnter={openAiMatchHelp}
                    onMouseLeave={scheduleAiMatchHelpClose}
                  >
                    <p className="m-0">AI 匹配需要先在「AI 设置」中配置 API Key。</p>
                    <p className="m-0 mt-2 border-t border-slate-100 pt-2">未配置时仍可使用「规则匹配」。</p>
                    <p className="m-0 mt-2 border-t border-slate-100 pt-2 text-slate-600">
                      API Key 仅保存在当前浏览器本地。
                    </p>
                  </div>
                ) : null}
              </div>
            </div>
            {parseFeedback ? <div className="text-xs text-slate-600">{parseFeedback}</div> : null}
            {ruleMatchApplyHint ? (
              <div className="rounded border border-emerald-100 bg-emerald-50/90 px-2 py-1.5 text-xs text-emerald-800">
                {ruleMatchApplyHint}
              </div>
            ) : null}
            {aiMatchError && !aiMatchModalOpen ? (
              <div className="space-y-2 rounded border border-red-200 bg-red-50/90 p-3 text-xs text-red-800">
                <p>{aiMatchError}</p>
                {aiMatchError.includes('AI 能力') ||
                aiMatchError.includes('AI 设置') ||
                aiMatchError.includes('API Key') ? (
                  <button
                    type="button"
                    onClick={() => navigate('/ai/settings')}
                    className="rounded border border-red-300 bg-white px-2 py-1 text-red-900 hover:bg-red-50"
                  >
                    前往 AI 设置
                  </button>
                ) : null}
              </div>
            ) : null}
            {aiMatchApplyHint ? (
              <div className="rounded border border-emerald-100 bg-emerald-50/90 px-2 py-1.5 text-xs text-emerald-800">
                {aiMatchApplyHint}
              </div>
            ) : null}
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">原子经历选择区</h2>
              <button
                type="button"
                onClick={resetAtomicSelections}
                className="rounded border border-slate-300 px-2.5 py-1 text-xs text-slate-700"
              >
                重置选择
              </button>
            </div>
            <div className="space-y-3">
              {companyCards.map(({ work, items, modules, pickerMode }) => {
                const expanded = expandedByCompany[work.id] ?? true
                const activeKey = activeModuleByCompany[work.id]
                const currentModule =
                  modules.find((m) => m.selectionKey === activeKey) ?? modules[0] ?? null
                const assignmentKey =
                  pickerMode === 'simple'
                    ? `${SIMPLE_PICK_PREFIX}${work.id}`
                    : currentModule?.kind === 'capability'
                      ? (currentModule.capabilityName ?? currentModule.selectionKey)
                      : currentModule?.kind === 'project'
                        ? `${PROJECT_PICK_PREFIX}${work.id}`
                        : `${SIMPLE_PICK_PREFIX}${work.id}`
                const visibleItems =
                  pickerMode === 'simple'
                    ? items
                    : currentModule?.kind === 'capability'
                      ? items.filter((a) =>
                          atomicAtomMatchesCapabilityModule(
                            a,
                            currentModule.capabilityName ?? currentModule.selectionKey,
                          ),
                        )
                      : currentModule?.kind === 'project'
                        ? items.filter((a) =>
                            atomicAtomMatchesProjectModule(a, currentModule.projectName ?? ''),
                          )
                        : []
                const visibleIds = visibleItems.map((a) => a.id)
                const isAtomCheckedInCurrentModule = (atomicId: string) => {
                  const assigned = selectedAtomicById.get(atomicId)
                  if (!assigned) return false
                  if (pickerMode === 'simple') return true
                  if (currentModule?.kind === 'capability') {
                    return assigned === (currentModule.capabilityName ?? currentModule.selectionKey)
                  }
                  if (currentModule?.kind === 'project') return true
                  return false
                }
                const checkedCount = visibleIds.filter((id) => isAtomCheckedInCurrentModule(id)).length
                const allChecked = visibleIds.length > 0 && checkedCount === visibleIds.length
                const partiallyChecked = checkedCount > 0 && checkedCount < visibleIds.length

                return (
                  <div key={work.id} className="rounded border border-slate-200 p-3">
                    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[20%_30%_50%]">
                      <div className="rounded border border-slate-100 bg-slate-50 p-2">
                        <div className="mb-2 text-sm font-semibold text-slate-900">{work.companyName}</div>
                        <button
                          type="button"
                          onClick={() => setExpandedByCompany((prev) => ({ ...prev, [work.id]: !expanded }))}
                          className="rounded border border-slate-300 px-2 py-1 text-xs"
                        >
                          {expanded ? '收起' : '展开'}
                        </button>
                      </div>

                      <div className="rounded border border-slate-100 bg-slate-50 p-2">
                        {pickerMode === 'simple' ? (
                          <div className="text-xs text-slate-600">简单结构，无模块选择</div>
                        ) : (
                          <div className="space-y-1">
                            <div className="text-xs font-semibold text-slate-700">能力模块</div>
                            {modules.length === 0 ? (
                              <div className="text-xs text-slate-500">暂无能力模块或项目</div>
                            ) : (
                              modules.map((mod) => (
                                <button
                                  key={`${work.id}-${mod.selectionKey}`}
                                  type="button"
                                  onClick={() =>
                                    setActiveModuleByCompany((prev) => ({
                                      ...prev,
                                      [work.id]: mod.selectionKey,
                                    }))
                                  }
                                  className={`block w-full rounded border px-2 py-1 text-left text-xs ${
                                    currentModule?.selectionKey === mod.selectionKey
                                      ? 'border-slate-900 bg-slate-900 text-white'
                                      : 'border-slate-300 bg-white text-slate-700'
                                  }`}
                                >
                                  {mod.kind === 'project' ? (
                                    <span className="inline-flex items-center gap-1.5">
                                      <span
                                        className={`shrink-0 rounded px-1 py-0.5 text-[10px] font-medium leading-none ${
                                          currentModule?.selectionKey === mod.selectionKey
                                            ? 'bg-white/20 text-white'
                                            : 'bg-slate-200 text-slate-600'
                                        }`}
                                      >
                                        项目
                                      </span>
                                      <span className="min-w-0 break-words">{mod.label}</span>
                                    </span>
                                  ) : (
                                    mod.label
                                  )}
                                </button>
                              ))
                            )}
                          </div>
                        )}
                      </div>

                      <div className="rounded border border-slate-100 bg-slate-50 p-2">
                        {expanded ? (
                          <>
                            <div className="mb-2 flex items-center gap-2">
                              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                                <input
                                  type="checkbox"
                                  checked={allChecked}
                                  ref={(el) => {
                                    if (el) el.indeterminate = partiallyChecked
                                  }}
                                  onChange={() => toggleCompanyAtomics(assignmentKey, visibleIds)}
                                  disabled={visibleIds.length === 0 || !assignmentKey}
                                />
                                公司内一键全选
                              </label>
                              <button
                                type="button"
                                onClick={() => resetCompanySelections(work.id)}
                                className="rounded border border-slate-300 px-2 py-1 text-xs"
                              >
                                公司内重置
                              </button>
                            </div>
                            <div className="flex flex-col gap-2">
                              {visibleItems.length === 0 ? (
                                <div className="text-xs text-slate-500">当前模块下暂无原子经历</div>
                              ) : (
                                visibleItems.map((a) => (
                                  <label
                                    key={a.id}
                                    className="flex items-start gap-2 text-xs leading-relaxed text-slate-800"
                                  >
                                    <input
                                      type="checkbox"
                                      className="mt-0.5 shrink-0"
                                      checked={isAtomCheckedInCurrentModule(a.id)}
                                      onChange={() => toggleAtomic(assignmentKey, a.id)}
                                    />
                                    <span className="min-w-0 flex-1 break-words">{a.statement}</span>
                                  </label>
                                ))
                              )}
                            </div>
                          </>
                        ) : (
                          <div className="text-xs text-slate-500">已收起</div>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
            <div className="mt-3">
              <button
                type="button"
                onClick={generateManually}
                className="rounded bg-slate-900 px-3 py-2 text-xs text-white"
              >
                生成简历
              </button>
            </div>
        </section>

        <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-sm font-semibold text-slate-900">简历编辑与预览区</h2>
            <button
              type="button"
              onClick={() => setViewMode((prev) => (prev === 'preview' ? 'edit' : 'preview'))}
              className="rounded border border-slate-300 px-3 py-1 text-xs"
            >
              {viewMode === 'preview' ? '返回编辑' : '简历预览'}
            </button>
            <button
              type="button"
              disabled={!resumePdfData || pdfLoading}
              onClick={handleExportPdf}
              className="rounded border border-slate-300 px-3 py-1 text-xs disabled:cursor-not-allowed disabled:text-slate-400"
            >
              {!resumePdfData ? '请先生成简历' : pdfLoading ? 'PDF生成中...' : '导出 PDF'}
            </button>
          </div>
          {pdfExportError ? <div className="text-xs text-rose-600">{pdfExportError}</div> : null}
          {/*
            简历编辑区内部逻辑保持不变，仅调整外层布局位置
          */}
          {!draft ? (
            <div className="rounded border border-dashed border-slate-300 p-4 text-sm text-slate-500">
              请先点击「规则匹配」或「生成简历」。
            </div>
          ) : viewMode === 'preview' ? (
            <ResumePreview
              personal={personal}
              resumeCoreCapabilityTags={resumeHeaderCapabilityTags}
              draft={draft}
              educations={educations}
            />
          ) : (
            <div ref={previewRef} className="space-y-4 rounded border border-slate-200 bg-white p-4">
              <header className="border-b border-slate-200 pb-3">
                <div className="flex items-start gap-3">
                  {resumePhoto ? (
                    <img
                      src={resumePhoto}
                      alt="简历照片"
                      className="h-16 w-16 rounded-md object-cover"
                    />
                  ) : null}
                  <div>
                    <div className="text-xl font-semibold text-slate-900">{personal.name || '姓名'}</div>
                    <div className="text-sm text-slate-600">{personal.phone} ｜ {personal.email}</div>
                    {targetRole ? <div className="text-sm text-slate-700">目标岗位：{targetRole}</div> : null}
                    {personal.intro ? <div className="mt-1 text-sm text-slate-700">{personal.intro}</div> : null}
                  </div>
                </div>
              </header>

              {(() => {
                const extraSkill = getPersonalResumeSkillLines(personal)
                const showCapBlock =
                  resumeHeaderCapabilityTags.length > 0 || extraSkill.length > 0
                if (!showCapBlock) return null
                return (
                  <section className="space-y-1 text-sm">
                    {resumeHeaderCapabilityTags.length > 0 ? (
                      <div>
                        <span className="font-semibold">核心能力：</span>
                        {resumeHeaderCapabilityTags.join(' ｜ ')}
                      </div>
                    ) : null}
                    {extraSkill.map((row) => (
                      <div key={row.label}>
                        <span className="font-semibold">{row.label}：</span>
                        {row.value}
                      </div>
                    ))}
                  </section>
                )
              })()}

              {draft.sections.map((s) => (
                <article
                  key={s.workId}
                  draggable
                  onDragStart={() => setDragSection(s.workId)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (!dragSection || dragSection === s.workId) return
                    applySectionReorder(dragSection, s.workId)
                    setDragSection(null)
                  }}
                  className="space-y-2 rounded border border-slate-200 p-3"
                >
                  <div className="text-sm font-semibold">{s.companyTitle}｜{s.timeText}</div>
                  <div className="text-sm">{s.departmentPosition}</div>
                  <div className="space-y-1 rounded border border-slate-100 bg-slate-50/80 p-2">
                    <div className="text-xs font-semibold text-slate-700">公司经历描述（仅本份简历）</div>
                    <textarea
                      rows={2}
                      className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                      value={s.roleSummary}
                      placeholder="可选；清空后预览与 PDF 中不展示"
                      onChange={(e) =>
                        updateSection(s.workId, (origin) => ({ ...origin, roleSummary: e.target.value }))
                      }
                    />
                    {s.roleSummary.trim() ? (
                      <button
                        type="button"
                        className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700"
                        onClick={() => updateSection(s.workId, (origin) => ({ ...origin, roleSummary: '' }))}
                      >
                        清除描述
                      </button>
                    ) : null}
                  </div>
                  {hasVisibleCoreAchievements(s.coreAchievements) ? (
                    <div>
                      <div className="text-sm font-semibold">核心成果：</div>
                      <ul className="list-none space-y-1 pl-0 text-sm">
                        {s.coreAchievements.map((line) => (
                          <li
                            key={line.id}
                            draggable
                            onDragStart={() => setDragCore(line.id)}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={() => {
                              if (!dragCore || dragCore === line.id) return
                              updateSection(s.workId, (origin) => {
                                const list = origin.coreAchievements
                                const from = list.findIndex((x) => x.id === dragCore)
                                const to = list.findIndex((x) => x.id === line.id)
                                if (from < 0 || to < 0) return origin
                                return { ...origin, coreAchievements: reorder(list, from, to) }
                              })
                              setDragCore(null)
                            }}
                            className="rounded border border-slate-100 bg-white px-1 py-0.5"
                          >
                            <div className="flex items-start gap-2">
                              <textarea
                                rows={2}
                                className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                value={line.text}
                                onChange={(e) =>
                                  updateSection(s.workId, (origin) => ({
                                    ...origin,
                                    coreAchievements: origin.coreAchievements.map((x) =>
                                      x.id === line.id ? { ...x, text: e.target.value } : x,
                                    ),
                                  }))
                                }
                              />
                              <button
                                type="button"
                                className="shrink-0 rounded border border-slate-300 px-2 py-1 text-xs"
                                onClick={() =>
                                  updateSection(s.workId, (origin) => ({
                                    ...origin,
                                    coreAchievements: origin.coreAchievements.filter((x) => x.id !== line.id),
                                  }))
                                }
                              >
                                删除
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {companySectionHasAtomicBullets(s) ? (
                    <>
                      {sectionHasKeyWorkExperience(s) ? (
                        <>
                          <div className="text-sm font-semibold">关键工作</div>

                          {s.displayType === '能力结构' ? (
                            <div className="space-y-2">
                              {s.abilityBlocks.length >= 2 ? (
                                <button
                                  type="button"
                                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                                  disabled={(mergeSelectionBySection[s.workId] ?? []).length !== 2}
                                  onClick={() => {
                                    const selected = mergeSelectionBySection[s.workId] ?? []
                                    if (selected.length !== 2) return
                                    mergeTwoBlocks(s.workId, selected[0], selected[1])
                                  }}
                                >
                                  合并模块
                                </button>
                              ) : null}
                              {s.abilityBlocks.map((b) => (
                                <div
                                  key={b.id}
                                  draggable
                                  onDragStart={() => setDragCap(b.id)}
                                  onDragOver={(e) => e.preventDefault()}
                                  onDrop={() => {
                                    if (!dragCap || dragCap === b.id) return
                                    updateSection(s.workId, (origin) => {
                                      const from = origin.abilityBlocks.findIndex((x) => x.id === dragCap)
                                      const to = origin.abilityBlocks.findIndex((x) => x.id === b.id)
                                      if (from < 0 || to < 0) return origin
                                      return { ...origin, abilityBlocks: reorder(origin.abilityBlocks, from, to) }
                                    })
                                    setDragCap(null)
                                  }}
                                  className="rounded border border-slate-200 p-2"
                                >
                                  <div className="mb-1 flex items-center gap-2">
                                    <input
                                      type="checkbox"
                                      checked={(mergeSelectionBySection[s.workId] ?? []).includes(b.id)}
                                      onChange={() => toggleMergeSelection(s.workId, b.id)}
                                    />
                                    <input
                                      value={b.title}
                                      className="rounded border border-slate-300 px-2 py-1 text-xs"
                                      onChange={(e) =>
                                        updateSection(s.workId, (origin) => ({
                                          ...origin,
                                          abilityBlocks: origin.abilityBlocks.map((x) => x.id === b.id ? { ...x, title: e.target.value } : x),
                                        }))
                                      }
                                    />
                                    <button type="button" onClick={() => onDeleteAbilityBlock(s.workId, b)} className="rounded border border-slate-300 px-2 py-1 text-xs">删除模块</button>
                                    {(b as MergeableAbilityBlock).splitPayload ? (
                                      <button
                                        type="button"
                                        onClick={() => splitMergedBlock(s.workId, b.id)}
                                        className="rounded border border-slate-300 px-2 py-1 text-xs"
                                      >
                                        拆分
                                      </button>
                                    ) : null}
                                  </div>
                                  <ul className="list-disc space-y-1 pl-5 text-sm">
                                    {b.bullets.map((bl) => (
                                      <li
                                        key={bl.id}
                                        draggable
                                        onDragStart={() => setDragAtomic(bl.id)}
                                        onDragOver={(e) => e.preventDefault()}
                                        onDrop={() => {
                                          if (!dragAtomic || dragAtomic === bl.id) return
                                          updateSection(s.workId, (origin) => ({
                                            ...origin,
                                            abilityBlocks: origin.abilityBlocks.map((x) => {
                                              if (x.id !== b.id) return x
                                              const from = x.bullets.findIndex((k) => k.id === dragAtomic)
                                              const to = x.bullets.findIndex((k) => k.id === bl.id)
                                              if (from < 0 || to < 0) return x
                                              return { ...x, bullets: reorder(x.bullets, from, to) }
                                            }),
                                          }))
                                          setDragAtomic(null)
                                        }}
                                      >
                                        <div className="flex items-start gap-2">
                                          <textarea
                                            rows={2}
                                            className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                            value={bl.text}
                                            onChange={(e) =>
                                              updateSection(s.workId, (origin) => ({
                                                ...origin,
                                                abilityBlocks: origin.abilityBlocks.map((x) =>
                                                  x.id === b.id
                                                    ? { ...x, bullets: x.bullets.map((k) => k.id === bl.id ? { ...k, text: e.target.value } : k) }
                                                    : x,
                                                ),
                                              }))
                                            }
                                          />
                                          <button
                                            type="button"
                                            className="rounded border border-slate-300 px-2 py-1 text-xs"
                                            onClick={() => removeAtomicFromDraftAndSelection(bl.atomicId)}
                                          >
                                            删除
                                          </button>
                                        </div>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              ))}
                            </div>
                          ) : null}

                          {s.displayType !== '能力结构' ? (
                            <ul className="list-disc space-y-1 pl-5 text-sm">
                              {s.bullets.map((bl) => (
                                <li key={bl.id} draggable onDragStart={() => setDragAtomic(bl.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => {
                                  if (!dragAtomic || dragAtomic === bl.id) return
                                  updateSection(s.workId, (origin) => {
                                    const from = origin.bullets.findIndex((x) => x.id === dragAtomic)
                                    const to = origin.bullets.findIndex((x) => x.id === bl.id)
                                    if (from < 0 || to < 0) return origin
                                    return { ...origin, bullets: reorder(origin.bullets, from, to) }
                                  })
                                  setDragAtomic(null)
                                }}>
                                  <div className="flex items-start gap-2">
                                    <textarea
                                      rows={2}
                                      className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                      value={bl.text}
                                      onChange={(e) => updateSection(s.workId, (origin) => ({ ...origin, bullets: origin.bullets.map((x) => x.id === bl.id ? { ...x, text: e.target.value } : x) }))}
                                    />
                                    <button
                                      type="button"
                                      className="rounded border border-slate-300 px-2 py-1 text-xs"
                                      onClick={() => removeAtomicFromDraftAndSelection(bl.atomicId)}
                                    >
                                      删除
                                    </button>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </>
                      ) : null}

                      {sectionHasProjectExperience(s) ? (
                        <>
                          <div
                            className={
                              sectionHasKeyWorkExperience(s)
                                ? 'text-sm font-semibold mt-3'
                                : 'text-sm font-semibold'
                            }
                          >
                            项目经历
                          </div>
                          <div className="space-y-2">
                            {s.projectBlocks.map((p) => (
                              <div
                                key={p.id}
                                className="rounded border border-slate-200 p-2"
                                draggable
                                onDragStart={() => setDragProject(p.id)}
                                onDragOver={(e) => e.preventDefault()}
                                onDrop={() => {
                                  if (!dragProject || dragProject === p.id) return
                                  updateSection(s.workId, (origin) => {
                                    const from = origin.projectBlocks.findIndex((x) => x.id === dragProject)
                                    const to = origin.projectBlocks.findIndex((x) => x.id === p.id)
                                    if (from < 0 || to < 0) return origin
                                    return { ...origin, projectBlocks: reorder(origin.projectBlocks, from, to) }
                                  })
                                  setDragProject(null)
                                }}
                              >
                                <label className="mb-2 block">
                                  <span className="mb-0.5 block text-xs font-medium text-slate-600">项目名称</span>
                                  <textarea
                                    rows={2}
                                    className="w-full rounded border border-slate-300 px-2 py-1 text-sm font-semibold text-slate-900"
                                    value={p.title}
                                    onChange={(e) =>
                                      updateSection(s.workId, (origin) => ({
                                        ...origin,
                                        projectBlocks: origin.projectBlocks.map((x) =>
                                          x.id === p.id ? { ...x, title: e.target.value } : x,
                                        ),
                                      }))
                                    }
                                  />
                                </label>
                                <ul className="list-disc space-y-1 pl-5 text-sm">
                                  {p.bullets.map((bl) => (
                                    <li
                                      key={bl.id}
                                      draggable
                                      onDragStart={() => setDragAtomic(bl.id)}
                                      onDragOver={(e) => e.preventDefault()}
                                      onDrop={() => {
                                        if (!dragAtomic || dragAtomic === bl.id) return
                                        updateSection(s.workId, (origin) => ({
                                          ...origin,
                                          projectBlocks: origin.projectBlocks.map((x) => {
                                            if (x.id !== p.id) return x
                                            const from = x.bullets.findIndex((k) => k.id === dragAtomic)
                                            const to = x.bullets.findIndex((k) => k.id === bl.id)
                                            if (from < 0 || to < 0) return x
                                            return { ...x, bullets: reorder(x.bullets, from, to) }
                                          }),
                                        }))
                                        setDragAtomic(null)
                                      }}
                                    >
                                      <div className="flex items-start gap-2">
                                        <textarea
                                          rows={2}
                                          className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                          value={bl.text}
                                          onChange={(e) =>
                                            updateSection(s.workId, (origin) => ({
                                              ...origin,
                                              projectBlocks: origin.projectBlocks.map((x) =>
                                                x.id === p.id ? { ...x, bullets: x.bullets.map((k) => k.id === bl.id ? { ...k, text: e.target.value } : k) } : x,
                                              ),
                                            }))
                                          }
                                        />
                                        <button
                                          type="button"
                                          className="rounded border border-slate-300 px-2 py-1 text-xs"
                                          onClick={() => removeAtomicFromDraftAndSelection(bl.atomicId)}
                                        >
                                          删除
                                        </button>
                                      </div>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ))}
                          </div>
                        </>
                      ) : null}
                    </>
                  ) : null}
                </article>
              ))}

              <section className="space-y-1">
                <div className="text-sm font-semibold">教育经历</div>
                {[...educations].sort((a, b) => `${b.startTime}-${b.endTime}`.localeCompare(`${a.startTime}-${a.endTime}`)).map((e) => (
                  <div key={e.id} className="text-sm">
                    <div>{e.schoolName}｜{e.degree}｜{e.major}｜{e.startTime} - {e.endTime}</div>
                    {e.note ? <div className="text-slate-600">{e.note}</div> : null}
                  </div>
                ))}
              </section>
            </div>
          )}

        </section>
      </div>

      {aiMatchModalOpen && aiMatchResult ? (
        <div
          className="fixed inset-0 z-[550] flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-match-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeAiMatchModal()
          }}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 id="ai-match-modal-title" className="text-base font-semibold text-slate-900">
                AI 推荐确认
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                可勾选或取消勾选推荐项；确认后将按当前勾选生成简历；关闭则不应用任何更改。
              </p>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <div className="mb-4">
                <div className="mb-2 text-sm font-semibold text-slate-900">AI 总结</div>
                {aiMatchResult.summary ? (
                  <div className="rounded-lg border border-slate-100 bg-slate-50/80 p-3 text-sm text-slate-800">
                    <p className="whitespace-pre-wrap leading-relaxed">{aiMatchResult.summary}</p>
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">（无）</p>
                )}
              </div>
              <div className="mb-4">
                <div className="mb-2 text-sm font-semibold text-slate-900">推荐能力模块</div>
                {aiMatchResult.recommendedCapabilities.length === 0 ? (
                  <p className="text-sm text-slate-500">（无）</p>
                ) : (
                  <ul className="space-y-2">
                    {aiMatchResult.recommendedCapabilities.map((c, idx) => {
                      const ck = `c-${idx}`
                      return (
                        <li key={ck} className="rounded-lg border border-slate-100 bg-white p-3 text-sm">
                          <label className="flex cursor-pointer gap-3">
                            <input
                              type="checkbox"
                              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-slate-900"
                              checked={aiPanelCapChecked[ck] !== false}
                              onChange={(e) =>
                                setAiPanelCapChecked((prev) => ({ ...prev, [ck]: e.target.checked }))
                              }
                            />
                            <span className="min-w-0 flex-1">
                              <span className="font-medium text-slate-900">{c.name}</span>
                              <div className="mt-1 text-sm leading-relaxed text-slate-600">
                                <span className="font-medium text-slate-700">AI 推荐理由：</span>
                                {c.reason}
                              </div>
                            </span>
                          </label>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
              <div className="mb-1">
                <div className="mb-2 text-sm font-semibold text-slate-900">按公司推荐</div>
                {aiMatchModalByCompany.length === 0 ? (
                  <p className="text-sm text-slate-500">（无核心成果与原子经历推荐）</p>
                ) : (
                  <div className="space-y-5">
                    {aiMatchModalByCompany.map((group) => (
                      <div key={group.workId}>
                        <div className="mb-2 border-b border-slate-200 pb-1 text-sm font-semibold text-slate-900">
                          {group.companyName}
                        </div>
                        {group.coreRows.length > 0 ? (
                          <div className="mb-3">
                            <div className="mb-1.5 text-xs font-semibold text-slate-600">【核心成果】</div>
                            <ul className="space-y-2">
                              {group.coreRows.map(({ rec, index, description }) => {
                                const kk = `k-${index}`
                                return (
                                  <li key={kk} className="rounded-lg border border-slate-100 bg-white p-3 text-sm">
                                    <label className="flex cursor-pointer gap-3">
                                      <input
                                        type="checkbox"
                                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-slate-900"
                                        checked={aiPanelCoreChecked[kk] !== false}
                                        onChange={(e) =>
                                          setAiPanelCoreChecked((prev) => ({ ...prev, [kk]: e.target.checked }))
                                        }
                                      />
                                      <span className="min-w-0 flex-1">
                                        <div className="text-sm leading-relaxed text-slate-800">{description}</div>
                                        <div className="mt-1 text-sm leading-relaxed text-slate-600">
                                          <span className="font-medium text-slate-700">AI 推荐理由：</span>
                                          {rec.reason}
                                        </div>
                                      </span>
                                    </label>
                                  </li>
                                )
                              })}
                            </ul>
                          </div>
                        ) : null}
                        {group.atomRows.length > 0 ? (
                          <div>
                            <div className="mb-1.5 text-xs font-semibold text-slate-600">【原子经历】</div>
                            <ul className="space-y-2">
                              {group.atomRows.map(({ rec, index }) => {
                                const atom = atoms.find((x) => x.id === rec.id)
                                const statement = atom?.statement ?? '（本地无此 id，确认时将忽略）'
                                const ak = `a-${index}`
                                return (
                                  <li key={ak} className="rounded-lg border border-slate-100 bg-white p-3 text-sm">
                                    <label className="flex cursor-pointer gap-3">
                                      <input
                                        type="checkbox"
                                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-slate-900"
                                        checked={aiPanelAtomChecked[ak] !== false}
                                        onChange={(e) =>
                                          setAiPanelAtomChecked((prev) => ({ ...prev, [ak]: e.target.checked }))
                                        }
                                      />
                                      <span className="min-w-0 flex-1">
                                        <div className="text-sm leading-relaxed text-slate-800">{statement}</div>
                                        <div className="mt-1 text-sm leading-relaxed text-slate-600">
                                          <span className="font-medium text-slate-700">AI 推荐理由：</span>
                                          {rec.reason}
                                        </div>
                                      </span>
                                    </label>
                                  </li>
                                )
                              })}
                            </ul>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <p className="border-t border-slate-100 px-5 py-2 text-xs text-slate-500">
              生成后仍可回到「原子经历选择区」手动添加或取消其他原子经历。
            </p>
            {aiMatchError ? (
              <div className="border-t border-red-100 bg-red-50 px-5 py-2 text-sm text-red-800">{aiMatchError}</div>
            ) : null}
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-slate-50/80 px-5 py-4">
              <button
                type="button"
                onClick={closeAiMatchModal}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                关闭
              </button>
              <button
                type="button"
                onClick={confirmAiMatchAndBuildResume}
                disabled={aiMatchLoading}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                确认并生成简历
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {pdfLoading ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/55 px-4"
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <div className="max-w-md rounded-lg bg-white px-8 py-6 text-center shadow-xl">
            <div
              className="mx-auto mb-4 h-9 w-9 animate-spin rounded-full border-2 border-slate-200 border-t-slate-800"
              aria-hidden
            />
            <p className="text-base font-medium leading-relaxed text-slate-900">
              PDF 生成中，请稍候，不要关闭页面
            </p>
          </div>
        </div>
      ) : null}
    </div>
  )
}

