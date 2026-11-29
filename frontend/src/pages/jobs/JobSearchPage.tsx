import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowRight, Bookmark, BookmarkCheck, CheckCircle2, ChevronDown, MapPin, Search, SlidersHorizontal } from 'lucide-react'
import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import laptop from '@/assets/landing/laptop-illustration.png'
import { useAuth } from '@/auth/AuthContext'
import { ApplyModal, JobDetailPanel, useSaveJob, VerifiedBadge } from '@/components/jobs/JobComponents'
import { Avatar, EmptyState, ErrorState, Modal, Skeleton } from '@/components/ui'
import { api } from '@/lib/api'
import { formatSalary, location as formatLocation, timeAgo } from '@/lib/format'
import { useJobDetail, useMyCandidateProfile } from '@/lib/hooks'
import { APPLICATION_STATUS, CATEGORIES, EMPLOYMENT_TYPES, POSTED_WITHIN, SENIORITIES, WORK_ARRANGEMENTS } from '@/lib/options'
import type { CandidateApplication, JobListItem, JobSearchPage as JobPage, Paginated } from '@/types'

// Visual tokens of the Figma frame "Appliety — Feed de vagas".
const LINE = 'border-[#dfe5f1]'
const CARD = `rounded-[18px] border ${LINE} bg-white`
const CONTAINER = 'mx-auto max-w-[1536px] px-4 sm:px-8 xl:px-[78px]'

type Tab = 'para-voce' | 'recentes' | 'salvas'
type Sort = 'match' | 'recent' | 'salary'
const MULTI = ['work_arrangement', 'seniority', 'employment_type'] as const

// -- filters -------------------------------------------------------------------------------------
function CheckRow({ label, checked, count, onChange }: { label: string; checked: boolean; count?: number; onChange: () => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-[11px] py-[7px] text-[15px] text-ink-soft">
      <input type="checkbox" checked={checked} onChange={onChange} className="peer sr-only" />
      <span
        aria-hidden
        className={clsx(
          'flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border text-[12px] font-bold text-white peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40',
          checked ? 'border-brand bg-brand' : 'border-[#c6d0e3] bg-white',
        )}
      >
        {checked && '✓'}
      </span>
      <span className="flex-1">{label}</span>
      {count !== undefined && <span className="text-[13px] text-muted">{count}</span>}
    </label>
  )
}

function FilterGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className={`border-t ${LINE} py-[20px]`}>
      <legend className="sr-only">{title}</legend>
      <p aria-hidden className="mb-[10px] text-[15px] font-semibold text-ink">{title}</p>
      {children}
    </fieldset>
  )
}

function SelectBox({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  return (
    <div className="relative">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}
        className={`h-[46px] w-full appearance-none rounded-[12px] border ${LINE} bg-white pl-[14px] pr-9 text-[15px] text-ink focus:border-brand focus:outline-none`}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
    </div>
  )
}

function Filters({ params, update, facets }: {
  params: URLSearchParams
  update: (changes: Record<string, string | string[] | null>) => void
  facets?: Record<string, number>
}) {
  const toggle = (key: (typeof MULTI)[number], value: string) => {
    const current = params.getAll(key)
    update({ [key]: current.includes(value) ? current.filter((v) => v !== value) : [...current, value], vaga: null })
  }
  const clear = () => update({ ...Object.fromEntries(MULTI.map((k) => [k, null])), category: null, posted_within: null, vaga: null })
  return (
    <section aria-label="Filtros" className={`${CARD} px-[22px] pb-[10px] pt-[20px]`}>
      <div className="flex items-center justify-between pb-[16px]">
        <h2 className="text-[18px] font-bold text-ink">Filtrar vagas</h2>
        <button type="button" onClick={clear} className="text-[13px] font-semibold text-brand hover:underline">Limpar</button>
      </div>
      <FilterGroup title="Modelo de trabalho">
        {WORK_ARRANGEMENTS.map((o) => (
          <CheckRow key={o.value} label={o.label} count={facets?.[o.value] ?? 0}
            checked={params.getAll('work_arrangement').includes(o.value)} onChange={() => toggle('work_arrangement', o.value)} />
        ))}
      </FilterGroup>
      <FilterGroup title="Nível de experiência">
        {SENIORITIES.map((o) => (
          <CheckRow key={o.value} label={o.label} checked={params.getAll('seniority').includes(o.value)} onChange={() => toggle('seniority', o.value)} />
        ))}
      </FilterGroup>
      <FilterGroup title="Tipo de contrato">
        {EMPLOYMENT_TYPES.map((o) => (
          <CheckRow key={o.value} label={o.label} checked={params.getAll('employment_type').includes(o.value)} onChange={() => toggle('employment_type', o.value)} />
        ))}
      </FilterGroup>
      <FilterGroup title="Área de interesse">
        <SelectBox label="Área de interesse" value={params.get('category') ?? ''} options={[{ value: '', label: 'Todas as áreas' }, ...CATEGORIES]}
          onChange={(v) => update({ category: v || null, vaga: null })} />
      </FilterGroup>
      <FilterGroup title="Data de publicação">
        <SelectBox label="Data de publicação" value={params.get('posted_within') ?? ''} options={POSTED_WITHIN}
          onChange={(v) => update({ posted_within: v || null, vaga: null })} />
      </FilterGroup>
    </section>
  )
}

// -- job card ---------------------------------------------------------------------------------------
function JobFeedCard({ job, onOpen, onApply }: { job: JobListItem; onOpen: () => void; onApply: () => void }) {
  const { user } = useAuth()
  const save = useSaveJob(job.id)
  const isCandidate = user?.role === 'CANDIDATE'
  const place = job.work_arrangement === 'REMOTO' ? [job.city && formatLocation(job.city, job.state), 'Remoto'] : [formatLocation(job.city, job.state), job.labels.work_arrangement]
  const meta = [job.company.name, place.filter(Boolean).join(' · ')].filter(Boolean).join('  ·  ')
  const tags = [...job.skill_names.slice(0, 2), job.labels.seniority].filter(Boolean)
  const salary = formatSalary(job.salary_min, job.salary_max) || 'Salário a combinar'
  const loginHref = `/entrar?next=${encodeURIComponent(`/vagas?vaga=${job.id}`)}`

  return (
    <article className={`${CARD} px-[22px] pb-px pt-[20px]`}>
      <div className="flex items-start gap-4">
        <button type="button" onClick={onOpen} className="shrink-0" aria-label={`Ver vaga ${job.title}`}>
          <Avatar src={job.company.logo_url} name={job.company.name} size={52} square className="border-[#dfe5f1]" />
        </button>
        <div className="min-w-0 flex-1">
          <h3><button type="button" onClick={onOpen} className="text-left text-[20px] font-bold leading-[29px] text-ink hover:text-brand">{job.title}</button></h3>
          <p className="mt-[3px] flex items-center gap-1 text-[14px] text-muted">
            <span className="truncate">{meta}</span>
            {job.company.is_verified && <VerifiedBadge className="ml-0.5" />}
          </p>
        </div>
        {isCandidate ? (
          <button type="button" onClick={() => save.mutate(!job.is_saved)} disabled={save.isPending}
            aria-label={job.is_saved ? 'Remover das vagas salvas' : 'Salvar vaga'} className="text-ink-soft hover:text-brand">
            {job.is_saved ? <BookmarkCheck className="size-6 text-brand" strokeWidth={2} /> : <Bookmark className="size-6" strokeWidth={2} />}
          </button>
        ) : !user ? (
          <Link to={loginHref} aria-label="Entrar para salvar a vaga" className="text-ink-soft hover:text-brand"><Bookmark className="size-6" strokeWidth={2} /></Link>
        ) : null}
      </div>

      <p className="mt-[15px] line-clamp-2 min-h-[40px] text-[15px] leading-[20px] text-muted">{job.excerpt}</p>

      <div className="mt-[13px] flex flex-wrap items-center gap-2">
        {tags.map((t) => <span key={t} className="rounded-full bg-[#f3f6fc] px-3 py-[5px] text-[13px] leading-[17px] text-muted">{t}</span>)}
        {job.match && (
          <span className="rounded-full bg-[#eaf7f1] px-3 py-[5px] text-[13px] font-medium leading-[17px] text-[#13734d] sm:ml-auto sm:min-w-[232px]">
            {Math.round(job.match.score * 100)}% de compatibilidade
          </span>
        )}
      </div>

      <div className={`mt-[15px] grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 border-t ${LINE} pt-[5px] sm:grid-cols-[212px_1fr_auto]`}>
        <span className="text-[13px] text-muted">Publicada {timeAgo(job.published_at)}</span>
        <span className="col-span-2 row-start-2 text-[14px] font-semibold text-ink sm:col-span-1 sm:row-start-auto">{salary}</span>
        <span className="row-span-2 sm:row-span-1">
          {isCandidate && job.has_applied ? (
            <span className="inline-flex h-[42px] items-center gap-2 rounded-full bg-[#eaf7f1] px-5 text-[15px] font-semibold text-[#13734d]">
              <CheckCircle2 className="size-4" /> Candidatura enviada
            </span>
          ) : isCandidate ? (
            <button type="button" onClick={onApply} className="inline-flex h-[42px] items-center gap-2 rounded-full bg-brand px-[27px] text-[15px] font-semibold text-white hover:bg-brand-hover">
              Candidate-se <ArrowRight className="size-4" />
            </button>
          ) : !user ? (
            <Link to={loginHref} className="inline-flex h-[42px] items-center gap-2 rounded-full bg-brand px-[27px] text-[15px] font-semibold text-white hover:bg-brand-hover">
              Candidate-se <ArrowRight className="size-4" />
            </Link>
          ) : (
            <button type="button" onClick={onOpen} className="inline-flex h-[42px] items-center gap-2 rounded-full bg-[#eff4ff] px-[27px] text-[15px] font-semibold text-brand">
              Ver vaga <ArrowRight className="size-4" />
            </button>
          )}
        </span>
      </div>
    </article>
  )
}

// -- right column -------------------------------------------------------------------------------
function ProfileCard() {
  const { user } = useAuth()
  const profile = useMyCandidateProfile()
  if (!profile.data) return <Skeleton className="h-[278px] rounded-[18px]" />
  const { percent, missing } = profile.data.completeness
  return (
    <section className={`${CARD} p-[22px]`}>
      <h2 className="text-[18px] font-bold leading-[26px] text-ink">Seu perfil, seu potencial.</h2>
      <p className="mt-[10px] text-[14px] leading-[20px] text-muted">Um perfil completo aproxima você do match ideal.</p>
      <div className="mt-[19px] flex items-center justify-between">
        <span className="text-[14px] font-medium text-ink">Perfil preenchido</span>
        <span className="text-[15px] font-bold text-brand">{percent}%</span>
      </div>
      <div className="mt-[9px] h-[7px] overflow-hidden rounded-full bg-[#e8eeff]" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-brand" style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-[16px] text-[13px] leading-[19px] text-muted">
        {missing.length ? `Adicione ${missing[0].toLowerCase()} para receber vagas mais relevantes.` : 'Seu perfil está completo. Mantenha-o atualizado!'}
      </p>
      <Link to={`/perfil/${user?.profile_id}`} className="mt-[12px] flex h-[42px] items-center justify-center rounded-full bg-brand text-[15px] font-semibold text-white hover:bg-brand-hover">
        {missing.length ? 'Completar meu perfil' : 'Ver meu perfil'}
      </Link>
    </section>
  )
}

function MatchInvitation({ onExplore }: { onExplore: () => void }) {
  const { user } = useAuth()
  const cta = !user
    ? <Link to="/cadastro" className="flex h-[42px] items-center justify-center gap-2 rounded-full bg-brand text-[15px] font-semibold text-white hover:bg-brand-hover">Criar minha conta <ArrowRight className="size-4" /></Link>
    : user.role === 'COMPANY'
      ? <Link to="/recrutamento" className="flex h-[42px] items-center justify-center gap-2 rounded-full bg-brand text-[15px] font-semibold text-white hover:bg-brand-hover">Ver candidatos compatíveis <ArrowRight className="size-4" /></Link>
      : <button type="button" onClick={onExplore} className="flex h-[42px] w-full items-center justify-center gap-2 rounded-full bg-brand text-[15px] font-semibold text-white hover:bg-brand-hover">Explorar meu match <ArrowRight className="size-4" /></button>
  return (
    <section className="overflow-hidden rounded-[18px] bg-[#eff4ff] p-[22px]">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-brand">Menos busca, mais conexão</p>
      <h2 className="mt-[12px] text-[22px] font-bold leading-[33px] text-ink">Seu próximo passo pode ser um match.</h2>
      <p className="mt-[10px] text-[14px] leading-[19px] text-muted">Descubra empresas que combinam com suas habilidades e objetivos.</p>
      <img src={laptop} alt="" loading="lazy" className="mx-auto mt-[10px] w-[244px]" />
      <div className="relative -mt-[10px]">{cta}</div>
    </section>
  )
}

function Journey() {
  const apps = useQuery({
    queryKey: ['applications', 'latest'],
    queryFn: () => api.get<Paginated<CandidateApplication>>('/applications/', { page_size: 2 }),
  })
  return (
    <section className={`${CARD} p-[22px]`}>
      <h2 className="text-[20px] font-bold leading-[26px] text-ink">Sua jornada</h2>
      <p className="mt-[6px] text-[14px] text-muted">Acompanhe suas candidaturas</p>
      {apps.isPending && <Skeleton className="mt-4 h-24" />}
      {apps.data?.results.length === 0 && <p className="mt-4 text-[14px] text-muted">Você ainda não se candidatou a nenhuma vaga.</p>}
      <ul className="mt-[18px]">
        {apps.data?.results.map((a, i) => (
          <li key={a.id} className={clsx('flex gap-3', i > 0 && `mt-[17px] border-t ${LINE} pt-[17px]`)}>
            <Avatar src={a.job.company.logo_url} name={a.job.company.name} size={32} square />
            <div className="min-w-0">
              <p className="truncate text-[14px] font-semibold text-ink">{a.job.title}</p>
              <p className="text-[13px] text-muted">{a.job.company.name}</p>
              <span className="mt-[8px] inline-block rounded-full bg-[#eff4ff] px-3 py-[5px] text-[13px] leading-[17px] text-brand">
                {APPLICATION_STATUS[a.status]?.label ?? a.status_label}
              </span>
            </div>
          </li>
        ))}
      </ul>
      <Link to="/candidaturas" className="mt-[16px] inline-flex items-center gap-1 text-[14px] font-semibold text-brand hover:underline">
        Ver todas as candidaturas <ArrowRight className="size-4" />
      </Link>
    </section>
  )
}

// -- page ----------------------------------------------------------------------------------------------
export default function JobSearchPage() {
  const { user } = useAuth()
  const isCandidate = user?.role === 'CANDIDATE'
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(params.get('q') ?? '')
  const [where, setWhere] = useState(params.get('location') ?? '')
  const [showFilters, setShowFilters] = useState(false)
  const [applying, setApplying] = useState<JobListItem | null>(null)

  const tab: Tab = isCandidate ? ((params.get('aba') as Tab) || 'para-voce') : 'recentes'
  const sortParam = params.get('ordem') as Sort | null
  const sort: Sort = sortParam ?? (tab === 'recentes' || !isCandidate ? 'recent' : 'match')
  const selectedId = params.get('vaga') ? Number(params.get('vaga')) : null

  const update = (changes: Record<string, string | string[] | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes)) {
      next.delete(k)
      if (Array.isArray(v)) v.forEach((x) => next.append(k, x))
      else if (v) next.set(k, v)
    }
    next.delete('sort') // legacy parameter, replaced by "aba"/"ordem"
    setParams(next, { replace: true })
  }

  const query = useMemo(() => ({
    q: params.get('q') ?? '',
    location: params.get('location') ?? '',
    category: params.get('category') ?? '',
    posted_within: params.get('posted_within') ?? '',
    ...Object.fromEntries(MULTI.map((k) => [k, params.getAll(k)])),
    scope: tab === 'para-voce' ? 'recommended' : tab === 'salvas' ? 'saved' : '',
    sort,
  }) as Record<string, string | string[]>, [params, tab, sort])

  const list = useInfiniteQuery({
    queryKey: ['jobs', 'search', query],
    queryFn: ({ pageParam }) => api.get<JobPage>('/jobs/', { ...query, page: pageParam, page_size: 10 }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.next ? pages.length + 1 : undefined),
  })
  const jobs = list.data?.pages.flatMap((p) => p.results) ?? []
  const total = list.data?.pages[0]?.count ?? 0
  const facets = list.data?.pages[0]?.facets.work_arrangement
  const detail = useJobDetail(selectedId)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    update({ q: q.trim() || null, location: where.trim() || null, vaga: null })
  }
  const tabs: { value: Tab; label: string }[] = isCandidate
    ? [{ value: 'para-voce', label: 'Para você' }, { value: 'recentes', label: 'Mais recentes' }, { value: 'salvas', label: 'Vagas salvas' }]
    : [{ value: 'recentes', label: 'Todas as vagas' }]
  const sortOptions = [
    ...(isCandidate ? [{ value: 'match', label: 'Mais relevantes' }] : []),
    { value: 'recent', label: 'Mais recentes' },
    { value: 'salary', label: 'Maior salário' },
  ]

  return (
    <div className="bg-[#f6f9ff]">
      {/* Search and welcome */}
      <section className="bg-white">
        <div className={`${CONTAINER} pb-[20px] pt-[30px]`}>
          <p className="text-[12px] font-semibold uppercase leading-[17px] text-brand">Seu próximo passo começa aqui</p>
          <h1 className="mt-[8px] text-[28px] font-extrabold leading-[1.3] text-ink sm:text-[36px] sm:leading-[52px]">Oportunidades que combinam com você.</h1>
          <p className="mt-[5px] text-[16px] leading-[23px] text-muted">Encontre seu match e acompanhe sua jornada profissional.</p>
          <form onSubmit={submit} role="search"
            className={`mt-[25px] flex flex-col gap-2 rounded-[14px] border ${LINE} bg-white p-2 md:h-[56px] md:flex-row md:items-center md:gap-0 md:py-0 md:pl-[18px] md:pr-[6px]`}>
            <label className="flex flex-1 items-center gap-[13px] px-2 md:px-0">
              <Search aria-hidden className="size-6 shrink-0 text-ink" strokeWidth={2} />
              <span className="sr-only">Cargo, palavra-chave ou empresa</span>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cargo, palavra-chave ou empresa"
                className="h-11 w-full bg-transparent text-[15px] text-ink placeholder:text-muted focus:outline-none" />
            </label>
            <span aria-hidden className="hidden h-[28px] w-px bg-[#dfe5f1] md:block" />
            <label className="flex flex-1 items-center gap-[16px] border-t border-[#dfe5f1] px-2 md:max-w-[492px] md:border-0 md:pl-[24px]">
              <MapPin aria-hidden className="size-[15px] shrink-0 text-muted" strokeWidth={2.2} />
              <span className="sr-only">Cidade, estado ou remoto</span>
              <input value={where} onChange={(e) => setWhere(e.target.value)} placeholder="Cidade, estado ou remoto"
                className="h-11 w-full bg-transparent text-[15px] text-ink placeholder:text-muted focus:outline-none" />
            </label>
            <button type="submit" className="h-[42px] shrink-0 rounded-full bg-brand px-[43px] text-[15px] font-semibold text-white hover:bg-brand-hover md:w-[194px]">
              Buscar vagas
            </button>
          </form>
        </div>
      </section>

      {/* Job feed */}
      <div className={`${CONTAINER} grid gap-6 pb-[60px] pt-[32px] lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)_300px]`}>
        <aside className="flex flex-col gap-5">
          <button type="button" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}
            className={`${CARD} flex h-12 items-center justify-center gap-2 text-[15px] font-semibold text-ink lg:hidden`}>
            <SlidersHorizontal className="size-4" /> {showFilters ? 'Ocultar filtros' : 'Filtrar vagas'}
          </button>
          <div className={clsx(!showFilters && 'max-lg:hidden')}>
            <Filters params={params} update={update} facets={facets} />
          </div>
        </aside>

        <section aria-label="Vagas" className="min-w-0">
          <div role="tablist" className={`${CARD} flex h-[50px] gap-[44px] overflow-x-auto rounded-[14px] px-[22px] sm:gap-[66px]`}>
            {tabs.map((t) => (
              <button key={t.value} role="tab" type="button" aria-selected={tab === t.value}
                onClick={() => update({ aba: t.value, ordem: null, vaga: null })}
                className={clsx('relative whitespace-nowrap text-[15px]', tab === t.value
                  ? 'font-semibold text-brand after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:rounded-t after:bg-brand'
                  : 'font-medium text-muted hover:text-ink')}>
                {t.label}
              </button>
            ))}
          </div>

          <div className="mt-[22px] flex flex-wrap items-center justify-between gap-2 sm:pr-[15px]">
            <p className="text-[14px] font-semibold text-ink">
              {list.isPending ? 'Buscando vagas…' : `${total} vaga${total === 1 ? '' : 's'} encontrada${total === 1 ? '' : 's'}`}
            </p>
            <label className="flex items-center gap-1 text-[13px] text-muted">
              Ordenar por:
              <select value={sort} onChange={(e) => update({ ordem: e.target.value, vaga: null })} className="cursor-pointer bg-transparent text-[13px] text-muted focus:outline-none">
                {sortOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
          </div>

          <div className="mt-[17px] flex flex-col gap-4">
            {list.isPending && [1, 2, 3].map((i) => <Skeleton key={i} className="h-[230px] rounded-[18px]" />)}
            {list.isError && <div className={CARD}><ErrorState onRetry={() => list.refetch()} /></div>}
            {!list.isPending && !list.isError && jobs.length === 0 && (
              <div className={CARD}>
                {tab === 'para-voce' ? (
                  <EmptyState title="Ainda não há vagas recomendadas para você"
                    description="Complete habilidades, experiências e preferências no seu perfil — as recomendações aparecem aqui automaticamente."
                    action={<button type="button" onClick={() => update({ aba: 'recentes', ordem: null })} className="text-[14px] font-semibold text-brand hover:underline">Ver todas as vagas</button>} />
                ) : tab === 'salvas' ? (
                  <EmptyState icon={<Bookmark className="size-6" />} title="Nenhuma vaga salva" description="Use o ícone de marcador para guardar vagas e compará-las depois." />
                ) : (
                  <EmptyState title="Nenhuma vaga encontrada" description="Tente outras palavras-chave ou remova alguns filtros." />
                )}
              </div>
            )}
            {jobs.map((job) => (
              <JobFeedCard key={job.id} job={job} onOpen={() => update({ vaga: String(job.id) })} onApply={() => setApplying(job)} />
            ))}
          </div>

          {jobs.length > 0 && (
            <div className="mt-[22px] flex flex-wrap items-center justify-between gap-3">
              <p className="text-[14px] text-muted">Mostrando {jobs.length} de {total} oportunidade{total === 1 ? '' : 's'}</p>
              {list.hasNextPage && (
                <button type="button" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}
                  className="h-[42px] w-[232px] rounded-full bg-[#eff4ff] text-[15px] font-semibold text-brand hover:bg-brand-100 disabled:opacity-60">
                  {list.isFetchingNextPage ? 'Carregando…' : 'Carregar mais vagas'}
                </button>
              )}
            </div>
          )}
        </section>

        <aside className="flex flex-col gap-5 lg:col-start-2 xl:col-start-auto">
          {isCandidate && <ProfileCard />}
          {user?.role !== 'ADMIN' && <MatchInvitation onExplore={() => update({ aba: 'para-voce', ordem: null, vaga: null })} />}
          {isCandidate && <Journey />}
          <p className="px-[28px] text-[14px] text-muted">Conexões que fazem sentido.</p>
        </aside>
      </div>

      <Modal open={selectedId !== null} onClose={() => update({ vaga: null })} title="Detalhes da vaga" size="lg">
        {detail.isPending && <div className="space-y-4"><Skeleton className="h-16 w-2/3" /><Skeleton className="h-40" /></div>}
        {detail.isError && <ErrorState message={(detail.error as Error).message} onRetry={() => detail.refetch()} />}
        {detail.data && <JobDetailPanel job={detail.data} />}
      </Modal>
      {applying && <ApplyModal job={applying} open onClose={() => setApplying(null)} />}
    </div>
  )
}
