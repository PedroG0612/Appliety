import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowRight, Bell, Briefcase, Heart, MessageCircle, MessageSquare, ShieldCheck, Sparkles, UserPlus } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { NextStepCard, PageHero, ProfileProgressCard, TipCard } from '@/components/journey'
import { Avatar, EmptyState, ErrorState, Skeleton } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { useMyApplications } from '@/lib/applications'
import { formatTime, timeAgo } from '@/lib/format'
import { CARD, CONTAINER, LINE, PILL_LINK } from '@/lib/ui-tokens'
import type { AppNotification, NotificationCategory, NotificationPage, NotificationPreferences } from '@/types'

type Filter = 'todas' | 'nao-lidas' | NotificationCategory

const CATEGORY_LABEL: Record<NotificationCategory, string> = {
  applications: 'Candidaturas',
  connections: 'Conexões',
  messages: 'Mensagens',
  social: 'Curtidas e comentários',
  recommendations: 'Recomendações de vagas',
}
const PREFERENCE_LABEL: Record<NotificationCategory, string> = {
  applications: 'Candidaturas',
  messages: 'Novas mensagens',
  connections: 'Convites de conexão',
  social: 'Curtidas e comentários',
  recommendations: 'Recomendações de vagas',
}

const ICONS: Record<string, typeof Bell> = {
  CONNECTION_REQUEST: UserPlus, CONNECTION_ACCEPTED: UserPlus, MESSAGE: MessageSquare, POST_LIKE: Heart, POST_COMMENT: MessageCircle,
  APPLICATION_RECEIVED: Briefcase, APPLICATION_STATUS: Briefcase, VERIFICATION: ShieldCheck, RECOMMENDATION: Sparkles, MODERATION: ShieldCheck,
}
const ACTION_LABEL: Record<string, string> = {
  MESSAGE: 'Abrir conversa', APPLICATION_STATUS: 'Acompanhar candidatura', APPLICATION_RECEIVED: 'Ver candidatura',
  CONNECTION_REQUEST: 'Ver convite', CONNECTION_ACCEPTED: 'Ver perfil', RECOMMENDATION: 'Ver vaga',
  POST_LIKE: 'Ver publicação', POST_COMMENT: 'Ver publicação', VERIFICATION: 'Ver verificação', MODERATION: 'Ver detalhes',
}

function isToday(iso: string) {
  return new Date(iso).toDateString() === new Date().toDateString()
}

function NotificationItem({ n, onOpen }: { n: AppNotification; onOpen: () => void }) {
  const Icon = ICONS[n.type] ?? Bell
  return (
    <li>
      <article className={clsx('flex gap-[14px] rounded-[16px] border px-[18px] py-[16px]', n.is_read ? `${LINE} bg-surface` : 'border-brand-200 bg-brand-soft')}>
        {n.actor ? (
          <Avatar src={n.actor.avatar_url} name={n.actor.name} size={40} square={n.actor.role === 'COMPANY'} />
        ) : (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand"><Icon className="size-[18px]" /></span>
        )}
        <div className="min-w-0 flex-1">
          <p className={clsx('text-[14px] leading-[20px]', n.is_read ? 'font-medium text-ink' : 'font-semibold text-ink')}>{n.title}</p>
          {n.body && <p className="mt-[2px] line-clamp-2 text-[13px] leading-[19px] text-muted">{n.type === 'MESSAGE' ? `“${n.body}”` : n.body}</p>}
          {n.link && (
            <button type="button" onClick={onOpen} className="mt-[8px] inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:underline">
              {ACTION_LABEL[n.type] ?? 'Abrir'} <ArrowRight className="size-3.5" />
            </button>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-[10px]">
          <span className="text-[11px] text-muted first-letter:uppercase">{isToday(n.created_at) ? formatTime(n.created_at) : timeAgo(n.created_at)}</span>
          {!n.is_read && <span className="size-[8px] rounded-full bg-brand" aria-label="Não lida" />}
        </div>
      </article>
    </li>
  )
}

function Preferences() {
  const qc = useQueryClient()
  const toast = useToast()
  const prefs = useQuery({ queryKey: ['notification-preferences'], queryFn: () => api.get<NotificationPreferences>('/notifications/preferences/') })
  const save = useMutation({
    mutationFn: (change: Partial<NotificationPreferences>) => api.patch<NotificationPreferences>('/notifications/preferences/', change),
    onSuccess: (data) => qc.setQueryData(['notification-preferences'], data),
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  return (
    <section className={`${CARD} p-[22px]`}>
      <h2 className="text-[18px] font-bold leading-[26px] text-ink">Do seu jeito.</h2>
      <p className="mt-[4px] text-[13px] text-muted">Escolha quais notificações você quer receber.</p>
      {prefs.isPending && <Skeleton className="mt-4 h-32" />}
      {prefs.isError && <ErrorState onRetry={() => prefs.refetch()} />}
      {prefs.data && (
        <ul className="mt-[14px] flex flex-col gap-[12px]">
          {(Object.keys(PREFERENCE_LABEL) as NotificationCategory[]).map((key) => {
            const on = prefs.data[key]
            return (
              <li key={key} className="flex items-center justify-between gap-3">
                <span id={`pref-${key}`} className="text-[13px] text-ink">{PREFERENCE_LABEL[key]}</span>
                <button type="button" role="switch" aria-checked={on} aria-labelledby={`pref-${key}`} disabled={save.isPending}
                  onClick={() => save.mutate({ [key]: !on })}
                  className={clsx('relative h-[20px] w-[36px] shrink-0 rounded-full transition-colors disabled:opacity-60', on ? 'bg-brand' : 'bg-control')}>
                  <span className={clsx('absolute top-[2px] size-[16px] rounded-full bg-white shadow transition-[left]', on ? 'left-[18px]' : 'left-[2px]')} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <p className={`mt-[16px] border-t ${LINE} pt-[12px] text-[12px] leading-[17px] text-muted`}>
        Avisos sobre verificação e moderação da conta são sempre enviados.
      </p>
    </section>
  )
}

export default function NotificationsPage() {
  const { user } = useAuth()
  const isCandidate = user?.role === 'CANDIDATE'
  const [params, setParams] = useSearchParams()
  const filter: Filter = (['nao-lidas', ...Object.keys(CATEGORY_LABEL)] as Filter[]).find((f) => f === params.get('filtro')) ?? 'todas'
  const setFilter = (f: Filter) => setParams(f === 'todas' ? {} : { filtro: f }, { replace: true })
  const qc = useQueryClient()
  const navigate = useNavigate()
  const apps = useMyApplications(isCandidate)

  const list = useInfiniteQuery({
    queryKey: ['notifications', filter],
    queryFn: ({ pageParam }) => api.get<NotificationPage>('/notifications/', {
      page: pageParam,
      unread: filter === 'nao-lidas' ? 1 : undefined,
      category: filter in CATEGORY_LABEL ? filter : undefined,
    }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.next ? pages.length + 1 : undefined),
  })
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['notifications'] }); void qc.invalidateQueries({ queryKey: ['unread-counts'] }) }
  const readAll = useMutation({ mutationFn: () => api.post('/notifications/read-all/'), onSuccess: refresh })
  const readOne = useMutation({ mutationFn: (id: number) => api.post(`/notifications/${id}/read/`), onSuccess: refresh })
  const items = list.data?.pages.flatMap((p) => p.results) ?? []
  const counts = list.data?.pages[0]?.counts
  const today = items.filter((n) => isToday(n.created_at))
  const earlier = items.filter((n) => !isToday(n.created_at))
  const newToday = today.filter((n) => !n.is_read).length
  const open = (n: AppNotification) => { if (!n.is_read) readOne.mutate(n.id); if (n.link) navigate(n.link) }

  const sideRow = (f: Filter, label: string, count: number | undefined) => (
    <li key={f}>
      <button type="button" onClick={() => setFilter(f)} aria-current={filter === f ? 'page' : undefined}
        className={clsx('flex w-full items-center justify-between rounded-[10px] px-[10px] py-[9px] text-[13px]', filter === f ? 'bg-brand-soft font-semibold text-brand' : 'text-ink-soft hover:bg-canvas-soft')}>
        {label}<span className={clsx('font-semibold', filter === f ? 'text-brand' : 'text-ink')}>{count ?? ''}</span>
      </button>
    </li>
  )
  const group = (title: string, rows: AppNotification[], aside?: string) => rows.length > 0 && (
    <section aria-label={title}>
      <div className="mb-[10px] flex items-baseline justify-between">
        <h2 className="text-[15px] font-bold text-ink">{title}</h2>
        {aside && <span className="text-[12px] text-muted">{aside}</span>}
      </div>
      <ul className="flex flex-col gap-[10px]">{rows.map((n) => <NotificationItem key={n.id} n={n} onOpen={() => open(n)} />)}</ul>
    </section>
  )

  return (
    <div className="bg-canvas-soft">
      <PageHero eyebrow="Fique por dentro da sua jornada" title="Notificações"
        subtitle="Todas as novidades das suas candidaturas, conexões e conversas em um só lugar."
        action={<button type="button" onClick={() => readAll.mutate()} disabled={readAll.isPending || counts?.unread === 0} className={`${PILL_LINK} h-[40px] px-[22px]`}>Marcar todas como lidas</button>} />
      <div className={`${CONTAINER} grid grid-cols-1 gap-6 pb-[60px] pt-[24px] lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[240px_minmax(0,1fr)_300px]`}>
        <aside className="flex min-w-0 flex-col gap-5 max-lg:order-2">
          <section className={`${CARD} p-[16px]`}>
            <h2 className="px-[6px] text-[15px] font-bold text-ink">Suas notificações</h2>
            <ul className="mt-[10px]">
              {sideRow('todas', 'Todas', counts?.all)}
              {sideRow('nao-lidas', 'Não lidas', counts?.unread)}
            </ul>
            <ul className={`mt-[8px] border-t ${LINE} pt-[8px]`}>
              {(Object.keys(CATEGORY_LABEL) as NotificationCategory[]).map((c) => sideRow(c, CATEGORY_LABEL[c], counts?.[c]))}
            </ul>
          </section>
          <TipCard title="Só o que importa para sua jornada.">
            Acompanhe suas novidades e escolha, em “Do seu jeito”, quais notificações quer receber.
          </TipCard>
        </aside>

        <div className="min-w-0">
          <div role="tablist" aria-label="Filtrar notificações" className={`${CARD} flex h-[50px] items-center gap-2 rounded-[14px] px-[8px]`}>
            {([['todas', 'Todas'], ['nao-lidas', `Não lidas${counts ? ` (${counts.unread})` : ''}`]] as const).map(([f, label]) => (
              <button key={f} role="tab" type="button" aria-selected={filter === f} onClick={() => setFilter(f)}
                className={clsx('h-[36px] rounded-[10px] px-[18px] text-[14px]', filter === f ? 'bg-brand-soft font-semibold text-brand' : 'font-medium text-muted hover:text-ink')}>
                {label}
              </button>
            ))}
            {filter in CATEGORY_LABEL && <span className="ml-auto pr-3 text-[13px] text-muted">{CATEGORY_LABEL[filter as NotificationCategory]}</span>}
          </div>

          <div className="mt-[22px] flex flex-col gap-[24px]">
            {list.isPending && [1, 2, 3].map((i) => <Skeleton key={i} className="h-[92px] rounded-[16px]" />)}
            {list.isError && <div className={CARD}><ErrorState onRetry={() => list.refetch()} /></div>}
            {list.isSuccess && items.length === 0 && (
              <div className={CARD}>
                <EmptyState icon={<Bell className="size-6" />} title={filter === 'nao-lidas' ? 'Tudo em dia!' : 'Nenhuma notificação por aqui'}
                  description={filter === 'nao-lidas' ? 'Você já viu todas as suas notificações.' : 'Quando houver novidades, elas aparecem aqui.'} />
              </div>
            )}
            {group('Hoje', today, newToday ? `${newToday} nova${newToday === 1 ? '' : 's'} notificaç${newToday === 1 ? 'ão' : 'ões'}` : undefined)}
            {group('Anteriores', earlier)}
            {list.hasNextPage && (
              <button type="button" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage} className={`${PILL_LINK} mx-auto h-[42px] w-[232px]`}>
                {list.isFetchingNextPage ? 'Carregando…' : 'Carregar mais'}
              </button>
            )}
          </div>
        </div>

        <aside className="flex min-w-0 flex-col gap-5 max-lg:order-3 lg:col-start-2 xl:col-start-auto">
          <Preferences />
          {isCandidate && (apps.data ? <NextStepCard apps={apps.data.results} compactTitle /> : <Skeleton className="h-[220px] rounded-[18px]" />)}
          {isCandidate && <ProfileProgressCard title="Um perfil que abre portas." compact />}
        </aside>
      </div>
    </div>
  )
}
