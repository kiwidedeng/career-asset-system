/**
 * 简历顶部「核心能力」：仅根据当前选中的原子经历汇总能力主标签（与关键工作是否走项目/能力布局无关）。
 */

export function filterDisplayableCapabilityTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const x of raw) {
    const t = String(x ?? '').trim()
    if (!t || t === '-') continue
    if (seen.has(t)) continue
    seen.add(t)
    out.push(t)
  }
  return out
}

type AtomPrimary = { id: string; primaryCapability?: string }

/** 按 selectedAtomicItems 顺序去重，取每条原子经历的能力主标签 */
export function collectResumePrimaryCapabilitiesFromAtomicSelection(
  selectedAtomicItems: { atomicId: string }[],
  atoms: AtomPrimary[],
): string[] {
  const atomById = new Map(atoms.map((a) => [a.id, a]))
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of selectedAtomicItems) {
    const atom = atomById.get(item.atomicId)
    if (!atom) continue
    const t = String(atom.primaryCapability ?? '').trim()
    if (!t || t === '-') continue
    if (seen.has(t)) continue
    seen.add(t)
    out.push(t)
  }
  return out
}
