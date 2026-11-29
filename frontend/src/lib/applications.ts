import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { location as formatLocation } from '@/lib/format'
import type { ApplicationStatus, CandidateApplication, Paginated } from '@/types'

export const CLOSED_STATUSES: ApplicationStatus[] = ['ACEITA', 'RECUSADA', 'RETIRADA']

// The four stages drawn on application cards. "Em andamento" is shown as part of the review stage.
export const STAGES = ['Enviada', 'Em análise', 'Entrevista', 'Contratação'] as const
export const STAGE_OF: Record<ApplicationStatus, number> = {
  ENVIADA: 0, EM_ANALISE: 1, EM_ANDAMENTO: 1, ENTREVISTA: 2, ACEITA: 3, RECUSADA: -1, RETIRADA: -1,
}

export const STATUS_PILL: Record<ApplicationStatus, { label: string; className: string }> = {
  ENVIADA: { label: 'Candidatura enviada', className: 'bg-brand-soft text-brand' },
  EM_ANALISE: { label: 'Em análise', className: 'bg-brand-soft text-brand' },
  EM_ANDAMENTO: { label: 'Em andamento', className: 'bg-brand-soft text-brand' },
  ENTREVISTA: { label: 'Entrevista agendada', className: 'bg-success-soft text-success-ink' },
  ACEITA: { label: 'Contratação aprovada', className: 'bg-success-soft text-success-ink' },
  RECUSADA: { label: 'Não selecionada', className: 'bg-danger-50 text-danger-ink' },
  RETIRADA: { label: 'Retirada', className: 'bg-chip text-muted' },
}

export const STATUS_MESSAGE: Record<ApplicationStatus, string> = {
  ENVIADA: 'Tudo certo! A empresa recebeu sua candidatura.',
  EM_ANALISE: 'Seu perfil está sendo avaliado pela empresa.',
  EM_ANDAMENTO: 'Você avançou no processo. Fique de olho nas próximas etapas.',
  ENTREVISTA: 'Você foi chamado(a) para entrevista. Prepare-se!',
  ACEITA: 'Parabéns! A empresa aprovou sua contratação.',
  RECUSADA: 'A empresa seguiu com outros perfis desta vez.',
  RETIRADA: 'Você retirou esta candidatura.',
}

/** Highest stage this application reached (closed ones keep the stage they stopped at). */
export function reachedStage(a: CandidateApplication): number {
  const own = STAGE_OF[a.status]
  if (own >= 0) return own
  return Math.max(0, ...a.history.map((h) => STAGE_OF[h.to_status] ?? 0))
}

/** The company's note attached to the current status, if any. */
export function lastNote(a: CandidateApplication): string {
  return [...a.history].reverse().find((h) => h.to_status === a.status && h.note)?.note ?? ''
}

export function companyLine(a: CandidateApplication) {
  const where = a.job.work_arrangement === 'REMOTO' ? 'Remoto' : formatLocation(a.job.city, a.job.state) || a.job.labels.work_arrangement
  return [a.job.company.name, where].filter(Boolean).join(' · ')
}

/** The application to highlight as "next step": an interview first, otherwise the most advanced active one. */
export function focusApplication(apps: CandidateApplication[]): CandidateApplication | undefined {
  const active = apps.filter((a) => !CLOSED_STATUSES.includes(a.status))
  return active.find((a) => a.status === 'ENTREVISTA')
    ?? [...active].sort((a, b) => reachedStage(b) - reachedStage(a) || b.updated_at.localeCompare(a.updated_at))[0]
}

/** All of the signed-in candidate's applications (the API caps a page at 100). */
export function useMyApplications(enabled = true) {
  return useQuery({
    queryKey: ['applications', 'all'],
    queryFn: () => api.get<Paginated<CandidateApplication>>('/applications/', { page_size: 100 }),
    enabled,
  })
}
