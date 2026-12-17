import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerURL from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
GlobalWorkerOptions.workerSrc = workerURL
export { workerURL }
const base = location.origin + (import.meta.env.DEV ? '/node_modules/pdfjs-dist/' : '/assets/pdf/')
export function openPdf(input: { data: ArrayBuffer } | { url: string }) {
  return getDocument({
    ...input,
    cMapUrl: base + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: base + 'standard_fonts/',
    useWorkerFetch: true,
  })
}
