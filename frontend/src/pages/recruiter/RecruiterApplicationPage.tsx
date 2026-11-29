import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, MessageSquare } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { MatchBreakdown } from '@/components/match/Match'
import { CvButton } from '@/components/profile/CvButton'
import { Alert, Avatar, Badge, Button, ButtonLink, Card, ErrorState, Select, Skeleton, Textarea } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { formatDate, location, timeAgo } from '@/lib/format'
import { APPLICATION_STATUS, COMPANY_APPLICATION_STATUSES } from '@/lib/options'
import type { RecruiterApplication } from '@/types'

export default function RecruiterApplicationPage() {
  const id = Number(useParams().id)
  const qc = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()
  const [status, setStatus] = useState('')
  const [note, setNote] = useState('')
  const app = useQuery({ queryKey: ['recruiter', 'application', id], queryFn: () => api.get<RecruiterApplication>(`/recruiter/applications/${id}/`) })
  const update = useMutation({
    mutationFn: () => api.patch<RecruiterApplication>(`/recruiter/applications/${id}/`, { status, note }),
    onSuccess: (a) => {
      qc.setQueryData(['recruiter', 'application', id], a)
      void qc.invalidateQueries({ queryKey: ['recruiter'] })
      setStatus(''); setNote('')
      toast.show('Status atualizado. O candidato foi notificado.')
    },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const message = useMutation({
    mutationFn: () => api.post<{ id: number }>('/conversations/', { user_id: app.data!.candidate.user_id, job_id: app.data!.job_id }),
    onSuccess: (c) => navigate(`/mensagens/${c.id}`),
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  if (app.isPending) return <Skeleton className="h-80 rounded-[18px]" />
  if (app.isError) return <Card><ErrorState message="Candidatura não encontrada." /></Card>
  const a = app.data
  const final = ['ACEITA', 'RECUSADA', 'RETIRADA'].includes(a.status)
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <Link to={`/recrutamento/vagas/${a.job_id}`} className="flex items-center gap-1.5 text-sm font-medium text-brand"><ArrowLeft className="size-4" /> {a.job_title}</Link>
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-4">
          <Card className="p-5">
            <div className="flex flex-wrap items-start gap-4">
              <Avatar src={a.candidate.avatar_url} name={a.candidate.full_name} size={72} />
              <div className="min-w-0 flex-1">
                <h1 className="text-xl font-bold text-ink">{a.candidate.full_name}</h1>
                <p className="text-ink-soft">{a.candidate.headline}</p>
                <p className="text-sm text-muted">{[location(a.candidate.city, a.candidate.state), `candidatura em ${formatDate(a.created_at)}`].filter(Boolean).join(' · ')}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">{a.top_skills.map((s) => <span key={s} className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand">{s}</span>)}</div>
              </div>
              <Badge tone={APPLICATION_STATUS[a.status].tone}>{a.status_label}</Badge>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <ButtonLink to={`/perfil/${a.candidate.id}`} pill variant="outline" size="sm">Ver perfil completo</ButtonLink>
              {a.has_cv && <CvButton profileId={a.candidate.id} label={`Currículo${a.cv_filename ? ` (${a.cv_filename})` : ''}`} />}
              <Button pill size="sm" icon={<MessageSquare className="size-4" />} loading={message.isPending} onClick={() => message.mutate()}>Mensagem</Button>
            </div>
          </Card>
          {a.cover_letter && (
            <Card className="p-5"><h2 className="font-bold text-ink">Mensagem do candidato</h2><p className="mt-2 whitespace-pre-line text-[15px] text-ink-soft">{a.cover_letter}</p></Card>
          )}
          {a.match?.breakdown ? (
            <Card className="p-5"><h2 className="mb-3 font-bold text-ink">Compatibilidade com a vaga</h2><MatchBreakdown match={a.match} audience="company" /></Card>
          ) : (
            <Alert tone="info">A compatibilidade desta candidatura ainda não foi calculada.</Alert>
          )}
        </div>
        <div className="flex flex-col gap-4">
          <Card className="p-5">
            <h2 className="font-bold text-ink">Atualizar etapa</h2>
            {final ? <p className="mt-2 text-sm text-muted">Esta candidatura foi finalizada ({a.status_label.toLowerCase()}).</p> : (
              <div className="mt-3 flex flex-col gap-3">
                <Select label="Nova etapa" placeholder="Selecione" value={status} onChange={(e) => setStatus(e.target.value)}
                  options={COMPANY_APPLICATION_STATUSES.filter((s) => s !== a.status).map((s) => ({ value: s, label: APPLICATION_STATUS[s].label }))} />
                <Textarea label="Observação para o histórico (opcional)" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
                <Button disabled={!status} loading={update.isPending} onClick={() => update.mutate()}>Salvar e notificar candidato</Button>
                <p className="text-xs text-muted">A compatibilidade é informativa: nenhuma etapa é alterada automaticamente.</p>
              </div>
            )}
          </Card>
          <Card className="p-5">
            <h2 className="font-bold text-ink">Histórico</h2>
            <ol className="mt-3 flex flex-col gap-2.5 border-l-2 border-brand-100 pl-3 text-sm">
              {a.history?.map((h, i) => (
                <li key={i}><p className="font-semibold text-ink">{h.to_status_label}</p><p className="text-xs text-muted">{timeAgo(h.created_at)}</p>{h.note && <p className="text-ink-soft">{h.note}</p>}</li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </div>
  )
}
