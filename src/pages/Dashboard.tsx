import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { downloadCsv, fmtDate, fmtMinutes, timeAgo } from '../lib/format'
import BarChart from '../components/BarChart'

type Summary = {
  users: number
  new_users_7d: number
  active_users_7d: number
  books: number
  library_books: number
  total_hours: number
  reading_hours_7d: number
  daily: { day: string; minutes: number; signups: number }[]
  genres: { name: string; books: number; seconds: number }[]
}
type UserRow = {
  user_id: string; full_name: string | null; email: string; phone: string | null; joined_at: string; last_seen: string
  total_minutes: number; reading_minutes: number; books_uploaded: number; books_started: number; books_finished: number
}
type BookRow = {
  book_id: string; title: string; author: string | null; genre: string; is_library: boolean; uploader: string; created_at: string
  readers: number; reading_minutes: number; avg_pct: number; finished: number; abandoned: number
  likes: number; dislikes: number; avg_rating: number | null; ratings: number
}
type BookView = 'read' | 'liked' | 'disliked' | 'abandoned'

const VIEWS: { key: BookView; label: string; hint: string }[] = [
  { key: 'read', label: 'Most read', hint: 'Ranked by total reading time' },
  { key: 'liked', label: 'Most liked', hint: 'Likes, then average rating' },
  { key: 'disliked', label: 'Least liked', hint: 'Dislikes and ratings of 2 or below' },
  { key: 'abandoned', label: 'Abandoned', hint: 'Opened, under 20% read, untouched for 30+ days' },
]

export default function Dashboard() {
  const [summary, setSummary] = useState<Summary | null>(null)
  const [users, setUsers] = useState<UserRow[]>([])
  const [books, setBooks] = useState<BookRow[]>([])
  const [err, setErr] = useState('')
  const [q, setQ] = useState('')
  const [view, setView] = useState<BookView>('read')

  useEffect(() => {
    Promise.all([
      supabase.rpc('shelf_admin_summary'),
      supabase.rpc('shelf_admin_users'),
      supabase.rpc('shelf_admin_books'),
    ]).then(([s, u, b]) => {
      const e = s.error || u.error || b.error
      if (e) return setErr(e.message)
      setSummary(s.data as Summary)
      setUsers((u.data as UserRow[]) ?? [])
      setBooks((b.data as BookRow[]) ?? [])
    })
  }, [])

  const shownUsers = users.filter((u) => !q || `${u.full_name} ${u.email} ${u.phone}`.toLowerCase().includes(q.toLowerCase()))

  const rankedBooks = useMemo(() => {
    const b = [...books]
    if (view === 'read') return b.filter((x) => x.reading_minutes > 0 || x.readers > 0).sort((a, c) => c.reading_minutes - a.reading_minutes)
    if (view === 'liked') return b.filter((x) => x.likes > 0 || (x.avg_rating ?? 0) >= 4).sort((a, c) => c.likes - a.likes || (c.avg_rating ?? 0) - (a.avg_rating ?? 0))
    if (view === 'disliked') return b.filter((x) => x.dislikes > 0 || (x.avg_rating !== null && x.avg_rating <= 2)).sort((a, c) => c.dislikes - a.dislikes || (a.avg_rating ?? 5) - (c.avg_rating ?? 5))
    return b.filter((x) => x.abandoned > 0).sort((a, c) => c.abandoned - a.abandoned)
  }, [books, view])

  if (err) return <div className="card"><h1>Dashboard</h1><p className="error">{err}</p></div>
  if (!summary) return <p className="muted">Loading dashboard…</p>

  const tiles = [
    { label: 'Users onboarded', value: summary.users, sub: `+${summary.new_users_7d} this week` },
    { label: 'Active this week', value: summary.active_users_7d, sub: summary.users ? `${Math.round((summary.active_users_7d / summary.users) * 100)}% of users` : '—' },
    { label: 'Books uploaded', value: summary.books, sub: `${summary.library_books} in shared library` },
    { label: 'Time in app', value: `${summary.total_hours}h`, sub: `${summary.reading_hours_7d}h reading this week` },
  ]

  return (
    <div className="dashboard">
      <div className="row between wrap gap-s">
        <div>
          <h1>Owner dashboard</h1>
          <p className="muted">Only you can see this page. Updated {new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}.</p>
        </div>
      </div>

      <div className="tiles">
        {tiles.map((t) => (
          <div key={t.label} className="tile">
            <span className="tile-label">{t.label}</span>
            <span className="tile-value">{t.value}</span>
            <span className="muted">{t.sub}</span>
          </div>
        ))}
      </div>

      <section className="card">
        <h2>Time spent per day, last 30 days</h2>
        <p className="muted">Minutes in the app across all users (India time).</p>
        <BarChart label="Minutes per day" unit="min" data={summary.daily.map((d) => ({ x: d.day, y: Number(d.minutes) }))} />
      </section>

      <section className="card">
        <div className="row between wrap gap-s">
          <h2>Books</h2>
          <div className="tabs" role="tablist">
            {VIEWS.map((v) => (
              <button key={v.key} role="tab" aria-selected={view === v.key} className={view === v.key ? 'active' : ''} onClick={() => setView(v.key)}>{v.label}</button>
            ))}
          </div>
        </div>
        <p className="muted">{VIEWS.find((v) => v.key === view)!.hint}</p>
        {rankedBooks.length === 0 ? (
          <p className="muted">Nothing here yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Book</th><th>Genre</th><th className="num">Readers</th><th className="num">Reading time</th><th className="num">Avg progress</th><th className="num">Finished</th><th className="num">👍</th><th className="num">👎</th><th className="num">Rating</th><th className="num">Abandoned</th></tr>
              </thead>
              <tbody>
                {rankedBooks.slice(0, 50).map((b) => (
                  <tr key={b.book_id}>
                    <td><strong>{b.title}</strong><span className="muted block">{b.author ?? '—'} · {b.is_library ? 'Shared library' : `Uploaded by ${b.uploader}`}</span></td>
                    <td>{b.genre}</td>
                    <td className="num">{b.readers}</td>
                    <td className="num">{fmtMinutes(Number(b.reading_minutes))}</td>
                    <td className="num">{Number(b.avg_pct)}%</td>
                    <td className="num">{b.finished}</td>
                    <td className="num">{b.likes}</td>
                    <td className="num">{b.dislikes}</td>
                    <td className="num">{b.avg_rating ? `${b.avg_rating} (${b.ratings})` : '—'}</td>
                    <td className="num">{b.abandoned}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <h2>Genres</h2>
        {summary.genres.length === 0 ? <p className="muted">No books yet.</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Genre</th><th className="num">Books</th><th className="num">Reading time</th></tr></thead>
              <tbody>
                {summary.genres.map((g) => (
                  <tr key={g.name}><td>{g.name}</td><td className="num">{g.books}</td><td className="num">{fmtMinutes(Number(g.seconds) / 60)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <div className="row between wrap gap-s">
          <h2>Users ({users.length})</h2>
          <div className="row gap-s">
            <input className="search" type="search" placeholder="Search name, email, phone" value={q} onChange={(e) => setQ(e.target.value)} />
            <button className="btn small" onClick={() => downloadCsv('bookshelf-users.csv', users.map((u) => ({
              name: u.full_name, email: u.email, phone: u.phone, joined: u.joined_at, last_seen: u.last_seen,
              minutes_in_app: u.total_minutes, minutes_reading: u.reading_minutes, uploaded: u.books_uploaded,
              started: u.books_started, finished: u.books_finished,
            })))}>Export CSV</button>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Name</th><th>Email</th><th>Phone</th><th>Joined</th><th>Last seen</th><th className="num">Time in app</th><th className="num">Reading</th><th className="num">Uploaded</th><th className="num">Started</th><th className="num">Finished</th></tr>
            </thead>
            <tbody>
              {shownUsers.map((u) => (
                <tr key={u.user_id}>
                  <td><strong>{u.full_name ?? '—'}</strong></td>
                  <td><a href={`mailto:${u.email}`}>{u.email}</a></td>
                  <td>{u.phone ? <a href={`tel:${u.phone}`}>{u.phone}</a> : '—'}</td>
                  <td>{fmtDate(u.joined_at)}</td>
                  <td>{timeAgo(u.last_seen)}</td>
                  <td className="num">{fmtMinutes(Number(u.total_minutes))}</td>
                  <td className="num">{fmtMinutes(Number(u.reading_minutes))}</td>
                  <td className="num">{u.books_uploaded}</td>
                  <td className="num">{u.books_started}</td>
                  <td className="num">{u.books_finished}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fineprint">Personal data shown here is covered by the Privacy Policy. Use it only to run and support Bookshelf.</p>
      </section>
    </div>
  )
}
