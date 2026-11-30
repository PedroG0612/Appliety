import { useMutation } from '@tanstack/react-query'
import { CheckCircle2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { setAfterAuth } from '@/auth/afterAuth'
import { Alert, Button, Checkbox, Input, Select } from '@/components/ui'
import { api } from '@/lib/api'
import { isValidCnpj, maskCnpj } from '@/lib/format'
import { BR_STATES } from '@/lib/options'
import type { Me } from '@/types'
import { AuthShell, errorMessage, fieldErrors } from './AuthShell'
import { PasswordHint } from './RegisterCandidatePage'

interface Lookup {
  found: boolean
  available: boolean
  razao_social?: string
  nome_fantasia?: string
  municipio?: string
  uf?: string
  situacao_cadastral?: string
}

export default function RegisterCompanyPage() {
  const [form, setForm] = useState({
    cnpj: '', legal_name: '', trade_name: '', city: '', state: '',
    representative_name: '', representative_role: '', email: '', password: '', accept_terms: false,
  })
  const [lookup, setLookup] = useState<Lookup | null>(null)
  const { setUser } = useAuth()
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const target = e.target as HTMLInputElement
    setForm((f) => ({ ...f, [k]: target.type === 'checkbox' ? target.checked : target.value }))
  }

  const cnpjLookup = useMutation({
    mutationFn: (cnpj: string) => api.get<Lookup>('/companies/cnpj-lookup/', { cnpj }),
    onSuccess: (data) => {
      setLookup(data)
      if (data.found) {
        setForm((f) => ({
          ...f,
          legal_name: f.legal_name || data.razao_social || '',
          trade_name: f.trade_name || data.nome_fantasia || '',
          city: f.city || titleCase(data.municipio || ''),
          state: f.state || data.uf || '',
        }))
      }
    },
  })

  const register = useMutation({
    mutationFn: () => api.post<Me>('/auth/register/company/', { ...form, cnpj: form.cnpj.replace(/\D/g, '') }),
    onSuccess: (user) => {
      setAfterAuth('/empresa/verificacao?bemvindo=1')
      setUser(user)
    },
  })
  const errors = fieldErrors(register.error)
  const cnpjDigits = form.cnpj.replace(/\D/g, '')
  const cnpjInvalid = cnpjDigits.length === 14 && !isValidCnpj(cnpjDigits)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    register.mutate()
  }

  return (
    <AuthShell
      wide
      title="Cadastrar empresa"
      subtitle="Após o cadastro, a empresa passa por verificação. Vagas e perfil ficam disponíveis enquanto a análise acontece."
      footer={<>Já tem conta? <Link to="/entrar" className="font-semibold text-brand hover:underline">Entrar</Link></>}
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        {register.error && Object.keys(errors).length === 0 && <div className="sm:col-span-2"><Alert tone="danger">{errorMessage(register.error)}</Alert></div>}
        <div className="sm:col-span-2">
          <Input
            label="CNPJ" inputMode="numeric" placeholder="00.000.000/0000-00" value={form.cnpj} required
            onChange={(e) => setForm((f) => ({ ...f, cnpj: maskCnpj(e.target.value) }))}
            onBlur={() => cnpjDigits.length === 14 && isValidCnpj(cnpjDigits) && cnpjLookup.mutate(cnpjDigits)}
            error={cnpjInvalid ? 'CNPJ inválido. Confira os dígitos.' : errors.cnpj}
            hint="Consultamos dados públicos da Receita Federal (via BrasilAPI) para preencher e conferir as informações."
          />
          {cnpjLookup.isPending && <p className="mt-2 text-[13px] text-muted">Consultando CNPJ…</p>}
          {lookup?.found && (
            <p className="mt-2 flex items-center gap-1.5 text-[13px] text-success">
              <CheckCircle2 className="size-4" /> Encontrado: {lookup.razao_social} · situação {lookup.situacao_cadastral?.toLowerCase() || 'não informada'}
            </p>
          )}
          {lookup && !lookup.found && (
            <p className="mt-2 text-[13px] text-warning">
              {lookup.available ? 'CNPJ não encontrado na base pública. Você poderá enviar documentos na verificação.' : 'Consulta indisponível agora. Você pode continuar; a verificação será refeita depois.'}
            </p>
          )}
        </div>
        <Input label="Razão social" value={form.legal_name} onChange={set('legal_name')} error={errors.legal_name} required />
        <Input label="Nome fantasia" value={form.trade_name} onChange={set('trade_name')} error={errors.trade_name} hint="Nome exibido na plataforma." />
        <Input label="Cidade" value={form.city} onChange={set('city')} error={errors.city} />
        <Select label="UF" value={form.state} onChange={set('state')} options={BR_STATES.map((s) => ({ value: s, label: s }))} placeholder="Selecione" error={errors.state} />
        <Input label="Seu nome completo" value={form.representative_name} onChange={set('representative_name')} error={errors.representative_name} required
          hint="Usado na verificação (comparado ao quadro societário)." />
        <Input label="Seu cargo" value={form.representative_role} onChange={set('representative_role')} placeholder="Ex.: Sócia, Gerente de RH" />
        <Input label="E-mail corporativo" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} required />
        <div>
          <Input label="Senha" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} error={errors.password} required />
          <p className="mt-1.5 text-[13px] text-muted"><PasswordHint value={form.password} /></p>
        </div>
        <div className="sm:col-span-2">
          <Checkbox checked={form.accept_terms} onChange={set('accept_terms')}
            label={<>Declaro que represento esta empresa e aceito os <Link to="/termos" target="_blank" className="text-brand underline">Termos de uso</Link> e a <Link to="/privacidade" target="_blank" className="text-brand underline">Política de privacidade</Link>.</>} />
        </div>
        <Button type="submit" size="lg" className="sm:col-span-2" loading={register.isPending} disabled={!form.accept_terms || cnpjInvalid}>
          Cadastrar empresa
        </Button>
      </form>
    </AuthShell>
  )
}

function titleCase(value: string) {
  return value.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase())
}
