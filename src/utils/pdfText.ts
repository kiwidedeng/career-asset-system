export function normalizePdfText(text: string = '', maxCharsPerLine = 28) {
  if (!text) return ''

  const clean = text.replace(/\u200B/g, '')
  const lines: string[] = []
  let currentLine = ''
  let count = 0

  for (const char of clean) {
    currentLine += char

    if (/[\u4e00-\u9fff]/.test(char)) {
      count += 1
    } else {
      count += 0.5
    }

    if (count >= maxCharsPerLine) {
      lines.push(currentLine)
      currentLine = ''
      count = 0
    }
  }

  if (currentLine) {
    lines.push(currentLine)
  }

  return lines.join('\n')
}
