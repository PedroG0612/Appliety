import { useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query'
import clsx from 'clsx'
import { Heart, MessageCircle, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { VerifiedBadge } from '@/components/jobs/JobComponents'
import { ReportButton } from '@/components/moderation/ReportButton'
import { Avatar, Button, Spinner, Textarea } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { timeAgo } from '@/lib/format'
import type { Author, Comment, CursorPage, Post } from '@/types'

export function authorLink(a: Author) {
  if (!a.profile_id) return '#'
  return a.role === 'COMPANY' ? `/empresas/${a.profile_id}` : `/perfil/${a.profile_id}`
}

/** Apply a change to a post wherever it is cached (feed pages or single post). */
export function usePatchPostCache() {
  const qc = useQueryClient()
  return (id: number, patch: (p: Post) => Post | null) => {
    qc.setQueriesData<InfiniteData<CursorPage<Post>>>({ queryKey: ['feed'] }, (data) =>
      data && {
        ...data,
        pages: data.pages.map((pg) => ({ ...pg, results: pg.results.map((p) => (p.id === id ? patch(p) : p)).filter(Boolean) as Post[] })),
      },
    )
    qc.setQueryData<Post>(['post', id], (p) => (p ? patch(p) ?? undefined : p))
  }
}

function AuthorLine({ author, when, edited }: { author: Author; when: string; edited?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Link to={authorLink(author)}><Avatar src={author.avatar_url} name={author.name} size={44} square={author.role === 'COMPANY'} /></Link>
      <div className="min-w-0">
        <Link to={authorLink(author)} className="flex items-center gap-1 font-semibold text-ink hover:text-brand hover:underline">
          <span className="truncate">{author.name}</span>
          {author.is_verified && <VerifiedBadge />}
        </Link>
        <p className="truncate text-[13px] text-muted">{author.headline}</p>
        <p className="text-xs text-subtle">{timeAgo(when)}{edited && ' · editado'}</p>
      </div>
    </div>
  )
}

function Comments({ post }: { post: Post }) {
  const qc = useQueryClient()
  const toast = useToast()
  const patchPost = usePatchPostCache()
  const [text, setText] = useState('')
  const [editing, setEditing] = useState<number | null>(null)
  const [editText, setEditText] = useState('')
  const key = ['comments', post.id]
  const comments = useQuery({ queryKey: key, queryFn: () => api.get<Comment[]>(`/posts/${post.id}/comments/`) })
  const add = useMutation({
    mutationFn: () => api.post<Comment>(`/posts/${post.id}/comments/`, { content: text }),
    onSuccess: (c) => {
      qc.setQueryData<Comment[]>(key, (all) => [...(all ?? []), c])
      patchPost(post.id, (p) => ({ ...p, comments_count: p.comments_count + 1 }))
      setText('')
    },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const edit = useMutation({
    mutationFn: (id: number) => api.patch<Comment>(`/comments/${id}/`, { content: editText }),
    onSuccess: (c) => {
      qc.setQueryData<Comment[]>(key, (all) => all?.map((x) => (x.id === c.id ? c : x)))
      setEditing(null)
    },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const remove = useMutation({
    mutationFn: (id: number) => api.delete(`/comments/${id}/`),
    onSuccess: (_, id) => {
      qc.setQueryData<Comment[]>(key, (all) => all?.filter((x) => x.id !== id))
      patchPost(post.id, (p) => ({ ...p, comments_count: Math.max(0, p.comments_count - 1) }))
    },
  })
  return (
    <div className="border-t border-line px-4 py-3">
      <form className="flex items-start gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) add.mutate() }}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={1500} placeholder="Escreva um comentário…" aria-label="Comentário"
          className="min-h-10 flex-1 resize-y rounded-[20px] border border-line px-4 py-2 text-sm focus:border-brand focus:outline-none" />
        <Button type="submit" size="sm" pill className="mt-1" loading={add.isPending} disabled={!text.trim()}>Comentar</Button>
      </form>
      {comments.isPending && <div className="py-3"><Spinner /></div>}
      <ul className="mt-3 flex flex-col gap-3">
        {comments.data?.map((c) => (
          <li key={c.id} className="flex gap-2.5">
            <Link to={authorLink(c.author)}><Avatar src={c.author.avatar_url} name={c.author.name} size={32} square={c.author.role === 'COMPANY'} /></Link>
            <div className="min-w-0 flex-1">
              <div className="rounded-[14px] bg-canvas px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <Link to={authorLink(c.author)} className="truncate text-sm font-semibold text-ink hover:underline">{c.author.name}</Link>
                  <span className="shrink-0 text-xs text-subtle">{timeAgo(c.created_at)}{c.edited && ' · editado'}</span>
                </div>
                {editing === c.id ? (
                  <div className="mt-1.5 flex flex-col gap-2">
                    <Textarea value={editText} onChange={(e) => setEditText(e.target.value)} maxLength={1500} aria-label="Editar comentário" />
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button>
                      <Button size="sm" loading={edit.isPending} disabled={!editText.trim()} onClick={() => edit.mutate(c.id)}>Salvar</Button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-0.5 whitespace-pre-line break-words text-sm text-ink-soft">{c.content}</p>
                )}
              </div>
              <div className="mt-1 flex gap-3 pl-2 text-xs text-muted">
                {c.is_mine ? (
                  <>
                    <button type="button" className="hover:text-brand" onClick={() => { setEditing(c.id); setEditText(c.content) }}>Editar</button>
                    <button type="button" className="hover:text-danger" onClick={() => window.confirm('Excluir este comentário?') && remove.mutate(c.id)}>Excluir</button>
                  </>
                ) : (
                  <ReportButton targetType="COMMENT" targetId={c.id} label="Denunciar" className="hover:text-danger" />
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function PostCard({ post, defaultOpenComments = false, onDeleted }: { post: Post; defaultOpenComments?: boolean; onDeleted?: () => void }) {
  const toast = useToast()
  const patchPost = usePatchPostCache()
  const [showComments, setShowComments] = useState(defaultOpenComments)
  const [menu, setMenu] = useState(false)
  const [editing, setEditing] = useState(false)
  const [content, setContent] = useState(post.content)
  const menuRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const close = (e: MouseEvent) => menuRef.current && !menuRef.current.contains(e.target as Node) && setMenu(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  const like = useMutation({
    mutationFn: (liked: boolean) =>
      liked ? api.post<{ likes_count: number }>(`/posts/${post.id}/like/`) : api.delete<{ likes_count: number }>(`/posts/${post.id}/like/`),
    onMutate: (liked) => patchPost(post.id, (p) => ({ ...p, liked_by_me: liked, likes_count: p.likes_count + (liked ? 1 : -1) })),
    onSuccess: (r, liked) => patchPost(post.id, (p) => ({ ...p, liked_by_me: liked, likes_count: r.likes_count })),
    onError: (e, liked) => {
      patchPost(post.id, (p) => ({ ...p, liked_by_me: !liked, likes_count: p.likes_count + (liked ? -1 : 1) }))
      toast.show((e as Error).message, 'error')
    },
  })
  const save = useMutation({
    mutationFn: () => api.patch<Post>(`/posts/${post.id}/`, { content }),
    onSuccess: (p) => {
      patchPost(post.id, () => p)
      setEditing(false)
      toast.show('Publicação atualizada.')
    },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const remove = useMutation({
    mutationFn: () => api.delete(`/posts/${post.id}/`),
    onSuccess: () => {
      patchPost(post.id, () => null)
      toast.show('Publicação excluída.')
      onDeleted?.()
    },
  })

  return (
    <article className="card overflow-hidden">
      <header className="flex items-start justify-between gap-3 px-4 pt-4">
        <AuthorLine author={post.author} when={post.created_at} edited={post.edited} />
        <div ref={menuRef} className="relative">
          <button type="button" onClick={() => setMenu((v) => !v)} aria-label="Mais opções" aria-expanded={menu} className="rounded-full p-1.5 text-muted hover:bg-brand-50">
            <MoreHorizontal className="size-5" />
          </button>
          {menu && (
            <div className="absolute right-0 z-10 mt-1 w-44 rounded-[12px] border border-line bg-surface p-1 shadow-[var(--shadow-pop)]">
              {post.is_mine ? (
                <>
                  <button type="button" onClick={() => { setEditing(true); setMenu(false) }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-brand-50">
                    <Pencil className="size-4" /> Editar
                  </button>
                  <button type="button" onClick={() => { setMenu(false); if (window.confirm('Excluir esta publicação?')) remove.mutate() }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-danger hover:bg-danger-50">
                    <Trash2 className="size-4" /> Excluir
                  </button>
                </>
              ) : (
                <ReportButton targetType="POST" targetId={post.id} label="Denunciar publicação" className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-brand-50" />
              )}
            </div>
          )}
        </div>
      </header>
      <div className="px-4 py-3">
        {editing ? (
          <div className="flex flex-col gap-2">
            <Textarea value={content} onChange={(e) => setContent(e.target.value)} maxLength={3000} aria-label="Editar publicação" />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => { setEditing(false); setContent(post.content) }}>Cancelar</Button>
              <Button size="sm" loading={save.isPending} disabled={!content.trim()} onClick={() => save.mutate()}>Salvar</Button>
            </div>
          </div>
        ) : (
          <p className="whitespace-pre-line break-words text-[15px] leading-6 text-ink">{post.content}</p>
        )}
      </div>
      {post.image_url && <img src={post.image_url} alt="Imagem da publicação" loading="lazy" decoding="async" className="max-h-[520px] w-full border-y border-line bg-canvas object-contain" />}
      <div className="flex items-center justify-between px-4 py-2 text-[13px] text-muted">
        <span>{post.likes_count > 0 && `${post.likes_count} curtida${post.likes_count > 1 ? 's' : ''}`}</span>
        <button type="button" className="hover:text-brand hover:underline" onClick={() => setShowComments(true)}>
          {post.comments_count > 0 && `${post.comments_count} comentário${post.comments_count > 1 ? 's' : ''}`}
        </button>
      </div>
      <div className="grid grid-cols-2 border-t border-line px-2 py-1">
        <button type="button" onClick={() => like.mutate(!post.liked_by_me)} aria-pressed={post.liked_by_me}
          className={clsx('flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold hover:bg-brand-50', post.liked_by_me ? 'text-brand' : 'text-ink-soft')}>
          <Heart className={clsx('size-5', post.liked_by_me && 'fill-brand')} /> Curtir
        </button>
        <button type="button" onClick={() => setShowComments((v) => !v)} aria-expanded={showComments}
          className="flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold text-ink-soft hover:bg-brand-50">
          <MessageCircle className="size-5" /> Comentar
        </button>
      </div>
      {showComments && <Comments post={post} />}
    </article>
  )
}
