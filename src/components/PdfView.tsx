import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { ReaderHandle, ViewProps } from './viewTypes'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

const PdfView = forwardRef<ReaderHandle, ViewProps>(function PdfView({ data, start, zoom, theme, fit = 'page', onLocation, onReady }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const docRef = useRef<pdfjs.PDFDocumentProxy | null>(null)
  const taskRef = useRef<{ cancel: () => void } | null>(null)
  const [page, setPage] = useState(() => Math.max(1, parseInt(start ?? '1', 10) || 1))
  const [pages, setPages] = useState(0)
  const [size, setSize] = useState({ w: 0, h: 0 })

  // Load the document once.
  useEffect(() => {
    let cancelled = false
    const task = pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) })
    task.promise.then((doc) => {
      if (cancelled) return
      docRef.current = doc
      setPages(doc.numPages)
      setPage((p) => Math.min(p, doc.numPages))
      onReady(doc.numPages)
    })
    return () => {
      cancelled = true
      task.destroy()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  // Track the space available so pages fit the screen (phone or laptop).
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Render the current page.
  useEffect(() => {
    const doc = docRef.current
    const canvas = canvasRef.current
    if (!doc || !canvas || !size.w || !pages) return
    let alive = true
    doc.getPage(page).then((p) => {
      if (!alive) return
      const base = p.getViewport({ scale: 1 })
      // "page": the whole page is visible without scrolling. "width": fills the width (bigger text, scrolls).
      const byWidth = (size.w - 16) / base.width
      const byHeight = (size.h - 24) / base.height
      const fitScale = Math.min(fit === 'page' ? Math.min(byWidth, byHeight) : byWidth, 3)
      const scale = fitScale * (zoom / 100)
      const dpr = window.devicePixelRatio || 1
      const vp = p.getViewport({ scale: scale * dpr })
      canvas.width = vp.width
      canvas.height = vp.height
      canvas.style.width = `${vp.width / dpr}px`
      canvas.style.height = `${vp.height / dpr}px`
      taskRef.current?.cancel()
      const task = p.render({ canvas, viewport: vp })
      taskRef.current = task
      task.promise.catch(() => {})
    })
    onLocation(String(page), (page / pages) * 100, `Page ${page} of ${pages}`)
    wrapRef.current?.scrollTo({ top: 0 })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pages, size.w, size.h, zoom, fit])

  useImperativeHandle(ref, () => ({
    next: () => setPage((p) => Math.min(p + 1, pages || p)),
    prev: () => setPage((p) => Math.max(p - 1, 1)),
    goto: (loc: string) => {
      const n = parseInt(loc, 10)
      if (n >= 1 && (!pages || n <= pages)) setPage(n)
    },
    getText: async () => {
      const doc = docRef.current
      if (!doc) return ''
      const content = await (await doc.getPage(page)).getTextContent()
      return content.items.map((it) => ('str' in it ? it.str + (it.hasEOL ? ' ' : '') : '')).join('').replace(/\s+/g, ' ').trim()
    },
    atEnd: () => !!pages && page >= pages,
  }), [pages, page])

  return (
    <div ref={wrapRef} className={`pdf-wrap theme-${theme} fit-${fit}`}>
      {!pages && <p className="muted center">Opening book…</p>}
      <canvas ref={canvasRef} className="pdf-page" />
    </div>
  )
})

export default PdfView
