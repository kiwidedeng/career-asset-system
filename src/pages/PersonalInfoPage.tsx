import { useEffect, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { LEGACY_STORAGE_KEYS, STORAGE_KEYS } from '../constants/storageKeys'
import { getStorageData, setStorageData } from '../utils/storage'

type PersonalInfoForm = {
  name: string
  avatarBase64: string
  phone: string
  email: string
  intro: string
  dataSkills: string
  languageSkills: string
}

const DEFAULT_PERSONAL_INFO: PersonalInfoForm = {
  name: '张三',
  avatarBase64: '',
  phone: '13800000000',
  email: 'zhangsan@example.com',
  intro: '关注数据驱动增长与业务落地的产品/数据从业者。',
  dataSkills: 'SQL,Python,Tableau',
  languageSkills: '中文,English',
}

export function PersonalInfoPage() {
  const [form, setForm] = useState<PersonalInfoForm>(DEFAULT_PERSONAL_INFO)
  const [saveMessage, setSaveMessage] = useState('')

  useEffect(() => {
    const parsed = getStorageData<Partial<PersonalInfoForm>>(
      STORAGE_KEYS.personalInfo,
      DEFAULT_PERSONAL_INFO,
      [LEGACY_STORAGE_KEYS.personalInfo],
    )
    setForm({
      name: parsed.name ?? '',
      avatarBase64: parsed.avatarBase64 ?? '',
      phone: parsed.phone ?? '',
      email: parsed.email ?? '',
      intro: parsed.intro ?? '',
      dataSkills: parsed.dataSkills ?? '',
      languageSkills: parsed.languageSkills ?? '',
    })
  }, [])

  const updateField = (field: keyof PersonalInfoForm, value: string) => {
    setForm((prev) => ({
      ...prev,
      [field]: value,
    }))
  }

  const handleAvatarChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) {
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      const base64 = typeof reader.result === 'string' ? reader.result : ''
      updateField('avatarBase64', base64)
    }
    reader.readAsDataURL(file)
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setStorageData(STORAGE_KEYS.personalInfo, form)
    setSaveMessage('保存成功')
  }

  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      <div className="space-y-1">
        <h1 className="text-xl font-semibold text-slate-900">个人信息</h1>
        <p className="text-sm text-slate-600">
          单例配置页：系统仅保存一份个人信息，可反复编辑覆盖。
        </p>
      </div>

      <label className="block space-y-1">
        <span className="text-sm text-slate-700">姓名</span>
        <input
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
          value={form.name}
          onChange={(event) => updateField('name', event.target.value)}
          placeholder="请输入姓名"
        />
      </label>

      <label className="block space-y-1">
        <span className="text-sm text-slate-700">简历照片（图片上传，存 base64）</span>
        <input
          type="file"
          accept="image/*"
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          onChange={handleAvatarChange}
        />
      </label>
      {form.avatarBase64 ? (
        <img
          src={form.avatarBase64}
          alt="简历照片预览"
          className="h-20 w-20 rounded-md border border-slate-200 object-cover"
        />
      ) : null}

      <label className="block space-y-1">
        <span className="text-sm text-slate-700">电话</span>
        <input
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
          value={form.phone}
          onChange={(event) => updateField('phone', event.target.value)}
          placeholder="请输入电话"
        />
      </label>

      <label className="block space-y-1">
        <span className="text-sm text-slate-700">邮箱</span>
        <input
          type="email"
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
          value={form.email}
          onChange={(event) => updateField('email', event.target.value)}
          placeholder="请输入邮箱"
        />
      </label>

      <label className="block space-y-1">
        <span className="text-sm text-slate-700">个人一句话介绍</span>
        <textarea
          rows={4}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
          value={form.intro}
          onChange={(event) => updateField('intro', event.target.value)}
          placeholder="请输入一句话介绍"
        />
      </label>

      <label className="block space-y-1">
        <span className="text-sm text-slate-700">数据分析能力（逗号分隔）</span>
        <input
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
          value={form.dataSkills}
          onChange={(event) => updateField('dataSkills', event.target.value)}
          placeholder="例如：SQL,Python,Tableau"
        />
      </label>

      <label className="block space-y-1">
        <span className="text-sm text-slate-700">语言能力（逗号分隔）</span>
        <input
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
          value={form.languageSkills}
          onChange={(event) => updateField('languageSkills', event.target.value)}
          placeholder="例如：中文,English"
        />
      </label>

      <div className="flex items-center gap-3 pt-2">
        <button
          type="submit"
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          保存（Save）
        </button>
        {saveMessage ? <span className="text-sm text-slate-600">{saveMessage}</span> : null}
      </div>
    </form>
  )
}

