import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BUCKET, supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { OWNER } from '../content/legal'

export default function Settings() {
  const { session, profile, signOut } = useAuth()
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  async function changePassword() {
    if (pw.length < 8) return setMsg('Password must be at least 8 characters.')
    const { error } = await supabase.auth.updateUser({ password: pw })
    setMsg(error ? error.message : 'Password updated.')
    setPw('')
  }

  async function deleteShelfData() {
    if (!session) return
    if (!confirm('Delete all your Bookshelf data? This removes every book you uploaded, your progress, bookmarks and ratings. It cannot be undone.')) return
    setBusy(true)
    const uid = session.user.id
    const { data: files } = await supabase.storage.from(BUCKET).list(uid, { limit: 1000 })
    if (files?.length) await supabase.storage.from(BUCKET).remove(files.map((f) => `${uid}/${f.name}`))
    await Promise.all([
      supabase.from('shelf_bookmarks').delete().eq('user_id', uid),
      supabase.from('shelf_progress').delete().eq('user_id', uid),
      supabase.from('shelf_reactions').delete().eq('user_id', uid),
    ])
    await supabase.from('shelf_books').delete().eq('owner_id', uid)
    setBusy(false)
    setMsg('Your Bookshelf data has been deleted.')
  }

  return (
    <div className="settings">
      <h1>Account</h1>
      <section className="card">
        <h2>Your details</h2>
        <dl className="details">
          <dt>Name</dt><dd>{profile?.full_name ?? '—'}</dd>
          <dt>Email</dt><dd>{session?.user.email}</dd>
          <dt>Phone</dt><dd>{profile?.phone ?? '—'}</dd>
        </dl>
        <p className="muted">To correct your details, email <a href={`mailto:${OWNER.email}`}>{OWNER.email}</a>.</p>
      </section>

      <section className="card">
        <h2>Change password</h2>
        <div className="row gap-s wrap">
          <input type="password" placeholder="New password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
          <button className="btn" onClick={changePassword}>Update</button>
        </div>
      </section>

      <section className="card">
        <h2>Your data</h2>
        <p className="muted">
          You can erase everything you've stored in Bookshelf below. To close your login account entirely, email{' '}
          <a href={`mailto:${OWNER.email}?subject=Delete my account`}>{OWNER.email}</a> and it will be erased within 30 days, as set out in the <Link to="/privacy">Privacy Policy</Link>.
        </p>
        <div className="row gap-s wrap">
          <button className="btn danger" onClick={deleteShelfData} disabled={busy}>{busy ? 'Deleting…' : 'Delete my Bookshelf data'}</button>
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </section>
      {msg && <p className="ok">{msg}</p>}
    </div>
  )
}
