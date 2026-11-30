import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Briefcase, Plus, Sparkles, Users } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { Alert, Badge, Button, ButtonLink, Card, EmptyState, ErrorState, Skeleton, Tabs } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { APPLICATION_STATUS, JOB_STATUS } from '@/lib/options'
import type { RecruiterJob } from '@/types'

interface Stats {
  jobs: Record<string, number>
  applications_total: number
  applications_last_7_days: number
  applications_by_status: Record<string, number>
  recommended_candidates: number
}

function StatTile({ label, value, icon: Icon }: { label: string; value: number | string; icon: typeof Briefcase }) {
  return (
    <Card className="flex items-center gap-4 p-4">
      <span className="flex size-11 items-center justify-center rounded-[12px] bg-brand-150 text-brand"><Icon className="size-5" /></span>
      <div><p className="text-2xl font-bold text-ink">{value}</p><p className="text-[13px] text-muted">{label}</p></div>
    </Card>
  )
}

export default function RecruiterDashboard() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const toast = useToast()
  const [tab, setTab] = useState<string>('PUBLICADA')
  const stats = useQuery({ queryKey: ['recruiter', 'stats'], queryFn: () => api.get<Stats>('/recruiter/stats/') })
  const jobs = useQuery({ queryKey: ['recruiter', 'jobs', tab], queryFn: () => api.get<RecruiterJob[]>('/recruiter/jobs/', { status: tab }) })
  const action = useMutation({
    mutationFn: ({ id, act }: { id: number; act: 'publish' | 'close' }) => api.post(`/recruiter/jobs/${id}/${act}/`),
    onSuccess: (_, v) => { toast.show(v.act === 'publish' ? 'Vaga publicada.' : 'Vaga encerrada.'); void qc.invalidateQueries({ queryKey: ['recruiter'] }) },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const s = stats.data
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">Recrutamento</h1>
          <p className="text-sm text-muted">Gerencie vagas, candidaturas e candidatos recomendados.</p>
        </div>
        <ButtonLink to="/recrutamento/vagas/nova" pill><Plus className="size-4" /> Nova vaga</ButtonLink>
      </div>
      {user?.verification_status === 'REJEITADA' && <Alert tone="danger" title="Verificação rejeitada">Empresas com verificação rejeitada não podem publicar vagas.</Alert>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.isPending ? [1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-20 rounded-[18px]" />) : s && <>
          <StatTile label="Vagas publicadas" value={s.jobs.PUBLICADA ?? 0} icon={Briefcase} />
          <StatTile label="Candidaturas recebidas" value={s.applications_total} icon={Users} />
          <StatTile label="Nos últimos 7 dias" value={s.applications_last_7_days} icon={Users} />
          <StatTile label="Candidatos recomendados" value={s.recommended_candidates} icon={Sparkles} />
        </>}
      </div>
      {s && s.applications_total > 0 && (
        <Card className="p-4">
          <p className="mb-2 text-sm font-semibold text-ink">Candidaturas por etapa</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(s.applications_by_status).filter(([, n]) => n > 0).map(([st, n]) => (
              <Badge key={st} tone={APPLICATION_STATUS[st].tone}>{APPLICATION_STATUS[st].label}: {n}</Badge>
            ))}
          </div>
        </Card>
      )}
      <Card className="overflow-hidden">
        <div className="px-2">
          <Tabs value={tab} onChange={setTab} tabs={['PUBLICADA', 'RASCUNHO', 'ENCERRADA', 'REMOVIDA'].map((v) => ({ value: v, label: `${JOB_STATUS[v].label}s`, count: s?.jobs[v] }))} />
        </div>
        {jobs.isPending && <div className="space-y-2 p-4"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>}
        {jobs.isError && <ErrorState onRetry={() => jobs.refetch()} />}
        {jobs.data?.length === 0 && (
          <EmptyState icon={<Briefcase className="size-6" />} title="Nenhuma vaga nesta lista"
            action={tab === 'PUBLICADA' || tab === 'RASCUNHO' ? <ButtonLink to="/recrutamento/vagas/nova" size="sm">Criar vaga</ButtonLink> : undefined} />
        )}
        <ul className="divide-y divide-line">
          {jobs.data?.map((j) => (
            <li key={j.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
              <div className="min-w-0 flex-1">
                <Link to={`/recrutamento/vagas/${j.id}`} className="font-semibold text-ink hover:text-brand">{j.title}</Link>
                <p className="text-[13px] text-muted">
                  {[j.labels.seniority, j.labels.work_arrangement, j.published_at ? `publicada em ${formatDate(j.published_at)}` : `criada em ${formatDate(j.created_at)}`].join(' · ')}
                </p>
                {j.moderation_note && <p className="mt-1 text-[13px] text-danger">Moderação: {j.moderation_note}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="neutral">{j.applications_count} candidatura(s)</Badge>
                {j.new_applications_count > 0 && <Badge tone="brand">{j.new_applications_count} nova(s)</Badge>}
                {j.status === 'PUBLICADA' && <ButtonLink to={`/recrutamento/vagas/${j.id}/recomendados`} size="sm" variant="secondary" pill>Recomendados</ButtonLink>}
                {j.status !== 'REMOVIDA' && <ButtonLink to={`/recrutamento/vagas/${j.id}/editar`} size="sm" variant="outline" pill>Editar</ButtonLink>}
                {j.status === 'RASCUNHO' && <Button size="sm" pill loading={action.isPending} onClick={() => action.mutate({ id: j.id, act: 'publish' })}>Publicar</Button>}
                {j.status === 'PUBLICADA' && <Button size="sm" variant="ghost" onClick={() => window.confirm('Encerrar esta vaga? Ela deixa de receber candidaturas.') && action.mutate({ id: j.id, act: 'close' })}>Encerrar</Button>}
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
