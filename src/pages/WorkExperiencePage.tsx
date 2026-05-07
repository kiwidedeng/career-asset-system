import { useEffect, useMemo, useState } from 'react'
import { LEGACY_STORAGE_KEYS, STORAGE_KEYS } from '../constants/storageKeys'
import { getStorageData, setStorageData } from '../utils/storage'

type DisplayStructureType = '能力结构' | '项目结构' | '简单 bullet point'

type WorkExperience = {
  id: string
  companyName: string
  isInternship: boolean
  startTime: string
  endTime: string
  department: string
  position: string
  roleSummary: string
  displayStructureType: DisplayStructureType
  isVisible: boolean
}

type WorkExperienceForm = Omit<WorkExperience, 'id'>

const DEFAULT_FORM: WorkExperienceForm = {
  companyName: '',
  isInternship: false,
  startTime: '',
  endTime: '',
  department: '',
  position: '',
  roleSummary: '',
  displayStructureType: '能力结构',
  isVisible: true,
}

function getCompanyDisplayName(item: WorkExperience) {
  return item.isInternship ? `${item.companyName}（实习）` : item.companyName
}

function getTimeDisplay(item: WorkExperience) {
  return `${item.startTime} - ${item.endTime}`
}

export function WorkExperiencePage() {
  const [items, setItems] = useState<WorkExperience[]>(() =>
    getStorageData<WorkExperience[]>(
      STORAGE_KEYS.workExperiences,
      [],
      [LEGACY_STORAGE_KEYS.workExperiences],
    ),
  )
  const [form, setForm] = useState<WorkExperienceForm>(DEFAULT_FORM)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [searchKeyword, setSearchKeyword] = useState('')
  const [saveMessage, setSaveMessage] = useState('')

  useEffect(() => {
    setStorageData(STORAGE_KEYS.workExperiences, items)
  }, [items])

  const visibleCount = useMemo(
    () => items.filter((item) => item.isVisible).length,
    [items],
  )
  const filteredItems = useMemo(() => {
    const keyword = searchKeyword.trim().toLowerCase()
    if (!keyword) {
      return items
    }
    return items.filter((item) =>
      item.companyName.toLowerCase().includes(keyword),
    )
  }, [items, searchKeyword])

  const updateField = <K extends keyof WorkExperienceForm>(
    key: K,
    value: WorkExperienceForm[K],
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const resetForm = () => {
    setForm(DEFAULT_FORM)
    setEditingId(null)
    setSaveMessage('')
  }

  const handleSave = () => {
    if (
      !form.companyName.trim() ||
      !form.startTime.trim() ||
      !form.endTime.trim() ||
      !form.position.trim()
    ) {
      setSaveMessage('请先填写必填项：公司名称、开始时间、结束时间、职位')
      return
    }

    const normalized: WorkExperienceForm = {
      companyName: form.companyName.trim(),
      isInternship: form.isInternship,
      startTime: form.startTime.trim(),
      endTime: form.endTime.trim(),
      department: form.department.trim(),
      position: form.position.trim(),
      roleSummary: form.roleSummary.trim(),
      displayStructureType: form.displayStructureType,
      isVisible: form.isVisible,
    }

    if (editingId) {
      setItems((prev) =>
        prev.map((item) => (item.id === editingId ? { ...item, ...normalized } : item)),
      )
    } else {
      const newItem: WorkExperience = {
        id: crypto.randomUUID(),
        ...normalized,
      }
      setItems((prev) => [newItem, ...prev])
    }

    resetForm()
    setIsDrawerOpen(false)
  }

  const handleEdit = (item: WorkExperience) => {
    setEditingId(item.id)
    setForm({
      companyName: item.companyName,
      isInternship: item.isInternship,
      startTime: item.startTime,
      endTime: item.endTime,
      department: item.department,
      position: item.position,
      roleSummary: item.roleSummary,
      displayStructureType: item.displayStructureType,
      isVisible: item.isVisible,
    })
    setIsDrawerOpen(true)
    setSaveMessage('')
  }

  const handleDelete = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id))
    if (editingId === id) {
      resetForm()
    }
  }

  const handleOpenCreate = () => {
    resetForm()
    setIsDrawerOpen(true)
  }

  const handleCloseDrawer = () => {
    resetForm()
    setIsDrawerOpen(false)
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold text-slate-900">工作经历</h1>
          <p className="text-sm text-slate-600">
            管理每段工作的基本信息，是所有原子经历的容器。当前共 {items.length} 条，其中展示中{' '}
            {visibleCount} 条。
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenCreate}
          className="shrink-0 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          + 新增
        </button>
      </div>

      <section className="space-y-3">
        <input
          className="w-full max-w-sm rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
          value={searchKeyword}
          onChange={(event) => setSearchKeyword(event.target.value)}
          placeholder="搜索公司名称"
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">工作经历列表</h2>

        {filteredItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500">
            {items.length === 0 ? '暂无工作经历，请点击右上角“+ 新增”。' : '未匹配到公司名称。'}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-100 text-left text-slate-700">
                <tr>
                  <th className="px-3 py-2 font-medium">公司</th>
                  <th className="px-3 py-2 font-medium">部门 / 职位</th>
                  <th className="px-3 py-2 font-medium">时间</th>
                  <th className="px-3 py-2 font-medium">展示结构类型</th>
                  <th className="px-3 py-2 font-medium">状态</th>
                  <th className="px-3 py-2 font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((item) => (
                  <tr key={item.id} className="bg-white">
                    <td className="px-3 py-2 align-top">
                      <div className="font-medium text-slate-900">{getCompanyDisplayName(item)}</div>
                    </td>
                    <td className="px-3 py-2 align-top text-slate-700">
                      {item.department ? (
                        <div>
                          <div>{item.department}</div>
                          <div className="text-slate-500">{item.position}</div>
                        </div>
                      ) : (
                        <div>{item.position}</div>
                      )}
                    </td>
                    <td className="px-3 py-2 align-top text-slate-700">{getTimeDisplay(item)}</td>
                    <td className="px-3 py-2 align-top text-slate-700">
                      {item.displayStructureType}
                    </td>
                    <td className="px-3 py-2 align-top text-slate-700">
                      {item.isVisible ? '展示' : '隐藏'}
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
                          onClick={() => handleDelete(item.id)}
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
            onClick={handleCloseDrawer}
          />
          <section className="h-full w-full max-w-xl overflow-y-auto bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                {editingId ? '编辑工作经历' : '新增工作经历'}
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
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-sm text-slate-700">公司名称 *</span>
                  <input
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                    value={form.companyName}
                    onChange={(event) => updateField('companyName', event.target.value)}
                    placeholder="请输入公司名称"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-sm text-slate-700">职位 *</span>
                  <input
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                    value={form.position}
                    onChange={(event) => updateField('position', event.target.value)}
                    placeholder="请输入职位"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-sm text-slate-700">开始时间 *</span>
                  <input
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                    value={form.startTime}
                    onChange={(event) => updateField('startTime', event.target.value)}
                    placeholder="例如：2023-07"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-sm text-slate-700">结束时间 *</span>
                  <input
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                    value={form.endTime}
                    onChange={(event) => updateField('endTime', event.target.value)}
                    placeholder="例如：至今 / 2025-03"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-sm text-slate-700">部门（可选）</span>
                  <input
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                    value={form.department}
                    onChange={(event) => updateField('department', event.target.value)}
                    placeholder="请输入部门"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-sm text-slate-700">展示结构类型 *</span>
                  <select
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                    value={form.displayStructureType}
                    onChange={(event) =>
                      updateField(
                        'displayStructureType',
                        event.target.value as DisplayStructureType,
                      )
                    }
                  >
                    <option value="能力结构">能力结构</option>
                    <option value="项目结构">项目结构</option>
                    <option value="简单 bullet point">简单 bullet point</option>
                  </select>
                </label>
              </div>

              <label className="space-y-1">
                <span className="text-sm text-slate-700">岗位一句话说明（可选）</span>
                <textarea
                  rows={3}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  value={form.roleSummary}
                  onChange={(event) => updateField('roleSummary', event.target.value)}
                  placeholder="可选：用于补充岗位定位"
                />
              </label>

              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.isInternship}
                    onChange={(event) => updateField('isInternship', event.target.checked)}
                  />
                  是否为实习
                </label>

                <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.isVisible}
                    onChange={(event) => updateField('isVisible', event.target.checked)}
                  />
                  是否展示
                </label>
              </div>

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
                  onClick={handleCloseDrawer}
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-100"
                >
                  取消
                </button>
                {saveMessage ? (
                  <span className="text-sm text-rose-600">{saveMessage}</span>
                ) : null}
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  )
}

