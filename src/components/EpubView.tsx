import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import ePub, { type Book as EpubBook, type Rendition, type NavItem } from 'epubjs'
import type { ReaderHandle, Theme, ViewProps } from './viewTypes'
import { buildModel, type TextModel } from '../lib/textmap'

type Piece = { node: Text; base: number }
type Marks = { sentence?: string; word?: string }
type RenditionExtras = {
  annotations: { highlight: (cfi: string, data?: object, cb?: () => void, cls?: string, styles?: object) => void; remove: (cfi: string, type: string) => void }
  getContents: () => unknown
}

const THEMES: Record<Theme, Record<string, Record<string, string>>> = {
  light: { body: { background: '#fffdf8', color: '#1d1b16' } },
  sepia: { body: { background: '#f4ead5', color: '#3b2f1e' } },
  dark: { body: { background: '#171a17', color: '#e6e1d6' }, a: { color: '#e0b25b' } },
}

function flatToc(items: NavItem[]): NavItem[] {
  return items.flatMap((i) => [i, ...flatToc(i.subitems ?? [])])
}

const EpubView = forwardRef<ReaderHandle, ViewProps>(function EpubView({ data, start, zoom, theme, onLocation, onReady }, ref) {
  const host = useRef<HTMLDivElement>(null)
  const bookRef = useRef<EpubBook | null>(null)
  const rendRef = useRef<Rendition | null>(null)
  const locsReady = useRef(false)
  const textRef = useRef<{ pieces: Piece[]; model: TextModel } | null>(null)
  const marks = useRef<Marks>({})
  const cb = useRef(onLocation)
  cb.current = onLocation

  useEffect(() => {
    if (!host.current) return
    const book = ePub(data.slice(0) as unknown as string)
    bookRef.current = book
    const rendition = book.renderTo(host.current, { width: '100%', height: '100%', flow: 'paginated', spread: 'auto', minSpreadWidth: 900, allowScriptedContent: false })
    rendRef.current = rendition
    Object.entries(THEMES).forEach(([name, styles]) => rendition.themes.register(name, styles))
    rendition.themes.select(theme)
    rendition.themes.fontSize(`${zoom}%`)

    let toc: NavItem[] = []
    book.loaded.navigation.then((nav) => { toc = flatToc(nav.toc) })

    rendition.on('relocated', (loc: { start: { cfi: string; href: string; percentage: number } }) => {
      const cfi = loc.start.cfi
      const pct = locsReady.current ? book.locations.percentageFromCfi(cfi) * 100 : (loc.start.percentage ?? 0) * 100
      const chapter = toc.find((t) => loc.start.href && t.href.split('#')[0].endsWith(loc.start.href.split('#')[0]))
      cb.current(cfi, Math.min(100, Math.max(0, pct)), chapter?.label?.trim() || `${Math.round(pct)}%`)
    })

    // Keyboard and swipe navigation from inside the book frame.
    rendition.on('keyup', (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') rendition.next()
      if (e.key === 'ArrowLeft') rendition.prev()
    })
    let sx = 0
    rendition.on('touchstart', (e: TouchEvent) => { sx = e.changedTouches[0].screenX })
    rendition.on('touchend', (e: TouchEvent) => {
      const dx = e.changedTouches[0].screenX - sx
      if (Math.abs(dx) > 50) {
        if (dx < 0) rendition.next()
        else rendition.prev()
      }
    })

    rendition.display(start || undefined).then(() => onReady())
    // Accurate percentages need a one-time pass over the book.
    book.ready
      .then(() => book.locations.generate(1200))
      .then(() => { locsReady.current = true })
      .catch(() => {})

    return () => {
      rendition.destroy()
      book.destroy()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  // Re-layout the book when its space changes (window resize, side panel opening).
  useEffect(() => {
    const el = host.current
    if (!el) return
    let t: number | undefined
    const ro = new ResizeObserver(() => {
      window.clearTimeout(t)
      t = window.setTimeout(() => {
        const r = rendRef.current as unknown as { resize?: (w?: number, h?: number) => void } | null
        const cs = getComputedStyle(el)
        const w = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
        const h = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)
        try { r?.resize?.(Math.floor(w), Math.floor(h)) } catch { /* not ready yet */ }
      }, 150)
    })
    ro.observe(el)
    return () => { ro.disconnect(); window.clearTimeout(t) }
  }, [])

  useEffect(() => { rendRef.current?.themes.select(theme) }, [theme])
  useEffect(() => { rendRef.current?.themes.fontSize(`${zoom}%`) }, [zoom])

  useImperativeHandle(ref, () => ({
    next: () => { rendRef.current?.next() },
    prev: () => { rendRef.current?.prev() },
    goto: (loc: string) => { rendRef.current?.display(loc) },
    // Text between the start and end of what's visible on screen.
    getText: async () => {
      const r = rendRef.current
      textRef.current = null
      if (!r) return ''
      try {
        const loc = r.currentLocation() as unknown as { start: { cfi: string }; end: { cfi: string } }
        const start = r.getRange(loc.start.cfi)
        const end = r.getRange(loc.end.cfi)
        if (!start || !end) return ''
        const doc = start.startContainer.ownerDocument!
        const range = doc.createRange()
        range.setStart(start.startContainer, start.startOffset)
        range.setEnd(end.endContainer, end.endOffset)
        // Collect the visible text nodes (clipped to the page) so the highlight can find them again.
        const pieces: Piece[] = []
        const strings: string[] = []
        const root = range.commonAncestorContainer.nodeType === Node.TEXT_NODE ? range.commonAncestorContainer.parentNode! : range.commonAncestorContainer
        const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT)
        for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
          if (!range.intersectsNode(n)) continue
          const from = n === range.startContainer ? range.startOffset : 0
          const to = n === range.endContainer ? range.endOffset : n.data.length
          if (to <= from) continue
          pieces.push({ node: n, base: from })
          strings.push(n.data.slice(from, to))
        }
        const model = buildModel(strings)
        textRef.current = { pieces, model }
        return model.text
      } catch {
        return ''
      }
    },
    highlight: (start, end, wordStart, wordEnd) => {
      const r = rendRef.current as unknown as (Rendition & RenditionExtras) | null
      if (!r) return
      const clear = (k: keyof Marks) => {
        const cfi = marks.current[k]
        if (cfi) { try { r.annotations.remove(cfi, 'highlight') } catch { /* page changed */ } }
        marks.current[k] = undefined
      }
      const t = textRef.current
      const contents = r.getContents() as unknown
      const c = (Array.isArray(contents) ? contents[0] : contents) as { cfiFromRange: (r: Range) => string } | undefined
      const mark = (k: keyof Marks, a: number, b: number, cls: string, fill: string, opacity: string) => {
        clear(k)
        if (!t || !c || a < 0 || b <= a) return
        const first = t.pieces[t.model.seg[a]]
        const lastIdx = Math.min(b, t.model.text.length) - 1
        const last = t.pieces[t.model.seg[lastIdx]]
        if (!first || !last) return
        const range = first.node.ownerDocument!.createRange()
        range.setStart(first.node, first.base + t.model.off[a])
        range.setEnd(last.node, last.base + t.model.off[lastIdx] + 1)
        const cfi = c.cfiFromRange(range)
        r.annotations.highlight(cfi, {}, undefined, cls, { fill, 'fill-opacity': opacity, 'mix-blend-mode': 'multiply' })
        marks.current[k] = cfi
      }
      if (start < 0) { clear('sentence'); clear('word'); return }
      mark('sentence', start, end, 'hl-sentence-epub', '#5b3fd9', '0.16')
      if (wordStart !== undefined && wordEnd !== undefined) mark('word', wordStart, wordEnd, 'hl-word-epub', '#f0703c', '0.45')
      else clear('word')
    },
    atEnd: () => {
      const loc = rendRef.current?.currentLocation() as unknown as { atEnd?: boolean } | undefined
      return !!loc?.atEnd
    },
  }), [])

  return <div ref={host} className={`epub-host theme-${theme}`} />
})

export default EpubView
