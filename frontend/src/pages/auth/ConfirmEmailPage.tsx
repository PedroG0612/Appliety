import { useMutation } from '@tanstack/react-query'
import { CheckCircle2, XCircle } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { ButtonLink, Spinner } from '@/components/ui'
import { api } from '@/lib/api'
import { AuthShell, errorMessage } from './AuthShell'

export default function ConfirmEmailPage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const { user, refresh } = useAuth()
  const started = useRef(false)
  const confirm = useMutation({
    mutationFn: () => api.post<{ detail: string }>('/auth/confirm-email/', { token }),
    onSuccess: () => void refresh(),
  })
  useEffect(() => {
    // Tokens are single-use: guard against React StrictMode's double effect.
    if (token && !started.current) {
      started.current = true
      confirm.mutate()
    }
  }, [token, confirm])
  const next = user ? '/feed' : '/entrar'
  return (
    <AuthShell title="Confirmação de e-mail">
      {!token && <p className="text-muted">Link incompleto. Abra o link exatamente como recebido no e-mail.</p>}
      {confirm.isPending && <div className="flex items-center gap-3 text-muted"><Spinner /> Confirmando…</div>}
      {confirm.isSuccess && (
        <div className="flex flex-col items-start gap-4">
          <p className="flex items-center gap-2 text-success"><CheckCircle2 className="size-5" /> E-mail confirmado com sucesso.</p>
          <ButtonLink to={next}>{user ? 'Ir para o início' : 'Entrar'}</ButtonLink>
        </div>
      )}
      {confirm.isError && (
        <div className="flex flex-col items-start gap-4">
          <p className="flex items-center gap-2 text-danger"><XCircle className="size-5" /> {errorMessage(confirm.error)}</p>
          <p className="text-sm text-muted">Entre na sua conta para pedir um novo link de confirmação.</p>
          <ButtonLink to={next} variant="outline">{user ? 'Ir para o início' : 'Entrar'}</ButtonLink>
        </div>
      )}
    </AuthShell>
  )
}
