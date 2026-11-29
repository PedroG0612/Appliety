import clsx from 'clsx'
import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme, type ThemePreference } from '@/lib/theme'

/** Icon button that switches between the light and dark themes. */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolved, setPreference } = useTheme()
  const dark = resolved === 'dark'
  return (
    <button type="button" onClick={() => setPreference(dark ? 'light' : 'dark')}
      aria-label={dark ? 'Usar tema claro' : 'Usar tema escuro'} title={dark ? 'Tema claro' : 'Tema escuro'}
      className={clsx('rounded-full p-1.5 text-ink hover:text-brand', className)}>
      {dark ? <Sun className="size-[22px]" strokeWidth={1.9} /> : <Moon className="size-[22px]" strokeWidth={1.9} />}
    </button>
  )
}

const OPTIONS: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Escuro', icon: Moon },
  { value: 'system', label: 'Sistema', icon: Monitor },
]

/** Three-way choice (light, dark, follow the system), used in menus and settings. */
export function ThemeSwitch({ className }: { className?: string }) {
  const { preference, setPreference } = useTheme()
  return (
    <div role="radiogroup" aria-label="Tema" className={clsx('grid grid-cols-3 gap-1 rounded-[12px] bg-chip p-1', className)}>
      {OPTIONS.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={preference === o.value} onClick={() => setPreference(o.value)}
          className={clsx('flex items-center justify-center gap-1.5 rounded-[9px] py-1.5 text-[12px] font-medium',
            preference === o.value ? 'bg-surface text-brand shadow-[var(--shadow-card)]' : 'text-muted hover:text-ink')}>
          <o.icon className="size-3.5" /> {o.label}
        </button>
      ))}
    </div>
  )
}
