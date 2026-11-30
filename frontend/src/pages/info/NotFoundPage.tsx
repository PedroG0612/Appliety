import { useAuth } from '@/auth/AuthContext'
import { ButtonLink } from '@/components/ui'

export default function NotFoundPage() {
  const { user } = useAuth()
  return (
    <div className="flex flex-col items-center gap-4 px-4 py-24 text-center">
      <p className="eyebrow">Erro 404</p>
      <h1 className="text-3xl font-bold text-ink">Página não encontrada</h1>
      <p className="max-w-md text-muted">O endereço pode ter mudado ou o conteúdo não está mais disponível.</p>
      <ButtonLink to={user ? '/feed' : '/'}>Voltar ao início</ButtonLink>
    </div>
  )
}
