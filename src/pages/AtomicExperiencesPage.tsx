import { useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import { LEGACY_STORAGE_KEYS, STORAGE_KEYS } from '../constants/storageKeys'
import { getStorageData, setStorageData } from '../utils/storage'

type ResultTag = string
type ResultTagConfig = {
  id: string
  name: string
}

type CompanyOption = {
  id: string
  companyName: string
  isInternship: boolean
}

type AtomicExperience = {
  id: string
  name: string
  companyId: string
  companyName: string
  projectName: string
  projectRole?: string
  projectStartDate?: string
  projectEndDate?: string
  primaryCapability: string
  secondaryCapabilities: string[]
  resultTag: ResultTag
  statement: string
}

type AtomicExperienceForm = Omit<AtomicExperience, 'id' | 'companyName'> & {
  projectRole: string
  projectStartDate: string
  projectEndDate: string
}

type ImportPreviewRow = {
  rowNumber: number
  data: AtomicExperienceForm
  errors: string[]
}

const DEFAULT_FORM: AtomicExperienceForm = {
  name: '',
  companyId: '',
  projectName: '',
  projectRole: '',
  projectStartDate: '',
  projectEndDate: '',
  primaryCapability: '',
  secondaryCapabilities: [],
  resultTag: '增长',
  statement: '',
}

function getCompanyDisplayName(company: CompanyOption) {
  return company.isInternship ? `${company.companyName}（实习）` : company.companyName
}

function normalizeTagList(raw: string) {
  return raw
    .split(/[，,]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function buildAtomicUniqueKey(name: string, statement: string) {
  return `${name.trim().toLowerCase()}__${statement.trim().toLowerCase()}`
}

function parseCapabilityNames(raw: unknown): string[] {
  if (!raw) return []

  if (Array.isArray(raw)) {
    return raw
      .map((item) => {
        if (typeof item === 'string') return item.trim()
        if (item && typeof item === 'object') {
          const record = item as Record<string, unknown>
          const value = record.name ?? record.label ?? record.title ?? record.value
          return typeof value === 'string' ? value.trim() : ''
        }
        return ''
      })
      .filter(Boolean)
  }

  if (raw && typeof raw === 'object') {
    const record = raw as Record<string, unknown>
    return [
      ...parseCapabilityNames(record.primaryTags),
      ...parseCapabilityNames(record.secondaryTags),
      ...parseCapabilityNames(record.items),
      ...parseCapabilityNames(record.capabilities),
      ...parseCapabilityNames(record.tags),
    ]
  }

  return []
}

export function AtomicExperiencesPage() {
  const [items, setItems] = useState<AtomicExperience[]>(() =>
    getStorageData<AtomicExperience[]>(
      STORAGE_KEYS.atomicExperiences,
      [],
      [LEGACY_STORAGE_KEYS.atomicExperiences],
    ),
  )
  const [companies, setCompanies] = useState<CompanyOption[]>(() =>
    getStorageData<CompanyOption[]>(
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
  const [capabilityOptions, setCapabilityOptions] = useState<string[]>(() => {
    const parsed = getStorageData<unknown>(
      STORAGE_KEYS.abilityConfigs,
      [],
      [LEGACY_STORAGE_KEYS.abilityConfigs],
    )
    return [...new Set(parseCapabilityNames(parsed))]
  })
  const [resultTagOptions, setResultTagOptions] = useState<string[]>(() =>
    getStorageData<ResultTagConfig[]>(STORAGE_KEYS.resultTagConfigs, []).map(
      (item) => item.name,
    ),
  )

  const [searchKeyword, setSearchKeyword] = useState('')
  const [companyFilter, setCompanyFilter] = useState('')
  const [primaryCapabilityFilter, setPrimaryCapabilityFilter] = useState('')
  const [resultTagFilter, setResultTagFilter] = useState('')

  const [isFormDrawerOpen, setIsFormDrawerOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<AtomicExperienceForm>(DEFAULT_FORM)
  const [formError, setFormError] = useState('')

  const [isImportDrawerOpen, setIsImportDrawerOpen] = useState(false)
  const [importRows, setImportRows] = useState<ImportPreviewRow[]>([])
  const [importFileName, setImportFileName] = useState('')
  const [importError, setImportError] = useState('')

  useEffect(() => {
    setStorageData(STORAGE_KEYS.atomicExperiences, items)
  }, [items])

  useEffect(() => {
    const normalized = getStorageData<CompanyOption[]>(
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
    setCompanies(normalized)
  }, [])

  useEffect(() => {
    const parsed = getStorageData<unknown>(
      STORAGE_KEYS.abilityConfigs,
      [],
      [LEGACY_STORAGE_KEYS.abilityConfigs],
    )
    const names = [...new Set(parseCapabilityNames(parsed))]
    setCapabilityOptions(names)
  }, [])

  useEffect(() => {
    const parsed = getStorageData<ResultTagConfig[]>(STORAGE_KEYS.resultTagConfigs, [])
    const names = parsed.map((item) => item.name.trim()).filter(Boolean)
    setResultTagOptions(names)
  }, [])

  const companyMap = useMemo(
    () => new Map(companies.map((company) => [company.id, company])),
    [companies],
  )

  const filteredItems = useMemo(() => {
    const keyword = searchKeyword.trim().toLowerCase()
    return items.filter((item) => {
      const companyPass = companyFilter ? item.companyId === companyFilter : true
      const primaryPass = primaryCapabilityFilter
        ? item.primaryCapability === primaryCapabilityFilter
        : true
      const resultPass = resultTagFilter ? item.resultTag === resultTagFilter : true
      const keywordPass = keyword
        ? item.name.toLowerCase().includes(keyword) ||
          item.statement.toLowerCase().includes(keyword)
        : true
      return companyPass && primaryPass && resultPass && keywordPass
    })
  }, [items, searchKeyword, companyFilter, primaryCapabilityFilter, resultTagFilter])

  const canImport = importRows.length > 0 && importRows.every((row) => row.errors.length === 0)

  const updateFormField = <K extends keyof AtomicExperienceForm>(
    key: K,
    value: AtomicExperienceForm[K],
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const toggleSecondaryCapability = (tag: string) => {
    setForm((prev) => {
      const exists = prev.secondaryCapabilities.includes(tag)
      const next = exists
        ? prev.secondaryCapabilities.filter((item) => item !== tag)
        : [...prev.secondaryCapabilities, tag]
      return { ...prev, secondaryCapabilities: next }
    })
  }

  const resetForm = () => {
    setEditingId(null)
    setForm(DEFAULT_FORM)
    setFormError('')
  }

  const openCreateDrawer = () => {
    resetForm()
    if (companies.length > 0) {
      updateFormField('companyId', companies[0].id)
    }
    if (capabilityOptions.length > 0) {
      updateFormField('primaryCapability', capabilityOptions[0])
    }
    if (resultTagOptions.length > 0) {
      updateFormField('resultTag', resultTagOptions[0])
    }
    setIsFormDrawerOpen(true)
  }

  const closeFormDrawer = () => {
    resetForm()
    setIsFormDrawerOpen(false)
  }

  const validateForm = (candidate: AtomicExperienceForm) => {
    if (!candidate.name.trim()) return '请填写原子经历名称'
    if (!candidate.companyId) return '请选择所属公司'
    if (!candidate.primaryCapability.trim()) return '请选择能力主标签'
    if (!candidate.resultTag) return '请选择结果标签'
    if (!resultTagOptions.includes(candidate.resultTag)) return '结果标签不存在，请先配置结果标签'
    if (!candidate.statement.trim()) return '请填写原子经历一句话表达'
    if (candidate.secondaryCapabilities.includes(candidate.primaryCapability)) {
      return '能力辅标签不能包含能力主标签'
    }
    return ''
  }

  const handleSave = () => {
    const normalized: AtomicExperienceForm = {
      name: form.name.trim(),
      companyId: form.companyId,
      projectName: form.projectName.trim(),
      projectRole: form.projectRole.trim(),
      projectStartDate: form.projectStartDate.trim(),
      projectEndDate: form.projectEndDate.trim(),
      primaryCapability: form.primaryCapability.trim(),
      secondaryCapabilities: [...new Set(form.secondaryCapabilities.map((tag) => tag.trim()))]
        .filter(Boolean),
      resultTag: form.resultTag,
      statement: form.statement.trim(),
    }

    const validationMessage = validateForm(normalized)
    if (validationMessage) {
      setFormError(validationMessage)
      return
    }

    const selectedCompany = companyMap.get(normalized.companyId)
    const companyName = selectedCompany
      ? getCompanyDisplayName(selectedCompany)
      : '未知公司'

    const projectExtras =
      normalized.projectName
        ? {
            projectRole: normalized.projectRole || undefined,
            projectStartDate: normalized.projectStartDate || undefined,
            projectEndDate: normalized.projectEndDate || undefined,
          }
        : {
            projectRole: undefined,
            projectStartDate: undefined,
            projectEndDate: undefined,
          }

    if (editingId) {
      setItems((prev) =>
        prev.map((item) =>
          item.id === editingId ? { ...item, ...normalized, ...projectExtras, companyName } : item,
        ),
      )
    } else {
      const newItem: AtomicExperience = {
        id: crypto.randomUUID(),
        ...normalized,
        ...projectExtras,
        companyName,
      }
      setItems((prev) => [newItem, ...prev])
    }
    closeFormDrawer()
  }

  const handleEdit = (item: AtomicExperience) => {
    setEditingId(item.id)
    setForm({
      name: item.name,
      companyId: item.companyId,
      projectName: item.projectName,
      projectRole: item.projectRole ?? '',
      projectStartDate: item.projectStartDate ?? '',
      projectEndDate: item.projectEndDate ?? '',
      primaryCapability: item.primaryCapability,
      secondaryCapabilities: item.secondaryCapabilities,
      resultTag: item.resultTag,
      statement: item.statement,
    })
    setFormError('')
    setIsFormDrawerOpen(true)
  }

  const handleDelete = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id))
  }

  const openImportDrawer = () => {
    setImportRows([])
    setImportFileName('')
    setImportError('')
    setIsImportDrawerOpen(true)
  }

  const closeImportDrawer = () => {
    setImportRows([])
    setImportFileName('')
    setImportError('')
    setIsImportDrawerOpen(false)
  }

  const validateImportRow = (data: AtomicExperienceForm) => {
    const errors: string[] = []
    if (!data.name.trim()) errors.push('缺少原子经历名称')
    if (!data.companyId) errors.push('所属公司不存在')
    if (!data.primaryCapability.trim()) errors.push('缺少能力主标签')
    if (data.primaryCapability && !capabilityOptions.includes(data.primaryCapability)) {
      errors.push('能力主标签不存在')
    }
    const invalidSecondary = data.secondaryCapabilities.filter(
      (tag) => !capabilityOptions.includes(tag),
    )
    if (invalidSecondary.length > 0) errors.push(`能力辅标签不存在：${invalidSecondary.join('、')}`)
    if (data.secondaryCapabilities.includes(data.primaryCapability)) {
      errors.push('能力辅标签不能包含能力主标签')
    }
    if (!resultTagOptions.includes(data.resultTag)) errors.push('结果标签不合法')
    if (!data.statement.trim()) errors.push('缺少原子经历一句话表达')
    return errors
  }

  const handleImportFileChange = async (file: File | null) => {
    if (!file) return
    const lowerName = file.name.toLowerCase()
    if (lowerName.endsWith('.numbers')) {
      setImportRows([])
      setImportFileName(file.name)
      setImportError('当前文件为 Numbers 格式，请在 Numbers 中导出为 Excel（.xlsx）后再上传')
      return
    }
    if (!lowerName.endsWith('.xlsx') && !lowerName.endsWith('.xls')) {
      setImportRows([])
      setImportFileName(file.name)
      setImportError('仅支持 Excel 文件（.xlsx/.xls）')
      return
    }

    setImportFileName(file.name)
    setImportError('')
    try {
      const buffer = await file.arrayBuffer()
      const workbook = XLSX.read(buffer, { type: 'array' })
      const firstSheetName = workbook.SheetNames[0]
      if (!firstSheetName) {
        setImportRows([])
        setImportError('未读取到工作表')
        return
      }

      const sheet = workbook.Sheets[firstSheetName]
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: '',
      })

      const nextRows: ImportPreviewRow[] = rows.map((row, index) => {
        const companyName = String(row['所属公司'] ?? '').trim()
        const matchedCompany = companies.find(
          (company) => getCompanyDisplayName(company) === companyName || company.companyName === companyName,
        )
        const primaryCapability = String(row['能力主标签'] ?? '').trim()
        const secondaryCapabilities = normalizeTagList(String(row['能力辅标签'] ?? ''))
        const resultTag = String(row['结果标签'] ?? '').trim() as ResultTag

        const data: AtomicExperienceForm = {
          name: String(row['原子经历名称'] ?? '').trim(),
          companyId: matchedCompany?.id ?? '',
          projectName: String(row['项目名称'] ?? '').trim(),
          projectRole: String(row['项目角色'] ?? '').trim(),
          projectStartDate: String(row['项目开始'] ?? '').trim(),
          projectEndDate: String(row['项目结束'] ?? '').trim(),
          primaryCapability,
          secondaryCapabilities,
          resultTag,
          statement: String(row['原子经历一句话表达'] ?? '').trim(),
        }
        return {
          rowNumber: index + 2,
          data,
          errors: validateImportRow(data),
        }
      })

      if (nextRows.length === 0) {
        setImportError('Excel 中没有可导入的数据行')
      }
      setImportRows(nextRows)
    } catch {
      setImportRows([])
      setImportError('Excel 解析失败，请检查文件格式')
    }
  }

  const handleConfirmImport = () => {
    if (!canImport) return
    const newItems: AtomicExperience[] = importRows.map((row) => {
      const company = companyMap.get(row.data.companyId)
      return {
        id: crypto.randomUUID(),
        ...row.data,
        companyName: company ? getCompanyDisplayName(company) : '未知公司',
      }
    })
    // 默认策略：导入时按「原子经历名称 + 一句话表达」去重，并用新数据覆盖旧数据
    setItems((prev) => {
      const importedByKey = new Map<string, AtomicExperience>()
      newItems.forEach((item) => {
        importedByKey.set(buildAtomicUniqueKey(item.name, item.statement), item)
      })
      const keptPrev = prev.filter(
        (item) => !importedByKey.has(buildAtomicUniqueKey(item.name, item.statement)),
      )
      return [...Array.from(importedByKey.values()), ...keptPrev]
    })
    closeImportDrawer()
  }

  const handleDownloadTemplate = () => {
    const templateRows = [
      {
        原子经历名称: '搭建用户分层运营策略并落地实验',
        所属公司: '示例科技有限公司',
        能力主标签: '用户运营',
        能力辅标签: '数据分析,项目管理',
        项目名称: '会员增长项目',
        结果标签: resultTagOptions[0] ?? '增长',
        原子经历一句话表达:
          '基于用户生命周期建立分层运营策略，推动会员转化率提升 18%，并形成可复用的增长实验机制。',
      },
    ]

    const worksheet = XLSX.utils.json_to_sheet(templateRows, {
      header: [
        '原子经历名称',
        '所属公司',
        '能力主标签',
        '能力辅标签',
        '项目名称',
        '结果标签',
        '原子经历一句话表达',
      ],
      skipHeader: false,
    })
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, '原子经历模板')
    XLSX.writeFile(workbook, '原子经历导入模板.xlsx')
  }

  const handleResetAtomicExperiencesData = () => {
    if (!window.confirm('确定清空所有原子经历吗？此操作不可撤销。')) return
    setItems([])
    setEditingId(null)
    setForm(DEFAULT_FORM)
    setIsFormDrawerOpen(false)
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold text-slate-900">原子经历</h1>
          <p className="text-sm text-slate-600">
            管理可复用的简历 bullet point，是简历生成器的核心素材库。
          </p>
          <p className="text-xs text-slate-500">
            通过「简历智能导入」写入的原子经历，可在本页继续补充能力主标签与能力辅标签。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-100"
          >
            下载模板
          </button>
          <button
            type="button"
            onClick={openImportDrawer}
            className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-100"
          >
            Excel 导入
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

      {companies.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 p-3 text-sm text-slate-500">
          未检测到工作经历数据，所属公司下拉将为空。请先去“工作经历”页面添加公司。
        </div>
      ) : null}
      {capabilityOptions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 p-3 text-sm text-slate-500">
          未检测到能力配置数据，能力标签下拉将为空。请先去“能力及结果标签配置”页面添加能力标签。
        </div>
      ) : null}
      {resultTagOptions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 p-3 text-sm text-slate-500">
          未检测到结果标签数据，请先去“能力及结果标签配置”页面配置结果标签。
        </div>
      ) : null}

      <section className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <input
          className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500 md:col-span-2"
          value={searchKeyword}
          onChange={(event) => setSearchKeyword(event.target.value)}
          placeholder="搜索原子经历名称 / 一句话表达"
        />
        <select
          className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
          value={companyFilter}
          onChange={(event) => setCompanyFilter(event.target.value)}
        >
          <option value="">全部公司</option>
          {companies.map((company) => (
            <option key={company.id} value={company.id}>
              {getCompanyDisplayName(company)}
            </option>
          ))}
        </select>
        <select
          className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
          value={primaryCapabilityFilter}
          onChange={(event) => setPrimaryCapabilityFilter(event.target.value)}
        >
          <option value="">全部能力主标签</option>
          {capabilityOptions.map((tag) => (
            <option key={tag} value={tag}>
              {tag}
            </option>
          ))}
        </select>
        <select
          className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
          value={resultTagFilter}
          onChange={(event) => setResultTagFilter(event.target.value)}
        >
          <option value="">全部结果标签</option>
          {resultTagOptions.map((tag) => (
            <option key={tag} value={tag}>
              {tag}
            </option>
          ))}
        </select>
      </section>

      <section>
        {filteredItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500">
            暂无原子经历数据或未匹配到筛选条件。
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-100 text-left text-slate-700">
                <tr>
                  <th className="px-3 py-2 font-medium">原子经历名称</th>
                  <th className="px-3 py-2 font-medium">所属公司</th>
                  <th className="px-3 py-2 font-medium">能力主标签</th>
                  <th className="px-3 py-2 font-medium">结果标签</th>
                  <th className="px-3 py-2 font-medium">原子经历一句话表达</th>
                  <th className="px-3 py-2 font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((item) => (
                  <tr key={item.id} className="bg-white">
                    <td className="px-3 py-2 align-top">
                      <div className="font-medium text-slate-900">{item.name}</div>
                      {item.projectName ? (
                        <span
                          className="mt-1 inline-block rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-500"
                          title="该条来自项目经历，完整项目名称请在编辑中查看"
                        >
                          项目制
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 align-top text-slate-700">{item.companyName}</td>
                    <td className="px-3 py-2 align-top text-slate-700">{item.primaryCapability}</td>
                    <td className="px-3 py-2 align-top text-slate-700">{item.resultTag}</td>
                    <td className="px-3 py-2 align-top text-slate-700">{item.statement}</td>
                    <td className="px-3 py-2 align-top">
                      <div className="inline-flex flex-col gap-1">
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

      <section className="border-t border-slate-200 pt-6">
        <button
          type="button"
          onClick={handleResetAtomicExperiencesData}
          className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700 hover:bg-slate-100"
        >
          重置原子经历
        </button>
      </section>

      {isFormDrawerOpen ? (
        <div className="fixed inset-0 z-50 flex">
          <button
            type="button"
            aria-label="关闭表单"
            className="h-full flex-1 bg-black/20"
            onClick={closeFormDrawer}
          />
          <section className="h-full w-full max-w-xl overflow-y-auto bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                {editingId ? '编辑原子经历' : '新增原子经历'}
              </h2>
              <button
                type="button"
                onClick={closeFormDrawer}
                className="rounded-md border border-slate-300 px-3 py-1 text-sm text-slate-700 hover:bg-slate-100"
              >
                关闭
              </button>
            </div>

            <div className="space-y-3">
              <label className="space-y-1">
                <span className="text-sm text-slate-700">原子经历名称 *</span>
                <input
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  value={form.name}
                  onChange={(event) => updateFormField('name', event.target.value)}
                  placeholder="请输入原子经历名称"
                />
              </label>

              <label className="space-y-1">
                <span className="text-sm text-slate-700">所属公司 *</span>
                <select
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  value={form.companyId}
                  onChange={(event) => updateFormField('companyId', event.target.value)}
                >
                  <option value="">请选择所属公司</option>
                  {companies.map((company) => (
                    <option key={company.id} value={company.id}>
                      {getCompanyDisplayName(company)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-sm text-slate-700">项目名称（可选）</span>
                <input
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  value={form.projectName}
                  onChange={(event) => updateFormField('projectName', event.target.value)}
                  placeholder="非项目制可留空"
                />
              </label>

              {form.projectName.trim() ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="space-y-1 sm:col-span-3">
                    <span className="text-sm text-slate-700">项目角色（可选）</span>
                    <input
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                      value={form.projectRole}
                      onChange={(event) => updateFormField('projectRole', event.target.value)}
                      placeholder="如：负责人"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-sm text-slate-700">项目开始（可选）</span>
                    <input
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                      value={form.projectStartDate}
                      onChange={(event) => updateFormField('projectStartDate', event.target.value)}
                      placeholder="如：2020.01"
                    />
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-sm text-slate-700">项目结束（可选）</span>
                    <input
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                      value={form.projectEndDate}
                      onChange={(event) => updateFormField('projectEndDate', event.target.value)}
                      placeholder="如：2020.06"
                    />
                  </label>
                </div>
              ) : null}

              <label className="space-y-1">
                <span className="text-sm text-slate-700">能力主标签 *</span>
                <select
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  value={form.primaryCapability}
                  onChange={(event) => updateFormField('primaryCapability', event.target.value)}
                >
                  <option value="">请选择能力主标签</option>
                  {capabilityOptions.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </select>
              </label>

              <div className="space-y-2">
                <div className="text-sm text-slate-700">能力辅标签（可多选）</div>
                {capabilityOptions.length === 0 ? (
                  <div className="text-xs text-slate-500">暂无能力标签可选</div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {capabilityOptions.map((tag) => {
                      const checked = form.secondaryCapabilities.includes(tag)
                      const disabled = tag === form.primaryCapability
                      return (
                        <label
                          key={tag}
                          className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs ${
                            disabled
                              ? 'cursor-not-allowed border-slate-200 text-slate-400'
                              : 'border-slate-300 text-slate-700'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            onChange={() => toggleSecondaryCapability(tag)}
                          />
                          {tag}
                        </label>
                      )
                    })}
                  </div>
                )}
              </div>

              <label className="space-y-1">
                <span className="text-sm text-slate-700">结果标签 *</span>
                <select
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  value={form.resultTag}
                  onChange={(event) => updateFormField('resultTag', event.target.value as ResultTag)}
                >
                  {resultTagOptions.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-sm text-slate-700">原子经历一句话表达 *</span>
                <textarea
                  rows={5}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500"
                  value={form.statement}
                  onChange={(event) => updateFormField('statement', event.target.value)}
                  placeholder="请输入可直接用于简历的完整句子"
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
                  onClick={closeFormDrawer}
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

      {isImportDrawerOpen ? (
        <div className="fixed inset-0 z-50 flex">
          <button
            type="button"
            aria-label="关闭导入抽屉"
            className="h-full flex-1 bg-black/20"
            onClick={closeImportDrawer}
          />
          <section className="h-full w-full max-w-3xl overflow-y-auto bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Excel 导入原子经历</h2>
              <button
                type="button"
                onClick={closeImportDrawer}
                className="rounded-md border border-slate-300 px-3 py-1 text-sm text-slate-700 hover:bg-slate-100"
              >
                关闭
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <div className="text-sm text-slate-600">
                  仅支持 Excel 文件（.xlsx/.xls），Mac 用户请将 Numbers 文件导出为
                  Excel 格式
                </div>
                <input
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={(event) => handleImportFileChange(event.target.files?.[0] ?? null)}
                  className="block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
                {importFileName ? (
                  <div className="text-xs text-slate-500">当前文件：{importFileName}</div>
                ) : null}
                {importError ? <div className="text-sm text-rose-600">{importError}</div> : null}
              </div>

              {importRows.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-slate-100 text-left text-slate-700">
                      <tr>
                        <th className="px-2 py-2 font-medium">行</th>
                        <th className="px-2 py-2 font-medium">原子经历名称</th>
                        <th className="px-2 py-2 font-medium">所属公司</th>
                        <th className="px-2 py-2 font-medium">能力主标签</th>
                        <th className="px-2 py-2 font-medium">能力辅标签</th>
                        <th className="px-2 py-2 font-medium">项目名称</th>
                        <th className="px-2 py-2 font-medium">结果标签</th>
                        <th className="px-2 py-2 font-medium">一句话表达</th>
                        <th className="px-2 py-2 font-medium">校验结果</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {importRows.map((row) => (
                        <tr key={row.rowNumber} className="bg-white">
                          <td className="px-2 py-2 align-top">{row.rowNumber}</td>
                          <td className="px-2 py-2 align-top">{row.data.name || '-'}</td>
                          <td className="px-2 py-2 align-top">
                            {companyMap.get(row.data.companyId)
                              ? getCompanyDisplayName(
                                  companyMap.get(row.data.companyId) as CompanyOption,
                                )
                              : '-'}
                          </td>
                          <td className="px-2 py-2 align-top">{row.data.primaryCapability || '-'}</td>
                          <td className="px-2 py-2 align-top">
                            {row.data.secondaryCapabilities.join('、') || '-'}
                          </td>
                          <td className="px-2 py-2 align-top">{row.data.projectName || '-'}</td>
                          <td className="px-2 py-2 align-top">{row.data.resultTag || '-'}</td>
                          <td className="px-2 py-2 align-top">{row.data.statement || '-'}</td>
                          <td className="px-2 py-2 align-top">
                            {row.errors.length === 0 ? (
                              <span className="text-emerald-700">通过</span>
                            ) : (
                              <span className="text-rose-600">{row.errors.join('；')}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={!canImport}
                  className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
                >
                  确认导入
                </button>
                <button
                  type="button"
                  onClick={closeImportDrawer}
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-100"
                >
                  取消
                </button>
                {!canImport && importRows.length > 0 ? (
                  <span className="text-sm text-slate-500">
                    存在校验错误，修复后才能确认导入。
                  </span>
                ) : null}
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  )
}

