import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Globe, Lock, Mail, MessageSquare, Pencil, Phone } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ME_KEY, useAuth } from '@/auth/AuthContext'
import { JobCard, VerifiedBadge } from '@/components/jobs/JobComponents'
import { PostCard } from '@/components/feed/PostCard'
import { Alert, Avatar, Badge, Button, Card, EmptyState, ErrorState, Input, Modal, Select, Skeleton, Tabs, Textarea } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { formatDate, location } from '@/lib/format'
import { BR_STATES, COMPANY_SIZES, labelOf, VERIFICATION_STATUS } from '@/lib/options'
import type { CompanyPublic, CursorPage, JobListItem, Paginated, Post } from '@/types'

function EditCompany({ company, onClose }: { company: CompanyPublic; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [f, setF] = useState({
    name: company.name, legal_name: company.legal_name, trade_name: company.trade_name, description: company.description, industry: company.industry,
    city: company.city, state: company.state, website: company.website, size: company.size, contact_email: company.contact_email, contact_phone: company.contact_phone,
  })
  const save = useMutation({
    mutationFn: () => api.patch<CompanyPublic>('/companies/me/', f),
    onSuccess: (c) => { qc.setQueryData(['company', c.id], c); void qc.invalidateQueries({ queryKey: ME_KEY }); toast.show('Perfil da empresa atualizado.'); onClose() },
  })
  const e = save.error instanceof ApiError ? save.error.fieldErrors : {}
  const locked = company.is_verified
  return (
    <Modal open onClose={onClose} title="Editar perfil da empresa" size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Salvar</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        {save.error && !Object.keys(e).length && <div className="sm:col-span-2"><Alert tone="danger">{(save.error as Error).message}</Alert></div>}
        {locked && <div className="sm:col-span-2"><Alert tone="info">Razão social, nome fantasia e CNPJ ficam bloqueados após a verificação.</Alert></div>}
        <Input label="Nome exibido" value={f.name} onChange={(x) => setF({ ...f, name: x.target.value })} error={e.name} required />
        <Input label="Setor" value={f.industry} onChange={(x) => setF({ ...f, industry: x.target.value })} placeholder="Ex.: Tecnologia" />
        <Input label="Razão social" value={f.legal_name} disabled={locked} onChange={(x) => setF({ ...f, legal_name: x.target.value })} error={e.legal_name} />
        <Input label="Nome fantasia" value={f.trade_name} disabled={locked} onChange={(x) => setF({ ...f, trade_name: x.target.value })} error={e.trade_name} />
        <Textarea className="sm:col-span-2" label="Descrição" rows={5} maxLength={4000} value={f.description} onChange={(x) => setF({ ...f, description: x.target.value })} />
        <Input label="Cidade" value={f.city} onChange={(x) => setF({ ...f, city: x.target.value })} />
        <Select label="UF" options={BR_STATES.map((s) => ({ value: s, label: s }))} placeholder="Selecione" value={f.state} onChange={(x) => setF({ ...f, state: x.target.value })} />
        <Input label="Site" type="url" placeholder="https://" value={f.website} onChange={(x) => setF({ ...f, website: x.target.value })} error={e.website} />
        <Select label="Tamanho" options={COMPANY_SIZES} placeholder="Selecione" value={f.size} onChange={(x) => setF({ ...f, size: x.target.value })} />
        <Input label="E-mail de contato" type="email" value={f.contact_email} onChange={(x) => setF({ ...f, contact_email: x.target.value })} error={e.contact_email} />
        <Input label="Telefone de contato" value={f.contact_phone} onChange={(x) => setF({ ...f, contact_phone: x.target.value })} />
      </div>
    </Modal>
  )
}

function UploadImage({ kind, children, className }: { kind: 'logo' | 'cover'; children: React.ReactNode; className: string }) {
  const input = useRef<HTMLInputElement>(null)
  const qc = useQueryClient()
  const toast = useToast()
  const upload = useMutation({
    mutationFn: (file: File) => { const f = new FormData(); f.append('file', file); return api.post<CompanyPublic>(`/companies/me/image/${kind}/`, f) },
    onSuccess: (c) => { qc.setQueryData(['company', c.id], c); void qc.invalidateQueries({ queryKey: ME_KEY }); toast.show('Imagem atualizada.') },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  return (
    <>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = '' }} />
      <button type="button" onClick={() => input.current?.click()} className={className} disabled={upload.isPending} aria-label={kind === 'logo' ? 'Alterar logo' : 'Alterar capa'}>
        {upload.isPending ? <span className="text-xs">Enviando…</span> : children}
      </button>
    </>
  )
}

export default function CompanyProfilePage() {
  const id = Number(useParams().id)
  const { user } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const isOwn = user?.role === 'COMPANY' && user.profile_id === id
  const [tab, setTab] = useState<'sobre' | 'vagas' | 'publicacoes'>('sobre')
  const [editing, setEditing] = useState(false)
  const company = useQuery({ queryKey: ['company', id], queryFn: () => api.get<CompanyPublic>(`/companies/${id}/`) })
  const jobs = useQuery({
    queryKey: ['jobs', 'company', id],
    queryFn: () => api.get<Paginated<JobListItem>>('/jobs/', { company: id, page_size: 50 }),
    enabled: tab === 'vagas',
  })
  const posts = useQuery({
    queryKey: ['feed', 'author', company.data?.user_id],
    queryFn: () => api.get<CursorPage<Post>>('/feed/', { author: company.data!.user_id }),
    enabled: tab === 'publicacoes' && !!company.data,
  })
  const canMessage = useQuery({
    queryKey: ['can-message', company.data?.user_id],
    queryFn: () => api.get<{ allowed: boolean }>(`/conversations/can-message/${company.data!.user_id}/`),
    enabled: !!company.data && user?.role === 'CANDIDATE',
  })
  const message = useMutation({
    mutationFn: () => api.post<{ id: number }>('/conversations/', { user_id: company.data!.user_id }),
    onSuccess: (c) => navigate(`/mensagens/${c.id}`),
    onError: (e) => toast.show((e as Error).message, 'error'),
  })

  if (company.isPending) return <div className="mx-auto max-w-4xl"><Skeleton className="h-72 rounded-[18px]" /></div>
  if (company.isError) return <Card className="mx-auto max-w-2xl"><ErrorState message="Empresa não encontrada." /></Card>
  const c = company.data
  const vs = VERIFICATION_STATUS[c.verification_status]
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <Card className="overflow-hidden">
        <div className="relative h-36 bg-gradient-to-r from-navy to-brand sm:h-48">
          {c.cover_url && <img src={c.cover_url} alt="" className="absolute inset-0 size-full object-cover" />}
          {isOwn && <UploadImage kind="cover" className="absolute right-3 top-3 flex items-center gap-1.5 rounded-full bg-surface/90 px-3 py-1.5 text-[13px] font-semibold"><Camera className="size-4" /> Capa</UploadImage>}
        </div>
        <div className="px-5 pb-5 sm:px-7">
          <div className="-mt-12 flex items-end justify-between gap-3">
            <div className="relative">
              <Avatar src={c.logo_url} name={c.name} size={112} square className="border-4 border-white bg-surface" />
              {isOwn && <UploadImage kind="logo" className="absolute -bottom-1 -right-1 rounded-full border border-line bg-surface p-2 shadow"><Camera className="size-4" /></UploadImage>}
            </div>
            {isOwn && <Button variant="outline" pill size="sm" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>Editar</Button>}
          </div>
          <h1 className="mt-3 flex items-center gap-2 text-2xl font-bold text-ink">{c.name}{c.is_verified && <VerifiedBadge className="size-5" />}</h1>
          <p className="text-[15px] text-ink-soft">{[c.industry, location(c.city, c.state), labelOf(COMPANY_SIZES, c.size)].filter(Boolean).join(' · ')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Badge tone={vs.tone}>{c.is_verified ? 'Empresa verificada' : `Verificação: ${vs.label.toLowerCase()}`}</Badge>
            {c.is_demo && <Badge tone="muted">Empresa fictícia de demonstração</Badge>}
            <Badge tone="neutral">{c.open_jobs_count} vaga(s) aberta(s)</Badge>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {canMessage.data?.allowed && <Button pill icon={<MessageSquare className="size-4" />} loading={message.isPending} onClick={() => message.mutate()}>Mensagem</Button>}
            {isOwn && <Button pill variant="outline" onClick={() => navigate('/empresa/verificacao')}>Verificação</Button>}
          </div>
        </div>
      </Card>

      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'sobre', label: 'Sobre' }, { value: 'vagas', label: 'Vagas', count: c.open_jobs_count }, { value: 'publicacoes', label: 'Publicações' }]} />

      {tab === 'sobre' && (
        <Card className="p-6">
          <h2 className="text-lg font-bold text-ink">Sobre a empresa</h2>
          <p className="mt-2 whitespace-pre-line text-[15px] leading-7 text-ink-soft">{c.description || 'A empresa ainda não adicionou uma descrição.'}</p>
          <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
            <Info label="Razão social" value={c.legal_name} icon={c.is_verified ? <Lock className="size-3.5" /> : null} />
            <Info label="CNPJ" value={c.cnpj} icon={c.is_verified ? <Lock className="size-3.5" /> : null} />
            {c.website && <Info label="Site" value={<a href={c.website} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-brand hover:underline"><Globe className="size-4" />{c.website.replace(/^https?:\/\//, '')}</a>} />}
            {c.contact_email && <Info label="E-mail" value={<a href={`mailto:${c.contact_email}`} className="inline-flex items-center gap-1 text-brand hover:underline"><Mail className="size-4" />{c.contact_email}</a>} />}
            {c.contact_phone && <Info label="Telefone" value={<span className="inline-flex items-center gap-1"><Phone className="size-4" />{c.contact_phone}</span>} />}
            {c.verified_at && <Info label="Verificada em" value={formatDate(c.verified_at)} />}
          </dl>
        </Card>
      )}
      {tab === 'vagas' && (
        <Card className="divide-y divide-line overflow-hidden">
          {jobs.isPending && <div className="p-4"><Skeleton className="h-20" /></div>}
          {jobs.data?.results.length === 0 && <EmptyState title="Nenhuma vaga aberta no momento" />}
          {jobs.data?.results.map((j) => <JobCard key={j.id} job={j} href={`/vagas?vaga=${j.id}`} />)}
        </Card>
      )}
      {tab === 'publicacoes' && (
        <div className="flex flex-col gap-4">
          {posts.isPending && <Skeleton className="h-40 rounded-[18px]" />}
          {posts.data?.results.length === 0 && <Card><EmptyState title="Nenhuma publicação ainda" /></Card>}
          {posts.data?.results.map((p) => <PostCard key={p.id} post={p} />)}
          {posts.data?.next && <Link to="/feed" className="text-center text-sm text-brand">Ver mais no feed</Link>}
        </div>
      )}
      {editing && <EditCompany company={c} onClose={() => setEditing(false)} />}
    </div>
  )
}

function Info({ label, value, icon }: { label: string; value: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div>
      <dt className="flex items-center gap-1 text-[13px] font-medium text-muted">{label}{icon}</dt>
      <dd className="mt-0.5 text-ink">{value}</dd>
    </div>
  )
}
