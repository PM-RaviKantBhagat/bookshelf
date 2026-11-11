import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './lib/auth'
import { startActivityTracking, stopActivityTracking } from './lib/activity'
import Login from './pages/Login'
import Library from './pages/Library'
import Settings from './pages/Settings'
import LegalPage from './pages/Legal'

// Loaded on demand so the first screen opens fast on phones.
const Reader = lazy(() => import('./pages/Reader'))
const Dashboard = lazy(() => import('./pages/Dashboard'))

function Shell({ children }: { children: ReactNode }) {
  const { session, isOwner, signOut } = useAuth()
  return (
    <div className="shell">
      <header className="topbar">
        <Link to="/" className="brand">
          <img src="/favicon.svg" alt="" width={28} height={28} />
          <span>Bookshelf</span>
        </Link>
        {session && (
          <nav className="nav">
            <NavLink to="/" end>Library</NavLink>
            {isOwner && <NavLink to="/dashboard">Dashboard</NavLink>}
            <NavLink to="/settings">Account</NavLink>
            <button className="link" onClick={signOut}>Sign out</button>
          </nav>
        )}
      </header>
      <main className="main">{children}</main>
      <footer className="footer">
        <span>© 2026 Ravi Kant Bhagat. All rights reserved.</span>
        <nav>
          <Link to="/terms">Terms</Link>
          <Link to="/privacy">Privacy</Link>
          <Link to="/copyright">Copyright</Link>
          <Link to="/contact">Contact</Link>
          <Link to="/about">About</Link>
        </nav>
      </footer>
    </div>
  )
}

function RequireAuth({ children, owner }: { children: ReactNode; owner?: boolean }) {
  const { session, loading, profile, isOwner } = useAuth()
  const loc = useLocation()
  if (loading) return <div className="center muted">Loading…</div>
  if (!session) return <Navigate to="/login" state={{ from: loc.pathname }} replace />
  if (owner && !profile) return <div className="center muted">Loading…</div>
  if (owner && !isOwner) return <Navigate to="/" replace />
  return <>{children}</>
}

export default function App() {
  const { session } = useAuth()

  useEffect(() => {
    if (session) startActivityTracking()
    else stopActivityTracking()
    return stopActivityTracking
  }, [session])

  return (
    <Suspense fallback={<div className="center muted">Loading…</div>}>
    <Routes>
      <Route path="/login" element={<Shell><Login /></Shell>} />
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
