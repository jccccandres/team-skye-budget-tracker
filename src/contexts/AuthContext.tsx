import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { isAuthRetryableFetchError, type Session, type User } from '@supabase/supabase-js'
import { getStoredSessionUser, supabase } from '../lib/supabaseClient'

interface AuthContextValue {
  user: User | null
  session: Session | null
  isOfflineSession: boolean
  loading: boolean
  signUp: (email: string, password: string) => Promise<{ error: string | null }>
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  changePassword: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [offlineUser, setOfflineUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }

    const client = supabase
    let active = true
    let authVersion = 0

    async function restoreSession() {
      const version = authVersion
      try {
        const { data, error } = await client.auth.getSession()
        if (!active || version !== authVersion) return
        setSession(data.session)
        setOfflineUser(error && isAuthRetryableFetchError(error) ? getStoredSessionUser() : null)
      } catch {
        if (!active || version !== authVersion) return
        setSession(null)
        setOfflineUser(null)
      } finally {
        if (active && version === authVersion) setLoading(false)
      }
    }

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'INITIAL_SESSION' && !nextSession) return
      authVersion++
      setSession(nextSession)
      setOfflineUser(null)
      setLoading(false)
    })

    void restoreSession()
    window.addEventListener('online', restoreSession)
    return () => {
      active = false
      window.removeEventListener('online', restoreSession)
      subscription.unsubscribe()
    }
  }, [])

  const signUp = useCallback(async (email: string, password: string) => {
    if (!supabase) return { error: 'Supabase is not configured.' }
    const { error } = await supabase.auth.signUp({ email, password })
    return { error: error?.message ?? null }
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) return { error: 'Supabase is not configured.' }
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    return { error: error?.message ?? null }
  }, [])

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!supabase) return { error: 'Supabase is not configured.' }

      const email = session?.user.email
      if (!email) return { error: 'Not authenticated.' }

      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email,
        password: currentPassword,
      })
      if (verifyError) return { error: 'Current password is incorrect.' }

      const { error } = await supabase.auth.updateUser({ password: newPassword })
      return { error: error?.message ?? null }
    },
    [session?.user.email],
  )

  const signOut = useCallback(async () => {
    if (!supabase) return
    await supabase.auth.signOut()
  }, [])

  const value = useMemo(
    () => ({
      user: session?.user ?? offlineUser,
      session,
      isOfflineSession: !session && !!offlineUser,
      loading,
      signUp,
      signIn,
      changePassword,
      signOut,
    }),
    [session, offlineUser, loading, signUp, signIn, changePassword, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
