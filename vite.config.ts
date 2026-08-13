import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteStaticCopy } from 'vite-plugin-static-copy'

// base: './' → Electron 이 file:// 로 로드해도 자산 경로가 깨지지 않는다.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    viteStaticCopy({
      // 한글(CJK) PDF 를 정상 렌더링하려면 cmaps / standard_fonts 가 함께 배포돼야 한다.
      targets: [
        { src: 'node_modules/pdfjs-dist/cmaps', dest: 'pdfjs' },
        { src: 'node_modules/pdfjs-dist/standard_fonts', dest: 'pdfjs' },
      ],
    }),
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
  },
  server: { port: 5173, strictPort: true },
})
