import { useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { LEGACY_STORAGE_KEYS, STORAGE_KEYS } from '../constants/storageKeys'
import {
  EMPTY_PERSONAL_INFO,
  normalizePersonalInfoFromStorage,
  type StoredPersonalInfo,
} from '../utils/personalInfoStorage'
import { setStorageData } from '../utils/storage'

type PersonalInfoForm = StoredPersonalInfo

const DEFAULT_PERSONAL_INFO: PersonalInfoForm = {
  name: '张三',
  avatarBase64: '',
  phone: '13800000000',
  email: 'zhangsan@example.com',
  intro: '关注数据驱动增长与业务落地的产品/数据从业者。',
  toolSkills: 'Figma,Notion',
  languageSkills: '中文,English',
  professionalCerts: '',
}

function loadInitialPersonalForm(): PersonalInfoForm {
  const primary = window.localStorage.getItem(STORAGE_KEYS.personalInfo)
  if (!primary) {
    const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEYS.personalInfo)
    if (legacyRaw) {
      try {
        const n = normalizePersonalInfoFromStorage(JSON.parse(legacyRaw) as Record<string, unknown>)
        setStorageData(STORAGE_KEYS.personalInfo, n)
        return n
      } catch {
        return { ...EMPTY_PERSONAL_INFO }
      }
    }
    return DEFAULT_PERSONAL_INFO
  }
  try {
    return normalizePersonalInfoFromStorage(JSON.parse(primary) as Record<string, unknown>)
  } catch {
    return { ...EMPTY_PERSONAL_INFO }
  }
}

export function PersonalInfoPage() {
  const [form, setForm] = useState<PersonalInfoForm>(loadInitialPersonalForm)
  const [saveMessage, setSaveMessage] = useState('')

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

  const handleReset = () => {
    if (
      !window.confirm(
        '确定要清空当前个人信息吗？此操作不可撤销，且仅影响个人信息，不会影响工作经历等其它数据。',
      )
    ) {
      return
    }
    setForm({ ...EMPTY_PERSONAL_INFO })
    setStorageData(STORAGE_KEYS.personalInfo, { ...EMPTY_PERSONAL_INFO })
    setSaveMessage('已重置并保存')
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
        <span className="text-sm text-slate-700">工具技能（逗号分隔）</span>
        <input
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
          value={form.toolSkills}
          onChange={(event) => updateField('toolSkills', event.target.value)}
          placeholder="例如：Figma,SQL,Python"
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

      <label className="block space-y-1">
        <span className="text-sm text-slate-700">专业认证（逗号分隔）</span>
        <input
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
          value={form.professionalCerts}
          onChange={(event) => updateField('professionalCerts', event.target.value)}
          placeholder="例如：PMP,AWS SAA"
        />
      </label>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button
          type="submit"
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          保存（Save）
        </button>
        <button
          type="button"
          onClick={handleReset}
          className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
        >
          重置
        </button>
        {saveMessage ? <span className="text-sm text-slate-600">{saveMessage}</span> : null}
      </div>
    </form>
  )
}

