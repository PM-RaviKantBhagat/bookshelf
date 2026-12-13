import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, type Book, type Bookmark, type Reaction } from '../lib/api'
import { setCurrentBook } from '../lib/activity'
import { timeAgo } from '../lib/format'
import ListenBar from '../components/ListenBar'
import AiPanel from '../components/AiPanel'
import { AArrowDown, AArrowUp, ArrowLeft, Headphones, Sparkles, Maximize, MoveHorizontal, BookmarkPlus, ChevronLeft, ChevronRight, Flag, ListOrdered, SunMoon, ThumbsDown, ThumbsUp, X } from 'lucide-react'
import PdfView from '../components/PdfView'
import EpubView from '../components/EpubView'
import type { ReaderHandle, Theme } from '../components/viewTypes'

const prefKey = 'bookshelf.reader'
type Prefs = { theme: Theme; pdfZoom: number; epubFont: number; pdfFit: 'page' | 'width' }
const DEFAULTS: Prefs = { theme: 'light', pdfZoom: 100, epubFont: 100, pdfFit: 'page' }
function loadPrefs(): Prefs {
  try {
    const p = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(prefKey) ?? '{}') } as Prefs
    // Zoom used to be relative to page width; start everyone fresh at a fitted page.
    if (!('pdfFit' in JSON.parse(localStorage.getItem(prefKey) ?? '{}'))) p.pdfZoom = 100
    return p
  } catch {
    return DEFAULTS
  }
}

export default function Reader() {
  const { id } = useParams()
  const [book, setBook] = useState<Book | null>(null)
  const [data, setData] = useState<ArrayBuffer | null>(null)
  const [start, setStart] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([])
  const [reaction, setReaction] = useState<Reaction | null>(null)
  const [panel, setPanel] = useState(false)
  const [prefs, setPrefs] = useState(loadPrefs)
  const [loc, setLoc] = useState<{ location: string; pct: number; label: string } | null>(null)
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [reporting, setReporting] = useState(false)
  // Opened from the shelf's "Listen" button (?listen=1): show the listen bar straight away.
  const [listening, setListening] = useState(() => new URLSearchParams(window.location.search).get('listen') === '1')
  const [aiOpen, setAiOpen] = useState(false)
  const [reported, setReported] = useState(false)
  const view = useRef<ReaderHandle>(null)
  const pending = useRef<{ location: string; pct: number } | null>(null)
  const saveTimer = useRef<number | undefined>(undefined)

  // Load book, saved position, bookmarks, reaction, then the file itself.
  useEffect(() => {
    if (!id) return
    setCurrentBook(id)
    let alive = true
    ;(async () => {
      try {
        const res = await api.book(id)
        if (!alive) return
        setBook(res.book)
        setStart(res.progress?.location ?? null)
        setBookmarks(res.bookmarks)
        setReaction(res.reaction)
      } catch {
        if (alive) setError('This book could not be found, or you no longer have access to it.')
        return
      }
      try {
        const buf = await api.bookFile(id)
        if (alive) setData(buf)
      } catch {
        if (alive) setError('The book file could not be opened. Please check your connection and try again.')
      }
    })()
    return () => {
      alive = false
      setCurrentBook(null)
    }
  }, [id])

  useEffect(() => { localStorage.setItem(prefKey, JSON.stringify(prefs)) }, [prefs])

  const flush = useCallback(async () => {
    const p = pending.current
    if (!p || !id) return
    pending.current = null
    setSaved('saving')
    try {
      await api.saveProgress(id, p.location, Math.round(p.pct * 100) / 100)
      setSaved('saved')
    } catch {
      setSaved('idle')
    }
  }, [id])

  // Save position shortly after each page turn, and when leaving.
  const onLocation = useCallback((location: string, pct: number, label: string) => {
    setLoc({ location, pct, label })
    pending.current = { location, pct }
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(flush, 1200)
  }, [flush])

  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flush() }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
      window.clearTimeout(saveTimer.current)
      flush()
    }
  }, [flush])

  // Keyboard navigation for the page itself.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      if (e.key === 'ArrowRight' || e.key === 'PageDown') view.current?.next()
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') view.current?.prev()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  async function addBookmark() {
    if (!loc || !id) return
    const label = prompt('Name this bookmark (optional)', loc.label) ?? null
    if (label === null) return
    try {
      const { bookmark } = await api.addBookmark(id, { location: loc.location, pct: Math.round(loc.pct * 100) / 100, label: label.trim() || loc.label })
      setBookmarks((b) => [bookmark, ...b])
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Could not add the bookmark.')
      return
    }
    setPanel(true)
  }

  async function removeBookmark(bm: Bookmark) {
    await api.deleteBookmark(bm.id).catch(() => {})
    setBookmarks((b) => b.filter((x) => x.id !== bm.id))
  }

  async function react(patch: Partial<Reaction>) {
    if (!id || !reaction) return
    const next = { ...reaction, ...patch }
    setReaction(next)
    await api.react(id, next).catch(() => {})
  }

  if (error) {
    return (
      <div className="center reader-error">
        <p>{error}</p>
        <Link to="/" className="btn">Back to library</Link>
      </div>
    )
  }

  const isPdf = book?.format === 'pdf'
  const zoom = isPdf ? prefs.pdfZoom : prefs.epubFont
  const setZoom = (d: number) =>
    setPrefs((p) => (isPdf
      ? { ...p, pdfZoom: Math.min(250, Math.max(50, p.pdfZoom + d)) }
      : { ...p, epubFont: Math.min(200, Math.max(70, p.epubFont + d)) }))
  const nextTheme: Record<Theme, Theme> = { light: 'sepia', sepia: 'dark', dark: 'light' }
  const finished = (loc?.pct ?? 0) >= 98

  return (
    <div className={`reader theme-${prefs.theme}`}>
      <header className="reader-bar">
        <Link to="/" className="icon-btn" aria-label="Back to library"><ArrowLeft size={20} /></Link>
        <div className="reader-title">
          <strong>{book?.title ?? 'Loading…'}</strong>
          <span className="muted">{loc?.label}{saved === 'saved' ? ' · Saved' : saved === 'saving' ? ' · Saving…' : ''}</span>
        </div>
        <div className="reader-tools">
          <button className="icon-btn" onClick={() => setZoom(-10)} aria-label={isPdf ? 'Zoom out' : 'Smaller text'} title={isPdf ? 'Zoom out' : 'Smaller text'}><AArrowDown size={19} /></button>
          <span className="zoom-val">{zoom}%</span>
          <button className="icon-btn" onClick={() => setZoom(10)} aria-label={isPdf ? 'Zoom in' : 'Larger text'} title={isPdf ? 'Zoom in' : 'Larger text'}><AArrowUp size={19} /></button>
          {isPdf && (
            <button className="icon-btn" onClick={() => setPrefs((p) => ({ ...p, pdfFit: p.pdfFit === 'page' ? 'width' : 'page', pdfZoom: 100 }))}
              aria-label={prefs.pdfFit === 'page' ? 'Fit to width' : 'Fit whole page'} title={prefs.pdfFit === 'page' ? 'Fit to width (bigger text)' : 'Fit whole page'}>
              {prefs.pdfFit === 'page' ? <MoveHorizontal size={19} /> : <Maximize size={18} />}
            </button>
          )}
          <button className="icon-btn" onClick={() => setPrefs((p) => ({ ...p, theme: nextTheme[p.theme] }))} aria-label="Change reading theme" title={`Theme: ${prefs.theme}`}><SunMoon size={19} /></button>
          <button className={`icon-btn ${aiOpen ? 'on' : ''}`} onClick={() => { setAiOpen((v) => !v); setPanel(false) }} aria-label="AI summary and questions" title="Summary and Ask the book"><Sparkles size={19} /></button>
          <button className={`icon-btn listen-toggle ${listening ? 'on' : ''}`} onClick={() => setListening((v) => !v)} aria-label="Listen to this book" title="Listen (read aloud)"><Headphones size={19} /></button>
          <button className={`icon-btn ${reaction?.liked === true ? 'on' : ''}`} onClick={() => react({ liked: reaction?.liked === true ? null : true })} aria-label="Like this book" title="Like"><ThumbsUp size={18} /></button>
          <button className={`icon-btn ${reaction?.liked === false ? 'on' : ''}`} onClick={() => react({ liked: reaction?.liked === false ? null : false })} aria-label="Dislike this book" title="Not for me"><ThumbsDown size={18} /></button>
          <button className="icon-btn" onClick={addBookmark} disabled={!loc} aria-label="Add bookmark" title="Add bookmark"><BookmarkPlus size={19} /></button>
          <button className={`icon-btn ${panel ? 'on' : ''}`} onClick={() => { setPanel((v) => !v); setAiOpen(false) }} aria-label="Show bookmarks" title="Bookmarks"><ListOrdered size={19} /></button>
        </div>
      </header>

      <div className="reader-body">
        <div className="reader-stage">
          {!data || !book ? (
            <p className="muted center">Opening your book…</p>
          ) : isPdf ? (
            <PdfView ref={view} data={data} start={start} zoom={prefs.pdfZoom} theme={prefs.theme} fit={prefs.pdfFit} onLocation={onLocation} onReady={() => {}} />
          ) : (
            <EpubView ref={view} data={data} start={start} zoom={prefs.epubFont} theme={prefs.theme} onLocation={onLocation} onReady={() => {}} />
          )}
          <button className="tap-zone left" onClick={() => view.current?.prev()} aria-label="Previous page" />
          <button className="tap-zone right" onClick={() => view.current?.next()} aria-label="Next page" />
        </div>

        {aiOpen && book && (
          <AiPanel book={book} onClose={() => setAiOpen(false)} onPage={(p) => view.current?.goto(p)} />
        )}

        {panel && !aiOpen && (
          <aside className="bookmarks">
            <div className="row between">
              <h3>Bookmarks</h3>
              <button className="icon-btn" onClick={() => setPanel(false)} aria-label="Close bookmarks"><X size={18} /></button>
            </div>
            <button className="btn small" onClick={addBookmark} disabled={!loc}>+ Bookmark this page</button>
            {bookmarks.length === 0 ? (
              <p className="muted">No bookmarks yet. Your reading position is saved automatically.</p>
            ) : (
              <ul>
                {bookmarks.map((bm) => (
                  <li key={bm.id}>
                    <button className="bm-jump" onClick={() => { view.current?.goto(bm.location); setPanel(false) }}>
                      <strong>{bm.label || 'Bookmark'}</strong>
                      <span className="muted">{Math.round(bm.pct)}% · {timeAgo(bm.created_at)}</span>
                    </button>
                    <button className="link danger" onClick={() => removeBookmark(bm)} aria-label="Delete bookmark">Delete</button>
                  </li>
                ))}
              </ul>
            )}
            {book?.is_library && (
              <div className="report-box">
                {reported ? (
                  <p className="muted">Thanks. This book is hidden while the owner reviews your report.</p>
                ) : (
                  <button className="link danger" onClick={() => setReporting(true)}><Flag size={14} /> Report this book</button>
                )}
              </div>
            )}
            <div className="rate">
              <h3>Your rating</h3>
              <div className="stars" role="radiogroup" aria-label="Rate this book">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} role="radio" aria-checked={reaction?.rating === n} className={(reaction?.rating ?? 0) >= n ? 'star on' : 'star'}
                    onClick={() => react({ rating: reaction?.rating === n ? null : n })} aria-label={`${n} star${n > 1 ? 's' : ''}`}>★</button>
                ))}
              </div>
            </div>
          </aside>
        )}
      </div>

      {listening && data && <ListenBar view={view} location={loc?.location} onClose={() => setListening(false)} />}

      <footer className="reader-foot">
        <button className="btn small" onClick={() => view.current?.prev()}><ChevronLeft size={16} /> Prev</button>
        <div className="progress" aria-label={`${Math.round(loc?.pct ?? 0)}% read`}>
          <span style={{ width: `${loc?.pct ?? 0}%` }} />
        </div>
        <span className="muted pct">{Math.round(loc?.pct ?? 0)}%</span>
        <button className="btn small" onClick={() => view.current?.next()}>Next <ChevronRight size={16} /></button>
      </footer>

      {reporting && id && (
        <ReportDialog
          onClose={() => setReporting(false)}
          onSend={async (reason, details) => {
            await api.report(id, reason, details)
            setReporting(false)
            setReported(true)
          }}
        />
      )}

      {finished && !reaction?.rating && (
        <div className="finish-toast">
          <span>You've reached the end. How was it?</span>
          <div className="stars">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} className="star" onClick={() => react({ rating: n })} aria-label={`${n} stars`}>★</button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function ReportDialog({ onClose, onSend }: { onClose: () => void; onSend: (reason: string, details: string) => Promise<void> }) {
  const [reason, setReason] = useState('copyright')
  const [details, setDetails] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal report-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Report this book">
        <div className="modal-head">
          <h2>Report this book</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <label>Reason
          <select value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="copyright">It may break copyright</option>
            <option value="inappropriate">Inappropriate content</option>
            <option value="broken">The file is broken</option>
            <option value="other">Something else</option>
          </select>
        </label>
        <label>Details (optional)
          <textarea rows={4} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
        </label>
        <p className="fineprint">The book will be hidden from everyone until the owner reviews it. Rights holders can also email the owner from the Copyright page.</p>
        {err && <p className="error">{err}</p>}
        <div className="row end gap-s">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy} onClick={async () => {
            setBusy(true)
            try { await onSend(reason, details) } catch (e) { setErr(e instanceof Error ? e.message : 'Could not send the report.') } finally { setBusy(false) }
          }}>Send report</button>
        </div>
      </div>
    </div>
  )
}
