/**
 * 判断某公司经历区块下是否仍有可展示的原子经历（bullet 文本非空）。
 * 与「关键工作 + 项目经历」混合结构一致：任一侧有内容即视为有原子经历。
 */
const hasBulletText = (text: unknown) => String(text ?? '').trim().length > 0

export function sectionHasProjectExperience(section: {
  projectBlocks?: { bullets?: { text?: string }[] }[]
}): boolean {
  return (section.projectBlocks ?? []).some((p) => (p.bullets ?? []).some((bl) => hasBulletText(bl?.text)))
}

export function sectionHasKeyWorkExperience(section: {
  displayType?: string
  abilityBlocks?: { bullets?: { text?: string }[] }[]
  bullets?: { text?: string }[]
}): boolean {
  const dt = section.displayType ?? '简单 bullet point'
  if (dt === '能力结构') {
    return (section.abilityBlocks ?? []).some((b) => (b.bullets ?? []).some((bl) => hasBulletText(bl?.text)))
  }
  return (section.bullets ?? []).some((bl) => hasBulletText(bl?.text))
}

/** @deprecated 语义上等同于「项目经历或关键工作任一侧有内容」；保留导出以兼容旧调用方。 */
export function companySectionHasAtomicBullets(section: {
  displayType?: string
  abilityBlocks?: { bullets?: { text?: string }[] }[]
  projectBlocks?: { bullets?: { text?: string }[] }[]
  bullets?: { text?: string }[]
}): boolean {
  return sectionHasProjectExperience(section) || sectionHasKeyWorkExperience(section)
}
