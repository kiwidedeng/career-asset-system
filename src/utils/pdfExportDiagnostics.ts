import { ENABLE_PDF_NUMBER_BOLD } from '../constants/pdfExportFlags'
import type { ResumePDFData } from '../components/resume/ResumePDFDocument'
import { getPersonalResumeSkillLines, normalizePersonalInfoFromStorage } from './personalInfoStorage'
import { filterDisplayableCapabilityTags } from './resumeCoreCapabilityAggregate'
import { coreAchievementLinesToTexts } from './resumeDraftCoreLines'
import { sectionHasKeyWorkExperience, sectionHasProjectExperience } from './resumeKeyWorkVisibility'

/** Same capture group as TextWithBoldNumbers in ResumePDFDocument — used only for diagnostics. */
const DIGIT_SPLIT = /(\d+(?:[.,]\d+)?%?)/g

function splitPartsCount(s: string): number {
  return (s || '').split(DIGIT_SPLIT).length
}

/**
 * Logs resume size and an estimate of nested `<Text>` fragments if number-bold were enabled.
 * Does not mutate data.
 */
export function logPdfExportDiagnostics(data: ResumePDFData): void {
  const personal = data.personal ?? {}
  const sections = Array.isArray(data.draft?.sections) ? data.draft.sections : []
  const educations = Array.isArray(data.educations) ? data.educations : []

  let textWithBoldCalls = 0
  let estimatedInnerTextFragmentsIfBold = 0

  const countLine = (s: string) => {
    textWithBoldCalls += 1
    estimatedInnerTextFragmentsIfBold += splitPartsCount(s)
  }

  countLine(typeof personal.name === 'string' ? personal.name : '姓名')
  countLine(`Phone：${personal.phone || '-'}`)
  countLine(`E-Mail：${personal.email || '-'}`)
  if (personal.intro) countLine(String(personal.intro))

  const personalNorm = normalizePersonalInfoFromStorage(personal)
  const resumeCoreCaps = filterDisplayableCapabilityTags(data.selectedCapabilities)
  const extraSkillRows = getPersonalResumeSkillLines(personalNorm)
  const showCapabilitySection = resumeCoreCaps.length > 0 || extraSkillRows.length > 0
  if (showCapabilitySection) {
    countLine('能力标签')
    if (resumeCoreCaps.length) {
      countLine(`核心能力：${resumeCoreCaps.join(' ｜ ')}`)
    }
    for (const row of extraSkillRows) {
      countLine(`${row.label}：${row.value}`)
    }
  }

  countLine('工作经历')
  let abilityBlockCount = 0
  let projectBlockCount = 0
  let bulletRowCount = 0
  let coreAchievementLineCount = 0

  for (const s of sections) {
    const coreTexts = coreAchievementLinesToTexts(s?.coreAchievements)
    const abilityBlocks = Array.isArray(s?.abilityBlocks) ? s.abilityBlocks : []
    const projectBlocks = Array.isArray(s?.projectBlocks) ? s.projectBlocks : []
    const bullets = Array.isArray(s?.bullets) ? s.bullets : []
    const displayType = s?.displayType || '简单 bullet point'

    countLine(s?.companyTitle || '')
    countLine(s?.timeText || '')
    countLine(s?.departmentPosition || '')
    if (String(s?.roleSummary ?? '').trim()) countLine(String(s.roleSummary))

    if (coreTexts.length) {
      countLine('核心成果：')
      for (const t of coreTexts) {
        coreAchievementLineCount += 1
        bulletRowCount += 1
        countLine(t)
      }
    }

    if (sectionHasKeyWorkExperience(s)) {
      countLine('关键工作：')
      if (displayType === '能力结构') {
        abilityBlockCount += abilityBlocks.length
        for (const b of abilityBlocks) {
          countLine(b.title || '')
          const bls = Array.isArray(b.bullets) ? b.bullets : []
          for (const bl of bls) {
            bulletRowCount += 1
            countLine(bl.text || '')
          }
        }
      } else {
        for (const bl of bullets) {
          bulletRowCount += 1
          countLine(bl.text || '')
        }
      }
    }
    if (sectionHasProjectExperience(s)) {
      projectBlockCount += projectBlocks.length
      for (const p of projectBlocks) {
        countLine(p.title || '')
        const bls = Array.isArray(p.bullets) ? p.bullets : []
        for (const bl of bls) {
          bulletRowCount += 1
          countLine(bl.text || '')
        }
      }
    }
  }

  countLine('教育经历')
  for (const e of educations) {
    countLine(`${e.schoolName} ${e.degree} ${e.major}`)
    countLine(`${e.startTime} - ${e.endTime}`)
    if (e.note) countLine(e.note)
  }

  const photo = typeof personal.avatarBase64 === 'string' ? personal.avatarBase64 : ''
  const photoChars = photo.length
  const photoApproxBytes = photo ? Math.round((photo.length * 3) / 4) : 0

  console.info('[pdf-export] data scale', {
    enablePdfNumberBold: ENABLE_PDF_NUMBER_BOLD,
    companies: sections.length,
    abilityBlocks: abilityBlockCount,
    projectBlocks: projectBlockCount,
    bulletRows: bulletRowCount,
    coreAchievementLines: coreAchievementLineCount,
    educationRows: educations.length,
    textWithBoldCalls,
    estimatedInnerTextFragmentsIfBold,
    photoBase64Chars: photoChars,
    photoApproxDecodedBytes: photoApproxBytes,
  })
}

const MAX_EXPORT_PHOTO_WIDTH = 160

/**
 * Downscale a data-URL image for PDF embedding only (main thread decode is expensive at full resolution).
 */
export function compressDataUrlImageForPdf(dataUrl: string, maxWidth = MAX_EXPORT_PHOTO_WIDTH): Promise<string> {
  if (!dataUrl.startsWith('data:image/')) return Promise.resolve(dataUrl)

  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        const w = img.naturalWidth
        const h = img.naturalHeight
        if (!w || !h || w <= maxWidth) {
          resolve(dataUrl)
          return
        }
        const scale = maxWidth / w
        const nh = Math.max(1, Math.round(h * scale))
        const canvas = document.createElement('canvas')
        canvas.width = maxWidth
        canvas.height = nh
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(dataUrl)
          return
        }
        ctx.drawImage(img, 0, 0, maxWidth, nh)
        const out = canvas.toDataURL('image/jpeg', 0.85)
        resolve(out || dataUrl)
      } catch {
        resolve(dataUrl)
      }
    }
    img.onerror = () => resolve(dataUrl)
    img.src = dataUrl
  })
}
