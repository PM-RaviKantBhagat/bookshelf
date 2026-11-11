import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { ReaderHandle, ViewProps } from './viewTypes'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

const PdfView = forwardRef<ReaderHandle, ViewProps>(function PdfView({ data, start, zoom, theme, onLocation, onReady }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const docRef = useRef<pdfjs.PDFDocumentProxy | null>(null)
  const taskRef = useRef<{ cancel: () => void } | null>(null)
  const [page, setPage] = useState(() => Math.max(1, parseInt(start ?? '1', 10) || 1))
  const [pages, setPages] = useState(0)
  const [width, setWidth] = useState(0)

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

  // Track available width so pages fit the screen (phone or laptop).
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Render the current page.
  useEffect(() => {
    const doc = docRef.current
    const canvas = canvasRef.current
    if (!doc || !canvas || !width || !pages) return
    let alive = true
    doc.getPage(page).then((p) => {
      if (!alive) return
      const base = p.getViewport({ scale: 1 })
      const fit = Math.min((width - 16) / base.width, 2.5)
      const scale = fit * (zoom / 100)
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
  }, [page, pages, width, zoom])

  useImperativeHandle(ref, () => ({
    next: () => setPage((p) => Math.min(p + 1, pages || p)),
    prev: () => setPage((p) => Math.max(p - 1, 1)),
    goto: (loc: string) => {
      const n = parseInt(loc, 10)
      if (n >= 1 && (!pages || n <= pages)) setPage(n)
    },
  }), [pages])

  return (
    <div ref={wrapRef} className={`pdf-wrap theme-${theme}`}>
      {!pages && <p className="muted center">Opening book…</p>}
      <canvas ref={canvasRef} className="pdf-page" />
    </div>
  )
})

export default PdfView
