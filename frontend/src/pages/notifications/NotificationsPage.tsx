import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { Bell, Briefcase, CheckCheck, Heart, MessageCircle, MessageSquare, ShieldCheck, Sparkles, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, EmptyState, ErrorState, Skeleton, Tabs } from '@/components/ui'
import { api } from '@/lib/api'
import { timeAgo } from '@/lib/format'
import type { AppNotification, Paginated } from '@/types'

const ICONS: Record<string, typeof Bell> = {
  CONNECTION_REQUEST: UserPlus, CONNECTION_ACCEPTED: UserPlus, MESSAGE: MessageSquare, POST_LIKE: Heart, POST_COMMENT: MessageCircle,
  APPLICATION_RECEIVED: Briefcase, APPLICATION_STATUS: Briefcase, VERIFICATION: ShieldCheck, RECOMMENDATION: Sparkles, MODERATION: ShieldCheck,
}

export default function NotificationsPage() {
  const [tab, setTab] = useState<'all' | 'unread'>('all')
  const qc = useQueryClient()
  const navigate = useNavigate()
  const list = useInfiniteQuery({
    queryKey: ['notifications', tab],
    queryFn: ({ pageParam }) => api.get<Paginated<AppNotification>>('/notifications/', { page: pageParam, unread: tab === 'unread' ? 1 : undefined }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.next ? pages.length + 1 : undefined),
  })
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['notifications'] }); void qc.invalidateQueries({ queryKey: ['unread-counts'] }) }
  const readAll = useMutation({ mutationFn: () => api.post('/notifications/read-all/'), onSuccess: refresh })
  const readOne = useMutation({ mutationFn: (id: number) => api.post(`/notifications/${id}/read/`), onSuccess: refresh })
  const items = list.data?.pages.flatMap((p) => p.results) ?? []
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink">Notificações</h1>
        <Button variant="outline" size="sm" icon={<CheckCheck className="size-4" />} loading={readAll.isPending} onClick={() => readAll.mutate()}>Marcar todas como lidas</Button>
      </div>
      <Card className="overflow-hidden">
        <div className="px-2"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'all', label: 'Todas' }, { value: 'unread', label: 'Não lidas' }]} /></div>
        {list.isPending && <div className="space-y-2 p-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}</div>}
        {list.isError && <ErrorState onRetry={() => list.refetch()} />}
        {!list.isPending && items.length === 0 && <EmptyState icon={<Bell className="size-6" />} title={tab === 'unread' ? 'Tudo em dia!' : 'Nenhuma notificação ainda'} />}
        <ul className="divide-y divide-line">
          {items.map((n) => {
            const Icon = ICONS[n.type] ?? Bell
            return (
              <li key={n.id}>
                <button type="button" className={clsx('flex w-full items-start gap-3 px-4 py-3.5 text-left hover:bg-canvas', !n.is_read && 'bg-brand-50/60')}
                  onClick={() => { if (!n.is_read) readOne.mutate(n.id); if (n.link) navigate(n.link) }}>
                  <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand"><Icon className="size-[18px]" /></span>
                  <div className="min-w-0 flex-1">
                    <p className={clsx('text-sm', n.is_read ? 'text-ink-soft' : 'font-semibold text-ink')}>{n.title}</p>
                    {n.body && <p className="line-clamp-2 text-[13px] text-muted">{n.body}</p>}
                    <p className="mt-0.5 text-xs text-subtle">{timeAgo(n.created_at)}</p>
                  </div>
                  {!n.is_read && <span className="mt-2 size-2.5 shrink-0 rounded-full bg-brand" aria-label="Não lida" />}
                </button>
              </li>
            )
          })}
        </ul>
        {list.hasNextPage && <div className="p-3 text-center"><Button variant="ghost" loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>Carregar mais</Button></div>}
      </Card>
    </div>
  )
}
