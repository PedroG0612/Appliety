import { useInfiniteQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowLeft, SlidersHorizontal, Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { JobCard, JobDetailPanel } from '@/components/jobs/JobComponents'
import { Button, ChipGroup, EmptyState, ErrorState, Select, Skeleton } from '@/components/ui'
import { api } from '@/lib/api'
import { CATEGORIES, EMPLOYMENT_TYPES, POSTED_WITHIN, SENIORITIES, WORK_ARRANGEMENTS } from '@/lib/options'
import { useJobDetail } from '@/lib/hooks'
import type { JobListItem, Paginated } from '@/types'

const MULTI = ['work_arrangement', 'seniority', 'category', 'employment_type'] as const

export default function JobSearchPage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const [showFilters, setShowFilters] = useState(false)
  const [q, setQ] = useState(params.get('q') ?? '')
  const [where, setWhere] = useState(params.get('location') ?? '')
  const selectedId = params.get('vaga') ? Number(params.get('vaga')) : null
  const isCandidate = user?.role === 'CANDIDATE'

  const filters = useMemo(() => ({
    q: params.get('q') ?? '',
    location: params.get('location') ?? '',
    posted_within: params.get('posted_within') ?? '',
    sort: params.get('sort') ?? '',
    ...Object.fromEntries(MULTI.map((k) => [k, params.getAll(k)])),
  }) as Record<string, string | string[]>, [params])

  const update = (changes: Record<string, string | string[] | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes)) {
      next.delete(k)
      if (Array.isArray(v)) v.forEach((x) => next.append(k, x))
      else if (v) next.set(k, v)
    }
    setParams(next, { replace: true })
  }

  const list = useInfiniteQuery({
    queryKey: ['jobs', 'search', filters],
    queryFn: ({ pageParam }) => api.get<Paginated<JobListItem>>('/jobs/', { ...filters, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.next ? pages.length + 1 : undefined),
  })
  const jobs = list.data?.pages.flatMap((p) => p.results) ?? []
  const total = list.data?.pages[0]?.count ?? 0

  // Desktop: select the first job automatically so the detail panel is never empty.
  useEffect(() => {
    if (!selectedId && jobs.length && window.matchMedia('(min-width: 1024px)').matches) update({ vaga: String(jobs[0].id) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobs.length, selectedId])

  const detail = useJobDetail(selectedId)

  // Infinite scroll inside the list panel.
  const sentinel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = sentinel.current
    if (!el) return
    const io = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage()
    }, { rootMargin: '200px' })
    io.observe(el)
    return () => io.disconnect()
  }, [list])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    update({ q, location: where, vaga: null })
  }
  const activeFilterCount = MULTI.reduce((n, k) => n + params.getAll(k).length, 0) + (params.get('posted_within') ? 1 : 0)
  const clearFilters = () => update({ ...Object.fromEntries(MULTI.map((k) => [k, null])), posted_within: null, vaga: null })

  return (
    <div className={clsx(!user && 'mx-auto max-w-[1280px] px-3 py-6 sm:px-6')}>
      <form onSubmit={submit} className="card mb-4 flex flex-col gap-2 p-3 sm:flex-row" role="search">
        <label className="relative flex-1">
          <span className="sr-only">Cargo, palavra-chave ou empresa</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-subtle" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cargo, habilidade ou empresa"
            className="h-11 w-full rounded-[12px] border border-line pl-11 pr-3 text-[15px] focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15" />
        </label>
        <label className="sm:w-60">
          <span className="sr-only">Cidade ou estado</span>
          <input value={where} onChange={(e) => setWhere(e.target.value)} placeholder="Cidade ou UF"
            className="h-11 w-full rounded-[12px] border border-line px-3.5 text-[15px] focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15" />
        </label>
        <div className="flex gap-2">
          <Button type="submit" className="h-11 flex-1 sm:flex-none">Buscar</Button>
          <Button variant="outline" className="h-11" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}
            icon={<SlidersHorizontal className="size-4" />}>
            Filtros{activeFilterCount > 0 && ` (${activeFilterCount})`}
          </Button>
        </div>
      </form>

      {showFilters && (
        <div className="card mb-4 grid gap-5 p-4 md:grid-cols-2">
          <ChipGroup label="Modelo de trabalho" options={WORK_ARRANGEMENTS} value={params.getAll('work_arrangement')} onChange={(v) => update({ work_arrangement: v, vaga: null })} />
          <ChipGroup label="Senioridade" options={SENIORITIES} value={params.getAll('seniority')} onChange={(v) => update({ seniority: v, vaga: null })} />
          <ChipGroup label="Tipo de contratação" options={EMPLOYMENT_TYPES} value={params.getAll('employment_type')} onChange={(v) => update({ employment_type: v, vaga: null })} />
          <div className="flex flex-col gap-4">
            <Select label="Área" options={CATEGORIES} placeholder="Todas as áreas" value={params.get('category') ?? ''}
              onChange={(e) => update({ category: e.target.value ? [e.target.value] : [], vaga: null })} />
            <Select label="Data de publicação" options={POSTED_WITHIN} value={params.get('posted_within') ?? ''}
              onChange={(e) => update({ posted_within: e.target.value, vaga: null })} />
          </div>
          {activeFilterCount > 0 && (
            <div className="md:col-span-2">
              <Button variant="ghost" size="sm" onClick={clearFilters} icon={<X className="size-4" />}>Limpar filtros</Button>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
        {/* Left panel: list */}
        <section aria-label="Lista de vagas" className={clsx('card flex flex-col overflow-hidden lg:sticky lg:top-[84px] lg:h-[calc(100vh-108px)]', selectedId && 'max-lg:hidden')}>
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <p className="text-sm text-muted">{list.isPending ? 'Buscando…' : `${total} vaga${total === 1 ? '' : 's'}`}</p>
            {isCandidate && (
              <select aria-label="Ordenar" value={params.get('sort') ?? ''} onChange={(e) => update({ sort: e.target.value })}
                className="rounded-lg border border-line bg-white px-2 py-1 text-sm">
                <option value="">Mais recentes</option>
                <option value="match">Mais compatíveis</option>
              </select>
            )}
          </div>
          <div className="flex-1 divide-y divide-line overflow-y-auto">
            {list.isPending && Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex gap-3 p-4"><Skeleton className="size-12" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-3 w-1/2" /></div></div>
            ))}
            {list.isError && <ErrorState onRetry={() => list.refetch()} />}
            {!list.isPending && jobs.length === 0 && !list.isError && (
              <EmptyState title="Nenhuma vaga encontrada" description="Tente outras palavras-chave ou remova alguns filtros." />
            )}
            {jobs.map((job) => (
              <JobCard key={job.id} job={job} active={job.id === selectedId} onSelect={() => update({ vaga: String(job.id) })} />
            ))}
            <div ref={sentinel} />
            {list.isFetchingNextPage && <div className="p-4"><Skeleton className="h-16" /></div>}
          </div>
        </section>

        {/* Right panel: details */}
        <section aria-label="Detalhes da vaga" className={clsx('card min-h-[50vh] p-5 sm:p-7', !selectedId && 'max-lg:hidden')}>
          {selectedId && (
            <button type="button" onClick={() => update({ vaga: null })} className="mb-4 flex items-center gap-1.5 text-sm font-medium text-brand lg:hidden">
              <ArrowLeft className="size-4" /> Voltar para a lista
            </button>
          )}
          {!selectedId && <EmptyState title="Selecione uma vaga" description="Os detalhes aparecem aqui." />}
          {selectedId && detail.isPending && (
            <div className="space-y-4"><Skeleton className="h-16 w-2/3" /><Skeleton className="h-6 w-1/2" /><Skeleton className="h-40" /></div>
          )}
          {selectedId && detail.isError && <ErrorState message={(detail.error as Error).message} onRetry={() => detail.refetch()} />}
          {detail.data && <JobDetailPanel job={detail.data} />}
        </section>
      </div>
    </div>
  )
}
