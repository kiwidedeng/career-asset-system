import { useEffect, useState } from 'react'
import { STORAGE_KEYS } from '../constants/storageKeys'
import { getStorageData, setStorageData } from '../utils/storage'

type EducationExperience = {
  id: string
  schoolName: string
  degree: string
  major: string
  startTime: string
  endTime: string
  note: string
}

type EducationExperienceForm = Omit<EducationExperience, 'id'>

const DEFAULT_FORM: EducationExperienceForm = {
  schoolName: '',
  degree: '',
  major: '',
  startTime: '',
  endTime: '',
  note: '',
}

function getTimeDisplay(item: EducationExperience) {
  return `${item.startTime} - ${item.endTime}`
}

export function EducationExperiencesPage() {
  const [items, setItems] = useState<EducationExperience[]>(() =>
    getStorageData<EducationExperience[]>(STORAGE_KEYS.educationExperiences, []),
  )
  const [form, setForm] = useState<EducationExperienceForm>(DEFAULT_FORM)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [formError, setFormError] = useState('')

  useEffect(() => {
    setStorageData(STORAGE_KEYS.educationExperiences, items)
  }, [items])

  const updateField = <K extends keyof EducationExperienceForm>(
    key: K,
    value: EducationExperienceForm[K],
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const resetForm = () => {
    setForm(DEFAULT_FORM)
    setEditingId(null)
    setFormError('')
  }

  const openCreateDrawer = () => {
    resetForm()
    setIsDrawerOpen(true)
  }

  const handleResetPageData = () => {
    if (!window.confirm('确定清空所有教育经历吗？此操作不可撤销。')) return
    setItems([])
    resetForm()
    setIsDrawerOpen(false)
  }

  const closeDrawer = () => {
    resetForm()
    setIsDrawerOpen(false)
  }

  const handleSave = () => {
    const normalized: EducationExperienceForm = {
      schoolName: form.schoolName.trim(),
      degree: form.degree.trim(),
      major: form.major.trim(),
      startTime: form.startTime.trim(),
      endTime: form.endTime.trim(),
      note: form.note.trim(),
    }

    if (
      !normalized.schoolName ||
      !normalized.degree ||
      !normalized.major ||
      !normalized.startTime ||
      !normalized.endTime
    ) {
      setFormError('请填写必填项：学校名称、学历、专业、开始时间、结束时间')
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

  const handleEdit = (item: EducationExperience) => {
    setEditingId(item.id)
    setForm({
      schoolName: item.schoolName,
      degree: item.degree,
      major: item.major,
      startTime: item.startTime,
      endTime: item.endTime,
      note: item.note,
    })
    setFormError('')
    setIsDrawerOpen(true)
  }

  const handleDelete = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id))
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold text-slate-900">教育经历</h1>
          <p className="text-sm text-slate-600">管理简历中的教育背景信息。</p>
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
            onClick={openCreateDrawer}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            + 新增
          </button>
        </div>
      </div>

      <section>
        {items.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500">
            暂无教育经历，请点击右上角“+ 新增”。
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-100 text-left text-slate-700">
                <tr>
                  <th className="px-3 py-2 font-medium">学校名称</th>
                  <th className="px-3 py-2 font-medium">学历</th>
                  <th className="px-3 py-2 font-medium">专业</th>
                  <th className="px-3 py-2 font-medium">时间</th>
                  <th className="px-3 py-2 font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr key={item.id} className="bg-white">
                    <td className="px-3 py-2 align-top font-medium text-slate-900">
                      {item.schoolName}
                    </td>
                    <td className="px-3 py-2 align-top text-slate-700">{item.degree}</td>
                    <td className="px-3 py-2 align-top text-slate-700">{item.major}</td>
                    <td className="px-3 py-2 align-top text-slate-700">{getTimeDisplay(item)}</td>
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
            onClick={closeDrawer}
          />
          <section className="h-full w-full max-w-xl overflow-y-auto bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                {editingId ? '编辑教育经历' : '新增教育经历'}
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
                <span className="text-sm text-slate-700">学校名称 *</span>
                <input
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  value={form.schoolName}
                  onChange={(event) => updateField('schoolName', event.target.value)}
                  placeholder="请输入学校名称"
                />
              </label>

              <label className="space-y-1">
                <span className="text-sm text-slate-700">学历 *</span>
                <input
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  value={form.degree}
                  onChange={(event) => updateField('degree', event.target.value)}
                  placeholder="例如：本科 / 硕士"
                />
              </label>

              <label className="space-y-1">
                <span className="text-sm text-slate-700">专业 *</span>
                <input
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  value={form.major}
                  onChange={(event) => updateField('major', event.target.value)}
                  placeholder="请输入专业"
                />
              </label>

              <label className="space-y-1">
                <span className="text-sm text-slate-700">开始时间 *</span>
                <input
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  value={form.startTime}
                  onChange={(event) => updateField('startTime', event.target.value)}
                  placeholder="例如：2018"
                />
              </label>

              <label className="space-y-1">
                <span className="text-sm text-slate-700">结束时间 *</span>
                <input
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  value={form.endTime}
                  onChange={(event) => updateField('endTime', event.target.value)}
                  placeholder="例如：2022 / 至今"
                />
              </label>

              <label className="space-y-1">
                <span className="text-sm text-slate-700">备注（可选）</span>
                <textarea
                  rows={4}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  value={form.note}
                  onChange={(event) => updateField('note', event.target.value)}
                  placeholder="例如：GPA 3.8/4.0，连续三年获得奖学金"
                />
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
                {formError ? <span className="text-sm text-rose-600">{formError}</span> : null}
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  )
}

