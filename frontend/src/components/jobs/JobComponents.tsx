import { useMutation, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { Bookmark, BookmarkCheck, CheckCircle2, FileText, Flag } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { MatchBreakdown, MatchScore } from '@/components/match/Match'
import { ReportButton } from '@/components/moderation/ReportButton'
import { Alert, Avatar, Badge, Button, ButtonLink, Modal, Tag, Textarea } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { formatSalary, location, timeAgo } from '@/lib/format'
import type { JobDetail, JobListItem } from '@/types'

export function VerifiedBadge({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 14 14" className={clsx('size-[14px] shrink-0', className)} role="img" aria-label="Empresa verificada">
      <title>Empresa verificada</title>
      <circle cx="7" cy="7" r="7" fill="#0052dc" />
      <path d="M4 7.2l2 2 4-4.2" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function jobMeta(job: Pick<JobListItem, 'city' | 'state' | 'work_arrangement' | 'labels'>) {
  return [job.work_arrangement === 'REMOTO' ? 'Remoto' : location(job.city, job.state), job.labels.work_arrangement !== 'Remoto' ? job.labels.work_arrangement : null, job.labels.seniority]
    .filter(Boolean)
    .join(' · ')
}

/** Compact job card used in lists (search, saved, recommendations). */
export function JobCard({ job, active, onSelect, href }: { job: JobListItem; active?: boolean; onSelect?: () => void; href?: string }) {
  const body = (
    <>
      <Avatar src={job.company.logo_url} name={job.company.name} size={48} square />
      <div className="min-w-0 flex-1">
        <p className={clsx('line-clamp-2 font-semibold leading-snug', active ? 'text-brand' : 'text-ink')}>{job.title}</p>
        <p className="mt-0.5 flex items-center gap-1 text-sm text-ink-soft">
          <span className="truncate">{job.company.name}</span>
          {job.company.is_verified && <VerifiedBadge />}
        </p>
        <p className="mt-0.5 truncate text-[13px] text-muted">{jobMeta(job)}</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
          <span>{timeAgo(job.published_at)}</span>
          {job.has_applied && <Badge tone="success">Candidatura enviada</Badge>}
          {job.is_saved && !job.has_applied && <Badge tone="info">Salva</Badge>}
        </div>
      </div>
      {job.match && <MatchScore score={job.match.score} size={46} label={false} />}
    </>
  )
  const cls = clsx(
    'flex w-full items-start gap-3 border-l-[3px] px-4 py-3.5 text-left transition-colors',
    active ? 'border-brand bg-brand-50' : 'border-transparent hover:bg-canvas',
  )
  if (href) return <Link to={href} className={cls}>{body}</Link>
  return <button type="button" onClick={onSelect} className={cls} aria-current={active || undefined}>{body}</button>
}

export function useSaveJob(jobId: number) {
  const qc = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: (save: boolean) =>
      save ? api.post<{ is_saved: boolean }>(`/jobs/${jobId}/save/`) : api.delete<{ is_saved: boolean }>(`/jobs/${jobId}/save/`),
    onSuccess: (_, save) => {
      toast.show(save ? 'Vaga salva.' : 'Vaga removida das salvas.')
      void qc.invalidateQueries({ queryKey: ['jobs'] })
      void qc.invalidateQueries({ queryKey: ['job', jobId] })
      void qc.invalidateQueries({ queryKey: ['recommendations'] })
    },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
}

export function ApplyModal({ job, open, onClose }: { job: Pick<JobListItem, 'id' | 'title' | 'company'>; open: boolean; onClose: () => void }) {
  const [cover, setCover] = useState('')
  const qc = useQueryClient()
  const toast = useToast()
  const { user } = useAuth()
  const apply = useMutation({
    mutationFn: () => api.post(`/jobs/${job.id}/apply/`, { cover_letter: cover }),
    onSuccess: () => {
      toast.show('Candidatura enviada! Acompanhe em Minhas candidaturas.')
      for (const key of [['jobs'], ['job', job.id], ['applications'], ['recommendations']]) void qc.invalidateQueries({ queryKey: key })
      onClose()
    },
  })
  const profileQuery = qc.getQueryData<{ cv_filename?: string }>(['profile', 'me'])
  return (
    <Modal open={open} onClose={onClose} title="Candidatar-se"
      footer={<>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button loading={apply.isPending} onClick={() => apply.mutate()}>Enviar candidatura</Button>
      </>}>
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <Avatar src={job.company.logo_url} name={job.company.name} size={44} square />
          <div>
            <p className="font-semibold text-ink">{job.title}</p>
            <p className="text-sm text-muted">{job.company.name}</p>
          </div>
        </div>
        {apply.error && <Alert tone="danger">{(apply.error as Error).message}</Alert>}
        <p className="text-sm text-muted">
          A empresa verá seu perfil profissional{profileQuery?.cv_filename ? ' e o currículo anexado ao perfil' : ''}.
          {' '}<Link to={`/perfil/${user?.profile_id}`} className="font-medium text-brand hover:underline" onClick={onClose}>Revisar meu perfil</Link>
        </p>
        <Textarea label="Mensagem para a empresa (opcional)" maxLength={3000} value={cover} onChange={(e) => setCover(e.target.value)}
          placeholder="Conte em poucas linhas por que esta vaga combina com você." />
      </div>
    </Modal>
  )
}

/** Full job description panel with apply/save actions and match explanation. */
export function JobDetailPanel({ job }: { job: JobDetail }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [applyOpen, setApplyOpen] = useState(false)
  const save = useSaveJob(job.id)
  const isCandidate = user?.role === 'CANDIDATE'
  const salary = formatSalary(job.salary_min, job.salary_max)
  const required = job.skills.filter((s) => s.is_required)
  const desired = job.skills.filter((s) => !s.is_required)
  const loginTarget = `/entrar?next=${encodeURIComponent(`/vagas?vaga=${job.id}`)}`

  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-col gap-4">
        <div className="flex items-start gap-4">
          <Link to={`/empresas/${job.company.id}`} className="shrink-0">
            <Avatar src={job.company.logo_url} name={job.company.name} size={64} square />
          </Link>
          <div className="min-w-0 flex-1">
            <h2 className="text-2xl font-bold leading-tight text-ink">{job.title}</h2>
            <p className="mt-1 flex items-center gap-1.5 text-[15px] text-ink-soft">
              <Link to={`/empresas/${job.company.id}`} className="font-medium hover:text-brand hover:underline">{job.company.name}</Link>
              {job.company.is_verified && <VerifiedBadge />}
              {job.company.is_demo && <Badge tone="muted">Empresa fictícia (demonstração)</Badge>}
            </p>
            <p className="mt-1 text-sm text-muted">
              {[job.work_arrangement === 'REMOTO' ? null : location(job.city, job.state), `Publicada ${timeAgo(job.published_at)}`].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Tag>{job.labels.work_arrangement}</Tag>
          <Tag>{job.labels.employment_type}</Tag>
          <Tag>{job.labels.seniority}</Tag>
          <Tag>{job.labels.category}</Tag>
          {salary && <Tag>{salary}</Tag>}
        </div>
        {job.status !== 'PUBLICADA' && <Alert tone="warning">Esta vaga não está recebendo candidaturas.</Alert>}
        <div className="flex flex-wrap items-center gap-2">
          {!user && <ButtonLink to={loginTarget} pill size="lg">Entrar para se candidatar</ButtonLink>}
          {isCandidate && (job.has_applied ? (
            <span className="inline-flex h-12 items-center gap-2 rounded-full bg-success-50 px-5 text-[15px] font-semibold text-success">
              <CheckCircle2 className="size-5" /> Candidatura enviada
            </span>
          ) : (
            <Button pill size="lg" onClick={() => setApplyOpen(true)} disabled={job.status !== 'PUBLICADA'}>Candidatar-se</Button>
          ))}
          {isCandidate && (
            <Button pill size="lg" variant="outline" loading={save.isPending} onClick={() => save.mutate(!job.is_saved)}
              icon={job.is_saved ? <BookmarkCheck className="size-5 text-brand" /> : <Bookmark className="size-5" />}>
              {job.is_saved ? 'Salva' : 'Salvar'}
            </Button>
          )}
          {!user && (
            <Button pill size="lg" variant="outline" onClick={() => navigate(loginTarget)} icon={<Bookmark className="size-5" />}>Salvar</Button>
          )}
          {user && user.role !== 'ADMIN' && <ReportButton targetType="JOB" targetId={job.id} label={<Flag className="size-4" />} />}
        </div>
      </header>

      {isCandidate && job.match?.breakdown && (
        <section className="rounded-[16px] bg-surface-alt p-4">
          <h3 className="mb-3 text-base font-bold text-ink">Por que esta vaga combina com você</h3>
          <MatchBreakdown match={job.match} />
        </section>
      )}
      {isCandidate && !job.match && job.status === 'PUBLICADA' && (
        <Alert tone="info" title="Compatibilidade em cálculo">
          As recomendações são atualizadas automaticamente em segundo plano após mudanças no seu perfil ou na vaga.
        </Alert>
      )}

      <Section title="Sobre a vaga"><p className="whitespace-pre-line">{job.description}</p></Section>
      {job.responsibilities && <Section title="Responsabilidades"><p className="whitespace-pre-line">{job.responsibilities}</p></Section>}
      {required.length > 0 && (
        <Section title="Habilidades essenciais">
          <div className="flex flex-wrap gap-2">{required.map((s) => <Tag key={s.name}>{s.name}</Tag>)}</div>
        </Section>
      )}
      {desired.length > 0 && (
        <Section title="Habilidades desejáveis">
          <div className="flex flex-wrap gap-2">{desired.map((s) => <span key={s.name} className="rounded-full border border-line px-3 py-1 text-[13px] text-ink-soft">{s.name}</span>)}</div>
        </Section>
      )}
      {(job.required_education_level || job.certifications.length > 0 || job.min_years_experience !== null) && (
        <Section title="Requisitos adicionais">
          <ul className="flex flex-col gap-1.5">
            {job.min_years_experience !== null && <li>Experiência: {job.min_years_experience}+ ano(s)</li>}
            {job.required_education_level && (
              <li>
                Formação: {educationLabel(job.required_education_level)}{job.education_field && ` em ${job.education_field}`}
                {' '}({job.education_required ? 'obrigatória' : 'desejável'})
              </li>
            )}
            {job.certifications.length > 0 && (
              <li className="flex items-start gap-1.5"><FileText className="mt-0.5 size-4 text-muted" />
                Certificações ({job.certifications_required ? 'obrigatórias' : 'desejáveis'}): {job.certifications.join(', ')}</li>
            )}
          </ul>
        </Section>
      )}
      {applyOpen && <ApplyModal job={job} open={applyOpen} onClose={() => setApplyOpen(false)} />}
    </article>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-lg font-bold text-ink">{title}</h3>
      <div className="text-[15px] leading-7 text-ink-soft">{children}</div>
    </section>
  )
}

function educationLabel(value: string) {
  const map: Record<string, string> = { MEDIO: 'Ensino médio', TECNICO: 'Técnico', TECNOLOGO: 'Tecnólogo', GRADUACAO: 'Graduação', POS: 'Pós-graduação', MESTRADO: 'Mestrado', DOUTORADO: 'Doutorado' }
  return map[value] ?? value
}
