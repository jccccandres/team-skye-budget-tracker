import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null

export function getStoredSessionUser(): User | null {
  try {
    const storageKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (
      typeof stored?.access_token !== 'string' ||
      typeof stored?.refresh_token !== 'string' ||
      typeof stored?.user?.id !== 'string'
    ) return null
    return stored.user as User
  } catch {
    return null
  }
}
