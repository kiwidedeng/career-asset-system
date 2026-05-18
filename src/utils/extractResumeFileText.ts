import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = pdfWorkerUrl

export type ResumeExtractFailure = 'EMPTY_FILE' | 'PDF_NO_TEXT' | 'UNSUPPORTED_TYPE'

export class ResumeExtractError extends Error {
  readonly kind: ResumeExtractFailure

  constructor(kind: ResumeExtractFailure, message?: string) {
    super(message ?? kind)
    this.name = 'ResumeExtractError'
    this.kind = kind
  }
}

function isPdfFile(file: File): boolean {
  const n = file.name.toLowerCase()
  return n.endsWith('.pdf') || file.type === 'application/pdf'
}

/** 是否为本页支持的简历文件（当前仅 PDF） */
export function isSupportedResumeFile(file: File): boolean {
  return isPdfFile(file)
}

async function extractPdfText(file: File): Promise<string> {
  const data = new Uint8Array(await file.arrayBuffer())
  const pdf = await getDocument({ data }).promise
  const parts: string[] = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const textContent = await page.getTextContent()
    const line = textContent.items
      .map((item) => ('str' in item && typeof item.str === 'string' ? item.str : ''))
      .filter(Boolean)
      .join(' ')
    if (line) parts.push(line)
  }
  return parts.join('\n').trim()
}

/**
 * 从 PDF 文件中提取纯文本（浏览器端，供后续 AI 使用）。
 * @throws ResumeExtractError
 */
export async function extractResumeFileText(file: File): Promise<string> {
  if (!file.size) {
    throw new ResumeExtractError('EMPTY_FILE', '文件内容为空，请重新上传。')
  }
  if (!isPdfFile(file)) {
    throw new ResumeExtractError('UNSUPPORTED_TYPE', '当前版本仅支持 PDF 简历，请重新上传。')
  }
  let text: string
  try {
    text = await extractPdfText(file)
  } catch {
    throw new ResumeExtractError(
      'PDF_NO_TEXT',
      '未能从该 PDF 中提取到文本，请上传可复制文本的 PDF。',
    )
  }
  if (!text) {
    throw new ResumeExtractError(
      'PDF_NO_TEXT',
      '未能从该 PDF 中提取到文本，请上传可复制文本的 PDF。',
    )
  }
  return text
}
