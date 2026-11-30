import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowLeft, ArrowRight, Search, Users } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { PageHero, TipCard } from '@/components/journey'
import { Avatar, EmptyState, ErrorState, Skeleton } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { location, timeAgo } from '@/lib/format'
import { CARD, CONTAINER, LINE, PILL_LINK, PRIMARY_BTN } from '@/lib/ui-tokens'
import type { CandidateSummary, ConnectionItem, Paginated } from '@/types'

const TYPE = { conexoes: 'accepted', recebidos: 'incoming', enviados: 'outgoing' } as const
type Suggestion = CandidateSummary & { shared_skills: number }

const SMALL_BTN = 'inline-flex h-[32px] items-center justify-center rounded-full px-[16px] text-[13px] font-semibold disabled:opacity-60'

function useConnectionList(kind: keyof typeof TYPE) {
  return useQuery({
    queryKey: ['connections', kind],
    queryFn: () => api.get<{ results: ConnectionItem[] }>('/connections/', { type: TYPE[kind] }),
  })
}

/** Horizontal card: invitations and connection lists. */
function PersonRow({ p, note, children }: { p: CandidateSummary; note?: string; children: ReactNode }) {
  return (
    <li className={`${CARD} flex flex-wrap items-center gap-3 px-[18px] py-[14px]`}>
      <Link to={`/perfil/${p.id}`} className="shrink-0"><Avatar src={p.avatar_url} name={p.full_name} size={44} /></Link>
      <div className="min-w-0 flex-1">
        <Link to={`/perfil/${p.id}`} className="block truncate text-[14px] font-semibold text-ink hover:text-brand">{p.full_name}</Link>
        <p className="truncate text-[12px] text-ink-soft">{p.headline}</p>
        {note && <p className="text-[12px] text-muted">{note}</p>}
      </div>
      <div className="flex w-full justify-end gap-2 sm:w-auto">{children}</div>
    </li>
  )
}

/** Vertical card: "Pessoas que você pode conhecer" and search results. */
function PersonTile({ p, note, onConnect, busy }: { p: CandidateSummary; note?: string; onConnect: () => void; busy: boolean }) {
  return (
    <li className="flex flex-col items-center rounded-[18px] border border-line bg-surface px-[16px] pb-[16px] pt-[20px] text-center">
      <Link to={`/perfil/${p.id}`}><Avatar src={p.avatar_url} name={p.full_name} size={64} /></Link>
      <Link to={`/perfil/${p.id}`} className="mt-[10px] line-clamp-1 text-[15px] font-bold text-ink hover:text-brand">{p.full_name}</Link>
      <p className="mt-[2px] line-clamp-2 min-h-[34px] text-[12px] leading-[17px] text-ink-soft">{p.headline}</p>
      <p className="mt-[2px] text-[12px] text-muted">{location(p.city, p.state) || ' '}</p>
      {note && <p className="mt-[6px] text-[12px] font-medium text-brand">{note}</p>}
      <button type="button" onClick={onConnect} disabled={busy} className={`${PILL_LINK} mt-[12px] w-full`}>Conectar</button>
    </li>
  )
}

function SectionTitle({ title, aside }: { title: string; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-[18px] font-bold text-ink">{title}</h2>
      {aside}
    </div>
  )
}

export default function ConnectionsPage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const view = (['conexoes', 'recebidos', 'enviados'] as const).find((v) => v === params.get('aba')) ?? 'inicio'
  const search = params.get('q') ?? ''
  const [q, setQ] = useState(search)
  const searchInput = useRef<HTMLInputElement>(null)
  const qc = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()

  const accepted = useConnectionList('conexoes')
  const incoming = useConnectionList('recebidos')
  const outgoing = useConnectionList('enviados')
  const suggestions = useQuery({
    queryKey: ['connections', 'suggestions'],
    queryFn: () => api.get<{ results: Suggestion[] }>('/connections/suggestions/'),
    enabled: view === 'inicio' && !search,
  })
  const people = useQuery({
    queryKey: ['people', search],
    queryFn: () => api.get<Paginated<CandidateSummary>>('/profiles/search/', { q: search }),
    enabled: !!search,
  })

  const refresh = () => void qc.invalidateQueries({ queryKey: ['connections'] })
  const act = useMutation({
    mutationFn: ({ id, action }: { id: number; action: string }) => api.post(`/connections/${id}/${action}/`),
    onSuccess: (_, v) => { refresh(); toast.show({ accept: 'Conexão aceita.', reject: 'Convite ignorado.', cancel: 'Convite cancelado.', remove: 'Conexão removida.' }[v.action] ?? 'Feito.') },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const connect = useMutation({
    mutationFn: (userId: number) => api.post('/connections/request/', { user_id: userId }),
    onSuccess: () => { refresh(); void qc.invalidateQueries({ queryKey: ['people'] }); toast.show('Convite de conexão enviado.') },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const message = useMutation({
    mutationFn: (userId: number) => api.post<{ id: number }>('/conversations/', { user_id: userId }),
    onSuccess: (c) => navigate(`/mensagens/${c.id}`),
    onError: (e) => toast.show((e as Error).message, 'error'),
  })

  const go = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    setParams(next, { replace: true })
  }
  const counts = { conexoes: accepted.data?.results.length, recebidos: incoming.data?.results.length, enviados: outgoing.data?.results.length }
  const invites = incoming.data?.results ?? []
  const linkedIds = new Set([...(accepted.data?.results ?? []), ...invites, ...(outgoing.data?.results ?? [])].map((c) => c.user.user_id))

  const inviteActions = (c: ConnectionItem) => (
    <>
      <button type="button" className={clsx(SMALL_BTN, 'text-muted hover:text-ink')} disabled={act.isPending} onClick={() => act.mutate({ id: c.id, action: 'reject' })}>Ignorar</button>
      <button type="button" className={clsx(SMALL_BTN, 'bg-brand text-white hover:bg-brand-hover')} disabled={act.isPending} onClick={() => act.mutate({ id: c.id, action: 'accept' })}>Aceitar</button>
    </>
  )

  const listView = (kind: keyof typeof TYPE) => {
    const query = { conexoes: accepted, recebidos: incoming, enviados: outgoing }[kind]
    const items = query.data?.results ?? []
    const title = { conexoes: 'Minhas conexões', recebidos: 'Convites recebidos', enviados: 'Convites enviados' }[kind]
    return (
      <section aria-label={title}>
        <button type="button" onClick={() => go({ aba: null })} className="mb-[12px] inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:underline">
          <ArrowLeft className="size-4" /> Voltar para minha rede
        </button>
        <SectionTitle title={`${title}${query.data ? ` (${items.length})` : ''}`} />
        {query.isPending && <Skeleton className="mt-4 h-32 rounded-[18px]" />}
        {query.isError && <div className={`${CARD} mt-4`}><ErrorState onRetry={() => query.refetch()} /></div>}
        {query.isSuccess && items.length === 0 && (
          <div className={`${CARD} mt-4`}>
            <EmptyState icon={<Users className="size-6" />}
              title={{ conexoes: 'Você ainda não tem conexões', recebidos: 'Nenhum convite recebido', enviados: 'Nenhum convite enviado' }[kind]}
              action={kind === 'conexoes' ? <button type="button" onClick={() => go({ aba: null })} className={PILL_LINK}>Encontrar pessoas</button> : undefined} />
          </div>
        )}
        <ul className="mt-[14px] grid gap-3 md:grid-cols-2">
          {items.map((c) => (
            <PersonRow key={c.id} p={c.user} note={kind === 'conexoes' ? `Conectados ${timeAgo(c.created_at)}` : `Enviado ${timeAgo(c.created_at)}`}>
              {kind === 'recebidos' && inviteActions(c)}
              {kind === 'enviados' && <button type="button" className={clsx(SMALL_BTN, 'bg-brand-soft text-brand hover:bg-brand-100')} onClick={() => act.mutate({ id: c.id, action: 'cancel' })}>Cancelar convite</button>}
              {kind === 'conexoes' && <>
                <button type="button" className={clsx(SMALL_BTN, 'text-muted hover:text-ink')}
                  onClick={() => window.confirm(`Remover a conexão com ${c.user.full_name}?`) && act.mutate({ id: c.id, action: 'remove' })}>Remover</button>
                <button type="button" className={clsx(SMALL_BTN, 'bg-brand text-white hover:bg-brand-hover')} disabled={message.isPending} onClick={() => message.mutate(c.user.user_id)}>Mensagem</button>
              </>}
            </PersonRow>
          ))}
        </ul>
      </section>
    )
  }

  const results = people.data?.results.filter((p) => p.user_id !== user?.id) ?? []

  return (
    <div className="bg-canvas-soft">
      <PageHero eyebrow="Conexões que fazem sentido" title="Minha rede"
        subtitle="Amplie sua rede, compartilhe experiências e descubra novas possibilidades."
        action={<button type="button" onClick={() => { go({ aba: null }); searchInput.current?.focus() }} className={`${PRIMARY_BTN} h-[44px] px-[28px]`}>Encontrar pessoas</button>} />
      <div className={`${CONTAINER} grid grid-cols-1 gap-6 pb-[60px] pt-[24px] lg:grid-cols-[260px_minmax(0,1fr)]`}>
        <aside className="flex min-w-0 flex-col gap-5 max-lg:order-2">
          <section className={`${CARD} p-[22px] text-center`}>
            <Avatar src={user?.avatar_url} name={user?.display_name ?? ''} size={64} className="mx-auto" />
            <Link to={`/perfil/${user?.profile_id}`} className="mt-[10px] block text-[16px] font-bold text-ink hover:text-brand">{user?.display_name}</Link>
            {user?.headline && <p className="mt-[2px] text-[12px] text-muted">{user.headline}</p>}
            <div className={`mt-[16px] grid grid-cols-2 border-t ${LINE} pt-[14px]`}>
              <button type="button" onClick={() => go({ aba: 'conexoes', q: null })} className="hover:opacity-80">
                <span className="block text-[22px] font-bold text-brand">{counts.conexoes ?? '–'}</span>
                <span className="text-[12px] text-muted">Conexões</span>
              </button>
              <button type="button" onClick={() => go({ aba: 'enviados', q: null })} className={`border-l ${LINE} hover:opacity-80`}>
                <span className="block text-[22px] font-bold text-brand">{counts.enviados ?? '–'}</span>
                <span className="text-[12px] text-muted">Convites enviados</span>
              </button>
            </div>
          </section>
          <section className={`${CARD} p-[18px]`}>
            <h2 className="px-[4px] text-[15px] font-bold text-ink">Gerenciar minha rede</h2>
            <ul className="mt-[8px]">
              {([['conexoes', 'Minhas conexões'], ['recebidos', 'Convites recebidos'], ['enviados', 'Convites enviados']] as const).map(([k, label]) => (
                <li key={k}>
                  <button type="button" onClick={() => go({ aba: k, q: null })} aria-current={view === k ? 'page' : undefined}
                    className={clsx('flex w-full items-center justify-between rounded-[10px] px-[8px] py-[9px] text-[13px]', view === k ? 'bg-brand-soft font-semibold text-brand' : 'text-ink-soft hover:bg-canvas-soft')}>
                    {label} <span className="font-semibold text-ink">{counts[k] ?? '–'}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <TipCard eyebrow="Menos busca, mais conexão" title="Boas conexões abrem novas possibilidades.">
            Conecte-se com pessoas da sua área e construa relações que vão além de uma vaga.
          </TipCard>
        </aside>

        <div className="flex min-w-0 flex-col gap-[26px]">
          <form role="search" onSubmit={(e) => { e.preventDefault(); go({ q: q.trim() || null, aba: null }) }}
            className={`${CARD} flex h-[50px] items-center gap-3 rounded-[14px] pl-[16px] pr-[6px]`}>
            <Search aria-hidden className="size-[18px] shrink-0 text-ink" strokeWidth={2.2} />
            <span className="sr-only">Buscar pessoas</span>
            <input ref={searchInput} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome, cargo ou habilidade"
              className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-ink placeholder:text-muted focus:outline-none" />
            {search && <button type="button" onClick={() => { setQ(''); go({ q: null }) }} className="text-[13px] font-semibold text-muted hover:text-ink">Limpar</button>}
            <button type="submit" className={`${PRIMARY_BTN} h-[38px] px-[20px] text-[14px]`}>Buscar</button>
          </form>

          {search ? (
            <section aria-label="Resultados da busca">
              <SectionTitle title={`Resultados para “${search}”`} />
              {people.isPending && <Skeleton className="mt-4 h-40 rounded-[18px]" />}
              {people.isError && <div className={`${CARD} mt-4`}><ErrorState onRetry={() => people.refetch()} /></div>}
              {people.isSuccess && results.length === 0 && <div className={`${CARD} mt-4`}><EmptyState title="Ninguém encontrado" description="Tente outro nome, cargo ou habilidade." /></div>}
              <ul className="mt-[14px] grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {results.map((p) => linkedIds.has(p.user_id) ? (
                  <li key={p.id} className="flex flex-col items-center rounded-[18px] border border-line bg-surface px-[16px] py-[20px] text-center">
                    <Link to={`/perfil/${p.id}`}><Avatar src={p.avatar_url} name={p.full_name} size={64} /></Link>
                    <Link to={`/perfil/${p.id}`} className="mt-[10px] text-[15px] font-bold text-ink hover:text-brand">{p.full_name}</Link>
                    <p className="mt-[2px] line-clamp-2 text-[12px] text-ink-soft">{p.headline}</p>
                    <p className="mt-[12px] text-[12px] font-medium text-muted">Já está na sua rede</p>
                  </li>
                ) : (
                  <PersonTile key={p.id} p={p} onConnect={() => connect.mutate(p.user_id)} busy={connect.isPending && connect.variables === p.user_id} />
                ))}
              </ul>
            </section>
          ) : view !== 'inicio' ? listView(view) : (
            <>
              <section aria-label="Convites recebidos">
                <SectionTitle title={`Convites recebidos${incoming.data ? ` (${invites.length})` : ''}`}
                  aside={invites.length > 2 && (
                    <button type="button" onClick={() => go({ aba: 'recebidos' })} className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:underline">
                      Ver todos os convites <ArrowRight className="size-3.5" />
                    </button>
                  )} />
                {incoming.isPending && <Skeleton className="mt-4 h-20 rounded-[18px]" />}
                {incoming.isSuccess && invites.length === 0 && <p className="mt-[10px] text-[14px] text-muted">Nenhum convite pendente no momento.</p>}
                <ul className="mt-[14px] grid gap-3 md:grid-cols-2">
                  {invites.slice(0, 2).map((c) => <PersonRow key={c.id} p={c.user} note={`Enviado ${timeAgo(c.created_at)}`}>{inviteActions(c)}</PersonRow>)}
                </ul>
              </section>

              <section aria-label="Pessoas que você pode conhecer">
                <SectionTitle title="Pessoas que você pode conhecer" aside={<span className="text-[12px] text-muted">Com base nas habilidades do seu perfil</span>} />
                {suggestions.isPending && <div className="mt-4 grid gap-4 sm:grid-cols-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-[220px] rounded-[18px]" />)}</div>}
                {suggestions.isError && <div className={`${CARD} mt-4`}><ErrorState onRetry={() => suggestions.refetch()} /></div>}
                {suggestions.isSuccess && suggestions.data.results.length === 0 && (
                  <div className={`${CARD} mt-4`}><EmptyState title="Sem sugestões por enquanto" description="Adicione habilidades ao seu perfil ou busque pessoas pelo nome." /></div>
                )}
                <ul className="mt-[14px] grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {suggestions.data?.results.map((p) => (
                    <PersonTile key={p.id} p={p} busy={connect.isPending && connect.variables === p.user_id} onConnect={() => connect.mutate(p.user_id)}
                      note={p.shared_skills ? `${p.shared_skills} habilidade${p.shared_skills === 1 ? '' : 's'} em comum` : undefined} />
                  ))}
                </ul>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
