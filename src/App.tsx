import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { ChartNoAxesCombined, LibraryBig, LogOut, Moon, Sun, User, type LucideIcon } from 'lucide-react'
import { setTheme } from './lib/theme'
import { useAuth } from './lib/auth'
import { startActivityTracking, stopActivityTracking } from './lib/activity'
import Login from './pages/Login'
import Library from './pages/Library'
import Settings from './pages/Settings'
import LegalPage from './pages/Legal'

// Loaded on demand so the first screen opens fast on phones.
const Reader = lazy(() => import('./pages/Reader'))
const Dashboard = lazy(() => import('./pages/Dashboard'))

type Item = { to: string; label: string; icon: LucideIcon; end?: boolean }

function ThemeToggle({ withLabel }: { withLabel?: boolean }) {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')
  const flip = () => { setTheme(dark ? 'light' : 'dark'); setDark(!dark) }
  const Icon = dark ? Sun : Moon
  return withLabel ? (
    <button className="side-link" onClick={flip}><Icon size={19} strokeWidth={1.9} /><span>{dark ? 'Light mode' : 'Dark mode'}</span></button>
  ) : (
    <button className="icon-btn" onClick={flip} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}><Icon size={19} /></button>
  )
}

function Avatar({ name, size = 'md' }: { name?: string | null; size?: 'sm' | 'md' }) {
  const initial = (name || 'You').charAt(0).toUpperCase()
  return <span className={`avatar ${size}`} aria-hidden>{initial}</span>
}

export function LegalFooter({ className = '' }: { className?: string }) {
  return (
    <footer className={`legal-footer ${className}`}>
      <nav>
        <Link to="/terms">Terms</Link>
        <Link to="/privacy">Privacy</Link>
        <Link to="/copyright">Copyright</Link>
        <Link to="/contact">Contact</Link>
        <Link to="/about">About</Link>
      </nav>
      <span className="credit">
        © 2026 <a href="https://www.linkedin.com/in/ravikantbhagat/" target="_blank" rel="noopener noreferrer">Ravi Kant Bhagat</a>
        {' · '}
        <a href="https://firstbeamlabs.online/" target="_blank" rel="noopener noreferrer">Firstbeam Labs</a>
      </span>
    </footer>
  )
}

/** Top navigation on desktop; slim top bar + bottom tab bar on phones (Bookshelf Atelier). */
function Shell({ children }: { children: ReactNode }) {
  const { user, isOwner, signOut } = useAuth()
  const items: Item[] = [{ to: '/', label: 'Library', icon: LibraryBig, end: true }]
  if (isOwner) items.push({ to: '/dashboard', label: 'Dashboard', icon: ChartNoAxesCombined })
  items.push({ to: '/settings', label: 'Account', icon: User })

  if (!user) {
    return (
      <div className="public-shell">
        <header className="public-top">
          <Link to="/" className="brand"><img src="/favicon.svg" alt="" width={32} height={32} /><span>Bookshelf</span></Link>
          <nav className="public-links"><Link to="/about">About</Link><Link to="/login" className="strong">Sign in</Link></nav>
        </header>
        <main className="public-main">{children}</main>
        <LegalFooter className="public-footer" />
      </div>
    )
  }

  return (
    <div className="app-shell">
      <header className="topnav">
        <div className="topnav-inner">
          <Link to="/" className="brand" aria-label="Bookshelf home">
            <img src="/favicon.svg" alt="" width={36} height={36} />
            <span>Bookshelf</span>
          </Link>
          <nav className="topnav-links">
            {items.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `top-link ${isActive ? 'active' : ''}`}>{n.label}</NavLink>
            ))}
          </nav>
          <div className="topnav-right">
            <ThemeToggle />
            <Link to="/settings" className="profile-pill" aria-label="Account">
              <Avatar name={user.full_name} size="sm" />
              <span>{user.full_name?.split(' ')[0]}</span>
            </Link>
            <button className="icon-btn" onClick={signOut} aria-label="Sign out" title="Sign out"><LogOut size={19} /></button>
          </div>
        </div>
      </header>

      <header className="mobile-top">
        <Link to="/" className="brand" aria-label="Bookshelf home"><img src="/favicon.svg" alt="" width={28} height={28} /><span>Bookshelf</span></Link>
        <span className="row gap-s"><ThemeToggle /><Link to="/settings" aria-label="Account"><Avatar name={user.full_name} size="sm" /></Link></span>
      </header>

      <div className="content">
        <main className="page">{children}</main>
        <LegalFooter className="page-footer" />
      </div>

      <nav className="tabbar" style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}>
        {items.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end}>
            {({ isActive }) => (
              <span className={`tab ${isActive ? 'active' : ''}`}>
                <n.icon size={21} strokeWidth={isActive ? 2.3 : 1.8} />
                <span>{n.label}</span>
              </span>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

function RequireAuth({ children, owner }: { children: ReactNode; owner?: boolean }) {
  const { user, loading, isOwner } = useAuth()
  const loc = useLocation()
  if (loading) return <div className="center muted">Loading…</div>
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname }} replace />
  if (owner && !isOwner) return <Navigate to="/" replace />
  return <>{children}</>
}

export default function App() {
  const { user } = useAuth()

  useEffect(() => {
    if (user) startActivityTracking()
    else stopActivityTracking()
    return stopActivityTracking
  }, [user])

  return (
    <Suspense fallback={<div className="center muted">Loading…</div>}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/read/:id" element={<RequireAuth><Reader /></RequireAuth>} />
        <Route path="/" element={<RequireAuth><Shell><Library /></Shell></RequireAuth>} />
        <Route path="/dashboard" element={<RequireAuth owner><Shell><Dashboard /></Shell></RequireAuth>} />
        <Route path="/settings" element={<RequireAuth><Shell><Settings /></Shell></RequireAuth>} />
        {['terms', 'privacy', 'copyright', 'contact', 'about'].map((p) => (
          <Route key={p} path={`/${p}`} element={<Shell><LegalPage page={p} /></Shell>} />
        ))}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
