export type CoreAchievementLine = { id: string; text: string }

/** 将 draft / API 中的 coreAchievements 规范为 { id, text }[]（兼容旧 string[]） */
export function normalizeCoreAchievementLines(data: unknown): CoreAchievementLine[] {
  if (!Array.isArray(data)) return []
  return data.map((item, i) => {
    if (typeof item === 'string') {
      return { id: `core-${i}-${item.slice(0, 12)}`, text: item }
    }
    if (item && typeof item === 'object') {
      const o = item as Record<string, unknown>
      const text = String(o.text ?? '').trim()
      const id = typeof o.id === 'string' && o.id.trim() ? String(o.id) : crypto.randomUUID()
      return { id, text }
    }
    return { id: crypto.randomUUID(), text: '' }
  })
}

export function mergeCoreLinesPreserveIds(
  prev: CoreAchievementLine[] | undefined,
  nextTexts: string[],
): CoreAchievementLine[] {
  if (!prev?.length) {
    return nextTexts.map((text) => ({ id: crypto.randomUUID(), text }))
  }
  const used = new Set<number>()
  return nextTexts.map((text) => {
    const idx = prev.findIndex((p, j) => !used.has(j) && p.text === text)
    if (idx >= 0) {
      used.add(idx)
      return { id: prev[idx].id, text }
    }
    return { id: crypto.randomUUID(), text }
  })
}

/** PDF / 模板：统一为展示用字符串 */
export function coreAchievementLinesToTexts(lines: unknown): string[] {
  return normalizeCoreAchievementLines(lines)
    .map((l) => l.text.trim())
    .filter(Boolean)
}

/** 是否存在可展示的核心成果（兼容 null、非数组、空串与仅空白） */
export function hasVisibleCoreAchievements(raw: unknown): boolean {
  return coreAchievementLinesToTexts(raw).length > 0
}
