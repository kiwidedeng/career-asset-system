import { STORAGE_KEYS } from '../constants/storageKeys'

export type AiClientConfig = {
  /** localStorage 中的 aiProvider，调用 API 时可选携带，便于后续扩展 */
  provider: string
  apiKey: string
  baseUrl: string
  model: string
}

export class AiRequestError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AiRequestError'
  }
}

/** 从 localStorage 读取 AI 配置（OpenAI 兼容 Chat Completions 需 apiKey、baseUrl、model 齐全） */
export function readAiConfigFromStorage(): AiClientConfig | null {
  try {
    const provider = window.localStorage.getItem(STORAGE_KEYS.aiProvider)?.trim() ?? ''
    const apiKey = window.localStorage.getItem(STORAGE_KEYS.aiApiKey)?.trim() ?? ''
    const baseUrl = window.localStorage.getItem(STORAGE_KEYS.aiBaseUrl)?.trim() ?? ''
    const model = window.localStorage.getItem(STORAGE_KEYS.aiModel)?.trim() ?? ''
    if (!apiKey || !baseUrl || !model) return null
    return { provider, apiKey, baseUrl, model }
  } catch {
    return null
  }
}

export function isAiConfigured(): boolean {
  return readAiConfigFromStorage() !== null
}

function extractChatCompletionText(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null
  const choices = (data as { choices?: unknown }).choices
  if (!Array.isArray(choices) || choices.length === 0) return null
  const first = choices[0] as { message?: { content?: unknown } }
  const content = first?.message?.content
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part
        if (part && typeof part === 'object' && 'text' in part && typeof (part as { text?: unknown }).text === 'string') {
          return (part as { text: string }).text
        }
        return ''
      })
      .join('')
  }
  return null
}

/**
 * 调用已配置的 OpenAI 兼容 Chat Completions 接口，返回助手文本内容（通常为 JSON 字符串）。
 */
const AI_REQUEST_FAILED_MSG = 'AI 请求失败，请检查 API Key、Base URL 和 Model 配置。'

export async function callAI(prompt: string): Promise<string> {
  const cfg = readAiConfigFromStorage()
  if (!cfg) {
    throw new AiRequestError(AI_REQUEST_FAILED_MSG)
  }

  const base = cfg.baseUrl.replace(/\/+$/, '')
  const url = `${base}/chat/completions`

  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.2,
      }),
    })
  } catch {
    throw new AiRequestError(AI_REQUEST_FAILED_MSG)
  }

  let data: unknown
  try {
    data = await res.json()
  } catch {
    throw new AiRequestError(AI_REQUEST_FAILED_MSG)
  }

  if (!res.ok) {
    throw new AiRequestError(AI_REQUEST_FAILED_MSG)
  }

  const text = extractChatCompletionText(data)
  if (text == null || text.trim() === '') {
    throw new AiRequestError(AI_REQUEST_FAILED_MSG)
  }

  return text
}
