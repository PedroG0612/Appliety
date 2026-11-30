import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Button, Input } from '@/components/ui'
import { api } from '@/lib/api'
import { AuthShell, errorMessage } from './AuthShell'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const reset = useMutation({ mutationFn: () => api.post<{ detail: string }>('/auth/password-reset/', { email }) })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    reset.mutate()
  }
  return (
    <AuthShell
      title="Recuperar senha"
      subtitle="Informe o e-mail da sua conta e enviaremos um link para criar uma nova senha."
      footer={<Link to="/entrar" className="font-semibold text-brand hover:underline">Voltar para o login</Link>}
    >
      {reset.isSuccess ? (
        <Alert tone="success">{reset.data.detail}</Alert>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          {reset.error && <Alert tone="danger">{errorMessage(reset.error)}</Alert>}
          <Input label="E-mail" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <Button type="submit" size="lg" loading={reset.isPending} disabled={!email.includes('@')}>Enviar link</Button>
        </form>
      )}
    </AuthShell>
  )
}
