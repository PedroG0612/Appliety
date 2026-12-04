import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { resetClientState, useAuth } from '@/auth/AuthContext'
import { Alert, Badge, Button, Card, Input, Modal } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { LINKEDIN_KEY, useLinkedInStatus } from '@/lib/hooks'

export default function SettingsPage() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const toast = useToast()
  const [pw, setPw] = useState({ current_password: '', new_password: '', confirm: '' })
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deletePw, setDeletePw] = useState('')
  const change = useMutation({
    mutationFn: () => api.post<{ detail: string }>('/auth/change-password/', { current_password: pw.current_password, new_password: pw.new_password }),
    onSuccess: (r) => { toast.show(r.detail); setPw({ current_password: '', new_password: '', confirm: '' }) },
  })
  const resend = useMutation({
    mutationFn: () => api.post<{ detail: string }>('/auth/resend-confirmation/'),
    onSuccess: (r) => toast.show(r.detail),
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const remove = useMutation({
    mutationFn: () => api.post('/auth/delete-account/', { password: deletePw }),
    onSuccess: () => resetClientState(qc),
  })
  if (!user) return null
  const mismatch = pw.confirm.length > 0 && pw.confirm !== pw.new_password
  const submit = (e: FormEvent) => { e.preventDefault(); if (!mismatch) change.mutate() }
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <h1 className="text-2xl font-bold text-ink">Configurações da conta</h1>
      <Card className="p-6">
        <h2 className="text-lg font-bold text-ink">Conta</h2>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-muted">E-mail</dt><dd className="font-medium text-ink">{user.email}</dd></div>
          <div><dt className="text-muted">Tipo de conta</dt><dd className="font-medium text-ink">{{ CANDIDATE: 'Candidato', COMPANY: 'Empresa', ADMIN: 'Administrador' }[user.role]}</dd></div>
          <div>
            <dt className="text-muted">Confirmação de e-mail</dt>
            <dd className="mt-0.5 flex items-center gap-2">
              {user.email_verified ? <Badge tone="success">Confirmado</Badge> : <>
                <Badge tone="warning">Pendente</Badge>
                <Button size="sm" variant="ghost" loading={resend.isPending} onClick={() => resend.mutate()}>Reenviar link</Button>
              </>}
            </dd>
          </div>
        </dl>
        {user.role === 'CANDIDATE' && (
          <p className="mt-4 text-sm text-muted">Visibilidade do perfil e recomendações são ajustadas em <Link to={`/perfil/${user.profile_id}`} className="text-brand hover:underline">Meu perfil → Privacidade</Link>.</p>
        )}
      </Card>

      <LinkedInCard />

      <Card className="p-6">
        <h2 className="text-lg font-bold text-ink">Alterar senha</h2>
        <form onSubmit={submit} className="mt-4 flex flex-col gap-4" noValidate>
          {change.error && <Alert tone="danger">{(change.error as ApiError).message}</Alert>}
          <Input label="Senha atual" type="password" autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} required />
          <Input label="Nova senha" type="password" autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })}
            hint="Mínimo de 8 caracteres, sem ser apenas números ou uma senha comum." required />
          <Input label="Confirme a nova senha" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })}
            error={mismatch ? 'As senhas não coincidem.' : undefined} required />
          <Button type="submit" className="self-start" loading={change.isPending} disabled={!pw.current_password || !pw.new_password || mismatch}>Salvar nova senha</Button>
        </form>
      </Card>

      {user.role !== 'ADMIN' && (
        <Card className="border-danger/30 p-6">
          <h2 className="text-lg font-bold text-danger">Excluir conta</h2>
          <p className="mt-1 text-sm text-ink-soft">
            Remove permanentemente sua conta, perfil, publicações, candidaturas, mensagens e arquivos (fotos, currículo e documentos). Esta ação não pode ser desfeita.
          </p>
          <Button variant="danger" className="mt-4" onClick={() => setDeleteOpen(true)}>Excluir minha conta</Button>
        </Card>
      )}
      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title="Excluir conta definitivamente" size="sm"
        footer={<>
          <Button variant="ghost" onClick={() => setDeleteOpen(false)}>Cancelar</Button>
          <Button variant="danger" disabled={!deletePw} loading={remove.isPending} onClick={() => remove.mutate()}>Excluir definitivamente</Button>
        </>}>
        <div className="flex flex-col gap-4">
          {remove.error && <Alert tone="danger">{(remove.error as Error).message}</Alert>}
          <p className="text-sm text-ink-soft">Digite sua senha para confirmar. Todos os seus dados serão apagados.</p>
          <Input label="Senha" type="password" autoComplete="current-password" value={deletePw} onChange={(e) => setDeletePw(e.target.value)} />
        </div>
      </Modal>
    </div>
  )
}

const LINKEDIN_RETURN_MESSAGES: Record<string, [string, 'success' | 'error']> = {
  connected: ['LinkedIn conectado. Agora você pode publicar lá também pelo feed.', 'success'],
  cancelled: ['Conexão com o LinkedIn cancelada.', 'error'],
  error: ['Não foi possível conectar o LinkedIn. Tente novamente.', 'error'],
}

function LinkedInCard() {
  const status = useLinkedInStatus()
  const qc = useQueryClient()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const result = params.get('linkedin')

  // Back from LinkedIn's consent page: show the outcome once, then clean the URL.
  useEffect(() => {
    if (!result) return
    const message = LINKEDIN_RETURN_MESSAGES[result]
    if (message) toast.show(...message)
    qc.invalidateQueries({ queryKey: LINKEDIN_KEY })
    setParams((p) => { p.delete('linkedin'); return p }, { replace: true })
  }, [result, toast, qc, setParams])

  const connect = useMutation({
    mutationFn: () => api.post<{ url: string }>('/linkedin/connect/'),
    onSuccess: ({ url }) => { window.location.href = url },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const disconnect = useMutation({
    mutationFn: () => api.delete('/linkedin/disconnect/'),
    onSuccess: () => { qc.invalidateQueries({ queryKey: LINKEDIN_KEY }); toast.show('LinkedIn desconectado.') },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })

  const data = status.data
  if (!data?.available) return null
  return (
    <Card className="p-6">
      <h2 className="text-lg font-bold text-ink">LinkedIn</h2>
      <p className="mt-1 text-sm text-ink-soft">
        Conecte sua conta para também publicar no LinkedIn o que você compartilha no feed. Só publicamos quando você marcar essa opção ao criar um post.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {data.connected && !data.expired && <>
          <Badge tone="success">Conectado{data.name ? ` como ${data.name}` : ''}</Badge>
          {data.expires_at && <span className="text-[13px] text-muted">Válido até {formatDate(data.expires_at)}</span>}
        </>}
        {data.connected && data.expired && <Badge tone="warning">Conexão expirada</Badge>}
        {(!data.connected || data.expired) && (
          <Button loading={connect.isPending} onClick={() => connect.mutate()}>{data.connected ? 'Conectar novamente' : 'Conectar LinkedIn'}</Button>
        )}
        {data.connected && (
          <Button variant="ghost" loading={disconnect.isPending} onClick={() => disconnect.mutate()}>Desconectar</Button>
        )}
      </div>
    </Card>
  )
}
