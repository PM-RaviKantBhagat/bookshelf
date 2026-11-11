import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

type Profile = { full_name: string | null; phone: string | null; is_admin: boolean }

type AuthState = {
  session: Session | null
  profile: Profile | null
  isOwner: boolean
  loading: boolean
  signOut: () => Promise<void>
}

const AuthCtx = createContext<AuthState>({
  session: null,
  profile: null,
  isOwner: false,
  loading: true,
  signOut: async () => {},
})

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) {
      setProfile(null)
      return
    }
    // Register this person as a Bookshelf member (also refreshes "last seen").
    supabase.rpc('shelf_join').then(() => {})
    supabase
      .from('profiles')
      .select('full_name, phone, is_admin')
      .eq('id', session.user.id)
      .maybeSingle()
      .then(({ data }) => setProfile((data as Profile) ?? { full_name: null, phone: null, is_admin: false }))
  }, [session])

  const value: AuthState = {
    session,
    profile,
    isOwner: !!profile?.is_admin,
    loading,
    signOut: async () => {
      await supabase.auth.signOut()
    },
  }
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
}

export const useAuth = () => useContext(AuthCtx)
