import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { setAfterAuth } from '@/auth/afterAuth'
import { Alert, Button, Checkbox, Input } from '@/components/ui'
import { api } from '@/lib/api'
import type { Me } from '@/types'
import { AuthShell, errorMessage, fieldErrors } from './AuthShell'

export function PasswordHint({ value }: { value: string }) {
  const ok = value.length >= 8 && !/^\d+$/.test(value)
  return <span className={ok ? 'text-success' : ''}>Mínimo de 8 caracteres, sem ser apenas números ou uma senha comum.</span>
}

export default function RegisterCandidatePage() {
  const [form, setForm] = useState({ full_name: '', email: '', password: '', accept_terms: false })
  const { setUser } = useAuth()
  const register = useMutation({
    mutationFn: () => api.post<Me>('/auth/register/candidate/', form),
    onSuccess: (user) => {
      setAfterAuth(`/perfil/${user.profile_id}?bemvindo=1`)
      setUser(user)
    },
  })
  const errors = fieldErrors(register.error)
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  const submit = (e: FormEvent) => {
    e.preventDefault()
    register.mutate()
  }
  return (
    <AuthShell
      title="Criar conta de candidato"
      subtitle="Em seguida você completa seu perfil para receber vagas compatíveis."
      footer={<>É uma empresa? <Link to="/cadastro/empresa" className="font-semibold text-brand hover:underline">Cadastre sua empresa</Link></>}
    >
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {register.error && Object.keys(errors).length === 0 && <Alert tone="danger">{errorMessage(register.error)}</Alert>}
        <Input label="Nome completo" autoComplete="name" value={form.full_name} onChange={set('full_name')} error={errors.full_name} required />
        <Input label="E-mail" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} required />
        <Input label="Senha" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} error={errors.password} required />
        <p className="-mt-2.5 text-[13px] text-muted"><PasswordHint value={form.password} /></p>
        <Checkbox checked={form.accept_terms} onChange={set('accept_terms')}
          label={<>Li e aceito os <Link to="/termos" target="_blank" className="text-brand underline">Termos de uso</Link> e a <Link to="/privacidade" target="_blank" className="text-brand underline">Política de privacidade</Link>.</>} />
        {errors.accept_terms && <p className="-mt-2 text-[13px] text-danger">{errors.accept_terms[0]}</p>}
        <Button type="submit" size="lg" loading={register.isPending} disabled={!form.accept_terms}>Criar conta</Button>
      </form>
    </AuthShell>
  )
}
