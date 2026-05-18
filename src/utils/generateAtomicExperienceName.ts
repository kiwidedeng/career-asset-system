/**
 * 由 statement 生成 ≤10 字中文短标题（不调用 AI）。
 * 优先动词短语 / 对象短语；项目字段不参与。
 */

const LEADING_PREFIXES = [
  '负责',
  '主导',
  '推动',
  '参与',
  '协助',
  '统筹',
  '建立',
  '优化',
  '实现',
  '根据',
  '通过',
  '进行',
  '支持',
  '协调',
  '组织',
  '领导',
  '制定',
  '落实',
  '涉及',
  '包括',
  '开展',
  '完成',
  '持续',
  '深化',
  '加强',
  '提升',
  '确保',
  '保障',
  '依托',
  '牵头',
  '主持',
]

function takeGraphemes(s: string, max: number): string {
  const g = [...s]
  if (g.length <= max) return s
  return g.slice(0, max).join('')
}

function firstClause(statement: string): string {
  const t = statement.trim().replace(/\s+/g, '')
  const part = t.split(/[，,。；：、\n\r]/)[0]?.trim() ?? t
  return part
}

function stripLeadingPrefixes(s: string): string {
  let t = s
  for (let i = 0; i < 12; i += 1) {
    let hit = false
    for (const p of LEADING_PREFIXES) {
      if (t.startsWith(p)) {
        t = t.slice(p.length)
        hit = true
        break
      }
    }
    if (!hit) break
  }
  return t.trim()
}

/** 规则化短语：去掉尾部「的设定」「与跟踪」等冗词，便于截到 10 字内 */
function trimTailNoise(s: string): string {
  return s
    .replace(/的设定与跟踪.*$/u, '')
    .replace(/的设定.*$/u, '')
    .replace(/与跟踪.*$/u, '')
    .replace(/等区域.*$/u, '')
}

/**
 * 基于 statement 生成 10 字以内中文短标题（启发式，不调用 AI）。
 */
export function generateAtomicExperienceName(statement: string): string {
  const raw = statement.trim()
  if (!raw) return '原子经历'

  // 特例：与产品示例对齐的简单模式
  if (/产线试生产|试生产/u.test(raw)) return takeGraphemes('产线试生产', 10)
  if (/质量/u.test(raw) && /(改进|跟踪|指标|目标)/u.test(raw)) return takeGraphemes('质量指标改进', 10)
  if (/新工厂/u.test(raw) && /规划/u.test(raw)) return takeGraphemes('新工厂规划', 10)

  let chunk = firstClause(raw)
  chunk = stripLeadingPrefixes(chunk)
  chunk = chunk.replace(/\s+/g, '')
  chunk = trimTailNoise(chunk)

  // 动词 + 宾语：取「和/与」后的名词性短语（常为更具体的对象）
  const tailMatch = chunk.match(/(?:和|与)([^，,。；：、]{2,20})$/)
  if (tailMatch) {
    const tail = tailMatch[1].replace(/等$/u, '')
    if ([...tail].length >= 2 && [...tail].length <= 10) return tail
    if ([...tail].length > 10) return takeGraphemes(tail, 10)
  }

  // 「完成…」「实现…」后片段
  const doneMatch = chunk.match(/(?:完成|实现)([^，,。；：、]{2,18})/u)
  if (doneMatch) {
    const seg = doneMatch[1].replace(/等$/u, '')
    if ([...seg].length >= 2) return takeGraphemes(seg, 10)
  }

  if (!chunk) return takeGraphemes(raw, 10)
  if ([...chunk].length <= 10) return chunk
  return takeGraphemes(chunk, 10)
}
