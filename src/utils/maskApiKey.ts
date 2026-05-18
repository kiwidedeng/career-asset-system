/**
 * 脱敏 API Key：默认保留末 4 位，其余用 `****`；`sk-` 前缀类 Key 展示为 `sk-****` + 末 4 位。
 * 仅用于日志与展示，不可替代安全存储。
 */
export function maskApiKey(key: string): string {
  const t = key.trim()
  if (!t) return '（空）'
  if (t.length <= 4) return '****'
  const last4 = t.slice(-4)
  if (t.toLowerCase().startsWith('sk-')) {
    return `sk-****${last4}`
  }
  return `****${last4}`
}

/** 在任意字符串中替换疑似 API Key 片段，避免进入 console / 日志 */
export function redactSecretsInString(text: string): string {
  if (!text) return text
  let out = text.replace(/\b(sk-[A-Za-z0-9-_]{10,})\b/g, (m) => maskApiKey(m))
  out = out.replace(/Bearer\s+([^\s"'<>]{8,})/gi, (_, tok: string) => `Bearer ${maskApiKey(tok)}`)
  return out
}

const SENSITIVE_KEY_RE = /apikey|api_key|authorization|secret|token/i

/** 递归脱敏对象/数组中的字符串与常见敏感字段名，供诊断日志使用 */
export function redactDeep<T>(value: T): T {
  if (value === null || value === undefined) return value
  if (typeof value === 'string') return redactSecretsInString(value) as T
  if (typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map((x) => redactDeep(x)) as T
  const obj = value as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(obj)) {
    const v = obj[k]
    if (SENSITIVE_KEY_RE.test(k) && typeof v === 'string') {
      out[k] = maskApiKey(v)
    } else {
      out[k] = redactDeep(v)
    }
  }
  return out as T
}
