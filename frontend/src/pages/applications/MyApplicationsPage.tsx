import { useMutation, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowRight, ChevronDown, ClipboardList, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { VerifiedBadge } from '@/components/jobs/JobComponents'
import { NextStepCard, PageHero, ProfileProgressCard, TipCard } from '@/components/journey'
import { Avatar, Button, EmptyState, ErrorState, Modal, Skeleton } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { CLOSED_STATUSES as CLOSED, companyLine, lastNote, reachedStage, STAGES, STATUS_MESSAGE, STATUS_PILL, useMyApplications } from '@/lib/applications'
import { formatDate, timeAgo } from '@/lib/format'
import { CARD, CONTAINER, LINE, PILL_LINK } from '@/lib/ui-tokens'
import type { ApplicationStatus, CandidateApplication } from '@/types'

type Tab = 'todas' | 'enviadas' | 'analise' | 'entrevistas' | 'encerradas'
type Sort = 'recent' | 'oldest' | 'updated'
const TAB_FILTER: Record<Tab, (s: ApplicationStatus) => boolean> = {
  todas: () => true,
  enviadas: (s) => s === 'ENVIADA',
  analise: (s) => s === 'EM_ANALISE' || s === 'EM_ANDAMENTO',
  entrevistas: (s) => s === 'ENTREVISTA',
  encerradas: (s) => CLOSED.includes(s),
}

// -- pieces -------------------------------------------------------------------------------------------
function StatCard({ value, label, hint, tone }: { value: number | undefined; label: string; hint: string; tone: 'brand' | 'slate' | 'green' }) {
  return (
    <div className={`${CARD} flex flex-col gap-[10px] p-[16px] sm:flex-row sm:items-center sm:gap-[18px] sm:px-[24px] sm:py-[22px]`}>
      <span className={clsx('text-[30px] font-extrabold leading-none tabular-nums', tone === 'brand' ? 'text-brand' : tone === 'green' ? 'text-success-ink' : 'text-ink-soft')}>
        {value === undefined ? '–' : String(value).padStart(2, '0')}
      </span>
      <span>
        <span className="block text-[14px] font-semibold text-ink">{label}</span>
        <span className="mt-[3px] block text-[12px] text-muted">{hint}</span>
      </span>
    </div>
  )
}

function Stepper({ app }: { app: CandidateApplication }) {
  const closed = app.status === 'RECUSADA' || app.status === 'RETIRADA'
  const reached = reachedStage(app)
  return (
    <ol className="mt-[18px] grid grid-cols-4 gap-[10px]" aria-label="Etapas do processo">
      {STAGES.map((label, i) => {
        const done = i <= reached
        const current = i === reached && !closed
        const green = current && (app.status === 'ENTREVISTA' || app.status === 'ACEITA')
        return (
          <li key={label} aria-current={current ? 'step' : undefined}>
            <span className={clsx('block h-[4px] rounded-full', !done ? 'bg-track' : closed ? 'bg-control' : 'bg-brand')} />
            <span className={clsx('mt-[8px] block truncate text-[12px]',
              current ? clsx('font-semibold', green ? 'text-success-ink' : 'text-brand') : done && !closed ? 'text-brand' : 'text-muted')}>
              {label}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

function ApplicationCard({ app, onOpen }: { app: CandidateApplication; onOpen: () => void }) {
  const pill = STATUS_PILL[app.status]
  const note = lastNote(app)
  const updated = app.updated_at !== app.created_at
  return (
    <article className={`${CARD} px-[22px] pb-[18px] pt-[20px] sm:px-[26px]`}>
      <div className="flex items-start gap-4">
        <Link to={`/empresas/${app.job.company.id}`} className="shrink-0">
          <Avatar src={app.job.company.logo_url} name={app.job.company.name} size={44} square />
        </Link>
        <div className="min-w-0 flex-1">
          <button type="button" onClick={onOpen} className="text-left text-[18px] font-bold leading-[24px] text-ink hover:text-brand">
            {app.job.title}
          </button>
          <p className="mt-[3px] flex flex-wrap items-center gap-1 text-[13px] text-muted">
            {companyLine(app)}{app.job.company.is_verified && <VerifiedBadge />}
          </p>
        </div>
        <span className={clsx('hidden shrink-0 rounded-full px-[16px] py-[6px] text-[12px] font-semibold sm:inline-block sm:min-w-[150px] sm:text-center', pill.className)}>
          {pill.label}
        </span>
      </div>
      <span className={clsx('mt-3 inline-block rounded-full px-[14px] py-[5px] text-[12px] font-semibold sm:hidden', pill.className)}>{pill.label}</span>
      <div className="flex items-end gap-6">
        <div className="min-w-0 flex-1 sm:max-w-[600px]"><Stepper app={app} /></div>
        <p className="mb-[2px] hidden shrink-0 text-[12px] text-muted md:block">
          {updated ? `Atualizada ${timeAgo(app.updated_at)}` : `Enviada ${timeAgo(app.created_at)}`}
        </p>
      </div>
      <div className={`mt-[16px] flex flex-wrap items-center justify-between gap-3 border-t ${LINE} pt-[14px]`}>
        <p className={clsx('min-w-0 flex-1 text-[13px]', app.status === 'ENTREVISTA' || app.status === 'ACEITA' ? 'text-success-ink' : app.status === 'RECUSADA' ? 'text-danger-ink' : 'text-muted')}>
          {note || STATUS_MESSAGE[app.status]}
        </p>
        <button type="button" onClick={onOpen} className={PILL_LINK}>Ver candidatura <ArrowRight className="size-4" /></button>
      </div>
    </article>
  )
}

function ApplicationDetail({ app }: { app: CandidateApplication }) {
  const qc = useQueryClient()
  const toast = useToast()
  const withdraw = useMutation({
    mutationFn: () => api.post(`/applications/${app.id}/withdraw/`),
    onSuccess: () => { toast.show('Candidatura retirada.'); void qc.invalidateQueries({ queryKey: ['applications'] }); void qc.invalidateQueries({ queryKey: ['jobs'] }) },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const pill = STATUS_PILL[app.status]
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start gap-4">
        <Avatar src={app.job.company.logo_url} name={app.job.company.name} size={52} square />
        <div className="min-w-0 flex-1">
          <p className="text-[18px] font-bold text-ink">{app.job.title}</p>
          <p className="text-[13px] text-muted">{companyLine(app)} · {app.job.labels.seniority}</p>
          <span className={clsx('mt-2 inline-block rounded-full px-[14px] py-[5px] text-[12px] font-semibold', pill.className)}>{pill.label}</span>
        </div>
      </div>
      <Stepper app={app} />
      <section>
        <h3 className="text-[15px] font-semibold text-ink">Histórico</h3>
        <ul className="mt-2 flex flex-col gap-2 border-l-2 border-brand-100 pl-3 text-[14px]">
          {[...app.history].reverse().map((h, i) => (
            <li key={i} className="text-ink-soft">
              <span className="font-semibold text-ink">{h.to_status_label}</span> · {formatDate(h.created_at)} ({timeAgo(h.created_at)})
              {h.note && <span className="block text-muted">{h.note}</span>}
            </li>
          ))}
        </ul>
      </section>
      {app.cover_letter && (
        <section>
          <h3 className="text-[15px] font-semibold text-ink">Carta de apresentação</h3>
          <p className="mt-2 whitespace-pre-line rounded-[12px] bg-canvas p-3 text-[14px] text-ink-soft">{app.cover_letter}</p>
        </section>
      )}
      {app.cv_filename && <p className="text-[14px] text-muted">Currículo enviado: {app.cv_filename}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Link to={`/vagas?vaga=${app.job.id}`} className={PILL_LINK}>Ver vaga</Link>
        {!CLOSED.includes(app.status) && (
          <Button size="sm" variant="ghost" loading={withdraw.isPending}
            onClick={() => window.confirm('Retirar esta candidatura? A empresa deixará de considerá-la.') && withdraw.mutate()}>
            Retirar candidatura
          </Button>
        )}
      </div>
    </div>
  )
}

// -- right column -------------------------------------------------------------------------------
function LatestUpdates({ apps }: { apps: CandidateApplication[] }) {
  const updates = apps
    .flatMap((a) => a.history.map((h) => ({ company: a.job.company.name, label: h.to_status_label, at: h.created_at, key: `${a.id}-${h.created_at}` })))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 4)
  return (
    <section className={`${CARD} p-[22px]`}>
      <h2 className="text-[18px] font-bold leading-[26px] text-ink">Últimas atualizações</h2>
      {updates.length === 0 && <p className="mt-3 text-[14px] text-muted">Nenhuma atualização ainda.</p>}
      <ul className="mt-[14px] flex flex-col gap-[16px]">
        {updates.map((u) => (
          <li key={u.key} className="flex gap-3">
            <span aria-hidden className="mt-[7px] size-[6px] shrink-0 rounded-full bg-brand" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-semibold text-ink">{u.company}</p>
              <p className="text-[13px] text-muted">{u.label === 'Enviada' ? 'Candidatura enviada' : u.label}</p>
            </div>
            <span className="shrink-0 text-[12px] text-muted first-letter:uppercase">{timeAgo(u.at)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

// -- page ----------------------------------------------------------------------------------------------
export default function MyApplicationsPage() {
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const tab = (params.get('aba') as Tab) in TAB_FILTER ? (params.get('aba') as Tab) : 'todas'
  const sort: Sort = (['recent', 'oldest', 'updated'] as const).find((s) => s === params.get('ordem')) ?? 'recent'
  const openId = params.get('id') ? Number(params.get('id')) : null

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    setParams(next, { replace: true })
  }

  const apps = useMyApplications()
  const all = useMemo(() => apps.data?.results ?? [], [apps.data])
  const counts = useMemo(
    () => Object.fromEntries((Object.keys(TAB_FILTER) as Tab[]).map((t) => [t, all.filter((a) => TAB_FILTER[t](a.status)).length])) as Record<Tab, number>,
    [all],
  )
  const visible = useMemo(() => {
    const term = q.trim().toLocaleLowerCase('pt-BR')
    const rows = all.filter((a) => TAB_FILTER[tab](a.status)
      && (!term || `${a.job.title} ${a.job.company.name}`.toLocaleLowerCase('pt-BR').includes(term)))
    const key = sort === 'updated' ? 'updated_at' : 'created_at'
    return rows.sort((a, b) => (sort === 'oldest' ? a[key].localeCompare(b[key]) : b[key].localeCompare(a[key])))
  }, [all, tab, q, sort])
  const opened = all.find((a) => a.id === openId) ?? null
  const ready = apps.isSuccess

  const tabs: { value: Tab; label: string }[] = [
    { value: 'todas', label: 'Todas' },
    { value: 'enviadas', label: 'Enviadas' },
    { value: 'analise', label: 'Em análise' },
    { value: 'entrevistas', label: 'Entrevistas' },
    { value: 'encerradas', label: 'Encerradas' },
  ]

  return (
    <div className="bg-canvas-soft">
      <PageHero eyebrow="Cada passo conta na sua jornada" title="Minhas candidaturas"
        subtitle="Acompanhe seus processos seletivos e prepare-se para o próximo passo."
        action={<Link to="/vagas" className="inline-flex h-[44px] items-center gap-2 rounded-full bg-brand px-[28px] text-[15px] font-semibold text-white hover:bg-brand-hover">Explorar vagas <ArrowRight className="size-4" /></Link>} />
      <div className={`${CONTAINER} pb-[60px]`}>
        {/* Counters */}
        <div className="mt-[26px] grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <StatCard value={ready ? all.length : undefined} label="Candidaturas no total" hint="Sua jornada até aqui" tone="brand" />
          <StatCard value={ready ? counts.enviadas : undefined} label="Candidaturas enviadas" hint="Aguardando avaliação" tone="slate" />
          <StatCard value={ready ? counts.analise : undefined} label="Em análise" hint="Seu perfil em destaque" tone="brand" />
          <StatCard value={ready ? counts.entrevistas : undefined} label="Entrevistas" hint="Hora de dar o próximo passo" tone="green" />
        </div>

        <div className="mt-[24px] grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          <section aria-label="Candidaturas" className="min-w-0">
            <div role="tablist" className={`${CARD} flex h-[50px] items-center gap-2 overflow-x-auto rounded-[14px] px-[8px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}>
              {tabs.map((t) => (
                <button key={t.value} role="tab" type="button" aria-selected={tab === t.value}
                  onClick={() => update({ aba: t.value === 'todas' ? null : t.value })}
                  className={clsx('h-[36px] flex-1 whitespace-nowrap rounded-[10px] px-4 text-[14px]', tab === t.value
                    ? 'bg-brand-soft font-semibold text-brand'
                    : 'font-medium text-muted hover:text-ink')}>
                  {t.label}{ready && ` (${counts[t.value]})`}
                </button>
              ))}
            </div>

            <div className="mt-[16px] flex flex-col gap-3 sm:flex-row">
              <label className={`${CARD} flex h-[46px] flex-1 items-center gap-[12px] rounded-[12px] px-[14px]`}>
                <Search aria-hidden className="size-[18px] shrink-0 text-ink" strokeWidth={2.2} />
                <span className="sr-only">Buscar por cargo ou empresa</span>
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por cargo ou empresa"
                  className="h-full w-full bg-transparent text-[14px] text-ink placeholder:text-muted focus:outline-none" />
              </label>
              <div className="relative sm:w-[240px]">
                <select aria-label="Ordenar candidaturas" value={sort} onChange={(e) => update({ ordem: e.target.value === 'recent' ? null : e.target.value })}
                  className={`h-[46px] w-full appearance-none rounded-[12px] border ${LINE} bg-surface pl-[14px] pr-9 text-[14px] text-ink focus:border-brand focus:outline-none`}>
                  <option value="recent">Mais recentes primeiro</option>
                  <option value="oldest">Mais antigas primeiro</option>
                  <option value="updated">Atualizadas recentemente</option>
                </select>
                <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              </div>
            </div>

            <div className="mt-[18px] flex items-center justify-between gap-2">
              <p className="text-[13px] font-semibold text-ink">
                {!ready ? 'Carregando candidaturas…' : `${visible.length} candidatura${visible.length === 1 ? '' : 's'} ${tab === 'encerradas' ? 'encerrada' : tab === 'todas' ? 'no total' : 'nesta etapa'}${tab === 'encerradas' && visible.length !== 1 ? 's' : ''}`}
              </p>
              {ready && <p className="text-[12px] text-muted">Atualizado {timeAgo(new Date(apps.dataUpdatedAt).toISOString())}</p>}
            </div>

            <div className="mt-[12px] flex flex-col gap-4">
              {apps.isPending && [1, 2, 3].map((i) => <Skeleton key={i} className="h-[190px] rounded-[18px]" />)}
              {apps.isError && <div className={CARD}><ErrorState onRetry={() => apps.refetch()} /></div>}
              {ready && visible.length === 0 && (
                <div className={CARD}>
                  {all.length === 0 ? (
                    <EmptyState icon={<ClipboardList className="size-6" />} title="Você ainda não se candidatou a nenhuma vaga"
                      description="Quando você se candidatar, cada etapa do processo aparece aqui."
                      action={<Link to="/vagas" className={PILL_LINK}>Buscar vagas</Link>} />
                  ) : (
                    <EmptyState title="Nenhuma candidatura encontrada" description={q ? 'Tente buscar por outro cargo ou empresa.' : 'Não há candidaturas nesta etapa no momento.'} />
                  )}
                </div>
              )}
              {visible.map((a) => <ApplicationCard key={a.id} app={a} onOpen={() => update({ id: String(a.id) })} />)}
            </div>
            {ready && visible.length > 0 && tab === 'todas' && !q && (
              <p className="mt-[18px] text-[13px] text-muted">Você está vendo todas as suas candidaturas.</p>
            )}
          </section>

          <aside className="flex flex-col gap-5">
            {ready ? <NextStepCard apps={all} onOpen={(id) => update({ id: String(id) })} /> : <Skeleton className="h-[260px] rounded-[18px]" />}
            {ready && <LatestUpdates apps={all} />}
            <ProfileProgressCard />
            <TipCard eyebrow="Prepare-se para o seu match" title="Sua história faz a diferença.">
              Revise seus projetos, conheça a empresa e separe suas dúvidas antes da entrevista.
            </TipCard>
          </aside>
        </div>
      </div>

      <Modal open={openId !== null} onClose={() => update({ id: null })} title="Detalhes da candidatura" size="lg">
        {apps.isPending && <Skeleton className="h-40" />}
        {ready && !opened && <ErrorState message="Candidatura não encontrada." />}
        {opened && <ApplicationDetail app={opened} />}
      </Modal>
    </div>
  )
}
