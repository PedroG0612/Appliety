import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowLeft, ArrowRight, MessageSquare, Search } from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { authorLink } from '@/components/feed/PostCard'
import { PageHero, TipCard } from '@/components/journey'
import { Alert, Avatar, EmptyState, ErrorState, Modal, Skeleton, Spinner } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { STATUS_PILL, useMyApplications } from '@/lib/applications'
import { formatChatTime, formatTime } from '@/lib/format'
import { CARD, CONTAINER, EYEBROW, LINE, PILL_LINK, PRIMARY_BTN } from '@/lib/ui-tokens'
import type { ChatMessage, ConnectionItem, Conversation } from '@/types'

const PANEL_HEIGHT = 'h-[calc(100vh-250px)] min-h-[520px]'
const dayFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long' })

function dayLabel(iso: string) {
  const d = new Date(iso)
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Hoje'
  if (d.toDateString() === yesterday.toDateString()) return 'Ontem'
  return dayFmt.format(d)
}

function useConversations() {
  return useQuery({
    queryKey: ['conversations'],
    queryFn: () => api.get<{ results: Conversation[] }>('/conversations/'),
    refetchInterval: 15_000,
  })
}

/** The candidate's application for the job a conversation is about, if any. */
function useApplicationFor(jobId: number | undefined) {
  const { user } = useAuth()
  const apps = useMyApplications(user?.role === 'CANDIDATE' && !!jobId)
  return jobId ? apps.data?.results.find((a) => a.job.id === jobId) : undefined
}

// -- left column -----------------------------------------------------------------------------------
function ConversationList({ activeId }: { activeId: number | null }) {
  const list = useConversations()
  const [q, setQ] = useState('')
  const [onlyUnread, setOnlyUnread] = useState(false)
  const all = useMemo(() => list.data?.results ?? [], [list.data])
  const unread = all.filter((c) => c.unread_count > 0).length
  const term = q.trim().toLocaleLowerCase('pt-BR')
  const rows = all.filter((c) => (!onlyUnread || c.unread_count > 0)
    && (!term || `${c.other?.name ?? ''} ${c.other?.headline ?? ''} ${c.job?.title ?? ''}`.toLocaleLowerCase('pt-BR').includes(term)))

  return (
    <div className={`${CARD} flex h-full flex-col overflow-hidden`}>
      <div className="px-[18px] pt-[18px]">
        <h2 className="text-[16px] font-bold text-ink">Suas conversas</h2>
        <label className={`mt-[12px] flex h-[40px] items-center gap-2 rounded-[12px] border ${LINE} px-3`}>
          <Search aria-hidden className="size-4 shrink-0 text-ink" strokeWidth={2.2} />
          <span className="sr-only">Buscar conversa</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar conversa"
            className="h-full w-full bg-transparent text-[13px] text-ink placeholder:text-muted focus:outline-none" />
        </label>
        <div role="tablist" aria-label="Filtrar conversas" className="mt-[12px] flex gap-2">
          {[{ v: false, label: 'Todas' }, { v: true, label: `Não lidas (${unread})` }].map((t) => (
            <button key={t.label} role="tab" type="button" aria-selected={onlyUnread === t.v} onClick={() => setOnlyUnread(t.v)}
              className={clsx('h-[30px] rounded-full px-[14px] text-[13px]', onlyUnread === t.v ? 'bg-brand-soft font-semibold text-brand' : 'font-medium text-muted hover:text-ink')}>
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-[10px] flex-1 overflow-y-auto px-[10px] pb-[10px]">
        {list.isPending && <div className="space-y-2 p-2">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}</div>}
        {list.isError && <ErrorState onRetry={() => list.refetch()} />}
        {list.isSuccess && rows.length === 0 && (
          all.length === 0
            ? <EmptyState icon={<MessageSquare className="size-6" />} title="Nenhuma conversa ainda" description="Converse com suas conexões ou com empresas a partir do perfil delas." />
            : <p className="px-3 py-6 text-center text-[13px] text-muted">{onlyUnread ? 'Nenhuma conversa não lida.' : 'Nenhuma conversa encontrada.'}</p>
        )}
        <ul className="flex flex-col gap-1">
          {rows.map((c) => (
            <li key={c.id}>
              <Link to={`/mensagens/${c.id}`} aria-current={c.id === activeId ? 'page' : undefined}
                className={clsx('flex gap-3 rounded-[14px] px-[10px] py-[12px]', c.id === activeId ? 'bg-brand-soft' : 'hover:bg-canvas-soft')}>
                <Avatar src={c.other?.avatar_url} name={c.other?.name ?? '?'} size={40} square={c.other?.role === 'COMPANY'} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-[14px] font-semibold text-ink">{c.other?.name}</p>
                    <span className="shrink-0 text-[11px] text-muted">{formatChatTime(c.last_message_at)}</span>
                  </div>
                  <p className="truncate text-[12px] text-muted">{c.job ? `Vaga: ${c.job.title}` : c.other?.headline}</p>
                  <div className="mt-[3px] flex items-center gap-2">
                    <p className={clsx('min-w-0 flex-1 truncate text-[13px]', c.unread_count ? 'font-semibold text-ink' : 'text-ink-soft')}>
                      {c.last_message?.is_mine && 'Você: '}{c.last_message?.body}
                    </p>
                    {c.unread_count > 0 && (
                      <span className="min-w-[18px] rounded-full bg-brand px-1 text-center text-[11px] font-bold leading-[18px] text-white" aria-label={`${c.unread_count} não lidas`}>
                        {c.unread_count}
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <p className={`border-t ${LINE} px-[18px] py-[12px] text-[12px] text-muted`}>Conversas seguras, novas possibilidades.</p>
    </div>
  )
}

// -- thread ------------------------------------------------------------------------------------------
function Thread({ id }: { id: number }) {
  const qc = useQueryClient()
  const toast = useToast()
  const { user } = useAuth()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [loadingInitial, setLoadingInitial] = useState(true)
  const [hasMore, setHasMore] = useState(false)
  const [body, setBody] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const lastId = messages.length ? messages[messages.length - 1].id : 0
  const conv = useQuery({ queryKey: ['conversation', id], queryFn: () => api.get<Conversation>(`/conversations/${id}/`) })
  const application = useApplicationFor(conv.data?.job?.id)

  // Initial load (latest 50) — reset when switching conversations.
  useEffect(() => {
    let cancelled = false
    setMessages([])
    setLoadingInitial(true)
    api.get<{ results: ChatMessage[]; has_more: boolean }>(`/conversations/${id}/messages/`).then((r) => {
      if (cancelled) return
      setMessages(r.results)
      setHasMore(r.has_more)
      setLoadingInitial(false)
      void qc.invalidateQueries({ queryKey: ['conversations'] })
      void qc.invalidateQueries({ queryKey: ['unread-counts'] })
    }).catch(() => !cancelled && setLoadingInitial(false))
    return () => { cancelled = true }
  }, [id, qc])

  // Polling for new messages only (cheap incremental requests).
  useEffect(() => {
    if (loadingInitial) return
    const timer = window.setInterval(async () => {
      try {
        const r = await api.get<{ results: ChatMessage[] }>(`/conversations/${id}/messages/`, { after: lastId })
        if (r.results.length) {
          setMessages((m) => [...m, ...r.results.filter((x) => !m.some((y) => y.id === x.id))])
          void qc.invalidateQueries({ queryKey: ['conversations'] })
          void qc.invalidateQueries({ queryKey: ['unread-counts'] })
        }
      } catch { /* transient network errors are retried on the next tick */ }
    }, 5000)
    return () => window.clearInterval(timer)
  }, [id, lastId, loadingInitial, qc])

  // Keep the newest message in view (scrolls only the message pane, not the page).
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [lastId])

  const send = useMutation({
    mutationFn: () => api.post<ChatMessage>(`/conversations/${id}/messages/`, { body }),
    onSuccess: (m) => { setMessages((all) => [...all, m]); setBody(''); void qc.invalidateQueries({ queryKey: ['conversations'] }) },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const loadOlder = async () => {
    const r = await api.get<{ results: ChatMessage[]; has_more: boolean }>(`/conversations/${id}/messages/`, { before: messages[0]?.id })
    setMessages((m) => [...r.results, ...m])
    setHasMore(r.has_more)
  }
  const submit = () => { if (body.trim() && !send.isPending) send.mutate() }
  const c = conv.data
  const jobLink = c?.job && (user?.role === 'COMPANY' ? `/recrutamento/vagas/${c.job.id}` : application ? `/candidaturas?id=${application.id}` : `/vagas?vaga=${c.job.id}`)

  return (
    <div className={`${CARD} flex h-full flex-col overflow-hidden`}>
      <header className={`flex items-center gap-3 border-b ${LINE} px-[18px] py-[14px]`}>
        <Link to="/mensagens" className="rounded-full p-1 text-muted lg:hidden" aria-label="Voltar para as conversas"><ArrowLeft className="size-5" /></Link>
        {c?.other ? (
          <>
            <Link to={authorLink(c.other)} className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar src={c.other.avatar_url} name={c.other.name} size={40} square={c.other.role === 'COMPANY'} />
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold text-ink hover:underline">{c.other.name}</p>
                <p className="truncate text-[12px] text-muted">{c.other.headline}</p>
              </div>
            </Link>
            <Link to={authorLink(c.other)} className="shrink-0 text-[13px] font-semibold text-brand hover:underline">Ver perfil</Link>
          </>
        ) : <Skeleton className="h-10 flex-1" />}
      </header>

      {c?.job && (
        <div className="mx-[18px] mt-[14px] flex flex-wrap items-center justify-between gap-2 rounded-[12px] bg-brand-soft px-[14px] py-[10px]">
          <div className="min-w-0">
            <p className={EYEBROW}>{application ? 'Sobre sua candidatura' : 'Sobre a vaga'}</p>
            <p className="truncate text-[14px] font-semibold text-ink">{c.job.title}</p>
          </div>
          {jobLink && (
            <Link to={jobLink} className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand hover:underline">
              {application ? 'Ver candidatura' : 'Ver vaga'} <ArrowRight className="size-3.5" />
            </Link>
          )}
        </div>
      )}

      <div ref={scroller} className="flex-1 overflow-y-auto px-[18px] py-[16px]">
        {loadingInitial && <div className="flex justify-center py-10"><Spinner /></div>}
        {hasMore && <button type="button" onClick={loadOlder} className="mx-auto mb-3 block text-xs font-semibold text-brand">Carregar mensagens anteriores</button>}
        {!loadingInitial && messages.length === 0 && <p className="py-10 text-center text-sm text-muted">Envie a primeira mensagem.</p>}
        <ul className="flex flex-col gap-[10px]">
          {messages.map((m, i) => {
            const day = dayLabel(m.created_at)
            const newDay = i === 0 || dayLabel(messages[i - 1].created_at) !== day
            return (
              <Fragment key={m.id}>
                {newDay && <li className="py-1 text-center text-[11px] font-medium text-muted" aria-hidden>{day}</li>}
                <li className={clsx('flex', m.is_mine ? 'justify-end' : 'justify-start')}>
                  <div className={clsx('max-w-[78%] rounded-[14px] px-[14px] py-[10px] text-[14px] leading-[20px]',
                    m.is_mine ? 'rounded-br-[4px] bg-brand text-white' : 'rounded-bl-[4px] bg-chip text-ink')}>
                    <p className="whitespace-pre-line break-words">{m.body}</p>
                    <p className={clsx('mt-[4px] text-right text-[10px]', m.is_mine ? 'text-white/75' : 'text-muted')}>{formatTime(m.created_at)}</p>
                  </div>
                </li>
              </Fragment>
            )
          })}
        </ul>
      </div>

      {c && !c.can_send ? (
        <div className="p-3"><Alert tone="warning">{c.blocked_reason || 'Não é possível enviar mensagens nesta conversa.'}</Alert></div>
      ) : (
        <form className="px-[18px] pb-[14px]" onSubmit={(e) => { e.preventDefault(); submit() }}>
          <div className={`rounded-[14px] border ${LINE} focus-within:border-brand`}>
            <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={2} maxLength={4000} placeholder="Escreva sua mensagem…" aria-label="Mensagem"
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit() } }}
              className="block max-h-32 w-full resize-none rounded-[14px] bg-transparent px-[14px] pt-[12px] text-[14px] text-ink placeholder:text-muted focus:outline-none" />
            <div className="flex items-center justify-between gap-3 px-[10px] pb-[10px]">
              <span className="hidden text-[11px] text-muted sm:inline">Enter para enviar · Shift + Enter para nova linha</span>
              <button type="submit" disabled={!body.trim() || send.isPending} className={`${PRIMARY_BTN} ml-auto h-[36px] px-[20px] text-[14px]`}>
                Enviar <ArrowRight className="size-4" />
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  )
}

// -- right column -------------------------------------------------------------------------------
function ContactPanel({ id }: { id: number }) {
  const { user } = useAuth()
  const conv = useQuery({ queryKey: ['conversation', id], queryFn: () => api.get<Conversation>(`/conversations/${id}/`) })
  const application = useApplicationFor(conv.data?.job?.id)
  const c = conv.data
  if (!c?.other) return <Skeleton className="h-[260px] rounded-[18px]" />
  const pill = application ? STATUS_PILL[application.status] : null
  return (
    <>
      <section className={`${CARD} p-[22px] text-center`}>
        <Avatar src={c.other.avatar_url} name={c.other.name} size={72} square={c.other.role === 'COMPANY'} className="mx-auto" />
        <p className="mt-[12px] text-[16px] font-bold text-ink">{c.other.name}</p>
        <p className="mt-[2px] text-[13px] text-muted">{c.other.headline}</p>
        <Link to={authorLink(c.other)} className={`${PILL_LINK} mt-[16px] w-full`}>Ver perfil completo</Link>
      </section>
      {c.job && (
        <section className={`${CARD} p-[22px]`}>
          <h2 className="text-[15px] font-bold text-ink">{application ? 'Sua oportunidade' : 'Vaga desta conversa'}</h2>
          {application && (
            <div className="mt-[12px] flex items-center gap-2">
              <Avatar src={application.job.company.logo_url} name={application.job.company.name} size={28} square />
              <span className="truncate text-[13px] font-semibold text-ink">{application.job.company.name}</span>
            </div>
          )}
          <p className="mt-[10px] text-[15px] font-semibold leading-[21px] text-ink">{c.job.title}</p>
          {pill && <span className={clsx('mt-[8px] inline-block rounded-full px-[12px] py-[4px] text-[12px] font-semibold', pill.className)}>{pill.label}</span>}
          <Link to={user?.role === 'COMPANY' ? `/recrutamento/vagas/${c.job.id}` : application ? `/candidaturas?id=${application.id}` : `/vagas?vaga=${c.job.id}`}
            className="mt-[12px] flex items-center gap-1 text-[13px] font-semibold text-brand hover:underline">
            {application ? 'Ver candidatura' : 'Ver vaga'} <ArrowRight className="size-3.5" />
          </Link>
        </section>
      )}
    </>
  )
}

function NewMessageModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [q, setQ] = useState('')
  const connections = useQuery({
    queryKey: ['connections', 'conexoes'],
    queryFn: () => api.get<{ results: ConnectionItem[] }>('/connections/', { type: 'accepted' }),
    enabled: open,
  })
  const start = useMutation({
    mutationFn: (userId: number) => api.post<{ id: number }>('/conversations/', { user_id: userId }),
    onSuccess: (c) => { onClose(); navigate(`/mensagens/${c.id}`) },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const term = q.trim().toLocaleLowerCase('pt-BR')
  const people = (connections.data?.results ?? []).filter((c) => !term || `${c.user.full_name} ${c.user.headline}`.toLocaleLowerCase('pt-BR').includes(term))
  return (
    <Modal open={open} onClose={onClose} title="Nova mensagem">
      <p className="text-[14px] text-muted">Escolha uma das suas conexões para conversar.</p>
      <label className={`mt-3 flex h-[40px] items-center gap-2 rounded-[12px] border ${LINE} px-3`}>
        <Search aria-hidden className="size-4 text-ink" />
        <span className="sr-only">Buscar conexão</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar conexão" className="h-full w-full bg-transparent text-[14px] focus:outline-none" />
      </label>
      {connections.isPending && <Skeleton className="mt-3 h-24" />}
      {connections.isSuccess && people.length === 0 && (
        <p className="mt-4 text-[14px] text-muted">
          {connections.data.results.length === 0 ? <>Você ainda não tem conexões. <Link to="/conexoes" className="font-semibold text-brand hover:underline">Encontre pessoas</Link>.</> : 'Ninguém encontrado.'}
        </p>
      )}
      <ul className="mt-3 flex max-h-[320px] flex-col gap-1 overflow-y-auto">
        {people.map((c) => (
          <li key={c.id}>
            <button type="button" disabled={start.isPending} onClick={() => start.mutate(c.user.user_id)}
              className="flex w-full items-center gap-3 rounded-[12px] px-2 py-2 text-left hover:bg-canvas-soft disabled:opacity-60">
              <Avatar src={c.user.avatar_url} name={c.user.full_name} size={36} />
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-semibold text-ink">{c.user.full_name}</span>
                <span className="block truncate text-[12px] text-muted">{c.user.headline}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  )
}

// -- page ----------------------------------------------------------------------------------------------
export default function MessagesPage() {
  const params = useParams()
  const id = params.id ? Number(params.id) : null
  const navigate = useNavigate()
  const { user } = useAuth()
  const [composing, setComposing] = useState(false)
  const conversations = useConversations()
  const firstId = conversations.data?.results[0]?.id
  useEffect(() => { if (params.id && !Number.isFinite(id)) navigate('/mensagens', { replace: true }) }, [params.id, id, navigate])
  // On wide screens the three columns are visible at once, so open the latest conversation.
  useEffect(() => {
    if (!params.id && firstId && window.matchMedia?.('(min-width: 1024px)').matches) navigate(`/mensagens/${firstId}`, { replace: true })
  }, [params.id, firstId, navigate])

  return (
    <div className="bg-canvas-soft">
      <PageHero eyebrow="Conversas que abrem portas" title="Mensagens"
        subtitle="Conecte-se com recrutadores e mantenha suas oportunidades por perto."
        action={user?.role === 'CANDIDATE' ? <button type="button" onClick={() => setComposing(true)} className={`${PRIMARY_BTN} h-[44px] px-[28px]`}>Nova mensagem</button> : undefined} />
      <div className={`${CONTAINER} grid grid-cols-1 gap-5 pb-[60px] pt-[24px] lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)_300px]`}>
        <aside className={clsx(PANEL_HEIGHT, 'min-w-0', id && 'max-lg:hidden')}><ConversationList activeId={id} /></aside>
        <section aria-label="Conversa" className={clsx(PANEL_HEIGHT, 'min-w-0', !id && 'max-lg:hidden')}>
          {id ? <Thread key={id} id={id} /> : (
            <div className={`${CARD} flex h-full items-center justify-center`}>
              <EmptyState icon={<MessageSquare className="size-6" />} title="Selecione uma conversa" description="Suas mensagens aparecem aqui." />
            </div>
          )}
        </section>
        <aside className="flex flex-col gap-5 max-xl:hidden">
          {id && <ContactPanel id={id} />}
          <TipCard title="Converse com segurança." action={<Link to="/privacidade" className="text-[13px] font-semibold text-brand hover:underline">Saiba como protegemos seus dados</Link>}>
            Nunca compartilhe senhas ou dados bancários. A Appliety não cobra para participar de processos seletivos.
          </TipCard>
        </aside>
      </div>
      {composing && <NewMessageModal open onClose={() => setComposing(false)} />}
    </div>
  )
}
