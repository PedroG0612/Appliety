import clsx from 'clsx'
import { AlertCircle, Inbox, Loader2, X } from 'lucide-react'
import {
  forwardRef, useEffect, useId, useRef,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from 'react'
import { createPortal } from 'react-dom'
import { Link, type LinkProps } from 'react-router-dom'
import { initials } from '@/lib/format'
import type { Tone } from '@/lib/options'

// -- Button --------------------------------------------------------------------------
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline'
type Size = 'sm' | 'md' | 'lg'

const variants: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-hover disabled:bg-brand/50',
  secondary: 'bg-brand-100 text-ink border border-brand-200 hover:bg-brand-200/60',
  outline: 'border border-line bg-surface text-ink hover:border-brand-200 hover:bg-brand-50',
  ghost: 'text-ink-soft hover:bg-brand-50 hover:text-brand',
  danger: 'bg-danger text-white hover:bg-danger/90',
}
const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-[13px] gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-12 px-6 text-[15px] gap-2',
}

export function buttonClass(variant: Variant = 'primary', size: Size = 'md', pill = false, className?: string) {
  return clsx(
    'inline-flex shrink-0 items-center justify-center font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60',
    pill ? 'rounded-full' : 'rounded-[var(--radius-control)]',
    variants[variant],
    sizes[size],
    className,
  )
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  pill?: boolean
  loading?: boolean
  icon?: ReactNode
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', pill, loading, icon, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} className={buttonClass(variant, size, pill, className)} disabled={disabled || loading} {...rest}>
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  )
})

export function ButtonLink({ variant = 'primary', size = 'md', pill, className, ...rest }: LinkProps & { variant?: Variant; size?: Size; pill?: boolean }) {
  return <Link className={buttonClass(variant, size, pill, className)} {...rest} />
}

// -- Form fields ---------------------------------------------------------------------
const controlBase =
  'w-full rounded-[var(--radius-control)] border bg-surface px-3.5 text-[15px] text-ink placeholder:text-subtle transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:bg-canvas'

interface FieldShellProps {
  label?: string
  hint?: string
  error?: string | string[]
  required?: boolean
  children: (id: string, describedBy?: string) => ReactNode
  className?: string
}

export function FieldShell({ label, hint, error, required, children, className }: FieldShellProps) {
  const id = useId()
  const message = Array.isArray(error) ? error[0] : error
  const describedBy = message ? `${id}-error` : hint ? `${id}-hint` : undefined
  return (
    <div className={clsx('flex flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {label}
          {required && <span className="ml-0.5 text-danger">*</span>}
        </label>
      )}
      {children(id, describedBy)}
      {message ? (
        <p id={`${id}-error`} className="text-[13px] text-danger">{message}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-[13px] text-muted">{hint}</p>
      ) : null}
    </div>
  )
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & { label?: string; hint?: string; error?: string | string[] }
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ label, hint, error, className, required, ...rest }, ref) {
  return (
    <FieldShell label={label} hint={hint} error={error} required={required} className={className}>
      {(id, describedBy) => (
        <input
          ref={ref}
          id={id}
          required={required}
          aria-invalid={!!error || undefined}
          aria-describedby={describedBy}
          className={clsx(controlBase, 'h-11', error ? 'border-danger' : 'border-line')}
          {...rest}
        />
      )}
    </FieldShell>
  )
})

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string; hint?: string; error?: string | string[] }
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea({ label, hint, error, className, required, ...rest }, ref) {
  return (
    <FieldShell label={label} hint={hint} error={error} required={required} className={className}>
      {(id, describedBy) => (
        <textarea
          ref={ref}
          id={id}
          required={required}
          aria-invalid={!!error || undefined}
          aria-describedby={describedBy}
          className={clsx(controlBase, 'min-h-28 py-2.5 leading-6', error ? 'border-danger' : 'border-line')}
          {...rest}
        />
      )}
    </FieldShell>
  )
})

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string
  hint?: string
  error?: string | string[]
  options: { value: string; label: string }[]
  placeholder?: string
}
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hint, error, options, placeholder, className, required, ...rest },
  ref,
) {
  return (
    <FieldShell label={label} hint={hint} error={error} required={required} className={className}>
      {(id, describedBy) => (
        <select
          ref={ref}
          id={id}
          required={required}
          aria-invalid={!!error || undefined}
          aria-describedby={describedBy}
          className={clsx(controlBase, 'h-11 pr-8', error ? 'border-danger' : 'border-line')}
          {...rest}
        >
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      )}
    </FieldShell>
  )
})

export function Checkbox({ label, description, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; description?: string }) {
  const id = useId()
  return (
    <div className="flex items-start gap-2.5">
      <input id={id} type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--color-brand)]" {...rest} />
      <label htmlFor={id} className="text-sm text-ink">
        {label}
        {description && <span className="mt-0.5 block text-[13px] text-muted">{description}</span>}
      </label>
    </div>
  )
}

/** Toggle chips for multi-select filters and preferences. */
export function ChipGroup({ options, value, onChange, label }: {
  options: { value: string; label: string }[]
  value: string[]
  onChange: (next: string[]) => void
  label?: string
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      {label && <legend className="mb-1.5 text-sm font-medium text-ink">{label}</legend>}
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const active = value.includes(o.value)
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(active ? value.filter((v) => v !== o.value) : [...value, o.value])}
              className={clsx(
                'rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors',
                active ? 'border-brand bg-brand text-white' : 'border-line bg-surface text-ink-soft hover:border-brand-200 hover:bg-brand-50',
              )}
            >
              {o.label}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

// -- Display ---------------------------------------------------------------------------
const tones: Record<Tone, string> = {
  neutral: 'bg-canvas text-ink-soft border-line',
  info: 'bg-brand-50 text-brand border-brand-200',
  brand: 'bg-brand text-white border-brand',
  success: 'bg-success-50 text-success border-success/20',
  warning: 'bg-warning-50 text-warning border-warning/20',
  danger: 'bg-danger-50 text-danger border-danger/20',
  muted: 'bg-surface text-muted border-line',
}

export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={clsx('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold', tones[tone], className)}>
      {children}
    </span>
  )
}

export function Tag({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={clsx('inline-flex items-center rounded-full bg-brand-50 px-3 py-1 text-[13px] font-medium text-brand', className)}>{children}</span>
}

export function Avatar({ src, name, size = 40, square = false, className }: {
  src?: string | null
  name: string
  size?: number
  square?: boolean
  className?: string
}) {
  const style = { width: size, height: size, fontSize: Math.max(11, size * 0.36) }
  const shape = square ? 'rounded-[22%]' : 'rounded-full'
  if (src) {
    return <img src={src} alt={name} loading="lazy" decoding="async" style={style} className={clsx('shrink-0 border border-line bg-surface object-cover', shape, className)} />
  }
  return (
    <span aria-label={name} role="img" style={style} className={clsx('inline-flex shrink-0 items-center justify-center bg-brand-100 font-semibold text-brand', shape, className)}>
      {initials(name) || '?'}
    </span>
  )
}

export function Card({ className, children, as: As = 'section' }: { className?: string; children: ReactNode; as?: 'section' | 'div' | 'article' | 'aside' }) {
  return <As className={clsx('card', className)}>{children}</As>
}

export function Spinner({ className, label = 'Carregando' }: { className?: string; label?: string }) {
  return (
    <span role="status" className={clsx('inline-flex items-center gap-2 text-muted', className)}>
      <Loader2 className="size-5 animate-spin text-brand" aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('skeleton', className)} aria-hidden />
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-brand-50 text-brand">{icon ?? <Inbox className="size-6" />}</span>
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      {description && <p className="max-w-sm text-sm text-muted">{description}</p>}
      {action}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-danger-50 text-danger"><AlertCircle className="size-6" /></span>
      <p className="text-sm text-ink-soft">{message ?? 'Não foi possível carregar as informações.'}</p>
      {onRetry && <Button variant="outline" size="sm" onClick={onRetry}>Tentar novamente</Button>}
    </div>
  )
}

export function Alert({ tone = 'info', title, children, action }: { tone?: Tone; title?: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={clsx('flex flex-col gap-2 rounded-[14px] border px-4 py-3 text-sm sm:flex-row sm:items-center', tones[tone])}>
      <div className="flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={clsx(title && 'mt-0.5', 'opacity-90')}>{children}</div>}
      </div>
      {action}
    </div>
  )
}

// -- Modal ---------------------------------------------------------------------------
export function Modal({ open, onClose, title, children, footer, size = 'md' }: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
}) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    panel.current?.querySelector<HTMLElement>('input, textarea, select, button:not([data-close])')?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
      previous?.focus()
    }
  }, [open, onClose])
  if (!open) return null
  const widths = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl' }
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#050b18]/55 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={panel} role="dialog" aria-modal="true" aria-label={title} className={clsx('flex max-h-[92vh] w-full flex-col rounded-t-[20px] bg-surface shadow-[var(--shadow-pop)] sm:rounded-[20px]', widths[size])}>
        <header className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-lg font-bold text-ink">{title}</h2>
          <button data-close type="button" onClick={onClose} className="rounded-full p-1.5 text-muted hover:bg-brand-50 hover:text-brand" aria-label="Fechar">
            <X className="size-5" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3.5">{footer}</footer>}
      </div>
    </div>,
    document.body,
  )
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { value: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          type="button"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={clsx(
            '-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-[3px] px-3.5 py-2.5 text-sm font-semibold transition-colors',
            value === t.value ? 'border-brand text-brand' : 'border-transparent text-ink-soft hover:text-ink',
          )}
        >
          {t.label}
          {t.count !== undefined && t.count > 0 && <span className="rounded-full bg-brand-100 px-1.5 text-xs text-brand">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}
