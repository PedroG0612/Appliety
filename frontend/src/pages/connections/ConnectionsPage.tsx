import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Search, UserPlus, Users } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Avatar, Button, Card, EmptyState, ErrorState, Skeleton, Tabs } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { location, timeAgo } from '@/lib/format'
import type { CandidateSummary, ConnectionItem, Paginated } from '@/types'

type Tab = 'conexoes' | 'recebidos' | 'enviados' | 'encontrar'
const TYPE: Record<Exclude<Tab, 'encontrar'>, string> = { conexoes: 'accepted', recebidos: 'incoming', enviados: 'outgoing' }

function Person({ p, children, note }: { p: CandidateSummary; children?: React.ReactNode; note?: string }) {
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3.5">
      <Link to={`/perfil/${p.id}`}><Avatar src={p.avatar_url} name={p.full_name} size={52} /></Link>
      <div className="min-w-0 flex-1">
        <Link to={`/perfil/${p.id}`} className="font-semibold text-ink hover:text-brand hover:underline">{p.full_name}</Link>
        <p className="truncate text-sm text-ink-soft">{p.headline}</p>
        <p className="text-xs text-muted">{[location(p.city, p.state), note].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="flex gap-2">{children}</div>
    </li>
  )
}

export default function ConnectionsPage() {
  const [params, setParams] = useSearchParams()
  const tab = (params.get('aba') as Tab) || 'conexoes'
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const qc = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()
  const list = useQuery({
    queryKey: ['connections', tab],
    queryFn: () => api.get<{ results: ConnectionItem[] }>('/connections/', { type: TYPE[tab as keyof typeof TYPE] }),
    enabled: tab !== 'encontrar',
  })
  const incoming = useQuery({ queryKey: ['connections', 'recebidos'], queryFn: () => api.get<{ results: ConnectionItem[] }>('/connections/', { type: 'incoming' }) })
  const suggestions = useQuery({
    queryKey: ['connections', 'suggestions'],
    queryFn: () => api.get<{ results: (CandidateSummary & { shared_skills: number })[] }>('/connections/suggestions/'),
    enabled: tab === 'encontrar' && !search,
  })
  const people = useQuery({
    queryKey: ['people', search],
    queryFn: () => api.get<Paginated<CandidateSummary>>('/profiles/search/', { q: search }),
    enabled: tab === 'encontrar' && !!search,
  })
  const refresh = () => void qc.invalidateQueries({ queryKey: ['connections'] })
  const act = useMutation({
    mutationFn: ({ id, action }: { id: number; action: string }) => api.post(`/connections/${id}/${action}/`),
    onSuccess: (_, v) => { refresh(); toast.show({ accept: 'Conexão aceita.', reject: 'Pedido recusado.', cancel: 'Pedido cancelado.', remove: 'Conexão removida.' }[v.action] ?? 'Feito.') },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const connect = useMutation({
    mutationFn: (userId: number) => api.post('/connections/request/', { user_id: userId }),
    onSuccess: () => { refresh(); toast.show('Pedido de conexão enviado.') },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const message = useMutation({
    mutationFn: (userId: number) => api.post<{ id: number }>('/conversations/', { user_id: userId }),
    onSuccess: (c) => navigate(`/mensagens/${c.id}`),
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const setTab = (t: Tab) => setParams({ aba: t }, { replace: true })
  const items = list.data?.results ?? []

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-4 text-2xl font-bold text-ink">Minha rede</h1>
      <Card className="overflow-hidden">
        <div className="px-2">
          <Tabs value={tab} onChange={setTab} tabs={[
            { value: 'conexoes', label: 'Conexões' },
            { value: 'recebidos', label: 'Pedidos recebidos', count: incoming.data?.results.length },
            { value: 'enviados', label: 'Pedidos enviados' },
            { value: 'encontrar', label: 'Encontrar pessoas' },
          ]} />
        </div>
        {tab === 'encontrar' ? (
          <>
            <form className="flex gap-2 p-4" onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()) }} role="search">
              <label className="relative flex-1">
                <span className="sr-only">Buscar pessoas</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome, cargo ou habilidade"
                  className="h-10 w-full rounded-[12px] border border-line pl-9 pr-3 text-sm focus:border-brand focus:outline-none" />
              </label>
              <Button type="submit">Buscar</Button>
            </form>
            {!search && <p className="px-4 text-sm font-semibold text-ink">Sugestões com habilidades em comum</p>}
            {(suggestions.isPending && !search) || (people.isPending && search) ? <div className="space-y-2 p-4"><Skeleton className="h-14" /><Skeleton className="h-14" /></div> : null}
            <ul className="divide-y divide-line">
              {(search ? people.data?.results : suggestions.data?.results)?.map((p) => (
                <Person key={p.id} p={p} note={'shared_skills' in p && (p as { shared_skills: number }).shared_skills ? `${(p as { shared_skills: number }).shared_skills} habilidade(s) em comum` : undefined}>
                  <Button size="sm" pill variant="outline" icon={<UserPlus className="size-4" />} loading={connect.isPending && connect.variables === p.user_id}
                    onClick={() => connect.mutate(p.user_id)}>Conectar</Button>
                </Person>
              ))}
            </ul>
            {search && people.data?.results.length === 0 && <EmptyState title="Ninguém encontrado" description="Tente outro nome ou habilidade." />}
          </>
        ) : (
          <>
            {list.isPending && <div className="space-y-2 p-4"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>}
            {list.isError && <ErrorState onRetry={() => list.refetch()} />}
            {!list.isPending && items.length === 0 && (
              <EmptyState icon={<Users className="size-6" />}
                title={{ conexoes: 'Você ainda não tem conexões', recebidos: 'Nenhum pedido recebido', enviados: 'Nenhum pedido enviado' }[tab as 'conexoes']}
                action={tab === 'conexoes' ? <Button size="sm" onClick={() => setTab('encontrar')}>Encontrar pessoas</Button> : undefined} />
            )}
            <ul className="divide-y divide-line">
              {items.map((c) => (
                <Person key={c.id} p={c.user} note={tab === 'conexoes' ? `conectados ${timeAgo(c.created_at)}` : timeAgo(c.created_at)}>
                  {tab === 'recebidos' && <>
                    <Button size="sm" pill loading={act.isPending && act.variables?.id === c.id} onClick={() => act.mutate({ id: c.id, action: 'accept' })}>Aceitar</Button>
                    <Button size="sm" pill variant="outline" onClick={() => act.mutate({ id: c.id, action: 'reject' })}>Recusar</Button>
                  </>}
                  {tab === 'enviados' && <Button size="sm" pill variant="outline" onClick={() => act.mutate({ id: c.id, action: 'cancel' })}>Cancelar</Button>}
                  {tab === 'conexoes' && <>
                    <Button size="sm" pill onClick={() => message.mutate(c.user.user_id)}>Mensagem</Button>
                    <Button size="sm" pill variant="ghost" onClick={() => window.confirm(`Remover a conexão com ${c.user.full_name}?`) && act.mutate({ id: c.id, action: 'remove' })}>Remover</Button>
                  </>}
                </Person>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  )
}
