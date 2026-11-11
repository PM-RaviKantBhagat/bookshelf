import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import ePub, { type Book as EpubBook, type Rendition, type NavItem } from 'epubjs'
import type { ReaderHandle, Theme, ViewProps } from './viewTypes'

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

  useEffect(() => { rendRef.current?.themes.select(theme) }, [theme])
  useEffect(() => { rendRef.current?.themes.fontSize(`${zoom}%`) }, [zoom])

  useImperativeHandle(ref, () => ({
    next: () => { rendRef.current?.next() },
    prev: () => { rendRef.current?.prev() },
    goto: (loc: string) => { rendRef.current?.display(loc) },
    // Text between the start and end of what's visible on screen.
    getText: async () => {
      const r = rendRef.current
      if (!r) return ''
      try {
        const loc = r.currentLocation() as unknown as { start: { cfi: string }; end: { cfi: string } }
        const start = r.getRange(loc.start.cfi)
        const end = r.getRange(loc.end.cfi)
        if (!start || !end) return ''
        const range = start.startContainer.ownerDocument!.createRange()
        range.setStart(start.startContainer, start.startOffset)
        range.setEnd(end.endContainer, end.endOffset)
        return range.toString().replace(/\s+/g, ' ').trim()
      } catch {
        return ''
      }
    },
    atEnd: () => {
      const loc = rendRef.current?.currentLocation() as unknown as { atEnd?: boolean } | undefined
      return !!loc?.atEnd
    },
  }), [])

  return <div ref={host} className={`epub-host theme-${theme}`} />
})

export default EpubView
