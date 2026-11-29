import { useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import {
  Bell, Briefcase, Building2, ChevronDown, ClipboardList, Home, LayoutDashboard, LogOut, MessageSquare, Search, Settings, ShieldCheck, User, Users,
} from 'lucide-react'
import { useEffect, useRef, useState, type ComponentType } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { Alert, Avatar, Button } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import type { Me } from '@/types'
import { ThemeSwitch, ThemeToggle } from './ThemeToggle'
import { Logo } from './Logo'

interface NavItem {
  to: string
  label: string
  icon: ComponentType<{ className?: string; strokeWidth?: number }>
  badge?: 'messages' | 'notifications'
  end?: boolean
}

function navFor(user: Me): NavItem[] {
  if (user.role === 'ADMIN') {
    return [
      { to: '/admin', label: 'Painel', icon: LayoutDashboard, end: true },
      { to: '/admin/verificacoes', label: 'Verificações', icon: ShieldCheck },
      { to: '/admin/usuarios', label: 'Usuários', icon: Users },
      { to: '/feed', label: 'Comunidade', icon: Home },
    ]
  }
  const common: NavItem[] = [
    { to: '/feed', label: 'Início', icon: Home },
    { to: '/vagas', label: 'Buscar vagas', icon: Search },
  ]
  if (user.role === 'COMPANY') {
    return [
      ...common,
      { to: '/recrutamento', label: 'Recrutamento', icon: Briefcase },
      { to: '/mensagens', label: 'Mensagens', icon: MessageSquare, badge: 'messages' },
      { to: '/notificacoes', label: 'Notificações', icon: Bell, badge: 'notifications' },
    ]
  }
  return [
    ...common,
    { to: '/candidaturas', label: 'Minhas candidaturas', icon: ClipboardList },
    { to: '/mensagens', label: 'Mensagens', icon: MessageSquare, badge: 'messages' },
    { to: '/conexoes', label: 'Conexões', icon: Users },
    { to: '/notificacoes', label: 'Notificações', icon: Bell, badge: 'notifications' },
  ]
}

export function useUnreadCounts(enabled: boolean) {
  return useQuery({
    queryKey: ['unread-counts'],
    queryFn: () => api.get<{ notifications: number; messages: number }>('/notifications/unread-count/'),
    enabled,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  })
}

function CountBadge({ value }: { value?: number }) {
  if (!value) return null
  return (
    <span className="absolute -right-2 -top-1.5 min-w-[18px] rounded-full bg-danger px-1 text-center text-[11px] font-bold leading-[18px] text-white">
      {value > 99 ? '99+' : value}
    </span>
  )
}

function UserMenu({ user }: { user: Me }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const { logout } = useAuth()
  const toast = useToast()
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])
  const profileLink = user.role === 'CANDIDATE' ? `/perfil/${user.profile_id}` : user.role === 'COMPANY' ? `/empresas/${user.profile_id}` : null
  const items = [
    profileLink && { to: profileLink, label: user.role === 'COMPANY' ? 'Perfil da empresa' : 'Meu perfil', icon: user.role === 'COMPANY' ? Building2 : User },
    user.role === 'COMPANY' && { to: '/empresa/verificacao', label: 'Verificação da empresa', icon: ShieldCheck },
    user.role === 'CANDIDATE' && { to: '/vagas/salvas', label: 'Vagas salvas', icon: Briefcase },
    { to: '/configuracoes', label: 'Configurações da conta', icon: Settings },
  ].filter(Boolean) as { to: string; label: string; icon: typeof User }[]

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="menu"
        className="flex flex-col items-center gap-0.5 px-2 text-[12px] font-medium text-ink-soft hover:text-ink">
        <Avatar src={user.avatar_url} name={user.display_name} size={26} square={user.role === 'COMPANY'} />
        <span className="hidden items-center gap-0.5 lg:flex">Eu <ChevronDown className="size-3" /></span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-[calc(100%+10px)] w-72 rounded-[16px] border border-line bg-surface p-2 shadow-[var(--shadow-pop)]">
          <div className="flex items-center gap-3 border-b border-line px-2 pb-3 pt-1">
            <Avatar src={user.avatar_url} name={user.display_name} size={44} square={user.role === 'COMPANY'} />
            <div className="min-w-0">
              <p className="truncate font-semibold text-ink">{user.display_name}</p>
              <p className="truncate text-[13px] text-muted">{user.headline || user.email}</p>
            </div>
          </div>
          <div className="border-b border-line px-2 py-3">
            <p className="mb-2 text-[12px] font-semibold text-muted">Aparência</p>
            <ThemeSwitch />
          </div>
          <div className="py-1">
            {items.map((item) => (
              <Link key={item.to} to={item.to} role="menuitem" onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink hover:bg-brand-50">
                <item.icon className="size-4 text-muted" /> {item.label}
              </Link>
            ))}
            <button type="button" role="menuitem"
              onClick={async () => {
                setOpen(false)
                try {
                  await logout() // reloads the public homepage with a clean state
                } catch {
                  toast.show('Não foi possível sair. Tente novamente.', 'error')
                }
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink hover:bg-brand-50">
              <LogOut className="size-4 text-muted" /> Sair
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export function AppHeader() {
  const { user } = useAuth()
  const { data: counts } = useUnreadCounts(!!user)
  if (!user) return null
  const items = navFor(user)
  return (
    <header className="sticky top-0 z-40 border-b border-line-soft bg-surface/95 backdrop-blur">
      <div className="mx-auto flex h-[64px] max-w-[1280px] items-center justify-between gap-3 px-3 sm:px-6">
        <Logo size="sm" className="max-sm:hidden" />
        <nav aria-label="Principal" className="flex h-full flex-1 items-stretch justify-between sm:flex-none sm:justify-end">
          {items.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end}
              className={({ isActive }) =>
                clsx(
                  'relative flex min-w-[44px] flex-1 flex-col items-center justify-center gap-1 px-1 text-[12px] font-medium transition-colors sm:min-w-[76px] sm:flex-none sm:px-2',
                  isActive ? 'text-brand after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:rounded-t after:bg-brand' : 'text-ink-soft hover:text-ink',
                )
              }
              aria-label={item.label}
            >
              <span className="relative">
                <item.icon className="size-[22px]" strokeWidth={1.9} />
                {item.badge && <CountBadge value={counts?.[item.badge]} />}
              </span>
              <span className="hidden whitespace-nowrap lg:block">{item.label}</span>
            </NavLink>
          ))}
          <div className="flex items-center border-l border-line-soft pl-1 sm:pl-2">
            <ThemeToggle className="max-md:hidden" />
            <UserMenu user={user} />
          </div>
        </nav>
      </div>
    </header>
  )
}

function EmailBanner() {
  const { user } = useAuth()
  const toast = useToast()
  const [sending, setSending] = useState(false)
  if (!user || user.email_verified || user.role === 'ADMIN') return null
  return (
    <div className="mx-auto max-w-[1280px] px-3 pt-4 sm:px-6">
      <Alert tone="warning" title="Confirme seu e-mail"
        action={
          <Button size="sm" variant="outline" loading={sending}
            onClick={async () => {
              setSending(true)
              try {
                const r = await api.post<{ detail: string }>('/auth/resend-confirmation/')
                toast.show(r.detail)
              } catch (e) {
                toast.show((e as Error).message, 'error')
              } finally {
                setSending(false)
              }
            }}>
            Reenviar link
          </Button>
        }>
        Enviamos um link para {user.email}. Até confirmar, não é possível publicar, candidatar-se ou enviar mensagens.
      </Alert>
    </div>
  )
}

/** `fullBleed` lets a page draw its own full-width sections (the header stays the same). */
export function AppLayout({ fullBleed = false }: { fullBleed?: boolean }) {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return (
    <div className="min-h-screen bg-canvas">
      <AppHeader />
      <EmailBanner />
      <main className={fullBleed ? undefined : 'mx-auto max-w-[1280px] px-3 py-5 sm:px-6 sm:py-6'}>
        <Outlet />
      </main>
    </div>
  )
}
