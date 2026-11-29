import { useInfiniteQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { Bookmark, BookmarkCheck, CheckCircle2, ChevronDown, MapPin, Search, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { ApplyModal, JobDetailPanel, useSaveJob, VerifiedBadge } from '@/components/jobs/JobComponents'
import { Avatar, EmptyState, ErrorState, Modal, Skeleton } from '@/components/ui'
import { api } from '@/lib/api'
import { formatSalary, location as formatLocation, timeAgo } from '@/lib/format'
import { useJobDetail } from '@/lib/hooks'
import { CATEGORIES, EMPLOYMENT_TYPES, POSTED_WITHIN, SENIORITIES, WORK_ARRANGEMENTS } from '@/lib/options'
import { CARD, CONTAINER, LINE } from '@/lib/ui-tokens'
import type { JobListItem, JobSearchPage as JobPage } from '@/types'

type Tab = 'para-voce' | 'recentes' | 'salvas'
type Sort = 'match' | 'recent' | 'salary'
const MULTI = ['work_arrangement', 'seniority', 'employment_type'] as const
const QUICK_CATEGORIES = ['DESENVOLVIMENTO', 'DESIGN', 'DADOS'] as const
const SALARY_MAX = 20000
const SALARY_STEP = 500
const money = (v: number) => `R$ ${v.toLocaleString('pt-BR')}`

// Soft tag colours from the Appliety palette (blue, green and amber).
const TAG = {
  arrangement: 'bg-brand-soft text-brand',
  contract: 'bg-success-soft text-success-ink',
  level: 'bg-warning-50 text-warning-ink',
}

// -- filters (left column) -------------------------------------------------------------------------
function CheckRow({ label, checked, count, onChange }: { label: string; checked: boolean; count?: number; onChange: () => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-[10px] py-[6px] text-[14px] text-ink-soft">
      <input type="checkbox" checked={checked} onChange={onChange} className="peer sr-only" />
      <span aria-hidden className={clsx(
        'flex size-[17px] shrink-0 items-center justify-center rounded-[5px] border text-[11px] font-bold text-white peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40',
        checked ? 'border-brand bg-brand' : 'border-control bg-surface',
      )}>{checked && '✓'}</span>
      <span className="flex-1">{label}</span>
      {count !== undefined && <span className="text-[12px] text-muted">{count}</span>}
    </label>
  )
}

function FilterGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className={`border-b ${LINE} py-[16px] last:border-b-0`}>
      <legend className="sr-only">{title}</legend>
      <p aria-hidden className="mb-[6px] text-[12px] font-semibold uppercase tracking-wide text-muted">{title}</p>
      {children}
    </fieldset>
  )
}

function SalaryRange({ low, high, onCommit }: { low: number; high: number; onCommit: (low: number, high: number) => void }) {
  const [range, setRange] = useState([low, high])
  useEffect(() => setRange([low, high]), [low, high])
  const commit = () => onCommit(range[0], range[1])
  const pct = (v: number) => `${(v / SALARY_MAX) * 100}%`
  const thumb = 'pointer-events-none absolute inset-x-0 top-1/2 h-0 w-full -translate-y-1/2 appearance-none bg-transparent [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:size-[16px] [&::-moz-range-thumb]:cursor-pointer [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-brand [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:size-[16px] [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-brand [&::-webkit-slider-thumb]:shadow'
  return (
    <div>
      <div className="flex items-center justify-between text-[13px]">
        <span className="text-ink-soft">Faixa mensal</span>
        <span className="font-semibold text-ink">{money(range[0])} – {range[1] >= SALARY_MAX ? `${money(SALARY_MAX)}+` : money(range[1])}</span>
      </div>
      <div className="relative mt-[14px] h-[16px]">
        <div className="absolute inset-x-0 top-1/2 h-[4px] -translate-y-1/2 rounded-full bg-track" />
        <div className="absolute top-1/2 h-[4px] -translate-y-1/2 rounded-full bg-brand" style={{ left: pct(range[0]), right: `calc(100% - ${pct(range[1])})` }} />
        <input type="range" aria-label="Salário mínimo" min={0} max={SALARY_MAX} step={SALARY_STEP} value={range[0]} className={thumb}
          onChange={(e) => setRange([Math.min(Number(e.target.value), range[1] - SALARY_STEP), range[1]])} onPointerUp={commit} onKeyUp={commit} />
        <input type="range" aria-label="Salário máximo" min={0} max={SALARY_MAX} step={SALARY_STEP} value={range[1]} className={thumb}
          onChange={(e) => setRange([range[0], Math.max(Number(e.target.value), range[0] + SALARY_STEP)])} onPointerUp={commit} onKeyUp={commit} />
      </div>
      <p className="mt-[10px] text-[12px] leading-[17px] text-muted">Vagas sem salário informado ficam de fora enquanto a faixa estiver ativa.</p>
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
  const clear = () => update({ ...Object.fromEntries(MULTI.map((k) => [k, null])), salary_min: null, salary_max: null, vaga: null })
  const low = Number(params.get('salary_min') ?? 0)
  const high = Number(params.get('salary_max') ?? SALARY_MAX)
  return (
    <section aria-label="Filtros" className="px-[2px]">
      <div className="flex items-center justify-between pb-[4px]">
        <h2 className="text-[18px] font-bold text-ink">Filtros</h2>
        <button type="button" onClick={clear} className="text-[13px] font-semibold text-brand hover:underline">Limpar</button>
      </div>
      <FilterGroup title="Modelo de trabalho">
        {WORK_ARRANGEMENTS.map((o) => (
          <CheckRow key={o.value} label={o.label} count={facets?.[o.value] ?? 0}
            checked={params.getAll('work_arrangement').includes(o.value)} onChange={() => toggle('work_arrangement', o.value)} />
        ))}
      </FilterGroup>
      <FilterGroup title="Tipo de contrato">
        {EMPLOYMENT_TYPES.map((o) => (
          <CheckRow key={o.value} label={o.label} checked={params.getAll('employment_type').includes(o.value)} onChange={() => toggle('employment_type', o.value)} />
        ))}
      </FilterGroup>
      <FilterGroup title="Nível de experiência">
        {SENIORITIES.map((o) => (
          <CheckRow key={o.value} label={o.label} checked={params.getAll('seniority').includes(o.value)} onChange={() => toggle('seniority', o.value)} />
        ))}
      </FilterGroup>
      <FilterGroup title="Salário">
        <SalaryRange low={low} high={high} onCommit={(l, h) => update({
          salary_min: l > 0 ? String(l) : null, salary_max: h < SALARY_MAX ? String(h) : null, vaga: null,
        })} />
      </FilterGroup>
    </section>
  )
}

// -- job card ---------------------------------------------------------------------------------------
function JobCard({ job, onOpen, onApply }: { job: JobListItem; onOpen: () => void; onApply: () => void }) {
  const { user } = useAuth()
  const save = useSaveJob(job.id)
  const isCandidate = user?.role === 'CANDIDATE'
  const place = job.work_arrangement === 'REMOTO' ? (formatLocation(job.city, job.state) || 'Remoto') : formatLocation(job.city, job.state)
  const salary = formatSalary(job.salary_min, job.salary_max) || 'Salário a combinar'
  const loginHref = `/entrar?next=${encodeURIComponent(`/vagas?vaga=${job.id}`)}`
  const tags = [
    { label: job.labels.work_arrangement, cls: TAG.arrangement },
    { label: job.labels.employment_type, cls: TAG.contract },
    { label: job.labels.seniority, cls: TAG.level },
  ].filter((t) => t.label)
  const btn = 'inline-flex h-[36px] items-center justify-center rounded-full px-[16px] text-[13px] font-semibold'

  return (
    <article className={`${CARD} flex flex-col p-[20px]`}>
      <div className="flex items-start gap-3">
        <button type="button" onClick={onOpen} className="shrink-0" aria-label={`Ver vaga ${job.title}`}>
          <Avatar src={job.company.logo_url} name={job.company.name} size={40} square />
        </button>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 text-[13px] font-semibold text-ink">
            <span className="truncate">{job.company.name}</span>{job.company.is_verified && <VerifiedBadge />}
          </p>
          <p className="text-[12px] text-muted first-letter:uppercase">{timeAgo(job.published_at)}</p>
        </div>
        {isCandidate ? (
          <button type="button" onClick={() => save.mutate(!job.is_saved)} disabled={save.isPending}
            aria-label={job.is_saved ? 'Remover das vagas salvas' : 'Salvar vaga'}
            className={clsx('flex size-[34px] shrink-0 items-center justify-center rounded-[10px] border', job.is_saved ? 'border-brand bg-brand text-white' : `${LINE} text-ink-soft hover:text-brand`)}>
            {job.is_saved ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}
          </button>
        ) : !user ? (
          <Link to={loginHref} aria-label="Entrar para salvar a vaga" className={`flex size-[34px] shrink-0 items-center justify-center rounded-[10px] border ${LINE} text-ink-soft hover:text-brand`}>
            <Bookmark className="size-4" />
          </Link>
        ) : null}
      </div>

      <p className={clsx('mt-[16px] text-[12px] font-semibold', job.match ? 'text-brand' : 'text-muted')}>
        {job.match ? `${Math.round(job.match.score * 100)}% de compatibilidade` : job.labels.category}
      </p>
      <h3 className="mt-[4px]">
        <button type="button" onClick={onOpen} className="text-left text-[18px] font-bold leading-[24px] text-ink hover:text-brand">{job.title}</button>
      </h3>
      <p className="mt-[8px] line-clamp-3 text-[13px] leading-[19px] text-muted">{job.excerpt}</p>

      <div className="mt-[14px] flex flex-wrap gap-[6px]">
        {tags.map((t) => <span key={t.label} className={clsx('rounded-full px-[10px] py-[4px] text-[12px] font-medium', t.cls)}>{t.label}</span>)}
      </div>

      <div className={`mt-auto flex flex-wrap items-end justify-between gap-3 border-t ${LINE} pt-[14px] [margin-top:max(18px,auto)]`}>
        <div className="min-w-0">
          <p className="text-[14px] font-bold text-ink">{salary}</p>
          <p className="truncate text-[12px] text-muted">{place}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onOpen} className={`${btn} border border-ink/80 text-ink hover:bg-canvas-soft`}>Detalhes</button>
          {isCandidate && job.has_applied ? (
            <span className={`${btn} gap-1 bg-success-soft text-success-ink`}><CheckCircle2 className="size-4" /> Enviada</span>
          ) : isCandidate ? (
            <button type="button" onClick={onApply} className={`${btn} bg-brand text-white hover:bg-brand-hover`}>Candidatar-se</button>
          ) : !user ? (
            <Link to={loginHref} className={`${btn} bg-brand text-white hover:bg-brand-hover`}>Candidatar-se</Link>
          ) : null}
        </div>
      </div>
    </article>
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
  const category = params.get('category') ?? ''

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
    category,
    posted_within: params.get('posted_within') ?? '',
    salary_min: params.get('salary_min') ?? '',
    salary_max: params.get('salary_max') ?? '',
    ...Object.fromEntries(MULTI.map((k) => [k, params.getAll(k)])),
    scope: tab === 'para-voce' ? 'recommended' : tab === 'salvas' ? 'saved' : '',
    sort,
  }) as Record<string, string | string[]>, [params, category, tab, sort])

  const list = useInfiniteQuery({
    queryKey: ['jobs', 'search', query],
    queryFn: ({ pageParam }) => api.get<JobPage>('/jobs/', { ...query, page: pageParam, page_size: 12 }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.next ? pages.length + 1 : undefined),
  })
  const jobs = list.data?.pages.flatMap((p) => p.results) ?? []
  const total = list.data?.pages[0]?.count ?? 0
  const facets = list.data?.pages[0]?.facets.work_arrangement
  const detail = useJobDetail(selectedId)
  const activeFilters = MULTI.reduce((n, k) => n + params.getAll(k).length, 0) + (params.get('salary_min') || params.get('salary_max') ? 1 : 0)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    update({ q: q.trim() || null, location: where.trim() || null, vaga: null })
  }
  const tabs: { value: Tab; label: string }[] = isCandidate
    ? [{ value: 'para-voce', label: 'Para você' }, { value: 'recentes', label: 'Mais recentes' }, { value: 'salvas', label: 'Salvas' }]
    : []
  const heading = tab === 'para-voce' ? 'Vagas recomendadas' : tab === 'salvas' ? 'Vagas salvas' : 'Todas as vagas'
  const sortOptions = [
    ...(isCandidate ? [{ value: 'match', label: 'Mais relevantes' }] : []),
    { value: 'recent', label: 'Mais recentes' },
    { value: 'salary', label: 'Maior salário' },
  ]
  const moreCategories = CATEGORIES.filter((c) => !QUICK_CATEGORIES.includes(c.value as (typeof QUICK_CATEGORIES)[number]))
  const chip = (active: boolean) => clsx('whitespace-nowrap rounded-full px-[12px] py-[6px] text-[13px] font-medium', active ? 'bg-brand-soft text-brand' : 'text-muted hover:text-ink')

  return (
    <div className="min-h-[calc(100vh-64px)] bg-canvas-soft">
      {/* Search and quick filters bar */}
      <section className={`border-b ${LINE} bg-surface`}>
        <form onSubmit={submit} role="search" className={`${CONTAINER} flex flex-col gap-3 py-[14px] lg:flex-row lg:items-center lg:gap-4`}>
          <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button type="button" onClick={() => update({ category: null, vaga: null })} className={chip(!category)}>Todas</button>
            {QUICK_CATEGORIES.map((c) => (
              <button key={c} type="button" onClick={() => update({ category: category === c ? null : c, vaga: null })} className={chip(category === c)}>
                {{ DESENVOLVIMENTO: 'Desenvolvimento', DESIGN: 'Design', DADOS: 'Dados e IA' }[c]}
              </button>
            ))}
            <label className={clsx('relative flex items-center', chip(moreCategories.some((c) => c.value === category)))}>
              <span className="sr-only">Mais áreas</span>
              <select value={moreCategories.some((c) => c.value === category) ? category : ''} onChange={(e) => update({ category: e.target.value || null, vaga: null })}
                className="cursor-pointer appearance-none bg-transparent pr-5 focus:outline-none">
                <option value="">Mais áreas</option>
                {moreCategories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
              <ChevronDown aria-hidden className="pointer-events-none absolute right-2 size-3.5" />
            </label>
          </div>

          <label className="flex h-[42px] min-w-0 flex-1 items-center gap-2 rounded-full bg-chip pl-[18px] pr-[6px] lg:max-w-[420px]">
            <span className="sr-only">Cargo, palavra-chave ou empresa</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cargo, palavra-chave ou empresa"
              className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-ink placeholder:text-muted focus:outline-none" />
            <button type="submit" aria-label="Buscar vagas" className="flex size-[32px] items-center justify-center rounded-full bg-brand text-white hover:bg-brand-hover">
              <Search className="size-4" strokeWidth={2.4} />
            </button>
          </label>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 lg:ml-auto">
            <label className="flex items-center gap-2 text-[13px] text-muted">
              <MapPin aria-hidden className="size-4 shrink-0" />
              <span className="sr-only">Cidade, estado ou remoto</span>
              <input value={where} onChange={(e) => setWhere(e.target.value)} onBlur={() => where.trim() !== (params.get('location') ?? '') && update({ location: where.trim() || null, vaga: null })}
                placeholder="Localização" className="w-[130px] bg-transparent text-ink placeholder:text-muted focus:outline-none" />
            </label>
            <span aria-hidden className="hidden h-[22px] w-px bg-line sm:block" />
            <label className="relative flex items-center text-[13px] text-ink">
              <span className="sr-only">Data de publicação</span>
              <select value={params.get('posted_within') ?? ''} onChange={(e) => update({ posted_within: e.target.value || null, vaga: null })}
                className="cursor-pointer appearance-none bg-transparent pr-5 focus:outline-none">
                {POSTED_WITHIN.map((o) => <option key={o.value} value={o.value}>{o.value ? o.label : 'Publicadas a qualquer momento'}</option>)}
              </select>
              <ChevronDown aria-hidden className="pointer-events-none absolute right-0 size-3.5 text-muted" />
            </label>
          </div>
        </form>
      </section>

      <div className={`${CONTAINER} grid gap-8 pb-[60px] pt-[28px] lg:grid-cols-[220px_minmax(0,1fr)]`}>
        <aside>
          <button type="button" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}
            className={`${CARD} flex h-11 w-full items-center justify-center gap-2 text-[14px] font-semibold text-ink lg:hidden`}>
            {showFilters ? <X className="size-4" /> : <SlidersHorizontal className="size-4" />}
            {showFilters ? 'Ocultar filtros' : `Filtros${activeFilters ? ` (${activeFilters})` : ''}`}
          </button>
          <div className={clsx('max-lg:mt-3 max-lg:rounded-[18px] max-lg:border max-lg:border-line max-lg:bg-surface max-lg:p-4', !showFilters && 'max-lg:hidden')}>
            <Filters params={params} update={update} facets={facets} />
          </div>
        </aside>

        <section aria-label="Vagas" className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-[20px] font-bold text-ink">{heading}</h1>
              <span className={`rounded-full border ${LINE} bg-surface px-[10px] py-[2px] text-[12px] font-semibold text-muted`}>{list.isPending ? '…' : total}</span>
              {tabs.length > 0 && (
                <div role="tablist" aria-label="Escopo das vagas" className={`flex rounded-full border ${LINE} bg-surface p-[3px]`}>
                  {tabs.map((t) => (
                    <button key={t.value} role="tab" type="button" aria-selected={tab === t.value}
                      onClick={() => update({ aba: t.value, ordem: null, vaga: null })}
                      className={clsx('rounded-full px-[12px] py-[5px] text-[13px]', tab === t.value ? 'bg-brand font-semibold text-white' : 'font-medium text-muted hover:text-ink')}>
                      {t.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <label className="flex items-center gap-1 text-[13px] text-muted">
              Ordenar por:
              <select value={sort} onChange={(e) => update({ ordem: e.target.value, vaga: null })} className="cursor-pointer bg-transparent font-semibold text-ink focus:outline-none">
                {sortOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
          </div>

          <div className="mt-[20px] grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {list.isPending && [1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="h-[300px] rounded-[18px]" />)}
            {list.isError && <div className={`${CARD} md:col-span-2 xl:col-span-3`}><ErrorState onRetry={() => list.refetch()} /></div>}
            {!list.isPending && !list.isError && jobs.length === 0 && (
              <div className={`${CARD} md:col-span-2 xl:col-span-3`}>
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
              <JobCard key={job.id} job={job} onOpen={() => update({ vaga: String(job.id) })} onApply={() => setApplying(job)} />
            ))}
          </div>

          {jobs.length > 0 && (
            <div className="mt-[24px] flex flex-wrap items-center justify-between gap-3">
              <p className="text-[13px] text-muted">Mostrando {jobs.length} de {total} vaga{total === 1 ? '' : 's'}</p>
              {list.hasNextPage && (
                <button type="button" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}
                  className="h-[40px] rounded-full bg-brand-soft px-[28px] text-[14px] font-semibold text-brand hover:bg-brand-100 disabled:opacity-60">
                  {list.isFetchingNextPage ? 'Carregando…' : 'Carregar mais vagas'}
                </button>
              )}
            </div>
          )}
        </section>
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
