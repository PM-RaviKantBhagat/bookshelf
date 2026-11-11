import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { ReaderHandle, ViewProps } from './viewTypes'
import { buildModel, rangeByPiece, type TextModel } from '../lib/textmap'

type TextItem = { str: string; transform: number[]; width: number; hasEOL: boolean; fontName?: string }

// Measures how far into a line of text a character sits, so word highlights line up
// with real (proportional) letter widths instead of counting characters.
let measureCtx: CanvasRenderingContext2D | null = null
function fraction(str: string, upTo: number) {
  if (upTo <= 0) return 0
  if (upTo >= str.length) return 1
  measureCtx ??= document.createElement('canvas').getContext('2d')
  if (!measureCtx) return upTo / str.length
  measureCtx.font = '100px Helvetica, Arial, sans-serif'
  const total = measureCtx.measureText(str).width
  return total ? measureCtx.measureText(str.slice(0, upTo)).width / total : upTo / str.length
}

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

const PdfView = forwardRef<ReaderHandle, ViewProps>(function PdfView({ data, start, zoom, theme, fit = 'page', onLocation, onReady }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const docRef = useRef<pdfjs.PDFDocumentProxy | null>(null)
  const taskRef = useRef<{ cancel: () => void } | null>(null)
  const [page, setPage] = useState(() => Math.max(1, parseInt(start ?? '1', 10) || 1))
  const [pages, setPages] = useState(0)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const overlayRef = useRef<HTMLDivElement>(null)
  const vpRef = useRef<pdfjs.PageViewport | null>(null) // on-screen (CSS pixel) viewport of the current page
  const textRef = useRef<{ page: number; items: TextItem[]; model: TextModel } | null>(null)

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
      vpRef.current = p.getViewport({ scale })
      if (overlayRef.current) overlayRef.current.replaceChildren()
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
      const items = content.items.filter((it): it is typeof it & TextItem => 'str' in it) as unknown as TextItem[]
      const model = buildModel(items.map((it) => it.str + (it.hasEOL ? ' ' : '')))
      textRef.current = { page, items, model }
      return model.text
    },
    highlight: (start, end, wordStart, wordEnd) => {
      const overlay = overlayRef.current
      const vp = vpRef.current
      const t = textRef.current
      if (!overlay) return
      overlay.replaceChildren()
      if (start < 0 || !vp || !t || t.page !== page) return
      const boxes = (a: number, b: number, cls: string) =>
        [...rangeByPiece(t.model, a, b)].map(([i, [from, to]]) => {
          const it = t.items[i]
          if (!it.str.length) return null
          const tx = pdfjs.Util.transform(vp.transform, it.transform)
          const h = Math.hypot(tx[2], tx[3])
          const w = it.width * vp.scale
          const box = document.createElement('div')
          box.className = cls
          const f0 = fraction(it.str, from)
          const f1 = fraction(it.str, to)
          box.style.left = `${tx[4] + w * f0 - 1}px`
          box.style.top = `${tx[5] - h * 0.95}px`
          box.style.width = `${Math.max(3, w * (f1 - f0) + 2)}px`
          box.style.height = `${h * 1.2}px`
          overlay.appendChild(box)
          return box
        })
      const first = boxes(start, end, 'hl-sentence').find(Boolean)
      if (wordStart !== undefined && wordEnd !== undefined) boxes(wordStart, wordEnd, 'hl-word')
      // Keep the line being read in view when the page is larger than the screen.
      first?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    },
    atEnd: () => !!pages && page >= pages,
  }), [pages, page])

  return (
    <div ref={wrapRef} className={`pdf-wrap theme-${theme} fit-${fit}`}>
      {!pages && <p className="muted center">Opening book…</p>}
      <div className="pdf-page-box">
        <canvas ref={canvasRef} className="pdf-page" />
        <div ref={overlayRef} className="hl-layer" aria-hidden />
      </div>
    </div>
  )
})

export default PdfView
