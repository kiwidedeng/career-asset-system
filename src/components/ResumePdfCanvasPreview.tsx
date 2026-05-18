import { useEffect, useRef, useState } from 'react'
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy, type PDFPageProxy } from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = pdfWorkerUrl

type Props = {
  file: File
  className?: string
}

/**
 * 使用 pdfjs 将 PDF 各页顺序渲染到 canvas，无浏览器内置缩略图栏。
 */
export function ResumePdfCanvasPreview({ file, className }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    let cancelled = false
    let pdfDoc: PDFDocumentProxy | null = null

    host.innerHTML = ''
    setPhase('loading')

    const measureWidth = () => {
      const w = host.clientWidth
      return w > 48 ? w : 640
    }

    void (async () => {
      try {
        await new Promise<void>((r) => requestAnimationFrame(() => r()))
        const buf = await file.arrayBuffer()
        if (cancelled) return

        const data = new Uint8Array(buf)
        pdfDoc = await getDocument({ data }).promise
        if (cancelled) {
          await pdfDoc.destroy()
          pdfDoc = null
          return
        }

        const numPages = pdfDoc.numPages
        const containerW = measureWidth()

        for (let i = 1; i <= numPages; i++) {
          if (cancelled) break
          const page: PDFPageProxy = await pdfDoc.getPage(i)
          const base = page.getViewport({ scale: 1 })
          const scale = Math.min(2.5, containerW / base.width)
          const viewport = page.getViewport({ scale })

          const canvas = document.createElement('canvas')
          const ctx = canvas.getContext('2d')
          if (!ctx) continue

          const dpr = Math.min(2, window.devicePixelRatio || 1)
          canvas.width = Math.floor(viewport.width * dpr)
          canvas.height = Math.floor(viewport.height * dpr)
          canvas.style.width = `${viewport.width}px`
          canvas.style.height = `${viewport.height}px`
          canvas.style.display = 'block'
          canvas.style.margin = '0 auto 16px'
          canvas.className = 'max-w-full bg-white'
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

          await page.render({ canvas, viewport }).promise
          host.appendChild(canvas)
        }

        if (cancelled) {
          if (pdfDoc) {
            await pdfDoc.destroy()
            pdfDoc = null
          }
          return
        }

        const doc = pdfDoc
        pdfDoc = null
        await doc.destroy()
        if (!cancelled) setPhase('ready')
      } catch {
        host.innerHTML = ''
        if (pdfDoc) {
          try {
            await pdfDoc.destroy()
          } catch {
            /* ignore */
          }
          pdfDoc = null
        }
        if (!cancelled) setPhase('error')
      }
    })()

    return () => {
      cancelled = true
      host.innerHTML = ''
      const doc = pdfDoc
      pdfDoc = null
      if (doc) {
        void doc.destroy()
      }
    }
  }, [file])

  return (
    <div className={className}>
      <div className="relative min-h-[120px]">
        <div ref={hostRef} className="flex flex-col items-stretch px-2 py-3" />
        {phase === 'loading' ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-50/85">
            <p className="text-sm text-slate-500">正在渲染预览…</p>
          </div>
        ) : null}
      </div>
      {phase === 'error' ? (
        <p className="py-6 text-center text-sm text-rose-600">预览渲染失败，请尝试重新选择文件。</p>
      ) : null}
    </div>
  )
}
