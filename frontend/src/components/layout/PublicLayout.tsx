import clsx from 'clsx'
import { Menu, Search, X } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { ButtonLink } from '@/components/ui'
import { ThemeSwitch, ThemeToggle } from './ThemeToggle'
import { Logo } from './Logo'

const NAV = [
  { to: '/', label: 'Início', end: true },
  { to: '/vagas', label: 'Buscar Vagas', end: false },
  { to: '/sobre', label: 'Sobre a Appliety', end: false },
]

/** Header of the public pages, as in the Figma "Navigation" frame. */
export function PublicHeader({ overlay = false }: { overlay?: boolean }) {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  return (
    <header className={clsx('relative z-30 h-[75px] border-b border-line-soft', overlay ? 'bg-transparent' : 'bg-surface')}>
      {/* Light-blue block behind the actions (Figma: x 1210 → 1536, #D1DFFF) */}
      <div aria-hidden className="absolute inset-y-0 right-0 hidden w-[calc(326px+max(0px,(100vw-1536px)/2))] bg-brand-hero lg:block" />
      <div className="relative mx-auto flex h-full max-w-[1536px] items-center justify-between gap-4 px-4 sm:px-8 lg:pl-[72px] lg:pr-[35px]">
        <Logo size="lg" className="max-sm:[&_img]:!h-10 max-sm:[&_img]:!w-10 max-sm:[&_span]:text-[30px]" />
        <nav aria-label="Principal" className="hidden h-full items-stretch gap-2 lg:flex xl:gap-[30px] 2xl:absolute 2xl:left-[550px]">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                clsx(
                  'relative flex items-center px-4 text-base',
                  isActive ? 'font-semibold text-brand after:absolute after:inset-x-0 after:bottom-[-1px] after:h-[3px] after:bg-brand' : 'font-medium text-ink hover:text-brand',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="hidden items-center gap-4 lg:flex">
          <button type="button" onClick={() => navigate('/vagas')} aria-label="Buscar vagas" className="rounded-full p-1 text-ink hover:text-brand">
            <Search className="size-6" strokeWidth={2} />
          </button>
          <ThemeToggle />
          <span aria-hidden className="h-[26px] w-px bg-brand-300" />
          <ButtonLink to="/entrar" variant="secondary" className="h-[39px] px-[17px] text-sm">Entrar</ButtonLink>
          <ButtonLink to="/cadastro" className="h-[39px] px-[30px] text-[13px]">Criar conta</ButtonLink>
        </div>
        <button type="button" className="rounded-lg p-2 text-ink lg:hidden" onClick={() => setOpen((v) => !v)} aria-label="Abrir menu" aria-expanded={open}>
          {open ? <X className="size-6" /> : <Menu className="size-6" />}
        </button>
      </div>
      {open && (
        <div className="absolute inset-x-0 top-full border-b border-line bg-surface px-4 pb-4 shadow-[var(--shadow-card)] lg:hidden">
          <nav className="flex flex-col py-2" aria-label="Principal (móvel)">
            {NAV.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} onClick={() => setOpen(false)}
                className={({ isActive }) => clsx('rounded-lg px-3 py-3 text-base', isActive ? 'bg-brand-50 font-semibold text-brand' : 'font-medium text-ink')}>
                {item.label}
              </NavLink>
            ))}
          </nav>
          <ThemeSwitch className="mb-3" />
          <div className="grid grid-cols-2 gap-2">
            <ButtonLink to="/entrar" variant="secondary" onClick={() => setOpen(false)}>Entrar</ButtonLink>
            <ButtonLink to="/cadastro" onClick={() => setOpen(false)}>Criar conta</ButtonLink>
          </div>
        </div>
      )}
    </header>
  )
}

/** Footer, as in the Figma "Rodapé" frame. */
export function PublicFooter() {
  const columns = [
    { title: 'Para candidatos', links: [{ to: '/vagas', label: 'Buscar vagas' }, { to: '/cadastro/candidato', label: 'Criar meu perfil' }, { to: '/#matching', label: 'Matching de habilidades' }] },
    { title: 'Para empresas', links: [{ to: '/cadastro/empresa', label: 'Encontre talentos' }, { to: '/#como-funciona', label: 'Como funciona' }, { to: '/sobre#contato', label: 'Fale com a gente' }] },
    { title: 'Appliety', links: [{ to: '/sobre', label: 'Sobre a Appliety' }, { to: '/#faq', label: 'Perguntas frequentes' }, { to: '/sobre#contato', label: 'Contato' }] },
  ]
  return (
    <footer className="bg-navy text-white">
      <div className="mx-auto max-w-[1536px] px-4 pb-8 pt-11 sm:px-8 lg:px-[81px]">
        <div className="grid gap-10 lg:grid-cols-[1fr_auto_auto_auto] lg:gap-x-[120px]">
          <div>
            <p className="wordmark text-[34px] leading-[48px]">appliety</p>
            <p className="mt-3 max-w-[400px] text-lg leading-[25px] text-navy-text">Conectando habilidades, pessoas<br className="hidden sm:block" /> e novas possibilidades.</p>
            <p className="mt-10 text-[15px] font-medium leading-[21px] text-[#dde6fa]">LinkedIn&nbsp;&nbsp;&nbsp;·&nbsp;&nbsp;&nbsp;Instagram</p>
          </div>
          {columns.map((col) => (
            <div key={col.title} className="pt-3">
              <p className="text-base font-semibold leading-[22px]">{col.title}</p>
              <ul className="mt-6 flex flex-col gap-[17px]">
                {col.links.map((l) => (
                  <li key={l.label}><Link to={l.to} className="text-[15px] leading-[21px] text-navy-text hover:text-white">{l.label}</Link></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-14 flex flex-col gap-3 border-t border-navy-line pt-6 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[#aebfd9]">© Appliety. Todos os direitos reservados.</p>
          <div className="flex gap-10 lg:gap-[150px]">
            <Link to="/privacidade" className="text-navy-text hover:text-white">Política de privacidade</Link>
            <Link to="/termos" className="text-navy-text hover:text-white">Termos de uso</Link>
          </div>
        </div>
      </div>
    </footer>
  )
}

export function PublicLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <PublicHeader />
      <main className="flex-1">
        <Outlet />
      </main>
      <PublicFooter />
    </div>
  )
}
