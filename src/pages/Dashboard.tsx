import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, type AdminBook, type AdminReport, type AdminSummary, type AdminUser } from '../lib/api'
import { downloadCsv, fmtDate, fmtMinutes, fmtSize, timeAgo } from '../lib/format'
import BarChart from '../components/BarChart'

type BookView = 'read' | 'liked' | 'disliked' | 'abandoned'

const VIEWS: { key: BookView; label: string; hint: string }[] = [
  { key: 'read', label: 'Most read', hint: 'Ranked by total reading time' },
  { key: 'liked', label: 'Most liked', hint: 'Likes, then average rating' },
  { key: 'disliked', label: 'Least liked', hint: 'Dislikes and ratings of 2 or below' },
  { key: 'abandoned', label: 'Abandoned', hint: 'Opened, under 20% read, untouched for 30+ days' },
]

const REASON: Record<string, string> = { copyright: 'Copyright', inappropriate: 'Inappropriate', broken: 'Broken file', other: 'Other' }
const FREE_STORAGE = 10 * 1024 * 1024 * 1024

export default function Dashboard() {
  const [summary, setSummary] = useState<AdminSummary | null>(null)
  const [users, setUsers] = useState<AdminUser[]>([])
  const [books, setBooks] = useState<AdminBook[]>([])
  const [reports, setReports] = useState<AdminReport[]>([])
  const [err, setErr] = useState('')
  const [q, setQ] = useState('')
  const [view, setView] = useState<BookView>('read')

  const load = useCallback(async () => {
    try {
      const [s, u, b, r] = await Promise.all([api.admin.summary(), api.admin.users(), api.admin.books(), api.admin.reports()])
      setSummary(s)
      setUsers(u.users)
      setBooks(b.books)
      setReports(r.reports)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not load the dashboard.')
    }
  }, [])

  useEffect(() => { load() }, [load])

  const shownUsers = users.filter((u) => !q || `${u.full_name} ${u.email} ${u.phone}`.toLowerCase().includes(q.toLowerCase()))
  const openReports = reports.filter((r) => r.status === 'open')

  const rankedBooks = useMemo(() => {
    const b = [...books]
    if (view === 'read') return b.filter((x) => x.reading_minutes > 0 || x.readers > 0).sort((a, c) => c.reading_minutes - a.reading_minutes)
    if (view === 'liked') return b.filter((x) => x.likes > 0 || (x.avg_rating ?? 0) >= 4).sort((a, c) => c.likes - a.likes || (c.avg_rating ?? 0) - (a.avg_rating ?? 0))
    if (view === 'disliked') return b.filter((x) => x.dislikes > 0 || (x.avg_rating !== null && x.avg_rating <= 2)).sort((a, c) => c.dislikes - a.dislikes || (a.avg_rating ?? 5) - (c.avg_rating ?? 5))
    return b.filter((x) => x.abandoned > 0).sort((a, c) => c.abandoned - a.abandoned)
  }, [books, view])

  async function resolve(r: AdminReport, action: 'restore' | 'remove') {
    const msg = action === 'remove'
      ? `Permanently delete "${r.book_title}" and its file? This can't be undone.`
      : `Put "${r.book_title}" back in the shared library?`
    if (!confirm(msg)) return
    try {
      await api.admin.resolveReport(r.id, action)
      load()
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Could not update the report.')
    }
  }

  async function toggleUser(u: AdminUser) {
    const suspend = u.status === 'active'
    if (!confirm(suspend ? `Suspend ${u.full_name}? They'll be signed out and can't log in until you reactivate them.` : `Reactivate ${u.full_name}?`)) return
    try {
      await api.admin.setUserStatus(u.user_id, suspend ? 'suspended' : 'active')
      load()
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Could not update the user.')
    }
  }

  if (err) return <div className="card"><h1>Dashboard</h1><p className="error">{err}</p></div>
  if (!summary) return <p className="muted">Loading dashboard…</p>

  const storagePct = Math.min(100, (summary.storage_bytes / FREE_STORAGE) * 100)
  const tiles = [
    { label: 'Users onboarded', value: summary.users, sub: `+${summary.new_users_7d} this week` },
    { label: 'Active this week', value: summary.active_users_7d, sub: summary.users ? `${Math.round((summary.active_users_7d / summary.users) * 100)}% of users` : '—' },
    { label: 'Books uploaded', value: summary.books, sub: `${summary.library_books} in shared library` },
    { label: 'Time in app', value: `${summary.total_hours}h`, sub: `${summary.reading_hours_7d}h reading this week` },
  ]

  return (
    <div className="dashboard">
      <div>
        <h1>Owner dashboard</h1>
        <p className="muted">Only you can see this page.</p>
      </div>

      {openReports.length > 0 && (
        <section className="card alert-card">
          <h2>{openReports.length} report{openReports.length > 1 ? 's' : ''} waiting for review</h2>
          <p className="muted">Reported books are hidden from everyone. Your policy promises acknowledgement within 24 hours and a decision within 15 days.</p>
          <ul className="report-list">
            {openReports.map((r) => (
              <li key={r.id}>
                <div>
                  <strong>{r.book_title}</strong>
                  <span className="muted block">{REASON[r.reason] ?? r.reason} · {r.reporter_name ?? 'Deleted user'} ({r.reporter_email ?? '—'}) · {timeAgo(r.created_at)}</span>
                  {r.details && <p className="report-details">“{r.details}”</p>}
                </div>
                <div className="row gap-s wrap">
                  <button className="btn small" onClick={() => resolve(r, 'restore')}>Restore</button>
                  <button className="btn small danger" onClick={() => resolve(r, 'remove')}>Remove book</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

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
        <div className="row between wrap gap-s">
          <h2>Storage used</h2>
          <span className="muted">{fmtSize(summary.storage_bytes)} of 10 GB free</span>
        </div>
        <div className="meter" role="meter" aria-valuenow={Math.round(storagePct)} aria-valuemin={0} aria-valuemax={100} aria-label="Storage used">
          <span style={{ width: `${storagePct}%` }} className={storagePct > 85 ? 'warn' : ''} />
        </div>
        <p className="fineprint">Uploads stop automatically at 9.5 GB so you never pass Cloudflare's free limit. Each user can store up to 1 GB.</p>
      </section>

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
                <tr><th>Book</th><th>Genre</th><th className="num">Readers</th><th className="num">Reading time</th><th className="num">Avg progress</th><th className="num">Finished</th><th className="num">Likes</th><th className="num">Dislikes</th><th className="num">Rating</th><th className="num">Abandoned</th></tr>
              </thead>
              <tbody>
                {rankedBooks.slice(0, 50).map((b) => (
                  <tr key={b.book_id}>
                    <td><strong>{b.title}</strong><span className="muted block">{b.author ?? '—'} · {b.is_library ? (b.is_hidden ? 'Shared library (hidden, reported)' : 'Shared library') : `Uploaded by ${b.uploader ?? 'unknown'}`}</span></td>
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
              name: u.full_name, email: u.email, phone: u.phone, linkedin: u.linkedin_url ?? '', status: u.status, joined: u.joined_at,
              last_seen: u.last_seen, minutes_in_app: u.total_minutes, minutes_reading: u.reading_minutes, uploaded: u.books_uploaded,
              storage_mb: Math.round(u.storage_bytes / 1048576), started: u.books_started, finished: u.books_finished,
            })))}>Export CSV</button>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Name</th><th>Email</th><th>Phone</th><th>LinkedIn</th><th>Joined</th><th>Last seen</th><th className="num">Time in app</th><th className="num">Reading</th><th className="num">Uploaded</th><th className="num">Started</th><th className="num">Finished</th><th>Status</th></tr>
            </thead>
            <tbody>
              {shownUsers.map((u) => (
                <tr key={u.user_id} className={u.status !== 'active' ? 'suspended' : ''}>
                  <td><strong>{u.full_name}</strong>{u.is_owner ? <span className="muted block">Owner</span> : null}</td>
                  <td><a href={`mailto:${u.email}`}>{u.email}</a></td>
                  <td><a href={`tel:${u.phone}`}>{u.phone}</a></td>
                  <td>{u.linkedin_url ? <a href={u.linkedin_url} target="_blank" rel="noreferrer noopener">Profile</a> : '—'}</td>
                  <td>{fmtDate(u.joined_at)}</td>
                  <td>{timeAgo(u.last_seen)}</td>
                  <td className="num">{fmtMinutes(Number(u.total_minutes))}</td>
                  <td className="num">{fmtMinutes(Number(u.reading_minutes))}</td>
                  <td className="num">{u.books_uploaded}<span className="muted block">{fmtSize(u.storage_bytes)}</span></td>
                  <td className="num">{u.books_started}</td>
                  <td className="num">{u.books_finished}</td>
                  <td>
                    {u.is_owner ? '—' : (
                      <button className={`btn small ${u.status === 'active' ? 'danger' : ''}`} onClick={() => toggleUser(u)}>
                        {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                      </button>
                    )}
                  </td>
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
