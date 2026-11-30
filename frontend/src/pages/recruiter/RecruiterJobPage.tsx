import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowLeft, ChevronDown, ChevronUp, MessageSquare, Sparkles, Users } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { MatchBreakdown, MatchScore } from '@/components/match/Match'
import { Avatar, Badge, Button, ButtonLink, Card, EmptyState, ErrorState, Select, Skeleton, Tabs } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { location, timeAgo } from '@/lib/format'
import { APPLICATION_STATUS, JOB_STATUS } from '@/lib/options'
import type { CandidateRecommendation, Paginated, RecruiterApplication, RecruiterJob } from '@/types'

function Applications({ jobId }: { jobId: number }) {
  const [status, setStatus] = useState('')
  const [sort, setSort] = useState('match')
  const [q, setQ] = useState('')
  const apps = useQuery({
    queryKey: ['recruiter', 'applications', jobId, status, sort, q],
    queryFn: () => api.get<Paginated<RecruiterApplication>>('/recruiter/applications/', { job: jobId, status, sort, q, page_size: 100 }),
  })
  return (
    <>
      <div className="flex flex-col gap-2 border-b border-line p-4 sm:flex-row">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar por nome, título ou habilidade" aria-label="Filtrar candidatos"
          className="h-10 flex-1 rounded-[12px] border border-line px-3 text-sm focus:border-brand focus:outline-none" />
        <Select aria-label="Status" className="sm:w-48" options={Object.entries(APPLICATION_STATUS).map(([v, s]) => ({ value: v, label: s.label }))} placeholder="Todos os status" value={status} onChange={(e) => setStatus(e.target.value)} />
        <Select aria-label="Ordenar" className="sm:w-48" options={[{ value: 'match', label: 'Mais compatíveis' }, { value: '', label: 'Mais recentes' }]} value={sort} onChange={(e) => setSort(e.target.value)} />
      </div>
      {apps.isPending && <div className="space-y-2 p-4"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>}
      {apps.isError && <ErrorState onRetry={() => apps.refetch()} />}
      {apps.data?.results.length === 0 && <EmptyState icon={<Users className="size-6" />} title="Nenhuma candidatura encontrada" />}
      <ul className="divide-y divide-line">
        {apps.data?.results.map((a) => (
          <li key={a.id}>
            <Link to={`/recrutamento/candidaturas/${a.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3.5 hover:bg-canvas">
              <Avatar src={a.candidate.avatar_url} name={a.candidate.full_name} size={48} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink">{a.candidate.full_name}</p>
                <p className="truncate text-sm text-ink-soft">{a.candidate.headline}</p>
                <p className="truncate text-xs text-muted">{[location(a.candidate.city, a.candidate.state), `candidatura ${timeAgo(a.created_at)}`, a.top_skills.slice(0, 4).join(', ')].filter(Boolean).join(' · ')}</p>
              </div>
              <Badge tone={APPLICATION_STATUS[a.status].tone}>{a.status_label}</Badge>
              {a.match && <MatchScore score={a.match.score} size={46} label={false} />}
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}

function Recommended({ jobId }: { jobId: number }) {
  const [open, setOpen] = useState<number | null>(null)
  const navigate = useNavigate()
  const toast = useToast()
  const recs = useQuery({
    queryKey: ['recruiter', 'recommendations', jobId],
    queryFn: () => api.get<{ results: CandidateRecommendation[]; updating: boolean }>(`/recommendations/jobs/${jobId}/candidates/`, { limit: 30 }),
    refetchInterval: (q) => (q.state.data?.updating ? 8000 : false),
  })
  const message = useMutation({
    mutationFn: (userId: number) => api.post<{ id: number }>('/conversations/', { user_id: userId, job_id: jobId }),
    onSuccess: (c) => navigate(`/mensagens/${c.id}`),
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  return (
    <div className="p-4">
      <p className="mb-3 flex items-start gap-2 text-sm text-muted">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-brand" />
        Ranking calculado automaticamente entre candidatos que permitem ser encontrados por empresas. É uma recomendação explicável — a decisão é sempre da sua equipe.
      </p>
      {recs.data?.updating && <p className="mb-3 text-xs text-muted">Atualizando recomendações…</p>}
      {recs.isPending && <div className="space-y-2"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>}
      {recs.isError && <ErrorState onRetry={() => recs.refetch()} />}
      {recs.data?.results.length === 0 && <EmptyState title="Nenhum candidato compatível ainda" description="Novos perfis compatíveis aparecem aqui automaticamente." />}
      <ul className="flex flex-col gap-3">
        {recs.data?.results.map((r) => (
          <li key={r.candidate.id} className="rounded-[16px] border border-line p-4">
            <div className="flex flex-wrap items-start gap-3">
              <Link to={`/perfil/${r.candidate.id}`}><Avatar src={r.candidate.avatar_url} name={r.candidate.full_name} size={56} /></Link>
              <div className="min-w-0 flex-1">
                <Link to={`/perfil/${r.candidate.id}`} className="font-semibold text-ink hover:text-brand hover:underline">{r.candidate.full_name}</Link>
                <p className="text-sm text-ink-soft">{r.candidate.headline}</p>
                <p className="text-xs text-muted">{[location(r.candidate.city, r.candidate.state), r.experience_summary].filter(Boolean).join(' · ')}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">{r.skills.map((s) => <span key={s} className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand">{s}</span>)}</div>
                <p className="mt-2 text-[13px] text-ink-soft">{r.match.summary}</p>
              </div>
              <div className="flex flex-col items-center gap-2">
                <MatchScore score={r.match.score} />
                {r.has_applied && <Badge tone="success">Candidatou-se</Badge>}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <ButtonLink to={`/perfil/${r.candidate.id}`} size="sm" variant="outline" pill>Ver perfil</ButtonLink>
              <Button size="sm" pill icon={<MessageSquare className="size-4" />} loading={message.isPending && message.variables === r.candidate.user_id}
                onClick={() => message.mutate(r.candidate.user_id)}>Convidar para conversar</Button>
              <Button size="sm" variant="ghost" onClick={() => setOpen(open === r.candidate.id ? null : r.candidate.id)}
                icon={open === r.candidate.id ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}>Por que foi recomendado</Button>
            </div>
            {open === r.candidate.id && <div className="mt-3 rounded-[14px] bg-surface-alt p-3"><MatchBreakdown match={r.match} audience="company" /></div>}
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function RecruiterJobPage({ initialTab = 'candidaturas' }: { initialTab?: 'candidaturas' | 'recomendados' }) {
  const id = Number(useParams().id)
  const [tab, setTab] = useState(initialTab)
  const job = useQuery({ queryKey: ['recruiter', 'job', id], queryFn: () => api.get<RecruiterJob>(`/recruiter/jobs/${id}/`) })
  if (job.isPending) return <Skeleton className="h-64 rounded-[18px]" />
  if (job.isError) return <Card><ErrorState message="Vaga não encontrada." /></Card>
  const j = job.data
  return (
    <div className="flex flex-col gap-4">
      <Link to="/recrutamento" className="flex items-center gap-1.5 text-sm font-medium text-brand"><ArrowLeft className="size-4" /> Recrutamento</Link>
      <Card className="flex flex-wrap items-start justify-between gap-3 p-5">
        <div>
          <h1 className="text-2xl font-bold text-ink">{j.title}</h1>
          <p className="text-sm text-muted">{[j.labels.seniority, j.labels.work_arrangement, j.labels.employment_type, location(j.city, j.state)].filter(Boolean).join(' · ')}</p>
          <div className="mt-2 flex gap-2"><Badge tone={JOB_STATUS[j.status].tone}>{JOB_STATUS[j.status].label}</Badge><Badge>{j.applications_count} candidatura(s)</Badge></div>
        </div>
        <div className="flex gap-2">
          {j.status === 'PUBLICADA' && <ButtonLink to={`/vagas?vaga=${j.id}`} size="sm" variant="ghost">Ver anúncio</ButtonLink>}
          {j.status !== 'REMOVIDA' && <ButtonLink to={`/recrutamento/vagas/${j.id}/editar`} size="sm" variant="outline" pill>Editar</ButtonLink>}
        </div>
      </Card>
      <Card className="overflow-hidden">
        <div className="px-2"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'candidaturas', label: 'Candidaturas', count: j.applications_count }, { value: 'recomendados', label: 'Candidatos recomendados' }]} /></div>
        {tab === 'candidaturas' ? <Applications jobId={id} /> : j.status === 'PUBLICADA'
          ? <Recommended jobId={id} />
          : <EmptyState title="Publique a vaga para ver recomendações" description="O ranking de candidatos é calculado para vagas publicadas." />}
      </Card>
    </div>
  )
}
