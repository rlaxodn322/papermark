// 개발용 샘플 PDF 생성: node scripts/make-sample.mjs
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'sample')
fs.mkdirSync(outDir, { recursive: true })

const doc = await PDFDocument.create()
const font = await doc.embedFont(StandardFonts.Helvetica)
const bold = await doc.embedFont(StandardFonts.HelveticaBold)

for (let p = 1; p <= 2; p++) {
  const page = doc.addPage([595.28, 841.89]) // A4
  page.drawText(`Tax Invoice  (page ${p})`, { x: 60, y: 760, size: 20, font: bold })
  page.drawLine({ start: { x: 60, y: 750 }, end: { x: 535, y: 750 }, thickness: 1, color: rgb(0.6, 0.6, 0.6) })

  const rows = [
    ['Supplier', 'ACME Trading Co., Ltd.'],
    ['Reg. No.', '123-45-67890'],
    ['Date', '2026-07-31'],
    ['Item', 'Office supplies - A4 paper 500ea'],
    ['Amount', '1,250,000 KRW'],
    ['VAT', '125,000 KRW'],
    ['Total', '1,375,000 KRW'],
    ['Manager', 'Hong Gil Dong'],
  ]
  rows.forEach(([k, v], i) => {
    const y = 700 - i * 34
    page.drawText(k, { x: 60, y, size: 12, font: bold })
    page.drawText(v, { x: 190, y, size: 12, font })
  })

  page.drawText('Remarks: please verify the amount and the approver name.', { x: 60, y: 380, size: 11, font })
}

fs.writeFileSync(path.join(outDir, 'sample-invoice.pdf'), await doc.save())
console.log('created', path.join(outDir, 'sample-invoice.pdf'))
