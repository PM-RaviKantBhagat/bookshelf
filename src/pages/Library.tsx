import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, type Book, type Genre, type Progress } from '../lib/api'
import { useAuth } from '../lib/auth'
import { coverColor, timeAgo } from '../lib/format'
import BatchUpload from '../components/BatchUpload'
import EditBook from '../components/EditBook'

type Tab = 'mine' | 'library'

function Cover({ book, pct }: { book: Book; pct?: number }) {
  return (
    <div className="cover" style={{ background: coverColor(book.title) }}>
      <span className="cover-format">{book.format.toUpperCase()}</span>
      <span className="cover-title">{book.title}</span>
      {book.author && <span className="cover-author">{book.author}</span>}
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
  const [tab, setTab] = useState<Tab>('mine')
  const [genre, setGenre] = useState<string>('all')
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(true)
  const [showUpload, setShowUpload] = useState(false)
  const [editing, setEditing] = useState<Book | null>(null)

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

  const genreName = useMemo(() => Object.fromEntries(genres.map((g) => [g.slug, g.name])), [genres])

  const continueReading = useMemo(
    () => books
      .filter((b) => progress[b.id] && progress[b.id].pct < 98)
      .sort((a, b) => progress[b.id].updated_at.localeCompare(progress[a.id].updated_at))
      .slice(0, 6),
    [books, progress],
  )

  const tabBooks = books.filter((b) => (tab === 'mine' ? b.owner_id === uid : b.is_library && !b.is_hidden))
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

  return (
    <div className="library">
      <div className="row between wrap gap-s">
        <div>
          <h1>{firstName ? `Hi ${firstName}` : 'Your library'}</h1>
          <p className="muted">{books.filter((b) => b.owner_id === uid).length} books on your shelf</p>
        </div>
        <button className="btn primary" onClick={() => setShowUpload(true)}>+ Upload books</button>
      </div>

      {continueReading.length > 0 && (
        <section>
          <h2 className="section-title">Continue reading</h2>
          <div className="continue-row">
            {continueReading.map((b) => (
              <Link key={b.id} to={`/read/${b.id}`} className="continue-card">
                <Cover book={b} pct={progress[b.id].pct} />
                <div>
                  <strong>{b.title}</strong>
                  <span className="muted">{Math.round(progress[b.id].pct)}% · {timeAgo(progress[b.id].updated_at)}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="row between wrap gap-s">
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'mine'} className={tab === 'mine' ? 'active' : ''} onClick={() => { setTab('mine'); setGenre('all') }}>My shelf</button>
            <button role="tab" aria-selected={tab === 'library'} className={tab === 'library' ? 'active' : ''} onClick={() => { setTab('library'); setGenre('all') }}>Shared library</button>
          </div>
          <input className="search" type="search" placeholder="Search title or author" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>

        {genresInTab.size > 0 && (
          <div className="chips">
            <button className={genre === 'all' ? 'chip active' : 'chip'} onClick={() => setGenre('all')}>All</button>
            {genres.filter((g) => genresInTab.has(g.slug)).map((g) => (
              <button key={g.slug} className={genre === g.slug ? 'chip active' : 'chip'} onClick={() => setGenre(g.slug)}>{g.name}</button>
            ))}
          </div>
        )}

        {loading ? (
          <p className="muted">Loading your books…</p>
        ) : shown.length === 0 ? (
          <div className="empty">
            {tab === 'mine' ? (
              <>
                <h3>Your shelf is empty</h3>
                <p className="muted">Upload a few PDFs or EPUBs to start. You can pick several files at once.</p>
                <button className="btn primary" onClick={() => setShowUpload(true)}>Upload books</button>
              </>
            ) : (
              <>
                <h3>No shared books yet</h3>
                <p className="muted">Books the owner adds to the shared library will appear here.</p>
              </>
            )}
          </div>
        ) : (
          <div className="grid">
            {shown.map((b) => {
              const mine = b.owner_id === uid
              return (
                <article key={b.id} className="book">
                  <Link to={`/read/${b.id}`} aria-label={`Read ${b.title}`}><Cover book={b} pct={progress[b.id]?.pct} /></Link>
                  <div className="book-meta">
                    <Link to={`/read/${b.id}`} className="book-title">{b.title}</Link>
                    <span className="muted">{genreName[b.genre] ?? b.genre}{b.is_library && tab === 'mine' ? ' · Shared' : ''}</span>
                    {mine && (
                      <span className="book-actions">
                        <button className="link" onClick={() => setEditing(b)}>Edit</button>
                        <button className="link danger" onClick={() => remove(b)}>Delete</button>
                      </span>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>

      {showUpload && <BatchUpload genres={genres} onClose={() => setShowUpload(false)} onDone={load} />}
      {editing && <EditBook book={editing} genres={genres} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
    </div>
  )
}
