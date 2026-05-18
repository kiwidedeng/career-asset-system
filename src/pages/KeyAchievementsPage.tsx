import { useEffect, useMemo, useState } from 'react'
import { LEGACY_STORAGE_KEYS, STORAGE_KEYS } from '../constants/storageKeys'
import { getStorageData, setStorageData } from '../utils/storage'

type WorkExperienceOption = {
  id: string
  companyName: string
  isInternship: boolean
}

type KeyAchievement = {
  id: string
  companyId: string
  companyName: string
  description: string
  /** 是否在简历中展示；缺省为 true（兼容旧数据） */
  showInResume?: boolean
}

type KeyAchievementForm = {
  companyId: string
  description: string
  showInResume: boolean
}

const DEFAULT_FORM: KeyAchievementForm = {
  companyId: '',
  description: '',
  showInResume: true,
}

function normalizeKeyAchievement(item: KeyAchievement): KeyAchievement {
  return {
    ...item,
    showInResume: item.showInResume !== false,
  }
}

function getCompanyDisplayName(company: WorkExperienceOption) {
  return company.isInternship ? `${company.companyName}（实习）` : company.companyName
}

export function KeyAchievementsPage() {
  const [workCompanies, setWorkCompanies] = useState<WorkExperienceOption[]>(() =>
    getStorageData<WorkExperienceOption[]>(
      STORAGE_KEYS.workExperiences,
      [],
      [LEGACY_STORAGE_KEYS.workExperiences],
    )
      .filter((item) => item.id && item.companyName)
      .map((item) => ({
        id: item.id,
        companyName: item.companyName,
        isInternship: Boolean(item.isInternship),
      })),
  )
  const [items, setItems] = useState<KeyAchievement[]>(() =>
    getStorageData<KeyAchievement[]>(
      STORAGE_KEYS.coreAchievements,
      [],
      [LEGACY_STORAGE_KEYS.coreAchievements],
    ).map(normalizeKeyAchievement),
  )
  const [form, setForm] = useState<KeyAchievementForm>(DEFAULT_FORM)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    const companies = getStorageData<WorkExperienceOption[]>(
      STORAGE_KEYS.workExperiences,
      [],
      [LEGACY_STORAGE_KEYS.workExperiences],
    )
      .filter((item) => item.id && item.companyName)
      .map((item) => ({
        id: item.id,
        companyName: item.companyName,
        isInternship: Boolean(item.isInternship),
      }))
    setWorkCompanies(companies)
  }, [])

  useEffect(() => {
    setStorageData(STORAGE_KEYS.coreAchievements, items)
  }, [items])

  const companyMap = useMemo(
    () => new Map(workCompanies.map((company) => [company.id, company])),
    [workCompanies],
  )

  const groupedItems = useMemo(() => {
    const groups: Record<string, { companyLabel: string; records: KeyAchievement[] }> = {}

    for (const item of items) {
      const company = companyMap.get(item.companyId)
      const companyLabel = company ? getCompanyDisplayName(company) : item.companyName
      const groupKey = companyLabel || '未知公司'

      if (!groups[groupKey]) {
        groups[groupKey] = { companyLabel: groupKey, records: [] }
      }
      groups[groupKey].records.push(item)
    }

    return Object.values(groups).sort((a, b) =>
      a.companyLabel.localeCompare(b.companyLabel, 'zh-Hans-CN'),
    )
  }, [items, companyMap])

  const resetForm = () => {
    setForm(DEFAULT_FORM)
    setEditingId(null)
    setErrorMessage('')
  }

  const handleResetPageData = () => {
    if (!window.confirm('确定清空所有核心成果吗？此操作不可撤销。')) return
    setItems([])
    resetForm()
    setIsDrawerOpen(false)
  }

  const handleOpenCreate = () => {
    resetForm()
    if (workCompanies.length > 0) {
      setForm((prev) => ({ ...prev, companyId: workCompanies[0].id }))
    }
    setIsDrawerOpen(true)
  }

  const handleCloseDrawer = () => {
    resetForm()
    setIsDrawerOpen(false)
  }

  const handleSave = () => {
    if (!form.companyId) {
      setErrorMessage('请先选择所属公司')
      return
    }
    if (!form.description.trim()) {
      setErrorMessage('请填写核心成果描述')
      return
    }

    const selectedCompany = companyMap.get(form.companyId)
    const companyName = selectedCompany
      ? getCompanyDisplayName(selectedCompany)
      : '未知公司'

    if (editingId) {
      setItems((prev) =>
        prev.map((item) =>
          item.id === editingId
            ? normalizeKeyAchievement({
                ...item,
                companyId: form.companyId,
                companyName,
                description: form.description.trim(),
                showInResume: form.showInResume,
              })
            : item,
        ),
      )
    } else {
      const newItem: KeyAchievement = normalizeKeyAchievement({
        id: crypto.randomUUID(),
        companyId: form.companyId,
        companyName,
        description: form.description.trim(),
        showInResume: form.showInResume,
      })
      setItems((prev) => [newItem, ...prev])
    }

    handleCloseDrawer()
  }

  const handleEdit = (item: KeyAchievement) => {
    const n = normalizeKeyAchievement(item)
    setEditingId(item.id)
    setForm({
      companyId: n.companyId,
      description: n.description,
      showInResume: n.showInResume !== false,
    })
    setErrorMessage('')
    setIsDrawerOpen(true)
  }

  const handleDelete = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id))
    if (editingId === id) {
      handleCloseDrawer()
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold text-slate-900">核心成果</h1>
          <p className="text-sm text-slate-600">
            用于总结每家公司最重要的业务结果，可选填写，生成简历时展示在关键工作之前。
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleResetPageData}
            className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-100"
          >
            重置
          </button>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            + 新增
          </button>
        </div>
      </div>

      {workCompanies.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500">
          暂无可选公司，请先去“工作经历”页面添加公司。
        </div>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">按公司分组</h2>

        {groupedItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500">
            暂无核心成果数据。未填写的公司在简历中将不会显示“核心成果”模块。
          </div>
        ) : (
          <div className="space-y-4">
            {groupedItems.map((group) => (
              <div key={group.companyLabel} className="rounded-lg border border-slate-200 p-4">
                <div className="mb-2 text-base font-semibold text-slate-900">
                  {group.companyLabel}
                </div>
                <div className="space-y-2">
                  {group.records.map((record) => {
                    const n = normalizeKeyAchievement(record)
                    return (
                    <div
                      key={record.id}
                      className="flex items-start justify-between gap-4 rounded-md border border-slate-100 bg-slate-50 px-3 py-2"
                    >
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="text-sm text-slate-800">{n.description}</div>
                        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                          <input
                            type="checkbox"
                            className="h-3.5 w-3.5 rounded border-slate-300 text-slate-900"
                            checked={n.showInResume !== false}
                            onChange={(e) =>
                              setItems((prev) =>
                                prev.map((it) =>
                                  it.id === record.id
                                    ? normalizeKeyAchievement({ ...it, showInResume: e.target.checked })
                                    : it,
                                ),
                              )
                            }
                          />
                          展示在简历中
                        </label>
                      </div>
                      <div className="shrink-0 space-x-2">
                        <button
                          type="button"
                          onClick={() => handleEdit(record)}
                          className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          编辑
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(record.id)}
                          className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          删除
                        </button>
                      </div>
                    </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {isDrawerOpen ? (
        <div className="fixed inset-0 z-50 flex">
          <button
            type="button"
            aria-label="关闭表单"
            className="h-full flex-1 bg-black/20"
            onClick={handleCloseDrawer}
          />
          <section className="h-full w-full max-w-xl overflow-y-auto bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                {editingId ? '编辑核心成果' : '新增核心成果'}
              </h2>
              <button
                type="button"
                onClick={handleCloseDrawer}
                className="rounded-md border border-slate-300 px-3 py-1 text-sm text-slate-700 hover:bg-slate-100"
              >
                关闭
              </button>
            </div>

            <div className="space-y-3">
              <label className="space-y-1">
                <span className="text-sm text-slate-700">所属公司 *</span>
                <select
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  value={form.companyId}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, companyId: event.target.value }))
                  }
                >
                  {workCompanies.length === 0 ? (
                    <option value="">请先添加工作经历</option>
                  ) : null}
                  {workCompanies.map((company) => (
                    <option key={company.id} value={company.id}>
                      {getCompanyDisplayName(company)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-sm text-slate-700">核心成果描述 *</span>
                <textarea
                  rows={5}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  value={form.description}
                  onChange={(event) =>
                    setForm((prev) => ({ ...prev, description: event.target.value }))
                  }
                  placeholder="请输入该公司的核心成果总结"
                />
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300 text-slate-900"
                  checked={form.showInResume}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, showInResume: e.target.checked }))
                  }
                />
                展示在简历中
              </label>

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={workCompanies.length === 0}
                  className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
                >
                  保存
                </button>
                <button
                  type="button"
                  onClick={handleCloseDrawer}
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-100"
                >
                  取消
                </button>
                {errorMessage ? (
                  <span className="text-sm text-rose-600">{errorMessage}</span>
                ) : null}
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  )
}

