import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowLeft, MessageSquare, Send } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { authorLink } from '@/components/feed/PostCard'
import { Alert, Avatar, Card, EmptyState, ErrorState, Skeleton, Spinner } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { formatChatTime, formatTime } from '@/lib/format'
import type { ChatMessage, Conversation } from '@/types'

function ConversationList({ activeId }: { activeId: number | null }) {
  const list = useQuery({
    queryKey: ['conversations'],
    queryFn: () => api.get<{ results: Conversation[] }>('/conversations/'),
    refetchInterval: 15_000,
  })
  return (
    <div className="flex h-full flex-col">
      <h1 className="border-b border-line px-4 py-3.5 text-lg font-bold text-ink">Mensagens</h1>
      <div className="flex-1 overflow-y-auto">
        {list.isPending && <div className="space-y-2 p-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}</div>}
        {list.isError && <ErrorState onRetry={() => list.refetch()} />}
        {list.data?.results.length === 0 && (
          <EmptyState icon={<MessageSquare className="size-6" />} title="Nenhuma conversa ainda"
            description="Converse com suas conexões ou com empresas a partir do perfil delas." />
        )}
        <ul>
          {list.data?.results.map((c) => (
            <li key={c.id}>
              <Link to={`/mensagens/${c.id}`} className={clsx('flex items-center gap-3 border-l-[3px] px-4 py-3', c.id === activeId ? 'border-brand bg-brand-50' : 'border-transparent hover:bg-canvas')}>
                <Avatar src={c.other?.avatar_url} name={c.other?.name ?? '?'} size={44} square={c.other?.role === 'COMPANY'} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className={clsx('truncate text-sm', c.unread_count ? 'font-bold text-ink' : 'font-semibold text-ink')}>{c.other?.name}</p>
                    <span className="shrink-0 text-[11px] text-subtle">{formatChatTime(c.last_message_at)}</span>
                  </div>
                  <p className={clsx('truncate text-[13px]', c.unread_count ? 'font-semibold text-ink' : 'text-muted')}>
                    {c.last_message?.is_mine && 'Você: '}{c.last_message?.body}
                  </p>
                </div>
                {c.unread_count > 0 && <span className="min-w-5 rounded-full bg-brand px-1.5 text-center text-[11px] font-bold leading-5 text-white">{c.unread_count}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function Thread({ id }: { id: number }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [loadingInitial, setLoadingInitial] = useState(true)
  const [hasMore, setHasMore] = useState(false)
  const [body, setBody] = useState('')
  const bottom = useRef<HTMLDivElement>(null)
  const lastId = messages.length ? messages[messages.length - 1].id : 0
  const conv = useQuery({ queryKey: ['conversation', id], queryFn: () => api.get<Conversation>(`/conversations/${id}/`) })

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

  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }) }, [lastId])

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
  const c = conv.data
  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <Link to="/mensagens" className="rounded-full p-1 text-muted md:hidden" aria-label="Voltar"><ArrowLeft className="size-5" /></Link>
        {c?.other && (
          <Link to={authorLink(c.other)} className="flex min-w-0 items-center gap-3">
            <Avatar src={c.other.avatar_url} name={c.other.name} size={40} square={c.other.role === 'COMPANY'} />
            <div className="min-w-0">
              <p className="truncate font-semibold text-ink hover:underline">{c.other.name}</p>
              <p className="truncate text-xs text-muted">{c.job ? `Sobre a vaga: ${c.job.title}` : c.other.headline}</p>
            </div>
          </Link>
        )}
      </header>
      <div className="flex-1 overflow-y-auto bg-canvas px-4 py-4">
        {loadingInitial && <div className="flex justify-center py-10"><Spinner /></div>}
        {hasMore && <button type="button" onClick={loadOlder} className="mx-auto mb-3 block text-xs font-semibold text-brand">Carregar mensagens anteriores</button>}
        {!loadingInitial && messages.length === 0 && <p className="py-10 text-center text-sm text-muted">Envie a primeira mensagem.</p>}
        <ul className="flex flex-col gap-2">
          {messages.map((m) => (
            <li key={m.id} className={clsx('flex', m.is_mine ? 'justify-end' : 'justify-start')}>
              <div className={clsx('max-w-[78%] rounded-[16px] px-3.5 py-2 text-[15px] shadow-sm', m.is_mine ? 'rounded-br-[4px] bg-brand text-white' : 'rounded-bl-[4px] bg-white text-ink')}>
                <p className="whitespace-pre-line break-words">{m.body}</p>
                <p className={clsx('mt-0.5 text-right text-[10px]', m.is_mine ? 'text-white/70' : 'text-subtle')}>{formatTime(m.created_at)}</p>
              </div>
            </li>
          ))}
        </ul>
        <div ref={bottom} />
      </div>
      {c && !c.can_send ? (
        <div className="p-3"><Alert tone="warning">{c.blocked_reason || 'Não é possível enviar mensagens nesta conversa.'}</Alert></div>
      ) : (
        <form className="flex items-end gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); if (body.trim()) send.mutate() }}>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={1} maxLength={4000} placeholder="Escreva uma mensagem…" aria-label="Mensagem"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (body.trim()) send.mutate() } }}
            className="max-h-32 min-h-11 flex-1 resize-y rounded-[22px] border border-line px-4 py-2.5 text-[15px] focus:border-brand focus:outline-none" />
          <button type="submit" disabled={!body.trim() || send.isPending} aria-label="Enviar"
            className="flex size-11 items-center justify-center rounded-full bg-brand text-white hover:bg-brand-hover disabled:opacity-50">
            <Send className="size-5" />
          </button>
        </form>
      )}
    </div>
  )
}

export default function MessagesPage() {
  const params = useParams()
  const id = params.id ? Number(params.id) : null
  const navigate = useNavigate()
  useEffect(() => { if (params.id && !Number.isFinite(id)) navigate('/mensagens', { replace: true }) }, [params.id, id, navigate])
  return (
    <Card className="grid h-[calc(100vh-120px)] min-h-[480px] overflow-hidden md:grid-cols-[320px_1fr]">
      <aside className={clsx('border-r border-line', id && 'max-md:hidden')}><ConversationList activeId={id} /></aside>
      <section className={clsx(!id && 'max-md:hidden')}>
        {id ? <Thread key={id} id={id} /> : (
          <div className="flex h-full items-center justify-center">
            <EmptyState icon={<MessageSquare className="size-6" />} title="Selecione uma conversa" description="Suas mensagens aparecem aqui." />
          </div>
        )}
      </section>
    </Card>
  )
}
