import { useRef, useState, type ChangeEvent } from 'react'
import {
  applyCareerAssetBackup,
  downloadCareerAssetBackup,
  validateCareerAssetBackup,
} from '../utils/careerAssetBackup'

export function DataCenterPage() {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null)

  const handleExport = () => {
    setMessage(null)
    try {
      downloadCareerAssetBackup()
      setMessage({ type: 'success', text: '已下载 career-asset-backup.json。' })
    } catch (e) {
      setMessage({
        type: 'error',
        text: e instanceof Error ? e.message : '导出失败，请稍后重试。',
      })
    }
  }

  const handlePickImportFile = () => {
    setMessage(null)
    fileInputRef.current?.click()
  }

  const handleImportFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setMessage(null)
    let text: string
    try {
      text = await file.text()
    } catch {
      setMessage({ type: 'error', text: '无法读取所选文件，请确认文件未被占用且为文本 JSON。' })
      return
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(text) as unknown
    } catch {
      setMessage({ type: 'error', text: 'JSON 解析失败：文件不是合法的 JSON 格式。' })
      return
    }

    const validated = validateCareerAssetBackup(parsed)
    if (validated.ok === false) {
      setMessage({
        type: 'error',
        text: `校验未通过：\n${validated.errors.join('\n')}`,
      })
      return
    }

    const ok = window.confirm(
      '导入会用文件中的内容覆盖当前浏览器里对应的本地数据；备份里未包含的键将保持原样。是否继续？',
    )
    if (!ok) return

    try {
      applyCareerAssetBackup(validated.data)
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : '写入本地存储失败。',
      })
      return
    }

    setMessage({ type: 'success', text: '导入成功，即将刷新页面。' })
    window.setTimeout(() => {
      window.location.reload()
    }, 400)
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-xl font-semibold text-slate-900">数据备份与恢复</h1>
        <p className="text-sm text-slate-600">
          导出为 JSON 备份当前本地职业资产；导入会从文件中恢复对应字段（导入前请自行保留好现有备份）。
        </p>
      </div>

      <section className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/80 p-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
            onClick={handleExport}
          >
            导出 JSON
          </button>
          <button
            type="button"
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
            onClick={handlePickImportFile}
          >
            导入 JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleImportFileChange}
          />
        </div>
        {message ? (
          <p
            className={`whitespace-pre-wrap text-sm ${message.type === 'error' ? 'text-red-600' : 'text-emerald-700'}`}
          >
            {message.text}
          </p>
        ) : null}
      </section>
    </div>
  )
}
