import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react'
import { api } from '@/lib/api'
import type { Me } from '@/types'
import { setAfterAuth } from './afterAuth'

interface AuthValue {
  user: Me | null
  loading: boolean
  setUser: (user: Me | null) => void
  refresh: () => Promise<unknown>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)
export const ME_KEY = ['auth', 'me'] as const

/**
 * The session lives in an HttpOnly cookie; the current user is a single React Query
 * entry. Login/registration write the server response into that entry, so a slow
 * initial `/auth/me/` request can never overwrite newer data (no race conditions).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const { data, isPending, refetch } = useQuery({
    queryKey: ME_KEY,
    queryFn: () => api.get<{ user: Me | null }>('/auth/me/').then((r) => r.user),
    staleTime: Infinity,
    retry: 1,
  })

  const setUser = useCallback(
    (user: Me | null) => {
      void qc.cancelQueries({ queryKey: ME_KEY })
      qc.setQueryData(ME_KEY, user)
    },
    [qc],
  )

  const logout = useCallback(async () => {
    await api.post('/auth/logout/')
    resetClientState(qc)
  }, [qc])

  const value = useMemo<AuthValue>(
    () => ({ user: data ?? null, loading: isPending, setUser, refresh: refetch, logout }),
    [data, isPending, setUser, refetch, logout],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}

/**
 * Drops every piece of client state from the previous session (React Query cache,
 * redirect targets) and reloads the public homepage, so no data from one account can
 * ever be shown to the next person using the browser.
 */
export function resetClientState(qc: ReturnType<typeof useQueryClient>) {
  setAfterAuth(null)
  void qc.cancelQueries()
  qc.clear()
  window.location.assign('/')
}

export function homePathFor(user: Me | null): string {
  if (!user) return '/'
  return user.role === 'ADMIN' ? '/admin' : '/feed'
}
