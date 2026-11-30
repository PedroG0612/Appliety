import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Alert, Button, ButtonLink, Input } from '@/components/ui'
import { api } from '@/lib/api'
import { AuthShell, errorMessage } from './AuthShell'
import { PasswordHint } from './RegisterCandidatePage'

export default function ResetPasswordPage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const reset = useMutation({ mutationFn: () => api.post<{ detail: string }>('/auth/password-reset/confirm/', { token, password }) })
  const mismatch = confirm.length > 0 && confirm !== password
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!mismatch) reset.mutate()
  }
  return (
    <AuthShell title="Criar nova senha" footer={<Link to="/entrar" className="font-semibold text-brand hover:underline">Voltar para o login</Link>}>
      {!token ? (
        <Alert tone="danger">Link incompleto. Solicite uma nova redefinição de senha.</Alert>
      ) : reset.isSuccess ? (
        <div className="flex flex-col items-start gap-4">
          <Alert tone="success">{reset.data.detail}</Alert>
          <ButtonLink to="/entrar">Entrar</ButtonLink>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          {reset.error && (
            <Alert tone="danger" action={<ButtonLink to="/esqueci-senha" size="sm" variant="outline">Pedir novo link</ButtonLink>}>
              {errorMessage(reset.error)}
            </Alert>
          )}
          <div>
            <Input label="Nova senha" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <p className="mt-1.5 text-[13px] text-muted"><PasswordHint value={password} /></p>
          </div>
          <Input label="Confirme a nova senha" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)}
            error={mismatch ? 'As senhas não coincidem.' : undefined} required />
          <Button type="submit" size="lg" loading={reset.isPending} disabled={!password || mismatch}>Salvar nova senha</Button>
        </form>
      )}
    </AuthShell>
  )
}
