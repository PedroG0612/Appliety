import type { ReactNode } from 'react'
import { ApiError } from '@/lib/api'

/** Centered card used by all authentication screens (same palette as the homepage). */
export function AuthShell({ title, subtitle, children, footer, wide = false }: {
  title: string
  subtitle?: ReactNode
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}) {
  return (
    <div className="bg-gradient-to-b from-surface-alt to-surface px-4 py-12 sm:py-16">
      <div className={`mx-auto ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
        <div className="rounded-[20px] border border-line bg-surface p-6 shadow-[var(--shadow-card)] sm:p-9">
          <h1 className="text-[28px] font-bold leading-tight text-ink">{title}</h1>
          {subtitle && <p className="mt-2 text-[15px] text-muted">{subtitle}</p>}
          <div className="mt-7">{children}</div>
        </div>
        {footer && <div className="mt-6 text-center text-sm text-muted">{footer}</div>}
      </div>
    </div>
  )
}

export function fieldErrors(error: unknown): Record<string, string[]> {
  return error instanceof ApiError ? error.fieldErrors : {}
}

export function errorMessage(error: unknown): string | null {
  if (!error) return null
  return error instanceof Error ? error.message : 'Algo deu errado. Tente novamente.'
}
