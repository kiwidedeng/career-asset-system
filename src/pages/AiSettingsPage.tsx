import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { STORAGE_KEYS } from '../constants/storageKeys'

type AiProviderValue =
  | 'openai'
  | 'deepseek'
  | 'minimax'
  | 'kimi'
  | 'zhipu'
  | 'doubao'
  | 'qwen'
  | 'custom'

const PROVIDER_OPTIONS: { value: AiProviderValue; label: string }[] = [
  { value: 'openai', label: 'OpenAI' },
  { value: 'deepseek', label: 'DeepSeek' },
  { value: 'minimax', label: 'MiniMax' },
  { value: 'kimi', label: 'Kimi（月之暗面）' },
  { value: 'zhipu', label: '智谱 AI' },
  { value: 'doubao', label: '豆包（火山引擎）' },
  { value: 'qwen', label: '通义千问' },
  { value: 'custom', label: '自定义' },
]

/** 各 Provider 的 OpenAI 兼容模式默认 Base URL（不含「自定义」） */
const DEFAULT_BASE_URL: Record<Exclude<AiProviderValue, 'custom'>, string> = {
  openai: 'https://api.openai.com/v1',
  deepseek: 'https://api.deepseek.com/v1',
  minimax: 'https://api.minimax.chat/v1',
  kimi: 'https://api.moonshot.cn/v1',
  zhipu: 'https://open.bigmodel.cn/api/paas/v4',
  doubao: 'https://ark.cn-beijing.volces.com/api/v3',
  qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
}

const VALID_PROVIDER_SET = new Set<AiProviderValue>(PROVIDER_OPTIONS.map((o) => o.value))

function defaultBaseForProvider(p: AiProviderValue): string {
  if (p === 'custom') return ''
  return DEFAULT_BASE_URL[p]
}

function readLocalStorage(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

export function AiSettingsPage() {
  const [provider, setProvider] = useState<AiProviderValue>('openai')
  const [apiKey, setApiKey] = useState('')
  const [baseUrl, setBaseUrl] = useState(DEFAULT_BASE_URL.openai)
  const [model, setModel] = useState('')
  /** 仅在点击「显示」后的短时间内为 true，默认始终隐藏 */
  const [apiKeyVisible, setApiKeyVisible] = useState(false)
  const apiKeyHideTimerRef = useRef<number | null>(null)

  const clearApiKeyHideTimer = () => {
    if (apiKeyHideTimerRef.current != null) {
      window.clearTimeout(apiKeyHideTimerRef.current)
      apiKeyHideTimerRef.current = null
    }
  }

  useEffect(() => () => clearApiKeyHideTimer(), [])

  const hideApiKeyNow = () => {
    clearApiKeyHideTimer()
    setApiKeyVisible(false)
  }

  const revealApiKeyTemporarily = () => {
    clearApiKeyHideTimer()
    setApiKeyVisible(true)
    apiKeyHideTimerRef.current = window.setTimeout(() => {
      apiKeyHideTimerRef.current = null
      setApiKeyVisible(false)
    }, 5000)
  }

  const toggleApiKeyReveal = () => {
    if (apiKeyVisible) hideApiKeyNow()
    else revealApiKeyTemporarily()
  }

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  /** 用户是否在 Base URL 输入框中做过手动编辑（切换 Provider 时据此决定是否覆盖） */
  const [baseUrlUserEdited, setBaseUrlUserEdited] = useState(false)

  useEffect(() => {
    const storedProvider = readLocalStorage(STORAGE_KEYS.aiProvider) as AiProviderValue
    const valid = VALID_PROVIDER_SET.has(storedProvider) ? storedProvider : 'openai'

    setProvider(valid)
    setApiKey(readLocalStorage(STORAGE_KEYS.aiApiKey))
    const url = readLocalStorage(STORAGE_KEYS.aiBaseUrl)
    const def = defaultBaseForProvider(valid)
    let initialBase: string
    if (url !== '') {
      initialBase = url
    } else {
      initialBase = def
    }
    setBaseUrl(initialBase)
    const storedDiffersFromDefault = url.trim() !== def.trim()
    setBaseUrlUserEdited(url !== '' && storedDiffersFromDefault)
    setModel(readLocalStorage(STORAGE_KEYS.aiModel))
  }, [])

  const defaultBaseForProviderMemo = useMemo(() => defaultBaseForProvider(provider), [provider])

  const handleProviderChange = (next: AiProviderValue) => {
    setProvider(next)
    setFeedback(null)
    if (baseUrlUserEdited) {
      return
    }
    setBaseUrl(defaultBaseForProvider(next))
  }

  const handleSave = (e: FormEvent) => {
    e.preventDefault()
    setFeedback(null)
    try {
      window.localStorage.setItem(STORAGE_KEYS.aiProvider, provider)
      window.localStorage.setItem(STORAGE_KEYS.aiApiKey, apiKey.trim())
      window.localStorage.setItem(STORAGE_KEYS.aiBaseUrl, baseUrl.trim())
      window.localStorage.setItem(STORAGE_KEYS.aiModel, model.trim())
      hideApiKeyNow()
      setFeedback({ type: 'success', text: '已保存到本机 localStorage。' })
    } catch {
      setFeedback({ type: 'error', text: '保存失败，请检查浏览器是否禁用本地存储。' })
    }
  }

  const handleClear = () => {
    setFeedback(null)
    ;[
      STORAGE_KEYS.aiProvider,
      STORAGE_KEYS.aiApiKey,
      STORAGE_KEYS.aiBaseUrl,
      STORAGE_KEYS.aiModel,
    ].forEach((k) => {
      try {
        window.localStorage.removeItem(k)
      } catch {
        // ignore
      }
    })
    setProvider('openai')
    setApiKey('')
    setBaseUrl(DEFAULT_BASE_URL.openai)
    setBaseUrlUserEdited(false)
    setModel('')
    hideApiKeyNow()
    setFeedback({ type: 'success', text: '已清除本地 AI 配置。' })
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-xl font-semibold text-slate-900">AI 设置</h1>
        <p className="text-sm text-slate-600">
          AI 功能为可选增强能力，需要用户自行配置 API Key。
          <br />
          当前系统默认仍支持本地规则匹配和手动选择，不配置 API Key 也可以正常使用。
        </p>
      </div>

      <div className="rounded-lg border border-amber-200 bg-amber-50/90 p-4 text-sm text-amber-950">
        <p className="font-medium text-amber-900">安全提示</p>
        <p className="mt-1 text-amber-900/90">
          API Key 仅保存在当前浏览器本地 localStorage 中，不会上传到项目作者服务器。
          <br />
          请不要在公共设备上保存 API Key。
        </p>
        <p className="mt-2 text-amber-900/90">录屏或截图前，请确认 API Key 处于隐藏状态。</p>
      </div>

      <form className="space-y-4" onSubmit={handleSave}>
        <label className="block space-y-1">
          <span className="text-sm text-slate-700">Provider</span>
          <select
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-500"
            value={provider}
            onChange={(e) => handleProviderChange(e.target.value as AiProviderValue)}
          >
            {PROVIDER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          {provider === 'custom' ? (
            <div className="space-y-1 text-xs text-slate-500">
              <p>
                「自定义」不会使用内置默认地址；请在下方自行填写 Base URL。若未手动改过地址，从其他
                Provider 切到此处时会清空 Base URL；若已改过，则保留当前输入。
              </p>
              {baseUrlUserEdited ? (
                <p className="text-slate-600">你已手动修改过 Base URL，切换 Provider 时不会自动替换当前内容。</p>
              ) : null}
            </div>
          ) : (
            <div className="space-y-1 text-xs text-slate-500">
              <p>
                切换 Provider 时，若未在下方手动修改过 Base URL，会自动填入该服务商的默认兼容地址；一旦修改过，再切换
                Provider 将保留当前输入。
              </p>
              <p>
                当前 Provider 默认参考：
                <code className="ml-1 rounded bg-slate-100 px-1 py-0.5 text-[11px] text-slate-700">
                  {defaultBaseForProviderMemo}
                </code>
              </p>
              {baseUrlUserEdited ? (
                <p className="text-slate-600">你已手动修改过 Base URL，切换 Provider 时不会自动替换当前内容。</p>
              ) : null}
            </div>
          )}
        </label>

        <div className="space-y-1">
          <span className="text-sm text-slate-700">API Key</span>
          <div className="flex gap-2">
            <input
              type={apiKeyVisible ? 'text' : 'password'}
              autoComplete="off"
              className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
              value={apiKey}
              onChange={(e) => {
                setApiKey(e.target.value)
                setFeedback(null)
              }}
              placeholder="在此粘贴 API Key"
            />
            <button
              type="button"
              className="shrink-0 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
              onClick={toggleApiKeyReveal}
            >
              {apiKeyVisible ? '隐藏' : '显示'}
            </button>
          </div>
          <p className="text-xs text-slate-500">点击「显示」后仅明文展示 5 秒，随后自动恢复隐藏。</p>
        </div>

        <label className="block space-y-1">
          <span className="text-sm text-slate-700">Base URL</span>
          <input
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
            value={baseUrl}
            onChange={(e) => {
              setBaseUrl(e.target.value)
              setBaseUrlUserEdited(true)
              setFeedback(null)
            }}
            placeholder="例如 https://api.openai.com/v1"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-sm text-slate-700">Model</span>
          <input
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
            value={model}
            onChange={(e) => {
              setModel(e.target.value)
              setFeedback(null)
            }}
            placeholder="填写模型名称，例如 gpt-4o-mini"
          />
        </label>

        {feedback ? (
          <p
            className={`text-sm ${feedback.type === 'error' ? 'text-red-600' : 'text-emerald-700'}`}
            role="status"
          >
            {feedback.text}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="submit"
            className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            保存
          </button>
          <button
            type="button"
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
            onClick={handleClear}
          >
            清除配置
          </button>
        </div>
      </form>
    </div>
  )
}
