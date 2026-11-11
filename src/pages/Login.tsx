import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { supabase, TERMS_VERSION } from '../lib/supabase'
import { useAuth } from '../lib/auth'

const CODES = ['+91', '+1', '+44', '+61', '+65', '+971', '+49', '+33']

export default function Login() {
  const { session } = useAuth()
  const loc = useLocation() as { state?: { from?: string } }
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin')
  const [name, setName] = useState('')
  const [code, setCode] = useState('+91')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null)

  if (session) return <Navigate to={loc.state?.from ?? '/'} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setMsg(null)
    setBusy(true)
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      } else if (mode === 'reset') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/settings`,
        })
        if (error) throw error
        setMsg({ kind: 'ok', text: 'Check your email for a link to set a new password.' })
      } else {
        const digits = phone.replace(/\D/g, '').replace(/^0+/, '')
        const e164 = `${code}${digits}`
        if (!/^[+][1-9][0-9]{7,14}$/.test(e164)) throw new Error('Please enter a valid phone number.')
        if (!agree) throw new Error('Please confirm you are 18+ and accept the Terms and Privacy Policy.')
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: {
              full_name: name.trim(),
              phone: e164,
              terms_version: TERMS_VERSION,
              is_adult: true,
              user_agent: navigator.userAgent,
            },
          },
        })
        if (error) throw error
        if (!data.session) setMsg({ kind: 'ok', text: 'Almost done: open the confirmation link we emailed you, then sign in.' })
      }
    } catch (err) {
      setMsg({ kind: 'error', text: err instanceof Error ? err.message : 'Something went wrong.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth">
      <section className="auth-intro">
        <h1>Your books, one shelf, every device.</h1>
        <p>Upload PDFs and EPUBs in one go, read on your laptop or phone, and always reopen right where you stopped.</p>
      </section>
      <form className="card auth-card" onSubmit={submit}>
        <h2>{mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create your account' : 'Reset password'}</h2>
        {mode === 'signup' && (
          <>
            <label>Full name<input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></label>
            <label>Phone number
              <div className="row gap-s">
                <select value={code} onChange={(e) => setCode(e.target.value)} aria-label="Country code">
                  {CODES.map((c) => <option key={c}>{c}</option>)}
                </select>
                <input required inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" autoComplete="tel-national" />
              </div>
            </label>
          </>
        )}
        <label>Email<input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
        {mode !== 'reset' && (
          <label>Password<input required type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} /></label>
        )}
        {mode === 'signup' && (
          <label className="check">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>I am 18 or older and I accept the <Link to="/terms" target="_blank">Terms</Link> and <Link to="/privacy" target="_blank">Privacy Policy</Link>.</span>
          </label>
        )}
        {msg && <p className={msg.kind === 'error' ? 'error' : 'ok'}>{msg.text}</p>}
        <button className="btn primary" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}
        </button>
        <div className="auth-switch">
          {mode !== 'signin' && <button type="button" className="link" onClick={() => setMode('signin')}>I have an account</button>}
          {mode !== 'signup' && <button type="button" className="link" onClick={() => setMode('signup')}>New here? Create an account</button>}
          {mode === 'signin' && <button type="button" className="link" onClick={() => setMode('reset')}>Forgot password?</button>}
        </div>
      </form>
    </div>
  )
}
