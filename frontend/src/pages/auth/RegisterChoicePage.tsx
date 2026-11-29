import { Building2, UserRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { AuthShell } from './AuthShell'

export default function RegisterChoicePage() {
  const options = [
    { to: '/cadastro/candidato', icon: UserRound, title: 'Sou candidato', text: 'Crie seu perfil profissional, receba vagas compatíveis e acompanhe suas candidaturas.' },
    { to: '/cadastro/empresa', icon: Building2, title: 'Sou empresa', text: 'Publique vagas, receba candidaturas e encontre os candidatos mais compatíveis.' },
  ]
  return (
    <AuthShell
      wide
      title="Criar conta"
      subtitle="Como você quer usar a Appliety?"
      footer={<>Já tem conta? <Link to="/entrar" className="font-semibold text-brand hover:underline">Entrar</Link></>}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {options.map((o) => (
          <Link key={o.to} to={o.to} className="group flex flex-col gap-3 rounded-[18px] border border-line p-5 transition-colors hover:border-brand hover:bg-brand-50">
            <span className="flex size-11 items-center justify-center rounded-[12px] bg-brand-150 text-brand"><o.icon className="size-6" /></span>
            <span className="text-lg font-bold text-ink group-hover:text-brand">{o.title}</span>
            <span className="text-sm leading-6 text-muted">{o.text}</span>
          </Link>
        ))}
      </div>
    </AuthShell>
  )
}
