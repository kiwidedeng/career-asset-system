import { useEffect, useMemo, useState } from 'react'
import { LEGACY_STORAGE_KEYS, STORAGE_KEYS } from '../constants/storageKeys'
import { getStorageData, setStorageData } from '../utils/storage'

const DEFAULT_CAPABILITY_NAMES = [
  '战略规划',
  '业务策略',
  '商业化增长',
  '用户运营',
  '用户体验',
  '经营分析',
  '损益管理',
  '项目管理',
  '行业研究',
] as const

const DEFAULT_RESULT_TAG_NAMES = [
  '增长',
  '变现',
  '效率',
  '收益优化',
  '体验',
  '降本增收',
] as const

type Capability = {
  id: string
  name: string
  description: string
  useAsResumeModule: boolean
}

type CapabilityForm = Omit<Capability, 'id'>

type AtomicExperienceRef = {
  primaryCapability?: string
  secondaryCapabilities?: string[]
}

type ResultTagConfig = {
  id: string
  name: string
}

const DEFAULT_FORM: CapabilityForm = {
  name: '',
  description: '',
  useAsResumeModule: true,
}

function buildDefaultCapabilities(): Capability[] {
  return DEFAULT_CAPABILITY_NAMES.map((name) => ({
    id: crypto.randomUUID(),
    name,
    description: '',
    useAsResumeModule: true,
  }))
}

function buildDefaultResultTags(): ResultTagConfig[] {
  return DEFAULT_RESULT_TAG_NAMES.map((name) => ({
    id: crypto.randomUUID(),
    name,
  }))
}

function normalizeCapabilitiesFromUnknownArray(parsed: unknown[]): Capability[] {
  return parsed
    .map((item) => {
      if (!item || typeof item !== 'object') return null
      const record = item as Record<string, unknown>
      const name = String(record.name ?? '').trim()
      if (!name) return null
      return {
        id: String(record.id ?? crypto.randomUUID()),
        name,
        description: String(record.description ?? '').trim(),
        useAsResumeModule: Boolean(record.useAsResumeModule ?? true),
      } as Capability
    })
    .filter(Boolean) as Capability[]
}

export function CapabilitiesPage() {
  const [items, setItems] = useState<Capability[]>(() => {
    const newKey = STORAGE_KEYS.abilityConfigs
    const legacyKey = LEGACY_STORAGE_KEYS.abilityConfigs

    let raw: string | null = null
    try {
      raw = localStorage.getItem(newKey)
    } catch {
      return buildDefaultCapabilities()
    }

    if (raw === null) {
      let legacyRaw: string | null = null
      try {
        legacyRaw = localStorage.getItem(legacyKey)
      } catch {
        return buildDefaultCapabilities()
      }
      if (legacyRaw === null || legacyRaw === '') {
        return buildDefaultCapabilities()
      }
      let legacyParsed: unknown
      try {
        legacyParsed = JSON.parse(legacyRaw)
      } catch {
        return buildDefaultCapabilities()
      }
      if (!Array.isArray(legacyParsed)) {
        return buildDefaultCapabilities()
      }
      const migrated = normalizeCapabilitiesFromUnknownArray(legacyParsed)
      try {
        setStorageData(newKey, migrated)
      } catch {
        // ignore
      }
      return migrated
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return buildDefaultCapabilities()
    }
    if (!Array.isArray(parsed)) {
      return buildDefaultCapabilities()
    }
    return normalizeCapabilitiesFromUnknownArray(parsed)
  })
  const [resultTags, setResultTags] = useState<ResultTagConfig[]>(() => {
    let raw: string | null = null
    try {
      raw = localStorage.getItem(STORAGE_KEYS.resultTagConfigs)
    } catch {
      return buildDefaultResultTags()
    }
    if (raw === null) {
      return buildDefaultResultTags()
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return buildDefaultResultTags()
    }
    if (!Array.isArray(parsed)) {
      return buildDefaultResultTags()
    }
    const normalized = parsed
      .map((item) => {
        if (!item || typeof item !== 'object') return null
        const record = item as Record<string, unknown>
        const name = String(record.name ?? '').trim()
        if (!name) return null
        return {
          id: String(record.id ?? crypto.randomUUID()),
          name,
        } as ResultTagConfig
      })
      .filter(Boolean) as ResultTagConfig[]
    return normalized
  })

  const [form, setForm] = useState<CapabilityForm>(DEFAULT_FORM)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [usageMap, setUsageMap] = useState<Record<string, number>>({})

  const [isResultDrawerOpen, setIsResultDrawerOpen] = useState(false)
  const [editingResultTagId, setEditingResultTagId] = useState<string | null>(null)
  const [resultTagNameInput, setResultTagNameInput] = useState('')
  const [resultTagErrorMessage, setResultTagErrorMessage] = useState('')

  useEffect(() => {
    setStorageData(STORAGE_KEYS.abilityConfigs, items)
  }, [items])

  useEffect(() => {
    setStorageData(STORAGE_KEYS.resultTagConfigs, resultTags)
  }, [resultTags])

  useEffect(() => {
    const parsed = getStorageData<AtomicExperienceRef[]>(
      STORAGE_KEYS.atomicExperiences,
      [],
      [LEGACY_STORAGE_KEYS.atomicExperiences],
    )
    const usage: Record<string, number> = {}
    for (const record of parsed) {
      if (!record || typeof record !== 'object') continue
      const primary = (record.primaryCapability ?? '').trim()
      if (primary) usage[primary] = (usage[primary] ?? 0) + 1

      const secondary = Array.isArray(record.secondaryCapabilities)
        ? record.secondaryCapabilities
        : []
      for (const tag of secondary) {
        const normalized = String(tag ?? '').trim()
        if (normalized) usage[normalized] = (usage[normalized] ?? 0) + 1
      }
    }
    setUsageMap(usage)
  }, [items])

  const sortedItems = useMemo(
    () =>
      [...items].sort((a, b) =>
        a.name.localeCompare(b.name, 'zh-Hans-CN', { sensitivity: 'base' }),
      ),
    [items],
  )
  const sortedResultTags = useMemo(
    () =>
      [...resultTags].sort((a, b) =>
        a.name.localeCompare(b.name, 'zh-Hans-CN', { sensitivity: 'base' }),
      ),
    [resultTags],
  )

  const resetForm = () => {
    setForm(DEFAULT_FORM)
    setEditingId(null)
    setErrorMessage('')
  }

  const openCreateDrawer = () => {
    resetForm()
    setIsDrawerOpen(true)
  }

  const closeDrawer = () => {
    resetForm()
    setIsDrawerOpen(false)
  }

  const handleSave = () => {
    const normalized: CapabilityForm = {
      name: form.name.trim(),
      description: form.description.trim(),
      useAsResumeModule: form.useAsResumeModule,
    }

    if (!normalized.name) {
      setErrorMessage('能力名称不能为空')
      return
    }

    const duplicate = items.some(
      (item) =>
        item.id !== editingId &&
        item.name.localeCompare(normalized.name, 'zh-Hans-CN', { sensitivity: 'base' }) === 0,
    )
    if (duplicate) {
      setErrorMessage('能力名称不能重复')
      return
    }

    if (editingId) {
      setItems((prev) =>
        prev.map((item) => (item.id === editingId ? { ...item, ...normalized } : item)),
      )
    } else {
      setItems((prev) => [{ id: crypto.randomUUID(), ...normalized }, ...prev])
    }
    closeDrawer()
  }

  const handleEdit = (item: Capability) => {
    setEditingId(item.id)
    setForm({
      name: item.name,
      description: item.description,
      useAsResumeModule: item.useAsResumeModule,
    })
    setErrorMessage('')
    setIsDrawerOpen(true)
  }

  const handleDelete = (item: Capability) => {
    const usageCount = usageMap[item.name] ?? 0
    if (usageCount > 0) {
      const confirmed = window.confirm(
        `能力“${item.name}”已被 ${usageCount} 条原子经历使用，建议不要删除。确认继续删除吗？`,
      )
      if (!confirmed) return
    }
    setItems((prev) => prev.filter((record) => record.id !== item.id))
  }

  const resetResultTagForm = () => {
    setEditingResultTagId(null)
    setResultTagNameInput('')
    setResultTagErrorMessage('')
  }

  const openCreateResultDrawer = () => {
    resetResultTagForm()
    setIsResultDrawerOpen(true)
  }

  const closeResultDrawer = () => {
    resetResultTagForm()
    setIsResultDrawerOpen(false)
  }

  const handleSaveResultTag = () => {
    const normalizedName = resultTagNameInput.trim()
    if (!normalizedName) {
      setResultTagErrorMessage('结果标签名称不能为空')
      return
    }
    const duplicate = resultTags.some(
      (item) =>
        item.id !== editingResultTagId &&
        item.name.localeCompare(normalizedName, 'zh-Hans-CN', { sensitivity: 'base' }) === 0,
    )
    if (duplicate) {
      setResultTagErrorMessage('结果标签名称不能重复')
      return
    }

    if (editingResultTagId) {
      setResultTags((prev) =>
        prev.map((item) =>
          item.id === editingResultTagId ? { ...item, name: normalizedName } : item,
        ),
      )
    } else {
      setResultTags((prev) => [{ id: crypto.randomUUID(), name: normalizedName }, ...prev])
    }
    closeResultDrawer()
  }

  const handleEditResultTag = (item: ResultTagConfig) => {
    setEditingResultTagId(item.id)
    setResultTagNameInput(item.name)
    setResultTagErrorMessage('')
    setIsResultDrawerOpen(true)
  }

  const handleDeleteResultTag = (id: string) => {
    setResultTags((prev) => prev.filter((item) => item.id !== id))
  }

  const handleResetTagConfigPage = () => {
    if (!window.confirm('确定清空能力标签与结果标签配置吗？清空后不会自动恢复默认标签。此操作不可撤销。')) return
    setItems([])
    setResultTags([])
    resetForm()
    closeDrawer()
    resetResultTagForm()
    closeResultDrawer()
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold text-slate-900">能力及结果标签配置</h1>
        </div>
        <button
          type="button"
          onClick={handleResetTagConfigPage}
          className="shrink-0 rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-100"
        >
          重置
        </button>
      </div>

      <section className="space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-900">能力标签配置</h2>
            <p className="text-sm text-slate-600">
              管理能力标签，用于原子经历分类与简历模块生成。
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateDrawer}
            className="shrink-0 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            + 新增
          </button>
        </div>

        {sortedItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500">
            暂无能力配置数据。
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-100 text-left text-slate-700">
                <tr>
                  <th className="px-3 py-2 font-medium">能力名称</th>
                  <th className="px-3 py-2 font-medium">能力说明</th>
                  <th className="px-3 py-2 font-medium">是否作为简历模块使用</th>
                  <th className="px-3 py-2 font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedItems.map((item) => (
                  <tr key={item.id} className="bg-white">
                    <td className="px-3 py-2 align-top font-medium text-slate-900">{item.name}</td>
                    <td className="px-3 py-2 align-top text-slate-700">{item.description || '-'}</td>
                    <td className="px-3 py-2 align-top text-slate-700">
                      {item.useAsResumeModule ? '是' : '否'}
                    </td>
                    <td className="px-3 py-2 align-top">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleEdit(item)}
                          className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          编辑
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          删除
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-900">结果标签配置</h2>
            <p className="text-sm text-slate-600">
              管理结果标签，用于原子经历结果类型标记与筛选。
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateResultDrawer}
            className="shrink-0 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            + 新增
          </button>
        </div>

        {sortedResultTags.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500">
            暂无结果标签配置数据。
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-100 text-left text-slate-700">
                <tr>
                  <th className="px-3 py-2 font-medium">结果标签名称</th>
                  <th className="px-3 py-2 font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedResultTags.map((item) => (
                  <tr key={item.id} className="bg-white">
                    <td className="px-3 py-2 align-top font-medium text-slate-900">{item.name}</td>
                    <td className="px-3 py-2 align-top">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleEditResultTag(item)}
                          className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          编辑
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteResultTag(item.id)}
                          className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          删除
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {isDrawerOpen ? (
        <div className="fixed inset-0 z-50 flex">
          <button
            type="button"
            aria-label="关闭表单"
            className="h-full flex-1 bg-black/20"
            onClick={closeDrawer}
          />
          <section className="h-full w-full max-w-xl overflow-y-auto bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                {editingId ? '编辑能力' : '新增能力'}
              </h2>
              <button
                type="button"
                onClick={closeDrawer}
                className="rounded-md border border-slate-300 px-3 py-1 text-sm text-slate-700 hover:bg-slate-100"
              >
                关闭
              </button>
            </div>
            <div className="space-y-3">
              <label className="space-y-1">
                <span className="text-sm text-slate-700">能力名称 *</span>
                <input
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  value={form.name}
                  onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                  placeholder="请输入能力名称"
                />
              </label>
              <label className="space-y-1">
                <span className="text-sm text-slate-700">能力说明（可选）</span>
                <textarea
                  rows={4}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  value={form.description}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, description: event.target.value }))
                  }
                  placeholder="请输入能力说明"
                />
              </label>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.useAsResumeModule}
                  onChange={(event) =>
                    setForm((prev) => ({
                      ...prev,
                      useAsResumeModule: event.target.checked,
                    }))
                  }
                />
                是否作为简历模块使用
              </label>
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleSave}
                  className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
                >
                  保存
                </button>
                <button
                  type="button"
                  onClick={closeDrawer}
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-100"
                >
                  取消
                </button>
                {errorMessage ? <span className="text-sm text-rose-600">{errorMessage}</span> : null}
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {isResultDrawerOpen ? (
        <div className="fixed inset-0 z-50 flex">
          <button
            type="button"
            aria-label="关闭表单"
            className="h-full flex-1 bg-black/20"
            onClick={closeResultDrawer}
          />
          <section className="h-full w-full max-w-xl overflow-y-auto bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                {editingResultTagId ? '编辑结果标签' : '新增结果标签'}
              </h2>
              <button
                type="button"
                onClick={closeResultDrawer}
                className="rounded-md border border-slate-300 px-3 py-1 text-sm text-slate-700 hover:bg-slate-100"
              >
                关闭
              </button>
            </div>
            <div className="space-y-3">
              <label className="space-y-1">
                <span className="text-sm text-slate-700">结果标签名称 *</span>
                <input
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  value={resultTagNameInput}
                  onChange={(event) => setResultTagNameInput(event.target.value)}
                  placeholder="请输入结果标签名称"
                />
              </label>
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleSaveResultTag}
                  className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
                >
                  保存
                </button>
                <button
                  type="button"
                  onClick={closeResultDrawer}
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-100"
                >
                  取消
                </button>
                {resultTagErrorMessage ? (
                  <span className="text-sm text-rose-600">{resultTagErrorMessage}</span>
                ) : null}
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  )
}

