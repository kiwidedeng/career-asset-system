/** 原子经历上可选的项目元信息（localStorage 可无这些键） */
export type AtomicProjectMeta = {
  projectName: string
  projectRole?: string
  projectStartDate?: string
  projectEndDate?: string
}

function firstNonEmpty(...vals: (string | undefined)[]): string {
  for (const v of vals) {
    const t = (v ?? '').trim()
    if (t) return t
  }
  return ''
}

/**
 * 项目经历标题：projectName（role | start-end）
 * 规则与产品说明一致；无 role/时间则仅展示项目名称。
 */
export function buildProjectExperienceTitle(group: AtomicProjectMeta[]): string {
  if (!group.length) return ''
  const pn = firstNonEmpty(...group.map((x) => x.projectName))
  if (!pn) return ''
  const role = firstNonEmpty(...group.map((x) => x.projectRole))
  const sd = firstNonEmpty(...group.map((x) => x.projectStartDate))
  const ed = firstNonEmpty(...group.map((x) => x.projectEndDate))
  const timePart = sd && ed ? `${sd}-${ed}` : sd || ed
  const inner = [role, timePart].filter(Boolean).join(' | ')
  if (!inner) return pn
  return `${pn}（${inner}）`
}
