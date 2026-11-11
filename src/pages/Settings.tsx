import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { Smartphone } from 'lucide-react'
import { getTheme, setTheme, type ThemeChoice } from '../lib/theme'

const CODES = ['+91', '+1', '+44', '+61', '+65', '+971', '+49', '+33']

function splitPhone(p: string) {
  const code = [...CODES].sort((a, b) => b.length - a.length).find((c) => p.startsWith(c)) ?? '+91'
  return { code, rest: p.slice(code.length) }
}

export default function Settings() {
  const { user, setUser, signOut, isOwner } = useAuth()
  const nav = useNavigate()
  const initial = splitPhone(user?.phone ?? '')
  const [name, setName] = useState(user?.full_name ?? '')
  const [code, setCode] = useState(initial.code)
  const [phone, setPhone] = useState(initial.rest)
  const [linkedin, setLinkedin] = useState(user?.linkedin_url ?? '')
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [theme, setThemeState] = useState<ThemeChoice>(getTheme())

  const run = async (fn: () => Promise<string>) => {
    setMsg(null)
    setBusy(true)
    try {
      setMsg({ kind: 'ok', text: await fn() })
    } catch (e) {
      setMsg({ kind: 'error', text: e instanceof Error ? e.message : 'Something went wrong.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="settings">
      <h1>Account</h1>

      <section className="card form-grid">
        <h2>Your details</h2>
        <label>Full name<input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /></label>
        <label>Email<input value={user?.email ?? ''} disabled /></label>
        <label>Phone number
          <div className="row gap-s">
            <select value={code} onChange={(e) => setCode(e.target.value)} aria-label="Country code">
              {CODES.map((c) => <option key={c}>{c}</option>)}
            </select>
            <input inputMode="tel" value={phone} maxLength={16} onChange={(e) => setPhone(e.target.value)} />
          </div>
        </label>
        <label><span>LinkedIn profile <span className="muted optional">(optional)</span></span>
          <input type="url" value={linkedin} maxLength={200} onChange={(e) => setLinkedin(e.target.value)} placeholder="https://www.linkedin.com/in/your-name" />
        </label>
        <div>
          <button className="btn primary" disabled={busy} onClick={() => run(async () => {
            const res = await api.updateProfile({ full_name: name.trim(), phone: `${code}${phone.replace(/\D/g, '').replace(/^0+/, '')}`, linkedin_url: linkedin.trim() })
            setUser(res.user)
            return 'Your details are saved.'
          })}>Save details</button>
        </div>
      </section>

      <section className="card form-grid">
        <h2>Android app</h2>
        <p className="muted" style={{ margin: 0 }}>
          Install Bookshelf on your Android phone. Open this page on the phone, tap the button, then open the downloaded file.
          If Android asks, allow installing from your browser (Settings → Install unknown apps).
        </p>
        <div><a className="btn-primary" href="/downloads/bookshelf.apk" download="bookshelf.apk"><Smartphone size={18} /> Download for Android</a></div>
      </section>

      <section className="card form-grid">
        <h2>Appearance</h2>
        <div className="tabs" role="tablist" aria-label="Theme">
          {([['light', 'Light'], ['dark', 'Dark'], ['system', 'Match device']] as [ThemeChoice, string][]).map(([v, label]) => (
            <button key={v} role="tab" aria-selected={theme === v} className={theme === v ? 'active' : ''} onClick={() => { setTheme(v); setThemeState(v) }}>{label}</button>
          ))}
        </div>
      </section>

      <section className="card form-grid">
        <h2>Change password</h2>
        <label>Current password<input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" /></label>
        <label>New password<input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
          <span className="muted hint">At least 10 characters, with letters and numbers. Other devices will be signed out.</span>
        </label>
        <div>
          <button className="btn" disabled={busy} onClick={() => run(async () => {
            await api.changePassword(current, next)
            setCurrent('')
            setNext('')
            return 'Password updated. Other devices have been signed out.'
          })}>Update password</button>
        </div>
      </section>

      <section className="card">
        <h2>Delete account</h2>
        {isOwner ? (
          <p className="muted">The owner account can't be deleted from the app.</p>
        ) : (
          <>
            <p className="muted">
              This permanently erases your account, your reading progress, bookmarks and ratings. It can't be undone.
              See the <Link to="/privacy">Privacy Policy</Link> for what we keep for legal reasons.
            </p>
            <button className="btn danger" disabled={busy} onClick={() => {
              const typed = prompt('Type DELETE to permanently delete your account.')
              if (typed !== 'DELETE') return
              run(async () => {
                await api.deleteAccount()
                setUser(null)
                nav('/login')
                return 'Your account has been deleted.'
              })
            }}>Delete my account</button>
          </>
        )}
      </section>

      <div><button className="btn" onClick={signOut}>Sign out</button></div>
      {msg && <p className={msg.kind} role="status">{msg.text}</p>}
    </div>
  )
}
