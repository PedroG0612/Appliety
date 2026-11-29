import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { setAfterAuth } from '@/auth/afterAuth'
import { Alert, Button, Input } from '@/components/ui'
import { api } from '@/lib/api'
import type { Me } from '@/types'
import { AuthShell, errorMessage } from './AuthShell'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const { setUser } = useAuth()
  // The PublicOnly guard redirects (to ?next= or the user's home) once the session exists.
  const login = useMutation({
    mutationFn: () => api.post<Me>('/auth/login/', { email, password }),
    onSuccess: (user) => {
      setAfterAuth(null)
      setUser(user)
    },
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    login.mutate()
  }
  return (
    <AuthShell
      title="Entrar na Appliety"
      subtitle="Bom te ver de novo! Acesse sua conta para continuar."
      footer={<>Ainda não tem conta? <Link to="/cadastro" className="font-semibold text-brand hover:underline">Crie sua conta</Link></>}
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {login.error && <Alert tone="danger">{errorMessage(login.error)}</Alert>}
        <Input label="E-mail" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <Input label="Senha" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <div className="-mt-1 text-right">
          <Link to="/esqueci-senha" className="text-sm font-medium text-brand hover:underline">Esqueci minha senha</Link>
        </div>
        <Button type="submit" size="lg" loading={login.isPending} disabled={!email || !password}>Entrar</Button>
      </form>
    </AuthShell>
  )
}
