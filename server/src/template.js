const escapeHtml = (value = '') =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

const safeList = (input) => (Array.isArray(input) ? input : [])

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

export const renderResumeHtml = (payload = {}) => {
  const personal = payload.personal ?? {}
  const selectedCapabilities = safeList(payload.selectedCapabilities)
  const draftSections = safeList(payload?.draft?.sections)
  const educations = safeList(payload.educations)
  const dataSkills = String(personal.dataSkills || '')
    .split(/[，,]/)
    .map((x) => x.trim())
    .filter(Boolean)
  const languageSkills = String(personal.languageSkills || '')
    .split(/[，,]/)
    .map((x) => x.trim())
    .filter(Boolean)

  const sectionsHtml = draftSections
    .map((section) => {
      const coreAchievements = safeList(section?.coreAchievements)
      const abilityBlocks = safeList(section?.abilityBlocks)
      const projectBlocks = safeList(section?.projectBlocks)
      const bullets = safeList(section?.bullets)
      const displayType = section?.displayType || '简单 bullet point'

      const detailHtml =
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
          : displayType === '项目结构'
            ? projectBlocks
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

      return `
        <section class="company">
          <div class="company-head">
            <div class="company-name">${escapeHtml(section?.companyTitle || '')}</div>
            <div class="company-time">${escapeHtml(section?.timeText || '')}</div>
          </div>
          <div class="position">${escapeHtml(section?.departmentPosition || '')}</div>
          ${section?.roleSummary ? `<div class="summary">${escapeHtml(section.roleSummary)}</div>` : ''}
          ${
            coreAchievements.length
              ? `<div class="label">核心成果：</div>${renderBullets(coreAchievements)}`
              : ''
          }
          ${displayType === '能力结构' ? '<div class="label">关键工作：</div>' : ''}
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

    <section>
      <div class="section-title">能力标签</div>
      <hr class="divider" />
      <div>核心能力：${escapeHtml(selectedCapabilities.join(' ｜ ') || '-')}</div>
      <div>数据分析能力：${escapeHtml(dataSkills.join(' ｜ ') || '-')}</div>
      <div>语言能力：${escapeHtml(languageSkills.join(' ｜ ') || '-')}</div>
    </section>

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
