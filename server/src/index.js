import express from 'express'
import cors from 'cors'
import puppeteer from 'puppeteer-core'
import { renderResumeHtml } from './template.js'

const app = express()
const port = Number(process.env.PORT || 8787)
const defaultChromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

app.use(cors())
app.use(express.json({ limit: '15mb' }))

app.get('/health', (_req, res) => {
  res.json({ ok: true })
})

app.post('/api/export-pdf', async (req, res) => {
  const resumeData = req.body ?? {}

  if (!resumeData?.draft || !Array.isArray(resumeData?.draft?.sections)) {
    res.status(400).json({ message: 'Invalid resumeData payload' })
    return
  }

  let browser
  try {
    const html = renderResumeHtml(resumeData)
    browser = await puppeteer.launch({
      headless: 'new',
      executablePath: process.env.CHROME_PATH || defaultChromePath,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    })
    const page = await browser.newPage()
    await page.setContent(html, { waitUntil: 'networkidle0' })
    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '14mm', right: '12mm', bottom: '14mm', left: '12mm' },
    })

    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', 'attachment; filename="resume.pdf"')
    res.send(Buffer.from(pdfBuffer))
  } catch (error) {
    console.error('[pdf-export] failed', error)
    res.status(500).json({ message: 'Failed to export pdf' })
  } finally {
    if (browser) await browser.close()
  }
})

app.listen(port, () => {
  console.log(`[pdf-server] listening on http://localhost:${port}`)
})
