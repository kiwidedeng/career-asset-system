import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import defaultJdMatchRules from '../config/matchRules.json' with { type: 'json' }
import { LEGACY_STORAGE_KEYS, STORAGE_KEYS } from '../constants/storageKeys'
import { getStorageData, setStorageData } from '../utils/storage'
import './ResumeBuilderPage.css'

type PersonalInfo = {
  name: string
  avatarBase64: string
  phone: string
  email: string
  intro: string
  dataSkills: string
  languageSkills: string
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
  primaryCapability: string
  secondaryCapabilities: string[]
  statement: string
}
type KeyAchievement = { id: string; companyId: string; description: string }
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
  roleSummary: string
  displayType: WorkExperience['displayStructureType']
  coreAchievements: string[]
  abilityBlocks: AbilityBlock[]
  projectBlocks: { id: string; title: string; bullets: Bullet[] }[]
  bullets: Bullet[]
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
    console.error('error:', error)
    console.error('error.message:', error.message)
    console.error('error.stack:', error.stack)
  } else if (error) {
    console.error('error:', error)
    console.error('error.message:', String((error as { message?: unknown })?.message ?? error))
  }
  console.error('draft:', payload.draft)
  console.error('draft.sections:', payload.draft?.sections)
  console.error('selectedAtomicItems:', payload.selectedAtomicItems)
  console.error('personalInfo:', payload.personalInfo)
  console.error('workExperiences:', payload.workExperiences)
  console.error('educationExperiences:', payload.educationExperiences)
  console.error('resumePdfData:', payload.resumePdfData ?? null)
  console.error('draft structure issues:', issues)
  console.error('section workId mismatches:', sectionWorkMismatches)
  console.error('work missing start/end dates:', workMissingDates)
  console.groupEnd()
}

const parseTags = (raw: string) =>
  raw
    .split(/[，,]/)
    .map((item) => item.trim())
    .filter(Boolean)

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
  selectedCapabilities,
  draft,
  educations,
}: {
  personal: PersonalInfo
  selectedCapabilities: string[]
  draft: ResumeDraft
  educations: EducationExperience[]
}) {
  const personalAny = personal as Record<string, unknown>
  const resumePhoto =
    (typeof personalAny.avatarBase64 === 'string' && personalAny.avatarBase64) ||
    (typeof personalAny.avatar === 'string' && personalAny.avatar) ||
    (typeof personalAny.photo === 'string' && personalAny.photo) ||
    ''

  const core = selectedCapabilities.join(' ｜ ') || '-'
  const data = parseTags(personal.dataSkills).join(' ｜ ') || '-'
  const lang = parseTags(personal.languageSkills).join(' ｜ ') || '-'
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

      <section className="resume-section">
        <div className="resume-section-title">能力标签</div>
        <div className="resume-divider" />
        <div>核心能力：{core}</div>
        <div>数据分析能力：{data}</div>
        <div>语言能力：{lang}</div>
      </section>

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
            {s.roleSummary ? <div className="job-summary">{s.roleSummary}</div> : null}

            {s.coreAchievements.length > 0 ? (
              <div className="resume-subsection core-achievements-block">
                <div className="resume-subtitle section-label">核心成果：</div>
                <ul className="module-list resume-list">
                  {s.coreAchievements.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="resume-subsection">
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

              {s.displayType === '项目结构'
                ? s.projectBlocks.map((p) => (
                    <div key={p.id} className="resume-group project-block">
                      <div className="resume-group-title module-title project-title">{p.title}</div>
                      <ul className="module-list resume-list">
                        {p.bullets.map((bl) => (
                          <li key={bl.id}>{bl.text}</li>
                        ))}
                      </ul>
                    </div>
                  ))
                : null}

              {s.displayType === '简单 bullet point' ? (
                <div className="resume-group">
                  <ul className="module-list resume-list">
                    {s.bullets.map((bl) => (
                      <li key={bl.id}>{bl.text}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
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
  const personal = useMemo(
    () =>
      getStorageData<PersonalInfo>(
        STORAGE_KEYS.personalInfo,
        { name: '', avatarBase64: '', phone: '', email: '', intro: '', dataSkills: '', languageSkills: '' },
        [LEGACY_STORAGE_KEYS.personalInfo],
      ),
    [],
  )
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
      getStorageData<KeyAchievement[]>(STORAGE_KEYS.coreAchievements, [], [LEGACY_STORAGE_KEYS.coreAchievements]),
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
  const [dragSection, setDragSection] = useState<string | null>(null)
  const [draft, setDraft] = useState<ResumeDraft | null>(null)
  const [viewMode, setViewMode] = useState<ViewMode>('edit')
  const [mergeSelectionBySection, setMergeSelectionBySection] = useState<Record<string, string[]>>({})
  const [expandedByCompany, setExpandedByCompany] = useState<Record<string, boolean>>({})
  const [activeModuleByCompany, setActiveModuleByCompany] = useState<Record<string, string>>({})
  const [parseFeedback, setParseFeedback] = useState('')
  const [pdfLoading, setPdfLoading] = useState(false)
  const [pdfExportError, setPdfExportError] = useState('')
  const [sectionOrder, setSectionOrder] = useState<string[]>(() =>
    getStorageData<string[]>(STORAGE_KEYS.resumeSectionOrder, []),
  )
  const selectedAtomicById = useMemo(
    () => new Map(selectedAtomicItems.map((item) => [item.atomicId, item.abilityName])),
    [selectedAtomicItems],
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
          if (work.displayStructureType === '能力结构') {
            const abilityModules = Array.from(
              new Set(
                items.flatMap((a) => [a.primaryCapability, ...a.secondaryCapabilities]).filter(Boolean),
              ),
            )
            return { work, items, modules: abilityModules } as const
          }
          if (work.displayStructureType === '项目结构') {
            const projectModules = Array.from(new Set(items.map((a) => a.projectName.trim() || '未命名项目')))
            return { work, items, modules: projectModules } as const
          }
          return { work, items, modules: [] as string[] } as const
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x)),
    [atomicsByCompany, works],
  )

  useEffect(() => {
    setStorageData(STORAGE_KEYS.resumeSectionOrder, sectionOrder)
  }, [sectionOrder])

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

  const buildDraft = (selectedItems: SelectedAtomicItem[], caps: string[], sectionOrderOverride?: string[]): ResumeDraft => {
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

      const abilityBlocks: MergeableAbilityBlock[] = caps
        .map((cap) => ({
          id: crypto.randomUUID(),
          title: cap,
          sourceCapabilities: [cap],
          bullets: companyAtoms.filter((a) => selectedByAtomicId.get(a.id) === cap).map(makeBullet),
        }))
        .filter((g) => g.bullets.length > 0)

      const projectMap = new Map<string, Bullet[]>()
      companyAtoms.forEach((a) => {
        const key = a.projectName.trim() || '未命名项目'
        const arr = projectMap.get(key) ?? []
        arr.push(makeBullet(a))
        projectMap.set(key, arr)
      })

      return {
        workId: w.id,
        companyTitle: w.isInternship ? `${w.companyName}（实习）` : w.companyName,
        timeText: `${w.startTime} - ${w.endTime}`,
        departmentPosition: w.department ? `${w.department}｜${w.position}` : w.position,
        roleSummary: w.roleSummary,
        displayType: w.displayStructureType,
        coreAchievements: achievements.filter((k) => k.companyId === w.id).map((k) => k.description),
        abilityBlocks,
        projectBlocks: [...projectMap.entries()].map(([title, bullets]) => ({ id: crypto.randomUUID(), title, bullets })),
        bullets: companyAtoms.map(makeBullet),
      } satisfies CompanySection
    })

    return { sections }
  }

  const generateManually = () => {
    setSectionOrder([])
    setDraft(buildDraft(selectedAtomicItems, selectedCapabilities, []))
  }

  const parseAndGenerate = () => {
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
        const abilityName =
          work.displayStructureType === '能力结构'
            ? cap
            : work.displayStructureType === '项目结构'
              ? `${PROJECT_PICK_PREFIX}${work.id}`
              : `${SIMPLE_PICK_PREFIX}${work.id}`
        if (!recommendedItems.some((item) => item.atomicId === atomic.id)) {
          recommendedItems.push({ abilityName, atomicId: atomic.id })
        }
      })
    })

    setSelectedCapabilities(pickedCaps)
    setSelectedAtomicItems(recommendedItems)
    setSectionOrder([])
    setDraft(buildDraft(recommendedItems, pickedCaps, []))
    setViewMode('edit')
    setParseFeedback(`已根据 JD 推荐 ${pickedCaps.length} 个能力模块、${recommendedItems.length} 条原子经历，可继续手动调整。`)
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
      return { personal, selectedCapabilities, draft, educations }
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
  }, [draft, personal, selectedCapabilities, educations, selectedAtomicItems, works])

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
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={parseAndGenerate} className="rounded bg-slate-900 px-3 py-2 text-xs text-white">
                解析并生成初版简历
              </button>
            </div>
            {parseFeedback ? <div className="text-xs text-slate-600">{parseFeedback}</div> : null}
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
              {companyCards.map(({ work, items, modules }) => {
                const expanded = expandedByCompany[work.id] ?? true
                const currentModule = activeModuleByCompany[work.id] ?? modules[0] ?? ''
                const assignmentKey =
                  work.displayStructureType === '能力结构'
                    ? currentModule
                    : work.displayStructureType === '项目结构'
                      ? `${PROJECT_PICK_PREFIX}${work.id}`
                      : `${SIMPLE_PICK_PREFIX}${work.id}`
                const visibleItems =
                  work.displayStructureType === '能力结构'
                    ? items.filter((a) => currentModule && (a.primaryCapability === currentModule || a.secondaryCapabilities.includes(currentModule)))
                    : work.displayStructureType === '项目结构'
                      ? items.filter((a) => (a.projectName.trim() || '未命名项目') === currentModule)
                      : items
                const visibleIds = visibleItems.map((a) => a.id)
                const checkedCount =
                  work.displayStructureType === '能力结构'
                    ? visibleIds.filter((id) => selectedAtomicById.get(id) === currentModule).length
                    : visibleIds.filter((id) => selectedAtomicById.has(id)).length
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
                        {work.displayStructureType === '简单 bullet point' ? (
                          <div className="text-xs text-slate-600">简单结构，无模块选择</div>
                        ) : (
                          <div className="space-y-1">
                            <div className="text-xs font-semibold text-slate-700">
                              {work.displayStructureType === '能力结构' ? '能力模块' : '项目名称'}
                            </div>
                            {modules.map((moduleName) => (
                              <button
                                key={`${work.id}-${moduleName}`}
                                type="button"
                                onClick={() => setActiveModuleByCompany((prev) => ({ ...prev, [work.id]: moduleName }))}
                                className={`block w-full rounded border px-2 py-1 text-left text-xs ${
                                  currentModule === moduleName
                                    ? 'border-slate-900 bg-slate-900 text-white'
                                    : 'border-slate-300 bg-white text-slate-700'
                                }`}
                              >
                                {moduleName}
                              </button>
                            ))}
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
                                      checked={
                                        work.displayStructureType === '能力结构'
                                          ? selectedAtomicById.get(a.id) === currentModule
                                          : selectedAtomicById.has(a.id)
                                      }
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
            <div className="rounded border border-dashed border-slate-300 p-4 text-sm text-slate-500">请先点击“解析并生成初版简历”或“生成简历”。</div>
          ) : viewMode === 'preview' ? (
            <ResumePreview
              personal={personal}
              selectedCapabilities={selectedCapabilities}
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

              <section className="space-y-1 text-sm">
                <div><span className="font-semibold">核心能力：</span>{selectedCapabilities.join(' ｜ ') || '-'}</div>
                <div><span className="font-semibold">数据分析能力：</span>{parseTags(personal.dataSkills).join(' ｜ ') || '-'}</div>
                <div><span className="font-semibold">语言能力：</span>{parseTags(personal.languageSkills).join(' ｜ ') || '-'}</div>
              </section>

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
                  {s.roleSummary ? <div className="text-sm text-slate-600">{s.roleSummary}</div> : null}
                  {s.coreAchievements.length > 0 ? (
                    <div>
                      <div className="text-sm font-semibold">核心成果：</div>
                      <ul className="list-disc pl-5 text-sm">
                        {s.coreAchievements.map((a) => <li key={a}>{a}</li>)}
                      </ul>
                    </div>
                  ) : null}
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

                  {s.displayType === '项目结构' ? (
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
                          <div className="mb-1 text-sm font-semibold">{p.title}</div>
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
                  ) : null}

                  {s.displayType === '简单 bullet point' ? (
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

