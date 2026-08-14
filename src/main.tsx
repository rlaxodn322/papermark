import { createRoot } from 'react-dom/client'
import App from './App'
import { appendBytes } from './fileOps'
import { countPages, mergePdfs, parseRange } from './export/mergePdf'
import { buildAnnotatedPdf } from './export/savePdf'
import { openPdf } from './pdf/pdfjs'
import { getTextBoxes, highlightRectsFor, strikeLinesFor } from './pdf/textLayer'
import { imagesToPdf } from './scan/imagesToPdf'
import { useStore } from './store'
import './styles.css'

// 자동 점검용 훅. ?pmdebug=1 로 열었을 때만 노출된다(일반 실행에는 영향 없음).
if (location.search.includes('pmdebug')) {
  ;(window as any).__pm = {
    useStore,
    openPdf,
    buildAnnotatedPdf,
    getTextBoxes,
    strikeLinesFor,
    highlightRectsFor,
    mergePdfs,
    countPages,
    parseRange,
    appendBytes,
    imagesToPdf,
  }
}

// 앱 바깥으로 파일이 떨어지면 브라우저/Electron 이 그 파일을 열어버리는 것을 막는다.
window.addEventListener('dragover', (e) => e.preventDefault())
window.addEventListener('drop', (e) => e.preventDefault())

createRoot(document.getElementById('root')!).render(<App />)
