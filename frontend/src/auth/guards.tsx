import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { Spinner } from '@/components/ui'
import type { Role } from '@/types'
import { getAfterAuth } from './afterAuth'
import { homePathFor, useAuth } from './AuthContext'

function FullPageSpinner() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <Spinner />
    </div>
  )
}

/** Requires a session; optionally restricts to roles. The backend enforces the same rules. */
export function RequireAuth({ roles, children }: { roles?: Role[]; children?: ReactNode }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <FullPageSpinner />
  if (!user) return <Navigate to={`/entrar?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  if (roles && !roles.includes(user.role)) return <Navigate to={homePathFor(user)} replace />
  return children ?? <Outlet />
}

/** Only same-app paths are accepted as redirect targets (prevents open redirects). */
export function safeNext(next: string | null | undefined): string | null {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : null
}

/**
 * Login/registration pages. When a session appears, this guard performs the single
 * post-authentication redirect: to `?next=`, to the target set with setAfterAuth
 * (e.g. the new profile after sign-up), or to the user's home.
 */
export function PublicOnly({ children }: { children?: ReactNode }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <FullPageSpinner />
  if (user) {
    const params = new URLSearchParams(location.search)
    return <Navigate to={safeNext(params.get('next')) ?? safeNext(getAfterAuth()) ?? homePathFor(user)} replace />
  }
  return children ?? <Outlet />
}
