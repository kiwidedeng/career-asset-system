import type { ChangeEvent, ReactNode } from 'react'
import type {
  ResumeAssetDraft,
  ResumeAtomicLineDraft,
  ResumeCompanyResultTagSuggestDraft,
  ResumeEducationDraft,
  ResumePersonalInfoDraft,
  ResumeProjectDraft,
  ResumeWorkExperienceDraft,
} from '../services/aiResumeParser'

const inputClass =
  'mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-400'
const labelClass = 'text-xs font-medium text-slate-600'
const deleteBtnClass =
  'shrink-0 rounded-md border border-rose-200 bg-white px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50'
/** 个人信息列表行内 input（无 mt-1，便于与删除按钮同一行） */
const listRowInputClass =
  'min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 shadow-sm focus:border-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-300'
/** 列表项「删除」：次要按钮 */
const listItemDeleteClass =
  'shrink-0 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50'
const addListItemBtnClass =
  'mt-2 rounded-md border border-dashed border-slate-300 bg-transparent px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:border-slate-400 hover:bg-slate-50/80'

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h3 className="mt-6 border-b border-slate-200 pb-2 text-sm font-semibold text-slate-900 first:mt-0">{children}</h3>
  )
}

function EmptyLine() {
  return <p className="text-sm text-slate-400">（无）</p>
}

function WorkBlockTitle({ children }: { children: ReactNode }) {
  return <h4 className="mt-6 text-base font-semibold tracking-tight text-slate-900 first:mt-5">{children}</h4>
}

function ProjectSubTitle({ children }: { children: ReactNode }) {
  return <h5 className="mt-3 text-sm font-semibold text-slate-800 first:mt-2">{children}</h5>
}

function DeleteButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={deleteBtnClass}>
      {label}
    </button>
  )
}

function PersonalStringListField({
  title,
  items,
  onChange,
  addLabel,
}: {
  title: string
  items: string[]
  onChange: (next: string[]) => void
  addLabel: string
}) {
  const updateAt = (i: number, v: string) => {
    const next = [...items]
    next[i] = v
    onChange(next)
  }
  const removeAt = (i: number) => {
    onChange(items.filter((_, j) => j !== i))
  }
  return (
    <div className="sm:col-span-2">
      <span className={labelClass}>{title}</span>
      {items.length === 0 ? (
        <p className="mt-2 text-xs text-slate-400">暂无内容</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {items.map((val, i) => (
            <li
              key={i}
              className="flex items-center gap-2 rounded-md border border-slate-100 bg-slate-50/90 px-2 py-1.5"
            >
              <input
                type="text"
                value={val}
                onChange={(e) => updateAt(i, e.target.value)}
                className={listRowInputClass}
                aria-label={`${title} 第 ${i + 1} 项`}
              />
              <button type="button" className={listItemDeleteClass} onClick={() => removeAt(i)}>
                删除
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className={addListItemBtnClass} onClick={() => onChange([...items, ''])}>
        {addLabel}
      </button>
    </div>
  )
}

export type ResumeImportDraftConfirmProps = {
  draft: ResumeAssetDraft
  onDraftChange: (next: ResumeAssetDraft) => void
}

/**
 * 解析结果确认：可编辑、可删除；修改仅通过 onDraftChange 更新上层 draft，不写入本地职业资产。
 * 全局去重字段不在此页展示；后续导入时可汇总各 work 内 suggested* 并去重。
 */
export function ResumeImportDraftConfirm({ draft, onDraftChange }: ResumeImportDraftConfirmProps) {
  const { personalInfo, educationExperiences, workExperiences } = draft

  const patchPersonal = (patch: Partial<ResumePersonalInfoDraft>) => {
    onDraftChange({ ...draft, personalInfo: { ...draft.personalInfo, ...patch } })
  }

  const patchEducation = (index: number, row: ResumeEducationDraft) => {
    const next = [...draft.educationExperiences]
    next[index] = row
    onDraftChange({ ...draft, educationExperiences: next })
  }

  const removeEducation = (index: number) => {
    onDraftChange({
      ...draft,
      educationExperiences: draft.educationExperiences.filter((_, i) => i !== index),
    })
  }

  const patchWork = (wi: number, w: ResumeWorkExperienceDraft) => {
    const next = [...draft.workExperiences]
    next[wi] = w
    onDraftChange({ ...draft, workExperiences: next })
  }

  const removeWork = (wi: number) => {
    onDraftChange({
      ...draft,
      workExperiences: draft.workExperiences.filter((_, i) => i !== wi),
    })
  }

  const patchProject = (wi: number, pi: number, p: ResumeProjectDraft) => {
    const w = draft.workExperiences[wi]
    const projects = [...w.projects]
    projects[pi] = p
    patchWork(wi, { ...w, projects })
  }

  const removeProject = (wi: number, pi: number) => {
    const w = draft.workExperiences[wi]
    patchWork(wi, { ...w, projects: w.projects.filter((_, i) => i !== pi) })
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5 text-sm sm:p-6">
      <h2 className="text-lg font-bold text-slate-900">解析结果确认</h2>
      <p className="mt-2 text-sm text-slate-600">
        按公司分段展示；可编辑、删除条目。修改仅保存在当前会话，不会写入本地职业资产。
      </p>

      <SectionTitle>个人信息</SectionTitle>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block sm:col-span-1">
          <span className={labelClass}>姓名</span>
          <input
            type="text"
            value={personalInfo.name}
            onChange={(e: ChangeEvent<HTMLInputElement>) => patchPersonal({ name: e.target.value })}
            className={inputClass}
          />
        </label>
        <label className="block sm:col-span-1">
          <span className={labelClass}>手机</span>
          <input
            type="text"
            value={personalInfo.phone}
            onChange={(e: ChangeEvent<HTMLInputElement>) => patchPersonal({ phone: e.target.value })}
            className={inputClass}
          />
        </label>
        <label className="block sm:col-span-2">
          <span className={labelClass}>邮箱</span>
          <input
            type="text"
            value={personalInfo.email}
            onChange={(e: ChangeEvent<HTMLInputElement>) => patchPersonal({ email: e.target.value })}
            className={inputClass}
          />
        </label>
        <label className="block sm:col-span-2">
          <span className={labelClass}>个人简介</span>
          <textarea
            value={personalInfo.summary}
            onChange={(e: ChangeEvent<HTMLTextAreaElement>) => patchPersonal({ summary: e.target.value })}
            rows={4}
            className={inputClass}
          />
        </label>
        <PersonalStringListField
          title="工具技能"
          items={personalInfo.toolSkills}
          onChange={(next) => patchPersonal({ toolSkills: next })}
          addLabel="+ 新增工具技能"
        />
        <PersonalStringListField
          title="语言能力"
          items={personalInfo.languages}
          onChange={(next) => patchPersonal({ languages: next })}
          addLabel="+ 新增语言能力"
        />
        <PersonalStringListField
          title="专业认证"
          items={personalInfo.certifications}
          onChange={(next) => patchPersonal({ certifications: next })}
          addLabel="+ 新增专业认证"
        />
      </div>

      <SectionTitle>教育经历</SectionTitle>
      {educationExperiences.length ? (
        <ul className="mt-3 space-y-4">
          {educationExperiences.map((e, i) => (
            <li key={i} className="rounded-lg border border-slate-200 bg-slate-50/80 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">教育经历 {i + 1}</span>
                <DeleteButton label="删除本条" onClick={() => removeEducation(i)} />
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <span className={labelClass}>学校</span>
                  <input
                    type="text"
                    value={e.school}
                    onChange={(ev) => patchEducation(i, { ...e, school: ev.target.value })}
                    className={inputClass}
                  />
                </label>
                <label className="block">
                  <span className={labelClass}>学历</span>
                  <input
                    type="text"
                    value={e.degree}
                    onChange={(ev) => patchEducation(i, { ...e, degree: ev.target.value })}
                    className={inputClass}
                  />
                </label>
                <label className="block">
                  <span className={labelClass}>专业</span>
                  <input
                    type="text"
                    value={e.major}
                    onChange={(ev) => patchEducation(i, { ...e, major: ev.target.value })}
                    className={inputClass}
                  />
                </label>
                <label className="block">
                  <span className={labelClass}>开始时间</span>
                  <input
                    type="text"
                    value={e.startDate}
                    onChange={(ev) => patchEducation(i, { ...e, startDate: ev.target.value })}
                    className={inputClass}
                  />
                </label>
                <label className="block">
                  <span className={labelClass}>结束时间</span>
                  <input
                    type="text"
                    value={e.endDate}
                    onChange={(ev) => patchEducation(i, { ...e, endDate: ev.target.value })}
                    className={inputClass}
                  />
                </label>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyLine />
      )}

      {workExperiences.length ? (
        <div className="mt-8 space-y-14">
          {workExperiences.map((w, wi) => (
            <article
              key={wi}
              className="rounded-2xl border-2 border-slate-200 bg-white p-6 shadow-md sm:p-8"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-slate-200 pb-4">
                <h3 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                  工作经历 {wi + 1}
                </h3>
                <DeleteButton label="删除本公司经历" onClick={() => removeWork(wi)} />
              </div>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <span className={labelClass}>公司名称</span>
                  <input
                    type="text"
                    value={w.company}
                    onChange={(e) => patchWork(wi, { ...w, company: e.target.value })}
                    className={inputClass}
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className={labelClass}>职位名称</span>
                  <input
                    type="text"
                    value={w.title}
                    onChange={(e) => patchWork(wi, { ...w, title: e.target.value })}
                    className={inputClass}
                  />
                </label>
                <label className="block">
                  <span className={labelClass}>开始时间</span>
                  <input
                    type="text"
                    value={w.startDate}
                    onChange={(e) => patchWork(wi, { ...w, startDate: e.target.value })}
                    className={inputClass}
                  />
                </label>
                <label className="block">
                  <span className={labelClass}>结束时间</span>
                  <input
                    type="text"
                    value={w.endDate}
                    onChange={(e) => patchWork(wi, { ...w, endDate: e.target.value })}
                    className={inputClass}
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className={labelClass}>工作描述</span>
                  <textarea
                    value={w.description}
                    onChange={(e) => patchWork(wi, { ...w, description: e.target.value })}
                    rows={3}
                    className={inputClass}
                  />
                </label>
              </div>

              <WorkBlockTitle>项目经历</WorkBlockTitle>
              {w.projects.length ? (
                <ul className="mt-2 space-y-5">
                  {w.projects.map((p, pi) => {
                    return (
                      <li key={pi} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <span className="text-xs font-medium text-slate-500">项目 {pi + 1}</span>
                          <DeleteButton label="删除本项目" onClick={() => removeProject(wi, pi)} />
                        </div>
                        <label className="mt-3 block">
                          <span className={labelClass}>项目名称</span>
                          <input
                            type="text"
                            value={p.projectName}
                            onChange={(e) => patchProject(wi, pi, { ...p, projectName: e.target.value })}
                            className={inputClass}
                          />
                        </label>
                        <label className="mt-2 block">
                          <span className={labelClass}>项目角色</span>
                          <input
                            type="text"
                            value={p.projectRole}
                            onChange={(e) => patchProject(wi, pi, { ...p, projectRole: e.target.value })}
                            className={inputClass}
                          />
                        </label>
                        <div className="mt-2 grid gap-3 sm:grid-cols-2">
                          <label className="block">
                            <span className={labelClass}>项目开始时间</span>
                            <input
                              type="text"
                              value={p.startDate}
                              onChange={(e) => patchProject(wi, pi, { ...p, startDate: e.target.value })}
                              className={inputClass}
                            />
                          </label>
                          <label className="block">
                            <span className={labelClass}>项目结束时间</span>
                            <input
                              type="text"
                              value={p.endDate}
                              onChange={(e) => patchProject(wi, pi, { ...p, endDate: e.target.value })}
                              className={inputClass}
                            />
                          </label>
                        </div>
                        <label className="mt-2 block">
                          <span className={labelClass}>项目描述</span>
                          <textarea
                            value={p.projectSummary}
                            onChange={(e) => patchProject(wi, pi, { ...p, projectSummary: e.target.value })}
                            rows={3}
                            className={inputClass}
                          />
                        </label>
                        {p.timeAssignmentUnmatched ? (
                          <p className="mt-2 rounded-md border border-amber-200 bg-amber-50/90 px-2 py-1.5 text-xs text-amber-900">
                            未能根据时间自动归属，请手动确认。
                          </p>
                        ) : null}
                        <ProjectSubTitle>核心成果</ProjectSubTitle>
                        <EditableStatementList
                          items={p.coreAchievements}
                          onChange={(items) => patchProject(wi, pi, { ...p, coreAchievements: items })}
                        />
                        <ProjectSubTitle>原子经历</ProjectSubTitle>
                        <EditableAtomicStatementList
                          items={p.atomicExperiences}
                          onChange={(items) => patchProject(wi, pi, { ...p, atomicExperiences: items })}
                        />
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-slate-500">该公司暂无项目经历</p>
              )}

              <WorkBlockTitle>核心成果</WorkBlockTitle>
              <EditableStatementList
                items={w.coreAchievements}
                onChange={(items) => patchWork(wi, { ...w, coreAchievements: items })}
              />

              <WorkBlockTitle>原子经历</WorkBlockTitle>
              <EditableAtomicStatementList
                items={w.atomicExperiences}
                onChange={(items) => patchWork(wi, { ...w, atomicExperiences: items })}
              />

              <WorkBlockTitle>能力标签建议</WorkBlockTitle>
              <EditableSuggestList
                items={w.suggestedCapabilities}
                onChange={(items) => patchWork(wi, { ...w, suggestedCapabilities: items })}
              />

              <WorkBlockTitle>结果标签建议</WorkBlockTitle>
              <EditableSuggestList
                items={w.suggestedResultTags}
                onChange={(items) =>
                  patchWork(wi, { ...w, suggestedResultTags: items as ResumeCompanyResultTagSuggestDraft[] })
                }
              />
            </article>
          ))}
        </div>
      ) : (
        <EmptyLine />
      )}
    </div>
  )
}

function EditableStatementList({
  items,
  onChange,
}: {
  items: { statement: string }[]
  onChange: (items: { statement: string }[]) => void
}) {
  if (!items.length) return <EmptyLine />
  return (
    <ul className="mt-2 space-y-3">
      {items.map((row, i) => (
        <li key={i} className="flex flex-col gap-2 rounded-md border border-slate-100 bg-white p-3 sm:flex-row sm:items-start">
          <label className="min-w-0 flex-1">
            <span className="sr-only">内容 {i + 1}</span>
            <textarea
              value={row.statement}
              onChange={(e) => {
                const next = items.map((it, j) => (j === i ? { statement: e.target.value } : it))
                onChange(next)
              }}
              rows={2}
              className={inputClass}
            />
          </label>
          <DeleteButton label="删除" onClick={() => onChange(items.filter((_, j) => j !== i))} />
        </li>
      ))}
    </ul>
  )
}

/** 仅编辑 statement；保留 suggestedCapabilities / suggestedResultTags 供导入使用 */
function EditableAtomicStatementList({
  items,
  onChange,
}: {
  items: ResumeAtomicLineDraft[]
  onChange: (items: ResumeAtomicLineDraft[]) => void
}) {
  if (!items.length) return <EmptyLine />
  return (
    <ul className="mt-2 space-y-3">
      {items.map((row, i) => (
        <li
          key={i}
          className="flex flex-col gap-2 rounded-md border border-slate-100 bg-white p-3 sm:flex-row sm:items-start"
        >
          <label className="min-w-0 flex-1">
            <span className="sr-only">原子经历 {i + 1}</span>
            <textarea
              value={row.statement}
              onChange={(e) => {
                onChange(items.map((it, j) => (j === i ? { ...it, statement: e.target.value } : it)))
              }}
              rows={2}
              className={inputClass}
            />
          </label>
          <DeleteButton label="删除" onClick={() => onChange(items.filter((_, j) => j !== i))} />
        </li>
      ))}
    </ul>
  )
}

function EditableSuggestList({
  items,
  onChange,
}: {
  items: { name: string; reason: string }[]
  onChange: (items: { name: string; reason: string }[]) => void
}) {
  if (!items.length) return <EmptyLine />
  return (
    <ul className="mt-2 space-y-4">
      {items.map((row, i) => (
        <li key={i} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex justify-end">
            <DeleteButton label="删除本条" onClick={() => onChange(items.filter((_, j) => j !== i))} />
          </div>
          <label className="mt-2 block">
            <span className={labelClass}>名称</span>
            <input
              type="text"
              value={row.name}
              onChange={(e) => {
                const next = items.map((it, j) => (j === i ? { ...it, name: e.target.value } : it))
                onChange(next)
              }}
              className={inputClass}
            />
          </label>
          <label className="mt-2 block">
            <span className={labelClass}>推荐理由</span>
            <textarea
              value={row.reason}
              onChange={(e) => {
                const next = items.map((it, j) => (j === i ? { ...it, reason: e.target.value } : it))
                onChange(next)
              }}
              rows={2}
              className={inputClass}
            />
          </label>
        </li>
      ))}
    </ul>
  )
}
