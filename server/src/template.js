const escapeHtml = (value = '') =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

const safeList = (input) => (Array.isArray(input) ? input : [])

const splitTags = (raw) =>
  String(raw || '')
    .split(/[，,]/)
    .map((x) => x.trim())
    .filter(Boolean)

const hasBulletText = (t) => String(t ?? '').trim().length > 0

function sectionHasProjectExperience(section) {
  return safeList(section?.projectBlocks).some((p) => safeList(p?.bullets).some((bl) => hasBulletText(bl?.text)))
}

function sectionHasKeyWorkExperience(section) {
  const dt = section?.displayType || '简单 bullet point'
  if (dt === '能力结构') {
    return safeList(section?.abilityBlocks).some((b) => safeList(b?.bullets).some((bl) => hasBulletText(bl?.text)))
  }
  return safeList(section?.bullets).some((bl) => hasBulletText(bl?.text))
}

/** 与前端 resumeKeyWorkVisibility 一致：关键工作或项目经历任一侧有内容 */
function companySectionHasAtomicBullets(section) {
  return sectionHasProjectExperience(section) || sectionHasKeyWorkExperience(section)
}

function personalSkillRowsHtml(personal) {
  const rows = []
  const t1 = splitTags(personal.toolSkills).join(' ｜ ')
  if (t1) rows.push(`<div>工具技能：${escapeHtml(t1)}</div>`)
  const t2 = splitTags(personal.languageSkills).join(' ｜ ')
  if (t2) rows.push(`<div>语言能力：${escapeHtml(t2)}</div>`)
  const t3 = splitTags(personal.professionalCerts).join(' ｜ ')
  if (t3) rows.push(`<div>专业认证：${escapeHtml(t3)}</div>`)
  return rows.join('')
}

/** 与前端 resumeCoreCapabilityAggregate.filterDisplayableCapabilityTags 一致 */
function filterDisplayableCapabilityTags(arr) {
  const list = safeList(arr)
  const seen = new Set()
  const out = []
  for (const x of list) {
    const t = String(x ?? '').trim()
    if (!t || t === '-') continue
    if (seen.has(t)) continue
    seen.add(t)
    out.push(t)
  }
  return out
}

const renderBullets = (items) => {
  if (!items.length) return ''
  return `
    <ul class="bullet-list">
      ${items
        .map((text) => `<li>${escapeHtml(text || '')}</li>`)
        .join('')}
    </ul>
  `
}

const coreAchievementTextsFromSection = (section) => {
  const raw = safeList(section?.coreAchievements)
  return raw
    .map((x) => {
      if (typeof x === 'string') return x
      if (x && typeof x === 'object') return String(x.text ?? '')
      return ''
    })
    .filter((t) => hasBulletText(t))
}

export const renderResumeHtml = (payload = {}) => {
  const personal = payload.personal ?? {}
  const selectedCapabilities = safeList(payload.selectedCapabilities)
  const resumeCoreCaps = filterDisplayableCapabilityTags(selectedCapabilities)
  const skillRowsHtml = personalSkillRowsHtml(personal)
  const hasCapabilitySection = resumeCoreCaps.length > 0 || skillRowsHtml.length > 0
  const draftSections = safeList(payload?.draft?.sections)
  const educations = safeList(payload.educations)

  const sectionsHtml = draftSections
    .map((section) => {
      const coreAchievementTexts = coreAchievementTextsFromSection(section)
      const abilityBlocks = safeList(section?.abilityBlocks)
      const projectBlocks = safeList(section?.projectBlocks)
      const bullets = safeList(section?.bullets)
      const displayType = section?.displayType || '简单 bullet point'
      const hasKeyWork = companySectionHasAtomicBullets(section)
      const hasProject = sectionHasProjectExperience(section)
      const hasNonProjectKeyWork = sectionHasKeyWorkExperience(section)

      const keyWorkHtml =
        !hasNonProjectKeyWork
          ? ''
          : `<div class="label">关键工作：</div>${
              displayType === '能力结构'
                ? abilityBlocks
                    .map((block) => {
                      const blockBullets = safeList(block?.bullets).map((b) => b?.text || '')
                      return `
                  <div class="sub-block">
                    <div class="sub-title">${escapeHtml(block?.title || '')}</div>
                    ${renderBullets(blockBullets)}
                  </div>
                `
                    })
                    .join('')
                : renderBullets(bullets.map((b) => b?.text || ''))
            }`

      const projectHtml =
        !hasProject
          ? ''
          : `<div class="label"${hasNonProjectKeyWork ? ' style="margin-top:10px"' : ''}>项目经历：</div>${projectBlocks
              .map((block) => {
                const blockBullets = safeList(block?.bullets).map((b) => b?.text || '')
                return `
                  <div class="sub-block">
                    <div class="sub-title">${escapeHtml(block?.title || '')}</div>
                    ${renderBullets(blockBullets)}
                  </div>
                `
              })
              .join('')}`

      const detailHtml = !hasKeyWork ? '' : `${keyWorkHtml}${projectHtml}`

      return `
        <section class="company">
          <div class="company-head">
            <div class="company-name">${escapeHtml(section?.companyTitle || '')}</div>
            <div class="company-time">${escapeHtml(section?.timeText || '')}</div>
          </div>
          <div class="position">${escapeHtml(section?.departmentPosition || '')}</div>
          ${String(section?.roleSummary ?? '').trim() ? `<div class="summary">${escapeHtml(section.roleSummary)}</div>` : ''}
          ${
            coreAchievementTexts.length
              ? `<div class="label">核心成果：</div>${renderBullets(coreAchievementTexts)}`
              : ''
          }
          ${detailHtml}
        </section>
      `
    })
    .join('')

  const educationsHtml = educations
    .map(
      (e) => `
      <section class="edu-item">
        <div class="edu-head">
          <div class="edu-main">${escapeHtml(`${e?.schoolName || ''} ${e?.degree || ''} ${e?.major || ''}`)}</div>
          <div class="edu-time">${escapeHtml(`${e?.startTime || ''} - ${e?.endTime || ''}`)}</div>
        </div>
        ${e?.note ? `<div class="edu-note">${escapeHtml(e.note)}</div>` : ''}
      </section>
    `,
    )
    .join('')

  const avatar = typeof personal.avatarBase64 === 'string' ? personal.avatarBase64 : ''

  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Resume PDF</title>
    <style>
      @page { size: A4; margin: 14mm 12mm; }
      body { font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif; font-size: 12px; color: #0f172a; line-height: 1.6; }
      .header { margin-bottom: 8px; }
      .top { position: relative; min-height: 72px; display: flex; align-items: center; justify-content: center; }
      .name { font-size: 24px; font-weight: 700; text-align: center; width: 100%; }
      .avatar { width: 72px; height: 72px; object-fit: cover; border-radius: 4px; position: absolute; right: 0; top: 0; }
      .contact { margin-top: 4px; color: #334155; }
      .section-title { font-size: 16px; font-weight: 700; margin-top: 14px; margin-bottom: 2px; }
      .divider { border: 0; border-top: 1px solid #0f172a; margin: 2px 0 4px; }
      .label { font-weight: 700; margin-top: 6px; }
      .company { margin-top: 0; }
      .company + .company { margin-top: 24px; }
      .company-head, .edu-head { display: flex; justify-content: space-between; gap: 12px; }
      .company-name, .edu-main { font-weight: 700; }
      .company-time, .edu-time { font-weight: 700; white-space: nowrap; }
      .position { font-weight: 700; margin-top: 2px; }
      .summary { margin-top: 2px; text-decoration: underline; }
      .sub-block { margin-top: 6px; }
      .sub-title { font-weight: 700; }
      .bullet-list { margin: 2px 0 0 0; padding-left: 18px; }
      .bullet-list li { margin: 2px 0; }
      .edu-item { margin-top: 8px; }
      .muted { color: #334155; }
    </style>
  </head>
  <body>
    <header class="header">
      <div class="top">
        <div class="name">${escapeHtml(personal.name || '姓名')}</div>
        ${avatar ? `<img class="avatar" src="${avatar}" alt="avatar" />` : ''}
      </div>
      <div class="contact">Phone：${escapeHtml(personal.phone || '-')}　　E-Mail：${escapeHtml(personal.email || '-')}</div>
      ${personal.intro ? `<div class="muted">${escapeHtml(personal.intro)}</div>` : ''}
    </header>

    ${
      hasCapabilitySection
        ? `<section>
      <div class="section-title">能力标签</div>
      <hr class="divider" />
      ${resumeCoreCaps.length ? `<div>核心能力：${escapeHtml(resumeCoreCaps.join(' ｜ '))}</div>` : ''}
      ${skillRowsHtml}
    </section>`
        : ''
    }

    <section>
      <div class="section-title">工作经历</div>
      <hr class="divider" />
      ${sectionsHtml}
    </section>

    <section>
      <div class="section-title">教育经历</div>
      <hr class="divider" />
      ${educationsHtml}
    </section>
  </body>
</html>`
}
