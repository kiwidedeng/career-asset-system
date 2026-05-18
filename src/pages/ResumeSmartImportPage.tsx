import { useCallback, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { Link } from 'react-router-dom'
import { LEGACY_STORAGE_KEYS, STORAGE_KEYS } from '../constants/storageKeys'
import { ResumeImportDraftConfirm } from '../components/ResumeImportDraftConfirm'
import { ResumePdfCanvasPreview } from '../components/ResumePdfCanvasPreview'
import { AiRequestError, isAiConfigured, readAiConfigFromStorage } from '../services/aiClient'
import {
  AiResumeParseError,
  parseResumeToAssetDraft,
  type ResumeAssetDraft,
} from '../services/aiResumeParser'
import { extractResumeFileText, isSupportedResumeFile, ResumeExtractError } from '../utils/extractResumeFileText'
import { executeResumeDraftImport, type ResumeDraftImportStats } from '../utils/resumeDraftImport'
import {
  logResumeSmartImportAfterImportStorageSummary,
  logResumeSmartImportBeforeImportSummary,
  logResumeSmartImportDraftWorkSummary,
} from '../utils/resumeSmartImportDevDiagnostics'
import { getStorageData } from '../utils/storage'

const MSG_UNSUPPORTED = '当前版本仅支持 PDF 简历，请重新上传。'
const MSG_MULTI = '当前仅支持一次上传一份简历'
const MSG_NEED_RESUME_TEXT = '请先上传可解析的 PDF 简历。'
const MSG_NEED_AI_CONFIG = '请先前往「AI 能力 → AI 设置」配置 API Key、Base URL 和 Model。'
const MSG_AI_REQUEST_FAILED = 'AI 请求失败，请检查 API Key、Base URL 和 Model 配置。'

const MSG_IMPORT_CONFIRM = [
  '本次将把当前解析结果追加导入到本地职业资产中。',
  '不会删除或覆盖你已有的数据。',
  '确认继续吗？',
].join('\n')

type ImportReport =
  | { kind: 'success'; stats: ResumeDraftImportStats }
  | { kind: 'error'; message: string }

function readSystemCapabilityNamesForAi(): string[] {
  type Row = { name?: string }
  const rows = getStorageData<Row[]>(STORAGE_KEYS.abilityConfigs, [], [LEGACY_STORAGE_KEYS.abilityConfigs])
  const out: string[] = []
  const seen = new Set<string>()
  for (const r of rows) {
    const n = typeof r.name === 'string' ? r.name.trim() : ''
    if (n && !seen.has(n)) {
      seen.add(n)
      out.push(n)
    }
  }
  return out
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function ResumeSmartImportPage() {
  const aiReady = isAiConfigured()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const dragDepthRef = useRef(0)

  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [resumeText, setResumeText] = useState('')
  const [readStatus, setReadStatus] = useState<'idle' | 'reading' | 'done' | 'error'>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isDragOver, setIsDragOver] = useState(false)
  const [fileInputKey, setFileInputKey] = useState(0)

  const [aiParseStatus, setAiParseStatus] = useState<'idle' | 'loading' | 'done'>('idle')
  const [draft, setDraft] = useState<ResumeAssetDraft | null>(null)
  const [aiParseMessage, setAiParseMessage] = useState<string | null>(null)
  const [importReport, setImportReport] = useState<ImportReport | null>(null)

  const resetUpload = useCallback(() => {
    dragDepthRef.current = 0
    setIsDragOver(false)
    setSelectedFile(null)
    setResumeText('')
    setReadStatus('idle')
    setErrorMessage(null)
    setAiParseStatus('idle')
    setDraft(null)
    setAiParseMessage(null)
    setImportReport(null)
    setFileInputKey((k) => k + 1)
  }, [])

  const runExtract = useCallback(async (file: File) => {
    setErrorMessage(null)
    setAiParseMessage(null)
    setImportReport(null)
    setDraft(null)
    setAiParseStatus('idle')
    setResumeText('')
    setReadStatus('reading')
    try {
      const text = await extractResumeFileText(file)
      setResumeText(text)
      setReadStatus('done')
    } catch (e) {
      setReadStatus('error')
      if (e instanceof ResumeExtractError && e.kind === 'PDF_NO_TEXT') {
        setErrorMessage(e.message)
      } else {
        setSelectedFile(null)
        if (e instanceof ResumeExtractError) {
          setErrorMessage(e.message)
        } else {
          setErrorMessage('读取失败，请稍后重试。')
        }
      }
    }
  }, [])

  const handleChosenFile = useCallback(
    (file: File | null | undefined) => {
      if (!file) return
      setSelectedFile(file)
      void runExtract(file)
    },
    [runExtract],
  )

  const processFileList = useCallback(
    (files: FileList | File[] | null) => {
      if (!files || files.length === 0) return
      if (files.length > 1) {
        setErrorMessage(MSG_MULTI)
        setReadStatus('error')
        setSelectedFile(null)
        setResumeText('')
        return
      }
      const file = files[0]
      if (!isSupportedResumeFile(file)) {
        setErrorMessage(MSG_UNSUPPORTED)
        setReadStatus('error')
        setSelectedFile(null)
        setResumeText('')
        return
      }
      handleChosenFile(file)
    },
    [handleChosenFile],
  )

  const onInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files
    processFileList(list)
  }

  const onDragEnter = (e: DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragDepthRef.current += 1
    setIsDragOver(true)
  }

  const onDragLeave = (e: DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragDepthRef.current -= 1
    if (dragDepthRef.current <= 0) {
      dragDepthRef.current = 0
      setIsDragOver(false)
    }
  }

  const onDragOver = (e: DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragDepthRef.current = 0
    setIsDragOver(false)
    processFileList(e.dataTransfer.files)
  }

  const openFilePicker = () => {
    fileInputRef.current?.click()
  }

  const onStartAiParse = useCallback(async () => {
    setAiParseMessage(null)
    setImportReport(null)

    if (!resumeText.trim()) {
      setAiParseMessage(MSG_NEED_RESUME_TEXT)
      return
    }

    const cfg = readAiConfigFromStorage()
    if (!cfg) {
      setAiParseMessage(MSG_NEED_AI_CONFIG)
      return
    }
    if (!cfg.apiKey.trim() || !cfg.baseUrl.trim() || !cfg.model.trim()) {
      setAiParseMessage(MSG_NEED_AI_CONFIG)
      return
    }

    setAiParseStatus('loading')
    try {
      const d = await parseResumeToAssetDraft(resumeText, {
        systemCapabilityNames: readSystemCapabilityNamesForAi(),
      })
      setDraft(d)
      if (import.meta.env.DEV) {
        logResumeSmartImportDraftWorkSummary(d)
      }
      setAiParseStatus('done')
    } catch (e) {
      setDraft(null)
      setAiParseStatus('idle')
      if (e instanceof AiResumeParseError) {
        setAiParseMessage(e.message)
      } else if (e instanceof AiRequestError) {
        setAiParseMessage(e.message || MSG_AI_REQUEST_FAILED)
      } else {
        setAiParseMessage(MSG_AI_REQUEST_FAILED)
      }
    }
  }, [resumeText])

  const handleConfirmImport = useCallback(() => {
    if (!draft) return
    if (!window.confirm(MSG_IMPORT_CONFIRM)) return
    if (import.meta.env.DEV) {
      logResumeSmartImportBeforeImportSummary(draft)
    }
    try {
      const stats = executeResumeDraftImport(draft)
      if (import.meta.env.DEV) {
        logResumeSmartImportAfterImportStorageSummary()
      }
      setImportReport({ kind: 'success', stats })
    } catch (e) {
      setImportReport({
        kind: 'error',
        message: e instanceof Error ? e.message : '导入失败，请检查解析结果后重试。',
      })
    }
  }, [draft])

  const onDraftChange = useCallback((next: ResumeAssetDraft) => {
    setDraft(next)
  }, [])

  const reading = readStatus === 'reading'
  const aiParsing = aiParseStatus === 'loading'
  const canStartAi = readStatus === 'done' && resumeText.length > 0 && !draft && !aiParsing
  const showDropZone = !selectedFile
  const blockFileActions = reading || aiParsing

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-xl font-semibold text-slate-900">简历智能导入</h1>
        <p className="text-sm text-slate-600">导入旧简历，自动生成职业资产初稿。</p>
      </div>

      <section className="rounded-lg border border-slate-200 bg-slate-50/80 p-4 text-sm text-slate-700">
        <p className="font-medium text-slate-900">功能说明</p>
        <p className="mt-2 leading-relaxed">
          上传 PDF 简历，系统将自动解析并生成职业资产初稿（当前版本仅支持 PDF）。
        </p>
        <p className="mt-3 text-slate-600">支持生成：</p>
        <ul className="mt-1 list-inside list-disc space-y-0.5 text-slate-700">
          <li>个人信息</li>
          <li>工作经历</li>
          <li>核心成果</li>
          <li>原子经历</li>
          <li>能力标签建议</li>
        </ul>
        <p className="mt-3 leading-relaxed text-slate-600">
          导入前可继续确认和调整，不会直接覆盖本地数据。
        </p>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        <p className="text-sm font-medium text-slate-900">AI 配置</p>
        {!aiReady ? (
          <div className="mt-3 space-y-3">
            <p className="text-sm leading-relaxed text-amber-900/90">
              使用简历智能导入前，请先前往「AI 能力 → AI 设置」配置 API Key、Base URL 和 Model。
            </p>
            <Link
              to="/ai/settings"
              className="inline-flex rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              去配置 AI 设置
            </Link>
          </div>
        ) : (
          <p className="mt-3 text-sm text-emerald-800">AI 配置已完成，可以进行后续简历导入。</p>
        )}
      </section>

      <input
        key={fileInputKey}
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={onInputChange}
      />

      {showDropZone ? (
        <section
          className={`rounded-lg border border-dashed p-6 transition-colors ${
            isDragOver ? 'border-slate-500 bg-slate-100' : 'border-slate-300 bg-slate-50/50'
          }`}
          onDragEnter={onDragEnter}
          onDragLeave={onDragLeave}
          onDragOver={onDragOver}
          onDrop={onDrop}
        >
          <div className="text-center">
            <p className="text-sm font-medium text-slate-800">上传 PDF 简历</p>
            <p className="mt-1 text-xs text-slate-500">支持 .pdf，点击选择或拖拽到此处</p>
            <button
              type="button"
              onClick={openFilePicker}
              disabled={reading}
              className="mt-4 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              选择文件
            </button>
          </div>
          {errorMessage ? (
            <p className="mt-4 text-center text-sm text-rose-600" role="alert">
              {errorMessage}
            </p>
          ) : null}
        </section>
      ) : (
        <>
          <section className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-slate-900" title={selectedFile?.name}>
                  {selectedFile?.name}
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  {selectedFile ? formatFileSize(selectedFile.size) : ''}
                  {reading ? <span className="text-slate-400"> · 正在读取…</span> : null}
                </p>
              </div>
              <button
                type="button"
                onClick={resetUpload}
                disabled={blockFileActions}
                className="shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                重新选择
              </button>
            </div>
            {errorMessage ? (
              <p className="mt-3 text-sm text-rose-600" role="alert">
                {errorMessage}
              </p>
            ) : null}
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900">简历文件预览</h2>
            <div className="max-h-[600px] overflow-y-auto overflow-x-hidden rounded-lg border border-slate-200 bg-slate-50">
              {selectedFile ? <ResumePdfCanvasPreview file={selectedFile} /> : null}
            </div>
            <button
              type="button"
              onClick={() => void onStartAiParse()}
              disabled={!canStartAi}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {aiParsing ? '正在解析…' : '开始 AI 解析'}
            </button>
            {aiParseMessage ? (
              <p className="text-sm text-rose-600" role="alert">
                {aiParseMessage}
              </p>
            ) : null}
          </section>

          {draft && aiParseStatus === 'done' ? (
            <div className="space-y-4">
              <ResumeImportDraftConfirm draft={draft} onDraftChange={onDraftChange} />
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
                >
                  确认导入职业资产
                </button>
                <button
                  type="button"
                  onClick={resetUpload}
                  disabled={blockFileActions}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  重新上传
                </button>
              </div>
              {importReport?.kind === 'success' ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/80 p-4 text-sm text-slate-800">
                  <p className="font-medium text-emerald-900">
                    已成功导入职业资产，可前往数据管理页面查看和继续编辑。
                  </p>
                  <p className="mt-2 text-xs text-slate-600">
                    已完成原子经历导入，可在「原子经历」页面继续补充能力主标签和能力辅标签。
                  </p>
                  <p className="mt-2 text-slate-700">本次导入统计：</p>
                  <ul className="mt-1 list-inside list-disc space-y-0.5 text-slate-700">
                    <li>新增工作经历 {importReport.stats.addedWork} 条</li>
                    <li>新增教育经历 {importReport.stats.addedEducation} 条</li>
                    <li>新增核心成果 {importReport.stats.addedCoreAchievements} 条</li>
                    <li>新增原子经历 {importReport.stats.addedAtomicExperiences} 条</li>
                    <li>新增能力标签 {importReport.stats.addedCapabilities} 个</li>
                    <li>新增结果标签 {importReport.stats.addedResultTags} 个</li>
                    <li>跳过重复（原子经历）{importReport.stats.skippedDuplicateAtomicExperiences} 条</li>
                    <li>跳过重复（其它：教育/工作/核心成果/标签等）{importReport.stats.skippedDuplicatesOther} 条</li>
                    <li className="text-slate-500">合计跳过重复 {importReport.stats.skippedDuplicates} 条</li>
                  </ul>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link
                      to="/data/personal-info"
                      className="inline-flex rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                    >
                      前往个人信息
                    </Link>
                    <Link
                      to="/data/work-experience"
                      className="inline-flex rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                    >
                      前往工作经历
                    </Link>
                    <Link
                      to="/data/atomic-experiences"
                      className="inline-flex rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                    >
                      前往原子经历
                    </Link>
                    <button
                      type="button"
                      onClick={resetUpload}
                      className="inline-flex rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                    >
                      继续上传
                    </button>
                  </div>
                </div>
              ) : null}
              {importReport?.kind === 'error' ? (
                <p className="text-sm text-rose-600" role="alert">
                  {importReport.message}
                </p>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
