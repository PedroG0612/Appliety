import { useQuery } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { PostCard } from '@/components/feed/PostCard'
import { Card, ErrorState, Skeleton } from '@/components/ui'
import { api } from '@/lib/api'
import type { Post } from '@/types'

export default function PostPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const post = useQuery({ queryKey: ['post', id], queryFn: () => api.get<Post>(`/posts/${id}/view/`) })
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <Link to="/feed" className="flex items-center gap-1.5 text-sm font-medium text-brand"><ArrowLeft className="size-4" /> Voltar ao início</Link>
      {post.isPending && <Skeleton className="h-60 rounded-[18px]" />}
      {post.isError && <Card><ErrorState message="Esta publicação não está disponível." /></Card>}
      {post.data && <PostCard post={post.data} defaultOpenComments onDeleted={() => navigate('/feed')} />}
    </div>
  )
}
