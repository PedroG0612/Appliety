import clsx from 'clsx'
import { BarChart3, Briefcase, ClipboardList, Flag, LayoutDashboard, ShieldCheck, SlidersHorizontal, Users } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'

const NAV = [
  { to: '/admin', label: 'Visão geral', icon: LayoutDashboard, end: true },
  { to: '/admin/verificacoes', label: 'Verificações', icon: ShieldCheck },
  { to: '/admin/usuarios', label: 'Usuários', icon: Users },
  { to: '/admin/vagas', label: 'Vagas', icon: Briefcase },
  { to: '/admin/candidaturas', label: 'Candidaturas', icon: ClipboardList },
  { to: '/admin/denuncias', label: 'Denúncias', icon: Flag },
  { to: '/admin/matching', label: 'Matching', icon: SlidersHorizontal },
]

export default function AdminLayout() {
  return (
    <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
      <aside className="card h-fit p-2 lg:sticky lg:top-[84px]">
        <p className="flex items-center gap-2 px-3 py-2 text-xs font-bold uppercase tracking-wide text-muted"><BarChart3 className="size-4" /> Administração</p>
        <nav className="flex gap-1 overflow-x-auto lg:flex-col" aria-label="Administração">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}
              className={({ isActive }) => clsx('flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium', isActive ? 'bg-brand text-white' : 'text-ink-soft hover:bg-brand-50 hover:text-brand')}>
              <n.icon className="size-4" /> {n.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="min-w-0"><Outlet /></div>
    </div>
  )
}
