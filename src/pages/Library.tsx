import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, type Book, type Genre, type Progress } from '../lib/api'
import { useAuth } from '../lib/auth'
import { coverGradient, timeAgo } from '../lib/format'
import { BookOpen, Headphones, Mail, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { OWNER } from '../content/legal'
import BatchUpload from '../components/BatchUpload'
import EditBook from '../components/EditBook'

type Tab = 'mine' | 'library'

function Cover({ book, pct, version }: { book: Book; pct?: number; version?: number }) {
  const [failed, setFailed] = useState(false)
  const showImage = book.has_cover && !failed
  return (
    <div className={`cover ${showImage ? 'has-image' : ''}`} style={showImage ? undefined : { background: coverGradient(book.title) }}>
      {showImage ? (
        <img src={api.coverUrl(book.id, version)} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
      ) : (
        <>
          <span className="cover-format">{book.format.toUpperCase()}</span>
          <span className="cover-title">{book.title}</span>
          {book.author && <span className="cover-author">{book.author}</span>}
        </>
      )}
      {pct !== undefined && pct > 0 && (
        <span className="cover-progress" aria-label={`${Math.round(pct)}% read`}><span style={{ width: `${pct}%` }} /></span>
      )}
    </div>
  )
}

export default function Library() {
  const { user } = useAuth()
  const uid = user!.id
  const [books, setBooks] = useState<Book[]>([])
  const [genres, setGenres] = useState<Genre[]>([])
  const [progress, setProgress] = useState<Record<string, Progress>>({})
  const isOwner = !!user?.is_owner
  const [tab, setTab] = useState<Tab>(isOwner ? 'mine' : 'library')
  const [genre, setGenre] = useState<string>('all')
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(true)
  const [showUpload, setShowUpload] = useState(false)
  const [editing, setEditing] = useState<Book | null>(null)
  const [coverVersion, setCoverVersion] = useState<Record<string, number>>({})
  const [coverJob, setCoverJob] = useState<{ done: number; total: number } | null>(null)
  const coverJobRunning = useRef(false)
  const [textJob, setTextJob] = useState<{ done: number; total: number } | null>(null)
  const textJobRunning = useRef(false)

  const load = useCallback(async () => {
    try {
      const [b, g] = await Promise.all([api.books(), api.genres()])
      setBooks(b.books)
      setGenres(g.genres)
      setProgress(Object.fromEntries(b.progress.map((x) => [x.book_id!, x])))
    } catch { /* shown as empty */ }
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  // Books without a cover get one made automatically: page 1 of a PDF, or the EPUB's own cover.
  // Only for books this person may change (their uploads; the owner also does shared books).
  useEffect(() => {
    if (loading || coverJobRunning.current) return
    const candidates = isOwner ? books.filter((b) => !b.has_cover) : []
    if (!candidates.length) return
    coverJobRunning.current = true
    import('../lib/covers').then(({ fillMissingCovers, needsCover }) => {
      const missing = needsCover(candidates)
      if (!missing.length) return
      setCoverJob({ done: 0, total: missing.length })
      return fillMissingCovers(missing, (id, made, done, total) => {
        setCoverJob({ done, total })
        if (made) {
          setBooks((prev) => prev.map((b) => (b.id === id ? { ...b, has_cover: true } : b)))
          setCoverVersion((v) => ({ ...v, [id]: Date.now() }))
        }
      })
    }).finally(() => {
      setCoverJob(null)
      coverJobRunning.current = false
    })
  }, [books, loading, isOwner])

  // After covers, prepare each book's text for AI summaries and "Ask the book" (owner only, once per book).
  useEffect(() => {
    if (!isOwner || loading || coverJob || coverJobRunning.current || textJobRunning.current) return
    const todo = books.filter((b) => b.text_status === 'none' || b.text_status === 'processing')
    if (!todo.length) return
    textJobRunning.current = true
    setTextJob({ done: 0, total: todo.length })
    import('../lib/booktext').then(async ({ prepareText }) => {
      let done = 0
      for (const b of todo) {
        try {
          await Promise.race([prepareText(b), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 180_000))])
        } catch { /* skipped; tried again next visit */ }
        done++
        setTextJob({ done, total: todo.length })
      }
    }).finally(() => {
      setTextJob(null)
      load()
    })
  }, [books, loading, coverJob, isOwner, load])

  const genreName = useMemo(() => Object.fromEntries(genres.map((g) => [g.slug, g.name])), [genres])

  const continueReading = useMemo(
    () => books
      .filter((b) => progress[b.id] && progress[b.id].pct < 98)
      .sort((a, b) => progress[b.id].updated_at.localeCompare(progress[a.id].updated_at))
      .slice(0, 6),
    [books, progress],
  )

  const tabBooks = books.filter((b) => (!isOwner ? (b.is_library && !b.is_hidden) || b.owner_id === uid : tab === 'mine' ? b.owner_id === uid : b.is_library && !b.is_hidden))
  const genresInTab = new Set(tabBooks.map((b) => b.genre))
  const shown = tabBooks.filter((b) =>
    (genre === 'all' || b.genre === genre) &&
    (!q || `${b.title} ${b.author ?? ''}`.toLowerCase().includes(q.toLowerCase())),
  )

  async function remove(book: Book) {
    if (!confirm(`Delete "${book.title}"? This removes the file, your progress and bookmarks. It cannot be undone.`)) return
    try {
      await api.deleteBook(book.id)
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Could not delete the book.')
    }
    load()
  }

  const firstName = user?.full_name?.split(' ')[0]
  const requestLink = `mailto:${OWNER.email}?subject=${encodeURIComponent('Book request for Bookshelf')}&body=${encodeURIComponent('Book title:\nAuthor:\nWhy I would like it:\n\nIf you are attaching the book, please confirm it is yours to share, public domain, or openly licensed.')}`

  return (
    <div className="library">
      <div className="row between wrap gap-s lib-head">
        <div>
          <h1>{continueReading.length > 0 ? 'Pick up where you stopped' : firstName ? `Welcome, ${firstName}` : 'Your library'}</h1>
          <p className="muted">{(() => {
            const n = isOwner ? books.filter((b) => b.owner_id === uid).length : tabBooks.length
            return isOwner ? `${n} book${n === 1 ? '' : 's'} on your shelf` : `${n} book${n === 1 ? '' : 's'} to read or listen to`
          })()}</p>
        </div>
        {isOwner ? (
          <button className="btn-accent" onClick={() => setShowUpload(true)}><Plus size={18} /> Upload books</button>
        ) : (
          <a className="btn-ghost" href={requestLink}><Mail size={18} /> Request a book</a>
        )}
      </div>

      {coverJob && (
        <p className="cover-job" role="status">
          <span className="spinner" aria-hidden /> Adding book covers… {coverJob.done} of {coverJob.total}
        </p>
      )}
      {textJob && (
        <p className="cover-job" role="status">
          <span className="spinner" aria-hidden /> Preparing books for AI summaries… {textJob.done} of {textJob.total}
        </p>
      )}

      {continueReading.length > 0 && (() => {
        const b = continueReading[0]
        const p = progress[b.id]
        return (
          <section className="hero-card card">
            <Link to={`/read/${b.id}`} className="hero-cover" aria-label={`Continue reading ${b.title}`}>
              <Cover book={b} version={coverVersion[b.id]} />
            </Link>
            <div className="hero-text">
              <div className="hero-meta">
                <span className="pill teal">{genreName[b.genre] ?? b.genre}</span>
                <span className="mono">{Math.round(p.pct)}% read · {timeAgo(p.updated_at)}</span>
              </div>
              <h2 className="hero-title">{b.title}</h2>
              {b.author && <p className="muted hero-author">By {b.author}</p>}
              <span className="bar hero-bar"><span style={{ width: `${p.pct}%` }} /></span>
              <span className="mono muted">{Math.round(p.pct)}% done · {Math.max(0, 100 - Math.round(p.pct))}% to go</span>
            </div>
            <div className="hero-actions">
              <Link to={`/read/${b.id}`} className="btn-accent"><BookOpen size={18} /> Continue reading</Link>
              <Link to={`/read/${b.id}?listen=1`} className="btn-teal"><Headphones size={18} /> Listen</Link>
            </div>
          </section>
        )
      })()}

      {continueReading.length > 1 && (
        <section>
          <h2 className="section-title">Also in progress</h2>
          <div className="continue-row">
            {continueReading.slice(1).map((b) => (
              <Link key={b.id} to={`/read/${b.id}`} className="continue-card">
                <Cover book={b} pct={progress[b.id].pct} version={coverVersion[b.id]} />
                <div className="continue-text">
                  <strong>{b.title}</strong>
                  <span className="bar"><span style={{ width: `${progress[b.id].pct}%` }} /></span>
                  <span className="muted mono">{Math.round(progress[b.id].pct)}% · {timeAgo(progress[b.id].updated_at)}</span>
                </div>
                <span className="btn-ghost small resume"><BookOpen size={16} /> Resume</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="row between wrap gap-s">
          {isOwner ? (
            <div className="tabs" role="tablist">
              <button role="tab" aria-selected={tab === 'mine'} className={tab === 'mine' ? 'active' : ''} onClick={() => { setTab('mine'); setGenre('all') }}>All my books</button>
              <button role="tab" aria-selected={tab === 'library'} className={tab === 'library' ? 'active' : ''} onClick={() => { setTab('library'); setGenre('all') }}>Shared with readers</button>
            </div>
          ) : (
            <div>
              <h2 className="library-title">Hand-picked for your shelf</h2>
              <p className="muted shelf-sub">Every title can be read in full or listened to with Indian voices.</p>
            </div>
          )}
          <div className="search-wrap"><Search size={17} /><input className="search" type="search" placeholder="Search title or author" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        </div>

        {genresInTab.size > 0 && (
          <div className="chips">
            <button className={genre === 'all' ? 'chip active' : 'chip'} onClick={() => setGenre('all')}>All books</button>
            {genres.filter((g) => genresInTab.has(g.slug)).map((g) => (
              <button key={g.slug} className={genre === g.slug ? 'chip active' : 'chip'} onClick={() => setGenre(g.slug)}>{g.name}</button>
            ))}
          </div>
        )}

        {loading ? (
          <p className="muted">Loading your books…</p>
        ) : shown.length === 0 ? (
          <div className="empty">
            {isOwner && tab === 'mine' ? (
              <>
                <BookOpen className="empty-icon" />
                <h3>Your shelf is empty</h3>
                <p className="muted">Upload a few PDFs or EPUBs to start. You can pick several files at once.</p>
                <button className="btn-accent" onClick={() => setShowUpload(true)}><Plus size={18} /> Upload books</button>
              </>
            ) : isOwner ? (
              <>
                <h3>Nothing shared with readers yet</h3>
                <p className="muted">Tick "Show in the shared library" when uploading or editing a book you have the right to share.</p>
              </>
            ) : (
              <>
                <BookOpen className="empty-icon" />
                <h3>{q || genre !== 'all' ? 'No books match' : 'New books are on the way'}</h3>
                <p className="muted">Looking for a particular book? Ask for it and the owner will review it.</p>
                <a className="btn-primary" href={requestLink}><Mail size={18} /> Request a book</a>
              </>
            )}
          </div>
        ) : (
          <div className="grid">
            {shown.map((b) => {
              const canManage = isOwner
              return (
                <article key={b.id} className="book card">
                  <Link to={`/read/${b.id}`} aria-label={`Read ${b.title}`}><Cover book={b} pct={progress[b.id]?.pct} version={coverVersion[b.id]} /></Link>
                  <div className="book-meta">
                    <Link to={`/read/${b.id}`} className="book-title">{b.title}</Link>
                    {b.author && <span className="book-author">{b.author}</span>}
                    <span className="muted book-genre">{genreName[b.genre] ?? b.genre}{isOwner && b.is_library && tab === 'mine' ? ' · Shared' : ''}{progress[b.id]?.pct ? <span className="mono"> · {Math.round(progress[b.id].pct)}%</span> : null}</span>
                    {canManage && (
                      <span className="book-actions">
                        <button className="chip-btn" onClick={() => setEditing(b)} aria-label={`Edit ${b.title}`}><Pencil size={14} /> Edit</button>
                        <button className="chip-btn danger" onClick={() => remove(b)} aria-label={`Delete ${b.title}`}><Trash2 size={14} /></button>
                      </span>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>

      {isOwner && showUpload && <BatchUpload genres={genres} onClose={() => setShowUpload(false)} onDone={load} />}
      {isOwner && editing && <EditBook book={editing} genres={genres} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
    </div>
  )
}
