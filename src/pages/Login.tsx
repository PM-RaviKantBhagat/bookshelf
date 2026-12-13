import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { BookOpenCheck, Bookmark, Headphones, LibraryBig, MonitorSmartphone } from 'lucide-react'
import { OWNER } from '../content/legal'
import { LegalFooter } from '../App'

const CODES = ['+91', '+1', '+44', '+61', '+65', '+971', '+49', '+33']

export default function Login() {
  const { user, setUser } = useAuth()
  const loc = useLocation() as { state?: { from?: string } }
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin')
  const [name, setName] = useState('')
  const [code, setCode] = useState('+91')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [linkedin, setLinkedin] = useState('')
  const [password, setPassword] = useState('')
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // Bot trap: a hidden field people never see or fill, and the time the form has been open.
  const [website, setWebsite] = useState('')
  const [openedAt] = useState(() => Date.now())

  if (user) return <Navigate to={loc.state?.from ?? '/'} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (mode === 'signin') {
        setUser((await api.login(email, password, website)).user)
      } else if (mode === 'signup') {
        const digits = phone.replace(/\D/g, '').replace(/^0+/, '')
        const e164 = `${code}${digits}`
        if (!/^[+][1-9][0-9]{7,14}$/.test(e164)) throw new Error('Please enter a valid phone number.')
        if (!agree) throw new Error('Please confirm you are 18+ and accept the Terms and Privacy Policy.')
        const res = await api.signup({ full_name: name.trim(), email: email.trim(), phone: e164, linkedin_url: linkedin.trim(), password, agree, website, elapsed: Date.now() - openedAt })
        setUser(res.user)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth">
      <header className="auth-top">
        <Link to="/login" className="brand"><img src="/favicon.svg" alt="" width={36} height={36} /><span>Bookshelf</span></Link>
        <nav className="public-links"><Link to="/about">About</Link><button type="button" className="strong" onClick={() => { setMode('signin'); setError('') }}>Sign in</button></nav>
      </header>
      <div className="auth-body">
      <section className="auth-hero">
        <span className="pill teal"><LibraryBig size={15} /> Curated reading &amp; audio library</span>
        <h1>Your books, one shelf, every device.</h1>
        <p className="auth-lead">A hand-picked library you can read or listen to on your laptop or phone, and always reopen right where you stopped.</p>
        <ul className="auth-features">
          {[
            { icon: BookOpenCheck, t: 'Hand-picked library', d: 'Thoughtful fiction, essays and ideas, added as they are reviewed.' },
            { icon: MonitorSmartphone, t: 'Pick up where you stopped', d: 'Your page is saved and syncs between phone and laptop.' },
            { icon: Headphones, t: 'Listen with Indian voices', d: 'Natural read-aloud, with the sentence highlighted as you go.', teal: true },
            { icon: Bookmark, t: 'Bookmarks, likes and ratings', d: 'Save the passages you love and rate what you finish.' },
          ].map(({ icon: Icon, t, d, teal }) => (
            <li key={t}><span className={`tile ${teal ? 'teal' : ''}`}><Icon size={18} /></span><span><strong>{t}</strong><span>{d}</span></span></li>
          ))}
        </ul>
      </section>

      <section className="auth-form-side">
      {mode === 'reset' ? (
        <div className="auth-card">
          <h2>Forgot your password?</h2>
          <p className="muted">
            Email <a href={`mailto:${OWNER.email}?subject=Bookshelf password reset`}>{OWNER.email}</a> from the email address on your account, and you'll get a reset within 24 hours.
          </p>
          <button type="button" className="btn" onClick={() => setMode('signin')}>Back to sign in</button>
        </div>
      ) : (
        <form className="auth-card" onSubmit={submit}>
          <div className="hp-field" aria-hidden="true">
            <label>Website<input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} name="website" /></label>
          </div>
          <div className="segmented" role="tablist">
            <button type="button" role="tab" aria-selected={mode === 'signin'} className={mode === 'signin' ? 'active' : ''} onClick={() => { setMode('signin'); setError('') }}>Sign in</button>
            <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'active' : ''} onClick={() => { setMode('signup'); setError('') }}>Create account</button>
          </div>
          <div>
            <h2>{mode === 'signin' ? 'Welcome back' : 'Create your free account'}</h2>
            <p className="muted auth-sub">{mode === 'signin' ? 'Sign in to reopen your shelf right where you left off.' : 'Free to read and listen. It takes a minute.'}</p>
          </div>
          {mode === 'signup' && (
            <label>Full name<input required minLength={2} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></label>
          )}
          <label>Email<input required type="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
          {mode === 'signup' && (
            <>
              <label>Phone number
                <div className="row gap-s">
                  <select value={code} onChange={(e) => setCode(e.target.value)} aria-label="Country code">
                    {CODES.map((c) => <option key={c}>{c}</option>)}
                  </select>
                  <input required inputMode="tel" maxLength={16} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" autoComplete="tel-national" />
                </div>
              </label>
              <label><span>LinkedIn profile <span className="muted optional">(optional)</span></span>
                <input type="url" maxLength={200} value={linkedin} onChange={(e) => setLinkedin(e.target.value)} placeholder="https://www.linkedin.com/in/your-name" autoComplete="url" />
              </label>
            </>
          )}
          <label>Password
            <input required type="password" minLength={mode === 'signup' ? 10 : 1} maxLength={200} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
            {mode === 'signup' && <span className="muted hint">At least 10 characters, with letters and numbers.</span>}
          </label>
          {mode === 'signup' && (
            <label className="check">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span>I am 18 or older and I accept the <Link to="/terms" target="_blank">Terms</Link> and <Link to="/privacy" target="_blank">Privacy Policy</Link>.</span>
            </label>
          )}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn-accent big" disabled={busy || (mode === 'signup' && !agree)}>
            {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in to shelf' : 'Create account'}
          </button>
          <div className="auth-switch">
            {mode === 'signin' && <button type="button" className="link" onClick={() => { setMode('reset'); setError('') }}>Forgot password?</button>}
          </div>
        </form>
      )}
      </section>
      </div>
      <LegalFooter className="auth-footer" />
    </div>
  )
}
