type AtomCap = { primaryCapability: string; secondaryCapabilities: string[] }

/**
 * 关键工作区是否用能力模块布局（与是否展示项目经历无关）。
 * 不再仅依赖用户选择的 displayStructureType；兼容旧数据。
 */
export function effectiveKeyWorkUsesAbilityBlocks(
  displayStructureType: string | undefined,
  projectAtomCount: number,
  nonProjectAtoms: AtomCap[],
): boolean {
  const dt = displayStructureType ?? '能力结构'
  if (dt === '简单 bullet point') return false
  if (dt === '项目结构') {
    if (projectAtomCount > 0) return false
    const primaries = new Set(
      nonProjectAtoms.map((a) => a.primaryCapability.trim()).filter(Boolean),
    )
    return primaries.size >= 2
  }
  return dt === '能力结构'
}

/** 原子经历选择区：按是否有项目原子推断分栏模式（规则匹配 / AI 选中等仍使用） */
export type AtomicPickerMode = 'capability' | 'project' | 'simple'

export function inferAtomicPickerMode(
  displayStructureType: string | undefined,
  items: { projectName?: string }[],
): AtomicPickerMode {
  if (displayStructureType === '简单 bullet point') return 'simple'
  if (items.some((a) => (a.projectName ?? '').trim())) return 'project'
  return 'capability'
}

/** 原子经历选择区中间栏：能力模块或项目（并存展示） */
export type AtomicPickerModule = {
  kind: 'capability' | 'project'
  /** 在公司内唯一，用于 activeModuleByCompany */
  selectionKey: string
  /** 列表展示文案 */
  label: string
  capabilityName?: string
  projectName?: string
}

const PROJECT_MODULE_KEY_PREFIX = 'proj:'

function isValidCapabilityModuleName(raw: string): boolean {
  const t = raw.trim()
  return t.length > 0 && t !== '-'
}

function collectAbilityModuleNames(items: AtomCap[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const atom of items) {
    for (const name of [atom.primaryCapability, ...atom.secondaryCapabilities]) {
      if (!isValidCapabilityModuleName(name)) continue
      const t = name.trim()
      if (seen.has(t)) continue
      seen.add(t)
      out.push(t)
    }
  }
  return out
}

function collectProjectModuleNames(items: { projectName?: string }[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const atom of items) {
    const t = (atom.projectName ?? '').trim()
    if (!t || seen.has(t)) continue
    seen.add(t)
    out.push(t)
  }
  return out
}

/** 能力模块在前，项目名称在后；不含空项目名与「未命名项目」占位 */
export function buildAtomicPickerModules(
  items: (AtomCap & { projectName?: string })[],
): AtomicPickerModule[] {
  const modules: AtomicPickerModule[] = []
  for (const name of collectAbilityModuleNames(items)) {
    modules.push({
      kind: 'capability',
      selectionKey: name,
      label: name,
      capabilityName: name,
    })
  }
  for (const name of collectProjectModuleNames(items)) {
    modules.push({
      kind: 'project',
      selectionKey: `${PROJECT_MODULE_KEY_PREFIX}${name}`,
      label: name,
      projectName: name,
    })
  }
  return modules
}

export function atomicAtomMatchesCapabilityModule(
  atom: AtomCap,
  capabilityName: string,
): boolean {
  const cap = capabilityName.trim()
  if (!cap) return false
  if (atom.primaryCapability.trim() === cap) return true
  return atom.secondaryCapabilities.some((s) => s.trim() === cap)
}

export function atomicAtomMatchesProjectModule(
  atom: { projectName?: string },
  projectName: string,
): boolean {
  return (atom.projectName ?? '').trim() === projectName.trim()
}
