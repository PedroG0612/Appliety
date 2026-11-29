import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { ClipboardList } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { VerifiedBadge } from '@/components/jobs/JobComponents'
import { Avatar, Badge, Button, ButtonLink, Card, EmptyState, ErrorState, Skeleton, Tabs } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { formatDate, location, timeAgo } from '@/lib/format'
import { APPLICATION_STATUS } from '@/lib/options'
import type { CandidateApplication, Paginated } from '@/types'

const STEPS = ['ENVIADA', 'EM_ANALISE', 'EM_ANDAMENTO', 'ENTREVISTA', 'ACEITA'] as const

function Progress({ status }: { status: string }) {
  if (status === 'RECUSADA' || status === 'RETIRADA') return null
  const idx = STEPS.indexOf(status as (typeof STEPS)[number])
  return (
    <ol className="mt-3 flex items-center gap-1" aria-label="Etapas do processo">
      {STEPS.map((s, i) => (
        <li key={s} className="flex flex-1 flex-col gap-1">
          <span className={clsx('h-1.5 rounded-full', i <= idx ? 'bg-brand' : 'bg-brand-100')} />
          <span className={clsx('hidden text-[11px] sm:block', i <= idx ? 'font-semibold text-brand' : 'text-subtle')}>{APPLICATION_STATUS[s].label}</span>
        </li>
      ))}
    </ol>
  )
}

export default function MyApplicationsPage() {
  const [tab, setTab] = useState<'active' | 'closed'>('active')
  const [params] = useSearchParams()
  const highlight = Number(params.get('id'))
  const qc = useQueryClient()
  const toast = useToast()
  const apps = useQuery({
    queryKey: ['applications', tab],
    queryFn: () => api.get<Paginated<CandidateApplication>>('/applications/', { status: tab, page_size: 100 }),
  })
  const withdraw = useMutation({
    mutationFn: (id: number) => api.post(`/applications/${id}/withdraw/`),
    onSuccess: () => { toast.show('Candidatura retirada.'); void qc.invalidateQueries({ queryKey: ['applications'] }); void qc.invalidateQueries({ queryKey: ['jobs'] }) },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-2xl font-bold text-ink">Minhas candidaturas</h1>
      <p className="mt-1 text-sm text-muted">O status é atualizado pela empresa responsável por cada vaga.</p>
      <div className="mt-4"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'active', label: 'Em andamento' }, { value: 'closed', label: 'Finalizadas' }]} /></div>
      <div className="mt-4 flex flex-col gap-3">
        {apps.isPending && [1, 2, 3].map((i) => <Skeleton key={i} className="h-36 rounded-[18px]" />)}
        {apps.isError && <Card><ErrorState onRetry={() => apps.refetch()} /></Card>}
        {apps.data?.results.length === 0 && (
          <Card><EmptyState icon={<ClipboardList className="size-6" />} title={tab === 'active' ? 'Nenhuma candidatura em andamento' : 'Nenhuma candidatura finalizada'}
            action={tab === 'active' ? <ButtonLink to="/vagas" size="sm">Buscar vagas</ButtonLink> : undefined} /></Card>
        )}
        {apps.data?.results.map((a) => {
          const st = APPLICATION_STATUS[a.status]
          return (
            <Card key={a.id} as="article" className={clsx('p-5', a.id === highlight && 'ring-2 ring-brand')}>
              <div className="flex flex-wrap items-start gap-4">
                <Link to={`/empresas/${a.job.company.id}`}><Avatar src={a.job.company.logo_url} name={a.job.company.name} size={52} square /></Link>
                <div className="min-w-0 flex-1">
                  <Link to={`/vagas?vaga=${a.job.id}`} className="text-lg font-semibold text-ink hover:text-brand">{a.job.title}</Link>
                  <p className="flex items-center gap-1 text-sm text-ink-soft">{a.job.company.name}{a.job.company.is_verified && <VerifiedBadge />}</p>
                  <p className="text-[13px] text-muted">{[a.job.work_arrangement === 'REMOTO' ? 'Remoto' : location(a.job.city, a.job.state), a.job.labels.seniority].join(' · ')}</p>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <Badge tone={st.tone}>{st.label}</Badge>
                  <span className="text-xs text-muted">Enviada em {formatDate(a.created_at)}</span>
                </div>
              </div>
              <Progress status={a.status} />
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer font-medium text-brand">Histórico e detalhes</summary>
                <ul className="mt-2 flex flex-col gap-1.5 border-l-2 border-brand-100 pl-3">
                  {a.history.map((h, i) => (
                    <li key={i} className="text-ink-soft"><span className="font-semibold text-ink">{h.to_status_label}</span> · {timeAgo(h.created_at)}{h.note && ` — ${h.note}`}</li>
                  ))}
                </ul>
                {a.cover_letter && <p className="mt-3 whitespace-pre-line rounded-[12px] bg-canvas p-3 text-ink-soft">{a.cover_letter}</p>}
                {a.cv_filename && <p className="mt-2 text-muted">Currículo enviado: {a.cv_filename}</p>}
              </details>
              {!['ACEITA', 'RECUSADA', 'RETIRADA'].includes(a.status) && (
                <div className="mt-3 flex justify-end">
                  <Button size="sm" variant="ghost" loading={withdraw.isPending && withdraw.variables === a.id}
                    onClick={() => window.confirm('Retirar esta candidatura? A empresa deixará de considerá-la.') && withdraw.mutate(a.id)}>
                    Retirar candidatura
                  </Button>
                </div>
              )}
            </Card>
          )
        })}
      </div>
    </div>
  )
}
